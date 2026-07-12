import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractReusableComponents } from '../src/codegen/vue/component-extraction.js';
import { buildComponentContracts } from '../src/codegen/vue/component-contracts.js';

const card = (id, label) => ({ id, sourceLayerIds: [id], type: 'group', name: 'Account Card', semanticTag: { role: 'card', confidence: 0.99 }, geometry: { x: 0, y: 0, width: 240, height: 80 }, children: [{ id: `${id}-label`, sourceLayerIds: [`${id}-label`], type: 'text', text: { content: label }, geometry: { x: 16, y: 16, width: 120, height: 24 }, children: [] }] });

test('repeated coherent regions extract deterministic component props', () => {
  const plan = extractReusableComponents({ pageSpecs: [{ metadata: { page: { id: 'home', name: 'Home' } }, layoutTree: { id: 'root', children: [card('a', 'Alice'), card('b', 'Bob')] } }] });
  assert.equal(plan.components.length, 1); assert.equal(plan.components[0].name, 'AccountCard'); assert.deepEqual(plan.components[0].props.map((item) => item.name), ['label']);
});

test('component contracts expose typed props slots and intent events', () => {
  const result = buildComponentContracts({ pages: [{ name: 'HomePage', sourceLayerIds: ['root'] }], components: [{ name: 'AccountCard', sourceLayerIds: ['a', 'b'], props: [{ name: 'label', type: 'string', required: true }], slots: [{ name: 'default', required: false }], events: [{ name: 'intent', payload: { type: "'activate' | 'change' | 'submit'", sourceLayerIds: 'string[]' } }] }] });
  assert.equal(result.schemaVersion, 'pixelrosetta.component-contracts.v1'); assert.equal(result.components[0].events[0].name, 'intent');
});
