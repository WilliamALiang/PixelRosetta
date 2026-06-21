# PixelRosetta Sketch Mask Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve simple Sketch clipping masks and render masked bitmap content in the static HTML preview.

**Architecture:** Sketch marks mask layers with `hasClippingMask`. This plan preserves that flag on normalized/layout nodes, detects a group whose child is a mask, and renders the masked group as an overflow-hidden wrapper using the mask geometry. The first increment supports ellipse and rounded-rect masks for direct child content while preserving existing flattened paint order for non-masked groups.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch importer, normalized AST, Agent Page Spec layout tree, static HTML preview.

---

### Task 1: Add RED Tests For Clipping Masks

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a masked bitmap fixture**

Add a `maskedBitmapGroupLayer()` helper in `tests/helpers/sketch-archive.js`:

```js
function maskedBitmapGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'masked-avatar',
    name: 'Masked Avatar',
    frame: { x: 1280, y: 320, width: 72, height: 72 },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'masked-avatar-mask',
        name: 'Masked Avatar Mask',
        frame: { x: 0, y: 0, width: 72, height: 72 },
        hasClippingMask: true,
        layers: [
          {
            _class: 'oval',
            do_objectID: 'masked-avatar-mask-path',
            name: 'Masked Avatar Mask Path',
            layers: []
          }
        ]
      },
      {
        _class: 'bitmap',
        do_objectID: 'masked-avatar-photo',
        name: 'Masked Avatar Photo',
        frame: { x: -12, y: 0, width: 96, height: 72 },
        image: { _ref: 'images/avatar-mask.png' },
        layers: []
      }
    ]
  };
}
```

- [x] **Step 2: Export a masked bitmap Sketch archive**

Add `includeMaskedBitmap = false` to `sketchPage()` options, push `maskedBitmapGroupLayer()` when enabled, and export:

```js
export function sketchArchiveWithMaskedBitmap() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeMaskedBitmap: true }))],
    ['images/avatar-mask.png', SKETCH_BITMAP_PNG]
  ], 8);
}
```

- [x] **Step 3: Add importer RED coverage**

Import `sketchArchiveWithMaskedBitmap` in `tests/sketch.test.js` and add:

```js
test('preserves Sketch clipping mask metadata from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-mask-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMaskedBitmap());

  const ast = await parseDesignFile(sketchPath);
  const group = ast.root.children.find((child) => child.sourceId === 'masked-avatar');
  const mask = group.children.find((child) => child.sourceId === 'masked-avatar-mask');
  const photo = group.children.find((child) => child.sourceId === 'masked-avatar-photo');

  assert.equal(mask.type, 'shape');
  assert.equal(mask.shape, 'ellipse');
  assert.equal(mask.mask, true);
  assert.deepEqual(mask.geometry, { x: 1280, y: 320, width: 72, height: 72 });
  assert.deepEqual(photo.geometry, { x: 1268, y: 320, width: 96, height: 72 });
  assert.equal(ast.assets.find((asset) => asset.id === 'asset-masked-avatar-photo').path, 'assets/avatar-mask.png');
});
```

- [x] **Step 4: Add preview RED coverage**

Import `sketchArchiveWithMaskedBitmap` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview clips masked Sketch bitmap groups', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-mask-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMaskedBitmap());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /class="pr-node pr-mask-group" data-source="masked-avatar"/);
  assert.match(html, /data-source="masked-avatar"[^>]*left:1280px;top:320px;width:72px;height:72px;opacity:1;overflow:hidden;border-radius:50%/);
  assert.match(html, /data-source="masked-avatar-photo"[^>]*left:-12px;top:0px;width:96px;height:72px/);
  assert.doesNotMatch(html, /data-source="masked-avatar-mask"/);
});
```

- [x] **Step 5: Run RED verification**

Run: `pnpm test`

Expected: the new importer and preview tests fail because mask metadata is not yet preserved or rendered.

### Task 2: Preserve And Render Simple Masks

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/importers/normalized.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`

- [x] **Step 1: Preserve mask metadata in the importer**

In `src/importers/sketch.js`, add `mask: layer.hasClippingMask === true` to the converted base node.

- [x] **Step 2: Preserve mask metadata through normalized and page-spec pipelines**

Copy `mask` in `src/importers/normalized.js` and `toLayoutNode()` in `src/core/pipeline.js`.

- [x] **Step 3: Detect masked groups in preview flattening**

In `src/render/html-preview.js`, add helpers:

```js
function maskChild(node) {
  return (node.children ?? []).find((child) => child.mask === true);
}

function hasMask(node) {
  return Boolean(maskChild(node));
}
```

Update `flattenNodes()` so it pushes a masked group but does not recursively flatten its children into the canvas.

- [x] **Step 4: Render a mask wrapper**

In `src/render/html-preview.js`, render masked groups as an overflow-hidden wrapper using the mask child's geometry. For an ellipse mask, apply `border-radius:50%`. For a rounded-rect mask, apply the mask radius.

- [x] **Step 5: Render direct masked children with relative geometry**

Render non-mask direct children inside the wrapper with coordinates relative to the mask geometry. The mask shape itself must not be rendered as a visible node.

- [x] **Step 6: Update type declarations**

In `src/types.d.ts`, add `mask?: boolean;` to `LayoutNode` and `NormalizedDesignNode`.

- [x] **Step 7: Document mask support**

In `README.md`, add a scope bullet that simple Sketch clipping masks are preserved for direct masked content in the static preview.

- [x] **Step 8: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including existing flattening/paint-order tests and the new mask tests.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-mask-fidelity.md`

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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-mask-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
