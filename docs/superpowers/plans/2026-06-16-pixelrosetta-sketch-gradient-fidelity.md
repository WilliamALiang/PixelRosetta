# Sketch Linear Gradient Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve simple Sketch linear gradient fills from `.sketch` archives and render them in static HTML previews.

**Architecture:** Extend fill normalization so enabled Sketch fills with `gradient` data become CSS-compatible `linear-gradient(...)` strings in `styles.fills`. Existing solid color fills continue to work unchanged, the core pipeline already carries `styles.fills` through Page Spec layout nodes, and the HTML preview renderer already uses the first fill as a CSS background.

**Tech Stack:** Node.js 22, ESM JavaScript, built-in `node:test`, existing Sketch ZIP importer and static HTML preview renderer.

---

## File Structure

- Modify `tests/helpers/sketch-archive.js`: add `sketchArchiveWithGradientFill()` containing a shape with a vertical linear gradient fill.
- Modify `tests/sketch.test.js`: assert parsed Sketch gradient fills preserve a CSS linear gradient string.
- Modify `tests/preview.test.js`: assert HTML preview emits the linear gradient as the node background.
- Modify `src/importers/sketch.js`: normalize Sketch gradient stop colors and vertical linear gradient fills.
- Modify `src/types.d.ts`: document `styles.fills` values may contain CSS color or gradient strings.
- Modify `README.md`: document simple linear gradient fill preservation in the Sketch subset.
- Modify this plan after each phase so checkbox state matches current work.

---

### Task 1: Plan Tracking

**Files:**
- Create: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-gradient-fidelity.md`

- [x] **Step 1: Create this gradient fidelity plan**

Add this plan file with scope limited to preserving simple Sketch linear gradient fills and rendering them in static HTML preview.

- [x] **Step 2: Keep this plan synchronized**

After RED verification, implementation, docs/types updates, and final verification, update this file immediately.

### Task 2: Failing Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a gradient Sketch fixture helper**

Add `sketchArchiveWithGradientFill()` that includes this layer under the test artboard:

```js
{
  _class: 'shapeGroup',
  do_objectID: 'gradient-card',
  name: 'Gradient Card',
  frame: { x: 640, y: 240, width: 240, height: 120 },
  fixedRadius: 16,
  style: {
    fills: [
      {
        isEnabled: true,
        fillType: 1,
        gradient: {
          gradientType: 0,
          from: '{0.5, 0}',
          to: '{0.5, 1}',
          stops: [
            { position: 0, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } },
            { position: 1, color: { red: 0.494, green: 0.227, blue: 0.929, alpha: 1 } }
          ]
        }
      }
    ]
  },
  layers: []
}
```

- [x] **Step 2: Assert Sketch parsing preserves gradient fill**

Add a test in `tests/sketch.test.js` that parses `sketchArchiveWithGradientFill()` and expects:

```js
const card = ast.root.children.find((child) => child.sourceId === 'gradient-card');
assert.equal(card.styles.fills[0], 'linear-gradient(180deg,#2563eb 0%,#7e3aed 100%)');
assert.equal(card.styles.radius, 16);
```

- [x] **Step 3: Assert preview renders gradient background**

Add a test in `tests/preview.test.js` that exports `sketchArchiveWithGradientFill()` and expects:

```js
assert.match(html, /data-source="gradient-card"/);
assert.match(html, /background:linear-gradient\(180deg,#2563eb 0%,#7e3aed 100%\)/);
```

- [x] **Step 4: Run RED verification**

Run:

```bash
pnpm test
```

Expected: FAIL because Sketch gradient fills are currently filtered out when `fill.color` is absent.

### Task 3: Importer Implementation

**Files:**
- Modify: `src/importers/sketch.js`

- [x] **Step 1: Add Sketch point parsing for gradient direction**

Add a helper that reads point strings such as `"{0.5, 0}"` and `"{0.5, 1}"` into `{ x, y }`.

- [x] **Step 2: Convert supported linear gradient stops**

Add a helper that converts enabled fills with `gradient.gradientType === 0` into:

```js
linear-gradient(180deg,#2563eb 0%,#7e3aed 100%)
```

for vertical top-to-bottom gradients.

- [x] **Step 3: Preserve solid fills**

Keep existing solid fill behavior unchanged by falling back to `sketchColorToHex(fill.color)`.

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
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-gradient-fidelity.md`

- [x] **Step 1: Update public type declarations**

Add a short style value alias:

```ts
export type CssPaint = string;
```

and use it where practical for fill values:

```ts
styles?: { fills?: CssPaint[] } & Record<string, unknown>;
```

- [x] **Step 2: Update README Sketch subset**

Document that simple vertical linear gradient fills are preserved in static previews.

### Task 5: Final Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-gradient-fidelity.md`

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
rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-gradient-fidelity.md
```

Expected: no output.
