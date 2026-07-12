import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createGaCorpusReplayReceipt, verifyGaCorpusReplayReceipt } from '../src/production/ga/corpus-replay-receipt.js';

const hash = (seed) => `sha256:${(seed % 16).toString(16).repeat(64)}`;
const oid = (character) => character.repeat(40);
const gates = ['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence'];

function input() {
  return {
    derivationCommit: oid('a'),
    finalCommit: oid('b'),
    compatibilityMatrixHash: hash(1),
    finalStoreHash: hash(2),
    corpusReport: {
      schemaVersion: 'pixelrosetta.production-corpus-report.v1',
      status: 'pass',
      reportHash: hash(3),
      skipped: 0,
      summary: { passingRealFileCount: 51, passingArtboardCount: 434 },
      mandatoryGates: gates.map((gate) => ({ gate, status: 'pass', skipped: 0 })),
      partitions: {
        public: { status: 'pass', caseCount: 1, skipped: 0 },
        private: { status: 'pass', caseCount: 51, skipped: 0 },
        expectedBlocked: { status: 'pass', caseCount: 2, skipped: 0 },
        failure: { status: 'pass', caseCount: 1, skipped: 0 }
      },
      privatePath: '/secret/design.sketch'
    },
    securityReport: {
      schemaVersion: 'pixelrosetta.production-security-report.v1',
      status: 'pass',
      reportHash: hash(4),
      skipped: 0,
      attackCorpus: { caseCount: 16, skipped: 0 }
    },
    generatedAt: '2026-07-13T00:00:00.000Z'
  };
}

test('creates a privacy-safe A/B-bound Phase B replay receipt', () => {
  const receipt = createGaCorpusReplayReceipt(input());
  assert.equal(receipt.status, 'pass');
  assert.equal(receipt.derivationCommit, oid('a'));
  assert.equal(receipt.finalCommit, oid('b'));
  assert.equal(receipt.summary.passingRealFileCount, 51);
  assert.equal(receipt.summary.passingArtboardCount, 434);
  assert.match(receipt.receiptHash, /^sha256:[a-f0-9]{64}$/);
  assert.equal(verifyGaCorpusReplayReceipt(receipt).valid, true);
  for (const secret of ['/secret', '.sketch', 'privatePath']) assert.equal(JSON.stringify(receipt).includes(secret), false);
});

test('blocks insufficient counts, missing gates, skips, and empty required partitions', () => {
  const mutations = [
    (value) => { value.corpusReport.summary.passingRealFileCount = 49; },
    (value) => { value.corpusReport.summary.passingArtboardCount = 199; },
    (value) => { value.corpusReport.mandatoryGates.pop(); },
    (value) => { value.corpusReport.mandatoryGates[0].skipped = 1; },
    (value) => { value.corpusReport.partitions.expectedBlocked.caseCount = 0; },
    (value) => { value.corpusReport.partitions.failure.status = 'blocked'; },
    (value) => { value.securityReport.attackCorpus.skipped = 1; }
  ];
  for (const mutate of mutations) {
    const changed = input();
    mutate(changed);
    assert.throws(() => createGaCorpusReplayReceipt(changed));
  }
});

test('detects receipt identity or summary tampering', () => {
  const receipt = createGaCorpusReplayReceipt(input());
  assert.equal(verifyGaCorpusReplayReceipt({ ...receipt, finalCommit: oid('c') }).valid, false);
  assert.equal(verifyGaCorpusReplayReceipt({ ...receipt, summary: { ...receipt.summary, passingArtboardCount: 999 } }).valid, false);
  assert.equal(verifyGaCorpusReplayReceipt({ ...receipt, receiptHash: hash(9) }).valid, false);
});
