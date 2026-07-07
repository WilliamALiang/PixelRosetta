# PixelRosetta v8 Agent Readiness Pack Implementation Plan

> Status calibrated on 2026-07-07 in `2026-07-07-pixelrosetta-plan-status-calibration.md`. Remaining unchecked boxes are stale historical execution checklist items, not current implementation gaps verified by code.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the v8 Agent Readiness Pack: a single agent handoff artifact, a Visual Evidence Protocol, and a read-only Adapter Validation Kit for Vue component-library adapters.

**Architecture:** Add focused `src/codegen/artifacts.js`, `src/codegen/handoff/`, and `src/codegen/adapters/` modules, then wire them through the existing CLI, MCP, public API, types, README, and smoke test surfaces. Handoff creation reads v6 integration-pack artifacts, v7 quality artifacts, optional visual evidence, and optional adapter validation reports; it writes only under `outDir` and never mutates `projectRoot`.

**Tech Stack:** Node.js 22, ESM JavaScript, Node built-in test runner, JSON artifact protocols, existing PixelRosetta Vue binding and quality modules, no runtime network access, no dependency installation.

## Implementation Status (2026-07-04)

Status: implemented and locally verified on branch `pixelrosetta-v6-project-integration-pack`.

- Added shared artifact safety and hashing helpers.
- Added Visual Evidence Protocol and v8 Agent Handoff Bundle.
- Added Adapter Validation Kit for declarative Vue component-library adapters.
- Connected visual evidence to v7 quality evaluation.
- Exposed v8 through CLI, MCP, public exports, TypeScript declarations, README, and agent smoke.
- Addressed final review fixes for expanded adapter semantics, plural component-library metadata, unsafe artifact scanning, invalid visual-evidence degradation, and raw path-traversal rejection.
- Verified with focused v8 tests, `pnpm test`, `pnpm exec node scripts/smoke-agent.mjs`, `git diff --check HEAD`, and safety scans.

## Global Constraints

- v8 never writes to `projectRoot`.
- v8 writes only under `outDir`.
- v8 rejects symlink escapes and path traversal for required artifacts and output paths.
- v8 never executes project files, adapter files, generated Vue files, Vite config, package manager commands, or browser install commands.
- v8 never emits or applies deep selectors such as `:deep` or `::v-deep`.
- v8 treats dependency installation, target-project command execution, and destructive operations in input artifacts as blocking diagnostics.
- Handoff `nextActions` are recommendations, not executable commands.
- Missing optional visual inputs produce degraded visual evidence, not failure.
- Invalid optional visual inputs produce `invalid` visual evidence and a handoff warning or block depending on whether the caller explicitly supplied those paths.
- Adapter validation checks declarative Vue component-library adapter files and optional fixtures; it does not import or execute adapter code.
- Existing v5-v7 CLI, MCP, and programmatic flows remain backward compatible.

---

## File Structure

- Create `src/codegen/artifacts.js`: shared path safety, JSON artifact reading/writing, stable JSON hashing, file hashing, PNG signature checks, artifact role helpers, and schema-version extraction.
- Create `src/codegen/handoff/schema.js`: v8 handoff schema constants, visual evidence schema constants, diagnostic helpers, readiness status helpers, and artifact status helpers.
- Create `src/codegen/handoff/visual-evidence.js`: `buildVisualEvidence(options)` and `loadVisualEvidence(filePath)` for screenshots, diff reports, diff images, and degraded browserless evidence.
- Create `src/codegen/handoff/evidence.js`: artifact discovery for v6 pack, v7 quality files, optional page spec, optional visual evidence, and optional adapter validation reports.
- Create `src/codegen/handoff/create.js`: `createAgentHandoff(options)` orchestration and artifact writing.
- Create `src/codegen/adapters/fixtures.js`: read-only fixture loading and expected mapping helpers for adapter validation.
- Create `src/codegen/adapters/validate.js`: `validateComponentAdapter(options)` with schema, semantics, slots, theme, override-policy, and fixture scoring.
- Modify `src/codegen/quality/evidence.js`: accept and load `visualEvidenceFile`.
- Modify `src/codegen/quality/visual.js`: score from Visual Evidence Protocol when available.
- Modify `src/codegen/quality/evaluate.js`: thread `visualEvidenceFile` through the quality gate.
- Modify `src/codegen/quality/schema.js`: reuse shared artifact helpers while preserving existing named exports.
- Modify `src/cli.js`: add `handoff`, `validate-adapter`, and `--visual-evidence` for `quality-check`.
- Modify `src/mcp/tools.js`: add `create_agent_handoff`, `validate_component_adapter`, and `visualEvidenceFile` on `evaluate_integration_quality`.
- Modify `src/core/pipeline.js`: export `createAgentHandoff` and `validateComponentAdapter`.
- Modify `src/types.d.ts`: add v8 handoff, visual evidence, adapter validation, and updated quality option types.
- Modify `README.md`: document v8 CLI, MCP, and runtime boundaries.
- Modify `scripts/smoke-agent.mjs`: create a v8 handoff after v7 quality-check and verify referenced artifacts.
- Create `tests/artifacts.test.js`: shared artifact safety and hashing coverage.
- Create `tests/handoff.test.js`: visual evidence, handoff creation, readiness status, and quality integration coverage.
- Create `tests/adapter-validation.test.js`: adapter validation coverage for built-in adapters and unsafe/incomplete adapters.
- Modify `tests/quality.test.js`, `tests/cli.test.js`, and `tests/mcp.test.js` for public v8 surface coverage.

---

### Task 1: Shared Artifact Safety And Hashing

**Files:**
- Create: `src/codegen/artifacts.js`
- Modify: `src/codegen/quality/schema.js`
- Test: `tests/artifacts.test.js`
- Test: `tests/quality.test.js`

**Interfaces:**
- Consumes: Node `fs/promises`, `crypto`, `path`.
- Produces:
  - `assertSafePath(filePath, label, options): Promise<string>`
  - `prepareArtifactOutDir(outDir, label = 'outDir'): Promise<string>`
  - `writeJsonArtifact(filePath, value): Promise<string>`
  - `readJsonArtifact(filePath, label, options): Promise<object | null>`
  - `stableJson(value): string`
  - `hashJson(value): string`
  - `hashFile(filePath): Promise<string | null>`
  - `extractSchemaVersion(value): string | null`
  - `isContainedPath(parentPath, childPath): boolean`
  - `isPngFile(filePath): Promise<boolean>`

- [ ] **Step 1: Write failing shared artifact tests**

Create `tests/artifacts.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  assertSafePath,
  extractSchemaVersion,
  hashFile,
  hashJson,
  isPngFile,
  prepareArtifactOutDir,
  readJsonArtifact,
  stableJson,
  writeJsonArtifact
} from '../src/codegen/artifacts.js';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('artifact helpers write stable JSON and calculate deterministic hashes', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-artifacts-'));
  const outDir = await prepareArtifactOutDir(join(base, 'out'));
  const filePath = await writeJsonArtifact(join(outDir, 'artifact.json'), { b: 2, a: 1 });

  assert.equal(stableJson({ b: 2, a: 1 }), '{"a":1,"b":2}');
  assert.match(hashJson({ b: 2, a: 1 }), /^sha256:/);
  assert.match(await hashFile(filePath), /^sha256:/);
  assert.equal(extractSchemaVersion({ schemaVersion: 'pixelrosetta.example.v1' }), 'pixelrosetta.example.v1');

  const parsed = await readJsonArtifact(filePath, 'artifact', { mustExist: true });
  assert.deepEqual(parsed, { b: 2, a: 1 });
  assert.match(await readFile(filePath, 'utf8'), /\n$/);
});

test('artifact helpers reject symlinked paths and unsafe leaf types', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-artifacts-symlink-'));
  const realOut = join(base, 'real-out');
  const linkedOut = join(base, 'linked-out');
  await mkdir(realOut, { recursive: true });
  await symlink(realOut, linkedOut);

  await assert.rejects(() => prepareArtifactOutDir(linkedOut), /outDir uses symlink/);
  await assert.rejects(
    () => assertSafePath(join(base, 'missing', 'leaf.json'), 'missingLeaf', { mustExist: true, leafType: 'file' }),
    /missingLeaf does not exist/
  );
});

test('artifact helpers validate PNG signatures without inventing visual evidence', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-artifacts-png-'));
  const pngPath = join(base, 'image.png');
  const textPath = join(base, 'not-image.png');
  await writeFile(pngPath, Buffer.concat([PNG_SIGNATURE, Buffer.from('rest')]));
  await writeFile(textPath, 'not a png', 'utf8');

  assert.equal(await isPngFile(pngPath), true);
  assert.equal(await isPngFile(textPath), false);
  assert.equal(await isPngFile(join(base, 'missing.png')), false);
});
```

- [ ] **Step 2: Run artifact tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/artifacts.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/artifacts.js`.

- [ ] **Step 3: Implement `src/codegen/artifacts.js`**

Create `src/codegen/artifacts.js` with these exported functions:

```js
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function pathInfo(filePath) {
  try {
    return await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function allowedDarwinRootAlias(current, root, segment, index) {
  if (index !== 0 || !['tmp', 'var'].includes(segment)) return null;
  const aliasTarget = await realpath(current).catch(() => null);
  const expectedTarget = join(root, 'private', segment);
  return aliasTarget === expectedTarget ? aliasTarget : null;
}

export async function assertSafePath(filePath, label, {
  mustExist = true,
  leafType = null,
  allowMissingLeaf = false
} = {}) {
  const absolutePath = resolve(filePath);
  const { root } = parse(absolutePath);
  const segments = absolutePath.slice(root.length).split(sep).filter(Boolean);
  let current = root;

  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index]);
    const info = await pathInfo(current);
    if (!info) {
      if (allowMissingLeaf && index === segments.length - 1) return current;
      if (!mustExist && index === segments.length - 1) return current;
      throw new Error(`${label} does not exist: ${filePath}`);
    }
    if (info.isSymbolicLink()) {
      const aliasTarget = await allowedDarwinRootAlias(current, root, segments[index], index);
      if (aliasTarget) {
        current = aliasTarget;
        continue;
      }
      throw new Error(`${label} uses symlink: ${filePath}`);
    }
    if (index < segments.length - 1 && !info.isDirectory()) {
      throw new Error(`${label} parent is not a directory: ${filePath}`);
    }
    if (index === segments.length - 1 && leafType === 'directory' && !info.isDirectory()) {
      throw new Error(`${label} must be a directory: ${filePath}`);
    }
    if (index === segments.length - 1 && leafType === 'file' && !info.isFile()) {
      throw new Error(`${label} must be a file: ${filePath}`);
    }
  }
  return current;
}

export async function prepareArtifactOutDir(outDir, label = 'outDir') {
  const resolvedOutDir = await assertSafePath(outDir, label, {
    leafType: 'directory',
    allowMissingLeaf: true
  });
  await mkdir(resolvedOutDir, { recursive: true });
  await assertSafePath(resolvedOutDir, label, { leafType: 'directory' });
  return resolvedOutDir;
}

export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashJson(value) {
  return `sha256:${createHash('sha256').update(stableJson(value)).digest('hex')}`;
}

export async function hashFile(filePath) {
  const safePath = await assertSafePath(filePath, 'artifact', { mustExist: false, leafType: 'file' }).catch(() => null);
  if (!safePath) return null;
  try {
    return `sha256:${createHash('sha256').update(await readFile(safePath)).digest('hex')}`;
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export async function writeJsonArtifact(filePath, value) {
  await assertSafePath(dirname(filePath), 'artifact parent', { leafType: 'directory' });
  const info = await pathInfo(filePath);
  if (info?.isSymbolicLink()) throw new Error(`artifact uses symlink: ${filePath}`);
  if (info && !info.isFile()) throw new Error(`artifact path is not a file: ${filePath}`);
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
}

export async function readJsonArtifact(filePath, label, { mustExist = true } = {}) {
  if (!filePath) return null;
  const safePath = await assertSafePath(filePath, label, { mustExist, leafType: 'file' });
  try {
    return JSON.parse(await readFile(safePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT' && !mustExist) return null;
    throw error;
  }
}

export function extractSchemaVersion(value) {
  return typeof value?.schemaVersion === 'string' ? value.schemaVersion : null;
}

export function isContainedPath(parentPath, childPath) {
  const parent = resolve(parentPath);
  const child = resolve(childPath);
  return child === parent || child.startsWith(`${parent}${sep}`);
}

export async function isPngFile(filePath) {
  if (!filePath) return false;
  try {
    const safePath = await assertSafePath(filePath, 'png', { mustExist: true, leafType: 'file' });
    const content = await readFile(safePath);
    return content.length >= PNG_SIGNATURE.length &&
      PNG_SIGNATURE.every((byte, index) => content[index] === byte);
  } catch {
    return false;
  }
}
```

- [ ] **Step 4: Reuse shared artifact helpers from quality schema**

Modify `src/codegen/quality/schema.js` imports and exports so existing call sites keep working:

```js
import {
  prepareArtifactOutDir,
  writeJsonArtifact as writeSharedJsonArtifact
} from '../artifacts.js';
```

Replace the local path-safety helper implementation with:

```js
export async function prepareQualityOutDir(outDir) {
  return prepareArtifactOutDir(outDir, 'outDir');
}

export async function writeJsonArtifact(filePath, value) {
  return writeSharedJsonArtifact(filePath, value);
}
```

Remove now-unused `lstat`, `mkdir`, `realpath`, `writeFile`, `dirname`, `join`, `parse`, `resolve`, and `sep` imports from `src/codegen/quality/schema.js`.

- [ ] **Step 5: Run focused tests**

Run:

```bash
pnpm exec node --test tests/artifacts.test.js tests/quality.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/artifacts.js src/codegen/quality/schema.js tests/artifacts.test.js tests/quality.test.js
git commit -m "refactor: share artifact safety helpers"
```

---

### Task 2: Visual Evidence Protocol

**Files:**
- Create: `src/codegen/handoff/schema.js`
- Create: `src/codegen/handoff/visual-evidence.js`
- Test: `tests/handoff.test.js`

**Interfaces:**
- Consumes: `assertSafePath`, `prepareArtifactOutDir`, `readJsonArtifact`, `writeJsonArtifact`, `hashFile`, `isPngFile`.
- Produces:
  - `VISUAL_EVIDENCE_SCHEMA_VERSION = 'pixelrosetta.visual-evidence.v1'`
  - `HANDOFF_SCHEMA_VERSION = 'pixelrosetta.agent-handoff.v1'`
  - `handoffDiagnostic(code, severity, message, details?): object`
  - `visualEvidenceStatus(evidence): 'available' | 'partial' | 'degraded' | 'invalid'`
  - `buildVisualEvidence(options): Promise<VisualEvidence>`
  - `loadVisualEvidence(filePath): Promise<VisualEvidence | null>`

- [ ] **Step 1: Write failing visual evidence tests**

Create `tests/handoff.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  HANDOFF_SCHEMA_VERSION,
  VISUAL_EVIDENCE_SCHEMA_VERSION
} from '../src/codegen/handoff/schema.js';
import {
  buildVisualEvidence,
  loadVisualEvidence
} from '../src/codegen/handoff/visual-evidence.js';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function tempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

async function writePng(filePath) {
  await writeFile(filePath, Buffer.concat([PNG_SIGNATURE, Buffer.from('payload')]));
}

test('visual evidence records available screenshots and diff metrics', async () => {
  const base = await tempDir('pixelrosetta-visual-evidence-');
  const expectedScreenshot = join(base, 'expected.png');
  const actualScreenshot = join(base, 'actual.png');
  const diffImageFile = join(base, 'diff.png');
  const diffReportFile = join(base, 'report.json');
  const outDir = join(base, 'out');
  await mkdir(outDir, { recursive: true });
  await writePng(expectedScreenshot);
  await writePng(actualScreenshot);
  await writePng(diffImageFile);
  await writeFile(diffReportFile, JSON.stringify({
    valid: false,
    changedPixels: 12,
    changedRatio: 0.02,
    threshold: 0.01,
    analysis: { clusters: [{ id: 'cluster-1', changedPixels: 12 }] }
  }), 'utf8');

  const evidence = await buildVisualEvidence({
    expectedScreenshot,
    actualScreenshot,
    diffReportFile,
    diffImageFile,
    outDir
  });

  assert.equal(HANDOFF_SCHEMA_VERSION, 'pixelrosetta.agent-handoff.v1');
  assert.equal(evidence.schemaVersion, VISUAL_EVIDENCE_SCHEMA_VERSION);
  assert.equal(evidence.status, 'available');
  assert.equal(evidence.degraded, false);
  assert.equal(evidence.metrics.changedPixels, 12);
  assert.equal(evidence.metrics.changedRatio, 0.02);
  assert.equal(evidence.clusters.length, 1);
  assert.match(evidence.evidenceFile, /pixelrosetta\.visual-evidence\.json$/);

  const loaded = await loadVisualEvidence(evidence.evidenceFile);
  assert.equal(loaded.status, 'available');
});

test('visual evidence degrades honestly when screenshots are missing', async () => {
  const base = await tempDir('pixelrosetta-visual-degraded-');
  const evidence = await buildVisualEvidence({ outDir: join(base, 'out') });

  assert.equal(evidence.status, 'degraded');
  assert.equal(evidence.degraded, true);
  assert.equal(evidence.fallback.used, true);
  assert.ok(evidence.diagnostics.some((diagnostic) => diagnostic.code === 'visual.evidenceMissing'));
});

test('visual evidence marks explicitly supplied invalid PNGs as invalid', async () => {
  const base = await tempDir('pixelrosetta-visual-invalid-');
  const expectedScreenshot = join(base, 'expected.png');
  const actualScreenshot = join(base, 'actual.png');
  await writeFile(expectedScreenshot, 'not-png', 'utf8');
  await writePng(actualScreenshot);

  const evidence = await buildVisualEvidence({
    expectedScreenshot,
    actualScreenshot,
    outDir: join(base, 'out')
  });

  assert.equal(evidence.status, 'invalid');
  assert.equal(evidence.degraded, true);
  assert.ok(evidence.diagnostics.some((diagnostic) => diagnostic.code === 'visual.screenshotInvalid'));
});
```

- [ ] **Step 2: Run visual evidence tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/handoff.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/handoff/schema.js`.

- [ ] **Step 3: Implement `src/codegen/handoff/schema.js`**

Create:

```js
export const HANDOFF_SCHEMA_VERSION = 'pixelrosetta.agent-handoff.v1';
export const VISUAL_EVIDENCE_SCHEMA_VERSION = 'pixelrosetta.visual-evidence.v1';
export const ADAPTER_VALIDATION_REPORT_SCHEMA_VERSION = 'pixelrosetta.adapter-validation-report.v1';

export function handoffDiagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

export function artifactStatus({ exists, required, schemaSupported = true }) {
  if (!exists && required) return 'missing';
  if (!exists) return 'optional-missing';
  if (!schemaSupported) return 'unsupported-schema';
  return 'ready';
}

export function readinessStatus({ artifacts = [], qualityGate = null, visualEvidence = null, diagnostics = [] } = {}) {
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) return 'blocked';
  if (artifacts.some((artifact) => artifact.required && artifact.status !== 'ready')) return 'blocked';
  if (qualityGate?.status === 'fail') return 'blocked';
  if (qualityGate?.status === 'warn') return 'needs-review';
  if (visualEvidence?.status === 'degraded' || visualEvidence?.status === 'partial') return 'needs-review';
  if (visualEvidence?.status === 'invalid') return 'needs-review';
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'warn')) return 'needs-review';
  return 'ready';
}
```

- [ ] **Step 4: Implement `src/codegen/handoff/visual-evidence.js`**

Create:

```js
import { join } from 'node:path';

import {
  assertSafePath,
  hashFile,
  isPngFile,
  prepareArtifactOutDir,
  readJsonArtifact,
  writeJsonArtifact
} from '../artifacts.js';
import {
  VISUAL_EVIDENCE_SCHEMA_VERSION,
  handoffDiagnostic
} from './schema.js';

function visualInputs(options) {
  return {
    expectedScreenshot: options.expectedScreenshot ?? null,
    actualScreenshot: options.actualScreenshot ?? null,
    diffReportFile: options.diffReportFile ?? null,
    diffImageFile: options.diffImageFile ?? null
  };
}

async function checkedPng(filePath, label) {
  if (!filePath) return { supplied: false, valid: false, hash: null };
  await assertSafePath(filePath, label, { mustExist: true, leafType: 'file' });
  return { supplied: true, valid: await isPngFile(filePath), hash: await hashFile(filePath) };
}

function clustersFromDiff(diffReport) {
  if (Array.isArray(diffReport?.analysis?.clusters)) return diffReport.analysis.clusters;
  if (Array.isArray(diffReport?.clusters)) return diffReport.clusters;
  return [];
}

export async function buildVisualEvidence(options = {}) {
  const diagnostics = [];
  const inputs = visualInputs(options);
  const expected = await checkedPng(inputs.expectedScreenshot, 'expectedScreenshot').catch((error) => {
    diagnostics.push(handoffDiagnostic('visual.screenshotMissing', 'warn', error.message, { path: inputs.expectedScreenshot }));
    return { supplied: Boolean(inputs.expectedScreenshot), valid: false, hash: null };
  });
  const actual = await checkedPng(inputs.actualScreenshot, 'actualScreenshot').catch((error) => {
    diagnostics.push(handoffDiagnostic('visual.screenshotMissing', 'warn', error.message, { path: inputs.actualScreenshot }));
    return { supplied: Boolean(inputs.actualScreenshot), valid: false, hash: null };
  });
  const diffImage = await checkedPng(inputs.diffImageFile, 'diffImageFile').catch((error) => {
    diagnostics.push(handoffDiagnostic('visual.diffImageMissing', 'warn', error.message, { path: inputs.diffImageFile }));
    return { supplied: Boolean(inputs.diffImageFile), valid: false, hash: null };
  });
  const diffReport = inputs.diffReportFile
    ? await readJsonArtifact(inputs.diffReportFile, 'diffReportFile', { mustExist: true })
    : null;

  if ((expected.supplied && !expected.valid) || (actual.supplied && !actual.valid) || (diffImage.supplied && !diffImage.valid)) {
    diagnostics.push(handoffDiagnostic('visual.screenshotInvalid', 'warn', 'Provided visual PNG evidence failed signature validation'));
  }
  if (!expected.supplied && !actual.supplied && !diffReport) {
    diagnostics.push(handoffDiagnostic('visual.evidenceMissing', 'warn', 'No screenshot or diff evidence was supplied'));
  }

  const hasValidScreenshots = expected.valid && actual.valid;
  const hasDiff = Boolean(diffReport);
  const invalid = diagnostics.some((diagnostic) => diagnostic.code === 'visual.screenshotInvalid');
  const status = invalid ? 'invalid' : hasValidScreenshots && hasDiff ? 'available' : hasValidScreenshots || hasDiff ? 'partial' : 'degraded';
  const evidence = {
    schemaVersion: VISUAL_EVIDENCE_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status,
    degraded: status !== 'available',
    inputs,
    hashes: {
      expectedScreenshot: expected.hash,
      actualScreenshot: actual.hash,
      diffImageFile: diffImage.hash
    },
    metrics: {
      changedPixels: diffReport?.changedPixels ?? null,
      changedRatio: diffReport?.changedRatio ?? null,
      threshold: diffReport?.threshold ?? null
    },
    clusters: clustersFromDiff(diffReport),
    fallback: {
      used: status === 'degraded',
      reason: status === 'degraded' ? 'visual.evidenceMissing' : null
    },
    diagnostics
  };

  if (options.outDir) {
    const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
    evidence.evidenceFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.visual-evidence.json'), evidence);
  }
  return evidence;
}

export async function loadVisualEvidence(filePath) {
  if (!filePath) return null;
  const evidence = await readJsonArtifact(filePath, 'visualEvidenceFile', { mustExist: true });
  if (evidence.schemaVersion !== VISUAL_EVIDENCE_SCHEMA_VERSION) {
    throw new Error('visualEvidenceFile schemaVersion must be pixelrosetta.visual-evidence.v1');
  }
  return evidence;
}
```

- [ ] **Step 5: Run focused tests**

Run:

```bash
pnpm exec node --test tests/artifacts.test.js tests/handoff.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/handoff/schema.js src/codegen/handoff/visual-evidence.js tests/handoff.test.js
git commit -m "feat: add visual evidence protocol"
```

---

### Task 3: Agent Handoff Builder

**Files:**
- Create: `src/codegen/handoff/evidence.js`
- Create: `src/codegen/handoff/create.js`
- Modify: `tests/handoff.test.js`

**Interfaces:**
- Consumes:
  - `buildVisualEvidence(options)`
  - `loadVisualEvidence(filePath)`
  - `hashFile(filePath)`
  - v6 integration-pack files in the same directory as `planFile`
  - optional v7 quality files
- Produces:
  - `createAgentHandoff(options): Promise<CreateAgentHandoffResult>`
  - `pixelrosetta.agent-handoff.json`

- [ ] **Step 1: Add failing handoff builder tests**

Append to `tests/handoff.test.js`:

```js
import { createAgentHandoff } from '../src/codegen/handoff/create.js';

async function writeHandoffFixture() {
  const base = await tempDir('pixelrosetta-handoff-fixture-');
  const packDir = join(base, 'pack');
  const qualityDir = join(base, 'quality');
  const projectRoot = join(base, 'project');
  await mkdir(packDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');

  const planFile = join(packDir, 'pixelrosetta.integration-plan.json');
  const qualityReportFile = join(qualityDir, 'pixelrosetta.quality-report.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    createdAt: new Date(0).toISOString(),
    source: { designFile: 'fixture.sketch', pageSpecHash: 'sha256:page' },
    project: { root: projectRoot, packageJsonHash: 'sha256:package', detectedVueVersion: '^3.5.0' },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }, null, 2), 'utf8');
  await writeFile(join(packDir, 'component-map.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.component-map.v1', entries: [] }), 'utf8');
  await writeFile(join(packDir, 'adapter-lock.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.adapter-lock.v1', runtime: 'vue3', adapters: [] }), 'utf8');
  await writeFile(join(packDir, 'integration-validation-report.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.integration-validation.v1', status: 'pass', diagnostics: [] }), 'utf8');
  await writeFile(join(packDir, 'usage-notes.md'), '# usage\n', 'utf8');
  await writeFile(qualityReportFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-report.v1',
    status: 'warn',
    score: 0.82,
    threshold: 0.85,
    diagnostics: []
  }), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: []
  }), 'utf8');
  return { base, packDir, projectRoot, planFile, qualityReportFile, qualityRepairPlanFile };
}

test('createAgentHandoff writes a conservative needs-review handoff', async () => {
  const fixture = await writeHandoffFixture();
  const result = await createAgentHandoff({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    qualityReportFile: fixture.qualityReportFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    outDir: join(fixture.base, 'handoff')
  });

  assert.equal(result.status, 'needs-review');
  assert.match(result.handoffFile, /pixelrosetta\.agent-handoff\.json$/);

  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.equal(handoff.schemaVersion, HANDOFF_SCHEMA_VERSION);
  assert.equal(handoff.status, 'needs-review');
  assert.equal(handoff.qualityGate.status, 'warn');
  assert.equal(handoff.visualEvidence.status, 'degraded');
  assert.ok(handoff.artifacts.some((artifact) => artifact.role === 'integration-plan' && artifact.status === 'ready'));
  assert.ok(handoff.readiness.nextActions.some((action) => action.id === 'action.review-quality-repair-plan'));
});

test('createAgentHandoff blocks when required pack artifacts are missing', async () => {
  const fixture = await writeHandoffFixture();
  await writeFile(join(fixture.packDir, 'adapter-lock.generated.json'), '', 'utf8');

  const result = await createAgentHandoff({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    qualityReportFile: fixture.qualityReportFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    outDir: join(fixture.base, 'handoff-blocked')
  });

  assert.equal(result.status, 'blocked');
  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.ok(handoff.diagnostics.some((diagnostic) => diagnostic.severity === 'block'));
});
```

- [ ] **Step 2: Run handoff builder tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/handoff.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/handoff/create.js`.

- [ ] **Step 3: Implement handoff evidence loading**

Create `src/codegen/handoff/evidence.js`:

```js
import { dirname, join, resolve } from 'node:path';

import {
  assertSafePath,
  extractSchemaVersion,
  hashFile,
  isContainedPath,
  readJsonArtifact
} from '../artifacts.js';
import { handoffDiagnostic } from './schema.js';

const REQUIRED_PACK_ARTIFACTS = [
  ['integration-plan', 'pixelrosetta.integration-plan.json', 'pixelrosetta.integration-plan.v1', true],
  ['component-map', 'component-map.generated.json', 'pixelrosetta.component-map.v1', true],
  ['adapter-lock', 'adapter-lock.generated.json', 'pixelrosetta.adapter-lock.v1', true],
  ['integration-validation-report', 'integration-validation-report.json', 'pixelrosetta.integration-validation.v1', true],
  ['usage-notes', 'usage-notes.md', null, false]
];

export async function describeArtifact({ role, path, required = false, expectedSchemaVersion = null }) {
  const diagnostics = [];
  let exists = false;
  let schemaVersion = null;
  let hash = null;
  let status = 'missing';
  try {
    const safePath = await assertSafePath(path, role, { mustExist: required, leafType: 'file' });
    exists = true;
    hash = await hashFile(safePath);
    if (expectedSchemaVersion) {
      const value = await readJsonArtifact(safePath, role, { mustExist: true });
      schemaVersion = extractSchemaVersion(value);
    }
    if (expectedSchemaVersion && schemaVersion !== expectedSchemaVersion) {
      status = 'unsupported-schema';
      diagnostics.push(handoffDiagnostic('handoff.artifact.schemaUnsupported', required ? 'block' : 'warn', `${role} schemaVersion is not supported`, {
        role,
        path,
        expectedSchemaVersion,
        schemaVersion
      }));
    } else {
      status = 'ready';
    }
  } catch (error) {
    exists = false;
    status = required ? 'missing' : 'optional-missing';
    diagnostics.push(handoffDiagnostic(
      required ? 'handoff.artifact.requiredMissing' : 'handoff.artifact.optionalMissing',
      required ? 'block' : 'warn',
      error.message,
      { role, path }
    ));
  }
  return {
    artifact: { role, path: resolve(path), schemaVersion, hash, required, exists, status },
    diagnostics
  };
}

export async function loadHandoffEvidence(options = {}) {
  if (!options.planFile || !options.projectRoot) {
    throw new Error('createAgentHandoff requires planFile and projectRoot');
  }
  const planFile = await assertSafePath(options.planFile, 'planFile', { mustExist: true, leafType: 'file' });
  const projectRoot = await assertSafePath(options.projectRoot, 'projectRoot', { mustExist: true, leafType: 'directory' });
  const packDir = dirname(planFile);
  const diagnostics = [];
  const artifacts = [];

  for (const [role, fileName, schemaVersion, required] of REQUIRED_PACK_ARTIFACTS) {
    const result = await describeArtifact({
      role,
      path: role === 'integration-plan' ? planFile : join(packDir, fileName),
      expectedSchemaVersion: schemaVersion,
      required
    });
    artifacts.push(result.artifact);
    diagnostics.push(...result.diagnostics);
  }

  const optionalArtifacts = [
    ['page-spec', options.pageSpecFile, 'pixelrosetta.page-spec.v1'],
    ['quality-report', options.qualityReportFile, 'pixelrosetta.quality-report.v1'],
    ['quality-repair-plan', options.qualityRepairPlanFile, 'pixelrosetta.quality-repair-plan.v1'],
    ['visual-evidence', options.visualEvidenceFile, 'pixelrosetta.visual-evidence.v1']
  ];
  for (const [role, filePath, schemaVersion] of optionalArtifacts) {
    if (!filePath) continue;
    const result = await describeArtifact({ role, path: filePath, expectedSchemaVersion: schemaVersion, required: false });
    artifacts.push(result.artifact);
    diagnostics.push(...result.diagnostics);
  }

  if (!isContainedPath(projectRoot, projectRoot)) {
    diagnostics.push(handoffDiagnostic('handoff.projectRoot.invalid', 'block', 'projectRoot failed containment self-check'));
  }

  return {
    planFile,
    packDir,
    projectRoot,
    plan: await readJsonArtifact(planFile, 'planFile', { mustExist: true }),
    qualityReport: options.qualityReportFile ? await readJsonArtifact(options.qualityReportFile, 'qualityReportFile', { mustExist: false }) : null,
    qualityRepairPlan: options.qualityRepairPlanFile ? await readJsonArtifact(options.qualityRepairPlanFile, 'qualityRepairPlanFile', { mustExist: false }) : null,
    artifacts,
    diagnostics
  };
}
```

- [ ] **Step 4: Implement handoff creation**

Create `src/codegen/handoff/create.js`:

```js
import { join } from 'node:path';

import { prepareArtifactOutDir, writeJsonArtifact } from '../artifacts.js';
import { loadHandoffEvidence } from './evidence.js';
import { buildVisualEvidence, loadVisualEvidence } from './visual-evidence.js';
import {
  HANDOFF_SCHEMA_VERSION,
  handoffDiagnostic,
  readinessStatus
} from './schema.js';

function nextActions({ qualityReport, qualityRepairPlan }) {
  const actions = [];
  if (qualityRepairPlan) {
    actions.push({
      id: 'action.review-quality-repair-plan',
      kind: 'review-artifact',
      artifactRole: 'quality-repair-plan',
      requiresHumanReview: true
    });
  }
  if (qualityReport?.status === 'warn') {
    actions.push({
      id: 'action.review-quality-warnings',
      kind: 'review-artifact',
      artifactRole: 'quality-report',
      requiresHumanReview: true
    });
  }
  return actions;
}

function qualityGateSummary(evidence) {
  if (!evidence.qualityReport) {
    return { status: 'not-run', score: null, threshold: null, reportFile: null, repairPlanFile: null };
  }
  return {
    status: evidence.qualityReport.status,
    score: evidence.qualityReport.score,
    threshold: evidence.qualityReport.threshold,
    reportFile: evidence.artifacts.find((artifact) => artifact.role === 'quality-report')?.path ?? null,
    repairPlanFile: evidence.artifacts.find((artifact) => artifact.role === 'quality-repair-plan')?.path ?? null
  };
}

export async function createAgentHandoff(options = {}) {
  const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
  const evidence = await loadHandoffEvidence(options);
  const visualEvidence = options.visualEvidenceFile
    ? await loadVisualEvidence(options.visualEvidenceFile)
    : await buildVisualEvidence({
        expectedScreenshot: options.expectedScreenshot ?? null,
        actualScreenshot: options.actualScreenshot ?? null,
        diffReportFile: options.diffReportFile ?? null,
        diffImageFile: options.diffImageFile ?? null,
        outDir
      });
  const diagnostics = [...evidence.diagnostics];
  if (visualEvidence.status === 'invalid') {
    diagnostics.push(handoffDiagnostic('handoff.visualEvidence.invalid', 'warn', 'Visual evidence is invalid and needs review'));
  }
  if (String(JSON.stringify(evidence.plan)).match(/pnpm install|npm install|yarn add|rm -rf|vite|exec\\(|spawn\\(/i)) {
    diagnostics.push(handoffDiagnostic('handoff.inputUnsafeActionDetected', 'block', 'Input artifacts mention unsafe project execution or installation'));
  }
  const qualityGate = qualityGateSummary(evidence);
  const status = readinessStatus({
    artifacts: evidence.artifacts,
    qualityGate,
    visualEvidence,
    diagnostics
  });
  const warnings = diagnostics.filter((diagnostic) => diagnostic.severity === 'warn').map((diagnostic) => diagnostic.message);
  if (visualEvidence.degraded) warnings.push('visual evidence is degraded because no complete screenshot diff evidence was available');
  const handoff = {
    schemaVersion: HANDOFF_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status,
    source: {
      designFile: evidence.plan?.source?.designFile ?? null,
      pageSpecFile: options.pageSpecFile ?? null,
      pageSpecHash: evidence.plan?.source?.pageSpecHash ?? null
    },
    target: { framework: 'vue', profile: 'component' },
    project: {
      root: evidence.projectRoot,
      fingerprint: evidence.plan?.project?.projectFingerprint ?? evidence.plan?.project?.packageJsonHash ?? null,
      detectedVueVersion: evidence.plan?.project?.detectedVueVersion ?? null
    },
    artifacts: evidence.artifacts,
    qualityGate,
    visualEvidence: {
      status: visualEvidence.status,
      evidenceFile: visualEvidence.evidenceFile ?? options.visualEvidenceFile ?? null,
      degraded: Boolean(visualEvidence.degraded),
      reason: visualEvidence.fallback?.reason ?? null
    },
    adapterValidation: {
      status: 'not-run',
      reports: []
    },
    readiness: {
      blocking: diagnostics.filter((diagnostic) => diagnostic.severity === 'block').map((diagnostic) => diagnostic.message),
      warnings,
      nextActions: nextActions(evidence)
    },
    diagnostics
  };
  const handoffFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.agent-handoff.json'), handoff);
  return { status, handoffFile, visualEvidenceFile: visualEvidence.evidenceFile ?? options.visualEvidenceFile ?? null, diagnostics };
}
```

- [ ] **Step 5: Run focused tests**

Run:

```bash
pnpm exec node --test tests/handoff.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/handoff/evidence.js src/codegen/handoff/create.js tests/handoff.test.js
git commit -m "feat: create agent handoff bundle"
```

---

### Task 4: Adapter Validation Kit

**Files:**
- Create: `src/codegen/adapters/fixtures.js`
- Create: `src/codegen/adapters/validate.js`
- Test: `tests/adapter-validation.test.js`

**Interfaces:**
- Consumes:
  - `normalizeAdapterToV2(adapter)`
  - `validateAdapterV2(adapter)`
  - declarative JSON adapter files
  - optional fixture JSON files under `fixturesDir`
- Produces:
  - `validateComponentAdapter(options): Promise<AdapterValidationResult>`
  - `pixelrosetta.adapter-validation-report.json`

- [ ] **Step 1: Write failing adapter validation tests**

Create `tests/adapter-validation.test.js`:

```js
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { normalizeAdapterToV2 } from '../src/codegen/binding/adapter-sdk-v2.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { validateComponentAdapter } from '../src/codegen/adapters/validate.js';

async function tempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

test('validateComponentAdapter passes built-in Ant Design Vue and Vant adapters', async () => {
  const antResult = await validateComponentAdapter({ adapter: normalizeAdapterToV2(antDesignVueAdapter) });
  const vantResult = await validateComponentAdapter({ adapter: normalizeAdapterToV2(vantAdapter) });

  assert.equal(antResult.report.schemaVersion, 'pixelrosetta.adapter-validation-report.v1');
  assert.equal(antResult.status, 'pass');
  assert.equal(vantResult.status, 'pass');
  assert.equal(antResult.report.dimensions.schema.score, 1);
  assert.equal(vantResult.report.dimensions.theme.score > 0.7, true);
});

test('validateComponentAdapter warns for missing semantic coverage and slot metadata', async () => {
  const adapter = normalizeAdapterToV2(antDesignVueAdapter);
  adapter.components = adapter.components.filter((component) => component.name === 'AButton');

  const result = await validateComponentAdapter({ adapter });

  assert.equal(result.status, 'warn');
  assert.ok(result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.semanticCoverageMissing'));
  assert.ok(result.report.dimensions.semantics.score < 1);
});

test('validateComponentAdapter rejects singular componentLibrary and unsafe override policies', async () => {
  const adapter = normalizeAdapterToV2(vantAdapter);
  adapter.componentLibrary = 'vant';
  adapter.components[0].stylePolicy.allowDeepSelector = true;

  const result = await validateComponentAdapter({ adapter });

  assert.equal(result.status, 'fail');
  assert.ok(result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.componentLibrarySingularRejected'));
  assert.ok(result.report.diagnostics.some((diagnostic) => diagnostic.code === 'adapterValidation.deepSelectorAllowed'));
});

test('validateComponentAdapter reads JSON adapter files and fixture expectations', async () => {
  const base = await tempDir('pixelrosetta-adapter-validation-');
  const fixturesDir = join(base, 'fixtures');
  const outDir = join(base, 'out');
  const adapterFile = join(base, 'adapter.json');
  await mkdir(fixturesDir, { recursive: true });
  await writeFile(adapterFile, JSON.stringify(normalizeAdapterToV2(antDesignVueAdapter), null, 2), 'utf8');
  await writeFile(join(fixturesDir, 'button.json'), JSON.stringify({
    name: 'button',
    intent: { role: 'button', intent: 'primary-action' },
    expected: { component: 'AButton', slot: 'default', themeToken: 'colorPrimary', fallback: false }
  }, null, 2), 'utf8');

  const result = await validateComponentAdapter({ adapterFile, fixturesDir, outDir });

  assert.match(result.reportFile, /pixelrosetta\.adapter-validation-report\.json$/);
  assert.equal(result.status, 'pass');
  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  assert.equal(report.dimensions.fixtures.score, 1);
});
```

- [ ] **Step 2: Run adapter validation tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/adapter-validation.test.js
```

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/codegen/adapters/validate.js`.

- [ ] **Step 3: Implement fixture loading**

Create `src/codegen/adapters/fixtures.js`:

```js
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { assertSafePath, readJsonArtifact } from '../artifacts.js';

export async function loadAdapterFixtures(fixturesDir = null) {
  if (!fixturesDir) return [];
  const safeDir = await assertSafePath(fixturesDir, 'fixturesDir', { mustExist: true, leafType: 'directory' });
  const entries = await readdir(safeDir, { withFileTypes: true });
  const fixtures = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const filePath = join(safeDir, entry.name);
    const value = await readJsonArtifact(filePath, 'adapterFixture', { mustExist: true });
    fixtures.push({ filePath, ...value });
  }
  return fixtures;
}
```

- [ ] **Step 4: Implement adapter validation**

Create `src/codegen/adapters/validate.js`:

```js
import { join } from 'node:path';

import { normalizeAdapterToV2, validateAdapterV2 } from '../binding/adapter-sdk-v2.js';
import {
  prepareArtifactOutDir,
  readJsonArtifact,
  writeJsonArtifact
} from '../artifacts.js';
import { ADAPTER_VALIDATION_REPORT_SCHEMA_VERSION } from '../handoff/schema.js';
import { loadAdapterFixtures } from './fixtures.js';

const REQUIRED_SEMANTICS = ['button', 'input', 'card', 'image', 'tag'];

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function scoreFromMissing(total, missing) {
  return total === 0 ? 1 : Math.max(0, (total - missing) / total);
}

function schemaDimension(adapter) {
  const result = validateAdapterV2(adapter);
  return {
    score: result.valid ? 1 : 0,
    diagnostics: result.diagnostics.map((item) => diagnostic(item.code, 'error', item.message, { path: item.path }))
  };
}

function semanticsDimension(adapter) {
  const roles = new Set(adapter.components.flatMap((component) => component.roles ?? []));
  const missing = REQUIRED_SEMANTICS.filter((role) => !roles.has(role));
  return {
    score: scoreFromMissing(REQUIRED_SEMANTICS.length, missing.length),
    diagnostics: missing.map((role) => diagnostic('adapterValidation.semanticCoverageMissing', 'warn', `Adapter does not declare a component for semantic role: ${role}`, { role }))
  };
}

function slotsDimension(adapter) {
  const slotComponents = adapter.components.filter((component) => component.slots && Object.keys(component.slots).length > 0);
  const invalid = slotComponents.filter((component) => Object.values(component.slots).some((slot) => !Array.isArray(slot.accepts) || slot.accepts.length === 0));
  return {
    score: invalid.length === 0 ? 1 : scoreFromMissing(slotComponents.length, invalid.length),
    diagnostics: invalid.map((component) => diagnostic('adapterValidation.slotAcceptsMissing', 'warn', `Component ${component.name} has a slot without accepted content kinds`, { component: component.name }))
  };
}

function themeDimension(adapter) {
  const componentsWithTheme = adapter.components.filter((component) => Object.keys(component.themeCapabilities ?? {}).length > 0);
  const score = componentsWithTheme.length > 0 ? Math.min(1, componentsWithTheme.length / Math.max(1, adapter.components.length * 0.5)) : 0;
  return {
    score,
    diagnostics: score === 0 ? [diagnostic('adapterValidation.themeCapabilitiesMissing', 'warn', 'Adapter does not declare theme token or CSS variable capabilities')] : []
  };
}

function overridePolicyDimension(adapter) {
  const diagnostics = [];
  for (const component of adapter.components) {
    if (component.stylePolicy?.allowDeepSelector) {
      diagnostics.push(diagnostic('adapterValidation.deepSelectorAllowed', 'error', `Component ${component.name} allows deep selectors`, { component: component.name }));
    }
  }
  if (Object.prototype.hasOwnProperty.call(adapter, 'componentLibrary')) {
    diagnostics.push(diagnostic('adapterValidation.componentLibrarySingularRejected', 'error', 'Use componentLibraries-style multi-library metadata; singular componentLibrary is not allowed'));
  }
  return {
    score: diagnostics.length === 0 ? 1 : 0,
    diagnostics
  };
}

function fixturesDimension(adapter, fixtures) {
  if (fixtures.length === 0) return { score: 1, diagnostics: [] };
  const diagnostics = [];
  for (const fixture of fixtures) {
    const expectedComponent = fixture.expected?.component;
    const component = adapter.components.find((candidate) => candidate.name === expectedComponent);
    if (!component) {
      diagnostics.push(diagnostic('adapterValidation.fixtureComponentMissing', 'warn', `Fixture ${fixture.name} expected missing component ${expectedComponent}`, { fixture: fixture.name }));
      continue;
    }
    const slotName = fixture.expected?.slot;
    if (slotName && slotName !== 'default' && !component.slots?.[slotName]) {
      diagnostics.push(diagnostic('adapterValidation.fixtureSlotMissing', 'warn', `Fixture ${fixture.name} expected missing slot ${slotName}`, { fixture: fixture.name, component: expectedComponent }));
    }
    const themeToken = fixture.expected?.themeToken;
    if (themeToken && !component.themeCapabilities?.[themeToken]) {
      diagnostics.push(diagnostic('adapterValidation.fixtureThemeTokenMissing', 'warn', `Fixture ${fixture.name} expected missing theme token ${themeToken}`, { fixture: fixture.name, component: expectedComponent }));
    }
  }
  return {
    score: scoreFromMissing(fixtures.length, diagnostics.length),
    diagnostics
  };
}

function statusFromDimensions(dimensions) {
  const diagnostics = Object.values(dimensions).flatMap((dimension) => dimension.diagnostics ?? []);
  if (diagnostics.some((item) => item.severity === 'error')) return 'fail';
  if (diagnostics.some((item) => item.severity === 'warn')) return 'warn';
  return 'pass';
}

export async function validateComponentAdapter(options = {}) {
  const rawAdapter = options.adapter ?? await readJsonArtifact(options.adapterFile, 'adapterFile', { mustExist: true });
  const adapter = rawAdapter.schemaVersion === 'pixelrosetta.adapter.v2' ? rawAdapter : normalizeAdapterToV2(rawAdapter);
  const fixtures = await loadAdapterFixtures(options.fixturesDir ?? null);
  const dimensions = {
    schema: schemaDimension(adapter),
    semantics: semanticsDimension(adapter),
    slots: slotsDimension(adapter),
    theme: themeDimension(adapter),
    overridePolicy: overridePolicyDimension(adapter),
    fixtures: fixturesDimension(adapter, fixtures)
  };
  const diagnostics = Object.values(dimensions).flatMap((dimension) => dimension.diagnostics ?? []);
  const score = Object.values(dimensions).reduce((sum, dimension) => sum + dimension.score, 0) / Object.keys(dimensions).length;
  const status = statusFromDimensions(dimensions);
  const report = {
    schemaVersion: ADAPTER_VALIDATION_REPORT_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    adapter: { id: adapter.id, version: String(adapter.adapterSdkVersion) },
    status,
    score,
    dimensions,
    diagnostics
  };
  let reportFile = null;
  if (options.outDir) {
    const outDir = await prepareArtifactOutDir(options.outDir, 'outDir');
    reportFile = await writeJsonArtifact(join(outDir, 'pixelrosetta.adapter-validation-report.json'), report);
  }
  return { status, score, report, reportFile };
}
```

- [ ] **Step 5: Run adapter validation tests**

Run:

```bash
pnpm exec node --test tests/adapter-validation.test.js tests/integration-pack.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/codegen/adapters/fixtures.js src/codegen/adapters/validate.js tests/adapter-validation.test.js
git commit -m "feat: validate component adapters"
```

---

### Task 5: Quality Gate Consumes Visual Evidence

**Files:**
- Modify: `src/codegen/quality/evidence.js`
- Modify: `src/codegen/quality/visual.js`
- Modify: `src/codegen/quality/evaluate.js`
- Modify: `tests/quality.test.js`
- Modify: `tests/handoff.test.js`

**Interfaces:**
- Consumes: `visualEvidenceFile?: string | null` in `evaluateIntegrationQuality(options)`.
- Produces: quality `dimensions.visual` using `pixelrosetta.visual-evidence.v1` when supplied.

- [ ] **Step 1: Add failing quality tests for visual evidence**

Append to `tests/quality.test.js`:

```js
import { buildVisualEvidence } from '../src/codegen/handoff/visual-evidence.js';

test('evaluateIntegrationQuality consumes Visual Evidence Protocol files', async () => {
  const fixture = await writeQualityFixture();
  const visualDir = join(fixture.base, 'visual');
  await mkdir(visualDir, { recursive: true });
  const visualEvidence = await buildVisualEvidence({ outDir: visualDir });

  const result = await evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    visualEvidenceFile: visualEvidence.evidenceFile,
    outDir: join(fixture.base, 'quality-with-visual-evidence')
  });

  assert.equal(result.dimensions.visual.degraded, true);
  assert.ok(result.dimensions.visual.evidence.includes('visualEvidence.status.degraded'));
  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  assert.equal(report.inputs.visualEvidenceFile, visualEvidence.evidenceFile);
});
```

- [ ] **Step 2: Run quality test and verify it fails**

Run:

```bash
pnpm exec node --test tests/quality.test.js
```

Expected: FAIL because `evaluateIntegrationQuality` does not yet accept `visualEvidenceFile`.

- [ ] **Step 3: Load visual evidence in quality evidence**

Modify `src/codegen/quality/evidence.js`:

```js
import { loadVisualEvidence } from '../handoff/visual-evidence.js';
```

Add `visualEvidenceFile = null` to `loadQualityEvidence` parameters. After `resolvedPageSpecFile`, resolve and load:

```js
  const resolvedVisualEvidenceFile = visualEvidenceFile
    ? await assertPathDoesNotUseSymlink(visualEvidenceFile, 'visualEvidenceFile', {
        mustExist: true,
        leafType: 'file'
      })
    : null;
  const visualEvidence = resolvedVisualEvidenceFile
    ? await loadVisualEvidence(resolvedVisualEvidenceFile)
    : null;
```

Return these fields:

```js
    visualEvidenceFile: resolvedVisualEvidenceFile,
    visualEvidence,
```

- [ ] **Step 4: Score visual evidence in `evaluateVisualQuality`**

At the top of `evaluateVisualQuality(evidence)`, before screenshot fallback:

```js
  if (evidence.visualEvidence) {
    const visualEvidence = evidence.visualEvidence;
    const baseEvidence = [`visualEvidence.status.${visualEvidence.status}`];
    if (visualEvidence.status === 'available') {
      const changedRatio = Number(visualEvidence.metrics?.changedRatio ?? 0);
      const threshold = Number(visualEvidence.metrics?.threshold ?? 0.01);
      return {
        score: Math.max(0, Math.min(1, 1 - Math.max(0, changedRatio - threshold))),
        degraded: false,
        evidence: [...baseEvidence, 'visualEvidence.metrics.changedRatio'],
        diagnostics: visualEvidence.diagnostics ?? []
      };
    }
    return {
      score: evidence.pageSpec ? 0.72 : 0.6,
      degraded: true,
      evidence: baseEvidence,
      diagnostics: visualEvidence.diagnostics ?? []
    };
  }
```

- [ ] **Step 5: Thread `visualEvidenceFile` through evaluation**

Modify `src/codegen/quality/evaluate.js` in the `loadQualityEvidence` call:

```js
    visualEvidenceFile: options.visualEvidenceFile ?? null,
```

Add it to report inputs:

```js
      visualEvidenceFile: options.visualEvidenceFile ?? null
```

- [ ] **Step 6: Run focused tests**

Run:

```bash
pnpm exec node --test tests/quality.test.js tests/handoff.test.js
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/codegen/quality/evidence.js src/codegen/quality/visual.js src/codegen/quality/evaluate.js tests/quality.test.js tests/handoff.test.js
git commit -m "feat: use visual evidence in quality gate"
```

---

### Task 6: CLI, MCP, Public API, And Types

**Files:**
- Modify: `src/cli.js`
- Modify: `src/mcp/tools.js`
- Modify: `src/core/pipeline.js`
- Modify: `src/types.d.ts`
- Modify: `tests/cli.test.js`
- Modify: `tests/mcp.test.js`

**Interfaces:**
- Consumes:
  - `createAgentHandoff(options)`
  - `validateComponentAdapter(options)`
  - `evaluateIntegrationQuality({ visualEvidenceFile })`
- Produces:
  - CLI `handoff`
  - CLI `validate-adapter`
  - MCP `create_agent_handoff`
  - MCP `validate_component_adapter`
  - public exports and TypeScript declarations

- [ ] **Step 1: Add failing CLI tests**

Modify the `tests/cli.test.js` filesystem import to include `mkdir`:

```js
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
```

Append to `tests/cli.test.js`:

```js
test('handoff CLI writes v8 agent handoff artifact', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-handoff-'));
  const projectRoot = join(base, 'project');
  const packDir = join(base, 'pack');
  const qualityDir = join(base, 'quality');
  const handoffDir = join(base, 'handoff');
  await Promise.all([
    mkdir(projectRoot, { recursive: true }),
    mkdir(packDir, { recursive: true }),
    mkdir(qualityDir, { recursive: true })
  ]);
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  await writeFile(join(packDir, 'pixelrosetta.integration-plan.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    createdAt: new Date(0).toISOString(),
    source: { designFile: 'fixture.sketch' },
    project: { root: projectRoot, detectedVueVersion: '^3.5.0' },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }), 'utf8');
  await writeFile(join(packDir, 'component-map.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.component-map.v1', entries: [] }), 'utf8');
  await writeFile(join(packDir, 'adapter-lock.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.adapter-lock.v1', runtime: 'vue3', adapters: [] }), 'utf8');
  await writeFile(join(packDir, 'integration-validation-report.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.integration-validation.v1', status: 'pass', diagnostics: [] }), 'utf8');
  await writeFile(join(packDir, 'usage-notes.md'), '# usage\n', 'utf8');
  await writeFile(join(qualityDir, 'pixelrosetta.quality-report.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.quality-report.v1', status: 'pass', score: 0.9, threshold: 0.85, diagnostics: [] }), 'utf8');
  await writeFile(join(qualityDir, 'pixelrosetta.quality-repair-plan.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.quality-repair-plan.v1', suggestions: [] }), 'utf8');

  const result = runCli([
    'handoff',
    join(packDir, 'pixelrosetta.integration-plan.json'),
    '--project-root',
    projectRoot,
    '--quality-report',
    join(qualityDir, 'pixelrosetta.quality-report.json'),
    '--quality-repair-plan',
    join(qualityDir, 'pixelrosetta.quality-repair-plan.json'),
    '--out',
    handoffDir
  ]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.match(output.handoffFile, /pixelrosetta\.agent-handoff\.json$/);
});

test('validate-adapter CLI writes adapter validation report', async () => {
  const base = await mkdtemp(join(tmpdir(), 'pixelrosetta-cli-adapter-'));
  const adapterFile = join(base, 'adapter.json');
  const outDir = join(base, 'out');
  await writeFile(adapterFile, JSON.stringify({
    protocolVersion: 'pixelrosetta.component-binding.v1',
    id: 'test-lib',
    runtime: 'vue3',
    components: [{ name: 'TestButton', roles: ['button'], props: {} }]
  }), 'utf8');

  const result = runCli(['validate-adapter', adapterFile, '--out', outDir]);

  assert.equal(result.status, 0);
  const output = jsonStdout(result);
  assert.match(output.reportFile, /pixelrosetta\.adapter-validation-report\.json$/);
});
```

- [ ] **Step 2: Add failing MCP tests**

Modify the MCP tool name assertion in `tests/mcp.test.js` to include:

```js
'create_agent_handoff',
'validate_component_adapter',
```

Append:

```js
test('create_agent_handoff MCP tool writes handoff artifact', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-handoff-');
  const projectRoot = join(base, 'project');
  const packDir = join(base, 'pack');
  const qualityDir = join(base, 'quality');
  await mkdir(projectRoot, { recursive: true });
  await mkdir(packDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');
  await writeFile(join(packDir, 'pixelrosetta.integration-plan.json'), JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    createdAt: new Date(0).toISOString(),
    source: { designFile: 'fixture.sketch' },
    project: { root: projectRoot },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }), 'utf8');
  await writeFile(join(packDir, 'component-map.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.component-map.v1', entries: [] }), 'utf8');
  await writeFile(join(packDir, 'adapter-lock.generated.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.adapter-lock.v1', runtime: 'vue3', adapters: [] }), 'utf8');
  await writeFile(join(packDir, 'integration-validation-report.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.integration-validation.v1', status: 'pass', diagnostics: [] }), 'utf8');
  await writeFile(join(packDir, 'usage-notes.md'), '# usage\n', 'utf8');
  await writeFile(join(qualityDir, 'pixelrosetta.quality-report.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.quality-report.v1', status: 'pass', score: 0.9, threshold: 0.85, diagnostics: [] }), 'utf8');
  await writeFile(join(qualityDir, 'pixelrosetta.quality-repair-plan.json'), JSON.stringify({ schemaVersion: 'pixelrosetta.quality-repair-plan.v1', suggestions: [] }), 'utf8');

  const result = await callPixelRosettaTool('create_agent_handoff', {
    planFile: join(packDir, 'pixelrosetta.integration-plan.json'),
    projectRoot,
    qualityReportFile: join(qualityDir, 'pixelrosetta.quality-report.json'),
    qualityRepairPlanFile: join(qualityDir, 'pixelrosetta.quality-repair-plan.json'),
    outDir: join(base, 'handoff')
  });

  assert.match(result.structuredContent.handoffFile, /pixelrosetta\.agent-handoff\.json$/);
});

test('validate_component_adapter MCP tool writes validation report', async () => {
  const base = await applyTempDir('pixelrosetta-mcp-adapter-');
  const adapterFile = join(base, 'adapter.json');
  await writeFile(adapterFile, JSON.stringify({
    protocolVersion: 'pixelrosetta.component-binding.v1',
    id: 'test-lib',
    runtime: 'vue3',
    components: [{ name: 'TestButton', roles: ['button'], props: {} }]
  }), 'utf8');

  const result = await callPixelRosettaTool('validate_component_adapter', {
    adapterFile,
    outDir: join(base, 'adapter-validation')
  });

  assert.match(result.structuredContent.reportFile, /pixelrosetta\.adapter-validation-report\.json$/);
});
```

- [ ] **Step 3: Run CLI/MCP tests and verify they fail**

Run:

```bash
pnpm exec node --test tests/cli.test.js tests/mcp.test.js
```

Expected: FAIL because the CLI commands and MCP tools are not registered.

- [ ] **Step 4: Wire CLI**

Modify `src/cli.js` imports:

```js
import { validateComponentAdapter } from './codegen/adapters/validate.js';
import { createAgentHandoff } from './codegen/handoff/create.js';
```

Add usage strings:

```js
'pixelrosetta handoff <integration-plan-json> --project-root <dir> --quality-report <file> --quality-repair-plan <file> --visual-evidence <file> --out <dir>',
'pixelrosetta validate-adapter <adapter-json> --fixtures <dir> --out <dir>',
```

Add `--visual-evidence` in `qualityCheckCommand` and pass `visualEvidenceFile`.

Add commands:

```js
async function handoffCommand(args) {
  const planFile = args[0];
  const projectRoot = readFlag(args, '--project-root');
  const outDir = readFlag(args, '--out');
  if (!planFile || !projectRoot || !outDir) {
    throw new Error('handoff requires <integration-plan-json> --project-root <dir> --out <dir>');
  }
  printJson(await createAgentHandoff({
    planFile,
    projectRoot,
    outDir,
    qualityReportFile: readFlag(args, '--quality-report'),
    qualityRepairPlanFile: readFlag(args, '--quality-repair-plan'),
    visualEvidenceFile: readFlag(args, '--visual-evidence'),
    pageSpecFile: readFlag(args, '--page-spec'),
    expectedScreenshot: readFlag(args, '--expected-screenshot'),
    actualScreenshot: readFlag(args, '--actual-screenshot'),
    diffReportFile: readFlag(args, '--diff-report'),
    diffImageFile: readFlag(args, '--diff-image')
  }));
}

async function validateAdapterCommand(args) {
  const adapterFile = args[0];
  if (!adapterFile) {
    throw new Error('validate-adapter requires <adapter-json>');
  }
  printJson(await validateComponentAdapter({
    adapterFile,
    fixturesDir: readFlag(args, '--fixtures'),
    outDir: readFlag(args, '--out')
  }));
}
```

Register in `runCli` before `validate`:

```js
  if (command === 'handoff') {
    await handoffCommand(args);
    return;
  }

  if (command === 'validate-adapter') {
    await validateAdapterCommand(args);
    return;
  }
```

- [ ] **Step 5: Wire MCP**

Modify `src/mcp/tools.js` imports:

```js
import { validateComponentAdapter } from '../codegen/adapters/validate.js';
import { createAgentHandoff } from '../codegen/handoff/create.js';
```

Add tool definitions for `create_agent_handoff` and `validate_component_adapter` after `evaluate_integration_quality`. Add `visualEvidenceFile` property to `evaluate_integration_quality`.

Add call handlers:

```js
  if (name === 'create_agent_handoff') {
    return toolResult(await createAgentHandoff({
      planFile: args.planFile,
      projectRoot: args.projectRoot,
      outDir: args.outDir,
      qualityReportFile: args.qualityReportFile ?? null,
      qualityRepairPlanFile: args.qualityRepairPlanFile ?? null,
      visualEvidenceFile: args.visualEvidenceFile ?? null,
      pageSpecFile: args.pageSpecFile ?? null,
      expectedScreenshot: args.expectedScreenshot ?? null,
      actualScreenshot: args.actualScreenshot ?? null,
      diffReportFile: args.diffReportFile ?? null,
      diffImageFile: args.diffImageFile ?? null
    }));
  }

  if (name === 'validate_component_adapter') {
    return toolResult(await validateComponentAdapter({
      adapterFile: args.adapterFile,
      fixturesDir: args.fixturesDir ?? null,
      outDir: args.outDir ?? null
    }));
  }
```

- [ ] **Step 6: Export public API and types**

Modify `src/core/pipeline.js`:

```js
export { validateComponentAdapter } from '../codegen/adapters/validate.js';
export { createAgentHandoff } from '../codegen/handoff/create.js';
```

Append to `src/types.d.ts`:

```ts
export type AgentHandoffStatus = 'ready' | 'needs-review' | 'blocked';
export type VisualEvidenceStatus = 'available' | 'partial' | 'degraded' | 'invalid';
export type AdapterValidationStatus = 'pass' | 'warn' | 'fail';

export interface CreateAgentHandoffOptions {
  planFile: string;
  projectRoot: string;
  outDir: string;
  qualityReportFile?: string | null;
  qualityRepairPlanFile?: string | null;
  visualEvidenceFile?: string | null;
  pageSpecFile?: string | null;
  expectedScreenshot?: string | null;
  actualScreenshot?: string | null;
  diffReportFile?: string | null;
  diffImageFile?: string | null;
}

export interface CreateAgentHandoffResult {
  status: AgentHandoffStatus;
  handoffFile: string;
  visualEvidenceFile?: string | null;
  diagnostics: Diagnostic[];
}

export interface ValidateComponentAdapterOptions {
  adapterFile?: string | null;
  adapter?: Record<string, unknown> | null;
  fixturesDir?: string | null;
  outDir?: string | null;
}

export interface ValidateComponentAdapterResult {
  status: AdapterValidationStatus;
  score: number;
  report: Record<string, unknown>;
  reportFile?: string | null;
}
```

Update `EvaluateIntegrationQualityOptions` to include:

```ts
  visualEvidenceFile?: string | null;
```

Add declarations:

```ts
export function createAgentHandoff(options: CreateAgentHandoffOptions): Promise<CreateAgentHandoffResult>;
export function validateComponentAdapter(options: ValidateComponentAdapterOptions): Promise<ValidateComponentAdapterResult>;
```

- [ ] **Step 7: Run focused public surface tests**

Run:

```bash
pnpm exec node --test tests/cli.test.js tests/mcp.test.js tests/quality.test.js
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/cli.js src/mcp/tools.js src/core/pipeline.js src/types.d.ts tests/cli.test.js tests/mcp.test.js tests/quality.test.js
git commit -m "feat: expose v8 agent readiness tools"
```

---

### Task 7: README And Agent Smoke Coverage

**Files:**
- Modify: `README.md`
- Modify: `scripts/smoke-agent.mjs`
- Test: `scripts/smoke-agent.mjs`

**Interfaces:**
- Consumes:
  - MCP `create_agent_handoff`
  - existing smoke v6 integration pack
  - existing smoke v7 quality artifacts
- Produces:
  - README v8 section
  - smoke JSON summary with `agentHandoff`

- [ ] **Step 1: Update README**

Add a `v8 Agent Readiness Pack` section after `v7 Quality Gate`:

````md
### v8 Agent Readiness Pack

v8 creates a single agent-facing handoff bundle from v6 integration-pack artifacts, v7 quality artifacts, optional visual evidence, and optional adapter validation reports:

```bash
node src/cli.js handoff /tmp/pixelrosetta-vue/pixelrosetta.integration-plan.json \
  --project-root /path/to/vue-project \
  --quality-report /tmp/pixelrosetta-quality/pixelrosetta.quality-report.json \
  --quality-repair-plan /tmp/pixelrosetta-quality/pixelrosetta.quality-repair-plan.json \
  --out /tmp/pixelrosetta-handoff
```

The command writes `pixelrosetta.agent-handoff.json` and, when visual inputs are missing, an honest degraded `pixelrosetta.visual-evidence.json`. The handoff is the first artifact downstream agents should read.

Adapter authors can validate declarative Vue component-library adapters:

```bash
node src/cli.js validate-adapter path/to/adapter.json --fixtures path/to/fixtures --out /tmp/pixelrosetta-adapter-validation
```

v8 remains read-only with respect to target projects. It does not install dependencies, run Vite, execute Vue or adapter code, or apply quality repair suggestions.
````

Update available MCP tools list with:

```md
- `create_agent_handoff`
- `validate_component_adapter`
```

Add runtime boundary bullets:

```md
## v8 Runtime Boundaries

- Agents should start from `pixelrosetta.agent-handoff.json` when it exists.
- Visual evidence may be `available`, `partial`, `degraded`, or `invalid`; degraded evidence is explicit and never represented as a fake screenshot.
- Adapter validation is declarative and read-only; adapter files are parsed as data, not executed as code.
- Handoff `nextActions` are recommendations and not commands.
```

- [ ] **Step 2: Extend smoke test**

Modify `scripts/smoke-agent.mjs`:

Add after `const qualityDir`:

```js
  const handoffDir = join(outDir, 'handoff');
```

Add `handoffDir` to the `Promise.all([...].map(...))` directory creation list.

After the quality report verification, call MCP:

```js
    const handoff = await client.request('tools/call', {
      name: 'create_agent_handoff',
      arguments: {
        planFile: join(integrationPackDir, 'pixelrosetta.integration-plan.json'),
        projectRoot: integrationProjectRoot,
        qualityReportFile: qualityReportPath,
        qualityRepairPlanFile: qualityRepairPlanPath,
        outDir: handoffDir
      }
    });
    const handoffPath = join(handoffDir, 'pixelrosetta.agent-handoff.json');
    const handoffArtifact = await readNonEmptyJson(handoffPath, 'Agent handoff smoke');
    if (handoffArtifact.schemaVersion !== 'pixelrosetta.agent-handoff.v1') {
      throw new Error('handoff smoke did not write a v8 agent handoff');
    }
```

Add to the stdout summary:

```js
      agentHandoff: {
        status: handoff.structuredContent.status,
        handoffFile: handoff.structuredContent.handoffFile,
        visualEvidenceFile: handoff.structuredContent.visualEvidenceFile
      }
```

- [ ] **Step 3: Run smoke test**

Run:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: PASS with `"agentHandoff"` in the JSON output.

- [ ] **Step 4: Commit**

```bash
git add README.md scripts/smoke-agent.mjs
git commit -m "docs: document v8 agent readiness flow"
```

---

### Task 8: Final Verification And Plan Status Update

**Files:**
- Modify: `docs/superpowers/plans/2026-07-04-pixelrosetta-v8-agent-readiness-pack.md`

**Interfaces:**
- Consumes: all v8 implementation tasks.
- Produces: local verification evidence and implementation status in this plan file.

- [ ] **Step 1: Run focused v8 tests**

Run:

```bash
pnpm exec node --test tests/artifacts.test.js tests/handoff.test.js tests/adapter-validation.test.js tests/quality.test.js tests/cli.test.js tests/mcp.test.js
```

Expected: PASS.

- [ ] **Step 2: Run full test suite**

Run:

```bash
pnpm test
```

Expected: PASS.

- [ ] **Step 3: Run agent smoke**

Run:

```bash
pnpm exec node scripts/smoke-agent.mjs
```

Expected: PASS and smoke JSON includes `integrationPack`, `qualityGate`, and `agentHandoff`.

- [ ] **Step 4: Run whitespace and safety scans**

Run:

```bash
git diff --check HEAD
rg -n "componentLibrary\"|componentLibrary\\b" src tests README.md docs/superpowers
rg -n "exec\\(|spawn\\(|pnpm install|npm install|yarn add|rm -rf|:deep|::v-deep" src/codegen src/mcp tests README.md
```

Expected:

- `git diff --check HEAD`: no output and status 0.
- `componentLibrary` scan: no new singular configuration outside tests that explicitly assert rejection.
- unsafe operation scan: only allowed references in tests, denylist checks, documentation of prohibited behavior, or MCP server process management that already existed in smoke code.

- [ ] **Step 5: Update implementation status in this plan**

Add near the top of this file, after the header block:

```md
## Implementation Status (2026-07-04)

Status: implemented and locally verified on branch `pixelrosetta-v6-project-integration-pack`.

- Added shared artifact safety and hashing helpers.
- Added Visual Evidence Protocol and v8 Agent Handoff Bundle.
- Added Adapter Validation Kit for declarative Vue component-library adapters.
- Connected visual evidence to v7 quality evaluation.
- Exposed v8 through CLI, MCP, public exports, TypeScript declarations, README, and agent smoke.
- Verified with focused v8 tests, `pnpm test`, `pnpm exec node scripts/smoke-agent.mjs`, `git diff --check HEAD`, and safety scans.
```

- [ ] **Step 6: Commit final plan status**

```bash
git add docs/superpowers/plans/2026-07-04-pixelrosetta-v8-agent-readiness-pack.md
git commit -m "docs: record v8 implementation status"
```
