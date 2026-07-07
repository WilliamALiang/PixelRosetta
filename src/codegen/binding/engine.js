import { bindingFallback, libraryBinding } from './protocol.js';
import { compareRankedCandidates, scoreComponentCandidate } from './ranking.js';
import { assignNamedSlots } from './slots.js';
import { resolveStyleForComponent } from './style-policy.js';
import { resolveStyleStrategyForDecision } from './style-strategy.js';
import { matchBindingMemory } from '../integration/component-map.js';

function libraryPriority(config, adapterId) {
  return (config.componentLibraries ?? []).find((library) => library.id === adapterId)?.priority ?? 0;
}

function importFor(adapter, componentName) {
  return adapter.imports?.[componentName] ?? {
    source: adapter.id,
    name: componentName,
    as: componentName
  };
}

function publicCandidates(candidates) {
  return candidates.map(({
    library,
    component,
    confidence,
    reasons,
    evidence,
    diagnostics,
    sourceRefs,
    memoryMatched,
    scoreBreakdown,
    propKeys,
    slotCapabilities,
    stylePolicy
  }) => ({
    library,
    component,
    confidence,
    reasons,
    ...(memoryMatched ? { memoryMatched } : {}),
    ...(evidence?.length ? { evidence } : {}),
    ...(diagnostics?.length ? { diagnostics } : {}),
    ...(sourceRefs?.length ? { sourceRefs } : {}),
    ...(scoreBreakdown ? { scoreBreakdown } : {}),
    ...(propKeys?.length ? { propKeys } : {}),
    ...(slotCapabilities?.length ? { slotCapabilities } : {}),
    ...(stylePolicy ? { stylePolicy } : {})
  }));
}

function slotCapabilitiesFor(component = {}) {
  if (Array.isArray(component.slots)) {
    return component.slots.map((slot) => slot.name).filter(Boolean);
  }
  return Object.keys(component.slots ?? {});
}

function fallbackElement(semanticNode) {
  if (semanticNode.role === 'icon') {
    return semanticNode.layoutNode?.asset ? 'img' : 'div';
  }
  if (semanticNode.role === 'button') {
    return 'button';
  }
  if (semanticNode.role === 'image') {
    return 'img';
  }
  return 'div';
}

function iconAssetFallback(semanticNode) {
  if (semanticNode.role !== 'icon') {
    return null;
  }

  const asset = semanticNode.layoutNode?.asset;
  return {
    required: true,
    strategy: asset?.path ? 'design-asset' : 'source-layout-render',
    reason: 'Component-library icon was not selected with enough confidence; preserve the designer source instead.',
    sourceLayerIds: semanticNode.sourceLayerIds ?? [],
    ...(asset ? {
      asset: {
        id: asset.id,
        path: asset.path,
        type: asset.type ?? 'image'
      }
    } : {})
  };
}

export function bindSemanticNode({
  semanticNode,
  adapters,
  config,
  themeResults = {},
  bindingMemory = null,
  projectFingerprint = null
}) {
  const candidates = [];
  for (const adapter of adapters) {
    if (!(config.componentLibraries ?? []).some((library) => library.id === adapter.id)) {
      continue;
    }
    for (const component of adapter.components ?? []) {
      const memoryMatch = matchBindingMemory({
        semanticNode,
        candidate: { library: adapter.id, component: component.name },
        bindingMemory,
        projectFingerprint
      });
      const ranking = scoreComponentCandidate({ adapter, component, semanticNode, config, memoryMatch });
      if (ranking.confidence <= 0) {
        continue;
      }
      candidates.push({
        library: adapter.id,
        component: component.name,
        confidence: ranking.confidence,
        adapter,
        componentCatalog: component,
        memoryMatched: Boolean(memoryMatch),
        priority: libraryPriority(config, adapter.id),
        evidence: [...(component.evidence ?? []), ...(memoryMatch?.evidence ?? [])],
        diagnostics: component.diagnostics ?? [],
        sourceRefs: component.sourceRefs ?? [],
        reasons: ranking.reasons,
        scoreBreakdown: ranking.scoreBreakdown,
        propKeys: Object.keys(component.props ?? {}),
        slotCapabilities: slotCapabilitiesFor(component),
        stylePolicy: component.stylePolicy ?? null
      });
    }
  }

  candidates.sort(compareRankedCandidates);
  const publicCandidateList = publicCandidates(candidates);
  const best = candidates[0];
  if (!best || best.confidence < config.threshold) {
    const assetFallback = iconAssetFallback(semanticNode);
    return {
      semanticNode,
      candidates: publicCandidateList,
      selected: null,
      binding: bindingFallback({
        node: semanticNode,
        element: fallbackElement(semanticNode),
        confidence: best?.confidence ?? 0,
        reasons: ['below-threshold', assetFallback ? 'icon.design-asset-required' : null].filter(Boolean),
        candidates: publicCandidateList,
        assetFallback
      }),
      styleResolution: null,
      slotAssignments: [],
      fallback: true,
      reasons: ['below-threshold', assetFallback ? 'icon.design-asset-required' : null].filter(Boolean)
    };
  }

  const styleResolution = resolveStyleForComponent({
    component: best.componentCatalog,
    semanticNode,
    themeDelta: themeResults[best.library]?.themeDelta ?? {}
  });
  const slotAssignments = assignNamedSlots({ component: best.componentCatalog, semanticNode });
  const binding = libraryBinding({
    library: best.library,
    component: best.component,
    importSpec: importFor(best.adapter, best.component),
    props: styleResolution.propsApplied,
    attrs: { 'data-source-layer-ids': (semanticNode.sourceLayerIds ?? []).join(' ') },
    slots: semanticNode.content?.text ? { default: semanticNode.content.text } : {},
    confidence: best.confidence,
    reasons: best.reasons,
    candidates: publicCandidateList
  });

  const selected = publicCandidates([best])[0];
  const result = {
    semanticNode,
    candidates: publicCandidateList,
    selected,
    binding,
    styleResolution,
    slotAssignments,
    fallback: false,
    reasons: best.reasons
  };

  return {
    ...result,
    styleStrategy: resolveStyleStrategyForDecision({
      decision: result,
      themeResult: themeResults[best.library] ?? {}
    })
  };
}

export function bindPageSpecComponents({
  semanticNodes,
  adapters,
  config,
  themeResults = {},
  bindingMemory = null,
  projectFingerprint = null
}) {
  const decisions = semanticNodes.map((semanticNode) => bindSemanticNode({
    semanticNode,
    adapters,
    config,
    themeResults,
    bindingMemory,
    projectFingerprint
  }));

  return {
    decisions,
    diagnostics: [],
    summary: {
      total: decisions.length,
      libraryComponentCount: decisions.filter((decision) => !decision.fallback).length,
      fallbackCount: decisions.filter((decision) => decision.fallback).length
    }
  };
}
