import { constants } from 'node:fs';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { stableJson } from '../../codegen/artifacts.js';
import { validateJsonSchema } from '../schema-validator.js';
import { createProductionDiagnostic } from '../diagnostics.js';
import { attestationPayload } from './attestation.js';

const DEFAULT_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const POLICY_PATH = 'config/trusted-evidence-producers.v1.json';
const BUILD_PATH = 'config/pixelrosetta.build-attestation.v1.json';
const sha256 = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

function unavailable() {
  const error = new Error('Fixed evidence producer trust is unavailable.');
  error.code = 'production.environment.evidenceProducerTrustUnavailable';
  return error;
}

async function stableDistributionRead(root, relativePath, maxBytes = 1024 * 1024) {
  const canonicalRoot = await realpath(root); const path = join(root, ...relativePath.split('/'));
  const parent = await realpath(dirname(path)); const rel = relative(canonicalRoot, parent);
  if (rel === '..' || rel.startsWith(`..${sep}`)) throw unavailable();
  const before = await lstat(path); if (before.isSymbolicLink() || !before.isFile() || before.size > maxBytes || !constants.O_NOFOLLOW) throw unavailable();
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const opened = await handle.stat(); if (opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size || opened.mtimeMs !== before.mtimeMs) throw unavailable();
    const bytes = await handle.readFile(); const after = await handle.stat(); const pathAfter = await lstat(path);
    if (after.dev !== opened.dev || after.ino !== opened.ino || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || pathAfter.dev !== after.dev || pathAfter.ino !== after.ino) throw unavailable();
    return bytes;
  } finally { await handle.close(); }
}

function canonicalBase64(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64'); return bytes.toString('base64') === value ? bytes : null;
}

export async function loadFixedEvidenceProducerTrust({ distributionRoot = DEFAULT_ROOT, signal } = {}) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  try {
    const [buildBytes, policyBytes, schemaBytes] = await Promise.all([
      stableDistributionRead(distributionRoot, BUILD_PATH),
      stableDistributionRead(distributionRoot, POLICY_PATH),
      readFile(new URL('../../schema/production/trusted-evidence-producers.v1.schema.json', import.meta.url))
    ]);
    const buildIdentity = JSON.parse(buildBytes.toString('utf8')); const policy = JSON.parse(policyBytes.toString('utf8')); const schema = JSON.parse(schemaBytes.toString('utf8'));
    if (buildIdentity.schemaVersion !== 'pixelrosetta.build-attestation.v1' || buildIdentity.trustedEvidenceProducerPolicySha256 !== sha256(policyBytes)) throw unavailable();
    const validation = validateJsonSchema({ schema, value: policy }); if (!validation.valid) throw unavailable();
    if (new Set(policy.keys.map(({ keyId }) => keyId)).size !== policy.keys.length) throw unavailable();
    for (const key of policy.keys) if (!canonicalBase64(key.publicKeySpkiBase64)) throw unavailable();
    return { buildIdentity, policy, policySha256: sha256(policyBytes), distributionRoot };
  } catch (error) { if (error.code === 'production.environment.evidenceProducerTrustUnavailable' || error.name === 'AbortError') throw error; throw unavailable(); }
}

function invalidDiagnostic() {
  return createProductionDiagnostic({ code: 'production.evidence.producerAttestationInvalid', severity: 'block', owner: 'evidence-producer', retryable: true, message: 'Detached producer attestation is invalid or not admitted.', evidenceRefs: [], sourceLayerIds: [], remediation: { action: 'regenerate-native-evidence', requiredInputs: ['trusted native evidence pack'] } });
}

function canonicalSignature(bytes) {
  const text = Buffer.from(bytes ?? []).toString('ascii');
  if (!/^[A-Za-z0-9+/]+={0,2}\n$/.test(text)) return null;
  const raw = Buffer.from(text.slice(0, -1), 'base64'); return `${raw.toString('base64')}\n` === text ? raw : null;
}

export async function verifyProducerAttestation({ consumerTrust, manifest, attestation, attestationBytes, signatureBytes, evidenceRootSha256 }) {
  try {
    const link = manifest?.producerAttestation; if (!link || link.algorithm !== 'ed25519') throw new Error('invalid');
    const { producerAttestation: _link, ...manifestCore } = manifest;
    const effectiveRoot = evidenceRootSha256 ?? link.evidenceRootSha256;
    const expected = attestationPayload({ manifestCore, evidenceRootSha256: effectiveRoot });
    if (stableJson(attestation) !== stableJson(expected)) throw new Error('invalid');
    if (!Buffer.from(attestationBytes).equals(Buffer.from(`${stableJson(attestation)}\n`))) throw new Error('invalid');
    if (sha256(attestationBytes) !== link.payloadSha256 || sha256(signatureBytes) !== link.signatureSha256 || expected.manifestCoreSha256 !== link.manifestCoreSha256 || expected.evidenceRootSha256 !== link.evidenceRootSha256) throw new Error('invalid');
    if (consumerTrust.policy.revokedAttestationSha256.includes(link.payloadSha256)) throw new Error('revoked');
    const keys = consumerTrust.policy.keys.filter(({ keyId }) => keyId === link.keyId); if (keys.length !== 1 || keys[0].status !== 'active' || keys[0].algorithm !== 'ed25519') throw new Error('untrusted');
    const key = keys[0]; const producer = manifestCore.producer;
    if (!key.allowedBuilderIds.includes(producer.pixelRosettaBuild.builderId) || !key.allowedRendererTeamIds.includes(producer.teamIdentifier) || !key.allowedBundleIdentifiers.includes(producer.bundleIdentifier)) throw new Error('identity');
    const spki = canonicalBase64(key.publicKeySpkiBase64); const signature = canonicalSignature(signatureBytes); if (!spki || !signature) throw new Error('encoding');
    const publicKey = createPublicKey({ key: spki, format: 'der', type: 'spki' });
    if (publicKey.asymmetricKeyType !== 'ed25519' || !verify(null, attestationBytes, publicKey, signature)) throw new Error('signature');
    return { valid: true, diagnostics: [], evidenceRootSha256: effectiveRoot, manifestCoreSha256: expected.manifestCoreSha256 };
  } catch { return { valid: false, diagnostics: [invalidDiagnostic()] }; }
}
