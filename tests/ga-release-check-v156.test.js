import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createGaCorpusReplayReceipt } from '../src/production/ga/corpus-replay-receipt.js';
import { runGaReleaseCheck } from '../src/production/ga/release-check.js';

const hash = (seed) => `sha256:${(seed % 16).toString(16).repeat(64)}`;
const oid = (character) => character.repeat(40);
const roles = ['current', 'preceding-1', 'preceding-2'];
const gates = ['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence'];

function replayReceipt() {
  return createGaCorpusReplayReceipt({
    derivationCommit: oid('a'), finalCommit: oid('b'), compatibilityMatrixHash: hash(1), finalStoreHash: hash(2),
    corpusReport: { schemaVersion: 'pixelrosetta.production-corpus-report.v1', status: 'pass', reportHash: hash(3), skipped: 0, summary: { passingRealFileCount: 51, passingArtboardCount: 434 }, mandatoryGates: gates.map((gate) => ({ gate, status: 'pass', skipped: 0 })), partitions: { public: { status: 'pass', caseCount: 1, skipped: 0 }, private: { status: 'pass', caseCount: 51, skipped: 0 }, expectedBlocked: { status: 'pass', caseCount: 2, skipped: 0 }, failure: { status: 'pass', caseCount: 1, skipped: 0 } } },
    securityReport: { schemaVersion: 'pixelrosetta.production-security-report.v1', status: 'pass', reportHash: hash(4), skipped: 0, attackCorpus: { caseCount: 16, skipped: 0 } },
    generatedAt: '2026-07-13T00:00:00.000Z'
  });
}

function readinessInput() {
  const derivationCommit = oid('a'); const finalCommit = oid('b');
  return {
    packageVersion: '15.6.0', derivationCommit, finalCommit, evidenceIndexHash: hash(5),
    compatibility: { status: 'pass', derivationCommit, evidenceIndexHash: hash(5), evidenceHash: hash(6), releaseLines: roles.map((supportRole) => ({ supportRole })) },
    corpus: { status: 'pass', passingRealFileCount: 51, passingArtboardCount: 434, skipped: 0, derivationCommit, evidenceHash: hash(7) },
    performance: { status: 'pass', finalCommit, evidenceHash: hash(8) }, e2e: { status: 'pass', finalCommit, evidenceHash: hash(9) }, security: { status: 'pass', skipped: 0, finalCommit, evidenceHash: hash(10) }, package: { status: 'pass', finalCommit, evidenceHash: hash(11) }, supplyChain: { status: 'pass', finalCommit, evidenceHash: hash(12) }, ci: { status: 'pass', skipped: 0, finalCommit, evidenceHash: hash(13) },
    replay: { status: 'pass', skipped: 0, publicApiMode: 'ordinary', derivationCommit, finalCommit, evidenceHash: replayReceipt().receiptHash }
  };
}

async function roots() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-release-check-'));
  const candidateRoot = join(root, 'candidate'); const evidenceRoot = join(root, 'evidence');
  await mkdir(candidateRoot); await mkdir(evidenceRoot);
  await writeFile(join(candidateRoot, 'pixelrosetta.tgz'), 'candidate');
  await writeFile(join(evidenceRoot, 'index.json'), '{}');
  return { candidateRoot, evidenceRoot };
}

test('runs readiness and publication preflight as one fail-closed check', async () => {
  const result = await runGaReleaseCheck({
    readinessInput: readinessInput(), replayReceipt: replayReceipt(), ...(await roots()),
    compatibilityMatrixHash: hash(1), generatedAt: '2026-07-13T00:00:00.000Z'
  });
  assert.equal(result.status, 'pass');
  assert.equal(result.releaseEligible, true);
  assert.equal(result.publicationState.status, 'pass');
});

test('does not inventory publication inputs when readiness is blocked', async () => {
  const input = readinessInput(); input.corpus.passingRealFileCount = 49;
  const result = await runGaReleaseCheck({ readinessInput: input, replayReceipt: replayReceipt(), candidateRoot: '/missing', evidenceRoot: '/missing', compatibilityMatrixHash: hash(1) });
  assert.equal(result.status, 'blocked');
  assert.equal(result.releaseEligible, false);
  assert.equal(result.publicationState, null);
});

test('release command exposes only read-only evidence and inventory inputs', async () => {
  const source = await readFile(new URL('../scripts/release-ga-check.mjs', import.meta.url), 'utf8');
  for (const flag of ['--input', '--replay-receipt', '--candidate-root', '--evidence-root', '--compatibility-matrix', '--out']) assert.match(source, new RegExp(flag));
  assert.doesNotMatch(source, /--compatibility-matrix-hash/);
  assert.match(source, /runGaReleaseCheck/);
  assert.doesNotMatch(source, /npm publish|git push|git tag|force|skip|bypass/i);
});
