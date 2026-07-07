import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { applyGuardedRepair } from '../src/codegen/guarded-repair/apply.js';
import { createGuardedRepairPlan } from '../src/codegen/guarded-repair/create.js';
import {
  GUARDED_REPAIR_ALLOWED_TARGET_PATH,
  GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION,
  GUARDED_REPAIR_PLAN_SCHEMA_VERSION,
  assertAllowedRepairTargetPath,
  guardedRepairDiagnostic,
  guardedRepairStatus,
  isSupportedSuggestionKind,
  repairActionId,
  validateCssPatchContent
} from '../src/codegen/guarded-repair/schema.js';

test('guarded repair schema exposes v9.1 constants and status helpers', () => {
  assert.equal(GUARDED_REPAIR_PLAN_SCHEMA_VERSION, 'pixelrosetta.guarded-repair-plan.v1');
  assert.equal(GUARDED_REPAIR_APPLY_REPORT_SCHEMA_VERSION, 'pixelrosetta.guarded-repair-apply-report.v1');
  assert.equal(GUARDED_REPAIR_ALLOWED_TARGET_PATH, 'src/styles/pixelrosetta-overrides.css');
  assert.equal(repairActionId('shared-override-adjustment', 0), 'repair.shared-override-adjustment.1');
  assert.equal(isSupportedSuggestionKind('shared-override-adjustment'), true);
  assert.equal(isSupportedSuggestionKind('component-remap'), false);

  assert.deepEqual(
    guardedRepairDiagnostic('guardedRepair.example', 'warn', 'Example warning', { role: 'test' }),
    { code: 'guardedRepair.example', severity: 'warn', message: 'Example warning', role: 'test' }
  );
  assert.equal(guardedRepairStatus({ actions: [], diagnostics: [] }), 'clean');
  assert.equal(guardedRepairStatus({ actions: [{ supported: true }], diagnostics: [] }), 'needs-review');
  assert.equal(guardedRepairStatus({ actions: [], diagnostics: [{ severity: 'block' }] }), 'blocked');
});

test('guarded repair schema rejects unsafe target paths and CSS content', () => {
  assert.equal(
    assertAllowedRepairTargetPath('src/styles/pixelrosetta-overrides.css'),
    'src/styles/pixelrosetta-overrides.css'
  );
  assert.throws(() => assertAllowedRepairTargetPath('../src/styles/pixelrosetta-overrides.css'), /path traversal/i);
  assert.throws(() => assertAllowedRepairTargetPath('src/main.ts'), /not allowlisted/i);

  const safeDiagnostics = validateCssPatchContent([
    '.pixelrosetta-repair-button {',
    '  margin-top: 8px;',
    '  border-radius: 6px;',
    '}'
  ].join('\n'));
  assert.equal(safeDiagnostics.length, 0);

  const unsafeDiagnostics = validateCssPatchContent([
    ':deep(.ant-btn) { color: red; }',
    '@import url("https://example.com/style.css");',
    '* { box-sizing: border-box; }',
    '.x { background: url(javascript:alert(1)); }',
    '.x { content: "npm install"; }'
  ].join('\n'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.deepSelectorRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.remoteImportRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.globalSelectorRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.javascriptUrlRejected'));
  assert.ok(unsafeDiagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.css.unsafeCommandTextRejected'));
});

async function tempDir(prefix) {
  return mkdtemp(join(await realpath(tmpdir()), prefix));
}

async function writeGuardedRepairFixture() {
  const base = await tempDir('pixelrosetta-guarded-repair-');
  const projectRoot = join(base, 'project');
  const handoffDir = join(base, 'handoff');
  const qualityDir = join(base, 'quality');
  await mkdir(join(projectRoot, 'src/styles'), { recursive: true });
  await mkdir(handoffDir, { recursive: true });
  await mkdir(qualityDir, { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }), 'utf8');

  const handoffFile = join(handoffDir, 'pixelrosetta.agent-handoff.json');
  const qualityRepairPlanFile = join(qualityDir, 'pixelrosetta.quality-repair-plan.json');
  await writeFile(handoffFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.agent-handoff.v1',
    status: 'needs-review',
    project: { root: projectRoot, fingerprint: 'project:fingerprint-a' },
    diagnostics: [],
    readiness: { blocking: [], warnings: [], nextActions: [] }
  }, null, 2), 'utf8');
  await writeFile(qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    status: 'needs-review',
    suggestions: [
      {
        id: 'repair.shared-override-adjustment.1',
        kind: 'shared-override-adjustment',
        dimension: 'componentMapping',
        risk: 'low',
        confidence: 0.8,
        requiresAcceptance: true,
        target: { nodeId: 'button-primary', path: null },
        evidence: ['Button spacing is slightly off'],
        proposedChange: {
          action: 'shared-override-adjustment',
          summary: 'Adjust primary button spacing',
          cssSelector: '.pixelrosetta-repair-button-primary',
          cssDeclarations: {
            'margin-top': '8px',
            'border-radius': '6px'
          }
        }
      },
      {
        id: 'repair.component-remap.2',
        kind: 'component-remap',
        dimension: 'componentMapping',
        risk: 'medium',
        confidence: 0.7,
        requiresAcceptance: true,
        proposedChange: { summary: 'Reserved for v9.2' }
      }
    ],
    diagnostics: []
  }, null, 2), 'utf8');
  return { base, projectRoot, handoffFile, qualityRepairPlanFile };
}

test('createGuardedRepairPlan writes supported CSS patch actions and v9.3 recommendations', async () => {
  const fixture = await writeGuardedRepairFixture();
  const outDir = join(fixture.base, 'v9');

  const result = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir
  });

  assert.equal(result.status, 'needs-review');
  assert.match(result.planFile, /pixelrosetta\.guarded-repair-plan\.json$/);
  assert.equal(result.actions.length, 2);
  assert.equal(result.actions[0].supported, true);
  assert.equal(result.actions[0].kind, 'css-patch-write');
  assert.equal(result.actions[0].targetPath, 'src/styles/pixelrosetta-overrides.css');
  assert.equal(result.actions[1].supported, false);
  assert.equal(result.actions[1].futureVersion, 'v9.2');
  assert.ok(result.recommendations.some((item) => item.futureVersion === 'v9.3'));

  const patch = await readFile(join(outDir, 'patches/pixelrosetta-overrides.css'), 'utf8');
  assert.match(patch, /\.pixelrosetta-repair-button-primary/);
  assert.match(patch, /margin-top: 8px;/);
  assert.doesNotMatch(patch, /:deep|::v-deep/);

  const plan = JSON.parse(await readFile(result.planFile, 'utf8'));
  assert.equal(plan.schemaVersion, 'pixelrosetta.guarded-repair-plan.v1');
  assert.equal(plan.project.root, fixture.projectRoot);
  assert.equal(plan.actions[0].contentFile, 'patches/pixelrosetta-overrides.css');
  assert.match(plan.actions[0].contentHash, /^sha256:/);
});

test('createGuardedRepairPlan blocks when handoff project root does not match supplied projectRoot', async () => {
  const fixture = await writeGuardedRepairFixture();
  const otherProjectRoot = join(fixture.base, 'other-project');
  await mkdir(otherProjectRoot, { recursive: true });

  const result = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: otherProjectRoot,
    outDir: join(fixture.base, 'v9-root-mismatch')
  });

  assert.equal(result.status, 'blocked');
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'guardedRepair.projectRoot.mismatch'));
});

test('applyGuardedRepair rejects supported actions without acceptance before writing', async () => {
  const fixture = await writeGuardedRepairFixture();
  const created = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(fixture.base, 'v9-apply-unaccepted')
  });

  await assert.rejects(
    () => applyGuardedRepair({
      guardedRepairPlanFile: created.planFile,
      projectRoot: fixture.projectRoot,
      acceptedRepairIds: [],
      outDir: join(fixture.base, 'apply-report-unaccepted')
    }),
    /requires explicit acceptance|not accepted|accepted/i
  );
  await assert.rejects(
    () => stat(join(fixture.projectRoot, 'src/styles/pixelrosetta-overrides.css')),
    /ENOENT/
  );
});

test('applyGuardedRepair dry-runs accepted CSS patch without mutating project', async () => {
  const fixture = await writeGuardedRepairFixture();
  const created = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(fixture.base, 'v9-apply-dry-run')
  });

  const result = await applyGuardedRepair({
    guardedRepairPlanFile: created.planFile,
    projectRoot: fixture.projectRoot,
    acceptedRepairIds: ['repair.shared-override-adjustment.1'],
    dryRun: true,
    outDir: join(fixture.base, 'apply-report-dry-run')
  });

  assert.equal(result.schemaVersion, 'pixelrosetta.guarded-repair-apply-report.v1');
  assert.equal(result.status, 'pass');
  assert.equal(result.dryRun, true);
  assert.equal(result.applied.length, 0);
  assert.equal(result.skipped[0].reason, 'dry-run');
  assert.match(result.reportPath, /pixelrosetta\.guarded-repair-apply-report\.json$/);
  await assert.rejects(
    () => stat(join(fixture.projectRoot, 'src/styles/pixelrosetta-overrides.css')),
    /ENOENT/
  );
});

test('applyGuardedRepair writes only accepted allowlisted CSS patch files', async () => {
  const fixture = await writeGuardedRepairFixture();
  const created = await createGuardedRepairPlan({
    handoffFile: fixture.handoffFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    projectRoot: fixture.projectRoot,
    outDir: join(fixture.base, 'v9-apply-real')
  });

  const result = await applyGuardedRepair({
    guardedRepairPlanFile: created.planFile,
    projectRoot: fixture.projectRoot,
    acceptedRepairIds: ['repair.shared-override-adjustment.1'],
    dryRun: false,
    outDir: join(fixture.base, 'apply-report-real')
  });

  const target = join(fixture.projectRoot, 'src/styles/pixelrosetta-overrides.css');
  const content = await readFile(target, 'utf8');
  assert.equal(result.status, 'pass');
  assert.equal(result.applied[0].path, target);
  assert.match(content, /pixelrosetta-repair-button-primary/);
  assert.doesNotMatch(content, /:deep|::v-deep|npm install|vite/);
});
