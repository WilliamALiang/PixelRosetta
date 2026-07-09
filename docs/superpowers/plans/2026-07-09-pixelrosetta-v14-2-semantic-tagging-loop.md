# PixelRosetta v14.2 Semantic Tagging Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an agent/model-assisted semantic tagging loop so PixelRosetta can choose DOM, component-library, icon, and bitmap output more accurately without letting a model rewrite rule-owned Sketch facts.

**Architecture:** v14.2 sits after v14.1 import, structured layout, and asset binding. PixelRosetta emits a bounded semantic tagging request from the Page Spec; an agent or optional model provider returns a structured tag patch; PixelRosetta validates that patch against immutable geometry, text, styles, source ids, and asset facts before applying it to preview/codegen decisions.

**Tech Stack:** Node.js ESM, `node:test`, existing Page Spec and component-binding modules, MCP/CLI agent workflow, optional model provider interface only.

## Global Constraints

- Do not hard-code one model vendor, one agent runtime, or one component library.
- Do not let model output mutate geometry, colors, text content, source layer ids, paint order, bitmap paths, or Sketch asset metadata.
- Keep deterministic rules authoritative for import, layout, style extraction, mask handling, resource binding, rendering, and diagnostics.
- Let model/agent decisions cover only bounded semantic roles, grouping intent, component fit, slot fit, and DOM-vs-component-vs-asset preference.
- Preserve traceability from every accepted semantic tag to `sourceLayerIds`.
- Validate every tag patch before it can affect preview, Vue/React/HTML codegen, or integration packs.
- Keep direct CSS-expressible primitive shapes as DOM unless an accepted high-confidence semantic tag explicitly classifies the visual as a preserved bitmap/image.
- Default sketchtool/native export rasters to retina-safe scale metadata; never upscale low-density assets silently.
- Use TDD for each implementation task.

---

## File Map

- Create: `src/semantic/tagging.js` for candidate extraction, patch validation, and patch application.
- Modify: `src/agent-api.js` to export semantic tagging helpers and schema constants.
- Modify: `src/types.d.ts` to publish request/patch/report types.
- Modify: `src/mcp/tools.js` to expose request/validate/apply tools for agents.
- Modify: `src/cli.js` to add local workflow commands for debugging without MCP.
- Modify: `src/codegen/binding/semantic.js` to consume accepted tags when building semantic nodes.
- Modify: `src/core/pipeline.js` only at the boundary where accepted tags affect DOM/component/asset policy.
- Test: `tests/semantic-tagging.test.js`, `tests/agent-api.test.js`, `tests/mcp.test.js`, and focused codegen tests.

---

### Task 1: Semantic Tagging Request Contract

**Files:**
- Create: `src/semantic/tagging.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Test: `tests/semantic-tagging.test.js`
- Test: `tests/agent-api.test.js`

**Interfaces:**
- Consumes: `createSemanticTaggingRequest(pageSpec, options?)`
- Produces:
  - `SEMANTIC_TAGGING_SCHEMA_VERSION = 'pixelrosetta.semantic-tagging.v1'`
  - `createSemanticTaggingRequest(pageSpec, options?)`
  - request shape:

```json
{
  "schemaVersion": "pixelrosetta.semantic-tagging.v1",
  "page": { "id": "page-home", "name": "Home" },
  "candidates": [
    {
      "candidateId": "tag-candidate-search-box",
      "nodeId": "layout-search-box",
      "sourceLayerIds": ["search-box"],
      "immutableFacts": {
        "type": "group",
        "name": "搜索框",
        "geometry": { "x": 149, "y": 48, "width": 130, "height": 34 },
        "text": ["请输入内容"],
        "children": [
          { "nodeId": "layout-search-bg", "type": "shape", "name": "矩形" },
          { "nodeId": "layout-search-icon", "type": "group", "name": "搜索" },
          { "nodeId": "layout-placeholder", "type": "text", "name": "请输入内容" }
        ]
      },
      "ruleHints": ["has-rounded-background", "has-leading-icon", "has-placeholder-text"],
      "allowedRoles": ["search-field", "input", "button", "icon", "image", "background", "card", "text", "unknown"]
    }
  ]
}
```

- [x] **Step 1: Write the failing request test**

Add `tests/semantic-tagging.test.js`:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  SEMANTIC_TAGGING_SCHEMA_VERSION,
  createSemanticTaggingRequest
} from '../src/semantic/tagging.js';

test('createSemanticTaggingRequest emits bounded candidates with immutable facts', () => {
  const pageSpec = {
    metadata: { page: { id: 'page-home', name: 'Home' } },
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      name: 'Home',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [
        {
          id: 'layout-search-box',
          sourceLayerIds: ['search-box'],
          type: 'group',
          name: '搜索框',
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          children: [
            {
              id: 'layout-search-bg',
              sourceLayerIds: ['search-bg'],
              type: 'shape',
              name: '矩形',
              shape: 'rounded-rect',
              geometry: { x: 149, y: 48, width: 130, height: 34 },
              styles: { fills: ['#ffffff'], radius: 17 },
              children: []
            },
            {
              id: 'layout-search-icon',
              sourceLayerIds: ['search-icon'],
              type: 'group',
              name: '搜索',
              geometry: { x: 153, y: 53, width: 24, height: 24 },
              children: []
            },
            {
              id: 'layout-placeholder',
              sourceLayerIds: ['placeholder'],
              type: 'text',
              name: '请输入内容',
              text: { content: '请输入内容' },
              geometry: { x: 183, y: 57, width: 60, height: 17 },
              children: []
            }
          ]
        }
      ]
    }
  };

  const request = createSemanticTaggingRequest(pageSpec);
  const candidate = request.candidates.find((item) => item.nodeId === 'layout-search-box');

  assert.equal(request.schemaVersion, SEMANTIC_TAGGING_SCHEMA_VERSION);
  assert.equal(candidate.immutableFacts.name, '搜索框');
  assert.deepEqual(candidate.immutableFacts.text, ['请输入内容']);
  assert.deepEqual(candidate.ruleHints, ['has-rounded-background', 'has-leading-icon', 'has-placeholder-text']);
  assert.ok(candidate.allowedRoles.includes('search-field'));
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/semantic-tagging.test.js`

Expected: FAIL with module-not-found or missing export for `src/semantic/tagging.js`.

- [x] **Step 3: Implement minimal request creation**

Create `src/semantic/tagging.js` with:

```js
export const SEMANTIC_TAGGING_SCHEMA_VERSION = 'pixelrosetta.semantic-tagging.v1';

const ALLOWED_ROLES = [
  'search-field',
  'input',
  'button',
  'icon',
  'image',
  'background',
  'card',
  'list',
  'list-item',
  'tab',
  'navigation',
  'text',
  'unknown'
];

function flatten(node, nodes = []) {
  if (!node || node.visible === false) return nodes;
  nodes.push(node);
  for (const child of node.children ?? []) flatten(child, nodes);
  return nodes;
}

function textLeaves(node) {
  return flatten(node, []).filter((item) => item.type === 'text' || item.text).map((item) => item.text?.content ?? item.name).filter(Boolean);
}

function hasRoundedBackground(node) {
  return (node.children ?? []).some((child) => child.type === 'shape' && Number(child.styles?.radius ?? 0) > 0);
}

function hasLeadingIcon(node) {
  const textNode = (node.children ?? []).find((child) => child.type === 'text' || child.text);
  if (!textNode) return false;
  return (node.children ?? []).some((child) => child !== textNode && child.geometry?.x < textNode.geometry?.x && child.geometry?.width <= 32 && child.geometry?.height <= 32);
}

function ruleHints(node) {
  return [
    hasRoundedBackground(node) ? 'has-rounded-background' : null,
    hasLeadingIcon(node) ? 'has-leading-icon' : null,
    textLeaves(node).some((text) => /请输入|搜索|Search|search|placeholder/i.test(text)) ? 'has-placeholder-text' : null
  ].filter(Boolean);
}

function immutableFacts(node) {
  return {
    type: node.type,
    name: node.name,
    geometry: node.geometry,
    text: textLeaves(node),
    children: (node.children ?? []).map((child) => ({
      nodeId: child.id,
      type: child.type,
      name: child.name
    }))
  };
}

function candidateFor(node) {
  return {
    candidateId: `tag-candidate-${node.id}`,
    nodeId: node.id,
    sourceLayerIds: node.sourceLayerIds ?? [],
    immutableFacts: immutableFacts(node),
    ruleHints: ruleHints(node),
    allowedRoles: ALLOWED_ROLES
  };
}

export function createSemanticTaggingRequest(pageSpec = {}) {
  const nodes = flatten(pageSpec.layoutTree, []);
  const candidates = nodes
    .filter((node) => (node.children ?? []).length > 0 || node.type === 'text' || node.type === 'image' || node.asset)
    .map(candidateFor);
  return {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    page: pageSpec.metadata?.page ?? {},
    candidates
  };
}
```

Export the functions from `src/agent-api.js`.

- [x] **Step 4: Run tests to verify they pass**

Run: `node --test tests/semantic-tagging.test.js tests/agent-api.test.js`

Expected: PASS.

---

### Task 2: Semantic Tag Patch Validator

**Files:**
- Modify: `src/semantic/tagging.js`
- Modify: `src/types.d.ts`
- Test: `tests/semantic-tagging.test.js`

**Interfaces:**
- Consumes: `validateSemanticTaggingPatch(request, patch)`
- Produces: accepted tags and diagnostics.

- [x] **Step 1: Write failing validator tests**

Add to `tests/semantic-tagging.test.js`:

```js
test('validateSemanticTaggingPatch accepts bounded roles and blocks immutable mutations', () => {
  const request = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    candidates: [
      {
        candidateId: 'tag-candidate-search-box',
        nodeId: 'layout-search-box',
        sourceLayerIds: ['search-box'],
        allowedRoles: ['search-field', 'input', 'unknown'],
        immutableFacts: {
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          text: ['请输入内容']
        }
      }
    ]
  };
  const patch = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    tags: [
      {
        candidateId: 'tag-candidate-search-box',
        role: 'search-field',
        confidence: 0.91,
        outputPreference: 'dom',
        evidence: ['rounded background', 'leading search icon', 'placeholder text'],
        immutableFacts: {
          geometry: { x: 149, y: 48, width: 131, height: 34 },
          text: ['请输入内容']
        }
      }
    ]
  };

  const report = validateSemanticTaggingPatch(request, patch);

  assert.equal(report.acceptedTags.length, 0);
  assert.equal(report.diagnostics[0].code, 'semanticTagging.immutableMutation');
});

test('validateSemanticTaggingPatch accepts high-confidence search-field tags', () => {
  const request = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    candidates: [
      {
        candidateId: 'tag-candidate-search-box',
        nodeId: 'layout-search-box',
        sourceLayerIds: ['search-box'],
        allowedRoles: ['search-field', 'input', 'unknown'],
        immutableFacts: {
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          text: ['请输入内容']
        }
      }
    ]
  };
  const patch = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    tags: [
      {
        candidateId: 'tag-candidate-search-box',
        role: 'search-field',
        confidence: 0.91,
        outputPreference: 'dom',
        evidence: ['rounded background', 'leading search icon', 'placeholder text']
      }
    ]
  };

  const report = validateSemanticTaggingPatch(request, patch);

  assert.equal(report.acceptedTags[0].role, 'search-field');
  assert.equal(report.acceptedTags[0].nodeId, 'layout-search-box');
  assert.deepEqual(report.diagnostics, []);
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `node --test tests/semantic-tagging.test.js`

Expected: FAIL because `validateSemanticTaggingPatch` is not implemented.

- [x] **Step 3: Implement validator**

Add `validateSemanticTaggingPatch()` to `src/semantic/tagging.js`:

```js
function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function validateSemanticTaggingPatch(request = {}, patch = {}) {
  const candidates = new Map((request.candidates ?? []).map((candidate) => [candidate.candidateId, candidate]));
  const acceptedTags = [];
  const diagnostics = [];

  if (patch.schemaVersion !== SEMANTIC_TAGGING_SCHEMA_VERSION) {
    diagnostics.push({ code: 'semanticTagging.schemaVersionMismatch', severity: 'error' });
    return { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION, acceptedTags, diagnostics };
  }

  for (const tag of patch.tags ?? []) {
    const candidate = candidates.get(tag.candidateId);
    if (!candidate) {
      diagnostics.push({ code: 'semanticTagging.unknownCandidate', severity: 'error', candidateId: tag.candidateId });
      continue;
    }
    if (!(candidate.allowedRoles ?? []).includes(tag.role)) {
      diagnostics.push({ code: 'semanticTagging.roleNotAllowed', severity: 'error', candidateId: tag.candidateId, role: tag.role });
      continue;
    }
    if (tag.immutableFacts && !sameJson(tag.immutableFacts, candidate.immutableFacts)) {
      diagnostics.push({ code: 'semanticTagging.immutableMutation', severity: 'error', candidateId: tag.candidateId });
      continue;
    }
    if (!Number.isFinite(Number(tag.confidence)) || Number(tag.confidence) < 0.75) {
      diagnostics.push({ code: 'semanticTagging.lowConfidence', severity: 'warning', candidateId: tag.candidateId, confidence: tag.confidence });
      continue;
    }
    acceptedTags.push({
      candidateId: tag.candidateId,
      nodeId: candidate.nodeId,
      sourceLayerIds: candidate.sourceLayerIds ?? [],
      role: tag.role,
      confidence: Number(tag.confidence),
      outputPreference: tag.outputPreference ?? 'dom',
      evidence: tag.evidence ?? []
    });
  }

  return { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION, acceptedTags, diagnostics };
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `node --test tests/semantic-tagging.test.js`

Expected: PASS.

---

### Task 3: Apply Tags To DOM/Asset/Component Policy

**Files:**
- Modify: `src/semantic/tagging.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/codegen/binding/semantic.js`
- Test: `tests/semantic-tagging.test.js`
- Test: `tests/preview.test.js`

**Interfaces:**
- Consumes: accepted tags from `validateSemanticTaggingPatch()`.
- Produces: `applySemanticTagsToPageSpec(pageSpec, acceptedTags)` and node-level `semanticTag` metadata.

- [x] **Step 1: Write failing application test**

Add:

```js
test('applySemanticTagsToPageSpec preserves facts and annotates target nodes', () => {
  const pageSpec = {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [
        {
          id: 'layout-search-box',
          sourceLayerIds: ['search-box'],
          type: 'group',
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          children: []
        }
      ]
    }
  };

  const nextSpec = applySemanticTagsToPageSpec(pageSpec, [
    {
      nodeId: 'layout-search-box',
      sourceLayerIds: ['search-box'],
      role: 'search-field',
      confidence: 0.91,
      outputPreference: 'dom'
    }
  ]);

  assert.equal(nextSpec.layoutTree.children[0].semanticTag.role, 'search-field');
  assert.equal(nextSpec.layoutTree.children[0].geometry.width, 130);
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `node --test tests/semantic-tagging.test.js`

Expected: FAIL because `applySemanticTagsToPageSpec` is missing.

- [x] **Step 3: Implement patch application**

Add:

```js
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function annotate(node, tagsByNodeId) {
  const tag = tagsByNodeId.get(node.id);
  return {
    ...node,
    ...(tag ? { semanticTag: tag } : {}),
    children: (node.children ?? []).map((child) => annotate(child, tagsByNodeId))
  };
}

export function applySemanticTagsToPageSpec(pageSpec = {}, acceptedTags = []) {
  const nextSpec = clone(pageSpec);
  const tagsByNodeId = new Map(acceptedTags.map((tag) => [tag.nodeId, tag]));
  nextSpec.layoutTree = annotate(nextSpec.layoutTree, tagsByNodeId);
  nextSpec.semanticTagging = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    acceptedTagCount: acceptedTags.length
  };
  return nextSpec;
}
```

Update asset policy in `src/core/pipeline.js` so `semanticTag.outputPreference === 'dom'` blocks native/raster replacement for that node and its immediate CSS-expressible children, while `outputPreference === 'asset'` allows existing design asset preservation.

- [x] **Step 4: Run focused tests**

Run: `node --test tests/semantic-tagging.test.js tests/preview.test.js`

Expected: PASS.

---

### Task 4: Agent/MCP Workflow Boundary

**Files:**
- Modify: `src/mcp/tools.js`
- Modify: `src/cli.js`
- Modify: `README.md`
- Test: `tests/mcp.test.js`
- Test: `tests/cli.test.js`

**Interfaces:**
- Produces MCP tools:
  - `create_semantic_tagging_request`
  - `validate_semantic_tagging_patch`
  - `apply_semantic_tagging_patch`
- Produces CLI commands:
  - `pixelrosetta semantic-request <page-spec.json> --out <dir>`
  - `pixelrosetta semantic-apply <page-spec.json> --patch <semantic-tags.json> --out <dir>`

- [x] **Step 1: Write failing MCP and CLI tests**

Add tests that:

```js
assert.ok(toolNames.includes('create_semantic_tagging_request'));
assert.ok(toolNames.includes('validate_semantic_tagging_patch'));
assert.ok(toolNames.includes('apply_semantic_tagging_patch'));
```

and verify the CLI writes `semantic-tagging-request.json`.

- [x] **Step 2: Run tests to verify they fail**

Run: `node --test tests/mcp.test.js tests/cli.test.js --test-name-pattern "semantic"`

Expected: FAIL because the tools and commands do not exist.

- [x] **Step 3: Implement tools and commands**

Wire the helpers from `src/semantic/tagging.js` through MCP and CLI. The tools must read/write JSON files only; they must not call a model directly.

- [x] **Step 4: Run tests to verify they pass**

Run: `node --test tests/mcp.test.js tests/cli.test.js --test-name-pattern "semantic"`

Expected: PASS.

---

### Task 5: Optional Model Provider Orchestrator

**Files:**
- Create: `src/semantic/model-loop.js`
- Modify: `src/agent-api.js`
- Test: `tests/semantic-tagging.test.js`

**Interfaces:**
- Consumes:

```ts
type SemanticModelProvider = {
  completeJson(input: {
    schemaVersion: string;
    system: string;
    request: unknown;
    responseSchema: unknown;
  }): Promise<unknown>;
}
```

- Produces:

```js
runSemanticTaggingLoop({ pageSpec, modelProvider })
```

- [x] **Step 1: Write failing orchestrator test**

Use a fake provider:

```js
test('runSemanticTaggingLoop validates model JSON before applying tags', async () => {
  const pageSpec = { metadata: { page: { id: 'p', name: 'P' } }, layoutTree: { id: 'root', type: 'frame', sourceLayerIds: ['root'], geometry: { x: 0, y: 0, width: 100, height: 100 }, children: [] } };
  const result = await runSemanticTaggingLoop({
    pageSpec,
    modelProvider: {
      async completeJson() {
        return { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION, tags: [] };
      }
    }
  });
  assert.equal(result.validation.acceptedTags.length, 0);
  assert.equal(result.pageSpec.semanticTagging.acceptedTagCount, 0);
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/semantic-tagging.test.js --test-name-pattern "runSemanticTaggingLoop"`

Expected: FAIL because `runSemanticTaggingLoop` is missing.

- [x] **Step 3: Implement orchestrator without vendor coupling**

Implement `runSemanticTaggingLoop()` as:

```js
export async function runSemanticTaggingLoop({ pageSpec, modelProvider }) {
  const request = createSemanticTaggingRequest(pageSpec);
  const patch = await modelProvider.completeJson({
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    system: 'Return only valid PixelRosetta semantic tag patch JSON. Do not mutate immutable facts.',
    request,
    responseSchema: { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION }
  });
  const validation = validateSemanticTaggingPatch(request, patch);
  return {
    request,
    patch,
    validation,
    pageSpec: applySemanticTagsToPageSpec(pageSpec, validation.acceptedTags)
  };
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `node --test tests/semantic-tagging.test.js`

Expected: PASS.

---

### Task 6: Agent Workflow Semantic Loop Integration

**Files:**
- Modify: `src/workflow/agent-workflow.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Test: `tests/agent-workflow.test.js`

**Interfaces:**
- Consumes optional `semanticModelProvider` in `runAgentWorkflow()`.
- Produces semantic artifacts before Vue generation:
  - `semantic-tagging-request.json`
  - `semantic-tagging-patch.json`
  - `semantic-tagging-validation.json`
  - `page-spec.semantic.json`

- [x] **Step 1: Write failing workflow integration test**

Added `runAgentWorkflow can apply semantic model tags before Vue generation`,
using a fake model provider and fake Vue generator to prove the validated
`semanticTag` reaches codegen input.

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/agent-workflow.test.js`

Expected: FAIL because `runAgentWorkflow()` did not accept or apply
`semanticModelProvider`.

- [x] **Step 3: Implement workflow integration**

`runAgentWorkflow()` now runs `runSemanticTaggingLoop()` when
`semanticModelProvider` is supplied, writes semantic request/patch/validation
artifacts, writes `page-spec.semantic.json`, and passes the validated tagged
Page Spec into Vue generation.

- [x] **Step 4: Run tests to verify they pass**

Run: `node --test tests/agent-workflow.test.js`

Expected: PASS.

---

### Task 7: Pre-Binding Semantic Patch Entry Points

**Files:**
- Modify: `src/core/pipeline.js`
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Create: `src/semantic/artifacts.js`
- Test: `tests/pipeline.test.js`
- Test: `tests/cli.test.js`
- Test: `tests/mcp.test.js`

**Interfaces:**
- Consumes optional `semanticPatch` in `exportPageSpec()`.
- Consumes CLI `--semantic-patch <file>` in `export`, `preview`, `generate`,
  and `convert`.
- Consumes MCP `semanticPatch` object or `semanticPatchFile` path in
  `export_page_spec`, `render_ui_preview`, `generate_ui_code`,
  `convert_design_to_code`, and `convert_design_to_react`.
- Writes semantic evidence artifacts beside normal output:
  - `semantic-tagging-request.json`
  - `semantic-tagging-patch.json`
  - `semantic-tagging-validation.json`
  - `page-spec.semantic.json`

- [x] **Step 1: Write failing pre-binding pipeline test**

Added coverage proving `exportPageSpec({ semanticPatch })` applies accepted
tags before native page export/resource decisions. The RED run failed because
the native export provider still received the layer.

- [x] **Step 2: Write failing CLI and MCP tests**

Added CLI `convert --semantic-patch` and MCP `convert_design_to_code` tests
that require semantic evidence artifacts and a tagged Page Spec. The RED run
failed because the entry points ignored semantic patch input.

- [x] **Step 3: Implement pre-binding semantic patch application**

`exportPageSpec()` now validates `semanticPatch` against a request generated
from the freshly built layout tree, applies accepted tags before resource
binding/native export/vector raster fallback, and records `semanticTagging`
summary data on the Page Spec.

- [x] **Step 4: Wire CLI/MCP artifact output**

CLI and MCP design/codegen entry points now pass semantic patches into
`exportPageSpec()` and write request/patch/validation/tagged Page Spec
artifacts for agent traceability.

- [x] **Step 5: Verify**

Run:

```bash
node --test tests/pipeline.test.js --test-name-pattern semantic
node --test tests/cli.test.js --test-name-pattern semantic
node --test tests/mcp.test.js --test-name-pattern semantic
```

Expected: PASS.

---

### Task 8: Pre-Binding Semantic Model Provider

**Files:**
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Test: `tests/pipeline.test.js`

**Interfaces:**
- Consumes optional `semanticModelProvider` in `exportPageSpec()`.
- Calls `semanticModelProvider.completeJson()` with a bounded semantic tagging
  request generated from the freshly built layout tree.
- Applies accepted tags before resource binding, native export, and vector
  raster fallback decisions.
- Keeps explicit `semanticPatch` higher priority than provider-driven model
  generation.

- [x] **Step 1: Write failing pre-binding provider test**

Added coverage proving `exportPageSpec({ semanticModelProvider })` calls a fake
provider before native page export/resource decisions. The RED run failed
because the provider was not called and the native export provider still
received the layer.

- [x] **Step 2: Implement provider-driven patch creation**

`exportPageSpec()` now calls `semanticModelProvider.completeJson()` only when no
explicit `semanticPatch` is supplied, then validates and applies the returned
patch through the same immutable-fact boundary used by agent-provided patches.

- [x] **Step 3: Document public type and README contract**

`ExportPageSpecOptions` now exposes `semanticModelProvider?: SemanticModelProvider`.
README documents that `exportPageSpec()` accepts both `semanticPatch` and
`semanticModelProvider`, and that both apply before resource binding/native
export decisions.

- [x] **Step 4: Verify**

Run:

```bash
node --test --test-reporter=dot tests/pipeline.test.js
node --test --test-reporter=dot tests/semantic-tagging.test.js tests/agent-workflow.test.js
node --test --test-reporter=dot tests/*.test.js
npm run smoke:real-sketch
git diff --check
```

Expected: PASS.

---

### Task 9: Agent-Callable Pre-Binding Semantic Request

**Files:**
- Modify: `src/core/pipeline.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/cli.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Test: `tests/pipeline.test.js`
- Test: `tests/mcp.test.js`
- Test: `tests/cli.test.js`
- Test: `tests/agent-api.test.js`

**Interfaces:**
- Add `createSemanticTaggingRequestFromDesign(designFile, options)` for
  programmatic host agents.
- Add MCP tool `create_design_semantic_tagging_request` for plugin hosts that
  use tool calls.
- Add CLI command `semantic-request-design <design-file> --out <dir>` for hosts
  that can only run local commands.
- The request is generated from the freshly imported design/layout tree before
  resource binding, native export, preview, or codegen decisions.

- [x] **Step 1: Write failing core/MCP/CLI/agent-api tests**

Added tests proving the new function/tool/command/export must exist and must
return `preBinding: true` plus `semantic-tagging-request.json` and
`diagnostics.json`. RED runs failed with missing export, unknown MCP tool, and
unknown CLI command.

- [x] **Step 2: Implement pre-binding request creation**

`createSemanticTaggingRequestFromDesign()` now imports the design, builds the
layout tree, and calls the same bounded request factory used by the pre-binding
model provider path. It does not bind resources, call sketchtool/native export,
write preview HTML, generate code, or mutate target projects.

- [x] **Step 3: Expose agent-facing entry points**

MCP exposes `create_design_semantic_tagging_request`; CLI exposes
`semantic-request-design`; `pixelrosetta/agent-api` exports
`createSemanticTaggingRequestFromDesign`; public types and README document the
two-stage flow.

- [x] **Step 4: Verify**

Run:

```bash
node --test tests/pipeline.test.js --test-name-pattern "createSemanticTaggingRequestFromDesign"
node --test tests/mcp.test.js --test-name-pattern "pre-binding requests from design files"
node --test tests/cli.test.js --test-name-pattern "semantic-request-design"
node --test tests/agent-api.test.js --test-name-pattern "agent API package export|README and public types"
```

Expected: PASS.

---

### Task 10: Rich Visual Facts In Semantic Request

**Files:**
- Modify: `src/semantic/tagging.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Test: `tests/semantic-tagging.test.js`

**Interfaces:**
- Expand each semantic candidate's `immutableFacts` with bounded visual facts:
  styles, shape, asset metadata, layout hints, opacity, rotation, mask, and
  direct child source ids, geometry, text, styles, shape, and asset metadata.
- Keep image bytes, executable fields, target project code, and large native
  export payloads out of the request.
- Preserve the validator rule that any model-echoed mutation of immutable facts
  blocks that tag.

- [x] **Step 1: Write failing visual-facts request test**

Added coverage proving request candidates must include enough visual facts for a
model to distinguish card/image/form/icon/DOM choices without seeing generated
resources. The RED run failed because candidate styles were missing.

- [x] **Step 2: Implement bounded visual facts**

`createSemanticTaggingRequest()` now summarizes style facts, asset metadata, and
direct child visual facts. It intentionally excludes image bytes and executable
content.

- [x] **Step 3: Update public type and README contract**

`SemanticTaggingCandidate.immutableFacts` now documents optional style, asset,
layout, and child visual fields. README explains that these are immutable facts
for model classification and validation rejects model mutations.

- [x] **Step 4: Verify**

Run:

```bash
node --test --test-reporter=dot tests/semantic-tagging.test.js
node --test --test-reporter=dot tests/agent-api.test.js tests/pipeline.test.js --test-name-pattern "semantic|Semantic"
node --check src/semantic/tagging.js
```

Expected: PASS.

---

### Task 11: Semantic Request Context Budget Controls

**Files:**
- Modify: `src/semantic/tagging.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Test: `tests/semantic-tagging.test.js`

**Interfaces:**
- `createSemanticTaggingRequest(pageSpec, options)` supports:
  - `maxCandidateTextFacts`;
  - `maxChildFacts`;
  - `maxChildTextFacts`.
- Defaults remain generous enough for ordinary controls/cards, but large pages
  no longer repeat unbounded descendant text inside every child summary.

- [x] **Step 1: Write failing bounds test**

Added coverage proving semantic request generation must cap candidate text,
direct child summaries, and per-child text when options are supplied. The RED
run failed because all descendant text was emitted.

- [x] **Step 2: Implement bounds**

Semantic request generation now applies default limits and caller-provided
limits while preserving rule hints and immutable validation behavior.

- [x] **Step 3: Document options**

Public types expose `SemanticTaggingRequestOptions`; README names the available
budget controls for host agents.

- [x] **Step 4: Verify**

Run:

```bash
node --test --test-reporter=dot tests/semantic-tagging.test.js
node --test --test-reporter=dot tests/agent-api.test.js tests/pipeline.test.js --test-name-pattern "semantic|Semantic"
node --check src/semantic/tagging.js
```

Expected: PASS.

---

### Task 12: Semantic Loop Coverage Summary

**Files:**
- Modify: `src/semantic/model-loop.js`
- Modify: `src/workflow/agent-workflow.js`
- Modify: `src/agent-api.js`
- Modify: `src/types.d.ts`
- Modify: `README.md`
- Test: `tests/semantic-tagging.test.js`
- Test: `tests/agent-workflow.test.js`
- Test: `tests/agent-api.test.js`

**Purpose:** Make the model-assisted semantic loop observable enough for plugin
hosts to decide whether the conversion can proceed or needs another model pass.
The model call should receive high-fidelity conversion guidance, and the result
should summarize coverage instead of exposing only raw patch/validation JSON.

**Interfaces:**
- `runSemanticTaggingLoop()` returns `summary`.
- `summary` includes candidate count, returned tag count, accepted/rejected tag
  count, diagnostic count, role counts, output-preference counts, and bounded
  `uncoveredImportantCandidates`.
- `SemanticModelProvider.completeJson()` receives `task: "semantic-tagging"`.
- `runAgentWorkflow()` copies the summary into
  `report.summary.semanticTagging.coverage`.
- `summarizeSemanticTaggingCoverage()` is exported from `pixelrosetta/agent-api`.
- `maxUncoveredCandidates` controls the uncovered-candidate summary size.

- [x] **Step 1: Write failing semantic coverage test**

Added coverage proving the model prompt names high-fidelity conversion behavior
for form controls and bitmap/image/asset preservation, and proving the loop
returns candidate/tag counts plus uncovered important candidates.

- [x] **Step 2: Implement coverage summary**

`runSemanticTaggingLoop()` now sends `task: "semantic-tagging"` to the injected
provider, expands the system guidance, validates the returned patch, and returns
a bounded semantic coverage summary. Accepted parent semantic tags cover their
direct child candidates in the uncovered-candidate calculation.

- [x] **Step 3: Surface coverage to workflow and public API**

`runAgentWorkflow()` now writes the semantic coverage summary into its report.
`pixelrosetta/agent-api` exports `summarizeSemanticTaggingCoverage()`, and
public types document the summary and provider input fields.

- [x] **Step 4: Document host-agent usage**

README documents the coverage summary and `maxUncoveredCandidates` so an agent
plugin host can decide whether to retry semantic tagging before generating code.

**Verification:**

```bash
node --test tests/semantic-tagging.test.js --test-name-pattern "reports semantic coverage"
node --test tests/agent-workflow.test.js --test-name-pattern "semantic model"
node --test tests/agent-api.test.js
node --check src/semantic/model-loop.js src/workflow/agent-workflow.js
```

Expected: PASS.

---

## Acceptance Gates

- `node --test tests/semantic-tagging.test.js tests/agent-api.test.js tests/mcp.test.js tests/cli.test.js`
- `node --test tests/agent-workflow.test.js`
- `node --test tests/pipeline.test.js --test-name-pattern semantic`
- `node --test tests/preview.test.js tests/vue-codegen.test.js tests/react-codegen.test.js`
- Real Sketch smoke with `docs/公司app.sketch` must show:
  - search/input backgrounds rendered as CSS DOM when tagged or rule-safe;
  - non-replaceable icons remain design assets;
  - native PNG assets have scale metadata of at least 2 when generated through sketchtool;
  - semantic tagging artifacts are written and traceable to `sourceLayerIds`.

## Completion Notes

This plan intentionally separates model judgment from renderer authority. The model can say "this cluster is a search field" or "this icon should stay as design asset"; it cannot change coordinates, colors, text, image bytes, or source ids. That boundary is what lets PixelRosetta remain usable as a cross-agent plugin instead of a one-agent, one-model code generator.
