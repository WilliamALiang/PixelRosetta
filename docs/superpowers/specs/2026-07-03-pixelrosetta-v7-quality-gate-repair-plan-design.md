# PixelRosetta v7 Quality Gate And Repair Plan Design

Date: 2026-07-03
Status: Draft for user review

## Context

PixelRosetta v6 adds a Vue Project Integration Pack: component-library adapter
metadata, project-aware binding memory, validation, and a guarded apply path for
accepted plan actions. That gives agents a safe way to package and optionally
apply Vue integration work.

The next gap is trust. After a `.sketch` design is converted into Vue artifacts
and an integration pack, an agent still needs to answer three questions before
continuing:

- Does the generated result look close enough to the design?
- Did PixelRosetta choose the right component-library components, slots, theme
  tokens, and overrides?
- Can the generated integration pack be safely connected to the target Vue
  project?

v7 adds a quality gate that answers those questions and writes a repair plan.
It does not mutate the target project. It produces evidence and next-step
suggestions that an agent can review, prioritize, and later feed into a guarded
apply flow.

## User Decisions

- v7 should evaluate visual quality, component mapping quality, and project
  integration quality together.
- v7 should produce a repair plan, not automatically apply fixes.
- The repair plan should be structured and auditable, with a small number of
  future-compatible fields so v8 can add a guarded repair/apply loop.
- v7 should build on v6 integration pack artifacts rather than replacing them.

## Goals

- Add a deterministic quality evaluation pass for v6 Vue integration packs.
- Score visual, component mapping, and project integration quality with
  explainable evidence.
- Produce `pixelrosetta.quality-report.json` with per-dimension diagnostics.
- Produce `pixelrosetta.quality-repair-plan.json` with structured suggestions.
- Support browserless environments by degrading visual quality checks without
  failing the whole report.
- Expose the quality gate through CLI, MCP, and programmatic API surfaces.
- Keep v7 read-only with respect to target projects.
- Keep all project analysis static: no dependency installation, no package
  manager invocation, no bundling, and no target-project JavaScript execution.

## Non-Goals

- Automatically applying quality repair suggestions.
- Running `npm`, `pnpm`, `yarn`, Vite, TypeScript, or project build commands in
  the target project.
- Installing missing component libraries.
- Mutating the target Vue project during quality evaluation.
- Full screenshot-driven visual repair for every Vue runtime state.
- Replacing v6 integration validation or guarded apply.
- Building a public adapter marketplace in v7.

## Public Interface

### CLI

```bash
node src/cli.js quality-check /tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json \
  --project-root /path/to/vue-project \
  --out /tmp/pixelrosetta-quality
```

Optional inputs:

```bash
--page-spec /tmp/pixelrosetta-vue/page-spec.json
--expected-screenshot path/to/design.png
--actual-screenshot path/to/generated.png
--threshold 0.85
```

The command writes:

- `pixelrosetta.quality-report.json`
- `pixelrosetta.quality-repair-plan.json`

It returns a JSON summary with status, score, dimension scores, diagnostics, and
artifact paths.

### MCP

Add `evaluate_integration_quality`:

```json
{
  "planFile": "/tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json",
  "projectRoot": "/path/to/vue-project",
  "pageSpecFile": "/tmp/pixelrosetta-vue/page-spec.json",
  "expectedScreenshot": "/tmp/design.png",
  "actualScreenshot": "/tmp/generated.png",
  "threshold": 0.85,
  "outDir": "/tmp/pixelrosetta-quality"
}
```

The MCP tool returns structured content:

```json
{
  "status": "warn",
  "score": 0.82,
  "threshold": 0.85,
  "dimensions": {
    "visual": { "score": 0.76, "degraded": false },
    "componentMapping": { "score": 0.86 },
    "projectIntegration": { "score": 0.88 }
  },
  "reportFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-report.json",
  "repairPlanFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json"
}
```

### Programmatic API

```ts
interface EvaluateIntegrationQualityOptions {
  planFile: string;
  projectRoot: string;
  pageSpecFile?: string | null;
  expectedScreenshot?: string | null;
  actualScreenshot?: string | null;
  threshold?: number;
  outDir?: string | null;
}

interface EvaluateIntegrationQualityResult {
  status: 'pass' | 'warn' | 'fail';
  score: number;
  threshold: number;
  dimensions: QualityDimensions;
  reportFile?: string;
  repairPlanFile?: string;
}
```

## Architecture

```text
v6 Project Integration Pack
  -> Quality Evidence Loader
  -> Visual Quality Evaluator
  -> Component Mapping Evaluator
  -> Project Integration Evaluator
  -> Score Aggregator
  -> Repair Plan Builder
  -> Quality Report + Repair Plan Artifacts
```

Suggested modules:

- `src/codegen/quality/evaluate.js`
  - top-level orchestration and artifact writing.
- `src/codegen/quality/visual.js`
  - screenshot/diff based quality when images are available; static fallback
    when they are not.
- `src/codegen/quality/component-mapping.js`
  - component, slot, theme, override, and fallback scoring.
- `src/codegen/quality/project-integration.js`
  - v6 plan, validation report, project fingerprint, import, and style-entry
    scoring.
- `src/codegen/quality/repair-plan.js`
  - transforms diagnostics into structured repair suggestions.
- `src/codegen/quality/schema.js`
  - schema constants, score normalization, diagnostic helpers, and stable JSON
    output.

The evaluator reads only existing artifacts and static project files already
within v6's scanning boundaries. It does not call guarded apply.

## Quality Report

`pixelrosetta.quality-report.json`:

```json
{
  "schemaVersion": "pixelrosetta.quality-report.v1",
  "createdAt": "2026-07-03T00:00:00.000Z",
  "status": "warn",
  "score": 0.82,
  "threshold": 0.85,
  "weights": {
    "visual": 0.35,
    "componentMapping": 0.4,
    "projectIntegration": 0.25
  },
  "inputs": {
    "planFile": "/tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json",
    "projectRoot": "/path/to/vue-project",
    "pageSpecFile": "/tmp/pixelrosetta-vue/page-spec.json"
  },
  "dimensions": {
    "visual": {
      "score": 0.76,
      "degraded": false,
      "evidence": ["diff.changedPixels", "layout.boundsDelta"],
      "diagnostics": []
    },
    "componentMapping": {
      "score": 0.86,
      "evidence": ["binding.AButton.confidence", "slot.default.assigned"],
      "diagnostics": []
    },
    "projectIntegration": {
      "score": 0.88,
      "evidence": ["plan.validation.pass", "projectFingerprint.match"],
      "diagnostics": []
    }
  },
  "diagnostics": []
}
```

Status rules:

- `pass`: score is greater than or equal to threshold and no blocking
  diagnostics exist.
- `warn`: score is below threshold or warning diagnostics exist, but no
  blocking diagnostics exist.
- `fail`: a blocking diagnostic exists, such as invalid plan structure,
  project fingerprint mismatch, missing required artifacts, or unsafe paths.

Default weights:

- `visual`: `0.35`
- `componentMapping`: `0.40`
- `projectIntegration`: `0.25`

When screenshots are unavailable, the visual evaluator sets
`dimensions.visual.degraded = true`. The aggregator keeps a reduced visual
weight for static visual evidence and shifts the remaining weight to component
mapping and project integration. The report records the effective weights used.

## Visual Quality Dimension

Inputs:

- optional expected screenshot
- optional actual screenshot
- optional Page Spec
- v6 generated files and reports

Primary checks:

- screenshot diff classification when both screenshots are present;
- changed-pixel ratio and localized cluster count when diff data is available;
- layout bounds consistency from Page Spec and generation report;
- design token coverage for colors, typography, spacing, radii, shadows, and
  opacity;
- degraded-mode diagnostic when screenshot evidence is unavailable.

Example diagnostics:

- `quality.visual.screenshotMissing`
- `quality.visual.changedPixelsHigh`
- `quality.visual.layoutBoundsDrift`
- `quality.visual.tokenCoverageLow`

## Component Mapping Quality Dimension

Inputs:

- `component-bindings-report.json`
- `component-map.generated.json`
- `adapter-lock.generated.json`
- `theme-delta-report.json`
- generated Vue SFC report

Primary checks:

- high-confidence component-library matches are preferred over DOM fallback;
- selected library/component roles match semantic node roles;
- selected slots exist in Adapter SDK v2 metadata;
- required slots are satisfied;
- theme-capable deltas are represented as theme suggestions before shared
  overrides;
- shared overrides stay within safe property and selector policy;
- binding memory matches the current `projectFingerprint`;
- adapter lock references valid SDK v2 adapters and catalog hashes.

Example diagnostics:

- `quality.component.lowConfidenceBinding`
- `quality.component.domFallbackUsed`
- `quality.component.slotMissing`
- `quality.component.slotUnsupported`
- `quality.component.themeBypassed`
- `quality.component.overridePolicyRisk`
- `quality.component.bindingMemoryProjectMismatch`

## Project Integration Quality Dimension

Inputs:

- `pixelrosetta.integration-plan.json`
- `integration-validation-report.json`
- `project-context-report.json`
- target project static scan facts

Primary checks:

- integration plan schema and policy are valid;
- validation report status is not `block`;
- plan project fingerprint matches the current project scan;
- apply-supported actions match the validator/apply allowlist;
- unsupported or review-only actions are not presented as automatically
  applyable;
- imports point to declared adapter libraries or detected local components;
- style entry suggestions are present when shared overrides exist;
- target paths remain relative and path-contained in plan data;
- package install or project execution suggestions are absent.

Example diagnostics:

- `quality.project.validationBlocked`
- `quality.project.fingerprintMismatch`
- `quality.project.unsupportedWriteAction`
- `quality.project.importSourceMissing`
- `quality.project.styleEntryMissing`
- `quality.project.packageInstallSuggested`
- `quality.project.projectExecutionSuggested`

## Repair Plan

`pixelrosetta.quality-repair-plan.json`:

```json
{
  "schemaVersion": "pixelrosetta.quality-repair-plan.v1",
  "createdAt": "2026-07-03T00:00:00.000Z",
  "status": "needs-review",
  "sourceReport": "pixelrosetta.quality-report.json",
  "suggestions": [
    {
      "id": "repair.component.hero-button.slot",
      "kind": "slot-remap",
      "dimension": "componentMapping",
      "risk": "low",
      "confidence": 0.82,
      "requiresAcceptance": true,
      "target": {
        "component": "AButton",
        "nodeId": "layer.button.primary"
      },
      "evidence": [
        "slot.default expected text",
        "children currently rendered as DOM fallback"
      ],
      "proposedChange": {
        "slot": "default",
        "contentSource": "text.children"
      },
      "futureApply": {
        "supported": false,
        "reason": "v7 repair plans are advisory only"
      }
    }
  ],
  "diagnostics": []
}
```

Suggestion kinds:

- `component-remap`
- `slot-remap`
- `theme-token-adjustment`
- `shared-override-adjustment`
- `project-import-fix`
- `visual-layout-review`
- `manual-review`

Repair plan status:

- `clean`: no suggestions;
- `needs-review`: suggestions exist but no blocking diagnostics exist;
- `blocked`: quality report contains blocking diagnostics.

Every suggestion includes evidence, confidence, risk, and acceptance metadata.
v7 does not expose any repair apply command.

## Safety And Policy

- v7 never writes to the target project.
- v7 writes only to `outDir` when provided.
- v7 validates `outDir` containment and rejects symlink escapes using the same
  path-safety model as v6 apply.
- v7 never installs dependencies or runs package-manager commands.
- v7 never executes project JavaScript, Vite config, Vue components, or adapter
  code.
- v7 never emits `:deep` or `::v-deep` selectors as repair output.
- v7 treats package installation, target-project command execution, and
  destructive deletes as blocking diagnostics if they appear in input artifacts.

## Testing And Acceptance Criteria

Required tests:

- quality schema and score aggregation tests;
- visual degraded-mode test without screenshots;
- visual screenshot/diff evidence test using existing deterministic fixtures;
- component mapping tests for low confidence, DOM fallback, missing slot, theme
  bypass, and unsafe override policy;
- project integration tests for validation block, project fingerprint mismatch,
  unsupported write action consistency, missing import source, and missing style
  entry;
- repair plan suggestion tests for each supported suggestion kind;
- CLI `quality-check` test that writes report and repair plan artifacts;
- MCP `evaluate_integration_quality` schema and tool test;
- public types and README tests;
- smoke test that evaluates a v6 integration pack and verifies quality artifacts
  on disk.

Required verification:

```bash
pnpm exec node --test tests/quality.test.js tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js tests/component-binding.test.js tests/project-aware-binding.test.js
pnpm test
pnpm exec node scripts/smoke-agent.mjs
git diff --check
rg -n "componentLibrary\"" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep" src/codegen src/mcp tests README.md
```

Expected outcomes:

- all tests pass;
- smoke returns `"ok": true`;
- quality artifacts are present and parseable;
- singular `componentLibrary"` config does not appear;
- safety scan has only intentional denylist data or test-harness hits.

## Implementation Order

1. Add quality schema, diagnostics, score aggregation, and report writer.
2. Add visual evaluator with degraded-mode behavior.
3. Add component mapping evaluator.
4. Add project integration evaluator.
5. Add repair plan builder.
6. Add CLI, MCP, and public TypeScript surfaces.
7. Add README and smoke verification.
8. Run final verification and code review.

## Open Risks

- Screenshot-based visual quality depends on browser availability. v7 handles
  this by degrading visual evidence and recording the degraded mode.
- Quality scores can become misleading if they are too opaque. Each score must
  cite evidence and diagnostics so agents can inspect the reason.
- Repair suggestions can be overconfident. v7 keeps all suggestions advisory
  and requires acceptance metadata for future apply flows.
- A full optional-field schema validator for quality artifacts is out of scope
  for v7; unit tests cover required fields and minimal shape.
