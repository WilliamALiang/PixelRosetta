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

test('createSemanticTaggingRequest includes visual facts needed for semantic classification', () => {
  const pageSpec = {
    metadata: { page: { id: 'page-card', name: 'Card' } },
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      name: 'Card',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [
        {
          id: 'layout-product-card',
          sourceLayerIds: ['product-card'],
          type: 'group',
          name: '优惠卡片',
          geometry: { x: 24, y: 96, width: 327, height: 116 },
          styles: {
            fills: ['#ffffff'],
            radius: 12,
            shadows: [{ x: 0, y: 8, blur: 24, spread: 0, color: '#00000014' }]
          },
          children: [
            {
              id: 'layout-cover',
              sourceLayerIds: ['cover'],
              type: 'image',
              name: '封面图',
              geometry: { x: 251, y: 112, width: 76, height: 76 },
              asset: {
                id: 'asset-cover',
                type: 'image',
                path: 'assets/cover.png',
                width: 152,
                height: 152,
                replacement: true
              },
              children: []
            },
            {
              id: 'layout-title',
              sourceLayerIds: ['title'],
              type: 'text',
              name: '标题',
              geometry: { x: 48, y: 120, width: 128, height: 24 },
              text: { content: '百万医疗' },
              styles: { fills: ['#1f2937'] },
              children: []
            }
          ]
        }
      ]
    }
  };

  const request = createSemanticTaggingRequest(pageSpec);
  const candidate = request.candidates.find((item) => item.nodeId === 'layout-product-card');
  const cover = candidate.immutableFacts.children.find((child) => child.nodeId === 'layout-cover');
  const title = candidate.immutableFacts.children.find((child) => child.nodeId === 'layout-title');

  assert.deepEqual(candidate.immutableFacts.styles.fills, ['#ffffff']);
  assert.equal(candidate.immutableFacts.styles.radius, 12);
  assert.equal(candidate.immutableFacts.styles.shadows.length, 1);
  assert.deepEqual(cover.geometry, { x: 251, y: 112, width: 76, height: 76 });
  assert.deepEqual(cover.sourceLayerIds, ['cover']);
  assert.deepEqual(cover.asset, {
    id: 'asset-cover',
    type: 'image',
    path: 'assets/cover.png',
    width: 152,
    height: 152,
    replacement: true
  });
  assert.deepEqual(title.text, ['百万医疗']);
  assert.deepEqual(title.styles.fills, ['#1f2937']);
});

test('createSemanticTaggingRequest bounds visual fact text and child summaries', () => {
  const children = Array.from({ length: 8 }, (_, index) => ({
    id: `layout-item-${index}`,
    sourceLayerIds: [`item-${index}`],
    type: 'group',
    name: `Item ${index}`,
    geometry: { x: 0, y: index * 20, width: 120, height: 18 },
    children: [
      {
        id: `layout-item-${index}-text-a`,
        sourceLayerIds: [`item-${index}-text-a`],
        type: 'text',
        name: `Text A ${index}`,
        text: { content: `Text A ${index}` },
        geometry: { x: 0, y: index * 20, width: 60, height: 18 },
        children: []
      },
      {
        id: `layout-item-${index}-text-b`,
        sourceLayerIds: [`item-${index}-text-b`],
        type: 'text',
        name: `Text B ${index}`,
        text: { content: `Text B ${index}` },
        geometry: { x: 64, y: index * 20, width: 60, height: 18 },
        children: []
      }
    ]
  }));
  const pageSpec = {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      name: 'Bounded',
      geometry: { x: 0, y: 0, width: 320, height: 240 },
      children: [{
        id: 'layout-list',
        sourceLayerIds: ['list'],
        type: 'group',
        name: 'Long List',
        geometry: { x: 16, y: 16, width: 180, height: 200 },
        children
      }]
    }
  };

  const request = createSemanticTaggingRequest(pageSpec, {
    maxCandidateTextFacts: 3,
    maxChildFacts: 2,
    maxChildTextFacts: 1
  });
  const candidate = request.candidates.find((item) => item.nodeId === 'layout-list');

  assert.deepEqual(candidate.immutableFacts.text, ['Text A 0', 'Text B 0', 'Text A 1']);
  assert.equal(candidate.immutableFacts.children.length, 2);
  assert.deepEqual(candidate.immutableFacts.children[0].text, ['Text A 0']);
  assert.deepEqual(candidate.immutableFacts.children[1].text, ['Text A 1']);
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

test('runSemanticTaggingLoop sends high-fidelity guidance and reports semantic coverage', async () => {
  const pageSpec = {
    metadata: { page: { id: 'home', name: 'Home' } },
    layoutTree: {
      id: 'root',
      type: 'frame',
      sourceLayerIds: ['root'],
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
              name: '背景',
              shape: 'rounded-rect',
              geometry: { x: 149, y: 48, width: 130, height: 34 },
              styles: { fills: ['#ffffff'], radius: 17 },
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
        },
        {
          id: 'layout-promo-card',
          sourceLayerIds: ['promo-card'],
          type: 'group',
          name: '促销卡片',
          geometry: { x: 24, y: 160, width: 327, height: 116 },
          styles: { fills: ['#ffffff'], radius: 12 },
          children: [
            {
              id: 'layout-promo-image',
              sourceLayerIds: ['promo-image'],
              type: 'image',
              name: '券图片',
              geometry: { x: 251, y: 178, width: 76, height: 76 },
              asset: {
                id: 'asset-coupon',
                type: 'image',
                path: 'assets/coupon.png',
                width: 152,
                height: 152,
                replacement: true
              },
              children: []
            },
            {
              id: 'layout-promo-title',
              sourceLayerIds: ['promo-title'],
              type: 'text',
              name: '百万医疗',
              text: { content: '百万医疗' },
              geometry: { x: 48, y: 182, width: 128, height: 24 },
              children: []
            }
          ]
        }
      ]
    }
  };
  let modelCall = null;
  const result = await runSemanticTaggingLoop({
    pageSpec,
    modelProvider: {
      async completeJson(input) {
        modelCall = input;
        const search = input.request.candidates.find((candidate) => candidate.nodeId === 'layout-search-box');
        return {
          schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
          tags: [
            {
              candidateId: search.candidateId,
              role: 'search-field',
              confidence: 0.93,
              outputPreference: 'dom',
              evidence: ['placeholder text and rounded input-like background']
            }
          ]
        };
      }
    },
    options: { maxUncoveredCandidates: 3 }
  });

  assert.match(modelCall.system, /form controls/i);
  assert.match(modelCall.system, /preserve bitmap\/image\/asset/i);
  assert.equal(modelCall.task, 'semantic-tagging');
  assert.equal(result.summary.candidateCount, result.request.candidates.length);
  assert.equal(result.summary.returnedTagCount, 1);
  assert.equal(result.summary.acceptedTagCount, 1);
  assert.equal(result.summary.rejectedTagCount, 0);
  assert.equal(result.summary.roleCounts['search-field'], 1);
  assert.equal(result.summary.outputPreferenceCounts.dom, 1);
  assert.equal(result.summary.uncoveredImportantCandidateCount, 1);
  assert.deepEqual(result.summary.uncoveredImportantCandidates.map((candidate) => candidate.nodeId), [
    'layout-promo-card'
  ]);
  assert.deepEqual(result.summary.uncoveredImportantCandidates[0].reasons, [
    'composite-with-asset',
    'composite-with-text',
    'styled-composite'
  ]);
});
