import {
  SEMANTIC_TAGGING_SCHEMA_VERSION,
  applySemanticTagsToPageSpec,
  createSemanticTaggingRequest,
  validateSemanticTaggingPatch
} from './tagging.js';

const SEMANTIC_TAGGING_SYSTEM_PROMPT = [
  'Return only valid PixelRosetta semantic tag patch JSON.',
  'Do not mutate immutable facts such as geometry, text, sourceLayerIds, colors, image paths, or asset metadata.',
  'Only classify bounded semantic roles, output preference, confidence, and evidence.'
].join(' ');

export async function runSemanticTaggingLoop({ pageSpec, modelProvider, options = {} } = {}) {
  if (!pageSpec) {
    throw new Error('runSemanticTaggingLoop requires pageSpec');
  }
  if (!modelProvider || typeof modelProvider.completeJson !== 'function') {
    throw new Error('runSemanticTaggingLoop requires modelProvider.completeJson');
  }

  const request = createSemanticTaggingRequest(pageSpec, options);
  const patch = await modelProvider.completeJson({
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    system: SEMANTIC_TAGGING_SYSTEM_PROMPT,
    request,
    responseSchema: {
      schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
      tags: []
    }
  });
  const validation = validateSemanticTaggingPatch(request, patch);

  return {
    request,
    patch,
    validation,
    pageSpec: applySemanticTagsToPageSpec(pageSpec, validation.acceptedTags)
  };
}
