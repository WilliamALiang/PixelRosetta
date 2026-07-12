import { link, mkdtemp, open, readFile, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { assertSafePath, readJsonArtifact, stableJson } from '../codegen/artifacts.js';
import { validateDeliveryJob } from './contracts.js';
import { createProductionDiagnostic } from './diagnostics.js';
import { claimStage, createGenesisAuthority, publishTransition, reconstructJobFromTransitions, requireStageClaimForCommit } from './job-store-core.js';

export async function writeProductionArtifact(filePath, value) {
  const parent = await assertSafePath(dirname(filePath), 'production artifact parent', { leafType: 'directory' });
  const safeFilePath = await assertSafePath(filePath, 'production artifact', { mustExist: false, allowMissingLeaf: true, leafType: 'file' });
  const temporaryRoot = await mkdtemp(join(parent, `.${basename(safeFilePath)}.tmp-`));
  const temporaryFile = join(temporaryRoot, 'artifact');
  let handle;
  try {
    handle = await open(temporaryFile, 'wx', 0o600);
    await handle.writeFile(`${stableJson(value)}\n`, 'utf8');
    await handle.sync(); await handle.close(); handle = null;
    await assertSafePath(parent, 'production artifact parent', { leafType: 'directory' });
    await assertSafePath(safeFilePath, 'production artifact', { mustExist: false, allowMissingLeaf: true, leafType: 'file' });
    await rename(temporaryFile, safeFilePath);
    const parentHandle = await open(parent, 'r');
    try { await parentHandle.sync(); } finally { await parentHandle.close(); }
    return safeFilePath;
  } finally {
    if (handle) await handle.close().catch(() => {});
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

export async function writeDeliveryJob(jobFile, job) {
  const validation = validateDeliveryJob(job);
  if (!validation.valid) throw new Error(validation.diagnostics.map((entry) => `${entry.code}: ${entry.message}`).join('; '));
  const authoritative = await createGenesisAuthority(jobFile, job);
  await writeProductionArtifact(jobFile, authoritative);
  return authoritative;
}
export async function readDeliveryJob(jobFile) {
  const job = await reconstructJobFromTransitions(jobFile);
  const snapshot = await readJsonArtifact(jobFile, 'delivery job', { mustExist: false }).catch(() => null);
  if (stableJson(snapshot) !== stableJson(job)) await writeProductionArtifact(jobFile, job);
  return job;
}
export async function commitDeliveryJobTransition({ jobFile, job, claim, transition, ...unknown }) {
  if (Object.keys(unknown).length) throw new TypeError(`Unsupported commit fields: ${Object.keys(unknown).join(', ')}`);
  requireStageClaimForCommit({ claim, jobFile, job, transition });
  const committed = await publishTransition({ jobFile, currentJob: job, transition });
  await writeProductionArtifact(jobFile, committed);
  return committed;
}
export function claimDeliveryJobStage({ jobFile, job, stageId, ...unknown }) {
  if (Object.keys(unknown).length) throw new TypeError(`Unsupported claim fields: ${Object.keys(unknown).join(', ')}`);
  return claimStage({ jobFile, job, stageId });
}

function mismatchDiagnostic(kind, name, expected, observed) {
  return createProductionDiagnostic({ code: 'production.job.checkpointHashMismatch', severity: 'block', sourceLayerIds: [], evidenceRefs: [], owner: 'input', retryable: false, message: `${kind} hash ${name} changed from ${expected ?? 'missing'} to ${observed ?? 'missing'}.`, remediation: { action: 'retry-delivery', requiredInputs: ['unchanged production inputs and artifacts'] }, hashKind: kind, hashName: name, expectedHash: expected ?? null, observedHash: observed ?? null });
}
function compareHashSet(kind, expected = {}, observed = {}) {
  return [...new Set([...Object.keys(expected), ...Object.keys(observed)])].sort().filter((name) => expected[name] !== observed[name]).map((name) => mismatchDiagnostic(kind, name, expected[name], observed[name]));
}
export function validateDeliveryCheckpoint(job, { inputHashSet = {}, artifactHashSet = {}, policyHash = null } = {}) {
  const checkpoint = job.transitions.at(-1);
  const diagnostics = [...compareHashSet('input', checkpoint.inputHashSet, inputHashSet), ...compareHashSet('artifact', checkpoint.artifactHashSet, artifactHashSet)];
  if (checkpoint.policyHash !== policyHash) diagnostics.push(mismatchDiagnostic('policy', 'policy', checkpoint.policyHash, policyHash));
  return { valid: diagnostics.length === 0, diagnostics };
}
export async function loadResumableDeliveryJob(jobFile, observedHashes) {
  const job = await readDeliveryJob(jobFile);
  return { job, ...validateDeliveryCheckpoint(job, observedHashes) };
}
