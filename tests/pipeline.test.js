import assert from 'node:assert/strict';
import { test } from 'node:test';

import { exportPageSpec, inspectDesignFile, parseDesignFile } from '../src/core/pipeline.js';
import { validatePageSpec } from '../src/schema/validate.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('inspectDesignFile summarizes a normalized design fixture', async () => {
  const summary = await inspectDesignFile(fixturePath);

  assert.deepEqual(summary, {
    importer: 'normalized-json',
    sourceFile: fixturePath.pathname,
    pages: [{ id: 'page-home', name: 'Home', width: 1440, height: 900 }],
    layerCount: 6,
    assetCount: 1,
    diagnostics: []
  });
});

test('parseDesignFile preserves source ids, geometry, text, and paint order', async () => {
  const ast = await parseDesignFile(fixturePath);

  assert.equal(ast.page.id, 'page-home');
  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.equal(ast.root.children[0].sourceId, 'hero-title');
  assert.deepEqual(ast.root.children[1].geometry, { x: 96, y: 196, width: 168, height: 48 });
  assert.deepEqual(
    ast.root.children[1].children.map((child) => child.sourceId),
    ['button-bg', 'button-label']
  );
  assert.equal(ast.root.children[1].children[1].text.content, 'Get started');
});

test('exportPageSpec emits a valid traceable Page Spec with deterministic component mappings', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html', profile: 'default' });

  assert.equal(spec.schemaVersion, '1.0.0');
  assert.equal(spec.metadata.source.importer.name, 'normalized-json');
  assert.equal(spec.capabilities.rawGeometryComplete, true);
  assert.equal(spec.capabilities.componentMappingRun, true);
  assert.deepEqual(spec.tokens.colors.map((token) => token.value), ['#f8fafc', '#111827', '#2563eb', '#ffffff']);
  assert.equal(spec.layoutTree.sourceLayerIds[0], 'artboard-home');
  assert.deepEqual(spec.layoutTree.children[1].sourceLayerIds, ['primary-button']);
  assert.deepEqual(spec.assets[0], {
    id: 'asset-logo',
    type: 'image',
    path: 'assets/logo.png',
    width: 64,
    height: 64,
    hash: 'sha256:logo-fixture',
    sourceLayerIds: ['logo-image']
  });
  assert.equal(spec.componentTree.children[1].role, 'Button');
  assert.equal(spec.componentTree.children[1].target, 'html.button');
  assert.deepEqual(spec.diagnostics, []);

  const validation = validatePageSpec(spec);
  assert.equal(validation.valid, true);
  assert.deepEqual(validation.diagnostics, []);
});
