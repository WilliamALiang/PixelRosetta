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

export function assignSlots({ component, semanticNode, threshold = 0.8 }) {
  const slots = component.slots ?? [];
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
      confidence: best.confidence,
      reasons: [`region.${region.role}`, `position.${region.position}`]
    });
  }

  return assignments;
}
