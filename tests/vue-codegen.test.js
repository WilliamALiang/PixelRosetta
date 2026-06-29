import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { generateVueUi } from '../src/codegen/vue.js';
import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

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
