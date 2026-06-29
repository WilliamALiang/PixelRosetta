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
  return {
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
}

export function semanticTreeFromPageSpec(spec, { includeRoot = false } = {}) {
  const flatten = (node) => [node, ...(node.children ?? []).flatMap(flatten)];
  const entryNodes = includeRoot ? [spec.layoutTree].filter(Boolean) : spec.layoutTree?.children ?? [];
  return entryNodes.flatMap(flatten).map(semanticNodeFromLayoutNode);
}
