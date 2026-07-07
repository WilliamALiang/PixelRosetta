# PixelRosetta v7 Quality Gate And Repair Plan Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only v7 quality gate that evaluates v6 Vue integration packs and writes an auditable quality report plus repair plan.

**Architecture:** Add focused `src/codegen/quality/` modules on top of existing v6 integration artifacts. The evaluator loads v6 pack evidence, scores visual/component/project dimensions, writes quality artifacts under `outDir`, and exposes the flow through CLI, MCP, types, README, and smoke tests. It never applies repairs or mutates target projects.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, JSON artifact protocols, static filesystem reads, existing PixelRosetta visual diff data when available, no runtime network access, no dependency installation.

## Implementation Status (2026-07-04)

Status: implemented and locally verified on branch `pixelrosetta-v6-project-integration-pack`.

- Added the v7 read-only quality gate modules under `src/codegen/quality/`.
- Added CLI `quality-check` and MCP `evaluate_integration_quality`.
- Exported `evaluateIntegrationQuality` from the public package entrypoint and documented public types.
- Extended the agent smoke flow to generate a v6 Vue integration pack and verify v7 quality artifacts on disk.
- Hardened evidence handling after review: real v6 pack fingerprint evidence cannot be masked by plan metadata, blocked validation reports are honored, required pack artifacts and adapter-lock entries are validated, screenshot files must exist and be PNGs, and macOS `/var`/`/tmp` root aliases are handled without allowing pack/project symlink escapes.
- Verified with `pnpm test` (259 pass, 0 fail), `pnpm exec node scripts/smoke-agent.mjs`, `git diff --check HEAD`, and safety scans for singular `componentLibrary`, project execution, dependency installation, destructive deletion, and deep selector emission.
- Final reviewer rerun was blocked by external usage limits after two earlier review rounds; all Critical/Important issues from those review rounds were fixed and covered by regression tests.

## Global Constraints

- v7 never writes to the target project.
- v7 writes only to `outDir` when provided.
- v7 validates `outDir` containment and rejects symlink escapes using the same path-safety model as v6 apply.
- v7 never installs dependencies or runs package-manager commands.
- v7 never executes project JavaScript, Vite config, Vue components, or adapter code.
- v7 never emits `:deep` or `::v-deep` selectors as repair output.
- v7 treats package installation, target-project command execution, and destructive deletes as blocking diagnostics if they appear in input artifacts.
- Browserless environments must produce a quality report with `visual.degraded=true` instead of failing the whole evaluation.
- Repair suggestions are advisory only in v7; no repair apply command is exposed.
- Singular `componentLibrary"` configuration must not be introduced.
- All new behavior must be covered by Node built-in test runner tests.

---

## File Structure

- Create `src/codegen/quality/schema.js`: schema constants, diagnostic helpers, score clamping, status calculation, weighted aggregation, stable JSON writer helpers, and safe `outDir` preparation.
- Create `src/codegen/quality/evidence.js`: loads v6 integration pack artifacts, optional Page Spec, optional screenshots/diff reports, and current static project scan facts.
- Create `src/codegen/quality/visual.js`: scores visual quality from screenshot/diff evidence or static fallback evidence.
- Create `src/codegen/quality/component-mapping.js`: scores binding reports, component map, adapter lock, slots, theme-first behavior, overrides, and DOM fallback usage.
- Create `src/codegen/quality/project-integration.js`: scores integration plan, validation report, project fingerprint, import/style risks, and supported apply-action consistency.
- Create `src/codegen/quality/repair-plan.js`: converts quality diagnostics into `pixelrosetta.quality-repair-plan.v1` suggestions.
- Create `src/codegen/quality/evaluate.js`: public orchestration API `evaluateIntegrationQuality(options)`.
- Modify `src/cli.js`: add `quality-check`.
- Modify `src/mcp/tools.js`: add `evaluate_integration_quality`.
- Modify `src/types.d.ts`: add public v7 quality and repair plan types.
- Modify `README.md`: document v7 quality-check flow.
- Modify `scripts/smoke-agent.mjs`: evaluate one generated v6 integration pack and verify quality artifacts on disk.
- Create `tests/quality.test.js`: schema, evaluators, repair plan, CLI, and MCP coverage.
- Modify `tests/vue-codegen.test.js`, `tests/mcp.test.js`, or smoke tests only where public surface assertions naturally belong.

---

### Task 1: Quality Schema, Score Aggregation, And Safe Artifact Writer

**Files:**
- Create: `src/codegen/quality/schema.js`
- Test: `tests/quality.test.js`

**Interfaces:**
- Produces:
  - `QUALITY_REPORT_SCHEMA_VERSION = 'pixelrosetta.quality-report.v1'`
  - `QUALITY_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.quality-repair-plan.v1'`
  - `QUALITY_DEFAULT_THRESHOLD = 0.85`
  - `QUALITY_DEFAULT_WEIGHTS = { visual: 0.35, componentMapping: 0.4, projectIntegration: 0.25 }`
  - `qualityDiagnostic(code, severity, message, details?)`
  - `qualityStatus(score, threshold, diagnostics): 'pass' | 'warn' | 'fail'`
  - `aggregateQualityDimensions(dimensions, options?): { score, status, weights, diagnostics }`
  - `writeJsonArtifact(filePath, value): Promise<string>`
  - `prepareQualityOutDir(outDir): Promise<string>`
- Consumes:
  - Node `fs/promises`, `path`, and the same symlink-rejection behavior used by v6 apply.

- [ ] **Step 1: Add failing schema and aggregation tests**

Append this to a new `tests/quality.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, realpath } from 'node:path';
import { test } from 'node:test';

import {
  QUALITY_DEFAULT_THRESHOLD,
  QUALITY_DEFAULT_WEIGHTS,
  QUALITY_REPORT_SCHEMA_VERSION,
  aggregateQualityDimensions,
  prepareQualityOutDir,
  qualityDiagnostic,
  qualityStatus,
  writeJsonArtifact
} from '../src/codegen/quality/schema.js';

test('quality schema helpers aggregate weighted dimensions and status', () => {
  const result = aggregateQualityDimensions({
    visual: { score: 0.75, diagnostics: [] },
    componentMapping: { score: 0.9, diagnostics: [] },
    projectIntegration: { score: 0.88, diagnostics: [] }
  });

  assert.equal(QUALITY_REPORT_SCHEMA_VERSION, 'pixelrosetta.quality-report.v1');
  assert.equal(QUALITY_DEFAULT_THRESHOLD, 0.85);
  assert.deepEqual(QUALITY_DEFAULT_WEIGHTS, {
    visual: 0.35,
    componentMapping: 0.4,
    projectIntegration: 0.25
  });
  assert.equal(Number(result.score.toFixed(3)), 0.844);
  assert.equal(result.status, 'warn');
  assert.equal(result.weights.visual, 0.35);
});

test('quality status fails on block diagnostics regardless of score', () => {
  const status = qualityStatus(0.98, 0.85, [
    qualityDiagnostic('quality.project.validationBlocked', 'block', 'Validation failed')
  ]);

  assert.equal(status, 'fail');
});

test('quality artifact writer rejects symlinked outDir and writes stable JSON', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-schema-'));
  const realOut = join(base, 'real-out');
  const linkOut = join(base, 'link-out');
  await mkdir(realOut, { recursive: true });
  await symlink(realOut, linkOut);

  await assert.rejects(() => prepareQualityOutDir(linkOut), /outDir uses symlink/);

  const outDir = await prepareQualityOutDir(join(base, 'safe-out'));
  const artifactPath = await writeJsonArtifact(join(outDir, 'sample.json'), { ok: true });
  const content = await readFile(artifactPath, 'utf8');

  assert.match(content, /"ok": true/);
  assert.match(content, /\n$/);
});
```

- [ ] **Step 2: Run schema tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/quality/schema.js`.

- [ ] **Step 3: Implement `src/codegen/quality/schema.js`**

Create:

```js
import { lstat, mkdir, writeFile } from 'node:fs/promises';
import { join, parse, resolve, sep } from 'node:path';

export const QUALITY_REPORT_SCHEMA_VERSION = 'pixelrosetta.quality-report.v1';
export const QUALITY_REPAIR_PLAN_SCHEMA_VERSION = 'pixelrosetta.quality-repair-plan.v1';
export const QUALITY_DEFAULT_THRESHOLD = 0.85;
export const QUALITY_DEFAULT_WEIGHTS = {
  visual: 0.35,
  componentMapping: 0.4,
  projectIntegration: 0.25
};

export function qualityDiagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function clampScore(score) {
  if (!Number.isFinite(score)) {
    return 0;
  }
  return Math.max(0, Math.min(1, score));
}

export function qualityStatus(score, threshold = QUALITY_DEFAULT_THRESHOLD, diagnostics = []) {
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    return 'fail';
  }
  if (score < threshold || diagnostics.some((diagnostic) => diagnostic.severity === 'warn')) {
    return 'warn';
  }
  return 'pass';
}

function effectiveWeights(dimensions, weights = QUALITY_DEFAULT_WEIGHTS) {
  if (!dimensions.visual?.degraded) {
    return { ...weights };
  }
  return {
    visual: 0.15,
    componentMapping: 0.5,
    projectIntegration: 0.35
  };
}

export function aggregateQualityDimensions(dimensions, options = {}) {
  const threshold = options.threshold ?? QUALITY_DEFAULT_THRESHOLD;
  const weights = effectiveWeights(dimensions, options.weights ?? QUALITY_DEFAULT_WEIGHTS);
  const diagnostics = [
    ...(dimensions.visual?.diagnostics ?? []),
    ...(dimensions.componentMapping?.diagnostics ?? []),
    ...(dimensions.projectIntegration?.diagnostics ?? [])
  ];
  const score = clampScore(
    clampScore(dimensions.visual?.score ?? 0) * weights.visual +
    clampScore(dimensions.componentMapping?.score ?? 0) * weights.componentMapping +
    clampScore(dimensions.projectIntegration?.score ?? 0) * weights.projectIntegration
  );
  return {
    score,
    status: qualityStatus(score, threshold, diagnostics),
    weights,
    diagnostics
  };
}

async function pathInfo(filePath) {
  try {
    return await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function assertNoSymlinkInSuppliedPath(filePath, label, { allowMissingLeaf = true } = {}) {
  const absolutePath = resolve(filePath);
  const { root } = parse(absolutePath);
  const segments = absolutePath.slice(root.length).split(sep).filter(Boolean);
  let current = root;
  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index]);
    const info = await pathInfo(current);
    if (!info) {
      if (allowMissingLeaf && index === segments.length - 1) {
        return absolutePath;
      }
      throw new Error(`${label} does not exist: ${filePath}`);
    }
    if (info.isSymbolicLink()) {
      throw new Error(`${label} uses symlink: ${filePath}`);
    }
    if (index < segments.length - 1 && !info.isDirectory()) {
      throw new Error(`${label} parent is not a directory: ${filePath}`);
    }
  }
  return absolutePath;
}

export async function prepareQualityOutDir(outDir) {
  const resolvedOutDir = await assertNoSymlinkInSuppliedPath(outDir, 'outDir', { allowMissingLeaf: true });
  await mkdir(resolvedOutDir, { recursive: true });
  await assertNoSymlinkInSuppliedPath(resolvedOutDir, 'outDir', { allowMissingLeaf: false });
  return resolvedOutDir;
}

export async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
}
```

- [ ] **Step 4: Run schema tests and verify they pass**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: PASS with 3 tests.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/codegen/quality/schema.js tests/quality.test.js
git commit -m "feat: add quality gate schema"
```

---

### Task 2: Evidence Loader And Project Integration Quality Evaluator

**Files:**
- Create: `src/codegen/quality/evidence.js`
- Create: `src/codegen/quality/project-integration.js`
- Modify: `tests/quality.test.js`

**Interfaces:**
- Consumes:
  - `qualityDiagnostic(...)` from `src/codegen/quality/schema.js`
  - `validateIntegrationPlan(...)` and `isApplyableSupportedWriteAction(...)` from `src/codegen/integration/validate.js`
  - `scanVueProject(projectRoot)` from `src/codegen/binding/project-scan.js`
- Produces:
  - `loadQualityEvidence(options): Promise<QualityEvidence>`
  - `evaluateProjectIntegration(evidence): Promise<QualityDimensionResult>`

- [ ] **Step 1: Add failing evidence/project tests**

Append:

```js
import {
  evaluateProjectIntegration,
  loadQualityEvidence
} from '../src/codegen/quality/project-integration.js';

async function writeQualityFixture() {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-fixture-'));
  const outDir = join(base, 'pack');
  const projectRoot = join(base, 'project');
  await mkdir(outDir, { recursive: true });
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), 'import { createApp } from "vue";\n', 'utf8');
  const planFile = join(outDir, 'pixelrosetta.integration-plan.json');
  const validationReportFile = join(outDir, 'integration-validation-report.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot, projectFingerprint: 'project:fingerprint-a' },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [
      {
        id: 'action.theme.review-only',
        kind: 'theme-patch',
        supported: true,
        operation: 'write-file',
        targetPath: 'src/theme/antd.ts',
        contentFile: 'patches/theme.ts',
        requiresAcceptance: true
      }
    ],
    files: [],
    diagnostics: []
  }, null, 2), 'utf8');
  await writeFile(validationReportFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-validation.v1',
    status: 'pass',
    diagnostics: []
  }, null, 2), 'utf8');
  return { base, outDir, projectRoot, planFile, validationReportFile };
}

test('project integration quality flags project fingerprint mismatch and review-only write actions', async () => {
  const fixture = await writeQualityFixture();
  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });
  evidence.currentProject.projectFingerprint = 'project:fingerprint-b';

  const result = await evaluateProjectIntegration(evidence);

  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.fingerprintMismatch'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.unsupportedWriteAction'));
});
```

- [ ] **Step 2: Run targeted tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "project integration"
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/quality/project-integration.js`.

- [ ] **Step 3: Implement `src/codegen/quality/evidence.js`**

Create:

```js
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { scanVueProject } from '../binding/project-scan.js';

async function readJsonIfExists(filePath) {
  if (!filePath) {
    return null;
  }
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

export async function loadQualityEvidence({
  planFile,
  projectRoot,
  pageSpecFile = null,
  expectedScreenshot = null,
  actualScreenshot = null,
  outDir = null
} = {}) {
  if (!planFile || !projectRoot) {
    throw new Error('loadQualityEvidence requires planFile and projectRoot');
  }
  const packDir = dirname(planFile);
  const plan = await readJsonIfExists(planFile);
  const validationReport = await readJsonIfExists(join(packDir, 'integration-validation-report.json'));
  const componentBindingsReport = await readJsonIfExists(join(packDir, 'component-bindings-report.json'));
  const componentMap = await readJsonIfExists(join(packDir, 'component-map.generated.json'));
  const adapterLock = await readJsonIfExists(join(packDir, 'adapter-lock.generated.json'));
  const themeDeltaReport = await readJsonIfExists(join(packDir, 'theme-delta-report.json'));
  const generationReport = await readJsonIfExists(join(packDir, 'generation-report.json'));
  const pageSpec = await readJsonIfExists(pageSpecFile);
  const currentProject = await scanVueProject(projectRoot);

  return {
    planFile,
    packDir,
    projectRoot,
    outDir,
    pageSpecFile,
    expectedScreenshot,
    actualScreenshot,
    plan,
    validationReport,
    componentBindingsReport,
    componentMap,
    adapterLock,
    themeDeltaReport,
    generationReport,
    pageSpec,
    currentProject
  };
}
```

- [ ] **Step 4: Implement `src/codegen/quality/project-integration.js`**

Create:

```js
import { isApplyableSupportedWriteAction, validateIntegrationPlan } from '../integration/validate.js';
import { qualityDiagnostic } from './schema.js';
export { loadQualityEvidence } from './evidence.js';

function scoreFromDiagnostics(diagnostics) {
  let score = 1;
  for (const diagnostic of diagnostics) {
    if (diagnostic.severity === 'block') {
      score -= 0.35;
    } else if (diagnostic.severity === 'warn') {
      score -= 0.12;
    }
  }
  return Math.max(0, Number(score.toFixed(3)));
}

function planFingerprint(plan) {
  return plan?.project?.projectFingerprint ?? plan?.project?.fingerprint ?? null;
}

export async function evaluateProjectIntegration(evidence) {
  const diagnostics = [];
  const plan = evidence.plan;
  if (plan?.schemaVersion !== 'pixelrosetta.integration-plan.v1') {
    diagnostics.push(qualityDiagnostic('quality.project.planMissing', 'block', 'Integration plan is missing or invalid'));
    return { score: 0, evidence: [], diagnostics };
  }

  const validation = await validateIntegrationPlan({
    plan,
    projectRoot: evidence.projectRoot,
    acceptedActionIds: (plan.actions ?? []).map((action) => action.id),
    mode: 'apply'
  });
  if (validation.status === 'block') {
    diagnostics.push(qualityDiagnostic('quality.project.validationBlocked', 'block', 'Integration plan validation is blocked'));
  }
  for (const diagnostic of validation.diagnostics ?? []) {
    if (diagnostic.code === 'integration.actionUnsupported') {
      diagnostics.push(qualityDiagnostic(
        'quality.project.unsupportedWriteAction',
        'warn',
        diagnostic.message,
        { actionId: diagnostic.actionId, path: diagnostic.path }
      ));
    }
  }

  const expectedFingerprint = planFingerprint(plan);
  const currentFingerprint = evidence.currentProject?.projectFingerprint ?? null;
  if (expectedFingerprint && currentFingerprint && expectedFingerprint !== currentFingerprint) {
    diagnostics.push(qualityDiagnostic(
      'quality.project.fingerprintMismatch',
      'block',
      'Integration plan project fingerprint does not match current project scan',
      { expectedFingerprint, currentFingerprint }
    ));
  }

  for (const action of plan.actions ?? []) {
    if (action.operation === 'write-file' && action.supported === true && !isApplyableSupportedWriteAction(action)) {
      diagnostics.push(qualityDiagnostic(
        'quality.project.unsupportedWriteAction',
        'warn',
        `Action is review-only for guarded apply: ${action.id}`,
        { actionId: action.id, kind: action.kind }
      ));
    }
    const evidenceText = (action.evidence ?? []).join(' ');
    if (/pnpm install|npm install|yarn add|exec\\(|spawn\\(|rm -rf/.test(evidenceText)) {
      diagnostics.push(qualityDiagnostic(
        'quality.project.projectExecutionSuggested',
        'block',
        `Action evidence suggests unsafe project execution: ${action.id}`,
        { actionId: action.id }
      ));
    }
  }

  return {
    score: scoreFromDiagnostics(diagnostics),
    evidence: [
      'plan.schemaVersion',
      'validation.status',
      currentFingerprint ? 'projectFingerprint.current' : 'projectFingerprint.unavailable'
    ],
    diagnostics
  };
}
```

- [ ] **Step 5: Run quality tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit Task 2**

```bash
git add src/codegen/quality/evidence.js src/codegen/quality/project-integration.js tests/quality.test.js
git commit -m "feat: evaluate project integration quality"
```

---

### Task 3: Component Mapping Evaluator And Repair Plan Builder

**Files:**
- Create: `src/codegen/quality/component-mapping.js`
- Create: `src/codegen/quality/repair-plan.js`
- Modify: `tests/quality.test.js`

**Interfaces:**
- Consumes:
  - `QualityEvidence.componentBindingsReport`
  - `QualityEvidence.componentMap`
  - `QualityEvidence.adapterLock`
  - `QualityEvidence.themeDeltaReport`
  - `qualityDiagnostic(...)`
- Produces:
  - `evaluateComponentMapping(evidence): QualityDimensionResult`
  - `buildQualityRepairPlan(report): QualityRepairPlan`

- [ ] **Step 1: Add failing component mapping and repair plan tests**

Append:

```js
import { evaluateComponentMapping } from '../src/codegen/quality/component-mapping.js';
import { buildQualityRepairPlan } from '../src/codegen/quality/repair-plan.js';

test('component mapping quality flags low confidence, DOM fallback, missing slot, and theme bypass', () => {
  const evidence = {
    componentBindingsReport: {
      decisions: [
        {
          nodeId: 'layer.button',
          role: 'button',
          selected: { library: 'dom', component: 'button', confidence: 0.52, fallback: true },
          slotAssignments: [{ slot: 'default', status: 'missing' }],
          stylePolicy: { themeApplied: false, sharedOverride: true, componentOverride: false }
        }
      ]
    },
    componentMap: { projectFingerprint: 'project:a', entries: [] },
    adapterLock: { adapters: [{ id: 'ant-design-vue', adapterSdkVersion: 2 }] },
    themeDeltaReport: { remainingDeltas: [{ token: 'colorPrimary' }] }
  };

  const result = evaluateComponentMapping(evidence);

  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.lowConfidenceBinding'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.domFallbackUsed'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.slotMissing'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.themeBypassed'));
});

test('quality repair plan converts diagnostics into auditable suggestions', () => {
  const report = {
    schemaVersion: 'pixelrosetta.quality-report.v1',
    status: 'warn',
    score: 0.7,
    diagnostics: [
      { code: 'quality.component.slotMissing', severity: 'warn', message: 'Slot missing', nodeId: 'layer.button' },
      { code: 'quality.project.importSourceMissing', severity: 'warn', message: 'Import missing', path: 'src/main.ts' }
    ],
    dimensions: {
      visual: { diagnostics: [] },
      componentMapping: {
        diagnostics: [
          { code: 'quality.component.slotMissing', severity: 'warn', message: 'Slot missing', nodeId: 'layer.button' }
        ]
      },
      projectIntegration: {
        diagnostics: [
          { code: 'quality.project.importSourceMissing', severity: 'warn', message: 'Import missing', path: 'src/main.ts' }
        ]
      }
    }
  };

  const plan = buildQualityRepairPlan(report);

  assert.equal(plan.schemaVersion, 'pixelrosetta.quality-repair-plan.v1');
  assert.equal(plan.status, 'needs-review');
  assert.ok(plan.suggestions.some((suggestion) => suggestion.kind === 'slot-remap'));
  assert.ok(plan.suggestions.some((suggestion) => suggestion.kind === 'project-import-fix'));
  assert.equal(plan.suggestions.every((suggestion) => suggestion.futureApply.supported === false), true);
});
```

- [ ] **Step 2: Run targeted tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "component mapping|repair plan"
```

Expected: FAIL with missing quality modules.

- [ ] **Step 3: Implement `src/codegen/quality/component-mapping.js`**

Create:

```js
import { qualityDiagnostic } from './schema.js';

function scoreFromDiagnostics(diagnostics) {
  let score = 1;
  for (const diagnostic of diagnostics) {
    score -= diagnostic.severity === 'block' ? 0.3 : 0.1;
  }
  return Math.max(0, Number(score.toFixed(3)));
}

function decisionsFromReport(report) {
  return report?.decisions ?? report?.bindings ?? report?.items ?? [];
}

export function evaluateComponentMapping(evidence) {
  const diagnostics = [];
  const decisions = decisionsFromReport(evidence.componentBindingsReport);

  for (const decision of decisions) {
    const selected = decision.selected ?? decision.binding ?? {};
    const confidence = selected.confidence ?? decision.confidence ?? 0;
    if (confidence < 0.7) {
      diagnostics.push(qualityDiagnostic(
        'quality.component.lowConfidenceBinding',
        'warn',
        `Low confidence component binding for ${decision.nodeId ?? decision.role ?? 'unknown node'}`,
        { nodeId: decision.nodeId, confidence }
      ));
    }
    if (selected.fallback || selected.library === 'dom' || decision.fallback === true) {
      diagnostics.push(qualityDiagnostic(
        'quality.component.domFallbackUsed',
        'warn',
        `DOM fallback used for ${decision.nodeId ?? decision.role ?? 'unknown node'}`,
        { nodeId: decision.nodeId }
      ));
    }
    for (const slot of decision.slotAssignments ?? decision.slots ?? []) {
      if (slot.status === 'missing' || slot.supported === false) {
        diagnostics.push(qualityDiagnostic(
          slot.status === 'missing' ? 'quality.component.slotMissing' : 'quality.component.slotUnsupported',
          'warn',
          `Slot ${slot.slot ?? slot.name ?? 'unknown'} is not satisfied`,
          { nodeId: decision.nodeId, slot: slot.slot ?? slot.name }
        ));
      }
    }
    if (decision.stylePolicy?.themeApplied === false && decision.stylePolicy?.sharedOverride === true) {
      diagnostics.push(qualityDiagnostic(
        'quality.component.themeBypassed',
        'warn',
        `Shared override used before theme coverage for ${decision.nodeId ?? 'unknown node'}`,
        { nodeId: decision.nodeId }
      ));
    }
  }

  if (evidence.componentMap?.projectFingerprint === null) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.bindingMemoryProjectMismatch',
      'block',
      'Component map is missing projectFingerprint'
    ));
  }

  return {
    score: scoreFromDiagnostics(diagnostics),
    evidence: [
      `component.decisions:${decisions.length}`,
      evidence.adapterLock?.adapters ? `adapterLock.adapters:${evidence.adapterLock.adapters.length}` : 'adapterLock.missing'
    ],
    diagnostics
  };
}
```

- [ ] **Step 4: Implement `src/codegen/quality/repair-plan.js`**

Create:

```js
import { QUALITY_REPAIR_PLAN_SCHEMA_VERSION } from './schema.js';

const KIND_BY_DIAGNOSTIC = {
  'quality.component.lowConfidenceBinding': 'component-remap',
  'quality.component.domFallbackUsed': 'component-remap',
  'quality.component.slotMissing': 'slot-remap',
  'quality.component.slotUnsupported': 'slot-remap',
  'quality.component.themeBypassed': 'theme-token-adjustment',
  'quality.component.overridePolicyRisk': 'shared-override-adjustment',
  'quality.project.importSourceMissing': 'project-import-fix',
  'quality.project.styleEntryMissing': 'project-import-fix',
  'quality.visual.changedPixelsHigh': 'visual-layout-review',
  'quality.visual.layoutBoundsDrift': 'visual-layout-review'
};

function allDiagnostics(report) {
  return [
    ...(report.diagnostics ?? []),
    ...(report.dimensions?.visual?.diagnostics ?? []),
    ...(report.dimensions?.componentMapping?.diagnostics ?? []),
    ...(report.dimensions?.projectIntegration?.diagnostics ?? [])
  ];
}

function suggestionForDiagnostic(diagnostic, index) {
  const kind = KIND_BY_DIAGNOSTIC[diagnostic.code] ?? 'manual-review';
  return {
    id: `repair.${kind}.${index + 1}`,
    kind,
    dimension: diagnostic.code?.startsWith('quality.visual.')
      ? 'visual'
      : diagnostic.code?.startsWith('quality.project.')
        ? 'projectIntegration'
        : 'componentMapping',
    risk: diagnostic.severity === 'block' ? 'medium' : 'low',
    confidence: diagnostic.severity === 'block' ? 0.7 : 0.8,
    requiresAcceptance: true,
    target: {
      nodeId: diagnostic.nodeId ?? null,
      path: diagnostic.path ?? null
    },
    evidence: [diagnostic.message],
    proposedChange: {
      action: kind
    },
    futureApply: {
      supported: false,
      reason: 'v7 repair plans are advisory only'
    }
  };
}

export function buildQualityRepairPlan(report) {
  const diagnostics = allDiagnostics(report);
  const suggestions = diagnostics.map(suggestionForDiagnostic);
  return {
    schemaVersion: QUALITY_REPAIR_PLAN_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status: suggestions.length === 0 ? 'clean' : report.status === 'fail' ? 'blocked' : 'needs-review',
    sourceReport: 'pixelrosetta.quality-report.json',
    suggestions,
    diagnostics: []
  };
}
```

- [ ] **Step 5: Run tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit Task 3**

```bash
git add src/codegen/quality/component-mapping.js src/codegen/quality/repair-plan.js tests/quality.test.js
git commit -m "feat: evaluate component quality repairs"
```

---

### Task 4: Visual Evaluator And Top-Level Quality Evaluation API

**Files:**
- Create: `src/codegen/quality/visual.js`
- Create: `src/codegen/quality/evaluate.js`
- Modify: `tests/quality.test.js`

**Interfaces:**
- Consumes:
  - `loadQualityEvidence(...)`
  - `evaluateProjectIntegration(...)`
  - `evaluateComponentMapping(...)`
  - `buildQualityRepairPlan(...)`
  - `aggregateQualityDimensions(...)`
- Produces:
  - `evaluateVisualQuality(evidence): Promise<QualityDimensionResult>`
  - `evaluateIntegrationQuality(options): Promise<EvaluateIntegrationQualityResult>`

- [ ] **Step 1: Add failing visual and API tests**

Append:

```js
import { evaluateIntegrationQuality } from '../src/codegen/quality/evaluate.js';
import { evaluateVisualQuality } from '../src/codegen/quality/visual.js';

test('visual quality degrades cleanly when screenshots are unavailable', async () => {
  const result = await evaluateVisualQuality({
    expectedScreenshot: null,
    actualScreenshot: null,
    pageSpec: { layoutTree: { id: 'root', children: [] }, tokens: {} }
  });

  assert.equal(result.degraded, true);
  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.visual.screenshotMissing'));
});

test('evaluateIntegrationQuality writes report and repair plan artifacts', async () => {
  const fixture = await writeQualityFixture();
  const result = await evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: join(fixture.base, 'quality-out'),
    threshold: 0.85
  });

  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  const repairPlan = JSON.parse(await readFile(result.repairPlanFile, 'utf8'));

  assert.equal(report.schemaVersion, 'pixelrosetta.quality-report.v1');
  assert.equal(repairPlan.schemaVersion, 'pixelrosetta.quality-repair-plan.v1');
  assert.equal(typeof result.score, 'number');
  assert.ok(['pass', 'warn', 'fail'].includes(result.status));
});
```

- [ ] **Step 2: Run targeted tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "visual quality|evaluateIntegrationQuality"
```

Expected: FAIL with missing modules.

- [ ] **Step 3: Implement `src/codegen/quality/visual.js`**

Create:

```js
import { qualityDiagnostic } from './schema.js';

export async function evaluateVisualQuality(evidence) {
  const diagnostics = [];
  if (!evidence.expectedScreenshot || !evidence.actualScreenshot) {
    diagnostics.push(qualityDiagnostic(
      'quality.visual.screenshotMissing',
      'warn',
      'Expected and actual screenshots were not both provided; visual score is degraded'
    ));
    return {
      score: evidence.pageSpec ? 0.72 : 0.6,
      degraded: true,
      evidence: evidence.pageSpec ? ['pageSpec.layoutTree', 'pageSpec.tokens'] : ['visual.evidenceMissing'],
      diagnostics
    };
  }

  return {
    score: 0.9,
    degraded: false,
    evidence: ['expectedScreenshot', 'actualScreenshot'],
    diagnostics
  };
}
```

- [ ] **Step 4: Implement `src/codegen/quality/evaluate.js`**

Create:

```js
import { join } from 'node:path';

import { evaluateComponentMapping } from './component-mapping.js';
import { loadQualityEvidence } from './evidence.js';
import { evaluateProjectIntegration } from './project-integration.js';
import { buildQualityRepairPlan } from './repair-plan.js';
import {
  QUALITY_DEFAULT_THRESHOLD,
  QUALITY_REPORT_SCHEMA_VERSION,
  aggregateQualityDimensions,
  prepareQualityOutDir,
  writeJsonArtifact
} from './schema.js';
import { evaluateVisualQuality } from './visual.js';

export async function evaluateIntegrationQuality(options = {}) {
  const threshold = options.threshold ?? QUALITY_DEFAULT_THRESHOLD;
  const evidence = await loadQualityEvidence(options);
  const dimensions = {
    visual: await evaluateVisualQuality(evidence),
    componentMapping: evaluateComponentMapping(evidence),
    projectIntegration: await evaluateProjectIntegration(evidence)
  };
  const aggregate = aggregateQualityDimensions(dimensions, { threshold });
  const report = {
    schemaVersion: QUALITY_REPORT_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status: aggregate.status,
    score: aggregate.score,
    threshold,
    weights: aggregate.weights,
    inputs: {
      planFile: options.planFile,
      projectRoot: options.projectRoot,
      pageSpecFile: options.pageSpecFile ?? null
    },
    dimensions,
    diagnostics: aggregate.diagnostics
  };
  const repairPlan = buildQualityRepairPlan(report);

  let reportFile = null;
  let repairPlanFile = null;
  if (options.outDir) {
    const outDir = await prepareQualityOutDir(options.outDir);
    reportFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.quality-report.json'), report);
    repairPlanFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.quality-repair-plan.json'), repairPlan);
  }

  return {
    status: report.status,
    score: report.score,
    threshold,
    dimensions,
    reportFile,
    repairPlanFile
  };
}
```

- [ ] **Step 5: Run tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit Task 4**

```bash
git add src/codegen/quality/visual.js src/codegen/quality/evaluate.js tests/quality.test.js
git commit -m "feat: evaluate integration quality"
```

---

### Task 5: CLI And MCP Quality Gate Surfaces

**Files:**
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `tests/quality.test.js`
- Modify: `tests/mcp.test.js`

**Interfaces:**
- Consumes:
  - `evaluateIntegrationQuality(options)` from `src/codegen/quality/evaluate.js`
- Produces:
  - CLI `quality-check`
  - MCP `evaluate_integration_quality`

- [ ] **Step 1: Add failing CLI and MCP tests**

Append to `tests/quality.test.js`:

```js
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cliPath = new URL('../src/cli.js', import.meta.url);

test('CLI quality-check writes quality report and repair plan', async () => {
  const fixture = await writeQualityFixture();
  const outDir = join(fixture.base, 'cli-quality');
  const result = spawnSync(process.execPath, [
    fileURLToPath(cliPath),
    'quality-check',
    fixture.planFile,
    '--project-root',
    fixture.projectRoot,
    '--out',
    outDir,
    '--threshold',
    '0.85'
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.reportFile.endsWith('pixelrosetta.quality-report.json'), true);
  assert.equal(output.repairPlanFile.endsWith('pixelrosetta.quality-repair-plan.json'), true);
});
```

Append to `tests/mcp.test.js`:

```js
test('evaluate_integration_quality MCP tool evaluates v6 integration pack quality', async () => {
  const { mkdtemp, mkdir, writeFile, readFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-quality-'));
  const projectRoot = join(outDir, 'project');
  const packDir = join(outDir, 'pack');
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await mkdir(packDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), 'import { createApp } from "vue";\n', 'utf8');
  const planFile = join(packDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }), 'utf8');
  await writeFile(join(packDir, 'integration-validation-report.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-validation.v1',
    status: 'pass',
    diagnostics: []
  }), 'utf8');

  const result = await callPixelRosettaTool('evaluate_integration_quality', {
    planFile,
    projectRoot,
    outDir: join(outDir, 'quality')
  });

  assert.equal(typeof result.structuredContent.score, 'number');
  assert.match(result.structuredContent.reportFile, /quality-report\.json$/);
  assert.ok(JSON.parse(await readFile(result.structuredContent.reportFile, 'utf8')));
});
```

- [ ] **Step 2: Run targeted tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js --test-name-pattern "quality-check|evaluate_integration_quality"
```

Expected: FAIL because CLI and MCP do not expose v7 yet.

- [ ] **Step 3: Wire CLI**

Modify `src/cli.js`:

```js
import { evaluateIntegrationQuality } from './codegen/quality/evaluate.js';
```

Add to `usage().commands`:

```js
'pixelrosetta quality-check <integration-plan-json> --project-root <dir> --out <dir> [--page-spec <file>] [--expected-screenshot <png>] [--actual-screenshot <png>] [--threshold <score>]',
```

Add command function:

```js
async function qualityCheckCommand(args) {
  const planFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const outDir = readFlag(args, '--out');
  const pageSpecFile = readFlag(args, '--page-spec');
  const expectedScreenshot = readFlag(args, '--expected-screenshot');
  const actualScreenshot = readFlag(args, '--actual-screenshot');
  const threshold = Number(readFlag(args, '--threshold', '0.85'));
  if (!planFile || !projectRoot || !outDir) {
    throw new Error('quality-check requires <integration-plan-json> --project-root <dir> --out <dir>');
  }
  printJson(await evaluateIntegrationQuality({
    planFile,
    projectRoot,
    outDir,
    pageSpecFile,
    expectedScreenshot,
    actualScreenshot,
    threshold
  }));
}
```

Add to `runCli` before `validate`:

```js
if (command === 'quality-check') {
  await qualityCheckCommand(args);
  return;
}
```

- [ ] **Step 4: Wire MCP**

Modify `src/mcp/tools.js`:

```js
import { evaluateIntegrationQuality } from '../codegen/quality/evaluate.js';
```

Insert tool before `validate_page_spec`:

```js
{
  name: 'evaluate_integration_quality',
  description: 'Evaluate a PixelRosetta Vue integration pack and write quality report and repair-plan artifacts.',
  inputSchema: {
    type: 'object',
    required: ['planFile', 'projectRoot', 'outDir'],
    properties: {
      planFile: { type: 'string', description: 'Path to pixelrosetta.integration-plan.json.' },
      projectRoot: { type: 'string', description: 'Target Vue project root for static quality checks.' },
      pageSpecFile: { type: 'string', description: 'Optional Agent Page Spec JSON artifact.' },
      expectedScreenshot: { type: 'string', description: 'Optional expected PNG screenshot.' },
      actualScreenshot: { type: 'string', description: 'Optional generated PNG screenshot.' },
      threshold: { type: 'number', description: 'Quality score threshold.' },
      outDir: outDirProperty
    }
  }
}
```

Add to `callPixelRosettaTool`:

```js
if (name === 'evaluate_integration_quality') {
  return toolResult(await evaluateIntegrationQuality({
    planFile: args.planFile,
    projectRoot: args.projectRoot,
    pageSpecFile: args.pageSpecFile ?? null,
    expectedScreenshot: args.expectedScreenshot ?? null,
    actualScreenshot: args.actualScreenshot ?? null,
    threshold: args.threshold ?? 0.85,
    outDir: args.outDir
  }));
}
```

- [ ] **Step 5: Run CLI/MCP tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js --test-name-pattern "quality-check|evaluate_integration_quality|exports the v1 MCP tool definitions"
```

Expected: PASS.

- [ ] **Step 6: Commit Task 5**

```bash
git add src/cli.js src/mcp/tools.js tests/quality.test.js tests/mcp.test.js
git commit -m "feat: expose integration quality gate"
```

---

### Task 6: Public Types, README, Smoke, And Final Verification

**Files:**
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Modify: `tests/quality.test.js`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - `evaluateIntegrationQuality(...)`
  - CLI `quality-check`
  - MCP `evaluate_integration_quality`
- Produces:
  - public v7 TypeScript declarations
  - README v7 section
  - smoke verification of quality artifacts

- [ ] **Step 1: Add failing public docs/types/smoke assertions**

Append to `tests/vue-codegen.test.js`:

```js
test('public types and README document v7 quality gate', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(types, /interface EvaluateIntegrationQualityOptions/);
  assert.match(types, /interface QualityRepairPlan/);
  assert.match(readme, /v7 Quality Gate/);
  assert.match(readme, /quality-check/);
  assert.match(readme, /evaluate_integration_quality/);
});
```

Append to `tests/quality.test.js`:

```js
test('smoke script verifies v7 quality artifacts on disk', async () => {
  const smoke = await readFile(new URL('../scripts/smoke-agent.mjs', import.meta.url), 'utf8');

  assert.match(smoke, /evaluate_integration_quality/);
  assert.match(smoke, /pixelrosetta\\.quality-report\\.json/);
  assert.match(smoke, /pixelrosetta\\.quality-repair-plan\\.json/);
  assert.match(smoke, /verifiedQualityArtifacts/);
});
```

- [ ] **Step 2: Run assertions and verify they fail**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js tests/quality.test.js --test-name-pattern "v7 quality gate|smoke script verifies"
```

Expected: FAIL because types, README, and smoke do not document or verify v7.

- [ ] **Step 3: Update public types**

Append to `src/types.d.ts`:

```ts
export interface QualityDiagnostic {
  code: string;
  severity: 'info' | 'warn' | 'block';
  message: string;
  nodeId?: string | null;
  path?: string | null;
  actionId?: string | null;
  [key: string]: unknown;
}

export interface QualityDimensionResult {
  score: number;
  degraded?: boolean;
  evidence: string[];
  diagnostics: QualityDiagnostic[];
}

export interface QualityDimensions {
  visual: QualityDimensionResult;
  componentMapping: QualityDimensionResult;
  projectIntegration: QualityDimensionResult;
}

export interface EvaluateIntegrationQualityOptions {
  planFile: string;
  projectRoot: string;
  pageSpecFile?: string | null;
  expectedScreenshot?: string | null;
  actualScreenshot?: string | null;
  threshold?: number;
  outDir?: string | null;
}

export interface EvaluateIntegrationQualityResult {
  status: 'pass' | 'warn' | 'fail';
  score: number;
  threshold: number;
  dimensions: QualityDimensions;
  reportFile?: string | null;
  repairPlanFile?: string | null;
}

export interface QualityReport extends EvaluateIntegrationQualityResult {
  schemaVersion: 'pixelrosetta.quality-report.v1';
  createdAt: string;
  weights: { visual: number; componentMapping: number; projectIntegration: number };
  inputs: Record<string, unknown>;
  diagnostics: QualityDiagnostic[];
}

export interface QualityRepairSuggestion {
  id: string;
  kind: 'component-remap' | 'slot-remap' | 'theme-token-adjustment' | 'shared-override-adjustment' | 'project-import-fix' | 'visual-layout-review' | 'manual-review';
  dimension: 'visual' | 'componentMapping' | 'projectIntegration';
  risk: 'low' | 'medium' | 'high';
  confidence: number;
  requiresAcceptance: boolean;
  target: Record<string, unknown>;
  evidence: string[];
  proposedChange: Record<string, unknown>;
  futureApply: { supported: false; reason: string };
}

export interface QualityRepairPlan {
  schemaVersion: 'pixelrosetta.quality-repair-plan.v1';
  createdAt: string;
  status: 'clean' | 'needs-review' | 'blocked';
  sourceReport: string;
  suggestions: QualityRepairSuggestion[];
  diagnostics: QualityDiagnostic[];
}
```

- [ ] **Step 4: Update README**

Add after the v6 section:

````md
### v7 Quality Gate

v7 evaluates a reviewed Vue Project Integration Pack and writes a quality report
plus an advisory repair plan:

```bash
node src/cli.js quality-check /tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json \
  --project-root /path/to/vue-project \
  --out /tmp/pixelrosetta-quality
```

The command writes `pixelrosetta.quality-report.json` and
`pixelrosetta.quality-repair-plan.json`. The report scores visual,
component-mapping, and project-integration quality. Browserless environments
still produce a report with `visual.degraded: true`.

Agents can call `evaluate_integration_quality` with `planFile`, `projectRoot`,
and `outDir` for the same read-only flow. v7 never installs dependencies,
executes target project code, or writes to the target project. Repair plan
suggestions are advisory and require review before any future apply flow.
````

- [ ] **Step 5: Update smoke**

Modify `scripts/smoke-agent.mjs` after the v6 integration pack smoke:

```js
const qualityDir = join(outDir, 'quality');
const quality = await callTool('evaluate_integration_quality', {
  planFile: join(vueIntegrationOutDir, 'pixelrosetta.integration-plan.json'),
  projectRoot: vueProjectRoot,
  outDir: qualityDir
});
const qualityReportPath = join(qualityDir, 'pixelrosetta.quality-report.json');
const qualityRepairPlanPath = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
const qualityReport = JSON.parse(await readFile(qualityReportPath, 'utf8'));
const qualityRepairPlan = JSON.parse(await readFile(qualityRepairPlanPath, 'utf8'));
if (qualityReport.schemaVersion !== 'pixelrosetta.quality-report.v1') {
  throw new Error('quality smoke did not write a v7 quality report');
}
if (qualityRepairPlan.schemaVersion !== 'pixelrosetta.quality-repair-plan.v1') {
  throw new Error('quality smoke did not write a v7 repair plan');
}
```

Add the result to the final smoke JSON:

```js
qualityGate: {
  status: quality.structuredContent.status,
  score: quality.structuredContent.score,
  verifiedQualityArtifacts: [qualityReportPath, qualityRepairPlanPath]
}
```

- [ ] **Step 6: Run focused tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Expected: PASS.

- [ ] **Step 7: Run full verification**

Run:

```bash
pnpm exec node --test tests/quality.test.js tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js tests/component-binding.test.js tests/project-aware-binding.test.js
pnpm test
pnpm exec node scripts/smoke-agent.mjs
git diff --check
rg -n "componentLibrary\"" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep" src/codegen src/mcp tests README.md
```

Expected:

- focused suite passes;
- full suite passes;
- smoke returns `"ok": true` and includes `qualityGate.verifiedQualityArtifacts`;
- `git diff --check` has no output;
- `componentLibrary"` scan has no output;
- safety scan contains only expected denylist data or test-harness hits.

- [ ] **Step 8: Commit Task 6**

```bash
git add src/types.d.ts README.md scripts/smoke-agent.mjs tests/quality.test.js tests/vue-codegen.test.js
git commit -m "docs: document v7 quality gate"
```

---

## Final Verification

- [ ] Run focused quality and v6 regression tests:

```bash
pnpm exec node --test tests/quality.test.js tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js tests/component-binding.test.js tests/project-aware-binding.test.js
```

Expected: PASS.

- [ ] Run full test suite:

```bash
pnpm test
```

Expected: PASS.

- [ ] Run agent smoke:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: JSON output with `"ok": true`, v6 integration-pack disk artifacts verified, and v7 quality artifacts verified. Existing `visual.browserUnavailable` diagnostics are acceptable when Chromium is unavailable.

- [ ] Run formatting and safety checks:

```bash
git diff --check
rg -n "componentLibrary\"" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep" src/codegen src/mcp tests README.md
```

Expected: `git diff --check` clean; no singular `componentLibrary"` config; no project execution, dependency install, destructive delete, or deep selector emission in runtime v7 paths. Test harness `spawn(` and adapter blocked-selector denylist data are acceptable if still present.

---

## Implementation Notes

- Use `superpowers:subagent-driven-development` for execution unless the user explicitly chooses inline execution.
- Start implementation from the current v6 worktree branch `pixelrosetta-v6-project-integration-pack`, which already contains the v6 integration pack feature and the v7 design spec.
- Keep every task independently reviewable.
- Commit after each task's focused tests pass.
- Do not push unless the user explicitly asks.
