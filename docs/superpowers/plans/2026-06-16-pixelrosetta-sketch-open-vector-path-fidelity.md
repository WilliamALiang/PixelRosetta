# PixelRosetta Sketch Open Vector Path Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve simple open Sketch vector paths and render them as stroked SVG paths in the static HTML preview.

**Architecture:** Extend the existing Sketch path command extraction so open `shapePath` layers become normalized `path` nodes instead of being dropped. Reuse existing border normalization as the SVG stroke source while preserving closed polygon and closed filled path behavior.

**Tech Stack:** Node.js ESM, binary `.sketch` zip fixtures, PixelRosetta Sketch importer, `node:test`, static HTML preview renderer.

---

### Task 1: Add RED Tests For Open Vector Paths

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add an open vector line fixture**

Add this helper near `polygonShapeLayer()` in `tests/helpers/sketch-archive.js`:

```js
function openLinePathLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'open-line-path',
    name: 'Open Line Path',
    frame: { x: 1280, y: 704, width: 96, height: 48 },
    style: {
      borders: [
        {
          isEnabled: true,
          thickness: 4,
          color: { red: 0.961, green: 0.62, blue: 0.043, alpha: 1 },
          style: { lineCapStyle: 1 }
        }
      ]
    },
    layers: [
      {
        _class: 'shapePath',
        do_objectID: 'open-line-path-shape',
        name: 'Open Line Path Shape',
        isClosed: false,
        points: [
          { point: '{0, 0.5}', hasCurveFrom: false, hasCurveTo: false },
          { point: '{1, 0.5}', hasCurveFrom: false, hasCurveTo: false }
        ],
        layers: []
      }
    ]
  };
}
```

Add `includeOpenLinePath = false` to the `sketchPage()` options object and push the fixture near the polygon fixture:

```js
  if (includeOpenLinePath) {
    artboardLayers.push(openLinePathLayer());
  }
```

Export this archive helper near `sketchArchiveWithPolygonShape()`:

```js
export function sketchArchiveWithOpenLinePath() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeOpenLinePath: true }))]
  ], 8);
}
```

- [x] **Step 2: Add the importer assertion**

Import `sketchArchiveWithOpenLinePath` in `tests/sketch.test.js`, then add this test after the polygon path test:

```js
test('preserves open vector path commands from binary .sketch archives', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-open-path-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOpenLinePath());

  const ast = await parseDesignFile(sketchPath);
  const line = ast.root.children.find((child) => child.sourceId === 'open-line-path');

  assert.equal(line.type, 'shape');
  assert.equal(line.shape, 'path');
  assert.deepEqual(line.path, {
    type: 'path',
    closed: false,
    commands: [
      { type: 'M', x: 0, y: 0.5 },
      { type: 'L', x: 1, y: 0.5 }
    ]
  });
  assert.deepEqual(line.styles.borders, [
    { color: '#f59e0b', width: 4, lineCap: 'round' }
  ]);
});
```

- [x] **Step 3: Add the preview assertion**

Import `sketchArchiveWithOpenLinePath` in `tests/preview.test.js`, then add this test after the polygon preview test:

```js
test('renderHtmlPreview renders Sketch open vector paths as stroked SVG paths', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-open-path-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithOpenLinePath());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /<svg class="pr-node pr-shape"[^>]*data-source="open-line-path"[^>]*viewBox="0 0 1 1"/);
  assert.match(html, /<path d="M 0 0.5 L 1 0.5" fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/);
});
```

- [x] **Step 4: Run RED tests and confirm failure**

Run:

```bash
pnpm test
```

Expected: the new tests fail because open Sketch paths are currently dropped by `shapePath()`.

### Task 2: Preserve Open Path Commands

**Files:**
- Modify: `src/importers/sketch.js`

- [ ] **Step 1: Replace closed-only path command helper**

Replace `cubicPathCommands(points)` with:

```js
function pathCommands(points, closed) {
  const commands = [{ type: 'M', ...points[0].point }];
  const segmentCount = closed ? points.length : points.length - 1;

  for (let index = 0; index < segmentCount; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    if (current.hasCurveTo || next.hasCurveFrom) {
      const firstControl = current.curveTo ?? current.point;
      const secondControl = next.curveFrom ?? next.point;
      commands.push({
        type: 'C',
        x1: firstControl.x,
        y1: firstControl.y,
        x2: secondControl.x,
        y2: secondControl.y,
        x: next.point.x,
        y: next.point.y
      });
    } else {
      commands.push({ type: 'L', ...next.point });
    }
  }

  if (closed) {
    commands.push({ type: 'Z' });
  }
  return commands;
}
```

- [ ] **Step 2: Allow open shape paths**

Replace the start and command branch inside `shapePath(layer)` with:

```js
  if (!pathLayer) {
    return undefined;
  }
  const closed = pathLayer.isClosed !== false;
```

Use `closed` in the curve branch:

```js
      closed,
      commands: pathCommands(parsedPoints, closed)
```

Before the polygon branch, add:

```js
  if (!closed) {
    if (parsedPoints.length < 2) {
      return undefined;
    }
    return {
      type: 'path',
      closed: false,
      commands: pathCommands(parsedPoints, false)
    };
  }
```

- [ ] **Step 3: Run tests**

Run:

```bash
pnpm test
```

Expected: importer open path assertion passes; preview assertion may still fail until Task 3.

### Task 3: Render Open Paths As SVG Strokes

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `README.md`

- [ ] **Step 1: Add SVG path stroke helpers**

Add these helpers after `svgPathFill(node)`:

```js
function svgPathStroke(node) {
  return node.styles?.borders?.[0];
}

function svgPathAttributes(node) {
  const stroke = svgPathStroke(node);
  const fill = node.path?.closed === false ? 'none' : svgPathFill(node);
  const attributes = [`fill="${escapeHtml(fill)}"`];
  if (stroke) {
    attributes.push(`stroke="${escapeHtml(stroke.color)}"`);
    attributes.push(`stroke-width="${escapeHtml(stroke.width)}"`);
    if (stroke.lineCap) {
      attributes.push(`stroke-linecap="${escapeHtml(stroke.lineCap)}"`);
    }
    if (stroke.lineJoin) {
      attributes.push(`stroke-linejoin="${escapeHtml(stroke.lineJoin)}"`);
    }
  }
  return attributes.join(' ');
}
```

- [ ] **Step 2: Use SVG path attributes in `renderNode()`**

Replace the path render string with:

```js
      return `<svg class="pr-node pr-shape" data-source="${sourceId}" viewBox="0 0 1 1" preserveAspectRatio="none" style="${svgShapeStyle(node)}"><path d="${escapeHtml(svgPathD(node.path))}" ${svgPathAttributes(node)} /></svg>`;
```

- [ ] **Step 3: Document open vector path support**

Change the vector path bullet in `README.md` to:

```markdown
  - supported `shapeGroup` vector paths preserve simple closed straight paths as
    polygon clips, simple closed Bezier paths as SVG paths, and simple open
    stroked paths as SVG paths in the static preview.
```

- [ ] **Step 4: Run full tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

### Task 4: Verify And Keep Plan State Current

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-open-vector-path-fidelity.md`

- [ ] **Step 1: Run syntax checks**

Run:

```bash
node --check src/importers/sketch.js
node --check src/render/html-preview.js
node --check tests/helpers/sketch-archive.js
node --check tests/sketch.test.js
node --check tests/preview.test.js
```

Expected: every command exits 0.

- [ ] **Step 2: Run full regression tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

- [ ] **Step 3: Confirm plan checkboxes are current**

Run:

```bash
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-open-vector-path-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked items remain after implementation and verification are complete.

- [ ] **Step 4: Confirm worktree without committing**

Run:

```bash
git status --short
```

Expected: local changes are present, with no commit or push performed.
