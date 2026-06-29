# PixelRosetta v4 Production Repair Loop And React Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade PixelRosetta from a v3 pixel-repair runtime into a production repair loop that can iterate toward visual convergence, manage durable goldens, and emit higher-fidelity React artifacts while preserving source traceability.

**Architecture:** Keep Agent Page Spec as the single factual contract. v4 adds an orchestrated repair loop over v3 screenshot, diff, repair-plan, and apply steps; expands deterministic patch types; and introduces React generation profiles that remain traceable back to source layer ids. Browser-dependent evidence must stay explicit: real screenshots and goldens are used when available, and browser-unavailable environments return diagnostics instead of claiming pixel verification.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing PixelRosetta CLI/MCP modules, v3 visual diff and repair modules, Playwright when local browser support is available, no network-required runtime dependency.

## Global Constraints

- Do not commit or push unless the user explicitly asks.
- Preserve Agent Page Spec as the source of truth; generated code and repair suggestions must not override unsupported source facts silently.
- Key v4 code paths must include concise bilingual comments in English and Chinese.
- All new behavior must be covered with Node built-in test runner tests.
- Browser-unavailable environments must return deterministic diagnostics, not fake visual success.
- Repair loops must be bounded by caller-provided iteration and patch limits.

---

## Current State

- [x] v3 exposes a stdio MCP server for agents.
- [x] v3 can export Page Spec, render preview HTML, capture screenshots when a browser is available, and compare PNGs.
- [x] v3 diff reports include clustered changed-pixel analysis.
- [x] v3 can create repair plans and apply bounded HTML/CSS repairs.
- [x] v3 can generate static HTML and React MVP artifacts.
- [x] v3 has a deterministic browser-unavailable golden test path.

---

## Non-Goals For v4

- Cloud-hosted visual comparison service.
- Manual visual editor.
- Unbounded autonomous repairs.
- Full PSD importer.
- Framework-specific application scaffolding beyond source-traceable React artifacts.
- Claiming pixel-perfect fidelity for unsupported Sketch features.

---

## File Structure

- Create `src/repair/loop.js`: bounded repair-loop orchestrator with dependency injection for tests.
- Modify `src/cli.js`: add `repair-loop` and `convert` commands.
- Modify `src/mcp/tools.js`: add `run_repair_loop` and `convert_design_to_react` tools.
- Create `tests/repair-loop.test.js`: repair-loop convergence and browser-unavailable tests.
- Modify `src/repair/plan.js`: classify richer patch types from diff clusters and Page Spec facts.
- Modify `src/repair/apply-html.js`: apply additional source-matched CSS patch types.
- Modify `tests/repair.test.js`: expanded patch planner and applier tests.
- Create `scripts/update-goldens.mjs`: manifest-driven golden capture/update command.
- Create `tests/golden-update.test.js`: deterministic golden update command tests.
- Modify `fixtures/evaluation/manifest.json`: add golden metadata fields without fake baselines.
- Modify `src/codegen/react.js`: add React generation profiles and component extraction helpers.
- Create `tests/react-fidelity.test.js`: React fidelity profile tests.
- Modify `src/types.d.ts`: export v4 public option and result types.
- Modify `package.json`: add `golden:update` script.
- Modify `README.md`: document v4 repair loop, React fidelity profiles, golden update flow, and agent tools.

---

### Task 1: Bounded Repair Loop Orchestrator

**Files:**
- Create: `src/repair/loop.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/types.d.ts`
- Test: `tests/repair-loop.test.js`

**Interfaces:**
- Consumes:
  - `capturePreviewScreenshot({ previewPath, outDir, viewport })`
  - `compareScreenshots({ actualPath, expectedPath, outDir, threshold })`
  - `createRepairPlan({ pageSpec, diffReport, outDir })`
  - `applyHtmlRepairPlan({ generatedDir, repairPlan, maxPatches })`
- Produces:
  - `runHtmlRepairLoop(input, dependencies?)`
  - Input shape:

```js
{
  generatedDir: '/tmp/generated-html',
  pageSpec: { schemaVersion: '1.0.0', layoutTree: {}, diagnostics: [] },
  expectedPath: '/tmp/reference.png',
  outDir: '/tmp/repair-loop',
  viewport: { width: 390, height: 844 },
  threshold: 0.01,
  maxIterations: 3,
  maxPatchesPerIteration: 5
}
```

- Return shape:

```js
{
  status: 'passed' | 'repaired' | 'blocked' | 'failed',
  iterations: [
    {
      index: 1,
      screenshotPath: '/tmp/repair-loop/iteration-1/screenshot/preview.png',
      diffReportPath: '/tmp/repair-loop/iteration-1/diff/report.json',
      repairPlanPath: '/tmp/repair-loop/iteration-1/repair/repair-plan.json',
      repairReportPath: '/tmp/generated-html/repair-report.json',
      valid: false,
      changedRatio: 0.12,
      diagnostics: []
    }
  ],
  diagnostics: []
}
```

- [x] **Step 1: Write failing repair-loop convergence tests**

Create `tests/repair-loop.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { runHtmlRepairLoop } from '../src/repair/loop.js';

const pageSpec = {
  schemaVersion: '1.0.0',
  layoutTree: {
    id: 'layout-root',
    sourceLayerIds: ['root'],
    geometry: { x: 0, y: 0, width: 100, height: 100 },
    children: [
      {
        id: 'layout-primary-button',
        sourceLayerIds: ['primary-button'],
        geometry: { x: 10, y: 10, width: 20, height: 10 },
        children: []
      }
    ]
  },
  diagnostics: []
};

test('runHtmlRepairLoop stops after diff convergence', async () => {
  const generatedDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-generated-'));
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-'));
  await writeFile(join(generatedDir, 'index.html'), '<main></main>', 'utf8');
  await writeFile(join(generatedDir, 'styles.css'), '.pr-primary-button { left: 10px; }', 'utf8');

  let compareCalls = 0;
  const result = await runHtmlRepairLoop({
    generatedDir,
    pageSpec,
    expectedPath: join(outDir, 'expected.png'),
    outDir,
    maxIterations: 3,
    maxPatchesPerIteration: 2
  }, {
    capturePreviewScreenshot: async ({ outDir: screenshotDir }) => ({
      screenshotPath: join(screenshotDir, 'preview.png'),
      viewport: { width: 390, height: 844 },
      diagnostics: []
    }),
    compareScreenshots: async () => {
      compareCalls += 1;
      return compareCalls === 1
        ? {
            valid: false,
            changedRatio: 0.2,
            diffImagePath: join(outDir, `diff-${compareCalls}.png`),
            diagnostics: [],
            analysis: {
              classification: 'localized',
              clusters: [
                {
                  bounds: { x: 12, y: 10, width: 20, height: 10 },
                  changedPixels: 200,
                  changedRatio: 0.2
                }
              ]
            }
          }
        : {
            valid: true,
            changedRatio: 0,
            diffImagePath: join(outDir, `diff-${compareCalls}.png`),
            diagnostics: [],
            analysis: { classification: 'none', clusters: [] }
          };
    },
    createRepairPlan: async () => ({
      suggestions: [
        {
          id: 'repair-primary-button-0',
          sourceLayerIds: ['primary-button'],
          patchType: 'css-geometry',
          patch: { left: 12, top: 10, width: 20, height: 10 }
        }
      ],
      diagnostics: []
    }),
    applyHtmlRepairPlan: async () => ({
      applied: [{ id: 'repair-primary-button-0' }],
      skipped: [],
      diagnostics: [],
      reportPath: join(generatedDir, 'repair-report.json')
    })
  });

  assert.equal(result.status, 'repaired');
  assert.equal(result.iterations.length, 2);
  assert.equal(result.iterations[0].valid, false);
  assert.equal(result.iterations[1].valid, true);
});
```

- [x] **Step 2: Write failing browser-unavailable loop test**

Append to `tests/repair-loop.test.js`:

```js
test('runHtmlRepairLoop blocks deterministically when screenshot capture is unavailable', async () => {
  const generatedDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-browserless-generated-'));
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-loop-browserless-'));
  await writeFile(join(generatedDir, 'index.html'), '<main></main>', 'utf8');
  await writeFile(join(generatedDir, 'styles.css'), '', 'utf8');

  const result = await runHtmlRepairLoop({
    generatedDir,
    pageSpec,
    expectedPath: join(outDir, 'expected.png'),
    outDir,
    maxIterations: 3
  }, {
    capturePreviewScreenshot: async ({ outDir: screenshotDir }) => ({
      screenshotPath: join(screenshotDir, 'preview.png'),
      viewport: { width: 390, height: 844 },
      diagnostics: [
        {
          code: 'visual.browserUnavailable',
          severity: 'warning',
          message: 'No Playwright-compatible Chromium browser is available.'
        }
      ]
    })
  });

  assert.equal(result.status, 'blocked');
  assert.equal(result.iterations.length, 1);
  assert.equal(result.diagnostics[0].code, 'visual.browserUnavailable');
});
```

- [x] **Step 3: Run repair-loop tests to verify RED**

Run:

```bash
node --test tests/repair-loop.test.js
```

Expected: fail with module not found for `src/repair/loop.js`.

- [x] **Step 4: Implement `runHtmlRepairLoop`**

Create `src/repair/loop.js`:

```js
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { applyHtmlRepairPlan as defaultApplyHtmlRepairPlan } from './apply-html.js';
import { createRepairPlan as defaultCreateRepairPlan } from './plan.js';
import { compareScreenshots as defaultCompareScreenshots } from '../visual/diff.js';
import { capturePreviewScreenshot as defaultCapturePreviewScreenshot } from '../visual/screenshot.js';

const defaultViewport = { width: 390, height: 844 };

function compactDiagnostics(diagnostics = []) {
  return diagnostics.map((diagnostic) => ({
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnostic.message
  }));
}

async function writeJson(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function statusForFinal(iterations, blockedDiagnostics) {
  if (blockedDiagnostics.length > 0) {
    return 'blocked';
  }
  if (iterations.at(-1)?.valid && iterations.length === 1) {
    return 'passed';
  }
  if (iterations.at(-1)?.valid) {
    return 'repaired';
  }
  return 'failed';
}

export async function runHtmlRepairLoop(input, dependencies = {}) {
  // v4 EN: The production loop is bounded and evidence-driven; every iteration writes artifacts.
  // v4 中文：生产修复循环有明确上限，并以证据为驱动；每一轮都会写出产物。
  const capturePreviewScreenshot = dependencies.capturePreviewScreenshot ?? defaultCapturePreviewScreenshot;
  const compareScreenshots = dependencies.compareScreenshots ?? defaultCompareScreenshots;
  const createRepairPlan = dependencies.createRepairPlan ?? defaultCreateRepairPlan;
  const applyHtmlRepairPlan = dependencies.applyHtmlRepairPlan ?? defaultApplyHtmlRepairPlan;
  const maxIterations = Number(input.maxIterations ?? 3);
  const maxPatchesPerIteration = Number(input.maxPatchesPerIteration ?? 5);
  const viewport = input.viewport ?? defaultViewport;
  const threshold = Number(input.threshold ?? 0.01);
  const iterations = [];
  const diagnostics = [];

  await mkdir(input.outDir, { recursive: true });

  for (let index = 1; index <= maxIterations; index += 1) {
    const iterationDir = join(input.outDir, `iteration-${index}`);
    const screenshotDir = join(iterationDir, 'screenshot');
    const diffDir = join(iterationDir, 'diff');
    const repairDir = join(iterationDir, 'repair');
    await Promise.all([screenshotDir, diffDir, repairDir].map((dir) => mkdir(dir, { recursive: true })));

    const screenshot = await capturePreviewScreenshot({
      previewPath: join(input.generatedDir, 'index.html'),
      outDir: screenshotDir,
      viewport
    });
    const screenshotDiagnostics = compactDiagnostics(screenshot.diagnostics);
    if (screenshotDiagnostics.length > 0) {
      diagnostics.push(...screenshotDiagnostics);
      iterations.push({
        index,
        screenshotPath: screenshot.screenshotPath,
        valid: false,
        changedRatio: null,
        diagnostics: screenshotDiagnostics
      });
      break;
    }

    const diffReport = await compareScreenshots({
      actualPath: screenshot.screenshotPath,
      expectedPath: input.expectedPath,
      outDir: diffDir,
      threshold
    });
    const diffReportPath = join(diffDir, 'report.json');
    await writeJson(diffReportPath, diffReport);

    const iteration = {
      index,
      screenshotPath: screenshot.screenshotPath,
      diffReportPath,
      valid: diffReport.valid,
      changedRatio: diffReport.changedRatio,
      diagnostics: compactDiagnostics(diffReport.diagnostics)
    };
    iterations.push(iteration);

    if (diffReport.valid) {
      break;
    }

    const repairPlan = await createRepairPlan({
      pageSpec: input.pageSpec,
      diffReport,
      outDir: repairDir
    });
    iteration.repairPlanPath = repairPlan.planPath ?? join(repairDir, 'repair-plan.json');
    const repairReport = await applyHtmlRepairPlan({
      generatedDir: input.generatedDir,
      repairPlan,
      maxPatches: maxPatchesPerIteration
    });
    iteration.repairReportPath = repairReport.reportPath;
    if ((repairReport.applied ?? []).length === 0) {
      diagnostics.push({
        code: 'repairLoop.noPatchesApplied',
        severity: 'warning',
        message: 'Repair loop stopped because no patches were applied.'
      });
      break;
    }
  }

  const result = {
    status: statusForFinal(iterations, diagnostics.filter((diagnostic) => diagnostic.code.startsWith('visual.'))),
    iterations,
    diagnostics
  };
  await writeJson(join(input.outDir, 'repair-loop-report.json'), result);
  return result;
}
```

- [x] **Step 5: Expose `repair-loop` through CLI and MCP**

Modify `src/cli.js`:

```js
import { runHtmlRepairLoop } from './repair/loop.js';
```

Add usage:

```js
'pixelrosetta repair-loop <generated-dir> <page-spec-json> <expected-png> --out <dir> --max-iterations <n> --threshold <ratio>',
```

Add command:

```js
async function repairLoopCommand(args) {
  const generatedDir = args[0];
  const pageSpecFile = args[1];
  const expectedPath = args[2];
  const outDir = readFlag(args, '--out');
  const maxIterations = Number(readFlag(args, '--max-iterations', '3'));
  const threshold = Number(readFlag(args, '--threshold', '0.01'));
  if (!generatedDir || !pageSpecFile || !expectedPath || !outDir) {
    throw new Error('repair-loop requires <generated-dir> <page-spec-json> <expected-png> --out <dir>');
  }

  const pageSpec = JSON.parse(await readFile(pageSpecFile, 'utf8'));
  printJson(await runHtmlRepairLoop({ generatedDir, pageSpec, expectedPath, outDir, maxIterations, threshold }));
}
```

Route in `runCli`:

```js
if (command === 'repair-loop') {
  await repairLoopCommand(args);
  return;
}
```

Modify `src/mcp/tools.js`:

```js
import { runHtmlRepairLoop } from '../repair/loop.js';
```

Add tool:

```js
{
  name: 'run_repair_loop',
  description: 'Run a bounded screenshot, diff, repair, and verify loop over generated HTML artifacts.',
  inputSchema: {
    type: 'object',
    required: ['generatedDir', 'pageSpecFile', 'expectedPath', 'outDir'],
    properties: {
      generatedDir: { type: 'string' },
      pageSpecFile: { type: 'string' },
      expectedPath: { type: 'string' },
      outDir: outDirProperty,
      maxIterations: { type: 'number' },
      maxPatchesPerIteration: { type: 'number' },
      threshold: { type: 'number' },
      viewport: {
        type: 'object',
        properties: {
          width: { type: 'number' },
          height: { type: 'number' }
        }
      }
    }
  }
}
```

Add handler:

```js
async function repairLoopTool(args) {
  const pageSpec = JSON.parse(await readFile(args.pageSpecFile, 'utf8'));
  return toolResult(await runHtmlRepairLoop({
    generatedDir: args.generatedDir,
    pageSpec,
    expectedPath: args.expectedPath,
    outDir: args.outDir,
    maxIterations: args.maxIterations ?? 3,
    maxPatchesPerIteration: args.maxPatchesPerIteration ?? 5,
    threshold: args.threshold ?? 0.01,
    viewport: args.viewport
  }));
}
```

Route:

```js
if (name === 'run_repair_loop') {
  return repairLoopTool(args);
}
```

- [x] **Step 6: Run verification**

Run:

```bash
node --test tests/repair-loop.test.js
node --test tests/mcp.test.js
pnpm test
```

Expected: repair-loop tests, MCP tool list tests, and full suite pass.

---

### Task 2: Expanded Deterministic Repair Patch Types

**Files:**
- Modify: `src/repair/plan.js`
- Modify: `src/repair/apply-html.js`
- Modify: `tests/repair.test.js`

**Interfaces:**
- Consumes: v3 `createRepairPlan({ pageSpec, diffReport, outDir })` and `applyHtmlRepairPlan({ generatedDir, repairPlan, maxPatches })`.
- Produces additional supported patch types:
  - `css-fill`
  - `css-opacity`
  - `css-border`
  - `css-radius`
  - `css-text`
  - `css-shadow`
  - `css-z-index`

- [x] **Step 1: Write failing tests for visual-style repair suggestions**

Append to `tests/repair.test.js`:

```js
test('createRepairPlan classifies visual style drift from Page Spec facts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-repair-style-'));
  const pageSpec = {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 100, height: 100 },
      children: [
        {
          id: 'button',
          sourceLayerIds: ['primary-button'],
          geometry: { x: 10, y: 10, width: 40, height: 20 },
          styles: {
            fills: ['#123456'],
            radius: 8,
            borders: [{ width: 1, color: '#000000', style: 'solid' }],
            shadows: [{ x: 0, y: 2, blur: 4, spread: 0, color: '#00000033' }]
          },
          opacity: 0.8,
          zIndex: 3,
          text: { content: 'Start', fontSize: 16, lineHeight: 20, fontWeight: 600 },
          children: []
        }
      ]
    },
    diagnostics: []
  };
  const diffReport = {
    analysis: {
      classification: 'localized',
      clusters: [
        {
          bounds: { x: 10, y: 10, width: 40, height: 20 },
          changedPixels: 20,
          changedRatio: 0.01,
          channels: { color: 0.8, alpha: 0.1, geometry: 0.1 }
        }
      ]
    }
  };

  const plan = await createRepairPlan({ pageSpec, diffReport, outDir });
  assert.ok(plan.suggestions.some((suggestion) => suggestion.patchType === 'css-fill'));
  assert.ok(plan.suggestions.some((suggestion) => suggestion.patchType === 'css-radius'));
  assert.ok(plan.suggestions.every((suggestion) => suggestion.sourceLayerIds.includes('primary-button')));
});
```

- [x] **Step 2: Write failing tests for applying expanded patch types**

Append to `tests/repair.test.js`:

```js
test('applyHtmlRepairPlan applies expanded CSS patch types by source selector', async () => {
  const generatedDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-repair-expanded-'));
  await writeFile(join(generatedDir, 'styles.css'), [
    '.pr-primary-button {',
    '  background: #111111;',
    '  opacity: 1;',
    '  border-radius: 4px;',
    '  border: 1px solid #000000;',
    '  box-shadow: none;',
    '  z-index: 1;',
    '  font-size: 14px;',
    '}',
    ''
  ].join('\n'), 'utf8');

  const report = await applyHtmlRepairPlan({
    generatedDir,
    maxPatches: 7,
    repairPlan: {
      suggestions: [
        { id: 'fill', sourceLayerIds: ['primary-button'], patchType: 'css-fill', patch: { background: '#123456' } },
        { id: 'opacity', sourceLayerIds: ['primary-button'], patchType: 'css-opacity', patch: { opacity: 0.8 } },
        { id: 'radius', sourceLayerIds: ['primary-button'], patchType: 'css-radius', patch: { radius: 8 } },
        { id: 'border', sourceLayerIds: ['primary-button'], patchType: 'css-border', patch: { width: 2, style: 'solid', color: '#ff0000' } },
        { id: 'shadow', sourceLayerIds: ['primary-button'], patchType: 'css-shadow', patch: { value: '0px 2px 4px 0px #00000033' } },
        { id: 'z', sourceLayerIds: ['primary-button'], patchType: 'css-z-index', patch: { zIndex: 3 } },
        { id: 'text', sourceLayerIds: ['primary-button'], patchType: 'css-text', patch: { fontSize: 16, lineHeight: 20, fontWeight: 600 } }
      ]
    }
  });

  const css = await readFile(join(generatedDir, 'styles.css'), 'utf8');
  assert.equal(report.applied.length, 7);
  assert.match(css, /background: #123456;/);
  assert.match(css, /opacity: 0.8;/);
  assert.match(css, /border-radius: 8px;/);
  assert.match(css, /border: 2px solid #ff0000;/);
  assert.match(css, /box-shadow: 0px 2px 4px 0px #00000033;/);
  assert.match(css, /z-index: 3;/);
  assert.match(css, /font-size: 16px;/);
  assert.match(css, /line-height: 20px;/);
  assert.match(css, /font-weight: 600;/);
});
```

- [x] **Step 3: Run repair tests to verify RED**

Run:

```bash
node --test tests/repair.test.js
```

Expected: fail because expanded patch types are not planned or applied yet.

- [x] **Step 4: Implement patch type planning**

Modify `src/repair/plan.js`:

```js
function styleSuggestionsForNode(node, cluster, index) {
  const sourceId = node.sourceLayerIds[0];
  const suggestions = [];
  const channels = cluster.channels ?? {};
  const base = {
    sourceLayerIds: node.sourceLayerIds,
    confidence: 0.68,
    cluster
  };

  if ((channels.color ?? 0) >= 0.5 && node.styles?.fills?.[0]) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-fill`,
      patchType: 'css-fill',
      reason: 'Color-dominant diff overlaps a filled Page Spec node.',
      patch: { background: node.styles.fills[0] }
    });
  }
  if (typeof node.opacity === 'number' && node.opacity !== 1) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-opacity`,
      patchType: 'css-opacity',
      reason: 'Node opacity is explicit in Page Spec.',
      patch: { opacity: node.opacity }
    });
  }
  if (typeof node.styles?.radius === 'number') {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-radius`,
      patchType: 'css-radius',
      reason: 'Node radius is explicit in Page Spec.',
      patch: { radius: node.styles.radius }
    });
  }
  const border = node.styles?.borders?.[0];
  if (border) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-border`,
      patchType: 'css-border',
      reason: 'Node border is explicit in Page Spec.',
      patch: { width: border.width, style: border.style ?? 'solid', color: border.color }
    });
  }
  const shadow = node.styles?.shadows?.[0];
  if (shadow) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-shadow`,
      patchType: 'css-shadow',
      reason: 'Node shadow is explicit in Page Spec.',
      patch: { value: `${shadow.x}px ${shadow.y}px ${shadow.blur}px ${shadow.spread}px ${shadow.color}` }
    });
  }
  if (typeof node.zIndex === 'number') {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-z-index`,
      patchType: 'css-z-index',
      reason: 'Node z-index is explicit in Page Spec.',
      patch: { zIndex: node.zIndex }
    });
  }
  if (node.text) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-text`,
      patchType: 'css-text',
      reason: 'Node text metrics are explicit in Page Spec.',
      patch: {
        fontSize: node.text.fontSize,
        lineHeight: node.text.lineHeight,
        fontWeight: node.text.fontWeight
      }
    });
  }
  return suggestions;
}
```

Inside `createRepairPlan`, after the geometry suggestion is pushed, append:

```js
suggestions.push(...styleSuggestionsForNode(match.node, cluster, index));
```

- [x] **Step 5: Implement expanded HTML repair application**

Modify `patchBlock` in `src/repair/apply-html.js`:

```js
if (suggestion.patchType === 'css-radius') {
  return replaceDeclaration(block, 'border-radius', px(suggestion.patch.radius));
}
if (suggestion.patchType === 'css-border') {
  return replaceDeclaration(
    block,
    'border',
    `${px(suggestion.patch.width)} ${suggestion.patch.style ?? 'solid'} ${suggestion.patch.color}`
  );
}
if (suggestion.patchType === 'css-shadow') {
  return replaceDeclaration(block, 'box-shadow', suggestion.patch.value);
}
if (suggestion.patchType === 'css-z-index') {
  return replaceDeclaration(block, 'z-index', suggestion.patch.zIndex);
}
if (suggestion.patchType === 'css-text') {
  return [
    ['font-size', suggestion.patch.fontSize === undefined ? undefined : px(suggestion.patch.fontSize)],
    ['line-height', suggestion.patch.lineHeight === undefined ? undefined : px(suggestion.patch.lineHeight)],
    ['font-weight', suggestion.patch.fontWeight]
  ].filter(([, value]) => value !== undefined).reduce(
    (current, [property, value]) => replaceDeclaration(current, property, value),
    block
  );
}
```

Update supported patch list:

```js
const supportedPatchTypes = [
  'css-geometry',
  'css-fill',
  'css-opacity',
  'css-border',
  'css-radius',
  'css-text',
  'css-shadow',
  'css-z-index'
];
```

- [x] **Step 6: Run verification**

Run:

```bash
node --test tests/repair.test.js
node --test tests/repair-loop.test.js
pnpm test
```

Expected: expanded repair tests, repair loop tests, and full suite pass.

---

### Task 3: Golden Baseline Update Command

**Files:**
- Create: `scripts/update-goldens.mjs`
- Modify: `fixtures/evaluation/manifest.json`
- Modify: `package.json`
- Test: `tests/golden-update.test.js`

**Interfaces:**
- Consumes:
  - `fixtures/evaluation/manifest.json`
  - existing sketch archive factories from `tests/helpers/sketch-archive.js`
  - `exportPageSpec`
  - `writeHtmlPreview`
  - `capturePreviewScreenshot`
- Produces:
  - `node scripts/update-goldens.mjs --manifest fixtures/evaluation/manifest.json --out fixtures/evaluation/goldens`
  - JSON report:

```js
{
  ok: true,
  updated: [],
  skipped: [
    {
      id: 'typography-rich-text',
      code: 'visual.browserUnavailable',
      message: 'No Playwright-compatible Chromium browser is available.'
    }
  ]
}
```

- [x] **Step 1: Write failing golden update tests**

Create `tests/golden-update.test.js`:

```js
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const scriptPath = new URL('../scripts/update-goldens.mjs', import.meta.url);

test('update-goldens writes a deterministic report for browserless environments', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-goldens-'));
  const manifestPath = join(outDir, 'manifest.json');
  const reportPath = join(outDir, 'golden-update-report.json');
  await writeFile(manifestPath, JSON.stringify({
    schemaVersion: 'pixelrosetta-evaluation-1.0.0',
    goldenPolicy: {
      browserChannel: 'chromium-or-local-chrome',
      viewport: { width: 390, height: 844 },
      threshold: 0.01
    },
    fixtures: [
      {
        id: 'typography-rich-text',
        archiveFactory: 'sketchArchiveWithRichTextRuns',
        referenceScreenshot: 'goldens/typography-rich-text.png',
        expected: { importer: 'sketch', minAssetCount: 0, sourceLayerIds: ['artboard-home'] }
      }
    ]
  }, null, 2), 'utf8');

  const result = spawnSync(process.execPath, [
    scriptPath.pathname,
    '--manifest',
    manifestPath,
    '--out',
    outDir,
    '--report',
    reportPath,
    '--accept-browser-unavailable'
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.equal(report.ok, true);
  assert.equal(report.updated.length, 0);
  assert.equal(report.skipped[0].id, 'typography-rich-text');
  assert.ok(['visual.browserUnavailable', 'visual.playwrightMissing'].includes(report.skipped[0].code));
});
```

- [x] **Step 2: Run golden update tests to verify RED**

Run:

```bash
node --test tests/golden-update.test.js
```

Expected: fail because `scripts/update-goldens.mjs` does not exist.

- [x] **Step 3: Implement `scripts/update-goldens.mjs`**

Create `scripts/update-goldens.mjs`:

```js
#!/usr/bin/env node

import { mkdtemp, mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithSymbolInstance
} from '../tests/helpers/sketch-archive.js';
import { exportPageSpec } from '../src/core/pipeline.js';
import { writeHtmlPreview } from '../src/render/html-preview.js';
import { capturePreviewScreenshot } from '../src/visual/screenshot.js';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const factories = {
  sketchArchiveWithBlurredShape,
  sketchArchiveWithCurvedPathShape,
  sketchArchiveWithMaskedBitmap,
  sketchArchiveWithRichTextRuns,
  sketchArchiveWithSymbolInstance
};

function flag(args, name, fallback = null) {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}

function compactDiagnostic(diagnostic, fixtureId) {
  return {
    id: fixtureId,
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnostic.message
  };
}

async function main(argv = process.argv.slice(2)) {
  // v4 EN: Golden updates capture real screenshots only; browser gaps become explicit skips.
  // v4 中文：golden 更新只采集真实截图；浏览器缺失会变成显式跳过项。
  const manifestPath = resolve(flag(argv, '--manifest', join(repoRoot, 'fixtures/evaluation/manifest.json')));
  const outDir = resolve(flag(argv, '--out', join(repoRoot, 'fixtures/evaluation/goldens')));
  const reportPath = resolve(flag(argv, '--report', join(outDir, 'golden-update-report.json')));
  const acceptBrowserUnavailable = argv.includes('--accept-browser-unavailable');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const updated = [];
  const skipped = [];

  await mkdir(outDir, { recursive: true });

  for (const fixture of manifest.fixtures.filter((item) => item.referenceScreenshot)) {
    const factory = factories[fixture.archiveFactory];
    if (!factory) {
      skipped.push({ id: fixture.id, code: 'golden.unknownFactory', severity: 'error', message: fixture.archiveFactory });
      continue;
    }
    const workDir = await mkdtemp(join(tmpdir(), `pixelrosetta-golden-${fixture.id}-`));
    const sketchPath = join(workDir, `${fixture.id}.sketch`);
    await writeFile(sketchPath, factory());
    const spec = await exportPageSpec(sketchPath, { profile: 'default', assetOutDir: workDir });
    const preview = await writeHtmlPreview(spec, workDir);
    const screenshot = await capturePreviewScreenshot({
      previewPath: preview.previewPath,
      outDir: workDir,
      viewport: fixture.viewport ?? manifest.goldenPolicy?.viewport ?? { width: 390, height: 844 }
    });
    if (screenshot.diagnostics.length > 0) {
      skipped.push(compactDiagnostic(screenshot.diagnostics[0], fixture.id));
      continue;
    }
    const targetPath = resolve(dirname(manifestPath), fixture.referenceScreenshot);
    await mkdir(dirname(targetPath), { recursive: true });
    await copyFile(screenshot.screenshotPath, targetPath);
    updated.push({ id: fixture.id, path: targetPath });
  }

  const report = { ok: skipped.length === 0 || acceptBrowserUnavailable, updated, skipped };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ ok: false, error: error.message }, null, 2)}\n`);
  process.exitCode = 1;
});
```

- [x] **Step 4: Add package script**

Modify `package.json`:

```json
"golden:update": "node scripts/update-goldens.mjs --manifest fixtures/evaluation/manifest.json --out fixtures/evaluation/goldens"
```

- [x] **Step 5: Add manifest reference fields only for fixtures ready to baseline**

Modify `fixtures/evaluation/manifest.json` by adding reference metadata to one small fixture only when a browser baseline can be captured:

```json
{
  "id": "typography-rich-text",
  "referenceScreenshot": "goldens/typography-rich-text.png",
  "viewport": { "width": 390, "height": 844 },
  "threshold": 0.01
}
```

If the current environment returns `visual.browserUnavailable`, do not commit a PNG and leave the production manifest without `referenceScreenshot`.

- [x] **Step 6: Run verification**

Run:

```bash
node --test tests/golden-update.test.js
node --test tests/golden-visual.test.js
pnpm test
```

Expected: golden update tests and full suite pass. Browserless runs should pass only through explicit skipped diagnostics.

---

### Task 4: React Fidelity Profiles

**Files:**
- Modify: `src/codegen/react.js`
- Modify: `src/types.d.ts`
- Test: `tests/react-fidelity.test.js`

**Interfaces:**
- Consumes: `generateReactUi(spec, { outDir })`.
- Produces: `generateReactUi(spec, { outDir, profile })`.
- Supported profiles:
  - `absolute`: current v3 behavior.
  - `component`: extract source-traceable component functions for mapped Page Spec component nodes.

- [x] **Step 1: Write failing React profile tests**

Create `tests/react-fidelity.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { generateReactUi } from '../src/codegen/react.js';
import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('component React profile emits source-traceable component functions', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-react-fidelity-'));
  const spec = await exportPageSpec(fixturePath.pathname, { assetOutDir: outDir });
  const result = await generateReactUi(spec, { outDir, profile: 'component' });
  const appPath = result.files.find((file) => file.path.endsWith('App.jsx')).path;
  const appCode = await readFile(appPath, 'utf8');

  assert.equal(result.profile, 'component');
  assert.match(appCode, /function PrimaryButton/);
  assert.match(appCode, /data-source-id="primary-button"/);
  assert.match(appCode, /className="pr-node pr-primary-button"/);
});
```

- [x] **Step 2: Run React fidelity tests to verify RED**

Run:

```bash
node --test tests/react-fidelity.test.js
```

Expected: fail because `profile: 'component'` is not implemented.

- [x] **Step 3: Implement profile option and component naming**

Modify `src/codegen/react.js`:

```js
function pascalCase(value) {
  const name = String(value ?? 'Component')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join('');
  return /^[A-Z]/.test(name) ? name : `Generated${name}`;
}

function componentNameForNode(node) {
  return pascalCase(sourceId(node));
}
```

Add component profile rendering:

```js
function renderComponentProfile(spec) {
  const root = spec.layoutTree;
  const nodes = (root.children ?? []).flatMap(flattenNodes);
  const components = nodes.map((node) => {
    const name = componentNameForNode(node);
    return `function ${name}() {\n  return (${renderElement(node)});\n}`;
  }).join('\n\n');

  return `import './styles.css';\n\n${components}\n\nexport default function App() {\n  return (\n    <main className="pr-page" data-source-id="${sourceId(root)}">\n${nodes.map((node) => `      <${componentNameForNode(node)} />`).join('\n')}\n    </main>\n  );\n}\n`;
}
```

Update `generateReactUi`:

```js
export async function generateReactUi(spec, { outDir, profile = 'absolute' }) {
  // v4 EN: React profiles change structure only; source ids remain stable across profiles.
  // v4 中文：React profile 只改变代码结构；source id 在不同 profile 中保持稳定。
  ...
  await writeFile(appPath, profile === 'component' ? renderComponentProfile(spec) : renderApp(spec), 'utf8');
  ...
  target: 'react',
  profile,
  ...
  return { target: 'react', profile, files, diagnostics };
}
```

- [x] **Step 4: Update type declarations**

Modify `src/types.d.ts`:

```ts
export type ReactGenerationProfile = 'absolute' | 'component';

export interface GenerateReactUiOptions {
  outDir: string;
  profile?: ReactGenerationProfile;
}

export interface GenerateReactUiResult {
  target: 'react';
  profile: ReactGenerationProfile;
  files: GeneratedFile[];
  diagnostics: Diagnostic[];
}
```

- [x] **Step 5: Run verification**

Run:

```bash
node --test tests/react-fidelity.test.js
node --test tests/react-codegen.test.js
pnpm test
```

Expected: React profile tests, existing React tests, and full suite pass.

---

### Task 5: One-Shot Agent Conversion Tool

**Files:**
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `README.md`
- Test: `tests/mcp.test.js`
- Test: `tests/react-fidelity.test.js`

**Interfaces:**
- Consumes:
  - `exportPageSpec(designFile, { profile, assetOutDir })`
  - `generateReactUi(spec, { outDir, profile })`
- Produces:
  - CLI: `pixelrosetta convert <design-file> --target react --react-profile component --out <dir>`
  - MCP: `convert_design_to_react`
  - Return shape:

```js
{
  pageSpecPath: '/tmp/out/page-spec.json',
  diagnosticsPath: '/tmp/out/diagnostics.json',
  codegen: {
    target: 'react',
    profile: 'component',
    files: []
  }
}
```

- [x] **Step 1: Write failing CLI conversion test**

Append to `tests/react-fidelity.test.js`:

```js
import { spawnSync } from 'node:child_process';

const cliPath = new URL('../src/cli.js', import.meta.url);

test('convert CLI exports Page Spec and React component profile in one command', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-convert-react-'));
  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'convert',
    fixturePath.pathname,
    '--target',
    'react',
    '--react-profile',
    'component',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.equal(output.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(output.codegen.profile, 'component');
  assert.ok(output.codegen.files.some((file) => file.path.endsWith('App.jsx')));
});
```

- [x] **Step 2: Write failing MCP conversion test**

Append to `tests/mcp.test.js`:

```js
test('convert_design_to_react exports Page Spec and React artifacts for agents', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-convert-react-'));
  const result = await callPixelRosettaTool('convert_design_to_react', {
    designFile: fixturePath.pathname,
    outDir,
    reactProfile: 'component'
  });

  assert.equal(result.structuredContent.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(result.structuredContent.codegen.target, 'react');
  assert.equal(result.structuredContent.codegen.profile, 'component');
});
```

Update the exact MCP tool list in `tests/mcp.test.js` to include:

```js
'run_repair_loop',
'convert_design_to_react',
```

- [x] **Step 3: Run tests to verify RED**

Run:

```bash
node --test tests/react-fidelity.test.js
node --test tests/mcp.test.js
```

Expected: fail because `convert` CLI and `convert_design_to_react` MCP tool do not exist.

- [x] **Step 4: Implement CLI `convert`**

Modify `src/cli.js`:

```js
async function convertCommand(args) {
  const designFile = args[0];
  const outDir = readFlag(args, '--out');
  const target = readFlag(args, '--target', 'react');
  const profile = readFlag(args, '--profile', 'default');
  const reactProfile = readFlag(args, '--react-profile', 'absolute');
  if (!designFile || !outDir) {
    throw new Error('convert requires <design-file> --out <dir>');
  }
  if (target !== 'react') {
    throw new Error(`Unsupported convert target: ${target}`);
  }

  await mkdir(outDir, { recursive: true });
  const spec = await exportPageSpec(designFile, { profile, assetOutDir: outDir });
  const pageSpecPath = join(outDir, 'page-spec.json');
  const diagnosticsPath = join(outDir, 'diagnostics.json');
  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  const codegen = await generateReactUi(spec, { outDir, profile: reactProfile });
  printJson({ pageSpecPath, diagnosticsPath, codegen });
}
```

Add usage:

```js
'pixelrosetta convert <design-file> --target react --react-profile absolute|component --out <dir>',
```

Route:

```js
if (command === 'convert') {
  await convertCommand(args);
  return;
}
```

- [x] **Step 5: Implement MCP `convert_design_to_react`**

Modify `src/mcp/tools.js`:

```js
{
  name: 'convert_design_to_react',
  description: 'Export Page Spec and React artifacts from a design source in one agent-friendly call.',
  inputSchema: {
    type: 'object',
    required: ['designFile', 'outDir'],
    properties: {
      designFile: designFileProperty,
      outDir: outDirProperty,
      profile: { type: 'string' },
      reactProfile: { type: 'string', description: 'React generation profile: absolute or component.' }
    }
  }
}
```

Add handler:

```js
async function convertDesignToReactTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  const codegen = await generateReactUi(spec, {
    outDir: args.outDir,
    profile: args.reactProfile ?? 'absolute'
  });
  return toolResult({ pageSpecPath, diagnosticsPath, codegen });
}
```

Route:

```js
if (name === 'convert_design_to_react') {
  return convertDesignToReactTool(args);
}
```

- [x] **Step 6: Run verification**

Run:

```bash
node --test tests/react-fidelity.test.js
node --test tests/mcp.test.js
pnpm test
```

Expected: conversion tests, MCP tests, and full suite pass.

---

### Task 6: v4 Documentation, Comments, And Final Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-06-27-pixelrosetta-v4-production-repair-loop-and-react-fidelity.md`

**Interfaces:**
- Consumes completed Tasks 1-5.
- Produces updated documentation and fully checked plan state.

- [x] **Step 1: Document v4 production repair loop**

Add to `README.md`:

````markdown
## v4 Production Repair Loop

The v4 loop is bounded and evidence-driven:

```text
generated HTML -> screenshot -> diff/analyze -> repair-plan -> apply repair -> repeat until valid or bounded
```

Use:

```bash
node src/cli.js repair-loop /tmp/generated /tmp/page-spec.json /tmp/reference.png --out /tmp/loop --max-iterations 3 --threshold 0.01
```

Agents can call the same flow through `run_repair_loop`.
````

- [x] **Step 2: Document React fidelity profiles**

Add to `README.md`:

````markdown
## React Fidelity Profiles

`generate --target react` supports:

- `absolute`: flat source-traceable React markup plus CSS.
- `component`: source-traceable component functions for agent handoff.

Use:

```bash
node src/cli.js convert path/to/file.sketch --target react --react-profile component --out /tmp/react
```

Agents can call `convert_design_to_react` for the same one-shot flow.
````

- [x] **Step 3: Document golden update workflow**

Add to `README.md`:

````markdown
## Golden Updates

Run:

```bash
pnpm run golden:update
```

This command updates only fixtures with `referenceScreenshot` in the evaluation
manifest. If no Playwright-compatible browser is available, it writes explicit
diagnostics such as `visual.browserUnavailable` and does not create fake PNG
baselines.
````

- [x] **Step 4: Check bilingual comments in key v4 code**

Run:

```bash
rg -n "v4 EN|v4 中文" src scripts
```

Expected: output includes at least:

```text
src/repair/loop.js
src/codegen/react.js
scripts/update-goldens.mjs
```

- [x] **Step 5: Run final verification**

Run:

```bash
pnpm test
node --test tests/repair-loop.test.js
node --test tests/repair.test.js
node --test tests/react-fidelity.test.js
node --test tests/golden-update.test.js
node scripts/smoke-agent.mjs
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-27-pixelrosetta-v4-production-repair-loop-and-react-fidelity.md
git status --short
```

Expected:
- all test commands pass;
- `node scripts/smoke-agent.mjs` prints `"ok": true`;
- the unchecked-step scan has no output only after every v4 task is implemented;
- `git status --short` shows intentional v4 changes only, plus any already-existing uncommitted v1-v3 work.

- [x] **Step 6: Update plan checkboxes**

As each task is completed and verified, change the checkbox marker from open to checked on that exact step line.

Do not mark this plan complete until Task 6 Step 5 has fresh passing output.

---

## Self-Review Notes

- Spec coverage: this plan covers bounded repair loops, expanded patch types, golden baseline management, React fidelity, agent one-shot conversion, documentation, and bilingual comments.
- Placeholder scan: no step uses forbidden placeholder wording or undefined future work as an implementation instruction.
- Type consistency: `runHtmlRepairLoop`, `generateReactUi`, `run_repair_loop`, and `convert_design_to_react` signatures are defined before later tasks consume them.
