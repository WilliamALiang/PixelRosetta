# PixelRosetta v12.2 Adapter Conformance Suite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a reusable conformance suite for Adapter SDK v3 registries and built-in Vue component adapters.

**Architecture:** Create a pure `src/codegen/binding/conformance.js` module that validates v3 registry shape, role coverage, slot contracts, theme surfaces, and unsafe style policies. The suite consumes adapter objects only and does not import or run component libraries.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing Adapter SDK v3 module.

## Global Constraints

- Do not execute framework code.
- Do not install component libraries.
- Continue rejecting executable adapter fields and deep selector policy.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented `src/codegen/binding/conformance.js` with SDK v3 normalization,
registry shape checks, required role coverage, optional required slot checks,
style-policy safety diagnostics, public TypeScript report types, README
documentation, and focused tests for built-in adapters and failure cases.

Verification completed:

- `pnpm exec node --test tests/adapter-conformance.test.js tests/adapter-sdk-v3.test.js` passed 11/11.
- `pnpm test` passed.
- `git diff --check HEAD` passed.

### Task 1: Conformance Runner

**Files:**
- Create: `src/codegen/binding/conformance.js`
- Test: `tests/adapter-conformance.test.js`

**Interfaces:**
- Produces: `ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION`
- Produces: `runAdapterConformance({ adapters, requiredRoles }): object`

- [x] Add tests covering valid built-in adapters, missing roles, missing required slots, and unsafe policies.
- [x] Implement deterministic report summaries and diagnostics.
- [x] Run `pnpm exec node --test tests/adapter-conformance.test.js`.
- [x] Commit with `git commit -m "feat: add adapter conformance suite"`.

### Task 2: Built-In Adapter Coverage

**Files:**
- Modify: `tests/adapter-conformance.test.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: `antDesignVueAdapter`, `vantAdapter`, `normalizeAdapterToV3`

- [x] Assert Ant Design Vue and Vant adapters pass the default suite.
- [x] Document the conformance report contract.
- [x] Run `pnpm exec node --test tests/adapter-sdk-v3.test.js tests/adapter-conformance.test.js`.
- [x] Commit with `git commit -m "docs: document adapter conformance"`.
