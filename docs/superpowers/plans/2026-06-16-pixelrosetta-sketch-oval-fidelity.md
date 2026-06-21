# Sketch Oval Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch oval/ellipse shape intent from `.sketch` archives and render it accurately in static HTML previews.

**Architecture:** Extend the Sketch test archive helper with an oval shape fixture, detect oval shape groups during Sketch AST conversion, carry `shape: "ellipse"` through Page Spec layout nodes, and render ellipse nodes with `border-radius:50%` in HTML previews. Keep the change scoped to factual shape preservation and preview rendering, without adding a broad vector parser yet.

**Tech Stack:** Node.js 22, ESM JavaScript, built-in `node:test`, existing dependency-free Sketch ZIP importer and HTML preview renderer.

---

## File Structure

- Modify `tests/helpers/sketch-archive.js`: add `sketchArchiveWithOval()` containing a Sketch `shapeGroup` with an inner `oval`.
- Modify `tests/sketch.test.js`: assert parsed oval shape groups preserve `shape: "ellipse"`.
- Modify `tests/preview.test.js`: assert HTML preview renders ellipse nodes with `border-radius:50%`.
- Modify `src/importers/sketch.js`: detect Sketch oval shape groups and emit normalized `shape: "ellipse"`.
- Modify `src/render/html-preview.js`: render ellipse shapes with CSS `border-radius:50%`.
- Modify `src/types.d.ts`: narrow documented shape values to include `ellipse`.
- Modify `README.md`: document oval shape support in the Sketch subset.
- Modify this plan after each phase so checkbox state matches current work.

---

### Task 1: Plan Tracking

**Files:**
- Create: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-oval-fidelity.md`

- [x] **Step 1: Create this oval fidelity plan**

Add this plan file with scope limited to Sketch oval detection and static preview rendering.

- [x] **Step 2: Keep this plan synchronized**

After RED verification, implementation, and final verification, update this file immediately so unchecked items reflect real remaining work.

### Task 2: Failing Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add an oval Sketch fixture helper**

Add `sketchArchiveWithOval()` that includes this layer under the test artboard:

```js
{
  _class: 'shapeGroup',
  do_objectID: 'avatar-oval',
  name: 'Avatar Oval',
  frame: { x: 320, y: 32, width: 72, height: 72 },
  style: {
    fills: [{ isEnabled: true, color: { red: 0.055, green: 0.647, blue: 0.914, alpha: 1 } }]
  },
  layers: [{ _class: 'oval', do_objectID: 'avatar-oval-path', name: 'Oval Path', layers: [] }]
}
```

- [x] **Step 2: Assert Sketch parsing preserves ellipse shape**

Add a test in `tests/sketch.test.js` that parses `sketchArchiveWithOval()` and expects:

```js
const oval = ast.root.children.find((child) => child.sourceId === 'avatar-oval');
assert.equal(oval.type, 'shape');
assert.equal(oval.shape, 'ellipse');
assert.deepEqual(oval.geometry, { x: 320, y: 32, width: 72, height: 72 });
```

- [x] **Step 3: Assert preview renders ellipse CSS**

Add a test in `tests/preview.test.js` that exports `sketchArchiveWithOval()` and expects the generated HTML to contain:

```js
assert.match(html, /data-source="avatar-oval"/);
assert.match(html, /border-radius:50%/);
assert.match(html, /background:#0ea5e9/);
```

- [x] **Step 4: Run RED verification**

Run:

```bash
pnpm test
```

Expected: FAIL because Sketch oval shape groups currently normalize to generic `shape` and preview does not render `border-radius:50%`.

### Task 3: Importer And Preview Implementation

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/render/html-preview.js`

- [x] **Step 1: Detect oval shape groups**

Add a helper in `src/importers/sketch.js` that returns `ellipse` when a Sketch `shapeGroup` contains a child layer with `_class: "oval"`.

- [x] **Step 2: Preserve existing rounded rectangle behavior**

Keep `fixedRadius` shape groups as `rounded-rect`; keep other shape groups as `shape`.

- [x] **Step 3: Render ellipses with CSS**

Update `src/render/html-preview.js` so `node.shape === "ellipse"` adds:

```css
border-radius:50%;
```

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
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-oval-fidelity.md`

- [x] **Step 1: Update public type declarations**

Change `shape?: string` to include the documented shape values used by the preview contract:

```ts
shape?: 'shape' | 'rounded-rect' | 'ellipse' | string;
```

- [x] **Step 2: Update README Sketch subset**

Document that `shapeGroup` support includes rounded rectangles and oval/ellipse shape groups.

### Task 5: Final Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-oval-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
node --check src/importers/sketch.js
node --check src/render/html-preview.js
node --check src/types.d.ts
```

Expected: all JavaScript files pass syntax checks; `src/types.d.ts` is not executable and must be reviewed by `pnpm test` plus declaration inspection.

- [x] **Step 2: Run full tests**

Run:

```bash
pnpm test
```

Expected: PASS.

- [x] **Step 3: Confirm this plan has no unchecked boxes**

Run:

```bash
rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-oval-fidelity.md
```

Expected: no output.
