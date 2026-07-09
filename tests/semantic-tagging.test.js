import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  SEMANTIC_TAGGING_SCHEMA_VERSION,
  createSemanticTaggingRequest,
  applySemanticTagsToPageSpec,
  validateSemanticTaggingPatch
} from '../src/semantic/tagging.js';
import { runSemanticTaggingLoop } from '../src/semantic/model-loop.js';

test('createSemanticTaggingRequest emits bounded candidates with immutable facts', () => {
  const pageSpec = {
    metadata: { page: { id: 'page-home', name: 'Home' } },
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      name: 'Home',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [
        {
          id: 'layout-search-box',
          sourceLayerIds: ['search-box'],
          type: 'group',
          name: '搜索框',
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          children: [
            {
              id: 'layout-search-bg',
              sourceLayerIds: ['search-bg'],
              type: 'shape',
              name: '矩形',
              shape: 'rounded-rect',
              geometry: { x: 149, y: 48, width: 130, height: 34 },
              styles: { fills: ['#ffffff'], radius: 17 },
              children: []
            },
            {
              id: 'layout-search-icon',
              sourceLayerIds: ['search-icon'],
              type: 'group',
              name: '搜索',
              geometry: { x: 153, y: 53, width: 24, height: 24 },
              children: []
            },
            {
              id: 'layout-placeholder',
              sourceLayerIds: ['placeholder'],
              type: 'text',
              name: '请输入内容',
              text: { content: '请输入内容' },
              geometry: { x: 183, y: 57, width: 60, height: 17 },
              children: []
            }
          ]
        }
      ]
    }
  };

  const request = createSemanticTaggingRequest(pageSpec);
  const candidate = request.candidates.find((item) => item.nodeId === 'layout-search-box');

  assert.equal(request.schemaVersion, SEMANTIC_TAGGING_SCHEMA_VERSION);
  assert.equal(candidate.immutableFacts.name, '搜索框');
  assert.deepEqual(candidate.immutableFacts.text, ['请输入内容']);
  assert.deepEqual(candidate.ruleHints, [
    'has-rounded-background',
    'has-leading-icon',
    'has-placeholder-text'
  ]);
  assert.ok(candidate.allowedRoles.includes('search-field'));
});

test('validateSemanticTaggingPatch accepts bounded roles and blocks immutable mutations', () => {
  const request = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    candidates: [
      {
        candidateId: 'tag-candidate-search-box',
        nodeId: 'layout-search-box',
        sourceLayerIds: ['search-box'],
        allowedRoles: ['search-field', 'input', 'unknown'],
        immutableFacts: {
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          text: ['请输入内容']
        }
      }
    ]
  };
  const patch = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    tags: [
      {
        candidateId: 'tag-candidate-search-box',
        role: 'search-field',
        confidence: 0.91,
        outputPreference: 'dom',
        evidence: ['rounded background', 'leading search icon', 'placeholder text'],
        immutableFacts: {
          geometry: { x: 149, y: 48, width: 131, height: 34 },
          text: ['请输入内容']
        }
      }
    ]
  };

  const report = validateSemanticTaggingPatch(request, patch);

  assert.equal(report.acceptedTags.length, 0);
  assert.equal(report.diagnostics[0].code, 'semanticTagging.immutableMutation');
});

test('validateSemanticTaggingPatch accepts high-confidence search-field tags', () => {
  const request = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    candidates: [
      {
        candidateId: 'tag-candidate-search-box',
        nodeId: 'layout-search-box',
        sourceLayerIds: ['search-box'],
        allowedRoles: ['search-field', 'input', 'unknown'],
        immutableFacts: {
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          text: ['请输入内容']
        }
      }
    ]
  };
  const patch = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    tags: [
      {
        candidateId: 'tag-candidate-search-box',
        role: 'search-field',
        confidence: 0.91,
        outputPreference: 'dom',
        evidence: ['rounded background', 'leading search icon', 'placeholder text']
      }
    ]
  };

  const report = validateSemanticTaggingPatch(request, patch);

  assert.equal(report.acceptedTags[0].role, 'search-field');
  assert.equal(report.acceptedTags[0].nodeId, 'layout-search-box');
  assert.deepEqual(report.diagnostics, []);
});

test('applySemanticTagsToPageSpec preserves facts and annotates target nodes', () => {
  const pageSpec = {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [
        {
          id: 'layout-search-box',
          sourceLayerIds: ['search-box'],
          type: 'group',
          geometry: { x: 149, y: 48, width: 130, height: 34 },
          children: []
        }
      ]
    }
  };

  const nextSpec = applySemanticTagsToPageSpec(pageSpec, [
    {
      nodeId: 'layout-search-box',
      sourceLayerIds: ['search-box'],
      role: 'search-field',
      confidence: 0.91,
      outputPreference: 'dom'
    }
  ]);

  assert.equal(nextSpec.layoutTree.children[0].semanticTag.role, 'search-field');
  assert.equal(nextSpec.layoutTree.children[0].geometry.width, 130);
  assert.equal(pageSpec.layoutTree.children[0].semanticTag, undefined);
  assert.equal(nextSpec.semanticTagging.acceptedTagCount, 1);
});

test('runSemanticTaggingLoop validates model JSON before applying tags', async () => {
  const pageSpec = {
    metadata: { page: { id: 'p', name: 'P' } },
    layoutTree: {
      id: 'root',
      type: 'frame',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 100, height: 100 },
      children: []
    }
  };
  const result = await runSemanticTaggingLoop({
    pageSpec,
    modelProvider: {
      async completeJson() {
        return { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION, tags: [] };
      }
    }
  });

  assert.equal(result.request.schemaVersion, SEMANTIC_TAGGING_SCHEMA_VERSION);
  assert.equal(result.validation.acceptedTags.length, 0);
  assert.equal(result.pageSpec.semanticTagging.acceptedTagCount, 0);
});
