# PixelRosetta Sketch Multiple Borders Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve multiple enabled Sketch borders in the static HTML preview instead of rendering only the first border.

**Architecture:** The Sketch importer already normalizes all enabled borders into `styles.borders`, and token extraction already walks the full array. This task adds a binary `.sketch` fixture with two borders, verifies the AST keeps both borders, then updates preview CSS so the first border uses `border` and additional borders render as inset `box-shadow` rings while existing shadows continue to render.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch importer, static HTML preview CSS.

---

### Task 1: Add Multiple-Borders Fixture And RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a multi-border Sketch fixture**

Add `multiBorderCardLayer()` in `tests/helpers/sketch-archive.js`, add `includeMultiBorderCard` to `sketchPage()`, push the layer when enabled, and export `sketchArchiveWithMultipleBorders()`.

Expected fixture layer:

```js
function multiBorderCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'multi-border-card',
    name: 'Multi Border Card',
    frame: { x: 1040, y: 512, width: 180, height: 88 },
    fixedRadius: 18,
    style: {
      fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }],
      borders: [
        { isEnabled: true, thickness: 1, color: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 } },
        { isEnabled: true, thickness: 3, color: { red: 1, green: 1, blue: 1, alpha: 0.7 } }
      ]
    },
    layers: []
  };
}
```

- [x] **Step 2: Add importer coverage**

Import `sketchArchiveWithMultipleBorders` in `tests/sketch.test.js` and add:

```js
test('preserves multiple enabled borders from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-multiple-borders-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleBorders());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'multi-border-card');

  assert.equal(card.type, 'shape');
  assert.deepEqual(card.styles.borders, [
    { color: '#111827', width: 1 },
    { color: '#ffffffb3', width: 3 }
  ]);
  assert.equal(card.styles.radius, 18);
});
```

- [x] **Step 3: Add preview RED coverage**

Import `sketchArchiveWithMultipleBorders` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview renders multiple Sketch borders as layered rings', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-multiple-borders-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleBorders());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="multi-border-card"/);
  assert.match(html, /border:1px solid #111827/);
  assert.match(html, /box-shadow:inset 0px 0px 0px 3px #ffffffb3/);
});
```

- [x] **Step 4: Run RED verification**

Run: `pnpm test`

Expected: importer coverage may already pass because `styles.borders` stores all enabled borders; preview coverage must fail because `renderHtmlPreview()` currently renders only `styles.borders[0]`.

### Task 2: Render Additional Borders As Inset Rings

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Add extra border shadow rendering**

In `src/render/html-preview.js`, add:

```js
function borderShadowStyles(node) {
  return (node.styles?.borders ?? [])
    .slice(1)
    .map((border) => `inset 0px 0px 0px ${px(border.width)} ${border.color}`);
}
```

Then include those values at the start of `shadowStyle(node)` before existing drop shadows and inner shadows:

```js
const borderShadows = borderShadowStyles(node);
const values = [...borderShadows, ...shadows, ...innerShadows];
```

- [x] **Step 2: Document supported behavior**

In `README.md`, add a bullet near the fill/effects notes:

```markdown
  - supported shape borders preserve multiple enabled border layers in the
    static preview.
```

- [x] **Step 3: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including the new preview test.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-multiple-borders-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-multiple-borders-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
