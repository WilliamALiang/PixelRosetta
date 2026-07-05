# PixelRosetta v11.2 Responsive Layout Inference Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert Page Spec geometry and Sketch layout hints into deterministic responsive layout recommendations.

**Architecture:** Add a read-only `src/codegen/layout/responsive.js` analyzer. Vue generation includes the analyzer output in `generation-report.json` but does not change guarded repair write permissions or run target projects.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing Page Spec and Vue codegen modules.

## Global Constraints

- Do not expand target-project write scope.
- Responsive inference writes only generated reports under `outDir`.
- Do not execute target Vue projects or use package managers.
- Ambiguous layouts must degrade to `absolute` with diagnostics.

---

### Task 1: Responsive Analyzer

**Files:**
- Create: `src/codegen/layout/responsive.js`
- Test: `tests/responsive-layout.test.js`

**Interfaces:**
- Produces: `RESPONSIVE_LAYOUT_SCHEMA_VERSION = "pixelrosetta.responsive-layout.v1"`
- Produces: `inferResponsiveLayout(layoutNode: object): object`
- Produces: `inferPageResponsiveLayout(pageSpec: object): object`

- [x] **Step 1: Write failing tests**

Add tests for horizontal stack hints producing `flex-row`, vertical geometry producing `flex-column`, pinned constraints producing `constrained-absolute`, and ambiguous overlap producing `absolute` with diagnostics.

- [x] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/responsive-layout.test.js`

Expected: FAIL because `responsive.js` does not exist.

- [x] **Step 3: Implement analyzer**

Use `layoutHints.autoLayout.axis` first, then non-overlapping child geometry, then constraints. Return confidence, strategy, reasons, diagnostics, and per-node children.

- [x] **Step 4: Verify GREEN**

Run: `pnpm exec node --test tests/responsive-layout.test.js`

Expected: PASS.

- [x] **Step 5: Commit**

Run: `git add src/codegen/layout/responsive.js tests/responsive-layout.test.js && git commit -m "feat: infer responsive layout strategy"`

### Task 2: Vue Report Integration

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `tests/vue-codegen.test.js`
- Modify: `src/types.d.ts`

- [x] **Step 1: Write failing tests**

Extend Vue codegen tests to assert `generation-report.json.responsiveLayout.schemaVersion` and a layout strategy for a Page Spec with `layoutHints`.

- [x] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/vue-codegen.test.js`

Expected: FAIL because Vue reports do not include `responsiveLayout`.

- [x] **Step 3: Implement report field**

Import `inferPageResponsiveLayout` in `src/codegen/vue.js`, compute once per generation, and write it into both initial and integration-pack generation reports.

- [x] **Step 4: Verify**

Run:
- `pnpm exec node --test tests/responsive-layout.test.js tests/vue-codegen.test.js`
- `pnpm test`
- `git diff --check HEAD`

Expected: all pass.

- [x] **Step 5: Commit**

Run: `git add src/codegen/vue.js src/types.d.ts tests/vue-codegen.test.js && git commit -m "feat: include responsive layout report"`
