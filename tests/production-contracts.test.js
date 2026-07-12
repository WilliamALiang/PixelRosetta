import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  DELIVERY_JOB_SCHEMA_VERSION,
  DELIVERY_MANIFEST_SCHEMA_VERSION,
  PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION,
  PRODUCTION_POLICY_SCHEMA_VERSION,
  PRODUCTION_READINESS_SCHEMA_VERSION,
  PRODUCTION_REPORT_SCHEMA_VERSION,
  PRODUCTION_REQUEST_SCHEMA_VERSION,
  validateDeliveryJob,
  validateDeliveryManifest,
  validateProductionArtifact,
  validateProductionDiagnostic,
  validateProductionPolicy,
  validateProductionReadiness,
  validateProductionReport,
  validateProductionRequest
} from '../src/production/contracts.js';

const schemaCases = [
  ['production-request.v1.schema.json', PRODUCTION_REQUEST_SCHEMA_VERSION],
  ['production-policy.v1.schema.json', PRODUCTION_POLICY_SCHEMA_VERSION],
  ['production-diagnostic.v1.schema.json', PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION],
  ['delivery-job.v1.schema.json', DELIVERY_JOB_SCHEMA_VERSION],
  ['production-readiness.v1.schema.json', PRODUCTION_READINESS_SCHEMA_VERSION],
  ['production-report.v1.schema.json', PRODUCTION_REPORT_SCHEMA_VERSION],
  ['delivery-manifest.v1.schema.json', DELIVERY_MANIFEST_SCHEMA_VERSION]
];

function validRequest() {
  return {
    schemaVersion: PRODUCTION_REQUEST_SCHEMA_VERSION,
    designFile: '/tmp/design.sketch',
    selection: { artboardIds: ['artboard-home'] },
    nativeEvidence: { mode: 'auto', packPath: '/tmp/native-pack' },
    target: { framework: 'vue', language: 'typescript', outputKind: 'ui-package' },
    fontSources: ['/tmp/fonts'],
    policyFile: '/tmp/production-policy.v1.json',
    outDir: '/tmp/ui-delivery'
  };
}

function validDiagnostic() {
  return {
    schemaVersion: PRODUCTION_DIAGNOSTIC_SCHEMA_VERSION,
    id: 'diag-production-shape-unsupported-a1',
    code: 'production.shape.unsupported',
    severity: 'block',
    sourceLayerIds: ['a1'],
    evidenceRefs: ['fact-ledger.json#/facts/0'],
    owner: 'importer',
    retryable: false,
    message: 'The source shape has no safe production representation.',
    remediation: {
      action: 'replace-unsupported-source-fact',
      requiredInputs: ['supported Sketch layer']
    }
  };
}

test('publishes the seven exact v15.0 schema names', async () => {
  assert.deepEqual(schemaCases.map(([, version]) => version), [
    'pixelrosetta.production-request.v1',
    'pixelrosetta.production-policy.v1',
    'pixelrosetta.production-diagnostic.v1',
    'pixelrosetta.delivery-job.v1',
    'pixelrosetta.production-readiness.v1',
    'pixelrosetta.production-report.v1',
    'pixelrosetta.delivery-manifest.v1'
  ]);
  for (const [fileName, version] of schemaCases) {
    const schema = JSON.parse(await readFile(new URL(`../src/schema/production/${fileName}`, import.meta.url), 'utf8'));
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.equal(schema.properties.schemaVersion.const, version);
  }
});

test('validates production request invariants without dropping unknown fields', () => {
  const request = { ...validRequest(), producerExtension: { traceId: 'trace-a' } };
  assert.deepEqual(validateProductionRequest(request), { valid: true, diagnostics: [] });
  assert.deepEqual(request.producerExtension, { traceId: 'trace-a' });
  const invalid = validateProductionRequest({
    ...validRequest(),
    selection: { artboardIds: [] },
    target: { framework: 'react', language: 'typescript', outputKind: 'app' }
  });
  assert.equal(invalid.valid, false);
  assert.deepEqual(invalid.diagnostics.map((entry) => entry.code), [
    'schema.selection.artboardIds',
    'schema.target.framework',
    'schema.target.outputKind'
  ]);
});

test('rejects warning diagnostics and non-sealed delivery manifests', () => {
  assert.equal(validateProductionDiagnostic(validDiagnostic()).valid, true);
  assert.equal(validateProductionDiagnostic({ ...validDiagnostic(), severity: 'warning' }).valid, false);
  const manifest = {
    schemaVersion: DELIVERY_MANIFEST_SCHEMA_VERSION,
    jobId: 'job-a', status: 'pass', state: 'sealed',
    requestHash: `sha256:${'a'.repeat(64)}`,
    policyHash: `sha256:${'b'.repeat(64)}`,
    reportHash: `sha256:${'c'.repeat(64)}`,
    files: [], sealedAt: '2026-07-10T00:00:00.000Z'
  };
  assert.equal(validateDeliveryManifest(manifest).valid, true);
  assert.equal(validateDeliveryManifest({ ...manifest, status: 'blocked' }).valid, false);
  assert.equal(validateDeliveryManifest({ ...manifest, state: 'visual-passed' }).valid, false);
});

test('separates read-only capability readiness from final delivery reports', () => {
  const readiness = {
    schemaVersion: PRODUCTION_READINESS_SCHEMA_VERSION,
    status: 'ready', code: null,
    inputHashSet: { design: `sha256:${'a'.repeat(64)}` },
    policyHash: `sha256:${'b'.repeat(64)}`,
    capabilities: { requestVerified: true, nativeEvidenceVerified: true, sketchCompatibilityVerified: true, factLedgerComplete: true },
    diagnostics: [], evidenceValidation: { status: 'pass' }, factLedger: { status: 'complete' }, unsupportedFacts: []
  };
  assert.equal(validateProductionReadiness(readiness).valid, true);
  assert.equal(validateProductionReadiness({ ...readiness, status: 'pass', state: 'sealed', certificates: { uiPackage: {} } }).valid, false);
});

test('dispatches validation by the artifact schema name', () => {
  assert.equal(validateProductionArtifact(PRODUCTION_REQUEST_SCHEMA_VERSION, validRequest()).valid, true);
  const unsupported = validateProductionArtifact('pixelrosetta.production-request.v2', validRequest());
  assert.equal(unsupported.valid, false);
  assert.equal(unsupported.diagnostics[0].code, 'schema.unsupported');
});

test('exports a validator for every v15.0 production contract', () => {
  for (const validator of [validateProductionRequest, validateProductionPolicy, validateProductionDiagnostic, validateDeliveryJob, validateProductionReadiness, validateProductionReport, validateDeliveryManifest]) {
    assert.equal(typeof validator, 'function');
  }
});
