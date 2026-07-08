# PixelRosetta v14.1 Structure And Asset Fidelity Design

## Purpose

v14.1 focuses on high-fidelity Sketch-to-DOM conversion. The primary goal is to
render a nested DOM preview from the same Sketch-derived `layoutTree` that later
feeds generated UI, so a passing preview is meaningful evidence for real output.
Component planning, component libraries, and optional open-source providers are
supporting capabilities, not the first acceptance gate.

## Professional Calibration

This spec is intentionally strict about claims:

- `preview.html` being non-empty is not enough. It must use the structured
  `layoutTree`, preserve parent-relative geometry, and collapse replacement
  assets consistently with generated Vue output.
- `dom-fidelity-report.json` is evidence for the facts present in a specific
  Page Spec. It is not a global claim that every Sketch feature is exact.
  `approximate`, `unsupported`, or absent categories must block production-ready
  claims for affected visuals.
- Open-source libraries are upgrade tracks, not automatic accuracy gains. A
  library becomes part of the production path only after it has a provider
  boundary, tests, diagnostics, and a no-dependency fallback.
- Resource/cut bitmap assets are the safest source for complex icons and vector
  combinations. If the matching resource is vector-only and no designer bitmap
  bytes exist, PixelRosetta may use a bounded generated raster fallback only
  when the optional rasterizer is available and the node is small, text-free,
  non-symbol-instance, coordinate-safe, and not a generic primitive such as
  `矩形`, `路径`, `形状`, `编组`, `Vector`, `rectangle`, `group`, or `path`.
  Otherwise it must report `unavailable` instead of silently treating SVG
  reconstruction as equivalent.
- Vue/component generation must consume the same replacement-asset decisions as
  the preview. A component-library icon may replace a design icon only when its
  confidence is high enough; otherwise the design asset remains the default.

## Problem Statement

Recent real-file testing with `docs/公司app.sketch` exposed several gaps:

1. `preview.html` currently flattens the tree into sibling absolute-positioned
   nodes. This can look closer than the structured output, but it does not prove
   the generated Vue or component-library composition will match the design.
2. Sketch direct primitive layers such as `rectangle`, `oval`, `shapePath`, and
   `slice` can fall through as generic groups. That loses shape semantics,
   including whether a layer is a rectangle, rounded rectangle, circle, or path.
3. Resource/cut artboards such as `切图` are collected as global assets, but
   page nodes are not yet bound back to the matching resource slices or bitmaps.
4. Complex icons and vector-combined shapes are being redrawn as SVG or HTML
   primitives even when a design-provided cut asset would be safer. If a
   component-library icon is not a near-perfect match, PixelRosetta should prefer
   the design asset.
5. Page selection and resource selection need to work together. Single page,
   repeated page selection, `all-pages`, and `all-artboards` must be supported.
   Pages generate UI. Cut/resource artboards provide assets unless explicitly
   selected as generated pages. The relationship between them must be explicit
   in artifacts.
6. Open-source libraries can help with lower-level mechanics, but v14.1 should not
   add heavy dependencies before the exact responsibility and fallback behavior
   are clear.

## Product Principles

- Sketch-to-DOM fidelity is the priority. DOM structure, coordinates, masks,
  primitive shapes, text, bitmap assets, and cut/resource bindings must be
  correct before component-library composition is treated as successful.
- User-mentioned examples are not the boundary. The fidelity scope is derived
  from Sketch's document model, layer model, style model, export model, and the
  browser's DOM/CSS/SVG rendering model. Any Sketch fact encountered during
  import must either be mapped, intentionally ignored with a reason, or reported
  as unsupported.
- One tree is authoritative. Structure and visual evidence must be produced from
  the same `layoutTree`.
- Sketch-to-DOM conversion is rules-first and agent-reviewed. Deterministic
  rules own geometry, DOM tags, style facts, masks, assets, coordinates, and
  renderer output. An agent/model may help with semantic grouping, component
  intent, slot fit, naming, and ambiguous review items, but its decisions must
  be written back as auditable structured artifacts rather than replacing the
  rule-owned visual facts.
- The main `preview.html` must render the nested tree. A flat absolute preview is
  allowed only as `debug-flat-preview.html`.
- A visual mismatch in the nested preview is a real bug in import, coordinate
  normalization, mask handling, asset binding, or rendering. It must not be
  hidden by a separate flat renderer.
- Resource/cut assets win over vector reconstruction when the design provides a
  usable bitmap or exported slice for the same visual element.
- Component-library icons are allowed only when confidence is high enough to be
  visually safe. Otherwise the design asset is the default.
- Component-library configuration must stay plural. `componentLibraries` can
  include Ant Design Vue, Vant, and future libraries together; singular
  `componentLibrary` must not become the protocol again.
- Theme-level project settings remain higher priority than uniform style
  overrides. Shared overrides are allowed only after theme capabilities and safe
  component props are exhausted. Per-component override permissions must be
  explicit in adapter metadata.
- Existing guarded repair and project mutation boundaries remain unchanged.

## Scope

v14.1 is split into thirteen increments:

1. DOM fidelity contract and tag/style matrix.
2. Structured main preview and flat debug preview separation.
3. Direct Sketch primitive and slice import fidelity.
4. Page artboard to resource artboard association.
5. Asset-over-vector replacement policy for preview and code generation.
6. Component, icon, and slot planning on the same structured tree.
7. Real Sketch smoke verification for `docs/公司app.sketch`.
8. Open-source dependency decision record.
9. Optional spatial matching boundary for `rbush`.
10. Optional bitmap crop, resize, and composite boundary for `sharp`.
11. Optional vector raster fallback boundary for `@resvg/resvg-js`.
12. Optional font metrics boundary for `fontkit`.
13. Optional visual similarity boundary for `pixelmatch`, `ssim.js`, or
    `Resemble.js`.

## Priority Model

### P0: High-Fidelity Sketch-To-DOM Loop

P0 is the required v14.1 readiness path. It includes structured preview
rendering, DOM tag/style mapping, parent-relative DOM coordinates, direct Sketch
primitive semantics, page-to-resource binding, design-asset-over-vector
rendering, and a real Sketch smoke using `docs/公司app.sketch`.

P0 is complete only when `preview.html` itself is the structured DOM proof. A
flat absolute-position preview can exist only as `debug-flat-preview.html` and
cannot be used as the main quality signal.

### P1: Codegen And Component Consumption

P1 consumes P0 artifacts. Vue generation, component-library mapping, icon
fallback decisions, slot planning, `componentLibraries`, Ant Design Vue, Vant,
and theme-first style policy must all use the same P0 `layoutTree` and resource
binding decisions.

P1 is also where rule-based conversion and agent/model judgment meet. The
deterministic engine owns Sketch import, geometry, style extraction, resource
binding, design-asset preservation, and preview rendering. It should emit
`agentGuidance` and `agentReviewItems` for low-confidence structure decisions so
an agent or model can confirm container roles, component choices, and slot fit
without inventing geometry, flattening the DOM, replacing preserved design
assets, or making untraceable visual changes.
`agentGuidance.decisionBoundary` must explicitly separate immutable
rules-owned facts from reviewable agent decisions. Each `agentReviewItems[]`
entry must include `immutableFacts` for geometry, styles, text content, asset
bindings, source layer ids, visibility, paint order, and child order, and
`reviewableDecisions` for bounded role candidates, component selection, slot
mapping, and theme-vs-shared-style strategy.

### P2: Optional Fidelity Providers

P2 adds or prepares optional provider boundaries for `rbush`, `sharp`,
`@resvg/resvg-js`, `fontkit`, visual diff tools, vector geometry libraries, and
computer-vision fallbacks. These providers must not be allowed to hide P0
importer or DOM-rendering defects.

## Non-Goals

- Do not automatically mutate a target Vue project in this phase.
- Do not install component libraries.
- Do not make SaaS-grade untrusted-upload sandboxing changes.
- Do not require Sketch.app, `sketchtool`, or network access for the default
  test suite.
- Do not make `sharp`, `rbush`, `@resvg/resvg-js`, `fontkit`, or visual-diff
  libraries mandatory in v14.1 until their exact value is validated.

## Architecture

The importer continues to produce a normalized design tree with absolute
geometry in artboard coordinates. The Page Spec keeps that structure and adds
resource-binding metadata. Renderers and code generators then derive local child
geometry from the same tree at output time.

The main preview becomes a structured renderer:

- root canvas: `position:relative`;
- group/frame/symbol nodes: positioned containers;
- child nodes: positioned relative to their parent geometry;
- masks: represented by nested overflow containers;
- replacement assets: rendered as image nodes and treated as collapsed visual
  leaves.

The flat renderer is retained as a debug-only artifact for importer triage. It
can confirm that source layers and absolute coordinates were read, but it is not
a production-readiness signal.

## DOM Fidelity Matrix

P0 must make the main structured preview responsible for every high-impact
Sketch visual fact. Unsupported or unsafe conversions must be reported in
`dom-fidelity-report.json`; they must not silently fall back to a generic `div`
that looks vaguely close.

The matrix below is a professional baseline, not an exhaustive user-requested
checklist. When a real Sketch file exposes additional facts such as color
profiles, style references, symbol overrides, boolean vector operations,
export-density settings, or resizing constraints, the implementation must extend
the report taxonomy instead of ignoring them.

| Sketch Fact | DOM/CSS Target | Required Behavior |
| --- | --- | --- |
| document color profile | metadata and diagnostics | preserve sRGB assumption or report unsupported profile |
| page/artboard selection | Page Spec metadata and batch manifest | distinguish generated pages from resource artboards |
| artboard/frame root | `<main class="pr-canvas">` | Fixed canvas width/height, artboard background, overflow clipping, source id |
| group/frame/symbol | `<div class="pr-node pr-group">` | Parent-relative position, stable dimensions, opacity, rotation, stacking order, nested children |
| symbol instance overrides | expanded child nodes with source trace | string/image/style overrides applied before DOM rendering |
| visibility and locked state | DOM omission or metadata diagnostic | hidden layers omitted; locked layers preserved as read-only facts when relevant |
| nested coordinate spaces | parent-relative DOM geometry | artboard, group, symbol, and mask coordinate transforms normalized consistently |
| text layer | `<div class="pr-node pr-text">` with nested `<span>` runs when needed | content, font family, size, weight, style, line-height, letter spacing, alignment, vertical alignment, decoration, color |
| rich text runs | nested `<span>` runs | per-run typography and color preserved without losing full text content |
| bitmap layer | `<img class="pr-node pr-image">` | design asset path, intrinsic/display dimensions, object-fit/object-position, no accidental SVG redraw |
| bitmap scale/density | asset metadata and CSS sizing | preserve intrinsic size, display size, and 1x/2x/3x export intent |
| replacement cut asset | `<img class="pr-node pr-image pr-replacement">` | collapse vector children, preserve source trace, use cut/resource bitmap when available, render with explicit `object-fit` and `object-position` |
| rectangle | `<div class="pr-node pr-shape">` | width/height, background/fills, border, radius, shadows |
| rounded rectangle | `<div class="pr-node pr-shape">` | exact `border-radius` from Sketch radius fields |
| oval/circle | `<div>` for simple fills or `<svg>` when path/stroke requires it | `border-radius:50%` for simple ovals; SVG only when CSS cannot represent the shape |
| path/vector | `<svg><path></path></svg>` only when no cut asset is available | path data, fill, stroke, line cap/join, open/closed path, no bitmap replacement missed |
| boolean/combined vector shape | SVG path or design asset | preserve combined path result; prefer cut asset when reconstruction confidence is low |
| slice/export layer | resource candidate, not normal visible page DOM | bind to matching page node; emit unavailable diagnostic when no bitmap bytes exist |
| export options | asset metadata | preserve scale, format, suffix, and intended output role for cut/resource matching |
| solid fill color | CSS `background` or `color` | sRGB/alpha preserved, no unexpected token conversion in preview |
| multiple fills | ordered CSS backgrounds when representable | preserve top-to-bottom paint order or report unsupported fill stack |
| image fill | CSS background image or asset-backed image | preserve fill mode, crop/fit intent, intrinsic dimensions; default preview uses non-repeating centered cover backgrounds when detailed Sketch fill metadata is unavailable |
| linear/radial gradient | CSS `linear-gradient` / `radial-gradient` | stops, alpha, direction, and order preserved; unsupported gradient types reported |
| unsupported gradient/effect type | diagnostic | never pretend exact fidelity when browser CSS cannot represent it |
| borders | CSS border or inset shadow stack | width, color, style, dashed pattern, multiple borders where representable |
| shadows | CSS `box-shadow` | outer and inner shadows, blur, spread, offsets, alpha |
| blur | CSS `filter` or `backdrop-filter` | distinguish layer blur and background blur |
| opacity/blend | CSS opacity and `mix-blend-mode` | inherited opacity and blend mode preserved without flattening tree |
| compositing/isolation | stacking context or diagnostic | blend groups must not be reordered or flattened silently |
| mask/clip | nested overflow container, `clip-path`, or SVG mask | mask source hidden from visible DOM, clipped children use mask-local coordinates |
| rotation/transform | CSS transform | rotation around correct origin; transform must not corrupt child coordinates |
| resizing constraints | metadata for later codegen | preserve Sketch constraints even if fixed preview does not use them |
| paint order | DOM order plus scoped stacking context | structured nesting preserves Sketch sibling order; no accidental z-index reordering |

The first implementation should cover the DOM/CSS targets already supported by
the importer and renderer, then emit diagnostics for unsupported facts rather
than pretending they were faithfully rendered.

### Canonical Report Category IDs

`dom-fidelity-report.json` must use stable machine-readable category IDs. These
IDs are the minimum professional baseline, not a closed list. If a Sketch file
contains a meaningful visual/export fact not represented here, the importer or
renderer must add a new category and diagnostic instead of dropping the fact.

Baseline category IDs:

- `document-color-profile`
- `page-artboard-selection`
- `root-artboard`
- `group-container`
- `symbol-overrides`
- `visibility-locking`
- `nested-coordinate-space`
- `text`
- `rich-text-runs`
- `bitmap-image`
- `bitmap-density`
- `replacement-cut-asset`
- `rectangle`
- `rounded-rectangle`
- `oval`
- `vector-path`
- `boolean-vector-combine`
- `slice-resource`
- `export-options`
- `solid-fill`
- `multiple-fills`
- `image-fill`
- `linear-gradient`
- `radial-gradient`
- `unsupported-effect`
- `border`
- `shadow`
- `blur`
- `opacity-blend`
- `compositing-isolation`
- `mask-clip`
- `rotation-transform`
- `resizing-constraints`
- `paint-order`

### Fidelity Status Model

Every `dom-fidelity-report.json` coverage record should use one of these
statuses:

- `exact`: CSS/SVG/DOM can represent the Sketch fact directly.
- `asset-exact`: the design-provided bitmap/cut asset is used as the exact
  visual source.
- `semantic-equivalent`: DOM differs from Sketch internals but is visually
  equivalent for the preview.
- `approximate`: output is intentionally close but not exact; report must state
  the missing fact.
- `unsupported`: PixelRosetta did not render the fact; report must state why.

The high-fidelity path should prefer `exact` or `asset-exact`. `approximate` and
`unsupported` are allowed only when surfaced to the agent and excluded from
production-readiness claims.

### Conversion Decision Ladder

For each visual node, choose the first applicable strategy:

1. Use a matched design-provided cut/bitmap asset when it is available and more
   reliable than DOM/SVG reconstruction.
2. Use direct DOM/CSS when the browser model can faithfully represent the Sketch
   fact.
3. Use inline SVG when the shape/path is simple enough to reconstruct with high
   confidence.
4. Use an optional generated raster fallback only when available, bounded to
   small safe non-primitive vector resources, and marked as generated. Do not
   reuse generated resource images for large page containers.
5. Emit a diagnostic and keep the node traceable when no high-fidelity rendering
   is available.

## Artifacts

v14.1 should produce or update these artifacts:

- `preview.html`: nested-tree main preview.
- `debug-flat-preview.html`: old flat absolute preview, explicitly debug-only.
- `dom-fidelity-report.json`: per-category DOM/CSS coverage, unsupported
  features, and fallbacks used by structured preview.
- `fidelitySummary` and `fidelityDiagnostics` in preview CLI/MCP results:
  compact and detailed views of `dom-fidelity-report.json` diagnostics so agents
  can see unsupported or approximate DOM fidelity facts without opening every
  artifact first.
- `page-spec.json`: unchanged core contract, extended with resource metadata.
- batch manifests for repeated page exports: one item per generated page
  artboard, with resource artboards linked as assets unless intentionally
  exported via `all-artboards`.
- `resource-bindings-report.json`: page node to resource/cut asset decisions.
- Primitive shape and vector fallback diagnostics are included in
  `dom-fidelity-report.json` for v14.1 P0. A separate
  `shape-fidelity-report.json` should be introduced only if later shape/vector
  provider work needs a larger per-node report.
- Vue generation reports: must reference the same resource-binding and structure
  decisions used by the preview.
- `composition-plan-report.json`: deterministic structured nodes, slots,
  style strategy, and `agentGuidance` / `agentReviewItems` for low-confidence
  container-role, component, and slot decisions.

## Resource Binding Model

Each candidate resource binding should include:

- `pageLayerId`: source id of the page node being replaced or enriched.
- `resourceLayerId`: source id from the resource/cut artboard.
- `resourceArtboardId`: source id of the resource/cut artboard.
- `matchKind`: `exact-name`, `normalized-name`, `size-name`, or `manual`.
- `confidence`: number from 0 to 1.
- `assetId`: asset id when usable bitmap bytes are available.
- `decision`: `use-asset`, `render-vector`, `render-structured`,
  `ignore-empty`, `component-library`, or `unavailable`.
- `reason`: short deterministic reason, suitable for agent display.
- `rasterFallback`: optional vector-raster fallback decision for vector-only
  resource matches, including provider, decision, reason, and generated marker
  when applicable.

Resource matching is strict by design. Text layers, frame/slice/image page
nodes, generic/default Sketch names such as `矩形`, `路径`, `形状`, `编组`,
`Vector`, `rectangle`, `group`, and `path`, and vector-only exact-name matches
whose geometry is not close enough are not candidate resource bindings. This
keeps `resource-bindings-report.json` focused on stable resource relationships
instead of reporting normal DOM/CSS/SVG-renderable primitives as missing cut
assets.

When both the page layer and matched resource layer are direct vector
primitives, the binding should use `decision: "render-vector"` with a
deterministic reason. The page node stays as DOM/SVG output, and the binding is
not an unsupported slice-resource diagnostic.

When the matched page layer is a composite group that already contains live text
or other renderable descendants, the binding should use
`decision: "render-structured"` with a deterministic reason. Small safe vector
resources still take the bounded raster fallback first; structured DOM is the
fallback for resource matches that are not suitable for generated raster assets
but whose page subtree is already renderable. Empty transparent page/resource
matches should use `decision: "ignore-empty"` instead of emitting a missing
slice diagnostic.

Vector raster fallback may unwrap an expanded symbol-instance wrapper only when
the wrapper has a single same-size inner icon root, the inner root is not a
symbol instance, contains no text, and its descendant geometry is safe relative
to that inner root. This covers Sketch exports where a `vuesax/...` icon keeps
the outer symbol instance coordinates while the imported vector group lives at a
different absolute origin. It does not allow arbitrary symbol-instance
rasterization.

## Dependency Policy

v14.1 should start without new mandatory runtime dependencies. Optional
libraries can be introduced only behind focused tasks:

- official Sketch file-format packages: schema reference only unless they reduce
  parser risk without forcing a package migration;
- `rbush`: spatial index only if name and size matching become too slow or
  ambiguous;
- `sharp`: crop, resize, and composite only when real bitmap bytes exist;
- `@resvg/resvg-js`: optional vector-to-PNG fallback only when no design bitmap
  exists and the candidate is safe; the report must mark the asset as generated
  rather than designer-provided;
- `fontkit`: font metrics only after text positioning remains a measurable
  source of visual error;
- `pixelmatch`, `ssim.js`, or `Resemble.js`: visual regression metrics after
  the structured preview is stable.

## Open-Source Library Upgrade Tracks

The library upgrades should be designed as replaceable provider boundaries
instead of hard-coded calls spread through importer, preview, and codegen. Each
track must work without the optional dependency first, emit diagnostics when the
capability is unavailable, and then allow a later dependency-backed
implementation to be added without changing Page Spec semantics.

| Library | Track | Primary Value | Default v14.1 Behavior | Promotion Trigger |
| --- | --- | --- | --- | --- |
| `@sketch-hq/sketch-file-format` / `@sketch-hq/sketch-file-format-ts` | Sketch schema validation | Reduce parser drift against Sketch JSON schema | Use as schema reference only | Add only if importer bugs come from schema mismatch that tests cannot guard clearly |
| `rbush` | Spatial resource matching | Fast nearest-neighbor matching between page nodes and cut/resource nodes | Linear deterministic matcher | Add when real files have enough resource candidates that linear matching becomes slow or ambiguous |
| `sharp` | Bitmap processing | Crop, resize, composite, and normalize real bitmap bytes | Use original design bitmap with CSS `object-fit` | Add when a fixture proves CSS sizing cannot reproduce the cut asset without visible error |
| `@resvg/resvg-js` | Vector raster fallback | Convert safe vector-only slices into PNG fallback assets | Optional generated fallback for small safe resources; otherwise `unavailable` diagnostic | Expand only when vector-only slices block real icons and generated fallback remains bounded and non-designer |
| `fontkit` | Text fidelity | Font metrics, glyph bounds, and line-height correction | Use Sketch text attributes and CSS only | Add when text mismatch report proves metrics are a top visual error source |
| `pixelmatch` | Pixel diff | Fast deterministic screenshot diff | No default visual gate | Add after structured preview screenshots are stable |
| `ssim.js` | Perceptual similarity | Higher-level image similarity score | No default visual gate | Add if pixel diffs over-report harmless antialiasing |
| `Resemble.js` | Visual review report | Human-readable comparison diagnostics | No default visual gate | Add if report UX needs bounding boxes and mismatch summaries |
| `Paper.js` | Vector geometry | Advanced path bounds and boolean-like path analysis | Use direct path conversion only | Add if combined-vector shape bounds remain inaccurate after primitive import fixes |
| `Yoga` | Layout sanity | Flex-like layout inference checks | Keep responsive inference separate | Add only for responsive layout planning, not Sketch drawing fidelity |
| `OpenCV.js` / `image-js` | Computer vision fallback | Detect visual elements when Sketch metadata is insufficient | Out of v14.1 default path | Add only if metadata-based resource binding fails on a measured corpus |

### Dependency Decision Record

| Library | Possible Role | Add In v14.1? | Reason |
| --- | --- | --- | --- |
| @sketch-hq/sketch-file-format | Schema reference | No | Existing importer already reads required JSON. Use as reference first. |
| @sketch-hq/sketch-file-format-ts | TypeScript schema reference | No | Useful for future type generation, but current runtime is plain Node ESM. |
| rbush | Spatial index for resource matching | No | Strict name and size matching should be measured before adding dependency. |
| sharp | Bitmap crop, resize, composite | No | Useful after resource binding proves real bitmap bytes are available. |
| @resvg/resvg-js | Vector slice raster fallback | Optional | Used behind a safe generated-fallback boundary; output is marked generated, not designer-provided. |
| fontkit | Font metrics | No | Text needs a measured error report before adding font engine weight. |
| pixelmatch / ssim.js / Resemble.js | Visual similarity metrics | No | Add after structured preview is stable enough for screenshots. |
| Paper.js | Vector geometry analysis | No | Direct primitive and path import should land first. |
| Yoga | Layout inference sanity checks | No | Useful for responsive inference, not for Sketch drawing fidelity. |
| OpenCV.js / image-js | Computer vision fallback | No | Too heavy for default path; keep as last-resort metadata recovery. |

### Promotion Criteria

- Add `@sketch-hq/sketch-file-format` only when importer failures trace to
  Sketch schema drift that local fixtures and explicit parser tests cannot
  guard clearly.
- Add `@sketch-hq/sketch-file-format-ts` only when generated TypeScript schema
  types would remove duplicated local type definitions without changing the
  runtime importer path.
- Promote `rbush` only when `resource-bindings-report.json` shows more than
  200 resource candidates or when geometric nearest-neighbor matching is needed
  after strict name/size matching fails on real files.
- Promote `sharp` only after a fixture proves a design bitmap must be
  physically cropped, resized, or composited before preview and Vue output can
  match the Sketch page. CSS `object-fit` remains the default when it is
  visually adequate.
  The boundary must report `css-object-fit-sufficient` when no physical bitmap
  operation is required, even if a future `sharp` provider is available. It
  must not report non-`sharp` providers as `sharp` processing.
- Promote `@resvg/resvg-js` only when vector-only cut slices block high-value
  icons or logos. Generated PNGs must be marked `generated: true`, and the
  boundary must not report non-`@resvg/resvg-js` providers as resvg output or
  designer-provided cut assets.
- Promote `fontkit` only when structured preview screenshots show repeated
  baseline, line-height, or glyph-bound errors that cannot be fixed from Sketch
  text attributes alone. The boundary must report
  `sketch-text-attributes-missing` instead of `fontkit-available` when the
  Sketch text fact is incomplete.
- Add `pixelmatch` only after structured preview screenshot capture is stable
  enough for deterministic pixel-level regression gates.
- Add `ssim.js` only if pixel-level diffs over-report harmless anti-aliasing or
  device-rendering noise in otherwise acceptable previews.
- Add `Resemble.js` only if human review needs richer visual diff reporting
  such as mismatch bounding boxes and review-friendly summaries.
  Visual similarity boundaries must report `provider-mismatch` instead of
  enabling a metric when the available package does not match the expected
  provider for that metric.
- Add `Paper.js` only if combined-vector bounds or boolean-like path analysis
  remain inaccurate after direct primitive and path import fixes.
- Add `Yoga` only for responsive layout planning validation; it must not become
  part of fixed Sketch drawing fidelity.
- Add `OpenCV.js` or `image-js` only if metadata-based resource binding fails on
  a measured corpus and computer-vision fallback is the last viable recovery
  path.

### Provider Boundary Requirements

- Optional dependencies must be isolated behind small modules with stable
  interfaces.
- A missing optional dependency must never crash normal import, preview, or Vue
  generation.
- Any generated fallback asset must be marked as generated, not
  designer-provided.
- Reports must state whether a decision came from Sketch metadata, design bitmap
  bytes, optional rasterization, or heuristic fallback.
- The default `pnpm test` suite must pass without installing optional
  dependencies beyond the existing project dependencies.

## Acceptance Criteria

- P0 acceptance must pass before P1/P2 work is considered production-relevant.
- `dom-fidelity-report.json` covers tags, images, colors, backgrounds, sizes,
  radii, shadows, positions, gradients, shapes, masks, opacity, blend modes, and
  cut/resource assets.
- `renderHtmlPreview(spec)` renders nested DOM from `spec.layoutTree`; it no
  longer flattens nodes for the main preview.
- `renderFlatDebugPreview(spec)` keeps the old flat evidence available under a
  clearly named artifact.
- Direct Sketch `rectangle`, `oval`, and `shapePath` layers import as shape
  nodes with correct `shape` and `path` metadata.
- `slice` layers and exportable resource layers are represented as resource
  candidates instead of generic visible page groups.
- Page artboards can be selected individually, in groups, or all at once, while
  resource artboards remain asset sources rather than generated pages unless
  explicitly requested.
- Selection options must remain explicit and test-covered:
  `artboardName`, repeated `artboardNames`, `artboardId`, repeated
  `artboardIds`, `artboardSelection: 'all-pages'`, `artboardSelection:
  'all-artboards'`, `resourceArtboardName`, repeated `resourceArtboardNames`,
  `resourceArtboardId`, repeated `resourceArtboardIds`, and
  `resourceArtboardSelection`.
- If a matching design bitmap/cut asset exists for an icon or complex vector,
  preview and Vue output use that asset instead of redrawing SVG/HTML shapes.
- Vue `generation-report.json` includes `assetPolicy` decisions for replacement
  assets so agents can see why a design asset was preserved.
- If only a vector-only resource slice exists, PixelRosetta emits a diagnostic
  explaining that no designer-provided bitmap bytes were available.
- Component and slot planning accepts multiple libraries through
  `componentLibraries` and keeps theme-first style decisions ahead of shared or
  component-level overrides.
- `docs/公司app.sketch`, when present locally, can generate non-empty structured
  preview artifacts and resource-binding diagnostics without committing the file.

## Locked v14.1 Decisions

These decisions are fixed for v14.1 so implementation agents do not reopen
basic architecture choices while executing the plan:

1. `preview.html` switches to structured output immediately.
   `debug-flat-preview.html` is the compatibility/debug artifact.
2. Resource binding starts with deterministic exact-name and size-name matching.
   Spatial nearest-neighbor matching remains behind an optional provider
   boundary.
3. Vector-only slices remain diagnostics by default. Optional rasterization may
   be added later, but generated rasters must be marked as generated rather than
   designer-provided.
4. Real Sketch smoke remains a separate skip-safe local command because
   `docs/公司app.sketch` is not tracked.
5. `all-pages` excludes resource artboards from generated pages.
   `all-artboards` includes resource artboards as inspectable debug pages.
