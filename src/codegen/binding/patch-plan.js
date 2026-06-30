function kebab(value) {
  return String(value ?? '')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sourceForLibrary(projectContext, library) {
  return projectContext?.themeSources?.find((theme) => theme.library === library)?.source ?? null;
}

export function createThemePatchPlan({ themeResults = {}, projectContext = null } = {}) {
  const patches = [];
  for (const [library, result] of Object.entries(themeResults)) {
    for (const [property, delta] of Object.entries(result.themeDelta ?? {})) {
      patches.push({
        id: `theme-${kebab(library)}-${kebab(property)}`,
        library,
        targetFile: sourceForLibrary(projectContext, library),
        strategy: delta.strategy,
        operation: delta.strategy === 'css-var' ? 'set-css-var' : 'set-token',
        path: delta.path ?? delta.variable,
        current: delta.current,
        suggested: delta.target,
        confidence: 0.86,
        reasons: [
          `design.${property}`,
          delta.strategy === 'css-var' ? `css-var.${delta.variable}` : `theme-token.${delta.path}`
        ]
      });
    }
  }
  return {
    patches,
    diagnostics: []
  };
}

export function createSharedOverridesPlan({ bindingReport } = {}) {
  const patches = [];
  const rejected = [];
  for (const decision of bindingReport?.decisions ?? []) {
    const component = decision.selected?.component;
    const library = decision.selected?.library;
    if (!component || !library || !decision.styleResolution) {
      continue;
    }
    const selector = `.pr-bind-${kebab(component)}`;
    const wrapperStyle = decision.styleResolution.wrapperStyle ?? {};
    if (Object.keys(wrapperStyle).length > 0) {
      patches.push({
        id: `override-${kebab(component)}`,
        scope: 'shared-class',
        selector,
        properties: wrapperStyle,
        component,
        library,
        confidence: 0.72,
        reasons: ['theme.token.unavailable', 'stylePolicy.allowSharedOverride']
      });
    }
    for (const property of decision.styleResolution.ignored ?? []) {
      rejected.push({
        component,
        property,
        reason: 'Deep selectors are disabled by default'
      });
    }
  }
  return {
    patches: patches.sort((a, b) => a.id.localeCompare(b.id)),
    rejected: rejected.sort((a, b) => `${a.component}:${a.property}`.localeCompare(`${b.component}:${b.property}`))
  };
}
