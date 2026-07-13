import assert from 'node:assert/strict';
import { test } from 'node:test';

import { collectNativeEvidenceRequirements } from '../src/production/evidence/requirements.js';

function node(overrides = {}) {
  return {
    sourceId: 'root',
    type: 'group',
    geometry: { x: 0, y: 0, width: 100, height: 100 },
    visible: true,
    styles: {},
    children: [],
    ...overrides
  };
}

test('collectNativeEvidenceRequirements deterministically requires native raster facts', () => {
  const blur = node({ sourceId: 'blur', type: 'shape', sketchClass: 'rectangle', geometry: { x: 1, y: 2, width: 3, height: 4 }, styles: { blur: { radius: 4 } } });
  const bitmap = node({ sourceId: 'bitmap', type: 'image' });
  const root = node({ sourceId: 'artboard', children: [blur, bitmap] });
  assert.deepEqual(collectNativeEvidenceRequirements({ root }, { artboardIds: ['artboard'] }).map(({ layerId, reason }) => ({ layerId, reason })), [
    { layerId: 'bitmap', reason: 'bitmap' },
    { layerId: 'blur', reason: 'blur' }
  ]);
});

test('structured native coverage includes the visible subtree and hidden nodes are excluded', () => {
  const text = node({ sourceId: 'label', type: 'text' });
  const native = node({ sourceId: 'native', type: 'shape', styles: { blendMode: 'multiply' }, children: [text, node({ sourceId: 'hidden', visible: false })] });
  const result = collectNativeEvidenceRequirements({ root: node({ sourceId: 'artboard', children: [native] }) });
  assert.equal(result[0].coverageMode, 'structured-subtree');
  assert.deepEqual(result[0].coveredSourceIds, ['label', 'native']);
});

test('native evidence excludes otherwise visible descendants of a hidden ancestor', () => {
  const hiddenGroup = node({ sourceId: 'hidden-group', visible: false, children: [
    node({ sourceId: 'blur-under-hidden-parent', type: 'shape', styles: { blur: { radius: 24 } } })
  ] });
  const result = collectNativeEvidenceRequirements({ root: node({ sourceId: 'artboard', children: [hiddenGroup] }) });
  assert.deepEqual(result, []);
});

test('mask evidence exports the containing composite instead of the transparent clipping path', () => {
  const mask = node({ sourceId: 'clip', type: 'shape', mask: true });
  const content = node({ sourceId: 'content', type: 'shape' });
  const composite = node({ sourceId: 'composite', children: [mask, content] });
  const result = collectNativeEvidenceRequirements({ root: node({ sourceId: 'artboard', children: [composite] }) });

  assert.deepEqual(result, [{
    layerId: 'composite',
    artboardId: 'artboard',
    sketchClass: 'group',
    semanticRole: 'decorative',
    sourceFrame: { x: 0, y: 0, width: 100, height: 100 },
    reason: 'mask',
    coverageMode: 'structured-subtree',
    coveredSourceIds: ['clip', 'composite', 'content']
  }]);
});

test('selection and resource roots are enforced without duplicate layer requirements', () => {
  const first = node({ sourceId: 'a', children: [node({ sourceId: 'image-a', type: 'image' })] });
  const second = node({ sourceId: 'b', children: [node({ sourceId: 'image-b', type: 'image' })] });
  const resource = node({ sourceId: 'resource' });
  const result = collectNativeEvidenceRequirements({ selectedRoots: [first, second], resourceRoots: [resource] }, { artboardIds: ['b'] });
  assert.deepEqual(result.map(({ layerId, reason }) => [layerId, reason]), [['image-b', 'bitmap'], ['resource', 'resource-artboard']]);
});
