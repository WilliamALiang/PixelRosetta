import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveTextMetrics } from '../src/visual/font-metrics.js';

test('resolveTextMetrics uses Sketch attributes when fontkit is unavailable', () => {
  const result = resolveTextMetrics({
    text: { fontFamily: 'PingFang SC', fontSize: 16, lineHeight: 22 },
    provider: { available: false, packageName: 'fontkit' }
  });

  assert.deepEqual(result, {
    provider: 'sketch-css',
    fontFamily: 'PingFang SC',
    fontSize: 16,
    lineHeight: 22,
    reason: 'fontkit-unavailable'
  });
});

test('resolveTextMetrics records fontkit provider only for fontkit', () => {
  const result = resolveTextMetrics({
    text: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20 },
    provider: { available: true, packageName: 'fontkit' }
  });

  assert.deepEqual(result, {
    provider: 'fontkit',
    fontFamily: 'Inter',
    fontSize: 14,
    lineHeight: 20,
    reason: 'fontkit-available'
  });
});

test('resolveTextMetrics does not report non-fontkit providers as fontkit', () => {
  const result = resolveTextMetrics({
    text: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20 },
    provider: { available: true, packageName: 'sharp' }
  });

  assert.equal(result.provider, 'sketch-css');
  assert.equal(result.reason, 'fontkit-unavailable');
});

test('resolveTextMetrics reports missing Sketch text attributes explicitly', () => {
  const result = resolveTextMetrics({
    text: { content: 'Label' },
    provider: { available: true, packageName: 'fontkit' }
  });

  assert.deepEqual(result, {
    provider: 'sketch-css',
    fontFamily: null,
    fontSize: null,
    lineHeight: null,
    reason: 'sketch-text-attributes-missing'
  });
});
