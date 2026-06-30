import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  ADAPTER_SDK_V2_SCHEMA_VERSION,
  adapterCatalogHash,
  normalizeAdapterToV2,
  validateAdapterV2
} from '../src/codegen/binding/adapter-sdk-v2.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { buildComponentMap, matchBindingMemory, readComponentMap } from '../src/codegen/integration/component-map.js';

test('normalizeAdapterToV2 converts v1 Ant Design Vue catalog into Adapter SDK v2 data', () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  const button = adapter.components.find((component) => component.name === 'AButton');
  const badge = adapter.components.find((component) => component.name === 'ABadge');

  assert.equal(adapter.schemaVersion, ADAPTER_SDK_V2_SCHEMA_VERSION);
  assert.equal(adapter.adapterSdkVersion, 2);
  assert.equal(adapter.id, 'ant-design-vue');
  assert.equal(adapter.runtime, 'vue3');
  assert.equal(adapter.imports.AButton.source, 'ant-design-vue');
  assert.ok(button.roles.includes('button'));
  assert.equal(button.props.type.kind, 'enum');
  assert.ok(button.props.type.values.includes('primary'));
  assert.equal(button.slots, undefined);
  assert.equal(badge.props.count.kind, 'number');
  assert.equal(button.stylePolicy.allowThemePatch, true);
  assert.equal(button.stylePolicy.allowSharedOverride, true);
  assert.equal(button.stylePolicy.allowComponentOverride, false);
  assert.equal(button.stylePolicy.mode, 'theme-first');
  assert.equal(button.stylePolicy.allowInlineStyle, false);
  assert.equal(button.stylePolicy.allowScopedClass, true);
  assert.equal(button.stylePolicy.allowDeepSelector, false);
  assert.deepEqual(button.stylePolicy.blockedProperties, ['display', 'position', 'internal-padding']);
  assert.deepEqual(button.stylePolicy.allowedProperties, ['width', 'height', 'margin', 'font-size']);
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

test('validateAdapterV2 rejects missing or non-v2 adapter SDK versions', () => {
  const mismatched = normalizeAdapterToV2(vantAdapter);
  mismatched.adapterSdkVersion = 1;

  const missing = normalizeAdapterToV2(vantAdapter);
  delete missing.adapterSdkVersion;

  const mismatchedResult = validateAdapterV2(mismatched);
  const missingResult = validateAdapterV2(missing);

  assert.equal(mismatchedResult.valid, false);
  assert.ok(mismatchedResult.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.sdkVersionInvalid'));

  assert.equal(missingResult.valid, false);
  assert.ok(missingResult.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.sdkVersionInvalid'));
});

test('validateAdapterV2 rejects non-json-compatible values in adapter data', () => {
  const adapter = normalizeAdapterToV2(vantAdapter);
  adapter.components[1].slots = undefined;
  adapter.components[2].transform = () => 'unsafe';
  adapter.components[2].metadata = new Date('2026-01-01');
  adapter.components[2][Symbol('slot-guard')] = 'symbol-key';
  adapter.components[3].config = { threshold: undefined };

  const result = validateAdapterV2(adapter);

  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.slotCapabilityMissing'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.executableFieldRejected'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.jsonValueRejected'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.jsonObjectRejected'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.jsonPropertyRejected'));
});

test('normalizeAdapterToV2 keeps legacy style policy fields while adding SDK v2 metadata', () => {
  const adapter = normalizeAdapterToV2(vantAdapter);
  const button = adapter.components.find((component) => component.name === 'VanButton');

  assert.equal(button.stylePolicy.mode, 'theme-first');
  assert.equal(button.stylePolicy.allowInlineStyle, false);
  assert.equal(button.stylePolicy.allowScopedClass, true);
  assert.equal(button.stylePolicy.allowDeepSelector, false);
  assert.deepEqual(button.stylePolicy.allowedCssVars, [
    '--van-button-primary-background',
    '--van-button-border-radius',
    '--van-button-default-height'
  ]);
});

test('normalizeAdapterToV2 preserves named-only slots and does not synthesize a default slot', () => {
  const adapter = normalizeAdapterToV2(vantAdapter);
  const cell = adapter.components.find((component) => component.name === 'VanCell');

  assert.equal(cell.slots?.default, undefined);
  assert.deepEqual(Object.keys(cell.slots).sort(), ['label', 'right-icon', 'title', 'value']);
});

test('validateAdapterV2 accepts components without an explicit default slot when intentionally omitted', () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  const result = validateAdapterV2(adapter);

  assert.equal(result.valid, true);
});

test('adapterCatalogHash is deterministic for normalized adapter data', () => {
  const first = adapterCatalogHash(normalizeAdapterToV2(antDesignVueAdapter));
  const second = adapterCatalogHash(normalizeAdapterToV2(antDesignVueAdapter));

  assert.match(first, /^sha256:/);
  assert.equal(first, second);
});

test('buildComponentMap stores reusable signatures from successful binding decisions', () => {
  const bindingReport = {
    decisions: [
      {
        semanticNode: {
          id: 'semantic-primary',
          role: 'button',
          intent: 'primary-action',
          visual: { height: 28, radius: 6, fill: '#2563eb' },
          content: { text: 'Save' },
          sourceLayerIds: ['save-button']
        },
        selected: { library: 'ant-design-vue', component: 'AButton', confidence: 0.93 },
        binding: {
          kind: 'library-component',
          library: 'ant-design-vue',
          component: 'AButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'Save' }
        },
        styleResolution: {
          themeTokensApplied: { controlHeight: 28 },
          propsApplied: { type: 'primary', size: 'small' },
          wrapperStyle: {}
        },
        fallback: false,
        reasons: ['role.button', 'intent.primary-action']
      }
    ]
  };

  const componentMap = buildComponentMap({ bindingReport });
  const entry = componentMap.entries[0];

  assert.equal(componentMap.schemaVersion, 'pixelrosetta.component-map.v1');
  assert.equal(entry.signature.role, 'button');
  assert.equal(entry.signature.intent, 'primary-action');
  assert.equal(entry.signature.visualBucket.height, 'small');
  assert.equal(entry.signature.visualBucket.fillFamily, 'primary');
  assert.equal(entry.binding.library, 'ant-design-vue');
  assert.equal(entry.binding.component, 'AButton');
  assert.equal(entry.binding.stylePolicy.themeFirst, true);
});

test('buildComponentMap preserves richer decision style policy metadata', () => {
  const bindingReport = {
    decisions: [
      {
        semanticNode: {
          id: 'semantic-primary',
          role: 'button',
          intent: 'primary-action',
          visual: { height: 28, radius: 6, fill: '#2563eb' },
          content: { text: 'Save' },
          sourceLayerIds: ['save-button']
        },
        selected: { library: 'ant-design-vue', component: 'AButton', confidence: 0.93 },
        binding: {
          kind: 'library-component',
          library: 'ant-design-vue',
          component: 'AButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'Save' },
          stylePolicy: {
            mode: 'theme-first',
            allowInlineStyle: false,
            allowSharedOverride: true,
            allowComponentOverride: true,
            blockedProperties: ['internal-padding']
          }
        },
        styleResolution: {
          themeTokensApplied: { controlHeight: 28 },
          propsApplied: { type: 'primary', size: 'small' },
          wrapperStyle: {}
        },
        fallback: false,
        reasons: ['role.button', 'intent.primary-action']
      }
    ]
  };

  const componentMap = buildComponentMap({ bindingReport });
  const stylePolicy = componentMap.entries[0].binding.stylePolicy;

  assert.equal(stylePolicy.mode, 'theme-first');
  assert.equal(stylePolicy.themeFirst, true);
  assert.equal(stylePolicy.allowComponentOverride, true);
  assert.equal(stylePolicy.allowInlineStyle, false);
  assert.deepEqual(stylePolicy.blockedProperties, ['internal-padding']);
});

test('matchBindingMemory finds a compatible previous binding for a semantic candidate', () => {
  const bindingMemory = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: [
      {
        signature: {
          role: 'button',
          intent: 'primary-action',
          visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
        },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        },
        confidence: 0.91,
        evidence: ['previous.accepted.binding']
      }
    ]
  };
  const semanticNode = {
    role: 'button',
    intent: 'primary-action',
    visual: { height: 30, radius: 6, fill: '#2563eb' }
  };
  const match = matchBindingMemory({
    semanticNode,
    candidate: { library: 'vant', component: 'VanButton' },
    bindingMemory
  });

  assert.equal(match.binding.library, 'vant');
  assert.equal(match.binding.component, 'VanButton');
});

test('matchBindingMemory does not reuse memory from a different project fingerprint', () => {
  const bindingMemory = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    projectFingerprint: 'project-old',
    entries: [
      {
        signature: {
          role: 'button',
          intent: 'primary-action',
          visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
        },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        },
        confidence: 0.91,
        evidence: ['previous.accepted.binding']
      }
    ]
  };
  const semanticNode = {
    role: 'button',
    intent: 'primary-action',
    visual: { height: 30, radius: 6, fill: '#2563eb' }
  };
  const match = matchBindingMemory({
    semanticNode,
    candidate: { library: 'vant', component: 'VanButton' },
    bindingMemory,
    projectFingerprint: 'project-new'
  });

  assert.equal(match, null);
});

test('readComponentMap parses valid maps and ignores invalid ones', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pixelrosetta-component-map-'));
  const validPath = join(dir, 'valid-map.json');
  const invalidSchemaPath = join(dir, 'invalid-schema.json');
  const malformedPath = join(dir, 'malformed.json');
  const malformedEntriesPath = join(dir, 'malformed-entries.json');
  const missingPath = join(dir, 'missing.json');
  const validMap = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    projectFingerprint: 'p',
    entries: []
  };
  const invalidMap = {
    schemaVersion: 'pixelrosetta.component-map.v0',
    entries: []
  };
  const malformedEntriesMap = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: {}
  };

  await writeFile(validPath, JSON.stringify(validMap), 'utf8');
  await writeFile(invalidSchemaPath, JSON.stringify(invalidMap), 'utf8');
  await writeFile(malformedPath, '{bad json', 'utf8');
  await writeFile(malformedEntriesPath, JSON.stringify(malformedEntriesMap), 'utf8');

  assert.deepEqual(await readComponentMap(validPath), validMap);
  assert.equal(await readComponentMap(invalidSchemaPath), null);
  assert.equal(await readComponentMap(malformedPath), null);
  assert.equal(await readComponentMap(malformedEntriesPath), null);
  assert.equal(await readComponentMap(missingPath), null);
});
