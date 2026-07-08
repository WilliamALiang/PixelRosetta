import { inferResponsiveLayout } from '../codegen/layout/responsive.js';

export const PREVIEW_LAYOUT_REPORT_SCHEMA_VERSION = 'pixelrosetta.preview-layout-report.v1';

const MIN_PREVIEW_LAYOUT_CONFIDENCE = 0.7;

function layoutSource(reasons = []) {
  if (reasons.some((reason) => String(reason).startsWith('layoutHints.autoLayout'))) {
    return 'layoutHints.autoLayout';
  }
  if (reasons.includes('geometry.horizontal-stack')) {
    return 'geometry.horizontal-stack';
  }
  if (reasons.includes('geometry.vertical-stack')) {
    return 'geometry.vertical-stack';
  }
  if (reasons.includes('geometry.grid')) {
    return 'geometry.grid';
  }
  return reasons[0] ?? 'unknown';
}

function previewLayoutFromResponsiveResult(result) {
  if (!result || (result.strategy !== 'flex-row' && result.strategy !== 'flex-column' && result.strategy !== 'grid')) {
    return null;
  }
  const confidence = Number(result.confidence ?? 0);
  if (confidence < MIN_PREVIEW_LAYOUT_CONFIDENCE) {
    return null;
  }
  return {
    strategy: result.strategy,
    direction: result.strategy === 'flex-row' ? 'row' : 'column',
    gap: Number.isFinite(Number(result.gap)) ? Number(result.gap) : null,
    padding: result.padding ?? null,
    source: layoutSource(result.reasons),
    confidence,
    grid: result.grid ?? null,
    ignoredChildNodeIds: result.ignoredChildNodeIds ?? []
  };
}

function isReplacementAssetNode(node) {
  return Boolean(node?.asset?.replacement);
}

function maskChild(node) {
  return (node?.children ?? []).find((child) => child.mask === true);
}

function hasMask(node) {
  return Boolean(maskChild(node));
}

function isPreviewGroupContainer(node, rootId) {
  if (!node || node.visible === false || node.id === rootId) {
    return false;
  }
  if (isReplacementAssetNode(node) || hasMask(node)) {
    return false;
  }
  return node.type !== 'slice' && node.type !== 'text' && node.type !== 'image' && node.type !== 'shape';
}

function canDescendInStructuredPreview(node) {
  if (!node || node.visible === false) {
    return false;
  }
  if (isReplacementAssetNode(node)) {
    return false;
  }
  return node.type !== 'slice' && node.type !== 'text' && node.type !== 'image' && node.type !== 'shape';
}

function renderedChildCount(node) {
  return (node.children ?? []).filter((child) => child.visible !== false && child.type !== 'slice' && child.mask !== true).length;
}

function reportEntryForNode(node, layout) {
  return {
    nodeId: String(node.id ?? node.sourceId ?? 'unknown'),
    sourceLayerIds: Array.isArray(node.sourceLayerIds) ? node.sourceLayerIds : [],
    name: node.name ?? null,
    strategy: layout.strategy,
    source: layout.source,
    confidence: layout.confidence,
    ...(layout.gap !== null ? { gap: layout.gap } : {}),
    ...(layout.grid ? {
      rowCount: layout.grid.rowCount,
      columnCount: layout.grid.columnCount
    } : {}),
    ...(layout.ignoredChildNodeIds.length > 0 ? {
      ignoredChildNodeIds: layout.ignoredChildNodeIds,
      ignoredChildCount: layout.ignoredChildNodeIds.length
    } : {}),
    childCount: renderedChildCount(node)
  };
}

function walkPreviewLayouts(sourceNode, resultNode, { rootId, map, layouts }) {
  if (!sourceNode || !resultNode) {
    return;
  }
  const layout = isPreviewGroupContainer(sourceNode, rootId) ? previewLayoutFromResponsiveResult(resultNode) : null;
  if (layout) {
    map.set(sourceNode.id, layout);
    layouts.push(reportEntryForNode(sourceNode, layout));
  }
  if (!canDescendInStructuredPreview(sourceNode)) {
    return;
  }
  const sourceChildren = sourceNode.children ?? [];
  const resultChildren = resultNode.children ?? [];
  for (let index = 0; index < sourceChildren.length; index += 1) {
    if (hasMask(sourceNode) && sourceChildren[index].mask === true) {
      continue;
    }
    walkPreviewLayouts(sourceChildren[index], resultChildren[index], { rootId, map, layouts });
  }
}

export function createPreviewLayoutEntries(root) {
  const map = new Map();
  const layouts = [];
  walkPreviewLayouts(root, inferResponsiveLayout(root), { rootId: root?.id, map, layouts });
  return { map, layouts };
}

export function createPreviewLayoutMap(root) {
  return createPreviewLayoutEntries(root).map;
}

function summarizePreviewLayouts(layouts) {
  return {
    total: layouts.length,
    flexRowCount: layouts.filter((layout) => layout.strategy === 'flex-row').length,
    flexColumnCount: layouts.filter((layout) => layout.strategy === 'flex-column').length,
    gridCount: layouts.filter((layout) => layout.strategy === 'grid').length,
    ignoredChildCount: layouts.reduce((count, layout) => count + (layout.ignoredChildNodeIds?.length ?? 0), 0),
    geometryInferredCount: layouts.filter((layout) => String(layout.source).startsWith('geometry.')).length,
    autoLayoutHintCount: layouts.filter((layout) => layout.source === 'layoutHints.autoLayout').length
  };
}

export function createPreviewLayoutReport(spec = {}) {
  const { layouts } = createPreviewLayoutEntries(spec.layoutTree ?? {});
  return {
    schemaVersion: PREVIEW_LAYOUT_REPORT_SCHEMA_VERSION,
    summary: summarizePreviewLayouts(layouts),
    layouts
  };
}
