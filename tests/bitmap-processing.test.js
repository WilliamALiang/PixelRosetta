import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planBitmapProcessing } from '../src/visual/bitmap-processing.js';

test('planBitmapProcessing keeps original bitmap when sharp is unavailable for required operations', () => {
  const decision = planBitmapProcessing({
    asset: {
      id: 'asset-hero',
      path: 'assets/hero.png',
      sourceRect: { x: 10, y: 20, width: 400, height: 300 }
    },
    targetGeometry: { width: 200, height: 150 },
    provider: { available: false, packageName: 'sharp' }
  });

  assert.deepEqual(decision, {
    assetId: 'asset-hero',
    action: 'use-original',
    provider: 'css-object-fit',
    reason: 'sharp-unavailable',
    operations: [{ type: 'crop', x: 10, y: 20, width: 400, height: 300 }]
  });
});

test('planBitmapProcessing keeps original bitmap when CSS object-fit is sufficient', () => {
  const decision = planBitmapProcessing({
    asset: { id: 'asset-hero', path: 'assets/hero.png', width: 800, height: 600 },
    targetGeometry: { width: 200, height: 150 },
    provider: { available: true, packageName: 'sharp' }
  });

  assert.deepEqual(decision, {
    assetId: 'asset-hero',
    action: 'use-original',
    provider: 'css-object-fit',
    reason: 'css-object-fit-sufficient',
    operations: []
  });
});

test('planBitmapProcessing does not claim processing when source bytes are missing', () => {
  const decision = planBitmapProcessing({
    asset: {
      id: 'asset-hero',
      sourceRect: { x: 10, y: 20, width: 400, height: 300 }
    },
    targetGeometry: { width: 200, height: 150 },
    provider: { available: true, packageName: 'sharp' }
  });

  assert.deepEqual(decision, {
    assetId: 'asset-hero',
    action: 'use-original',
    provider: 'css-object-fit',
    reason: 'bitmap-source-missing',
    operations: [{ type: 'crop', x: 10, y: 20, width: 400, height: 300 }]
  });
});

test('planBitmapProcessing does not claim sharp processing for a different provider', () => {
  const decision = planBitmapProcessing({
    asset: {
      id: 'asset-hero',
      path: 'assets/hero.png',
      sourceRect: { x: 10, y: 20, width: 400, height: 300 }
    },
    targetGeometry: { width: 200, height: 150 },
    provider: { available: true, packageName: 'imagemagick' }
  });

  assert.equal(decision.action, 'use-original');
  assert.equal(decision.provider, 'css-object-fit');
  assert.equal(decision.reason, 'sharp-unavailable');
});

test('planBitmapProcessing records explicit sharp processing when provider is available', () => {
  const decision = planBitmapProcessing({
    asset: {
      id: 'asset-hero',
      path: 'assets/hero.png',
      sourceRect: { x: 10, y: 20, width: 400, height: 300 },
      resize: true
    },
    targetGeometry: { width: 200, height: 150 },
    provider: { available: true, packageName: 'sharp' }
  });

  assert.equal(decision.assetId, 'asset-hero');
  assert.equal(decision.action, 'process-bitmap');
  assert.equal(decision.provider, 'sharp');
  assert.equal(decision.reason, 'sharp-available');
  assert.deepEqual(decision.operations, [
    { type: 'crop', x: 10, y: 20, width: 400, height: 300 },
    { type: 'resize', width: 200, height: 150 }
  ]);
});
