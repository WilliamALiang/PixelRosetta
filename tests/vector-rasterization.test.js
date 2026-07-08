import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  planVectorRasterization as exportedPlanVectorRasterization
} from '../src/core/pipeline.js';
import { planVectorRasterization } from '../src/visual/vector-rasterization.js';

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
