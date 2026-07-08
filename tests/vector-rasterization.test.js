import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  planVectorRasterization as exportedPlanVectorRasterization
} from '../src/core/pipeline.js';
import {
  createResvgVectorRasterizer,
  isSafeVectorResourceForRasterization,
  planVectorRasterization,
  renderVectorResourceSvg
} from '../src/visual/vector-rasterization.js';

const PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

test('planVectorRasterization reports vector-only slices as unavailable by default', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: false, packageName: '@resvg/resvg-js' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'unavailable',
    provider: 'none',
    reason: 'resvg-unavailable-vector-only-slice'
  });
});

test('planVectorRasterization marks generated fallback when resvg is available', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: true, packageName: '@resvg/resvg-js' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'generate-raster-fallback',
    provider: '@resvg/resvg-js',
    reason: 'resvg-available-vector-only-slice',
    generated: true
  });
});

test('planVectorRasterization does not report non-resvg providers as resvg output', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: true, packageName: 'sharp' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'unavailable',
    provider: 'none',
    reason: 'resvg-unavailable-vector-only-slice'
  });
});

test('core pipeline exports planVectorRasterization for agent use', () => {
  assert.equal(exportedPlanVectorRasterization, planVectorRasterization);
});

test('createResvgVectorRasterizer renders vector resource layers into PNG bytes', async () => {
  let capturedSvg = '';
  class FakeResvg {
    constructor(svg) {
      capturedSvg = svg;
    }

    render() {
      return {
        asPng() {
          return PNG_BYTES;
        }
      };
    }
  }

  const provider = createResvgVectorRasterizer(FakeResvg);
  const result = await provider.rasterize({
    resourceLayerId: 'resource-logo-vector-only',
    resourceLayer: {
      name: 'LOGO',
      geometry: { x: 24, y: 24, width: 64, height: 64 },
      children: [{
        type: 'shape',
        shape: 'ellipse',
        name: 'Circle',
        opacity: 1,
        geometry: { x: 24, y: 24, width: 64, height: 64 },
        styles: { fills: ['#2563eb'] },
        children: []
      }]
    }
  });

  assert.equal(provider.available, true);
  assert.equal(provider.packageName, '@resvg/resvg-js');
  assert.deepEqual(result.bytes, PNG_BYTES);
  assert.equal(result.contentType, 'image/png');
  assert.match(capturedSvg, /<svg/);
  assert.match(capturedSvg, /<ellipse/);
  assert.match(capturedSvg, /fill="#2563eb"/);
});

test('renderVectorResourceSvg preserves Sketch vector dash patterns', () => {
  const svg = renderVectorResourceSvg({
    name: 'Dashed Line',
    geometry: { x: 0, y: 0, width: 48, height: 12 },
    children: [{
      type: 'shape',
      shape: 'path',
      name: 'Dashed Path',
      geometry: { x: 0, y: 0, width: 48, height: 12 },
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
    }]
  });

  assert.match(svg, /stroke="#2563eb"/);
  assert.match(svg, /stroke-dasharray="6 3"/);
});

test('renderVectorResourceSvg keeps path stroke widths in pixel space', () => {
  const svg = renderVectorResourceSvg({
    name: 'Pixel Stroke Icon',
    geometry: { x: 100, y: 200, width: 64, height: 64 },
    children: [{
      type: 'shape',
      shape: 'path',
      name: 'Icon Line',
      geometry: { x: 110, y: 220, width: 32, height: 32 },
      path: {
        type: 'path',
        closed: false,
        commands: [
          { type: 'M', x: 0, y: 0.5 },
          { type: 'L', x: 1, y: 0.5 }
        ]
      },
      styles: {
        borders: [{ color: '#1f70ff', width: 2 }]
      },
      children: []
    }]
  });

  assert.match(svg, /<path d="M 10 36 L 42 36" fill="none" stroke="#1f70ff" stroke-width="2"/);
  assert.doesNotMatch(svg, /transform="translate\(10 20\) scale\(32 32\)"/);
});

test('renderVectorResourceSvg renders stroke-only closed paths without a fill', () => {
  const svg = renderVectorResourceSvg({
    name: 'Outlined Icon',
    geometry: { x: 0, y: 0, width: 32, height: 32 },
    children: [{
      type: 'shape',
      shape: 'path',
      name: 'Frame',
      geometry: { x: 7, y: 6, width: 18, height: 20 },
      path: {
        type: 'path',
        closed: true,
        commands: [
          { type: 'M', x: 0, y: 0 },
          { type: 'L', x: 1, y: 0 },
          { type: 'L', x: 1, y: 1 },
          { type: 'L', x: 0, y: 1 },
          { type: 'Z' }
        ]
      },
      styles: {
        borders: [{ color: '#292d32', width: 1.5 }]
      },
      children: []
    }]
  });

  assert.match(svg, /<path d="M 7 6 L 25 6 L 25 26 L 7 26 Z" fill="none" stroke="#292d32" stroke-width="1.5"/);
  assert.doesNotMatch(svg, /fill="transparent"/);
  assert.doesNotMatch(svg, /transform="translate\(7 6\) scale\(18 20\)"/);
});

test('renderVectorResourceSvg converts Sketch linear gradient fills into SVG defs', () => {
  const svg = renderVectorResourceSvg({
    name: 'Gradient Badge',
    geometry: { x: 0, y: 0, width: 80, height: 32 },
    children: [{
      type: 'shape',
      shape: 'rectangle',
      name: 'Gradient Fill',
      geometry: { x: 0, y: 0, width: 80, height: 32 },
      styles: {
        fills: ['linear-gradient(180deg,#2563eb 0%,#7e3aed 100%)'],
        radius: 8
      },
      children: []
    }]
  });

  assert.match(svg, /<defs><linearGradient id="pr-gradient-1"/);
  assert.match(svg, /<stop offset="0%" stop-color="#2563eb"\/>/);
  assert.match(svg, /<stop offset="100%" stop-color="#7e3aed"\/>/);
  assert.match(svg, /fill="url\(#pr-gradient-1\)"/);
});

test('renderVectorResourceSvg preserves layered Sketch fills in paint order', () => {
  const svg = renderVectorResourceSvg({
    name: 'Layered Fill Badge',
    geometry: { x: 0, y: 0, width: 80, height: 32 },
    children: [{
      type: 'shape',
      shape: 'rectangle',
      name: 'Layered Fill',
      geometry: { x: 0, y: 0, width: 80, height: 32 },
      styles: {
        fills: ['linear-gradient(180deg,#ffffff73 0%,#ffffff00 100%)', '#2563eb'],
        radius: 8
      },
      children: []
    }]
  });

  assert.match(svg, /<linearGradient id="pr-gradient-1"/);
  assert.match(svg, /fill="#2563eb"[\s\S]*fill="url\(#pr-gradient-1\)"/);
});

test('renderVectorResourceSvg converts Sketch radial gradient fills into SVG defs', () => {
  const svg = renderVectorResourceSvg({
    name: 'Radial Glow',
    geometry: { x: 0, y: 0, width: 48, height: 48 },
    children: [{
      type: 'shape',
      shape: 'ellipse',
      name: 'Glow Fill',
      geometry: { x: 0, y: 0, width: 48, height: 48 },
      styles: {
        fills: ['radial-gradient(circle at 50% 50%,#2563ebd9 0%,#2563eb00 100%)']
      },
      children: []
    }]
  });

  assert.match(svg, /<defs><radialGradient id="pr-gradient-1" cx="50%" cy="50%" r="50%"/);
  assert.match(svg, /<stop offset="0%" stop-color="#2563eb" stop-opacity="0\.851"/);
  assert.match(svg, /<stop offset="100%" stop-color="#2563eb" stop-opacity="0"/);
  assert.match(svg, /fill="url\(#pr-gradient-1\)"/);
});

test('renderVectorResourceSvg converts Sketch Gaussian blur effects into SVG filters', () => {
  const svg = renderVectorResourceSvg({
    name: 'Blurred Glow',
    geometry: { x: 0, y: 0, width: 80, height: 80 },
    children: [{
      type: 'shape',
      shape: 'ellipse',
      name: 'Glow Shape',
      geometry: { x: 16, y: 16, width: 48, height: 48 },
      styles: {
        fills: ['#2563eb'],
        blur: { type: 'gaussian', radius: 6 }
      },
      children: []
    }]
  });

  assert.match(svg, /<filter id="pr-filter-1" x="-50%" y="-50%" width="200%" height="200%">/);
  assert.match(svg, /<feGaussianBlur stdDeviation="6"\/>/);
  assert.match(svg, /<ellipse[^>]*filter="url\(#pr-filter-1\)"/);
});

test('renderVectorResourceSvg converts Sketch outer shadows into SVG drop-shadow filters', () => {
  const svg = renderVectorResourceSvg({
    name: 'Shadowed Card',
    geometry: { x: 0, y: 0, width: 96, height: 64 },
    children: [{
      type: 'shape',
      shape: 'rectangle',
      name: 'Shadow Shape',
      geometry: { x: 8, y: 8, width: 80, height: 48 },
      styles: {
        fills: ['#ffffff'],
        radius: 10,
        shadows: [{ x: 0, y: 8, blur: 20, spread: 0, color: '#1d4ed833' }]
      },
      children: []
    }]
  });

  assert.match(svg, /<filter id="pr-filter-1" x="-50%" y="-50%" width="200%" height="200%">/);
  assert.match(svg, /<feDropShadow dx="0" dy="8" stdDeviation="20" flood-color="#1d4ed8" flood-opacity="0\.2"\/>/);
  assert.match(svg, /<rect[^>]*filter="url\(#pr-filter-1\)"/);
});

test('renderVectorResourceSvg converts Sketch inner shadows into SVG inset-shadow filters', () => {
  const svg = renderVectorResourceSvg({
    name: 'Inset Field',
    geometry: { x: 0, y: 0, width: 96, height: 48 },
    children: [{
      type: 'shape',
      shape: 'rectangle',
      name: 'Field Shape',
      geometry: { x: 8, y: 8, width: 80, height: 32 },
      styles: {
        fills: ['#ffffff'],
        radius: 8,
        innerShadows: [{ x: 0, y: 2, blur: 8, spread: 0, color: '#00000040' }]
      },
      children: []
    }]
  });

  assert.match(svg, /<filter id="pr-filter-1" x="-50%" y="-50%" width="200%" height="200%">/);
  assert.match(svg, /<feOffset dx="0" dy="2" result="pr-inner-shadow-offset-1"\/>/);
  assert.match(svg, /<feGaussianBlur in="pr-inner-shadow-offset-1" stdDeviation="8" result="pr-inner-shadow-blur-1"\/>/);
  assert.match(svg, /<feComposite in="SourceGraphic" in2="pr-inner-shadow-blur-1" operator="out" result="pr-inner-shadow-cutout-1"\/>/);
  assert.match(svg, /<feFlood flood-color="#000000" flood-opacity="0\.251" result="pr-inner-shadow-color-1"\/>/);
  assert.match(svg, /<rect[^>]*filter="url\(#pr-filter-1\)"/);
});

test('renderVectorResourceSvg preserves parent group opacity around vector children', () => {
  const svg = renderVectorResourceSvg({
    name: 'Dimmed Icon',
    geometry: { x: 0, y: 0, width: 64, height: 64 },
    children: [{
      type: 'group',
      name: 'Dimmed Group',
      opacity: 0.4,
      geometry: { x: 0, y: 0, width: 64, height: 64 },
      children: [{
        type: 'shape',
        shape: 'rectangle',
        name: 'Inner Shape',
        geometry: { x: 8, y: 8, width: 48, height: 48 },
        styles: { fills: ['#2563eb'], radius: 8 },
        children: []
      }]
    }]
  });

  assert.match(svg, /<g opacity="0\.4"><rect[\s\S]*\/><\/g>/);
});

test('createResvgVectorRasterizer skips unsafe symbol instance resources before invoking resvg', async () => {
  let constructed = false;
  class FakeResvg {
    constructor() {
      constructed = true;
    }
  }
  const unsafeResource = {
    type: 'group',
    sketchClass: 'symbolInstance',
    name: 'vuesax/linear/save-2',
    geometry: { x: 0, y: 0, width: 24, height: 24 },
    children: [{
      type: 'shape',
      sketchClass: 'shapePath',
      name: 'Vector',
      geometry: { x: 0, y: 0, width: 22, height: 22 },
      path: { type: 'path', closed: false, commands: [{ type: 'M', x: 0, y: 0 }, { type: 'L', x: 1, y: 1 }] },
      children: []
    }]
  };

  const provider = createResvgVectorRasterizer(FakeResvg);
  const result = await provider.rasterize({ resourceLayer: unsafeResource });

  assert.equal(isSafeVectorResourceForRasterization(unsafeResource), false);
  assert.equal(result, null);
  assert.equal(constructed, false);
});

test('createResvgVectorRasterizer skips masked bitmap resources before invoking resvg', async () => {
  let constructed = false;
  class FakeResvg {
    constructor() {
      constructed = true;
    }
  }
  const maskedBitmapResource = {
    type: 'group',
    sketchClass: 'group',
    name: 'Masked Avatar',
    geometry: { x: 0, y: 0, width: 72, height: 72 },
    children: [
      {
        type: 'shape',
        shape: 'ellipse',
        mask: true,
        name: 'Mask',
        geometry: { x: 0, y: 0, width: 72, height: 72 },
        children: []
      },
      {
        type: 'image',
        name: 'Avatar Photo',
        geometry: { x: -12, y: 0, width: 96, height: 72 },
        asset: { id: 'asset-avatar-photo', path: 'assets/avatar.png' },
        children: []
      }
    ]
  };

  const provider = createResvgVectorRasterizer(FakeResvg);
  const result = await provider.rasterize({ resourceLayer: maskedBitmapResource });

  assert.equal(isSafeVectorResourceForRasterization(maskedBitmapResource), false);
  assert.equal(result, null);
  assert.equal(constructed, false);
});

test('createResvgVectorRasterizer rasterizes vector-only masked resources as clipped PNGs', async () => {
  let capturedSvg = '';
  class FakeResvg {
    constructor(svg) {
      capturedSvg = svg;
    }

    render() {
      return {
        asPng() {
          return PNG_BYTES;
        }
      };
    }
  }
  const maskedVectorResource = {
    type: 'group',
    sketchClass: 'group',
    name: 'Masked Heart',
    geometry: { x: 10, y: 20, width: 40, height: 36 },
    children: [
      {
        type: 'shape',
        shape: 'path',
        mask: true,
        name: 'Mask',
        geometry: { x: 14, y: 20, width: 32, height: 30 },
        styles: { fills: ['#abcdef'] },
        path: {
          type: 'path',
          closed: true,
          commands: [
            { type: 'M', x: 0, y: 0 },
            { type: 'L', x: 1, y: 0 },
            { type: 'L', x: 1, y: 1 },
            { type: 'L', x: 0, y: 1 },
            { type: 'Z' }
          ]
        },
        children: []
      },
      {
        type: 'shape',
        shape: 'path',
        name: 'Glow',
        geometry: { x: 10, y: 24, width: 34, height: 31 },
        styles: {
          fills: ['linear-gradient(59deg,#31c081 0%,#4edc97 100%)'],
          blur: { type: 'gaussian', radius: 9 }
        },
        path: {
          type: 'path',
          closed: true,
          commands: [
            { type: 'M', x: 0, y: 0 },
            { type: 'L', x: 1, y: 0 },
            { type: 'L', x: 1, y: 1 },
            { type: 'L', x: 0, y: 1 },
            { type: 'Z' }
          ]
        },
        children: []
      }
    ]
  };

  const provider = createResvgVectorRasterizer(FakeResvg);
  const result = await provider.rasterize({ resourceLayer: maskedVectorResource });

  assert.equal(isSafeVectorResourceForRasterization(maskedVectorResource), true);
  assert.deepEqual(result.bytes, PNG_BYTES);
  assert.match(capturedSvg, /<clipPath id="pr-clip-1"/);
  assert.match(capturedSvg, /clip-path="url\(#pr-clip-1\)"/);
  assert.doesNotMatch(capturedSvg, /fill="#abcdef"/);
});

test('isSafeVectorResourceForRasterization rejects resources with out-of-root child geometry', () => {
  const unsafeResource = {
    type: 'group',
    sketchClass: 'group',
    name: 'save-2',
    geometry: { x: 0, y: 0, width: 24, height: 24 },
    children: [{
      type: 'shape',
      sketchClass: 'shapePath',
      name: 'Vector',
      geometry: { x: -473, y: -366.1201, width: 22, height: 22 },
      path: { type: 'path', closed: false, commands: [{ type: 'M', x: 0, y: 0 }, { type: 'L', x: 1, y: 1 }] },
      children: []
    }]
  };

  assert.equal(isSafeVectorResourceForRasterization(unsafeResource), false);
});

test('vector rasterization accepts same-size offset wrapper resources from inner icon root', async () => {
  const offsetWrapperResource = {
    type: 'group',
    sketchClass: 'symbolInstance',
    name: 'vuesax/linear/save-2',
    geometry: { x: 111, y: 3022, width: 24, height: 24 },
    children: [{
      type: 'group',
      sketchClass: 'group',
      name: 'vuesax/linear/save-2',
      geometry: { x: -364, y: 2650, width: 24, height: 24 },
      children: [{
        type: 'shape',
        sketchClass: 'shapePath',
        name: 'Vector',
        shape: 'rectangle',
        geometry: { x: -362, y: 2652, width: 20, height: 20 },
        styles: { fills: ['#292d32'] },
        children: []
      }]
    }]
  };
  let capturedSvg = '';
  class FakeResvg {
    constructor(svg) {
      capturedSvg = svg;
    }

    render() {
      return {
        asPng() {
          return PNG_BYTES;
        }
      };
    }
  }

  const provider = createResvgVectorRasterizer(FakeResvg);
  const result = await provider.rasterize({ resourceLayer: offsetWrapperResource });

  assert.equal(isSafeVectorResourceForRasterization(offsetWrapperResource), true);
  assert.match(renderVectorResourceSvg(offsetWrapperResource), /viewBox="0 0 24 24"/);
  assert.match(capturedSvg, /<rect x="2" y="2" width="20" height="20"/);
  assert.deepEqual(result.bytes, PNG_BYTES);
});
