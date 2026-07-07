import { QUALITY_REPAIR_PLAN_SCHEMA_VERSION } from './schema.js';

const KIND_BY_DIAGNOSTIC = {
  'quality.component.lowConfidenceBinding': 'component-remap',
  'quality.component.domFallbackUsed': 'component-remap',
  'quality.component.slotMissing': 'slot-remap',
  'quality.component.slotUnsupported': 'slot-remap',
  'quality.component.themeBypassed': 'theme-token-adjustment',
  'quality.component.overridePolicyRisk': 'shared-override-adjustment',
  'quality.project.importSourceMissing': 'project-import-fix',
  'quality.project.styleEntryMissing': 'project-import-fix',
  'quality.visual.changedPixelsHigh': 'visual-layout-review',
  'quality.visual.layoutBoundsDrift': 'visual-layout-review',
  'quality.fidelity.visualRegionDrift': 'visual-layout-review',
  'quality.fidelity.unmappedVisualCluster': 'visual-layout-review'
};

function sanitizeText(value) {
  if (typeof value !== 'string') {
    return value;
  }
  return value
    .replace(/::v-deep/g, '[prohibited-deep-selector]')
    .replace(/:deep/g, '[prohibited-deep-selector]');
}

function sanitizePayload(value) {
  if (typeof value === 'string') {
    return sanitizeText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePayload(item));
  }
  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entryValue]) => [key, sanitizePayload(entryValue)])
  );
}

function allDiagnostics(report) {
  return [
    ...(report?.diagnostics ?? []),
    ...Object.values(report?.dimensions ?? {}).flatMap((dimension) => dimension?.diagnostics ?? [])
  ];
}

function uniqueDiagnostics(report) {
  const seen = new Set();
  const diagnostics = [];

  for (const diagnostic of allDiagnostics(report)) {
    const key = JSON.stringify([
      diagnostic.code ?? null,
      diagnostic.severity ?? null,
      diagnostic.message ?? null,
      diagnostic.nodeId ?? null,
      diagnostic.path ?? null,
      diagnostic.slot ?? null
    ]);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    diagnostics.push(diagnostic);
  }

  return diagnostics;
}

function dimensionForDiagnostic(code) {
  if (code?.startsWith('quality.visual.')) {
    return 'visual';
  }
  if (code?.startsWith('quality.fidelity.')) {
    return 'highFidelity';
  }
  if (code?.startsWith('quality.project.')) {
    return 'projectIntegration';
  }
  return 'componentMapping';
}

function proposedChangeForDiagnostic(kind, diagnostic) {
  return sanitizePayload({
    action: kind,
    summary: sanitizeText(diagnostic.message ?? 'Manual review required'),
    region: diagnostic.bounds
      ? {
          nodeId: diagnostic.nodeId ?? null,
          role: diagnostic.role ?? null,
          bounds: diagnostic.bounds,
          overlapRatio: diagnostic.overlapRatio ?? null
        }
      : null,
    sourceLayerIds: diagnostic.sourceLayerIds ?? []
  });
}

function suggestionForDiagnostic(diagnostic, index) {
  const kind = KIND_BY_DIAGNOSTIC[diagnostic.code] ?? 'manual-review';

  return sanitizePayload({
    id: `repair.${kind}.${index + 1}`,
    kind,
    dimension: dimensionForDiagnostic(diagnostic.code),
    risk: diagnostic.severity === 'block' ? 'medium' : 'low',
    confidence: diagnostic.severity === 'block' ? 0.7 : 0.8,
    requiresAcceptance: true,
    target: {
      nodeId: diagnostic.nodeId ?? null,
      path: diagnostic.path ?? null
    },
    evidence: [sanitizeText(diagnostic.message ?? 'Manual review required')],
    proposedChange: proposedChangeForDiagnostic(kind, diagnostic),
    futureApply: {
      supported: false,
      reason: 'v7 repair plans are advisory only'
    }
  });
}

export function buildQualityRepairPlan(report = {}) {
  const diagnostics = uniqueDiagnostics(report);
  const suggestions = diagnostics.map(suggestionForDiagnostic);

  return {
    schemaVersion: QUALITY_REPAIR_PLAN_SCHEMA_VERSION,
    createdAt: new Date(0).toISOString(),
    status: suggestions.length === 0 ? 'clean' : report.status === 'fail' ? 'blocked' : 'needs-review',
    sourceReport: 'pixelrosetta.quality-report.json',
    suggestions,
    diagnostics: sanitizePayload(diagnostics)
  };
}
