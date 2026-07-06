# PixelRosetta v13.4 Responsive Breakpoints Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a breakpoint-aware responsive report so agents can reason about mobile, tablet, and desktop layout risk separately.

**Architecture:** Add a pure breakpoint report helper that wraps existing responsive layout inference. Vue generation can opt into including the breakpoint report in `generation-report.json`.

**Tech Stack:** Node.js 22, ESM JavaScript, existing responsive layout inference.

## Global Constraints

- Do not replace existing responsive CSS behavior.
- Breakpoint reports are advisory and do not write target project files.
- Export the helper from `pixelrosetta/agent-api`.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

### Task 1: Breakpoint Responsive Report

**Files:**
- Create: `src/codegen/layout/breakpoints.js`
- Modify: `src/codegen/vue.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/responsive-breakpoints.test.js`
- Modify: `tests/vue-codegen.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION`
- Produces: `inferBreakpointResponsiveLayout({ pageSpec, breakpoints? })`
- Vue option: `responsiveBreakpoints?: boolean`

- [x] Add tests for default mobile/tablet/desktop breakpoints.
- [x] Implement report summary and per-breakpoint risk counts.
- [x] Wire opt-in report into Vue generation.
- [x] Export public API and types.
- [x] Document v13.4 breakpoint reports.
- [x] Run `pnpm exec node --test tests/responsive-breakpoints.test.js tests/vue-codegen.test.js`.
- [x] Commit with `git commit -m "feat: add responsive breakpoint reports"`.
