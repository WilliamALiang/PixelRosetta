# PixelRosetta v22 Aurade Plugin Directory Alignment Plan

## Goal

Align PixelRosetta with the upgraded Aurade Node plugin loader that recognizes metadata manifests under `.aurade-plugin/plugin.json`, while preserving the previously verified root `plugin.json` installation path.

## Scope

- [x] Inspect current Aurade Node plugin loader behavior in `src-node/plugins/registry.ts` and `src-node/plugins/manifest-contributions.ts`.
- [x] Keep root `plugin.json` as the compatibility manifest because Aurade still searches it first.
- [x] Add `.aurade-plugin/plugin.json` so PixelRosetta has an Aurade-specific metadata directory like other host-specific plugin directories.
- [x] Mirror Aurade MCP, `bin`, and skill declarations between root and `.aurade-plugin` manifests.
- [x] Update plugin packaging tests to lock the mirror contract.
- [x] Update README packaging guidance.

## Boundary

This is packaging metadata only. It does not change PixelRosetta conversion behavior, Vue integration behavior, Python compatibility, or the MCP server implementation.

## Validation

- [x] `node --test tests/plugin-packaging.test.js`
- [x] Aurade Node `pluginMcpServers()` reads a `.aurade-plugin/plugin.json`-only installation and normalizes `cwd/_plugin_bin_paths`.
- [x] `python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .`
- [x] `pnpm test`
- [x] `pnpm run smoke:agent`
