# PixelRosetta v12.6 Interactive Review Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the static human review report with safe, client-side filtering and richer section summaries.

**Architecture:** Keep the report as a single escaped HTML artifact. Add embedded inert JSON data and minimal inline JavaScript for local filtering by severity, section, component library, and strategy.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, escaped static HTML, existing `src/codegen/review/report.js`.

## Global Constraints

- Escape all source text before rendering.
- Do not load external scripts, styles, fonts, or network resources.
- Keep the report useful with JavaScript disabled.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented review rows, section/severity filters, escaped embedded review
data, optional `themeCompilerFile` and `feedbackMemoryFile` inputs, theme and
feedback report sections, public TypeScript option fields, README
documentation, and focused tests proving no external script or URL is emitted.

Verification completed:

- `pnpm exec node --test tests/review-report.test.js` passed 3/3.
- `pnpm test` passed.
- `git diff --check HEAD` passed.

### Task 1: Review Data Model

**Files:**
- Modify: `src/codegen/review/report.js`
- Modify: `tests/review-report.test.js`

**Interfaces:**
- Extends: `createReviewReport(...).sections`
- Adds: component, responsive, feedback, and theme summary rows when artifacts are supplied.

- [x] Add tests for richer sections and escaped embedded data.
- [x] Normalize section rows into deterministic arrays.
- [x] Run `pnpm exec node --test tests/review-report.test.js`.
- [x] Commit with `git commit -m "feat: enrich review report data"`.

### Task 2: Local Filters

**Files:**
- Modify: `src/codegen/review/report.js`
- Modify: `tests/review-report.test.js`
- Modify: `README.md`

**Interfaces:**
- Keeps: `createReviewReport({ outDir, ...artifactFiles })`

- [x] Add tests that generated HTML includes filter controls and no external URLs.
- [x] Render severity and section filters with inline script.
- [x] Document review report workflow.
- [x] Run review report tests.
- [x] Commit with `git commit -m "feat: add local review report filters"`.
