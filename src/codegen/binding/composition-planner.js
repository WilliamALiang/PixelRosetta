export const COMPOSITION_PLAN_SCHEMA_VERSION = 'pixelrosetta.composition-plan.v1';

import { semanticNodeFromLayoutNode } from './semantic.js';
import { assignStructuredSlots } from './slots.js';

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function propsPlan(props = {}) {
  return Object.entries(props)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => ({ name, value }));
}

function slotPlan(decision = {}) {
  if (Array.isArray(decision.slotAssignments) && decision.slotAssignments.length > 0) {
    return decision.slotAssignments.map((assignment) => ({
      slot: assignment.slot,
      sourceLayerIds: assignment.sourceLayerIds ?? [],
      content: assignment.content ?? null,
      confidence: assignment.confidence ?? null,
      reasons: assignment.reasons ?? []
    }));
  }
  return Object.entries(decision.binding?.slots ?? {})
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([slot, content]) => ({
      slot,
      sourceLayerIds: decision.semanticNode?.sourceLayerIds ?? [],
      content: { text: content },
      confidence: decision.binding?.confidence ?? null,
      reasons: decision.binding?.reasons ?? []
    }));
}

function planEntry(decision = {}) {
  const selected = decision.selected
    ? {
        library: decision.selected.library,
        component: decision.selected.component,
        confidence: decision.selected.confidence ?? decision.binding?.confidence ?? null
      }
    : null;
  const props = propsPlan(decision.binding?.props ?? {});
  const slots = slotPlan(decision);
  return {
    nodeId: decision.semanticNode?.id ?? null,
    role: decision.semanticNode?.role ?? null,
    sourceLayerIds: decision.semanticNode?.sourceLayerIds ?? [],
    status: decision.fallback ? 'fallback' : 'bound',
    selected,
    props,
    attrs: decision.binding?.attrs ?? {},
    slots,
    candidateCount: decision.candidates?.length ?? 0,
    fallback: Boolean(decision.fallback),
    reasons: decision.reasons ?? decision.binding?.reasons ?? []
  };
}

function normalizeComponentLibraries(componentLibraries = []) {
  const ids = componentLibraries.map((library) => (
    typeof library === 'string' ? library : library?.id
  )).filter(Boolean);
  return [...new Set(ids)];
}

function emptyStructuredSlots() {
  return {
    header: [],
    default: [],
    footer: [],
    icon: []
  };
}

function summarizeStyleDecisions(decisions = []) {
  return {
    themeTokenCount: decisions.filter((decision) => decision.strategy === 'theme-token').length,
    cssVarCount: decisions.filter((decision) => decision.strategy === 'css-var').length,
    sharedOverrideCount: decisions.filter((decision) => decision.strategy === 'shared-override').length,
    componentOverrideCount: decisions.filter((decision) => decision.strategy === 'component-override').length,
    manualReviewCount: decisions.filter((decision) => decision.strategy === 'manual-review').length
  };
}

function createStyleStrategy({ componentLibraries, themeResults = {}, sharedOverrides = {} }) {
  const themeDecisions = componentLibraries.flatMap((library) => (
    Object.entries(themeResults[library]?.themeDelta ?? {})
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([property, delta]) => ({
        library,
        property,
        strategy: delta.strategy === 'css-var' ? 'css-var' : 'theme-token',
        current: delta.current,
        target: delta.target,
        path: delta.path ?? delta.variable ?? null,
        reasons: ['theme-first', delta.strategy === 'css-var' ? 'css-var' : 'theme-token']
      }))
  ));
  const sharedOverrideDecisions = Object.entries(sharedOverrides)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([property, value]) => ({
      property,
      strategy: 'shared-override',
      target: value,
      reasons: ['theme-unavailable', 'shared-override']
    }));
  const decisions = [...themeDecisions, ...sharedOverrideDecisions];

  return {
    themeFirst: true,
    decisions,
    summary: summarizeStyleDecisions(decisions)
  };
}

function nodeSourceLayerIds(node = {}) {
  return node.sourceLayerIds ?? [node.id].filter(Boolean);
}

function visibleChildren(node = {}) {
  return (node.children ?? []).filter((child) => child.visible !== false);
}

function structuredPlanForNode(node, { flatNodes }) {
  const semanticNode = semanticNodeFromLayoutNode(node);
  const replacementAsset = node.asset?.replacement === true;
  const childPlans = replacementAsset
    ? []
    : visibleChildren(node).map((child) => structuredPlanForNode(child, { flatNodes }));
  const plan = {
    id: node.id ?? semanticNode.id,
    name: node.name ?? node.id ?? semanticNode.id,
    role: semanticNode.role,
    intent: semanticNode.intent,
    decision: replacementAsset ? 'design-asset' : 'compose',
    sourceLayerIds: nodeSourceLayerIds(node),
    visual: semanticNode.visual,
    slots: replacementAsset ? emptyStructuredSlots() : assignStructuredSlots({ node, childPlans }),
    children: childPlans,
    layoutNode: node
  };
  flatNodes.push(plan);
  return plan;
}

function publicStructuredNode(plan) {
  return {
    id: plan.id,
    name: plan.name,
    role: plan.role,
    intent: plan.intent,
    decision: plan.decision,
    sourceLayerIds: plan.sourceLayerIds,
    visual: plan.visual,
    slots: plan.slots,
    children: plan.children.map(publicStructuredNode)
  };
}

function slotCountForNode(node) {
  return Object.values(node.slots ?? {}).reduce((sum, values) => sum + values.length, 0);
}

function structuredSummary(nodes = [], diagnostics = [], entries = []) {
  return {
    nodeCount: nodes.length,
    designAssetCount: nodes.filter((node) => node.decision === 'design-asset').length,
    slotCount: nodes.reduce((sum, node) => sum + slotCountForNode(node), 0),
    entryCount: entries.length,
    boundCount: entries.filter((entry) => entry.status === 'bound').length,
    fallbackCount: entries.filter((entry) => entry.status === 'fallback').length,
    propCount: entries.reduce((sum, entry) => sum + entry.props.length, 0),
    bindingSlotCount: entries.reduce((sum, entry) => sum + entry.slots.length, 0),
    diagnosticCount: diagnostics.length
  };
}

function createStructuredCompositionPlan(spec, options = {}) {
  const diagnostics = [];
  if (options.componentLibrary) {
    diagnostics.push(diagnostic(
      'componentLibrary.singularIgnored',
      'warning',
      'Use componentLibraries for composition planning; singular componentLibrary is ignored.',
      { ignored: options.componentLibrary }
    ));
  }
  if (options.source === 'debug-flat-preview' || options.debugFlatPreviewPath) {
    diagnostics.push(diagnostic(
      'compositionPlan.debugFlatPreviewRejected',
      'warning',
      'Composition planning uses the structured layoutTree and ignores debug flat preview artifacts.'
    ));
  }

  const componentLibraries = normalizeComponentLibraries(options.componentLibraries ?? []);
  const bindingReport = options.bindingReport ?? null;
  const entries = Array.isArray(bindingReport?.decisions)
    ? bindingReport.decisions.map(planEntry)
    : [];
  diagnostics.push(...(bindingReport?.diagnostics ?? []));
  const flatNodes = [];
  const roots = visibleChildren(spec.layoutTree).map((node) => structuredPlanForNode(node, { flatNodes }));
  const nodes = flatNodes.map(publicStructuredNode);

  return {
    schemaVersion: COMPOSITION_PLAN_SCHEMA_VERSION,
    source: 'layoutTree',
    componentLibraries,
    roots: roots.map(publicStructuredNode),
    nodes,
    entries,
    summary: structuredSummary(nodes, diagnostics, entries),
    styleStrategy: createStyleStrategy({
      componentLibraries,
      themeResults: options.themeResults ?? {},
      sharedOverrides: options.sharedOverrides ?? {}
    }),
    diagnostics
  };
}

function createBindingReportCompositionPlan({ bindingReport } = {}) {
  if (!bindingReport || !Array.isArray(bindingReport.decisions)) {
    return {
      schemaVersion: COMPOSITION_PLAN_SCHEMA_VERSION,
      summary: {
        entryCount: 0,
        boundCount: 0,
        fallbackCount: 0,
        propCount: 0,
        slotCount: 0,
        diagnosticCount: 1
      },
      entries: [],
      diagnostics: [diagnostic(
        'compositionPlan.bindingReportInvalid',
        'error',
        'bindingReport must contain a decisions array'
      )]
    };
  }
  const entries = bindingReport.decisions.map(planEntry);
  const diagnostics = bindingReport.diagnostics ?? [];
  return {
    schemaVersion: COMPOSITION_PLAN_SCHEMA_VERSION,
    summary: {
      entryCount: entries.length,
      boundCount: entries.filter((entry) => entry.status === 'bound').length,
      fallbackCount: entries.filter((entry) => entry.status === 'fallback').length,
      propCount: entries.reduce((sum, entry) => sum + entry.props.length, 0),
      slotCount: entries.reduce((sum, entry) => sum + entry.slots.length, 0),
      diagnosticCount: diagnostics.length
    },
    entries,
    diagnostics
  };
}

export function createCompositionPlan(input = {}, options = {}) {
  if (input?.layoutTree) {
    return createStructuredCompositionPlan(input, options);
  }
  return createBindingReportCompositionPlan(input);
}
