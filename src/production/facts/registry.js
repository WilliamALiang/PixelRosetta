export const SKETCH_FACT_REGISTRY_VERSION = 'pixelrosetta.sketch-fact-registry.v1';

const LAYERS = ['artboard','frame','graphic','group','text','shapeGroup','rectangle','oval','shapePath','polygon','triangle','star','bitmap','symbolMaster','symbolInstance','slice','hotspot'];
const DEFINITIONS = [
  ['document.identity','document',['_class','do_objectID','name']], ['page.identity','page',['_class','do_objectID','name']], ['canvas.color-space','document',['colorSpace','documentData.colorSpace']], ['layer.identity',LAYERS,['_class','do_objectID','name']],
  ['shape.geometry','shapeGroup',['frame','points[]','rotation']], ['shape.boolean-operation','shapeGroup',['booleanOperation']], ['layout.constraints',LAYERS,['resizingConstraint','resizingType','constrainProportions']], ['layout.stack','MSImmutableStackLayout',['axis','gap','padding','alignment']], ['layout.freeform','MSImmutableFreeformGroupLayout',['_class']],
  ['paint.fill','fill',['style.fills[].color','style.fills[].isEnabled']], ['paint.gradient','gradient',['style.fills[].gradient.gradientType','style.fills[].gradient.stops[]']], ['paint.image-fill','image',['style.fills[].image._ref']], ['paint.border','border',['style.borders[].color','style.borders[].thickness']], ['paint.shadow','shadow',['style.shadows[].color','style.shadows[].blurRadius']], ['paint.inner-shadow','innerShadow',['style.innerShadows[].color','style.innerShadows[].blurRadius']],
  ['effect.blur','blur',['style.blur.type','style.blur.radius']], ['effect.blend','contextSettings',['style.contextSettings.blendMode']], ['mask.clipping',LAYERS,['hasClippingMask','clippingMaskMode']], ['typography.font','text',['attributedString.attributes[].attributes.MSAttributedStringFontAttribute.attributes.name','attributedString.attributes[].attributes.MSAttributedStringFontAttribute.attributes.size']], ['typography.rich-text','text',['attributedString.string','attributedString.attributes[]']],
  ['symbol.master','symbolMaster',['symbolID','allowsOverrides']], ['symbol.instance','symbolInstance',['symbolID','scale']], ['symbol.override','overrideValue',['overrideValues[].overrideName','overrideValues[].value']], ['library.reference','foreignSymbol',['libraryID','sourceLibraryName']], ['style.shared','sharedStyle',['sharedStyleID','value']], ['swatch.reference','swatch',['swatchID','referencingColor']],
  ['asset.bitmap','bitmap',['image._ref']], ['asset.export',LAYERS,['exportOptions.exportFormats[]']], ['asset.resource-artboard','artboard',['isResourceArtboard']], ['prototype.viewport','MSImmutablePrototypeViewport',['width','height']], ['prototype.flow','flow',['flow.targetArtboardID','flow.animationType']]
];

function parser({ value, sourcePath, concreteIndex }) { return { value: structuredClone(value), sourcePath, ...(Number.isInteger(concreteIndex) ? { order: concreteIndex } : {}) }; }
function entry(category, className, propertyPaths) {
  const id = category;
  return Object.freeze({ id, match: Object.freeze({ classNames: Object.freeze(Array.isArray(className) ? [...className] : [className]), propertyPaths: Object.freeze(propertyPaths) }), formatPolicy: 'proven-exact-tuple', parser, category, pageSpecRepresentation: `facts.${category}`, vueRepresentations: Object.freeze([]), nativeAssetEligibility: category.startsWith('asset.') ? 'required' : 'never', productionImpact: category.startsWith('prototype.') ? 'informational' : 'required', statusHint: category.startsWith('prototype.') ? 'out-of-scope' : null, fixtureIds: Object.freeze({ normal: `synthetic:${id}:normal`, boundary: `synthetic:${id}:boundary`, malformed: `synthetic:${id}:malformed` }) });
}

const fillType = Object.freeze({ ...entry('paint.fill', 'fill', ['style.fills[].fillType']), id: 'paint.fill.type', match: Object.freeze({ classNames: Object.freeze(['fill']), propertyPaths: Object.freeze(['style.fills[].fillType']), values: Object.freeze([0,1,4,'color','gradient','pattern','image']) }), fixtureIds: Object.freeze({ normal: 'synthetic:paint.fill.type:normal', boundary: 'synthetic:paint.fill.type:boundary', malformed: 'synthetic:paint.fill.type:malformed' }) });
export const SKETCH_FACT_REGISTRY = Object.freeze([...DEFINITIONS.map((value) => entry(...value)).filter(({ id }) => id !== 'paint.fill'), fillType].sort((a,b) => a.id.localeCompare(b.id)));

export function validateSketchFactRegistry(registry) {
  const diagnostics = []; const ids = new Set();
  for (const item of registry ?? []) { if (ids.has(item.id)) diagnostics.push({ code: 'registry.idDuplicate', id: item.id }); ids.add(item.id); if (item.formatPolicy !== 'proven-exact-tuple') diagnostics.push({ code: 'registry.formatPolicy', id: item.id }); if (typeof item.parser !== 'function') diagnostics.push({ code: 'registry.parser', id: item.id }); if (!item.match?.classNames?.length || !item.match?.propertyPaths?.length) diagnostics.push({ code: 'registry.matcher', id: item.id }); if (!item.fixtureIds || ['normal','boundary','malformed'].some((key) => !item.fixtureIds[key]?.startsWith('synthetic:'))) diagnostics.push({ code: 'registry.syntheticFixtures', id: item.id }); }
  diagnostics.sort((a,b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id)); return { valid: diagnostics.length === 0, diagnostics };
}

export function registryEntryFor({ className, propertyPath, value, compatibility, registry = SKETCH_FACT_REGISTRY } = {}) {
  if (compatibility?.status !== 'supported' || value === undefined) return null;
  const matches = registry.filter((item) => (item.match.classNames.includes('*') || item.match.classNames.includes(className)) && item.match.propertyPaths.includes(propertyPath) && (!item.match.values || item.match.values.some((allowed) => Object.is(allowed, value))));
  return matches.length === 1 ? matches[0] : null;
}
