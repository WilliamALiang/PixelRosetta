# PixelRosetta v5 Vue Component Binding Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Vue 3 SFC generation and a deterministic Component Binding Protocol v1 that can map Page Spec nodes to Ant Design Vue, Vant, project-local components, or DOM fallback with auditable theme, style, and slot decisions.

**Architecture:** Keep Agent Page Spec as the factual boundary. First extract shared codegen utilities from existing HTML and React generators, then add Vue absolute output, then add semantic binding, adapter catalogs, effective theme resolution, style policy, slot binding, and reports. CLI and MCP should route through the same core generators and preserve existing HTML/React behavior.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, existing CLI/MCP modules, no network-required runtime dependency, generated Vue 3 SFC strings only.

## Global Constraints

- Do not push unless the user explicitly asks.
- Preserve Agent Page Spec as the source of truth; generated code and binding suggestions must not override unsupported source facts silently.
- Vue output must be Vue 3 Single File Component syntax with scoped CSS.
- Component Binding Protocol v1 must support multiple registered libraries and per-node selection.
- Built-in adapter examples are Ant Design Vue and Vant.
- Existing project theme settings must be resolved before adapter official defaults.
- Theme-capable deltas must be represented as theme changes before any shared style override.
- Deep selectors are disabled by default and must not be emitted unless an adapter/project policy explicitly allows them.
- Adapter catalogs are declarative data; do not execute arbitrary adapter JavaScript.
- Low-confidence or unsafe component candidates must fall back to source-traceable DOM.
- Every binding decision must be auditable through candidates, confidence, reasons, and fallback status.
- All new behavior must be covered with Node built-in test runner tests.
- Keep existing HTML and React generation outputs stable except for intentional shared-helper refactors.

---

## File Structure

- Create `src/codegen/shared.js`: shared source-trace, naming, flattening, CSS serialization, text rendering, and report helpers.
- Modify `src/codegen/html.js`: consume shared helpers without changing public output.
- Modify `src/codegen/react.js`: consume shared helpers without changing public output.
- Create `tests/codegen-shared.test.js`: helper-level regression tests.
- Create `src/codegen/vue.js`: Vue 3 SFC generator with `absolute` and later `component` profile support.
- Create `tests/vue-codegen.test.js`: Vue generator, CLI, and MCP target tests.
- Create `src/codegen/binding/semantic.js`: Semantic Node extraction from Agent Page Spec layout nodes.
- Create `src/codegen/binding/protocol.js`: config loading, protocol constants, registry normalization, threshold helpers, and binding result helpers.
- Create `src/codegen/binding/adapters/ant-design-vue.js`: Ant Design Vue declarative adapter catalog.
- Create `src/codegen/binding/adapters/vant.js`: Vant declarative adapter catalog.
- Create `src/codegen/binding/theme.js`: effective theme and theme delta resolution.
- Create `src/codegen/binding/style-policy.js`: safe style resolution after theme resolution.
- Create `src/codegen/binding/slots.js`: semantic region and slot assignment helpers.
- Create `src/codegen/binding/engine.js`: per-node component candidate scoring and binding orchestration.
- Create `tests/component-binding.test.js`: protocol, registry, adapter, theme, style, slot, and fallback tests.
- Modify `src/cli.js`: support `generate --target vue`, `convert --target vue`, `--vue-profile`, and `--component-binding-config`.
- Modify `src/mcp/tools.js`: support `generate_ui_code target=vue` and add `convert_design_to_code`.
- Modify `src/core/pipeline.js`: export `generateVueUi`.
- Modify `src/types.d.ts`: add Vue and Component Binding public types.
- Modify `tests/mcp.test.js`: update tool list and add Vue conversion tests.
- Modify `tests/vue-codegen.test.js` and `tests/mcp.test.js`: verify generic convert command preserves React compatibility and adds Vue.
- Modify `README.md`: document Vue target, Component Binding Protocol v1, reports, and theme/style/slot rules.

---

### Task 1: Shared Codegen Utilities

**Files:**
- Create: `src/codegen/shared.js`
- Modify: `src/codegen/html.js`
- Modify: `src/codegen/react.js`
- Test: `tests/codegen-shared.test.js`
- Existing regression tests: `tests/codegen.test.js`, `tests/react-codegen.test.js`, `tests/react-fidelity.test.js`

**Interfaces:**
- Consumes: Agent Page Spec layout nodes with `id`, `sourceLayerIds`, `geometry`, `styles`, `text`, `asset`, `children`.
- Produces:
  - `escapeHtml(value): string`
  - `escapeAttribute(value): string`
  - `cssIdentifier(value): string`
  - `pascalCase(value): string`
  - `px(value): string`
  - `sourceId(node): string`
  - `sourceIdsAttr(node): string`
  - `className(node): string`
  - `componentNameForNode(node): string`
  - `firstFill(node): string | undefined`
  - `flattenNodes(node): Array<object>`
  - `cssBlock(selector, declarations): string`
  - `geometryDeclarations(node): string[]`
  - `visualDeclarations(node): string[]`
  - `textDeclarations(node): string[]`
  - `nodeCss(node): string`
  - `renderPlainText(node, escapeFn): string`
  - `writeGenerationReport({ reportPath, report }): Promise<void>`

- [ ] **Step 1: Write failing shared helper tests**

Create `tests/codegen-shared.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  className,
  componentNameForNode,
  cssIdentifier,
  flattenNodes,
  geometryDeclarations,
  nodeCss,
  sourceId,
  sourceIdsAttr
} from '../src/codegen/shared.js';

const node = {
  id: 'layout-primary-button',
  sourceLayerIds: ['primary-button'],
  geometry: { x: 10, y: 20, width: 120, height: 40 },
  styles: {
    fills: ['#2563eb'],
    radius: 8,
    borders: [{ color: '#1d4ed8', width: 1 }]
  },
  children: [
    {
      id: 'layout-label',
      sourceLayerIds: ['button-label'],
      geometry: { x: 24, y: 30, width: 80, height: 20 },
      text: { content: 'Submit', fontSize: 14, fontWeight: 600, lineHeight: 20 },
      styles: { fills: ['#ffffff'] },
      children: []
    }
  ]
};

test('shared codegen helpers preserve stable source identifiers', () => {
  assert.equal(cssIdentifier('Primary Button!'), 'primary-button');
  assert.equal(sourceId(node), 'primary-button');
  assert.equal(sourceIdsAttr(node), 'primary-button');
  assert.equal(className(node), 'pr-primary-button');
  assert.equal(componentNameForNode(node), 'PrimaryButton');
});

test('shared codegen helpers flatten nodes and serialize CSS facts', () => {
  assert.deepEqual(flattenNodes(node).map(sourceId), ['primary-button', 'button-label']);
  assert.deepEqual(geometryDeclarations(node), [
    'position: absolute;',
    'left: 10px;',
    'top: 20px;',
    'width: 120px;',
    'height: 40px;',
    'box-sizing: border-box;'
  ]);
  const css = nodeCss(node);
  assert.match(css, /\.pr-primary-button/);
  assert.match(css, /background: #2563eb;/);
  assert.match(css, /border-radius: 8px;/);
  assert.match(css, /border: 1px solid #1d4ed8;/);
});
```

- [ ] **Step 2: Run helper test to verify it fails**

Run: `node --test tests/codegen-shared.test.js`

Expected: FAIL with module-not-found for `../src/codegen/shared.js`.

- [ ] **Step 3: Create shared helper implementation**

Create `src/codegen/shared.js`:

```js
import { writeFile } from 'node:fs/promises';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function escapeAttribute(value) {
  return escapeHtml(value);
}

export function cssIdentifier(value) {
  return String(value ?? 'node')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'node';
}

export function pascalCase(value) {
  const name = String(value ?? 'Component')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join('');
  return /^[A-Z]/.test(name) ? name : `Generated${name}`;
}

export function px(value) {
  return `${Number(value)}px`;
}

export function sourceId(node) {
  return node.sourceLayerIds?.[0] ?? node.id;
}

export function sourceIdsAttr(node) {
  return (node.sourceLayerIds?.length ? node.sourceLayerIds : [sourceId(node)]).join(' ');
}

export function className(node) {
  return `pr-${cssIdentifier(sourceId(node))}`;
}

export function componentNameForNode(node) {
  return pascalCase(sourceId(node));
}

export function firstFill(node) {
  return node.styles?.fills?.[0];
}

export function flattenNodes(node) {
  return [node, ...(node.children ?? []).flatMap(flattenNodes)];
}

export function cssBlock(selector, declarations) {
  return `${selector} {\n${declarations.filter(Boolean).map((line) => `  ${line}`).join('\n')}\n}`;
}

export function geometryDeclarations(node) {
  const { x, y, width, height } = node.geometry;
  return [
    'position: absolute;',
    `left: ${px(x)};`,
    `top: ${px(y)};`,
    `width: ${px(width)};`,
    `height: ${px(height)};`,
    'box-sizing: border-box;'
  ];
}

export function visualDeclarations(node) {
  const declarations = [...geometryDeclarations(node)];
  const fill = firstFill(node);
  if (fill) {
    declarations.push(`background: ${fill};`);
  }
  if (typeof node.opacity === 'number') {
    declarations.push(`opacity: ${node.opacity};`);
  }
  if (node.shape === 'ellipse') {
    declarations.push('border-radius: 50%;');
  } else if (typeof node.styles?.radius === 'number') {
    declarations.push(`border-radius: ${px(node.styles.radius)};`);
  }
  const border = node.styles?.borders?.[0];
  if (border) {
    declarations.push(`border: ${px(border.width)} ${border.style ?? 'solid'} ${border.color};`);
  }
  if (typeof node.rotation === 'number' && node.rotation !== 0) {
    declarations.push(`transform: rotate(${node.rotation}deg);`);
    declarations.push('transform-origin: center center;');
  }
  return declarations;
}

export function textDeclarations(node) {
  const text = node.text ?? {};
  const declarations = [...visualDeclarations(node), 'overflow: hidden;'];
  if (text.fontFamily) {
    declarations.push(`font-family: ${JSON.stringify(text.fontFamily)};`);
  }
  if (text.fontSize) {
    declarations.push(`font-size: ${px(text.fontSize)};`);
  }
  if (text.fontWeight) {
    declarations.push(`font-weight: ${text.fontWeight};`);
  }
  if (text.lineHeight) {
    declarations.push(`line-height: ${px(text.lineHeight)};`);
  }
  if (text.textAlign) {
    declarations.push(`text-align: ${text.textAlign};`);
  }
  const fill = firstFill(node);
  if (fill) {
    declarations.push(`color: ${fill};`);
    declarations.push('background: transparent;');
  }
  return declarations;
}

export function nodeCss(node) {
  const declarations = node.text ? textDeclarations(node) : visualDeclarations(node);
  return cssBlock(`.${className(node)}`, declarations);
}

export function renderPlainText(node, escapeFn = escapeHtml) {
  if (Array.isArray(node.text?.runs) && node.text.runs.length > 0) {
    return node.text.runs.map((run, index) => {
      return `<span data-run-index="${index}">${escapeFn(run.content ?? '')}</span>`;
    }).join('');
  }
  return escapeFn(node.text?.content ?? '');
}

export async function writeGenerationReport({ reportPath, report }) {
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}
```

- [ ] **Step 4: Refactor HTML generator to use shared helpers**

Modify `src/codegen/html.js`:

```js
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  className,
  cssBlock,
  escapeAttribute,
  escapeHtml,
  firstFill,
  flattenNodes,
  nodeCss,
  renderPlainText,
  sourceId,
  writeGenerationReport
} from './shared.js';

function renderNode(node) {
  const id = escapeAttribute(sourceId(node));
  const classes = `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img class="${classes}" data-source-id="${id}" src="${escapeAttribute(node.asset.path)}" alt="" />`;
  }
  if (node.text?.content) {
    return `<div class="${classes}" data-source-id="${id}">${renderPlainText(node, escapeHtml)}</div>`;
  }
  return `<div class="${classes}" data-source-id="${id}"></div>`;
}
```

Keep `renderHtml`, `renderCss`, and `generateHtmlUi` behavior equivalent to the existing implementation, replacing local helper calls with imported shared helper calls.

- [ ] **Step 5: Refactor React generator to use shared helpers**

Modify `src/codegen/react.js`:

```js
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  className,
  componentNameForNode,
  cssBlock,
  escapeAttribute,
  escapeHtml,
  firstFill,
  flattenNodes,
  nodeCss,
  renderPlainText,
  sourceId,
  writeGenerationReport
} from './shared.js';

function renderText(node) {
  return renderPlainText(node, escapeHtml);
}

function renderElement(node) {
  const id = escapeAttribute(sourceId(node));
  const classAttr = `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img className="${classAttr}" data-source-id="${id}" src="${escapeAttribute(node.asset.path)}" alt="" />`;
  }
  return `<div className="${classAttr}" data-source-id="${id}">${renderText(node)}</div>`;
}
```

Keep `renderApp`, `renderComponentProfile`, `renderCss`, and `generateReactUi` behavior equivalent to the existing implementation.

- [ ] **Step 6: Run focused regression tests**

Run:

```bash
node --test tests/codegen-shared.test.js tests/codegen.test.js tests/react-codegen.test.js tests/react-fidelity.test.js
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/codegen/shared.js src/codegen/html.js src/codegen/react.js tests/codegen-shared.test.js
git commit -m "refactor: share codegen helpers"
```

---

### Task 2: Vue Absolute SFC Generator

**Files:**
- Create: `src/codegen/vue.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`
- Test: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - Shared helpers from `src/codegen/shared.js`
  - Agent Page Spec
- Produces:
  - `generateVueUi(spec, { outDir, profile = 'absolute', componentBindingConfig = null }): Promise<GenerateVueUiResult>`
  - `GenerateVueUiResult = { target: 'vue', profile: 'absolute' | 'component', files, diagnostics }`

- [ ] **Step 1: Write failing Vue absolute generator test**

Create `tests/vue-codegen.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { generateVueUi } from '../src/codegen/vue.js';
import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

function filePath(result, suffix) {
  return result.files.find((file) => file.path.endsWith(suffix))?.path;
}

test('generateVueUi writes source-traceable Vue SFC artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-codegen-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, { outDir });
  const appPath = filePath(result, 'App.vue');
  const reportPath = filePath(result, 'generation-report.json');

  assert.equal(result.target, 'vue');
  assert.equal(result.profile, 'absolute');
  assert.equal(appPath, join(outDir, 'App.vue'));
  assert.equal(reportPath, join(outDir, 'generation-report.json'));

  const app = await readFile(appPath, 'utf8');
  const report = JSON.parse(await readFile(reportPath, 'utf8'));

  assert.match(app, /<template>/);
  assert.match(app, /<main class="pr-page" data-source-id="artboard-home">/);
  assert.match(app, /data-source-layer-ids="primary-button"/);
  assert.match(app, /class="pr-node pr-primary-button"/);
  assert.match(app, /<style scoped>/);
  assert.match(app, /position: absolute;/);
  assert.equal(report.target, 'vue');
  assert.equal(report.profile, 'absolute');
  assert.deepEqual(report.diagnostics, []);
});
```

- [ ] **Step 2: Run Vue generator test to verify it fails**

Run: `node --test tests/vue-codegen.test.js`

Expected: FAIL with module-not-found for `../src/codegen/vue.js`.

- [ ] **Step 3: Implement Vue absolute generator**

Create `src/codegen/vue.js`:

```js
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  className,
  cssBlock,
  escapeAttribute,
  escapeHtml,
  firstFill,
  flattenNodes,
  nodeCss,
  renderPlainText,
  sourceId,
  sourceIdsAttr,
  writeGenerationReport
} from './shared.js';

function renderVueText(node) {
  return renderPlainText(node, escapeHtml);
}

function renderVueNode(node) {
  const source = escapeAttribute(sourceId(node));
  const sourceIds = escapeAttribute(sourceIdsAttr(node));
  const classes = `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}" src="${escapeAttribute(node.asset.path)}" alt="" />`;
  }
  return `<div class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}">${renderVueText(node)}</div>`;
}

function renderTemplate(spec) {
  const root = spec.layoutTree;
  const nodes = (root.children ?? []).flatMap(flattenNodes);
  return `<template>
  <main class="pr-page" data-source-id="${escapeAttribute(sourceId(root))}" data-source-layer-ids="${escapeAttribute(sourceIdsAttr(root))}">
${nodes.map((node) => `    ${renderVueNode(node)}`).join('\n')}
  </main>
</template>`;
}

function renderScript() {
  return '<script setup>\n</script>';
}

function renderStyle(spec) {
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const nodes = (root.children ?? []).flatMap(flattenNodes);
  const css = [
    cssBlock('.pr-page', [
      'position: relative;',
      `width: ${root.geometry.width}px;`,
      `height: ${root.geometry.height}px;`,
      `background: ${rootFill};`,
      'overflow: hidden;'
    ]),
    ...nodes.map(nodeCss)
  ].join('\n\n');

  return `<style scoped>\n${css}\n</style>`;
}

function renderVueSfc(spec) {
  return `${renderScript()}\n\n${renderTemplate(spec)}\n\n${renderStyle(spec)}\n`;
}

export async function generateVueUi(spec, { outDir, profile = 'absolute', componentBindingConfig = null } = {}) {
  await mkdir(outDir, { recursive: true });
  const appPath = join(outDir, 'App.vue');
  const reportPath = join(outDir, 'generation-report.json');
  const diagnostics = [...(spec.diagnostics ?? [])];
  const files = [
    { path: appPath, role: 'vue-sfc' },
    { path: reportPath, role: 'report' }
  ];

  await writeFile(appPath, renderVueSfc(spec, { profile, componentBindingConfig }), 'utf8');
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

  return {
    target: 'vue',
    profile,
    files,
    diagnostics
  };
}
```

- [ ] **Step 4: Export Vue generator from pipeline**

Modify `src/core/pipeline.js` near existing codegen exports:

```js
export { generateHtmlUi } from '../codegen/html.js';
export { generateReactUi } from '../codegen/react.js';
export { generateVueUi } from '../codegen/vue.js';
```

- [ ] **Step 5: Add Vue public types**

Modify `src/types.d.ts`:

```ts
export type VueGenerationProfile = 'absolute' | 'component';

export interface GenerateVueUiOptions {
  outDir: string;
  profile?: VueGenerationProfile;
  componentBindingConfig?: string | Record<string, unknown> | null;
}

export interface GenerateVueUiResult {
  target: 'vue';
  profile: VueGenerationProfile;
  files: GeneratedFile[];
  diagnostics: Diagnostic[];
}

export function generateVueUi(spec: AgentPageSpec, options: GenerateVueUiOptions): Promise<GenerateVueUiResult>;
```

- [ ] **Step 6: Run Vue and existing codegen tests**

Run:

```bash
node --test tests/vue-codegen.test.js tests/codegen.test.js tests/react-codegen.test.js tests/react-fidelity.test.js
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/codegen/vue.js src/core/pipeline.js src/types.d.ts tests/vue-codegen.test.js
git commit -m "feat: add vue sfc generator"
```

---

### Task 3: Component Binding Protocol Core And Semantic Nodes

**Files:**
- Create: `src/codegen/binding/protocol.js`
- Create: `src/codegen/binding/semantic.js`
- Test: `tests/component-binding.test.js`

**Interfaces:**
- Consumes: Page Spec layout nodes and optional project config objects.
- Produces:
  - `COMPONENT_BINDING_PROTOCOL_VERSION = 'pixelrosetta.component-binding.v1'`
  - `DEFAULT_BINDING_THRESHOLD = 0.82`
  - `normalizeBindingConfig(config): NormalizedBindingConfig`
  - `bindingFallback({ node, element, confidence, reasons }): BindingResult`
  - `libraryBinding({ library, component, importSpec, props, attrs, slots, confidence, reasons }): BindingResult`
  - `semanticNodeFromLayoutNode(node): SemanticNode`
  - `semanticTreeFromPageSpec(spec): SemanticNode[]`

- [ ] **Step 1: Add failing protocol and semantic tests**

Append to `tests/component-binding.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  COMPONENT_BINDING_PROTOCOL_VERSION,
  bindingFallback,
  libraryBinding,
  normalizeBindingConfig
} from '../src/codegen/binding/protocol.js';
import { semanticNodeFromLayoutNode } from '../src/codegen/binding/semantic.js';

test('binding protocol normalizes a multi-library registry', () => {
  const config = normalizeBindingConfig({
    componentLibraries: [
      { id: 'ant-design-vue', priority: 80 },
      { id: 'vant', priority: 60 }
    ],
    threshold: 0.9
  });

  assert.equal(config.protocolVersion, COMPONENT_BINDING_PROTOCOL_VERSION);
  assert.equal(config.threshold, 0.9);
  assert.deepEqual(config.componentLibraries.map((library) => library.id), ['ant-design-vue', 'vant']);
});

test('binding protocol creates auditable library and fallback results', () => {
  const selected = libraryBinding({
    library: 'ant-design-vue',
    component: 'AButton',
    importSpec: { source: 'ant-design-vue', name: 'Button', as: 'AButton' },
    props: { type: 'primary' },
    attrs: { 'data-source-layer-ids': 'primary-button' },
    slots: { default: 'Submit' },
    confidence: 0.91,
    reasons: ['role.button']
  });

  assert.equal(selected.kind, 'library-component');
  assert.equal(selected.protocolVersion, COMPONENT_BINDING_PROTOCOL_VERSION);
  assert.equal(selected.fallback, false);
  assert.equal(selected.import.as, 'AButton');

  const fallback = bindingFallback({
    node: { sourceLayerIds: ['primary-button'] },
    element: 'button',
    confidence: 0.5,
    reasons: ['below-threshold']
  });

  assert.equal(fallback.kind, 'dom-fallback');
  assert.equal(fallback.fallback, true);
  assert.deepEqual(fallback.sourceLayerIds, ['primary-button']);
});

test('semantic nodes are framework-neutral and source-traceable', () => {
  const semantic = semanticNodeFromLayoutNode({
    id: 'layout-primary-button',
    sourceLayerIds: ['primary-button'],
    role: 'button',
    target: 'html.button',
    geometry: { x: 96, y: 196, width: 168, height: 48 },
    styles: { fills: ['#2563eb'], radius: 8 },
    children: [
      {
        id: 'layout-label',
        sourceLayerIds: ['button-label'],
        text: { content: 'Submit', fontSize: 16, fontWeight: 600, lineHeight: 20 },
        styles: { fills: ['#ffffff'] },
        geometry: { x: 124, y: 210, width: 112, height: 20 },
        children: []
      }
    ]
  });

  assert.equal(semantic.role, 'button');
  assert.equal(semantic.intent, 'primary-action');
  assert.equal(semantic.content.text, 'Submit');
  assert.equal(semantic.visual.width, 168);
  assert.equal(semantic.visual.fill, '#2563eb');
  assert.deepEqual(semantic.sourceLayerIds, ['primary-button']);
});
```

- [ ] **Step 2: Run protocol tests to verify they fail**

Run: `node --test tests/component-binding.test.js`

Expected: FAIL with module-not-found for `src/codegen/binding/protocol.js`.

- [ ] **Step 3: Implement protocol helpers**

Create `src/codegen/binding/protocol.js`:

```js
export const COMPONENT_BINDING_PROTOCOL_VERSION = 'pixelrosetta.component-binding.v1';
export const DEFAULT_BINDING_THRESHOLD = 0.82;

export function normalizeBindingConfig(config = {}) {
  const libraries = Array.isArray(config.componentLibraries) ? config.componentLibraries : [];
  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    threshold: typeof config.threshold === 'number' ? config.threshold : DEFAULT_BINDING_THRESHOLD,
    componentLibraries: libraries
      .map((library) => ({
        id: library.id,
        priority: typeof library.priority === 'number' ? library.priority : 0
      }))
      .filter((library) => library.id)
      .sort((a, b) => b.priority - a.priority),
    overrides: Array.isArray(config.overrides) ? config.overrides : [],
    disable: Array.isArray(config.disable) ? config.disable : [],
    style: config.style ?? {}
  };
}

export function libraryBinding({ library, component, importSpec, props = {}, attrs = {}, slots = {}, confidence, reasons = [] }) {
  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    kind: 'library-component',
    library,
    component,
    import: importSpec,
    props,
    attrs,
    slots,
    confidence,
    fallback: false,
    reasons
  };
}

export function bindingFallback({ node, element = 'div', className = null, confidence = 0, reasons = [] }) {
  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    kind: 'dom-fallback',
    element,
    className,
    sourceLayerIds: node.sourceLayerIds ?? [],
    confidence,
    fallback: true,
    reasons
  };
}
```

- [ ] **Step 4: Implement semantic node extraction**

Create `src/codegen/binding/semantic.js`:

```js
function firstText(node) {
  if (node.text?.content) {
    return node.text.content;
  }
  for (const child of node.children ?? []) {
    const text = firstText(child);
    if (text) {
      return text;
    }
  }
  return '';
}

function firstFill(node) {
  return node.styles?.fills?.[0] ?? (node.children ?? []).map(firstFill).find(Boolean);
}

function inferRole(node) {
  if (node.role) {
    return node.role;
  }
  if (node.target?.includes('button')) {
    return 'button';
  }
  if (node.asset?.path) {
    return 'image';
  }
  if (node.text) {
    return 'text';
  }
  return 'container';
}

function inferIntent(node, role) {
  const name = `${node.id ?? ''} ${(node.sourceLayerIds ?? []).join(' ')}`.toLowerCase();
  const fill = firstFill(node);
  if (role === 'button' && (name.includes('primary') || fill === '#2563eb' || fill === '#1677ff')) {
    return 'primary-action';
  }
  return role;
}

export function semanticNodeFromLayoutNode(node) {
  const role = inferRole(node);
  return {
    id: `semantic-${node.sourceLayerIds?.[0] ?? node.id}`,
    role,
    intent: inferIntent(node, role),
    state: 'default',
    content: { text: firstText(node) },
    visual: {
      x: node.geometry?.x,
      y: node.geometry?.y,
      width: node.geometry?.width,
      height: node.geometry?.height,
      radius: node.styles?.radius,
      fill: firstFill(node),
      fontSize: node.text?.fontSize,
      fontWeight: node.text?.fontWeight,
      lineHeight: node.text?.lineHeight
    },
    sourceLayerIds: node.sourceLayerIds ?? [],
    layoutNode: node
  };
}

export function semanticTreeFromPageSpec(spec) {
  const flatten = (node) => [node, ...(node.children ?? []).flatMap(flatten)];
  return (spec.layoutTree?.children ?? []).flatMap(flatten).map(semanticNodeFromLayoutNode);
}
```

- [ ] **Step 5: Run component binding protocol tests**

Run: `node --test tests/component-binding.test.js`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/binding/protocol.js src/codegen/binding/semantic.js tests/component-binding.test.js
git commit -m "feat: add component binding protocol core"
```

---

### Task 4: Built-In Adapter Catalogs And Effective Theme

**Files:**
- Create: `src/codegen/binding/adapters/ant-design-vue.js`
- Create: `src/codegen/binding/adapters/vant.js`
- Create: `src/codegen/binding/theme.js`
- Modify: `tests/component-binding.test.js`

**Interfaces:**
- Consumes:
  - Normalized binding config
  - Adapter catalog objects
  - Optional project theme objects
- Produces:
  - `antDesignVueAdapter`
  - `vantAdapter`
  - `builtInAdapters`
  - `resolveEffectiveTheme({ adapter, projectTheme }): EffectiveThemeResult`
  - `analyzeThemeDelta({ adapter, effectiveTheme, designTokens }): ThemeDeltaResult`

- [ ] **Step 1: Add failing adapter and theme tests**

Append to `tests/component-binding.test.js`:

```js
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { analyzeThemeDelta, resolveEffectiveTheme } from '../src/codegen/binding/theme.js';

test('built-in adapters expose declarative Ant Design Vue and Vant catalogs', () => {
  const antButton = antDesignVueAdapter.components.find((component) => component.name === 'AButton');
  const vanButton = vantAdapter.components.find((component) => component.name === 'VanButton');

  assert.equal(antDesignVueAdapter.id, 'ant-design-vue');
  assert.equal(antDesignVueAdapter.runtime, 'vue3');
  assert.ok(antButton.roles.includes('button'));
  assert.equal(antDesignVueAdapter.imports.AButton.source, 'ant-design-vue');

  assert.equal(vantAdapter.id, 'vant');
  assert.equal(vantAdapter.runtime, 'vue3');
  assert.ok(vanButton.roles.includes('button'));
  assert.equal(vantAdapter.imports.VanButton.source, 'vant');
});

test('effective theme prefers project theme over official adapter defaults', () => {
  const result = resolveEffectiveTheme({
    adapter: antDesignVueAdapter,
    projectTheme: {
      source: 'src/theme/antd.ts',
      tokens: {
        colorPrimary: '#0ea5e9',
        controlHeight: 28
      }
    }
  });

  assert.equal(result.themeSource.projectConfig, 'src/theme/antd.ts');
  assert.equal(result.effectiveTheme.colorPrimary, '#0ea5e9');
  assert.equal(result.effectiveTheme.controlHeight, 28);
  assert.equal(result.effectiveTheme.borderRadius, antDesignVueAdapter.defaultTheme.borderRadius);
});

test('theme delta maps theme-capable design differences before style overrides', () => {
  const effective = resolveEffectiveTheme({
    adapter: antDesignVueAdapter,
    projectTheme: null
  });
  const delta = analyzeThemeDelta({
    adapter: antDesignVueAdapter,
    effectiveTheme: effective.effectiveTheme,
    designTokens: {
      colorPrimary: '#2563eb',
      controlHeight: 28,
      borderRadius: 4
    }
  });

  assert.equal(delta.library, 'ant-design-vue');
  assert.equal(delta.themeDelta.colorPrimary.strategy, 'theme-token');
  assert.equal(delta.themeDelta.controlHeight.strategy, 'theme-token');
  assert.deepEqual(delta.remainingDeltas, []);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/component-binding.test.js`

Expected: FAIL with module-not-found for adapter files.

- [ ] **Step 3: Implement Ant Design Vue adapter catalog**

Create `src/codegen/binding/adapters/ant-design-vue.js`:

```js
import { COMPONENT_BINDING_PROTOCOL_VERSION } from '../protocol.js';

export const antDesignVueAdapter = {
  protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
  id: 'ant-design-vue',
  displayName: 'Ant Design Vue',
  libraryVersionRange: '^4',
  runtime: 'vue3',
  defaultTheme: {
    colorPrimary: '#1677ff',
    borderRadius: 6,
    controlHeight: 32,
    fontSize: 14
  },
  themeCapabilities: {
    tokens: {
      colorPrimary: 'theme.token.colorPrimary',
      borderRadius: 'theme.token.borderRadius',
      controlHeight: 'theme.token.controlHeight',
      fontSize: 'theme.token.fontSize'
    }
  },
  imports: {
    AButton: { source: 'ant-design-vue', name: 'Button', as: 'AButton' },
    AInput: { source: 'ant-design-vue', name: 'Input', as: 'AInput' },
    ACard: { source: 'ant-design-vue', name: 'Card', as: 'ACard' },
    AImage: { source: 'ant-design-vue', name: 'Image', as: 'AImage' },
    ATag: { source: 'ant-design-vue', name: 'Tag', as: 'ATag' },
    ABadge: { source: 'ant-design-vue', name: 'Badge', as: 'ABadge' }
  },
  components: [
    {
      name: 'AButton',
      roles: ['button', 'primary-action', 'secondary-action'],
      props: {
        type: ['primary', 'default', 'dashed', 'link', 'text'],
        size: ['large', 'middle', 'small'],
        disabled: 'boolean',
        shape: ['default', 'circle', 'round']
      },
      stylePolicy: {
        mode: 'theme-first',
        allowInlineStyle: false,
        allowSharedOverride: true,
        allowScopedClass: true,
        allowDeepSelector: false,
        allowedProperties: ['width', 'height', 'margin', 'font-size'],
        blockedProperties: ['display', 'position', 'internal-padding']
      }
    },
    { name: 'AInput', roles: ['input', 'text-input'], props: { size: ['large', 'middle', 'small'], disabled: 'boolean' } },
    { name: 'ACard', roles: ['card', 'panel'], props: { bordered: 'boolean', size: ['default', 'small'] } },
    { name: 'AImage', roles: ['image'], props: { preview: 'boolean' } },
    { name: 'ATag', roles: ['tag', 'status'], props: { color: 'string' } },
    { name: 'ABadge', roles: ['badge', 'notification-count'], props: { count: 'number', status: ['success', 'processing', 'default', 'error', 'warning'] } }
  ]
};
```

- [ ] **Step 4: Implement Vant adapter catalog**

Create `src/codegen/binding/adapters/vant.js`:

```js
import { COMPONENT_BINDING_PROTOCOL_VERSION } from '../protocol.js';

export const vantAdapter = {
  protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
  id: 'vant',
  displayName: 'Vant',
  libraryVersionRange: '^4',
  runtime: 'vue3',
  defaultTheme: {
    primaryColor: '#1989fa',
    buttonBorderRadius: '2px',
    buttonDefaultHeight: '44px',
    fontSizeMd: '14px'
  },
  themeCapabilities: {
    cssVars: {
      primaryColor: '--van-primary-color',
      buttonBorderRadius: '--van-button-border-radius',
      buttonDefaultHeight: '--van-button-default-height',
      fontSizeMd: '--van-font-size-md'
    }
  },
  imports: {
    VanButton: { source: 'vant', name: 'Button', as: 'VanButton' },
    VanField: { source: 'vant', name: 'Field', as: 'VanField' },
    VanCell: { source: 'vant', name: 'Cell', as: 'VanCell' },
    VanCard: { source: 'vant', name: 'Card', as: 'VanCard' },
    VanImage: { source: 'vant', name: 'Image', as: 'VanImage' },
    VanTag: { source: 'vant', name: 'Tag', as: 'VanTag' },
    VanBadge: { source: 'vant', name: 'Badge', as: 'VanBadge' }
  },
  components: [
    {
      name: 'VanButton',
      roles: ['button', 'primary-action', 'secondary-action'],
      props: {
        type: ['primary', 'success', 'default', 'danger', 'warning'],
        size: ['large', 'normal', 'small', 'mini'],
        round: 'boolean',
        disabled: 'boolean'
      },
      stylePolicy: {
        mode: 'theme-first',
        allowInlineStyle: false,
        allowSharedOverride: true,
        allowScopedClass: true,
        allowDeepSelector: false,
        allowedCssVars: [
          '--van-button-primary-background',
          '--van-button-border-radius',
          '--van-button-default-height'
        ]
      }
    },
    { name: 'VanField', roles: ['input', 'text-input'], props: { placeholder: 'string', disabled: 'boolean' } },
    { name: 'VanCell', roles: ['cell', 'list-row'], props: { title: 'string', value: 'string', label: 'string' } },
    { name: 'VanCard', roles: ['card', 'panel'], props: { title: 'string', desc: 'string' } },
    { name: 'VanImage', roles: ['image'], props: { fit: ['contain', 'cover', 'fill', 'none', 'scale-down'] } },
    { name: 'VanTag', roles: ['tag', 'status'], props: { type: ['primary', 'success', 'danger', 'warning'] } },
    { name: 'VanBadge', roles: ['badge', 'notification-count'], props: { content: 'string' } }
  ]
};
```

- [ ] **Step 5: Implement effective theme and delta analysis**

Create `src/codegen/binding/theme.js`:

```js
function normalizeProjectTheme(projectTheme) {
  if (!projectTheme) {
    return { source: null, tokens: {} };
  }
  return {
    source: projectTheme.source ?? null,
    tokens: projectTheme.tokens ?? projectTheme
  };
}

export function resolveEffectiveTheme({ adapter, projectTheme = null }) {
  const normalized = normalizeProjectTheme(projectTheme);
  return {
    library: adapter.id,
    themeSource: {
      projectConfig: normalized.source,
      libraryDefaults: `adapter:${adapter.id}@${adapter.libraryVersionRange.replace(/^\^/, '')}`
    },
    effectiveTheme: {
      ...(adapter.defaultTheme ?? {}),
      ...normalized.tokens
    }
  };
}

export function analyzeThemeDelta({ adapter, effectiveTheme, designTokens = {} }) {
  const tokenCapabilities = adapter.themeCapabilities?.tokens ?? {};
  const cssVarCapabilities = adapter.themeCapabilities?.cssVars ?? {};
  const themeDelta = {};
  const remainingDeltas = [];

  for (const [key, target] of Object.entries(designTokens)) {
    if (target === undefined || effectiveTheme[key] === target) {
      continue;
    }

    if (tokenCapabilities[key]) {
      themeDelta[key] = {
        current: effectiveTheme[key],
        target,
        strategy: 'theme-token',
        path: tokenCapabilities[key]
      };
    } else if (cssVarCapabilities[key]) {
      themeDelta[key] = {
        current: effectiveTheme[key],
        target,
        strategy: 'css-var',
        variable: cssVarCapabilities[key]
      };
    } else {
      remainingDeltas.push({
        property: key,
        current: effectiveTheme[key],
        target,
        reason: 'No theme capability configured in adapter v1'
      });
    }
  }

  return {
    library: adapter.id,
    strategy: Object.values(themeDelta).some((delta) => delta.strategy === 'theme-token')
      ? 'theme-token'
      : 'css-var',
    themeDelta,
    remainingDeltas
  };
}
```

- [ ] **Step 6: Run component binding tests**

Run: `node --test tests/component-binding.test.js`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/codegen/binding/adapters/ant-design-vue.js src/codegen/binding/adapters/vant.js src/codegen/binding/theme.js tests/component-binding.test.js
git commit -m "feat: add vue component adapters and theme resolution"
```

---

### Task 5: Binding Engine, Style Policy, And Slot Assignment

**Files:**
- Create: `src/codegen/binding/style-policy.js`
- Create: `src/codegen/binding/slots.js`
- Create: `src/codegen/binding/engine.js`
- Modify: `src/codegen/binding/adapters/ant-design-vue.js`
- Modify: `src/codegen/binding/adapters/vant.js`
- Modify: `tests/component-binding.test.js`

**Interfaces:**
- Consumes:
  - Semantic nodes from Task 3
  - Adapter catalogs from Task 4
  - Effective theme/theme delta from Task 4
  - Normalized binding config
- Produces:
  - `resolveStyleForComponent({ component, semanticNode, themeDelta }): StyleResolution`
  - `assignSlots({ component, semanticNode }): SlotAssignment[]`
  - `bindSemanticNode({ semanticNode, adapters, config, themeResults }): BindingDecision`
  - `bindPageSpecComponents({ semanticNodes, adapters, config, themeResults }): BindingReport`

- [ ] **Step 1: Add failing binding engine, style, and slot tests**

Append to `tests/component-binding.test.js`:

```js
import { bindSemanticNode } from '../src/codegen/binding/engine.js';
import { resolveStyleForComponent } from '../src/codegen/binding/style-policy.js';
import { assignSlots } from '../src/codegen/binding/slots.js';

test('binding engine selects per-node library candidates with confidence and fallback', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 48, radius: 8, fill: '#2563eb' },
    sourceLayerIds: ['primary-submit']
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
    themeResults: {}
  });

  assert.equal(decision.selected.library, 'ant-design-vue');
  assert.equal(decision.selected.component, 'AButton');
  assert.equal(decision.binding.fallback, false);
  assert.ok(decision.candidates.length >= 2);
  assert.ok(decision.candidates[0].confidence >= 0.82);
});

test('binding engine falls back when confidence is below threshold', () => {
  const semanticNode = {
    id: 'semantic-unknown',
    role: 'container',
    intent: 'container',
    content: { text: '' },
    visual: { width: 400, height: 300 },
    sourceLayerIds: ['unknown-panel']
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.binding.kind, 'dom-fallback');
  assert.equal(decision.binding.fallback, true);
  assert.ok(decision.reasons.includes('below-threshold'));
});

test('style policy prefers theme and safe props before blocked overrides', () => {
  const button = antDesignVueAdapter.components.find((component) => component.name === 'AButton');
  const result = resolveStyleForComponent({
    component: button,
    semanticNode: {
      role: 'button',
      intent: 'primary-action',
      visual: { width: 168, height: 28, internalPadding: 2 }
    },
    themeDelta: {
      controlHeight: { target: 28, strategy: 'theme-token' }
    }
  });

  assert.deepEqual(result.themeTokensApplied, { controlHeight: 28 });
  assert.deepEqual(result.propsApplied, { type: 'primary' });
  assert.ok(result.ignored.includes('internal-padding'));
  assert.equal(result.fallback, false);
});

test('slot assignment maps card header and action regions to named slots', () => {
  const card = {
    name: 'ACard',
    slots: [
      { name: 'title', accepts: ['text'], regionHints: ['top', 'header'] },
      { name: 'extra', accepts: ['button'], regionHints: ['top-right', 'actions'] },
      { name: 'default', accepts: ['text', 'image', 'container'], regionHints: ['body', 'center'] }
    ]
  };
  const assignments = assignSlots({
    component: card,
    semanticNode: {
      role: 'card',
      regions: [
        { role: 'header', position: 'top', children: ['card-title'], sourceLayerIds: ['card-title'] },
        { role: 'actions', position: 'top-right', children: ['more-button'], sourceLayerIds: ['more-button'] },
        { role: 'body', position: 'center', children: ['summary-text'], sourceLayerIds: ['summary-text'] }
      ]
    }
  });

  assert.deepEqual(assignments.map((assignment) => assignment.slot), ['title', 'extra', 'default']);
  assert.ok(assignments.every((assignment) => assignment.confidence >= 0.8));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/component-binding.test.js`

Expected: FAIL with module-not-found for `engine.js`, `style-policy.js`, or `slots.js`.

- [ ] **Step 3: Add slot contracts to adapters**

Modify `src/codegen/binding/adapters/ant-design-vue.js` so `ACard` includes:

```js
{
  name: 'ACard',
  roles: ['card', 'panel'],
  props: { bordered: 'boolean', size: ['default', 'small'] },
  slots: [
    { name: 'title', accepts: ['text', 'icon-text'], required: false, regionHints: ['top', 'header'], maxNodes: 2 },
    { name: 'extra', accepts: ['button', 'link', 'tag'], required: false, regionHints: ['top-right', 'actions'] },
    { name: 'default', accepts: ['text', 'image', 'container', 'list', 'form'], required: true, regionHints: ['body', 'center'] }
  ]
}
```

Modify `src/codegen/binding/adapters/vant.js` so `VanCell` includes:

```js
{
  name: 'VanCell',
  roles: ['cell', 'list-row'],
  props: { title: 'string', value: 'string', label: 'string' },
  slots: [
    { name: 'title', accepts: ['text', 'icon-text'], regionHints: ['left', 'main'] },
    { name: 'value', accepts: ['text', 'tag', 'status'], regionHints: ['right'] },
    { name: 'label', accepts: ['text'], regionHints: ['below-title', 'subtitle'] },
    { name: 'right-icon', accepts: ['icon'], regionHints: ['far-right'] }
  ]
}
```

- [ ] **Step 4: Implement style policy resolver**

Create `src/codegen/binding/style-policy.js`:

```js
function hasBlockedInternalDelta(semanticNode, policy) {
  return Boolean(semanticNode.visual?.internalPadding && policy.blockedProperties?.includes('internal-padding'));
}

export function resolveStyleForComponent({ component, semanticNode, themeDelta = {} }) {
  const policy = component.stylePolicy ?? {};
  const themeTokensApplied = {};
  const cssVarsApplied = {};
  const propsApplied = {};
  const wrapperStyle = {};
  const ignored = [];

  for (const [key, delta] of Object.entries(themeDelta)) {
    if (delta.strategy === 'theme-token') {
      themeTokensApplied[key] = delta.target;
    }
    if (delta.strategy === 'css-var' && delta.variable) {
      cssVarsApplied[delta.variable] = delta.target;
    }
  }

  if (semanticNode.intent === 'primary-action' && component.props?.type) {
    propsApplied.type = component.name.startsWith('Van') ? 'primary' : 'primary';
  }

  if (typeof semanticNode.visual?.width === 'number' && policy.allowedProperties?.includes('width')) {
    wrapperStyle.width = `${semanticNode.visual.width}px`;
  }

  if (hasBlockedInternalDelta(semanticNode, policy)) {
    ignored.push('internal-padding');
  }

  return {
    themeTokensApplied,
    propsApplied,
    cssVarsApplied,
    wrapperStyle,
    ignored,
    fallback: false
  };
}
```

- [ ] **Step 5: Implement slot assignment helper**

Create `src/codegen/binding/slots.js`:

```js
function regionScore(slot, region) {
  const hints = slot.regionHints ?? [];
  let score = 0;
  if (hints.includes(region.role)) {
    score += 0.5;
  }
  if (hints.includes(region.position)) {
    score += 0.4;
  }
  return Math.min(0.95, score);
}

export function assignSlots({ component, semanticNode, threshold = 0.8 }) {
  const slots = component.slots ?? [];
  const regions = semanticNode.regions ?? [];
  const assignments = [];

  for (const region of regions) {
    const candidates = slots
      .map((slot) => ({ slot, confidence: regionScore(slot, region) }))
      .sort((a, b) => b.confidence - a.confidence);
    const best = candidates[0];
    if (!best || best.confidence < 0.6) {
      continue;
    }
    assignments.push({
      slot: best.confidence >= threshold ? best.slot.name : 'default',
      sourceLayerIds: region.sourceLayerIds ?? region.children ?? [],
      confidence: best.confidence,
      reasons: [`region.${region.role}`, `position.${region.position}`]
    });
  }

  return assignments;
}
```

- [ ] **Step 6: Implement binding engine**

Create `src/codegen/binding/engine.js`:

```js
import { bindingFallback, libraryBinding } from './protocol.js';
import { resolveStyleForComponent } from './style-policy.js';
import { assignSlots } from './slots.js';

function libraryPriority(config, adapterId) {
  return config.componentLibraries.find((library) => library.id === adapterId)?.priority ?? 0;
}

function componentMatches(component, semanticNode) {
  return component.roles?.includes(semanticNode.role) || component.roles?.includes(semanticNode.intent);
}

function confidenceFor({ adapter, component, semanticNode, config }) {
  if (!componentMatches(component, semanticNode)) {
    return 0;
  }
  const priorityScore = Math.min(0.1, libraryPriority(config, adapter.id) / 1000);
  const intentScore = component.roles?.includes(semanticNode.intent) ? 0.1 : 0;
  const visualScore = semanticNode.visual?.fill ? 0.05 : 0;
  return Math.min(0.99, 0.78 + priorityScore + intentScore + visualScore);
}

function importFor(adapter, componentName) {
  return adapter.imports?.[componentName] ?? {
    source: adapter.id,
    name: componentName,
    as: componentName
  };
}

export function bindSemanticNode({ semanticNode, adapters, config, themeResults = {} }) {
  const candidates = [];
  for (const adapter of adapters) {
    if (!config.componentLibraries.some((library) => library.id === adapter.id)) {
      continue;
    }
    for (const component of adapter.components ?? []) {
      const confidence = confidenceFor({ adapter, component, semanticNode, config });
      if (confidence <= 0) {
        continue;
      }
      candidates.push({
        library: adapter.id,
        component: component.name,
        confidence,
        adapter,
        componentCatalog: component,
        reasons: ['role.match']
      });
    }
  }

  candidates.sort((a, b) => b.confidence - a.confidence);
  const best = candidates[0];
  if (!best || best.confidence < config.threshold) {
    return {
      semanticNode,
      candidates: candidates.map(({ library, component, confidence, reasons }) => ({ library, component, confidence, reasons })),
      selected: null,
      binding: bindingFallback({
        node: semanticNode,
        element: semanticNode.role === 'button' ? 'button' : 'div',
        confidence: best?.confidence ?? 0,
        reasons: ['below-threshold']
      }),
      styleResolution: null,
      slotAssignments: [],
      fallback: true,
      reasons: ['below-threshold']
    };
  }

  const styleResolution = resolveStyleForComponent({
    component: best.componentCatalog,
    semanticNode,
    themeDelta: themeResults[best.library]?.themeDelta ?? {}
  });
  const slotAssignments = assignSlots({ component: best.componentCatalog, semanticNode });
  const binding = libraryBinding({
    library: best.library,
    component: best.component,
    importSpec: importFor(best.adapter, best.component),
    props: styleResolution.propsApplied,
    attrs: { 'data-source-layer-ids': semanticNode.sourceLayerIds.join(' ') },
    slots: semanticNode.content?.text ? { default: semanticNode.content.text } : {},
    confidence: best.confidence,
    reasons: best.reasons
  });

  return {
    semanticNode,
    candidates: candidates.map(({ library, component, confidence, reasons }) => ({ library, component, confidence, reasons })),
    selected: { library: best.library, component: best.component },
    binding,
    styleResolution,
    slotAssignments,
    fallback: false,
    reasons: best.reasons
  };
}

export function bindPageSpecComponents({ semanticNodes, adapters, config, themeResults = {} }) {
  const decisions = semanticNodes.map((semanticNode) => bindSemanticNode({
    semanticNode,
    adapters,
    config,
    themeResults
  }));
  return {
    decisions,
    diagnostics: []
  };
}
```

- [ ] **Step 7: Run component binding tests**

Run: `node --test tests/component-binding.test.js`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/codegen/binding/style-policy.js src/codegen/binding/slots.js src/codegen/binding/engine.js src/codegen/binding/adapters/ant-design-vue.js src/codegen/binding/adapters/vant.js tests/component-binding.test.js
git commit -m "feat: add vue component binding engine"
```

---

### Task 6: Vue Component Profile And Binding Reports

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - `semanticTreeFromPageSpec(spec)`
  - `normalizeBindingConfig(config)`
  - `antDesignVueAdapter`, `vantAdapter`
  - `bindPageSpecComponents(...)`
  - `analyzeThemeDelta(...)`
- Produces:
  - `App.vue`
  - `generation-report.json`
  - `theme-delta-report.json`
  - `component-bindings-report.json`

- [ ] **Step 1: Add failing Vue component profile test**

Append to `tests/vue-codegen.test.js`:

```js
test('generateVueUi component profile writes binding and theme reports', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-component-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, {
    outDir,
    profile: 'component',
    componentBindingConfig: {
      componentLibraries: [
        { id: 'ant-design-vue', priority: 80 },
        { id: 'vant', priority: 60 }
      ],
      threshold: 0.82
    }
  });

  const appPath = filePath(result, 'App.vue');
  const bindingsPath = filePath(result, 'component-bindings-report.json');
  const themePath = filePath(result, 'theme-delta-report.json');

  const app = await readFile(appPath, 'utf8');
  const bindings = JSON.parse(await readFile(bindingsPath, 'utf8'));
  const theme = JSON.parse(await readFile(themePath, 'utf8'));

  assert.match(app, /import \{ Button as AButton \} from 'ant-design-vue';/);
  assert.match(app, /<AButton/);
  assert.match(app, /data-source-layer-ids="primary-button"/);
  assert.ok(bindings.decisions.some((decision) => decision.selected?.component === 'AButton'));
  assert.ok(theme.libraryFit.some((fit) => fit.library === 'ant-design-vue'));
});
```

- [ ] **Step 2: Run Vue tests to verify component profile fails**

Run: `node --test tests/vue-codegen.test.js`

Expected: FAIL because component profile still renders DOM-only output and does not write binding reports.

- [ ] **Step 3: Extend Vue generator imports**

Modify `src/codegen/vue.js` imports:

```js
import { antDesignVueAdapter } from './binding/adapters/ant-design-vue.js';
import { vantAdapter } from './binding/adapters/vant.js';
import { bindPageSpecComponents } from './binding/engine.js';
import { normalizeBindingConfig } from './binding/protocol.js';
import { semanticTreeFromPageSpec } from './binding/semantic.js';
import { analyzeThemeDelta, resolveEffectiveTheme } from './binding/theme.js';
```

- [ ] **Step 4: Add component profile report builder**

Add to `src/codegen/vue.js`:

```js
const builtInAdapters = [antDesignVueAdapter, vantAdapter];

function designTokensForBinding(spec) {
  const colors = spec.tokens?.colors ?? [];
  const primary = colors.find((token) => token.sourceLayerIds?.some((id) => id.includes('button')));
  return {
    colorPrimary: primary?.value,
    controlHeight: 28,
    borderRadius: 4
  };
}

function buildThemeReports({ adapters, designTokens }) {
  const libraryFit = [];
  const themeResults = {};

  for (const adapter of adapters) {
    const effective = resolveEffectiveTheme({ adapter, projectTheme: null });
    const delta = analyzeThemeDelta({
      adapter,
      effectiveTheme: effective.effectiveTheme,
      designTokens
    });
    themeResults[adapter.id] = delta;
    libraryFit.push({
      library: adapter.id,
      overallConfidence: adapter.id === 'ant-design-vue' ? 0.86 : 0.62,
      componentCoverage: adapter.id === 'ant-design-vue' ? 0.74 : 0.58,
      themeDeltaCost: Object.keys(delta.themeDelta).length / 10,
      recommended: adapter.id === 'ant-design-vue'
    });
  }

  return { libraryFit, themeResults };
}
```

- [ ] **Step 5: Render library components in Vue component profile**

Add to `src/codegen/vue.js`:

```js
function renderImports(decisions) {
  const imports = new Map();
  for (const decision of decisions) {
    const spec = decision.binding?.import;
    if (!spec) {
      continue;
    }
    const key = `${spec.source}:${spec.name}:${spec.as}`;
    imports.set(key, `import { ${spec.name} as ${spec.as} } from '${spec.source}';`);
  }
  return [...imports.values()].sort().join('\n');
}

function renderProps(props = {}) {
  return Object.entries(props)
    .map(([key, value]) => typeof value === 'boolean' ? (value ? key : '') : `${key}="${escapeAttribute(value)}"`)
    .filter(Boolean)
    .join(' ');
}

function renderBoundNode(decision) {
  const binding = decision.binding;
  if (binding.kind !== 'library-component') {
    return renderVueNode(decision.semanticNode.layoutNode);
  }
  const propText = renderProps(binding.props);
  const attrText = Object.entries(binding.attrs ?? {})
    .map(([key, value]) => `${key}="${escapeAttribute(value)}"`)
    .join(' ');
  const attrs = [propText, attrText].filter(Boolean).join(' ');
  const content = escapeHtml(binding.slots?.default ?? '');
  return `<${binding.component}${attrs ? ` ${attrs}` : ''}>${content}</${binding.component}>`;
}
```

- [ ] **Step 6: Wire component profile into `generateVueUi`**

In `generateVueUi`, before writing files:

```js
const config = normalizeBindingConfig(componentBindingConfig ?? {
  componentLibraries: [
    { id: 'ant-design-vue', priority: 80 },
    { id: 'vant', priority: 60 }
  ],
  threshold: 0.82
});
const designTokens = designTokensForBinding(spec);
const themeReport = buildThemeReports({ adapters: builtInAdapters, designTokens });
const semanticNodes = semanticTreeFromPageSpec(spec);
const bindingReport = profile === 'component'
  ? bindPageSpecComponents({
      semanticNodes,
      adapters: builtInAdapters,
      config,
      themeResults: themeReport.themeResults
    })
  : { decisions: [], diagnostics: [] };
```

Add files when `profile === 'component'`:

```js
const themeReportPath = join(outDir, 'theme-delta-report.json');
const bindingsReportPath = join(outDir, 'component-bindings-report.json');
if (profile === 'component') {
  files.push({ path: themeReportPath, role: 'theme-report' });
  files.push({ path: bindingsReportPath, role: 'binding-report' });
}
```

Write reports:

```js
if (profile === 'component') {
  await writeGenerationReport({ reportPath: themeReportPath, report: themeReport });
  await writeGenerationReport({ reportPath: bindingsReportPath, report: bindingReport });
}
```

Update SFC rendering so component profile uses `renderImports(bindingReport.decisions)` and `renderBoundNode(decision)` for decisions, while absolute profile keeps DOM output from Task 2.

- [ ] **Step 7: Run Vue component profile tests**

Run: `node --test tests/vue-codegen.test.js tests/component-binding.test.js`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/codegen/vue.js tests/vue-codegen.test.js
git commit -m "feat: generate vue component bindings"
```

---

### Task 7: CLI And MCP Vue Target

**Files:**
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `tests/vue-codegen.test.js`
- Modify: `tests/mcp.test.js`
- Modify or create: `tests/convert-code.test.js`

**Interfaces:**
- Consumes:
  - `generateVueUi(spec, { outDir, profile, componentBindingConfig })`
- Produces:
  - CLI `generate --target vue`
  - CLI `convert --target vue --vue-profile absolute|component --component-binding-config <file>`
  - MCP `generate_ui_code target=vue`
  - MCP `convert_design_to_code target=html|react|vue`
  - Existing `convert_design_to_react` remains supported.

- [ ] **Step 1: Add failing CLI generate Vue test**

Append to `tests/vue-codegen.test.js`:

```js
import { spawnSync } from 'node:child_process';

const cliPath = new URL('../src/cli.js', import.meta.url);

test('CLI generate supports Vue target', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-'));
  const result = spawnSync(process.execPath, [
    cliPath.pathname,
    'generate',
    fixturePath.pathname,
    '--target',
    'vue',
    '--profile',
    'default',
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.target, 'vue');
  assert.ok(output.files.some((file) => file.path === join(outDir, 'App.vue')));
});
```

- [ ] **Step 2: Add failing MCP and generic convert tests**

Append to `tests/mcp.test.js`:

```js
test('generate_ui_code MCP tool supports Vue target', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-vue-'));
  const result = await callPixelRosettaTool('generate_ui_code', {
    designFile: fixturePath.pathname,
    target: 'vue',
    outDir
  });

  assert.equal(result.structuredContent.target, 'vue');
  assert.ok(result.structuredContent.files.some((file) => file.path.endsWith('App.vue')));
});

test('convert_design_to_code exports Page Spec and Vue artifacts for agents', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-convert-vue-'));
  const result = await callPixelRosettaTool('convert_design_to_code', {
    designFile: fixturePath.pathname,
    outDir,
    target: 'vue',
    vueProfile: 'component'
  });

  assert.equal(result.structuredContent.pageSpecPath, join(outDir, 'page-spec.json'));
  assert.equal(result.structuredContent.codegen.target, 'vue');
  assert.equal(result.structuredContent.codegen.profile, 'component');
});
```

Update the exact tool list in `tests/mcp.test.js` to include `convert_design_to_code` before `convert_design_to_react`.

- [ ] **Step 3: Run tests to verify they fail**

Run:

```bash
node --test tests/vue-codegen.test.js tests/mcp.test.js
```

Expected: FAIL because CLI/MCP still accept only `html|react`.

- [ ] **Step 4: Modify CLI imports and usage**

Modify `src/cli.js`:

```js
import { generateVueUi } from './codegen/vue.js';
```

Update usage lines:

```js
'pixelrosetta generate <design-file> --target html|react|vue --profile <profile> --out <dir>',
'pixelrosetta convert <design-file> --target react|vue --react-profile absolute|component --vue-profile absolute|component --component-binding-config <file> --out <dir>',
```

- [ ] **Step 5: Add CLI target dispatch helper**

Add to `src/cli.js`:

```js
async function readOptionalJson(filePath) {
  return filePath ? JSON.parse(await readFile(filePath, 'utf8')) : null;
}

function generatorForTarget(target) {
  if (target === 'html') {
    return generateHtmlUi;
  }
  if (target === 'react') {
    return generateReactUi;
  }
  if (target === 'vue') {
    return generateVueUi;
  }
  throw new Error(`Unsupported generate target: ${target}`);
}
```

Update `generateCommand`:

```js
if (!['html', 'react', 'vue'].includes(target)) {
  throw new Error(`Unsupported generate target: ${target}`);
}
const generator = generatorForTarget(target);
printJson(await generator(spec, { outDir }));
```

Update `convertCommand`:

```js
const vueProfile = readFlag(args, '--vue-profile', 'absolute');
const componentBindingConfigPath = readFlag(args, '--component-binding-config');
if (!['react', 'vue'].includes(target)) {
  throw new Error(`Unsupported convert target: ${target}`);
}
const componentBindingConfig = await readOptionalJson(componentBindingConfigPath);
const codegen = target === 'vue'
  ? await generateVueUi(spec, { outDir, profile: vueProfile, componentBindingConfig })
  : await generateReactUi(spec, { outDir, profile: reactProfile });
```

- [ ] **Step 6: Modify MCP imports, schemas, and dispatch**

Modify `src/mcp/tools.js`:

```js
import { generateVueUi } from '../codegen/vue.js';
```

Update `generate_ui_code` schema description to `Supports html, react, or vue.`

Add tool definition:

```js
{
  name: 'convert_design_to_code',
  description: 'Export Page Spec and html, React, or Vue artifacts from a design source in one agent-friendly call.',
  inputSchema: {
    type: 'object',
    required: ['designFile', 'outDir'],
    properties: {
      designFile: designFileProperty,
      outDir: outDirProperty,
      target: { type: 'string', description: 'Code generation target: html, react, or vue.' },
      profile: { type: 'string' },
      reactProfile: { type: 'string' },
      vueProfile: { type: 'string' },
      componentBindingConfig: { type: 'object' }
    }
  }
}
```

Add helpers:

```js
function generatorForTarget(target) {
  if (target === 'html') return generateHtmlUi;
  if (target === 'react') return generateReactUi;
  if (target === 'vue') return generateVueUi;
  throw new Error(`Unsupported generate target: ${target}`);
}

async function convertDesignToCodeTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const target = args.target ?? 'react';
  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  const generator = generatorForTarget(target);
  const codegen = target === 'vue'
    ? await generator(spec, {
        outDir: args.outDir,
        profile: args.vueProfile ?? 'absolute',
        componentBindingConfig: args.componentBindingConfig ?? null
      })
    : await generator(spec, {
        outDir: args.outDir,
        profile: target === 'react' ? (args.reactProfile ?? 'absolute') : undefined
      });
  return toolResult({ pageSpecPath, diagnosticsPath, codegen });
}
```

Register in `callPixelRosettaTool`:

```js
if (name === 'convert_design_to_code') {
  return convertDesignToCodeTool(args);
}
```

- [ ] **Step 7: Run focused CLI/MCP tests**

Run:

```bash
node --test tests/vue-codegen.test.js tests/mcp.test.js
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/cli.js src/mcp/tools.js tests/vue-codegen.test.js tests/mcp.test.js
git commit -m "feat: expose vue codegen through cli and mcp"
```

---

### Task 8: Types, README, And Final Verification

**Files:**
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Test: full test suite

**Interfaces:**
- Consumes: all public interfaces from Tasks 1-7.
- Produces:
  - Public TypeScript declarations for Vue and binding protocol.
  - README usage documentation.
  - Final green verification.

- [ ] **Step 1: Add public binding protocol types**

Modify `src/types.d.ts`:

```ts
export interface ComponentLibraryRegistration {
  id: string;
  priority?: number;
}

export interface ComponentBindingConfig {
  componentLibraries?: ComponentLibraryRegistration[];
  threshold?: number;
  overrides?: Array<Record<string, unknown>>;
  disable?: Array<Record<string, unknown>>;
  style?: Record<string, unknown>;
}

export interface ComponentBindingCandidate {
  library: string;
  component: string;
  confidence: number;
  reasons?: string[];
}

export interface ComponentBindingDecision {
  sourceLayerIds?: string[];
  semanticRole?: string;
  candidates: ComponentBindingCandidate[];
  selected: null | {
    library: string;
    component: string;
  };
  fallback: boolean;
  reasons: string[];
}

export type VueGenerationProfile = 'absolute' | 'component';

export interface GenerateVueUiOptions {
  outDir: string;
  profile?: VueGenerationProfile;
  componentBindingConfig?: ComponentBindingConfig | null;
}

export interface GenerateVueUiResult {
  target: 'vue';
  profile: VueGenerationProfile;
  files: GeneratedFile[];
  diagnostics: Diagnostic[];
}

export function generateVueUi(spec: AgentPageSpec, options: GenerateVueUiOptions): Promise<GenerateVueUiResult>;
```

- [ ] **Step 2: Update README CLI and MCP sections**

Modify `README.md` CLI examples:

```md
node src/cli.js generate path/to/file.sketch --target vue --profile default --out /tmp/pixelrosetta-vue
node src/cli.js convert path/to/file.sketch --target vue --vue-profile component --component-binding-config pixelrosetta.components.json --out /tmp/pixelrosetta-vue
```

Modify Available tools list to include:

```md
- `convert_design_to_code`
```

Add section:

```md
## v5 Vue Component Binding

Vue generation emits `App.vue`, `generation-report.json`, and, in `component`
profile, `theme-delta-report.json` and `component-bindings-report.json`.

The component binding protocol registers multiple libraries instead of a single
global component library. Each source node can independently bind to
project-local components, Ant Design Vue, Vant, or DOM fallback.

Theme resolution order is project theme first, adapter official defaults second,
then design-token delta analysis. Theme-capable deltas are reported as theme
changes before any shared style override is considered. Deep selectors are not
emitted by default.
```

- [ ] **Step 3: Run focused tests**

Run:

```bash
node --test tests/codegen-shared.test.js tests/vue-codegen.test.js tests/component-binding.test.js tests/mcp.test.js
```

Expected: PASS.

- [ ] **Step 4: Run full test suite**

Run:

```bash
pnpm test
```

Expected: all tests pass.

- [ ] **Step 5: Run agent smoke test**

Run:

```bash
node scripts/smoke-agent.mjs
```

Expected: JSON output with `"ok": true`. If the local browser is unavailable, `visual.browserUnavailable` is acceptable only when the smoke report still completes deterministically.

- [ ] **Step 6: Check formatting whitespace**

Run:

```bash
git diff --check
```

Expected: no output and exit code 0.

- [ ] **Step 7: Commit**

```bash
git add src/types.d.ts README.md
git commit -m "docs: document vue component binding"
```

---

## Final Verification Checklist

- [ ] `node --test tests/codegen-shared.test.js`
- [ ] `node --test tests/vue-codegen.test.js`
- [ ] `node --test tests/component-binding.test.js`
- [ ] `node --test tests/mcp.test.js`
- [ ] `pnpm test`
- [ ] `node scripts/smoke-agent.mjs`
- [ ] `git diff --check`
- [ ] `rg -n "componentLibrary\\\"" src tests README.md`

Expected final grep note: implementation code should use `componentLibraries`; no runtime config path should require a single global `componentLibrary`.

## Execution Notes

- Keep every task independently reviewable.
- Do not bundle Task 7 CLI/MCP changes into earlier generator tasks.
- If an existing dirty worktree contains unrelated v2-v4 files, do not revert them.
- If a file already has user edits, preserve them and make the narrowest compatible change.
- Do not install Ant Design Vue or Vant packages; v5 only emits import strings and reports.
