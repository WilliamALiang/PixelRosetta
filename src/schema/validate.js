const REQUIRED_TOP_LEVEL_FIELDS = [
  'schemaVersion',
  'metadata',
  'capabilities',
  'tokens',
  'layoutTree',
  'componentTree',
  'assets',
  'diagnostics'
];

function diagnostic(code, severity, message, path, sourceLayerIds) {
  return {
    code,
    severity,
    message,
    ...(path ? { path } : {}),
    ...(sourceLayerIds ? { sourceLayerIds } : {})
  };
}

function hasSourceTrace(value) {
  return Array.isArray(value?.sourceLayerIds) && value.sourceLayerIds.length > 0;
}

function visitLayout(node, path, diagnostics) {
  if (!node || typeof node !== 'object') {
    diagnostics.push(diagnostic('schema.type', 'error', 'Layout node must be an object', path));
    return;
  }

  if (!hasSourceTrace(node)) {
    diagnostics.push(
      diagnostic(
        'traceability.missingSourceLayerIds',
        'error',
        'Node must include at least one source layer id',
        path
      )
    );
  }

  if (Array.isArray(node.children)) {
    node.children.forEach((child, index) => visitLayout(child, `${path}.children[${index}]`, diagnostics));
  }
}

function visitComponent(node, path, diagnostics, threshold) {
  if (!node || typeof node !== 'object') {
    diagnostics.push(diagnostic('schema.type', 'error', 'Component node must be an object', path));
    return;
  }

  if (!hasSourceTrace(node)) {
    diagnostics.push(
      diagnostic(
        'traceability.missingSourceLayerIds',
        'error',
        'Node must include at least one source layer id',
        path
      )
    );
  }

  if (!node.unmapped && typeof node.confidence === 'number' && node.confidence < threshold) {
    diagnostics.push(
      diagnostic(
        'mapping.lowConfidence',
        'warning',
        `Mapped component confidence ${node.confidence} is below threshold ${threshold}`,
        path,
        node.sourceLayerIds
      )
    );
  }

  if (Array.isArray(node.children)) {
    node.children.forEach((child, index) =>
      visitComponent(child, `${path}.children[${index}]`, diagnostics, threshold)
    );
  }
}

function validateAssets(assets, diagnostics) {
  if (!Array.isArray(assets)) {
    diagnostics.push(diagnostic('schema.type', 'error', 'assets must be an array', 'assets'));
    return;
  }

  assets.forEach((asset, index) => {
    const path = `assets[${index}]`;

    if (!asset?.path) {
      diagnostics.push(diagnostic('asset.pathMissing', 'error', 'Asset path is required', `${path}.path`));
    }

    if (!(asset?.width > 0) || !(asset?.height > 0)) {
      diagnostics.push(
        diagnostic('asset.dimensionsInvalid', 'error', 'Asset width and height must be positive', path)
      );
    }

    if (!asset?.hash) {
      diagnostics.push(diagnostic('asset.hashMissing', 'error', 'Asset hash is required', `${path}.hash`));
    }

    if (!hasSourceTrace(asset)) {
      diagnostics.push(
        diagnostic(
          'traceability.missingSourceLayerIds',
          'error',
          'Node must include at least one source layer id',
          path
        )
      );
    }
  });
}

export function validatePageSpec(spec, options = {}) {
  const diagnostics = [];
  const threshold = options.confidenceThreshold ?? 0;

  if (!spec || typeof spec !== 'object') {
    return {
      valid: false,
      diagnostics: [diagnostic('schema.type', 'error', 'Agent Page Spec must be an object')]
    };
  }

  for (const field of REQUIRED_TOP_LEVEL_FIELDS) {
    if (!(field in spec)) {
      diagnostics.push(
        diagnostic('schema.required', 'error', `Missing required top-level field: ${field}`, field)
      );
    }
  }

  if ('schemaVersion' in spec && spec.schemaVersion !== '1.0.0') {
    diagnostics.push(
      diagnostic('schema.version', 'error', 'Unsupported Agent Page Spec schemaVersion', 'schemaVersion')
    );
  }

  if (spec.layoutTree) {
    visitLayout(spec.layoutTree, 'layoutTree', diagnostics);
  }

  if (spec.componentTree) {
    visitComponent(spec.componentTree, 'componentTree', diagnostics, threshold);
  }

  if ('assets' in spec) {
    validateAssets(spec.assets, diagnostics);
  }

  return {
    valid: diagnostics.every((item) => item.severity !== 'error' && item.code !== 'mapping.lowConfidence'),
    diagnostics
  };
}
