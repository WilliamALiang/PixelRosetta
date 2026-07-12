import { createProductionDiagnostic } from '../diagnostics.js';
import { SKETCH_FACT_REGISTRY, registryEntryFor } from './registry.js';

const LAYER_CLASSES = new Set(['artboard','frame','graphic','group','text','shapeGroup','rectangle','oval','shapePath','polygon','triangle','star','bitmap','symbolMaster','symbolInstance','slice','hotspot']);
const STYLE_CLASSES = new Set(['fill','border','shadow','innerShadow','blur','contextSettings']);
const canonicalPath = (segments) => segments.reduce((value, segment) => value + (Number.isInteger(segment) ? '[]' : value ? `.${segment}` : segment), '');
const pointer = (segments) => `/${segments.map((value) => String(value).replaceAll('~','~0').replaceAll('/','~1')).join('/')}`;
const unique = (values) => [...new Set(values)].sort();
function pageSpecIds(root) { const ids = []; const visit = (node) => { ids.push(...(node?.sourceIds ?? [])); if (node?.sourceId) ids.push(node.sourceId); for (const child of node?.children ?? []) visit(child); }; visit(root); return unique(ids); }
function diagnostic(fact) { return createProductionDiagnostic({ code: fact.category === 'unknown.class' ? 'production.sketch.classUnsupported' : 'production.fact.unsupported', severity: fact.productionImpact === 'informational' ? 'info' : 'block', owner: 'importer', retryable: false, message: fact.reason, sourceLayerIds: fact.sourceLayerIds, evidenceRefs: fact.evidenceRefs, remediation: { action: 'replace-unsupported-source-fact', requiredInputs: [fact.sourceKind] } }); }

export function scanSketchSourceFacts({ design, registry = SKETCH_FACT_REGISTRY, selection = {}, maxLayers = 100_000 } = {}) {
  if (!design?.sketchSource) throw new Error('design.sketchSource is required');
  if (design.compatibility?.status !== 'supported') return { observations: [], unsupportedFacts: [], diagnostics: [...(design.compatibility?.diagnostics ?? [])], sourceIds: [], coverage: { visibleLayerIds: [], enabledStyleRefs: [], pageSpecSourceIds: pageSpecIds(design.root) } };
  const observations = []; const unsupportedFacts = []; const diagnostics = []; const sourceIds = []; const visibleLayerIds = []; const enabledStyleRefs = []; const unsupportedKeys = new Set(); const layerIds = new Set(); const selected = new Set(selection.artboardIds ?? []); let layerCount = 0;
  const evidence = (context, path) => `sketch://${context.pageId ?? 'document'}/${context.layerId ?? 'root'}#${pointer(path)}`;
  function unsupported(context, className, propertyPath, value, path) {
    const classKnown = registry.some((entry) => entry.match.classNames.includes('*') || entry.match.classNames.includes(className)); const pathKnown = registry.some((entry) => (entry.match.classNames.includes('*') || entry.match.classNames.includes(className)) && entry.match.propertyPaths.includes(propertyPath));
    const category = propertyPath.endsWith('_class') && !classKnown ? 'unknown.class' : pathKnown ? 'unknown.enum' : 'unknown.property'; const sourceKind = category === 'unknown.class' ? String(value ?? className ?? 'missing-class') : category === 'unknown.enum' ? `${propertyPath}=${JSON.stringify(value)}` : propertyPath; const fact = { sourceLayerIds: context.layerId ? [context.layerId] : [], sourceKind, category, reason: `No v15.2 registry entry covers ${sourceKind} for the exact compatibility tuple.`, productionImpact: context.enabled === false ? 'informational' : 'required', evidenceRefs: [evidence(context, path)] }; const key = JSON.stringify(fact); if (!unsupportedKeys.has(key)) { unsupportedKeys.add(key); unsupportedFacts.push(fact); diagnostics.push(diagnostic(fact)); }
  }
  function visit(value, context, path, entityBase, classBase) {
    if (Array.isArray(value)) { value.forEach((item,index) => visit(item, context, [...path,index], entityBase, classBase)); return; }
    if (value && typeof value === 'object') {
      const className = typeof value._class === 'string' ? value._class : context.className; const layerId = typeof value.do_objectID === 'string' ? value.do_objectID : context.layerId; const pageId = className === 'page' && value.do_objectID ? value.do_objectID : context.pageId; const artboardId = className === 'artboard' && value.do_objectID ? value.do_objectID : context.artboardId;
      if (className === 'artboard' && selected.size && !selected.has(artboardId)) return;
      const next = { className, layerId, pageId, artboardId, enabled: context.enabled !== false && value.isEnabled !== false }; const startsEntity = Boolean(value.do_objectID) || className === 'document' || className === 'page'; const nextEntity = startsEntity ? path : entityBase; const nextClass = typeof value._class === 'string' ? path : classBase;
      if (typeof value.do_objectID === 'string') { layerCount += 1; if (layerCount > maxLayers) throw new Error(`Sketch layer limit exceeded: ${maxLayers}`); sourceIds.push(value.do_objectID); if (LAYER_CLASSES.has(className) && value.isVisible !== false) visibleLayerIds.push(value.do_objectID); if (layerIds.has(value.do_objectID)) unsupported(next, className, 'do_objectID', value.do_objectID, path); layerIds.add(value.do_objectID); }
      if (STYLE_CLASSES.has(className) && next.enabled) enabledStyleRefs.push(evidence(next,path));
      for (const key of Object.keys(value).sort()) visit(value[key], next, [...path,key], nextEntity, nextClass); return;
    }
    const paths = unique([canonicalPath(path.slice(entityBase.length)), canonicalPath(path.slice(classBase.length))]); let entry = null; let matched = paths[0]; for (const candidate of paths) { entry = registryEntryFor({ className: context.className, propertyPath: candidate, value, compatibility: design.compatibility, registry }); if (entry) { matched = candidate; break; } }
    if (!entry) { unsupported(context, context.className, paths[0], value, path); return; }
    try { const parsed = entry.parser({ value, sourcePath: pointer(path), concreteIndex: [...path].reverse().find(Number.isInteger) }); observations.push({ registryEntryId: entry.id, sourceLayerIds: context.layerId ? [context.layerId] : [], category: entry.category, sourceKind: context.className, targetKind: entry.vueRepresentations[0] ?? entry.pageSpecRepresentation, productionImpact: context.enabled === false ? 'informational' : entry.productionImpact, sourcePath: pointer(path), canonicalPropertyPath: matched, evidenceRefs: [evidence(context,path)], statusHint: entry.statusHint ?? parsed.statusHint ?? null, pageSpecRepresentation: entry.pageSpecRepresentation, vueRepresentations: [...entry.vueRepresentations], nativeAssetEligibility: entry.nativeAssetEligibility, parsed }); } catch { unsupported(context, context.className, matched, value, path); }
  }
  visit(design.sketchSource.document, { className:'document',layerId:null,pageId:null,artboardId:null,enabled:true }, [], [], []); for (const [index,page] of design.sketchSource.pages.entries()) visit(page, { className:'page',layerId:null,pageId:null,artboardId:null,enabled:true }, ['pages',index], ['pages',index], ['pages',index]);
  observations.sort((a,b) => a.sourcePath.localeCompare(b.sourcePath) || a.registryEntryId.localeCompare(b.registryEntryId)); unsupportedFacts.sort((a,b) => a.sourceKind.localeCompare(b.sourceKind) || a.evidenceRefs[0].localeCompare(b.evidenceRefs[0])); diagnostics.sort((a,b) => a.id.localeCompare(b.id));
  return { observations, unsupportedFacts, diagnostics, sourceIds: unique(sourceIds), coverage: { visibleLayerIds: unique(visibleLayerIds), enabledStyleRefs: unique(enabledStyleRefs), pageSpecSourceIds: pageSpecIds(design.root) } };
}
