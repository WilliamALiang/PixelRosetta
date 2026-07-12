import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDeliveryJob } from '../src/production/job.js';
import { claimDeliveryJobStage, commitDeliveryJobTransition, readDeliveryJob, writeDeliveryJob } from '../src/production/job-store.js';
import { claimStageForTest, evaluateStageOwnerForTakeover, stageClaimForTest } from '../src/production/job-store-core.js';
import { appendDeliveryJobTransition } from '../src/production/job.js';
import { readCurrentProcessIdentity } from '../src/production/process-identity.js';

const hash = (character) => `sha256:${character.repeat(64)}`;
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-stage-claim-')); const jobFile = join(root, 'delivery-job.json');
  await writeDeliveryJob(jobFile, createDeliveryJob({ jobId: 'claim-job', inputHashSet: { request: hash('a') }, policyHash: hash('b'), toolVersion: '15.0.0', timestamp: '2026-07-10T00:00:00.000Z' }));
  return { root, jobFile, job: await readDeliveryJob(jobFile) };
}

test('reads fixed current-process identity with boot and start fingerprints', async () => {
  const identity = await readCurrentProcessIdentity();
  assert.equal(identity.pid, process.pid);
  assert.match(identity.bootFingerprint, /^[a-f0-9]{64}$/);
  assert.match(identity.processStartFingerprint, /^[a-f0-9]{64}$/);
});

test('concurrent stage claims have exactly one owner and no time-based lease', async () => {
  const { jobFile, job } = await fixture();
  const settled = await Promise.allSettled(Array.from({ length: 16 }, () => claimDeliveryJobStage({ jobFile, job, stageId: 'input-verification' })));
  assert.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(settled.filter((item) => item.status === 'rejected' && item.reason.code === 'production.job.stageClaimConflict').length, 15);
  const claim = settled.find(({ status }) => status === 'fulfilled').value;
  assert.match(claim.attemptRoot, /^\.attempts\/[a-f0-9]{64}$/);
  assert.equal('expiresAt' in claim, false);
  assert.equal('lease' in claim, false);
  assert.equal(stageClaimForTest(claim).stageId, 'input-verification');
});

test('rejects caller stage text outside the closed lifecycle enum before claiming', async () => {
  const { jobFile, job } = await fixture();
  await assert.rejects(() => claimDeliveryJobStage({ jobFile, job, stageId: '../../seal' }), (error) => error.code === 'production.input.stageIdInvalid');
});

test('rejects unbranded job clones before claim I/O', async () => {
  const { jobFile, job } = await fixture();
  await assert.rejects(() => claimDeliveryJobStage({ jobFile, job: structuredClone(job), stageId: 'input-verification' }), (error) => error.code === 'production.input.jobStoreHeadInvalid');
});

test('classifies live owner, dead owner, PID reuse, and unavailable identity fail-closed', () => {
  const owner = { pid: 42, bootFingerprint: 'a'.repeat(64), processStartFingerprint: 'b'.repeat(64) };
  assert.equal(evaluateStageOwnerForTakeover(owner, { status: 'measured', identity: owner }).status, 'live');
  assert.equal(evaluateStageOwnerForTakeover(owner, { status: 'absent' }).status, 'takeover-allowed');
  assert.equal(evaluateStageOwnerForTakeover(owner, { status: 'measured', identity: { ...owner, processStartFingerprint: 'c'.repeat(64) } }).status, 'takeover-allowed');
  assert.equal(evaluateStageOwnerForTakeover(owner, { status: 'unavailable' }).status, 'blocked');
});

test('production transition commit requires the live claim brand bound to the current head', async () => {
  const { jobFile, job } = await fixture();
  const transition = appendDeliveryJobTransition(job, { nextState: 'input-verified', timestamp: '2026-07-10T00:00:01.000Z' }).transitions.at(-1);
  await assert.rejects(() => commitDeliveryJobTransition({ jobFile, job, transition }), (error) => error.code === 'production.input.stageClaimInvalid');
  const claim = await claimDeliveryJobStage({ jobFile, job, stageId: 'input-verification' });
  const committed = await commitDeliveryJobTransition({ jobFile, job, claim, transition });
  assert.equal(committed.currentState, 'input-verified');
  await assert.rejects(() => commitDeliveryJobTransition({ jobFile, job: committed, claim, transition }), (error) => ['production.input.stageClaimInvalid', 'production.job.concurrentTransitionConflict'].includes(error.code));
});

test('appends a takeover only after proving the previous owner absent', async () => {
  const { jobFile, job } = await fixture();
  const ownerA = { pid: 101, bootFingerprint: 'a'.repeat(64), processStartFingerprint: 'b'.repeat(64) };
  const ownerB = { pid: 202, bootFingerprint: 'a'.repeat(64), processStartFingerprint: 'c'.repeat(64) };
  await claimStageForTest({ jobFile, job, stageId: 'native-evidence' }, { currentIdentity: ownerA, randomBytes: Buffer.alloc(32, 1), observeOwner: async () => ({ status: 'unavailable' }) });
  const takeover = await claimStageForTest({ jobFile, job, stageId: 'native-evidence' }, { currentIdentity: ownerB, randomBytes: Buffer.alloc(32, 2), observeOwner: async () => ({ status: 'absent' }) });
  assert.equal(stageClaimForTest(takeover).stageId, 'native-evidence');
  assert.equal(stageClaimForTest(takeover).attemptId, '02'.repeat(32));
});

test('blocks takeover when owner identity is live or unavailable', async () => {
  for (const observation of [{ status: 'unavailable' }, { status: 'measured', identity: { pid: 101, bootFingerprint: 'a'.repeat(64), processStartFingerprint: 'b'.repeat(64) } }]) {
    const { jobFile, job } = await fixture();
    const owner = { pid: 101, bootFingerprint: 'a'.repeat(64), processStartFingerprint: 'b'.repeat(64) };
    await claimStageForTest({ jobFile, job, stageId: 'fact-ledger' }, { currentIdentity: owner, randomBytes: Buffer.alloc(32, 3), observeOwner: async () => ({ status: 'unavailable' }) });
    await assert.rejects(() => claimStageForTest({ jobFile, job, stageId: 'fact-ledger' }, { currentIdentity: { ...owner, pid: 202 }, randomBytes: Buffer.alloc(32, 4), observeOwner: async () => observation }), (error) => error.code === 'production.job.stageClaimConflict');
  }
});

test('two concurrent takeovers contend on one append-only claim record', async () => {
  const { jobFile, job } = await fixture();
  const owner = { pid: 101, bootFingerprint: 'a'.repeat(64), processStartFingerprint: 'b'.repeat(64) };
  await claimStageForTest({ jobFile, job, stageId: 'ui-generation' }, { currentIdentity: owner, randomBytes: Buffer.alloc(32, 5), observeOwner: async () => ({ status: 'unavailable' }) });
  const settled = await Promise.allSettled([6, 7].map((byte) => claimStageForTest({ jobFile, job, stageId: 'ui-generation' }, { currentIdentity: { ...owner, pid: 200 + byte }, randomBytes: Buffer.alloc(32, byte), observeOwner: async () => ({ status: 'absent' }) })));
  assert.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(settled.filter((item) => item.status === 'rejected' && item.reason.code === 'production.job.stageClaimConflict').length, 1);
});
