import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { test } from 'node:test';

import { generateVueUi } from '../src/codegen/vue.js';
import { RESPONSIVE_LAYOUT_SCHEMA_VERSION } from '../src/codegen/layout/responsive.js';
import { signatureForSemanticNode } from '../src/codegen/integration/component-map.js';
import { FEEDBACK_MEMORY_SCHEMA_VERSION } from '../src/codegen/memory/feedback.js';
import { exportPageSpec } from '../src/core/pipeline.js';
import { requiredIntegrationPackArtifacts, verifyIntegrationPackArtifacts } from '../scripts/smoke-agent.mjs';
import { sketchArchiveWithPageAndCutResource } from './helpers/sketch-archive.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);
const cliPath = new URL('../src/cli.js', import.meta.url);

async function applyTempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

function filePath(result, suffix) {
  return result.files.find((file) => file.path.endsWith(suffix))?.path;
}

function textNode(id, x, y, width, height, text) {
  return {
    id: `layout-${id}`,
    type: 'text',
    name: id,
    sourceLayerIds: [id],
    geometry: { x, y, width, height },
    text: {
      content: text,
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 400,
      lineHeight: 20
    },
    styles: { fills: ['#111827'] },
    children: []
  };
}

function nestedSpec() {
  return {
    metadata: { page: { name: 'Nested Vue Codegen' } },
    assets: [],
    diagnostics: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [{
        id: 'card',
        sourceLayerIds: ['card'],
        type: 'group',
        geometry: { x: 24, y: 80, width: 327, height: 120 },
        styles: { fills: ['#ffffff'], radius: 12 },
        children: [{
          id: 'card-title',
          sourceLayerIds: ['card-title'],
          type: 'text',
          geometry: { x: 40, y: 104, width: 160, height: 24 },
          styles: { fills: ['#111827'] },
          text: { content: 'Account', fontSize: 16 },
          children: []
        }]
      }]
    }
  };
}

test('generateVueUi writes source-traceable Vue SFC artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-codegen-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, { outDir });
  const appPath = filePath(result, 'App.vue');
  const reportPath = filePath(result, 'generation-report.json');

  assert.equal(result.target, 'vue');
  assert.equal(result.profile, 'absolute');
  assert.equal(appPath, join(outDir, 'App.vue'));
  assert.equal(reportPath, join(outDir, 'generation-report.json'));

  const app = await readFile(appPath, 'utf8');
  const report = JSON.parse(await readFile(reportPath, 'utf8'));

  assert.match(app, /<template>/);
  assert.match(app, /<main class="pr-page" data-source-id="artboard-home">/);
  assert.match(app, /data-source-layer-ids="primary-button"/);
  assert.match(app, /class="pr-node pr-primary-button"/);
  assert.match(app, /<style scoped>/);
  assert.match(app, /position: absolute;/);
  assert.equal(report.target, 'vue');
  assert.equal(report.profile, 'absolute');
  assert.deepEqual(report.diagnostics, []);
  assert.equal(report.responsiveCss.enabled, false);
  assert.equal(app.match(/flex-direction:/g), null);
});

test('generateVueUi absolute profile preserves nested DOM and parent-relative CSS', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-structured-'));

  const result = await generateVueUi(nestedSpec(), { outDir });
  const app = await readFile(filePath(result, 'App.vue'), 'utf8');

  assert.match(app, /data-source-id="card"[\s\S]*data-source-id="card-title"[\s\S]*<\/div>\s*<\/div>/);
  assert.match(app, /\.pr-card-title \{[\s\S]*left: 16px;[\s\S]*top: 24px;/);
});

test('generateVueUi reports oversized bitmap assets without mutating output', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-asset-report-'));
  const spec = {
    schemaVersion: '1.0.0',
    metadata: {
      source: { file: 'asset.sketch', importer: { name: 'normalized-json', version: '1.0.0' } },
      page: { id: 'page-assets', name: 'Assets' },
      canvas: { width: 390, height: 844 },
      coordinateSystem: { origin: 'top-left', units: 'px' },
      exportedAt: new Date(0).toISOString()
    },
    capabilities: {},
    tokens: {},
    assets: [
      {
        id: 'asset-hero',
        type: 'image',
        path: 'assets/hero.png',
        width: 3000,
        height: 2000,
        hash: 'sha256:hero',
        sourceLayerIds: ['hero-image']
      }
    ],
    diagnostics: [],
    layoutTree: {
      id: 'layout-root',
      type: 'frame',
      name: 'Root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 390, height: 844 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'layout-hero-image',
          type: 'image',
          name: 'Hero Image',
          sourceLayerIds: ['hero-image'],
          geometry: { x: 16, y: 24, width: 300, height: 200 },
          asset: {
            id: 'asset-hero',
            type: 'image',
            path: 'assets/hero.png',
            hash: 'sha256:hero'
          },
          children: []
        }
      ]
    },
    componentTree: { id: 'component-root', role: 'Frame', sourceLayerIds: ['root'], children: [] }
  };

  const result = await generateVueUi(spec, { outDir });
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.equal(report.assetReport.schemaVersion, 'pixelrosetta.asset-report.v1');
  assert.equal(report.assetReport.assets.length, 1);
  assert.equal(report.assetReport.assets[0].displayWidth, 300);
  assert.equal(report.assetReport.assets[0].intrinsicWidth, 3000);
  assert.equal(report.assetReport.oversized.length, 1);
  assert.equal(report.assetReport.oversized[0].sourceLayerIds[0], 'hero-image');
  assert.equal(report.assetReport.oversized[0].reason, 'intrinsic-display-ratio');
});

test('generateVueUi reports text metric decisions without mutating output', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-text-metrics-'));
  const spec = {
    layoutTree: {
      id: 'layout-root',
      type: 'frame',
      name: 'Root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 320, height: 240 },
      styles: { fills: ['#ffffff'] },
      children: [textNode('title', 24, 32, 180, 24, 'Dashboard')]
    },
    assets: []
  };

  const result = await generateVueUi(spec, { outDir });
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.equal(report.textMetrics.schemaVersion, 'pixelrosetta.text-metrics.v1');
  assert.deepEqual(report.textMetrics.decisions[0], {
    nodeId: 'layout-title',
    sourceLayerIds: ['title'],
    provider: 'sketch-css',
    fontFamily: 'Inter',
    fontSize: 14,
    lineHeight: 20,
    reason: 'fontkit-unavailable'
  });
});

test('generateVueUi preserves replacement assets as design image leaves', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-replacement-asset-'));
  const sketchPath = join(outDir, 'company.sketch');
  await writeFile(sketchPath, sketchArchiveWithPageAndCutResource());
  const spec = await exportPageSpec(sketchPath, {
    profile: 'default',
    artboardName: 'Login',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, { outDir });
  const appVue = await readFile(filePath(result, 'App.vue'), 'utf8');
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.match(appVue, /<img class="pr-node pr-asset pr-page-logo"/);
  assert.match(appVue, /src="assets\/logo-cut\.png"/);
  assert.doesNotMatch(appVue, /page-logo-vector/);
  assert.equal(report.assetPolicy.schemaVersion, 'pixelrosetta.asset-policy.v1');
  assert.equal(report.assetPolicy.decisions[0].nodeId, 'layout-page-logo');
  assert.equal(report.assetPolicy.decisions[0].decision, 'use-design-asset');
  assert.equal(report.assetPolicy.decisions[0].reason, 'replacement-resource-binding');
  assert.equal(report.assetPolicy.decisions[0].bitmapProcessing.provider, 'css-object-fit');
  assert.equal(report.assetPolicy.decisions[0].bitmapProcessing.reason, 'css-object-fit-sufficient');
});

test('generateVueUi does not restyle replacement design image leaves', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-native-asset-style-'));
  const spec = {
    metadata: { page: { width: 120, height: 80 } },
    assets: [{ id: 'asset-native-card', path: 'assets/native/card.png', type: 'image' }],
    layoutTree: {
      id: 'layout-root',
      type: 'artboard',
      name: 'Root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 120, height: 80 },
      children: [
        {
          id: 'layout-native-card',
          type: 'group',
          name: 'Native Card',
          sourceLayerIds: ['native-card'],
          geometry: { x: 8, y: 12, width: 64, height: 32 },
          styles: {
            fills: ['#ffffff'],
            borders: [{ width: 1, color: '#000000', style: 'solid' }]
          },
          asset: {
            id: 'asset-native-card',
            path: 'assets/native/card.png',
            replacement: true
          },
          children: []
        }
      ]
    },
    resourceBindings: [],
    diagnostics: []
  };

  const result = await generateVueUi(spec, { outDir });
  const appVue = await readFile(filePath(result, 'App.vue'), 'utf8');

  assert.match(appVue, /<img class="pr-node pr-asset pr-native-card"/);
  assert.doesNotMatch(appVue, /\.pr-native-card \{[^}]*background:/s);
  assert.doesNotMatch(appVue, /\.pr-native-card \{[^}]*border:/s);
});

test('generateVueUi writes responsive layout inference into generation report', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-responsive-report-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });
  spec.layoutTree.layoutHints = {
    autoLayout: {
      mode: 'stack',
      axis: 'vertical',
      spacing: 16,
      padding: { top: 24, right: 24, bottom: 24, left: 24 }
    }
  };

  const result = await generateVueUi(spec, { outDir });
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.equal(report.responsiveLayout.schemaVersion, RESPONSIVE_LAYOUT_SCHEMA_VERSION);
  assert.equal(report.responsiveLayout.root.strategy, 'flex-column');
  assert.equal(report.responsiveLayout.root.gap, 16);
  assert.ok(report.responsiveLayout.summary.flexColumnCount >= 1);
});

test('generateVueUi appends responsive CSS only when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-responsive-css-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });
  spec.layoutTree.layoutHints = {
    autoLayout: {
      mode: 'stack',
      axis: 'vertical',
      spacing: 16,
      padding: { top: 24, right: 24, bottom: 24, left: 24 }
    }
  };

  const result = await generateVueUi(spec, { outDir, responsiveCss: true });
  const app = await readFile(filePath(result, 'App.vue'), 'utf8');
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.match(app, /\.pr-page \{\n  position: relative;\n  display: flex;/);
  assert.match(app, /flex-direction: column;/);
  assert.match(app, /gap: 16px;/);
  assert.match(app, /padding: 24px 24px 24px 24px;/);
  assert.equal(report.responsiveCss.enabled, true);
  assert.ok(report.responsiveCss.blockCount > 0);
  assert.equal(report.responsiveCss.diagnostics.some((entry) => entry.code === 'responsive.css.absoluteFallback'), false);
});

test('generateVueUi writes responsive breakpoint report only when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-responsive-breakpoints-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });
  spec.layoutTree.layoutHints = {
    autoLayout: {
      mode: 'stack',
      axis: 'vertical',
      spacing: 16,
      padding: { top: 24, right: 24, bottom: 24, left: 24 }
    }
  };

  const result = await generateVueUi(spec, { outDir, responsiveBreakpoints: true });
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.equal(report.responsiveBreakpoints.schemaVersion, 'pixelrosetta.responsive-breakpoints.v1');
  assert.equal(report.responsiveBreakpoints.enabled, true);
  assert.deepEqual(report.responsiveBreakpoints.breakpoints.map((entry) => entry.id), ['mobile', 'tablet', 'desktop']);
});

test('public types expose v9.1 and v9.2 guarded repair loop', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(types, /CreateGuardedRepairPlanOptions/);
  assert.match(types, /ApplyGuardedRepairOptions/);
  assert.match(types, /createGuardedRepairPlan/);
  assert.match(types, /applyGuardedRepair/);
  assert.match(types, /componentMapFile/);
  assert.match(types, /adapterLockFile/);
  assert.match(types, /bindingReportFile/);
  assert.match(types, /integrationPackDir/);
  assert.match(types, /component-map-update/);
  assert.match(types, /integrationPlanFile/);
  assert.match(types, /projectContextFile/);
  assert.match(types, /themeDeltaReportFile/);
  assert.match(types, /style-entry-import/);
  assert.match(types, /theme-css-write/);
});

test('generateVueUi component profile writes binding and theme reports', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-component-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    componentBindingConfig: {
      componentLibraries: [
        { id: 'ant-design-vue', priority: 80 },
        { id: 'vant', priority: 60 }
      ],
      threshold: 0.82
    }
  });

  const appPath = filePath(result, 'App.vue');
  const bindingsPath = filePath(result, 'component-bindings-report.json');
  const themePath = filePath(result, 'theme-delta-report.json');
  const compositionPlanPath = filePath(result, 'composition-plan-report.json');
  const styleStrategyPath = filePath(result, 'style-strategy-report.json');

  const app = await readFile(appPath, 'utf8');
  const bindings = JSON.parse(await readFile(bindingsPath, 'utf8'));
  const theme = JSON.parse(await readFile(themePath, 'utf8'));
  const compositionPlan = JSON.parse(await readFile(compositionPlanPath, 'utf8'));
  const styleStrategy = JSON.parse(await readFile(styleStrategyPath, 'utf8'));

  assert.equal(compositionPlanPath, join(outDir, 'composition-plan-report.json'));
  assert.equal(styleStrategyPath, join(outDir, 'style-strategy-report.json'));
  assert.match(app, /import \{ Button as AButton \} from 'ant-design-vue';/);
  assert.match(app, /<AButton/);
  assert.match(app, /data-source-layer-ids="primary-button"/);
  assert.ok(bindings.decisions.some((decision) => decision.selected?.component === 'AButton'));
  assert.ok(theme.libraryFit.some((fit) => fit.library === 'ant-design-vue'));
  assert.equal(styleStrategy.schemaVersion, 'pixelrosetta.style-strategy.v1');
  assert.ok(styleStrategy.entries.length > 0);
  assert.equal(typeof styleStrategy.summary.totalEntries, 'number');
  assert.equal(compositionPlan.schemaVersion, 'pixelrosetta.composition-plan.v1');
  assert.equal(compositionPlan.source, 'layoutTree');
  assert.ok(compositionPlan.nodes.some((node) => node.sourceLayerIds.includes('primary-button')));
  assert.ok(compositionPlan.entries.some((entry) => entry.selected?.component === 'AButton'));
});

test('generateVueUi renders named Vue slots for card regions', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-card-slots-'));
  const spec = {
    schemaVersion: 'pixelrosetta.page-spec.v1',
    metadata: { source: { path: 'inline-card.json' } },
    tokens: { colors: [], typography: [], spacing: [], radius: [], shadows: [], borders: [], opacity: [] },
    diagnostics: [],
    layoutTree: {
      id: 'layout-root',
      type: 'artboard',
      name: 'Root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 360, height: 240 },
      styles: { fills: ['#ffffff'] },
      children: [{
        id: 'layout-summary-card',
        type: 'group',
        name: 'Summary Card',
        sourceLayerIds: ['summary-card'],
        geometry: { x: 24, y: 24, width: 300, height: 180 },
        styles: { fills: ['#ffffff'], radius: 8 },
        children: [
          textNode('card-title', 40, 36, 120, 24, 'Revenue'),
          textNode('card-action', 250, 36, 48, 24, 'More'),
          textNode('card-body', 40, 96, 220, 48, '42% growth')
        ]
      }]
    }
  };

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    componentBindingConfig: {
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.82
    }
  });
  const app = await readFile(filePath(result, 'App.vue'), 'utf8');
  const bindings = JSON.parse(await readFile(filePath(result, 'component-bindings-report.json'), 'utf8'));
  const cardDecision = bindings.decisions.find((decision) => decision.selected?.component === 'ACard');

  assert.ok(cardDecision);
  assert.deepEqual(cardDecision.slotAssignments.map((assignment) => assignment.slot), ['title', 'extra', 'default']);
  assert.match(app, /<ACard/);
  assert.match(app, /<template #title>Revenue<\/template>/);
  assert.match(app, /<template #extra>More<\/template>/);
  assert.match(app, />42% growth<template #extra>/);
});

async function createProjectAwareVueProject({
  includeLocalComponent = true,
  dependencyOverrides = {},
  vantPrimaryColor = '#1989fa'
} = {}) {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-target-'));
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.0',
      ...dependencyOverrides
    }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), "import Antd from 'ant-design-vue';\nimport 'vant/lib/index.css';\n", 'utf8');
  await writeFile(join(projectRoot, 'src/styles/vant.css'), `:root { --van-primary-color: ${vantPrimaryColor}; }\n`, 'utf8');
  if (includeLocalComponent) {
    await writeFile(join(projectRoot, 'src/components/BaseButton.vue'), [
      '<script setup lang="ts">',
      'defineOptions({ name: "BaseButton" });',
      'defineProps<{ type?: "primary" | "default"; disabled?: boolean }>();',
      '</script>',
      '<template><button><slot /></button></template>'
    ].join('\n'), 'utf8');
  }
  return projectRoot;
}

test('generateVueUi component profile writes project-aware binding artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-project-aware-'));
  const projectRoot = await createProjectAwareVueProject();
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    projectRoot
  });

  const contextPath = filePath(result, 'project-context-report.json');
  const adapterPath = filePath(result, 'project-component-adapter.json');
  const themePatchPath = filePath(result, 'theme-patch-plan.json');
  const overridesPath = filePath(result, 'shared-overrides-plan.json');
  const themeCompilerPath = filePath(result, 'theme-compiler-report.json');
  const bindingsPath = filePath(result, 'component-bindings-report.json');
  const styleStrategyPath = filePath(result, 'style-strategy-report.json');
  const reportPath = filePath(result, 'generation-report.json');
  const appPath = filePath(result, 'App.vue');

  assert.equal(contextPath, join(outDir, 'project-context-report.json'));
  assert.equal(adapterPath, join(outDir, 'project-component-adapter.json'));
  assert.equal(themePatchPath, join(outDir, 'theme-patch-plan.json'));
  assert.equal(overridesPath, join(outDir, 'shared-overrides-plan.json'));
  assert.equal(themeCompilerPath, join(outDir, 'theme-compiler-report.json'));
  assert.equal(styleStrategyPath, join(outDir, 'style-strategy-report.json'));
  assert.ok(
    result.files.findIndex((file) => file.path === themePatchPath) <
      result.files.findIndex((file) => file.path === overridesPath)
  );

  const context = JSON.parse(await readFile(contextPath, 'utf8'));
  const adapter = JSON.parse(await readFile(adapterPath, 'utf8'));
  const bindings = JSON.parse(await readFile(bindingsPath, 'utf8'));
  const themePlan = JSON.parse(await readFile(themePatchPath, 'utf8'));
  const sharedPlan = JSON.parse(await readFile(overridesPath, 'utf8'));
  const themeCompiler = JSON.parse(await readFile(themeCompilerPath, 'utf8'));
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  const app = await readFile(appPath, 'utf8');
  const candidateLibraries = new Set(bindings.decisions.flatMap((decision) => (
    decision.candidates ?? []
  ).map((candidate) => candidate.library)));
  const themePlanFileIndex = report.files.findIndex((file) => file.path === themePatchPath);
  const sharedPlanFileIndex = report.files.findIndex((file) => file.path === overridesPath);

  assert.equal(context.dependencies.vue, '^3.5.0');
  assert.equal(adapter.id, 'project-local');
  assert.ok(bindings.decisions.some((decision) => decision.selected?.library === 'project-local'));
  assert.ok(themePlan.patches.length > 0);
  const metadataPatch = themePlan.patches.find((patch) => patch.library === 'vant');
  assert.ok(metadataPatch);
  assert.equal(typeof metadataPatch.confidence, 'number');
  assert.ok(Array.isArray(metadataPatch.reasons));
  assert.ok(metadataPatch.reasons.length > 0);
  assert.ok(Array.isArray(metadataPatch.diagnostics));
  assert.ok(Array.isArray(metadataPatch.sourceRefs));
  assert.ok(metadataPatch.sourceRefs.length > 0);
  assert.ok(themePlanFileIndex >= 0);
  assert.ok(themePlanFileIndex < sharedPlanFileIndex);
  assert.ok(report.files.some((file) => file.role === 'style-strategy-report'));
  assert.ok(report.files.some((file) => file.role === 'theme-compiler-report'));
  assert.equal(themeCompiler.schemaVersion, 'pixelrosetta.theme-compiler.v1');
  assert.ok(themeCompiler.summary.totalEntries > 0);
  assert.ok(sharedPlan.rejected.length > 0 || sharedPlan.patches.length > 0);
  for (const entry of [...(sharedPlan.patches ?? []), ...(sharedPlan.rejected ?? [])]) {
    assert.equal(typeof entry.confidence, 'number');
    assert.ok(Array.isArray(entry.reasons));
    assert.ok(Array.isArray(entry.diagnostics));
    assert.ok(Array.isArray(entry.sourceRefs));
  }
  assert.ok(candidateLibraries.has('project-local'));
  assert.ok(candidateLibraries.has('ant-design-vue'));
  assert.ok(candidateLibraries.has('vant'));
  assert.match(app, /import \{ default as BaseButton \} from '@\/components\/BaseButton.vue';/);
  assert.match(app, /<BaseButton/);
});

test('generateVueUi omits project-aware artifacts when projectRoot is not provided', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-no-project-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, { outDir, profile: 'component' });
  const themePath = filePath(result, 'theme-delta-report.json');
  const theme = JSON.parse(await readFile(themePath, 'utf8'));

  assert.equal(filePath(result, 'project-context-report.json'), undefined);
  assert.equal(filePath(result, 'project-component-adapter.json'), undefined);
  assert.equal(filePath(result, 'theme-patch-plan.json'), undefined);
  assert.equal(filePath(result, 'shared-overrides-plan.json'), undefined);
  for (const result of Object.values(theme.themeResults)) {
    assert.equal(Object.hasOwn(result, 'effectiveTheme'), false);
    assert.equal(Object.hasOwn(result, 'themeSource'), false);
    assert.equal(Object.hasOwn(result, 'projectThemeConfidence'), false);
    assert.equal(Object.hasOwn(result, 'confidence'), false);
    assert.equal(Object.hasOwn(result, 'reasons'), false);
    assert.equal(Object.hasOwn(result, 'diagnostics'), false);
    assert.equal(Object.hasOwn(result, 'sourceRefs'), false);
  }
  for (const fit of theme.libraryFit) {
    assert.equal(Object.hasOwn(fit, 'themeSource'), false);
  }
});

test('generateVueUi writes v6 integration pack artifacts only when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-pack-'));
  const projectRoot = await createProjectAwareVueProject();
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    projectRoot,
    integrationPack: true
  });

  const planPath = filePath(result, 'pixelrosetta.integration-plan.json');
  const componentMapPath = filePath(result, 'component-map.generated.json');
  const adapterLockPath = filePath(result, 'adapter-lock.generated.json');
  const validationPath = filePath(result, 'integration-validation-report.json');
  const notesPath = filePath(result, 'usage-notes.md');

  assert.equal(planPath, join(outDir, 'pixelrosetta.integration-plan.json'));
  assert.equal(componentMapPath, join(outDir, 'component-map.generated.json'));
  assert.equal(adapterLockPath, join(outDir, 'adapter-lock.generated.json'));
  assert.equal(validationPath, join(outDir, 'integration-validation-report.json'));
  assert.equal(notesPath, join(outDir, 'usage-notes.md'));

  const plan = JSON.parse(await readFile(planPath, 'utf8'));
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.equal(plan.policy.defaultMode, 'dry-run');
  assert.equal(plan.policy.allowProjectWrites, false);
  assert.equal(report.responsiveLayout.schemaVersion, RESPONSIVE_LAYOUT_SCHEMA_VERSION);
  assert.ok(report.files.some((file) => file.role === 'integration-plan'));
});

test('generateVueUi still omits v6 integration pack when integrationPack is false', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-no-pack-'));
  const projectRoot = await createProjectAwareVueProject();
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    projectRoot
  });

  assert.equal(filePath(result, 'pixelrosetta.integration-plan.json'), undefined);
  assert.equal(filePath(result, 'component-map.generated.json'), undefined);
  assert.equal(filePath(result, 'adapter-lock.generated.json'), undefined);
  assert.equal(filePath(result, 'integration-validation-report.json'), undefined);
});

test('public types document v6 Vue integration options and reports', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(types, /componentLibraries\?: ComponentLibraryRegistration\[\]/);
  assert.match(types, /integrationPack\?: boolean/);
  assert.match(types, /bindingMemoryFile\?: string \| null/);
  assert.match(types, /projectFingerprint: string/);
  assert.match(types, /interface IntegrationPlan/);
  assert.match(types, /interface ApplyIntegrationPlanOptions/);
  assert.match(types, /interface ApplyIntegrationPlanReport/);
});

test('README documents v6 project integration pack dry-run and guarded apply', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(readme, /v6 Project Integration Pack/);
  assert.match(readme, /--integration-pack/);
  assert.match(readme, /apply-plan/);
  assert.match(readme, /apply_integration_plan/);
  assert.match(readme, /acceptedActionIds/);
  assert.match(readme, /does not modify the target project|does not mutate the target project/i);
  assert.match(readme, /never installs dependencies or executes target project code/i);
});

test('public types and README document v7 quality gate', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const publicApi = await import('pixelrosetta');

  assert.match(types, /interface EvaluateIntegrationQualityOptions/);
  assert.match(types, /interface QualityRepairPlan/);
  assert.equal(typeof publicApi.evaluateIntegrationQuality, 'function');
  assert.match(readme, /v7 Quality Gate/);
  assert.match(readme, /quality-check/);
  assert.match(readme, /evaluate_integration_quality/);
});

test('README documents v9.1 guarded repair loop and v9.2/v9.3 repair roadmap', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(readme, /v9\.1 Guarded Repair Loop/);
  assert.match(readme, /guarded-repair-plan/);
  assert.match(readme, /apply-guarded-repair/);
  assert.match(readme, /create_guarded_repair_plan/);
  assert.match(readme, /apply_guarded_repair/);
  assert.match(readme, /guardedRepair/);
  assert.match(readme, /v9\.2/);
  assert.match(readme, /component-map\.generated\.json/);
  assert.match(readme, /component-map-update/);
  assert.match(readme, /v9\.3/);
  assert.match(readme, /style-entry-import/);
  assert.match(readme, /theme-css-write/);
  assert.match(readme, /pixelrosetta-theme\.css/);
  assert.match(readme, /v10\.0 High-Fidelity Evaluation/);
  assert.match(readme, /highFidelity/);
  assert.match(readme, /read-only/i);
  assert.match(readme, /v10\.1 Component Mapping Intelligence/);
  assert.match(readme, /scoreBreakdown/);
  assert.match(readme, /ranking evidence/i);
  assert.match(readme, /v10\.2 Theme Style Strategy Resolver/);
  assert.match(readme, /style-strategy-report\.json/);
  assert.match(readme, /theme-first style/i);
  assert.match(readme, /v10\.3 Sketch Layout Hints/);
  assert.match(readme, /layoutHints/);
  assert.match(readme, /parser\/export-only/i);
  assert.match(readme, /v10\.4 Agent Workflow Packaging/);
  assert.match(readme, /workflowSummary/);
  assert.match(readme, /componentLibraries/);
  assert.match(readme, /Ant Design Vue/);
  assert.match(readme, /Vant/);
  assert.match(readme, /validate_component_adapter/);
});

test('smoke helper verifies Vue integration-pack artifacts from MCP result and disk', async () => {
  const smoke = await readFile(new URL('../scripts/smoke-agent.mjs', import.meta.url), 'utf8');
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-smoke-helper-'));
  const files = requiredIntegrationPackArtifacts.map((artifact) => ({ path: join(outDir, artifact) }));

  await writeFile(join(outDir, 'pixelrosetta.integration-plan.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    actions: [],
    files: [],
    diagnostics: []
  }), 'utf8');
  await writeFile(join(outDir, 'component-map.generated.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: []
  }), 'utf8');
  await writeFile(join(outDir, 'adapter-lock.generated.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.adapter-lock.v1',
    runtime: 'vue3',
    adapters: []
  }), 'utf8');
  await writeFile(join(outDir, 'integration-validation-report.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-validation.v1',
    status: 'pass',
    diagnostics: []
  }), 'utf8');

  const verified = await verifyIntegrationPackArtifacts({
    files,
    outDir,
    requiredArtifacts: requiredIntegrationPackArtifacts,
    label: 'test smoke'
  });

  assert.equal(verified.returnedArtifacts.length, requiredIntegrationPackArtifacts.length);
  assert.equal(verified.diskArtifacts.length, requiredIntegrationPackArtifacts.length);
  assert.deepEqual(verified.plan.actions, []);
  assert.deepEqual(verified.componentMap.entries, []);
  assert.deepEqual(verified.adapterLock.adapters, []);
  assert.equal(verified.validationReport.status, 'pass');
  assert.match(smoke, /highFidelity/);
  assert.match(smoke, /visualRegionDrift/);
  assert.match(smoke, /rankingEvidence/);
  assert.match(smoke, /styleStrategyReport/);
});

test('smoke helper rejects when MCP result lists artifacts that are missing on disk', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-smoke-helper-missing-'));

  await assert.rejects(
    () => verifyIntegrationPackArtifacts({
      files: requiredIntegrationPackArtifacts.map((artifact) => ({ path: join(outDir, artifact) })),
      outDir,
      requiredArtifacts: requiredIntegrationPackArtifacts,
      label: 'test smoke'
    }),
    /missing artifact on disk|missing artifact/i
  );
});

test('generateVueUi ignores bindingMemoryFile unless integrationPack is enabled', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-memory-off-'));
  const projectRoot = await createProjectAwareVueProject();
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const baselineResult = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    projectRoot
  });
  const baselineBindings = JSON.parse(await readFile(filePath(baselineResult, 'component-bindings-report.json'), 'utf8'));
  const baselineButton = baselineBindings.decisions.find((decision) => decision.selected?.component === 'BaseButton');
  assert.ok(baselineButton);

  const memoryPath = join(outDir, 'memory.json');
  await writeFile(memoryPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: [{
      signature: signatureForSemanticNode(baselineButton.semanticNode),
      binding: {
        library: 'ant-design-vue',
        component: 'AButton',
        props: { type: 'primary' },
        slots: { default: 'text' },
        stylePolicy: {
          themeFirst: true,
          allowSharedOverride: true,
          allowComponentOverride: false
        }
      },
      evidence: ['test-memory'],
      confidence: 0.99,
      sourceRefs: []
    }]
  }), 'utf8');

  const ignoredMemoryOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-memory-ignored-'));
  const ignoredMemoryResult = await generateVueUi(spec, {
    outDir: ignoredMemoryOutDir,
    profile: 'component',
    projectRoot,
    bindingMemoryFile: memoryPath
  });

  const ignoredBindings = JSON.parse(await readFile(filePath(ignoredMemoryResult, 'component-bindings-report.json'), 'utf8'));
  const ignoredApp = await readFile(filePath(ignoredMemoryResult, 'App.vue'), 'utf8');
  const baselineApp = await readFile(filePath(baselineResult, 'App.vue'), 'utf8');
  const ignoredButton = ignoredBindings.decisions.find((decision) => decision.semanticNode?.role === 'button');

  assert.equal(ignoredButton.selected?.library, 'project-local');
  assert.equal(ignoredButton.selected?.component, 'BaseButton');
  assert.equal(ignoredButton.selected?.memoryMatched, undefined);
  assert.equal(ignoredApp, baselineApp);
  assert.deepEqual(ignoredBindings, baselineBindings);
});

test('generateVueUi does not reuse generated binding memory across different project fingerprints', async () => {
  const specOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-memory-spec-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: specOutDir
  });
  const projectRootA = await createProjectAwareVueProject({ includeLocalComponent: false });
  const outDirA = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-memory-a-'));
  const projectARun = await generateVueUi(spec, {
    outDir: outDirA,
    profile: 'component',
    projectRoot: projectRootA,
    integrationPack: true,
    componentBindingConfig: {
      componentLibraries: [
        { id: 'vant', priority: 100 },
        { id: 'ant-design-vue', priority: 80 }
      ],
      threshold: 0.82
    }
  });
  const projectAMapPath = filePath(projectARun, 'component-map.generated.json');
  const projectAMap = JSON.parse(await readFile(projectAMapPath, 'utf8'));
  const projectABindings = JSON.parse(await readFile(filePath(projectARun, 'component-bindings-report.json'), 'utf8'));
  const projectAButton = projectABindings.decisions.find((decision) => decision.semanticNode?.role === 'button');

  assert.equal(projectAButton.selected?.library, 'vant');
  assert.equal(projectAButton.selected?.component, 'VanButton');
  assert.match(projectAMap.projectFingerprint, /^sha256:[0-9a-f]{64}$/);

  const projectRootB = await createProjectAwareVueProject({
    includeLocalComponent: false,
    dependencyOverrides: { 'project-fingerprint-marker': '^1.0.0' }
  });
  const baselineOutDirB = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-memory-b-base-'));
  const baselineRunB = await generateVueUi(spec, {
    outDir: baselineOutDirB,
    profile: 'component',
    projectRoot: projectRootB,
    integrationPack: true
  });
  const baselineBindingsB = JSON.parse(await readFile(filePath(baselineRunB, 'component-bindings-report.json'), 'utf8'));
  const baselineMapB = JSON.parse(await readFile(filePath(baselineRunB, 'component-map.generated.json'), 'utf8'));
  const baselineButtonB = baselineBindingsB.decisions.find((decision) => decision.semanticNode?.role === 'button');

  assert.equal(baselineButtonB.selected?.library, 'ant-design-vue');
  assert.equal(baselineButtonB.selected?.component, 'AButton');
  assert.notEqual(baselineMapB.projectFingerprint, projectAMap.projectFingerprint);

  const memoryOutDirB = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-memory-b-memory-'));
  const memoryRunB = await generateVueUi(spec, {
    outDir: memoryOutDirB,
    profile: 'component',
    projectRoot: projectRootB,
    integrationPack: true,
    bindingMemoryFile: projectAMapPath
  });
  const memoryBindingsB = JSON.parse(await readFile(filePath(memoryRunB, 'component-bindings-report.json'), 'utf8'));
  const memoryMapB = JSON.parse(await readFile(filePath(memoryRunB, 'component-map.generated.json'), 'utf8'));
  const memoryButtonB = memoryBindingsB.decisions.find((decision) => decision.semanticNode?.role === 'button');

  assert.equal(memoryButtonB.selected?.library, 'ant-design-vue');
  assert.equal(memoryButtonB.selected?.component, 'AButton');
  assert.equal(memoryButtonB.selected?.memoryMatched, undefined);
  assert.equal(memoryMapB.projectFingerprint, baselineMapB.projectFingerprint);
});

test('generateVueUi uses approved feedback memory only for matching project fingerprints', async () => {
  const specOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-feedback-spec-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: specOutDir
  });
  const projectRoot = await createProjectAwareVueProject({ includeLocalComponent: false });
  const baselineOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-feedback-baseline-'));
  const baselineRun = await generateVueUi(spec, {
    outDir: baselineOutDir,
    profile: 'component',
    projectRoot,
    integrationPack: true
  });
  const baselineBindings = JSON.parse(await readFile(filePath(baselineRun, 'component-bindings-report.json'), 'utf8'));
  const baselineMap = JSON.parse(await readFile(filePath(baselineRun, 'component-map.generated.json'), 'utf8'));
  const baselineButton = baselineBindings.decisions.find((decision) => decision.semanticNode?.role === 'button');
  const buttonEntry = baselineMap.entries.find((entry) => entry.signature?.role === 'button');

  assert.equal(baselineButton.selected?.library, 'ant-design-vue');
  assert.equal(baselineButton.selected?.component, 'AButton');
  assert.ok(buttonEntry);

  const feedbackMemoryFile = join(specOutDir, 'feedback-memory.json');
  await writeFile(feedbackMemoryFile, JSON.stringify({
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projects: [{
      projectFingerprint: baselineMap.projectFingerprint,
      records: [{
        id: 'feedback.button.vant.approved',
        kind: 'component-mapping',
        status: 'approved',
        signature: buttonEntry.signature,
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary' },
          slots: { default: 'text' },
          stylePolicy: {
            themeFirst: true,
            allowSharedOverride: true,
            allowComponentOverride: false
          }
        },
        evidence: ['human.accepted.vant']
      }]
    }]
  }), 'utf8');

  const feedbackOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-feedback-match-'));
  const feedbackRun = await generateVueUi(spec, {
    outDir: feedbackOutDir,
    profile: 'component',
    projectRoot,
    integrationPack: true,
    feedbackMemoryFile
  });
  const feedbackBindings = JSON.parse(await readFile(filePath(feedbackRun, 'component-bindings-report.json'), 'utf8'));
  const feedbackButton = feedbackBindings.decisions.find((decision) => decision.semanticNode?.role === 'button');

  assert.equal(feedbackButton.selected?.library, 'vant');
  assert.equal(feedbackButton.selected?.component, 'VanButton');
  assert.equal(feedbackButton.selected?.memoryMatched, true);
  assert.ok(feedbackButton.selected?.evidence?.includes('feedback-memory:feedback.button.vant.approved'));

  const staleFeedbackMemoryFile = join(specOutDir, 'feedback-memory-stale.json');
  await writeFile(staleFeedbackMemoryFile, JSON.stringify({
    schemaVersion: FEEDBACK_MEMORY_SCHEMA_VERSION,
    projects: [{
      projectFingerprint: 'project-old',
      records: [{
        id: 'feedback.button.vant.stale',
        kind: 'component-mapping',
        status: 'approved',
        signature: buttonEntry.signature,
        binding: { library: 'vant', component: 'VanButton', props: {}, slots: { default: 'text' } }
      }]
    }]
  }), 'utf8');
  const staleOutDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-feedback-stale-'));
  const staleRun = await generateVueUi(spec, {
    outDir: staleOutDir,
    profile: 'component',
    projectRoot,
    integrationPack: true,
    feedbackMemoryFile: staleFeedbackMemoryFile
  });
  const staleBindings = JSON.parse(await readFile(filePath(staleRun, 'component-bindings-report.json'), 'utf8'));
  const staleButton = staleBindings.decisions.find((decision) => decision.semanticNode?.role === 'button');

  assert.equal(staleButton.selected?.library, 'ant-design-vue');
  assert.equal(staleButton.selected?.component, 'AButton');
  assert.equal(staleButton.selected?.memoryMatched, undefined);
});

test('CLI generate supports Vue target', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-'));
  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'generate',
    fixturePath.pathname,
    '--target',
    'vue',
    '--profile',
    'default',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.target, 'vue');
  assert.ok(output.files.some((file) => file.path === join(outDir, 'App.vue')));
});

test('CLI generate passes project root to Vue project-aware generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-generate-project-root-'));
  const projectRoot = await createProjectAwareVueProject();
  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'generate',
    fixturePath.pathname,
    '--target',
    'vue',
    '--project-root',
    projectRoot,
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.target, 'vue');
  assert.equal(output.profile, 'component');
  assert.ok(output.files.some((file) => file.path === join(outDir, 'project-context-report.json')));
  assert.ok(output.files.some((file) => file.path === join(outDir, 'project-component-adapter.json')));
  assert.ok(output.files.some((file) => file.path === join(outDir, 'theme-patch-plan.json')));
  assert.ok(output.files.some((file) => file.path === join(outDir, 'shared-overrides-plan.json')));
});

test('CLI generate passes integration pack and binding memory options to Vue generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-generate-v6-pack-'));
  const projectRoot = await createProjectAwareVueProject();
  const memoryPath = join(outDir, 'memory.json');
  await writeFile(memoryPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: []
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'generate',
    fixturePath.pathname,
    '--target',
    'vue',
    '--vue-profile',
    'component',
    '--project-root',
    projectRoot,
    '--integration-pack',
    '--binding-memory-file',
    memoryPath,
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.ok(output.files.some((file) => file.path === join(outDir, 'pixelrosetta.integration-plan.json')));
  assert.ok(output.files.some((file) => file.path === join(outDir, 'component-map.generated.json')));
});

test('CLI apply-plan dry run returns apply report without writing target project', async () => {
  const outDir = await applyTempDir('pixelrosetta-cli-apply-pack-');
  const projectRoot = await applyTempDir('pixelrosetta-cli-apply-project-');
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.x { height: 28px; }\n', 'utf8');
  const planPath = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'apply-plan',
    planPath,
    '--project-root',
    projectRoot,
    '--accept',
    'action.styles.shared-overrides',
    '--dry-run',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.equal(output.status, 'pass');
  assert.equal(output.applied.length, 0);
  assert.equal(output.skipped[0].reason, 'dry-run');
});

test('CLI apply-plan rejects symlinked target path escapes', async () => {
  const outDir = await applyTempDir('pixelrosetta-cli-apply-symlink-pack-');
  const projectRoot = await applyTempDir('pixelrosetta-cli-apply-symlink-project-');
  const externalRoot = await applyTempDir('pixelrosetta-cli-apply-symlink-external-');
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.x { height: 28px; }\n', 'utf8');
  const externalFile = join(externalRoot, 'outside.css');
  await writeFile(externalFile, '.outside { color: red; }\n', 'utf8');
  await symlink(externalFile, join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'));
  const planPath = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'apply-plan',
    planPath,
    '--project-root',
    projectRoot,
    '--accept',
    'action.styles.shared-overrides',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /symlink|preflight|target/i);
  assert.equal(await readFile(externalFile, 'utf8'), '.outside { color: red; }\n');
});

test('CLI apply-plan rejects symlinked ancestor of projectRoot', async () => {
  const outDir = await applyTempDir('pixelrosetta-cli-apply-ancestor-pack-');
  const projectRoot = await applyTempDir('pixelrosetta-cli-apply-ancestor-project-');
  const aliasBase = await applyTempDir('pixelrosetta-cli-apply-ancestor-alias-');
  const projectParentAlias = join(aliasBase, 'project-parent-link');
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.x { height: 28px; }\n', 'utf8');
  await symlink(dirname(projectRoot), projectParentAlias);
  const aliasedProjectRoot = join(projectParentAlias, projectRoot.split(sep).at(-1));
  const planPath = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: aliasedProjectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'apply-plan',
    planPath,
    '--project-root',
    aliasedProjectRoot,
    '--accept',
    'action.styles.shared-overrides',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /symlink|projectRoot|preflight/i);
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('CLI apply-plan rejects symlinked outDir before project writes', async () => {
  const outDirReal = await applyTempDir('pixelrosetta-cli-apply-report-real-');
  const outDirAlias = `${outDirReal}-alias`;
  const projectRoot = await applyTempDir('pixelrosetta-cli-apply-report-project-');
  await symlink(outDirReal, outDirAlias);
  await mkdir(join(outDirReal, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDirReal, 'patches/shared-overrides.generated.css'), '.x { height: 28px; }\n', 'utf8');
  const planPath = join(outDirReal, 'pixelrosetta.integration-plan.json');
  await writeFile(planPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'apply-plan',
    planPath,
    '--project-root',
    projectRoot,
    '--accept',
    'action.styles.shared-overrides',
    '--out',
    outDirAlias
  ], { encoding: 'utf8' });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /symlink|outDir|report/i);
  await assert.rejects(() => readFile(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css'), 'utf8'), /ENOENT/);
});

test('CLI convert supports Vue component profile and binding config', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-convert-'));
  const configPath = join(outDir, 'binding-config.json');
  await writeFile(configPath, JSON.stringify({
    componentLibraries: [
      { id: 'ant-design-vue', priority: 80 },
      { id: 'vant', priority: 60 }
    ],
    threshold: 0.82
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'convert',
    fixturePath.pathname,
    '--target',
    'vue',
    '--vue-profile',
    'component',
    '--component-binding-config',
    configPath,
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(output.codegen.target, 'vue');
  assert.equal(output.codegen.profile, 'component');
  assert.ok(output.codegen.files.some((file) => file.path === join(outDir, 'component-bindings-report.json')));
});

test('CLI convert passes project root to Vue component generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-project-root-'));
  const projectRoot = await createProjectAwareVueProject();
  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'convert',
    fixturePath.pathname,
    '--target',
    'vue',
    '--vue-profile',
    'component',
    '--project-root',
    projectRoot,
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.codegen.target, 'vue');
  assert.ok(output.codegen.files.some((file) => file.path === join(outDir, 'project-context-report.json')));
});

test('CLI convert passes integration pack and binding memory options to Vue generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-v6-pack-'));
  const projectRoot = await createProjectAwareVueProject();
  const memoryPath = join(outDir, 'memory.json');
  await writeFile(memoryPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: []
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'convert',
    fixturePath.pathname,
    '--target',
    'vue',
    '--vue-profile',
    'component',
    '--project-root',
    projectRoot,
    '--integration-pack',
    '--binding-memory-file',
    memoryPath,
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.ok(output.codegen.files.some((file) => file.path === join(outDir, 'pixelrosetta.integration-plan.json')));
  assert.ok(output.codegen.files.some((file) => file.path === join(outDir, 'component-map.generated.json')));
});
