const HASH = /^sha256:[0-9a-f]{64}$/;
const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const ROLES = ['current', 'preceding-1', 'preceding-2'];

function exactPassingRows(rows, family) {
  if (!Array.isArray(rows) || rows.length !== 3) throw new Error(`${family} compatibility evidence requires exactly three rows`);
  const byRole = new Map();
  for (const row of rows) {
    if (row?.status !== 'pass') throw new Error(`${family} compatibility evidence row must pass`);
    if (!ROLES.includes(row.supportRole) || byRole.has(row.supportRole)) throw new Error(`${family} compatibility evidence role is invalid or duplicated`);
    if (typeof row.releaseLine !== 'string' || row.releaseLine.length === 0 || row.releaseLine.length > 128) throw new Error(`${family} compatibility release identity is invalid`);
    if (!HASH.test(row.evidenceHash ?? '')) throw new Error(`${family} compatibility evidence hash is invalid`);
    byRole.set(row.supportRole, row);
  }
  return byRole;
}

function validObservedFormats(formats) {
  return Array.isArray(formats) && formats.length > 0 && formats.every((format) => (
    format && typeof format === 'object' &&
    ['appVersion', 'documentVersion', 'compatibilityVersion'].every((key) => format[key] !== undefined && format[key] !== null)
  ));
}

export function derivePublishedCompatibilityMatrix({ derivationCommit, evidenceIndexHash, corpusRows = [], nativeRows = [], generatedAt }) {
  if (!OID.test(derivationCommit) || !HASH.test(evidenceIndexHash)) throw new Error('invalid compatibility evidence identity');
  if (typeof generatedAt !== 'string' || Number.isNaN(Date.parse(generatedAt))) throw new Error('compatibility generatedAt is invalid');
  const corpus = exactPassingRows(corpusRows, 'corpus');
  const native = exactPassingRows(nativeRows, 'native');
  const releaseLines = ROLES.map((supportRole) => {
    const left = corpus.get(supportRole); const right = native.get(supportRole);
    if (!left || !right || left.releaseLine !== right.releaseLine) throw new Error(`missing matching evidence for ${supportRole}`);
    if (!validObservedFormats(left.observedFormats)) throw new Error(`missing observed formats for ${supportRole}`);
    return { supportRole, releaseLine: left.releaseLine, observedFormats: structuredClone(left.observedFormats), corpusEvidenceHash: left.evidenceHash, macosEvidenceHash: right.evidenceHash };
  });
  return { schemaVersion: 'pixelrosetta.published-compatibility-matrix.v1', status: 'pass', derivationCommit, evidenceIndexHash, generatedAt, releaseLines };
}

export function deriveRuntimeCompatibilityMatrix(published) {
  if (published?.status !== 'pass' || published.releaseLines?.length !== 3) throw new Error('published compatibility matrix is not complete');
  return { schemaVersion: 'pixelrosetta.sketch-compatibility-matrix.v1', status: 'proven', derivationCommit: published.derivationCommit, evidenceIndexHash: published.evidenceIndexHash, releases: published.releaseLines.map(({ supportRole, releaseLine, observedFormats }) => ({ supportRole, releaseLine, observedFormats })) };
}
