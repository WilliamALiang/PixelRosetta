# PixelRosetta Sketch Text Vertical Alignment Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch text layer vertical alignment in the normalized AST and static HTML preview.

**Architecture:** The Sketch importer already normalizes paragraph horizontal alignment into `text.textAlign`. Add a parallel `text.verticalAlign` field from Sketch text-layer `verticalAlignment`, and render it in the HTML preview using flex cross-axis alignment only when the field is present.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Vertical Alignment Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch text fixture with middle vertical alignment**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function verticallyCenteredTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'vertical-center-copy',
    name: 'Vertical Center Copy',
    frame: { x: 720, y: 360, width: 260, height: 72 },
    verticalAlignment: 1,
    attributedString: {
      string: 'Middle',
      attributes: [
        {
          location: 0,
          length: 6,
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
  };
}
```

Extend `sketchPage()` with `includeVerticalCenterText = false`, push `verticallyCenteredTextLayer()` when enabled, and export:

```js
export function sketchArchiveWithVerticalCenterText() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeVerticalCenterText: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves vertical alignment**

Add this import to `tests/sketch.test.js`:

```js
sketchArchiveWithVerticalCenterText,
```

Add this test to `tests/sketch.test.js`:

```js
test('preserves text vertical alignment from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-text-vertical-align-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithVerticalCenterText());

  const ast = await parseDesignFile(sketchPath);
  const copy = ast.root.children.find((child) => child.sourceId === 'vertical-center-copy');

  assert.equal(copy.type, 'text');
  assert.equal(copy.text.content, 'Middle');
  assert.equal(copy.text.verticalAlign, 'middle');
  assert.deepEqual(copy.geometry, { x: 720, y: 360, width: 260, height: 72 });
});
```

- [x] **Step 3: Assert HTML preview renders vertical alignment CSS**

Add this import to `tests/preview.test.js`:

```js
sketchArchiveWithVerticalCenterText,
```

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch text vertical alignment', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-text-vertical-align-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithVerticalCenterText());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="vertical-center-copy"/);
  assert.match(html, /display:flex/);
  assert.match(html, /align-items:center/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves text vertical alignment from binary .sketch archives` fails because `text.verticalAlign` is missing, and/or preview lacks flex alignment CSS.

### Task 2: Implement Text Vertical Alignment Extraction and Rendering

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`

- [x] **Step 1: Map Sketch vertical alignment values**

Add this helper in `src/importers/sketch.js` near `paragraphAlignment()`:

```js
function textVerticalAlignment(value) {
  if (value === 0 || value === 'top') {
    return 'top';
  }
  if (value === 1 || value === 'middle' || value === 'center') {
    return 'middle';
  }
  if (value === 2 || value === 'bottom') {
    return 'bottom';
  }
  return undefined;
}
```

Then add this block in `textStyle(layer)` after the horizontal alignment block:

```js
  const verticalAlign = textVerticalAlignment(layer.verticalAlignment);
  if (verticalAlign) {
    style.verticalAlign = verticalAlign;
  }
```

- [x] **Step 2: Render vertical alignment in static HTML preview**

Add this helper in `src/render/html-preview.js` near `blendModeStyle()`:

```js
function textVerticalAlignmentStyle(value) {
  if (value === 'middle') {
    return 'display:flex;align-items:center;';
  }
  if (value === 'bottom') {
    return 'display:flex;align-items:flex-end;';
  }
  if (value === 'top') {
    return 'display:flex;align-items:flex-start;';
  }
  return '';
}
```

Then add this block in `textStyle(node)` after the `textAlign` block:

```js
  if (text.verticalAlign) {
    styles.push(textVerticalAlignmentStyle(text.verticalAlign));
  }
```

- [x] **Step 3: Update public text style type**

Add this field to `NormalizedTextStyle` in `src/types.d.ts`:

```ts
  verticalAlign?: 'top' | 'middle' | 'bottom' | string;
```

- [x] **Step 4: Document text vertical alignment support**

Update `README.md` so the Sketch scope notes that supported text layers preserve vertical alignment in the static preview.

- [x] **Step 5: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-vertical-alignment-fidelity.md`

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

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-vertical-alignment-fidelity.md`

Expected: no unchecked boxes remain.
