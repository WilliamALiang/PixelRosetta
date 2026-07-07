# PixelRosetta v13 Project Readiness Design

## Purpose

v12 made PixelRosetta easier for agents to inspect, explain, and call. v13
focuses on making those capabilities durable in real Vue project workflows
without expanding unsafe write scope.

## Scope

v13 is split into seven independently testable increments:

1. v13.0 real Vue project compatibility matrix.
2. v13.1 theme compiler to guarded repair suggestions.
3. v13.2 adapter authoring kit.
4. v13.3 slot and prop composition planner.
5. v13.4 responsive breakpoint report model.
6. v13.5 one-shot agent workflow API.
7. v13.6 review action feedback export.

## Non-Goals

- Do not run target project code, Vite, package managers, or browser build
  commands.
- Do not install component libraries.
- Do not write target project files except through the existing guarded repair
  apply path with explicit accepted ids.
- Do not replace existing v12 artifacts; v13 adds reports and helper APIs.

## Architecture

v13 keeps the existing artifact-first boundary. New modules either summarize
existing generated artifacts, create local report artifacts under caller-provided
directories, or convert existing reports into reviewable suggestions. Existing
Vue generation, guarded repair, review report, feedback memory, and agent API
modules remain the integration points.

## Interfaces

- `runVueProjectCompatibilityMatrix(...)` produces
  `pixelrosetta.project-compatibility.v1`.
- `createThemeGuardedRepairPlan(...)` produces
  `pixelrosetta.quality-repair-plan.v1` suggestions from
  `pixelrosetta.theme-compiler.v1`.
- `createAdapterAuthoringKit(...)` produces
  `pixelrosetta.adapter-authoring-kit.v1`.
- `createCompositionPlan(...)` produces
  `pixelrosetta.composition-plan.v1`.
- `inferBreakpointResponsiveLayout(...)` produces
  `pixelrosetta.responsive-breakpoints.v1`.
- `runAgentWorkflow(...)` produces `pixelrosetta.agent-workflow.v1`.
- `reviewActionsToFeedbackMemory(...)` produces
  `pixelrosetta.feedback-memory.v1`.

All new public helpers must be exported from `pixelrosetta/agent-api`.

## Safety

Generated artifacts can be written only below explicit `outDir` values. Project
compatibility and workflow helpers may read project files through the existing
Vue project scanner, but they must not execute project scripts or mutate project
files. Theme repair suggestions become guarded repair inputs; actual writes
remain controlled by existing accepted-id guarded apply.

## Testing

Each increment gets focused Node test coverage. The final gate is:

- `pnpm test`
- `pnpm exec node scripts/smoke-agent.mjs`
- `pnpm exec node scripts/smoke-corpus.mjs`
- `git diff --check HEAD`

