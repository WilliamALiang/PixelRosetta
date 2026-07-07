# PixelRosetta v10.0 High-Fidelity Evaluation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add a read-only high-fidelity quality dimension that maps visual drift and design facts to component-level evidence for better repair planning.

**Architecture:** Introduce a focused `src/codegen/quality/high-fidelity.js` module that derives deterministic region and component findings from existing Page Spec, Visual Evidence, component map, and quality evidence. Wire the result into `evaluateIntegrationQuality` as an advisory `dimensions.highFidelity` dimension whose diagnostics feed repair suggestions without expanding guarded repair write permissions. Keep existing visual/component/project scoring backward compatible.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, deterministic JSON artifacts, existing PixelRosetta quality/evidence helpers, no runtime network access, no dependency installation, no target-project execution.

## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.0 read-only high-fidelity evaluation with source-traceable
layout regions, visual cluster mapping, advisory quality diagnostics, repair
suggestion evidence, README documentation, smoke summary output, and
null-safe missing-evidence handling for degraded quality inputs.

Verification completed:

- `pnpm exec node --test tests/quality.test.js tests/vue-codegen.test.js` passed 70/70.
- `pnpm exec node --test tests/quality.test.js` passed 46/46 after the
  missing optional evidence regression check was added.
- `pnpm exec node scripts/smoke-agent.mjs` passed with `qualityGate.highFidelity`.
- `pnpm test` passed 337/337.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, validators, smoke,
  and high-fidelity implementation.

## Global Constraints

- v10.0 is read-only with respect to target projects.
- v10.0 may write artifacts only under caller-provided `outDir`.
- v10.0 must not expand guarded repair target-project write scope.
- v10.0 must not edit business Vue components, generated Vue SFCs, `package.json`, lockfiles, route files, store files, Vite config, or project build config.
- v10.0 must not install dependencies, run package managers, run Vite, or execute target project code.
- Existing v5-v9 CLI, MCP, and programmatic flows remain backward compatible.

---

## File Structure

- Create `src/codegen/quality/high-fidelity.js`: flatten Page Spec layout nodes, map visual diff clusters to source-traceable regions, derive component-map coverage findings, and emit deterministic high-fidelity diagnostics.
- Modify `src/codegen/quality/evaluate.js`: call `evaluateHighFidelity(evidence)` and include `dimensions.highFidelity`.
- Modify `src/codegen/quality/schema.js`: aggregate diagnostics from optional quality dimensions while preserving current score weights for existing dimensions.
- Modify `src/codegen/quality/repair-plan.js`: include high-fidelity diagnostics in repair suggestions and map them to existing advisory repair kinds.
- Modify `README.md`: document v10.0 read-only high-fidelity evaluation.
- Modify `scripts/smoke-agent.mjs`: expose high-fidelity summary fields from the quality report in smoke output.
- Modify `tests/quality.test.js`: add focused high-fidelity module, evaluation, and repair-plan tests.
- Modify `tests/vue-codegen.test.js`: add README coverage for v10.0 docs.

---

### Task 1: High-Fidelity Quality Module

**Files:**
- Create: `src/codegen/quality/high-fidelity.js`
- Modify: `tests/quality.test.js`

**Interfaces:**
- Consumes:
  - `qualityDiagnostic(code, severity, message, details = {})` from `src/codegen/quality/schema.js`
  - `evidence.pageSpec.layoutTree`
  - `evidence.visualEvidence.metrics.analysis.clusters`
  - `evidence.componentMap.entries`
- Produces:
  - `flattenLayoutRegions(pageSpec): Array<{ nodeId, name, role, bounds, sourceLayerIds }>`
  - `mapClusterToRegion(cluster, regions): { region, overlapRatio }`
  - `evaluateHighFidelity(evidence): { score, degraded, evidence, regions, components, diagnostics }`

- [x] **Step 1: Write failing module tests**

Append to `tests/quality.test.js`:

```js
import {
  evaluateHighFidelity,
  flattenLayoutRegions,
  mapClusterToRegion
} from '../src/codegen/quality/high-fidelity.js';

function highFidelityPageSpec() {
  return {
    schemaVersion: '1.0.0',
    layoutTree: {
      id: 'root',
      name: 'Home',
      type: 'frame',
      geometry: { x: 0, y: 0, width: 320, height: 240 },
      sourceLayerIds: ['root-layer'],
      children: [
        {
          id: 'button-node',
          name: 'Primary button',
          type: 'button',
          role: 'button',
          geometry: { x: 20, y: 30, width: 120, height: 40 },
          sourceLayerIds: ['button-layer'],
          children: []
        }
      ]
    }
  };
}

test('high fidelity quality flattens source-traceable layout regions', () => {
  const regions = flattenLayoutRegions(highFidelityPageSpec());

  assert.equal(regions.length, 2);
  assert.deepEqual(regions[1], {
    nodeId: 'button-node',
    name: 'Primary button',
    role: 'button',
    bounds: { x: 20, y: 30, width: 120, height: 40 },
    sourceLayerIds: ['button-layer']
  });
});

test('high fidelity quality maps visual clusters to the best layout region', () => {
  const regions = flattenLayoutRegions(highFidelityPageSpec());
  const mapped = mapClusterToRegion({
    bounds: { x: 25, y: 35, width: 20, height: 12 },
    changedPixels: 240,
    changedRatio: 0.003125
  }, regions);

  assert.equal(mapped.region.nodeId, 'button-node');
  assert.equal(mapped.overlapRatio > 0, true);
});

test('high fidelity quality emits component-level visual drift findings', () => {
  const result = evaluateHighFidelity({
    pageSpec: highFidelityPageSpec(),
    visualEvidence: {
      status: 'available',
      metrics: {
        changedRatio: 0.05,
        analysis: {
          classification: 'localized',
          clusters: [{
            bounds: { x: 25, y: 35, width: 20, height: 12 },
            changedPixels: 240,
            changedRatio: 0.003125
          }]
        }
      },
      diagnostics: []
    },
    componentMap: {
      entries: [{
        signature: { role: 'button', intent: 'primary-action' },
        binding: { library: 'vant', component: 'VanButton' }
      }]
    }
  });

  assert.equal(result.degraded, false);
  assert.equal(result.regions[0].nodeId, 'button-node');
  assert.equal(result.components[0].library, 'vant');
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.fidelity.visualRegionDrift'));
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/quality/high-fidelity.js`.

- [x] **Step 3: Implement high-fidelity module**

Create `src/codegen/quality/high-fidelity.js`:

```js
import { qualityDiagnostic } from './schema.js';

function asNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function nodeRole(node = {}) {
  return node.role ?? node.semanticRole ?? node.type ?? 'unknown';
}

function nodeBounds(node = {}) {
  const geometry = node.geometry ?? {};
  return {
    x: asNumber(geometry.x),
    y: asNumber(geometry.y),
    width: asNumber(geometry.width),
    height: asNumber(geometry.height)
  };
}

function overlapArea(left, right) {
  const x1 = Math.max(left.x, right.x);
  const y1 = Math.max(left.y, right.y);
  const x2 = Math.min(left.x + left.width, right.x + right.width);
  const y2 = Math.min(left.y + left.height, right.y + right.height);
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
}

function area(bounds) {
  return Math.max(0, bounds.width) * Math.max(0, bounds.height);
}

function walkLayout(node, regions) {
  if (!node || typeof node !== 'object') {
    return;
  }
  regions.push({
    nodeId: String(node.id ?? node.sourceId ?? `region-${regions.length + 1}`),
    name: String(node.name ?? node.type ?? 'Unnamed region'),
    role: String(nodeRole(node)),
    bounds: nodeBounds(node),
    sourceLayerIds: Array.isArray(node.sourceLayerIds) ? node.sourceLayerIds : []
  });
  for (const child of node.children ?? []) {
    walkLayout(child, regions);
  }
}

export function flattenLayoutRegions(pageSpec = {}) {
  const regions = [];
  walkLayout(pageSpec.layoutTree, regions);
  return regions;
}

export function mapClusterToRegion(cluster = {}, regions = []) {
  const clusterBounds = cluster.bounds ?? {};
  const clusterArea = Math.max(1, area(clusterBounds));
  let best = { region: null, overlapRatio: 0 };
  for (const region of regions) {
    const overlapRatio = Number((overlapArea(clusterBounds, region.bounds) / clusterArea).toFixed(6));
    if (overlapRatio > best.overlapRatio) {
      best = { region, overlapRatio };
    }
  }
  return best;
}

function componentFindings(componentMap = {}) {
  return (componentMap.entries ?? []).map((entry, index) => ({
    index,
    role: entry.signature?.role ?? null,
    intent: entry.signature?.intent ?? null,
    library: entry.binding?.library ?? null,
    component: entry.binding?.component ?? null,
    confidence: entry.confidence ?? null
  }));
}

export function evaluateHighFidelity(evidence = {}) {
  const regions = flattenLayoutRegions(evidence.pageSpec);
  const components = componentFindings(evidence.componentMap);
  const diagnostics = [];
  const visualEvidence = evidence.visualEvidence;
  const clusters = visualEvidence?.metrics?.analysis?.clusters ?? [];

  if (regions.length === 0) {
    diagnostics.push(qualityDiagnostic(
      'quality.fidelity.pageSpecMissing',
      'warn',
      'Page Spec layout regions are unavailable; high-fidelity evaluation is degraded'
    ));
  }

  if (!visualEvidence || visualEvidence.status !== 'available') {
    diagnostics.push(qualityDiagnostic(
      'quality.fidelity.visualEvidenceDegraded',
      'warn',
      'Visual evidence is unavailable; high-fidelity visual region mapping is degraded',
      { visualEvidenceStatus: visualEvidence?.status ?? null }
    ));
  }

  for (const [index, cluster] of clusters.entries()) {
    const mapped = mapClusterToRegion(cluster, regions);
    if (mapped.region) {
      diagnostics.push(qualityDiagnostic(
        'quality.fidelity.visualRegionDrift',
        'warn',
        'Visual drift overlaps a source-traceable layout region',
        {
          clusterIndex: index,
          nodeId: mapped.region.nodeId,
          role: mapped.region.role,
          bounds: mapped.region.bounds,
          sourceLayerIds: mapped.region.sourceLayerIds,
          changedPixels: cluster.changedPixels ?? null,
          changedRatio: cluster.changedRatio ?? null,
          overlapRatio: mapped.overlapRatio
        }
      ));
    } else {
      diagnostics.push(qualityDiagnostic(
        'quality.fidelity.unmappedVisualCluster',
        'warn',
        'Visual drift cluster could not be mapped to a Page Spec region',
        { clusterIndex: index, bounds: cluster.bounds ?? null }
      ));
    }
  }

  const degraded = diagnostics.some((diagnostic) => diagnostic.code !== 'quality.fidelity.visualRegionDrift');
  const driftPenalty = Math.min(0.35, clusters.length * 0.08);
  const degradationPenalty = degraded ? 0.12 : 0;
  return {
    score: Number(Math.max(0, 1 - driftPenalty - degradationPenalty).toFixed(3)),
    degraded,
    evidence: [
      regions.length > 0 ? 'pageSpec.layoutTree' : 'pageSpec.missing',
      visualEvidence?.status === 'available' ? 'visualEvidence.available' : 'visualEvidence.degraded',
      components.length > 0 ? 'componentMap.entries' : 'componentMap.missing'
    ],
    regions,
    components,
    diagnostics
  };
}
```

- [x] **Step 4: Run focused tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: PASS, including the three new high-fidelity tests.

- [x] **Step 5: Commit**

```bash
git add src/codegen/quality/high-fidelity.js tests/quality.test.js
git commit -m "feat: add high-fidelity quality analysis"
```

---

### Task 2: Wire High-Fidelity Dimension Into Quality Evaluation

**Files:**
- Modify: `src/codegen/quality/evaluate.js`
- Modify: `src/codegen/quality/schema.js`
- Modify: `tests/quality.test.js`

**Interfaces:**
- Consumes:
  - `evaluateHighFidelity(evidence)` from Task 1
  - `aggregateQualityDimensions(dimensions, options)`
- Produces:
  - `evaluateIntegrationQuality(...).dimensions.highFidelity`
  - `aggregateQualityDimensions` includes optional high-fidelity diagnostics in status decisions while preserving existing score weights.

- [x] **Step 1: Add failing integration tests**

Append to `tests/quality.test.js`:

```js
test('evaluateIntegrationQuality includes advisory high-fidelity dimension', async () => {
  const fixture = await writeQualityFixture();
  const pageSpecFile = join(fixture.outDir, 'page-spec.json');
  await writeQualityArtifact(pageSpecFile, highFidelityPageSpec());
  await writeQualityArtifact(join(fixture.outDir, 'pixelrosetta.visual-evidence.json'), {
    schemaVersion: 'pixelrosetta.visual-evidence.v1',
    status: 'available',
    metrics: {
      changedRatio: 0.04,
      threshold: 0.01,
      analysis: {
        classification: 'localized',
        clusters: [{
          bounds: { x: 25, y: 35, width: 20, height: 12 },
          changedPixels: 240,
          changedRatio: 0.003125
        }]
      }
    },
    diagnostics: []
  });

  const result = await evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    pageSpecFile,
    visualEvidenceFile: join(fixture.outDir, 'pixelrosetta.visual-evidence.json'),
    outDir: join(fixture.base, 'quality')
  });

  assert.equal(result.dimensions.highFidelity.degraded, false);
  assert.ok(result.dimensions.highFidelity.diagnostics.some(
    (diagnostic) => diagnostic.code === 'quality.fidelity.visualRegionDrift'
  ));
  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  assert.equal(report.dimensions.highFidelity.regions[1].nodeId, 'button-node');
});

test('aggregateQualityDimensions preserves existing weighted score with advisory high-fidelity diagnostics', () => {
  const result = aggregateQualityDimensions({
    visual: { score: 0.75, diagnostics: [] },
    componentMapping: { score: 0.9, diagnostics: [] },
    projectIntegration: { score: 0.88, diagnostics: [] },
    highFidelity: {
      score: 0.5,
      diagnostics: [qualityDiagnostic('quality.fidelity.visualRegionDrift', 'warn', 'Visual drift')]
    }
  });

  assert.equal(Number(result.score.toFixed(3)), 0.843);
  assert.equal(result.status, 'warn');
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.fidelity.visualRegionDrift'));
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: FAIL because `dimensions.highFidelity` is not present and aggregate diagnostics ignore unknown dimensions.

- [x] **Step 3: Wire evaluate.js**

Modify `src/codegen/quality/evaluate.js`:

```js
import { evaluateHighFidelity } from './high-fidelity.js';
```

Then update the `dimensions` object:

```js
const dimensions = {
  visual: await evaluateVisualQuality(evidence),
  componentMapping: evaluateComponentMapping(evidence),
  projectIntegration: await evaluateProjectIntegration(evidence),
  highFidelity: evaluateHighFidelity(evidence)
};
```

- [x] **Step 4: Wire schema diagnostics**

Modify `src/codegen/quality/schema.js` by replacing the fixed diagnostics array in `aggregateQualityDimensions` with:

```js
const diagnostics = Object.values(dimensions)
  .flatMap((dimension) => dimension?.diagnostics ?? []);
```

Do not change `QUALITY_DEFAULT_WEIGHTS` or existing score calculation.

- [x] **Step 5: Run quality tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: PASS.

- [x] **Step 6: Commit**

```bash
git add src/codegen/quality/evaluate.js src/codegen/quality/schema.js tests/quality.test.js
git commit -m "feat: include high-fidelity quality dimension"
```

---

### Task 3: Feed High-Fidelity Diagnostics Into Repair Suggestions

**Files:**
- Modify: `src/codegen/quality/repair-plan.js`
- Modify: `tests/quality.test.js`

**Interfaces:**
- Consumes:
  - high-fidelity diagnostics from `report.dimensions.highFidelity.diagnostics`
- Produces:
  - quality repair suggestions for `quality.fidelity.visualRegionDrift`
  - sanitized `proposedChange.region` and `proposedChange.sourceLayerIds`

- [x] **Step 1: Add failing repair-plan tests**

Append to `tests/quality.test.js`:

```js
test('quality repair plan converts high-fidelity drift into visual layout review suggestions', () => {
  const repairPlan = buildQualityRepairPlan({
    status: 'warn',
    dimensions: {
      highFidelity: {
        diagnostics: [{
          code: 'quality.fidelity.visualRegionDrift',
          severity: 'warn',
          message: 'Visual drift overlaps a source-traceable layout region',
          nodeId: 'button-node',
          role: 'button',
          bounds: { x: 20, y: 30, width: 120, height: 40 },
          sourceLayerIds: ['button-layer'],
          overlapRatio: 1
        }]
      }
    },
    diagnostics: []
  });

  assert.equal(repairPlan.suggestions[0].kind, 'visual-layout-review');
  assert.equal(repairPlan.suggestions[0].dimension, 'highFidelity');
  assert.deepEqual(repairPlan.suggestions[0].proposedChange.region.bounds, {
    x: 20,
    y: 30,
    width: 120,
    height: 40
  });
  assert.deepEqual(repairPlan.suggestions[0].proposedChange.sourceLayerIds, ['button-layer']);
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: FAIL because high-fidelity diagnostics are not included by `allDiagnostics()` and their dimension is not classified.

- [x] **Step 3: Update repair-plan diagnostic mapping**

Modify `src/codegen/quality/repair-plan.js`:

```js
const KIND_BY_DIAGNOSTIC = {
  'quality.component.lowConfidenceBinding': 'component-remap',
  'quality.component.domFallbackUsed': 'component-remap',
  'quality.component.slotMissing': 'slot-remap',
  'quality.component.slotUnsupported': 'slot-remap',
  'quality.component.themeBypassed': 'theme-token-adjustment',
  'quality.component.overridePolicyRisk': 'shared-override-adjustment',
  'quality.project.importSourceMissing': 'project-import-fix',
  'quality.project.styleEntryMissing': 'project-import-fix',
  'quality.visual.changedPixelsHigh': 'visual-layout-review',
  'quality.visual.layoutBoundsDrift': 'visual-layout-review',
  'quality.fidelity.visualRegionDrift': 'visual-layout-review',
  'quality.fidelity.unmappedVisualCluster': 'visual-layout-review'
};
```

Replace `allDiagnostics(report)` with:

```js
function allDiagnostics(report) {
  return [
    ...(report?.diagnostics ?? []),
    ...Object.values(report?.dimensions ?? {}).flatMap((dimension) => dimension?.diagnostics ?? [])
  ];
}
```

Update `dimensionForDiagnostic(code)`:

```js
if (code?.startsWith('quality.fidelity.')) {
  return 'highFidelity';
}
```

Add this helper:

```js
function proposedChangeForDiagnostic(kind, diagnostic) {
  return sanitizePayload({
    action: kind,
    summary: sanitizeText(diagnostic.message ?? 'Manual review required'),
    region: diagnostic.bounds
      ? {
          nodeId: diagnostic.nodeId ?? null,
          role: diagnostic.role ?? null,
          bounds: diagnostic.bounds,
          overlapRatio: diagnostic.overlapRatio ?? null
        }
      : null,
    sourceLayerIds: diagnostic.sourceLayerIds ?? []
  });
}
```

Then in `suggestionForDiagnostic`, replace `proposedChange: { ... }` with:

```js
proposedChange: proposedChangeForDiagnostic(kind, diagnostic),
```

- [x] **Step 4: Run quality tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add src/codegen/quality/repair-plan.js tests/quality.test.js
git commit -m "feat: surface high-fidelity repair evidence"
```

---

### Task 4: Public Documentation And Smoke Summary

**Files:**
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - `quality.structuredContent.dimensions.highFidelity`
- Produces:
  - README v10.0 section
  - smoke output `qualityGate.highFidelity`

- [x] **Step 1: Add failing README/smoke tests**

Modify the existing README test in `tests/vue-codegen.test.js` that covers repair docs to also assert:

```js
assert.match(readme, /v10\.0 High-Fidelity Evaluation/);
assert.match(readme, /highFidelity/);
assert.match(readme, /read-only/i);
```

Add to the existing smoke helper/documentation test in `tests/vue-codegen.test.js`:

```js
const smoke = await readFile(new URL('../scripts/smoke-agent.mjs', import.meta.url), 'utf8');
assert.match(smoke, /highFidelity/);
assert.match(smoke, /visualRegionDrift/);
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Expected: FAIL because README and smoke do not mention high-fidelity fields.

- [x] **Step 3: Update README**

Add after the v9.3 section in `README.md`:

```md
### v10.0 High-Fidelity Evaluation

v10.0 adds a read-only `highFidelity` quality dimension to the existing quality
gate. It maps visual evidence clusters back to source-traceable Page Spec
regions and component-map evidence so agents can understand which component or
layout region most likely caused drift.

The dimension is advisory: it improves diagnostics and repair-plan evidence, but
does not expand guarded project writes. It does not run the target project,
install dependencies, edit business Vue components, or change package/build
files.
```

- [x] **Step 4: Update smoke output**

In `scripts/smoke-agent.mjs`, include:

```js
highFidelity: {
  score: quality.structuredContent.dimensions.highFidelity?.score ?? null,
  degraded: quality.structuredContent.dimensions.highFidelity?.degraded ?? null,
  regions: quality.structuredContent.dimensions.highFidelity?.regions?.length ?? 0,
  diagnostics: compactDiagnostics(
    quality.structuredContent.dimensions.highFidelity?.diagnostics ?? []
  ),
  visualRegionDrift: (
    quality.structuredContent.dimensions.highFidelity?.diagnostics ?? []
  ).filter((diagnostic) => diagnostic.code === 'quality.fidelity.visualRegionDrift').length
}
```

Place it inside the existing `qualityGate` object.

- [x] **Step 5: Run public tests**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Expected: PASS.

- [x] **Step 6: Commit**

```bash
git add README.md scripts/smoke-agent.mjs tests/vue-codegen.test.js
git commit -m "docs: document high-fidelity evaluation"
```

---

### Task 5: Final v10.0 Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-07-05-pixelrosetta-v10-0-high-fidelity-evaluation.md`

**Interfaces:**
- Consumes: all v10.0 tasks
- Produces: plan implementation status and final verification notes

- [x] **Step 1: Run focused tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js tests/vue-codegen.test.js
```

Expected: PASS.

- [x] **Step 2: Run v9/v10 smoke**

Run:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: PASS and output includes `qualityGate.highFidelity`.

- [x] **Step 3: Run full test suite**

Run:

```bash
pnpm test
```

Expected: PASS.

- [x] **Step 4: Run diff and safety checks**

Run:

```bash
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|highFidelity|quality\\.fidelity" src/codegen src/mcp tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v10-0-high-fidelity-evaluation.md
```

Expected: diff check clean; singular `componentLibrary` appears only in historical docs or rejection checks; safety scan hits are limited to validators, tests, docs, smoke output names, high-fidelity implementation, and command names.

- [x] **Step 5: Update implementation status**

Add near the top of this plan:

```md
## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.0 read-only high-fidelity evaluation with source-traceable
layout regions, visual cluster mapping, advisory quality diagnostics, repair
suggestion evidence, README documentation, and smoke summary output.

Verification completed:

- `pnpm exec node --test tests/quality.test.js tests/vue-codegen.test.js` passed.
- `pnpm exec node scripts/smoke-agent.mjs` passed with `qualityGate.highFidelity`.
- `pnpm test` passed.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, validators, smoke, and high-fidelity implementation.
```

- [x] **Step 6: Commit status update**

```bash
git add docs/superpowers/plans/2026-07-05-pixelrosetta-v10-0-high-fidelity-evaluation.md
git commit -m "docs: record v10.0 verification"
```

---

## Self-Review Checklist

- v10.0 remains read-only for target projects.
- Existing score weights remain backward compatible.
- High-fidelity diagnostics feed repair suggestions but do not add guarded apply write classes.
- Browserless and missing-visual-evidence cases degrade honestly.
- Smoke exposes the new quality signal without requiring a browser.
- Existing v5-v9 tests and flows remain compatible.
