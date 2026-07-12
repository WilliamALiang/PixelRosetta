import assert from 'node:assert/strict';
import { chmod, link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDeliveryJob } from '../src/production/job.js';
import { readDeliveryJob, writeDeliveryJob } from '../src/production/job-store.js';

const hash = (character) => `sha256:${character.repeat(64)}`;
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-store-security-')); const jobFile = join(root, 'delivery-job.json');
  await writeDeliveryJob(jobFile, createDeliveryJob({ jobId: 'security-job', inputHashSet: { request: hash('a') }, policyHash: hash('b'), toolVersion: '15.0.0', timestamp: '2026-07-10T00:00:00.000Z' }));
  const transitionDir = join(root, '.delivery-job-transitions');
  const canonical = join(transitionDir, (await readdir(transitionDir)).find((name) => name.endsWith('.json')));
  return { root, jobFile, transitionDir, canonical };
}

test('blocks a symlinked canonical commit before parsing its target', async () => {
  const { root, jobFile, canonical } = await fixture(); const target = join(root, 'copied-record.json');
  await writeFile(target, await readFile(canonical)); await rm(canonical); await symlink(target, canonical);
  await assert.rejects(() => readDeliveryJob(jobFile), /production\.job\.transitionStoreUnsafe/);
});

test('blocks an unexplained external hard link to a canonical commit', async () => {
  const { root, jobFile, canonical } = await fixture();
  await link(canonical, join(root, 'external-hardlink.json'));
  await assert.rejects(() => readDeliveryJob(jobFile), /production\.job\.transitionStoreUnsafe/);
});

test('blocks unknown transition-directory entries instead of filtering them out', async () => {
  const { jobFile, transitionDir } = await fixture();
  await writeFile(join(transitionDir, 'surprise.txt'), 'ignored?');
  await assert.rejects(() => readDeliveryJob(jobFile), /production\.job\.transitionStoreUnsafe/);
});

test('blocks canonical commits whose mode is not exactly 0600', async () => {
  const { jobFile, canonical } = await fixture(); await chmod(canonical, 0o700);
  await assert.rejects(() => readDeliveryJob(jobFile), /production\.job\.transitionStoreUnsafe/);
});

test('cleans a safe unpublished partial commit temp without parsing it', async () => {
  const { jobFile, transitionDir } = await fixture(); const temporary = join(transitionDir, '.commit-tmp-ABC123');
  await mkdir(temporary, { mode: 0o700 }); await writeFile(join(temporary, 'record'), '{truncated', { mode: 0o600 });
  assert.equal((await readDeliveryJob(jobFile)).currentState, 'received');
  assert.equal((await readdir(transitionDir)).includes('.commit-tmp-ABC123'), false);
});

test('recovers canonical-plus-temp same-inode crash state and removes only the temp', async () => {
  const { jobFile, transitionDir, canonical } = await fixture(); const temporary = join(transitionDir, '.commit-tmp-RECOVER1');
  await mkdir(temporary, { mode: 0o700 }); await link(canonical, join(temporary, 'record'));
  assert.equal((await readDeliveryJob(jobFile)).currentState, 'received');
  assert.equal((await readdir(transitionDir)).includes('.commit-tmp-RECOVER1'), false);
});

test('blocks unsafe symlink content inside a recognized commit temp', async () => {
  const { root, jobFile, transitionDir } = await fixture(); const temporary = join(transitionDir, '.commit-tmp-UNSAFE1');
  await mkdir(temporary, { mode: 0o700 }); await symlink(join(root, 'outside'), join(temporary, 'record'));
  await assert.rejects(() => readDeliveryJob(jobFile), /production\.job\.transitionStoreUnsafe/);
});
