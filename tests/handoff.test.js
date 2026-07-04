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
  assert.ok(evidence.diagnostics.some((diagnostic) => diagnostic.code === 'visual.diffReportInvalid'));
});
