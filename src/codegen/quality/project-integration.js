import { isApplyableSupportedWriteAction, validateIntegrationPlan } from '../integration/validate.js';
import { qualityDiagnostic } from './schema.js';

export { loadQualityEvidence } from './evidence.js';

const FORBIDDEN_TEXT_PATTERNS = [
  {
    code: 'quality.project.packageInstallSuggested',
    severity: 'block',
    category: 'package install',
    pattern: /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add|ci|dlx)\b|\bnpx\b/i
  },
  {
    code: 'quality.project.projectExecutionSuggested',
    severity: 'block',
    category: 'project execution',
    pattern: /\b(?:pnpm|npm|yarn|bun)\s+run\s+(?:build|dev)\b|\bnode\s+(?:\.\/)?scripts\/[^\s"'`]+|\bvite\s+(?:build|dev)\b|\b(?:exec|spawn)\s*\(/i
  },
  {
    code: 'quality.project.destructiveDeleteSuggested',
    severity: 'block',
    category: 'destructive delete',
    pattern: /\brm\s+-(?:r[fm]*|f)\b(?:\s+[^\s"'`]+)?|\b(?:delete|remove)\s+(?:the\s+)?(?:(?:file|dir|directory|folder)\s+)?(?:\.\/)?[^\s"'`]+/i
  }
];

function scoreFromDiagnostics(diagnostics) {
  let score = 1;
  let unsupportedWriteActionPenaltyApplied = false;
  for (const diagnostic of diagnostics) {
    if (diagnostic.severity === 'block') {
      score -= 0.35;
      continue;
    }
    if (diagnostic.severity === 'warn') {
      if (diagnostic.code === 'quality.project.unsupportedWriteAction') {
        if (unsupportedWriteActionPenaltyApplied) {
          continue;
        }
        unsupportedWriteActionPenaltyApplied = true;
      }
      score -= 0.12;
    }
  }
  return Math.max(0, Number(score.toFixed(3)));
}

function projectFingerprintEvidence(evidence) {
  return [
    ['plan.project', evidence.plan?.project?.projectFingerprint ?? evidence.plan?.project?.fingerprint ?? null],
    ['componentMap', evidence.componentMap?.projectFingerprint ?? null],
    ['projectContextReport', evidence.projectContextReport?.projectFingerprint ?? null]
  ]
    .filter(([, value]) => typeof value === 'string' && value.length > 0)
    .map(([source, value]) => ({ source, value }));
}

function pushUniqueDiagnostic(diagnostics, seen, code, severity, message, details = {}) {
  const key = JSON.stringify([
    code,
    details.actionId ?? null,
    details.path ?? null,
    details.expectedFingerprint ?? null,
    details.currentFingerprint ?? null,
    details.artifact ?? null,
    details.match ?? null,
    message
  ]);
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  diagnostics.push(qualityDiagnostic(code, severity, message, details));
}

function stableArtifactText(value) {
  if (typeof value === 'string') {
    return value;
  }
  if (value == null) {
    return '';
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function scanArtifactText(artifactName, value) {
  const text = stableArtifactText(value);
  const matches = [];

  for (const rule of FORBIDDEN_TEXT_PATTERNS) {
    const found = text.match(rule.pattern);
    if (!found) {
      continue;
    }
    matches.push({
      code: rule.code,
      severity: rule.severity,
      message: `${artifactName} contains ${rule.category} text`,
      details: {
        artifact: artifactName,
        match: found[0]
      }
    });
  }

  return matches;
}

export async function evaluateProjectIntegration(evidence = {}) {
  const diagnostics = [];
  const seen = new Set();
  const plan = evidence.plan;

  if (plan?.schemaVersion !== 'pixelrosetta.integration-plan.v1') {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.planMissing',
      'block',
      'Integration plan is missing or invalid'
    );
    return { score: 0, evidence: [], diagnostics };
  }

  const validation = await validateIntegrationPlan({
    plan,
    projectRoot: evidence.projectRoot,
    acceptedActionIds: (plan.actions ?? []).map((action) => action.id),
    mode: 'apply'
  });
  const validationUnsupportedActionIds = new Set((validation.diagnostics ?? [])
    .filter((diagnostic) => diagnostic.code === 'integration.actionUnsupported' && diagnostic.actionId)
    .map((diagnostic) => diagnostic.actionId));

  if (validation.status === 'block') {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.validationBlocked',
      'block',
      'Integration plan validation is blocked'
    );
  }

  if (evidence.validationReport?.status === 'block') {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.validationReportBlocked',
      'block',
      'Integration validation report is blocked'
    );
  }

  for (const diagnostic of validation.diagnostics ?? []) {
    if (diagnostic.code === 'integration.actionUnsupported') {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        'quality.project.unsupportedWriteAction',
        'warn',
        diagnostic.message,
        { actionId: diagnostic.actionId, path: diagnostic.path }
      );
      continue;
    }
    if (diagnostic.severity === 'block') {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        'quality.project.validationIssue',
        'block',
        diagnostic.message,
        { actionId: diagnostic.actionId, path: diagnostic.path, sourceCode: diagnostic.code }
      );
    }
  }

  const fingerprintEvidence = projectFingerprintEvidence(evidence);
  const currentFingerprint = evidence.currentProject?.projectFingerprint ?? null;
  const uniqueExpectedFingerprints = [...new Set(fingerprintEvidence.map((item) => item.value))];
  if (uniqueExpectedFingerprints.length > 1) {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.fingerprintEvidenceMismatch',
      'block',
      'Integration pack fingerprint evidence disagrees',
      {
        expectedFingerprint: uniqueExpectedFingerprints.join(','),
        sources: fingerprintEvidence
      }
    );
  }
  for (const item of fingerprintEvidence) {
    if (!currentFingerprint || item.value === currentFingerprint) {
      continue;
    }
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.fingerprintMismatch',
      'block',
      'Integration plan project fingerprint does not match current project scan',
      { expectedFingerprint: item.value, currentFingerprint, artifact: item.source }
    );
  }

  if (plan?.policy?.allowPackageInstall !== false) {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.packageInstallAllowed',
      'block',
      'Integration plan allows package installation'
    );
  }

  if (plan?.policy?.allowProjectWrites !== false) {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.projectWritesAllowed',
      'block',
      'Integration plan allows project writes'
    );
  }

  const artifactMatches = [
    ['plan', evidence.plan],
    ['validationReport', evidence.validationReport],
    ['componentBindingsReport', evidence.componentBindingsReport],
    ['componentMap', evidence.componentMap],
    ['adapterLock', evidence.adapterLock],
    ['themeDeltaReport', evidence.themeDeltaReport],
    ['projectContextReport', evidence.projectContextReport],
    ['generationReport', evidence.generationReport],
    ['pageSpec', evidence.pageSpec]
  ];

  for (const [artifactName, artifactValue] of artifactMatches) {
    if (artifactValue == null) {
      continue;
    }
    for (const match of scanArtifactText(artifactName, artifactValue)) {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        match.code,
        match.severity,
        match.message,
        match.details
      );
    }
  }

  for (const action of plan.actions ?? []) {
    if (
      action.operation === 'write-file' &&
      action.supported === true &&
      !isApplyableSupportedWriteAction(action) &&
      !validationUnsupportedActionIds.has(action.id)
    ) {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        'quality.project.unsupportedWriteAction',
        'warn',
        `Action is review-only for guarded apply: ${action.id}`,
        { actionId: action.id, path: action.targetPath ?? null }
      );
    }

    const actionText = stableArtifactText(action);

    if (/:deep\b|::v-deep\b/.test(actionText)) {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        'quality.project.deepSelectorSuggested',
        'block',
        `Action evidence suggests prohibited deep selectors: ${action.id}`,
        { actionId: action.id }
      );
    }

    if (action.kind === 'delete-file' || action.kind === 'delete-dir' || action.operation === 'delete-file') {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        'quality.project.destructiveDeleteSuggested',
        'block',
        `Action suggests destructive delete behavior: ${action.id}`,
        { actionId: action.id, path: action.targetPath ?? null }
      );
    }
  }

  return {
    score: scoreFromDiagnostics(diagnostics),
    evidence: [
      'plan.schemaVersion',
      'validation.status',
      currentFingerprint ? 'projectFingerprint.current' : 'projectFingerprint.unavailable'
    ],
    diagnostics
  };
}
