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

### Task 1: Review Data Model

**Files:**
- Modify: `src/codegen/review/report.js`
- Modify: `tests/review-report.test.js`

**Interfaces:**
- Extends: `createReviewReport(...).sections`
- Adds: component, responsive, feedback, and theme summary rows when artifacts are supplied.

- [ ] Add tests for richer sections and escaped embedded data.
- [ ] Normalize section rows into deterministic arrays.
- [ ] Run `pnpm exec node --test tests/review-report.test.js`.
- [ ] Commit with `git commit -m "feat: enrich review report data"`.

### Task 2: Local Filters

**Files:**
- Modify: `src/codegen/review/report.js`
- Modify: `tests/review-report.test.js`
- Modify: `README.md`

**Interfaces:**
- Keeps: `createReviewReport({ outDir, ...artifactFiles })`

- [ ] Add tests that generated HTML includes filter controls and no external URLs.
- [ ] Render severity and section filters with inline script.
- [ ] Document review report workflow.
- [ ] Run review report tests.
- [ ] Commit with `git commit -m "feat: add local review report filters"`.

