import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { DESIGN_EXPORT_MANIFEST_SCHEMA_VERSION } from '../core/design-export-manifest.js';
import { createDomFidelityReport, renderFlatDebugPreview, renderHtmlPreview } from './html-preview.js';
import { createPreviewLayoutReport } from './preview-layout-report.js';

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

function nativeManifestProvider(assets = []) {
  const providers = [...new Set(
    assets
      .map((asset) => asset.designExportProvider)
      .filter(Boolean)
  )].sort();
  if (providers.length === 1) {
    return providers[0];
  }
  return providers.length > 1 ? 'pixelrosetta-mixed-native-export' : 'pixelrosetta-native-export';
}

function nativeManifestEntryForAsset(asset, binding = null) {
  const sourceLayerIds = asset.sourceLayerIds ?? [];
  const layerId = binding?.resourceLayerId ?? sourceLayerIds[sourceLayerIds.length - 1] ?? asset.id;
  return {
    ...(binding?.pageLayerId ? { pageLayerId: binding.pageLayerId } : {}),
    ...(binding?.resourceLayerId ? { resourceLayerId: binding.resourceLayerId } : {}),
    layerId,
    ...(sourceLayerIds.length > 0 ? { sourceLayerIds } : {}),
    path: asset.path,
    contentType: 'image/png',
    ...(Number.isFinite(Number(asset.displayScale)) ? { scale: Number(asset.displayScale) } : {})
  };
}

export function createDesignExportManifest(spec) {
  const nativeAssets = (spec.assets ?? []).filter((asset) => asset.nativeExport === true && asset.path);
  if (nativeAssets.length === 0) {
    return null;
  }

  const assetById = new Map(nativeAssets.map((asset) => [asset.id, asset]));
  const usedAssetIds = new Set();
  const entries = [];

  for (const binding of spec.resourceBindings ?? []) {
    if (binding.nativeExport !== true || !binding.assetId) {
      continue;
    }
    const asset = assetById.get(binding.assetId);
    if (!asset) {
      continue;
    }
    usedAssetIds.add(asset.id);
    entries.push(nativeManifestEntryForAsset(asset, binding));
  }

  for (const asset of nativeAssets) {
    if (usedAssetIds.has(asset.id)) {
      continue;
    }
    entries.push(nativeManifestEntryForAsset(asset));
  }

  return {
    schemaVersion: DESIGN_EXPORT_MANIFEST_SCHEMA_VERSION,
    provider: nativeManifestProvider(nativeAssets),
    assets: entries
  };
}

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function normalizeBytes(result) {
  if (Buffer.isBuffer(result)) {
    return result;
  }
  if (result instanceof Uint8Array) {
    return Buffer.from(result);
  }
  if (Buffer.isBuffer(result?.bytes)) {
    return result.bytes;
  }
  if (result?.bytes instanceof Uint8Array) {
    return Buffer.from(result.bytes);
  }
  return null;
}

function artboardReferenceInput(spec = {}) {
  const artboardId = spec.metadata?.page?.artboardId ?? spec.layoutTree?.sourceLayerIds?.[0] ?? spec.layoutTree?.id;
  if (!artboardId) {
    return null;
  }
  return {
    artboardId,
    artboardName: spec.metadata?.page?.artboardName ?? spec.metadata?.page?.name ?? spec.layoutTree?.name,
    layer: spec.layoutTree,
    layerId: artboardId,
    sourceLayerIds: [artboardId],
    width: spec.layoutTree?.geometry?.width,
    height: spec.layoutTree?.geometry?.height,
    format: 'png'
  };
}

async function writeReferenceArtboard(spec, outDir, provider, names = {}) {
  if (typeof provider?.exportArtboard !== 'function') {
    return null;
  }
  const input = artboardReferenceInput(spec);
  if (!input) {
    return null;
  }
  let result = null;
  try {
    result = await provider.exportArtboard(input);
  } catch (error) {
    if (provider?.optional === true) {
      return null;
    }
    throw error;
  }
  const bytes = normalizeBytes(result);
  if (!bytes) {
    return null;
  }
  const referenceArtboardPath = join(outDir, names.referenceArtboard ?? 'reference-artboard.png');
  await writeFile(referenceArtboardPath, bytes);
  return referenceArtboardPath;
}

export async function writePreviewArtifacts(spec, outDir, {
  includeDebugFlatPreview = false,
  designReferenceProvider = null,
  names = {}
} = {}) {
  await mkdir(outDir, { recursive: true });

  const previewPath = join(outDir, names.preview ?? 'preview.html');
  const domFidelityReportPath = join(outDir, names.domFidelityReport ?? 'dom-fidelity-report.json');
  const resourceBindingsReportPath = join(outDir, names.resourceBindingsReport ?? 'resource-bindings-report.json');
  const previewLayoutReportPath = join(outDir, names.previewLayoutReport ?? 'preview-layout-report.json');
  const designExportManifestPath = join(outDir, names.designExportManifest ?? 'design-export-manifest.json');
  const domFidelityReport = createDomFidelityReport(spec);
  const previewLayoutReport = createPreviewLayoutReport(spec);
  const designExportManifest = createDesignExportManifest(spec);
  const fidelityDiagnostics = domFidelityReport.diagnostics ?? [];
  const fidelitySummary = summarizeDomFidelityReport(domFidelityReport);

  await writeFile(previewPath, renderHtmlPreview(spec), 'utf8');
  await writeJsonArtifact(domFidelityReportPath, domFidelityReport);
  await writeJsonArtifact(resourceBindingsReportPath, createResourceBindingsReport(spec));
  await writeJsonArtifact(previewLayoutReportPath, previewLayoutReport);
  if (designExportManifest) {
    await writeJsonArtifact(designExportManifestPath, designExportManifest);
  }
  const referenceArtboardPath = await writeReferenceArtboard(spec, outDir, designReferenceProvider, names);

  if (!includeDebugFlatPreview) {
    return {
      previewPath,
      previewMode: 'structured',
      domFidelityReportPath,
      resourceBindingsReportPath,
      previewLayoutReportPath,
      ...(designExportManifest ? { designExportManifestPath } : {}),
      ...(referenceArtboardPath ? { referenceArtboardPath } : {}),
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
    previewLayoutReportPath,
    ...(designExportManifest ? { designExportManifestPath } : {}),
    ...(referenceArtboardPath ? { referenceArtboardPath } : {}),
    fidelitySummary,
    fidelityDiagnostics
  };
}
