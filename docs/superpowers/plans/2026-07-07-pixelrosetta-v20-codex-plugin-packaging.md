# PixelRosetta v20 Codex Plugin Packaging Plan

## Goal

Make PixelRosetta installable and updatable as a Codex-style plugin source repository, similar to Superpowers, while preserving the existing reusable core engine, CLI, JS API, and MCP server.

## Scope

- [x] Add `.codex-plugin/plugin.json` so PixelRosetta is recognized as a plugin.
- [x] Add `.mcp.json` so the plugin exposes the existing PixelRosetta MCP server.
- [x] Add `skills/pixelrosetta/SKILL.md` to guide agents toward the high-fidelity Sketch-to-code workflow.
- [x] Add `.agents/plugins/marketplace.json` for repo-local plugin install/update testing.
- [x] Add plugin packaging tests.
- [ ] Install the plugin into a real Codex session and verify tool discovery from a fresh thread.

## Architecture Decision

PixelRosetta should be a plugin-distributed product with MCP as one runtime surface:

```text
PixelRosetta plugin
  .codex-plugin/plugin.json
  .mcp.json
  skills/pixelrosetta/SKILL.md
  src/core
  src/importers
  src/codegen
  src/mcp/server.js
  src/cli.js
```

This keeps PixelRosetta usable by plugin-aware agents while preserving cross-agent MCP compatibility.

## Validation

- [x] `node --test tests/plugin-packaging.test.js`
- [x] `python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .`
- [x] `pnpm test`
- [x] `pnpm run smoke:agent`
