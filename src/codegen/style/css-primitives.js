export function cssIdentifier(value) { return String(value ?? 'node').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'node'; }
export function px(value) { return `${Number(value)}px`; }
export function sourceId(node) { return node.sourceLayerIds?.[0] ?? node.id; }
export function className(node) { return `pr-${cssIdentifier(sourceId(node))}`; }
export function cssBlock(selector, declarations) { return `${selector} {\n${declarations.filter(Boolean).map((line) => `  ${line}`).join('\n')}\n}`; }
