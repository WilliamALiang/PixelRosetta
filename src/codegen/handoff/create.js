import { join } from 'node:path';

import { assertSafePath, isContainedPath, prepareArtifactOutDir, writeJsonArtifact } from '../artifacts.js';
import { loadHandoffEvidence } from './evidence.js';
import { buildVisualEvidence, loadVisualEvidence } from './visual-evidence.js';
import {
  HANDOFF_SCHEMA_VERSION,
  handoffDiagnostic,
  readinessStatus
} from './schema.js';

const UNSAFE_INPUT_PATTERN = /pnpm install|npm install|yarn add|rm -rf|vite|exec\(|spawn\(/i;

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
  if (UNSAFE_INPUT_PATTERN.test(JSON.stringify(evidence.plan))) {
    diagnostics.push(handoffDiagnostic(
      'handoff.inputUnsafeActionDetected',
      'block',
      'Input artifacts mention unsafe project execution or installation'
    ));
  }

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

  const handoffFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.agent-handoff.json'), handoff);
  return {
    status,
    handoffFile,
    visualEvidenceFile: visualEvidence.evidenceFile ?? options.visualEvidenceFile ?? null,
    diagnostics
  };
}
