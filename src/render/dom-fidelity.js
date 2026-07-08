export const FIDELITY_STATUSES = [
  'exact',
  'asset-exact',
  'semantic-equivalent',
  'approximate',
  'unsupported'
];

function matrixEntry(category, sketchFacts, target, defaultStatus) {
  return { category, sketchFacts, target, defaultStatus };
}

export const DOM_FIDELITY_MATRIX = [
  matrixEntry('document-color-profile', ['document.colorSpace', 'meta.colorProfile'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('page-artboard-selection', ['page', 'artboard', 'selection'], { metadata: true }, 'exact'),
  matrixEntry('root-artboard', ['artboard', 'frame'], { domTag: 'main', cssProperties: ['width', 'height', 'background', 'overflow'] }, 'exact'),
  matrixEntry('group-container', ['group', 'symbolInstance'], { domTag: 'div', cssProperties: ['position', 'left', 'top', 'width', 'height', 'opacity', 'transform'] }, 'exact'),
  matrixEntry('symbol-overrides', ['symbolInstance.overrides'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('visibility-locking', ['isVisible', 'isLocked'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('nested-coordinate-space', ['frame', 'group.frame', 'symbol.frame', 'mask.frame'], { cssProperties: ['position', 'left', 'top', 'width', 'height'] }, 'exact'),
  matrixEntry('text', ['text'], { domTag: 'div', cssProperties: ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-decoration-line', 'color'] }, 'exact'),
  matrixEntry('rich-text-runs', ['attributedString.attributes'], { domTag: 'span', cssProperties: ['font-family', 'font-size', 'font-weight', 'color'] }, 'exact'),
  matrixEntry('bitmap-image', ['bitmap'], { domTag: 'img', cssProperties: ['width', 'height', 'object-fit', 'object-position'] }, 'asset-exact'),
  matrixEntry('bitmap-density', ['image._ref', 'exportOptions.scale'], { metadata: true, cssProperties: ['width', 'height'] }, 'exact'),
  matrixEntry('replacement-cut-asset', ['slice', 'exportable resource bitmap'], { domTag: 'img', cssProperties: ['width', 'height', 'object-fit', 'object-position'] }, 'asset-exact'),
  matrixEntry('rectangle', ['rectangle'], { domTag: 'div', cssProperties: ['background', 'border', 'box-shadow'] }, 'exact'),
  matrixEntry('rounded-rectangle', ['rectangle.fixedRadius'], { domTag: 'div', cssProperties: ['border-radius', 'background', 'border', 'box-shadow'] }, 'exact'),
  matrixEntry('oval', ['oval'], { domTag: 'div', cssProperties: ['border-radius', 'background', 'border'] }, 'exact'),
  matrixEntry('vector-path', ['shapePath'], { domTag: 'svg', cssProperties: ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray'] }, 'exact'),
  matrixEntry('boolean-vector-combine', ['shapeGroup.booleanOperation'], { domTag: 'svg', cssProperties: ['fill-rule', 'clip-rule'] }, 'approximate'),
  matrixEntry('slice-resource', ['slice'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('export-options', ['exportOptions'], { metadata: true }, 'exact'),
  matrixEntry('solid-fill', ['style.fills.color'], { cssProperties: ['background', 'color'] }, 'exact'),
  matrixEntry('multiple-fills', ['style.fills[]'], { cssProperties: ['background'] }, 'exact'),
  matrixEntry('image-fill', ['style.fills.image'], { cssProperties: ['background-image', 'background-size', 'background-position'] }, 'exact'),
  matrixEntry('linear-gradient', ['gradient.linear'], { cssProperties: ['background'] }, 'exact'),
  matrixEntry('radial-gradient', ['gradient.radial'], { cssProperties: ['background'] }, 'exact'),
  matrixEntry('unsupported-effect', ['unsupported gradient', 'unsupported blur', 'unsupported compositing'], { metadata: true }, 'unsupported'),
  matrixEntry('border', ['style.borders'], { cssProperties: ['border', 'box-shadow'] }, 'exact'),
  matrixEntry('shadow', ['style.shadows', 'style.innerShadows'], { cssProperties: ['box-shadow'] }, 'exact'),
  matrixEntry('blur', ['style.blur'], { cssProperties: ['filter', 'backdrop-filter'] }, 'exact'),
  matrixEntry('opacity-blend', ['opacity', 'blendMode'], { cssProperties: ['opacity', 'mix-blend-mode'] }, 'exact'),
  matrixEntry('compositing-isolation', ['group.blendMode', 'isolation'], { cssProperties: ['isolation', 'mix-blend-mode'] }, 'exact'),
  matrixEntry('mask-clip', ['hasClippingMask', 'clipPath'], { domTag: 'div', cssProperties: ['overflow', 'clip-path'] }, 'exact'),
  matrixEntry('rotation-transform', ['rotation'], { cssProperties: ['transform', 'transform-origin'] }, 'exact'),
  matrixEntry('resizing-constraints', ['resizingConstraint'], { metadata: true }, 'semantic-equivalent'),
  matrixEntry('paint-order', ['layers[]'], { cssProperties: ['dom-order', 'z-index'] }, 'exact')
];

const MATRIX_BY_CATEGORY = new Map(DOM_FIDELITY_MATRIX.map((entry) => [entry.category, entry]));
const STATUS_SEVERITY = new Map([
  ['exact', 0],
  ['asset-exact', 0],
  ['semantic-equivalent', 1],
  ['approximate', 2],
  ['unsupported', 3]
]);

function walk(node, visit) {
  if (!node) {
    return;
  }
  if (visit(node) === false) {
    return;
  }
  for (const child of node.children ?? []) {
    walk(child, visit);
  }
}

function readFills(node) {
  return node.styles?.fills ?? [];
}

function hasGradient(node, kind) {
  return readFills(node).some((fill) => String(fill).includes(`${kind}-gradient`));
}

function isCssColorFill(fill) {
  if (typeof fill !== 'string') {
    return false;
  }
  const value = fill.trim();
  return /^#[0-9a-f]{3,8}$/i.test(value)
    || /^(rgb|rgba|hsl|hsla)\(/i.test(value)
    || ['transparent', 'currentcolor', 'inherit', 'initial', 'unset'].includes(value.toLowerCase());
}

function isSupportedGradientFill(fill, kind) {
  return typeof fill === 'string' && fill.trim().startsWith(`${kind}-gradient(`);
}

function extractCssUrl(fill) {
  if (typeof fill !== 'string') {
    return null;
  }
  const match = fill.trim().match(/^url\((['"]?)(.*?)\1\)$/i);
  return match?.[2] ?? null;
}

function hasDensityMetadata(node, assetsById) {
  const asset = assetsById.get(node.asset?.id);
  return Boolean(
    node.asset?.scale
      || node.asset?.displayScale
      || asset?.displayScale
      || asset?.exportOptions?.scale
      || asset?.intrinsicSize
  );
}

function pushDiagnostic(diagnostics, {
  sourceLayerIds = [],
  category,
  severity = 'warning',
  status,
  reason
}) {
  diagnostics.push({
    sourceLayerIds,
    category,
    severity,
    status,
    reason
  });
}

function setCategoryStatus(statusOverrides, category, status) {
  const current = statusOverrides.get(category);
  if (!current || (STATUS_SEVERITY.get(status) ?? 3) > (STATUS_SEVERITY.get(current) ?? 3)) {
    statusOverrides.set(category, status);
  }
}

function categoryStatus(category, spec, usedCategories, statusOverrides) {
  if (statusOverrides.has(category)) {
    return statusOverrides.get(category);
  }
  if ((category === 'replacement-cut-asset' || category === 'bitmap-image') && usedCategories.has(category)) {
    return 'asset-exact';
  }
  if (category === 'boolean-vector-combine' && usedCategories.has(category)) {
    return 'approximate';
  }
  if (category === 'slice-resource' && (spec.resourceBindings ?? []).some((binding) => binding.decision === 'unavailable')) {
    return 'unsupported';
  }
  if (category === 'unsupported-effect') {
    return 'unsupported';
  }
  return MATRIX_BY_CATEGORY.get(category)?.defaultStatus ?? 'unsupported';
}

function pushUnsupportedDiagnostic(diagnostics, { sourceLayerIds = [], category, reason }) {
  pushDiagnostic(diagnostics, {
    sourceLayerIds,
    category,
    status: 'unsupported',
    reason
  });
}

function inspectFill({
  fill,
  node,
  usedCategories,
  statusOverrides,
  diagnostics,
  assetPaths
}) {
  const sourceLayerIds = node.sourceLayerIds ?? [];

  if (isCssColorFill(fill)) {
    usedCategories.add('solid-fill');
    return true;
  }

  if (isSupportedGradientFill(fill, 'linear')) {
    usedCategories.add('linear-gradient');
    return true;
  }

  if (isSupportedGradientFill(fill, 'radial')) {
    usedCategories.add('radial-gradient');
    return true;
  }

  const imageUrl = extractCssUrl(fill);
  if (imageUrl) {
    usedCategories.add('image-fill');
    if (imageUrl.startsWith('data:') || assetPaths.has(imageUrl)) {
      return true;
    }
    setCategoryStatus(statusOverrides, 'image-fill', 'unsupported');
    pushDiagnostic(diagnostics, {
      sourceLayerIds,
      category: 'image-fill',
      status: 'unsupported',
      reason: 'image-fill-asset-not-found'
    });
    return false;
  }

  if (typeof fill === 'object' && fill?.type === 'image') {
    usedCategories.add('image-fill');
    setCategoryStatus(statusOverrides, 'image-fill', 'unsupported');
    pushDiagnostic(diagnostics, {
      sourceLayerIds,
      category: 'image-fill',
      status: 'unsupported',
      reason: 'image-fill-object-not-rendered'
    });
    return false;
  }

  if (String(fill).includes('gradient')) {
    usedCategories.add('unsupported-effect');
    setCategoryStatus(statusOverrides, 'unsupported-effect', 'unsupported');
    pushUnsupportedDiagnostic(diagnostics, {
      sourceLayerIds,
      category: 'unsupported-effect',
      reason: 'unsupported-gradient-fill'
    });
    return false;
  }

  setCategoryStatus(statusOverrides, 'solid-fill', 'unsupported');
  pushDiagnostic(diagnostics, {
    sourceLayerIds,
    category: 'solid-fill',
    status: 'unsupported',
    reason: 'unsupported-fill-format'
  });
  return false;
}

export function createDomFidelityReport(spec) {
  const usedCategories = new Set(['root-artboard', 'paint-order']);
  const diagnostics = [];
  const assetsById = new Map((spec.assets ?? []).map((asset) => [asset.id, asset]));
  const assetPaths = new Set((spec.assets ?? []).map((asset) => asset.path).filter(Boolean));
  const statusOverrides = new Map();

  if (spec.metadata?.colorProfile) {
    usedCategories.add('document-color-profile');
  }
  if (spec.metadata?.selection) {
    usedCategories.add('page-artboard-selection');
  }
  if ((spec.assets ?? []).some((asset) => asset.exportOptions)) {
    usedCategories.add('export-options');
  }

  walk(spec.layoutTree, (node) => {
    if (node.type === 'group' || node.type === 'frame') {
      usedCategories.add('group-container');
    }
    if ((node.children ?? []).length > 0) {
      usedCategories.add('nested-coordinate-space');
    }
    if (node.symbol?.overrides || node.overrides) {
      usedCategories.add('symbol-overrides');
    }
    if (node.visible === false || node.locked === true) {
      usedCategories.add('visibility-locking');
    }
    if (node.type === 'text') {
      usedCategories.add('text');
      usedCategories.add('solid-fill');
      if ((node.text?.runs ?? []).length > 0) {
        usedCategories.add('rich-text-runs');
      }
    }
    if (node.type === 'image') {
      usedCategories.add('bitmap-image');
      if (hasDensityMetadata(node, assetsById)) {
        usedCategories.add('bitmap-density');
      }
    }
    if (node.asset?.replacement) {
      usedCategories.add('replacement-cut-asset');
      if (hasDensityMetadata(node, assetsById)) {
        usedCategories.add('bitmap-density');
      }
      return false;
    }
    if (node.type === 'shape') {
      if (node.shape === 'ellipse') {
        usedCategories.add('oval');
      } else if (node.shape === 'rounded-rect') {
        usedCategories.add('rounded-rectangle');
      } else {
        usedCategories.add('rectangle');
      }
      if (node.path?.type === 'path') {
        usedCategories.add('vector-path');
      }
      if (node.path?.booleanOperation || node.path?.combined === true) {
        usedCategories.add('boolean-vector-combine');
      }
    }
    const fills = readFills(node);
    if (fills.length > 0) {
      const fillSupport = fills.map((fill) => inspectFill({
        fill,
        node,
        usedCategories,
        statusOverrides,
        diagnostics,
        assetPaths
      }));
      if (fills.length > 1) {
        usedCategories.add('multiple-fills');
        if (fillSupport.some((supported) => !supported)) {
          setCategoryStatus(statusOverrides, 'multiple-fills', 'approximate');
          pushDiagnostic(diagnostics, {
            sourceLayerIds: node.sourceLayerIds ?? [],
            category: 'multiple-fills',
            status: 'approximate',
            reason: 'fill-stack-contains-unsupported-fill'
          });
        }
      }
    }
    if (hasGradient(node, 'linear')) {
      usedCategories.add('linear-gradient');
    }
    if (hasGradient(node, 'radial')) {
      usedCategories.add('radial-gradient');
    }
    if ((node.styles?.borders ?? []).length > 0) {
      usedCategories.add('border');
    }
    if ((node.styles?.shadows ?? []).length > 0 || (node.styles?.innerShadows ?? []).length > 0) {
      usedCategories.add('shadow');
    }
    if (node.styles?.blur) {
      usedCategories.add('blur');
    }
    if (typeof node.opacity === 'number' || node.styles?.blendMode) {
      usedCategories.add('opacity-blend');
    }
    if (node.styles?.isolation || node.styles?.blendMode) {
      usedCategories.add('compositing-isolation');
    }
    if (node.mask || (node.children ?? []).some((child) => child.mask)) {
      usedCategories.add('mask-clip');
    }
    if (typeof node.rotation === 'number' && node.rotation !== 0) {
      usedCategories.add('rotation-transform');
    }
    if (node.constraints) {
      usedCategories.add('resizing-constraints');
    }
  });

  for (const binding of spec.resourceBindings ?? []) {
    usedCategories.add('slice-resource');
    if (binding.exportOptions) {
      usedCategories.add('export-options');
    }
    if (binding.decision === 'unavailable') {
      pushUnsupportedDiagnostic(diagnostics, {
        sourceLayerIds: [binding.pageLayerId, binding.resourceLayerId].filter(Boolean),
        category: 'slice-resource',
        reason: binding.reason
      });
    }
  }

  for (const fact of spec.unsupportedSketchFacts ?? []) {
    const category = fact.category ?? 'unsupported-effect';
    usedCategories.add(category);
    pushUnsupportedDiagnostic(diagnostics, {
      sourceLayerIds: fact.sourceLayerIds ?? [],
      category,
      reason: fact.reason
    });
  }

  return {
    schemaVersion: 'pixelrosetta.dom-fidelity.v1',
    coverage: DOM_FIDELITY_MATRIX
      .filter((entry) => usedCategories.has(entry.category))
      .map((entry) => ({
        ...entry,
        status: categoryStatus(entry.category, spec, usedCategories, statusOverrides)
      })),
    diagnostics
  };
}
