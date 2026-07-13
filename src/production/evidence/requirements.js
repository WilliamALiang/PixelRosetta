const ACTIONABLE_ROLES = new Set([
  'button', 'link', 'input', 'checkbox', 'radio', 'switch', 'tab',
  'navigation', 'menu', 'form', 'listbox', 'combobox'
]);

const RULES = [
  ['explicit-export', (node) => node.type === 'slice' && (node.slice?.exportFormats?.length ?? 0) > 0],
  ['bitmap', (node) => node.type === 'image'],
  ['image-fill', (node) => (node.styles?.fillAssets?.length ?? 0) > 0],
  ['mask', (node) => node.mask === true],
  ['blur', (node) => Boolean(node.styles?.blur)],
  ['blend', (node) => Boolean(node.styles?.blendMode && node.styles.blendMode !== 'normal')],
  ['complex-vector', (node) => node.type === 'shape' && (
    (node.path?.commands?.length ?? 0) > 32 ||
    (node.styles?.fills?.length ?? 0) > 1 ||
    (node.styles?.borders?.length ?? 0) > 1 ||
    (node.styles?.shadows?.length ?? 0) > 0 ||
    (node.styles?.innerShadows?.length ?? 0) > 0
  )],
  ['illustration', (node) => node.semanticRole === 'illustration' || node.roleHint === 'illustration'],
  ['resource-artboard', (_node, context) => context.resourceRoot === true]
];

function subtreeNodes(node) {
  const result = [];
  const visit = (current) => {
    result.push(current);
    for (const child of current.children ?? []) visit(child);
  };
  visit(node);
  return result;
}

function coverage(node) {
  const nodes = subtreeNodes(node).filter((item) => item.visible !== false);
  const structured = nodes.some((item) =>
    item.type === 'text' || ACTIONABLE_ROLES.has(item.semanticRole) || ACTIONABLE_ROLES.has(item.roleHint)
  );
  return {
    coverageMode: structured ? 'structured-subtree' : 'decorative-leaf',
    coveredSourceIds: (structured ? nodes : [node]).map((item) => item.sourceId).filter(Boolean).sort()
  };
}

function requirement(node, artboardId, context) {
  const reason = RULES.find(([, matches]) => matches(node, context))?.[0];
  if (!reason || !node.sourceId || node.visible === false) return null;
  return {
    layerId: node.sourceId,
    artboardId,
    sketchClass: node.sketchClass ?? node.type,
    semanticRole: node.semanticRole ?? node.roleHint ?? 'decorative',
    sourceFrame: {
      x: node.geometry?.x ?? 0,
      y: node.geometry?.y ?? 0,
      width: node.geometry?.width ?? 0,
      height: node.geometry?.height ?? 0
    },
    reason,
    ...coverage(node)
  };
}

function maskCompositeRequirement(node, artboardId) {
  if (!node?.sourceId || node.visible === false) return null;
  return {
    layerId: node.sourceId,
    artboardId,
    sketchClass: node.sketchClass ?? node.type,
    semanticRole: node.semanticRole ?? node.roleHint ?? 'decorative',
    sourceFrame: {
      x: node.geometry?.x ?? 0,
      y: node.geometry?.y ?? 0,
      width: node.geometry?.width ?? 0,
      height: node.geometry?.height ?? 0
    },
    reason: 'mask',
    coverageMode: 'structured-subtree',
    coveredSourceIds: subtreeNodes(node).filter((item) => item.visible !== false).map((item) => item.sourceId).filter(Boolean).sort()
  };
}

export function collectNativeEvidenceRequirements(design, selection = {}) {
  const selected = new Set(selection.artboardIds ?? []);
  const roots = [
    ...(design?.selectedRoots ?? [design?.root]).filter(Boolean).map((node) => ({ node, resourceRoot: false })),
    ...(design?.resourceRoots ?? []).map((node) => ({ node, resourceRoot: true }))
  ].filter(({ node, resourceRoot }) => resourceRoot || selected.size === 0 || selected.has(node.sourceId));
  const byLayer = new Map();
  for (const root of roots) {
    const visit = (node, parent = null) => {
      if (node.visible === false) return;
      const containsMask = (node.children ?? []).some((child) => child.mask === true && child.visible !== false);
      const value = containsMask
        ? maskCompositeRequirement(node, root.node.sourceId)
        : node.mask === true && parent
          ? null
          : requirement(node, root.node.sourceId, { resourceRoot: root.resourceRoot && node === root.node });
      if (value) {
        const prior = byLayer.get(value.layerId);
        byLayer.set(value.layerId, prior ? {
          ...prior,
          coveredSourceIds: [...new Set([...prior.coveredSourceIds, ...value.coveredSourceIds])].sort()
        } : value);
      }
      for (const child of node.children ?? []) visit(child, node);
    };
    visit(root.node);
  }
  return [...byLayer.values()].sort((left, right) =>
    `${left.artboardId}\0${left.layerId}`.localeCompare(`${right.artboardId}\0${right.layerId}`)
  );
}
