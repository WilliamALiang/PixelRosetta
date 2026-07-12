import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { optionalFidelityCapabilities } from '../visual/fidelity-providers.js';
import { resolveTextMetrics } from '../visual/font-metrics.js';
import { createPreviewLayoutMap } from './preview-layout-report.js';

export { createDomFidelityReport } from './dom-fidelity.js';

// Static preview renders Page Spec layout facts into inspectable HTML evidence.
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function px(value) {
  return `${value}px`;
}

function firstFill(node) {
  return node.styles?.fills?.[0];
}

function hasContainerPaintEvidence(node) {
  const styles = node.styles ?? {};
  return typeof styles.radius === 'number' ||
    (styles.borders ?? []).length > 0 ||
    (styles.shadows ?? []).length > 0 ||
    (styles.innerShadows ?? []).length > 0 ||
    Number(styles.blur?.radius ?? 0) > 0 ||
    (styles.fills ?? []).some((fill) => String(fill).trim().startsWith('url('));
}

function shouldPaintBackground(node) {
  if (node.type !== 'group') {
    return true;
  }
  if ((node.children ?? []).length === 0) {
    return true;
  }
  return hasContainerPaintEvidence(node);
}

function backgroundStyle(node) {
  const fills = node.styles?.fills ?? [];
  if (fills.length === 0 || !shouldPaintBackground(node)) {
    return '';
  }
  const styles = [`background:${fills.join(',')};`];
  if (fills.some((fill) => String(fill).trim().startsWith('url('))) {
    styles.push('background-size:cover;', 'background-position:center;', 'background-repeat:no-repeat;');
  }
  return styles.join('');
}

function borderStyle(node) {
  const border = node.styles?.borders?.[0];
  if (!border) {
    return '';
  }
  const style = border.style ?? 'solid';
  return `border:${border.width}px ${style} ${border.color};`;
}

function borderShadowStyles(node) {
  return (node.styles?.borders ?? [])
    .slice(1)
    .map((border) => `inset 0px 0px 0px ${px(border.width)} ${border.color}`);
}

function shadowStyle(node) {
  const borderShadows = borderShadowStyles(node);
  const shadows = (node.styles?.shadows ?? []).map(
    (shadow) => `${px(shadow.x)} ${px(shadow.y)} ${px(shadow.blur)} ${px(shadow.spread)} ${shadow.color}`
  );
  const innerShadows = (node.styles?.innerShadows ?? []).map(
    (shadow) => `inset ${px(shadow.x)} ${px(shadow.y)} ${px(shadow.blur)} ${px(shadow.spread)} ${shadow.color}`
  );
  const values = [...borderShadows, ...shadows, ...innerShadows];
  return values.length > 0 ? `box-shadow:${values.join(',')};` : '';
}

function blurStyle(node) {
  const blur = node.styles?.blur;
  if (!blur || typeof blur.radius !== 'number' || blur.radius <= 0) {
    return '';
  }
  if (blur.type === 'background') {
    return `backdrop-filter:blur(${px(blur.radius)});-webkit-backdrop-filter:blur(${px(blur.radius)});`;
  }
  return `filter:blur(${px(blur.radius)});`;
}

function blendModeStyle(node) {
  return node.styles?.blendMode ? `mix-blend-mode:${node.styles.blendMode};` : '';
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

function percent(value) {
  return `${Number((value * 100).toFixed(4))}%`;
}

function clipPathStyle(node) {
  const path = node.path;
  if (path?.type !== 'polygon' || !Array.isArray(path.points) || path.points.length < 3) {
    return '';
  }

  const points = path.points.map((point) => `${percent(point.x)} ${percent(point.y)}`);
  return `clip-path:polygon(${points.join(',')});`;
}

function transformStyles(node) {
  return typeof node.rotation === 'number' && node.rotation !== 0
    ? [`transform:rotate(${node.rotation}deg);`, 'transform-origin:center center;']
    : [];
}

function paddingStyle(padding) {
  if (!padding) {
    return '';
  }
  const top = Number(padding.top ?? 0);
  const right = Number(padding.right ?? 0);
  const bottom = Number(padding.bottom ?? 0);
  const left = Number(padding.left ?? 0);
  return `padding:${px(top)} ${px(right)} ${px(bottom)} ${px(left)};`;
}

function alignItemsStyle(value) {
  if (value === 'center') {
    return 'align-items:center;';
  }
  if (value === 'end') {
    return 'align-items:flex-end;';
  }
  if (value === 'start') {
    return 'align-items:flex-start;';
  }
  return '';
}

function stackLayoutStyle(layout) {
  if (!layout) {
    return '';
  }
  if (layout.strategy === 'grid') {
    return [
      'display:grid;',
      `grid-template-columns:${layout.grid.columnTracks.map(px).join(' ')};`,
      `grid-template-rows:${layout.grid.rowTracks.map(px).join(' ')};`,
      paddingStyle(layout.padding)
    ].filter(Boolean).join('');
  }
  return [
    'display:flex;',
    `flex-direction:${layout.direction};`,
    layout.gap !== null ? `gap:${px(layout.gap)};` : '',
    paddingStyle(layout.padding),
    alignItemsStyle(layout.alignItems)
  ].filter(Boolean).join('');
}

function layoutAttributes(layout) {
  if (!layout) {
    return '';
  }
  return ` data-layout-strategy="${escapeHtml(layout.strategy)}" data-layout-source="${escapeHtml(layout.source)}"`;
}

function previewLayout(node, layoutMap) {
  return layoutMap?.get(node.id) ?? null;
}

function textJustifyContentStyle(value) {
  if (value === 'center') {
    return 'justify-content:center;';
  }
  if (value === 'right' || value === 'end') {
    return 'justify-content:flex-end;';
  }
  return '';
}

function textVerticalAlignmentStyle(value, textAlign) {
  if (value === 'middle') {
    return ['display:flex;', 'align-items:center;', textJustifyContentStyle(textAlign)].filter(Boolean).join('');
  }
  if (value === 'bottom') {
    return ['display:flex;', 'align-items:flex-end;', textJustifyContentStyle(textAlign)].filter(Boolean).join('');
  }
  if (value === 'top') {
    return ['display:flex;', 'align-items:flex-start;', textJustifyContentStyle(textAlign)].filter(Boolean).join('');
  }
  return '';
}

function inferredSingleLineTextAlignmentStyle(node, metrics) {
  const text = node.text ?? {};
  if (text.verticalAlign) {
    return '';
  }
  const content = String(text.content ?? node.name ?? '');
  if (content.includes('\n')) {
    return '';
  }
  const height = Number(node.geometry?.height ?? 0);
  const lineHeight = Number(metrics.lineHeight ?? text.fontSize ?? 0);
  if (!height || !lineHeight || height - lineHeight < 2) {
    return '';
  }
  return ['display:flex;', 'align-items:center;', textJustifyContentStyle(text.textAlign)].filter(Boolean).join('');
}

function localGeometry(node, parent) {
  if (!parent) {
    return node.geometry;
  }
  return {
    x: node.geometry.x - parent.geometry.x,
    y: node.geometry.y - parent.geometry.y,
    width: node.geometry.width,
    height: node.geometry.height
  };
}

function gridItemStyle(item) {
  if (!item) {
    return '';
  }
  return [
    `grid-column:${item.gridColumn};`,
    `grid-row:${item.gridRow};`,
    item.marginLeft ? `margin-left:${px(item.marginLeft)};` : '',
    item.marginTop ? `margin-top:${px(item.marginTop)};` : '',
    'justify-self:start;',
    'align-self:start;'
  ].filter(Boolean).join('');
}

function geometryStyle(node, parent = null, options = {}) {
  const { x, y, width, height } = localGeometry(node, parent);
  if (options.positioning === 'grid-item') {
    return `position:relative;left:auto;top:auto;width:${px(width)};height:${px(height)};${gridItemStyle(options.gridItem)}`;
  }
  if (options.positioning === 'flex-item') {
    return `position:relative;left:auto;top:auto;width:${px(width)};height:${px(height)};flex:0 0 auto;`;
  }
  return `position:absolute;left:${px(x)};top:${px(y)};width:${px(width)};height:${px(height)};`;
}

function visualStyle(node, parent = null, options = {}) {
  const styles = [geometryStyle(node, parent, options), `opacity:${node.opacity ?? 1};`];
  styles.push(backgroundStyle(node));
  if (node.shape === 'ellipse') {
    styles.push('border-radius:50%;');
  } else if (typeof node.styles?.radius === 'number') {
    styles.push(`border-radius:${px(node.styles.radius)};`);
  }
  styles.push(borderStyle(node), shadowStyle(node), blurStyle(node), blendModeStyle(node));
  styles.push(clipPathStyle(node));
  styles.push(stackLayoutStyle(options.layout));
  styles.push(...transformStyles(node));
  return styles.filter(Boolean).join('');
}

function replacementImageStyle(node, parent = null, options = {}) {
  const styles = [geometryStyle(node, parent, options), `opacity:${node.opacity ?? 1};`];
  if (node.asset?.nativeExport !== true) {
    styles.push(...transformStyles(node));
  }
  return styles.filter(Boolean).join('');
}

function svgShapeStyle(node, parent = null, options = {}) {
  return [
    geometryStyle(node, parent, options),
    `opacity:${node.opacity ?? 1};`,
    blurStyle(node),
    blendModeStyle(node),
    ...transformStyles(node)
  ].filter(Boolean).join('');
}

function textStyle(node, parent = null, options = {}) {
  const text = node.text ?? {};
  const metrics = resolveTextMetrics({
    text,
    provider: optionalFidelityCapabilities().fontMetrics
  });
  const styles = [visualStyle(node, parent, options)];
  if (metrics.fontFamily) {
    styles.push(`font-family:${metrics.fontFamily};`);
  }
  if (metrics.fontSize) {
    styles.push(`font-size:${px(metrics.fontSize)};`);
  }
  if (text.fontWeight) {
    styles.push(`font-weight:${text.fontWeight};`);
  }
  if (text.fontStyle) {
    styles.push(`font-style:${text.fontStyle};`);
  }
  if (metrics.lineHeight) {
    styles.push(`line-height:${px(metrics.lineHeight)};`);
  }
  if (text.textAlign) {
    styles.push(`text-align:${text.textAlign};`);
  }
  if (text.verticalAlign) {
    styles.push(textVerticalAlignmentStyle(text.verticalAlign, text.textAlign));
  } else {
    styles.push(inferredSingleLineTextAlignmentStyle(node, metrics));
  }
  if (typeof text.letterSpacing === 'number') {
    styles.push(`letter-spacing:${px(text.letterSpacing)};`);
  }
  if (Array.isArray(text.textDecorations) && text.textDecorations.length > 0) {
    styles.push(`text-decoration-line:${text.textDecorations.join(' ')};`);
  }
  const color = firstFill(node);
  if (color) {
    styles.push(`color:${color};background:transparent;`);
  }
  return styles.join('');
}

function textMetricsAttributes(node) {
  const metrics = resolveTextMetrics({
    text: node.text ?? {},
    provider: optionalFidelityCapabilities().fontMetrics
  });
  return `data-text-metrics-provider="${escapeHtml(metrics.provider)}" data-text-metrics-reason="${escapeHtml(metrics.reason)}"`;
}

function textRunStyle(run) {
  const styles = [];
  if (run.fontFamily) {
    styles.push(`font-family:${run.fontFamily};`);
  }
  if (run.fontSize) {
    styles.push(`font-size:${px(run.fontSize)};`);
  }
  if (run.fontWeight) {
    styles.push(`font-weight:${run.fontWeight};`);
  }
  if (run.fontStyle) {
    styles.push(`font-style:${run.fontStyle};`);
  }
  if (run.lineHeight) {
    styles.push(`line-height:${px(run.lineHeight)};`);
  }
  if (typeof run.letterSpacing === 'number') {
    styles.push(`letter-spacing:${px(run.letterSpacing)};`);
  }
  if (Array.isArray(run.textDecorations) && run.textDecorations.length > 0) {
    styles.push(`text-decoration-line:${run.textDecorations.join(' ')};`);
  }
  if (run.color) {
    styles.push(`color:${run.color};`);
  }
  return styles.join('');
}

function renderTextContent(node) {
  const runs = node.text?.runs;
  if (!Array.isArray(runs) || runs.length === 0) {
    return escapeHtml(node.text?.content ?? node.name);
  }
  return runs.map((run) => {
    const style = textRunStyle(run);
    const styleAttr = style ? ` style="${escapeHtml(style)}"` : '';
    return `<span${styleAttr}>${escapeHtml(run.content)}</span>`;
  }).join('');
}

function commandNumber(value) {
  return String(Number(Number(value).toFixed(4)));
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

function svgPathFill(node) {
  const fill = firstFill(node);
  return fill?.startsWith('#') ? fill : 'none';
}

function svgPathStroke(node) {
  return node.styles?.borders?.[0];
}

function svgPathAttributes(node) {
  const stroke = svgPathStroke(node);
  const fill = node.path?.closed === false ? 'none' : svgPathFill(node);
  const attributes = [`fill="${escapeHtml(fill)}"`];
  if (stroke) {
    attributes.push(`stroke="${escapeHtml(stroke.color)}"`);
    attributes.push(`stroke-width="${escapeHtml(stroke.width)}"`);
    attributes.push('vector-effect="non-scaling-stroke"');
    if (stroke.lineCap) {
      attributes.push(`stroke-linecap="${escapeHtml(stroke.lineCap)}"`);
    }
    if (stroke.lineJoin) {
      attributes.push(`stroke-linejoin="${escapeHtml(stroke.lineJoin)}"`);
    }
    if (Array.isArray(stroke.dashPattern) && stroke.dashPattern.length > 0) {
      attributes.push(`stroke-dasharray="${escapeHtml(stroke.dashPattern.join(' '))}"`);
    }
  }
  return attributes.join(' ');
}

function isReplacementAssetNode(node) {
  return Boolean(node.asset?.replacement);
}

function geometryKey(node) {
  const geometry = node.geometry ?? {};
  return [
    Number(Number(geometry.x ?? 0).toFixed(2)),
    Number(Number(geometry.y ?? 0).toFixed(2)),
    Number(Number(geometry.width ?? 0).toFixed(2)),
    Number(Number(geometry.height ?? 0).toFixed(2))
  ].join(':');
}

function canonicalReplacementName(node) {
  const styleSegments = new Set(['bold', 'linear', 'outline', 'twotone', 'bulk', 'broken']);
  return String(node.name ?? '')
    .toLowerCase()
    .split(/[\\/]+/)
    .filter(Boolean)
    .filter((segment) => !styleSegments.has(segment))
    .join('/');
}

function replacementDedupeKey(node) {
  if (!isReplacementAssetNode(node)) {
    return null;
  }
  const canonicalName = canonicalReplacementName(node);
  if (!canonicalName) {
    return null;
  }
  return `${geometryKey(node)}:${canonicalName}`;
}

function dedupeRenderableChildren(children = []) {
  const rendered = [];
  const replacementIndexes = new Map();
  for (const child of children) {
    const key = replacementDedupeKey(child);
    if (key && replacementIndexes.has(key)) {
      rendered[replacementIndexes.get(key)] = child;
      continue;
    }
    if (key) {
      replacementIndexes.set(key, rendered.length);
    }
    rendered.push(child);
  }
  return rendered;
}

function renderImageNode(node, assetMap, sourceId, parent = null, extraClass = '', options = {}) {
  const asset = assetMap.get(node.asset?.id);
  const src = escapeHtml(asset?.path ?? node.asset?.path ?? '');
  const className = ['pr-node', 'pr-image', extraClass].filter(Boolean).join(' ');
  const style = node.asset?.replacement
    ? replacementImageStyle(node, parent, options)
    : visualStyle(node, parent, options);
  return `<img class="${className}" data-source="${sourceId}" alt="${escapeHtml(node.name)}" src="${src}" style="${style}object-fit:cover;object-position:center;" />`;
}

function maskChild(node) {
  return (node.children ?? []).find((child) => child.mask === true);
}

function hasMask(node) {
  return Boolean(maskChild(node));
}

function flattenNodes(node, nodes = [], inheritedOpacity = 1, state = { order: 0 }) {
  // Debug preview flattens visible layers while carrying parent opacity and Sketch paint order.
  if (node.visible === false) {
    return nodes;
  }

  const nodeOpacity = inheritedOpacity * (node.opacity ?? 1);
  for (const child of node.children ?? []) {
    if (child.visible === false) {
      continue;
    }
    const effectiveOpacity = nodeOpacity * (child.opacity ?? 1);
    const flattenedChild = {
      ...child,
      opacity: Number(effectiveOpacity.toFixed(4)),
      paintOrder: state.order
    };
    state.order += 1;
    nodes.push(flattenedChild);
    if (isReplacementAssetNode(child)) {
      continue;
    }
    if (hasMask(child)) {
      continue;
    }
    flattenNodes(child, nodes, nodeOpacity, state);
  }
  return nodes;
}

function maskedContentRoot(node, mask) {
  return {
    ...node,
    id: `${node.id}:mask-content-root`,
    opacity: 1,
    geometry: mask.geometry,
    children: (node.children ?? []).filter((child) => child.mask !== true)
  };
}

function maskRadiusStyle(mask) {
  if (mask.shape === 'ellipse') {
    return 'border-radius:50%;';
  }
  if (typeof mask.styles?.radius === 'number') {
    return `border-radius:${px(mask.styles.radius)};`;
  }
  return '';
}

function maskedGroupStyle(node, mask, parent = null, options = {}) {
  const styles = [
    geometryStyle(mask, parent, options),
    `opacity:${node.opacity ?? 1};`,
    'overflow:hidden;',
    maskRadiusStyle(mask),
    ...transformStyles(node)
  ];
  return styles.filter(Boolean).join('');
}

function renderMaskedGroup(node, assetMap, sourceId, parent = null, options = {}, layoutMap = null) {
  const mask = maskChild(node);
  if (!mask) {
    return '';
  }

  const content = renderTreeChildren(maskedContentRoot(node, mask), assetMap, layoutMap);

  return `<div class="pr-node pr-mask-group" data-source="${sourceId}" style="${maskedGroupStyle(node, mask, parent, options)}">${content}</div>`;
}

function renderFlatNode(node, assetMap) {
  const sourceId = escapeHtml(node.sourceLayerIds?.[0] ?? node.id);
  if (node.visible === false) {
    return '';
  }

  if (node.type === 'slice') {
    return '';
  }

  if (isReplacementAssetNode(node)) {
    return renderImageNode(node, assetMap, sourceId, null, 'pr-replacement');
  }

  if (node.type === 'text') {
    return `<div class="pr-node pr-text" data-source="${sourceId}" ${textMetricsAttributes(node)} style="${textStyle(node)}">${renderTextContent(node)}</div>`;
  }

  if (hasMask(node)) {
    return renderMaskedGroup(node, assetMap, sourceId);
  }

  if (node.type === 'image') {
    return renderImageNode(node, assetMap, sourceId);
  }

  if (node.type === 'shape') {
    if (node.path?.type === 'path') {
      return `<svg class="pr-node pr-shape" data-source="${sourceId}" viewBox="0 0 1 1" preserveAspectRatio="none" style="${svgShapeStyle(node)}"><path d="${escapeHtml(svgPathD(node.path))}" ${svgPathAttributes(node)} /></svg>`;
    }
    return `<div class="pr-node pr-shape" data-source="${sourceId}" style="${visualStyle(node)}"></div>`;
  }

  return `<div class="pr-node pr-group" data-source="${sourceId}" style="${visualStyle(node)}pointer-events:none;"></div>`;
}

function gridItemFor(layout, child) {
  return (layout?.grid?.items ?? []).find((item) => item.nodeId === child.id);
}

function childLayoutOptions(parent, child, layoutMap) {
  const layout = previewLayout(parent, layoutMap);
  if (!layout) {
    return {};
  }
  if ((layout.ignoredChildNodeIds ?? []).includes(child.id)) {
    return {};
  }
  if (layout.strategy === 'grid') {
    return { positioning: 'grid-item', gridItem: gridItemFor(layout, child) };
  }
  return { positioning: 'flex-item' };
}

function renderTreeChildren(node, assetMap, layoutMap = null) {
  return dedupeRenderableChildren(node.children ?? [])
    .filter((child) => child.visible !== false)
    .filter((child) => !isEmptyNoPaintHelperNode(child, node))
    .map((child) => renderTreeNode(child, node, assetMap, childLayoutOptions(node, child, layoutMap), layoutMap))
    .join('\n');
}

function renderTreeNode(node, parent, assetMap, options = {}, layoutMap = null) {
  const sourceId = escapeHtml(node.sourceLayerIds?.[0] ?? node.id);
  const nodeLayout = previewLayout(node, layoutMap);
  const nodeOptions = { ...options, layout: nodeLayout };
  if (node.visible === false) {
    return '';
  }

  if (isEmptyNoPaintHelperNode(node, parent)) {
    return '';
  }

  if (node.type === 'slice') {
    return '';
  }

  if (isReplacementAssetNode(node)) {
    return renderImageNode(node, assetMap, sourceId, parent, 'pr-replacement', nodeOptions);
  }

  if (node.type === 'text') {
    return `<div class="pr-node pr-text" data-source="${sourceId}" ${textMetricsAttributes(node)} style="${textStyle(node, parent, nodeOptions)}">${renderTextContent(node)}</div>`;
  }

  if (hasMask(node)) {
    return renderMaskedGroup(node, assetMap, sourceId, parent, nodeOptions, layoutMap);
  }

  if (node.type === 'image') {
    return renderImageNode(node, assetMap, sourceId, parent, '', nodeOptions);
  }

  if (node.type === 'shape') {
    if (node.path?.type === 'path') {
      return `<svg class="pr-node pr-shape" data-source="${sourceId}" viewBox="0 0 1 1" preserveAspectRatio="none" style="${svgShapeStyle(node, parent, nodeOptions)}"><path d="${escapeHtml(svgPathD(node.path))}" ${svgPathAttributes(node)} /></svg>`;
    }
    return `<div class="pr-node pr-shape" data-source="${sourceId}" style="${visualStyle(node, parent, nodeOptions)}"></div>`;
  }

  return `<div class="pr-node pr-group" data-source="${sourceId}"${layoutAttributes(nodeLayout)} style="${visualStyle(node, parent, nodeOptions)}pointer-events:none;">${renderTreeChildren(node, assetMap, layoutMap)}</div>`;
}

function renderHtmlDocument(spec, rootFill, renderedNodes, previewMode) {
  const root = spec.layoutTree;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(spec.metadata?.page?.name ?? 'PixelRosetta Preview')}</title>
<style>
html,body{margin:0;padding:0;background:#f3f4f6;}
body{font-family:Inter,Arial,sans-serif;}
.pr-canvas{position:relative;margin:0 auto;overflow:hidden;background:${rootFill};width:${px(root.geometry.width)};height:${px(root.geometry.height)};}
.pr-node{box-sizing:border-box;white-space:pre-wrap;}
</style>
</head>
<body>
<main class="pr-canvas" data-preview-mode="${escapeHtml(previewMode)}" data-source="${escapeHtml(root.sourceLayerIds?.[0] ?? root.id)}">
${renderedNodes}
</main>
</body>
</html>
`;
}

export function renderFlatDebugPreview(spec) {
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const assetMap = new Map((spec.assets ?? []).map((asset) => [asset.id, asset]));
  const nodes = flattenNodes(root).sort((left, right) => (left.paintOrder ?? 0) - (right.paintOrder ?? 0));
  const renderedNodes = nodes.map((node) => renderFlatNode(node, assetMap)).join('\n');
  return renderHtmlDocument(spec, rootFill, renderedNodes, 'debug-flat');
}

export function renderHtmlPreview(spec) {
  // Preview HTML is deterministic and source-traceable, not an editable runtime.
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const assetMap = new Map((spec.assets ?? []).map((asset) => [asset.id, asset]));
  const layoutMap = createPreviewLayoutMap(root);
  const renderedNodes = renderTreeChildren(root, assetMap, layoutMap);

  return renderHtmlDocument(spec, rootFill, renderedNodes, 'structured');
}

export async function writeHtmlPreview(spec, outDir, options = {}) {
  await mkdir(outDir, { recursive: true });
  const previewPath = join(outDir, 'preview.html');
  await writeFile(previewPath, renderHtmlPreview(spec), 'utf8');
  if (options.includeDebugFlatPreview) {
    const debugFlatPreviewPath = join(outDir, 'debug-flat-preview.html');
    await writeFile(debugFlatPreviewPath, renderFlatDebugPreview(spec), 'utf8');
    return { previewPath, debugFlatPreviewPath };
  }
  return { previewPath };
}
