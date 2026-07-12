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
  if (reasons.includes('geometry.single-content')) {
    return 'geometry.single-content';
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
    alignItems: result.alignItems ?? null,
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

function hasPaintStyle(node) {
  const styles = node?.styles ?? {};
  return (styles.fills ?? []).length > 0 ||
    (styles.borders ?? []).length > 0 ||
    (styles.shadows ?? []).length > 0 ||
    (styles.innerShadows ?? []).length > 0 ||
    Number(styles.blur?.radius ?? 0) > 0;
}

function geometryArea(node) {
  const geometry = node?.geometry ?? {};
  return Number(geometry.width ?? 0) * Number(geometry.height ?? 0);
}

function averageSiblingArea(parent, node) {
  const areas = (parent?.children ?? [])
    .filter((sibling) => sibling !== node && sibling.visible !== false)
    .map(geometryArea)
    .filter((area) => area > 0);
  return areas.length > 0 ? areas.reduce((sum, area) => sum + area, 0) / areas.length : 0;
}

function isEmptyNoPaintHelperNode(node, parent = null) {
  if (!node || node.visible === false || node.mask === true || node.asset) {
    return false;
  }
  if (node.type === 'slice' || node.type === 'text' || node.type === 'image' || node.type === 'shape') {
    return false;
  }
  if ((node.children ?? []).length > 0) {
    return false;
  }
  if (!parent || hasPaintStyle(node)) {
    return false;
  }
  const nodeGeometry = node.geometry ?? {};
  const parentGeometry = parent.geometry ?? {};
  const nodeWidth = Number(nodeGeometry.width ?? 0);
  const nodeHeight = Number(nodeGeometry.height ?? 0);
  const parentWidth = Number(parentGeometry.width ?? 0);
  const parentHeight = Number(parentGeometry.height ?? 0);
  const averageArea = averageSiblingArea(parent, node);
  const area = geometryArea(node);
  return nodeWidth >= parentWidth * 0.75 ||
    nodeHeight >= parentHeight * 0.75 ||
    (averageArea > 0 && area >= averageArea * 4);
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
  return (node.children ?? []).filter((child) => (
    child.visible !== false &&
    child.type !== 'slice' &&
    child.mask !== true &&
    !isEmptyNoPaintHelperNode(child, node)
  )).length;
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
    ...(layout.padding ? { padding: layout.padding } : {}),
    ...(layout.alignItems ? { alignItems: layout.alignItems } : {}),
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
