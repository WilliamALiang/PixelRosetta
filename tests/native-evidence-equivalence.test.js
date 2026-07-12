import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';

import { stableJson } from '../src/codegen/artifacts.js';
import { createNativeEvidenceProducerForTest } from '../src/production/evidence/produce-pack-core.js';
import { createNativeEvidenceProvider } from '../src/production/evidence/provider.js';
import { createNativeEvidenceValidatorForTest } from '../src/production/evidence/validate-pack-core.js';
import { verifyProducerAttestation } from '../src/production/evidence/trust.js';
import { crc32 } from '../src/security/crc32.js';
import { inspectTestFont, writeTestFont } from './helpers/font-fixture.js';
import { minimalSketchArchive } from './helpers/sketch-archive.js';

const hash = (value) => `sha256:${value.repeat(64)}`;
function png(width, height) { const image = new PNG({ width, height, colorType: 6 }); image.data[3] = 255; const raw = PNG.sync.write(image, { colorType: 6, inputColorType: 6 }); const type = Buffer.from('sRGB'); const data = Buffer.from([0]); const length = Buffer.alloc(4); length.writeUInt32BE(1); const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([type, data]))); return Buffer.concat([raw.subarray(0, 33), length, type, data, checksum, raw.subarray(33)]); }
function withoutPath({ path: _path, ...record }) { return record; }

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-equivalence-')); const designFile = join(root, 'design.sketch'); const fontDir = join(root, 'fonts'); const packDir = join(root, 'local-pack'); await writeFile(designFile, minimalSketchArchive()); await writeTestFont(fontDir, { postScriptName: 'Inter-Bold', family: 'Inter', subfamily: 'Bold' }); await writeTestFont(fontDir, { postScriptName: 'Inter-SemiBold', family: 'Inter', subfamily: 'SemiBold' });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519'); const spki = publicKey.export({ type: 'spki', format: 'der' }); const keyId = `fixture:${createHash('sha256').update(spki).digest('hex')}`;
  const renderer = { bundleIdentifier: 'com.bohemiancoding.sketch3', teamIdentifier: 'TEAMID1234', designatedRequirement: 'fixture', rendererPolicySha256: hash('a'), sketchAppVersion: '100.2', sketchBuild: '12345', sketchtoolVersion: '100.2.1', executableSha256: hash('b') };
  const build = { pixelRosettaVersion: '1.0.0', commit: 'c'.repeat(40), packageJsonSha256: hash('d'), buildAttestationSha256: hash('e'), trustedEvidenceProducerPolicySha256: hash('f'), pixelRosettaBuild: { mode: 'release', builderId: 'fixture-ci', sourceDateEpoch: 0 } };
  const policy = { keys: [{ keyId, algorithm: 'ed25519', publicKeySpkiBase64: spki.toString('base64'), status: 'active', allowedBuilderIds: ['fixture-ci'], allowedRendererTeamIds: ['TEAMID1234'], allowedBundleIdentifiers: ['com.bohemiancoding.sketch3'] }], revokedAttestationSha256: [] };
  const validate = createNativeEvidenceValidatorForTest({ loadConsumerTrust: async () => ({ policy }), verifyProducerAttestation, inspectFontFile: inspectTestFont });
  const produce = createNativeEvidenceProducerForTest({ resolveTrustedRenderer: async () => renderer, loadBuildIdentity: async () => build, loadExporter: async () => ({ exportArtboard: async ({ scale }) => ({ bytes: png(1440 * scale, 900 * scale) }), exportLayer: async () => ({ bytes: png(336, 96) }), assertProvenance: async () => renderer }), inspectFontFile: inspectTestFont, signProducerAttestation: async ({ attestation }) => { const attestationBytes = Buffer.from(`${stableJson(attestation)}\n`); return { keyId, attestationBytes, signatureBytes: Buffer.from(`${sign(null, attestationBytes, privateKey).toString('base64')}\n`) }; }, validatePack: validate, clock: () => new Date('2026-07-10T00:00:00.000Z') });
  const selection = { artboardIds: ['artboard-home'] }; const result = await produce({ designFile, outDir: packDir, selection, fontSources: [fontDir], redistributeFonts: [] }); return { root, designFile, fontDir, packDir, selection, validation: result.validation, validate };
}

test('transported pack preserves authoritative facts and provider bytes', async () => {
  const value = await fixture(); const portableDir = join(value.root, 'portable'); await cp(value.packDir, portableDir, { recursive: true }); const portable = await value.validate({ designFile: value.designFile, packDir: portableDir, selection: value.selection, fontSources: [value.fontDir] });
  assert.equal(portable.status, 'pass'); assert.deepEqual(portable.inputHashes, value.validation.inputHashes); assert.deepEqual(portable.references.map(withoutPath), value.validation.references.map(withoutPath)); assert.deepEqual(portable.assets.map(withoutPath), value.validation.assets.map(withoutPath)); assert.deepEqual((await createNativeEvidenceProvider(portable).exportArtboard({ artboardId: 'artboard-home', scale: 2 })).bytes, (await createNativeEvidenceProvider(value.validation).exportArtboard({ artboardId: 'artboard-home', scale: 2 })).bytes);
});

test('transport tampering and changed exact font roots block without evidence output', async () => {
  const value = await fixture(); const cases = [{ name: 'delete', mutate: (dir) => rm(join(dir, 'reference', 'artboard-home@1x.png')), fonts: [value.fontDir] }, { name: 'mutate', mutate: (dir) => writeFile(join(dir, 'reference', 'artboard-home@2x.png'), 'mutated'), fonts: [value.fontDir] }, { name: 'add', mutate: (dir) => writeFile(join(dir, 'assets', 'unlisted.png'), 'added'), fonts: [value.fontDir] }, { name: 'fonts', mutate: async () => {}, fonts: [] }];
  for (const item of cases) { const dir = join(value.root, `portable-${item.name}`); await cp(value.packDir, dir, { recursive: true }); await item.mutate(dir); const validation = await value.validate({ designFile: value.designFile, packDir: dir, selection: value.selection, fontSources: item.fonts }); assert.equal(validation.status, 'blocked', item.name); assert.deepEqual(validation.references, []); assert.deepEqual(validation.assets, []); assert.deepEqual(validation.fonts, []); }
});
