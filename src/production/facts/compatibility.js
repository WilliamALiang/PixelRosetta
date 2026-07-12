import { readFile } from 'node:fs/promises';

const HASH = /^sha256:[a-f0-9]{64}$/;
export const SKETCH_COMPATIBILITY_MATRIX = Object.freeze(JSON.parse(await readFile(new URL('../../../fixtures/evaluation/sketch-format-matrix.json', import.meta.url), 'utf8')));

const issue = (code, message) => ({ code, severity: 'block', message });
const tupleKey = (value) => JSON.stringify([value.appVersion, value.documentVersion, value.compatibilityVersion, Object.hasOwn(value, 'build') ? value.build : null]);

export function readSketchFormat(meta = {}) {
  const value = { appVersion: meta.appVersion, documentVersion: meta.version, compatibilityVersion: meta.compatibilityVersion };
  if (meta.build !== undefined) value.build = meta.build;
  return value;
}

export function validateSketchCompatibilityMatrix(matrix) {
  const diagnostics = [];
  if (matrix?.schemaVersion !== 'pixelrosetta.sketch-compatibility-matrix.v1' || !['unproven', 'proven'].includes(matrix?.status) || !Array.isArray(matrix?.releases)) diagnostics.push(issue('schema.matrix.structure', 'Compatibility matrix structure is invalid.'));
  if (matrix?.status === 'unproven' && matrix.releases?.length) diagnostics.push(issue('schema.matrix.unprovenReleases', 'Unproven matrix cannot list releases.'));
  if (matrix?.status === 'proven' && !HASH.test(matrix.evidenceIndexHash ?? '')) diagnostics.push(issue('schema.matrix.evidenceIndexHash', 'Proven matrix requires an evidence index hash.'));
  const releases = matrix?.releases ?? [];
  for (const release of releases) if (!HASH.test(release.corpusEvidenceHash ?? '')) diagnostics.push(issue('schema.matrix.corpusEvidenceHash', 'Release corpus evidence hash is missing.'));
  const roles = releases.map(({ supportRole }) => supportRole); if (new Set(roles).size !== roles.length || (matrix?.status === 'proven' && JSON.stringify([...roles].sort()) !== JSON.stringify(['current', 'preceding-1', 'preceding-2']))) diagnostics.push(issue('schema.matrix.supportRoles', 'Support roles must be unique and complete.'));
  const tuples = releases.flatMap(({ observedFormats = [] }) => observedFormats.map(tupleKey)); if (new Set(tuples).size !== tuples.length) diagnostics.push(issue('schema.matrix.tupleDuplicate', 'Observed format tuples must be unique.'));
  return { valid: diagnostics.length === 0, diagnostics };
}

export function evaluateSketchCompatibility(format, matrix = SKETCH_COMPATIBILITY_MATRIX) {
  const validation = validateSketchCompatibilityMatrix(matrix); if (!validation.valid) return { status: 'blocked', release: null, diagnostics: validation.diagnostics };
  if (matrix.status !== 'proven') return { status: 'blocked', release: null, diagnostics: [issue('production.sketch.matrixUnproven', 'Sketch compatibility matrix has no release evidence.')] };
  if (typeof format?.appVersion !== 'string' || !Number.isSafeInteger(format.documentVersion) || !Number.isSafeInteger(format.compatibilityVersion) || (Object.hasOwn(format, 'build') && !Number.isSafeInteger(format.build))) return { status: 'blocked', release: null, diagnostics: [issue('production.sketch.metaInvalid', 'Sketch format metadata is incomplete or invalid.')] };
  for (const release of matrix.releases) if (release.observedFormats.some((value) => tupleKey(value) === tupleKey(format))) return { status: 'supported', release, diagnostics: [] };
  const observed = matrix.releases.flatMap(({ observedFormats }) => observedFormats); const fields = ['appVersion', 'documentVersion', 'compatibilityVersion', 'build']; const contradictory = observed.some((value) => fields.some((field) => Object.hasOwn(value, field) && Object.hasOwn(format, field) && value[field] === format[field]));
  return { status: 'blocked', release: null, diagnostics: [issue(contradictory ? 'production.sketch.formatContradictory' : 'production.sketch.formatUnsupported', contradictory ? 'Sketch format fields contradict every observed tuple.' : 'Sketch format tuple is not supported.')] };
}
