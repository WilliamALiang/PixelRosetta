function libraryPriority(config = {}, adapterId) {
  return (config.componentLibraries ?? []).find((library) => library.id === adapterId)?.priority ?? 0;
}

function componentMatches(component = {}, semanticNode = {}) {
  return component.roles?.includes(semanticNode.role) || component.roles?.includes(semanticNode.intent);
}

function isPrimaryFill(fill) {
  return ['#1677ff', '#1989fa', '#2563eb', '#0ea5e9'].includes(String(fill ?? '').toLowerCase());
}

function visualReasons(semanticNode = {}) {
  const reasons = [];
  if (semanticNode.visual?.fill && isPrimaryFill(semanticNode.visual.fill)) {
    reasons.push('visual.fill.primary');
  }
  if (Number(semanticNode.visual?.height ?? 0) > 0 && Number(semanticNode.visual.height) <= 32) {
    reasons.push('visual.height.small');
  }
  if (Number(semanticNode.visual?.radius ?? 0) >= 8) {
    reasons.push('visual.radius.rounded');
  }
  return reasons;
}

export function scoreComponentCandidate({ adapter = {}, component = {}, semanticNode = {}, config = {}, memoryMatch = null } = {}) {
  if (!componentMatches(component, semanticNode)) {
    return {
      confidence: 0,
      scoreBreakdown: { role: 0, intent: 0, visual: 0, priority: 0, project: 0, memory: 0 },
      reasons: ['role.unsupported']
    };
  }

  const priority = libraryPriority(config, adapter.id);
  const visual = visualReasons(semanticNode);
  const scoreBreakdown = {
    role: 0.76,
    intent: component.roles?.includes(semanticNode.intent) ? 0.1 : 0,
    visual: visual.length > 0 ? 0.05 : 0,
    priority: Math.min(0.1, priority / 1000),
    project: adapter.id === 'project-local' ? Math.min(0.12, component.projectConfidence ?? 0) : 0,
    memory: memoryMatch ? 0.04 : 0
  };
  const confidence = Math.min(0.99, Object.values(scoreBreakdown).reduce((sum, value) => sum + value, 0));
  return {
    confidence,
    scoreBreakdown,
    reasons: [
      component.roles?.includes(semanticNode.role) ? `role.${semanticNode.role}` : null,
      component.roles?.includes(semanticNode.intent) ? `intent.${semanticNode.intent}` : null,
      ...visual,
      priority > 0 ? `library.priority.${priority}` : null,
      memoryMatch ? 'binding-memory.match' : null,
      ...(component.reasons ?? [])
    ].filter(Boolean)
  };
}

export function compareRankedCandidates(left, right) {
  return right.confidence - left.confidence ||
    Number(right.memoryMatched) - Number(left.memoryMatched) ||
    right.priority - left.priority ||
    String(left.library).localeCompare(String(right.library)) ||
    String(left.component).localeCompare(String(right.component));
}
