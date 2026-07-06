# PixelRosetta v13.2 Adapter Authoring Kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide a deterministic JSON authoring kit for third-party Vue component library adapters.

**Architecture:** Add a pure helper that returns an Adapter SDK v3 skeleton, starter fixtures, required role checklist, slot checklist, and conformance command metadata. The kit stays data-only and never imports or executes the target library.

**Tech Stack:** Node.js 22, ESM JavaScript, Adapter SDK v3.

## Global Constraints

- Adapter templates must be JSON-serializable and contain no executable fields.
- Singular `componentLibrary` must not appear in generated templates.
- Export the helper from `pixelrosetta/agent-api`.

---

## Implementation Status (2026-07-06)

Status: implemented and verified.

### Task 1: Adapter Authoring Kit Helper

**Files:**
- Create: `src/codegen/binding/adapter-authoring.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/adapter-authoring.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `ADAPTER_AUTHORING_KIT_SCHEMA_VERSION`
- Produces: `createAdapterAuthoringKit({ adapterId, displayName?, packageName?, components? })`

- [x] Add tests for safe SDK v3 template generation.
- [x] Implement starter fixtures and checklist generation.
- [x] Verify generated template passes adapter v3 validation after normalization.
- [x] Export public API and types.
- [x] Document v13.2 adapter authoring workflow.
- [x] Run `pnpm exec node --test tests/adapter-authoring.test.js`.
- [x] Commit with `git commit -m "feat: add adapter authoring kit"`.
