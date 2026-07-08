export const COMPOSITION_PLAN_SCHEMA_VERSION = 'pixelrosetta.composition-plan.v1';
export const AGENT_DECISION_CONTRACT_VERSION = 'pixelrosetta.composition-agent-decision.v1';

import { semanticNodeFromLayoutNode } from './semantic.js';
import { assignStructuredSlots } from './slots.js';

const AGENT_ALLOWED_ACTIONS = [
  'confirm-rule-decision',
  'override-role',
  'select-component',
  'remap-slots',
  'keep-dom-fallback'
];

const AGENT_PROHIBITED_ACTIONS = [
  'use-debug-flat-preview',
  'drop-sourceLayerIds',
  'mutate-immutable-facts',
  'mutate-target-project',
  'replace-low-confidence-design-icon',
  'replace-design-asset-with-unverified-icon'
];

const AGENT_DECISION_REQUIRED_FIELDS = [
  'nodeId',
  'action',
  'confidence',
  'reasons',
  'evidenceRefs'
];

const SOURCE_TEXT_PATTERN = /<script\b|<template\b|<\/?[A-Z][A-Za-z0-9]*\b|import\s+.+\s+from\s+/i;

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

function agentPatchDiagnostic(code, message, details = {}) {
  return diagnostic(`compositionAgent.${code}`, 'block', message, details);
}

function validPlainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function normalizedKey(value) {
  return String(value ?? '').replace(/[^a-z0-9]/gi, '').toLowerCase();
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
    agentReviewRequired: Boolean(plan.agentReviewRequired),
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
    agentReviewCount: nodes.filter((node) => node.agentReviewRequired).length,
    entryCount: entries.length,
    boundCount: entries.filter((entry) => entry.status === 'bound').length,
    fallbackCount: entries.filter((entry) => entry.status === 'fallback').length,
    propCount: entries.reduce((sum, entry) => sum + entry.props.length, 0),
    bindingSlotCount: entries.reduce((sum, entry) => sum + entry.slots.length, 0),
    diagnosticCount: diagnostics.length
  };
}

function agentGuidance() {
  return {
    processingModel: 'rules-first-agent-review',
    decisionBoundary: {
      immutableFacts: [
        'geometry',
        'styles',
        'text-content',
        'asset-bindings',
        'source-layer-ids',
        'visibility',
        'paint-order'
      ],
      reviewableDecisions: [
        'container-role',
        'component-selection',
        'slot-mapping',
        'theme-vs-shared-style-strategy'
      ]
    },
    ruleOwned: [
      'sketch-import',
      'geometry-and-style-extraction',
      'resource-binding',
      'design-asset-preservation',
      'deterministic-preview-rendering'
    ],
    agentOwned: [
      'container-role-confirmation',
      'component-candidate-selection',
      'slot-fit-confirmation',
      'theme-vs-shared-style-judgment'
    ],
    constraints: [
      'use-layoutTree-not-debug-flat-preview',
      'preserve-sourceLayerIds',
      'preserve-design-asset-leaves',
      'prefer-theme-before-style-overrides'
    ]
  };
}

function agentDecisionContract() {
  return {
    schemaVersion: AGENT_DECISION_CONTRACT_VERSION,
    appliesTo: 'compositionPlan.agentReviewItems',
    outputKind: 'structured-decision-patch',
    rendererAuthority: 'rule-compiler-only',
    allowedActions: [...AGENT_ALLOWED_ACTIONS],
    requiredFields: [...AGENT_DECISION_REQUIRED_FIELDS],
    mutableFields: [
      'role',
      'componentSelection',
      'slotAssignments',
      'themeStrategy'
    ],
    immutablePaths: [
      'layoutTree',
      'agentReviewItems[].immutableFacts',
      'agentReviewItems[].sourceLayerIds',
      'agentReviewItems[].visualEvidence',
      'agentReviewItems[].ruleDecision.reasons'
    ],
    prohibitedWrites: [
      'dom',
      'html',
      'vue-code',
      'target-project-files',
      'sourceLayerIds',
      'immutableFacts'
    ],
    validation: [
      'nodeId-must-match-agentReviewItems',
      'action-must-be-allowed',
      'evidenceRefs-must-reference-immutableFacts-or-reviewableDecisions',
      'evidenceRefs-must-reference-existing-review-item-paths',
      'slotAssignments-must-reference-existing-sourceLayerIds',
      'design-asset-leaves-must-remain-assets'
    ]
  };
}

function confidenceForPlan(plan) {
  if (plan.decision === 'design-asset') {
    return 0.98;
  }
  if (plan.role === 'text' || plan.role === 'image' || plan.role === 'icon') {
    return 0.92;
  }
  if (plan.role === 'button') {
    return 0.86;
  }
  if (plan.role === 'card' || plan.role === 'panel') {
    return 0.78;
  }
  if (plan.role === 'container' && plan.children.length >= 2) {
    return 0.62;
  }
  return 0.72;
}

function roleCandidatesForPlan(plan) {
  if (looksLikeIconTextGroup(plan)) {
    return ['icon-text', 'shortcut', 'menu-item', 'tabbar-item', 'container', 'card', 'navigation'];
  }
  if (plan.role === 'container' && plan.children.length >= 2) {
    return ['container', 'card', 'list', 'form', 'tabbar', 'navbar'];
  }
  if (plan.role === 'card' || plan.role === 'panel') {
    return [plan.role, 'card', 'container', 'list'];
  }
  return [plan.role].filter(Boolean);
}

function looksLikeIconTextGroup(plan) {
  const slots = plan.slots ?? {};
  const hasIcon = (slots.icon?.length ?? 0) > 0;
  const hasTextLikeSlot = (
    (slots.header?.length ?? 0) +
    (slots.default?.length ?? 0) +
    (slots.footer?.length ?? 0)
  ) > 0;
  return plan.role === 'container' && hasIcon && hasTextLikeSlot;
}

function reasonsForPlan(plan, confidence) {
  const reasons = [`rule.role.${plan.role}`, `children.${plan.children.length}`];
  if (slotCountForNode(plan) > 0) {
    reasons.push('structured-slots.inferred');
  }
  if (looksLikeIconTextGroup(plan)) {
    reasons.push('pattern.icon-text');
  }
  if (confidence < 0.8) {
    reasons.push('agent-review.low-confidence');
  }
  return reasons;
}

function slotCandidatesForPlan(plan) {
  return Object.fromEntries(Object.entries(plan.slots ?? {})
    .map(([slot, values]) => [slot, values.map((value) => ({
      id: value.id,
      name: value.name,
      role: value.role,
      decision: value.decision,
      sourceLayerIds: value.sourceLayerIds ?? []
    }))]));
}

function definedObject(entries) {
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined && value !== null));
}

function geometryFactsForPlan(plan) {
  return definedObject([
    ['x', plan.visual?.x],
    ['y', plan.visual?.y],
    ['width', plan.visual?.width],
    ['height', plan.visual?.height]
  ]);
}

function styleFactsForPlan(plan) {
  return definedObject([
    ['fill', plan.visual?.fill],
    ['radius', plan.visual?.radius],
    ['fontSize', plan.visual?.fontSize],
    ['fontWeight', plan.visual?.fontWeight],
    ['lineHeight', plan.visual?.lineHeight]
  ]);
}

function textFactsForPlan(plan) {
  const facts = [];
  const visit = (node) => {
    const text = node.layoutNode?.text?.content;
    if (typeof text === 'string' && text.length > 0) {
      facts.push({
        nodeId: node.id,
        sourceLayerIds: node.sourceLayerIds ?? [],
        text
      });
    }
    for (const child of node.children ?? []) {
      visit(child);
    }
  };
  visit(plan);
  return facts;
}

function assetBindingFactsForPlan(plan) {
  const bindings = [];
  const visit = (node) => {
    if (node.decision === 'design-asset') {
      bindings.push({
        nodeId: node.id,
        sourceLayerIds: node.sourceLayerIds ?? [],
        assetId: node.layoutNode?.asset?.id ?? null,
        path: node.layoutNode?.asset?.path ?? null,
        locked: true
      });
      return;
    }
    for (const child of node.children ?? []) {
      visit(child);
    }
  };
  visit(plan);
  return bindings;
}

function immutableFactsForPlan(plan) {
  return {
    geometry: geometryFactsForPlan(plan),
    styles: styleFactsForPlan(plan),
    textContent: textFactsForPlan(plan),
    assetBindings: assetBindingFactsForPlan(plan),
    sourceLayerIds: plan.sourceLayerIds ?? [],
    visibility: plan.layoutNode?.visible === false ? 'hidden' : 'visible',
    paintOrder: (plan.children ?? []).map((child) => child.id),
    childOrder: (plan.children ?? []).map((child) => ({
      id: child.id,
      name: child.name,
      role: child.role,
      decision: child.decision,
      sourceLayerIds: child.sourceLayerIds ?? []
    }))
  };
}

function reviewableDecisionsForPlan(plan) {
  return {
    roleCandidates: roleCandidatesForPlan(plan),
    slotCandidates: slotCandidatesForPlan(plan),
    componentSelection: {
      allowed: true,
      requiresAdapterMatch: true
    },
    themeStrategy: {
      allowed: true,
      preferThemeBeforeSharedOverride: true
    }
  };
}

function agentReviewRequired(plan, confidence) {
  if (plan.decision === 'design-asset') {
    return false;
  }
  return confidence < 0.8 && plan.children.length >= 2 && slotCountForNode(plan) > 0;
}

function agentReviewItem(plan) {
  const confidence = confidenceForPlan(plan);
  return {
    reviewType: 'structure-semantics',
    nodeId: plan.id,
    name: plan.name,
    sourceLayerIds: plan.sourceLayerIds,
    ruleDecision: {
      role: plan.role,
      intent: plan.intent,
      decision: plan.decision,
      confidence,
      reasons: reasonsForPlan(plan, confidence)
    },
    visualEvidence: plan.visual,
    slotCandidates: slotCandidatesForPlan(plan),
    agentDecisionSchema: {
      outputKind: agentDecisionContract().outputKind,
      allowedRoles: roleCandidatesForPlan(plan),
      allowedActions: [...AGENT_ALLOWED_ACTIONS],
      requiredFields: [...AGENT_DECISION_REQUIRED_FIELDS],
      prohibitedActions: [...AGENT_PROHIBITED_ACTIONS]
    },
    immutableFacts: immutableFactsForPlan(plan),
    reviewableDecisions: reviewableDecisionsForPlan(plan),
    constraints: agentGuidance().constraints,
    recommendedAction: 'confirm-or-correct-structure-and-slots'
  };
}

function pushProhibitedPatchWrites(value, diagnostics, contract, path = 'patch') {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      pushProhibitedPatchWrites(item, diagnostics, contract, `${path}[${index}]`);
    }
    return;
  }
  if (!validPlainObject(value)) {
    return;
  }
  const prohibited = new Set((contract.prohibitedWrites ?? []).map(normalizedKey));
  for (const [key, item] of Object.entries(value)) {
    const normalized = normalizedKey(key);
    if (prohibited.has(normalized)) {
      diagnostics.push(agentPatchDiagnostic(
        'prohibitedWrite',
        'Composition agent decision patches must not write rule-owned fields or generated code',
        { path: `${path}.${key}`, field: key }
      ));
    }
    pushProhibitedPatchWrites(item, diagnostics, contract, `${path}.${key}`);
  }
}

function pushUnsafePatchText(value, diagnostics, path = 'patch') {
  if (typeof value === 'string') {
    if (SOURCE_TEXT_PATTERN.test(value)) {
      diagnostics.push(agentPatchDiagnostic(
        'sourceTextRejected',
        'Composition agent decision patches must not contain DOM, Vue, or import source text',
        { path }
      ));
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      pushUnsafePatchText(item, diagnostics, `${path}[${index}]`);
    }
    return;
  }
  if (validPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      pushUnsafePatchText(item, diagnostics, `${path}.${key}`);
    }
  }
}

function reviewItemsByNodeId(plan = {}) {
  return new Map((plan.agentReviewItems ?? [])
    .filter((item) => item?.nodeId)
    .map((item) => [item.nodeId, item]));
}

function sourceLayerIdsForReviewItem(item = {}) {
  const ids = new Set(item.sourceLayerIds ?? []);
  for (const child of item.immutableFacts?.childOrder ?? []) {
    for (const id of child.sourceLayerIds ?? []) ids.add(id);
  }
  for (const text of item.immutableFacts?.textContent ?? []) {
    for (const id of text.sourceLayerIds ?? []) ids.add(id);
  }
  for (const asset of item.immutableFacts?.assetBindings ?? []) {
    for (const id of asset.sourceLayerIds ?? []) ids.add(id);
  }
  for (const candidates of Object.values(item.reviewableDecisions?.slotCandidates ?? {})) {
    for (const candidate of candidates ?? []) {
      for (const id of candidate.sourceLayerIds ?? []) ids.add(id);
    }
  }
  return ids;
}

function sourceLayerIdsForPlan(plan = {}) {
  const ids = new Set();
  for (const item of plan.agentReviewItems ?? []) {
    for (const id of sourceLayerIdsForReviewItem(item)) ids.add(id);
  }
  return ids;
}

function parseEvidenceRef(ref) {
  if (typeof ref !== 'string') {
    return null;
  }
  const match = /^agentReviewItems\[(\d+)]\.(immutableFacts|reviewableDecisions)(?:\.(.+))?$/.exec(ref);
  if (!match) {
    return null;
  }
  return {
    index: Number(match[1]),
    section: match[2],
    path: match[3] ? match[3].split('.').filter(Boolean) : []
  };
}

function nestedPathExists(value, path = []) {
  let current = value;
  for (const segment of path) {
    if (current === undefined || current === null) {
      return false;
    }
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        return false;
      }
      current = current[index];
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(Object(current), segment)) {
      return false;
    }
    current = current[segment];
  }
  return current !== undefined;
}

function validateDecisionRequiredFields(decision, diagnostics, path) {
  for (const field of AGENT_DECISION_REQUIRED_FIELDS) {
    if (decision[field] === undefined || decision[field] === null || decision[field] === '') {
      diagnostics.push(agentPatchDiagnostic(
        'requiredFieldMissing',
        `Composition agent decision is missing required field ${field}`,
        { path, field }
      ));
    }
  }
}

function validateDecisionEvidence(decision, diagnostics, path, agentReviewItems = []) {
  if (!Array.isArray(decision.evidenceRefs) || decision.evidenceRefs.length === 0) {
    diagnostics.push(agentPatchDiagnostic(
      'evidenceRefsMissing',
      'Composition agent decision requires evidenceRefs',
      { path }
    ));
    return;
  }
  for (const [index, ref] of decision.evidenceRefs.entries()) {
    const parsed = parseEvidenceRef(ref);
    if (!parsed) {
      diagnostics.push(agentPatchDiagnostic(
        'evidenceRefInvalid',
        'Composition agent evidenceRefs must reference immutableFacts or reviewableDecisions',
        { path: `${path}.evidenceRefs[${index}]`, ref }
      ));
      continue;
    }
    const reviewItem = agentReviewItems[parsed.index];
    if (!reviewItem) {
      diagnostics.push(agentPatchDiagnostic(
        'evidenceReviewItemMissing',
        'Composition agent evidenceRef points to a missing agent review item',
        { path: `${path}.evidenceRefs[${index}]`, ref, reviewItemIndex: parsed.index }
      ));
      continue;
    }
    if (!nestedPathExists(reviewItem[parsed.section], parsed.path)) {
      diagnostics.push(agentPatchDiagnostic(
        'evidencePathMissing',
        'Composition agent evidenceRef points to a missing evidence path',
        { path: `${path}.evidenceRefs[${index}]`, ref, evidencePath: parsed.path.join('.') }
      ));
    }
  }
}

function validateDecisionBasics({ decision, diagnostics, contract, reviewItems, agentReviewItems, index }) {
  const path = `patch.decisions[${index}]`;
  if (!validPlainObject(decision)) {
    diagnostics.push(agentPatchDiagnostic('decisionInvalid', 'Composition agent decision must be an object', { path }));
    return;
  }
  validateDecisionRequiredFields(decision, diagnostics, path);
  if (!reviewItems.has(decision.nodeId)) {
    diagnostics.push(agentPatchDiagnostic(
      'nodeMissing',
      'Composition agent decision nodeId does not match any agent review item',
      { path, nodeId: decision.nodeId ?? null }
    ));
  }
  if (!contract.allowedActions?.includes(decision.action)) {
    diagnostics.push(agentPatchDiagnostic(
      'actionUnsupported',
      'Composition agent decision action is not allowed by the contract',
      { path, action: decision.action ?? null }
    ));
  }
  if (!Number.isFinite(decision.confidence) || decision.confidence < 0 || decision.confidence > 1) {
    diagnostics.push(agentPatchDiagnostic(
      'confidenceInvalid',
      'Composition agent decision confidence must be a number from 0 to 1',
      { path, confidence: decision.confidence ?? null }
    ));
  }
  if (!Array.isArray(decision.reasons) || decision.reasons.length === 0) {
    diagnostics.push(agentPatchDiagnostic(
      'reasonsMissing',
      'Composition agent decision requires at least one reason',
      { path }
    ));
  }
  validateDecisionEvidence(decision, diagnostics, path, agentReviewItems);
}

function validateRoleOverride(decision, reviewItem, diagnostics, path) {
  if (decision.action !== 'override-role' || decision.role === undefined || !reviewItem) {
    return;
  }
  const allowedRoles = reviewItem.agentDecisionSchema?.allowedRoles ?? [];
  if (!allowedRoles.includes(decision.role)) {
    diagnostics.push(agentPatchDiagnostic(
      'roleUnsupported',
      'Composition agent role override must use an allowed role candidate',
      { path: `${path}.role`, role: decision.role, allowedRoles }
    ));
  }
}

function validateSlotAssignments(decision, reviewItem, diagnostics, globalSourceLayerIds, path) {
  if (decision.slotAssignments === undefined) {
    return;
  }
  if (!validPlainObject(decision.slotAssignments)) {
    diagnostics.push(agentPatchDiagnostic(
      'slotAssignmentsInvalid',
      'Composition agent slotAssignments must be an object of slot names to sourceLayerId arrays',
      { path: `${path}.slotAssignments` }
    ));
    return;
  }
  const allowedIds = reviewItem ? sourceLayerIdsForReviewItem(reviewItem) : globalSourceLayerIds;
  for (const [slot, sourceLayerIds] of Object.entries(decision.slotAssignments)) {
    if (!Array.isArray(sourceLayerIds)) {
      diagnostics.push(agentPatchDiagnostic(
        'slotAssignmentsInvalid',
        'Composition agent slot assignment must be an array of sourceLayerIds',
        { path: `${path}.slotAssignments.${slot}` }
      ));
      continue;
    }
    for (const sourceLayerId of sourceLayerIds) {
      if (!allowedIds.has(sourceLayerId)) {
        diagnostics.push(agentPatchDiagnostic(
          'slotSourceLayerUnknown',
          'Composition agent slot assignment must reference existing sourceLayerIds from review facts',
          { path: `${path}.slotAssignments.${slot}`, sourceLayerId }
        ));
      }
    }
  }
}

export function validateCompositionAgentDecisionPatch(plan = {}, patch = {}) {
  const diagnostics = [];
  const contract = plan.agentDecisionContract ?? agentDecisionContract();
  if (patch?.schemaVersion !== AGENT_DECISION_CONTRACT_VERSION) {
    diagnostics.push(agentPatchDiagnostic(
      'patchSchemaInvalid',
      'Composition agent decision patch schemaVersion is invalid'
    ));
  }
  if (patch?.outputKind !== contract.outputKind) {
    diagnostics.push(agentPatchDiagnostic(
      'outputKindInvalid',
      'Composition agent decision patch outputKind is invalid',
      { outputKind: patch?.outputKind ?? null }
    ));
  }
  if (!Array.isArray(patch?.decisions) || patch.decisions.length === 0) {
    diagnostics.push(agentPatchDiagnostic(
      'decisionsMissing',
      'Composition agent decision patch requires at least one decision'
    ));
  }
  pushProhibitedPatchWrites(patch, diagnostics, contract);
  pushUnsafePatchText(patch, diagnostics);

  const reviewItems = reviewItemsByNodeId(plan);
  const agentReviewItems = plan.agentReviewItems ?? [];
  const globalSourceLayerIds = sourceLayerIdsForPlan(plan);
  for (const [index, decision] of (patch?.decisions ?? []).entries()) {
    const path = `patch.decisions[${index}]`;
    validateDecisionBasics({ decision, diagnostics, contract, reviewItems, agentReviewItems, index });
    if (!validPlainObject(decision)) {
      continue;
    }
    const reviewItem = reviewItems.get(decision.nodeId);
    validateRoleOverride(decision, reviewItem, diagnostics, path);
    validateSlotAssignments(decision, reviewItem, diagnostics, globalSourceLayerIds, path);
  }
  return diagnostics;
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
  for (const node of flatNodes) {
    const confidence = confidenceForPlan(node);
    node.agentReviewRequired = agentReviewRequired(node, confidence);
  }
  const nodes = flatNodes.map(publicStructuredNode);
  const agentReviewItems = flatNodes
    .filter((node) => node.agentReviewRequired)
    .map(agentReviewItem);

  return {
    schemaVersion: COMPOSITION_PLAN_SCHEMA_VERSION,
    source: 'layoutTree',
    componentLibraries,
    agentGuidance: agentGuidance(),
    agentDecisionContract: agentDecisionContract(),
    roots: roots.map(publicStructuredNode),
    nodes,
    agentReviewItems,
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
