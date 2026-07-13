import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { loadSketchtoolDesignExportProvider } from '../src/core/sketchtool-export.js';
import { writeFakeSketchtool } from './helpers/fake-sketchtool.js';
import { SKETCH_BITMAP_PNG } from './helpers/sketch-archive.js';

test('sketchtool provider falls back from nested symbol ids to the concrete layer id', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketchtool-nested-id-'));
  const designFile = join(dir, 'company.sketch');
  await writeFile(designFile, Buffer.from('sketch'));
  const nestedId = 'symbol-instance:concrete-layer';
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(dir, {
    emptyItems: [nestedId]
  });
  const provider = await loadSketchtoolDesignExportProvider({
    designFile,
    sketchtoolPath,
    exportRootDir: join(dir, 'exports')
  });

  const result = await provider.exportLayer({ layerId: nestedId });
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));

  assert.deepEqual(loggedArgs.map((args) => args.find((arg) => arg.startsWith('--item='))), [
    '--item=symbol-instance:concrete-layer',
    '--item=concrete-layer'
  ]);
  assert.equal(result.assetPath.endsWith('concrete-layer.png'), true);
  assert.deepEqual(result.bytes, SKETCH_BITMAP_PNG);
});

test('sketchtool provider requests retina-scale PNG exports by default', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketchtool-retina-scale-'));
  const designFile = join(dir, 'company.sketch');
  await writeFile(designFile, Buffer.from('sketch'));
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(dir);
  const provider = await loadSketchtoolDesignExportProvider({
    designFile,
    sketchtoolPath,
    exportRootDir: join(dir, 'exports')
  });

  const result = await provider.exportLayer({ layerId: 'search-icon' });
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));

  assert.equal(result.scale, 2);
  assert.ok(loggedArgs[0].includes('--scales=2'));
  assert.ok(loggedArgs[0].includes('--cropped=NO'), 'layer evidence must preserve the logical layer frame');
});

test('sketchtool provider honors per-artboard scale for native 1x and 2x evidence', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketchtool-artboard-scales-'));
  const designFile = join(dir, 'company.sketch'); await writeFile(designFile, Buffer.from('sketch'));
  const { sketchtoolPath, logPath } = await writeFakeSketchtool(dir);
  const provider = await loadSketchtoolDesignExportProvider({ designFile, sketchtoolPath, exportRootDir: join(dir, 'exports') });
  await provider.exportArtboard({ artboardId: 'artboard-home', scale: 1 });
  await provider.exportArtboard({ artboardId: 'artboard-home', scale: 2 });
  const loggedArgs = (await readFile(logPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(loggedArgs.map((args) => args.find((arg) => arg.startsWith('--scales='))), ['--scales=1', '--scales=2']);
  const outputDirs = loggedArgs.map((args) => args.find((arg) => arg.startsWith('--output=')));
  assert.equal(new Set(outputDirs).size, 2, 'each scale must use an isolated output directory');
});
