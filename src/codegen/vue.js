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

function renderTemplate(spec) {
  const root = spec.layoutTree;
  const nodes = (root.children ?? []).flatMap(flattenNodes);
  return `<template>
  <main class="pr-page" data-source-id="${escapeAttribute(sourceId(root))}">
${nodes.map((node) => `    ${renderVueNode(node)}`).join('\n')}
  </main>
</template>`;
}

function renderScript() {
  return '<script setup>\n</script>';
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

function renderVueSfc(spec) {
  return `${renderScript()}\n\n${renderTemplate(spec)}\n\n${renderStyle(spec)}\n`;
}

export async function generateVueUi(spec, { outDir, profile = 'absolute', componentBindingConfig = null } = {}) {
  void componentBindingConfig;

  await mkdir(outDir, { recursive: true });
  const appPath = join(outDir, 'App.vue');
  const reportPath = join(outDir, 'generation-report.json');
  const diagnostics = [...(spec.diagnostics ?? [])];
  const files = [
    { path: appPath, role: 'vue-sfc' },
    { path: reportPath, role: 'report' }
  ];

  await writeFile(appPath, renderVueSfc(spec, { profile, componentBindingConfig }), 'utf8');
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

  return {
    target: 'vue',
    profile,
    files,
    diagnostics
  };
}
