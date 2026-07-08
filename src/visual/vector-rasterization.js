const RESVG_PACKAGE = '@resvg/resvg-js';

function hasResvgProvider(provider) {
  return provider?.available === true && provider.packageName === RESVG_PACKAGE;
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
