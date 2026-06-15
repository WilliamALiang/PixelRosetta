export function textContent(node) {
  if (node.text?.content) {
    return node.text.content;
  }

  for (const child of node.children ?? []) {
    const content = textContent(child);
    if (content) {
      return content;
    }
  }

  return '';
}

export function hasTextChild(node) {
  return (node.children ?? []).some((child) => child.type === 'text' || hasTextChild(child));
}

export function htmlAdapterCandidates(node) {
  const candidates = [];
  const lowerName = node.name.toLowerCase();

  if ((node.roleHint === 'button' || lowerName.includes('button')) && hasTextChild(node)) {
    candidates.push({
      role: 'Button',
      target: 'html.button',
      confidence: 0.9,
      ruleId: 'html.default.button',
      reason: 'Layer is named or hinted as a button and contains text',
      props: { label: textContent(node) },
      priority: 1,
      collapseChildren: true
    });
  }

  if (node.type === 'image' && node.asset) {
    candidates.push({
      role: 'Image',
      target: 'html.img',
      confidence: 0.88,
      ruleId: 'html.default.image',
      reason: 'Image layer with an exported asset',
      props: { alt: node.name, assetId: node.asset.id },
      priority: 1,
      collapseChildren: true
    });
  }

  return candidates;
}

export function heuristicCandidates(node) {
  if (node.type === 'text' && node.text?.content) {
    return [
      {
        role: 'Text',
        target: 'html.p',
        confidence: 0.72,
        ruleId: 'heuristic.text',
        reason: 'Text layer with literal content',
        props: { text: node.text.content },
        priority: 2,
        collapseChildren: true
      }
    ];
  }

  if (node.type === 'group' || node.type === 'frame') {
    return [
      {
        role: 'Container',
        target: 'html.div',
        confidence: 0.58,
        ruleId: 'heuristic.container',
        reason: 'Grouping layer with child nodes',
        props: {},
        priority: 2,
        collapseChildren: false
      }
    ];
  }

  return [];
}
