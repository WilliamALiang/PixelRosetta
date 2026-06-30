import { bindingFallback, libraryBinding } from './protocol.js';
import { assignSlots } from './slots.js';
import { resolveStyleForComponent } from './style-policy.js';
import { matchBindingMemory } from '../integration/component-map.js';

function libraryPriority(config, adapterId) {
  return config.componentLibraries.find((library) => library.id === adapterId)?.priority ?? 0;
}

function componentMatches(component, semanticNode) {
  return component.roles?.includes(semanticNode.role) || component.roles?.includes(semanticNode.intent);
}

function confidenceFor({ adapter, component, semanticNode, config }) {
  if (!componentMatches(component, semanticNode)) {
    return 0;
  }
  const priorityScore = Math.min(0.1, libraryPriority(config, adapter.id) / 1000);
  const intentScore = component.roles?.includes(semanticNode.intent) ? 0.1 : 0;
  const visualScore = semanticNode.visual?.fill ? 0.05 : 0;
  const projectScore = adapter.id === 'project-local' ? Math.min(0.12, component.projectConfidence ?? 0) : 0;
  return Math.min(0.99, 0.76 + priorityScore + intentScore + visualScore + projectScore);
}

function importFor(adapter, componentName) {
  return adapter.imports?.[componentName] ?? {
    source: adapter.id,
    name: componentName,
    as: componentName
  };
}

function publicCandidates(candidates) {
  return candidates.map(({ library, component, confidence, reasons, evidence, diagnostics, sourceRefs, memoryMatched }) => ({
    library,
    component,
    confidence,
    reasons,
    ...(memoryMatched ? { memoryMatched } : {}),
    ...(evidence?.length ? { evidence } : {}),
    ...(diagnostics?.length ? { diagnostics } : {}),
    ...(sourceRefs?.length ? { sourceRefs } : {})
  }));
}

function fallbackElement(semanticNode) {
  if (semanticNode.role === 'button') {
    return 'button';
  }
  if (semanticNode.role === 'image') {
    return 'img';
  }
  return 'div';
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
    if (!config.componentLibraries.some((library) => library.id === adapter.id)) {
      continue;
    }
    for (const component of adapter.components ?? []) {
      const confidence = confidenceFor({ adapter, component, semanticNode, config });
      if (confidence <= 0) {
        continue;
      }
      const memoryMatch = matchBindingMemory({
        semanticNode,
        candidate: { library: adapter.id, component: component.name },
        bindingMemory,
        projectFingerprint
      });
      candidates.push({
        library: adapter.id,
        component: component.name,
        confidence: Math.min(0.99, confidence + (memoryMatch ? 0.04 : 0)),
        adapter,
        componentCatalog: component,
        memoryMatched: Boolean(memoryMatch),
        priority: libraryPriority(config, adapter.id),
        evidence: [...(component.evidence ?? []), ...(memoryMatch?.evidence ?? [])],
        diagnostics: component.diagnostics ?? [],
        sourceRefs: component.sourceRefs ?? [],
        reasons: [
          component.roles?.includes(semanticNode.role) ? `role.${semanticNode.role}` : null,
          component.roles?.includes(semanticNode.intent) ? `intent.${semanticNode.intent}` : null,
          memoryMatch ? 'binding-memory.match' : null,
          ...(component.reasons ?? [])
        ].filter(Boolean)
      });
    }
  }

  candidates.sort((a, b) => (
    b.confidence - a.confidence ||
    Number(b.memoryMatched) - Number(a.memoryMatched) ||
    b.priority - a.priority
  ));
  const publicCandidateList = publicCandidates(candidates);
  const best = candidates[0];
  if (!best || best.confidence < config.threshold) {
    return {
      semanticNode,
      candidates: publicCandidateList,
      selected: null,
      binding: bindingFallback({
        node: semanticNode,
        element: fallbackElement(semanticNode),
        confidence: best?.confidence ?? 0,
        reasons: ['below-threshold'],
        candidates: publicCandidateList
      }),
      styleResolution: null,
      slotAssignments: [],
      fallback: true,
      reasons: ['below-threshold']
    };
  }

  const styleResolution = resolveStyleForComponent({
    component: best.componentCatalog,
    semanticNode,
    themeDelta: themeResults[best.library]?.themeDelta ?? {}
  });
  const slotAssignments = assignSlots({ component: best.componentCatalog, semanticNode });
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

  return {
    semanticNode,
    candidates: publicCandidateList,
    selected: publicCandidates([best])[0],
    binding,
    styleResolution,
    slotAssignments,
    fallback: false,
    reasons: best.reasons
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
