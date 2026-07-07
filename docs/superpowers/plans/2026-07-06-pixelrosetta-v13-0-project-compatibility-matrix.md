# PixelRosetta v13.0 Project Compatibility Matrix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a local compatibility matrix runner for generated Vue integration packs across representative Vue project shapes.

**Architecture:** Add a small evaluation module that runs `generateVueUi` with existing project-aware options for each caller-supplied project fixture. The runner writes only to per-case output directories and summarizes required artifacts, validation status, binding decisions, theme compiler entries, and diagnostics.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing Vue codegen.

## Global Constraints

- Do not run target project code, package managers, Vite, or browsers.
- Do not mutate project fixture directories.
- Write generated artifacts only under caller-provided `outDir`.
- Export the helper from `pixelrosetta/agent-api`.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

### Task 1: Compatibility Matrix Runner

**Files:**
- Create: `src/evaluation/project-compatibility.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/project-compatibility.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION`
- Produces: `runVueProjectCompatibilityMatrix({ pageSpec, cases, outDir, generateVueUi? })`

- [x] Add tests that create Ant Design Vue, Vant, and mixed project fixtures.
- [x] Implement the matrix runner with per-case output directories.
- [x] Summarize artifact presence and integration validation status.
- [x] Export public API and types.
- [x] Document v13.0 matrix workflow.
- [x] Run `pnpm exec node --test tests/project-compatibility.test.js`.
- [x] Commit with `git commit -m "feat: add vue project compatibility matrix"`.
