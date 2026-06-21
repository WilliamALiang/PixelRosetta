# PixelRosetta Visibility Inheritance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure hidden Sketch groups suppress their entire subtree in the generated HTML preview.

**Architecture:** The Sketch importer already preserves each layer's `isVisible` value as `visible`. The preview renderer should honor parent visibility while flattening the layout tree, so descendants of hidden nodes never reach `renderNode()`.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Hidden Group Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a hidden group Sketch fixture**

Add a `hiddenGroupLayer()` helper in `tests/helpers/sketch-archive.js`:

```js
function hiddenGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'hidden-panel',
    name: 'Hidden Panel',
    isVisible: false,
    frame: { x: 900, y: 240, width: 220, height: 96 },
    layers: [
      {
        _class: 'text',
        do_objectID: 'hidden-panel-title',
        name: 'Hidden Panel Title',
        frame: { x: 16, y: 16, width: 160, height: 24 },
        attributedString: {
          string: 'Hidden Copy',
          attributes: [
            {
              location: 0,
              length: 11,
              attributes: {
                MSAttributedStringFontAttribute: {
                  attributes: { name: 'Inter-Medium', size: 18 }
                },
                paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
                MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
              }
            }
          ]
        },
        layers: []
      }
    ]
  };
}
```

Extend `sketchPage()` with `includeHiddenGroup = false`, push `hiddenGroupLayer()` when enabled, and export:

```js
export function sketchArchiveWithHiddenGroup() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeHiddenGroup: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves raw child visibility facts**

Add this test to `tests/sketch.test.js`:

```js
test('preserves hidden group visibility from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-hidden-group-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithHiddenGroup());

  const ast = await parseDesignFile(sketchPath);
  const panel = ast.root.children.find((child) => child.sourceId === 'hidden-panel');
  const title = panel.children.find((child) => child.sourceId === 'hidden-panel-title');

  assert.equal(panel.visible, false);
  assert.equal(title.visible, true);
  assert.equal(title.text.content, 'Hidden Copy');
  assert.deepEqual(title.geometry, { x: 916, y: 256, width: 160, height: 24 });
});
```

- [x] **Step 3: Assert HTML preview suppresses hidden subtrees**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview suppresses descendants of hidden Sketch groups', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-hidden-group-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithHiddenGroup());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.doesNotMatch(html, /data-source="hidden-panel"/);
  assert.doesNotMatch(html, /data-source="hidden-panel-title"/);
  assert.doesNotMatch(html, /Hidden Copy/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `renderHtmlPreview suppresses descendants of hidden Sketch groups` fails because `Hidden Copy` is still rendered.

### Task 2: Implement Visibility Inheritance

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Skip hidden subtrees while flattening**

Replace `flattenNodes()` in `src/render/html-preview.js` with:

```js
function flattenNodes(node, nodes = []) {
  if (node.visible === false) {
    return nodes;
  }

  for (const child of node.children ?? []) {
    if (child.visible === false) {
      continue;
    }
    nodes.push(child);
    flattenNodes(child, nodes);
  }
  return nodes;
}
```

- [x] **Step 2: Document preview visibility behavior**

Update `README.md` to state that static HTML preview respects Sketch hidden layer/group visibility, including descendants of hidden groups.

- [x] **Step 3: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-visibility-inheritance.md`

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

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-visibility-inheritance.md`

Expected: no unchecked boxes remain.
