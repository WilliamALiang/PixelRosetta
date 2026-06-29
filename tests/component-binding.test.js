import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  COMPONENT_BINDING_PROTOCOL_VERSION,
  bindingFallback,
  libraryBinding,
  normalizeBindingConfig
} from '../src/codegen/binding/protocol.js';
import { semanticNodeFromLayoutNode } from '../src/codegen/binding/semantic.js';

test('binding protocol normalizes a multi-library registry', () => {
  const config = normalizeBindingConfig({
    componentLibraries: [
      { id: 'ant-design-vue', priority: 80 },
      { id: 'vant', priority: 60 }
    ],
    threshold: 0.9
  });

  assert.equal(config.protocolVersion, COMPONENT_BINDING_PROTOCOL_VERSION);
  assert.equal(config.threshold, 0.9);
  assert.deepEqual(config.componentLibraries.map((library) => library.id), ['ant-design-vue', 'vant']);
});

test('binding protocol creates auditable library and fallback results', () => {
  const selected = libraryBinding({
    library: 'ant-design-vue',
    component: 'AButton',
    importSpec: { source: 'ant-design-vue', name: 'Button', as: 'AButton' },
    props: { type: 'primary' },
    attrs: { 'data-source-layer-ids': 'primary-button' },
    slots: { default: 'Submit' },
    confidence: 0.91,
    reasons: ['role.button']
  });

  assert.equal(selected.kind, 'library-component');
  assert.equal(selected.protocolVersion, COMPONENT_BINDING_PROTOCOL_VERSION);
  assert.equal(selected.fallback, false);
  assert.equal(selected.import.as, 'AButton');

  const fallback = bindingFallback({
    node: { sourceLayerIds: ['primary-button'] },
    element: 'button',
    confidence: 0.5,
    reasons: ['below-threshold']
  });

  assert.equal(fallback.kind, 'dom-fallback');
  assert.equal(fallback.fallback, true);
  assert.deepEqual(fallback.sourceLayerIds, ['primary-button']);
});

test('semantic nodes are framework-neutral and source-traceable', () => {
  const semantic = semanticNodeFromLayoutNode({
    id: 'layout-primary-button',
    sourceLayerIds: ['primary-button'],
    role: 'button',
    target: 'html.button',
    geometry: { x: 96, y: 196, width: 168, height: 48 },
    styles: { fills: ['#2563eb'], radius: 8 },
    children: [
      {
        id: 'layout-label',
        sourceLayerIds: ['button-label'],
        text: { content: 'Submit', fontSize: 16, fontWeight: 600, lineHeight: 20 },
        styles: { fills: ['#ffffff'] },
        geometry: { x: 124, y: 210, width: 112, height: 20 },
        children: []
      }
    ]
  });

  assert.equal(semantic.role, 'button');
  assert.equal(semantic.intent, 'primary-action');
  assert.equal(semantic.content.text, 'Submit');
  assert.equal(semantic.visual.width, 168);
  assert.equal(semantic.visual.fill, '#2563eb');
  assert.deepEqual(semantic.sourceLayerIds, ['primary-button']);
});
