# PixelRosetta Sketch Vector Path Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve simple Sketch vector shape paths as normalized polygon data and render them in the static HTML preview.

**Architecture:** Sketch `shapeGroup` layers can contain child `shapePath` layers with normalized `points`. This plan extracts closed, straight-point paths into a new `path` field on normalized/layout nodes, keeps the existing `shape` string contract intact, and renders polygon paths with CSS `clip-path` in the preview. Curved paths remain out of scope for this small step and will continue to render as their bounding box.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch importer, Agent Page Spec layout tree, static HTML preview.

---

### Task 1: Add RED Tests For Simple Vector Paths

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a polygon shape fixture**

Add a `polygonShapeLayer()` helper in `tests/helpers/sketch-archive.js`:

```js
function polygonShapeLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'polygon-badge',
    name: 'Polygon Badge',
    frame: { x: 1280, y: 96, width: 96, height: 72 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'shapePath',
        do_objectID: 'polygon-badge-path',
        name: 'Polygon Badge Path',
        isClosed: true,
        points: [
          { point: '{0.5, 0}', hasCurveFrom: false, hasCurveTo: false },
          { point: '{1, 1}', hasCurveFrom: false, hasCurveTo: false },
          { point: '{0, 1}', hasCurveFrom: false, hasCurveTo: false }
        ],
        layers: []
      }
    ]
  };
}
```

- [x] **Step 2: Wire the fixture through the archive builder**

Add `includePolygonShape = false` to `sketchPage()` options, push `polygonShapeLayer()` when enabled, and export:

```js
export function sketchArchiveWithPolygonShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includePolygonShape: true }))]
  ], 8);
}
```

- [x] **Step 3: Add importer RED coverage**

Import `sketchArchiveWithPolygonShape` in `tests/sketch.test.js` and add:

```js
test('preserves simple vector path points from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-vector-path-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPolygonShape());

  const ast = await parseDesignFile(sketchPath);
  const badge = ast.root.children.find((child) => child.sourceId === 'polygon-badge');

  assert.equal(badge.type, 'shape');
  assert.equal(badge.shape, 'polygon');
  assert.deepEqual(badge.path, {
    type: 'polygon',
    closed: true,
    points: [
      { x: 0.5, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 }
    ]
  });
});
```

- [x] **Step 4: Add preview RED coverage**

Import `sketchArchiveWithPolygonShape` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview renders Sketch vector paths as clip-path polygons', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-vector-path-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPolygonShape());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="polygon-badge"/);
  assert.match(html, /clip-path:polygon\(50% 0%,100% 100%,0% 100%\)/);
});
```

- [x] **Step 5: Run RED verification**

Run: `pnpm test`

Expected: the new importer and preview tests fail because `shapePath.points` are not yet extracted or rendered.

### Task 2: Preserve Polygon Path Data

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/importers/normalized.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`

- [x] **Step 1: Extract straight closed polygon paths**

In `src/importers/sketch.js`, add helpers that find a child `shapePath`, parse each `point` with `sketchPoint()`, and return:

```js
{
  type: 'polygon',
  closed: true,
  points: [
    { x: 0.5, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 }
  ]
}
```

Only return a path when there are at least three points and no point has `hasCurveFrom` or `hasCurveTo` set to `true`.

- [x] **Step 2: Attach polygon metadata to shapeGroup nodes**

Update `shapeKind(layer)` to return `'polygon'` when a simple polygon path exists, and include `path: shapePath(layer)` on converted `shapeGroup` nodes when available.

- [x] **Step 3: Preserve path through normalized and page-spec pipelines**

Update `src/importers/normalized.js` and `toLayoutNode()` in `src/core/pipeline.js` to copy `path`.

- [x] **Step 4: Add TypeScript declarations for vector paths**

In `src/types.d.ts`, add:

```ts
export interface NormalizedVectorPath {
  type: 'polygon' | string;
  closed?: boolean;
  points: Array<{ x: number; y: number }>;
}
```

Then add `path?: NormalizedVectorPath;` to `LayoutNode` and `NormalizedDesignNode`.

- [x] **Step 5: Document polygon path support**

In `README.md`, extend the `shapeGroup` scope to mention simple closed straight vector paths rendered as polygon clips in the static preview.

- [x] **Step 6: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including the new importer and preview vector path tests.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-vector-path-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check src/importers/sketch.js
node --check src/importers/normalized.js
node --check src/core/pipeline.js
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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-vector-path-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
