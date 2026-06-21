# PixelRosetta Sketch Curved Path Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve closed Sketch Bezier vector paths and render them as SVG paths in the static HTML preview.

**Architecture:** The current vector-path support only handles closed straight polygons. This plan extends the same `path` field to support cubic Bezier commands derived from Sketch `shapePath.points[*].curveFrom/curveTo`, while keeping existing polygon `clip-path` rendering unchanged. Curved paths render as absolutely positioned inline SVGs using normalized `viewBox="0 0 1 1"` coordinates.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch importer, normalized AST, Agent Page Spec layout tree, static HTML preview.

---

### Task 1: Add RED Tests For Curved Paths

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a curved shape fixture**

Add a `curvedPathShapeLayer()` helper in `tests/helpers/sketch-archive.js`:

```js
function curvedPathShapeLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'curve-leaf',
    name: 'Curve Leaf',
    frame: { x: 1280, y: 200, width: 96, height: 72 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.016, green: 0.718, blue: 0.545, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'shapePath',
        do_objectID: 'curve-leaf-path',
        name: 'Curve Leaf Path',
        isClosed: true,
        points: [
          {
            point: '{0.5, 0}',
            curveFrom: '{0.276, 0}',
            curveTo: '{0.724, 0}',
            hasCurveFrom: true,
            hasCurveTo: true
          },
          {
            point: '{1, 0.5}',
            curveFrom: '{1, 0.276}',
            curveTo: '{1, 0.724}',
            hasCurveFrom: true,
            hasCurveTo: true
          },
          {
            point: '{0.5, 1}',
            curveFrom: '{0.724, 1}',
            curveTo: '{0.276, 1}',
            hasCurveFrom: true,
            hasCurveTo: true
          },
          {
            point: '{0, 0.5}',
            curveFrom: '{0, 0.724}',
            curveTo: '{0, 0.276}',
            hasCurveFrom: true,
            hasCurveTo: true
          }
        ],
        layers: []
      }
    ]
  };
}
```

- [x] **Step 2: Export a curved-path Sketch archive**

Add `includeCurvedPathShape = false` to `sketchPage()` options, push `curvedPathShapeLayer()` when enabled, and export:

```js
export function sketchArchiveWithCurvedPathShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeCurvedPathShape: true }))]
  ], 8);
}
```

- [x] **Step 3: Add importer RED coverage**

Import `sketchArchiveWithCurvedPathShape` in `tests/sketch.test.js` and add:

```js
test('preserves curved vector path commands from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-curved-path-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithCurvedPathShape());

  const ast = await parseDesignFile(sketchPath);
  const leaf = ast.root.children.find((child) => child.sourceId === 'curve-leaf');

  assert.equal(leaf.type, 'shape');
  assert.equal(leaf.shape, 'path');
  assert.deepEqual(leaf.path, {
    type: 'path',
    closed: true,
    commands: [
      { type: 'M', x: 0.5, y: 0 },
      { type: 'C', x1: 0.724, y1: 0, x2: 1, y2: 0.276, x: 1, y: 0.5 },
      { type: 'C', x1: 1, y1: 0.724, x2: 0.724, y2: 1, x: 0.5, y: 1 },
      { type: 'C', x1: 0.276, y1: 1, x2: 0, y2: 0.724, x: 0, y: 0.5 },
      { type: 'C', x1: 0, y1: 0.276, x2: 0.276, y2: 0, x: 0.5, y: 0 },
      { type: 'Z' }
    ]
  });
});
```

- [x] **Step 4: Add preview RED coverage**

Import `sketchArchiveWithCurvedPathShape` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview renders Sketch curved vector paths as SVG paths', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-curved-path-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithCurvedPathShape());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="curve-leaf"/);
  assert.match(html, /<svg class="pr-node pr-shape"[^>]*data-source="curve-leaf"[^>]*viewBox="0 0 1 1"/);
  assert.match(html, /<path d="M 0.5 0 C 0.724 0 1 0.276 1 0.5 C 1 0.724 0.724 1 0.5 1 C 0.276 1 0 0.724 0 0.5 C 0 0.276 0.276 0 0.5 0 Z" fill="#04b78b"/);
});
```

- [x] **Step 5: Run RED verification**

Run: `pnpm test`

Expected: the new curved path importer and preview tests fail because curved path points are currently ignored.

### Task 2: Preserve And Render Curved Path Commands

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`

- [x] **Step 1: Parse Sketch path points with curve handles**

In `src/importers/sketch.js`, add a helper that converts Sketch point records into:

```js
{
  point: { x: 0.5, y: 0 },
  curveFrom: { x: 0.276, y: 0 },
  curveTo: { x: 0.724, y: 0 },
  hasCurveFrom: true,
  hasCurveTo: true
}
```

- [x] **Step 2: Build cubic path commands**

Update `shapePath(layer)` so curved closed paths return:

```js
{
  type: 'path',
  closed: true,
  commands: [
    { type: 'M', x: 0.5, y: 0 },
    { type: 'C', x1: 0.724, y1: 0, x2: 1, y2: 0.276, x: 1, y: 0.5 },
    { type: 'Z' }
  ]
}
```

Use the current point's `curveTo` as the first cubic control point and the next point's `curveFrom` as the second cubic control point. If one handle is absent on a curved segment, fall back to the corresponding anchor point.

- [x] **Step 3: Preserve polygon behavior**

Keep existing straight closed paths returning `type: 'polygon'` with `points`. Existing polygon tests must continue to pass.

- [x] **Step 4: Render path commands as SVG**

In `src/render/html-preview.js`, add `svgPathD(path)` and `renderSvgPathNode(node)` helpers. Curved paths should render as:

```html
<svg class="pr-node pr-shape" data-source="curve-leaf" viewBox="0 0 1 1" preserveAspectRatio="none" style="position:absolute;left:1280px;top:200px;width:96px;height:72px;opacity:1;">
  <path d="M 0.5 0 C 0.724 0 1 0.276 1 0.5 Z" fill="#04b78b" />
</svg>
```

- [x] **Step 5: Update type declarations**

In `src/types.d.ts`, add a `NormalizedPathCommand` union and allow `NormalizedVectorPath` to contain either `points` or `commands`.

- [x] **Step 6: Document curved path support**

In `README.md`, update the vector path scope to mention simple closed Bezier paths rendered as SVG paths in the static preview.

- [x] **Step 7: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including existing polygon tests and the new curved path tests.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-curved-path-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check src/importers/sketch.js
node --check src/render/html-preview.js
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
```

Expected: each command exits 0.

- [x] **Step 2: Run full tests**

Run: `pnpm test`

Expected: full test suite exits 0.

- [x] **Step 3: Confirm plan checkboxes are complete**

Run:

```bash
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-curved-path-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
