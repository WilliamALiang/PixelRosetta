import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createNativeEvidenceProvider } from '../src/production/evidence/provider.js';

const hash = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-provider-')); const referencePath = join(root, 'reference.png'); const layerPath = join(root, 'layer.png');
  const referenceBytes = Buffer.from('reference'); const layerBytes = Buffer.from('layer'); await writeFile(referencePath, referenceBytes); await writeFile(layerPath, layerBytes);
  return { status: 'pass', references: [{ artboardId: 'artboard-home', scale: 2, relativePath: 'reference/home@2x.png', path: referencePath, byteLength: referenceBytes.length, sha256: hash(referenceBytes), width: 750, height: 1624 }], assets: [{ layerId: 'hero', relativePath: 'layers/hero@2x.png', path: layerPath, byteLength: layerBytes.length, sha256: hash(layerBytes), width: 20, height: 20, coveredSourceIds: ['hero'] }], fonts: [], diagnostics: [] };
}

test('native evidence provider serves only indexed hash-matched files', async () => {
  const provider = createNativeEvidenceProvider(await fixture());
  assert.equal(provider.packageName, 'pixelrosetta-native-evidence-pack-v2');
  assert.equal((await provider.exportArtboard({ artboardId: 'artboard-home', scale: 2 })).scale, 2);
  assert.equal((await provider.exportLayer({ layerId: 'hero', sourceLayerIds: ['hero'] })).bytes.toString(), 'layer');
  assert.equal(await provider.exportLayer({ layerId: 'hero', sourceLayerIds: ['other'] }), null);
});

test('provider rejects blocked validation and detects mutation after validation', async () => {
  assert.throws(() => createNativeEvidenceProvider({ status: 'blocked' }), /passing native evidence validation/);
  const validation = await fixture(); const provider = createNativeEvidenceProvider(validation); await writeFile(validation.references[0].path, 'mutated');
  await assert.rejects(() => provider.exportArtboard({ artboardId: 'artboard-home', scale: 2 }), /hash changed/);
});
