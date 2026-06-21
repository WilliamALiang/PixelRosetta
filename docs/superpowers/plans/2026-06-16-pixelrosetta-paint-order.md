# PixelRosetta Paint Order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch tree paint order in static HTML previews after layout nodes are flattened.

**Architecture:** Each node's existing `zIndex` is local to its siblings, so sorting every flattened node by `zIndex` mixes unrelated subtrees. The renderer will assign an internal monotonically increasing `paintOrder` during depth-first flattening and sort by that value before rendering.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Overlay Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a top overlay Sketch fixture**

Add a `paintOrderOverlayLayer()` helper in `tests/helpers/sketch-archive.js`:

```js
function paintOrderOverlayLayer() {
  return {
    _class: 'group',
    do_objectID: 'paint-order-overlay',
    name: 'Paint Order Overlay',
    frame: { x: 96, y: 196, width: 168, height: 48 },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'paint-order-overlay-bg',
        name: 'Paint Order Overlay Background',
        frame: { x: 0, y: 0, width: 168, height: 48 },
        fixedRadius: 8,
        style: {
          fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
        },
        layers: []
      }
    ]
  };
}
```

Extend `sketchPage()` with `includePaintOrderOverlay = false`, push `paintOrderOverlayLayer()` when enabled, and export:

```js
export function sketchArchiveWithPaintOrderOverlay() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includePaintOrderOverlay: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves sibling order**

Add this test to `tests/sketch.test.js`:

```js
test('preserves Sketch sibling order for later overlay groups', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-paint-order-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPaintOrderOverlay());

  const ast = await parseDesignFile(sketchPath);
  const primaryIndex = ast.root.children.findIndex((child) => child.sourceId === 'primary-button');
  const overlayIndex = ast.root.children.findIndex((child) => child.sourceId === 'paint-order-overlay');
  const overlay = ast.root.children[overlayIndex];

  assert.equal(primaryIndex > -1, true);
  assert.equal(overlayIndex > primaryIndex, true);
  assert.equal(overlay.children[0].sourceId, 'paint-order-overlay-bg');
});
```

- [x] **Step 3: Assert HTML preview preserves tree paint order**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview preserves tree paint order across flattened subtrees', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-paint-order-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithPaintOrderOverlay());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);
  const buttonLabelIndex = html.indexOf('data-source="button-label"');
  const overlayBgIndex = html.indexOf('data-source="paint-order-overlay-bg"');

  assert.equal(buttonLabelIndex > -1, true);
  assert.equal(overlayBgIndex > -1, true);
  assert.equal(overlayBgIndex > buttonLabelIndex, true);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `renderHtmlPreview preserves tree paint order across flattened subtrees` fails because global `zIndex` sorting places `paint-order-overlay-bg` before `button-label`.

### Task 2: Implement Global Paint Order

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Assign paint order during flattening**

Update `flattenNodes()` in `src/render/html-preview.js` so it receives a state object:

```js
function flattenNodes(node, nodes = [], inheritedOpacity = 1, state = { order: 0 }) {
  if (node.visible === false) {
    return nodes;
  }

  const nodeOpacity = inheritedOpacity * (node.opacity ?? 1);
  for (const child of node.children ?? []) {
    if (child.visible === false) {
      continue;
    }
    const effectiveOpacity = nodeOpacity * (child.opacity ?? 1);
    const flattenedChild = {
      ...child,
      opacity: Number(effectiveOpacity.toFixed(4)),
      paintOrder: state.order
    };
    state.order += 1;
    nodes.push(flattenedChild);
    flattenNodes(child, nodes, nodeOpacity, state);
  }
  return nodes;
}
```

Then update `renderHtmlPreview()` sorting:

```js
const nodes = flattenNodes(root).sort((left, right) => (left.paintOrder ?? 0) - (right.paintOrder ?? 0));
```

- [x] **Step 2: Document preview paint order behavior**

Update `README.md` to state that the static HTML preview preserves Sketch tree paint order when flattening groups.

- [x] **Step 3: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-paint-order.md`

- [x] **Step 1: Syntax-check modified JavaScript**

Run:

```bash
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
node --check src/render/html-preview.js
```

Expected: all commands exit with code 0.

- [x] **Step 2: Run full test suite**

Run: `pnpm test`

Expected: all tests pass.

- [x] **Step 3: Mark every completed checkbox in this plan**

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-paint-order.md`

Expected: no unchecked boxes remain.
