import { readNormalizedDesign } from '../importers/normalized.js';
import { readSketchDesign } from '../importers/sketch.js';
import { heuristicCandidates, htmlAdapterCandidates } from '../mapping/html-adapter.js';
import { confidenceThreshold, projectRuleCandidates } from '../mapping/rules.js';

function colorTokenId(value) {
  return `color-${value.replace('#', '').toLowerCase()}`;
}

function collectColorTokens(node, tokens = [], seen = new Set()) {
  for (const color of node.styles?.fills ?? []) {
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

function toLayoutNode(node) {
  return {
    id: `layout-${node.sourceId}`,
    sourceLayerIds: [node.sourceId],
    type: node.type,
    name: node.name,
    geometry: node.geometry,
    zIndex: node.zIndex,
    visible: node.visible,
    opacity: node.opacity,
    styles: node.styles,
    children: node.children.map(toLayoutNode)
  };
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
  } else if (node.type !== 'frame') {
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

async function readDesignFile(filePath) {
  const path = filePath instanceof URL ? filePath.pathname : String(filePath);
  if (path.endsWith('.sketch') || path.endsWith('.sketch.json')) {
    return readSketchDesign(filePath);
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
    pages: [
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

export async function parseDesignFile(filePath) {
  return readDesignFile(filePath);
}

export async function exportPageSpec(filePath, options = {}) {
  const design = await readDesignFile(filePath);
  if (design.unsupported) {
    throw new Error(design.diagnostics[0].message);
  }
  const diagnostics = [];
  const config = options.config ?? {};
  const threshold = confidenceThreshold(config, options.confidenceThreshold ?? 0.5);

  return {
    schemaVersion: '1.0.0',
    metadata: buildMetadata(design),
    capabilities: buildCapabilities(options),
    tokens: {
      colors: collectColorTokens(design.root),
      typography: [],
      spacing: [],
      radii: [],
      shadows: [],
      borders: [],
      opacity: []
    },
    layoutTree: toLayoutNode(design.root),
    componentTree: toComponentNode(design.root, diagnostics, config, threshold, true),
    assets: design.assets,
    diagnostics
  };
}
