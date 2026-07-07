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
