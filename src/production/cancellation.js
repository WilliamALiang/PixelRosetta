const RESOURCE_KINDS = new Set(['candidate-dir', 'browser', 'native-export-dir', 'child-process']);
export class ProductionCancelledError extends Error { constructor() { super('Production delivery was cancelled.'); this.name = 'ProductionCancelledError'; this.code = 'production.job.cancelled'; } }
export function throwIfProductionCancelled(signal) { if (signal?.aborted) throw new ProductionCancelledError(); }
export function isProductionCancellation(error, signal) { return error instanceof ProductionCancelledError || error?.name === 'AbortError' || signal?.aborted === true; }
export function createProductionCleanupScope() {
  const registrations = []; let cleaned = false;
  return { register({ stageId, resourceKind, cleanup }) { if (cleaned || !stageId || !RESOURCE_KINDS.has(resourceKind) || typeof cleanup !== 'function') throw new Error('Invalid production cleanup registration'); const item = { stageId, resourceKind, cleanup, active: true }; registrations.push(item); return () => { item.active = false; }; }, async cleanupAll() { if (cleaned) return []; cleaned = true; const failures = []; for (const item of [...registrations].reverse()) { if (!item.active) continue; try { await item.cleanup(); } catch (error) { failures.push({ stageId: item.stageId, resourceKind: item.resourceKind, error }); } } return failures; } };
}
