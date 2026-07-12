import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileProductionResponsiveLayout } from '../src/codegen/layout/production-responsive.js';

const pageSpec = { metadata: { page: { id: 'home' } }, layoutTree: { id: 'root', sourceLayerIds: ['root'], geometry: { x: 0, y: 0, width: 1440, height: 900 }, children: [{ id: 'content', sourceLayerIds: ['content'], geometry: { x: 120, y: 40, width: 1200, height: 700 }, layoutHints: { constraints: { left: true, right: true, top: true } }, children: [] }] } };

test('production responsive compiler authorizes explicit constraints', () => {
  const result = compileProductionResponsiveLayout({ pageSpec });
  assert.equal(result.status, 'pass'); assert.deepEqual(result.viewports, [320, 768, 1024, 1440]); assert.match(result.css, /left: 8\.3333%/); assert.match(result.css, /right: 8\.3333%/);
});

test('production responsive compiler blocks unsupported geometry inference', () => {
  const value = structuredClone(pageSpec); delete value.layoutTree.children[0].layoutHints;
  const result = compileProductionResponsiveLayout({ pageSpec: value });
  assert.equal(result.status, 'blocked'); assert.equal(result.diagnostics[0].code, 'production.responsive.evidenceInsufficient');
});

test('fixed canvas requires explicit authorization', () => {
  const value = structuredClone(pageSpec); delete value.layoutTree.children[0].layoutHints;
  const result = compileProductionResponsiveLayout({ pageSpec: value, fixedCanvas: { authorized: true, factIds: ['fact-fixed'], evidenceRefs: ['sketch://root'] } });
  assert.equal(result.status, 'pass'); assert.match(result.css, /min-width: 1440px/);
});
