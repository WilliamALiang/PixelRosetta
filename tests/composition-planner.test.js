import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  AGENT_DECISION_CONTRACT_VERSION,
  COMPOSITION_PLAN_SCHEMA_VERSION,
  createCompositionPlan,
  validateCompositionAgentDecisionPatch
} from '../src/codegen/binding/composition-planner.js';

function structuredCardSpec() {
  return {
    layoutTree: {
      id: 'root',
      name: 'Root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [
        {
          id: 'card',
          name: 'Card',
          sourceLayerIds: ['card'],
          type: 'group',
          geometry: { x: 24, y: 96, width: 327, height: 240 },
          styles: { fills: ['#ffffff'], radius: 12 },
          children: [
            {
              id: 'card-header',
              name: 'Card Header',
              sourceLayerIds: ['card-header'],
              type: 'text',
              geometry: { x: 40, y: 112, width: 200, height: 24 },
              text: { content: 'Account' },
              children: []
            },
            {
              id: 'status-icon',
              name: 'Status Icon',
              sourceLayerIds: ['status-icon'],
              type: 'group',
              geometry: { x: 304, y: 112, width: 24, height: 24 },
              asset: { id: 'asset-status-icon', path: 'assets/status-icon.png', replacement: true },
              children: [{
                id: 'status-vector-child',
                name: 'Vector',
                sourceLayerIds: ['status-vector-child'],
                type: 'shape',
                geometry: { x: 304, y: 112, width: 24, height: 24 },
                children: []
              }]
            },
            {
              id: 'card-body',
              name: 'Card Body',
              sourceLayerIds: ['card-body'],
              type: 'text',
              geometry: { x: 40, y: 168, width: 240, height: 60 },
              text: { content: 'Balance details' },
              children: []
            },
            {
              id: 'primary-button',
              name: 'Primary Button',
              sourceLayerIds: ['primary-button'],
              type: 'group',
              geometry: { x: 40, y: 284, width: 120, height: 36 },
              styles: { fills: ['#1677ff'], radius: 18 },
              children: [{
                id: 'button-label',
                name: 'Button Label',
                sourceLayerIds: ['button-label'],
                type: 'text',
                geometry: { x: 72, y: 292, width: 56, height: 20 },
                text: { content: 'Pay' },
                children: []
              }]
            }
          ]
        }
      ]
    },
    assets: [{ id: 'asset-status-icon', path: 'assets/status-icon.png' }]
  };
}

function ambiguousServiceSpec() {
  return {
    layoutTree: {
      id: 'root',
      name: 'Root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 375, height: 812 },
      children: [{
        id: 'service-section',
        name: '服务区',
        sourceLayerIds: ['service-section'],
        type: 'group',
        geometry: { x: 16, y: 120, width: 343, height: 180 },
        styles: { fills: ['#ffffff'], radius: 12 },
        children: [
          {
            id: 'service-title',
            name: '标题',
            sourceLayerIds: ['service-title'],
            type: 'text',
            geometry: { x: 32, y: 136, width: 120, height: 24 },
            text: { content: '保障服务' },
            children: []
          },
          {
            id: 'service-icon',
            name: '编组 12',
            sourceLayerIds: ['service-icon'],
            type: 'group',
            geometry: { x: 312, y: 136, width: 24, height: 24 },
            asset: { id: 'asset-service-icon', path: 'assets/service-icon.png', replacement: true },
            children: []
          },
          {
            id: 'service-body',
            name: '正文',
            sourceLayerIds: ['service-body'],
            type: 'text',
            geometry: { x: 32, y: 184, width: 260, height: 44 },
            text: { content: '服务说明' },
            children: []
          }
        ]
      }]
    }
  };
}

test('createCompositionPlan summarizes selected component props and slots', () => {
  const plan = createCompositionPlan({
    bindingReport: {
      decisions: [{
        semanticNode: {
          id: 'semantic-card',
          role: 'card',
          sourceLayerIds: ['card']
        },
        selected: { library: 'ant-design-vue', component: 'ACard', confidence: 0.91 },
        binding: {
          props: { bordered: true },
          attrs: { 'data-source-layer-ids': 'card' },
          slots: { default: 'Body' },
          reasons: ['role-match']
        },
        slotAssignments: [
          { slot: 'title', sourceLayerIds: ['title'], content: { text: 'Revenue' }, confidence: 0.9, reasons: ['region.header'] },
          { slot: 'default', sourceLayerIds: ['body'], content: { text: 'Body' }, confidence: 0.9, reasons: ['region.body'] }
        ],
        candidates: [{ library: 'ant-design-vue', component: 'ACard' }],
        fallback: false,
        reasons: ['role-match']
      }]
    }
  });

  assert.equal(plan.schemaVersion, COMPOSITION_PLAN_SCHEMA_VERSION);
  assert.equal(plan.summary.entryCount, 1);
  assert.equal(plan.summary.boundCount, 1);
  assert.equal(plan.summary.propCount, 1);
  assert.equal(plan.summary.slotCount, 2);
  assert.equal(plan.entries[0].selected.component, 'ACard');
  assert.deepEqual(plan.entries[0].props, [{ name: 'bordered', value: true }]);
  assert.deepEqual(plan.entries[0].slots.map((slot) => slot.slot), ['title', 'default']);
});

test('createCompositionPlan records fallback entries and invalid input diagnostics', () => {
  const fallback = createCompositionPlan({
    bindingReport: {
      decisions: [{
        semanticNode: { id: 'semantic-unknown', role: 'container', sourceLayerIds: ['unknown'] },
        selected: null,
        binding: { element: 'div', slots: { default: 'Fallback' }, reasons: ['below-threshold'] },
        candidates: [],
        fallback: true,
        reasons: ['below-threshold']
      }]
    }
  });
  const invalid = createCompositionPlan({ bindingReport: {} });

  assert.equal(fallback.entries[0].status, 'fallback');
  assert.equal(fallback.summary.fallbackCount, 1);
  assert.equal(invalid.diagnostics[0].code, 'compositionPlan.bindingReportInvalid');
});

test('createCompositionPlan builds slots and asset leaves from the structured layout tree', () => {
  const plan = createCompositionPlan(structuredCardSpec(), {
    componentLibraries: ['ant-design-vue', 'vant']
  });

  const card = plan.nodes.find((node) => node.name === 'Card');
  const icon = plan.nodes.find((node) => node.name === 'Status Icon');

  assert.equal(plan.source, 'layoutTree');
  assert.deepEqual(plan.componentLibraries, ['ant-design-vue', 'vant']);
  assert.equal(card.slots.header.length, 1);
  assert.equal(card.slots.default.length, 1);
  assert.equal(card.slots.footer.length, 1);
  assert.equal(card.slots.icon.length, 1);
  assert.equal(icon.decision, 'design-asset');
  assert.deepEqual(icon.children, []);
});

test('createCompositionPlan ignores singular componentLibrary and keeps theme decisions first', () => {
  const plan = createCompositionPlan(structuredCardSpec(), {
    componentLibraries: ['ant-design-vue', 'vant'],
    componentLibrary: 'ant-design-vue',
    themeResults: {
      'ant-design-vue': {
        themeDelta: {
          controlHeight: {
            target: 28,
            strategy: 'theme-token',
            path: 'theme.token.controlHeight'
          }
        }
      }
    },
    sharedOverrides: {
      borderRadius: 10
    }
  });

  assert.deepEqual(plan.componentLibraries, ['ant-design-vue', 'vant']);
  assert.ok(plan.diagnostics.some((diagnostic) => diagnostic.code === 'componentLibrary.singularIgnored'));
  assert.equal(plan.styleStrategy.themeFirst, true);
  assert.equal(plan.styleStrategy.decisions[0].strategy, 'theme-token');
  assert.equal(plan.styleStrategy.decisions[1].strategy, 'shared-override');
});

test('createCompositionPlan rejects debug flat preview as a composition source', () => {
  const plan = createCompositionPlan(structuredCardSpec(), {
    source: 'debug-flat-preview'
  });

  assert.equal(plan.source, 'layoutTree');
  assert.ok(plan.diagnostics.some((diagnostic) => diagnostic.code === 'compositionPlan.debugFlatPreviewRejected'));
});

test('createCompositionPlan emits agent review guidance for ambiguous structure and slots', () => {
  const plan = createCompositionPlan(ambiguousServiceSpec(), {
    componentLibraries: ['ant-design-vue', 'vant']
  });

  const review = plan.agentReviewItems.find((item) => item.nodeId === 'service-section');

  assert.equal(plan.agentGuidance.processingModel, 'rules-first-agent-review');
  assert.equal(plan.agentDecisionContract.schemaVersion, AGENT_DECISION_CONTRACT_VERSION);
  assert.equal(plan.agentDecisionContract.outputKind, 'structured-decision-patch');
  assert.equal(plan.agentDecisionContract.rendererAuthority, 'rule-compiler-only');
  assert.ok(plan.agentDecisionContract.allowedActions.includes('override-role'));
  assert.ok(plan.agentDecisionContract.allowedActions.includes('remap-slots'));
  assert.ok(plan.agentDecisionContract.requiredFields.includes('evidenceRefs'));
  assert.ok(plan.agentDecisionContract.immutablePaths.includes('agentReviewItems[].immutableFacts'));
  assert.ok(plan.agentDecisionContract.prohibitedWrites.includes('dom'));
  assert.ok(plan.agentDecisionContract.prohibitedWrites.includes('vue-code'));
  assert.ok(plan.agentGuidance.ruleOwned.includes('geometry-and-style-extraction'));
  assert.ok(plan.agentGuidance.agentOwned.includes('container-role-confirmation'));
  assert.ok(plan.summary.agentReviewCount >= 1);
  assert.equal(review.reviewType, 'structure-semantics');
  assert.equal(review.ruleDecision.role, 'container');
  assert.ok(review.ruleDecision.confidence < 0.8);
  assert.ok(review.agentDecisionSchema.allowedRoles.includes('card'));
  assert.ok(review.agentDecisionSchema.allowedRoles.includes('icon-text'));
  assert.ok(review.agentDecisionSchema.allowedRoles.includes('shortcut'));
  assert.ok(review.agentDecisionSchema.allowedActions.includes('remap-slots'));
  assert.equal(review.agentDecisionSchema.outputKind, plan.agentDecisionContract.outputKind);
  assert.deepEqual(review.agentDecisionSchema.requiredFields, plan.agentDecisionContract.requiredFields);
  assert.ok(review.constraints.includes('use-layoutTree-not-debug-flat-preview'));
  assert.ok(review.constraints.includes('preserve-design-asset-leaves'));
  assert.deepEqual(plan.agentGuidance.decisionBoundary.immutableFacts, [
    'geometry',
    'styles',
    'text-content',
    'asset-bindings',
    'source-layer-ids',
    'visibility',
    'paint-order'
  ]);
  assert.deepEqual(plan.agentGuidance.decisionBoundary.reviewableDecisions, [
    'container-role',
    'component-selection',
    'slot-mapping',
    'theme-vs-shared-style-strategy'
  ]);
  assert.deepEqual(review.immutableFacts.geometry, { x: 16, y: 120, width: 343, height: 180 });
  assert.deepEqual(review.immutableFacts.styles, { fill: '#ffffff', radius: 12 });
  assert.deepEqual(review.immutableFacts.textContent.map((entry) => entry.text), [
    '保障服务',
    '服务说明'
  ]);
  assert.deepEqual(review.immutableFacts.sourceLayerIds, ['service-section']);
  assert.deepEqual(review.immutableFacts.childOrder.map((child) => child.sourceLayerIds[0]), [
    'service-title',
    'service-icon',
    'service-body'
  ]);
  assert.deepEqual(review.reviewableDecisions.roleCandidates, review.agentDecisionSchema.allowedRoles);
  assert.deepEqual(review.reviewableDecisions.slotCandidates, review.slotCandidates);
  assert.ok(review.agentDecisionSchema.prohibitedActions.includes('mutate-immutable-facts'));
  assert.ok(review.agentDecisionSchema.prohibitedActions.includes('replace-design-asset-with-unverified-icon'));
  assert.deepEqual(review.slotCandidates.header.map((slot) => slot.sourceLayerIds[0]), ['service-title']);
  assert.deepEqual(review.slotCandidates.icon.map((slot) => slot.sourceLayerIds[0]), ['service-icon']);
  assert.deepEqual(review.slotCandidates.default.map((slot) => slot.sourceLayerIds[0]), ['service-body']);
});

test('validateCompositionAgentDecisionPatch enforces bounded agent semantic patches', () => {
  const plan = createCompositionPlan(ambiguousServiceSpec(), {
    componentLibraries: ['ant-design-vue', 'vant']
  });
  const validPatch = {
    schemaVersion: AGENT_DECISION_CONTRACT_VERSION,
    outputKind: 'structured-decision-patch',
    decisions: [{
      nodeId: 'service-section',
      action: 'remap-slots',
      confidence: 0.86,
      reasons: ['visual header/body/icon grouping is preserved'],
      evidenceRefs: [
        'agentReviewItems[0].immutableFacts.childOrder',
        'agentReviewItems[0].reviewableDecisions.slotCandidates'
      ],
      slotAssignments: {
        header: ['service-title'],
        icon: ['service-icon'],
        default: ['service-body']
      }
    }]
  };
  const invalidPatch = {
    schemaVersion: 'wrong',
    outputKind: 'vue-code',
    decisions: [{
      nodeId: 'missing-node',
      action: 'write-vue',
      confidence: 1.4,
      reasons: [],
      evidenceRefs: [],
      vueCode: '<template><AButton /></template>',
      immutableFacts: { geometry: { x: 0 } },
      sourceLayerIds: ['rewritten'],
      slotAssignments: {
        icon: ['unknown-layer']
      }
    }]
  };
  const staleEvidencePatch = {
    schemaVersion: AGENT_DECISION_CONTRACT_VERSION,
    outputKind: 'structured-decision-patch',
    decisions: [{
      nodeId: 'service-section',
      action: 'remap-slots',
      confidence: 0.74,
      reasons: ['references stale evidence paths'],
      evidenceRefs: [
        'agentReviewItems[99].immutableFacts.childOrder',
        'agentReviewItems[0].immutableFacts.missingFact',
        'agentReviewItems[0].reviewableDecisions.missingDecision'
      ],
      slotAssignments: {
        header: ['service-title']
      }
    }]
  };

  assert.deepEqual(validateCompositionAgentDecisionPatch(plan, validPatch), []);

  const diagnostics = validateCompositionAgentDecisionPatch(plan, invalidPatch);
  const codes = diagnostics.map((diagnostic) => diagnostic.code);

  assert.ok(codes.includes('compositionAgent.patchSchemaInvalid'));
  assert.ok(codes.includes('compositionAgent.outputKindInvalid'));
  assert.ok(codes.includes('compositionAgent.nodeMissing'));
  assert.ok(codes.includes('compositionAgent.actionUnsupported'));
  assert.ok(codes.includes('compositionAgent.evidenceRefsMissing'));
  assert.ok(codes.includes('compositionAgent.confidenceInvalid'));
  assert.ok(codes.includes('compositionAgent.reasonsMissing'));
  assert.ok(codes.includes('compositionAgent.prohibitedWrite'));
  assert.ok(codes.includes('compositionAgent.sourceTextRejected'));
  assert.ok(codes.includes('compositionAgent.slotSourceLayerUnknown'));
  assert.ok(diagnostics.every((diagnostic) => diagnostic.severity === 'block'));

  const staleEvidenceDiagnostics = validateCompositionAgentDecisionPatch(plan, staleEvidencePatch);
  const staleCodes = staleEvidenceDiagnostics.map((diagnostic) => diagnostic.code);

  assert.ok(staleCodes.includes('compositionAgent.evidenceReviewItemMissing'));
  assert.ok(staleCodes.includes('compositionAgent.evidencePathMissing'));
  assert.equal(staleEvidenceDiagnostics.length, 3);
});

test('public docs and types mention composition planner', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const types = await readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8');

  assert.match(readme, /createCompositionPlan/);
  assert.match(readme, /pixelrosetta\.composition-plan\.v1/);
  assert.match(readme, /pixelrosetta\.composition-agent-decision\.v1/);
  assert.match(readme, /agentDecisionContract/);
  assert.match(readme, /validateCompositionAgentDecisionPatch/);
  assert.match(readme, /immutableFacts/);
  assert.match(readme, /reviewableDecisions/);
  assert.match(types, /AGENT_DECISION_CONTRACT_VERSION/);
  assert.match(types, /COMPOSITION_PLAN_SCHEMA_VERSION/);
  assert.match(types, /createCompositionPlan/);
  assert.match(types, /validateCompositionAgentDecisionPatch/);
});
