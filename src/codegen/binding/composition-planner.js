export const COMPOSITION_PLAN_SCHEMA_VERSION = 'pixelrosetta.composition-plan.v1';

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

export function createCompositionPlan({ bindingReport } = {}) {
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
