import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function escapeJsx(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeJsxAttribute(value) {
  return escapeJsx(value).replace(/"/g, '&quot;');
}

function cssIdentifier(value) {
  return String(value ?? 'node')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'node';
}

function pascalCase(value) {
  const name = String(value ?? 'Component')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join('');
  return /^[A-Z]/.test(name) ? name : `Generated${name}`;
}

function px(value) {
  return `${Number(value)}px`;
}

function sourceId(node) {
  return node.sourceLayerIds?.[0] ?? node.id;
}

function componentNameForNode(node) {
  return pascalCase(sourceId(node));
}

function className(node) {
  return `pr-${cssIdentifier(sourceId(node))}`;
}

function firstFill(node) {
  return node.styles?.fills?.[0];
}

function flattenNodes(node) {
  return [node, ...(node.children ?? []).flatMap(flattenNodes)];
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
  const fill = firstFill(node);
  const declarations = [...geometryDeclarations(node)];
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

function renderText(node) {
  if (Array.isArray(node.text?.runs) && node.text.runs.length > 0) {
    return node.text.runs.map((run, index) => {
      return `<span data-run-index="${index}">${escapeJsx(run.content ?? '')}</span>`;
    }).join('');
  }

  return escapeJsx(node.text?.content ?? '');
}

function renderElement(node) {
  const id = escapeJsxAttribute(sourceId(node));
  const classAttr = `pr-node ${className(node)}`;
  if (node.asset?.path) {
    return `<img className="${classAttr}" data-source-id="${id}" src="${escapeJsxAttribute(node.asset.path)}" alt="" />`;
  }
  return `<div className="${classAttr}" data-source-id="${id}">${renderText(node)}</div>`;
}

function renderApp(spec) {
  const root = spec.layoutTree;
  const nodes = (root.children ?? []).flatMap(flattenNodes);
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
  const nodes = (root.children ?? []).flatMap(flattenNodes);
  const components = nodes.map((node) => {
    const name = componentNameForNode(node);
    return `function ${name}() {\n  return (${renderElement(node)});\n}`;
  }).join('\n\n');

  return `import './styles.css';\n\n${components}\n\nexport default function App() {\n  return (\n    <main className="pr-page" data-source-id="${sourceId(root)}">\n${nodes.map((node) => `      <${componentNameForNode(node)} />`).join('\n')}\n    </main>\n  );\n}\n`;
}

function renderCss(spec) {
  const root = spec.layoutTree;
  const rootFill = firstFill(root) ?? '#ffffff';
  const nodes = (root.children ?? []).flatMap(flattenNodes);
  return [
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
  await writeFile(reportPath, `${JSON.stringify({
    target: 'react',
    profile,
    files,
    diagnostics,
    sourceLayerIds: spec.layoutTree?.sourceLayerIds ?? []
  }, null, 2)}\n`, 'utf8');

  return {
    target: 'react',
    profile,
    files,
    diagnostics
  };
}
