# PixelRosetta v5 Vue Component Binding Design

Date: 2026-06-29
Status: Draft for user review

## Context

PixelRosetta v4 can read supported `.sketch` files, emit Agent Page Spec, render HTML previews, run screenshot/diff/repair workflows, and generate source-traceable HTML and React artifacts. The current code generation layer is not yet Vue-aware: `src/codegen/` contains HTML and React generators, CLI generation supports `html|react`, and MCP `generate_ui_code` documents only `html` and `react`.

v5 adds Vue as a first-class target, but the larger goal is not merely `.sketch -> App.vue`. The design must let agents produce Vue code that can fit existing projects and component libraries without hard-coding one UI kit or forcing brittle per-node CSS overrides.

## Goals

- Add Vue 3 Single File Component output with scoped CSS.
- Treat Vue as a first-class codegen target alongside HTML and React.
- Extract shared codegen utilities so HTML, React, and Vue preserve source traceability consistently.
- Define Component Binding Protocol v1 before implementing adapters.
- Support multiple component libraries in the same output through a library registry and per-node binding decisions.
- Ship two built-in adapter examples: Ant Design Vue and Vant.
- Prefer existing project theme configuration, then official library defaults, before computing design deltas.
- Prefer theme-token solutions before shared style overrides, component overrides, or DOM fallback.
- Model Vue slots explicitly so agents understand component + slot conversion decisions.
- Keep every mapping auditable through confidence, reasons, candidate lists, and fallback diagnostics.

## Non-Goals

- Full Nuxt project scaffolding.
- Tailwind output in v5.
- Multi-file Vue component trees by default.
- Automatic mutation of an existing project's theme files without explicit caller approval.
- Arbitrary JavaScript execution inside adapter definitions.
- Pixel-perfect claims for unsupported Sketch features or unsafe component-library overrides.
- Exhaustive Ant Design Vue or Vant coverage in the first implementation.

## Architecture

v5 keeps Agent Page Spec as the factual boundary:

```text
Design Source
  -> Agent Page Spec
  -> Shared Codegen Model
  -> Semantic Model
  -> Library Fit And Theme Delta Analysis
  -> Component Binding Protocol v1
  -> Vue SFC Renderer
  -> App.vue + generation-report.json
```

### Shared Codegen Layer

The shared codegen layer owns framework-neutral generation concerns:

- Stable node and component naming.
- Source layer id serialization.
- Geometry and style fact extraction.
- CSS value serialization.
- Asset URL resolution.
- Generation report writing.
- Profile handling for `absolute` and `component`.

HTML, React, and Vue generators should consume this shared layer rather than duplicating source-trace and style logic.

### Vue SFC Renderer

The Vue renderer emits:

```text
App.vue
generation-report.json
```

`App.vue` uses Vue 3 SFC syntax:

```vue
<script setup>
import { Button as AButton } from 'ant-design-vue';
import { Button as VanButton } from 'vant';
</script>

<template>
  <main class="pr-artboard" data-source-layer-ids="artboard-1">
    ...
  </main>
</template>

<style scoped>
...
</style>
```

Profiles:

- `absolute`: maximize visual reconstruction with source-traceable DOM and scoped CSS.
- `component`: use Component Binding Protocol v1 to bind eligible semantic nodes to Vue component-library components. Low-confidence or unsafe nodes fall back to source-traceable DOM.

## Component Binding Protocol v1

Protocol id:

```json
{
  "protocolVersion": "pixelrosetta.component-binding.v1",
  "runtime": "vue3"
}
```

The protocol has four stable inputs:

- `semanticNode`: framework-neutral meaning inferred from Agent Page Spec.
- `componentLibraries`: registered adapter catalogs and project-local components.
- `effectiveThemes`: project theme plus official adapter defaults for each library.
- `projectOverrides`: caller-provided binding, disable, theme, and style policies.

It produces one stable output per bindable node:

- selected library component, or DOM fallback.
- props, attrs, imports, slots, wrapper styles, and safe theme/style resolutions.
- candidate list, confidence score, reasons, and diagnostics.

### Semantic Node

Component adapters do not read Sketch internals directly. They consume semantic nodes:

```json
{
  "id": "semantic-primary-submit",
  "role": "button",
  "intent": "primary-action",
  "state": "default",
  "content": {
    "text": "Submit"
  },
  "visual": {
    "width": 120,
    "height": 40,
    "radius": 6,
    "fill": "#1677ff",
    "fontSize": 14
  },
  "sourceLayerIds": ["primary-submit"]
}
```

Semantic role detection is separate from component binding. Replacing Vant with Ant Design Vue must not require redoing Sketch parsing or role inference.

### Library Registry

Projects can register more than one library. v5 must not assume a single global `componentLibrary`.

```json
{
  "componentLibraries": [
    {
      "id": "project-local",
      "priority": 100
    },
    {
      "id": "ant-design-vue",
      "priority": 80
    },
    {
      "id": "vant",
      "priority": 60
    }
  ],
  "threshold": 0.82
}
```

Each node chooses independently. A single SFC may import components from multiple libraries when project policy allows it:

```vue
<script setup>
import { Button as AButton } from 'ant-design-vue';
import { Card as VanCard } from 'vant';
</script>
```

Selection priority:

```text
node-level override
> project-local component
> registered library priority
> semantic confidence
> visual confidence
> DOM fallback
```

Library priority never overrides an explicit node-level override.

### Adapter Catalog

Adapters are declarative JSON-compatible catalogs. They describe component capability; they do not execute arbitrary code.

```json
{
  "protocolVersion": "pixelrosetta.component-binding.v1",
  "id": "ant-design-vue",
  "displayName": "Ant Design Vue",
  "libraryVersionRange": "^4",
  "runtime": "vue3",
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
        "type": ["primary", "default", "dashed", "link", "text"],
        "size": ["large", "middle", "small"],
        "disabled": "boolean",
        "shape": ["default", "circle", "round"]
      }
    }
  ]
}
```

Built-in v5 adapter scope:

```text
Ant Design Vue:
- Button -> AButton
- Input -> AInput
- Card -> ACard
- Image -> AImage
- Tag / Badge -> ATag / ABadge
- Container / Text -> DOM fallback

Vant:
- Button -> VanButton
- Field / Input -> VanField
- Cell / Card-like row -> VanCell / VanCard
- Image -> VanImage
- Tag / Badge -> VanTag / VanBadge
- Container / Text -> DOM fallback
```

## Effective Theme Resolution

Before mapping nodes to components, v5 must resolve the theme actually in effect.

```text
existing project theme configuration
> adapter official default theme
> design token/style facts
> theme delta
> safe shared override
> component scoped override
> DOM fallback
```

The effective theme is:

```text
Effective Library Theme = project theme overrides + library default theme
```

Example:

```json
{
  "library": "ant-design-vue",
  "themeSource": {
    "projectConfig": "src/theme/antd.ts",
    "libraryDefaults": "adapter:ant-design-vue@4"
  },
  "effectiveTheme": {
    "colorPrimary": "#0ea5e9",
    "borderRadius": 6,
    "controlHeight": 32
  }
}
```

If no project theme exists, the adapter official default theme becomes the baseline:

```json
{
  "library": "vant",
  "themeSource": {
    "projectConfig": null,
    "libraryDefaults": "adapter:vant@4"
  },
  "effectiveTheme": {
    "primaryColor": "#1989fa",
    "buttonBorderRadius": "2px"
  }
}
```

Theme-capable deltas must be represented as theme changes before any shared style override is considered.

## Library Fit And Theme Delta Analysis

v5 performs library-level fit analysis before node-level binding:

```json
{
  "libraryFit": [
    {
      "library": "ant-design-vue",
      "overallConfidence": 0.86,
      "componentCoverage": 0.74,
      "themeDeltaCost": 0.18,
      "recommended": true
    },
    {
      "library": "vant",
      "overallConfidence": 0.62,
      "componentCoverage": 0.58,
      "themeDeltaCost": 0.41,
      "recommended": false
    }
  ]
}
```

This prevents two bad outcomes:

- Avoiding component libraries entirely and recreating common controls as raw DOM.
- Using component libraries but correcting every instance with brittle CSS overrides.

The fit analysis should identify reusable theme deltas such as density, radius, color, typography, and control height. For example:

```json
{
  "targetLibrary": "ant-design-vue",
  "themeDelta": {
    "colorPrimary": {
      "current": "#1677ff",
      "target": "#2563eb",
      "strategy": "theme-token"
    },
    "controlHeight": {
      "current": 32,
      "target": 28,
      "strategy": "theme-token"
    }
  }
}
```

For Vant, CSS variables are the preferred theme mechanism when declared by the adapter:

```css
.pr-vant-theme {
  --van-primary-color: #2563eb;
  --van-button-border-radius: 4px;
  --van-button-default-height: 28px;
}
```

For Ant Design Vue, token recommendations are reported first:

```json
{
  "themeResolution": {
    "library": "ant-design-vue",
    "strategy": "theme-token",
    "mappedTokens": {
      "colorPrimary": "#2563eb",
      "borderRadius": 4,
      "controlHeight": 28
    },
    "remainingDeltas": [
      {
        "property": "button.paddingInline",
        "reason": "No safe theme token configured in adapter v1"
      }
    ]
  }
}
```

Generated artifacts should include `theme-delta-report.json`. PixelRosetta should not mutate existing project theme files unless a future command explicitly asks to apply the patch.

## Style Ownership And Override Policy

Every component may declare a style policy. This policy controls which deltas can be expressed safely after theme resolution.

Decision order:

```text
theme tokens
> component props
> component library CSS variables
> project-level shared class or wrapper style
> scoped class override
> deep selector only when explicitly allowed
> DOM fallback
```

Example:

```json
{
  "library": "ant-design-vue",
  "component": "AButton",
  "stylePolicy": {
    "mode": "theme-first",
    "allowInlineStyle": false,
    "allowSharedOverride": true,
    "allowScopedClass": true,
    "allowDeepSelector": false,
    "allowedProperties": ["width", "height", "margin", "font-size"],
    "blockedProperties": ["display", "position", "internal-padding"],
    "preferProps": {
      "intent.primary-action": { "type": "primary" },
      "shape.round": { "shape": "round" },
      "size.large": { "size": "large" }
    }
  }
}
```

Vant example:

```json
{
  "library": "vant",
  "component": "VanButton",
  "stylePolicy": {
    "mode": "theme-first",
    "allowInlineStyle": false,
    "allowSharedOverride": true,
    "allowScopedClass": true,
    "allowDeepSelector": false,
    "allowedCssVars": [
      "--van-button-primary-background",
      "--van-button-border-radius",
      "--van-button-default-height"
    ]
  }
}
```

If the design can only be matched by a blocked internal override, the candidate component loses confidence or falls back to DOM. v5 must not emit fragile deep selectors by default.

## Slot Binding Model

Vue component conversion must model slots explicitly.

```text
Page Spec tree
  -> Semantic Regions
  -> Component Candidate
  -> Slot Contract
  -> Slot Assignment
  -> Vue Renderer
```

### Slot Contract

Adapters declare slots and acceptable content:

```json
{
  "library": "ant-design-vue",
  "component": "ACard",
  "roles": ["card", "panel"],
  "slots": [
    {
      "name": "title",
      "accepts": ["text", "icon-text"],
      "required": false,
      "regionHints": ["top", "header"],
      "maxNodes": 2
    },
    {
      "name": "extra",
      "accepts": ["button", "link", "tag"],
      "required": false,
      "regionHints": ["top-right", "actions"]
    },
    {
      "name": "default",
      "accepts": ["text", "image", "container", "list", "form"],
      "required": true,
      "regionHints": ["body", "center"]
    }
  ]
}
```

Vant example:

```json
{
  "library": "vant",
  "component": "VanCell",
  "slots": [
    {
      "name": "title",
      "accepts": ["text", "icon-text"],
      "regionHints": ["left", "main"]
    },
    {
      "name": "value",
      "accepts": ["text", "tag", "status"],
      "regionHints": ["right"]
    },
    {
      "name": "label",
      "accepts": ["text"],
      "regionHints": ["below-title", "subtitle"]
    },
    {
      "name": "right-icon",
      "accepts": ["icon"],
      "regionHints": ["far-right"]
    }
  ]
}
```

### Semantic Regions

The semantic layer groups children into regions before slot assignment:

```json
{
  "role": "card",
  "regions": [
    {
      "id": "card-header",
      "role": "header",
      "position": "top",
      "children": ["title-text", "more-button"]
    },
    {
      "id": "card-body",
      "role": "body",
      "position": "center",
      "children": ["hero-image", "summary-text"]
    }
  ]
}
```

### Slot Assignment

Slot assignment is auditable:

```json
{
  "component": "ACard",
  "slotAssignments": [
    {
      "slot": "title",
      "sourceLayerIds": ["card-title"],
      "confidence": 0.92,
      "reasons": ["region.header", "position.top", "text.short"]
    },
    {
      "slot": "extra",
      "sourceLayerIds": ["more-button"],
      "confidence": 0.86,
      "reasons": ["region.actions", "position.top-right", "role.button"]
    },
    {
      "slot": "default",
      "sourceLayerIds": ["hero-image", "summary-text"],
      "confidence": 0.81,
      "reasons": ["region.body"]
    }
  ]
}
```

Generated Vue:

```vue
<ACard data-source-layer-ids="card-root">
  <template #title>
    Title
  </template>

  <template #extra>
    <AButton type="link">More</AButton>
  </template>

  <img class="hero-image" data-source-layer-ids="hero-image" />
  <p data-source-layer-ids="summary-text">Summary</p>
</ACard>
```

Slot confidence thresholds:

```text
slot confidence >= threshold: use named slot
0.6 <= confidence < threshold: place in default slot and report suggestion
confidence < 0.6: preserve DOM structure or fallback
```

## Binding Result

Every binding returns a framework-independent result consumed by the Vue renderer:

```json
{
  "kind": "library-component",
  "library": "ant-design-vue",
  "component": "AButton",
  "import": {
    "source": "ant-design-vue",
    "name": "Button",
    "as": "AButton"
  },
  "props": {
    "type": "primary",
    "size": "large"
  },
  "attrs": {
    "data-source-layer-ids": "primary-submit"
  },
  "slots": {
    "default": "Submit"
  },
  "confidence": 0.91,
  "fallback": false,
  "reasons": ["role.button", "intent.primary-action", "color.primary"]
}
```

Fallback:

```json
{
  "kind": "dom-fallback",
  "element": "button",
  "className": "pr-primary-submit",
  "sourceLayerIds": ["primary-submit"],
  "confidence": 0.58,
  "fallback": true,
  "reasons": ["below-threshold", "unsafe-style-delta"]
}
```

## Project Overrides

Projects can override bindings without changing PixelRosetta core:

```json
{
  "componentLibraries": [
    { "id": "project-local", "priority": 100 },
    { "id": "ant-design-vue", "priority": 80 },
    { "id": "vant", "priority": 60 }
  ],
  "threshold": 0.82,
  "overrides": [
    {
      "sourceLayerIds": ["primary-submit"],
      "use": {
        "library": "project-local",
        "component": "XPrimaryButton"
      }
    }
  ],
  "disable": [
    {
      "library": "vant",
      "component": "VanDialog"
    }
  ],
  "style": {
    "allowDeepSelector": false
  }
}
```

Override priority:

```text
sourceLayerIds override
> semantic role override
> project-local catalog
> registered adapter catalog
> DOM fallback
```

## CLI And MCP Interface

CLI:

```bash
node src/cli.js generate path/to/file.sketch --target vue --profile default --out /tmp/pixelrosetta-vue
node src/cli.js convert path/to/file.sketch --target vue --vue-profile absolute --out /tmp/pixelrosetta-vue
node src/cli.js convert path/to/file.sketch --target vue --vue-profile component --component-binding-config pixelrosetta.components.json --out /tmp/pixelrosetta-vue
```

MCP:

- `generate_ui_code` supports `target: "vue"`.
- Add `convert_design_to_code` for `target: "html" | "react" | "vue"`.
- Keep `convert_design_to_react` for compatibility.
- `convert_design_to_code` accepts:
  - `designFile`
  - `outDir`
  - `target`
  - `profile`
  - `vueProfile`
  - `componentBindingConfig`

## Reports

Vue generation writes:

```text
App.vue
generation-report.json
theme-delta-report.json
component-bindings-report.json
```

`generation-report.json` includes:

```json
{
  "target": "vue",
  "profile": "component",
  "protocolVersion": "pixelrosetta.component-binding.v1",
  "files": [
    { "path": "/tmp/vue/App.vue", "role": "vue-sfc" },
    { "path": "/tmp/vue/generation-report.json", "role": "report" }
  ],
  "diagnostics": []
}
```

`component-bindings-report.json` includes per-node decisions:

```json
{
  "sourceLayerIds": ["primary-submit"],
  "semanticRole": "button",
  "candidates": [
    {
      "library": "project-local",
      "component": "XPrimaryButton",
      "confidence": 0.95
    },
    {
      "library": "ant-design-vue",
      "component": "AButton",
      "confidence": 0.91
    },
    {
      "library": "vant",
      "component": "VanButton",
      "confidence": 0.84
    }
  ],
  "selected": {
    "library": "project-local",
    "component": "XPrimaryButton"
  },
  "styleResolution": {
    "themeTokensApplied": {
      "controlHeight": 28
    },
    "propsApplied": {
      "type": "primary"
    },
    "cssVarsApplied": {},
    "wrapperStyle": {},
    "ignored": ["internal-padding"],
    "fallback": false
  },
  "slotAssignments": [],
  "fallback": false,
  "reasons": ["node.override"]
}
```

Agent hints are allowed in reports when they explain deterministic decisions:

```json
{
  "agentHints": [
    "card-title was assigned to ACard#title because it is top aligned and short text.",
    "The button height delta was represented through the Ant Design Vue controlHeight token before any CSS override was considered."
  ]
}
```

## Testing Strategy

- Shared codegen utility tests for naming, source trace, style serialization, and report shape.
- Vue generator tests for `absolute` profile.
- Vue generator tests for `component` profile with DOM fallback.
- Component Binding Protocol tests for schema, library registry, priority, and candidate scoring.
- Ant Design Vue adapter tests for Button, Input, Card, Image, Tag, and Badge mappings.
- Vant adapter tests for Button, Field, Cell/Card, Image, Tag, and Badge mappings.
- Effective theme tests for project theme precedence over official defaults.
- Theme delta tests proving theme-token output is preferred over shared style override.
- Style policy tests proving blocked internal overrides force fallback or confidence reduction.
- Slot binding tests for ACard and VanCell slot contracts.
- CLI tests for `generate --target vue` and `convert --target vue`.
- MCP tests for `generate_ui_code target=vue` and `convert_design_to_code target=vue`.
- Existing `pnpm test` must remain green.

## Success Criteria

- Agents can call PixelRosetta and produce Vue 3 SFC output from supported `.sketch` sources.
- Vue output preserves source layer traceability.
- The same output can mix Ant Design Vue, Vant, project-local components, and DOM fallback when policy allows.
- Existing project theme settings are resolved before official defaults.
- Theme-capable deltas are emitted as theme changes before any shared style override.
- Unsafe deep/internal style overrides are not emitted by default.
- Slot assignments are explicit, auditable, and useful to downstream agents.
- Every component binding decision includes candidates, confidence, reasons, and fallback status.
