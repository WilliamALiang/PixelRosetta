# PixelRosetta Plan Status Calibration

**Date:** 2026-07-07

**Purpose:** Explain why historical implementation plans still contain unchecked boxes, using current source code, tests, CLI/MCP surfaces, and smoke commands as evidence. This document does not mark old process checkboxes as complete unless their outcomes can be verified from the repository state.

## Scope

The audit found 9 historical plan files with real unchecked checkbox lines:

| Plan | Unchecked Boxes | Calibration |
| --- | ---: | --- |
| `2026-06-29-pixelrosetta-v5-vue-component-binding.md` | 66 | Implementation outcome present; plan checklist stale |
| `2026-06-30-pixelrosetta-v5-1-project-aware-binding.md` | 48 | Implementation outcome present; plan checklist stale |
| `2026-07-01-pixelrosetta-v6-project-integration-pack.md` | 51 | Implementation outcome present; plan checklist stale |
| `2026-07-03-pixelrosetta-v7-quality-gate-repair-plan.md` | 41 | Implementation outcome present; plan checklist stale |
| `2026-07-04-pixelrosetta-v8-agent-readiness-pack.md` | 49 | Implementation outcome present; plan checklist stale |
| `2026-07-05-pixelrosetta-v9-1-guarded-repair-loop.md` | 42 | Implementation outcome present; plan checklist stale |
| `2026-07-05-pixelrosetta-v9-2-component-map-repair.md` | 26 | Implementation outcome present; plan checklist stale |
| `2026-07-06-pixelrosetta-v11-0-real-case-benchmark-corpus.md` | 15 | Implementation outcome present; plan checklist stale |
| `2026-07-06-pixelrosetta-v11-1-adapter-sdk-v3-registry.md` | 9 | Implementation outcome present; plan checklist stale |

The unchecked boxes are not evidence that these features are absent from the codebase. They are stale execution checklists. Several boxes describe historical process actions such as "verify RED" or "commit"; those cannot be proven from current source alone unless the original run logs or commit mapping are retained. The implemented outcomes are verifiable and are listed below.

## Verification Commands

Commands run for this calibration:

```bash
node --test tests/codegen-shared.test.js tests/vue-codegen.test.js tests/component-binding.test.js tests/project-aware-binding.test.js tests/integration-pack.test.js tests/quality.test.js tests/handoff.test.js tests/adapter-validation.test.js tests/guarded-repair.test.js tests/guarded-repair-component-map.test.js tests/corpus.test.js tests/adapter-sdk-v3.test.js tests/cli.test.js tests/mcp.test.js tests/agent-api.test.js
node scripts/smoke-corpus.mjs
pnpm run smoke:agent
```

Observed results:

- Current full suite after v19 Ant Design Vue theme source repair: 426 tests, 426 pass, 0 fail.
- Corpus smoke: `ok: true`, `gateStatus: "pass"`, 2 cases passed.
- Agent smoke after v17 quality signal calibration: `ok: true`; it produced integration-pack, quality, handoff, review, guarded-repair, and dry-run guarded-apply artifacts. Current expected smoke posture is `qualityGate.status: "warn"` with score above threshold (`0.97` in the v17 run), `qualityGate.highFidelity.degraded: false`, `agentHandoff.status: "needs-review"`, and guarded apply dry-run pass. A blocked handoff is no longer expected for the normal smoke path.
- v18 theme source repair policy: targeted project-integration guarded repair tests pass, CLI/MCP guarded repair surfaces pass, and `pnpm run smoke:agent` writes `theme-css-write.targetPath = "src/styles/vant.css"` when the project context already contains `src/styles/vant.css`. In that case, `pixelrosetta-theme.css` style-entry import is superseded rather than accepted.
- v19 Ant Design Vue theme source repair: project scanning detects static `src/theme/antd.ts` token sources, theme compiler guarded suggestions emit `themeTokens`, and guarded repair writes token updates back to `src/theme/antd.ts` when that source is present.

## Per-Plan Calibration

### v5 Vue Component Binding

Plan: `docs/superpowers/plans/2026-06-29-pixelrosetta-v5-vue-component-binding.md`

Unchecked cause: stale plan checklist. The Vue/component-binding implementation is present.

Code evidence:

- Shared codegen utilities: `src/codegen/shared.js`
- Vue generator: `src/codegen/vue.js`
- Component binding protocol and semantic extraction: `src/codegen/binding/protocol.js`, `src/codegen/binding/semantic.js`
- Built-in adapters and theme logic: `src/codegen/binding/adapters/ant-design-vue.js`, `src/codegen/binding/adapters/vant.js`, `src/codegen/binding/theme.js`
- Binding engine, style policy, and slots: `src/codegen/binding/engine.js`, `src/codegen/binding/style-policy.js`, `src/codegen/binding/slots.js`
- CLI/MCP Vue target paths are covered through `src/cli.js` and `src/mcp/tools.js`

Test evidence:

- `tests/codegen-shared.test.js`
- `tests/vue-codegen.test.js`
- `tests/component-binding.test.js`
- `tests/cli.test.js`
- `tests/mcp.test.js`

### v5.1 Project-Aware Binding

Plan: `docs/superpowers/plans/2026-06-30-pixelrosetta-v5-1-project-aware-binding.md`

Unchecked cause: stale plan checklist. The project-aware binding outcome is present.

Code evidence:

- Read-only Vue project scanner: `src/codegen/binding/project-scan.js`
- Project-local adapter builder: `src/codegen/binding/project-adapter.js`
- Theme and shared override patch reports: `src/codegen/binding/patch-plan.js`, `src/codegen/binding/theme-compiler.js`
- Vue projectRoot orchestration: `src/codegen/vue.js`
- CLI/MCP projectRoot pass-through: `src/cli.js`, `src/mcp/tools.js`

Test evidence:

- `tests/project-aware-binding.test.js`
- `tests/vue-codegen.test.js`
- `tests/cli.test.js`
- `tests/mcp.test.js`

### v6 Project Integration Pack

Plan: `docs/superpowers/plans/2026-07-01-pixelrosetta-v6-project-integration-pack.md`

Unchecked cause: stale plan checklist. The integration-pack outcome is present.

Code evidence:

- Adapter SDK v2: `src/codegen/binding/adapter-sdk-v2.js`
- Component map and binding memory: `src/codegen/integration/component-map.js`
- Integration pack writer and validator: `src/codegen/integration/pack.js`, `src/codegen/integration/validate.js`
- Guarded apply for integration plans: `src/codegen/integration/apply.js`
- Vue generation emits integration-pack artifacts through `src/codegen/vue.js`
- CLI/MCP apply-plan surfaces: `src/cli.js`, `src/mcp/tools.js`

Test evidence:

- `tests/integration-pack.test.js`
- `tests/vue-codegen.test.js`
- `tests/cli.test.js`
- `tests/mcp.test.js`
- `pnpm run smoke:agent` verified integration-pack disk artifacts and validation status.

### v7 Quality Gate And Repair Plan

Plan: `docs/superpowers/plans/2026-07-03-pixelrosetta-v7-quality-gate-repair-plan.md`

Unchecked cause: stale plan checklist. The quality gate and repair-plan outcome is present.

Code evidence:

- Quality schema and artifact writer: `src/codegen/quality/schema.js`
- Evidence loading and project integration checks: `src/codegen/quality/evidence.js`, `src/codegen/quality/project-integration.js`
- Component mapping evaluator and repair plan builder: `src/codegen/quality/component-mapping.js`, `src/codegen/quality/repair-plan.js`
- Visual evaluator and top-level API: `src/codegen/quality/visual.js`, `src/codegen/quality/evaluate.js`
- CLI/MCP quality surfaces: `src/cli.js`, `src/mcp/tools.js`

Test evidence:

- `tests/quality.test.js`
- `tests/cli.test.js`
- `tests/mcp.test.js`
- `pnpm run smoke:agent` wrote `pixelrosetta.quality-report.json` and `pixelrosetta.quality-repair-plan.json`.

### v8 Agent Readiness Pack

Plan: `docs/superpowers/plans/2026-07-04-pixelrosetta-v8-agent-readiness-pack.md`

Unchecked cause: stale plan checklist. The agent readiness and handoff outcome is present.

Code evidence:

- Shared artifact safety and hashing: `src/codegen/artifacts.js`
- Handoff schema and evidence loading: `src/codegen/handoff/schema.js`, `src/codegen/handoff/evidence.js`
- Visual evidence protocol: `src/codegen/handoff/visual-evidence.js`
- Agent handoff builder: `src/codegen/handoff/create.js`
- Adapter validation kit: `src/codegen/adapters/fixtures.js`, `src/codegen/adapters/validate.js`
- CLI/MCP handoff and validation surfaces: `src/cli.js`, `src/mcp/tools.js`

Test evidence:

- `tests/artifacts.test.js`
- `tests/handoff.test.js`
- `tests/adapter-validation.test.js`
- `tests/quality.test.js`
- `tests/cli.test.js`
- `tests/mcp.test.js`
- `pnpm run smoke:agent` wrote handoff and visual-evidence artifacts.

### v9.1 Guarded Repair Loop

Plan: `docs/superpowers/plans/2026-07-05-pixelrosetta-v9-1-guarded-repair-loop.md`

Unchecked cause: stale plan checklist. The guarded repair loop outcome is present.

Code evidence:

- Guarded repair schema and safety: `src/codegen/guarded-repair/schema.js`
- Guarded repair evidence loading: `src/codegen/guarded-repair/evidence.js`
- Guarded repair plan creation: `src/codegen/guarded-repair/create.js`
- Accepted-id guarded apply: `src/codegen/guarded-repair/apply.js`
- CLI/MCP guarded repair surfaces: `src/cli.js`, `src/mcp/tools.js`

Test evidence:

- `tests/guarded-repair.test.js`
- `tests/cli.test.js`
- `tests/mcp.test.js`
- `tests/vue-codegen.test.js` includes public type coverage.
- `pnpm run smoke:agent` created a guarded repair plan and dry-run apply report.

### v9.2 Component Map Repair

Plan: `docs/superpowers/plans/2026-07-05-pixelrosetta-v9-2-component-map-repair.md`

Unchecked cause: stale plan checklist. The component-map guarded repair outcome is present.

Code evidence:

- Component-map repair patch schema and patch application: `src/codegen/guarded-repair/component-map.js`
- Optional component-map evidence loading: `src/codegen/guarded-repair/evidence.js`
- Component-map repair actions in plan creation: `src/codegen/guarded-repair/create.js`
- Accepted apply support: `src/codegen/guarded-repair/apply.js`
- CLI/MCP surface remains the guarded repair plan/apply flow: `src/cli.js`, `src/mcp/tools.js`

Test evidence:

- `tests/guarded-repair-component-map.test.js`
- `tests/guarded-repair.test.js`
- `tests/cli.test.js`
- `pnpm run smoke:agent` produced `repair.component-map.*` accepted ids and dry-run apply status.

### v18 Theme Source Repair Policy

Plan: `docs/superpowers/plans/2026-07-07-pixelrosetta-v18-theme-source-repair-policy.md`

Current status: complete. This is not one of the historical unchecked plans, but it updates the current production-readiness calibration after the user's theme override clarification.

Code evidence:

- Theme-source-first action selection: `src/codegen/guarded-repair/project-integration.js`
- Source-file patch aggregation: `src/codegen/guarded-repair/create.js`
- Accepted apply allowlist for existing theme sources: `src/codegen/guarded-repair/apply.js`

Test evidence:

- `tests/guarded-repair-project-integration.test.js` includes the `src/styles/vant.css` source-theme supersession case.
- `tests/theme-guarded-suggestions.test.js`
- `tests/cli.test.js`
- `tests/mcp.test.js`
- `pnpm run smoke:agent` confirmed `repair.project-integration.theme-token-adjustment.*` targets `src/styles/vant.css` and no longer accepts a `pixelrosetta-theme.css` style-entry import when that source exists.

### v19 Ant Design Vue Theme Source Repair

Plan: `docs/superpowers/plans/2026-07-07-pixelrosetta-v19-antdv-theme-source-repair.md`

Current status: complete. This extends v18 from Vant CSS variable sources to Ant Design Vue TS/JS token sources.

Code evidence:

- AntD theme source scanning: `src/codegen/binding/project-scan.js`
- Token guarded suggestion conversion: `src/codegen/guarded-repair/theme-suggestions.js`
- Token-source repair selection and patching: `src/codegen/guarded-repair/project-integration.js`
- Source-file patch aggregation: `src/codegen/guarded-repair/create.js`

Test evidence:

- `tests/project-aware-binding.test.js` detects `src/theme/antd.ts` and feeds it into effective AntD theme resolution.
- `tests/theme-guarded-suggestions.test.js` converts `theme.token.colorPrimary` into guarded `themeTokens`.
- `tests/guarded-repair-project-integration.test.js` writes guarded AntD token repairs to `src/theme/antd.ts`.
- `pnpm test` reported 426 tests passing.
- `pnpm run smoke:agent` and `node scripts/smoke-corpus.mjs` passed after the v19 change.

### v11.0 Real Case Benchmark Corpus

Plan: `docs/superpowers/plans/2026-07-06-pixelrosetta-v11-0-real-case-benchmark-corpus.md`

Unchecked cause: stale plan checklist. The local benchmark corpus outcome is present.

Code evidence:

- Corpus loader and runner: `src/evaluation/corpus.js`
- Smoke script: `scripts/smoke-corpus.mjs`
- Public docs: `README.md`

Test evidence:

- `tests/corpus.test.js`
- `node scripts/smoke-corpus.mjs` returned `ok: true`, `gateStatus: "pass"`, `caseCount: 2`, `passCount: 2`.

### v11.1 Adapter SDK v3 Registry

Plan: `docs/superpowers/plans/2026-07-06-pixelrosetta-v11-1-adapter-sdk-v3-registry.md`

Unchecked cause: stale plan checklist. The Adapter SDK v3 registry outcome is present.

Code evidence:

- SDK v3 normalizer, validator, and registry summary: `src/codegen/binding/adapter-sdk-v3.js`
- v3 conformance and authoring depend on the registry layer: `src/codegen/binding/conformance.js`, `src/codegen/binding/adapter-authoring.js`
- Public API export path: `src/agent-api.js`
- Public types: `src/types.d.ts`
- README v11.1 documentation: `README.md`

Test evidence:

- `tests/adapter-sdk-v3.test.js`
- `tests/agent-api.test.js`
- `tests/adapter-conformance.test.js`
- `tests/adapter-authoring.test.js`

## Conclusion

Based on current code and verification commands, the unchecked boxes in the 9 audited historical plans are not current implementation gaps. They are stale execution checklists. The correct action is to keep the original plans as historical implementation drafts and use this calibration file as the current status source.

Do not mechanically change all old checkboxes to `[x]`: many unchecked items are historical process assertions, especially "verify RED" and "commit", which are not fully recoverable from current code state. If old files need cleanup, update them with a short "Superseded by status calibration" note instead of pretending every process checkbox was independently observed.
