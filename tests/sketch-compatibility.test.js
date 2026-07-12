import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SKETCH_COMPATIBILITY_MATRIX, evaluateSketchCompatibility, readSketchFormat, validateSketchCompatibilityMatrix } from '../src/production/facts/compatibility.js';

const digest = (value) => `sha256:${value.repeat(64)}`;
const proven = { schemaVersion: 'pixelrosetta.sketch-compatibility-matrix.v1', status: 'proven', evidenceIndexHash: digest('d'), releases: [
  { supportRole: 'current', releaseLine: 'r3', observedFormats: [{ appVersion: '100.2', documentVersion: 146, compatibilityVersion: 99, build: 12345 }], corpusEvidenceHash: digest('a'), macosEvidenceHash: digest('b') },
  { supportRole: 'preceding-1', releaseLine: 'r2', observedFormats: [{ appVersion: '99.1', documentVersion: 145, compatibilityVersion: 98 }], corpusEvidenceHash: digest('c'), macosEvidenceHash: digest('e') },
  { supportRole: 'preceding-2', releaseLine: 'r1', observedFormats: [{ appVersion: '98.1', documentVersion: 144, compatibilityVersion: 97 }], corpusEvidenceHash: digest('f'), macosEvidenceHash: digest('1') }
] };

test('checked-in matrix is unproven and therefore blocks every format', () => {
  assert.deepEqual(SKETCH_COMPATIBILITY_MATRIX, { schemaVersion: 'pixelrosetta.sketch-compatibility-matrix.v1', status: 'unproven', releases: [] });
  assert.deepEqual(evaluateSketchCompatibility(readSketchFormat({ appVersion: '100.2', version: 146, compatibilityVersion: 99 })).diagnostics.map(({ code }) => code), ['production.sketch.matrixUnproven']);
});

test('proven matrix accepts only exact tuples and detects contradictions', () => {
  assert.equal(evaluateSketchCompatibility(readSketchFormat({ appVersion: '100.2', version: 146, compatibilityVersion: 99, build: 12345 }), proven).status, 'supported');
  assert.deepEqual(evaluateSketchCompatibility({ appVersion: '100.2', documentVersion: 999, compatibilityVersion: 99, build: 12345 }, proven).diagnostics.map(({ code }) => code), ['production.sketch.formatContradictory']);
  assert.deepEqual(evaluateSketchCompatibility({ appVersion: 'unlisted', documentVersion: 1, compatibilityVersion: 1 }, proven).diagnostics.map(({ code }) => code), ['production.sketch.formatUnsupported']);
});

test('matrix validator rejects duplicate roles, tuples, and missing hashes', () => {
  const invalid = structuredClone(proven); invalid.releases[1].supportRole = 'current'; invalid.releases[1].corpusEvidenceHash = ''; invalid.releases[1].observedFormats.push(structuredClone(invalid.releases[0].observedFormats[0]));
  assert.deepEqual(validateSketchCompatibilityMatrix(invalid).diagnostics.map(({ code }) => code), ['schema.matrix.corpusEvidenceHash', 'schema.matrix.supportRoles', 'schema.matrix.tupleDuplicate']);
});
