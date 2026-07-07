# PixelRosetta v14 Real Sketch Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve PixelRosetta behavior on real designer Sketch files like `docs/公司app.sketch` without broadening component-library adapter scope.

**Architecture:** Keep the Sketch importer as the source-of-truth reader, add factual multi-page/artboard metadata, then apply conservative Page Spec post-processing at the pipeline boundary. Vue component binding should receive fewer low-value nodes by filtering generated semantic candidates, while assets expose enough size metadata for agents to decide whether large originals need resize/compression.

**Tech Stack:** Node.js ESM, `node:test`, existing Sketch zip fixture helpers, Page Spec JSON artifacts, Vue codegen reports.

## Global Constraints

- Do not execute Sketch or project code while inspecting design files.
- Do not change Ant Design Vue or Vant adapter protocol in this phase.
- Preserve `sourceLayerIds` traceability when compacting or filtering nodes.
- Default output must remain backward-compatible for existing tests unless a new option is explicitly enabled.
- Use TDD for importer, pipeline, semantic, and asset-report behavior changes.

---

### Task 1: Multi-Page And Artboard Inspect Metadata

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `src/importers/sketch.js`
- Modify: `src/core/pipeline.js`

**Interfaces:**
- Consumes: `parseDesignFile(filePath)`, `inspectDesignFile(filePath)`.
- Produces: optional `design.pages` array and `inspectDesignFile(...).pages` containing every Sketch page with nested `artboards`.

- [x] **Step 1: Write the failing test**

Add a Sketch helper exporting a document with two pages and multiple artboards, then assert `inspectDesignFile()` reports both pages and their artboards while `parseDesignFile()` still defaults to the first artboard.

```js
test('inspectDesignFile reports all Sketch pages and artboards', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-sketch-artboards-'));
  const sketchPath = join(outDir, 'multi.sketch');
  await writeFile(sketchPath, sketchArchiveWithMultipleArtboards());

  const summary = await inspectDesignFile(sketchPath);
  const ast = await parseDesignFile(sketchPath);

  assert.equal(ast.root.sourceId, 'artboard-home');
  assert.deepEqual(summary.pages.map((page) => page.name), ['Home Page', 'Settings Page']);
  assert.deepEqual(summary.pages[0].artboards.map((artboard) => artboard.name), ['Home', 'Login']);
  assert.deepEqual(summary.pages[1].artboards.map((artboard) => artboard.name), ['Settings']);
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/sketch.test.js`

Expected: FAIL because `sketchArchiveWithMultipleArtboards` and/or `summary.pages[].artboards` are missing.

- [x] **Step 3: Implement metadata collection**

In `src/importers/sketch.js`, collect all page refs and artboard frames without changing default root selection:

```js
function documentPagesMetadata(document, entries) {
  return (document.pages ?? []).map((pageRef) => {
    const ref = pageRef?._ref;
    const entry = ref ? entries.get(pageEntryName(ref)) : null;
    const page = entry ? JSON.parse(entry.toString('utf8')) : null;
    return {
      id: page?.do_objectID ?? ref?.split('/').pop(),
      name: page?.name ?? 'Sketch Page',
      artboards: (page?.layers ?? [])
        .filter((layer) => layer._class === 'artboard')
        .map((layer) => ({
          id: layer.do_objectID,
          name: layer.name ?? layer.do_objectID,
          x: layer.frame?.x ?? 0,
          y: layer.frame?.y ?? 0,
          width: layer.frame?.width ?? 0,
          height: layer.frame?.height ?? 0
        }))
    };
  });
}
```

Expose the array as `design.pages`, and have `inspectDesignFile()` prefer it over the legacy single-page summary.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/sketch.test.js`

Expected: PASS.

---

### Task 2: Conservative Page Spec Tree Compaction

**Files:**
- Modify: `tests/pipeline.test.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: `exportPageSpec(filePath, { compactLayoutTree: true })`.
- Produces: Page Spec layout tree with hidden nodes and empty transparent groups removed only when explicit option is enabled.

- [x] **Step 1: Write the failing test**

Create a normalized fixture inline in the test with hidden and empty groups. Export with `compactLayoutTree: true` and assert visual/text/asset nodes remain traceable.

```js
const spec = await exportPageSpec(fixturePath, { compactLayoutTree: true });
assert.equal(findBySourceId(spec.layoutTree, 'hidden-panel'), undefined);
assert.equal(findBySourceId(spec.layoutTree, 'empty-wrapper'), undefined);
assert.ok(findBySourceId(spec.layoutTree, 'button-label'));
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/pipeline.test.js`

Expected: FAIL because `compactLayoutTree` is ignored.

- [x] **Step 3: Implement explicit compaction**

Add `compactNormalizedNode(node)` in `src/core/pipeline.js` and call it only when `options.compactLayoutTree === true`.

Rules:
- Drop nodes with `visible === false`.
- Drop group/container nodes with no text, no asset, no shape, no visual styles, and no children after compaction.
- Flatten wrapper groups with exactly one child, no visual styles, no text, no asset, and no role hint by returning the child with merged `sourceLayerIds`.
- Preserve normal default behavior when the option is absent.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/pipeline.test.js`

Expected: PASS.

---

### Task 3: Binding Semantic Noise Filtering

**Files:**
- Modify: `tests/component-binding.test.js`
- Modify: `src/codegen/binding/semantic.js`
- Modify: `src/codegen/vue.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: `semanticTreeFromPageSpec(spec, { filterNoise: true })`.
- Produces: semantic candidates that exclude raw vector/path/slice internals while preserving icon-like groups as `role: icon`.

- [x] **Step 1: Write the failing test**

Add a Page Spec with `Vector`, `路径`, `slice`, and `vuesax/twotone/home-2` nodes. Assert filtered semantic nodes exclude raw vector/path noise and include one icon role for the named icon group.

```js
const semantic = semanticTreeFromPageSpec(spec, { filterNoise: true });
assert.equal(semantic.some((node) => node.sourceLayerIds.includes('raw-vector')), false);
assert.equal(semantic.find((node) => node.sourceLayerIds.includes('home-icon'))?.role, 'icon');
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/component-binding.test.js`

Expected: FAIL because semantic filtering is not implemented.

- [x] **Step 3: Implement semantic filtering**

In `semantic.js`, add:
- `isRawVectorNoise(node)` for names/classes like `Vector`, `路径`, `shapePath`, and zero-sized lines when they are leaf nodes.
- `isIconLike(node)` for names matching `vuesax/`, `home-2`, `calculator`, `wallet`, `calendar`, `chart`, `book`, `save`, `shopping-bag`, etc.
- `semanticTreeFromPageSpec(spec, { filterNoise })` filters noise and sets icon-like containers to `role: icon`.

Use `filterNoise: true` from Vue component profile only.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/component-binding.test.js`

Expected: PASS.

---

### Task 4: Asset Size Advisory Report

**Files:**
- Modify: `tests/vue-codegen.test.js`
- Modify: `src/codegen/vue.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: Page Spec `assets` and generated `generation-report.json`.
- Produces: `assetReport` with display dimensions, intrinsic dimensions, bytes when known, and advisory diagnostics for oversized bitmap assets.

- [x] **Step 1: Write the failing test**

Assert Vue generation report includes advisory entries for assets whose intrinsic dimensions are much larger than rendered dimensions.

```js
assert.equal(report.assetReport.oversized.length, 1);
assert.equal(report.assetReport.oversized[0].sourceLayerIds[0], 'hero-image');
assert.equal(report.assetReport.oversized[0].reason, 'intrinsic-display-ratio');
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/vue-codegen.test.js`

Expected: FAIL because `assetReport` is absent.

- [x] **Step 3: Implement report generation**

Build asset usage from `spec.layoutTree`, match by `asset.id`, and add `assetReport` to Vue generation report:

```js
{
  schemaVersion: 'pixelrosetta.asset-report.v1',
  assets: [...],
  oversized: [...]
}
```

Use advisory-only diagnostics; do not mutate files or resize assets.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/vue-codegen.test.js`

Expected: PASS.

---

### Task 5: Validation

**Files:**
- Modify: this plan file checkboxes as tasks complete.

**Interfaces:**
- Consumes: completed implementation.
- Produces: verified v14 state.

- [x] **Step 1: Run targeted tests**

Run:

```bash
node --test tests/sketch.test.js tests/pipeline.test.js tests/component-binding.test.js tests/vue-codegen.test.js
```

Expected: PASS.

- [x] **Step 2: Run full test suite**

Run:

```bash
pnpm test
```

Expected: PASS.

- [x] **Step 3: Run diff check**

Run:

```bash
git diff --check HEAD
```

Expected: no output and exit code 0.

## Validation Notes

- `docs/公司app.sketch` inspect now reports 2 pages:
  - `页面 1`: 6 artboards (`切图`, `登录备份切图`, `登录2备份`, `个人中心备份`, `首页备份`, `全部页面备份`)
  - `控件`: 0 artboards
- Real-file compaction check on `docs/公司app.sketch`:
  - Default layout nodes: 888
  - `compactLayoutTree: true` layout nodes: 610
  - Removed low-value layout nodes: 278
  - Diagnostics remain unchanged: 373
  - Asset count remains unchanged: 5
- `tests/golden-update.test.js` was made environment-stable: it now accepts both valid outcomes from `scripts/update-goldens.mjs`, either a real PNG update when a browser is available or a deterministic browser-unavailable skip.
- Targeted tests passed: `node --test tests/sketch.test.js tests/pipeline.test.js tests/component-binding.test.js tests/vue-codegen.test.js tests/golden-update.test.js`
- Full suite passed: `pnpm test` (`415/415`)
- Diff check passed: `git diff --check HEAD`
