export const COMPONENT_BINDING_PROTOCOL_VERSION = 'pixelrosetta.component-binding.v1';
export const DEFAULT_BINDING_THRESHOLD = 0.82;

export function normalizeBindingConfig(config = {}) {
  const libraries = Array.isArray(config.componentLibraries) ? config.componentLibraries : [];
  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    threshold: typeof config.threshold === 'number' ? config.threshold : DEFAULT_BINDING_THRESHOLD,
    componentLibraries: libraries
      .map((library) => ({
        id: library.id,
        priority: typeof library.priority === 'number' ? library.priority : 0
      }))
      .filter((library) => library.id)
      .sort((a, b) => b.priority - a.priority),
    overrides: Array.isArray(config.overrides) ? config.overrides : [],
    disable: Array.isArray(config.disable) ? config.disable : [],
    style: config.style ?? {}
  };
}

export function libraryBinding({
  library,
  component,
  importSpec,
  props = {},
  attrs = {},
  slots = {},
  confidence,
  reasons = [],
  candidates = []
}) {
  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    kind: 'library-component',
    library,
    component,
    import: importSpec,
    props,
    attrs,
    slots,
    confidence,
    fallback: false,
    reasons,
    candidates
  };
}

export function bindingFallback({
  node,
  element = 'div',
  className = null,
  confidence = 0,
  reasons = [],
  candidates = [],
  assetFallback = null
}) {
  return {
    protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
    kind: 'dom-fallback',
    element,
    className,
    sourceLayerIds: node.sourceLayerIds ?? [],
    confidence,
    fallback: true,
    reasons,
    candidates,
    ...(assetFallback ? { assetFallback } : {})
  };
}
