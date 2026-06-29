import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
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
