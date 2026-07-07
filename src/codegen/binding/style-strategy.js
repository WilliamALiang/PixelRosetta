export const STYLE_STRATEGY_SCHEMA_VERSION = 'pixelrosetta.style-strategy.v1';

function stylePolicyThemeFirst(policy = {}) {
  return policy.themeFirst === true || policy.mode === 'theme-first' || policy.mode === undefined;
}

function baseDecision({
  decision,
  property,
  strategy,
  current = undefined,
  target = undefined,
  path = null,
  reasons = []
}) {
  return {
    property,
    strategy,
    current,
    target,
    path,
    sourceLayerIds: decision.semanticNode?.sourceLayerIds ?? [],
    reasons
  };
}

function themeDecision({ decision, property, delta = {}, themeFirst }) {
  const strategy = delta.strategy === 'css-var' ? 'css-var' : 'theme-token';
  return baseDecision({
    decision,
    property,
    strategy,
    current: delta.current,
    target: delta.target,
    path: delta.path ?? delta.variable ?? null,
    reasons: [
      themeFirst ? `theme-first.${strategy}` : `theme.${strategy}`,
      delta.strategy === 'css-var' ? `css-var.${delta.variable}` : `theme-token.${delta.path}`
    ].filter(Boolean)
  });
}

function sharedOverrideDecision({ decision, property, value }) {
  return baseDecision({
    decision,
    property,
    strategy: 'shared-override',
    target: value,
    reasons: ['theme.unavailable', 'stylePolicy.allowSharedOverride']
  });
}

function manualReviewDecision({ decision, property }) {
  return baseDecision({
    decision,
    property,
    strategy: 'manual-review',
    reasons: ['stylePolicy.manualReview', `stylePolicy.blocked.${property}`]
  });
}

function summarize(decisions = []) {
  return {
    themeTokenCount: decisions.filter((decision) => decision.strategy === 'theme-token').length,
    cssVarCount: decisions.filter((decision) => decision.strategy === 'css-var').length,
    sharedOverrideCount: decisions.filter((decision) => decision.strategy === 'shared-override').length,
    manualReviewCount: decisions.filter((decision) => decision.strategy === 'manual-review').length
  };
}

function statusFor(summary) {
  if (summary.manualReviewCount > 0) {
    return 'needs-review';
  }
  if (summary.sharedOverrideCount > 0) {
    return 'warn';
  }
  return 'pass';
}

export function resolveStyleStrategyForDecision({ decision = {}, themeResult = {} } = {}) {
  const themeFirst = stylePolicyThemeFirst(decision.selected?.stylePolicy ?? {});
  const decisions = [
    ...Object.entries(themeResult.themeDelta ?? {}).map(([property, delta]) => (
      themeDecision({ decision, property, delta, themeFirst })
    )),
    ...Object.entries(decision.styleResolution?.wrapperStyle ?? {}).map(([property, value]) => (
      sharedOverrideDecision({ decision, property, value })
    )),
    ...(decision.styleResolution?.ignored ?? []).map((property) => (
      manualReviewDecision({ decision, property })
    ))
  ];
  const summary = summarize(decisions);

  return {
    library: decision.selected?.library ?? null,
    component: decision.selected?.component ?? null,
    themeFirst,
    decisions,
    summary,
    status: statusFor(summary)
  };
}

export function buildStyleStrategyReport({ bindingReport = {}, themeResults = {} } = {}) {
  const entries = (bindingReport.decisions ?? [])
    .filter((decision) => !decision.fallback && decision.selected?.library && decision.styleResolution)
    .map((decision) => resolveStyleStrategyForDecision({
      decision,
      themeResult: themeResults[decision.selected.library] ?? {}
    }));
  const summary = entries.reduce((totals, entry) => ({
    totalEntries: totals.totalEntries + 1,
    themeTokenCount: totals.themeTokenCount + entry.summary.themeTokenCount,
    cssVarCount: totals.cssVarCount + entry.summary.cssVarCount,
    sharedOverrideCount: totals.sharedOverrideCount + entry.summary.sharedOverrideCount,
    manualReviewCount: totals.manualReviewCount + entry.summary.manualReviewCount
  }), {
    totalEntries: 0,
    themeTokenCount: 0,
    cssVarCount: 0,
    sharedOverrideCount: 0,
    manualReviewCount: 0
  });

  return {
    schemaVersion: STYLE_STRATEGY_SCHEMA_VERSION,
    entries,
    summary
  };
}
