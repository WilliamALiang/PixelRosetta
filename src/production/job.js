import { DELIVERY_JOB_SCHEMA_VERSION, DELIVERY_JOB_STATES, validateDeliveryJob } from './contracts.js';

export const DELIVERY_JOB_SUCCESS_STATES = Object.freeze(['received', 'input-verified', 'evidence-verified', 'fact-ledger-complete', 'ui-generated', 'build-passed', 'visual-passed', 'responsive-passed', 'accessibility-passed', 'sealed']);
export const DELIVERY_JOB_FAILURE_STATES = Object.freeze(['blocked', 'error', 'cancelled']);
const TERMINAL_STATES = new Set(['sealed', ...DELIVERY_JOB_FAILURE_STATES]);

function transitionRecord({ jobId, previousState, nextState, inputHashSet, artifactHashSet, policyHash, toolVersion, timestamp, diagnosticIds }) {
  return { jobId, previousState, nextState, inputHashSet: { ...inputHashSet }, artifactHashSet: { ...artifactHashSet }, policyHash, toolVersion, timestamp, diagnosticIds: [...new Set(diagnosticIds)] };
}
export function createDeliveryJob({ jobId, inputHashSet = {}, artifactHashSet = {}, policyHash, toolVersion, timestamp, diagnosticIds = [] } = {}) {
  if (!jobId || !policyHash || !toolVersion || !timestamp) throw new Error('createDeliveryJob requires jobId, policyHash, toolVersion, and timestamp');
  const firstTransition = transitionRecord({ jobId, previousState: null, nextState: 'received', inputHashSet, artifactHashSet, policyHash, toolVersion, timestamp, diagnosticIds });
  return { schemaVersion: DELIVERY_JOB_SCHEMA_VERSION, jobId, currentState: 'received', inputHashSet: { ...inputHashSet }, artifactHashSet: { ...artifactHashSet }, policyHash, toolVersion, transitions: [firstTransition], diagnosticIds: [...new Set(diagnosticIds)] };
}
export function validateDeliveryJobTransition(job, nextState) {
  const jobValidation = validateDeliveryJob(job);
  if (!jobValidation.valid) return { valid: false, reason: jobValidation.diagnostics.map((entry) => entry.message).join('; ') };
  if (!DELIVERY_JOB_STATES.includes(nextState)) return { valid: false, reason: `unsupported delivery job state: ${nextState}` };
  if (TERMINAL_STATES.has(job.currentState)) return { valid: false, reason: `delivery job state ${job.currentState} is terminal` };
  if (DELIVERY_JOB_FAILURE_STATES.includes(nextState)) return { valid: true, reason: null };
  const expected = DELIVERY_JOB_SUCCESS_STATES[DELIVERY_JOB_SUCCESS_STATES.indexOf(job.currentState) + 1];
  return nextState === expected ? { valid: true, reason: null } : { valid: false, reason: `expected ${expected}, received ${nextState}` };
}
export function appendDeliveryJobTransition(job, { nextState, inputHashSet = job.inputHashSet, artifactHashSet = job.artifactHashSet, policyHash = job.policyHash, toolVersion = job.toolVersion, timestamp, diagnosticIds = [] } = {}) {
  const validation = validateDeliveryJobTransition(job, nextState);
  if (!validation.valid) throw new Error(validation.reason);
  if (!timestamp) throw new Error('delivery job transition requires timestamp');
  const transition = transitionRecord({ jobId: job.jobId, previousState: job.currentState, nextState, inputHashSet, artifactHashSet, policyHash, toolVersion, timestamp, diagnosticIds });
  return { ...job, currentState: nextState, inputHashSet: { ...inputHashSet }, artifactHashSet: { ...artifactHashSet }, policyHash, toolVersion, transitions: [...job.transitions, transition], diagnosticIds: [...new Set([...(job.diagnosticIds ?? []), ...diagnosticIds])] };
}
export function deliveryJobProductionStatus(job) {
  if (job.currentState === 'sealed') return 'pass';
  if (job.currentState === 'blocked') return 'blocked';
  if (job.currentState === 'error' || job.currentState === 'cancelled') return 'error';
  throw new Error(`delivery job state ${job.currentState} is not terminal`);
}
