import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION,
  runVueProjectCompatibilityMatrix
} from '../src/evaluation/project-compatibility.js';

async function tempDir(prefix) {
  return mkdtemp(join(tmpdir(), prefix));
}

async function createVueProject({ dependencies, main = '' }) {
  const projectRoot = await tempDir('pixelrosetta-project-matrix-target-');
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), main, 'utf8');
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

function buttonPageSpec() {
  return {
    schemaVersion: 'pixelrosetta.page-spec.v1',
    metadata: { source: { path: 'inline-project-matrix.json' } },
    tokens: {
      colors: [{ id: 'color-primary', value: '#1989fa', sourceLayerIds: ['primary-button'] }],
      typography: [],
      spacing: [],
      radius: [],
      shadows: [],
      borders: [],
      opacity: []
    },
    diagnostics: [],
    layoutTree: {
      id: 'layout-root',
      type: 'artboard',
      name: 'Root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 360, height: 240 },
      styles: { fills: ['#ffffff'] },
      children: [{
        id: 'layout-primary-button',
        type: 'group',
        name: 'Primary Button',
        sourceLayerIds: ['primary-button'],
        geometry: { x: 24, y: 24, width: 160, height: 44 },
        styles: { fills: ['#1989fa'], radius: 6 },
        children: [{
          id: 'layout-primary-button-label',
          type: 'text',
          name: 'Primary Button Label',
          sourceLayerIds: ['primary-button-label'],
          geometry: { x: 48, y: 35, width: 100, height: 22 },
          styles: { fills: ['#ffffff'] },
          text: {
            content: 'Continue',
            fontFamily: 'Inter',
            fontSize: 16,
            fontWeight: 600,
            lineHeight: 22
          },
          children: []
        }]
      }]
    }
  };
}

test('runVueProjectCompatibilityMatrix verifies Ant Design Vue, Vant, and mixed projects', async () => {
  const outDir = await tempDir('pixelrosetta-project-matrix-');
  const antProject = await createVueProject({
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' },
    main: "import Antd from 'ant-design-vue';\n"
  });
  const vantProject = await createVueProject({
    dependencies: { vue: '^3.5.0', vant: '^4.9.0' },
    main: "import 'vant/lib/index.css';\n"
  });
  const mixedProject = await createVueProject({
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0', vant: '^4.9.0' },
    main: "import Antd from 'ant-design-vue';\nimport 'vant/lib/index.css';\n"
  });

  const report = await runVueProjectCompatibilityMatrix({
    pageSpec: buttonPageSpec(),
    outDir,
    cases: [
      {
        id: 'ant-design-vue',
        projectRoot: antProject,
        componentBindingConfig: { componentLibraries: [{ id: 'ant-design-vue', priority: 90 }], threshold: 0.82 }
      },
      {
        id: 'vant',
        projectRoot: vantProject,
        componentBindingConfig: { componentLibraries: [{ id: 'vant', priority: 90 }], threshold: 0.82 }
      },
      {
        id: 'mixed',
        projectRoot: mixedProject,
        componentBindingConfig: {
          componentLibraries: [
            { id: 'ant-design-vue', priority: 90 },
            { id: 'vant', priority: 80 }
          ],
          threshold: 0.82
        }
      }
    ]
  });

  assert.equal(report.schemaVersion, PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION);
  assert.equal(report.status, 'pass');
  assert.equal(report.summary.caseCount, 3);
  assert.equal(report.summary.passCount, 3);
  assert.deepEqual(report.cases.map((entry) => entry.id), ['ant-design-vue', 'vant', 'mixed']);
  for (const entry of report.cases) {
    assert.equal(entry.validationStatus, 'pass');
    assert.equal(entry.artifacts.missing.length, 0);
    assert.ok(entry.bindingDecisionCount > 0);
    assert.ok(entry.selectedLibraries.length > 0);
  }
  const persisted = JSON.parse(await readFile(report.reportFile, 'utf8'));
  assert.equal(persisted.schemaVersion, PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION);
});

test('runVueProjectCompatibilityMatrix rejects unsafe or empty case ids', async () => {
  await assert.rejects(
    () => runVueProjectCompatibilityMatrix({
      pageSpec: buttonPageSpec(),
      outDir: '/tmp/pixelrosetta-project-matrix-invalid',
      cases: [{ id: '../bad', projectRoot: '/tmp' }]
    }),
    /Invalid project compatibility case id/
  );
});
