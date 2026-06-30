# PixelRosetta v6 Project Integration Pack Design

Date: 2026-07-01
Status: Draft for user review

## Context

PixelRosetta v5 added Vue 3 SFC generation, Component Binding Protocol v1, and
built-in Ant Design Vue and Vant adapter examples. v5.1 added read-only
project-aware binding: it scans an existing Vue project, detects local
components and theme facts, and writes reports such as
`project-context-report.json`, `project-component-adapter.json`,
`theme-patch-plan.json`, and `shared-overrides-plan.json`.

The remaining gap is practical project integration. v5.1 gives an agent enough
information to decide what should happen, but it does not package those
decisions into a stable, reusable, reviewable handoff. Agents still need to
interpret several reports, decide which changes belong together, and remember
project-specific choices across future conversions.

v6 turns project-aware analysis into a Project Integration Pack: a dry-run
integration bundle with explicit actions, stable component mapping memory,
adapter SDK v2 metadata, validation diagnostics, and an optional guarded apply
command.

## User Decisions

- v6 direction: move from read-only project awareness to a reviewable project
  integration loop.
- Default behavior: never mutate the target project.
- Apply behavior: only write project files through an explicit apply command or
  MCP tool call.
- Component libraries: continue supporting more than one library at the same
  time.
- Styling policy: prefer existing project theme, then official library defaults,
  then theme patch suggestions, then shared overrides, then component-scoped
  overrides, then DOM fallback.
- Vue slots: keep slot capability explicit so agents can reason about component
  + slot fit.

## Goals

- Generate a single Project Integration Pack artifact set from Vue component
  generation with `projectRoot`.
- Preserve v5.1 reports while adding a higher-level integration plan that agents
  can apply or review directly.
- Define Adapter SDK v2 as a stable, declarative protocol for third-party Vue
  component-library adapters.
- Support project-level component binding memory so future conversions reuse
  accepted project choices.
- Validate generated Vue integration decisions before an agent applies changes.
- Add a guarded apply path that can write only the actions described in a
  verified integration plan.
- Keep all project writes opt-in, auditable, reversible, and path-contained.
- Maintain deterministic output when no project root is provided.

## Non-Goals

- Fully automatic project mutation during `.sketch` conversion.
- Installing dependencies or running package-manager commands in the target
  project.
- Executing project JavaScript, Vite config, Vue components, or adapter code.
- Supporting every Vue component library in v6.
- Full Nuxt, Quasar, Element Plus, Tailwind, or mobile mini-program integration.
- Visual diff repair inside the target Vue project runtime.
- Replacing Agent Page Spec as the source of truth for design facts.

## Public Interface

### CLI

Dry-run pack generation:

```bash
node src/cli.js convert path/to/file.sketch \
  --target vue \
  --vue-profile component \
  --project-root /path/to/vue-project \
  --integration-pack \
  --out /tmp/pixelrosetta-vue
```

`--integration-pack` is explicit in the CLI, but it can become the default when
`target=vue`, `vueProfile=component`, and `projectRoot` are provided.

Apply a reviewed plan:

```bash
node src/cli.js apply-plan /tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json \
  --project-root /path/to/vue-project \
  --accept action.theme.ant-design-vue \
  --accept action.styles.shared-overrides
```

The apply command rejects the plan unless:

- the plan was produced for the same normalized project root;
- the plan hash matches the action bundle being applied;
- every target path remains under `projectRoot`;
- every target file still matches the recorded preflight hash, when a preflight
  hash is available;
- every action is explicitly accepted or marked `autoSafe`.

### MCP

`convert_design_to_code` accepts:

```json
{
  "target": "vue",
  "vueProfile": "component",
  "projectRoot": "/path/to/vue-project",
  "integrationPack": true
}
```

A new `apply_integration_plan` tool accepts:

```json
{
  "planFile": "/tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json",
  "projectRoot": "/path/to/vue-project",
  "acceptedActionIds": [
    "action.theme.ant-design-vue",
    "action.styles.shared-overrides"
  ]
}
```

MCP apply returns structured content with applied actions, skipped actions,
conflicts, diagnostics, and touched files. It never installs dependencies.

### Programmatic API

```ts
interface GenerateVueUiOptions {
  outDir: string;
  profile?: 'absolute' | 'component';
  componentBindingConfig?: ComponentBindingConfig | null;
  projectRoot?: string | null;
  integrationPack?: boolean;
  bindingMemoryFile?: string | null;
}

interface ApplyIntegrationPlanOptions {
  planFile: string;
  projectRoot: string;
  acceptedActionIds: string[];
  dryRun?: boolean;
}
```

## Architecture

```text
Design Source
  -> Agent Page Spec
  -> Vue Project Scanner
  -> Project Adapter Builder
  -> Adapter SDK v2 Normalizer
  -> Theme Resolver
  -> Component Binding Engine
  -> Integration Pack Builder
  -> Integration Validator
  -> Vue SFC Renderer
  -> Project Integration Pack
  -> Optional Guarded Apply
```

v6 keeps the existing v5.1 reports and adds an integration layer above them.
Lower-level reports remain useful for debugging; the integration plan becomes
the agent-facing contract for what to apply.

## Integration Pack Artifacts

When `integrationPack` is enabled, PixelRosetta writes these additional files:

```text
pixelrosetta.integration-plan.json
component-map.generated.json
adapter-lock.generated.json
integration-validation-report.json
usage-notes.md
patches/
```

`theme-patch-plan.json` and `shared-overrides-plan.json` remain in place from
v5.1 and are referenced by the integration plan.

### `pixelrosetta.integration-plan.json`

The integration plan is the top-level action manifest.

```json
{
  "schemaVersion": "pixelrosetta.integration-plan.v1",
  "createdAt": "2026-07-01T00:00:00.000Z",
  "source": {
    "designFile": "path/to/file.sketch",
    "pageSpecHash": "sha256:..."
  },
  "project": {
    "root": "/path/to/vue-project",
    "packageJsonHash": "sha256:...",
    "detectedVueVersion": "^3.5.0"
  },
  "policy": {
    "defaultMode": "dry-run",
    "allowProjectWrites": false,
    "allowPackageInstall": false
  },
  "actions": [
    {
      "id": "action.theme.ant-design-vue",
      "kind": "theme-patch",
      "library": "ant-design-vue",
      "targetPath": "src/theme/antd.ts",
      "operation": "patch",
      "risk": "medium",
      "confidence": 0.84,
      "requiresAcceptance": true,
      "preflight": {
        "targetHash": "sha256:..."
      },
      "evidence": [
        "theme.token.colorPrimary",
        "project.entry.usesConfigProvider"
      ]
    }
  ],
  "files": [
    {
      "path": "component-map.generated.json",
      "role": "component-map"
    }
  ],
  "diagnostics": []
}
```

Allowed action kinds:

- `create-generated-file`
- `update-generated-file`
- `theme-patch`
- `shared-style-override`
- `component-map-update`
- `manual-step`

The first v6 apply implementation should support generated file writes and
simple text patch actions. Complex or ambiguous edits become `manual-step`
actions with clear instructions.

### `component-map.generated.json`

The component map stores reusable project binding decisions.

```json
{
  "schemaVersion": "pixelrosetta.component-map.v1",
  "projectFingerprint": "sha256:...",
  "entries": [
    {
      "signature": {
        "role": "button",
        "intent": "primary-action",
        "visualBucket": {
          "height": "small",
          "radius": "medium",
          "fillFamily": "primary"
        }
      },
      "binding": {
        "library": "ant-design-vue",
        "component": "AButton",
        "props": {
          "type": "primary",
          "size": "small"
        },
        "slots": {
          "default": "text"
        },
        "stylePolicy": {
          "themeFirst": true,
          "allowSharedOverride": true,
          "allowComponentOverride": false
        }
      },
      "evidence": [
        "adapter.component.AButton.role.button",
        "theme.delta.controlHeight"
      ],
      "confidence": 0.9
    }
  ]
}
```

The map is generated into `outDir` by default. A later conversion can read it
through `bindingMemoryFile`. PixelRosetta does not write it into the project
unless an apply plan explicitly targets a project-owned config path.

### `adapter-lock.generated.json`

The adapter lock records which adapter catalogs and versions influenced the
binding result.

```json
{
  "schemaVersion": "pixelrosetta.adapter-lock.v1",
  "runtime": "vue3",
  "adapters": [
    {
      "id": "ant-design-vue",
      "adapterSdkVersion": 2,
      "libraryVersionRange": "^4",
      "detectedLibraryVersion": "^4.2.0",
      "catalogHash": "sha256:..."
    }
  ]
}
```

This gives agents a stable way to explain why the same design may bind
differently after a project upgrades its component library.

### `integration-validation-report.json`

The validation report aggregates quality gates:

- plan schema validity;
- path containment;
- package/library compatibility;
- import availability based on project scan;
- slot compatibility against adapter SDK v2 slot schema;
- theme coverage;
- shared override safety;
- unsupported or low-confidence bindings;
- apply blockers.

Validation status values:

- `pass`: no blocking issue.
- `warn`: usable, but requires human or agent review.
- `block`: apply command must reject the affected action.

### `usage-notes.md`

`usage-notes.md` is a concise agent-readable handoff. It explains:

- which library or local component family was selected;
- which theme changes should be preferred;
- which shared overrides are safe;
- which actions require review;
- how to call `apply-plan`;
- which diagnostics must be resolved manually.

## Adapter SDK v2

Adapter SDK v2 is a declarative, JSON-compatible protocol. It extends Component
Binding Protocol v1 without breaking existing v5 reports.

```json
{
  "schemaVersion": "pixelrosetta.adapter.v2",
  "id": "ant-design-vue",
  "displayName": "Ant Design Vue",
  "runtime": "vue3",
  "libraryVersionRange": "^4",
  "imports": {
    "AButton": {
      "source": "ant-design-vue",
      "name": "Button",
      "as": "AButton"
    }
  },
  "components": [
    {
      "name": "AButton",
      "roles": ["button", "primary-action", "secondary-action"],
      "props": {
        "type": {
          "kind": "enum",
          "values": ["primary", "default", "dashed", "link", "text"]
        },
        "size": {
          "kind": "enum",
          "values": ["large", "middle", "small"],
          "visualMapping": {
            "small": { "heightRange": [24, 32] },
            "middle": { "heightRange": [33, 40] },
            "large": { "heightRange": [41, 52] }
          }
        }
      },
      "slots": {
        "default": {
          "accepts": ["text", "inline-icon", "inline-node"],
          "required": false
        },
        "icon": {
          "accepts": ["icon"],
          "required": false
        }
      },
      "themeCapabilities": {
        "colorPrimary": {
          "kind": "token",
          "valueType": "color"
        },
        "controlHeight": {
          "kind": "token",
          "valueType": "number"
        }
      },
      "stylePolicy": {
        "allowThemePatch": true,
        "allowSharedOverride": true,
        "allowComponentOverride": false,
        "blockedSelectors": [":deep", "::v-deep"]
      }
    }
  ]
}
```

SDK v2 requirements:

- adapters are data, not executable code;
- every component declares roles, props, slots, theme capabilities, imports, and
  style policy;
- every style override capability is explicit;
- every slot has accepted content kinds;
- every adapter can be schema-validated before binding;
- v1 built-in adapters are normalized into v2 internally.

## Binding And Styling Policy

v6 keeps the existing priority model:

```text
node-level override
> project-local component
> registered library priority
> semantic confidence
> visual confidence
> DOM fallback
```

Styling resolution is:

```text
existing project theme
> adapter official defaults
> generated theme patch
> shared style override
> component-scoped override
> DOM fallback
```

The important v6 change is that the chosen style strategy becomes a reusable
entry in `component-map.generated.json`. If the design consistently needs a
smaller button than the library default, v6 should prefer a theme token or
shared override once, then reuse that choice across matching button signatures.
It should not emit unrelated per-node overrides for each button.

## Guarded Apply

Apply is a separate phase from conversion.

Apply flow:

```text
Read integration plan
  -> Validate schema and plan hash
  -> Verify project root and path containment
  -> Verify accepted actions
  -> Verify preflight file hashes
  -> Apply supported actions
  -> Write apply report
```

Apply rejects:

- paths outside `projectRoot`;
- unaccepted actions that require acceptance;
- package installation actions;
- destructive delete actions;
- actions whose preflight hashes no longer match;
- actions blocked by validation diagnostics;
- plans produced by a different project root.

Apply writes `pixelrosetta.apply-report.json` to the output directory. It
includes applied actions, skipped actions, conflicts, touched files, and
rollback hints. v6 does not need to implement automatic rollback; it must keep
the write set small and auditable.

## Data Flow

For dry-run generation:

1. Export Agent Page Spec from the design.
2. Generate Vue component output as v5 does today.
3. Scan project context when `projectRoot` is provided.
4. Normalize built-in, project-local, and external adapter catalogs into Adapter
   SDK v2.
5. Resolve effective themes and style policy.
6. Bind semantic nodes to components or DOM fallback.
7. Build component map entries from accepted binding decisions.
8. Build integration actions from theme, style, component map, and generated
   file needs.
9. Validate actions and write the integration pack.

For apply:

1. Read an existing integration plan.
2. Re-run safety checks against the current project tree.
3. Apply only supported accepted actions.
4. Emit an apply report.

## Error Handling

All errors should be surfaced as structured diagnostics, not silent fallback.

Diagnostic categories:

- `integration.projectRootInvalid`
- `integration.pathEscapesProject`
- `integration.planHashMismatch`
- `integration.preflightHashMismatch`
- `integration.actionNotAccepted`
- `integration.actionUnsupported`
- `adapter.schemaInvalid`
- `adapter.libraryVersionMismatch`
- `binding.slotIncompatible`
- `binding.lowConfidence`
- `style.themePreferred`
- `style.overrideBlocked`
- `style.sharedOverrideSuggested`

Conversion should still produce Vue output when pack generation has warnings.
Apply must fail for blocked actions.

## Testing Strategy

Unit tests:

- Adapter SDK v2 schema validation.
- v1 adapter normalization to v2.
- component map signature generation.
- integration plan action construction.
- path containment and preflight hash checks.
- validation diagnostic severity.

Fixture tests:

- Ant Design Vue project with project theme.
- Vant project with CSS variables.
- mixed Ant Design Vue + Vant project.
- project-local component candidates.
- slot-compatible and slot-incompatible components.
- shared override reuse for smaller-than-default component sizing.

CLI tests:

- `convert --integration-pack` writes all pack artifacts.
- `apply-plan --dry-run` reports actions without writing project files.
- `apply-plan` writes only accepted supported actions.
- default conversion with no `projectRoot` preserves v5 behavior.

MCP tests:

- `convert_design_to_code` returns pack artifacts when requested.
- `apply_integration_plan` rejects unsafe paths and unaccepted actions.
- structured content includes validation and apply reports.

Regression tests:

- no project files are modified during conversion.
- no dependency install command is invoked.
- no adapter JavaScript is executed.
- low-confidence bindings remain auditable and can fall back to DOM.

## Rollout

v6 implementation should land in this order:

1. Adapter SDK v2 schema and normalizer.
2. Integration pack builder and artifacts.
3. Binding memory generation and reuse.
4. Integration validator.
5. CLI/MCP dry-run pack exposure.
6. Guarded apply command for supported action kinds.
7. README and smoke test updates.

The first complete v6 should prioritize correctness, auditability, and agent
handoff quality over broad component-library coverage.
