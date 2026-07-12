import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
export async function finalizeGaCandidate({ readiness, candidateFile, outFile }) {
  if (readiness?.status !== 'pass' || readiness?.releaseEligible !== true) throw new Error('GA readiness does not authorize a release candidate');
  const bytes = await readFile(candidateFile); const candidateSha256 = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  const result = { schemaVersion: 'pixelrosetta.ga-release-candidate.v1', status: 'pass', publishable: true, finalCommit: readiness.finalCommit, candidateSha256 };
  const temp = `${outFile}.tmp-${process.pid}`; await writeFile(temp, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' }); await rename(temp, outFile); return result;
}
