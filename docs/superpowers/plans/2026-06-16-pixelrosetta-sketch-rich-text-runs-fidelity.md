# PixelRosetta Sketch Rich Text Runs Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve multiple Sketch attributed string runs in the normalized AST and static HTML preview.

**Architecture:** The Sketch importer currently derives one text style from the first attributed string run. Add `text.runs` for layers with multiple attributed ranges, preserving each run's content, color, font family, size, weight, italic style, letter spacing, and text decorations. The HTML preview will render text runs as inline `<span>` elements while preserving existing single-style text behavior.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch archive fixtures, Sketch importer, Agent Page Spec HTML preview renderer.

---

### Task 1: Add Rich Text Fixture and RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a Sketch text fixture with two attributed ranges**

Add this helper in `tests/helpers/sketch-archive.js`:

```js
function richTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'rich-copy',
    name: 'Rich Copy',
    frame: { x: 720, y: 304, width: 320, height: 40 },
    attributedString: {
      string: 'Save 20%',
      attributes: [
        {
          location: 0,
          length: 5,
          attributes: {
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Regular', size: 20 }
            },
            paragraphStyle: { minimumLineHeight: 28, maximumLineHeight: 28 },
            MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
          }
        },
        {
          location: 5,
          length: 3,
          attributes: {
            kerning: 0.5,
            underlineStyle: 1,
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-BoldItalic', size: 20 }
            },
            paragraphStyle: { minimumLineHeight: 28, maximumLineHeight: 28 },
            MSAttributedStringColorAttribute: { red: 0.863, green: 0.149, blue: 0.149, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}
```

Extend `sketchPage()` with `includeRichText = false`, push `richTextLayer()` when enabled, and export:

```js
export function sketchArchiveWithRichTextRuns() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeRichText: true }))]
  ], 8);
}
```

- [x] **Step 2: Assert the importer preserves rich text runs**

Add this import to `tests/sketch.test.js`:

```js
sketchArchiveWithRichTextRuns,
```

Add this test to `tests/sketch.test.js`:

```js
test('preserves multiple attributed text runs from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-rich-text-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRichTextRuns());

  const ast = await parseDesignFile(sketchPath);
  const copy = ast.root.children.find((child) => child.sourceId === 'rich-copy');

  assert.equal(copy.type, 'text');
  assert.equal(copy.text.content, 'Save 20%');
  assert.deepEqual(copy.text.runs, [
    {
      content: 'Save ',
      fontFamily: 'Inter',
      fontSize: 20,
      fontWeight: 400,
      lineHeight: 28,
      color: '#111827'
    },
    {
      content: '20%',
      fontFamily: 'Inter',
      fontSize: 20,
      fontWeight: 700,
      fontStyle: 'italic',
      lineHeight: 28,
      letterSpacing: 0.5,
      textDecorations: ['underline'],
      color: '#dc2626'
    }
  ]);
});
```

- [x] **Step 3: Assert HTML preview renders rich text spans**

Add this import to `tests/preview.test.js`:

```js
sketchArchiveWithRichTextRuns,
```

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview renders Sketch rich text runs as spans', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-rich-text-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRichTextRuns());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="rich-copy"/);
  assert.match(html, /<span style="font-family:Inter;font-size:20px;font-weight:400;line-height:28px;color:#111827;">Save <\/span>/);
  assert.match(html, /<span style="font-family:Inter;font-size:20px;font-weight:700;font-style:italic;line-height:28px;letter-spacing:0.5px;text-decoration-line:underline;color:#dc2626;">20%<\/span>/);
});
```

- [x] **Step 4: Run tests and verify RED**

Run: `pnpm test`

Expected: `preserves multiple attributed text runs from binary .sketch archives` fails because `text.runs` is missing, and/or preview lacks inline rich text spans.

### Task 2: Implement Rich Text Run Extraction and Rendering

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`

- [x] **Step 1: Add a reusable run normalizer in the Sketch importer**

In `src/importers/sketch.js`, add a helper that converts a Sketch attributed run into a normalized run object:

```js
function textRunStyle(sourceText, range) {
  const run = range.attributes ?? {};
  const font = run.MSAttributedStringFontAttribute?.attributes ?? {};
  const paragraph = run.paragraphStyle ?? {};
  const style = {
    content: sourceText.slice(range.location ?? 0, (range.location ?? 0) + (range.length ?? 0)),
    fontFamily: fontFamilyFromName(font.name),
    fontSize: font.size ?? 16,
    fontWeight: fontWeightFromName(font.name),
    lineHeight: paragraph.maximumLineHeight ?? paragraph.minimumLineHeight ?? font.size ?? 16
  };
  const fontStyle = fontStyleFromName(font.name);
  if (fontStyle) {
    style.fontStyle = fontStyle;
  }
  if (typeof run.kerning === 'number') {
    style.letterSpacing = run.kerning;
  }
  const decorations = textDecorations(run);
  if (decorations.length > 0) {
    style.textDecorations = decorations;
  }
  const color = sketchColorToHex(run.MSAttributedStringColorAttribute);
  if (color) {
    style.color = color;
  }
  return style;
}
```

- [x] **Step 2: Store `text.runs` for multi-run text layers**

In `textStyle(layer)`, add this block before returning `style`:

```js
  const ranges = layer.attributedString?.attributes ?? [];
  if (ranges.length > 1) {
    style.runs = ranges.map((range) => textRunStyle(style.content, range));
  }
```

- [x] **Step 3: Render rich text runs as inline spans**

In `src/render/html-preview.js`, add helper functions:

```js
function textRunStyle(run) {
  const styles = [];
  if (run.fontFamily) {
    styles.push(`font-family:${run.fontFamily};`);
  }
  if (run.fontSize) {
    styles.push(`font-size:${px(run.fontSize)};`);
  }
  if (run.fontWeight) {
    styles.push(`font-weight:${run.fontWeight};`);
  }
  if (run.fontStyle) {
    styles.push(`font-style:${run.fontStyle};`);
  }
  if (run.lineHeight) {
    styles.push(`line-height:${px(run.lineHeight)};`);
  }
  if (typeof run.letterSpacing === 'number') {
    styles.push(`letter-spacing:${px(run.letterSpacing)};`);
  }
  if (Array.isArray(run.textDecorations) && run.textDecorations.length > 0) {
    styles.push(`text-decoration-line:${run.textDecorations.join(' ')};`);
  }
  if (run.color) {
    styles.push(`color:${run.color};`);
  }
  return styles.join('');
}

function renderTextContent(node) {
  const runs = node.text?.runs;
  if (!Array.isArray(runs) || runs.length === 0) {
    return escapeHtml(node.text?.content ?? node.name);
  }
  return runs.map((run) => {
    const style = textRunStyle(run);
    const styleAttr = style ? ` style="${escapeHtml(style)}"` : '';
    return `<span${styleAttr}>${escapeHtml(run.content)}</span>`;
  }).join('');
}
```

Then update the text branch in `renderNode()` to use `renderTextContent(node)` instead of escaping the full content directly.

- [x] **Step 4: Update public text style types**

Add these interfaces and field to `src/types.d.ts`:

```ts
export interface NormalizedTextRun {
  content: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic' | string;
  lineHeight?: number;
  letterSpacing?: number;
  textDecorations?: Array<'underline' | 'line-through' | string>;
  color?: string;
}
```

Then add to `NormalizedTextStyle`:

```ts
  runs?: NormalizedTextRun[];
```

- [x] **Step 5: Document rich text run support**

Update `README.md` so the Sketch scope notes that supported text layers preserve multiple attributed text ranges in the static preview.

- [x] **Step 6: Run tests and verify GREEN**

Run: `pnpm test`

Expected: all tests pass.

### Task 3: Final Verification and Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-rich-text-runs-fidelity.md`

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

Run: `rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-rich-text-runs-fidelity.md`

Expected: no unchecked boxes remain.
