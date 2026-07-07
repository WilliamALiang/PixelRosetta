import { readFile } from 'node:fs/promises';

export const COMPONENT_MAP_SCHEMA_VERSION = 'pixelrosetta.component-map.v1';

function heightBucket(height) {
  if (height <= 32) {
    return 'small';
  }
  if (height <= 40) {
    return 'medium';
  }
  return 'large';
}

function radiusBucket(radius = 0) {
  if (radius <= 2) {
    return 'sharp';
  }
  if (radius <= 8) {
    return 'medium';
  }
  return 'round';
}

function fillFamily(fill = '') {
  const lower = String(fill).toLowerCase();
  if (['#1677ff', '#1989fa', '#2563eb', '#0ea5e9'].includes(lower)) {
    return 'primary';
  }
  if (!fill) {
    return 'neutral';
  }
  return 'custom';
}

function stylePolicyForDecision(decision = {}) {
  const sourcePolicy = decision.binding?.stylePolicy ??
    decision.styleResolution?.stylePolicy ??
    decision.stylePolicy ??
    decision.selected?.stylePolicy ??
    decision.componentCatalog?.stylePolicy;

  const stylePolicy = sourcePolicy && typeof sourcePolicy === 'object'
    ? { ...sourcePolicy }
    : {
      themeFirst: true,
      allowSharedOverride: true,
      allowComponentOverride: false
    };

  if (!Object.prototype.hasOwnProperty.call(stylePolicy, 'themeFirst')) {
    if (stylePolicy.mode === 'theme-first') {
      stylePolicy.themeFirst = true;
    } else if (stylePolicy.mode === 'component-first') {
      stylePolicy.themeFirst = false;
    }
  }

  if (Object.prototype.hasOwnProperty.call(stylePolicy, 'themeFirst')) {
    return stylePolicy;
  }

  return {
    ...stylePolicy,
    themeFirst: true
  };
}

export function signatureForSemanticNode(semanticNode) {
  return {
    role: semanticNode.role,
    intent: semanticNode.intent,
    visualBucket: {
      height: heightBucket(Number(semanticNode.visual?.height ?? 0)),
      radius: radiusBucket(Number(semanticNode.visual?.radius ?? 0)),
      fillFamily: fillFamily(semanticNode.visual?.fill)
    }
  };
}

function signatureMatches(left, right) {
  return left?.role === right?.role &&
    left?.intent === right?.intent &&
    left?.visualBucket?.height === right?.visualBucket?.height &&
    left?.visualBucket?.radius === right?.visualBucket?.radius &&
    left?.visualBucket?.fillFamily === right?.visualBucket?.fillFamily;
}

export function buildComponentMap({ bindingReport, projectContext = null } = {}) {
  const entries = [];
  for (const decision of bindingReport?.decisions ?? []) {
    if (decision.fallback || decision.binding?.kind !== 'library-component') {
      continue;
    }
    entries.push({
      signature: signatureForSemanticNode(decision.semanticNode),
      binding: {
        library: decision.binding.library,
        component: decision.binding.component,
        props: decision.binding.props ?? {},
        slots: Object.fromEntries(Object.keys(decision.binding.slots ?? { default: true }).map((slot) => [slot, slot === 'default' ? 'text' : 'node'])),
        stylePolicy: stylePolicyForDecision(decision)
      },
      evidence: [
        ...(decision.reasons ?? []),
        ...(decision.selected?.evidence ?? [])
      ],
      ranking: {
        scoreBreakdown: decision.selected?.scoreBreakdown ?? null,
        reasons: decision.selected?.reasons ?? decision.reasons ?? []
      },
      confidence: decision.selected?.confidence ?? decision.binding.confidence ?? 0,
      sourceRefs: decision.selected?.sourceRefs ?? []
    });
  }
  return {
    schemaVersion: COMPONENT_MAP_SCHEMA_VERSION,
    projectFingerprint: projectContext?.projectFingerprint ?? null,
    entries
  };
}

export async function readComponentMap(filePath) {
  if (!filePath) {
    return null;
  }
  try {
    const parsed = JSON.parse(await readFile(filePath, 'utf8'));
    if (parsed?.schemaVersion !== COMPONENT_MAP_SCHEMA_VERSION) {
      return null;
    }
    return Array.isArray(parsed.entries) ? parsed : null;
  } catch {
    return null;
  }
}

export function matchBindingMemory({ semanticNode, candidate, bindingMemory, projectFingerprint = null }) {
  if (!bindingMemory?.entries?.length) {
    return null;
  }
  if (projectFingerprint && bindingMemory.projectFingerprint !== projectFingerprint) {
    return null;
  }
  const signature = signatureForSemanticNode(semanticNode);
  return bindingMemory.entries.find((entry) => (
    signatureMatches(entry.signature, signature) &&
    entry.binding?.library === candidate.library &&
    entry.binding?.component === candidate.component
  )) ?? null;
}
