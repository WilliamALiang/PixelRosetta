function firstText(node) {
  if (node.text?.content) {
    return node.text.content;
  }
  for (const child of node.children ?? []) {
    const text = firstText(child);
    if (text) {
      return text;
    }
  }
  return '';
}

function firstFill(node) {
  return node.styles?.fills?.[0] ?? (node.children ?? []).map(firstFill).find(Boolean);
}

function nodeSignals(node) {
  return [
    node.id ?? '',
    node.name ?? '',
    ...(node.sourceLayerIds ?? []),
    node.text?.content ?? ''
  ]
    .join(' ')
    .trim()
    .toLowerCase();
}

function isIconLike(node) {
  const signals = nodeSignals(node);
  return /(^|\b|\/)(vuesax|icon|home-2|calculator|wallet|calendar|chart|book|save|shopping-bag|mirror|hospital|archive|scan|lock|element|user-edit|search-status|presention-chart)(\b|\/|$)/i.test(signals);
}

function isRawVectorNoise(node) {
  if ((node.children ?? []).length > 0 || node.text || node.asset) {
    return false;
  }
  const name = String(node.name ?? '').trim().toLowerCase();
  if (node.type === 'slice' || name === 'slice') {
    return true;
  }
  return /^(vector|path|shape|shape path|路径|形状|形状结合)$/.test(name);
}

function isDecorativeLeaf(node) {
  if ((node.children ?? []).length > 0 || node.text || node.asset) {
    return false;
  }
  if (isRawVectorNoise(node)) {
    return true;
  }
  return node.type === 'shape' && !isIconLike(node);
}

function hasRenderableStyles(node) {
  const styles = node.styles ?? {};
  return Boolean(
    (Array.isArray(styles.fills) && styles.fills.length > 0) ||
    (Array.isArray(styles.borders) && styles.borders.length > 0) ||
    (Array.isArray(styles.shadows) && styles.shadows.length > 0) ||
    (Array.isArray(styles.innerShadows) && styles.innerShadows.length > 0) ||
    styles.radius != null
  );
}

function isEmptyContainer(node) {
  if ((node.children ?? []).length > 0 || node.text || node.asset || isIconLike(node)) {
    return false;
  }
  return node.type === 'group' && !hasRenderableStyles(node);
}

function shouldSkipForBinding(node) {
  return node.visible === false || isDecorativeLeaf(node) || isEmptyContainer(node);
}

function hasTextDescendant(node) {
  if (node.text?.content) {
    return true;
  }
  return (node.children ?? []).some(hasTextDescendant);
}

function firstVisualChild(node) {
  return (node.children ?? []).find((child) => {
    return child.shape || child.styles?.fills?.length || child.styles?.radius != null;
  });
}

function inferRole(node) {
  if (node.asset?.path || node.type === 'image') {
    return 'image';
  }
  if (node.text || node.type === 'text') {
    return 'text';
  }
  if (isIconLike(node)) {
    return 'icon';
  }
  const signals = nodeSignals(node);
  if (/\b(card|panel)\b/.test(signals)) {
    return 'card';
  }
  const buttonLikeName = /\b(button|cta|action|submit|continue|start|get started)\b/.test(signals);
  const visualChild = firstVisualChild(node);
  const rounded = node.styles?.radius != null || visualChild?.styles?.radius != null || visualChild?.shape === 'rounded-rect';
  const hasLabel = hasTextDescendant(node);
  const hasBackground = Boolean(firstFill(node) || visualChild);
  const height = node.geometry?.height ?? 0;
  const hasButtonGeometry = (node.geometry?.width ?? 0) > height && height > 0 && height <= 72;
  if (buttonLikeName || (hasLabel && hasBackground && rounded && hasButtonGeometry)) {
    return 'button';
  }
  return 'container';
}

function regionForChild(child, parent) {
  const parentY = parent.geometry?.y ?? 0;
  const parentHeight = parent.geometry?.height ?? 0;
  const childY = child.geometry?.y ?? 0;
  const childCenterY = childY + (child.geometry?.height ?? 0) / 2;
  const relativeY = parentHeight > 0 ? (childCenterY - parentY) / parentHeight : 0.5;
  const childRole = inferRole(child);
  const signals = nodeSignals(child);

  if (relativeY <= 0.28 && (childRole === 'button' || /\b(action|more|extra|menu)\b/.test(signals))) {
    return { role: 'actions', position: 'top-right' };
  }
  if (relativeY <= 0.28) {
    return { role: 'header', position: 'top' };
  }
  if (relativeY >= 0.78 && childRole === 'button') {
    return { role: 'actions', position: 'bottom' };
  }
  if (relativeY >= 0.78) {
    return { role: 'footer', position: 'bottom' };
  }
  return { role: 'body', position: 'center' };
}

function inferRegions(node, role) {
  if (role !== 'card' && role !== 'modal' && role !== 'panel') {
    return [];
  }
  return (node.children ?? []).map((child) => {
    const region = regionForChild(child, node);
    const sourceLayerIds = child.sourceLayerIds ?? [child.id].filter(Boolean);
    return {
      ...region,
      children: sourceLayerIds,
      sourceLayerIds,
      content: { text: firstText(child) }
    };
  });
}

function inferIntent(node, role) {
  const name = nodeSignals(node);
  const fill = firstFill(node);
  if (role === 'button' && (name.includes('primary') || fill === '#2563eb' || fill === '#1677ff')) {
    return 'primary-action';
  }
  return role;
}

export function semanticNodeFromLayoutNode(node) {
  const role = node.semanticTag?.role ?? inferRole(node);
  const semanticNode = {
    id: `semantic-${node.sourceLayerIds?.[0] ?? node.id}`,
    role,
    intent: inferIntent(node, role),
    state: 'default',
    content: { text: firstText(node) },
    visual: {
      x: node.geometry?.x,
      y: node.geometry?.y,
      width: node.geometry?.width,
      height: node.geometry?.height,
      radius: node.styles?.radius,
      fill: firstFill(node),
      fontSize: node.text?.fontSize,
      fontWeight: node.text?.fontWeight,
      lineHeight: node.text?.lineHeight
    },
    sourceLayerIds: node.sourceLayerIds ?? [],
    layoutNode: node,
    ...(node.semanticTag ? { semanticTag: node.semanticTag } : {}),
    ...(node.semanticTag?.outputPreference ? { decision: node.semanticTag.outputPreference } : {})
  };
  if (
    node.asset?.replacement &&
    node.semanticTag?.outputPreference !== 'dom' &&
    node.semanticTag?.outputPreference !== 'component'
  ) {
    semanticNode.role = 'image';
    semanticNode.intent = 'design-asset';
    semanticNode.decision = 'design-asset';
    semanticNode.children = [];
  }
  const regions = inferRegions(node, role);
  return regions.length ? { ...semanticNode, regions } : semanticNode;
}

export function semanticTreeFromPageSpec(spec, { includeRoot = false, filterNoise = false } = {}) {
  const flatten = (node, inheritedVisible = true) => {
    const visible = inheritedVisible && node.visible !== false;
    if (filterNoise && !visible) {
      return [];
    }
    if (node.asset?.replacement) {
      return [node];
    }
    return [node, ...(node.children ?? []).flatMap((child) => flatten(child, visible))];
  };
  const entryNodes = includeRoot ? [spec.layoutTree].filter(Boolean) : spec.layoutTree?.children ?? [];
  const nodes = entryNodes.flatMap((node) => flatten(node));
  return (filterNoise ? nodes.filter((node) => !shouldSkipForBinding(node)) : nodes).map(semanticNodeFromLayoutNode);
}
