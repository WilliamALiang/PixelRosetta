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
import { createAgentHandoff } from '../src/codegen/handoff/create.js';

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
  assert.equal(evidence.fallback.reason, 'visual.screenshotInvalid');
  assert.ok(evidence.diagnostics.some((diagnostic) => diagnostic.code === 'visual.screenshotInvalid'));
});

test('visual evidence marks explicitly supplied invalid diff reports as invalid', async () => {
  const base = await tempDir('pixelrosetta-visual-invalid-diff-');
  const expectedScreenshot = join(base, 'expected.png');
  const actualScreenshot = join(base, 'actual.png');
  const diffReportFile = join(base, 'missing-report.json');
  await writePng(expectedScreenshot);
  await writePng(actualScreenshot);

  const evidence = await buildVisualEvidence({
    expectedScreenshot,
    actualScreenshot,
    diffReportFile,
    outDir: join(base, 'out')
  });

  assert.equal(evidence.status, 'invalid');
  assert.equal(evidence.degraded, true);
  assert.equal(evidence.fallback.reason, 'visual.diffReportInvalid');
  assert.ok(evidence.diagnostics.some((diagnostic) => diagnostic.code === 'visual.diffReportInvalid'));
});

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
  assert.equal(result.workflowSummary.schemaVersion, 'pixelrosetta.workflow-summary.v1');

  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.equal(handoff.schemaVersion, HANDOFF_SCHEMA_VERSION);
  assert.equal(handoff.status, 'needs-review');
  assert.equal(handoff.qualityGate.status, 'warn');
  assert.equal(handoff.visualEvidence.status, 'degraded');
  assert.ok(handoff.artifacts.some((artifact) => artifact.role === 'integration-plan' && artifact.status === 'ready'));
  assert.ok(handoff.readiness.nextActions.some((action) => action.id === 'action.review-quality-repair-plan'));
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
});

test('createAgentHandoff consumes visual evidence artifacts when supplied', async () => {
  const fixture = await writeHandoffFixture();
  const visualDir = join(fixture.base, 'visual');
  await mkdir(visualDir, { recursive: true });
  const visualEvidence = await buildVisualEvidence({ outDir: visualDir });

  const result = await createAgentHandoff({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    qualityReportFile: fixture.qualityReportFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    visualEvidenceFile: visualEvidence.evidenceFile,
    outDir: join(fixture.base, 'handoff-visual')
  });

  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.equal(handoff.visualEvidence.evidenceFile, visualEvidence.evidenceFile);
  assert.equal(handoff.visualEvidence.status, visualEvidence.status);
  assert.ok(handoff.artifacts.some((artifact) => artifact.role === 'visual-evidence' && artifact.status === 'ready'));
});

test('createAgentHandoff treats macOS temp root aliases as the same project root', async () => {
  const fixture = await writeHandoffFixture();
  const plan = JSON.parse(await readFile(fixture.planFile, 'utf8'));
  plan.project.root = fixture.projectRoot.replace(/^\/private\/var\//, '/var/');
  await writeFile(fixture.planFile, JSON.stringify(plan, null, 2), 'utf8');

  const result = await createAgentHandoff({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    qualityReportFile: fixture.qualityReportFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    outDir: join(fixture.base, 'handoff-root-alias')
  });

  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.equal(handoff.diagnostics.some((diagnostic) => diagnostic.code === 'handoff.projectRoot.mismatch'), false);
});

test('createAgentHandoff accepts current Page Spec schema version artifacts', async () => {
  const fixture = await writeHandoffFixture();
  const pageSpecFile = join(fixture.base, 'page-spec.json');
  await writeFile(pageSpecFile, JSON.stringify({
    schemaVersion: '1.0.0',
    metadata: {},
    capabilities: {},
    tokens: {},
    layoutTree: { id: 'root', children: [] },
    componentTree: { id: 'root', children: [] },
    assets: [],
    diagnostics: []
  }, null, 2), 'utf8');

  const result = await createAgentHandoff({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    qualityReportFile: fixture.qualityReportFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    pageSpecFile,
    outDir: join(fixture.base, 'handoff-page-spec')
  });

  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.ok(handoff.artifacts.some((artifact) => artifact.role === 'page-spec' && artifact.status === 'ready'));
  assert.equal(handoff.diagnostics.some((diagnostic) => diagnostic.code === 'handoff.artifact.schemaUnsupported'), false);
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

test('createAgentHandoff blocks unsafe commands in quality and pack artifacts', async () => {
  const fixture = await writeHandoffFixture();
  await writeFile(fixture.qualityRepairPlanFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.quality-repair-plan.v1',
    suggestions: [{ command: 'npm install ant-design-vue' }]
  }), 'utf8');
  await writeFile(join(fixture.packDir, 'usage-notes.md'), 'Run vite build before review.\n', 'utf8');

  const result = await createAgentHandoff({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    qualityReportFile: fixture.qualityReportFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    outDir: join(fixture.base, 'handoff-unsafe-artifacts')
  });

  assert.equal(result.status, 'blocked');
  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.ok(handoff.diagnostics.some((diagnostic) => (
    diagnostic.code === 'handoff.inputUnsafeActionDetected' &&
    diagnostic.role === 'quality-repair-plan' &&
    diagnostic.match === 'npm install'
  )));
  assert.ok(handoff.diagnostics.some((diagnostic) => (
    diagnostic.code === 'handoff.inputUnsafeActionDetected' &&
    diagnostic.role === 'usage-notes' &&
    diagnostic.match === 'vite build'
  )));
  assert.ok(handoff.workflowSummary.safeNextSteps.some((step) => (
    step.id === 'safe.review-blocking-diagnostics' &&
    step.kind === 'review-diagnostics'
  )));
  assert.equal(
    handoff.workflowSummary.safeNextSteps.some((step) => step.id === 'safe.create-guarded-repair-plan'),
    false
  );
});

test('createAgentHandoff blocks when plan project root does not match supplied projectRoot', async () => {
  const fixture = await writeHandoffFixture();
  const otherProjectRoot = join(fixture.base, 'other-project');
  await mkdir(otherProjectRoot, { recursive: true });

  const result = await createAgentHandoff({
    planFile: fixture.planFile,
    projectRoot: otherProjectRoot,
    qualityReportFile: fixture.qualityReportFile,
    qualityRepairPlanFile: fixture.qualityRepairPlanFile,
    outDir: join(fixture.base, 'handoff-root-mismatch')
  });

  assert.equal(result.status, 'blocked');
  const handoff = JSON.parse(await readFile(result.handoffFile, 'utf8'));
  assert.ok(handoff.diagnostics.some((diagnostic) => diagnostic.code === 'handoff.projectRoot.mismatch'));
});

test('createAgentHandoff rejects outDir inside projectRoot before writing artifacts', async () => {
  const fixture = await writeHandoffFixture();
  const outDir = join(fixture.projectRoot, 'pixelrosetta-handoff');

  await assert.rejects(
    () => createAgentHandoff({
      planFile: fixture.planFile,
      projectRoot: fixture.projectRoot,
      qualityReportFile: fixture.qualityReportFile,
      qualityRepairPlanFile: fixture.qualityRepairPlanFile,
      outDir
    }),
    /outDir must not be inside projectRoot/
  );
});
