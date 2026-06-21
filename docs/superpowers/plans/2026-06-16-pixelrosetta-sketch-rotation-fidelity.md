# Sketch Rotation Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch layer rotation from `.sketch` archives and render rotated nodes accurately in static HTML previews.

**Architecture:** Extend the normalized node and Page Spec layout facts with an optional `rotation` field in degrees. The Sketch importer reads `layer.rotation`, the core pipeline carries it into `layoutTree`, and the HTML preview renderer emits `transform:rotate(...)` with a stable center transform origin.

**Tech Stack:** Node.js 22, ESM JavaScript, built-in `node:test`, existing Sketch ZIP importer and static HTML preview renderer.

---

## File Structure

- Modify `tests/helpers/sketch-archive.js`: add `sketchArchiveWithRotatedShape()` containing a rotated Sketch `shapeGroup`.
- Modify `tests/sketch.test.js`: assert parsed Sketch layers preserve `rotation`.
- Modify `tests/preview.test.js`: assert HTML preview emits `transform:rotate(15deg)` and `transform-origin:center center`.
- Modify `src/importers/sketch.js`: read numeric `layer.rotation` into normalized nodes.
- Modify `src/core/pipeline.js`: carry `rotation` into Page Spec `layoutTree`.
- Modify `src/render/html-preview.js`: render rotation as CSS transform.
- Modify `src/types.d.ts`: document optional `rotation` on normalized and layout nodes.
- Modify `README.md`: document that supported Sketch subset preserves layer rotation in preview.
- Modify this plan after each phase so checkbox state matches current work.

---

### Task 1: Plan Tracking

**Files:**
- Create: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-rotation-fidelity.md`

- [x] **Step 1: Create this rotation fidelity plan**

Add this plan file with scope limited to preserving Sketch layer rotation and rendering it in static HTML preview.

- [x] **Step 2: Keep this plan synchronized**

After RED verification, implementation, docs/types updates, and final verification, update this file immediately.

### Task 2: Failing Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a rotated Sketch fixture helper**

Add `sketchArchiveWithRotatedShape()` that includes this layer under the test artboard:

```js
{
  _class: 'shapeGroup',
  do_objectID: 'rotated-badge',
  name: 'Rotated Badge',
  frame: { x: 480, y: 48, width: 120, height: 36 },
  rotation: 15,
  fixedRadius: 18,
  style: {
    fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
  },
  layers: []
}
```

- [x] **Step 2: Assert Sketch parsing preserves rotation**

Add a test in `tests/sketch.test.js` that parses `sketchArchiveWithRotatedShape()` and expects:

```js
const badge = ast.root.children.find((child) => child.sourceId === 'rotated-badge');
assert.equal(badge.rotation, 15);
assert.deepEqual(badge.geometry, { x: 480, y: 48, width: 120, height: 36 });
```

- [x] **Step 3: Assert preview renders rotation CSS**

Add a test in `tests/preview.test.js` that exports `sketchArchiveWithRotatedShape()` and expects:

```js
assert.match(html, /data-source="rotated-badge"/);
assert.match(html, /transform:rotate\(15deg\)/);
assert.match(html, /transform-origin:center center/);
```

- [x] **Step 4: Run RED verification**

Run:

```bash
pnpm test
```

Expected: FAIL because rotation is not currently preserved or rendered.

### Task 3: Importer, Pipeline, And Preview Implementation

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/render/html-preview.js`

- [x] **Step 1: Preserve numeric Sketch rotation**

In the Sketch importer base node, add:

```js
rotation: typeof layer.rotation === 'number' ? layer.rotation : 0
```

- [x] **Step 2: Carry rotation into Page Spec layout nodes**

In `toLayoutNode`, include:

```js
rotation: node.rotation
```

- [x] **Step 3: Render rotation in HTML preview**

In `visualStyle`, when `node.rotation` is a non-zero number, append:

```css
transform:rotate(<rotation>deg);
transform-origin:center center;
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
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-rotation-fidelity.md`

- [x] **Step 1: Update public type declarations**

Add:

```ts
rotation?: number;
```

to `LayoutNode` and `NormalizedDesignNode`.

- [x] **Step 2: Update README Sketch subset**

Document that supported Sketch layers preserve rotation in static previews.

### Task 5: Final Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-rotation-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
node --check src/importers/sketch.js
node --check src/core/pipeline.js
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
rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-rotation-fidelity.md
```

Expected: no output.
