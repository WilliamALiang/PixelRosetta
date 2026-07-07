# PixelRosetta v10.1 Component Mapping Intelligence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Vue component-library mapping more explainable and stable across multiple component libraries without expanding guarded project write scope.

**Architecture:** Extract component candidate scoring into a focused ranking helper that returns confidence, score breakdown, and deterministic reasons. Wire the binding engine to expose richer public candidate metadata and stable tie-break ordering, then persist the selected ranking evidence into component-map entries. Keep adapter data declarative and JSON-only.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing PixelRosetta binding adapters, component-map artifacts, no runtime network access, no dependency installation, no target-project execution.

## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.1 explainable component mapping with deterministic candidate
ranking, score breakdowns, richer candidate metadata, component-map ranking
evidence, README documentation, and smoke summary output.

Verification completed:

- `pnpm exec node --test tests/component-binding.test.js tests/vue-codegen.test.js` passed.
- `pnpm exec node scripts/smoke-agent.mjs` passed with `rankingEvidence: 3`.
- `pnpm test` passed with 330 tests.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, validators, smoke, and ranking implementation.

## Global Constraints

- v10.1 must not expand target-project write scope.
- v10.1 must not edit business Vue components, generated Vue SFCs, `package.json`, lockfiles, route files, store files, Vite config, or project build config.
- v10.1 must not install dependencies, run package managers, run Vite, or execute target project code.
- v10.1 changes only generated integration-pack artifacts, binding reports, adapter metadata, tests, docs, and smoke output.
- Existing v5-v10.0 CLI, MCP, and programmatic flows remain backward compatible.

---

## File Structure

- Create `src/codegen/binding/ranking.js`: candidate scoring, score breakdown, deterministic reason generation, and stable sorting comparator.
- Modify `src/codegen/binding/engine.js`: consume ranking helper, expose candidate `scoreBreakdown`, `propKeys`, `slotCapabilities`, and `stylePolicy`, and sort candidates deterministically.
- Modify `src/codegen/integration/component-map.js`: persist selected `ranking` evidence into component-map entries.
- Modify `tests/component-binding.test.js`: add ranking helper, engine metadata, and component-map evidence tests.
- Modify `README.md`: document v10.1 explainable component mapping.
- Modify `scripts/smoke-agent.mjs`: expose component binding candidate evidence summary.
- Modify `tests/vue-codegen.test.js`: cover README and smoke v10.1 fields.

---

### Task 1: Candidate Ranking Helper

**Files:**
- Create: `src/codegen/binding/ranking.js`
- Modify: `tests/component-binding.test.js`

**Interfaces:**
- Consumes:
  - `adapter.id`
  - `component.roles`
  - `component.props`
  - `component.slots`
  - `component.projectConfidence`
  - `semanticNode.role`
  - `semanticNode.intent`
  - `semanticNode.visual`
  - `config.componentLibraries`
  - optional `memoryMatch`
- Produces:
  - `scoreComponentCandidate({ adapter, component, semanticNode, config, memoryMatch }): { confidence, scoreBreakdown, reasons }`
  - `compareRankedCandidates(left, right): number`

- [x] **Step 1: Write failing ranking tests**

Append to `tests/component-binding.test.js`:

```js
import {
  compareRankedCandidates,
  scoreComponentCandidate
} from '../src/codegen/binding/ranking.js';

test('component ranking explains role, intent, visual, priority, and memory signals', () => {
  const semanticNode = {
    role: 'button',
    intent: 'primary-action',
    visual: { height: 28, radius: 8, fill: '#1677ff' }
  };
  const result = scoreComponentCandidate({
    adapter: antDesignVueAdapter,
    component: antDesignVueAdapter.components.find((component) => component.name === 'AButton'),
    semanticNode,
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.82
    }),
    memoryMatch: { evidence: ['memory.previous-choice'] }
  });

  assert.equal(result.confidence > 0.9, true);
  assert.equal(result.scoreBreakdown.role, 0.76);
  assert.equal(result.scoreBreakdown.intent, 0.1);
  assert.equal(result.scoreBreakdown.visual, 0.05);
  assert.equal(result.scoreBreakdown.priority, 0.08);
  assert.equal(result.scoreBreakdown.memory, 0.04);
  assert.ok(result.reasons.includes('role.button'));
  assert.ok(result.reasons.includes('intent.primary-action'));
  assert.ok(result.reasons.includes('visual.fill.primary'));
  assert.ok(result.reasons.includes('library.priority.80'));
  assert.ok(result.reasons.includes('binding-memory.match'));
});

test('component ranking comparator is deterministic for equal confidence candidates', () => {
  const sorted = [
    { library: 'vant', component: 'VanButton', confidence: 0.9, memoryMatched: false, priority: 60 },
    { library: 'ant-design-vue', component: 'AButton', confidence: 0.9, memoryMatched: false, priority: 60 }
  ].sort(compareRankedCandidates);

  assert.equal(sorted[0].library, 'ant-design-vue');
  assert.equal(sorted[0].component, 'AButton');
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/binding/ranking.js`.

- [x] **Step 3: Implement ranking helper**

Create `src/codegen/binding/ranking.js`:

```js
function libraryPriority(config, adapterId) {
  return config.componentLibraries.find((library) => library.id === adapterId)?.priority ?? 0;
}

function componentMatches(component, semanticNode) {
  return component.roles?.includes(semanticNode.role) || component.roles?.includes(semanticNode.intent);
}

function isPrimaryFill(fill) {
  return ['#1677ff', '#1989fa', '#2563eb', '#0ea5e9'].includes(String(fill ?? '').toLowerCase());
}

function visualReasons(semanticNode = {}) {
  const reasons = [];
  if (semanticNode.visual?.fill && isPrimaryFill(semanticNode.visual.fill)) {
    reasons.push('visual.fill.primary');
  }
  if (Number(semanticNode.visual?.height ?? 0) > 0 && Number(semanticNode.visual.height) <= 32) {
    reasons.push('visual.height.small');
  }
  if (Number(semanticNode.visual?.radius ?? 0) >= 8) {
    reasons.push('visual.radius.rounded');
  }
  return reasons;
}

export function scoreComponentCandidate({ adapter, component, semanticNode, config, memoryMatch = null } = {}) {
  if (!componentMatches(component, semanticNode)) {
    return {
      confidence: 0,
      scoreBreakdown: { role: 0, intent: 0, visual: 0, priority: 0, project: 0, memory: 0 },
      reasons: ['role.unsupported']
    };
  }

  const priority = libraryPriority(config, adapter.id);
  const scoreBreakdown = {
    role: 0.76,
    intent: component.roles?.includes(semanticNode.intent) ? 0.1 : 0,
    visual: visualReasons(semanticNode).length > 0 ? 0.05 : 0,
    priority: Math.min(0.1, priority / 1000),
    project: adapter.id === 'project-local' ? Math.min(0.12, component.projectConfidence ?? 0) : 0,
    memory: memoryMatch ? 0.04 : 0
  };
  const confidence = Math.min(0.99, Object.values(scoreBreakdown).reduce((sum, value) => sum + value, 0));
  return {
    confidence,
    scoreBreakdown,
    reasons: [
      component.roles?.includes(semanticNode.role) ? `role.${semanticNode.role}` : null,
      component.roles?.includes(semanticNode.intent) ? `intent.${semanticNode.intent}` : null,
      ...visualReasons(semanticNode),
      priority > 0 ? `library.priority.${priority}` : null,
      memoryMatch ? 'binding-memory.match' : null,
      ...(component.reasons ?? [])
    ].filter(Boolean)
  };
}

export function compareRankedCandidates(left, right) {
  return right.confidence - left.confidence ||
    Number(right.memoryMatched) - Number(left.memoryMatched) ||
    right.priority - left.priority ||
    String(left.library).localeCompare(String(right.library)) ||
    String(left.component).localeCompare(String(right.component));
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
git add src/codegen/binding/ranking.js tests/component-binding.test.js
git commit -m "feat: add explainable component ranking"
```

---

### Task 2: Wire Ranking Metadata Into Binding Decisions

**Files:**
- Modify: `src/codegen/binding/engine.js`
- Modify: `tests/component-binding.test.js`

**Interfaces:**
- Consumes:
  - `scoreComponentCandidate(...)`
  - `compareRankedCandidates(...)`
- Produces:
  - candidates include `scoreBreakdown`, `propKeys`, `slotCapabilities`, and `stylePolicy`
  - selected binding reasons use ranking reasons

- [x] **Step 1: Add failing engine metadata test**

Append to `tests/component-binding.test.js`:

```js
test('binding engine exposes explainable candidate metadata and stable ranking', () => {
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
    adapters: [vantAdapter, antDesignVueAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'vant', priority: 80 },
        { id: 'ant-design-vue', priority: 80 }
      ],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.selected.library, 'ant-design-vue');
  assert.equal(decision.selected.component, 'AButton');
  assert.ok(decision.selected.scoreBreakdown.role > 0);
  assert.ok(decision.selected.propKeys.includes('type'));
  assert.equal(decision.selected.stylePolicy.themeFirst ?? decision.selected.stylePolicy.mode === 'theme-first', true);
  assert.ok(decision.binding.reasons.includes('visual.fill.primary'));
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js
```

Expected: FAIL because candidate public metadata does not include `scoreBreakdown`, `propKeys`, or `stylePolicy`, and sorting is not stable by library/component.

- [x] **Step 3: Update engine imports and remove local scoring helpers**

In `src/codegen/binding/engine.js`, add:

```js
import { compareRankedCandidates, scoreComponentCandidate } from './ranking.js';
```

Remove local `componentMatches` and `confidenceFor` helpers. Keep local `libraryPriority`.

- [x] **Step 4: Expand publicCandidates**

Update `publicCandidates(candidates)` so each public candidate includes:

```js
scoreBreakdown,
propKeys,
slotCapabilities,
stylePolicy,
```

where:

```js
propKeys: Object.keys(componentCatalog.props ?? {}),
slotCapabilities: Object.keys(componentCatalog.slots ?? {}),
stylePolicy: componentCatalog.stylePolicy ?? null,
```

- [x] **Step 5: Use ranking helper in candidate loop**

Inside the candidate loop, after `memoryMatch`, call:

```js
const ranking = scoreComponentCandidate({
  adapter,
  component,
  semanticNode,
  config,
  memoryMatch
});
if (ranking.confidence <= 0) {
  continue;
}
```

Set candidate fields:

```js
confidence: ranking.confidence,
scoreBreakdown: ranking.scoreBreakdown,
reasons: [
  ...ranking.reasons,
  ...(component.reasons ?? [])
].filter(Boolean),
propKeys: Object.keys(component.props ?? {}),
slotCapabilities: Object.keys(component.slots ?? {}),
stylePolicy: component.stylePolicy ?? null,
```

Then sort with:

```js
candidates.sort(compareRankedCandidates);
```

- [x] **Step 6: Run focused tests**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js
```

Expected: PASS.

- [x] **Step 7: Commit**

```bash
git add src/codegen/binding/engine.js tests/component-binding.test.js
git commit -m "feat: expose component ranking evidence"
```

---

### Task 3: Persist Ranking Evidence Into Component Map

**Files:**
- Modify: `src/codegen/integration/component-map.js`
- Modify: `tests/component-binding.test.js`

**Interfaces:**
- Consumes:
  - binding report decision `selected.scoreBreakdown`
  - binding report decision `selected.reasons`
- Produces:
  - component map entries with `ranking: { scoreBreakdown, reasons }`

- [x] **Step 1: Add failing component-map evidence test**

Append to `tests/component-binding.test.js`:

```js
import { buildComponentMap } from '../src/codegen/integration/component-map.js';

test('component map persists selected ranking evidence for future agents', () => {
  const map = buildComponentMap({
    bindingReport: {
      decisions: [{
        fallback: false,
        semanticNode: {
          role: 'button',
          intent: 'primary-action',
          visual: { height: 28, radius: 8, fill: '#1677ff' }
        },
        binding: {
          kind: 'library-component',
          library: 'ant-design-vue',
          component: 'AButton',
          props: { type: 'primary' },
          slots: { default: 'Submit' },
          confidence: 0.95
        },
        selected: {
          confidence: 0.95,
          scoreBreakdown: { role: 0.76, intent: 0.1, visual: 0.05, priority: 0.08, project: 0, memory: 0 },
          reasons: ['role.button', 'visual.fill.primary']
        },
        reasons: ['role.button', 'visual.fill.primary']
      }]
    }
  });

  assert.deepEqual(map.entries[0].ranking.scoreBreakdown, {
    role: 0.76,
    intent: 0.1,
    visual: 0.05,
    priority: 0.08,
    project: 0,
    memory: 0
  });
  assert.deepEqual(map.entries[0].ranking.reasons, ['role.button', 'visual.fill.primary']);
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js
```

Expected: FAIL because component-map entries do not include `ranking`.

- [x] **Step 3: Persist ranking evidence**

In `src/codegen/integration/component-map.js`, add to each entry:

```js
ranking: {
  scoreBreakdown: decision.selected?.scoreBreakdown ?? null,
  reasons: decision.selected?.reasons ?? decision.reasons ?? []
}
```

- [x] **Step 4: Run tests**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js
```

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add src/codegen/integration/component-map.js tests/component-binding.test.js
git commit -m "feat: persist component ranking evidence"
```

---

### Task 4: Documentation, Smoke, And Final Verification

**Files:**
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Modify: `tests/vue-codegen.test.js`
- Modify: `docs/superpowers/plans/2026-07-05-pixelrosetta-v10-1-component-mapping-intelligence.md`

**Interfaces:**
- Consumes:
  - component-map `entries[].ranking`
  - binding report `decisions[].candidates[].scoreBreakdown`
- Produces:
  - README v10.1 section
  - smoke output `componentMapping.rankingEvidence`
  - implementation status in this plan

- [x] **Step 1: Add failing docs/smoke tests**

In `tests/vue-codegen.test.js`, extend the README/smoke assertions with:

```js
assert.match(readme, /v10\.1 Component Mapping Intelligence/);
assert.match(readme, /scoreBreakdown/);
assert.match(readme, /ranking evidence/i);
assert.match(smoke, /rankingEvidence/);
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Expected: FAIL because docs and smoke output do not mention v10.1 ranking evidence.

- [x] **Step 3: Update README**

Add after the v10.0 section:

```md
### v10.1 Component Mapping Intelligence

v10.1 makes Vue component-library selection more explainable. Binding reports
and component-map entries include ranking evidence such as `scoreBreakdown`,
candidate reasons, prop keys, slot capabilities, and style policy metadata.

This improves multi-library mapping for Ant Design Vue, Vant, and project-local
components without expanding guarded repair writes or executing target project
code.
```

- [x] **Step 4: Update smoke output**

In `scripts/smoke-agent.mjs`, add under `integrationPack.verificationSummary`:

```js
rankingEvidence: verifiedIntegrationArtifacts.componentMap.entries
  .filter((entry) => entry.ranking?.scoreBreakdown)
  .length
```

- [x] **Step 5: Run focused and full verification**

Run:

```bash
pnpm exec node --test tests/component-binding.test.js tests/vue-codegen.test.js
pnpm exec node scripts/smoke-agent.mjs
pnpm test
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|scoreBreakdown|rankingEvidence" src/codegen src/mcp tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v10-1-component-mapping-intelligence.md
```

Expected: tests pass; smoke includes nonzero `rankingEvidence` when component-map entries exist; diff check clean; safety scans only hit validators, tests, docs, smoke field names, and ranking implementation.

- [x] **Step 6: Update implementation status**

Add near the top of this plan:

```md
## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.1 explainable component mapping with deterministic candidate
ranking, score breakdowns, richer candidate metadata, component-map ranking
evidence, README documentation, and smoke summary output.

Verification completed:

- `pnpm exec node --test tests/component-binding.test.js tests/vue-codegen.test.js` passed.
- `pnpm exec node scripts/smoke-agent.mjs` passed with ranking evidence in component-map summary.
- `pnpm test` passed.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, validators, smoke, and ranking implementation.
```

- [x] **Step 7: Commit**

```bash
git add README.md scripts/smoke-agent.mjs tests/vue-codegen.test.js docs/superpowers/plans/2026-07-05-pixelrosetta-v10-1-component-mapping-intelligence.md
git commit -m "docs: document component mapping intelligence"
```

---

## Self-Review Checklist

- Candidate ranking is deterministic and explainable.
- Multi-library support remains plural through `componentLibraries`.
- Adapter metadata remains declarative JSON data.
- Component-map evidence improves future agent decisions without writing target project files.
- Existing v5-v10.0 flows remain backward compatible.
