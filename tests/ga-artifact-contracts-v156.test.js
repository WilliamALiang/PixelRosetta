import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  GA_PUBLICATION_STATE_SCHEMA_VERSION,
  GA_RELEASE_CHECK_SCHEMA_VERSION,
  PHASE_B_CORPUS_REPLAY_RECEIPT_SCHEMA_VERSION,
  validateProductionArtifact
} from '../src/production/contracts.js';

const cases = [
  ['phase-b-corpus-replay-receipt.v1.schema.json', PHASE_B_CORPUS_REPLAY_RECEIPT_SCHEMA_VERSION],
  ['ga-publication-state.v1.schema.json', GA_PUBLICATION_STATE_SCHEMA_VERSION],
  ['ga-release-check.v1.schema.json', GA_RELEASE_CHECK_SCHEMA_VERSION]
];

test('registers the terminal v15.6 artifact schemas', async () => {
  for (const [file, version] of cases) {
    const schema = JSON.parse(await readFile(new URL(`../src/schema/production/${file}`, import.meta.url), 'utf8'));
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.equal(schema.properties.schemaVersion.const, version);
    assert.equal(validateProductionArtifact(version, { schemaVersion: version }).valid, true);
    assert.equal(validateProductionArtifact(version, { schemaVersion: 'wrong' }).valid, false);
  }
});
