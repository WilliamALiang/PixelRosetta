# PixelRosetta v10.4 Agent Workflow Packaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the PixelRosetta MCP/CLI workflow easier for agents to consume without expanding guarded apply permissions.

**Architecture:** Add a concise `workflowSummary` to the existing agent handoff artifact and return payload. The summary is structured data, not executable shell text: it lists artifact readiness, diagnostic counts, component-library guidance, and safe MCP/CLI next-step hints. Documentation and smoke coverage then assert that agents can see the summary and the mixed-library examples.

**Tech Stack:** Node.js 22, ESM JavaScript, existing PixelRosetta MCP/CLI modules, Node built-in test runner, no dependency installation, no target-project execution, no target-project write-scope expansion.

## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.4 agent workflow packaging with `workflowSummary`, safe
next-step hints, mixed-library MCP descriptions, README adapter guidance, smoke
coverage, and focused/full verification.

Verification completed:

- `pnpm exec node --test tests/handoff.test.js` passed.
- `pnpm exec node --test tests/mcp.test.js tests/vue-codegen.test.js tests/handoff.test.js` passed 63/63.
- `pnpm exec node scripts/smoke-agent.mjs` passed and reported `agentHandoff.workflowSummary`.
- `pnpm test` passed 336/336.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, smoke startup, validators, and existing guarded safety code.

## Global Constraints

- v10.4 improves documentation, reports, smoke coverage, and tool ergonomics only.
- v10.4 must not add guarded repair action kinds or guarded apply write classes.
- v10.4 must not edit business Vue components, generated Vue SFCs, package files, lockfiles, route files, store files, Vite config, or project build config.
- v10.4 must not install dependencies, run package managers, run Vite, or execute target project code.
- Safe next-step hints must be structured tool/argument metadata and must not require blind shell command execution.

---

## File Structure

- Modify `src/codegen/handoff/create.js`: build and attach `workflowSummary`.
- Modify `tests/handoff.test.js`: assert summary structure, safe hints, and blocked diagnostic guidance.
- Modify `src/types.d.ts`: document the new return summary shape.
- Modify `src/mcp/tools.js`: clarify MCP descriptions for mixed-library config and handoff summary.
- Modify `tests/mcp.test.js`: assert MCP descriptions mention mixed libraries and workflow summaries.
- Modify `scripts/smoke-agent.mjs`: verify handoff summary exists and include it in smoke JSON.
- Modify `README.md`: add v10.4 examples for Ant Design Vue, Vant, mixed libraries, adapter validation, and handoff summary consumption.
- Modify `tests/vue-codegen.test.js`: assert README documents v10.4 guidance.
- Modify this plan: implementation status and completed checkboxes.

---

### Task 1: Handoff Workflow Summary

**Files:**
- Modify: `tests/handoff.test.js`
- Modify: `src/codegen/handoff/create.js`
- Modify: `src/types.d.ts`

**Interfaces:**
- Produces handoff artifact field:
  - `workflowSummary.schemaVersion: "pixelrosetta.workflow-summary.v1"`
  - `workflowSummary.status`
  - `workflowSummary.artifacts.ready | missing | optionalMissing`
  - `workflowSummary.diagnostics.blockingCount | warningCount | visualEvidenceDegraded`
  - `workflowSummary.componentLibraries.mode`
  - `workflowSummary.safeNextSteps[]`
- Produces return payload field:
  - `CreateAgentHandoffResult.workflowSummary`

- [x] **Step 1: Write failing workflow summary tests**

In `tests/handoff.test.js`, extend `createAgentHandoff writes a conservative needs-review handoff`:

```js
  assert.equal(handoff.workflowSummary.schemaVersion, 'pixelrosetta.workflow-summary.v1');
  assert.equal(handoff.workflowSummary.status, 'needs-review');
  assert.ok(handoff.workflowSummary.artifacts.ready.includes('integration-plan'));
  assert.equal(handoff.workflowSummary.diagnostics.blockingCount, 0);
  assert.equal(handoff.workflowSummary.diagnostics.visualEvidenceDegraded, true);
  assert.equal(handoff.workflowSummary.componentLibraries.mode, 'multi-library');
  assert.ok(handoff.workflowSummary.componentLibraries.examples.includes('ant-design-vue'));
  assert.ok(handoff.workflowSummary.componentLibraries.examples.includes('vant'));
  assert.ok(handoff.workflowSummary.safeNextSteps.some((step) => (
    step.id === 'safe.create-guarded-repair-plan' &&
    step.tool === 'create_guarded_repair_plan' &&
    step.cli === 'guarded-repair-plan' &&
    !Object.prototype.hasOwnProperty.call(step, 'command')
  )));
  assert.ok(handoff.workflowSummary.safeNextSteps.some((step) => (
    step.id === 'safe.apply-guarded-repair-dry-run' &&
    step.tool === 'apply_guarded_repair' &&
    step.arguments.dryRun === true &&
    Array.isArray(step.arguments.acceptedRepairIds) &&
    step.arguments.acceptedRepairIds.length === 0
  )));
```

In `createAgentHandoff blocks unsafe commands in quality and pack artifacts`, append:

```js
  assert.ok(handoff.workflowSummary.safeNextSteps.some((step) => (
    step.id === 'safe.review-blocking-diagnostics' &&
    step.kind === 'review-diagnostics'
  )));
  assert.equal(
    handoff.workflowSummary.safeNextSteps.some((step) => step.id === 'safe.create-guarded-repair-plan'),
    false
  );
```

- [x] **Step 2: Run failing focused tests**

Run:

```bash
pnpm exec node --test tests/handoff.test.js
```

Expected: FAIL because `workflowSummary` does not exist.

- [x] **Step 3: Implement workflow summary helpers**

In `src/codegen/handoff/create.js`, add near the existing helper functions:

```js
const WORKFLOW_SUMMARY_SCHEMA_VERSION = 'pixelrosetta.workflow-summary.v1';

function artifactBuckets(artifacts = []) {
  return {
    ready: artifacts.filter((artifact) => artifact.status === 'ready').map((artifact) => artifact.role),
    missing: artifacts.filter((artifact) => artifact.status === 'missing').map((artifact) => artifact.role),
    optionalMissing: artifacts.filter((artifact) => artifact.status === 'optional-missing').map((artifact) => artifact.role)
  };
}

function safeStep(id, kind, title, extra = {}) {
  return {
    id,
    kind,
    title,
    ...extra
  };
}

function workflowSummary({ status, evidence, qualityGate, visualEvidence, diagnostics, handoffFile, options }) {
  const blockingCount = diagnostics.filter((diagnostic) => diagnostic.severity === 'block').length;
  const warningCount = diagnostics.filter((diagnostic) => diagnostic.severity === 'warn').length;
  const safeNextSteps = [
    safeStep('safe.review-handoff', 'review-artifact', 'Review the agent handoff artifact', {
      artifactRole: 'agent-handoff',
      arguments: { handoffFile }
    })
  ];

  if (blockingCount > 0 || status === 'blocked') {
    safeNextSteps.push(safeStep('safe.review-blocking-diagnostics', 'review-diagnostics', 'Resolve blocking diagnostics before creating a guarded repair plan'));
  } else {
    safeNextSteps.push(safeStep('safe.create-guarded-repair-plan', 'mcp-tool', 'Create a guarded repair plan for review', {
      tool: 'create_guarded_repair_plan',
      cli: 'guarded-repair-plan',
      arguments: {
        handoffFile,
        qualityRepairPlanFile: qualityGate.repairPlanFile,
        projectRoot: evidence.projectRoot
      }
    }));
    safeNextSteps.push(safeStep('safe.apply-guarded-repair-dry-run', 'mcp-tool', 'Dry-run explicitly accepted guarded repair actions', {
      tool: 'apply_guarded_repair',
      cli: 'apply-guarded-repair',
      arguments: {
        guardedRepairPlanFile: '<pixelrosetta.guarded-repair-plan.json>',
        projectRoot: evidence.projectRoot,
        acceptedRepairIds: [],
        dryRun: true
      }
    }));
  }

  return {
    schemaVersion: WORKFLOW_SUMMARY_SCHEMA_VERSION,
    status,
    summary: status === 'blocked'
      ? 'Blocked: review diagnostics before guarded repair planning.'
      : 'Review evidence, create a guarded repair plan, then dry-run only explicitly accepted actions.',
    artifacts: artifactBuckets(evidence.artifacts),
    diagnostics: {
      blockingCount,
      warningCount,
      visualEvidenceDegraded: Boolean(visualEvidence.degraded)
    },
    componentLibraries: {
      mode: 'multi-library',
      configField: 'componentLibraries',
      examples: ['ant-design-vue', 'vant']
    },
    safeNextSteps
  };
}
```

- [x] **Step 4: Attach summary to handoff and return payload**

In `createAgentHandoff`, replace the handoff object construction with:

```js
  const handoff = {
    schemaVersion: HANDOFF_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status,
    source: { ... },
    target: { framework: 'vue', profile: 'component' },
    project: { ... },
    artifacts: evidence.artifacts,
    qualityGate,
    visualEvidence: { ... },
    adapterValidation: { status: 'not-run', reports: [] },
    readiness: { ... },
    diagnostics
  };
  const handoffFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.agent-handoff.json'), {
    ...handoff,
    workflowSummary: workflowSummary({
      status,
      evidence,
      qualityGate,
      visualEvidence,
      diagnostics,
      handoffFile: join(outDir, 'pixelrosetta.agent-handoff.json'),
      options
    })
  });
```

Return the same summary:

```js
  return {
    status,
    handoffFile,
    visualEvidenceFile: visualEvidence.evidenceFile ?? options.visualEvidenceFile ?? null,
    workflowSummary: handoff.workflowSummary,
    diagnostics
  };
```

If the exact object construction differs, keep the final artifact and return payload equivalent.

- [x] **Step 5: Update public types**

In `src/types.d.ts`, add:

```ts
export interface AgentWorkflowSummary {
  schemaVersion: 'pixelrosetta.workflow-summary.v1';
  status: AgentHandoffStatus;
  summary: string;
  artifacts: Record<string, string[]>;
  diagnostics: {
    blockingCount: number;
    warningCount: number;
    visualEvidenceDegraded: boolean;
  };
  componentLibraries: {
    mode: 'multi-library';
    configField: 'componentLibraries';
    examples: string[];
  };
  safeNextSteps: Array<Record<string, unknown>>;
}
```

Add `workflowSummary: AgentWorkflowSummary;` to `CreateAgentHandoffResult`.

- [x] **Step 6: Run focused tests**

Run:

```bash
pnpm exec node --test tests/handoff.test.js
```

Expected: PASS.

- [x] **Step 7: Commit**

```bash
git add src/codegen/handoff/create.js src/types.d.ts tests/handoff.test.js
git commit -m "feat: add agent workflow summary"
```

---

### Task 2: MCP, Smoke, And Documentation Packaging

**Files:**
- Modify: `src/mcp/tools.js`
- Modify: `tests/mcp.test.js`
- Modify: `scripts/smoke-agent.mjs`
- Modify: `README.md`
- Modify: `tests/vue-codegen.test.js`
- Modify: `docs/superpowers/plans/2026-07-05-pixelrosetta-v10-4-agent-workflow-packaging.md`

**Interfaces:**
- Consumes:
  - `createAgentHandoff(...).workflowSummary`
  - handoff artifact `workflowSummary`
- Produces:
  - smoke JSON `agentHandoff.workflowSummary`
  - README v10.4 guidance
  - clearer MCP descriptions

- [x] **Step 1: Add MCP description tests**

In `tests/mcp.test.js`, add:

```js
test('MCP schemas document mixed-library config and workflow summaries', () => {
  const generateTool = pixelRosettaTools.find((candidate) => candidate.name === 'generate_ui_code');
  const convertTool = pixelRosettaTools.find((candidate) => candidate.name === 'convert_design_to_code');
  const handoffTool = pixelRosettaTools.find((candidate) => candidate.name === 'create_agent_handoff');

  assert.match(generateTool.inputSchema.properties.componentBindingConfig.description, /componentLibraries/i);
  assert.match(convertTool.inputSchema.properties.componentBindingConfig.description, /Ant Design Vue/i);
  assert.match(convertTool.inputSchema.properties.componentBindingConfig.description, /Vant/i);
  assert.match(handoffTool.description, /workflowSummary/);
  assert.match(handoffTool.inputSchema.properties.qualityRepairPlanFile.description, /safe next/i);
});
```

- [x] **Step 2: Add README test assertions**

In `tests/vue-codegen.test.js`, extend the README test:

```js
  assert.match(readme, /v10\.4 Agent Workflow Packaging/);
  assert.match(readme, /workflowSummary/);
  assert.match(readme, /componentLibraries/);
  assert.match(readme, /Ant Design Vue/);
  assert.match(readme, /Vant/);
  assert.match(readme, /validate_component_adapter/);
```

- [x] **Step 3: Run failing docs/MCP tests**

Run:

```bash
pnpm exec node --test tests/mcp.test.js tests/vue-codegen.test.js
```

Expected: FAIL because descriptions and README do not mention v10.4 yet.

- [x] **Step 4: Update MCP descriptions**

In `src/mcp/tools.js`, update descriptions:

```js
componentBindingConfig: {
  type: 'object',
  description: 'Optional Vue Component Binding Protocol v1 config. Use componentLibraries for mixed Ant Design Vue, Vant, and project-local adapters.'
}
```

For `create_agent_handoff`, update:

```js
description: 'Write a conservative PixelRosetta agent handoff artifact with workflowSummary safe next-step hints from validated integration-pack evidence.',
qualityRepairPlanFile: { type: 'string', description: 'Optional pixelrosetta.quality-repair-plan.json artifact used to build safe next-step hints.' }
```

- [x] **Step 5: Update smoke output**

In `scripts/smoke-agent.mjs`, after reading `handoffArtifact`, assert:

```js
    if (handoffArtifact.workflowSummary?.schemaVersion !== 'pixelrosetta.workflow-summary.v1') {
      throw new Error('handoff smoke did not write a v10.4 workflow summary');
    }
```

In the final JSON under `agentHandoff`, add:

```js
        workflowSummary: {
          status: handoffArtifact.workflowSummary.status,
          safeNextSteps: handoffArtifact.workflowSummary.safeNextSteps.length,
          componentLibraries: handoffArtifact.workflowSummary.componentLibraries.examples
        }
```

- [x] **Step 6: Update README guidance**

In `README.md`, add after v10.3:

```md
### v10.4 Agent Workflow Packaging

v10.4 adds a concise `workflowSummary` to `pixelrosetta.agent-handoff.json`.
It summarizes artifact readiness, diagnostic counts, degraded visual evidence,
multi-library adapter guidance, and safe next-step hints for MCP tools and CLI
subcommands. The hints are structured metadata, not shell commands, so agents
still need explicit review and accepted ids before guarded apply.

Mixed-library Vue example:

```json
{
  "componentLibraries": [
    { "id": "ant-design-vue", "priority": 90 },
    { "id": "vant", "priority": 70 }
  ],
  "threshold": 0.82
}
```

Adapter authors should validate new adapters with `validate_component_adapter`
or `node src/cli.js validate-adapter <adapter.json> --out <dir>`. Adapter data
must use `componentLibraries` metadata and should document props, slots,
variants, and style policy. Singular `componentLibrary` is rejected.
```

- [x] **Step 7: Run focused tests and smoke**

Run:

```bash
pnpm exec node --test tests/mcp.test.js tests/vue-codegen.test.js tests/handoff.test.js
pnpm exec node scripts/smoke-agent.mjs
```

Expected: PASS and smoke JSON includes `agentHandoff.workflowSummary`.

- [x] **Step 8: Run final verification**

Run:

```bash
pnpm test
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep|workflowSummary|safeNextSteps" src tests README.md docs/superpowers/plans/2026-07-05-pixelrosetta-v10-4-agent-workflow-packaging.md
```

Expected: tests pass; diff check clean; singular `componentLibrary` only appears in rejection tests, validators, and docs; execution/install/deep-selector hits remain limited to existing safety tests, validators, docs, and smoke server startup.

- [x] **Step 9: Update implementation status**

Add near the top of this plan:

```md
## Implementation Status (2026-07-05)

Status: implemented and verified.

Implemented v10.4 agent workflow packaging with `workflowSummary`, safe
next-step hints, mixed-library MCP descriptions, README adapter guidance, smoke
coverage, and focused/full verification.

Verification completed:

- `pnpm exec node --test tests/handoff.test.js` passed.
- `pnpm exec node --test tests/mcp.test.js tests/vue-codegen.test.js tests/handoff.test.js` passed.
- `pnpm exec node scripts/smoke-agent.mjs` passed.
- `pnpm test` passed.
- `git diff --check HEAD` passed.
- Safety scans produced only expected hits in docs, tests, smoke startup, validators, and existing guarded safety code.
```

- [x] **Step 10: Commit**

```bash
git add src/mcp/tools.js tests/mcp.test.js scripts/smoke-agent.mjs README.md tests/vue-codegen.test.js docs/superpowers/plans/2026-07-05-pixelrosetta-v10-4-agent-workflow-packaging.md
git commit -m "docs: package agent workflow guidance"
```

---

## Self-Review Checklist

- Handoff summary is structured metadata and contains no `command` field.
- Safe next steps do not apply repairs automatically.
- Documentation covers Ant Design Vue, Vant, mixed libraries, and adapter validation.
- Smoke verifies the v10.4 handoff summary.
- No dependency installation, target execution, new write classes, or target-project write expansion are introduced.
