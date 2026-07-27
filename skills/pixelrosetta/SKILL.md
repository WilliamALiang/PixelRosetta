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

## Delivery Modes

Choose the delivery mode before calling a code-generation tool:

- **Project-direct mode is the default** when the user names an existing Vue repository, module, view directory, route file, or exact application file to implement.
- **Artifact-generation mode** applies only when the user explicitly asks for a standalone generated package, candidate SFC, integration pack, framework-neutral code artifact, or code output without a writable target project.

Do not select artifact-generation mode merely because PixelRosetta exposes code-generation tools.

## Workflow

0. Preflight project-direct host capabilities before expensive design work.
   Confirm that the host exposes normal file-reading, file-editing, and asset-copy capabilities and that its active permission policy authorizes the exact target project paths. If the target repository requires a scaffold, formatter, type check, build, or screenshot command, also confirm that a shell/process tool is callable before exporting Page Specs or native assets. Capability names are host-specific: use tools already exposed by the host, but do not repeatedly search for a missing tool, request the same denied permission again, or treat a bypass flag as proof that a `never` policy is writable. This preflight must not create probe files or modify the project. If a required capability is absent or the policy denies the target, stop before factual export and report the host capability blocker; PixelRosetta cannot grant host file-system or process permissions.

1. Inspect the design first.
   Use `inspect_design_file` for source summary and diagnostics.

2. Run Aurade semantic tagging before preview or implementation.
   Call `create_design_semantic_tagging_request` with the same design selection. Set `outDir` to a dedicated factual-artifact directory inside the agent workspace, for example `.pixelrosetta/<task-id>/facts`, or to a system temporary directory. You must not write transient semantic artifacts into the PixelRosetta plugin source directory or the design source directory. Use Aurade's current model to classify each important candidate into a bounded `semanticPatch`, then validate it with `validate_semantic_tagging_patch` when a patch file is available.

3. Export and validate the factual contract.
   Use `export_page_spec` with the validated `semanticPatchFile` or inline `semanticPatch`. For visual work, use `render_ui_preview` and the manifest-declared reference artifacts. Confirm that every requested artboard produced the matching Page Spec and that every referenced asset exists before editing application code. If the user explicitly asks for raw deterministic export, skip semantic tagging and state that the run is raw.

4. Inspect the target project in project-direct mode.
   Read the target module's existing Vue files, routes, layout wrappers, local components, theme tokens, asset conventions, aliases, and package policy. Build an explicit mapping from each selected artboard id to its final Vue path, route change, and asset destination. User-provided mappings take priority.

5. Deliver through the selected mode.
   In project-direct mode, follow the rules in **Project-Direct Vue Delivery** below. In artifact-generation mode, use `generate_ui_code` or `convert_design_to_code` and keep all generated source inside the requested artifact directory.

6. Verify the delivered implementation.
   In project-direct mode, call `verify_project_delivery` after the last source edit. Pass the real project build command, every implemented page URL, one unique design-derived `expectedText` assertion per page, the exact implemented source files, and a dedicated evidence directory. Completion requires the tool's machine-generated receipt to have `status: "pass"`. The tool runs the build, visits the actual HTTP pages in Playwright, rejects route redirects, runtime errors, development error overlays, missing page-specific text, and duplicate screenshots, captures non-empty screenshots, hashes the implemented source files, and writes `pixelrosetta-project-delivery-receipt.json`. A handwritten Markdown/JSON report, claimed command output, pre-existing screenshot, static PixelRosetta preview, or model summary is not completion evidence. If this tool is unavailable or returns `blocked`, report the task as incomplete and preserve its diagnostics; do not claim success.

## Project-Direct Vue Delivery

When the user requests implementation in an existing Vue project or module, the agent must not call `generate_ui_code` or `convert_design_to_code`. PixelRosetta supplies the Page Spec, design facts, assets, semantic evidence, and preview; the agent owns the final project-specific Vue implementation.

Project-direct mode requires the host to authorize writes to the final project paths. PixelRosetta does not elevate the host's file-system policy. If file editing or asset copying is denied, or if a repository-mandated scaffold/build command is unavailable, the agent must stop rather than loop on tool discovery or permission requests, generate a candidate elsewhere, or handwrite an unverified substitute.

After validating those factual artifacts:

1. Write the final Vue files directly into the requested target project with the host's normal file-editing tools.
2. Reuse the project's existing wrappers, components, route structure, aliases, theme tokens, formatting, and naming conventions.
3. Copy only manifest-declared assets to the project's established asset location, preserving traceability from the Page Spec.
4. Apply route and module wiring in the project's existing files only when the user requested that integration.
5. Prefer one bounded edit batch after validation. The agent must not create or copy an intermediate candidate `App.vue` before writing the final project file.

Do not guess, invent, or leave placeholder asset paths. Do not translate a failed PixelRosetta export into handwritten substitute content. If the factual contract is incomplete or inconsistent, stop before modifying the target project and report the blocking diagnostics.

Project-direct mode bypasses only the generic Vue candidate SFC. It does not bypass design inspection, semantic tagging, Page Spec validation, real asset export, project-convention inspection, or final build and visual verification.

The project-direct completion gate is fail-closed:

1. Run `verify_project_delivery` only after all application source edits are finished.
2. Use the repository's real build script. Help output, dry runs, lint-only commands, and agent-authored summaries do not satisfy the build gate.
3. Provide the real served HTTP(S) URL and a unique, design-derived `expectedText` for each implemented page. A generated static preview, a redirected fallback page, shared generic text, or duplicated screenshot is not the implemented application page.
4. Keep every screenshot path returned by the gate and return the receipt path to the user.
5. Treat any non-zero build exit, inaccessible page, HTTP error, browser console/page error, Vite/Webpack/Next error overlay, missing expected content, or missing/empty screenshot as `blocked`.
6. Do not edit, replace, or recreate the receipt to turn a blocked result into a pass. Re-run the gate after fixing the project.

## Artifact-Generation and Guarded Repair

Use `generate_ui_code`, `convert_design_to_code`, integration packs, quality reports, handoff artifacts, and guarded repair tools only for standalone artifact delivery or when the user explicitly asks for those workflows. Keep conversion non-mutating until an explicit guarded apply step is requested.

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

In project-direct mode, inspect and reuse the target project's actual Vue components and adapters instead of asking PixelRosetta to generate a generic binding candidate. Existing project theme sources have priority. Use theme tokens or existing theme sources before shared overrides, and use per-component deep overrides only as a last resort. Do not introduce a UI library that is absent from or forbidden by the target project.

## Output Discipline

Place all generated artifacts, including PixelRosetta factual artifacts, in a dedicated directory inside the agent workspace, a system temporary directory, or an explicitly requested delivery directory. Do not infer an output location from the plugin installation path or the design file location, and do not write into the PixelRosetta plugin source directory unless the user explicitly requests that exact delivery location.

Use a task-specific workspace directory such as `.pixelrosetta/<task-id>/facts` for Page Specs, semantic evidence, previews, reports, and exported assets that should remain available to the agent. Use the system temporary directory for disposable factual artifacts. In project-direct mode, write application source only to the exact target project paths authorized by the user; never place candidate Vue source in the factual-artifact directory.

Return the factual artifact paths, changed project paths, the `verify_project_delivery` receipt path and screenshot paths, and any honest blockers. Avoid embedding large artifacts into chat when PixelRosetta has already written them to disk. In project-direct mode, never use a prose report as a substitute for the passing receipt.
