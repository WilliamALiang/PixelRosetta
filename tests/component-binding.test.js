import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  COMPONENT_BINDING_PROTOCOL_VERSION,
  bindingFallback,
  libraryBinding,
  normalizeBindingConfig
} from '../src/codegen/binding/protocol.js';
import { semanticNodeFromLayoutNode, semanticTreeFromPageSpec } from '../src/codegen/binding/semantic.js';
import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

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
  const candidates = [
    { library: 'ant-design-vue', component: 'AButton', confidence: 0.91 },
    { library: 'vant', component: 'VanButton', confidence: 0.64 }
  ];
  const selected = libraryBinding({
    library: 'ant-design-vue',
    component: 'AButton',
    importSpec: { source: 'ant-design-vue', name: 'Button', as: 'AButton' },
    props: { type: 'primary' },
    attrs: { 'data-source-layer-ids': 'primary-button' },
    slots: { default: 'Submit' },
    confidence: 0.91,
    reasons: ['role.button'],
    candidates
  });

  assert.equal(selected.kind, 'library-component');
  assert.equal(selected.protocolVersion, COMPONENT_BINDING_PROTOCOL_VERSION);
  assert.equal(selected.fallback, false);
  assert.equal(selected.import.as, 'AButton');
  assert.deepEqual(selected.candidates, candidates);

  const fallback = bindingFallback({
    node: { sourceLayerIds: ['primary-button'] },
    element: 'button',
    confidence: 0.5,
    reasons: ['below-threshold'],
    candidates
  });

  assert.equal(fallback.kind, 'dom-fallback');
  assert.equal(fallback.fallback, true);
  assert.deepEqual(fallback.sourceLayerIds, ['primary-button']);
  assert.deepEqual(fallback.candidates, candidates);
  assert.deepEqual(bindingFallback({ node: { sourceLayerIds: ['primary-button'] } }).candidates, []);
});

test('semantic nodes infer button semantics from real Page Spec layout facts', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html', profile: 'default' });
  const primaryButton = spec.layoutTree.children.find((node) => node.sourceLayerIds?.includes('primary-button'));
  const semantic = semanticNodeFromLayoutNode(primaryButton);

  assert.equal(semantic.role, 'button');
  assert.equal(semantic.intent, 'primary-action');
  assert.equal(semantic.content.text, 'Get started');
  assert.equal(semantic.visual.width, 168);
  assert.equal(semantic.visual.fill, '#2563eb');
  assert.deepEqual(semantic.sourceLayerIds, ['primary-button']);
});

test('semanticTreeFromPageSpec skips the layout root by default and can include it explicitly', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html', profile: 'default' });

  const defaultTree = semanticTreeFromPageSpec(spec);
  const withRoot = semanticTreeFromPageSpec(spec, { includeRoot: true });

  assert.equal(defaultTree.some((node) => node.sourceLayerIds.includes('artboard-home')), false);
  assert.equal(withRoot.some((node) => node.sourceLayerIds.includes('artboard-home')), true);

  const primaryButton = defaultTree.find((node) => node.sourceLayerIds.includes('primary-button'));
  assert.equal(primaryButton.role, 'button');
  assert.equal(primaryButton.intent, 'primary-action');
  assert.equal(primaryButton.content.text, 'Get started');
});
