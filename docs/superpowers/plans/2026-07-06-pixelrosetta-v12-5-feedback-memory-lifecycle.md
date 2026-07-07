# PixelRosetta v12.5 Feedback Memory Lifecycle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add review, pruning, and merge controls for project-scoped feedback memory.

**Architecture:** Extend `src/codegen/memory/feedback.js` with pure lifecycle helpers. The helpers summarize pending, approved, rejected, stale, and conflicting records and can prune records without matching project fingerprints.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing feedback memory schema.

## Global Constraints

- Do not apply feedback across mismatched project fingerprints.
- Rejected feedback may produce diagnostics but cannot create bindings.
- Lifecycle helpers must be pure and deterministic.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

Implemented `summarizeFeedbackMemory`, `pruneFeedbackMemory`, and
`mergeFeedbackMemories` as pure deterministic lifecycle helpers. Added public
summary types, README documentation, and focused tests for statuses, stale
records, project mismatches, conflicts, pruning, and latest-record merging.

Verification completed:

- `pnpm exec node --test tests/feedback-memory.test.js` passed 8/8.
- `pnpm test` passed.
- `git diff --check HEAD` passed.

### Task 1: Lifecycle Summary

**Files:**
- Modify: `src/codegen/memory/feedback.js`
- Modify: `tests/feedback-memory.test.js`

**Interfaces:**
- Produces: `summarizeFeedbackMemory(feedback, { projectFingerprint }): object`

- [x] Add tests for approved, rejected, pending, mismatched, and stale records.
- [x] Implement stable counts and diagnostics.
- [x] Run `pnpm exec node --test tests/feedback-memory.test.js`.
- [x] Commit with `git commit -m "feat: summarize feedback memory lifecycle"`.

### Task 2: Prune And Merge

**Files:**
- Modify: `src/codegen/memory/feedback.js`
- Modify: `tests/feedback-memory.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `pruneFeedbackMemory(feedback, options): object`
- Produces: `mergeFeedbackMemories(memories, options): object`

- [x] Add tests for pruning stale entries and merging latest approved decisions.
- [x] Implement deterministic ordering by project fingerprint and source layer id.
- [x] Document lifecycle fields.
- [x] Run feedback memory tests.
- [x] Commit with `git commit -m "feat: manage feedback memory lifecycle"`.
