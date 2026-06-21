# PixelRosetta Sketch Multiple Fills Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve multiple enabled Sketch fill layers in the static HTML preview instead of rendering only the first fill.

**Architecture:** The Sketch importer already normalizes enabled fills into `styles.fills`. This task adds a focused `.sketch` fixture with two fills, asserts the AST keeps both fills, then updates HTML preview rendering so shape/group backgrounds use all fills as a comma-separated CSS background stack while text color and root background continue using the first fill.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta normalized Design AST, static HTML preview CSS.

---

### Task 1: Add Multiple-Fills Fixture And RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a multi-fill Sketch fixture**

Add `multiFillCardLayer()` in `tests/helpers/sketch-archive.js`, add `includeMultiFillCard` to `sketchPage()`, push the layer when enabled, and export `sketchArchiveWithMultipleFills()`.

Expected fixture layer:

```js
function multiFillCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'multi-fill-card',
    name: 'Multi Fill Card',
    frame: { x: 1040, y: 360, width: 180, height: 96 },
    fixedRadius: 16,
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 1,
          gradient: {
            gradientType: 0,
            from: '{0.5, 0}',
            to: '{0.5, 1}',
            stops: [
              { position: 0, color: { red: 1, green: 1, blue: 1, alpha: 0.45 } },
              { position: 1, color: { red: 1, green: 1, blue: 1, alpha: 0 } }
            ]
          }
        },
        {
          isEnabled: true,
          color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 }
        }
      ]
    },
    layers: []
  };
}
```

- [x] **Step 2: Add importer coverage**

Import `sketchArchiveWithMultipleFills` in `tests/sketch.test.js` and add:

```js
test('preserves multiple enabled fills from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-multiple-fills-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleFills());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'multi-fill-card');

  assert.equal(card.type, 'shape');
  assert.deepEqual(card.styles.fills, [
    'linear-gradient(180deg,#ffffff73 0%,#ffffff00 100%)',
    '#2563eb'
  ]);
  assert.equal(card.styles.radius, 16);
});
```

- [x] **Step 3: Add preview RED coverage**

Import `sketchArchiveWithMultipleFills` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview renders multiple Sketch fills as layered backgrounds', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-multiple-fills-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleFills());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="multi-fill-card"/);
  assert.match(html, /background:linear-gradient\(180deg,#ffffff73 0%,#ffffff00 100%\),#2563eb/);
});
```

- [x] **Step 4: Run RED verification**

Run: `pnpm test`

Expected: importer coverage may already pass because AST supports multiple fills; preview coverage must fail because `renderHtmlPreview()` currently emits only the first fill in `background:`.

### Task 2: Render Layered Background Fills

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Implement background stack rendering**

In `src/render/html-preview.js`, add:

```js
function backgroundStyle(node) {
  const fills = node.styles?.fills ?? [];
  return fills.length > 0 ? `background:${fills.join(',')};` : '';
}
```

Then update `visualStyle(node)` to push `backgroundStyle(node)` instead of using only `firstFill(node)`.

- [x] **Step 2: Document supported behavior**

In `README.md`, add a bullet near the shape fill notes:

```markdown
  - supported shape fills preserve multiple enabled fill layers in the static
    preview.
```

- [x] **Step 3: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including the new preview test.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-multiple-fills-fidelity.md`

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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-multiple-fills-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
