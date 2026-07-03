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

test('quality artifact writer rejects symlinked artifact path', async () => {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'pixelrosetta-quality-artifact-'));
  const outDir = await prepareQualityOutDir(join(base, 'safe-out'));
  const externalFile = join(base, 'external.json');
  const linkedArtifact = join(outDir, 'linked.json');

  await writeFile(externalFile, '{}\n', 'utf8');
  await symlink(externalFile, linkedArtifact);

  await assert.rejects(() => writeJsonArtifact(linkedArtifact, { ok: true }), /artifact uses symlink/);
});
