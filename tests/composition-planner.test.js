import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  COMPOSITION_PLAN_SCHEMA_VERSION,
  createCompositionPlan
} from '../src/codegen/binding/composition-planner.js';

test('createCompositionPlan summarizes selected component props and slots', () => {
  const plan = createCompositionPlan({
    bindingReport: {
      decisions: [{
        semanticNode: {
          id: 'semantic-card',
          role: 'card',
          sourceLayerIds: ['card']
        },
        selected: { library: 'ant-design-vue', component: 'ACard', confidence: 0.91 },
        binding: {
          props: { bordered: true },
          attrs: { 'data-source-layer-ids': 'card' },
          slots: { default: 'Body' },
          reasons: ['role-match']
        },
        slotAssignments: [
          { slot: 'title', sourceLayerIds: ['title'], content: { text: 'Revenue' }, confidence: 0.9, reasons: ['region.header'] },
          { slot: 'default', sourceLayerIds: ['body'], content: { text: 'Body' }, confidence: 0.9, reasons: ['region.body'] }
        ],
        candidates: [{ library: 'ant-design-vue', component: 'ACard' }],
        fallback: false,
        reasons: ['role-match']
      }]
    }
  });

  assert.equal(plan.schemaVersion, COMPOSITION_PLAN_SCHEMA_VERSION);
  assert.equal(plan.summary.entryCount, 1);
  assert.equal(plan.summary.boundCount, 1);
  assert.equal(plan.summary.propCount, 1);
  assert.equal(plan.summary.slotCount, 2);
  assert.equal(plan.entries[0].selected.component, 'ACard');
  assert.deepEqual(plan.entries[0].props, [{ name: 'bordered', value: true }]);
  assert.deepEqual(plan.entries[0].slots.map((slot) => slot.slot), ['title', 'default']);
});

test('createCompositionPlan records fallback entries and invalid input diagnostics', () => {
  const fallback = createCompositionPlan({
    bindingReport: {
      decisions: [{
        semanticNode: { id: 'semantic-unknown', role: 'container', sourceLayerIds: ['unknown'] },
        selected: null,
        binding: { element: 'div', slots: { default: 'Fallback' }, reasons: ['below-threshold'] },
        candidates: [],
        fallback: true,
        reasons: ['below-threshold']
      }]
    }
  });
  const invalid = createCompositionPlan({ bindingReport: {} });

  assert.equal(fallback.entries[0].status, 'fallback');
  assert.equal(fallback.summary.fallbackCount, 1);
  assert.equal(invalid.diagnostics[0].code, 'compositionPlan.bindingReportInvalid');
});

test('public docs and types mention composition planner', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(readme, /createCompositionPlan/);
  assert.match(readme, /pixelrosetta\.composition-plan\.v1/);
  assert.match(types, /COMPOSITION_PLAN_SCHEMA_VERSION/);
  assert.match(types, /createCompositionPlan/);
});
