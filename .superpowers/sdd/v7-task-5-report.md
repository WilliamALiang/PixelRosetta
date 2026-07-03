# Task 5 Report: CLI And MCP Quality Gate Surfaces

## What I implemented

- Added CLI command `quality-check` in `src/cli.js`.
  - Calls `evaluateIntegrationQuality(...)`.
  - Requires `<integration-plan-json> --project-root <dir> --out <dir>`.
  - Accepts optional `--page-spec`, `--expected-screenshot`, `--actual-screenshot`, and `--threshold`.
  - Prints the structured quality result JSON.
  - Added clear validation for missing required arguments and invalid numeric threshold input.

- Added MCP tool `evaluate_integration_quality` in `src/mcp/tools.js`.
  - Exposed in `pixelRosettaTools`.
  - Calls `evaluateIntegrationQuality(...)`.
  - Requires `planFile`, `projectRoot`, and `outDir`.
  - Supports optional `pageSpecFile`, `expectedScreenshot`, `actualScreenshot`, and `threshold`.
  - Returns the structured result through `toolResult(...)`.

- Added test coverage in `tests/quality.test.js` and `tests/mcp.test.js`.
  - CLI test verifies `quality-check` succeeds and emits `pixelrosetta.quality-report.json` and `pixelrosetta.quality-repair-plan.json`.
  - MCP test verifies `evaluate_integration_quality` is callable, returns a numeric score, and writes a readable quality report artifact.
  - Updated the MCP tool-definition expectation to include `evaluate_integration_quality`.
  - Fixed the new MCP test fixture to use `realpath(tmpdir())` so it respects the existing symlink-rejection path-safety model.

## Tests and results

### RED evidence

Command:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js --test-name-pattern "quality-check|evaluate_integration_quality"
```

Result: FAIL

- `Unknown PixelRosetta MCP tool: evaluate_integration_quality`
- CLI `quality-check` process exited with status `1`

### GREEN evidence

Command:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js --test-name-pattern "quality-check|evaluate_integration_quality|exports the v1 MCP tool definitions"
```

Result: PASS (`45` tests, `0` failures)

### Additional verification

Command:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js
```

Result: PASS (`45` tests, `0` failures)

## Files changed

- `src/cli.js`
- `src/mcp/tools.js`
- `tests/quality.test.js`
- `tests/mcp.test.js`

## Self-review findings

- The new CLI and MCP surfaces are thin wrappers over `evaluateIntegrationQuality`, with no repair-apply or mutation path added.
- The change stays within the ownership boundary from the brief.
- Required CLI validation is explicit and readable.
- Existing v7 constraints remain intact because the quality gate only evaluates and writes artifacts to `outDir`.
- The MCP test now intentionally uses the real tmp path so it matches the established symlink-containment rules instead of masking them.

## Concerns

- None at this point.

## Review fix follow-up

### Findings addressed

- Strengthened the CLI `quality-check` test to read both generated artifacts, parse them, and assert:
  - `reportFile` has schema version `pixelrosetta.quality-report.v1`
  - `repairPlanFile` has schema version `pixelrosetta.quality-repair-plan.v1`
- Strengthened the MCP `evaluate_integration_quality` test to assert `repairPlanFile` is returned, read both artifacts, and assert the same schema versions.
- Added a CLI negative test for invalid non-numeric `--threshold` that requires a non-zero exit status and a threshold-related stderr message.

### Verification evidence

Command:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js --test-name-pattern "quality-check|evaluate_integration_quality|exports the v1 MCP tool definitions"
```

Result: PASS (`46` tests, `0` failures)

Command:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js
```

Result: PASS (`46` tests, `0` failures)

### Files updated for this fix

- `tests/quality.test.js`
- `tests/mcp.test.js`
- `.superpowers/sdd/v7-task-5-report.md`

## Evidence containment reconciliation

### Finding addressed

- Updated `src/codegen/quality/evaluate.js` so `evaluateIntegrationQuality(...)` now calls `loadQualityEvidence(...)` with `outDir: dirname(options.planFile)`.
- This keeps evidence loading anchored to the integration pack directory, so the existing `planFile` / `packDir` containment checks and symlink rejection still run through the public quality surfaces.
- Artifact output remains independent: report and repair-plan files are still written only through `prepareQualityOutDir(options.outDir)` and `writeJsonArtifact(...)`.

### Test coverage adjustment

- Tightened `tests/quality.test.js` in `evaluateIntegrationQuality writes report and repair plan artifacts` to assert:
  - `reportFile` and `repairPlanFile` land under the separate evaluation `outDir`
  - no quality artifacts are written back into the integration pack directory beside `planFile`
- Left the direct `loadQualityEvidence(...)` containment tests unchanged so they continue to cover the lower-level rejection paths directly.

### Verification evidence

Command:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js --test-name-pattern "quality-check|evaluate_integration_quality|exports the v1 MCP tool definitions"
```

Result: PASS (`46` tests, `0` failures)

Command:

```bash
pnpm exec node --test tests/quality.test.js tests/mcp.test.js
```

Result: PASS (`46` tests, `0` failures)

### Files updated for containment fix

- `src/codegen/quality/evaluate.js`
- `tests/quality.test.js`
- `.superpowers/sdd/v7-task-5-report.md`
