# PixelRosetta v10.2 Theme Style Strategy Resolver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make theme-first style resolution explicit by producing machine-readable strategy evidence for theme tokens, CSS variables, shared overrides, and manual-review styling gaps.

**Architecture:** Add a focused `style-strategy` resolver beside the existing binding theme/style modules. The resolver consumes existing binding decisions, theme delta results, and style-resolution output; it does not execute target project code or add new guarded write classes. Vue component generation writes a report artifact and smoke summary, while existing theme patch and shared override plans remain the only project-integration proposals.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing PixelRosetta Vue component binding pipeline, no runtime network access, no dependency installation, no target-project execution.

## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.2 theme-first style strategy resolver with structured style
decisions, reduced wrapper overrides when theme deltas cover visual properties,
Vue `style-strategy-report.json`, README documentation, and smoke summary
output.

Verification completed:

- `pnpm exec node --test tests/component-binding.test.js tests/project-aware-binding.test.js tests/vue-codegen.test.js` passed.
- `pnpm exec node scripts/smoke-agent.mjs` passed with `styleStrategyReport: true`.
- `pnpm test` passed with 333 tests.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, validators, smoke, style strategy code, and existing guarded safety code.

## Global Constraints

- v10.2 must not expand target-project write scope.
- v10.2 must not edit business Vue components, generated Vue SFCs outside PixelRosetta output, `package.json`, lockfiles, route files, store files, Vite config, or project build config.
- v10.2 must not install dependencies, run package managers, run Vite, or execute target project code.
- v10.2 may propose existing guarded `theme-css-write` or shared override evidence, but must not add a new target-project write class.
- Existing v5-v10.1 CLI, MCP, programmatic flows, and integration-pack required artifacts remain backward compatible.

---

## File Structure

- Create `src/codegen/binding/style-strategy.js`: style strategy schema, per-decision resolver, and report builder.
- Modify `src/codegen/binding/style-policy.js`: record theme-covered visual properties so shared wrapper overrides are skipped when a theme token or CSS variable can solve the visual drift.
- Modify `src/codegen/binding/engine.js`: attach `styleStrategy` to successful binding decisions.
- Modify `src/codegen/binding/patch-plan.js`: use `styleStrategy` metadata in shared override/rejection reasons.
- Modify `src/codegen/vue.js`: write `style-strategy-report.json` for Vue component profile and include it in integration-pack generated files.
- Modify `scripts/smoke-agent.mjs`: expose style-strategy report presence in smoke output.
- Modify `tests/component-binding.test.js`, `tests/project-aware-binding.test.js`, and `tests/vue-codegen.test.js`: focused coverage for resolver, style-policy reduction, artifact output, docs, and smoke fields.
- Modify `README.md`: document v10.2 behavior and safety boundary.
- Modify this plan: implementation status and completed checkboxes.

---

### Task 1: Style Strategy Resolver

**Files:**
- Create: `src/codegen/binding/style-strategy.js`
- Modify: `tests/component-binding.test.js`

**Interfaces:**
- Consumes:
  - `decision.selected.library`
  - `decision.selected.component`
  - `decision.selected.stylePolicy`
  - `decision.semanticNode.sourceLayerIds`
  - `decision.styleResolution.themeTokensApplied`
  - `decision.styleResolution.cssVarsApplied`
  - `decision.styleResolution.wrapperStyle`
  - `decision.styleResolution.ignored`
  - `themeResults[library].themeDelta`
- Produces:
  - `STYLE_STRATEGY_SCHEMA_VERSION`
  - `resolveStyleStrategyForDecision({ decision, themeResult }): { library, component, themeFirst, decisions, summary, status }`
  - `buildStyleStrategyReport({ bindingReport, themeResults }): { schemaVersion, entries, summary }`

- [x] **Step 1: Write failing resolver tests**

Add to `tests/component-binding.test.js` imports:

```js
import {
  STYLE_STRATEGY_SCHEMA_VERSION,
  buildStyleStrategyReport,
  resolveStyleStrategyForDecision
} from '../src/codegen/binding/style-strategy.js';
```

Add this test after the existing style-policy test:

```js
test('style strategy resolver classifies theme, shared override, and manual review decisions', () => {
  const decision = {
    selected: {
      library: 'vant',
      component: 'VanButton',
      stylePolicy: { mode: 'theme-first', allowSharedOverride: true, allowComponentOverride: false }
    },
    semanticNode: { sourceLayerIds: ['primary-submit'] },
    styleResolution: {
      themeTokensApplied: {},
      cssVarsApplied: { '--van-primary-color': '#2563eb' },
      wrapperStyle: { width: '168px' },
      ignored: ['internal-padding']
    }
  };
  const strategy = resolveStyleStrategyForDecision({
    decision,
    themeResult: {
      themeDelta: {
        primaryColor: {
          current: '#1989fa',
          target: '#2563eb',
          strategy: 'css-var',
          variable: '--van-primary-color'
        }
      }
    }
  });

  assert.equal(strategy.themeFirst, true);
  assert.deepEqual(strategy.decisions.map((item) => item.strategy), ['css-var', 'shared-override', 'manual-review']);
  assert.equal(strategy.decisions[0].property, 'primaryColor');
  assert.equal(strategy.decisions[0].target, '#2563eb');
  assert.ok(strategy.decisions[0].reasons.includes('theme-first.css-var'));
  assert.ok(strategy.decisions[1].reasons.includes('stylePolicy.allowSharedOverride'));
  assert.ok(strategy.decisions[2].reasons.includes('stylePolicy.manualReview'));
  assert.equal(strategy.summary.cssVarCount, 1);
  assert.equal(strategy.summary.sharedOverrideCount, 1);
  assert.equal(strategy.summary.manualReviewCount, 1);
  assert.equal(strategy.status, 'needs-review');
});

test('style strategy report summarizes non-fallback binding decisions', () => {
  const report = buildStyleStrategyReport({
    bindingReport: {
      decisions: [
        {
          fallback: false,
          selected: { library: 'ant-design-vue', component: 'AButton', stylePolicy: { mode: 'theme-first' } },
          semanticNode: { sourceLayerIds: ['primary-submit'] },
          styleResolution: {
            themeTokensApplied: { controlHeight: 28 },
            cssVarsApplied: {},
            wrapperStyle: {},
            ignored: []
          }
        },
        {
          fallback: true,
          selected: null,
          styleResolution: null
        }
      ]
    },
    themeResults: {
      'ant-design-vue': {
        themeDelta: {
          controlHeight: { current: 32, target: 28, strategy: 'theme-token', path: 'theme.token.controlHeight' }
        }
      }
    }
  });

  assert.equal(report.schemaVersion, STYLE_STRATEGY_SCHEMA_VERSION);
  assert.equal(report.entries.length, 1);
  assert.equal(report.summary.themeTokenCount, 1);
  assert.equal(report.summary.totalEntries, 1);
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/binding/style-strategy.js`.

- [x] **Step 3: Implement resolver**

Create `src/codegen/binding/style-strategy.js`:

```js
export const STYLE_STRATEGY_SCHEMA_VERSION = 'pixelrosetta.style-strategy.v1';

function stylePolicyThemeFirst(policy = {}) {
  return policy.themeFirst === true || policy.mode === 'theme-first' || policy.mode === undefined;
}

function baseDecision({ decision, property, strategy, current = undefined, target = undefined, path = null, reasons = [] }) {
  return {
    property,
    strategy,
    current,
    target,
    path,
    sourceLayerIds: decision.semanticNode?.sourceLayerIds ?? [],
    reasons
  };
}

function themeDecision({ decision, property, delta, themeFirst }) {
  const strategy = delta.strategy === 'css-var' ? 'css-var' : 'theme-token';
  return baseDecision({
    decision,
    property,
    strategy,
    current: delta.current,
    target: delta.target,
    path: delta.path ?? delta.variable ?? null,
    reasons: [
      themeFirst ? `theme-first.${strategy}` : `theme.${strategy}`,
      delta.strategy === 'css-var' ? `css-var.${delta.variable}` : `theme-token.${delta.path}`
    ].filter(Boolean)
  });
}

function sharedOverrideDecision({ decision, property, value }) {
  return baseDecision({
    decision,
    property,
    strategy: 'shared-override',
    target: value,
    reasons: ['theme.unavailable', 'stylePolicy.allowSharedOverride']
  });
}

function manualReviewDecision({ decision, property }) {
  return baseDecision({
    decision,
    property,
    strategy: 'manual-review',
    reasons: ['stylePolicy.manualReview', `stylePolicy.blocked.${property}`]
  });
}

function summarize(decisions = []) {
  return {
    themeTokenCount: decisions.filter((decision) => decision.strategy === 'theme-token').length,
    cssVarCount: decisions.filter((decision) => decision.strategy === 'css-var').length,
    sharedOverrideCount: decisions.filter((decision) => decision.strategy === 'shared-override').length,
    manualReviewCount: decisions.filter((decision) => decision.strategy === 'manual-review').length
  };
}

function statusFor(summary) {
  if (summary.manualReviewCount > 0) {
    return 'needs-review';
  }
  if (summary.sharedOverrideCount > 0) {
    return 'warn';
  }
  return 'pass';
}

export function resolveStyleStrategyForDecision({ decision = {}, themeResult = {} } = {}) {
  const themeFirst = stylePolicyThemeFirst(decision.selected?.stylePolicy ?? {});
  const decisions = [
    ...Object.entries(themeResult.themeDelta ?? {}).map(([property, delta]) => (
      themeDecision({ decision, property, delta, themeFirst })
    )),
    ...Object.entries(decision.styleResolution?.wrapperStyle ?? {}).map(([property, value]) => (
      sharedOverrideDecision({ decision, property, value })
    )),
    ...(decision.styleResolution?.ignored ?? []).map((property) => (
      manualReviewDecision({ decision, property })
    ))
  ];
  const summary = summarize(decisions);

  return {
    library: decision.selected?.library ?? null,
    component: decision.selected?.component ?? null,
    themeFirst,
    decisions,
    summary,
    status: statusFor(summary)
  };
}

export function buildStyleStrategyReport({ bindingReport = {}, themeResults = {} } = {}) {
  const entries = (bindingReport.decisions ?? [])
    .filter((decision) => !decision.fallback && decision.selected?.library && decision.styleResolution)
    .map((decision) => resolveStyleStrategyForDecision({
      decision,
      themeResult: themeResults[decision.selected.library] ?? {}
    }));
  const summary = entries.reduce((totals, entry) => ({
    totalEntries: totals.totalEntries + 1,
    themeTokenCount: totals.themeTokenCount + entry.summary.themeTokenCount,
    cssVarCount: totals.cssVarCount + entry.summary.cssVarCount,
    sharedOverrideCount: totals.sharedOverrideCount + entry.summary.sharedOverrideCount,
    manualReviewCount: totals.manualReviewCount + entry.summary.manualReviewCount
  }), {
    totalEntries: 0,
    themeTokenCount: 0,
    cssVarCount: 0,
    sharedOverrideCount: 0,
    manualReviewCount: 0
  });

  return {
    schemaVersion: STYLE_STRATEGY_SCHEMA_VERSION,
    entries,
    summary
  };
}
```

- [x] **Step 4: Run focused tests**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js
```

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add src/codegen/binding/style-strategy.js tests/component-binding.test.js
git commit -m "feat: add style strategy resolver"
```

---

### Task 2: Theme-First Style Resolution Evidence

**Files:**
- Modify: `src/codegen/binding/style-policy.js`
- Modify: `src/codegen/binding/engine.js`
- Modify: `src/codegen/binding/patch-plan.js`
- Modify: `tests/component-binding.test.js`
- Modify: `tests/project-aware-binding.test.js`

**Interfaces:**
- Consumes:
  - `resolveStyleStrategyForDecision({ decision, themeResult })`
  - existing `themeDelta`
- Produces:
  - `styleResolution.themeCoveredProperties`
  - `decision.styleStrategy`
  - shared override/rejection reasons that include style-strategy decisions

- [x] **Step 1: Add failing theme-first style-policy test**

In `tests/component-binding.test.js`, extend `style policy prefers theme and safe props before blocked overrides` with:

```js
assert.deepEqual(result.themeCoveredProperties, ['height']);
assert.equal(Object.hasOwn(result.wrapperStyle, 'height'), false);
```

Expected behavior: when `themeDelta.controlHeight` already targets the design height, `resolveStyleForComponent` must not add a per-component wrapper `height`.

- [x] **Step 2: Add failing engine styleStrategy test**

Add after `binding engine exposes explainable candidate metadata and stable ranking`:

```js
test('binding engine attaches style strategy to selected component decisions', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 28, radius: 8, fill: '#1677ff' },
    sourceLayerIds: ['primary-submit']
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.82
    }),
    themeResults: {
      'ant-design-vue': {
        themeDelta: {
          controlHeight: { current: 32, target: 28, strategy: 'theme-token', path: 'theme.token.controlHeight' }
        }
      }
    }
  });

  assert.equal(decision.styleStrategy.summary.themeTokenCount, 1);
  assert.equal(decision.styleStrategy.themeFirst, true);
  assert.ok(decision.styleStrategy.decisions[0].reasons.includes('theme-first.theme-token'));
});
```

- [x] **Step 3: Add failing shared override metadata test**

In `tests/project-aware-binding.test.js`, extend `patch plans preserve project-aware metadata on patches and rejections` by adding a synthetic `styleStrategy` to the binding decision and asserting:

```js
assert.ok(sharedPlan.patches[0].reasons.includes('style-strategy.shared-override'));
assert.ok(sharedPlan.rejected[0].reasons.includes('style-strategy.manual-review'));
```

- [x] **Step 4: Run focused tests and verify failure**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js tests/project-aware-binding.test.js
```

Expected: FAIL because `themeCoveredProperties`, `decision.styleStrategy`, and strategy evidence are not implemented.

- [x] **Step 5: Update style policy**

Modify `src/codegen/binding/style-policy.js`:

```js
function themeCoversVisualProperty(property, themeDelta = {}) {
  const keysByProperty = {
    height: ['controlHeight', 'buttonDefaultHeight'],
    radius: ['borderRadius', 'buttonBorderRadius'],
    fill: ['colorPrimary', 'primaryColor']
  };
  return (keysByProperty[property] ?? []).some((key) => themeDelta[key]);
}
```

Inside `resolveStyleForComponent`, create `themeCoveredProperties` and skip wrapper height when covered:

```js
const themeCoveredProperties = [];

if (themeCoversVisualProperty('height', themeDelta)) {
  themeCoveredProperties.push('height');
}

if (
  typeof semanticNode.visual?.height === 'number' &&
  canUseWrapperProperty(policy, 'height') &&
  !themeCoveredProperties.includes('height')
) {
  wrapperStyle.height = `${semanticNode.visual.height}px`;
}
```

Return `themeCoveredProperties` with the existing style-resolution object.

- [x] **Step 6: Attach style strategy in engine**

Modify `src/codegen/binding/engine.js`:

```js
import { resolveStyleStrategyForDecision } from './style-strategy.js';
```

After `styleResolution` and `slotAssignments`, build `selected` once and attach strategy:

```js
const selected = publicCandidates([best])[0];
const result = {
  semanticNode,
  candidates: publicCandidateList,
  selected,
  binding,
  styleResolution,
  slotAssignments,
  fallback: false,
  reasons: best.reasons
};
return {
  ...result,
  styleStrategy: resolveStyleStrategyForDecision({
    decision: result,
    themeResult: themeResults[best.library] ?? {}
  })
};
```

- [x] **Step 7: Use style strategy in shared override plan**

Modify `src/codegen/binding/patch-plan.js` metadata for shared overrides so strategy reasons are included:

```js
const strategyReasons = (decision.styleStrategy?.decisions ?? [])
  .filter((item) => item.strategy === 'shared-override' || item.strategy === 'manual-review')
  .flatMap((item) => item.strategy === 'shared-override'
    ? ['style-strategy.shared-override', ...item.reasons]
    : ['style-strategy.manual-review', ...item.reasons]);
const metadata = metadataFrom(
  {
    confidence: 0.72,
    reasons: ['theme.token.unavailable', 'stylePolicy.allowSharedOverride', ...strategyReasons],
    diagnostics: [],
    sourceRefs: []
  },
  decision,
  decision.selected,
  decision.styleResolution
);
```

In the project-aware test, keep the implementation-driven assertions:

```js
assert.ok(sharedPlan.patches[0].reasons.includes('style-strategy.shared-override'));
assert.ok(sharedPlan.rejected[0].reasons.includes('style-strategy.manual-review'));
```

- [x] **Step 8: Run focused tests**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js tests/project-aware-binding.test.js
```

Expected: PASS.

- [x] **Step 9: Commit**

```bash
git add src/codegen/binding/style-policy.js src/codegen/binding/engine.js src/codegen/binding/patch-plan.js tests/component-binding.test.js tests/project-aware-binding.test.js
git commit -m "feat: apply theme-first style strategy evidence"
```

---

### Task 3: Vue Style Strategy Report Artifact

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - `buildStyleStrategyReport({ bindingReport, themeResults })`
- Produces:
  - `style-strategy-report.json`
  - returned file entry `{ path, role: 'style-strategy-report' }`

- [x] **Step 1: Add failing Vue artifact test**

In `tests/vue-codegen.test.js`, inside `generateVueUi component profile writes binding and theme reports`, add:

```js
const styleStrategyPath = filePath(result, 'style-strategy-report.json');
const styleStrategy = JSON.parse(await readFile(styleStrategyPath, 'utf8'));

assert.equal(styleStrategyPath, join(outDir, 'style-strategy-report.json'));
assert.equal(styleStrategy.schemaVersion, 'pixelrosetta.style-strategy.v1');
assert.ok(styleStrategy.entries.length > 0);
assert.equal(typeof styleStrategy.summary.totalEntries, 'number');
```

Inside `generateVueUi component profile writes project-aware binding artifacts`, add:

```js
const styleStrategyPath = filePath(result, 'style-strategy-report.json');
assert.equal(styleStrategyPath, join(outDir, 'style-strategy-report.json'));
assert.ok(report.files.some((file) => file.role === 'style-strategy-report'));
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Expected: FAIL because `style-strategy-report.json` is not emitted.

- [x] **Step 3: Write report in Vue generation**

Modify `src/codegen/vue.js`:

```js
import { buildStyleStrategyReport } from './binding/style-strategy.js';
```

Add path:

```js
const styleStrategyReportPath = join(outDir, 'style-strategy-report.json');
```

After `bindingReport`:

```js
const styleStrategyReport = profile === 'component' && bindingReport
  ? buildStyleStrategyReport({ bindingReport, themeResults: themeReport.themeResults })
  : null;
```

When `profile === 'component'`, push:

```js
files.push({ path: styleStrategyReportPath, role: 'style-strategy-report' });
```

When writing component reports:

```js
await writeGenerationReport({ reportPath: styleStrategyReportPath, report: styleStrategyReport });
```

- [x] **Step 4: Run focused tests**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add src/codegen/vue.js tests/vue-codegen.test.js
git commit -m "feat: emit Vue style strategy report"
```

---

### Task 4: Documentation, Smoke, And Final Verification

**Files:**
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Modify: `tests/vue-codegen.test.js`
- Modify: `docs/superpowers/plans/2026-07-05-pixelrosetta-v10-2-theme-style-strategy-resolver.md`

**Interfaces:**
- Produces:
  - README v10.2 section
  - smoke summary field `styleStrategyReport`
  - implementation status in this plan

- [x] **Step 1: Add failing docs/smoke assertions**

In `tests/vue-codegen.test.js`, extend the README/smoke test assertions:

```js
assert.match(readme, /v10\.2 Theme Style Strategy Resolver/);
assert.match(readme, /style-strategy-report\.json/);
assert.match(readme, /theme-first style/i);
assert.match(smoke, /styleStrategyReport/);
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Expected: FAIL because README and smoke do not mention v10.2.

- [x] **Step 3: Update smoke output**

In `scripts/smoke-agent.mjs`, add under `integrationPack.verificationSummary`:

```js
styleStrategyReport: integrationPack.structuredContent.codegen.files.some((file) => (
  file.path.endsWith('style-strategy-report.json')
))
```

- [x] **Step 4: Update README**

Add after the v10.1 section:

```md
### v10.2 Theme Style Strategy Resolver

v10.2 adds a theme-first style strategy report for Vue component generation.
`style-strategy-report.json` explains whether each visual delta is handled by a
theme token, CSS variable, shared override, or manual review.

The resolver prefers project theme evidence, then adapter defaults, then
shared overrides. It reduces per-component wrapper styles when a theme token or
CSS variable can solve the same visual difference, and it keeps unsupported
internal styling in review-only diagnostics. It does not add new target-project
write classes, install packages, or run target project code.
```

- [x] **Step 5: Run focused and full verification**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js tests/project-aware-binding.test.js tests/vue-codegen.test.js
pnpm exec node scripts/smoke-agent.mjs
pnpm test
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|styleStrategy|style-strategy|theme-first" src/codegen src/mcp tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v10-2-theme-style-strategy-resolver.md
```

Expected: tests pass; smoke includes `styleStrategyReport: true`; diff check clean; safety scans only hit validators, tests, docs, smoke field names, style strategy implementation, and existing guarded safety code.

- [x] **Step 6: Update implementation status**

Add near the top of this plan:

```md
## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.2 theme-first style strategy resolver with structured style
decisions, reduced wrapper overrides when theme deltas cover visual properties,
Vue `style-strategy-report.json`, README documentation, and smoke summary
output.

Verification completed:

- `pnpm exec node --test tests/component-binding.test.js tests/project-aware-binding.test.js tests/vue-codegen.test.js` passed.
- `pnpm exec node scripts/smoke-agent.mjs` passed with `styleStrategyReport: true`.
- `pnpm test` passed.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, validators, smoke, style strategy code, and existing guarded safety code.
```

- [x] **Step 7: Commit**

```bash
git add README.md scripts/smoke-agent.mjs tests/vue-codegen.test.js docs/superpowers/plans/2026-07-05-pixelrosetta-v10-2-theme-style-strategy-resolver.md
git commit -m "docs: document theme style strategy resolver"
```

---

## Self-Review Checklist

- Theme-first behavior is visible as structured evidence.
- Component-level wrapper style is reduced when a theme token or CSS variable can cover the same visual property.
- Style strategy output is report-only and does not create target-project writes.
- Existing theme patch and shared override plans remain backward compatible.
- Safety scans do not introduce package installs, target execution, deep selectors, destructive deletes, or singular `componentLibrary` config.
