import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { appendDeliveryJobTransition, createDeliveryJob } from '../src/production/job.js';
import { readDeliveryJob, writeDeliveryJob } from '../src/production/job-store.js';
import { publishTransition, storeHeadForTest } from '../src/production/job-store-core.js';

const hash = (character) => `sha256:${character.repeat(64)}`;
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-transition-cas-')); const jobFile = join(root, 'delivery-job.json');
  const genesis = createDeliveryJob({ jobId: 'cas-job', inputHashSet: { request: hash('a') }, policyHash: hash('b'), toolVersion: '15.0.0', timestamp: '2026-07-10T00:00:00.000Z' });
  await writeDeliveryJob(jobFile, genesis); return { root, jobFile };
}
function next(job, timestamp) { return appendDeliveryJobTransition(job, { nextState: 'input-verified', timestamp, diagnosticIds: [] }).transitions.at(-1); }

test('64 identical transition writers publish one idempotent authoritative head', async () => {
  const { jobFile } = await fixture(); const current = await readDeliveryJob(jobFile); const transition = next(current, '2026-07-10T00:00:01.000Z');
  const results = await Promise.all(Array.from({ length: 64 }, () => publishTransition({ jobFile, currentJob: current, transition })));
  assert.equal(new Set(results.map((job) => storeHeadForTest(job).headHash)).size, 1);
  assert.equal((await readDeliveryJob(jobFile)).currentState, 'input-verified');
});

test('64 divergent transition writers produce one winner and stable conflicts', async () => {
  const { jobFile } = await fixture(); const current = await readDeliveryJob(jobFile);
  const settled = await Promise.allSettled(Array.from({ length: 64 }, (_, index) => publishTransition({ jobFile, currentJob: current, transition: next(current, `2026-07-10T00:00:${String(index + 1).padStart(2, '0')}.000Z`) })));
  assert.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(settled.filter((item) => item.status === 'rejected' && item.reason.code === 'production.job.concurrentTransitionConflict').length, 63);
});

test('JSON-cloned unbranded jobs cannot advance the chain', async () => {
  const { jobFile } = await fixture(); const current = await readDeliveryJob(jobFile); const clone = structuredClone(current);
  await assert.rejects(() => publishTransition({ jobFile, currentJob: clone, transition: next(current, '2026-07-10T00:00:01.000Z') }), (error) => error.code === 'production.input.jobStoreHeadInvalid');
});

test('repairs snapshot ABA replacement from the authoritative chain', async () => {
  const { jobFile } = await fixture(); const oldSnapshot = await readFile(jobFile); const current = await readDeliveryJob(jobFile);
  await publishTransition({ jobFile, currentJob: current, transition: next(current, '2026-07-10T00:00:01.000Z') });
  await writeFile(jobFile, oldSnapshot);
  assert.equal((await readDeliveryJob(jobFile)).currentState, 'input-verified');
  assert.notDeepEqual(await readFile(jobFile), oldSnapshot);
});
