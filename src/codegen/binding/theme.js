import { antDesignVueAdapter } from './adapters/ant-design-vue.js';
import { vantAdapter } from './adapters/vant.js';

export const builtInAdapters = {
  'ant-design-vue': antDesignVueAdapter,
  vant: vantAdapter
};

function normalizeProjectTheme(projectTheme) {
  if (!projectTheme) {
    return { source: null, tokens: {} };
  }

  return {
    source: projectTheme.source ?? null,
    tokens: projectTheme.tokens ?? projectTheme
  };
}

export function resolveEffectiveTheme({ adapter, projectTheme = null }) {
  const normalized = normalizeProjectTheme(projectTheme);

  return {
    library: adapter.id,
    themeSource: {
      projectConfig: normalized.source,
      libraryDefaults: `adapter:${adapter.id}@${adapter.libraryVersionRange.replace(/^\^/, '')}`
    },
    effectiveTheme: {
      ...(adapter.defaultTheme ?? {}),
      ...normalized.tokens
    }
  };
}

export function analyzeThemeDelta({ adapter, effectiveTheme, designTokens = {} }) {
  const tokenCapabilities = adapter.themeCapabilities?.tokens ?? {};
  const cssVarCapabilities = adapter.themeCapabilities?.cssVars ?? {};
  const themeDelta = {};
  const remainingDeltas = [];

  for (const [key, target] of Object.entries(designTokens)) {
    if (target === undefined || effectiveTheme[key] === target) {
      continue;
    }

    if (tokenCapabilities[key]) {
      themeDelta[key] = {
        current: effectiveTheme[key],
        target,
        strategy: 'theme-token',
        path: tokenCapabilities[key]
      };
    } else if (cssVarCapabilities[key]) {
      themeDelta[key] = {
        current: effectiveTheme[key],
        target,
        strategy: 'css-var',
        variable: cssVarCapabilities[key]
      };
    } else {
      remainingDeltas.push({
        property: key,
        current: effectiveTheme[key],
        target,
        reason: 'No theme capability configured in adapter v1'
      });
    }
  }

  return {
    library: adapter.id,
    strategy: Object.values(themeDelta).some((delta) => delta.strategy === 'theme-token')
      ? 'theme-token'
      : 'css-var',
    themeDelta,
    remainingDeltas
  };
}
