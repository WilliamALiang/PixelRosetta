import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { createDomFidelityReport, renderFlatDebugPreview, renderHtmlPreview } from './html-preview.js';

export const RESOURCE_BINDINGS_REPORT_SCHEMA_VERSION = 'pixelrosetta.resource-bindings-report.v1';

function countBindings(bindings, decision) {
  return bindings.filter((binding) => binding.decision === decision).length;
}

function countByStatus(items = []) {
  return items.reduce((counts, item) => {
    counts[item.status] = (counts[item.status] ?? 0) + 1;
    return counts;
  }, {});
}

function uniqueCategories(diagnostics = [], status) {
  return [...new Set(
    diagnostics
      .filter((diagnostic) => diagnostic.status === status)
      .map((diagnostic) => diagnostic.category)
      .filter(Boolean)
  )].sort();
}

export function summarizeDomFidelityReport(report) {
  const diagnostics = report.diagnostics ?? [];
  return {
    totalDiagnostics: diagnostics.length,
    unsupportedDiagnostics: diagnostics.filter((diagnostic) => diagnostic.status === 'unsupported').length,
    approximateDiagnostics: diagnostics.filter((diagnostic) => diagnostic.status === 'approximate').length,
    unsupportedCategories: uniqueCategories(diagnostics, 'unsupported'),
    approximateCategories: uniqueCategories(diagnostics, 'approximate'),
    coverageStatusCounts: countByStatus(report.coverage ?? []),
    diagnosticStatusCounts: countByStatus(diagnostics)
  };
}

export function createResourceBindingsReport(spec) {
  const bindings = spec.resourceBindings ?? [];
  return {
    schemaVersion: RESOURCE_BINDINGS_REPORT_SCHEMA_VERSION,
    summary: {
      total: bindings.length,
      useAsset: countBindings(bindings, 'use-asset'),
      generatedAssets: bindings.filter((binding) => binding.generated === true).length,
      nativeExports: bindings.filter((binding) => binding.nativeExport === true).length,
      unavailable: countBindings(bindings, 'unavailable'),
      renderVector: countBindings(bindings, 'render-vector'),
      renderStructured: countBindings(bindings, 'render-structured'),
      ignoredEmpty: countBindings(bindings, 'ignore-empty'),
      coveredByAncestorAsset: countBindings(bindings, 'covered-by-ancestor-asset'),
      componentLibraryMatches: countBindings(bindings, 'component-library')
    },
    bindings
  };
}

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export async function writePreviewArtifacts(spec, outDir, {
  includeDebugFlatPreview = false,
  names = {}
} = {}) {
  await mkdir(outDir, { recursive: true });

  const previewPath = join(outDir, names.preview ?? 'preview.html');
  const domFidelityReportPath = join(outDir, names.domFidelityReport ?? 'dom-fidelity-report.json');
  const resourceBindingsReportPath = join(outDir, names.resourceBindingsReport ?? 'resource-bindings-report.json');
  const domFidelityReport = createDomFidelityReport(spec);
  const fidelityDiagnostics = domFidelityReport.diagnostics ?? [];
  const fidelitySummary = summarizeDomFidelityReport(domFidelityReport);

  await writeFile(previewPath, renderHtmlPreview(spec), 'utf8');
  await writeJsonArtifact(domFidelityReportPath, domFidelityReport);
  await writeJsonArtifact(resourceBindingsReportPath, createResourceBindingsReport(spec));

  if (!includeDebugFlatPreview) {
    return {
      previewPath,
      previewMode: 'structured',
      domFidelityReportPath,
      resourceBindingsReportPath,
      fidelitySummary,
      fidelityDiagnostics
    };
  }

  const debugFlatPreviewPath = join(outDir, names.debugFlatPreview ?? 'debug-flat-preview.html');
  await writeFile(debugFlatPreviewPath, renderFlatDebugPreview(spec), 'utf8');

  return {
    previewPath,
    previewMode: 'structured',
    debugFlatPreviewPath,
    debugFlatPreviewMode: 'debug-flat',
    domFidelityReportPath,
    resourceBindingsReportPath,
    fidelitySummary,
    fidelityDiagnostics
  };
}
