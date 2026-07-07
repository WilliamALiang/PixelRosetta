# PixelRosetta v11.0 Real Case Benchmark Corpus Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a deterministic local benchmark corpus runner that measures Page Spec and artifact readiness over reusable design fixtures.

**Architecture:** Create a small `src/evaluation/corpus.js` module that validates a local manifest, executes each case through a safe runner, summarizes case results, and writes a JSON report under `outDir`. Keep the default runner read-only except for its own `outDir` artifacts and reuse existing `exportPageSpec` behavior.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, deterministic JSON artifacts, existing `src/core/pipeline.js`, no network, no dependency install, no target-project execution.

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented v11.0 benchmark corpus loading, deterministic summary generation,
default Page Spec case runner, local smoke script, fixture manifest, focused
tests, and README workflow documentation.

Verification completed:

- `pnpm exec node --test tests/corpus.test.js` passed 7/7.
- `pnpm exec node scripts/smoke-corpus.mjs` passed with `"ok": true`.
- `pnpm exec node scripts/smoke-agent.mjs` passed.
- `pnpm test` passed 344/344.
- `git diff --check HEAD` passed.

## Global Constraints

- Do not expand target-project write scope.
- Do not edit business Vue components.
- Do not edit generated Vue SFCs during guarded repair.
- Do not edit `package.json`, lockfiles, route files, store files, Vite config, or project build config.
- Do not install dependencies, run package managers, run Vite, or execute target project code.
- Do not add broad automatic apply behavior. All repair writes still require explicit accepted ids.
- Write benchmark artifacts only under caller-provided `outDir`.

---

### Task 1: Corpus Manifest Loader And Summary

**Files:**
- Create: `src/evaluation/corpus.js`
- Test: `tests/corpus.test.js`
- Create: `fixtures/evaluation/v11-corpus.json`

**Interfaces:**
- Produces: `loadBenchmarkCorpus({ manifestFile }: { manifestFile?: string }): Promise<object>`
- Produces: `summarizeBenchmarkResults(results: Array<object>): object`
- Produces: `BENCHMARK_CORPUS_SCHEMA_VERSION = "pixelrosetta.benchmark-corpus.v1"`

- [ ] **Step 1: Write failing tests**

Add tests asserting that `loadBenchmarkCorpus` accepts `fixtures/evaluation/v11-corpus.json`, rejects missing `cases`, rejects duplicate ids, and that `summarizeBenchmarkResults` returns deterministic totals.

- [ ] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/corpus.test.js`

Expected: FAIL because `src/evaluation/corpus.js` does not exist.

- [ ] **Step 3: Implement loader and summary**

Implement JSON parsing, schema checks, duplicate id detection, default manifest resolution, and stable summary ordering.

- [ ] **Step 4: Verify GREEN**

Run: `pnpm exec node --test tests/corpus.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/evaluation/corpus.js tests/corpus.test.js fixtures/evaluation/v11-corpus.json && git commit -m "feat: add benchmark corpus loader"`

### Task 2: Corpus Runner And Smoke Script

**Files:**
- Modify: `src/evaluation/corpus.js`
- Create: `scripts/smoke-corpus.mjs`
- Modify: `tests/corpus.test.js`

**Interfaces:**
- Consumes: `loadBenchmarkCorpus`
- Produces: `runBenchmarkCorpus({ manifestFile, outDir, runner }): Promise<object>`
- Produces: `BENCHMARK_REPORT_SCHEMA_VERSION = "pixelrosetta.benchmark-report.v1"`

- [ ] **Step 1: Write failing tests**

Add tests proving `runBenchmarkCorpus` writes `pixelrosetta.benchmark-report.json`, calls a supplied runner once per case, rejects missing `outDir`, and preserves degraded diagnostics from case results.

- [ ] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/corpus.test.js`

Expected: FAIL because `runBenchmarkCorpus` is missing.

- [ ] **Step 3: Implement runner**

Implement a default runner that exports Page Spec for local fixture `sourceFile` values and checks expected `sourceLayerIds`. Accept injected runners for tests.

- [ ] **Step 4: Add smoke script**

Create `scripts/smoke-corpus.mjs` that runs the default corpus into a temp directory and prints compact JSON with `ok`, `reportFile`, `caseCount`, `passCount`, and `degradedCount`.

- [ ] **Step 5: Verify GREEN**

Run: `pnpm exec node --test tests/corpus.test.js`

Expected: PASS.

Run: `pnpm exec node scripts/smoke-corpus.mjs`

Expected: PASS with `"ok": true`.

- [ ] **Step 6: Commit**

Run: `git add src/evaluation/corpus.js scripts/smoke-corpus.mjs tests/corpus.test.js && git commit -m "feat: run benchmark corpus smoke"`

### Task 3: Documentation And Final v11.0 Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-06-pixelrosetta-v11-0-real-case-benchmark-corpus.md`

- [ ] **Step 1: Document corpus workflow**

Add README text explaining local-only corpus execution and the `pnpm exec node scripts/smoke-corpus.mjs` command.

- [ ] **Step 2: Update plan status**

Add an implementation status section with commands actually run and results.

- [ ] **Step 3: Final verification**

Run:
- `pnpm exec node --test tests/corpus.test.js`
- `pnpm exec node scripts/smoke-corpus.mjs`
- `pnpm test`
- `git diff --check HEAD`

Expected: all pass.

- [ ] **Step 4: Commit**

Run: `git add README.md docs/superpowers/plans/2026-07-06-pixelrosetta-v11-0-real-case-benchmark-corpus.md && git commit -m "docs: document benchmark corpus workflow"`
