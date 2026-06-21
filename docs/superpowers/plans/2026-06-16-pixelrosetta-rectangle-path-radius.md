# PixelRosetta Rectangle Path Radius Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve rounded rectangle radius when Sketch stores `fixedRadius` on an inner `rectangle` path instead of the outer `shapeGroup`.

**Architecture:** The Sketch importer already converts `shapeGroup` nodes into normalized shape nodes. Radius extraction will be centralized in a helper that checks `layer.fixedRadius` first and then the first child path with numeric `fixedRadius`, allowing both AST and HTML preview output to share the same style fact.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Rectangle Path Radius Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch fixture with `rectangle.fixedRadius`**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function rectanglePathRadiusLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'path-radius-card',
    name: 'Path Radius Card',
    frame: { x: 1040, y: 96, width: 180, height: 72 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.016, green: 0.718, blue: 0.545, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'rectangle',
        do_objectID: 'path-radius-card-path',
        name: 'Path Radius Card Path',
        fixedRadius: 14,
        layers: []
      }
    ]
  };
}
```

Extend `sketchPage()` with `includeRectanglePathRadius = false`, push `rectanglePathRadiusLayer()` when enabled, and export:

```js
export function sketchArchiveWithRectanglePathRadius() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeRectanglePathRadius: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves child-path radius on the shape group**

Add this test to `tests/sketch.test.js`:

```js
test('preserves rectangle path fixedRadius from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-path-radius-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRectanglePathRadius());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'path-radius-card');

  assert.equal(card.type, 'shape');
  assert.equal(card.shape, 'rounded-rect');
  assert.equal(card.styles.radius, 14);
  assert.deepEqual(card.geometry, { x: 1040, y: 96, width: 180, height: 72 });
});
```

- [x] **Step 3: Assert HTML preview renders child-path radius**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch rectangle path radius', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-path-radius-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRectanglePathRadius());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="path-radius-card"/);
  assert.match(html, /border-radius:14px/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves rectangle path fixedRadius from binary .sketch archives` fails because `styles.radius` is missing and/or `shape` remains `shape`.

### Task 2: Implement Child Path Radius Extraction

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `README.md`

- [x] **Step 1: Add a reusable radius helper**

Add this helper above `layerStyles()` in `src/importers/sketch.js`:

```js
function shapeRadius(layer) {
  if (typeof layer.fixedRadius === 'number') {
    return layer.fixedRadius;
  }
  return (layer.layers ?? []).find((child) => typeof child.fixedRadius === 'number')?.fixedRadius;
}
```

- [x] **Step 2: Use child path radius in `layerStyles()` and `shapeKind()`**

Update `layerStyles()` to use the helper:

```js
  const radius = shapeRadius(layer);
  if (typeof radius === 'number') {
    styles.radius = radius;
  }
```

Update `shapeKind()` to treat child radius as rounded rectangle:

```js
  if (typeof shapeRadius(layer) === 'number') {
    return 'rounded-rect';
  }
```

- [x] **Step 3: Document child path radius support**

Update `README.md` so the Sketch scope notes that rounded rectangles preserve radius from either `shapeGroup.fixedRadius` or an inner `rectangle.fixedRadius`.

- [x] **Step 4: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-rectangle-path-radius.md`

- [x] **Step 1: Syntax-check modified JavaScript**

Run:

```bash
node --check src/importers/sketch.js
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
```

Expected: all commands exit with code 0.

- [x] **Step 2: Run full test suite**

Run: `pnpm test`

Expected: all tests pass.

- [x] **Step 3: Mark every completed checkbox in this plan**

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-rectangle-path-radius.md`

Expected: no unchecked boxes remain.
