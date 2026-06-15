# PixelRosetta

PixelRosetta is a design-to-agent-spec middleware engine for AI coding agents.
v1 focuses on a deterministic intermediate protocol: it preserves design facts,
records mapping decisions, and emits an Agent Page Spec that another coding
agent can implement.

## v1 Scope

- Normalized JSON fixture importer for protocol validation.
- Thin Sketch boundary support:
  - `.sketch.json` exports are accepted as normalized design input.
  - binary `.sketch` archives return explicit unsupported diagnostics.
- Agent Page Spec v1 schema and runtime validation.
- Deterministic HTML component mapping with project rules before defaults.
- CLI commands for inspect, parse, export, and validate.
- MCP tool wrappers over the same core engine.

PixelRosetta does not generate React, Vue, or HTML apps directly in v1. It emits
traceable data for coding agents.

## CLI

```bash
node src/cli.js inspect fixtures/normalized/home.json
node src/cli.js parse fixtures/normalized/home.json --out /tmp/pixelrosetta-parse
node src/cli.js export fixtures/normalized/home.json --profile default --out /tmp/pixelrosetta-export
node src/cli.js validate /tmp/pixelrosetta-export/page-spec.json
```

The package also exposes a `pixelrosetta` binary when installed.

## Programmatic API

```js
import {
  exportPageSpec,
  inspectDesignFile,
  parseDesignFile
} from 'pixelrosetta';

const summary = await inspectDesignFile('fixtures/normalized/home.json');
const ast = await parseDesignFile('fixtures/normalized/home.json');
const spec = await exportPageSpec('fixtures/normalized/home.json', {
  adapter: 'html',
  config: {
    confidenceThreshold: 0.8,
    rules: []
  }
});
```

## MCP Wrappers

```js
import { callPixelRosettaTool, pixelRosettaTools } from 'pixelrosetta/mcp';

const result = await callPixelRosettaTool('export_page_spec', {
  designFile: 'fixtures/normalized/home.json',
  outDir: '/tmp/pixelrosetta-export'
});
```

Available tools:

- `inspect_design_file`
- `parse_design_file`
- `export_page_spec`
- `validate_page_spec`

Large artifacts are written to disk and returned by path.

## Normalized Fixture Format

A normalized design fixture contains source metadata, page/canvas information,
and a rooted layer tree. Each layer preserves its source id, geometry, type,
styles, optional text, optional asset reference, and children.

See `fixtures/normalized/home.json` for the current contract fixture.

## Testing

```bash
pnpm test
```

The test suite uses Node's built-in test runner and has no runtime dependency
installation requirement.
