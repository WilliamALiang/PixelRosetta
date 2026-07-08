import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DOM_FIDELITY_MATRIX,
  FIDELITY_STATUSES,
  createDomFidelityReport
} from '../src/render/dom-fidelity.js';

test('DOM_FIDELITY_MATRIX covers high-impact Sketch to DOM facts', () => {
  const categories = DOM_FIDELITY_MATRIX.map((entry) => entry.category);

  const requiredCategories = [
    'document-color-profile',
    'page-artboard-selection',
    'root-artboard',
    'group-container',
    'symbol-overrides',
    'visibility-locking',
    'nested-coordinate-space',
    'text',
    'rich-text-runs',
    'bitmap-image',
    'bitmap-density',
    'replacement-cut-asset',
    'rectangle',
    'rounded-rectangle',
    'oval',
    'vector-path',
    'boolean-vector-combine',
    'slice-resource',
    'export-options',
    'solid-fill',
    'multiple-fills',
    'image-fill',
    'linear-gradient',
    'radial-gradient',
    'unsupported-effect',
    'border',
    'shadow',
    'blur',
    'opacity-blend',
    'compositing-isolation',
    'mask-clip',
    'rotation-transform',
    'resizing-constraints',
    'paint-order'
  ];

  assert.deepEqual(
    requiredCategories.filter((category) => !categories.includes(category)),
    []
  );

  for (const entry of DOM_FIDELITY_MATRIX) {
    assert.ok(entry.sketchFacts.length > 0, `${entry.category} must name Sketch facts`);
    assert.ok(entry.target, `${entry.category} must name a DOM/CSS/SVG target`);
    assert.ok(FIDELITY_STATUSES.includes(entry.defaultStatus), `${entry.category} must use a valid status`);
  }

  const vectorPath = DOM_FIDELITY_MATRIX.find((entry) => entry.category === 'vector-path');
  assert.ok(vectorPath.target.cssProperties.includes('stroke-dasharray'));
});

test('createDomFidelityReport records DOM tags, CSS targets, statuses, and unsupported facts', () => {
  const spec = {
    metadata: {
      colorProfile: 'sRGB',
      selection: {
        generatedArtboardIds: ['root'],
        resourceArtboardIds: ['resource-artboard']
      }
    },
    assets: [
      {
        id: 'asset-logo',
        path: 'assets/logo.png',
        sourceLayerIds: ['resource-logo'],
        intrinsicSize: { width: 114, height: 124 },
        displayScale: 2,
        exportOptions: { format: 'png', scale: 2, suffix: '@2x' }
      },
      {
        id: 'asset-card-texture',
        path: 'assets/card-texture.png',
        sourceLayerIds: ['image-fill-card'],
        intrinsicSize: { width: 160, height: 96 }
      }
    ],
    resourceBindings: [
      {
        pageLayerId: 'page-logo',
        resourceLayerId: 'resource-logo',
        resourceArtboardId: 'resource-artboard',
        decision: 'use-asset',
        assetId: 'asset-logo',
        exportOptions: { format: 'png', scale: 2, suffix: '@2x' }
      },
      {
        pageLayerId: 'page-vector-only',
        resourceLayerId: 'resource-vector-only',
        resourceArtboardId: 'resource-artboard',
        decision: 'unavailable',
        reason: 'matched-resource-slice-without-bitmap-bytes'
      }
    ],
    unsupportedSketchFacts: [
      {
        sourceLayerIds: ['blur-background'],
        category: 'unsupported-effect',
        reason: 'background-blur-with-nonrectangular-mask'
      }
    ],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      constraints: { horizontal: 'fixed', vertical: 'fixed' },
      children: [
        {
          id: 'title',
          sourceLayerIds: ['title'],
          type: 'text',
          geometry: { x: 24, y: 48, width: 160, height: 24 },
          text: {
            content: 'Hello',
            fontSize: 16,
            lineHeight: 22,
            runs: [
              { content: 'He', color: '#111827', fontWeight: 600 },
              { content: 'llo', color: '#2563eb', fontWeight: 400 }
            ]
          },
          styles: { fills: ['#111827'] },
          children: []
        },
        {
          id: 'card',
          sourceLayerIds: ['card'],
          type: 'shape',
          shape: 'rounded-rect',
          geometry: { x: 24, y: 96, width: 327, height: 120 },
          styles: {
            fills: ['#ffffff', 'linear-gradient(180deg,#ffffff 0%,#f8fafc 100%)'],
            borders: [{ width: 1, color: '#e5e7eb' }],
            radius: 12,
            shadows: [{ x: 0, y: 8, blur: 20, spread: 0, color: '#0000001f' }],
            blendMode: 'normal',
            isolation: true
          },
          children: []
        },
        {
          id: 'page-logo',
          sourceLayerIds: ['page-logo'],
          type: 'group',
          geometry: { x: 160, y: 120, width: 57, height: 62 },
          asset: { id: 'asset-logo', replacement: true, path: 'assets/logo.png', scale: 2 },
          children: [
            {
              id: 'page-logo-vector-child',
              sourceLayerIds: ['page-logo-vector-child'],
              type: 'shape',
              geometry: { x: 160, y: 120, width: 57, height: 62 },
              shape: 'path',
              path: { type: 'path', booleanOperation: 'union', commands: [] },
              styles: {},
              children: []
            }
          ]
        },
        {
          id: 'avatar',
          sourceLayerIds: ['avatar'],
          type: 'image',
          geometry: { x: 24, y: 244, width: 48, height: 48 },
          asset: { id: 'asset-logo', path: 'assets/logo.png', scale: 2 },
          styles: { radius: 24 },
          children: []
        },
        {
          id: 'image-fill-card',
          sourceLayerIds: ['image-fill-card'],
          type: 'shape',
          shape: 'rounded-rect',
          geometry: { x: 24, y: 316, width: 160, height: 96 },
          styles: { fills: ['url(assets/card-texture.png)'], radius: 12 },
          children: []
        },
        {
          id: 'visible-boolean-vector',
          sourceLayerIds: ['visible-boolean-vector'],
          type: 'shape',
          shape: 'path',
          geometry: { x: 220, y: 316, width: 32, height: 32 },
          path: {
            type: 'path',
            booleanOperation: 'union',
            commands: [
              { type: 'M', x: 0, y: 0 },
              { type: 'L', x: 1, y: 0 },
              { type: 'L', x: 1, y: 1 },
              { type: 'Z' }
            ]
          },
          styles: { fills: ['#2563eb'] },
          children: []
        },
        {
          id: 'locked-hidden-guide',
          sourceLayerIds: ['locked-hidden-guide'],
          type: 'group',
          visible: false,
          locked: true,
          geometry: { x: 0, y: 0, width: 10, height: 10 },
          styles: {},
          children: []
        }
      ]
    }
  };

  const report = createDomFidelityReport(spec);
  const byCategory = new Map(report.coverage.map((entry) => [entry.category, entry]));

  assert.equal(report.schemaVersion, 'pixelrosetta.dom-fidelity.v1');
  assert.ok(report.coverage.every((entry) => FIDELITY_STATUSES.includes(entry.status)));
  assert.equal(byCategory.get('text').target.domTag, 'div');
  assert.ok(byCategory.get('rounded-rectangle').target.cssProperties.includes('border-radius'));
  assert.ok(byCategory.get('linear-gradient').target.cssProperties.includes('background'));
  assert.equal(byCategory.get('replacement-cut-asset').target.domTag, 'img');
  assert.ok(byCategory.get('replacement-cut-asset').target.cssProperties.includes('object-position'));
  assert.equal(byCategory.get('replacement-cut-asset').status, 'asset-exact');
  assert.equal(byCategory.get('bitmap-density').status, 'exact');
  assert.equal(byCategory.get('image-fill').status, 'exact');
  assert.equal(byCategory.get('boolean-vector-combine').status, 'approximate');
  assert.equal(byCategory.get('unsupported-effect').status, 'unsupported');
  assert.ok(report.diagnostics.some((diagnostic) => {
    return diagnostic.reason === 'matched-resource-slice-without-bitmap-bytes'
      && diagnostic.status === 'unsupported';
  }));
  assert.ok(report.diagnostics.some((diagnostic) => {
    return diagnostic.reason === 'background-blur-with-nonrectangular-mask'
      && diagnostic.status === 'unsupported';
  }));
});

test('createDomFidelityReport does not overclaim missing image fill assets', () => {
  const spec = {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 320, height: 480 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'missing-texture',
          sourceLayerIds: ['missing-texture'],
          type: 'shape',
          shape: 'rounded-rect',
          geometry: { x: 24, y: 24, width: 160, height: 96 },
          styles: { fills: ['url(assets/missing-texture.png)'], radius: 12 },
          children: []
        }
      ]
    },
    assets: []
  };

  const report = createDomFidelityReport(spec);
  const byCategory = new Map(report.coverage.map((entry) => [entry.category, entry]));

  assert.equal(byCategory.get('image-fill').status, 'unsupported');
  assert.ok(report.diagnostics.some((diagnostic) => {
    return diagnostic.category === 'image-fill'
      && diagnostic.reason === 'image-fill-asset-not-found'
      && diagnostic.sourceLayerIds.includes('missing-texture');
  }));
});

test('createDomFidelityReport ignores vector descendants hidden by replacement image assets', () => {
  const spec = {
    assets: [
      {
        id: 'asset-generated-icon',
        path: 'assets/generated/icon.png',
        generated: true,
        sourceLayerIds: ['vector-icon']
      }
    ],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 120, height: 80 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'vector-icon',
          sourceLayerIds: ['vector-icon'],
          type: 'group',
          geometry: { x: 16, y: 16, width: 32, height: 16 },
          asset: {
            id: 'asset-generated-icon',
            path: 'assets/generated/icon.png',
            replacement: true,
            generated: true
          },
          children: [
            {
              id: 'hidden-vector-path',
              sourceLayerIds: ['hidden-vector-path'],
              type: 'shape',
              shape: 'path',
              geometry: { x: 16, y: 16, width: 32, height: 16 },
              path: {
                type: 'path',
                closed: false,
                commands: [
                  { type: 'M', x: 0, y: 0.5 },
                  { type: 'L', x: 1, y: 0.5 }
                ]
              },
              styles: {
                borders: [{ color: '#2563eb', width: 2 }]
              },
              children: []
            }
          ]
        }
      ]
    }
  };

  const report = createDomFidelityReport(spec);
  const byCategory = new Map(report.coverage.map((entry) => [entry.category, entry]));

  assert.equal(byCategory.get('replacement-cut-asset').status, 'asset-exact');
  assert.equal(byCategory.has('vector-path'), false);
  assert.equal(byCategory.has('border'), false);
});
