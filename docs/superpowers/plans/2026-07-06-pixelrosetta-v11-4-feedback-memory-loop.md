# PixelRosetta v11.4 Feedback Memory Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist project-scoped mapping, slot, theme, and style feedback so future runs can reuse confirmed decisions without crossing project fingerprints.

**Architecture:** Add `src/codegen/memory/feedback.js` for deterministic JSON memory normalization and merging. Integrate approved mapping feedback into the existing component binding memory path without bypassing adapter validation.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing component-map memory matching.

## Global Constraints

- Do not expand target-project write scope.
- Feedback memory writes only to explicit artifact paths.
- Memory must not apply when `projectFingerprint` differs.
- Rejected choices may reduce confidence or emit diagnostics but must not auto-apply repairs.

---

### Task 1: Feedback Memory Module

**Files:**
- Create: `src/codegen/memory/feedback.js`
- Test: `tests/feedback-memory.test.js`

**Interfaces:**
- Produces: `FEEDBACK_MEMORY_SCHEMA_VERSION = "pixelrosetta.feedback-memory.v1"`
- Produces: `normalizeFeedbackMemory(memory: object): object`
- Produces: `mergeFeedbackMemory({ current, feedback, projectFingerprint }): object`
- Produces: `memoryForProject(memory: object, projectFingerprint: string): object | null`
- Produces: `componentMapFromFeedback(memory: object, projectFingerprint: string): object | null`

- [ ] **Step 1: Write failing tests**

Add tests for deterministic merge ordering, fingerprint mismatch rejection, approved component mapping conversion, rejected mapping diagnostics, and slot/theme feedback preservation.

- [ ] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/feedback-memory.test.js`

Expected: FAIL because `feedback.js` does not exist.

- [ ] **Step 3: Implement memory module**

Normalize records by id, reject missing project fingerprints, dedupe by record id, and convert approved mapping records into `pixelrosetta.component-map.v1` entries.

- [ ] **Step 4: Verify GREEN**

Run: `pnpm exec node --test tests/feedback-memory.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/codegen/memory/feedback.js tests/feedback-memory.test.js && git commit -m "feat: add feedback memory artifacts"`

### Task 2: Binding Integration And Documentation

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `tests/vue-codegen.test.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-06-pixelrosetta-v11-4-feedback-memory-loop.md`

- [ ] **Step 1: Write failing test**

Extend Vue codegen tests to pass `feedbackMemoryFile` and assert approved feedback can influence existing binding memory while mismatched fingerprints are ignored.

- [ ] **Step 2: Verify RED**

Run: `pnpm exec node --test tests/vue-codegen.test.js`

Expected: FAIL because `feedbackMemoryFile` is not supported.

- [ ] **Step 3: Implement integration**

Add an optional `feedbackMemoryFile` option to `generateVueUi`. When integration pack and project context are enabled, read feedback memory, convert approved records to component-map memory for the same fingerprint, and merge with existing `bindingMemoryFile` preference without lowering validation.

- [ ] **Step 4: Verify**

Run:
- `pnpm exec node --test tests/feedback-memory.test.js tests/vue-codegen.test.js`
- `pnpm exec node scripts/smoke-agent.mjs`
- `pnpm test`
- `git diff --check HEAD`

Expected: all pass.

- [ ] **Step 5: Commit**

Run: `git add src/codegen/vue.js tests/vue-codegen.test.js src/types.d.ts README.md docs/superpowers/plans/2026-07-06-pixelrosetta-v11-4-feedback-memory-loop.md && git commit -m "feat: use project feedback memory"`
