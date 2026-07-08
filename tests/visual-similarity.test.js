import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluateVisualQuality } from '../src/codegen/quality/visual.js';
import {
  planVisualSimilarity as exportedPlanVisualSimilarity
} from '../src/core/pipeline.js';
import { planVisualSimilarity } from '../src/visual/similarity-providers.js';

test('planVisualSimilarity skips optional metrics when providers are unavailable', () => {
  const plan = planVisualSimilarity({
    pixelDiff: { available: false, packageName: 'pixelmatch' },
    perceptualDiff: { available: false, packageName: 'ssim.js' },
    reviewDiff: { available: false, packageName: 'resemblejs' }
  });

  assert.deepEqual(plan, {
    metrics: [],
    diagnostics: [
      { key: 'pixelDiff', provider: 'pixelmatch', reason: 'provider-unavailable' },
      { key: 'perceptualDiff', provider: 'ssim.js', reason: 'provider-unavailable' },
      { key: 'reviewDiff', provider: 'resemblejs', reason: 'provider-unavailable' }
    ]
  });
});

test('planVisualSimilarity records only matching available providers', () => {
  const plan = planVisualSimilarity({
    pixelDiff: { available: true, packageName: 'pixelmatch' },
    perceptualDiff: { available: true, packageName: 'sharp' },
    reviewDiff: { available: false, packageName: 'resemblejs' }
  });

  assert.deepEqual(plan, {
    metrics: [{ key: 'pixelDiff', provider: 'pixelmatch' }],
    diagnostics: [
      {
        key: 'perceptualDiff',
        provider: 'sharp',
        expectedProvider: 'ssim.js',
        reason: 'provider-mismatch'
      },
      { key: 'reviewDiff', provider: 'resemblejs', reason: 'provider-unavailable' }
    ]
  });
});

test('evaluateVisualQuality exposes visual similarity skip diagnostics', async () => {
  const result = await evaluateVisualQuality({});

  assert.equal(result.similarity.metrics.length, 0);
  assert.deepEqual(result.similarity.diagnostics, [
    { key: 'pixelDiff', provider: 'pixelmatch', reason: 'provider-unavailable' },
    { key: 'perceptualDiff', provider: 'ssim.js', reason: 'provider-unavailable' },
    { key: 'reviewDiff', provider: 'resemblejs', reason: 'provider-unavailable' }
  ]);
});

test('core pipeline exports planVisualSimilarity for agent use', () => {
  assert.equal(exportedPlanVisualSimilarity, planVisualSimilarity);
});
