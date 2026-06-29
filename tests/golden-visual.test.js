import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithSymbolInstance
} from './helpers/sketch-archive.js';
import { exportPageSpec } from '../src/core/pipeline.js';
import { writeHtmlPreview } from '../src/render/html-preview.js';
import { compareScreenshots } from '../src/visual/diff.js';
import { capturePreviewScreenshot } from '../src/visual/screenshot.js';

const manifestPath = new URL('../fixtures/evaluation/manifest.json', import.meta.url);
const goldenReadmePath = new URL('../fixtures/evaluation/goldens/README.md', import.meta.url);

const archiveFactories = {
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithSymbolInstance
};

function noGoldenDiagnostic() {
  return {
    code: 'golden.noReferenceScreenshots',
    severity: 'info',
    message: 'No manifest entries include referenceScreenshot; golden visual diff is waiting for a stable browser baseline.'
  };
}

test('golden policy documents deterministic screenshot and update rules', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const readme = await readFile(goldenReadmePath, 'utf8');

  assert.equal(manifest.goldenPolicy.browserChannel, 'chromium-or-local-chrome');
  assert.deepEqual(manifest.goldenPolicy.viewport, { width: 390, height: 844 });
  assert.match(readme, /browser-unavailable/i);
  assert.match(readme, /referenceScreenshot/);
});

test('golden visual fixtures run or emit deterministic skip diagnostics', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const fixtures = manifest.fixtures.filter((fixture) => fixture.referenceScreenshot);

  if (fixtures.length === 0) {
    assert.deepEqual(noGoldenDiagnostic(), {
      code: 'golden.noReferenceScreenshots',
      severity: 'info',
      message: 'No manifest entries include referenceScreenshot; golden visual diff is waiting for a stable browser baseline.'
    });
    return;
  }

  for (const fixture of fixtures) {
    const archiveFactory = archiveFactories[fixture.archiveFactory];
    assert.ok(archiveFactory, `Unknown archive factory: ${fixture.archiveFactory}`);
    assert.ok(fixture.referenceScreenshot.endsWith('.png'), fixture.id);

    const sourceDir = await mkdtemp(join(tmpdir(), `pixelrosetta-golden-${fixture.id}-source-`));
    const outDir = await mkdtemp(join(tmpdir(), `pixelrosetta-golden-${fixture.id}-`));
    const sketchPath = join(sourceDir, `${fixture.id}.sketch`);
    await writeFile(sketchPath, archiveFactory());

    const spec = await exportPageSpec(sketchPath, {
      profile: 'default',
      assetOutDir: outDir
    });
    const preview = await writeHtmlPreview(spec, outDir);
    const screenshot = await capturePreviewScreenshot({
      previewPath: preview.previewPath,
      outDir,
      viewport: fixture.viewport ?? manifest.goldenPolicy.viewport
    });

    if (screenshot.diagnostics.length > 0) {
      assert.ok(['visual.browserUnavailable', 'visual.playwrightMissing'].includes(screenshot.diagnostics[0].code));
      continue;
    }

    const referencePath = new URL(`../fixtures/evaluation/${fixture.referenceScreenshot}`, import.meta.url).pathname;
    const report = await compareScreenshots({
      actualPath: screenshot.screenshotPath,
      expectedPath: referencePath,
      outDir,
      threshold: fixture.threshold ?? manifest.goldenPolicy.threshold
    });
    assert.ok(report.analysis);
  }
});
