# PixelRosetta v3 Pixel Repair Runtime Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade PixelRosetta from a v2 agent runtime into a pixel-repair runtime that can produce visual evidence, diagnose visual differences, generate actionable repair plans, and emit more production-oriented UI code while preserving source traceability.

**Architecture:** Keep Agent Page Spec as the factual source of truth. v3 adds an analysis layer over screenshot diffs, a bounded repair loop over generated artifacts, target-specific code generators, and release-grade agent packaging. LLMs may consume repair reports, but deterministic facts and explicit patches remain the authority.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing MCP/CLI/runtime modules, Playwright when browser screenshots are available, PNG diff helpers from v2, and optional framework targets behind explicit generator modules.

---

## Current State

- [x] PixelRosetta can be called through a stdio MCP server.
- [x] `.sketch` and normalized inputs can export Agent Page Spec.
- [x] Static `preview.html` artifacts can be rendered.
- [x] Screenshot capture exists with deterministic browser-unavailable diagnostics.
- [x] PNG screenshot diff exists with changed pixel counts and `diff.png`.
- [x] Static HTML/CSS generation exists as an MVP.
- [x] Evaluation manifests cover typography, image/mask, symbols, vector paths, and effects.

---

## Non-Goals For v3

- Full PSD importer implementation.
- A hosted cloud comparison service.
- A visual manual editor.
- Unbounded autonomous repair loops.
- Letting generated code or LLM suggestions override Agent Page Spec facts without diagnostics.
- Guaranteeing pixel perfection for unsupported Sketch features.

---

## File Structure

- Create `src/visual/analyze-diff.js`: cluster changed pixels, compute bounding boxes, and classify visual drift.
- Modify `src/visual/diff.js`: include optional analysis data in reports.
- Create `src/repair/plan.js`: convert diff analysis and Page Spec facts into repair suggestions.
- Create `src/repair/apply-html.js`: apply bounded CSS/HTML repairs to generated HTML artifacts.
- Modify `src/cli.js`: add `analyze-diff`, `repair`, and repair-loop commands.
- Modify `src/mcp/tools.js`: add agent-callable visual analysis and repair tools.
- Create `tests/repair.test.js`: repair planner and HTML repair loop tests.
- Create `src/codegen/react.js`: React codegen MVP from Agent Page Spec.
- Create `tests/react-codegen.test.js`: React generator contract tests.
- Create `fixtures/evaluation/goldens/`: durable reference screenshots and expected diff reports when browser screenshots are stable.
- Create `tests/golden-visual.test.js`: optional golden visual tests with deterministic skip diagnostics.
- Modify `README.md`: document v3 repair workflow, boundaries, and agent usage.

---

### Task 1: Visual Diff Analysis

**Files:**
- Create: `src/visual/analyze-diff.js`
- Modify: `src/visual/diff.js`
- Modify: `tests/visual.test.js`

- [x] **Step 1: Write failing diff-analysis tests**

Add tests with small generated PNG fixtures that assert:

```js
assert.equal(report.analysis.clusters.length, 1);
assert.deepEqual(report.analysis.clusters[0].bounds, { x: 1, y: 0, width: 2, height: 2 });
assert.equal(report.analysis.classification, 'localized');
```

Also cover a widespread diff case that classifies as `global`.

- [x] **Step 2: Run visual tests to verify RED**

Run:

```bash
node --test tests/visual.test.js
```

Expected: fail because diff analysis is not implemented yet.

- [x] **Step 3: Implement changed-pixel clustering**

Implement connected-component clustering over changed pixels from `compareScreenshots`. Emit:

```json
{
  "classification": "none | localized | global",
  "clusters": [
    {
      "bounds": { "x": 0, "y": 0, "width": 0, "height": 0 },
      "changedPixels": 0,
      "changedRatio": 0
    }
  ]
}
```

Keep size mismatches as diagnostics, not fake clusters.

- [x] **Step 4: Expose analysis through CLI and MCP**

Add:

```bash
pixelrosetta analyze-diff <actual-png> <expected-png> --out <dir>
```

Add MCP tool:

```text
analyze_ui_diff
```

- [x] **Step 5: Run verification**

Run:

```bash
node --test tests/visual.test.js
pnpm test
```

Expected: visual analysis tests and full suite pass.

---

### Task 2: Repair Plan Generation

**Files:**
- Create: `src/repair/plan.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/cli.js`
- Test: `tests/repair.test.js`

- [x] **Step 1: Write failing repair-plan tests**

Create tests that provide a Page Spec fragment and a synthetic diff analysis. Assert the planner emits source-traceable suggestions:

```js
assert.equal(plan.suggestions[0].sourceLayerIds.includes('primary-button'), true);
assert.equal(plan.suggestions[0].patchType, 'css-geometry');
assert.equal(plan.suggestions[0].confidence > 0.5, true);
```

- [x] **Step 2: Run repair tests to verify RED**

Run:

```bash
node --test tests/repair.test.js
```

Expected: fail because repair planning does not exist.

- [x] **Step 3: Implement deterministic repair planning**

Implement `createRepairPlan({ pageSpec, diffReport })`. The first version should:

- match diff clusters to nearest layout nodes by geometry overlap;
- classify likely geometry, color, opacity, or asset drift;
- emit patch suggestions, not directly mutate files;
- include confidence and source layer ids;
- emit diagnostics when no layout node can be matched.

- [x] **Step 4: Expose repair planning through CLI and MCP**

Add:

```bash
pixelrosetta repair-plan <page-spec-json> <diff-report-json> --out <dir>
```

Add MCP tool:

```text
create_repair_plan
```

- [x] **Step 5: Run verification**

Run:

```bash
node --test tests/repair.test.js
pnpm test
```

Expected: repair planner tests and full suite pass.

---

### Task 3: Bounded HTML Repair Loop

**Files:**
- Create: `src/repair/apply-html.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `tests/repair.test.js`

- [x] **Step 1: Write failing HTML repair tests**

Use generated HTML/CSS fixtures and a repair plan. Assert repairs are applied to generated CSS only when:

- selector source id matches;
- patch type is supported;
- patch count stays within a configured limit.

- [x] **Step 2: Run repair tests to verify RED**

Run:

```bash
node --test tests/repair.test.js
```

Expected: fail because HTML repair application does not exist.

- [x] **Step 3: Implement CSS repair application**

Implement `applyHtmlRepairPlan({ generatedDir, repairPlan, maxPatches })`. Support MVP patch types:

- `css-geometry`;
- `css-fill`;
- `css-opacity`.

Write `repair-report.json` with applied, skipped, and diagnostic entries.

- [x] **Step 4: Add bounded repair-loop command**

Add:

```bash
pixelrosetta repair-html <generated-dir> <repair-plan-json> --max-patches <n>
```

Add MCP tool:

```text
apply_html_repair_plan
```

- [x] **Step 5: Run verification**

Run:

```bash
node --test tests/repair.test.js
pnpm test
```

Expected: repair application tests and full suite pass.

---

### Task 4: React Codegen MVP

**Files:**
- Create: `src/codegen/react.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/types.d.ts`
- Test: `tests/react-codegen.test.js`

- [x] **Step 1: Write failing React generator tests**

Create tests that export Page Spec and generate React artifacts. Assert:

```js
assert.ok(result.files.some((file) => file.path.endsWith('App.jsx')));
assert.ok(result.files.some((file) => file.path.endsWith('styles.css')));
assert.match(appCode, /data-source-id=/);
assert.match(appCode, /PixelRosetta/);
```

- [x] **Step 2: Run React codegen tests to verify RED**

Run:

```bash
node --test tests/react-codegen.test.js
```

Expected: fail because React codegen does not exist.

- [x] **Step 3: Implement React generator**

Implement `generateReactUi(spec, { outDir })` from Agent Page Spec only. Generate:

- `App.jsx`;
- `styles.css`;
- `generation-report.json`;
- source-traceable `data-source-id` attributes.

Avoid framework-specific assumptions beyond React component syntax.

- [x] **Step 4: Expose React target through CLI and MCP**

Extend:

```bash
pixelrosetta generate <design-file> --target react --out <dir>
```

Extend `generate_ui_code` to accept `target: "react"`.

- [x] **Step 5: Run verification**

Run:

```bash
node --test tests/react-codegen.test.js
pnpm test
```

Expected: React generator tests and full suite pass.

---

### Task 5: Golden Visual Regression Harness

**Files:**
- Create: `fixtures/evaluation/goldens/README.md`
- Create: `tests/golden-visual.test.js`
- Modify: `fixtures/evaluation/manifest.json`
- Modify: `README.md`

- [x] **Step 1: Define golden screenshot policy**

Document:

- how screenshots are generated;
- which viewport and browser channel are used;
- how browser-unavailable environments skip deterministically;
- when a golden may be updated.

- [x] **Step 2: Write failing golden visual tests**

Add a test that enumerates manifest entries with `referenceScreenshot` and runs:

```text
preview -> screenshot -> diff -> analyze-diff
```

If no browser is available, assert a deterministic skip diagnostic.

- [x] **Step 3: Add first durable golden fixtures**

Add at least one small golden fixture once a stable browser runtime is available. Keep golden image size small and viewport explicit.

Implementation note: the current environment returns `visual.browserUnavailable`, so v3 committed the golden policy and deterministic `golden.noReferenceScreenshots` test path instead of adding a fake baseline PNG.

- [x] **Step 4: Run verification**

Run:

```bash
node --test tests/golden-visual.test.js
pnpm test
```

Expected: golden tests pass or skip with explicit browser diagnostics.

---

### Task 6: Agent Packaging And Smoke Test

**Files:**
- Create: `scripts/smoke-agent.mjs`
- Modify: `package.json`
- Modify: `README.md`
- Test: `tests/mcp-server.test.js`

- [x] **Step 1: Write failing package smoke test**

Add a test or script that starts `pixelrosetta-mcp`, calls:

```text
tools/list -> render_ui_preview -> render_ui_screenshot -> compare_ui_preview -> generate_ui_code
```

and writes a concise JSON report.

- [x] **Step 2: Run smoke test to verify RED**

Run:

```bash
node scripts/smoke-agent.mjs
```

Expected: fail until the smoke script exists.

- [x] **Step 3: Implement smoke script**

Implement a local MCP smoke test that agents and users can run after installation. It should not require network access.

- [x] **Step 4: Add package scripts and README install snippets**

Add:

```json
{
  "scripts": {
    "smoke:agent": "node scripts/smoke-agent.mjs"
  }
}
```

Document Codex/Claude local MCP configuration examples.

- [x] **Step 5: Run verification**

Run:

```bash
node scripts/smoke-agent.mjs
pnpm test
```

Expected: smoke test and full suite pass.

---

### Task 7: v3 Documentation And Completion Check

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-06-27-pixelrosetta-v3-pixel-repair-runtime.md`

- [x] **Step 1: Document v3 workflow**

Add a README section that explains:

```text
export/preview -> screenshot -> diff/analyze -> repair-plan -> apply repair -> regenerate/verify
```

- [x] **Step 2: Document v3 limits**

Make explicit:

- repair suggestions are bounded and source-traceable;
- unsupported diffs produce diagnostics;
- React generation is an MVP;
- browser screenshots require local browser support.

- [x] **Step 3: Run final verification**

Run:

```bash
pnpm test
node --test tests/repair.test.js
node --test tests/react-codegen.test.js
node --test tests/golden-visual.test.js
node scripts/smoke-agent.mjs
```

Expected: all required tests pass, with visual tests producing deterministic skip diagnostics only in explicitly unsupported browser environments.

- [x] **Step 4: Confirm plan state and worktree**

Run:

```bash
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-27-pixelrosetta-v3-pixel-repair-runtime.md
git status --short
```

Expected: this v3 plan may contain unchecked future work until implementation is complete. Earlier v1/v2 plans should remain complete unless intentionally reopened.
