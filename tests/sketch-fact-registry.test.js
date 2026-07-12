import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SKETCH_FACT_REGISTRY, registryEntryFor, validateSketchFactRegistry } from '../src/production/facts/registry.js';

const families = ['document.identity','page.identity','canvas.color-space','layer.identity','shape.geometry','shape.boolean-operation','layout.constraints','layout.stack','layout.freeform','paint.fill','paint.gradient','paint.image-fill','paint.border','paint.shadow','paint.inner-shadow','effect.blur','effect.blend','mask.clipping','typography.font','typography.rich-text','symbol.master','symbol.instance','symbol.override','library.reference','style.shared','swatch.reference','asset.bitmap','asset.export','asset.resource-artboard','prototype.viewport','prototype.flow'];
const compatibility = { status: 'supported', release: { supportRole: 'current' }, diagnostics: [] };

test('registry covers required fact families with executable synthetic cases', () => {
  assert.deepEqual(validateSketchFactRegistry(SKETCH_FACT_REGISTRY), { valid: true, diagnostics: [] });
  const categories = new Set(SKETCH_FACT_REGISTRY.map(({ category }) => category));
  for (const family of families) assert.equal(categories.has(family), true, family);
  for (const entry of SKETCH_FACT_REGISTRY) { assert.equal(typeof entry.parser, 'function'); assert.equal(entry.formatPolicy, 'proven-exact-tuple'); assert.deepEqual(Object.keys(entry.fixtureIds).sort(), ['boundary','malformed','normal']); }
});

test('registry lookup requires proven compatibility and exact enum values', () => {
  const input = { className: 'fill', propertyPath: 'style.fills[].fillType', value: 1, compatibility };
  assert.equal(registryEntryFor(input).id, 'paint.fill.type');
  assert.equal(registryEntryFor({ ...input, value: 999 }), null);
  assert.equal(registryEntryFor({ ...input, compatibility: { status: 'blocked' } }), null);
});
