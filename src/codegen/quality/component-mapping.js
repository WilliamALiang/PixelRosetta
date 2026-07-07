import { qualityDiagnostic } from './schema.js';

const COMPONENT_MAP_SCHEMA_VERSION = 'pixelrosetta.component-map.v1';
const ADAPTER_LOCK_SCHEMA_VERSION = 'pixelrosetta.adapter-lock.v1';
const PRIMITIVE_RENDER_ROLES = new Set(['container', 'icon', 'image', 'text']);

function scoreFromDiagnostics(diagnostics) {
  let score = 1;
  for (const diagnostic of diagnostics) {
    if (diagnostic.severity === 'block') {
      score -= 0.3;
      continue;
    }
    if (diagnostic.severity === 'warn') {
      score -= 0.1;
    }
  }
  return Math.max(0, Number(score.toFixed(3)));
}

function decisionsFromReport(report) {
  const decisions = report?.decisions ?? report?.bindings ?? report?.items;
  return Array.isArray(decisions) ? decisions : null;
}

function validAdapterLockEntry(adapter) {
  return typeof adapter?.id === 'string' &&
    adapter.id.length > 0 &&
    adapter.adapterSdkVersion === 2 &&
    Object.hasOwn(adapter, 'libraryVersionRange') &&
    Object.hasOwn(adapter, 'detectedLibraryVersion') &&
    typeof adapter.catalogHash === 'string' &&
    adapter.catalogHash.length > 0;
}

function pushRequiredArtifactDiagnostics(evidence, diagnostics) {
  const decisions = decisionsFromReport(evidence.componentBindingsReport);
  if (!evidence.componentBindingsReport) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.bindingsReportMissing',
      'block',
      'Component bindings report is missing'
    ));
  } else if (!decisions) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.bindingsReportInvalid',
      'block',
      'Component bindings report does not contain a decisions array'
    ));
  }

  if (!evidence.componentMap) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.componentMapMissing',
      'block',
      'Component map artifact is missing'
    ));
  } else if (
    evidence.componentMap.schemaVersion !== COMPONENT_MAP_SCHEMA_VERSION ||
    !Array.isArray(evidence.componentMap.entries)
  ) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.componentMapInvalid',
      'block',
      'Component map artifact is invalid'
    ));
  } else if (!evidence.componentMap.projectFingerprint) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.bindingMemoryProjectMismatch',
      'block',
      'Component map is missing projectFingerprint'
    ));
  }

  if (!evidence.adapterLock) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.adapterLockMissing',
      'block',
      'Adapter lock artifact is missing'
    ));
  } else if (
    evidence.adapterLock.schemaVersion !== ADAPTER_LOCK_SCHEMA_VERSION ||
    !Array.isArray(evidence.adapterLock.adapters) ||
    !evidence.adapterLock.adapters.every(validAdapterLockEntry)
  ) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.adapterLockInvalid',
      'block',
      'Adapter lock artifact is invalid'
    ));
  }

  return decisions ?? [];
}

function decisionRole(decision = {}) {
  return decision.semanticNode?.role ?? decision.role ?? decision.selected?.role ?? decision.binding?.role ?? null;
}

function isPrimitiveNoCandidateFallback(decision = {}) {
  const candidates = decision.candidates ?? decision.binding?.candidates ?? [];
  const selected = decision.selected ?? decision.binding ?? {};
  const fallback = selected.fallback === true || selected.library === 'dom' || decision.fallback === true;
  return fallback && candidates.length === 0 && PRIMITIVE_RENDER_ROLES.has(decisionRole(decision));
}

export function evaluateComponentMapping(evidence = {}) {
  const diagnostics = [];
  const decisions = pushRequiredArtifactDiagnostics(evidence, diagnostics);

  for (const decision of decisions) {
    const selected = decision.selected ?? decision.binding ?? {};
    const confidence = selected.confidence ?? decision.confidence ?? 0;
    const nodeId = decision.nodeId ?? null;
    const label = decision.nodeId ?? decision.role ?? 'unknown node';
    const nonActionablePrimitive = isPrimitiveNoCandidateFallback(decision);

    if (!nonActionablePrimitive && confidence < 0.7) {
      diagnostics.push(qualityDiagnostic(
        'quality.component.lowConfidenceBinding',
        'warn',
        `Low confidence component binding for ${label}`,
        { nodeId, confidence }
      ));
    }

    if (!nonActionablePrimitive && (selected.fallback === true || selected.library === 'dom' || decision.fallback === true)) {
      diagnostics.push(qualityDiagnostic(
        'quality.component.domFallbackUsed',
        'warn',
        `DOM fallback used for ${label}`,
        { nodeId }
      ));
    }

    for (const slot of decision.slotAssignments ?? decision.slots ?? []) {
      const slotName = slot.slot ?? slot.name ?? 'unknown';
      if (slot.status === 'missing') {
        diagnostics.push(qualityDiagnostic(
          'quality.component.slotMissing',
          'warn',
          `Slot ${slotName} is not satisfied`,
          { nodeId, slot: slotName }
        ));
        continue;
      }
      if (slot.supported === false) {
        diagnostics.push(qualityDiagnostic(
          'quality.component.slotUnsupported',
          'warn',
          `Slot ${slotName} is not supported`,
          { nodeId, slot: slotName }
        ));
      }
    }

    if (decision.stylePolicy?.themeApplied === false && decision.stylePolicy?.sharedOverride === true) {
      diagnostics.push(qualityDiagnostic(
        'quality.component.themeBypassed',
        'warn',
        `Shared override used before theme coverage for ${label}`,
        { nodeId }
      ));
    }
  }

  return {
    score: scoreFromDiagnostics(diagnostics),
    evidence: [
      `component.decisions:${decisions.length}`,
      evidence.componentMap?.projectFingerprint
        ? `componentMap.projectFingerprint:${evidence.componentMap.projectFingerprint}`
        : 'componentMap.projectFingerprint:missing',
      evidence.adapterLock?.adapters
        ? `adapterLock.adapters:${evidence.adapterLock.adapters.length}`
        : 'adapterLock.missing',
      evidence.themeDeltaReport?.remainingDeltas
        ? `themeDelta.remaining:${evidence.themeDeltaReport.remainingDeltas.length}`
        : 'themeDelta.missing'
    ],
    diagnostics
  };
}
