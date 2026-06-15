import assert from 'node:assert/strict';
import { test } from 'node:test';

import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

function findComponent(node, sourceLayerId) {
  if (node.sourceLayerIds.includes(sourceLayerId)) {
    return node;
  }

  for (const child of node.children) {
    const match = findComponent(child, sourceLayerId);
    if (match) {
      return match;
    }
  }

  return null;
}

test('project config rules take priority over adapter defaults', async () => {
  const spec = await exportPageSpec(fixturePath, {
    adapter: 'html',
    config: {
      confidenceThreshold: 0.8,
      rules: [
        {
          id: 'project.primaryButton',
          match: {
            layerName: '/primary button/i',
            hasTextChild: true
          },
          mapTo: {
            role: 'Button',
            target: 'custom.PrimaryButton',
            props: { variant: 'primary' }
          },
          confidence: 0.97
        }
      ]
    }
  });

  const button = findComponent(spec.componentTree, 'primary-button');

  assert.equal(button.role, 'Button');
  assert.equal(button.target, 'custom.PrimaryButton');
  assert.equal(button.selectedRuleId, 'project.primaryButton');
  assert.equal(button.confidence, 0.97);
  assert.deepEqual(button.props, { variant: 'primary', label: 'Get started' });
  assert.deepEqual(button.sourceLayerIds, ['primary-button']);
  assert.deepEqual(
    button.candidates.map((candidate) => candidate.ruleId),
    ['project.primaryButton', 'html.default.button', 'heuristic.container']
  );
});

test('html adapter defaults map common component roles deterministically', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html' });

  const button = findComponent(spec.componentTree, 'primary-button');
  const image = findComponent(spec.componentTree, 'logo-image');

  assert.equal(button.role, 'Button');
  assert.equal(button.target, 'html.button');
  assert.equal(button.selectedRuleId, 'html.default.button');
  assert.equal(button.confidence, 0.9);
  assert.deepEqual(button.props, { label: 'Get started' });

  assert.equal(image.role, 'Image');
  assert.equal(image.target, 'html.img');
  assert.equal(image.selectedRuleId, 'html.default.image');
  assert.deepEqual(image.props, { alt: 'Logo', assetId: 'asset-logo' });
});

test('structural heuristics map text layers when no stronger rule matches', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html' });

  const title = findComponent(spec.componentTree, 'hero-title');

  assert.equal(title.role, 'Text');
  assert.equal(title.target, 'html.p');
  assert.equal(title.selectedRuleId, 'heuristic.text');
  assert.equal(title.confidence, 0.72);
  assert.deepEqual(title.props, { text: 'PixelRosetta' });
});

test('low confidence candidates become unmapped diagnostics instead of forced mappings', async () => {
  const spec = await exportPageSpec(fixturePath, {
    adapter: 'html',
    config: { confidenceThreshold: 0.95 }
  });

  const button = findComponent(spec.componentTree, 'primary-button');

  assert.equal(button.unmapped, true);
  assert.equal(button.target, null);
  assert.equal(button.selectedRuleId, null);
  assert.equal(button.confidence, 0);
  assert.deepEqual(
    spec.diagnostics.filter((diagnostic) => diagnostic.code === 'mapping.lowConfidence'),
    [
      {
        code: 'mapping.lowConfidence',
        severity: 'warning',
        message: 'Best mapping candidate heuristic.text scored 0.72 below threshold 0.95',
        path: 'componentTree.hero-title',
        sourceLayerIds: ['hero-title']
      },
      {
        code: 'mapping.lowConfidence',
        severity: 'warning',
        message: 'Best mapping candidate html.default.button scored 0.9 below threshold 0.95',
        path: 'componentTree.primary-button',
        sourceLayerIds: ['primary-button']
      },
      {
        code: 'mapping.lowConfidence',
        severity: 'warning',
        message: 'Best mapping candidate html.default.image scored 0.88 below threshold 0.95',
        path: 'componentTree.logo-image',
        sourceLayerIds: ['logo-image']
      }
    ]
  );
});
