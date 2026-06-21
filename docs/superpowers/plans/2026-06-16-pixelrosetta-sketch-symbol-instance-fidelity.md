# PixelRosetta Sketch Symbol Instance Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand simple Sketch `symbolInstance` layers from local `symbolMaster` definitions and preserve string overrides in the normalized AST and static HTML preview.

**Architecture:** Parse all referenced Sketch pages in a binary `.sketch` archive to collect local symbol masters by `symbolID`, then expand symbol instances into group nodes with cloned master children positioned at the instance frame. Apply `*_stringValue` overrides while cloning text layers so the downstream Page Spec and HTML preview receive ordinary group/text/shape nodes.

**Tech Stack:** Node.js ESM, binary `.sketch` zip fixtures, PixelRosetta Sketch importer, `node:test`, static HTML preview renderer.

---

### Task 1: Add RED Tests For Symbol Instances

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`

- [x] **Step 1: Add a symbol master and symbol instance fixture**

In `tests/helpers/sketch-archive.js`, update `sketchDocument()` so it accepts page references:

```js
function sketchDocument(pageRefs = ['pages/page-home']) {
  return {
    _class: 'document',
    pages: pageRefs.map((ref) => ({ _class: 'MSJSONFileReference', _ref: ref }))
  };
}
```

Add these helpers near the other layer fixture helpers:

```js
function symbolInstanceLayer() {
  return {
    _class: 'symbolInstance',
    do_objectID: 'feature-chip-instance',
    name: 'Feature Chip Instance',
    frame: { x: 1280, y: 520, width: 160, height: 44 },
    symbolID: 'feature-chip-symbol',
    overrideValues: [
      {
        _class: 'overrideValue',
        overrideName: 'feature-chip-label_stringValue',
        value: 'Synced'
      }
    ],
    layers: []
  };
}

function featureChipSymbolMaster() {
  return {
    _class: 'symbolMaster',
    do_objectID: 'feature-chip-master',
    symbolID: 'feature-chip-symbol',
    name: 'Feature Chip',
    frame: { x: 0, y: 0, width: 160, height: 44 },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'feature-chip-bg',
        name: 'Feature Chip Background',
        frame: { x: 0, y: 0, width: 160, height: 44 },
        fixedRadius: 22,
        style: {
          fills: [{ isEnabled: true, color: { red: 0.063, green: 0.725, blue: 0.506, alpha: 1 } }]
        },
        layers: []
      },
      {
        _class: 'text',
        do_objectID: 'feature-chip-label',
        name: 'Feature Chip Label',
        frame: { x: 16, y: 12, width: 128, height: 20 },
        attributedString: {
          string: 'Default',
          attributes: [
            {
              location: 0,
              length: 7,
              attributes: {
                MSAttributedStringFontAttribute: {
                  attributes: { name: 'Inter-SemiBold', size: 15 }
                },
                paragraphStyle: { minimumLineHeight: 20, maximumLineHeight: 20, alignment: 2 },
                MSAttributedStringColorAttribute: { red: 1, green: 1, blue: 1, alpha: 1 }
              }
            }
          ]
        },
        layers: []
      }
    ]
  };
}

function symbolsPage() {
  return {
    _class: 'page',
    do_objectID: 'page-symbols',
    name: 'Symbols',
    layers: [featureChipSymbolMaster()]
  };
}
```

Add `includeSymbolInstance = false` to the `sketchPage()` options object and push the fixture near other top-level artboard test layers:

```js
  if (includeSymbolInstance) {
    artboardLayers.push(symbolInstanceLayer());
  }
```

Export this archive helper near the other archive helpers:

```js
export function sketchArchiveWithSymbolInstance() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-home', 'pages/page-symbols']))],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeSymbolInstance: true }))],
    ['pages/page-symbols.json', JSON.stringify(symbolsPage())]
  ], 8);
}
```

- [x] **Step 2: Add the importer assertion**

Import `sketchArchiveWithSymbolInstance` in `tests/sketch.test.js`, then add this test near the other binary `.sketch` structure tests:

```js
test('expands local Sketch symbol instances with string overrides', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-symbol-instance-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithSymbolInstance());

  const ast = await parseDesignFile(sketchPath);
  const instance = ast.root.children.find((child) => child.sourceId === 'feature-chip-instance');
  const bg = instance.children.find((child) => child.sourceId === 'feature-chip-instance:feature-chip-bg');
  const label = instance.children.find((child) => child.sourceId === 'feature-chip-instance:feature-chip-label');

  assert.equal(instance.type, 'group');
  assert.equal(instance.roleHint, 'symbol');
  assert.deepEqual(instance.geometry, { x: 1280, y: 520, width: 160, height: 44 });
  assert.equal(bg.type, 'shape');
  assert.equal(bg.styles.fills[0], '#10b981');
  assert.equal(bg.styles.radius, 22);
  assert.deepEqual(bg.geometry, { x: 1280, y: 520, width: 160, height: 44 });
  assert.equal(label.type, 'text');
  assert.equal(label.text.content, 'Synced');
  assert.deepEqual(label.geometry, { x: 1296, y: 532, width: 128, height: 20 });
});
```

- [x] **Step 3: Add the preview assertion**

Import `sketchArchiveWithSymbolInstance` in `tests/preview.test.js`, then add this test near other preview rendering tests:

```js
test('renderHtmlPreview renders expanded Sketch symbol instances', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-preview-symbol-instance-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithSymbolInstance());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
  const html = renderHtmlPreview(spec);

  assert.match(html, /data-source="feature-chip-instance"/);
  assert.match(html, /data-source="feature-chip-instance:feature-chip-bg"/);
  assert.match(html, /background:#10b981/);
  assert.match(html, /border-radius:22px/);
  assert.match(html, /data-source="feature-chip-instance:feature-chip-label"/);
  assert.match(html, />Synced<\/div>/);
});
```

- [x] **Step 4: Run RED tests and confirm failure**

Run:

```bash
pnpm test
```

Expected: the new tests fail because `symbolInstance` currently falls back to an empty group and does not read symbol masters or overrides.

### Task 2: Expand Local Symbol Instances

**Files:**
- Modify: `src/importers/sketch.js`

- [x] **Step 1: Add page entry and symbol master collection helpers**

Add these helpers near `parseJsonEntry()`:

```js
function pageEntryName(ref) {
  return ref.endsWith('.json') ? ref : `${ref}.json`;
}

function collectSymbolMastersFromLayers(layers = [], symbolMasters = new Map()) {
  for (const layer of layers) {
    if (layer._class === 'symbolMaster' && layer.symbolID) {
      symbolMasters.set(layer.symbolID, layer);
    }
    collectSymbolMastersFromLayers(layer.layers ?? [], symbolMasters);
  }
  return symbolMasters;
}

function collectSymbolMasters(document, entries) {
  const symbolMasters = new Map();
  for (const pageRef of document.pages ?? []) {
    const ref = pageRef?._ref;
    if (!ref) {
      continue;
    }
    const entry = entries.get(pageEntryName(ref));
    if (!entry) {
      continue;
    }
    const page = JSON.parse(entry.toString('utf8'));
    collectSymbolMastersFromLayers(page.layers ?? [], symbolMasters);
  }
  return symbolMasters;
}
```

- [x] **Step 2: Add text override and cloning helpers**

Add these helpers before `convertLayer()`:

```js
function stringOverrides(layer) {
  const overrides = new Map();
  for (const override of layer.overrideValues ?? []) {
    if (typeof override.overrideName !== 'string' || !override.overrideName.endsWith('_stringValue')) {
      continue;
    }
    overrides.set(override.overrideName.slice(0, -'_stringValue'.length), String(override.value ?? ''));
  }
  return overrides;
}

function attributedStringWithText(attributedString, value) {
  const firstRange = attributedString?.attributes?.[0];
  return {
    ...(attributedString ?? {}),
    string: value,
    attributes: firstRange
      ? [
          {
            ...firstRange,
            location: 0,
            length: value.length
          }
        ]
      : []
  };
}

function cloneSymbolLayer(layer, instanceId, overrides) {
  const sourceId = layer.do_objectID ?? layer.name ?? 'layer';
  const cloned = {
    ...layer,
    do_objectID: `${instanceId}:${sourceId}`,
    layers: (layer.layers ?? []).map((child) => cloneSymbolLayer(child, instanceId, overrides))
  };
  const stringOverride = overrides.get(sourceId);
  if (layer._class === 'text' && typeof stringOverride === 'string') {
    cloned.attributedString = attributedStringWithText(layer.attributedString, stringOverride);
  }
  return cloned;
}

function symbolInstanceChildren(layer, geometry, context) {
  const master = context.symbolMasters?.get(layer.symbolID);
  if (!master) {
    return [];
  }
  const overrides = stringOverrides(layer);
  const instanceId = layer.do_objectID ?? layer.name ?? layer.symbolID;
  const parentOffset = {
    x: geometry.x - (master.frame?.x ?? 0),
    y: geometry.y - (master.frame?.y ?? 0)
  };
  return (master.layers ?? []).map((child, childIndex) => (
    convertLayer(cloneSymbolLayer(child, instanceId, overrides), parentOffset, childIndex, context)
  ));
}
```

- [x] **Step 3: Thread importer context through conversion**

Change the `convertLayer()` signature and child conversion:

```js
function convertLayer(layer, parentOffset = { x: 0, y: 0 }, index = 0, context = {}) {
```

```js
    children: (layer.layers ?? []).map((child, childIndex) => convertLayer(child, childOffset, childIndex, context))
```

Add this `symbolInstance` branch before the `group` branch:

```js
  if (layer._class === 'symbolInstance') {
    return {
      ...base,
      type: 'group',
      roleHint: 'symbol',
      styles: layerStyles(layer),
      children: symbolInstanceChildren(layer, geometry, context)
    };
  }
```

- [x] **Step 4: Collect symbol masters in `readSketchArchive()`**

Update the page entry construction and `convertLayer()` call:

```js
  const pageEntry = pageEntryName(pageRef);
```

```js
  const symbolMasters = collectSymbolMasters(document, entries);
  const root = convertLayer(artboard, { x: 0, y: 0 }, 0, { symbolMasters });
```

- [x] **Step 5: Run tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

### Task 3: Document Symbol Instance Support

**Files:**
- Modify: `README.md`

- [x] **Step 1: Update Sketch support list**

Change the supported layer subset bullet to include `symbolInstance`:

```markdown
  - supported binary `.sketch` layer subset: `artboard`, `group`, `text`,
    `shapeGroup`, `bitmap`, and `symbolInstance`.
```

Add this bullet near the paint-order and hierarchy bullets:

```markdown
  - simple local symbol instances are expanded from symbol masters, including
    text string overrides.
```

- [x] **Step 2: Run full tests**

Run:

```bash
pnpm test
```

Expected: all tests pass.

### Task 4: Verify And Keep Plan State Current

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-symbol-instance-fidelity.md`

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
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-16-pixelrosetta-sketch-symbol-instance-fidelity.md
rg -n -- "^- \[ \]" docs/superpowers/plans
```

Expected: no unchecked items remain after implementation and verification are complete.

- [x] **Step 4: Confirm worktree without committing**

Run:

```bash
git status --short
```

Expected: local changes are present, with no commit or push performed.
