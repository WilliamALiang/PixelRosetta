import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  planVectorRasterization as exportedPlanVectorRasterization
} from '../src/core/pipeline.js';
import {
  createResvgVectorRasterizer,
  isSafeVectorResourceForRasterization,
  planVectorRasterization
} from '../src/visual/vector-rasterization.js';

const PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

test('planVectorRasterization reports vector-only slices as unavailable by default', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: false, packageName: '@resvg/resvg-js' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'unavailable',
    provider: 'none',
    reason: 'resvg-unavailable-vector-only-slice'
  });
});

test('planVectorRasterization marks generated fallback when resvg is available', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: true, packageName: '@resvg/resvg-js' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'generate-raster-fallback',
    provider: '@resvg/resvg-js',
    reason: 'resvg-available-vector-only-slice',
    generated: true
  });
});

test('planVectorRasterization does not report non-resvg providers as resvg output', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: true, packageName: 'sharp' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'unavailable',
    provider: 'none',
    reason: 'resvg-unavailable-vector-only-slice'
  });
});

test('core pipeline exports planVectorRasterization for agent use', () => {
  assert.equal(exportedPlanVectorRasterization, planVectorRasterization);
});

test('createResvgVectorRasterizer renders vector resource layers into PNG bytes', async () => {
  let capturedSvg = '';
  class FakeResvg {
    constructor(svg) {
      capturedSvg = svg;
    }

    render() {
      return {
        asPng() {
          return PNG_BYTES;
        }
      };
    }
  }

  const provider = createResvgVectorRasterizer(FakeResvg);
  const result = await provider.rasterize({
    resourceLayerId: 'resource-logo-vector-only',
    resourceLayer: {
      name: 'LOGO',
      geometry: { x: 24, y: 24, width: 64, height: 64 },
      children: [{
        type: 'shape',
        shape: 'ellipse',
        name: 'Circle',
        opacity: 1,
        geometry: { x: 24, y: 24, width: 64, height: 64 },
        styles: { fills: ['#2563eb'] },
        children: []
      }]
    }
  });

  assert.equal(provider.available, true);
  assert.equal(provider.packageName, '@resvg/resvg-js');
  assert.deepEqual(result.bytes, PNG_BYTES);
  assert.match(capturedSvg, /<svg/);
  assert.match(capturedSvg, /<ellipse/);
  assert.match(capturedSvg, /fill="#2563eb"/);
});

test('createResvgVectorRasterizer skips unsafe symbol instance resources before invoking resvg', async () => {
  let constructed = false;
  class FakeResvg {
    constructor() {
      constructed = true;
    }
  }
  const unsafeResource = {
    type: 'group',
    sketchClass: 'symbolInstance',
    name: 'vuesax/linear/save-2',
    geometry: { x: 0, y: 0, width: 24, height: 24 },
    children: [{
      type: 'shape',
      sketchClass: 'shapePath',
      name: 'Vector',
      geometry: { x: 0, y: 0, width: 22, height: 22 },
      path: { type: 'path', closed: false, commands: [{ type: 'M', x: 0, y: 0 }, { type: 'L', x: 1, y: 1 }] },
      children: []
    }]
  };

  const provider = createResvgVectorRasterizer(FakeResvg);
  const result = await provider.rasterize({ resourceLayer: unsafeResource });

  assert.equal(isSafeVectorResourceForRasterization(unsafeResource), false);
  assert.equal(result, null);
  assert.equal(constructed, false);
});

test('isSafeVectorResourceForRasterization rejects resources with out-of-root child geometry', () => {
  const unsafeResource = {
    type: 'group',
    sketchClass: 'group',
    name: 'save-2',
    geometry: { x: 0, y: 0, width: 24, height: 24 },
    children: [{
      type: 'shape',
      sketchClass: 'shapePath',
      name: 'Vector',
      geometry: { x: -473, y: -366.1201, width: 22, height: 22 },
      path: { type: 'path', closed: false, commands: [{ type: 'M', x: 0, y: 0 }, { type: 'L', x: 1, y: 1 }] },
      children: []
    }]
  };

  assert.equal(isSafeVectorResourceForRasterization(unsafeResource), false);
});
