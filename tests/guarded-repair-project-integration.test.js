import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { applyGuardedRepair } from '../src/codegen/guarded-repair/apply.js';
import { createGuardedRepairPlan } from '../src/codegen/guarded-repair/create.js';
import { loadGuardedRepairEvidence } from '../src/codegen/guarded-repair/evidence.js';
import {
  GUARDED_REPAIR_LIBRARY_STYLE_IMPORTS,
  GUARDED_REPAIR_STYLE_ENTRY_IMPORTS,
  GUARDED_REPAIR_THEME_TARGET_PATH,
  assertAllowedSideEffectImport,
  assertAllowedStyleEntryPath,
  buildThemeCss,
  insertSideEffectImport,
  isProjectIntegrationSuggestionKind
} from '../src/codegen/guarded-repair/project-integration.js';

async function writeJson(file, value) {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return file;
}

test('project integration helper exposes v9.3 allowlists', () => {
  assert.equal(GUARDED_REPAIR_THEME_TARGET_PATH, 'src/styles/pixelrosetta-theme.css');
  assert.deepEqual(GUARDED_REPAIR_STYLE_ENTRY_IMPORTS, ['./styles/pixelrosetta-overrides.css', './styles/pixelrosetta-theme.css']);
  assert.deepEqual(GUARDED_REPAIR_LIBRARY_STYLE_IMPORTS, ['ant-design-vue/dist/reset.css', 'vant/lib/index.css']);
  assert.equal(isProjectIntegrationSuggestionKind('style-entry-import'), true);
  assert.equal(isProjectIntegrationSuggestionKind('theme-token-adjustment'), true);
  assert.equal(isProjectIntegrationSuggestionKind('library-style-import'), true);
  assert.equal(isProjectIntegrationSuggestionKind('component-remap'), false);
  assert.equal(assertAllowedStyleEntryPath('src/main.ts'), 'src/main.ts');
  assert.throws(() => assertAllowedStyleEntryPath('src/App.vue'), /not allowlisted/i);
  assert.equal(assertAllowedSideEffectImport('vant/lib/index.css'), 'vant/lib/index.css');
  assert.throws(() => assertAllowedSideEffectImport('https://example.com/style.css'), /not allowlisted/i);
});

test('project integration helper inserts side-effect imports once', () => {
  const source = [
    "import { createApp } from 'vue';",
    "import App from './App.vue';",
    '',
    'createApp(App).mount("#app");',
    ''
  ].join('\n');
  const first = insertSideEffectImport(source, './styles/pixelrosetta-theme.css');
  assert.equal(first.changed, true);
  assert.equal(first.diagnostics.length, 0);
  assert.match(first.code, /import '\.\/styles\/pixelrosetta-theme\.css';/);

  const second = insertSideEffectImport(first.code, './styles/pixelrosetta-theme.css');
  assert.equal(second.changed, false);
  assert.equal(second.code, first.code);
});

test('project integration helper builds safe theme css variables', () => {
  const result = buildThemeCss({
    '--van-primary-color': '#1677ff',
    '--van-button-default-height': '32px'
  });
  assert.equal(result.diagnostics.length, 0);
  assert.match(result.content, /:root \{/);
  assert.match(result.content, /--van-primary-color: #1677ff;/);

  const unsafe = buildThemeCss({ '--x': 'url(javascript:alert(1))' });
  assert.ok(unsafe.diagnostics.some((diagnostic) => diagnostic.severity === 'block'));
});

test('guarded repair evidence loads optional project integration artifacts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-3-evidence-'));
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: []
  });
  const integrationPlanFile = await writeJson(join(root, 'pixelrosetta.integration-plan.json'), {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root },
    policy: { allowProjectWrites: false, allowPackageInstall: false },
    actions: []
  });
  const projectContextFile = await writeJson(join(root, 'project-context-report.json'), {
    schemaVersion: 'pixelrosetta.project-context.v1',
    projectRoot: root,
    dependencies: { vue: '^3.5.0', vant: '^4.9.0' }
  });
  const themeDeltaReportFile = await writeJson(join(root, 'theme-delta-report.json'), {
    schemaVersion: 'pixelrosetta.theme-delta.v1',
    remainingDeltas: []
  });

  const evidence = await loadGuardedRepairEvidence({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    integrationPlanFile,
    projectContextFile,
    themeDeltaReportFile
  });

  assert.equal(evidence.integrationPlan.schemaVersion, 'pixelrosetta.integration-plan.v1');
  assert.equal(evidence.projectContext.dependencies.vant, '^4.9.0');
  assert.deepEqual(evidence.themeDeltaReport.remainingDeltas, []);
  assert.ok(evidence.source.integrationPlanHash.startsWith('sha256:'));
  assert.ok(evidence.source.projectContextHash.startsWith('sha256:'));
  assert.ok(evidence.source.themeDeltaReportHash.startsWith('sha256:'));
});

test('guarded repair plan creates style-entry import and theme css actions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-3-create-'));
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(join(root, 'src/main.ts'), "import { createApp } from 'vue';\ncreateApp({}).mount('#app');\n", 'utf8');
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [
      {
        id: 'suggestion.style-entry.1',
        kind: 'style-entry-import',
        risk: 'low',
        proposedChange: { targetPath: 'src/main.ts', importSource: './styles/pixelrosetta-overrides.css' }
      },
      {
        id: 'suggestion.theme.1',
        kind: 'theme-token-adjustment',
        risk: 'low',
        proposedChange: { cssVariables: { '--van-primary-color': '#1677ff' } }
      }
    ]
  });

  const result = await createGuardedRepairPlan({ handoffFile, qualityRepairPlanFile, projectRoot: root, outDir });
  assert.deepEqual(result.actions.map((action) => action.kind), ['style-entry-import', 'theme-css-write']);
  const importPatch = await readFile(join(outDir, 'patches/project-integration/repair.project-integration.style-entry-import.1.txt'), 'utf8');
  assert.match(importPatch, /import '\.\/styles\/pixelrosetta-overrides\.css';/);
  const themeCss = await readFile(join(outDir, 'patches/pixelrosetta-theme.css'), 'utf8');
  assert.match(themeCss, /--van-primary-color: #1677ff;/);
});

test('guarded repair plan prefers existing project theme source over unified theme override', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v18-theme-source-'));
  await mkdir(join(root, 'src/styles'), { recursive: true });
  await writeFile(join(root, 'src/main.ts'), "import { createApp } from 'vue';\nimport './styles/vant.css';\ncreateApp({}).mount('#app');\n", 'utf8');
  await writeFile(join(root, 'src/styles/vant.css'), ':root { --van-primary-color: #1989fa; }\n', 'utf8');
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const projectContextFile = await writeJson(join(root, 'project-context-report.json'), {
    schemaVersion: 'pixelrosetta.project-context.v1',
    projectRoot: root,
    projectFingerprint: 'sha256:project',
    dependencies: { vue: '^3.5.0', vant: '^4.9.0' },
    uiLibraries: [{ id: 'vant', installed: true, version: '^4.9.0' }],
    themeSources: [{
      library: 'vant',
      source: 'src/styles/vant.css',
      cssVars: { '--van-primary-color': '#1989fa' },
      confidence: 0.78,
      reasons: ['css-var.--van-primary-color'],
      diagnostics: []
    }],
    localComponents: [],
    diagnostics: []
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [
      {
        id: 'suggestion.style-entry.1',
        kind: 'style-entry-import',
        risk: 'low',
        proposedChange: { targetPath: 'src/main.ts', importSource: './styles/pixelrosetta-theme.css' }
      },
      {
        id: 'suggestion.theme.1',
        kind: 'theme-token-adjustment',
        risk: 'low',
        proposedChange: { cssVariables: { '--van-primary-color': '#1677ff' } }
      }
    ]
  });

  const result = await createGuardedRepairPlan({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    projectContextFile,
    outDir
  });

  assert.deepEqual(result.actions.map((action) => action.kind), ['theme-css-write']);
  assert.equal(result.actions[0].targetPath, 'src/styles/vant.css');
  assert.equal(result.actions[0].themeSource?.strategy, 'project-theme-source');
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.projectIntegration.styleEntryImportSuperseded'));
  const themeCss = await readFile(join(outDir, result.actions[0].contentFile), 'utf8');
  assert.match(themeCss, /--van-primary-color: #1677ff;/);
  assert.doesNotMatch(themeCss, /pixelrosetta-theme/);
});

test('guarded repair plan updates existing Ant Design Vue token source', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v19-antdv-theme-source-'));
  await mkdir(join(root, 'src/theme'), { recursive: true });
  await writeFile(join(root, 'src/main.ts'), "import { createApp } from 'vue';\nimport { theme } from './theme/antd';\ncreateApp({}).mount('#app');\n", 'utf8');
  await writeFile(join(root, 'src/theme/antd.ts'), [
    'export const theme = {',
    '  token: {',
    "    colorPrimary: '#1677ff',",
    '    controlHeight: 32',
    '  }',
    '};',
    ''
  ].join('\n'), 'utf8');
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const projectContextFile = await writeJson(join(root, 'project-context-report.json'), {
    schemaVersion: 'pixelrosetta.project-context.v1',
    projectRoot: root,
    projectFingerprint: 'sha256:project',
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' },
    uiLibraries: [{ id: 'ant-design-vue', installed: true, version: '^4.2.0' }],
    themeSources: [{
      library: 'ant-design-vue',
      source: 'src/theme/antd.ts',
      tokens: { colorPrimary: '#1677ff', controlHeight: 32 },
      confidence: 0.82,
      reasons: ['theme.token.colorPrimary'],
      diagnostics: []
    }],
    localComponents: [],
    diagnostics: []
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [{
      id: 'suggestion.theme.antd.1',
      kind: 'theme-token-adjustment',
      risk: 'low',
      proposedChange: {
        library: 'ant-design-vue',
        themeTokens: { colorPrimary: '#2563eb' }
      }
    }]
  });

  const result = await createGuardedRepairPlan({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    projectContextFile,
    outDir
  });

  assert.deepEqual(result.actions.map((action) => action.kind), ['theme-css-write']);
  assert.equal(result.actions[0].targetPath, 'src/theme/antd.ts');
  assert.equal(result.actions[0].themeSource?.library, 'ant-design-vue');
  const themeSource = await readFile(join(outDir, result.actions[0].contentFile), 'utf8');
  assert.match(themeSource, /colorPrimary: '#2563eb'/);
  assert.match(themeSource, /controlHeight: 32/);

  const applyReport = await applyGuardedRepair({
    guardedRepairPlanFile: result.planFile,
    projectRoot: root,
    acceptedRepairIds: [result.actions[0].id],
    dryRun: false
  });
  assert.equal(applyReport.status, 'pass');
  const appliedThemeSource = await readFile(join(root, 'src/theme/antd.ts'), 'utf8');
  assert.match(appliedThemeSource, /colorPrimary: '#2563eb'/);
  assert.match(appliedThemeSource, /controlHeight: 32/);
});

async function createProjectIntegrationPlanFixture(root) {
  await mkdir(join(root, 'src/styles'), { recursive: true });
  await writeFile(join(root, 'src/main.ts'), "import { createApp } from 'vue';\ncreateApp({}).mount('#app');\n", 'utf8');
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [
      {
        id: 'suggestion.style-entry.1',
        kind: 'style-entry-import',
        risk: 'low',
        proposedChange: { targetPath: 'src/main.ts', importSource: './styles/pixelrosetta-overrides.css' }
      },
      {
        id: 'suggestion.theme.1',
        kind: 'theme-token-adjustment',
        risk: 'low',
        proposedChange: { cssVariables: { '--van-primary-color': '#1677ff' } }
      }
    ]
  });
  return createGuardedRepairPlan({ handoffFile, qualityRepairPlanFile, projectRoot: root, outDir });
}

test('guarded repair apply dry-runs project integration actions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-3-apply-dry-'));
  const plan = await createProjectIntegrationPlanFixture(root);
  const report = await applyGuardedRepair({
    guardedRepairPlanFile: plan.planFile,
    projectRoot: root,
    acceptedRepairIds: plan.actions.map((action) => action.id),
    dryRun: true
  });
  assert.equal(report.status, 'pass');
  assert.equal(report.skipped.length, 2);
  const main = await readFile(join(root, 'src/main.ts'), 'utf8');
  assert.doesNotMatch(main, /pixelrosetta-overrides/);
});

test('guarded repair apply writes accepted project integration actions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-3-apply-real-'));
  const plan = await createProjectIntegrationPlanFixture(root);
  const report = await applyGuardedRepair({
    guardedRepairPlanFile: plan.planFile,
    projectRoot: root,
    acceptedRepairIds: plan.actions.map((action) => action.id),
    dryRun: false
  });
  assert.equal(report.status, 'pass');
  const main = await readFile(join(root, 'src/main.ts'), 'utf8');
  assert.match(main, /import '\.\/styles\/pixelrosetta-overrides\.css';/);
  const theme = await readFile(join(root, 'src/styles/pixelrosetta-theme.css'), 'utf8');
  assert.match(theme, /--van-primary-color: #1677ff;/);
});
