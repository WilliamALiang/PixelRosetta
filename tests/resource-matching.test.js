import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchResourceCandidates } from '../src/importers/resource-matching.js';

test('matchResourceCandidates uses deterministic linear matching by default', () => {
  const pageNodes = [
    { sourceId: 'page-logo', name: 'LOGO', geometry: { x: 159, y: 118, width: 57, height: 62 } }
  ];
  const resources = [
    {
      resourceLayerId: 'resource-logo',
      resourceArtboardId: 'cut-board',
      name: 'LOGO',
      normalizedName: 'logo',
      geometry: { x: 27, y: 382, width: 85, height: 85 },
      asset: { id: 'asset-logo', type: 'image', path: 'assets/logo.png' }
    }
  ];

  const matches = matchResourceCandidates(pageNodes, resources);

  assert.equal(matches[0].pageLayerId, 'page-logo');
  assert.equal(matches[0].resourceLayerId, 'resource-logo');
  assert.equal(matches[0].provider, 'linear');
  assert.equal(matches[0].decision, 'use-asset');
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
