import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDeliveryJob } from '../src/production/job.js';
import { loadResumableDeliveryJob, readDeliveryJob, validateDeliveryCheckpoint, writeDeliveryJob } from '../src/production/job-store.js';

const hash = (character) => `sha256:${character.repeat(64)}`;
function job() { return createDeliveryJob({ jobId: 'job-store-a', inputHashSet: { design: hash('a'), request: hash('b') }, artifactHashSet: { pageSpec: hash('c') }, policyHash: hash('d'), toolVersion: '15.0.0', timestamp: '2026-07-10T00:00:00.000Z' }); }
const observed = { inputHashSet: job().inputHashSet, artifactHashSet: job().artifactHashSet, policyHash: job().policyHash };

test('atomically creates and reads one delivery-job genesis under concurrent identical writers', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-job-store-')); const jobFile = join(root, 'delivery-job.json');
  await Promise.all([writeDeliveryJob(jobFile, job()), writeDeliveryJob(jobFile, job())]);
  assert.deepEqual(await readDeliveryJob(jobFile), job());
  assert.match(await readFile(jobFile, 'utf8'), /pixelrosetta\.delivery-job\.v1/);
  assert.deepEqual((await readdir(root)).filter((name) => name.includes('.tmp-')), []);
});

test('rejects a divergent concurrent genesis instead of overwriting the winner', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-job-cas-')); const jobFile = join(root, 'delivery-job.json');
  const left = job();
  const right = { ...job(), jobId: 'job-store-divergent', transitions: job().transitions.map((entry) => ({ ...entry, jobId: 'job-store-divergent' })) };
  const settled = await Promise.allSettled([writeDeliveryJob(jobFile, left), writeDeliveryJob(jobFile, right)]);
  assert.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(settled.filter(({ status }) => status === 'rejected').length, 1);
  assert.equal(settled.find(({ status }) => status === 'rejected').reason.code, 'production.job.concurrentTransitionConflict');
  assert.ok(['job-store-a', 'job-store-divergent'].includes((await readDeliveryJob(jobFile)).jobId));
});

test('accepts an exact checkpoint and blocks changed hashes', () => {
  assert.deepEqual(validateDeliveryCheckpoint(job(), observed), { valid: true, diagnostics: [] });
  const mismatch = validateDeliveryCheckpoint(job(), { ...observed, inputHashSet: { ...observed.inputHashSet, design: hash('e') } });
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.diagnostics[0].code, 'production.job.checkpointHashMismatch');
  assert.equal(mismatch.diagnostics[0].severity, 'block');
});

test('repairs a forged persisted snapshot from the authoritative transition chain', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-job-resume-')); const jobFile = join(root, 'delivery-job.json');
  await writeDeliveryJob(jobFile, job());
  assert.equal((await loadResumableDeliveryJob(jobFile, observed)).valid, true);
  await writeFile(jobFile, JSON.stringify({ ...job(), currentState: 'visual-passed' }), 'utf8');
  const repaired = await loadResumableDeliveryJob(jobFile, observed);
  assert.equal(repaired.valid, true);
  assert.equal(repaired.job.currentState, 'received');
});
