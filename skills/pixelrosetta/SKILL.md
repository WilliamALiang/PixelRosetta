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

2. Run Aurade semantic tagging before preview or code generation.
   For Sketch preview, Vue/React/HTML generation, or component binding work, call `create_design_semantic_tagging_request` with the same design selection first. Set `outDir` to a dedicated directory inside the agent workspace (for example `.pixelrosetta/<task-id>/`) or to a system temporary directory. You must not write transient semantic artifacts into the PixelRosetta plugin source directory or the design source directory. Use Aurade's current model to classify each important candidate into a bounded `semanticPatch` with `outputPreference` values such as `dom`, `component`, `asset`, `image`, `icon`, or `background`. Then validate the patch with `validate_semantic_tagging_patch` when a patch file is available, or pass the inline `semanticPatch` directly to `export_page_spec`, `render_ui_preview`, `generate_ui_code`, or `convert_design_to_code`; PixelRosetta validates inline patches during export.

3. Export the factual contract.
   Use `export_page_spec` with the validated `semanticPatchFile` or inline `semanticPatch` to create the Page Spec before code generation or repair. If the user explicitly asks for raw deterministic export, skip semantic tagging and state that the run is raw.

4. Generate implementation artifacts.
   Use `generate_ui_code` or `convert_design_to_code`. For Vue projects, set the target to Vue and pass `projectRoot` when the user has an existing repository.

5. Prefer project-aware component binding.
   If a project exists, let PixelRosetta scan project themes, component libraries, existing adapters, and style policy before deciding whether to use library components, theme tokens, shared overrides, or local generated markup.

6. Use theme-first styling.
   Existing project theme sources have priority. If the component library theme can express a design difference, use theme tokens or existing theme source repair before shared style overrides. Shared overrides are for residual differences, and per-component deep overrides are last resort.

7. Verify quality before editing target code.
   Use `evaluate_integration_quality`, `create_agent_handoff`, and visual evidence where available. Use `create_guarded_repair_plan` before modifying an existing project.

8. Apply repairs only through explicit guarded actions.
   Use `apply_guarded_repair` with accepted repair IDs. Prefer dry-run first for risky project edits.

## Aurade Semantic Tagging Workflow

Aurade is the model runtime for semantic choices; PixelRosetta is the factual exporter and validator. Do not call a separate model API from PixelRosetta and do not let model output rewrite immutable Sketch facts.

When producing the semantic patch, use only candidate ids from the request and emit JSON shaped like:

```json
{
  "schemaVersion": "pixelrosetta.semantic-tagging.v1",
  "tags": [
    {
      "candidateId": "tag-candidate-layout-primary-button",
      "role": "button",
      "confidence": 0.9,
      "outputPreference": "component",
      "evidence": ["rounded control with action text"]
    }
  ]
}
```

Prefer `dom` or `component` for text, buttons, form controls, cards, lists, tabs, and navigation that can be represented structurally. Prefer `image`, `asset`, or `background` for photos, illustrations, masks, blur, complex shadows, distinctive icons, and vector artwork where DOM would drift visually. Prefer `icon` only when a component-library icon can plausibly match; otherwise preserve the asset.

## Vue Component Libraries

When the target is Vue, prefer PixelRosetta's component binding protocol and adapters. It supports multi-library mapping, slot-aware composition, style override policy, theme-first decisions, and adapter validation. Do not assume a single global `componentLibrary`; allow mixed libraries when the project and design evidence justify it.

## Output Discipline

Place all generated artifacts in a dedicated directory inside the agent workspace, a system temporary directory, or an explicitly requested delivery directory. Do not infer an output location from the plugin installation path or the design file location, and do not write into the PixelRosetta plugin source directory unless the user explicitly requests that exact delivery location.

Use a task-specific workspace directory such as `.pixelrosetta/<task-id>/` for artifacts that should remain available to the agent. Use the system temporary directory for disposable intermediate artifacts. Write generated application code into the target project only when the user requested project integration or selected that delivery directory.

Return artifact paths and concise summaries. Avoid embedding large generated files into chat when PixelRosetta has already written them to disk.
