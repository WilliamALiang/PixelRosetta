import { qualityDiagnostic } from './schema.js';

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
  return report?.decisions ?? report?.bindings ?? report?.items ?? [];
}

export function evaluateComponentMapping(evidence = {}) {
  const diagnostics = [];
  const decisions = decisionsFromReport(evidence.componentBindingsReport);

  for (const decision of decisions) {
    const selected = decision.selected ?? decision.binding ?? {};
    const confidence = selected.confidence ?? decision.confidence ?? 0;
    const nodeId = decision.nodeId ?? null;
    const label = decision.nodeId ?? decision.role ?? 'unknown node';

    if (confidence < 0.7) {
      diagnostics.push(qualityDiagnostic(
        'quality.component.lowConfidenceBinding',
        'warn',
        `Low confidence component binding for ${label}`,
        { nodeId, confidence }
      ));
    }

    if (selected.fallback === true || selected.library === 'dom' || decision.fallback === true) {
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

  if (evidence.componentMap?.projectFingerprint === null) {
    diagnostics.push(qualityDiagnostic(
      'quality.component.bindingMemoryProjectMismatch',
      'block',
      'Component map is missing projectFingerprint'
    ));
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
