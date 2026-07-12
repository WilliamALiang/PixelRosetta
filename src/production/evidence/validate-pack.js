import { DEFAULT_INPUT_LIMITS } from '../../security/input-limits.js';
import { inspectFontFaces } from './fonts.js';
import { loadFixedEvidenceProducerTrust, verifyProducerAttestation } from './trust.js';
import { createNativeEvidenceValidatorForTest } from './validate-pack-core.js';

export const NATIVE_EVIDENCE_VALIDATION_CHECKS = Object.freeze([
  'schema-and-compatibility', 'original-sketch-identity', 'selection-identity',
  'index-hashes', 'file-checksums', 'paths-types-and-inventory', 'png-evidence',
  'layer-existence-and-frames', 'required-asset-completeness',
  'reference-completeness', 'font-completeness', 'export-diagnostics'
]);

const productionValidator = createNativeEvidenceValidatorForTest({
  loadConsumerTrust: loadFixedEvidenceProducerTrust,
  verifyProducerAttestation,
  inspectFontFile: inspectFontFaces,
  limits: DEFAULT_INPUT_LIMITS
});

const PUBLIC_FIELDS = new Set(['designFile', 'packDir', 'selection', 'fontSources']);
export async function validateNativeEvidencePack(input, context = {}) {
  if (Object.keys(input ?? {}).some((key) => !PUBLIC_FIELDS.has(key)) || Object.keys(context).some((key) => !['signal', 'cleanupScope'].includes(key))) {
    const error = new Error('Native evidence trust overrides are forbidden.');
    error.code = 'production.input.evidenceTrustOverrideForbidden';
    throw error;
  }
  return productionValidator(input, context);
}
