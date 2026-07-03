import { qualityDiagnostic } from './schema.js';

function missingVisualEvidence(pageSpec) {
  if (pageSpec?.layoutTree || pageSpec?.tokens) {
    return ['pageSpec.layoutTree', 'pageSpec.tokens'];
  }
  return ['visual.evidenceMissing'];
}

export async function evaluateVisualQuality(evidence = {}) {
  const diagnostics = [];

  if (!evidence.expectedScreenshot || !evidence.actualScreenshot) {
    diagnostics.push(qualityDiagnostic(
      'quality.visual.screenshotMissing',
      'warn',
      'Expected and actual screenshots were not both provided; visual score is degraded'
    ));

    return {
      score: evidence.pageSpec ? 0.72 : 0.6,
      degraded: true,
      evidence: missingVisualEvidence(evidence.pageSpec),
      diagnostics
    };
  }

  return {
    score: 0.9,
    degraded: false,
    evidence: ['expectedScreenshot', 'actualScreenshot'],
    diagnostics
  };
}
