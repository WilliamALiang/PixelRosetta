# PixelRosetta v9.2 Component Map Repair Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the v9.2 guarded component-map repair flow that converts accepted `component-remap` and `slot-remap` suggestions into reviewable PixelRosetta component-map artifacts.

**Architecture:** Extend the existing v9.1 guarded repair module with a separate component-map repair patch schema and deterministic map transformation helpers. Plan creation writes review artifacts under the guarded repair `outDir`; apply writes only accepted component-map results back to a PixelRosetta integration pack artifact, never to business Vue source files.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, deterministic JSON artifacts, existing PixelRosetta artifact helpers, no runtime network access, no dependency installation, no target-project execution.

## Implementation Status (2026-07-05)

Status: implemented and locally verified on branch `pixelrosetta-v6-project-integration-pack`.

- Added component-map repair patch schema, deterministic `component-remap` and `slot-remap` patch helpers, adapter-lock validation, and unsafe source/command text rejection.
- Extended guarded repair evidence loading with optional component map, adapter lock, and binding report artifacts.
- Extended guarded repair plan creation with `component-map-update` actions plus `patches/component-map.repair-patch.json` and `component-map.repaired.json` review artifacts.
- Extended guarded apply so accepted component-map repairs dry-run or write only `integrationPackDir/component-map.generated.json`.
- Exposed v9.2 through CLI, MCP, TypeScript declarations, README, and agent smoke.
- Verified with focused v9.2 tests (79 pass), `pnpm test` (312 pass), `pnpm exec node scripts/smoke-agent.mjs` with a non-empty `componentMapRepairIds` dry-run, `git diff --check HEAD`, and safety scans.

## Global Constraints

- v9.2 never runs Vite, package managers, browser automation, target-project tests, or generated Vue code.
- v9.2 never installs dependencies.
- v9.2 never edits business Vue components.
- v9.2 never edits style entry files, imports, package files, theme configuration, or CSS entry wiring.
- v9.2 only transforms PixelRosetta component-map artifacts.
- v9.2 consumes `component-remap` and `slot-remap` suggestions only when `risk === 'low'`.
- v9.2 apply must require explicit `acceptedRepairIds` before any integration-pack artifact write.
- v9.2 real apply may write only `component-map.generated.json` under `integrationPackDir`.
- v9.2 must reject path traversal, symlink escapes, component-map schema mismatches, adapter-lock schema mismatches, dependency installation text, project execution text, destructive command text, and raw Vue/SFC source text in component-map patch payloads.
- v9.2 must validate component libraries against `adapter-lock.generated.json` when an adapter lock is supplied.
- Existing v5-v9.1 CLI, MCP, and programmatic flows remain backward compatible.

---

## File Structure

- Create `src/codegen/guarded-repair/component-map.js`: component-map repair patch schema, action id helpers, patch validation, deterministic patch creation, and pure component-map patch application.
- Modify `src/codegen/guarded-repair/evidence.js`: load optional `componentMapFile`, `adapterLockFile`, and `bindingReportFile` evidence with hashes and diagnostics.
- Modify `src/codegen/guarded-repair/create.js`: convert low-risk `component-remap` and `slot-remap` suggestions into `component-map-update` actions and write patch/repaired component-map artifacts.
- Modify `src/codegen/guarded-repair/apply.js`: preflight and apply accepted `component-map-update` actions to `integrationPackDir/component-map.generated.json`.
- Modify `src/cli.js`: add `--component-map`, `--adapter-lock`, `--binding-report`, and `--integration-pack-dir` flags to guarded repair commands.
- Modify `src/mcp/tools.js`: expose v9.2 optional fields on `create_guarded_repair_plan` and `apply_guarded_repair`.
- Modify `src/core/pipeline.js`: keep existing exports stable; no new top-level export is required unless tests show a public helper is needed.
- Modify `src/types.d.ts`: add v9.2 fields to guarded repair option and action types.
- Modify `README.md`: document v9.2 component-map repair and the v9.3 project integration boundary.
- Modify `scripts/smoke-agent.mjs`: include a low-risk component-map repair dry-run using generated integration-pack artifacts.
- Create `tests/guarded-repair-component-map.test.js`: component-map patch helpers, plan creation, apply behavior, and safety rejection coverage.
- Modify `tests/cli.test.js`, `tests/mcp.test.js`, and `tests/vue-codegen.test.js` for public surface and docs coverage.

---

### Task 1: Component Map Repair Patch Schema

**Files:**
- Create: `src/codegen/guarded-repair/component-map.js`
- Test: `tests/guarded-repair-component-map.test.js`

**Interfaces:**
- Consumes:
  - `guardedRepairDiagnostic(code, severity, message, details = {})` from `src/codegen/guarded-repair/schema.js`
  - Component map schema from `src/codegen/integration/component-map.js`
- Produces:
  - `GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION = 'pixelrosetta.component-map-repair-patch.v1'`
  - `GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE = 'patches/component-map.repair-patch.json'`
  - `GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE = 'component-map.repaired.json'`
  - `isComponentMapSuggestionKind(kind): boolean`
  - `componentMapRepairActionId(kind, index): string`
  - `validateComponentMapRepairPatch(patch, adapterLock = null): Diagnostic[]`
  - `buildComponentMapRepairPatch({ componentMap, adapterLock, suggestion, index }): { patch, diagnostics }`
  - `applyComponentMapRepairPatch({ componentMap, patch }): { componentMap, diagnostics }`

- [ ] **Step 1: Write failing component-map schema tests**

Create `tests/guarded-repair-component-map.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE,
  GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION,
  GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE,
  applyComponentMapRepairPatch,
  buildComponentMapRepairPatch,
  componentMapRepairActionId,
  isComponentMapSuggestionKind,
  validateComponentMapRepairPatch
} from '../src/codegen/guarded-repair/component-map.js';

const componentMap = {
  schemaVersion: 'pixelrosetta.component-map.v1',
  projectFingerprint: 'sha256:project',
  entries: [{
    signature: { role: 'button', intent: 'primary-action', visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' } },
    binding: {
      library: 'ant-design-vue',
      component: 'AButton',
      props: { type: 'primary', size: 'small' },
      slots: { default: 'text' },
      stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
    },
    evidence: ['existing'],
    confidence: 0.74,
    sourceRefs: [{ nodeId: 'button-1' }]
  }]
};

const adapterLock = {
  schemaVersion: 'pixelrosetta.adapter-lock.v1',
  runtime: 'vue3',
  adapters: [{
    id: 'vant',
    adapterSdkVersion: 2,
    libraryVersionRange: '^4',
    detectedLibraryVersion: '4.9.0',
    catalogHash: 'sha256:vant'
  }]
};

test('component-map repair schema exposes v9.2 constants and action helpers', () => {
  assert.equal(GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION, 'pixelrosetta.component-map-repair-patch.v1');
  assert.equal(GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE, 'patches/component-map.repair-patch.json');
  assert.equal(GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE, 'component-map.repaired.json');
  assert.equal(isComponentMapSuggestionKind('component-remap'), true);
  assert.equal(isComponentMapSuggestionKind('slot-remap'), true);
  assert.equal(isComponentMapSuggestionKind('shared-override-adjustment'), false);
  assert.equal(componentMapRepairActionId('component-remap', 0), 'repair.component-map.component-remap.1');
});

test('component-map repair patch remaps a library component and preserves style policy', () => {
  const suggestion = {
    id: 'suggestion.component.1',
    kind: 'component-remap',
    risk: 'low',
    proposedChange: {
      match: { role: 'button', intent: 'primary-action' },
      binding: {
        library: 'vant',
        component: 'VanButton',
        props: { type: 'primary', size: 'small' },
        slots: { default: 'text' },
        stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
      }
    },
    evidence: ['quality.component.lowConfidenceBinding']
  };
  const { patch, diagnostics } = buildComponentMapRepairPatch({ componentMap, adapterLock, suggestion, index: 0 });
  assert.deepEqual(diagnostics, []);
  assert.equal(patch.schemaVersion, GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION);
  assert.equal(validateComponentMapRepairPatch(patch, adapterLock).length, 0);

  const result = applyComponentMapRepairPatch({ componentMap, patch });
  assert.equal(result.diagnostics.length, 0);
  assert.equal(result.componentMap.entries[0].binding.library, 'vant');
  assert.equal(result.componentMap.entries[0].binding.component, 'VanButton');
  assert.equal(result.componentMap.entries[0].binding.stylePolicy.themeFirst, true);
});

test('component-map repair patch updates slots without source code payloads', () => {
  const suggestion = {
    id: 'suggestion.slot.1',
    kind: 'slot-remap',
    risk: 'low',
    proposedChange: {
      match: { role: 'button', intent: 'primary-action' },
      slots: { default: 'text', icon: 'node' }
    }
  };
  const { patch, diagnostics } = buildComponentMapRepairPatch({ componentMap, adapterLock, suggestion, index: 1 });
  assert.deepEqual(diagnostics, []);
  const result = applyComponentMapRepairPatch({ componentMap, patch });
  assert.deepEqual(result.componentMap.entries[0].binding.slots, { default: 'text', icon: 'node' });
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/guarded-repair/component-map.js`.

- [ ] **Step 3: Implement `src/codegen/guarded-repair/component-map.js`**

Create the module with these exported signatures:

```js
export const GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION = 'pixelrosetta.component-map-repair-patch.v1';
export const GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE = 'patches/component-map.repair-patch.json';
export const GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE = 'component-map.repaired.json';

export function isComponentMapSuggestionKind(kind) {
  return kind === 'component-remap' || kind === 'slot-remap';
}

export function componentMapRepairActionId(kind, index) {
  return `repair.component-map.${kind}.${index + 1}`;
}
```

Implement the helper body with these rules:

```js
const SOURCE_TEXT_PATTERN = /<script\b|<template\b|<\/?[A-Z][A-Za-z0-9]*\b|import\s+.+\s+from\s+|:deep\b|::v-deep\b/i;
const UNSAFE_COMMAND_PATTERN = /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add|ci|dlx|run)\b|\bnpx\b|\bvite\b|\b(?:exec|spawn)\s*\(|\brm\s+-(?:r[fm]*|f)\b/i;
```

Use exact match keys from `suggestion.proposedChange.match`:

```js
function entryMatches(entry, match = {}) {
  return Object.entries(match).every(([key, value]) => {
    if (key === 'role') return entry.signature?.role === value;
    if (key === 'intent') return entry.signature?.intent === value;
    if (key === 'component') return entry.binding?.component === value;
    if (key === 'library') return entry.binding?.library === value;
    return false;
  });
}
```

Validation must block invalid schema versions, missing operations, unsupported adapter ids, payload strings matching `SOURCE_TEXT_PATTERN`, and payload strings matching `UNSAFE_COMMAND_PATTERN`.

- [ ] **Step 4: Run component-map helper tests and verify pass**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js
```

Expected: PASS with 3 tests.

- [ ] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/component-map.js tests/guarded-repair-component-map.test.js
git commit -m "feat: add component map repair schema"
```

---

### Task 2: Guarded Repair Evidence For Component Maps

**Files:**
- Modify: `src/codegen/guarded-repair/evidence.js`
- Modify: `tests/guarded-repair-component-map.test.js`

**Interfaces:**
- Consumes:
  - `componentMapFile?: string`
  - `adapterLockFile?: string`
  - `bindingReportFile?: string`
- Produces:
  - `loadGuardedRepairEvidence(options)` result gains `componentMap`, `adapterLock`, `bindingReport`, and source hashes `componentMapHash`, `adapterLockHash`, `bindingReportHash`.

- [ ] **Step 1: Add failing evidence tests**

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

test('guarded repair evidence loads optional component-map artifacts with hashes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-evidence-'));
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: []
  });
  const componentMapFile = await writeJson(join(root, 'component-map.generated.json'), componentMap);
  const adapterLockFile = await writeJson(join(root, 'adapter-lock.generated.json'), adapterLock);
  const bindingReportFile = await writeJson(join(root, 'component-bindings-report.json'), { schemaVersion: 'pixelrosetta.component-bindings.v1', decisions: [] });

  const evidence = await loadGuardedRepairEvidence({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    componentMapFile,
    adapterLockFile,
    bindingReportFile
  });

  assert.equal(evidence.componentMap.entries.length, 1);
  assert.equal(evidence.adapterLock.adapters[0].id, 'vant');
  assert.equal(evidence.bindingReport.decisions.length, 0);
  assert.ok(evidence.source.componentMapHash.startsWith('sha256:'));
  assert.ok(evidence.source.adapterLockHash.startsWith('sha256:'));
  assert.ok(evidence.source.bindingReportHash.startsWith('sha256:'));
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js
```

Expected: FAIL because `componentMap`, `adapterLock`, and hashes are not present on the evidence result.

- [ ] **Step 3: Extend evidence loading**

In `src/codegen/guarded-repair/evidence.js`, change the function signature to:

```js
export async function loadGuardedRepairEvidence({
  handoffFile,
  qualityRepairPlanFile,
  projectRoot,
  componentMapFile = null,
  adapterLockFile = null,
  bindingReportFile = null
} = {}) {
```

Load each optional JSON artifact with `readJsonArtifact(file, label, { mustExist: true })`. Validate component-map schema equals `pixelrosetta.component-map.v1` with an `entries` array. Validate adapter-lock schema equals `pixelrosetta.adapter-lock.v1` with an `adapters` array. Add `warn` diagnostics for optional invalid evidence and keep CSS-only v9.1 flows working when all three optional paths are absent.

- [ ] **Step 4: Run evidence tests and v9.1 regression**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js
```

Expected: PASS with both v9.2 evidence and existing v9.1 guarded repair tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/evidence.js tests/guarded-repair-component-map.test.js
git commit -m "feat: load component map repair evidence"
```

---

### Task 3: Component Map Actions In Guarded Repair Plan Creation

**Files:**
- Modify: `src/codegen/guarded-repair/create.js`
- Modify: `tests/guarded-repair-component-map.test.js`

**Interfaces:**
- Consumes:
  - Task 1 `buildComponentMapRepairPatch` and `applyComponentMapRepairPatch`
  - Task 2 `evidence.componentMap` and `evidence.adapterLock`
- Produces:
  - `component-map-update` action shape:

```js
{
  id: 'repair.component-map.component-remap.1',
  sourceSuggestionId: 'suggestion.component.1',
  kind: 'component-map-update',
  sourceKind: 'component-remap',
  risk: 'low',
  requiresAcceptance: true,
  supported: true,
  targetArtifact: 'component-map.generated.json',
  patchFile: 'patches/component-map.repair-patch.json',
  repairedComponentMapFile: 'component-map.repaired.json',
  evidence: []
}
```

- [ ] **Step 1: Add failing plan creation test**

Append:

```js
import { readFile } from 'node:fs/promises';

import { createGuardedRepairPlan } from '../src/codegen/guarded-repair/create.js';

test('guarded repair plan creates reviewable component-map update artifacts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-create-'));
  const outDir = join(root, 'guarded');
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [{
      id: 'suggestion.component.1',
      kind: 'component-remap',
      risk: 'low',
      proposedChange: {
        match: { role: 'button', intent: 'primary-action' },
        binding: { library: 'vant', component: 'VanButton', props: { type: 'primary' }, slots: { default: 'text' }, stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false } }
      }
    }]
  });
  const componentMapFile = await writeJson(join(root, 'component-map.generated.json'), componentMap);
  const adapterLockFile = await writeJson(join(root, 'adapter-lock.generated.json'), adapterLock);

  const result = await createGuardedRepairPlan({
    handoffFile,
    qualityRepairPlanFile,
    projectRoot: root,
    componentMapFile,
    adapterLockFile,
    outDir
  });

  assert.equal(result.actions[0].kind, 'component-map-update');
  assert.equal(result.actions[0].supported, true);
  const repaired = JSON.parse(await readFile(join(outDir, 'component-map.repaired.json'), 'utf8'));
  assert.equal(repaired.entries[0].binding.library, 'vant');
  assert.equal(repaired.entries[0].binding.component, 'VanButton');
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js
```

Expected: FAIL because `createGuardedRepairPlan` still marks `component-remap` as unsupported.

- [ ] **Step 3: Extend plan creation**

In `src/codegen/guarded-repair/create.js`, import Task 1 helpers and branch before the existing unsupported-action fallback:

```js
if (isComponentMapSuggestionKind(suggestion.kind) && suggestion.risk === 'low') {
  const { patch, diagnostics: patchDiagnostics } = buildComponentMapRepairPatch({
    componentMap: evidence.componentMap,
    adapterLock: evidence.adapterLock,
    suggestion,
    index
  });
  diagnostics.push(...patchDiagnostics);
  if (!patch || patchDiagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    actions.push({ ...unsupportedAction(suggestion, index), reason: 'Component-map repair patch is unsafe or incomplete' });
    continue;
  }
  componentMapPatches.push(patch);
  actions.push({
    id: patch.actionId,
    sourceSuggestionId: suggestion.id ?? null,
    kind: 'component-map-update',
    sourceKind: suggestion.kind,
    risk: 'low',
    requiresAcceptance: true,
    supported: true,
    targetArtifact: 'component-map.generated.json',
    patchFile: GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE,
    repairedComponentMapFile: GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE,
    evidence: suggestion.evidence ?? []
  });
  continue;
}
```

Write one patch artifact containing all component-map operations and write one repaired component map under the guarded repair `outDir`.

- [ ] **Step 4: Run plan creation tests and regression**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js
```

Expected: PASS with component-map update artifacts and existing CSS repair behavior intact.

- [ ] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/create.js tests/guarded-repair-component-map.test.js
git commit -m "feat: create component map repair plans"
```

---

### Task 4: Accepted Apply For Integration-Pack Component Maps

**Files:**
- Modify: `src/codegen/guarded-repair/apply.js`
- Modify: `tests/guarded-repair-component-map.test.js`

**Interfaces:**
- Consumes:
  - `applyGuardedRepair({ guardedRepairPlanFile, projectRoot, acceptedRepairIds, dryRun, outDir, integrationPackDir })`
  - `component-map-update` actions from Task 3
- Produces:
  - Dry run reports include skipped component-map writes.
  - Real apply writes `integrationPackDir/component-map.generated.json` only for explicitly accepted `component-map-update` actions.

- [ ] **Step 1: Add failing apply tests**

Append:

```js
import { mkdir } from 'node:fs/promises';

import { applyGuardedRepair } from '../src/codegen/guarded-repair/apply.js';

async function createComponentMapPlanFixture(root) {
  const outDir = join(root, 'guarded');
  const integrationPackDir = join(root, 'integration');
  await mkdir(integrationPackDir, { recursive: true });
  const handoffFile = await writeJson(join(root, 'handoff.json'), {
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'ready',
    project: { root, fingerprint: 'sha256:project' }
  });
  const qualityRepairPlanFile = await writeJson(join(root, 'quality-repair.json'), {
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [{
      id: 'suggestion.component.1',
      kind: 'component-remap',
      risk: 'low',
      proposedChange: {
        match: { role: 'button', intent: 'primary-action' },
        binding: { library: 'vant', component: 'VanButton', props: { type: 'primary' }, slots: { default: 'text' }, stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false } }
      }
    }]
  });
  const componentMapFile = await writeJson(join(integrationPackDir, 'component-map.generated.json'), componentMap);
  const adapterLockFile = await writeJson(join(integrationPackDir, 'adapter-lock.generated.json'), adapterLock);
  const plan = await createGuardedRepairPlan({ handoffFile, qualityRepairPlanFile, projectRoot: root, componentMapFile, adapterLockFile, outDir });
  return { plan, integrationPackDir };
}

test('guarded repair apply dry-runs component-map updates without writing integration pack', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-apply-dry-'));
  const { plan, integrationPackDir } = await createComponentMapPlanFixture(root);
  const report = await applyGuardedRepair({
    guardedRepairPlanFile: plan.planFile,
    projectRoot: root,
    acceptedRepairIds: [plan.actions[0].id],
    integrationPackDir,
    dryRun: true
  });
  assert.equal(report.status, 'pass');
  assert.equal(report.skipped[0].path.endsWith('component-map.generated.json'), true);
  const current = JSON.parse(await readFile(join(integrationPackDir, 'component-map.generated.json'), 'utf8'));
  assert.equal(current.entries[0].binding.library, 'ant-design-vue');
});

test('guarded repair apply writes accepted component-map update to integration pack', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-v9-2-apply-real-'));
  const { plan, integrationPackDir } = await createComponentMapPlanFixture(root);
  const report = await applyGuardedRepair({
    guardedRepairPlanFile: plan.planFile,
    projectRoot: root,
    acceptedRepairIds: [plan.actions[0].id],
    integrationPackDir,
    dryRun: false
  });
  assert.equal(report.status, 'pass');
  assert.equal(report.applied[0].path.endsWith('component-map.generated.json'), true);
  const current = JSON.parse(await readFile(join(integrationPackDir, 'component-map.generated.json'), 'utf8'));
  assert.equal(current.entries[0].binding.library, 'vant');
  assert.equal(current.entries[0].binding.component, 'VanButton');
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js
```

Expected: FAIL because `applyGuardedRepair` does not accept `integrationPackDir` or apply `component-map-update` actions.

- [ ] **Step 3: Extend apply preflight and write logic**

In `src/codegen/guarded-repair/apply.js`, keep the existing CSS path unchanged and add a `prepareAcceptedComponentMapAction` function. The function must:

```js
const target = resolve(resolvedIntegrationPackDir, 'component-map.generated.json');
if (!isContainedPath(resolvedIntegrationPackDir, target)) {
  throw new Error('component-map target escapes integrationPackDir');
}
await assertSafePath(resolvedIntegrationPackDir, 'integrationPackDir', { mustExist: true, leafType: 'directory' });
await assertSafePath(join(planDir, action.repairedComponentMapFile), 'repairedComponentMapFile', { mustExist: true, leafType: 'file' });
```

Read and validate the repaired component map before writing. Add `{ kind: 'component-map-update' }` on applied/skipped report entries so smoke output can distinguish CSS and component-map actions.

- [ ] **Step 4: Run apply tests and v9.1 regression**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js
```

Expected: PASS with component-map and CSS guarded apply paths both covered.

- [ ] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/apply.js tests/guarded-repair-component-map.test.js
git commit -m "feat: apply component map repair plans"
```

---

### Task 5: Public Surfaces, Docs, Smoke, And Final Verification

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
  - `createGuardedRepairPlan({ componentMapFile, adapterLockFile, bindingReportFile })`
  - `applyGuardedRepair({ integrationPackDir })`
- Produces:
  - CLI flags:
    - `guarded-repair-plan --component-map <file> --adapter-lock <file> --binding-report <file>`
    - `apply-guarded-repair --integration-pack-dir <dir>`
  - MCP fields:
    - `componentMapFile`, `adapterLockFile`, `bindingReportFile`
    - `integrationPackDir`

- [ ] **Step 1: Add failing CLI and MCP tests**

Add tests that call:

```js
await runCli([
  'guarded-repair-plan',
  '--handoff', handoffFile,
  '--quality-repair-plan', qualityRepairPlanFile,
  '--project-root', root,
  '--component-map', componentMapFile,
  '--adapter-lock', adapterLockFile,
  '--out-dir', outDir
]);
```

Add an MCP assertion that `create_guarded_repair_plan` input schema exposes `componentMapFile` and `adapterLockFile`, and `apply_guarded_repair` exposes `integrationPackDir`.

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js
```

Expected: FAIL because the new CLI flags and MCP fields are absent.

- [ ] **Step 3: Wire CLI, MCP, and types**

In `src/cli.js`, parse the new flags and pass them through without changing existing flag names. In `src/mcp/tools.js`, add optional string fields with descriptions that state the path must point at PixelRosetta-generated artifacts. In `src/types.d.ts`, extend the existing guarded repair option types:

```ts
componentMapFile?: string | null;
adapterLockFile?: string | null;
bindingReportFile?: string | null;
integrationPackDir?: string | null;
```

- [ ] **Step 4: Update README and smoke**

Document that v9.2 can repair component-map artifacts after v8 handoff and v7 quality suggestions. Update `scripts/smoke-agent.mjs` so the smoke flow creates a low-risk `component-remap` suggestion, runs `create_guarded_repair_plan`, and dry-runs `apply_guarded_repair` with `integrationPackDir`.

- [ ] **Step 5: Run focused and full verification**

Run:

```bash
pnpm exec node --test tests/guarded-repair-component-map.test.js tests/guarded-repair.test.js tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js
pnpm test
pnpm exec node scripts/smoke-agent.mjs
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|component-map-update|integrationPackDir" src/codegen src/mcp tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v9-2-component-map-repair.md
```

Expected: all tests pass, smoke reports a v9.2 component-map dry-run, diff check is clean, `componentLibrary` appears only in historical docs or rejection checks, and safety scan hits are limited to validators, tests, docs, and command names.

- [ ] **Step 6: Commit**

```bash
git add src/cli.js src/mcp/tools.js src/types.d.ts README.md scripts/smoke-agent.mjs tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js
git commit -m "feat: expose component map guarded repair"
```

---

## Self-Review Checklist

- v9.2 component remaps and slot remaps are implemented as component-map artifact updates, not Vue SFC edits.
- Theme and style-entry changes remain in v9.3.
- Apply requires explicit accepted repair ids.
- Real writes are confined to `integrationPackDir/component-map.generated.json`.
- Existing v9.1 CSS guarded repair remains backward compatible.
