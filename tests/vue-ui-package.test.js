import assert from 'node:assert/strict';
import { access, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compileVueUiPackage } from '../src/codegen/vue/package-compiler.js';

const pageSpec = { metadata: { page: { id: 'home', name: 'Home' } }, tokens: {}, layoutTree: { id: 'root', sourceLayerIds: ['root'], type: 'artboard', geometry: { x: 0, y: 0, width: 320, height: 640 }, children: [{ id: 'title', sourceLayerIds: ['title'], type: 'text', geometry: { x: 16, y: 20, width: 288, height: 40 }, layoutHints: { constraints: { left: true, right: true, top: true } }, semanticTag: { role: 'heading', confidence: 0.99, evidence: ['sketch://title'] }, text: { content: 'Welcome', fontSize: 24 }, children: [] }] } };
const ledger = { schemaVersion: 'pixelrosetta.sketch-fact-ledger.v1', status: 'complete', source: { sketchFormat: { appVersion: '100', documentVersion: 150, compatibilityVersion: 99 } }, facts: [] };

test('compiler writes deterministic unsealed allowlisted Vue delivery candidate', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pr-v153-')); const outDir = join(root, 'candidate');
  const result = await compileVueUiPackage({ pageSpecs: [pageSpec], factLedger: ledger, outDir });
  assert.equal(result.status, 'candidate'); assert.equal(result.compilerPlan.status, 'pass');
  assert.equal(result.files.some((item) => item.path === 'pages/HomePage.vue'), true);
  assert.equal(result.files.some((item) => item.path === 'styles/generated.css'), true);
  assert.equal(result.files.every((item) => /^pages\/|^components\/|^styles\/|^assets\/|^verification\/|\.json$/.test(item.path)), true);
  for (const forbidden of ['package.json', 'vite.config.ts', 'delivery-manifest.json']) await assert.rejects(access(join(outDir, forbidden)));
  assert.match(await readFile(join(outDir, 'pages/HomePage.vue'), 'utf8'), /<h2/);
  assert.deepEqual((await readdir(outDir)).sort(), ['component-contracts.json', 'dependency-requirements.json', 'fact-ledger.json', 'font-requirements.json', 'generation-inputs.json', 'integration-plan.json', 'pages', 'styles', 'verification', 'verification-cases.json']);
});

test('blocked compiler leaves requested output absent', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pr-v153-block-')); const outDir = join(root, 'candidate'); const value = structuredClone(pageSpec); delete value.layoutTree.children[0].layoutHints;
  const result = await compileVueUiPackage({ pageSpecs: [value], factLedger: ledger, outDir });
  assert.equal(result.status, 'blocked'); await assert.rejects(access(outDir));
});
