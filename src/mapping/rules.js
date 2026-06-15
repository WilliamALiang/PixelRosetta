import { hasTextChild, textContent } from './html-adapter.js';

function regexFromString(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const match = value.match(/^\/(.+)\/([a-z]*)$/i);
  if (!match) {
    return null;
  }

  return new RegExp(match[1], match[2]);
}

function matchesLayerName(expected, node) {
  if (!expected) {
    return true;
  }

  const regex = regexFromString(expected);
  return regex ? regex.test(node.name) : node.name === expected;
}

function matchesRule(rule, node) {
  const match = rule.match ?? {};

  if (!matchesLayerName(match.layerName, node)) {
    return false;
  }

  if (match.type && match.type !== node.type) {
    return false;
  }

  if (match.roleHint && match.roleHint !== node.roleHint) {
    return false;
  }

  if (match.shape && !node.children?.some((child) => child.shape === match.shape) && node.shape !== match.shape) {
    return false;
  }

  if (typeof match.hasTextChild === 'boolean' && hasTextChild(node) !== match.hasTextChild) {
    return false;
  }

  return true;
}

export function projectRuleCandidates(node, config = {}) {
  return (config.rules ?? []).filter((rule) => matchesRule(rule, node)).map((rule) => ({
    role: rule.mapTo.role,
    target: rule.mapTo.target,
    confidence: rule.confidence,
    ruleId: rule.id,
    reason: 'Matched project mapping rule',
    props: {
      ...(rule.mapTo.props ?? {}),
      ...(hasTextChild(node) ? { label: textContent(node) } : {})
    },
    priority: 0,
    collapseChildren: true
  }));
}

export function confidenceThreshold(config = {}, fallback = 0.5) {
  return config.confidenceThreshold ?? fallback;
}
