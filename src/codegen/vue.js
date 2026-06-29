import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  className,
  cssBlock,
  escapeAttribute,
  escapeHtml,
  firstFill,
  flattenNodes,
  nodeCss,
  px,
  renderPlainText,
  sourceId,
  sourceIdsAttr,
  writeGenerationReport
} from './shared.js';
import { antDesignVueAdapter } from './binding/adapters/ant-design-vue.js';
import { vantAdapter } from './binding/adapters/vant.js';
import { bindPageSpecComponents } from './binding/engine.js';
import { normalizeBindingConfig } from './binding/protocol.js';
import { semanticTreeFromPageSpec } from './binding/semantic.js';
import { analyzeThemeDelta, resolveEffectiveTheme } from './binding/theme.js';

const builtInAdapters = [antDesignVueAdapter, vantAdapter];

function renderVueText(node) {
  return renderPlainText(node, escapeHtml);
}

function renderVueNode(node) {
  const source = escapeAttribute(sourceId(node));
  const sourceIds = escapeAttribute(sourceIdsAttr(node));
  const classes = `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}" src="${escapeAttribute(node.asset.path)}" alt="" />`;
  }
  return `<div class="${classes}" data-source-id="${source}" data-source-layer-ids="${sourceIds}">${renderVueText(node)}</div>`;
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

function buildThemeReports({ adapters, designTokens }) {
  const libraryFit = [];
  const themeResults = {};

  for (const adapter of adapters) {
    const effective = resolveEffectiveTheme({ adapter, projectTheme: null });
    const delta = analyzeThemeDelta({
      adapter,
      effectiveTheme: effective.effectiveTheme,
      designTokens
    });
    themeResults[adapter.id] = delta;
    libraryFit.push({
      library: adapter.id,
      overallConfidence: adapter.id === 'ant-design-vue' ? 0.86 : 0.62,
      componentCoverage: adapter.id === 'ant-design-vue' ? 0.74 : 0.58,
      themeDeltaCost: Object.keys(delta.themeDelta).length / 10,
      recommended: adapter.id === 'ant-design-vue'
    });
  }

  return { libraryFit, themeResults };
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
  const content = escapeHtml(binding.slots?.default ?? '');
  return `<${binding.component}${attrs ? ` ${attrs}` : ''}>${content}</${binding.component}>`;
}

function renderTemplate(spec, { bindingReport = null } = {}) {
  const root = spec.layoutTree;
  const nodes = (root.children ?? []).flatMap(flattenNodes);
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

function renderStyle(spec) {
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const nodes = (root.children ?? []).flatMap(flattenNodes);
  const css = [
    cssBlock('.pr-page', [
      'position: relative;',
      `width: ${px(root.geometry.width)};`,
      `height: ${px(root.geometry.height)};`,
      `background: ${rootFill};`,
      'overflow: hidden;'
    ]),
    ...nodes.map(nodeCss)
  ].join('\n\n');

  return `<style scoped>\n${css}\n</style>`;
}

function renderVueSfc(spec, { bindingReport = null } = {}) {
  const imports = bindingReport ? renderImports(bindingReport.decisions) : '';
  return `${renderScript(imports)}\n\n${renderTemplate(spec, { bindingReport })}\n\n${renderStyle(spec)}\n`;
}

export async function generateVueUi(spec, { outDir, profile = 'absolute', componentBindingConfig = null } = {}) {
  await mkdir(outDir, { recursive: true });
  const appPath = join(outDir, 'App.vue');
  const reportPath = join(outDir, 'generation-report.json');
  const themeReportPath = join(outDir, 'theme-delta-report.json');
  const bindingsReportPath = join(outDir, 'component-bindings-report.json');
  const diagnostics = [...(spec.diagnostics ?? [])];
  const files = [
    { path: appPath, role: 'vue-sfc' },
    { path: reportPath, role: 'report' }
  ];
  const config = normalizeBindingConfig(componentBindingConfig ?? {
    componentLibraries: [
      { id: 'ant-design-vue', priority: 80 },
      { id: 'vant', priority: 60 }
    ],
    threshold: 0.82
  });
  const designTokens = designTokensForBinding(spec);
  const themeReport = buildThemeReports({ adapters: builtInAdapters, designTokens });
  const semanticNodes = semanticTreeFromPageSpec(spec);
  const bindingReport = profile === 'component'
    ? bindPageSpecComponents({
      semanticNodes,
      adapters: builtInAdapters,
      config,
      themeResults: themeReport.themeResults
    })
    : null;

  if (profile === 'component') {
    files.push({ path: themeReportPath, role: 'theme-report' });
    files.push({ path: bindingsReportPath, role: 'binding-report' });
  }

  await writeFile(appPath, renderVueSfc(spec, { bindingReport }), 'utf8');
  await writeGenerationReport({
    reportPath,
    report: {
      target: 'vue',
      profile,
      files,
      diagnostics,
      sourceLayerIds: spec.layoutTree?.sourceLayerIds ?? []
    }
  });
  if (profile === 'component') {
    await writeGenerationReport({ reportPath: themeReportPath, report: themeReport });
    await writeGenerationReport({ reportPath: bindingsReportPath, report: bindingReport });
  }

  return {
    target: 'vue',
    profile,
    files,
    diagnostics
  };
}
