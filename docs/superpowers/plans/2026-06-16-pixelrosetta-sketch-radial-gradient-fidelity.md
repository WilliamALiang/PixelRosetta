# PixelRosetta Sketch Radial Gradient Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch radial gradient fills as CSS radial gradients in normalized AST output and static HTML previews.

**Architecture:** `layerStyles()` already routes enabled fills through `sketchFillToCss()`, and HTML preview renders normalized fill strings directly. This task extends `sketchGradientToCss()` to support Sketch `gradientType: 1`, using the Sketch `from` point as the CSS radial-gradient center and preserving stop colors/positions.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta Sketch importer, CSS radial gradients.

---

### Task 1: Add Radial Gradient Fixture And RED Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a radial gradient Sketch fixture**

Add `radialGradientGlowLayer()` in `tests/helpers/sketch-archive.js`, add `includeRadialGradient` to `sketchPage()`, push the layer when enabled, and export `sketchArchiveWithRadialGradient()`.

Expected fixture layer:

```js
function radialGradientGlowLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'radial-gradient-glow',
    name: 'Radial Gradient Glow',
    frame: { x: 1240, y: 384, width: 120, height: 120 },
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 1,
          gradient: {
            gradientType: 1,
            from: '{0.5, 0.5}',
            to: '{1, 0.5}',
            stops: [
              { position: 0, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 0.85 } },
              { position: 1, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 0 } }
            ]
          }
        }
      ]
    },
    layers: [
      {
        _class: 'oval',
        do_objectID: 'radial-gradient-glow-path',
        name: 'Radial Gradient Glow Path',
        layers: []
      }
    ]
  };
}
```

- [x] **Step 2: Add importer RED coverage**

Import `sketchArchiveWithRadialGradient` in `tests/sketch.test.js` and add:

```js
test('preserves radial gradient fills from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-radial-gradient-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRadialGradient());

  const ast = await parseDesignFile(sketchPath);
  const glow = ast.root.children.find((child) => child.sourceId === 'radial-gradient-glow');

  assert.equal(glow.type, 'shape');
  assert.equal(glow.shape, 'ellipse');
  assert.equal(glow.styles.fills[0], 'radial-gradient(circle at 50% 50%,#2563ebd9 0%,#2563eb00 100%)');
});
```

- [x] **Step 3: Add preview RED coverage**

Import `sketchArchiveWithRadialGradient` in `tests/preview.test.js` and add:

```js
test('renderHtmlPreview renders Sketch radial gradient fills as backgrounds', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-radial-gradient-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithRadialGradient());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="radial-gradient-glow"/);
  assert.match(html, /background:radial-gradient\(circle at 50% 50%,#2563ebd9 0%,#2563eb00 100%\)/);
});
```

- [x] **Step 4: Run RED verification**

Run: `pnpm test`

Expected: the new radial gradient tests fail because `sketchGradientToCss()` currently returns `undefined` for Sketch `gradientType: 1`.

### Task 2: Normalize Radial Gradients

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `README.md`

- [x] **Step 1: Add radial-gradient CSS conversion**

In `src/importers/sketch.js`, extract gradient stop conversion into a shared helper, keep existing linear gradient output unchanged, and add:

```js
function radialGradientCenter(gradient) {
  const from = sketchPoint(gradient.from) ?? { x: 0.5, y: 0.5 };
  return `${Math.round(from.x * 100)}% ${Math.round(from.y * 100)}%`;
}
```

Then return:

```js
return `radial-gradient(circle at ${radialGradientCenter(gradient)},${stops.join(',')})`;
```

for `gradient.gradientType === 1`.

- [x] **Step 2: Document supported behavior**

In `README.md`, update the shape fill bullet to state that supported shape fills preserve simple linear and radial gradients in the static preview.

- [x] **Step 3: Run GREEN verification**

Run: `pnpm test`

Expected: all tests pass, including the new radial gradient tests.

### Task 3: Final Verification And Plan Update

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-radial-gradient-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check src/importers/sketch.js
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
```

Expected: each command exits 0.

- [x] **Step 2: Run full tests**

Run: `pnpm test`

Expected: full test suite exits 0.

- [x] **Step 3: Confirm plan checkboxes are complete**

Run:

```bash
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-radial-gradient-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked tasks remain in the new plan; the repository-wide scan should not show unchecked plan items.

- [x] **Step 4: Summarize without commit or push**

Run: `git status --short`

Expected: working tree shows local changes only. Do not commit or push in this session.
