import { join } from 'node:path';

import { assertSafePath, isContainedPath, prepareArtifactOutDir, writeJsonArtifact } from '../artifacts.js';
import { loadHandoffEvidence } from './evidence.js';
import { buildVisualEvidence, loadVisualEvidence } from './visual-evidence.js';
import {
  HANDOFF_SCHEMA_VERSION,
  handoffDiagnostic,
  readinessStatus
} from './schema.js';

const UNSAFE_INPUT_RULES = [
  {
    category: 'package install',
    pattern: /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add|ci|dlx)\b|\bnpx\b/i
  },
  {
    category: 'project execution',
    pattern: /\b(?:pnpm|npm|yarn|bun)\s+run\s+(?:build|dev)\b|\bnode\s+(?:\.\/)?scripts\/[^\s"'`]+|\bvite\s+(?:build|dev)\b|\b(?:exec|spawn)\s*\(/i
  },
  {
    category: 'destructive delete',
    pattern: /\brm\s+-(?:r[fm]*|f)\b(?:\s+[^\s"'`]+)?|\b(?:delete|remove)\s+(?:the\s+)?(?:(?:file|dir|directory|folder)\s+)?(?:\.\/)?[^\s"'`]+/i
  },
  {
    category: 'deep selector',
    pattern: /(^|[^-]):deep\b|::v-deep\b/i
  }
];

const WORKFLOW_SUMMARY_SCHEMA_VERSION = 'pixelrosetta.workflow-summary.v1';

function stableArtifactText(value) {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function unsafeArtifactDiagnostics(payloads = []) {
  const diagnostics = [];
  const seen = new Set();
  for (const payload of payloads) {
    const text = stableArtifactText(payload.value);
    for (const rule of UNSAFE_INPUT_RULES) {
      const match = text.match(rule.pattern);
      if (!match) continue;
      const key = `${payload.role}:${rule.category}:${match[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      diagnostics.push(handoffDiagnostic(
        'handoff.inputUnsafeActionDetected',
        'block',
        `${payload.role} contains unsafe ${rule.category} text`,
        { role: payload.role, category: rule.category, match: match[0] }
      ));
    }
  }
  return diagnostics;
}

function nextActions({ qualityReport, qualityRepairPlan }) {
  const actions = [];
  if (qualityRepairPlan) {
    actions.push({
      id: 'action.review-quality-repair-plan',
      kind: 'review-artifact',
      artifactRole: 'quality-repair-plan',
      requiresHumanReview: true
    });
  }
  if (qualityReport?.status === 'warn') {
    actions.push({
      id: 'action.review-quality-warnings',
      kind: 'review-artifact',
      artifactRole: 'quality-report',
      requiresHumanReview: true
    });
  }
  return actions;
}

function artifactBuckets(artifacts = []) {
  return {
    ready: artifacts.filter((artifact) => artifact.status === 'ready').map((artifact) => artifact.role),
    missing: artifacts.filter((artifact) => artifact.status === 'missing').map((artifact) => artifact.role),
    optionalMissing: artifacts
      .filter((artifact) => artifact.status === 'optional-missing')
      .map((artifact) => artifact.role)
  };
}

function safeStep(id, kind, title, extra = {}) {
  return {
    id,
    kind,
    title,
    ...extra
  };
}

function buildWorkflowSummary({ status, evidence, qualityGate, visualEvidence, diagnostics, handoffFile }) {
  const blockingCount = diagnostics.filter((diagnostic) => diagnostic.severity === 'block').length;
  const warningCount = diagnostics.filter((diagnostic) => diagnostic.severity === 'warn').length;
  const safeNextSteps = [
    safeStep('safe.review-handoff', 'review-artifact', 'Review the agent handoff artifact', {
      artifactRole: 'agent-handoff',
      arguments: { handoffFile }
    })
  ];

  if (blockingCount > 0 || status === 'blocked') {
    safeNextSteps.push(safeStep(
      'safe.review-blocking-diagnostics',
      'review-diagnostics',
      'Resolve blocking diagnostics before creating a guarded repair plan'
    ));
  } else if (qualityGate.repairPlanFile) {
    safeNextSteps.push(safeStep('safe.create-guarded-repair-plan', 'mcp-tool', 'Create a guarded repair plan for review', {
      tool: 'create_guarded_repair_plan',
      cli: 'guarded-repair-plan',
      arguments: {
        handoffFile,
        qualityRepairPlanFile: qualityGate.repairPlanFile,
        projectRoot: evidence.projectRoot
      }
    }));
    safeNextSteps.push(safeStep(
      'safe.apply-guarded-repair-dry-run',
      'mcp-tool',
      'Dry-run explicitly accepted guarded repair actions',
      {
        tool: 'apply_guarded_repair',
        cli: 'apply-guarded-repair',
        arguments: {
          guardedRepairPlanFile: '<pixelrosetta.guarded-repair-plan.json>',
          projectRoot: evidence.projectRoot,
          acceptedRepairIds: [],
          dryRun: true
        }
      }
    ));
  }

  return {
    schemaVersion: WORKFLOW_SUMMARY_SCHEMA_VERSION,
    status,
    summary: status === 'blocked'
      ? 'Blocked: review diagnostics before guarded repair planning.'
      : 'Review evidence, create a guarded repair plan, then dry-run only explicitly accepted actions.',
    artifacts: artifactBuckets(evidence.artifacts),
    diagnostics: {
      blockingCount,
      warningCount,
      visualEvidenceDegraded: Boolean(visualEvidence.degraded)
    },
    componentLibraries: {
      mode: 'multi-library',
      configField: 'componentLibraries',
      rejectedField: 'componentLibrary',
      examples: ['ant-design-vue', 'vant']
    },
    safeNextSteps
  };
}

function qualityGateSummary(evidence) {
  if (!evidence.qualityReport) {
    return { status: 'not-run', score: null, threshold: null, reportFile: null, repairPlanFile: null };
  }
  return {
    status: evidence.qualityReport.status,
    score: evidence.qualityReport.score,
    threshold: evidence.qualityReport.threshold,
    reportFile: evidence.artifacts.find((artifact) => artifact.role === 'quality-report')?.path ?? null,
    repairPlanFile: evidence.artifacts.find((artifact) => artifact.role === 'quality-repair-plan')?.path ?? null
  };
}

async function resolveVisualEvidence(options, outDir, diagnostics) {
  if (options.visualEvidenceFile) {
    try {
      const evidence = await loadVisualEvidence(options.visualEvidenceFile);
      return { ...evidence, evidenceFile: options.visualEvidenceFile };
    } catch (error) {
      diagnostics.push(handoffDiagnostic(
        'handoff.visualEvidence.invalidFile',
        'block',
        error.message,
        { path: options.visualEvidenceFile }
      ));
      return {
        status: 'invalid',
        degraded: true,
        evidenceFile: options.visualEvidenceFile,
        fallback: { used: false, reason: 'handoff.visualEvidence.invalidFile' },
        diagnostics: []
      };
    }
  }

  return buildVisualEvidence({
    expectedScreenshot: options.expectedScreenshot ?? null,
    actualScreenshot: options.actualScreenshot ?? null,
    diffReportFile: options.diffReportFile ?? null,
    diffImageFile: options.diffImageFile ?? null,
    outDir
  });
}

export async function createAgentHandoff(options = {}) {
  if (!options.outDir) {
    throw new Error('createAgentHandoff requires outDir');
  }
  if (!options.projectRoot) {
    throw new Error('createAgentHandoff requires projectRoot');
  }
  const projectRoot = await assertSafePath(options.projectRoot, 'projectRoot', {
    mustExist: true,
    leafType: 'directory'
  });
  if (isContainedPath(projectRoot, options.outDir)) {
    throw new Error('outDir must not be inside projectRoot');
  }
  const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
  const evidence = await loadHandoffEvidence(options);
  const diagnostics = [...evidence.diagnostics];
  const visualEvidence = await resolveVisualEvidence(options, outDir, diagnostics);

  if (visualEvidence.status === 'invalid') {
    diagnostics.push(handoffDiagnostic(
      'handoff.visualEvidence.invalid',
      'warn',
      'Visual evidence is invalid and needs review'
    ));
  }
  diagnostics.push(...unsafeArtifactDiagnostics(evidence.artifactPayloads));

  const qualityGate = qualityGateSummary(evidence);
  const status = readinessStatus({
    artifacts: evidence.artifacts,
    qualityGate,
    visualEvidence,
    diagnostics
  });
  const warnings = diagnostics
    .filter((diagnostic) => diagnostic.severity === 'warn')
    .map((diagnostic) => diagnostic.message);
  if (visualEvidence.degraded) {
    warnings.push('visual evidence is degraded because no complete screenshot diff evidence was available');
  }

  const handoff = {
    schemaVersion: HANDOFF_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status,
    source: {
      designFile: evidence.plan?.source?.designFile ?? null,
      pageSpecFile: options.pageSpecFile ?? null,
      pageSpecHash: evidence.plan?.source?.pageSpecHash ?? null
    },
    target: { framework: 'vue', profile: 'component' },
    project: {
      root: evidence.projectRoot,
      fingerprint: evidence.plan?.project?.projectFingerprint ?? evidence.plan?.project?.packageJsonHash ?? null,
      detectedVueVersion: evidence.plan?.project?.detectedVueVersion ?? null
    },
    artifacts: evidence.artifacts,
    qualityGate,
    visualEvidence: {
      status: visualEvidence.status,
      evidenceFile: visualEvidence.evidenceFile ?? options.visualEvidenceFile ?? null,
      degraded: Boolean(visualEvidence.degraded),
      reason: visualEvidence.fallback?.reason ?? null
    },
    adapterValidation: {
      status: 'not-run',
      reports: []
    },
    readiness: {
      blocking: diagnostics
        .filter((diagnostic) => diagnostic.severity === 'block')
        .map((diagnostic) => diagnostic.message),
      warnings,
      nextActions: nextActions(evidence)
    },
    diagnostics
  };

  const handoffPath = join(outDir, 'pixelrosetta.agent-handoff.json');
  handoff.workflowSummary = buildWorkflowSummary({
    status,
    evidence,
    qualityGate,
    visualEvidence,
    diagnostics,
    handoffFile: handoffPath
  });

  const handoffFile = await writeJsonArtifact(handoffPath, handoff);
  return {
    status,
    handoffFile,
    visualEvidenceFile: visualEvidence.evidenceFile ?? options.visualEvidenceFile ?? null,
    workflowSummary: handoff.workflowSummary,
    diagnostics
  };
}
