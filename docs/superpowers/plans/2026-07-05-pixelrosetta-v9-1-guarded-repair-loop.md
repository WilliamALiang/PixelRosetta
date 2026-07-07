# PixelRosetta v9.1 Guarded Repair Loop Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the v9.1 guarded repair loop that converts v8 handoff plus v7 quality repair suggestions into explicit, accepted, low-risk CSS patch writes.

**Architecture:** Add a focused `src/codegen/guarded-repair/` module with schema/safety helpers, a deterministic plan builder, and a guarded apply path. Wire it through existing CLI, MCP, public exports, TypeScript declarations, README, and smoke coverage while preserving v5-v8 behavior.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, deterministic JSON artifacts, existing PixelRosetta artifact helpers, no runtime network access, no dependency installation, no target-project execution.

## Implementation Status (2026-07-05)

Status: implemented and locally verified on branch `pixelrosetta-v6-project-integration-pack`.

- Added v9.1 guarded repair schema, safety checks, and deterministic CSS patch validation.
- Added guarded repair evidence loading and plan creation from v8 handoff plus v7 quality repair plan.
- Added explicit-acceptance guarded apply with dry-run support and allowlisted PixelRosetta CSS patch writes.
- Exposed v9.1 through CLI, MCP, public exports, TypeScript declarations, README, and agent smoke.
- Preserved v9.2 component mapping repair and v9.3 project integration repair as documented future phases.
- Verified with focused v9.1 tests (66 pass), safety regression tests (92 pass), `pnpm test` (299 pass), `pnpm exec node scripts/smoke-agent.mjs`, `git diff --check HEAD`, and safety scans.

## Global Constraints

- v9.1 never runs Vite, package managers, browser automation, target-project tests, or generated Vue code.
- v9.1 never installs dependencies.
- v9.1 never edits business Vue components.
- v9.1 never automatically edits style entry files, imports, package files, or theme configuration.
- v9.1 never applies component remaps.
- v9.1 never applies project-integration fixes.
- v9.1 converts only deterministic low-risk v7 repair suggestions.
- v9.1 apply must require explicit `acceptedRepairIds` before any target-project write.
- v9.1 real apply may write only `src/styles/pixelrosetta-overrides.css` under `projectRoot`.
- v9.1 rejects symlink escapes, raw path traversal, path escapes, non-allowlisted target paths, unsafe CSS, deep selectors, dependency installation text, project execution text, and destructive command text.
- v9.1 style-entry connection is a recommendation for v9.3, not an automatically applied edit.
- v9.2 component mapping repair and v9.3 project integration repair must remain visible in docs as future roadmap items.
- Existing v5-v8 CLI, MCP, and programmatic flows remain backward compatible.

---

## File Structure

- Create `src/codegen/guarded-repair/schema.js`: schema constants, diagnostic helper, status helpers, allowlisted target path constants, safe CSS validators, and repair id helpers.
- Create `src/codegen/guarded-repair/evidence.js`: load handoff and quality repair plan artifacts with path safety, schema checks, hash capture, project root validation, and input artifact diagnostics.
- Create `src/codegen/guarded-repair/create.js`: `createGuardedRepairPlan(options)` orchestration, deterministic suggestion conversion, patch file writing under `outDir`, recommendations, and plan artifact writing.
- Create `src/codegen/guarded-repair/apply.js`: `applyGuardedRepair(options)` validation, all-or-nothing preflight, dry-run report writing, accepted real patch writes, and apply report writing.
- Modify `src/cli.js`: add `guarded-repair-plan` and `apply-guarded-repair`.
- Modify `src/mcp/tools.js`: add `create_guarded_repair_plan` and `apply_guarded_repair`.
- Modify `src/core/pipeline.js`: export `createGuardedRepairPlan` and `applyGuardedRepair`.
- Modify `src/types.d.ts`: add v9.1 option/result types and exported functions.
- Modify `README.md`: document v9.1 guarded repair flow and v9.2/v9.3 roadmap.
- Modify `scripts/smoke-agent.mjs`: create a v9.1 guarded repair plan and dry-run guarded apply after v8 handoff.
- Create `tests/guarded-repair.test.js`: schema, plan creation, safety, apply, and report coverage.
- Modify `tests/cli.test.js`, `tests/mcp.test.js`, and `tests/vue-codegen.test.js` for public surface and docs coverage.

---

### Task 1: Guarded Repair Schema And Safety

**Files:**
- Create: `src/codegen/guarded-repair/schema.js`
- Test: `tests/guarded-repair.test.js`

**Interfaces:**
- Consumes:
  - `Diagnostic` shape already used across PixelRosetta: `{ code, severity, message, ...details }`
- Produces:
  - `GUARDED_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.guarded-repair-plan.v1'`
  - `GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION = 'pixelrosetta.guarded-repair-apply-report.v1'`
  - `GUARDED_REPAIR_ALLOWED_TARGET_PATH = 'src/styles/pixelrosetta-overrides.css'`
  - `guardedRepairDiagnostic(code, severity, message, details = {})`
  - `guardedRepairStatus({ actions = [], diagnostics = [] } = {}): 'clean' | 'needs-review' | 'blocked'`
  - `assertAllowedRepairTargetPath(targetPath): string`
  - `validateCssPatchContent(content): Diagnostic[]`
  - `isSupportedSuggestionKind(kind): boolean`
  - `repairActionId(kind, index): string`

- [ ] **Step 1: Write failing schema and CSS safety tests**

Append to new `tests/guarded-repair.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  GUARDED_REPAIR_ALLOWED_TARGET_PATH,
  GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION,
  GUARDED_REPAIR_PLAN_SCHEMA_VERSION,
  assertAllowedRepairTargetPath,
  guardedRepairDiagnostic,
  guardedRepairStatus,
  isSupportedSuggestionKind,
  repairActionId,
  validateCssPatchContent
} from '../src/codegen/guarded-repair/schema.js';

test('guarded repair schema exposes v9.1 constants and status helpers', () => {
  assert.equal(GUARDED_REPAIR_PLAN_SCHEMA_VERSION, 'pixelrosetta.guarded-repair-plan.v1');
  assert.equal(GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION, 'pixelrosetta.guarded-repair-apply-report.v1');
  assert.equal(GUARDED_REPAIR_ALLOWED_TARGET_PATH, 'src/styles/pixelrosetta-overrides.css');
  assert.equal(repairActionId('shared-override-adjustment', 0), 'repair.shared-override-adjustment.1');
  assert.equal(isSupportedSuggestionKind('shared-override-adjustment'), true);
  assert.equal(isSupportedSuggestionKind('component-remap'), false);

  assert.deepEqual(
    guardedRepairDiagnostic('guardedRepair.example', 'warn', 'Example warning', { role: 'test' }),
    { code: 'guardedRepair.example', severity: 'warn', message: 'Example warning', role: 'test' }
  );
  assert.equal(guardedRepairStatus({ actions: [], diagnostics: [] }), 'clean');
  assert.equal(guardedRepairStatus({ actions: [{ supported: true }], diagnostics: [] }), 'needs-review');
  assert.equal(guardedRepairStatus({ actions: [], diagnostics: [{ severity: 'block' }] }), 'blocked');
});

test('guarded repair schema rejects unsafe target paths and CSS content', () => {
  assert.equal(
    assertAllowedRepairTargetPath('src/styles/pixelrosetta-overrides.css'),
    'src/styles/pixelrosetta-overrides.css'
  );
  assert.throws(() => assertAllowedRepairTargetPath('../src/styles/pixelrosetta-overrides.css'), /path traversal/i);
  assert.throws(() => assertAllowedRepairTargetPath('src/main.ts'), /not allowlisted/i);

  const safeDiagnostics = validateCssPatchContent([
    '.pixelrosetta-repair-button {',
    '  margin-top: 8px;',
    '  border-radius: 6px;',
    '}'
  ].join('\n'));
  assert.equal(safeDiagnostics.length, 0);

  const unsafeDiagnostics = validateCssPatchContent([
    ':deep(.ant-btn) { color: red; }',
    '@import url("https://example.com/style.css");',
    '* { box-sizing: border-box; }',
    '.x { background: url(javascript:alert(1)); }',
    '.x { content: "npm install"; }'
  ].join('\n'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.deepSelectorRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.remoteImportRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.globalSelectorRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.javascriptUrlRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.unsafeCommandTextRejected'));
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/guarded-repair/schema.js`.

- [ ] **Step 3: Implement `src/codegen/guarded-repair/schema.js`**

Create:

```js
export const GUARDED_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.guarded-repair-plan.v1';
export const GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION = 'pixelrosetta.guarded-repair-apply-report.v1';
export const GUARDED_REPAIR_ALLOWED_TARGET_PATH = 'src/styles/pixelrosetta-overrides.css';

const SUPPORTED_SUGGESTION_KINDS = new Set([
  'shared-override-adjustment',
  'visual-layout-review'
]);

const UNSAFE_COMMAND_PATTERN = /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add|ci|dlx|run)\b|\bnpx\b|\bvite\b|\bnode\s+(?:\.\/)?scripts\/[^\s"'`]+|\b(?:exec|spawn)\s*\(|\brm\s+-(?:r[fm]*|f)\b/i;

export function guardedRepairDiagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

export function guardedRepairStatus({ actions = [], diagnostics = [] } = {}) {
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) return 'blocked';
  if (actions.some((action) => action.supported === true)) return 'needs-review';
  return 'clean';
}

export function isSupportedSuggestionKind(kind) {
  return SUPPORTED_SUGGESTION_KINDS.has(kind);
}

export function repairActionId(kind, index) {
  return `repair.${kind}.${index + 1}`;
}

export function assertAllowedRepairTargetPath(targetPath) {
  const text = String(targetPath ?? '');
  if (text.split(/[\\/]+/).includes('..')) {
    throw new Error(`repair target path traversal is not allowed: ${targetPath}`);
  }
  if (text !== GUARDED_REPAIR_ALLOWED_TARGET_PATH) {
    throw new Error(`repair target path is not allowlisted: ${targetPath}`);
  }
  return text;
}

export function validateCssPatchContent(content) {
  const diagnostics = [];
  const text = String(content ?? '');
  if (/(^|[^-]):deep\b|::v-deep\b/.test(text)) {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.css.deepSelectorRejected', 'block', 'CSS patch must not use deep selectors'));
  }
  if (/@import\s+(?:url\()?["']?https?:\/\//i.test(text)) {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.css.remoteImportRejected', 'block', 'CSS patch must not import remote URLs'));
  }
  if (/url\(\s*["']?javascript:/i.test(text)) {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.css.javascriptUrlRejected', 'block', 'CSS patch must not contain javascript: URLs'));
  }
  if (/(^|\n)\s*(?:\*|html|body)\s*\{/i.test(text)) {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.css.globalSelectorRejected', 'block', 'CSS patch must not target global reset selectors'));
  }
  if (UNSAFE_COMMAND_PATTERN.test(text)) {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.css.unsafeCommandTextRejected', 'block', 'CSS patch must not contain unsafe command text'));
  }
  return diagnostics;
}
```

- [ ] **Step 4: Run schema tests and verify pass**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js
```

Expected: PASS with 2 tests.

- [ ] **Step 5: Commit**

```bash
git add src/codegen/guarded-repair/schema.js tests/guarded-repair.test.js
git commit -m "feat: add guarded repair schema"
```

---

### Task 2: Guarded Repair Evidence And Plan Builder

**Files:**
- Create: `src/codegen/guarded-repair/evidence.js`
- Create: `src/codegen/guarded-repair/create.js`
- Modify: `tests/guarded-repair.test.js`

**Interfaces:**
- Consumes:
  - `readJsonArtifact(filePath, label, options)` from `src/codegen/artifacts.js`
  - `hashFile(filePath)` from `src/codegen/artifacts.js`
  - `prepareArtifactOutDir(outDir, label)` from `src/codegen/artifacts.js`
  - `writeJsonArtifact(filePath, value)` from `src/codegen/artifacts.js`
  - Task 1 schema helpers
- Produces:
  - `loadGuardedRepairEvidence(options): Promise<{ handoffFile, qualityRepairPlanFile, projectRoot, handoff, qualityRepairPlan, source, diagnostics }>`
  - `createGuardedRepairPlan(options): Promise<{ status, planFile, actions, diagnostics, recommendations }>`

- [ ] **Step 1: Add test helpers and failing plan-builder tests**

Append below Task 1 tests in `tests/guarded-repair.test.js`:

```js
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createGuardedRepairPlan } from '../src/codegen/guarded-repair/create.js';

async function tempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

async function writeGuardedRepairFixture() {
  const base = await tempDir('pixelrosetta-guarded-repair-');
  const projectRoot = join(base, 'project');
  const handoffDir = join(base, 'handoff');
  const qualityDir = join(base, 'quality');
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await mkdir(handoffDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');

  const handoffFile = join(handoffDir, 'pixelrosetta.agent-handoff.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  await writeFile(handoffFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'needs-review',
    project: { root: projectRoot, fingerprint: 'project:fingerprint-a' },
    diagnostics: [],
    readiness: { blocking: [], warnings: [], nextActions: [] }
  }, null, 2), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    status: 'needs-review',
    suggestions: [
      {
        id: 'repair.shared-override-adjustment.1',
        kind: 'shared-override-adjustment',
        dimension: 'componentMapping',
        risk: 'low',
        confidence: 0.8,
        requiresAcceptance: true,
        target: { nodeId: 'button-primary', path: null },
        evidence: ['Button spacing is slightly off'],
        proposedChange: {
          action: 'shared-override-adjustment',
          summary: 'Adjust primary button spacing',
          cssSelector: '.pixelrosetta-repair-button-primary',
          cssDeclarations: {
            'margin-top': '8px',
            'border-radius': '6px'
          }
        }
      },
      {
        id: 'repair.component-remap.2',
        kind: 'component-remap',
        dimension: 'componentMapping',
        risk: 'medium',
        confidence: 0.7,
        requiresAcceptance: true,
        proposedChange: { summary: 'Reserved for v9.2' }
      }
    ],
    diagnostics: []
  }, null, 2), 'utf8');
  return { base, projectRoot, handoffFile, qualityRepairPlanFile };
}

test('createGuardedRepairPlan writes supported CSS patch actions and v9.3 recommendations', async () => {
  const fixture = await writeGuardedRepairFixture();
  const outDir = join(fixture.base, 'v9');

  const result = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir
  });

  assert.equal(result.status, 'needs-review');
  assert.match(result.planFile, /pixelrosetta\.guarded-repair-plan\.json$/);
  assert.equal(result.actions.length, 2);
  assert.equal(result.actions[0].supported, true);
  assert.equal(result.actions[0].kind, 'css-patch-write');
  assert.equal(result.actions[0].targetPath, 'src/styles/pixelrosetta-overrides.css');
  assert.equal(result.actions[1].supported, false);
  assert.equal(result.actions[1].futureVersion, 'v9.2');
  assert.ok(result.recommendations.some((item) => item.futureVersion === 'v9.3'));

  const patch = await readFile(join(outDir, 'patches/pixelrosetta-overrides.css'), 'utf8');
  assert.match(patch, /\.pixelrosetta-repair-button-primary/);
  assert.match(patch, /margin-top: 8px;/);
  assert.doesNotMatch(patch, /:deep|::v-deep/);

  const plan = JSON.parse(await readFile(result.planFile, 'utf8'));
  assert.equal(plan.schemaVersion, 'pixelrosetta.guarded-repair-plan.v1');
  assert.equal(plan.project.root, fixture.projectRoot);
  assert.equal(plan.actions[0].contentFile, 'patches/pixelrosetta-overrides.css');
  assert.match(plan.actions[0].contentHash, /^sha256:/);
});

test('createGuardedRepairPlan blocks when handoff project root does not match supplied projectRoot', async () => {
  const fixture = await writeGuardedRepairFixture();
  const otherProjectRoot = join(fixture.base, 'other-project');
  await mkdir(otherProjectRoot, { recursive: true });

  const result = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: otherProjectRoot,
    outDir: join(fixture.base, 'v9-root-mismatch')
  });

  assert.equal(result.status, 'blocked');
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.projectRoot.mismatch'));
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/guarded-repair/create.js`.

- [ ] **Step 3: Implement `src/codegen/guarded-repair/evidence.js`**

Create:

```js
import { resolve } from 'node:path';

import { hashFile, readJsonArtifact } from '../artifacts.js';
import { guardedRepairDiagnostic } from './schema.js';

export async function loadGuardedRepairEvidence({
  handoffFile,
  qualityRepairPlanFile,
  projectRoot
} = {}) {
  if (!handoffFile || !qualityRepairPlanFile || !projectRoot) {
    throw new Error('loadGuardedRepairEvidence requires handoffFile, qualityRepairPlanFile, and projectRoot');
  }
  const diagnostics = [];
  const handoff = await readJsonArtifact(handoffFile, 'handoffFile', { mustExist: true });
  const qualityRepairPlan = await readJsonArtifact(qualityRepairPlanFile, 'qualityRepairPlanFile', { mustExist: true });

  if (handoff?.schemaVersion !== 'pixelrosetta.agent-handoff.v1') {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.handoff.schemaInvalid', 'block', 'handoffFile schemaVersion must be pixelrosetta.agent-handoff.v1'));
  }
  if (qualityRepairPlan?.schemaVersion !== 'pixelrosetta.quality-repair-plan.v1') {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.qualityRepairPlan.schemaInvalid', 'block', 'qualityRepairPlanFile schemaVersion must be pixelrosetta.quality-repair-plan.v1'));
  }
  if (handoff?.project?.root && resolve(handoff.project.root) !== resolve(projectRoot)) {
    diagnostics.push(guardedRepairDiagnostic(
      'guardedRepair.projectRoot.mismatch',
      'block',
      'Supplied projectRoot does not match handoff project root',
      { handoffProjectRoot: resolve(handoff.project.root), projectRoot: resolve(projectRoot) }
    ));
  }
  if (handoff?.status === 'blocked') {
    diagnostics.push(guardedRepairDiagnostic('guardedRepair.handoff.blocked', 'block', 'Blocked handoff cannot produce supported v9.1 repair actions'));
  }

  return {
    handoffFile: resolve(handoffFile),
    qualityRepairPlanFile: resolve(qualityRepairPlanFile),
    projectRoot: resolve(projectRoot),
    handoff,
    qualityRepairPlan,
    source: {
      handoffFile: resolve(handoffFile),
      qualityRepairPlanFile: resolve(qualityRepairPlanFile),
      handoffHash: await hashFile(handoffFile),
      qualityRepairPlanHash: await hashFile(qualityRepairPlanFile)
    },
    diagnostics
  };
}
```

- [ ] **Step 4: Implement `src/codegen/guarded-repair/create.js`**

Create:

```js
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  hashFile,
  prepareArtifactOutDir,
  writeJsonArtifact
} from '../artifacts.js';
import { loadGuardedRepairEvidence } from './evidence.js';
import {
  GUARDED_REPAIR_ALLOWED_TARGET_PATH,
  GUARDED_REPAIR_PLAN_SCHEMA_VERSION,
  assertAllowedRepairTargetPath,
  guardedRepairDiagnostic,
  guardedRepairStatus,
  isSupportedSuggestionKind,
  repairActionId,
  validateCssPatchContent
} from './schema.js';

function cssDeclarationsText(declarations = {}) {
  return Object.entries(declarations)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([property, value]) => `  ${property}: ${value};`)
    .join('\n');
}

function cssPatchForSuggestion(suggestion) {
  const selector = suggestion?.proposedChange?.cssSelector;
  const declarations = suggestion?.proposedChange?.cssDeclarations;
  if (typeof selector !== 'string' || !selector.startsWith('.pixelrosetta-')) {
    return { content: null, diagnostics: [guardedRepairDiagnostic('guardedRepair.css.selectorMissing', 'warn', 'Supported suggestion is missing a PixelRosetta CSS selector', { suggestionId: suggestion.id })] };
  }
  if (!declarations || typeof declarations !== 'object' || Array.isArray(declarations) || Object.keys(declarations).length === 0) {
    return { content: null, diagnostics: [guardedRepairDiagnostic('guardedRepair.css.declarationsMissing', 'warn', 'Supported suggestion is missing CSS declarations', { suggestionId: suggestion.id })] };
  }
  const content = [
    `/* PixelRosetta guarded repair: ${suggestion.id} */`,
    `${selector} {`,
    cssDeclarationsText(declarations),
    '}',
    ''
  ].join('\n');
  return { content, diagnostics: validateCssPatchContent(content) };
}

function unsupportedAction(suggestion, index) {
  const futureVersion = suggestion.kind === 'component-remap' || suggestion.kind === 'slot-remap' ? 'v9.2' : 'v9.3';
  return {
    id: repairActionId(suggestion.kind ?? 'manual-review', index),
    sourceSuggestionId: suggestion.id ?? null,
    kind: 'unsupported',
    risk: suggestion.risk ?? 'medium',
    requiresAcceptance: true,
    supported: false,
    futureVersion,
    reason: `Suggestion kind is reserved for ${futureVersion}: ${suggestion.kind ?? 'unknown'}`
  };
}

async function supportedCssAction({ suggestion, index, outDir, patchLines, diagnostics }) {
  const id = repairActionId(suggestion.kind, index);
  const { content, diagnostics: cssDiagnostics } = cssPatchForSuggestion(suggestion);
  diagnostics.push(...cssDiagnostics);
  if (!content || cssDiagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    return {
      id,
      sourceSuggestionId: suggestion.id ?? null,
      kind: 'css-patch-write',
      risk: suggestion.risk ?? 'low',
      requiresAcceptance: true,
      supported: false,
      targetPath: GUARDED_REPAIR_ALLOWED_TARGET_PATH,
      reason: 'CSS patch content is missing or unsafe'
    };
  }

  patchLines.push(content);
  const contentFile = 'patches/pixelrosetta-overrides.css';
  return {
    id,
    sourceSuggestionId: suggestion.id ?? null,
    kind: 'css-patch-write',
    risk: 'low',
    requiresAcceptance: true,
    supported: true,
    targetPath: assertAllowedRepairTargetPath(GUARDED_REPAIR_ALLOWED_TARGET_PATH),
    contentFile,
    contentHash: null,
    evidence: suggestion.evidence ?? [],
    preflight: {
      targetHash: null,
      projectFingerprint: null
    }
  };
}

export async function createGuardedRepairPlan(options = {}) {
  if (!options.outDir) {
    throw new Error('createGuardedRepairPlan requires outDir');
  }
  const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
  const evidence = await loadGuardedRepairEvidence(options);
  const diagnostics = [...evidence.diagnostics];
  const patchLines = [];
  const actions = [];

  for (const [index, suggestion] of (evidence.qualityRepairPlan?.suggestions ?? []).entries()) {
    if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
      actions.push({ ...unsupportedAction(suggestion, index), reason: 'Input evidence is blocked' });
      continue;
    }
    if (!isSupportedSuggestionKind(suggestion.kind) || suggestion.risk !== 'low') {
      actions.push(unsupportedAction(suggestion, index));
      continue;
    }
    actions.push(await supportedCssAction({ suggestion, index, outDir, patchLines, diagnostics }));
  }

  let patchFile = null;
  let patchHash = null;
  if (patchLines.length > 0) {
    const patchesDir = join(outDir, 'patches');
    await mkdir(patchesDir, { recursive: true });
    patchFile = join(patchesDir, 'pixelrosetta-overrides.css');
    await writeFile(patchFile, patchLines.join('\n'), 'utf8');
    patchHash = await hashFile(patchFile);
  }

  for (const action of actions) {
    if (action.supported && action.contentFile === 'patches/pixelrosetta-overrides.css') {
      action.contentHash = patchHash;
      action.preflight.projectFingerprint = evidence.handoff?.project?.fingerprint ?? null;
    }
  }

  const recommendations = [{
    id: 'recommendation.style-entry-import',
    kind: 'style-entry-review',
    targetRole: 'style-entry',
    message: 'Review whether src/styles/pixelrosetta-overrides.css should be imported by the project style entry.',
    futureVersion: 'v9.3'
  }];
  const status = guardedRepairStatus({ actions, diagnostics });
  const plan = {
    schemaVersion: GUARDED_REPAIR_PLAN_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status,
    source: evidence.source,
    project: {
      root: evidence.projectRoot,
      fingerprint: evidence.handoff?.project?.fingerprint ?? null
    },
    actions,
    recommendations,
    diagnostics
  };
  const planFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.guarded-repair-plan.json'), plan);
  return { status, planFile, actions, diagnostics, recommendations };
}
```

- [ ] **Step 5: Run guarded repair tests and verify pass**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js
```

Expected: PASS with 4 tests.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/guarded-repair/evidence.js src/codegen/guarded-repair/create.js tests/guarded-repair.test.js
git commit -m "feat: create guarded repair plans"
```

---

### Task 3: Guarded Repair Apply

**Files:**
- Create: `src/codegen/guarded-repair/apply.js`
- Modify: `tests/guarded-repair.test.js`

**Interfaces:**
- Consumes:
  - `createGuardedRepairPlan(options)` from Task 2
  - `assertAllowedRepairTargetPath(targetPath)` from Task 1
  - `GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION` from Task 1
- Produces:
  - `applyGuardedRepair(options): Promise<ApplyGuardedRepairResult>`
  - `ApplyGuardedRepairResult` shape: `{ schemaVersion, status, dryRun, applied, skipped, diagnostics, touchedFiles, reportPath? }`

- [ ] **Step 1: Add failing apply tests**

Append to `tests/guarded-repair.test.js`:

```js
import { stat } from 'node:fs/promises';

import { applyGuardedRepair } from '../src/codegen/guarded-repair/apply.js';

test('applyGuardedRepair rejects supported actions without acceptance before writing', async () => {
  const fixture = await writeGuardedRepairFixture();
  const created = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(fixture.base, 'v9-apply-unaccepted')
  });

  await assert.rejects(
    () => applyGuardedRepair({
      guardedRepairPlanFile: created.planFile,
      projectRoot: fixture.projectRoot,
      acceptedRepairIds: [],
      outDir: join(fixture.base, 'apply-report-unaccepted')
    }),
    /requires explicit acceptance|not accepted|accepted/i
  );
  await assert.rejects(
    () => stat(join(fixture.projectRoot, 'src/styles/pixelrosetta-overrides.css')),
    /ENOENT/
  );
});

test('applyGuardedRepair dry-runs accepted CSS patch without mutating project', async () => {
  const fixture = await writeGuardedRepairFixture();
  const created = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(fixture.base, 'v9-apply-dry-run')
  });

  const result = await applyGuardedRepair({
    guardedRepairPlanFile: created.planFile,
    projectRoot: fixture.projectRoot,
    acceptedRepairIds: ['repair.shared-override-adjustment.1'],
    dryRun: true,
    outDir: join(fixture.base, 'apply-report-dry-run')
  });

  assert.equal(result.schemaVersion, 'pixelrosetta.guarded-repair-apply-report.v1');
  assert.equal(result.status, 'pass');
  assert.equal(result.dryRun, true);
  assert.equal(result.applied.length, 0);
  assert.equal(result.skipped[0].reason, 'dry-run');
  assert.match(result.reportPath, /pixelrosetta\.guarded-repair-apply-report\.json$/);
  await assert.rejects(
    () => stat(join(fixture.projectRoot, 'src/styles/pixelrosetta-overrides.css')),
    /ENOENT/
  );
});

test('applyGuardedRepair writes only accepted allowlisted CSS patch files', async () => {
  const fixture = await writeGuardedRepairFixture();
  const created = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(fixture.base, 'v9-apply-real')
  });

  const result = await applyGuardedRepair({
    guardedRepairPlanFile: created.planFile,
    projectRoot: fixture.projectRoot,
    acceptedRepairIds: ['repair.shared-override-adjustment.1'],
    dryRun: false,
    outDir: join(fixture.base, 'apply-report-real')
  });

  const target = join(fixture.projectRoot, 'src/styles/pixelrosetta-overrides.css');
  const content = await readFile(target, 'utf8');
  assert.equal(result.status, 'pass');
  assert.equal(result.applied[0].path, target);
  assert.match(content, /pixelrosetta-repair-button-primary/);
  assert.doesNotMatch(content, /:deep|::v-deep|npm install|vite/);
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/guarded-repair/apply.js`.

- [ ] **Step 3: Implement `src/codegen/guarded-repair/apply.js`**

Create:

```js
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import {
  assertSafePath,
  isContainedPath,
  readJsonArtifact,
  writeJsonArtifact
} from '../artifacts.js';
import {
  GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION,
  assertAllowedRepairTargetPath,
  guardedRepairDiagnostic,
  validateCssPatchContent
} from './schema.js';

async function prepareAcceptedAction({ planDir, projectRoot, action }) {
  if (action.supported !== true) {
    throw new Error(`Accepted repair action is unsupported: ${action.id}`);
  }
  const targetPath = assertAllowedRepairTargetPath(action.targetPath);
  const target = resolve(projectRoot, targetPath);
  if (!isContainedPath(projectRoot, target)) {
    throw new Error(`repair target escapes projectRoot: ${action.targetPath}`);
  }
  await assertSafePath(dirname(target), 'target parent', { mustExist: true, leafType: 'directory' });
  const contentFile = resolve(planDir, action.contentFile);
  if (!isContainedPath(planDir, contentFile)) {
    throw new Error(`repair contentFile escapes plan directory: ${action.contentFile}`);
  }
  await assertSafePath(contentFile, 'contentFile', { mustExist: true, leafType: 'file' });
  const content = await readFile(contentFile, 'utf8');
  const diagnostics = validateCssPatchContent(content);
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    throw new Error(`repair content is unsafe: ${diagnostics.map((item) => item.code).join(', ')}`);
  }
  return {
    repairId: action.id,
    target,
    content,
    bytes: Buffer.byteLength(content)
  };
}

export async function applyGuardedRepair({
  guardedRepairPlanFile,
  projectRoot,
  acceptedRepairIds = [],
  dryRun = false,
  outDir = null
} = {}) {
  if (!guardedRepairPlanFile || !projectRoot) {
    throw new Error('applyGuardedRepair requires guardedRepairPlanFile and projectRoot');
  }
  const planFile = await assertSafePath(guardedRepairPlanFile, 'guardedRepairPlanFile', {
    mustExist: true,
    leafType: 'file'
  });
  const planDir = dirname(planFile);
  const resolvedProjectRoot = await assertSafePath(projectRoot, 'projectRoot', {
    mustExist: true,
    leafType: 'directory'
  });
  const plan = await readJsonArtifact(planFile, 'guardedRepairPlanFile', { mustExist: true });
  if (plan.schemaVersion !== 'pixelrosetta.guarded-repair-plan.v1') {
    throw new Error('guardedRepairPlanFile schemaVersion must be pixelrosetta.guarded-repair-plan.v1');
  }
  if (resolve(plan.project?.root ?? '') !== resolve(resolvedProjectRoot)) {
    throw new Error('guarded repair plan project root must match requested projectRoot');
  }
  const accepted = new Set(acceptedRepairIds);
  const supportedActions = (plan.actions ?? []).filter((action) => action.supported === true);
  for (const action of supportedActions) {
    if (!accepted.has(action.id)) {
      throw new Error(`Repair action requires explicit acceptance: ${action.id}`);
    }
  }
  const prepared = [];
  for (const action of plan.actions ?? []) {
    if (!accepted.has(action.id)) continue;
    prepared.push(await prepareAcceptedAction({ planDir, projectRoot: resolvedProjectRoot, action }));
  }

  const applied = [];
  const skipped = [];
  for (const item of prepared) {
    if (dryRun) {
      skipped.push({ repairId: item.repairId, reason: 'dry-run', path: item.target, bytes: item.bytes });
      continue;
    }
    await mkdir(dirname(item.target), { recursive: true });
    await writeFile(item.target, item.content, 'utf8');
    applied.push({ repairId: item.repairId, path: item.target, bytes: item.bytes });
  }

  const report = {
    schemaVersion: GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION,
    status: 'pass',
    dryRun,
    applied,
    skipped,
    diagnostics: [],
    touchedFiles: applied.map((item) => item.path)
  };
  if (!outDir) return report;
  const reportDir = await assertSafePath(outDir, 'outDir', {
    mustExist: false,
    leafType: 'directory',
    allowMissingLeaf: true
  });
  await mkdir(reportDir, { recursive: true });
  const reportPath = await writeJsonArtifact(join(reportDir, 'pixelrosetta.guarded-repair-apply-report.json'), report);
  return { ...report, reportPath };
}
```

Remove the unused `guardedRepairDiagnostic` import if the implementation does not use it.

- [ ] **Step 4: Run guarded repair tests and verify pass**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js
```

Expected: PASS with 7 tests.

- [ ] **Step 5: Run integration safety tests**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js tests/integration-pack.test.js tests/quality.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/guarded-repair/apply.js tests/guarded-repair.test.js
git commit -m "feat: apply guarded repair plans"
```

---

### Task 4: CLI, Public API, And Types

**Files:**
- Modify: `src/cli.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`
- Modify: `tests/cli.test.js`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - `createGuardedRepairPlan(options)` from Task 2
  - `applyGuardedRepair(options)` from Task 3
- Produces:
  - CLI command `guarded-repair-plan`
  - CLI command `apply-guarded-repair`
  - Public exports `createGuardedRepairPlan`, `applyGuardedRepair`
  - TypeScript declarations for v9.1 options/results

- [ ] **Step 1: Add failing CLI and type documentation tests**

Append focused CLI tests to `tests/cli.test.js`:

```js
test('guarded-repair-plan CLI writes v9.1 guarded repair artifacts', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-guarded-repair-'));
  const fixture = await writeCliGuardedRepairFixture(base);
  const outDir = join(base, 'v9');

  const result = runCli([
    'guarded-repair-plan',
    fixture.handoffFile,
    '--quality-repair-plan',
    fixture.qualityRepairPlanFile,
    '--project-root',
    fixture.projectRoot,
    '--out',
    outDir
  ]);

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.match(output.planFile, /pixelrosetta\.guarded-repair-plan\.json$/);
  assert.equal(output.status, 'needs-review');
});

test('apply-guarded-repair CLI dry-runs accepted v9.1 repair actions', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-guarded-apply-'));
  const fixture = await writeCliGuardedRepairFixture(base);
  const outDir = join(base, 'v9');
  const createResult = runCli([
    'guarded-repair-plan',
    fixture.handoffFile,
    '--quality-repair-plan',
    fixture.qualityRepairPlanFile,
    '--project-root',
    fixture.projectRoot,
    '--out',
    outDir
  ]);
  const created = JSON.parse(createResult.stdout);

  const applyResult = runCli([
    'apply-guarded-repair',
    created.planFile,
    '--project-root',
    fixture.projectRoot,
    '--accept',
    'repair.shared-override-adjustment.1',
    '--dry-run',
    '--out',
    join(base, 'apply-report')
  ]);

  assert.equal(applyResult.status, 0, applyResult.stderr);
  const output = JSON.parse(applyResult.stdout);
  assert.equal(output.dryRun, true);
  assert.equal(output.skipped[0].reason, 'dry-run');
});
```

Add helper near other CLI helpers:

```js
async function writeCliGuardedRepairFixture(base) {
  const projectRoot = join(base, 'project');
  const handoffDir = join(base, 'handoff');
  const qualityDir = join(base, 'quality');
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await mkdir(handoffDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  const handoffFile = join(handoffDir, 'pixelrosetta.agent-handoff.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  await writeFile(handoffFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'needs-review',
    project: { root: projectRoot, fingerprint: 'project:fingerprint-a' },
    readiness: { blocking: [], warnings: [], nextActions: [] },
    diagnostics: []
  }), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    status: 'needs-review',
    suggestions: [{
      id: 'repair.shared-override-adjustment.1',
      kind: 'shared-override-adjustment',
      risk: 'low',
      requiresAcceptance: true,
      evidence: ['fixture'],
      proposedChange: {
        cssSelector: '.pixelrosetta-repair-cli',
        cssDeclarations: { 'margin-top': '8px' }
      }
    }],
    diagnostics: []
  }), 'utf8');
  return { projectRoot, handoffFile, qualityRepairPlanFile };
}
```

Add to `tests/vue-codegen.test.js`:

```js
test('public types expose v9.1 guarded repair loop', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(types, /CreateGuardedRepairPlanOptions/);
  assert.match(types, /ApplyGuardedRepairOptions/);
  assert.match(types, /createGuardedRepairPlan/);
  assert.match(types, /applyGuardedRepair/);
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/cli.test.js tests/vue-codegen.test.js
```

Expected: FAIL because CLI commands and types are not wired yet.

- [ ] **Step 3: Wire CLI commands**

Modify `src/cli.js`:

```js
import { applyGuardedRepair } from './codegen/guarded-repair/apply.js';
import { createGuardedRepairPlan } from './codegen/guarded-repair/create.js';
```

Add usage lines:

```js
'pixelrosetta guarded-repair-plan <agent-handoff-json> --quality-repair-plan <file> --project-root <dir> --out <dir>',
'pixelrosetta apply-guarded-repair <guarded-repair-plan-json> --project-root <dir> --accept <repair-id> [--dry-run] [--out <dir>]',
```

Add commands:

```js
async function guardedRepairPlanCommand(args) {
  const handoffFile = args[0];
  const qualityRepairPlanFile = readFlag(args, '--quality-repair-plan');
  const projectRoot = readFlag(args, '--project-root');
  const outDir = readFlag(args, '--out');
  if (!handoffFile || !qualityRepairPlanFile || !projectRoot || !outDir) {
    throw new Error('guarded-repair-plan requires <agent-handoff-json> --quality-repair-plan <file> --project-root <dir> --out <dir>');
  }
  printJson(await createGuardedRepairPlan({ handoffFile, qualityRepairPlanFile, projectRoot, outDir }));
}

async function applyGuardedRepairCommand(args) {
  const guardedRepairPlanFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const acceptedRepairIds = readRepeatedFlag(args, '--accept');
  const outDir = readFlag(args, '--out');
  if (!guardedRepairPlanFile || !projectRoot) {
    throw new Error('apply-guarded-repair requires <guarded-repair-plan-json> --project-root <dir>');
  }
  printJson(await applyGuardedRepair({
    guardedRepairPlanFile,
    projectRoot,
    acceptedRepairIds,
    dryRun: hasFlag(args, '--dry-run'),
    outDir
  }));
}
```

Register:

```js
if (command === 'guarded-repair-plan') {
  await guardedRepairPlanCommand(args);
  return;
}
if (command === 'apply-guarded-repair') {
  await applyGuardedRepairCommand(args);
  return;
}
```

- [ ] **Step 4: Wire public API exports**

Modify `src/core/pipeline.js`:

```js
export { createGuardedRepairPlan } from '../codegen/guarded-repair/create.js';
export { applyGuardedRepair } from '../codegen/guarded-repair/apply.js';
```

- [ ] **Step 5: Add public TypeScript declarations**

Modify `src/types.d.ts`:

```ts
export type GuardedRepairPlanStatus = 'clean' | 'needs-review' | 'blocked';
export type GuardedRepairApplyStatus = 'pass' | 'warn' | 'fail';

export interface CreateGuardedRepairPlanOptions {
  handoffFile: string;
  qualityRepairPlanFile: string;
  projectRoot: string;
  outDir: string;
}

export interface CreateGuardedRepairPlanResult {
  status: GuardedRepairPlanStatus;
  planFile: string;
  actions: Record<string, unknown>[];
  diagnostics: Diagnostic[];
  recommendations: Record<string, unknown>[];
}

export interface ApplyGuardedRepairOptions {
  guardedRepairPlanFile: string;
  projectRoot: string;
  acceptedRepairIds?: string[];
  dryRun?: boolean;
  outDir?: string | null;
}

export interface ApplyGuardedRepairResult {
  schemaVersion: 'pixelrosetta.guarded-repair-apply-report.v1';
  status: GuardedRepairApplyStatus;
  dryRun: boolean;
  applied: Record<string, unknown>[];
  skipped: Record<string, unknown>[];
  diagnostics: Diagnostic[];
  touchedFiles: string[];
  reportPath?: string;
}

export function createGuardedRepairPlan(
  options: CreateGuardedRepairPlanOptions
): Promise<CreateGuardedRepairPlanResult>;
export function applyGuardedRepair(
  options: ApplyGuardedRepairOptions
): Promise<ApplyGuardedRepairResult>;
```

- [ ] **Step 6: Run focused CLI and type tests**

Run:

```bash
pnpm exec node --test tests/cli.test.js tests/vue-codegen.test.js
```

Expected: PASS for CLI and type tests.

- [ ] **Step 7: Commit**

```bash
git add src/cli.js src/core/pipeline.js src/types.d.ts tests/cli.test.js tests/vue-codegen.test.js
git commit -m "feat: expose guarded repair CLI and API"
```

---

### Task 5: MCP Tools

**Files:**
- Modify: `src/mcp/tools.js`
- Modify: `tests/mcp.test.js`

**Interfaces:**
- Consumes:
  - `createGuardedRepairPlan(options)` from Task 2
  - `applyGuardedRepair(options)` from Task 3
- Produces:
  - MCP tool `create_guarded_repair_plan`
  - MCP tool `apply_guarded_repair`

- [ ] **Step 1: Add failing MCP tests**

Append to `tests/mcp.test.js`:

```js
test('create_guarded_repair_plan MCP tool writes v9.1 guarded repair artifact', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-guarded-repair-');
  const fixture = await writeMcpGuardedRepairFixture(base);

  const result = await callPixelRosettaTool('create_guarded_repair_plan', {
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(base, 'v9')
  });

  assert.equal(result.structuredContent.status, 'needs-review');
  assert.match(result.structuredContent.planFile, /pixelrosetta\.guarded-repair-plan\.json$/);
});

test('apply_guarded_repair MCP tool dry-runs accepted v9.1 repair action', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-guarded-apply-');
  const fixture = await writeMcpGuardedRepairFixture(base);
  const created = await callPixelRosettaTool('create_guarded_repair_plan', {
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(base, 'v9')
  });

  const result = await callPixelRosettaTool('apply_guarded_repair', {
    guardedRepairPlanFile: created.structuredContent.planFile,
    projectRoot: fixture.projectRoot,
    acceptedRepairIds: ['repair.shared-override-adjustment.1'],
    dryRun: true,
    outDir: join(base, 'apply-report')
  });

  assert.equal(result.structuredContent.dryRun, true);
  assert.equal(result.structuredContent.skipped[0].reason, 'dry-run');
});
```

Add helper near other MCP fixture helpers:

```js
async function writeMcpGuardedRepairFixture(base) {
  const projectRoot = join(base, 'project');
  const handoffDir = join(base, 'handoff');
  const qualityDir = join(base, 'quality');
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await mkdir(handoffDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  const handoffFile = join(handoffDir, 'pixelrosetta.agent-handoff.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  await writeFile(handoffFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'needs-review',
    project: { root: projectRoot, fingerprint: 'project:fingerprint-a' },
    readiness: { blocking: [], warnings: [], nextActions: [] },
    diagnostics: []
  }), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    status: 'needs-review',
    suggestions: [{
      id: 'repair.shared-override-adjustment.1',
      kind: 'shared-override-adjustment',
      risk: 'low',
      requiresAcceptance: true,
      evidence: ['fixture'],
      proposedChange: {
        cssSelector: '.pixelrosetta-repair-mcp',
        cssDeclarations: { 'margin-top': '8px' }
      }
    }],
    diagnostics: []
  }), 'utf8');
  return { projectRoot, handoffFile, qualityRepairPlanFile };
}
```

- [ ] **Step 2: Run MCP tests and verify failure**

Run:

```bash
pnpm exec node --test tests/mcp.test.js
```

Expected: FAIL because new MCP tools are missing.

- [ ] **Step 3: Add imports and tool definitions**

Modify `src/mcp/tools.js`:

```js
import { applyGuardedRepair } from '../codegen/guarded-repair/apply.js';
import { createGuardedRepairPlan } from '../codegen/guarded-repair/create.js';
```

Add tool definitions:

```js
{
  name: 'create_guarded_repair_plan',
  description: 'Create a PixelRosetta v9.1 guarded repair plan from v8 handoff and v7 quality repair artifacts.',
  inputSchema: {
    type: 'object',
    required: ['handoffFile', 'qualityRepairPlanFile', 'projectRoot', 'outDir'],
    properties: {
      handoffFile: { type: 'string' },
      qualityRepairPlanFile: { type: 'string' },
      projectRoot: { type: 'string' },
      outDir: { type: 'string' }
    }
  }
},
{
  name: 'apply_guarded_repair',
  description: 'Dry-run or apply explicitly accepted PixelRosetta v9.1 guarded repair actions.',
  inputSchema: {
    type: 'object',
    required: ['guardedRepairPlanFile', 'projectRoot'],
    properties: {
      guardedRepairPlanFile: { type: 'string' },
      projectRoot: { type: 'string' },
      acceptedRepairIds: { type: 'array', items: { type: 'string' } },
      dryRun: { type: 'boolean' },
      outDir: { type: 'string' }
    }
  }
}
```

- [ ] **Step 4: Add tool call handlers**

In `callPixelRosettaTool`:

```js
if (name === 'create_guarded_repair_plan') {
  return toolResult(await createGuardedRepairPlan({
    handoffFile: args.handoffFile,
    qualityRepairPlanFile: args.qualityRepairPlanFile,
    projectRoot: args.projectRoot,
    outDir: args.outDir
  }));
}

if (name === 'apply_guarded_repair') {
  return toolResult(await applyGuardedRepair({
    guardedRepairPlanFile: args.guardedRepairPlanFile,
    projectRoot: args.projectRoot,
    acceptedRepairIds: args.acceptedRepairIds ?? [],
    dryRun: Boolean(args.dryRun),
    outDir: args.outDir ?? null
  }));
}
```

- [ ] **Step 5: Run MCP tests and verify pass**

Run:

```bash
pnpm exec node --test tests/mcp.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/mcp/tools.js tests/mcp.test.js
git commit -m "feat: expose guarded repair MCP tools"
```

---

### Task 6: README And Agent Smoke Coverage

**Files:**
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - MCP `create_guarded_repair_plan`
  - MCP `apply_guarded_repair`
  - Existing smoke output for v8 `agentHandoff`
- Produces:
  - README v9.1 section
  - smoke JSON summary with `guardedRepair`

- [ ] **Step 1: Update README with v9.1 flow**

Add after the v8 section:

```md
### v9.1 Guarded Repair Loop

v9.1 turns a v8 handoff and v7 quality repair plan into an explicitly reviewable guarded repair plan:

```bash
node src/cli.js guarded-repair-plan /tmp/pixelrosetta-handoff/pixelrosetta.agent-handoff.json \
  --quality-repair-plan /tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json \
  --project-root /path/to/vue-project \
  --out /tmp/pixelrosetta-v9-repair
```

Apply remains guarded and requires accepted repair ids:

```bash
node src/cli.js apply-guarded-repair /tmp/pixelrosetta-v9-repair/pixelrosetta.guarded-repair-plan.json \
  --project-root /path/to/vue-project \
  --accept repair.shared-override-adjustment.1 \
  --dry-run \
  --out /tmp/pixelrosetta-v9-apply
```

v9.1 supports only low-risk CSS patch writes to PixelRosetta-managed patch files such as `src/styles/pixelrosetta-overrides.css`. It does not run Vite, install dependencies, edit business components, edit style entry files, or apply component mapping/project integration repairs. Those remain reserved for v9.2 and v9.3.
```

Add MCP list entries:

```md
- `create_guarded_repair_plan`
- `apply_guarded_repair`
```

- [ ] **Step 2: Extend smoke script**

In `scripts/smoke-agent.mjs`, after handoff creation:

```js
const guardedRepairDir = join(outDir, 'guarded-repair');
const guardedApplyDir = join(outDir, 'guarded-apply');
```

Add both dirs to directory creation.

After `agentHandoff`, call MCP:

```js
const guardedRepair = await client.request('tools/call', {
  name: 'create_guarded_repair_plan',
  arguments: {
    handoffFile: handoff.structuredContent.handoffFile,
    qualityRepairPlanFile: qualityRepairPlanPath,
    projectRoot: integrationProjectRoot,
    outDir: guardedRepairDir
  }
});
const guardedRepairPlanPath = join(guardedRepairDir, 'pixelrosetta.guarded-repair-plan.json');
const guardedRepairPlan = await readNonEmptyJson(guardedRepairPlanPath, 'Guarded repair smoke');
if (guardedRepairPlan.schemaVersion !== 'pixelrosetta.guarded-repair-plan.v1') {
  throw new Error('guarded repair smoke did not write a v9.1 guarded repair plan');
}
const acceptedRepairIds = (guardedRepairPlan.actions ?? [])
  .filter((action) => action.supported === true)
  .map((action) => action.id);
const guardedApply = await client.request('tools/call', {
  name: 'apply_guarded_repair',
  arguments: {
    guardedRepairPlanFile: guardedRepairPlanPath,
    projectRoot: integrationProjectRoot,
    acceptedRepairIds,
    dryRun: true,
    outDir: guardedApplyDir
  }
});
```

Add to stdout JSON:

```js
guardedRepair: {
  status: guardedRepair.structuredContent.status,
  planFile: guardedRepair.structuredContent.planFile,
  acceptedRepairIds,
  dryRunStatus: guardedApply.structuredContent.status
}
```

- [ ] **Step 3: Update README test**

Add to `tests/vue-codegen.test.js`:

```js
test('README documents v9.1 guarded repair loop and v9.2/v9.3 repair roadmap', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(readme, /v9\.1 Guarded Repair Loop/);
  assert.match(readme, /apply-guarded-repair/);
  assert.match(readme, /v9\.2/);
  assert.match(readme, /v9\.3/);
});
```

- [ ] **Step 4: Run docs and smoke tests**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
pnpm exec node scripts/smoke-agent.mjs
```

Expected: PASS. Smoke JSON includes `guardedRepair`.

- [ ] **Step 5: Commit**

```bash
git add README.md scripts/smoke-agent.mjs tests/vue-codegen.test.js
git commit -m "docs: document guarded repair flow"
```

---

### Task 7: Final Verification And Plan Status Update

**Files:**
- Modify: `docs/superpowers/plans/2026-07-05-pixelrosetta-v9-1-guarded-repair-loop.md`

**Interfaces:**
- Consumes: all v9.1 implementation tasks.
- Produces: local verification evidence and implementation status in this plan file.

- [ ] **Step 1: Run focused v9.1 tests**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js tests/cli.test.js tests/mcp.test.js tests/vue-codegen.test.js
```

Expected: PASS.

- [ ] **Step 2: Run relevant safety regression tests**

Run:

```bash
pnpm exec node --test tests/guarded-repair.test.js tests/integration-pack.test.js tests/quality.test.js tests/handoff.test.js
```

Expected: PASS.

- [ ] **Step 3: Run full test suite**

Run:

```bash
pnpm test
```

Expected: PASS.

- [ ] **Step 4: Run agent smoke**

Run:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: PASS and smoke JSON includes `integrationPack`, `qualityGate`, `agentHandoff`, and `guardedRepair`.

- [ ] **Step 5: Run whitespace and safety scans**

Run:

```bash
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|apply-guarded-repair|guarded-repair-plan" src/codegen src/mcp tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v9-1-guarded-repair-loop.md
```

Expected:

- `git diff --check HEAD`: no output and status 0.
- `componentLibrary` scan: no new singular runtime config outside rejection tests/docs.
- unsafe scan: allowed hits only in denylist code, tests asserting rejection, README/plan documentation, or MCP server process management that already existed.
- guarded repair command names appear only in CLI/MCP/tests/docs/smoke as intended.

- [ ] **Step 6: Update implementation status in this plan**

Add near the top of this file, after the header block:

```md
## Implementation Status (2026-07-05)

Status: implemented and locally verified on branch `pixelrosetta-v6-project-integration-pack`.

- Added v9.1 guarded repair schema, safety checks, and deterministic CSS patch validation.
- Added guarded repair evidence loading and plan creation from v8 handoff plus v7 quality repair plan.
- Added explicit-acceptance guarded apply with dry-run support and allowlisted PixelRosetta CSS patch writes.
- Exposed v9.1 through CLI, MCP, public exports, TypeScript declarations, README, and agent smoke.
- Preserved v9.2 component mapping repair and v9.3 project integration repair as documented future phases.
- Verified with focused v9.1 tests, safety regression tests, `pnpm test`, `pnpm exec node scripts/smoke-agent.mjs`, `git diff --check HEAD`, and safety scans.
```

- [ ] **Step 7: Commit final plan status**

```bash
git add docs/superpowers/plans/2026-07-05-pixelrosetta-v9-1-guarded-repair-loop.md
git commit -m "docs: record v9.1 implementation status"
```

---

## Execution Notes

- Use a fresh subagent per task if running Subagent-Driven Development.
- Review each task before starting the next one.
- Do not commit `.superpowers/sdd/*report.md` scratch files.
- Do not push unless the user explicitly asks.
- Keep v9.1 scoped to low-risk CSS patch repair; do not pull v9.2 or v9.3 implementation into this plan.
