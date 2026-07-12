import assert from 'node:assert/strict';
import { mkdtemp, rename, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openZipArchive } from '../src/importers/zip.js';
import { createZipArchive } from './helpers/zip-archive.js';
async function archive(entries, options = {}) { const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-safe-zip-')); const path = join(root, 'input.sketch'); await writeFile(path, createZipArchive(entries, options)); return path; }
test('rejects traversal, absolute, duplicate, symlink, encrypted, and local-header disagreement', async () => {
  const cases = [
    [[['../escape', '{}']], {}, 'production.input.zip.pathTraversal'], [[['/absolute', '{}']], {}, 'production.input.zip.absolutePath'],
    [[['same', 'a'], ['same', 'b']], {}, 'production.input.zip.duplicatePath'], [[['link', 'x']], { unixModes: { link: 0o120777 } }, 'production.input.zip.symlink'],
    [[['secret', 'x']], { flags: { secret: 0x0801 } }, 'production.input.zip.encrypted'], [[['document.json', '{}']], { localNames: { 'document.json': 'other.json' } }, 'production.input.zip.localNameMismatch']
  ];
  for (const [entries, options, code] of cases) await assert.rejects(() => archive(entries, options).then(openZipArchive), (error) => error.code === code);
});
test('enforces compressed, count, total expanded, and per-entry bounds', async () => {
  const path = await archive([['document.json', '1234567890'], ['page.json', 'abc']]);
  for (const [limits, code] of [[{ maxCompressedSketchBytes: 32 }, 'production.input.zip.compressedSizeExceeded'], [{ maxEntries: 1 }, 'production.input.zip.tooManyEntries'], [{ maxExpandedBytes: 8 }, 'production.input.zip.expandedSizeExceeded'], [{ maxEntryBytes: 8 }, 'production.input.zip.entrySizeExceeded']]) await assert.rejects(() => openZipArchive(path, { limits }), (error) => error.code === code);
});
test('readEntry verifies expanded length and CRC', async () => {
  const crcPath = await archive([['document.json', '{}']], { corruptCrc: ['document.json'] }); const sizePath = await archive([['document.json', '{}']], { declaredExpandedSizes: { 'document.json': 1 } });
  await assert.rejects(() => openZipArchive(crcPath).then((zip) => zip.readEntry('document.json')), /CRC/); await assert.rejects(() => openZipArchive(sizePath).then((zip) => zip.readEntry('document.json')), /expanded length/);
});
test('uses O_NOFOLLOW and detects path replacement after open', async () => {
  const target = await archive([['document.json', '{}']]); const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-zip-link-')); const linked = join(root, 'linked.sketch'); await symlink(target, linked);
  await assert.rejects(() => openZipArchive(linked), (error) => error.code === 'production.input.symlink');
  const replacement = `${target}.replacement`; await writeFile(replacement, createZipArchive([['document.json', '{"v":2}']]));
  await assert.rejects(() => openZipArchive(target, { testAfterOpen: () => rename(replacement, target) }), (error) => error.code === 'production.input.changedDuringRead');
});
