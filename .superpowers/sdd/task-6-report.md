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

None.

## Review Fixes

Addressed the Task 6 review findings in the same worktree.

### Fixes applied

- Hardened target-path safety in `src/codegen/integration/apply.js`.
  - Apply now preflights every applyable target path before any mutation.
  - Existing target files or ancestor entries that are symlinks are rejected.
  - This blocks lexical-in-project paths from escaping `projectRoot` through symlink traversal.
- Hardened `contentFile` safety in `src/codegen/integration/apply.js`.
  - Apply now preflights every applyable content path before any mutation.
  - Lexical path traversal outside the plan directory is rejected.
  - Existing content files or ancestor entries that are symlinks are rejected.
- Split apply into two phases:
  - full preflight of all supported accepted actions
  - write phase only after preflight succeeds for every action
- Added regression coverage for:
  - core apply symlinked target escape rejection
  - core apply symlinked content-file escape rejection
  - core apply mixed-plan rejection before the first write when a later action is invalid
  - CLI `apply-plan` rejection for symlinked target escapes
  - MCP `apply_integration_plan` rejection for symlinked content-file escapes

### Verification

Ran the required focused suite:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Result:

- 58 tests passed
- 0 failed

### Review Fix Commit

Commit message:

```bash
fix: harden integration plan apply paths
```

Implementation fix commit hash: `c642533`

## Final Review Fixes

Addressed the final Task 6 review findings in the same worktree.

### Fixes applied

- Tightened apply root-entry safety in `src/codegen/integration/apply.js`.
  - `planFile` itself must be a real file, not a symlink.
  - `planDir` itself must be a real directory, not a symlink.
  - `projectRoot` itself must be a real directory, not a symlink.
- Kept the prior descendant-path symlink and containment checks for:
  - target paths under `projectRoot`
  - `contentFile` paths under `planDir`
- Added an apply-specific acceptance gate:
  - every supported `write-file` action now requires its id in `acceptedActionIds`
  - `autoSafe: true` no longer bypasses explicit acceptance for apply
- Added regression coverage for:
  - core apply rejection of symlinked `projectRoot`
  - core apply rejection of symlinked `planDir`
  - core apply rejection of `autoSafe` supported writes without accepted ids
  - MCP rejection of `autoSafe` supported writes without accepted ids

### Verification

Ran the required focused suite:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Result:

- 62 tests passed
- 0 failed

### Final Review Fix Commit

Commit message:

```bash
fix: require accepted apply actions
```

Implementation final-fix commit hash: `c2223e4`

## Additional Final Review Fixes

Addressed the remaining Task 6 final review finding in the same worktree.

### Fixes applied

- Replaced the root-entry guard with a stricter absolute-path ancestry walk in `src/codegen/integration/apply.js`.
  - The helper now walks the supplied absolute path segments with `lstat`.
  - It rejects symlinks anywhere in the supplied ancestry, including ancestors and leaf.
  - This now covers:
    - `projectRoot`
    - `planFile`
    - `planDir`
- Kept the existing descendant-path protections for:
  - target paths under `projectRoot`
  - `contentFile` paths under `planDir`
  - mixed-plan preflight before any write
  - explicit acceptance for every applyable write action, including `autoSafe`
- Canonicalized normal apply test fixtures onto `realpath(tmpdir())` so the default fixture base does not accidentally rely on macOS `/var -> /private/var`.
- Added regression coverage for:
  - core apply rejection of a symlinked ancestor in `projectRoot`
  - core apply rejection of a symlinked ancestor in `planFile` / `planDir`
  - CLI rejection of a symlinked ancestor in `projectRoot`

### Verification

Ran the required focused suite:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Result:

- 65 tests passed
- 0 failed

### Additional Final Review Fix Commit

Commit message:

```bash
fix: reject apply symlink ancestors
```

Implementation additional-final-fix commit hash: `f08b50e`

## Independent Final Review Fixes

Addressed the independent final review finding for apply report-path containment in the same worktree.

### Fixes applied

- Hardened report-path handling in `src/codegen/integration/apply.js`.
  - When `outDir` is provided, apply now preflights `outDir` before any project write.
  - Supplied `outDir` leaf and supplied `outDir` ancestors are rejected if any segment is a symlink.
  - If `outDir` does not exist, apply validates the existing supplied ancestors, creates the directory, then verifies the created `outDir` path again before proceeding.
- Hardened the report file leaf itself.
  - Existing `pixelrosetta.apply-report.json` symlinks inside `outDir` are rejected before any write.
  - Existing non-file report-path collisions are rejected before any write.
- Kept prior behavior intact:
  - no report file is written when `outDir` is omitted
  - projectRoot / planFile / planDir ancestry checks remain
  - descendant target/content symlink checks remain
  - mixed-plan preflight remains
  - every applyable write action still requires explicit acceptance, including `autoSafe`
- Added regression coverage for:
  - core apply rejection of a symlinked `outDir`
  - core apply rejection of a symlinked ancestor of `outDir`
  - core apply rejection of a symlinked `pixelrosetta.apply-report.json` leaf
  - core proof that unsafe `outDir` fails before any project file write
  - CLI rejection of unsafe `outDir`

### Verification

Ran the required focused suite:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Result:

- 70 tests passed
- 0 failed

### Independent Final Review Fix Commit

Commit message:

```bash
fix: contain apply report writes
```

Implementation independent-final-fix commit hash: `6ccbd70`

## Validation Contract Fix

Addressed the remaining validator-contract mismatch in the same worktree.

### Fixes applied

- Aligned `validateIntegrationPlan(..., mode: 'apply')` with the actual apply contract in `src/codegen/integration/validate.js`.
  - Every supported applyable `write-file` action now requires explicit inclusion in `acceptedActionIds`.
  - This now includes `autoSafe: true` write actions in apply mode.
  - Unaccepted autoSafe supported writes now emit:
    - `integration.actionNotAccepted`
    - severity `block`
- Kept the apply-side explicit acceptance guard in `src/codegen/integration/apply.js` as defense in depth.
- Updated validator coverage to assert the new apply-mode contract directly.
- Preserved non-apply behavior outside `mode: 'apply'`.

### Verification

Ran the required focused suite:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Result:

- 70 tests passed
- 0 failed

### Validation Contract Fix Commit

Commit message:

```bash
fix: align apply validation acceptance
```

Implementation validation-contract-fix commit hash: `aa1db25`
