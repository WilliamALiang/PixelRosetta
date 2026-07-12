import assert from 'node:assert/strict';
import { test } from 'node:test';

import { derivePublishedCompatibilityMatrix } from '../src/production/ga/compatibility.js';

const hash = (character) => `sha256:${character.repeat(64)}`;
const oid = (character) => character.repeat(40);
const roles = ['current', 'preceding-1', 'preceding-2'];

function evidence() {
  const corpusRows = roles.map((supportRole, index) => ({
    supportRole,
    releaseLine: `release-${index}`,
    status: 'pass',
    evidenceHash: hash('c'),
    observedFormats: [{ appVersion: `${100 - index}`, documentVersion: 140 - index, compatibilityVersion: 99 }]
  }));
  const nativeRows = corpusRows.map(({ supportRole, releaseLine }) => ({
    supportRole,
    releaseLine,
    status: 'pass',
    evidenceHash: hash('d')
  }));
  return {
    derivationCommit: oid('a'),
    evidenceIndexHash: hash('b'),
    corpusRows,
    nativeRows,
    generatedAt: '2026-07-13T00:00:00.000Z'
  };
}

test('requires exact independently hashed corpus and native rows', () => {
  const input = evidence();
  const result = derivePublishedCompatibilityMatrix(input);
  assert.ok(result.releaseLines.every((row) => row.corpusEvidenceHash === hash('c')));
  assert.ok(result.releaseLines.every((row) => row.macosEvidenceHash === hash('d')));
  assert.throws(() => derivePublishedCompatibilityMatrix({
    ...input,
    corpusRows: input.corpusRows.map((row, index) => index === 0 ? { ...row, evidenceHash: undefined } : row)
  }), /evidence hash/);
});

test('rejects duplicate roles, extra rows, and mismatched release identities', () => {
  const input = evidence();
  assert.throws(() => derivePublishedCompatibilityMatrix({
    ...input,
    corpusRows: [...input.corpusRows, { ...input.corpusRows[0] }]
  }), /exactly three/);
  assert.throws(() => derivePublishedCompatibilityMatrix({
    ...input,
    nativeRows: input.nativeRows.map((row, index) => index === 1 ? { ...row, supportRole: 'current' } : row)
  }), /role/);
  assert.throws(() => derivePublishedCompatibilityMatrix({
    ...input,
    nativeRows: input.nativeRows.map((row, index) => index === 2 ? { ...row, releaseLine: 'other' } : row)
  }), /matching evidence/);
});

test('rejects invalid generation identity instead of normalizing it', () => {
  const input = evidence();
  assert.throws(() => derivePublishedCompatibilityMatrix({ ...input, generatedAt: 'not-a-date' }), /generatedAt/);
  assert.throws(() => derivePublishedCompatibilityMatrix({
    ...input,
    corpusRows: input.corpusRows.map((row, index) => index === 0 ? { ...row, observedFormats: [] } : row)
  }), /observed formats/);
});
