# PixelRosetta Sketch Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current binary `.sketch` unsupported boundary with a dependency-free Sketch archive importer that can read a real Sketch zip structure and feed the existing Agent Page Spec pipeline.

**Architecture:** Add a small ZIP reader for the subset needed by Sketch archives, then translate `document.json` and `pages/*.json` into the existing normalized Design AST. Keep UI generation out of this phase; this phase makes `.sketch -> Design AST -> Page Spec` real and testable.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, Node `zlib` for deflated zip entries, no runtime dependencies.

---

## Current State

- [x] v1 Page Spec, normalized importer, mapping, CLI, MCP, token extraction, and validation are implemented.
- [x] `.sketch.json` normalized exports are accepted.
- [x] Binary `.sketch` archives are parsed instead of returning `importer.sketchBinaryUnsupported`.
- [x] Sketch document/page/layer JSON is converted into normalized Design AST.
- [x] CLI/MCP export works for `.sketch` archives.
- [x] README accurately describes supported `.sketch` archive scope.

---

## File Structure

- Create `src/importers/zip.js`: dependency-free ZIP central-directory reader supporting stored and deflated entries.
- Modify `src/importers/sketch.js`: read Sketch archives, load `document.json`, resolve `pages/*.json`, and convert supported layers.
- Modify `tests/sketch.test.js`: replace binary unsupported assertion with a real generated Sketch zip fixture test.
- Modify `README.md`: document real `.sketch` archive support scope and remaining limitations.
- Modify `src/types.d.ts`: add any public Sketch import diagnostics/types if needed.

---

### Task 1: ZIP Reader

**Files:**
- Create: `src/importers/zip.js`
- Modify: `tests/sketch.test.js`

- [x] **Step 1: Write the failing ZIP-backed Sketch test**

Add a test helper in `tests/sketch.test.js` that writes a minimal `.sketch` zip containing:

```text
document.json
pages/page-home.json
```

The test must call `parseDesignFile(sketchPath)` and expect importer `sketch`, page `page-home`, root `artboard-home`, and layer geometry preserved.

- [x] **Step 2: Run the Sketch test to verify RED**

Run:

```bash
node --test tests/sketch.test.js
```

Expected: fail because binary `.sketch` still returns unsupported diagnostics or no root.

- [x] **Step 3: Implement `readZipEntries(filePath)`**

Create `src/importers/zip.js` exporting:

```js
export async function readZipEntries(filePath) {
  // returns Map<string, Buffer>
}
```

Implementation requirements:
- read End of Central Directory signature `0x06054b50`
- read central directory records signature `0x02014b50`
- resolve local file header signature `0x04034b50`
- support compression method `0` stored
- support compression method `8` deflate via `inflateRawSync`
- return entry buffers keyed by normalized entry names

- [x] **Step 4: Run the Sketch test to verify GREEN for ZIP loading**

Run:

```bash
node --test tests/sketch.test.js
```

Expected: ZIP entries are readable and the test moves to Sketch JSON conversion assertions.

---

### Task 2: Sketch JSON to Design AST

**Files:**
- Modify: `src/importers/sketch.js`
- Modify: `tests/sketch.test.js`

- [x] **Step 1: Expand the failing Sketch fixture assertions**

The generated Sketch zip test must assert:

```js
assert.equal(ast.importer.name, 'sketch');
assert.equal(ast.page.id, 'page-home');
assert.equal(ast.root.sourceId, 'artboard-home');
assert.equal(ast.root.children[0].type, 'text');
assert.equal(ast.root.children[0].text.content, 'PixelRosetta');
assert.deepEqual(ast.root.children[1].geometry, { x: 96, y: 196, width: 168, height: 48 });
```

- [x] **Step 2: Run the Sketch test to verify RED**

Run:

```bash
node --test tests/sketch.test.js
```

Expected: fail because Sketch layer JSON is not converted.

- [x] **Step 3: Implement Sketch conversion**

In `src/importers/sketch.js`, convert:
- `document.json.pages[*]._ref` to `pages/<id>.json`
- page `_class: "page"` to normalized page metadata
- `artboard` to root frame
- `group` to normalized group
- `text` to normalized text with typography and fill color
- `shapeGroup` to normalized shape with fills, borders, shadows, and radius
- `bitmap` to normalized image asset reference

- [x] **Step 4: Run the Sketch test to verify GREEN**

Run:

```bash
node --test tests/sketch.test.js
```

Expected: Sketch archive parse assertions pass.

---

### Task 3: Pipeline, CLI, MCP Verification

**Files:**
- Modify: `tests/cli.test.js`
- Modify: `tests/mcp.test.js`
- Modify: `README.md`

- [x] **Step 1: Add CLI/MCP tests for `.sketch` archives**

Add tests proving:

```bash
node src/cli.js export <generated.sketch> --out <dir>
```

and `callPixelRosettaTool('export_page_spec', { designFile: sketchPath, outDir })` both write a valid `page-spec.json`.

- [x] **Step 2: Run tests to verify RED if integration is incomplete**

Run:

```bash
pnpm test
```

Expected: fail if CLI/MCP cannot route `.sketch` through the importer.

- [x] **Step 3: Fix CLI/MCP routing only if needed**

The core pipeline already routes `.sketch`; only adjust wrappers if tests expose a gap.

- [x] **Step 4: Update README**

Document:
- binary `.sketch` archives with `document.json` and `pages/*.json` are supported for a defined layer subset
- supported layer subset: artboard, group, text, shapeGroup, bitmap
- direct high-fidelity UI generation is still not part of this phase

- [x] **Step 5: Run full verification**

Run:

```bash
pnpm test
node --check tests/*.test.js src/**/*.js
```

Expected: all tests and syntax checks pass.
