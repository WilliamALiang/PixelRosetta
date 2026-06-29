# PixelRosetta v5.1 Project-Aware Binding Design

Date: 2026-06-29
Status: Draft for user review

## Context

PixelRosetta v5 added Vue 3 SFC generation and Component Binding Protocol v1.
It can bind semantic Page Spec nodes to Ant Design Vue, Vant, or DOM fallback,
and it emits theme and binding reports for Vue `component` profile output.

The remaining gap is real-project fit. v5 has the right protocol boundaries,
but it does not yet inspect the target Vue project. It assumes built-in adapter
defaults and does not know whether the project already uses Ant Design Vue,
Vant, custom components, `ConfigProvider`, CSS variables, or local design
tokens.

v5.1 adds project-aware binding: a read-only project scan plus executable patch
plans. The scanner improves component and theme decisions without mutating the
target project.

## User Decisions

- v5.1 scope: project-aware binding.
- Project access mode: read-only scan plus generated patch suggestions.
- Default behavior: never modify the existing project source tree.
- Patch application is out of scope for v5.1 and can become a later explicit
  command.

## Goals

- Add optional `projectRoot` input for Vue component generation.
- Read existing Vue project context without executing project code.
- Detect installed UI libraries, versions, entry files, theme sources, and local
  component candidates.
- Generate a project-local adapter from discovered components.
- Prefer project-local components before built-in library adapters when
  confidence is high.
- Resolve existing project theme settings before adapter official defaults.
- Emit patch plans for theme changes and shared style overrides instead of
  modifying project files.
- Make every project-aware decision auditable through reports, diagnostics,
  confidence, reasons, and source file references.
- Preserve v5 behavior when `projectRoot` is omitted.

## Non-Goals

- Applying patch plans to project files.
- Running, importing, bundling, or type-checking the user's Vue project.
- Installing Ant Design Vue, Vant, or any project dependency.
- Executing `vite.config.*`, `main.ts`, component modules, or arbitrary adapter
  JavaScript.
- Perfect static analysis for every Vue/TypeScript pattern.
- Full Nuxt, Quasar, Element Plus, or Tailwind integration in v5.1.
- Replacing Component Binding Protocol v1.

## Public Interface

### CLI

```bash
node src/cli.js convert path/to/file.sketch \
  --target vue \
  --vue-profile component \
  --project-root /path/to/vue-project \
  --out /tmp/pixelrosetta-vue
```

`generate --target vue` also accepts `--project-root`, but project-aware binding
only affects `profile=component`.

### MCP

```json
{
  "designFile": "path/to/file.sketch",
  "outDir": "/tmp/pixelrosetta-vue",
  "target": "vue",
  "vueProfile": "component",
  "projectRoot": "/path/to/vue-project"
}
```

`convert_design_to_code` is the primary MCP entry point. `generate_ui_code`
accepts the same `projectRoot` field for target `vue`.

### Programmatic API

```ts
interface GenerateVueUiOptions {
  outDir: string;
  profile?: 'absolute' | 'component';
  componentBindingConfig?: ComponentBindingConfig | null;
  projectRoot?: string | null;
}
```

## Architecture

```text
Design Source
  -> Agent Page Spec
  -> Vue Project Scanner (optional, read-only)
  -> Project Context Report
  -> Project Adapter Builder
  -> Theme Resolver
  -> Theme Patch Planner
  -> Shared Override Planner
  -> Component Binding Engine
  -> Vue SFC Renderer
  -> Reports And Patch Plans
```

Project scanning is an optional side input. Agent Page Spec remains the factual
design boundary. Existing design import, Page Spec export, and absolute Vue
rendering do not depend on project scanning.

## New Modules

### `src/codegen/binding/project-scan.js`

Reads a target Vue project and emits normalized project context.

Inputs:

- `projectRoot`
- optional scanner limits, such as maximum files and maximum file size

Output:

- dependency facts from `package.json`
- detected Vue entry files
- detected UI libraries and versions
- theme source candidates
- local component candidates
- diagnostics

The scanner only reads files under `projectRoot`. It must reject paths that
escape the project root after normalization.

### `src/codegen/binding/project-adapter.js`

Builds a declarative `project-local` adapter from scan results.

Responsibilities:

- Turn local components into Component Binding Protocol-compatible catalog
  entries.
- Infer roles from component names, file paths, props, and slot names.
- Preserve source file references for audit.
- Assign conservative confidence when props or slots cannot be determined.

### `src/codegen/binding/patch-plan.js`

Produces suggested changes but does not apply them.

Patch plan artifacts are JSON. They are designed for agents to inspect and
apply later through an explicit future command.

Responsibilities:

- Theme token patch suggestions.
- CSS variable patch suggestions.
- Shared style override suggestions.
- Rejected unsafe override diagnostics.

## Project Scan Details

### Dependency Detection

Read `package.json` when present:

```json
{
  "dependencies": {
    "vue": "^3.5.0",
    "ant-design-vue": "^4.2.0",
    "vant": "^4.9.0"
  }
}
```

Detected libraries:

- `vue`
- `ant-design-vue`
- `vant`

For v5.1, dependency detection does not install or resolve packages. It only
reports declared versions.

### Entry File Detection

Candidate entry files:

- `src/main.ts`
- `src/main.js`
- `src/main.mts`
- `src/App.vue`
- `vite.config.ts`
- `vite.config.js`

Static text extraction can detect:

- imports from `ant-design-vue`
- imports from `vant`
- `app.use(...)`
- `ConfigProvider`
- Vant CSS imports
- project theme module imports

The scanner records evidence lines and source paths. It does not execute these
files.

### Theme Discovery

Theme source candidates:

- Ant Design Vue `ConfigProvider` theme token objects.
- imported theme modules such as `src/theme/antd.ts`.
- Vant CSS variable files.
- `src/styles/**/*.css`
- `src/styles/**/*.scss`
- `src/styles/**/*.less`
- CSS custom properties beginning with `--van-`.

Theme facts are normalized into:

```json
{
  "library": "ant-design-vue",
  "source": "src/theme/antd.ts",
  "tokens": {
    "colorPrimary": "#1677ff",
    "controlHeight": 32,
    "borderRadius": 6
  },
  "confidence": 0.82,
  "reasons": ["theme.token.colorPrimary", "config-provider.import"]
}
```

For Vant:

```json
{
  "library": "vant",
  "source": "src/styles/vant.css",
  "cssVars": {
    "--van-primary-color": "#1989fa",
    "--van-button-border-radius": "2px"
  },
  "confidence": 0.78,
  "reasons": ["css-var.--van-primary-color"]
}
```

Theme discovery is best-effort. Ambiguous or dynamic theme expressions become
diagnostics and do not block generation.

### Local Component Discovery

Candidate roots:

- `src/components`
- `src/shared/components`
- `src/ui`
- export barrels such as `src/components/index.ts`

The scanner reads `.vue`, `.ts`, `.tsx`, and `.js` files. v5.1 uses conservative
static extraction:

- component name from file name, `name:`, or `defineOptions({ name })`
- props from `defineProps`, `props: {}`, or TypeScript interface names when
  obvious
- emits from `defineEmits`
- slot names from `defineSlots`, `<slot name="...">`, or common template slot
  usage
- import/export names from barrel files

Example normalized component:

```json
{
  "name": "BaseButton",
  "file": "src/components/BaseButton.vue",
  "roles": ["button", "primary-action", "secondary-action"],
  "props": {
    "type": ["primary", "default"],
    "size": ["sm", "md", "lg"],
    "disabled": "boolean"
  },
  "slots": [
    { "name": "default", "accepts": ["text", "icon-text"] },
    { "name": "icon", "accepts": ["icon"] }
  ],
  "confidence": 0.78,
  "reasons": ["name.button", "prop.disabled", "slot.default"]
}
```

## Binding Priority

When `projectRoot` is present, adapter order becomes:

```text
node-level override
> project-local adapter
> project-installed library adapter
> built-in library adapter default
> DOM fallback
```

Installed-library evidence can raise a library's fit score, but it does not
force every node to use that library. Each node still chooses independently.

## Theme Priority

Theme resolution order:

```text
project discovered theme
> explicit componentBindingConfig.theme override
> adapter official defaults
> theme delta
> shared override patch plan
> DOM fallback
```

`componentBindingConfig.theme` is a v5.1 extension point. Existing v5 configs
without a `theme` field remain valid.

If a design difference can be expressed through a known theme token or CSS
variable, v5.1 must report it as a theme patch before suggesting shared style
overrides.

## Patch Plan Artifacts

### `project-context-report.json`

Summarizes what was discovered:

```json
{
  "projectRoot": "/path/to/vue-project",
  "dependencies": {
    "vue": "^3.5.0",
    "ant-design-vue": "^4.2.0",
    "vant": "^4.9.0"
  },
  "entryFiles": ["src/main.ts", "src/App.vue"],
  "uiLibraries": [
    {
      "id": "ant-design-vue",
      "version": "^4.2.0",
      "installed": true,
      "evidence": ["package.json", "src/main.ts"]
    }
  ],
  "themeSources": [],
  "localComponents": [],
  "diagnostics": []
}
```

### `project-component-adapter.json`

Declarative adapter generated from local components:

```json
{
  "protocolVersion": "pixelrosetta.component-binding.v1",
  "id": "project-local",
  "runtime": "vue3",
  "displayName": "Project Local Components",
  "imports": {
    "BaseButton": {
      "source": "@/components/BaseButton.vue",
      "name": "default",
      "as": "BaseButton"
    }
  },
  "components": []
}
```

### `theme-patch-plan.json`

Suggested theme edits:

```json
{
  "patches": [
    {
      "id": "theme-ant-color-primary",
      "library": "ant-design-vue",
      "targetFile": "src/theme/antd.ts",
      "strategy": "theme-token",
      "operation": "set-token",
      "path": "theme.token.colorPrimary",
      "current": "#1677ff",
      "suggested": "#2563eb",
      "confidence": 0.86,
      "reasons": ["design.primary-button.fill", "adapter.themeCapabilities.tokens.colorPrimary"]
    }
  ],
  "diagnostics": []
}
```

### `shared-overrides-plan.json`

Suggested shared style overrides when theme cannot safely absorb the delta:

```json
{
  "patches": [
    {
      "id": "override-button-height",
      "scope": "shared-class",
      "selector": ".pr-bind-a-button",
      "properties": {
        "height": "28px"
      },
      "component": "AButton",
      "library": "ant-design-vue",
      "confidence": 0.72,
      "reasons": ["theme.token.unavailable", "stylePolicy.allowSharedOverride"]
    }
  ],
  "rejected": [
    {
      "component": "AButton",
      "property": "internal-padding",
      "reason": "Deep selectors are disabled by default"
    }
  ]
}
```

## Vue Output Changes

When `profile=component` and `projectRoot` is present, `generateVueUi` writes:

- `App.vue`
- `generation-report.json`
- `theme-delta-report.json`
- `component-bindings-report.json`
- `project-context-report.json`
- `project-component-adapter.json`
- `theme-patch-plan.json`
- `shared-overrides-plan.json`

When `projectRoot` is absent, v5.1 writes the same artifacts as v5.

## Report Integration

`component-bindings-report.json` should include references to project evidence:

```json
{
  "selected": {
    "library": "project-local",
    "component": "BaseButton"
  },
  "candidates": [
    {
      "library": "project-local",
      "component": "BaseButton",
      "confidence": 0.9,
      "reasons": ["role.button", "project.component.name", "prop.disabled"],
      "evidence": ["src/components/BaseButton.vue"]
    }
  ]
}
```

`theme-delta-report.json` should distinguish:

- discovered project theme baseline
- adapter default baseline
- suggested theme patch
- residual style override need

## Error Handling And Diagnostics

Project scan failures are diagnostics, not fatal errors, unless `projectRoot`
does not exist or escapes allowed paths.

Examples:

- `project.packageJsonMissing`
- `project.entryNotFound`
- `project.themeDynamicExpression`
- `project.componentParsePartial`
- `project.fileSkippedTooLarge`
- `project.pathOutsideRoot`

Generation should continue with built-in adapters when project scan confidence
is insufficient.

## Security And Safety

- No project code execution.
- No package installation.
- No runtime import of project files.
- No writes under `projectRoot`.
- No deep selectors emitted by default.
- No adapter JavaScript execution.
- Scanner follows configured file size and count limits.
- Scanner records every file read in `project-context-report.json`.

## Compatibility

- Existing HTML, React, and Vue absolute output remain unchanged.
- Existing Vue component profile behavior remains unchanged when `projectRoot`
  is not provided.
- `componentLibraries` remains plural and supports multiple libraries.
- `convert_design_to_react` remains supported.
- `convert_design_to_code target=vue` gains `projectRoot`.

## Testing Strategy

Use Node's built-in test runner.

Required test coverage:

- Project scanner reads package dependencies without executing code.
- Scanner detects Ant Design Vue and Vant from `package.json` and entry files.
- Scanner detects theme token and CSS variable candidates.
- Scanner discovers local Vue components with props and slots.
- Project adapter builder emits a declarative `project-local` adapter.
- Vue component generation writes the four new project-aware artifacts only when
  `projectRoot` is provided.
- Binding engine prefers high-confidence project-local components before
  built-in adapters.
- Theme patch plan is emitted before shared override plan.
- Shared override planner rejects blocked deep/internal overrides.
- CLI and MCP pass `projectRoot` through to Vue generation.
- Existing v5 tests still pass when `projectRoot` is omitted.

## Implementation Notes

- Keep project-aware logic under `src/codegen/binding/` so Vue codegen remains a
  thin orchestrator.
- Prefer JSON-compatible data structures for scanner outputs and patch plans.
- Keep patch plans deterministic: sort files, components, patches, and
  diagnostics by stable keys.
- Do not add network-required runtime dependencies.
- If richer parsing is needed later, add it behind the same normalized scanner
  output contract.

## Risks

- Static component inference may be incomplete for dynamic Vue patterns.
  Mitigation: use conservative confidence and diagnostics.
- Theme files can be arbitrary TypeScript. Mitigation: read only static object
  and CSS variable patterns; report dynamic expressions as diagnostics.
- Local component names may be misleading. Mitigation: require multiple signals
  for high confidence and keep DOM fallback safe.
- Patch plans may be applied incorrectly by downstream agents. Mitigation:
  include target files, current values, suggested values, confidence, and
  reasons for every patch.

## Open Follow-Ups Outside v5.1

- Explicit `apply_theme_patch` command.
- Nuxt-specific project scanning.
- Additional built-in adapters such as Element Plus.
- Real named-slot rendering in generated Vue templates.
- Optional use of a full Vue SFC parser if the project accepts a dependency.
