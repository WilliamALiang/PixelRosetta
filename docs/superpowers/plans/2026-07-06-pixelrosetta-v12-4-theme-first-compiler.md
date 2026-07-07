# PixelRosetta v12.4 Theme-First Compiler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Strengthen theme-first style decisions so project theme, official defaults, and shared overrides are ordered explicitly in generated reports.

**Architecture:** Add a theme compiler report that consumes existing theme deltas and shared override plans. It classifies each style need as `project-theme`, `official-theme`, `shared-override`, or `component-local-fallback` with reasons.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing `src/codegen/binding/theme.js` and `src/codegen/binding/patch-plan.js`.

## Global Constraints

- Theme-capable changes must be recommended before shared overrides.
- Shared overrides must remain project-level artifacts, not per-component mutations.
- No target project writes.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented `src/codegen/binding/theme-compiler.js`, the
`pixelrosetta.theme-compiler.v1` report, project-aware Vue artifact emission
as `theme-compiler-report.json`, public TypeScript report types, README
documentation, and focused tests for project theme, official theme, shared
override, and component fallback classifications.

Verification completed:

- `pnpm exec node --test tests/theme-compiler.test.js tests/project-aware-binding.test.js tests/vue-codegen.test.js` passed 46/46.
- `pnpm test` passed.
- `git diff --check HEAD` passed.

### Task 1: Theme Compiler Report

**Files:**
- Create: `src/codegen/binding/theme-compiler.js`
- Test: `tests/theme-compiler.test.js`

**Interfaces:**
- Produces: `THEME_COMPILER_REPORT_SCHEMA_VERSION`
- Produces: `compileThemeStrategy({ themeResults, sharedOverridesPlan }): object`

- [x] Add tests for project theme, official theme, shared override, and fallback classifications.
- [x] Implement deterministic classification and summary counts.
- [x] Run `pnpm exec node --test tests/theme-compiler.test.js`.
- [x] Commit with `git commit -m "feat: compile theme-first strategy"`.

### Task 2: Vue Report Integration

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `tests/project-aware-binding.test.js`
- Modify: `README.md`

**Interfaces:**
- Adds generated artifact role `theme-compiler-report`
- Writes `theme-compiler-report.json`

- [x] Add tests that a component profile project write includes the theme compiler report.
- [x] Write the report beside existing theme and override plans.
- [x] Document theme-first precedence.
- [x] Run focused project-aware tests.
- [x] Commit with `git commit -m "feat: write theme compiler report"`.
