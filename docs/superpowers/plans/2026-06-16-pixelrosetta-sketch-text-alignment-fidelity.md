# Sketch Text Alignment Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch paragraph text alignment from `.sketch` archives and render aligned text accurately in static HTML previews.

**Architecture:** Extend the normalized text style with optional `textAlign`. The Sketch importer maps Sketch paragraph alignment values to CSS-compatible alignment names, the existing core pipeline carries text style objects through `layoutTree`, and the HTML preview renderer emits `text-align`.

**Tech Stack:** Node.js 22, ESM JavaScript, built-in `node:test`, existing Sketch ZIP importer and static HTML preview renderer.

---

## File Structure

- Modify `tests/helpers/sketch-archive.js`: add `sketchArchiveWithCenteredText()` containing a centered Sketch text layer.
- Modify `tests/sketch.test.js`: assert parsed Sketch text preserves `text.textAlign`.
- Modify `tests/preview.test.js`: assert HTML preview emits `text-align:center`.
- Modify `src/importers/sketch.js`: map Sketch `paragraphStyle.alignment` to `left`, `right`, `center`, or `justify`.
- Modify `src/render/html-preview.js`: render `text-align` for text nodes.
- Modify `src/types.d.ts`: document optional `textAlign` on `NormalizedTextStyle`.
- Modify `README.md`: document text alignment preservation in the Sketch subset.
- Modify this plan after each phase so checkbox state matches current work.

---

### Task 1: Plan Tracking

**Files:**
- Create: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-alignment-fidelity.md`

- [x] **Step 1: Create this text alignment fidelity plan**

Add this plan file with scope limited to preserving Sketch paragraph alignment and rendering it in static HTML preview.

- [x] **Step 2: Keep this plan synchronized**

After RED verification, implementation, docs/types updates, and final verification, update this file immediately.

### Task 2: Failing Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a centered text Sketch fixture helper**

Add `sketchArchiveWithCenteredText()` that includes this layer under the test artboard:

```js
{
  _class: 'text',
  do_objectID: 'centered-caption',
  name: 'Centered Caption',
  frame: { x: 720, y: 96, width: 240, height: 40 },
  attributedString: {
    string: 'Centered',
    attributes: [
      {
        location: 0,
        length: 8,
        attributes: {
          MSAttributedStringFontAttribute: { attributes: { name: 'Inter-Medium', size: 20 } },
          paragraphStyle: { alignment: 2, minimumLineHeight: 28, maximumLineHeight: 28 },
          MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
        }
      }
    ]
  },
  layers: []
}
```

- [x] **Step 2: Assert Sketch parsing preserves text alignment**

Add a test in `tests/sketch.test.js` that parses `sketchArchiveWithCenteredText()` and expects:

```js
const caption = ast.root.children.find((child) => child.sourceId === 'centered-caption');
assert.equal(caption.text.content, 'Centered');
assert.equal(caption.text.textAlign, 'center');
assert.deepEqual(caption.geometry, { x: 720, y: 96, width: 240, height: 40 });
```

- [x] **Step 3: Assert preview renders text alignment CSS**

Add a test in `tests/preview.test.js` that exports `sketchArchiveWithCenteredText()` and expects:

```js
assert.match(html, /data-source="centered-caption"/);
assert.match(html, /text-align:center/);
```

- [x] **Step 4: Run RED verification**

Run:

```bash
pnpm test
```

Expected: FAIL because text alignment is not currently preserved or rendered.

### Task 3: Importer And Preview Implementation

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`

- [x] **Step 1: Map Sketch paragraph alignment**

Add a helper in `src/importers/sketch.js`:

```js
function paragraphAlignment(value) {
  if (value === 0 || value === 'left') return 'left';
  if (value === 1 || value === 'right') return 'right';
  if (value === 2 || value === 'center') return 'center';
  if (value === 3 || value === 'justify' || value === 'justified') return 'justify';
  return undefined;
}
```

- [x] **Step 2: Preserve alignment on text style**

In `textStyle(layer)`, include `textAlign` only when `paragraphAlignment(paragraph.alignment)` returns a value.

- [x] **Step 3: Render text alignment in preview**

In `src/render/html-preview.js`, append:

```css
text-align:<textAlign>;
```

when `node.text?.textAlign` is present.

- [x] **Step 4: Run GREEN verification**

Run:

```bash
pnpm test
```

Expected: PASS.

### Task 4: Docs And Types

**Files:**
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-alignment-fidelity.md`

- [x] **Step 1: Update public type declarations**

Add:

```ts
textAlign?: 'left' | 'center' | 'right' | 'justify' | string;
```

to `NormalizedTextStyle`.

- [x] **Step 2: Update README Sketch subset**

Document that supported Sketch text layers preserve paragraph alignment in static previews.

### Task 5: Final Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-alignment-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
node --check src/importers/sketch.js
node --check src/render/html-preview.js
```

Expected: all JavaScript files pass syntax checks.

- [x] **Step 2: Run full tests**

Run:

```bash
pnpm test
```

Expected: PASS.

- [x] **Step 3: Confirm this plan has no unchecked boxes**

Run:

```bash
rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-text-alignment-fidelity.md
```

Expected: no output.
