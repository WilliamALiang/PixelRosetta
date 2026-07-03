import { stat } from 'node:fs/promises';

import { qualityDiagnostic } from './schema.js';

function missingVisualEvidence(pageSpec) {
  if (pageSpec?.layoutTree || pageSpec?.tokens) {
    return ['pageSpec.layoutTree', 'pageSpec.tokens'];
  }
  return ['visual.evidenceMissing'];
}

async function screenshotExists(filePath) {
  if (!filePath) {
    return false;
  }
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
  }
}

export async function evaluateVisualQuality(evidence = {}) {
  const diagnostics = [];
  const expectedScreenshotExists = await screenshotExists(evidence.expectedScreenshot);
  const actualScreenshotExists = await screenshotExists(evidence.actualScreenshot);

  if (!expectedScreenshotExists || !actualScreenshotExists) {
    diagnostics.push(qualityDiagnostic(
      'quality.visual.screenshotMissing',
      'warn',
      'Expected and actual screenshots were not both available; visual score is degraded',
      {
        expectedScreenshot: expectedScreenshotExists ? evidence.expectedScreenshot : null,
        actualScreenshot: actualScreenshotExists ? evidence.actualScreenshot : null
      }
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
