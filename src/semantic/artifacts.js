import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  createSemanticTaggingRequest,
  validateSemanticTaggingPatch
} from './tagging.js';

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return filePath;
}

export async function writeSemanticTaggingArtifacts(pageSpec, semanticPatch, outDir, names = {}) {
  if (!semanticPatch) {
    return {};
  }
  await mkdir(outDir, { recursive: true });

  const request = createSemanticTaggingRequest(pageSpec);
  const validation = validateSemanticTaggingPatch(request, semanticPatch);
  const semanticRequestPath = await writeJsonArtifact(
    join(outDir, names.request ?? 'semantic-tagging-request.json'),
    request
  );
  const semanticPatchPath = await writeJsonArtifact(
    join(outDir, names.patch ?? 'semantic-tagging-patch.json'),
    semanticPatch
  );
  const semanticValidationPath = await writeJsonArtifact(
    join(outDir, names.validation ?? 'semantic-tagging-validation.json'),
    validation
  );
  const semanticPageSpecPath = await writeJsonArtifact(
    join(outDir, names.pageSpec ?? 'page-spec.semantic.json'),
    pageSpec
  );

  return {
    semanticRequestPath,
    semanticPatchPath,
    semanticValidationPath,
    semanticPageSpecPath,
    semanticTagging: {
      enabled: true,
      acceptedTagCount: validation.acceptedTags.length,
      diagnosticCount: validation.diagnostics.length
    },
    semanticDiagnostics: validation.diagnostics
  };
}
