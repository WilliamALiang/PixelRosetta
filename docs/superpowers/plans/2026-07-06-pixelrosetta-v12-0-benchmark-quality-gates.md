# PixelRosetta v12.0 Benchmark Quality Gates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add deterministic benchmark thresholds and richer metrics so corpus runs can fail when quality gates are missed.

**Architecture:** Extend `src/evaluation/corpus.js` without changing the default local-only runner boundary. The manifest declares optional `thresholds`, each case reports normalized metric names, and the final report includes `gateStatus` with blocking diagnostics.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, deterministic JSON artifacts, existing `src/evaluation/corpus.js`.

## Global Constraints

- Write benchmark artifacts only under caller-provided `outDir`.
- Do not execute target projects or install dependencies.
- Keep injected runner support for tests.
- Missing thresholds must preserve v11 behavior.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented threshold normalization, report-level `gateStatus`, deterministic
`benchmark.gate.*` diagnostics, smoke summary gate reporting, README workflow
documentation, and focused corpus tests.

Verification completed:

- `pnpm exec node --test tests/corpus.test.js` passed 10/10.
- `pnpm exec node scripts/smoke-corpus.mjs` passed with `"ok": true` and `"gateStatus": "pass"`.
- `pnpm test` passed.
- `git diff --check HEAD` passed.

### Task 1: Manifest Thresholds

**Files:**
- Modify: `src/evaluation/corpus.js`
- Modify: `tests/corpus.test.js`
- Modify: `fixtures/evaluation/v11-corpus.json`

**Interfaces:**
- Consumes: `loadBenchmarkCorpus({ manifestFile })`
- Produces: normalized `corpus.thresholds`

- [x] Add tests proving manifest-level thresholds are loaded, default to permissive values, and reject invalid negative values.
- [x] Implement threshold normalization with `minAverageScore`, `maxFailCount`, and `maxDiagnosticCount`.
- [x] Run `pnpm exec node --test tests/corpus.test.js`.
- [x] Commit with `git commit -m "feat: add benchmark quality thresholds"`.

### Task 2: Gate Evaluation

**Files:**
- Modify: `src/evaluation/corpus.js`
- Modify: `tests/corpus.test.js`

**Interfaces:**
- Produces: `evaluateBenchmarkGates({ summary, thresholds }): object`
- Extends: `runBenchmarkCorpus(...).gateStatus`

- [x] Add tests for pass and fail gate outcomes.
- [x] Implement gate diagnostics with stable codes under `benchmark.gate.*`.
- [x] Include gate output in `pixelrosetta.benchmark-report.json`.
- [x] Run `pnpm exec node --test tests/corpus.test.js`.
- [x] Commit with `git commit -m "feat: evaluate benchmark quality gates"`.

### Task 3: Documentation And Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-06-pixelrosetta-v12-0-benchmark-quality-gates.md`

- [x] Document benchmark gate fields and the smoke command.
- [x] Record commands run and results in this plan.
- [x] Run `pnpm exec node scripts/smoke-corpus.mjs`, `pnpm test`, and `git diff --check HEAD`.
- [x] Commit with `git commit -m "docs: document benchmark gates"`.
