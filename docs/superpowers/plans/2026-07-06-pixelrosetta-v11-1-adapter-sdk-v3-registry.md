# PixelRosetta v11.1 Adapter SDK v3 Registry Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a JSON-only Adapter SDK v3 registry layer for multi-library Vue component adapter onboarding.

**Architecture:** Build v3 as a compatibility layer on top of Adapter SDK v2. `normalizeAdapterToV3` keeps v2 component normalization and adds registry metadata for component libraries, capability matrix, slot contracts, theme surfaces, style policy, and compatibility diagnostics.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing adapter fixtures, no network, no dependency install.

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented Adapter SDK v3 normalization, validation, registry summaries,
multi-library capability matrix, slot/theme/style registry metadata, public
types, README documentation, and executable/deep-selector safety diagnostics.

Verification completed:

- `pnpm exec node --test tests/adapter-sdk-v3.test.js` passed 6/6.
- `pnpm exec node --test tests/adapter-sdk-v3.test.js tests/vue-codegen.test.js` passed 31/31.
- `pnpm exec node scripts/smoke-agent.mjs` passed.
- `pnpm test` passed 350/350.
- `git diff --check HEAD` passed.

## Global Constraints

- Do not expand target-project write scope.
- Do not edit business Vue components or generated Vue SFCs.
- Do not install dependencies or execute target project code.
- Adapter payloads must be pure JSON and reject executable fields.
- v3 must support multiple `componentLibraries`; singular `componentLibrary` remains rejected.

---

### Task 1: v3 Normalizer And Validator

**Files:**
- Create: `src/codegen/binding/adapter-sdk-v3.js`
- Test: `tests/adapter-sdk-v3.test.js`

**Interfaces:**
- Produces: `ADAPTER_SDK_V3_SCHEMA_VERSION = "pixelrosetta.adapter.v3"`
- Produces: `normalizeAdapterToV3(adapter: object): object`
- Produces: `validateAdapterV3(adapter: object): { valid: boolean, diagnostics: Array<object> }`
- Produces: `adapterRegistrySummary(adapter: object): object`

- [ ] **Step 1: Write failing tests**

Add tests for Ant Design Vue and Vant normalization, multi-library registry metadata, executable-field rejection, singular `componentLibrary` rejection, unsafe style policy rejection, and summary determinism.

- [ ] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/adapter-sdk-v3.test.js`

Expected: FAIL because `adapter-sdk-v3.js` does not exist.

- [ ] **Step 3: Implement v3 module**

Implement v3 by importing `normalizeAdapterToV2` and `validateAdapterV2`, copying safe v2 components, deriving `registry.componentLibraries`, `registry.capabilityMatrix`, `registry.themeSurfaces`, `registry.slotContracts`, and `registry.stylePolicies`.

- [ ] **Step 4: Verify GREEN**

Run: `pnpm exec node --test tests/adapter-sdk-v3.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/codegen/binding/adapter-sdk-v3.js tests/adapter-sdk-v3.test.js && git commit -m "feat: add adapter sdk v3 registry"`

### Task 2: Public Surface And Documentation

**Files:**
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-06-pixelrosetta-v11-1-adapter-sdk-v3-registry.md`

- [ ] **Step 1: Add type declarations**

Expose `AdapterSdkV3`, `AdapterRegistrySummary`, and validation result types without removing v2 types.

- [ ] **Step 2: Document v3 registry**

Add README guidance that v3 adapters can describe Ant Design Vue, Vant, Element Plus, Naive UI, or internal libraries through plural `componentLibraries`.

- [ ] **Step 3: Verify**

Run:
- `pnpm exec node --test tests/adapter-sdk-v3.test.js tests/vue-codegen.test.js`
- `pnpm test`
- `git diff --check HEAD`

Expected: all pass.

- [ ] **Step 4: Commit**

Run: `git add src/types.d.ts README.md docs/superpowers/plans/2026-07-06-pixelrosetta-v11-1-adapter-sdk-v3-registry.md && git commit -m "docs: document adapter sdk v3 registry"`
