import { inferPageResponsiveLayout } from './responsive.js';

export const RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION = 'pixelrosetta.responsive-breakpoints.v1';

export const DEFAULT_RESPONSIVE_BREAKPOINTS = [
  { id: 'mobile', width: 390 },
  { id: 'tablet', width: 768 },
  { id: 'desktop', width: 1440 }
];

function normalizeBreakpoint(entry) {
  const id = String(entry?.id ?? '').trim();
  const width = Number(entry?.width);
  if (!id || !Number.isFinite(width) || width <= 0) {
    throw new Error(`Invalid responsive breakpoint: ${JSON.stringify(entry)}`);
  }
  return { id, width };
}

function rootWidth(pageSpec = {}) {
  const width = Number(pageSpec.layoutTree?.geometry?.width);
  return Number.isFinite(width) && width > 0 ? width : 1;
}

function recommendationFor({ rootStrategy, absoluteCount, breakpointWidth, designWidth }) {
  if (absoluteCount > 0) {
    return {
      kind: 'absolute-review',
      risk: 'review',
      reason: 'Base responsive report contains absolute layout fallback nodes'
    };
  }
  if (rootStrategy === 'flex-row' && breakpointWidth < designWidth * 0.75) {
    return {
      kind: 'stack-review',
      risk: 'review',
      reason: 'Narrow breakpoint may need column stacking for a row-oriented root'
    };
  }
  return {
    kind: 'keep',
    risk: 'low',
    reason: 'Base responsive strategy is acceptable for this breakpoint'
  };
}

export function inferBreakpointResponsiveLayout({
  pageSpec = {},
  breakpoints = DEFAULT_RESPONSIVE_BREAKPOINTS
} = {}) {
  const normalizedBreakpoints = breakpoints.map(normalizeBreakpoint);
  const baseReport = inferPageResponsiveLayout(pageSpec);
  const designWidth = rootWidth(pageSpec);
  const absoluteCount = baseReport.summary?.absoluteCount ?? 0;
  const rootStrategy = baseReport.root?.strategy ?? 'absolute';
  const entries = normalizedBreakpoints.map((breakpoint) => {
    const recommendation = recommendationFor({
      rootStrategy,
      absoluteCount,
      breakpointWidth: breakpoint.width,
      designWidth
    });
    return {
      id: breakpoint.id,
      width: breakpoint.width,
      designWidth,
      scale: Number((breakpoint.width / designWidth).toFixed(4)),
      rootStrategy,
      recommendation
    };
  });
  return {
    schemaVersion: RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION,
    breakpoints: entries,
    summary: {
      breakpointCount: entries.length,
      lowRiskCount: entries.filter((entry) => entry.recommendation.risk === 'low').length,
      reviewCount: entries.filter((entry) => entry.recommendation.risk === 'review').length,
      absoluteCount
    },
    baseReport
  };
}
