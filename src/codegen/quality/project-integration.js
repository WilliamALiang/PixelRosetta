import { isApplyableSupportedWriteAction, validateIntegrationPlan } from '../integration/validate.js';
import { qualityDiagnostic } from './schema.js';

export { loadQualityEvidence } from './evidence.js';

const BLOCKED_EVIDENCE_PATTERN = /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add)\b|\b(?:exec|spawn)\s*\(|\brm\s+-rf\b/i;

function scoreFromDiagnostics(diagnostics) {
  let score = 1;
  for (const diagnostic of diagnostics) {
    if (diagnostic.severity === 'block') {
      score -= 0.35;
      continue;
    }
    if (diagnostic.severity === 'warn') {
      score -= 0.12;
    }
  }
  return Math.max(0, Number(score.toFixed(3)));
}

function planFingerprint(plan) {
  return plan?.project?.projectFingerprint ?? plan?.project?.fingerprint ?? null;
}

function pushUniqueDiagnostic(diagnostics, seen, code, severity, message, details = {}) {
  const key = JSON.stringify([code, details.actionId ?? null, details.path ?? null, details.expectedFingerprint ?? null, details.currentFingerprint ?? null, message]);
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  diagnostics.push(qualityDiagnostic(code, severity, message, details));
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

  if (validation.status === 'block') {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.validationBlocked',
      'block',
      'Integration plan validation is blocked'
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

  const expectedFingerprint = planFingerprint(plan);
  const currentFingerprint = evidence.currentProject?.projectFingerprint ?? null;
  if (expectedFingerprint && currentFingerprint && expectedFingerprint !== currentFingerprint) {
    pushUniqueDiagnostic(
      diagnostics,
      seen,
      'quality.project.fingerprintMismatch',
      'block',
      'Integration plan project fingerprint does not match current project scan',
      { expectedFingerprint, currentFingerprint }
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

  for (const action of plan.actions ?? []) {
    if (action.operation === 'write-file' && action.supported === true && !isApplyableSupportedWriteAction(action)) {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        'quality.project.unsupportedWriteAction',
        'warn',
        `Action is review-only for guarded apply: ${action.id}`,
        { actionId: action.id, path: action.targetPath ?? null }
      );
    }

    const evidenceText = Array.isArray(action.evidence)
      ? action.evidence.join(' ')
      : typeof action.evidence === 'string'
        ? action.evidence
        : '';
    const contentText = typeof action.content === 'string' ? action.content : '';
    const combinedText = `${evidenceText}\n${contentText}`;

    if (BLOCKED_EVIDENCE_PATTERN.test(combinedText)) {
      pushUniqueDiagnostic(
        diagnostics,
        seen,
        'quality.project.projectExecutionSuggested',
        'block',
        `Action evidence suggests unsafe project execution: ${action.id}`,
        { actionId: action.id }
      );
    }

    if (/:deep\b|::v-deep\b/.test(combinedText)) {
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
