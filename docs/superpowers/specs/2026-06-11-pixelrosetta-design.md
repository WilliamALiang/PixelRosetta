# PixelRosetta v1 Design

Date: 2026-06-11
Status: Draft for user review

## Context

PixelRosetta is a plugin-oriented middleware engine for AI coding agents such as Claude Code and Codex. Its purpose is to convert design sources such as Sketch files and later PSD files into a precise, deterministic, agent-readable page specification.

The first version focuses on a stable intermediate protocol instead of direct code generation. This keeps the product boundary clear: PixelRosetta extracts and structures design facts, records semantic mapping decisions, and gives the coding agent a reliable specification to implement.

## Goals

- Define a stable Agent Page Spec that coding agents can consume without reading proprietary design file formats directly.
- Preserve precise source design facts: layer ids, geometry, typography, colors, effects, assets, z-order, and page/artboard metadata.
- Support deterministic component mapping through adapter defaults and project-level overrides.
- Provide both CLI and MCP entry points over the same core engine.
- Make uncertainty explicit through diagnostics, confidence scores, and unmapped nodes.
- Validate the protocol with normalized fixtures and a thin Sketch importer in v1.

## Non-Goals for v1

- Full PSD implementation.
- Direct React, Vue, or HTML code generation as the primary product.
- Guaranteed browser pixel matching without a screenshot comparison and repair loop.
- Fully automatic semantic mapping where an LLM is the final authority.
- A visual desktop editor or manual annotation UI.

## Product Boundary

PixelRosetta v1 is a design-to-agent-spec engine:

```text
Design Source -> Importer -> Core Engine -> Mapping Layer -> Agent Page Spec
                                      |                 |
                                      v                 v
                                  Assets           Diagnostics
```

The coding agent remains responsible for implementation. PixelRosetta is responsible for making the design data precise, structured, traceable, and actionable.

## Architecture

### Core Engine

The Core Engine is the shared library used by both CLI and MCP. It owns the deterministic pipeline:

1. Import source data from a design format adapter.
2. Normalize source layers into a canonical Design AST.
3. Extract design tokens and asset references.
4. Infer layout structure and repeated patterns.
5. Apply component mapping rules.
6. Emit Agent Page Spec, assets, and diagnostics.

The Core Engine must not depend on a specific agent runtime. It should be callable from tests, CLI commands, and MCP tools.

### Importers

Importers translate external design formats into the canonical Design AST. v1 includes:

- Normalized fixtures for protocol validation.
- A thin Sketch importer sufficient to validate real source-file assumptions.

Later importers can target PSD, Figma export data, image-based OCR, or other design sources without changing the Page Spec contract.

### Sketch Artboard Selection And Resources

Sketch files can contain both page artboards and resource/cut artboards. PixelRosetta treats these as different roles:

- Page artboards are render, Page Spec, and code generation targets.
- Resource/cut artboards provide associated assets, cut images, and icon fallback material.
- The default selection skips leading resource/cut sheets such as `切图` and selects the first page-like artboard by document order.
- Explicit selection is available by `pageId`, `pageName`, `artboardId`, or `artboardName`.
- Batch selection supports `artboardSelection: "all-pages"` for all page artboards and `"all-artboards"` when a caller intentionally wants resource sheets too.
- Resource association defaults to same-page automatic resource artboards and can be controlled through `resourceArtboardSelection`.

The Page Spec metadata records the selected artboard and associated resources. Agents must not render a resource/cut artboard as the page unless the user explicitly selected it as a target.

Icon handling follows a high-fidelity fallback rule: if a component-library icon cannot be selected with high confidence, the generated binding must preserve the designer source rendering or asset fallback. A near-match icon from a component library is not acceptable when it changes the visual identity.

### Mapping Layer

The Mapping Layer turns factual design structure into semantic component candidates. It must preserve raw facts and record the reason for each semantic decision.

Mapping priority:

1. Project config rules.
2. Component library adapter defaults.
3. Structural heuristics.
4. Optional LLM suggestions.

LLM suggestions are non-authoritative. They may appear as hints or candidates, but selected mappings must come from deterministic rules or explicit user/project configuration.

### Agent Interfaces

PixelRosetta exposes two entry points over the same Core Engine:

- CLI for local development, CI, debugging, and reproducible artifact generation.
- MCP Server for direct tool use by coding agents.

## Agent Page Spec

Agent Page Spec is the primary v1 output. It is framework-agnostic and designed for coding agents.

Top-level structure:

```json
{
  "schemaVersion": "1.0.0",
  "metadata": {},
  "capabilities": {},
  "tokens": {},
  "layoutTree": {},
  "componentTree": {},
  "assets": [],
  "diagnostics": []
}
```

### metadata

`metadata` describes the source and coordinate context:

- Source file identity and digest.
- Importer name and version.
- Page or artboard identity.
- Canvas size.
- Coordinate system and units.
- Export timestamp.

### capabilities

`capabilities` tells the agent what was actually produced:

- Whether raw geometry is complete.
- Whether text style extraction is complete.
- Whether assets were exported.
- Whether component mapping was run.
- Which adapter and config profile were used.

Agents use this section to avoid guessing when data is incomplete.

### tokens

`tokens` contains extracted design primitives:

- Colors.
- Typography styles.
- Spacing values and inferred spacing scale.
- Radius values.
- Shadows.
- Borders.
- Opacity and blend modes where supported.

Each token should include usage references back to source layer ids where practical.

### layoutTree

`layoutTree` describes visual structure:

- Node id and source layer ids.
- Absolute geometry: x, y, width, height.
- Parent-child hierarchy.
- Z-order and paint order.
- Visibility and opacity.
- Layout hints such as stack direction, alignment, gap, and responsive constraints.
- Raw styles required to reconstruct the visual node.

The layout tree preserves factual design data even when no component mapping is found.

### componentTree

`componentTree` describes semantic mapping:

- Component role, such as Button, Input, Card, Table, Nav, Text, Image, or Icon.
- Target adapter component, such as `html.button`, `antd.Button`, or `shadcn.Button`.
- Props, slots, child nodes, and content.
- Mapping confidence.
- Selected rule id.
- Source layer ids.
- Competing candidates.

If confidence is below the configured threshold, the node is marked as `unmapped` with diagnostics instead of being forced into a wrong component.

### assets

`assets` records exported resources:

- Images.
- Vector paths where supported.
- Icons.
- Asset dimensions and hashes.
- Output paths.
- Layer and component usage references.

### diagnostics

`diagnostics` records information the agent or user must know:

- Missing fonts.
- Missing or failed asset exports.
- Unsupported effects.
- Ambiguous component mapping.
- Low-confidence layout inference.
- Schema validation errors.
- Adapter incompatibilities.

Diagnostics are part of the product, not merely logs. They are how PixelRosetta avoids pretending to know more than it knows.

## Component Mapping Configuration

Project configuration allows teams to control how design semantics become implementation components.

Expected configuration concepts:

- Target adapter: `html`, `antd`, `shadcn`, or future component libraries.
- Layer naming rules.
- Style-based rules.
- Structure-based rules.
- Confidence thresholds.
- Fallback behavior for unmapped nodes.
- Token naming preferences.

Example conceptual rule:

```json
{
  "match": {
    "layerName": "/primary button/i",
    "shape": "rounded-rect",
    "hasTextChild": true
  },
  "mapTo": {
    "component": "antd.Button",
    "props": {
      "type": "primary"
    }
  },
  "confidence": 0.95
}
```

This example is illustrative. The implementation plan should define the exact config schema after the Page Spec schema is settled.

## Pipeline

### 1. Import

Read a design source and produce raw layer data plus exported assets. The importer should preserve source ids and record unsupported source features.

### 2. Normalize

Convert imported data into the canonical Design AST:

- Standardize coordinates.
- Normalize colors, typography, borders, shadows, fills, and opacity.
- Preserve layer hierarchy and paint order.
- Assign stable internal ids.

### 3. Analyze

Infer useful structures from factual data:

- Token groups.
- Layout grouping.
- Repeated patterns.
- Text and shape relationships.
- Candidate interactive elements.

### 4. Map

Apply deterministic mapping:

- Project config rules first.
- Adapter default rules second.
- Structural heuristics third.
- LLM hints only as optional suggestions.

### 5. Export

Emit:

- Agent Page Spec JSON.
- Asset directory.
- Diagnostics report.
- Optional human-readable summary.

## CLI Design

v1 CLI commands:

```text
pixelrosetta inspect <design-file>
pixelrosetta parse <design-file> --out <dir>
pixelrosetta export <design-file> --profile <profile> --out <dir>
pixelrosetta validate <page-spec-file>
```

Command responsibilities:

- `inspect`: return source summary, pages/artboards, layer counts, and asset summary.
- `parse`: output normalized Design AST for debugging and tests.
- `export`: output Agent Page Spec, assets, and diagnostics.
- `validate`: check schema correctness, traceability, assets, and mapping confidence.

## MCP Server Design

v1 MCP tools:

- `inspect_design_file`
- `parse_design_file`
- `export_page_spec`
- `validate_page_spec`

MCP tools should return structured data and artifact references suitable for agent use. Large artifacts should be written to disk and returned by path or resource reference rather than embedded in huge responses.

## Validation

v1 validation includes:

- Page Spec schema validation.
- Required source traceability checks.
- Coordinate consistency checks.
- Asset reference checks.
- Missing font and missing asset diagnostics.
- Mapping confidence thresholds.
- Adapter compatibility checks.
- Unsupported design effect reporting.

v1 defers:

- Browser screenshot diff.
- Automated code repair loop.
- Cross-browser visual verification.

Those deferred features become stronger once the Page Spec and mapping output are stable.

## Testing Strategy

The implementation should use focused tests around the stable contracts:

- Schema fixtures for valid and invalid Agent Page Spec files.
- Normalized Design AST fixtures.
- Mapping rule fixtures for explicit config, adapter defaults, heuristic fallback, and unmapped cases.
- CLI snapshot tests for command outputs.
- MCP tool tests for structured responses and artifact paths.
- A small Sketch fixture to validate the importer boundary.

The most important invariant is traceability: semantic output must remain connected to raw source data.

## v1 Milestones

1. Define TypeScript types and JSON Schema for Agent Page Spec.
2. Build fixture-based pipeline from canonical Design AST to Page Spec.
3. Implement mapping adapter interface with `html` as the first adapter.
4. Add project config loading and deterministic rule resolution.
5. Add CLI commands for inspect, parse, export, and validate.
6. Add MCP tools over the same Core Engine.
7. Add thin Sketch importer validation.
8. Add diagnostics and confidence reporting.

## Risks and Mitigations

### Risk: "100% precise" is interpreted as immediate browser pixel perfection

Mitigation: v1 defines precision as preserved source data and traceable mapping. Pixel matching is a later verification layer.

### Risk: LLM semantic mapping produces inconsistent output

Mitigation: LLM output is advisory only. Selected mappings must be deterministic and explainable.

### Risk: Design file formats dominate the architecture

Mitigation: importers target a canonical Design AST, and Page Spec is format-independent.

### Risk: Component libraries have incompatible abstractions

Mitigation: adapters define library-specific defaults, while project config can override mapping behavior.

### Risk: Agents receive too much raw data

Mitigation: Page Spec groups data into metadata, tokens, layout, components, assets, and diagnostics, while preserving source references for traceability.

## Open Design Decisions for Implementation Planning

These decisions are intentionally deferred until the implementation plan:

- Exact package structure and build tooling.
- Exact TypeScript type names.
- Exact JSON Schema validation library.
- First set of built-in component role names.
- Exact Sketch parsing dependency.
- Exact MCP transport packaging.

These are implementation choices, not product-scope blockers.
