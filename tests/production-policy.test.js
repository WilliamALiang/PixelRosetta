import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRODUCTION_DIAGNOSTIC_OWNERS, PRODUCTION_REMEDIATION_ACTIONS, createProductionDiagnostic, productionDiagnosticId } from '../src/production/diagnostics.js';
import { DEFAULT_PRODUCTION_POLICY, evaluateProductionPolicy } from '../src/production/policy.js';

const passingGateReports = () => DEFAULT_PRODUCTION_POLICY.mandatoryGates.map((gate) => ({ gate, status: 'pass' }));
const passingInput = (overrides = {}) => ({ factLedger: { status: 'complete', facts: [] }, unsupportedFacts: [], evidenceValidation: { status: 'pass', diagnostics: [] }, compilerPlan: { status: 'pass', uncertainties: [] }, gateReports: passingGateReports(), diagnostics: [], ...overrides });

test('creates deterministic schema-valid production diagnostics', () => {
  const input = { code: 'production.shape.unsupported', severity: 'block', sourceLayerIds: ['shape-a'], evidenceRefs: ['fact-ledger.json#/facts/4'], owner: 'importer', retryable: false, message: 'The source shape is unsupported.', remediation: { action: 'replace-unsupported-source-fact', requiredInputs: ['supported Sketch layer'] } };
  const diagnostic = createProductionDiagnostic(input);
  assert.equal(diagnostic.schemaVersion, 'pixelrosetta.production-diagnostic.v1');
  assert.equal(diagnostic.id, productionDiagnosticId(input));
  assert.equal(createProductionDiagnostic(input).id, diagnostic.id);
  assert.ok(PRODUCTION_DIAGNOSTIC_OWNERS.includes('evidence-producer'));
  assert.ok(PRODUCTION_REMEDIATION_ACTIONS.includes('regenerate-native-evidence'));
});

test('rejects warning severity and executable remediation fields', () => {
  assert.throws(() => createProductionDiagnostic({ code: 'production.legacy.warning', severity: 'warning', owner: 'compiler', message: 'A legacy warning leaked into production.' }), /severity must be info, block, or error/);
  assert.throws(() => createProductionDiagnostic({ code: 'production.repair.unsafe', severity: 'block', owner: 'compiler', message: 'Unsafe remediation.', remediation: { action: 'repair-generated-ui', requiredInputs: [], command: 'rm -rf /' } }), /unsupported remediation fields: command/);
});

test('passes only when facts, evidence, compiler plan, and every gate pass', () => {
  assert.deepEqual(evaluateProductionPolicy(passingInput()), { status: 'pass', diagnostics: [] });
});

test('blocks required unsupported facts and converts legacy warnings into blocks', () => {
  const decision = evaluateProductionPolicy(passingInput({ unsupportedFacts: [{ sourceLayerIds: ['future-layer'], sourceKind: 'futureSketchLayer', category: 'layer.class', reason: 'unknown-sketch-class', productionImpact: 'required' }], diagnostics: [{ code: 'assetExport.vectorRasterFallbackUsed', severity: 'warning', message: 'A non-native raster fallback was used.', sourceLayerIds: ['future-layer'] }] }));
  assert.equal(decision.status, 'blocked');
  assert.deepEqual(decision.diagnostics.map((entry) => entry.code), ['production.sketch.classUnsupported', 'production.legacy.warningRejected']);
  assert.ok(decision.diagnostics.every((entry) => entry.severity === 'block'));
});

test('blocks missing, skipped, failed, or error gate evidence without returning error', () => {
  const decision = evaluateProductionPolicy(passingInput({ gateReports: [{ gate: 'build', status: 'pass' }, { gate: 'visual', status: 'error' }, { gate: 'responsive', status: 'skipped' }] }));
  assert.equal(decision.status, 'blocked');
  assert.notEqual(decision.status, 'error');
  assert.ok(decision.diagnostics.some((entry) => entry.code === 'production.gate.failed'));
  assert.ok(decision.diagnostics.some((entry) => entry.code === 'production.gate.skipped'));
  assert.ok(decision.diagnostics.some((entry) => entry.code === 'production.gate.missing'));
});
