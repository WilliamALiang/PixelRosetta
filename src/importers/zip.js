import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { crc32 } from '../security/crc32.js';
import { InputLimitError, inputLimits } from '../security/input-limits.js';

const zipError = (name, message) => new InputLimitError(`production.input.zip.${name}`, message);
function findEocd(buffer) { for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 65557); offset -= 1) if (buffer.readUInt32LE(offset) === 0x06054b50 && offset + 22 + buffer.readUInt16LE(offset + 20) === buffer.length) return offset; throw zipError('eocdMissing', 'ZIP EOCD is missing'); }
function canonical(name, directory = name.endsWith('/')) {
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) throw zipError('absolutePath', 'ZIP path is absolute');
  if (name.includes('\\') || name.includes('\0')) throw zipError('nonCanonicalPath', 'ZIP path is not canonical');
  const body = directory ? name.slice(0, -1) : name; const segments = body.split('/');
  if (segments.includes('..')) throw zipError('pathTraversal', 'ZIP path traverses root');
  if (segments.some((part) => !part || part === '.')) throw zipError('nonCanonicalPath', 'ZIP path is not canonical');
  return `${segments.join('/')}${directory ? '/' : ''}`;
}
function sameFile(a, b) { return a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs; }

export async function openZipArchive(filePath, { limits: overrides = {}, testAfterOpen = null } = {}) {
  const limits = inputLimits(overrides); let handle; let buffer;
  try {
    try { handle = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW); } catch (error) { if (['ELOOP', 'EMLINK'].includes(error?.code)) throw new InputLimitError('production.input.symlink', 'Sketch input must not be a symlink'); throw error; }
    const before = await handle.stat(); if (!before.isFile()) throw new InputLimitError('production.input.notFile', 'Sketch input must be a file');
    if (before.size > limits.maxCompressedSketchBytes) throw new InputLimitError('production.input.zip.compressedSizeExceeded', 'Compressed Sketch size exceeds limit');
    if (testAfterOpen) await testAfterOpen(); buffer = await handle.readFile(); const after = await handle.stat(); const pathAfter = await lstat(filePath).catch(() => null);
    if (!pathAfter || pathAfter.isSymbolicLink() || !sameFile(before, after) || pathAfter.dev !== after.dev || pathAfter.ino !== after.ino || buffer.length !== after.size) throw new InputLimitError('production.input.changedDuringRead', 'Sketch input changed while reading');
  } finally { await handle?.close(); }
  const eocd = findEocd(buffer); const count = buffer.readUInt16LE(eocd + 10); const centralSize = buffer.readUInt32LE(eocd + 12); const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (count > limits.maxEntries) throw zipError('tooManyEntries', 'ZIP has too many entries');
  if (centralOffset + centralSize !== eocd) throw zipError('centralDirectoryRange', 'Central directory range is invalid');
  const descriptors = []; const identities = new Set(); let expandedTotal = 0; let cursor = centralOffset;
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > eocd || buffer.readUInt32LE(cursor) !== 0x02014b50) throw zipError('centralHeaderMissing', 'Central header is invalid');
    const madeBy = buffer.readUInt16LE(cursor + 4); const flags = buffer.readUInt16LE(cursor + 8); const method = buffer.readUInt16LE(cursor + 10); const checksum = buffer.readUInt32LE(cursor + 16); const compressedSize = buffer.readUInt32LE(cursor + 20); const expandedSize = buffer.readUInt32LE(cursor + 24); const nameLength = buffer.readUInt16LE(cursor + 28); const extraLength = buffer.readUInt16LE(cursor + 30); const commentLength = buffer.readUInt16LE(cursor + 32); const external = buffer.readUInt32LE(cursor + 38); const localOffset = buffer.readUInt32LE(cursor + 42);
    if (flags & 1) throw zipError('encrypted', 'Encrypted entries are unsupported'); if (![0, 8].includes(method)) throw zipError('compressionMethod', 'Compression method is unsupported');
    const rawName = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLength); const mode = (madeBy >>> 8) === 3 ? (external >>> 16) & 0xffff : 0; const type = mode & 0o170000;
    if (type === 0o120000) throw zipError('symlink', 'ZIP symlink is forbidden'); if (![0, 0o100000, 0o040000].includes(type)) throw zipError('specialFile', 'ZIP special file is forbidden');
    const directory = type === 0o040000 || rawName.endsWith('/'); const name = canonical(rawName, directory); const identity = directory ? name.slice(0, -1) : name;
    if (identities.has(identity)) throw zipError('duplicatePath', 'Duplicate ZIP path'); identities.add(identity);
    if (expandedSize > limits.maxEntryBytes) throw zipError('entrySizeExceeded', 'ZIP entry exceeds limit'); expandedTotal += expandedSize; if (expandedTotal > limits.maxExpandedBytes) throw zipError('expandedSizeExceeded', 'ZIP expanded total exceeds limit');
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw zipError('localHeaderMissing', 'Local header is invalid'); const localFlags = buffer.readUInt16LE(localOffset + 6); const localMethod = buffer.readUInt16LE(localOffset + 8); const localNameLength = buffer.readUInt16LE(localOffset + 26); const localExtraLength = buffer.readUInt16LE(localOffset + 28); const localName = buffer.toString('utf8', localOffset + 30, localOffset + 30 + localNameLength);
    if (localName !== rawName) throw zipError('localNameMismatch', 'Local name differs'); if (localMethod !== method) throw zipError('localMethodMismatch', 'Local method differs'); if (localFlags !== flags) throw zipError('localFlagsMismatch', 'Local flags differ');
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength; if (dataOffset + compressedSize > centralOffset) throw zipError('dataRange', 'ZIP data range is invalid');
    descriptors.push({ name, directory, mode, method, crc32: checksum, compressedSize, expandedSize, dataOffset }); cursor += 46 + nameLength + extraLength + commentLength;
  }
  const byName = new Map(descriptors.map((item) => [item.name, item]));
  return Object.freeze({ source: Object.freeze({ filePath: resolve(filePath), byteLength: buffer.length, sha256: `sha256:${createHash('sha256').update(buffer).digest('hex')}` }), entries: Object.freeze(descriptors.map(({ dataOffset: _ignored, ...item }) => Object.freeze(item))), has(name) { return byName.has(canonical(name)); }, async readEntry(name) { const item = byName.get(canonical(name)); if (!item) return null; if (item.directory) return Buffer.alloc(0); const compressed = buffer.subarray(item.dataOffset, item.dataOffset + item.compressedSize); let bytes; try { bytes = item.method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: Math.min(item.expandedSize + 1, limits.maxEntryBytes + 1) }); } catch { throw zipError('inflateFailed', `ZIP inflate failed for ${item.name}`); } if (bytes.length !== item.expandedSize) throw zipError('expandedLengthMismatch', `ZIP expanded length mismatch for ${item.name}`); if (crc32(bytes) !== item.crc32) throw zipError('crcMismatch', `ZIP CRC mismatch for ${item.name}`); return bytes; } });
}

export async function readZipEntries(filePath, options = {}) { const archive = await openZipArchive(filePath, options); const entries = new Map(); for (const entry of archive.entries) entries.set(entry.name, await archive.readEntry(entry.name)); return entries; }
