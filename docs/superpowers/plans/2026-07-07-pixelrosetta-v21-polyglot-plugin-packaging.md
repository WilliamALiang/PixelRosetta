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

## Validation

- [x] `node --test tests/plugin-packaging.test.js`
- [x] `python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .`
- [x] `node --check .opencode/plugins/pixelrosetta.js`
- [x] `PYTHONPATH=/Users/xuyuanliang/Public/web/xm/product/new-ai-xm/cop-kimicc/aurade-code-cli/src python3 -c "... PluginManifest ..."`
- [x] `pnpm test`
- [x] `pnpm run smoke:agent`
