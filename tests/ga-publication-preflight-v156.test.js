import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createGaCorpusReplayReceipt } from '../src/production/ga/corpus-replay-receipt.js';
import { preflightGaPublication, verifyGaPublicationState } from '../src/production/ga/publication-preflight.js';

const hash = (seed) => `sha256:${(seed % 16).toString(16).repeat(64)}`;
const oid = (character) => character.repeat(40);
const gates = ['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence'];

function replay() {
  return createGaCorpusReplayReceipt({
    derivationCommit: oid('a'), finalCommit: oid('b'), compatibilityMatrixHash: hash(1), finalStoreHash: hash(2),
    corpusReport: {
      schemaVersion: 'pixelrosetta.production-corpus-report.v1', status: 'pass', reportHash: hash(3), skipped: 0,
      summary: { passingRealFileCount: 51, passingArtboardCount: 434 },
      mandatoryGates: gates.map((gate) => ({ gate, status: 'pass', skipped: 0 })),
      partitions: { public: { status: 'pass', caseCount: 1, skipped: 0 }, private: { status: 'pass', caseCount: 51, skipped: 0 }, expectedBlocked: { status: 'pass', caseCount: 2, skipped: 0 }, failure: { status: 'pass', caseCount: 1, skipped: 0 } }
    },
    securityReport: { schemaVersion: 'pixelrosetta.production-security-report.v1', status: 'pass', reportHash: hash(4), skipped: 0, attackCorpus: { caseCount: 16, skipped: 0 } },
    generatedAt: '2026-07-13T00:00:00.000Z'
  });
}

async function roots() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-ga-publication-'));
  const candidateRoot = join(root, 'candidate');
  const evidenceRoot = join(root, 'evidence');
  await mkdir(candidateRoot);
  await mkdir(evidenceRoot);
  await writeFile(join(candidateRoot, 'pixelrosetta.tgz'), 'candidate');
  await writeFile(join(evidenceRoot, 'readiness.json'), '{}');
  return { candidateRoot, evidenceRoot };
}

test('creates a read-only publication state bound to exact safe-tree inventories', async () => {
  const paths = await roots();
  const state = await preflightGaPublication({
    ...paths,
    readiness: { schemaVersion: 'pixelrosetta.ga-readiness.v1', status: 'pass', releaseEligible: true, derivationCommit: oid('a'), finalCommit: oid('b') },
    replayReceipt: replay(),
    compatibilityMatrixHash: hash(1),
    generatedAt: '2026-07-13T00:00:00.000Z'
  });
  assert.equal(state.status, 'pass');
  assert.equal(state.inventories.candidate.fileCount, 1);
  assert.equal(state.inventories.evidence.fileCount, 1);
  assert.equal(verifyGaPublicationState(state).valid, true);
  assert.equal(JSON.stringify(state).includes(paths.candidateRoot), false);
});

test('rejects readiness/replay identity drift and unsafe inventory changes', async () => {
  const paths = await roots();
  await assert.rejects(preflightGaPublication({
    ...paths,
    readiness: { status: 'pass', releaseEligible: true, derivationCommit: oid('a'), finalCommit: oid('c') },
    replayReceipt: replay(), compatibilityMatrixHash: hash(1), generatedAt: '2026-07-13T00:00:00.000Z'
  }));
  const state = await preflightGaPublication({
    ...paths,
    readiness: { status: 'pass', releaseEligible: true, derivationCommit: oid('a'), finalCommit: oid('b') },
    replayReceipt: replay(), compatibilityMatrixHash: hash(1), generatedAt: '2026-07-13T00:00:00.000Z'
  });
  await writeFile(join(paths.candidateRoot, 'extra'), 'drift');
  assert.equal(verifyGaPublicationState({ ...state, inventories: { ...state.inventories, candidate: { ...state.inventories.candidate, fileCount: 2 } } }).valid, false);
});
