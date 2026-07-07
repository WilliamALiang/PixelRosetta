---
name: pixelrosetta
description: Use when converting Sketch or normalized UI designs into frontend code, Vue component integration packs, visual previews, quality reports, guarded repair plans, or agent handoff artifacts with PixelRosetta.
---

# PixelRosetta

Use PixelRosetta when the user asks to inspect a `.sketch` file, convert a UI design to code, generate Vue output, map a design to component library components, evaluate visual or integration quality, or repair an existing UI implementation against a design.

## Preferred Interface

Prefer the PixelRosetta MCP tools exposed by this plugin. If MCP tools are not available in the current agent runtime, use the local CLI from the plugin root:

```bash
node ./src/cli.js --help
```

Do not reimplement Sketch parsing, component mapping, theme analysis, or guarded repair logic manually when PixelRosetta tools can produce the artifact.

## Workflow

1. Inspect the design first.
   Use `inspect_design_file` for source summary and diagnostics.

2. Export the factual contract.
   Use `export_page_spec` to create the Page Spec before code generation or repair.

3. Generate implementation artifacts.
   Use `generate_ui_code` or `convert_design_to_code`. For Vue projects, set the target to Vue and pass `projectRoot` when the user has an existing repository.

4. Prefer project-aware component binding.
   If a project exists, let PixelRosetta scan project themes, component libraries, existing adapters, and style policy before deciding whether to use library components, theme tokens, shared overrides, or local generated markup.

5. Use theme-first styling.
   Existing project theme sources have priority. If the component library theme can express a design difference, use theme tokens or existing theme source repair before shared style overrides. Shared overrides are for residual differences, and per-component deep overrides are last resort.

6. Verify quality before editing target code.
   Use `evaluate_integration_quality`, `create_agent_handoff`, and visual evidence where available. Use `create_guarded_repair_plan` before modifying an existing project.

7. Apply repairs only through explicit guarded actions.
   Use `apply_guarded_repair` with accepted repair IDs. Prefer dry-run first for risky project edits.

## Vue Component Libraries

When the target is Vue, prefer PixelRosetta's component binding protocol and adapters. It supports multi-library mapping, slot-aware composition, style override policy, theme-first decisions, and adapter validation. Do not assume a single global `componentLibrary`; allow mixed libraries when the project and design evidence justify it.

## Output Discipline

Return artifact paths and concise summaries. Avoid embedding large generated files into chat when PixelRosetta has already written them to disk.
