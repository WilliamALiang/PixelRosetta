import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { PNG } from 'pngjs';

import { crc32 } from '../src/security/crc32.js';
import { inspectEvidencePng, normalizeEvidencePng } from '../src/production/evidence/png.js';
import { createMacOsSrgbConverter } from '../src/production/evidence/srgb-converter.js';

function chunk(type, data) {
  const typeBytes = Buffer.from(type); const length = Buffer.alloc(4); length.writeUInt32BE(data.length); const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, checksum]);
}

function rawPng() {
  const image = new PNG({ width: 2, height: 1, colorType: 6 });
  image.data.set([12, 34, 56, 255, 78, 90, 123, 0]);
  return PNG.sync.write(image, { colorType: 6, inputColorType: 6 });
}

function withGenericRgb(bytes) {
  const profile = Buffer.alloc(128); profile.writeUInt32BE(profile.length, 0); profile.write('RGB ', 16, 'ascii'); profile.write('acsp', 36, 'ascii');
  const declaration = chunk('iCCP', Buffer.concat([Buffer.from('kCGColorSpaceGenericRGB\0\0', 'latin1'), deflateSync(profile)]));
  return Buffer.concat([bytes.subarray(0, 33), declaration, bytes.subarray(33)]);
}

test('normalizes an untagged renderer PNG to one canonical sRGB declaration', async () => {
  const normalized = await normalizeEvidencePng(rawPng());
  assert.deepEqual(inspectEvidencePng(normalized), { width: 2, height: 1, bitDepth: 8, colorType: 6, colorSpace: 'srgb', alphaBounds: { x: 0, y: 0, width: 1, height: 1 }, visiblePixelCount: 1 });
});

test('converts a non-sRGB ICC image before canonicalizing its declaration', async () => {
  const source = withGenericRgb(rawPng()); let received;
  const normalized = await normalizeEvidencePng(source, { convertToSrgb: async (bytes) => { received = bytes; return rawPng(); } });
  assert.deepEqual(received, source);
  assert.equal(inspectEvidencePng(normalized).colorSpace, 'srgb');
});

test('refuses to relabel a non-sRGB ICC image without a color converter', async () => {
  await assert.rejects(normalizeEvidencePng(withGenericRgb(rawPng())), /requires color conversion/);
});

test('macOS converter uses the fixed system sRGB profile and bounded sips process', async () => {
  const calls = []; const files = new Map();
  const convert = createMacOsSrgbConverter({
    makeTemporaryDir: async () => '/tmp/fixed-conversion',
    write: async (path, bytes) => files.set(path, bytes),
    read: async (path) => files.get(path),
    remove: async () => {},
    runProcess: async (executable, args, options) => { calls.push({ executable, args, options }); files.set('/tmp/fixed-conversion/output.png', rawPng()); return { status: 0, stdout: '', stderr: '' }; }
  });
  const result = await convert(withGenericRgb(rawPng()));
  assert.deepEqual(result, rawPng());
  assert.equal(calls[0].executable, '/usr/bin/sips');
  assert.deepEqual(calls[0].args, ['--matchTo', '/System/Library/ColorSync/Profiles/sRGB Profile.icc', '/tmp/fixed-conversion/input.png', '--out', '/tmp/fixed-conversion/output.png']);
  assert.equal(calls[0].options.timeoutMs, 30_000);
});
