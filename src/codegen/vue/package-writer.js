import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { stableJson } from '../artifacts.js';

const hash = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const safe = (path) => { if (!/^(?:pages|components|styles|assets|verification)\/[A-Za-z0-9._/-]+$/.test(path) && !/^[a-z][a-z0-9-]+\.json$/.test(path)) throw new Error(`Candidate path is not allowlisted: ${path}`); if (path.split('/').includes('..') || path === 'delivery-manifest.json' || path === 'package.json') throw new Error(`Candidate path is not allowlisted: ${path}`); return path; };
export async function writeUiPackageCandidate({ outDir, entries }) {
  const target = resolve(outDir); const stage = `${target}.stage-${randomBytes(8).toString('hex')}`; await mkdir(stage, { recursive: false });
  try {
    const files = [];
    for (const entry of [...entries].sort((a, b) => a.path.localeCompare(b.path))) { const relative = safe(entry.path); const bytes = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(typeof entry.content === 'string' ? entry.content : `${stableJson(entry.content)}\n`); const path = join(stage, relative); await mkdir(dirname(path), { recursive: true }); await writeFile(path, bytes, { flag: 'wx' }); files.push({ path: relative, role: entry.role, sha256: hash(bytes), byteLength: bytes.length }); }
    await rename(stage, target); return files;
  } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
}
