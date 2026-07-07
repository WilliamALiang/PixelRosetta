# PixelRosetta v17 Quality Signal Calibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:test-driven-development for code changes. Keep the write scope limited to quality signal calibration and verification docs.

**Goal:** Reduce misleading quality warnings after v16 by distinguishing actionable component failures from primitive DOM rendering, and by scoring repeated review-only theme actions as one review category instead of multiple independent project risks.

**Architecture:** Preserve all diagnostics needed for human review. Change only scoring and warning emission where the previous signal was misleading:

- No-candidate primitive fallbacks (`text`, `image`, `icon`, `container`) are valid DOM rendering, not component-library mapping failures.
- `button`, `card`, and other component-like roles still produce `lowConfidenceBinding` / `domFallbackUsed` warnings when they fallback.
- Repeated review-only write actions remain visible as warnings, but repeated actions in the same category only apply one project-integration score penalty.

**Tech Stack:** Node.js ESM, `node:test`, quality evaluator, project integration evaluator, existing smoke agent.

## Global Constraints

- Do not hide block diagnostics.
- Do not remove review-only theme diagnostics from reports.
- Do not change guarded apply permissions.
- Do not change component binding protocol shape in this phase.
- Do not commit or include `docs/公司app.sketch`; it remains a local real-file smoke input only.

---

### Task 1: Treat Primitive No-Candidate Fallbacks As Non-Actionable

**Files:**
- Modify: `tests/quality.test.js`
- Modify: `src/codegen/quality/component-mapping.js`

**Interfaces:**
- Consumes: component binding decisions with fallback bindings and empty candidate lists.
- Produces: no component-remap diagnostics for primitive no-candidate fallbacks, while preserving diagnostics for component-like role fallbacks.

- [x] **Step 1: Add failing primitive fallback test**

Added coverage where `icon` and `text` no-candidate DOM fallbacks do not produce `quality.component.lowConfidenceBinding` or `quality.component.domFallbackUsed`, while `button` still does.

- [x] **Step 2: Verify red**

Ran:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "no-candidate primitive"
```

Expected and observed before implementation: FAIL because all fallbacks were treated as actionable component failures.

- [x] **Step 3: Implement primitive fallback classification**

Updated component mapping quality evaluation to classify no-candidate fallback decisions for `container`, `icon`, `image`, and `text` as primitive rendering. Candidate-bearing or component-role fallbacks still warn.

- [x] **Step 4: Verify green**

Ran:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "no-candidate primitive"
```

Observed: PASS.

---

### Task 2: Cap Repeated Review-Only Action Score Penalties

**Files:**
- Modify: `tests/quality.test.js`
- Modify: `src/codegen/quality/project-integration.js`

**Interfaces:**
- Consumes: repeated `quality.project.unsupportedWriteAction` diagnostics for review-only theme/integration actions.
- Produces: all review diagnostics remain present, but scoring only applies one warning penalty for the category.

- [x] **Step 1: Add failing repeated review-only action test**

Added coverage with three review-only theme actions and asserted all diagnostics remain visible while the project-integration score stays above the quality threshold.

- [x] **Step 2: Verify red**

Ran:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "caps repeated review-only"
```

Expected and observed before implementation: FAIL because repeated review-only actions over-penalized the score and duplicate diagnostics could appear.

- [x] **Step 3: Implement duplicate suppression and category penalty cap**

Updated project integration evaluation to avoid duplicating unsupported action diagnostics already emitted by integration validation, and to apply one score penalty for repeated review-only unsupported write actions.

- [x] **Step 4: Verify green**

Ran:

```bash
pnpm exec node --test tests/quality.test.js --test-name-pattern "caps repeated review-only"
```

Observed: PASS.

---

### Task 3: Agent Smoke And Production Readiness Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-07-07-pixelrosetta-v17-quality-signal-calibration.md`

**Interfaces:**
- Consumes: `pnpm run smoke:agent`.
- Produces: clearer production readiness signal.

- [x] **Step 1: Run agent smoke**

Ran:

```bash
pnpm run smoke:agent
```

Observed:

- `qualityGate.status: "warn"`
- `qualityGate.score: 0.97`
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

- Observed `pnpm test`: 422 tests, 422 pass, 0 fail.
- Observed `node scripts/smoke-corpus.mjs`: `ok: true`, `gateStatus: "pass"`, 2 cases passed.
- Observed `git diff --check HEAD`: exit 0.

- [x] **Step 3: Mark this plan complete**

Update this file after full verification.

## Production Readiness After v17

v17 makes the quality score reflect real remaining risk more accurately:

- Component mapping quality can pass when only primitive DOM rendering remains.
- Repeated theme review actions keep handoff in `needs-review`, but no longer make the quality score look near failing.
- The system remains controlled-production/RC ready, not fully unattended production, because review-only project integration actions still require explicit human acceptance before guarded apply.
