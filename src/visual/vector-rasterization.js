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

function splitCssList(value) {
  const parts = [];
  let current = '';
  let depth = 0;
  for (const char of String(value ?? '')) {
    if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth = Math.max(0, depth - 1);
    }
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) {
    parts.push(current.trim());
  }
  return parts;
}

function gradientVector(angle) {
  const normalized = ((Number(angle) % 360) + 360) % 360;
  if (normalized === 0) {
    return { x1: '0%', y1: '100%', x2: '0%', y2: '0%' };
  }
  if (normalized === 90) {
    return { x1: '0%', y1: '0%', x2: '100%', y2: '0%' };
  }
  if (normalized === 180) {
    return { x1: '0%', y1: '0%', x2: '0%', y2: '100%' };
  }
  if (normalized === 270) {
    return { x1: '100%', y1: '0%', x2: '0%', y2: '0%' };
  }
  const radians = (normalized - 90) * (Math.PI / 180);
  const x = Math.cos(radians);
  const y = Math.sin(radians);
  return {
    x1: `${number(50 - x * 50)}%`,
    y1: `${number(50 - y * 50)}%`,
    x2: `${number(50 + x * 50)}%`,
    y2: `${number(50 + y * 50)}%`
  };
}

function parseGradientStop(stop) {
  const [color, offset = '0%'] = String(stop).trim().split(/\s+/);
  if (!color?.startsWith('#')) {
    return null;
  }
  return { color, offset };
}

function parseGradientStops(value) {
  return splitCssList(value).map(parseGradientStop).filter(Boolean);
}

function normalizeStopColor(color) {
  const match = String(color ?? '').match(/^(#[\da-fA-F]{6})([\da-fA-F]{2})$/);
  if (!match) {
    return { color };
  }
  return {
    color: match[1],
    opacity: number(parseInt(match[2], 16) / 255, 1)
  };
}

function renderGradientStop(stop) {
  const paint = normalizeStopColor(stop.color);
  const opacity = paint.opacity === undefined ? '' : ` stop-opacity="${escapeXml(paint.opacity)}"`;
  return `<stop offset="${escapeXml(stop.offset)}" stop-color="${escapeXml(paint.color)}"${opacity}/>`;
}

function registerLinearGradient(fill, context) {
  const match = String(fill ?? '').match(/^linear-gradient\(([-\d.]+)deg,(.*)\)$/);
  if (!match || !context) {
    return null;
  }
  const stops = parseGradientStops(match[2]);
  if (stops.length < 2) {
    return null;
  }
  const id = `pr-gradient-${context.gradientCount += 1}`;
  const vector = gradientVector(match[1]);
  const stopNodes = stops
    .map(renderGradientStop)
    .join('');
  context.defs.push(`<linearGradient id="${id}" x1="${vector.x1}" y1="${vector.y1}" x2="${vector.x2}" y2="${vector.y2}">${stopNodes}</linearGradient>`);
  return `url(#${id})`;
}

function registerRadialGradient(fill, context) {
  const match = String(fill ?? '').match(/^radial-gradient\(circle at ([\d.]+%) ([\d.]+%),(.*)\)$/);
  if (!match || !context) {
    return null;
  }
  const stops = parseGradientStops(match[3]);
  if (stops.length < 2) {
    return null;
  }
  const id = `pr-gradient-${context.gradientCount += 1}`;
  const stopNodes = stops
    .map(renderGradientStop)
    .join('');
  context.defs.push(`<radialGradient id="${id}" cx="${escapeXml(match[1])}" cy="${escapeXml(match[2])}" r="50%">${stopNodes}</radialGradient>`);
  return `url(#${id})`;
}

function svgPaintForFill(fill, context, fallback = 'transparent') {
  if (typeof fill !== 'string') {
    return fallback;
  }
  if (fill.startsWith('#')) {
    return fill;
  }
  if (fill.startsWith('linear-gradient(')) {
    return registerLinearGradient(fill, context) ?? fallback;
  }
  if (fill.startsWith('radial-gradient(')) {
    return registerRadialGradient(fill, context) ?? fallback;
  }
  return fallback;
}

function svgFillPaints(node, context, fallback = 'transparent') {
  const fills = node.styles?.fills;
  if (!Array.isArray(fills) || fills.length === 0) {
    return [fallback];
  }
  return fills
    .slice()
    .reverse()
    .map((fill) => svgPaintForFill(fill, context, fallback));
}

function svgDropShadowEffect(shadow = {}) {
  if (!shadow.color) {
    return null;
  }
  const paint = normalizeStopColor(shadow.color);
  const opacity = paint.opacity === undefined ? '' : ` flood-opacity="${escapeXml(paint.opacity)}"`;
  return `<feDropShadow dx="${number(shadow.x, 0)}" dy="${number(shadow.y, 0)}" stdDeviation="${number(shadow.blur, 0)}" flood-color="${escapeXml(paint.color)}"${opacity}/>`;
}

function svgInnerShadowEffect(shadow = {}, index = 0) {
  if (!shadow.color) {
    return null;
  }
  const suffix = index + 1;
  const paint = normalizeStopColor(shadow.color);
  const opacity = paint.opacity === undefined ? '' : ` flood-opacity="${escapeXml(paint.opacity)}"`;
  return [
    `<feOffset dx="${number(shadow.x, 0)}" dy="${number(shadow.y, 0)}" result="pr-inner-shadow-offset-${suffix}"/>`,
    `<feGaussianBlur in="pr-inner-shadow-offset-${suffix}" stdDeviation="${number(shadow.blur, 0)}" result="pr-inner-shadow-blur-${suffix}"/>`,
    `<feComposite in="SourceGraphic" in2="pr-inner-shadow-blur-${suffix}" operator="out" result="pr-inner-shadow-cutout-${suffix}"/>`,
    `<feFlood flood-color="${escapeXml(paint.color)}"${opacity} result="pr-inner-shadow-color-${suffix}"/>`,
    `<feComposite in="pr-inner-shadow-color-${suffix}" in2="pr-inner-shadow-cutout-${suffix}" operator="in" result="pr-inner-shadow-mask-${suffix}"/>`,
    `<feComposite in="pr-inner-shadow-mask-${suffix}" in2="SourceGraphic" operator="over"/>`
  ].join('');
}

function svgBlurEffect(blur = {}) {
  const blurType = String(blur.type ?? 'gaussian').toLowerCase();
  if (blurType === 'background' || blurType === 'none') {
    return null;
  }
  const radius = Number(blur.radius ?? blur.value ?? blur.amount);
  if (!Number.isFinite(radius) || radius <= 0) {
    return null;
  }
  return `<feGaussianBlur stdDeviation="${number(radius)}"/>`;
}

function svgFilterAttribute(node, context) {
  if (!context) {
    return '';
  }
  const effects = [
    ...(node.styles?.shadows ?? []).map(svgDropShadowEffect),
    ...(node.styles?.innerShadows ?? []).map(svgInnerShadowEffect),
    svgBlurEffect(node.styles?.blur)
  ].filter(Boolean);
  if (effects.length === 0) {
    return '';
  }
  const id = `pr-filter-${context.filterCount += 1}`;
  context.defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%">${effects.join('')}</filter>`);
  return ` filter="url(#${id})"`;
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

function svgPathD(path, frame = null) {
  const x = (value) => commandNumber(frame ? frame.x + (value * frame.width) : value);
  const y = (value) => commandNumber(frame ? frame.y + (value * frame.height) : value);
  return (path.commands ?? []).map((command) => {
    if (command.type === 'M' || command.type === 'L') {
      return `${command.type} ${x(command.x)} ${y(command.y)}`;
    }
    if (command.type === 'C') {
      return `C ${x(command.x1)} ${y(command.y1)} ${x(command.x2)} ${y(command.y2)} ${x(command.x)} ${y(command.y)}`;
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

function hasRasterDependentNode(node = {}) {
  if (
    node.asset ||
    node.type === 'image' ||
    node.type === 'bitmap'
  ) {
    return true;
  }
  const fills = node.styles?.fills ?? [];
  if (fills.some((fill) => String(fill).trim().startsWith('url('))) {
    return true;
  }
  return (node.children ?? []).some((child) => hasRasterDependentNode(child));
}

function hasRenderableClipMaskNode(node = {}) {
  if (node.visible === false) {
    return false;
  }
  if (node.type === 'shape' || node.shape || node.path) {
    return true;
  }
  return (node.children ?? []).some((child) => hasRenderableClipMaskNode(child));
}

function hasUnsupportedMaskNode(node = {}) {
  if (node.mask === true) {
    return !hasRenderableClipMaskNode(node);
  }
  return (node.children ?? []).some((child) => hasUnsupportedMaskNode(child));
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
    !hasRasterDependentNode(resourceLayer) &&
    !hasUnsupportedMaskNode(rasterRoot) &&
    !hasSymbolInstanceNode(rasterRoot);
}

function renderPathNode(node, root, context) {
  const frame = geometryRelativeTo(node, root);
  const stroke = strokeAttributes(node);
  const opacity = node.opacity !== undefined ? ` opacity="${number(node.opacity, 1)}"` : '';
  const filter = svgFilterAttribute(node, context);
  const pathData = svgPathD(node.path, frame);
  if (node.path?.closed === false) {
    return `<path d="${escapeXml(pathData)}" fill="none" ${stroke}${opacity}${filter}/>`;
  }
  const paints = svgFillPaints(node, context, 'none');
  return paints
    .map((fill, index) => {
      const pathStroke = index === paints.length - 1 ? stroke : '';
      return `<path d="${escapeXml(pathData)}" fill="${escapeXml(fill)}" ${pathStroke}${opacity}${filter}/>`;
    })
    .join('');
}

function renderPolygonNode(node, root, context) {
  const { x, y, width, height } = geometryRelativeTo(node, root);
  const points = (node.path?.points ?? [])
    .map((point) => `${number(x + (point.x * width))},${number(y + (point.y * height))}`)
    .join(' ');
  const stroke = strokeAttributes(node);
  const opacity = node.opacity !== undefined ? ` opacity="${number(node.opacity, 1)}"` : '';
  const filter = svgFilterAttribute(node, context);
  const paints = svgFillPaints(node, context);
  return paints
    .map((fill, index) => {
      const polygonStroke = index === paints.length - 1 ? stroke : '';
      return `<polygon points="${escapeXml(points)}" fill="${escapeXml(fill)}" ${polygonStroke}${opacity}${filter}/>`;
    })
    .join('');
}

function renderShapeNode(node, root, context) {
  if (node.path?.type === 'path') {
    return renderPathNode(node, root, context);
  }
  if (node.path?.type === 'polygon') {
    return renderPolygonNode(node, root, context);
  }

  const { x, y, width, height } = geometryRelativeTo(node, root);
  const stroke = strokeAttributes(node);
  const opacity = node.opacity !== undefined ? ` opacity="${number(node.opacity, 1)}"` : '';
  const filter = svgFilterAttribute(node, context);
  const paints = svgFillPaints(node, context);
  if (node.shape === 'ellipse') {
    return paints
      .map((fill, index) => {
        const ellipseStroke = index === paints.length - 1 ? stroke : '';
        return `<ellipse cx="${number(x + width / 2)}" cy="${number(y + height / 2)}" rx="${number(width / 2)}" ry="${number(height / 2)}" fill="${escapeXml(fill)}" ${ellipseStroke}${opacity}${filter}/>`;
      })
      .join('');
  }
  const radius = number(node.styles?.radius, 0);
  return paints
    .map((fill, index) => {
      const rectStroke = index === paints.length - 1 ? stroke : '';
      return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="${escapeXml(fill)}" ${rectStroke}${opacity}${filter}/>`;
    })
    .join('');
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

function renderClipPathShapeNode(node, root) {
  if (node.path?.type === 'path') {
    return `<path d="${escapeXml(svgPathD(node.path, geometryRelativeTo(node, root)))}"/>`;
  }
  if (node.path?.type === 'polygon') {
    const { x, y, width, height } = geometryRelativeTo(node, root);
    const points = (node.path?.points ?? [])
      .map((point) => `${number(x + (point.x * width))},${number(y + (point.y * height))}`)
      .join(' ');
    return `<polygon points="${escapeXml(points)}"/>`;
  }

  const { x, y, width, height } = geometryRelativeTo(node, root);
  if (node.shape === 'ellipse') {
    return `<ellipse cx="${number(x + width / 2)}" cy="${number(y + height / 2)}" rx="${number(width / 2)}" ry="${number(height / 2)}"/>`;
  }
  const radius = number(node.styles?.radius, 0);
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" ry="${radius}"/>`;
}

function renderClipPathNode(node, root) {
  if (node.visible === false) {
    return '';
  }
  if (node.type === 'shape' || node.shape || node.path) {
    return renderClipPathShapeNode(node, root);
  }
  return (node.children ?? [])
    .map((child) => renderClipPathNode(child, root))
    .join('');
}

function maskChild(node = {}) {
  return (node.children ?? []).find((child) => child.mask === true && child.visible !== false);
}

function renderMaskedSvgNode(node, root, context) {
  const mask = maskChild(node);
  const clipContent = renderClipPathNode(mask, root);
  const content = (node.children ?? [])
    .filter((child) => child.visible !== false && child.mask !== true)
    .map((child) => renderSvgNode(child, root, context))
    .join('');
  if (!clipContent || !content) {
    return content;
  }
  const clipId = `pr-clip-${context.clipPathCount += 1}`;
  context.defs.push(`<clipPath id="${clipId}">${clipContent}</clipPath>`);
  const clipped = `<g clip-path="url(#${clipId})">${content}</g>`;
  if (node.opacity !== undefined) {
    return `<g opacity="${number(node.opacity, 1)}">${clipped}</g>`;
  }
  return clipped;
}

function renderSvgNode(node, root, context) {
  if (node.visible === false || node.type === 'slice' || node.mask === true) {
    return '';
  }
  if (maskChild(node)) {
    return renderMaskedSvgNode(node, root, context);
  }
  const children = (node.children ?? []).map((child) => renderSvgNode(child, root, context)).join('');
  if (node.type === 'shape') {
    return `${renderShapeNode(node, root, context)}${children}`;
  }
  if (node.type === 'text') {
    return `${renderTextNode(node, root)}${children}`;
  }
  if (children && node.opacity !== undefined) {
    return `<g opacity="${number(node.opacity, 1)}">${children}</g>`;
  }
  return children;
}

export function renderVectorResourceSvg(resourceLayer = {}) {
  const rasterRoot = vectorRasterRoot(resourceLayer) ?? resourceLayer;
  const width = Math.max(1, number(rasterRoot.geometry?.width, 1));
  const height = Math.max(1, number(rasterRoot.geometry?.height, 1));
  const context = { defs: [], filterCount: 0, gradientCount: 0, clipPathCount: 0 };
  const content = renderSvgNode(rasterRoot, rasterRoot, context);
  const defs = context.defs.length > 0 ? `<defs>${context.defs.join('')}</defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs}${content}</svg>`;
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
