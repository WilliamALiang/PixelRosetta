# PixelRosetta v13.6 Review Feedback Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert explicit local review decisions into project-scoped feedback memory artifacts.

**Architecture:** Add a pure converter from review actions to
`pixelrosetta.feedback-memory.v1`. This keeps review decisions auditable and
lets future generation reuse accepted component, slot, theme, and style choices.

**Tech Stack:** Node.js 22, ESM JavaScript, existing feedback memory schema.

## Global Constraints

- Do not infer approval from viewing a report; only explicit action objects are converted.
- Require a `projectFingerprint` before emitting feedback records.
- Export the helper from `pixelrosetta/agent-api`.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

### Task 1: Review Actions To Feedback Memory

**Files:**
- Create: `src/codegen/review/actions.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/review-actions.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `REVIEW_ACTIONS_SCHEMA_VERSION`
- Produces: `reviewActionsToFeedbackMemory({ projectFingerprint, actions })`

- [x] Add tests for accepted, rejected, and invalid action records.
- [x] Implement deterministic feedback memory conversion.
- [x] Export public API and types.
- [x] Document v13.6 feedback export.
- [x] Run `pnpm exec node --test tests/review-actions.test.js`.
- [x] Commit with `git commit -m "feat: export review actions as feedback memory"`.
