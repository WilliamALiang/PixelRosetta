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
  const signals = nodeSignals(node);
  if (/\b(card|panel)\b/.test(signals)) {
    return 'card';
  }
  const buttonLikeName = /\b(button|cta|action|submit|continue|start|get started)\b/.test(signals);
  const visualChild = firstVisualChild(node);
  const rounded = node.styles?.radius != null || visualChild?.styles?.radius != null || visualChild?.shape === 'rounded-rect';
  const hasLabel = hasTextDescendant(node);
  const hasBackground = Boolean(firstFill(node) || visualChild);
  const hasButtonGeometry = (node.geometry?.width ?? 0) > (node.geometry?.height ?? 0) && (node.geometry?.height ?? 0) > 0;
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
  const role = inferRole(node);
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
    layoutNode: node
  };
  const regions = inferRegions(node, role);
  return regions.length ? { ...semanticNode, regions } : semanticNode;
}

export function semanticTreeFromPageSpec(spec, { includeRoot = false } = {}) {
  const flatten = (node) => [node, ...(node.children ?? []).flatMap(flatten)];
  const entryNodes = includeRoot ? [spec.layoutTree].filter(Boolean) : spec.layoutTree?.children ?? [];
  return entryNodes.flatMap(flatten).map(semanticNodeFromLayoutNode);
}
