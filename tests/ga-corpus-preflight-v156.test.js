import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { preflightGaCorpus } from '../src/production/ga/corpus-preflight.js';

const HASH = `sha256:${'a'.repeat(64)}`;

async function corpusFixture({ withEvidence = true, roles = ['current', 'preceding-1', 'preceding-2'] } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-preflight-'));
  await mkdir(join(root, 'cases'));
  await mkdir(join(root, 'evidence'));
  await mkdir(join(root, 'policies'));
  const cases = [];
  for (const [index, role] of roles.entries()) {
    const number = String(index + 1).padStart(4, '0');
    await writeFile(join(root, `cases/${number}.sketch`), `design-${number}`);
    await writeFile(join(root, `policies/${number}.json`), '{}');
    if (withEvidence) {
      await mkdir(join(root, `evidence/${number}`));
      await writeFile(join(root, `evidence/${number}/manifest.json`), '{}');
    }
    cases.push({
      caseId: `case-${number}`,
      fixtureKind: 'real',
      designPath: `cases/${number}.sketch`,
      nativeEvidencePath: `evidence/${number}`,
      policyPath: `policies/${number}.json`,
      artboardIds: [`artboard-${number}`],
      expectedStatus: 'pass',
      authorization: { status: 'authorized', recordSha256: HASH },
      deIdentification: { status: 'complete', recordSha256: HASH },
      support: { supportRole: role }
    });
  }
  const manifestFile = join(root, 'manifest.json');
  await writeFile(manifestFile, JSON.stringify({
    schemaVersion: 'pixelrosetta.production-corpus-manifest.v1',
    partition: 'private',
    cases
  }));
  return manifestFile;
}

test('passes only when every private case has bounded inputs and all support roles', async () => {
  const report = await preflightGaCorpus({ manifestFiles: [await corpusFixture()] });
  assert.equal(report.status, 'pass');
  assert.equal(report.summary.caseCount, 3);
  assert.equal(report.summary.nativeEvidenceReadyCount, 3);
  assert.deepEqual(report.summary.supportRoles, ['current', 'preceding-1', 'preceding-2']);
  assert.deepEqual(report.diagnostics, []);
  assert.equal(JSON.stringify(report).includes(tmpdir()), false);
});

test('blocks before gate execution when native evidence or a support role is missing', async () => {
  let executed = false;
  const report = await preflightGaCorpus({
    manifestFiles: [await corpusFixture({ withEvidence: false, roles: ['current', 'preceding-1'] })],
    onReady: async () => { executed = true; }
  });
  assert.equal(report.status, 'blocked');
  assert.equal(executed, false);
  assert.ok(report.diagnostics.some(({ code }) => code === 'production.ga.corpus.nativeEvidenceUnavailable'));
  assert.ok(report.diagnostics.some(({ code }) => code === 'production.ga.corpus.supportRoleMissing'));
});
