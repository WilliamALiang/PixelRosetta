import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createGuardedRepairPlan } from '../src/codegen/guarded-repair/create.js';
import {
  THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION,
  createThemeGuardedRepairPlan
} from '../src/codegen/guarded-repair/theme-suggestions.js';

async function writeJson(file, value) {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return file;
}

test('createThemeGuardedRepairPlan converts CSS variable theme compiler entries', () => {
  const plan = createThemeGuardedRepairPlan({
    themeCompilerReport: {
      schemaVersion: 'pixelrosetta.theme-compiler.v1',
      entries: [
        {
          id: 'project-theme:vant:primaryColor',
          strategy: 'project-theme',
          library: 'vant',
          property: 'primaryColor',
          path: '--van-primary-color',
          target: '#1677ff',
          reasons: ['theme-first.theme-capable']
        },
        {
          id: 'component-local-fallback:vant:height',
          strategy: 'component-local-fallback',
          path: null,
          target: null
        }
      ]
    }
  });

  assert.equal(plan.schemaVersion, 'pixelrosetta.quality-repair-plan.v1');
  assert.equal(plan.sourceSchemaVersion, THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION);
  assert.equal(plan.suggestions.length, 1);
  assert.equal(plan.suggestions[0].kind, 'theme-token-adjustment');
  assert.deepEqual(plan.suggestions[0].proposedChange.cssVariables, {
    '--van-primary-color': '#1677ff'
  });
  assert.ok(plan.diagnostics.some((entry) => entry.code === 'themeGuardedSuggestions.entryUnsupported'));
});

test('createThemeGuardedRepairPlan converts project theme token entries', () => {
  const plan = createThemeGuardedRepairPlan({
    themeCompilerReport: {
      schemaVersion: 'pixelrosetta.theme-compiler.v1',
      entries: [
        {
          id: 'project-theme:ant-design-vue:colorPrimary',
          strategy: 'project-theme',
          library: 'ant-design-vue',
          property: 'colorPrimary',
          path: 'theme.token.colorPrimary',
          target: '#2563eb',
          reasons: ['theme-first.theme-token']
        }
      ]
    }
  });

  assert.equal(plan.suggestions.length, 1);
  assert.deepEqual(plan.suggestions[0].proposedChange.themeTokens, {
    colorPrimary: '#2563eb'
  });
  assert.equal(plan.suggestions[0].proposedChange.library, 'ant-design-vue');
});

test('converted theme suggestions feed existing guarded repair theme action', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-theme-guarded-'));
  await mkdir(join(root, 'src/styles'), { recursive: true });
  await writeFile(join(root, 'src/main.ts'), "import { createApp } from 'vue';\ncreateApp({}).mount('#app');\n", 'utf8');
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlan = createThemeGuardedRepairPlan({
    themeCompilerReport: {
      schemaVersion: 'pixelrosetta.theme-compiler.v1',
      entries: [{
        id: 'project-theme:vant:primaryColor',
        strategy: 'project-theme',
        path: '--van-primary-color',
        target: '#1677ff'
      }]
    }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), qualityRepairPlan);

  const result = await createGuardedRepairPlan({ handoffFile, qualityRepairPlanFile, projectRoot: root, outDir });
  assert.equal(result.actions.length, 1);
  assert.equal(result.actions[0].kind, 'theme-css-write');
  const themeCss = await readFile(join(outDir, 'patches/pixelrosetta-theme.css'), 'utf8');
  assert.match(themeCss, /--van-primary-color: #1677ff;/);
});

test('createThemeGuardedRepairPlan reports invalid compiler artifacts without throwing', () => {
  const plan = createThemeGuardedRepairPlan({ themeCompilerReport: { schemaVersion: 'wrong' } });
  assert.equal(plan.suggestions.length, 0);
  assert.equal(plan.diagnostics[0].severity, 'block');
});
