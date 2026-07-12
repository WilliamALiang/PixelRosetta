import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { stableJson } from '../src/codegen/artifacts.js';
import { attestationPayload } from '../src/production/evidence/attestation.js';
import { loadFixedEvidenceProducerTrust, verifyProducerAttestation } from '../src/production/evidence/trust.js';

const hash = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const digest = (value) => `sha256:${value.repeat(64)}`;

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-trust-'));
  await mkdir(join(root, 'config'));
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const keyId = `release:${createHash('sha256').update(spki).digest('hex')}`;
  const policy = { schemaVersion: 'pixelrosetta.trusted-evidence-producers.v1', policyVersion: 'test-v1', keys: [{ keyId, algorithm: 'ed25519', publicKeySpkiBase64: spki.toString('base64'), status: 'active', allowedBuilderIds: ['ci'], allowedRendererTeamIds: ['TEAMID1234'], allowedBundleIdentifiers: ['com.example.sketch'] }], revokedAttestationSha256: [] };
  const policyBytes = Buffer.from(`${stableJson(policy)}\n`);
  await writeFile(join(root, 'config', 'trusted-evidence-producers.v1.json'), policyBytes);
  await writeFile(join(root, 'config', 'pixelrosetta.build-attestation.v1.json'), `${JSON.stringify({ schemaVersion: 'pixelrosetta.build-attestation.v1', trustedEvidenceProducerPolicySha256: hash(policyBytes) })}\n`);
  return { root, privateKey, keyId };
}

function manifest() {
  return { originalSketchSha256: digest('a'), originalSketchByteLength: 100, sketchDocument: { version: 1 }, selection: { pageIds: ['p'], artboardIds: ['a'] }, producer: { bundleIdentifier: 'com.example.sketch', teamIdentifier: 'TEAMID1234', designatedRequirement: 'fixture', rendererPolicySha256: digest('b'), sketchAppVersion: '100.2', sketchBuild: '12345', sketchtoolVersion: '100.2.1', executableSha256: digest('c'), pixelRosettaVersion: '1.0.0', commit: 'd'.repeat(40), packageJsonSha256: digest('e'), buildAttestationSha256: digest('f'), trustedEvidenceProducerPolicySha256: digest('1'), pixelRosettaBuild: { mode: 'release', builderId: 'ci', sourceDateEpoch: 0 } }, indexHashes: { layerIndex: digest('2'), fonts: digest('3'), exportDiagnostics: digest('4') }, generatedAt: '2026-07-10T00:00:00.000Z' };
}

test('fixed trust loader requires the policy hash pinned by build identity', async () => {
  const value = await fixture();
  const trust = await loadFixedEvidenceProducerTrust({ distributionRoot: value.root });
  assert.equal(trust.policy.keys[0].keyId, value.keyId);
  await writeFile(join(value.root, 'config', 'trusted-evidence-producers.v1.json'), '{}\n');
  await assert.rejects(() => loadFixedEvidenceProducerTrust({ distributionRoot: value.root }), (error) => error.code === 'production.environment.evidenceProducerTrustUnavailable');
});

test('repository distribution admits only the provisioned GA producer identity', async () => {
  const trust = await loadFixedEvidenceProducerTrust();
  const active = trust.policy.keys.filter(({ status }) => status === 'active');
  assert.equal(active.length, 1);
  assert.deepEqual(active[0].allowedBuilderIds, ['local-canonical-phase-a']);
  assert.deepEqual(active[0].allowedRendererTeamIds, ['WUGMZZ5K46']);
  assert.deepEqual(active[0].allowedBundleIdentifiers, ['com.bohemiancoding.sketch3']);
});

test('producer verification requires admitted Ed25519 identity and exact manifest semantics', async () => {
  const value = await fixture(); const trust = await loadFixedEvidenceProducerTrust({ distributionRoot: value.root });
  const core = manifest(); const evidenceRootSha256 = digest('9'); const attestation = attestationPayload({ manifestCore: core, evidenceRootSha256 });
  const attestationBytes = Buffer.from(`${stableJson(attestation)}\n`); const signature = sign(null, attestationBytes, value.privateKey); const signatureBytes = Buffer.from(`${signature.toString('base64')}\n`);
  const link = { algorithm: 'ed25519', keyId: value.keyId, payloadSha256: hash(attestationBytes), signatureSha256: hash(signatureBytes), evidenceRootSha256, manifestCoreSha256: attestation.manifestCoreSha256 };
  const result = await verifyProducerAttestation({ consumerTrust: trust, manifest: { ...core, producerAttestation: link }, attestation, attestationBytes, signatureBytes, evidenceRootSha256 });
  assert.equal(result.valid, true);
  const changed = structuredClone(core); changed.selection.artboardIds = ['other'];
  assert.equal((await verifyProducerAttestation({ consumerTrust: trust, manifest: { ...changed, producerAttestation: link }, attestation, attestationBytes, signatureBytes, evidenceRootSha256 })).valid, false);
});
