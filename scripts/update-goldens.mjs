#!/usr/bin/env node

import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithSymbolInstance
} from '../tests/helpers/sketch-archive.js';
import { exportPageSpec } from '../src/core/pipeline.js';
import { writeHtmlPreview } from '../src/render/html-preview.js';
import { capturePreviewScreenshot } from '../src/visual/screenshot.js';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const factories = {
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithSymbolInstance
};
const defaultViewport = { width: 390, height: 844 };

function flag(args, name, fallback = null) {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}

function compactDiagnostic(diagnostic, fixtureId) {
  return {
    id: fixtureId,
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnostic.message
  };
}

function browserUnavailableSkip(fixtureId) {
  return {
    id: fixtureId,
    code: 'visual.browserUnavailable',
    severity: 'warning',
    message: 'Golden screenshot capture was skipped because browser rendering was marked unavailable.'
  };
}

async function main(argv = process.argv.slice(2)) {
  // v4 EN: Golden updates capture real screenshots only; browser gaps become explicit skips.
  // v4 中文：golden 更新只采集真实截图；浏览器缺失会变成显式跳过项。
  const manifestPath = resolve(flag(argv, '--manifest', join(repoRoot, 'fixtures/evaluation/manifest.json')));
  const outDir = resolve(flag(argv, '--out', join(repoRoot, 'fixtures/evaluation/goldens')));
  const reportPath = resolve(flag(argv, '--report', join(outDir, 'golden-update-report.json')));
  const acceptBrowserUnavailable = argv.includes('--accept-browser-unavailable');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const updated = [];
  const skipped = [];

  await mkdir(outDir, { recursive: true });

  for (const fixture of manifest.fixtures.filter((item) => item.referenceScreenshot)) {
    if (acceptBrowserUnavailable) {
      skipped.push(browserUnavailableSkip(fixture.id));
      continue;
    }

    const factory = factories[fixture.archiveFactory];
    if (!factory) {
      skipped.push({
        id: fixture.id,
        code: 'golden.unknownFactory',
        severity: 'error',
        message: fixture.archiveFactory
      });
      continue;
    }

    const workDir = await mkdtemp(join(tmpdir(), `pixelrosetta-golden-${fixture.id}-`));
    const sketchPath = join(workDir, `${fixture.id}.sketch`);
    await writeFile(sketchPath, factory());

    const spec = await exportPageSpec(sketchPath, { profile: 'default', assetOutDir: workDir });
    const preview = await writeHtmlPreview(spec, workDir);
    const screenshot = await capturePreviewScreenshot({
      previewPath: preview.previewPath,
      outDir: workDir,
      viewport: fixture.viewport ?? manifest.goldenPolicy?.viewport ?? defaultViewport
    });

    if (screenshot.diagnostics.length > 0) {
      skipped.push(compactDiagnostic(screenshot.diagnostics[0], fixture.id));
      continue;
    }

    const targetPath = resolve(dirname(manifestPath), fixture.referenceScreenshot);
    await mkdir(dirname(targetPath), { recursive: true });
    await copyFile(screenshot.screenshotPath, targetPath);
    updated.push({ id: fixture.id, path: targetPath });
  }

  const report = { ok: skipped.length === 0 || acceptBrowserUnavailable, updated, skipped };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ ok: false, error: error.message }, null, 2)}\n`);
  process.exitCode = 1;
});
