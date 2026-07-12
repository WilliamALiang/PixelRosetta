import { hashJson } from '../codegen/artifacts.js';
import { createProductionDiagnostic } from './diagnostics.js';
import { verifyUiPackage } from './verification/verify-package.js';

export const SEALED_CHECKPOINT_SCHEMA_VERSION = 'pixelrosetta.sealed-checkpoint.v1';
export const CANONICAL_PRODUCTION_REPORT_IDS = Object.freeze(['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence']);
export function hashProductionGateReport(report) { const { reportHash: _ignored, ...content } = report ?? {}; return hashJson(content); }
function drift() { return createProductionDiagnostic({ code: 'production.job.sealedArtifactDrift', severity: 'block', sourceLayerIds: [], evidenceRefs: [], owner: 'environment', retryable: false, message: 'The sealed delivery failed cryptographic resume verification.', remediation: { action: 'retry-delivery', requiredInputs: ['untampered sealed checkpoint and package'] }, failureClass: 'integrity' }); }

export function validateCanonicalGateReportSet(report, { validateArtifact = () => ({ valid: false }) } = {}) {
  const gateReports = report?.gateReports;
  if (!Array.isArray(gateReports) || JSON.stringify(gateReports.map(({ gate }) => gate)) !== JSON.stringify(CANONICAL_PRODUCTION_REPORT_IDS)) return { valid: false, diagnostics: [{ code: 'production.gate.reportSetInvalid' }] };
  const diagnostics = [];
  for (const gateReport of gateReports) if (!validateArtifact('pixelrosetta.production-gate-report.v1', gateReport).valid || gateReport.status !== 'pass' || gateReport.reportHash !== hashProductionGateReport(gateReport)) diagnostics.push({ code: 'production.gate.reportInvalid', gate: gateReport.gate });
  return { valid: diagnostics.length === 0, diagnostics };
}

export async function verifySealedDeliveryCheckpoint({ job } = {}) {
  if (job?.currentState !== 'sealed') return { valid: false, report: null, diagnostics: [drift()] };
  if (!job.sealedResult?.packageDir || !job.sealedResult?.report) return { valid: false, report: null, diagnostics: [drift()] };
  const verified = await verifyUiPackage({ packageDir: job.sealedResult.packageDir });
  if (verified.status !== 'pass') return { valid: false, report: null, diagnostics: [drift(), ...verified.diagnostics] };
  return { valid: true, report: job.sealedResult.report, diagnostics: [] };
}
