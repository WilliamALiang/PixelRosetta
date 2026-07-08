const RESVG_PACKAGE = '@resvg/resvg-js';

function hasResvgProvider(provider) {
  return provider?.available === true && provider.packageName === RESVG_PACKAGE;
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function number(value, fallback = 0) {
  return Number.isFinite(value) ? Number(Number(value).toFixed(4)) : fallback;
}

function hasFiniteGeometry(node = {}) {
  const geometry = node.geometry ?? {};
  return Number.isFinite(geometry.x) &&
    Number.isFinite(geometry.y) &&
    Number.isFinite(geometry.width) &&
    Number.isFinite(geometry.height) &&
    geometry.width > 0 &&
    geometry.height > 0;
}

function firstSvgColor(node, fallback = 'none') {
  const fill = node.styles?.fills?.[0];
  return typeof fill === 'string' && fill.startsWith('#') ? fill : fallback;
}

function strokeAttributes(node) {
  const border = node.styles?.borders?.[0];
  if (!border) {
    return '';
  }
  const attrs = [
    `stroke="${escapeXml(border.color ?? '#000000')}"`,
    `stroke-width="${number(border.width, 1)}"`
  ];
  if (border.lineCap) {
    attrs.push(`stroke-linecap="${escapeXml(border.lineCap)}"`);
  }
  if (border.lineJoin) {
    attrs.push(`stroke-linejoin="${escapeXml(border.lineJoin)}"`);
  }
  if (Array.isArray(border.dashPattern) && border.dashPattern.length > 0) {
    attrs.push(`stroke-dasharray="${escapeXml(border.dashPattern.join(' '))}"`);
  }
  return attrs.join(' ');
}

function geometryRelativeTo(node, root) {
  const geometry = node.geometry ?? {};
  const rootGeometry = root.geometry ?? {};
  return {
    x: number((geometry.x ?? 0) - (rootGeometry.x ?? 0)),
    y: number((geometry.y ?? 0) - (rootGeometry.y ?? 0)),
    width: number(geometry.width, 1),
    height: number(geometry.height, 1)
  };
}

function commandNumber(value) {
  return String(number(value));
}

function svgPathD(path) {
  return (path.commands ?? []).map((command) => {
    if (command.type === 'M' || command.type === 'L') {
      return `${command.type} ${commandNumber(command.x)} ${commandNumber(command.y)}`;
    }
    if (command.type === 'C') {
      return `C ${commandNumber(command.x1)} ${commandNumber(command.y1)} ${commandNumber(command.x2)} ${commandNumber(command.y2)} ${commandNumber(command.x)} ${commandNumber(command.y)}`;
    }
    return 'Z';
  }).join(' ');
}

function hasRenderableVectorNode(node = {}) {
  if (node.type === 'shape' || node.shape || node.path) {
    return true;
  }
  return (node.children ?? []).some((child) => hasRenderableVectorNode(child));
}

function hasTextNode(node = {}) {
  if (node.type === 'text' || node.text) {
    return true;
  }
  return (node.children ?? []).some((child) => hasTextNode(child));
}

function hasSymbolInstanceNode(node = {}) {
  if (node.sketchClass === 'symbolInstance') {
    return true;
  }
  return (node.children ?? []).some((child) => hasSymbolInstanceNode(child));
}

function normalizedName(value) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/[-_]/g, '');
}

function dimensionsClose(left = {}, right = {}) {
  const tolerance = 0.5;
  return Math.abs((left.width ?? 0) - (right.width ?? 0)) <= tolerance &&
    Math.abs((left.height ?? 0) - (right.height ?? 0)) <= tolerance;
}

function nodeGeometrySafeWithinRoot(node = {}, root = {}) {
  if (!hasFiniteGeometry(node)) {
    return false;
  }
  const rootGeometry = root.geometry ?? {};
  const geometry = node.geometry ?? {};
  const tolerance = Math.max(rootGeometry.width, rootGeometry.height, 1) * 2;
  const x = geometry.x - rootGeometry.x;
  const y = geometry.y - rootGeometry.y;
  return x >= -tolerance &&
    y >= -tolerance &&
    x + geometry.width <= rootGeometry.width + tolerance &&
    y + geometry.height <= rootGeometry.height + tolerance &&
    (node.children ?? []).every((child) => nodeGeometrySafeWithinRoot(child, root));
}

function sameSizeOffsetWrapperRoot(resourceLayer = {}) {
  const children = resourceLayer.children ?? [];
  if (children.length !== 1 || !hasFiniteGeometry(resourceLayer)) {
    return null;
  }
  const child = children[0];
  if (!hasFiniteGeometry(child) || !dimensionsClose(resourceLayer.geometry, child.geometry)) {
    return null;
  }
  const rootName = normalizedName(resourceLayer.name);
  const childName = normalizedName(child.name);
  if (rootName && childName && rootName !== childName) {
    return null;
  }
  return child;
}

function vectorRasterRoot(resourceLayer = {}) {
  if (nodeGeometrySafeWithinRoot(resourceLayer, resourceLayer)) {
    return resourceLayer;
  }
  const offsetRoot = sameSizeOffsetWrapperRoot(resourceLayer);
  if (offsetRoot && nodeGeometrySafeWithinRoot(offsetRoot, offsetRoot)) {
    return offsetRoot;
  }
  return null;
}

export function isSafeVectorResourceForRasterization(resourceLayer = {}) {
  const rasterRoot = vectorRasterRoot(resourceLayer);
  return hasFiniteGeometry(resourceLayer) &&
    Boolean(rasterRoot) &&
    hasRenderableVectorNode(rasterRoot) &&
    !hasTextNode(resourceLayer) &&
    !hasSymbolInstanceNode(rasterRoot);
}

function renderPathNode(node, root) {
  const { x, y, width, height } = geometryRelativeTo(node, root);
  const fill = node.path?.closed === false ? 'none' : firstSvgColor(node, 'transparent');
  const stroke = strokeAttributes(node);
  const opacity = node.opacity !== undefined ? ` opacity="${number(node.opacity, 1)}"` : '';
  const transform = `translate(${x} ${y}) scale(${width} ${height})`;
  return `<path d="${escapeXml(svgPathD(node.path))}" fill="${escapeXml(fill)}" ${stroke} transform="${transform}"${opacity}/>`;
}

function renderPolygonNode(node, root) {
  const { x, y, width, height } = geometryRelativeTo(node, root);
  const points = (node.path?.points ?? [])
    .map((point) => `${number(x + (point.x * width))},${number(y + (point.y * height))}`)
    .join(' ');
  const fill = firstSvgColor(node, 'transparent');
  const stroke = strokeAttributes(node);
  const opacity = node.opacity !== undefined ? ` opacity="${number(node.opacity, 1)}"` : '';
  return `<polygon points="${escapeXml(points)}" fill="${escapeXml(fill)}" ${stroke}${opacity}/>`;
}

function renderShapeNode(node, root) {
  if (node.path?.type === 'path') {
    return renderPathNode(node, root);
  }
  if (node.path?.type === 'polygon') {
    return renderPolygonNode(node, root);
  }

  const { x, y, width, height } = geometryRelativeTo(node, root);
  const fill = firstSvgColor(node, 'transparent');
  const stroke = strokeAttributes(node);
  const opacity = node.opacity !== undefined ? ` opacity="${number(node.opacity, 1)}"` : '';
  if (node.shape === 'ellipse') {
    return `<ellipse cx="${number(x + width / 2)}" cy="${number(y + height / 2)}" rx="${number(width / 2)}" ry="${number(height / 2)}" fill="${escapeXml(fill)}" ${stroke}${opacity}/>`;
  }
  const radius = number(node.styles?.radius, 0);
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="${escapeXml(fill)}" ${stroke}${opacity}/>`;
}

function renderTextNode(node, root) {
  const { x, y } = geometryRelativeTo(node, root);
  const text = node.text ?? {};
  const fill = firstSvgColor(node, '#000000');
  const fontSize = number(text.fontSize, 12);
  const fontFamily = escapeXml(text.fontFamily ?? 'sans-serif');
  const opacity = node.opacity !== undefined ? ` opacity="${number(node.opacity, 1)}"` : '';
  return `<text x="${x}" y="${number(y + fontSize)}" fill="${escapeXml(fill)}" font-family="${fontFamily}" font-size="${fontSize}"${opacity}>${escapeXml(text.content ?? node.name)}</text>`;
}

function renderSvgNode(node, root) {
  if (node.visible === false || node.type === 'slice') {
    return '';
  }
  const children = (node.children ?? []).map((child) => renderSvgNode(child, root)).join('');
  if (node.type === 'shape') {
    return `${renderShapeNode(node, root)}${children}`;
  }
  if (node.type === 'text') {
    return `${renderTextNode(node, root)}${children}`;
  }
  return children;
}

export function renderVectorResourceSvg(resourceLayer = {}) {
  const rasterRoot = vectorRasterRoot(resourceLayer) ?? resourceLayer;
  const width = Math.max(1, number(rasterRoot.geometry?.width, 1));
  const height = Math.max(1, number(rasterRoot.geometry?.height, 1));
  const content = renderSvgNode(rasterRoot, rasterRoot);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
}

export function createResvgVectorRasterizer(Resvg) {
  return {
    available: typeof Resvg === 'function',
    packageName: RESVG_PACKAGE,
    async rasterize({ resourceLayer } = {}) {
      if (typeof Resvg !== 'function' || !resourceLayer || !isSafeVectorResourceForRasterization(resourceLayer)) {
        return null;
      }
      const svg = renderVectorResourceSvg(resourceLayer);
      const rendered = new Resvg(svg).render();
      return {
        bytes: Buffer.from(rendered.asPng()),
        contentType: 'image/png'
      };
    }
  };
}

export async function loadDefaultVectorRasterizer() {
  try {
    const { Resvg } = await import(RESVG_PACKAGE);
    return createResvgVectorRasterizer(Resvg);
  } catch {
    return {
      available: false,
      packageName: RESVG_PACKAGE
    };
  }
}

export function planVectorRasterization({ resourceLayerId, provider = {} } = {}) {
  if (!hasResvgProvider(provider)) {
    return {
      resourceLayerId,
      decision: 'unavailable',
      provider: 'none',
      reason: 'resvg-unavailable-vector-only-slice'
    };
  }

  return {
    resourceLayerId,
    decision: 'generate-raster-fallback',
    provider: RESVG_PACKAGE,
    reason: 'resvg-available-vector-only-slice',
    generated: true
  };
}
