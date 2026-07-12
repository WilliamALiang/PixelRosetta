import { loadDesignExportManifestProvider } from './design-export-manifest.js';
import { loadSketchtoolDesignExportProvider } from './sketchtool-export.js';
import { createNativeEvidenceProvider } from '../production/evidence/provider.js';

function normalizeProviderName(value) {
  return String(value ?? '').trim().toLowerCase();
}

function isSketchDesignFile(value) {
  return String(value ?? '').toLowerCase().endsWith('.sketch');
}

function defaultProviderName({ designFile, manifestPath }) {
  if (manifestPath) {
    return 'manifest';
  }
  return isSketchDesignFile(designFile) ? 'auto' : '';
}

export async function loadDesignExportProvider({
  designFile,
  manifestPath,
  provider,
  sketchtoolPath,
  exportRootDir,
  nativeEvidenceValidation
} = {}) {
  if (nativeEvidenceValidation !== undefined) {
    return createNativeEvidenceProvider(nativeEvidenceValidation);
  }
  const providerName = normalizeProviderName(provider) || defaultProviderName({ designFile, manifestPath });
  if (providerName === 'auto') {
    if (manifestPath) {
      return loadDesignExportManifestProvider(manifestPath);
    }
    return loadSketchtoolDesignExportProvider({
      designFile,
      sketchtoolPath,
      exportRootDir,
      optional: true,
      allowBareCommand: Boolean(sketchtoolPath)
    });
  }
  if (providerName === 'sketchtool') {
    return loadSketchtoolDesignExportProvider({ designFile, sketchtoolPath, exportRootDir });
  }
  if (providerName && !['manifest', 'design-export-manifest'].includes(providerName)) {
    throw new Error(`Unsupported design export provider: ${provider}`);
  }
  return loadDesignExportManifestProvider(manifestPath);
}
