import { evaluateGaReadiness } from './readiness.js';
import { preflightGaPublication } from './publication-preflight.js';
import { verifyGaCorpusReplayReceipt } from './corpus-replay-receipt.js';

export async function runGaReleaseCheck(input = {}) {
  const readiness = evaluateGaReadiness(input.readinessInput);
  if (!readiness.releaseEligible) {
    return { schemaVersion: 'pixelrosetta.ga-release-check.v1', status: 'blocked', releaseEligible: false, readiness, publicationState: null };
  }
  if (!verifyGaCorpusReplayReceipt(input.replayReceipt).valid || input.readinessInput?.replay?.evidenceHash !== input.replayReceipt.receiptHash) {
    return {
      schemaVersion: 'pixelrosetta.ga-release-check.v1', status: 'blocked', releaseEligible: false,
      readiness: { ...readiness, status: 'blocked', releaseEligible: false, diagnostics: [...readiness.diagnostics, { code: 'production.ga.replay.receiptMismatch', severity: 'block' }] },
      publicationState: null
    };
  }
  const publicationState = await preflightGaPublication({
    readiness,
    replayReceipt: input.replayReceipt,
    candidateRoot: input.candidateRoot,
    evidenceRoot: input.evidenceRoot,
    compatibilityMatrixHash: input.compatibilityMatrixHash,
    generatedAt: input.generatedAt
  });
  return { schemaVersion: 'pixelrosetta.ga-release-check.v1', status: 'pass', releaseEligible: true, readiness, publicationState };
}
