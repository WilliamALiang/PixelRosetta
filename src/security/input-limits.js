export const MIB = 1024 * 1024;
export const DEFAULT_INPUT_LIMITS = Object.freeze({ maxCompressedSketchBytes: 250 * MIB, maxExpandedBytes: 2 * 1024 * MIB, maxEntries: 50_000, maxLayers: 100_000, maxEntryBytes: 128 * MIB, maxDecodedRasterPixels: 100_000_000 });
export class InputLimitError extends Error { constructor(code, message, details = {}) { super(message); this.name = 'InputLimitError'; this.code = code; this.details = details; } }
export function inputLimits(overrides = {}) { const limits = { ...DEFAULT_INPUT_LIMITS, ...overrides }; for (const [name, value] of Object.entries(limits)) if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(`${name} must be a positive safe integer`); return Object.freeze(limits); }
