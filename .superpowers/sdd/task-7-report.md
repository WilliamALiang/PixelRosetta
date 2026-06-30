# Task 7 Report

## Scope

Implemented Task 7: public v6 integration-pack types, README usage docs, smoke verification, and focused test coverage.

Touched files:

- `src/types.d.ts`
- `README.md`
- `scripts/smoke-agent.mjs`
- `tests/vue-codegen.test.js`
- `.superpowers/sdd/task-7-report.md`

## TDD Cycle

### Red

Added failing assertions for:

- public v6 Vue integration-pack TypeScript declarations
- README v6 Project Integration Pack guidance
- smoke-agent Vue integration-pack artifact verification

Verified failure with:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Observed 3 expected failures:

- missing `integrationPack` / `bindingMemoryFile` / integration apply types in `src/types.d.ts`
- missing README v6 integration-pack/apply guidance
- smoke agent did not exercise `convert_design_to_code` for Vue integration-pack dry run

### Green

Implemented the missing public surface and verification wiring:

- `src/types.d.ts`
  - added `integrationPack?: boolean` and `bindingMemoryFile?: string | null` to `GenerateVueUiOptions`
  - added public v6 plan/apply/report declarations covering:
    - multiple component-library adapters
    - integration diagnostics, actions, plan files, adapter lock, validation report
    - guarded apply options and apply report output
- `README.md`
  - added a v6 Project Integration Pack section
  - documented dry-run generation, generated artifacts, guarded `apply-plan`, MCP `apply_integration_plan`, and explicit `acceptedActionIds`
  - stated that conversion/apply do not install dependencies or execute target-project code
- `scripts/smoke-agent.mjs`
  - kept the existing preview/screenshot/diff/react smoke path
  - added a Vue `convert_design_to_code` dry run with `integrationPack: true`
  - creates a minimal temp Vue project root for project-aware binding
  - hard-fails if required integration-pack artifacts are missing
- `tests/vue-codegen.test.js`
  - added public types, README, and smoke-script assertions

## Verification

Focused v6 suite:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js tests/component-binding.test.js
```

Result:

- 89 tests passed
- 0 failed

Full suite:

```bash
pnpm test
```

Result:

- 215 tests passed
- 0 failed

Smoke:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Result:

- `"ok": true`
- browser diagnostic present: `visual.browserUnavailable`
- Vue integration-pack smoke verified:
  - `pixelrosetta.integration-plan.json`
  - `component-map.generated.json`
  - `adapter-lock.generated.json`
  - `integration-validation-report.json`

Safety checks:

```bash
git diff --check
rg -n "componentLibrary\"" src tests README.md docs/superpowers/plans/2026-07-01-pixelrosetta-v6-project-integration-pack.md
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep" src/codegen src/mcp tests README.md
```

Results:

- `git diff --check`: no output
- `componentLibrary"` scan: no output
- runtime safety scan findings:
  - `src/codegen/binding/adapter-sdk-v2.js:92` contains blocked-selector denylist data `[':deep', '::v-deep']`; this is safety metadata, not emitted selector output
  - `tests/mcp-server.test.js:12` uses `spawn(` in the MCP server test harness

## Commit

Implementation commit message:

```bash
docs: document v6 integration pack
```

Implementation commit hash: `TO_BE_FILLED_AFTER_COMMIT`

## Concerns

No blocking concerns.
