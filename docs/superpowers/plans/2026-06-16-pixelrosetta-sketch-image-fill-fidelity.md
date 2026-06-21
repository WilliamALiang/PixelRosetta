# PixelRosetta Sketch Image Fill Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch shape image fills as exported image assets and render them in the static HTML preview.

**Architecture:** Bitmap layers already flow through `node.asset`, asset collection, file writing, and `<img>` preview rendering. Image fills need a parallel path for `shapeGroup` style fills: normalize image fills to CSS `url(assets/...)`, attach non-enumerable fill asset metadata to the converted node, collect those assets for Page Spec output, and let the existing preview background renderer use the normalized fill string.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch importer, static HTML preview CSS.

---

### Task 1: Add Image-Fill Fixture And RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add an image-fill Sketch fixture**

Add `imageFillCardLayer()` in `tests/helpers/sketch-archive.js`, add `includeImageFillCard` to `sketchPage()`, push the layer when enabled, and export `sketchArchiveWithImageFill()`.

Expected fixture layer:

```js
function imageFillCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'image-fill-card',
    name: 'Image Fill Card',
    frame: { x: 1040, y: 640, width: 200, height: 112 },
    fixedRadius: 20,
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 4,
          image: { _ref: 'images/card-texture.png' }
        }
      ]
    },
    layers: []
  };
}
```

The archive must include `['images/card-texture.png', SKETCH_BITMAP_PNG]`.

- [x] **Step 2: Add importer RED coverage**

Import `sketchArchiveWithImageFill` in `tests/sketch.test.js` and add:

```js
test('preserves shape image fills from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-image-fill-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithImageFill());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'image-fill-card');

  assert.equal(card.type, 'shape');
  assert.equal(card.styles.fills[0], 'url(assets/card-texture.png)');
  assert.equal(card.styles.radius, 20);
  assert.equal(ast.assets[0].id, 'asset-image-fill-card-fill-0');
  assert.equal(ast.assets[0].path, 'assets/card-texture.png');
  assert.equal(ast.assets[0].sourceLayerIds[0], 'image-fill-card');
});
```

- [x] **Step 3: Add preview and asset-copy RED coverage**

Import `SKETCH_BITMAP_PNG` and `sketchArchiveWithImageFill` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview renders Sketch image fills as background images', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-image-fill-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithImageFill());
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-image-fill-'));

  const spec = await exportPageSpec(sketchPath, { adapter: 'html', assetOutDir: outDir });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="image-fill-card"/);
  assert.match(html, /background:url\(assets\/card-texture\.png\)/);
  assert.deepEqual(await readFile(join(outDir, 'assets/card-texture.png')), SKETCH_BITMAP_PNG);
});
```

- [x] **Step 4: Run RED verification**

Run: `pnpm test`

Expected: the new image-fill tests fail because image fills are not currently normalized to CSS fills or collected as exported assets.

### Task 2: Normalize Image Fills And Export Assets

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `README.md`

- [x] **Step 1: Add image fill asset helpers**

In `src/importers/sketch.js`, add a helper that builds image-fill assets from `fill.image._ref`:

```js
function imageFillAsset(layer, fill, index) {
  const sourceEntry = fill.image?._ref;
  if (!sourceEntry) {
    return undefined;
  }
  const fileName = assetFileName(sourceEntry, `${layer.do_objectID}-fill-${index}.png`);
  const asset = {
    id: `asset-${layer.do_objectID}-fill-${index}`,
    type: 'image',
    path: `assets/${fileName}`,
    hash: sourceEntry,
    sourceLayerIds: [layer.do_objectID]
  };
  Object.defineProperty(asset, 'sourceEntry', {
    value: sourceEntry,
    enumerable: false
  });
  return asset;
}
```

- [x] **Step 2: Attach image fill metadata while normalizing styles**

Update `layerStyles(layer)` so each enabled fill can produce both a CSS fill string and an image fill asset. Store any fill assets as a non-enumerable `fillAssets` property on the returned `styles` object, and keep JSON output limited to the normal `styles.fills` array.

Expected CSS fill string:

```js
url(assets/card-texture.png)
```

- [x] **Step 3: Collect fill assets**

Update `collectAssets(node, entries, assets = [])` to push assets from `node.styles.fillAssets` before walking children, using `attachAssetBytes()` so `exportPageSpec(..., { assetOutDir })` writes the underlying image.

- [x] **Step 4: Document supported behavior**

In `README.md`, add:

```markdown
  - supported shape image fills are exported as assets and rendered in the
    static preview.
```

- [x] **Step 5: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including image-fill AST, preview, and asset-copy coverage.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-image-fill-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check src/importers/sketch.js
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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-image-fill-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
