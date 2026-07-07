# PixelRosetta v21 Polyglot Plugin Packaging Plan

## Goal

Add plugin packaging metadata for additional agent hosts so PixelRosetta can be installed or discovered as a plugin beyond Codex, while keeping the MCP server as the shared tool runtime.

## Scope

- [x] Add root `plugin.json` for Aurade local plugin installation.
- [x] Add `bin/pixelrosetta-mcp` so Aurade can start the MCP server without relying on process cwd.
- [x] Add `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`.
- [x] Add `.kimi-plugin/plugin.json`.
- [x] Add `.cursor-plugin/plugin.json`.
- [x] Add `.opencode/plugins/pixelrosetta.js` and `.opencode/INSTALL.md`.
- [x] Add `gemini-extension.json` and `GEMINI.md`.
- [x] Add packaging tests for all new host manifests.
- [x] Run host-neutral validation.

## Boundary

These files are packaging/adoption metadata. They do not fork PixelRosetta's conversion logic. Hosts that support MCP should call the existing PixelRosetta MCP server. Hosts that do not expose MCP directly should use the plugin skill and local CLI.

## Aurade Node Alignment

Aurade's Node plugin runtime aggregates enabled plugin manifests through `src-node/plugins/manifest-contributions.ts`. PixelRosetta's root `plugin.json` is aligned with that runtime:

- `mcp_servers.pixelrosetta.cwd` is explicit and plugin-relative.
- `bin.pixelrosetta-mcp` points at the repository wrapper.
- Aurade normalizes `cwd` to the installed plugin root and injects the plugin `bin` directory through `_plugin_bin_paths` before starting the stdio MCP process.

## Validation

- [x] `node --test tests/plugin-packaging.test.js`
- [x] Codex plugin validator: `python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .`
- [x] `node --check .opencode/plugins/pixelrosetta.js`
- [x] Aurade Node `pluginMcpServers()` reads PixelRosetta root `plugin.json` and normalizes `cwd/_plugin_bin_paths`.
- [x] `pnpm test`
- [x] `pnpm run smoke:agent`
