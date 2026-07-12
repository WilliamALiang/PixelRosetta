import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scanSketchSourceFacts } from '../src/production/facts/scan-source.js';
import { SKETCH_FACT_REGISTRY } from '../src/production/facts/registry.js';

const compatibility = { status: 'supported', release: { supportRole: 'current' }, diagnostics: [] };
function design(layer) { return { compatibility, sketchSource: { document: { _class: 'document', do_objectID: 'doc' }, pages: [{ _class: 'page', do_objectID: 'page', layers: [{ _class: 'artboard', do_objectID: 'artboard-home', layers: [layer] }] }] }, root: { sourceIds: ['artboard-home'], children: [] } }; }

test('scanner emits registered observations with source evidence', () => {
  const result = scanSketchSourceFacts({ design: design({ _class: 'shapeGroup', do_objectID: 'shape', booleanOperation: 1 }), registry: SKETCH_FACT_REGISTRY, selection: { artboardIds: ['artboard-home'] } });
  assert.ok(result.observations.some(({ registryEntryId }) => registryEntryId === 'shape.boolean-operation'));
  assert.ok(result.sourceIds.includes('shape'));
  assert.ok(result.coverage.visibleLayerIds.includes('shape'));
});

test('scanner never degrades unknown class, property, or enum value', () => {
  const result = scanSketchSourceFacts({ design: design({ _class: 'futureLayer', do_objectID: 'future', futureProperty: 1 }), registry: SKETCH_FACT_REGISTRY, selection: { artboardIds: ['artboard-home'] } });
  assert.ok(result.unsupportedFacts.some(({ category }) => category === 'unknown.class'));
  assert.ok(result.unsupportedFacts.some(({ category }) => category === 'unknown.property'));
  assert.ok(result.diagnostics.every(({ severity }) => severity === 'block'));
});

test('blocked compatibility prevents registry observations', () => {
  const input = design({ _class: 'shapeGroup', do_objectID: 'shape', booleanOperation: 1 }); input.compatibility = { status: 'blocked', diagnostics: [{ code: 'production.sketch.matrixUnproven', severity: 'block' }] };
  assert.deepEqual(scanSketchSourceFacts({ design: input }).observations, []);
});
