# PixelRosetta v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a testable v1 PixelRosetta engine that converts normalized design fixtures into an Agent Page Spec with deterministic HTML mapping, diagnostics, CLI commands, and MCP tool wrappers.

**Architecture:** Use a dependency-light Node ESM package so the initial contract can run without network installs. The shared core owns import, normalize, analyze, map, export, and validate behavior; CLI and MCP wrappers call the same functions. TypeScript consumers get declarations via `src/types.d.ts`, while JSON Schema and runtime validation enforce the Page Spec contract.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, TypeScript declaration file, JSON Schema document, no runtime dependencies.

---

## File Structure

- Create `package.json`: package metadata and `node --test` script.
- Create `src/types.d.ts`: public TypeScript declarations for Design AST, mapping config, diagnostics, and Agent Page Spec.
- Create `src/schema/page-spec.schema.json`: framework-agnostic JSON Schema for Agent Page Spec v1.
- Create `src/schema/validate.js`: focused runtime validator for the v1 Page Spec invariants.
- Create `src/importers/normalized.js`: normalized JSON fixture importer.
- Create `src/importers/sketch.js`: thin Sketch boundary detector that reports supported JSON exports and unsupported binary `.sketch` archives explicitly.
- Create `src/mapping/html-adapter.js`: deterministic built-in mapping defaults for Button, Text, Image, Icon, Card, Input, Nav, and generic containers.
- Create `src/mapping/rules.js`: project config rule matcher and confidence threshold resolver.
- Create `src/core/pipeline.js`: shared inspect, parse, export, and validate operations.
- Create `src/cli.js`: `inspect`, `parse`, `export`, and `validate` commands.
- Create `src/mcp/tools.js`: MCP tool definitions and handlers over the core engine.
- Create `fixtures/normalized/home.json`: normalized fixture for core validation.
- Create `tests/*.test.js`: focused contract tests for schema validation, pipeline output, mapping, CLI, MCP wrappers, and Sketch diagnostics.

---

### Task 1: Package Scaffold and Agent Page Spec Contract

**Files:**
- Create: `package.json`
- Create: `src/types.d.ts`
- Create: `src/schema/page-spec.schema.json`
- Create: `src/schema/validate.js`
- Test: `tests/schema.test.js`

- [ ] **Step 1: Write the failing schema tests**

Create `tests/schema.test.js` with tests that import `validatePageSpec` from `src/schema/validate.js`, load a minimal valid Agent Page Spec, and assert that missing `schemaVersion`, missing source traceability, invalid assets, and low-confidence mapped components produce deterministic diagnostics.

- [ ] **Step 2: Run schema tests to verify RED**

Run: `node --test tests/schema.test.js`

Expected: fail with module-not-found for `src/schema/validate.js`.

- [ ] **Step 3: Add package and schema implementation**

Create `package.json` with ESM package metadata and scripts. Create `src/types.d.ts` for public contracts. Create `src/schema/page-spec.schema.json` with required top-level sections. Create `src/schema/validate.js` exporting `validatePageSpec(spec, options)` and returning `{ valid, diagnostics }`.

- [ ] **Step 4: Run schema tests to verify GREEN**

Run: `node --test tests/schema.test.js`

Expected: all schema tests pass.

---

### Task 2: Normalized Fixture Import and Core Export Pipeline

**Files:**
- Create: `fixtures/normalized/home.json`
- Create: `src/importers/normalized.js`
- Create: `src/core/pipeline.js`
- Test: `tests/pipeline.test.js`

- [ ] **Step 1: Write the failing pipeline tests**

Create `tests/pipeline.test.js` to verify `inspectDesignFile`, `parseDesignFile`, and `exportPageSpec` can read `fixtures/normalized/home.json`, preserve layer ids and geometry, emit metadata/capabilities/tokens/layoutTree/componentTree/assets/diagnostics, and keep semantic components traceable to source layer ids.

- [ ] **Step 2: Run pipeline tests to verify RED**

Run: `node --test tests/pipeline.test.js`

Expected: fail with module-not-found for `src/core/pipeline.js`.

- [ ] **Step 3: Add normalized importer and core pipeline**

Implement `readNormalizedDesign(filePath)`, `inspectDesignFile(filePath)`, `parseDesignFile(filePath)`, and `exportPageSpec(filePath, options)`. The exporter must build deterministic metadata, capabilities, tokens, layoutTree, assets, diagnostics, and an initial unmapped component tree.

- [ ] **Step 4: Run pipeline tests to verify GREEN**

Run: `node --test tests/pipeline.test.js`

Expected: all pipeline tests pass.

---

### Task 3: Deterministic HTML Mapping and Project Rules

**Files:**
- Create: `src/mapping/html-adapter.js`
- Create: `src/mapping/rules.js`
- Modify: `src/core/pipeline.js`
- Test: `tests/mapping.test.js`

- [ ] **Step 1: Write the failing mapping tests**

Create `tests/mapping.test.js` to verify mapping priority: project config rules first, `html` adapter defaults second, structural heuristics third, and unmapped diagnostics when confidence is below threshold. Tests must assert selected rule ids, competing candidates, confidence, and source layer ids.

- [ ] **Step 2: Run mapping tests to verify RED**

Run: `node --test tests/mapping.test.js`

Expected: fail with module-not-found for mapping modules or missing mapped component roles.

- [ ] **Step 3: Add mapping implementation**

Implement config rule matching for layer name, role, shape, and text-child predicates. Implement `html` defaults for common roles and structural fallback for text/image/container nodes. Update `exportPageSpec` to apply mappings and diagnostics deterministically.

- [ ] **Step 4: Run mapping tests to verify GREEN**

Run: `node --test tests/mapping.test.js`

Expected: all mapping tests pass.

---

### Task 4: CLI Commands

**Files:**
- Create: `src/cli.js`
- Test: `tests/cli.test.js`

- [ ] **Step 1: Write the failing CLI tests**

Create `tests/cli.test.js` using `node:child_process` to run `node src/cli.js inspect`, `parse`, `export`, and `validate`. Tests must verify JSON output, artifact paths, non-zero exit codes for invalid input, and that large artifacts are written to disk.

- [ ] **Step 2: Run CLI tests to verify RED**

Run: `node --test tests/cli.test.js`

Expected: fail with module-not-found for `src/cli.js`.

- [ ] **Step 3: Add CLI implementation**

Implement command parsing for:

```text
pixelrosetta inspect <design-file>
pixelrosetta parse <design-file> --out <dir>
pixelrosetta export <design-file> --profile <profile> --out <dir>
pixelrosetta validate <page-spec-file>
```

The implementation must print structured JSON and write artifacts to output directories for parse/export.

- [ ] **Step 4: Run CLI tests to verify GREEN**

Run: `node --test tests/cli.test.js`

Expected: all CLI tests pass.

---

### Task 5: MCP Tool Wrappers

**Files:**
- Create: `src/mcp/tools.js`
- Test: `tests/mcp.test.js`

- [ ] **Step 1: Write the failing MCP tests**

Create `tests/mcp.test.js` to verify tool names, input schemas, structured handler outputs, artifact path behavior, and validation diagnostics for `inspect_design_file`, `parse_design_file`, `export_page_spec`, and `validate_page_spec`.

- [ ] **Step 2: Run MCP tests to verify RED**

Run: `node --test tests/mcp.test.js`

Expected: fail with module-not-found for `src/mcp/tools.js`.

- [ ] **Step 3: Add MCP wrapper implementation**

Implement `pixelRosettaTools` and `callPixelRosettaTool(name, args)` over the core pipeline. Handlers must return structured data and file paths rather than embedding large artifacts.

- [ ] **Step 4: Run MCP tests to verify GREEN**

Run: `node --test tests/mcp.test.js`

Expected: all MCP tests pass.

---

### Task 6: Thin Sketch Importer Boundary

**Files:**
- Create: `src/importers/sketch.js`
- Modify: `src/core/pipeline.js`
- Test: `tests/sketch.test.js`

- [ ] **Step 1: Write the failing Sketch importer tests**

Create `tests/sketch.test.js` to verify `.sketch.json` exports are accepted as normalized design input and binary `.sketch` archives return explicit unsupported diagnostics instead of silent guesses.

- [ ] **Step 2: Run Sketch tests to verify RED**

Run: `node --test tests/sketch.test.js`

Expected: fail with missing Sketch importer behavior.

- [ ] **Step 3: Add Sketch boundary implementation**

Implement `readSketchDesign(filePath)` that routes `.sketch.json` through the normalized importer, detects ZIP magic bytes for `.sketch`, and returns diagnostics explaining binary Sketch archive parsing is outside the dependency-light v1 boundary.

- [ ] **Step 4: Run Sketch tests to verify GREEN**

Run: `node --test tests/sketch.test.js`

Expected: all Sketch tests pass.

---

### Task 7: Documentation and Final Verification

**Files:**
- Modify: `README.md`
- Test: all tests

- [ ] **Step 1: Update README**

Document the v1 product boundary, CLI commands, fixture format, and programmatic API.

- [ ] **Step 2: Run full test suite**

Run: `pnpm test`

Expected: all tests pass with no warnings.

- [ ] **Step 3: Run git status review**

Run: `git status --short`

Expected: only intentional v1 files are changed.
