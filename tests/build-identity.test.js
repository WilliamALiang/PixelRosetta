import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { loadPixelRosettaBuildIdentity } from '../src/production/build-identity.js';

const sha256 = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
async function fixture(overrides = {}) {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-build-id-')); await mkdir(join(root, 'build')); await mkdir(join(root, 'config'));
  const packageJsonPath = join(root, 'package.json'); const trustedPolicyPath = join(root, 'config', 'trusted-evidence-producers.v1.json'); const attestationPath = join(root, 'build', 'pixelrosetta-build-attestation.json');
  const packageBytes = Buffer.from('{"name":"pixelrosetta","version":"1.0.0"}\n');
  const policyBytes = await readFile(new URL('../config/trusted-evidence-producers.v1.json', import.meta.url)); await writeFile(packageJsonPath, packageBytes); await writeFile(trustedPolicyPath, policyBytes);
  const attestation = { schemaVersion: 'pixelrosetta.build-attestation.v1', packageName: 'pixelrosetta', packageVersion: '1.0.0', commit: 'b'.repeat(40), packageJsonSha256: sha256(packageBytes), trustedEvidenceProducerPolicySha256: sha256(policyBytes), build: { mode: 'release', builderId: 'fixture-ci', sourceDateEpoch: 1783612800 }, ...overrides };
  await writeFile(attestationPath, `${JSON.stringify(attestation)}\n`); return { attestationPath, packageJsonPath, trustedPolicyPath };
}

test('build identity binds full commit, package bytes, trust policy, and release builder', async () => {
  const value = await loadPixelRosettaBuildIdentity(await fixture());
  assert.equal(value.commit, 'b'.repeat(40)); assert.equal(value.pixelRosettaBuild.mode, 'release'); assert.match(value.buildAttestationSha256, /^sha256:/);
});

for (const overrides of [{ commit: 'short' }, { packageJsonSha256: `sha256:${'0'.repeat(64)}` }, { build: { mode: 'development', builderId: 'fixture', sourceDateEpoch: 0 } }]) {
  test('build identity rejects non-release or mismatched attestations', async () => {
    const paths = await fixture(overrides);
    await assert.rejects(() => loadPixelRosettaBuildIdentity(paths), (error) => error.code === 'production.environment.buildIdentityUnavailable');
  });
}
