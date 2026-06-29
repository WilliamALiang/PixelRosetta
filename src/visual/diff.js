import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';

import { analyzeChangedPixels } from './analyze-diff.js';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const crcTable = new Uint32Array(256).map((_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data = Buffer.alloc(0)) {
  const name = Buffer.from(type);
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  name.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return chunk;
}

function paeth(left, up, upperLeft) {
  const predictor = left + up - upperLeft;
  const leftDistance = Math.abs(predictor - left);
  const upDistance = Math.abs(predictor - up);
  const upperLeftDistance = Math.abs(predictor - upperLeft);

  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) {
    return left;
  }
  return upDistance <= upperLeftDistance ? up : upperLeft;
}

function unfilterScanline(filter, row, previous, bytesPerPixel) {
  const output = Buffer.alloc(row.length);
  for (let index = 0; index < row.length; index += 1) {
    const left = index >= bytesPerPixel ? output[index - bytesPerPixel] : 0;
    const up = previous[index] ?? 0;
    const upperLeft = index >= bytesPerPixel ? previous[index - bytesPerPixel] ?? 0 : 0;
    let predicted = 0;

    if (filter === 1) {
      predicted = left;
    } else if (filter === 2) {
      predicted = up;
    } else if (filter === 3) {
      predicted = Math.floor((left + up) / 2);
    } else if (filter === 4) {
      predicted = paeth(left, up, upperLeft);
    } else if (filter !== 0) {
      throw new Error(`Unsupported PNG filter: ${filter}`);
    }

    output[index] = (row[index] + predicted) & 0xff;
  }
  return output;
}

function assertPngSignature(bytes) {
  if (bytes.length < pngSignature.length || !bytes.subarray(0, pngSignature.length).equals(pngSignature)) {
    throw new Error('Expected a PNG image.');
  }
}

async function readPng(filePath) {
  const bytes = await readFile(filePath);
  assertPngSignature(bytes);

  let offset = pngSignature.length;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks = [];

  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString('ascii');
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || ![2, 6].includes(colorType) || interlace !== 0) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}`);
  }

  const bytesPerPixel = colorType === 6 ? 4 : 3;
  const rowLength = width * bytesPerPixel;
  const inflated = inflateSync(Buffer.concat(idatChunks));
  const rgba = Buffer.alloc(width * height * 4);
  let inputOffset = 0;
  let previous = Buffer.alloc(rowLength);

  for (let y = 0; y < height; y += 1) {
    const filter = inflated[inputOffset];
    inputOffset += 1;
    const row = inflated.subarray(inputOffset, inputOffset + rowLength);
    inputOffset += rowLength;
    const unfiltered = unfilterScanline(filter, row, previous, bytesPerPixel);
    previous = unfiltered;

    for (let x = 0; x < width; x += 1) {
      const source = x * bytesPerPixel;
      const target = (y * width + x) * 4;
      rgba[target] = unfiltered[source];
      rgba[target + 1] = unfiltered[source + 1];
      rgba[target + 2] = unfiltered[source + 2];
      rgba[target + 3] = colorType === 6 ? unfiltered[source + 3] : 255;
    }
  }

  return { width, height, rgba };
}

async function writeRgbaPng(filePath, width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const scanlines = [];
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width * 4;
    scanlines.push(Buffer.from([0]), rgba.subarray(rowStart, rowStart + width * 4));
  }

  await writeFile(filePath, Buffer.concat([
    pngSignature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(scanlines))),
    pngChunk('IEND')
  ]));
}

function pixelChanged(actual, expected, offset) {
  return (
    actual[offset] !== expected[offset] ||
    actual[offset + 1] !== expected[offset + 1] ||
    actual[offset + 2] !== expected[offset + 2] ||
    actual[offset + 3] !== expected[offset + 3]
  );
}

export async function compareScreenshots({ actualPath, expectedPath, outDir, threshold = 0.01 }) {
  // v2/v3 EN: Compare PNGs first, then v3 derives repair-friendly regions from changed pixels.
  // v2/v3 中文：先比较 PNG，再由 v3 从变化像素推导可修复的区域。
  await mkdir(outDir, { recursive: true });
  const diffImagePath = join(outDir, 'diff.png');
  const actual = await readPng(actualPath);
  const expected = await readPng(expectedPath);

  if (actual.width !== expected.width || actual.height !== expected.height) {
    return {
      valid: false,
      totalPixels: 0,
      changedPixels: 0,
      changedRatio: 1,
      threshold,
      diffImagePath,
      analysis: { classification: 'global', clusters: [] },
      diagnostics: [
        {
          code: 'visual.sizeMismatch',
          severity: 'error',
          message: 'Actual and expected screenshots have different dimensions.',
          actual: { width: actual.width, height: actual.height },
          expected: { width: expected.width, height: expected.height }
        }
      ]
    };
  }

  const totalPixels = actual.width * actual.height;
  const diff = Buffer.alloc(actual.rgba.length);
  const changedPixelPoints = [];
  let changedPixels = 0;

  for (let pixel = 0; pixel < totalPixels; pixel += 1) {
    const offset = pixel * 4;
    if (pixelChanged(actual.rgba, expected.rgba, offset)) {
      changedPixels += 1;
      changedPixelPoints.push({ x: pixel % actual.width, y: Math.floor(pixel / actual.width) });
      diff[offset] = 255;
      diff[offset + 1] = 0;
      diff[offset + 2] = 0;
      diff[offset + 3] = 255;
    }
  }

  await writeRgbaPng(diffImagePath, actual.width, actual.height, diff);
  const changedRatio = Number((changedPixels / totalPixels).toFixed(6));
  const analysis = analyzeChangedPixels({
    width: actual.width,
    height: actual.height,
    changedPixels: changedPixelPoints
  });

  return {
    valid: changedRatio <= threshold,
    totalPixels,
    changedPixels,
    changedRatio,
    threshold,
    diffImagePath,
    analysis,
    diagnostics: []
  };
}
