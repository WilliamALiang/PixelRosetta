function regionScore(slot, region) {
  const hints = slot.regionHints ?? [];
  let score = 0;
  if (hints.includes(region.role)) {
    score += 0.5;
  }
  if (hints.includes(region.position)) {
    score += 0.4;
  }
  return Math.min(0.95, score);
}

function slotListFor(component) {
  if (Array.isArray(component.slots)) {
    return component.slots;
  }
  return Object.entries(component.slots ?? {}).map(([name, slot]) => ({ name, ...slot }));
}

function nodeText(node = {}) {
  if (node.text?.content) {
    return node.text.content;
  }
  return (node.children ?? []).map(nodeText).find(Boolean) ?? '';
}

function nodeSignals(node = {}) {
  return [
    node.id ?? '',
    node.name ?? '',
    ...(node.sourceLayerIds ?? []),
    nodeText(node)
  ].join(' ').toLowerCase();
}

function relativeCenterY(child = {}, parent = {}) {
  const parentY = parent.geometry?.y ?? 0;
  const parentHeight = parent.geometry?.height ?? 0;
  if (parentHeight <= 0) {
    return 0.5;
  }
  const childY = child.geometry?.y ?? parentY;
  const childHeight = child.geometry?.height ?? 0;
  return (childY + childHeight / 2 - parentY) / parentHeight;
}

function isReplacementAsset(node = {}) {
  return node.asset?.replacement === true;
}

function isIconLike(node = {}) {
  return isReplacementAsset(node) || /\b(icon|vuesax|home|wallet|calendar|chart|status|图标)\b/i.test(nodeSignals(node));
}

function isButtonLike(node = {}) {
  const signals = nodeSignals(node);
  if (/\b(button|cta|action|submit|continue|start|pay|save|primary)\b/i.test(signals)) {
    return true;
  }
  const geometry = node.geometry ?? {};
  const wideControl = (geometry.width ?? 0) > (geometry.height ?? 0) && (geometry.height ?? 0) > 0;
  return wideControl && Boolean(nodeText(node)) && (node.styles?.radius != null || node.styles?.fills?.length);
}

function structuredSlotName(child = {}, parent = {}) {
  const signals = nodeSignals(child);
  if (isIconLike(child)) {
    return 'icon';
  }
  if (/header|title|顶部|头部/i.test(signals)) {
    return 'header';
  }
  if (/footer|底部/i.test(signals)) {
    return 'footer';
  }

  const centerY = relativeCenterY(child, parent);
  if (isButtonLike(child) && centerY >= 0.7) {
    return 'footer';
  }
  if (centerY <= 0.24) {
    return 'header';
  }
  if (centerY >= 0.82) {
    return 'footer';
  }
  return 'default';
}

function slotReference(plan = {}) {
  return {
    id: plan.id,
    name: plan.name,
    role: plan.role,
    decision: plan.decision,
    sourceLayerIds: plan.sourceLayerIds ?? []
  };
}

export function assignStructuredSlots({ node, childPlans = [] } = {}) {
  const slots = {
    header: [],
    default: [],
    footer: [],
    icon: []
  };

  for (const childPlan of childPlans) {
    const child = childPlan.layoutNode ?? {};
    const slot = structuredSlotName(child, node);
    slots[slot].push(slotReference(childPlan));
  }

  return slots;
}

export function assignNamedSlots({ component, semanticNode, threshold = 0.8 }) {
  const slots = slotListFor(component);
  const regions = semanticNode.regions ?? [];
  const assignments = [];

  for (const region of regions) {
    const candidates = slots
      .map((slot) => ({ slot, confidence: regionScore(slot, region) }))
      .sort((a, b) => b.confidence - a.confidence);
    const best = candidates[0];
    if (!best || best.confidence < 0.6) {
      continue;
    }

    assignments.push({
      slot: best.confidence >= threshold ? best.slot.name : 'default',
      sourceLayerIds: region.sourceLayerIds ?? region.children ?? [],
      content: {
        text: region.content?.text ?? region.text ?? ''
      },
      confidence: best.confidence,
      reasons: [`region.${region.role}`, `position.${region.position}`]
    });
  }

  return assignments;
}

export function assignSlots(options) {
  return assignNamedSlots(options);
}
