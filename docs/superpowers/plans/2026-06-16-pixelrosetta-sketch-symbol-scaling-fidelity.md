# PixelRosetta Sketch Symbol Scaling Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve proportional geometry scaling when a local Sketch `symbolInstance` frame is larger than its `symbolMaster` frame.

**Architecture:** Extend the existing symbol-instance expansion path so cloned master layers can have local frames scaled before normal layer conversion runs. Keep this scoped to simple proportional frame scaling; downstream AST, Page Spec, and HTML preview continue to see ordinary group/text/shape nodes.

**Tech Stack:** Node.js ESM, binary `.sketch` zip fixtures, PixelRosetta Sketch importer, `node:test`, static HTML preview renderer.

---

### Task 1: Add RED Tests For Scaled Symbol Instances

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a scaled symbol instance fixture**

Add this helper after `symbolInstanceLayer()` in `tests/helpers/sketch-archive.js`:

```js
function scaledSymbolInstanceLayer() {
  return {
    _class: 'symbolInstance',
    do_objectID: 'feature-chip-scaled-instance',
    name: 'Feature Chip Scaled Instance',
    frame: { x: 1280, y: 584, width: 320, height: 88 },
    symbolID: 'feature-chip-symbol',
    overrideValues: [
      {
        _class: 'overrideValue',
        overrideName: 'feature-chip-label_stringValue',
        value: 'Scaled'
      }
    ],
    layers: []
  };
}
```

Add `includeScaledSymbolInstance = false` to the `sketchPage()` options object and push the fixture after the normal symbol instance:

```js
  if (includeScaledSymbolInstance) {
    artboardLayers.push(scaledSymbolInstanceLayer());
  }
```

Export this archive helper near `sketchArchiveWithSymbolInstance()`:

```js
export function sketchArchiveWithScaledSymbolInstance() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-home', 'pages/page-symbols']))],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeScaledSymbolInstance: true }))],
    ['pages/page-symbols.json', JSON.stringify(symbolsPage())]
  ], 8);
}
```

- [x] **Step 2: Add the importer assertion**

Import `sketchArchiveWithScaledSymbolInstance` in `tests/sketch.test.js`, then add this test after the existing symbol instance test:

```js
test('scales expanded Sketch symbol instance child geometry', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-symbol-scale-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithScaledSymbolInstance());

  const ast = await parseDesignFile(sketchPath);
  const instance = ast.root.children.find((child) => child.sourceId === 'feature-chip-scaled-instance');
  const bg = instance.children.find((child) => child.sourceId === 'feature-chip-scaled-instance:feature-chip-bg');
  const label = instance.children.find((child) => child.sourceId === 'feature-chip-scaled-instance:feature-chip-label');

  assert.deepEqual(instance.geometry, { x: 1280, y: 584, width: 320, height: 88 });
  assert.deepEqual(bg.geometry, { x: 1280, y: 584, width: 320, height: 88 });
  assert.equal(bg.styles.radius, 44);
  assert.equal(label.text.content, 'Scaled');
  assert.deepEqual(label.geometry, { x: 1312, y: 608, width: 256, height: 40 });
});
```

- [x] **Step 3: Add the preview assertion**

Import `sketchArchiveWithScaledSymbolInstance` in `tests/preview.test.js`, then add this test after the existing symbol preview test:

```js
test('renderHtmlPreview renders scaled Sketch symbol instance geometry', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-symbol-scale-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithScaledSymbolInstance());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="feature-chip-scaled-instance:feature-chip-bg"[^>]*left:1280px;top:584px;width:320px;height:88px/);
  assert.match(html, /data-source="feature-chip-scaled-instance:feature-chip-bg"[^>]*border-radius:44px/);
  assert.match(html, /data-source="feature-chip-scaled-instance:feature-chip-label"[^>]*left:1312px;top:608px;width:256px;height:40px/);
  assert.match(html, />Scaled<\/div>/);
});
```

- [x] **Step 4: Run RED tests and confirm failure**

Run:

```bash
pnpm test
```

Expected: the new tests fail because symbol children keep the master layer dimensions instead of scaling to the instance frame.

### Task 2: Scale Symbol Master Child Frames

**Files:**
- Modify: `src/importers/sketch.js`

- [x] **Step 1: Add proportional frame and radius helpers**

Add these helpers before `cloneSymbolLayer()`:

```js
function scaleFrame(frame, scaleX, scaleY) {
  if (!frame) {
    return frame;
  }
  return {
    ...frame,
    x: (frame.x ?? 0) * scaleX,
    y: (frame.y ?? 0) * scaleY,
    width: (frame.width ?? 0) * scaleX,
    height: (frame.height ?? 0) * scaleY
  };
}

function scaleRadius(value, scaleX, scaleY) {
  return typeof value === 'number' ? value * Math.min(scaleX, scaleY) : value;
}
```

- [x] **Step 2: Thread scale through symbol cloning**

Change `cloneSymbolLayer()` to accept scale values and scale local frames plus fixed radius:

```js
function cloneSymbolLayer(layer, instanceId, overrides, scaleX = 1, scaleY = 1) {
  const sourceId = layer.do_objectID ?? layer.name ?? 'layer';
  const cloned = {
    ...layer,
    do_objectID: `${instanceId}:${sourceId}`,
    frame: scaleFrame(layer.frame, scaleX, scaleY),
    fixedRadius: scaleRadius(layer.fixedRadius, scaleX, scaleY),
    layers: (layer.layers ?? []).map((child) => cloneSymbolLayer(child, instanceId, overrides, scaleX, scaleY))
  };
  const stringOverride = overrides.get(sourceId);
  if (layer._class === 'text' && typeof stringOverride === 'string') {
    cloned.attributedString = attributedStringWithText(layer.attributedString, stringOverride);
  }
  return cloned;
}
```

- [x] **Step 3: Compute scale in `symbolInstanceChildren()`**

Update `symbolInstanceChildren()`:

```js
  const masterWidth = master.frame?.width || geometry.width || 1;
  const masterHeight = master.frame?.height || geometry.height || 1;
  const scaleX = geometry.width / masterWidth;
  const scaleY = geometry.height / masterHeight;
```

And pass scale to cloning:

```js
    convertLayer(cloneSymbolLayer(child, instanceId, overrides, scaleX, scaleY), parentOffset, childIndex, context)
```

- [x] **Step 4: Run tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

### Task 3: Document Scaled Symbol Support

**Files:**
- Modify: `README.md`

- [x] **Step 1: Update the symbol support bullet**

Change the symbol bullet to:

```markdown
  - simple local symbol instances are expanded from symbol masters, including
    proportional instance scaling and text string overrides.
```

- [x] **Step 2: Run full tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

### Task 4: Verify And Keep Plan State Current

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-symbol-scaling-fidelity.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check src/importers/sketch.js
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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-symbol-scaling-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked items remain after implementation and verification are complete.

- [x] **Step 4: Confirm worktree without committing**

Run:

```bash
git status --short
```

Expected: local changes are present, with no commit or push performed.
