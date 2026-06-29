function hasBlockedInternalDelta(semanticNode, policy) {
  return Boolean(semanticNode.visual?.internalPadding && policy.blockedProperties?.includes('internal-padding'));
}

function canUseWrapperProperty(policy, property) {
  return policy.allowedProperties?.includes(property) || policy.allowedCssVars?.includes(property);
}

function primaryTypeFor(component) {
  if (!component.props?.type) {
    return undefined;
  }
  return 'primary';
}

export function resolveStyleForComponent({ component, semanticNode, themeDelta = {} }) {
  const policy = component.stylePolicy ?? {};
  const themeTokensApplied = {};
  const cssVarsApplied = {};
  const propsApplied = {};
  const wrapperStyle = {};
  const ignored = [];

  for (const [key, delta] of Object.entries(themeDelta)) {
    if (delta.strategy === 'theme-token') {
      themeTokensApplied[key] = delta.target;
    } else if (delta.strategy === 'css-var' && delta.variable) {
      cssVarsApplied[delta.variable] = delta.target;
    }
  }

  const type = semanticNode.intent === 'primary-action' ? primaryTypeFor(component) : undefined;
  if (type) {
    propsApplied.type = type;
  }

  if (typeof semanticNode.visual?.width === 'number' && canUseWrapperProperty(policy, 'width')) {
    wrapperStyle.width = `${semanticNode.visual.width}px`;
  }
  if (typeof semanticNode.visual?.height === 'number' && canUseWrapperProperty(policy, 'height')) {
    wrapperStyle.height = `${semanticNode.visual.height}px`;
  }

  if (hasBlockedInternalDelta(semanticNode, policy)) {
    ignored.push('internal-padding');
  }

  return {
    themeTokensApplied,
    propsApplied,
    cssVarsApplied,
    wrapperStyle,
    ignored,
    fallback: false
  };
}
