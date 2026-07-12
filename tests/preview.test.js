import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { exportPageSpec } from '../src/core/pipeline.js';
import { renderFlatDebugPreview, renderHtmlPreview, writeHtmlPreview } from '../src/render/html-preview.js';
import {
  createDesignExportManifest,
  createResourceBindingsReport,
  writePreviewArtifacts
} from '../src/render/preview-artifacts.js';
import {
  SKETCH_BITMAP_PNG,
  sketchArchiveWithArtboardBackground,
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCenteredText,
  sketchArchiveWithColorFillAndStaleGradient,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithDashedBorder,
  sketchArchiveWithDirectPrimitiveLayers,
  sketchArchiveWithGradientFill,
  sketchArchiveWithHiddenGroup,
  sketchArchiveWithInnerShadow,
  sketchArchiveWithImageFill,
  sketchArchiveWithItalicText,
  sketchArchiveWithLetterSpacing,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithMultiplyBlend,
  sketchArchiveWithMultipleBorders,
  sketchArchiveWithMultipleFills,
  sketchArchiveWithOffsetArtboard,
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
  sketchArchiveWithSymbolInstance,
  sketchArchiveWithTextDecoration,
  sketchArchiveWithTranslucentGroup,
  sketchArchiveWithVectorOnlyResource,
  sketchArchiveWithVerticalCenterText
} from './helpers/sketch-archive.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

function findLayoutNodeBySourceLayerId(node, sourceLayerId) {
  if (node.sourceLayerIds?.includes(sourceLayerId)) {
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

test('renderHtmlPreview turns Page Spec layout facts into visible absolute HTML', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /<!doctype html>/);
  assert.match(html, /PixelRosetta/);
  assert.match(html, /Get started/);
  assert.match(html, /position:absolute;left:96px;top:196px;width:168px;height:48px/);
  assert.match(html, /background:#2563eb/);
  assert.match(html, /border-radius:8px/);
  assert.match(html, /box-shadow:0px 8px 20px 0px #1d4ed833/);
  assert.match(html, /font-family:Inter/);
});

test('writeHtmlPreview writes preview.html and returns its artifact path', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html' });
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-'));

  const result = await writeHtmlPreview(spec, outDir);

  assert.equal(result.previewPath, join(outDir, 'preview.html'));
  const html = await readFile(result.previewPath, 'utf8');
  assert.match(html, /PixelRosetta/);
});

test('renderHtmlPreview preserves nested layout structure in the main preview', () => {
  const spec = {
    metadata: { page: { name: 'Structured Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'card',
          sourceLayerIds: ['card'],
          type: 'group',
          name: 'Card',
          geometry: { x: 24, y: 80, width: 327, height: 120 },
          styles: { fills: ['#ffffff'], radius: 12 },
          children: [
            {
              id: 'card-title',
              sourceLayerIds: ['card-title'],
              type: 'text',
              name: 'Card Title',
              geometry: { x: 40, y: 104, width: 160, height: 24 },
              styles: { fills: ['#111827'] },
              text: { content: 'Account', fontSize: 16 },
              children: []
            }
          ]
        }
      ]
    }
  };

  const html = renderHtmlPreview(spec);

  assert.match(html, /class="pr-node pr-group" data-source="card"/);
  assert.match(html, /data-source="card"[^>]*left:24px;top:80px;width:327px;height:120px/);
  assert.match(html, /data-source="card-title"[^>]*left:16px;top:24px;width:160px;height:24px/);
  assert.match(html, /data-source="card-title"[^>]*data-text-metrics-provider="sketch-css"/);
  assert.equal(html.indexOf('data-source="card"') < html.indexOf('data-source="card-title"'), true);
});

test('renderHtmlPreview does not paint plain group fills over descendant artwork', () => {
  const html = renderHtmlPreview({
    metadata: { page: { name: 'Plain Group Fill Preview' } },
    assets: [{ id: 'asset-photo', path: 'assets/photo.png', type: 'image' }],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 240, height: 320 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'hero-wrapper',
          sourceLayerIds: ['hero-wrapper'],
          type: 'group',
          name: 'Hero Wrapper',
          geometry: { x: 0, y: 0, width: 240, height: 320 },
          styles: { fills: ['#ffffff'] },
          children: [
            {
              id: 'hero-photo',
              sourceLayerIds: ['hero-photo'],
              type: 'image',
              name: 'Hero Photo',
              geometry: { x: 0, y: 0, width: 240, height: 320 },
              asset: { id: 'asset-photo', path: 'assets/photo.png' },
              children: []
            },
            {
              id: 'hero-title',
              sourceLayerIds: ['hero-title'],
              type: 'text',
              name: 'Hero Title',
              geometry: { x: 24, y: 220, width: 160, height: 40 },
              styles: { fills: ['#ffffff'] },
              text: { content: 'Welcome', fontSize: 24, lineHeight: 28 },
              children: []
            }
          ]
        }
      ]
    }
  });

  assert.match(html, /data-source="hero-wrapper"/);
  assert.doesNotMatch(html, /data-source="hero-wrapper"[^>]*background:#ffffff/);
  assert.match(html, /data-source="hero-photo"[^>]*src="assets\/photo\.png"/);
});

test('renderHtmlPreview uses explicit Sketch stack layout hints for semantic flex children', () => {
  const spec = {
    metadata: { page: { name: 'Stack Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'toolbar',
          sourceLayerIds: ['toolbar'],
          type: 'group',
          name: 'Toolbar',
          geometry: { x: 24, y: 80, width: 327, height: 44 },
          layoutHints: {
            autoLayout: {
              mode: 'stack',
              axis: 'horizontal',
              spacing: 12,
              padding: { top: 8, right: 10, bottom: 8, left: 10 }
            }
          },
          children: [
            {
              id: 'toolbar-icon',
              sourceLayerIds: ['toolbar-icon'],
              type: 'shape',
              name: 'Icon',
              shape: 'ellipse',
              geometry: { x: 34, y: 88, width: 28, height: 28 },
              styles: { fills: ['#2563eb'] },
              children: []
            },
            {
              id: 'toolbar-label',
              sourceLayerIds: ['toolbar-label'],
              type: 'text',
              name: 'Label',
              geometry: { x: 74, y: 90, width: 120, height: 24 },
              styles: { fills: ['#111827'] },
              text: { content: 'Account', fontSize: 16 },
              children: []
            }
          ]
        }
      ]
    }
  };

  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="toolbar"[^>]*data-layout-strategy="flex-row"/);
  assert.match(html, /data-source="toolbar"[^>]*display:flex;flex-direction:row;gap:12px;padding:8px 10px 8px 10px/);
  assert.match(html, /data-source="toolbar-icon"[^>]*position:relative;left:auto;top:auto;width:28px;height:28px;flex:0 0 auto/);
  assert.match(html, /data-source="toolbar-label"[^>]*position:relative;left:auto;top:auto;width:120px;height:24px;flex:0 0 auto/);
});

test('renderHtmlPreview centers geometry-inferred icon label columns on the cross axis', () => {
  const spec = {
    metadata: { page: { name: 'Icon Label Centering Preview' } },
    assets: [{ id: 'asset-service-icon', path: 'assets/service-icon.png', type: 'image' }],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 160, height: 160 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'menu-item',
          sourceLayerIds: ['menu-item'],
          type: 'group',
          name: 'Menu Item',
          geometry: { x: 56, y: 40, width: 48, height: 64 },
          children: [
            {
              id: 'menu-icon',
              sourceLayerIds: ['menu-icon'],
              type: 'group',
              name: 'Icon',
              geometry: { x: 60, y: 40, width: 40, height: 40 },
              asset: { id: 'asset-service-icon', path: 'assets/service-icon.png', replacement: true },
              children: []
            },
            {
              id: 'menu-label',
              sourceLayerIds: ['menu-label'],
              type: 'text',
              name: 'Label',
              geometry: { x: 56, y: 88, width: 48, height: 16 },
              styles: { fills: ['#667085'] },
              text: { content: '待办事项', fontSize: 12, lineHeight: 16, textAlign: 'center' },
              children: []
            }
          ]
        }
      ]
    }
  };

  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="menu-item"[^>]*data-layout-strategy="flex-column"[^>]*data-layout-source="geometry.vertical-stack"/);
  assert.match(html, /data-source="menu-item"[^>]*display:flex;flex-direction:column;gap:8px/);
  assert.match(html, /data-source="menu-item"[^>]*align-items:center/);
  assert.match(html, /data-source="menu-icon"[^>]*position:relative;left:auto;top:auto;width:40px;height:40px;flex:0 0 auto/);
});

test('renderHtmlPreview collapses duplicate replacement icon siblings with identical geometry', () => {
  const spec = {
    metadata: { page: { name: 'Duplicate Icon Preview' } },
    assets: [
      { id: 'asset-bold-home', path: 'assets/bold-home.png', type: 'image' },
      { id: 'asset-linear-home', path: 'assets/linear-home.png', type: 'image' }
    ],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 120, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'tab-icon',
          sourceLayerIds: ['tab-icon'],
          type: 'group',
          name: 'Tab Icon',
          geometry: { x: 48, y: 48, width: 24, height: 24 },
          children: [
            {
              id: 'bold-home',
              sourceLayerIds: ['bold-home'],
              type: 'group',
              name: 'vuesax/bold/home-2',
              geometry: { x: 48, y: 48, width: 24, height: 24 },
              asset: { id: 'asset-bold-home', path: 'assets/bold-home.png', replacement: true },
              children: []
            },
            {
              id: 'linear-home',
              sourceLayerIds: ['linear-home'],
              type: 'group',
              name: 'vuesax/linear/home-2',
              geometry: { x: 48, y: 48, width: 24, height: 24 },
              asset: { id: 'asset-linear-home', path: 'assets/linear-home.png', replacement: true },
              children: []
            }
          ]
        }
      ]
    }
  };

  const html = renderHtmlPreview(spec);

  assert.equal((html.match(/class="pr-node pr-image pr-replacement"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /data-source="bold-home"/);
  assert.match(html, /data-source="linear-home"/);
});

test('renderHtmlPreview vertically centers single-line text within taller text boxes', () => {
  const html = renderHtmlPreview({
    metadata: { page: { name: 'Text Center Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 240, height: 120 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'button-label',
          sourceLayerIds: ['button-label'],
          type: 'text',
          name: 'Button Label',
          geometry: { x: 24, y: 32, width: 192, height: 44 },
          styles: { fills: ['#ffffff'] },
          text: { content: '登录', fontSize: 16, lineHeight: 20, textAlign: 'center' },
          children: []
        }
      ]
    }
  });

  assert.match(html, /data-source="button-label"[^>]*display:flex;align-items:center;justify-content:center/);
});

test('renderHtmlPreview uses safe freeform horizontal geometry for semantic flex rows', () => {
  const spec = {
    metadata: { page: { name: 'Freeform Row Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'action-row',
          sourceLayerIds: ['action-row'],
          type: 'group',
          name: 'Action Row',
          geometry: { x: 24, y: 120, width: 240, height: 40 },
          children: [
            {
              id: 'action-icon',
              sourceLayerIds: ['action-icon'],
              type: 'shape',
              name: 'Icon',
              shape: 'ellipse',
              geometry: { x: 24, y: 124, width: 32, height: 32 },
              styles: { fills: ['#2563eb'] },
              children: []
            },
            {
              id: 'action-label',
              sourceLayerIds: ['action-label'],
              type: 'text',
              name: 'Label',
              geometry: { x: 68, y: 126, width: 96, height: 28 },
              styles: { fills: ['#111827'] },
              text: { content: 'Details', fontSize: 16 },
              children: []
            }
          ]
        }
      ]
    }
  };

  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="action-row"[^>]*data-layout-strategy="flex-row"[^>]*data-layout-source="geometry.horizontal-stack"/);
  assert.match(html, /data-source="action-row"[^>]*display:flex;flex-direction:row;gap:12px;padding:4px 100px 4px 0px/);
  assert.match(html, /data-source="action-icon"[^>]*position:relative;left:auto;top:auto;width:32px;height:32px;flex:0 0 auto/);
  assert.match(html, /data-source="action-label"[^>]*position:relative;left:auto;top:auto;width:96px;height:28px;flex:0 0 auto/);
});

test('renderHtmlPreview keeps full-cover backgrounds absolute while flexing content', async () => {
  const spec = {
    metadata: { page: { name: 'Background Row Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'notice-row',
          sourceLayerIds: ['notice-row'],
          type: 'group',
          name: 'Notice Row',
          geometry: { x: 20, y: 120, width: 220, height: 48 },
          children: [
            {
              id: 'notice-bg',
              sourceLayerIds: ['notice-bg'],
              type: 'shape',
              name: 'Background',
              shape: 'rounded-rect',
              geometry: { x: 20, y: 120, width: 220, height: 48 },
              styles: { fills: ['#ffffff'], radius: 8 },
              children: []
            },
            {
              id: 'notice-icon',
              sourceLayerIds: ['notice-icon'],
              type: 'shape',
              name: 'Icon',
              shape: 'ellipse',
              geometry: { x: 32, y: 128, width: 32, height: 32 },
              styles: { fills: ['#2563eb'] },
              children: []
            },
            {
              id: 'notice-label',
              sourceLayerIds: ['notice-label'],
              type: 'text',
              name: 'Label',
              geometry: { x: 76, y: 130, width: 96, height: 28 },
              styles: { fills: ['#111827'] },
              text: { content: 'Notice', fontSize: 16 },
              children: []
            },
            {
              id: 'notice-action',
              sourceLayerIds: ['notice-action'],
              type: 'shape',
              name: 'Action',
              geometry: { x: 192, y: 128, width: 32, height: 32 },
              styles: { fills: ['#16a34a'] },
              children: []
            }
          ]
        }
      ]
    }
  };
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-background-row-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const html = await readFile(result.previewPath, 'utf8');
  const report = JSON.parse(await readFile(result.previewLayoutReportPath, 'utf8'));

  assert.match(html, /data-source="notice-row"[^>]*data-layout-strategy="flex-row"[^>]*data-layout-source="geometry.horizontal-stack"/);
  assert.match(html, /data-source="notice-row"[^>]*display:flex;flex-direction:row;gap:16px;padding:8px 16px 8px 12px/);
  assert.match(html, /data-source="notice-bg"[^>]*position:absolute;left:0px;top:0px;width:220px;height:48px/);
  assert.match(html, /data-source="notice-icon"[^>]*position:relative;left:auto;top:auto;width:32px;height:32px;flex:0 0 auto/);
  assert.match(html, /data-source="notice-label"[^>]*position:relative;left:auto;top:auto;width:96px;height:28px;flex:0 0 auto/);
  assert.deepEqual(report.layouts[0].ignoredChildNodeIds, ['notice-bg']);
  assert.equal(report.layouts[0].ignoredChildCount, 1);
});

test('renderHtmlPreview structures a decorative card with one content child', async () => {
  const spec = {
    metadata: { page: { name: 'Single Content Card Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'promo-card',
          sourceLayerIds: ['promo-card'],
          type: 'group',
          name: 'Promo Card',
          geometry: { x: 20, y: 120, width: 220, height: 90 },
          layoutHints: {
            constraints: {
              fixed: { left: true, width: true, right: true, top: true, height: true, bottom: true }
            }
          },
          children: [
            {
              id: 'promo-bg',
              sourceLayerIds: ['promo-bg'],
              type: 'shape',
              name: 'Background',
              shape: 'rounded-rect',
              geometry: { x: 20, y: 120, width: 220, height: 90 },
              styles: { fills: ['#ffffff'], radius: 8 },
              children: []
            },
            {
              id: 'promo-content',
              sourceLayerIds: ['promo-content'],
              type: 'group',
              name: 'Content',
              geometry: { x: 36, y: 142, width: 156, height: 45 },
              children: [
                {
                  id: 'promo-title',
                  sourceLayerIds: ['promo-title'],
                  type: 'text',
                  name: 'Title',
                  geometry: { x: 36, y: 142, width: 120, height: 24 },
                  styles: { fills: ['#111827'] },
                  text: { content: 'Promotion', fontSize: 16 },
                  children: []
                }
              ]
            }
          ]
        }
      ]
    }
  };
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-single-content-card-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const html = await readFile(result.previewPath, 'utf8');
  const report = JSON.parse(await readFile(result.previewLayoutReportPath, 'utf8'));

  assert.match(html, /data-source="promo-card"[^>]*data-layout-strategy="flex-column"[^>]*data-layout-source="geometry.single-content"/);
  assert.match(html, /data-source="promo-card"[^>]*display:flex;flex-direction:column;gap:0px;padding:22px 48px 23px 16px/);
  assert.match(html, /data-source="promo-bg"[^>]*position:absolute;left:0px;top:0px;width:220px;height:90px/);
  assert.match(html, /data-source="promo-content"[^>]*position:relative;left:auto;top:auto;width:156px;height:45px;flex:0 0 auto/);
  assert.deepEqual(report.layouts[0], {
    nodeId: 'promo-card',
    sourceLayerIds: ['promo-card'],
    name: 'Promo Card',
    strategy: 'flex-column',
    source: 'geometry.single-content',
    confidence: 0.71,
    gap: 0,
    padding: { top: 22, right: 48, bottom: 23, left: 16 },
    ignoredChildNodeIds: ['promo-bg'],
    ignoredChildCount: 1,
    childCount: 2
  });
});

test('renderHtmlPreview ignores hidden Sketch placeholders while flexing visible tab content', async () => {
  const spec = {
    metadata: { page: { name: 'Hidden Placeholder Tab Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'tab-item',
          sourceLayerIds: ['tab-item'],
          type: 'group',
          name: 'Tab Item',
          geometry: { x: 20, y: 720, width: 24, height: 44 },
          children: [
            {
              id: 'hidden-placeholder',
              sourceLayerIds: ['hidden-placeholder'],
              type: 'shape',
              visible: false,
              name: 'Hidden Placeholder',
              shape: 'rounded-rect',
              geometry: { x: 20, y: 720, width: 24, height: 24 },
              styles: { fills: ['#ffffff'] },
              children: []
            },
            {
              id: 'tab-icon',
              sourceLayerIds: ['tab-icon'],
              type: 'shape',
              name: 'Icon',
              shape: 'rounded-rect',
              geometry: { x: 20, y: 720, width: 24, height: 24 },
              styles: { fills: ['#2563eb'] },
              children: []
            },
            {
              id: 'tab-label',
              sourceLayerIds: ['tab-label'],
              type: 'text',
              name: 'Label',
              geometry: { x: 21, y: 748, width: 22, height: 16 },
              styles: { fills: ['#111827'] },
              text: { content: 'Home', fontSize: 11 },
              children: []
            }
          ]
        }
      ]
    }
  };
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-hidden-placeholder-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const html = await readFile(result.previewPath, 'utf8');
  const report = JSON.parse(await readFile(result.previewLayoutReportPath, 'utf8'));

  assert.match(html, /data-source="tab-item"[^>]*data-layout-strategy="flex-column"[^>]*data-layout-source="geometry.vertical-stack"/);
  assert.doesNotMatch(html, /data-source="hidden-placeholder"/);
  assert.match(html, /data-source="tab-icon"[^>]*position:relative;left:auto;top:auto;width:24px;height:24px;flex:0 0 auto/);
  assert.match(html, /data-source="tab-label"[^>]*position:relative;left:auto;top:auto;width:22px;height:16px;flex:0 0 auto/);
  assert.deepEqual(report.layouts[0].ignoredChildNodeIds, ['hidden-placeholder']);
  assert.equal(report.layouts[0].ignoredChildCount, 1);
});

test('renderHtmlPreview ignores empty no-paint helper leaves while flexing visible nav items', async () => {
  const tabItem = (id, x, label) => ({
    id,
    sourceLayerIds: [id],
    type: 'group',
    name: label,
    geometry: { x, y: 720, width: 24, height: 44 },
    children: [
      {
        id: `${id}-icon`,
        sourceLayerIds: [`${id}-icon`],
        type: 'shape',
        name: 'Icon',
        shape: 'rounded-rect',
        geometry: { x, y: 720, width: 24, height: 24 },
        styles: { fills: ['#2563eb'] },
        children: []
      },
      {
        id: `${id}-label`,
        sourceLayerIds: [`${id}-label`],
        type: 'text',
        name: 'Label',
        geometry: { x: x + 1, y: 748, width: 22, height: 16 },
        styles: { fills: ['#111827'] },
        text: { content: label, fontSize: 11 },
        children: []
      }
    ]
  });
  const spec = {
    metadata: { page: { name: 'Empty Helper Nav Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'bottom-nav',
          sourceLayerIds: ['bottom-nav'],
          type: 'group',
          name: 'Bottom Nav',
          geometry: { x: 0, y: 710, width: 375, height: 83 },
          children: [
            {
              id: 'empty-home-indicator-helper',
              sourceLayerIds: ['empty-home-indicator-helper'],
              type: 'group',
              name: 'Home Indicator Helper',
              geometry: { x: 0, y: 759, width: 375, height: 34 },
              styles: {},
              children: []
            },
            tabItem('tab-home', 20, 'Home'),
            tabItem('tab-work', 98, 'Work')
          ]
        }
      ]
    }
  };
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-empty-helper-nav-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const html = await readFile(result.previewPath, 'utf8');
  const report = JSON.parse(await readFile(result.previewLayoutReportPath, 'utf8'));

  assert.match(html, /data-source="bottom-nav"[^>]*data-layout-strategy="flex-row"[^>]*data-layout-source="geometry.horizontal-stack"/);
  assert.match(html, /data-source="bottom-nav"[^>]*display:flex;flex-direction:row;gap:54px;padding:10px 253px 29px 20px/);
  assert.doesNotMatch(html, /data-source="empty-home-indicator-helper"/);
  assert.match(html, /data-source="tab-home"[^>]*position:relative;left:auto;top:auto;width:24px;height:44px;flex:0 0 auto/);
  assert.match(html, /data-source="tab-work"[^>]*position:relative;left:auto;top:auto;width:24px;height:44px;flex:0 0 auto/);
  assert.deepEqual(report.layouts.find((layout) => layout.nodeId === 'bottom-nav').ignoredChildNodeIds, ['empty-home-indicator-helper']);
});

test('renderHtmlPreview uses safe freeform grid geometry for semantic grid containers', async () => {
  const spec = {
    metadata: { page: { name: 'Freeform Grid Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'feature-grid',
          sourceLayerIds: ['feature-grid'],
          type: 'group',
          name: 'Feature Grid',
          geometry: { x: 24, y: 120, width: 96, height: 80 },
          children: [
            {
              id: 'cell-1',
              sourceLayerIds: ['cell-1'],
              type: 'shape',
              geometry: { x: 24, y: 120, width: 40, height: 32 },
              styles: { fills: ['#2563eb'] },
              children: []
            },
            {
              id: 'cell-2',
              sourceLayerIds: ['cell-2'],
              type: 'shape',
              geometry: { x: 80, y: 120, width: 40, height: 32 },
              styles: { fills: ['#16a34a'] },
              children: []
            },
            {
              id: 'cell-3',
              sourceLayerIds: ['cell-3'],
              type: 'shape',
              geometry: { x: 24, y: 168, width: 40, height: 32 },
              styles: { fills: ['#9333ea'] },
              children: []
            },
            {
              id: 'cell-4',
              sourceLayerIds: ['cell-4'],
              type: 'shape',
              geometry: { x: 80, y: 168, width: 40, height: 32 },
              styles: { fills: ['#f97316'] },
              children: []
            }
          ]
        }
      ]
    }
  };
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-grid-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const html = await readFile(result.previewPath, 'utf8');
  const report = JSON.parse(await readFile(result.previewLayoutReportPath, 'utf8'));

  assert.match(html, /data-source="feature-grid"[^>]*data-layout-strategy="grid"[^>]*data-layout-source="geometry.grid"/);
  assert.match(html, /data-source="feature-grid"[^>]*display:grid;grid-template-columns:40px 16px 40px;grid-template-rows:32px 16px 32px/);
  assert.match(html, /data-source="cell-1"[^>]*position:relative;left:auto;top:auto;width:40px;height:32px;grid-column:1;grid-row:1/);
  assert.match(html, /data-source="cell-2"[^>]*position:relative;left:auto;top:auto;width:40px;height:32px;grid-column:3;grid-row:1/);
  assert.match(html, /data-source="cell-4"[^>]*position:relative;left:auto;top:auto;width:40px;height:32px;grid-column:3;grid-row:3/);
  assert.equal(report.summary.gridCount, 1);
  assert.equal(report.layouts[0].strategy, 'grid');
  assert.equal(report.layouts[0].rowCount, 2);
  assert.equal(report.layouts[0].columnCount, 2);
});

test('writeHtmlPreview can emit a debug-only flat preview beside the structured preview', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html' });
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-debug-flat-'));

  const result = await writeHtmlPreview(spec, outDir, { includeDebugFlatPreview: true });

  assert.equal(result.previewPath, join(outDir, 'preview.html'));
  assert.equal(result.debugFlatPreviewPath, join(outDir, 'debug-flat-preview.html'));

  const debugHtml = await readFile(result.debugFlatPreviewPath, 'utf8');
  assert.match(debugHtml, /data-preview-mode="debug-flat"/);
  assert.equal(debugHtml, renderFlatDebugPreview(spec));
});

test('writePreviewArtifacts exposes DOM fidelity diagnostics beside preview paths', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-fidelity-diagnostics-source-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithVectorOnlyResource());

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: sketchDir,
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' }
  });
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-fidelity-diagnostics-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const domFidelityReport = JSON.parse(await readFile(result.domFidelityReportPath, 'utf8'));

  assert.equal(result.fidelitySummary.totalDiagnostics, 1);
  assert.equal(result.fidelitySummary.unsupportedDiagnostics, 1);
  assert.deepEqual(result.fidelitySummary.unsupportedCategories, ['slice-resource']);
  assert.equal(result.fidelityDiagnostics[0].reason, 'resvg-unavailable-vector-only-slice');
  assert.deepEqual(result.fidelityDiagnostics, domFidelityReport.diagnostics);
});

test('writePreviewArtifacts writes a structured preview layout report', async () => {
  const spec = {
    metadata: { page: { name: 'Preview Layout Report' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'action-row',
          sourceLayerIds: ['action-row'],
          type: 'group',
          name: 'Action Row',
          geometry: { x: 24, y: 120, width: 240, height: 40 },
          children: [
            {
              id: 'action-icon',
              sourceLayerIds: ['action-icon'],
              type: 'shape',
              geometry: { x: 24, y: 124, width: 32, height: 32 },
              styles: { fills: ['#2563eb'] },
              children: []
            },
            {
              id: 'action-label',
              sourceLayerIds: ['action-label'],
              type: 'text',
              geometry: { x: 68, y: 126, width: 96, height: 28 },
              text: { content: 'Details', fontSize: 16 },
              styles: { fills: ['#111827'] },
              children: []
            }
          ]
        }
      ]
    }
  };
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-layout-report-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const report = JSON.parse(await readFile(result.previewLayoutReportPath, 'utf8'));

  assert.equal(result.previewLayoutReportPath, join(outDir, 'preview-layout-report.json'));
  assert.equal(report.schemaVersion, 'pixelrosetta.preview-layout-report.v1');
  assert.deepEqual(report.summary, {
    total: 1,
    flexRowCount: 1,
    flexColumnCount: 0,
    gridCount: 0,
    ignoredChildCount: 0,
    geometryInferredCount: 1,
    autoLayoutHintCount: 0
  });
  assert.deepEqual(report.layouts[0], {
    nodeId: 'action-row',
    sourceLayerIds: ['action-row'],
    name: 'Action Row',
    strategy: 'flex-row',
    source: 'geometry.horizontal-stack',
    confidence: 0.72,
    gap: 12,
    padding: { top: 4, right: 100, bottom: 4, left: 0 },
    alignItems: 'center',
    childCount: 2
  });
});

test('preview layout report only records containers rendered in structured preview', async () => {
  const spec = {
    metadata: { page: { name: 'Rendered Preview Layout Report' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'replacement-card',
          sourceLayerIds: ['replacement-card'],
          type: 'group',
          name: 'Replacement Card',
          geometry: { x: 24, y: 80, width: 240, height: 80 },
          asset: { id: 'card-asset', path: 'assets/card.png', replacement: true },
          children: [
            {
              id: 'inner-row',
              sourceLayerIds: ['inner-row'],
              type: 'group',
              name: 'Inner Row',
              geometry: { x: 32, y: 96, width: 120, height: 32 },
              children: [
                {
                  id: 'inner-icon',
                  sourceLayerIds: ['inner-icon'],
                  type: 'shape',
                  geometry: { x: 32, y: 96, width: 32, height: 32 },
                  styles: { fills: ['#2563eb'] },
                  children: []
                },
                {
                  id: 'inner-label',
                  sourceLayerIds: ['inner-label'],
                  type: 'text',
                  geometry: { x: 76, y: 98, width: 72, height: 24 },
                  text: { content: 'Hidden', fontSize: 14 },
                  styles: { fills: ['#111827'] },
                  children: []
                }
              ]
            }
          ]
        },
        {
          id: 'action-row',
          sourceLayerIds: ['action-row'],
          type: 'group',
          name: 'Action Row',
          geometry: { x: 24, y: 180, width: 160, height: 32 },
          children: [
            {
              id: 'action-icon',
              sourceLayerIds: ['action-icon'],
              type: 'shape',
              geometry: { x: 24, y: 180, width: 32, height: 32 },
              styles: { fills: ['#16a34a'] },
              children: []
            },
            {
              id: 'action-label',
              sourceLayerIds: ['action-label'],
              type: 'text',
              geometry: { x: 68, y: 184, width: 80, height: 24 },
              text: { content: 'Visible', fontSize: 14 },
              styles: { fills: ['#111827'] },
              children: []
            }
          ]
        }
      ]
    }
  };
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-rendered-preview-layout-report-'));

  const result = await writePreviewArtifacts(spec, outDir);
  const report = JSON.parse(await readFile(result.previewLayoutReportPath, 'utf8'));
  const html = await readFile(result.previewPath, 'utf8');

  assert.deepEqual(report.layouts.map((layout) => layout.nodeId), ['action-row']);
  assert.equal(report.summary.total, 1);
  assert.match(html, /data-source="action-row"[^>]*data-layout-strategy="flex-row"/);
  assert.doesNotMatch(html, /data-source="inner-row"/);
});

test('createResourceBindingsReport summarizes structured DOM resource bindings', () => {
  const report = createResourceBindingsReport({
    resourceBindings: [
      { decision: 'render-structured' },
      { decision: 'ignore-empty' },
      { decision: 'render-vector' },
      { decision: 'covered-by-ancestor-asset' },
      { decision: 'use-asset', generated: true, nativeExport: true }
    ]
  });

  assert.equal(report.summary.renderStructured, 1);
  assert.equal(report.summary.ignoredEmpty, 1);
  assert.equal(report.summary.renderVector, 1);
  assert.equal(report.summary.generatedAssets, 1);
  assert.equal(report.summary.nativeExports, 1);
  assert.equal(report.summary.coveredByAncestorAsset, 1);
});

test('createDesignExportManifest writes native resource and page asset mappings', () => {
  const manifest = createDesignExportManifest({
    assets: [
      {
        id: 'asset-native-card',
        type: 'image',
        path: 'assets/native/resource-card.png',
        nativeExport: true,
        designExportProvider: 'sketchtool',
        sourceLayerIds: ['page-card', 'resource-card'],
        displayScale: 2
      },
      {
        id: 'asset-native-icon',
        type: 'image',
        path: 'assets/native/page-icon.png',
        nativeExport: true,
        designExportProvider: 'sketchtool',
        sourceLayerIds: ['page-icon']
      },
      {
        id: 'asset-generated',
        type: 'image',
        path: 'assets/generated/vector.png',
        generated: true,
        sourceLayerIds: ['vector']
      }
    ],
    resourceBindings: [
      {
        decision: 'use-asset',
        assetId: 'asset-native-card',
        nativeExport: true,
        pageLayerId: 'page-card',
        resourceLayerId: 'resource-card'
      }
    ]
  });

  assert.equal(manifest.schemaVersion, 'pixelrosetta.design-export-manifest.v1');
  assert.equal(manifest.provider, 'sketchtool');
  assert.deepEqual(manifest.assets, [
    {
      pageLayerId: 'page-card',
      resourceLayerId: 'resource-card',
      layerId: 'resource-card',
      sourceLayerIds: ['page-card', 'resource-card'],
      path: 'assets/native/resource-card.png',
      contentType: 'image/png',
      scale: 2
    },
    {
      layerId: 'page-icon',
      sourceLayerIds: ['page-icon'],
      path: 'assets/native/page-icon.png',
      contentType: 'image/png'
    }
  ]);
});

test('renderHtmlPreview renders Sketch artboard background color on the canvas', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-artboard-background-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithArtboardBackground());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /\.pr-canvas\{[^}]*background:#f8fafc/);
});

test('renderHtmlPreview normalizes nonzero Sketch artboard origins into the preview canvas', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-offset-artboard-source-'));
  const sketchPath = join(sketchDir, 'offset.sketch');
  await writeFile(sketchPath, sketchArchiveWithOffsetArtboard());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.deepEqual(spec.layoutTree.geometry, { x: 0, y: 0, width: 375, height: 812 });
  assert.match(html, /data-source="offset-title"[^>]*left:24px;top:96px;width:180px;height:24px/);
  assert.doesNotMatch(html, /data-source="offset-title"[^>]*left:-379px;top:-1445px/);
});

test('renderHtmlPreview renders Sketch oval shape groups as ellipses', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-oval-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOval());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="avatar-oval"/);
  assert.match(html, /border-radius:50%/);
  assert.match(html, /background:#0ea5e9/);
});

test('renderHtmlPreview renders direct primitives and omits slice resource nodes', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-direct-primitives-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithDirectPrimitiveLayers());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="plain-rect"[^>]*left:24px;top:48px;width:80px;height:40px/);
  assert.match(html, /data-source="direct-oval"[^>]*border-radius:50%/);
  assert.match(html, /<svg class="pr-node pr-shape" data-source="direct-path"/);
  assert.doesNotMatch(html, /data-source="logo-slice"/);
});

test('renderHtmlPreview collapses replacement asset nodes into image leaves', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-replacement-asset-'));
  const sketchPath = join(sketchDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithPageAndCutResource());

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    artboardName: 'Login',
    assetOutDir: sketchDir
  });
  const html = renderHtmlPreview(spec);

  assert.match(html, /<img class="pr-node pr-image pr-replacement" data-source="page-logo"/);
  assert.match(html, /src="assets\/logo-cut\.png"/);
  assert.match(html, /data-source="page-logo"[^>]*object-fit:cover;object-position:center;/);
  assert.doesNotMatch(html, /data-source="page-logo-vector"/);
  assert.doesNotMatch(html, /data-source="page-logo-vector-oval"/);
});

test('renderHtmlPreview does not restyle replacement asset images', () => {
  const html = renderHtmlPreview({
    metadata: { page: { width: 100, height: 100 } },
    assets: [{ id: 'asset-native-card', path: 'assets/native/card.png', type: 'image' }],
    layoutTree: {
      id: 'root',
      name: 'Root',
      type: 'artboard',
      geometry: { x: 0, y: 0, width: 100, height: 100 },
      children: [
        {
          id: 'native-card',
          name: 'Native Card',
          type: 'group',
          sourceLayerIds: ['native-card'],
          geometry: { x: 8, y: 12, width: 64, height: 32 },
          styles: {
            fills: ['#ffffff'],
            borders: [{ width: 1, color: '#000000', style: 'solid' }],
            shadows: [{ x: 0, y: 8, blur: 20, spread: 0, color: '#00000033' }]
          },
          asset: {
            id: 'asset-native-card',
            path: 'assets/native/card.png',
            replacement: true
          },
          children: [
            {
              id: 'hidden-child',
              name: 'Hidden child',
              type: 'shape',
              sourceLayerIds: ['hidden-child'],
              geometry: { x: 8, y: 12, width: 12, height: 12 },
              styles: { fills: ['#ff0000'] }
            }
          ]
        }
      ]
    }
  });

  assert.match(html, /<img class="pr-node pr-image pr-replacement" data-source="native-card"/);
  assert.doesNotMatch(html, /data-source="native-card"[^>]*background:#ffffff/);
  assert.doesNotMatch(html, /data-source="native-card"[^>]*border:1px solid #000000/);
  assert.doesNotMatch(html, /data-source="native-card"[^>]*box-shadow:/);
  assert.doesNotMatch(html, /data-source="hidden-child"/);
});

test('renderHtmlPreview does not double-rotate native replacement asset images', () => {
  const html = renderHtmlPreview({
    metadata: { page: { width: 100, height: 100 } },
    assets: [{ id: 'asset-native-gradient', path: 'assets/native/gradient.png', type: 'image' }],
    layoutTree: {
      id: 'root',
      name: 'Root',
      type: 'artboard',
      geometry: { x: 0, y: 0, width: 100, height: 100 },
      children: [
        {
          id: 'native-gradient',
          name: 'Native Gradient',
          type: 'shape',
          sourceLayerIds: ['native-gradient'],
          geometry: { x: 0, y: 0, width: 100, height: 100 },
          rotation: 180,
          asset: {
            id: 'asset-native-gradient',
            path: 'assets/native/gradient.png',
            replacement: true,
            nativeExport: true
          },
          children: []
        }
      ]
    }
  });

  assert.match(html, /<img class="pr-node pr-image pr-replacement" data-source="native-gradient"/);
  assert.doesNotMatch(html, /data-source="native-gradient"[^>]*transform:rotate\(180deg\)/);
});

test('renderHtmlPreview clips masked Sketch bitmap groups', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-mask-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMaskedBitmap());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /class="pr-node pr-mask-group" data-source="masked-avatar"/);
  assert.match(html, /data-source="masked-avatar"[^>]*left:1280px;top:320px;width:72px;height:72px;opacity:1;overflow:hidden;border-radius:50%/);
  assert.match(html, /data-source="masked-avatar-photo"[^>]*left:-12px;top:0px;width:96px;height:72px/);
  assert.doesNotMatch(html, /data-source="masked-avatar-mask"/);
});

test('exportPageSpec preserves masked bitmap groups instead of rasterizing them as vector slices', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-mask-raster-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMaskedBitmap());
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    assetOutDir: sketchDir,
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        calls.push(input);
        return { bytes: SKETCH_BITMAP_PNG, contentType: 'image/png' };
      }
    }
  });
  const html = renderHtmlPreview(spec);
  const maskedAvatar = findLayoutNodeBySourceLayerId(spec.layoutTree, 'masked-avatar');
  const photo = findLayoutNodeBySourceLayerId(spec.layoutTree, 'masked-avatar-photo');

  assert.equal(calls.length, 0);
  assert.equal(maskedAvatar.asset, undefined);
  assert.equal(photo.asset.path, 'assets/avatar-mask.png');
  assert.match(html, /class="pr-node pr-mask-group" data-source="masked-avatar"/);
  assert.match(html, /data-source="masked-avatar-photo"[^>]*src="assets\/avatar-mask\.png"/);
});

test('renderHtmlPreview renders nested descendants inside masked Sketch groups', () => {
  const spec = {
    metadata: { page: { name: 'Nested Mask Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: {},
      children: [
        {
          id: 'masked-shell',
          sourceLayerIds: ['masked-shell'],
          type: 'group',
          geometry: { x: 0, y: 0, width: 375, height: 812 },
          styles: {},
          children: [
            {
              id: 'masked-shell-mask',
              sourceLayerIds: ['masked-shell-mask'],
              type: 'shape',
              mask: true,
              geometry: { x: 0, y: 0, width: 375, height: 812 },
              styles: { radius: 0 },
              children: []
            },
            {
              id: 'masked-shell-content',
              sourceLayerIds: ['masked-shell-content'],
              type: 'group',
              geometry: { x: 20, y: 300, width: 335, height: 240 },
              styles: {},
              children: [
                {
                  id: 'masked-title',
                  sourceLayerIds: ['masked-title'],
                  type: 'text',
                  name: 'Masked Title',
                  geometry: { x: 40, y: 397, width: 252, height: 84 },
                  styles: { fills: ['#ffffff'] },
                  text: { content: '连接人与人之间的世界', fontSize: 24 },
                  children: []
                }
              ]
            }
          ]
        }
      ]
    }
  };

  const html = renderHtmlPreview(spec);

  assert.match(html, /class="pr-node pr-mask-group" data-source="masked-shell"/);
  assert.match(html, /data-source="masked-shell-content"[^>]*left:20px;top:300px;width:335px;height:240px/);
  assert.match(html, /data-source="masked-title"[^>]*left:20px;top:97px;width:252px;height:84px/);
  assert.match(html, />连接人与人之间的世界<\/div>/);
  const contentIndex = html.indexOf('data-source="masked-shell-content"');
  const contentCloseIndex = html.indexOf('</div>', contentIndex);
  const titleIndex = html.indexOf('data-source="masked-title"');
  assert.equal(contentIndex < titleIndex && titleIndex < contentCloseIndex, true);
});

test('renderHtmlPreview renders expanded Sketch symbol instances', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-symbol-instance-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithSymbolInstance());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="feature-chip-instance"/);
  assert.match(html, /data-source="feature-chip-instance:feature-chip-bg"/);
  assert.match(html, /background:#10b981/);
  assert.match(html, /border-radius:22px/);
  assert.match(html, /data-source="feature-chip-instance:feature-chip-label"/);
  assert.match(html, />Synced<\/div>/);
});

test('renderHtmlPreview renders scaled Sketch symbol instance geometry', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-symbol-scale-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithScaledSymbolInstance());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="feature-chip-scaled-instance"[^>]*data-layout-strategy="flex-column" data-layout-source="geometry.single-content"[^>]*left:1280px;top:584px;width:320px;height:88px/);
  assert.match(html, /data-source="feature-chip-scaled-instance"[^>]*display:flex;flex-direction:column;gap:0px;padding:24px 32px 24px 32px/);
  assert.match(html, /data-source="feature-chip-scaled-instance:feature-chip-bg"[^>]*left:0px;top:0px;width:320px;height:88px/);
  assert.match(html, /data-source="feature-chip-scaled-instance:feature-chip-bg"[^>]*border-radius:44px/);
  assert.match(html, /data-source="feature-chip-scaled-instance:feature-chip-label"[^>]*position:relative;left:auto;top:auto;width:256px;height:40px;flex:0 0 auto/);
  assert.match(html, />Scaled<\/div>/);
});

test('renderHtmlPreview renders Sketch layer rotation as CSS transform', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-rotation-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRotatedShape());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="rotated-badge"/);
  assert.match(html, /transform:rotate\(15deg\)/);
  assert.match(html, /transform-origin:center center/);
});

test('renderHtmlPreview renders Sketch paragraph text alignment', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-text-align-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithCenteredText());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="centered-caption"/);
  assert.match(html, /text-align:center/);
});

test('renderHtmlPreview renders Sketch linear gradient fills as backgrounds', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-gradient-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithGradientFill());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="gradient-card"/);
  assert.match(html, /background:linear-gradient\(180deg,#2563eb 0%,#7e3aed 100%\)/);
});

test('renderHtmlPreview treats fillType color as color even when Sketch keeps stale gradient data', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-stale-gradient-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithColorFillAndStaleGradient());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="color-fill-stale-gradient"/);
  assert.match(html, /data-source="color-fill-stale-gradient"[^>]*background:#ffffff/);
  assert.doesNotMatch(html, /data-source="color-fill-stale-gradient"[^>]*linear-gradient/);
});

test('renderHtmlPreview renders Sketch radial gradient fills as backgrounds', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-radial-gradient-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRadialGradient());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="radial-gradient-glow"/);
  assert.match(html, /background:radial-gradient\(circle at 50% 50%,#2563ebd9 0%,#2563eb00 100%\)/);
});

test('renderHtmlPreview renders multiple Sketch fills as layered backgrounds', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-multiple-fills-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleFills());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="multi-fill-card"/);
  assert.match(html, /background:linear-gradient\(180deg,#ffffff73 0%,#ffffff00 100%\),#2563eb/);
});

test('renderHtmlPreview renders multiple Sketch borders as layered rings', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-multiple-borders-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleBorders());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="multi-border-card"/);
  assert.match(html, /border:1px solid #111827/);
  assert.match(html, /box-shadow:inset 0px 0px 0px 3px #ffffffb3/);
});

test('renderHtmlPreview renders Sketch dashed borders', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-dashed-border-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithDashedBorder());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="dashed-outline-card"/);
  assert.match(html, /border:2px dashed #2563eb/);
  assert.match(html, /border-radius:10px/);
});

test('renderHtmlPreview renders Sketch image fills as background images', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-image-fill-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithImageFill());
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-image-fill-'));

  const spec = await exportPageSpec(sketchPath, { adapter: 'html', assetOutDir: outDir });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="image-fill-card"/);
  assert.match(html, /background:url\(assets\/card-texture\.png\)/);
  assert.match(html, /background-size:cover/);
  assert.match(html, /background-position:center/);
  assert.match(html, /background-repeat:no-repeat/);
  assert.deepEqual(await readFile(join(outDir, 'assets/card-texture.png')), SKETCH_BITMAP_PNG);
});

test('renderHtmlPreview renders Sketch vector paths as clip-path polygons', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-vector-path-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPolygonShape());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="polygon-badge"/);
  assert.match(html, /clip-path:polygon\(50% 0%,100% 100%,0% 100%\)/);
});

test('renderHtmlPreview keeps fallback SVG path strokes in screen pixels', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-svg-stroke-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOpenLinePath());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /vector-effect="non-scaling-stroke"/);
});

test('renderHtmlPreview falls back to stroked SVG paths when no raster asset exists', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-open-path-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOpenLinePath());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /<svg class="pr-node pr-shape"[^>]*data-source="open-line-path"[^>]*viewBox="0 0 1 1"/);
  assert.match(html, /<path d="M 0 0.5 L 1 0.5" fill="none" stroke="#f59e0b" stroke-width="4"/);
  assert.match(html, /stroke-linecap="round"/);
  assert.match(html, /vector-effect="non-scaling-stroke"/);
});

test('exportPageSpec rasterizes standalone page vector paths as generated image assets', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-page-vector-image-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOpenLinePath());
  const calls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    assetOutDir: sketchDir,
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        calls.push(input);
        return { bytes: SKETCH_BITMAP_PNG, contentType: 'image/png' };
      }
    }
  });
  const html = renderHtmlPreview(spec);
  const vectorNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'open-line-path');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].resourceLayerId, 'open-line-path');
  assert.equal(vectorNode.asset.generated, true);
  assert.equal(vectorNode.asset.replacement, true);
  assert.match(html, /<img class="pr-node pr-image pr-replacement" data-source="open-line-path"/);
  assert.match(html, /src="assets\/generated\/open-line-path\.png"/);
  assert.doesNotMatch(html, /<svg class="pr-node pr-shape"[^>]*data-source="open-line-path"/);
  assert.deepEqual(await readFile(join(sketchDir, vectorNode.asset.path)), SKETCH_BITMAP_PNG);
});

test('exportPageSpec prefers native design export for standalone page vector paths', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-page-vector-native-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOpenLinePath());
  const nativeBytes = Buffer.from([...SKETCH_BITMAP_PNG, 2]);
  const nativeCalls = [];
  const vectorCalls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    assetOutDir: sketchDir,
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return { bytes: nativeBytes, contentType: 'image/png' };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        vectorCalls.push(input);
        return { bytes: SKETCH_BITMAP_PNG, contentType: 'image/png' };
      }
    }
  });
  const html = renderHtmlPreview(spec);
  const vectorNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'open-line-path');

  assert.ok(nativeCalls.some((call) => call.layerId === 'open-line-path'));
  assert.ok(nativeCalls.some((call) => call.pageLayerId === 'open-line-path'));
  assert.deepEqual(vectorCalls, []);
  assert.equal(vectorNode.asset.nativeExport, true);
  assert.equal(vectorNode.asset.designExportProvider, 'sketch-native-export');
  assert.equal(vectorNode.asset.path, 'assets/native/open-line-path.png');
  assert.match(html, /<img class="pr-node pr-image pr-replacement" data-source="open-line-path"/);
  assert.match(html, /src="assets\/native\/open-line-path\.png"/);
  assert.deepEqual(await readFile(join(sketchDir, vectorNode.asset.path)), nativeBytes);
});

test('exportPageSpec keeps CSS-expressible standalone shape primitives in structured DOM', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-shape-native-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOval());
  const nativeBytes = Buffer.from([...SKETCH_BITMAP_PNG, 3]);
  const nativeCalls = [];
  const vectorCalls = [];

  const spec = await exportPageSpec(sketchPath, {
    adapter: 'html',
    assetOutDir: sketchDir,
    designExportProvider: {
      available: true,
      packageName: 'sketch-native-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return { bytes: nativeBytes, contentType: 'image/png' };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        vectorCalls.push(input);
        return { bytes: SKETCH_BITMAP_PNG, contentType: 'image/png' };
      }
    }
  });
  const html = renderHtmlPreview(spec);
  const ovalNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'avatar-oval');

  assert.deepEqual(nativeCalls, []);
  assert.deepEqual(vectorCalls, []);
  assert.equal(ovalNode.asset, undefined);
  assert.match(html, /<div class="pr-node pr-shape" data-source="avatar-oval"/);
  assert.match(html, /data-source="avatar-oval"[^>]*border-radius:50%/);
  assert.doesNotMatch(html, /<img class="pr-node pr-image pr-replacement" data-source="avatar-oval"/);
});

test('exportPageSpec prefers native design export for small non-text composite icons', async () => {
  const fixtureDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-composite-icon-native-source-'));
  const fixture = join(fixtureDir, 'icon.json');
  await writeFile(fixture, JSON.stringify({
    schemaVersion: 'normalized-design-1.0.0',
    page: { id: 'page-icon', name: 'Icon' },
    canvas: { width: 80, height: 80 },
    root: {
      sourceId: 'root',
      type: 'frame',
      name: 'Root',
      geometry: { x: 0, y: 0, width: 80, height: 80 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          sourceId: 'settings-icon',
          type: 'group',
          name: 'Settings Icon',
          geometry: { x: 28, y: 28, width: 24, height: 24 },
          children: [
            {
              sourceId: 'settings-icon-outer',
              type: 'shape',
              name: 'Outer',
              shape: 'rect',
              geometry: { x: 28, y: 28, width: 24, height: 24 },
              styles: { fills: ['#2563eb'], radius: 6 },
              children: []
            },
            {
              sourceId: 'settings-icon-dot',
              type: 'shape',
              name: 'Dot',
              shape: 'ellipse',
              geometry: { x: 36, y: 36, width: 8, height: 8 },
              styles: { fills: ['#ffffff'] },
              children: []
            }
          ]
        }
      ]
    }
  }), 'utf8');
  const nativeBytes = Buffer.from([...SKETCH_BITMAP_PNG, 4]);
  const nativeCalls = [];
  const vectorCalls = [];

  const spec = await exportPageSpec(fixture, {
    adapter: 'html',
    assetOutDir: fixtureDir,
    designExportProvider: {
      available: true,
      packageName: 'native-icon-export',
      async exportLayer(input) {
        nativeCalls.push(input);
        return { bytes: nativeBytes, contentType: 'image/png' };
      }
    },
    vectorRasterizer: {
      available: true,
      packageName: '@resvg/resvg-js',
      async rasterize(input) {
        vectorCalls.push(input);
        return { bytes: SKETCH_BITMAP_PNG, contentType: 'image/png' };
      }
    }
  });
  const html = renderHtmlPreview(spec);
  const iconNode = findLayoutNodeBySourceLayerId(spec.layoutTree, 'settings-icon');

  assert.deepEqual(nativeCalls.map((call) => call.layerId), ['settings-icon']);
  assert.deepEqual(nativeCalls.map((call) => call.pageLayerId), ['settings-icon']);
  assert.deepEqual(vectorCalls, []);
  assert.equal(iconNode.asset.nativeExport, true);
  assert.equal(iconNode.asset.designExportProvider, 'native-icon-export');
  assert.equal(iconNode.asset.path, 'assets/native/settings-icon.png');
  assert.match(html, /<img class="pr-node pr-image pr-replacement" data-source="settings-icon"/);
  assert.doesNotMatch(html, /data-source="settings-icon-outer"/);
  assert.deepEqual(await readFile(join(fixtureDir, iconNode.asset.path)), nativeBytes);
});

test('renderHtmlPreview falls back to SVG stroke dasharray when no raster asset exists', () => {
  const html = renderHtmlPreview({
    metadata: { page: { name: 'Dashed Vector Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 120, height: 80 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'dashed-vector-line',
          sourceLayerIds: ['dashed-vector-line'],
          type: 'shape',
          shape: 'path',
          geometry: { x: 16, y: 24, width: 88, height: 8 },
          path: {
            type: 'path',
            closed: false,
            commands: [
              { type: 'M', x: 0, y: 0.5 },
              { type: 'L', x: 1, y: 0.5 }
            ]
          },
          styles: {
            borders: [{ color: '#2563eb', width: 2, dashPattern: [6, 3], lineCap: 'round' }]
          },
          children: []
        }
      ]
    }
  });

  assert.match(html, /data-source="dashed-vector-line"/);
  assert.match(html, /stroke-dasharray="6 3"/);
});

test('renderHtmlPreview falls back to SVG for curved vector paths when no raster asset exists', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-curved-path-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithCurvedPathShape());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="curve-leaf"/);
  assert.match(html, /<svg class="pr-node pr-shape"[^>]*data-source="curve-leaf"[^>]*viewBox="0 0 1 1"/);
  assert.match(html, /<path d="M 0.5 0 C 0.724 0 1 0.276 1 0.5 C 1 0.724 0.724 1 0.5 1 C 0.276 1 0 0.724 0 0.5 C 0 0.276 0.276 0 0.5 0 Z" fill="#04b78b"/);
});

test('renderHtmlPreview renders Sketch text kerning as letter spacing', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-letter-spacing-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithLetterSpacing());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="tracking-label"/);
  assert.match(html, /letter-spacing:1.5px/);
});

test('renderHtmlPreview renders Sketch text decoration', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-text-decoration-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTextDecoration());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="decorated-link"/);
  assert.match(html, /text-decoration-line:underline line-through/);
});

test('renderHtmlPreview renders Sketch italic font style', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-italic-text-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithItalicText());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="italic-note"/);
  assert.match(html, /font-style:italic/);
});

test('renderHtmlPreview renders Sketch rich text runs as spans', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-rich-text-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRichTextRuns());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="rich-copy"/);
  assert.match(html, /<span style="font-family:Inter;font-size:20px;font-weight:400;line-height:28px;color:#111827;">Save <\/span>/);
  assert.match(html, /<span style="font-family:Inter;font-size:20px;font-weight:700;font-style:italic;line-height:28px;letter-spacing:0.5px;text-decoration-line:underline;color:#dc2626;">20%<\/span>/);
});

test('renderHtmlPreview renders Sketch text vertical alignment', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-text-vertical-align-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithVerticalCenterText());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="vertical-center-copy"/);
  assert.match(html, /display:flex/);
  assert.match(html, /align-items:center/);
});

test('renderHtmlPreview suppresses descendants of hidden Sketch groups', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-hidden-group-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithHiddenGroup());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.doesNotMatch(html, /data-source="hidden-panel"/);
  assert.doesNotMatch(html, /data-source="hidden-panel-title"/);
  assert.doesNotMatch(html, /Hidden Copy/);
});

test('renderHtmlPreview preserves inherited opacity through structured descendants', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-opacity-group-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTranslucentGroup());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="translucent-panel"[^>]*opacity:0\.5/);
  assert.match(html, /data-source="translucent-panel-bg"/);
  assert.match(html, /data-source="translucent-panel-bg"[^>]*opacity:0\.8/);
});

test('renderHtmlPreview preserves tree paint order across flattened subtrees', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-paint-order-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPaintOrderOverlay());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);
  const buttonLabelIndex = html.indexOf('data-source="button-label"');
  const overlayBgIndex = html.indexOf('data-source="paint-order-overlay-bg"');

  assert.equal(buttonLabelIndex > -1, true);
  assert.equal(overlayBgIndex > -1, true);
  assert.equal(overlayBgIndex > buttonLabelIndex, true);
});

test('renderHtmlPreview renders Sketch rectangle path radius', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-path-radius-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRectanglePathRadius());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="path-radius-card"/);
  assert.match(html, /border-radius:14px/);
});

test('renderHtmlPreview renders Sketch Gaussian blur as CSS filter', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-blur-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBlurredShape());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="blurred-glow"/);
  assert.match(html, /filter:blur\(6px\)/);
});

test('renderHtmlPreview renders Sketch multiply blend mode', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-blend-mode-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultiplyBlend());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="multiply-chip"/);
  assert.match(html, /mix-blend-mode:multiply/);
});

test('renderHtmlPreview renders Sketch inner shadow as inset box-shadow', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-inner-shadow-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithInnerShadow());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="inner-shadow-field"/);
  assert.match(html, /box-shadow:inset 0px 2px 8px 0px #00000040/);
});
