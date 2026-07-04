export const HANDOFF_SCHEMA_VERSION = 'pixelrosetta.agent-handoff.v1';
export const VISUAL_EVIDENCE_SCHEMA_VERSION = 'pixelrosetta.visual-evidence.v1';
export const ADAPTER_VALIDATION_REPORT_SCHEMA_VERSION = 'pixelrosetta.adapter-validation-report.v1';

export function handoffDiagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

export function artifactStatus({ exists, required, schemaSupported = true }) {
  if (!exists && required) return 'missing';
  if (!exists) return 'optional-missing';
  if (!schemaSupported) return 'unsupported-schema';
  return 'ready';
}

export function readinessStatus({ artifacts = [], qualityGate = null, visualEvidence = null, diagnostics = [] } = {}) {
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) return 'blocked';
  if (artifacts.some((artifact) => artifact.required && artifact.status !== 'ready')) return 'blocked';
  if (qualityGate?.status === 'fail') return 'blocked';
  if (qualityGate?.status === 'warn') return 'needs-review';
  if (visualEvidence?.status === 'degraded' || visualEvidence?.status === 'partial') return 'needs-review';
  if (visualEvidence?.status === 'invalid') return 'needs-review';
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'warn')) return 'needs-review';
  return 'ready';
}
