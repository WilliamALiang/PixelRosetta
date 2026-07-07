# PixelRosetta v9.3 Project Integration Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Build the v9.3 guarded project integration repair flow that applies explicitly accepted style entry imports, PixelRosetta theme CSS, and component-library style imports without running or rewriting the target project.

**Architecture:** Extend v9.1/v9.2 guarded repair with a project integration repair helper that creates deterministic actions from v7/v8 evidence and applies only allowlisted project wiring changes. The implementation keeps theme-first behavior ahead of shared overrides: existing project/library theme settings are read as evidence, theme CSS variables are produced when supported, and shared override wiring remains separate.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, deterministic JSON artifacts, existing PixelRosetta artifact helpers, no runtime network access, no dependency installation, no target-project execution.

## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v9.3 guarded project integration repair helpers, evidence loading,
plan creation, apply support, CLI/MCP/type public surfaces, README guidance, and
agent smoke coverage. The final public surface exposes optional
`integrationPlanFile`, `projectContextFile`, and `themeDeltaReportFile`
evidence inputs and produces accepted `style-entry-import`,
`library-style-import`, and `theme-css-write` actions without running or
rewriting the target project.

Verification completed:

- `pnpm exec node --test tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js` passed 65/65.
- `pnpm exec node --test tests/guarded-repair-project-integration.test.js tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js` passed 22/22.
- `pnpm exec node scripts/smoke-agent.mjs` passed with non-empty v9.2 component-map and v9.3 project-integration repair ids.
- `pnpm test` passed 320/320.
- `git diff --check HEAD` passed.
- Safety scans for singular `componentLibrary`, install/execution/delete text,
  deep selectors, and v9.3 action names produced only expected hits in
  validators, tests, docs, guarded-repair implementation, and command names.

## Global Constraints

- v9.3 never runs Vite, package managers, browser automation, target-project tests, or generated Vue code.
- v9.3 never installs dependencies.
- v9.3 never edits business Vue components.
- v9.3 never changes `package.json`, lockfiles, Vite config, route files, store files, or generated Vue SFCs.
- v9.3 apply must require explicit `acceptedRepairIds` before any target-project write.
- v9.3 real apply may write only allowlisted project wiring files under `projectRoot`.
- v9.3 allowlisted style entry files are `src/main.ts`, `src/main.js`, `src/main.tsx`, and `src/main.jsx`.
- v9.3 allowlisted PixelRosetta CSS files are `src/styles/pixelrosetta-overrides.css` and `src/styles/pixelrosetta-theme.css`.
- v9.3 allowlisted side-effect imports are `./styles/pixelrosetta-overrides.css`, `./styles/pixelrosetta-theme.css`, `ant-design-vue/dist/reset.css`, and `vant/lib/index.css`.
- v9.3 must reject path traversal, symlink escapes, unsupported style entries, duplicate conflicting imports, dependency installation text, project execution text, destructive command text, deep selectors, and remote imports.
- v9.3 must prefer project/library theme evidence before producing shared override or import actions.
- Existing v5-v9.2 CLI, MCP, and programmatic flows remain backward compatible.

---

## File Structure

- Create `src/codegen/guarded-repair/project-integration.js`: project integration constants, suggestion kind helpers, import insertion helpers, theme CSS generation, action builders, and action validators.
- Modify `src/codegen/guarded-repair/schema.js`: export allowlisted project wiring constants and shared unsafe text validation helper if needed by both CSS and project integration code.
- Modify `src/codegen/guarded-repair/evidence.js`: load optional `integrationPlanFile`, `projectContextFile`, and `themeDeltaReportFile` evidence with hashes and diagnostics.
- Modify `src/codegen/guarded-repair/create.js`: convert low-risk project integration suggestions into `style-entry-import`, `theme-css-write`, and `library-style-import` actions.
- Modify `src/codegen/guarded-repair/apply.js`: preflight and apply accepted project integration actions all-or-nothing.
- Modify `src/cli.js`: add `--integration-plan`, `--project-context`, and `--theme-delta-report` to `guarded-repair-plan`; keep `--integration-pack-dir` from v9.2 for component-map applies.
- Modify `src/mcp/tools.js`: expose v9.3 optional fields on guarded repair plan creation.
- Modify `src/types.d.ts`: add v9.3 option and action types.
- Modify `README.md`: document v9.3 project integration repair and theme-first precedence.
- Modify `scripts/smoke-agent.mjs`: include dry-run style entry import and theme CSS write actions.
- Create `tests/guarded-repair-project-integration.test.js`: helper tests, plan creation tests, apply tests, and safety rejection tests.
- Modify `tests/cli.test.js`, `tests/mcp.test.js`, and `tests/vue-codegen.test.js` for public surface and docs coverage.

---

### Task 1: Project Integration Repair Helpers

**Files:**
- Create: `src/codegen/guarded-repair/project-integration.js`
- Test: `tests/guarded-repair-project-integration.test.js`

**Interfaces:**
- Consumes:
  - `validateCssPatchContent(content)` from `src/codegen/guarded-repair/schema.js`
  - `guardedRepairDiagnostic(code, severity, message, details = {})` from `src/codegen/guarded-repair/schema.js`
- Produces:
  - `GUARDED_REPAIR_THEME_TARGET_PATH = 'src/styles/pixelrosetta-theme.css'`
  - `GUARDED_REPAIR_STYLE_ENTRY_IMPORTS = ['./styles/pixelrosetta-overrides.css', './styles/pixelrosetta-theme.css']`
  - `GUARDED_REPAIR_LIBRARY_STYLE_IMPORTS = ['ant-design-vue/dist/reset.css', 'vant/lib/index.css']`
  - `isProjectIntegrationSuggestionKind(kind): boolean`
  - `assertAllowedStyleEntryPath(targetPath): string`
  - `assertAllowedSideEffectImport(source): string`
  - `insertSideEffectImport(sourceText, importSource): { code, changed, diagnostics }`
  - `buildThemeCss(variables): { content, diagnostics }`
  - `buildProjectIntegrationAction({ suggestion, index, evidence }): { action, diagnostics }`

- [x] **Step 1: Write failing helper tests**

Create `tests/guarded-repair-project-integration.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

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
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/guarded-repair/project-integration.js`.

- [x] **Step 3: Implement project integration helpers**

Create `src/codegen/guarded-repair/project-integration.js` with exact allowlists. `insertSideEffectImport` must insert after the last leading import statement and return unchanged code when the import already exists. `buildThemeCss` must sort variable names and wrap them in:

```css
/* PixelRosetta guarded theme repair */
:root {
  --example-token: value;
}
```

Only CSS custom property names matching `/^--[a-z0-9-]+$/i` are accepted.

- [x] **Step 4: Run helper tests**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js
```

Expected: PASS with 3 tests.

- [x] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/project-integration.js tests/guarded-repair-project-integration.test.js
git commit -m "feat: add project integration repair helpers"
```

---

### Task 2: Evidence Loading For Project Integration Repair

**Files:**
- Modify: `src/codegen/guarded-repair/evidence.js`
- Modify: `tests/guarded-repair-project-integration.test.js`

**Interfaces:**
- Consumes:
  - `integrationPlanFile?: string`
  - `projectContextFile?: string`
  - `themeDeltaReportFile?: string`
- Produces:
  - `loadGuardedRepairEvidence(options)` result gains `integrationPlan`, `projectContext`, `themeDeltaReport`, and source hashes `integrationPlanHash`, `projectContextHash`, `themeDeltaReportHash`.

- [x] **Step 1: Add failing evidence tests**

Append:

```js
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { loadGuardedRepairEvidence } from '../src/codegen/guarded-repair/evidence.js';

async function writeJson(file, value) {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return file;
}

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
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js
```

Expected: FAIL because project integration artifacts are not exposed on evidence.

- [x] **Step 3: Extend evidence loading**

Add optional parameters to `loadGuardedRepairEvidence`:

```js
integrationPlanFile = null,
projectContextFile = null,
themeDeltaReportFile = null
```

Read each optional artifact with `readJsonArtifact`. Validate only schema and basic object shape:

```js
integrationPlan.schemaVersion === 'pixelrosetta.integration-plan.v1'
projectContext && typeof projectContext === 'object'
themeDeltaReport && typeof themeDeltaReport === 'object'
```

Invalid optional artifacts add `warn` diagnostics and do not block CSS-only or component-map-only flows.

- [x] **Step 4: Run evidence tests and regression**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js
```

Expected: PASS for v9.1, v9.2, and v9.3 evidence paths.

- [x] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/evidence.js tests/guarded-repair-project-integration.test.js
git commit -m "feat: load project integration repair evidence"
```

---

### Task 3: Project Integration Actions In Plan Creation

**Files:**
- Modify: `src/codegen/guarded-repair/create.js`
- Modify: `tests/guarded-repair-project-integration.test.js`

**Interfaces:**
- Consumes:
  - Task 1 `buildProjectIntegrationAction`
  - Task 2 project integration evidence
- Produces:
  - `style-entry-import` action with `targetPath`, `importSource`, and `contentFile`
  - `theme-css-write` action with `targetPath = 'src/styles/pixelrosetta-theme.css'` and `contentFile`
  - `library-style-import` action with `targetPath`, `importSource`, and `contentFile`

- [x] **Step 1: Add failing plan creation test**

Append:

```js
import { mkdir, readFile } from 'node:fs/promises';

import { createGuardedRepairPlan } from '../src/codegen/guarded-repair/create.js';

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
  const themeCss = await readFile(join(outDir, 'patches/pixelrosetta-theme.css'), 'utf8');
  assert.match(themeCss, /--van-primary-color: #1677ff;/);
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js
```

Expected: FAIL because v9.3 suggestion kinds are still unsupported.

- [x] **Step 3: Extend plan creation**

In `src/codegen/guarded-repair/create.js`, handle `style-entry-import`, `library-style-import`, and `theme-token-adjustment` after v9.2 component-map handling. For import actions, write a proposed full file patch under `patches/project-integration/<safe-action-id>.txt`. For theme actions, write `patches/pixelrosetta-theme.css`. Keep unsupported action behavior for medium/high risk suggestions.

- [x] **Step 4: Run plan creation tests and regression**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js
```

Expected: PASS with v9.3 actions and existing v9.1/v9.2 behaviors intact.

- [x] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/create.js tests/guarded-repair-project-integration.test.js
git commit -m "feat: create project integration repair plans"
```

---

### Task 4: Accepted Apply For Project Wiring Files

**Files:**
- Modify: `src/codegen/guarded-repair/apply.js`
- Modify: `tests/guarded-repair-project-integration.test.js`

**Interfaces:**
- Consumes:
  - `style-entry-import`, `library-style-import`, and `theme-css-write` actions from Task 3
- Produces:
  - Dry run reports include skipped project integration writes.
  - Real apply writes accepted changes to allowlisted files under `projectRoot`.

- [x] **Step 1: Add failing apply tests**

Append:

```js
import { applyGuardedRepair } from '../src/codegen/guarded-repair/apply.js';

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
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js
```

Expected: FAIL because `applyGuardedRepair` does not apply v9.3 project integration actions.

- [x] **Step 3: Extend guarded apply**

Add preflight handlers for:

```js
style-entry-import
library-style-import
theme-css-write
```

Preflight all accepted actions before writing any file. For imports, recompute `insertSideEffectImport` against current target file content during preflight. For theme CSS, validate content with `validateCssPatchContent`. Reject unsupported action kinds before any write is performed.

- [x] **Step 4: Run apply tests and full guarded repair regression**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js
```

Expected: PASS with v9.1 CSS, v9.2 component-map, and v9.3 project integration apply paths covered.

- [x] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/apply.js tests/guarded-repair-project-integration.test.js
git commit -m "feat: apply project integration repair plans"
```

---

### Task 5: Public Surfaces, Docs, Smoke, And v9 Final Verification

**Files:**
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Modify: `tests/cli.test.js`
- Modify: `tests/mcp.test.js`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - `createGuardedRepairPlan({ integrationPlanFile, projectContextFile, themeDeltaReportFile })`
  - `applyGuardedRepair(...)` v9.3 action support
- Produces:
  - CLI flags:
    - `guarded-repair-plan --integration-plan <file> --project-context <file> --theme-delta-report <file>`
  - MCP fields:
    - `integrationPlanFile`, `projectContextFile`, `themeDeltaReportFile`

- [x] **Step 1: Add failing public surface tests**

Add CLI tests that call:

```js
await runCli([
  'guarded-repair-plan',
  '--handoff', handoffFile,
  '--quality-repair-plan', qualityRepairPlanFile,
  '--project-root', root,
  '--integration-plan', integrationPlanFile,
  '--project-context', projectContextFile,
  '--theme-delta-report', themeDeltaReportFile,
  '--out-dir', outDir
]);
```

Add MCP schema assertions for `integrationPlanFile`, `projectContextFile`, and `themeDeltaReportFile`.

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js
```

Expected: FAIL because the new fields are absent from CLI/MCP/docs.

- [x] **Step 3: Wire CLI, MCP, and TypeScript declarations**

Pass v9.3 optional files through CLI and MCP without changing existing v9.1/v9.2 field names. Extend guarded repair declarations with:

```ts
integrationPlanFile?: string | null;
projectContextFile?: string | null;
themeDeltaReportFile?: string | null;
```

Add union action kinds:

```ts
'style-entry-import' | 'library-style-import' | 'theme-css-write'
```

- [x] **Step 4: Update README and smoke**

Document that v9.3 applies only allowlisted project wiring with explicit accepted ids. Update `scripts/smoke-agent.mjs` so smoke performs a dry-run style entry import and theme CSS write after v9.2 component-map dry-run.

- [x] **Step 5: Run final v9 verification**

Run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js
pnpm test
pnpm exec node scripts/smoke-agent.mjs
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|style-entry-import|theme-css-write|library-style-import" src/codegen src/mcp tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v9-3-project-integration-repair.md
```

Expected: all tests pass, smoke reports v9.1 guarded CSS repair, v9.2 component-map repair, and v9.3 project integration dry-runs, diff check is clean, `componentLibrary` appears only in historical docs or rejection checks, and safety scan hits are limited to validators, tests, docs, and command names.

- [x] **Step 6: Commit**

```bash
git add src/cli.js src/mcp/tools.js src/types.d.ts README.md scripts/smoke-agent.mjs tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js
git commit -m "feat: expose project integration guarded repair"
```

---

## Self-Review Checklist

- Theme-first behavior is explicit and precedes shared override wiring.
- Project writes are limited to allowlisted style entry and PixelRosetta CSS files.
- Component-map repair remains v9.2 responsibility.
- Business Vue components and generated Vue SFCs are not edited.
- Apply requires explicit accepted repair ids.
- Existing v9.1 and v9.2 flows remain backward compatible.
