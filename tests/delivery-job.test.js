import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DELIVERY_JOB_FAILURE_STATES, DELIVERY_JOB_SUCCESS_STATES, appendDeliveryJobTransition, createDeliveryJob, deliveryJobProductionStatus, validateDeliveryJobTransition } from '../src/production/job.js';

const REQUEST_HASH = `sha256:${'a'.repeat(64)}`;
const POLICY_HASH = `sha256:${'b'.repeat(64)}`;
const receivedJob = () => createDeliveryJob({ jobId: 'job-state-machine', inputHashSet: { request: REQUEST_HASH }, artifactHashSet: {}, policyHash: POLICY_HASH, toolVersion: '15.0.0', timestamp: '2026-07-10T00:00:00.000Z' });
const transition = (job, nextState, timestamp) => appendDeliveryJobTransition(job, { nextState, inputHashSet: job.inputHashSet, artifactHashSet: job.artifactHashSet, policyHash: job.policyHash, toolVersion: job.toolVersion, timestamp, diagnosticIds: [] });

test('creates a received job with a null-to-received transition', () => {
  const job = receivedJob();
  assert.equal(job.schemaVersion, 'pixelrosetta.delivery-job.v1');
  assert.equal(job.currentState, 'received');
  assert.deepEqual(job.transitions[0], { jobId: 'job-state-machine', previousState: null, nextState: 'received', inputHashSet: { request: REQUEST_HASH }, artifactHashSet: {}, policyHash: POLICY_HASH, toolVersion: '15.0.0', timestamp: '2026-07-10T00:00:00.000Z', diagnosticIds: [] });
});
test('allows the exact successful state order without mutating the previous job', () => {
  const original = receivedJob(); const next = transition(original, 'input-verified', '2026-07-10T00:00:01.000Z');
  assert.equal(original.currentState, 'received'); assert.equal(original.transitions.length, 1); assert.equal(next.currentState, 'input-verified'); assert.equal(next.transitions.length, 2); assert.equal(validateDeliveryJobTransition(next, 'evidence-verified').valid, true);
});
test('rejects skipped, reverse, and terminal transitions', () => {
  const original = receivedJob();
  assert.match(validateDeliveryJobTransition(original, 'evidence-verified').reason, /expected input-verified/);
  const blocked = transition(original, 'blocked', '2026-07-10T00:00:01.000Z');
  assert.match(validateDeliveryJobTransition(blocked, 'input-verified').reason, /terminal/);
  assert.throws(() => transition(original, 'visual-passed', '2026-07-10T00:00:01.000Z'), /expected input-verified/);
});
test('maps terminal lifecycle states to the three public statuses', () => {
  const original = receivedJob(); assert.deepEqual(DELIVERY_JOB_FAILURE_STATES, ['blocked', 'error', 'cancelled']); assert.equal(DELIVERY_JOB_SUCCESS_STATES.at(-1), 'sealed');
  assert.equal(deliveryJobProductionStatus(transition(original, 'blocked', '2026-07-10T00:00:01.000Z')), 'blocked');
  assert.equal(deliveryJobProductionStatus(transition(original, 'error', '2026-07-10T00:00:01.000Z')), 'error');
  assert.equal(deliveryJobProductionStatus(transition(original, 'cancelled', '2026-07-10T00:00:01.000Z')), 'error');
  assert.throws(() => deliveryJobProductionStatus(original), /not terminal/);
});
test('preserves compatible extension fields when appending a transition', () => {
  const next = transition({ ...receivedJob(), producerExtension: { worker: 'macos-a' } }, 'input-verified', '2026-07-10T00:00:01.000Z');
  assert.deepEqual(next.producerExtension, { worker: 'macos-a' });
});
