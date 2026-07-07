# PixelRosetta v10.3 Sketch Layout Hints Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve Sketch source fidelity by preserving layout constraint and stack-layout hints in parser/export artifacts with diagnostics for unsupported layout facts.

**Architecture:** Add optional `layoutHints` to normalized Sketch AST nodes and Page Spec layout nodes. The importer decodes `resizingConstraint` bitmasks and simple Sketch-like stack layout fields, while recording diagnostics for layout objects it cannot normalize. No generated project files or target-project writes are changed.

**Tech Stack:** Node.js 22, ESM JavaScript, dependency-light Sketch zip importer, Agent Page Spec export pipeline, Node built-in test runner, no dependency installation, no target-project execution.

## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.3 Sketch layout hints with decoded resizing constraints, simple
stack layout metadata, unsupported-layout diagnostics, Page Spec `layoutHints`,
README documentation, and focused/full verification.

Verification completed:

- `pnpm exec node --test tests/sketch.test.js` first failed on missing `layoutHints`, as expected.
- `pnpm exec node --test tests/sketch.test.js tests/vue-codegen.test.js` passed 58/58.
- `pnpm test` passed 335/335.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, importer/export code, validators, and existing guarded safety code.

## Global Constraints

- v10.3 changes parser/export artifacts only.
- v10.3 must not write target-project files, install dependencies, run package managers, run Vite, or execute target project code.
- v10.3 must preserve existing Sketch parser behavior for gradients, masks, symbols, text, assets, shadows, blur, and paint order.
- `layoutHints` is optional and must not become a required Page Spec field.

---

## File Structure

- Modify `tests/helpers/sketch-archive.js`: add `sketchArchiveWithLayoutHints()` fixture.
- Modify `tests/sketch.test.js`: add AST and Page Spec layout-hint tests.
- Modify `src/importers/sketch.js`: decode `resizingConstraint`, normalize simple stack layout hints, and emit unsupported-layout diagnostics.
- Modify `src/core/pipeline.js`: copy `node.layoutHints` to Page Spec layout nodes.
- Modify `README.md`: document v10.3 parser/export-only source fidelity.
- Modify this plan: implementation status and completed checkboxes.

---

### Task 1: Sketch Layout Hint Fixture And Failing Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`

**Interfaces:**
- Produces:
  - `sketchArchiveWithLayoutHints(): Buffer`
  - AST node `layoutHints.constraints`
  - AST node `layoutHints.autoLayout`
  - importer diagnostic `importer.sketch.layoutUnsupported`

- [x] **Step 1: Add fixture helper**

In `tests/helpers/sketch-archive.js`, add a `layoutHintsGroupLayer()` helper:

```js
function layoutHintsGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'layout-hints-stack',
    name: 'Layout Hints Stack',
    frame: { x: 96, y: 320, width: 360, height: 88 },
    resizingConstraint: 1 | 4 | 8,
    layout: {
      _class: 'MSImmutableStackLayout',
      axis: 0,
      spacing: 12,
      padding: { top: 8, right: 16, bottom: 8, left: 16 },
      alignment: 1
    },
    layers: [
      {
        _class: 'text',
        do_objectID: 'layout-hints-title',
        name: 'Layout Hints Title',
        frame: { x: 16, y: 8, width: 140, height: 24 },
        resizingConstraint: 1 | 2 | 8,
        attributedString: {
          string: 'Flexible',
          attributes: [
            {
              location: 0,
              length: 8,
              attributes: {
                MSAttributedStringFontAttribute: {
                  attributes: { name: 'Inter-Medium', size: 18 }
                },
                paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
                MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
              }
            }
          ]
        },
        layers: []
      },
      {
        _class: 'group',
        do_objectID: 'unsupported-layout-panel',
        name: 'Unsupported Layout Panel',
        frame: { x: 168, y: 8, width: 160, height: 56 },
        layout: { _class: 'MSImmutableUnknownLayout', isEnabled: true },
        layers: []
      }
    ]
  };
}
```

Extend `sketchPage(...)` with `includeLayoutHints = false` and push `layoutHintsGroupLayer()` when true.

Export:

```js
export function sketchArchiveWithLayoutHints() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeLayoutHints: true }))]
  ], 8);
}
```

- [x] **Step 2: Add failing Sketch tests**

In `tests/sketch.test.js`, add `sketchArchiveWithLayoutHints` to the import list and append:

```js
test('preserves Sketch layout constraints and stack layout hints', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-layout-hints-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithLayoutHints());

  const ast = await parseDesignFile(sketchPath);
  const stack = ast.root.children.find((child) => child.sourceId === 'layout-hints-stack');
  const title = stack.children.find((child) => child.sourceId === 'layout-hints-title');

  assert.deepEqual(stack.layoutHints.constraints.fixed, {
    left: true,
    width: false,
    right: true,
    top: true,
    height: false,
    bottom: false
  });
  assert.deepEqual(stack.layoutHints.autoLayout, {
    mode: 'stack',
    axis: 'horizontal',
    spacing: 12,
    padding: { top: 8, right: 16, bottom: 8, left: 16 },
    alignment: 'center'
  });
  assert.equal(title.layoutHints.constraints.fixed.width, true);
  assert.ok(ast.diagnostics.some((diagnostic) => (
    diagnostic.code === 'importer.sketch.layoutUnsupported' &&
    diagnostic.sourceLayerIds.includes('unsupported-layout-panel')
  )));
});

test('exports Sketch layout hints into Page Spec layout nodes', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-page-spec-layout-hints-'));
  const sketchPath = join(outDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithLayoutHints());

  const spec = await exportPageSpec(sketchPath, { profile: 'default', assetOutDir: outDir });
  const stack = spec.layoutTree.children.find((child) => child.sourceLayerIds.includes('layout-hints-stack'));

  assert.equal(stack.layoutHints.autoLayout.axis, 'horizontal');
  assert.equal(stack.layoutHints.constraints.fixed.right, true);
  assert.ok(spec.diagnostics.some((diagnostic) => diagnostic.code === 'importer.sketch.layoutUnsupported'));
});
```

- [x] **Step 3: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/sketch.test.js
```

Expected: FAIL because `layoutHints` and unsupported layout diagnostics are not implemented.

- [x] **Step 4: Commit failing tests**

Do not commit failing tests separately. Continue directly to Task 2.

---

### Task 2: Importer Layout Hint Decoding

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/helpers/sketch-archive.js`

**Interfaces:**
- Consumes:
  - `layer.resizingConstraint`
  - `layer.layout`
- Produces:
  - `node.layoutHints.constraints.raw`
  - `node.layoutHints.constraints.fixed`
  - `node.layoutHints.autoLayout`
  - diagnostics pushed into archive AST

- [x] **Step 1: Implement layout hint helpers**

In `src/importers/sketch.js`, add:

```js
function fixedConstraints(mask) {
  if (typeof mask !== 'number') {
    return undefined;
  }
  return {
    raw: mask,
    fixed: {
      left: Boolean(mask & 1),
      width: Boolean(mask & 2),
      right: Boolean(mask & 4),
      top: Boolean(mask & 8),
      height: Boolean(mask & 16),
      bottom: Boolean(mask & 32)
    }
  };
}

function stackAxis(value) {
  if (value === 0 || value === 'horizontal') {
    return 'horizontal';
  }
  if (value === 1 || value === 'vertical') {
    return 'vertical';
  }
  return undefined;
}

function stackAlignment(value) {
  if (value === 0 || value === 'start') {
    return 'start';
  }
  if (value === 1 || value === 'center') {
    return 'center';
  }
  if (value === 2 || value === 'end') {
    return 'end';
  }
  return undefined;
}

function stackLayout(layout) {
  if (!layout || typeof layout !== 'object') {
    return undefined;
  }
  const axis = stackAxis(layout.axis ?? layout.direction);
  if (!axis) {
    return undefined;
  }
  return {
    mode: 'stack',
    axis,
    spacing: layout.spacing ?? layout.gap ?? 0,
    padding: layout.padding ?? {
      top: layout.paddingTop ?? 0,
      right: layout.paddingRight ?? 0,
      bottom: layout.paddingBottom ?? 0,
      left: layout.paddingLeft ?? 0
    },
    alignment: stackAlignment(layout.alignment) ?? 'start'
  };
}

function layoutHints(layer, context = {}) {
  const hints = {};
  const constraints = fixedConstraints(layer.resizingConstraint);
  const autoLayout = stackLayout(layer.layout ?? layer.groupLayout ?? layer.flow?.layout);
  if (constraints) {
    hints.constraints = constraints;
  }
  if (autoLayout) {
    hints.autoLayout = autoLayout;
  } else if (layer.layout && layer.layout.isEnabled !== false) {
    context.diagnostics?.push({
      code: 'importer.sketch.layoutUnsupported',
      severity: 'warning',
      message: `Sketch layout for layer "${layer.name ?? layer.do_objectID}" is not supported yet`,
      path: layer.do_objectID,
      sourceLayerIds: [layer.do_objectID]
    });
  }
  return Object.keys(hints).length > 0 ? hints : undefined;
}
```

- [x] **Step 2: Attach layout hints to converted nodes**

Inside `convertLayer`, after `base` is created, add:

```js
const hints = layoutHints(layer, context);
if (hints) {
  base.layoutHints = hints;
}
```

In `readSketchArchive`, initialize diagnostics and pass them through context:

```js
const diagnostics = [];
const root = convertLayer(artboard, { x: 0, y: 0 }, 0, { symbolMasters, diagnostics });
```

Return `diagnostics` instead of `[]`.

- [x] **Step 3: Run focused tests**

Run:

```bash
pnpm exec node --test tests/sketch.test.js
```

Expected: AST layout-hint test passes, Page Spec export test still fails until Task 3.

- [x] **Step 4: Commit**

```bash
git add src/importers/sketch.js tests/helpers/sketch-archive.js tests/sketch.test.js
git commit -m "feat: preserve Sketch layout hints"
```

---

### Task 3: Page Spec Layout Hint Export

**Files:**
- Modify: `src/core/pipeline.js`
- Modify: `tests/sketch.test.js`
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-05-pixelrosetta-v10-3-sketch-layout-hints.md`

**Interfaces:**
- Consumes:
  - normalized AST `node.layoutHints`
- Produces:
  - Page Spec `layoutTree.*.layoutHints`

- [x] **Step 1: Copy layout hints into Page Spec layout nodes**

In `src/core/pipeline.js`, update `toLayoutNode(node)`:

```js
layoutHints: node.layoutHints,
```

Use a conditional property if preferred:

```js
...(node.layoutHints ? { layoutHints: node.layoutHints } : {}),
```

- [x] **Step 2: Run focused tests**

Run:

```bash
pnpm exec node --test tests/sketch.test.js
```

Expected: PASS.

- [x] **Step 3: Update README docs test coverage**

In `README.md`, add after v10.2:

```md
### v10.3 Sketch Layout Hints

v10.3 preserves optional Sketch layout facts in parser and Page Spec artifacts.
Binary `.sketch` imports can now include `layoutHints` for resizing constraints
and simple stack layout metadata. Unsupported Sketch layout objects produce
explicit diagnostics instead of silent confidence.

This is parser/export-only source fidelity work. It does not apply project
changes, install packages, or run target project code.
```

In `tests/vue-codegen.test.js`, extend the README test:

```js
assert.match(readme, /v10\.3 Sketch Layout Hints/);
assert.match(readme, /layoutHints/);
assert.match(readme, /parser\/export-only/i);
```

- [x] **Step 4: Run docs and focused tests**

Run:

```bash
pnpm exec node --test tests/sketch.test.js tests/vue-codegen.test.js
```

Expected: PASS.

- [x] **Step 5: Run final verification**

Run:

```bash
pnpm test
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|layoutHints|layoutUnsupported" src tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v10-3-sketch-layout-hints.md
```

Expected: tests pass; diff check clean; safety scans only hit validators, tests, docs, importer/export layout-hint code, and existing guarded safety code.

- [x] **Step 6: Update implementation status**

Add near the top of this plan:

```md
## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.3 Sketch layout hints with decoded resizing constraints, simple
stack layout metadata, unsupported-layout diagnostics, Page Spec `layoutHints`,
README documentation, and focused/full verification.

Verification completed:

- `pnpm exec node --test tests/sketch.test.js tests/vue-codegen.test.js` passed.
- `pnpm test` passed.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, importer/export code, and existing guarded safety code.
```

- [x] **Step 7: Commit**

```bash
git add src/core/pipeline.js README.md tests/sketch.test.js tests/vue-codegen.test.js docs/superpowers/plans/2026-07-05-pixelrosetta-v10-3-sketch-layout-hints.md
git commit -m "docs: document Sketch layout hints"
```

---

## Self-Review Checklist

- v10.3 only changes parser/export artifacts.
- `layoutHints` is optional and source-traceable.
- Unsupported Sketch layout facts produce diagnostics.
- Existing Sketch fixture behavior remains backward compatible.
- No dependency installation, target execution, target-project writes, or new guarded write classes are introduced.
