import { createHash } from 'node:crypto';

import { snapshotSafeTree } from '../release/safe-tree.js';
import { verifyGaCorpusReplayReceipt } from './corpus-replay-receipt.js';

const HASH = /^sha256:[0-9a-f]{64}$/;
const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const KEYS = Object.freeze(['schemaVersion', 'status', 'derivationCommit', 'finalCommit', 'compatibilityMatrixHash', 'replayReceiptHash', 'inventories', 'generatedAt', 'stateHash']);

function hash(value) {
  return `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
}

function inventory(snapshot) {
  if (!snapshot?.files?.length || !HASH.test(snapshot.treeHash ?? '')) throw new Error('GA publication inventory is empty or invalid');
  return { fileCount: snapshot.files.length, byteLength: snapshot.files.reduce((sum, file) => sum + file.byteLength, 0), treeHash: snapshot.treeHash };
}

function coreState(input, candidate, evidence) {
  return {
    schemaVersion: 'pixelrosetta.ga-publication-state.v1',
    status: 'pass',
    derivationCommit: input.readiness.derivationCommit,
    finalCommit: input.readiness.finalCommit,
    compatibilityMatrixHash: input.compatibilityMatrixHash,
    replayReceiptHash: input.replayReceipt.receiptHash,
    inventories: { candidate, evidence },
    generatedAt: input.generatedAt
  };
}

export async function preflightGaPublication(input = {}) {
  if (input.readiness?.status !== 'pass' || input.readiness?.releaseEligible !== true) throw new Error('GA publication readiness is not passing');
  if (!OID.test(input.readiness.derivationCommit ?? '') || !OID.test(input.readiness.finalCommit ?? '') || input.readiness.derivationCommit === input.readiness.finalCommit) throw new Error('GA publication commit identity is invalid');
  if (!verifyGaCorpusReplayReceipt(input.replayReceipt).valid) throw new Error('GA publication replay receipt is invalid');
  if (input.replayReceipt.derivationCommit !== input.readiness.derivationCommit || input.replayReceipt.finalCommit !== input.readiness.finalCommit) throw new Error('GA publication readiness/replay identity mismatch');
  if (!HASH.test(input.compatibilityMatrixHash ?? '') || input.compatibilityMatrixHash !== input.replayReceipt.compatibilityMatrixHash) throw new Error('GA publication compatibility identity mismatch');
  if (typeof input.generatedAt !== 'string' || Number.isNaN(Date.parse(input.generatedAt))) throw new Error('GA publication generatedAt is invalid');
  const [candidateTree, evidenceTree] = await Promise.all([snapshotSafeTree(input.candidateRoot), snapshotSafeTree(input.evidenceRoot)]);
  const core = coreState(input, inventory(candidateTree), inventory(evidenceTree));
  return { ...core, stateHash: hash(core) };
}

export function verifyGaPublicationState(state) {
  try {
    if (!state || Object.keys(state).sort().join('\0') !== [...KEYS].sort().join('\0')) return { valid: false };
    const { stateHash, ...core } = state;
    const inventories = state.inventories;
    const validInventory = ['candidate', 'evidence'].every((name) => inventories?.[name]?.fileCount > 0 && inventories[name].byteLength > 0 && HASH.test(inventories[name].treeHash ?? ''));
    return { valid: state.schemaVersion === 'pixelrosetta.ga-publication-state.v1' && state.status === 'pass' && OID.test(state.derivationCommit ?? '') && OID.test(state.finalCommit ?? '') && state.derivationCommit !== state.finalCommit && HASH.test(state.compatibilityMatrixHash ?? '') && HASH.test(state.replayReceiptHash ?? '') && validInventory && HASH.test(stateHash ?? '') && stateHash === hash(core) };
  } catch {
    return { valid: false };
  }
}
