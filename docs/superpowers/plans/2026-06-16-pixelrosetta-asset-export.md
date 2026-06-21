# Sketch Bitmap Asset Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export bitmap image bytes embedded in `.sketch` archives so Page Spec assets and HTML previews reference real local files.

**Architecture:** The Sketch importer records each bitmap layer's ZIP entry alongside its public asset metadata. The core export pipeline optionally writes asset bytes into the caller's artifact directory and strips internal byte data from the public Page Spec. CLI and MCP export/preview commands pass their output directory as the asset output root.

**Tech Stack:** Node.js ESM, built-in `node:test`, dependency-free ZIP reader, existing PixelRosetta CLI/MCP pipeline.

---

## File Structure

- Modify `tests/helpers/sketch-archive.js`: add a deterministic bitmap fixture and `sketchArchiveWithBitmap()`.
- Modify `tests/cli.test.js`: assert CLI preview writes the bitmap under `assets/` and references it from HTML.
- Modify `tests/mcp.test.js`: assert MCP preview writes the bitmap under `assets/` and references it from HTML.
- Modify `tests/sketch.test.js`: assert parsed Sketch bitmap assets use public relative asset paths.
- Modify `src/importers/sketch.js`: carry bitmap source entry and byte data through internal asset records.
- Modify `src/core/pipeline.js`: write internal asset bytes when `assetOutDir` is supplied and return public-safe asset metadata.
- Modify `src/cli.js`: pass `assetOutDir` for `export` and `preview`.
- Modify `src/mcp/tools.js`: pass `assetOutDir` for `export_page_spec` and `render_ui_preview`.
- Modify this plan document after each phase so checkbox state matches reality.

---

### Task 1: Plan Tracking

**Files:**
- Create: `docs/superpowers/plans/2026-06-16-pixelrosetta-asset-export.md`

- [x] **Step 1: Create this asset export plan**

Add the plan file with scope limited to Sketch bitmap asset extraction, artifact writing, and preview references.

- [x] **Step 2: Mark completed steps during execution**

After each RED/GREEN/verification phase, update this file immediately instead of backfilling at the end.

### Task 2: Failing Tests

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/cli.test.js`
- Modify: `tests/mcp.test.js`

- [x] **Step 1: Add a bitmap fixture helper**

Add an exported `SKETCH_BITMAP_PNG` buffer and `sketchArchiveWithBitmap()` helper that includes:

```js
{
  _class: 'bitmap',
  do_objectID: 'logo-image',
  name: 'Logo',
  frame: { x: 96, y: 32, width: 64, height: 64 },
  image: { _ref: 'images/logo.png' },
  layers: []
}
```

The archive must include `images/logo.png` with `SKETCH_BITMAP_PNG` bytes.

- [x] **Step 2: Assert parsed asset metadata**

Add a `tests/sketch.test.js` case that parses `sketchArchiveWithBitmap()` and expects:

```js
assert.equal(ast.assets[0].path, 'assets/logo.png');
assert.equal(ast.assets[0].sourceLayerIds[0], 'logo-image');
```

- [x] **Step 3: Assert CLI preview asset writing**

Add a `tests/cli.test.js` case using `sketchArchiveWithBitmap()` that expects:

```js
assert.deepEqual(await readFile(join(outDir, 'assets/logo.png')), SKETCH_BITMAP_PNG);
assert.match(await readFile(output.previewPath, 'utf8'), /src="assets\/logo\.png"/);
```

- [x] **Step 4: Assert MCP preview asset writing**

Add a `tests/mcp.test.js` case using `sketchArchiveWithBitmap()` with the same file-byte and HTML `src` expectations.

- [x] **Step 5: Run RED verification**

Run:

```bash
pnpm test
```

Expected: FAIL because `.sketch` bitmap bytes are not currently extracted or written to the artifact directory.

### Task 3: Importer And Pipeline Implementation

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `src/core/pipeline.js`

- [x] **Step 1: Normalize bitmap asset paths**

For Sketch bitmap refs such as `images/logo.png`, use public Page Spec paths under `assets/`:

```js
path: `assets/${assetFileName(layer.image._ref)}`
```

The path must not become `images/logo.png.png`.

- [x] **Step 2: Preserve internal source bytes**

When collecting assets, attach non-public fields from the ZIP entry:

```js
sourceEntry: node.asset.sourceEntry,
bytes: entries.get(node.asset.sourceEntry)
```

- [x] **Step 3: Write asset bytes from the export pipeline**

When `exportPageSpec(filePath, { assetOutDir })` receives an asset output directory, write each asset with `bytes` to `join(assetOutDir, asset.path)` and create parent directories.

- [x] **Step 4: Strip internal fields from Page Spec**

Return only public fields (`id`, `type`, `path`, `width`, `height`, `hash`, `sourceLayerIds`) in `spec.assets`.

- [x] **Step 5: Run GREEN verification for affected tests**

Run:

```bash
pnpm test
```

Expected: PASS.

### Task 4: CLI And MCP Wiring

**Files:**
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`

- [x] **Step 1: Pass `assetOutDir` from CLI export**

Call:

```js
exportPageSpec(designFile, { profile, assetOutDir: outDir })
```

- [x] **Step 2: Pass `assetOutDir` from CLI preview**

Call:

```js
exportPageSpec(designFile, { profile, assetOutDir: outDir })
```

- [x] **Step 3: Pass `assetOutDir` from MCP export and preview tools**

Call:

```js
exportPageSpec(args.designFile, { profile: args.profile ?? 'default', assetOutDir: args.outDir })
```

- [x] **Step 4: Run integration tests**

Run:

```bash
pnpm test
```

Expected: PASS.

### Task 5: Final Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-asset-export.md`

- [x] **Step 1: Run syntax checks**

Run:

```bash
node --check tests/helpers/sketch-archive.js tests/mcp.test.js tests/sketch.test.js tests/cli.test.js src/cli.js src/mcp/tools.js src/importers/sketch.js src/core/pipeline.js src/render/html-preview.js
```

Expected: all files pass syntax checking.

- [x] **Step 2: Run full tests**

Run:

```bash
pnpm test
```

Expected: PASS.

- [x] **Step 3: Confirm this plan has no unchecked boxes**

Run:

```bash
rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-asset-export.md
```

Expected: no output.

### Task 6: Public API And README Sync

**Files:**
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-asset-export.md`

- [x] **Step 1: Add asset output typing**

Expose `assetOutDir?: string` on `ExportPageSpecOptions` and include `text`, `shape`, and `asset` on `LayoutNode` so declarations match the runtime preview contract.

- [x] **Step 2: Document exported assets**

Update README to state that `export` and `preview` write extractable Sketch bitmaps under `<out>/assets/`, and that programmatic callers pass `assetOutDir` when they want asset files written.
