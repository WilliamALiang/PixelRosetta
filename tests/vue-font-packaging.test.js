import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPortableFontArtifacts } from '../src/codegen/vue/font-packaging.js';

test('unlicensed validated font becomes an exact consumer prerequisite without bytes', async () => {
  const result = await buildPortableFontArtifacts({ evidenceValidation: { inputHashes: { manifestSemanticSha256: `sha256:${'a'.repeat(64)}` }, manifest: { fontRedistributionGrants: [] }, fonts: [{ family: 'Inter', postScriptName: 'Inter-Regular', sha256: `sha256:${'b'.repeat(64)}`, format: 'ttf', style: 'normal', weight: 400, sourceLayerIds: ['text'] }] }, factLedger: { facts: [{ id: 'fact-font', sourceLayerIds: ['text'], evidenceRefs: ['sketch://text'] }] } });
  assert.equal(result.status, 'pass'); assert.deepEqual(result.entries, []); assert.equal(result.requirements[0].postScriptName, 'Inter-Regular'); assert.equal(result.requirements[0].redistribution, 'not-authorized'); assert.deepEqual(result.requirements[0].factIds, ['fact-font']);
});

test('exact redistribution grant packages provider-verified font bytes', async () => {
  const sha256 = `sha256:${'b'.repeat(64)}`; const font = { family: 'Inter', postScriptName: 'Inter-Regular', sha256, format: 'ttf', weight: 400, sourceLayerIds: ['text'] };
  const grant = { postScriptName: font.postScriptName, sha256, scope: 'ui-delivery', grantId: 'grant-1', grantTextSha256: `sha256:${'c'.repeat(64)}`, spdxLicenseId: 'OFL-1.1' };
  const result = await buildPortableFontArtifacts({ evidenceValidation: { manifest: { fontRedistributionGrants: [grant] }, fonts: [font] }, evidenceProvider: { readFont: async () => ({ bytes: Buffer.from('font') }) }, factLedger: { facts: [] } });
  assert.equal(result.status, 'pass'); assert.equal(result.entries[0].path, `assets/fonts/${'b'.repeat(64)}.ttf`); assert.match(result.css, /@font-face/); assert.deepEqual(result.requirements, []);
});
