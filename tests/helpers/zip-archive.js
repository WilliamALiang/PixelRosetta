import { deflateRawSync } from 'node:zlib';
import { crc32 } from '../../src/security/crc32.js';
const u16 = (value) => { const out = Buffer.alloc(2); out.writeUInt16LE(value); return out; };
const u32 = (value) => { const out = Buffer.alloc(4); out.writeUInt32LE(value >>> 0); return out; };
export function createZipArchive(entries, input = {}) {
  const options = typeof input === 'number' ? { method: input } : input; const local = []; const central = []; let offset = 0;
  for (const [name, value] of entries) {
    const data = Buffer.isBuffer(value) ? value : Buffer.from(String(value)); const method = options.methods?.[name] ?? options.method ?? 0; const compressed = method === 8 ? deflateRawSync(data) : data; const checksum = (crc32(data) ^ (options.corruptCrc?.includes(name) ? 0xffffffff : 0)) >>> 0; const size = options.declaredExpandedSizes?.[name] ?? data.length; const flags = options.flags?.[name] ?? 0x0800; const localName = Buffer.from(options.localNames?.[name] ?? name); const centralName = Buffer.from(name); const localMethod = options.localMethods?.[name] ?? method;
    const header = Buffer.concat([u32(0x04034b50), u16(20), u16(flags), u16(localMethod), u16(0), u16(0), u32(checksum), u32(compressed.length), u32(size), u16(localName.length), u16(0), localName]); local.push(header, compressed);
    const mode = options.unixModes?.[name] ?? (name.endsWith('/') ? 0o040755 : 0o100644);
    central.push(Buffer.concat([u32(0x02014b50), u16((3 << 8) | 20), u16(20), u16(flags), u16(method), u16(0), u16(0), u32(checksum), u32(compressed.length), u32(size), u16(centralName.length), u16(0), u16(0), u16(0), u16(0), u32((mode << 16) >>> 0), u32(offset), centralName])); offset += header.length + compressed.length;
  }
  const directory = Buffer.concat(central); return Buffer.concat([...local, directory, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(directory.length), u32(offset), u16(0)]);
}
