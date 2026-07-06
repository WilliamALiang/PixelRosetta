import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  ADAPTER_AUTHORING_KIT_SCHEMA_VERSION,
  createAdapterAuthoringKit
} from '../src/codegen/binding/adapter-authoring.js';
import { validateAdapterV3 } from '../src/codegen/binding/adapter-sdk-v3.js';
import { runAdapterConformance } from '../src/codegen/binding/conformance.js';

test('createAdapterAuthoringKit returns a safe SDK v3 adapter template', () => {
  const kit = createAdapterAuthoringKit({
    adapterId: 'element-plus',
    displayName: 'Element Plus',
    packageName: 'element-plus',
    components: [
      { name: 'ElButton', roles: ['button', 'primary-action'], props: { type: ['primary', 'default'] } },
      { name: 'ElInput', roles: ['input', 'text-input'], props: { disabled: 'boolean' } },
      { name: 'ElCard', roles: ['card', 'panel'], slots: [{ name: 'default', accepts: ['text'], regionHints: ['body'] }] }
    ],
    requiredRoles: ['button', 'input', 'card']
  });

  assert.equal(kit.schemaVersion, ADAPTER_AUTHORING_KIT_SCHEMA_VERSION);
  assert.equal(kit.adapter.schemaVersion, 'pixelrosetta.adapter.v3');
  assert.equal(kit.adapter.adapterSdkVersion, 3);
  assert.equal(kit.adapter.registry.componentLibraries[0].id, 'element-plus');
  assert.equal(Object.prototype.hasOwnProperty.call(kit.adapter, 'componentLibrary'), false);
  assert.equal(kit.validation.valid, true);
  assert.equal(validateAdapterV3(kit.adapter).valid, true);
  assert.deepEqual(kit.checklist.missingRoles, []);
  assert.ok(kit.fixtures.some((fixture) => fixture.role === 'button'));
  assert.doesNotThrow(() => JSON.stringify(kit));
});

test('createAdapterAuthoringKit records missing role checklist items without invalidating the template', () => {
  const kit = createAdapterAuthoringKit({
    adapterId: 'tiny-kit',
    components: [{ name: 'TinyButton', roles: ['button'] }],
    requiredRoles: ['button', 'modal']
  });
  const conformance = runAdapterConformance({
    adapters: [kit.adapter],
    requiredRoles: ['button', 'modal']
  });

  assert.deepEqual(kit.checklist.missingRoles, ['modal']);
  assert.equal(kit.validation.valid, true);
  assert.equal(conformance.summary.invalidCount, 1);
  assert.ok(conformance.diagnostics.some((entry) => entry.code === 'adapter.conformance.roleMissing'));
});

test('public docs and types mention adapter authoring kit', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(readme, /createAdapterAuthoringKit/);
  assert.match(readme, /pixelrosetta\.adapter-authoring-kit\.v1/);
  assert.match(types, /ADAPTER_AUTHORING_KIT_SCHEMA_VERSION/);
  assert.match(types, /createAdapterAuthoringKit/);
});
