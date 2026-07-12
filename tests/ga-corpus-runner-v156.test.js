import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { runGaCorpus } from '../src/production/ga/corpus-runner.js';

const HASH = `sha256:${'a'.repeat(64)}`;
const GATES = ['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence'];

async function fixture({ ready = true } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-runner-'));
  await mkdir(join(root, 'cases'));
  await mkdir(join(root, 'evidence'));
  await writeFile(join(root, 'policy.json'), '{}');
  const roles = ['current', 'preceding-1', 'preceding-2'];
  const cases = [];
  for (const [index, role] of roles.entries()) {
    const id = String(index + 1).padStart(4, '0');
    await writeFile(join(root, `cases/${id}.sketch`), `design-${id}`);
    if (ready) {
      await mkdir(join(root, `evidence/${id}`));
      await writeFile(join(root, `evidence/${id}/manifest.json`), '{}');
    }
    cases.push({
      caseId: `case-${id}`,
      fixtureKind: 'real',
      designPath: `cases/${id}.sketch`,
      nativeEvidencePath: `evidence/${id}`,
      policyPath: 'policy.json',
      artboardIds: [`artboard-${id}`],
      expectedStatus: 'pass',
      authorization: { status: 'authorized', recordSha256: HASH },
      deIdentification: { status: 'complete', recordSha256: HASH },
      support: { supportRole: role }
    });
  }
  const manifestFile = join(root, 'manifest.json');
  await writeFile(manifestFile, JSON.stringify({ schemaVersion: 'pixelrosetta.production-corpus-manifest.v1', partition: 'private', cases }));
  return manifestFile;
}

test('runs controlled corpus cases only after preflight passes', async () => {
  const calls = [];
  const report = await runGaCorpus({
    manifestFiles: [await fixture()],
    generatedAt: '2026-07-13T00:00:00.000Z',
    executeCase: async ({ caseId, artboardIds }) => {
      calls.push(caseId);
      return {
        status: 'pass',
        observedFormat: { appVersion: '2026.2', documentVersion: 1, compatibilityVersion: 1 },
        artboardGateReports: artboardIds.map((artboardId) => ({
          artboardId,
          gateReports: GATES.map((gate) => ({ gate, status: 'pass', skipped: 0, reportHash: HASH }))
        }))
      };
    }
  });
  assert.equal(report.status, 'pass');
  assert.equal(report.summary.passingRealFileCount, 3);
  assert.deepEqual(calls.sort(), ['case-0001', 'case-0002', 'case-0003']);
});

test('does not invoke executor when preflight is blocked', async () => {
  let calls = 0;
  const report = await runGaCorpus({
    manifestFiles: [await fixture({ ready: false })],
    executeCase: async () => { calls += 1; throw new Error('must not run'); }
  });
  assert.equal(report.status, 'blocked');
  assert.equal(report.schemaVersion, 'pixelrosetta.ga-corpus-preflight.v1');
  assert.equal(calls, 0);
});

test('rejects a missing controlled executor after a passing preflight', async () => {
  await assert.rejects(
    runGaCorpus({ manifestFiles: [await fixture()] }),
    /controlled GA corpus executor is required/
  );
});
