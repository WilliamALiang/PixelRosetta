function asFiniteNumber(value) {
  return Number.isFinite(value) ? value : null;
}

function normalizeRect(rect) {
  if (!rect || typeof rect !== 'object') {
    return null;
  }

  const width = asFiniteNumber(rect.width);
  const height = asFiniteNumber(rect.height);
  if (!width || !height || width <= 0 || height <= 0) {
    return null;
  }

  return {
    x: asFiniteNumber(rect.x) ?? 0,
    y: asFiniteNumber(rect.y) ?? 0,
    width,
    height
  };
}

function normalizeTargetSize(targetGeometry) {
  const width = asFiniteNumber(targetGeometry?.width);
  const height = asFiniteNumber(targetGeometry?.height);
  if (!width || !height || width <= 0 || height <= 0) {
    return null;
  }

  return { width, height };
}

function hasBitmapSource(asset) {
  return Boolean(asset.path || asset.absolutePath || asset.bytes || asset.data);
}

function hasSharpProvider(provider) {
  return provider.available === true && (!provider.packageName || provider.packageName === 'sharp');
}

function collectBitmapOperations(asset, targetGeometry) {
  const operations = [];
  const cropRect = normalizeRect(asset.cropRect ?? asset.sourceRect ?? asset.sliceRect);
  const targetSize = normalizeTargetSize(targetGeometry);

  if (cropRect) {
    operations.push({
      type: 'crop',
      ...cropRect
    });
  }

  if ((asset.resize === true || asset.requiresResize === true) && targetSize) {
    operations.push({
      type: 'resize',
      ...targetSize
    });
  }

  if (asset.composite === true || (Array.isArray(asset.compositeLayers) && asset.compositeLayers.length > 0)) {
    operations.push({ type: 'composite' });
  }

  return operations;
}

export function planBitmapProcessing({ asset = {}, targetGeometry = {}, provider = {} } = {}) {
  const operations = collectBitmapOperations(asset, targetGeometry);

  if (!hasBitmapSource(asset)) {
    return {
      assetId: asset.id,
      action: 'use-original',
      provider: 'css-object-fit',
      reason: 'bitmap-source-missing',
      operations
    };
  }

  if (operations.length === 0) {
    return {
      assetId: asset.id,
      action: 'use-original',
      provider: 'css-object-fit',
      reason: 'css-object-fit-sufficient',
      operations
    };
  }

  if (!hasSharpProvider(provider)) {
    return {
      assetId: asset.id,
      action: 'use-original',
      provider: 'css-object-fit',
      reason: 'sharp-unavailable',
      operations
    };
  }

  return {
    assetId: asset.id,
    action: 'process-bitmap',
    provider: 'sharp',
    reason: 'sharp-available',
    operations
  };
}
