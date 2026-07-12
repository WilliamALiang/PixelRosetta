import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PRODUCTION_STYLE_SCHEMA_VERSION, compilePageStyles } from '../src/codegen/style/production-style.js';

const pageSpec = {
  tokens: { colors: [{ id: 'brand', value: '#2563eb' }] },
  layoutTree: {
    id: 'root', sourceLayerIds: ['root'], type: 'artboard',
    geometry: { x: 0, y: 0, width: 320, height: 240 }, styles: { fills: ['#fff'] },
    children: [{
      id: 'card', sourceLayerIds: ['card'], type: 'text',
      geometry: { x: 16, y: 20, width: 288, height: 80 }, opacity: 0.8, rotation: 2,
      path: { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }] },
      styles: {
        fills: ['linear-gradient(180deg,#ffffff 0%,#eef2ff 100%)', '#2563eb'],
        borders: [{ width: 2, style: 'solid', color: '#111827' }, { width: 1, style: 'solid', color: '#fff' }],
        shadows: [{ x: 0, y: 8, blur: 20, spread: 0, color: '#00000033' }],
        innerShadows: [{ x: 0, y: 1, blur: 2, spread: 0, color: '#ffffff66' }],
        blur: { type: 'gaussian', radius: 3 }, blendMode: 'multiply', radius: 12
      },
      text: { content: 'Hello world', fontFamily: 'Inter', fontSize: 16, fontWeight: 600, lineHeight: 24,
        runs: [{ content: 'Hello ', color: '#fff' }, { content: 'world', color: '#fde68a', fontStyle: 'italic' }] },
      children: []
    }]
  }
};

test('compilePageStyles preserves ordered paint and rich text decisions', () => {
  const report = compilePageStyles({ pageSpec });
  assert.equal(report.schemaVersion, PRODUCTION_STYLE_SCHEMA_VERSION);
  assert.match(report.tokensCss, /--pr-color-brand: #2563eb/);
  assert.match(report.generatedCss, /background: linear-gradient\(180deg,#ffffff 0%,#eef2ff 100%\), #2563eb/);
  assert.match(report.generatedCss, /box-shadow: inset 0 0 0 1px #fff, 0px 8px 20px 0px #00000033, inset 0px 1px 2px 0px #ffffff66/);
  assert.match(report.generatedCss, /clip-path: polygon\(0% 0%, 100% 0%, 50% 100%\)/);
  assert.match(report.generatedCss, /data-run-index="1"[^}]*font-style: italic/s);
  assert.equal(report.decisions.some((item) => item.category === 'text.rich-runs'), true);
  assert.deepEqual(report.diagnostics, []);
});

test('replacement assets use crop facts without repainting', () => {
  const value = structuredClone(pageSpec);
  value.layoutTree.children[0] = { ...value.layoutTree.children[0], type: 'image', text: undefined, styles: {}, asset: { path: 'assets/hero.png', replacement: true, objectFit: 'cover', objectPosition: '25% 50%' } };
  const report = compilePageStyles({ pageSpec: value });
  assert.match(report.generatedCss, /object-fit: cover/);
  assert.match(report.generatedCss, /object-position: 25% 50%/);
  assert.doesNotMatch(report.generatedCss, /linear-gradient/);
});
