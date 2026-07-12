import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderSemanticVueNode } from '../src/codegen/vue/semantic-renderer.js';

const node = (role, confidence, extra = {}) => ({ id: `node-${role}`, sourceLayerIds: [`layer-${role}`], type: role === 'image' ? 'image' : 'group', geometry: { x: 0, y: 0, width: 120, height: 44 }, semanticTag: { role, confidence, outputPreference: 'dom', evidence: ['test'] }, children: [], ...extra });

test('semantic renderer emits native UI intent without business behavior', () => {
  const result = renderSemanticVueNode({ node: node('button', 0.99, { text: { content: 'Save' } }) });
  assert.match(result.markup, /^<button/); assert.match(result.markup, /type="button"/); assert.match(result.markup, /emitIntent\('activate'/);
  assert.doesNotMatch(result.markup, /fetch|router|storage/); assert.deepEqual(Object.values(result.intentSources), [['layer-button']]);
});

test('semantic renderer blocks uncertain actionable roles', () => {
  const result = renderSemanticVueNode({ node: node('button', 0.94) });
  assert.equal(result.markup, ''); assert.equal(result.diagnostics[0].code, 'production.semantic.confidenceLow');
});

test('content images require high-confidence alt and validated binding', () => {
  const image = node('image', 0.99, { asset: { path: 'assets/chart.png' }, altCandidate: { text: 'Sales chart', confidence: 0.98 } });
  const result = renderSemanticVueNode({ node: image, assetBindings: new Map([['assets/chart.png', { identifier: 'chartAsset', importPath: '../assets/chart.png' }]]) });
  assert.match(result.markup, /:src="chartAsset"/); assert.match(result.markup, /alt="Sales chart"/);
});
