const FONTKIT_PACKAGE = 'fontkit';

function hasRequiredSketchTextAttributes(text) {
  return Boolean(text?.fontFamily) && Number.isFinite(text.fontSize) && Number.isFinite(text.lineHeight);
}

function hasFontkitProvider(provider) {
  return provider?.available === true && provider.packageName === FONTKIT_PACKAGE;
}

export function resolveTextMetrics({ text = {}, provider = {} } = {}) {
  if (!hasRequiredSketchTextAttributes(text)) {
    return {
      provider: 'sketch-css',
      fontFamily: text.fontFamily ?? null,
      fontSize: Number.isFinite(text.fontSize) ? text.fontSize : null,
      lineHeight: Number.isFinite(text.lineHeight) ? text.lineHeight : null,
      reason: 'sketch-text-attributes-missing'
    };
  }

  const metricProvider = hasFontkitProvider(provider) ? 'fontkit' : 'sketch-css';
  return {
    provider: metricProvider,
    fontFamily: text.fontFamily,
    fontSize: text.fontSize,
    lineHeight: text.lineHeight,
    reason: metricProvider === 'fontkit' ? 'fontkit-available' : 'fontkit-unavailable'
  };
}
