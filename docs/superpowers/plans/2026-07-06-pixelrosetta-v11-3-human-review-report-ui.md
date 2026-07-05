# PixelRosetta v11.3 Human Review Report UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate a deterministic local HTML report that helps humans review quality, mapping, theme, responsive layout, and safe next steps.

**Architecture:** Add `src/codegen/review/report.js` that reads existing JSON artifacts and writes `pixelrosetta.review.html` under `outDir`. The report is static HTML with escaped content and no project execution commands.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, deterministic static HTML, existing handoff and quality artifacts.

## Global Constraints

- Do not expand target-project write scope.
- HTML report generation writes only under caller-provided `outDir`.
- Do not embed executable shell commands or package-manager commands.
- Escape all artifact-provided text before writing HTML.

---

### Task 1: Review Report Writer

**Files:**
- Create: `src/codegen/review/report.js`
- Test: `tests/review-report.test.js`

**Interfaces:**
- Produces: `REVIEW_REPORT_SCHEMA_VERSION = "pixelrosetta.review-report.v1"`
- Produces: `createReviewReport({ outDir, handoffFile, qualityReportFile, componentMapFile, responsiveLayoutFile }): Promise<object>`

- [x] **Step 1: Write failing tests**

Add tests asserting that the report writes HTML, escapes unsafe text, includes quality status, component libraries, responsive layout strategy, and safe next-step ids.

- [x] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/review-report.test.js`

Expected: FAIL because `review/report.js` does not exist.

- [x] **Step 3: Implement writer**

Read optional JSON artifacts, normalize missing inputs as degraded sections, write static HTML, and return `{ schemaVersion, reportFile, sections, diagnostics }`.

- [x] **Step 4: Verify GREEN**

Run: `pnpm exec node --test tests/review-report.test.js`

Expected: PASS.

- [x] **Step 5: Commit**

Run: `git add src/codegen/review/report.js tests/review-report.test.js && git commit -m "feat: generate human review report"`

### Task 2: Smoke And Documentation

**Files:**
- Modify: `scripts/smoke-agent.mjs`
- Modify: `README.md`
- Modify: `src/types.d.ts`
- Modify: `docs/superpowers/plans/2026-07-06-pixelrosetta-v11-3-human-review-report-ui.md`

- [ ] **Step 1: Add smoke coverage**

Have `scripts/smoke-agent.mjs` create a review report from the smoke artifacts and include `reviewReport.reportFile` in the compact output.

- [ ] **Step 2: Document report**

Add README guidance that the HTML report is for human review and JSON artifacts remain canonical for agents.

- [ ] **Step 3: Verify**

Run:
- `pnpm exec node --test tests/review-report.test.js`
- `pnpm exec node scripts/smoke-agent.mjs`
- `pnpm test`
- `git diff --check HEAD`

Expected: all pass.

- [ ] **Step 4: Commit**

Run: `git add scripts/smoke-agent.mjs README.md src/types.d.ts docs/superpowers/plans/2026-07-06-pixelrosetta-v11-3-human-review-report-ui.md && git commit -m "docs: surface human review report workflow"`
