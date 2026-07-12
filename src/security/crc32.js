const TABLE = Uint32Array.from({ length: 256 }, (_, value) => { let current = value; for (let bit = 0; bit < 8; bit += 1) current = (current & 1) ? (current >>> 1) ^ 0xedb88320 : current >>> 1; return current >>> 0; });
export function crc32(bytes) { let value = 0xffffffff; for (const byte of bytes) value = TABLE[(value ^ byte) & 0xff] ^ (value >>> 8); return (value ^ 0xffffffff) >>> 0; }
