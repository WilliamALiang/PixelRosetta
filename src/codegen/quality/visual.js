import { readFile, stat } from 'node:fs/promises';

import { qualityDiagnostic } from './schema.js';
import { optionalFidelityCapabilities } from '../../visual/fidelity-providers.js';
import { planVisualSimilarity } from '../../visual/similarity-providers.js';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function missingVisualEvidence(pageSpec) {
  if (pageSpec?.layoutTree || pageSpec?.tokens) {
    return ['pageSpec.layoutTree', 'pageSpec.tokens'];
  }
  return ['visual.evidenceMissing'];
}

async function screenshotInfo(filePath) {
  if (!filePath) {
    return { exists: false, validPng: false };
  }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) {
      return { exists: false, validPng: false };
    }
    const content = await readFile(filePath);
    return {
      exists: true,
      validPng: content.length >= PNG_SIGNATURE.length &&
        PNG_SIGNATURE.every((byte, index) => content[index] === byte)
    };
  } catch {
    return { exists: false, validPng: false };
  }
}

function defaultSimilarityPlan() {
  const capabilities = optionalFidelityCapabilities();
  return planVisualSimilarity({
    pixelDiff: capabilities.pixelDiff,
    perceptualDiff: capabilities.perceptualDiff,
    reviewDiff: capabilities.reviewDiff
  });
}

export async function evaluateVisualQuality(evidence = {}) {
  const diagnostics = [];
  const similarity = defaultSimilarityPlan();
  if (evidence.visualEvidence) {
    const visualEvidence = evidence.visualEvidence;
    const baseEvidence = [`visualEvidence.status.${visualEvidence.status}`];
    if (visualEvidence.status === 'available') {
      const changedRatio = Number(visualEvidence.metrics?.changedRatio ?? 0);
      const threshold = Number(visualEvidence.metrics?.threshold ?? 0.01);
      return {
        score: Math.max(0, Math.min(1, 1 - Math.max(0, changedRatio - threshold))),
        degraded: false,
        evidence: [...baseEvidence, 'visualEvidence.metrics.changedRatio'],
        diagnostics: visualEvidence.diagnostics ?? [],
        similarity
      };
    }
    return {
      score: evidence.pageSpec ? 0.72 : 0.6,
      degraded: true,
      evidence: baseEvidence,
      diagnostics: visualEvidence.diagnostics ?? [],
      similarity
    };
  }
  const expectedScreenshot = await screenshotInfo(evidence.expectedScreenshot);
  const actualScreenshot = await screenshotInfo(evidence.actualScreenshot);

  if (!expectedScreenshot.exists || !actualScreenshot.exists) {
    diagnostics.push(qualityDiagnostic(
      'quality.visual.screenshotMissing',
      'warn',
      'Expected and actual screenshots were not both available; visual score is degraded',
      {
        expectedScreenshot: expectedScreenshot.exists ? evidence.expectedScreenshot : null,
        actualScreenshot: actualScreenshot.exists ? evidence.actualScreenshot : null
      }
    ));

    return {
      score: evidence.pageSpec ? 0.72 : 0.6,
      degraded: true,
      evidence: missingVisualEvidence(evidence.pageSpec),
      diagnostics,
      similarity
    };
  }

  if (!expectedScreenshot.validPng || !actualScreenshot.validPng) {
    diagnostics.push(qualityDiagnostic(
      'quality.visual.screenshotInvalid',
      'warn',
      'Expected and actual screenshots must be PNG files; visual score is degraded',
      {
        expectedScreenshot: expectedScreenshot.validPng ? evidence.expectedScreenshot : null,
        actualScreenshot: actualScreenshot.validPng ? evidence.actualScreenshot : null
      }
    ));

    return {
      score: evidence.pageSpec ? 0.72 : 0.6,
      degraded: true,
      evidence: missingVisualEvidence(evidence.pageSpec),
      diagnostics,
      similarity
    };
  }

  return {
    score: 0.9,
    degraded: false,
    evidence: ['expectedScreenshot', 'actualScreenshot'],
    diagnostics,
    similarity
  };
}
