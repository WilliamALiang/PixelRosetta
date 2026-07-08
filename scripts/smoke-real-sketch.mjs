#!/usr/bin/env node

import { constants } from 'node:fs';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { exportPageSpec } from '../src/core/pipeline.js';
import { writePreviewArtifacts } from '../src/render/preview-artifacts.js';

const sketchPath = new URL('../docs/公司app.sketch', import.meta.url);

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

try {
  await access(sketchPath, constants.R_OK);
} catch {
  console.log('SKIP docs/公司app.sketch is not present');
  process.exit(0);
}

const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-real-sketch-smoke-'));
const spec = await exportPageSpec(sketchPath, {
  adapter: 'html',
  assetOutDir: outDir
});
const pageSpecPath = join(outDir, 'page-spec.json');
const diagnosticsPath = join(outDir, 'diagnostics.json');
const preview = await writePreviewArtifacts(spec, outDir, {
  includeDebugFlatPreview: true
});
const html = await readFile(preview.previewPath, 'utf8');
const debugHtml = await readFile(preview.debugFlatPreviewPath, 'utf8');

if (!html.includes('<main class="pr-canvas"')) {
  throw new Error('preview.html did not contain a PixelRosetta canvas');
}

if (!html.includes('data-preview-mode="structured"')) {
  throw new Error('preview.html is not marked as the structured main preview');
}

if (!debugHtml.includes('data-preview-mode="debug-flat"')) {
  throw new Error('debug-flat-preview.html is not marked as the debug flat preview');
}

if ((spec.assets ?? []).length === 0) {
  throw new Error('real Sketch smoke expected at least one asset');
}

await writeJsonArtifact(pageSpecPath, spec);
await writeJsonArtifact(diagnosticsPath, spec.diagnostics ?? []);

console.log(JSON.stringify({
  status: 'pass',
  outDir,
  pageSpecPath,
  diagnosticsPath,
  preview,
  assetCount: spec.assets.length,
  resourceBindingCount: spec.resourceBindings?.length ?? 0
}, null, 2));
