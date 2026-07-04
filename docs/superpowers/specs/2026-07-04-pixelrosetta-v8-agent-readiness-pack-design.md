# PixelRosetta v8 Agent Readiness Pack Design

Date: 2026-07-04
Status: Draft for user review

## Context

PixelRosetta has moved through three connected layers:

- v5 added Vue 3 component generation, multi-library component binding, slots,
  theme-first styling decisions, shared overrides, and built-in Ant Design Vue
  and Vant adapter examples.
- v6 added a Vue Project Integration Pack with a stable integration plan,
  adapter lock, component map, validation report, usage notes, and a guarded
  apply path for explicitly accepted actions.
- v7 added a read-only quality gate that evaluates visual, component-mapping,
  and project-integration quality, then writes an advisory repair plan.

The remaining gap is agent readiness. An agent can call each individual tool,
but it still needs to infer which artifacts matter, whether a conversion is
ready to use, which evidence is missing, and whether an adapter is trustworthy.
v8 creates a single Agent Readiness Pack that joins v5-v7 outputs into one
stable handoff contract. It also formalizes visual evidence and adapter
validation so future agents can reason about fidelity and component-library
coverage without executing target-project code.

## User Decisions

- v8 should combine the previously discussed directions 1, 2, and 3.
- The main user-facing output should be an agent handoff bundle, not three
  disconnected features.
- Visual evidence should be part of the handoff and quality story, but browser
  unavailability must remain a valid degraded mode.
- Third-party Vue component-library adapter support should become easier through
  validation and fixtures, not through a runtime marketplace in v8.
- v8 must preserve v6 and v7 safety boundaries: no automatic target-project
  mutation, no dependency installation, and no target-project JavaScript
  execution.

## Goals

- Write `pixelrosetta.agent-handoff.json` as the single top-level artifact an
  agent can read after conversion, integration-pack generation, and quality
  evaluation.
- Record all relevant artifacts with roles, schema versions, hashes, existence
  status, and readiness diagnostics.
- Define a Visual Evidence Protocol that can reference screenshots, diff
  reports, clustered analysis, browser-unavailable diagnostics, and static
  fallback evidence.
- Let v7 quality evaluation consume Visual Evidence Protocol artifacts when
  available instead of relying only on direct screenshot inputs.
- Add an Adapter Validation Kit for declarative Vue component-library adapters:
  schema checks, semantic coverage checks, slot checks, theme token checks,
  override-policy checks, and fixture-based mapping checks.
- Expose v8 through CLI, MCP, and programmatic API surfaces.
- Keep every v8 operation read-only with respect to the target project.
- Keep outputs deterministic and path-safe so the handoff can be committed,
  reviewed, cached, or passed between agents.

## Non-Goals

- Automatically applying v7 repair suggestions.
- Automatically mutating target Vue projects during handoff creation.
- Running package managers, Vite, Vue SFC compilation, project tests, or adapter
  JavaScript from the target project.
- Installing component libraries or browser dependencies.
- Creating a public adapter marketplace.
- Replacing v6 integration plans or v7 quality reports.
- Guaranteeing pixel-perfect output without available visual evidence.
- Supporting non-Vue component-library adapter validation in v8.

## Public Interface

### CLI

Create a handoff from existing artifacts:

```bash
node src/cli.js handoff /tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json \
  --project-root /path/to/vue-project \
  --quality-report /tmp/pixelrosetta-quality/pixelrosetta.quality-report.json \
  --quality-repair-plan /tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json \
  --out /tmp/pixelrosetta-handoff
```

Optional visual evidence:

```bash
--visual-evidence /tmp/pixelrosetta-visual/pixelrosetta.visual-evidence.json
--expected-screenshot /tmp/design.png
--actual-screenshot /tmp/generated.png
--diff-report /tmp/pixelrosetta-diff/report.json
--diff-image /tmp/pixelrosetta-diff/diff.png
```

Validate an adapter:

```bash
node src/cli.js validate-adapter path/to/adapter.json \
  --fixtures path/to/adapter-fixtures \
  --out /tmp/pixelrosetta-adapter-validation
```

The handoff command writes:

- `pixelrosetta.agent-handoff.json`
- `pixelrosetta.visual-evidence.json`, when visual evidence inputs are provided
  or a degraded visual evidence record needs to be created

The adapter validation command writes:

- `pixelrosetta.adapter-validation-report.json`

### MCP

Add `create_agent_handoff`:

```json
{
  "planFile": "/tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json",
  "projectRoot": "/path/to/vue-project",
  "qualityReportFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-report.json",
  "qualityRepairPlanFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json",
  "visualEvidenceFile": "/tmp/pixelrosetta-visual/pixelrosetta.visual-evidence.json",
  "outDir": "/tmp/pixelrosetta-handoff"
}
```

Add `validate_component_adapter`:

```json
{
  "adapterFile": "/path/to/adapter.json",
  "fixturesDir": "/path/to/adapter-fixtures",
  "outDir": "/tmp/pixelrosetta-adapter-validation"
}
```

Both tools return structured summaries plus artifact paths. Neither tool writes
to the target project.

### Programmatic API

```ts
interface CreateAgentHandoffOptions {
  planFile: string;
  projectRoot: string;
  outDir: string;
  qualityReportFile?: string | null;
  qualityRepairPlanFile?: string | null;
  visualEvidenceFile?: string | null;
  pageSpecFile?: string | null;
  expectedScreenshot?: string | null;
  actualScreenshot?: string | null;
  diffReportFile?: string | null;
  diffImageFile?: string | null;
}

interface ValidateComponentAdapterOptions {
  adapterFile: string;
  fixturesDir?: string | null;
  outDir?: string | null;
}
```

Existing `evaluateIntegrationQuality` should accept
`visualEvidenceFile?: string | null` so quality evaluation can reuse the same
visual evidence artifact.

## Architecture

```text
Design Source
  -> Agent Page Spec
  -> Vue Component Generation
  -> v6 Project Integration Pack
  -> Visual Evidence Builder
  -> v7 Quality Gate
  -> Adapter Validation Kit
  -> v8 Agent Handoff Builder
  -> Agent Readiness Pack
```

Suggested modules:

- `src/codegen/handoff/schema.js`
  - schema versions, artifact roles, readiness status helpers, diagnostics, and
    stable JSON writers.
- `src/codegen/handoff/evidence.js`
  - artifact discovery, hash calculation, existence checks, schema-version
    extraction, and project-root containment checks.
- `src/codegen/handoff/visual-evidence.js`
  - Visual Evidence Protocol builder and loader.
- `src/codegen/handoff/create.js`
  - top-level `createAgentHandoff(options)` orchestration.
- `src/codegen/adapters/validate.js`
  - adapter schema validation, fixture loading, semantic coverage scoring, slot
    validation, theme token validation, and override-policy diagnostics.
- `src/codegen/adapters/fixtures.js`
  - adapter fixture protocol helpers.

v8 should reuse v6 and v7 path-safety helpers where possible. If helpers are
currently private to integration or quality modules, the implementation plan can
extract a small shared artifact-safety module without changing behavior.

## Agent Handoff Artifact

`pixelrosetta.agent-handoff.json`:

```json
{
  "schemaVersion": "pixelrosetta.agent-handoff.v1",
  "createdAt": "2026-07-04T00:00:00.000Z",
  "status": "needs-review",
  "source": {
    "designFile": "path/to/file.sketch",
    "pageSpecFile": "/tmp/pixelrosetta-vue/page-spec.json",
    "pageSpecHash": "sha256:..."
  },
  "target": {
    "framework": "vue",
    "profile": "component"
  },
  "project": {
    "root": "/path/to/vue-project",
    "fingerprint": "sha256:...",
    "detectedVueVersion": "^3.5.0"
  },
  "artifacts": [
    {
      "role": "integration-plan",
      "path": "/tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json",
      "schemaVersion": "pixelrosetta.integration-plan.v1",
      "hash": "sha256:...",
      "required": true,
      "exists": true,
      "status": "ready"
    }
  ],
  "qualityGate": {
    "status": "warn",
    "score": 0.82,
    "threshold": 0.85,
    "reportFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-report.json",
    "repairPlanFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json"
  },
  "visualEvidence": {
    "status": "degraded",
    "evidenceFile": "/tmp/pixelrosetta-handoff/pixelrosetta.visual-evidence.json",
    "degraded": true,
    "reason": "visual.browserUnavailable"
  },
  "adapterValidation": {
    "status": "not-run",
    "reports": []
  },
  "readiness": {
    "blocking": [],
    "warnings": [
      "visual evidence is degraded because no browser screenshot was available"
    ],
    "nextActions": [
      {
        "id": "action.review-quality-repair-plan",
        "kind": "review-artifact",
        "artifactRole": "quality-repair-plan",
        "requiresHumanReview": true
      }
    ]
  },
  "diagnostics": []
}
```

Readiness status values:

- `ready`: required artifacts exist, no blocking diagnostics, and quality status
  is `pass` or `warn`.
- `needs-review`: required artifacts exist, but warnings, degraded evidence, or
  advisory repair suggestions require agent or human review.
- `blocked`: required artifacts are missing, schema versions are unsupported,
  project-root evidence does not match, or safety diagnostics are blocking.

The builder should prefer `needs-review` over `ready` whenever visual evidence
is degraded or the quality gate is below threshold but not failed. This makes
handoff status conservative without preventing useful agent work.

## Visual Evidence Protocol

`pixelrosetta.visual-evidence.json`:

```json
{
  "schemaVersion": "pixelrosetta.visual-evidence.v1",
  "createdAt": "2026-07-04T00:00:00.000Z",
  "status": "available",
  "degraded": false,
  "inputs": {
    "expectedScreenshot": "/tmp/design.png",
    "actualScreenshot": "/tmp/generated.png",
    "diffReportFile": "/tmp/pixelrosetta-diff/report.json",
    "diffImageFile": "/tmp/pixelrosetta-diff/diff.png"
  },
  "metrics": {
    "changedPixels": 1200,
    "changedRatio": 0.012,
    "threshold": 0.01
  },
  "clusters": [],
  "fallback": {
    "used": false,
    "reason": null
  },
  "diagnostics": []
}
```

Visual evidence status values:

- `available`: screenshot and diff evidence exists and passes basic file and
  PNG checks.
- `partial`: some evidence exists, but not enough for a complete diff.
- `degraded`: no screenshot/diff evidence is available, so static fallback
  evidence or browser-unavailable diagnostics are recorded.
- `invalid`: provided evidence paths are missing, outside allowed roots, not
  PNGs where PNGs are required, or have incompatible schema.

The protocol should never invent screenshot evidence. Browserless environments
must produce explicit degraded diagnostics such as `visual.browserUnavailable`
or `visual.playwrightMissing`.

## Adapter Validation Kit

The Adapter Validation Kit checks declarative Vue component-library adapter
files and optional fixtures. It does not import or execute adapter code.

Validation dimensions:

- Schema: required adapter id, version, component declarations, prop mappings,
  slot declarations, theme token declarations, and override policy.
- Semantics: common UI intents such as button, input, card, image, list, tab,
  modal, form, and navigation have explicit component candidates or intentional
  unsupported diagnostics.
- Slots: declared slots include accepted content kinds, fallback behavior, and
  whether slot use should beat DOM fallback.
- Theme: theme-capable visual differences are described as theme tokens before
  shared overrides.
- Override policy: each component declares whether project theme, shared
  overrides, component-scoped overrides, or DOM fallback may be used.
- Fixtures: sample design-node intents map to expected component ids, slots,
  props, theme tokens, and fallback status.

`pixelrosetta.adapter-validation-report.json`:

```json
{
  "schemaVersion": "pixelrosetta.adapter-validation-report.v1",
  "createdAt": "2026-07-04T00:00:00.000Z",
  "adapter": {
    "id": "ant-design-vue",
    "version": "2"
  },
  "status": "warn",
  "score": 0.88,
  "dimensions": {
    "schema": { "score": 1 },
    "semantics": { "score": 0.84 },
    "slots": { "score": 0.9 },
    "theme": { "score": 0.86 },
    "overridePolicy": { "score": 0.9 },
    "fixtures": { "score": 0.8 }
  },
  "diagnostics": []
}
```

Built-in Ant Design Vue and Vant adapters should be covered by validation tests.
v8 does not need to add more built-in adapters.

## Data Flow

1. A caller runs existing conversion with Vue component profile and optionally
   v6 integration pack.
2. A caller runs v7 quality-check, optionally with Visual Evidence Protocol
   inputs.
3. A caller runs v8 handoff creation with the integration plan, project root,
   quality artifacts, and optional visual evidence.
4. The handoff builder verifies required files, extracts schema versions,
   hashes artifacts, checks containment, summarizes quality and visual status,
   and writes `pixelrosetta.agent-handoff.json`.
5. An agent reads only the handoff first. It follows artifact paths from the
   handoff when deeper inspection is needed.

Adapter validation is independent. Adapter reports can be referenced from the
handoff when available, but creating a handoff must not require adapter
validation to have run.

## Error Handling

- Missing required handoff inputs produce `blocked` status and blocking
  diagnostics.
- Missing optional visual inputs produce degraded visual evidence, not failure.
- Invalid optional visual inputs produce `invalid` visual evidence and a
  handoff warning or block depending on whether the caller explicitly supplied
  those paths.
- Unsupported schema versions produce blocking diagnostics for required
  artifacts and warnings for optional artifacts.
- Adapter validation returns `fail` for invalid schema, `warn` for incomplete
  semantic or fixture coverage, and `pass` only when all required dimensions
  satisfy threshold.

## Security And Safety

- v8 never writes to `projectRoot`.
- v8 writes only under `outDir`.
- v8 rejects symlink escapes and path traversal for required artifacts and
  output paths.
- v8 never executes project files, adapter files, generated Vue files, Vite
  config, package manager commands, or browser install commands.
- v8 never emits or applies deep selectors such as `:deep` or `::v-deep`.
- v8 treats dependency installation, target-project command execution, and
  destructive operations in input artifacts as blocking diagnostics.
- Handoff `nextActions` are recommendations, not executable commands.

## Testing Strategy

- Unit tests for handoff schema helpers, status calculation, stable JSON output,
  artifact hashing, and path-safety failures.
- Unit tests for Visual Evidence Protocol available, partial, degraded, and
  invalid states.
- Unit tests showing v7 quality evaluation can consume `visualEvidenceFile`.
- Adapter validation tests for valid built-in Ant Design Vue and Vant adapters.
- Adapter validation tests for missing slot metadata, missing theme policy,
  singular `componentLibrary` regression, and unsafe override policy.
- CLI tests for `handoff` and `validate-adapter`.
- MCP tests for `create_agent_handoff` and `validate_component_adapter`.
- Smoke test update that creates a v6 integration pack, runs v7 quality-check,
  creates a v8 handoff, and verifies all referenced required artifacts exist.

## Success Criteria

- A downstream agent can start from `pixelrosetta.agent-handoff.json` and know
  which artifacts to inspect next without guessing.
- Browserless environments still create an honest handoff with degraded visual
  evidence instead of fake screenshots.
- Third-party adapter authors can run a local validation command before giving
  the adapter to PixelRosetta.
- Existing v5-v7 CLI, MCP, and programmatic flows remain backward compatible.
- The test suite covers safety, degraded visual evidence, adapter validation,
  CLI, MCP, and smoke paths.

## Future Work

- A guarded v9 repair loop can consume v8 handoff plus v7 repair plans, but only
  after explicit review and apply decisions.
- Additional built-in adapters can be added once the validation kit stabilizes.
- Visual evidence can later support richer browser-run provenance when a target
  project chooses to opt into execution.
