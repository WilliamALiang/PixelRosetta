import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { prepareArtifactOutDir, readJsonArtifact } from '../artifacts.js';
import { escapeHtml } from '../shared.js';

export const REVIEW_REPORT_SCHEMA_VERSION = 'pixelrosetta.review-report.v1';

function diagnostic(code, severity, message, details = {}) {
  return { code, severity, message, ...details };
}

async function readOptionalArtifact(filePath, role, diagnostics) {
  if (!filePath) {
    diagnostics.push(diagnostic('review.inputMissing', 'warning', `${role} artifact was not provided`, { role }));
    return { status: 'missing', artifact: null, path: null };
  }
  try {
    const artifact = await readJsonArtifact(filePath, role, { mustExist: false });
    if (!artifact) {
      diagnostics.push(diagnostic('review.inputMissing', 'warning', `${role} artifact was not found`, {
        role,
        path: filePath
      }));
      return { status: 'missing', artifact: null, path: filePath };
    }
    return { status: 'ready', artifact, path: filePath };
  } catch (error) {
    diagnostics.push(diagnostic('review.inputInvalid', 'warning', error.message, { role, path: filePath }));
    return { status: 'invalid', artifact: null, path: filePath };
  }
}

function summarizeHandoff(input) {
  const workflow = input.artifact?.workflowSummary ?? {};
  return {
    status: input.status,
    handoffStatus: input.artifact?.status ?? null,
    safeNextSteps: Array.isArray(workflow.safeNextSteps) ? workflow.safeNextSteps : [],
    componentLibraries: Array.isArray(workflow.componentLibraries?.examples)
      ? workflow.componentLibraries.examples
      : []
  };
}

function summarizeQuality(input) {
  const artifact = input.artifact ?? {};
  return {
    status: input.status,
    qualityStatus: artifact.status ?? null,
    score: typeof artifact.score === 'number' ? artifact.score : null,
    threshold: typeof artifact.threshold === 'number' ? artifact.threshold : null,
    diagnostics: Array.isArray(artifact.diagnostics) ? artifact.diagnostics : []
  };
}

function summarizeComponentMap(input) {
  const entries = Array.isArray(input.artifact?.entries) ? input.artifact.entries : [];
  const libraries = [...new Set(entries.map((entry) => entry.binding?.library).filter(Boolean))].sort();
  return {
    status: input.status,
    entryCount: entries.length,
    libraries,
    components: entries.map((entry) => ({
      library: entry.binding?.library ?? null,
      component: entry.binding?.component ?? null
    })).filter((entry) => entry.library || entry.component)
  };
}

function normalizeResponsiveLayoutArtifact(artifact) {
  if (!artifact) return null;
  if (artifact.responsiveLayout) return artifact.responsiveLayout;
  if (artifact.schemaVersion === 'pixelrosetta.responsive-layout.v1') return artifact;
  return null;
}

function summarizeResponsiveLayout(input, diagnostics) {
  const layout = normalizeResponsiveLayoutArtifact(input.artifact);
  if (!layout && input.status === 'ready') {
    diagnostics.push(diagnostic(
      'review.responsiveLayoutMissing',
      'warning',
      'responsiveLayout artifact did not contain a responsive layout report'
    ));
  }
  return {
    status: layout ? 'ready' : input.status,
    strategy: layout?.root?.strategy ?? null,
    confidence: typeof layout?.root?.confidence === 'number' ? layout.root.confidence : null,
    summary: layout?.summary ?? null
  };
}

function listItems(items, renderItem) {
  if (!items.length) {
    return '<li class="muted">missing</li>';
  }
  return items.map(renderItem).join('\n');
}

function metricValue(value) {
  return value == null ? 'missing' : String(value);
}

function renderHtml(sections, diagnostics) {
  const quality = sections.quality;
  const handoff = sections.handoff;
  const componentMap = sections.componentMap;
  const responsiveLayout = sections.responsiveLayout;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>PixelRosetta Review Report</title>
  <style>
    body { color: #1f2937; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 32px; }
    h1 { font-size: 24px; margin: 0 0 24px; }
    h2 { font-size: 16px; margin: 24px 0 8px; }
    section { border-top: 1px solid #d1d5db; padding-top: 16px; }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; }
    dt { color: #4b5563; font-weight: 600; }
    dd { margin: 0; }
    code { background: #f3f4f6; border-radius: 4px; padding: 1px 4px; }
    .muted { color: #6b7280; }
  </style>
</head>
<body>
  <h1>PixelRosetta Review Report</h1>
  <section>
    <h2>Quality</h2>
    <dl>
      <dt>Quality status</dt><dd>${escapeHtml(metricValue(quality.qualityStatus))}</dd>
      <dt>Score</dt><dd>${escapeHtml(metricValue(quality.score))}</dd>
      <dt>Threshold</dt><dd>${escapeHtml(metricValue(quality.threshold))}</dd>
    </dl>
    <ul>
${listItems(quality.diagnostics, (entry) => `      <li><code>${escapeHtml(entry.code)}</code> ${escapeHtml(entry.message)}</li>`)}
    </ul>
  </section>
  <section>
    <h2>Component Libraries</h2>
    <ul>
${listItems([...new Set([...handoff.componentLibraries, ...componentMap.libraries])].sort(), (library) => `      <li>${escapeHtml(library)}</li>`)}
    </ul>
  </section>
  <section>
    <h2>Responsive Layout</h2>
    <dl>
      <dt>Strategy</dt><dd>${escapeHtml(metricValue(responsiveLayout.strategy))}</dd>
      <dt>Confidence</dt><dd>${escapeHtml(metricValue(responsiveLayout.confidence))}</dd>
      <dt>Absolute nodes</dt><dd>${escapeHtml(metricValue(responsiveLayout.summary?.absoluteCount))}</dd>
    </dl>
  </section>
  <section>
    <h2>Safe Next Steps</h2>
    <ul>
${listItems(handoff.safeNextSteps, (step) => `      <li><code>${escapeHtml(step.id)}</code> ${escapeHtml(step.title ?? step.kind ?? '')}</li>`)}
    </ul>
  </section>
  <section>
    <h2>Review Diagnostics</h2>
    <ul>
${listItems(diagnostics, (entry) => `      <li><code>${escapeHtml(entry.code)}</code> ${escapeHtml(entry.message)}</li>`)}
    </ul>
  </section>
</body>
</html>
`;
}

export async function createReviewReport({
  outDir,
  handoffFile = null,
  qualityReportFile = null,
  componentMapFile = null,
  responsiveLayoutFile = null
} = {}) {
  if (!outDir) {
    throw new Error('createReviewReport requires outDir');
  }
  const resolvedOutDir = await prepareArtifactOutDir(outDir, 'outDir');
  const diagnostics = [];
  const [handoff, quality, componentMap, responsiveLayoutInput] = await Promise.all([
    readOptionalArtifact(handoffFile, 'handoff', diagnostics),
    readOptionalArtifact(qualityReportFile, 'quality-report', diagnostics),
    readOptionalArtifact(componentMapFile, 'component-map', diagnostics),
    readOptionalArtifact(responsiveLayoutFile, 'responsive-layout', diagnostics)
  ]);
  const sections = {
    handoff: summarizeHandoff(handoff),
    quality: summarizeQuality(quality),
    componentMap: summarizeComponentMap(componentMap),
    responsiveLayout: summarizeResponsiveLayout(responsiveLayoutInput, diagnostics)
  };
  const reportFile = join(resolvedOutDir, 'pixelrosetta.review.html');
  await writeFile(reportFile, renderHtml(sections, diagnostics), 'utf8');
  return {
    schemaVersion: REVIEW_REPORT_SCHEMA_VERSION,
    reportFile,
    sections,
    diagnostics
  };
}
