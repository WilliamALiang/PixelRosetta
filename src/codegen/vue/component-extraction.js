import { createHash } from 'node:crypto';
import { pascalCase } from '../shared.js';

function signature(node) { return JSON.stringify({ type: node.type, role: node.semanticTag?.role, width: node.geometry?.width, height: node.geometry?.height, children: (node.children ?? []).map((child) => ({ type: child.type, role: child.semanticTag?.role, text: Boolean(child.text) })) }); }
function textNodes(node, output = []) { if (node.text) output.push(node); for (const child of node.children ?? []) textNodes(child, output); return output; }
export function extractReusableComponents({ pageSpecs = [] } = {}) {
  const groups = new Map();
  for (const page of pageSpecs) for (const node of page.layoutTree?.children ?? []) { const key = signature(node); if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ page, node }); }
  const candidates = [...groups.entries()].filter(([, items]) => items.length > 1).sort(([a], [b]) => a.localeCompare(b)); const used = new Set();
  const components = candidates.map(([key, items]) => { const base = pascalCase(items[0].node.name ?? items[0].node.semanticTag?.role ?? 'Component'); const folded = base.toLowerCase(); const name = used.has(folded) ? `${base}${createHash('sha256').update(key).digest('hex').slice(0, 8)}` : base; used.add(name.toLowerCase()); const templateTexts = textNodes(items[0].node); const props = templateTexts.map((_, index) => ({ name: index ? `label${index + 1}` : 'label', type: 'string', required: true })); return { name, sourceLayerIds: items.flatMap(({ node }) => node.sourceLayerIds ?? [node.id]), props, slots: [{ name: 'default', required: false }], events: [{ name: 'intent', payload: { type: "'activate' | 'change' | 'submit'", sourceLayerIds: 'string[]' } }], textBindings: templateTexts.map((node, index) => ({ nodeId: node.id, propName: props[index].name })), occurrences: items.map(({ page, node }) => ({ pageId: page.metadata?.page?.id, nodeId: node.id, props: Object.fromEntries(textNodes(node).map((item, index) => [props[index].name, item.text?.content ?? ''])) })) }; });
  return { schemaVersion: 'pixelrosetta.component-extraction.v1', components };
}
