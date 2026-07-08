import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  className,
  componentNameForNode,
  cssBlock,
  escapeAttribute,
  firstFill,
  nodeCss,
  px,
  renderableNodeEntries,
  renderPlainText,
  sourceId,
  writeGenerationReport
} from './shared.js';

function escapeJsx(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderText(node) {
  return renderPlainText(node, escapeJsx);
}

function visibleChildren(node) {
  return (node.children ?? []).filter((child) => child.visible !== false && child.mask !== true);
}

function renderElement(node, depth = 6) {
  const id = escapeAttribute(sourceId(node));
  const classAttr = `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img className="${classAttr}" data-source-id="${id}" src="${escapeAttribute(node.asset.path)}" alt="" />`;
  }
  if (node.text?.content) {
    return `<div className="${classAttr}" data-source-id="${id}">${renderText(node)}</div>`;
  }
  const children = visibleChildren(node);
  if (children.length === 0) {
    return `<div className="${classAttr}" data-source-id="${id}"></div>`;
  }
  const indent = ' '.repeat(depth);
  return `<div className="${classAttr}" data-source-id="${id}">
${children.map((child) => `${' '.repeat(depth + 2)}${renderElement(child, depth + 2)}`).join('\n')}
${indent}</div>`;
}

function renderApp(spec) {
  const root = spec.layoutTree;
  const nodes = visibleChildren(root);
  return `import './styles.css';

export default function App() {
  return (
    <main className="pr-page" data-source-id="${sourceId(root)}">
${nodes.map((node) => `      ${renderElement(node)}`).join('\n')}
    </main>
  );
}
`;
}

function renderComponentProfile(spec) {
  const root = spec.layoutTree;
  const nodes = visibleChildren(root);
  const components = nodes.map((node) => {
    const name = componentNameForNode(node);
    return `function ${name}() {\n  return (${renderElement(node)});\n}`;
  }).join('\n\n');

  return `import './styles.css';\n\n${components}\n\nexport default function App() {\n  return (\n    <main className="pr-page" data-source-id="${sourceId(root)}">\n${nodes.map((node) => `      <${componentNameForNode(node)} />`).join('\n')}\n    </main>\n  );\n}\n`;
}

function renderCss(spec) {
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const entries = visibleChildren(root).flatMap((node) => renderableNodeEntries(node, root));
  return [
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

export async function generateReactUi(spec, { outDir, profile = 'absolute' }) {
  // v4 EN: React profiles change structure only; source ids remain stable across profiles.
  // v4 中文：React profile 只改变代码结构；source id 在不同 profile 中保持稳定。
  await mkdir(outDir, { recursive: true });
  const appPath = join(outDir, 'App.jsx');
  const stylesPath = join(outDir, 'styles.css');
  const reportPath = join(outDir, 'generation-report.json');
  const diagnostics = [...(spec.diagnostics ?? [])];
  const files = [
    { path: appPath, role: 'react' },
    { path: stylesPath, role: 'css' },
    { path: reportPath, role: 'report' }
  ];

  await writeFile(appPath, profile === 'component' ? renderComponentProfile(spec) : renderApp(spec), 'utf8');
  await writeFile(stylesPath, renderCss(spec), 'utf8');
  await writeGenerationReport({
    reportPath,
    report: {
      target: 'react',
      profile,
      files,
      diagnostics,
      sourceLayerIds: spec.layoutTree?.sourceLayerIds ?? []
    }
  });

  return {
    target: 'react',
    profile,
    files,
    diagnostics
  };
}
