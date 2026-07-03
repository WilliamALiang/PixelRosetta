# Task 2 Report: Evidence Loader And Project Integration Quality Evaluator

## What I implemented

- Added `src/codegen/quality/evidence.js`.
  - Loads v6 integration-pack artifacts from the plan directory.
  - Reads optional page spec JSON when provided.
  - Scans the current Vue project via `scanVueProject({ projectRoot })`.
  - Validates `planFile`, `projectRoot`, `pageSpecFile`, and `outDir` against symlink traversal before reading.
- Added `src/codegen/quality/project-integration.js`.
  - Re-exports `loadQualityEvidence` from `evidence.js` for test/import compatibility.
  - Evaluates project-integration quality from loaded evidence.
  - Uses `validateIntegrationPlan(...)` in `apply` mode with all action ids accepted so v6 write-action support rules are reused without requiring user acceptance.
  - Emits quality diagnostics for:
    - invalid or missing integration plan
    - blocked validation outcomes
    - validation block issues
    - review-only write actions
    - project fingerprint mismatch
    - plan policies that allow package install or project writes
    - unsafe package-install / command-execution suggestions in action evidence
    - prohibited `:deep` / `::v-deep` selector suggestions
    - destructive delete suggestions
  - Produces a bounded score from accumulated diagnostics.
- Extended `tests/quality.test.js` with project-integration and evidence-loader coverage.

## Tests and results

- RED:
  - Command: `pnpm exec node --test tests/quality.test.js --test-name-pattern "project integration"`
  - Result: failed with `ERR_MODULE_NOT_FOUND` for `src/codegen/quality/project-integration.js`
- GREEN:
  - Command: `pnpm exec node --test tests/quality.test.js --test-name-pattern "project integration"`
  - Result: passed
- Final verification:
  - Command: `pnpm exec node --test tests/quality.test.js`
  - Result: 11 tests passed, 0 failed

## TDD RED/GREEN evidence

- Added failing tests before creating either production module.
- Confirmed the first failure was the expected missing-module error from the brief.
- Implemented the minimum new modules to satisfy the new tests.
- Added follow-up tests to cover the extra v7 policy diagnostics introduced during implementation.
- Re-ran the targeted test, then the full `tests/quality.test.js` suite.

## Files changed

- `src/codegen/quality/evidence.js`
- `src/codegen/quality/project-integration.js`
- `tests/quality.test.js`

## Self-review findings

- Kept edits within the owned files only.
- Preserved the existing `scanVueProject({ projectRoot })` call shape.
- Reused existing validation helpers from `src/codegen/integration/validate.js`.
- Avoided any target-project writes, dependency installs, or code execution.
- Added explicit test coverage for symlinked `outDir` rejection and advisory-policy blocking diagnostics introduced in this task.

## Concerns

- `loadQualityEvidence` currently validates that `outDir` exists and is not symlinked when provided, but this task does not yet write any quality artifacts itself. If later tasks add report writers here, they should reuse the same path-safety model for actual artifact emission, not only for evidence loading.
