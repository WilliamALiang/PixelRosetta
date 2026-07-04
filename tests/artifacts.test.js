import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  assertSafePath,
  extractSchemaVersion,
  hashFile,
  hashJson,
  isPngFile,
  prepareArtifactOutDir,
  readJsonArtifact,
  stableJson,
  writeJsonArtifact
} from '../src/codegen/artifacts.js';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('artifact helpers write stable JSON and calculate deterministic hashes', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-artifacts-'));
  const outDir = await prepareArtifactOutDir(join(base, 'out'));
  const filePath = await writeJsonArtifact(join(outDir, 'artifact.json'), { b: 2, a: 1 });

  assert.equal(stableJson({ b: 2, a: 1 }), '{"a":1,"b":2}');
  assert.match(hashJson({ b: 2, a: 1 }), /^sha256:/);
  assert.match(await hashFile(filePath), /^sha256:/);
  assert.equal(extractSchemaVersion({ schemaVersion: 'pixelrosetta.example.v1' }), 'pixelrosetta.example.v1');

  const parsed = await readJsonArtifact(filePath, 'artifact', { mustExist: true });
  assert.deepEqual(parsed, { b: 2, a: 1 });
  assert.match(await readFile(filePath, 'utf8'), /\n$/);
});

test('artifact helpers reject symlinked paths and unsafe leaf types', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-artifacts-symlink-'));
  const realOut = join(base, 'real-out');
  const linkedOut = join(base, 'linked-out');
  await mkdir(realOut, { recursive: true });
  await symlink(realOut, linkedOut);

  await assert.rejects(() => prepareArtifactOutDir(linkedOut), /outDir uses symlink/);
  await assert.rejects(
    () => assertSafePath(join(base, 'missing', 'leaf.json'), 'missingLeaf', { mustExist: true, leafType: 'file' }),
    /missingLeaf does not exist/
  );
});

test('artifact helpers reject raw path traversal before resolving paths', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-artifacts-traversal-'));
  const outDir = await prepareArtifactOutDir(join(base, 'out'));
  const filePath = await writeJsonArtifact(join(outDir, 'artifact.json'), { ok: true });

  await assert.rejects(
    () => assertSafePath(`${outDir}/../out/artifact.json`, 'artifact', { mustExist: true, leafType: 'file' }),
    /path traversal/
  );
  await assert.rejects(
    () => prepareArtifactOutDir(`${base}/out/../other-out`),
    /path traversal/
  );
  assert.deepEqual(await readJsonArtifact(filePath, 'artifact'), { ok: true });
});

test('artifact helpers validate PNG signatures without inventing visual evidence', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-artifacts-png-'));
  const pngPath = join(base, 'image.png');
  const textPath = join(base, 'not-image.png');
  await writeFile(pngPath, Buffer.concat([PNG_SIGNATURE, Buffer.from('rest')]));
  await writeFile(textPath, 'not a png', 'utf8');

  assert.equal(await isPngFile(pngPath), true);
  assert.equal(await isPngFile(textPath), false);
  assert.equal(await isPngFile(join(base, 'missing.png')), false);
});
