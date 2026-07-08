import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  className,
  componentNameForNode,
  cssIdentifier,
  flattenNodes,
  geometryDeclarations,
  nodeCss,
  sourceId,
  sourceIdsAttr
} from '../src/codegen/shared.js';

const node = {
  id: 'layout-primary-button',
  sourceLayerIds: ['primary-button'],
  geometry: { x: 10, y: 20, width: 120, height: 40 },
  styles: {
    fills: ['#2563eb'],
    radius: 8,
    borders: [{ color: '#1d4ed8', width: 1 }]
  },
  children: [
    {
      id: 'layout-label',
      sourceLayerIds: ['button-label'],
      geometry: { x: 24, y: 30, width: 80, height: 20 },
      text: { content: 'Submit', fontSize: 14, fontWeight: 600, lineHeight: 20 },
      styles: { fills: ['#ffffff'] },
      children: []
    }
  ]
};

test('shared codegen helpers preserve stable source identifiers', () => {
  assert.equal(cssIdentifier('Primary Button!'), 'primary-button');
  assert.equal(sourceId(node), 'primary-button');
  assert.equal(sourceIdsAttr(node), 'primary-button');
  assert.equal(className(node), 'pr-primary-button');
  assert.equal(componentNameForNode(node), 'PrimaryButton');
});

test('shared codegen helpers flatten nodes and serialize CSS facts', () => {
  assert.deepEqual(flattenNodes(node).map(sourceId), ['primary-button', 'button-label']);
  assert.deepEqual(geometryDeclarations(node), [
    'position: absolute;',
    'left: 10px;',
    'top: 20px;',
    'width: 120px;',
    'height: 40px;',
    'box-sizing: border-box;'
  ]);
  const css = nodeCss(node);
  assert.match(css, /\.pr-primary-button/);
  assert.match(css, /background: #2563eb;/);
  assert.match(css, /border-radius: 8px;/);
  assert.match(css, /border: 1px solid #1d4ed8;/);
});

test('shared codegen flattenNodes treats replacement assets as leaves', () => {
  const replacementNode = {
    id: 'layout-vector-icon',
    sourceLayerIds: ['vector-icon'],
    geometry: { x: 12, y: 16, width: 32, height: 16 },
    asset: {
      id: 'asset-generated-vector-icon',
      path: 'assets/generated/vector-icon.png',
      replacement: true,
      generated: true
    },
    children: [
      {
        id: 'layout-hidden-vector-path',
        sourceLayerIds: ['hidden-vector-path'],
        geometry: { x: 12, y: 16, width: 32, height: 16 },
        shape: 'path',
        path: { type: 'path', commands: [] },
        styles: {},
        children: []
      }
    ]
  };

  assert.deepEqual(flattenNodes(replacementNode).map(sourceId), ['vector-icon']);
});
