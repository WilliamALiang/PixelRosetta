import { writeFile } from 'node:fs/promises';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function escapeAttribute(value) {
  return escapeHtml(value);
}

export function cssIdentifier(value) {
  return String(value ?? 'node')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'node';
}

export function pascalCase(value) {
  const name = String(value ?? 'Component')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join('');
  return /^[A-Z]/.test(name) ? name : `Generated${name}`;
}

export function px(value) {
  return `${Number(value)}px`;
}

export function sourceId(node) {
  return node.sourceLayerIds?.[0] ?? node.id;
}

export function sourceIdsAttr(node) {
  return (node.sourceLayerIds?.length ? node.sourceLayerIds : [sourceId(node)]).join(' ');
}

export function className(node) {
  return `pr-${cssIdentifier(sourceId(node))}`;
}

export function componentNameForNode(node) {
  return pascalCase(sourceId(node));
}

export function firstFill(node) {
  return node.styles?.fills?.[0];
}

export function flattenNodes(node) {
  if (node.asset?.replacement) {
    return [node];
  }
  return [node, ...(node.children ?? []).flatMap(flattenNodes)];
}

export function renderableNodeEntries(node, parent = null, entries = []) {
  if (!node || node.visible === false || node.mask === true) {
    return entries;
  }
  entries.push({ node, parent });
  if (node.asset?.replacement) {
    return entries;
  }
  for (const child of node.children ?? []) {
    renderableNodeEntries(child, node, entries);
  }
  return entries;
}

export function cssBlock(selector, declarations) {
  return `${selector} {\n${declarations.filter(Boolean).map((line) => `  ${line}`).join('\n')}\n}`;
}

export function localGeometry(node, parent = null) {
  if (!parent) {
    return node.geometry;
  }
  return {
    x: node.geometry.x - parent.geometry.x,
    y: node.geometry.y - parent.geometry.y,
    width: node.geometry.width,
    height: node.geometry.height
  };
}

export function geometryDeclarations(node, parent = null) {
  const { x, y, width, height } = localGeometry(node, parent);
  return [
    'position: absolute;',
    `left: ${px(x)};`,
    `top: ${px(y)};`,
    `width: ${px(width)};`,
    `height: ${px(height)};`,
    'box-sizing: border-box;'
  ];
}

export function visualDeclarations(node, parent = null) {
  const declarations = [...geometryDeclarations(node, parent)];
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

export function replacementAssetDeclarations(node, parent = null) {
  const declarations = [
    ...geometryDeclarations(node, parent),
    'object-fit: cover;',
    'object-position: center;'
  ];
  if (typeof node.opacity === 'number') {
    declarations.push(`opacity: ${node.opacity};`);
  }
  if (typeof node.rotation === 'number' && node.rotation !== 0) {
    declarations.push(`transform: rotate(${node.rotation}deg);`);
    declarations.push('transform-origin: center center;');
  }
  return declarations;
}

export function textDeclarations(node, parent = null) {
  const text = node.text ?? {};
  const declarations = [...visualDeclarations(node, parent), 'overflow: hidden;'];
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

export function nodeCss(node, parent = null) {
  const declarations = node.asset?.replacement
    ? replacementAssetDeclarations(node, parent)
    : node.text ? textDeclarations(node, parent) : visualDeclarations(node, parent);
  return cssBlock(`.${className(node)}`, declarations);
}

export function renderPlainText(node, escapeFn = escapeHtml) {
  if (Array.isArray(node.text?.runs) && node.text.runs.length > 0) {
    return node.text.runs.map((run, index) => {
      return `<span data-run-index="${index}">${escapeFn(run.content ?? '')}</span>`;
    }).join('');
  }
  return escapeFn(node.text?.content ?? '');
}

export async function writeGenerationReport({ reportPath, report }) {
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}
