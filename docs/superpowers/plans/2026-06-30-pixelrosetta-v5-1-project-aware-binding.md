# PixelRosetta v5.1 Project-Aware Binding Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add read-only Vue project scanning, project-local component adapters, and patch-plan artifacts to improve Vue component binding without modifying the target project.

**Architecture:** Keep Agent Page Spec and Component Binding Protocol v1 as the stable boundaries. Add project-aware modules under `src/codegen/binding/` for scanning, adapter construction, and patch plans, then thread their outputs through Vue generation, CLI, MCP, types, and docs. Existing v5 behavior must remain unchanged when `projectRoot` is omitted.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, JSON-compatible scanner outputs, no network-required runtime dependency, no project code execution.

## Global Constraints

- Default behavior must never modify an existing project source tree.
- Project scanning must read files only under `projectRoot` and reject normalized paths that escape the root.
- Do not execute `vite.config.*`, `main.ts`, Vue SFCs, component modules, or arbitrary adapter JavaScript.
- Do not install Ant Design Vue, Vant, or project dependencies.
- Preserve existing HTML, React, Vue absolute, and Vue component behavior when `projectRoot` is omitted.
- `componentLibraries` remains plural and supports multiple libraries.
- Theme-capable deltas must be represented as theme patch suggestions before shared style overrides.
- Deep selectors remain disabled by default and must be rejected into diagnostics or `shared-overrides-plan.json.rejected`.
- Every project-aware decision must include confidence, reasons, diagnostics, and source file references where available.
- All new behavior must be covered with Node built-in test runner tests.

---

## File Structure

- Create `src/codegen/binding/project-scan.js`: read-only project scanner for dependencies, entry files, theme sources, and local components.
- Create `src/codegen/binding/project-adapter.js`: build declarative `project-local` adapter catalogs from scanner output.
- Create `src/codegen/binding/patch-plan.js`: build `theme-patch-plan.json` and `shared-overrides-plan.json` payloads.
- Modify `src/codegen/binding/theme.js`: accept discovered project theme facts while preserving current adapter default behavior.
- Modify `src/codegen/binding/engine.js`: carry candidate `evidence` and allow project-local adapters to participate in normal binding.
- Modify `src/codegen/vue.js`: orchestrate optional project scan, project adapter, theme patch plan, shared override plan, and new report artifacts.
- Modify `src/cli.js`: add `--project-root` for Vue `generate` and `convert`.
- Modify `src/mcp/tools.js`: add `projectRoot` input schema and pass-through for Vue generation.
- Modify `src/types.d.ts`: add project-aware option and report/patch-plan public types.
- Modify `README.md`: document v5.1 project-aware binding usage and safety boundary.
- Create `tests/project-aware-binding.test.js`: scanner, adapter, patch-plan, and binding-priority tests.
- Modify `tests/vue-codegen.test.js`: Vue component profile writes project-aware artifacts when `projectRoot` is provided.
- Modify `tests/mcp.test.js`: MCP pass-through test for `projectRoot`.

---

### Task 1: Read-Only Vue Project Scanner

**Files:**
- Create: `src/codegen/binding/project-scan.js`
- Test: `tests/project-aware-binding.test.js`

**Interfaces:**
- Consumes:
  - `scanVueProject({ projectRoot, maxFiles?, maxFileBytes? }): Promise<ProjectContextReport>`
- Produces:
  - `ProjectContextReport` object:
    - `projectRoot: string`
    - `filesRead: string[]`
    - `dependencies: Record<string, string>`
    - `entryFiles: string[]`
    - `uiLibraries: Array<{ id, version, installed, evidence }>`
    - `themeSources: Array<object>`
    - `localComponents: Array<object>`
    - `diagnostics: Array<{ code, severity, message, path? }>`

- [ ] **Step 1: Write failing scanner tests**

Append this test setup and tests to `tests/project-aware-binding.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { scanVueProject } from '../src/codegen/binding/project-scan.js';

async function createVueProject() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-project-'));
  await mkdir(join(root, 'src/components'), { recursive: true });
  await mkdir(join(root, 'src/styles'), { recursive: true });
  await writeFile(join(root, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.0'
    }
  }, null, 2), 'utf8');
  await writeFile(join(root, 'src/main.ts'), [
    "import { createApp } from 'vue';",
    "import Antd, { ConfigProvider } from 'ant-design-vue';",
    "import 'vant/lib/index.css';",
    "import './styles/vant.css';",
    'createApp({}).use(Antd).mount("#app");'
  ].join('\n'), 'utf8');
  await writeFile(join(root, 'src/styles/vant.css'), [
    ':root {',
    '  --van-primary-color: #1989fa;',
    '  --van-button-border-radius: 2px;',
    '}'
  ].join('\n'), 'utf8');
  await writeFile(join(root, 'src/components/BaseButton.vue'), [
    '<script setup lang="ts">',
    'defineOptions({ name: "BaseButton" });',
    'defineProps<{ type?: "primary" | "default"; disabled?: boolean; size?: "sm" | "md" | "lg" }>();',
    'defineSlots<{ default(): unknown; icon(): unknown }>();',
    '</script>',
    '<template><button><slot name="icon" /><slot /></button></template>'
  ].join('\n'), 'utf8');
  return root;
}

test('scanVueProject reads dependencies, entries, Vant CSS vars, and local components without executing code', async () => {
  const projectRoot = await createVueProject();
  const report = await scanVueProject({ projectRoot });

  assert.equal(report.dependencies.vue, '^3.5.0');
  assert.equal(report.dependencies['ant-design-vue'], '^4.2.0');
  assert.equal(report.dependencies.vant, '^4.9.0');
  assert.ok(report.entryFiles.includes('src/main.ts'));
  assert.ok(report.filesRead.includes('package.json'));
  assert.ok(report.uiLibraries.some((library) => library.id === 'ant-design-vue' && library.installed));
  assert.ok(report.uiLibraries.some((library) => library.id === 'vant' && library.evidence.includes('src/main.ts')));
  assert.ok(report.themeSources.some((theme) => theme.library === 'vant' && theme.cssVars['--van-primary-color'] === '#1989fa'));
  assert.ok(report.localComponents.some((component) => component.name === 'BaseButton' && component.slots.some((slot) => slot.name === 'icon')));
  assert.deepEqual(report.diagnostics.filter((diagnostic) => diagnostic.severity === 'error'), []);
});

test('scanVueProject rejects a missing project root', async () => {
  await assert.rejects(
    () => scanVueProject({ projectRoot: join(tmpdir(), 'pixelrosetta-missing-project') }),
    /projectRoot does not exist/
  );
});
```

- [ ] **Step 2: Run scanner tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/binding/project-scan.js`.

- [ ] **Step 3: Implement read-only scanner**

Create `src/codegen/binding/project-scan.js` with this implementation shape:

```js
import { readdir, readFile, stat } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';

const DEFAULT_MAX_FILES = 200;
const DEFAULT_MAX_FILE_BYTES = 256 * 1024;
const UI_LIBRARY_IDS = ['ant-design-vue', 'vant'];
const ENTRY_CANDIDATES = [
  'src/main.ts',
  'src/main.js',
  'src/main.mts',
  'src/App.vue',
  'vite.config.ts',
  'vite.config.js'
];
const COMPONENT_ROOTS = ['src/components', 'src/shared/components', 'src/ui'];
const STYLE_ROOTS = ['src/styles'];
const READ_EXTENSIONS = new Set(['.vue', '.ts', '.tsx', '.js', '.css', '.scss', '.less']);

function diagnostic(code, message, path = null, severity = 'warning') {
  return { code, severity, message, ...(path ? { path } : {}) };
}

function normalizeInsideRoot(projectRoot, filePath) {
  const root = resolve(projectRoot);
  const absolute = resolve(root, filePath);
  if (absolute !== root && !absolute.startsWith(`${root}${sep}`)) {
    throw new Error(`project path escapes projectRoot: ${filePath}`);
  }
  return { absolute, relativePath: relative(root, absolute).split(sep).join('/') };
}

async function readProjectFile({ root, relativePath, filesRead, diagnostics, maxFileBytes }) {
  const { absolute } = normalizeInsideRoot(root, relativePath);
  const info = await stat(absolute).catch(() => null);
  if (!info || !info.isFile()) {
    return null;
  }
  if (info.size > maxFileBytes) {
    diagnostics.push(diagnostic('project.fileSkippedTooLarge', `Skipped ${relativePath}; file exceeds maxFileBytes`, relativePath));
    return null;
  }
  filesRead.push(relativePath);
  return readFile(absolute, 'utf8');
}

async function collectFiles(root, startRelative, { maxFiles, diagnostics }) {
  const start = normalizeInsideRoot(root, startRelative);
  const startInfo = await stat(start.absolute).catch(() => null);
  if (!startInfo || !startInfo.isDirectory()) {
    return [];
  }
  const results = [];
  async function walk(relativeDir) {
    if (results.length >= maxFiles) {
      diagnostics.push(diagnostic('project.fileLimitReached', `Stopped scanning after ${maxFiles} files`, relativeDir));
      return;
    }
    const dir = normalizeInsideRoot(root, relativeDir);
    const entries = await readdir(dir.absolute, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const child = `${relativeDir}/${entry.name}`.replace(/^\.\//, '');
      if (entry.isDirectory()) {
        await walk(child);
      } else if ([...READ_EXTENSIONS].some((extension) => entry.name.endsWith(extension))) {
        results.push(child);
      }
    }
  }
  await walk(startRelative);
  return results.slice(0, maxFiles);
}

function parsePackageJson(source, diagnostics) {
  if (!source) {
    diagnostics.push(diagnostic('project.packageJsonMissing', 'package.json was not found'));
    return {};
  }
  try {
    const json = JSON.parse(source);
    return { ...(json.dependencies ?? {}), ...(json.devDependencies ?? {}) };
  } catch {
    diagnostics.push(diagnostic('project.packageJsonInvalid', 'package.json could not be parsed', 'package.json'));
    return {};
  }
}

function detectUiLibraries({ dependencies, entries }) {
  return UI_LIBRARY_IDS.map((id) => {
    const evidence = [];
    if (dependencies[id]) {
      evidence.push('package.json');
    }
    for (const entry of entries) {
      if (entry.content.includes(id)) {
        evidence.push(entry.path);
      }
    }
    return {
      id,
      version: dependencies[id] ?? null,
      installed: Boolean(dependencies[id]),
      evidence: [...new Set(evidence)]
    };
  }).filter((library) => library.installed || library.evidence.length > 0);
}

function parseCssVars(content) {
  const cssVars = {};
  for (const match of content.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    cssVars[match[1]] = match[2].trim();
  }
  return cssVars;
}

function detectThemeSources(styleFiles) {
  const themes = [];
  for (const file of styleFiles) {
    const cssVars = parseCssVars(file.content);
    if (Object.keys(cssVars).some((key) => key.startsWith('--van-'))) {
      themes.push({
        library: 'vant',
        source: file.path,
        cssVars,
        confidence: 0.78,
        reasons: Object.keys(cssVars).filter((key) => key.startsWith('--van-')).map((key) => `css-var.${key}`)
      });
    }
  }
  return themes;
}

function parseDefineOptionsName(content) {
  return content.match(/defineOptions\s*\(\s*\{\s*name:\s*['"]([^'"]+)['"]/s)?.[1] ?? null;
}

function parseProps(content) {
  const props = {};
  for (const name of ['disabled', 'loading']) {
    if (new RegExp(`${name}\\??:\\s*boolean`).test(content)) {
      props[name] = 'boolean';
    }
  }
  const typeMatch = content.match(/type\??:\s*([^;\n}]+)/);
  if (typeMatch) {
    const values = [...typeMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]);
    props.type = values.length ? values : 'string';
  }
  const sizeMatch = content.match(/size\??:\s*([^;\n}]+)/);
  if (sizeMatch) {
    const values = [...sizeMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]);
    props.size = values.length ? values : 'string';
  }
  return props;
}

function parseSlots(content) {
  const names = new Set();
  if (/defineSlots/.test(content) || /<slot[\s>]/.test(content)) {
    names.add('default');
  }
  for (const match of content.matchAll(/<slot[^>]+name=['"]([^'"]+)['"]/g)) {
    names.add(match[1]);
  }
  for (const match of content.matchAll(/([a-zA-Z0-9_-]+)\s*\(\)\s*:\s*unknown/g)) {
    names.add(match[1]);
  }
  return [...names].map((name) => ({ name, accepts: name === 'icon' ? ['icon'] : ['text', 'icon-text', 'container'] }));
}

function rolesForComponent(name) {
  const lower = name.toLowerCase();
  if (lower.includes('button')) {
    return ['button', 'primary-action', 'secondary-action'];
  }
  if (lower.includes('card')) {
    return ['card', 'panel'];
  }
  if (lower.includes('input') || lower.includes('field')) {
    return ['input', 'text-input'];
  }
  return ['container'];
}

function parseLocalComponent(file) {
  const fallbackName = file.path.split('/').pop().replace(/\.[^.]+$/, '');
  const name = parseDefineOptionsName(file.content) ?? fallbackName;
  const props = parseProps(file.content);
  const slots = parseSlots(file.content);
  return {
    name,
    file: file.path,
    roles: rolesForComponent(name),
    props,
    slots,
    confidence: Object.keys(props).length || slots.length ? 0.78 : 0.55,
    reasons: [
      `name.${name.toLowerCase()}`,
      ...Object.keys(props).map((prop) => `prop.${prop}`),
      ...slots.map((slot) => `slot.${slot.name}`)
    ]
  };
}

export async function scanVueProject({ projectRoot, maxFiles = DEFAULT_MAX_FILES, maxFileBytes = DEFAULT_MAX_FILE_BYTES } = {}) {
  if (!projectRoot) {
    throw new Error('projectRoot is required');
  }
  const root = resolve(projectRoot);
  const rootInfo = await stat(root).catch(() => null);
  if (!rootInfo || !rootInfo.isDirectory()) {
    throw new Error(`projectRoot does not exist: ${projectRoot}`);
  }

  const filesRead = [];
  const diagnostics = [];
  const packageSource = await readProjectFile({ root, relativePath: 'package.json', filesRead, diagnostics, maxFileBytes });
  const dependencies = parsePackageJson(packageSource, diagnostics);
  const entries = [];
  for (const entryPath of ENTRY_CANDIDATES) {
    const content = await readProjectFile({ root, relativePath: entryPath, filesRead, diagnostics, maxFileBytes });
    if (content != null) {
      entries.push({ path: entryPath, content });
    }
  }
  if (entries.length === 0) {
    diagnostics.push(diagnostic('project.entryNotFound', 'No Vue entry files were found'));
  }

  const styleFiles = [];
  for (const styleRoot of STYLE_ROOTS) {
    for (const filePath of await collectFiles(root, styleRoot, { maxFiles, diagnostics })) {
      const content = await readProjectFile({ root, relativePath: filePath, filesRead, diagnostics, maxFileBytes });
      if (content != null) {
        styleFiles.push({ path: filePath, content });
      }
    }
  }

  const componentFiles = [];
  for (const componentRoot of COMPONENT_ROOTS) {
    for (const filePath of await collectFiles(root, componentRoot, { maxFiles, diagnostics })) {
      const content = await readProjectFile({ root, relativePath: filePath, filesRead, diagnostics, maxFileBytes });
      if (content != null && filePath.endsWith('.vue')) {
        componentFiles.push({ path: filePath, content });
      }
    }
  }

  return {
    projectRoot: root,
    filesRead: [...new Set(filesRead)].sort(),
    dependencies,
    entryFiles: entries.map((entry) => entry.path).sort(),
    uiLibraries: detectUiLibraries({ dependencies, entries }),
    themeSources: detectThemeSources(styleFiles),
    localComponents: componentFiles.map(parseLocalComponent).sort((a, b) => a.name.localeCompare(b.name)),
    diagnostics
  };
}
```

- [ ] **Step 4: Run scanner tests to verify they pass**

Run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/codegen/binding/project-scan.js tests/project-aware-binding.test.js
git commit -m "feat: scan vue project context"
```

---

### Task 2: Project-Local Adapter Builder And Binding Evidence

**Files:**
- Create: `src/codegen/binding/project-adapter.js`
- Modify: `src/codegen/binding/engine.js`
- Test: `tests/project-aware-binding.test.js`

**Interfaces:**
- Consumes:
  - `buildProjectAdapter(projectContext): ComponentAdapter`
  - `bindSemanticNode({ semanticNode, adapters, config, themeResults })`
- Produces:
  - Declarative adapter with `id: 'project-local'`
  - Candidate evidence carried into `decision.candidates[].evidence`

- [ ] **Step 1: Add failing adapter and binding evidence tests**

Append to `tests/project-aware-binding.test.js`:

```js
import { bindSemanticNode } from '../src/codegen/binding/engine.js';
import { normalizeBindingConfig } from '../src/codegen/binding/protocol.js';
import { buildProjectAdapter } from '../src/codegen/binding/project-adapter.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';

test('buildProjectAdapter emits declarative project-local components from scan results', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const adapter = buildProjectAdapter(context);
  const button = adapter.components.find((component) => component.name === 'BaseButton');

  assert.equal(adapter.id, 'project-local');
  assert.equal(adapter.runtime, 'vue3');
  assert.equal(adapter.imports.BaseButton.source, '@/components/BaseButton.vue');
  assert.ok(button.roles.includes('button'));
  assert.equal(button.props.disabled, 'boolean');
  assert.ok(button.slots.some((slot) => slot.name === 'icon'));
  assert.deepEqual(button.evidence, ['src/components/BaseButton.vue']);
});

test('binding engine prefers high-confidence project-local component and preserves evidence', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const projectAdapter = buildProjectAdapter(context);
  const decision = bindSemanticNode({
    semanticNode: {
      id: 'semantic-primary-submit',
      role: 'button',
      intent: 'primary-action',
      content: { text: 'Submit' },
      visual: { width: 168, height: 48, fill: '#2563eb' },
      sourceLayerIds: ['primary-submit']
    },
    adapters: [projectAdapter, antDesignVueAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'project-local', priority: 100 },
        { id: 'ant-design-vue', priority: 80 }
      ],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.selected.library, 'project-local');
  assert.equal(decision.selected.component, 'BaseButton');
  assert.deepEqual(decision.candidates[0].evidence, ['src/components/BaseButton.vue']);
  assert.equal(decision.binding.import.source, '@/components/BaseButton.vue');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js tests/component-binding.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `project-adapter.js` or missing `evidence` assertions.

- [ ] **Step 3: Implement project adapter builder**

Create `src/codegen/binding/project-adapter.js`:

```js
import { COMPONENT_BINDING_PROTOCOL_VERSION } from './protocol.js';

function importSourceFor(file) {
  return file.startsWith('src/') ? `@/${file.slice('src/'.length)}` : file;
}

function componentStylePolicy(component) {
  return {
    mode: 'theme-first',
    allowInlineStyle: false,
    allowSharedOverride: true,
    allowScopedClass: true,
    allowDeepSelector: false,
    allowedProperties: ['width', 'height', 'margin', 'font-size'],
    blockedProperties: ['internal-padding']
  };
}

export function buildProjectAdapter(projectContext) {
  const imports = {};
  const components = [];
  for (const localComponent of projectContext.localComponents ?? []) {
    imports[localComponent.name] = {
      source: importSourceFor(localComponent.file),
      name: 'default',
      as: localComponent.name
    };
    components.push({
      name: localComponent.name,
      roles: localComponent.roles ?? ['container'],
      props: localComponent.props ?? {},
      slots: localComponent.slots ?? [],
      evidence: [localComponent.file],
      projectConfidence: localComponent.confidence ?? 0.5,
      reasons: localComponent.reasons ?? [],
      stylePolicy: componentStylePolicy(localComponent)
    });
  }

  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    id: 'project-local',
    displayName: 'Project Local Components',
    libraryVersionRange: 'project',
    runtime: 'vue3',
    imports,
    components: components.sort((a, b) => a.name.localeCompare(b.name)),
    diagnostics: projectContext.diagnostics ?? []
  };
}
```

- [ ] **Step 4: Carry evidence through binding engine candidates**

Modify `src/codegen/binding/engine.js`:

```js
function confidenceFor({ adapter, component, semanticNode, config }) {
  if (!componentMatches(component, semanticNode)) {
    return 0;
  }
  const priorityScore = Math.min(0.1, libraryPriority(config, adapter.id) / 1000);
  const intentScore = component.roles?.includes(semanticNode.intent) ? 0.1 : 0;
  const visualScore = semanticNode.visual?.fill ? 0.05 : 0;
  const projectScore = adapter.id === 'project-local' ? Math.min(0.12, component.projectConfidence ?? 0) : 0;
  return Math.min(0.99, 0.76 + priorityScore + intentScore + visualScore + projectScore);
}

function publicCandidates(candidates) {
  return candidates.map(({ library, component, confidence, reasons, evidence }) => ({
    library,
    component,
    confidence,
    reasons,
    ...(evidence?.length ? { evidence } : {})
  }));
}
```

Inside the candidate object pushed in `bindSemanticNode`, add:

```js
evidence: component.evidence ?? [],
reasons: [
  component.roles?.includes(semanticNode.role) ? `role.${semanticNode.role}` : null,
  component.roles?.includes(semanticNode.intent) ? `intent.${semanticNode.intent}` : null,
  ...(component.reasons ?? [])
].filter(Boolean)
```

- [ ] **Step 5: Run tests to verify they pass**

Run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js tests/component-binding.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/binding/project-adapter.js src/codegen/binding/engine.js tests/project-aware-binding.test.js
git commit -m "feat: build project local component adapter"
```

---

### Task 3: Theme And Shared Override Patch Plans

**Files:**
- Create: `src/codegen/binding/patch-plan.js`
- Modify: `src/codegen/binding/theme.js`
- Test: `tests/project-aware-binding.test.js`

**Interfaces:**
- Consumes:
  - `projectContext.themeSources`
  - `createThemePatchPlan({ themeResults, projectContext }): ThemePatchPlan`
  - `createSharedOverridesPlan({ bindingReport }): SharedOverridesPlan`
  - `projectThemeForAdapter({ adapter, projectContext, config }): object | null`
- Produces:
  - `theme-patch-plan.json` payload
  - `shared-overrides-plan.json` payload
  - project theme baseline for `resolveEffectiveTheme`

- [ ] **Step 1: Add failing patch plan tests**

Append to `tests/project-aware-binding.test.js`:

```js
import {
  createSharedOverridesPlan,
  createThemePatchPlan
} from '../src/codegen/binding/patch-plan.js';
import {
  analyzeThemeDelta,
  projectThemeForAdapter,
  resolveEffectiveTheme
} from '../src/codegen/binding/theme.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';

test('projectThemeForAdapter uses discovered Vant CSS variables before adapter defaults', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const projectTheme = projectThemeForAdapter({ adapter: vantAdapter, projectContext: context });
  const effective = resolveEffectiveTheme({ adapter: vantAdapter, projectTheme });

  assert.equal(projectTheme.source, 'src/styles/vant.css');
  assert.equal(effective.themeSource.projectConfig, 'src/styles/vant.css');
  assert.equal(effective.effectiveTheme.primaryColor, '#1989fa');
});

test('theme patch plan is emitted before shared override plan', async () => {
  const projectRoot = await createVueProject();
  const context = await scanVueProject({ projectRoot });
  const projectTheme = projectThemeForAdapter({ adapter: vantAdapter, projectContext: context });
  const effective = resolveEffectiveTheme({ adapter: vantAdapter, projectTheme });
  const delta = analyzeThemeDelta({
    adapter: vantAdapter,
    effectiveTheme: effective.effectiveTheme,
    designTokens: {
      primaryColor: '#2563eb',
      buttonBorderRadius: '4px',
      unsupportedPaddingInline: 12
    }
  });
  const themePlan = createThemePatchPlan({
    themeResults: { vant: delta },
    projectContext: context
  });
  const overridesPlan = createSharedOverridesPlan({
    bindingReport: {
      decisions: [{
        selected: { library: 'vant', component: 'VanButton' },
        styleResolution: { ignored: ['internal-padding'], wrapperStyle: { width: '168px' } },
        candidates: []
      }]
    }
  });

  assert.equal(themePlan.patches[0].strategy, 'css-var');
  assert.equal(themePlan.patches[0].targetFile, 'src/styles/vant.css');
  assert.equal(themePlan.patches[0].suggested, '#2563eb');
  assert.ok(overridesPlan.patches.some((patch) => patch.selector === '.pr-bind-van-button'));
  assert.ok(overridesPlan.rejected.some((rejection) => rejection.property === 'internal-padding'));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js tests/component-binding.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `patch-plan.js` or missing `projectThemeForAdapter`.

- [ ] **Step 3: Extend theme resolution for project context**

Modify `src/codegen/binding/theme.js`:

```js
function camelFromCssVar(cssVar) {
  return cssVar
    .replace(/^--van-/, '')
    .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function tokensFromCssVars(cssVars = {}) {
  const tokens = {};
  for (const [cssVar, value] of Object.entries(cssVars)) {
    if (cssVar === '--van-primary-color') {
      tokens.primaryColor = value;
    } else {
      tokens[camelFromCssVar(cssVar)] = value;
    }
  }
  return tokens;
}

export function projectThemeForAdapter({ adapter, projectContext, config = {} }) {
  const explicit = config.theme?.[adapter.id];
  if (explicit) {
    return explicit;
  }
  const source = projectContext?.themeSources?.find((theme) => theme.library === adapter.id);
  if (!source) {
    return null;
  }
  return {
    source: source.source,
    tokens: {
      ...(source.tokens ?? {}),
      ...tokensFromCssVars(source.cssVars)
    },
    cssVars: source.cssVars ?? {},
    confidence: source.confidence,
    reasons: source.reasons ?? []
  };
}
```

- [ ] **Step 4: Implement patch plan builders**

Create `src/codegen/binding/patch-plan.js`:

```js
function kebab(value) {
  return String(value ?? '')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sourceForLibrary(projectContext, library) {
  return projectContext?.themeSources?.find((theme) => theme.library === library)?.source ?? null;
}

export function createThemePatchPlan({ themeResults = {}, projectContext = null } = {}) {
  const patches = [];
  for (const [library, result] of Object.entries(themeResults)) {
    for (const [property, delta] of Object.entries(result.themeDelta ?? {})) {
      patches.push({
        id: `theme-${kebab(library)}-${kebab(property)}`,
        library,
        targetFile: sourceForLibrary(projectContext, library),
        strategy: delta.strategy,
        operation: delta.strategy === 'css-var' ? 'set-css-var' : 'set-token',
        path: delta.path ?? delta.variable,
        current: delta.current,
        suggested: delta.target,
        confidence: 0.86,
        reasons: [
          `design.${property}`,
          delta.strategy === 'css-var' ? `css-var.${delta.variable}` : `theme-token.${delta.path}`
        ]
      });
    }
  }
  return {
    patches: patches.sort((a, b) => a.id.localeCompare(b.id)),
    diagnostics: []
  };
}

export function createSharedOverridesPlan({ bindingReport } = {}) {
  const patches = [];
  const rejected = [];
  for (const decision of bindingReport?.decisions ?? []) {
    const component = decision.selected?.component;
    const library = decision.selected?.library;
    if (!component || !library || !decision.styleResolution) {
      continue;
    }
    const selector = `.pr-bind-${kebab(component)}`;
    const wrapperStyle = decision.styleResolution.wrapperStyle ?? {};
    if (Object.keys(wrapperStyle).length > 0) {
      patches.push({
        id: `override-${kebab(component)}`,
        scope: 'shared-class',
        selector,
        properties: wrapperStyle,
        component,
        library,
        confidence: 0.72,
        reasons: ['theme.token.unavailable', 'stylePolicy.allowSharedOverride']
      });
    }
    for (const property of decision.styleResolution.ignored ?? []) {
      rejected.push({
        component,
        property,
        reason: 'Deep selectors are disabled by default'
      });
    }
  }
  return {
    patches: patches.sort((a, b) => a.id.localeCompare(b.id)),
    rejected: rejected.sort((a, b) => `${a.component}:${a.property}`.localeCompare(`${b.component}:${b.property}`))
  };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js tests/component-binding.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/binding/patch-plan.js src/codegen/binding/theme.js tests/project-aware-binding.test.js
git commit -m "feat: plan project theme patches"
```

---

### Task 4: Vue Project-Aware Reports And Adapter Orchestration

**Files:**
- Modify: `src/codegen/vue.js`
- Modify: `tests/vue-codegen.test.js`

**Interfaces:**
- Consumes:
  - `generateVueUi(spec, { outDir, profile, componentBindingConfig, projectRoot })`
  - `scanVueProject`
  - `buildProjectAdapter`
  - `projectThemeForAdapter`
  - `createThemePatchPlan`
  - `createSharedOverridesPlan`
- Produces:
  - Existing v5 artifacts when `projectRoot` is omitted.
  - Additional project-aware artifacts when `projectRoot` is provided:
    - `project-context-report.json`
    - `project-component-adapter.json`
    - `theme-patch-plan.json`
    - `shared-overrides-plan.json`

- [ ] **Step 1: Add failing Vue project-aware generation test**

Append to `tests/vue-codegen.test.js`:

```js
async function createProjectAwareVueProject() {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-target-'));
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: {
      vue: '^3.5.0',
      'ant-design-vue': '^4.2.0',
      vant: '^4.9.0'
    }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), "import Antd from 'ant-design-vue';\nimport 'vant/lib/index.css';\n", 'utf8');
  await writeFile(join(projectRoot, 'src/styles/vant.css'), ':root { --van-primary-color: #1989fa; }\n', 'utf8');
  await writeFile(join(projectRoot, 'src/components/BaseButton.vue'), [
    '<script setup lang="ts">',
    'defineOptions({ name: "BaseButton" });',
    'defineProps<{ type?: "primary" | "default"; disabled?: boolean }>();',
    '</script>',
    '<template><button><slot /></button></template>'
  ].join('\n'), 'utf8');
  return projectRoot;
}

test('generateVueUi component profile writes project-aware binding artifacts', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-project-aware-'));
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

  const contextPath = filePath(result, 'project-context-report.json');
  const adapterPath = filePath(result, 'project-component-adapter.json');
  const themePatchPath = filePath(result, 'theme-patch-plan.json');
  const overridesPath = filePath(result, 'shared-overrides-plan.json');
  const bindingsPath = filePath(result, 'component-bindings-report.json');
  const appPath = filePath(result, 'App.vue');

  assert.equal(contextPath, join(outDir, 'project-context-report.json'));
  assert.equal(adapterPath, join(outDir, 'project-component-adapter.json'));
  assert.equal(themePatchPath, join(outDir, 'theme-patch-plan.json'));
  assert.equal(overridesPath, join(outDir, 'shared-overrides-plan.json'));

  const context = JSON.parse(await readFile(contextPath, 'utf8'));
  const adapter = JSON.parse(await readFile(adapterPath, 'utf8'));
  const bindings = JSON.parse(await readFile(bindingsPath, 'utf8'));
  const app = await readFile(appPath, 'utf8');

  assert.equal(context.dependencies.vue, '^3.5.0');
  assert.equal(adapter.id, 'project-local');
  assert.ok(bindings.decisions.some((decision) => decision.selected?.library === 'project-local'));
  assert.match(app, /import \{ default as BaseButton \} from '@\/components\/BaseButton.vue';/);
  assert.match(app, /<BaseButton/);
});

test('generateVueUi omits project-aware artifacts when projectRoot is not provided', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-no-project-'));
  const spec = await exportPageSpec(fixturePath.pathname, {
    profile: 'default',
    assetOutDir: outDir
  });

  const result = await generateVueUi(spec, { outDir, profile: 'component' });
  assert.equal(filePath(result, 'project-context-report.json'), undefined);
  assert.equal(filePath(result, 'project-component-adapter.json'), undefined);
  assert.equal(filePath(result, 'theme-patch-plan.json'), undefined);
  assert.equal(filePath(result, 'shared-overrides-plan.json'), undefined);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js tests/project-aware-binding.test.js tests/component-binding.test.js
```

Expected: FAIL because `generateVueUi` does not accept `projectRoot` or write project-aware artifacts.

- [ ] **Step 3: Import project-aware helpers in Vue generator**

Modify `src/codegen/vue.js` imports:

```js
import { createSharedOverridesPlan, createThemePatchPlan } from './binding/patch-plan.js';
import { buildProjectAdapter } from './binding/project-adapter.js';
import { scanVueProject } from './binding/project-scan.js';
import { analyzeThemeDelta, projectThemeForAdapter, resolveEffectiveTheme } from './binding/theme.js';
```

- [ ] **Step 4: Refactor theme report builder to accept project context**

Replace `buildThemeReports` in `src/codegen/vue.js` with:

```js
function buildThemeReports({ adapters, designTokens, projectContext = null, config = {} }) {
  const libraryFit = [];
  const themeResults = {};

  for (const adapter of adapters) {
    const projectTheme = projectThemeForAdapter({ adapter, projectContext, config });
    const effective = resolveEffectiveTheme({ adapter, projectTheme });
    const delta = analyzeThemeDelta({
      adapter,
      effectiveTheme: effective.effectiveTheme,
      designTokens
    });
    themeResults[adapter.id] = {
      ...delta,
      effectiveTheme: effective.effectiveTheme,
      themeSource: effective.themeSource,
      projectThemeConfidence: projectTheme?.confidence ?? null
    };
    libraryFit.push({
      library: adapter.id,
      overallConfidence: adapter.id === 'project-local' ? 0.9 : (adapter.id === 'ant-design-vue' ? 0.86 : 0.62),
      componentCoverage: adapter.id === 'project-local' ? 0.82 : (adapter.id === 'ant-design-vue' ? 0.74 : 0.58),
      themeDeltaCost: Object.keys(delta.themeDelta).length / 10,
      recommended: adapter.id === 'project-local' || adapter.id === 'ant-design-vue',
      themeSource: effective.themeSource
    });
  }

  return { libraryFit, themeResults };
}
```

- [ ] **Step 5: Wire projectRoot into `generateVueUi`**

Change the function signature and orchestration in `src/codegen/vue.js`:

```js
export async function generateVueUi(spec, {
  outDir,
  profile = 'absolute',
  componentBindingConfig = null,
  projectRoot = null
} = {}) {
  await mkdir(outDir, { recursive: true });
  const appPath = join(outDir, 'App.vue');
  const reportPath = join(outDir, 'generation-report.json');
  const themeReportPath = join(outDir, 'theme-delta-report.json');
  const bindingsReportPath = join(outDir, 'component-bindings-report.json');
  const projectContextPath = join(outDir, 'project-context-report.json');
  const projectAdapterPath = join(outDir, 'project-component-adapter.json');
  const themePatchPlanPath = join(outDir, 'theme-patch-plan.json');
  const sharedOverridesPlanPath = join(outDir, 'shared-overrides-plan.json');
  const diagnostics = [...(spec.diagnostics ?? [])];
  const files = [
    { path: appPath, role: 'vue-sfc' },
    { path: reportPath, role: 'report' }
  ];
  const config = normalizeBindingConfig(componentBindingConfig ?? {
    componentLibraries: [
      { id: 'ant-design-vue', priority: 80 },
      { id: 'vant', priority: 60 }
    ],
    threshold: 0.82
  });
  const projectContext = profile === 'component' && projectRoot
    ? await scanVueProject({ projectRoot })
    : null;
  const projectAdapter = projectContext ? buildProjectAdapter(projectContext) : null;
  const adapters = projectAdapter ? [projectAdapter, ...builtInAdapters] : builtInAdapters;
  const normalizedConfig = projectAdapter
    ? normalizeBindingConfig({
      ...config,
      componentLibraries: [
        { id: 'project-local', priority: 100 },
        ...config.componentLibraries
      ]
    })
    : config;
  const designTokens = designTokensForBinding(spec);
  const themeReport = buildThemeReports({
    adapters,
    designTokens,
    projectContext,
    config: componentBindingConfig ?? {}
  });
  const semanticNodes = semanticTreeFromPageSpec(spec);
  const bindingReport = profile === 'component'
    ? bindPageSpecComponents({
      semanticNodes,
      adapters,
      config: normalizedConfig,
      themeResults: themeReport.themeResults
    })
    : null;
  const themePatchPlan = projectContext
    ? createThemePatchPlan({ themeResults: themeReport.themeResults, projectContext })
    : null;
  const sharedOverridesPlan = projectContext
    ? createSharedOverridesPlan({ bindingReport })
    : null;

  if (profile === 'component') {
    files.push({ path: themeReportPath, role: 'theme-report' });
    files.push({ path: bindingsReportPath, role: 'binding-report' });
  }
  if (projectContext) {
    files.push({ path: projectContextPath, role: 'project-context-report' });
    files.push({ path: projectAdapterPath, role: 'project-adapter' });
    files.push({ path: themePatchPlanPath, role: 'theme-patch-plan' });
    files.push({ path: sharedOverridesPlanPath, role: 'shared-overrides-plan' });
  }

  await writeFile(appPath, renderVueSfc(spec, { bindingReport }), 'utf8');
  await writeGenerationReport({ reportPath, report: { target: 'vue', profile, files, diagnostics, sourceLayerIds: spec.layoutTree?.sourceLayerIds ?? [] } });
  if (profile === 'component') {
    await writeGenerationReport({ reportPath: themeReportPath, report: themeReport });
    await writeGenerationReport({ reportPath: bindingsReportPath, report: bindingReport });
  }
  if (projectContext) {
    await writeGenerationReport({ reportPath: projectContextPath, report: projectContext });
    await writeGenerationReport({ reportPath: projectAdapterPath, report: projectAdapter });
    await writeGenerationReport({ reportPath: themePatchPlanPath, report: themePatchPlan });
    await writeGenerationReport({ reportPath: sharedOverridesPlanPath, report: sharedOverridesPlan });
  }

  return { target: 'vue', profile, files, diagnostics };
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js tests/project-aware-binding.test.js tests/component-binding.test.js
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/codegen/vue.js tests/vue-codegen.test.js
git commit -m "feat: generate project-aware vue binding reports"
```

---

### Task 5: CLI, MCP, Types, And README ProjectRoot Plumbing

**Files:**
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Modify: `tests/vue-codegen.test.js`
- Modify: `tests/mcp.test.js`

**Interfaces:**
- Consumes:
  - `generateVueUi(spec, { outDir, profile, componentBindingConfig, projectRoot })`
- Produces:
  - CLI `--project-root` for `generate --target vue` and `convert --target vue`
  - MCP `projectRoot` field for `generate_ui_code` and `convert_design_to_code`
  - Public TypeScript declarations for project-aware reports and patch plans

- [ ] **Step 1: Add failing CLI and MCP projectRoot tests**

Append to `tests/vue-codegen.test.js`:

```js
test('CLI convert passes project root to Vue component generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-vue-cli-project-root-'));
  const projectRoot = await createProjectAwareVueProject();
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
    '--out',
    outDir
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.codegen.target, 'vue');
  assert.ok(output.codegen.files.some((file) => file.path === join(outDir, 'project-context-report.json')));
});
```

Append to `tests/mcp.test.js`:

```js
async function createMcpVueProject() {
  const projectRoot = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-vue-target-'));
  await mkdir(join(projectRoot, 'src/components'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), "import Antd from 'ant-design-vue';\n", 'utf8');
  await writeFile(join(projectRoot, 'src/components/BaseButton.vue'), [
    '<script setup lang="ts">',
    'defineOptions({ name: "BaseButton" });',
    'defineProps<{ disabled?: boolean }>();',
    '</script>',
    '<template><button><slot /></button></template>'
  ].join('\n'), 'utf8');
  return projectRoot;
}

test('convert_design_to_code MCP tool passes projectRoot to Vue generation', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-mcp-project-root-'));
  const projectRoot = await createMcpVueProject();
  const result = await callPixelRosettaTool('convert_design_to_code', {
    designFile: fixturePath.pathname,
    outDir,
    target: 'vue',
    vueProfile: 'component',
    projectRoot
  });

  assert.equal(result.structuredContent.codegen.target, 'vue');
  assert.ok(result.structuredContent.codegen.files.some((file) => file.path.endsWith('project-context-report.json')));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js tests/mcp.test.js
```

Expected: FAIL because CLI/MCP do not accept or pass `projectRoot`.

- [ ] **Step 3: Modify CLI projectRoot pass-through**

In `src/cli.js`, update usage text:

```js
'pixelrosetta generate <design-file> --target html|react|vue --profile <profile> --project-root <dir> --out <dir>',
'pixelrosetta convert <design-file> --target react|vue --react-profile absolute|component --vue-profile absolute|component --component-binding-config <file> --project-root <dir> --out <dir>',
```

In `generateCommand`, read and pass `projectRoot`:

```js
const projectRoot = readFlag(args, '--project-root');
...
printJson(await generator(spec, target === 'vue' ? { outDir, projectRoot } : { outDir }));
```

In `convertCommand`, read and pass `projectRoot`:

```js
const projectRoot = readFlag(args, '--project-root');
...
const codegen = target === 'vue'
  ? await generateVueUi(spec, { outDir, profile: vueProfile, componentBindingConfig, projectRoot })
  : await generateReactUi(spec, { outDir, profile: reactProfile });
```

- [ ] **Step 4: Modify MCP schemas and pass-through**

In `src/mcp/tools.js`, add `projectRoot` to `generate_ui_code` and `convert_design_to_code` schemas:

```js
projectRoot: { type: 'string', description: 'Optional Vue project root for read-only project-aware binding.' }
```

Pass it to Vue generation:

```js
const codegen = target === 'vue'
  ? await generator(spec, {
    outDir: args.outDir,
    profile: args.vueProfile ?? 'absolute',
    componentBindingConfig: args.componentBindingConfig ?? null,
    projectRoot: args.projectRoot ?? null
  })
  : await generator(spec, {
    outDir: args.outDir,
    profile: target === 'react' ? (args.reactProfile ?? 'absolute') : undefined
  });
```

Apply this same Vue branch in both `generateTool` and `convertDesignToCodeTool`.

- [ ] **Step 5: Update public types**

Modify `src/types.d.ts`:

```ts
export interface ProjectAwareBindingDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  path?: string;
}

export interface ProjectContextReport {
  projectRoot: string;
  filesRead: string[];
  dependencies: Record<string, string>;
  entryFiles: string[];
  uiLibraries: Array<{
    id: string;
    version: string | null;
    installed: boolean;
    evidence: string[];
  }>;
  themeSources: Array<Record<string, unknown>>;
  localComponents: Array<Record<string, unknown>>;
  diagnostics: ProjectAwareBindingDiagnostic[];
}

export interface ProjectPatchPlan {
  patches: Array<Record<string, unknown>>;
  diagnostics?: ProjectAwareBindingDiagnostic[];
  rejected?: Array<Record<string, unknown>>;
}

export interface GenerateVueUiOptions {
  outDir: string;
  profile?: VueGenerationProfile;
  componentBindingConfig?: ComponentBindingConfig | null;
  projectRoot?: string | null;
}
```

- [ ] **Step 6: Update README**

Add a v5.1 subsection under the v5 Vue Component Binding section:

```md
### v5.1 Project-Aware Binding

Vue component generation can inspect an existing Vue project without mutating it:

```bash
node src/cli.js convert path/to/file.sketch --target vue --vue-profile component --project-root /path/to/vue-project --out /tmp/pixelrosetta-vue
```

When `projectRoot` is provided, PixelRosetta writes `project-context-report.json`,
`project-component-adapter.json`, `theme-patch-plan.json`, and
`shared-overrides-plan.json` in addition to the v5 Vue reports. These are
read-only analysis and patch suggestions; PixelRosetta does not apply them to
the project.
```
```

- [ ] **Step 7: Run focused tests**

Run:

```bash
pnpm exec node --test tests/vue-codegen.test.js tests/mcp.test.js tests/project-aware-binding.test.js
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/cli.js src/mcp/tools.js src/types.d.ts README.md tests/vue-codegen.test.js tests/mcp.test.js
git commit -m "feat: expose project-aware vue binding"
```

---

### Task 6: Final Verification

**Files:**
- Modify only if verification reveals a defect:
  - `src/codegen/binding/*.js`
  - `src/codegen/vue.js`
  - `src/cli.js`
  - `src/mcp/tools.js`
  - `src/types.d.ts`
  - `README.md`
  - tests touched by the defect

**Interfaces:**
- Consumes: all public and internal interfaces from Tasks 1-5.
- Produces: final green verification and clean commit history.

- [ ] **Step 1: Run project-aware focused tests**

Run:

```bash
pnpm exec node --test tests/project-aware-binding.test.js tests/vue-codegen.test.js tests/component-binding.test.js tests/mcp.test.js
```

Expected: PASS.

- [ ] **Step 2: Run full test suite**

Run:

```bash
pnpm test
```

Expected: all tests pass.

- [ ] **Step 3: Run agent smoke test**

Run:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: JSON output with `"ok": true`. A deterministic `visual.browserUnavailable` diagnostic is acceptable when the local browser is unavailable.

- [ ] **Step 4: Check whitespace**

Run:

```bash
git diff --check
```

Expected: no output and exit code 0.

- [ ] **Step 5: Check singular componentLibrary is absent**

Run:

```bash
rg -n "componentLibrary\"" src tests README.md docs/superpowers/plans/2026-06-30-pixelrosetta-v5-1-project-aware-binding.md
```

Expected: no output. The runtime config path must use plural `componentLibraries`.

- [ ] **Step 6: Check no project mutation API was added**

Run:

```bash
rg -n "applyThemePatch|apply_project|writeFile\\([^,]+projectRoot|rm -rf|exec\\(" src tests README.md
```

Expected: no project patch application API and no project code execution path. Matches in unrelated existing tests or docs must be reviewed and documented in the final report.

- [ ] **Step 7: Commit verification-only fixes if needed**

If Steps 1-6 required fixes, commit them:

```bash
git add src/codegen/binding/project-scan.js src/codegen/binding/project-adapter.js src/codegen/binding/patch-plan.js src/codegen/binding/theme.js src/codegen/binding/engine.js src/codegen/vue.js src/cli.js src/mcp/tools.js src/types.d.ts README.md tests/project-aware-binding.test.js tests/vue-codegen.test.js tests/mcp.test.js
git commit -m "fix: stabilize project-aware vue binding"
```

If no fixes were needed, do not create an empty commit.

---

## Final Verification Checklist

- [ ] `pnpm exec node --test tests/project-aware-binding.test.js`
- [ ] `pnpm exec node --test tests/vue-codegen.test.js`
- [ ] `pnpm exec node --test tests/component-binding.test.js`
- [ ] `pnpm exec node --test tests/mcp.test.js`
- [ ] `pnpm test`
- [ ] `pnpm exec node scripts/smoke-agent.mjs`
- [ ] `git diff --check`
- [ ] `rg -n "componentLibrary\"" src tests README.md docs/superpowers/plans/2026-06-30-pixelrosetta-v5-1-project-aware-binding.md`
- [ ] `rg -n "applyThemePatch|apply_project|writeFile\\([^,]+projectRoot|rm -rf|exec\\(" src tests README.md`

## Execution Notes

- Implement tasks in order. Later tasks depend on exact interfaces produced by earlier tasks.
- Use an isolated worktree for implementation execution.
- Do not push unless the user explicitly asks.
- Do not remove or rewrite v5 commits.
- Do not add network-required runtime dependencies.
- Keep generated patch plans as reports only; do not apply them.
