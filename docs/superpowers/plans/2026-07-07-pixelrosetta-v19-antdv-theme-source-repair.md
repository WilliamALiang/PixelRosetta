# PixelRosetta v19 Ant Design Vue Theme Source Repair

**Date:** 2026-07-07

**Goal:** Extend the v18 theme-source-first repair policy from Vant CSS variables to Ant Design Vue theme token source files.

## Requirement

When a Vue project already has an Ant Design Vue theme source such as `src/theme/antd.ts`, PixelRosetta should treat it as the preferred repair target for theme token drift. It must not force AntD token changes through generic CSS override files.

## Design

- Project scanning reads `src/theme` in addition to `src/styles`.
- Ant Design Vue theme sources are detected from static token object literals without executing project code.
- Detected AntD theme sources expose:
  - `library: "ant-design-vue"`
  - `source`, for example `src/theme/antd.ts`
  - `tokens`, for example `{ colorPrimary: "#1677ff", controlHeight: 32 }`
  - metadata for confidence, reasons, diagnostics, and source refs
- Theme compiler guarded suggestions now support both:
  - `cssVariables` for CSS-var libraries such as Vant
  - `themeTokens` for token-based libraries such as Ant Design Vue
- Guarded repair can patch existing TS/JS theme sources under `src/theme/*`.
- Apply remains guarded by explicit accepted repair IDs and existing-file checks.

## Implementation

- [x] Add RED tests for AntD theme source scanning.
- [x] Add RED tests for converting `theme.token.*` compiler entries into `themeTokens`.
- [x] Add RED tests for guarded repair targeting `src/theme/antd.ts`.
- [x] Extend `scanVueProject` to read `src/theme` and parse known AntD token keys.
- [x] Include theme `tokens` in project fingerprints and public types.
- [x] Extend guarded theme source selection to infer AntD from `themeTokens`.
- [x] Add token-source patching with in-place token updates and guarded insertion into an existing `token` block.
- [x] Keep CSS-variable fallback behavior unchanged for Vant and no-project-source cases.

## Verification

Commands run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js
pnpm exec node --test tests/theme-guarded-suggestions.test.js
pnpm exec node --test tests/guarded-repair-project-integration.test.js
node --check src/codegen/binding/project-scan.js
node --check src/codegen/guarded-repair/project-integration.js
pnpm exec node --test tests/component-binding.test.js tests/integration-pack.test.js
pnpm exec node --test tests/vue-codegen.test.js tests/cli.test.js tests/mcp.test.js
pnpm test
pnpm run smoke:agent
node scripts/smoke-corpus.mjs
```

Observed:

- Full suite: 426 tests, 426 pass, 0 fail.
- Agent smoke: `ok: true`; guarded repair dry-run status `pass`.
- Corpus smoke: `ok: true`, gate status `pass`.

## Current Status

Completed. PixelRosetta now handles both Vant CSS variable theme sources and Ant Design Vue token theme sources under the same guarded, theme-source-first repair policy.
