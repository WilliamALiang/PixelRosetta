import { PRODUCTION_POLICY_SCHEMA_VERSION } from './contracts.js';
import { createProductionDiagnostic } from './diagnostics.js';

export const DEFAULT_PRODUCTION_POLICY = Object.freeze({ schemaVersion: PRODUCTION_POLICY_SCHEMA_VERSION, policyVersion: '15.4.0', target: Object.freeze({ framework: 'vue', outputKind: 'ui-package' }), thresholds: Object.freeze({ semanticRole: 0.95, componentLibraryBinding: 0.95, responsiveLayoutInference: 0.9, nativeAssetIdentity: 'exact' }), mandatoryGates: Object.freeze(['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence']), maxRepairIterations: 3, uncertaintyDisposition: 'block', unknownFactDisposition: 'block' });
const blockDiagnostic = (input) => createProductionDiagnostic({ severity: 'block', retryable: false, remediation: null, ...input });

function unsupportedFactDiagnostic(fact) {
  const unknownClass = fact.reason === 'unknown-sketch-class';
  return blockDiagnostic({ code: unknownClass ? 'production.sketch.classUnsupported' : 'production.fact.unsupported', sourceLayerIds: fact.sourceLayerIds ?? [], evidenceRefs: fact.evidenceRefs ?? [], owner: 'importer', message: unknownClass ? `Sketch class ${fact.sourceKind ?? 'unknown'} is not registered for production.` : `Required source fact ${fact.category ?? 'unknown'} is unsupported.`, remediation: { action: unknownClass ? 'use-supported-sketch-version' : 'replace-unsupported-source-fact', requiredInputs: [unknownClass ? 'supported Sketch class' : 'supported source fact'] } });
}
function legacyDiagnostic(entry) {
  if (!['warning', 'warn'].includes(entry?.severity)) return null;
  return blockDiagnostic({ code: 'production.legacy.warningRejected', sourceLayerIds: entry.sourceLayerIds ?? [], evidenceRefs: [], owner: 'compiler', message: `Production cannot pass with unresolved diagnostic ${entry.code ?? 'unknown'}.`, remediation: { action: 'repair-generated-ui', requiredInputs: [entry.code ?? 'legacy diagnostic'] } });
}
function singleBlock(code, owner, message, remediation) { return [blockDiagnostic({ code, sourceLayerIds: [], evidenceRefs: [], owner, message, remediation })]; }
function gateOwner(gate) { return gate === 'evidence' ? 'evidence-producer' : gate === 'determinism' ? 'build' : gate; }
function gateDiagnostics(gateReports, policy) {
  const reports = new Map((gateReports ?? []).map((report) => [report.gate, report]));
  const diagnostics = [];
  for (const gate of policy.mandatoryGates) {
    const report = reports.get(gate);
    const common = { sourceLayerIds: report?.sourceLayerIds ?? [], evidenceRefs: report?.evidenceRefs ?? [], owner: gateOwner(gate) };
    if (!report) diagnostics.push(blockDiagnostic({ ...common, code: 'production.gate.missing', message: `Mandatory ${gate} gate report is missing.`, remediation: { action: 'retry-delivery', requiredInputs: [`${gate} gate report`] } }));
    else if (report.status === 'skipped') diagnostics.push(blockDiagnostic({ ...common, code: 'production.gate.skipped', message: `Mandatory ${gate} gate was skipped.`, remediation: { action: 'restore-verifier-environment', requiredInputs: [`runnable ${gate} gate`] } }));
    else if (report.status !== 'pass') diagnostics.push(blockDiagnostic({ ...common, code: 'production.gate.failed', message: `Mandatory ${gate} gate did not pass.`, remediation: { action: 'repair-generated-ui', requiredInputs: [`${gate} gate evidence`] } }));
  }
  return diagnostics;
}

export function evaluateProductionPolicy({ factLedger = null, unsupportedFacts = [], evidenceValidation = null, compilerPlan = null, gateReports = [], diagnostics = [] } = {}, policy = DEFAULT_PRODUCTION_POLICY) {
  const requiredUnsupportedFacts = [...(factLedger?.facts ?? []).filter((fact) => fact.status === 'unsupported' && fact.productionImpact === 'required'), ...unsupportedFacts.filter((fact) => fact.productionImpact === 'required')];
  const productionDiagnostics = [
    ...(factLedger?.status === 'complete' ? [] : singleBlock('production.factLedger.incomplete', 'importer', 'A complete Sketch Fact Ledger is required for production.', { action: 'retry-delivery', requiredInputs: ['complete Fact Ledger'] })),
    ...requiredUnsupportedFacts.map(unsupportedFactDiagnostic), ...diagnostics.map(legacyDiagnostic).filter(Boolean), ...diagnostics.filter((entry) => entry?.schemaVersion === 'pixelrosetta.production-diagnostic.v1'),
    ...(evidenceValidation?.status === 'pass' ? [] : singleBlock('production.evidence.unverified', 'evidence-producer', 'Validated native reference evidence is required for production.', { action: 'regenerate-native-evidence', requiredInputs: ['pixelrosetta.native-evidence-pack.v2'] })),
    ...(compilerPlan?.status === 'pass' && (compilerPlan.uncertainties ?? []).length === 0 ? [] : singleBlock('production.compiler.unresolved', 'compiler', 'The production compiler plan contains an unresolved decision.', { action: 'revise-agent-decision', requiredInputs: ['schema-validated agent decision patch'] })),
    ...gateDiagnostics(gateReports, policy)
  ];
  return { status: productionDiagnostics.some((entry) => ['block', 'error'].includes(entry.severity)) ? 'blocked' : 'pass', diagnostics: productionDiagnostics };
}
