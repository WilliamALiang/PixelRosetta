import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateJsonSchema } from '../src/production/schema-validator.js';

test('validates local refs, bounds, uniqueness, contains cardinality, and conditional branches', () => {
  const schema = {
    type: 'object',
    required: ['mode', 'score', 'items'],
    properties: {
      mode: { enum: ['strict', 'relaxed'] },
      score: { type: 'number', minimum: 0, maximum: 1, exclusiveMinimum: -1, exclusiveMaximum: 2 },
      items: {
        type: 'array', minItems: 2, maxItems: 3, uniqueItems: true,
        items: { $ref: '#/$defs/item' },
        contains: { properties: { required: { const: true } }, required: ['required'] },
        minContains: 1, maxContains: 1
      }
    },
    allOf: [{ if: { properties: { mode: { const: 'strict' } } }, then: { properties: { score: { minimum: 0.9 } } }, else: { properties: { score: { minimum: 0.5 } } } }],
    $defs: { item: { type: 'object', required: ['id'], minProperties: 1, maxProperties: 2, properties: { id: { type: 'string', minLength: 1, pattern: '^[a-z]+$' }, required: { type: 'boolean' } }, additionalProperties: false } },
    additionalProperties: false
  };

  assert.deepEqual(validateJsonSchema({ schema, value: { mode: 'strict', score: 0.95, items: [{ id: 'a', required: true }, { id: 'b' }] } }), { valid: true, diagnostics: [] });
  const invalid = validateJsonSchema({ schema, value: { mode: 'strict', score: 0.5, items: [{ id: 'A', required: true }, { id: 'A', required: true }] } });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.diagnostics.some(({ code }) => code === 'schema.minimum'));
  assert.ok(invalid.diagnostics.some(({ code }) => code === 'schema.uniqueItems'));
  assert.ok(invalid.diagnostics.some(({ code }) => code === 'schema.maxContains'));
  assert.ok(invalid.diagnostics.some(({ code }) => code === 'schema.pattern'));
});

test('supports oneOf, anyOf, not, prefixItems, and date-time format', () => {
  const result = validateJsonSchema({
    schema: {
      type: 'array',
      prefixItems: [{ type: 'string', format: 'date-time' }],
      items: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      contains: { oneOf: [{ const: 'ready' }, { const: 'blocked' }] },
      not: { maxItems: 1 }
    },
    value: ['2026-07-11T00:00:00.000Z', 'ready']
  });
  assert.equal(result.valid, true);
});

test('throws for unsupported schema keywords instead of silently skipping them', () => {
  assert.throws(
    () => validateJsonSchema({ schema: { type: 'string', madeUpKeyword: true }, value: 'x' }),
    /Unsupported JSON Schema keyword: madeUpKeyword/
  );
});
