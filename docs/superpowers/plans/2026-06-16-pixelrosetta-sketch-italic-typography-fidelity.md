# PixelRosetta Sketch Italic Typography Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch italic font style in the normalized AST and static HTML preview.

**Architecture:** The Sketch importer already derives `fontFamily`, `fontSize`, and `fontWeight` from `MSAttributedStringFontAttribute.attributes.name`. Add a small font-name helper that detects `Italic`, store it as `text.fontStyle`, and have the HTML preview emit `font-style:italic`.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Italic Text Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch text fixture with an italic font name**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function italicTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'italic-note',
    name: 'Italic Note',
    frame: { x: 720, y: 256, width: 280, height: 32 },
    attributedString: {
      string: 'Fine print',
      attributes: [
        {
          location: 0,
          length: 10,
          attributes: {
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Italic', size: 16 }
            },
            paragraphStyle: { minimumLineHeight: 22, maximumLineHeight: 22 },
            MSAttributedStringColorAttribute: { red: 0.279, green: 0.329, blue: 0.412, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}
```

Extend `sketchPage()` with `includeItalicText = false`, push `italicTextLayer()` when enabled, and export:

```js
export function sketchArchiveWithItalicText() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeItalicText: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves italic font style**

Add this import to `tests/sketch.test.js`:

```js
sketchArchiveWithItalicText,
```

Add this test to `tests/sketch.test.js`:

```js
test('preserves italic font style from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-italic-text-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithItalicText());

  const ast = await parseDesignFile(sketchPath);
  const note = ast.root.children.find((child) => child.sourceId === 'italic-note');

  assert.equal(note.type, 'text');
  assert.equal(note.text.content, 'Fine print');
  assert.equal(note.text.fontFamily, 'Inter');
  assert.equal(note.text.fontStyle, 'italic');
  assert.equal(note.text.fontWeight, 400);
});
```

- [x] **Step 3: Assert HTML preview renders italic CSS**

Add this import to `tests/preview.test.js`:

```js
sketchArchiveWithItalicText,
```

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch italic font style', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-italic-text-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithItalicText());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="italic-note"/);
  assert.match(html, /font-style:italic/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves italic font style from binary .sketch archives` fails because `text.fontStyle` is missing, and/or preview lacks `font-style:italic`.

### Task 2: Implement Italic Extraction and Rendering

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`

- [x] **Step 1: Detect italic font names in the Sketch importer**

Add this helper in `src/importers/sketch.js` near `fontWeightFromName()`:

```js
function fontStyleFromName(name = '') {
  return name.toLowerCase().includes('italic') ? 'italic' : undefined;
}
```

Then add this block in `textStyle(layer)` after the style object is created:

```js
  const fontStyle = fontStyleFromName(font.name);
  if (fontStyle) {
    style.fontStyle = fontStyle;
  }
```

- [x] **Step 2: Render italic style in static HTML preview**

Add this block in `textStyle(node)` in `src/render/html-preview.js`, after the `fontWeight` block:

```js
  if (text.fontStyle) {
    styles.push(`font-style:${text.fontStyle};`);
  }
```

- [x] **Step 3: Update public text style type**

Add this field to `NormalizedTextStyle` in `src/types.d.ts`:

```ts
  fontStyle?: 'normal' | 'italic' | string;
```

- [x] **Step 4: Document italic text support**

Update `README.md` so the Sketch scope notes that supported text layers preserve italic font style in the static preview.

- [x] **Step 5: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-italic-typography-fidelity.md`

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

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-italic-typography-fidelity.md`

Expected: no unchecked boxes remain.
