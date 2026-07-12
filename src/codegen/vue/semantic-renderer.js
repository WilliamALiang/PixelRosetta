import { createHash } from 'node:crypto';
import { assertSafeAssetPath } from '../security.js';
import { escapeAttribute, escapeHtml } from '../shared.js';
import { className } from '../style/css-primitives.js';

export const PRODUCTION_SEMANTIC_THRESHOLD = 0.95;
const ACTIONABLE = new Set(['button', 'input', 'search-field', 'select', 'textarea', 'link', 'tab', 'form']);
const TAGS = { navigation: 'nav', list: 'ul', 'list-item': 'li', table: 'table', 'table-row': 'tr', 'table-header': 'th', 'table-cell': 'td', form: 'form', heading: 'h2', main: 'main', header: 'header', footer: 'footer', section: 'section', text: 'span', card: 'section', layout: 'div' };
const ids = (node) => node.sourceLayerIds?.length ? node.sourceLayerIds : [node.id].filter(Boolean);
const block = (node, code, message) => ({ code, severity: 'block', owner: 'compiler', sourceLayerIds: ids(node), evidenceRefs: node.semanticTag?.evidence ?? [], message });
const result = (overrides = {}) => ({ markup: '', decisions: [], diagnostics: [], intentSources: {}, assetImports: [], componentImports: [], componentProps: {}, ...overrides });
const decision = (node, targetKind) => ({ id: `compiler-${ids(node)[0]}-semantics`, sourceLayerIds: ids(node), category: 'semantics.role', targetKind, status: 'semantic-equivalent', evidenceRefs: node.semanticTag?.evidence ?? [] });
function intent(node) { const sourceIds = ids(node); return { key: `intent_${createHash('sha256').update(JSON.stringify(sourceIds)).digest('hex')}`, sourceIds }; }
function text(node) { return node.text?.runs?.length ? node.text.runs.map((run, index) => `<span data-run-index="${index}">${escapeHtml(run.content ?? '')}</span>`).join('') : escapeHtml(node.text?.content ?? node.name ?? ''); }

export function renderSemanticVueNode({ node, assetBindings = new Map() } = {}) {
  const role = node.semanticTag?.role ?? (node.type === 'text' ? 'text' : 'layout'); const confidence = Number(node.semanticTag?.confidence ?? (node.semanticTag ? 0 : 1));
  if ((node.semanticTag || ACTIONABLE.has(role)) && confidence < PRODUCTION_SEMANTIC_THRESHOLD) return result({ diagnostics: [block(node, 'production.semantic.confidenceLow', `Semantic role ${role} requires confidence at least 0.95.`)] });
  if (role === 'image' || role === 'background') {
    const decorative = role === 'background'; const alt = decorative ? '' : node.altCandidate?.text;
    if (!decorative && (!alt || Number(node.altCandidate?.confidence) < PRODUCTION_SEMANTIC_THRESHOLD)) return result({ diagnostics: [block(node, 'production.accessibility.altUncertain', 'Content image alt is uncertain.')] });
    const path = assertSafeAssetPath(node.asset?.path); const binding = assetBindings.get(path);
    if (!binding) return result({ diagnostics: [block(node, 'production.asset.importBindingMissing', 'Validated asset import binding is missing.')] });
    return result({ markup: `<img class="pr-node ${className(node)}" data-source-layer-ids="${escapeAttribute(ids(node).join(' '))}" :src="${binding.identifier}" alt="${escapeAttribute(alt)}" />`, decisions: [decision(node, decorative ? 'decorative-image' : 'content-image')], assetImports: [binding] });
  }
  const children = (node.children ?? []).filter((child) => child.visible !== false).map((child) => renderSemanticVueNode({ node: child, assetBindings }));
  const diagnostics = children.flatMap((item) => item.diagnostics); if (diagnostics.length) return result({ diagnostics });
  const content = `${node.text ? text(node) : ''}${children.map((item) => item.markup).join('')}`; const common = `class="pr-node ${className(node)}" data-source-layer-ids="${escapeAttribute(ids(node).join(' '))}"`;
  if (role === 'button' || role === 'link' || role === 'tab') { const binding = intent(node); return result({ markup: `<button type="button" ${common} @click="emitIntent('activate', intentSources.${binding.key})">${content}</button>`, decisions: [decision(node, `semantic-${role}-button`), ...children.flatMap((item) => item.decisions)], intentSources: { [binding.key]: binding.sourceIds } }); }
  if (role === 'input' || role === 'search-field') { const binding = intent(node); return result({ markup: `<input ${common} aria-label="${escapeAttribute(node.interaction?.controlLabel ?? node.name ?? role)}" @change="emitIntent('change', intentSources.${binding.key})" />`, decisions: [decision(node, 'semantic-input')], intentSources: { [binding.key]: binding.sourceIds } }); }
  const tag = TAGS[role] ?? 'div'; return result({ markup: `<${tag} ${common}>${content}</${tag}>`, decisions: [decision(node, `semantic-${tag}`), ...children.flatMap((item) => item.decisions)] });
}
