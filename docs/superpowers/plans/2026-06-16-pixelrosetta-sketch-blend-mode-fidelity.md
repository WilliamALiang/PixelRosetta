# PixelRosetta Sketch Blend Mode Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch layer blend mode facts in the normalized AST and static HTML preview for supported CSS-compatible modes.

**Architecture:** The Sketch importer already reads `style.contextSettings.opacity`; the same context settings object also carries `blendMode`. Add a small mapping helper for Sketch numeric blend modes and store supported values in `node.styles.blendMode`. The HTML preview renderer will output CSS `mix-blend-mode` when present.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Blend Mode Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch fixture with multiply blend mode**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function multiplyBlendLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'multiply-chip',
    name: 'Multiply Chip',
    frame: { x: 1160, y: 208, width: 96, height: 48 },
    fixedRadius: 24,
    style: {
      contextSettings: { blendMode: 2 },
      fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
    },
    layers: []
  };
}
```

Extend `sketchPage()` with `includeMultiplyBlend = false`, push `multiplyBlendLayer()` when enabled, and export:

```js
export function sketchArchiveWithMultiplyBlend() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeMultiplyBlend: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves multiply blend mode**

Add this test to `tests/sketch.test.js`:

```js
test('preserves multiply blend mode from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-blend-mode-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultiplyBlend());

  const ast = await parseDesignFile(sketchPath);
  const chip = ast.root.children.find((child) => child.sourceId === 'multiply-chip');

  assert.equal(chip.type, 'shape');
  assert.equal(chip.styles.blendMode, 'multiply');
  assert.equal(chip.styles.radius, 24);
});
```

- [x] **Step 3: Assert HTML preview renders CSS mix-blend-mode**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch multiply blend mode', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-blend-mode-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultiplyBlend());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="multiply-chip"/);
  assert.match(html, /mix-blend-mode:multiply/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves multiply blend mode from binary .sketch archives` fails because `styles.blendMode` is missing, and/or preview lacks `mix-blend-mode:multiply`.

### Task 2: Implement Blend Mode Extraction and Rendering

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Add Sketch blend mode mapping helper**

Add this helper above `layerStyles()` in `src/importers/sketch.js`:

```js
function blendModeStyle(layer) {
  const blendMode = layer.style?.contextSettings?.blendMode;
  const modes = {
    1: 'darken',
    2: 'multiply',
    4: 'lighten',
    5: 'screen',
    7: 'overlay',
    8: 'soft-light',
    9: 'hard-light',
    10: 'difference',
    11: 'exclusion',
    12: 'hue',
    13: 'saturation',
    14: 'color',
    15: 'luminosity'
  };
  return modes[blendMode];
}
```

Then add to `layerStyles()`:

```js
  const blendMode = blendModeStyle(layer);
  if (blendMode) {
    styles.blendMode = blendMode;
  }
```

- [x] **Step 2: Render blend mode in HTML preview**

Add this helper in `src/render/html-preview.js`:

```js
function blendModeStyle(node) {
  return node.styles?.blendMode ? `mix-blend-mode:${node.styles.blendMode};` : '';
}
```

Add `blendModeStyle(node)` to the `styles.push(...)` call in `visualStyle()`.

- [x] **Step 3: Document blend mode support**

Update `README.md` so the Sketch scope notes that supported CSS-compatible blend modes are preserved in the static preview.

- [x] **Step 4: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-blend-mode-fidelity.md`

- [x] **Step 1: Syntax-check modified JavaScript**

Run:

```bash
node --check src/importers/sketch.js
node --check src/render/html-preview.js
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
```

Expected: all commands exit with code 0.

- [x] **Step 2: Run full test suite**

Run: `pnpm test`

Expected: all tests pass.

- [x] **Step 3: Mark every completed checkbox in this plan**

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-blend-mode-fidelity.md`

Expected: no unchecked boxes remain.
