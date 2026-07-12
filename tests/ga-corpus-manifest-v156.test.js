import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { buildGaCorpusManifest } from '../src/production/ga/corpus-manifest.js';
import { sketchArchiveWithMultipleArtboards } from './helpers/sketch-archive.js';

test('builds a hash-bound private GA corpus manifest from real Sketch archives', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-corpus-source-'));
  const outRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-corpus-out-'));
  const designFile = join(root, 'private-design.sketch');
  await writeFile(designFile, sketchArchiveWithMultipleArtboards());

  const result = await buildGaCorpusManifest({
    files: [{
      sourceFile: designFile,
      authorization: { status: 'authorized', recordSha256: `sha256:${'a'.repeat(64)}` },
      deIdentification: { status: 'complete', recordSha256: `sha256:${'b'.repeat(64)}` },
      supportRole: 'current'
    }],
    outRoot,
    maxArtboardsPerFile: 10
  });

  assert.equal(result.fileCount, 1);
  assert.equal(result.artboardCount, 3);
  assert.match(result.manifestSha256, /^sha256:[a-f0-9]{64}$/);
  const manifest = JSON.parse(await readFile(result.manifestFile, 'utf8'));
  assert.equal(manifest.partition, 'private');
  assert.equal(manifest.cases[0].fixtureKind, 'real');
  assert.equal(manifest.cases[0].designPath, 'cases/0001.sketch');
  assert.equal(manifest.cases[0].artboardIds.length, 3);
  assert.equal(manifest.cases[0].authorization.status, 'authorized');
  assert.equal(manifest.cases[0].deIdentification.status, 'complete');
  assert.equal(manifest.cases[0].support.supportRole, 'current');
  assert.equal((await stat(join(outRoot, manifest.cases[0].designPath))).isFile(), true);
  assert.equal(JSON.stringify(manifest).includes(designFile), false);
});

test('deduplicates identical Sketch files by content hash', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-corpus-source-'));
  const outRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-corpus-out-'));
  const first = join(root, 'first.sketch');
  const alias = join(root, 'alias.sketch');
  const bytes = sketchArchiveWithMultipleArtboards();
  await writeFile(first, bytes);
  await writeFile(alias, bytes);
  const grant = {
    authorization: { status: 'authorized', recordSha256: `sha256:${'a'.repeat(64)}` },
    deIdentification: { status: 'complete', recordSha256: `sha256:${'b'.repeat(64)}` },
    supportRole: 'current'
  };

  const result = await buildGaCorpusManifest({
    files: [{ sourceFile: first, ...grant }, { sourceFile: alias, ...grant }],
    outRoot
  });

  assert.equal(result.fileCount, 1);
  assert.equal(result.duplicateCount, 1);
});
