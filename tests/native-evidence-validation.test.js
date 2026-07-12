import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createNativeEvidenceValidatorForTest } from '../src/production/evidence/validate-pack-core.js';
import { NATIVE_EVIDENCE_VALIDATION_CHECKS, validateNativeEvidencePack } from '../src/production/evidence/validate-pack.js';

test('validator publishes the twelve fail-closed checks in execution order', () => {
  assert.deepEqual(NATIVE_EVIDENCE_VALIDATION_CHECKS, [
    'schema-and-compatibility', 'original-sketch-identity', 'selection-identity',
    'index-hashes', 'file-checksums', 'paths-types-and-inventory', 'png-evidence',
    'layer-existence-and-frames', 'required-asset-completeness',
    'reference-completeness', 'font-completeness', 'export-diagnostics'
  ]);
});

test('public validation rejects trust, verifier, limit, and unknown overrides before file IO', async () => {
  for (const forbidden of ['trustPolicyPath', 'trustedPublicKey', 'verifySignature', 'producerAttestation', 'limits', 'unknown']) {
    await assert.rejects(
      () => validateNativeEvidencePack({ designFile: '/missing', packDir: '/missing', [forbidden]: true }),
      (error) => error.code === 'production.input.evidenceTrustOverrideForbidden'
    );
  }
  await assert.rejects(
    () => validateNativeEvidencePack({ designFile: '/missing', packDir: '/missing' }, { inspectFontFile() {} }),
    (error) => error.code === 'production.input.evidenceTrustOverrideForbidden'
  );
});

test('test validator requires explicit trust functions and cannot enlarge production limits', () => {
  assert.throws(() => createNativeEvidenceValidatorForTest({}), /loadConsumerTrust/);
  assert.throws(() => createNativeEvidenceValidatorForTest({ loadConsumerTrust() {}, verifyProducerAttestation() {}, limits: { maxEntries: 50_001 } }), /may not exceed/);
});

test('malformed pack is blocked without exposing untrusted evidence outputs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-invalid-pack-'));
  const packDir = join(root, 'pack');
  await mkdir(packDir);
  await writeFile(join(packDir, 'manifest.json'), '{}\n');
  const validate = createNativeEvidenceValidatorForTest({
    loadConsumerTrust: async () => ({}),
    verifyProducerAttestation: async () => ({ valid: false, diagnostics: [] })
  });
  const result = await validate({ designFile: join(root, 'missing.sketch'), packDir, selection: {}, fontSources: [] });
  assert.equal(result.status, 'blocked');
  assert.deepEqual(result.references, []);
  assert.deepEqual(result.assets, []);
  assert.deepEqual(result.fonts, []);
  assert.ok(result.diagnostics.some(({ code }) => code === 'production.evidence.rootFileMissing'));
});
