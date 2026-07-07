# PixelRosetta v15 Production Noise Reduction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce false-positive production warnings on real Sketch files so agents can focus on actionable quality and component-mapping risks.

**Architecture:** Keep importer behavior factual and dependency-light: classify Sketch freeform layout as a supported layout hint instead of an unsupported layout. Then tighten Vue component-profile semantic input so hidden, empty, and decorative layout nodes do not enter component-library binding decisions.

**Tech Stack:** Node.js ESM, `node:test`, existing Sketch zip fixture helpers, Page Spec layout hints, Vue component binding reports.

## Global Constraints

- Do not add new runtime dependencies.
- Do not change Ant Design Vue or Vant adapter protocol in this phase.
- Do not commit or include `docs/公司app.sketch`; it remains a local real-file smoke input only.
- Preserve `sourceLayerIds` for every retained node and binding decision.
- Use TDD: write a failing test, run it red, implement minimally, run green.

---

### Task 1: Classify Sketch Freeform Layout

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `src/importers/sketch.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: Sketch layer `layout._class === 'MSImmutableFreeformGroupLayout'`.
- Produces: normalized node `layoutHints.layoutMode === 'freeform'` with no `importer.sketch.layoutUnsupported` diagnostic for freeform layout.

- [x] **Step 1: Write the failing test**

Add a `freeform-layout-panel` layer to `layoutHintsGroupLayer()`:

```js
{
  _class: 'group',
  do_objectID: 'freeform-layout-panel',
  name: 'Freeform Layout Panel',
  frame: { x: 168, y: 68, width: 160, height: 16 },
  layout: { _class: 'MSImmutableFreeformGroupLayout' },
  layers: []
}
```

Extend `preserves Sketch layout constraints and stack layout hints`:

```js
const freeform = stack.children.find((child) => child.sourceId === 'freeform-layout-panel');
assert.equal(freeform.layoutHints.layoutMode, 'freeform');
assert.equal(ast.diagnostics.some((diagnostic) => (
  diagnostic.code === 'importer.sketch.layoutUnsupported' &&
  diagnostic.sourceLayerIds.includes('freeform-layout-panel')
)), false);
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/sketch.test.js`

Expected: FAIL because freeform layout currently emits no `layoutMode` hint.

- [x] **Step 3: Implement minimal importer support**

In `src/importers/sketch.js`, add:

```js
function freeformLayout(layout) {
  return layout?._class === 'MSImmutableFreeformGroupLayout'
    ? { layoutMode: 'freeform' }
    : null;
}
```

Then in `layoutHints()`, merge the returned hint before the unsupported diagnostic branch:

```js
const freeform = freeformLayout(layout);
if (freeform) {
  Object.assign(hints, freeform);
}
```

Change the unsupported branch to only run when neither stack nor freeform was recognized.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/sketch.test.js`

Expected: PASS.

---

### Task 2: Filter Decorative Semantic Binding Noise

**Files:**
- Modify: `tests/component-binding.test.js`
- Modify: `src/codegen/binding/semantic.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: `semanticTreeFromPageSpec(spec, { filterNoise: true })`.
- Produces: semantic nodes that skip hidden layout nodes, empty non-visual containers, and decorative shape/vector leaves while preserving text, image, icon-like, button-like, and card-like candidates.

- [x] **Step 1: Write the failing test**

Extend the semantic filtering test with hidden and decorative nodes:

```js
{
  id: 'layout-hidden-panel',
  sourceLayerIds: ['hidden-panel'],
  type: 'group',
  name: 'Hidden Panel',
  visible: false,
  geometry: { x: 0, y: 0, width: 120, height: 40 },
  styles: { fills: ['#fff'] },
  children: []
},
{
  id: 'layout-decorative-shape',
  sourceLayerIds: ['decorative-shape'],
  type: 'shape',
  name: '形状结合',
  geometry: { x: 0, y: 48, width: 18, height: 18 },
  styles: { fills: ['#1677ff'] },
  shape: 'shape',
  children: []
},
{
  id: 'layout-empty-wrapper',
  sourceLayerIds: ['empty-wrapper'],
  type: 'group',
  name: '编组 30备份',
  geometry: { x: 0, y: 72, width: 24, height: 24 },
  styles: {},
  children: []
}
```

Assert:

```js
assert.equal(filtered.some((node) => node.sourceLayerIds.includes('hidden-panel')), false);
assert.equal(filtered.some((node) => node.sourceLayerIds.includes('decorative-shape')), false);
assert.equal(filtered.some((node) => node.sourceLayerIds.includes('empty-wrapper')), false);
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/component-binding.test.js`

Expected: FAIL because current filtering only removes some raw vector/path leaves.

- [x] **Step 3: Implement minimal semantic filtering**

In `src/codegen/binding/semantic.js`, add a `shouldSkipForBinding(node)` predicate used when `filterNoise === true`:

```js
function isDecorativeLeaf(node) {
  if ((node.children ?? []).length > 0 || node.text || node.asset || isIconLike(node)) {
    return false;
  }
  return node.type === 'shape' || isRawVectorNoise(node);
}

function isEmptyContainer(node) {
  if ((node.children ?? []).length > 0 || node.text || node.asset || isIconLike(node)) {
    return false;
  }
  const styles = node.styles ?? {};
  return !styles.fills?.length && !styles.borders?.length && !styles.shadows?.length && !styles.innerShadows?.length;
}

function shouldSkipForBinding(node) {
  return node.visible === false || isDecorativeLeaf(node) || isEmptyContainer(node);
}
```

Use `shouldSkipForBinding` in `semanticTreeFromPageSpec()` when `filterNoise` is enabled.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/component-binding.test.js`

Expected: PASS.

---

### Task 3: Suppress Decorative Page Spec Mapping Warnings

**Files:**
- Modify: `tests/pipeline.test.js`
- Modify: `src/core/pipeline.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: Page Spec component mapping diagnostics from `exportPageSpec()`.
- Produces: no `mapping.unmapped` warning for decorative shape/vector leaf nodes that are still preserved in the traceable layout tree.

- [x] **Step 1: Write the failing test**

Add an inline normalized fixture with a decorative shape leaf and assert export keeps the layer but does not emit a mapping warning for it:

```js
assert.ok(findBySourceId(spec.layoutTree, 'decorative-shape'));
assert.equal(spec.diagnostics.some((diagnostic) => (
  diagnostic.code === 'mapping.unmapped' &&
  diagnostic.sourceLayerIds.includes('decorative-shape')
)), false);
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/pipeline.test.js`

Expected: FAIL because decorative shape leaves currently emit `mapping.unmapped`.

- [x] **Step 3: Implement minimal diagnostic suppression**

In `src/core/pipeline.js`, add a decorative mapping predicate:

```js
function isDecorativeMappingLeaf(node) {
  return (node.children ?? []).length === 0 &&
    !node.text &&
    !node.asset &&
    (node.type === 'shape' || /^(vector|path|shape|路径|形状|形状结合)$/i.test(node.name ?? ''));
}
```

Use it in `unmappedComponentNode()` so decorative leaves still return traceable `Unmapped` component nodes but do not add warning diagnostics.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/pipeline.test.js`

Expected: PASS.

---

### Task 4: Real Sketch Smoke And Documentation

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-07-pixelrosetta-v15-production-noise-reduction.md`

**Interfaces:**
- Consumes: local smoke input `docs/公司app.sketch` when present.
- Produces: updated plan status and documented production-readiness caveat.

- [x] **Step 1: Run focused verification**

Run:

```bash
node --test tests/sketch.test.js tests/component-binding.test.js
```

Expected: PASS.

- [x] **Step 2: Run real Sketch smoke**

Run:

```bash
node src/cli.js generate docs/公司app.sketch --target vue --profile default --vue-profile component --integration-pack --out /private/tmp/pixelrosetta-company-smoke-v15
```

Expected: exit 0. `generation-report.json` should have fewer importer layout warnings than the previous 373 warning baseline, and `component-bindings-report.json.summary.total` should be lower than the previous 507 binding-decision baseline.

- [x] **Step 3: Run full verification**

Run:

```bash
pnpm test
pnpm run smoke:agent
node scripts/smoke-corpus.mjs
git diff --check HEAD
```

Expected: all exit 0.

- [x] **Step 4: Mark this plan complete**

Update this file's checkboxes for completed steps after verification.
