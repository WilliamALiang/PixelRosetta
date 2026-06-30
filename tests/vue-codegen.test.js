import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { generateVueUi } from '../src/codegen/vue.js';
import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);
const cliPath = new URL('../src/cli.js', import.meta.url);

function filePath(result, suffix) {
  return result.files.find((file) => file.path.endsWith(suffix))?.path;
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

  const app = await readFile(appPath, 'utf8');
  const bindings = JSON.parse(await readFile(bindingsPath, 'utf8'));
  const theme = JSON.parse(await readFile(themePath, 'utf8'));

  assert.match(app, /import \{ Button as AButton \} from 'ant-design-vue';/);
  assert.match(app, /<AButton/);
  assert.match(app, /data-source-layer-ids="primary-button"/);
  assert.ok(bindings.decisions.some((decision) => decision.selected?.component === 'AButton'));
  assert.ok(theme.libraryFit.some((fit) => fit.library === 'ant-design-vue'));
});

async function createProjectAwareVueProject() {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-target-'));
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.0'
    }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), "import Antd from 'ant-design-vue';\nimport 'vant/lib/index.css';\n", 'utf8');
  await writeFile(join(projectRoot, 'src/styles/vant.css'), ':root { --van-primary-color: #1989fa; }\n', 'utf8');
  await writeFile(join(projectRoot, 'src/components/BaseButton.vue'), [
    '<script setup lang="ts">',
    'defineOptions({ name: "BaseButton" });',
    'defineProps<{ type?: "primary" | "default"; disabled?: boolean }>();',
    '</script>',
    '<template><button><slot /></button></template>'
  ].join('\n'), 'utf8');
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
  const bindingsPath = filePath(result, 'component-bindings-report.json');
  const reportPath = filePath(result, 'generation-report.json');
  const appPath = filePath(result, 'App.vue');

  assert.equal(contextPath, join(outDir, 'project-context-report.json'));
  assert.equal(adapterPath, join(outDir, 'project-component-adapter.json'));
  assert.equal(themePatchPath, join(outDir, 'theme-patch-plan.json'));
  assert.equal(overridesPath, join(outDir, 'shared-overrides-plan.json'));
  assert.ok(
    result.files.findIndex((file) => file.path === themePatchPath) <
      result.files.findIndex((file) => file.path === overridesPath)
  );

  const context = JSON.parse(await readFile(contextPath, 'utf8'));
  const adapter = JSON.parse(await readFile(adapterPath, 'utf8'));
  const bindings = JSON.parse(await readFile(bindingsPath, 'utf8'));
  const themePlan = JSON.parse(await readFile(themePatchPath, 'utf8'));
  const sharedPlan = JSON.parse(await readFile(overridesPath, 'utf8'));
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
