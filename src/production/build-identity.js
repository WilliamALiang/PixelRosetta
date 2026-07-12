import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isProductionCancellation, throwIfProductionCancelled } from './cancellation.js';
import { validateJsonSchema } from './schema-validator.js';

const HASH = /^sha256:[a-f0-9]{64}$/; const FULL_COMMIT = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/; const SEMVER = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/;
const DEFAULT_ATTESTATION_PATH = fileURLToPath(new URL('../../build/pixelrosetta-build-attestation.json', import.meta.url));
const DEFAULT_PACKAGE_JSON_PATH = fileURLToPath(new URL('../../package.json', import.meta.url));
const DEFAULT_TRUST_POLICY_PATH = fileURLToPath(new URL('../../config/trusted-evidence-producers.v1.json', import.meta.url));
function identityError(message, cause) { const error = new Error(`PixelRosetta build identity unavailable: ${message}`, cause ? { cause } : undefined); error.code = 'production.environment.buildIdentityUnavailable'; return error; }
const sameIdentity = (left, right) => left.dev === right.dev && left.ino === right.ino && left.size === right.size && left.mtimeMs === right.mtimeMs;
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
async function stableJsonFile(path, maxBytes, signal) {
  throwIfProductionCancelled(signal); if (!constants.O_NOFOLLOW) throw identityError('O_NOFOLLOW is unavailable'); const requested = resolve(path); const requestedLeaf = await lstat(requested);
  if (requestedLeaf.isSymbolicLink() || !requestedLeaf.isFile()) throw identityError(`build metadata is not a regular file: ${requested}`); const absolute = await realpath(requested); const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { const before = await handle.stat(); if (!before.isFile() || before.size <= 0 || before.size > maxBytes) throw identityError(`build metadata size is invalid: ${absolute}`); const bytes = await handle.readFile({ signal }); const after = await handle.stat(); const current = await lstat(absolute); if (bytes.length !== before.size || !sameIdentity(before, after) || !sameIdentity(after, current)) throw identityError(`build metadata changed during read: ${absolute}`); let value; try { value = JSON.parse(bytes.toString('utf8')); } catch (error) { throw identityError(`build metadata is not valid JSON: ${absolute}`, error); } return { value, sha256: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, identity: { dev: after.dev, ino: after.ino, size: after.size, mtimeMs: after.mtimeMs } }; } finally { await handle.close(); }
}

export async function loadPixelRosettaBuildIdentity({ attestationPath = DEFAULT_ATTESTATION_PATH, packageJsonPath = DEFAULT_PACKAGE_JSON_PATH, trustedPolicyPath = DEFAULT_TRUST_POLICY_PATH, signal } = {}) {
  try {
    const packageBefore = await stableJsonFile(packageJsonPath, 1024 * 1024, signal); const attestationBefore = await stableJsonFile(attestationPath, 64 * 1024, signal); const policyBefore = await stableJsonFile(trustedPolicyPath, 1024 * 1024, signal);
    const packageAfter = await stableJsonFile(packageJsonPath, 1024 * 1024, signal); const attestationAfter = await stableJsonFile(attestationPath, 64 * 1024, signal); const policyAfter = await stableJsonFile(trustedPolicyPath, 1024 * 1024, signal);
    if (!sameIdentity(packageBefore.identity, packageAfter.identity) || packageBefore.sha256 !== packageAfter.sha256 || !sameIdentity(attestationBefore.identity, attestationAfter.identity) || attestationBefore.sha256 !== attestationAfter.sha256 || !sameIdentity(policyBefore.identity, policyAfter.identity) || policyBefore.sha256 !== policyAfter.sha256) throw identityError('build metadata changed during attestation verification');
    const schema = JSON.parse(await readFile(new URL('../schema/production/trusted-evidence-producers.v1.schema.json', import.meta.url), 'utf8')); if (!validateJsonSchema({ schema, value: policyAfter.value }).valid) throw identityError('trusted evidence producer policy contract is invalid');
    const value = attestationAfter.value;
    if (!exactKeys(value, ['schemaVersion', 'packageName', 'packageVersion', 'commit', 'packageJsonSha256', 'trustedEvidenceProducerPolicySha256', 'build']) || value.schemaVersion !== 'pixelrosetta.build-attestation.v1' || value.packageName !== 'pixelrosetta' || !SEMVER.test(value.packageVersion) || !FULL_COMMIT.test(value.commit) || !HASH.test(value.packageJsonSha256) || !HASH.test(value.trustedEvidenceProducerPolicySha256) || !exactKeys(value.build, ['mode', 'builderId', 'sourceDateEpoch']) || value.build.mode !== 'release' || typeof value.build.builderId !== 'string' || !value.build.builderId || value.build.builderId.length > 128 || /[\u0000-\u001f\u007f]/.test(value.build.builderId) || !Number.isSafeInteger(value.build.sourceDateEpoch) || value.build.sourceDateEpoch < 0) throw identityError('attestation contract is invalid or not a release attestation');
    if (packageAfter.value.name !== value.packageName || packageAfter.value.version !== value.packageVersion || packageAfter.sha256 !== value.packageJsonSha256) throw identityError('attestation does not match the installed package.json');
    if (policyAfter.sha256 !== value.trustedEvidenceProducerPolicySha256) throw identityError('attestation does not match the installed evidence producer policy');
    return Object.freeze({ pixelRosettaVersion: value.packageVersion, commit: value.commit, packageJsonSha256: value.packageJsonSha256, buildAttestationSha256: attestationAfter.sha256, trustedEvidenceProducerPolicySha256: value.trustedEvidenceProducerPolicySha256, pixelRosettaBuild: Object.freeze({ ...value.build }) });
  } catch (error) { if (isProductionCancellation(error, signal) || error?.code === 'production.environment.buildIdentityUnavailable') throw error; throw identityError(error.message, error); }
}
