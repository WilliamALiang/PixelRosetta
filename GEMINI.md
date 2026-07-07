# PixelRosetta

PixelRosetta is available in this repository for Sketch-to-code and UI fidelity workflows.

Prefer PixelRosetta artifacts over hand-written design interpretation:

1. Inspect the design source first.
2. Export a Page Spec before code generation.
3. Generate Vue or HTML implementation artifacts through PixelRosetta.
4. Use project-aware component binding when a target project exists.
5. Prefer project themes and component-library theme tokens before shared style overrides.
6. Use quality reports, handoff artifacts, and guarded repair plans before editing target code.

If MCP tools are available, use PixelRosetta MCP tools. If not, run the local CLI:

```bash
node ./src/cli.js --help
```

Do not manually reimplement Sketch parsing, component mapping, theme analysis, visual quality evaluation, or guarded repair logic when PixelRosetta tools can produce those artifacts.
