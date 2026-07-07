import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, mkdtemp, readdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

import {
  ADAPTER_SDK_V2_SCHEMA_VERSION,
  adapterCatalogHash,
  normalizeAdapterToV2,
  validateAdapterV2
} from '../src/codegen/binding/adapter-sdk-v2.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { applyIntegrationPlan } from '../src/codegen/integration/apply.js';
import { buildComponentMap, matchBindingMemory, readComponentMap } from '../src/codegen/integration/component-map.js';
import { fileHash, validateIntegrationPlan } from '../src/codegen/integration/validate.js';
import { writeIntegrationPack } from '../src/codegen/integration/pack.js';

async function applyTempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

async function writeApplyFixture(overrides = {}) {
  const outDir = await applyTempDir('pixelrosetta-apply-pack-');
  const projectRoot = await applyTempDir('pixelrosetta-apply-project-');
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  const patchFiles = overrides.patchFiles ?? {
    'patches/shared-overrides.generated.css': '.pr-bind-a-button {\n  height: 28px;\n}\n'
  };
  for (const [relativePath, content] of Object.entries(patchFiles)) {
    const filePath = join(outDir, relativePath);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, content, 'utf8');
  }
  const actions = overrides.actions ?? [
    {
      id: 'action.styles.shared-overrides',
      kind: 'shared-style-override',
      targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
      operation: 'write-file',
      contentFile: 'patches/shared-overrides.generated.css',
      requiresAcceptance: true,
      supported: true
    }
  ];
  const planPath = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions
  }, null, 2), 'utf8');
  return { outDir, projectRoot, planPath };
}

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

test('matchBindingMemory rejects memory without a fingerprint when current project fingerprint is known', () => {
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
    bindingMemory,
    projectFingerprint: 'project-current'
  });

  assert.equal(match, null);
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

test('writeIntegrationPack writes integration plan, component map, adapter lock, validation report, notes, and patches', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-'));
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-project-'));
  const projectContext = {
    projectRoot,
    projectFingerprint: 'sha256:project-fingerprint',
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' },
    uiLibraries: [{ id: 'ant-design-vue', version: '^4.2.0', installed: true, evidence: ['package.json'] }],
    themeSources: [{ library: 'ant-design-vue', source: 'src/theme/antd.ts', tokens: { colorPrimary: '#1677ff' }, confidence: 0.8 }],
    diagnostics: []
  };
  const bindingReport = {
    decisions: [
      {
        semanticNode: { role: 'button', intent: 'primary-action', visual: { height: 28, radius: 6, fill: '#2563eb' } },
        selected: { library: 'ant-design-vue', component: 'AButton', confidence: 0.93 },
        binding: {
          kind: 'library-component',
          library: 'ant-design-vue',
          component: 'AButton',
          props: { type: 'primary' },
          slots: { default: 'Save' }
        },
        styleResolution: { wrapperStyle: { height: '28px' }, propsApplied: { type: 'primary' } },
        fallback: false,
        reasons: ['role.button']
      }
    ]
  };
  const sharedOverridesPlan = {
    patches: [
      {
        id: 'override-a-button',
        selector: '.pr-bind-a-button',
        properties: { height: '28px' },
        component: 'AButton',
        library: 'ant-design-vue',
        confidence: 0.72,
        reasons: ['stylePolicy.allowSharedOverride'],
        diagnostics: [],
        sourceRefs: []
      }
    ],
    rejected: []
  };
  const themePatchPlan = {
    patches: [
      {
        id: 'theme-ant-design-vue-color-primary',
        library: 'ant-design-vue',
        targetFile: 'src/theme/antd.ts',
        strategy: 'theme-token',
        operation: 'set-token',
        path: 'colorPrimary',
        current: '#1677ff',
        suggested: '#2563eb',
        confidence: 0.84,
        reasons: ['design.colorPrimary'],
        diagnostics: [],
        sourceRefs: []
      }
    ],
    diagnostics: []
  };
  const result = await writeIntegrationPack({
    outDir,
    designFile: 'fixtures/normalized/home.json',
    projectContext,
    adapters: [normalizeAdapterToV2(antDesignVueAdapter)],
    bindingReport,
    themePatchPlan,
    sharedOverridesPlan,
    generatedFiles: [{ path: join(outDir, 'App.vue'), role: 'vue-sfc' }]
  });

  assert.ok(result.files.some((file) => file.role === 'integration-plan'));
  assert.ok(result.files.some((file) => file.role === 'component-map'));
  assert.ok(result.files.some((file) => file.role === 'adapter-lock'));
  assert.ok(result.files.some((file) => file.role === 'integration-validation-report'));
  assert.ok(result.files.some((file) => file.role === 'usage-notes'));

  const plan = JSON.parse(await readFile(join(outDir, 'pixelrosetta.integration-plan.json'), 'utf8'));
  const componentMap = JSON.parse(await readFile(join(outDir, 'component-map.generated.json'), 'utf8'));
  const adapterLock = JSON.parse(await readFile(join(outDir, 'adapter-lock.generated.json'), 'utf8'));
  const overrideCss = await readFile(join(outDir, 'patches/shared-overrides.generated.css'), 'utf8');
  const notes = await readFile(join(outDir, 'usage-notes.md'), 'utf8');

  assert.equal(plan.schemaVersion, 'pixelrosetta.integration-plan.v1');
  assert.equal(plan.policy.defaultMode, 'dry-run');
  assert.equal(plan.policy.allowProjectWrites, false);
  assert.ok(plan.actions.some((action) => action.kind === 'theme-patch'));
  assert.ok(plan.actions.some((action) => action.kind === 'shared-style-override' && action.contentFile === 'patches/shared-overrides.generated.css'));
  assert.equal(componentMap.schemaVersion, 'pixelrosetta.component-map.v1');
  assert.equal(componentMap.projectFingerprint, projectContext.projectFingerprint);
  assert.equal(adapterLock.adapters[0].adapterSdkVersion, 2);
  assert.match(adapterLock.adapters[0].catalogHash, /^sha256:/);
  assert.match(overrideCss, /\.pr-bind-a-button/);
  assert.match(notes, /Project Integration Pack/);
  assert.doesNotMatch(notes, /apply-plan/);
  assert.doesNotMatch(notes, /apply_integration_plan/);
  assert.ok(result.files.some((file) => file.role === 'shared-overrides-css'));
  assert.ok(result.files.some((file) => file.role === 'integration-plan'));
  assert.ok(result.files.every((file) => file.path === join(outDir, 'pixelrosetta.integration-plan.json') || resolve(file.path) === resolve(outDir) || resolve(file.path).startsWith(resolve(outDir) + sep)));
  const planArtifacts = plan.files ?? [];
  assert.ok(planArtifacts.some((item) => item.path === 'pixelrosetta.integration-plan.json'));
  assert.ok(planArtifacts.some((item) => item.path === 'patches/shared-overrides.generated.css'));
});

test('writeIntegrationPack surfaces adapter validation failures in validation report', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-invalid-'));
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-invalid-project-'));
  const result = await writeIntegrationPack({
    outDir,
    designFile: 'fixtures/normalized/home.json',
    projectContext: { projectRoot, dependencies: {}, uiLibraries: [], themeSources: [], diagnostics: [] },
    adapters: [{
      schemaVersion: ADAPTER_SDK_V2_SCHEMA_VERSION,
      adapterSdkVersion: 1,
      id: 'ant-design-vue',
      runtime: 'vue3',
      components: []
    }],
    bindingReport: { decisions: [] },
    themePatchPlan: { patches: [] },
    sharedOverridesPlan: { patches: [] },
    generatedFiles: []
  });

  const report = await readFile(join(outDir, 'integration-validation-report.json'), 'utf8');
  const parsed = JSON.parse(report);

  assert.equal(parsed.status, 'block');
  assert.ok(parsed.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.sdkVersionInvalid'));
  assert.ok(parsed.diagnostics.some((diagnostic) => diagnostic.adapterId === 'ant-design-vue'));
  assert.ok(Array.isArray(result.validationReport.diagnostics));
});

test('writeIntegrationPack keeps artifacts under outDir and away from projectRoot', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-safety-'));
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-safety-project-'));
  const appPath = join(outDir, 'App.vue');
  const result = await writeIntegrationPack({
    outDir,
    designFile: 'fixtures/normalized/home.json',
    projectContext: { projectRoot, dependencies: {}, uiLibraries: [], themeSources: [], diagnostics: [] },
    adapters: [normalizeAdapterToV2(antDesignVueAdapter)],
    bindingReport: { decisions: [] },
    themePatchPlan: { patches: [] },
    sharedOverridesPlan: { patches: [] },
    generatedFiles: [{ path: appPath, role: 'vue-sfc' }]
  });

  const normalizedOutDir = resolve(outDir);
  for (const file of result.files) {
    const filePath = resolve(file.path);
    assert.ok(filePath === normalizedOutDir || filePath.startsWith(`${normalizedOutDir}${sep}`));
    assert.ok(!filePath.startsWith(resolve(projectRoot)));
  }

  const writtenProjectEntries = await readdir(projectRoot, { recursive: true });
  assert.equal(writtenProjectEntries.length, 0);
});

test('validateIntegrationPlan blocks path escapes and unaccepted required actions', async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-project-'));
  const plan = {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.escape',
        kind: 'shared-style-override',
        targetPath: '../outside.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      },
      {
        id: 'action.not-accepted',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  };

  const report = await validateIntegrationPlan({ plan, projectRoot, acceptedActionIds: [] });

  assert.equal(report.status, 'block');
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.code === 'integration.pathEscapesProject'));
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.code === 'integration.actionNotAccepted'));
});

test('validateIntegrationPlan treats macOS temp root aliases as the same project root', async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-alias-'));
  const canonicalProjectRoot = await realpath(projectRoot);
  const plan = {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: []
  };

  const report = await validateIntegrationPlan({
    plan,
    projectRoot: canonicalProjectRoot,
    acceptedActionIds: []
  });

  assert.equal(
    report.diagnostics.some((diagnostic) => diagnostic.code === 'integration.projectRootMismatch'),
    false
  );
});

test('validateIntegrationPlan only requires acceptance for apply-supported write kinds', async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-project-'));
  const plan = {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.requires-acceptance-by-default',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        supported: true
      },
      {
        id: 'action.auto-safe',
        kind: 'theme-patch',
        targetPath: 'src/styles/autosafe.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        supported: true,
        autoSafe: true
      }
    ]
  };

  const report = await validateIntegrationPlan({ plan, projectRoot, acceptedActionIds: [] });

  assert.equal(report.status, 'block');
  const notAccepted = report.diagnostics
    .filter((diagnostic) => diagnostic.code === 'integration.actionNotAccepted')
    .map((diagnostic) => diagnostic.actionId)
    .sort();
  assert.deepEqual(notAccepted, ['action.requires-acceptance-by-default']);
  assert.ok(report.diagnostics.some((diagnostic) => (
    diagnostic.code === 'integration.actionUnsupported' &&
    diagnostic.actionId === 'action.auto-safe'
  )));
});

test('validateIntegrationPlan and applyIntegrationPlan agree to skip unsupported write-file kinds', async () => {
  const outDir = await applyTempDir('pixelrosetta-unsupported-plan-');
  const projectRoot = await applyTempDir('pixelrosetta-unsupported-project-');
  const planPath = join(outDir, 'pixelrosetta.integration-plan.json');
  const plan = {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.theme.review-only',
        kind: 'theme-patch',
        targetPath: 'src/styles/theme.css',
        operation: 'write-file',
        contentFile: 'patches/theme.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  };
  await writeFile(planPath, JSON.stringify(plan, null, 2), 'utf8');

  const validation = await validateIntegrationPlan({ plan, projectRoot, acceptedActionIds: [] });
  const applied = await applyIntegrationPlan({
    planFile: planPath,
    projectRoot,
    acceptedActionIds: [],
    outDir
  });

  assert.equal(validation.status, 'warn');
  assert.equal(validation.diagnostics.some((diagnostic) => diagnostic.code === 'integration.actionNotAccepted'), false);
  assert.ok(validation.diagnostics.some((diagnostic) => (
    diagnostic.code === 'integration.actionUnsupported' &&
    diagnostic.actionId === 'action.theme.review-only'
  )));
  assert.equal(applied.status, 'warn');
  assert.deepEqual(applied.applied, []);
  assert.deepEqual(applied.skipped, [{
    actionId: 'action.theme.review-only',
    reason: 'unsupported',
    kind: 'theme-patch'
  }]);
});

test('validateIntegrationPlan detects preflight hash mismatch', async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-hash-'));
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  const targetPath = join(projectRoot, 'src/styles/pixelrosetta.css');
  await writeFile(targetPath, '.old { color: red; }\\n', 'utf8');
  const originalHash = await fileHash(targetPath);
  await writeFile(targetPath, '.changed { color: blue; }\\n', 'utf8');
  const plan = {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true,
        preflight: { targetHash: originalHash }
      }
    ]
  };

  const report = await validateIntegrationPlan({
    plan,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides']
  });

  assert.equal(report.status, 'block');
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.code === 'integration.preflightHashMismatch'));
});

test('applyIntegrationPlan dry run reports accepted writes without mutating project', async () => {
  const { outDir, projectRoot, planPath } = await writeApplyFixture();
  const result = await applyIntegrationPlan({
    planFile: planPath,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides'],
    dryRun: true,
    outDir
  });

  assert.equal(result.status, 'pass');
  assert.equal(result.applied.length, 0);
  assert.equal(result.skipped[0].reason, 'dry-run');
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan writes only accepted supported actions under projectRoot', async () => {
  const { outDir, projectRoot, planPath } = await writeApplyFixture();
  const result = await applyIntegrationPlan({
    planFile: planPath,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides'],
    dryRun: false,
    outDir
  });

  const target = join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css');
  const css = await readFile(target, 'utf8');
  const report = JSON.parse(await readFile(join(outDir, 'pixelrosetta.apply-report.json'), 'utf8'));

  assert.equal(result.status, 'pass');
  assert.equal(result.applied[0].actionId, 'action.styles.shared-overrides');
  assert.match(css, /\.pr-bind-a-button/);
  assert.equal(report.applied[0].path, target);
});

test('applyIntegrationPlan rejects unaccepted action', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();

  await assert.rejects(
    () => applyIntegrationPlan({ planFile: planPath, projectRoot, acceptedActionIds: [] }),
    /Integration plan validation failed/
  );
});

test('applyIntegrationPlan rejects symlinked target path under projectRoot without modifying external file', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();
  const externalRoot = await applyTempDir('pixelrosetta-apply-external-');
  const externalFile = join(externalRoot, 'outside.css');
  await writeFile(externalFile, '.outside { color: red; }\n', 'utf8');
  const targetPath = join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css');
  await symlink(externalFile, targetPath);

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides']
    }),
    /symlink|preflight|target/i
  );
  assert.equal(await readFile(externalFile, 'utf8'), '.outside { color: red; }\n');
});

test('applyIntegrationPlan rejects symlinked contentFile under plan dir before writing project files', async () => {
  const { outDir, projectRoot, planPath } = await writeApplyFixture({
    patchFiles: {}
  });
  const externalRoot = await applyTempDir('pixelrosetta-apply-pack-external-');
  const externalFile = join(externalRoot, 'outside.css');
  await writeFile(externalFile, '.outside { color: orange; }\n', 'utf8');
  const linkedPatch = join(outDir, 'patches/shared-overrides.generated.css');
  await symlink(externalFile, linkedPatch);

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides']
    }),
    /symlink|preflight|content/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects mixed accepted plan before writing first action when later contentFile escapes', async () => {
  const { projectRoot, planPath } = await writeApplyFixture({
    actions: [
      {
        id: 'action.styles.one',
        kind: 'shared-style-override',
        targetPath: 'src/styles/one.css',
        operation: 'write-file',
        contentFile: 'patches/one.css',
        requiresAcceptance: true,
        supported: true
      },
      {
        id: 'action.styles.two',
        kind: 'shared-style-override',
        targetPath: 'src/styles/two.css',
        operation: 'write-file',
        contentFile: '../outside.css',
        requiresAcceptance: true,
        supported: true
      }
    ],
    patchFiles: {
      'patches/one.css': '.one { color: green; }\n'
    }
  });

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: ['action.styles.one', 'action.styles.two']
    }),
    /path escapes|preflight|content/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/one.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects symlinked projectRoot before writing target files', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();
  const projectRootAlias = `${projectRoot}-alias`;
  await symlink(projectRoot, projectRootAlias);
  const plan = JSON.parse(await readFile(planPath, 'utf8'));
  plan.project.root = projectRootAlias;
  await writeFile(planPath, JSON.stringify(plan, null, 2), 'utf8');

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot: projectRootAlias,
      acceptedActionIds: ['action.styles.shared-overrides']
    }),
    /symlink|projectRoot|preflight/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects symlinked planDir before reading content or writing project files', async () => {
  const { outDir, projectRoot } = await writeApplyFixture();
  const planDirAlias = `${outDir}-alias`;
  await symlink(outDir, planDirAlias);
  const aliasedPlanFile = join(planDirAlias, 'pixelrosetta.integration-plan.json');

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: aliasedPlanFile,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides']
    }),
    /symlink|planFile|planDir|preflight/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects symlinked ancestor of projectRoot before writing target files', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();
  const aliasBase = await applyTempDir('pixelrosetta-apply-project-ancestor-');
  const projectParentAlias = join(aliasBase, 'project-parent-link');
  await symlink(dirname(projectRoot), projectParentAlias);
  const aliasedProjectRoot = join(projectParentAlias, projectRoot.split(sep).at(-1));
  const plan = JSON.parse(await readFile(planPath, 'utf8'));
  plan.project.root = aliasedProjectRoot;
  await writeFile(planPath, JSON.stringify(plan, null, 2), 'utf8');

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot: aliasedProjectRoot,
      acceptedActionIds: ['action.styles.shared-overrides']
    }),
    /symlink|projectRoot|preflight/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects symlinked ancestor of planFile before reading content or writing project files', async () => {
  const { outDir, projectRoot } = await writeApplyFixture();
  const aliasBase = await applyTempDir('pixelrosetta-apply-plan-ancestor-');
  const planParentAlias = join(aliasBase, 'plan-parent-link');
  await symlink(dirname(outDir), planParentAlias);
  const aliasedPlanDir = join(planParentAlias, outDir.split(sep).at(-1));
  const aliasedPlanFile = join(aliasedPlanDir, 'pixelrosetta.integration-plan.json');

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: aliasedPlanFile,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides']
    }),
    /symlink|planFile|planDir|preflight/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects autoSafe supported write without acceptedActionIds and does not write', async () => {
  const { projectRoot, planPath } = await writeApplyFixture({
    actions: [
      {
        id: 'action.styles.auto-safe',
        kind: 'shared-style-override',
        targetPath: 'src/styles/auto-safe.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        supported: true,
        autoSafe: true
      }
    ]
  });

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: []
    }),
    /actionNotAccepted|accepted|validation failed/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/auto-safe.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects symlinked outDir and does not write report or project files', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();
  const reportRoot = await applyTempDir('pixelrosetta-apply-report-root-');
  const outDirAlias = `${reportRoot}-alias`;
  await symlink(reportRoot, outDirAlias);

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides'],
      outDir: outDirAlias
    }),
    /symlink|outDir|report/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
  await assert.rejects(() => readFile(join(reportRoot, 'pixelrosetta.apply-report.json'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects symlinked ancestor of outDir before writing project files', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();
  const realOutDirRoot = await applyTempDir('pixelrosetta-apply-report-parent-');
  const aliasBase = await applyTempDir('pixelrosetta-apply-report-ancestor-');
  const outDirParentAlias = join(aliasBase, 'report-parent-link');
  await symlink(dirname(realOutDirRoot), outDirParentAlias);
  const outDir = join(outDirParentAlias, realOutDirRoot.split(sep).at(-1), 'reports');

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides'],
      outDir
    }),
    /symlink|outDir|report/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan rejects symlinked apply report leaf inside outDir', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();
  const outDir = await applyTempDir('pixelrosetta-apply-report-leaf-');
  const externalRoot = await applyTempDir('pixelrosetta-apply-report-external-');
  const externalReport = join(externalRoot, 'outside-report.json');
  await writeFile(externalReport, '{"status":"external"}\n', 'utf8');
  await symlink(externalReport, join(outDir, 'pixelrosetta.apply-report.json'));

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides'],
      outDir
    }),
    /symlink|report/i
  );
  assert.equal(await readFile(externalReport, 'utf8'), '{"status":"external"}\n');
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('applyIntegrationPlan validates unsafe outDir before any project file write', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();
  const reportRoot = await applyTempDir('pixelrosetta-apply-report-order-');
  const outDirAlias = `${reportRoot}-alias`;
  await symlink(reportRoot, outDirAlias);

  await assert.rejects(
    () => applyIntegrationPlan({
      planFile: planPath,
      projectRoot,
      acceptedActionIds: ['action.styles.shared-overrides'],
      outDir: outDirAlias
    }),
    /symlink|outDir|report/i
  );
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});
