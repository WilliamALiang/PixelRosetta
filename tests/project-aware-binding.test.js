import assert from 'node:assert/strict';
import * as fsPromises from 'node:fs/promises';
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { bindSemanticNode } from '../src/codegen/binding/engine.js';
import {
  createSharedOverridesPlan,
  createThemePatchPlan
} from '../src/codegen/binding/patch-plan.js';
import { buildProjectAdapter } from '../src/codegen/binding/project-adapter.js';
import { scanVueProject } from '../src/codegen/binding/project-scan.js';
import { normalizeBindingConfig } from '../src/codegen/binding/protocol.js';
import {
  analyzeThemeDelta,
  projectThemeForAdapter,
  resolveEffectiveTheme
} from '../src/codegen/binding/theme.js';
import { compileThemeStrategy } from '../src/codegen/binding/theme-compiler.js';

async function createVueProject() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-project-'));
  await mkdir(join(root, 'src/components'), { recursive: true });
  await mkdir(join(root, 'src/styles'), { recursive: true });
  await mkdir(join(root, 'src/theme'), { recursive: true });
  await writeFile(join(root, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.0'
    }
  }, null, 2), 'utf8');
  await writeFile(join(root, 'src/main.ts'), [
    "import { createApp } from 'vue';",
    "import Antd, { ConfigProvider } from 'ant-design-vue';",
    "import 'vant/lib/index.css';",
    "import './styles/vant.css';",
    "import { theme as antTheme } from './theme/antd';",
    'createApp({}).use(Antd).mount("#app");'
  ].join('\n'), 'utf8');
  await writeFile(join(root, 'src/theme/antd.ts'), [
    'export const theme = {',
    '  token: {',
    "    colorPrimary: '#1677ff',",
    '    controlHeight: 32',
    '  }',
    '};'
  ].join('\n'), 'utf8');
  await writeFile(join(root, 'src/styles/vant.css'), [
    ':root {',
    '  --van-primary-color: #1989fa;',
    '  --van-button-border-radius: 2px;',
    '}'
  ].join('\n'), 'utf8');
  await writeFile(join(root, 'src/components/BaseButton.vue'), [
    '<script setup lang="ts">',
    'defineOptions({ name: "BaseButton" });',
    'defineProps<{ type?: "primary" | "default"; disabled?: boolean; size?: "sm" | "md" | "lg" }>();',
    'defineSlots<{ default(): unknown; icon(): unknown }>();',
    '</script>',
    '<template><button><slot name="icon" /><slot /></button></template>'
  ].join('\n'), 'utf8');
  return root;
}

test('scanVueProject reads dependencies, entries, Vant CSS vars, and local components without executing code', async () => {
  const projectRoot = await createVueProject();
  const report = await scanVueProject({ projectRoot });

  assert.match(report.projectFingerprint, /^sha256:[0-9a-f]{64}$/);
  assert.equal(report.dependencies.vue, '^3.5.0');
  assert.equal(report.dependencies['ant-design-vue'], '^4.2.0');
  assert.equal(report.dependencies.vant, '^4.9.0');
  assert.ok(report.entryFiles.includes('src/main.ts'));
  assert.ok(report.filesRead.includes('package.json'));
  assert.ok(report.uiLibraries.some((library) => library.id === 'ant-design-vue' && library.installed));
  assert.ok(report.uiLibraries.some((library) => library.id === 'vant' && library.evidence.includes('src/main.ts')));
  assert.ok(report.themeSources.some((theme) => theme.library === 'ant-design-vue' && theme.tokens.colorPrimary === '#1677ff'));
  assert.ok(report.themeSources.some((theme) => theme.library === 'vant' && theme.cssVars['--van-primary-color'] === '#1989fa'));
  assert.ok(report.localComponents.some((component) => component.name === 'BaseButton' && component.slots.some((slot) => slot.name === 'icon')));
  for (const item of [...report.uiLibraries, ...report.themeSources, ...report.localComponents]) {
    assert.equal(typeof item.confidence, 'number');
    assert.ok(Array.isArray(item.reasons));
    assert.ok(Array.isArray(item.diagnostics));
    assert.ok(Array.isArray(item.sourceRefs));
  }
  assert.deepEqual(report.diagnostics.filter((diagnostic) => diagnostic.severity === 'error'), []);
});

test('projectThemeForAdapter uses discovered Ant Design Vue theme tokens before adapter defaults', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const projectTheme = projectThemeForAdapter({ adapter: antDesignVueAdapter, projectContext: context });
  const effective = resolveEffectiveTheme({ adapter: antDesignVueAdapter, projectTheme });
  const themeSource = context.themeSources.find((theme) => theme.library === 'ant-design-vue');

  assert.equal(projectTheme.source, 'src/theme/antd.ts');
  assert.equal(projectTheme.confidence, themeSource.confidence);
  assert.deepEqual(projectTheme.reasons, themeSource.reasons);
  assert.deepEqual(projectTheme.diagnostics, themeSource.diagnostics);
  assert.deepEqual(projectTheme.sourceRefs, themeSource.sourceRefs);
  assert.equal(effective.themeSource.projectConfig, 'src/theme/antd.ts');
  assert.equal(effective.effectiveTheme.colorPrimary, '#1677ff');
  assert.equal(effective.effectiveTheme.controlHeight, 32);
});

test('scanVueProject fingerprint is path-independent for equivalent projects and changes when binding facts change', async () => {
  const projectRootA = await createVueProject();
  const projectRootB = await createVueProject();

  const reportA = await scanVueProject({ projectRoot: projectRootA });
  const reportB = await scanVueProject({ projectRoot: projectRootB });

  assert.equal(reportA.projectFingerprint, reportB.projectFingerprint);

  await writeFile(join(projectRootB, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.1'
    }
  }, null, 2), 'utf8');

  const changedReport = await scanVueProject({ projectRoot: projectRootB });

  assert.notEqual(changedReport.projectFingerprint, reportA.projectFingerprint);
});

test('scanVueProject rejects a missing project root', async () => {
  await assert.rejects(
    () => scanVueProject({ projectRoot: join(tmpdir(), 'pixelrosetta-missing-project') }),
    /projectRoot does not exist/
  );
});

test('scanVueProject does not read symlink targets outside projectRoot', async (t) => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-project-'));
  const outsideRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-outside-project-'));
  const outsidePackage = join(outsideRoot, 'package.json');
  await writeFile(outsidePackage, JSON.stringify({
    dependencies: {
      vue: 'outside-secret',
      vant: 'outside-secret'
    }
  }), 'utf8');

  try {
    await symlink(outsidePackage, join(projectRoot, 'package.json'));
  } catch (error) {
    t.skip(`symlink unavailable on this platform: ${error.message}`);
    return;
  }

  const report = await scanVueProject({ projectRoot });

  assert.equal(report.dependencies.vue, undefined);
  assert.equal(report.dependencies.vant, undefined);
  assert.equal(report.filesRead.includes('package.json'), false);
  assert.ok(report.diagnostics.some((item) => item.code === 'project.pathEscapesRoot' && item.path === 'package.json'));
});

test('scanVueProject skips in-root symlink directory cycles', async (t) => {
  const projectRoot = await createVueProject();

  try {
    await symlink(projectRoot, join(projectRoot, 'src/components/project-cycle'), 'dir');
  } catch (error) {
    t.skip(`symlink unavailable on this platform: ${error.message}`);
    return;
  }

  const report = await scanVueProject({ projectRoot, maxFiles: 20 });

  assert.ok(report.localComponents.some((component) => component.file === 'src/components/BaseButton.vue'));
  assert.equal(report.filesRead.some((filePath) => filePath.includes('/project-cycle/')), false);
  assert.ok(report.diagnostics.some((item) => item.code === 'project.dirSymlinkSkipped' && item.path === 'src/components/project-cycle'));
});

test('scanVueProject converts unreadable file failures to diagnostics and continues', async () => {
  const projectRoot = await createVueProject();
  const readFailure = Object.assign(new Error('mock package read denied'), { code: 'EACCES' });
  const fs = {
    ...fsPromises,
    readFile: async (filePath, encoding) => {
      if (String(filePath).endsWith('package.json')) {
        throw readFailure;
      }
      return fsPromises.readFile(filePath, encoding);
    }
  };

  const report = await scanVueProject({ projectRoot, fs });

  assert.equal(report.dependencies.vue, undefined);
  assert.ok(report.entryFiles.includes('src/main.ts'));
  assert.ok(report.localComponents.some((component) => component.name === 'BaseButton'));
  assert.ok(report.diagnostics.some((item) => item.code === 'project.fileUnreadable' && item.path === 'package.json'));
});

test('scanVueProject converts unreadable directory failures to diagnostics and continues', async () => {
  const projectRoot = await createVueProject();
  const listFailure = Object.assign(new Error('mock component list denied'), { code: 'EACCES' });
  const fs = {
    ...fsPromises,
    readdir: async (dirPath, options) => {
      if (String(dirPath).endsWith('src/components')) {
        throw listFailure;
      }
      return fsPromises.readdir(dirPath, options);
    }
  };

  const report = await scanVueProject({ projectRoot, fs });

  assert.ok(report.entryFiles.includes('src/main.ts'));
  assert.equal(report.localComponents.some((component) => component.name === 'BaseButton'), false);
  assert.ok(report.diagnostics.some((item) => item.code === 'project.dirUnreadable' && item.path === 'src/components'));
});

test('buildProjectAdapter emits declarative project-local components from scan results', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const scannedButton = context.localComponents.find((component) => component.name === 'BaseButton');
  scannedButton.diagnostics = [{ code: 'project.component.note', severity: 'warning', message: 'scanner diagnostic', path: scannedButton.file }];
  scannedButton.sourceRefs = [{ path: scannedButton.file, line: 2 }];
  scannedButton.evidence = ['src/components/BaseButton.vue', 'src/main.ts'];
  const adapter = buildProjectAdapter(context);
  const button = adapter.components.find((component) => component.name === 'BaseButton');

  assert.equal(adapter.id, 'project-local');
  assert.equal(adapter.runtime, 'vue3');
  assert.equal(adapter.imports.BaseButton.source, '@/components/BaseButton.vue');
  assert.ok(button.roles.includes('button'));
  assert.equal(button.props.disabled, 'boolean');
  assert.ok(button.slots.some((slot) => slot.name === 'icon'));
  assert.deepEqual(button.evidence, scannedButton.evidence);
  assert.deepEqual(button.diagnostics, scannedButton.diagnostics);
  assert.deepEqual(button.sourceRefs, scannedButton.sourceRefs);
});

test('binding engine prefers high-confidence project-local component and preserves scanner metadata', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const scannedButton = context.localComponents.find((component) => component.name === 'BaseButton');
  scannedButton.diagnostics = [{ code: 'project.component.note', severity: 'warning', message: 'scanner diagnostic', path: scannedButton.file }];
  scannedButton.sourceRefs = [{ path: scannedButton.file, line: 2 }];
  scannedButton.evidence = ['src/components/BaseButton.vue', 'src/main.ts'];
  const projectAdapter = buildProjectAdapter(context);
  const decision = bindSemanticNode({
    semanticNode: {
      id: 'semantic-primary-submit',
      role: 'button',
      intent: 'primary-action',
      content: { text: 'Submit' },
      visual: { width: 168, height: 48, fill: '#2563eb' },
      sourceLayerIds: ['primary-submit']
    },
    adapters: [projectAdapter, antDesignVueAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'project-local', priority: 100 },
        { id: 'ant-design-vue', priority: 80 }
      ],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.selected.library, 'project-local');
  assert.equal(decision.selected.component, 'BaseButton');
  assert.deepEqual(decision.selected.evidence, scannedButton.evidence);
  assert.deepEqual(decision.selected.diagnostics, scannedButton.diagnostics);
  assert.deepEqual(decision.selected.sourceRefs, scannedButton.sourceRefs);
  assert.deepEqual(decision.candidates[0].evidence, scannedButton.evidence);
  assert.deepEqual(decision.candidates[0].diagnostics, scannedButton.diagnostics);
  assert.deepEqual(decision.candidates[0].sourceRefs, scannedButton.sourceRefs);
  assert.deepEqual(decision.binding.candidates[0].evidence, scannedButton.evidence);
  assert.deepEqual(decision.binding.candidates[0].diagnostics, scannedButton.diagnostics);
  assert.deepEqual(decision.binding.candidates[0].sourceRefs, scannedButton.sourceRefs);
  assert.equal(decision.binding.import.source, '@/components/BaseButton.vue');
});

test('projectThemeForAdapter uses discovered Vant CSS variables before adapter defaults', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const projectTheme = projectThemeForAdapter({ adapter: vantAdapter, projectContext: context });
  const effective = resolveEffectiveTheme({ adapter: vantAdapter, projectTheme });
  const themeSource = context.themeSources.find((theme) => theme.library === 'vant');

  assert.equal(projectTheme.source, 'src/styles/vant.css');
  assert.equal(projectTheme.confidence, themeSource.confidence);
  assert.deepEqual(projectTheme.reasons, themeSource.reasons);
  assert.deepEqual(projectTheme.diagnostics, themeSource.diagnostics);
  assert.deepEqual(projectTheme.sourceRefs, themeSource.sourceRefs);
  assert.equal(effective.themeSource.projectConfig, 'src/styles/vant.css');
  assert.equal(effective.effectiveTheme.primaryColor, '#1989fa');
});

test('theme patch plan is emitted before shared override plan', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const projectTheme = projectThemeForAdapter({ adapter: vantAdapter, projectContext: context });
  const effective = resolveEffectiveTheme({ adapter: vantAdapter, projectTheme });
  const delta = analyzeThemeDelta({
    adapter: vantAdapter,
    effectiveTheme: effective.effectiveTheme,
    designTokens: {
      primaryColor: '#2563eb',
      buttonBorderRadius: '4px',
      unsupportedPaddingInline: 12
    }
  });
  const themePlan = createThemePatchPlan({
    themeResults: { vant: delta },
    projectContext: context
  });
  const overridesPlan = createSharedOverridesPlan({
    bindingReport: {
      decisions: [{
        selected: { library: 'vant', component: 'VanButton' },
        styleResolution: { ignored: ['internal-padding'], wrapperStyle: { width: '168px' } },
        candidates: []
      }]
    }
  });

  const primaryColorPatch = themePlan.patches.find((patch) => patch.path === '--van-primary-color');
  assert.equal(primaryColorPatch.strategy, 'css-var');
  assert.equal(primaryColorPatch.targetFile, 'src/styles/vant.css');
  assert.equal(primaryColorPatch.suggested, '#2563eb');
  assert.ok(overridesPlan.patches.some((patch) => patch.selector === '.pr-bind-van-button'));
  assert.ok(overridesPlan.rejected.some((rejection) => rejection.property === 'internal-padding'));
});

test('patch plans preserve project-aware metadata on patches and rejections', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const themeSource = context.themeSources.find((theme) => theme.library === 'vant');
  themeSource.confidence = 0.93;
  themeSource.reasons = ['theme.cssVars.detected'];
  themeSource.diagnostics = [{ code: 'theme.note', severity: 'info', message: 'theme source diagnostic', path: themeSource.source }];
  themeSource.sourceRefs = [{ path: themeSource.source, line: 2 }];
  const delta = analyzeThemeDelta({
    adapter: vantAdapter,
    effectiveTheme: {
      primaryColor: '#1989fa',
      buttonBorderRadius: '2px'
    },
    designTokens: {
      primaryColor: '#2563eb',
      buttonBorderRadius: '4px'
    }
  });

  const themePlan = createThemePatchPlan({
    themeResults: { vant: delta },
    projectContext: context
  });
  const sharedPlan = createSharedOverridesPlan({
    bindingReport: {
      decisions: [{
        selected: {
          library: 'vant',
          component: 'VanButton',
          confidence: 0.88,
          reasons: ['role.button'],
          diagnostics: [{ code: 'binding.note', severity: 'info', message: 'binding diagnostic' }],
          sourceRefs: [{ path: 'src/components/BaseButton.vue', line: 1 }]
        },
        styleResolution: { ignored: ['internal-padding'], wrapperStyle: { width: '168px' } },
        styleStrategy: {
          decisions: [
            { strategy: 'shared-override', reasons: ['stylePolicy.allowSharedOverride'] },
            { strategy: 'manual-review', reasons: ['stylePolicy.manualReview'] }
          ]
        },
        candidates: []
      }]
    }
  });

  for (const entry of [...themePlan.patches, ...sharedPlan.patches, ...sharedPlan.rejected]) {
    assert.equal(typeof entry.confidence, 'number');
    assert.ok(Array.isArray(entry.reasons));
    assert.ok(Array.isArray(entry.diagnostics));
    assert.ok(Array.isArray(entry.sourceRefs));
  }
  const primaryColorPatch = themePlan.patches.find((patch) => patch.path === '--van-primary-color');
  assert.equal(primaryColorPatch.confidence, themeSource.confidence);
  assert.ok(primaryColorPatch.reasons.includes('theme.cssVars.detected'));
  assert.deepEqual(primaryColorPatch.diagnostics, themeSource.diagnostics);
  assert.deepEqual(primaryColorPatch.sourceRefs, themeSource.sourceRefs);
  assert.ok(sharedPlan.patches[0].reasons.includes('role.button'));
  assert.ok(sharedPlan.patches[0].reasons.includes('style-strategy.shared-override'));
  assert.ok(sharedPlan.rejected[0].reasons.includes('style-strategy.manual-review'));
  assert.deepEqual(sharedPlan.patches[0].diagnostics, sharedPlan.rejected[0].diagnostics);
  assert.deepEqual(sharedPlan.patches[0].sourceRefs, sharedPlan.rejected[0].sourceRefs);
});

test('shared override plan is report-only data and does not require projectRoot', () => {
  const bindingReport = Object.freeze({
    decisions: Object.freeze([Object.freeze({
      selected: Object.freeze({ library: 'vant', component: 'VanButton' }),
      styleResolution: Object.freeze({
        ignored: Object.freeze(['internal-padding']),
        wrapperStyle: Object.freeze({ width: '168px' })
      }),
      candidates: Object.freeze([])
    })])
  });

  const plan = createSharedOverridesPlan({ bindingReport });

  assert.equal(plan.projectRoot, undefined);
  assert.deepEqual(plan.patches[0].properties, { width: '168px' });
  assert.equal(typeof plan.patches[0].confidence, 'number');
  assert.ok(Array.isArray(plan.patches[0].reasons));
  assert.deepEqual(plan.patches[0].diagnostics, []);
  assert.deepEqual(plan.patches[0].sourceRefs, []);
  assert.deepEqual(plan.rejected[0].property, 'internal-padding');
  assert.equal(typeof plan.rejected[0].confidence, 'number');
  assert.ok(Array.isArray(plan.rejected[0].reasons));
  assert.deepEqual(plan.rejected[0].diagnostics, []);
  assert.deepEqual(plan.rejected[0].sourceRefs, []);
});

test('theme compiler report orders theme-first decisions before shared overrides', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const projectTheme = projectThemeForAdapter({ adapter: vantAdapter, projectContext: context });
  const effective = resolveEffectiveTheme({ adapter: vantAdapter, projectTheme });
  const delta = analyzeThemeDelta({
    adapter: vantAdapter,
    effectiveTheme: effective.effectiveTheme,
    designTokens: {
      primaryColor: '#2563eb',
      unsupportedPaddingInline: 12
    }
  });
  const sharedPlan = createSharedOverridesPlan({
    bindingReport: {
      decisions: [{
        selected: { library: 'vant', component: 'VanButton' },
        styleResolution: { ignored: ['internal-padding'], wrapperStyle: { width: '168px' } },
        candidates: []
      }]
    }
  });

  const report = compileThemeStrategy({
    themeResults: {
      vant: {
        ...delta,
        themeSource: { projectConfig: projectTheme.source }
      }
    },
    sharedOverridesPlan: sharedPlan
  });

  assert.equal(report.schemaVersion, 'pixelrosetta.theme-compiler.v1');
  assert.deepEqual(report.entries.map((entry) => entry.strategy), [
    'project-theme',
    'shared-override',
    'component-local-fallback',
    'component-local-fallback'
  ]);
  assert.equal(report.summary.projectThemeCount, 1);
  assert.equal(report.summary.sharedOverrideCount, 1);
  assert.equal(report.summary.componentLocalFallbackCount, 2);
});
