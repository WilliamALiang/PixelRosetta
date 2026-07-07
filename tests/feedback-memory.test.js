import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  FEEDBACK_MEMORY_SCHEMA_VERSION,
  componentMapFromFeedback,
  memoryForProject,
  mergeFeedbackMemories,
  mergeFeedbackMemory,
  normalizeFeedbackMemory,
  pruneFeedbackMemory,
  summarizeFeedbackMemory
} from '../src/codegen/memory/feedback.js';

const buttonSignature = {
  role: 'button',
  intent: 'primary-action',
  visualBucket: { height: 'medium', radius: 'medium', fillFamily: 'primary' }
};

function mappingRecord(overrides = {}) {
  return {
    id: 'feedback.button.ant',
    kind: 'component-mapping',
    status: 'approved',
    signature: buttonSignature,
    binding: {
      library: 'ant-design-vue',
      component: 'AButton',
      props: { type: 'primary' },
      slots: { default: 'text' },
      stylePolicy: {
        themeFirst: true,
        allowSharedOverride: true,
        allowComponentOverride: false
      }
    },
    evidence: ['human.accepted'],
    ...overrides
  };
}

test('mergeFeedbackMemory dedupes records by id and sorts deterministically', () => {
  const current = {
    projects: [
      {
        projectFingerprint: 'project-b',
        records: [mappingRecord({ id: 'feedback.z', binding: { library: 'vant', component: 'VanButton' } })]
      },
      {
        projectFingerprint: 'project-a',
        records: [mappingRecord({ id: 'feedback.b' })]
      }
    ]
  };
  const feedback = {
    projects: [{
      projectFingerprint: 'project-a',
      records: [
        mappingRecord({ id: 'feedback.c', binding: { library: 'vant', component: 'VanButton' } }),
        mappingRecord({ id: 'feedback.a' }),
        mappingRecord({ id: 'feedback.b', evidence: ['human.reconfirmed'] })
      ]
    }]
  };

  const merged = mergeFeedbackMemory({ current, feedback, projectFingerprint: 'project-a' });
  const projectA = memoryForProject(merged, 'project-a');

  assert.equal(merged.schemaVersion, FEEDBACK_MEMORY_SCHEMA_VERSION);
  assert.deepEqual(merged.projects.map((project) => project.projectFingerprint), ['project-a', 'project-b']);
  assert.deepEqual(projectA.records.map((record) => record.id), ['feedback.a', 'feedback.b', 'feedback.c']);
  assert.deepEqual(projectA.records.find((record) => record.id === 'feedback.b').evidence, ['human.reconfirmed']);
});

test('mergeFeedbackMemory rejects feedback from a different project fingerprint', () => {
  const merged = mergeFeedbackMemory({
    current: { projects: [{ projectFingerprint: 'project-a', records: [mappingRecord()] }] },
    feedback: { projects: [{ projectFingerprint: 'project-old', records: [mappingRecord({ id: 'feedback.old' })] }] },
    projectFingerprint: 'project-a'
  });
  const projectA = memoryForProject(merged, 'project-a');

  assert.deepEqual(projectA.records.map((record) => record.id), ['feedback.button.ant']);
  assert.ok(merged.diagnostics.some((diagnostic) => diagnostic.code === 'feedback.projectFingerprintMismatch'));
  assert.equal(memoryForProject(merged, 'project-old'), null);
});

test('componentMapFromFeedback converts approved mappings and emits rejected diagnostics', () => {
  const memory = normalizeFeedbackMemory({
    projects: [{
      projectFingerprint: 'project-a',
      records: [
        mappingRecord(),
        mappingRecord({
          id: 'feedback.button.vant.rejected',
          status: 'rejected',
          binding: { library: 'vant', component: 'VanButton' },
          reason: 'visual mismatch'
        })
      ]
    }]
  });

  const componentMap = componentMapFromFeedback(memory, 'project-a');

  assert.equal(componentMap.schemaVersion, 'pixelrosetta.component-map.v1');
  assert.equal(componentMap.projectFingerprint, 'project-a');
  assert.equal(componentMap.entries.length, 1);
  assert.deepEqual(componentMap.entries[0].signature, buttonSignature);
  assert.equal(componentMap.entries[0].binding.library, 'ant-design-vue');
  assert.ok(componentMap.entries[0].evidence.includes('feedback-memory:feedback.button.ant'));
  assert.ok(componentMap.diagnostics.some((diagnostic) => diagnostic.code === 'feedback.mappingRejected'));
});

test('normalizeFeedbackMemory preserves slot, theme, and style feedback records', () => {
  const memory = normalizeFeedbackMemory({
    projects: [{
      projectFingerprint: 'project-a',
      records: [
        { id: 'feedback.slot.card-header', kind: 'slot', status: 'approved', slot: 'header', accepts: ['text', 'icon'] },
        { id: 'feedback.theme.primary', kind: 'theme', status: 'approved', token: 'colorPrimary', value: '#1677ff' },
        { id: 'feedback.style.shared', kind: 'style', status: 'approved', selector: '.pr-button', properties: { height: '32px' } }
      ]
    }]
  });
  const project = memoryForProject(memory, 'project-a');

  assert.deepEqual(project.records.map((record) => record.kind), ['slot', 'style', 'theme']);
  assert.equal(project.records.find((record) => record.kind === 'slot').slot, 'header');
  assert.equal(project.records.find((record) => record.kind === 'theme').token, 'colorPrimary');
  assert.equal(project.records.find((record) => record.kind === 'style').properties.height, '32px');
  assert.equal(memoryForProject(memory, 'project-b'), null);
});

test('summarizeFeedbackMemory counts statuses, stale records, mismatches, and conflicts', () => {
  const memory = normalizeFeedbackMemory({
    projects: [
      {
        projectFingerprint: 'project-a',
        records: [
          mappingRecord({ id: 'feedback.a1', updatedAt: '2026-01-01T00:00:00.000Z' }),
          mappingRecord({
            id: 'feedback.a2',
            binding: { library: 'vant', component: 'VanButton' },
            updatedAt: '2026-06-01T00:00:00.000Z'
          }),
          mappingRecord({ id: 'feedback.rejected', status: 'rejected' }),
          { id: 'feedback.pending', kind: 'style', status: 'pending' }
        ]
      },
      {
        projectFingerprint: 'project-b',
        records: [mappingRecord({ id: 'feedback.other' })]
      }
    ]
  });

  const summary = summarizeFeedbackMemory(memory, {
    projectFingerprint: 'project-a',
    staleBefore: '2026-02-01T00:00:00.000Z'
  });

  assert.equal(summary.recordCount, 4);
  assert.equal(summary.approvedCount, 2);
  assert.equal(summary.rejectedCount, 1);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.staleCount, 1);
  assert.equal(summary.mismatchedProjectCount, 1);
  assert.equal(summary.conflictCount, 1);
});

test('pruneFeedbackMemory filters mismatched, stale, and rejected records deterministically', () => {
  const pruned = pruneFeedbackMemory({
    projects: [
      {
        projectFingerprint: 'project-a',
        records: [
          mappingRecord({ id: 'feedback.keep', updatedAt: '2026-06-01T00:00:00.000Z' }),
          mappingRecord({ id: 'feedback.stale', updatedAt: '2026-01-01T00:00:00.000Z' }),
          mappingRecord({ id: 'feedback.rejected', status: 'rejected', updatedAt: '2026-06-01T00:00:00.000Z' })
        ]
      },
      {
        projectFingerprint: 'project-b',
        records: [mappingRecord({ id: 'feedback.other' })]
      }
    ]
  }, {
    projectFingerprint: 'project-a',
    staleBefore: '2026-02-01T00:00:00.000Z',
    keepRejected: false
  });

  assert.deepEqual(pruned.projects.map((project) => project.projectFingerprint), ['project-a']);
  assert.deepEqual(pruned.projects[0].records.map((record) => record.id), ['feedback.keep']);
});

test('mergeFeedbackMemories keeps latest records and reports mismatched projects', () => {
  const merged = mergeFeedbackMemories([
    {
      projects: [{
        projectFingerprint: 'project-a',
        records: [mappingRecord({ id: 'feedback.same', evidence: ['old'], updatedAt: '2026-01-01T00:00:00.000Z' })]
      }]
    },
    {
      projects: [
        {
          projectFingerprint: 'project-a',
          records: [mappingRecord({ id: 'feedback.same', evidence: ['new'], updatedAt: '2026-06-01T00:00:00.000Z' })]
        },
        {
          projectFingerprint: 'project-b',
          records: [mappingRecord({ id: 'feedback.other' })]
        }
      ]
    }
  ], { projectFingerprint: 'project-a' });

  const project = memoryForProject(merged, 'project-a');

  assert.deepEqual(project.records.map((record) => record.id), ['feedback.same']);
  assert.deepEqual(project.records[0].evidence, ['new']);
  assert.ok(merged.diagnostics.some((entry) => entry.code === 'feedback.projectFingerprintMismatch'));
  assert.equal(memoryForProject(merged, 'project-b'), null);
});

test('public types and README document v11.4 feedback memory loop', async () => {
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

  assert.match(types, /FeedbackMemory/);
  assert.match(types, /feedbackMemoryFile\?: string \| null/);
  assert.match(readme, /v11\.4 Feedback Memory Loop/);
  assert.match(readme, /pixelrosetta\.feedback-memory\.v1/);
  assert.match(readme, /projectFingerprint/);
});
