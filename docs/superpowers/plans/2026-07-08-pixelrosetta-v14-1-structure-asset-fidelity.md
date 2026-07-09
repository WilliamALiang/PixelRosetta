# PixelRosetta v14.1 Structure And Asset Fidelity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make PixelRosetta convert Sketch into high-fidelity nested DOM from one structure tree, with design-provided assets preferred over unsafe vector reconstruction.

**Architecture:** P0 makes `layoutTree` the single source of truth for structured DOM preview: Sketch absolute geometry is preserved in Page Spec and converted to parent-relative DOM geometry only at output boundaries. Resource/cut artboards attach assets to the same nodes, while the flat renderer remains debug-only. P1/P2 component and provider work can only consume those P0 artifacts.

**Tech Stack:** Node.js ESM, `node:test`, existing Sketch zip fixture helpers, Page Spec JSON, HTML preview renderer, Vue codegen reports, no new runtime dependency in the first pass.

## Global Constraints

- Do not mutate target Vue projects in v14.1.
- Do not install component libraries.
- Do not require Sketch.app, `sketchtool`, or network access for tests.
- Keep `sourceLayerIds` traceability on every transformed or replacement node.
- Keep theme-first style policy intact: project theme settings outrank uniform style overrides.
- Treat `docs/公司app.sketch` as an optional local smoke fixture and never add it to git unless explicitly requested.
- Use TDD for each implementation task.
- Complete P0 Sketch-to-DOM fidelity tasks before treating P1 component planning or P2 optional providers as production-relevant.

## Current Status Calibration

- Implementation completed and test-backed: Task 0, Task 1, Task 2, Task 3, Task 4, and Task 6.
- Historical P0 per-task commit boxes are status-calibrated as superseded by aggregate commit `8b25870`.
- Task 4 Step 3 remains documented as missing separately captured RED-run evidence; no implementation work remains for that historical step.
- Earlier full verification observed in this continuation: `npm test` PASS with 490/490 tests, `git diff --check` PASS, and `node scripts/smoke-real-sketch.mjs` PASS locally.
- Latest post-calibration verification: `node --test tests/preview.test.js`
  PASS with 36/36 tests; `node --test tests/dom-fidelity.test.js` PASS with
  3/3 tests; `npm test` PASS with 502/502 tests; `git diff --check HEAD` PASS.
- Latest fidelity-diagnostics verification: preview/CLI/MCP targeted tests PASS
  with 82/82 tests; `npm test` PASS with 503/503 tests;
  `git diff --check HEAD` PASS.
- Latest raster-fallback-reason verification: targeted `node --test` over
  `tests/sketch.test.js`, `tests/vector-rasterization.test.js`, and
  `tests/preview.test.js` PASS with 91/91 tests; `npm test` PASS with 503/503
  tests; `git diff --check HEAD` PASS.
- Latest offset-symbol-raster verification: targeted `node --test` over
  `tests/vector-rasterization.test.js`, `tests/sketch.test.js`, and
  `tests/preview.test.js` PASS with 93/93 tests; `npm test` PASS with 505/505
  tests; `git diff --check HEAD` PASS.
- Latest render-vector-resource verification: targeted `node --test` over
  `tests/sketch.test.js`, `tests/dom-fidelity.test.js`, and
  `tests/preview.test.js` PASS with 89/89 tests; `npm test` PASS with 506/506
  tests; `git diff --check HEAD` PASS.
- Latest render-structured-resource verification: targeted `node --test` over
  `tests/sketch.test.js`, `tests/preview.test.js`, and
  `tests/dom-fidelity.test.js` PASS with 91/91 tests; `npm test` PASS with
  508/508 tests; `git diff --check HEAD` PASS.
- Latest structured-composite-resource verification: targeted `node --test`
  over `tests/sketch.test.js`, `tests/preview.test.js`, and
  `tests/dom-fidelity.test.js` PASS with 93/93 tests; `npm test` PASS with
  510/510 tests; `git diff --check HEAD` PASS. The new tests cover empty
  transparent resource matches as `ignore-empty` and large page-renderable
  composite matches as `render-structured`.
- Latest real-Sketch-smoke hardening verification: `node --test
  tests/quality.test.js` PASS with 50/50 tests; `node
  scripts/smoke-real-sketch.mjs` now selects `selectedArtboardName: "首页备份"`
  when present and fails on unsupported/approximate fidelity diagnostics or
  unavailable resource bindings.
- Latest agent-decision-contract verification: `node --test
  tests/composition-planner.test.js` PASS with 7/7 tests; `node --test
  tests/quality.test.js` PASS with 50/50 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `agentDecisionContract.schemaVersion:
  "pixelrosetta.composition-agent-decision.v1"`,
  `outputKind: "structured-decision-patch"`,
  `rendererAuthority: "rule-compiler-only"`,
  `fidelitySummary.totalDiagnostics: 0`, and
  `vueGenerationSummary.appAssetImageCount: 24`; `npm test` PASS with 511/511
  tests.
- Latest agent-decision-patch-validator verification: `node --test
  tests/composition-planner.test.js` PASS with 8/8 tests; `node --test
  tests/agent-api.test.js` PASS with 3/3 tests; `node --test
  tests/quality.test.js` PASS with 50/50 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `agentDecisionPatchValidationSummary.decisionCount: 1`,
  `diagnosticCount: 0`, and `blockCount: 0`; `npm test` PASS with 512/512
  tests.
- Latest strict-evidence-ref verification: `node --test
  tests/composition-planner.test.js` PASS with 8/8 tests; `node --test
  tests/agent-api.test.js` PASS with 3/3 tests; `node --test
  tests/quality.test.js` PASS with 50/50 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `agentDecisionContract.validation` including
  `evidenceRefs-must-reference-existing-review-item-paths` and
  `agentDecisionPatchValidationSummary.blockCount: 0`; `npm test` PASS with
  512/512 tests.
- Latest auto-numbered-primitive resource-filter verification: `node --test
  tests/resource-matching.test.js` PASS with 8/8 tests; `node --test
  tests/sketch.test.js` PASS with 52/52 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `resourceBindingsSummary.total: 49`, `useAsset: 46`, `generatedAssets: 45`,
  `renderVector: 0`, `renderStructured: 2`, `ignoredEmpty: 1`, and
  `unavailable: 0`; `npm test` PASS with 513/513 tests.
- Latest SVG vector dash verification: `node --test tests/preview.test.js`
  PASS with 39/39 tests; `node --test tests/dom-fidelity.test.js` PASS with
  3/3 tests; `node scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0` and
  `resourceBindingsSummary.unavailable: 0`; `npm test` PASS with 514/514
  tests.
- Latest vector-raster dash verification: `node --test
  tests/vector-rasterization.test.js` PASS with 9/9 tests; `node --test
  tests/preview.test.js` PASS with 39/39 tests; `node --test
  tests/sketch.test.js` PASS with 52/52 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.generatedAssets: 45`,
  `resourceBindingsSummary.renderVector: 0`, and
  `resourceBindingsSummary.unavailable: 0`; full `node --test tests/*.test.js`
  PASS with 515/515 tests.
- Latest vector-raster linear-gradient verification: `node --test
  tests/vector-rasterization.test.js` PASS with 10/10 tests; `node --test
  tests/preview.test.js` PASS with 39/39 tests; `node --test
  tests/sketch.test.js` PASS with 52/52 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.generatedAssets: 45`,
  `resourceBindingsSummary.renderVector: 0`, and
  `resourceBindingsSummary.unavailable: 0`; full `node --test tests/*.test.js`
  PASS with 516/516 tests.
- Latest vector-raster radial-gradient verification: `node --test
  tests/vector-rasterization.test.js` PASS with 11/11 tests; `node --test
  tests/preview.test.js` PASS with 39/39 tests; `node --test
  tests/sketch.test.js` PASS with 52/52 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.generatedAssets: 45`,
  `resourceBindingsSummary.renderVector: 0`, and
  `resourceBindingsSummary.unavailable: 0`; full `node --test tests/*.test.js`
  PASS with 517/517 tests.
- Latest vector-raster gradient-alpha verification: `node --test
  tests/vector-rasterization.test.js` PASS with 11/11 tests; `node --test
  tests/preview.test.js` PASS with 39/39 tests; `node --test
  tests/sketch.test.js` PASS with 52/52 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.generatedAssets: 45`,
  `resourceBindingsSummary.renderVector: 0`, and
  `resourceBindingsSummary.unavailable: 0`; full `node --test tests/*.test.js`
  PASS with 517/517 tests.
- Latest vector-raster layered-fill image-output verification: `node --test
  tests/vector-rasterization.test.js` PASS with 12/12 tests, including
  `createResvgVectorRasterizer(...).rasterize()` returning
  `contentType: "image/png"`; `node --test tests/preview.test.js` PASS with
  39/39 tests; `node --test tests/sketch.test.js` PASS with 52/52 tests;
  `node scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.generatedAssets: 45`,
  `resourceBindingsSummary.renderVector: 0`, and
  `resourceBindingsSummary.unavailable: 0`; full `node --test tests/*.test.js`
  PASS with 518/518 tests.
- Latest direct-vector image-output verification: `node --test
  tests/sketch.test.js` PASS with 52/52 tests; `node --test
  tests/vector-rasterization.test.js` PASS with 12/12 tests; `node --test
  tests/preview.test.js` PASS with 39/39 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.generatedAssets: 45`,
  `resourceBindingsSummary.renderVector: 0`, and
  `resourceBindingsSummary.unavailable: 0`; full `node --test tests/*.test.js`
  PASS with 518/518 tests.
- Latest page-vector image-output verification: `node --test
  tests/pipeline.test.js tests/preview.test.js tests/sketch.test.js
  tests/vector-rasterization.test.js` PASS with 110/110 tests; `node
  scripts/smoke-real-sketch.mjs` PASS with `assetCount: 56`,
  `compositionPlanSummary.designAssetCount: 31`,
  `resourceBindingsSummary.renderVector: 0`,
  `resourceBindingsSummary.unavailable: 0`, and no `<svg>` occurrences in the
  generated `preview.html`; generated PNG count under `assets/generated` is 46
  after parent/child vector deduplication; `npm test` PASS with 520/520 tests.
- Latest replacement-asset fidelity verification: `node --test
  tests/dom-fidelity.test.js tests/preview.test.js tests/pipeline.test.js` PASS
  with 50/50 tests; `node scripts/smoke-real-sketch.mjs` PASS with
  `fidelitySummary.totalDiagnostics: 0`,
  `fidelitySummary.coverageStatusCounts.exact: 17`,
  `fidelitySummary.coverageStatusCounts.asset-exact: 2`, `assetCount: 56`,
  and `resourceBindingsSummary.renderVector: 0`; `npm test` PASS with
  521/521 tests.
- Latest replacement-asset codegen verification: `node --test
  tests/codegen-shared.test.js tests/codegen.test.js tests/react-codegen.test.js
  tests/vue-codegen.test.js tests/dom-fidelity.test.js` PASS with 46/46 tests.
- Latest page-local image-slice verification: `node --test
  tests/sketch.test.js tests/preview.test.js tests/vector-rasterization.test.js
  tests/pipeline.test.js tests/codegen-shared.test.js tests/codegen.test.js
  tests/react-codegen.test.js tests/vue-codegen.test.js
  tests/dom-fidelity.test.js` PASS with 156/156 tests. Real preview command
  `node src/cli.js preview docs/公司app.sketch --profile default
  --artboard-name 首页备份 --out /tmp/pixelrosetta-image-slice-check-v2`
  emitted empty diagnostics, `resourceBindingsSummary.renderVector: 0`,
  `resourceBindingsSummary.unavailable: 0`, no `<svg>` occurrences in
  `preview.html`, 63 generated PNG files under `assets/generated`, 50 rendered
  `<img>` nodes, and 10 remaining `pr-shape` DOM nodes for large
  background/container shapes; `npm test` PASS with 522/522 tests.
- Latest masked-bitmap raster-safety verification: `node --test
  tests/vector-rasterization.test.js tests/preview.test.js --test-name-pattern
  "masked bitmap"` first failed because masked bitmap groups reached the vector
  rasterizer, then passed after excluding mask, bitmap/image, asset, and image
  fill subtrees from vector raster eligibility. Broader `node --test
  tests/vector-rasterization.test.js tests/preview.test.js tests/sketch.test.js
  tests/pipeline.test.js tests/dom-fidelity.test.js` PASS with 116/116 tests.
  Real preview command `node src/cli.js preview docs/公司app.sketch --profile
  default --artboard-name 首页备份 --out /tmp/pixelrosetta-mask-safe-check`
  emitted empty diagnostics, no `<svg>` occurrences in `preview.html`,
  64 generated PNG files under `assets/generated`, 56 rendered `<img>` nodes,
  and 9 `pr-mask-group` nodes preserving original bitmap/photo assets instead
  of incorrectly replacing them with generated vector PNGs.
- Latest vector-raster Gaussian-blur verification: `node --test
  tests/vector-rasterization.test.js --test-name-pattern
  "Gaussian blur effects"` first failed because the intermediate raster SVG did
  not emit a filter, then passed after translating Sketch Gaussian blur into
  `<filter><feGaussianBlur .../></filter>` before PNG generation. Broader
  `node --test tests/vector-rasterization.test.js tests/preview.test.js
  tests/sketch.test.js tests/pipeline.test.js tests/dom-fidelity.test.js` PASS
  with 117/117 tests. Real preview command `node src/cli.js preview
  docs/公司app.sketch --profile default --artboard-name 首页备份 --out
  /tmp/pixelrosetta-blur-filter-check` emitted empty diagnostics, no `<svg>`
  occurrences in `preview.html`, 64 generated PNG files under
  `assets/generated`, 56 rendered `<img>` nodes, 9 `pr-mask-group` nodes,
  `resourceBindings.renderVector: 0`, and `resourceBindings.unavailable: 0`.
- Latest vector-raster outer-shadow verification: `node --test
  tests/vector-rasterization.test.js --test-name-pattern "outer shadows"` first
  failed because the intermediate raster SVG did not emit any shadow filter,
  then passed after translating Sketch outer shadows into
  `<feDropShadow .../>` with alpha colors split into `flood-color` plus
  `flood-opacity`. Broader `node --test tests/vector-rasterization.test.js
  tests/preview.test.js tests/sketch.test.js tests/pipeline.test.js
  tests/dom-fidelity.test.js` PASS with 118/118 tests. Real preview command
  `node src/cli.js preview docs/公司app.sketch --profile default
  --artboard-name 首页备份 --out /tmp/pixelrosetta-shadow-filter-check` emitted
  empty diagnostics, no `<svg>` occurrences in `preview.html`, 64 generated PNG
  files under `assets/generated`, 56 rendered `<img>` nodes, 9 `pr-mask-group`
  nodes, `resourceBindings.renderVector: 0`, and
  `resourceBindings.unavailable: 0`.
- Latest vector-raster group-opacity verification: `node --test
  tests/vector-rasterization.test.js --test-name-pattern
  "parent group opacity"` first failed because parent groups were flattened
  without opacity, then passed after preserving parent opacity as
  `<g opacity="...">` in the intermediate raster SVG. Broader `node --test
  tests/vector-rasterization.test.js tests/preview.test.js tests/sketch.test.js
  tests/pipeline.test.js tests/dom-fidelity.test.js` PASS with 119/119 tests.
  Real preview command `node src/cli.js preview docs/公司app.sketch --profile
  default --artboard-name 首页备份 --out
  /tmp/pixelrosetta-group-opacity-check` emitted empty diagnostics, no `<svg>`
  occurrences in `preview.html`, 64 generated PNG files under
  `assets/generated`, 56 rendered `<img>` nodes, 9 `pr-mask-group` nodes,
  `resourceBindings.renderVector: 0`, and `resourceBindings.unavailable: 0`.
- Latest vector-raster inner-shadow verification: `node --test
  tests/vector-rasterization.test.js --test-name-pattern "inner shadows"` first
  failed because the intermediate raster SVG did not emit an inner-shadow
  filter, then passed after translating Sketch `innerShadows` into SVG
  offset/blur/composite/flood primitives before PNG generation. Broader
  `node --test tests/vector-rasterization.test.js tests/preview.test.js
  tests/sketch.test.js tests/pipeline.test.js tests/dom-fidelity.test.js` PASS
  with 120/120 tests. Real preview command `node src/cli.js preview
  docs/公司app.sketch --profile default --artboard-name 首页备份 --out
  /tmp/pixelrosetta-inner-shadow-check` emitted empty diagnostics, no `<svg>`
  occurrences in `preview.html`, 64 generated PNG files under
  `assets/generated`, 56 rendered `<img>` nodes, 9 `pr-mask-group` nodes,
  `resourceBindings.renderVector: 0`, and `resourceBindings.unavailable: 0`.
- Latest vector-mask raster verification: `node --test
  tests/vector-rasterization.test.js` first failed because
  `mask: true` made vector-only mask resources unsafe and visible mask layers
  were rendered as ordinary SVG shapes, then passed after treating pure vector
  masks as SVG `clipPath` definitions during PNG generation. The existing
  masked-bitmap regression first failed because page-level rasterization tried
  to cut the mask shape itself, then passed after excluding `mask: true` nodes
  as independent raster targets. `node --test tests/preview.test.js` PASS with
  42/42 tests; `node --test tests/vector-rasterization.test.js` PASS with
  20/20 tests; `npm test` PASS with 533/533 tests. `node
  scripts/smoke-real-sketch.mjs` PASS with `selectedArtboardName: "首页备份"`,
  `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.useAsset: 46`,
  `resourceBindingsSummary.generatedAssets: 45`,
  `resourceBindingsSummary.renderVector: 0`,
  `resourceBindingsSummary.renderStructured: 2`,
  `resourceBindingsSummary.unavailable: 0`, and no `<svg>` occurrences in
  `preview.html`. The remaining `renderStructured` bindings are
  text-composite resources, not pure visual icon/image assets.
- Latest native-design-export provider verification: targeted `node --test`
  over `tests/pipeline.test.js`, `tests/sketch.test.js`, and
  `tests/preview.test.js` PASS with 103/103 tests. The new provider boundary
  lets callers supply native PNG bytes for complex page visual groups and
  matched resource/cut layers before PixelRosetta falls back to SVG/resvg
  reconstruction. `ResourceBindingsReport.summary` now distinguishes
  `nativeExports` from generated raster fallbacks and records
  `coveredByAncestorAsset` bindings skipped because a parent replacement image
  already covers them.
- Latest full verification after native-design-export provider work:
  `npm test` PASS with 535/535 tests; `node scripts/smoke-real-sketch.mjs`
  PASS for `docs/公司app.sketch` / `首页备份`, writing
  `/var/folders/yq/_p1rzhbd58d1tg_kjtynr0gh0000gn/T/pixelrosetta-real-sketch-smoke-xOw86r`.
  The smoke run had `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.nativeExports: 0` because no native provider was
  supplied, `resourceBindingsSummary.coveredByAncestorAsset: 25`,
  `resourceBindingsSummary.unavailable: 0`, and
  `vueGenerationSummary.appAssetImageCount: 47`.
- Latest CLI/MCP design-export-manifest verification: targeted tests first
  failed because `--design-export-manifest` / `designExportManifest` were not
  wired to the core provider path, then passed after adding a file-backed
  provider. `node --check src/cli.js`, `node --check src/mcp/tools.js`, and
  `node --check src/core/design-export-manifest.js` PASS; `node --test
  tests/cli.test.js tests/mcp.test.js --test-name-pattern
  "design export manifest|artboard selection fields"` PASS with 47/47 tests.
  The manifest path is now available to CLI and MCP `export`, `preview`,
  `generate`, and `convert` flows, so agent-visible tools can use native PNG
  exports without passing a JavaScript provider function.
- Latest full verification after design-export-manifest work: `npm test` PASS
  with 537/537 tests; `node scripts/smoke-real-sketch.mjs` PASS for
  `docs/公司app.sketch` / `首页备份`, writing
  `/var/folders/yq/_p1rzhbd58d1tg_kjtynr0gh0000gn/T/pixelrosetta-real-sketch-smoke-sd3kEz`.
  The no-manifest smoke path kept `resourceBindingsSummary.nativeExports: 0`,
  `resourceBindingsSummary.unavailable: 0`, and
  `vueGenerationSummary.appAssetImageCount: 47`.
- Latest design-export-manifest diagnostics verification: CLI test first failed
  because a 1x1 PNG mapped to a large Sketch resource layer produced no warning,
  then passed after reading PNG IHDR dimensions and recording
  `designExport.dimensionMismatch` diagnostics. `node --check
  src/core/design-export-manifest.js` PASS; `node --check src/core/pipeline.js`
  PASS; `node --test tests/cli.test.js --test-name-pattern
  "design export manifest"` PASS with 16/16 tests; `node --test
  tests/mcp.test.js --test-name-pattern "design export manifest"` PASS with
  31/31 tests.
- Latest full verification after design-export-manifest diagnostics work:
  `npm test` PASS with 537/537 tests; `node scripts/smoke-real-sketch.mjs`
  PASS for `docs/公司app.sketch` / `首页备份`, writing
  `/var/folders/yq/_p1rzhbd58d1tg_kjtynr0gh0000gn/T/pixelrosetta-real-sketch-smoke-AyKqp6`.
  The no-manifest smoke path kept `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.nativeExports: 0`,
  `resourceBindingsSummary.unavailable: 0`, and
  `vueGenerationSummary.appAssetImageCount: 47`.
- Open-source library calibration for the current fidelity issue: no mature
  drop-in Sketch-to-DOM library was found that would replace PixelRosetta's
  conversion strategy. Useful reference categories remain
  `@sketch-hq/sketch-file-format` for Sketch JSON schemas,
  `sketch-constructor`/`sketch-json` for Sketch archive reading/writing ideas,
  and `@resvg/resvg-js` for SVG-to-PNG rasterization. Libraries such as
  `@brainly/html-sketchapp` and `react-sketchapp` go in the opposite direction
  (HTML/React to Sketch), so they are not direct fixes for Sketch-to-DOM
  fidelity.
- Latest vector-path stroke-geometry verification: `node --test
  tests/sketch.test.js --test-name-pattern
  "curved vector path commands|counter-clockwise curved"` first failed because
  counter-clockwise Sketch paths used the wrong `curveFrom`/`curveTo` control
  direction, then passed after selecting controls by signed path area and
  tolerating missing handle values. `node --test
  tests/vector-rasterization.test.js --test-name-pattern
  "pixel space|stroke-only"` first failed because normalized `0..1` Sketch path
  coordinates were scaled with SVG `transform`, which also scaled
  `stroke-width` and turned small line icons into filled-looking black blocks;
  it then passed after emitting pixel-space path coordinates and `fill="none"`
  for stroke-only closed paths before PNG generation. `node --test
  tests/preview.test.js --test-name-pattern
  "screen pixels|falls back to stroked|falls back to SVG for curved"` first
  failed because DOM fallback SVG paths lacked `vector-effect`, then passed
  after adding `vector-effect="non-scaling-stroke"`. Full `npm test` PASS with
  532/532 tests. Real smoke `node scripts/smoke-real-sketch.mjs` PASS for
  `docs/公司app.sketch` / `首页备份` with `fidelitySummary.totalDiagnostics: 0`,
  `resourceBindingsSummary.unavailable: 0`,
  `resourceBindingsSummary.renderVector: 0`, `assetCount: 74`, and
  `vueGenerationSummary.appAssetImageCount: 51`.
- Latest real Sketch smoke for `docs/公司app.sketch` / `首页备份` wrote
  `/tmp/pixelrosetta-mask-safe-check`, emitted empty diagnostics, and
  produced image-slice output for safe small page-local vector/shape groups
  while preserving large containers and raster-dependent mask/photo groups as
  structured DOM.
- Completed and test-backed in this continuation: Task 5 component composition from structured tree.
- Completed and test-backed in this continuation: Task 7 optional fidelity provider boundary registry.
- Completed and test-backed in this continuation: Task 8 optional spatial resource matching boundary.
- Completed and test-backed in this continuation: Task 9 optional bitmap processing boundary.
- Completed and test-backed in this continuation: Task 10 optional vector raster fallback boundary.
- Completed and test-backed in this continuation: resource-binding noise filter
  for generic/default Sketch names, Sketch auto-numbered primitive names such as
  `路径 5`, text layers, and non-close vector-only exact-name matches.
- Completed and test-backed in this continuation: SVG vector path preview now
  preserves Sketch border `dashPattern` as `stroke-dasharray`, and the DOM
  fidelity matrix records `stroke-dasharray` under `vector-path` support.
- Completed and test-backed in this continuation: vector raster fallback SVG
  generation now preserves Sketch border `dashPattern` as `stroke-dasharray`,
  so generated raster assets and structured previews share dashed-stroke
  semantics.
- Completed and test-backed in this continuation: vector raster fallback SVG
  generation now converts Sketch/CSS linear gradient fills into SVG
  `<linearGradient>` defs and `fill="url(#...)"`, avoiding transparent PNG
  fallback output for gradient-filled vector resources.
- Completed and test-backed in this continuation: vector raster fallback SVG
  generation now converts importer-normalized radial gradient fills into SVG
  `<radialGradient>` defs and `fill="url(#...)"`, avoiding transparent PNG
  fallback output for radial-glow vector resources.
- Completed and test-backed in this continuation: vector raster fallback SVG
  generation now splits 8-digit hex gradient stops into six-digit
  `stop-color` plus `stop-opacity`, preserving Sketch alpha stops while keeping
  generated SVG compatible for optional PNG rasterization.
- Completed and test-backed in this continuation: vector raster fallback now
  preserves layered Sketch fills by painting bottom fills first and top fills
  last in the intermediate SVG, while the public fallback artifact remains a
  generated PNG/image asset rather than final DOM SVG.
- Completed and test-backed in this continuation: safe non-generic direct
  vector resource matches now rasterize to generated PNG/image assets instead
  of public `render-vector` bindings; structured composite parent nodes remain
  structured DOM while their safe vector icon descendants can bind to generated
  image assets.
- Completed and test-backed in this continuation: standalone page path-vector
  nodes now rasterize to generated PNG/image assets when an asset output
  directory and vector rasterizer are available; SVG remains only the fallback
  preview path when no raster asset can be generated.
- Completed and test-backed in this continuation: page vector rasterization now
  processes the layout tree recursively and stops at the first generated parent
  image asset, preventing duplicate PNG cut assets for descendants hidden by a
  replaced vector group.
- Completed and test-backed in this continuation: DOM fidelity reporting now
  treats replacement image assets as rendered leaf nodes, matching preview/code
  generation behavior and preventing hidden vector descendants from being
  counted as visible DOM/SVG coverage.
- Completed and test-backed in this continuation: shared HTML/React codegen
  flattening now treats replacement image assets as rendered leaves, preventing
  hidden vector descendants from being emitted as duplicate DOM/CSS after
  preview/fidelity has already collapsed them into image assets. Vue codegen
  already had an equivalent replacement-asset leaf boundary and remains covered
  by the targeted verification.
- Completed and test-backed in this continuation: safe small page-local
  vector/shape groups now self-rasterize into generated PNG image leaves when a
  rasterizer and asset output directory are available. Generic/default names are
  still blocked from cross-artboard resource matching by name, and large page
  containers remain structured DOM instead of being replaced by small generated
  assets.
- Completed and test-backed in this continuation: vector raster safety now
  rejects mask, bitmap/image, asset, and image-fill dependent subtrees before
  invoking the raster provider, preventing masked photo/content groups from
  being turned into incomplete generated vector PNGs.
- Completed and test-backed in this continuation: vector raster fallback now
  translates Sketch Gaussian blur into SVG filter defs in the intermediate
  raster input, preserving blurred vector/image-slice output while keeping the
  public preview free of generated SVG nodes.
- Completed and test-backed in this continuation: vector raster fallback now
  translates Sketch outer shadows into SVG drop-shadow filter defs in the
  intermediate raster input, preserving shadowed vector/image-slice output
  while keeping the public preview free of generated SVG nodes.
- Completed and test-backed in this continuation: vector raster fallback now
  preserves parent group opacity with internal SVG group wrappers, preventing
  generated PNG/image slices from losing inherited opacity.
- Completed and test-backed in this continuation: vector raster fallback now
  translates Sketch inner shadows into internal SVG inset-shadow filter
  primitives, preserving inner-shadow vector/image-slice output while keeping
  the public preview free of generated SVG nodes.
- Completed and test-backed in this continuation: vector raster fallback now
  keeps Sketch path strokes in pixel space by expanding normalized path
  coordinates before rasterization, uses `fill="none"` for stroke-only closed
  paths, preserves counter-clockwise curved path handles, and keeps DOM fallback
  SVG strokes non-scaling.
- Completed and test-backed in this continuation: rules-first agent review
  guidance in `composition-plan-report.json`, including low-confidence
  structure/slot review items and explicit rule-owned versus agent-owned
  responsibilities.
- Status-calibrated conversion boundary: Sketch-to-DOM is rules-first and
  agent-reviewed, not pure rules and not pure model output. Geometry, DOM tags,
  style facts, masks, assets, coordinates, and renderer output stay deterministic;
  an agent/model may review semantic grouping, component intent, slot fit,
  naming, and ambiguous decisions only through auditable structured artifacts.
- Completed and test-backed in this continuation: composition plans now include
  `agentDecisionContract` (`pixelrosetta.composition-agent-decision.v1`) so
  agents can only return structured decision patches with evidence refs; direct
  DOM/HTML/Vue/project-file writes remain prohibited and final rendering stays
  under the rule compiler.
- Completed and test-backed in this continuation:
  `validateCompositionAgentDecisionPatch(plan, patch)` enforces the composition
  agent contract for model-proposed semantic patches and is exposed through
  `pixelrosetta/agent-api`.
- Completed and test-backed in this continuation: agent patch `evidenceRefs`
  now must resolve to existing `agentReviewItems[index].immutableFacts...` or
  `agentReviewItems[index].reviewableDecisions...` paths, preventing stale
  evidence strings from passing validation.
- Completed and test-backed in this continuation: Sketch image-fill preview
  backgrounds now render as non-repeating centered cover backgrounds instead of
  browser-default tiled backgrounds.
- Completed and test-backed in this continuation: preview bitmap/replacement
  image leaves now render with explicit `object-fit:cover` and
  `object-position:center`, and the DOM fidelity matrix records that
  replacement cut assets require both CSS properties.
- Completed and test-backed in this continuation: preview artifacts, CLI, and
  MCP now expose `fidelitySummary` and `fidelityDiagnostics` derived from
  `dom-fidelity-report.json`, so agents cannot mistake an empty import/export
  `diagnostics` array for full Sketch-to-DOM fidelity.
- Completed and test-backed in this continuation: vector-only resource bindings
  now carry `rasterFallback` decisions and precise unavailable reasons such as
  `resvg-unavailable-vector-only-slice`,
  `vector-raster-safety-policy-rejected`, provider no-bytes, or generated-asset
  limit reached.
- Completed and test-backed in this continuation: vector raster fallback now
  unwraps expanded same-size symbol-instance offset wrappers to their safe inner
  icon roots, covering real `vuesax/...` resources without allowing arbitrary
  symbol-instance rasterization.
- Completed and test-backed in this continuation: direct page/resource vector
  primitive matches now emit `render-vector` bindings instead of unsupported
  missing-slice diagnostics.
- Completed and test-backed in this continuation: text-containing composite
  page/resource matches now emit `render-structured` bindings instead of
  unsupported missing-slice diagnostics, preserving editable structured DOM
  text instead of replacing the group with a generated raster asset.
- Latest real Sketch smoke for `docs/公司app.sketch` / `首页备份` wrote
  `/tmp/pixelrosetta-v14-1-fidelity-diagnostics-preview`; top-level preview
  output reported `fidelitySummary.totalDiagnostics: 23`,
  `unsupportedDiagnostics: 23`, and `unsupportedCategories: ["slice-resource"]`
  while import/export `diagnostics` remained empty.
- Latest real Sketch smoke for `docs/公司app.sketch` / `首页备份` wrote
  `/tmp/pixelrosetta-v14-1-raster-fallback-reasons-preview`; the 23
  unsupported `slice-resource` diagnostics now report
  `vector-raster-safety-policy-rejected`, proving the remaining issue is the
  current safety boundary rather than a missing local `@resvg/resvg-js`
  provider.
- Latest real Sketch smoke for `docs/公司app.sketch` / `首页备份` wrote
  `/tmp/pixelrosetta-v14-offset-symbol-preview`; generated resource assets
  increased from 50 to 58, `useAsset` bindings increased from 51 to 59, and
  unsupported `slice-resource` diagnostics dropped from 23 to 15.
- Latest real Sketch smoke for `docs/公司app.sketch` / `首页备份` wrote
  `/tmp/pixelrosetta-v14-render-vector-preview`; resource binding summary is
  `useAsset: 59`, `renderVector: 7`, and `unavailable: 8`, with unsupported
  `slice-resource` diagnostics dropping from 15 to 8.
- Latest real Sketch smoke for `docs/公司app.sketch` / `首页备份` wrote
  `/tmp/pixelrosetta-v14-render-structured-preview`; resource binding summary is
  `useAsset: 59`, `generatedAssets: 58`, `renderVector: 7`,
  `renderStructured: 5`, and `unavailable: 3`, with unsupported
  `slice-resource` diagnostics dropping from 8 to 3. The remaining unavailable
  bindings are `layer 2`, `编组 35`, and `编组 36`, all with
  `vector-raster-safety-policy-rejected`.
- Latest real Sketch smoke for `docs/公司app.sketch` / `首页备份` wrote
  `/tmp/pixelrosetta-v14-render-structured-composite-preview`; resource binding
  summary is `useAsset: 59`, `generatedAssets: 58`, `renderVector: 7`,
  `renderStructured: 7`, `ignoredEmpty: 1`, and `unavailable: 0`. Top-level
  `fidelitySummary.totalDiagnostics`, `unsupportedDiagnostics`, and
  `approximateDiagnostics` are all `0`.
- Completed and test-backed in this continuation: Task 11 optional font metrics boundary.
- Completed and test-backed in this continuation: Task 12 optional visual similarity metrics boundary.
- Completed in this continuation: Task 13 final documentation sanity check.
- Important correction: optional open-source libraries are provider tracks, not active accuracy improvements until their task-specific tests and fallback reports exist.
- Important correction: fidelity reports must describe observed Page Spec facts and renderer decisions. They must not be used as blanket production-readiness claims when a category is approximate, unsupported, or absent from the current artifact.
- Important correction: DOM fidelity statuses must be evidence-based. A category such as image fill, multiple fill, or gradient must not be reported as `exact` unless the current renderer and asset set can actually support the observed input form.
- Latest sketchtool direct-vector priority verification: `node --test
  tests/preview.test.js --test-name-pattern "prefers native design export for
  standalone page vector paths"` first failed because direct page vector paths
  still entered the vector rasterizer when a native design export provider was
  available, then passed after allowing direct vector primitives with
  design-export features to use native design export before the resvg fallback.
  Broader targeted `node --test tests/preview.test.js tests/pipeline.test.js
  tests/sketch.test.js --test-name-pattern "native design export|standalone page
  vector|design export provider|vector paths|generated image assets"` PASS with
  105/105 tests. Real sketchtool preview command `node src/cli.js preview
  docs/公司app.sketch --profile default --artboard-name 首页备份
  --design-export-provider sketchtool --sketchtool-path
  /Applications/Sketch.app/Contents/Resources/sketchtool/bin/sketchtool --out
  /private/tmp/pixelrosetta-native-vector-priority-check` emitted empty
  diagnostics, `fidelitySummary.totalDiagnostics: 0`, `assetCount: 64`,
  `nativeAssetCount: 43`, 43 files under `assets/native`, 11 files under
  `assets/generated`, 51 replacement images, and no `<svg>` occurrences in
  `preview.html`; `npm test` PASS with 542/542 tests.
- Latest auto design-export provider verification: `node --test
  tests/cli.test.js --test-name-pattern "auto-select sketchtool"` and
  `node --test tests/mcp.test.js --test-name-pattern "auto-select sketchtool"`
  first failed because `designExportProvider: "auto"` was rejected as
  unsupported, then passed after adding the shared auto provider loader path.
  Broader targeted `node --test tests/cli.test.js tests/mcp.test.js
  --test-name-pattern "auto-select sketchtool|sketchtool|design export
  manifest"` PASS with 51/51 tests. Real auto-provider smoke command `node
  src/cli.js preview docs/公司app.sketch --profile default --artboard-name
  首页备份 --design-export-provider auto --out
  /private/tmp/pixelrosetta-auto-provider-real-check` emitted empty
  diagnostics, `fidelitySummary.totalDiagnostics: 0`, `assetCount: 64`,
  `nativeAssetCount: 43`, 43 files under `assets/native`, 11 files under
  `assets/generated`, 51 replacement images, and no `<svg>` occurrences in
  `preview.html`; `npm test` PASS with 544/544 tests.
- Latest native artboard reference verification: CLI/MCP auto-provider tests
  first failed because `referenceArtboardPath` was absent, then passed after
  preview artifacts used `designExportProvider.exportArtboard()` when
  available. Targeted `node --test tests/cli.test.js tests/mcp.test.js
  --test-name-pattern "auto-select sketchtool|sketchtool|design export
  manifest"` PASS with 51/51 tests. Real auto-provider smoke command `node
  src/cli.js preview docs/公司app.sketch --profile default --artboard-name
  首页备份 --design-export-provider auto --out
  /private/tmp/pixelrosetta-reference-artboard-real-check` returned
  `referenceArtboardPath`, emitted empty diagnostics, wrote a native 375x1308
  `reference-artboard.png`, kept `nativeAssetCount: 43`, and had no `<svg>`
  occurrences in `preview.html`; `npm test` PASS with 544/544 tests.
- Latest native replacement transform verification: `node --test
  tests/preview.test.js --test-name-pattern "double-rotate native|does not
  restyle replacement|renders Sketch layer rotation"` first failed because a
  native replacement PNG still received the original Sketch CSS rotation, then
  passed after keeping transforms only for non-native replacement images. Real
  Sketch preview for `docs/公司app.sketch` / `首页备份` wrote
  `/private/tmp/pixelrosetta-native-transform-check`, emitted five
  `designExport.emptyRaster` warnings, kept the native background image without
  `transform:rotate(180deg)`, and produced a browser screenshot with the top
  blue background direction restored.
- Latest portable native-pack verification: targeted `node --test` over
  `tests/preview.test.js`, `tests/cli.test.js`, and `tests/mcp.test.js` PASS
  after adding `design-export-manifest.json` as a preview artifact and a
  `native-pack` CLI wrapper for Sketch-equipped machines. Real Sketch command
  `node src/cli.js preview docs/公司app.sketch --profile default
  --artboard-name 首页备份 --out
  /private/tmp/pixelrosetta-native-manifest-pack-check` wrote
  `designExportManifestPath`, `referenceArtboardPath`, 52 native manifest
  entries, and 52 files under `assets/native`; replaying with only
  `--design-export-manifest
  /private/tmp/pixelrosetta-native-manifest-pack-check/design-export-manifest.json`
  succeeded with empty diagnostics. Real `node src/cli.js native-pack
  docs/公司app.sketch --profile default --artboard-name 首页备份 --out
  /private/tmp/pixelrosetta-native-pack-command-check` also returned
  `designExportManifestPath` and `referenceArtboardPath`.
- Latest local Sketch plugin wrapper verification: `node --test
  tests/sketch-plugin.test.js` PASS with 6/6 tests, and `node --check` PASS
  for `scripts/install-sketch-plugin.mjs`,
  `scripts/package-sketch-plugin.mjs`, and
  `sketch-plugin/PixelRosettaNativePack.sketchplugin/Contents/Sketch/export-native-pack.js`.
  The wrapper installs a Sketch menu command that delegates to the existing
  `native-pack` pipeline using repo-local Node/CLI paths for local testing, and
  the packager emits a Sketch-recognized
  `PixelRosettaNativePack.sketchplugin` bundle for either local repo-bound
  testing or portable PATH-based CLI usage.
- Latest structured-mask preview verification: `node --test
  tests/preview.test.js --test-name-pattern "nested descendants inside masked"`
  first failed because `renderMaskedGroup()` flattened mask contents into empty
  container siblings, then passed after mask containers delegated visible
  descendants back through the structured tree renderer. Real preview command
  `node src/cli.js preview docs/公司app.sketch --profile default
  --artboard-name 首页备份 --out
  /private/tmp/pixelrosetta-structure-check-after-mask-fix` returned
  `previewMode: "structured"`, kept `fidelitySummary.totalDiagnostics: 0`, and
  produced nested mask content where child nodes are contained under their
  original group instead of being flattened as mask siblings.
- Latest structured codegen verification: `node --test tests/codegen.test.js
  tests/react-codegen.test.js tests/vue-codegen.test.js --test-name-pattern
  "nested DOM|parent-relative"` first failed because HTML, React, and Vue
  absolute-profile output flattened `layoutTree` descendants under the page
  root and emitted root-absolute child CSS. It passed after codegen started
  rendering the same nested `layoutTree` structure and computing CSS geometry
  relative to each generated node's parent. Real command `node src/cli.js
  generate docs/公司app.sketch --target vue --profile default --artboard-name
  首页备份 --out /private/tmp/pixelrosetta-structured-codegen-company-vue`
  produced `App.vue` where the first content group contains its child image
  node and nested child CSS is parent-relative.
- Latest single-content layout verification: targeted `node --test
  tests/responsive-layout.test.js tests/responsive-css.test.js
  tests/preview.test.js` first failed because decorative-card containers with
  one visible content child stayed constrained-absolute, then passed after
  promoting those containers to `geometry.single-content` flex-column layout
  while keeping the decorative background absolute.
- Latest CSS-shape/native-density verification: targeted `node --test
  tests/sketchtool-export.test.js tests/cli.test.js tests/mcp.test.js
  tests/preview.test.js` first failed because CSS-expressible standalone shape
  primitives were still exported as native PNG assets and the CLI manifest
  expected sketchtool scale `1`; it passed after keeping direct CSS-expressible
  shape primitives in structured DOM and defaulting sketchtool native PNG export
  to `--scales=2` with manifest `scale: 2`.
- Latest real Sketch verification for `docs/公司app.sketch` all pages wrote
  `/private/tmp/pixelrosetta-company-all-pages-v14-2` with 5 structured
  previews and empty fidelity diagnostics for every page. For `首页备份`, the
  search background layer `72B9EBBB-447A-4347-9879-849E6472CF29` renders as
  `<div class="pr-node pr-shape">` with CSS background/radius instead of
  `assets/native/...png`; the design export manifest contains 39 native assets,
  all with `scale: 2`; sampled native PNGs have intrinsic/display ratios of
  `2x` such as `48x48` for `24x24` icons and `80x80` for `40x40` icons.
- Latest full verification after this correction: `npm test` PASS with 587/587
  tests after updating stale tests that expected simple CSS shapes to rasterize
  or expected responsive CSS fallback diagnostics that are no longer emitted.
- Follow-up design work documented: v14.2 semantic tagging loop is captured in
  `docs/superpowers/plans/2026-07-09-pixelrosetta-v14-2-semantic-tagging-loop.md`.
  That plan introduces a model/agent-assisted tag request and validated patch
  flow so ambiguous controls such as search fields, buttons, tabs, icons,
  images, and cards can be classified without giving the model authority over
  Sketch-owned geometry, styles, text, source ids, or assets.

---

## Priority Bands

Implementation order is priority-gated, not numeric. Complete P0 in this order:
Task 0, Task 1, Task 2, Task 3, Task 4, then Task 6. Run P1 Task 5 only after
the P0 smoke/artifact gate passes. Run P2 Task 7 through Task 13 last.

**P0: Sketch-To-DOM Fidelity Loop**
- Task 0: DOM fidelity contract and renderer matrix.
- Task 1: Structured main preview renderer.
- Task 2: Direct Sketch primitive and slice import.
- Task 3: Page to resource artboard binding.
- Task 4: Asset-over-vector rendering policy for preview/codegen leaves.
- Task 6: Real Sketch smoke and agent artifacts.

**P1: Component Consumption From The Same Tree**
- Task 5: Component, icon, and slot planning on the same structured tree.

**P2: Optional Provider Boundaries**
- Task 7 through Task 12: dependency decision record and optional provider boundaries.
- Task 13: final documentation sanity check.

### Task 0 [P0]: DOM Fidelity Contract And Renderer Matrix

**Files:**
- Create: `src/render/dom-fidelity.js`
- Test: `tests/dom-fidelity.test.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Produces: `DOM_FIDELITY_MATRIX`.
- Produces: `FIDELITY_STATUSES`.
- Produces: `createDomFidelityReport(spec)`.
- Consumes: Page Spec `layoutTree`, `assets`, and `resourceBindings`.
- Produces: `dom-fidelity-report.json` data used by CLI/MCP artifacts in later tasks.
- Defines the professional baseline for Sketch-to-DOM fidelity. The required
  categories below are not a user checklist; they come from Sketch document,
  layer, style, export, and browser rendering models. Future real-file facts
  must extend the matrix instead of being silently ignored.

- [x] **Step 1: Write the failing DOM fidelity matrix test**

Create `tests/dom-fidelity.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DOM_FIDELITY_MATRIX,
  FIDELITY_STATUSES,
  createDomFidelityReport
} from '../src/render/dom-fidelity.js';

test('DOM_FIDELITY_MATRIX covers high-impact Sketch to DOM facts', () => {
  const categories = DOM_FIDELITY_MATRIX.map((entry) => entry.category);

  const requiredCategories = [
    'document-color-profile',
    'page-artboard-selection',
    'root-artboard',
    'group-container',
    'symbol-overrides',
    'visibility-locking',
    'nested-coordinate-space',
    'text',
    'rich-text-runs',
    'bitmap-image',
    'bitmap-density',
    'replacement-cut-asset',
    'rectangle',
    'rounded-rectangle',
    'oval',
    'vector-path',
    'boolean-vector-combine',
    'slice-resource',
    'export-options',
    'solid-fill',
    'multiple-fills',
    'image-fill',
    'linear-gradient',
    'radial-gradient',
    'unsupported-effect',
    'border',
    'shadow',
    'blur',
    'opacity-blend',
    'compositing-isolation',
    'mask-clip',
    'rotation-transform',
    'resizing-constraints',
    'paint-order'
  ];

  assert.deepEqual(
    requiredCategories.filter((category) => !categories.includes(category)),
    []
  );

  for (const entry of DOM_FIDELITY_MATRIX) {
    assert.ok(entry.sketchFacts.length > 0, `${entry.category} must name Sketch facts`);
    assert.ok(entry.target, `${entry.category} must name a DOM/CSS/SVG target`);
    assert.ok(FIDELITY_STATUSES.includes(entry.defaultStatus), `${entry.category} must use a valid default status`);
  }
});

test('createDomFidelityReport records DOM tags, CSS targets, and unsupported facts', () => {
  const spec = {
    metadata: {
      colorProfile: 'sRGB',
      selection: {
        generatedArtboardIds: ['root'],
        resourceArtboardIds: ['resource-artboard']
      }
    },
    assets: [
      {
        id: 'asset-logo',
        path: 'assets/logo.png',
        sourceLayerIds: ['resource-logo'],
        intrinsicSize: { width: 114, height: 124 },
        displayScale: 2,
        exportOptions: { format: 'png', scale: 2, suffix: '@2x' }
      }
    ],
    resourceBindings: [
      {
        pageLayerId: 'page-logo',
        resourceLayerId: 'resource-logo',
        resourceArtboardId: 'resource-artboard',
        decision: 'use-asset',
        assetId: 'asset-logo',
        exportOptions: { format: 'png', scale: 2, suffix: '@2x' }
      },
      {
        pageLayerId: 'page-vector-only',
        resourceLayerId: 'resource-vector-only',
        resourceArtboardId: 'resource-artboard',
        decision: 'unavailable',
        reason: 'matched-resource-slice-without-bitmap-bytes'
      }
    ],
    unsupportedSketchFacts: [
      {
        sourceLayerIds: ['blur-background'],
        category: 'unsupported-effect',
        reason: 'background-blur-with-nonrectangular-mask'
      }
    ],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      constraints: { horizontal: 'fixed', vertical: 'fixed' },
      children: [
        {
          id: 'title',
          sourceLayerIds: ['title'],
          type: 'text',
          geometry: { x: 24, y: 48, width: 160, height: 24 },
          text: {
            content: 'Hello',
            fontSize: 16,
            lineHeight: 22,
            runs: [
              { text: 'He', styles: { fills: ['#111827'], fontWeight: 600 } },
              { text: 'llo', styles: { fills: ['#2563eb'], fontWeight: 400 } }
            ]
          },
          styles: { fills: ['#111827'] },
          children: []
        },
        {
          id: 'card',
          sourceLayerIds: ['card'],
          type: 'shape',
          shape: 'rounded-rect',
          geometry: { x: 24, y: 96, width: 327, height: 120 },
          styles: {
            fills: [
              '#ffffff',
              'linear-gradient(180deg,#ffffff 0%,#f8fafc 100%)'
            ],
            borders: [{ width: 1, color: '#e5e7eb' }],
            radius: 12,
            shadows: [{ x: 0, y: 8, blur: 20, spread: 0, color: '#0000001f' }],
            blendMode: 'normal',
            isolation: true
          },
          children: []
        },
        {
          id: 'page-logo',
          sourceLayerIds: ['page-logo'],
          type: 'group',
          geometry: { x: 160, y: 120, width: 57, height: 62 },
          asset: { id: 'asset-logo', replacement: true, path: 'assets/logo.png' },
          children: [
            {
              id: 'page-logo-vector-child',
              sourceLayerIds: ['page-logo-vector-child'],
              type: 'shape',
              geometry: { x: 160, y: 120, width: 57, height: 62 },
              shape: 'path',
              path: {
                type: 'path',
                booleanOperation: 'union',
                commands: []
              },
              styles: {},
              children: []
            }
          ]
        },
        {
          id: 'avatar',
          sourceLayerIds: ['avatar'],
          type: 'image',
          geometry: { x: 24, y: 244, width: 48, height: 48 },
          asset: { id: 'asset-logo', path: 'assets/logo.png', scale: 2 },
          styles: { radius: 24 },
          children: []
        },
        {
          id: 'locked-hidden-guide',
          sourceLayerIds: ['locked-hidden-guide'],
          type: 'group',
          visible: false,
          locked: true,
          geometry: { x: 0, y: 0, width: 10, height: 10 },
          styles: {},
          children: []
        }
      ]
    }
  };

  const report = createDomFidelityReport(spec);
  const byCategory = new Map(report.coverage.map((entry) => [entry.category, entry]));

  assert.equal(report.schemaVersion, 'pixelrosetta.dom-fidelity.v1');
  assert.ok(report.coverage.every((entry) => FIDELITY_STATUSES.includes(entry.status)));
  assert.equal(byCategory.get('text').target.domTag, 'div');
  assert.ok(byCategory.get('rounded-rectangle').target.cssProperties.includes('border-radius'));
  assert.ok(byCategory.get('linear-gradient').target.cssProperties.includes('background'));
  assert.equal(byCategory.get('replacement-cut-asset').target.domTag, 'img');
  assert.equal(byCategory.get('replacement-cut-asset').status, 'asset-exact');
  assert.equal(byCategory.get('bitmap-density').status, 'exact');
  assert.equal(byCategory.get('boolean-vector-combine').status, 'approximate');
  assert.equal(byCategory.get('unsupported-effect').status, 'unsupported');
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.reason === 'matched-resource-slice-without-bitmap-bytes' && diagnostic.status === 'unsupported'));
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.reason === 'background-blur-with-nonrectangular-mask' && diagnostic.status === 'unsupported'));
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/dom-fidelity.test.js`

Expected: FAIL because `src/render/dom-fidelity.js` does not exist.

- [x] **Step 3: Implement the fidelity matrix and report creator**

Create `src/render/dom-fidelity.js`:

```js
export const FIDELITY_STATUSES = [
  'exact',
  'asset-exact',
  'semantic-equivalent',
  'approximate',
  'unsupported'
];

export const DOM_FIDELITY_MATRIX = [
  matrixEntry('document-color-profile', ['document.colorSpace', 'meta.colorProfile'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('page-artboard-selection', ['page', 'artboard', 'selection'], { metadata: true }, 'exact'),
  matrixEntry('root-artboard', ['artboard', 'frame'], { domTag: 'main', cssProperties: ['width', 'height', 'background', 'overflow'] }, 'exact'),
  matrixEntry('group-container', ['group', 'symbolInstance'], { domTag: 'div', cssProperties: ['position', 'left', 'top', 'width', 'height', 'opacity', 'transform'] }, 'exact'),
  matrixEntry('symbol-overrides', ['symbolInstance.overrides'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('visibility-locking', ['isVisible', 'isLocked'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('nested-coordinate-space', ['frame', 'group.frame', 'symbol.frame', 'mask.frame'], { cssProperties: ['position', 'left', 'top', 'width', 'height'] }, 'exact'),
  matrixEntry('text', ['text'], { domTag: 'div', cssProperties: ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-decoration-line', 'color'] }, 'exact'),
  matrixEntry('rich-text-runs', ['attributedString.attributes'], { domTag: 'span', cssProperties: ['font-family', 'font-size', 'font-weight', 'color'] }, 'exact'),
  matrixEntry('bitmap-image', ['bitmap'], { domTag: 'img', cssProperties: ['width', 'height', 'object-fit', 'object-position'] }, 'asset-exact'),
  matrixEntry('bitmap-density', ['image._ref', 'exportOptions.scale'], { metadata: true, cssProperties: ['width', 'height'] }, 'exact'),
  matrixEntry('replacement-cut-asset', ['slice', 'exportable resource bitmap'], { domTag: 'img', cssProperties: ['width', 'height', 'object-fit', 'object-position'] }, 'asset-exact'),
  matrixEntry('rectangle', ['rectangle'], { domTag: 'div', cssProperties: ['background', 'border', 'box-shadow'] }, 'exact'),
  matrixEntry('rounded-rectangle', ['rectangle.fixedRadius'], { domTag: 'div', cssProperties: ['border-radius', 'background', 'border', 'box-shadow'] }, 'exact'),
  matrixEntry('oval', ['oval'], { domTag: 'div', cssProperties: ['border-radius', 'background', 'border'] }, 'exact'),
  matrixEntry('vector-path', ['shapePath'], { domTag: 'svg', cssProperties: ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'] }, 'exact'),
  matrixEntry('boolean-vector-combine', ['shapeGroup.booleanOperation'], { domTag: 'svg', cssProperties: ['fill-rule', 'clip-rule'] }, 'approximate'),
  matrixEntry('slice-resource', ['slice'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('export-options', ['exportOptions'], { metadata: true }, 'exact'),
  matrixEntry('solid-fill', ['style.fills.color'], { cssProperties: ['background', 'color'] }, 'exact'),
  matrixEntry('multiple-fills', ['style.fills[]'], { cssProperties: ['background'] }, 'exact'),
  matrixEntry('image-fill', ['style.fills.image'], { cssProperties: ['background-image', 'background-size', 'background-position'] }, 'exact'),
  matrixEntry('linear-gradient', ['gradient.linear'], { cssProperties: ['background'] }, 'exact'),
  matrixEntry('radial-gradient', ['gradient.radial'], { cssProperties: ['background'] }, 'exact'),
  matrixEntry('unsupported-effect', ['unsupported gradient', 'unsupported blur', 'unsupported compositing'], { metadata: true }, 'unsupported'),
  matrixEntry('border', ['style.borders'], { cssProperties: ['border', 'box-shadow'] }, 'exact'),
  matrixEntry('shadow', ['style.shadows', 'style.innerShadows'], { cssProperties: ['box-shadow'] }, 'exact'),
  matrixEntry('blur', ['style.blur'], { cssProperties: ['filter', 'backdrop-filter'] }, 'exact'),
  matrixEntry('opacity-blend', ['opacity', 'blendMode'], { cssProperties: ['opacity', 'mix-blend-mode'] }, 'exact'),
  matrixEntry('compositing-isolation', ['group.blendMode', 'isolation'], { cssProperties: ['isolation', 'mix-blend-mode'] }, 'exact'),
  matrixEntry('mask-clip', ['hasClippingMask', 'clipPath'], { domTag: 'div', cssProperties: ['overflow', 'clip-path'] }, 'exact'),
  matrixEntry('rotation-transform', ['rotation'], { cssProperties: ['transform', 'transform-origin'] }, 'exact'),
  matrixEntry('resizing-constraints', ['resizingConstraint'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('paint-order', ['layers[]'], { cssProperties: ['dom-order', 'z-index'] }, 'exact')
];

function matrixEntry(category, sketchFacts, target, defaultStatus) {
  return { category, sketchFacts, target, defaultStatus };
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children ?? []) {
    walk(child, visit);
  }
}

function readFills(node) {
  return node.styles?.fills ?? [];
}

function hasGradient(node, kind) {
  return readFills(node).some((fill) => String(fill).includes(`${kind}-gradient`));
}

function hasImageFill(node) {
  return readFills(node).some((fill) => typeof fill === 'object' && fill?.type === 'image');
}

function categoryStatus(category, spec, usedCategories) {
  if (category === 'replacement-cut-asset' && usedCategories.has(category)) {
    return 'asset-exact';
  }
  if (category === 'bitmap-image' && usedCategories.has(category)) {
    return 'asset-exact';
  }
  if (category === 'boolean-vector-combine' && usedCategories.has(category)) {
    return 'approximate';
  }
  if (category === 'slice-resource' && (spec.resourceBindings ?? []).some((binding) => binding.decision === 'unavailable')) {
    return 'unsupported';
  }
  if (category === 'unsupported-effect') {
    return 'unsupported';
  }

  return DOM_FIDELITY_MATRIX.find((entry) => entry.category === category).defaultStatus;
}

export function createDomFidelityReport(spec) {
  const usedCategories = new Set(['root-artboard', 'paint-order']);
  const diagnostics = [];

  if (spec.metadata?.colorProfile) {
    usedCategories.add('document-color-profile');
  }
  if (spec.metadata?.selection) {
    usedCategories.add('page-artboard-selection');
  }
  if ((spec.assets ?? []).some((asset) => asset.exportOptions)) {
    usedCategories.add('export-options');
  }

  walk(spec.layoutTree, (node) => {
    if (node.type === 'group' || node.type === 'frame') {
      usedCategories.add('group-container');
    }
    if ((node.children ?? []).length > 0) {
      usedCategories.add('nested-coordinate-space');
    }
    if (node.symbol?.overrides || node.overrides) {
      usedCategories.add('symbol-overrides');
    }
    if (node.visible === false || node.locked === true) {
      usedCategories.add('visibility-locking');
    }
    if (node.type === 'text') {
      usedCategories.add('text');
      usedCategories.add('solid-fill');
      if ((node.text?.runs ?? []).length > 0) {
        usedCategories.add('rich-text-runs');
      }
    }
    if (node.type === 'image') {
      usedCategories.add('bitmap-image');
      if (node.asset?.scale || node.asset?.displayScale) {
        usedCategories.add('bitmap-density');
      }
    }
    if (node.asset?.replacement) {
      usedCategories.add('replacement-cut-asset');
      if (node.asset?.scale || node.asset?.displayScale) {
        usedCategories.add('bitmap-density');
      }
    }
    if (node.type === 'shape') {
      if (node.shape === 'ellipse') {
        usedCategories.add('oval');
      } else if (node.shape === 'rounded-rect') {
        usedCategories.add('rounded-rectangle');
      } else {
        usedCategories.add('rectangle');
      }
      if (node.path?.type === 'path') {
        usedCategories.add('vector-path');
      }
      if (node.path?.booleanOperation || node.path?.combined === true) {
        usedCategories.add('boolean-vector-combine');
      }
    }
    if (readFills(node).length > 1) {
      usedCategories.add('multiple-fills');
    }
    if (hasImageFill(node)) {
      usedCategories.add('image-fill');
    }
    if (hasGradient(node, 'linear')) {
      usedCategories.add('linear-gradient');
    }
    if (hasGradient(node, 'radial')) {
      usedCategories.add('radial-gradient');
    }
    if ((node.styles?.borders ?? []).length > 0) {
      usedCategories.add('border');
    }
    if ((node.styles?.shadows ?? []).length > 0 || (node.styles?.innerShadows ?? []).length > 0) {
      usedCategories.add('shadow');
    }
    if (node.styles?.blur) {
      usedCategories.add('blur');
    }
    if (typeof node.opacity === 'number' || node.styles?.blendMode) {
      usedCategories.add('opacity-blend');
    }
    if (node.styles?.isolation || node.styles?.blendMode) {
      usedCategories.add('compositing-isolation');
    }
    if (node.mask || (node.children ?? []).some((child) => child.mask)) {
      usedCategories.add('mask-clip');
    }
    if (typeof node.rotation === 'number' && node.rotation !== 0) {
      usedCategories.add('rotation-transform');
    }
    if (node.constraints) {
      usedCategories.add('resizing-constraints');
    }
  });

  for (const binding of spec.resourceBindings ?? []) {
    usedCategories.add('slice-resource');
    if (binding.exportOptions) {
      usedCategories.add('export-options');
    }
    if (binding.decision === 'unavailable') {
      diagnostics.push({
        sourceLayerIds: [binding.pageLayerId, binding.resourceLayerId].filter(Boolean),
        category: 'slice-resource',
        severity: 'warning',
        status: 'unsupported',
        reason: binding.reason
      });
    }
  }

  for (const fact of spec.unsupportedSketchFacts ?? []) {
    usedCategories.add(fact.category ?? 'unsupported-effect');
    diagnostics.push({
      sourceLayerIds: fact.sourceLayerIds ?? [],
      category: fact.category ?? 'unsupported-effect',
      severity: 'warning',
      status: 'unsupported',
      reason: fact.reason
    });
  }

  return {
    schemaVersion: 'pixelrosetta.dom-fidelity.v1',
    coverage: DOM_FIDELITY_MATRIX
      .filter((entry) => usedCategories.has(entry.category))
      .map((entry) => ({
        ...entry,
        status: categoryStatus(entry.category, spec, usedCategories)
      })),
    diagnostics
  };
}
```

- [x] **Step 4: Re-export the report helper from the preview module**

In `src/render/html-preview.js`, re-export the report helper so later CLI/MCP
tasks can write the same fidelity report next to preview artifacts without
depending on a second public module path:

```js
export { createDomFidelityReport } from './dom-fidelity.js';
```

The renderer does not need to write files in this task. The important interface
is that preview artifacts and fidelity reports can be produced from the same
render package.

- [x] **Step 5: Run focused tests**

Run: `node --test tests/dom-fidelity.test.js tests/preview.test.js`

Expected: PASS.

- [x] **Step 6: Commit**

```bash
git add src/render/dom-fidelity.js src/render/html-preview.js src/types.d.ts tests/dom-fidelity.test.js
git commit -m "feat: define sketch dom fidelity matrix"
```

---

### Task 1 [P0]: Structured Main Preview Renderer

**Files:**
- Modify: `src/render/html-preview.js`
- Modify: `tests/preview.test.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: `renderHtmlPreview(spec)` and `writeHtmlPreview(spec, outDir, options)`.
- Produces: `renderHtmlPreview(spec)` as the nested-tree main preview.
- Produces: `renderFlatDebugPreview(spec)` for the old flat absolute preview.
- Produces: `writeHtmlPreview(spec, outDir, { includeDebugFlatPreview?: boolean })`.

- [x] **Step 1: Write the failing structured preview test**

Add this test to `tests/preview.test.js`:

```js
test('renderHtmlPreview preserves nested layout structure in the main preview', () => {
  const spec = {
    metadata: { page: { name: 'Structured Preview' } },
    assets: [],
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      styles: { fills: ['#ffffff'] },
      children: [
        {
          id: 'card',
          sourceLayerIds: ['card'],
          type: 'group',
          name: 'Card',
          geometry: { x: 24, y: 80, width: 327, height: 120 },
          styles: { fills: ['#ffffff'], radius: 12 },
          children: [
            {
              id: 'card-title',
              sourceLayerIds: ['card-title'],
              type: 'text',
              name: 'Card Title',
              geometry: { x: 40, y: 104, width: 160, height: 24 },
              styles: { fills: ['#111827'] },
              text: { content: 'Account', fontSize: 16 },
              children: []
            }
          ]
        }
      ]
    }
  };

  const html = renderHtmlPreview(spec);

  assert.match(html, /class="pr-node pr-group" data-source="card"/);
  assert.match(html, /data-source="card"[^>]*left:24px;top:80px;width:327px;height:120px/);
  assert.match(html, /data-source="card-title"[^>]*left:16px;top:24px;width:160px;height:24px/);
  assert.ok(html.indexOf('data-source="card"') < html.indexOf('data-source="card-title"'));
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/preview.test.js`

Expected: FAIL because the current renderer flattens `card-title` as a root sibling with `left:40px;top:104px`.

- [x] **Step 3: Extract the old flat renderer**

In `src/render/html-preview.js`, rename the current flatten-based rendering path into:

```js
export function renderFlatDebugPreview(spec) {
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const assetMap = new Map((spec.assets ?? []).map((asset) => [asset.id, asset]));
  const nodes = flattenNodes(root).sort((left, right) => (left.paintOrder ?? 0) - (right.paintOrder ?? 0));
  const renderedNodes = nodes.map((node) => renderNode(node, assetMap)).join('\n');
  return renderHtmlDocument(spec, rootFill, renderedNodes, 'debug-flat');
}
```

Keep `flattenNodes()` private to the debug renderer and mask helper until later tasks replace mask rendering.

- [x] **Step 4: Implement parent-relative structured rendering**

Add these helpers in `src/render/html-preview.js` and route `renderHtmlPreview(spec)` through `renderTreeChildren(root, assetMap)`:

```js
function localGeometry(node, parent) {
  if (!parent) {
    return node.geometry;
  }
  return {
    x: node.geometry.x - parent.geometry.x,
    y: node.geometry.y - parent.geometry.y,
    width: node.geometry.width,
    height: node.geometry.height
  };
}

function geometryStyleFor(node, parent) {
  const geometry = localGeometry(node, parent);
  return `position:absolute;left:${px(geometry.x)};top:${px(geometry.y)};width:${px(geometry.width)};height:${px(geometry.height)};`;
}

function renderTreeChildren(node, assetMap) {
  return (node.children ?? [])
    .filter((child) => child.visible !== false)
    .map((child) => renderTreeNode(child, node, assetMap))
    .join('\n');
}
```

Update style helpers so the structured renderer passes the parent into the
geometry style calculation instead of using root-absolute coordinates.

- [x] **Step 5: Preserve visual order without flattening**

Render siblings in their existing Sketch order. Do not recurse into a node after
rendering it as a replacement asset or mask container.

Use this structure for non-leaf groups:

```html
<div class="pr-node pr-group" data-source="card" style="position:absolute;left:24px;top:80px;width:327px;height:120px;background:#ffffff;border-radius:12px;">
  <div class="pr-node pr-text" data-source="card-title" style="position:absolute;left:16px;top:24px;width:160px;height:24px;color:#111827;background:transparent;font-size:16px;">Account</div>
</div>
```

Keep text, image, shape, and SVG shape output as leaves unless a later task
explicitly marks them as containers.

- [x] **Step 6: Update writeHtmlPreview artifact behavior**

Change `writeHtmlPreview()` to always write structured `preview.html`. When
`includeDebugFlatPreview === true`, also write `debug-flat-preview.html`.

Expected return shape:

```js
{
  previewPath: join(outDir, 'preview.html'),
  debugFlatPreviewPath: join(outDir, 'debug-flat-preview.html')
}
```

Omit `debugFlatPreviewPath` when the option is not enabled.

- [x] **Step 7: Run focused preview tests**

Run: `node --test tests/preview.test.js`

Expected: PASS. Existing tests that asserted root-absolute child coordinates
inside nested groups should be updated to assert parent-relative coordinates.

- [x] **Step 8: Commit**

Status calibration: superseded by aggregate commit `8b25870` (`feat: improve sketch structured preview fidelity`).

```bash
git add src/render/html-preview.js src/types.d.ts tests/preview.test.js
git commit -m "feat: render structured html preview"
```

---

### Task 2 [P0]: Direct Sketch Primitive And Slice Import

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/preview.test.js`
- Modify: `src/importers/sketch.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: Sketch layers with `_class` values `rectangle`, `oval`, `shapePath`, and `slice`.
- Produces: layout nodes with accurate `type`, `shape`, `path`, `sketchClass`, and optional `slice` metadata.

- [x] **Step 1: Write the failing importer test**

Add a helper `sketchArchiveWithDirectPrimitiveLayers()` containing:

```js
{
  _class: 'rectangle',
  do_objectID: 'plain-rect',
  name: 'Plain Rect',
  frame: { x: 24, y: 48, width: 80, height: 40 },
  style: { fills: [{ isEnabled: true, color: { red: 1, green: 1, blue: 1, alpha: 1 } }] },
  layers: []
}
```

Also include direct `oval`, direct `shapePath`, and direct `slice` layers. Add
this helper and assertions to `tests/sketch.test.js`:

```js
function findSourceNode(node, sourceId) {
  if (node.sourceId === sourceId) {
    return node;
  }
  for (const child of node.children ?? []) {
    const match = findSourceNode(child, sourceId);
    if (match) {
      return match;
    }
  }
  return null;
}

const ast = await parseDesignFile(sketchPath);

assert.equal(findSourceNode(ast.root, 'plain-rect').type, 'shape');
assert.equal(findSourceNode(ast.root, 'plain-rect').shape, 'rect');
assert.equal(findSourceNode(ast.root, 'direct-oval').shape, 'ellipse');
assert.equal(findSourceNode(ast.root, 'direct-path').path.type, 'path');
assert.equal(findSourceNode(ast.root, 'logo-slice').type, 'slice');
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/sketch.test.js`

Expected: FAIL because direct primitive classes currently fall through as
generic groups.

- [x] **Step 3: Add primitive class helpers**

In `src/importers/sketch.js`, add:

```js
function isShapeLayerClass(layer) {
  return ['shapeGroup', 'rectangle', 'oval', 'shapePath'].includes(layer?._class);
}

function isSliceLayer(layer) {
  return layer?._class === 'slice';
}
```

Update `shapeKind(layer)` so direct `oval` returns `ellipse`, direct
`rectangle` returns `rounded-rect` when `fixedRadius` is a positive number, and
direct `shapePath` returns `path`.

- [x] **Step 4: Update shapePath extraction**

Make `shapePath(layer)` read direct shape paths before scanning child layers:

```js
function shapePath(layer) {
  if (layer?._class === 'shapePath') {
    return pathFromShapeLayer(layer);
  }
  const childPath = (layer.layers ?? []).find((child) => child._class === 'shapePath');
  return childPath ? pathFromShapeLayer(childPath) : null;
}
```

Use the existing path conversion logic for `pathFromShapeLayer()`.

- [x] **Step 5: Convert slices as non-page resource facts**

In `convertLayer()`, return a node like this for `slice`:

```js
{
  sourceId: layer.do_objectID,
  type: 'slice',
  name: layer.name ?? layer.do_objectID,
  geometry,
  visible,
  opacity,
  rotation,
  sketchClass: 'slice',
  slice: {
    exportFormats: exportFormats(layer.exportOptions),
    hasExportOptions: Boolean(layer.exportOptions)
  },
  styles: {},
  children: []
}
```

Do not render slice nodes as normal visible page groups in the main preview.

- [x] **Step 6: Add preview coverage for primitive shapes**

In `tests/preview.test.js`, assert direct rectangles render as rectangles, direct
ovals render with `border-radius:50%`, and direct paths render as SVG paths.

- [x] **Step 7: Run focused tests**

Run: `node --test tests/sketch.test.js tests/preview.test.js`

Expected: PASS.

- [x] **Step 8: Commit**

Status calibration: superseded by aggregate commit `8b25870` (`feat: improve sketch structured preview fidelity`).

```bash
git add src/importers/sketch.js src/types.d.ts tests/helpers/sketch-archive.js tests/sketch.test.js tests/preview.test.js
git commit -m "feat: import direct sketch primitives"
```

---

### Task 3 [P0]: Page To Resource Artboard Binding

**Files:**
- Modify: `tests/helpers/sketch-archive.js`
- Modify: `tests/sketch.test.js`
- Modify: `tests/pipeline.test.js`
- Modify: `src/importers/sketch.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/schema/page-spec.schema.json`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: Sketch page artboards and resource/cut artboards from the same document.
- Consumes: `exportPageSpecBatch(filePath, { artboardNames, artboardIds, artboardSelection })`.
- Consumes: resource selection options `resourceArtboardName`, `resourceArtboardNames`, `resourceArtboardId`, `resourceArtboardIds`, and `resourceArtboardSelection`.
- Produces: `spec.metadata.resources.artboards`.
- Produces: `spec.resourceBindings`.
- Produces: batch items that generate selected page artboards while linking cut/resource artboards as asset sources.
- Produces: layout nodes with `asset.replacement === true` when a resource bitmap is selected.

- [x] **Step 1: Write the failing resource binding test**

Add `sketchArchiveWithPageAndCutResource()`:

- page artboard: `Login` with a vector/group node named `LOGO`;
- resource artboard: `切图` with a bitmap layer named `LOGO`;
- bitmap bytes stored under `images/logo-cut.png`.

Add assertions:

```js
const spec = await exportPageSpec(sketchPath, { adapter: 'html', artboardName: 'Login' });
const logo = findLayoutNode(spec.layoutTree, 'page-logo');

assert.equal(spec.metadata.resources.artboards[0].name, '切图');
assert.equal(spec.resourceBindings[0].pageLayerId, 'page-logo');
assert.equal(spec.resourceBindings[0].resourceLayerId, 'resource-logo');
assert.equal(spec.resourceBindings[0].decision, 'use-asset');
assert.equal(logo.asset.replacement, true);
assert.equal(logo.asset.id, spec.resourceBindings[0].assetId);
```

- [x] **Step 2: Write the failing multi-selection resource association test**

Use the same fixture and assert single, repeated, all-page, and all-artboard
selection semantics are stable:

```js
const selected = await exportPageSpecBatch(sketchPath, {
  artboardNames: ['Login', 'Home'],
  assetOutDir: outDir
});
assert.deepEqual(selected.items.map((item) => item.artboardName), ['Login', 'Home']);
assert.ok(selected.items.every((item) => {
  return item.spec.metadata.resources.artboards.some((artboard) => artboard.name === '切图');
}));

const allPages = await exportPageSpecBatch(sketchPath, {
  artboardSelection: 'all-pages',
  assetOutDir: outDir
});
assert.equal(allPages.items.some((item) => item.artboardName === '切图'), false);
assert.ok(allPages.items.every((item) => {
  return item.spec.assets.some((asset) => asset.path === 'assets/logo-cut.png');
}));

const allArtboards = await exportPageSpecBatch(sketchPath, {
  artboardSelection: 'all-artboards',
  assetOutDir: outDir
});
assert.equal(allArtboards.items.some((item) => item.artboardName === '切图'), true);
```

- [x] **Step 3: Write the failing explicit resource selection test**

Assert an explicitly selected resource artboard limits the candidate pool:

```js
const spec = await exportPageSpec(sketchPath, {
  adapter: 'html',
  artboardName: 'Login',
  resourceArtboardNames: ['切图']
});

assert.deepEqual(spec.metadata.resources.artboards.map((artboard) => artboard.name), ['切图']);
assert.equal(spec.resourceBindings[0].resourceArtboardId, 'resource-cut-board');
```

- [x] **Step 4: Run the test to verify it fails**

Run: `node --test tests/sketch.test.js tests/pipeline.test.js`

Expected: FAIL because resource assets are collected globally but not attached
back to page nodes and multi-selection/resource-selection semantics are not yet
covered by the new binding report.

- [x] **Step 5: Classify resource artboards**

In `src/importers/sketch.js`, keep the existing page-artboard role detection and
normalize resource names with:

```js
function isResourceArtboardName(name) {
  return /切图|slice|asset|资源/i.test(String(name ?? ''));
}
```

Selected page artboards generate UI. Resource artboards are retained under
`design.resourceRoots` and excluded from generated pages unless explicitly
selected as a page.

- [x] **Step 6: Build resource candidate records**

Create records with this shape:

```js
{
  resourceLayerId,
  resourceArtboardId,
  name,
  normalizedName,
  geometry,
  asset,
  slice,
  sourceLayerIds
}
```

Only candidates with bitmap bytes can produce `decision: 'use-asset'`. Vector
or slice-only candidates remain candidates but produce diagnostics until a
rasterization fallback exists.

- [x] **Step 7: Attach strict resource matches in the pipeline**

In `src/core/pipeline.js`, add deterministic matching:

1. exact normalized name match;
2. normalized name plus similar size, where both width and height differ by
   no more than 40 percent;
3. no fuzzy text matching in v14.1.

Produce this binding:

```js
{
  pageLayerId: pageNode.sourceId,
  resourceLayerId: candidate.resourceLayerId,
  resourceArtboardId: candidate.resourceArtboardId,
  matchKind: 'exact-name',
  confidence: 0.95,
  assetId: candidate.asset.id,
  decision: 'use-asset',
  reason: 'matched-resource-bitmap-by-name'
}
```

Clone the asset onto the page node as:

```js
{
  ...candidate.asset,
  replacement: true,
  sourceLayerIds: [pageNode.sourceId, candidate.resourceLayerId]
}
```

- [x] **Step 8: Preserve page and resource selection semantics**

Ensure batch selection keeps the current behavior:

- `artboardNames` and `artboardIds` generate exactly those page artboards.
- `artboardSelection: 'all-pages'` excludes resource artboards from generated pages.
- `artboardSelection: 'all-artboards'` includes resource artboards as generated debug pages.
- `resourceArtboardNames`, `resourceArtboardIds`, and `resourceArtboardSelection` only control the asset candidate pool.

- [x] **Step 9: Emit unavailable diagnostics for vector-only resource slices**

When a resource candidate matches by name but has no bitmap bytes, emit:

```js
{
  pageLayerId,
  resourceLayerId,
  decision: 'unavailable',
  reason: 'matched-resource-slice-without-bitmap-bytes'
}
```

Do not silently redraw it as if it were equivalent to a designer-provided asset.

- [x] **Step 10: Update schema and types**

Extend Page Spec schema and TypeScript declarations for:

- `metadata.resources.artboards`;
- `resourceBindings`;
- `asset.replacement`;
- `asset.sourceLayerIds`.

- [x] **Step 11: Run focused tests**

Run: `node --test tests/sketch.test.js tests/pipeline.test.js tests/schema.test.js`

Expected: PASS.

- [x] **Step 12: Commit**

Status calibration: superseded by aggregate commit `8b25870` (`feat: improve sketch structured preview fidelity`).

```bash
git add src/importers/sketch.js src/core/pipeline.js src/schema/page-spec.schema.json src/types.d.ts tests/helpers/sketch-archive.js tests/sketch.test.js tests/pipeline.test.js tests/schema.test.js
git commit -m "feat: bind page layers to sketch resources"
```

---

### Task 4 [P0]: Asset-Over-Vector Rendering And Codegen Policy

**Files:**
- Modify: `tests/preview.test.js`
- Modify: `tests/vue-codegen.test.js`
- Modify: `tests/component-binding.test.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/codegen/vue.js`
- Modify: `src/codegen/binding/semantic.js`
- Modify: `src/codegen/binding/engine.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: layout nodes with `asset.replacement === true`.
- Produces: preview image leaves instead of decomposed vector children.
- Produces: Vue image output or asset-backed component props for replacement assets.
- Produces: diagnostics when an icon/component replacement is lower confidence than the design asset.

- [x] **Step 1: Write the failing preview replacement test**

Add this test:

```js
test('renderHtmlPreview collapses replacement asset nodes into image leaves', () => {
  const spec = replacementAssetSpec();
  const html = renderHtmlPreview(spec);

  assert.match(html, /<img class="pr-node pr-image" data-source="complex-icon"/);
  assert.match(html, /src="assets\/complex-icon.png"/);
  assert.doesNotMatch(html, /data-source="complex-icon-vector-child"/);
});
```

- [x] **Step 2: Write the failing Vue replacement test**

In `tests/vue-codegen.test.js`, assert a replacement asset node generates image
markup and the generation report records the design-asset decision:

```js
assert.match(appVue, /<img class="pr-node pr-asset pr-complex-icon"/);
assert.equal(report.assetPolicy.decisions[0].decision, 'use-design-asset');
```

- [x] **Step 3: Status calibrated for missing RED-run evidence**

Run: `node --test tests/preview.test.js tests/vue-codegen.test.js tests/component-binding.test.js`

Expected: FAIL because replacement assets are not yet treated as collapsed
visual leaves across preview and codegen.

Status calibration: not separately observed in the current continuation; the
post-implementation focused run passed and is recorded in Step 7.

- [x] **Step 4: Render replacement assets before shape/group logic**

In `src/render/html-preview.js`, add:

```js
function isReplacementAssetNode(node) {
  return Boolean(node.asset?.replacement);
}
```

In structured rendering, check this before `type === 'shape'` or generic group
rendering. Return an image node and do not render children.

- [x] **Step 5: Update Vue generation**

In `src/codegen/vue.js`, treat replacement asset nodes as asset leaves. Preserve
their geometry and source trace. Do not emit decomposed vector child nodes in the
generated Vue profile or `App.vue`.

- [x] **Step 6: Update component binding policy**

In `src/codegen/binding/engine.js`, enforce the final replacement-asset
selection policy after candidate ranking:

```js
if (semanticNode.role === 'icon' && semanticNode.layoutNode?.asset?.replacement && best.confidence < 0.92) {
  return 'prefer-design-asset';
}
```

Use `0.92` as the v14.1 threshold. The test must cover that a component-library
icon with `confidence: 0.91` does not replace the design asset.

- [x] **Step 7: Run focused tests**

Run: `node --test tests/preview.test.js tests/vue-codegen.test.js tests/component-binding.test.js`

Observed: PASS with `node --test tests/sketch.test.js tests/preview.test.js tests/vue-codegen.test.js tests/component-binding.test.js`.

- [x] **Step 8: Commit**

Status calibration: superseded by aggregate commit `8b25870` (`feat: improve sketch structured preview fidelity`).

```bash
git add src/render/html-preview.js src/codegen/vue.js src/codegen/binding/semantic.js src/codegen/binding/engine.js src/types.d.ts tests/preview.test.js tests/vue-codegen.test.js tests/component-binding.test.js
git commit -m "feat: prefer design assets over unsafe vector reconstruction"
```

---

### Task 5 [P1]: Component, Icon, And Slot Planning On The Same Tree

**Files:**
- Modify: `tests/composition-planner.test.js`
- Modify: `tests/component-binding.test.js`
- Modify: `src/codegen/binding/composition-planner.js`
- Modify: `src/codegen/binding/slots.js`
- Modify: `src/codegen/binding/semantic.js`
- Modify: `src/codegen/vue.js`

**Interfaces:**
- Consumes: the same structured `layoutTree` used by `renderHtmlPreview()`.
- Consumes: plural `componentLibraries`, for example `['ant-design-vue', 'vant']`.
- Produces: slot and component plans that respect replacement asset leaves.
- Produces: no regression to singular `componentLibrary` adapter metadata.
- Produces: style decisions that keep theme tokens and safe props ahead of shared or component overrides.
- Produces: no component plan derived from `debug-flat-preview.html`.

- [x] **Step 1: Write the failing structured composition test**

Add a Page Spec with:

- `Card` group;
- `Card Header` child;
- `Card Body` child;
- replacement asset child named `Status Icon`;
- button-like child.

Assert:

```js
const plan = createCompositionPlan(spec, { componentLibraries: ['ant-design-vue', 'vant'] });

assert.equal(plan.source, 'layoutTree');
assert.equal(plan.nodes.find((node) => node.name === 'Card').slots.header.length, 1);
assert.equal(plan.nodes.find((node) => node.name === 'Card').slots.default.length, 1);
assert.equal(plan.nodes.find((node) => node.name === 'Status Icon').decision, 'design-asset');
```

- [x] **Step 2: Write the failing multi-library and theme-first regression test**

Add a test that rejects singular component-library metadata and keeps theme
coverage ahead of shared overrides:

```js
const plan = createCompositionPlan(spec, {
  componentLibraries: ['ant-design-vue', 'vant'],
  componentLibrary: 'ant-design-vue',
  themeResults: {
    'ant-design-vue': {
      themeDelta: {
        controlHeight: { target: 28, strategy: 'theme-token', path: 'theme.token.controlHeight' }
      }
    }
  }
});

assert.deepEqual(plan.componentLibraries, ['ant-design-vue', 'vant']);
assert.ok(plan.diagnostics.some((diagnostic) => diagnostic.code === 'componentLibrary.singularIgnored'));
assert.equal(plan.styleStrategy.themeFirst, true);
assert.equal(plan.styleStrategy.decisions[0].strategy, 'theme-token');
```

- [x] **Step 3: Run tests to verify failure**

Run: `node --test tests/composition-planner.test.js tests/component-binding.test.js`

Expected: FAIL if slot planning still assumes flattened candidates or decomposes
replacement assets, or if composition planning regresses to singular
`componentLibrary`/override-first behavior.

- [x] **Step 4: Add explicit source metadata**

In `composition-planner.js`, set:

```js
source: 'layoutTree'
```

Reject any option that tries to build component plans from debug flat preview
artifacts.

- [x] **Step 5: Preserve replacement assets as semantic leaves**

In `semantic.js`, when `node.asset?.replacement === true`, produce a semantic
node with:

```js
{
  role: 'image',
  decision: 'design-asset',
  children: []
}
```

Do not walk into its vector children for component-library binding.

- [x] **Step 6: Keep plural component libraries and theme-first styling**

Normalize composition options with these rules:

- `componentLibraries` is the only accepted library list for new plans.
- `componentLibrary` is ignored with diagnostic code
  `componentLibrary.singularIgnored`.
- component candidates can come from Ant Design Vue, Vant, or any future adapter
  in the same plan.
- theme-capable differences produce theme-token or css-var decisions before
  shared style overrides.
- component-level overrides are allowed only when adapter metadata explicitly
  allows them for that component and property.

- [x] **Step 7: Improve slot hints from structured group names**

In `slots.js`, use child names and vertical order to assign:

- `header` for names matching `/header|title|顶部|头部/i`;
- `footer` for names matching `/footer|底部/i`;
- `default` for remaining content children;
- `icon` for a replacement asset or icon-like child inside button/list items.

- [x] **Step 8: Run focused tests**

Run: `node --test tests/composition-planner.test.js tests/component-binding.test.js tests/adapter-sdk-v3.test.js tests/vue-codegen.test.js`

Expected: PASS.

Observed:

- `node --test tests/composition-planner.test.js tests/component-binding.test.js tests/adapter-sdk-v3.test.js tests/vue-codegen.test.js`: PASS with 72/72 tests.

- [x] **Step 9: Commit**

```bash
git add src/codegen/binding/composition-planner.js src/codegen/binding/slots.js src/codegen/binding/semantic.js src/codegen/vue.js tests/composition-planner.test.js tests/component-binding.test.js tests/vue-codegen.test.js
git commit -m "feat: plan components from structured layout tree"
```

---

### Task 6 [P0]: Real Sketch Smoke And Agent Artifacts

**Files:**
- Create: `scripts/smoke-real-sketch.mjs`
- Modify: `tests/cli.test.js`
- Modify: `tests/mcp.test.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/cli.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: optional local `docs/公司app.sketch`.
- Produces: smoke artifacts under `/tmp/pixelrosetta-real-sketch-smoke-*`.
- Produces: CLI/MCP output that names `preview.html`, `debug-flat-preview.html`, `dom-fidelity-report.json`, and `resource-bindings-report.json` clearly.

- [x] **Step 1: Write smoke script**

Create `scripts/smoke-real-sketch.mjs`:

```js
import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp } from 'node:fs/promises';
import { exportPageSpec } from '../src/core/pipeline.js';
import { writeHtmlPreview } from '../src/render/html-preview.js';

const sketchPath = new URL('../docs/公司app.sketch', import.meta.url);

try {
  await access(sketchPath, constants.R_OK);
} catch {
  console.log('SKIP docs/公司app.sketch is not present');
  process.exit(0);
}

const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-real-sketch-smoke-'));
const spec = await exportPageSpec(sketchPath, { adapter: 'html' });
const preview = await writeHtmlPreview(spec, outDir, { includeDebugFlatPreview: true });
const html = await readFile(preview.previewPath, 'utf8');

if (!html.includes('<main class="pr-canvas"')) {
  throw new Error('preview.html did not contain a PixelRosetta canvas');
}

if ((spec.assets ?? []).length === 0) {
  throw new Error('real Sketch smoke expected at least one asset');
}

console.log(JSON.stringify({ outDir, preview }, null, 2));
```

- [x] **Step 2: Add CLI and MCP artifact naming tests**

Update tests to assert generated responses distinguish:

- `preview.html`: structured main preview;
- `debug-flat-preview.html`: debug-only flat preview when requested;
- `dom-fidelity-report.json`: DOM tag/style coverage and unsupported facts;
- `resource-bindings-report.json`: resource decisions.

- [x] **Step 3: Update tool output**

In `src/mcp/tools.js` and `src/cli.js`, update generated artifact summaries so
agents do not interpret the flat debug preview as the production preview.

- [x] **Step 4: Update README**

Add a manual verification section:

```bash
node scripts/smoke-real-sketch.mjs
```

Document that `docs/公司app.sketch` is an optional local fixture and remains
untracked unless explicitly committed by a human.

- [x] **Step 5: Run focused tests and smoke**

Run:

```bash
node --test tests/cli.test.js tests/mcp.test.js
node scripts/smoke-real-sketch.mjs
```

Expected: tests PASS. Smoke either PASS with artifact JSON or SKIP when the
local Sketch file is absent.

Observed:

- `node --test tests/cli.test.js tests/mcp.test.js tests/mcp-server.test.js`: PASS.
- `node scripts/smoke-real-sketch.mjs`: PASS locally with
  `selectedArtboardName: "首页备份"`, `assetCount: 53`,
  `resourceBindingCount: 74`, `fidelitySummary.unsupportedDiagnostics: 0`,
  `fidelitySummary.approximateDiagnostics: 0`, and
  `resourceBindingsSummary.unavailable: 0`.
- Earlier local real-file preview smoke on `docs/公司app.sketch` for artboard
  `首页备份` after resource-binding noise filtering:
  `resource-bindings-report.json` reports `total: 74`, `useAsset: 51`,
  `generatedAssets: 50`, `unavailable: 23`, and
  `componentLibraryMatches: 0`. The generated preview contains 24 replacement
  image leaves from `assets/generated/`, 0 bare generic/default-name generated
  replacements, and 0 generated replacements larger than 96 px. Remaining
  `unavailable` bindings are explicit fidelity limitations for same-name,
  close-size vector-only resources with no designer-provided bitmap bytes.
- Latest composition-plan smoke for the same file emits
  `agentGuidance.processingModel: rules-first-agent-review` and bounded
  `agentReviewItems` so agents can review ambiguous container roles and slots
  without using the debug-flat preview or mutating target projects. Observed
  `nodeCount: 211`, `agentReviewCount: 50`, and
  `iconTextCandidateCount: 24` for shortcut/menu/tabbar-like structures.
- Follow-up hardening adds `agentGuidance.decisionBoundary`,
  `agentReviewItems[].immutableFacts`, and
  `agentReviewItems[].reviewableDecisions`, making the rule-owned facts
  (geometry, styles, text, asset bindings, source ids, visibility, paint order)
  distinct from the agent-owned semantic review choices.
- Real Sketch smoke now writes `composition-plan-report.json` for the selected
  `首页备份` artboard and fails if the rules-first decision boundary,
  `immutableFacts`, or `reviewableDecisions` are missing from the generated
  agent review artifacts.
- The composition plan now also emits `agentDecisionContract` with schema
  `pixelrosetta.composition-agent-decision.v1`; real Sketch smoke fails if the
  contract is missing, if the output kind is not `structured-decision-patch`, if
  rendering authority is not `rule-compiler-only`, or if direct Vue code writes
  are not prohibited.
- Real Sketch smoke now validates a bounded sample agent decision patch against
  the selected artboard composition plan and fails if the patch validator emits
  any block diagnostic.
- Agent patch validation now checks that `evidenceRefs` point to existing review
  item evidence paths, not only strings that mention `immutableFacts` or
  `reviewableDecisions`.
- Resource matching now treats Sketch auto-numbered primitive layer names such
  as `路径 5` as generic names, so individual vector paths no longer create
  misleading `render-vector` resource bindings.
- SVG vector preview now emits `stroke-dasharray` from Sketch border
  `dashPattern`, keeping dashed vector paths deterministic instead of relying
  on a generic solid stroke.
- Vector raster fallback now emits the same `stroke-dasharray` in its
  intermediate SVG before optional PNG generation, so design-provided dashed
  paths keep their dash pattern when the renderer chooses generated assets.
- Vector raster fallback now translates importer-normalized linear gradient
  fills into SVG gradient defs before optional PNG generation, so gradient
  vector resources do not degrade to transparent fills.
- Vector raster fallback now translates importer-normalized radial gradient
  fills into SVG radial gradient defs before optional PNG generation, preserving
  radial glows and alpha-stop fades in generated vector assets.
- Vector raster fallback now emits alpha gradient stops as `stop-color` plus
  `stop-opacity` instead of relying on eight-digit hex support inside SVG
  rasterizers.
- Vector raster fallback now preserves multiple Sketch fills in paint order in
  its internal SVG input, then returns `image/png` bytes from the rasterizer so
  the preview/codegen resource path remains image-slice output.
- Vector raster fallback now translates Sketch Gaussian blur into internal SVG
  filter defs before rasterization, preserving blurred vector slices while the
  public preview remains PNG/image output instead of generated SVG.
- Vector raster fallback now translates Sketch outer shadows into internal SVG
  drop-shadow filter defs before rasterization, preserving shadowed vector
  slices while the public preview remains PNG/image output instead of generated
  SVG.
- Vector raster fallback now preserves parent group opacity with internal SVG
  group wrappers before rasterization, preventing generated PNG/image slices
  from losing inherited opacity.
- Vector raster fallback now translates Sketch inner shadows into internal SVG
  inset-shadow primitives before rasterization, preserving inner-shadow vector
  slices while the public preview remains PNG/image output instead of generated
  SVG.
- The same smoke now also fails if composition planning produces empty
  design-asset, slot, text-fact, child-order, asset-binding, or slot-candidate
  coverage, and reports these counts as `compositionPlanFactSummary`.
- Real Sketch smoke now runs Vue component-profile generation from the same
  Page Spec, requires `App.vue`, `generation-report.json`, and
  `component-bindings-report.json`, and fails if Vue diagnostics appear or
  replacement design assets are not preserved as image leaves.
- Earlier real-file preview smoke after the image-fill CSS change remained
  diagnostic-clean for `docs/公司app.sketch` / `首页备份`; the file has no
  `background:url(...)` image-fill nodes, so resource counts stayed at
  `total: 74`, `useAsset: 51`, `unavailable: 23`.

- [x] **Step 6: Aggregate commit**

The original per-task commit command is superseded by the aggregate v14.1 P0
checkpoint commit for this continuation. The local fixture `docs/公司app.sketch`
must remain untracked.

---

### Task 7 [P2]: Open-Source Dependency Decision Record And Provider Boundaries

**Files:**
- Modify: `docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md`
- Create: `src/visual/fidelity-providers.js`
- Test: `tests/visual.test.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: v14.1 implementation evidence from Tasks 1 through 6.
- Produces: dependency decision records for later v14.1.x or v15 work.
- Produces: stable optional-provider capability names for later tasks.

- [x] **Step 1: Write the failing provider capability test**

Add to `tests/visual.test.js`:

```js
import { optionalFidelityCapabilities } from '../src/visual/fidelity-providers.js';

test('optional fidelity providers default to unavailable without crashing', () => {
  const capabilities = optionalFidelityCapabilities();

  assert.deepEqual(capabilities, {
    sketchSchema: { available: false, packageName: '@sketch-hq/sketch-file-format' },
    spatialIndex: { available: false, packageName: 'rbush' },
    bitmapProcessor: { available: false, packageName: 'sharp' },
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' },
    fontMetrics: { available: false, packageName: 'fontkit' },
    pixelDiff: { available: false, packageName: 'pixelmatch' },
    perceptualDiff: { available: false, packageName: 'ssim.js' },
    reviewDiff: { available: false, packageName: 'resemblejs' },
    vectorGeometry: { available: false, packageName: 'paper' },
    layoutEngine: { available: false, packageName: 'yoga-layout' },
    computerVision: { available: false, packageName: 'image-js' }
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/visual.test.js`

Expected: FAIL because `src/visual/fidelity-providers.js` does not exist.

- [x] **Step 3: Implement provider capability registry**

Create `src/visual/fidelity-providers.js`:

```js
export function optionalFidelityCapabilities() {
  return {
    sketchSchema: { available: false, packageName: '@sketch-hq/sketch-file-format' },
    spatialIndex: { available: false, packageName: 'rbush' },
    bitmapProcessor: { available: false, packageName: 'sharp' },
    vectorRasterizer: { available: false, packageName: '@resvg/resvg-js' },
    fontMetrics: { available: false, packageName: 'fontkit' },
    pixelDiff: { available: false, packageName: 'pixelmatch' },
    perceptualDiff: { available: false, packageName: 'ssim.js' },
    reviewDiff: { available: false, packageName: 'resemblejs' },
    vectorGeometry: { available: false, packageName: 'paper' },
    layoutEngine: { available: false, packageName: 'yoga-layout' },
    computerVision: { available: false, packageName: 'image-js' }
  };
}
```

- [x] **Step 4: Update the existing dependency decision record**

In `docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md`,
keep the dependency decision record in the existing `Open-Source Library Upgrade
Tracks` section and make sure it contains this table:

```md
| Library | Possible Role | Add In v14.1? | Reason |
| --- | --- | --- | --- |
| @sketch-hq/sketch-file-format | Schema reference | No | Existing importer already reads required JSON. Use as reference first. |
| @sketch-hq/sketch-file-format-ts | TypeScript schema reference | No | Useful for future type generation, but current runtime is plain Node ESM. |
| rbush | Spatial index for resource matching | No | Strict name and size matching should be measured before adding dependency. |
| sharp | Bitmap crop, resize, composite | No | Useful after resource binding proves real bitmap bytes are available. |
| @resvg/resvg-js | Vector slice raster fallback | Optional | Used behind a bounded generated-fallback boundary; output is marked generated, not designer-provided. |
| fontkit | Font metrics | No | Text needs a measured error report before adding font engine weight. |
| pixelmatch / ssim.js / Resemble.js | Visual similarity metrics | No | Add after structured preview is stable enough for screenshots. |
| Paper.js | Vector geometry analysis | No | Direct primitive and path import should land first. |
| Yoga | Layout inference sanity checks | No | Useful for responsive inference, not for Sketch drawing fidelity. |
| OpenCV.js / image-js | Computer vision fallback | No | Too heavy for default path; keep as last-resort metadata recovery. |
```

- [x] **Step 5: Add promotion criteria**

For each library, document the exact condition that would justify adding it. For
example:

```md
Add `sharp` only when at least one test fixture proves a resource bitmap must be
cropped or resized to match a page node and the operation cannot be represented
as CSS `object-fit` without visible loss.
```

- [x] **Step 6: Run focused tests and documentation sanity check**

Run:

```bash
node --test tests/visual.test.js
git diff --check HEAD
```

Expected: test PASS and no trailing whitespace or patch formatting warnings.

Observed:

- `node --test tests/visual.test.js`: PASS with 9/9 tests.
- `git diff --check HEAD`: PASS.

- [x] **Step 7: Commit**

```bash
git add docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md src/visual/fidelity-providers.js src/types.d.ts tests/visual.test.js
git commit -m "docs: define optional fidelity provider boundaries"
```

---

### Task 8 [P2]: Optional Spatial Resource Matching Boundary

**Files:**
- Create: `src/importers/resource-matching.js`
- Test: `tests/resource-matching.test.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: page layout nodes and resource candidate records.
- Produces: deterministic binding candidates with provider metadata.
- Leaves `rbush` uninstalled by default.

- [x] **Step 1: Write the failing resource matching test**

Create `tests/resource-matching.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchResourceCandidates } from '../src/importers/resource-matching.js';

test('matchResourceCandidates uses deterministic linear matching by default', () => {
  const pageNodes = [
    { sourceId: 'page-logo', name: 'LOGO', geometry: { x: 159, y: 118, width: 57, height: 62 } }
  ];
  const resources = [
    {
      resourceLayerId: 'resource-logo',
      resourceArtboardId: 'cut-board',
      name: 'LOGO',
      normalizedName: 'logo',
      geometry: { x: 27, y: 382, width: 85, height: 85 },
      asset: { id: 'asset-logo', type: 'image', path: 'assets/logo.png' }
    }
  ];

  const matches = matchResourceCandidates(pageNodes, resources);

  assert.equal(matches[0].pageLayerId, 'page-logo');
  assert.equal(matches[0].resourceLayerId, 'resource-logo');
  assert.equal(matches[0].provider, 'linear');
  assert.equal(matches[0].decision, 'use-asset');
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/resource-matching.test.js`

Expected: FAIL because the module does not exist.

- [x] **Step 3: Implement default linear matcher**

Create `src/importers/resource-matching.js`:

```js
function normalizeName(value) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/[-_]/g, '');
}

function sizeRatioClose(left, right) {
  const widthRatio = Math.abs(left.width - right.width) / Math.max(left.width, right.width, 1);
  const heightRatio = Math.abs(left.height - right.height) / Math.max(left.height, right.height, 1);
  return widthRatio <= 0.4 && heightRatio <= 0.4;
}

export function matchResourceCandidates(pageNodes, resourceCandidates, options = {}) {
  const provider = options.spatialIndexProvider?.available ? 'rbush' : 'linear';
  const matches = [];

  for (const node of pageNodes) {
    const normalized = normalizeName(node.name);
    const exact = resourceCandidates.find((candidate) => {
      return candidate.normalizedName === normalized && sizeRatioClose(node.geometry, candidate.geometry);
    });

    if (!exact) {
      continue;
    }

    matches.push({
      pageLayerId: node.sourceId,
      resourceLayerId: exact.resourceLayerId,
      resourceArtboardId: exact.resourceArtboardId,
      matchKind: 'size-name',
      confidence: 0.95,
      assetId: exact.asset?.id,
      decision: exact.asset ? 'use-asset' : 'unavailable',
      reason: exact.asset ? 'matched-resource-bitmap-by-name-and-size' : 'matched-resource-without-bitmap-bytes',
      provider
    });
  }

  return matches;
}
```

- [x] **Step 4: Add rbush promotion note**

In the dependency decision record, state:

```md
Promote `rbush` only when `resource-bindings-report.json` shows more than 200
resource candidates or when geometric nearest-neighbor matching is needed after
strict name/size matching fails on real files.
```

- [x] **Step 5: Run focused tests**

Run: `node --test tests/resource-matching.test.js tests/pipeline.test.js`

Expected: PASS.

Observed:

- `node --test tests/resource-matching.test.js tests/pipeline.test.js tests/sketch.test.js`: PASS with 51/51 tests.

- [x] **Step 6: Commit**

```bash
git add src/importers/resource-matching.js src/core/pipeline.js src/types.d.ts tests/resource-matching.test.js docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md
git commit -m "feat: add resource matching provider boundary"
```

---

### Task 9 [P2]: Optional Bitmap Processing Boundary

**Files:**
- Create: `src/visual/bitmap-processing.js`
- Test: `tests/bitmap-processing.test.js`
- Modify: `src/codegen/vue.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: design bitmap assets and target node geometry.
- Produces: bitmap processing decisions for asset policy reports and future renderer/codegen processing.
- Does not claim pixel processing unless a real bitmap source and an explicit crop, resize, or composite operation are present.
- Leaves `sharp` uninstalled by default.

- [x] **Step 1: Write the failing bitmap processing test**

Create `tests/bitmap-processing.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planBitmapProcessing } from '../src/visual/bitmap-processing.js';

test('planBitmapProcessing keeps original bitmap when sharp is unavailable', () => {
  const decision = planBitmapProcessing({
    asset: {
      id: 'asset-hero',
      path: 'assets/hero.png',
      sourceRect: { x: 10, y: 20, width: 400, height: 300 }
    },
    targetGeometry: { width: 200, height: 150 },
    provider: { available: false, packageName: 'sharp' }
  });

  assert.deepEqual(decision, {
    assetId: 'asset-hero',
    action: 'use-original',
    provider: 'css-object-fit',
    reason: 'sharp-unavailable',
    operations: [{ type: 'crop', x: 10, y: 20, width: 400, height: 300 }]
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/bitmap-processing.test.js`

Expected: FAIL because the module does not exist.

- [x] **Step 3: Implement default bitmap processing planner**

Create `src/visual/bitmap-processing.js`. The planner must:

- normalize `cropRect`, `sourceRect`, or `sliceRect` into crop operations;
- only add resize operations when the asset explicitly asks for physical resize;
- only add composite operations when the asset explicitly asks for physical composite;
- return `bitmap-source-missing` when no real bitmap source exists;
- return `css-object-fit-sufficient` when CSS image rendering is enough;
- return `sharp-unavailable` only when physical operations are required but `sharp` is unavailable.
- reject non-`sharp` providers instead of reporting them as `sharp` processing.

```js
export function planBitmapProcessing({ asset = {}, targetGeometry = {}, provider = {} } = {}) {
  const operations = collectBitmapOperations(asset, targetGeometry);

  if (!hasBitmapSource(asset)) {
    return {
      assetId: asset.id,
      action: 'use-original',
      provider: 'css-object-fit',
      reason: 'bitmap-source-missing',
      operations
    };
  }

  if (operations.length === 0) {
    return {
      assetId: asset.id,
      action: 'use-original',
      provider: 'css-object-fit',
      reason: 'css-object-fit-sufficient',
      operations
    };
  }

  if (!provider.available) {
    return {
      assetId: asset.id,
      action: 'use-original',
      provider: 'css-object-fit',
      reason: 'sharp-unavailable',
      operations
    };
  }

  return {
    assetId: asset.id,
    action: 'process-bitmap',
    provider: 'sharp',
    reason: 'sharp-available',
    operations
  };
}
```

- [x] **Step 4: Add sharp promotion note**

In the dependency decision record, state:

```md
Promote `sharp` only after a fixture proves a design bitmap must be physically
cropped, resized, or composited before preview and Vue output can match the
Sketch page. CSS `object-fit` remains the default when it is visually adequate.
The v14.1 boundary reports `css-object-fit-sufficient` when no physical bitmap
operation is required, even if a future `sharp` provider is available.
```

- [x] **Step 5: Run focused tests**

Run: `node --test tests/bitmap-processing.test.js tests/preview.test.js tests/vue-codegen.test.js`

Expected: PASS.

Observed:

- `node --test tests/bitmap-processing.test.js tests/preview.test.js tests/vue-codegen.test.js`: PASS with 73/73 tests.

- [x] **Step 6: Commit**

```bash
git add src/visual/bitmap-processing.js src/codegen/vue.js src/core/pipeline.js src/types.d.ts tests/bitmap-processing.test.js tests/vue-codegen.test.js docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md
git commit -m "feat: add bitmap processing provider boundary"
```

---

### Task 10 [P2]: Optional Vector Raster Fallback Boundary

**Files:**
- Create: `src/visual/vector-rasterization.js`
- Test: `tests/vector-rasterization.test.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: vector-only resource slice candidates.
- Produces: explicit unavailable diagnostics when `@resvg/resvg-js` is absent.
- Produces: generated raster fallback decisions marked `generated: true` when `@resvg/resvg-js` is available.
- Does not report non-`@resvg/resvg-js` providers as resvg output.
- Keeps `@resvg/resvg-js` optional; if unavailable, vector-only resources remain
  diagnostic-backed instead of silently using generated assets.

- [x] **Step 1: Write the failing vector rasterization test**

Create `tests/vector-rasterization.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planVectorRasterization } from '../src/visual/vector-rasterization.js';

test('planVectorRasterization reports vector-only slices as unavailable by default', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: false, packageName: '@resvg/resvg-js' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'unavailable',
    provider: 'none',
    reason: 'resvg-unavailable-vector-only-slice'
  });
});

test('planVectorRasterization marks generated fallback when resvg is available', () => {
  const decision = planVectorRasterization({
    resourceLayerId: 'resource-logo-slice',
    provider: { available: true, packageName: '@resvg/resvg-js' }
  });

  assert.deepEqual(decision, {
    resourceLayerId: 'resource-logo-slice',
    decision: 'generate-raster-fallback',
    provider: '@resvg/resvg-js',
    reason: 'resvg-available-vector-only-slice',
    generated: true
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/vector-rasterization.test.js`

Expected: FAIL because the module does not exist.

- [x] **Step 3: Implement vector rasterization planner**

Create `src/visual/vector-rasterization.js`:

```js
const RESVG_PACKAGE = '@resvg/resvg-js';

function hasResvgProvider(provider) {
  return provider?.available === true && provider.packageName === RESVG_PACKAGE;
}

export function planVectorRasterization({ resourceLayerId, provider = {} } = {}) {
  if (!hasResvgProvider(provider)) {
    return {
      resourceLayerId,
      decision: 'unavailable',
      provider: 'none',
      reason: 'resvg-unavailable-vector-only-slice'
    };
  }

  return {
    resourceLayerId,
    decision: 'generate-raster-fallback',
    provider: RESVG_PACKAGE,
    reason: 'resvg-available-vector-only-slice',
    generated: true
  };
}
```

- [x] **Step 4: Add resvg promotion note**

In the dependency decision record, state:

```md
Promote `@resvg/resvg-js` only when vector-only cut slices block high-value
icons or logos. Generated PNGs must be marked `generated: true` and must not be
reported as designer-provided cut assets.
```

- [x] **Step 5: Run focused tests**

Run: `node --test tests/vector-rasterization.test.js tests/pipeline.test.js`

Expected: PASS.

Observed:

- `node --test tests/vector-rasterization.test.js tests/pipeline.test.js`: PASS with 9/9 tests.

- [x] **Step 6: Harden real-file generated raster fallback**

Real-file verification against `docs/公司app.sketch` exposed two additional
boundaries:

- `@resvg/resvg-js` can abort the Node process on unsafe symbol-instance SVG
  input with out-of-root child coordinates, so the default rasterizer must skip
  symbol instances, text-bearing nodes, non-renderable vectors, and unsafe
  descendant geometry before invoking `Resvg`.
- Generated asset caching must remain scoped by the current page node
  eligibility. A small generated resource image must not be reused for a large
  page container, card background, or page group just because the resource layer
  id already has cached bytes.

Observed:

- `node --test tests/sketch.test.js --test-name-pattern "large page containers"`:
  PASS.
- `node --test tests/sketch.test.js --test-name-pattern "cached generated"`:
  PASS.
- `node --test tests/vector-rasterization.test.js tests/sketch.test.js tests/cli.test.js tests/mcp.test.js`:
  PASS with 98/98 tests.
- Real-file preview:
  `node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --debug-flat-preview --out /tmp/pixelrosetta-v14-1-raster-home-fixed2`.
  Result: success with no diagnostics; `largeGeneratedCount: 0`;
  `resource-bindings-report.json` summary `total: 295`, `useAsset: 203`,
  `generatedAssets: 202`, `unavailable: 92`.

- [x] **Step 7: Preserve generic resource matching boundary while slicing page primitives**

Real-file verification initially showed generic names such as `矩形`, `路径`,
`形状`, and `编组` could be over-associated through resource matching. The
correct boundary is not "never image-slice generic primitives"; it is "never use
generic names to steal a resource artboard image." When a generic page-local
vector/shape group is small, text-free, and safe for deterministic
rasterization, it should be sliced from the page node itself into a generated PNG
image leaf. Large backgrounds, card containers, and unsafe coordinates remain
structured DOM.

The vector raster fallback eligibility rejects generic-name cross-artboard
resource matches while allowing safe page-local vector/shape groups to
self-rasterize. Generated PNG fallback remains available for named non-primitive
icon/logo resources and for safe page-local primitives when an output directory
and rasterizer are available.

Observed:

- `node --test tests/sketch.test.js --test-name-pattern "generic page vector primitives"`:
  PASS.
- `node --test tests/sketch.test.js tests/preview.test.js
  tests/vector-rasterization.test.js tests/pipeline.test.js
  tests/codegen-shared.test.js tests/codegen.test.js tests/react-codegen.test.js
  tests/vue-codegen.test.js tests/dom-fidelity.test.js`:
  PASS with 156/156 tests.
- Real-file preview:
  `node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /tmp/pixelrosetta-image-slice-check-v2`.
  Result: success with no diagnostics; no `<svg>` occurrences in
  `preview.html`; 63 generated PNG files under `assets/generated`; 50 rendered
  `<img>` nodes; 10 remaining `pr-shape` nodes are large background/container
  shapes; `resourceBindingsSummary.renderVector: 0` and
  `resourceBindingsSummary.unavailable: 0`; `npm test` PASS with 522/522
  tests.

- [x] **Step 8: Commit**

```bash
git add package.json pnpm-lock.yaml README.md src/visual/vector-rasterization.js src/core/pipeline.js src/types.d.ts tests/vector-rasterization.test.js tests/sketch.test.js tests/helpers/sketch-archive.js docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md docs/superpowers/plans/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity.md
git commit -m "feat: add vector rasterization provider boundary"
```

---

### Task 11 [P2]: Optional Font Metrics Boundary

**Files:**
- Create: `src/visual/font-metrics.js`
- Test: `tests/font-metrics.test.js`
- Modify: `src/render/html-preview.js`
- Modify: `src/codegen/vue.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: Sketch text attributes and optional font metric provider.
- Produces: text metric decisions for preview and codegen reports.
- Does not report non-`fontkit` providers as fontkit metrics.
- Does not report fontkit metrics when required Sketch text attributes are missing.
- Leaves `fontkit` uninstalled by default.

- [x] **Step 1: Write the failing font metrics test**

Create `tests/font-metrics.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveTextMetrics } from '../src/visual/font-metrics.js';

test('resolveTextMetrics uses Sketch attributes when fontkit is unavailable', () => {
  const result = resolveTextMetrics({
    text: { fontFamily: 'PingFang SC', fontSize: 16, lineHeight: 22 },
    provider: { available: false, packageName: 'fontkit' }
  });

  assert.deepEqual(result, {
    provider: 'sketch-css',
    fontFamily: 'PingFang SC',
    fontSize: 16,
    lineHeight: 22,
    reason: 'fontkit-unavailable'
  });
});

test('resolveTextMetrics reports missing Sketch text attributes explicitly', () => {
  const result = resolveTextMetrics({
    text: { content: 'Label' },
    provider: { available: true, packageName: 'fontkit' }
  });

  assert.deepEqual(result, {
    provider: 'sketch-css',
    fontFamily: null,
    fontSize: null,
    lineHeight: null,
    reason: 'sketch-text-attributes-missing'
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/font-metrics.test.js`

Expected: FAIL because the module does not exist.

- [x] **Step 3: Implement default text metric resolver**

Create `src/visual/font-metrics.js`:

```js
const FONTKIT_PACKAGE = 'fontkit';

function hasRequiredSketchTextAttributes(text) {
  return Boolean(text?.fontFamily) && Number.isFinite(text.fontSize) && Number.isFinite(text.lineHeight);
}

function hasFontkitProvider(provider) {
  return provider?.available === true && provider.packageName === FONTKIT_PACKAGE;
}

export function resolveTextMetrics({ text = {}, provider = {} } = {}) {
  if (!hasRequiredSketchTextAttributes(text)) {
    return {
      provider: 'sketch-css',
      fontFamily: text.fontFamily ?? null,
      fontSize: Number.isFinite(text.fontSize) ? text.fontSize : null,
      lineHeight: Number.isFinite(text.lineHeight) ? text.lineHeight : null,
      reason: 'sketch-text-attributes-missing'
    };
  }

  const metricProvider = hasFontkitProvider(provider) ? 'fontkit' : 'sketch-css';
  return {
    provider: metricProvider,
    fontFamily: text.fontFamily,
    fontSize: text.fontSize,
    lineHeight: text.lineHeight,
    reason: metricProvider === 'fontkit' ? 'fontkit-available' : 'fontkit-unavailable'
  };
}
```

- [x] **Step 4: Add fontkit promotion note**

In the dependency decision record, state:

```md
Promote `fontkit` only when structured preview screenshots show repeated text
baseline, line-height, or glyph-bound errors that cannot be fixed from Sketch
text attributes alone. The boundary reports `sketch-text-attributes-missing`
instead of `fontkit-available` when the Sketch text fact is incomplete.
```

- [x] **Step 5: Run focused tests**

Run: `node --test tests/font-metrics.test.js tests/preview.test.js tests/vue-codegen.test.js`

Expected: PASS.

Observed:

- `node --test tests/font-metrics.test.js tests/preview.test.js tests/vue-codegen.test.js`: PASS with 73/73 tests.

- [x] **Step 6: Commit**

```bash
git add src/visual/font-metrics.js src/render/html-preview.js src/codegen/vue.js src/types.d.ts tests/font-metrics.test.js docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md
git commit -m "feat: add font metrics provider boundary"
```

---

### Task 12 [P2]: Optional Visual Similarity Metrics Boundary

**Files:**
- Create: `src/visual/similarity-providers.js`
- Test: `tests/visual-similarity.test.js`
- Modify: `src/codegen/quality/visual.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Consumes: rendered screenshots or image buffers from existing visual pipeline.
- Produces: visual metric availability and deterministic skip diagnostics.
- Does not report mismatched provider packages as available visual metrics.
- Threads similarity availability into visual quality results without running optional diff libraries.
- Leaves `pixelmatch`, `ssim.js`, and `Resemble.js` uninstalled by default.

- [x] **Step 1: Write the failing visual similarity test**

Create `tests/visual-similarity.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planVisualSimilarity } from '../src/visual/similarity-providers.js';

test('planVisualSimilarity skips optional metrics when providers are unavailable', () => {
  const plan = planVisualSimilarity({
    pixelDiff: { available: false, packageName: 'pixelmatch' },
    perceptualDiff: { available: false, packageName: 'ssim.js' },
    reviewDiff: { available: false, packageName: 'resemblejs' }
  });

  assert.deepEqual(plan, {
    metrics: [],
    diagnostics: [
      { key: 'pixelDiff', provider: 'pixelmatch', reason: 'provider-unavailable' },
      { key: 'perceptualDiff', provider: 'ssim.js', reason: 'provider-unavailable' },
      { key: 'reviewDiff', provider: 'resemblejs', reason: 'provider-unavailable' }
    ]
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `node --test tests/visual-similarity.test.js`

Expected: FAIL because the module does not exist.

- [x] **Step 3: Implement similarity provider planner**

Create `src/visual/similarity-providers.js`:

```js
const EXPECTED_VISUAL_SIMILARITY_PROVIDERS = {
  pixelDiff: 'pixelmatch',
  perceptualDiff: 'ssim.js',
  reviewDiff: 'resemblejs'
};

export function planVisualSimilarity(providers = {}) {
  const metrics = [];
  const diagnostics = [];

  for (const [key, expectedProvider] of Object.entries(EXPECTED_VISUAL_SIMILARITY_PROVIDERS)) {
    const provider = providers[key] ?? {};
    if (provider.available === true && provider.packageName === expectedProvider) {
      metrics.push({ key, provider: expectedProvider });
    } else if (provider.available === true) {
      diagnostics.push({ key, provider: provider.packageName, expectedProvider, reason: 'provider-mismatch' });
    } else {
      diagnostics.push({ key, provider: provider.packageName ?? expectedProvider, reason: 'provider-unavailable' });
    }
  }

  return { metrics, diagnostics };
}
```

- [x] **Step 4: Add visual metrics promotion note**

In the dependency decision record, state:

```md
Promote `pixelmatch` first for deterministic screenshot diff after structured
preview screenshots are stable. Add `ssim.js` only if antialiasing makes pixel
diff too noisy. Add `Resemble.js` only if human review reports need annotated
bounding boxes and mismatch summaries.
The boundary must report `provider-mismatch` instead of enabling a metric when
the installed package does not match the expected provider for that metric.
```

- [x] **Step 5: Run focused tests**

Run: `node --test tests/visual-similarity.test.js tests/quality.test.js tests/visual.test.js`

Expected: PASS.

Observed:

- `node --test tests/visual-similarity.test.js tests/quality.test.js tests/visual.test.js`: PASS with 62/62 tests.

- [x] **Step 6: Commit**

```bash
git add src/visual/similarity-providers.js src/codegen/quality/visual.js src/types.d.ts tests/visual-similarity.test.js docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md
git commit -m "feat: add visual similarity provider boundary"
```

---

### Task 13 [P2]: Final Documentation Sanity Check

Run: `git diff --check HEAD`

Expected: no trailing whitespace or patch formatting warnings.

- [x] **Step 1: Verify all v14.1 documents mention open-source upgrade tracks**

Run:

```bash
rg -n "rbush|sharp|resvg|fontkit|pixelmatch|ssim|Resemble|Paper|Yoga|OpenCV|image-js" docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md docs/superpowers/plans/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity.md
```

Expected: every listed library appears in the v14.1 planning documents.

Observed: every listed library appears in the v14.1 spec and implementation plan.

- [x] **Step 2: Run documentation sanity check**

Run: `git diff --check HEAD`

Expected: no trailing whitespace or patch formatting warnings.

Observed: `git diff --check HEAD` passed.

- [x] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity-design.md docs/superpowers/plans/2026-07-08-pixelrosetta-v14-1-structure-asset-fidelity.md
git commit -m "docs: expand v14.1 open-source fidelity upgrade plan"
```

---

### Task 14 [P2]: Native Design Export Provider Boundary

**Purpose:** Close the fidelity gap that rule-based SVG reconstruction cannot
fully solve by allowing a host agent or plugin to provide native design-tool PNG
exports for selected layers.

- [x] **Step 1: Add failing tests for provider priority**

Coverage:

- resource/cut layer matches prefer `designExportProvider.exportLayer()` over
  vector rasterization;
- complex page visual groups prefer the provider over generated SVG/resvg
  fallback;
- page-level provider inputs carry `pageLayerId` without pretending to be
  resource layers;
- resource-match provider inputs carry both `pageLayerId` and
  `resourceLayerId`;
- descendant resource bindings covered by a parent replacement image are marked
  `covered-by-ancestor-asset`.

- [x] **Step 2: Implement provider seam**

Implementation:

- add `designExportProvider` and `maxDesignExportDimension` to
  `exportPageSpec()` options;
- write provider bytes under `assets/native/*.png`;
- mark Page Spec assets and resource bindings with `nativeExport` and
  `designExportProvider`;
- keep text-bearing groups structured DOM, because text should remain editable;
- keep SVG/resvg vector rasterization as fallback, not the first choice when a
  native provider exists.

- [x] **Step 3: Expose API contract and diagnostics**

Implementation:

- document `designExportProvider` in README;
- expose `DesignExportProvider`, `DesignExportLayerInput`, and
  `DesignExportResult` in `src/types.d.ts`;
- add `nativeExports` and `coveredByAncestorAsset` summary fields to
  `resource-bindings-report.json`.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/pipeline.test.js --test-name-pattern "design export provider"
node --test tests/sketch.test.js --test-name-pattern "design export provider"
node --test tests/preview.test.js --test-name-pattern "ResourceBindingsReport"
```

Observed: PASS with 103/103 targeted tests. Broader verification: `npm test`
PASS with 535/535 tests; `node scripts/smoke-real-sketch.mjs` PASS with
`resourceBindingsSummary.nativeExports: 0` on the default no-provider path.

---

### Task 15 [P2]: Agent-Usable Design Export Manifest

**Purpose:** Make the native export provider boundary usable from CLI and MCP
  tools, where callers cannot pass a JavaScript function.

- [x] **Step 1: Add failing CLI/MCP tests**

Coverage:

- `preview --design-export-manifest <file>` uses a manifest entry to produce
  `assets/native/<layer>.png`;
- `render_ui_preview` accepts `designExportManifest` and records
  `nativeExport: true`;
- MCP schemas expose `designExportManifest` for export, preview, generate, and
  convert tools.

- [x] **Step 2: Implement file-backed provider**

Implementation:

- add `src/core/design-export-manifest.js`;
- support manifest `assets` or `exports` arrays;
- resolve relative PNG paths from the manifest directory;
- match by `pageLayerId` + `resourceLayerId` first, then `layerId` or
  `sourceLayerIds`;
- export `loadDesignExportManifestProvider()` from the public core module.

- [x] **Step 3: Wire CLI/MCP entry points**

Implementation:

- CLI: `export`, `preview`, `generate`, and `convert` accept
  `--design-export-manifest`;
- MCP: `export_page_spec`, `render_ui_preview`, `generate_ui_code`,
  `convert_design_to_code`, and `convert_design_to_react` accept
  `designExportManifest`.

- [x] **Step 4: Document manifest protocol**

Implementation:

- README documents CLI usage and the
  `pixelrosetta.design-export-manifest.v1` JSON shape;
- `src/types.d.ts` exposes `DesignExportManifest`,
  `DesignExportManifestAsset`, `DESIGN_EXPORT_MANIFEST_SCHEMA_VERSION`, and
  `loadDesignExportManifestProvider()`.

- [x] **Step 5: Verify**

Run:

```bash
node --check src/cli.js
node --check src/mcp/tools.js
node --check src/core/design-export-manifest.js
node --test tests/cli.test.js tests/mcp.test.js --test-name-pattern "design export manifest|artboard selection fields"
```

Observed: PASS with 47/47 targeted tests. Broader verification: `npm test`
PASS with 537/537 tests; `node scripts/smoke-real-sketch.mjs` PASS for
`docs/公司app.sketch` / `首页备份`, writing
`/var/folders/yq/_p1rzhbd58d1tg_kjtynr0gh0000gn/T/pixelrosetta-real-sketch-smoke-sd3kEz`.
The default no-manifest smoke path kept `resourceBindingsSummary.nativeExports:
0`, `resourceBindingsSummary.unavailable: 0`, and
`vueGenerationSummary.appAssetImageCount: 47`.

---

### Task 16 [P2]: Design Export Manifest Quality Diagnostics

**Purpose:** Make external native PNG inputs auditable so wrong-layer or
wrong-size manifest entries do not silently degrade preview/codegen fidelity.

- [x] **Step 1: Add failing manifest mismatch test**

Coverage:

- CLI `preview --design-export-manifest` maps a 1x1 PNG to a large resource
  layer and expects a `designExport.dimensionMismatch` warning in Page Spec
  diagnostics.

- [x] **Step 2: Parse PNG dimensions from manifest assets**

Implementation:

- read PNG IHDR width/height from manifest asset bytes;
- return `intrinsicSize`, `scale`, `manifestPath`, and `assetPath` from the
  file-backed provider;
- keep non-manifest programmatic providers compatible.

- [x] **Step 3: Record diagnostics in core export path**

Implementation:

- compare `intrinsicSize / scale` with target layer geometry;
- emit `designExport.dimensionMismatch` as a warning with provider, layer ids,
  expected size, actual PNG size, displayed size, scale, and manifest asset
  path;
- preserve the native asset for visual review instead of discarding it.

- [x] **Step 4: Expose metadata**

Implementation:

- Page Spec public assets include `intrinsicSize` and `displayScale` when
  known;
- `DesignExportResult` and `DesignExportManifestAsset` types document
  `intrinsicSize`, `scale`, `manifestPath`, and `assetPath`;
- README documents manifest `scale` and mismatch diagnostics.

- [x] **Step 5: Verify**

Run:

```bash
node --check src/core/design-export-manifest.js
node --check src/core/pipeline.js
node --test tests/cli.test.js --test-name-pattern "design export manifest"
node --test tests/mcp.test.js --test-name-pattern "design export manifest"
```

Observed: PASS with 47/47 targeted tests.
Broader verification: `npm test` PASS with 537/537 tests; `node
scripts/smoke-real-sketch.mjs` PASS for `docs/公司app.sketch` / `首页备份`,
writing
`/var/folders/yq/_p1rzhbd58d1tg_kjtynr0gh0000gn/T/pixelrosetta-real-sketch-smoke-AyKqp6`.
The no-manifest smoke path kept `fidelitySummary.totalDiagnostics: 0`,
`resourceBindingsSummary.nativeExports: 0`,
`resourceBindingsSummary.unavailable: 0`, and
`vueGenerationSummary.appAssetImageCount: 47`.

---

### Task 17 [P2]: Optional Sketchtool Native Export Provider

**Purpose:** Close the fidelity gap observed against Lanhu/Sketch previews by
letting local agents use Sketch.app's native renderer for matched layer PNGs
instead of relying only on PixelRosetta's SVG/resvg fallback.

- [x] **Step 1: Add failing CLI/MCP tests**

Coverage:

- CLI `preview --design-export-provider sketchtool --sketchtool-path <path>`
  calls a `sketchtool export layers`-compatible executable;
- MCP `render_ui_preview` accepts `designExportProvider: "sketchtool"` and
  `sketchtoolPath`;
- generated resource bindings mark native PNGs with
  `designExportProvider: "sketchtool"`;
- MCP schemas expose `designExportProvider` and `sketchtoolPath` for export,
  preview, generate, and convert tools.

- [x] **Step 2: Implement sketchtool provider**

Implementation:

- add `src/core/sketchtool-export.js`;
- resolve explicit `sketchtoolPath`, `PIXELROSETTA_SKETCHTOOL_PATH`, or common
  Sketch.app locations;
- call `sketchtool export layers <design-file> --formats=png --item=<layer-id>`
  into an isolated export directory;
- use `--cropped=YES` so exported PNG dimensions align with Page Spec layer
  geometry rather than including out-of-bounds shadow padding;
- read the emitted PNG back through the existing `designExportProvider`
  contract with `intrinsicSize`, `scale`, and `assetPath`;
- keep manifest-based native exports unchanged.

- [x] **Step 3: Wire CLI/MCP entry points**

Implementation:

- add `src/core/design-export-provider.js` as the shared loader;
- CLI `export`, `preview`, `generate`, and `convert` accept
  `--design-export-provider sketchtool` and `--sketchtool-path`;
- MCP `export_page_spec`, `render_ui_preview`, `generate_ui_code`,
  `convert_design_to_code`, and `convert_design_to_react` accept
  `designExportProvider` and `sketchtoolPath`;
- README documents both manifest and local `sketchtool` usage.
- structured preview and Vue/codegen replacement images no longer reapply DOM
  or generated CSS background, border, or shadow over design-exported PNGs.

- [x] **Step 4: Verify**

Run:

```bash
node --check src/core/sketchtool-export.js
node --check src/core/design-export-provider.js
node --check src/cli.js
node --check src/mcp/tools.js
node --test tests/cli.test.js --test-name-pattern "sketchtool"
node --test tests/mcp.test.js --test-name-pattern "sketchtool|artboard selection fields"
node --test tests/preview.test.js --test-name-pattern "replacement asset|does not restyle replacement"
node --test tests/vue-codegen.test.js --test-name-pattern "replacement design image leaves|replacement assets|preserves replacement"
```

Observed: PASS with targeted CLI/MCP/preview tests after first observing
failures where the fake sketchtool executable was not called, MCP schemas did
not expose the new fields, replacement images were restyled, and sketchtool
exports used `--cropped=NO`. Local real-file smoke:

```bash
node src/cli.js preview docs/公司app.sketch --profile default \
  --artboard-name 首页备份 \
  --design-export-provider sketchtool \
  --sketchtool-path /Applications/Sketch.app/Contents/Resources/sketchtool/bin/sketchtool \
  --out /private/tmp/pixelrosetta-sketchtool-final-real-check-YJspH1
```

Observed: PASS with `diagnostics: []`, `fidelitySummary.totalDiagnostics: 0`,
`resourceBindingsReport.summary.nativeExports: 21`,
`resourceBindingsReport.summary.renderVector: 0`, and
`resourceBindingsReport.summary.unavailable: 0`. Broader verification:
`npm test` PASS with 540/540 tests; default no-sketchtool
`node scripts/smoke-real-sketch.mjs` PASS with
`resourceBindingsSummary.nativeExports: 0`,
`resourceBindingsSummary.renderVector: 0`,
`resourceBindingsSummary.unavailable: 0`,
`vueGenerationSummary.appAssetImageCount: 47`, and
`fidelitySummary.totalDiagnostics: 0`; `git diff --check` PASS.

---

### Task 18 [P2]: Prefer Native Export For Direct Page Vectors

**Purpose:** Reduce Lanhu/Sketch preview deltas for icon glyphs and stroked
vector primitives by using the native design renderer for direct page vector
nodes when a provider such as `sketchtool` is available, instead of sending
those nodes through the SVG/resvg fallback.

- [x] **Step 1: Add failing preview regression test**

Coverage:

- standalone page vector paths with both `designExportProvider` and
  `vectorRasterizer` available must call the native design export provider;
- the same vector path must not call the vector rasterizer;
- generated preview HTML must render the vector path as a native replacement
  PNG under `assets/native`.

- [x] **Step 2: Extend native-export eligibility**

Implementation:

- `shouldExportPageNodeWithDesignProvider()` now allows direct vector
  primitives as well as structured composites;
- existing safeguards remain in place: no text descendants, no mask root,
  bounded geometry, no existing replacement asset, and at least one
  design-export feature such as a vector path, blur, blend mode, inner shadow,
  outer shadow, or descendant feature;
- simple DOM-renderable shapes without those features continue to use the
  structured DOM/CSS path.

- [x] **Step 3: Verify**

Run:

```bash
node --check src/core/pipeline.js
node --test tests/preview.test.js --test-name-pattern "prefers native design export for standalone page vector paths"
node --test tests/preview.test.js tests/pipeline.test.js tests/sketch.test.js --test-name-pattern "native design export|standalone page vector|design export provider|vector paths|generated image assets"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --design-export-provider sketchtool --sketchtool-path /Applications/Sketch.app/Contents/Resources/sketchtool/bin/sketchtool --out /private/tmp/pixelrosetta-native-vector-priority-check
npm test
```

Observed: the focused test first failed with empty native-export calls for
`open-line-path`, then passed. Targeted tests PASS with 105/105 tests. Real
Sketch smoke emitted empty diagnostics, `fidelitySummary.totalDiagnostics: 0`,
`resourceBindingsReport.summary.nativeExports: 21`,
`resourceBindingsReport.summary.renderVector: 0`,
`resourceBindingsReport.summary.unavailable: 0`, `assetCount: 64`,
`nativeAssetCount: 43`, 43 files under `assets/native`, 11 files under
`assets/generated`, 51 replacement images, and no `<svg>` occurrences in
`preview.html`. Full `npm test` PASS with 542/542 tests.

---

### Task 19 [P2]: Auto Native Export Provider For Agents

**Purpose:** Make high-fidelity native Sketch export easier for agents to use by
supporting `designExportProvider: "auto"` in CLI and MCP calls. Later Task 21
promotes the same safe auto behavior to the default for binary `.sketch` inputs
when a native provider is available.

- [x] **Step 1: Add failing CLI/MCP tests**

Coverage:

- CLI `preview --design-export-provider auto --sketchtool-path <path>` calls a
  `sketchtool export layers`-compatible executable;
- MCP `render_ui_preview` with `designExportProvider: "auto"` and
  `sketchtoolPath` creates native PNG assets;
- generated resource bindings still report the concrete provider as
  `sketchtool` so downstream agents can see what actually happened.

- [x] **Step 2: Implement shared auto selection**

Implementation:

- `loadDesignExportProvider()` recognizes `auto`;
- `designExportManifest` remains first priority when supplied;
- otherwise `auto` attempts the Sketch.app provider only when a safe path is
  available from `--sketchtool-path`, `PIXELROSETTA_SKETCHTOOL_PATH`, or a known
  Sketch.app installation path;
- explicit `designExportProvider: "sketchtool"` still fails loudly when
  `sketchtool` is missing;
- CLI usage, MCP schema descriptions, README, and public types document the
  `auto` path.

- [x] **Step 3: Verify**

Run:

```bash
node --check src/core/design-export-provider.js
node --check src/core/sketchtool-export.js
node --test tests/cli.test.js --test-name-pattern "auto-select sketchtool"
node --test tests/mcp.test.js --test-name-pattern "auto-select sketchtool"
node --test tests/cli.test.js tests/mcp.test.js --test-name-pattern "auto-select sketchtool|sketchtool|design export manifest"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --design-export-provider auto --out /private/tmp/pixelrosetta-auto-provider-real-check
npm test
```

Observed: focused CLI and MCP tests first failed because `auto` was unsupported,
then passed. Targeted tests PASS with 51/51 tests. Real Sketch auto-provider
smoke emitted empty diagnostics, `fidelitySummary.totalDiagnostics: 0`,
`resourceBindingsReport.summary.nativeExports: 21`,
`resourceBindingsReport.summary.renderVector: 0`,
`resourceBindingsReport.summary.unavailable: 0`, `assetCount: 64`,
`nativeAssetCount: 43`, 43 files under `assets/native`, 11 files under
`assets/generated`, 51 replacement images, and no `<svg>` occurrences in
`preview.html`. Full `npm test` PASS with 544/544 tests.

---

### Task 20 [P2]: Native Artboard Reference Artifact

**Purpose:** Close the visual verification loop for agents by emitting a native
design-tool PNG of the selected artboard beside `preview.html`. Agents can use
that `reference-artboard.png` as the expected image for existing screenshot and
diff tools instead of relying only on manual comparison.

- [x] **Step 1: Add failing CLI/MCP tests**

Coverage:

- CLI `preview --design-export-provider auto --sketchtool-path <path>` returns
  `referenceArtboardPath`;
- MCP `render_ui_preview` returns the same path in structured content;
- fake `sketchtool` logs an `export artboards` call with the selected Page Spec
  artboard id;
- the returned reference PNG exists on disk.

- [x] **Step 2: Implement reference artifact generation**

Implementation:

- `loadSketchtoolDesignExportProvider()` now exposes `exportArtboard()`;
- `writePreviewArtifacts()` accepts `designReferenceProvider` and writes
  `reference-artboard.png` when the provider supports whole-artboard export;
- CLI and MCP preview paths pass the selected design export provider into
  preview artifact generation;
- batch preview artifact names include per-artboard reference PNGs to avoid
  collisions;
- public types and README document `referenceArtboardPath`.

- [x] **Step 3: Verify**

Run:

```bash
node --check src/render/preview-artifacts.js
node --check src/core/sketchtool-export.js
node --check src/cli.js
node --check src/mcp/tools.js
node --test tests/cli.test.js --test-name-pattern "auto-select sketchtool"
node --test tests/mcp.test.js --test-name-pattern "auto-select sketchtool"
node --test tests/cli.test.js tests/mcp.test.js --test-name-pattern "auto-select sketchtool|sketchtool|design export manifest"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --design-export-provider auto --out /private/tmp/pixelrosetta-reference-artboard-real-check
npm test
```

Observed: focused CLI/MCP tests first failed because `referenceArtboardPath` was
missing, then passed. Targeted tests PASS with 51/51 tests. Real Sketch smoke
returned `referenceArtboardPath`, wrote a valid native PNG at
`reference-artboard.png` with size 375x1308, emitted empty diagnostics, kept
`resourceBindingsReport.summary.nativeExports: 21`,
`resourceBindingsReport.summary.renderVector: 0`,
`resourceBindingsReport.summary.unavailable: 0`, kept `nativeAssetCount: 43`,
and had no `<svg>` occurrences in `preview.html`. Full `npm test` PASS with
544/544 tests.

---

### Task 21 [P1]: Default Native Export For Sketch Agent Calls

**Purpose:** Prevent agents from accidentally producing old SVG/resvg fallback
previews for `.sketch` files by omitting `designExportProvider: "auto"`. Binary
Sketch inputs now attempt the same safe native export provider by default while
still falling back deterministically when Sketch/sketchtool is unavailable.

- [x] **Step 1: Add failing CLI/MCP tests**

Coverage:

- CLI `preview <file.sketch> --sketchtool-path <path>` calls the native
  `sketchtool export layers`-compatible executable even without
  `--design-export-provider auto`;
- MCP `render_ui_preview` behaves the same when the agent passes `sketchtoolPath`
  but omits `designExportProvider`;
- generated bindings record the concrete provider as `sketchtool`;
- `referenceArtboardPath` is returned when artboard export is available.

- [x] **Step 2: Implement default provider selection**

Implementation:

- `loadDesignExportProvider()` now treats omitted provider on `.sketch` files as
  safe `auto`;
- `designExportManifest` remains the first default provider when supplied;
- non-Sketch inputs do not implicitly invoke Sketch tooling;
- missing optional Sketch/sketchtool still degrades to the existing deterministic
  import/SVG fallback;
- README and MCP schema descriptions document the new default.

- [x] **Step 3: Verify**

Run:

```bash
node --check src/core/design-export-provider.js
node --check src/mcp/tools.js
node --test tests/cli.test.js tests/mcp.test.js --test-name-pattern "defaults \\.sketch files to native sketchtool export"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-default-native-real-check
npm test
```

Expected:

- focused tests first fail because fake sketchtool is not called, then pass;
- real Sketch smoke emits `referenceArtboardPath`, `nativeExports > 0`, and
  `renderVector: 0`;
- full test suite remains green.

Observed: focused CLI/MCP tests first failed because fake sketchtool was not
called when `designExportProvider` was omitted, then passed. Full CLI/MCP
coverage also confirmed optional auto fallback does not let a locally installed
Sketch.app break synthetic `.sketch` fixtures. Real Sketch smoke without
`--design-export-provider auto` returned `referenceArtboardPath`, wrote a valid
native PNG at `reference-artboard.png` with size 375x1308, emitted empty
diagnostics, reported `resourceBindingsReport.summary.nativeExports: 21`,
`resourceBindingsReport.summary.renderVector: 0`,
`resourceBindingsReport.summary.unavailable: 0`, kept `nativeAssetCount: 43`,
and had `svgCount: 0` in `preview.html`. Full `npm test` PASS with 546/546
tests.

---

### Task 22 [P1]: Native-First Page Vector And Icon Export

**Purpose:** Reduce remaining visual drift against Sketch/Lanhu-style previews
by preferring Sketch native PNG export over generated SVG/resvg raster fallback
for page-level vector primitives and small non-text composite icon groups. This
keeps structured DOM for text and large containers while preserving designer
assets for icons, badges, status bar symbols, simple shapes, and other small
vector details.

- [x] **Step 1: Add failing tests**

Coverage:

- standalone shape primitives with a native design export provider call
  `exportLayer()` and do not invoke the vector rasterizer;
- small non-text composite icon groups are exported as one native image leaf,
  preserving child details instead of re-drawing them as DOM/SVG;
- `sketchtool` provider retries nested symbol ids by falling back from
  `symbolInstanceId:layerId` to the concrete `layerId` when the first export
  produces no PNG.

- [x] **Step 2: Implement native-first rules**

Implementation:

- direct page vector primitives now use native provider export whenever the
  provider is available and the node is within design export bounds;
- small non-text composite nodes use native provider export when they are within
  vector-raster bounds;
- large composite containers still require native-only features such as masks,
  paths, blur, blend mode, or shadows before being replaced;
- `sketchtool` layer export now tries a concrete layer-id fallback for nested
  Sketch symbol ids.

- [x] **Step 3: Verify**

Run:

```bash
node --check src/core/pipeline.js
node --check src/core/sketchtool-export.js
node --test tests/preview.test.js --test-name-pattern "small non-text composite icons|simple standalone shape primitives|standalone page vector paths"
node --test tests/sketchtool-export.test.js
node --test tests/sketch.test.js --test-name-pattern "large composite|large page containers|generic page vector primitives|direct vector"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-native-zero-generated-check
npm test
git diff --check
```

Expected:

- focused tests first fail because simple shapes, small icon groups, and nested
  symbol ids do not use native export, then pass;
- real Sketch smoke emits no diagnostics, no SVG, and no generated asset leaves
  for the selected page;
- full test suite remains green.

Observed: the focused tests failed before implementation for the expected
reasons, then passed. Real Sketch smoke for `docs/公司app.sketch` and artboard
`首页备份` returned `referenceArtboardPath`, emitted empty diagnostics, wrote a
valid 375x1308 `reference-artboard.png`, reported `nativeAssetCount: 57`,
`generatedAssetCount: 0`, `svgCount: 0`, `nativeImgCount: 54`, and
`generatedImgCount: 0` in the generated preview. Full `npm test` PASS with
549/549 tests, and `git diff --check` PASS.

---

### Task 23 [P0]: Robust Large Visual Diff Analysis

**Purpose:** Keep the visual validation loop usable on real mobile artboards
where a bad export or global layout drift can change hundreds of thousands of
pixels. The diff analyzer must report those changes instead of crashing before
it can identify the next fidelity problem.

- [x] **Step 1: Add failing test**

Coverage:

- a 375x1308 contiguous changed-pixel cluster can be analyzed without exceeding
  the JavaScript call stack;
- the cluster keeps the expected full-artboard bounds and global
  classification.

- [x] **Step 2: Implement bounded cluster bounds calculation**

Implementation:

- replace `Math.min(...points)` / `Math.max(...points)` array spreading with a
  single-pass bounds accumulator;
- keep the existing cluster classification and report shape unchanged.

- [x] **Step 3: Verify**

Run:

```bash
node --test tests/visual.test.js --test-name-pattern "large contiguous changed-pixel"
node --test tests/visual.test.js
node src/cli.js analyze-diff /private/tmp/pixelrosetta-native-zero-generated-check/screenshot/preview.png /private/tmp/pixelrosetta-native-zero-generated-check/reference-artboard.png --out /private/tmp/pixelrosetta-native-zero-generated-check/diff --threshold 0.01
```

Observed: the new focused test first failed with `Maximum call stack size
exceeded`, then passed after implementation. The full visual test file passed.
The real `analyze-diff` command completed and produced a structured global diff
report instead of crashing.

---

### Task 24 [P0]: Reject Fully Transparent Native Export Replacements

**Purpose:** Prevent `sketchtool export layers` or any future native design
provider from replacing structured DOM with a PNG that has valid dimensions but
no visible pixels. This directly addresses the `公司app.sketch` case where the
top promotional banner layer exported as a fully transparent PNG and erased the
visible banner in preview.

- [x] **Step 1: Add failing test**

Coverage:

- a native design provider returning a fully transparent RGBA PNG does not mark
  the page node as a native replacement asset;
- child DOM stays available for rendering;
- a `designExport.emptyRaster` diagnostic is emitted for traceability.

- [x] **Step 2: Implement native raster visibility guard**

Implementation:

- add lightweight PNG alpha inspection for 8-bit grayscale-alpha and RGBA PNGs;
- reject confirmed fully transparent native exports before asset creation;
- keep non-PNG, malformed PNG, RGB PNG, and unsupported PNG variants as visible
  to avoid false rejection;
- emit `designExport.emptyRaster` warnings with provider, layer id, and source
  asset path when available.

- [x] **Step 3: Verify**

Run:

```bash
node --test tests/pipeline.test.js --test-name-pattern "fully transparent native"
node --test tests/pipeline.test.js tests/preview.test.js tests/sketchtool-export.test.js --test-name-pattern "native|sketchtool|vector|transparent"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-transparent-native-check
node src/cli.js screenshot /private/tmp/pixelrosetta-transparent-native-check/preview.html --out /private/tmp/pixelrosetta-transparent-native-check/screenshot --width 375 --height 1308
```

Observed: the focused transparent-native test first failed because
`complex-visual` was replaced by a transparent native asset, then passed. The
related native/vector/sketchtool tests passed with 55/55 tests. The real Sketch
preview emitted `designExport.emptyRaster` warnings for five transparent native
exports, including `BC03B16F-9030-49B9-B752-0C1622060070`; the generated
`preview.html` kept that banner as structured DOM and the browser screenshot
showed the blue banner again. The local `sketchtool export artboards`
`reference-artboard.png` for this file still omitted the banner, so it is useful
as a diagnostic artifact but not a trustworthy Lanhu-equivalent ground truth for
this specific design. `node --check` for the touched source files,
`git diff --check`, and full `npm test` PASS with 551/551 tests.

---

### Task 25 [P0]: Avoid Double Transform On Native Replacement Assets

**Purpose:** Native PNGs exported by Sketch/sketchtool are already rendered in
their final visual orientation. When PixelRosetta replaces a DOM subtree with
that native image, reapplying the original Sketch layer transform in CSS can
rotate or flip the already-baked pixels a second time. This caused the
`公司app.sketch` top background layer to be visually reversed in preview even
though the native PNG itself was correct.

- [x] **Step 1: Add failing preview test**

Coverage:

- a replacement image with `asset.nativeExport: true` and `rotation: 180` does
  not emit `transform:rotate(180deg)` in generated preview HTML;
- existing non-native replacement image and Sketch layer rotation behavior stays
  covered by the same focused test run.

- [x] **Step 2: Keep transforms off baked native PNGs**

Implementation:

- `replacementImageStyle()` still emits parent-relative geometry, opacity, and
  image fitting for native replacement assets;
- CSS transform styles are skipped only when `node.asset.nativeExport === true`;
- generated/vector replacement images keep the existing transform behavior
  because their pixels are not guaranteed to be pre-baked by a native design
  renderer.

- [x] **Step 3: Verify**

Run:

```bash
node --test tests/preview.test.js --test-name-pattern "double-rotate native|does not restyle replacement|renders Sketch layer rotation"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-native-transform-check
rg -n "766FE8F6|transform:rotate" /private/tmp/pixelrosetta-native-transform-check/preview.html
node src/cli.js screenshot /private/tmp/pixelrosetta-native-transform-check/preview.html --out /private/tmp/pixelrosetta-native-transform-check/screenshot --width 375 --height 1308
```

Observed: the focused test first failed because the native replacement image
still included `transform:rotate(180deg)`, then passed. The real Sketch preview
emitted five `designExport.emptyRaster` warnings for transparent native exports,
kept `766FE8F6-A17D-4DC9-AF4F-4F16E7027D97` as a native image without a CSS
rotation, and the generated screenshot showed the top background direction
restored. Remaining differences against Lanhu-style output are separate
resource/image fidelity and structure-recognition work, not this double
transform boundary.

---

### Task 26 [P1]: Portable Native Export Package For Non-Sketch Agents

**Purpose:** Let a Sketch-equipped machine prepare a portable package that an
agent can use on a machine without Sketch.app or `sketchtool`. The package must
contain the original `.sketch` file, native PNG exports, a PixelRosetta manifest
that maps layer ids to those PNGs, and an optional whole-artboard reference PNG.
This is the same boundary a future Sketch plugin can call without making
designers understand CLI internals.

- [x] **Step 1: Add failing manifest artifact tests**

Coverage:

- preview artifacts create `design-export-manifest.json` when Page Spec contains
  native exported assets;
- resource/cut bindings write `pageLayerId`, `resourceLayerId`, `layerId`,
  `sourceLayerIds`, `path`, `contentType`, and `scale` when known;
- standalone page native assets without resource bindings still appear in the
  manifest with `layerId` and `sourceLayerIds`;
- CLI and MCP preview results expose `designExportManifestPath`.

- [x] **Step 2: Implement portable manifest writer**

Implementation:

- add `createDesignExportManifest(spec)` beside the existing resource bindings
  report helpers;
- write `design-export-manifest.json` only when native assets exist;
- keep paths relative to the preview output directory, so the manifest and
  `assets/native` folder can move together;
- add per-artboard manifest names for batch preview output to avoid collisions.

- [x] **Step 3: Add a convenience CLI entry**

Implementation:

- add `pixelrosetta native-pack <design-file.sketch> --artboard-name <name>
  --out <dir>`;
- default `native-pack` to `--design-export-provider sketchtool`, making missing
  Sketch/sketchtool a clear error instead of a silent non-native fallback;
- document the Sketch-equipped-machine flow and the no-Sketch replay flow in
  README.

- [x] **Step 4: Verify**

Run:

```bash
node --check src/render/preview-artifacts.js
node --check src/cli.js
node --check src/mcp/tools.js
node --test tests/preview.test.js --test-name-pattern "createDesignExportManifest|exposes DOM fidelity"
node --test tests/cli.test.js --test-name-pattern "native-pack|preview can use sketchtool"
node --test tests/mcp.test.js --test-name-pattern "render_ui_preview can use sketchtool"
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-native-manifest-pack-check
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --design-export-manifest /private/tmp/pixelrosetta-native-manifest-pack-check/design-export-manifest.json --out /private/tmp/pixelrosetta-native-manifest-replay-check
node src/cli.js native-pack docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-native-pack-command-check
```

Observed: focused preview/CLI/MCP tests passed. Real Sketch preview wrote
`design-export-manifest.json`, `reference-artboard.png`, 52 native manifest
entries, and 52 native PNG files. Replaying on the same `.sketch` with only the
generated manifest succeeded with empty diagnostics, proving the package is
usable without invoking `sketchtool`. Real `native-pack` also produced
`designExportManifestPath` and `referenceArtboardPath`; its diagnostics retained
the known five `designExport.emptyRaster` warnings for transparent native layer
exports that are rejected before replacement.

---

### Task 27 [P1]: Local Sketch Plugin Wrapper For Native Pack Export

**Purpose:** Reduce setup friction on Sketch-equipped machines by giving
designers a Sketch menu command instead of requiring them to assemble CLI flags.
This task intentionally implements the local-test form first: the installer
copies a `.sketchplugin` bundle into Sketch's plugin directory and writes the
current Node executable plus this repository's `src/cli.js` path into plugin
resources. A later packaged release can replace that config with a bundled
PixelRosetta CLI binary.

- [x] **Step 1: Add Sketch plugin scaffold**

Coverage:

- plugin manifest declares `Plugins -> PixelRosetta -> Export Native Pack`;
- command script reads the current saved Sketch document path;
- command script derives the selected artboard name when available;
- command script runs `pixelrosetta native-pack` through the configured
  repo-local CLI path;
- command script reports success/failure through Sketch UI alerts.

- [x] **Step 2: Add local installer**

Implementation:

- add `scripts/install-sketch-plugin.mjs`;
- copy `sketch-plugin/PixelRosettaNativePack.sketchplugin` into Sketch's plugin
  directory by default;
- write `Contents/Resources/pixelrosetta-cli.json` with `nodePath`, `cliPath`,
  `repoRoot`, and optional `sketchtoolPath`;
- add `npm run install:sketch-plugin` as the simple local install entry.

- [x] **Step 3: Add `.sketchplugin` bundle packager**

Implementation:

- add `scripts/package-sketch-plugin.mjs`;
- default output is `dist/PixelRosettaNativePack.sketchplugin`;
- local package mode writes the same repo-local CLI config as the installer;
- `--portable` omits `pixelrosetta-cli.json`, making the plugin command fall
  back to `pixelrosetta` from `PATH`;
- add `npm run package:sketch-plugin` as the direct package entry;
- ignore generated `dist/` output.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/sketch-plugin.test.js
node --check scripts/install-sketch-plugin.mjs
node --check scripts/package-sketch-plugin.mjs
node --check sketch-plugin/PixelRosettaNativePack.sketchplugin/Contents/Sketch/export-native-pack.js
```

Observed: new Sketch plugin tests passed with 6/6 tests, validating the Sketch
manifest, native-pack delegation script, installer output, local package output,
portable package output, and package scripts. Installer, packager, and plugin
command script passed syntax checks. No live Sketch UI automation was run in
tests; runtime validation still requires opening Sketch and invoking the
installed menu command.

---

### Task 28 [P0]: Structured Absolute Codegen From LayoutTree

**Purpose:** Keep generated HTML/React/Vue absolute-profile code aligned with
`preview.html`: one `layoutTree` should drive both visual evidence and handoff
code, with `position:absolute` used as parent-relative design coordinates rather
than a flat page-root layout.

- [x] **Step 1: Add failing codegen structure tests**

Coverage:

- `generateHtmlUi()` must nest child DOM inside its parent node;
- `generateReactUi()` absolute profile must nest child JSX inside its parent
  node;
- `generateVueUi()` absolute profile must nest child template nodes inside
  their parent node;
- generated CSS for nested child nodes must use parent-relative coordinates.

- [x] **Step 2: Implement shared parent-relative codegen geometry**

Implementation:

- add a shared `renderableNodeEntries(node, parent)` traversal;
- keep replacement assets as leaves;
- skip hidden and mask marker nodes during codegen traversal;
- make shared CSS declaration helpers accept an optional parent and subtract
  parent geometry before emitting `left`/`top`.

- [x] **Step 3: Render HTML/React/Vue from the structured tree**

Implementation:

- HTML codegen now recursively renders visible `layoutTree` children;
- React absolute profile now recursively renders visible `layoutTree` children;
- React component profile uses root children as component entry points while
  preserving nested contents inside each component;
- Vue absolute profile now recursively renders visible `layoutTree` children;
- Vue component-binding mode keeps its existing declarative binding path.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/codegen.test.js tests/react-codegen.test.js tests/vue-codegen.test.js --test-name-pattern "nested DOM|parent-relative"
node --check src/codegen/shared.js
node --check src/codegen/html.js
node --check src/codegen/react.js
node --check src/codegen/vue.js
```

Observed: the new tests first failed with flat sibling output, then passed after
the codegen traversal became structured and parent-relative.

---

### Task 29 [P0]: Preview Stack-Hint Semantic Flex Rendering

**Purpose:** Move `preview.html` beyond nested absolute-only evidence when the
source Sketch data contains explicit stack/autolayout hints. The preview should
not guess flex/grid for ambiguous designs, but it should use the source-provided
layout contract when it exists.

- [x] **Step 1: Add failing preview test**

Coverage:

- a group with `layoutHints.autoLayout.mode: "stack"` and horizontal axis must
  include `data-layout-strategy="flex-row"`;
- the stack container must render `display:flex`, matching direction, gap, and
  padding;
- direct children of the stack container must render as flex items instead of
  child absolute layers.

- [x] **Step 2: Implement bounded stack preview rendering**

Implementation:

- added preview-only stack hint detection for horizontal and vertical Sketch
  stack layouts;
- kept the stack container itself positioned with parent-relative geometry so
  the page-level visual placement remains stable;
- rendered direct children of explicit stack containers with relative flex-item
  geometry;
- left ambiguous, overlapping, or freeform nodes on parent-relative absolute
  coordinates.

- [x] **Step 3: Verify**

Run:

```bash
node --test tests/preview.test.js --test-name-pattern "renderHtmlPreview uses explicit Sketch stack layout hints"
node --test tests/cli.test.js tests/mcp.test.js tests/mcp-server.test.js
node --check src/render/html-preview.js
```

Observed: the new test first failed because preview groups ignored
`layoutHints.autoLayout` and rendered all children as absolute nodes. It passed
after explicit stack containers began emitting `data-layout-strategy` and flex
item children. CLI and MCP preview tests remained green.

---

### Task 30 [P0]: Freeform Geometry Flex Inference For Preview

**Purpose:** Real-world Sketch files often preserve only freeform group layout
plus constraints, not explicit stack/autolayout metadata. `preview.html` should
still expose safe semantic row/column evidence when geometry proves a simple
non-overlapping stack, while leaving ambiguous or overlapping regions on
parent-relative absolute coordinates.

- [x] **Step 1: Add failing responsive layout tests**

Coverage:

- non-overlapping horizontal geometry without `autoLayout` must infer
  `flex-row`;
- safe geometry stacks must outrank generic fixed constraints;
- pinned single-child constraints remain `constrained-absolute`.

- [x] **Step 2: Add failing preview test**

Coverage:

- a freeform row with horizontally aligned direct children must emit
  `data-layout-strategy="flex-row"`;
- the layout source must be `geometry.horizontal-stack`;
- direct children must render as flex items.

- [x] **Step 3: Implement shared inference and preview reuse**

Implementation:

- added conservative horizontal geometry stack inference to the responsive
  layout analyzer;
- changed responsive candidate priority to explicit stack hints, then safe
  geometry, then constraints;
- made preview build one responsive layout map from `layoutTree` and reuse it
  for `flex-row`/`flex-column` containers at confidence `>= 0.7`;
- kept the root canvas out of flex conversion so page-level coordinates remain
  stable.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/responsive-layout.test.js tests/preview.test.js
node --test tests/responsive-layout.test.js tests/responsive-css.test.js tests/vue-codegen.test.js
node --check src/codegen/layout/responsive.js
node --check src/render/html-preview.js
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-v14-1-freeform-layout-company-2
npm test
node scripts/smoke-real-sketch.mjs
git diff --check
```

Observed: the new responsive tests first failed with `absolute` or
`constrained-absolute`, then passed after geometry row inference and priority
ordering were added. The preview test first failed because freeform rows stayed
absolute, then passed after preview reused responsive layout results. The real
`docs/公司app.sketch` preview stayed `previewMode: "structured"` with zero DOM
fidelity diagnostics and produced 17 layout strategy markers: 3
`geometry.horizontal-stack` flex rows and 14 `geometry.vertical-stack` flex
columns. The remaining CLI diagnostics were the known five
`designExport.emptyRaster` warnings from native sketchtool export. Full
repository verification passed with 567/567 tests, `git diff --check`, and the
real Sketch smoke script.

---

### Task 31 [P0]: Structured Preview Layout Report

**Purpose:** `preview.html` is no longer intended to be a silent flat evidence
file, but agents should not have to scrape HTML attributes to know which
containers were safely promoted to semantic layout. Add a first-class
`preview-layout-report.json` artifact that records each preview flex promotion,
its source evidence, confidence, child count, and summary counts. Regions not
listed in this report should be treated as parent-relative absolute positioning
that still needs future DOM-structure work.

- [x] **Step 1: Add failing preview artifact test**

Coverage:

- `writePreviewArtifacts()` must return `previewLayoutReportPath`;
- `preview-layout-report.json` must use schema
  `pixelrosetta.preview-layout-report.v1`;
- a safe freeform row must be reported as `flex-row` from
  `geometry.horizontal-stack`;
- summary counts must separate geometry-inferred and explicit autolayout
  sources.

- [x] **Step 2: Implement shared preview layout report**

Implementation:

- extracted preview flex promotion discovery into
  `src/render/preview-layout-report.js`;
- made `renderHtmlPreview()` consume the same preview layout map that the report
  writes;
- kept the confidence threshold at `>= 0.7` and continued excluding the root
  canvas from flex conversion;
- wrote `preview-layout-report.json` beside `preview.html`,
  `dom-fidelity-report.json`, and `resource-bindings-report.json`;
- exposed `PREVIEW_LAYOUT_REPORT_SCHEMA_VERSION` and
  `createPreviewLayoutReport()` through the public pipeline/types surface.

- [x] **Step 3: Wire CLI/MCP contract and docs**

Coverage:

- CLI preview output must return `previewLayoutReportPath`;
- MCP `render_ui_preview` output must return `previewLayoutReportPath`;
- JSON-RPC MCP server smoke must expose the same path;
- README must describe the new artifact and clarify that unreported regions
  still use parent-relative absolute layout for visual stability.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/preview.test.js tests/cli.test.js tests/mcp.test.js tests/mcp-server.test.js
node --check src/render/preview-layout-report.js src/render/html-preview.js src/render/preview-artifacts.js src/core/pipeline.js
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-preview-layout-report-company
npm test
node scripts/smoke-real-sketch.mjs
git diff --check
```

Expected:

- the real Sketch run writes `preview-layout-report.json`;
- the report count matches the structured preview `data-layout-strategy`
  markers;
- DOM fidelity remains clean for the real Sketch preview except the known native
  export diagnostics when sketchtool returns empty rasters.

Observed: the report artifact test first failed because replacement image
subtrees still contributed an internal `inner-row` layout even though
`preview.html` rendered the replacement as a single image leaf. After aligning
the report traversal with structured preview rendering rules, the targeted test
passed. The real `docs/公司app.sketch` run wrote
`preview-layout-report.json` with 17 total promoted containers: 3
`flex-row`, 14 `flex-column`, all geometry-inferred. This matched the 17
`data-layout-strategy` attributes in `preview.html`. CLI/MCP contract tests
returned `previewLayoutReportPath`, full `npm test` passed 569/569 tests,
`node scripts/smoke-real-sketch.mjs` passed, and `git diff --check` passed.

---

### Task 32 [P0]: Safe Geometry Grid Preview

**Purpose:** Continue reducing parent-relative `position:absolute` in
`preview.html` without inventing structure for ambiguous designs. When a
container's direct children form a complete, non-overlapping, regular multi-row
and multi-column geometry, promote that container to CSS grid and record the
decision in the same responsive/preview layout reports. Irregular or incomplete
grids must remain absolute.

- [x] **Step 1: Add failing responsive layout tests**

Coverage:

- a complete two-row/two-column geometry must infer `grid`;
- the inferred grid must include row/column counts, explicit grid tracks, and
  per-child grid placement;
- grid inference must happen only after overlap rejection and must not affect
  simple one-dimensional stacks.

- [x] **Step 2: Add failing preview tests**

Coverage:

- `renderHtmlPreview()` must render the container as `display:grid`;
- direct grid children must become relative grid items with explicit
  `grid-row`/`grid-column`;
- `preview-layout-report.json` must summarize grid promotions and exclude
  unrendered replacement-image internals.

- [x] **Step 3: Implement shared safe grid inference**

Implementation:

- extend responsive layout inference with a conservative `geometry.grid`
  candidate;
- encode spacer tracks so variable-but-bounded row/column gaps can be rendered
  without absolute child positioning;
- update preview rendering, preview layout report, public types, and responsive
  CSS generation to understand the `grid` strategy.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/responsive-layout.test.js tests/responsive-css.test.js tests/preview.test.js
node --check src/codegen/layout/responsive.js src/codegen/layout/responsive-css.js src/render/html-preview.js src/render/preview-layout-report.js src/types.d.ts
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-preview-grid-company
npm test
node scripts/smoke-real-sketch.mjs
git diff --check
```

Expected:

- synthetic grid tests pass without weakening overlap/absolute fallback tests;
- real Sketch `preview-layout-report.json` records any newly safe grid
  promotions and its counts match `preview.html`;
- full test suite and real Sketch smoke remain green.

Observed: the new responsive, responsive CSS, and preview tests first failed
because grid geometry remained `absolute`. After implementation, the targeted
test run passed. The real `docs/公司app.sketch` preview promoted the 2x5 icon
area (`编组 8`) to `data-layout-strategy="grid"` with exact spacer tracks, while
preserving the existing 3 flex rows and 14 flex columns. The preview layout
report summary became 18 total promoted containers: 1 grid, 3 flex rows, and 14
flex columns, matching the 18 layout strategy attributes in `preview.html`.
Full verification passed with `npm test` at 572/572 tests,
`node scripts/smoke-real-sketch.mjs`, syntax checks, and `git diff --check`.

---

### Task 33 [P0]: Decorative Background Layer Filtering

**Purpose:** Many Sketch groups are visually structured, but include a full-size
background rectangle/image as the first child. That child overlaps every content
layer and currently forces the parent back to `absolute`. Treat a full-cover,
non-text decorative child as a background layer for layout inference so the
remaining content can still become flex or grid, while rendering the background
as an absolute layer inside the structured parent.

- [x] **Step 1: Add failing responsive layout tests**

Coverage:

- a row with one full-cover background child plus three non-overlapping content
  children must infer `flex-row`;
- the result must record the ignored background child id so downstream preview
  and responsive CSS do not turn it into a flex/grid item;
- overlapping content children must still fall back to `absolute`.

- [x] **Step 2: Add failing preview tests**

Coverage:

- `renderHtmlPreview()` must render the parent as `flex-row`;
- the full-cover background child must remain absolute;
- content children must render as flex items;
- `preview-layout-report.json` must expose the ignored background count.

- [x] **Step 3: Implement shared background filtering**

Implementation:

- detect full-cover, non-text decorative children during responsive geometry
  inference;
- run stack/grid inference on the remaining layout children only;
- pass ignored child ids through preview layout maps, preview reports, and
  responsive CSS generation.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/responsive-layout.test.js tests/responsive-css.test.js tests/preview.test.js
node --check src/codegen/layout/responsive.js src/codegen/layout/responsive-css.js src/render/html-preview.js src/render/preview-layout-report.js
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-preview-background-filter-company
npm test
node scripts/smoke-real-sketch.mjs
git diff --check
```

Expected:

- the synthetic notice-row test promotes to flex while preserving the background
  as absolute;
- real Sketch gains additional safe flex/grid promotions in containers with
  decorative full-cover backgrounds;
- full suite and real Sketch smoke remain green.

Observed 2026-07-09:

- targeted layout/preview tests passed at 70/70;
- syntax checks passed for the changed JavaScript render/layout modules;
- real `首页备份` preview wrote
  `/private/tmp/pixelrosetta-preview-background-filter-company/preview-layout-report.json`
  with 21 promoted containers: 4 flex rows, 16 flex columns, 1 grid, and 3
  ignored decorative background children;
- the real Sketch preview also reported 5 `designExport.emptyRaster` warnings
  from `sketchtool`, so those layers still rely on fallback behavior rather than
  native exact cutouts;
- full suite passed at 575/575 tests;
- `node scripts/smoke-real-sketch.mjs` passed;
- `git diff --check` passed.

---

### Task 34 [P0]: Hidden Placeholder Layer Filtering

**Purpose:** Some Sketch components include invisible placeholder rectangles or
helper layers that are not rendered in preview, but they were still included in
responsive geometry inference. That made real icon/text structures, especially
bottom tab items, fall back to `absolute` even though the visible children form a
safe stack.

- [x] **Step 1: Add failing responsive layout tests**

Coverage:

- a hidden placeholder overlapping a visible icon/text pair must not block
  `flex-column` inference;
- the result must record the hidden placeholder id in `ignoredChildNodeIds`;
- the result must expose `geometry.hidden-layer` beside the stack reason.

- [x] **Step 2: Add failing preview and CSS tests**

Coverage:

- `renderHtmlPreview()` must render the tab item as `flex-column`;
- the hidden placeholder must not be emitted in the HTML;
- visible icon and label children must render as flex items;
- responsive CSS must not add flex item rules for the ignored hidden layer.

- [x] **Step 3: Implement shared hidden-layer filtering**

Implementation:

- ignore `visible:false` children inside shared responsive geometry inference;
- preserve those ids in `ignoredChildNodeIds` so preview and responsive CSS do
  not treat them as flex/grid items;
- keep the full child result tree available for traceability and diagnostics.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/responsive-layout.test.js tests/responsive-css.test.js tests/preview.test.js
node --check src/codegen/layout/responsive.js src/codegen/layout/responsive-css.js src/render/html-preview.js src/render/preview-layout-report.js
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-preview-hidden-filter-company
npm test
node scripts/smoke-real-sketch.mjs
git diff --check
```

Observed 2026-07-09:

- the new targeted tests first failed because hidden placeholders still forced
  `absolute`, then passed after shared filtering was added;
- targeted layout/preview tests passed at 73/73;
- real `首页备份` preview wrote
  `/private/tmp/pixelrosetta-preview-hidden-filter-company/preview-layout-report.json`
  with 27 promoted containers: 5 flex rows, 21 flex columns, 1 grid, and 9
  ignored children;
- the five bottom tab items (`编组 30`) now render as `flex-column`, with their
  icon and label children as flex items;
- the real Sketch preview still reported the same 5 `designExport.emptyRaster`
  warnings from `sketchtool`;
- full suite passed at 578/578 tests;
- `node scripts/smoke-real-sketch.mjs` passed;
- `git diff --check` passed.

---

### Task 35 [P0]: Empty No-Paint Helper Leaf Filtering

**Purpose:** Some Sketch files include visible, empty, no-paint helper leaves
inside real UI containers, such as home indicator guides or layout helper
groups. They do not render useful pixels, but their large geometry can make the
container look like an overlapping/freeform group. That caused real structures,
including the `首页备份` bottom navigation parent, to fall back to `absolute`
instead of a structured row.

- [x] **Step 1: Add failing responsive layout coverage**

Coverage:

- an empty no-paint helper leaf spanning most of a parent must be ignored during
  geometry inference;
- the visible sibling tabs must still infer `flex-row`;
- `ignoredChildNodeIds` must include the helper id;
- the reasons must include `geometry.empty-helper-layer` and the actual stack
  reason.

- [x] **Step 2: Add failing responsive CSS and preview coverage**

Coverage:

- responsive CSS must not emit flex item rules for the ignored helper;
- visible tab items must still become flex items;
- `preview.html` must omit the helper node;
- `preview-layout-report.json` must report the ignored helper id for the
  structured parent.

- [x] **Step 3: Implement bounded helper filtering**

Implementation:

- ignore only leaf nodes with no asset, no children, no paint styles, and no
  meaningful render type (`text`, `image`, `shape`, `slice` are preserved);
- require the helper to be visually suspicious by spanning at least 75% of the
  parent width or height, or by being at least 4x the average visible sibling
  area;
- apply the same filtering in shared responsive inference, HTML preview output,
  and preview layout reporting so structure, DOM, and diagnostics stay aligned.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/responsive-layout.test.js tests/responsive-css.test.js tests/preview.test.js
node --check src/codegen/layout/responsive.js src/render/html-preview.js src/render/preview-layout-report.js
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-preview-empty-helper-company
npm test
node scripts/smoke-real-sketch.mjs
git diff --check
```

Observed 2026-07-09:

- the new targeted tests first failed because the helper still forced
  `absolute`, then passed after bounded helper filtering was added;
- targeted layout/preview tests passed at 76/76;
- real `首页备份` preview wrote
  `/private/tmp/pixelrosetta-preview-empty-helper-company/preview-layout-report.json`
  with 28 promoted containers: 6 flex rows, 21 flex columns, 1 grid, and 11
  ignored children;
- the bottom navigation parent (`编组 31`) now reports `flex-row` from
  `geometry.horizontal-stack`, with 5 rendered children and 2 ignored helper
  children;
- the real Sketch preview still reported the same 5 `designExport.emptyRaster`
  warnings from `sketchtool`;
- full suite passed at 581/581 tests;
- `node scripts/smoke-real-sketch.mjs` passed;
- `git diff --check` passed.

---

### Task 36 [P0]: Geometry-Inferred Padding Fidelity

**Purpose:** Geometry-inferred flex/grid preview containers were structurally
better than flat absolute layout, but they only carried `gap`. Because the
first child became a flex/grid item with `left:auto;top:auto`, containers lost
their Sketch-internal top/left/right/bottom whitespace. This made structured
DOM visually drift from the design even when the DOM hierarchy was correct.

- [x] **Step 1: Add failing responsive layout tests**

Coverage:

- horizontal stack inference must compute padding from the visible child bounds
  relative to the parent;
- vertical stack inference must do the same;
- ignored decorative backgrounds, hidden placeholders, and empty no-paint
  helper leaves must not influence padding;
- safe grid inference must also expose padding, not only row/column tracks.

- [x] **Step 2: Add failing CSS, preview, and report tests**

Coverage:

- `buildResponsiveCss()` must emit inferred padding for freeform rows and
  offset grids;
- `renderHtmlPreview()` must emit the same padding on geometry-inferred
  flex/grid containers;
- `preview-layout-report.json` must expose padding so agents can reason from
  the structured report instead of scraping HTML.

- [x] **Step 3: Implement shared geometry padding**

Implementation:

- compute `padding` from non-ignored layout children as
  `{ top, right, bottom, left }`;
- round padding consistently with the existing geometry report numbers;
- attach padding to geometry-inferred `flex-row`, `flex-column`, and `grid`
  results;
- keep ignored visual-only layers absolute, while flex/grid children remain
  source-traceable relative items.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/responsive-layout.test.js tests/responsive-css.test.js tests/preview.test.js
node --check src/codegen/layout/responsive.js src/codegen/layout/responsive-css.js src/render/html-preview.js src/render/preview-layout-report.js
node src/cli.js preview docs/公司app.sketch --profile default --artboard-name 首页备份 --out /private/tmp/pixelrosetta-geometry-padding-report-company
npm test
node scripts/smoke-real-sketch.mjs
git diff --check
```

Observed 2026-07-09:

- the new targeted tests first failed because inferred layouts had no padding,
  then passed after shared geometry padding was added;
- targeted layout/CSS/preview tests passed at 78/78;
- real `首页备份` preview wrote
  `/private/tmp/pixelrosetta-geometry-padding-report-company/preview-layout-report.json`
  with 28 promoted containers: 6 flex rows, 21 flex columns, 1 grid, and 11
  ignored children;
- all 28 promoted real-preview containers now expose `padding` in the report;
- the bottom navigation parent (`编组 31`) reports `padding:
  { top: 10, right: 20.5, bottom: 29, left: 20 }`, `gap: 53.75`, and 2 ignored
  helper children;
- the real Sketch preview still reported the same 5 `designExport.emptyRaster`
  warnings from `sketchtool`;
- full suite passed at 583/583 tests;
- `node scripts/smoke-real-sketch.mjs` passed;
- `git diff --check` passed.

---

## Final Verification

After all tasks are complete, run:

```bash
npm test
node scripts/smoke-real-sketch.mjs
node --test tests/dom-fidelity.test.js
node --test tests/resource-matching.test.js tests/bitmap-processing.test.js tests/vector-rasterization.test.js tests/font-metrics.test.js tests/visual-similarity.test.js
git diff --check HEAD
```

Expected:

- P0 Sketch-to-DOM fidelity checks pass before P1/P2 claims are made;
- all tracked tests pass;
- real Sketch smoke passes or skips only when the local file is absent;
- `preview.html` is structured;
- `debug-flat-preview.html` is explicitly debug-only;
- `preview-layout-report.json` records every preview flex/grid promotion and
  leaves unreported regions as explicit future structure work;
- `dom-fidelity-report.json` explains tag, image, color, background, size,
  radius, shadow, position, gradient, shape, mask, opacity, blend, and cut asset
  coverage;
- resource binding diagnostics explain every asset/vector fallback decision.
- optional open-source provider boundaries work without installing optional
  packages.

## Locked Execution Decisions

1. `preview.html` becomes the structured nested DOM preview in Task 1.
   `debug-flat-preview.html` is the only flat-renderer artifact.
2. Resource binding starts with deterministic exact-name and size-name matching.
   `rbush` remains an optional provider boundary until measured evidence
   justifies it.
3. Vector-only resource slices emit unavailable diagnostics by default.
   `@resvg/resvg-js` remains an optional generated-raster boundary.
4. Real Sketch smoke stays outside `npm test` and runs as a skip-safe local
   script because `docs/公司app.sketch` is not tracked.
5. v14.1 implements optional-provider boundaries without installing `sharp`,
   `rbush`, `fontkit`, or visual-diff libraries as mandatory runtime
   dependencies. `@resvg/resvg-js` is optional and used only behind the bounded
   generated-raster fallback.
6. Lanhu-style asset fidelity should come from a host-supplied native design
   export provider when available. PixelRosetta's SVG/resvg rendering is a
   deterministic fallback, not the authoritative renderer for complex Sketch
   vectors, masks, blurs, and icon composites.
