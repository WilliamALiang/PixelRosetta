import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import {
  ADAPTER_SDK_V3_SCHEMA_VERSION,
  adapterRegistrySummary,
  normalizeAdapterToV3,
  validateAdapterV3
} from '../src/codegen/binding/adapter-sdk-v3.js';

function mixedLibraryAdapter() {
  return {
    id: 'mixed-vue-kit',
    displayName: 'Mixed Vue Kit',
    runtime: 'vue3',
    libraryVersionRange: 'project',
    componentLibraries: [
      { id: 'ant-design-vue', priority: 90, versionRange: '^4' },
      { id: 'vant', priority: 70, versionRange: '^4' }
    ],
    imports: {
      ...antDesignVueAdapter.imports,
      ...vantAdapter.imports
    },
    defaultTheme: {
      ...antDesignVueAdapter.defaultTheme,
      ...vantAdapter.defaultTheme
    },
    themeCapabilities: {
      tokens: antDesignVueAdapter.themeCapabilities.tokens,
      cssVars: vantAdapter.themeCapabilities.cssVars
    },
    components: [
      ...antDesignVueAdapter.components.slice(0, 2).map((component) => ({
        ...component,
        libraryId: 'ant-design-vue'
      })),
      ...vantAdapter.components.slice(0, 2).map((component) => ({
        ...component,
        libraryId: 'vant'
      }))
    ]
  };
}

test('normalizeAdapterToV3 creates a multi-library registry with capability matrix', () => {
  const adapter = normalizeAdapterToV3(mixedLibraryAdapter());

  assert.equal(adapter.schemaVersion, ADAPTER_SDK_V3_SCHEMA_VERSION);
  assert.equal(adapter.adapterSdkVersion, 3);
  assert.deepEqual(adapter.registry.componentLibraries.map((library) => library.id), ['ant-design-vue', 'vant']);
  assert.equal(adapter.registry.capabilityMatrix.AButton.libraryId, 'ant-design-vue');
  assert.ok(adapter.registry.capabilityMatrix.AButton.roles.includes('button'));
  assert.ok(adapter.registry.slotContracts.AButton.default);
  assert.equal(adapter.registry.themeSurfaces.colorPrimary.kind, 'token');
  assert.equal(adapter.registry.themeSurfaces.primaryColor.kind, 'css-var');
});

test('validateAdapterV3 accepts normalized Ant Design Vue and Vant data', () => {
  const ant = validateAdapterV3(normalizeAdapterToV3(antDesignVueAdapter));
  const vant = validateAdapterV3(normalizeAdapterToV3(vantAdapter));

  assert.equal(ant.valid, true);
  assert.equal(vant.valid, true);
});

test('validateAdapterV3 rejects singular componentLibrary metadata', () => {
  const adapter = normalizeAdapterToV3({
    ...antDesignVueAdapter,
    componentLibrary: 'ant-design-vue'
  });
  const result = validateAdapterV3(adapter);

  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.componentLibrarySingularRejected'));
});

test('validateAdapterV3 rejects executable fields and unsafe deep style policy', () => {
  const unsafe = normalizeAdapterToV3({
    ...antDesignVueAdapter,
    components: [{
      ...antDesignVueAdapter.components[0],
      transform: 'call-me',
      stylePolicy: {
        ...antDesignVueAdapter.components[0].stylePolicy,
        allowDeepSelector: true,
        blockedSelectors: []
      }
    }]
  });
  const result = validateAdapterV3(unsafe);

  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.executableFieldRejected'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.deepSelectorPolicyRejected'));
});

test('adapterRegistrySummary is deterministic and role-focused', () => {
  const summary = adapterRegistrySummary(normalizeAdapterToV3(mixedLibraryAdapter()));

  assert.deepEqual(summary, {
    schemaVersion: 'pixelrosetta.adapter-registry-summary.v1',
    adapterId: 'mixed-vue-kit',
    libraryIds: ['ant-design-vue', 'vant'],
    componentCount: 4,
    roleCoverage: ['button', 'input', 'primary-action', 'secondary-action', 'text-input'],
    themeSurfaceCount: 8,
    slotContractCount: 4
  });
});

test('public types and README document Adapter SDK v3 registry', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(types, /AdapterSdkV3/);
  assert.match(types, /AdapterRegistrySummary/);
  assert.match(readme, /v11\.1 Adapter SDK v3 Registry/);
  assert.match(readme, /Element Plus, Naive UI, or internal libraries/);
});
