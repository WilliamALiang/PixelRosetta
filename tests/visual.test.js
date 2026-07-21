import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { exportPageSpec } from '../src/core/pipeline.js';
import { callPixelRosettaTool } from '../src/mcp/tools.js';
import { writeHtmlPreview } from '../src/render/html-preview.js';
import { optionalFidelityCapabilities } from '../src/visual/fidelity-providers.js';
import { analyzeChangedPixels } from '../src/visual/analyze-diff.js';
import { compareScreenshots } from '../src/visual/diff.js';
import { capturePreviewScreenshot } from '../src/visual/screenshot.js';

const cliPath = new URL('../src/cli.js', import.meta.url);
const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('optional fidelity providers default to unavailable without crashing', () => {
  const capabilities = optionalFidelityCapabilities();

  assert.deepEqual(capabilities, {
    sketchSchema: { available: false, packageName: '@sketch-hq/sketch-file-format' },
    spatialIndex: { available: false, packageName: 'rbush' },
    bitmapProcessor: { available: false, packageName: 'sharp' },
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' },
    fontMetrics: { available: false, packageName: 'fontkit' },
    pixelDiff: { available: false, packageName: 'pixelmatch' },
    perceptualDiff: { available: false, packageName: 'ssim.js' },
    reviewDiff: { available: false, packageName: 'resemblejs' },
    vectorGeometry: { available: false, packageName: 'paper' },
    layoutEngine: { available: false, packageName: 'yoga-layout' },
    computerVision: { available: false, packageName: 'image-js' }
  });
});

function runCli(args) {
  return spawnSync(process.execPath, [cliPath.pathname, ...args], {
    encoding: 'utf8'
  });
}

function jsonStdout(result) {
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
}

const crcTable = new Uint32Array(256).map((_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data = Buffer.alloc(0)) {
  const name = Buffer.from(type);
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  name.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return chunk;
}

function rgbaPng(width, height, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const scanlines = [];
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width * 4;
    scanlines.push(Buffer.from([0]), Buffer.from(pixels.slice(rowStart, rowStart + width * 4)));
  }

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(scanlines))),
    pngChunk('IEND')
  ]);
}

async function assertScreenshotResult(result, expectedPath) {
  assert.equal(result.screenshotPath, expectedPath);
  if (result.diagnostics.length === 0) {
    const bytes = await readFile(result.screenshotPath);
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    return;
  }

  assert.equal(result.diagnostics.length, 1);
  assert.ok(['visual.browserUnavailable', 'visual.playwrightMissing'].includes(result.diagnostics[0].code));
}

async function writeDiffFixtures(outDir) {
  const expectedPath = join(outDir, 'expected.png');
  const actualPath = join(outDir, 'actual.png');

  await writeFile(expectedPath, rgbaPng(2, 1, [
    255, 0, 0, 255,
    0, 0, 255, 255
  ]));
  await writeFile(actualPath, rgbaPng(2, 1, [
    255, 0, 0, 255,
    0, 255, 0, 255
  ]));

  return { actualPath, expectedPath };
}

test('capturePreviewScreenshot writes a deterministic preview screenshot', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-helper-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });
  const preview = await writeHtmlPreview(spec, outDir);

  const result = await capturePreviewScreenshot({
    previewPath: preview.previewPath,
    outDir,
    viewport: { width: 390, height: 844 }
  });

  assert.equal(result.viewport.width, 390);
  assert.equal(result.viewport.height, 844);
  await assertScreenshotResult(result, join(outDir, 'preview.png'));
});

test('compareScreenshots writes a structured PNG diff report', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-diff-'));
  const { actualPath, expectedPath } = await writeDiffFixtures(outDir);

  const report = await compareScreenshots({
    actualPath,
    expectedPath,
    outDir,
    threshold: 0.25
  });

  assert.equal(report.valid, false);
  assert.equal(report.totalPixels, 2);
  assert.equal(report.changedPixels, 1);
  assert.equal(report.changedRatio, 0.5);
  assert.equal(report.threshold, 0.25);
  assert.equal(report.diffImagePath, join(outDir, 'diff.png'));
  assert.deepEqual(report.diagnostics, []);

  const diffBytes = await readFile(report.diffImagePath);
  assert.deepEqual([...diffBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
});

test('CLI diff command writes a structured PNG diff report', async () => {
  const sourceDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-cli-diff-source-'));
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-cli-diff-'));
  const { actualPath, expectedPath } = await writeDiffFixtures(sourceDir);

  const result = runCli([
    'diff',
    actualPath,
    expectedPath,
    '--out',
    outDir,
    '--threshold',
    '0.25'
  ]);

  assert.equal(result.status, 1);
  const output = jsonStdout(result);
  assert.equal(output.valid, false);
  assert.equal(output.changedPixels, 1);
  assert.equal(output.diffImagePath, join(outDir, 'diff.png'));
});

test('compare_ui_preview MCP tool writes a structured PNG diff report', async () => {
  const sourceDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-mcp-diff-source-'));
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-mcp-diff-'));
  const { actualPath, expectedPath } = await writeDiffFixtures(sourceDir);

  const result = await callPixelRosettaTool('compare_ui_preview', {
    actualPath,
    expectedPath,
    outDir,
    threshold: 0.25
  });

  assert.equal(result.structuredContent.valid, false);
  assert.equal(result.structuredContent.changedPixels, 1);
  assert.equal(result.structuredContent.diffImagePath, join(outDir, 'diff.png'));
});

test('compareScreenshots analyzes localized changed-pixel clusters', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-analysis-local-'));
  const expectedPath = join(outDir, 'expected-local.png');
  const actualPath = join(outDir, 'actual-local.png');
  const expectedPixels = Array.from({ length: 4 * 3 * 4 }, () => 0);
  const actualPixels = [...expectedPixels];
  for (const [x, y] of [[1, 0], [2, 0], [1, 1], [2, 1]]) {
    const offset = (y * 4 + x) * 4;
    actualPixels[offset] = 255;
    actualPixels[offset + 3] = 255;
  }
  await writeFile(expectedPath, rgbaPng(4, 3, expectedPixels));
  await writeFile(actualPath, rgbaPng(4, 3, actualPixels));

  const report = await compareScreenshots({ actualPath, expectedPath, outDir, threshold: 0.01 });

  assert.equal(report.analysis.clusters.length, 1);
  assert.deepEqual(report.analysis.clusters[0].bounds, { x: 1, y: 0, width: 2, height: 2 });
  assert.equal(report.analysis.classification, 'localized');
});

test('analyzeChangedPixels handles large contiguous changed-pixel clusters', () => {
  const width = 375;
  const height = 1308;
  const changedPixels = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      changedPixels.push({ x, y });
    }
  }

  const analysis = analyzeChangedPixels({ width, height, changedPixels });

  assert.equal(analysis.classification, 'global');
  assert.equal(analysis.clusters.length, 1);
  assert.deepEqual(analysis.clusters[0].bounds, { x: 0, y: 0, width, height });
  assert.equal(analysis.clusters[0].changedPixels, width * height);
});

test('analyze-diff CLI and MCP classify widespread changes as global', async () => {
  const sourceDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-analysis-global-source-'));
  const cliOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-analysis-global-cli-'));
  const mcpOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-analysis-global-mcp-'));
  const expectedPath = join(sourceDir, 'expected-global.png');
  const actualPath = join(sourceDir, 'actual-global.png');
  const expectedPixels = Array.from({ length: 3 * 3 * 4 }, () => 0);
  const actualPixels = expectedPixels.map((value, index) => (index % 4 === 3 ? 255 : 255));
  await writeFile(expectedPath, rgbaPng(3, 3, expectedPixels));
  await writeFile(actualPath, rgbaPng(3, 3, actualPixels));

  const cliResult = runCli(['analyze-diff', actualPath, expectedPath, '--out', cliOutDir]);
  assert.equal(cliResult.status, 0);
  const cliOutput = jsonStdout(cliResult);
  assert.equal(cliOutput.analysis.classification, 'global');

  const mcpResult = await callPixelRosettaTool('analyze_ui_diff', {
    actualPath,
    expectedPath,
    outDir: mcpOutDir
  });
  assert.equal(mcpResult.structuredContent.analysis.classification, 'global');
});

test('CLI screenshot command writes a preview screenshot artifact', async () => {
  const previewOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-cli-preview-'));
  const previewResult = runCli(['preview', fixturePath.pathname, '--profile', 'default', '--out', previewOutDir]);
  assert.equal(previewResult.status, 0);
  const previewOutput = jsonStdout(previewResult);

  const screenshotOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-cli-screenshot-'));
  const screenshotResult = runCli([
    'screenshot',
    previewOutput.previewPath,
    '--out',
    screenshotOutDir,
    '--width',
    '390',
    '--height',
    '844'
  ]);

  assert.equal(screenshotResult.status, 0);
  const screenshotOutput = jsonStdout(screenshotResult);
  assert.deepEqual(screenshotOutput.viewport, { width: 390, height: 844 });
  await assertScreenshotResult(screenshotOutput, join(screenshotOutDir, 'preview.png'));
});

test('render_ui_screenshot MCP tool writes a preview screenshot artifact', async () => {
  const previewOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-mcp-preview-'));
  const previewResult = await callPixelRosettaTool('render_ui_preview', {
    designFile: fixturePath.pathname,
    profile: 'default',
    outDir: previewOutDir
  });

  const screenshotOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-mcp-screenshot-'));
  const screenshotResult = await callPixelRosettaTool('render_ui_screenshot', {
    previewPath: previewResult.structuredContent.previewPath,
    outDir: screenshotOutDir,
    viewport: { width: 390, height: 844 }
  });

  assert.deepEqual(screenshotResult.structuredContent.viewport, { width: 390, height: 844 });
  await assertScreenshotResult(screenshotResult.structuredContent, join(screenshotOutDir, 'preview.png'));
});

test('render_ui_screenshot rejects a missing guessed path with exact preview candidates', async () => {
  const previewOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-visual-missing-preview-'));
  const candidatePath = join(previewOutDir, 'preview-artboard-123.html');
  await writeFile(candidatePath, '<!doctype html><title>candidate</title>', 'utf8');

  await assert.rejects(
    capturePreviewScreenshot({
      previewPath: join(previewOutDir, 'page-artboard-123', 'preview.html'),
      outDir: join(previewOutDir, 'screenshots')
    }),
    (error) => {
      assert.equal(error.code, 'PREVIEW_FILE_NOT_FOUND');
      assert.equal(error.requestedPath, join(previewOutDir, 'page-artboard-123', 'preview.html'));
      assert.deepEqual(error.candidates, [candidatePath]);
      assert.match(error.message, /Use the exact previewPath returned by render_ui_preview/);
      return true;
    }
  );
});
