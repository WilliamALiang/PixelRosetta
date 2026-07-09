export const SEMANTIC_TAGGING_SCHEMA_VERSION = 'pixelrosetta.semantic-tagging.v1';

const ALLOWED_ROLES = [
  'search-field',
  'input',
  'button',
  'icon',
  'image',
  'background',
  'card',
  'list',
  'list-item',
  'tab',
  'navigation',
  'text',
  'unknown'
];

const ALLOWED_OUTPUT_PREFERENCES = ['dom', 'component', 'asset', 'icon', 'image', 'background', 'unknown'];

function childrenOf(node) {
  return Array.isArray(node?.children) ? node.children : [];
}

function flatten(node, nodes = []) {
  if (!node || node.visible === false) return nodes;
  nodes.push(node);
  for (const child of childrenOf(node)) flatten(child, nodes);
  return nodes;
}

function textLeaves(node) {
  return flatten(node, [])
    .filter((item) => item.type === 'text' || item.text)
    .map((item) => item.text?.content ?? item.name)
    .filter(Boolean);
}

function hasRoundedBackground(node) {
  return childrenOf(node).some((child) => {
    const radius = Number(child.styles?.radius ?? child.styles?.borderRadius ?? 0);
    return child.type === 'shape' && Number.isFinite(radius) && radius > 0;
  });
}

function hasLeadingIcon(node) {
  const textNode = childrenOf(node).find((child) => child.type === 'text' || child.text);
  if (!textNode?.geometry) return false;
  return childrenOf(node).some((child) => {
    const geometry = child.geometry ?? {};
    return (
      child !== textNode &&
      Number.isFinite(geometry.x) &&
      Number.isFinite(textNode.geometry.x) &&
      geometry.x < textNode.geometry.x &&
      Number(geometry.width ?? Infinity) <= 32 &&
      Number(geometry.height ?? Infinity) <= 32
    );
  });
}

function nodeRuleHints(node) {
  return [
    hasRoundedBackground(node) ? 'has-rounded-background' : null,
    hasLeadingIcon(node) ? 'has-leading-icon' : null,
    textLeaves(node).some((text) => /请输入|搜索|search|placeholder/i.test(text))
      ? 'has-placeholder-text'
      : null
  ].filter(Boolean);
}

function immutableFacts(node) {
  return {
    type: node.type,
    name: node.name,
    geometry: node.geometry,
    text: textLeaves(node),
    children: childrenOf(node).map((child) => ({
      nodeId: child.id,
      type: child.type,
      name: child.name
    }))
  };
}

function createCandidate(node) {
  return {
    candidateId: `tag-candidate-${node.id}`,
    nodeId: node.id,
    sourceLayerIds: Array.isArray(node.sourceLayerIds) ? [...node.sourceLayerIds] : [],
    immutableFacts: immutableFacts(node),
    ruleHints: nodeRuleHints(node),
    allowedRoles: [...ALLOWED_ROLES]
  };
}

export function createSemanticTaggingRequest(pageSpec = {}, options = {}) {
  const root = pageSpec.layoutTree ?? pageSpec.root ?? null;
  const candidates = flatten(root, [])
    .filter((node) => node?.id)
    .map(createCandidate);

  return {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    page: pageSpec.metadata?.page ?? pageSpec.page ?? {},
    options: { ...options },
    candidates
  };
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function diagnostic(code, fields = {}) {
  return {
    code,
    severity: fields.severity ?? 'error',
    ...fields
  };
}

function immutableMutation(candidate, tag) {
  if (!tag?.immutableFacts || typeof tag.immutableFacts !== 'object') return false;
  for (const [key, value] of Object.entries(tag.immutableFacts)) {
    if (!sameJson(value, candidate.immutableFacts?.[key])) return true;
  }
  return false;
}

function sourceTraceMutation(candidate, tag) {
  if (!Array.isArray(tag.sourceLayerIds)) return false;
  return !sameJson(tag.sourceLayerIds, candidate.sourceLayerIds ?? []);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function annotate(node, tagsByNodeId) {
  if (!node) return node;
  const tag = tagsByNodeId.get(node.id);
  return {
    ...node,
    ...(tag ? { semanticTag: { ...tag } } : {}),
    children: childrenOf(node).map((child) => annotate(child, tagsByNodeId))
  };
}

export function validateSemanticTaggingPatch(request = {}, patch = {}) {
  const candidates = new Map(
    (Array.isArray(request.candidates) ? request.candidates : []).map((candidate) => [
      candidate.candidateId,
      candidate
    ])
  );
  const acceptedTags = [];
  const diagnostics = [];

  if (patch.schemaVersion !== SEMANTIC_TAGGING_SCHEMA_VERSION) {
    diagnostics.push(diagnostic('semanticTagging.schemaVersionMismatch'));
    return { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION, acceptedTags, diagnostics };
  }

  for (const tag of Array.isArray(patch.tags) ? patch.tags : []) {
    const candidate = candidates.get(tag.candidateId);
    if (!candidate) {
      diagnostics.push(diagnostic('semanticTagging.unknownCandidate', { candidateId: tag.candidateId }));
      continue;
    }

    if (!(candidate.allowedRoles ?? []).includes(tag.role)) {
      diagnostics.push(
        diagnostic('semanticTagging.roleNotAllowed', {
          candidateId: tag.candidateId,
          role: tag.role
        })
      );
      continue;
    }

    if (sourceTraceMutation(candidate, tag)) {
      diagnostics.push(
        diagnostic('semanticTagging.sourceTraceMutation', {
          candidateId: tag.candidateId
        })
      );
      continue;
    }

    if (immutableMutation(candidate, tag)) {
      diagnostics.push(
        diagnostic('semanticTagging.immutableMutation', {
          candidateId: tag.candidateId
        })
      );
      continue;
    }

    const confidence = Number(tag.confidence);
    if (!Number.isFinite(confidence) || confidence < 0.75) {
      diagnostics.push(
        diagnostic('semanticTagging.lowConfidence', {
          severity: 'warning',
          candidateId: tag.candidateId,
          confidence: tag.confidence
        })
      );
      continue;
    }

    const outputPreference = tag.outputPreference ?? 'dom';
    if (!ALLOWED_OUTPUT_PREFERENCES.includes(outputPreference)) {
      diagnostics.push(
        diagnostic('semanticTagging.outputPreferenceNotAllowed', {
          candidateId: tag.candidateId,
          outputPreference
        })
      );
      continue;
    }

    acceptedTags.push({
      candidateId: tag.candidateId,
      nodeId: candidate.nodeId,
      sourceLayerIds: Array.isArray(candidate.sourceLayerIds) ? [...candidate.sourceLayerIds] : [],
      role: tag.role,
      confidence,
      outputPreference,
      evidence: Array.isArray(tag.evidence) ? [...tag.evidence] : []
    });
  }

  return { schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION, acceptedTags, diagnostics };
}

export function applySemanticTagsToPageSpec(pageSpec = {}, acceptedTags = []) {
  const nextSpec = clone(pageSpec);
  const tagsByNodeId = new Map(
    (Array.isArray(acceptedTags) ? acceptedTags : [])
      .filter((tag) => tag?.nodeId)
      .map((tag) => [tag.nodeId, tag])
  );
  nextSpec.layoutTree = annotate(nextSpec.layoutTree, tagsByNodeId);
  nextSpec.semanticTagging = {
    schemaVersion: SEMANTIC_TAGGING_SCHEMA_VERSION,
    acceptedTagCount: tagsByNodeId.size
  };
  return nextSpec;
}
