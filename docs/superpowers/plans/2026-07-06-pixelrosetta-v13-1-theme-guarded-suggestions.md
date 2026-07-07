# PixelRosetta v13.1 Theme Guarded Suggestions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert safe theme compiler entries into guarded repair suggestions that the existing guarded repair apply path can review and dry-run.

**Architecture:** Add a converter from `pixelrosetta.theme-compiler.v1` entries to `pixelrosetta.quality-repair-plan.v1` suggestions. Only CSS custom property writes become low-risk `theme-token-adjustment` suggestions; unsupported entries become diagnostics.

**Tech Stack:** Node.js 22, ESM JavaScript, existing guarded repair schema and tests.

## Global Constraints

- Do not write target project files from the converter.
- Only generate guarded suggestions for CSS custom properties.
- Keep actual project writes behind existing guarded apply accepted ids.
- Export the helper from `pixelrosetta/agent-api`.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

### Task 1: Theme Compiler Suggestion Converter

**Files:**
- Create: `src/codegen/guarded-repair/theme-suggestions.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/theme-guarded-suggestions.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION`
- Produces: `createThemeGuardedRepairPlan({ themeCompilerReport, targetPath? })`

- [x] Add tests for CSS variable suggestions and unsupported fallback diagnostics.
- [x] Implement conversion to quality repair plan suggestions.
- [x] Verify converted suggestions can feed `createGuardedRepairPlan` for `theme-css-write`.
- [x] Export public API and types.
- [x] Document v13.1 theme guarded workflow.
- [x] Run `pnpm exec node --test tests/theme-guarded-suggestions.test.js`.
- [x] Commit with `git commit -m "feat: convert theme compiler output to guarded suggestions"`.
