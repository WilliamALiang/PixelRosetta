import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluateGaReadiness } from '../src/production/ga/readiness.js';

const hash = (character) => `sha256:${(character.charCodeAt(0) % 16).toString(16).repeat(64)}`;
const oid = (character) => character.repeat(40);
const roles = ['current', 'preceding-1', 'preceding-2'];

function passingInput() {
  const derivationCommit = oid('a');
  const finalCommit = oid('b');
  const evidenceIndexHash = hash('i');
  const finalFamilies = Object.fromEntries(['performance', 'e2e', 'security', 'package', 'supplyChain', 'ci'].map((name, index) => [name, {
    status: 'pass',
    skipped: 0,
    finalCommit,
    evidenceHash: hash(String.fromCharCode(99 + index))
  }]));
  return {
    packageVersion: '15.6.0',
    derivationCommit,
    finalCommit,
    evidenceIndexHash,
    compatibility: {
      status: 'pass', derivationCommit, evidenceIndexHash, evidenceHash: hash('k'),
      releaseLines: roles.map((supportRole) => ({ supportRole }))
    },
    corpus: { status: 'pass', passingRealFileCount: 51, passingArtboardCount: 434, skipped: 0, derivationCommit, evidenceHash: hash('l') },
    ...finalFamilies,
    replay: { status: 'pass', skipped: 0, publicApiMode: 'ordinary', derivationCommit, finalCommit, evidenceHash: hash('r') }
  };
}

test('requires every readiness family to be hash-bound to A or B', () => {
  const input = passingInput();
  assert.equal(evaluateGaReadiness(input).releaseEligible, true);
  for (const family of ['performance', 'e2e', 'security', 'package', 'supplyChain', 'ci']) {
    const changed = structuredClone(input);
    delete changed[family].evidenceHash;
    assert.equal(evaluateGaReadiness(changed).releaseEligible, false, family);
    assert.ok(evaluateGaReadiness(changed).diagnostics.some(({ code }) => code === `production.ga.${family}.identityInvalid`));
  }
});

test('blocks compatibility, corpus, or replay commit/hash drift', () => {
  const input = passingInput();
  for (const mutate of [
    (value) => { value.compatibility.evidenceIndexHash = hash('z'); },
    (value) => { value.corpus.derivationCommit = oid('c'); },
    (value) => { value.replay.finalCommit = oid('c'); },
    (value) => { delete value.replay.evidenceHash; }
  ]) {
    const changed = structuredClone(input);
    mutate(changed);
    assert.equal(evaluateGaReadiness(changed).releaseEligible, false);
  }
});

test('requires exactly one row for each evidenced compatibility role', () => {
  const input = passingInput();
  input.compatibility.releaseLines.push({ supportRole: 'current' });
  const result = evaluateGaReadiness(input);
  assert.equal(result.releaseEligible, false);
  assert.ok(result.diagnostics.some(({ code }) => code === 'production.ga.compatibility.rolesIncomplete'));
});
