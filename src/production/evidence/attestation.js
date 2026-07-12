import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { dirname } from 'node:path';
import { hashJson, stableJson } from '../../codegen/artifacts.js';

const HASH = /^sha256:[a-f0-9]{64}$/;
function canonicalPackPath(path) {
  if (typeof path !== 'string' || path.startsWith('/') || path.includes('\\') || path.includes('\0')) throw new Error('attested evidence path is unsafe');
  const parts = path.split('/'); if (parts.some((part) => !part || part === '.' || part === '..')) throw new Error('attested evidence path is unsafe');
  if (!['layer-index.json', 'fonts.json', 'export-diagnostics.json'].includes(path) && !['reference', 'layers', 'fonts', 'assets'].includes(parts[0])) throw new Error('attested evidence path is outside admitted roots');
  return parts.join('/');
}
export function canonicalEvidenceRoot(records) {
  const normalized = records.map(({ path, byteLength, sha256 }) => { if (!Number.isSafeInteger(byteLength) || byteLength < 0 || !HASH.test(sha256 ?? '')) throw new Error('attested evidence record is invalid'); return { path: canonicalPackPath(path), byteLength, sha256 }; }).sort((left, right) => Buffer.from(left.path).compare(Buffer.from(right.path)));
  if (new Set(normalized.map(({ path }) => path)).size !== normalized.length) throw new Error('attested evidence paths must be unique');
  return hashJson(normalized);
}
export function nativeEvidenceManifestSemanticHash(manifest) { const { generatedAt: _generatedAt, producerAttestation: _producerAttestation, ...semantic } = manifest ?? {}; return hashJson(semantic); }
export function attestationPayload({ manifestCore, evidenceRootSha256 }) {
  if (!HASH.test(evidenceRootSha256 ?? '')) throw new Error('evidence root must be SHA-256');
  return { schemaVersion: 'pixelrosetta.native-evidence-producer-attestation.v1', source: { designSha256: manifestCore.originalSketchSha256, byteLength: manifestCore.originalSketchByteLength, sketchDocument: structuredClone(manifestCore.sketchDocument) }, selection: structuredClone(manifestCore.selection), producer: structuredClone(manifestCore.producer), indexHashes: structuredClone(manifestCore.indexHashes), evidenceRootSha256, manifestCoreSha256: hashJson(manifestCore), issuedAt: manifestCore.generatedAt };
}
function signatureBytes(signatureText) {
  if (typeof signatureText !== 'string' || !/^[A-Za-z0-9+/]+={0,2}\n$/.test(signatureText)) throw new Error('signature must use canonical Base64 plus one newline');
  const encoded = signatureText.slice(0, -1); const bytes = Buffer.from(encoded, 'base64'); if (`${bytes.toString('base64')}\n` !== signatureText) throw new Error('signature must use canonical Base64 plus one newline'); return bytes;
}
export function verifyDetachedProducerAttestation({ attestation, signatureText, publicKey, manifestCore, evidenceRootSha256 }) {
  const expected = attestationPayload({ manifestCore, evidenceRootSha256 });
  if (stableJson(attestation) !== stableJson(expected)) return false;
  const bytes = Buffer.from(`${stableJson(attestation)}\n`, 'utf8');
  try { return verify(null, bytes, publicKey, signatureBytes(signatureText)); } catch (error) { if (/canonical Base64/.test(error.message)) throw error; return false; }
}

const FIXED_PRODUCER_KEY_PATH = '/Library/Application Support/PixelRosetta/native-evidence-producer-ed25519.pem';
function signerUnavailable() { const error = new Error('Fixed native evidence producer signing identity is unavailable.'); error.code = 'production.environment.evidenceProducerSignerUnavailable'; return error; }

export async function signWithFixedEvidenceProducerIdentity({ attestation, signal }) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  let handle;
  try {
    const parent = dirname(FIXED_PRODUCER_KEY_PATH); if (await realpath(parent) !== parent) throw signerUnavailable(); const parentInfo = await lstat(parent); if (parentInfo.uid !== 0 || (parentInfo.mode & 0o022) !== 0 || parentInfo.isSymbolicLink()) throw signerUnavailable();
    const before = await lstat(FIXED_PRODUCER_KEY_PATH); const uid = typeof process.getuid === 'function' ? process.getuid() : before.uid;
    if (before.isSymbolicLink() || !before.isFile() || before.uid !== uid || (before.mode & 0o777) !== 0o600 || !constants.O_NOFOLLOW) throw signerUnavailable();
    handle = await open(FIXED_PRODUCER_KEY_PATH, constants.O_RDONLY | constants.O_NOFOLLOW); const opened = await handle.stat(); if (opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size || opened.mtimeMs !== before.mtimeMs || opened.size > 64 * 1024) throw signerUnavailable();
    const pem = await handle.readFile(); const after = await handle.stat(); if (after.dev !== opened.dev || after.ino !== opened.ino || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs) throw signerUnavailable();
    const privateKey = createPrivateKey(pem); if (privateKey.asymmetricKeyType !== 'ed25519') throw signerUnavailable(); const publicDer = createPublicKey(privateKey).export({ type: 'spki', format: 'der' }); const keyId = `ed25519:${createHash('sha256').update(publicDer).digest('hex')}`;
    const attestationBytes = Buffer.from(`${stableJson(attestation)}\n`); const signatureBytes = Buffer.from(`${sign(null, attestationBytes, privateKey).toString('base64')}\n`, 'ascii');
    return { keyId, attestationBytes, signatureBytes };
  } catch (error) { if (error.name === 'AbortError' || error.code === 'production.environment.evidenceProducerSignerUnavailable') throw error; throw signerUnavailable(); } finally { await handle?.close(); }
}
