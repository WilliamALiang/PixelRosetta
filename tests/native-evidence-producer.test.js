import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';

import { stableJson } from '../src/codegen/artifacts.js';
import { crc32 } from '../src/security/crc32.js';
import { createNativeEvidenceProducerForTest } from '../src/production/evidence/produce-pack-core.js';
import { inspectEvidencePng } from '../src/production/evidence/png.js';
import { createNativeEvidenceValidatorForTest } from '../src/production/evidence/validate-pack-core.js';
import { verifyProducerAttestation } from '../src/production/evidence/trust.js';
import { minimalSketchArchive, sketchArchiveWithBitmap, sketchArchiveWithMaskedBitmap, sketchArchiveWithMultipleArtboards } from './helpers/sketch-archive.js';
import { inspectTestFont, writeTestFont } from './helpers/font-fixture.js';

const digest = (character) => `sha256:${character.repeat(64)}`;
function png(width, height) { const image = new PNG({ width, height, colorType: 6 }); image.data[3] = 255; const raw = PNG.sync.write(image, { colorType: 6, inputColorType: 6 }); const type = Buffer.from('sRGB'); const data = Buffer.from([0]); const length = Buffer.alloc(4); length.writeUInt32BE(1); const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([type, data]))); return Buffer.concat([raw.subarray(0, 33), length, type, data, checksum, raw.subarray(33)]); }
const renderer = { bundlePath: '/Applications/Sketch.app', toolPath: '/Applications/Sketch.app/Contents/MacOS/sketchtool', bundleIdentifier: 'com.bohemiancoding.sketch3', teamIdentifier: 'TEAMID1234', designatedRequirement: 'fixture', rendererPolicySha256: digest('a'), sketchAppVersion: '100.2', sketchBuild: '12345', sketchtoolVersion: '100.2.1', executableSha256: digest('b') };
const buildIdentity = { pixelRosettaVersion: '1.0.0', commit: 'c'.repeat(40), packageJsonSha256: digest('d'), buildAttestationSha256: digest('e'), trustedEvidenceProducerPolicySha256: digest('f'), pixelRosettaBuild: { mode: 'release', builderId: 'fixture-ci', sourceDateEpoch: 0 } };

function producer(validatePack) {
  return createNativeEvidenceProducerForTest({
    resolveTrustedRenderer: async () => renderer,
    loadBuildIdentity: async () => buildIdentity,
    loadExporter: async () => ({ exportArtboard: async ({ scale }) => ({ bytes: png(1440 * scale, 900 * scale) }), exportLayer: async () => null, assertProvenance: async () => renderer }),
    signProducerAttestation: async ({ attestation }) => ({ keyId: 'fixture:key', attestationBytes: Buffer.from(`${stableJson(attestation)}\n`), signatureBytes: Buffer.from('ZmFrZQ==\n') }),
    validatePack,
    clock: () => new Date('2026-07-10T00:00:00.000Z')
  });
}

test('producer validates staging, atomically publishes, and validates published bytes again', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-pass-')); const designFile = join(root, 'design.sketch'); const outDir = join(root, 'pack'); await writeFile(designFile, minimalSketchArchive()); const seen = [];
  const result = await producer(async ({ packDir }) => { seen.push(packDir); for (const name of ['manifest.json', 'producer-attestation.json', 'producer-attestation.sig', 'checksums.json']) await readFile(join(packDir, name)); return { status: 'pass', references: [], assets: [], fonts: [], diagnostics: [] }; })({ designFile, outDir, selection: { artboardIds: ['artboard-home'] }, fontSources: [], redistributeFonts: [] });
  assert.equal(result.packDir, outDir); assert.equal(seen.length, 2); assert.match(seen[0], /\.tmp-/); assert.equal(seen[1], outDir); const recorded = JSON.parse(await readFile(join(outDir, 'manifest.json'))).producer; assert.equal(recorded.teamIdentifier, 'TEAMID1234'); assert.equal(recorded.bundlePath, undefined); assert.equal(recorded.toolPath, undefined);
});

test('producer emits native references for every selected Sketch artboard', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-multi-artboard-'));
  const designFile = join(root, 'design.sketch');
  const outDir = join(root, 'pack');
  await writeFile(designFile, sketchArchiveWithMultipleArtboards());
  const exported = [];
  const produce = createNativeEvidenceProducerForTest({
    resolveTrustedRenderer: async () => renderer,
    loadBuildIdentity: async () => buildIdentity,
    loadExporter: async () => ({
      exportArtboard: async ({ artboardId, scale }) => {
        exported.push(`${artboardId}@${scale}x`);
        return { bytes: png(375 * scale, 812 * scale) };
      },
      exportLayer: async () => null,
      assertProvenance: async () => renderer
    }),
    signProducerAttestation: async ({ attestation }) => ({ keyId: 'fixture:key', attestationBytes: Buffer.from(`${stableJson(attestation)}\n`), signatureBytes: Buffer.from('ZmFrZQ==\n') }),
    validatePack: async () => ({ status: 'pass', references: [], assets: [], fonts: [], diagnostics: [] }),
    clock: () => new Date('2026-07-10T00:00:00.000Z')
  });

  await produce({
    designFile,
    outDir,
    selection: { artboardIds: ['artboard-home', 'artboard-login', 'artboard-settings'] },
    fontSources: [],
    redistributeFonts: []
  });

  const manifest = JSON.parse(await readFile(join(outDir, 'manifest.json')));
  assert.deepEqual(manifest.selection.pageIds, ['page-home', 'page-settings']);
  assert.deepEqual(manifest.artboards.map(({ artboardId }) => artboardId), [
    'artboard-home',
    'artboard-login',
    'artboard-settings'
  ]);
  assert.deepEqual(exported.sort(), [
    'artboard-home@1x',
    'artboard-home@2x',
    'artboard-login@1x',
    'artboard-login@2x',
    'artboard-settings@1x',
    'artboard-settings@2x'
  ]);
});

test('blocked staging validation leaves no consumable output or temporary directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-block-')); const designFile = join(root, 'design.sketch'); const outDir = join(root, 'pack'); await writeFile(designFile, minimalSketchArchive());
  const result = await producer(async () => ({ status: 'blocked', references: [], assets: [], fonts: [], diagnostics: [{ code: 'production.fixture' }] }))({ designFile, outDir, selection: { artboardIds: ['artboard-home'] }, fontSources: [], redistributeFonts: [] });
  assert.equal(result.packDir, null); assert.deepEqual((await readdir(root)).filter((name) => name.startsWith('pack')), []);
});

test('producer canonicalizes untagged renderer PNGs before recording evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-srgb-')); const designFile = join(root, 'design.sketch'); const outDir = join(root, 'pack'); await writeFile(designFile, minimalSketchArchive());
  const image = new PNG({ width: 1440, height: 900, colorType: 6 }); image.data[3] = 255; const untagged = PNG.sync.write(image, { colorType: 6, inputColorType: 6 });
  const produce = createNativeEvidenceProducerForTest({ resolveTrustedRenderer: async () => renderer, loadBuildIdentity: async () => buildIdentity, loadExporter: async () => ({ exportArtboard: async ({ scale }) => ({ bytes: scale === 1 ? untagged : (() => { const twice = new PNG({ width: 2880, height: 1800, colorType: 6 }); twice.data[3] = 255; return PNG.sync.write(twice, { colorType: 6, inputColorType: 6 }); })() }), exportLayer: async () => null, assertProvenance: async () => renderer }), signProducerAttestation: async ({ attestation }) => ({ keyId: 'fixture:key', attestationBytes: Buffer.from(`${stableJson(attestation)}\n`), signatureBytes: Buffer.from('ZmFrZQ==\n') }), validatePack: async () => ({ status: 'pass', references: [], assets: [], fonts: [], diagnostics: [] }), clock: () => new Date('2026-07-10T00:00:00.000Z') });
  await produce({ designFile, outDir, selection: { artboardIds: ['artboard-home'] }, fontSources: [], redistributeFonts: [] });
  assert.equal(inspectEvidencePng(await readFile(join(outDir, 'reference', 'artboard-home@1x.png'))).colorSpace, 'srgb');
});

test('producer records effect-expanded layer pixels without rewriting the Sketch source frame', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-effects-')); const designFile = join(root, 'design.sketch'); const outDir = join(root, 'pack'); await writeFile(designFile, minimalSketchArchive());
  const produce = createNativeEvidenceProducerForTest({ resolveTrustedRenderer: async () => renderer, loadBuildIdentity: async () => buildIdentity, loadExporter: async () => ({ exportArtboard: async ({ scale }) => ({ bytes: png(1440 * scale, 900 * scale) }), exportLayer: async () => ({ bytes: png(340, 100) }), assertProvenance: async () => renderer }), signProducerAttestation: async ({ attestation }) => ({ keyId: 'fixture:key', attestationBytes: Buffer.from(`${stableJson(attestation)}\n`), signatureBytes: Buffer.from('ZmFrZQ==\n') }), validatePack: async () => ({ status: 'pass', references: [], assets: [], fonts: [], diagnostics: [] }), clock: () => new Date('2026-07-10T00:00:00.000Z') });
  await produce({ designFile, outDir, selection: { artboardIds: ['artboard-home'] }, fontSources: [], redistributeFonts: [] });
  const layer = JSON.parse(await readFile(join(outDir, 'layer-index.json'))).layers[0];
  assert.deepEqual(layer.sourceFrame, { x: 96, y: 196, width: 168, height: 48 });
  assert.deepEqual(layer.exportedPixels, { width: 340, height: 100 });
  assert.deepEqual(layer.cropRect, { x: 0, y: 0, width: 170, height: 50 });
});

test('producer accepts bounded Sketch raster edge padding for bitmap exports', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-bitmap-rounding-')); const designFile = join(root, 'design.sketch'); const outDir = join(root, 'pack'); await writeFile(designFile, sketchArchiveWithBitmap(png(1, 1)));
  const produce = createNativeEvidenceProducerForTest({ resolveTrustedRenderer: async () => renderer, loadBuildIdentity: async () => buildIdentity, loadExporter: async () => ({ exportArtboard: async ({ scale }) => ({ bytes: png(1440 * scale, 900 * scale) }), exportLayer: async ({ layerId }) => ({ bytes: layerId === 'logo-image' ? png(130, 130) : png(340, 100) }), assertProvenance: async () => renderer }), signProducerAttestation: async ({ attestation }) => ({ keyId: 'fixture:key', attestationBytes: Buffer.from(`${stableJson(attestation)}\n`), signatureBytes: Buffer.from('ZmFrZQ==\n') }), validatePack: async () => ({ status: 'pass', references: [], assets: [], fonts: [], diagnostics: [] }), clock: () => new Date('2026-07-10T00:00:00.000Z') });
  await produce({ designFile, outDir, selection: { artboardIds: ['artboard-home'] }, fontSources: [], redistributeFonts: [] });
  const layer = JSON.parse(await readFile(join(outDir, 'layer-index.json'))).layers.find(({ layerId }) => layerId === 'logo-image');
  assert.ok(layer, 'bitmap export should be recorded');
  assert.deepEqual(layer.exportedPixels, { width: 130, height: 130 });
});

test('producer accepts effect-expanded pixels for a masked subtree', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-mask-effects-')); const designFile = join(root, 'design.sketch'); const outDir = join(root, 'pack'); await writeFile(designFile, sketchArchiveWithMaskedBitmap(png(1, 1)));
  const produce = createNativeEvidenceProducerForTest({ resolveTrustedRenderer: async () => renderer, loadBuildIdentity: async () => buildIdentity, loadExporter: async () => ({ exportArtboard: async ({ scale }) => ({ bytes: png(1440 * scale, 900 * scale) }), exportLayer: async ({ layerId }) => ({ bytes: layerId === 'masked-avatar' ? png(160, 160) : layerId === 'masked-avatar-photo' ? png(192, 144) : png(340, 100) }), assertProvenance: async () => renderer }), signProducerAttestation: async ({ attestation }) => ({ keyId: 'fixture:key', attestationBytes: Buffer.from(`${stableJson(attestation)}\n`), signatureBytes: Buffer.from('ZmFrZQ==\n') }), validatePack: async () => ({ status: 'pass', references: [], assets: [], fonts: [], diagnostics: [] }), clock: () => new Date('2026-07-10T00:00:00.000Z') });
  await produce({ designFile, outDir, selection: { artboardIds: ['artboard-home'] }, fontSources: [], redistributeFonts: [] });
  const layer = JSON.parse(await readFile(join(outDir, 'layer-index.json'))).layers.find(({ layerId }) => layerId === 'masked-avatar');
  assert.ok(layer, 'masked subtree export should be recorded');
  assert.deepEqual(layer.exportedPixels, { width: 160, height: 160 });
  assert.deepEqual(layer.sourceFrame, { x: 1280, y: 320, width: 72, height: 72 });
});

test('producer output with an embedded PNG passes the real twelve-stage validator with detached trust', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-producer-real-')); const designFile = join(root, 'design.sketch'); const outDir = join(root, 'pack'); const fontDir = join(root, 'fonts'); await writeFile(designFile, sketchArchiveWithBitmap(png(1, 1))); await writeTestFont(fontDir, { postScriptName: 'Inter-Bold', family: 'Inter', subfamily: 'Bold' }); await writeTestFont(fontDir, { postScriptName: 'Inter-SemiBold', family: 'Inter', subfamily: 'SemiBold' });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519'); const spki = publicKey.export({ type: 'spki', format: 'der' }); const keyId = `fixture:${createHash('sha256').update(spki).digest('hex')}`;
  const policy = { keys: [{ keyId, algorithm: 'ed25519', publicKeySpkiBase64: spki.toString('base64'), status: 'active', allowedBuilderIds: ['fixture-ci'], allowedRendererTeamIds: ['TEAMID1234'], allowedBundleIdentifiers: ['com.bohemiancoding.sketch3'] }], revokedAttestationSha256: [] };
  const validator = createNativeEvidenceValidatorForTest({ loadConsumerTrust: async () => ({ policy }), verifyProducerAttestation, inspectFontFile: inspectTestFont });
  const produce = createNativeEvidenceProducerForTest({ resolveTrustedRenderer: async () => renderer, loadBuildIdentity: async () => buildIdentity, loadExporter: async () => ({ exportArtboard: async ({ scale }) => ({ bytes: png(1440 * scale, 900 * scale) }), exportLayer: async ({ layerId }) => ({ bytes: layerId === 'logo-image' ? png(128, 128) : png(336, 96) }), assertProvenance: async () => renderer }), inspectFontFile: inspectTestFont, signProducerAttestation: async ({ attestation }) => { const attestationBytes = Buffer.from(`${stableJson(attestation)}\n`); return { keyId, attestationBytes, signatureBytes: Buffer.from(`${sign(null, attestationBytes, privateKey).toString('base64')}\n`) }; }, validatePack: validator, clock: () => new Date('2026-07-10T00:00:00.000Z') });
  const result = await produce({ designFile, outDir, selection: { artboardIds: ['artboard-home'] }, fontSources: [fontDir], redistributeFonts: [] });
  assert.equal(result.validation.status, 'pass', result.validation.diagnostics.map(({ code }) => code).join(', ')); assert.equal(result.validation.references.length, 2); assert.deepEqual(result.validation.fonts.map(({ postScriptName }) => postScriptName), ['Inter-Bold', 'Inter-SemiBold']);
});
