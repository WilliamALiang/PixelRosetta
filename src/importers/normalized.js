import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const NORMALIZED_IMPORTER = {
  name: 'normalized-json',
  version: '1.0.0'
};

export function toFilePath(filePath) {
  return filePath instanceof URL ? fileURLToPath(filePath) : String(filePath);
}

function normalizeNode(node, index = 0) {
  return {
    sourceId: node.sourceId,
    type: node.type,
    name: node.name ?? node.sourceId,
    geometry: node.geometry,
    text: node.text,
    shape: node.shape,
    path: node.path,
    roleHint: node.roleHint,
    semanticTag: node.semanticTag,
    styles: node.styles ?? {},
    asset: node.asset,
    zIndex: node.zIndex ?? index,
    visible: node.visible ?? true,
    opacity: node.opacity ?? 1,
    mask: node.mask === true,
    children: (node.children ?? []).map((child, childIndex) => normalizeNode(child, childIndex))
  };
}

function countLayers(node) {
  return 1 + (node.children ?? []).reduce((total, child) => total + countLayers(child), 0);
}

function collectAssets(node, assets = []) {
  if (node.asset) {
    assets.push({
      id: node.asset.id,
      type: node.asset.type ?? 'image',
      path: node.asset.path,
      width: node.geometry.width,
      height: node.geometry.height,
      hash: node.asset.hash,
      sourceLayerIds: [node.sourceId]
    });
  }

  for (const child of node.children ?? []) {
    collectAssets(child, assets);
  }

  return assets;
}

export async function readNormalizedDesign(filePath) {
  const absolutePath = toFilePath(filePath);
  const raw = await readFile(absolutePath, 'utf8');
  const parsed = JSON.parse(raw);
  const root = normalizeNode(parsed.root);
  const assets = collectAssets(root);

  return {
    schemaVersion: parsed.schemaVersion,
    sourceFile: absolutePath,
    source: parsed.source,
    importer: NORMALIZED_IMPORTER,
    page: parsed.page,
    canvas: parsed.canvas,
    root,
    layerCount: countLayers(root),
    assets,
    diagnostics: []
  };
}
