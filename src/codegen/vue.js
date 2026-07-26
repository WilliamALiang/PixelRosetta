import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  className,
  cssBlock,
  escapeAttribute,
  escapeHtml,
  firstFill,
  nodeCss,
  px,
  renderableNodeEntries,
  renderPlainText,
  sourceId,
  sourceIdsAttr,
  writeGenerationReport
} from './shared.js';
import { antDesignVueAdapter } from './binding/adapters/ant-design-vue.js';
import { vantAdapter } from './binding/adapters/vant.js';
import { normalizeAdapterToV2 } from './binding/adapter-sdk-v2.js';
import { createCompositionPlan } from './binding/composition-planner.js';
import { bindPageSpecComponents } from './binding/engine.js';
import { createSharedOverridesPlan, createThemePatchPlan } from './binding/patch-plan.js';
import { buildProjectAdapter } from './binding/project-adapter.js';
import { scanVueProject } from './binding/project-scan.js';
import { COMPONENT_MAP_SCHEMA_VERSION, readComponentMap } from './integration/component-map.js';
import { writeIntegrationPack } from './integration/pack.js';
import { inferBreakpointResponsiveLayout } from './layout/breakpoints.js';
import { inferPageResponsiveLayout } from './layout/responsive.js';
import { buildResponsiveCss } from './layout/responsive-css.js';
import { componentMapFromFeedback, normalizeFeedbackMemory } from './memory/feedback.js';
import { normalizeBindingConfig } from './binding/protocol.js';
import { semanticTreeFromPageSpec } from './binding/semantic.js';
import { buildStyleStrategyReport } from './binding/style-strategy.js';
import { analyzeThemeDelta, projectThemeForAdapter, resolveEffectiveTheme } from './binding/theme.js';
import { compileThemeStrategy } from './binding/theme-compiler.js';
import { planBitmapProcessing } from '../visual/bitmap-processing.js';
import { optionalFidelityCapabilities } from '../visual/fidelity-providers.js';
import { resolveTextMetrics } from '../visual/font-metrics.js';

const builtInAdapters = [antDesignVueAdapter, vantAdapter];

const defaultComponentBindingConfig = {
  componentLibraries: [
    { id: 'ant-design-vue', priority: 80 },
    { id: 'vant', priority: 60 }
  ],
  threshold: 0.82
};

function componentBindingConfigForPolicy(componentBindingConfig, allowedUiLibraries, forbiddenDependencies) {
  const config = componentBindingConfig ?? defaultComponentBindingConfig;
  const allowed = new Set((allowedUiLibraries ?? []).filter((value) => typeof value === 'string' && value.trim()));
  const forbidden = new Set((forbiddenDependencies ?? []).filter((value) => typeof value === 'string' && value.trim()));
  return {
    ...config,
    componentLibraries: (config.componentLibraries ?? []).filter(({ id }) => (
      id && !forbidden.has(id) && (allowed.size === 0 || allowed.has(id))
    ))
  };
}

function renderVueText(node) {
  return renderPlainText(node, escapeHtml);
}

function visibleChildren(node) {
  return (node.children ?? []).filter((child) => child.visible !== false && child.mask !== true);
}

function renderVueNode(node, depth = 4) {
  const source = escapeAttribute(sourceId(node));
  const sourceIds = escapeAttribute(sourceIdsAttr(node));
  const classes = node.asset?.replacement
    ? `pr-node pr-asset ${className(node)}`
    : `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}" src="${escapeAttribute(node.asset.path)}" alt="" />`;
  }
  if (node.text?.content || node.text?.runs?.length) {
    return `<div class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}">${renderVueText(node)}</div>`;
  }
  const children = visibleChildren(node);
  if (children.length === 0) {
    return `<div class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}"></div>`;
  }
  const indent = ' '.repeat(depth);
  return `<div class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}">
${children.map((child) => `${' '.repeat(depth + 2)}${renderVueNode(child, depth + 2)}`).join('\n')}
${indent}</div>`;
}

function designTokensForBinding(spec) {
  const colors = spec.tokens?.colors ?? [];
  const primary = colors.find((token) => token.sourceLayerIds?.some((id) => id.includes('button')));
  return {
    colorPrimary: primary?.value,
    primaryColor: primary?.value,
    controlHeight: 28,
    borderRadius: 4,
    buttonDefaultHeight: '40px',
    buttonBorderRadius: '4px'
  };
}

function buildThemeReports({ adapters, designTokens, projectContext = null, config = {} }) {
  const libraryFit = [];
  const themeResults = {};

  for (const adapter of adapters) {
    const projectTheme = projectThemeForAdapter({ adapter, projectContext, config });
    const effective = resolveEffectiveTheme({ adapter, projectTheme });
    const delta = analyzeThemeDelta({
      adapter,
      effectiveTheme: effective.effectiveTheme,
      designTokens
    });
    themeResults[adapter.id] = {
      ...delta,
      effectiveTheme: effective.effectiveTheme,
      themeSource: effective.themeSource,
      projectThemeConfidence: projectTheme?.confidence ?? null,
      ...(typeof projectTheme?.confidence === 'number' ? { confidence: projectTheme.confidence } : {}),
      reasons: projectTheme?.reasons ?? [],
      diagnostics: projectTheme?.diagnostics ?? [],
      sourceRefs: projectTheme?.sourceRefs ?? []
    };
    libraryFit.push({
      library: adapter.id,
      overallConfidence: adapter.id === 'project-local' ? 0.9 : (adapter.id === 'ant-design-vue' ? 0.86 : 0.62),
      componentCoverage: adapter.id === 'project-local' ? 0.82 : (adapter.id === 'ant-design-vue' ? 0.74 : 0.58),
      themeDeltaCost: Object.keys(delta.themeDelta).length / 10,
      recommended: adapter.id === 'project-local' || adapter.id === 'ant-design-vue',
      themeSource: effective.themeSource
    });
  }

  return { libraryFit, themeResults };
}

function collectAssetUsages(node, assetsById, usages = []) {
  if (node?.asset?.id) {
    const asset = assetsById.get(node.asset.id) ?? {};
    const displayWidth = node.geometry?.width ?? null;
    const displayHeight = node.geometry?.height ?? null;
    const intrinsicWidth = asset.width ?? null;
    const intrinsicHeight = asset.height ?? null;
    const widthRatio = displayWidth > 0 && intrinsicWidth > 0 ? intrinsicWidth / displayWidth : 1;
    const heightRatio = displayHeight > 0 && intrinsicHeight > 0 ? intrinsicHeight / displayHeight : 1;
    usages.push({
      id: node.asset.id,
      path: asset.path ?? node.asset.path ?? null,
      type: asset.type ?? node.asset.type ?? 'image',
      displayWidth,
      displayHeight,
      intrinsicWidth,
      intrinsicHeight,
      sourceLayerIds: node.sourceLayerIds ?? [],
      ratio: Math.max(widthRatio, heightRatio)
    });
  }
  if (node?.asset?.replacement) {
    return usages;
  }
  for (const child of node?.children ?? []) {
    collectAssetUsages(child, assetsById, usages);
  }
  return usages;
}

function buildAssetReport(spec) {
  const assetsById = new Map((spec.assets ?? []).map((asset) => [asset.id, asset]));
  const assets = collectAssetUsages(spec.layoutTree, assetsById).map(({ ratio, ...asset }) => asset);
  const oversized = collectAssetUsages(spec.layoutTree, assetsById)
    .filter((asset) => asset.ratio >= 2)
    .map(({ ratio, ...asset }) => ({
      ...asset,
      ratio,
      reason: 'intrinsic-display-ratio'
    }));

  return {
    schemaVersion: 'pixelrosetta.asset-report.v1',
    assets,
    oversized
  };
}

function buildAssetPolicyReport(spec) {
  const bindingByPageLayerId = new Map(
    (spec.resourceBindings ?? []).map((binding) => [binding.pageLayerId, binding])
  );
  const assetsById = new Map((spec.assets ?? []).map((asset) => [asset.id, asset]));
  const bitmapProcessor = optionalFidelityCapabilities().bitmapProcessor;
  const decisions = [];
  const visit = (node) => {
    if (!node || node.visible === false) {
      return;
    }
    if (node.asset?.replacement) {
      const pageLayerId = sourceId(node);
      const binding = bindingByPageLayerId.get(pageLayerId);
      const asset = {
        ...(assetsById.get(node.asset.id) ?? {}),
        ...node.asset
      };
      decisions.push({
        nodeId: node.id,
        sourceLayerIds: node.sourceLayerIds ?? [],
        assetId: node.asset.id,
        path: node.asset.path,
        decision: 'use-design-asset',
        reason: binding?.decision === 'use-asset'
          ? 'replacement-resource-binding'
          : 'replacement-design-asset',
        bitmapProcessing: planBitmapProcessing({
          asset,
          targetGeometry: node.geometry,
          provider: bitmapProcessor
        }),
        ...(binding ? {
          resourceLayerId: binding.resourceLayerId,
          resourceArtboardId: binding.resourceArtboardId,
          confidence: binding.confidence ?? null
        } : {})
      });
      return;
    }
    for (const child of node.children ?? []) {
      visit(child);
    }
  };

  visit(spec.layoutTree);
  return {
    schemaVersion: 'pixelrosetta.asset-policy.v1',
    decisions
  };
}

function collectTextMetricDecisions(node, provider, decisions = []) {
  if (!node || node.visible === false) {
    return decisions;
  }
  if (node.text) {
    decisions.push({
      nodeId: node.id,
      sourceLayerIds: node.sourceLayerIds ?? [],
      ...resolveTextMetrics({
        text: node.text,
        provider
      })
    });
  }
  for (const child of node.children ?? []) {
    collectTextMetricDecisions(child, provider, decisions);
  }
  return decisions;
}

function buildTextMetricsReport(spec) {
  return {
    schemaVersion: 'pixelrosetta.text-metrics.v1',
    decisions: collectTextMetricDecisions(
      spec.layoutTree,
      optionalFidelityCapabilities().fontMetrics
    )
  };
}

function legacyThemeReport(themeReport) {
  return {
    libraryFit: themeReport.libraryFit.map(({ themeSource, ...fit }) => fit),
    themeResults: Object.fromEntries(Object.entries(themeReport.themeResults).map(([library, result]) => {
      const {
        effectiveTheme,
        themeSource,
        projectThemeConfidence,
        confidence,
        reasons,
        diagnostics,
        sourceRefs,
        ...legacyResult
      } = result;
      return [library, legacyResult];
    }))
  };
}

function renderImports(decisions) {
  const imports = new Map();
  for (const decision of decisions) {
    const spec = decision.binding?.import;
    if (!spec) {
      continue;
    }
    const key = `${spec.source}:${spec.name}:${spec.as}`;
    imports.set(key, `import { ${spec.name} as ${spec.as} } from '${spec.source}';`);
  }
  return [...imports.values()].sort().join('\n');
}

function renderProps(props = {}) {
  return Object.entries(props)
    .map(([key, value]) => (typeof value === 'boolean' ? (value ? key : '') : `${key}="${escapeAttribute(value)}"`))
    .filter(Boolean)
    .join(' ');
}

function safeSlotName(name) {
  const value = String(name ?? 'default');
  return /^[A-Za-z][A-Za-z0-9_-]*$/.test(value) ? value : 'default';
}

function renderSlotAssignments(assignments = [], fallback = '') {
  if (!assignments.length) {
    return escapeHtml(fallback);
  }
  const grouped = new Map();
  for (const assignment of assignments) {
    const slot = safeSlotName(assignment.slot);
    const current = grouped.get(slot) ?? [];
    const text = assignment.content?.text ?? '';
    if (text) {
      current.push(text);
    }
    grouped.set(slot, current);
  }
  const defaultContent = (grouped.get('default') ?? []).join(' ') || fallback;
  const named = [...grouped.entries()]
    .filter(([slot]) => slot !== 'default')
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([slot, values]) => `<template #${slot}>${escapeHtml(values.join(' '))}</template>`);
  return [escapeHtml(defaultContent), ...named].filter(Boolean).join('');
}

function renderBoundFallback(decision) {
  if (decision.semanticNode.layoutNode) {
    return renderVueNode(decision.semanticNode.layoutNode);
  }
  const sourceIds = escapeAttribute((decision.semanticNode.sourceLayerIds ?? []).join(' '));
  return `<div data-source-layer-ids="${sourceIds}">${escapeHtml(decision.semanticNode.content?.text ?? '')}</div>`;
}

function renderBoundNode(decision) {
  const binding = decision.binding;
  if (binding.kind !== 'library-component') {
    return renderBoundFallback(decision);
  }
  const propText = renderProps(binding.props);
  const attrText = Object.entries(binding.attrs ?? {})
    .map(([key, value]) => `${key}="${escapeAttribute(value)}"`)
    .join(' ');
  const attrs = [propText, attrText].filter(Boolean).join(' ');
  const content = renderSlotAssignments(decision.slotAssignments, binding.slots?.default ?? '');
  return `<${binding.component}${attrs ? ` ${attrs}` : ''}>${content}</${binding.component}>`;
}

function renderTemplate(spec, { bindingReport = null } = {}) {
  const root = spec.layoutTree;
  const nodes = visibleChildren(root);
  const renderedNodes = bindingReport?.decisions?.length
    ? bindingReport.decisions.map((decision) => renderBoundNode(decision))
    : nodes.map((node) => renderVueNode(node));
  return `<template>
  <main class="pr-page" data-source-id="${escapeAttribute(sourceId(root))}">
${renderedNodes.map((node) => `    ${node}`).join('\n')}
  </main>
</template>`;
}

function renderScript(imports = '') {
  return imports ? `<script setup>\n${imports}\n</script>` : '<script setup>\n</script>';
}

function renderStyle(spec, { responsiveCssBlocks = [] } = {}) {
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const entries = visibleChildren(root).flatMap((node) => renderableNodeEntries(node, root));
  const css = [
    cssBlock('.pr-page', [
      'position: relative;',
      `width: ${px(root.geometry.width)};`,
      `height: ${px(root.geometry.height)};`,
      `background: ${rootFill};`,
      'overflow: hidden;'
    ]),
    ...entries.map(({ node, parent }) => nodeCss(node, parent)),
    ...responsiveCssBlocks
  ].join('\n\n');

  return `<style scoped>\n${css}\n</style>`;
}

function renderVueSfc(spec, { bindingReport = null, responsiveCssBlocks = [] } = {}) {
  const imports = bindingReport ? renderImports(bindingReport.decisions) : '';
  return `${renderScript(imports)}\n\n${renderTemplate(spec, { bindingReport })}\n\n${renderStyle(spec, { responsiveCssBlocks })}\n`;
}

async function readFeedbackComponentMap(filePath, projectFingerprint) {
  if (!filePath || !projectFingerprint) {
    return null;
  }
  try {
    const feedback = normalizeFeedbackMemory(JSON.parse(await readFile(filePath, 'utf8')));
    return componentMapFromFeedback(feedback, projectFingerprint);
  } catch (error) {
    return {
      schemaVersion: COMPONENT_MAP_SCHEMA_VERSION,
      projectFingerprint,
      entries: [],
      diagnostics: [{
        code: 'feedback.memoryReadFailed',
        severity: 'warning',
        message: error.message
      }]
    };
  }
}

function mergeBindingMemory({ bindingMemory, feedbackMemory, projectFingerprint }) {
  const entries = [];
  const diagnostics = [];
  if (bindingMemory?.projectFingerprint === projectFingerprint) {
    entries.push(...(bindingMemory.entries ?? []));
    diagnostics.push(...(bindingMemory.diagnostics ?? []));
  }
  if (feedbackMemory?.projectFingerprint === projectFingerprint) {
    entries.push(...(feedbackMemory.entries ?? []));
    diagnostics.push(...(feedbackMemory.diagnostics ?? []));
  }
  if (entries.length === 0 && diagnostics.length === 0) {
    return null;
  }
  return {
    schemaVersion: COMPONENT_MAP_SCHEMA_VERSION,
    projectFingerprint,
    entries,
    diagnostics
  };
}

export async function generateVueUi(spec, {
  outDir,
  profile = 'absolute',
  componentBindingConfig = null,
  projectRoot = null,
  integrationPack = false,
  bindingMemoryFile = null,
  feedbackMemoryFile = null,
  responsiveCss = false,
  responsiveBreakpoints = false,
  allowedUiLibraries = [],
  forbiddenDependencies = []
} = {}) {
  await mkdir(outDir, { recursive: true });
  const appPath = join(outDir, 'App.vue');
  const reportPath = join(outDir, 'generation-report.json');
  const themeReportPath = join(outDir, 'theme-delta-report.json');
  const bindingsReportPath = join(outDir, 'component-bindings-report.json');
  const compositionPlanPath = join(outDir, 'composition-plan-report.json');
  const styleStrategyReportPath = join(outDir, 'style-strategy-report.json');
  const projectContextPath = join(outDir, 'project-context-report.json');
  const projectAdapterPath = join(outDir, 'project-component-adapter.json');
  const themePatchPlanPath = join(outDir, 'theme-patch-plan.json');
  const sharedOverridesPlanPath = join(outDir, 'shared-overrides-plan.json');
  const themeCompilerReportPath = join(outDir, 'theme-compiler-report.json');
  const diagnostics = [...(spec.diagnostics ?? [])];
  const assetReport = buildAssetReport(spec);
  const assetPolicy = buildAssetPolicyReport(spec);
  const textMetrics = buildTextMetricsReport(spec);
  const responsiveLayout = inferPageResponsiveLayout(spec);
  const responsiveCssReport = responsiveCss
    ? buildResponsiveCss({ pageSpec: spec, responsiveLayout })
    : {
        schemaVersion: 'pixelrosetta.responsive-css.v1',
        cssBlocks: [],
        diagnostics: []
      };
  const responsiveBreakpointReport = responsiveBreakpoints
    ? inferBreakpointResponsiveLayout({ pageSpec: spec })
    : {
        schemaVersion: 'pixelrosetta.responsive-breakpoints.v1',
        enabled: false,
        breakpoints: [],
        summary: { breakpointCount: 0, lowRiskCount: 0, reviewCount: 0, absoluteCount: 0 }
      };
  const files = [
    { path: appPath, role: 'vue-sfc' },
    { path: reportPath, role: 'report' }
  ];
  const buildGenerationReport = () => ({
    target: 'vue',
    profile,
    files,
    diagnostics,
    sourceLayerIds: spec.layoutTree?.sourceLayerIds ?? [],
    responsiveLayout,
    responsiveCss: {
      schemaVersion: responsiveCssReport.schemaVersion,
      enabled: Boolean(responsiveCss),
      blockCount: responsiveCssReport.cssBlocks.length,
      diagnostics: responsiveCssReport.diagnostics
    },
    responsiveBreakpoints: {
      ...responsiveBreakpointReport,
      enabled: Boolean(responsiveBreakpoints)
    },
    assetReport,
    assetPolicy,
    textMetrics
  });
  const effectiveBindingConfig = componentBindingConfigForPolicy(
    componentBindingConfig,
    allowedUiLibraries,
    forbiddenDependencies
  );
  const config = normalizeBindingConfig(effectiveBindingConfig);
  const projectContext = profile === 'component' && projectRoot
    ? await scanVueProject({ projectRoot })
    : null;
  const projectAdapter = projectContext ? buildProjectAdapter(projectContext) : null;
  const adapters = projectAdapter ? [projectAdapter, ...builtInAdapters] : builtInAdapters;
  const normalizedConfig = projectAdapter
    ? normalizeBindingConfig({
      ...config,
      componentLibraries: [
        { id: 'project-local', priority: 100 },
        ...config.componentLibraries
      ]
    })
    : config;
  const designTokens = designTokensForBinding(spec);
  const themeReport = buildThemeReports({
    adapters,
    designTokens,
    projectContext,
    config: effectiveBindingConfig
  });
  const semanticNodes = semanticTreeFromPageSpec(spec, { filterNoise: profile === 'component' });
  const bindingMemory = integrationPack && projectContext
    ? await readComponentMap(bindingMemoryFile)
    : null;
  const feedbackMemory = integrationPack && projectContext
    ? await readFeedbackComponentMap(feedbackMemoryFile, projectContext.projectFingerprint)
    : null;
  const effectiveBindingMemory = mergeBindingMemory({
    bindingMemory,
    feedbackMemory,
    projectFingerprint: projectContext?.projectFingerprint ?? null
  });
  const bindingReport = profile === 'component'
    ? bindPageSpecComponents({
      semanticNodes,
      adapters,
      config: normalizedConfig,
      themeResults: themeReport.themeResults,
      bindingMemory: effectiveBindingMemory,
      projectFingerprint: projectContext?.projectFingerprint ?? null
    })
    : null;
  if (bindingReport && effectiveBindingMemory?.diagnostics?.length) {
    bindingReport.diagnostics.push(...effectiveBindingMemory.diagnostics);
  }
  const styleStrategyReport = profile === 'component' && bindingReport
    ? buildStyleStrategyReport({ bindingReport, themeResults: themeReport.themeResults })
    : null;
  const compositionPlan = profile === 'component' && bindingReport
    ? createCompositionPlan(spec, {
      bindingReport,
      componentLibraries: normalizedConfig.componentLibraries,
      themeResults: themeReport.themeResults
    })
    : null;
  const themePatchPlan = projectContext
    ? createThemePatchPlan({ themeResults: themeReport.themeResults, projectContext })
    : null;
  const sharedOverridesPlan = projectContext
    ? createSharedOverridesPlan({ bindingReport })
    : null;
  const themeCompilerReport = profile === 'component' && bindingReport
    ? compileThemeStrategy({ themeResults: themeReport.themeResults, sharedOverridesPlan })
    : null;

  if (profile === 'component') {
    files.push({ path: themeReportPath, role: 'theme-report' });
    files.push({ path: bindingsReportPath, role: 'binding-report' });
    files.push({ path: compositionPlanPath, role: 'composition-plan-report' });
    files.push({ path: styleStrategyReportPath, role: 'style-strategy-report' });
  }
  if (projectContext) {
    files.push({ path: projectContextPath, role: 'project-context-report' });
    files.push({ path: projectAdapterPath, role: 'project-adapter' });
    files.push({ path: themePatchPlanPath, role: 'theme-patch-plan' });
    files.push({ path: sharedOverridesPlanPath, role: 'shared-overrides-plan' });
    files.push({ path: themeCompilerReportPath, role: 'theme-compiler-report' });
  }

  await writeFile(appPath, renderVueSfc(spec, {
    bindingReport,
    responsiveCssBlocks: responsiveCss ? responsiveCssReport.cssBlocks : []
  }), 'utf8');
  await writeGenerationReport({
    reportPath,
    report: buildGenerationReport()
  });
  if (profile === 'component') {
    await writeGenerationReport({ reportPath: themeReportPath, report: legacyThemeReport(themeReport) });
    await writeGenerationReport({ reportPath: bindingsReportPath, report: bindingReport });
    await writeGenerationReport({ reportPath: compositionPlanPath, report: compositionPlan });
    await writeGenerationReport({ reportPath: styleStrategyReportPath, report: styleStrategyReport });
  }
  if (projectContext) {
    await writeGenerationReport({ reportPath: projectContextPath, report: projectContext });
    await writeGenerationReport({ reportPath: projectAdapterPath, report: projectAdapter });
    await writeGenerationReport({ reportPath: themePatchPlanPath, report: themePatchPlan });
    await writeGenerationReport({ reportPath: sharedOverridesPlanPath, report: sharedOverridesPlan });
    await writeGenerationReport({ reportPath: themeCompilerReportPath, report: themeCompilerReport });
  }
  if (integrationPack && projectContext && bindingReport) {
    const normalizedAdapters = adapters.map((adapter) => normalizeAdapterToV2(adapter));
    const pack = await writeIntegrationPack({
      outDir,
      designFile: spec.metadata?.source?.path ?? null,
      projectContext,
      adapters: normalizedAdapters,
      bindingReport,
      themePatchPlan,
      sharedOverridesPlan,
      generatedFiles: files
    });
    files.push(...pack.files);
    await writeGenerationReport({
      reportPath,
      report: buildGenerationReport()
    });
  }

  return {
    target: 'vue',
    profile,
    files,
    diagnostics
  };
}
