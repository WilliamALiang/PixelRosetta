import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function cssIdentifier(value) {
  return String(value ?? 'node')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'node';
}

function px(value) {
  return `${Number(value)}px`;
}

function replaceDeclaration(block, property, value) {
  const declaration = `${property}: ${value};`;
  const pattern = new RegExp(`${property}:\\s*[^;]+;`);
  return pattern.test(block) ? block.replace(pattern, declaration) : `${block.trimEnd()}\n  ${declaration}\n`;
}

// v4 EN: Keep the repair surface explicit so HTML repair stays bounded and deterministic.
// v4 中文：显式列出 v4 修复类型，保证 HTML 修复范围可控且确定。
const supportedPatchTypes = [
  'css-geometry',
  'css-fill',
  'css-opacity',
  'css-border',
  'css-radius',
  'css-text',
  'css-shadow',
  'css-z-index'
];

function patchBlock(block, suggestion) {
  if (suggestion.patchType === 'css-geometry') {
    return [
      ['left', px(suggestion.patch.left)],
      ['top', px(suggestion.patch.top)],
      ['width', px(suggestion.patch.width)],
      ['height', px(suggestion.patch.height)]
    ].reduce((current, [property, value]) => replaceDeclaration(current, property, value), block);
  }
  if (suggestion.patchType === 'css-fill') {
    return replaceDeclaration(block, 'background', suggestion.patch.background);
  }
  if (suggestion.patchType === 'css-opacity') {
    return replaceDeclaration(block, 'opacity', suggestion.patch.opacity);
  }
  if (suggestion.patchType === 'css-radius') {
    return replaceDeclaration(block, 'border-radius', px(suggestion.patch.radius));
  }
  if (suggestion.patchType === 'css-border') {
    return replaceDeclaration(
      block,
      'border',
      `${px(suggestion.patch.width)} ${suggestion.patch.style ?? 'solid'} ${suggestion.patch.color}`
    );
  }
  if (suggestion.patchType === 'css-shadow') {
    return replaceDeclaration(block, 'box-shadow', suggestion.patch.value);
  }
  if (suggestion.patchType === 'css-z-index') {
    return replaceDeclaration(block, 'z-index', suggestion.patch.zIndex);
  }
  if (suggestion.patchType === 'css-text') {
    return [
      ['font-size', suggestion.patch.fontSize === undefined ? undefined : px(suggestion.patch.fontSize)],
      ['line-height', suggestion.patch.lineHeight === undefined ? undefined : px(suggestion.patch.lineHeight)],
      ['font-weight', suggestion.patch.fontWeight]
    ].filter(([, value]) => value !== undefined).reduce(
      (current, [property, value]) => replaceDeclaration(current, property, value),
      block
    );
  }
  return block;
}

function applySuggestion(css, suggestion) {
  const sourceId = suggestion.sourceLayerIds?.[0];
  const selector = `.pr-${cssIdentifier(sourceId)}`;
  const start = css.indexOf(`${selector} {`);
  if (start === -1) {
    return { css, applied: false, reason: `Missing selector ${selector}` };
  }

  const end = css.indexOf('\n}', start);
  if (end === -1) {
    return { css, applied: false, reason: `Malformed CSS block for ${selector}` };
  }

  const before = css.slice(0, start);
  const block = css.slice(start, end + 2);
  const after = css.slice(end + 2);
  return {
    css: `${before}${patchBlock(block, suggestion)}${after}`,
    applied: true,
    selector
  };
}

export async function applyHtmlRepairPlan({ generatedDir, repairPlan, maxPatches = 5 }) {
  // v3 EN: Apply only bounded, source-matched repairs to generated HTML/CSS artifacts.
  // v3 中文：只对生成物执行有数量上限且能匹配 source id 的修复。
  const cssPath = join(generatedDir, 'styles.css');
  let css = await readFile(cssPath, 'utf8');
  const applied = [];
  const skipped = [];
  const diagnostics = [];

  for (const suggestion of repairPlan.suggestions ?? []) {
    if (applied.length >= maxPatches) {
      skipped.push({ id: suggestion.id, reason: 'maxPatches limit reached' });
      continue;
    }
    if (!supportedPatchTypes.includes(suggestion.patchType)) {
      skipped.push({ id: suggestion.id, reason: `Unsupported patch type: ${suggestion.patchType}` });
      continue;
    }

    const result = applySuggestion(css, suggestion);
    if (!result.applied) {
      skipped.push({ id: suggestion.id, reason: result.reason });
      continue;
    }

    css = result.css;
    applied.push({ id: suggestion.id, selector: result.selector, patchType: suggestion.patchType });
  }

  await writeFile(cssPath, css, 'utf8');
  const report = {
    applied,
    skipped,
    diagnostics,
    reportPath: join(generatedDir, 'repair-report.json')
  };
  await writeFile(report.reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return report;
}
