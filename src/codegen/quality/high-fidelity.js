import { qualityDiagnostic } from './schema.js';

function asNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function nodeRole(node = {}) {
  return node.role ?? node.semanticRole ?? node.type ?? 'unknown';
}

function nodeBounds(node = {}) {
  const geometry = node.geometry ?? {};
  return {
    x: asNumber(geometry.x),
    y: asNumber(geometry.y),
    width: asNumber(geometry.width),
    height: asNumber(geometry.height)
  };
}

function area(bounds = {}) {
  return Math.max(0, asNumber(bounds.width)) * Math.max(0, asNumber(bounds.height));
}

function overlapArea(left = {}, right = {}) {
  const x1 = Math.max(asNumber(left.x), asNumber(right.x));
  const y1 = Math.max(asNumber(left.y), asNumber(right.y));
  const x2 = Math.min(asNumber(left.x) + asNumber(left.width), asNumber(right.x) + asNumber(right.width));
  const y2 = Math.min(asNumber(left.y) + asNumber(left.height), asNumber(right.y) + asNumber(right.height));
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
}

function walkLayout(node, regions) {
  if (!node || typeof node !== 'object') {
    return;
  }
  regions.push({
    nodeId: String(node.id ?? node.sourceId ?? `region-${regions.length + 1}`),
    name: String(node.name ?? node.type ?? 'Unnamed region'),
    role: String(nodeRole(node)),
    bounds: nodeBounds(node),
    sourceLayerIds: Array.isArray(node.sourceLayerIds) ? node.sourceLayerIds : []
  });
  for (const child of node.children ?? []) {
    walkLayout(child, regions);
  }
}

export function flattenLayoutRegions(pageSpec = {}) {
  const safePageSpec = pageSpec ?? {};
  const regions = [];
  walkLayout(safePageSpec.layoutTree, regions);
  return regions;
}

export function mapClusterToRegion(cluster = {}, regions = []) {
  const clusterBounds = cluster.bounds ?? {};
  const clusterArea = Math.max(1, area(clusterBounds));
  let best = { region: null, overlapRatio: 0 };
  for (const region of regions) {
    const overlapRatio = Number((overlapArea(clusterBounds, region.bounds) / clusterArea).toFixed(6));
    const regionArea = area(region.bounds);
    const bestArea = best.region ? area(best.region.bounds) : Number.POSITIVE_INFINITY;
    if (overlapRatio > best.overlapRatio || (overlapRatio === best.overlapRatio && regionArea < bestArea)) {
      best = { region, overlapRatio };
    }
  }
  return best;
}

function componentFindings(componentMap = {}) {
  return (componentMap?.entries ?? []).map((entry, index) => ({
    index,
    role: entry.signature?.role ?? null,
    intent: entry.signature?.intent ?? null,
    library: entry.binding?.library ?? null,
    component: entry.binding?.component ?? null,
    confidence: entry.confidence ?? null
  }));
}

function visualClusters(visualEvidence = null) {
  return visualEvidence?.metrics?.analysis?.clusters ?? [];
}

export function evaluateHighFidelity(evidence = {}) {
  const regions = flattenLayoutRegions(evidence.pageSpec);
  const components = componentFindings(evidence.componentMap);
  const diagnostics = [];
  const visualEvidence = evidence.visualEvidence;
  const clusters = visualClusters(visualEvidence);

  if (regions.length === 0) {
    diagnostics.push(qualityDiagnostic(
      'quality.fidelity.pageSpecMissing',
      'warn',
      'Page Spec layout regions are unavailable; high-fidelity evaluation is degraded'
    ));
  }

  if (!visualEvidence || visualEvidence.status !== 'available') {
    diagnostics.push(qualityDiagnostic(
      'quality.fidelity.visualEvidenceDegraded',
      'warn',
      'Visual evidence is unavailable; high-fidelity visual region mapping is degraded',
      { visualEvidenceStatus: visualEvidence?.status ?? null }
    ));
  }

  for (const [index, cluster] of clusters.entries()) {
    const mapped = mapClusterToRegion(cluster, regions);
    if (mapped.region) {
      diagnostics.push(qualityDiagnostic(
        'quality.fidelity.visualRegionDrift',
        'warn',
        'Visual drift overlaps a source-traceable layout region',
        {
          clusterIndex: index,
          nodeId: mapped.region.nodeId,
          role: mapped.region.role,
          bounds: mapped.region.bounds,
          sourceLayerIds: mapped.region.sourceLayerIds,
          changedPixels: cluster.changedPixels ?? null,
          changedRatio: cluster.changedRatio ?? null,
          overlapRatio: mapped.overlapRatio
        }
      ));
    } else {
      diagnostics.push(qualityDiagnostic(
        'quality.fidelity.unmappedVisualCluster',
        'warn',
        'Visual drift cluster could not be mapped to a Page Spec region',
        { clusterIndex: index, bounds: cluster.bounds ?? null }
      ));
    }
  }

  const degraded = diagnostics.some((diagnostic) => diagnostic.code !== 'quality.fidelity.visualRegionDrift');
  const driftPenalty = Math.min(0.35, clusters.length * 0.08);
  const degradationPenalty = degraded ? 0.12 : 0;

  return {
    score: Number(Math.max(0, 1 - driftPenalty - degradationPenalty).toFixed(3)),
    degraded,
    evidence: [
      regions.length > 0 ? 'pageSpec.layoutTree' : 'pageSpec.missing',
      visualEvidence?.status === 'available' ? 'visualEvidence.available' : 'visualEvidence.degraded',
      components.length > 0 ? 'componentMap.entries' : 'componentMap.missing'
    ],
    regions,
    components,
    diagnostics
  };
}
