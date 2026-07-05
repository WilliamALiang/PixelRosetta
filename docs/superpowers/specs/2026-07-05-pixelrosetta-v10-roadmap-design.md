# PixelRosetta v10 Roadmap Design

## Goal

Upgrade PixelRosetta after v9 in five serial phases while preserving the v9
guarded repair safety model. Each phase gets its own development plan,
implementation, verification, and commit before the next phase starts.

## Non-Goals

- Do not expand target-project write scope.
- Do not edit business Vue components.
- Do not edit generated Vue SFCs during guarded repair.
- Do not edit `package.json`, lockfiles, route files, store files, Vite config,
  or project build config.
- Do not install dependencies, run package managers, run Vite, or execute target
  project code.
- Do not add broad automatic apply behavior. All repair writes still require
  explicit accepted ids.

## Phase Order

### v10.0 High-Fidelity Evaluation Loop

Improve the read-only quality signal before repair. v10.0 should compare design
intent, generated artifacts, screenshots when available, and existing v7-v9
evidence to produce more precise component-level and visual-region findings.

Core outputs:

- A deterministic evaluation report with per-region and per-component findings.
- Better repair suggestion evidence for visual drift, mapping drift, theme drift,
  and missing integration wiring.
- Browserless fallback behavior that reports uncertainty honestly instead of
  inventing screenshots.

Safety boundary:

- v10.0 is read-only. It may write artifacts only to `outDir`.

### v10.1 Component Library Mapping Intelligence

Improve component selection for Vue projects with one or more component
libraries. This phase should strengthen adapter metadata, ranking evidence, slot
selection, style policy decisions, and component-map reuse.

Core outputs:

- Multi-library candidate ranking with reasons and confidence.
- Richer adapter protocol coverage for props, slots, variants, and style policy.
- Expanded built-in Ant Design Vue and Vant examples.
- More stable component-map reuse and rejection diagnostics.

Safety boundary:

- v10.1 updates generated integration-pack artifacts and adapter validation only.
  It does not widen guarded repair writes.

### v10.2 Theme And Style Strategy Resolver

Make theme-first behavior a first-class resolver. The resolver should read
project theme evidence when present, compare it with adapter defaults, and decide
whether each delta belongs in theme tokens, CSS variables, shared overrides, or
manual review.

Core outputs:

- A theme strategy report that explains each styling decision.
- Reduced per-component overrides when a shared theme token can solve the drift.
- Safer diagnostics for unsupported styling requirements.

Safety boundary:

- v10.2 may propose guarded `theme-css-write` or existing shared override
  actions, but does not add new target-project write classes.

### v10.3 Sketch And Design Source Fidelity

Improve source parsing and layout facts so downstream codegen and evaluation have
better inputs. This phase focuses on Sketch fidelity and design-source facts that
affect UI accuracy.

Core outputs:

- Better Auto Layout and constraint inference.
- More complete symbol instance override handling.
- Improved text metrics, gradients, masks, image fills, shadows, and blur facts.
- Clear diagnostics when source data cannot support a high-confidence layout.

Safety boundary:

- v10.3 changes parser/export artifacts only. It does not apply project changes.

### v10.4 Agent Experience And Workflow Packaging

Make the agent-facing workflow easier to consume after the technical signals are
stronger. This phase should reduce ambiguity for coding agents and humans using
the MCP/CLI flow.

Core outputs:

- A concise end-to-end handoff summary for agent use.
- Better MCP/CLI examples for Ant Design Vue, Vant, and mixed-library projects.
- Adapter authoring and validation guidance.
- More actionable diagnostics with suggested next safe commands.

Safety boundary:

- v10.4 improves documentation, reports, smoke coverage, and tool ergonomics. It
  does not expand guarded apply permissions.

## Serial Execution Rule

The phases must be executed in order:

1. Write and commit a detailed implementation plan for the current phase.
2. Implement only that phase.
3. Run focused tests, full tests, smoke tests, diff checks, and safety scans
   appropriate to the phase.
4. Update the plan document with implementation status.
5. Commit the implementation.
6. Start the next phase only after the current phase is verified and committed.

## Shared Verification Baseline

Every phase should keep the existing v9 baseline healthy:

- `pnpm test`
- `pnpm exec node scripts/smoke-agent.mjs`
- `git diff --check HEAD`
- Safety scans for dependency installation, project execution, destructive
  commands, deep selectors, and accidental singular `componentLibrary` use.

Focused tests should be added for each phase before implementation whenever
practical.

## Success Criteria

- v10.0-v10.4 are independently reviewable and bisectable through commits.
- The agent can consume stronger evidence without running the target project.
- Component-library selection and theme strategy improve without creating unsafe
  project mutations.
- Guarded repair remains conservative and explicit-acceptance based.
- Existing v5-v9 public flows remain backward compatible.
