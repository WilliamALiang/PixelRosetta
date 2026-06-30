import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { scanVueProject } from '../src/codegen/binding/project-scan.js';

async function createVueProject() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-project-'));
  await mkdir(join(root, 'src/components'), { recursive: true });
  await mkdir(join(root, 'src/styles'), { recursive: true });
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
    'createApp({}).use(Antd).mount("#app");'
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

  assert.equal(report.dependencies.vue, '^3.5.0');
  assert.equal(report.dependencies['ant-design-vue'], '^4.2.0');
  assert.equal(report.dependencies.vant, '^4.9.0');
  assert.ok(report.entryFiles.includes('src/main.ts'));
  assert.ok(report.filesRead.includes('package.json'));
  assert.ok(report.uiLibraries.some((library) => library.id === 'ant-design-vue' && library.installed));
  assert.ok(report.uiLibraries.some((library) => library.id === 'vant' && library.evidence.includes('src/main.ts')));
  assert.ok(report.themeSources.some((theme) => theme.library === 'vant' && theme.cssVars['--van-primary-color'] === '#1989fa'));
  assert.ok(report.localComponents.some((component) => component.name === 'BaseButton' && component.slots.some((slot) => slot.name === 'icon')));
  assert.deepEqual(report.diagnostics.filter((diagnostic) => diagnostic.severity === 'error'), []);
});

test('scanVueProject rejects a missing project root', async () => {
  await assert.rejects(
    () => scanVueProject({ projectRoot: join(tmpdir(), 'pixelrosetta-missing-project') }),
    /projectRoot does not exist/
  );
});
