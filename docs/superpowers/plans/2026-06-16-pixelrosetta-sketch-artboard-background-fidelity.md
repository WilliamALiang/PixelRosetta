# PixelRosetta Sketch Artboard Background Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch artboard background colors in the normalized layout tree and static HTML preview canvas.

**Architecture:** Sketch artboards can store a page-level background in `backgroundColor` gated by `hasBackgroundColor`. This task adds a binary `.sketch` fixture with an explicit artboard background, verifies the root frame receives that fill, and updates `layerStyles()` so artboard background color is exposed through the existing `styles.fills` path used by `renderHtmlPreview()`.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch importer, static HTML preview CSS.

---

### Task 1: Add Artboard Background Fixture And RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add an artboard background Sketch fixture**

Add `includeArtboardBackground` to `sketchPage()` in `tests/helpers/sketch-archive.js`. When enabled, set the artboard object with:

```js
hasBackgroundColor: true,
backgroundColor: { red: 0.973, green: 0.98, blue: 0.988, alpha: 1 }
```

Then export:

```js
export function sketchArchiveWithArtboardBackground() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeArtboardBackground: true }))]
  ], 8);
}
```

- [x] **Step 2: Add importer RED coverage**

Import `sketchArchiveWithArtboardBackground` in `tests/sketch.test.js` and add:

```js
test('preserves artboard background color from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-artboard-background-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithArtboardBackground());

  const ast = await parseDesignFile(sketchPath);

  assert.equal(ast.root.type, 'frame');
  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.equal(ast.root.styles.fills[0], '#f8fafc');
});
```

- [x] **Step 3: Add preview RED coverage**

Import `sketchArchiveWithArtboardBackground` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview renders Sketch artboard background color on the canvas', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-artboard-background-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithArtboardBackground());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /\.pr-canvas\{[^}]*background:#f8fafc/);
});
```

- [x] **Step 4: Run RED verification**

Run: `pnpm test`

Expected: the new importer and preview tests fail because `layerStyles()` does not currently read Sketch artboard `backgroundColor`.

### Task 2: Normalize Artboard Background Color

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `README.md`

- [x] **Step 1: Add artboard background style normalization**

In `src/importers/sketch.js`, add:

```js
function artboardBackgroundFill(layer) {
  if (layer._class !== 'artboard' || layer.hasBackgroundColor === false) {
    return undefined;
  }
  return sketchColorToHex(layer.backgroundColor);
}
```

Then include the returned color in `layerStyles(layer)` by appending it to the existing enabled fill list for artboards.

- [x] **Step 2: Document supported behavior**

In `README.md`, add a Sketch scope bullet:

```markdown
  - supported artboards preserve explicit Sketch background colors in the static
    preview.
```

- [x] **Step 3: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including the new artboard background tests.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-artboard-background-fidelity.md`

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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-artboard-background-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
