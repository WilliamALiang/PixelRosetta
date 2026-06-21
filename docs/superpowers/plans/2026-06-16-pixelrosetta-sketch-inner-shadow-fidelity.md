# PixelRosetta Sketch Inner Shadow Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch `style.innerShadows` in the normalized AST and static HTML preview.

**Architecture:** The Sketch importer already normalizes outer shadows into `node.styles.shadows`. Add parallel extraction for enabled `innerShadows`, store them as `node.styles.innerShadows`, and have the HTML preview renderer merge outer and inner shadows into a single CSS `box-shadow` declaration using `inset` for inner shadows.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Inner Shadow Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch fixture with enabled inner shadow**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function innerShadowLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'inner-shadow-field',
    name: 'Inner Shadow Field',
    frame: { x: 1160, y: 288, width: 180, height: 56 },
    fixedRadius: 12,
    style: {
      fills: [{ isEnabled: true, color: { red: 1, green: 1, blue: 1, alpha: 1 } }],
      innerShadows: [
        {
          isEnabled: true,
          offsetX: 0,
          offsetY: 2,
          blurRadius: 8,
          spread: 0,
          color: { red: 0, green: 0, blue: 0, alpha: 0.25 }
        }
      ]
    },
    layers: []
  };
}
```

Extend `sketchPage()` with `includeInnerShadow = false`, push `innerShadowLayer()` when enabled, and export:

```js
export function sketchArchiveWithInnerShadow() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeInnerShadow: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves inner shadow**

Add this test to `tests/sketch.test.js`:

```js
test('preserves enabled inner shadow from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-inner-shadow-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithInnerShadow());

  const ast = await parseDesignFile(sketchPath);
  const field = ast.root.children.find((child) => child.sourceId === 'inner-shadow-field');

  assert.equal(field.type, 'shape');
  assert.deepEqual(field.styles.innerShadows, [
    { x: 0, y: 2, blur: 8, spread: 0, color: '#00000040' }
  ]);
  assert.equal(field.styles.radius, 12);
});
```

- [x] **Step 3: Assert HTML preview renders inset box-shadow**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch inner shadow as inset box-shadow', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-inner-shadow-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithInnerShadow());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="inner-shadow-field"/);
  assert.match(html, /box-shadow:inset 0px 2px 8px 0px #00000040/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves enabled inner shadow from binary .sketch archives` fails because `styles.innerShadows` is missing, and/or preview lacks an inset `box-shadow`.

### Task 2: Implement Inner Shadow Extraction and Rendering

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Extract inner shadows in `layerStyles()`**

Add this mapping next to outer `shadows` in `src/importers/sketch.js`:

```js
  const innerShadows = (layer.style?.innerShadows ?? [])
    .filter((shadow) => shadow.isEnabled !== false)
    .map((shadow) => ({
      x: shadow.offsetX ?? 0,
      y: shadow.offsetY ?? 0,
      blur: shadow.blurRadius ?? 0,
      spread: shadow.spread ?? 0,
      color: sketchColorToHex(shadow.color)
    }))
    .filter((shadow) => shadow.color);
```

Then add:

```js
  if (innerShadows.length > 0) {
    styles.innerShadows = innerShadows;
  }
```

- [x] **Step 2: Render inner shadows as inset CSS shadows**

Update `shadowStyle()` in `src/render/html-preview.js` to merge both arrays:

```js
function shadowStyle(node) {
  const shadows = (node.styles?.shadows ?? []).map(
    (shadow) => `${px(shadow.x)} ${px(shadow.y)} ${px(shadow.blur)} ${px(shadow.spread)} ${shadow.color}`
  );
  const innerShadows = (node.styles?.innerShadows ?? []).map(
    (shadow) => `inset ${px(shadow.x)} ${px(shadow.y)} ${px(shadow.blur)} ${px(shadow.spread)} ${shadow.color}`
  );
  const values = [...shadows, ...innerShadows];
  return values.length > 0 ? `box-shadow:${values.join(',')};` : '';
}
```

- [x] **Step 3: Document inner shadow support**

Update `README.md` so the Sketch scope notes that enabled inner shadows are preserved in the static preview.

- [x] **Step 4: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-inner-shadow-fidelity.md`

- [x] **Step 1: Syntax-check modified JavaScript**

Run:

```bash
node --check src/importers/sketch.js
node --check src/render/html-preview.js
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
```

Expected: all commands exit with code 0.

- [x] **Step 2: Run full test suite**

Run: `pnpm test`

Expected: all tests pass.

- [x] **Step 3: Mark every completed checkbox in this plan**

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-inner-shadow-fidelity.md`

Expected: no unchecked boxes remain.
