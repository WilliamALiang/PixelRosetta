# PixelRosetta v13.5 Agent Workflow API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide a one-shot local workflow helper for agents that need Vue generation plus review artifacts.

**Architecture:** Add a workflow module that orchestrates existing `generateVueUi` and `createReviewReport` into a single artifact tree. The workflow does not run target code or apply repairs.

**Tech Stack:** Node.js 22, ESM JavaScript, existing Vue codegen and review report.

## Global Constraints

- Write only under caller-provided `outDir`.
- Do not run target project code or apply guarded repairs.
- Export the helper from `pixelrosetta/agent-api`.

---

## Implementation Status (2026-07-06)

Status: planned.

### Task 1: Agent Workflow Helper

**Files:**
- Create: `src/workflow/agent-workflow.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/agent-workflow.test.js`
- Modify: `README.md`

**Interfaces:**
- Produces: `AGENT_WORKFLOW_REPORT_SCHEMA_VERSION`
- Produces: `runAgentWorkflow({ pageSpec, outDir, projectRoot?, componentBindingConfig?, responsiveCss?, responsiveBreakpoints? })`

- [ ] Add tests for local Vue generation plus review report orchestration.
- [ ] Implement artifact summary and status calculation.
- [ ] Export public API and types.
- [ ] Document v13.5 workflow helper.
- [ ] Run `pnpm exec node --test tests/agent-workflow.test.js`.
- [ ] Commit with `git commit -m "feat: add local agent workflow api"`.

