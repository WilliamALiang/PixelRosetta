# Sketch Letter Spacing Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch text kerning/letter spacing from `.sketch` archives and render it in static HTML previews.

**Architecture:** Extend normalized text style with optional numeric `letterSpacing`. The Sketch importer reads attributed string `kerning`, the existing core pipeline carries text style objects through `layoutTree`, and the HTML preview renderer emits CSS `letter-spacing`.

**Tech Stack:** Node.js 22, ESM JavaScript, built-in `node:test`, existing Sketch ZIP importer and static HTML preview renderer.

---

## File Structure

- Modify `tests/helpers/sketch-archive.js`: add `sketchArchiveWithLetterSpacing()` containing a Sketch text layer with `kerning`.
- Modify `tests/sketch.test.js`: assert parsed Sketch text preserves `text.letterSpacing`.
- Modify `tests/preview.test.js`: assert HTML preview emits `letter-spacing:1.5px`.
- Modify `src/importers/sketch.js`: read numeric `kerning` into normalized text style.
- Modify `src/render/html-preview.js`: render `letter-spacing` for text nodes.
- Modify `src/types.d.ts`: document optional `letterSpacing` on `NormalizedTextStyle`.
- Modify `README.md`: document text letter spacing preservation in the Sketch subset.
- Modify this plan after each phase so checkbox state matches current work.

---

### Task 1: Plan Tracking

**Files:**
- Create: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-letter-spacing-fidelity.md`

- [x] **Step 1: Create this letter spacing fidelity plan**

Add this plan file with scope limited to preserving Sketch text kerning and rendering it in static HTML preview.

- [x] **Step 2: Keep this plan synchronized**

After RED verification, implementation, docs/types updates, and final verification, update this file immediately.

### Task 2: Failing Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a letter-spaced Sketch fixture helper**

Add `sketchArchiveWithLetterSpacing()` that includes this layer under the test artboard:

```js
{
  _class: 'text',
  do_objectID: 'tracking-label',
  name: 'Tracking Label',
  frame: { x: 720, y: 160, width: 260, height: 32 },
  attributedString: {
    string: 'TRACKING',
    attributes: [
      {
        location: 0,
        length: 8,
        attributes: {
          kerning: 1.5,
          MSAttributedStringFontAttribute: { attributes: { name: 'Inter-Medium', size: 18 } },
          paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
          MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
        }
      }
    ]
  },
  layers: []
}
```

- [x] **Step 2: Assert Sketch parsing preserves letter spacing**

Add a test in `tests/sketch.test.js` that parses `sketchArchiveWithLetterSpacing()` and expects:

```js
const label = ast.root.children.find((child) => child.sourceId === 'tracking-label');
assert.equal(label.text.content, 'TRACKING');
assert.equal(label.text.letterSpacing, 1.5);
assert.deepEqual(label.geometry, { x: 720, y: 160, width: 260, height: 32 });
```

- [x] **Step 3: Assert preview renders letter spacing CSS**

Add a test in `tests/preview.test.js` that exports `sketchArchiveWithLetterSpacing()` and expects:

```js
assert.match(html, /data-source="tracking-label"/);
assert.match(html, /letter-spacing:1.5px/);
```

- [x] **Step 4: Run RED verification**

Run:

```bash
pnpm test
```

Expected: FAIL because kerning is not currently preserved or rendered.

### Task 3: Importer And Preview Implementation

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`

- [x] **Step 1: Preserve numeric kerning**

In `textStyle(layer)`, include:

```js
letterSpacing: run.kerning
```

only when `run.kerning` is a number.

- [x] **Step 2: Render letter spacing in preview**

In `src/render/html-preview.js`, append:

```css
letter-spacing:<letterSpacing>px;
```

when `node.text?.letterSpacing` is a number.

- [x] **Step 3: Run GREEN verification**

Run:

```bash
pnpm test
```

Expected: PASS.

### Task 4: Docs And Types

**Files:**
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-letter-spacing-fidelity.md`

- [x] **Step 1: Update public type declarations**

Add:

```ts
letterSpacing?: number;
```

to `NormalizedTextStyle`.

- [x] **Step 2: Update README Sketch subset**

Document that supported Sketch text layers preserve kerning/letter spacing in static previews.

### Task 5: Final Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-letter-spacing-fidelity.md`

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
rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-letter-spacing-fidelity.md
```

Expected: no output.
