import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readFile, realpath, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  QUALITY_DEFAULT_THRESHOLD,
  QUALITY_REPAIR_PLAN_SCHEMA_VERSION,
  QUALITY_DEFAULT_WEIGHTS,
  QUALITY_REPORT_SCHEMA_VERSION,
  aggregateQualityDimensions,
  prepareQualityOutDir,
  qualityDiagnostic,
  qualityStatus,
  writeJsonArtifact
} from '../src/codegen/quality/schema.js';
import {
  evaluateProjectIntegration,
  loadQualityEvidence
} from '../src/codegen/quality/project-integration.js';
import { evaluateComponentMapping } from '../src/codegen/quality/component-mapping.js';
import { evaluateIntegrationQuality } from '../src/codegen/quality/evaluate.js';
import {
  evaluateHighFidelity,
  flattenLayoutRegions,
  mapClusterToRegion
} from '../src/codegen/quality/high-fidelity.js';
import { buildQualityRepairPlan } from '../src/codegen/quality/repair-plan.js';
import { evaluateVisualQuality } from '../src/codegen/quality/visual.js';
import { buildVisualEvidence } from '../src/codegen/handoff/visual-evidence.js';

const cliPath = new URL('../src/cli.js', import.meta.url);

async function writeQualityFixture() {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-fixture-'));
  const outDir = join(base, 'pack');
  const projectRoot = join(base, 'project');
  await mkdir(outDir, { recursive: true });
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: { vue: '^3.5.0', 'ant-design-vue': '^4.2.0' }
  }), 'utf8');
  await writeFile(join(projectRoot, 'src/main.ts'), 'import { createApp } from "vue";\n', 'utf8');
  const planFile = join(outDir, 'pixelrosetta.integration-plan.json');
  const validationReportFile = join(outDir, 'integration-validation-report.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot, projectFingerprint: 'project:fingerprint-a' },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [
      {
        id: 'action.theme.review-only',
        kind: 'theme-patch',
        supported: true,
        operation: 'write-file',
        targetPath: 'src/theme/antd.ts',
        contentFile: 'patches/theme.ts',
        requiresAcceptance: true
      }
    ],
    files: [],
    diagnostics: []
  }, null, 2), 'utf8');
  await writeFile(validationReportFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-validation.v1',
    status: 'pass',
    diagnostics: []
  }, null, 2), 'utf8');
  return { base, outDir, projectRoot, planFile, validationReportFile };
}

async function writeQualityArtifact(filePath, value) {
  await writeFile(filePath, JSON.stringify(value, null, 2), 'utf8');
}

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
  assert.equal(result.components[0].library, 'vant');
  const diagnostic = result.diagnostics.find((entry) => entry.code === 'quality.fidelity.visualRegionDrift');
  assert.equal(diagnostic.nodeId, 'button-node');
});

test('high fidelity quality tolerates missing optional evidence', () => {
  const result = evaluateHighFidelity({
    pageSpec: null,
    visualEvidence: null,
    componentMap: null
  });

  assert.equal(result.degraded, true);
  assert.deepEqual(result.regions, []);
  assert.deepEqual(result.components, []);
  assert.ok(result.diagnostics.some((entry) => entry.code === 'quality.fidelity.pageSpecMissing'));
  assert.ok(result.diagnostics.some((entry) => entry.code === 'quality.fidelity.visualEvidenceDegraded'));
});

test('quality schema helpers aggregate weighted dimensions and status', () => {
  const result = aggregateQualityDimensions({
    visual: { score: 0.75, diagnostics: [] },
    componentMapping: { score: 0.9, diagnostics: [] },
    projectIntegration: { score: 0.88, diagnostics: [] }
  });

  assert.equal(QUALITY_REPORT_SCHEMA_VERSION, 'pixelrosetta.quality-report.v1');
  assert.equal(QUALITY_DEFAULT_THRESHOLD, 0.85);
  assert.deepEqual(QUALITY_DEFAULT_WEIGHTS, {
    visual: 0.35,
    componentMapping: 0.4,
    projectIntegration: 0.25
  });
  assert.equal(Number(result.score.toFixed(3)), 0.843);
  assert.equal(result.status, 'warn');
  assert.equal(result.weights.visual, 0.35);
});

test('quality schema helpers reweight degraded visual results', () => {
  const result = aggregateQualityDimensions({
    visual: { score: 0.4, degraded: true, diagnostics: [] },
    componentMapping: { score: 0.9, diagnostics: [] },
    projectIntegration: { score: 0.95, diagnostics: [] }
  });

  assert.deepEqual(result.weights, {
    visual: 0.15,
    componentMapping: 0.5,
    projectIntegration: 0.35
  });
  assert.equal(Number(result.score.toFixed(3)), 0.843);
  assert.equal(result.status, 'warn');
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

test('quality status fails on block diagnostics regardless of score', () => {
  const status = qualityStatus(0.98, 0.85, [
    qualityDiagnostic('quality.project.validationBlocked', 'block', 'Validation failed')
  ]);

  assert.equal(status, 'fail');
});

test('quality artifact writer rejects symlinked outDir and writes stable JSON', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-schema-'));
  const realOut = join(base, 'real-out');
  const linkOut = join(base, 'link-out');
  await mkdir(realOut, { recursive: true });
  await symlink(realOut, linkOut);

  await assert.rejects(() => prepareQualityOutDir(linkOut), /outDir uses symlink/);

  const outDir = await prepareQualityOutDir(join(base, 'safe-out'));
  const artifactPath = await writeJsonArtifact(join(outDir, 'sample.json'), { ok: true });
  const content = await readFile(artifactPath, 'utf8');

  assert.match(content, /"ok": true/);
  assert.match(content, /\n$/);
});

test('quality helpers allow the macOS /var temp alias without treating pack artifacts as symlinked', async () => {
  const tempRoot = tmpdir();
  let varInfo;
  try {
    varInfo = await lstat('/var');
  } catch {
    return;
  }
  if (!tempRoot.startsWith('/var/') || !varInfo.isSymbolicLink() || await realpath('/var') !== '/private/var') {
    return;
  }

  const base = await mkdtemp(join(tempRoot, 'pixelrosetta-quality-var-alias-'));
  const packDir = join(base, 'pack');
  const projectRoot = join(base, 'project');
  await mkdir(packDir, { recursive: true });
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await writeFile(join(projectRoot, 'package.json'), JSON.stringify({
    dependencies: { vue: '^3.5.0' }
  }), 'utf8');

  const planFile = join(packDir, 'pixelrosetta.integration-plan.json');
  await writeFile(planFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.integration-plan.v1',
    project: { root: projectRoot },
    policy: { defaultMode: 'dry-run', allowProjectWrites: false, allowPackageInstall: false },
    actions: [],
    files: [],
    diagnostics: []
  }, null, 2), 'utf8');

  const preparedOutDir = await prepareQualityOutDir(join(base, 'quality'));
  assert.match(preparedOutDir, /pixelrosetta-quality-var-alias-/);

  const evidence = await loadQualityEvidence({
    planFile,
    projectRoot,
    outDir: packDir
  });
  assert.equal(evidence.plan.schemaVersion, 'pixelrosetta.integration-plan.v1');
});

test('prepareQualityOutDir rejects missing non-leaf parent path', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-schema-'));
  const outDir = join(base, 'missing-parent', 'safe-out');

  await assert.rejects(() => prepareQualityOutDir(outDir), /outDir does not exist/);
});

test('quality artifact writer rejects file parent path', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-artifact-parent-file-'));
  const parentFile = join(base, 'parent.json');
  const artifactPath = join(parentFile, 'artifact.json');
  await writeFile(parentFile, '{}\n', 'utf8');

  await assert.rejects(
    () => writeJsonArtifact(artifactPath, { ok: true }),
    /artifact parent must be a directory/
  );
});

test('quality artifact writer rejects existing artifact directory path', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-artifact-dir-'));
  const outDir = await prepareQualityOutDir(join(base, 'safe-out'));
  const artifactPath = join(outDir, 'artifact-dir');
  await mkdir(artifactPath, { recursive: true });

  await assert.rejects(() => writeJsonArtifact(artifactPath, { ok: true }), /artifact path is not a file/);
});

test('quality artifact writer rejects symlinked artifact path', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-artifact-'));
  const outDir = await prepareQualityOutDir(join(base, 'safe-out'));
  const externalFile = join(base, 'external.json');
  const linkedArtifact = join(outDir, 'linked.json');

  await writeFile(externalFile, '{}\n', 'utf8');
  await symlink(externalFile, linkedArtifact);

  await assert.rejects(() => writeJsonArtifact(linkedArtifact, { ok: true }), /artifact uses symlink/);
});

test('project integration quality flags project fingerprint mismatch and review-only write actions', async () => {
  const fixture = await writeQualityFixture();
  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });
  evidence.currentProject.projectFingerprint = 'project:fingerprint-b';

  const result = await evaluateProjectIntegration(evidence);

  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.fingerprintMismatch'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.unsupportedWriteAction'));
});

test('loadQualityEvidence rejects symlinked outDir', async () => {
  const fixture = await writeQualityFixture();
  const linkedOutDir = join(fixture.base, 'pack-link');
  await symlink(fixture.outDir, linkedOutDir);

  await assert.rejects(() => loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: linkedOutDir
  }), /outDir uses symlink/);
});

test('loadQualityEvidence rejects plan file outside provided outDir', async () => {
  const fixture = await writeQualityFixture();
  const otherOutDir = join(fixture.base, 'other-pack');
  await mkdir(otherOutDir, { recursive: true });

  await assert.rejects(() => loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: otherOutDir
  }), /planFile must be inside outDir/);
});

test('loadQualityEvidence rejects symlinked optional pack artifact and keeps missing optional artifacts null', async () => {
  const fixture = await writeQualityFixture();
  const externalReport = join(fixture.base, 'external-report.json');
  const linkedReport = join(fixture.outDir, 'generation-report.json');
  await writeQualityArtifact(externalReport, { notes: ['npm ci'] });
  await symlink(externalReport, linkedReport);

  await assert.rejects(() => loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  }), /generationReport uses symlink/);

  await unlink(linkedReport);
  await writeQualityArtifact(join(fixture.outDir, 'generation-report.json'), { summary: 'safe' });
  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });

  assert.equal(evidence.componentBindingsReport, null);
  assert.equal(evidence.componentMap, null);
  assert.equal(evidence.adapterLock, null);
  assert.equal(evidence.themeDeltaReport, null);
  assert.equal(evidence.pageSpec, null);
});

test('project integration quality emits validation and policy diagnostics for blocked plans', async () => {
  const fixture = await writeQualityFixture();
  const plan = JSON.parse(await readFile(fixture.planFile, 'utf8'));
  plan.policy.allowPackageInstall = true;
  plan.policy.allowProjectWrites = true;
  plan.actions.push({
    id: 'action.escape',
    kind: 'create-generated-file',
    supported: true,
    operation: 'write-file',
    targetPath: '../escape.js',
    contentFile: 'patches/escape.js'
  });
  await writeQualityArtifact(fixture.planFile, plan);

  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });
  evidence.projectRoot = join(fixture.projectRoot, 'other-root');

  const result = await evaluateProjectIntegration(evidence);

  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.validationBlocked'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.validationIssue'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.packageInstallAllowed'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.projectWritesAllowed'));
});

test('project integration quality uses component map fingerprint for real v6 packs', async () => {
  const fixture = await writeQualityFixture();
  const plan = JSON.parse(await readFile(fixture.planFile, 'utf8'));
  delete plan.project.projectFingerprint;
  await writeQualityArtifact(fixture.planFile, plan);
  await writeQualityArtifact(join(fixture.outDir, 'component-map.generated.json'), {
    schemaVersion: 'pixelrosetta.component-map.v1',
    projectFingerprint: 'project:fingerprint-a',
    entries: []
  });
  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });
  evidence.currentProject.projectFingerprint = 'project:fingerprint-b';

  const result = await evaluateProjectIntegration(evidence);

  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.fingerprintMismatch' &&
    diagnostic.expectedFingerprint === 'project:fingerprint-a' &&
    diagnostic.currentFingerprint === 'project:fingerprint-b'
  ));
});

test('project integration quality detects real pack fingerprint conflicts even when plan fingerprint matches', async () => {
  const fixture = await writeQualityFixture();
  const plan = JSON.parse(await readFile(fixture.planFile, 'utf8'));
  plan.project.projectFingerprint = 'project:fingerprint-current';
  await writeQualityArtifact(fixture.planFile, plan);
  await writeQualityArtifact(join(fixture.outDir, 'component-map.generated.json'), {
    schemaVersion: 'pixelrosetta.component-map.v1',
    projectFingerprint: 'project:fingerprint-stale',
    entries: []
  });
  await writeQualityArtifact(join(fixture.outDir, 'project-context-report.json'), {
    projectFingerprint: 'project:fingerprint-stale'
  });
  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });
  evidence.currentProject.projectFingerprint = 'project:fingerprint-current';

  const result = await evaluateProjectIntegration(evidence);

  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.fingerprintMismatch' &&
    diagnostic.expectedFingerprint === 'project:fingerprint-stale' &&
    diagnostic.currentFingerprint === 'project:fingerprint-current'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.fingerprintEvidenceMismatch'
  ));
});

test('project integration quality honors blocked integration validation report status', async () => {
  const fixture = await writeQualityFixture();
  await writeQualityArtifact(fixture.validationReportFile, {
    schemaVersion: 'pixelrosetta.integration-validation.v1',
    status: 'block',
    diagnostics: [
      { code: 'integration.pathEscapesProject', severity: 'block', message: 'Escapes project' }
    ]
  });
  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });

  const result = await evaluateProjectIntegration(evidence);

  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.validationReportBlocked'
  ));
});

test('project integration quality caps repeated review-only write action penalties', async () => {
  const fixture = await writeQualityFixture();
  const plan = JSON.parse(await readFile(fixture.planFile, 'utf8'));
  delete plan.project.projectFingerprint;
  plan.actions.push(
    {
      id: 'action.theme.primary',
      kind: 'theme-patch',
      supported: true,
      operation: 'write-file',
      targetPath: 'src/theme/antd.ts',
      contentFile: 'patches/theme-primary.ts'
    },
    {
      id: 'action.theme.radius',
      kind: 'theme-patch',
      supported: true,
      operation: 'write-file',
      targetPath: 'src/theme/antd.ts',
      contentFile: 'patches/theme-radius.ts'
    }
  );
  await writeQualityArtifact(fixture.planFile, plan);

  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });

  const result = await evaluateProjectIntegration(evidence);

  assert.equal(
    result.diagnostics.filter((diagnostic) => diagnostic.code === 'quality.project.unsupportedWriteAction').length,
    3
  );
  assert.equal(result.score >= 0.85, true);
});

test('component mapping quality blocks missing required v6 pack artifacts', () => {
  const result = evaluateComponentMapping({});

  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.bindingsReportMissing'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.componentMapMissing'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.adapterLockMissing'));
});

test('component mapping quality validates required v6 pack artifact shapes', () => {
  const result = evaluateComponentMapping({
    componentBindingsReport: { decisions: 'not-an-array' },
    componentMap: { schemaVersion: 'wrong', entries: [] },
    adapterLock: { schemaVersion: 'wrong', adapters: 'not-an-array' }
  });

  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.bindingsReportInvalid'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.componentMapInvalid'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.adapterLockInvalid'));
});

test('component mapping quality validates adapter lock entry shape', () => {
  const result = evaluateComponentMapping({
    componentBindingsReport: { decisions: [] },
    componentMap: {
      schemaVersion: 'pixelrosetta.component-map.v1',
      projectFingerprint: 'project:fingerprint-a',
      entries: []
    },
    adapterLock: {
      schemaVersion: 'pixelrosetta.adapter-lock.v1',
      runtime: 'vue3',
      adapters: [{}]
    }
  });

  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.adapterLockInvalid'));
});

test('component mapping quality flags low confidence, DOM fallback, missing slot, and theme bypass', () => {
  const evidence = {
    componentBindingsReport: {
      decisions: [
        {
          nodeId: 'layer.button',
          role: 'button',
          selected: { library: 'dom', component: 'button', confidence: 0.52, fallback: true },
          slotAssignments: [{ slot: 'default', status: 'missing' }],
          stylePolicy: { themeApplied: false, sharedOverride: true, componentOverride: false }
        }
      ]
    },
    componentMap: { schemaVersion: 'pixelrosetta.component-map.v1', projectFingerprint: 'project:a', entries: [] },
    adapterLock: { schemaVersion: 'pixelrosetta.adapter-lock.v1', adapters: [{ id: 'ant-design-vue', adapterSdkVersion: 2 }] },
    themeDeltaReport: { remainingDeltas: [{ token: 'colorPrimary' }] }
  };

  const result = evaluateComponentMapping(evidence);

  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.lowConfidenceBinding'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.domFallbackUsed'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.slotMissing'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.themeBypassed'));
});

test('component mapping quality treats no-candidate primitive fallbacks as non-actionable', () => {
  const evidence = {
    componentBindingsReport: {
      decisions: [
        {
          nodeId: 'layer.icon',
          role: 'icon',
          semanticNode: { role: 'icon', intent: 'icon' },
          candidates: [],
          selected: null,
          binding: { library: 'dom', confidence: 0, fallback: true },
          fallback: true
        },
        {
          nodeId: 'layer.text',
          role: 'text',
          semanticNode: { role: 'text', intent: 'text' },
          candidates: [],
          selected: null,
          binding: { library: 'dom', confidence: 0, fallback: true },
          fallback: true
        },
        {
          nodeId: 'layer.button',
          role: 'button',
          semanticNode: { role: 'button', intent: 'primary-action' },
          candidates: [],
          selected: null,
          binding: { library: 'dom', confidence: 0, fallback: true },
          fallback: true
        }
      ]
    },
    componentMap: { schemaVersion: 'pixelrosetta.component-map.v1', projectFingerprint: 'project:a', entries: [] },
    adapterLock: {
      schemaVersion: 'pixelrosetta.adapter-lock.v1',
      adapters: [{
        id: 'ant-design-vue',
        adapterSdkVersion: 2,
        libraryVersionRange: '^4.0.0',
        detectedLibraryVersion: '^4.2.0',
        catalogHash: 'sha256:adapter'
      }]
    },
    themeDeltaReport: { remainingDeltas: [] }
  };

  const result = evaluateComponentMapping(evidence);

  assert.equal(
    result.diagnostics.some((diagnostic) => (
      diagnostic.nodeId === 'layer.icon' &&
      (
        diagnostic.code === 'quality.component.lowConfidenceBinding' ||
        diagnostic.code === 'quality.component.domFallbackUsed'
      )
    )),
    false
  );
  assert.equal(
    result.diagnostics.some((diagnostic) => (
      diagnostic.nodeId === 'layer.text' &&
      (
        diagnostic.code === 'quality.component.lowConfidenceBinding' ||
        diagnostic.code === 'quality.component.domFallbackUsed'
      )
    )),
    false
  );
  assert.ok(result.diagnostics.some((diagnostic) => (
    diagnostic.nodeId === 'layer.button' &&
    diagnostic.code === 'quality.component.domFallbackUsed'
  )));
});

test('component mapping quality emits unsupported slot diagnostic', () => {
  const evidence = {
    componentBindingsReport: {
      decisions: [
        {
          nodeId: 'layer.card',
          role: 'card',
          selected: { library: 'ant-design-vue', component: 'Card', confidence: 0.91 },
          slotAssignments: [{ slot: 'cover', supported: false }]
        }
      ]
    }
  };

  const result = evaluateComponentMapping(evidence);

  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.slotUnsupported'));
});

test('quality repair plan converts diagnostics into auditable suggestions', () => {
  const report = {
    schemaVersion: 'pixelrosetta.quality-report.v1',
    status: 'warn',
    score: 0.7,
    diagnostics: [
      { code: 'quality.component.slotMissing', severity: 'warn', message: 'Slot missing', nodeId: 'layer.button' },
      { code: 'quality.project.importSourceMissing', severity: 'warn', message: 'Import missing', path: 'src/main.ts' }
    ],
    dimensions: {
      visual: { diagnostics: [] },
      componentMapping: {
        diagnostics: [
          { code: 'quality.component.slotMissing', severity: 'warn', message: 'Slot missing', nodeId: 'layer.button' }
        ]
      },
      projectIntegration: {
        diagnostics: [
          { code: 'quality.project.importSourceMissing', severity: 'warn', message: 'Import missing', path: 'src/main.ts' }
        ]
      }
    }
  };

  const plan = buildQualityRepairPlan(report);

  assert.equal(plan.schemaVersion, 'pixelrosetta.quality-repair-plan.v1');
  assert.equal(plan.status, 'needs-review');
  assert.ok(plan.suggestions.some((suggestion) => suggestion.kind === 'slot-remap'));
  assert.ok(plan.suggestions.some((suggestion) => suggestion.kind === 'project-import-fix'));
  assert.equal(plan.suggestions.every((suggestion) => suggestion.futureApply.supported === false), true);
  assert.equal(plan.diagnostics.length, 2);
  assert.ok(plan.diagnostics.some((diagnostic) => diagnostic.code === 'quality.component.slotMissing'));
});

test('quality repair plan maps visual diagnostics to visual-layout-review', () => {
  const report = {
    status: 'warn',
    diagnostics: [],
    dimensions: {
      visual: {
        diagnostics: [
          { code: 'quality.visual.changedPixelsHigh', severity: 'warn', message: 'Pixels drifted', nodeId: 'hero' },
          { code: 'quality.visual.layoutBoundsDrift', severity: 'warn', message: 'Bounds drifted', path: 'screens/home.png' }
        ]
      }
    }
  };

  const plan = buildQualityRepairPlan(report);

  assert.equal(plan.suggestions.length, 2);
  assert.equal(plan.suggestions.every((suggestion) => suggestion.kind === 'visual-layout-review'), true);
  assert.equal(plan.suggestions.every((suggestion) => suggestion.dimension === 'visual'), true);
});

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

test('quality repair plan deduplicates repeated diagnostics across report sections', () => {
  const duplicate = {
    code: 'quality.component.slotMissing',
    severity: 'warn',
    message: 'Slot missing',
    nodeId: 'layer.button'
  };
  const report = {
    status: 'warn',
    diagnostics: [duplicate],
    dimensions: {
      componentMapping: {
        diagnostics: [duplicate]
      }
    }
  };

  const plan = buildQualityRepairPlan(report);

  assert.equal(plan.suggestions.length, 1);
  assert.equal(plan.suggestions[0].kind, 'slot-remap');
});

test('quality repair plan sanitizes deep selectors across emitted payload strings', () => {
  const report = {
    status: 'warn',
    diagnostics: [
      {
        code: 'quality.component.slotMissing',
        severity: 'warn',
        message: 'Avoid :deep(.child) and ::v-deep(.legacy) in repairs',
        nodeId: 'node::v-deep(.legacy)',
        path: 'src/components/:deep(button).vue'
      }
    ]
  };

  const plan = buildQualityRepairPlan(report);
  const serialized = JSON.stringify(plan);

  assert.equal(serialized.includes(':deep'), false);
  assert.equal(serialized.includes('::v-deep'), false);
  assert.equal(plan.suggestions[0].target.nodeId.includes('[prohibited-deep-selector]'), true);
  assert.equal(plan.suggestions[0].target.path.includes('[prohibited-deep-selector]'), true);
});

test('CLI quality-check writes quality report and repair plan', async () => {
  const fixture = await writeQualityFixture();
  const outDir = join(fixture.base, 'cli-quality');
  const result = spawnSync(process.execPath, [
    fileURLToPath(cliPath),
    'quality-check',
    fixture.planFile,
    '--project-root',
    fixture.projectRoot,
    '--out',
    outDir,
    '--threshold',
    '0.85'
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.reportFile.endsWith('pixelrosetta.quality-report.json'), true);
  assert.equal(output.repairPlanFile.endsWith('pixelrosetta.quality-repair-plan.json'), true);
  const report = JSON.parse(await readFile(output.reportFile, 'utf8'));
  const repairPlan = JSON.parse(await readFile(output.repairPlanFile, 'utf8'));
  assert.equal(report.schemaVersion, QUALITY_REPORT_SCHEMA_VERSION);
  assert.equal(repairPlan.schemaVersion, QUALITY_REPAIR_PLAN_SCHEMA_VERSION);
});

test('CLI quality-check rejects non-numeric threshold', async () => {
  const fixture = await writeQualityFixture();
  const outDir = join(fixture.base, 'cli-quality-invalid-threshold');
  const result = spawnSync(process.execPath, [
    fileURLToPath(cliPath),
    'quality-check',
    fixture.planFile,
    '--project-root',
    fixture.projectRoot,
    '--out',
    outDir,
    '--threshold',
    'not-a-number'
  ], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /threshold must be a valid number|invalid threshold|threshold/i);
});

test('smoke script verifies v7 quality artifacts on disk', async () => {
  const smoke = await readFile(new URL('../scripts/smoke-agent.mjs', import.meta.url), 'utf8');

  assert.match(smoke, /evaluate_integration_quality/);
  assert.match(smoke, /pixelrosetta\.quality-report\.json/);
  assert.match(smoke, /pixelrosetta\.quality-repair-plan\.json/);
  assert.match(smoke, /verifiedQualityArtifacts/);
});

test('smoke script threads high-fidelity evidence into quality and handoff tools', async () => {
  const smoke = await readFile(new URL('../scripts/smoke-agent.mjs', import.meta.url), 'utf8');

  assert.match(smoke, /name: 'evaluate_integration_quality'[\s\S]*?pageSpecFile: preview\.structuredContent\.pageSpecPath/);
  assert.match(smoke, /name: 'evaluate_integration_quality'[\s\S]*?visualEvidenceFile: visualEvidence\.evidenceFile/);
  assert.match(smoke, /name: 'evaluate_integration_quality'[\s\S]*?expectedScreenshot: comparisonInput\.expectedPath/);
  assert.match(smoke, /name: 'evaluate_integration_quality'[\s\S]*?actualScreenshot: comparisonInput\.actualPath/);
  assert.match(smoke, /name: 'create_agent_handoff'[\s\S]*?pageSpecFile: preview\.structuredContent\.pageSpecPath/);
  assert.match(smoke, /name: 'create_agent_handoff'[\s\S]*?visualEvidenceFile: visualEvidence\.evidenceFile/);
  assert.match(smoke, /name: 'create_agent_handoff'[\s\S]*?expectedScreenshot: comparisonInput\.expectedPath/);
  assert.match(smoke, /name: 'create_agent_handoff'[\s\S]*?actualScreenshot: comparisonInput\.actualPath/);
  assert.match(smoke, /const diffReportPath = join\(diffDir, 'pixelrosetta\.diff-report\.json'\)/);
  assert.match(smoke, /name: 'create_agent_handoff'[\s\S]*?diffReportFile: diffReportPath/);
});

test('real Sketch smoke targets the high-fidelity artboard and fails on resource regressions', async () => {
  const smoke = await readFile(new URL('../scripts/smoke-real-sketch.mjs', import.meta.url), 'utf8');

  assert.match(smoke, /preferredArtboardName = '首页备份'/);
  assert.match(smoke, /artboardName: selectedArtboardName/);
  assert.match(smoke, /fidelitySummary\.unsupportedDiagnostics/);
  assert.match(smoke, /fidelitySummary\.approximateDiagnostics/);
  assert.match(smoke, /resourceBindingsReportPath/);
  assert.match(smoke, /resourceBindingsSummary\.unavailable/);
  assert.match(smoke, /createCompositionPlan/);
  assert.match(smoke, /composition-plan-report\.json/);
  assert.match(smoke, /agentGuidance\?\.decisionBoundary\?\.immutableFacts/);
  assert.match(smoke, /agentDecisionContract\?\.schemaVersion/);
  assert.match(smoke, /validateCompositionAgentDecisionPatch/);
  assert.match(smoke, /agentDecisionPatchValidationSummary/);
  assert.match(smoke, /structured-decision-patch/);
  assert.match(smoke, /rendererAuthority/);
  assert.match(smoke, /agentReviewItems\?\.\[0\]\?\.immutableFacts/);
  assert.match(smoke, /agentReviewItems\?\.\[0\]\?\.reviewableDecisions/);
  assert.match(smoke, /summary\?\.designAssetCount/);
  assert.match(smoke, /summary\?\.slotCount/);
  assert.match(smoke, /immutableFacts\?\.textContent/);
  assert.match(smoke, /immutableFacts\?\.childOrder/);
  assert.match(smoke, /immutableFacts\?\.assetBindings/);
  assert.match(smoke, /reviewableDecisions\?\.slotCandidates/);
  assert.match(smoke, /compositionPlanFactSummary/);
  assert.match(smoke, /generateVueUi/);
  assert.match(smoke, /App\.vue/);
  assert.match(smoke, /component-bindings-report\.json/);
  assert.match(smoke, /<img class=\\"pr-node pr-asset/);
  assert.match(smoke, /vueGenerationSummary/);
  assert.match(smoke, /vueGenerationReport\.diagnostics/);
  assert.match(smoke, /selectedArtboardName/);
});

test('project integration quality scans non-plan artifacts for broad forbidden text variants', async () => {
  const fixture = await writeQualityFixture();
  const plan = JSON.parse(await readFile(fixture.planFile, 'utf8'));
  plan.actions.push({
    id: 'action.deep-selector',
    kind: 'shared-style-override',
    supported: true,
    operation: 'write-file',
    targetPath: 'src/styles/override.css',
    contentFile: 'patches/override.css',
    content: '.foo :deep(.bar) { color: red; }'
  });
  await writeQualityArtifact(fixture.planFile, plan);
  await writeQualityArtifact(join(fixture.outDir, 'generation-report.json'), {
    steps: ['Run npm ci before validation']
  });
  await writeQualityArtifact(join(fixture.outDir, 'component-bindings-report.json'), {
    command: 'npx playwright test'
  });
  await writeQualityArtifact(join(fixture.outDir, 'component-map.generated.json'), {
    script: 'node scripts/check-bindings.js'
  });
  await writeQualityArtifact(join(fixture.outDir, 'adapter-lock.generated.json'), {
    script: 'vite build'
  });
  await writeQualityArtifact(join(fixture.outDir, 'theme-delta-report.json'), {
    cleanup: 'rm -f src/obsolete.css'
  });
  const pageSpecFile = join(fixture.base, 'page-spec.json');
  await writeQualityArtifact(pageSpecFile, {
    instructions: ['remove directory src/legacy']
  });

  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir,
    pageSpecFile
  });

  const result = await evaluateProjectIntegration(evidence);

  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.packageInstallSuggested' &&
    diagnostic.artifact === 'generationReport' &&
    diagnostic.match === 'npm ci'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.packageInstallSuggested' &&
    diagnostic.artifact === 'componentBindingsReport' &&
    diagnostic.match === 'npx'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.projectExecutionSuggested' &&
    diagnostic.artifact === 'componentMap' &&
    diagnostic.match === 'node scripts/check-bindings.js'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.projectExecutionSuggested' &&
    diagnostic.artifact === 'adapterLock' &&
    diagnostic.match === 'vite build'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.destructiveDeleteSuggested' &&
    diagnostic.artifact === 'themeDeltaReport' &&
    diagnostic.match.startsWith('rm -f')
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.destructiveDeleteSuggested' &&
    diagnostic.artifact === 'pageSpec' &&
    diagnostic.match.startsWith('remove directory')
  ));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.deepSelectorSuggested'));
});

test('project integration quality blocks exact reviewer command and delete variants from non-plan artifacts', async () => {
  const fixture = await writeQualityFixture();
  await writeQualityArtifact(join(fixture.outDir, 'generation-report.json'), {
    build: 'npm run build'
  });
  await writeQualityArtifact(join(fixture.outDir, 'component-bindings-report.json'), {
    dev: 'pnpm run dev'
  });
  await writeQualityArtifact(join(fixture.outDir, 'component-map.generated.json'), {
    script: 'node ./scripts/foo.js'
  });
  await writeQualityArtifact(join(fixture.outDir, 'adapter-lock.generated.json'), {
    cleanup: 'rm -r dist'
  });
  const pageSpecFile = join(fixture.base, 'page-spec-review-variants.json');
  await writeQualityArtifact(pageSpecFile, {
    cleanup: 'delete src/legacy'
  });

  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir,
    pageSpecFile
  });

  const result = await evaluateProjectIntegration(evidence);

  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.projectExecutionSuggested' &&
    diagnostic.artifact === 'generationReport' &&
    diagnostic.match === 'npm run build'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.projectExecutionSuggested' &&
    diagnostic.artifact === 'componentBindingsReport' &&
    diagnostic.match === 'pnpm run dev'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.projectExecutionSuggested' &&
    diagnostic.artifact === 'componentMap' &&
    diagnostic.match === 'node ./scripts/foo.js'
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.destructiveDeleteSuggested' &&
    diagnostic.artifact === 'adapterLock' &&
    diagnostic.match.startsWith('rm -r')
  ));
  assert.ok(result.diagnostics.some((diagnostic) =>
    diagnostic.code === 'quality.project.destructiveDeleteSuggested' &&
    diagnostic.artifact === 'pageSpec' &&
    diagnostic.match === 'delete src/legacy'
  ));
});

test('visual quality degrades cleanly when screenshots are unavailable', async () => {
  const result = await evaluateVisualQuality({
    expectedScreenshot: null,
    actualScreenshot: null,
    pageSpec: { layoutTree: { id: 'root', children: [] }, tokens: {} }
  });

  assert.equal(result.degraded, true);
  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.visual.screenshotMissing'));
});

test('visual quality degrades when screenshot paths do not exist', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-missing-screenshots-'));

  const result = await evaluateVisualQuality({
    expectedScreenshot: join(base, 'expected.png'),
    actualScreenshot: join(base, 'actual.png'),
    pageSpec: { layoutTree: { id: 'root', children: [] }, tokens: {} }
  });

  assert.equal(result.degraded, true);
  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.visual.screenshotMissing'));
});

test('visual quality degrades when screenshot paths are not PNG files', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-invalid-screenshots-'));
  const expectedScreenshot = join(base, 'expected.png');
  const actualScreenshot = join(base, 'actual.png');
  await writeFile(expectedScreenshot, 'not a png', 'utf8');
  await writeFile(actualScreenshot, 'also not a png', 'utf8');

  const result = await evaluateVisualQuality({
    expectedScreenshot,
    actualScreenshot,
    pageSpec: { layoutTree: { id: 'root', children: [] }, tokens: {} }
  });

  assert.equal(result.degraded, true);
  assert.equal(result.score < 1, true);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.visual.screenshotInvalid'));
});

test('evaluateIntegrationQuality writes report and repair plan artifacts', async () => {
  const fixture = await writeQualityFixture();
  const evaluationOutDir = join(fixture.base, 'quality-out');
  const packReportPath = join(fixture.outDir, 'pixelrosetta.quality-report.json');
  const packRepairPlanPath = join(fixture.outDir, 'pixelrosetta.quality-repair-plan.json');

  const result = await evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: evaluationOutDir,
    threshold: 0.85
  });

  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  const repairPlan = JSON.parse(await readFile(result.repairPlanFile, 'utf8'));

  assert.equal(report.schemaVersion, 'pixelrosetta.quality-report.v1');
  assert.equal(report.createdAt, new Date(0).toISOString());
  assert.equal(repairPlan.schemaVersion, 'pixelrosetta.quality-repair-plan.v1');
  assert.equal(repairPlan.createdAt, new Date(0).toISOString());
  assert.equal(typeof result.score, 'number');
  assert.equal(result.threshold, 0.85);
  assert.equal(typeof result.dimensions, 'object');
  assert.equal(result.reportFile, join(evaluationOutDir, 'pixelrosetta.quality-report.json'));
  assert.equal(result.repairPlanFile, join(evaluationOutDir, 'pixelrosetta.quality-repair-plan.json'));
  assert.ok(['pass', 'warn', 'fail'].includes(result.status));
  await assert.rejects(() => readFile(packReportPath, 'utf8'), /ENOENT/);
  await assert.rejects(() => readFile(packRepairPlanPath, 'utf8'), /ENOENT/);
});

test('evaluateIntegrationQuality includes advisory high-fidelity dimension', async () => {
  const fixture = await writeQualityFixture();
  const pageSpecFile = join(fixture.outDir, 'page-spec.json');
  const visualEvidenceFile = join(fixture.outDir, 'pixelrosetta.visual-evidence.json');
  await writeQualityArtifact(pageSpecFile, highFidelityPageSpec());
  await writeQualityArtifact(visualEvidenceFile, {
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
    visualEvidenceFile,
    outDir: join(fixture.base, 'quality')
  });

  assert.equal(result.dimensions.highFidelity.degraded, false);
  assert.ok(result.dimensions.highFidelity.diagnostics.some(
    (diagnostic) => diagnostic.code === 'quality.fidelity.visualRegionDrift'
  ));
  const report = JSON.parse(await readFile(result.reportFile, 'utf8'));
  assert.equal(report.dimensions.highFidelity.regions[1].nodeId, 'button-node');
});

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

test('evaluateIntegrationQuality degrades invalid optional Visual Evidence Protocol files', async () => {
  const fixture = await writeQualityFixture();
  const missingVisualEvidenceFile = join(fixture.base, 'missing-visual-evidence.json');

  const result = await evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    visualEvidenceFile: missingVisualEvidenceFile,
    outDir: join(fixture.base, 'quality-invalid-visual-evidence')
  });

  assert.equal(result.dimensions.visual.degraded, true);
  assert.ok(result.dimensions.visual.evidence.includes('visualEvidence.status.invalid'));
  assert.ok(result.dimensions.visual.diagnostics.some((diagnostic) => (
    diagnostic.code === 'quality.visualEvidence.invalidFile' &&
    diagnostic.path === missingVisualEvidenceFile
  )));
});

test('evaluateIntegrationQuality does not require outDir and skips artifact writes', async () => {
  const fixture = await writeQualityFixture();

  const result = await evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    threshold: 0.85
  });

  assert.equal(typeof result.score, 'number');
  assert.equal(result.threshold, 0.85);
  assert.equal(result.reportFile, null);
  assert.equal(result.repairPlanFile, null);
  assert.ok(['pass', 'warn', 'fail'].includes(result.status));
});

test('evaluateIntegrationQuality rejects invalid threshold values', async () => {
  const fixture = await writeQualityFixture();

  await assert.rejects(() => evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    threshold: Number.NaN
  }), /threshold/i);

  await assert.rejects(() => evaluateIntegrationQuality({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    threshold: 2
  }), /threshold/i);
});
