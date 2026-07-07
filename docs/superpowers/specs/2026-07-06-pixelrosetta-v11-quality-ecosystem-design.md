# PixelRosetta v11 Quality Ecosystem Design

## Goal

Upgrade PixelRosetta after v10 with a measurable quality loop, stronger Vue
component-library onboarding, responsive layout inference, a human-readable
review surface, and project-scoped feedback memory.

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
- Do not fetch external Sketch examples or third-party component metadata from
  the network.

## Execution Order

v11 is implemented in this order:

1. v11.0 Real Case Benchmark Corpus
2. v11.1 Adapter SDK v3 Registry
3. v11.2 Responsive Layout Inference
4. v11.3 Human Review Report UI
5. v11.4 Feedback Memory Loop

The numbering follows execution order. Adapter SDK v3 intentionally comes before
responsive layout inference because downstream layout and review reports need a
stable component capability vocabulary.

## v11.0 Real Case Benchmark Corpus

Create a deterministic corpus runner over local evaluation fixtures. The runner
loads a JSON manifest, validates each case, executes a supplied or built-in case
runner, and writes a benchmark report that records pass/fail status, score
summary, artifact paths, and diagnostics.

Core outputs:

- `src/evaluation/corpus.js`
- `fixtures/evaluation/v11-corpus.json`
- `scripts/smoke-corpus.mjs`
- `tests/corpus.test.js`

Success criteria:

- Corpus reports are deterministic.
- Browserless environments produce explicit degraded diagnostics instead of fake
  visual confidence.
- The runner writes only under caller-provided `outDir`.

## v11.1 Adapter SDK v3 Registry

Add a JSON-only Adapter SDK v3 layer on top of v2. v3 introduces registry-level
metadata for external Vue component libraries: capability matrix, slot
contracts, theme surfaces, style override policy, version compatibility, and
safe degradation diagnostics.

Core outputs:

- `src/codegen/binding/adapter-sdk-v3.js`
- v3-normalized Ant Design Vue and Vant fixture coverage
- validation tests that reject executable fields and unsafe style policies

Success criteria:

- Existing v2 adapters remain supported.
- v3 registry data can describe multiple libraries without singular
  `componentLibrary` assumptions.
- Adapter data stays pure JSON and cannot carry executable hooks.

## v11.2 Responsive Layout Inference

Use v10 Sketch layout hints and Page Spec geometry to emit responsive layout
recommendations. The inference is read-only and produces layout strategy
metadata for generated Vue artifacts and review reports without changing guarded
repair write classes.

Core outputs:

- `src/codegen/layout/responsive.js`
- Vue generation report fields for responsive layout strategy
- tests for stack layout, pinned/fixed layout, and absolute fallback

Success criteria:

- Stack-like children produce deterministic flex recommendations.
- Ambiguous geometry degrades to absolute layout with diagnostics.
- Generated reports explain why a strategy was chosen.

## v11.3 Human Review Report UI

Generate a local HTML review report for humans. Agents continue to consume JSON;
the HTML report summarizes quality, component mapping, adapter registry, theme
strategy, responsive layout decisions, guarded repair ids, and safe next steps.

Core outputs:

- `src/codegen/review/report.js`
- review report artifact emitted from handoff or smoke flows
- README and smoke coverage

Success criteria:

- Report generation is local and deterministic.
- The report contains no executable project commands.
- It links or names artifacts relative to the output directory.

## v11.4 Feedback Memory Loop

Persist project-scoped feedback decisions for future runs. Feedback can record
accepted component mappings, rejected mappings, slot choices, theme strategy
preferences, and style override decisions. Reads are fingerprint-scoped and
write only to explicit memory artifact paths.

Core outputs:

- `src/codegen/memory/feedback.js`
- binding integration that consumes approved memory
- tests for fingerprint mismatch rejection and deterministic memory merging

Success criteria:

- Memory never applies across different project fingerprints.
- Rejected choices reduce confidence or add diagnostics.
- Accepted choices can influence ranking without bypassing adapter validation.

## Shared Safety Boundary

Every phase keeps the v9/v10 safety model:

- `pnpm test`
- `pnpm exec node scripts/smoke-agent.mjs`
- `git diff --check HEAD`
- safety scans for dependency installation, project execution, destructive
  commands, deep selectors, and accidental singular `componentLibrary` use

Each phase must have its own implementation plan, focused tests, implementation,
verification, documentation update, and commit before the next phase starts.
