import { assertCssEnum, assertSafeAssetPath, assertSafeCssValue } from '../security.js';
import { className, cssBlock, px } from './css-primitives.js';

export const PRODUCTION_STYLE_SCHEMA_VERSION = 'pixelrosetta.production-style.v1';
const compact = (values) => values.filter((value) => value !== null && value !== undefined && value !== '');

function geometry(node, parent, positioning) {
  const box = node.geometry ?? {}; const base = parent?.geometry ?? { x: 0, y: 0 };
  return [positioning === 'flow' ? 'position: relative;' : 'position: absolute;', positioning === 'flow' ? 'left: auto;' : `left: ${px(Number(box.x ?? 0) - Number(base.x ?? 0))};`, positioning === 'flow' ? 'top: auto;' : `top: ${px(Number(box.y ?? 0) - Number(base.y ?? 0))};`, `width: ${px(box.width ?? 0)};`, `height: ${px(box.height ?? 0)};`, 'box-sizing: border-box;'];
}

function shadow(item, inset = false) { return compact([inset ? 'inset' : null, px(item.x ?? 0), px(item.y ?? 0), px(item.blur ?? 0), px(item.spread ?? 0), assertSafeCssValue(item.color, 'shadow color')]).join(' '); }
function polygon(path) { return path?.type === 'polygon' && path.points?.length >= 3 ? `clip-path: polygon(${path.points.map(({ x, y }) => `${Number((x * 100).toFixed(4))}% ${Number((y * 100).toFixed(4))}%`).join(', ')});` : null; }
function decision(node, category, targetKind) { const ids = node.sourceLayerIds?.length ? node.sourceLayerIds : [node.id].filter(Boolean); return { id: `compiler-${ids[0]}-${category.replaceAll('.', '-')}`, sourceLayerIds: ids, category, targetKind, status: 'exact', evidenceRefs: ids.map((id) => `sketch://${id}`) }; }

export function compileNodeStyle({ node, parent = null, positioning = 'absolute' } = {}) {
  const styles = node.styles ?? {}; const replacement = node.asset?.replacement === true; const fills = replacement ? [] : (styles.fills ?? []); const borders = replacement ? [] : (styles.borders ?? []);
  if (node.asset) assertSafeAssetPath(node.asset.path);
  const shadows = replacement ? [] : [...borders.slice(1).map((item) => `inset 0 0 0 ${px(item.width ?? 0)} ${assertSafeCssValue(item.color, 'border color')}`), ...(styles.shadows ?? []).map((item) => shadow(item)), ...(styles.innerShadows ?? []).map((item) => shadow(item, true))];
  const declarations = compact([
    ...geometry(node, parent, positioning),
    fills.length ? `background: ${fills.map((fill) => assertSafeCssValue(fill, 'fill')).join(', ')};` : null,
    borders[0] ? `border: ${px(borders[0].width ?? 0)} ${assertCssEnum(borders[0].style ?? 'solid', ['solid', 'dashed', 'dotted', 'double'], 'border style')} ${assertSafeCssValue(borders[0].color, 'border color')};` : null,
    shadows.length ? `box-shadow: ${shadows.join(', ')};` : null,
    !replacement && node.shape === 'ellipse' ? 'border-radius: 50%;' : !replacement && typeof styles.radius === 'number' ? `border-radius: ${px(styles.radius)};` : null,
    !replacement && Number(styles.blur?.radius ?? 0) > 0 ? `${styles.blur.type === 'background' ? 'backdrop-filter' : 'filter'}: blur(${px(styles.blur.radius)});` : null,
    !replacement && styles.blendMode ? `mix-blend-mode: ${assertCssEnum(styles.blendMode, ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten'], 'blend mode')};` : null,
    !replacement ? polygon(node.path) : null, node.text?.fontFamily ? `font-family: ${JSON.stringify(assertSafeCssValue(node.text.fontFamily, 'font family'))};` : null,
    node.text?.fontSize ? `font-size: ${px(node.text.fontSize)};` : null, node.text?.fontWeight ? `font-weight: ${node.text.fontWeight};` : null, node.text?.lineHeight ? `line-height: ${px(node.text.lineHeight)};` : null,
    node.text ? 'white-space: pre-wrap;' : null,
    node.asset ? `object-fit: ${assertCssEnum(node.asset.objectFit ?? 'cover', ['cover', 'contain', 'fill', 'none', 'scale-down'], 'object fit')};` : null,
    node.asset ? `object-position: ${assertSafeCssValue(node.asset.objectPosition ?? 'center', 'object position')};` : null,
    typeof node.opacity === 'number' ? `opacity: ${node.opacity};` : null, Number(node.rotation ?? 0) ? `transform: rotate(${node.rotation}deg);` : null
  ]);
  const additionalBlocks = (node.text?.runs ?? []).map((run, index) => ({ selector: `.${className(node)} [data-run-index="${index}"]`, declarations: compact([run.color ? `color: ${assertSafeCssValue(run.color, 'rich-run color')};` : null, run.fontWeight ? `font-weight: ${Number(run.fontWeight)};` : null, run.fontStyle ? `font-style: ${assertCssEnum(run.fontStyle, ['normal', 'italic', 'oblique'], 'rich-run font style')};` : null]) }));
  const decisions = [decision(node, 'layout.geometry', positioning === 'flow' ? 'css-flow' : 'css-absolute'), ...(fills.length ? [decision(node, 'paint.fills', 'css-background-stack')] : []), ...(node.text ? [decision(node, 'text.typography', 'css-typography')] : []), ...(node.text?.runs?.length ? [decision(node, 'text.rich-runs', 'semantic-span-runs')] : []), ...(node.asset ? [decision(node, 'asset.crop', 'css-object-fit')] : [])];
  return { selector: `.${className(node)}`, declarations, inlineStyle: declarations.join(''), additionalBlocks, decisions, diagnostics: [] };
}

function walk(node, parent, output) { if (!node || node.visible === false || node.type === 'slice') return; const value = compileNodeStyle({ node, parent }); output.push(value); if (!node.asset?.replacement) for (const child of node.children ?? []) walk(child, node, output); }
export function compilePageStyles({ pageSpec } = {}) {
  const entries = []; walk(pageSpec.layoutTree, null, entries);
  const variables = [...(pageSpec.tokens?.colors ?? []).map((item) => [`color-${item.id}`, item.value]), ...(pageSpec.tokens?.spacing ?? []).map((item) => [`spacing-${item.id}`, px(item.value)]), ...(pageSpec.tokens?.radii ?? []).map((item) => [`radius-${item.id}`, px(item.value)]), ...(pageSpec.tokens?.opacity ?? []).map((item) => [`opacity-${item.id}`, item.value])].sort(([a], [b]) => a.localeCompare(b));
  return { schemaVersion: PRODUCTION_STYLE_SCHEMA_VERSION, tokensCss: `:root {\n${variables.map(([name, value]) => `  --pr-${name}: ${value};`).join('\n')}\n}\n`, generatedCss: `${entries.flatMap((entry) => [cssBlock(entry.selector, entry.declarations), ...entry.additionalBlocks.map((block) => cssBlock(block.selector, block.declarations))]).join('\n\n')}\n`, decisions: entries.flatMap((entry) => entry.decisions), diagnostics: [] };
}
