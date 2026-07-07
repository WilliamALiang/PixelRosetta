function kebab(value) {
  return String(value ?? '')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function themeSourceForLibrary(projectContext, library) {
  return projectContext?.themeSources?.find((theme) => theme.library === library) ?? null;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function metadataFrom(...sources) {
  const metadataSources = sources.filter(Boolean);
  return {
    confidence: metadataSources.findLast((source) => typeof source.confidence === 'number')?.confidence ?? 0,
    reasons: metadataSources.flatMap((source) => asArray(source.reasons)),
    diagnostics: metadataSources.flatMap((source) => asArray(source.diagnostics)),
    sourceRefs: metadataSources.flatMap((source) => asArray(source.sourceRefs))
  };
}

export function createThemePatchPlan({ themeResults = {}, projectContext = null } = {}) {
  const patches = [];
  for (const [library, result] of Object.entries(themeResults)) {
    const themeSource = themeSourceForLibrary(projectContext, library);
    for (const [property, delta] of Object.entries(result.themeDelta ?? {})) {
      const fallbackReasons = [
        `design.${property}`,
        delta.strategy === 'css-var' ? `css-var.${delta.variable}` : `theme-token.${delta.path}`
      ];
      patches.push({
        id: `theme-${kebab(library)}-${kebab(property)}`,
        library,
        targetFile: themeSource?.source ?? null,
        strategy: delta.strategy,
        operation: delta.strategy === 'css-var' ? 'set-css-var' : 'set-token',
        path: delta.path ?? delta.variable,
        current: delta.current,
        suggested: delta.target,
        ...metadataFrom(
          { confidence: 0.86, reasons: fallbackReasons, diagnostics: [], sourceRefs: [] },
          result,
          themeSource,
          delta
        )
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
    const strategyReasons = (decision.styleStrategy?.decisions ?? [])
      .filter((item) => item.strategy === 'shared-override' || item.strategy === 'manual-review')
      .flatMap((item) => (
        item.strategy === 'shared-override'
          ? ['style-strategy.shared-override', ...(item.reasons ?? [])]
          : ['style-strategy.manual-review', ...(item.reasons ?? [])]
      ));
    const metadata = metadataFrom(
      {
        confidence: 0.72,
        reasons: ['theme.token.unavailable', 'stylePolicy.allowSharedOverride', ...strategyReasons],
        diagnostics: [],
        sourceRefs: []
      },
      decision,
      decision.selected,
      decision.styleResolution
    );
    if (Object.keys(wrapperStyle).length > 0) {
      patches.push({
        id: `override-${kebab(component)}`,
        scope: 'shared-class',
        selector,
        properties: wrapperStyle,
        component,
        library,
        ...metadata
      });
    }
    for (const property of decision.styleResolution.ignored ?? []) {
      rejected.push({
        component,
        property,
        reason: 'Deep selectors are disabled by default',
        ...metadata
      });
    }
  }
  return {
    patches: patches.sort((a, b) => a.id.localeCompare(b.id)),
    rejected: rejected.sort((a, b) => `${a.component}:${a.property}`.localeCompare(`${b.component}:${b.property}`))
  };
}
