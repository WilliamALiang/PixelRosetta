import assert from 'node:assert/strict';
import { copyFile, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { inspectDesignFile, parseDesignFile } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('accepts .sketch.json exports through the Sketch importer boundary', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-json-'));
  const sketchJsonPath = join(outDir, 'home.sketch.json');
  await copyFile(fixturePath, sketchJsonPath);

  const ast = await parseDesignFile(sketchJsonPath);

  assert.equal(ast.importer.name, 'sketch-json');
  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.deepEqual(ast.diagnostics, []);
});

test('binary .sketch archives return explicit unsupported diagnostics', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-binary-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, Buffer.from([0x50, 0x4b, 0x03, 0x04]));

  const summary = await inspectDesignFile(sketchPath);

  assert.deepEqual(summary, {
    importer: 'sketch',
    sourceFile: sketchPath,
    pages: [],
    layerCount: 0,
    assetCount: 0,
    diagnostics: [
      {
        code: 'importer.sketchBinaryUnsupported',
        severity: 'warning',
        message: 'Binary .sketch archive parsing requires a zip parser and is outside this dependency-light v1 boundary.',
        path: sketchPath
      }
    ]
  });
});
