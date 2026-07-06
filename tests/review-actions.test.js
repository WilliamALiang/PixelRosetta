import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { componentMapFromFeedback } from '../src/codegen/memory/feedback.js';
import {
  REVIEW_ACTIONS_SCHEMA_VERSION,
  reviewActionsToFeedbackMemory
} from '../src/codegen/review/actions.js';

test('reviewActionsToFeedbackMemory converts accepted and rejected actions', () => {
  const memory = reviewActionsToFeedbackMemory({
    projectFingerprint: 'sha256:project',
    actions: [
      {
        id: 'button-map',
        status: 'accepted',
        signature: { role: 'button', text: 'Continue' },
        binding: { library: 'vant', component: 'VanButton', props: { type: 'primary' } }
      },
      {
        id: 'card-map',
        kind: 'component-mapping',
        status: 'rejected',
        signature: { role: 'card' },
        binding: { library: 'ant-design-vue', component: 'ACard' },
        reason: 'Visual structure did not match'
      }
    ]
  });

  assert.equal(memory.schemaVersion, 'pixelrosetta.feedback-memory.v1');
  assert.equal(memory.sourceSchemaVersion, REVIEW_ACTIONS_SCHEMA_VERSION);
  assert.equal(memory.projects[0].projectFingerprint, 'sha256:project');
  assert.deepEqual(memory.projects[0].records.map((record) => record.status), ['approved', 'rejected']);
  const componentMap = componentMapFromFeedback(memory, 'sha256:project');
  assert.equal(componentMap.entries.length, 1);
  assert.equal(componentMap.entries[0].binding.component, 'VanButton');
});

test('reviewActionsToFeedbackMemory requires project fingerprint and valid statuses', () => {
  const missingProject = reviewActionsToFeedbackMemory({
    actions: [{ id: 'a', status: 'accepted' }]
  });
  const invalidStatus = reviewActionsToFeedbackMemory({
    projectFingerprint: 'sha256:project',
    actions: [{ id: 'a', status: 'maybe' }, { status: 'accepted' }]
  });

  assert.equal(missingProject.projects.length, 0);
  assert.equal(missingProject.diagnostics[0].code, 'reviewActions.projectFingerprintMissing');
  assert.equal(invalidStatus.projects[0].records.length, 0);
  assert.ok(invalidStatus.diagnostics.some((entry) => entry.code === 'reviewActions.statusInvalid'));
  assert.ok(invalidStatus.diagnostics.some((entry) => entry.code === 'reviewActions.idMissing'));
});

test('public docs and types mention review actions feedback export', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(readme, /reviewActionsToFeedbackMemory/);
  assert.match(readme, /pixelrosetta\.review-actions\.v1/);
  assert.match(types, /REVIEW_ACTIONS_SCHEMA_VERSION/);
  assert.match(types, /reviewActionsToFeedbackMemory/);
});
