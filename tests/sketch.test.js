import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { exportPageSpec, exportPageSpecBatch, inspectDesignFile, parseDesignFile } from '../src/core/pipeline.js';
import {
  SKETCH_BITMAP_PNG,
  minimalSketchArchive,
  sketchArchiveWithArtboardBackground,
  sketchArchiveWithBitmap,
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCenteredText,
  sketchArchiveWithCounterClockwiseCurvedPathShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithDirectPrimitiveLayers,
  sketchArchiveWithGradientFill,
  sketchArchiveWithHiddenGroup,
  sketchArchiveWithInnerShadow,
  sketchArchiveWithImageFill,
  sketchArchiveWithItalicText,
  sketchArchiveWithLayoutHints,
  sketchArchiveWithLetterSpacing,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithMultipleArtboards,
  sketchArchiveWithMultiplyBlend,
  sketchArchiveWithDashedBorder,
  sketchArchiveWithDirectVectorResource,
  sketchArchiveWithEmptyResourceMatch,
  sketchArchiveWithFivePageArtboards,
  sketchArchiveWithLargeCompositeVectorResource,
  sketchArchiveWithMultipleBorders,
  sketchArchiveWithMultipleFills,
  sketchArchiveWithOpenLinePath,
  sketchArchiveWithOval,
  sketchArchiveWithPageAndCutResource,
  sketchArchiveWithPaintOrderOverlay,
  sketchArchiveWithPolygonShape,
  sketchArchiveWithRadialGradient,
  sketchArchiveWithRectanglePathRadius,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithRotatedShape,
  sketchArchiveWithScaledSymbolInstance,
  sketchArchiveWithSliceSheetFirst,
  sketchArchiveWithSymbolInstance,
  sketchArchiveWithTextDecoration,
  sketchArchiveWithTextCompositeVectorResource,
  sketchArchiveWithTranslucentGroup,
  sketchArchiveWithVectorOnlyResource,
  sketchArchiveWithVerticalCenterText,
  sketchArchiveWithUnknownLayerClass
} from './helpers/sketch-archive.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('preserves an unknown Sketch class and records a required unsupported fact', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-unknown-class-'));
  const sketchPath = join(outDir, 'unknown-class.sketch');
  await writeFile(sketchPath, sketchArchiveWithUnknownLayerClass());
  const design = await parseDesignFile(sketchPath);
  const unknownNode = findSourceNode(design.root, 'future-widget');
  assert.equal(unknownNode.type, 'unsupported');
  assert.equal(unknownNode.unsupportedSketchClass, 'futureSketchWidget');
  assert.equal(unknownNode.sketchClass, 'futureSketchWidget');
  assert.deepEqual(design.unsupportedSketchFacts, [{ sourceLayerIds: ['future-widget'], sourceKind: 'futureSketchWidget', category: 'layer.class', reason: 'unknown-sketch-class', productionImpact: 'required' }]);
});

function findSourceNode(node, sourceId) {
  if (node.sourceId === sourceId) {
    return node;
  }
  for (const child of node.children ?? []) {
    const match = findSourceNode(child, sourceId);
    if (match) {
      return match;
    }
  }
  return null;
}

function findLayoutNodeBySourceLayerId(node, sourceLayerId) {
  if ((node.sourceLayerIds ?? []).includes(sourceLayerId)) {
    return node;
  }
  for (const child of node.children ?? []) {
    const match = findLayoutNodeBySourceLayerId(child, sourceLayerId);
    if (match) {
      return match;
    }
  }
  return null;
}

test('accepts .sketch.json exports through the Sketch importer boundary', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-json-'));
  const sketchJsonPath = join(outDir, 'home.sketch.json');
  await copyFile(fixturePath, sketchJsonPath);

  const ast = await parseDesignFile(sketchJsonPath);

  assert.equal(ast.importer.name, 'sketch-json');
  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.deepEqual(ast.diagnostics, []);
});

test('parses binary .sketch archives into normalized Design AST', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-archive-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, minimalSketchArchive());

  const ast = await parseDesignFile(sketchPath);
  const summary = await inspectDesignFile(sketchPath);

  assert.equal(ast.importer.name, 'sketch');
  assert.equal(ast.page.id, 'page-home');
  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.equal(ast.root.children[0].type, 'text');
  assert.equal(ast.root.children[0].text.content, 'PixelRosetta');
  assert.deepEqual(ast.root.children[1].geometry, { x: 96, y: 196, width: 168, height: 48 });
  assert.deepEqual(ast.root.children[1].children[0].geometry, { x: 96, y: 196, width: 168, height: 48 });
  assert.equal(summary.layerCount, 5);
  assert.deepEqual(ast.diagnostics, []);
});

test('binds Sketch source byte identity before parsing archive JSON', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-identity-')); const sketchPath = join(outDir, 'identity.sketch'); await writeFile(sketchPath, minimalSketchArchive());
  const design = await parseDesignFile(sketchPath);
  assert.match(design.source.digest, /^sha256:[a-f0-9]{64}$/);
  assert.equal(design.source.byteLength > 0, true);
  assert.equal(design.source.file, sketchPath);
});

test('inspectDesignFile reports all Sketch pages and artboards', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-artboards-'));
  const sketchPath = join(outDir, 'multi.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleArtboards());

  const summary = await inspectDesignFile(sketchPath);
  const ast = await parseDesignFile(sketchPath);

  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.deepEqual(summary.pages.map((page) => page.name), ['Home Page', 'Settings Page']);
  assert.deepEqual(summary.pages[0].artboards.map((artboard) => artboard.name), ['Home', 'Login']);
  assert.deepEqual(summary.pages[1].artboards.map((artboard) => artboard.name), ['Settings']);
  assert.deepEqual(summary.pages[0].artboards[0], {
    id: 'artboard-home',
    name: 'Home',
    role: 'page',
    x: 0,
    y: 0,
    width: 375,
    height: 812
  });
});

test('parseDesignFile retains every explicitly selected Sketch artboard across pages', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-multi-selection-'));
  const sketchPath = join(outDir, 'multi.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleArtboards());

  const ast = await parseDesignFile(sketchPath, {
    artboardIds: ['artboard-home', 'artboard-login', 'artboard-settings']
  });

  assert.deepEqual(ast.selectedRoots.map(({ sourceId }) => sourceId), [
    'artboard-home',
    'artboard-login',
    'artboard-settings'
  ]);
  assert.deepEqual(ast.selectedPageIds, ['page-home', 'page-settings']);
  assert.equal(ast.root, ast.selectedRoots[0]);
});

test('inspectDesignFile classifies Sketch page artboards and resource artboards', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-artboard-role-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const summary = await inspectDesignFile(sketchPath);
  const artboards = summary.pages[0].artboards;

  assert.equal(artboards.find((artboard) => artboard.name === '切图').role, 'resource');
  assert.equal(artboards.find((artboard) => artboard.name === '登录备份切图').role, 'page');
  assert.equal(artboards.find((artboard) => artboard.name === '首页备份').role, 'page');
});

test('parseDesignFile skips a leading Sketch slice sheet when selecting a default artboard', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-slice-default-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const ast = await parseDesignFile(sketchPath);

  assert.equal(ast.root.sourceId, 'artboard-login-backup');
  assert.equal(ast.root.name, '登录备份切图');
  assert.deepEqual(ast.canvas, { width: 375, height: 812 });
  assert.equal(ast.page.artboardId, 'artboard-login-backup');
});

test('parseDesignFile selects a Sketch artboard by name', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-artboard-name-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const ast = await parseDesignFile(sketchPath, { artboardName: '首页备份' });

  assert.equal(ast.root.sourceId, 'artboard-home-backup');
  assert.equal(ast.root.name, '首页备份');
  assert.deepEqual(ast.canvas, { width: 375, height: 1308 });
  assert.equal(ast.page.artboardName, '首页备份');
});

test('exportPageSpec includes auto-associated Sketch resource artboard assets', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-resource-assets-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const spec = await exportPageSpec(sketchPath, { artboardName: '首页备份', assetOutDir: outDir });

  assert.equal(spec.layoutTree.sourceLayerIds[0], 'artboard-home-backup');
  assert.deepEqual(spec.metadata.resources.artboards.map((artboard) => artboard.id), ['artboard-slice-sheet']);
  assert.ok(spec.assets.some((asset) => asset.path === 'assets/slice-logo.png'));
  assert.deepEqual(await readFile(join(outDir, 'assets/slice-logo.png')), SKETCH_BITMAP_PNG);
});

test('exportPageSpec binds matching page layers to resource artboard bitmap assets', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-resource-binding-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithPageAndCutResource());

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: outDir,
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' }
  });
  const logo = spec.layoutTree.children.find((child) => child.sourceLayerIds.includes('page-logo'));

  assert.deepEqual(spec.metadata.resources.artboards.map((artboard) => artboard.id), ['resource-cut-board']);
  assert.equal(spec.resourceBindings[0].pageLayerId, 'page-logo');
  assert.equal(spec.resourceBindings[0].resourceLayerId, 'resource-logo');
  assert.equal(spec.resourceBindings[0].resourceArtboardId, 'resource-cut-board');
  assert.equal(spec.resourceBindings[0].decision, 'use-asset');
  assert.equal(spec.resourceBindings[0].provider, 'linear');
  assert.equal(spec.resourceBindings[0].assetId, 'asset-resource-logo');
  assert.equal(logo.asset.replacement, true);
  assert.equal(logo.asset.id, 'asset-resource-logo');
  assert.deepEqual(logo.asset.sourceLayerIds, ['page-logo', 'resource-logo']);
  assert.deepEqual(await readFile(join(outDir, 'assets/logo-cut.png')), SKETCH_BITMAP_PNG);
});

test('exportPageSpec limits resource candidates with explicit resource artboard selection', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-explicit-resource-binding-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithPageAndCutResource());

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    resourceArtboardNames: ['切图']
  });

  assert.deepEqual(spec.metadata.resources.artboards.map((artboard) => artboard.name), ['切图']);
  assert.equal(spec.resourceBindings[0].resourceArtboardId, 'resource-cut-board');
});

test('exportPageSpec reports vector-only resource matches as unavailable', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-resource-binding-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithVectorOnlyResource());

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: outDir,
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' }
  });
  const logo = spec.layoutTree.children.find((child) => child.sourceLayerIds.includes('page-logo'));

  assert.equal(spec.resourceBindings.length, 1);
  assert.equal(spec.resourceBindings[0].pageLayerId, 'page-logo');
  assert.equal(spec.resourceBindings[0].resourceLayerId, 'resource-logo-vector-only');
  assert.equal(spec.resourceBindings[0].resourceArtboardId, 'resource-vector-board');
  assert.equal(spec.resourceBindings[0].decision, 'unavailable');
  assert.equal(spec.resourceBindings[0].provider, 'linear');
  assert.equal(spec.resourceBindings[0].reason, 'resvg-unavailable-vector-only-slice');
  assert.deepEqual(spec.resourceBindings[0].rasterFallback, {
    decision: 'unavailable',
    provider: 'none',
    reason: 'resvg-unavailable-vector-only-slice'
  });
  assert.equal(logo.asset, undefined);
});

test('exportPageSpec can replace vector-only resource matches with generated raster assets', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-raster-resource-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithVectorOnlyResource());
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const logo = spec.layoutTree.children.find((child) => child.sourceLayerIds.includes('page-logo'));

  assert.equal(calls.length, 1);
  assert.equal(calls[0].resourceLayerId, 'resource-logo-vector-only');
  assert.equal(calls[0].resourceLayer.name, 'LOGO');
  assert.equal(spec.resourceBindings[0].decision, 'use-asset');
  assert.equal(spec.resourceBindings[0].generated, true);
  assert.equal(spec.resourceBindings[0].reason, 'generated-raster-fallback-from-vector-resource');
  assert.deepEqual(spec.resourceBindings[0].rasterFallback, {
    decision: 'generate-raster-fallback',
    provider: 'test-rasterizer',
    reason: 'vector-raster-provider-generated-asset',
    generated: true
  });
  assert.equal(logo.asset.replacement, true);
  assert.equal(logo.asset.generated, true);
  assert.deepEqual(logo.asset.sourceLayerIds, ['page-logo', 'resource-logo-vector-only']);
  assert.deepEqual(await readFile(join(outDir, logo.asset.path)), SKETCH_BITMAP_PNG);
});

test('exportPageSpec rasterizes same-size offset wrapper vector resources from inner icon roots', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-raster-offset-wrapper-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithVectorOnlyResource({
    resourceLogoName: 'vuesax/linear/save-2',
    pageLogoName: 'vuesax/linear/save-2',
    resourceNestedOffsetFrame: { x: -475, y: -372, width: 64, height: 64 }
  }));
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const logo = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-logo');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].resourceLayerId, 'resource-logo-vector-only');
  assert.equal(calls[0].resourceLayer.children[0].sourceId, 'resource-logo-offset-inner');
  assert.equal(spec.resourceBindings[0].decision, 'use-asset');
  assert.equal(spec.resourceBindings[0].reason, 'generated-raster-fallback-from-vector-resource');
  assert.equal(logo.asset.generated, true);
  assert.deepEqual(await readFile(join(outDir, logo.asset.path)), SKETCH_BITMAP_PNG);
});

test('exportPageSpec rasterizes direct vector resource matches as generated image assets', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-direct-vector-resource-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithDirectVectorResource());
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Direct Vector',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const binding = spec.resourceBindings[0];
  const vectorNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-direct-vector');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].resourceLayerId, 'resource-direct-vector');
  assert.equal(binding.decision, 'use-asset');
  assert.equal(binding.generated, true);
  assert.equal(binding.reason, 'generated-raster-fallback-from-vector-resource');
  assert.equal(vectorNode.asset.replacement, true);
  assert.equal(vectorNode.asset.generated, true);
  assert.deepEqual(await readFile(join(outDir, vectorNode.asset.path)), SKETCH_BITMAP_PNG);
});

test('exportPageSpec keeps text composite resource matches as structured DOM instead of unavailable', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-text-composite-resource-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithTextCompositeVectorResource());
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Text Composite',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-feature-item');
  const featureNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-feature-item');

  const iconNode = findLayoutNodeBySourceLayerId(featureNode, 'page-feature-icon');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].resourceLayerId, 'resource-feature-icon');
  assert.ok(binding);
  assert.equal(binding.decision, 'render-structured');
  assert.equal(binding.reason, 'text-composite-resource-rendered-as-structured-dom');
  assert.equal(binding.rasterFallback, undefined);
  assert.equal(featureNode.asset, undefined);
  assert.equal(iconNode.asset.generated, true);
  assert.deepEqual(await readFile(join(outDir, iconNode.asset.path)), SKETCH_BITMAP_PNG);
  assert.ok(findLayoutNodeBySourceLayerId(featureNode, 'page-feature-label'));
});

test('exportPageSpec ignores empty resource matches instead of reporting missing slices', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-empty-resource-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithEmptyResourceMatch());

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Empty Resource',
    assetOutDir: outDir,
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' }
  });
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-empty-layer');

  assert.ok(binding);
  assert.equal(binding.decision, 'ignore-empty');
  assert.equal(binding.reason, 'empty-resource-layer-has-no-renderable-content');
  assert.equal(binding.rasterFallback, undefined);
});

test('exportPageSpec keeps large renderable composite resource matches as structured DOM', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-large-composite-resource-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Large Composite',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const cardNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-product-card');

  const iconNode = findLayoutNodeBySourceLayerId(cardNode, 'page-product-card-icon');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].resourceLayerId, 'resource-product-card-icon');
  assert.ok(binding);
  assert.equal(binding.decision, 'render-structured');
  assert.equal(binding.reason, 'composite-resource-rendered-as-structured-dom');
  assert.equal(binding.rasterFallback, undefined);
  assert.equal(cardNode.asset, undefined);
  assert.ok(findLayoutNodeBySourceLayerId(cardNode, 'page-product-card-background'));
  assert.equal(iconNode.asset.generated, true);
  assert.deepEqual(await readFile(join(outDir, iconNode.asset.path)), SKETCH_BITMAP_PNG);
});

test('exportPageSpec prefers design export provider for large composite resource matches', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-native-resource-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithLargeCompositeVectorResource());
  const nativeBytes = Buffer.from([...SKETCH_BITMAP_PNG, 1]);
  const nativeCalls = [];
  const vectorCalls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Large Composite',
    assetOutDir: outDir,
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return {
          bytes: nativeBytes,
          contentType: 'image/png'
        };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        vectorCalls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const binding = spec.resourceBindings.find((candidate) => candidate.pageLayerId === 'page-product-card');
  const cardNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-product-card');

  assert.deepEqual(nativeCalls.map((call) => call.resourceLayerId), ['resource-product-card']);
  assert.deepEqual(nativeCalls.map((call) => call.pageLayerId), ['page-product-card']);
  assert.deepEqual(nativeCalls.map((call) => call.layerId), ['resource-product-card']);
  assert.deepEqual(vectorCalls, []);
  assert.ok(binding);
  assert.equal(binding.decision, 'use-asset');
  assert.equal(binding.reason, 'native-design-export-from-resource');
  assert.equal(binding.nativeExport, true);
  assert.equal(binding.designExportProvider, 'sketch-native-export');
  assert.equal(cardNode.asset.path, 'assets/native/resource-product-card.png');
  assert.equal(cardNode.asset.nativeExport, true);
  assert.deepEqual(await readFile(join(outDir, cardNode.asset.path)), nativeBytes);
});

test('exportPageSpec does not replace large page containers with small generated vector assets', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-raster-large-page-node-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithVectorOnlyResource({
    pageLogoFrame: { x: 0, y: 0, width: 375, height: 812 }
  }));
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const logo = spec.layoutTree.children.find((child) => child.sourceLayerIds.includes('page-logo'));
  const logoVector = findLayoutNodeBySourceLayerId(logo, 'page-logo-vector');

  assert.equal(calls.length, 0);
  assert.deepEqual(spec.resourceBindings, []);
  assert.equal(logo.asset, undefined);
  assert.equal(logoVector.asset, undefined);
});

test('exportPageSpec does not reuse cached generated vector assets for large page containers', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-raster-cache-scope-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithVectorOnlyResource({
    extraPageLogoFrame: { x: 0, y: 200, width: 375, height: 412 }
  }));
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });

  const smallLogo = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-logo');
  const largeLogo = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-logo-large');
  const largeLogoVector = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-logo-large-vector');
  const largeBinding = spec.resourceBindings.find((binding) => binding.pageLayerId === 'page-logo-large');

  assert.equal(calls.length, 1);
  assert.deepEqual(calls.map((call) => call.resourceLayerId), [
    'resource-logo-vector-only'
  ]);
  assert.equal(smallLogo.asset.generated, true);
  assert.equal(largeBinding, undefined);
  assert.equal(largeLogo.asset, undefined);
  assert.equal(largeLogoVector.asset, undefined);
});

test('exportPageSpec rasterizes generic page vector primitives without generic resource matching', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-raster-generic-primitive-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithVectorOnlyResource({
    pageLogoName: '矩形',
    resourceLogoName: '矩形'
  }));
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: outDir,
    vectorRasterizer: {
      available: true,
      packageName: 'test-rasterizer',
      async rasterize(input) {
        calls.push(input);
        return {
          bytes: SKETCH_BITMAP_PNG,
          contentType: 'image/png'
        };
      }
    }
  });
  const primitive = findLayoutNodeBySourceLayerId(spec.layoutTree, 'page-logo');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].resourceLayerId, 'page-logo');
  assert.deepEqual(spec.resourceBindings, []);
  assert.equal(primitive.asset.generated, true);
  assert.equal(primitive.asset.replacement, true);
  assert.equal(primitive.asset.path, 'assets/generated/page-logo.png');
  assert.deepEqual(await readFile(join(outDir, primitive.asset.path)), SKETCH_BITMAP_PNG);
});

test('exportPageSpecBatch exports all Sketch page artboards without rendering resource sheets as pages', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-batch-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithSliceSheetFirst());

  const batch = await exportPageSpecBatch(sketchPath, { artboardSelection: 'all-pages', assetOutDir: outDir });

  assert.deepEqual(batch.items.map((item) => item.artboardName), ['登录备份切图', '首页备份']);
  assert.deepEqual(batch.items.map((item) => item.spec.layoutTree.sourceLayerIds[0]), [
    'artboard-login-backup',
    'artboard-home-backup'
  ]);
  assert.ok(batch.items.every((item) => item.spec.assets.some((asset) => asset.path === 'assets/slice-logo.png')));
});

test('exportPageSpecBatch exports each explicitly selected Sketch artboard instead of reusing the first match', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-explicit-batch-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithFivePageArtboards());

  const batch = await exportPageSpecBatch(sketchPath, {
    artboardIds: ['artboard-home', 'artboard-profile'],
    assetOutDir: outDir
  });

  assert.deepEqual(batch.items.map((item) => item.artboardId), ['artboard-home', 'artboard-profile']);
  assert.deepEqual(batch.items.map((item) => item.spec.metadata.page.artboardId), ['artboard-home', 'artboard-profile']);
  assert.deepEqual(batch.items.map((item) => item.spec.layoutTree.sourceLayerIds[0]), ['artboard-home', 'artboard-profile']);
});

test('exportPageSpec gives an explicit singular artboard selector precedence over plural selectors', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-singular-precedence-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithFivePageArtboards());

  const spec = await exportPageSpec(sketchPath, {
    artboardId: 'artboard-profile',
    artboardIds: ['artboard-home', 'artboard-profile'],
    assetOutDir: outDir
  });

  assert.equal(spec.metadata.page.artboardId, 'artboard-profile');
  assert.equal(spec.layoutTree.sourceLayerIds[0], 'artboard-profile');
});

test('parses bitmap assets from binary .sketch archives with public preview paths', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-bitmap-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBitmap());

  const ast = await parseDesignFile(sketchPath);

  assert.equal(ast.assets.length, 1);
  assert.equal(ast.assets[0].path, 'assets/logo.png');
  assert.equal(ast.assets[0].sourceLayerIds[0], 'logo-image');
});

test('preserves Sketch clipping mask metadata from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-mask-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMaskedBitmap());

  const ast = await parseDesignFile(sketchPath);
  const group = ast.root.children.find((child) => child.sourceId === 'masked-avatar');
  const mask = group.children.find((child) => child.sourceId === 'masked-avatar-mask');
  const photo = group.children.find((child) => child.sourceId === 'masked-avatar-photo');

  assert.equal(mask.type, 'shape');
  assert.equal(mask.shape, 'ellipse');
  assert.equal(mask.mask, true);
  assert.deepEqual(mask.geometry, { x: 1280, y: 320, width: 72, height: 72 });
  assert.deepEqual(photo.geometry, { x: 1268, y: 320, width: 96, height: 72 });
  assert.equal(ast.assets.find((asset) => asset.id === 'asset-masked-avatar-photo').path, 'assets/avatar-mask.png');
});

test('expands local Sketch symbol instances with string overrides', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-symbol-instance-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithSymbolInstance());

  const ast = await parseDesignFile(sketchPath);
  const instance = ast.root.children.find((child) => child.sourceId === 'feature-chip-instance');
  const bg = instance.children.find((child) => child.sourceId === 'feature-chip-instance:feature-chip-bg');
  const label = instance.children.find((child) => child.sourceId === 'feature-chip-instance:feature-chip-label');

  assert.equal(instance.type, 'group');
  assert.equal(instance.roleHint, 'symbol');
  assert.deepEqual(instance.geometry, { x: 1280, y: 520, width: 160, height: 44 });
  assert.equal(bg.type, 'shape');
  assert.equal(bg.styles.fills[0], '#10b981');
  assert.equal(bg.styles.radius, 22);
  assert.deepEqual(bg.geometry, { x: 1280, y: 520, width: 160, height: 44 });
  assert.equal(label.type, 'text');
  assert.equal(label.text.content, 'Synced');
  assert.deepEqual(label.geometry, { x: 1296, y: 532, width: 128, height: 20 });
});

test('scales expanded Sketch symbol instance child geometry', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-symbol-scale-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithScaledSymbolInstance());

  const ast = await parseDesignFile(sketchPath);
  const instance = ast.root.children.find((child) => child.sourceId === 'feature-chip-scaled-instance');
  const bg = instance.children.find((child) => child.sourceId === 'feature-chip-scaled-instance:feature-chip-bg');
  const label = instance.children.find((child) => child.sourceId === 'feature-chip-scaled-instance:feature-chip-label');

  assert.deepEqual(instance.geometry, { x: 1280, y: 584, width: 320, height: 88 });
  assert.deepEqual(bg.geometry, { x: 1280, y: 584, width: 320, height: 88 });
  assert.equal(bg.styles.radius, 44);
  assert.equal(label.text.content, 'Scaled');
  assert.deepEqual(label.geometry, { x: 1312, y: 608, width: 256, height: 40 });
});

test('preserves artboard background color from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-artboard-background-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithArtboardBackground());

  const ast = await parseDesignFile(sketchPath);

  assert.equal(ast.root.type, 'frame');
  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.equal(ast.root.styles.fills[0], '#f8fafc');
});

test('preserves oval shape groups from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-oval-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOval());

  const ast = await parseDesignFile(sketchPath);
  const oval = ast.root.children.find((child) => child.sourceId === 'avatar-oval');

  assert.equal(oval.type, 'shape');
  assert.equal(oval.shape, 'ellipse');
  assert.deepEqual(oval.geometry, { x: 320, y: 32, width: 72, height: 72 });
});

test('imports direct Sketch primitive and slice layers without converting them to generic groups', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-direct-primitives-'));
  const sketchPath = join(outDir, 'direct-primitives.sketch');
  await writeFile(sketchPath, sketchArchiveWithDirectPrimitiveLayers());

  const ast = await parseDesignFile(sketchPath);

  assert.equal(findSourceNode(ast.root, 'plain-rect').type, 'shape');
  assert.equal(findSourceNode(ast.root, 'plain-rect').shape, 'rect');
  assert.equal(findSourceNode(ast.root, 'plain-rect').sketchClass, 'rectangle');
  assert.equal(findSourceNode(ast.root, 'direct-oval').type, 'shape');
  assert.equal(findSourceNode(ast.root, 'direct-oval').shape, 'ellipse');
  assert.equal(findSourceNode(ast.root, 'direct-path').type, 'shape');
  assert.equal(findSourceNode(ast.root, 'direct-path').path.type, 'path');
  assert.equal(findSourceNode(ast.root, 'direct-path').sketchClass, 'shapePath');
  assert.equal(findSourceNode(ast.root, 'logo-slice').type, 'slice');
  assert.equal(findSourceNode(ast.root, 'logo-slice').sketchClass, 'slice');
  assert.deepEqual(findSourceNode(ast.root, 'logo-slice').slice.exportFormats, [
    { format: 'png', scale: 2, suffix: '@2x' }
  ]);
});

test('preserves layer rotation from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-rotation-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRotatedShape());

  const ast = await parseDesignFile(sketchPath);
  const badge = ast.root.children.find((child) => child.sourceId === 'rotated-badge');

  assert.equal(badge.rotation, 15);
  assert.deepEqual(badge.geometry, { x: 480, y: 48, width: 120, height: 36 });
});

test('preserves paragraph text alignment from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-text-align-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithCenteredText());

  const ast = await parseDesignFile(sketchPath);
  const caption = ast.root.children.find((child) => child.sourceId === 'centered-caption');

  assert.equal(caption.text.content, 'Centered');
  assert.equal(caption.text.textAlign, 'center');
  assert.deepEqual(caption.geometry, { x: 720, y: 96, width: 240, height: 40 });
});

test('preserves simple linear gradient fills from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-gradient-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithGradientFill());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'gradient-card');

  assert.equal(card.styles.fills[0], 'linear-gradient(180deg,#2563eb 0%,#7e3aed 100%)');
  assert.equal(card.styles.radius, 16);
});

test('preserves radial gradient fills from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-radial-gradient-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRadialGradient());

  const ast = await parseDesignFile(sketchPath);
  const glow = ast.root.children.find((child) => child.sourceId === 'radial-gradient-glow');

  assert.equal(glow.type, 'shape');
  assert.equal(glow.shape, 'ellipse');
  assert.equal(glow.styles.fills[0], 'radial-gradient(circle at 50% 50%,#2563ebd9 0%,#2563eb00 100%)');
});

test('preserves multiple enabled fills from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-multiple-fills-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleFills());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'multi-fill-card');

  assert.equal(card.type, 'shape');
  assert.deepEqual(card.styles.fills, [
    'linear-gradient(180deg,#ffffff73 0%,#ffffff00 100%)',
    '#2563eb'
  ]);
  assert.equal(card.styles.radius, 16);
});

test('preserves multiple enabled borders from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-multiple-borders-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleBorders());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'multi-border-card');

  assert.equal(card.type, 'shape');
  assert.deepEqual(card.styles.borders, [
    { color: '#111827', width: 1 },
    { color: '#ffffffb3', width: 3 }
  ]);
  assert.equal(card.styles.radius, 18);
});

test('preserves dashed border metadata from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-dashed-border-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithDashedBorder());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'dashed-outline-card');

  assert.equal(card.type, 'shape');
  assert.deepEqual(card.styles.borders, [
    {
      color: '#2563eb',
      width: 2,
      position: 'inside',
      style: 'dashed',
      dashPattern: [6, 3],
      lineCap: 'round',
      lineJoin: 'bevel'
    }
  ]);
  assert.equal(card.styles.radius, 10);
});

test('preserves shape image fills from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-image-fill-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithImageFill());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'image-fill-card');

  assert.equal(card.type, 'shape');
  assert.equal(card.styles.fills[0], 'url(assets/card-texture.png)');
  assert.equal(card.styles.radius, 20);
  assert.equal(ast.assets[0].id, 'asset-image-fill-card-fill-0');
  assert.equal(ast.assets[0].path, 'assets/card-texture.png');
  assert.equal(ast.assets[0].sourceLayerIds[0], 'image-fill-card');
});

test('preserves simple vector path points from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-path-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPolygonShape());

  const ast = await parseDesignFile(sketchPath);
  const badge = ast.root.children.find((child) => child.sourceId === 'polygon-badge');

  assert.equal(badge.type, 'shape');
  assert.equal(badge.shape, 'polygon');
  assert.deepEqual(badge.path, {
    type: 'polygon',
    closed: true,
    points: [
      { x: 0.5, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 }
    ]
  });
});

test('preserves open vector path commands from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-open-path-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOpenLinePath());

  const ast = await parseDesignFile(sketchPath);
  const line = ast.root.children.find((child) => child.sourceId === 'open-line-path');

  assert.equal(line.type, 'shape');
  assert.equal(line.shape, 'path');
  assert.deepEqual(line.path, {
    type: 'path',
    closed: false,
    commands: [
      { type: 'M', x: 0, y: 0.5 },
      { type: 'L', x: 1, y: 0.5 }
    ]
  });
  assert.deepEqual(line.styles.borders, [
    { color: '#f59e0b', width: 4, lineCap: 'round' }
  ]);
});

test('preserves curved vector path commands from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-curved-path-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithCurvedPathShape());

  const ast = await parseDesignFile(sketchPath);
  const leaf = ast.root.children.find((child) => child.sourceId === 'curve-leaf');

  assert.equal(leaf.type, 'shape');
  assert.equal(leaf.shape, 'path');
  assert.deepEqual(leaf.path, {
    type: 'path',
    closed: true,
    commands: [
      { type: 'M', x: 0.5, y: 0 },
      { type: 'C', x1: 0.724, y1: 0, x2: 1, y2: 0.276, x: 1, y: 0.5 },
      { type: 'C', x1: 1, y1: 0.724, x2: 0.724, y2: 1, x: 0.5, y: 1 },
      { type: 'C', x1: 0.276, y1: 1, x2: 0, y2: 0.724, x: 0, y: 0.5 },
      { type: 'C', x1: 0, y1: 0.276, x2: 0.276, y2: 0, x: 0.5, y: 0 },
      { type: 'Z' }
    ]
  });
});

test('preserves counter-clockwise curved vector path commands from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-counter-clockwise-path-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithCounterClockwiseCurvedPathShape());

  const ast = await parseDesignFile(sketchPath);
  const frame = ast.root.children.find((child) => child.sourceId === 'counter-clockwise-calculator-frame');

  assert.equal(frame.type, 'shape');
  assert.equal(frame.shape, 'path');
  assert.deepEqual(frame.path, {
    type: 'path',
    closed: true,
    commands: [
      { type: 'M', x: 0.611111111111111, y: 1 },
      { type: 'C', x1: 0.888888888888889, y1: 1, x2: 1, y2: 0.9, x: 1, y: 0.65 },
      { type: 'L', x: 1, y: 0.35 },
      { type: 'C', x1: 1, y1: 0.1, x2: 0.888888888888889, y2: 0, x: 0.611111111111111, y: 0 },
      { type: 'L', x: 0.388888888888889, y: 0 },
      { type: 'C', x1: 0.111111111111111, y1: 0, x2: 0, y2: 0.1, x: 0, y: 0.35 },
      { type: 'L', x: 0, y: 0.65 },
      { type: 'C', x1: 0, y1: 0.9, x2: 0.111111111111111, y2: 1, x: 0.388888888888889, y: 1 },
      { type: 'L', x: 0.611111111111111, y: 1 },
      { type: 'Z' }
    ]
  });
});

test('preserves text kerning as letter spacing from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-letter-spacing-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithLetterSpacing());

  const ast = await parseDesignFile(sketchPath);
  const label = ast.root.children.find((child) => child.sourceId === 'tracking-label');

  assert.equal(label.text.content, 'TRACKING');
  assert.equal(label.text.letterSpacing, 1.5);
  assert.deepEqual(label.geometry, { x: 720, y: 160, width: 260, height: 32 });
});

test('preserves text decoration from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-text-decoration-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTextDecoration());

  const ast = await parseDesignFile(sketchPath);
  const link = ast.root.children.find((child) => child.sourceId === 'decorated-link');

  assert.equal(link.type, 'text');
  assert.equal(link.text.content, 'Terms');
  assert.deepEqual(link.text.textDecorations, ['underline', 'line-through']);
  assert.equal(link.styles.fills[0], '#2563eb');
});

test('preserves italic font style from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-italic-text-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithItalicText());

  const ast = await parseDesignFile(sketchPath);
  const note = ast.root.children.find((child) => child.sourceId === 'italic-note');

  assert.equal(note.type, 'text');
  assert.equal(note.text.content, 'Fine print');
  assert.equal(note.text.fontFamily, 'Inter');
  assert.equal(note.text.postScriptName, 'Inter-Italic');
  assert.equal(note.text.fontStyle, 'italic');
  assert.equal(note.text.fontWeight, 400);
});

test('preserves multiple attributed text runs from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-rich-text-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRichTextRuns());

  const ast = await parseDesignFile(sketchPath);
  const copy = ast.root.children.find((child) => child.sourceId === 'rich-copy');

  assert.equal(copy.type, 'text');
  assert.equal(copy.text.content, 'Save 20%');
  assert.deepEqual(copy.text.runs, [
    {
      content: 'Save ',
      fontFamily: 'Inter',
      fontSize: 20,
      fontWeight: 400,
      lineHeight: 28,
      color: '#111827',
      postScriptName: 'Inter-Regular'
    },
    {
      content: '20%',
      fontFamily: 'Inter',
      fontSize: 20,
      fontWeight: 700,
      fontStyle: 'italic',
      lineHeight: 28,
      letterSpacing: 0.5,
      textDecorations: ['underline'],
      color: '#dc2626',
      postScriptName: 'Inter-BoldItalic'
    }
  ]);
});

test('preserves text vertical alignment from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-text-vertical-align-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithVerticalCenterText());

  const ast = await parseDesignFile(sketchPath);
  const copy = ast.root.children.find((child) => child.sourceId === 'vertical-center-copy');

  assert.equal(copy.type, 'text');
  assert.equal(copy.text.content, 'Middle');
  assert.equal(copy.text.verticalAlign, 'middle');
  assert.deepEqual(copy.geometry, { x: 720, y: 360, width: 260, height: 72 });
});

test('preserves hidden group visibility from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-hidden-group-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithHiddenGroup());

  const ast = await parseDesignFile(sketchPath);
  const panel = ast.root.children.find((child) => child.sourceId === 'hidden-panel');
  const title = panel.children.find((child) => child.sourceId === 'hidden-panel-title');

  assert.equal(panel.visible, false);
  assert.equal(title.visible, true);
  assert.equal(title.text.content, 'Hidden Copy');
  assert.deepEqual(title.geometry, { x: 916, y: 256, width: 160, height: 24 });
});

test('preserves group and child opacity from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-opacity-group-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTranslucentGroup());

  const ast = await parseDesignFile(sketchPath);
  const panel = ast.root.children.find((child) => child.sourceId === 'translucent-panel');
  const background = panel.children.find((child) => child.sourceId === 'translucent-panel-bg');

  assert.equal(panel.opacity, 0.5);
  assert.equal(background.opacity, 0.8);
  assert.deepEqual(background.geometry, { x: 960, y: 384, width: 220, height: 96 });
});

test('preserves Sketch sibling order for later overlay groups', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-paint-order-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPaintOrderOverlay());

  const ast = await parseDesignFile(sketchPath);
  const primaryIndex = ast.root.children.findIndex((child) => child.sourceId === 'primary-button');
  const overlayIndex = ast.root.children.findIndex((child) => child.sourceId === 'paint-order-overlay');
  const overlay = ast.root.children[overlayIndex];

  assert.equal(primaryIndex > -1, true);
  assert.equal(overlayIndex > primaryIndex, true);
  assert.equal(overlay.children[0].sourceId, 'paint-order-overlay-bg');
});

test('preserves rectangle path fixedRadius from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-path-radius-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRectanglePathRadius());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'path-radius-card');

  assert.equal(card.type, 'shape');
  assert.equal(card.shape, 'rounded-rect');
  assert.equal(card.styles.radius, 14);
  assert.deepEqual(card.geometry, { x: 1040, y: 96, width: 180, height: 72 });
});

test('preserves enabled Gaussian blur from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-blur-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBlurredShape());

  const ast = await parseDesignFile(sketchPath);
  const glow = ast.root.children.find((child) => child.sourceId === 'blurred-glow');

  assert.equal(glow.type, 'shape');
  assert.equal(glow.shape, 'ellipse');
  assert.deepEqual(glow.styles.blur, { type: 'gaussian', radius: 6 });
  assert.equal(glow.styles.fills[0], '#7e3aedb3');
});

test('preserves multiply blend mode from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-blend-mode-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultiplyBlend());

  const ast = await parseDesignFile(sketchPath);
  const chip = ast.root.children.find((child) => child.sourceId === 'multiply-chip');

  assert.equal(chip.type, 'shape');
  assert.equal(chip.styles.blendMode, 'multiply');
  assert.equal(chip.styles.radius, 24);
});

test('preserves enabled inner shadow from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-inner-shadow-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithInnerShadow());

  const ast = await parseDesignFile(sketchPath);
  const field = ast.root.children.find((child) => child.sourceId === 'inner-shadow-field');

  assert.equal(field.type, 'shape');
  assert.deepEqual(field.styles.innerShadows, [
    { x: 0, y: 2, blur: 8, spread: 0, color: '#00000040' }
  ]);
  assert.equal(field.styles.radius, 12);
});

test('preserves Sketch layout constraints and stack layout hints', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-layout-hints-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithLayoutHints());

  const ast = await parseDesignFile(sketchPath);
  const stack = ast.root.children.find((child) => child.sourceId === 'layout-hints-stack');
  const title = stack.children.find((child) => child.sourceId === 'layout-hints-title');
  const freeform = stack.children.find((child) => child.sourceId === 'freeform-layout-panel');

  assert.deepEqual(stack.layoutHints.constraints.fixed, {
    left: true,
    width: false,
    right: true,
    top: true,
    height: false,
    bottom: false
  });
  assert.deepEqual(stack.layoutHints.autoLayout, {
    mode: 'stack',
    axis: 'horizontal',
    spacing: 12,
    padding: { top: 8, right: 16, bottom: 8, left: 16 },
    alignment: 'center'
  });
  assert.equal(title.layoutHints.constraints.fixed.width, true);
  assert.equal(freeform.layoutHints.layoutMode, 'freeform');
  assert.equal(ast.diagnostics.some((diagnostic) => (
    diagnostic.code === 'importer.sketch.layoutUnsupported' &&
    diagnostic.sourceLayerIds.includes('freeform-layout-panel')
  )), false);
  assert.ok(ast.diagnostics.some((diagnostic) => (
    diagnostic.code === 'importer.sketch.layoutUnsupported' &&
    diagnostic.sourceLayerIds.includes('unsupported-layout-panel')
  )));
});

test('exports Sketch layout hints into Page Spec layout nodes', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-spec-layout-hints-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithLayoutHints());

  const spec = await exportPageSpec(sketchPath, { profile: 'default', assetOutDir: outDir });
  const stack = spec.layoutTree.children.find((child) => child.sourceLayerIds.includes('layout-hints-stack'));

  assert.equal(stack.layoutHints.autoLayout.axis, 'horizontal');
  assert.equal(stack.layoutHints.constraints.fixed.right, true);
  assert.ok(spec.diagnostics.some((diagnostic) => diagnostic.code === 'importer.sketch.layoutUnsupported'));
});
