# PixelRosetta Sketch Text Decoration Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch attributed string underline and strikethrough metadata in the normalized AST and static HTML preview.

**Architecture:** The Sketch importer already reads the first attributed text run for font, color, paragraph alignment, and kerning. Extend that same text style normalization to collect enabled `underlineStyle` and `strikethroughStyle` values into `text.textDecorations`, then render them as CSS `text-decoration-line` in the HTML preview.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Text Decoration Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch text fixture with underline and strikethrough**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function decoratedTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'decorated-link',
    name: 'Decorated Link',
    frame: { x: 720, y: 208, width: 260, height: 32 },
    attributedString: {
      string: 'Terms',
      attributes: [
        {
          location: 0,
          length: 5,
          attributes: {
            underlineStyle: 1,
            strikethroughStyle: 1,
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Medium', size: 18 }
            },
            paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
            MSAttributedStringColorAttribute: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}
```

Extend `sketchPage()` with `includeTextDecoration = false`, push `decoratedTextLayer()` when enabled, and export:

```js
export function sketchArchiveWithTextDecoration() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeTextDecoration: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves text decorations**

Add this import to `tests/sketch.test.js`:

```js
sketchArchiveWithTextDecoration,
```

Add this test to `tests/sketch.test.js`:

```js
test('preserves text decoration from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-text-decoration-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTextDecoration());

  const ast = await parseDesignFile(sketchPath);
  const link = ast.root.children.find((child) => child.sourceId === 'decorated-link');

  assert.equal(link.type, 'text');
  assert.equal(link.text.content, 'Terms');
  assert.deepEqual(link.text.textDecorations, ['underline', 'line-through']);
  assert.equal(link.styles.fills[0], '#2563eb');
});
```

- [x] **Step 3: Assert HTML preview renders text decoration CSS**

Add this import to `tests/preview.test.js`:

```js
sketchArchiveWithTextDecoration,
```

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch text decoration', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-text-decoration-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithTextDecoration());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="decorated-link"/);
  assert.match(html, /text-decoration-line:underline line-through/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves text decoration from binary .sketch archives` fails because `text.textDecorations` is missing, and/or preview lacks `text-decoration-line`.

### Task 2: Implement Text Decoration Extraction and Rendering

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`

- [x] **Step 1: Extract text decorations in the Sketch importer**

Add this helper in `src/importers/sketch.js` near `paragraphAlignment()`:

```js
function textDecorations(run) {
  const decorations = [];
  if (typeof run.underlineStyle === 'number' && run.underlineStyle > 0) {
    decorations.push('underline');
  }
  if (typeof run.strikethroughStyle === 'number' && run.strikethroughStyle > 0) {
    decorations.push('line-through');
  }
  return decorations;
}
```

Then add this block in `textStyle(layer)` after the kerning block:

```js
  const decorations = textDecorations(run);
  if (decorations.length > 0) {
    style.textDecorations = decorations;
  }
```

- [x] **Step 2: Render text decorations in static HTML preview**

Add this block in `textStyle(node)` in `src/render/html-preview.js`, after the `letterSpacing` block:

```js
  if (Array.isArray(text.textDecorations) && text.textDecorations.length > 0) {
    styles.push(`text-decoration-line:${text.textDecorations.join(' ')};`);
  }
```

- [x] **Step 3: Update public text style type**

Add this field to `NormalizedTextStyle` in `src/types.d.ts`:

```ts
  textDecorations?: Array<'underline' | 'line-through' | string>;
```

- [x] **Step 4: Document text decoration support**

Update `README.md` so the Sketch scope notes that supported text layers preserve underline and strikethrough in the static preview.

- [x] **Step 5: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-decoration-fidelity.md`

- [x] **Step 1: Syntax-check modified JavaScript and declarations**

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

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-decoration-fidelity.md`

Expected: no unchecked boxes remain.
