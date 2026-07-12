import { hashJson } from '../codegen/artifacts.js';
import { PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION, PRODUCTION_DIAGNOSTIC_OWNERS, PRODUCTION_REMEDIATION_ACTIONS, PRODUCTION_DIAGNOSTIC_SEVERITIES, validateProductionDiagnostic } from './contracts.js';

export { PRODUCTION_DIAGNOSTIC_OWNERS, PRODUCTION_DIAGNOSTIC_SEVERITIES, PRODUCTION_REMEDIATION_ACTIONS } from './contracts.js';

const REMEDIATION_FIELDS = new Set(['action', 'requiredInputs']);
const slug = (value) => String(value ?? 'diagnostic').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'diagnostic';

export function productionDiagnosticId({ code, sourceLayerIds = [], evidenceRefs = [] } = {}) {
  const digest = hashJson({ code, sourceLayerIds: [...sourceLayerIds].sort(), evidenceRefs: [...evidenceRefs].sort() }).slice(7, 19);
  return `diag-${slug(code).replace(/^production-/, '')}-${digest}`;
}

function validateRemediation(remediation) {
  if (remediation === null || remediation === undefined) return null;
  const unsupportedFields = Object.keys(remediation).filter((field) => !REMEDIATION_FIELDS.has(field));
  if (unsupportedFields.length) throw new Error(`unsupported remediation fields: ${unsupportedFields.join(', ')}`);
  if (!PRODUCTION_REMEDIATION_ACTIONS.includes(remediation.action)) throw new Error(`unsupported remediation action: ${remediation.action}`);
  if (!Array.isArray(remediation.requiredInputs)) throw new Error('remediation.requiredInputs must be an array');
  return { action: remediation.action, requiredInputs: [...remediation.requiredInputs] };
}

export function createProductionDiagnostic({ id = null, code, severity, sourceLayerIds = [], evidenceRefs = [], owner, retryable = false, message, remediation = null, ...extensions } = {}) {
  if (!PRODUCTION_DIAGNOSTIC_SEVERITIES.includes(severity)) throw new Error('production diagnostic severity must be info, block, or error');
  if (!PRODUCTION_DIAGNOSTIC_OWNERS.includes(owner)) throw new Error(`unsupported production diagnostic owner: ${owner}`);
  const diagnostic = { schemaVersion: PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION, id: id ?? productionDiagnosticId({ code, sourceLayerIds, evidenceRefs }), code, severity, sourceLayerIds: [...new Set(sourceLayerIds)], evidenceRefs: [...new Set(evidenceRefs)], owner, retryable: Boolean(retryable), message, remediation: validateRemediation(remediation), ...extensions };
  const validation = validateProductionDiagnostic(diagnostic);
  if (!validation.valid) throw new Error(validation.diagnostics.map((entry) => entry.message).join('; '));
  return diagnostic;
}
