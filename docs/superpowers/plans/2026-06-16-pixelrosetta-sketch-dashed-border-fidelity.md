# PixelRosetta Sketch Dashed Border Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve Sketch dashed border metadata from binary `.sketch` archives and render the first dashed border in the static HTML preview.

**Architecture:** Extend the existing Sketch importer border normalization so enabled borders can carry optional style metadata without changing current solid-border output. Reuse the existing HTML preview border path and switch the CSS border style from hard-coded `solid` to the normalized border style when present.

**Tech Stack:** Node.js ESM, `node:test`, PixelRosetta normalized Design AST, Agent Page Spec export pipeline, static HTML preview renderer.

---

### Task 1: Add RED Tests For Dashed Sketch Borders

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a dashed border fixture**

Add this helper near `multiBorderCardLayer()` in `tests/helpers/sketch-archive.js`:

```js
function dashedBorderCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'dashed-outline-card',
    name: 'Dashed Outline Card',
    frame: { x: 1280, y: 432, width: 128, height: 64 },
    fixedRadius: 10,
    style: {
      fills: [{ isEnabled: true, color: { red: 1, green: 1, blue: 1, alpha: 1 } }],
      borders: [
        {
          isEnabled: true,
          thickness: 2,
          position: 1,
          color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 },
          style: { dashPattern: [6, 3], lineCapStyle: 1, lineJoinStyle: 2 }
        }
      ]
    },
    layers: []
  };
}
```

Add `includeDashedBorderCard = false` to the `sketchPage()` options object and push the fixture before the vector path fixtures:

```js
  if (includeDashedBorderCard) {
    artboardLayers.push(dashedBorderCardLayer());
  }
```

Export this archive helper near `sketchArchiveWithMultipleBorders()`:

```js
export function sketchArchiveWithDashedBorder() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeDashedBorderCard: true }))]
  ], 8);
}
```

- [x] **Step 2: Add the importer assertion**

Import `sketchArchiveWithDashedBorder` in `tests/sketch.test.js`, then add this test after the multiple-borders test:

```js
test('preserves dashed border metadata from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-dashed-border-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithDashedBorder());

  const ast = await parseDesignFile(sketchPath);
  const card = ast.root.children.find((child) => child.sourceId === 'dashed-outline-card');

  assert.equal(card.type, 'shape');
  assert.deepEqual(card.styles.borders, [
    {
      color: '#2563eb',
      width: 2,
      position: 'inside',
      style: 'dashed',
      dashPattern: [6, 3],
      lineCap: 'round',
      lineJoin: 'bevel'
    }
  ]);
  assert.equal(card.styles.radius, 10);
});
```

- [x] **Step 3: Add the preview assertion**

Import `sketchArchiveWithDashedBorder` in `tests/preview.test.js`, then add this test after the multiple-borders preview test:

```js
test('renderHtmlPreview renders Sketch dashed borders', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-dashed-border-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithDashedBorder());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="dashed-outline-card"/);
  assert.match(html, /border:2px dashed #2563eb/);
  assert.match(html, /border-radius:10px/);
});
```

- [x] **Step 4: Run RED tests and confirm failure**

Run:

```bash
pnpm test
```

Expected: the new tests fail because border metadata only preserves `color` and `width`, and the preview still renders `solid`.

### Task 2: Normalize Dashed Border Metadata

**Files:**
- Modify: `src/importers/sketch.js`

- [x] **Step 1: Add Sketch border metadata helpers**

Add these helper functions before `layerStyles()`:

```js
function borderPosition(value) {
  const positions = {
    0: 'center',
    1: 'inside',
    2: 'outside'
  };
  return positions[value];
}

function lineCap(value) {
  const caps = {
    0: 'butt',
    1: 'round',
    2: 'square'
  };
  return caps[value];
}

function lineJoin(value) {
  const joins = {
    0: 'miter',
    1: 'round',
    2: 'bevel'
  };
  return joins[value];
}

function borderStyleName(border) {
  return Array.isArray(border.style?.dashPattern) && border.style.dashPattern.length > 0 ? 'dashed' : undefined;
}

function borderDashPattern(border) {
  return Array.isArray(border.style?.dashPattern) ? border.style.dashPattern.filter((value) => typeof value === 'number') : undefined;
}
```

- [x] **Step 2: Extend the border map**

Replace the current `borders` map in `layerStyles()` with:

```js
  const borders = (layer.style?.borders ?? [])
    .filter((border) => border.isEnabled !== false)
    .map((border) => {
      const normalizedBorder = {
        color: sketchColorToHex(border.color),
        width: border.thickness ?? 1
      };
      const position = borderPosition(border.position);
      const style = borderStyleName(border);
      const dashPattern = borderDashPattern(border);
      const cap = lineCap(border.style?.lineCapStyle);
      const join = lineJoin(border.style?.lineJoinStyle);

      if (position) {
        normalizedBorder.position = position;
      }
      if (style) {
        normalizedBorder.style = style;
      }
      if (dashPattern?.length > 0) {
        normalizedBorder.dashPattern = dashPattern;
      }
      if (cap) {
        normalizedBorder.lineCap = cap;
      }
      if (join) {
        normalizedBorder.lineJoin = join;
      }
      return normalizedBorder;
    })
    .filter((border) => border.color);
```

- [x] **Step 3: Run importer tests**

Run:

```bash
pnpm test
```

Expected: importer dashed border assertion passes; preview dashed border assertion may still fail until Task 3.

### Task 3: Render Dashed Borders In HTML Preview

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [x] **Step 1: Use normalized border style in CSS**

Replace `borderStyle(node)` with:

```js
function borderStyle(node) {
  const border = node.styles?.borders?.[0];
  if (!border) {
    return '';
  }
  const style = border.style ?? 'solid';
  return `border:${border.width}px ${style} ${border.color};`;
}
```

- [x] **Step 2: Document the supported dashed-border subset**

Add this bullet below the existing multiple-borders bullet in `README.md`:

```markdown
  - supported shape borders preserve dashed border style in the static preview.
```

- [x] **Step 3: Run full tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

### Task 4: Verify And Keep Plan State Current

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-dashed-border-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check src/importers/sketch.js
node --check src/render/html-preview.js
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
```

Expected: every command exits 0.

- [x] **Step 2: Run full regression tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

- [x] **Step 3: Confirm plan checkboxes are current**

Run:

```bash
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-dashed-border-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked items remain after implementation and verification are complete.

- [x] **Step 4: Confirm worktree without committing**

Run:

```bash
git status --short
```

Expected: local changes are present, with no commit or push performed.
