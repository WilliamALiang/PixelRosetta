# PixelRosetta Sketch Blur Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve enabled Sketch Gaussian blur effects in the normalized AST and static HTML preview.

**Architecture:** The Sketch importer will read `layer.style.blur` when enabled and store a compact `{ type, radius }` object in `node.styles.blur`. The HTML preview renderer will convert Gaussian blur into CSS `filter:blur(...)` alongside existing fills, borders, shadows, radius, rotation, opacity, and paint-order handling.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Blur Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch fixture with enabled Gaussian blur**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function blurredShapeLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'blurred-glow',
    name: 'Blurred Glow',
    frame: { x: 1040, y: 208, width: 96, height: 96 },
    style: {
      blur: { isEnabled: true, type: 0, radius: 6 },
      fills: [{ isEnabled: true, color: { red: 0.494, green: 0.227, blue: 0.929, alpha: 0.7 } }]
    },
    layers: [
      {
        _class: 'oval',
        do_objectID: 'blurred-glow-path',
        name: 'Blurred Glow Path',
        layers: []
      }
    ]
  };
}
```

Extend `sketchPage()` with `includeBlurredShape = false`, push `blurredShapeLayer()` when enabled, and export:

```js
export function sketchArchiveWithBlurredShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeBlurredShape: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves Gaussian blur**

Add this test to `tests/sketch.test.js`:

```js
test('preserves enabled Gaussian blur from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-blur-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBlurredShape());

  const ast = await parseDesignFile(sketchPath);
  const glow = ast.root.children.find((child) => child.sourceId === 'blurred-glow');

  assert.equal(glow.type, 'shape');
  assert.equal(glow.shape, 'ellipse');
  assert.deepEqual(glow.styles.blur, { type: 'gaussian', radius: 6 });
  assert.equal(glow.styles.fills[0], '#7e3aedb3');
});
```

- [x] **Step 3: Assert HTML preview renders Gaussian blur as CSS filter**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch Gaussian blur as CSS filter', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-blur-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithBlurredShape());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="blurred-glow"/);
  assert.match(html, /filter:blur\(6px\)/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves enabled Gaussian blur from binary .sketch archives` fails because `styles.blur` is missing, and/or the preview filter assertion fails.

### Task 2: Implement Blur Extraction and Rendering

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Add Sketch blur extraction helper**

Add this helper above `layerStyles()` in `src/importers/sketch.js`:

```js
function blurStyle(layer) {
  const blur = layer.style?.blur;
  if (!blur || blur.isEnabled === false || typeof blur.radius !== 'number' || blur.radius <= 0) {
    return undefined;
  }
  return {
    type: blur.type === 3 ? 'background' : 'gaussian',
    radius: blur.radius
  };
}
```

Then add to `layerStyles()`:

```js
  const blur = blurStyle(layer);
  if (blur) {
    styles.blur = blur;
  }
```

- [x] **Step 2: Render Gaussian blur in HTML preview**

Add this helper in `src/render/html-preview.js`:

```js
function blurStyle(node) {
  const blur = node.styles?.blur;
  if (!blur || typeof blur.radius !== 'number' || blur.radius <= 0) {
    return '';
  }
  if (blur.type === 'background') {
    return `backdrop-filter:blur(${px(blur.radius)});-webkit-backdrop-filter:blur(${px(blur.radius)});`;
  }
  return `filter:blur(${px(blur.radius)});`;
}
```

Add `blurStyle(node)` to the `styles.push(...)` call in `visualStyle()`.

- [x] **Step 3: Document Gaussian blur support**

Update `README.md` so the Sketch scope notes that enabled Gaussian blur is preserved in the static preview.

- [x] **Step 4: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-blur-fidelity.md`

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

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-blur-fidelity.md`

Expected: no unchecked boxes remain.
