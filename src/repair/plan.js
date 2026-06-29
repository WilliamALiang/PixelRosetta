import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// v3 EN: Repair plans are suggestions over Page Spec facts, not direct mutations.
// v3 中文：修复计划只基于 Page Spec 事实提出建议，不直接修改源设计或代码。
function flattenLayout(node) {
  return [node, ...(node.children ?? []).flatMap(flattenLayout)];
}

function rect(node) {
  const geometry = node.geometry ?? {};
  return {
    x: geometry.x ?? 0,
    y: geometry.y ?? 0,
    width: geometry.width ?? 0,
    height: geometry.height ?? 0
  };
}

function area(box) {
  return Math.max(0, box.width) * Math.max(0, box.height);
}

function intersectionArea(left, right) {
  const x1 = Math.max(left.x, right.x);
  const y1 = Math.max(left.y, right.y);
  const x2 = Math.min(left.x + left.width, right.x + right.width);
  const y2 = Math.min(left.y + left.height, right.y + right.height);
  return area({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 });
}

function findBestNode(nodes, bounds) {
  return nodes
    .map((node) => {
      const nodeRect = rect(node);
      const overlap = intersectionArea(nodeRect, bounds);
      return {
        node,
        overlap,
        score: overlap === 0 ? 0 : overlap / Math.max(1, Math.max(area(nodeRect), area(bounds)))
      };
    })
    .filter((candidate) => candidate.score > 0)
    .sort((left, right) => right.score - left.score || area(rect(left.node)) - area(rect(right.node)))[0];
}

function patchTypeForCluster(cluster) {
  if (cluster.bounds.width > 0 && cluster.bounds.height > 0) {
    return 'css-geometry';
  }
  return 'unsupported';
}

// v4 EN: Style repairs stay deterministic by reading explicit Page Spec facts only.
// v4 中文：v4 样式修复保持确定性，只读取 Page Spec 中明确给出的事实。
function styleSuggestionsForNode(node, cluster, index) {
  const sourceId = node.sourceLayerIds[0];
  const suggestions = [];
  const channels = cluster.channels ?? {};
  const base = {
    sourceLayerIds: node.sourceLayerIds,
    confidence: 0.68,
    cluster
  };

  if ((channels.color ?? 0) >= 0.5 && node.styles?.fills?.[0]) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-fill`,
      patchType: 'css-fill',
      reason: 'Color-dominant diff overlaps a filled Page Spec node.',
      patch: { background: node.styles.fills[0] }
    });
  }
  if (typeof node.opacity === 'number' && node.opacity !== 1) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-opacity`,
      patchType: 'css-opacity',
      reason: 'Node opacity is explicit in Page Spec.',
      patch: { opacity: node.opacity }
    });
  }
  if (typeof node.styles?.radius === 'number') {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-radius`,
      patchType: 'css-radius',
      reason: 'Node radius is explicit in Page Spec.',
      patch: { radius: node.styles.radius }
    });
  }
  const border = node.styles?.borders?.[0];
  if (border) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-border`,
      patchType: 'css-border',
      reason: 'Node border is explicit in Page Spec.',
      patch: { width: border.width, style: border.style ?? 'solid', color: border.color }
    });
  }
  const shadow = node.styles?.shadows?.[0];
  if (shadow) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-shadow`,
      patchType: 'css-shadow',
      reason: 'Node shadow is explicit in Page Spec.',
      patch: { value: `${shadow.x}px ${shadow.y}px ${shadow.blur}px ${shadow.spread}px ${shadow.color}` }
    });
  }
  if (typeof node.zIndex === 'number') {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-z-index`,
      patchType: 'css-z-index',
      reason: 'Node z-index is explicit in Page Spec.',
      patch: { zIndex: node.zIndex }
    });
  }
  if (node.text) {
    suggestions.push({
      ...base,
      id: `repair-${sourceId}-${index}-text`,
      patchType: 'css-text',
      reason: 'Node text metrics are explicit in Page Spec.',
      patch: {
        fontSize: node.text.fontSize,
        lineHeight: node.text.lineHeight,
        fontWeight: node.text.fontWeight
      }
    });
  }
  return suggestions;
}

export async function createRepairPlan({ pageSpec, diffReport, outDir }) {
  const nodes = flattenLayout(pageSpec.layoutTree).filter((node) => node.sourceLayerIds?.length > 0);
  const suggestions = [];
  const diagnostics = [];

  for (const [index, cluster] of (diffReport.analysis?.clusters ?? []).entries()) {
    const match = findBestNode(nodes, cluster.bounds);
    if (!match) {
      diagnostics.push({
        code: 'repair.noLayoutMatch',
        severity: 'warning',
        message: 'No Page Spec layout node overlaps this visual diff cluster.',
        cluster
      });
      continue;
    }

    const sourceId = match.node.sourceLayerIds[0];
    suggestions.push({
      id: `repair-${sourceId}-${index}`,
      sourceLayerIds: match.node.sourceLayerIds,
      patchType: patchTypeForCluster(cluster),
      confidence: Number(Math.max(0.51, Math.min(0.99, match.score)).toFixed(2)),
      reason: 'Diff cluster overlaps a Page Spec layout node.',
      cluster,
      patch: {
        left: cluster.bounds.x,
        top: cluster.bounds.y,
        width: cluster.bounds.width,
        height: cluster.bounds.height
      }
    });
    suggestions.push(...styleSuggestionsForNode(match.node, cluster, index));
  }

  const plan = {
    schemaVersion: 'pixelrosetta-repair-plan-1.0.0',
    suggestions,
    diagnostics
  };

  if (outDir) {
    await mkdir(outDir, { recursive: true });
    const planPath = join(outDir, 'repair-plan.json');
    await writeFile(planPath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
    return { ...plan, planPath };
  }

  return plan;
}
