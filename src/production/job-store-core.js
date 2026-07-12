import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, link, readFile, readdir, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { hashJson, stableJson } from '../codegen/artifacts.js';
import { appendDeliveryJobTransition } from './job.js';
import { validateDeliveryJob } from './contracts.js';
import { observeProcessIdentity, readCurrentProcessIdentity } from './process-identity.js';

export const DELIVERY_JOB_TRANSITION_COMMIT_SCHEMA_VERSION = 'pixelrosetta.delivery-job-transition-commit.v1';
const GENESIS_HEAD = `sha256:${'0'.repeat(64)}`;
const STORE_HEADS = new WeakMap();
const STAGE_CLAIMS = new WeakMap();
const ACTIVE_TRANSITION_TEMPS = new Set();
const STAGE_IDS = new Set(['input-verification', 'native-evidence', 'fact-ledger', 'ui-generation', 'build-gate', 'visual-gate', 'responsive-gate', 'accessibility-gate', 'sealing']);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
function brandJob(job, storeHead) {
  const branded = deepFreeze(structuredClone(job));
  STORE_HEADS.set(branded, Object.freeze(storeHead));
  return branded;
}
function requireStoreHead(job, jobFile) {
  const head = STORE_HEADS.get(job);
  if (!head || head.jobFile !== jobFile) {
    const error = new TypeError('A live job-store snapshot is required.');
    error.code = 'production.input.jobStoreHeadInvalid';
    throw error;
  }
  return head;
}
export function storeHeadForTest(job) { return STORE_HEADS.get(job) ?? null; }
export function stageClaimForTest(claim) { return STAGE_CLAIMS.get(claim) ?? null; }
export function evaluateStageOwnerForTakeover(owner, observation) {
  if (observation?.status === 'absent') return { status: 'takeover-allowed', reason: 'owner-absent' };
  if (observation?.status !== 'measured' || !observation.identity) return { status: 'blocked', reason: 'owner-identity-unavailable' };
  const same = observation.identity.pid === owner.pid && observation.identity.bootFingerprint === owner.bootFingerprint && observation.identity.processStartFingerprint === owner.processStartFingerprint;
  return same ? { status: 'live', reason: 'owner-still-running' } : { status: 'takeover-allowed', reason: 'owner-identity-changed' };
}

export function requireStageClaimForCommit({ claim, jobFile, job, transition }) {
  const claimHead = STAGE_CLAIMS.get(claim);
  const jobHead = requireStoreHead(job, jobFile);
  const expectedStage = new Map([
    ['input-verified', 'input-verification'], ['evidence-verified', 'native-evidence'],
    ['fact-ledger-complete', 'fact-ledger'], ['ui-generated', 'ui-generation'],
    ['build-passed', 'build-gate'], ['visual-passed', 'visual-gate'],
    ['responsive-passed', 'responsive-gate'], ['accessibility-passed', 'accessibility-gate'],
    ['sealed', 'sealing']
  ]).get(transition?.nextState);
  if (!claimHead || claimHead.jobFile !== jobFile || claimHead.expectedHeadHash !== jobHead.headHash || claimHead.stageId !== expectedStage) {
    const error = new TypeError('A live stage claim bound to the current job head is required.');
    error.code = 'production.input.stageClaimInvalid';
    throw error;
  }
  return claimHead;
}
function transitionDirectory(jobFile) { return join(dirname(jobFile), '.delivery-job-transitions'); }
function canonicalName(sequence, expectedHeadHash) { return `${String(sequence).padStart(20, '0')}-${expectedHeadHash.slice(7)}.json`; }
function recordFor({ jobId, sequence, expectedHeadHash, transition }) {
  const transitionHash = hashJson(transition);
  const base = { schemaVersion: DELIVERY_JOB_TRANSITION_COMMIT_SCHEMA_VERSION, jobId, sequence, expectedHeadHash, transitionHash };
  return { ...base, transition, nextHeadHash: hashJson(base) };
}
function conflict() { const error = new Error('Concurrent delivery-job transition conflicts with the winner.'); error.code = 'production.job.concurrentTransitionConflict'; return error; }

async function fsyncDirectory(path) { const handle = await open(path, 'r'); try { await handle.sync(); } finally { await handle.close(); } }
function transitionStoreUnsafe(message) { const error = new Error(`production.job.transitionStoreUnsafe: ${message}`); error.code = 'production.job.transitionStoreUnsafe'; return error; }
function sameStat(left, right) { return ['dev', 'ino', 'size', 'mtimeMs', 'nlink'].every((name) => left[name] === right[name]); }
async function stableReadCanonical(directory, name, temporaryDirectories) {
  const path = join(directory, name);
  const before = await lstat(path);
  if (!before.isFile() || before.isSymbolicLink() || (before.mode & 0o777) !== 0o600 || (typeof process.getuid === 'function' && before.uid !== process.getuid())) throw transitionStoreUnsafe(`unsafe canonical commit ${name}`);
  if (before.nlink !== 1) {
    if (before.nlink !== 2) throw transitionStoreUnsafe(`unexpected link count for ${name}`);
    const matches = [];
    for (const directoryName of temporaryDirectories) {
      const info = await lstat(join(directory, directoryName, 'record')).catch(() => null);
      if (info?.isFile() && info.dev === before.dev && info.ino === before.ino && (info.mode & 0o777) === 0o600 && info.uid === before.uid) matches.push(info);
    }
    if (matches.length !== 1) throw transitionStoreUnsafe(`unexplained hard link for ${name}`);
  }
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const opened = await handle.stat();
    if (!sameStat(before, opened)) throw transitionStoreUnsafe(`canonical commit changed while opening ${name}`);
    const bytes = await handle.readFile('utf8');
    const afterHandle = await handle.stat(); const afterPath = await lstat(path);
    if (!sameStat(opened, afterHandle) || !sameStat(afterHandle, afterPath)) throw transitionStoreUnsafe(`canonical commit changed while reading ${name}`);
    return bytes;
  } finally { await handle.close(); }
}
async function publishRecord(jobFile, record) {
  const directory = transitionDirectory(jobFile); await mkdir(directory, { recursive: true, mode: 0o700 });
  const canonical = join(directory, canonicalName(record.sequence, record.expectedHeadHash));
  const bytes = `${stableJson(record)}\n`;
  const temporaryRoot = await mkdtemp(join(directory, '.commit-tmp-')); const temporary = join(temporaryRoot, 'record');
  ACTIVE_TRANSITION_TEMPS.add(temporaryRoot);
  let handle;
  try {
    handle = await open(temporary, 'wx', 0o600); await handle.writeFile(bytes, 'utf8'); await handle.sync(); await handle.close(); handle = null;
    try { await link(temporary, canonical); await fsyncDirectory(directory); }
    catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      if (await readFile(canonical, 'utf8') !== bytes) throw conflict();
    }
  } finally {
    if (handle) await handle.close().catch(() => {});
    await rm(temporaryRoot, { recursive: true, force: true });
    ACTIVE_TRANSITION_TEMPS.delete(temporaryRoot);
    await fsyncDirectory(directory).catch(() => {});
  }
}

async function recoverTransitionTemps(directory, entries) {
  const canonicalEntries = entries.filter((entry) => entry.isFile() && /^\d{20}-[a-f0-9]{64}\.json$/.test(entry.name));
  const canonicalStats = await Promise.all(canonicalEntries.map(async (entry) => ({ name: entry.name, info: await lstat(join(directory, entry.name)) })));
  for (const entry of entries.filter((candidate) => candidate.isDirectory() && /^\.commit-tmp-[A-Za-z0-9]+$/.test(candidate.name))) {
    const root = join(directory, entry.name);
    if (ACTIVE_TRANSITION_TEMPS.has(root)) continue;
    try {
      const rootInfo = await lstat(root);
      if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink() || (rootInfo.mode & 0o777) !== 0o700 || (typeof process.getuid === 'function' && rootInfo.uid !== process.getuid())) throw transitionStoreUnsafe(`unsafe transition temp ${entry.name}`);
      const children = await readdir(root, { withFileTypes: true });
      if (children.length !== 1 || children[0].name !== 'record' || !children[0].isFile()) throw transitionStoreUnsafe(`unsafe transition temp content ${entry.name}`);
      const recordInfo = await lstat(join(root, 'record'));
      if (!recordInfo.isFile() || recordInfo.isSymbolicLink() || (recordInfo.mode & 0o777) !== 0o600 || (typeof process.getuid === 'function' && recordInfo.uid !== process.getuid())) throw transitionStoreUnsafe(`unsafe transition temp record ${entry.name}`);
      if (recordInfo.nlink === 2) {
        const matches = canonicalStats.filter(({ info }) => info.dev === recordInfo.dev && info.ino === recordInfo.ino);
        if (matches.length !== 1) throw transitionStoreUnsafe(`unexplained recovery hard link ${entry.name}`);
      } else if (recordInfo.nlink !== 1) throw transitionStoreUnsafe(`unsafe transition temp link count ${entry.name}`);
      await rm(root, { recursive: true, force: false });
      await fsyncDirectory(directory);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
}

export async function reconstructJobFromTransitions(jobFile) {
  const directory = transitionDirectory(jobFile);
  let entries = await readdir(directory, { withFileTypes: true });
  await recoverTransitionTemps(directory, entries);
  entries = await readdir(directory, { withFileTypes: true });
  const temporaryDirectories = entries.filter((entry) => entry.isDirectory() && /^\.commit-tmp-[A-Za-z0-9]+$/.test(entry.name)).map((entry) => entry.name);
  const unknown = entries.filter((entry) => !(entry.isFile() && /^\d{20}-[a-f0-9]{64}\.json$/.test(entry.name)) && !temporaryDirectories.includes(entry.name));
  if (unknown.length) throw transitionStoreUnsafe(`unexplained transition entries: ${unknown.map((entry) => entry.name).join(', ')}`);
  const names = entries.filter((entry) => entry.isFile() && /^\d{20}-[a-f0-9]{64}\.json$/.test(entry.name)).map((entry) => entry.name).sort();
  if (names.length === 0) throw new Error('delivery-job transition authority is empty');
  let expectedHeadHash = GENESIS_HEAD; let job = null;
  for (const [sequence, name] of names.entries()) {
    const record = JSON.parse(await stableReadCanonical(directory, name, temporaryDirectories));
    if (record.schemaVersion !== DELIVERY_JOB_TRANSITION_COMMIT_SCHEMA_VERSION || record.sequence !== sequence || record.expectedHeadHash !== expectedHeadHash || name !== canonicalName(sequence, expectedHeadHash) || record.transitionHash !== hashJson(record.transition)) throw new Error('production.job.transitionStoreUnsafe: invalid authoritative transition record');
    const expectedNext = hashJson({ schemaVersion: record.schemaVersion, jobId: record.jobId, sequence, expectedHeadHash, transitionHash: record.transitionHash });
    if (record.nextHeadHash !== expectedNext) throw new Error('production.job.transitionStoreUnsafe: invalid transition head hash');
    if (sequence === 0) {
      const t = record.transition;
      if (t.previousState !== null || t.nextState !== 'received') throw new Error('production.job.transitionStoreUnsafe: invalid genesis');
      job = { schemaVersion: 'pixelrosetta.delivery-job.v1', jobId: record.jobId, currentState: 'received', inputHashSet: { ...t.inputHashSet }, artifactHashSet: { ...t.artifactHashSet }, policyHash: t.policyHash, toolVersion: t.toolVersion, transitions: [t], diagnosticIds: [...new Set(t.diagnosticIds)] };
    } else {
      if (record.jobId !== job.jobId) throw new Error('production.job.transitionStoreUnsafe: job identity changed');
      job = appendDeliveryJobTransition(job, record.transition);
    }
    expectedHeadHash = record.nextHeadHash;
  }
  const validation = validateDeliveryJob(job);
  if (!validation.valid) throw new Error(`production.job.transitionStoreUnsafe: ${validation.diagnostics.map((entry) => entry.code).join(', ')}`);
  return brandJob(job, { jobFile, sequence: names.length - 1, headHash: expectedHeadHash, jobSha256: hashJson(job) });
}

export async function createGenesisAuthority(jobFile, genesisJob) {
  const record = recordFor({ jobId: genesisJob.jobId, sequence: 0, expectedHeadHash: GENESIS_HEAD, transition: genesisJob.transitions[0] });
  await publishRecord(jobFile, record);
  return reconstructJobFromTransitions(jobFile);
}
export async function publishTransition({ jobFile, currentJob, transition }) {
  const expected = requireStoreHead(currentJob, jobFile);
  const authoritative = await reconstructJobFromTransitions(jobFile); const observed = requireStoreHead(authoritative, jobFile);
  const record = recordFor({ jobId: currentJob.jobId, sequence: expected.sequence + 1, expectedHeadHash: expected.headHash, transition });
  if (observed.sequence !== expected.sequence || observed.headHash !== expected.headHash) {
    const winnerName = canonicalName(record.sequence, record.expectedHeadHash);
    const winner = await readFile(join(transitionDirectory(jobFile), winnerName), 'utf8').catch(() => null);
    if (winner !== `${stableJson(record)}\n`) throw conflict();
    return authoritative;
  }
  appendDeliveryJobTransition(currentJob, transition);
  await publishRecord(jobFile, record);
  return reconstructJobFromTransitions(jobFile);
}

function stageClaimConflict() { const error = new Error('Delivery-job stage is already claimed by a live owner.'); error.code = 'production.job.stageClaimConflict'; return error; }
async function publishStageClaim({ directory, index, record }) {
  const canonical = join(directory, `${String(index).padStart(20, '0')}.json`);
  const temporaryRoot = await mkdtemp(join(directory, '.claim-tmp-')); const temporary = join(temporaryRoot, 'record');
  let handle;
  try {
    handle = await open(temporary, 'wx', 0o600); await handle.writeFile(`${stableJson(record)}\n`, 'utf8'); await handle.sync(); await handle.close(); handle = null;
    try { await link(temporary, canonical); await fsyncDirectory(directory); }
    catch (error) { if (error?.code === 'EEXIST') throw stageClaimConflict(); throw error; }
  } finally {
    if (handle) await handle.close().catch(() => {});
    await rm(temporaryRoot, { recursive: true, force: true }); await fsyncDirectory(directory).catch(() => {});
  }
}

async function claimStageCore({ jobFile, job, stageId }, { currentIdentity, randomBytesValue, observeOwner }) {
  const head = requireStoreHead(job, jobFile);
  if (!STAGE_IDS.has(stageId)) { const error = new TypeError(`Unsupported delivery-job stage: ${stageId}`); error.code = 'production.input.stageIdInvalid'; throw error; }
  const owner = await currentIdentity();
  const attemptId = (await randomBytesValue()).toString('hex');
  const attemptRoot = `.attempts/${attemptId}`;
  const segment = `${String(head.sequence).padStart(20, '0')}-${head.headHash.slice(7)}-${stageId}`;
  const directory = join(dirname(jobFile), '.delivery-job-claims', segment);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const names = (await readdir(directory)).filter((name) => /^\d{20}\.json$/.test(name)).sort();
  let previousOwnerHash = null;
  if (names.length > 0) {
    if (names.some((name, index) => name !== `${String(index).padStart(20, '0')}.json`)) throw stageClaimConflict();
    const previous = JSON.parse(await readFile(join(directory, names.at(-1)), 'utf8'));
    const decision = evaluateStageOwnerForTakeover(previous.owner, await observeOwner(previous.owner.pid));
    if (decision.status !== 'takeover-allowed') throw stageClaimConflict();
    previousOwnerHash = hashJson(previous);
  }
  const record = { schemaVersion: 'pixelrosetta.delivery-job-stage-claim.v1', jobId: job.jobId, stageId, sequence: head.sequence, expectedHeadHash: head.headHash, attemptId, owner, attemptRoot, previousOwnerHash };
  await publishStageClaim({ directory, index: names.length, record });
  const claim = deepFreeze({ attemptRoot });
  STAGE_CLAIMS.set(claim, Object.freeze({ jobFile, stageId, expectedHeadHash: head.headHash, attemptId, ownerHash: hashJson(owner) }));
  return claim;
}

export function claimStage(input) {
  return claimStageCore(input, { currentIdentity: readCurrentProcessIdentity, randomBytesValue: async () => randomBytes(32), observeOwner: observeProcessIdentity });
}
export function claimStageForTest(input, { currentIdentity, randomBytes: randomBytesInput, observeOwner }) {
  if (!currentIdentity || !Buffer.isBuffer(randomBytesInput) || randomBytesInput.length !== 32 || typeof observeOwner !== 'function') throw new TypeError('Invalid stage-claim test dependencies');
  return claimStageCore(input, { currentIdentity: async () => currentIdentity, randomBytesValue: async () => randomBytesInput, observeOwner });
}
