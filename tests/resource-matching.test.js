import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchResourceCandidates } from '../src/importers/resource-matching.js';

test('matchResourceCandidates uses deterministic linear matching by default for close-size resources', () => {
  const pageNodes = [
    { sourceId: 'page-logo', name: 'LOGO', geometry: { x: 159, y: 118, width: 57, height: 62 } }
  ];
  const resources = [
    {
      resourceLayerId: 'resource-logo',
      resourceArtboardId: 'cut-board',
      name: 'LOGO',
      normalizedName: 'logo',
      geometry: { x: 27, y: 382, width: 57, height: 62 },
      asset: { id: 'asset-logo', type: 'image', path: 'assets/logo.png' }
    }
  ];

  const matches = matchResourceCandidates(pageNodes, resources);

  assert.equal(matches[0].pageLayerId, 'page-logo');
  assert.equal(matches[0].resourceLayerId, 'resource-logo');
  assert.equal(matches[0].provider, 'linear');
  assert.equal(matches[0].decision, 'use-asset');
});

test('matchResourceCandidates does not bind same-name bitmap assets when size and aspect ratio diverge', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-logo', name: 'LOGO', geometry: { x: 159, y: 118, width: 57, height: 62 } }
  ], [{
    resourceLayerId: 'resource-logo',
    resourceArtboardId: 'cut-board',
    name: 'LOGO',
    normalizedName: 'logo',
    geometry: { x: 27, y: 382, width: 85, height: 85 },
    asset: { id: 'asset-logo', type: 'image', path: 'assets/logo.png' }
  }]);

  assert.deepEqual(matches, []);
});

test('matchResourceCandidates reports unavailable vector-only resources', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-icon', name: 'Icon', geometry: { width: 24, height: 24 } }
  ], [{
    resourceLayerId: 'resource-icon',
    resourceArtboardId: 'cut-board',
    name: 'Icon',
    normalizedName: 'icon',
    geometry: { width: 24, height: 24 }
  }]);

  assert.equal(matches[0].provider, 'linear');
  assert.equal(matches[0].decision, 'unavailable');
  assert.equal(matches[0].reason, 'matched-resource-slice-without-bitmap-bytes');
});

test('matchResourceCandidates ignores generic primitive resource names', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-rect', type: 'shape', name: '矩形', geometry: { width: 40, height: 40 } }
  ], [{
    resourceLayerId: 'resource-rect',
    resourceArtboardId: 'cut-board',
    name: '矩形',
    normalizedName: '矩形',
    geometry: { width: 40, height: 40 }
  }]);

  assert.deepEqual(matches, []);
});

test('matchResourceCandidates ignores Sketch auto-numbered primitive names', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-path', type: 'shape', name: '路径 5', geometry: { width: 4.8, height: 2.4 } }
  ], [{
    resourceLayerId: 'resource-path',
    resourceArtboardId: 'cut-board',
    name: '路径 5',
    normalizedName: '路径5',
    geometry: { width: 4.8, height: 2.4 }
  }]);

  assert.deepEqual(matches, []);
});

test('matchResourceCandidates ignores Sketch default group resource names', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-group', type: 'group', name: '编组', geometry: { width: 24, height: 12 } }
  ], [{
    resourceLayerId: 'resource-group',
    resourceArtboardId: 'cut-board',
    name: '编组',
    normalizedName: '编组',
    geometry: { width: 24, height: 12 }
  }]);

  assert.deepEqual(matches, []);
});

test('matchResourceCandidates ignores page text layers', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-label', type: 'text', name: '更多', geometry: { width: 24, height: 17 } }
  ], [{
    resourceLayerId: 'resource-label',
    resourceArtboardId: 'cut-board',
    name: '更多',
    normalizedName: '更多',
    geometry: { width: 24, height: 17 }
  }]);

  assert.deepEqual(matches, []);
});

test('matchResourceCandidates ignores vector-only exact-name matches when size is not close', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-logo', name: 'Logo', geometry: { width: 375, height: 812 } }
  ], [{
    resourceLayerId: 'resource-logo',
    resourceArtboardId: 'cut-board',
    name: 'Logo',
    normalizedName: 'logo',
    geometry: { width: 64, height: 64 }
  }]);

  assert.deepEqual(matches, []);
});

test('matchResourceCandidates marks rbush provider only when explicitly available', () => {
  const matches = matchResourceCandidates([
    { sourceId: 'page-logo', name: 'Logo', geometry: { width: 57, height: 62 } }
  ], [{
    resourceLayerId: 'resource-logo',
    resourceArtboardId: 'cut-board',
    name: 'Logo',
    normalizedName: 'logo',
    geometry: { width: 57, height: 62 },
    asset: { id: 'asset-logo', type: 'image', path: 'assets/logo.png' }
  }], {
    spatialIndexProvider: { available: true, packageName: 'rbush' }
  });

  assert.equal(matches[0].provider, 'rbush');
});
