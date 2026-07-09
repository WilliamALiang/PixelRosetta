import { cssBlock, cssIdentifier, px } from '../shared.js';

export const RESPONSIVE_CSS_REPORT_SCHEMA_VERSION = 'pixelrosetta.responsive-css.v1';

function selectorFor(node, { root = false } = {}) {
  if (root) {
    return '.pr-page';
  }
  const sourceId = node.sourceLayerIds?.[0] ?? node.nodeId;
  return `.pr-${cssIdentifier(sourceId)}`;
}

function paddingDeclarations(padding = {}) {
  const top = Number(padding.top ?? 0);
  const right = Number(padding.right ?? 0);
  const bottom = Number(padding.bottom ?? 0);
  const left = Number(padding.left ?? 0);
  if (!top && !right && !bottom && !left) {
    return [];
  }
  return [`padding: ${px(top)} ${px(right)} ${px(bottom)} ${px(left)};`];
}

function flexBlock(node, selector) {
  return cssBlock(selector, [
    'position: relative;',
    'display: flex;',
    `flex-direction: ${node.strategy === 'flex-row' ? 'row' : 'column'};`,
    typeof node.gap === 'number' ? `gap: ${px(node.gap)};` : null,
    ...paddingDeclarations(node.padding),
    'box-sizing: border-box;'
  ]);
}

function flexChildrenBlocks(node) {
  const ignoredIds = new Set(node.ignoredChildNodeIds ?? []);
  return (node.children ?? [])
    .filter((child) => child.strategy !== 'absolute')
    .filter((child) => !ignoredIds.has(child.nodeId))
    .map((child) => cssBlock(selectorFor(child), [
      'position: relative;',
      'left: auto;',
      'top: auto;',
      'flex: 0 0 auto;'
    ]));
}

function trackList(tracks = []) {
  return tracks.map(px).join(' ');
}

function gridBlock(node, selector) {
  return cssBlock(selector, [
    'position: relative;',
    'display: grid;',
    `grid-template-columns: ${trackList(node.grid?.columnTracks)};`,
    `grid-template-rows: ${trackList(node.grid?.rowTracks)};`,
    ...paddingDeclarations(node.padding),
    'box-sizing: border-box;'
  ]);
}

function gridItemFor(node, child) {
  return (node.grid?.items ?? []).find((item) => item.nodeId === child.nodeId);
}

function gridChildrenBlocks(node) {
  const ignoredIds = new Set(node.ignoredChildNodeIds ?? []);
  return (node.children ?? [])
    .filter((child) => !ignoredIds.has(child.nodeId))
    .map((child) => ({ child, item: gridItemFor(node, child) }))
    .filter(({ item }) => item)
    .map(({ child, item }) => cssBlock(selectorFor(child), [
      'position: relative;',
      'left: auto;',
      'top: auto;',
      `grid-column: ${item.gridColumn};`,
      `grid-row: ${item.gridRow};`,
      item.marginLeft ? `margin-left: ${px(item.marginLeft)};` : null,
      item.marginTop ? `margin-top: ${px(item.marginTop)};` : null,
      'justify-self: start;',
      'align-self: start;'
    ]));
}

function constrainedBlock(node, selector) {
  const fixed = node.constraints?.fixed ?? {};
  return cssBlock(selector, [
    'max-width: 100%;',
    fixed.left && fixed.right && fixed.width === false ? 'width: auto;' : null,
    fixed.right ? 'right: 0;' : null,
    fixed.bottom ? 'bottom: 0;' : null,
    'box-sizing: border-box;'
  ]);
}

function walkResponsiveCss(node, { root = false } = {}) {
  if (!node) {
    return { cssBlocks: [], diagnostics: [] };
  }

  const selector = selectorFor(node, { root });
  const cssBlocks = [];
  const diagnostics = [];

  if (node.strategy === 'flex-row' || node.strategy === 'flex-column') {
    cssBlocks.push(flexBlock(node, selector));
    cssBlocks.push(...flexChildrenBlocks(node));
  } else if (node.strategy === 'grid') {
    cssBlocks.push(gridBlock(node, selector));
    cssBlocks.push(...gridChildrenBlocks(node));
  } else if (node.strategy === 'constrained-absolute') {
    cssBlocks.push(constrainedBlock(node, selector));
  } else if (node.strategy === 'absolute') {
    diagnostics.push({
      code: 'responsive.css.absoluteFallback',
      severity: 'warning',
      message: 'Responsive CSS kept absolute positioning for an ambiguous layout node',
      nodeId: node.nodeId
    });
  }

  for (const child of node.children ?? []) {
    const childResult = walkResponsiveCss(child, { root: false });
    cssBlocks.push(...childResult.cssBlocks);
    diagnostics.push(...childResult.diagnostics);
  }

  return { cssBlocks, diagnostics };
}

export function buildResponsiveCss({ responsiveLayout } = {}) {
  const result = walkResponsiveCss(responsiveLayout?.root, { root: true });
  return {
    schemaVersion: RESPONSIVE_CSS_REPORT_SCHEMA_VERSION,
    cssBlocks: [...new Set(result.cssBlocks)],
    diagnostics: result.diagnostics
  };
}
