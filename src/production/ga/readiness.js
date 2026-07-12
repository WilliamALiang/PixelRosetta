const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const HASH = /^sha256:[0-9a-f]{64}$/;
const ROLES = ['current', 'preceding-1', 'preceding-2'];
export function isGaVersion(version) { const match = String(version ?? '').match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/); if (!match) return false; const major = Number(match[1]); const minor = Number(match[2]); return major > 15 || (major === 15 && minor >= 6); }
export function evaluateGaReadiness(input = {}) {
  const diagnostics = []; const block = (condition, code) => { if (condition) diagnostics.push({ code, severity: 'block' }); };
  block(!isGaVersion(input.packageVersion), 'production.ga.version.ineligible');
  block(!OID.test(input.derivationCommit ?? '') || !OID.test(input.finalCommit ?? '') || input.derivationCommit === input.finalCommit, 'production.ga.commitIdentity.invalid');
  const compatibilityRoles = input.compatibility?.releaseLines?.map((row) => row.supportRole) ?? [];
  block(input.compatibility?.status !== 'pass' || compatibilityRoles.length !== 3 || ROLES.some((role) => compatibilityRoles.filter((value) => value === role).length !== 1), 'production.ga.compatibility.rolesIncomplete');
  block(!HASH.test(input.evidenceIndexHash ?? '') || input.compatibility?.derivationCommit !== input.derivationCommit || input.compatibility?.evidenceIndexHash !== input.evidenceIndexHash || !HASH.test(input.compatibility?.evidenceHash ?? ''), 'production.ga.compatibility.identityInvalid');
  block(input.corpus?.status !== 'pass' || input.corpus?.passingRealFileCount < 50, 'production.ga.corpus.filesInsufficient');
  block(input.corpus?.status !== 'pass' || input.corpus?.passingArtboardCount < 200, 'production.ga.corpus.artboardsInsufficient');
  block(input.corpus?.skipped !== 0, 'production.ga.corpus.skipped');
  block(input.corpus?.derivationCommit !== input.derivationCommit || !HASH.test(input.corpus?.evidenceHash ?? ''), 'production.ga.corpus.identityInvalid');
  for (const role of ['performance', 'e2e', 'security', 'package', 'supplyChain', 'ci']) {
    block(input[role]?.status !== 'pass', `production.ga.${role}.blocked`);
    block(input[role]?.finalCommit !== input.finalCommit || !HASH.test(input[role]?.evidenceHash ?? ''), `production.ga.${role}.identityInvalid`);
  }
  block(input.security?.skipped !== 0 || input.ci?.skipped !== 0, 'production.ga.requiredEvidence.skipped');
  block(input.replay?.status !== 'pass' || input.replay?.skipped !== 0 || input.replay?.publicApiMode !== 'ordinary', 'production.ga.replay.incomplete');
  block(input.replay?.derivationCommit !== input.derivationCommit || input.replay?.finalCommit !== input.finalCommit || !HASH.test(input.replay?.evidenceHash ?? ''), 'production.ga.replay.identityInvalid');
  return { schemaVersion: 'pixelrosetta.ga-readiness.v1', status: diagnostics.length ? 'blocked' : 'pass', releaseEligible: diagnostics.length === 0, derivationCommit: input.derivationCommit, finalCommit: input.finalCommit, summary: { passingRealFileCount: input.corpus?.passingRealFileCount ?? 0, passingArtboardCount: input.corpus?.passingArtboardCount ?? 0, evidencedReleaseLineCount: input.compatibility?.releaseLines?.length ?? 0 }, diagnostics };
}
