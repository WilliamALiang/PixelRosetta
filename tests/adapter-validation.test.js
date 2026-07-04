import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { normalizeAdapterToV2 } from '../src/codegen/binding/adapter-sdk-v2.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { validateComponentAdapter } from '../src/codegen/adapters/validate.js';

async function tempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

test('validateComponentAdapter passes built-in Ant Design Vue and Vant adapters', async () => {
  const antResult = await validateComponentAdapter({ adapter: normalizeAdapterToV2(antDesignVueAdapter) });
  const vantResult = await validateComponentAdapter({ adapter: normalizeAdapterToV2(vantAdapter) });

  assert.equal(antResult.report.schemaVersion, 'pixelrosetta.adapter-validation-report.v1');
  assert.equal(antResult.status, 'pass');
  assert.equal(vantResult.status, 'pass');
  assert.equal(antResult.report.dimensions.schema.score, 1);
  assert.equal(vantResult.report.dimensions.theme.score > 0.7, true);
});

test('validateComponentAdapter warns for missing semantic coverage and slot metadata', async () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  adapter.components = adapter.components.filter((component) => component.name === 'AButton');

  const result = await validateComponentAdapter({ adapter });

  assert.equal(result.status, 'warn');
  assert.ok(result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.semanticCoverageMissing'));
  assert.ok(result.report.dimensions.semantics.score < 1);
});

test('validateComponentAdapter treats explicit unsupported semantic roles as intentional coverage', async () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  adapter.components = adapter.components.filter((component) => ['AButton', 'AInput'].includes(component.name));
  adapter.unsupportedRoles = ['card', 'image', 'tag', 'list', 'tab', 'modal', 'form', 'navigation'];

  const result = await validateComponentAdapter({ adapter });

  assert.equal(result.report.dimensions.semantics.score, 1);
  assert.ok(result.report.diagnostics.some((diagnostic) => (
    diagnostic.code === 'adapterValidation.semanticCoverageUnsupported' &&
    diagnostic.role === 'modal'
  )));
  assert.equal(
    result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.semanticCoverageMissing'),
    false
  );
});

test('validateComponentAdapter rejects singular componentLibrary and unsafe override policies', async () => {
  const adapter = normalizeAdapterToV2(vantAdapter);
  adapter.componentLibrary = 'vant';
  adapter.components[0].stylePolicy.allowDeepSelector = true;

  const result = await validateComponentAdapter({ adapter });

  assert.equal(result.status, 'fail');
  assert.ok(result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.componentLibrarySingularRejected'));
  assert.ok(result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.deepSelectorAllowed'));
});

test('validateComponentAdapter rejects singular componentLibrary before adapter normalization', async () => {
  const result = await validateComponentAdapter({
    adapter: {
      protocolVersion: 'pixelrosetta.component-binding.v1',
      id: 'raw-lib',
      runtime: 'vue3',
      componentLibrary: 'raw-lib',
      defaultTheme: { colorPrimary: '#1677ff' },
      themeCapabilities: { tokens: { colorPrimary: 'theme.token.colorPrimary' } },
      components: [
        { name: 'RawButton', roles: ['button'], props: {} },
        { name: 'RawInput', roles: ['input'], props: {} },
        { name: 'RawCard', roles: ['card'], props: {} },
        { name: 'RawImage', roles: ['image'], props: {} },
        { name: 'RawTag', roles: ['tag'], props: {} }
      ]
    }
  });

  assert.equal(result.status, 'fail');
  assert.ok(result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.componentLibrarySingularRejected'));
});

test('validateComponentAdapter validates plural componentLibraries metadata', async () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  adapter.componentLibraries = [
    { id: 'ant-design-vue', priority: 90 },
    { id: 'vant', priority: 60 }
  ];
  adapter.components[0].library = 'ant-design-vue';
  adapter.components[1].sourceRefs = [{ library: 'vant', component: 'VanField' }];

  const result = await validateComponentAdapter({ adapter });

  assert.equal(result.status, 'pass');
  assert.equal(result.report.adapter.componentLibraries.length, 2);
  assert.equal(result.report.dimensions.componentLibraries.score, 1);

  const invalid = structuredClone(adapter);
  invalid.components[0].library = 'missing-library';
  const invalidResult = await validateComponentAdapter({ adapter: invalid });

  assert.equal(invalidResult.status, 'fail');
  assert.ok(invalidResult.report.diagnostics.some((diagnostic) => (
    diagnostic.code === 'adapterValidation.componentLibraryUnknown' &&
    diagnostic.component === invalid.components[0].name
  )));
});

test('validateComponentAdapter reads JSON adapter files and fixture expectations', async () => {
  const base = await tempDir('pixelrosetta-adapter-validation-');
  const fixturesDir = join(base, 'fixtures');
  const outDir = join(base, 'out');
  const adapterFile = join(base, 'adapter.json');
  await mkdir(fixturesDir, { recursive: true });
  await writeFile(adapterFile, JSON.stringify(normalizeAdapterToV2(antDesignVueAdapter), null, 2), 'utf8');
  await writeFile(join(fixturesDir, 'button.json'), JSON.stringify({
    name: 'button',
    intent: { role: 'button', intent: 'primary-action' },
    expected: { component: 'AButton', slot: 'default', themeToken: 'colorPrimary', fallback: false }
  }, null, 2), 'utf8');

  const result = await validateComponentAdapter({ adapterFile, fixturesDir, outDir });

  assert.match(result.reportFile, /pixelrosetta\.adapter-validation-report\.json$/);
  assert.equal(result.status, 'pass');
  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  assert.equal(report.dimensions.fixtures.score, 1);
});
