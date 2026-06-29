# PixelRosetta v2 Agent Runtime Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade PixelRosetta from a v1 design-to-Agent-Page-Spec engine into an agent-ready design runtime that coding agents can install, call through MCP, render into visual evidence, compare against references, and use as a source-traceable input for generated UI code.

**Architecture:** Keep the existing Core Engine as the source of truth. Add a real stdio MCP server over `src/mcp/tools.js`, a visual verification layer over static preview artifacts, an initial code-generation layer that consumes Page Spec rather than raw Sketch data, and a repeatable evaluation harness with golden fixtures.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing CLI/MCP wrapper modules, Playwright for browser screenshots when visual verification is enabled, and minimal image-diff dependencies only if they are required by the chosen diff implementation.

---

## Current State

- [x] Normalized JSON fixtures can be imported.
- [x] Binary `.sketch` archives can be parsed when they expose `document.json` and `pages/*.json`.
- [x] Agent Page Spec v1 can be exported and validated.
- [x] Static HTML preview can be generated from Page Spec layout facts.
- [x] CLI commands exist for `inspect`, `parse`, `export`, `preview`, and `validate`.
- [x] MCP tool wrappers exist for `inspect_design_file`, `parse_design_file`, `export_page_spec`, `render_ui_preview`, and `validate_page_spec`.
- [x] Sketch fidelity coverage includes assets, masks, symbols, scaling, text styles, vector paths, gradients, image fills, borders, effects, visibility, opacity, and paint order for the supported subset.

---

## Non-Goals For v2

- Full, unrestricted Sketch feature parity.
- PSD support.
- Cloud service hosting.
- A visual editor.
- Guaranteed production UI pixel perfection without a reference image and verification loop.
- Letting LLM output override deterministic Page Spec facts.

---

## File Structure

- Create `src/mcp/server.js`: stdio MCP server entry point using the existing tool definitions and handlers.
- Modify `package.json`: expose a `pixelrosetta-mcp` binary and add focused scripts for server smoke tests and visual verification.
- Modify `README.md`: document agent installation, local MCP usage, v2 visual verification scope, and remaining limits.
- Create `tests/mcp-server.test.js`: stdio server contract tests.
- Create `src/visual/screenshot.js`: render `preview.html` to deterministic browser screenshots.
- Create `src/visual/diff.js`: compare screenshots and emit structured diff summaries.
- Modify `src/cli.js`: add `screenshot` and `diff` commands if these are kept as CLI-level v2 features.
- Modify `src/mcp/tools.js`: add visual verification tools if visual artifacts should be callable by agents.
- Create `tests/visual.test.js`: screenshot and diff tests using deterministic fixtures.
- Create `src/codegen/html.js`: Page Spec to static HTML/CSS code generator MVP.
- Modify `src/mcp/tools.js`: add `generate_ui_code` after the generator contract is stable.
- Create `tests/codegen.test.js`: code generation contract tests.
- Create `fixtures/evaluation/`: synthetic golden design sources, expected Page Spec facts, and optional reference screenshots.
- Create `tests/evaluation.test.js`: evaluation harness for fixture coverage and no-regression gates.

---

### Task 1: Formal MCP Server Runtime

**Files:**
- Create: `src/mcp/server.js`
- Modify: `package.json`
- Modify: `README.md`
- Test: `tests/mcp-server.test.js`

- [x] **Step 1: Write failing stdio server tests**

Create `tests/mcp-server.test.js` that spawns the MCP server binary, sends a minimal initialize/list-tools/call-tool flow, and asserts:

```js
assert.ok(toolNames.includes('inspect_design_file'));
assert.ok(toolNames.includes('export_page_spec'));
assert.ok(toolNames.includes('render_ui_preview'));
assert.equal(callResult.structuredContent.previewPath.endsWith('preview.html'), true);
```

Use temp directories and existing fixtures so the test is deterministic and does not require network access.

- [x] **Step 2: Run MCP server tests to verify RED**

Run:

```bash
node --test tests/mcp-server.test.js
```

Expected: fail because `src/mcp/server.js` and the `pixelrosetta-mcp` binary do not exist yet.

- [x] **Step 3: Implement stdio MCP server**

Add `src/mcp/server.js` that exposes the existing `pixelRosettaTools` and routes tool calls through `callPixelRosettaTool(name, args)`. Keep large outputs as artifact paths. Make protocol errors structured and deterministic.

Add a package binary:

```json
{
  "bin": {
    "pixelrosetta": "./src/cli.js",
    "pixelrosetta-mcp": "./src/mcp/server.js"
  }
}
```

- [x] **Step 4: Document agent installation**

Update `README.md` with:

```bash
pixelrosetta-mcp
```

and a local-agent configuration example that points to the installed binary or this repository path.

- [x] **Step 5: Run MCP server tests to verify GREEN**

Run:

```bash
node --test tests/mcp-server.test.js
pnpm test
```

Expected: server tests and the full existing suite pass.

---

### Task 2: Visual Screenshot Evidence

**Files:**
- Create: `src/visual/screenshot.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `package.json`
- Test: `tests/visual.test.js`

- [x] **Step 1: Write failing screenshot tests**

Create `tests/visual.test.js` with a deterministic fixture that runs `exportPageSpec`, writes `preview.html`, then calls a new screenshot helper and asserts:

```js
assert.equal(result.viewport.width, 390);
assert.equal(result.viewport.height, 844);
assert.equal(result.screenshotPath.endsWith('.png'), true);
assert.equal(result.diagnostics.length, 0);
```

- [x] **Step 2: Run screenshot tests to verify RED**

Run:

```bash
node --test tests/visual.test.js
```

Expected: fail because the visual screenshot module does not exist.

- [x] **Step 3: Implement deterministic screenshot capture**

Implement `capturePreviewScreenshot({ previewPath, outDir, viewport })` using Playwright or the selected browser automation dependency. Default viewport should come from the Page Spec canvas when available, with explicit overrides supported.

The helper must:

- open local `preview.html`;
- wait for images and fonts as far as the local environment permits;
- write `preview.png`;
- return `{ screenshotPath, viewport, diagnostics }`;
- fail with a clear diagnostic when the browser dependency is missing.

- [x] **Step 4: Expose screenshot through CLI and MCP**

Add either:

```bash
pixelrosetta screenshot <preview-html> --out <dir>
```

or extend:

```bash
pixelrosetta preview <design-file> --screenshot --out <dir>
```

Add an MCP tool only after the CLI helper is stable, for example `render_ui_screenshot`.

- [x] **Step 5: Run screenshot verification**

Run:

```bash
node --test tests/visual.test.js
pnpm test
```

Expected: screenshot tests pass in environments with browser dependencies; unsupported environments return deterministic skip diagnostics rather than ambiguous crashes.

---

### Task 3: Screenshot Diff Report

**Files:**
- Create: `src/visual/diff.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Test: `tests/visual.test.js`

- [x] **Step 1: Write failing diff tests**

Extend `tests/visual.test.js` with controlled PNG fixtures or generated screenshots and assert the diff report includes:

```js
assert.equal(report.totalPixels > 0, true);
assert.equal(typeof report.changedPixels, 'number');
assert.equal(typeof report.changedRatio, 'number');
assert.ok(report.diffImagePath.endsWith('.png'));
```

- [x] **Step 2: Run diff tests to verify RED**

Run:

```bash
node --test tests/visual.test.js
```

Expected: fail because `src/visual/diff.js` does not exist.

- [x] **Step 3: Implement structured image diff**

Implement `compareScreenshots({ actualPath, expectedPath, outDir, threshold })`. Emit a machine-readable report:

```json
{
  "valid": false,
  "totalPixels": 0,
  "changedPixels": 0,
  "changedRatio": 0,
  "threshold": 0.01,
  "diffImagePath": "...",
  "diagnostics": []
}
```

Keep the first implementation simple and deterministic. Prefer explicit size-mismatch diagnostics over silent resizing.

- [x] **Step 4: Expose diff through CLI and MCP**

Add:

```bash
pixelrosetta diff <actual-png> <expected-png> --out <dir> --threshold <ratio>
```

Add an MCP tool such as `compare_ui_preview` that returns the structured report and artifact paths.

- [x] **Step 5: Run diff verification**

Run:

```bash
node --test tests/visual.test.js
pnpm test
```

Expected: diff tests and full suite pass.

---

### Task 4: Page Spec To UI Code MVP

**Files:**
- Create: `src/codegen/html.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/types.d.ts`
- Test: `tests/codegen.test.js`

- [x] **Step 1: Write failing codegen tests**

Create `tests/codegen.test.js` that exports a Page Spec from a supported fixture and calls a new generator. Assert the output includes:

```js
assert.ok(result.files.some((file) => file.path.endsWith('index.html')));
assert.ok(result.files.some((file) => file.path.endsWith('styles.css')));
assert.match(html, /data-source-id=/);
assert.match(css, /position: absolute/);
```

- [x] **Step 2: Run codegen tests to verify RED**

Run:

```bash
node --test tests/codegen.test.js
```

Expected: fail because `src/codegen/html.js` does not exist.

- [x] **Step 3: Implement static HTML/CSS generator**

Implement `generateHtmlUi(spec, { outDir })` from Page Spec only. Do not read Sketch directly in the generator. Preserve source traceability with `data-source-id` attributes or adjacent metadata comments.

The MVP should generate:

- `index.html`;
- `styles.css`;
- copied or referenced asset paths;
- `generation-report.json` with diagnostics and unsupported feature notes.

- [x] **Step 4: Add CLI and MCP generator entry points**

Add:

```bash
pixelrosetta generate <design-file> --target html --out <dir>
```

Add an MCP tool:

```text
generate_ui_code
```

The tool must return file paths and diagnostics, not embed large generated files.

- [x] **Step 5: Run codegen verification**

Run:

```bash
node --test tests/codegen.test.js
pnpm test
```

Expected: codegen tests and full suite pass.

---

### Task 5: Evaluation Harness And Golden Fixtures

**Files:**
- Create: `fixtures/evaluation/README.md`
- Create: `fixtures/evaluation/*`
- Create: `tests/evaluation.test.js`
- Modify: `README.md`

- [x] **Step 1: Define evaluation fixture policy**

Create `fixtures/evaluation/README.md` describing:

- no proprietary customer files committed without explicit permission;
- synthetic `.sketch` archives are acceptable for regression fixtures;
- every golden fixture must include expected Page Spec facts;
- screenshot references are optional until visual diff is stable.

- [x] **Step 2: Add failing evaluation tests**

Create `tests/evaluation.test.js` that enumerates fixture manifests and asserts each fixture can run through:

```text
inspect -> export_page_spec -> render_ui_preview -> validate_page_spec
```

When reference screenshots exist, also run the v2 diff path.

- [x] **Step 3: Run evaluation tests to verify RED**

Run:

```bash
node --test tests/evaluation.test.js
```

Expected: fail until fixture manifests and harness code exist.

- [x] **Step 4: Add first evaluation fixtures**

Add at least these fixture categories:

- typography-heavy artboard;
- image and mask artboard;
- symbols and overrides artboard;
- vector path artboard;
- effects artboard.

Keep each fixture small enough for fast local tests.

- [x] **Step 5: Run evaluation verification**

Run:

```bash
node --test tests/evaluation.test.js
pnpm test
```

Expected: evaluation tests and full suite pass.

---

### Task 6: v2 Documentation And Release Readiness

**Files:**
- Modify: `README.md`
- Modify: `package.json`
- Modify: `docs/superpowers/plans/2026-06-26-pixelrosetta-v2-agent-runtime.md`

- [x] **Step 1: Document v2 boundaries**

Update `README.md` so users understand:

- PixelRosetta v2 can be used by agents through MCP;
- static preview is inspectable;
- screenshot diff requires local browser dependencies;
- generated UI code is an MVP and keeps source traceability;
- unsupported design features produce diagnostics rather than silent guesses.

- [x] **Step 2: Add release checklist scripts**

Add package scripts only after the commands exist:

```json
{
  "scripts": {
    "test": "node --test tests/*.test.js",
    "test:mcp": "node --test tests/mcp-server.test.js",
    "test:visual": "node --test tests/visual.test.js",
    "test:evaluation": "node --test tests/evaluation.test.js"
  }
}
```

- [x] **Step 3: Run full verification**

Run:

```bash
pnpm test
node --test tests/mcp-server.test.js
node --test tests/visual.test.js
node --test tests/codegen.test.js
node --test tests/evaluation.test.js
```

Expected: all required tests pass, with visual tests producing deterministic skip diagnostics only in explicitly unsupported browser environments.

- [x] **Step 4: Confirm plan checkboxes are current**

Run:

```bash
rg -n -- "^- \[ \]" docs/superpowers/plans/2026-06-26-pixelrosetta-v2-agent-runtime.md
git status --short
```

Expected: this v2 plan may still contain unchecked future work until the implementation is complete. Existing v1 and Sketch fidelity plans should remain complete unless intentionally reopened.
