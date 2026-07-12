import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DEFAULT_PRODUCTION_POLICY } from '../src/production/policy.js';
import { verifyProductionRequest } from '../src/production/request.js';
import { appendProductionJobLog, emitAnonymousAggregateTelemetry } from '../src/production/job-log.js';
import { deliverUiPackage, inspectProductionReadiness, resumeDeliveryJob } from '../src/production/orchestrator.js';
import { minimalSketchArchive } from './helpers/sketch-archive.js';
import { createDeliveryJob, appendDeliveryJobTransition, DELIVERY_JOB_SUCCESS_STATES } from '../src/production/job.js';
import { writeDeliveryJob } from '../src/production/job-store.js';
import { publishTransition } from '../src/production/job-store-core.js';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'pixelrosetta-production-'));
  const designFile = join(root, 'design.sketch'); const policyFile = join(root, 'policy.json'); const packPath = join(root, 'native-pack'); const fontSource = join(root, 'fonts'); const outDir = join(root, 'ui-delivery');
  await mkdir(packPath); await mkdir(fontSource); await writeFile(designFile, minimalSketchArchive()); await writeFile(policyFile, JSON.stringify(DEFAULT_PRODUCTION_POLICY));
  return { root, request: { schemaVersion: 'pixelrosetta.production-request.v1', designFile, selection: { artboardIds: ['artboard-home'] }, nativeEvidence: { mode: 'pack', packPath }, target: { framework: 'vue', language: 'typescript', outputKind: 'ui-package' }, fontSources: [fontSource], policyFile, outDir } };
}

test('verifies and hashes every request path before parsing', async () => {
  const { request } = await fixture(); const result = await verifyProductionRequest(request);
  assert.equal(result.valid, true); assert.match(result.inputHashSet.request, /^sha256:/); assert.match(result.inputHashSet.design, /^sha256:/); assert.match(result.inputHashSet.policy, /^sha256:/); assert.deepEqual(result.diagnostics, []);
});
test('blocks relative, symlinked, and evidence-contained output paths', async () => {
  const { root, request } = await fixture(); const linkedOut = join(root, 'linked-out'); await symlink(request.nativeEvidence.packPath, linkedOut, 'dir');
  assert.equal((await verifyProductionRequest({ ...request, designFile: 'design.sketch' })).diagnostics[0].code, 'production.input.pathNotAbsolute');
  assert.equal((await verifyProductionRequest({ ...request, outDir: linkedOut })).diagnostics[0].code, 'production.input.pathUnsafe');
  assert.equal((await verifyProductionRequest({ ...request, outDir: join(request.nativeEvidence.packPath, 'delivery') })).diagnostics[0].code, 'production.input.outputContainedByEvidence');
});
test('readiness is read-only and truthfully blocks unavailable v15.1+ capabilities', async () => {
  const { request } = await fixture(); const readiness = await inspectProductionReadiness(request);
  assert.equal(readiness.schemaVersion, 'pixelrosetta.production-readiness.v1'); assert.equal(readiness.status, 'blocked');
  for (const field of ['jobId', 'state', 'gates', 'artifacts', 'certificates', 'jobFile']) assert.equal(field in readiness, false);
  assert.ok(readiness.diagnostics.some(({ code }) => code === 'production.evidence.unverified'));
});
test('delivery persists blocked evidence outside final package and resume is idempotent', async () => {
  const { request } = await fixture(); const report = await deliverUiPackage(request);
  assert.equal(report.status, 'blocked'); assert.match(report.jobFile, /failed-jobs\/job-[a-f0-9]+\/delivery-job\.json$/);
  assert.equal(JSON.parse(await readFile(report.jobFile, 'utf8')).currentState, 'blocked');
  await assert.rejects(() => readFile(join(request.outDir, 'delivery-manifest.json')), /ENOENT/);
  assert.equal((await resumeDeliveryJob({ jobFile: report.jobFile })).status, 'blocked');
});
test('public execution context rejects dependency injection keys before I/O', async () => {
  const { request } = await fixture();
  await assert.rejects(() => inspectProductionReadiness(request, { parseDesign: async () => ({}) }), /Unsupported production execution context/);
});
test('job log redacts unknown fields and telemetry is opt-in', async () => {
  const { root } = await fixture(); let sends = 0;
  const record = await appendProductionJobLog({ logFile: join(root, 'job.jsonl'), record: { jobId: 'job-safe', stageId: 'fact-ledger', durationMs: 1, childExitSummary: { observed: true, exitCode: 0, signal: null, timedOut: false }, cacheHit: false, artifactHashes: {}, diagnosticIds: [], sourcePath: '/secret' } });
  assert.equal('sourcePath' in record, false);
  assert.deepEqual(await emitAnonymousAggregateTelemetry({ versions: {}, durationMs: 1, status: 'blocked', resourceCounts: {} }, { sink: async () => { sends += 1; } }), { emitted: false }); assert.equal(sends, 0);
});

test('aborted readiness stays read-only while aborted delivery persists cancelled', async () => {
  const { request } = await fixture(); const controller = new AbortController(); controller.abort();
  const readiness = await inspectProductionReadiness(request, { signal: controller.signal });
  assert.equal(readiness.status, 'error'); assert.equal(readiness.code, 'production.job.cancelled'); assert.equal('jobFile' in readiness, false);
  const report = await deliverUiPackage(request, { signal: controller.signal });
  assert.equal(report.status, 'error'); assert.equal(report.code, 'production.job.cancelled'); assert.equal(report.state, 'cancelled');
  assert.equal(JSON.parse(await readFile(report.jobFile, 'utf8')).currentState, 'cancelled');
  await assert.rejects(() => readFile(join(request.outDir, 'delivery-manifest.json')), /ENOENT/);
});

test('never infers pass from a sealed authoritative job without a verified sealed checkpoint', async () => {
  const { root } = await fixture(); const jobFile = join(root, 'sealed-job', 'delivery-job.json'); await mkdir(join(root, 'sealed-job'));
  let job = await writeDeliveryJob(jobFile, createDeliveryJob({ jobId: 'sealed-without-proof', inputHashSet: { request: `sha256:${'a'.repeat(64)}` }, policyHash: `sha256:${'b'.repeat(64)}`, toolVersion: '15.0.0', timestamp: '2026-07-10T00:00:00.000Z' }));
  for (const [index, nextState] of DELIVERY_JOB_SUCCESS_STATES.slice(1).entries()) {
    const transition = appendDeliveryJobTransition(job, { nextState, timestamp: `2026-07-10T00:00:${String(index + 1).padStart(2, '0')}.000Z` }).transitions.at(-1);
    job = await publishTransition({ jobFile, currentJob: job, transition });
  }
  const resumed = await resumeDeliveryJob({ jobFile });
  assert.equal(resumed.status, 'blocked'); assert.equal(resumed.code, 'production.job.sealedArtifactDrift');
});
