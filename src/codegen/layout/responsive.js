export const RESPONSIVE_LAYOUT_SCHEMA_VERSION = 'pixelrosetta.responsive-layout.v1';

function asNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function bounds(node = {}) {
  const geometry = node.geometry ?? {};
  return {
    x: asNumber(geometry.x),
    y: asNumber(geometry.y),
    width: asNumber(geometry.width),
    height: asNumber(geometry.height)
  };
}

function nodeId(node) {
  return String(node.id ?? node.sourceId ?? 'unknown');
}

function overlaps(left, right) {
  const a = bounds(left);
  const b = bounds(right);
  return a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y;
}

function coversParent(child, parent) {
  const childBounds = bounds(child);
  const parentBounds = bounds(parent);
  const tolerance = 0.75;
  return Math.abs(childBounds.x - parentBounds.x) <= tolerance &&
    Math.abs(childBounds.y - parentBounds.y) <= tolerance &&
    Math.abs(childBounds.width - parentBounds.width) <= tolerance &&
    Math.abs(childBounds.height - parentBounds.height) <= tolerance;
}

function isDecorativeBackgroundChild(child, parent) {
  if (!child || child.visible === false || child.mask === true || child.type === 'slice' || child.type === 'text') {
    return false;
  }
  if (!coversParent(child, parent)) {
    return false;
  }
  return child.type === 'shape' || child.type === 'image' || child.asset?.replacement === true;
}

function hasPaintStyle(node) {
  const styles = node?.styles ?? {};
  return (styles.fills ?? []).length > 0 ||
    (styles.borders ?? []).length > 0 ||
    (styles.shadows ?? []).length > 0 ||
    (styles.innerShadows ?? []).length > 0 ||
    Number(styles.blur?.radius ?? 0) > 0;
}

function averageArea(nodes = []) {
  const areas = nodes
    .map((node) => {
      const box = bounds(node);
      return box.width * box.height;
    })
    .filter((area) => area > 0);
  return areas.length > 0 ? areas.reduce((sum, area) => sum + area, 0) / areas.length : 0;
}

function isEmptyNoPaintHelperChild(child, parent, siblings = []) {
  if (!child || child.visible === false || child.mask === true || child.asset) {
    return false;
  }
  if (child.type === 'slice' || child.type === 'text' || child.type === 'image' || child.type === 'shape') {
    return false;
  }
  if ((child.children ?? []).length > 0) {
    return false;
  }
  if (hasPaintStyle(child)) {
    return false;
  }
  const childBounds = bounds(child);
  const parentBounds = bounds(parent);
  const siblingAverageArea = averageArea(siblings.filter((sibling) => sibling !== child && sibling.visible !== false));
  const childArea = childBounds.width * childBounds.height;
  return childBounds.width >= parentBounds.width * 0.75 ||
    childBounds.height >= parentBounds.height * 0.75 ||
    (siblingAverageArea > 0 && childArea >= siblingAverageArea * 4);
}

function layoutChildrenForGeometry(node, children = []) {
  const ignoredReasonsById = new Map();
  const ignoredChildren = children.filter((child) => {
    if (child?.visible === false) {
      ignoredReasonsById.set(nodeId(child), 'geometry.hidden-layer');
      return true;
    }
    if (isEmptyNoPaintHelperChild(child, node, children)) {
      ignoredReasonsById.set(nodeId(child), 'geometry.empty-helper-layer');
      return true;
    }
    if (isDecorativeBackgroundChild(child, node)) {
      ignoredReasonsById.set(nodeId(child), 'geometry.decorative-background');
      return true;
    }
    return false;
  });
  if (ignoredChildren.length === 0) {
    return { layoutChildren: children, ignoredChildNodeIds: [], ignoredReasons: [] };
  }
  const ignoredIds = new Set(ignoredChildren.map(nodeId));
  return {
    layoutChildren: children.filter((child) => !ignoredIds.has(nodeId(child))),
    ignoredChildNodeIds: [...ignoredIds],
    ignoredReasons: [...new Set([...ignoredReasonsById.values()])]
  };
}

function hasOverlaps(children = []) {
  for (let left = 0; left < children.length; left += 1) {
    for (let right = left + 1; right < children.length; right += 1) {
      if (overlaps(children[left], children[right])) {
        return true;
      }
    }
  }
  return false;
}

function averageGap(gaps) {
  if (gaps.length === 0) {
    return 0;
  }
  return Number((gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toFixed(3));
}

function roundLayoutNumber(value) {
  return Number(Number(value).toFixed(3));
}

function geometryPadding(parent, children = []) {
  if (children.length === 0) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const parentBounds = bounds(parent);
  const childBounds = children.map(bounds);
  const minX = Math.min(...childBounds.map((box) => box.x));
  const minY = Math.min(...childBounds.map((box) => box.y));
  const maxX = Math.max(...childBounds.map((box) => box.x + box.width));
  const maxY = Math.max(...childBounds.map((box) => box.y + box.height));
  return {
    top: roundLayoutNumber(Math.max(0, minY - parentBounds.y)),
    right: roundLayoutNumber(Math.max(0, parentBounds.x + parentBounds.width - maxX)),
    bottom: roundLayoutNumber(Math.max(0, parentBounds.y + parentBounds.height - maxY)),
    left: roundLayoutNumber(Math.max(0, minX - parentBounds.x))
  };
}

function centerOf(node, axis) {
  const box = bounds(node);
  return axis === 'x' ? box.x + box.width / 2 : box.y + box.height / 2;
}

function spread(values = []) {
  if (values.length === 0) {
    return 0;
  }
  return Math.max(...values) - Math.min(...values);
}

function crossAxisAlignment(children = [], direction) {
  if (children.length < 2) {
    return undefined;
  }
  const axis = direction === 'column' ? 'x' : 'y';
  const dimension = axis === 'x' ? 'width' : 'height';
  const boxes = children.map(bounds);
  const dimensions = boxes.map((box) => box[dimension]).filter((value) => value > 0);
  const tolerance = Math.max(1, averageGap(dimensions) * 0.1);
  const starts = boxes.map((box) => axis === 'x' ? box.x : box.y);
  const ends = boxes.map((box) => axis === 'x' ? box.x + box.width : box.y + box.height);
  const centers = children.map((child) => centerOf(child, axis));

  if (spread(centers) <= tolerance) {
    return 'center';
  }
  if (spread(starts) <= tolerance) {
    return 'start';
  }
  if (spread(ends) <= tolerance) {
    return 'end';
  }
  return undefined;
}

function verticalStackGap(children = []) {
  if (children.length < 2) {
    return null;
  }
  const sorted = [...children].sort((left, right) => bounds(left).y - bounds(right).y);
  const gaps = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = bounds(sorted[index - 1]);
    const current = bounds(sorted[index]);
    const gap = current.y - (previous.y + previous.height);
    if (gap < 0) {
      return null;
    }
    gaps.push(gap);
  }
  return averageGap(gaps);
}

function horizontalStackGap(children = []) {
  if (children.length < 2) {
    return null;
  }
  const sorted = [...children].sort((left, right) => bounds(left).x - bounds(right).x);
  const heights = sorted.map((node) => bounds(node).height).filter((height) => height > 0);
  const averageHeight = averageGap(heights);
  const alignmentTolerance = Math.max(2, averageHeight * 0.25);
  const firstCenterY = bounds(sorted[0]).y + bounds(sorted[0]).height / 2;
  const gaps = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = bounds(sorted[index - 1]);
    const current = bounds(sorted[index]);
    const currentCenterY = current.y + current.height / 2;
    if (Math.abs(currentCenterY - firstCenterY) > alignmentTolerance) {
      return null;
    }
    const gap = current.x - (previous.x + previous.width);
    if (gap < 0) {
      return null;
    }
    gaps.push(gap);
  }
  return averageGap(gaps);
}

function clusterByCenter(children = [], axis) {
  if (children.length === 0) {
    return [];
  }
  const dimension = axis === 'x' ? 'width' : 'height';
  const dimensions = children.map((node) => bounds(node)[dimension]).filter((value) => value > 0);
  const tolerance = Math.max(2, averageGap(dimensions) * 0.2);
  const sorted = [...children].sort((left, right) => centerOf(left, axis) - centerOf(right, axis));
  const clusters = [];
  for (const node of sorted) {
    const center = centerOf(node, axis);
    const last = clusters[clusters.length - 1];
    if (last && Math.abs(center - last.center) <= tolerance) {
      last.members.push(node);
      last.center = averageGap(last.members.map((member) => centerOf(member, axis)));
    } else {
      clusters.push({ center, members: [node] });
    }
  }
  return clusters;
}

function bandForCluster(cluster, axis, index) {
  const starts = cluster.members.map((node) => {
    const box = bounds(node);
    return axis === 'x' ? box.x : box.y;
  });
  const ends = cluster.members.map((node) => {
    const box = bounds(node);
    return axis === 'x' ? box.x + box.width : box.y + box.height;
  });
  const start = Math.min(...starts);
  const end = Math.max(...ends);
  return {
    index,
    start: roundLayoutNumber(start),
    size: roundLayoutNumber(end - start)
  };
}

function tracksForBands(bands) {
  const sorted = [...bands].sort((left, right) => left.start - right.start);
  const tracks = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const band = sorted[index];
    tracks.push(band.size);
    const next = sorted[index + 1];
    if (next) {
      const gap = roundLayoutNumber(next.start - (band.start + band.size));
      if (gap < 0) {
        return null;
      }
      tracks.push(gap);
    }
  }
  return tracks;
}

function clusterIndexForNode(clusters, node) {
  return clusters.findIndex((cluster) => cluster.members.includes(node));
}

function gridGeometry(children = []) {
  if (children.length < 4) {
    return null;
  }
  const rowClusters = clusterByCenter(children, 'y');
  const columnClusters = clusterByCenter(children, 'x');
  if (rowClusters.length < 2 || columnClusters.length < 2) {
    return null;
  }
  if (rowClusters.length * columnClusters.length !== children.length) {
    return null;
  }

  const rowBands = rowClusters.map((cluster, index) => bandForCluster(cluster, 'y', index));
  const columnBands = columnClusters.map((cluster, index) => bandForCluster(cluster, 'x', index));
  const rowTracks = tracksForBands(rowBands);
  const columnTracks = tracksForBands(columnBands);
  if (!rowTracks || !columnTracks) {
    return null;
  }

  const occupied = new Set();
  const sortedRows = [...rowBands].sort((left, right) => left.start - right.start);
  const sortedColumns = [...columnBands].sort((left, right) => left.start - right.start);
  const rowBandByIndex = new Map(rowBands.map((band) => [band.index, band]));
  const columnBandByIndex = new Map(columnBands.map((band) => [band.index, band]));
  const visualRowForIndex = new Map(sortedRows.map((band, index) => [band.index, index]));
  const visualColumnForIndex = new Map(sortedColumns.map((band, index) => [band.index, index]));
  const items = [];

  for (const node of children) {
    const rowIndex = clusterIndexForNode(rowClusters, node);
    const columnIndex = clusterIndexForNode(columnClusters, node);
    const key = `${rowIndex}:${columnIndex}`;
    if (rowIndex < 0 || columnIndex < 0 || occupied.has(key)) {
      return null;
    }
    occupied.add(key);
    const rowBand = rowBandByIndex.get(rowIndex);
    const columnBand = columnBandByIndex.get(columnIndex);
    const box = bounds(node);
    items.push({
      nodeId: String(node.id ?? node.sourceId ?? 'unknown'),
      gridRow: visualRowForIndex.get(rowIndex) * 2 + 1,
      gridColumn: visualColumnForIndex.get(columnIndex) * 2 + 1,
      marginLeft: roundLayoutNumber(box.x - columnBand.start),
      marginTop: roundLayoutNumber(box.y - rowBand.start)
    });
  }

  return {
    rowCount: rowClusters.length,
    columnCount: columnClusters.length,
    rowTracks,
    columnTracks,
    items
  };
}

function stackHintResult(node, children) {
  const autoLayout = node.layoutHints?.autoLayout;
  if (autoLayout?.mode !== 'stack') {
    return null;
  }
  const axis = autoLayout.axis;
  if (axis !== 'horizontal' && axis !== 'vertical') {
    return null;
  }
  const strategy = axis === 'horizontal' ? 'flex-row' : 'flex-column';
  return {
    strategy,
    confidence: 0.92,
    gap: asNumber(autoLayout.spacing),
    padding: autoLayout.padding ?? { top: 0, right: 0, bottom: 0, left: 0 },
    alignItems: autoLayout.alignment,
    reasons: [`layoutHints.autoLayout.stack.${axis}`],
    diagnostics: [],
    children
  };
}

function constrainedResult(node, children) {
  const fixed = node.layoutHints?.constraints?.fixed;
  if (!fixed) {
    return null;
  }
  return {
    strategy: 'constrained-absolute',
    confidence: 0.68,
    constraints: { fixed },
    reasons: ['layoutHints.constraints.fixed'],
    diagnostics: [],
    children
  };
}

function geometryResult(node, sourceChildren, childResults) {
  const { layoutChildren, ignoredChildNodeIds, ignoredReasons } = layoutChildrenForGeometry(node, sourceChildren);
  const backgroundReasons = ignoredChildNodeIds.length > 0 ? ignoredReasons : [];
  const backgroundMetadata = ignoredChildNodeIds.length > 0 ? { ignoredChildNodeIds } : {};
  if (layoutChildren.length === 1 && backgroundReasons.includes('geometry.decorative-background')) {
    return {
      strategy: 'flex-column',
      confidence: 0.71,
      gap: 0,
      padding: geometryPadding(node, layoutChildren),
      reasons: [...backgroundReasons, 'geometry.single-content'],
      diagnostics: [],
      ...backgroundMetadata,
      children: childResults
    };
  }
  if (layoutChildren.length < 2) {
    return null;
  }
  const padding = geometryPadding(node, layoutChildren);
  if (hasOverlaps(layoutChildren)) {
    return {
      strategy: 'absolute',
      confidence: 0.35,
      reasons: [...backgroundReasons, 'geometry.overlap'],
      diagnostics: [{
        code: 'layout.responsive.overlap',
        severity: 'warning',
        message: `Overlapping children prevent safe responsive stack inference`,
        nodeId: node.id ?? null
      }],
      ...backgroundMetadata,
      children: childResults
    };
  }
  const grid = gridGeometry(layoutChildren);
  if (grid) {
    return {
      strategy: 'grid',
      confidence: 0.78,
      grid,
      padding,
      reasons: [...backgroundReasons, 'geometry.grid'],
      diagnostics: [],
      ...backgroundMetadata,
      children: childResults
    };
  }
  const gap = verticalStackGap(layoutChildren);
  if (gap !== null) {
    return {
      strategy: 'flex-column',
      confidence: 0.74,
      gap,
      padding,
      alignItems: crossAxisAlignment(layoutChildren, 'column'),
      reasons: [...backgroundReasons, 'geometry.vertical-stack'],
      diagnostics: [],
      ...backgroundMetadata,
      children: childResults
    };
  }
  const horizontalGap = horizontalStackGap(layoutChildren);
  if (horizontalGap !== null) {
    return {
      strategy: 'flex-row',
      confidence: 0.72,
      gap: horizontalGap,
      padding,
      alignItems: crossAxisAlignment(layoutChildren, 'row'),
      reasons: [...backgroundReasons, 'geometry.horizontal-stack'],
      diagnostics: [],
      ...backgroundMetadata,
      children: childResults
    };
  }
  return null;
}

function baseResult(node, partial) {
  return {
    schemaVersion: RESPONSIVE_LAYOUT_SCHEMA_VERSION,
    nodeId: String(node.id ?? node.sourceId ?? 'unknown'),
    sourceLayerIds: Array.isArray(node.sourceLayerIds) ? node.sourceLayerIds : [],
    ...partial
  };
}

export function inferResponsiveLayout(node = {}) {
  const sourceChildren = node.children ?? [];
  const childResults = sourceChildren.map(inferResponsiveLayout);
  if (childResults.length === 0) {
    return baseResult(node, {
      strategy: 'leaf',
      confidence: 1,
      reasons: ['layout.leaf'],
      diagnostics: [],
      children: []
    });
  }

  const candidates = [
    stackHintResult(node, childResults),
    geometryResult(node, sourceChildren, childResults),
    constrainedResult(node, childResults)
  ].filter(Boolean);

  if (candidates[0]) {
    return baseResult(node, candidates[0]);
  }

  return baseResult(node, {
    strategy: 'absolute',
    confidence: 0.4,
    reasons: ['layout.responsive.ambiguous'],
    diagnostics: [{
      code: 'layout.responsive.ambiguous',
      severity: 'warning',
      message: 'Responsive strategy is ambiguous; preserving absolute layout',
      nodeId: node.id ?? null
    }],
    children: childResults
  });
}

function countStrategies(node, counts = {
  flexRowCount: 0,
  flexColumnCount: 0,
  gridCount: 0,
  constrainedAbsoluteCount: 0,
  absoluteCount: 0,
  diagnosticCount: 0
}) {
  if (node.strategy === 'flex-row') counts.flexRowCount += 1;
  if (node.strategy === 'flex-column') counts.flexColumnCount += 1;
  if (node.strategy === 'grid') counts.gridCount += 1;
  if (node.strategy === 'constrained-absolute') counts.constrainedAbsoluteCount += 1;
  if (node.strategy === 'absolute') counts.absoluteCount += 1;
  counts.diagnosticCount += node.diagnostics?.length ?? 0;
  for (const child of node.children ?? []) {
    countStrategies(child, counts);
  }
  return counts;
}

export function inferPageResponsiveLayout(pageSpec = {}) {
  const root = inferResponsiveLayout(pageSpec.layoutTree ?? {});
  return {
    schemaVersion: RESPONSIVE_LAYOUT_SCHEMA_VERSION,
    root,
    summary: countStrategies(root)
  };
}
