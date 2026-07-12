export function normalizeResourceName(value) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/[-_]/g, '');
}

const GENERIC_RESOURCE_NAMES = new Set([
  'bitmap',
  'combinedshape',
  'ellipse',
  'group',
  'mask',
  'oval',
  'path',
  'polygon',
  'rect',
  'rectangle',
  'shape',
  'shapegroup',
  'shapepath',
  'vector',
  '图层',
  '编组',
  '多边形',
  '矩形',
  '蒙版',
  '路径',
  '椭圆形',
  '形状',
  '形状结合',
  '组合'
].map(normalizeResourceName));

export function isGenericResourceName(value) {
  const normalized = normalizeResourceName(value);
  if (GENERIC_RESOURCE_NAMES.has(normalized)) {
    return true;
  }
  const withoutTrailingNumber = normalized.replace(/\d+$/, '');
  return withoutTrailingNumber !== normalized && GENERIC_RESOURCE_NAMES.has(withoutTrailingNumber);
}

export function resourceSizeRatioClose(left = {}, right = {}) {
  const leftWidth = Number(left.width ?? 0);
  const leftHeight = Number(left.height ?? 0);
  const rightWidth = Number(right.width ?? 0);
  const rightHeight = Number(right.height ?? 0);
  if (leftWidth <= 0 || leftHeight <= 0 || rightWidth <= 0 || rightHeight <= 0) {
    return false;
  }

  const widthRatio = Math.abs(leftWidth - rightWidth) / Math.max(leftWidth, rightWidth);
  const heightRatio = Math.abs(leftHeight - rightHeight) / Math.max(leftHeight, rightHeight);
  const leftAspect = leftWidth / leftHeight;
  const rightAspect = rightWidth / rightHeight;
  const aspectRatio = Math.abs(leftAspect - rightAspect) / Math.max(leftAspect, rightAspect);
  return widthRatio <= 0.25 && heightRatio <= 0.25 && aspectRatio <= 0.15;
}

function pageLayerId(node = {}) {
  return node.sourceId ?? node.sourceLayerIds?.[0] ?? node.id ?? null;
}

function isPageNodeMatchable(node = {}) {
  const id = pageLayerId(node);
  const normalized = normalizeResourceName(node.name);
  return Boolean(
    id &&
    normalized &&
    !isGenericResourceName(normalized) &&
    node.type !== 'frame' &&
    node.type !== 'slice' &&
    node.type !== 'image' &&
    node.type !== 'text'
  );
}

function matchForNode(node, resourceCandidates) {
  const normalized = normalizeResourceName(node.name);
  const matches = resourceCandidates.filter((candidate) => {
    const candidateName = candidate.normalizedName ?? normalizeResourceName(candidate.name);
    return candidateName === normalized && !isGenericResourceName(candidateName);
  });
  if (matches.length === 0) {
    return null;
  }
  const closeMatches = matches.filter((candidate) => resourceSizeRatioClose(node.geometry, candidate.geometry));
  return closeMatches.find((candidate) => candidate.asset) ?? closeMatches[0] ?? null;
}

function bindingForMatch(node, match, provider) {
  const closeSize = resourceSizeRatioClose(node.geometry, match.geometry);
  const base = {
    pageLayerId: pageLayerId(node),
    resourceLayerId: match.resourceLayerId,
    resourceArtboardId: match.resourceArtboardId,
    matchKind: closeSize ? 'size-name' : 'exact-name',
    confidence: closeSize ? 0.95 : 0.9,
    provider
  };

  if (match.asset) {
    return {
      ...base,
      assetId: match.asset.id,
      decision: 'use-asset',
      reason: closeSize ? 'matched-resource-bitmap-by-name-and-size' : 'matched-resource-bitmap-by-name'
    };
  }

  return {
    ...base,
    confidence: closeSize ? 0.75 : 0.7,
    decision: 'unavailable',
    reason: 'matched-resource-slice-without-bitmap-bytes'
  };
}

export function matchResourceCandidates(pageNodes = [], resourceCandidates = [], options = {}) {
  const provider = options.spatialIndexProvider?.available ? 'rbush' : 'linear';
  const matches = [];
  const usedPageLayerIds = new Set();

  for (const node of pageNodes) {
    const id = pageLayerId(node);
    if (!isPageNodeMatchable(node) || usedPageLayerIds.has(id)) {
      continue;
    }

    const match = matchForNode(node, resourceCandidates);
    if (!match) {
      continue;
    }

    matches.push(bindingForMatch(node, match, provider));
    usedPageLayerIds.add(id);
  }

  return matches;
}
