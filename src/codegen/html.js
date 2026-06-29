import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// v2 EN: HTML generation emits source-traceable static artifacts from Page Spec only.
// v2 中文：HTML 生成器只基于 Page Spec 输出可追踪来源的静态产物。
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cssIdentifier(value) {
  return String(value ?? 'node')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'node';
}

function px(value) {
  return `${Number(value)}px`;
}

function sourceId(node) {
  return node.sourceLayerIds?.[0] ?? node.id;
}

function className(node) {
  return `pr-${cssIdentifier(sourceId(node))}`;
}

function firstFill(node) {
  return node.styles?.fills?.[0];
}

function cssBlock(selector, declarations) {
  return `${selector} {\n${declarations.filter(Boolean).map((line) => `  ${line}`).join('\n')}\n}`;
}

function geometryDeclarations(node) {
  const { x, y, width, height } = node.geometry;
  return [
    'position: absolute;',
    `left: ${px(x)};`,
    `top: ${px(y)};`,
    `width: ${px(width)};`,
    `height: ${px(height)};`,
    'box-sizing: border-box;'
  ];
}

function visualDeclarations(node) {
  const declarations = [...geometryDeclarations(node)];
  const fill = firstFill(node);
  if (fill) {
    declarations.push(`background: ${fill};`);
  }
  if (typeof node.opacity === 'number') {
    declarations.push(`opacity: ${node.opacity};`);
  }
  if (node.shape === 'ellipse') {
    declarations.push('border-radius: 50%;');
  } else if (typeof node.styles?.radius === 'number') {
    declarations.push(`border-radius: ${px(node.styles.radius)};`);
  }
  const border = node.styles?.borders?.[0];
  if (border) {
    declarations.push(`border: ${px(border.width)} ${border.style ?? 'solid'} ${border.color};`);
  }
  if (typeof node.rotation === 'number' && node.rotation !== 0) {
    declarations.push(`transform: rotate(${node.rotation}deg);`);
    declarations.push('transform-origin: center center;');
  }
  return declarations;
}

function textDeclarations(node) {
  const text = node.text ?? {};
  const declarations = [...visualDeclarations(node), 'overflow: hidden;'];
  if (text.fontFamily) {
    declarations.push(`font-family: ${JSON.stringify(text.fontFamily)};`);
  }
  if (text.fontSize) {
    declarations.push(`font-size: ${px(text.fontSize)};`);
  }
  if (text.fontWeight) {
    declarations.push(`font-weight: ${text.fontWeight};`);
  }
  if (text.lineHeight) {
    declarations.push(`line-height: ${px(text.lineHeight)};`);
  }
  if (text.textAlign) {
    declarations.push(`text-align: ${text.textAlign};`);
  }
  const fill = firstFill(node);
  if (fill) {
    declarations.push(`color: ${fill};`);
    declarations.push('background: transparent;');
  }
  return declarations;
}

function nodeCss(node) {
  const declarations = node.text ? textDeclarations(node) : visualDeclarations(node);
  return cssBlock(`.${className(node)}`, declarations);
}

function flattenNodes(node) {
  return [node, ...(node.children ?? []).flatMap(flattenNodes)];
}

function renderNode(node) {
  const id = escapeHtml(sourceId(node));
  const classes = `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img class="${classes}" data-source-id="${id}" src="${escapeHtml(node.asset.path)}" alt="" />`;
  }
  if (node.text?.content) {
    return `<div class="${classes}" data-source-id="${id}">${escapeHtml(node.text.content)}</div>`;
  }
  return `<div class="${classes}" data-source-id="${id}"></div>`;
}

function renderHtml(spec) {
  const root = spec.layoutTree;
  const title = spec.metadata?.page?.name ?? 'PixelRosetta Generated UI';
  const children = (root.children ?? []).flatMap(flattenNodes);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="pr-page" data-source-id="${escapeHtml(sourceId(root))}">
${children.map((node) => `    ${renderNode(node)}`).join('\n')}
  </main>
</body>
</html>
`;
}

function renderCss(spec) {
  const root = spec.layoutTree;
  const nodes = (root.children ?? []).flatMap(flattenNodes);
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
    ...nodes.map(nodeCss)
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
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return {
    target: 'html',
    files,
    diagnostics
  };
}
