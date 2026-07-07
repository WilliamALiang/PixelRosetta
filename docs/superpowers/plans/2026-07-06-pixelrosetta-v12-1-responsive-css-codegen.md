# PixelRosetta v12.1 Responsive CSS Codegen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert safe responsive layout inference into Vue CSS output behind an explicit option.

**Architecture:** Add a small responsive CSS renderer that maps inferred `flex-row`, `flex-column`, and `constrained-absolute` strategies to scoped CSS. Vue generation remains absolute by default and only writes responsive CSS when `responsiveCss: true` is passed.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing `src/codegen/vue.js`, existing `src/codegen/layout/responsive.js`.

## Global Constraints

- Default Vue output must remain unchanged unless `responsiveCss: true`.
- Ambiguous or overlapping layouts must preserve absolute positioning.
- No target project execution.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented `src/codegen/layout/responsive-css.js`, opt-in
`generateVueUi(..., { responsiveCss: true })` support, `generation-report.json`
responsive CSS metadata, public TypeScript types, README documentation, and
focused tests for flex, constrained, and absolute fallback behavior.

Verification completed:

- `pnpm exec node --test tests/responsive-css.test.js tests/vue-codegen.test.js tests/responsive-layout.test.js` passed 38/38.
- `pnpm test` passed.
- `git diff --check HEAD` passed.

### Task 1: Responsive CSS Renderer

**Files:**
- Create: `src/codegen/layout/responsive-css.js`
- Test: `tests/responsive-css.test.js`

**Interfaces:**
- Produces: `buildResponsiveCss({ pageSpec, responsiveLayout }): { cssBlocks: string[], diagnostics: object[] }`

- [x] Add tests for flex column, flex row, constrained absolute, and ambiguous fallback.
- [x] Implement stable class selector output using existing `pr-node` class names.
- [x] Run `pnpm exec node --test tests/responsive-css.test.js`.
- [x] Commit with `git commit -m "feat: render responsive css blocks"`.

### Task 2: Vue Option Integration

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `tests/vue-codegen.test.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Extends: `generateVueUi(spec, { responsiveCss?: boolean })`
- Extends: `generation-report.json.responsiveCss`

- [x] Add tests proving default output is unchanged and opt-in output includes responsive CSS metadata.
- [x] Wire `buildResponsiveCss` into `renderStyle` only when enabled.
- [x] Include responsive CSS diagnostics in the generation report.
- [x] Run focused Vue and responsive tests.
- [x] Commit with `git commit -m "feat: opt into responsive vue css"`.

### Task 3: Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-06-pixelrosetta-v12-1-responsive-css-codegen.md`

- [x] Document the `responsiveCss` option.
- [x] Run `pnpm test` and `git diff --check HEAD`.
- [x] Commit with `git commit -m "docs: document responsive css codegen"`.
