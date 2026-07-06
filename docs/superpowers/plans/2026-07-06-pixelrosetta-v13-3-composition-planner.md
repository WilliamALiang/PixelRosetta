# PixelRosetta v13.3 Composition Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make component, prop, and slot choices easier for agents to inspect before generated Vue is accepted.

**Architecture:** Add a composition planner that reads component binding decisions and emits a deterministic per-node plan. Vue component generation writes `composition-plan-report.json` when component binding is enabled.

**Tech Stack:** Node.js 22, ESM JavaScript, existing binding report and Vue codegen.

## Global Constraints

- Do not change rendered Vue output in this increment.
- The planner is evidence-only and must be JSON-serializable.
- Export the helper from `pixelrosetta/agent-api`.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

### Task 1: Composition Planner Report

**Files:**
- Create: `src/codegen/binding/composition-planner.js`
- Modify: `src/codegen/vue.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/composition-planner.test.js`
- Modify: `tests/vue-codegen.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `COMPOSITION_PLAN_SCHEMA_VERSION`
- Produces: `createCompositionPlan({ bindingReport })`
- Vue output: `composition-plan-report.json` with role `composition-plan-report`

- [x] Add planner tests for props, named slots, fallback reasons, and diagnostics.
- [x] Implement deterministic report generation.
- [x] Wire the report into component-profile Vue generation.
- [x] Export public API and types.
- [x] Document v13.3 composition planning.
- [x] Run `pnpm exec node --test tests/composition-planner.test.js tests/vue-codegen.test.js`.
- [x] Commit with `git commit -m "feat: add vue composition planning report"`.
