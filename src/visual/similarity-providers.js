const EXPECTED_VISUAL_SIMILARITY_PROVIDERS = {
  pixelDiff: 'pixelmatch',
  perceptualDiff: 'ssim.js',
  reviewDiff: 'resemblejs'
};

export function planVisualSimilarity(providers = {}) {
  const metrics = [];
  const diagnostics = [];

  for (const [key, expectedProvider] of Object.entries(EXPECTED_VISUAL_SIMILARITY_PROVIDERS)) {
    const provider = providers[key] ?? {};
    if (provider.available === true && provider.packageName === expectedProvider) {
      metrics.push({ key, provider: expectedProvider });
      continue;
    }

    if (provider.available === true && provider.packageName !== expectedProvider) {
      diagnostics.push({
        key,
        provider: provider.packageName ?? null,
        expectedProvider,
        reason: 'provider-mismatch'
      });
      continue;
    }

    diagnostics.push({
      key,
      provider: provider.packageName ?? expectedProvider,
      reason: 'provider-unavailable'
    });
  }

  return { metrics, diagnostics };
}
