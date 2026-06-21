# PixelRosetta

PixelRosetta is a design-to-agent-spec middleware engine for AI coding agents.
v1 focuses on a deterministic intermediate protocol: it preserves design facts,
records mapping decisions, and emits an Agent Page Spec that another coding
agent can implement.

## v1 Scope

- Normalized JSON fixture importer for protocol validation.
- Sketch import support:
  - `.sketch.json` exports are accepted as normalized design input.
  - binary `.sketch` archives are read as zip files when they contain
    `document.json` and `pages/*.json`.
  - supported binary `.sketch` layer subset: `artboard`, `group`, `text`,
    `shapeGroup`, `bitmap`, and `symbolInstance`.
  - supported `shapeGroup` rendering includes rounded rectangles and
    oval/ellipse shape groups; rounded rectangle radius is preserved from either
    `shapeGroup.fixedRadius` or an inner `rectangle.fixedRadius`.
  - supported `shapeGroup` vector paths preserve simple closed straight paths as
    polygon clips and simple closed Bezier paths as SVG paths in the static
    preview.
  - supported clipping masks preserve simple ellipse and rounded-rectangle masks
    for direct child content in the static preview.
  - supported artboards preserve explicit Sketch background colors in the static
    preview.
  - supported layers preserve numeric Sketch rotation in the static preview.
  - supported text layers preserve paragraph alignment in the static preview.
  - supported text layers preserve vertical alignment in the static preview.
  - supported text layers preserve kerning/letter spacing in the static preview.
  - supported text layers preserve italic font style in the static preview.
  - supported text layers preserve underline and strikethrough in the static
    preview.
  - supported text layers preserve multiple attributed text ranges in the static
    preview.
  - supported shape fills preserve simple linear and radial gradients in the
    static preview.
  - supported shape fills preserve multiple enabled fill layers in the static
    preview.
  - supported shape image fills are exported as assets and rendered in the
    static preview.
  - supported shape borders preserve multiple enabled border layers in the
    static preview.
  - supported shape borders preserve dashed border style in the static preview.
  - enabled Gaussian blur effects are preserved in the static preview.
  - supported CSS-compatible blend modes are preserved in the static preview.
  - enabled inner shadows are preserved in the static preview.
  - hidden layers and descendants of hidden groups are suppressed in the static
    preview.
  - parent group opacity is applied to descendants in the static preview.
  - simple local symbol instances are expanded from symbol masters, including
    proportional instance scaling and text string overrides.
  - Sketch tree paint order is preserved when groups are flattened for preview.
- Agent Page Spec v1 schema and runtime validation.
- Design token extraction for colors, typography, spacing, radii, shadows,
  borders, and opacity with source layer traceability.
- Non-color fills such as gradients and image URLs remain layout styles and are
  not emitted as color tokens.
- Deterministic HTML component mapping with project rules before defaults.
- Static HTML preview artifact generation from Agent Page Spec layout facts.
- CLI commands for inspect, parse, export, and validate.
- MCP tool wrappers over the same core engine.

PixelRosetta does not generate React, Vue, or HTML apps directly in v1. It emits
traceable data for coding agents. Screenshot diffing and pixel-repair loops are
still outside the current implementation.

## CLI

```bash
node src/cli.js inspect fixtures/normalized/home.json
node src/cli.js parse fixtures/normalized/home.json --out /tmp/pixelrosetta-parse
node src/cli.js export fixtures/normalized/home.json --profile default --out /tmp/pixelrosetta-export
node src/cli.js export path/to/file.sketch --profile default --out /tmp/pixelrosetta-sketch-export
node src/cli.js preview path/to/file.sketch --profile default --out /tmp/pixelrosetta-preview
node src/cli.js validate /tmp/pixelrosetta-export/page-spec.json
```

The package also exposes a `pixelrosetta` binary when installed.
`export` and `preview` write `page-spec.json`, `diagnostics.json`, and any
extractable Sketch bitmap files under `<out>/assets/`.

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
  assetOutDir: '/tmp/pixelrosetta-export',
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
- `render_ui_preview`
- `validate_page_spec`

Large artifacts are written to disk and returned by path.

`render_ui_preview` writes `page-spec.json`, `diagnostics.json`, and a static
absolute-positioned `preview.html`. When the input is a supported binary
`.sketch` archive, extractable bitmap images are written to `assets/` and
referenced from the preview. Hidden layer and group visibility is honored when
flattening the preview tree, parent opacity is applied to descendants, and
Sketch tree paint order is preserved during that flattening pass. This preview
is useful for inspection and future screenshot comparison, but it is not yet a
screenshot-diff validated production UI.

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
