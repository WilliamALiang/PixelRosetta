// v3 EN: Cluster changed pixels into actionable visual regions for repair planning.
// v3 中文：把变化像素聚类成可用于修复计划的视觉区域。
function changedIndex(x, y, width) {
  return y * width + x;
}

function boundsFor(points) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1
  };
}

function neighbors(point, width, height) {
  return [
    { x: point.x + 1, y: point.y },
    { x: point.x - 1, y: point.y },
    { x: point.x, y: point.y + 1 },
    { x: point.x, y: point.y - 1 }
  ].filter((next) => next.x >= 0 && next.y >= 0 && next.x < width && next.y < height);
}

function classify(changedRatio, clusters) {
  if (clusters.length === 0) {
    return 'none';
  }
  if (changedRatio >= 0.4 || clusters.length > 3) {
    return 'global';
  }
  return 'localized';
}

export function analyzeChangedPixels({ width, height, changedPixels }) {
  const changedSet = new Set(changedPixels.map((point) => changedIndex(point.x, point.y, width)));
  const visited = new Set();
  const clusters = [];

  for (const point of changedPixels) {
    const startIndex = changedIndex(point.x, point.y, width);
    if (visited.has(startIndex)) {
      continue;
    }

    const queue = [point];
    const points = [];
    visited.add(startIndex);

    while (queue.length > 0) {
      const current = queue.shift();
      points.push(current);

      for (const next of neighbors(current, width, height)) {
        const index = changedIndex(next.x, next.y, width);
        if (!changedSet.has(index) || visited.has(index)) {
          continue;
        }
        visited.add(index);
        queue.push(next);
      }
    }

    clusters.push({
      bounds: boundsFor(points),
      changedPixels: points.length,
      changedRatio: Number((points.length / (width * height)).toFixed(6))
    });
  }

  const changedRatio = Number((changedPixels.length / (width * height)).toFixed(6));
  return {
    classification: classify(changedRatio, clusters),
    clusters: clusters.sort((left, right) => right.changedPixels - left.changedPixels)
  };
}
