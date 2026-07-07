# Installing PixelRosetta for OpenCode

## Prerequisites

- OpenCode.ai installed
- Node.js 22 or newer available on `PATH`

## Installation

Add PixelRosetta to the `plugin` array in your `opencode.json`:

```json
{
  "plugin": ["pixelrosetta@git+https://github.com/pixelrosetta/pixelrosetta.git"]
}
```

For local development, point OpenCode at this checkout:

```json
{
  "plugin": ["/absolute/path/to/PixelRosetta"]
}
```

Restart OpenCode after changing plugin configuration.

## Usage

Use OpenCode's native `skill` tool to list and load `pixelrosetta`. Prefer the
PixelRosetta MCP tools when your OpenCode runtime exposes them; otherwise run
the local CLI from the plugin root:

```bash
node ./src/cli.js --help
```

## Updating

If the plugin was installed through a git-backed package spec, restart OpenCode
after updating. If updates are not visible, clear OpenCode's package cache or
reinstall the plugin entry.
