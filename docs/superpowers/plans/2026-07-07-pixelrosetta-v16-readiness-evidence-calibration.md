# PixelRosetta v16 Readiness Evidence Calibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:test-driven-development for code changes. Keep the write scope limited to readiness evidence wiring, macOS path canonicalization, Page Spec schema acceptance, and verification docs.

**Goal:** Move the agent readiness smoke from false blocked states to a truthful `needs-review` state by wiring high-fidelity evidence into quality/handoff checks and removing macOS temp path alias false positives.

**Architecture:** Preserve the guarded production model. `smoke:agent` should produce Page Spec, screenshots, diff report, Visual Evidence, quality report, handoff, review report, guarded repair, and guarded dry-run artifacts. Quality may remain `warn` for real component-mapping or review-only action issues, but missing evidence and `/var` alias false positives must not block handoff.

**Tech Stack:** Node.js ESM, `node:test`, existing MCP smoke script, quality evaluator, handoff evidence loader, integration plan validator.

## Global Constraints

- Do not broaden target-project write permissions.
- Do not install dependencies.
- Do not push commits unless explicitly requested.
- Do not commit or include `docs/公司app.sketch`; it remains a local real-file smoke input only.
- Keep remaining production warnings visible when they are real review risks.

---

### Task 1: Thread High-Fidelity Evidence Through Agent Smoke

**Files:**
- Modify: `scripts/smoke-agent.mjs`
- Modify: `tests/quality.test.js`

**Interfaces:**
- Consumes: preview Page Spec path, expected/actual screenshots, compare result, diff PNG.
- Produces: `pixelrosetta.diff-report.json`, `pixelrosetta.visual-evidence.json`, quality input `visualEvidenceFile`, and handoff input `visualEvidenceFile`.

- [x] **Step 1: Add failing smoke evidence-chain test**

Added a static smoke-script regression test requiring `evaluate_integration_quality` and `create_agent_handoff` to receive Page Spec, screenshot, and Visual Evidence inputs.

- [x] **Step 2: Verify red**

Ran:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "smoke script threads high-fidelity evidence"
```

Expected and observed: FAIL before implementation because the smoke script did not pass high-fidelity evidence paths.

- [x] **Step 3: Implement evidence wiring**

Updated `scripts/smoke-agent.mjs` to write a diff report JSON, build Visual Evidence from screenshots/diff artifacts, pass Page Spec and Visual Evidence into quality evaluation, and pass the same evidence into handoff creation.

- [x] **Step 4: Verify green**

Ran:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "smoke script threads high-fidelity evidence"
```

Observed: PASS.

---

### Task 2: Canonicalize Integration Plan Project Roots

**Files:**
- Modify: `tests/integration-pack.test.js`
- Modify: `src/codegen/integration/validate.js`

**Interfaces:**
- Consumes: plan root and requested project root that may differ as `/var/...` vs `/private/var/...`.
- Produces: canonical comparison using `realpath` fallback to `resolve`.

- [x] **Step 1: Add failing macOS alias test**

Added coverage showing a plan root under `/var/...` and requested project root under `/private/var/...` should not emit `integration.projectRootMismatch`.

- [x] **Step 2: Verify red**

Ran:

```bash
pnpm exec node --test tests/integration-pack.test.js --test-name-pattern "macOS temp root aliases"
```

Expected and observed: FAIL before implementation.

- [x] **Step 3: Implement canonical root comparison**

Updated `validateIntegrationPlan()` to compare canonical paths with `realpath()` where possible.

- [x] **Step 4: Verify green**

Ran:

```bash
pnpm exec node --test tests/integration-pack.test.js --test-name-pattern "macOS temp root aliases"
```

Observed: PASS.

---

### Task 3: Canonicalize Handoff Evidence And Page Spec Schema Acceptance

**Files:**
- Modify: `tests/handoff.test.js`
- Modify: `src/codegen/handoff/evidence.js`

**Interfaces:**
- Consumes: handoff project root, plan project root, optional Page Spec artifact.
- Produces: no false `handoff.projectRoot.mismatch` for macOS temp aliases, and ready Page Spec artifacts for current schema version `"1.0.0"`.

- [x] **Step 1: Add failing handoff tests**

Added tests for macOS temp root aliases and current Page Spec schema version artifacts.

- [x] **Step 2: Verify red**

Ran:

```bash
pnpm exec node --test tests/handoff.test.js --test-name-pattern "macOS temp root aliases|current Page Spec schema"
```

Expected and observed: FAIL before implementation.

- [x] **Step 3: Implement handoff evidence calibration**

Updated handoff evidence loading to compare canonical project roots and accept both legacy `pixelrosetta.page-spec.v1` and current `"1.0.0"` Page Spec schema values.

- [x] **Step 4: Verify green**

Ran:

```bash
pnpm exec node --test tests/handoff.test.js --test-name-pattern "macOS temp root aliases|current Page Spec schema"
```

Observed: PASS.

---

### Task 4: Agent Smoke Outcome Calibration

**Files:**
- Modify: `scripts/smoke-agent.mjs`
- Modify: `docs/superpowers/plans/2026-07-07-pixelrosetta-v16-readiness-evidence-calibration.md`
- Modify: `docs/superpowers/plans/2026-07-07-pixelrosetta-plan-status-calibration.md`

**Interfaces:**
- Consumes: `pnpm run smoke:agent`.
- Produces: smoke JSON where high fidelity is not degraded and handoff is not blocked by false evidence/path issues.

- [x] **Step 1: Run agent smoke after fixes**

Ran:

```bash
pnpm run smoke:agent
```

Observed:

- `visualEvidence.status: "available"`
- `qualityGate.status: "warn"`
- `qualityGate.highFidelity.degraded: false`
- `agentHandoff.status: "needs-review"`
- `guardedRepair.dryRunStatus: "pass"`

- [x] **Step 2: Run full verification**

Run:

```bash
pnpm test
node scripts/smoke-corpus.mjs
git diff --check HEAD
```

Expected: all exit 0.

- Observed `pnpm test`: 420 tests, 420 pass, 0 fail.
- Observed `node scripts/smoke-corpus.mjs`: `ok: true`, `gateStatus: "pass"`, 2 cases passed.
- Observed `git diff --check HEAD`: exit 0.
- Observed real local Sketch smoke with `docs/公司app.sketch`: Vue component generation exited 0 with `generationDiagnostics: 0`, `bindingSummary.total: 396`, `libraryComponentCount: 5`, and `fallbackCount: 391`.

- [x] **Step 3: Mark this plan complete**

Update this file and status calibration notes after full verification.

## Production Readiness After v16

v16 removes false blocked readiness states from missing high-fidelity evidence and macOS temp root aliases. The current production posture is:

- OK for controlled production/RC agent use with guarded apply and human review.
- Not yet fully unattended production, because quality can still be `warn` for low-confidence component mapping, DOM fallbacks, and review-only theme actions.
