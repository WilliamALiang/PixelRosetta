import {
  SEMANTIC_TAGGING_SCHEMA_VERSION,
  applySemanticTagsToPageSpec,
  createSemanticTaggingRequest,
  validateSemanticTaggingPatch
} from './tagging.js';

const SEMANTIC_TAGGING_SYSTEM_PROMPT = [
  'Return only valid PixelRosetta semantic tag patch JSON.',
  'Do not mutate immutable facts such as geometry, text, sourceLayerIds, colors, image paths, or asset metadata.',
  'Only classify bounded semantic roles, output preference, confidence, and evidence.',
  'Prefer DOM or component output for form controls, buttons, text, cards, lists, tabs, and navigation when the structure can be represented without visual drift.',
  'Use icon only when a component-library icon can visually match the design; otherwise preserve bitmap/image/asset output for distinctive icons, illustrations, photos, complex vector artwork, masks, or effects.',
  'If a group mixes text, child assets, and styled containers, classify the group intent so downstream codegen can choose component slots instead of flattening visual evidence.'
].join(' ');

function tagsOf(patch = {}) {
  return Array.isArray(patch?.tags) ? patch.tags : [];
}

function countBy(items = [], keyFn) {
  const counts = {};
  for (const item of items) {
    const key = keyFn(item);
    if (!key) continue;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function hasObjectFacts(value) {
  return Boolean(value && typeof value === 'object' && Object.keys(value).length > 0);
}

function hasChildAsset(candidate = {}) {
  return (candidate.immutableFacts?.children ?? []).some((child) => hasObjectFacts(child.asset));
}

function hasChildText(candidate = {}) {
  return (candidate.immutableFacts?.children ?? []).some((child) => (child.text ?? []).length > 0);
}

function isRootLikeCandidate(candidate = {}) {
  return ['artboard', 'frame', 'page'].includes(String(candidate.immutableFacts?.type ?? '').toLowerCase());
}

function importantReasons(candidate = {}) {
  if (isRootLikeCandidate(candidate)) {
    return [];
  }

  const facts = candidate.immutableFacts ?? {};
  const children = facts.children ?? [];
  const reasons = [];
  if ((candidate.ruleHints ?? []).length > 0) {
    reasons.push('rule-hints');
  }
  if (children.length > 0 && hasChildAsset(candidate)) {
    reasons.push('composite-with-asset');
  }
  if (children.length > 0 && hasChildText(candidate)) {
    reasons.push('composite-with-text');
  }
  if (children.length > 0 && hasObjectFacts(facts.styles)) {
    reasons.push('styled-composite');
  }
  return reasons;
}

function uncoveredImportantCandidates(request, acceptedTags, options = {}) {
  const candidatesById = new Map((request.candidates ?? []).map((candidate) => [candidate.candidateId, candidate]));
  const acceptedCandidateIds = new Set(acceptedTags.map((tag) => tag.candidateId));
  const coveredNodeIds = new Set(acceptedTags.map((tag) => tag.nodeId).filter(Boolean));
  for (const tag of acceptedTags) {
    const candidate = candidatesById.get(tag.candidateId);
    for (const child of candidate?.immutableFacts?.children ?? []) {
      if (child.nodeId) {
        coveredNodeIds.add(child.nodeId);
      }
    }
  }
  const limit = Number.isFinite(Number(options.maxUncoveredCandidates))
    ? Math.max(0, Math.floor(Number(options.maxUncoveredCandidates)))
    : 24;

  return (request.candidates ?? [])
    .filter((candidate) => !acceptedCandidateIds.has(candidate.candidateId))
    .filter((candidate) => !coveredNodeIds.has(candidate.nodeId))
    .map((candidate) => ({ candidate, reasons: importantReasons(candidate) }))
    .filter((entry) => entry.reasons.length > 0)
    .slice(0, limit)
    .map(({ candidate, reasons }) => ({
      candidateId: candidate.candidateId,
      nodeId: candidate.nodeId,
      name: candidate.immutableFacts?.name ?? null,
      sourceLayerIds: candidate.sourceLayerIds ?? [],
      ruleHints: candidate.ruleHints ?? [],
      reasons
    }));
}

export function summarizeSemanticTaggingCoverage(request = {}, patch = {}, validation = {}, options = {}) {
  const acceptedTags = validation.acceptedTags ?? [];
  const returnedTags = tagsOf(patch);
  const uncoveredImportant = uncoveredImportantCandidates(request, acceptedTags, options);
  return {
    candidateCount: (request.candidates ?? []).length,
    returnedTagCount: returnedTags.length,
    acceptedTagCount: acceptedTags.length,
    rejectedTagCount: Math.max(0, returnedTags.length - acceptedTags.length),
    diagnosticCount: (validation.diagnostics ?? []).length,
    roleCounts: countBy(acceptedTags, (tag) => tag.role),
    outputPreferenceCounts: countBy(acceptedTags, (tag) => tag.outputPreference),
    uncoveredImportantCandidateCount: uncoveredImportant.length,
    uncoveredImportantCandidates: uncoveredImportant
  };
}

export async function runSemanticTaggingLoop({ pageSpec, modelProvider, options = {} } = {}) {
  if (!pageSpec) {
    throw new Error('runSemanticTaggingLoop requires pageSpec');
  }
  if (!modelProvider || typeof modelProvider.completeJson !== 'function') {
    throw new Error('runSemanticTaggingLoop requires modelProvider.completeJson');
  }

  const request = createSemanticTaggingRequest(pageSpec, options);
  const patch = await modelProvider.completeJson({
    task: 'semantic-tagging',
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    system: SEMANTIC_TAGGING_SYSTEM_PROMPT,
    request,
    responseSchema: {
      schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
      tags: []
    }
  });
  const validation = validateSemanticTaggingPatch(request, patch);
  const summary = summarizeSemanticTaggingCoverage(request, patch, validation, options);

  return {
    request,
    patch,
    validation,
    summary,
    pageSpec: applySemanticTagsToPageSpec(pageSpec, validation.acceptedTags)
  };
}
