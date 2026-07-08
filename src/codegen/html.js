import { mkdir, writeFile } from 'node:fs/promises';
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
  writeGenerationReport
} from './shared.js';

function visibleChildren(node) {
  return (node.children ?? []).filter((child) => child.visible !== false && child.mask !== true);
}

function renderNode(node, depth = 4) {
  const id = escapeAttribute(sourceId(node));
  const classes = `pr-node ${className(node)}`;
  const indent = ' '.repeat(depth);
  if (node.asset?.path) {
    return `<img class="${classes}" data-source-id="${id}" src="${escapeAttribute(node.asset.path)}" alt="" />`;
  }
  if (node.text?.content) {
    return `<div class="${classes}" data-source-id="${id}">${renderPlainText(node, escapeHtml)}</div>`;
  }
  const children = visibleChildren(node);
  if (children.length === 0) {
    return `<div class="${classes}" data-source-id="${id}"></div>`;
  }
  return `<div class="${classes}" data-source-id="${id}">
${children.map((child) => `${' '.repeat(depth + 2)}${renderNode(child, depth + 2)}`).join('\n')}
${indent}</div>`;
}

function renderHtml(spec) {
  const root = spec.layoutTree;
  const title = spec.metadata?.page?.name ?? 'PixelRosetta Generated UI';
  const children = visibleChildren(root);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="pr-page" data-source-id="${escapeAttribute(sourceId(root))}">
${children.map((node) => `    ${renderNode(node)}`).join('\n')}
  </main>
</body>
</html>
`;
}

function renderCss(spec) {
  const root = spec.layoutTree;
  const entries = visibleChildren(root).flatMap((node) => renderableNodeEntries(node, root));
  const rootFill = firstFill(root) ?? '#ffffff';
  return [
    cssBlock('html, body', [
      'margin: 0;',
      'min-height: 100%;',
      'background: #ffffff;'
    ]),
    cssBlock('.pr-page', [
      'position: relative;',
      `width: ${px(root.geometry.width)};`,
      `height: ${px(root.geometry.height)};`,
      `background: ${rootFill};`,
      'overflow: hidden;'
    ]),
    ...entries.map(({ node, parent }) => nodeCss(node, parent))
  ].join('\n\n');
}

export async function generateHtmlUi(spec, { outDir }) {
  // v2 EN: Generated selectors use source ids so v3 repair patches can target them safely.
  // v2 中文：生成选择器使用 source id，便于 v3 修复补丁安全定位。
  await mkdir(outDir, { recursive: true });
  const indexPath = join(outDir, 'index.html');
  const stylesPath = join(outDir, 'styles.css');
  const reportPath = join(outDir, 'generation-report.json');
  const diagnostics = [...(spec.diagnostics ?? [])];
  const files = [
    { path: indexPath, role: 'html' },
    { path: stylesPath, role: 'css' },
    { path: reportPath, role: 'report' }
  ];

  const report = {
    target: 'html',
    files,
    diagnostics,
    sourceLayerIds: spec.layoutTree?.sourceLayerIds ?? []
  };

  await writeFile(indexPath, renderHtml(spec), 'utf8');
  await writeFile(stylesPath, renderCss(spec), 'utf8');
  await writeGenerationReport({ reportPath, report });

  return {
    target: 'html',
    files,
    diagnostics
  };
}
