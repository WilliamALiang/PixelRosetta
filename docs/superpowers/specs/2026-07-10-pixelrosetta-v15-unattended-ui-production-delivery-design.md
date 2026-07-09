# PixelRosetta v15 Unattended UI Production Delivery Design

**Date:** 2026-07-10

**Status:** Approved design, pending implementation plan

**Supersedes:** Nothing. The completed historical plan
docs/superpowers/plans/2026-07-07-pixelrosetta-v15-production-noise-reduction.md
remains valid prerequisite work and is not replaced or rewritten.

## 1. Goal

PixelRosetta v15 turns a supported Sketch design into a certified, portable
Vue 3 UI delivery package without human review when, and only when, every
required production fact and quality gate can be proven.

The production promise is fail-closed:

- Any valid Sketch file within the declared version envelope can be submitted.
- PixelRosetta either emits a sealed UI package whose evidence passes all
  gates, or emits a blocked result with source-traceable remediation.
- PixelRosetta never silently discards an unknown fact, substitutes an
  unverified asset, or reports production success from degraded evidence.

## 2. Definition Of Done

### 2.1 "Any Sketch"

"Any Sketch" does not mean every file must be forced into a successful output.
It means every syntactically valid file covered by the version policy receives
one of two truthful outcomes:

1. A certified UI package with complete evidence.
2. A blocked result naming every unsupported, missing, or unsafe fact.

Unknown Sketch classes, fields, effects, layouts, symbol overrides, assets, or
format versions are blocking facts. They are never normalized into a generic
group and forgotten.

### 2.2 "Unattended"

An unattended run requires no person to approve warnings or visually inspect a
candidate before PixelRosetta chooses its final status. Automated, bounded,
schema-validated repair is allowed. A structured agent decision patch is also
allowed, but the complete gate suite must run again after the patch.

If semantic or layout evidence is too weak for a deterministic choice, the run
is blocked. A request for agent review is not a production pass.

### 2.3 "Production Delivery"

PixelRosetta certifies a UI delivery package containing Vue SFCs, styles,
assets, component contracts, integration instructions, and evidence.
PixelRosetta does not generate a complete Vite application and does not claim
to implement business behavior.

The final application-level production claim has two independent certificates:

- ui-package: pass, issued by PixelRosetta for the generated UI package.
- integration: pass, issued after an agent integrates the package into a real
  project and PixelRosetta verifies the resulting project.

Both certificates are required before an outer agent may claim final production
delivery.

## 3. Scope

### 3.1 In Scope

- Binary Sketch archives and normalized Sketch JSON covered by the compatibility
  matrix.
- One or more selected page artboards.
- Vue 3 SFC page and component generation.
- TypeScript-compatible component contracts.
- HTML semantics for visible text, controls, navigation, lists, tables, forms,
  and landmarks.
- Deterministic CSS, design tokens, responsive layout, assets, and typography.
- Portable native evidence generated on another computer with Sketch.app.
- Build, visual, responsive, accessibility, evidence, security, and
  reproducibility gates.
- Read-only integration planning and post-integration verification.
- Bounded deterministic repair and resumable job execution.

### 3.2 Out Of Scope

- Complete Vite project scaffolding.
- Business routing, API clients, authentication, persistence, and domain logic.
- Inferring a backend contract from visual design.
- Mutating the original Sketch file.
- Directly modifying an existing application during UI package generation.
- Treating Sketch prototype links as business behavior. Prototype facts are
  preserved as out-of-scope evidence.
- React and static HTML production certification. Existing outputs remain
  preview or experimental targets.
- Production success without native reference evidence.

## 4. Locked Product Decisions

1. Vue 3 is the only v15 production target.
2. A complete application project remains the outer agent's responsibility.
3. Existing applications are never modified by the production generator.
4. A local Sketch.app exporter and a validated Portable Native Evidence Pack
   are equivalent native-evidence sources.
5. Native reference evidence is mandatory for production status.
6. Production status has no warning override. A warning that can affect output
   is a block.
7. Text and actionable UI must remain semantic DOM.
8. Decorative complex visuals may use verified native raster assets.
9. Unknown Sketch facts block instead of degrading silently.
10. Visual, responsive, and accessibility gates are all mandatory.
11. Browser-unavailable and Sketch-unavailable results block release and
    production certification.
12. The current historical v15 noise-reduction plan remains a completed
    prerequisite and keeps its filename.

## 5. High-Level Architecture

The production pipeline is:

~~~text
Production Request
  -> Input Verifier
  -> Native Evidence Resolver
  -> Sketch Fact Ledger Builder
  -> Production Policy Engine
  -> Vue Production Compiler
  -> Internal Vue Harness
  -> Build Gate
  -> Visual Gate
  -> Responsive Gate
  -> Accessibility Gate
  -> Delivery Manifest Assembler
  -> Atomic Sealer
~~~

The architecture has six independently testable boundaries:

1. Input and native-evidence trust.
2. Complete source-fact accounting.
3. Production policy and pass/block semantics.
4. Vue UI artifact compilation.
5. Deterministic quality gates.
6. Immutable evidence and delivery sealing.

No later boundary is allowed to hide or downgrade an earlier failure.

### 5.1 Artifact Schema Registry

The production path uses the following stable schema names:

| Artifact | Schema |
| --- | --- |
| Production request | pixelrosetta.production-request.v1 |
| Native evidence pack | pixelrosetta.native-evidence-pack.v2 |
| Native evidence validation | pixelrosetta.native-evidence-validation.v1 |
| Sketch Fact Ledger | pixelrosetta.sketch-fact-ledger.v1 |
| Production policy | pixelrosetta.production-policy.v1 |
| Production diagnostic | pixelrosetta.production-diagnostic.v1 |
| UI delivery package | pixelrosetta.ui-delivery.v1 |
| Component contracts | pixelrosetta.component-contracts.v1 |
| Verification cases | pixelrosetta.verification-cases.v1 |
| Gate report | pixelrosetta.production-gate-report.v1 |
| Production report | pixelrosetta.production-report.v1 |
| Delivery manifest | pixelrosetta.delivery-manifest.v1 |
| Delivery job | pixelrosetta.delivery-job.v1 |
| UI integration plan | pixelrosetta.ui-integration-plan.v1 |
| Integration certificate | pixelrosetta.integration-certificate.v1 |

Schema changes follow SemVer. Readers reject unsupported major versions and
preserve unknown fields from compatible minor versions when rewriting an
artifact.

## 6. Production Request Contract

The public request schema is pixelrosetta.production-request.v1.

~~~json
{
  "schemaVersion": "pixelrosetta.production-request.v1",
  "designFile": "/absolute/path/design.sketch",
  "selection": {
    "artboardIds": ["artboard-id"]
  },
  "nativeEvidence": {
    "mode": "auto",
    "packPath": "/absolute/path/native-evidence-pack"
  },
  "target": {
    "framework": "vue",
    "language": "typescript",
    "outputKind": "ui-package"
  },
  "fontSources": [
    "/absolute/path/to/approved-font-directory"
  ],
  "policyFile": "/absolute/path/production-policy.v1.json",
  "outDir": "/absolute/path/output"
}
~~~

Rules:

- framework must be vue.
- outputKind must be ui-package.
- artboard selection must resolve to at least one page artboard.
- outDir must not be inside the source archive or evidence pack.
- symlinked output roots and path escapes are rejected.
- auto evidence mode prefers a supplied pack, then a safe local Sketch.app
  exporter. It never falls back to resvg for production evidence.
- fontSources are read-only roots containing fonts the caller is licensed to
  use. Every required font must resolve to an exact PostScript name and file
  fingerprint before visual verification.
- All resolved paths and content hashes are recorded before parsing begins.

## 7. Portable Native Evidence Pack V2

### 7.1 Purpose

A designer or build worker with Sketch.app can generate a portable evidence
pack. A Linux, Windows, or macOS worker without Sketch.app can then produce and
verify UI code against the same authoritative native render.

The pack schema is pixelrosetta.native-evidence-pack.v2.

### 7.2 Directory Contract

~~~text
native-evidence-pack/
├── manifest.json
├── layer-index.json
├── fonts.json
├── export-diagnostics.json
├── checksums.json
├── reference/
│   ├── <artboard-id>@1x.png
│   └── <artboard-id>@2x.png
├── layers/
│   └── <layer-id>@2x.png
├── fonts/
│   └── <licensed-font-file>
└── assets/
    └── <asset-id>.<ext>
~~~

### 7.3 Manifest

manifest.json contains:

- schemaVersion.
- originalSketchSha256.
- originalSketchByteLength.
- Sketch document meta.version and appVersion.
- Sketch.app version and sketchtool version.
- PixelRosetta pack-producer version and commit.
- Selected page and artboard IDs.
- Canvas dimensions and export scale.
- Color profile and output PNG color space.
- Generation timestamp in UTC.
- SHA-256 of layer-index.json, fonts.json, and export-diagnostics.json.
- Required producer capabilities.

### 7.4 Layer Index

Each layer entry records:

- layerId and containing artboardId.
- Sketch class and semantic production role.
- Source frame and exported pixel dimensions.
- Export scale, crop rectangle, and alpha bounds.
- Content type, relative path, byte length, and SHA-256.
- Why the asset is required: complex-vector, mask, bitmap, image-fill, blur,
  blend, illustration, resource-artboard, or explicit-export.
- Whether the asset replaces a decorative leaf or covers a structured subtree.
- Source IDs covered by an ancestor asset.

### 7.5 Font Inventory

fonts.json records every font used by visible text:

- family.
- PostScript name.
- weight.
- style.
- variable axes when present.
- source layer IDs.
- availability on the producer.
- embedding or redistribution status when known.

Missing producer fonts are blocking export diagnostics.

The pack may include a fonts/ directory only when the producer explicitly
asserts redistribution permission in the manifest. Otherwise the consumer
resolves fonts from Production Request fontSources. Font metadata alone never
authorizes fallback to a different font.

### 7.6 Pack Validation

The consumer validates, in order:

1. Pack schema and compatibility.
2. Original Sketch SHA-256 and byte length.
3. Selected page and artboard identity.
4. Manifest and per-file checksums.
5. Path normalization and allowlisted file types.
6. No symlinks, executable files, absolute paths, or unlisted files.
7. PNG signature, dimensions, scale, alpha bounds, and color profile.
8. Layer existence and frame agreement with the source archive.
9. Required asset completeness.
10. Reference artboard completeness at 1x and 2x.
11. Font inventory completeness.
12. Export diagnostics contain no blocking item.

Empty native exports, unexpected full transparency, wrong dimensions, stale
hashes, missing layers, and mismatched artboards block the run.

### 7.7 Local Native Export Equivalence

Local Sketch.app export writes the same temporary pack contract and validates it
through the same consumer. There is one evidence path after export; downstream
code never branches on whether the pack was local or portable.

## 8. Sketch Compatibility Registry

The registry is the authoritative list of understood Sketch facts. It is
versioned independently from the compiler.

Each registry entry declares:

- Sketch class or property path.
- Supported source format range.
- Parser function.
- Fact category.
- Required Page Spec representation.
- Allowed Vue representation.
- Native-asset eligibility.
- Production impact.
- Fixture IDs and corpus coverage IDs.

The release compatibility policy supports the current declared Sketch stable
release line and the preceding two supported release lines. The exact app and
document versions are written into the release compatibility matrix and tested
before release. A file newer than the matrix is blocked even if it appears
parseable.

Registry coverage includes:

- document, page, artboard, canvas, color space, and coordinate systems.
- artboard, group, text, shapeGroup, rectangle, oval, shapePath, polygon,
  triangle, star, bitmap, symbolMaster, symbolInstance, slice, hotspot, and
  official container classes encountered in the supported schemas.
- boolean operations and combined shapes.
- constraints, stack layout, smart layout, and freeform layout.
- fill stacks, gradient types, image fills, borders, dash patterns, shadows,
  inner shadows, blur types, blend modes, opacity, masks, and clipping.
- typography, rich text runs, decorations, kerning, paragraph style, vertical
  alignment, variable fonts, and text transforms.
- local and foreign symbols, nested symbols, shared styles, swatches, library
  references, and all supported override types.
- embedded bitmap references, export formats, resource artboards, and slices.
- prototype viewport and flow data as out-of-scope facts.

No default branch may convert an unknown class into a generic group without an
unsupported ledger entry.

## 9. Sketch Fact Ledger

### 9.1 Contract

The ledger schema is pixelrosetta.sketch-fact-ledger.v1.

~~~json
{
  "schemaVersion": "pixelrosetta.sketch-fact-ledger.v1",
  "source": {
    "designSha256": "sha256",
    "artboardIds": ["artboard-id"]
  },
  "facts": [
    {
      "id": "fact-layer-id-shape-geometry",
      "sourceLayerIds": ["layer-id"],
      "category": "shape.geometry",
      "sourceKind": "triangle",
      "targetKind": "css-clip-path",
      "status": "exact",
      "productionImpact": "required",
      "evidenceRefs": ["sketch://page-id/layer-id"],
      "diagnosticRefs": []
    }
  ],
  "summary": {
    "required": 1,
    "exact": 1,
    "nativeAsset": 0,
    "semanticEquivalent": 0,
    "outOfScope": 0,
    "unsupported": 0
  }
}
~~~

### 9.2 Fact Status

- exact: source fact is represented without material loss.
- native-asset: a hash-matched native asset covers the fact.
- semantic-equivalent: implementation differs but preserves appearance,
  semantics, responsive behavior, and accessibility.
- out-of-scope: retained for traceability but excluded by the v15 UI contract.
- unsupported: no safe production representation exists.

### 9.3 Production Impact

- required: unsupported blocks production.
- conditional: policy decides based on semantic role and evidence.
- informational: does not affect output and cannot hide a required fact.

Prototype connections are informational and out-of-scope. Visible geometry,
paint, text, assets, masks, and layout are required.

### 9.4 Coverage Rules

- Every visible source layer has at least one layer-identity fact.
- Every enabled visible style fact has a ledger item.
- Every bitmap or native export has a checksum-linked fact.
- Every source layer present in Page Spec is traceable to ledger facts.
- Every required ledger fact is linked to a compiler decision or a block.
- Aggregate capability flags are derived from facts; they are never hard-coded.
- A diagnostic-free Page Spec is not sufficient for readiness. The ledger must
  be complete.

## 10. Production Policy Engine

The policy schema is pixelrosetta.production-policy.v1.

The engine receives the fact ledger, evidence report, compiler plan, and gate
reports. It emits only pass or blocked for a production decision. Internal
environment failures use error.

Production is blocked when any of the following is true:

- A required fact is unsupported.
- Native evidence is missing, stale, degraded, or invalid.
- A visible text layer lacks an exact font.
- A textual or actionable region would be rasterized.
- A layout inference required for responsiveness is below its confidence
  threshold.
- A generated dependency is undeclared or unpinned.
- Any mandatory quality gate is skipped.
- Any quality threshold fails.
- A repair loop does not converge.
- A generated artifact differs across identical runs.

Informational diagnostics may be retained in reports, but they are not called
warnings and cannot represent output uncertainty.

Default production confidence thresholds are:

- Semantic role: 0.95.
- Component-library binding: 0.95.
- Responsive layout inference: 0.90.
- Native asset identity and source coverage: exact match; confidence scoring is
  not accepted as a substitute.

Changing a threshold requires a new policy version, corpus evidence, and release
gate approval.

## 11. Vue UI Delivery Package

### 11.1 Package Contract

The delivery schema is pixelrosetta.ui-delivery.v1.

~~~text
ui-delivery/
├── pages/
│   └── <PageName>.vue
├── components/
│   └── <ComponentName>.vue
├── styles/
│   ├── tokens.css
│   └── generated.css
├── assets/
├── component-contracts.json
├── dependency-requirements.json
├── integration-plan.json
├── verification-cases.json
├── fact-ledger.json
├── production-report.json
└── delivery-manifest.json
~~~

The package deliberately excludes package.json, a lockfile, Vite configuration,
application routing, API clients, and business state.

### 11.2 Component Generation

- Each selected page artboard emits one page SFC.
- Repeated, semantically coherent visual regions may emit reusable components.
- Component extraction is deterministic and source-traceable.
- Generated components expose typed props, slots, and UI events.
- UI events describe user intent without attaching business behavior.
- Visible text remains text nodes.
- Native button, input, select, textarea, list, table, image, navigation, and
  landmark elements are preferred when their semantics are known.
- Semantics below the production confidence threshold block generation and emit
  a structured agent decision contract.

### 11.3 Component Library Policy

Ant Design Vue and Vant are optional production mappings. A library component
is allowed only when:

- The adapter version passes conformance.
- The exact package version is declared.
- Required props and slots are supported.
- The semantic and visual mapping crosses the production threshold.
- The style strategy does not require unsafe deep selectors.
- The internal harness builds the mapped output.

Otherwise the compiler uses semantic DOM. It never selects a library component
merely because the name is similar.

### 11.4 Unified Style Compiler

Preview and Vue generation consume one production style compiler. The compiler
must preserve all ledger-covered:

- ordered fills and gradients.
- ordered borders and dash patterns.
- outer and inner shadows.
- supported blur and blend modes.
- masks, clipping, radii, opacity, and transforms.
- rich-text runs and typography.
- native asset sizing, cropping, and object position.

Using only the first fill, border, shadow, or text run is forbidden in
production mode.

### 11.5 Responsive Compiler

Evidence priority is:

1. Explicit Sketch constraints and layout metadata.
2. Repeated-artboard responsive variants.
3. Deterministic non-overlapping row, column, or grid geometry.
4. Fixed-canvas declaration.

Low-confidence geometry never becomes an inferred flex or grid layout in
production. Fixed absolute layout is allowed only inside a declared
fixed-canvas region. A page without enough evidence for safe responsive
behavior is blocked.

## 12. Internal Vue Verification Harness

PixelRosetta maintains a pinned Vue 3, TypeScript, vue-tsc, Vite, Vitest,
Chromium, and accessibility harness. The harness is a verifier, not a delivered
application.

For each UI package, the harness:

1. Creates an isolated temporary project.
2. Copies only allowlisted UI package files.
3. Installs from a release-controlled lockfile with frozen resolution.
4. Mounts every page and component in deterministic fixtures.
5. Runs type checking, build, component tests, screenshots, responsive checks,
   and accessibility checks.
6. Writes evidence outside the final source directories.
7. Deletes or quarantines the temporary project after sealing the reports.

The harness must run without network access after its dependency cache has been
prepared.

## 13. Quality Gates

### 13.1 Build Gate

All conditions must pass:

- Vue SFC compilation has zero errors.
- vue-tsc --noEmit has zero errors.
- Vite production build has zero errors.
- Component tests have zero failures and zero skips.
- Browser console has zero uncaught error and zero unhandled rejection.
- Every import resolves.
- Every referenced asset exists and matches its manifest hash.
- Every external package is declared with an exact supported version.
- Two clean generations from identical inputs produce identical source and
  manifest hashes.

### 13.2 Visual Gate

The renderer uses a pinned Chromium build, device-pixel ratio, viewport, font
set, locale, timezone, animation policy, and sRGB color profile.

Thresholds:

- Full-page SSIM is at least 0.99.
- Every critical region SSIM is at least 0.985.
- Non-antialias changed-pixel ratio is no more than 0.5 percent.
- Critical text, control, and asset boundary drift is no more than 1 CSS pixel.
- Missing regions, wrong assets, empty rasters, and color-profile mismatches are
  zero.

Comparison runs at the original design viewport against the native 1x and 2x
references. Region comparisons use source-linked geometry and exclude only
versioned antialias masks generated by the visual policy.

### 13.3 Responsive Gate

Every page is evaluated at:

- 320 CSS pixels.
- The original design width.
- 768 CSS pixels.
- 1024 CSS pixels.
- 1440 CSS pixels.

The gate blocks:

- horizontal page overflow not explicitly declared.
- overlapping actionable or textual regions.
- content outside its containing region.
- clipped or unexpectedly wrapped text.
- collapsed containers.
- distorted or incorrectly cropped assets.
- bitmap upscaling beyond native evidence quality.
- fixed layouts that fail outside the design width.
- wide layouts with no defensible alignment or maximum-width strategy.

### 13.4 Accessibility Gate

The policy is WCAG 2.2 AA plus the v15 touch target rule.

- axe-core critical, serious, and moderate violation counts are zero.
- Every actionable element has an accessible name.
- Keyboard order matches visual order.
- Focus is visible and no focus trap exists.
- Normal text contrast is at least 4.5:1.
- Large text contrast is at least 3:1.
- Action targets are at least 44 by 44 CSS pixels or satisfy the equivalent
  spacing policy.
- Content images have a schema-validated alt candidate with semantic confidence
  of at least 0.95.
- Decorative images have empty alt text.
- Visible content text is not encoded only in an image.
- Heading and landmark structure is valid.

Uncertain semantics produce a blocking decision contract, not guessed ARIA.

### 13.5 Evidence Gate

Every gate report includes:

- input and policy hashes.
- tool and browser versions.
- start and finish timestamps.
- status and threshold values.
- referenced screenshots, diffs, logs, and source IDs.
- repair iteration when applicable.

Missing or skipped evidence blocks certification.

## 14. Agent Integration Boundary

PixelRosetta writes a machine-readable integration-plan.json but never applies
it during generation.

The plan declares:

- files to copy.
- dependency requirements.
- component exports.
- proposed import locations.
- token and stylesheet entrypoints.
- UI event contracts.
- target-project assumptions.
- verification commands.

An outer agent owns project discovery, scaffolding, dependency installation,
router integration, API binding, business state, and source control.

After integration, verify-integration:

- reads the target project.
- verifies the delivered file hashes or approved transformations.
- runs target project typecheck, build, tests, visual, responsive, and
  accessibility gates.
- writes an integration certificate.
- does not repair the target project without a separate explicit workflow.

## 15. Delivery Job State Machine

The job schema is pixelrosetta.delivery-job.v1.

States are:

1. received.
2. input-verified.
3. evidence-verified.
4. fact-ledger-complete.
5. ui-generated.
6. build-passed.
7. visual-passed.
8. responsive-passed.
9. accessibility-passed.
10. sealed.

Terminal non-success states are blocked, error, and cancelled.

cancelled is an execution lifecycle state, not a fourth production decision.
The public result uses status error with code production.job.cancelled and
never emits a production certificate.

State transitions are append-only and record:

- job ID.
- previous and next state.
- input hash set.
- artifact hash set.
- policy hash.
- tool version.
- timestamp.
- diagnostic IDs.

No state can be skipped. Resume validates all hashes from the last durable
checkpoint before continuing.

### 15.1 Public CLI, MCP, And API Surfaces

The production orchestrator is exposed as deliver_ui_package.

CLI commands:

~~~text
pixelrosetta native-pack-v2 <design.sketch> --artboard-id <id> --out <dir>
pixelrosetta validate-native-pack <design.sketch> --pack <dir>
pixelrosetta production-inspect <design.sketch> --pack <dir>
pixelrosetta production-deliver <design.sketch> --pack <dir> --out <dir>
pixelrosetta production-resume --job-file <delivery-job.json>
pixelrosetta verify-ui-package <ui-delivery-dir>
pixelrosetta verify-integration <ui-delivery-dir> --project-root <dir>
~~~

MCP tools:

- create_native_evidence_pack
- validate_native_evidence_pack
- inspect_production_readiness
- deliver_ui_package
- generate_ui_package
- verify_ui_package
- create_integration_plan
- verify_integration
- resume_delivery_job

Programmatic API functions use the same request and result schemas. CLI and MCP
are wrappers and do not implement separate production logic.

## 16. Diagnostics And Remediation

The diagnostic schema is pixelrosetta.production-diagnostic.v1.

~~~json
{
  "id": "diag-shape-unsupported-layer-id",
  "code": "production.shape.unsupported",
  "severity": "block",
  "sourceLayerIds": ["layer-id"],
  "evidenceRefs": ["fact-ledger.json#/facts/42"],
  "owner": "importer",
  "retryable": false,
  "message": "Triangle geometry has no safe production representation.",
  "remediation": {
    "action": "regenerate-native-evidence",
    "requiredInputs": ["native layer PNG"]
  }
}
~~~

Owners are input, evidence-producer, importer, compiler, build, visual,
responsive, accessibility, integration, or environment.

Remediation actions are enumerated and schema-validated. Free-form shell
commands and arbitrary code patches are never returned as executable actions.

## 17. Bounded Repair

The production repair loop allows at most three iterations.

Allowed repair categories:

- generated layout CSS.
- design tokens.
- native asset binding.
- responsive rules.
- semantic HTML attributes.
- verified component adapter selection.

Forbidden repair targets:

- original Sketch archive.
- Portable Native Evidence Pack.
- Fact Ledger.
- native reference screenshots.
- files outside the generated output root.
- arbitrary Vue source supplied as a string.

Every repair:

- cites source facts and failed gate evidence.
- uses a typed patch schema.
- records before and after artifact hashes.
- reruns all affected and downstream gates.
- must improve the primary failing metric without regressing any passed gate.

No improvement, oscillation, a new blocking diagnostic, or a fourth required
iteration ends in blocked.

## 18. Atomicity, Idempotency, And Recovery

- The full input hash set is the idempotency key.
- Intermediate artifacts are content-addressed.
- A resumed job revalidates hashes before reuse.
- Generated candidates live under a job-specific temporary root.
- The final package is copied or renamed into its final immutable location only
  after every gate passes.
- A failed job never writes delivery-manifest.json with pass status.
- Files are written atomically with temporary siblings and rename.
- Output manifests are written last.
- Cancellation stops child processes, records cancellation, and cleans temporary
  browser and Sketch exports.
- Retained failed evidence is stored under an explicitly named failed-jobs root,
  never beside sealed delivery packages.

## 19. Security And Resource Controls

Sketch and evidence inputs are untrusted.

Required controls:

- ZIP central-directory validation before inflation.
- No path traversal, absolute paths, device files, or symlinks.
- Maximum compressed Sketch size: 250 MiB.
- Maximum expanded archive size: 2 GiB.
- Maximum archive entries: 50,000.
- Maximum parsed layers: 100,000.
- Maximum individual embedded asset: 128 MiB.
- Maximum decoded raster area: 100 million pixels.
- Streaming or bounded extraction; no unbounded whole-archive inflation.
- Child-process timeouts and process-tree termination.
- Output writes restricted to validated job roots.
- HTML, SVG, CSS, and generated report escaping.
- No execution of adapter or pack content as code.
- Dependency allowlist and integrity-locked verifier environment.
- Design files, screenshots, text, and layer names excluded from telemetry by
  default.

Limit violations return blocked input diagnostics rather than crashing the
process.

## 20. Corpus Strategy

### 20.1 Format Matrix

Every registered Sketch fact has:

- one normal fixture.
- one boundary fixture.
- one unsupported or malformed fixture when applicable.
- an assertion for ledger coverage.
- an assertion for target representation or block behavior.

### 20.2 Real Corpus

GA requires at least:

- 50 authorized or public Sketch files.
- 200 selected page artboards.
- all three supported Sketch release lines.
- mobile and desktop layouts.
- light and dark visual systems.
- local, nested, and foreign symbols.
- rich text and multiple font families.
- masks, image fills, complex vectors, gradients, shadows, and blur.
- resource artboards and portable packs.

Every real case has native reference screenshots, Evidence Pack V2, expected
fact categories, and production gate expectations.

Private customer files require written permission and documented
de-identification. They are stored outside the public repository.

### 20.3 Failure And Attack Corpus

The corpus includes:

- malformed ZIP structures.
- path traversal and ZIP bomb inputs.
- duplicate and missing layer IDs.
- stale and tampered evidence packs.
- missing, blank, wrong-size, and wrong-color-profile images.
- missing fonts.
- unknown classes and newer format versions.
- browser crashes and process timeouts.

Every production incident adds a permanent regression case before release.

## 21. CI And Release Gates

### 21.1 Pull Request

- Unit and contract tests.
- Synthetic Sketch format matrix.
- Fact Ledger completeness tests.
- Vue compiler and internal harness tests.
- Malicious input tests.
- Determinism tests.
- No skipped required test.

### 21.2 Nightly

- Full private real corpus.
- Five-viewport responsive suite.
- Visual and accessibility gates.
- Performance and memory limits.
- Repeated-run determinism.

### 21.3 macOS Native

A controlled macOS runner with a supported Sketch.app:

- regenerates evidence packs.
- compares pack manifests and native references.
- detects Sketch renderer drift.
- runs the native producer plugin smoke.

Sketch unavailable, license unavailable, or browser unavailable fails the job.

### 21.4 Release

Release requires:

- PR, nightly, and macOS native suites are current and green.
- 50-file and 200-artboard corpus minimum is met.
- No flaky quarantine or skipped production gate.
- Compatibility matrix is published.
- npm files allowlist excludes designs, local settings, temp files, and private
  evidence.
- License metadata and root license agree.
- SBOM and dependency audit are attached.
- Evidence producer, production policy, and release artifacts are signed.
- Source worktree and generated goldens are clean.

## 22. Observability And Privacy

Every job writes structured local logs with:

- job and stage IDs.
- durations.
- peak memory.
- child-process exit details.
- cache hits.
- artifact hashes.
- diagnostic IDs.

Logs never include raw design text, screenshots, or complete filesystem paths in
telemetry. Anonymous aggregate telemetry is opt-in and limited to versions,
durations, status codes, and resource counts.

## 23. Performance Targets

On the release reference runner:

- Evidence validation for a 250 MiB input completes within 30 seconds.
- Parsing and ledger generation for 10,000 layers completes within 120 seconds.
- Vue generation for one 2,000-layer artboard completes within 60 seconds.
- The five-viewport gate suite for one artboard completes within 180 seconds
  after browser startup.
- Peak resident memory for a 10,000-layer design remains below 2 GiB.
- A cache hit resumes from the last valid stage within 10 seconds.

Failure to meet a release performance target blocks GA but does not change an
individual design's correctness status.

## 24. Versioned Delivery Milestones

### v15.0: Production Contract And Fail-Closed State

- Production request, policy, diagnostic, job, report, and manifest schemas.
- pass, blocked, and error state semantics.
- Unknown-class blocking.
- No-warning production policy.

### v15.1: Native Evidence Pack V2

- Sketch producer plugin.
- Local and portable pack generation.
- Pack verification, checksum, font, alpha, and dimension checks.
- Native evidence equivalence tests.

### v15.2: Fact Ledger And Compatibility Registry

- Registry and source format matrix.
- Per-fact coverage.
- Unknown property detection.
- Computed capability summaries.
- Required, conditional, informational, and out-of-scope impact.

### v15.3: Vue UI Package Compiler

- Delivery package contract.
- Unified preview/Vue style compiler.
- Semantic DOM and optional conformant component mappings.
- Responsive compiler.
- Component contracts and integration plan.

### v15.4: Mandatory Quality Gates

- Pinned internal Vue harness.
- Build and determinism gate.
- Native-reference visual gate.
- Five-viewport responsive gate.
- WCAG 2.2 AA accessibility gate.
- Typed bounded repair.

### v15.5: Corpus, Security, And CI

- Synthetic format matrix.
- Real and adversarial corpus infrastructure.
- Input limits and safe extraction.
- PR, nightly, and macOS native CI.
- Packaging allowlist, SBOM, license consistency, and signing.

### v15.6: GA Evidence

- At least 50 real files and 200 artboards.
- Three supported release lines.
- All release thresholds green.
- Published compatibility and limitation matrix.
- Signed release artifacts and policies.

No milestone before v15.6 may advertise unrestricted unattended production
delivery.

## 25. Acceptance Matrix

| Area | Pass Condition | Blocking Examples |
| --- | --- | --- |
| Input | Valid supported Sketch and selection | New format, malformed archive |
| Native evidence | Complete hash-matched pack or local equivalent | Stale pack, blank export |
| Fact ledger | Every required fact covered | Unknown class, omitted effect |
| Vue output | Semantic, traceable UI package | Rasterized text, missing import |
| Build | Typecheck, build, tests, console clean | Compiler error, runtime exception |
| Visual | All v15 thresholds pass | Wrong asset, SSIM below threshold |
| Responsive | Five viewports pass | Overflow, overlap, clipped text |
| Accessibility | WCAG 2.2 AA policy passes | Missing name, contrast failure |
| Determinism | Identical input yields identical hashes | Nondeterministic source output |
| Delivery | Atomic sealed manifest | Partial output, missing evidence |
| Integration | Target project gates pass after agent work | Build or visual regression |

## 26. Risks And Mitigations

### Native Renderer Drift

Sketch.app updates can change pixels. Evidence packs record producer versions,
and the macOS native suite detects drift before compatibility is published.

### Font Licensing And Availability

The producer records exact font identity and availability. Fonts are not copied
unless redistribution is authorized. Missing fonts block production.

### False Visual Failures

The visual policy combines SSIM, changed pixels, and source-linked region
geometry under a pinned browser. Threshold changes require corpus evidence and
a policy version bump.

### Raster Overuse

The policy forbids rasterized text and actionable controls. Native assets are
limited to decorative visual facts with traceable coverage.

### Responsive Guessing

Only explicit constraints, variants, safe geometry, or fixed-canvas declarations
may authorize layout decisions. Weak evidence blocks.

### Corpus Bias

Release evidence is stratified by Sketch release, platform, layout class,
typography, visual complexity, and source team. Aggregate pass rate alone is
not sufficient; every required stratum must be represented.

### Scope Creep Into Application Generation

The delivery contract excludes project files, routing, API, and business logic.
The outer agent owns those concerns and must obtain a separate integration
certificate.

## 27. Final Production Claim

PixelRosetta may use the phrase "unattended production-ready UI package" only
when:

1. The release is v15.6 or later.
2. The submitted job reaches sealed.
3. ui-package status is pass.
4. Every mandatory evidence artifact exists and matches its manifest.
5. The compatibility matrix covers the source Sketch version.

PixelRosetta itself does not claim that a complete application is production
ready. That claim belongs to the outer agent only after integration status also
passes.
