import { className } from '../style/css-primitives.js';

export const PRODUCTION_RESPONSIVE_SCHEMA_VERSION = 'pixelrosetta.production-responsive.v1';
const viewports = [320, 768, 1024, 1440];
const pct = (value, total) => `${Number(((Number(value) / Number(total)) * 100).toFixed(4))}%`;

export function compileProductionResponsiveLayout({ pageSpec, fixedCanvas = null } = {}) {
  const root = pageSpec?.layoutTree; const decisions = []; const diagnostics = []; const blocks = [];
  if (!root?.geometry?.width) return { schemaVersion: PRODUCTION_RESPONSIVE_SCHEMA_VERSION, status: 'blocked', viewports, css: '', decisions, diagnostics: [{ code: 'production.responsive.evidenceInsufficient', severity: 'block', sourceLayerIds: [] }] };
  if (fixedCanvas?.authorized === true && fixedCanvas.factIds?.length && fixedCanvas.evidenceRefs?.length) {
    return { schemaVersion: PRODUCTION_RESPONSIVE_SCHEMA_VERSION, status: 'pass', viewports, css: `.${className(root)} { min-width: ${root.geometry.width}px; }\n`, decisions: [{ sourceLayerIds: root.sourceLayerIds ?? [root.id], category: 'responsive.fixed-canvas', targetKind: 'css-min-width', status: 'exact', factIds: fixedCanvas.factIds, evidenceRefs: fixedCanvas.evidenceRefs }], diagnostics: [] };
  }
  for (const node of root.children ?? []) {
    const constraints = node.layoutHints?.constraints;
    if (!constraints) { diagnostics.push({ code: 'production.responsive.evidenceInsufficient', severity: 'block', sourceLayerIds: node.sourceLayerIds ?? [node.id], message: 'Responsive behavior lacks explicit constraints or authorized variants.' }); continue; }
    const lines = [];
    if (constraints.left) lines.push(`left: ${pct(node.geometry.x - root.geometry.x, root.geometry.width)};`);
    if (constraints.right) lines.push(`right: ${pct(root.geometry.width - (node.geometry.x - root.geometry.x + node.geometry.width), root.geometry.width)};`);
    if (constraints.top) lines.push(`top: ${pct(node.geometry.y - root.geometry.y, root.geometry.height)};`);
    blocks.push(`.${className(node)} { ${lines.join(' ')} }`); decisions.push({ sourceLayerIds: node.sourceLayerIds ?? [node.id], category: 'responsive.constraints', targetKind: 'css-fluid-constraints', status: 'exact', evidenceRefs: [`sketch://${node.sourceLayerIds?.[0] ?? node.id}`] });
  }
  return { schemaVersion: PRODUCTION_RESPONSIVE_SCHEMA_VERSION, status: diagnostics.length ? 'blocked' : 'pass', viewports, css: diagnostics.length ? '' : `${blocks.join('\n')}\n`, decisions, diagnostics };
}
