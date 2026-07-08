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

function overlaps(left, right) {
  const a = bounds(left);
  const b = bounds(right);
  return a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y;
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
  if (sourceChildren.length < 2) {
    return null;
  }
  if (hasOverlaps(sourceChildren)) {
    return {
      strategy: 'absolute',
      confidence: 0.35,
      reasons: ['geometry.overlap'],
      diagnostics: [{
        code: 'layout.responsive.overlap',
        severity: 'warning',
        message: `Overlapping children prevent safe responsive stack inference`,
        nodeId: node.id ?? null
      }],
      children: childResults
    };
  }
  const gap = verticalStackGap(sourceChildren);
  if (gap !== null) {
    return {
      strategy: 'flex-column',
      confidence: 0.74,
      gap,
      reasons: ['geometry.vertical-stack'],
      diagnostics: [],
      children: childResults
    };
  }
  const horizontalGap = horizontalStackGap(sourceChildren);
  if (horizontalGap !== null) {
    return {
      strategy: 'flex-row',
      confidence: 0.72,
      gap: horizontalGap,
      reasons: ['geometry.horizontal-stack'],
      diagnostics: [],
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
  constrainedAbsoluteCount: 0,
  absoluteCount: 0,
  diagnosticCount: 0
}) {
  if (node.strategy === 'flex-row') counts.flexRowCount += 1;
  if (node.strategy === 'flex-column') counts.flexColumnCount += 1;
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
