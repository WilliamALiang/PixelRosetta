import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  QUALITY_DEFAULT_THRESHOLD,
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

test('project integration quality blocks unsafe install, execution, delete, and deep selector suggestions', async () => {
  const fixture = await writeQualityFixture();
  const plan = JSON.parse(await readFile(fixture.planFile, 'utf8'));
  plan.actions.push(
    {
      id: 'action.install',
      kind: 'note',
      supported: false,
      operation: 'advisory',
      evidence: ['Run pnpm install before continuing']
    },
    {
      id: 'action.exec',
      kind: 'note',
      supported: false,
      operation: 'advisory',
      evidence: ['Use exec("vite build") to validate output']
    },
    {
      id: 'action.deep-selector',
      kind: 'shared-style-override',
      supported: true,
      operation: 'write-file',
      targetPath: 'src/styles/override.css',
      contentFile: 'patches/override.css',
      content: '.foo :deep(.bar) { color: red; }'
    },
    {
      id: 'action.delete',
      kind: 'delete-file',
      supported: false,
      operation: 'delete-file',
      targetPath: 'src/old.ts'
    }
  );
  await writeFile(fixture.planFile, JSON.stringify(plan, null, 2), 'utf8');

  const evidence = await loadQualityEvidence({
    planFile: fixture.planFile,
    projectRoot: fixture.projectRoot,
    outDir: fixture.outDir
  });

  const result = await evaluateProjectIntegration(evidence);

  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.projectExecutionSuggested'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.deepSelectorSuggested'));
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'quality.project.destructiveDeleteSuggested'));
});
