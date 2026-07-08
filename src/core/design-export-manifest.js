import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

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

function paethPredictor(left, up, upperLeft) {
  const predictor = left + up - upperLeft;
  const leftDistance = Math.abs(predictor - left);
  const upDistance = Math.abs(predictor - up);
  const upperLeftDistance = Math.abs(predictor - upperLeft);

  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) {
    return left;
  }
  return upDistance <= upperLeftDistance ? up : upperLeft;
}

function unfilterScanline(filter, row, previous, bytesPerPixel) {
  const output = Buffer.alloc(row.length);
  for (let index = 0; index < row.length; index += 1) {
    const left = index >= bytesPerPixel ? output[index - bytesPerPixel] : 0;
    const up = previous[index] ?? 0;
    const upperLeft = index >= bytesPerPixel ? previous[index - bytesPerPixel] ?? 0 : 0;
    let predicted = 0;

    if (filter === 1) {
      predicted = left;
    } else if (filter === 2) {
      predicted = up;
    } else if (filter === 3) {
      predicted = Math.floor((left + up) / 2);
    } else if (filter === 4) {
      predicted = paethPredictor(left, up, upperLeft);
    } else if (filter !== 0) {
      return null;
    }

    output[index] = (row[index] + predicted) & 0xff;
  }
  return output;
}

export function pngHasVisiblePixels(bytes) {
  if (!Buffer.isBuffer(bytes) || !pngIntrinsicSize(bytes)) {
    return true;
  }

  try {
    let offset = 8;
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    const idatChunks = [];

    while (offset < bytes.length) {
      const length = bytes.readUInt32BE(offset);
      const type = bytes.subarray(offset + 4, offset + 8).toString('ascii');
      const data = bytes.subarray(offset + 8, offset + 8 + length);
      offset += 12 + length;

      if (type === 'IHDR') {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
        bitDepth = data[8];
        colorType = data[9];
        interlace = data[12];
      } else if (type === 'IDAT') {
        idatChunks.push(data);
      } else if (type === 'IEND') {
        break;
      }
    }

    if (width <= 0 || height <= 0) {
      return false;
    }
    if (bitDepth !== 8 || interlace !== 0) {
      return true;
    }
    if (![4, 6].includes(colorType)) {
      return true;
    }

    const bytesPerPixel = colorType === 6 ? 4 : 2;
    const alphaOffset = colorType === 6 ? 3 : 1;
    const rowLength = width * bytesPerPixel;
    const inflated = inflateSync(Buffer.concat(idatChunks));
    let inputOffset = 0;
    let previous = Buffer.alloc(rowLength);

    for (let y = 0; y < height; y += 1) {
      const filter = inflated[inputOffset];
      inputOffset += 1;
      const row = inflated.subarray(inputOffset, inputOffset + rowLength);
      inputOffset += rowLength;
      const unfiltered = unfilterScanline(filter, row, previous, bytesPerPixel);
      if (!unfiltered) {
        return true;
      }
      previous = unfiltered;

      for (let x = 0; x < width; x += 1) {
        if (unfiltered[x * bytesPerPixel + alphaOffset] > 0) {
          return true;
        }
      }
    }

    return false;
  } catch {
    return true;
  }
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
