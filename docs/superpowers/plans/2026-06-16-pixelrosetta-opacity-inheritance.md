# PixelRosetta Opacity Inheritance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure static HTML previews apply parent opacity to descendants when Sketch groups are flattened into absolute-positioned nodes.

**Architecture:** The Sketch importer already preserves layer opacity on each normalized node. The preview renderer will compute an effective opacity during `flattenNodes()` and render shallow cloned nodes with `opacity = ancestorOpacity * node.opacity`.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Translucent Group Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a translucent group Sketch fixture**

Add a `translucentGroupLayer()` helper in `tests/helpers/sketch-archive.js`:

```js
function translucentGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'translucent-panel',
    name: 'Translucent Panel',
    frame: { x: 960, y: 384, width: 220, height: 96 },
    style: { contextSettings: { opacity: 0.5 } },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'translucent-panel-bg',
        name: 'Translucent Panel Background',
        frame: { x: 0, y: 0, width: 220, height: 96 },
        fixedRadius: 12,
        style: {
          contextSettings: { opacity: 0.8 },
          fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }]
        },
        layers: []
      }
    ]
  };
}
```

Extend `sketchPage()` with `includeTranslucentGroup = false`, push `translucentGroupLayer()` when enabled, and export:

```js
export function sketchArchiveWithTranslucentGroup() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeTranslucentGroup: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves group and child opacity**

Add this test to `tests/sketch.test.js`:

```js
test('preserves group and child opacity from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-opacity-group-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTranslucentGroup());

  const ast = await parseDesignFile(sketchPath);
  const panel = ast.root.children.find((child) => child.sourceId === 'translucent-panel');
  const background = panel.children.find((child) => child.sourceId === 'translucent-panel-bg');

  assert.equal(panel.opacity, 0.5);
  assert.equal(background.opacity, 0.8);
  assert.deepEqual(background.geometry, { x: 960, y: 384, width: 220, height: 96 });
});
```

- [x] **Step 3: Assert HTML preview renders effective inherited opacity**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview applies inherited opacity to flattened descendants', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-opacity-group-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTranslucentGroup());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="translucent-panel-bg"/);
  assert.match(html, /data-source="translucent-panel-bg"[^>]*opacity:0\.4/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `renderHtmlPreview applies inherited opacity to flattened descendants` fails because the child renders with `opacity:0.8` instead of `opacity:0.4`.

### Task 2: Implement Effective Opacity in Preview Flattening

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Compute effective opacity while flattening**

Replace `flattenNodes()` in `src/render/html-preview.js` with:

```js
function flattenNodes(node, nodes = [], inheritedOpacity = 1) {
  if (node.visible === false) {
    return nodes;
  }

  const nodeOpacity = inheritedOpacity * (node.opacity ?? 1);
  for (const child of node.children ?? []) {
    if (child.visible === false) {
      continue;
    }
    const effectiveOpacity = nodeOpacity * (child.opacity ?? 1);
    const flattenedChild = { ...child, opacity: Number(effectiveOpacity.toFixed(4)) };
    nodes.push(flattenedChild);
    flattenNodes(child, nodes, nodeOpacity);
  }
  return nodes;
}
```

- [x] **Step 2: Document preview opacity behavior**

Update `README.md` to state that the static HTML preview applies parent opacity to descendants while flattening Sketch groups.

- [x] **Step 3: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-opacity-inheritance.md`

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

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-opacity-inheritance.md`

Expected: no unchecked boxes remain.
