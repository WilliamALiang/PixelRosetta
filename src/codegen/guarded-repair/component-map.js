import { COMPONENT_MAP_SCHEMA_VERSION } from '../integration/component-map.js';
import { guardedRepairDiagnostic } from './schema.js';

export const GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION = 'pixelrosetta.component-map-repair-patch.v1';
export const GUARDED_REPAIR_COMPONENT_MAP_PATCH_FILE = 'patches/component-map.repair-patch.json';
export const GUARDED_REPAIR_REPAIRED_COMPONENT_MAP_FILE = 'component-map.repaired.json';

const ADAPTER_LOCK_SCHEMA_VERSION = 'pixelrosetta.adapter-lock.v1';
const SOURCE_TEXT_PATTERN = /<script\b|<template\b|<\/?[A-Z][A-Za-z0-9]*\b|import\s+.+\s+from\s+|:deep\b|::v-deep\b/i;
const UNSAFE_COMMAND_PATTERN =
  /\b(?:pnpm|npm|yarn|bun)\s+(?:install|add|ci|dlx|run)\b|\bnpx\b|\bvite\b|\b(?:exec|spawn)\s*\(|\brm\s+-(?:r[fm]*|f)\b/i;

export function isComponentMapSuggestionKind(kind) {
  return kind === 'component-remap' || kind === 'slot-remap';
}

export function componentMapRepairActionId(kind, index) {
  return `repair.component-map.${kind}.${index + 1}`;
}

function componentMapDiagnostic(code, severity, message, details = {}) {
  return guardedRepairDiagnostic(`guardedRepair.componentMap.${code}`, severity, message, details);
}

function cloneJson(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function pushUnsafeStringDiagnostics(value, diagnostics, path = 'patch') {
  if (typeof value === 'string') {
    if (SOURCE_TEXT_PATTERN.test(value)) {
      diagnostics.push(componentMapDiagnostic(
        'sourceTextRejected',
        'block',
        'Component-map repair patch must not contain Vue source or import text',
        { path }
      ));
    }
    if (UNSAFE_COMMAND_PATTERN.test(value)) {
      diagnostics.push(componentMapDiagnostic(
        'unsafeCommandTextRejected',
        'block',
        'Component-map repair patch must not contain unsafe command text',
        { path }
      ));
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      pushUnsafeStringDiagnostics(item, diagnostics, `${path}[${index}]`);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      pushUnsafeStringDiagnostics(item, diagnostics, `${path}.${key}`);
    }
  }
}

function validPlainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function validateComponentMap(componentMap, diagnostics) {
  if (componentMap?.schemaVersion !== COMPONENT_MAP_SCHEMA_VERSION || !Array.isArray(componentMap.entries)) {
    diagnostics.push(componentMapDiagnostic(
      'componentMapInvalid',
      'block',
      'componentMap must use schemaVersion pixelrosetta.component-map.v1 and contain entries'
    ));
  }
}

function validateAdapterLock(adapterLock, diagnostics) {
  if (!adapterLock) {
    return new Set();
  }
  if (adapterLock.schemaVersion !== ADAPTER_LOCK_SCHEMA_VERSION || !Array.isArray(adapterLock.adapters)) {
    diagnostics.push(componentMapDiagnostic(
      'adapterLockInvalid',
      'block',
      'adapterLock must use schemaVersion pixelrosetta.adapter-lock.v1 and contain adapters'
    ));
    return new Set();
  }
  return new Set(adapterLock.adapters.map((adapter) => adapter?.id).filter(Boolean));
}

function entryMatches(entry, match = {}, index = null) {
  const entries = Object.entries(match ?? {});
  if (entries.length === 0) return false;
  return entries.every(([key, value]) => {
    if (key === 'entryIndex') return index === value;
    if (key === 'role') return entry.signature?.role === value;
    if (key === 'intent') return entry.signature?.intent === value;
    if (key === 'component') return entry.binding?.component === value;
    if (key === 'library') return entry.binding?.library === value;
    if (key === 'visualBucket') {
      return entry.signature?.visualBucket?.height === value?.height &&
        entry.signature?.visualBucket?.radius === value?.radius &&
        entry.signature?.visualBucket?.fillFamily === value?.fillFamily;
    }
    if (key === 'heightBucket') return entry.signature?.visualBucket?.height === value;
    if (key === 'radiusBucket') return entry.signature?.visualBucket?.radius === value;
    if (key === 'fillFamily') return entry.signature?.visualBucket?.fillFamily === value;
    return false;
  });
}

function matchingEntryIndexes(componentMap, match, diagnostics) {
  const indexes = [];
  for (const [index, entry] of (componentMap?.entries ?? []).entries()) {
    if (entryMatches(entry, match, index)) {
      indexes.push(index);
    }
  }
  if (indexes.length === 0) {
    diagnostics.push(componentMapDiagnostic(
      'matchMissing',
      'block',
      'Component-map repair patch did not match any component-map entry',
      { match }
    ));
  }
  if (indexes.length > 1) {
    diagnostics.push(componentMapDiagnostic(
      'matchAmbiguous',
      'block',
      'Component-map repair patch matched more than one component-map entry',
      { match, count: indexes.length }
    ));
  }
  return indexes;
}

function validateSlots(slots, diagnostics, path) {
  if (!validPlainObject(slots)) {
    diagnostics.push(componentMapDiagnostic(
      'slotsInvalid',
      'block',
      'Component-map repair slots must be an object',
      { path }
    ));
    return;
  }
  for (const [slotName, slotRole] of Object.entries(slots)) {
    if (typeof slotName !== 'string' || !slotName.length || typeof slotRole !== 'string' || !slotRole.length) {
      diagnostics.push(componentMapDiagnostic(
        'slotValueInvalid',
        'block',
        'Component-map repair slots must contain non-empty string keys and values',
        { path }
      ));
    }
  }
}

function validateBinding(binding, adapterIds, diagnostics, path) {
  if (!validPlainObject(binding)) {
    diagnostics.push(componentMapDiagnostic(
      'bindingInvalid',
      'block',
      'Component-map repair binding must be an object',
      { path }
    ));
    return;
  }
  if (typeof binding.library !== 'string' || !binding.library.length) {
    diagnostics.push(componentMapDiagnostic(
      'libraryMissing',
      'block',
      'Component-map repair binding requires a library',
      { path }
    ));
  } else if (adapterIds.size > 0 && !adapterIds.has(binding.library)) {
    diagnostics.push(componentMapDiagnostic(
      'libraryNotInAdapterLock',
      'block',
      'Component-map repair binding library is not present in adapter lock',
      { path, library: binding.library }
    ));
  }
  if (typeof binding.component !== 'string' || !binding.component.length) {
    diagnostics.push(componentMapDiagnostic(
      'componentMissing',
      'block',
      'Component-map repair binding requires a component',
      { path }
    ));
  }
  if (binding.slots !== undefined) {
    validateSlots(binding.slots, diagnostics, `${path}.slots`);
  }
  if (binding.stylePolicy !== undefined && !validPlainObject(binding.stylePolicy)) {
    diagnostics.push(componentMapDiagnostic(
      'stylePolicyInvalid',
      'block',
      'Component-map repair stylePolicy must be an object when supplied',
      { path }
    ));
  }
}

function validateOperation(operation, adapterIds, diagnostics, index) {
  const path = `patch.operations[${index}]`;
  if (!validPlainObject(operation)) {
    diagnostics.push(componentMapDiagnostic('operationInvalid', 'block', 'Component-map repair operation must be an object', { path }));
    return;
  }
  if (operation.op !== 'replace-binding' && operation.op !== 'replace-slots') {
    diagnostics.push(componentMapDiagnostic('operationUnsupported', 'block', 'Component-map repair operation is unsupported', { path, op: operation.op }));
  }
  if (!validPlainObject(operation.match) || Object.keys(operation.match).length === 0) {
    diagnostics.push(componentMapDiagnostic('matchInvalid', 'block', 'Component-map repair operation requires a non-empty match object', { path }));
  }
  if (operation.op === 'replace-binding') {
    validateBinding(operation.binding, adapterIds, diagnostics, `${path}.binding`);
  }
  if (operation.op === 'replace-slots') {
    validateSlots(operation.slots, diagnostics, `${path}.slots`);
  }
}

export function validateComponentMapRepairPatch(patch, adapterLock = null) {
  const diagnostics = [];
  if (patch?.schemaVersion !== GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION) {
    diagnostics.push(componentMapDiagnostic(
      'patchSchemaInvalid',
      'block',
      'Component-map repair patch schemaVersion is invalid'
    ));
  }
  if (!Array.isArray(patch?.operations) || patch.operations.length === 0) {
    diagnostics.push(componentMapDiagnostic(
      'operationsMissing',
      'block',
      'Component-map repair patch requires at least one operation'
    ));
  }
  const adapterIds = validateAdapterLock(adapterLock, diagnostics);
  for (const [index, operation] of (patch?.operations ?? []).entries()) {
    validateOperation(operation, adapterIds, diagnostics, index);
  }
  pushUnsafeStringDiagnostics(patch, diagnostics);
  return diagnostics;
}

function patchForComponentRemap({ suggestion, index, diagnostics }) {
  const binding = suggestion?.proposedChange?.binding ?? suggestion?.proposedChange?.componentMapEntry?.binding;
  if (!binding) {
    diagnostics.push(componentMapDiagnostic(
      'bindingMissing',
      'block',
      'component-remap suggestion requires proposedChange.binding',
      { suggestionId: suggestion?.id ?? null }
    ));
  }
  return {
    op: 'replace-binding',
    match: cloneJson(suggestion?.proposedChange?.match ?? {}),
    binding: cloneJson(binding ?? {}),
    sourceSuggestionId: suggestion?.id ?? null,
    sequence: index + 1
  };
}

function patchForSlotRemap({ suggestion, index, diagnostics }) {
  const slots = suggestion?.proposedChange?.slots ?? suggestion?.proposedChange?.binding?.slots;
  if (!slots) {
    diagnostics.push(componentMapDiagnostic(
      'slotsMissing',
      'block',
      'slot-remap suggestion requires proposedChange.slots',
      { suggestionId: suggestion?.id ?? null }
    ));
  }
  return {
    op: 'replace-slots',
    match: cloneJson(suggestion?.proposedChange?.match ?? {}),
    slots: cloneJson(slots ?? {}),
    sourceSuggestionId: suggestion?.id ?? null,
    sequence: index + 1
  };
}

export function buildComponentMapRepairPatch({ componentMap, adapterLock = null, suggestion, index = 0 } = {}) {
  const diagnostics = [];
  validateComponentMap(componentMap, diagnostics);
  if (!isComponentMapSuggestionKind(suggestion?.kind)) {
    diagnostics.push(componentMapDiagnostic(
      'suggestionKindUnsupported',
      'block',
      'Suggestion kind is not a component-map repair kind',
      { kind: suggestion?.kind ?? null }
    ));
  }
  if (suggestion?.risk !== 'low') {
    diagnostics.push(componentMapDiagnostic(
      'riskUnsupported',
      'block',
      'Component-map repair suggestions must be low risk',
      { risk: suggestion?.risk ?? null }
    ));
  }

  const operation = suggestion?.kind === 'component-remap'
    ? patchForComponentRemap({ suggestion, index, diagnostics })
    : patchForSlotRemap({ suggestion, index, diagnostics });

  const patch = {
    schemaVersion: GUARDED_REPAIR_COMPONENT_MAP_PATCH_SCHEMA_VERSION,
    actionId: componentMapRepairActionId(suggestion?.kind ?? 'unknown', index),
    sourceSuggestionId: suggestion?.id ?? null,
    sourceKind: suggestion?.kind ?? null,
    risk: suggestion?.risk ?? null,
    operations: [operation],
    evidence: cloneJson(suggestion?.evidence ?? [])
  };

  diagnostics.push(...validateComponentMapRepairPatch(patch, adapterLock));
  if (!diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    matchingEntryIndexes(componentMap, operation.match, diagnostics);
  }
  return {
    patch: diagnostics.some((diagnostic) => diagnostic.severity === 'block') ? null : patch,
    diagnostics
  };
}

function applyOperation(entry, operation) {
  if (operation.op === 'replace-binding') {
    return {
      ...entry,
      binding: {
        ...cloneJson(operation.binding),
        stylePolicy: cloneJson(operation.binding.stylePolicy ?? entry.binding?.stylePolicy)
      },
      evidence: [...new Set([...(entry.evidence ?? []), `guarded-repair:${operation.sourceSuggestionId ?? operation.op}`])]
    };
  }
  if (operation.op === 'replace-slots') {
    return {
      ...entry,
      binding: {
        ...(entry.binding ?? {}),
        slots: cloneJson(operation.slots)
      },
      evidence: [...new Set([...(entry.evidence ?? []), `guarded-repair:${operation.sourceSuggestionId ?? operation.op}`])]
    };
  }
  return entry;
}

export function applyComponentMapRepairPatch({ componentMap, patch } = {}) {
  const diagnostics = [];
  validateComponentMap(componentMap, diagnostics);
  diagnostics.push(...validateComponentMapRepairPatch(patch));
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
    return { componentMap: cloneJson(componentMap), diagnostics };
  }

  const nextComponentMap = cloneJson(componentMap);
  for (const operation of patch.operations) {
    const indexes = matchingEntryIndexes(nextComponentMap, operation.match, diagnostics);
    if (diagnostics.some((diagnostic) => diagnostic.severity === 'block')) {
      return { componentMap: cloneJson(componentMap), diagnostics };
    }
    const [index] = indexes;
    nextComponentMap.entries[index] = applyOperation(nextComponentMap.entries[index], operation);
  }

  return { componentMap: nextComponentMap, diagnostics };
}
