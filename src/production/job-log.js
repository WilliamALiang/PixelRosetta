import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname } from 'node:path';
import { prepareArtifactOutDir } from '../codegen/artifacts.js';
export const PRODUCTION_JOB_LOG_SCHEMA_VERSION = 'pixelrosetta.production-job-log-record.v1';
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/; const HASH = /^sha256:[a-f0-9]{64}$/;
const safeId = (value, label) => { if (!SAFE_ID.test(value ?? '')) throw new Error(`${label} is invalid`); return value; };
export function redactProductionJobLogRecord(input = {}) {
  if (!Number.isFinite(input.durationMs) || input.durationMs < 0) throw new Error('durationMs must be non-negative');
  const artifactHashes = Object.fromEntries(Object.entries(input.artifactHashes ?? {}).map(([key, value]) => { if (!SAFE_ID.test(key) || !HASH.test(value)) throw new Error('Invalid artifact hash'); return [key, value]; }));
  const child = input.childExitSummary ?? {};
  return { schemaVersion: PRODUCTION_JOB_LOG_SCHEMA_VERSION, jobId: safeId(input.jobId, 'jobId'), stageId: safeId(input.stageId, 'stageId'), durationMs: input.durationMs, ...(input.peakRssBytes === undefined ? {} : { peakRssBytes: input.peakRssBytes }), childExitSummary: { observed: child.observed === true, exitCode: Number.isInteger(child.exitCode) ? child.exitCode : null, signal: child.signal ?? null, timedOut: child.timedOut === true }, cacheHit: input.cacheHit === true, artifactHashes, diagnosticIds: (input.diagnosticIds ?? []).map((id) => safeId(id, 'diagnosticId')) };
}
export async function appendProductionJobLog({ logFile, record }) { const redacted = redactProductionJobLogRecord(record); await prepareArtifactOutDir(dirname(logFile), 'production job log directory'); const handle = await open(logFile, constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600); try { await handle.writeFile(`${JSON.stringify(redacted)}\n`); } finally { await handle.close(); } return redacted; }
export async function emitAnonymousAggregateTelemetry(input, { enabled = false, sink } = {}) { if (!enabled) return { emitted: false }; if (typeof sink !== 'function') throw new Error('Opt-in telemetry requires a sink'); const event = { schemaVersion: 'pixelrosetta.anonymous-aggregate-telemetry.v1', versions: { ...(input.versions ?? {}) }, durationMs: input.durationMs, status: input.status, resourceCounts: { ...(input.resourceCounts ?? {}) } }; await sink(event); return { emitted: true, event }; }
