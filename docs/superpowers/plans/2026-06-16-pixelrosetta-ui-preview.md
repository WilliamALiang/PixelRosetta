# PixelRosetta UI Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a static HTML preview artifact so `.sketch` and normalized design inputs can produce a visible UI preview from the Agent Page Spec.

**Architecture:** Preserve text, shape, and asset facts in `layoutTree`, then render an absolute-positioned HTML/CSS preview from the factual layout data. CLI and MCP expose a `preview`/`render_ui_preview` path that writes `page-spec.json`, `diagnostics.json`, and `preview.html` artifacts.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, no runtime dependencies.

---

## Current State

- [x] `.sketch` archives can be parsed into normalized Design AST.
- [x] `.sketch` and normalized inputs can export Agent Page Spec.
- [x] Page Spec preserves enough raw layout facts for text/shape/image preview rendering.
- [x] Static HTML preview renderer writes `preview.html`.
- [x] CLI can run `pixelrosetta preview <design-file> --out <dir>`.
- [x] MCP can run `render_ui_preview`.
- [x] README documents preview scope and limitations.

---

## File Structure

- Create `src/render/html-preview.js`: render Agent Page Spec to static HTML and write preview artifacts.
- Modify `src/core/pipeline.js`: include text, shape, and asset data in `layoutTree`.
- Modify `src/cli.js`: add `preview <design-file> --out <dir>`.
- Modify `src/mcp/tools.js`: add `render_ui_preview` tool.
- Modify `src/types.d.ts`: declare preview API and layout fact fields.
- Create `tests/preview.test.js`: renderer unit tests.
- Modify `tests/cli.test.js`: CLI preview integration test.
- Modify `tests/mcp.test.js`: MCP preview integration test.
- Modify `README.md`: document preview command and scope.

---

### Task 1: Renderer Contract

**Files:**
- Create: `tests/preview.test.js`
- Create: `src/render/html-preview.js`
- Modify: `src/core/pipeline.js`

- [x] **Step 1: Write the failing renderer test**

Create `tests/preview.test.js` with:

```js
const spec = await exportPageSpec(fixturePath, { adapter: 'html' });
const html = renderHtmlPreview(spec);
assert.match(html, /PixelRosetta/);
assert.match(html, /position:absolute;left:96px;top:196px;width:168px;height:48px/);
assert.match(html, /background:#2563eb/);
assert.match(html, /border-radius:8px/);
```

- [x] **Step 2: Run renderer test to verify RED**

Run:

```bash
node --test tests/preview.test.js
```

Expected: fail with module-not-found for `src/render/html-preview.js`.

- [x] **Step 3: Preserve layout facts and implement renderer**

Update `toLayoutNode` in `src/core/pipeline.js` to include:

```js
text: node.text,
shape: node.shape,
asset: node.asset
```

Create `src/render/html-preview.js` exporting:

```js
export function renderHtmlPreview(spec) {}
export async function writeHtmlPreview(spec, outDir) {}
```

Render a root canvas and flattened absolute child nodes using source geometry, fills, borders, shadows, radius, typography, opacity, and image asset references.

- [x] **Step 4: Run renderer test to verify GREEN**

Run:

```bash
node --test tests/preview.test.js
```

Expected: preview renderer assertions pass.

---

### Task 2: CLI Preview

**Files:**
- Modify: `src/cli.js`
- Modify: `tests/cli.test.js`

- [x] **Step 1: Write the failing CLI preview test**

Add a test that writes a minimal `.sketch` archive, runs:

```bash
node src/cli.js preview <home.sketch> --out <dir>
```

and asserts output contains `previewPath`, `pageSpecPath`, and that `preview.html` contains `PixelRosetta`.

- [x] **Step 2: Run CLI test to verify RED**

Run:

```bash
node --test tests/cli.test.js
```

Expected: fail because `preview` command is not implemented.

- [x] **Step 3: Implement CLI preview**

Add `previewCommand(args)` to `src/cli.js`:

```js
const spec = await exportPageSpec(designFile, { profile });
await writeJsonArtifact(pageSpecPath, spec);
await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
const preview = await writeHtmlPreview(spec, outDir);
printJson({ pageSpecPath, diagnosticsPath, previewPath: preview.previewPath, diagnostics: spec.diagnostics });
```

- [x] **Step 4: Run CLI test to verify GREEN**

Run:

```bash
node --test tests/cli.test.js
```

Expected: CLI preview test passes.

---

### Task 3: MCP Preview

**Files:**
- Modify: `src/mcp/tools.js`
- Modify: `tests/mcp.test.js`

- [x] **Step 1: Write the failing MCP preview test**

Add a test calling:

```js
await callPixelRosettaTool('render_ui_preview', { designFile: sketchPath, outDir });
```

Assert `structuredContent.previewPath` points to `preview.html` and the file contains `PixelRosetta`.

- [x] **Step 2: Run MCP test to verify RED**

Run:

```bash
node --test tests/mcp.test.js
```

Expected: fail because `render_ui_preview` is not implemented.

- [x] **Step 3: Implement MCP preview tool**

Add `render_ui_preview` to `pixelRosettaTools` and route it through `exportPageSpec` + `writeHtmlPreview`.

- [x] **Step 4: Run MCP test to verify GREEN**

Run:

```bash
node --test tests/mcp.test.js
```

Expected: MCP preview test passes.

---

### Task 4: Docs and Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-06-16-pixelrosetta-ui-preview.md`

- [x] **Step 1: Update README**

Document:
- `node src/cli.js preview <design-file> --out <dir>`
- `render_ui_preview` MCP tool
- preview is static absolute HTML, not a pixel-diff validated final app

- [x] **Step 2: Run full verification**

Run:

```bash
pnpm test
node --check tests/helpers/sketch-archive.js tests/*.test.js src/cli.js src/schema/validate.js src/mcp/tools.js src/importers/normalized.js src/importers/sketch.js src/importers/zip.js src/mapping/html-adapter.js src/mapping/rules.js src/core/pipeline.js src/render/html-preview.js
rg -n -- "^- \\[ \\]" docs/superpowers/plans/2026-06-16-pixelrosetta-ui-preview.md
```

Expected: all tests and syntax checks pass, and unfinished checkbox scan returns no task items after the plan is updated.
