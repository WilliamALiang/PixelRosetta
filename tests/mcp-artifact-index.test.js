import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withArtifactIndex } from '../src/mcp/artifact-index.js';

test('adds a host-neutral artifact index without overwriting business schema fields', () => {
  const result = withArtifactIndex({
    schemaVersion: 'pixelrosetta.production-request.v1',
    manifestPath: '/tmp/delivery.json',
    previewPath: '/tmp/preview.html',
    files: [{ path: '/tmp/App.vue', role: 'vue-sfc' }]
  });

  assert.equal(result.schemaVersion, 'pixelrosetta.production-request.v1');
  assert.equal(result.artifactSchemaVersion, 'pixelrosetta.artifacts.v1');
  assert.deepEqual(result.artifacts, [
    { role: 'manifest', path: '/tmp/delivery.json' },
    { role: 'preview', path: '/tmp/preview.html' },
    { role: 'page', path: '/tmp/App.vue' }
  ]);
});

test('indexes nested item and codegen artifacts with stable deduplication', () => {
  const result = withArtifactIndex({
    items: [{
      pageId: 'page-1',
      diagnosticsPath: '/tmp/diagnostics.json',
      files: [{ path: '/tmp/App.vue', role: 'vue-sfc' }]
    }],
    codegen: { files: [{ path: '/tmp/App.vue', role: 'vue-sfc' }] }
  });

  assert.deepEqual(result.artifacts, [
    { role: 'report', path: '/tmp/diagnostics.json', pageId: 'page-1' },
    { role: 'page', path: '/tmp/App.vue', pageId: 'page-1' },
    { role: 'page', path: '/tmp/App.vue' }
  ]);
});

test('ignores empty paths and returns an empty index for non-artifact results', () => {
  assert.deepEqual(withArtifactIndex({ valid: true, previewPath: ' ' }), {
    valid: true,
    previewPath: ' ',
    artifactSchemaVersion: 'pixelrosetta.artifacts.v1',
    artifacts: []
  });
});
