export const THEME_COMPILER_REPORT_SCHEMA_VERSION = 'pixelrosetta.theme-compiler.v1';

const strategyOrder = {
  'project-theme': 0,
  'official-theme': 1,
  'shared-override': 2,
  'component-local-fallback': 3
};

function themeStrategyFor(result = {}) {
  return result.themeSource?.projectConfig ? 'project-theme' : 'official-theme';
}

function sortedEntries(entries) {
  return entries.sort((left, right) => {
    const order = (strategyOrder[left.strategy] ?? 99) - (strategyOrder[right.strategy] ?? 99);
    if (order !== 0) return order;
    return `${left.library ?? ''}:${left.component ?? ''}:${left.property ?? ''}:${left.id ?? ''}`
      .localeCompare(`${right.library ?? ''}:${right.component ?? ''}:${right.property ?? ''}:${right.id ?? ''}`);
  });
}

function countByStrategy(entries, strategy) {
  return entries.filter((entry) => entry.strategy === strategy).length;
}

export function compileThemeStrategy({ themeResults = {}, sharedOverridesPlan = null } = {}) {
  const entries = [];
  const diagnostics = [];

  for (const [library, result] of Object.entries(themeResults).sort(([left], [right]) => left.localeCompare(right))) {
    const themeStrategy = themeStrategyFor(result);
    for (const [property, delta] of Object.entries(result.themeDelta ?? {}).sort(([left], [right]) => left.localeCompare(right))) {
      entries.push({
        id: `${themeStrategy}:${library}:${property}`,
        library,
        property,
        strategy: themeStrategy,
        operation: delta.strategy,
        current: delta.current,
        target: delta.target,
        path: delta.path ?? delta.variable ?? null,
        reasons: [
          'theme-first.theme-capable',
          themeStrategy === 'project-theme' ? 'theme-source.project' : 'theme-source.official-defaults'
        ]
      });
    }
    for (const delta of result.remainingDeltas ?? []) {
      entries.push({
        id: `component-local-fallback:${library}:${delta.property}`,
        library,
        property: delta.property,
        strategy: 'component-local-fallback',
        current: delta.current,
        target: delta.target,
        path: null,
        reasons: ['theme-first.no-theme-capability', delta.reason].filter(Boolean)
      });
    }
    diagnostics.push(...(result.diagnostics ?? []));
  }

  for (const patch of sharedOverridesPlan?.patches ?? []) {
    entries.push({
      id: `shared-override:${patch.library}:${patch.component}:${patch.id}`,
      library: patch.library,
      component: patch.component,
      property: Object.keys(patch.properties ?? {}).sort().join(','),
      strategy: 'shared-override',
      operation: 'write-shared-class',
      path: patch.selector,
      target: patch.properties,
      reasons: ['theme-first.shared-override', ...(patch.reasons ?? [])]
    });
  }

  for (const rejection of sharedOverridesPlan?.rejected ?? []) {
    entries.push({
      id: `component-local-fallback:${rejection.component}:${rejection.property}`,
      library: rejection.library ?? null,
      component: rejection.component,
      property: rejection.property,
      strategy: 'component-local-fallback',
      operation: 'manual-review',
      path: null,
      target: null,
      reasons: ['theme-first.component-local-fallback', rejection.reason, ...(rejection.reasons ?? [])].filter(Boolean)
    });
  }

  const sorted = sortedEntries(entries);
  return {
    schemaVersion: THEME_COMPILER_REPORT_SCHEMA_VERSION,
    summary: {
      totalEntries: sorted.length,
      projectThemeCount: countByStrategy(sorted, 'project-theme'),
      officialThemeCount: countByStrategy(sorted, 'official-theme'),
      sharedOverrideCount: countByStrategy(sorted, 'shared-override'),
      componentLocalFallbackCount: countByStrategy(sorted, 'component-local-fallback')
    },
    entries: sorted,
    diagnostics
  };
}

