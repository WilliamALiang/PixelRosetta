export const OPTIONAL_FIDELITY_PROVIDER_PACKAGES = {
  sketchSchema: '@sketch-hq/sketch-file-format',
  spatialIndex: 'rbush',
  bitmapProcessor: 'sharp',
  vectorRasterizer: '@resvg/resvg-js',
  fontMetrics: 'fontkit',
  pixelDiff: 'pixelmatch',
  perceptualDiff: 'ssim.js',
  reviewDiff: 'resemblejs',
  vectorGeometry: 'paper',
  layoutEngine: 'yoga-layout',
  computerVision: 'image-js'
};

export function optionalFidelityCapabilities() {
  return Object.fromEntries(
    Object.entries(OPTIONAL_FIDELITY_PROVIDER_PACKAGES).map(([name, packageName]) => [
      name,
      { available: false, packageName }
    ])
  );
}
