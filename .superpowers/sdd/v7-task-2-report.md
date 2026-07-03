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

## Task 2 review-fix follow-up

- Expanded forbidden-text scanning from `plan.actions[*]` to the full loaded evidence set: `plan`, `validationReport`, `componentBindingsReport`, `componentMap`, `adapterLock`, `themeDeltaReport`, `generationReport`, and `pageSpec` when present.
- Broadened blocking text detection to catch package-manager install flows, `npx`, `node scripts/...`, `vite build/dev`, `exec(...)`, `spawn(...)`, `rm -rf`, `rm -f`, and plain delete/remove file or directory instructions.
- Hardened `loadQualityEvidence` so each optional pack artifact is symlink-checked before read and still resolves to `null` when absent.
- Added regression tests for symlinked pack artifact rejection, the uncovered validation/policy diagnostic branches, and non-plan artifact scans across the broadened command variants.

### Review-fix verification

- Command: `pnpm exec node --test tests/quality.test.js`
- Output summary: PASS, 13 tests passed, 0 failed, 0 skipped, duration ~226ms.

### Finish-only handoff

- Re-checked all requested files unmodified since prior update and reran `pnpm exec node --test tests/quality.test.js`.
- Current verification: PASS, 13 tests passed, 0 failed, 0 skipped, duration ~236ms.

## Task 2 reviewer follow-up: broadened forbidden text matching

- Expanded `quality.project.projectExecutionSuggested` matching to block package-manager run commands for `build`/`dev` and `node ./scripts/...` variants in scanned artifact text.
- Expanded `quality.project.destructiveDeleteSuggested` matching to block `rm -r...` variants and plain `delete/remove <path>` instructions in scanned artifact text while preserving prior `rm -f` coverage.
- Added focused regression coverage in `tests/quality.test.js` for non-plan artifacts containing:
  - `npm run build`
  - `pnpm run dev`
  - `node ./scripts/foo.js`
  - `rm -r dist`
  - `delete src/legacy`

### Reviewer follow-up verification

- Command: `pnpm exec node --test tests/quality.test.js`
- Result: PASS, 14 tests passed, 0 failed, 0 skipped, duration ~237ms.

## Remaining review finding: outDir containment for evidence loading

- Hardened `loadQualityEvidence` so a provided `outDir` must lexically contain both the resolved `planFile` and its derived `packDir`, using separator-guarded resolved-path checks after the existing symlink validation.
- Preserved the current behavior where missing optional pack artifacts still load as `null` when the resolved pack directory is valid and inside `outDir`.
- Added a focused regression test that builds a valid integration pack in one directory, passes a different valid non-symlink `outDir`, and asserts `loadQualityEvidence` rejects it with `planFile must be inside outDir`.

### Remaining finding verification

- RED:
  - Command: `pnpm exec node --test tests/quality.test.js`
  - Result: FAIL, `loadQualityEvidence rejects plan file outside provided outDir` reported `Missing expected rejection.`
- GREEN:
  - Command: `pnpm exec node --test tests/quality.test.js`
  - Result: PASS, 15 tests passed, 0 failed, 0 skipped, duration ~227ms.
