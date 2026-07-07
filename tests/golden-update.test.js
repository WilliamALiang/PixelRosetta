import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const scriptPath = new URL('../scripts/update-goldens.mjs', import.meta.url);

test('update-goldens writes a deterministic report for screenshot updates or browser skips', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-goldens-'));
  const manifestPath = join(outDir, 'manifest.json');
  const reportPath = join(outDir, 'golden-update-report.json');
  await writeFile(manifestPath, JSON.stringify({
    schemaVersion: 'pixelrosetta-evaluation-1.0.0',
    goldenPolicy: {
      browserChannel: 'chromium-or-local-chrome',
      viewport: { width: 390, height: 844 },
      threshold: 0.01
    },
    fixtures: [
      {
        id: 'typography-rich-text',
        archiveFactory: 'sketchArchiveWithRichTextRuns',
        referenceScreenshot: 'goldens/typography-rich-text.png',
        expected: { importer: 'sketch', minAssetCount: 0, sourceLayerIds: ['artboard-home'] }
      }
    ]
  }, null, 2), 'utf8');

  const result = spawnSync(process.execPath, [
    scriptPath.pathname,
    '--manifest',
    manifestPath,
    '--out',
    outDir,
    '--report',
    reportPath,
    '--accept-browser-unavailable'
  ], { encoding: 'utf8' });

  if (result.status !== 0) {
    assert.fail(JSON.stringify({
      status: result.status,
      signal: result.signal,
      error: result.error?.message,
      stdout: result.stdout,
      stderr: result.stderr
    }, null, 2));
  }
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.equal(report.ok, true);
  if (report.updated.length > 0) {
    assert.equal(report.updated.length, 1);
    assert.equal(report.updated[0].id, 'typography-rich-text');
    assert.equal(report.skipped.length, 0);
    const pngBytes = await readFile(report.updated[0].path);
    assert.deepEqual([...pngBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    return;
  }

  assert.equal(report.skipped[0].id, 'typography-rich-text');
  assert.ok(['visual.browserUnavailable', 'visual.playwrightMissing'].includes(report.skipped[0].code));
});
