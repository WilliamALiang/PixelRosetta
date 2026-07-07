# PixelRosetta v12 Quality Execution Design

## Goal

Turn the v11 quality ecosystem into an executable v12 loop: benchmark gates,
responsive Vue output, adapter conformance, slot-aware composition,
theme-first style decisions, feedback lifecycle controls, richer review
reports, and stable agent-facing APIs.

## Scope

v12 is implemented as eight independently testable upgrades. Each upgrade
must keep writes local to PixelRosetta artifacts, generated `outDir` files, or
new documentation. No task may execute target projects, install dependencies,
or broaden guarded repair writes.

## Sequence

1. v12.0 Benchmark quality gates and richer corpus metrics.
2. v12.1 Responsive CSS generation for Vue behind an explicit option.
3. v12.2 Adapter conformance suite for SDK v3 registries.
4. v12.3 Slot-aware component composition.
5. v12.4 Theme-first compiler recommendations.
6. v12.5 Feedback memory lifecycle controls.
7. v12.6 Interactive review report sections.
8. v12.7 Agent API packaging.

## Architecture

The benchmark runner remains the outer safety net and provides report-level
thresholds. Vue generation consumes responsive, binding, slot, theme, and
feedback analysis as deterministic data and writes static artifacts only.
Adapter and API packaging modules expose pure validators and summaries so
agents can inspect capabilities without executing framework code.

## Invariants

- No network access is required.
- No target project command is executed.
- Generated reports must be deterministic JSON or escaped static HTML.
- Unsafe adapter executable fields remain rejected.
- Theme decisions must prefer detected project theme, then official defaults,
  then shared overrides.
- Feedback memory may influence only matching project fingerprints.

## Verification

Each v12 step has focused Node test coverage. The final gate is:

- `pnpm test`
- `pnpm exec node scripts/smoke-agent.mjs`
- `pnpm exec node scripts/smoke-corpus.mjs`
- `git diff --check HEAD`

