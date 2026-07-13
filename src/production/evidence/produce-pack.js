import { DEFAULT_INPUT_LIMITS } from '../../security/input-limits.js';
import { loadSketchtoolDesignExportProvider } from '../../core/sketchtool-export.js';
import { loadPixelRosettaBuildIdentity } from '../build-identity.js';
import { signWithFixedEvidenceProducerIdentity } from './attestation.js';
import { createNativeEvidenceProducerForTest } from './produce-pack-core.js';
import { convertMacOsPngToSrgb } from './srgb-converter.js';
import { discoverTrustedSketchRenderer } from './trusted-renderer.js';
import { validateNativeEvidencePack } from './validate-pack.js';

async function loadTrustedExporter(options) {
  const provider = await loadSketchtoolDesignExportProvider({ designFile: options.designFile, sketchtoolPath: options.trustedRenderer.toolPath, exportRootDir: options.exportRootDir, timeoutMs: 30_000, maxOutputBytes: Math.min(DEFAULT_INPUT_LIMITS.maxEntryBytes, 1024 * 1024), allowBareCommand: false, signal: options.signal, cleanupScope: options.cleanupScope });
  return Object.freeze({ ...provider, version: async () => options.trustedRenderer, assertProvenance: async () => {
    const current = await discoverTrustedSketchRenderer();
    if (current.toolPath !== options.trustedRenderer.toolPath || current.executableSha256 !== options.trustedRenderer.executableSha256 || current.designatedRequirement !== options.trustedRenderer.designatedRequirement) { const error = new Error('Sketch renderer changed during export'); error.code = 'production.environment.sketchProvenanceUnavailable'; throw error; }
    return current;
  } });
}

const productionProducer = createNativeEvidenceProducerForTest({ resolveTrustedRenderer: discoverTrustedSketchRenderer, loadBuildIdentity: loadPixelRosettaBuildIdentity, loadExporter: loadTrustedExporter, convertPngToSrgb: convertMacOsPngToSrgb, signProducerAttestation: signWithFixedEvidenceProducerIdentity, validatePack: validateNativeEvidencePack, clock: () => new Date() });

const PUBLIC_PRODUCER_KEYS = new Set(['designFile', 'outDir', 'selection', 'fontSources', 'redistributeFonts']);
const PUBLIC_RUNTIME_KEYS = new Set(['signal', 'cleanupScope']);

export async function produceNativeEvidencePack(input, runtime = {}) {
  const forbidden = Object.keys(input ?? {}).filter((key) => !PUBLIC_PRODUCER_KEYS.has(key));
  if (forbidden.length) {
    const error = new Error(`Production overrides are forbidden: ${forbidden.sort().join(', ')}`);
    error.code = 'production.input.rendererOverrideForbidden';
    throw error;
  }
  const runtimeOverrides = Object.keys(runtime ?? {}).filter((key) => !PUBLIC_RUNTIME_KEYS.has(key));
  if (runtimeOverrides.length) throw new TypeError(`Unsupported producer context: ${runtimeOverrides.sort().join(', ')}`);
  return productionProducer(input, runtime);
}
