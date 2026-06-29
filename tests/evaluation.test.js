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
import { exportPageSpec, inspectDesignFile } from '../src/core/pipeline.js';
import { writeHtmlPreview } from '../src/render/html-preview.js';
import { validatePageSpec } from '../src/schema/validate.js';

const manifestPath = new URL('../fixtures/evaluation/manifest.json', import.meta.url);

const archiveFactories = {
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithSymbolInstance
};

function findLayoutNode(node, sourceId) {
  if (node.sourceLayerIds?.includes(sourceId)) {
    return node;
  }
  for (const child of node.children ?? []) {
    const match = findLayoutNode(child, sourceId);
    if (match) {
      return match;
    }
  }
  return undefined;
}

test('evaluation manifests run through inspect, export, preview, and validate', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.equal(manifest.schemaVersion, 'pixelrosetta-evaluation-1.0.0');
  assert.equal(manifest.fixtures.length >= 5, true);

  for (const fixture of manifest.fixtures) {
    const archiveFactory = archiveFactories[fixture.archiveFactory];
    assert.ok(archiveFactory, `Unknown archive factory: ${fixture.archiveFactory}`);

    const sourceDir = await mkdtemp(join(tmpdir(), `pixelrosetta-eval-${fixture.id}-source-`));
    const outDir = await mkdtemp(join(tmpdir(), `pixelrosetta-eval-${fixture.id}-`));
    const sketchPath = join(sourceDir, `${fixture.id}.sketch`);
    await writeFile(sketchPath, archiveFactory());

    const summary = await inspectDesignFile(sketchPath);
    assert.equal(summary.importer, fixture.expected.importer);

    const spec = await exportPageSpec(sketchPath, {
      profile: 'default',
      assetOutDir: outDir
    });
    const preview = await writeHtmlPreview(spec, outDir);
    const validation = validatePageSpec(spec);

    assert.equal(validation.valid, true, fixture.id);
    assert.equal(preview.previewPath, join(outDir, 'preview.html'));
    assert.equal(spec.metadata.source.importer.name, fixture.expected.importer);
    assert.equal(spec.assets.length >= fixture.expected.minAssetCount, true, fixture.id);

    for (const sourceId of fixture.expected.sourceLayerIds) {
      assert.ok(findLayoutNode(spec.layoutTree, sourceId), `${fixture.id} missing ${sourceId}`);
    }

    if (fixture.referenceScreenshot) {
      assert.fail('Reference screenshot diff is not expected until Task 3 produces durable golden images.');
    }
  }
});
