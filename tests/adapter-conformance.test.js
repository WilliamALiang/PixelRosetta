import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { normalizeAdapterToV3 } from '../src/codegen/binding/adapter-sdk-v3.js';
import {
  ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION,
  runAdapterConformance
} from '../src/codegen/binding/conformance.js';

test('runAdapterConformance accepts built-in Ant Design Vue and Vant adapters', () => {
  const report = runAdapterConformance({
    adapters: [antDesignVueAdapter, vantAdapter]
  });

  assert.equal(report.schemaVersion, ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION);
  assert.equal(report.summary.adapterCount, 2);
  assert.equal(report.summary.validCount, 2);
  assert.equal(report.summary.invalidCount, 0);
  assert.equal(report.summary.diagnosticCount, 0);
  assert.deepEqual(report.adapters.map((entry) => entry.adapterId), ['ant-design-vue', 'vant']);
  assert.ok(report.summary.roleCoverage.includes('button'));
  assert.ok(report.summary.roleCoverage.includes('modal'));
});

test('runAdapterConformance reports missing required roles', () => {
  const report = runAdapterConformance({
    adapters: [{
      id: 'tiny',
      runtime: 'vue3',
      components: [
        { name: 'TinyButton', roles: ['button'], props: {} }
      ]
    }],
    requiredRoles: ['button', 'input']
  });

  assert.equal(report.summary.validCount, 0);
  assert.equal(report.diagnostics[0].code, 'adapter.conformance.roleMissing');
  assert.equal(report.diagnostics[0].role, 'input');
});

test('runAdapterConformance reports missing required slots', () => {
  const report = runAdapterConformance({
    adapters: [normalizeAdapterToV3(antDesignVueAdapter)],
    requiredSlots: {
      AButton: ['default', 'icon']
    },
    requiredRoles: ['button']
  });

  assert.equal(report.summary.validCount, 0);
  assert.ok(report.diagnostics.some((entry) => (
    entry.code === 'adapter.conformance.slotMissing' &&
    entry.component === 'AButton' &&
    entry.slot === 'icon'
  )));
});

test('runAdapterConformance reports unsafe deep selector policies', () => {
  const unsafe = normalizeAdapterToV3({
    ...antDesignVueAdapter,
    components: [{
      ...antDesignVueAdapter.components[0],
      stylePolicy: {
        ...antDesignVueAdapter.components[0].stylePolicy,
        allowDeepSelector: true
      }
    }]
  });
  const report = runAdapterConformance({
    adapters: [unsafe],
    requiredRoles: ['button']
  });

  assert.equal(report.summary.validCount, 0);
  assert.ok(report.diagnostics.some((entry) => entry.code === 'adapter.deepSelectorPolicyRejected'));
  assert.ok(report.diagnostics.some((entry) => entry.code === 'adapter.conformance.deepSelectorAllowed'));
});

test('public docs mention adapter conformance suite', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(readme, /Adapter SDK v3 Registry/);
  assert.match(readme, /runAdapterConformance/);
  assert.match(readme, /pixelrosetta\.adapter-conformance\.v1/);
});
