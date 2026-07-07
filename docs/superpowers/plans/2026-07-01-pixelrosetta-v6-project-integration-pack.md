# PixelRosetta v6 Project Integration Pack Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a reviewable Vue Project Integration Pack, Adapter SDK v2 metadata, binding memory, validation, and guarded apply flow on top of v5.1 project-aware binding.

**Architecture:** Keep Agent Page Spec, Vue SFC generation, and v5.1 project-aware reports as the factual lower layers. Add focused integration modules under `src/codegen/integration/`, normalize existing v1 adapters into SDK v2 without executing adapter code, then thread dry-run pack generation through Vue codegen, CLI, MCP, types, docs, and smoke tests. The guarded apply path is a separate command/tool that only applies accepted, validated plan actions inside the target project root.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, JSON-compatible protocols, Node `crypto` hashing, Node `fs/promises`, no runtime network access, no package installation.

## Global Constraints

- Default behavior must never mutate the target project.
- Apply behavior must only write project files through an explicit `apply-plan` command or `apply_integration_plan` MCP tool call.
- Component libraries must remain plural and can be selected per node.
- Styling policy order is existing project theme, adapter official defaults, generated theme patch, shared style override, component-scoped override, DOM fallback.
- Vue slots must remain explicit in adapter capability and validation diagnostics.
- Adapter SDK v2 adapters must be declarative JSON-compatible data and must not execute arbitrary JavaScript.
- No dependency installation, package-manager invocation, project bundling, or project code execution is allowed.
- Every project write must be path-contained under `projectRoot`.
- Every supported apply action must be explicitly accepted unless it is marked `autoSafe`.
- Every apply write must appear in `pixelrosetta.apply-report.json`.
- Existing v5 and v5.1 behavior must remain unchanged unless `integrationPack` or `apply-plan` is explicitly used.
- All new behavior must be covered by Node built-in test runner tests.

---

## File Structure

- Create `src/codegen/binding/adapter-sdk-v2.js`: schema constants, v1-to-v2 normalization, schema validation, and adapter catalog hashing.
- Create `src/codegen/integration/component-map.js`: reusable component binding signatures, generated component map payloads, optional binding memory loading, and memory matching.
- Create `src/codegen/integration/pack.js`: Project Integration Pack payload and artifact writer.
- Create `src/codegen/integration/validate.js`: integration plan and action validation, path containment, accepted-action checks, and preflight hash checks.
- Create `src/codegen/integration/apply.js`: guarded apply implementation for generated file writes and shared override file writes.
- Modify `src/codegen/binding/engine.js`: accept optional binding memory and surface memory match reasons.
- Modify `src/codegen/vue.js`: accept `integrationPack` and `bindingMemoryFile`, generate pack artifacts when requested, and keep old behavior unchanged when omitted.
- Modify `src/cli.js`: add `--integration-pack`, `--binding-memory-file`, and `apply-plan`.
- Modify `src/mcp/tools.js`: add `integrationPack`, `bindingMemoryFile`, and `apply_integration_plan`.
- Modify `src/types.d.ts`: add public types for Adapter SDK v2, integration pack, component map, validation, apply, and Vue options.
- Modify `README.md`: document v6 dry-run pack generation and guarded apply.
- Create `tests/integration-pack.test.js`: Adapter SDK v2, component map, pack builder, validator, and apply tests.
- Modify `tests/vue-codegen.test.js`: Vue codegen emits integration pack artifacts and preserves v5.1 behavior when not requested.
- Modify `tests/mcp.test.js`: MCP schema and tool pass-through tests for integration pack and apply.
- Modify `scripts/smoke-agent.mjs`: include one dry-run integration pack call in the local smoke test.

---

### Task 1: Adapter SDK v2 Normalizer And Validator

**Files:**
- Create: `src/codegen/binding/adapter-sdk-v2.js`
- Test: `tests/integration-pack.test.js`

**Interfaces:**
- Consumes:
  - v1 adapter objects shaped like `antDesignVueAdapter`, `vantAdapter`, and `project-local`.
- Produces:
  - `ADAPTER_SDK_V2_SCHEMA_VERSION = 'pixelrosetta.adapter.v2'`
  - `normalizeAdapterToV2(adapter): AdapterV2`
  - `validateAdapterV2(adapter): { valid: boolean, diagnostics: IntegrationDiagnostic[] }`
  - `adapterCatalogHash(adapter): string`

- [ ] **Step 1: Write failing Adapter SDK v2 tests**

Create `tests/integration-pack.test.js` with:

```js
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import {
  ADAPTER_SDK_V2_SCHEMA_VERSION,
  adapterCatalogHash,
  normalizeAdapterToV2,
  validateAdapterV2
} from '../src/codegen/binding/adapter-sdk-v2.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';

test('normalizeAdapterToV2 converts v1 Ant Design Vue catalog into Adapter SDK v2 data', () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  const button = adapter.components.find((component) => component.name === 'AButton');

  assert.equal(adapter.schemaVersion, ADAPTER_SDK_V2_SCHEMA_VERSION);
  assert.equal(adapter.adapterSdkVersion, 2);
  assert.equal(adapter.id, 'ant-design-vue');
  assert.equal(adapter.runtime, 'vue3');
  assert.equal(adapter.imports.AButton.source, 'ant-design-vue');
  assert.ok(button.roles.includes('button'));
  assert.equal(button.props.type.kind, 'enum');
  assert.ok(button.props.type.values.includes('primary'));
  assert.equal(button.slots.default.required, false);
  assert.ok(button.slots.default.accepts.includes('text'));
  assert.equal(button.stylePolicy.allowThemePatch, true);
  assert.equal(button.stylePolicy.allowSharedOverride, true);
  assert.equal(button.stylePolicy.allowComponentOverride, false);
});

test('validateAdapterV2 rejects missing component roles and unsafe executable fields', () => {
  const adapter = normalizeAdapterToV2(vantAdapter);
  adapter.components[0].roles = [];
  adapter.components[0].transform = '() => dangerous';

  const result = validateAdapterV2(adapter);

  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.componentRolesMissing'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'adapter.executableFieldRejected'));
});

test('adapterCatalogHash is deterministic for normalized adapter data', () => {
  const first = adapterCatalogHash(normalizeAdapterToV2(antDesignVueAdapter));
  const second = adapterCatalogHash(normalizeAdapterToV2(antDesignVueAdapter));

  assert.match(first, /^sha256:/);
  assert.equal(first, second);
});
```

- [ ] **Step 2: Run Adapter SDK tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/binding/adapter-sdk-v2.js`.

- [ ] **Step 3: Implement Adapter SDK v2 module**

Create `src/codegen/binding/adapter-sdk-v2.js`:

```js
import { createHash } from 'node:crypto';

export const ADAPTER_SDK_V2_SCHEMA_VERSION = 'pixelrosetta.adapter.v2';

const EXECUTABLE_FIELD_NAMES = new Set(['transform', 'render', 'setup', 'matcher', 'handler', 'factory']);

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function diagnostic(code, message, path = null, severity = 'error') {
  return { code, severity, message, ...(path ? { path } : {}) };
}

function normalizeProp(value) {
  if (Array.isArray(value)) {
    return { kind: 'enum', values: [...value] };
  }
  if (value === 'boolean') {
    return { kind: 'boolean' };
  }
  if (value === 'string') {
    return { kind: 'string' };
  }
  if (value && typeof value === 'object' && value.kind) {
    return value;
  }
  return { kind: 'unknown' };
}

function normalizeSlots(slots = []) {
  const normalized = {};
  const slotList = Array.isArray(slots) ? slots : Object.entries(slots).map(([name, value]) => ({ name, ...value }));
  for (const slot of slotList) {
    const name = slot.name ?? 'default';
    normalized[name] = {
      accepts: Array.isArray(slot.accepts) && slot.accepts.length ? slot.accepts : ['text', 'inline-node'],
      required: Boolean(slot.required),
      ...(slot.regionHints ? { regionHints: slot.regionHints } : {})
    };
  }
  if (!normalized.default) {
    normalized.default = { accepts: ['text', 'inline-node'], required: false };
  }
  return normalized;
}

function normalizeThemeCapabilities(adapter, component) {
  const tokenCapabilities = adapter.themeCapabilities?.tokens ?? {};
  const cssVarCapabilities = adapter.themeCapabilities?.cssVars ?? {};
  const capabilities = {};
  for (const [name] of Object.entries(tokenCapabilities)) {
    capabilities[name] = { kind: 'token', valueType: typeof adapter.defaultTheme?.[name] === 'number' ? 'number' : 'string' };
  }
  for (const [name, variable] of Object.entries(cssVarCapabilities)) {
    capabilities[name] = { kind: 'css-var', variable, valueType: 'string' };
  }
  return { ...capabilities, ...(component.themeCapabilities ?? {}) };
}

function normalizeStylePolicy(component) {
  const current = component.stylePolicy ?? {};
  const allowThemePatch = current.allowThemePatch ?? (current.mode === 'theme-first' || current.mode === undefined);
  return {
    allowThemePatch,
    allowSharedOverride: current.allowSharedOverride ?? true,
    allowComponentOverride: current.allowComponentOverride ?? false,
    blockedSelectors: current.blockedSelectors ?? [':deep', '::v-deep'],
    allowedProperties: current.allowedProperties ?? ['width', 'height', 'margin', 'font-size', 'border-radius']
  };
}

export function normalizeAdapterToV2(adapter) {
  return {
    schemaVersion: ADAPTER_SDK_V2_SCHEMA_VERSION,
    adapterSdkVersion: 2,
    id: adapter.id,
    displayName: adapter.displayName ?? adapter.id,
    runtime: adapter.runtime ?? 'vue3',
    libraryVersionRange: adapter.libraryVersionRange ?? 'project',
    imports: adapter.imports ?? {},
    defaultTheme: adapter.defaultTheme ?? {},
    components: (adapter.components ?? []).map((component) => ({
      name: component.name,
      roles: component.roles ?? [],
      props: Object.fromEntries(Object.entries(component.props ?? {}).map(([key, value]) => [key, normalizeProp(value)])),
      slots: normalizeSlots(component.slots),
      themeCapabilities: normalizeThemeCapabilities(adapter, component),
      stylePolicy: normalizeStylePolicy(component),
      evidence: component.evidence ?? [],
      reasons: component.reasons ?? [],
      diagnostics: component.diagnostics ?? [],
      sourceRefs: component.sourceRefs ?? []
    })),
    diagnostics: adapter.diagnostics ?? []
  };
}

function scanExecutableFields(value, path = '') {
  const diagnostics = [];
  if (!value || typeof value !== 'object') {
    return diagnostics;
  }
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (EXECUTABLE_FIELD_NAMES.has(key)) {
      diagnostics.push(diagnostic('adapter.executableFieldRejected', `Executable adapter field is not allowed: ${childPath}`, childPath));
    }
    diagnostics.push(...scanExecutableFields(child, childPath));
  }
  return diagnostics;
}

export function validateAdapterV2(adapter) {
  const diagnostics = [];
  if (adapter.schemaVersion !== ADAPTER_SDK_V2_SCHEMA_VERSION) {
    diagnostics.push(diagnostic('adapter.schemaVersionInvalid', 'Adapter schemaVersion must be pixelrosetta.adapter.v2'));
  }
  if (adapter.runtime !== 'vue3') {
    diagnostics.push(diagnostic('adapter.runtimeUnsupported', 'Adapter runtime must be vue3'));
  }
  for (const [index, component] of (adapter.components ?? []).entries()) {
    const basePath = `components.${index}`;
    if (!component.name) {
      diagnostics.push(diagnostic('adapter.componentNameMissing', 'Adapter component name is required', basePath));
    }
    if (!Array.isArray(component.roles) || component.roles.length === 0) {
      diagnostics.push(diagnostic('adapter.componentRolesMissing', 'Adapter component roles are required', `${basePath}.roles`));
    }
    if (!component.slots?.default) {
      diagnostics.push(diagnostic('adapter.defaultSlotMissing', 'Adapter component must declare default slot capability', `${basePath}.slots`));
    }
  }
  diagnostics.push(...scanExecutableFields(adapter));
  return { valid: diagnostics.length === 0, diagnostics };
}

export function adapterCatalogHash(adapter) {
  return `sha256:${createHash('sha256').update(stableJson(adapter)).digest('hex')}`;
}
```

- [ ] **Step 4: Run Adapter SDK tests to verify they pass**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js
```

Expected: PASS for the three Adapter SDK v2 tests.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/codegen/binding/adapter-sdk-v2.js tests/integration-pack.test.js
git commit -m "feat: add adapter sdk v2 normalizer"
```

---

### Task 2: Component Map And Binding Memory

**Files:**
- Create: `src/codegen/integration/component-map.js`
- Modify: `src/codegen/binding/engine.js`
- Test: `tests/integration-pack.test.js`
- Test: `tests/component-binding.test.js`

**Interfaces:**
- Consumes:
  - `bindingReport` from `bindPageSpecComponents`.
  - optional `bindingMemory` from a previous component map.
- Produces:
  - `buildComponentMap({ bindingReport, projectContext? }): ComponentMap`
  - `readComponentMap(filePath): Promise<ComponentMap | null>`
  - `matchBindingMemory({ semanticNode, candidate, bindingMemory }): ComponentMapEntry | null`
  - `bindSemanticNode({ semanticNode, adapters, config, themeResults?, bindingMemory? })`
  - `bindPageSpecComponents({ semanticNodes, adapters, config, themeResults?, bindingMemory? })`

- [ ] **Step 1: Add failing component map and memory tests**

Append to `tests/integration-pack.test.js`:

```js
import { bindSemanticNode } from '../src/codegen/binding/engine.js';
import { normalizeBindingConfig } from '../src/codegen/binding/protocol.js';
import { buildComponentMap, matchBindingMemory } from '../src/codegen/integration/component-map.js';

test('buildComponentMap stores reusable signatures from successful binding decisions', () => {
  const bindingReport = {
    decisions: [
      {
        semanticNode: {
          id: 'semantic-primary',
          role: 'button',
          intent: 'primary-action',
          visual: { height: 28, radius: 6, fill: '#2563eb' },
          content: { text: 'Save' },
          sourceLayerIds: ['save-button']
        },
        selected: { library: 'ant-design-vue', component: 'AButton', confidence: 0.93 },
        binding: {
          kind: 'library-component',
          library: 'ant-design-vue',
          component: 'AButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'Save' }
        },
        styleResolution: {
          themeTokensApplied: { controlHeight: 28 },
          propsApplied: { type: 'primary', size: 'small' },
          wrapperStyle: {}
        },
        fallback: false,
        reasons: ['role.button', 'intent.primary-action']
      }
    ]
  };

  const componentMap = buildComponentMap({ bindingReport });
  const entry = componentMap.entries[0];

  assert.equal(componentMap.schemaVersion, 'pixelrosetta.component-map.v1');
  assert.equal(entry.signature.role, 'button');
  assert.equal(entry.signature.intent, 'primary-action');
  assert.equal(entry.signature.visualBucket.height, 'small');
  assert.equal(entry.signature.visualBucket.fillFamily, 'primary');
  assert.equal(entry.binding.library, 'ant-design-vue');
  assert.equal(entry.binding.component, 'AButton');
  assert.equal(entry.binding.stylePolicy.themeFirst, true);
});

test('matchBindingMemory finds a compatible previous binding for a semantic candidate', () => {
  const bindingMemory = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: [
      {
        signature: {
          role: 'button',
          intent: 'primary-action',
          visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
        },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        },
        confidence: 0.91,
        evidence: ['previous.accepted.binding']
      }
    ]
  };
  const semanticNode = {
    role: 'button',
    intent: 'primary-action',
    visual: { height: 30, radius: 6, fill: '#2563eb' }
  };
  const match = matchBindingMemory({
    semanticNode,
    candidate: { library: 'vant', component: 'VanButton' },
    bindingMemory
  });

  assert.equal(match.binding.library, 'vant');
  assert.equal(match.binding.component, 'VanButton');
});
```

Append to `tests/component-binding.test.js`:

```js
test('binding engine uses binding memory to break otherwise close library ties', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 30, radius: 6, fill: '#2563eb' },
    sourceLayerIds: ['primary-submit']
  };
  const bindingMemory = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: [
      {
        signature: {
          role: 'button',
          intent: 'primary-action',
          visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
        },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        },
        confidence: 0.95,
        evidence: ['component-map.generated.json']
      }
    ]
  };

  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'ant-design-vue', priority: 80 },
        { id: 'vant', priority: 60 }
      ],
      threshold: 0.82
    }),
    themeResults: {},
    bindingMemory
  });

  assert.equal(decision.selected.library, 'vant');
  assert.equal(decision.selected.component, 'VanButton');
  assert.ok(decision.selected.reasons.includes('binding-memory.match'));
});
```

- [ ] **Step 2: Run component map tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/component-binding.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/integration/component-map.js` and missing memory behavior in the binding engine.

- [ ] **Step 3: Implement component map module**

Create `src/codegen/integration/component-map.js`:

```js
import { readFile } from 'node:fs/promises';

export const COMPONENT_MAP_SCHEMA_VERSION = 'pixelrosetta.component-map.v1';

function heightBucket(height) {
  if (height <= 32) {
    return 'small';
  }
  if (height <= 40) {
    return 'medium';
  }
  return 'large';
}

function radiusBucket(radius = 0) {
  if (radius <= 2) {
    return 'sharp';
  }
  if (radius <= 8) {
    return 'medium';
  }
  return 'round';
}

function fillFamily(fill = '') {
  const lower = String(fill).toLowerCase();
  if (['#1677ff', '#1989fa', '#2563eb', '#0ea5e9'].includes(lower)) {
    return 'primary';
  }
  if (!fill) {
    return 'neutral';
  }
  return 'custom';
}

export function signatureForSemanticNode(semanticNode) {
  return {
    role: semanticNode.role,
    intent: semanticNode.intent,
    visualBucket: {
      height: heightBucket(Number(semanticNode.visual?.height ?? 0)),
      radius: radiusBucket(Number(semanticNode.visual?.radius ?? 0)),
      fillFamily: fillFamily(semanticNode.visual?.fill)
    }
  };
}

function signatureMatches(left, right) {
  return left?.role === right?.role &&
    left?.intent === right?.intent &&
    left?.visualBucket?.height === right?.visualBucket?.height &&
    left?.visualBucket?.radius === right?.visualBucket?.radius &&
    left?.visualBucket?.fillFamily === right?.visualBucket?.fillFamily;
}

export function buildComponentMap({ bindingReport, projectContext = null } = {}) {
  const entries = [];
  for (const decision of bindingReport?.decisions ?? []) {
    if (decision.fallback || decision.binding?.kind !== 'library-component') {
      continue;
    }
    entries.push({
      signature: signatureForSemanticNode(decision.semanticNode),
      binding: {
        library: decision.binding.library,
        component: decision.binding.component,
        props: decision.binding.props ?? {},
        slots: Object.fromEntries(Object.keys(decision.binding.slots ?? { default: true }).map((slot) => [slot, slot === 'default' ? 'text' : 'node'])),
        stylePolicy: {
          themeFirst: true,
          allowSharedOverride: true,
          allowComponentOverride: false
        }
      },
      evidence: [
        ...(decision.reasons ?? []),
        ...(decision.selected?.evidence ?? [])
      ],
      confidence: decision.selected?.confidence ?? decision.binding.confidence ?? 0,
      sourceRefs: decision.selected?.sourceRefs ?? []
    });
  }
  return {
    schemaVersion: COMPONENT_MAP_SCHEMA_VERSION,
    projectFingerprint: projectContext?.projectFingerprint ?? null,
    entries
  };
}

export async function readComponentMap(filePath) {
  if (!filePath) {
    return null;
  }
  const parsed = JSON.parse(await readFile(filePath, 'utf8'));
  return parsed?.schemaVersion === COMPONENT_MAP_SCHEMA_VERSION ? parsed : null;
}

export function matchBindingMemory({ semanticNode, candidate, bindingMemory }) {
  if (!bindingMemory?.entries?.length) {
    return null;
  }
  const signature = signatureForSemanticNode(semanticNode);
  return bindingMemory.entries.find((entry) => (
    signatureMatches(entry.signature, signature) &&
    entry.binding?.library === candidate.library &&
    entry.binding?.component === candidate.component
  )) ?? null;
}
```

- [ ] **Step 4: Modify binding engine to accept memory**

In `src/codegen/binding/engine.js`, import the matcher:

```js
import { matchBindingMemory } from '../integration/component-map.js';
```

Change candidate construction inside `bindSemanticNode` so each candidate records memory:

```js
      const memoryMatch = matchBindingMemory({
        semanticNode,
        candidate: { library: adapter.id, component: component.name },
        bindingMemory
      });
      candidates.push({
        library: adapter.id,
        component: component.name,
        confidence: Math.min(0.99, confidence + (memoryMatch ? 0.04 : 0)),
        memoryMatched: Boolean(memoryMatch),
        adapter,
        componentCatalog: component,
        priority: libraryPriority(config, adapter.id),
        evidence: [...(component.evidence ?? []), ...(memoryMatch?.evidence ?? [])],
        diagnostics: component.diagnostics ?? [],
        sourceRefs: component.sourceRefs ?? [],
        reasons: [
          component.roles?.includes(semanticNode.role) ? `role.${semanticNode.role}` : null,
          component.roles?.includes(semanticNode.intent) ? `intent.${semanticNode.intent}` : null,
          memoryMatch ? 'binding-memory.match' : null,
          ...(component.reasons ?? [])
        ].filter(Boolean)
      });
```

Then update sorting:

```js
  candidates.sort((a, b) => (
    b.confidence - a.confidence ||
    Number(b.memoryMatched) - Number(a.memoryMatched) ||
    b.priority - a.priority
  ));
```

Update `publicCandidates` to include memory state:

```js
function publicCandidates(candidates) {
  return candidates.map(({ library, component, confidence, reasons, evidence, diagnostics, sourceRefs, memoryMatched }) => ({
    library,
    component,
    confidence,
    reasons,
    ...(memoryMatched ? { memoryMatched } : {}),
    ...(evidence?.length ? { evidence } : {}),
    ...(diagnostics?.length ? { diagnostics } : {}),
    ...(sourceRefs?.length ? { sourceRefs } : {})
  }));
}
```

Update exported function signatures:

```js
export function bindSemanticNode({ semanticNode, adapters, config, themeResults = {}, bindingMemory = null }) {
  // use bindingMemory in candidate construction
}

export function bindPageSpecComponents({ semanticNodes, adapters, config, themeResults = {}, bindingMemory = null }) {
  const decisions = semanticNodes.map((semanticNode) => bindSemanticNode({
    semanticNode,
    adapters,
    config,
    themeResults,
    bindingMemory
  }));
  // keep existing return shape
}
```

- [ ] **Step 5: Run component map and binding tests**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/component-binding.test.js
```

Expected: PASS for Adapter SDK, component map, and memory binding tests.

- [ ] **Step 6: Commit Task 2**

```bash
git add src/codegen/integration/component-map.js src/codegen/binding/engine.js tests/integration-pack.test.js tests/component-binding.test.js
git commit -m "feat: add vue component binding memory"
```

---

### Task 3: Integration Pack Builder

**Files:**
- Create: `src/codegen/integration/pack.js`
- Test: `tests/integration-pack.test.js`

**Interfaces:**
- Consumes:
  - `outDir`
  - `projectContext`
  - `adapters`
  - `themePatchPlan`
  - `sharedOverridesPlan`
  - `bindingReport`
  - `componentMap`
  - generated file list from Vue codegen
- Produces:
  - `buildIntegrationPackPayload(options): IntegrationPackPayload`
  - `writeIntegrationPack(options): Promise<{ files, integrationPlan, adapterLock, validationReport, componentMap, usageNotes }>`
  - artifacts:
    - `pixelrosetta.integration-plan.json`
    - `component-map.generated.json`
    - `adapter-lock.generated.json`
    - `integration-validation-report.json`
    - `usage-notes.md`
    - `patches/shared-overrides.generated.css`

- [ ] **Step 1: Add failing pack builder test**

Append to `tests/integration-pack.test.js`:

```js
import { writeIntegrationPack } from '../src/codegen/integration/pack.js';

test('writeIntegrationPack writes integration plan, component map, adapter lock, validation report, notes, and patches', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-'));
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-pack-project-'));
  const projectContext = {
    projectRoot,
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' },
    uiLibraries: [{ id: 'ant-design-vue', version: '^4.2.0', installed: true, evidence: ['package.json'] }],
    themeSources: [{ library: 'ant-design-vue', source: 'src/theme/antd.ts', tokens: { colorPrimary: '#1677ff' }, confidence: 0.8 }],
    diagnostics: []
  };
  const bindingReport = {
    decisions: [
      {
        semanticNode: { role: 'button', intent: 'primary-action', visual: { height: 28, radius: 6, fill: '#2563eb' } },
        selected: { library: 'ant-design-vue', component: 'AButton', confidence: 0.93 },
        binding: { kind: 'library-component', library: 'ant-design-vue', component: 'AButton', props: { type: 'primary' }, slots: { default: 'Save' } },
        styleResolution: { wrapperStyle: { height: '28px' }, propsApplied: { type: 'primary' } },
        fallback: false,
        reasons: ['role.button']
      }
    ]
  };
  const sharedOverridesPlan = {
    patches: [
      { id: 'override-a-button', selector: '.pr-bind-a-button', properties: { height: '28px' }, component: 'AButton', library: 'ant-design-vue', confidence: 0.72, reasons: ['stylePolicy.allowSharedOverride'], diagnostics: [], sourceRefs: [] }
    ],
    rejected: []
  };
  const themePatchPlan = {
    patches: [
      { id: 'theme-ant-design-vue-color-primary', library: 'ant-design-vue', targetFile: 'src/theme/antd.ts', strategy: 'theme-token', operation: 'set-token', path: 'colorPrimary', current: '#1677ff', suggested: '#2563eb', confidence: 0.84, reasons: ['design.colorPrimary'], diagnostics: [], sourceRefs: [] }
    ],
    diagnostics: []
  };
  const result = await writeIntegrationPack({
    outDir,
    designFile: 'fixtures/normalized/home.json',
    projectContext,
    adapters: [normalizeAdapterToV2(antDesignVueAdapter)],
    bindingReport,
    themePatchPlan,
    sharedOverridesPlan,
    generatedFiles: [{ path: join(outDir, 'App.vue'), role: 'vue-sfc' }]
  });

  assert.ok(result.files.some((file) => file.role === 'integration-plan'));
  assert.ok(result.files.some((file) => file.role === 'component-map'));
  assert.ok(result.files.some((file) => file.role === 'adapter-lock'));
  assert.ok(result.files.some((file) => file.role === 'integration-validation-report'));
  assert.ok(result.files.some((file) => file.role === 'usage-notes'));

  const plan = JSON.parse(await readFile(join(outDir, 'pixelrosetta.integration-plan.json'), 'utf8'));
  const componentMap = JSON.parse(await readFile(join(outDir, 'component-map.generated.json'), 'utf8'));
  const adapterLock = JSON.parse(await readFile(join(outDir, 'adapter-lock.generated.json'), 'utf8'));
  const overrideCss = await readFile(join(outDir, 'patches/shared-overrides.generated.css'), 'utf8');
  const notes = await readFile(join(outDir, 'usage-notes.md'), 'utf8');

  assert.equal(plan.schemaVersion, 'pixelrosetta.integration-plan.v1');
  assert.equal(plan.policy.defaultMode, 'dry-run');
  assert.equal(plan.policy.allowProjectWrites, false);
  assert.ok(plan.actions.some((action) => action.kind === 'theme-patch'));
  assert.ok(plan.actions.some((action) => action.kind === 'shared-style-override' && action.contentFile === 'patches/shared-overrides.generated.css'));
  assert.equal(componentMap.schemaVersion, 'pixelrosetta.component-map.v1');
  assert.equal(adapterLock.adapters[0].adapterSdkVersion, 2);
  assert.match(adapterLock.adapters[0].catalogHash, /^sha256:/);
  assert.match(overrideCss, /\.pr-bind-a-button/);
  assert.match(notes, /Project Integration Pack/);
});
```

- [ ] **Step 2: Run pack builder test to verify it fails**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/integration/pack.js`.

- [ ] **Step 3: Implement integration pack writer**

Create `src/codegen/integration/pack.js`:

```js
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { adapterCatalogHash, normalizeAdapterToV2 } from '../binding/adapter-sdk-v2.js';
import { buildComponentMap } from './component-map.js';

export const INTEGRATION_PLAN_SCHEMA_VERSION = 'pixelrosetta.integration-plan.v1';
export const ADAPTER_LOCK_SCHEMA_VERSION = 'pixelrosetta.adapter-lock.v1';

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashJson(value) {
  return `sha256:${createHash('sha256').update(stableJson(value)).digest('hex')}`;
}

function kebab(value) {
  return String(value ?? '').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function unixRelative(from, to) {
  return relative(from, to).split(sep).join('/');
}

function cssFromSharedOverrides(sharedOverridesPlan = {}) {
  return (sharedOverridesPlan.patches ?? []).map((patch) => {
    const declarations = Object.entries(patch.properties ?? {}).map(([property, value]) => `  ${property}: ${value};`).join('\n');
    return `${patch.selector} {\n${declarations}\n}`;
  }).join('\n\n');
}

function themeActions(themePatchPlan = {}) {
  return (themePatchPlan.patches ?? []).map((patch) => ({
    id: `action.${patch.id}`,
    kind: 'theme-patch',
    library: patch.library,
    targetPath: patch.targetFile,
    operation: patch.operation,
    risk: 'medium',
    confidence: patch.confidence ?? 0,
    requiresAcceptance: true,
    supported: false,
    evidence: patch.reasons ?? [],
    diagnostics: patch.diagnostics ?? []
  }));
}

function sharedOverrideActions(sharedOverridesPlan = {}) {
  if (!(sharedOverridesPlan.patches ?? []).length) {
    return [];
  }
  return [{
    id: 'action.styles.shared-overrides',
    kind: 'shared-style-override',
    targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
    operation: 'write-file',
    contentFile: 'patches/shared-overrides.generated.css',
    risk: 'low',
    confidence: Math.min(...sharedOverridesPlan.patches.map((patch) => patch.confidence ?? 0.7)),
    requiresAcceptance: true,
    supported: true,
    evidence: [...new Set(sharedOverridesPlan.patches.flatMap((patch) => patch.reasons ?? []))],
    diagnostics: sharedOverridesPlan.rejected ?? []
  }];
}

function usageNotes({ integrationPlan }) {
  const actionLines = integrationPlan.actions.map((action) => `- ${action.id}: ${action.kind} -> ${action.targetPath ?? 'review only'}`).join('\n');
  return [
    '# PixelRosetta Project Integration Pack',
    '',
    'This pack is dry-run output. It does not modify the target project until `apply-plan` or `apply_integration_plan` is called explicitly.',
    '',
    '## Actions',
    '',
    actionLines || '- No project actions were suggested.',
    '',
    '## Apply',
    '',
    'Use `pixelrosetta apply-plan <plan> --project-root <project> --accept <action-id>` for accepted supported actions.'
  ].join('\n');
}

export function buildIntegrationPackPayload({
  outDir,
  designFile = null,
  projectContext,
  adapters = [],
  bindingReport,
  themePatchPlan,
  sharedOverridesPlan,
  generatedFiles = [],
  componentMap = null
}) {
  const normalizedAdapters = adapters.map((adapter) => adapter.schemaVersion === 'pixelrosetta.adapter.v2' ? adapter : normalizeAdapterToV2(adapter));
  const resolvedComponentMap = componentMap ?? buildComponentMap({ bindingReport, projectContext });
  const adapterLock = {
    schemaVersion: ADAPTER_LOCK_SCHEMA_VERSION,
    runtime: 'vue3',
    adapters: normalizedAdapters.map((adapter) => ({
      id: adapter.id,
      adapterSdkVersion: 2,
      libraryVersionRange: adapter.libraryVersionRange,
      detectedLibraryVersion: projectContext?.dependencies?.[adapter.id] ?? null,
      catalogHash: adapterCatalogHash(adapter)
    }))
  };
  const actions = [
    ...themeActions(themePatchPlan),
    ...sharedOverrideActions(sharedOverridesPlan)
  ];
  const integrationPlan = {
    schemaVersion: INTEGRATION_PLAN_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    source: {
      designFile,
      pageSpecHash: null
    },
    project: {
      root: projectContext?.projectRoot ?? null,
      packageJsonHash: projectContext?.dependencies ? hashJson(projectContext.dependencies) : null,
      detectedVueVersion: projectContext?.dependencies?.vue ?? null
    },
    policy: {
      defaultMode: 'dry-run',
      allowProjectWrites: false,
      allowPackageInstall: false
    },
    actions,
    files: [
      ...generatedFiles.map((file) => ({ ...file, path: file.path?.startsWith(outDir) ? unixRelative(outDir, file.path) : file.path })),
      { path: 'component-map.generated.json', role: 'component-map' },
      { path: 'adapter-lock.generated.json', role: 'adapter-lock' },
      { path: 'integration-validation-report.json', role: 'integration-validation-report' },
      { path: 'usage-notes.md', role: 'usage-notes' }
    ],
    diagnostics: []
  };
  return {
    integrationPlan,
    componentMap: resolvedComponentMap,
    adapterLock,
    sharedOverridesCss: cssFromSharedOverrides(sharedOverridesPlan),
    validationReport: {
      schemaVersion: 'pixelrosetta.integration-validation.v1',
      status: 'pass',
      diagnostics: []
    }
  };
}

export async function writeIntegrationPack(options) {
  const payload = buildIntegrationPackPayload(options);
  const patchDir = join(options.outDir, 'patches');
  await mkdir(patchDir, { recursive: true });

  const planPath = join(options.outDir, 'pixelrosetta.integration-plan.json');
  const componentMapPath = join(options.outDir, 'component-map.generated.json');
  const adapterLockPath = join(options.outDir, 'adapter-lock.generated.json');
  const validationPath = join(options.outDir, 'integration-validation-report.json');
  const notesPath = join(options.outDir, 'usage-notes.md');
  const sharedCssPath = join(patchDir, 'shared-overrides.generated.css');
  const notes = usageNotes(payload);

  await writeFile(planPath, `${JSON.stringify(payload.integrationPlan, null, 2)}\n`, 'utf8');
  await writeFile(componentMapPath, `${JSON.stringify(payload.componentMap, null, 2)}\n`, 'utf8');
  await writeFile(adapterLockPath, `${JSON.stringify(payload.adapterLock, null, 2)}\n`, 'utf8');
  await writeFile(validationPath, `${JSON.stringify(payload.validationReport, null, 2)}\n`, 'utf8');
  await writeFile(notesPath, `${notes}\n`, 'utf8');
  await writeFile(sharedCssPath, `${payload.sharedOverridesCss}\n`, 'utf8');

  return {
    ...payload,
    usageNotes: notes,
    files: [
      { path: planPath, role: 'integration-plan' },
      { path: componentMapPath, role: 'component-map' },
      { path: adapterLockPath, role: 'adapter-lock' },
      { path: validationPath, role: 'integration-validation-report' },
      { path: notesPath, role: 'usage-notes' },
      { path: sharedCssPath, role: 'shared-overrides-css' }
    ]
  };
}
```

- [ ] **Step 4: Run pack builder tests**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js
```

Expected: PASS for Adapter SDK, component map, and pack builder tests.

- [ ] **Step 5: Commit Task 3**

```bash
git add src/codegen/integration/pack.js tests/integration-pack.test.js
git commit -m "feat: write vue integration pack artifacts"
```

---

### Task 4: Integration Validator

**Files:**
- Create: `src/codegen/integration/validate.js`
- Modify: `src/codegen/integration/pack.js`
- Test: `tests/integration-pack.test.js`

**Interfaces:**
- Consumes:
  - integration plan payloads
  - `projectRoot`
  - accepted action ids
- Produces:
  - `validateIntegrationPlan({ plan, projectRoot?, acceptedActionIds?, mode? }): Promise<ValidationReport>`
  - `assertInsideProject(projectRoot, relativePath): string`
  - `fileHash(filePath): Promise<string | null>`

- [ ] **Step 1: Add failing validator tests**

Append to `tests/integration-pack.test.js`:

```js
import { fileHash, validateIntegrationPlan } from '../src/codegen/integration/validate.js';

test('validateIntegrationPlan blocks path escapes and unaccepted required actions', async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-project-'));
  const plan = {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.escape',
        kind: 'shared-style-override',
        targetPath: '../outside.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      },
      {
        id: 'action.not-accepted',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  };

  const report = await validateIntegrationPlan({ plan, projectRoot, acceptedActionIds: [] });

  assert.equal(report.status, 'block');
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.code === 'integration.pathEscapesProject'));
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.code === 'integration.actionNotAccepted'));
});

test('validateIntegrationPlan detects preflight hash mismatch', async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-validate-hash-'));
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  const targetPath = join(projectRoot, 'src/styles/pixelrosetta.css');
  await writeFile(targetPath, '.old { color: red; }\n', 'utf8');
  const originalHash = await fileHash(targetPath);
  await writeFile(targetPath, '.changed { color: blue; }\n', 'utf8');
  const plan = {
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true,
        preflight: { targetHash: originalHash }
      }
    ]
  };

  const report = await validateIntegrationPlan({
    plan,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides']
  });

  assert.equal(report.status, 'block');
  assert.ok(report.diagnostics.some((diagnostic) => diagnostic.code === 'integration.preflightHashMismatch'));
});
```

- [ ] **Step 2: Run validator tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/integration/validate.js`.

- [ ] **Step 3: Implement validator**

Create `src/codegen/integration/validate.js`:

```js
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

export const INTEGRATION_VALIDATION_SCHEMA_VERSION = 'pixelrosetta.integration-validation.v1';

function diagnostic(code, severity, message, actionId = null, path = null) {
  return { code, severity, message, ...(actionId ? { actionId } : {}), ...(path ? { path } : {}) };
}

export function assertInsideProject(projectRoot, relativePath) {
  const root = resolve(projectRoot);
  const target = resolve(root, relativePath);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw new Error(`path escapes projectRoot: ${relativePath}`);
  }
  return target;
}

export async function fileHash(filePath) {
  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile()) {
    return null;
  }
  const content = await readFile(filePath);
  return `sha256:${createHash('sha256').update(content).digest('hex')}`;
}

function statusFromDiagnostics(diagnostics) {
  if (diagnostics.some((item) => item.severity === 'block')) {
    return 'block';
  }
  if (diagnostics.some((item) => item.severity === 'warn')) {
    return 'warn';
  }
  return 'pass';
}

export async function validateIntegrationPlan({
  plan,
  projectRoot = plan?.project?.root,
  acceptedActionIds = [],
  mode = 'apply'
} = {}) {
  const diagnostics = [];
  if (plan?.schemaVersion !== 'pixelrosetta.integration-plan.v1') {
    diagnostics.push(diagnostic('integration.schemaInvalid', 'block', 'Integration plan schemaVersion is invalid'));
  }
  if (!projectRoot || !plan?.project?.root || resolve(projectRoot) !== resolve(plan.project.root)) {
    diagnostics.push(diagnostic('integration.projectRootMismatch', 'block', 'Plan project root must match requested projectRoot'));
  }
  const accepted = new Set(acceptedActionIds);
  for (const action of plan?.actions ?? []) {
    if (action.targetPath) {
      try {
        const target = assertInsideProject(projectRoot, action.targetPath);
        if (action.preflight?.targetHash) {
          const currentHash = await fileHash(target);
          if (currentHash !== action.preflight.targetHash) {
            diagnostics.push(diagnostic('integration.preflightHashMismatch', 'block', `Preflight hash mismatch for ${action.targetPath}`, action.id, action.targetPath));
          }
        }
      } catch {
        diagnostics.push(diagnostic('integration.pathEscapesProject', 'block', `Action target escapes projectRoot: ${action.targetPath}`, action.id, action.targetPath));
      }
    }
    if (mode === 'apply' && action.requiresAcceptance && !action.autoSafe && !accepted.has(action.id)) {
      diagnostics.push(diagnostic('integration.actionNotAccepted', 'block', `Action requires explicit acceptance: ${action.id}`, action.id, action.targetPath ?? null));
    }
    if (mode === 'apply' && action.supported === false) {
      diagnostics.push(diagnostic('integration.actionUnsupported', 'warn', `Action is review-only in v6: ${action.id}`, action.id, action.targetPath ?? null));
    }
  }
  return {
    schemaVersion: INTEGRATION_VALIDATION_SCHEMA_VERSION,
    status: statusFromDiagnostics(diagnostics),
    diagnostics
  };
}
```

- [ ] **Step 4: Wire validator into pack writer**

In `src/codegen/integration/pack.js`, import validator:

```js
import { validateIntegrationPlan } from './validate.js';
```

After `const payload = buildIntegrationPackPayload(options);` in `writeIntegrationPack`, validate in dry-run mode:

```js
  payload.validationReport = await validateIntegrationPlan({
    plan: payload.integrationPlan,
    projectRoot: options.projectContext?.projectRoot,
    acceptedActionIds: [],
    mode: 'dry-run'
  });
```

The dry-run validation report may warn, but must not apply actions.

- [ ] **Step 5: Run validator tests**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js
```

Expected: PASS for Adapter SDK, component map, pack builder, and validator tests.

- [ ] **Step 6: Commit Task 4**

```bash
git add src/codegen/integration/validate.js src/codegen/integration/pack.js tests/integration-pack.test.js
git commit -m "feat: validate vue integration plans"
```

---

### Task 5: Vue Codegen, CLI, And MCP Dry-Run Pack Exposure

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Test: `tests/vue-codegen.test.js`
- Test: `tests/mcp.test.js`

**Interfaces:**
- Consumes:
  - `GenerateVueUiOptions.integrationPack?: boolean`
  - `GenerateVueUiOptions.bindingMemoryFile?: string | null`
- Produces:
  - Vue generation result includes integration pack files when requested.
  - CLI supports `--integration-pack` and `--binding-memory-file`.
  - MCP supports `integrationPack`, `bindingMemoryFile`, and returns pack files in structured content.

- [ ] **Step 1: Add failing Vue dry-run pack test**

Append to `tests/vue-codegen.test.js`:

```js
test('generateVueUi writes v6 integration pack artifacts only when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-pack-'));
  const projectRoot = await createProjectAwareVueProject();
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    projectRoot,
    integrationPack: true
  });

  const planPath = filePath(result, 'pixelrosetta.integration-plan.json');
  const componentMapPath = filePath(result, 'component-map.generated.json');
  const adapterLockPath = filePath(result, 'adapter-lock.generated.json');
  const validationPath = filePath(result, 'integration-validation-report.json');
  const notesPath = filePath(result, 'usage-notes.md');

  assert.equal(planPath, join(outDir, 'pixelrosetta.integration-plan.json'));
  assert.equal(componentMapPath, join(outDir, 'component-map.generated.json'));
  assert.equal(adapterLockPath, join(outDir, 'adapter-lock.generated.json'));
  assert.equal(validationPath, join(outDir, 'integration-validation-report.json'));
  assert.equal(notesPath, join(outDir, 'usage-notes.md'));

  const plan = JSON.parse(await readFile(planPath, 'utf8'));
  const report = JSON.parse(await readFile(filePath(result, 'generation-report.json'), 'utf8'));

  assert.equal(plan.policy.defaultMode, 'dry-run');
  assert.equal(plan.policy.allowProjectWrites, false);
  assert.ok(report.files.some((file) => file.role === 'integration-plan'));
});

test('generateVueUi still omits v6 integration pack when integrationPack is false', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-v6-no-pack-'));
  const projectRoot = await createProjectAwareVueProject();
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    projectRoot
  });

  assert.equal(filePath(result, 'pixelrosetta.integration-plan.json'), undefined);
  assert.equal(filePath(result, 'component-map.generated.json'), undefined);
  assert.equal(filePath(result, 'adapter-lock.generated.json'), undefined);
  assert.equal(filePath(result, 'integration-validation-report.json'), undefined);
});
```

- [ ] **Step 2: Add failing CLI and MCP dry-run pack tests**

Append to `tests/vue-codegen.test.js`:

```js
test('CLI convert passes integration pack and binding memory options to Vue generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-v6-pack-'));
  const projectRoot = await createProjectAwareVueProject();
  const memoryPath = join(outDir, 'memory.json');
  await writeFile(memoryPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: []
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'convert',
    fixturePath.pathname,
    '--target',
    'vue',
    '--vue-profile',
    'component',
    '--project-root',
    projectRoot,
    '--integration-pack',
    '--binding-memory-file',
    memoryPath,
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.ok(output.codegen.files.some((file) => file.path === join(outDir, 'pixelrosetta.integration-plan.json')));
  assert.ok(output.codegen.files.some((file) => file.path === join(outDir, 'component-map.generated.json')));
});
```

Modify `tests/mcp.test.js` expected tool list to include `apply_integration_plan` in Task 6; for this task append:

```js
test('convert_design_to_code MCP tool writes integration pack artifacts when requested', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-v6-pack-'));
  const projectRoot = await createMcpVueProject();
  const result = await callPixelRosettaTool('convert_design_to_code', {
    designFile: fixturePath.pathname,
    outDir,
    target: 'vue',
    vueProfile: 'component',
    projectRoot,
    integrationPack: true
  });

  assert.equal(result.structuredContent.codegen.target, 'vue');
  assert.ok(result.structuredContent.codegen.files.some((file) => file.path.endsWith('pixelrosetta.integration-plan.json')));
  assert.ok(result.structuredContent.codegen.files.some((file) => file.path.endsWith('component-map.generated.json')));
});
```

- [ ] **Step 3: Run dry-run exposure tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js tests/mcp.test.js
```

Expected: FAIL because `generateVueUi` does not accept `integrationPack` or `bindingMemoryFile`, and CLI/MCP do not pass those options.

- [ ] **Step 4: Modify Vue generator**

In `src/codegen/vue.js`, add imports:

```js
import { normalizeAdapterToV2 } from './binding/adapter-sdk-v2.js';
import { readComponentMap } from './integration/component-map.js';
import { writeIntegrationPack } from './integration/pack.js';
```

Update function signature:

```js
export async function generateVueUi(spec, {
  outDir,
  profile = 'absolute',
  componentBindingConfig = null,
  projectRoot = null,
  integrationPack = false,
  bindingMemoryFile = null
} = {}) {
```

Load memory before binding:

```js
  const bindingMemory = await readComponentMap(bindingMemoryFile);
```

Pass it into binding:

```js
  const bindingReport = profile === 'component'
    ? bindPageSpecComponents({
      semanticNodes,
      adapters,
      config: normalizedConfig,
      themeResults: themeReport.themeResults,
      bindingMemory
    })
    : null;
```

After project-aware reports are written, add:

```js
  if (integrationPack && projectContext && bindingReport) {
    const normalizedAdapters = adapters.map((adapter) => normalizeAdapterToV2(adapter));
    const pack = await writeIntegrationPack({
      outDir,
      designFile: spec.metadata?.source?.path ?? null,
      projectContext,
      adapters: normalizedAdapters,
      bindingReport,
      themePatchPlan,
      sharedOverridesPlan,
      generatedFiles: files
    });
    files.push(...pack.files);
    await writeGenerationReport({
      reportPath,
      report: {
        target: 'vue',
        profile,
        files,
        diagnostics,
        sourceLayerIds: spec.layoutTree?.sourceLayerIds ?? []
      }
    });
  }
```

Keep all existing behavior unchanged when `integrationPack` is false.

- [ ] **Step 5: Modify CLI**

In `src/cli.js`, update usage strings to mention:

```js
'pixelrosetta convert <design-file> --target react|vue --react-profile absolute|component --vue-profile absolute|component --component-binding-config <file> --project-root <dir> --integration-pack --binding-memory-file <file> --out <dir>',
'pixelrosetta apply-plan <integration-plan-json> --project-root <dir> --accept <action-id> --dry-run --out <dir>'
```

Add flag helper:

```js
function hasFlag(args, flagName) {
  return args.includes(flagName);
}

function readRepeatedFlag(args, flagName) {
  const values = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === flagName && args[index + 1]) {
      values.push(args[index + 1]);
    }
  }
  return values;
}
```

In `generateCommand` and `convertCommand`, read:

```js
  const integrationPack = hasFlag(args, '--integration-pack');
  const bindingMemoryFile = readFlag(args, '--binding-memory-file');
```

Pass Vue options:

```js
{ outDir, profile: vueProfile, componentBindingConfig, projectRoot, integrationPack, bindingMemoryFile }
```

- [ ] **Step 6: Modify MCP**

In `src/mcp/tools.js`, add schema properties to `generate_ui_code` and `convert_design_to_code`:

```js
integrationPack: { type: 'boolean', description: 'When true, write v6 Vue Project Integration Pack artifacts for dry-run review.' },
bindingMemoryFile: { type: 'string', description: 'Optional component-map.generated.json file to reuse previous project binding choices.' }
```

Pass Vue options in `generateTool` and `convertDesignToCodeTool`:

```js
integrationPack: Boolean(args.integrationPack),
bindingMemoryFile: args.bindingMemoryFile ?? null
```

- [ ] **Step 7: Run dry-run exposure tests**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js tests/mcp.test.js tests/integration-pack.test.js tests/component-binding.test.js
```

Expected: PASS.

- [ ] **Step 8: Commit Task 5**

```bash
git add src/codegen/vue.js src/cli.js src/mcp/tools.js tests/vue-codegen.test.js tests/mcp.test.js
git commit -m "feat: expose vue integration pack dry run"
```

---

### Task 6: Guarded Apply Command And MCP Tool

**Files:**
- Create: `src/codegen/integration/apply.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Test: `tests/integration-pack.test.js`
- Test: `tests/vue-codegen.test.js`
- Test: `tests/mcp.test.js`

**Interfaces:**
- Consumes:
  - `ApplyIntegrationPlanOptions`
  - integration plan file
  - target project root
  - accepted action ids
- Produces:
  - `applyIntegrationPlan({ planFile, projectRoot, acceptedActionIds, dryRun?, outDir? }): Promise<ApplyReport>`
  - CLI `apply-plan`
  - MCP `apply_integration_plan`

- [ ] **Step 1: Add failing apply tests**

Append to `tests/integration-pack.test.js`:

```js
import { applyIntegrationPlan } from '../src/codegen/integration/apply.js';

async function writeApplyFixture() {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-apply-pack-'));
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-apply-project-'));
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.pr-bind-a-button {\n  height: 28px;\n}\n', 'utf8');
  const planPath = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }, null, 2), 'utf8');
  return { outDir, projectRoot, planPath };
}

test('applyIntegrationPlan dry run reports accepted writes without mutating project', async () => {
  const { outDir, projectRoot, planPath } = await writeApplyFixture();
  const result = await applyIntegrationPlan({
    planFile: planPath,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides'],
    dryRun: true,
    outDir
  });

  assert.equal(result.status, 'pass');
  assert.equal(result.applied.length, 0);
  assert.equal(result.skipped[0].reason, 'dry-run');
  await assert.rejects(() => stat(join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css')), /ENOENT/);
});

test('applyIntegrationPlan writes only accepted supported actions under projectRoot', async () => {
  const { outDir, projectRoot, planPath } = await writeApplyFixture();
  const result = await applyIntegrationPlan({
    planFile: planPath,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides'],
    dryRun: false,
    outDir
  });

  const target = join(projectRoot, 'src/styles/pixelrosetta-shared-overrides.css');
  const css = await readFile(target, 'utf8');
  const report = JSON.parse(await readFile(join(outDir, 'pixelrosetta.apply-report.json'), 'utf8'));

  assert.equal(result.status, 'pass');
  assert.equal(result.applied[0].actionId, 'action.styles.shared-overrides');
  assert.match(css, /\.pr-bind-a-button/);
  assert.equal(report.applied[0].path, target);
});

test('applyIntegrationPlan rejects unaccepted action', async () => {
  const { projectRoot, planPath } = await writeApplyFixture();

  await assert.rejects(
    () => applyIntegrationPlan({ planFile: planPath, projectRoot, acceptedActionIds: [] }),
    /Integration plan validation failed/
  );
});
```

Append to `tests/vue-codegen.test.js`:

```js
test('CLI apply-plan dry run returns apply report without writing target project', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-apply-pack-'));
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-apply-project-'));
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.x { height: 28px; }\n', 'utf8');
  const planPath = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planPath, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'apply-plan',
    planPath,
    '--project-root',
    projectRoot,
    '--accept',
    'action.styles.shared-overrides',
    '--dry-run',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.equal(output.status, 'pass');
  assert.equal(output.applied.length, 0);
  assert.equal(output.skipped[0].reason, 'dry-run');
});
```

Modify `tests/mcp.test.js` expected tool list by inserting `apply_integration_plan` before `validate_page_spec`, then append:

```js
test('apply_integration_plan MCP tool applies accepted supported integration action', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-apply-pack-'));
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-apply-project-'));
  await mkdir(join(outDir, 'patches'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(outDir, 'patches/shared-overrides.generated.css'), '.mcp { height: 28px; }\n', 'utf8');
  const planFile = join(outDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    actions: [
      {
        id: 'action.styles.shared-overrides',
        kind: 'shared-style-override',
        targetPath: 'src/styles/pixelrosetta-shared-overrides.css',
        operation: 'write-file',
        contentFile: 'patches/shared-overrides.generated.css',
        requiresAcceptance: true,
        supported: true
      }
    ]
  }), 'utf8');

  const result = await callPixelRosettaTool('apply_integration_plan', {
    planFile,
    projectRoot,
    acceptedActionIds: ['action.styles.shared-overrides'],
    outDir
  });

  assert.equal(result.structuredContent.status, 'pass');
  assert.ok(result.structuredContent.applied.some((item) => item.actionId === 'action.styles.shared-overrides'));
});
```

- [ ] **Step 2: Run apply tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/integration/apply.js`, missing CLI command, and missing MCP tool.

- [ ] **Step 3: Implement guarded apply module**

Create `src/codegen/integration/apply.js`:

```js
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { assertInsideProject, validateIntegrationPlan } from './validate.js';

export const APPLY_REPORT_SCHEMA_VERSION = 'pixelrosetta.apply-report.v1';

function supportedWriteAction(action) {
  return ['create-generated-file', 'update-generated-file', 'shared-style-override'].includes(action.kind) &&
    action.operation === 'write-file' &&
    action.contentFile;
}

export async function applyIntegrationPlan({
  planFile,
  projectRoot,
  acceptedActionIds = [],
  dryRun = false,
  outDir = null
} = {}) {
  const planDir = dirname(resolve(planFile));
  const plan = JSON.parse(await readFile(planFile, 'utf8'));
  const validation = await validateIntegrationPlan({ plan, projectRoot, acceptedActionIds, mode: 'apply' });
  if (validation.diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    throw new Error(`Integration plan validation failed: ${validation.diagnostics.map((item) => item.code).join(', ')}`);
  }

  const applied = [];
  const skipped = [];
  const conflicts = [];

  for (const action of plan.actions ?? []) {
    if (!supportedWriteAction(action)) {
      skipped.push({ actionId: action.id, reason: 'unsupported', kind: action.kind });
      continue;
    }
    const target = assertInsideProject(projectRoot, action.targetPath);
    const contentPath = resolve(planDir, action.contentFile);
    const content = await readFile(contentPath, 'utf8');
    if (dryRun) {
      skipped.push({ actionId: action.id, reason: 'dry-run', path: target });
      continue;
    }
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
    applied.push({ actionId: action.id, path: target, bytes: Buffer.byteLength(content) });
  }

  const report = {
    schemaVersion: APPLY_REPORT_SCHEMA_VERSION,
    status: conflicts.length ? 'warn' : 'pass',
    dryRun,
    applied,
    skipped,
    conflicts,
    diagnostics: validation.diagnostics,
    touchedFiles: applied.map((item) => item.path)
  };
  const reportDir = outDir ?? planDir;
  await mkdir(reportDir, { recursive: true });
  await writeFile(join(reportDir, 'pixelrosetta.apply-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return report;
}
```

- [ ] **Step 4: Wire CLI apply-plan**

In `src/cli.js`, import:

```js
import { applyIntegrationPlan } from './codegen/integration/apply.js';
```

Add `applyPlanCommand`:

```js
async function applyPlanCommand(args) {
  const planFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const acceptedActionIds = readRepeatedFlag(args, '--accept');
  const dryRun = hasFlag(args, '--dry-run');
  const outDir = readFlag(args, '--out');
  if (!planFile || !projectRoot) {
    throw new Error('apply-plan requires <integration-plan-json> --project-root <dir>');
  }

  printJson(await applyIntegrationPlan({
    planFile,
    projectRoot,
    acceptedActionIds,
    dryRun,
    outDir
  }));
}
```

Add dispatch before `validate`:

```js
  if (command === 'apply-plan') {
    await applyPlanCommand(args);
    return;
  }
```

- [ ] **Step 5: Wire MCP apply tool**

In `src/mcp/tools.js`, import:

```js
import { applyIntegrationPlan } from '../codegen/integration/apply.js';
```

Add tool definition before `validate_page_spec`:

```js
{
  name: 'apply_integration_plan',
  description: 'Apply explicitly accepted, validated PixelRosetta Vue integration-plan actions to a target project.',
  inputSchema: {
    type: 'object',
    required: ['planFile', 'projectRoot'],
    properties: {
      planFile: { type: 'string', description: 'Path to pixelrosetta.integration-plan.json.' },
      projectRoot: { type: 'string', description: 'Target Vue project root. Must match the plan project root.' },
      acceptedActionIds: { type: 'array', items: { type: 'string' }, description: 'Action ids explicitly accepted for apply.' },
      dryRun: { type: 'boolean', description: 'When true, validate and report without writing project files.' },
      outDir: outDirProperty
    }
  }
}
```

Add dispatcher:

```js
  if (name === 'apply_integration_plan') {
    return toolResult(await applyIntegrationPlan({
      planFile: args.planFile,
      projectRoot: args.projectRoot,
      acceptedActionIds: args.acceptedActionIds ?? [],
      dryRun: Boolean(args.dryRun),
      outDir: args.outDir
    }));
  }
```

- [ ] **Step 6: Run apply tests**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
```

Expected: PASS.

- [ ] **Step 7: Commit Task 6**

```bash
git add src/codegen/integration/apply.js src/cli.js src/mcp/tools.js tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js
git commit -m "feat: add guarded integration plan apply"
```

---

### Task 7: Public Types, README, Smoke, And Final Verification

**Files:**
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Test: `tests/vue-codegen.test.js`
- Test: `tests/mcp.test.js`

**Interfaces:**
- Produces:
  - public TypeScript declarations for v6 options and reports.
  - README v6 usage examples.
  - smoke report includes dry-run integration pack artifact verification.

- [ ] **Step 1: Add type and docs assertions**

Append to `tests/vue-codegen.test.js`:

```js
test('public types document v6 Vue integration options', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(types, /integrationPack\?: boolean/);
  assert.match(types, /bindingMemoryFile\?: string \| null/);
  assert.match(types, /interface IntegrationPlan/);
  assert.match(types, /interface ApplyIntegrationPlanOptions/);
});

test('README documents v6 project integration pack commands', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(readme, /v6 Project Integration Pack/);
  assert.match(readme, /--integration-pack/);
  assert.match(readme, /apply-plan/);
  assert.match(readme, /apply_integration_plan/);
});
```

- [ ] **Step 2: Run type/docs tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js
```

Expected: FAIL because public types and README do not document v6 yet.

- [ ] **Step 3: Update public types**

In `src/types.d.ts`, extend Vue options:

```ts
export interface GenerateVueUiOptions {
  outDir: string;
  profile?: 'absolute' | 'component';
  componentBindingConfig?: ComponentBindingConfig | null;
  projectRoot?: string | null;
  integrationPack?: boolean;
  bindingMemoryFile?: string | null;
}
```

Add integration types:

```ts
export interface IntegrationDiagnostic {
  code: string;
  severity: 'warn' | 'block' | 'warning' | 'error';
  message: string;
  actionId?: string;
  path?: string;
}

export interface IntegrationAction {
  id: string;
  kind: 'create-generated-file' | 'update-generated-file' | 'theme-patch' | 'shared-style-override' | 'component-map-update' | 'manual-step';
  targetPath?: string | null;
  operation?: string;
  contentFile?: string;
  risk?: 'low' | 'medium' | 'high';
  confidence?: number;
  requiresAcceptance?: boolean;
  autoSafe?: boolean;
  supported?: boolean;
  evidence?: string[];
  diagnostics?: IntegrationDiagnostic[];
}

export interface IntegrationPlan {
  schemaVersion: 'pixelrosetta.integration-plan.v1';
  createdAt: string;
  source: Record<string, unknown>;
  project: Record<string, unknown>;
  policy: {
    defaultMode: 'dry-run';
    allowProjectWrites: false;
    allowPackageInstall: false;
  };
  actions: IntegrationAction[];
  files: Array<{ path: string; role: string }>;
  diagnostics: IntegrationDiagnostic[];
}

export interface ApplyIntegrationPlanOptions {
  planFile: string;
  projectRoot: string;
  acceptedActionIds: string[];
  dryRun?: boolean;
  outDir?: string | null;
}

export interface ApplyIntegrationPlanReport {
  schemaVersion: 'pixelrosetta.apply-report.v1';
  status: 'pass' | 'warn' | 'block';
  dryRun: boolean;
  applied: Array<{ actionId: string; path: string; bytes?: number }>;
  skipped: Array<{ actionId: string; reason: string; path?: string; kind?: string }>;
  conflicts: Array<Record<string, unknown>>;
  diagnostics: IntegrationDiagnostic[];
  touchedFiles: string[];
}
```

- [ ] **Step 4: Update README**

Add this section after v5.1:

````md
### v6 Project Integration Pack

Vue component generation can produce a dry-run Project Integration Pack:

```bash
node src/cli.js convert path/to/file.sketch \
  --target vue \
  --vue-profile component \
  --project-root /path/to/vue-project \
  --integration-pack \
  --out /tmp/pixelrosetta-vue
```

The pack writes `pixelrosetta.integration-plan.json`,
`component-map.generated.json`, `adapter-lock.generated.json`,
`integration-validation-report.json`, `usage-notes.md`, and `patches/`.
These files are review artifacts. Conversion does not modify the target
project.

Apply is explicit:

```bash
node src/cli.js apply-plan /tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json \
  --project-root /path/to/vue-project \
  --accept action.styles.shared-overrides
```

Agents can call `apply_integration_plan` with `planFile`, `projectRoot`, and
`acceptedActionIds` for the same guarded apply flow. PixelRosetta never installs
dependencies or executes target project code during conversion or apply.
````

- [ ] **Step 5: Update smoke**

In `scripts/smoke-agent.mjs`, add one `convert_design_to_code` call for Vue with `integrationPack: true` and a temporary minimal project root. Reuse existing fixture setup style in that script. The smoke assertion should check that returned files include:

```js
[
  'pixelrosetta.integration-plan.json',
  'component-map.generated.json',
  'adapter-lock.generated.json',
  'integration-validation-report.json'
]
```

If the smoke script currently builds a fixed call list, add the Vue integration call after the existing code generation smoke so browserless visual diagnostics remain unchanged.

- [ ] **Step 6: Run focused tests**

Run:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js tests/component-binding.test.js
```

Expected: PASS.

- [ ] **Step 7: Run full test suite**

Run:

```bash
pnpm test
```

Expected: PASS, all tests pass.

- [ ] **Step 8: Run agent smoke**

Run:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: JSON output with `"ok": true`. Browserless environments may still report `visual.browserUnavailable` or `visual.playwrightMissing` diagnostics.

- [ ] **Step 9: Run safety scans**

Run:

```bash
rg -n "componentLibrary\"" src tests README.md docs/superpowers/plans/2026-07-01-pixelrosetta-v6-project-integration-pack.md
```

Expected: no output.

Run:

```bash
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep" src/codegen src/mcp tests README.md
```

Expected: no runtime dependency install, project execution, destructive delete, or deep selector emission in v6 code paths. Test assertions may mention blocked selectors only as data.

- [ ] **Step 10: Commit Task 7**

```bash
git add src/types.d.ts README.md scripts/smoke-agent.mjs tests/vue-codegen.test.js tests/mcp.test.js
git commit -m "docs: document v6 integration pack"
```

---

## Final Verification

- [ ] Run focused v6 tests:

```bash
pnpm exec node --test tests/integration-pack.test.js tests/vue-codegen.test.js tests/mcp.test.js tests/component-binding.test.js
```

Expected: PASS.

- [ ] Run full suite:

```bash
pnpm test
```

Expected: PASS.

- [ ] Run smoke:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: JSON output with `"ok": true`; browserless visual diagnostics are acceptable.

- [ ] Run formatting/safety checks:

```bash
git diff --check
rg -n "componentLibrary\"" src tests README.md docs/superpowers/plans/2026-07-01-pixelrosetta-v6-project-integration-pack.md
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep" src/codegen src/mcp tests README.md
```

Expected: `git diff --check` clean; no singular `componentLibrary` config; no project execution, dependency install, destructive delete, or deep selector emission in runtime v6 paths.

---

## Implementation Notes

- Use `superpowers:subagent-driven-development` for execution unless the user asks for inline execution.
- Start implementation from a fresh worktree so the current `v1.0.0` workspace remains clean.
- Keep each task independently reviewable and commit after its focused tests pass.
- Do not push unless the user explicitly asks for a push.
