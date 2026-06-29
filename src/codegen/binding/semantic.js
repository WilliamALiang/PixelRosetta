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

function inferRole(node) {
  if (node.role) {
    return node.role;
  }
  if (node.target?.includes('button')) {
    return 'button';
  }
  if (node.asset?.path) {
    return 'image';
  }
  if (node.text) {
    return 'text';
  }
  return 'container';
}

function inferIntent(node, role) {
  const name = `${node.id ?? ''} ${(node.sourceLayerIds ?? []).join(' ')}`.toLowerCase();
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

export function semanticTreeFromPageSpec(spec) {
  const flatten = (node) => [node, ...(node.children ?? []).flatMap(flatten)];
  return (spec.layoutTree?.children ?? []).flatMap(flatten).map(semanticNodeFromLayoutNode);
}
