# PixelRosetta v12.7 Agent API Packaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose v12 reports through stable package exports and MCP/CLI-facing summaries for agents.

**Architecture:** Add an agent API module that re-exports safe pure helpers and report schema versions. Surface the benchmark and review entry points through package exports without changing existing defaults.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing package exports, existing MCP tools.

## Global Constraints

- Do not break existing package exports.
- Do not expose helpers that execute target project code.
- Keep API payloads JSON-serializable.

---

### Task 1: Agent API Module

**Files:**
- Create: `src/agent-api.js`
- Modify: `package.json`
- Modify: `src/types.d.ts`
- Test: `tests/agent-api.test.js`

**Interfaces:**
- Produces: package export `./agent-api`
- Exports: benchmark, adapter conformance, responsive, review, feedback, and theme schema versions plus safe helper functions.

- [ ] Add tests that import `pixelrosetta/agent-api` through package exports.
- [ ] Implement export surface with pure helpers only.
- [ ] Run `pnpm exec node --test tests/agent-api.test.js`.
- [ ] Commit with `git commit -m "feat: expose agent api helpers"`.

### Task 2: Final Documentation And Gate

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-06-pixelrosetta-v12-7-agent-api-packaging.md`

- [ ] Document the v12 agent API import path and report flow.
- [ ] Run `pnpm test`.
- [ ] Run `pnpm exec node scripts/smoke-agent.mjs`.
- [ ] Run `pnpm exec node scripts/smoke-corpus.mjs`.
- [ ] Run `git diff --check HEAD`.
- [ ] Commit with `git commit -m "docs: document agent api packaging"`.

