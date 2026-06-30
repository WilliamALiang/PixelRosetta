import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import {
  ADAPTER_SDK_V2_SCHEMA_VERSION,
  adapterCatalogHash,
  normalizeAdapterToV2,
  validateAdapterV2
} from '../src/codegen/binding/adapter-sdk-v2.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';

test('normalizeAdapterToV2 converts v1 Ant Design Vue catalog into Adapter SDK v2 data', () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  const button = adapter.components.find((component) => component.name === 'AButton');

  assert.equal(adapter.schemaVersion, ADAPTER_SDK_V2_SCHEMA_VERSION);
  assert.equal(adapter.adapterSdkVersion, 2);
  assert.equal(adapter.id, 'ant-design-vue');
  assert.equal(adapter.runtime, 'vue3');
  assert.equal(adapter.imports.AButton.source, 'ant-design-vue');
  assert.ok(button.roles.includes('button'));
  assert.equal(button.props.type.kind, 'enum');
  assert.ok(button.props.type.values.includes('primary'));
  assert.equal(button.slots.default.required, false);
  assert.ok(button.slots.default.accepts.includes('text'));
  assert.equal(button.stylePolicy.allowThemePatch, true);
  assert.equal(button.stylePolicy.allowSharedOverride, true);
  assert.equal(button.stylePolicy.allowComponentOverride, false);
});

test('validateAdapterV2 rejects missing component roles and unsafe executable fields', () => {
  const adapter = normalizeAdapterToV2(vantAdapter);
  adapter.components[0].roles = [];
  adapter.components[0].transform = '() => dangerous';

  const result = validateAdapterV2(adapter);

  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.componentRolesMissing'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.executableFieldRejected'));
});

test('adapterCatalogHash is deterministic for normalized adapter data', () => {
  const first = adapterCatalogHash(normalizeAdapterToV2(antDesignVueAdapter));
  const second = adapterCatalogHash(normalizeAdapterToV2(antDesignVueAdapter));

  assert.match(first, /^sha256:/);
  assert.equal(first, second);
});
