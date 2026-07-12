import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { compareNativeReference } from '../src/visual/production-diff.js';

async function png(color) { return sharp({ create: { width: 8, height: 8, channels: 4, background: color } }).png().toBuffer(); }
test('native reference comparison derives passing metrics from identical PNG bytes', async () => { const bytes = await png({ r: 20, g: 40, b: 60, alpha: 1 }); const result = await compareNativeReference({ expected: bytes, actual: bytes, criticalRegions: [{ x: 0, y: 0, width: 4, height: 4 }] }); assert.equal(result.fullPageSsim, 1); assert.deepEqual(result.criticalRegionSsim, [1]); assert.equal(result.nonAaChangedPixelRatio, 0); assert.equal(result.emptyRasters, 0); });
test('native reference comparison reports visible pixel drift and dimension mismatch', async () => { const expected = await png({ r: 0, g: 0, b: 0, alpha: 1 }); const actual = await png({ r: 255, g: 255, b: 255, alpha: 1 }); const result = await compareNativeReference({ expected, actual }); assert.ok(result.fullPageSsim < .99); assert.equal(result.nonAaChangedPixelRatio, 1); const wrong = await sharp({ create: { width: 4, height: 4, channels: 4, background: 'red' } }).png().toBuffer(); assert.equal((await compareNativeReference({ expected, actual: wrong })).missingRegions, 1); });
