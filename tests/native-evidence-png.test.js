import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { test } from 'node:test';
import { PNG } from 'pngjs';

import { inspectEvidencePng } from '../src/production/evidence/png.js';
import { crc32 } from '../src/security/crc32.js';

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, checksum]);
}

function insertAfterIhdr(bytes, extraChunk) {
  return Buffer.concat([bytes.subarray(0, 33), extraChunk, bytes.subarray(33)]);
}

function rawRgbaPng(width, height, opaque = [[0, 0]]) {
  const png = new PNG({ width, height, colorType: 6 });
  for (const [x, y] of opaque) png.data[(y * width + x) * 4 + 3] = 255;
  return PNG.sync.write(png, { colorType: 6, inputColorType: 6 });
}

function srgbPng(width, height, opaque) {
  return insertAfterIhdr(rawRgbaPng(width, height, opaque), chunk('sRGB', Buffer.from([0])));
}

function iccProfile() {
  const profile = Buffer.alloc(128);
  profile.writeUInt32BE(profile.length, 0);
  profile.write('RGB ', 16, 'ascii');
  profile.write('acsp', 36, 'ascii');
  return profile;
}

function iccpPng(profileName = 'sRGB IEC61966-2.1') {
  const payload = Buffer.concat([Buffer.from(profileName, 'latin1'), Buffer.from([0, 0]), deflateSync(iccProfile())]);
  return insertAfterIhdr(rawRgbaPng(2, 2, [[0, 0]]), chunk('iCCP', payload));
}

test('inspectEvidencePng CRC-checks sRGB and reports exact alpha bounds', () => {
  const result = inspectEvidencePng(srgbPng(4, 3, [[1, 1], [2, 2]]));
  assert.deepEqual(result.alphaBounds, { x: 1, y: 1, width: 2, height: 2 });
  assert.equal(result.width, 4);
  assert.equal(result.height, 3);
  assert.equal(result.colorSpace, 'srgb');
  assert.equal(result.visiblePixelCount, 2);
});

test('inspectEvidencePng accepts a bounded, structurally valid sRGB ICC profile', () => {
  assert.equal(inspectEvidencePng(iccpPng()).colorSpace, 'srgb');
});

test('inspectEvidencePng blocks unknown, truncated, and CRC-corrupt profiles', () => {
  assert.throws(() => inspectEvidencePng(iccpPng('Display P3')), /unknown ICC profile/);
  assert.throws(() => inspectEvidencePng(iccpPng().subarray(0, 47)), /truncated/);
  const corrupt = Buffer.from(iccpPng());
  corrupt[40] ^= 0xff;
  assert.throws(() => inspectEvidencePng(corrupt), /CRC mismatch/);
});

test('inspectEvidencePng blocks transparent, oversized, malformed, and unprofiled evidence', () => {
  assert.throws(() => inspectEvidencePng(srgbPng(2, 2, [])), /fully transparent/);
  assert.throws(() => inspectEvidencePng(srgbPng(4, 4, [[0, 0]]), { maxPixels: 15 }), /pixel limit/);
  assert.throws(() => inspectEvidencePng(Buffer.from('not-png')), /PNG signature/);
  assert.throws(() => inspectEvidencePng(rawRgbaPng(2, 2, [[0, 0]])), /color space/);
});
