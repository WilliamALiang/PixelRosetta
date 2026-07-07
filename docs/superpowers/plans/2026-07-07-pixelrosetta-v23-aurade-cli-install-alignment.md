# PixelRosetta v23 Aurade CLI Install Alignment Plan

## Goal

Align PixelRosetta documentation and packaging checks with the upgraded Aurade Node CLI plugin lifecycle commands.

## Findings

Aurade Node now exposes plugin lifecycle commands through `src-node/cli/control.ts`:

- `aurade plugins install <plugin-id|local-path|url> [--git-ref <ref>] [--yes]`
- `aurade plugins list`
- `aurade plugins delete <name>`
- `aurade plugins enable <name>`
- `aurade plugins disable <name>`

The plugin manifest format remains compatible with PixelRosetta:

- root `plugin.json` is still searched first;
- `.aurade-plugin/plugin.json` remains a supported metadata-directory manifest;
- `mcp_servers`, `mcpServers`, and `mcp` aliases are still accepted;
- plugin `bin` entries still feed `_plugin_bin_paths` for MCP stdio startup.

## Scope

- [x] Re-read current Aurade Node plugin registry, contribution aggregation, and CLI install code.
- [x] Keep PixelRosetta root `plugin.json` and `.aurade-plugin/plugin.json` unchanged because no manifest schema change is required.
- [x] Update README with the current `aurade plugins install ... --yes` path.
- [x] Document source-checkout testing via `pnpm exec tsx src-node/cli/main.ts plugins install ... --yes`.
- [x] Keep manual `~/.aurade/plugins/pixelrosetta` copying as an older-build fallback only.
- [x] Add packaging test coverage for the current Aurade CLI install guidance.

## Boundary

This is a documentation and packaging-contract update only. It does not alter PixelRosetta's conversion engine, MCP server, Vue generation, or Python compatibility.

## Validation

- [x] `node --test tests/plugin-packaging.test.js`
- [x] Aurade Node `pluginMcpServers()` still reads PixelRosetta and normalizes `cwd/_plugin_bin_paths`.
- [x] Aurade Node CLI install command accepts PixelRosetta local path with `--yes`.
- [x] `pnpm test`
- [x] `pnpm run smoke:agent`
