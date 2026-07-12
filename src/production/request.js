import { isAbsolute } from 'node:path';
import { assertSafePath, hashFile, hashJson, isContainedPath, readJsonArtifact } from '../codegen/artifacts.js';
import { validateProductionPolicy, validateProductionRequest } from './contracts.js';
import { createProductionDiagnostic } from './diagnostics.js';
import { DEFAULT_PRODUCTION_POLICY } from './policy.js';

function inputDiagnostic(code, message) {
  return createProductionDiagnostic({ code, severity: 'block', sourceLayerIds: [], evidenceRefs: [], owner: 'input', retryable: false, message, remediation: { action: 'fix-production-request', requiredInputs: ['valid production request'] } });
}
function paths(request) {
  return [['designFile', request.designFile], ['outDir', request.outDir], ...(request.policyFile ? [['policyFile', request.policyFile]] : []), ...(request.nativeEvidence?.packPath ? [['nativeEvidence.packPath', request.nativeEvidence.packPath]] : []), ...(request.fontSources ?? []).map((value, index) => [`fontSources[${index}]`, value])];
}
export async function verifyProductionRequest(request) {
  const contract = validateProductionRequest(request);
  if (!contract.valid) return { valid: false, request: null, policy: null, inputHashSet: {}, diagnostics: contract.diagnostics.map((entry) => inputDiagnostic('production.input.schemaInvalid', `${entry.path ?? 'request'}: ${entry.message}`)) };
  const relative = paths(request).find(([, value]) => !isAbsolute(value));
  if (relative) return { valid: false, request: null, policy: null, inputHashSet: {}, diagnostics: [inputDiagnostic('production.input.pathNotAbsolute', `${relative[0]} must be absolute.`)] };
  try {
    const designFile = await assertSafePath(request.designFile, 'designFile', { leafType: 'file' });
    const outDir = await assertSafePath(request.outDir, 'outDir', { mustExist: false, allowMissingLeaf: true, leafType: 'directory' });
    const packPath = request.nativeEvidence?.packPath ? await assertSafePath(request.nativeEvidence.packPath, 'nativeEvidence.packPath', { leafType: 'directory' }) : null;
    const fontSources = await Promise.all(request.fontSources.map((value) => assertSafePath(value, 'fontSource', { leafType: 'directory' })));
    const policyFile = request.policyFile ? await assertSafePath(request.policyFile, 'policyFile', { leafType: 'file' }) : null;
    if (packPath && isContainedPath(packPath, outDir)) return { valid: false, request: null, policy: null, inputHashSet: {}, diagnostics: [inputDiagnostic('production.input.outputContainedByEvidence', 'outDir must not be inside native evidence.')] };
    const policy = policyFile ? await readJsonArtifact(policyFile, 'production policy') : DEFAULT_PRODUCTION_POLICY;
    const policyValidation = validateProductionPolicy(policy);
    if (!policyValidation.valid) return { valid: false, request: null, policy: null, inputHashSet: {}, diagnostics: [inputDiagnostic('production.input.policyInvalid', 'Production policy is invalid.')] };
    const normalized = { ...request, designFile, outDir, nativeEvidence: { ...request.nativeEvidence, packPath }, fontSources, policyFile };
    return { valid: true, request: normalized, policy, inputHashSet: { request: hashJson(normalized), design: await hashFile(designFile), policy: policyFile ? await hashFile(policyFile) : hashJson(policy) }, diagnostics: [] };
  } catch {
    return { valid: false, request: null, policy: null, inputHashSet: {}, diagnostics: [inputDiagnostic('production.input.pathUnsafe', 'A production request path is missing, unsafe, or has changed.')] };
  }
}
