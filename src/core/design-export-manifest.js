import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';

export const DESIGN_EXPORT_MANIFEST_SCHEMA_VERSION = 'pixelrosetta.design-export-manifest.v1';

function normalizeManifestAsset(asset = {}, manifestDir) {
  const assetPath = asset.path ?? asset.file ?? asset.pngPath;
  if (!assetPath) {
    return null;
  }
  return {
    ...asset,
    path: isAbsolute(assetPath) ? assetPath : resolve(manifestDir, assetPath)
  };
}

function assetMatchesInput(asset, input) {
  if (asset.pageLayerId && asset.pageLayerId !== input.pageLayerId) {
    return false;
  }
  if (asset.resourceLayerId && asset.resourceLayerId !== input.resourceLayerId) {
    return false;
  }
  if (asset.layerId && asset.layerId !== input.layerId) {
    return false;
  }
  if (asset.sourceLayerIds) {
    const expected = Array.isArray(asset.sourceLayerIds) ? asset.sourceLayerIds : [asset.sourceLayerIds];
    const actual = input.sourceLayerIds ?? [];
    return expected.every((sourceLayerId) => actual.includes(sourceLayerId));
  }
  return Boolean(asset.pageLayerId || asset.resourceLayerId || asset.layerId);
}

function matchScore(asset) {
  return [
    asset.pageLayerId,
    asset.resourceLayerId,
    asset.layerId,
    ...(Array.isArray(asset.sourceLayerIds) ? asset.sourceLayerIds : [])
  ].filter(Boolean).length;
}

function findManifestAsset(assets, input) {
  return assets
    .filter((asset) => assetMatchesInput(asset, input))
    .sort((left, right) => matchScore(right) - matchScore(left))[0] ?? null;
}

export function pngIntrinsicSize(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24) {
    return null;
  }
  const signature = '89504e470d0a1a0a';
  if (bytes.subarray(0, 8).toString('hex') !== signature || bytes.subarray(12, 16).toString('ascii') !== 'IHDR') {
    return null;
  }
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20)
  };
}

export async function loadDesignExportManifestProvider(manifestPath) {
  if (!manifestPath) {
    return null;
  }
  const manifestDir = dirname(resolve(manifestPath));
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const assets = (manifest.assets ?? manifest.exports ?? [])
    .map((asset) => normalizeManifestAsset(asset, manifestDir))
    .filter(Boolean);

  return {
    available: true,
    packageName: manifest.provider ?? manifest.packageName ?? 'design-export-manifest',
    manifestPath,
    async exportLayer(input) {
      const asset = findManifestAsset(assets, input);
      if (!asset) {
        return null;
      }
      const bytes = await readFile(asset.path);
      return {
        bytes,
        contentType: asset.contentType ?? 'image/png',
        intrinsicSize: pngIntrinsicSize(bytes),
        scale: Number.isFinite(Number(asset.scale)) ? Number(asset.scale) : 1,
        manifestPath,
        assetPath: asset.path
      };
    }
  };
}
