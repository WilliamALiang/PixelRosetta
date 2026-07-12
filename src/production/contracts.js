export const PRODUCTION_REQUEST_SCHEMA_VERSION = 'pixelrosetta.production-request.v1';
export const PRODUCTION_POLICY_SCHEMA_VERSION = 'pixelrosetta.production-policy.v1';
export const PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION = 'pixelrosetta.production-diagnostic.v1';
export const DELIVERY_JOB_SCHEMA_VERSION = 'pixelrosetta.delivery-job.v1';
export const PRODUCTION_READINESS_SCHEMA_VERSION = 'pixelrosetta.production-readiness.v1';
export const PRODUCTION_REPORT_SCHEMA_VERSION = 'pixelrosetta.production-report.v1';
export const DELIVERY_MANIFEST_SCHEMA_VERSION = 'pixelrosetta.delivery-manifest.v1';
export const UI_DELIVERY_SCHEMA_VERSION = 'pixelrosetta.ui-delivery.v1';
export const COMPONENT_CONTRACTS_SCHEMA_VERSION = 'pixelrosetta.component-contracts.v1';
export const DEPENDENCY_REQUIREMENTS_SCHEMA_VERSION = 'pixelrosetta.dependency-requirements.v1';
export const VERIFICATION_CASES_SCHEMA_VERSION = 'pixelrosetta.verification-cases.v1';
export const UI_INTEGRATION_PLAN_SCHEMA_VERSION = 'pixelrosetta.ui-integration-plan.v1';
export const VUE_COMPILER_PLAN_SCHEMA_VERSION = 'pixelrosetta.vue-compiler-plan.v1';
export const FONT_REQUIREMENTS_SCHEMA_VERSION = 'pixelrosetta.font-requirements.v1';
export const GENERATION_INPUTS_SCHEMA_VERSION = 'pixelrosetta.generation-inputs.v1';
export const PRODUCTION_GATE_REPORT_SCHEMA_VERSION = 'pixelrosetta.production-gate-report.v1';
export const UI_PACKAGE_CERTIFICATE_SCHEMA_VERSION = 'pixelrosetta.ui-package-certificate.v1';
export const PUBLISHED_COMPATIBILITY_MATRIX_SCHEMA_VERSION = 'pixelrosetta.published-compatibility-matrix.v1';
export const PRODUCTION_PERFORMANCE_REPORT_SCHEMA_VERSION = 'pixelrosetta.production-performance-report.v1';
export const PRODUCTION_E2E_REPORT_SCHEMA_VERSION = 'pixelrosetta.production-e2e-report.v1';
export const GA_READINESS_SCHEMA_VERSION = 'pixelrosetta.ga-readiness.v1';
export const PHASE_B_CORPUS_REPLAY_RECEIPT_SCHEMA_VERSION = 'pixelrosetta.phase-b-corpus-replay-receipt.v1';
export const GA_PUBLICATION_STATE_SCHEMA_VERSION = 'pixelrosetta.ga-publication-state.v1';
export const GA_RELEASE_CHECK_SCHEMA_VERSION = 'pixelrosetta.ga-release-check.v1';
export const PRODUCTION_DIAGNOSTIC_SEVERITIES = Object.freeze(['info', 'block', 'error']);
export const PRODUCTION_DIAGNOSTIC_OWNERS = Object.freeze(['input', 'evidence-producer', 'importer', 'compiler', 'build', 'visual', 'responsive', 'accessibility', 'integration', 'environment']);
export const PRODUCTION_REMEDIATION_ACTIONS = Object.freeze(['fix-production-request', 'select-supported-artboard', 'use-supported-sketch-version', 'regenerate-native-evidence', 'provide-font-source', 'replace-unsupported-source-fact', 'revise-agent-decision', 'repair-generated-ui', 'restore-verifier-environment', 'retry-delivery', 'integrate-ui-package']);
export const DELIVERY_JOB_STATES = Object.freeze(['received', 'input-verified', 'evidence-verified', 'fact-ledger-complete', 'ui-generated', 'build-passed', 'visual-passed', 'responsive-passed', 'accessibility-passed', 'sealed', 'blocked', 'error', 'cancelled']);

const HASH = /^sha256:[a-f0-9]{64}$/;
const result = (diagnostics) => ({ valid: diagnostics.length === 0, diagnostics });
const diagnostic = (code, message, path) => ({ code, severity: 'error', message, ...(path ? { path } : {}) });

function objectInput(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireVersion(value, version, diagnostics) {
  if (!objectInput(value)) {
    diagnostics.push(diagnostic('schema.type', 'Artifact must be an object'));
    return false;
  }
  if (value.schemaVersion !== version) diagnostics.push(diagnostic('schema.version', `schemaVersion must be ${version}`, 'schemaVersion'));
  return true;
}

export function validateProductionRequest(value) {
  const diagnostics = [];
  if (!requireVersion(value, PRODUCTION_REQUEST_SCHEMA_VERSION, diagnostics)) return result(diagnostics);
  if (!Array.isArray(value.selection?.artboardIds) || value.selection.artboardIds.length === 0 || new Set(value.selection.artboardIds).size !== value.selection.artboardIds.length) {
    diagnostics.push(diagnostic('schema.selection.artboardIds', 'At least one unique artboard id is required', 'selection.artboardIds'));
  }
  if (value.target?.framework !== 'vue') diagnostics.push(diagnostic('schema.target.framework', 'framework must be vue', 'target.framework'));
  if (value.target?.language !== 'typescript') diagnostics.push(diagnostic('schema.target.language', 'language must be typescript', 'target.language'));
  if (value.target?.outputKind !== 'ui-package') diagnostics.push(diagnostic('schema.target.outputKind', 'outputKind must be ui-package', 'target.outputKind'));
  if (!['auto', 'pack', 'local'].includes(value.nativeEvidence?.mode)) diagnostics.push(diagnostic('schema.nativeEvidence.mode', 'Unsupported native evidence mode', 'nativeEvidence.mode'));
  if (value.nativeEvidence?.mode === 'pack' && !value.nativeEvidence.packPath) diagnostics.push(diagnostic('schema.nativeEvidence.packPath', 'pack mode requires packPath', 'nativeEvidence.packPath'));
  for (const field of ['designFile', 'outDir']) if (typeof value[field] !== 'string' || value[field].length === 0) diagnostics.push(diagnostic(`schema.${field}`, `${field} is required`, field));
  if (!Array.isArray(value.fontSources)) diagnostics.push(diagnostic('schema.fontSources', 'fontSources must be an array', 'fontSources'));
  return result(diagnostics);
}

export function validateProductionPolicy(value) {
  const diagnostics = [];
  if (!requireVersion(value, PRODUCTION_POLICY_SCHEMA_VERSION, diagnostics)) return result(diagnostics);
  const requiredGates = ['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence'];
  if (value.target?.framework !== 'vue' || value.target?.outputKind !== 'ui-package') diagnostics.push(diagnostic('schema.policy.target', 'Policy target must be Vue ui-package', 'target'));
  if (!Array.isArray(value.mandatoryGates) || requiredGates.some((gate) => !value.mandatoryGates.includes(gate))) diagnostics.push(diagnostic('schema.policy.mandatoryGates', 'All production gates are mandatory', 'mandatoryGates'));
  if (value.maxRepairIterations !== 3) diagnostics.push(diagnostic('schema.policy.repairIterations', 'maxRepairIterations must be 3', 'maxRepairIterations'));
  if (value.uncertaintyDisposition !== 'block' || value.unknownFactDisposition !== 'block') diagnostics.push(diagnostic('schema.policy.failClosed', 'Unknown facts and uncertainty must block'));
  return result(diagnostics);
}

export function validateProductionDiagnostic(value) {
  const diagnostics = [];
  if (!requireVersion(value, PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION, diagnostics)) return result(diagnostics);
  if (!PRODUCTION_DIAGNOSTIC_SEVERITIES.includes(value.severity)) diagnostics.push(diagnostic('schema.diagnostic.severity', 'Invalid production diagnostic severity', 'severity'));
  if (!PRODUCTION_DIAGNOSTIC_OWNERS.includes(value.owner)) diagnostics.push(diagnostic('schema.diagnostic.owner', 'Invalid production diagnostic owner', 'owner'));
  if (!String(value.code ?? '').startsWith('production.')) diagnostics.push(diagnostic('schema.diagnostic.code', 'Code must start with production.', 'code'));
  const allowed = ['action', 'requiredInputs'];
  if (value.remediation !== null && (!objectInput(value.remediation) || Object.keys(value.remediation).some((key) => !allowed.includes(key)) || !Array.isArray(value.remediation.requiredInputs))) diagnostics.push(diagnostic('schema.diagnostic.remediation', 'Remediation must contain enumerated data only', 'remediation'));
  return result(diagnostics);
}

export function validateDeliveryJob(value) {
  const diagnostics = [];
  if (!requireVersion(value, DELIVERY_JOB_SCHEMA_VERSION, diagnostics)) return result(diagnostics);
  if (!Array.isArray(value.transitions) || value.transitions.length === 0) diagnostics.push(diagnostic('schema.job.transitions', 'At least one transition is required', 'transitions'));
  if (!DELIVERY_JOB_STATES.includes(value.currentState)) diagnostics.push(diagnostic('schema.job.state', 'Unsupported delivery job state', 'currentState'));
  if (Array.isArray(value.transitions) && value.transitions.length > 0) {
    const last = value.transitions.at(-1);
    if (last?.nextState !== value.currentState || last?.jobId !== value.jobId || JSON.stringify(last?.inputHashSet) !== JSON.stringify(value.inputHashSet) || JSON.stringify(last?.artifactHashSet) !== JSON.stringify(value.artifactHashSet) || last?.policyHash !== value.policyHash || last?.toolVersion !== value.toolVersion) {
      diagnostics.push(diagnostic('schema.job.headMismatch', 'Job head must exactly match its last transition'));
    }
  }
  return result(diagnostics);
}

export function validateProductionReadiness(value) {
  const diagnostics = [];
  if (!requireVersion(value, PRODUCTION_READINESS_SCHEMA_VERSION, diagnostics)) return result(diagnostics);
  if (!['ready', 'blocked', 'error'].includes(value.status)) diagnostics.push(diagnostic('schema.readiness.status', 'Invalid readiness status', 'status'));
  for (const field of ['jobId', 'state', 'gates', 'artifacts', 'certificates']) if (field in value) diagnostics.push(diagnostic('schema.readiness.finalField', `Readiness cannot contain ${field}`, field));
  const capabilities = ['requestVerified', 'nativeEvidenceVerified', 'sketchCompatibilityVerified', 'factLedgerComplete'];
  if (value.status === 'ready' && (capabilities.some((name) => value.capabilities?.[name] !== true) || value.evidenceValidation?.status !== 'pass' || value.factLedger?.status !== 'complete' || value.unsupportedFacts?.length !== 0)) diagnostics.push(diagnostic('schema.readiness.readyEvidence', 'Ready requires complete verified evidence'));
  return result(diagnostics);
}

export function validateProductionReport(value) {
  const diagnostics = [];
  if (!requireVersion(value, PRODUCTION_REPORT_SCHEMA_VERSION, diagnostics)) return result(diagnostics);
  if (!['pass', 'blocked', 'error'].includes(value.status)) diagnostics.push(diagnostic('schema.report.status', 'Invalid report status', 'status'));
  if (value.status === 'pass' && (value.state !== 'sealed' || !value.certificates?.uiPackage)) diagnostics.push(diagnostic('schema.report.pass', 'Pass requires sealed state and UI-package certificate'));
  if (value.status !== 'pass' && (value.certificates?.uiPackage || value.certificates?.integration)) diagnostics.push(diagnostic('schema.report.certificate', 'Non-pass reports cannot contain certificates'));
  return result(diagnostics);
}

export function validateDeliveryManifest(value) {
  const diagnostics = [];
  if (!requireVersion(value, DELIVERY_MANIFEST_SCHEMA_VERSION, diagnostics)) return result(diagnostics);
  if (value.status !== 'pass') diagnostics.push(diagnostic('schema.manifest.status', 'Manifest status must be pass', 'status'));
  if (value.state !== 'sealed') diagnostics.push(diagnostic('schema.manifest.state', 'Manifest state must be sealed', 'state'));
  for (const field of ['requestHash', 'policyHash', 'reportHash']) if (!HASH.test(value[field] ?? '')) diagnostics.push(diagnostic(`schema.manifest.${field}`, `${field} must be a SHA-256 hash`, field));
  if (!Array.isArray(value.files)) diagnostics.push(diagnostic('schema.manifest.files', 'files must be an array', 'files'));
  if (Number.isNaN(Date.parse(value.sealedAt))) diagnostics.push(diagnostic('schema.manifest.sealedAt', 'sealedAt must be an ISO date-time', 'sealedAt'));
  return result(diagnostics);
}

const validators = new Map([
  [PRODUCTION_REQUEST_SCHEMA_VERSION, validateProductionRequest], [PRODUCTION_POLICY_SCHEMA_VERSION, validateProductionPolicy],
  [PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION, validateProductionDiagnostic], [DELIVERY_JOB_SCHEMA_VERSION, validateDeliveryJob],
  [PRODUCTION_READINESS_SCHEMA_VERSION, validateProductionReadiness], [PRODUCTION_REPORT_SCHEMA_VERSION, validateProductionReport],
  [DELIVERY_MANIFEST_SCHEMA_VERSION, validateDeliveryManifest],
  ...[UI_DELIVERY_SCHEMA_VERSION, COMPONENT_CONTRACTS_SCHEMA_VERSION, DEPENDENCY_REQUIREMENTS_SCHEMA_VERSION, VERIFICATION_CASES_SCHEMA_VERSION, UI_INTEGRATION_PLAN_SCHEMA_VERSION, VUE_COMPILER_PLAN_SCHEMA_VERSION, FONT_REQUIREMENTS_SCHEMA_VERSION, GENERATION_INPUTS_SCHEMA_VERSION, PRODUCTION_GATE_REPORT_SCHEMA_VERSION, UI_PACKAGE_CERTIFICATE_SCHEMA_VERSION, PUBLISHED_COMPATIBILITY_MATRIX_SCHEMA_VERSION, PRODUCTION_PERFORMANCE_REPORT_SCHEMA_VERSION, PRODUCTION_E2E_REPORT_SCHEMA_VERSION, GA_READINESS_SCHEMA_VERSION, PHASE_B_CORPUS_REPLAY_RECEIPT_SCHEMA_VERSION, GA_PUBLICATION_STATE_SCHEMA_VERSION, GA_RELEASE_CHECK_SCHEMA_VERSION].map((version) => [version, (value) => { const diagnostics = []; requireVersion(value, version, diagnostics); return result(diagnostics); }])
]);

export function validateProductionArtifact(schemaName, value) {
  const validator = validators.get(schemaName);
  return validator ? validator(value) : result([diagnostic('schema.unsupported', `Unsupported production schema: ${schemaName}`, 'schemaVersion')]);
}
