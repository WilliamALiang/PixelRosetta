import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  COMPONENT_BINDING_PROTOCOL_VERSION,
  bindingFallback,
  libraryBinding,
  normalizeBindingConfig
} from '../src/codegen/binding/protocol.js';
import { antDesignVueAdapter } from '../src/codegen/binding/adapters/ant-design-vue.js';
import { vantAdapter } from '../src/codegen/binding/adapters/vant.js';
import { bindSemanticNode } from '../src/codegen/binding/engine.js';
import { semanticNodeFromLayoutNode, semanticTreeFromPageSpec } from '../src/codegen/binding/semantic.js';
import {
  compareRankedCandidates,
  scoreComponentCandidate
} from '../src/codegen/binding/ranking.js';
import { assignNamedSlots, assignSlots } from '../src/codegen/binding/slots.js';
import { resolveStyleForComponent } from '../src/codegen/binding/style-policy.js';
import {
  STYLE_STRATEGY_SCHEMA_VERSION,
  buildStyleStrategyReport,
  resolveStyleStrategyForDecision
} from '../src/codegen/binding/style-strategy.js';
import { analyzeThemeDelta, builtInAdapters, resolveEffectiveTheme } from '../src/codegen/binding/theme.js';
import { buildComponentMap } from '../src/codegen/integration/component-map.js';
import { exportPageSpec } from '../src/core/pipeline.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('binding protocol normalizes a multi-library registry', () => {
  const config = normalizeBindingConfig({
    componentLibraries: [
      { id: 'ant-design-vue', priority: 80 },
      { id: 'vant', priority: 60 }
    ],
    threshold: 0.9
  });

  assert.equal(config.protocolVersion, COMPONENT_BINDING_PROTOCOL_VERSION);
  assert.equal(config.threshold, 0.9);
  assert.deepEqual(config.componentLibraries.map((library) => library.id), ['ant-design-vue', 'vant']);
});

test('binding protocol creates auditable library and fallback results', () => {
  const candidates = [
    { library: 'ant-design-vue', component: 'AButton', confidence: 0.91 },
    { library: 'vant', component: 'VanButton', confidence: 0.64 }
  ];
  const selected = libraryBinding({
    library: 'ant-design-vue',
    component: 'AButton',
    importSpec: { source: 'ant-design-vue', name: 'Button', as: 'AButton' },
    props: { type: 'primary' },
    attrs: { 'data-source-layer-ids': 'primary-button' },
    slots: { default: 'Submit' },
    confidence: 0.91,
    reasons: ['role.button'],
    candidates
  });

  assert.equal(selected.kind, 'library-component');
  assert.equal(selected.protocolVersion, COMPONENT_BINDING_PROTOCOL_VERSION);
  assert.equal(selected.fallback, false);
  assert.equal(selected.import.as, 'AButton');
  assert.deepEqual(selected.candidates, candidates);

  const fallback = bindingFallback({
    node: { sourceLayerIds: ['primary-button'] },
    element: 'button',
    confidence: 0.5,
    reasons: ['below-threshold'],
    candidates
  });

  assert.equal(fallback.kind, 'dom-fallback');
  assert.equal(fallback.fallback, true);
  assert.deepEqual(fallback.sourceLayerIds, ['primary-button']);
  assert.deepEqual(fallback.candidates, candidates);
  assert.deepEqual(bindingFallback({ node: { sourceLayerIds: ['primary-button'] } }).candidates, []);
});

test('component ranking explains role, intent, visual, priority, and memory signals', () => {
  const semanticNode = {
    role: 'button',
    intent: 'primary-action',
    visual: { height: 28, radius: 8, fill: '#1677ff' }
  };
  const result = scoreComponentCandidate({
    adapter: antDesignVueAdapter,
    component: antDesignVueAdapter.components.find((component) => component.name === 'AButton'),
    semanticNode,
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.82
    }),
    memoryMatch: { evidence: ['memory.previous-choice'] }
  });

  assert.equal(result.confidence > 0.9, true);
  assert.equal(result.scoreBreakdown.role, 0.76);
  assert.equal(result.scoreBreakdown.intent, 0.1);
  assert.equal(result.scoreBreakdown.visual, 0.05);
  assert.equal(result.scoreBreakdown.priority, 0.08);
  assert.equal(result.scoreBreakdown.memory, 0.04);
  assert.ok(result.reasons.includes('role.button'));
  assert.ok(result.reasons.includes('intent.primary-action'));
  assert.ok(result.reasons.includes('visual.fill.primary'));
  assert.ok(result.reasons.includes('library.priority.80'));
  assert.ok(result.reasons.includes('binding-memory.match'));
});

test('component ranking comparator is deterministic for equal confidence candidates', () => {
  const sorted = [
    { library: 'vant', component: 'VanButton', confidence: 0.9, memoryMatched: false, priority: 60 },
    { library: 'ant-design-vue', component: 'AButton', confidence: 0.9, memoryMatched: false, priority: 60 }
  ].sort(compareRankedCandidates);

  assert.equal(sorted[0].library, 'ant-design-vue');
  assert.equal(sorted[0].component, 'AButton');
});

test('semantic nodes infer button semantics from real Page Spec layout facts', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html', profile: 'default' });
  const primaryButton = spec.layoutTree.children.find((node) => node.sourceLayerIds?.includes('primary-button'));
  const semantic = semanticNodeFromLayoutNode(primaryButton);

  assert.equal(semantic.role, 'button');
  assert.equal(semantic.intent, 'primary-action');
  assert.equal(semantic.content.text, 'Get started');
  assert.equal(semantic.visual.width, 168);
  assert.equal(semantic.visual.fill, '#2563eb');
  assert.deepEqual(semantic.sourceLayerIds, ['primary-button']);
});

test('semantic nodes prefer validated semantic tags over local role inference', () => {
  const semantic = semanticNodeFromLayoutNode({
    id: 'layout-search-box',
    type: 'group',
    name: '搜索框',
    sourceLayerIds: ['search-box'],
    geometry: { x: 149, y: 48, width: 130, height: 34 },
    semanticTag: {
      role: 'search-field',
      confidence: 0.91,
      outputPreference: 'dom',
      evidence: ['semantic-tagging.accepted']
    },
    children: [
      {
        id: 'layout-search-bg',
        type: 'shape',
        name: '矩形',
        sourceLayerIds: ['search-bg'],
        geometry: { x: 149, y: 48, width: 130, height: 34 },
        styles: { fills: ['#ffffff'], radius: 17 },
        children: []
      },
      {
        id: 'layout-placeholder',
        type: 'text',
        name: '请输入内容',
        sourceLayerIds: ['placeholder'],
        text: { content: '请输入内容', fontSize: 12, fontWeight: 400, lineHeight: 17 },
        geometry: { x: 183, y: 57, width: 60, height: 17 },
        children: []
      }
    ]
  });

  assert.equal(semantic.role, 'search-field');
  assert.equal(semantic.intent, 'search-field');
  assert.equal(semantic.decision, 'dom');
  assert.equal(semantic.semanticTag.confidence, 0.91);
  assert.equal(semantic.content.text, '请输入内容');
});

test('semanticTreeFromPageSpec skips the layout root by default and can include it explicitly', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html', profile: 'default' });

  const defaultTree = semanticTreeFromPageSpec(spec);
  const withRoot = semanticTreeFromPageSpec(spec, { includeRoot: true });

  assert.equal(defaultTree.some((node) => node.sourceLayerIds.includes('artboard-home')), false);
  assert.equal(withRoot.some((node) => node.sourceLayerIds.includes('artboard-home')), true);

  const primaryButton = defaultTree.find((node) => node.sourceLayerIds.includes('primary-button'));
  assert.equal(primaryButton.role, 'button');
  assert.equal(primaryButton.intent, 'primary-action');
  assert.equal(primaryButton.content.text, 'Get started');
});

test('semanticTreeFromPageSpec filters vector noise while preserving icon containers', () => {
  const spec = {
    layoutTree: {
      id: 'layout-root',
      type: 'frame',
      name: 'Root',
      sourceLayerIds: ['root'],
      geometry: { x: 0, y: 0, width: 200, height: 120 },
      children: [
        {
          id: 'layout-raw-vector',
          type: 'shape',
          name: 'Vector',
          sourceLayerIds: ['raw-vector'],
          geometry: { x: 8, y: 8, width: 16, height: 16 },
          children: []
        },
        {
          id: 'layout-raw-path',
          type: 'shape',
          name: '路径',
          sourceLayerIds: ['raw-path'],
          geometry: { x: 24, y: 8, width: 12, height: 12 },
          children: []
        },
        {
          id: 'layout-slice',
          type: 'group',
          name: 'slice',
          sourceLayerIds: ['raw-slice'],
          geometry: { x: 0, y: 0, width: 200, height: 120 },
          children: []
        },
        {
          id: 'layout-hidden-panel',
          type: 'group',
          name: 'Hidden Panel',
          visible: false,
          sourceLayerIds: ['hidden-panel'],
          geometry: { x: 0, y: 40, width: 120, height: 40 },
          styles: { fills: ['#ffffff'] },
          children: [
            {
              id: 'layout-hidden-child',
              type: 'text',
              name: 'Hidden Child',
              sourceLayerIds: ['hidden-child'],
              geometry: { x: 8, y: 48, width: 80, height: 20 },
              text: { content: 'Hidden', fontSize: 14 },
              children: []
            }
          ]
        },
        {
          id: 'layout-decorative-shape',
          type: 'shape',
          name: 'Decorative Accent',
          sourceLayerIds: ['decorative-shape'],
          geometry: { x: 0, y: 88, width: 18, height: 18 },
          styles: { fills: ['#1677ff'] },
          shape: 'shape',
          children: []
        },
        {
          id: 'layout-empty-wrapper',
          type: 'group',
          name: '编组 30备份',
          sourceLayerIds: ['empty-wrapper'],
          geometry: { x: 32, y: 88, width: 24, height: 24 },
          styles: {},
          children: []
        },
        {
          id: 'layout-home-icon',
          type: 'group',
          name: 'vuesax/twotone/home-2',
          sourceLayerIds: ['home-icon'],
          geometry: { x: 48, y: 8, width: 24, height: 24 },
          children: [
            {
              id: 'layout-home-icon-vector',
              type: 'shape',
              name: 'Vector',
              sourceLayerIds: ['home-icon-vector'],
              geometry: { x: 50, y: 10, width: 20, height: 20 },
              children: []
            }
          ]
        }
      ]
    }
  };

  const unfiltered = semanticTreeFromPageSpec(spec);
  const filtered = semanticTreeFromPageSpec(spec, { filterNoise: true });

  assert.equal(unfiltered.some((node) => node.sourceLayerIds.includes('raw-vector')), true);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('raw-vector')), false);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('raw-path')), false);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('raw-slice')), false);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('hidden-panel')), false);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('hidden-child')), false);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('decorative-shape')), false);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('empty-wrapper')), false);
  assert.equal(filtered.some((node) => node.sourceLayerIds.includes('home-icon-vector')), false);
  assert.equal(filtered.find((node) => node.sourceLayerIds.includes('home-icon'))?.role, 'icon');
});

test('built-in adapters expose declarative Ant Design Vue and Vant catalogs', () => {
  const antButton = antDesignVueAdapter.components.find((component) => component.name === 'AButton');
  const vanButton = vantAdapter.components.find((component) => component.name === 'VanButton');

  assert.equal(builtInAdapters['ant-design-vue'], antDesignVueAdapter);
  assert.equal(builtInAdapters.vant, vantAdapter);
  assert.equal(antDesignVueAdapter.id, 'ant-design-vue');
  assert.equal(antDesignVueAdapter.runtime, 'vue3');
  assert.ok(antButton.roles.includes('button'));
  assert.equal(antDesignVueAdapter.imports.AButton.source, 'ant-design-vue');

  assert.equal(vantAdapter.id, 'vant');
  assert.equal(vantAdapter.runtime, 'vue3');
  assert.ok(vanButton.roles.includes('button'));
  assert.equal(vantAdapter.imports.VanButton.source, 'vant');
});

test('effective theme prefers project theme over official adapter defaults', () => {
  const result = resolveEffectiveTheme({
    adapter: antDesignVueAdapter,
    projectTheme: {
      source: 'src/theme/antd.ts',
      tokens: {
        colorPrimary: '#0ea5e9',
        controlHeight: 28
      }
    }
  });

  assert.equal(result.themeSource.projectConfig, 'src/theme/antd.ts');
  assert.equal(result.effectiveTheme.colorPrimary, '#0ea5e9');
  assert.equal(result.effectiveTheme.controlHeight, 28);
  assert.equal(result.effectiveTheme.borderRadius, antDesignVueAdapter.defaultTheme.borderRadius);
});

test('effective theme preserves adapter defaults without project theme or project root', () => {
  const result = resolveEffectiveTheme({ adapter: vantAdapter });

  assert.equal(result.themeSource.projectConfig, null);
  assert.equal(result.themeSource.libraryDefaults, 'adapter:vant@4');
  assert.equal(result.effectiveTheme.primaryColor, vantAdapter.defaultTheme.primaryColor);
  assert.deepEqual(result.effectiveTheme, vantAdapter.defaultTheme);
});

test('theme delta maps theme-capable design differences before style overrides', () => {
  const effective = resolveEffectiveTheme({
    adapter: antDesignVueAdapter,
    projectTheme: null
  });
  const delta = analyzeThemeDelta({
    adapter: antDesignVueAdapter,
    effectiveTheme: effective.effectiveTheme,
    designTokens: {
      colorPrimary: '#2563eb',
      controlHeight: 28,
      borderRadius: 4
    }
  });

  assert.equal(delta.library, 'ant-design-vue');
  assert.equal(delta.themeDelta.colorPrimary.strategy, 'theme-token');
  assert.equal(delta.themeDelta.controlHeight.strategy, 'theme-token');
  assert.deepEqual(delta.remainingDeltas, []);
});

test('theme delta maps Vant theme-capable design differences to css variables', () => {
  const effective = resolveEffectiveTheme({
    adapter: vantAdapter,
    projectTheme: null
  });
  const delta = analyzeThemeDelta({
    adapter: vantAdapter,
    effectiveTheme: effective.effectiveTheme,
    designTokens: {
      primaryColor: '#2563eb',
      buttonBorderRadius: '4px',
      buttonDefaultHeight: '40px'
    }
  });

  assert.equal(delta.library, 'vant');
  assert.equal(delta.strategy, 'css-var');
  assert.equal(delta.themeDelta.primaryColor.strategy, 'css-var');
  assert.equal(delta.themeDelta.primaryColor.variable, '--van-primary-color');
  assert.equal(delta.themeDelta.buttonBorderRadius.variable, '--van-button-border-radius');
  assert.deepEqual(delta.remainingDeltas, []);
});

test('theme delta records unsupported design tokens as remaining deltas', () => {
  const effective = resolveEffectiveTheme({
    adapter: antDesignVueAdapter,
    projectTheme: null
  });
  const delta = analyzeThemeDelta({
    adapter: antDesignVueAdapter,
    effectiveTheme: effective.effectiveTheme,
    designTokens: {
      unsupportedPaddingInline: 12
    }
  });

  assert.deepEqual(delta.themeDelta, {});
  assert.deepEqual(delta.remainingDeltas, [
    {
      property: 'unsupportedPaddingInline',
      current: undefined,
      target: 12,
      reason: 'No theme capability configured in adapter v1'
    }
  ]);
});

test('binding engine selects per-node library candidates with confidence and fallback', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 48, radius: 8, fill: '#2563eb' },
    sourceLayerIds: ['primary-submit']
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'ant-design-vue', priority: 80 },
        { id: 'vant', priority: 60 }
      ],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.selected.library, 'ant-design-vue');
  assert.equal(decision.selected.component, 'AButton');
  assert.equal(decision.binding.fallback, false);
  assert.ok(decision.candidates.length >= 2);
  assert.ok(decision.candidates[0].confidence >= 0.82);
});

test('binding engine exposes explainable candidate metadata and stable ranking', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 28, radius: 8, fill: '#1677ff' },
    sourceLayerIds: ['primary-submit']
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [vantAdapter, antDesignVueAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'vant', priority: 80 },
        { id: 'ant-design-vue', priority: 80 }
      ],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.selected.library, 'ant-design-vue');
  assert.equal(decision.selected.component, 'AButton');
  assert.ok(decision.selected.scoreBreakdown.role > 0);
  assert.ok(decision.selected.propKeys.includes('type'));
  assert.equal(decision.selected.stylePolicy.themeFirst === true || decision.selected.stylePolicy.mode === 'theme-first', true);
  assert.ok(decision.binding.reasons.includes('visual.fill.primary'));
});

test('component map persists selected component ranking evidence', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 28, radius: 8, fill: '#1677ff' },
    sourceLayerIds: ['primary-submit']
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'ant-design-vue', priority: 80 },
        { id: 'vant', priority: 60 }
      ],
      threshold: 0.82
    }),
    themeResults: {}
  });
  const componentMap = buildComponentMap({ bindingReport: { decisions: [decision] } });

  assert.equal(componentMap.entries[0].ranking.scoreBreakdown.role, 0.76);
  assert.ok(componentMap.entries[0].ranking.reasons.includes('visual.fill.primary'));
});

test('binding engine falls back when confidence is below threshold', () => {
  const semanticNode = {
    id: 'semantic-unknown',
    role: 'container',
    intent: 'container',
    content: { text: '' },
    visual: { width: 400, height: 300 },
    sourceLayerIds: ['unknown-panel']
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.binding.kind, 'dom-fallback');
  assert.equal(decision.binding.fallback, true);
  assert.ok(decision.reasons.includes('below-threshold'));
});

test('binding engine requires design asset fallback for low-confidence icons', () => {
  const semanticNode = {
    id: 'semantic-home-icon',
    role: 'icon',
    intent: 'icon',
    content: { text: '' },
    visual: { width: 24, height: 24 },
    sourceLayerIds: ['home-icon'],
    layoutNode: {
      id: 'layout-home-icon',
      type: 'image',
      name: 'Home Icon',
      asset: { id: 'asset-home-icon', path: 'assets/home-icon.png' }
    }
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.99
    }),
    themeResults: {}
  });

  assert.equal(decision.binding.kind, 'dom-fallback');
  assert.equal(decision.binding.assetFallback.required, true);
  assert.equal(decision.binding.assetFallback.strategy, 'design-asset');
  assert.equal(decision.binding.assetFallback.asset.path, 'assets/home-icon.png');
  assert.ok(decision.binding.reasons.includes('icon.design-asset-required'));
});

test('binding engine prefers replacement design assets over sub-threshold library icons', () => {
  const iconAdapter = {
    id: 'icon-library',
    imports: { LibraryIcon: { source: 'icon-library', name: 'Icon', as: 'LibraryIcon' } },
    components: [{ name: 'LibraryIcon', roles: ['icon'], props: {} }]
  };
  const semanticNode = {
    id: 'semantic-home-icon',
    role: 'icon',
    intent: 'icon',
    content: { text: '' },
    visual: { width: 24, height: 24 },
    sourceLayerIds: ['home-icon'],
    layoutNode: {
      id: 'layout-home-icon',
      type: 'group',
      name: 'Home Icon',
      asset: {
        id: 'asset-home-icon',
        path: 'assets/home-icon.png',
        replacement: true
      }
    }
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [iconAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'icon-library', priority: 0 }],
      threshold: 0.82
    }),
    themeResults: {}
  });

  assert.equal(decision.candidates[0].confidence < 0.92, true);
  assert.equal(decision.binding.kind, 'dom-fallback');
  assert.equal(decision.binding.element, 'img');
  assert.equal(decision.binding.assetFallback.required, true);
  assert.equal(decision.binding.assetFallback.strategy, 'design-asset');
  assert.ok(decision.binding.reasons.includes('icon.design-asset-required'));
  assert.ok(decision.binding.reasons.includes('icon.design-asset-confidence-threshold'));
});

test('semanticTreeFromPageSpec preserves replacement assets as design-asset leaves', () => {
  const spec = {
    layoutTree: {
      id: 'root',
      sourceLayerIds: ['root'],
      type: 'frame',
      geometry: { x: 0, y: 0, width: 320, height: 480 },
      children: [{
        id: 'status-icon',
        name: 'Status Icon',
        sourceLayerIds: ['status-icon'],
        type: 'group',
        geometry: { x: 24, y: 24, width: 24, height: 24 },
        asset: {
          id: 'asset-status-icon',
          path: 'assets/status-icon.png',
          replacement: true
        },
        children: [{
          id: 'status-vector-child',
          name: 'Vector',
          sourceLayerIds: ['status-vector-child'],
          type: 'shape',
          geometry: { x: 24, y: 24, width: 24, height: 24 },
          children: []
        }]
      }]
    }
  };

  const nodes = semanticTreeFromPageSpec(spec, { filterNoise: true });

  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].role, 'image');
  assert.equal(nodes[0].decision, 'design-asset');
  assert.deepEqual(nodes[0].children, []);
  assert.equal(nodes[0].layoutNode.children.length, 1);
});

test('style policy prefers theme and safe props before blocked overrides', () => {
  const button = antDesignVueAdapter.components.find((component) => component.name === 'AButton');
  const result = resolveStyleForComponent({
    component: button,
    semanticNode: {
      role: 'button',
      intent: 'primary-action',
      visual: { width: 168, height: 28, internalPadding: 2 }
    },
    themeDelta: {
      controlHeight: { target: 28, strategy: 'theme-token' }
    }
  });

  assert.deepEqual(result.themeTokensApplied, { controlHeight: 28 });
  assert.deepEqual(result.propsApplied, { type: 'primary' });
  assert.deepEqual(result.themeCoveredProperties, ['height']);
  assert.equal(Object.hasOwn(result.wrapperStyle, 'height'), false);
  assert.ok(result.ignored.includes('internal-padding'));
  assert.equal(result.fallback, false);
});

test('binding engine attaches style strategy to selected component decisions', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 28, radius: 8, fill: '#1677ff' },
    sourceLayerIds: ['primary-submit']
  };
  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [{ id: 'ant-design-vue', priority: 80 }],
      threshold: 0.82
    }),
    themeResults: {
      'ant-design-vue': {
        themeDelta: {
          controlHeight: { current: 32, target: 28, strategy: 'theme-token', path: 'theme.token.controlHeight' }
        }
      }
    }
  });

  assert.equal(decision.styleStrategy.summary.themeTokenCount, 1);
  assert.equal(decision.styleStrategy.themeFirst, true);
  assert.ok(decision.styleStrategy.decisions[0].reasons.includes('theme-first.theme-token'));
});

test('style strategy resolver classifies theme, shared override, and manual review decisions', () => {
  const decision = {
    selected: {
      library: 'vant',
      component: 'VanButton',
      stylePolicy: { mode: 'theme-first', allowSharedOverride: true, allowComponentOverride: false }
    },
    semanticNode: { sourceLayerIds: ['primary-submit'] },
    styleResolution: {
      themeTokensApplied: {},
      cssVarsApplied: { '--van-primary-color': '#2563eb' },
      wrapperStyle: { width: '168px' },
      ignored: ['internal-padding']
    }
  };
  const strategy = resolveStyleStrategyForDecision({
    decision,
    themeResult: {
      themeDelta: {
        primaryColor: {
          current: '#1989fa',
          target: '#2563eb',
          strategy: 'css-var',
          variable: '--van-primary-color'
        }
      }
    }
  });

  assert.equal(strategy.themeFirst, true);
  assert.deepEqual(strategy.decisions.map((item) => item.strategy), ['css-var', 'shared-override', 'manual-review']);
  assert.equal(strategy.decisions[0].property, 'primaryColor');
  assert.equal(strategy.decisions[0].target, '#2563eb');
  assert.ok(strategy.decisions[0].reasons.includes('theme-first.css-var'));
  assert.ok(strategy.decisions[1].reasons.includes('stylePolicy.allowSharedOverride'));
  assert.ok(strategy.decisions[2].reasons.includes('stylePolicy.manualReview'));
  assert.equal(strategy.summary.cssVarCount, 1);
  assert.equal(strategy.summary.sharedOverrideCount, 1);
  assert.equal(strategy.summary.manualReviewCount, 1);
  assert.equal(strategy.status, 'needs-review');
});

test('style strategy report summarizes non-fallback binding decisions', () => {
  const report = buildStyleStrategyReport({
    bindingReport: {
      decisions: [
        {
          fallback: false,
          selected: { library: 'ant-design-vue', component: 'AButton', stylePolicy: { mode: 'theme-first' } },
          semanticNode: { sourceLayerIds: ['primary-submit'] },
          styleResolution: {
            themeTokensApplied: { controlHeight: 28 },
            cssVarsApplied: {},
            wrapperStyle: {},
            ignored: []
          }
        },
        {
          fallback: true,
          selected: null,
          styleResolution: null
        }
      ]
    },
    themeResults: {
      'ant-design-vue': {
        themeDelta: {
          controlHeight: { current: 32, target: 28, strategy: 'theme-token', path: 'theme.token.controlHeight' }
        }
      }
    }
  });

  assert.equal(report.schemaVersion, STYLE_STRATEGY_SCHEMA_VERSION);
  assert.equal(report.entries.length, 1);
  assert.equal(report.summary.themeTokenCount, 1);
  assert.equal(report.summary.totalEntries, 1);
});

test('slot assignment maps card header and action regions to named slots', () => {
  const card = {
    name: 'ACard',
    slots: [
      { name: 'title', accepts: ['text'], regionHints: ['top', 'header'] },
      { name: 'extra', accepts: ['button'], regionHints: ['top-right', 'actions'] },
      { name: 'default', accepts: ['text', 'image', 'container'], regionHints: ['body', 'center'] }
    ]
  };
  const assignments = assignSlots({
    component: card,
    semanticNode: {
      role: 'card',
      regions: [
        { role: 'header', position: 'top', children: ['card-title'], sourceLayerIds: ['card-title'] },
        { role: 'actions', position: 'top-right', children: ['more-button'], sourceLayerIds: ['more-button'] },
        { role: 'body', position: 'center', children: ['summary-text'], sourceLayerIds: ['summary-text'] }
      ]
    }
  });

  assert.deepEqual(assignments.map((assignment) => assignment.slot), ['title', 'extra', 'default']);
  assert.ok(assignments.every((assignment) => assignment.confidence >= 0.8));
});

test('assignNamedSlots preserves region text for Vue named slot rendering', () => {
  const card = antDesignVueAdapter.components.find((component) => component.name === 'ACard');
  const assignments = assignNamedSlots({
    component: card,
    semanticNode: {
      role: 'card',
      regions: [
        { role: 'header', position: 'top', sourceLayerIds: ['card-title'], content: { text: 'Revenue' } },
        { role: 'actions', position: 'top-right', sourceLayerIds: ['more-button'], content: { text: 'More' } },
        { role: 'body', position: 'center', sourceLayerIds: ['card-body'], content: { text: '42%' } }
      ]
    }
  });

  assert.deepEqual(assignments.map((assignment) => [assignment.slot, assignment.content.text]), [
    ['title', 'Revenue'],
    ['extra', 'More'],
    ['default', '42%']
  ]);
});

test('binding engine uses binding memory to break otherwise close library ties', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 30, radius: 6, fill: '#2563eb' },
    sourceLayerIds: ['primary-submit']
  };
  const bindingMemory = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    entries: [
      {
        signature: {
          role: 'button',
          intent: 'primary-action',
          visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
        },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        },
        confidence: 0.95,
        evidence: ['component-map.generated.json']
      }
    ]
  };

  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'ant-design-vue', priority: 80 },
        { id: 'vant', priority: 60 }
      ],
      threshold: 0.82
    }),
    themeResults: {},
    bindingMemory
  });

  assert.equal(decision.selected.library, 'vant');
  assert.equal(decision.selected.component, 'VanButton');
  assert.ok(decision.selected.reasons.includes('binding-memory.match'));
});

test('binding engine ignores binding memory when projectFingerprint does not match', () => {
  const semanticNode = {
    id: 'semantic-primary-submit',
    role: 'button',
    intent: 'primary-action',
    content: { text: 'Submit' },
    visual: { width: 168, height: 30, radius: 6, fill: '#2563eb' },
    sourceLayerIds: ['primary-submit']
  };
  const bindingMemory = {
    schemaVersion: 'pixelrosetta.component-map.v1',
    projectFingerprint: 'project-old',
    entries: [
      {
        signature: {
          role: 'button',
          intent: 'primary-action',
          visualBucket: { height: 'small', radius: 'medium', fillFamily: 'primary' }
        },
        binding: {
          library: 'vant',
          component: 'VanButton',
          props: { type: 'primary', size: 'small' },
          slots: { default: 'text' },
          stylePolicy: { themeFirst: true, allowSharedOverride: true, allowComponentOverride: false }
        },
        confidence: 0.95,
        evidence: ['component-map.generated.json']
      }
    ]
  };

  const decision = bindSemanticNode({
    semanticNode,
    adapters: [antDesignVueAdapter, vantAdapter],
    config: normalizeBindingConfig({
      componentLibraries: [
        { id: 'ant-design-vue', priority: 80 },
        { id: 'vant', priority: 60 }
      ],
      threshold: 0.82
    }),
    themeResults: {},
    bindingMemory,
    projectFingerprint: 'project-new'
  });

  assert.equal(decision.selected.library, 'ant-design-vue');
  assert.equal(decision.selected.component, 'AButton');
  assert.equal(decision.selected.reasons.includes('binding-memory.match'), false);
});
