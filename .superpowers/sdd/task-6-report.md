# Task 6 Report

## Scope

Implemented Task 6: guarded apply support for integration plans.

Touched only the owned files:

- `src/codegen/integration/apply.js`
- `src/cli.js`
- `src/mcp/tools.js`
- `tests/integration-pack.test.js`
- `tests/vue-codegen.test.js`
- `tests/mcp.test.js`

## TDD Cycle

### Red

Added failing coverage for:

- `applyIntegrationPlan(...)` dry-run, apply, and rejection paths
- CLI `apply-plan`
- MCP `apply_integration_plan`

Verified the red state with:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Observed the expected missing-surface failures:

- `ERR_MODULE_NOT_FOUND` for `src/codegen/integration/apply.js`
- missing `apply_integration_plan` MCP tool
- missing CLI `apply-plan` command

### Green

Implemented guarded apply behavior in `src/codegen/integration/apply.js`:

- loads and validates the integration plan before any write
- rejects immediately on validation `block` diagnostics
- applies only `supported: true` `write-file` actions for known applyable action kinds
- enforces target-path containment under `projectRoot`
- keeps dry-run non-mutating while still reporting intended writes
- writes `pixelrosetta.apply-report.json` only when `outDir` is provided

Wired the same surface through:

- CLI `apply-plan`
- MCP `apply_integration_plan`

Also added a small CLI helper for repeated `--accept` flags.

## Constraint Checks

- Validator runs before any mutation: yes
- Validation `block` rejects before writing: yes
- Only supported accepted write-file actions apply: yes
- Explicit acceptance required via `acceptedActionIds`: yes
- Project-root containment enforced for writes: yes
- Dry run reports intended writes without mutating project files: yes
- Apply report emitted when `outDir` is provided: yes
- No package installs, target-project execution, or dependency installs added: yes
- Task 5 dry-run generation behavior unchanged apart from apply compatibility wiring: yes

## Verification

Ran the required focused suite:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Result:

- 53 tests passed
- 0 failed

## Commit

Commit message:

```bash
feat: add guarded integration plan apply
```

Implementation commit hash: `b9dc963`

## Concerns

- The apply path intentionally skips unsupported or review-only actions after validation and never writes them. Current focused coverage exercises the supported write path and acceptance failure path, but does not yet include a dedicated regression test for mixed supported/unsupported plans.
