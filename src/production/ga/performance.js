export const GA_PERFORMANCE_SLOS = Object.freeze({
  evidenceValidation: { minInputBytes: 250 * 1024 ** 2, maxDurationMs: 30000 },
  factLedger: { minLayerCount: 10000, maxDurationMs: 120000 },
  vueCompilation: { minLayerCount: 2000, minArtboardCount: 1, maxDurationMs: 60000 },
  gateSuite: { viewportCount: 5, maxDurationMs: 180000 },
  peakRss: { minLayerCount: 10000, maxBytes: 2 * 1024 ** 3 },
  resume: { maxDurationMs: 10000 }
});
export function evaluateGaPerformance(m) {
  const diagnostics = [];
  const fail = (condition, code) => { if (condition) diagnostics.push({ code, severity: 'block' }); };
  fail(m?.correctnessOutcome?.status !== 'pass', 'production.ga.performance.correctnessBlocked');
  fail(m?.evidenceValidation?.inputBytes < GA_PERFORMANCE_SLOS.evidenceValidation.minInputBytes || m?.evidenceValidation?.durationMs > 30000, 'production.ga.performance.evidenceValidation');
  fail(m?.factLedger?.layerCount < 10000 || m?.factLedger?.durationMs > 120000, 'production.ga.performance.factLedger');
  fail(m?.vueCompilation?.layerCount < 2000 || m?.vueCompilation?.artboardCount < 1 || m?.vueCompilation?.durationMs > 60000, 'production.ga.performance.vueCompilation');
  fail(m?.gateSuite?.viewportCount !== 5 || m?.gateSuite?.measurementBoundary !== 'after-browser-startup' || m?.gateSuite?.durationMs > 180000, 'production.ga.performance.gateSuite');
  fail(m?.peakRss?.layerCount < 10000 || m?.peakRss?.bytes > 2 * 1024 ** 3, 'production.ga.performance.peakRss');
  fail(m?.resume?.receiptStatus !== 'pass' || !/^sha256:[0-9a-f]{64}$/.test(m?.resume?.receiptSha256 ?? '') || m?.resume?.durationMs > 10000, 'production.ga.performance.resume');
  return { schemaVersion: 'pixelrosetta.production-performance-report.v1', status: diagnostics.length ? 'blocked' : 'pass', correctnessStatus: 'unchanged', correctnessOutcome: m?.correctnessOutcome, slos: GA_PERFORMANCE_SLOS, measurements: m, diagnostics };
}
