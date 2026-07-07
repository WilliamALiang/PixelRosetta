# PixelRosetta v9.1 Guarded Repair Loop Design

Date: 2026-07-05
Status: Draft for user review

## Context

PixelRosetta now has the pieces required for a safe repair loop:

- v6 writes a Vue Project Integration Pack and already has a guarded
  `apply-plan` flow that only writes explicitly accepted actions.
- v7 writes a read-only quality report and advisory
  `pixelrosetta.quality-repair-plan.json`.
- v8 writes `pixelrosetta.agent-handoff.json`, joining integration-pack,
  quality, visual evidence, adapter validation, safety diagnostics, and
  next-action guidance into one artifact for downstream agents.

The remaining gap is controlled repair execution. v7 can recommend repairs, and
v8 can tell an agent what to inspect, but there is no v9 artifact that converts
safe repair suggestions into an explicitly reviewable and applyable patch plan.
v9.1 fills that gap conservatively: it creates a guarded repair plan from v8
handoff plus v7 quality repair plan, and it applies only explicitly accepted
low-risk style patch writes.

## User Decisions

- v9 should use the "generate plan plus explicit guarded apply" model.
- v9.1 should start with low-risk style repair only.
- v9.2 must be kept in view for component mapping repair.
- v9.3 must be kept in view for project integration repair, such as style entry,
  imports, and theme configuration.
- v9.1 apply may write only PixelRosetta-managed patch files inside the target
  project, for example `src/styles/pixelrosetta-overrides.css`.
- v9.1 should convert only deterministic low-risk suggestions from the v7
  quality repair plan.
- v9.1 may generate style-entry connection recommendations, but it must not
  automatically modify style entry files. That belongs to v9.3.

## Goals

- Create `pixelrosetta.guarded-repair-plan.json` from
  `pixelrosetta.agent-handoff.json` and
  `pixelrosetta.quality-repair-plan.json`.
- Convert supported v7 repair suggestions into auditable guarded repair actions.
- Support only low-risk CSS patch writes in v9.1.
- Require explicit `acceptedRepairIds` before any target-project write.
- Provide dry-run behavior for apply so agents and humans can inspect what would
  be written before mutation.
- Write only under `projectRoot`, and only to allowlisted PixelRosetta-managed
  patch paths.
- Reject symlink escapes, raw path traversal, non-allowlisted target paths,
  unsafe CSS, deep selectors, dependency installation text, project execution
  text, and destructive command text.
- Preserve v5-v8 backward compatibility.
- Expose the flow through CLI, MCP, public API, TypeScript declarations, README,
  tests, and the agent smoke script.

## Non-Goals

- Running Vite, package managers, browser automation, target-project tests, or
  generated Vue code.
- Installing dependencies.
- Automatically editing business Vue components.
- Automatically editing style entry files, imports, package files, or theme
  configuration.
- Applying component remaps in v9.1.
- Applying project-integration fixes in v9.1.
- Inferring new CSS from screenshots beyond deterministic low-risk v7 repair
  suggestions.
- Accepting arbitrary agent-provided CSS patches in v9.1.
- Guaranteeing visual convergence after repair. v9.1 records what it wrote; it
  does not execute a verification loop.

## Version Roadmap

### v9.1: Low-Risk Style Repair

v9.1 creates and optionally applies guarded CSS patch actions. It is the first
safe repair loop and should be small enough to review end to end.

### v9.2: Component Mapping Repair

v9.2 can consume component-map, adapter-lock, and binding diagnostics to repair
generated Vue SFC component choices or component-map entries. It should remain
explicitly accepted and should not silently rewrite business code.

### v9.3: Project Integration Repair

v9.3 can handle style entry import recommendations, theme configuration, import
source fixes, and other project integration changes. This is intentionally not
part of v9.1 because it touches project wiring rather than an isolated
PixelRosetta-managed patch file.

## Public Interface

### CLI

Create a guarded repair plan:

```bash
node src/cli.js guarded-repair-plan /tmp/pixelrosetta-handoff/pixelrosetta.agent-handoff.json \
  --quality-repair-plan /tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json \
  --project-root /path/to/vue-project \
  --out /tmp/pixelrosetta-v9-repair
```

Apply explicitly accepted repair actions:

```bash
node src/cli.js apply-guarded-repair /tmp/pixelrosetta-v9-repair/pixelrosetta.guarded-repair-plan.json \
  --project-root /path/to/vue-project \
  --accept repair.shared-override-adjustment.1 \
  --dry-run \
  --out /tmp/pixelrosetta-v9-apply
```

For real writes, omit `--dry-run`. The command must still receive one or more
`--accept` values for applyable repair actions.

### MCP

Add `create_guarded_repair_plan`:

```json
{
  "handoffFile": "/tmp/pixelrosetta-handoff/pixelrosetta.agent-handoff.json",
  "qualityRepairPlanFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json",
  "projectRoot": "/path/to/vue-project",
  "outDir": "/tmp/pixelrosetta-v9-repair"
}
```

Add `apply_guarded_repair`:

```json
{
  "guardedRepairPlanFile": "/tmp/pixelrosetta-v9-repair/pixelrosetta.guarded-repair-plan.json",
  "projectRoot": "/path/to/vue-project",
  "acceptedRepairIds": ["repair.shared-override-adjustment.1"],
  "dryRun": true,
  "outDir": "/tmp/pixelrosetta-v9-apply"
}
```

### Programmatic API

Expose:

```ts
createGuardedRepairPlan(options): Promise<CreateGuardedRepairPlanResult>
applyGuardedRepair(options): Promise<ApplyGuardedRepairResult>
```

## Guarded Repair Plan Schema

The plan file is `pixelrosetta.guarded-repair-plan.json`:

```json
{
  "schemaVersion": "pixelrosetta.guarded-repair-plan.v1",
  "createdAt": "1970-01-01T00:00:00.000Z",
  "status": "needs-review",
  "source": {
    "handoffFile": "/tmp/pixelrosetta-handoff/pixelrosetta.agent-handoff.json",
    "qualityRepairPlanFile": "/tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json",
    "handoffHash": "sha256:...",
    "qualityRepairPlanHash": "sha256:..."
  },
  "project": {
    "root": "/path/to/vue-project",
    "fingerprint": "sha256:..."
  },
  "actions": [
    {
      "id": "repair.shared-override-adjustment.1",
      "sourceSuggestionId": "repair.shared-override-adjustment.1",
      "kind": "css-patch-write",
      "risk": "low",
      "requiresAcceptance": true,
      "supported": true,
      "targetPath": "src/styles/pixelrosetta-overrides.css",
      "contentFile": "patches/pixelrosetta-overrides.css",
      "contentHash": "sha256:...",
      "evidence": ["quality.component.overridePolicyRisk"],
      "preflight": {
        "targetHash": null,
        "projectFingerprint": "sha256:..."
      }
    }
  ],
  "recommendations": [
    {
      "id": "recommendation.style-entry-import",
      "kind": "style-entry-review",
      "targetRole": "style-entry",
      "message": "Review whether src/styles/pixelrosetta-overrides.css should be imported by the project style entry.",
      "futureVersion": "v9.3"
    }
  ],
  "diagnostics": []
}
```

## Supported Suggestion Conversion

v9.1 converts only deterministic low-risk v7 suggestions:

- `shared-override-adjustment`
- low-risk `visual-layout-review`

All other v7 suggestion kinds are copied into diagnostics as unsupported in
v9.1 and reserved for v9.2 or v9.3.

The conversion must not use a language model at runtime. It should be a
deterministic data transformation from v7 suggestion fields into a CSS patch
artifact. If the input does not contain enough safe information to produce a CSS
patch, v9.1 should emit a review diagnostic instead of guessing.

## Patch File Policy

v9.1 may generate and apply only allowlisted patch paths:

- `src/styles/pixelrosetta-overrides.css`
- `src/assets/pixelrosetta/pixelrosetta-overrides.css`, if the project already
  uses an assets style convention and future design chooses to support it

The initial implementation should support only
`src/styles/pixelrosetta-overrides.css`.

Patch content rules:

- No `:deep` or `::v-deep`.
- No `@import` of remote URLs.
- No `url(javascript:...)`.
- No package-manager, Vite, shell, Node script, or destructive command text.
- No global reset selectors such as `*`, `html`, or `body`.
- No selectors outside the PixelRosetta namespace unless they are generated from
  a source-traceable PixelRosetta selector.
- No component-library internal selectors.

## Apply Semantics

`applyGuardedRepair` must:

- Load and validate the guarded repair plan.
- Verify `projectRoot` matches the plan project root.
- Reject symlinked `projectRoot`, plan path, `outDir`, content files, and target
  paths.
- Reject raw `..` traversal in supplied paths and plan paths.
- Reject any action not listed in `acceptedRepairIds`.
- Reject unsupported actions even if accepted.
- Preflight every accepted action before writing any file.
- In dry-run mode, write only an apply report under `outDir`.
- In real apply mode, write accepted patch files and an apply report.
- Never write outside `projectRoot`.
- Never write files other than allowlisted PixelRosetta-managed patch files.

The apply report is `pixelrosetta.guarded-repair-apply-report.json`:

```json
{
  "schemaVersion": "pixelrosetta.guarded-repair-apply-report.v1",
  "status": "pass",
  "dryRun": true,
  "applied": [],
  "skipped": [
    {
      "repairId": "repair.shared-override-adjustment.1",
      "reason": "dry-run",
      "path": "/path/to/vue-project/src/styles/pixelrosetta-overrides.css",
      "bytes": 120
    }
  ],
  "diagnostics": []
}
```

## Data Flow

1. The user or agent runs v6 integration pack generation.
2. The user or agent runs v7 quality evaluation to get quality report and
   quality repair plan.
3. The user or agent runs v8 handoff creation.
4. v9.1 reads v8 handoff and v7 repair plan.
5. v9.1 validates all input artifact paths, schemas, hashes, and project root.
6. v9.1 converts supported low-risk suggestions into guarded repair actions and
   writes patch content under `outDir/patches`.
7. The user or agent reviews `pixelrosetta.guarded-repair-plan.json`.
8. The user or agent calls guarded apply with explicit `acceptedRepairIds`.
9. v9.1 preflights all accepted actions and either dry-runs or writes the
   allowlisted project patch file.

## Error Handling

- Missing handoff or repair plan: fail before writing any guarded repair plan.
- Unsupported schema: fail before writing any guarded repair plan.
- Handoff status `blocked`: write a blocked guarded repair plan only if enough
  evidence can be safely loaded; do not produce supported apply actions.
- Missing or unsafe patch content: mark the action unsupported and include a
  diagnostic.
- Unaccepted supported action during apply: fail before writing.
- Accepted unsupported action: fail before writing.
- Symlink/path traversal/escape: fail before writing.
- Preflight target hash mismatch: fail before writing.

## Testing Strategy

- Unit tests for guarded repair plan schema constants and deterministic hashing.
- Unit tests that supported v7 `shared-override-adjustment` suggestions become
  supported CSS patch actions.
- Unit tests that low-risk `visual-layout-review` can become a CSS patch only
  when safe selector and property data exist.
- Unit tests that unsupported suggestions become diagnostics, not writes.
- Unit tests rejecting deep selectors, unsafe commands, package installs, Vite,
  destructive delete text, remote imports, and global reset selectors.
- Unit tests rejecting symlinked handoff, repair plan, project root, target path,
  content file, and outDir.
- Unit tests rejecting raw `..` traversal in supplied and embedded paths.
- Apply tests for missing acceptance, dry-run, accepted real write, unsupported
  accepted action, and preflight hash mismatch.
- CLI tests for `guarded-repair-plan` and `apply-guarded-repair`.
- MCP tests for `create_guarded_repair_plan` and `apply_guarded_repair`.
- Public type tests for v9.1 API declarations.
- README tests documenting v9.1 guarded flow and v9.2/v9.3 roadmap.
- Smoke extension that creates a v8 handoff, creates a v9.1 guarded repair plan,
  and dry-runs apply without mutating the target project.

## Success Criteria

- A downstream agent can turn a v8 handoff plus v7 repair plan into a stable,
  auditable guarded repair plan without executing the target project.
- No target-project file is written unless its repair id is explicitly accepted.
- v9.1 real apply can write only the allowlisted PixelRosetta-managed CSS patch
  file under `projectRoot`.
- v9.1 records style-entry import as a recommendation for v9.3, not as an
  automatically applied project edit.
- Unsupported repair kinds remain visible and are routed to v9.2 or v9.3 rather
  than silently ignored.
- Existing v5-v8 CLI, MCP, and programmatic flows remain backward compatible.

## Future Work

- v9.2 component mapping repair should consume component-map and adapter-lock
  evidence to propose safe generated Vue/component-map updates.
- v9.3 project integration repair should handle style entry imports, theme
  configuration, import source fixes, and other explicitly accepted project
  wiring changes.
- A later v9.x release may allow agent-authored CSS patches, but only with a
  dedicated validator and clear provenance.
- A later v9.x release may optionally run a visual verification loop, but only
  when the target project explicitly opts into execution.
