import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { readNormalizedDesign } from '../importers/normalized.js';
import { isGenericResourceName, matchResourceCandidates, normalizeResourceName } from '../importers/resource-matching.js';
import { readSketchDesign } from '../importers/sketch.js';
import { heuristicCandidates, htmlAdapterCandidates } from '../mapping/html-adapter.js';
import { confidenceThreshold, projectRuleCandidates } from '../mapping/rules.js';
import {
  SEMANTIC_TAGGING_SCHEMA_VERSION,
  applySemanticTagsToPageSpec,
  createSemanticTaggingRequest,
  validateSemanticTaggingPatch
} from '../semantic/tagging.js';
import { isSafeVectorResourceForRasterization, loadDefaultVectorRasterizer } from '../visual/vector-rasterization.js';
import { pngHasVisiblePixels } from './design-export-manifest.js';

const DEFAULT_MAX_GENERATED_VECTOR_ASSETS = 64;
const DEFAULT_MAX_VECTOR_RASTER_DIMENSION = 96;
const DEFAULT_MAX_DESIGN_EXPORT_DIMENSION = 1024;

// v1 EN: Core pipeline exports design facts into Agent Page Spec without generating app code.
// v1 中文：核心管线负责把设计事实导出为 Agent Page Spec，不直接生成应用代码。
export { validateComponentAdapter } from '../codegen/adapters/validate.js';
export { applyGuardedRepair } from '../codegen/guarded-repair/apply.js';
export { createGuardedRepairPlan } from '../codegen/guarded-repair/create.js';
export { createAgentHandoff } from '../codegen/handoff/create.js';
export { generateHtmlUi } from '../codegen/html.js';
export { generateReactUi } from '../codegen/react.js';
export { generateVueUi } from '../codegen/vue.js';
export { evaluateIntegrationQuality } from '../codegen/quality/evaluate.js';
export { createReviewReport } from '../codegen/review/report.js';
export { DOM_FIDELITY_MATRIX, FIDELITY_STATUSES, createDomFidelityReport } from '../render/dom-fidelity.js';
export { renderFlatDebugPreview, renderHtmlPreview, writeHtmlPreview } from '../render/html-preview.js';
export {
  PREVIEW_LAYOUT_REPORT_SCHEMA_VERSION,
  createPreviewLayoutReport
} from '../render/preview-layout-report.js';
export {
  RESOURCE_BINDINGS_REPORT_SCHEMA_VERSION,
  createDesignExportManifest,
  createResourceBindingsReport,
  writePreviewArtifacts
} from '../render/preview-artifacts.js';
export {
  OPTIONAL_FIDELITY_PROVIDER_PACKAGES,
  optionalFidelityCapabilities
} from '../visual/fidelity-providers.js';
export { planBitmapProcessing } from '../visual/bitmap-processing.js';
export { resolveTextMetrics } from '../visual/font-metrics.js';
export {
  createResvgVectorRasterizer,
  isSafeVectorResourceForRasterization,
  loadDefaultVectorRasterizer,
  planVectorRasterization,
  renderVectorResourceSvg
} from '../visual/vector-rasterization.js';
export { planVisualSimilarity } from '../visual/similarity-providers.js';
export {
  isGenericResourceName,
  matchResourceCandidates,
  normalizeResourceName,
  resourceSizeRatioClose
} from '../importers/resource-matching.js';
export {
  DESIGN_EXPORT_MANIFEST_SCHEMA_VERSION,
  loadDesignExportManifestProvider
} from './design-export-manifest.js';
export { loadDesignExportProvider } from './design-export-provider.js';
export { loadSketchtoolDesignExportProvider } from './sketchtool-export.js';

function colorTokenId(value) {
  return `color-${value.replace('#', '').toLowerCase()}`;
}

function isColorTokenValue(value) {
  return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value);
}

function tokenKey(parts) {
  return parts.map((part) => String(part).toLowerCase().replace('#', '').replace(/\./g, '_')).join('-');
}

function pushUniqueToken(tokens, key, createToken, sourceLayerIds) {
  const existing = tokens.find((token) => token.id === key);
  if (existing) {
    existing.sourceLayerIds = [...new Set([...existing.sourceLayerIds, ...sourceLayerIds])];
    return;
  }

  tokens.push({
    ...createToken(),
    sourceLayerIds
  });
}

function collectColorTokens(node, tokens = [], seen = new Set()) {
  for (const color of node.styles?.fills ?? []) {
    if (!isColorTokenValue(color)) {
      continue;
    }

    const normalized = color.toLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      tokens.push({
        id: colorTokenId(normalized),
        value: normalized,
        sourceLayerIds: [node.sourceId]
      });
    }
  }

  for (const child of node.children ?? []) {
    collectColorTokens(child, tokens, seen);
  }

  return tokens;
}

function collectTypographyTokens(node, tokens = []) {
  if (node.text) {
    const { fontFamily, fontSize, fontWeight, lineHeight } = node.text;
    const id = tokenKey(['typography', fontFamily, fontSize, fontWeight, lineHeight]);
    pushUniqueToken(
      tokens,
      id,
      () => ({ id, fontFamily, fontSize, fontWeight, lineHeight }),
      [node.sourceId]
    );
  }

  for (const child of node.children ?? []) {
    collectTypographyTokens(child, tokens);
  }

  return tokens;
}

function collectRadiusTokens(node, tokens = []) {
  if (typeof node.styles?.radius === 'number') {
    const id = tokenKey(['radius', node.styles.radius]);
    pushUniqueToken(tokens, id, () => ({ id, value: node.styles.radius }), [node.sourceId]);
  }

  for (const child of node.children ?? []) {
    collectRadiusTokens(child, tokens);
  }

  return tokens;
}

function collectShadowTokens(node, tokens = []) {
  for (const shadow of node.styles?.shadows ?? []) {
    const color = shadow.color.toLowerCase();
    const id = tokenKey(['shadow', shadow.x, shadow.y, shadow.blur, shadow.spread, color]);
    pushUniqueToken(
      tokens,
      id,
      () => ({
        id,
        x: shadow.x,
        y: shadow.y,
        blur: shadow.blur,
        spread: shadow.spread,
        color
      }),
      [node.sourceId]
    );
  }

  for (const child of node.children ?? []) {
    collectShadowTokens(child, tokens);
  }

  return tokens;
}

function collectBorderTokens(node, tokens = []) {
  for (const border of node.styles?.borders ?? []) {
    const color = border.color.toLowerCase();
    const id = tokenKey(['border', border.width, color]);
    pushUniqueToken(tokens, id, () => ({ id, width: border.width, color }), [node.sourceId]);
  }

  for (const child of node.children ?? []) {
    collectBorderTokens(child, tokens);
  }

  return tokens;
}

function collectOpacityTokens(node, tokens = []) {
  if (typeof node.opacity === 'number' && node.opacity !== 1) {
    const id = tokenKey(['opacity', node.opacity]);
    pushUniqueToken(tokens, id, () => ({ id, value: node.opacity }), [node.sourceId]);
  }

  for (const child of node.children ?? []) {
    collectOpacityTokens(child, tokens);
  }

  return tokens;
}

function collectSpacingTokens(node, tokens = []) {
  const children = [...(node.children ?? [])].sort((left, right) => {
    return left.geometry.y - right.geometry.y || left.geometry.x - right.geometry.x;
  });

  for (let index = 1; index < children.length; index += 1) {
    const previous = children[index - 1];
    const current = children[index];
    const verticalGap = current.geometry.y - (previous.geometry.y + previous.geometry.height);
    if (verticalGap > 0) {
      const id = tokenKey(['spacing', verticalGap]);
      pushUniqueToken(tokens, id, () => ({ id, value: verticalGap }), [previous.sourceId, current.sourceId]);
    }
  }

  for (const child of node.children ?? []) {
    collectSpacingTokens(child, tokens);
  }

  return tokens;
}

function extractTokens(root) {
  return {
    colors: collectColorTokens(root),
    typography: collectTypographyTokens(root),
    spacing: collectSpacingTokens(root),
    radii: collectRadiusTokens(root),
    shadows: collectShadowTokens(root),
    borders: collectBorderTokens(root),
    opacity: collectOpacityTokens(root)
  };
}

function toLayoutNode(node) {
  return {
    id: `layout-${node.sourceId}`,
    sourceLayerIds: [node.sourceId],
    type: node.type,
    name: node.name,
    geometry: node.geometry,
    zIndex: node.zIndex,
    sketchClass: node.sketchClass,
    visible: node.visible,
    opacity: node.opacity,
    rotation: node.rotation,
    mask: node.mask,
    styles: node.styles,
    text: node.text,
    shape: node.shape,
    path: node.path,
    ...(node.layoutHints ? { layoutHints: node.layoutHints } : {}),
    ...(node.semanticTag ? { semanticTag: node.semanticTag } : {}),
    asset: node.asset,
    slice: node.slice,
    children: node.children.map(toLayoutNode)
  };
}

function hasVisualStyles(node) {
  const styles = node.styles ?? {};
  return Boolean(
    node.text ||
    node.asset ||
    node.shape ||
    node.path ||
    node.mask ||
    (Array.isArray(styles.fills) && styles.fills.length > 0) ||
    (Array.isArray(styles.borders) && styles.borders.length > 0) ||
    (Array.isArray(styles.shadows) && styles.shadows.length > 0) ||
    typeof styles.radius === 'number' ||
    typeof node.rotation === 'number' && node.rotation !== 0 ||
    typeof node.opacity === 'number' && node.opacity !== 1
  );
}

function compactLayoutNode(node, { keepRoot = false } = {}) {
  if (!keepRoot && node.visible === false) {
    return null;
  }

  const children = (node.children ?? [])
    .map((child) => compactLayoutNode(child))
    .filter(Boolean);
  const compacted = { ...node, children };
  const visual = hasVisualStyles(compacted);

  if (!keepRoot && children.length === 0 && !visual) {
    return null;
  }

  if (!keepRoot && compacted.type === 'group' && children.length === 1 && !visual && !compacted.roleHint) {
    const child = children[0];
    return {
      ...child,
      sourceLayerIds: [...new Set([...(compacted.sourceLayerIds ?? []), ...(child.sourceLayerIds ?? [])])]
    };
  }

  return compacted;
}

function publicCandidate(candidate) {
  return {
    target: candidate.target,
    confidence: candidate.confidence,
    ruleId: candidate.ruleId,
    reason: candidate.reason
  };
}

function sortedCandidates(node, config) {
  return [
    ...projectRuleCandidates(node, config),
    ...htmlAdapterCandidates(node),
    ...heuristicCandidates(node)
  ].sort((left, right) => left.priority - right.priority || right.confidence - left.confidence);
}

function isDecorativeMappingLeaf(node) {
  if ((node.children ?? []).length > 0 || node.text || node.asset) {
    return false;
  }
  const name = String(node.name ?? '').trim().toLowerCase();
  return node.type === 'shape' ||
    node.shape ||
    node.path ||
    /^(vector|path|shape|shape path|路径|形状|形状结合)$/.test(name);
}

function unmappedComponentNode(node, diagnostics, candidates, threshold) {
  if (candidates.length > 0) {
    const best = candidates[0];
    diagnostics.push({
      code: 'mapping.lowConfidence',
      severity: 'warning',
      message: `Best mapping candidate ${best.ruleId} scored ${best.confidence} below threshold ${threshold}`,
      path: `componentTree.${node.sourceId}`,
      sourceLayerIds: [node.sourceId]
    });
  } else if (node.type !== 'frame' && !isDecorativeMappingLeaf(node)) {
    diagnostics.push({
      code: 'mapping.unmapped',
      severity: 'warning',
      message: `No deterministic component mapping selected for layer "${node.name}"`,
      path: `componentTree.${node.sourceId}`,
      sourceLayerIds: [node.sourceId]
    });
  }

  return {
    id: `component-${node.sourceId}`,
    role: 'Unmapped',
    target: null,
    confidence: 0,
    selectedRuleId: null,
    sourceLayerIds: [node.sourceId],
    props: node.text?.content ? { text: node.text.content } : {},
    children: [],
    candidates: candidates.map(publicCandidate),
    unmapped: true
  };
}

function toComponentNode(node, diagnostics, config, threshold, isRoot = false) {
  if (isRoot) {
    return {
      id: `component-${node.sourceId}`,
      role: 'Page',
      target: 'html.main',
      confidence: 1,
      selectedRuleId: 'root.page',
      sourceLayerIds: [node.sourceId],
      props: {},
      children: node.children.map((child) => toComponentNode(child, diagnostics, config, threshold)),
      candidates: []
    };
  }

  const candidates = sortedCandidates(node, config);
  const selected = candidates[0];

  if (!selected || selected.confidence < threshold) {
    return unmappedComponentNode(node, diagnostics, candidates, threshold);
  }

  return {
    id: `component-${node.sourceId}`,
    role: selected.role,
    target: selected.target,
    confidence: selected.confidence,
    selectedRuleId: selected.ruleId,
    sourceLayerIds: [node.sourceId],
    props: selected.props,
    children: selected.collapseChildren
      ? []
      : node.children.map((child) => toComponentNode(child, diagnostics, config, threshold)),
    candidates: candidates.map(publicCandidate)
  };
}

function buildMetadata(design) {
  return {
    source: {
      file: design.source?.file ?? design.sourceFile,
      digest: design.source?.digest ?? null,
      importer: design.importer
    },
    page: design.page,
    ...(design.resources ? { resources: design.resources } : {}),
    canvas: design.canvas,
    coordinateSystem: { origin: 'top-left', units: 'px' },
    exportedAt: new Date(0).toISOString()
  };
}

function buildCapabilities(options) {
  return {
    rawGeometryComplete: true,
    textStylesComplete: true,
    assetsExported: true,
    componentMappingRun: true,
    adapter: options.adapter ?? 'html',
    profile: options.profile ?? 'default'
  };
}

function publicAsset(asset) {
  return {
    id: asset.id,
    type: asset.type,
    path: asset.path,
    width: asset.width,
    height: asset.height,
    hash: asset.hash,
    sourceLayerIds: asset.sourceLayerIds,
    ...(asset.generated === true ? { generated: true } : {}),
    ...(asset.nativeExport === true ? { nativeExport: true } : {}),
    ...(asset.designExportProvider ? { designExportProvider: asset.designExportProvider } : {}),
    ...(asset.rasterProvider ? { rasterProvider: asset.rasterProvider } : {}),
    ...(asset.displayScale ? { displayScale: asset.displayScale } : {}),
    ...(asset.intrinsicSize ? { intrinsicSize: asset.intrinsicSize } : {})
  };
}

function flattenDesignNodes(node, resourceArtboardId, nodes = []) {
  if (!node) {
    return nodes;
  }
  nodes.push({ ...node, resourceArtboardId });
  for (const child of node.children ?? []) {
    flattenDesignNodes(child, resourceArtboardId, nodes);
  }
  return nodes;
}

function flattenLayoutNodes(node, nodes = []) {
  if (!node) {
    return nodes;
  }
  nodes.push(node);
  for (const child of node.children ?? []) {
    flattenLayoutNodes(child, nodes);
  }
  return nodes;
}

function collectLayoutAncestorLayerIds(node, ancestors = [], map = new Map()) {
  if (!node) {
    return map;
  }
  const sourceLayerId = node.sourceLayerIds?.[0];
  if (sourceLayerId) {
    map.set(sourceLayerId, ancestors);
  }
  const nextAncestors = sourceLayerId ? [...ancestors, sourceLayerId] : ancestors;
  for (const child of node.children ?? []) {
    collectLayoutAncestorLayerIds(child, nextAncestors, map);
  }
  return map;
}

function collectResourceCandidates(resourceRoots = [], assets = []) {
  const assetsBySourceId = new Map();
  for (const asset of assets) {
    for (const sourceLayerId of asset.sourceLayerIds ?? []) {
      assetsBySourceId.set(sourceLayerId, asset);
    }
  }

  return resourceRoots.flatMap((root) => {
    return flattenDesignNodes(root, root.sourceId)
      .filter((node) => node.sourceId !== root.sourceId)
      .map((node) => ({
        node,
        resourceLayerId: node.sourceId,
        resourceArtboardId: node.resourceArtboardId,
        name: node.name,
        normalizedName: normalizeResourceName(node.name),
        geometry: node.geometry,
        asset: assetsBySourceId.get(node.sourceId),
        slice: node.slice,
        sourceLayerIds: [node.sourceId]
      }));
  });
}

function vectorRasterizerAvailable(provider) {
  return provider?.available === true && typeof provider.rasterize === 'function';
}

function designExportProviderAvailable(provider) {
  return provider?.available === true && typeof provider.exportLayer === 'function';
}

function generatedRasterAssetPath(resourceLayerId) {
  const safeId = String(resourceLayerId ?? 'resource')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '') || 'resource';
  return `assets/generated/${safeId}.png`;
}

function nativeExportAssetPath(layerId) {
  const safeId = String(layerId ?? 'layer')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '') || 'layer';
  return `assets/native/${safeId}.png`;
}

function normalizeRasterBytes(result) {
  if (Buffer.isBuffer(result)) {
    return result;
  }
  if (result instanceof Uint8Array) {
    return Buffer.from(result);
  }
  if (Buffer.isBuffer(result?.bytes)) {
    return result.bytes;
  }
  if (result?.bytes instanceof Uint8Array) {
    return Buffer.from(result.bytes);
  }
  return null;
}

function normalizedIntrinsicSize(result = {}) {
  const intrinsicSize = result?.intrinsicSize;
  const width = intrinsicSize?.width ?? result?.intrinsicWidth ?? result?.width;
  const height = intrinsicSize?.height ?? result?.intrinsicHeight ?? result?.height;
  if (!Number.isFinite(Number(width)) || !Number.isFinite(Number(height))) {
    return null;
  }
  return { width: Number(width), height: Number(height) };
}

function recordDesignExportDimensionDiagnostic({ diagnostics, result, layer, layerId, pageLayerId, resourceLayerId, provider }) {
  const intrinsicSize = normalizedIntrinsicSize(result);
  const expectedWidth = layer?.geometry?.width;
  const expectedHeight = layer?.geometry?.height;
  if (!diagnostics || !intrinsicSize || !Number.isFinite(expectedWidth) || !Number.isFinite(expectedHeight)) {
    return;
  }
  const scale = Number.isFinite(Number(result?.scale ?? result?.displayScale))
    ? Number(result.scale ?? result.displayScale)
    : 1;
  const displayedWidth = intrinsicSize.width / scale;
  const displayedHeight = intrinsicSize.height / scale;
  const widthDelta = Math.abs(displayedWidth - expectedWidth);
  const heightDelta = Math.abs(displayedHeight - expectedHeight);
  if (widthDelta <= 1 && heightDelta <= 1) {
    return;
  }
  diagnostics.push({
    code: 'designExport.dimensionMismatch',
    severity: 'warning',
    message: `Native design export dimensions do not match layer geometry for ${layerId}.`,
    provider: designExportProviderName(provider),
    layerId,
    ...(pageLayerId ? { pageLayerId } : {}),
    ...(resourceLayerId ? { resourceLayerId } : {}),
    expected: { width: expectedWidth, height: expectedHeight },
    actual: { width: intrinsicSize.width, height: intrinsicSize.height },
    displayed: { width: displayedWidth, height: displayedHeight },
    scale,
    ...(result?.manifestPath ? { manifestPath: result.manifestPath } : {}),
    ...(result?.assetPath ? { assetPath: result.assetPath } : {})
  });
}

function recordEmptyDesignExportDiagnostic({ diagnostics, result, layerId, pageLayerId, resourceLayerId, provider }) {
  diagnostics?.push({
    code: 'designExport.emptyRaster',
    severity: 'warning',
    message: `Native design export returned a fully transparent raster for ${layerId}.`,
    provider: designExportProviderName(provider),
    layerId,
    ...(pageLayerId ? { pageLayerId } : {}),
    ...(resourceLayerId ? { resourceLayerId } : {}),
    ...(result?.assetPath ? { assetPath: result.assetPath } : {}),
    ...(result?.manifestPath ? { manifestPath: result.manifestPath } : {})
  });
}

function designExportProviderName(provider) {
  return provider?.packageName ?? 'design-export-provider';
}

async function tryOptionalDesignExport(provider, operation) {
  try {
    return await operation();
  } catch (error) {
    if (provider?.optional === true) {
      return null;
    }
    throw error;
  }
}

async function nativeExportAssetForLayer({
  layer,
  layerId,
  sourceLayerIds,
  provider,
  resourceLayer = null,
  resourceLayerId = null,
  resourceArtboardId = null,
  pageLayerId = null,
  diagnostics = null
}) {
  if (!designExportProviderAvailable(provider)) {
    return null;
  }

  const result = await tryOptionalDesignExport(provider, () => provider.exportLayer({
    layer,
    layerId,
    ...(pageLayerId ? { pageLayerId } : {}),
    ...(resourceLayer ? { resourceLayer } : {}),
    ...(resourceLayerId ? { resourceLayerId } : {}),
    ...(resourceArtboardId ? { resourceArtboardId } : {}),
    sourceLayerIds,
    width: layer.geometry?.width,
    height: layer.geometry?.height,
    format: 'png'
  }));
  const bytes = normalizeRasterBytes(result);
  if (!bytes) {
    return null;
  }
  if (!pngHasVisiblePixels(bytes)) {
    recordEmptyDesignExportDiagnostic({ diagnostics, result, layerId, pageLayerId, resourceLayerId, provider });
    return null;
  }
  recordDesignExportDimensionDiagnostic({ diagnostics, result, layer, layerId, pageLayerId, resourceLayerId, provider });

  const hash = createHash('sha1').update(bytes).digest('hex');
  return {
    id: `asset-native-${layerId}`,
    type: 'image',
    path: nativeExportAssetPath(layerId),
    width: layer.geometry?.width,
    height: layer.geometry?.height,
    hash,
    sourceLayerIds,
    generated: true,
    nativeExport: true,
    designExportProvider: designExportProviderName(provider),
    ...(normalizedIntrinsicSize(result) ? { intrinsicSize: normalizedIntrinsicSize(result) } : {}),
    ...(Number.isFinite(Number(result?.scale ?? result?.displayScale)) ? { displayScale: Number(result.scale ?? result.displayScale) } : {}),
    bytes
  };
}

async function generatedRasterAssetForLayer({
  layer,
  layerId,
  sourceLayerIds,
  provider,
  resourceArtboardId = null
}) {
  if (!vectorRasterizerAvailable(provider)) {
    return null;
  }

  const bytes = normalizeRasterBytes(await provider.rasterize({
    resourceLayer: layer,
    resourceLayerId: layerId,
    resourceArtboardId,
    width: layer.geometry?.width,
    height: layer.geometry?.height
  }));
  if (!bytes) {
    return null;
  }

  const hash = createHash('sha1').update(bytes).digest('hex');
  return {
    id: `asset-generated-${layerId}`,
    type: 'image',
    path: generatedRasterAssetPath(layerId),
    width: layer.geometry?.width,
    height: layer.geometry?.height,
    hash,
    sourceLayerIds,
    generated: true,
    rasterProvider: rasterProviderName(provider),
    bytes
  };
}

async function generatedRasterAssetForMatch(binding, match, provider) {
  return generatedRasterAssetForLayer({
    layer: match.node,
    layerId: match.resourceLayerId,
    sourceLayerIds: [binding.pageLayerId, match.resourceLayerId],
    provider,
    resourceArtboardId: match.resourceArtboardId
  });
}

async function nativeExportAssetForMatch(binding, match, provider, diagnostics = null) {
  return nativeExportAssetForLayer({
    layer: match.node,
    layerId: match.resourceLayerId,
    pageLayerId: binding.pageLayerId,
    sourceLayerIds: [binding.pageLayerId, match.resourceLayerId],
    provider,
    resourceLayer: match.node,
    resourceLayerId: match.resourceLayerId,
    resourceArtboardId: match.resourceArtboardId,
    diagnostics
  });
}

function geometryWithinVectorRasterBounds(geometry = {}, options = {}) {
  const maxDimension = options.maxVectorRasterDimension ?? DEFAULT_MAX_VECTOR_RASTER_DIMENSION;
  const width = geometry.width;
  const height = geometry.height;
  return Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0 &&
    width <= maxDimension &&
    height <= maxDimension;
}

function geometryWithinDesignExportBounds(geometry = {}, options = {}) {
  const maxDimension = options.maxDesignExportDimension ?? DEFAULT_MAX_DESIGN_EXPORT_DIMENSION;
  const width = geometry.width;
  const height = geometry.height;
  return Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0 &&
    width <= maxDimension &&
    height <= maxDimension;
}

function containsTextNode(node = {}) {
  if (node.type === 'text' || node.text) {
    return true;
  }
  return (node.children ?? []).some((child) => containsTextNode(child));
}

function hasRenderableStyle(node = {}) {
  const styles = node.styles ?? {};
  return Boolean(
    (styles.fills ?? []).length ||
    (styles.gradients ?? []).length ||
    (styles.borders ?? []).length ||
    (styles.shadows ?? []).length ||
    styles.radius !== undefined ||
    styles.blur ||
    styles.blendMode
  );
}

function hasRenderableDomContent(node = {}) {
  if (
    node.asset ||
    node.text ||
    node.shape ||
    node.path ||
    node.type === 'image' ||
    node.type === 'text' ||
    node.type === 'shape' ||
    hasRenderableStyle(node)
  ) {
    return true;
  }
  return (node.children ?? []).some((child) => hasRenderableDomContent(child));
}

function isEmptyResourceNode(node = {}) {
  return !hasRenderableDomContent(node) && (node.children ?? []).length === 0;
}

function isStructuredCompositeNode(node = {}) {
  return node.type === 'group' && (node.children ?? []).length > 0 && hasRenderableDomContent(node);
}

function isDirectVectorPrimitive(node = {}) {
  return node.type === 'shape' || Boolean(node.shape || node.path);
}

function isCssExpressibleShapePrimitive(node = {}) {
  if (node.type !== 'shape' || node.mask === true || node.asset || node.text || (node.children ?? []).length > 0) {
    return false;
  }
  if (node.path?.type === 'path') {
    return false;
  }
  if (node.shape === 'path') {
    return false;
  }
  return Boolean(node.shape || node.path || hasRenderableStyle(node));
}

function prefersStructuredSemanticOutput(node = {}) {
  const preference = node.semanticTag?.outputPreference;
  return preference === 'dom' || preference === 'component';
}

function hasVectorPathNode(node = {}) {
  if (node.path?.type === 'path') {
    return true;
  }
  return (node.children ?? []).some((child) => hasVectorPathNode(child));
}

function hasGenericVectorRasterName(node = {}) {
  return isGenericResourceName(node.name);
}

function vectorMatchWithinRasterBounds(node, match, options = {}) {
  return geometryWithinVectorRasterBounds(node.geometry, options) &&
    geometryWithinVectorRasterBounds(match.geometry, options) &&
    !containsTextNode(node) &&
    !containsTextNode(match.node) &&
    !hasGenericVectorRasterName(node) &&
    !hasGenericVectorRasterName(match.node) &&
    isSafeVectorResourceForRasterization(match.node);
}

function nativeExportMatchAllowed(node, match, options = {}) {
  return designExportProviderAvailable(options.designExportProvider) &&
    !prefersStructuredSemanticOutput(node) &&
    geometryWithinDesignExportBounds(node.geometry, options) &&
    geometryWithinDesignExportBounds(match.geometry, options) &&
    !containsTextNode(node) &&
    !containsTextNode(match.node) &&
    !isEmptyResourceNode(node) &&
    !isEmptyResourceNode(match.node);
}

function rasterProviderName(provider) {
  return provider?.packageName ?? 'custom-vector-rasterizer';
}

function unavailableRasterFallback(reason, provider = {}) {
  return {
    decision: 'unavailable',
    provider: vectorRasterizerAvailable(provider) ? rasterProviderName(provider) : 'none',
    reason
  };
}

function generatedRasterFallback(provider = {}) {
  return {
    decision: 'generate-raster-fallback',
    provider: rasterProviderName(provider),
    reason: 'vector-raster-provider-generated-asset',
    generated: true
  };
}

function rasterFallbackProvider(asset = {}) {
  return asset.generated === true && asset.nativeExport !== true && asset.rasterProvider
    ? asset.rasterProvider
    : null;
}

function rasterFallbackSampleLayerId(asset = {}) {
  return asset.sourceLayerIds?.[0] ?? asset.id ?? null;
}

function vectorRasterFallbackDiagnostics(assets = []) {
  const byProvider = new Map();
  for (const asset of assets) {
    const provider = rasterFallbackProvider(asset);
    if (!provider) {
      continue;
    }
    if (!byProvider.has(provider)) {
      byProvider.set(provider, []);
    }
    byProvider.get(provider).push(asset);
  }

  return [...byProvider.entries()].map(([provider, providerAssets]) => {
    const count = providerAssets.length;
    return {
      code: 'assetExport.vectorRasterFallbackUsed',
      severity: 'warning',
      message: `${count} ${count === 1 ? 'resource was' : 'resources were'} rasterized through ${provider} instead of native Sketch export.`,
      provider,
      count,
      sampleLayerIds: providerAssets
        .map(rasterFallbackSampleLayerId)
        .filter(Boolean)
        .slice(0, 5),
      suggestion: 'Use designExportProvider=sketchtool or provide a native design export manifest when designer-authored PNG output is expected.'
    };
  });
}

function appendVectorRasterFallbackDiagnostics(diagnostics, assets) {
  diagnostics.push(...vectorRasterFallbackDiagnostics(assets));
}

function markUnavailableRasterFallback(binding, reason, provider) {
  binding.reason = reason;
  binding.rasterFallback = unavailableRasterFallback(reason, provider);
}

async function bindResourceAssets(layoutTree, resourceRoots = [], assets = [], options = {}) {
  const candidates = collectResourceCandidates(resourceRoots, assets)
    .filter((candidate) => candidate.normalizedName);
  const layoutNodes = flattenLayoutNodes(layoutTree);
  const ancestorLayerIdsByLayerId = collectLayoutAncestorLayerIds(layoutTree);
  const matches = matchResourceCandidates(layoutNodes, candidates)
    .sort((left, right) => {
      return (ancestorLayerIdsByLayerId.get(left.pageLayerId)?.length ?? 0) -
        (ancestorLayerIdsByLayerId.get(right.pageLayerId)?.length ?? 0);
    });
  const candidatesByLayerId = new Map(candidates.map((candidate) => [candidate.resourceLayerId, candidate]));
  const nodesByLayerId = new Map(layoutNodes
    .map((node) => [node.sourceLayerIds?.[0], node])
    .filter(([sourceLayerId]) => Boolean(sourceLayerId)));
  const generatedAssetsByResourceLayerId = new Map();
  const maxGeneratedVectorAssets = options.maxGeneratedVectorAssets ?? DEFAULT_MAX_GENERATED_VECTOR_ASSETS;
  const replacedPageLayerIds = new Set();

  for (const binding of matches) {
    const node = nodesByLayerId.get(binding.pageLayerId);
    const match = candidatesByLayerId.get(binding.resourceLayerId);
    if (!node || !match) {
      continue;
    }
    if ((ancestorLayerIdsByLayerId.get(binding.pageLayerId) ?? []).some((ancestorId) => replacedPageLayerIds.has(ancestorId))) {
      binding.decision = 'covered-by-ancestor-asset';
      binding.reason = 'ancestor-replacement-asset-covers-resource';
      continue;
    }

    if (binding.decision !== 'use-asset') {
      if (prefersStructuredSemanticOutput(node)) {
        binding.decision = 'render-structured';
        binding.reason = 'semantic-output-preference-structured';
        continue;
      }
      if (containsTextNode(node)) {
        binding.decision = 'render-structured';
        binding.reason = 'text-composite-resource-rendered-as-structured-dom';
        continue;
      }
      if (nativeExportMatchAllowed(node, match, options)) {
        const nativeAsset = await nativeExportAssetForMatch(binding, match, options.designExportProvider, options.diagnostics);
        if (nativeAsset) {
          assets.push(nativeAsset);
          binding.assetId = nativeAsset.id;
          binding.decision = 'use-asset';
          binding.reason = 'native-design-export-from-resource';
          binding.generated = true;
          binding.nativeExport = true;
          binding.designExportProvider = designExportProviderName(options.designExportProvider);
          node.asset = {
            ...publicAsset(nativeAsset),
            replacement: true,
            sourceLayerIds: [binding.pageLayerId, binding.resourceLayerId]
          };
          replacedPageLayerIds.add(binding.pageLayerId);
          continue;
        }
      }
      if (!vectorMatchWithinRasterBounds(node, match, options)) {
        if (isEmptyResourceNode(node) && isEmptyResourceNode(match.node)) {
          binding.decision = 'ignore-empty';
          binding.reason = 'empty-resource-layer-has-no-renderable-content';
          continue;
        }
        if (isStructuredCompositeNode(node)) {
          binding.decision = 'render-structured';
          binding.reason = 'composite-resource-rendered-as-structured-dom';
          continue;
        }
        markUnavailableRasterFallback(binding, 'vector-raster-safety-policy-rejected', options.vectorRasterizer);
        continue;
      }
      if (!vectorRasterizerAvailable(options.vectorRasterizer)) {
        markUnavailableRasterFallback(binding, 'resvg-unavailable-vector-only-slice', options.vectorRasterizer);
        continue;
      }
      let generatedAsset = generatedAssetsByResourceLayerId.get(binding.resourceLayerId);
      const canGenerateMore = generatedAssetsByResourceLayerId.size < maxGeneratedVectorAssets;
      if (!generatedAsset && !canGenerateMore) {
        markUnavailableRasterFallback(binding, 'vector-raster-generated-asset-limit-reached', options.vectorRasterizer);
        continue;
      }
      if (!generatedAsset && canGenerateMore) {
        generatedAsset = await generatedRasterAssetForMatch(binding, match, options.vectorRasterizer);
        if (generatedAsset) {
          generatedAssetsByResourceLayerId.set(binding.resourceLayerId, generatedAsset);
          assets.push(generatedAsset);
        }
      }
      if (!generatedAsset) {
        markUnavailableRasterFallback(binding, 'vector-raster-provider-returned-no-bytes', options.vectorRasterizer);
        continue;
      }
      binding.assetId = generatedAsset.id;
      binding.decision = 'use-asset';
      binding.reason = 'generated-raster-fallback-from-vector-resource';
      binding.generated = true;
      binding.rasterProvider = rasterProviderName(options.vectorRasterizer);
      binding.rasterFallback = generatedRasterFallback(options.vectorRasterizer);
      node.asset = {
        ...publicAsset(generatedAsset),
        replacement: true,
        sourceLayerIds: [binding.pageLayerId, binding.resourceLayerId]
      };
      replacedPageLayerIds.add(binding.pageLayerId);
      continue;
    }

    if (match.asset) {
      node.asset = {
        ...publicAsset(match.asset),
        replacement: true,
        sourceLayerIds: [binding.pageLayerId, binding.resourceLayerId]
      };
      replacedPageLayerIds.add(binding.pageLayerId);
    }
  }

  return matches;
}

function shouldRasterizePageVectorNode(node, options = {}) {
  return !node.asset &&
    !prefersStructuredSemanticOutput(node) &&
    node.mask !== true &&
    !isCssExpressibleShapePrimitive(node) &&
    geometryWithinVectorRasterBounds(node.geometry, options) &&
    isSafeVectorResourceForRasterization(node);
}

function hasDesignExportFeature(node = {}) {
  const styles = node.styles ?? {};
  if (
    node.mask === true ||
    styles.blur ||
    styles.blendMode ||
    (styles.innerShadows ?? []).length > 0 ||
    (styles.shadows ?? []).length > 0 ||
    hasVectorPathNode(node)
  ) {
    return true;
  }
  return (node.children ?? []).some((child) => hasDesignExportFeature(child));
}

function shouldExportPageNodeWithDesignProvider(node, options = {}) {
  const directVectorPrimitive = isDirectVectorPrimitive(node) && !isCssExpressibleShapePrimitive(node);
  const structuredCompositeWithNativeOnlyFeature = isStructuredCompositeNode(node) && hasDesignExportFeature(node);
  const smallNonTextComposite = isStructuredCompositeNode(node) && geometryWithinVectorRasterBounds(node.geometry, options);
  return designExportProviderAvailable(options.designExportProvider) &&
    !node.asset &&
    !prefersStructuredSemanticOutput(node) &&
    node.mask !== true &&
    !containsTextNode(node) &&
    geometryWithinDesignExportBounds(node.geometry, options) &&
    (directVectorPrimitive || structuredCompositeWithNativeOnlyFeature || smallNonTextComposite);
}

async function rasterizePageVectorNode(node, assets, options, state, isRoot = false) {
  if (!node || node.visible === false || node.type === 'slice' || state.generatedCount >= state.maxGeneratedVectorAssets) {
    return;
  }

  if (!isRoot && shouldExportPageNodeWithDesignProvider(node, options)) {
    const pageLayerId = node.sourceLayerIds?.[0] ?? node.id;
    const nativeAsset = await nativeExportAssetForLayer({
      layer: node,
      layerId: pageLayerId,
      pageLayerId,
      sourceLayerIds: [pageLayerId],
      provider: options.designExportProvider,
      diagnostics: options.diagnostics
    });
    if (nativeAsset) {
      assets.push(nativeAsset);
      state.generated.push(nativeAsset);
      state.generatedCount += 1;
      node.asset = {
        ...publicAsset(nativeAsset),
        replacement: true,
        sourceLayerIds: [pageLayerId]
      };
      return;
    }
  }

  if (!isRoot && shouldRasterizePageVectorNode(node, options)) {
    const pageLayerId = node.sourceLayerIds?.[0] ?? node.id;
    const generatedAsset = await generatedRasterAssetForLayer({
      layer: node,
      layerId: pageLayerId,
      sourceLayerIds: [pageLayerId],
      provider: options.vectorRasterizer
    });
    if (generatedAsset) {
      assets.push(generatedAsset);
      state.generated.push(generatedAsset);
      state.generatedCount += 1;
      node.asset = {
        ...publicAsset(generatedAsset),
        replacement: true,
        sourceLayerIds: [pageLayerId]
      };
      return;
    }
  }

  if (node.asset?.replacement) {
    return;
  }

  for (const child of node.children ?? []) {
    await rasterizePageVectorNode(child, assets, options, state);
  }
}

async function rasterizePageVectorAssets(layoutTree, assets = [], options = {}) {
  if (
    !options.assetOutDir ||
    (!vectorRasterizerAvailable(options.vectorRasterizer) && !designExportProviderAvailable(options.designExportProvider))
  ) {
    return [];
  }

  const maxGeneratedVectorAssets = options.maxGeneratedVectorAssets ?? DEFAULT_MAX_GENERATED_VECTOR_ASSETS;
  const state = {
    generated: [],
    generatedCount: assets.filter((asset) => asset.generated === true).length,
    maxGeneratedVectorAssets
  };
  await rasterizePageVectorNode(layoutTree, assets, options, state, true);
  return state.generated;
}

function safeRelativeAssetPath(assetPath) {
  return String(assetPath)
    .split(/[\\/]/)
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
}

async function writeAssetFiles(assets, assetOutDir) {
  if (!assetOutDir) {
    return;
  }

  for (const asset of assets) {
    if (!asset.bytes) {
      continue;
    }

    const assetPath = join(assetOutDir, safeRelativeAssetPath(asset.path));
    await mkdir(dirname(assetPath), { recursive: true });
    await writeFile(assetPath, asset.bytes);
  }
}

async function readDesignFile(filePath, options = {}) {
  const path = filePath instanceof URL ? filePath.pathname : String(filePath);
  if (path.endsWith('.sketch') || path.endsWith('.sketch.json')) {
    return readSketchDesign(filePath, options);
  }

  return readNormalizedDesign(filePath);
}

export async function inspectDesignFile(filePath) {
  const design = await readDesignFile(filePath);

  if (design.unsupported) {
    return {
      importer: design.importer.name,
      sourceFile: design.sourceFile,
      pages: [],
      layerCount: 0,
      assetCount: 0,
      diagnostics: design.diagnostics
    };
  }

  return {
    importer: design.importer.name,
    sourceFile: design.sourceFile,
    pages: design.pages ?? [
      {
        id: design.page.id,
        name: design.page.name,
        width: design.canvas.width,
        height: design.canvas.height
      }
    ],
    layerCount: design.layerCount,
    assetCount: design.assets.length,
    diagnostics: design.diagnostics
  };
}

export async function parseDesignFile(filePath, options = {}) {
  return readDesignFile(filePath, options);
}

export async function createSemanticTaggingRequestFromDesign(filePath, options = {}) {
  const design = await readDesignFile(filePath, options);
  if (design.unsupported) {
    throw new Error(design.diagnostics[0].message);
  }
  const metadata = buildMetadata(design);
  const layoutTree = toLayoutNode(design.root);
  const request = createSemanticTaggingRequest({ metadata, layoutTree }, options.semanticTaggingOptions ?? {});
  return {
    preBinding: true,
    metadata,
    request,
    diagnostics: [...(design.diagnostics ?? [])]
  };
}

async function semanticPatchBeforeResourceBinding(metadata, layoutTree, options = {}) {
  if (options.semanticPatch) {
    return options.semanticPatch;
  }
  if (typeof options.semanticModelProvider?.completeJson !== 'function') {
    return null;
  }
  const request = createSemanticTaggingRequest({ metadata, layoutTree });
  return options.semanticModelProvider.completeJson({
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    system: 'Return only valid PixelRosetta semantic tag patch JSON. Do not mutate immutable facts.',
    request,
    responseSchema: { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION }
  });
}

async function applySemanticPatchBeforeResourceBinding(metadata, layoutTree, options, diagnostics) {
  const semanticPatch = await semanticPatchBeforeResourceBinding(metadata, layoutTree, options);
  if (!semanticPatch) {
    return { layoutTree, semanticTagging: null };
  }
  const semanticBaseSpec = { metadata, layoutTree };
  const request = createSemanticTaggingRequest(semanticBaseSpec);
  const validation = validateSemanticTaggingPatch(request, semanticPatch);
  diagnostics.push(...validation.diagnostics);
  const taggedSpec = applySemanticTagsToPageSpec(semanticBaseSpec, validation.acceptedTags);
  return {
    layoutTree: taggedSpec.layoutTree,
    semanticTagging: {
      ...taggedSpec.semanticTagging,
      requestCandidateCount: request.candidates.length,
      diagnosticCount: validation.diagnostics.length
    }
  };
}

function productionFactFields(design, options) {
  if (!design.sketchSource) return { diagnostics: [createProductionDiagnostic({ code:'production.fact.rawSourceUnavailable', severity:'block', owner:'importer', retryable:false, message:'Production Fact Ledger requires retained raw Sketch source.', sourceLayerIds:[], evidenceRefs:[], remediation:{ action:'use-supported-sketch-version', requiredInputs:['bounded Sketch archive'] } })] };
  const artboardIds = options.artboardIds ?? (options.artboardId ? [options.artboardId] : [design.page?.artboardId].filter(Boolean));
  const factLedger = buildSketchFactLedger({ design, evidenceValidation:options.nativeEvidenceValidation ?? null, selection:{ artboardIds } });
  const validation = validateSketchFactLedger(factLedger,{ design });
  return { factLedger, capabilities:capabilitiesFromFactLedger(factLedger,{ adapter:options.adapter, profile:options.profile }), unsupportedSketchFacts:factLedger.facts.filter((fact)=>fact.status==='unsupported').map((fact)=>({ sourceLayerIds:[...fact.sourceLayerIds], sourceKind:fact.sourceKind, category:fact.category, reason:`Unsupported ledger fact ${fact.id}.`, productionImpact:fact.productionImpact, evidenceRefs:[...fact.evidenceRefs] })), diagnostics:[...(design.compatibility?.diagnostics ?? []),...validation.diagnostics] };
}

export async function exportPageSpec(filePath, options = {}) {
  // v1 EN: Page Spec is the stable factual contract consumed by previews, MCP tools, and generators.
  // v1 中文：Page Spec 是预览、MCP 工具和代码生成器共同消费的稳定事实协议。
  const design = await readDesignFile(filePath, options);
  if (design.unsupported) {
    throw new Error(design.diagnostics[0].message);
  }
  const diagnostics = [...(design.diagnostics ?? [])];
  const config = options.config ?? {};
  const threshold = confidenceThreshold(config, options.confidenceThreshold ?? 0.5);
  const metadata = buildMetadata(design);
  let layoutTree = toLayoutNode(design.root);
  const semanticResult = await applySemanticPatchBeforeResourceBinding(
    metadata,
    layoutTree,
    options,
    diagnostics
  );
  layoutTree = semanticResult.layoutTree;
  const vectorRasterizer = options.vectorRasterizer ?? await loadDefaultVectorRasterizer();
  const resourceBindings = await bindResourceAssets(layoutTree, design.resourceRoots, design.assets, {
    vectorRasterizer,
    designExportProvider: options.designExportProvider,
    diagnostics,
    maxGeneratedVectorAssets: options.maxGeneratedVectorAssets,
    maxVectorRasterDimension: options.maxVectorRasterDimension,
    maxDesignExportDimension: options.maxDesignExportDimension
  });
  await rasterizePageVectorAssets(layoutTree, design.assets, {
    assetOutDir: options.assetOutDir,
    vectorRasterizer,
    designExportProvider: options.designExportProvider,
    diagnostics,
    maxGeneratedVectorAssets: options.maxGeneratedVectorAssets,
    maxVectorRasterDimension: options.maxVectorRasterDimension,
    maxDesignExportDimension: options.maxDesignExportDimension
  });
  appendVectorRasterFallbackDiagnostics(diagnostics, design.assets);
  await writeAssetFiles(design.assets, options.assetOutDir);

  const pageSpec = {
    schemaVersion: '1.0.0',
    metadata,
    capabilities: buildCapabilities(options),
    tokens: extractTokens(design.root),
    layoutTree: options.compactLayoutTree === true
      ? compactLayoutNode(layoutTree, { keepRoot: true })
      : layoutTree,
    componentTree: toComponentNode(design.root, diagnostics, config, threshold, true),
    assets: design.assets.map(publicAsset),
    resourceBindings,
    ...(semanticResult.semanticTagging ? { semanticTagging: semanticResult.semanticTagging } : {}),
    ...(design.unsupportedSketchFacts?.length > 0
      ? { unsupportedSketchFacts: design.unsupportedSketchFacts.map((fact) => ({ ...fact })) }
      : {}),
    diagnostics
  };
  if (!options.production) return pageSpec;
  const facts = productionFactFields(design, options);
  return { ...pageSpec, ...(facts.factLedger ? { factLedger:facts.factLedger, unsupportedSketchFacts:facts.unsupportedSketchFacts, capabilities:facts.capabilities } : {}), diagnostics:[...pageSpec.diagnostics,...facts.diagnostics] };
}

function selectionValue(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function selectionValues(...values) {
  return values
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .map(selectionValue)
    .filter(Boolean);
}

function pageMatchesBatchSelection(page, options = {}) {
  const pageId = selectionValue(options.pageId);
  const pageName = selectionValue(options.pageName);
  if (pageId && page.id !== pageId) {
    return false;
  }
  if (pageName && page.name !== pageName) {
    return false;
  }
  return true;
}

function artboardMatchesBatchSelection(artboard, options = {}) {
  const ids = selectionValues(options.artboardId, options.pageArtboardId, options.artboardIds, options.pageArtboardIds);
  const names = selectionValues(
    options.artboardName,
    options.pageArtboardName,
    options.artboardNames,
    options.pageArtboardNames
  );
  if (ids.length === 0 && names.length === 0) {
    return false;
  }
  return ids.includes(artboard.id) || names.includes(artboard.name);
}

function selectedBatchTargets(summary, options = {}) {
  const mode = selectionValue(options.artboardSelection) ?? 'all-pages';
  const explicitSelection = selectionValues(
    options.artboardId,
    options.pageArtboardId,
    options.artboardIds,
    options.pageArtboardIds,
    options.artboardName,
    options.pageArtboardName,
    options.artboardNames,
    options.pageArtboardNames
  );
  const targets = [];

  for (const page of summary.pages ?? []) {
    if (!pageMatchesBatchSelection(page, options)) {
      continue;
    }

    for (const artboard of page.artboards ?? []) {
      const explicitMatch = artboardMatchesBatchSelection(artboard, options);
      if (explicitSelection.length > 0 && !explicitMatch) {
        continue;
      }
      if (explicitSelection.length === 0 && mode !== 'all-artboards' && artboard.role === 'resource') {
        continue;
      }
      targets.push({
        pageId: page.id,
        pageName: page.name,
        artboardId: artboard.id,
        artboardName: artboard.name,
        artboardRole: artboard.role ?? 'page'
      });
    }
  }

  return targets;
}

const BATCH_TARGET_SELECTION_KEYS = [
  'pageId',
  'pageName',
  'artboardSelection',
  'artboardId',
  'pageArtboardId',
  'artboardIds',
  'pageArtboardIds',
  'artboardName',
  'pageArtboardName',
  'artboardNames',
  'pageArtboardNames'
];

function optionsForBatchTarget(options, target) {
  const targetOptions = { ...options };
  for (const key of BATCH_TARGET_SELECTION_KEYS) {
    delete targetOptions[key];
  }
  return {
    ...targetOptions,
    pageId: target.pageId,
    artboardId: target.artboardId
  };
}

export async function exportPageSpecBatch(filePath, options = {}) {
  const summary = await inspectDesignFile(filePath);
  if (summary.importer !== 'sketch') {
    const spec = await exportPageSpec(filePath, options);
    return {
      schemaVersion: 'pixelrosetta.page-spec-batch.v1',
      sourceFile: summary.sourceFile,
      selection: { artboardSelection: 'single' },
      items: [{
        pageId: spec.metadata.page?.id,
        pageName: spec.metadata.page?.name,
        artboardId: spec.metadata.page?.artboardId,
        artboardName: spec.metadata.page?.artboardName,
        artboardRole: spec.metadata.page?.artboardRole ?? 'page',
        spec
      }]
    };
  }

  const targets = selectedBatchTargets(summary, options);
  if (targets.length === 0) {
    throw new Error('No Sketch artboards matched the batch selection');
  }

  const items = [];
  for (const target of targets) {
    const spec = await exportPageSpec(filePath, optionsForBatchTarget(options, target));
    const exportedArtboardId = selectionValue(spec.metadata?.page?.artboardId);
    if (exportedArtboardId !== target.artboardId) {
      throw new Error(`Sketch batch target mismatch: requested ${target.artboardId}, exported ${exportedArtboardId ?? 'unknown'}`);
    }
    items.push({ ...target, spec });
  }

  return {
    schemaVersion: 'pixelrosetta.page-spec-batch.v1',
    sourceFile: summary.sourceFile,
    selection: {
      artboardSelection: selectionValue(options.artboardSelection) ?? 'all-pages'
    },
    items
  };
}
export { createNativeEvidenceProvider } from '../production/evidence/provider.js';
import { buildSketchFactLedger, capabilitiesFromFactLedger, validateSketchFactLedger } from '../production/facts/ledger.js';
import { createProductionDiagnostic } from '../production/diagnostics.js';
