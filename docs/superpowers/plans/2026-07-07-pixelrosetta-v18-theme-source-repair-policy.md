# PixelRosetta v18 Theme Source Repair Policy

**Date:** 2026-07-07

**Goal:** Make guarded project-integration repair honor project theme sources before creating unified PixelRosetta theme override CSS.

## Requirement

When a project already has a detectable component-library theme source, guarded repair must adjust that source file instead of importing `src/styles/pixelrosetta-theme.css`.

The unified override path remains valid only when no project theme source is available.

## Design

- Use `project-context-report.json` `themeSources` as the source of truth for existing theme files.
- For `theme-token-adjustment` suggestions:
  - Infer the component library from CSS variable prefixes such as `--van-*`.
  - Prefer the matching `themeSources[].source` path when it is a guarded style source under `src/styles/*.css|scss|less`.
  - Fall back to `src/styles/pixelrosetta-theme.css` only when no project theme source is available.
- For `style-entry-import` suggestions that import `./styles/pixelrosetta-theme.css`:
  - Skip the import when an existing project theme source is present.
  - Emit an informational `styleEntryImportSuperseded` diagnostic so agents can explain why no import action was produced.
- For project theme source patches:
  - Read the current source file.
  - Update existing CSS custom-property declarations in place.
  - Append a guarded `:root` block only for missing variables.
  - Require explicit accepted repair IDs before apply.

## Implementation

- [x] Add a RED test proving an existing `src/styles/vant.css` source must supersede unified `pixelrosetta-theme.css`.
- [x] Add guarded theme source target selection in `src/codegen/guarded-repair/project-integration.js`.
- [x] Add source-file variable upsert logic for theme CSS patches.
- [x] Update `createGuardedRepairPlan` to write patch content for project theme sources.
- [x] Update `applyGuardedRepair` allowlist so project theme source writes must target existing `src/styles/*.css|scss|less` files.
- [x] Preserve the fallback unified theme override path when no project theme source exists.

## Verification

Commands run:

```bash
pnpm exec node --test tests/guarded-repair-project-integration.test.js
pnpm exec node --test tests/theme-guarded-suggestions.test.js
pnpm exec node --test tests/cli.test.js
pnpm exec node --test tests/mcp.test.js
node --check src/codegen/guarded-repair/project-integration.js
pnpm run smoke:agent
```

Observed:

- Guarded repair project integration tests pass.
- CLI and MCP guarded repair surfaces pass.
- Agent smoke passes.
- Agent smoke guarded repair accepted IDs no longer include the `pixelrosetta-theme.css` style-entry import when `src/styles/vant.css` is present.
- Agent smoke guarded plan writes `theme-css-write.targetPath = "src/styles/vant.css"` and records `guardedRepair.projectIntegration.styleEntryImportSuperseded`.

## Current Status

Completed. The guarded repair policy is now theme-source-first and only falls back to unified override CSS when no source theme file can be located from project context.
