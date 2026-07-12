const HASH = /^sha256:[0-9a-f]{64}$/;
export function evaluateProductionE2e({ localNative, portable } = {}) {
  const diagnostics = []; const block = (condition, code) => { if (condition) diagnostics.push({ code, severity: 'block' }); };
  for (const receipt of [localNative, portable]) block(receipt?.status !== 'pass' || receipt?.publicApi !== 'deliverUiPackage' || !HASH.test(receipt?.packageHash ?? '') || !HASH.test(receipt?.integrationHash ?? ''), 'production.ga.e2e.publicReceiptInvalid');
  block(localNative?.mode !== 'local-native', 'production.ga.e2e.localNativeMissing');
  block(portable?.mode !== 'portable-evidence-pack' || portable?.nativeRendererAvailable !== false || portable?.sketchProcessObserved !== false || portable?.sketchPathObserved !== false, 'production.ga.e2e.portableIsolationInvalid');
  block(localNative?.normalizedDeliveryIdentity !== portable?.normalizedDeliveryIdentity, 'production.ga.e2e.deliveryIdentityMismatch');
  block(!HASH.test(localNative?.visualArtifactHash ?? '') || !HASH.test(portable?.visualArtifactHash ?? '') || localNative?.visualArtifactHash === portable?.visualArtifactHash, 'production.ga.e2e.visualEvidenceNotIndependent');
  return { schemaVersion: 'pixelrosetta.production-e2e-report.v1', status: diagnostics.length ? 'blocked' : 'pass', uiPackageStatus: localNative?.status === 'pass' && portable?.status === 'pass' ? 'pass' : 'blocked', integrationStatus: diagnostics.length ? 'blocked' : 'pass', independentVisualEvidence: !diagnostics.some((item) => item.code === 'production.ga.e2e.visualEvidenceNotIndependent'), containsFullApplication: false, diagnostics };
}
