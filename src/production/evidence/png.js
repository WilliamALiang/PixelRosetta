import { inflateSync } from 'node:zlib';
import { PNG } from 'pngjs';

import { throwIfProductionCancelled } from '../cancellation.js';
import { crc32 } from '../../security/crc32.js';
import { DEFAULT_INPUT_LIMITS } from '../../security/input-limits.js';

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const VALID_DEPTHS = new Map([[0, new Set([1, 2, 4, 8, 16])], [2, new Set([8, 16])], [3, new Set([1, 2, 4, 8])], [4, new Set([8, 16])], [6, new Set([8, 16])]]);

function invalid(message) { return new Error(`Invalid evidence PNG: ${message}`); }

function inspectIcc(data) {
  const separator = data.indexOf(0);
  if (separator < 1 || separator > 79 || separator + 2 > data.length) throw invalid('malformed iCCP profile name');
  const name = data.subarray(0, separator).toString('latin1');
  if (data[separator + 1] !== 0) throw invalid('unsupported iCCP compression method');
  const compressed = data.subarray(separator + 2);
  if (!compressed.length || compressed.length > 4 * 1024 * 1024) throw invalid('iCCP compressed size limit exceeded');
  let profile;
  try { profile = inflateSync(compressed, { maxOutputLength: 16 * 1024 * 1024 }); } catch { throw invalid('iCCP profile is truncated or exceeds its expanded limit'); }
  if (profile.length < 128 || profile.readUInt32BE(0) !== profile.length || profile.toString('ascii', 16, 20) !== 'RGB ' || profile.toString('ascii', 36, 40) !== 'acsp') throw invalid('iCCP payload is not a complete RGB ICC profile');
  if (name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() !== 'srgb iec61966-2.1') throw invalid(`unknown ICC profile ${name}`);
  return 'srgb';
}

function iccProfileName(data) {
  const separator = data.indexOf(0);
  if (separator < 1 || separator > 79) throw invalid('malformed iCCP profile name');
  return data.subarray(0, separator).toString('latin1').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii'); const length = Buffer.alloc(4); length.writeUInt32BE(data.length); const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, checksum]);
}

function chunks(bytes, signal) {
  const result = [];
  let offset = 8;
  let ended = false;
  while (offset < bytes.length) {
    throwIfProductionCancelled(signal);
    if (offset + 12 > bytes.length) throw invalid('truncated chunk header');
    const length = bytes.readUInt32BE(offset);
    const end = offset + 8 + length;
    if (!Number.isSafeInteger(end) || end + 4 > bytes.length) throw invalid('truncated chunk payload');
    const typeBytes = bytes.subarray(offset + 4, offset + 8);
    const type = typeBytes.toString('ascii');
    const data = bytes.subarray(offset + 8, end);
    if (bytes.readUInt32BE(end) !== crc32(Buffer.concat([typeBytes, data]))) throw invalid(`CRC mismatch in ${type}`);
    if (!result.length && type !== 'IHDR') throw invalid('IHDR must be the first chunk');
    if (type === 'IHDR' && (result.length || length !== 13)) throw invalid('invalid or duplicate IHDR');
    result.push({ type, data });
    offset = end + 4;
    if (type === 'IEND') {
      if (length) throw invalid('IEND must be empty');
      if (offset !== bytes.length) throw invalid('trailing bytes after IEND');
      ended = true;
      break;
    }
  }
  if (!ended) throw invalid('truncated PNG without IEND');
  if (!result.some(({ type }) => type === 'IDAT')) throw invalid('PNG has no IDAT data');
  return result;
}

export function inspectEvidencePng(bytes, { maxPixels = DEFAULT_INPUT_LIMITS.maxDecodedRasterPixels, signal } = {}) {
  throwIfProductionCancelled(signal);
  if (!Buffer.isBuffer(bytes) || bytes.length < 33 || !bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('Invalid PNG signature');
  if (!Number.isSafeInteger(maxPixels) || maxPixels <= 0) throw new TypeError('maxPixels must be a positive safe integer');
  const scanned = chunks(bytes, signal);
  const ihdr = scanned[0].data;
  const width = ihdr.readUInt32BE(0); const height = ihdr.readUInt32BE(4); const bitDepth = ihdr[8]; const colorType = ihdr[9];
  if (!width || !height || BigInt(width) * BigInt(height) > BigInt(maxPixels)) throw new Error('PNG decoded pixel limit exceeded');
  if (!VALID_DEPTHS.get(colorType)?.has(bitDepth) || ihdr[10] !== 0 || ihdr[11] !== 0 || ihdr[12] > 1) throw invalid('unsupported IHDR encoding');
  const declarations = scanned.flatMap(({ type, data }) => type === 'sRGB' ? [(data.length === 1 && data[0] <= 3) ? 'srgb' : (() => { throw invalid('invalid sRGB rendering intent'); })()] : type === 'iCCP' ? [inspectIcc(data)] : []);
  if (declarations.length !== 1) throw invalid(`color space must contain exactly one sRGB or iCCP declaration, received ${declarations.length}`);
  let decoded;
  try { decoded = PNG.sync.read(bytes, { skipRescale: true, colorType: 6 }); } catch (error) { throw invalid(`pixel decode failed: ${error.message}`); }
  if (decoded.width !== width || decoded.height !== height || decoded.data.length !== width * height * 4) throw invalid('decoded dimensions disagree with IHDR');
  let minX = width; let minY = height; let maxX = -1; let maxY = -1; let visiblePixelCount = 0;
  for (let y = 0; y < height; y += 1) {
    if (y % 256 === 0) throwIfProductionCancelled(signal);
    for (let x = 0; x < width; x += 1) if (decoded.data[(y * width + x) * 4 + 3]) { visiblePixelCount += 1; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  }
  if (!visiblePixelCount) throw new Error('PNG is fully transparent');
  return { width, height, bitDepth, colorType, colorSpace: 'srgb', alphaBounds: { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }, visiblePixelCount };
}

export async function normalizeEvidencePng(bytes, { convertToSrgb, maxPixels = DEFAULT_INPUT_LIMITS.maxDecodedRasterPixels, signal } = {}) {
  throwIfProductionCancelled(signal);
  if (!Buffer.isBuffer(bytes) || !bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('Invalid PNG signature');
  const scanned = chunks(bytes, signal); const declarations = scanned.filter(({ type }) => type === 'sRGB' || type === 'iCCP');
  const requiresConversion = declarations.some(({ type, data }) => type === 'iCCP' && iccProfileName(data) !== 'srgb iec61966-2.1');
  let source = bytes;
  if (requiresConversion) {
    if (typeof convertToSrgb !== 'function') throw invalid('non-sRGB ICC profile requires color conversion');
    source = await convertToSrgb(bytes, { signal }); throwIfProductionCancelled(signal);
    if (!Buffer.isBuffer(source)) throw invalid('color converter returned no PNG bytes');
  }
  const sourceChunks = chunks(source, signal); const ihdr = sourceChunks[0].data; const width = ihdr.readUInt32BE(0); const height = ihdr.readUInt32BE(4);
  if (!width || !height || BigInt(width) * BigInt(height) > BigInt(maxPixels)) throw new Error('PNG decoded pixel limit exceeded');
  let decoded;
  try { decoded = PNG.sync.read(source, { skipRescale: true, colorType: 6 }); } catch (error) { throw invalid(`pixel decode failed: ${error.message}`); }
  const encoded = PNG.sync.write(decoded, { colorType: 6, inputColorType: 6 });
  return Buffer.concat([encoded.subarray(0, 33), pngChunk('sRGB', Buffer.from([0])), encoded.subarray(33)]);
}
