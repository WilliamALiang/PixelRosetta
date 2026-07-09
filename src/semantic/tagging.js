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

const DEFAULT_REQUEST_LIMITS = {
  maxCandidateTextFacts: 24,
  maxChildFacts: 24,
  maxChildTextFacts: 8
};

function requestLimit(value, fallback) {
  const limit = Number(value);
  return Number.isFinite(limit) && limit >= 0 ? Math.floor(limit) : fallback;
}

function requestLimits(options = {}) {
  return {
    maxCandidateTextFacts: requestLimit(options.maxCandidateTextFacts, DEFAULT_REQUEST_LIMITS.maxCandidateTextFacts),
    maxChildFacts: requestLimit(options.maxChildFacts, DEFAULT_REQUEST_LIMITS.maxChildFacts),
    maxChildTextFacts: requestLimit(options.maxChildTextFacts, DEFAULT_REQUEST_LIMITS.maxChildTextFacts)
  };
}

function childrenOf(node) {
  return Array.isArray(node?.children) ? node.children : [];
}

function flatten(node, nodes = []) {
  if (!node || node.visible === false) return nodes;
  nodes.push(node);
  for (const child of childrenOf(node)) flatten(child, nodes);
  return nodes;
}

function textLeaves(node, limit = Infinity) {
  return flatten(node, [])
    .filter((item) => item.type === 'text' || item.text)
    .map((item) => item.text?.content ?? item.name)
    .filter(Boolean)
    .slice(0, limit);
}

function jsonClone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function optionalPlain(value) {
  if (!value || typeof value !== 'object') return undefined;
  const cloned = jsonClone(value);
  return Object.keys(cloned).length > 0 ? cloned : undefined;
}

function styleFacts(styles = {}) {
  const facts = {};
  for (const key of [
    'fills',
    'radius',
    'borderRadius',
    'borders',
    'shadows',
    'opacity',
    'blur',
    'blendMode'
  ]) {
    if (styles[key] !== undefined) {
      facts[key] = jsonClone(styles[key]);
    }
  }
  return Object.keys(facts).length > 0 ? facts : undefined;
}

function assetFacts(asset = null) {
  if (!asset || typeof asset !== 'object') return undefined;
  const facts = {};
  for (const key of [
    'id',
    'type',
    'path',
    'width',
    'height',
    'replacement',
    'generated',
    'nativeExport',
    'designExportProvider',
    'displayScale',
    'sourceLayerIds'
  ]) {
    if (asset[key] !== undefined) {
      facts[key] = jsonClone(asset[key]);
    }
  }
  return Object.keys(facts).length > 0 ? facts : undefined;
}

function childFacts(child, limits) {
  return {
    nodeId: child.id,
    sourceLayerIds: Array.isArray(child.sourceLayerIds) ? [...child.sourceLayerIds] : [],
    type: child.type,
    name: child.name,
    geometry: child.geometry ? jsonClone(child.geometry) : undefined,
    shape: child.shape,
    text: textLeaves(child, limits.maxChildTextFacts),
    styles: styleFacts(child.styles),
    asset: assetFacts(child.asset)
  };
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

function immutableFacts(node, limits) {
  return {
    type: node.type,
    name: node.name,
    geometry: node.geometry,
    shape: node.shape,
    styles: styleFacts(node.styles),
    asset: assetFacts(node.asset),
    layoutHints: optionalPlain(node.layoutHints),
    opacity: node.opacity,
    rotation: node.rotation,
    mask: node.mask,
    text: textLeaves(node, limits.maxCandidateTextFacts),
    children: childrenOf(node)
      .slice(0, limits.maxChildFacts)
      .map((child) => childFacts(child, limits))
  };
}

function createCandidate(node, limits) {
  return {
    candidateId: `tag-candidate-${node.id}`,
    nodeId: node.id,
    sourceLayerIds: Array.isArray(node.sourceLayerIds) ? [...node.sourceLayerIds] : [],
    immutableFacts: immutableFacts(node, limits),
    ruleHints: nodeRuleHints(node),
    allowedRoles: [...ALLOWED_ROLES]
  };
}

export function createSemanticTaggingRequest(pageSpec = {}, options = {}) {
  const root = pageSpec.layoutTree ?? pageSpec.root ?? null;
  const limits = requestLimits(options);
  const candidates = flatten(root, [])
    .filter((node) => node?.id)
    .map((node) => createCandidate(node, limits));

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
