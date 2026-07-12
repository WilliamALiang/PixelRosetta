import { createHash } from 'node:crypto';

const HASH = /^sha256:[0-9a-f]{64}$/;
const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const GATES = Object.freeze(['build', 'determinism', 'visual', 'responsive', 'accessibility', 'evidence']);
const RECEIPT_KEYS = Object.freeze(['schemaVersion', 'status', 'derivationCommit', 'finalCommit', 'compatibilityMatrixHash', 'finalStoreHash', 'reports', 'summary', 'mandatoryGates', 'partitions', 'generatedAt', 'receiptHash']);

function sha256(value) {
  return `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
}

function assertIdentity(input) {
  if (!OID.test(input.derivationCommit ?? '') || !OID.test(input.finalCommit ?? '') || input.derivationCommit === input.finalCommit) throw new Error('Phase B replay commit identity is invalid');
  if (!HASH.test(input.compatibilityMatrixHash ?? '') || !HASH.test(input.finalStoreHash ?? '')) throw new Error('Phase B replay dependency identity is invalid');
  if (typeof input.generatedAt !== 'string' || Number.isNaN(Date.parse(input.generatedAt))) throw new Error('Phase B replay generatedAt is invalid');
}

function assertCorpus(report) {
  if (report?.schemaVersion !== 'pixelrosetta.production-corpus-report.v1' || report.status !== 'pass' || report.skipped !== 0 || !HASH.test(report.reportHash ?? '')) throw new Error('Phase B corpus report is invalid');
  if (report.summary?.passingRealFileCount < 50 || report.summary?.passingArtboardCount < 200) throw new Error('Phase B corpus minimum is not met');
  if (!Array.isArray(report.mandatoryGates) || report.mandatoryGates.length !== GATES.length) throw new Error('Phase B mandatory gates are incomplete');
  for (const gate of GATES) {
    const rows = report.mandatoryGates.filter((row) => row.gate === gate);
    if (rows.length !== 1 || rows[0].status !== 'pass' || rows[0].skipped !== 0) throw new Error(`Phase B gate is incomplete: ${gate}`);
  }
  const partitions = report.partitions ?? {};
  for (const name of ['expectedBlocked', 'failure']) {
    if (partitions[name]?.status !== 'pass' || partitions[name]?.skipped !== 0 || partitions[name]?.caseCount < 1) throw new Error(`Phase B required partition is incomplete: ${name}`);
  }
  if ((partitions.public?.caseCount ?? 0) + (partitions.private?.caseCount ?? 0) < 1) throw new Error('Phase B real corpus partitions are empty');
}

function assertSecurity(report) {
  if (report?.schemaVersion !== 'pixelrosetta.production-security-report.v1' || report.status !== 'pass' || report.skipped !== 0 || !HASH.test(report.reportHash ?? '') || report.attackCorpus?.caseCount < 1 || report.attackCorpus?.skipped !== 0) throw new Error('Phase B security report is invalid');
}

function coreReceipt(input) {
  return {
    schemaVersion: 'pixelrosetta.phase-b-corpus-replay-receipt.v1',
    status: 'pass',
    derivationCommit: input.derivationCommit,
    finalCommit: input.finalCommit,
    compatibilityMatrixHash: input.compatibilityMatrixHash,
    finalStoreHash: input.finalStoreHash,
    reports: { corpus: input.corpusReport.reportHash, security: input.securityReport.reportHash },
    summary: {
      passingRealFileCount: input.corpusReport.summary.passingRealFileCount,
      passingArtboardCount: input.corpusReport.summary.passingArtboardCount,
      attackCaseCount: input.securityReport.attackCorpus.caseCount,
      skipped: 0
    },
    mandatoryGates: [...GATES],
    partitions: Object.fromEntries(['public', 'private', 'expectedBlocked', 'failure'].map((name) => [name, {
      status: input.corpusReport.partitions?.[name]?.status ?? 'blocked',
      caseCount: input.corpusReport.partitions?.[name]?.caseCount ?? 0,
      skipped: input.corpusReport.partitions?.[name]?.skipped ?? 0
    }])),
    generatedAt: input.generatedAt
  };
}

export function createGaCorpusReplayReceipt(input = {}) {
  assertIdentity(input);
  assertCorpus(input.corpusReport);
  assertSecurity(input.securityReport);
  const core = coreReceipt(input);
  return { ...core, receiptHash: sha256(core) };
}

export function verifyGaCorpusReplayReceipt(receipt) {
  try {
    if (!receipt || Object.keys(receipt).sort().join('\0') !== [...RECEIPT_KEYS].sort().join('\0')) return { valid: false };
    const { receiptHash, ...core } = receipt;
    const valid = receipt.schemaVersion === 'pixelrosetta.phase-b-corpus-replay-receipt.v1' && receipt.status === 'pass' && HASH.test(receiptHash ?? '') && receiptHash === sha256(core) && OID.test(receipt.derivationCommit ?? '') && OID.test(receipt.finalCommit ?? '') && receipt.derivationCommit !== receipt.finalCommit && HASH.test(receipt.compatibilityMatrixHash ?? '') && HASH.test(receipt.finalStoreHash ?? '') && HASH.test(receipt.reports?.corpus ?? '') && HASH.test(receipt.reports?.security ?? '') && receipt.summary?.passingRealFileCount >= 50 && receipt.summary?.passingArtboardCount >= 200 && receipt.summary?.skipped === 0 && JSON.stringify(receipt.mandatoryGates) === JSON.stringify(GATES);
    return { valid };
  } catch {
    return { valid: false };
  }
}
