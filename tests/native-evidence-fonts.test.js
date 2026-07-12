import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { resolveEvidenceFonts } from '../src/production/evidence/fonts.js';
import { inspectTestFont, writeTestFont } from './helpers/font-fixture.js';

function inventory(postScriptName, expectedSha256) {
  return [{ family: 'PixelRosetta Fixture', postScriptName, weight: 700, style: 'normal', variableAxes: {}, sourceLayerIds: ['hero-title'], availability: 'available', redistributionStatus: 'not-authorized', expectedSha256 }];
}

test('resolveEvidenceFonts requires exact PostScript name and file hash', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-font-exact-'));
  const fontDir = join(root, 'sources');
  const fixture = await writeTestFont(fontDir, { postScriptName: 'PixelRosettaFixture-Bold', subfamily: 'Bold' });
  const result = await resolveEvidenceFonts({ inventory: inventory('PixelRosettaFixture-Bold', fixture.sha256), packDir: join(root, 'pack'), fontSources: [fontDir], fontGrants: [], inspectFontFile: inspectTestFont });
  assert.equal(result.diagnostics.length, 0);
  assert.equal(result.fonts[0].postScriptName, 'PixelRosettaFixture-Bold');
  assert.equal(result.fonts[0].sha256, fixture.sha256);
});

test('resolveEvidenceFonts blocks family-only substitution and unauthorized pack fonts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-font-block-'));
  const fontDir = join(root, 'sources');
  const packDir = join(root, 'pack');
  const source = await writeTestFont(fontDir, { postScriptName: 'PixelRosettaFixture-Regular' });
  const embedded = await writeTestFont(join(packDir, 'fonts'), { postScriptName: 'PixelRosettaFixture-Bold', subfamily: 'Bold' });
  const familyOnly = await resolveEvidenceFonts({ inventory: inventory('PixelRosettaFixture-Semibold', source.sha256), packDir, fontSources: [fontDir], fontGrants: [], inspectFontFile: inspectTestFont });
  assert.equal(familyOnly.diagnostics[0].code, 'production.font.exactMatchMissing');
  const unauthorized = await resolveEvidenceFonts({ inventory: [{ ...inventory('PixelRosettaFixture-Bold', embedded.sha256)[0], path: 'fonts/PixelRosettaFixture-Bold.otf', byteLength: embedded.byteLength, sha256: embedded.sha256, redistributionStatus: 'authorized' }], packDir, fontSources: [], fontGrants: [], inspectFontFile: inspectTestFont });
  assert.equal(unauthorized.diagnostics[0].code, 'production.font.redistributionUnauthorized');
});

test('resolveEvidenceFonts admits an embedded font only under its exact hash grant', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-font-grant-'));
  const packDir = join(root, 'pack');
  const fixture = await writeTestFont(join(packDir, 'fonts'));
  const result = await resolveEvidenceFonts({ inventory: [{ ...inventory('PixelRosettaFixture-Regular', fixture.sha256)[0], path: 'fonts/PixelRosettaFixture-Regular.otf', byteLength: fixture.byteLength, sha256: fixture.sha256, redistributionStatus: 'authorized' }], packDir, fontSources: [], fontGrants: [fixture.grant], inspectFontFile: inspectTestFont });
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.fonts[0].sha256, fixture.sha256);
});
