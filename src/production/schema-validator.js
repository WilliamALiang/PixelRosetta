const ANNOTATION_KEYWORDS = new Set(['$schema', '$id', '$defs', 'title', 'description', 'default', 'examples']);
const ASSERTION_KEYWORDS = new Set([
  '$ref', 'type', 'required', 'properties', 'additionalProperties', 'const', 'enum',
  'pattern', 'format', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'minLength', 'maxLength', 'minItems', 'maxItems', 'items', 'prefixItems', 'contains',
  'minContains', 'maxContains', 'uniqueItems', 'minProperties', 'maxProperties',
  'allOf', 'anyOf', 'oneOf', 'if', 'then', 'else', 'not'
]);

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const pointer = (base, part) => `${base}/${String(part).replaceAll('~', '~0').replaceAll('/', '~1')}`;

function schemaError(code, message, path) {
  return { code, severity: 'error', message, path };
}

function resolveLocalRef(root, ref) {
  if (ref === '#') return root;
  if (typeof ref !== 'string' || !ref.startsWith('#/')) throw new Error(`Unsupported JSON Schema reference: ${ref}`);
  return ref.slice(2).split('/').reduce((value, token) => value?.[token.replaceAll('~1', '/').replaceAll('~0', '~')], root);
}

function assertKnownKeywords(schema) {
  if (typeof schema === 'boolean') return;
  if (!isObject(schema)) throw new TypeError('JSON Schema nodes must be objects or booleans');
  for (const key of Object.keys(schema)) {
    if (!ANNOTATION_KEYWORDS.has(key) && !ASSERTION_KEYWORDS.has(key)) throw new Error(`Unsupported JSON Schema keyword: ${key}`);
  }
  for (const child of Object.values(schema.$defs ?? {})) assertKnownKeywords(child);
  for (const child of Object.values(schema.properties ?? {})) assertKnownKeywords(child);
  for (const key of ['additionalProperties', 'items', 'contains', 'not', 'if', 'then', 'else']) if (isObject(schema[key]) || typeof schema[key] === 'boolean') assertKnownKeywords(schema[key]);
  for (const key of ['prefixItems', 'allOf', 'anyOf', 'oneOf']) for (const child of schema[key] ?? []) assertKnownKeywords(child);
}

function matchesType(type, value) {
  if (Array.isArray(type)) return type.some((entry) => matchesType(entry, value));
  return ({ null: value === null, object: isObject(value), array: Array.isArray(value), string: typeof value === 'string', boolean: typeof value === 'boolean', number: typeof value === 'number' && Number.isFinite(value), integer: Number.isInteger(value) })[type] === true;
}

function evaluate(schema, value, root, path) {
  if (schema === true) return [];
  if (schema === false) return [schemaError('schema.false', 'The false schema rejects every value', path)];
  if (schema.$ref) return evaluate(resolveLocalRef(root, schema.$ref), value, root, path);
  const diagnostics = [];
  const add = (code, message) => diagnostics.push(schemaError(code, message, path));
  if (schema.type !== undefined && !matchesType(schema.type, value)) {
    add('schema.type', `Expected ${JSON.stringify(schema.type)}`);
    return diagnostics;
  }
  if ('const' in schema && !same(value, schema.const)) add('schema.const', 'Value does not equal const');
  if (schema.enum && !schema.enum.some((entry) => same(entry, value))) add('schema.enum', 'Value is not in enum');
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) add('schema.minimum', `Value must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) add('schema.maximum', `Value must be at most ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) add('schema.exclusiveMinimum', `Value must be greater than ${schema.exclusiveMinimum}`);
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) add('schema.exclusiveMaximum', `Value must be less than ${schema.exclusiveMaximum}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) add('schema.minLength', 'String is too short');
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) add('schema.maxLength', 'String is too long');
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) add('schema.pattern', 'String does not match pattern');
    if (schema.format === 'date-time' && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || Number.isNaN(Date.parse(value)))) add('schema.format', 'String is not a valid date-time');
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) add('schema.minItems', 'Array has too few items');
    if (schema.maxItems !== undefined && value.length > schema.maxItems) add('schema.maxItems', 'Array has too many items');
    if (schema.uniqueItems && value.some((entry, index) => value.slice(0, index).some((other) => same(entry, other)))) add('schema.uniqueItems', 'Array items must be unique');
    for (const [index, child] of (schema.prefixItems ?? []).entries()) if (index < value.length) diagnostics.push(...evaluate(child, value[index], root, pointer(path, index)));
    if (schema.items !== undefined) for (let index = (schema.prefixItems ?? []).length; index < value.length; index += 1) diagnostics.push(...evaluate(schema.items, value[index], root, pointer(path, index)));
    if (schema.contains !== undefined) {
      const count = value.filter((entry, index) => evaluate(schema.contains, entry, root, pointer(path, index)).length === 0).length;
      const minimum = schema.minContains ?? 1;
      if (count < minimum) add('schema.minContains', `Array must contain at least ${minimum} matching items`);
      if (schema.maxContains !== undefined && count > schema.maxContains) add('schema.maxContains', `Array must contain at most ${schema.maxContains} matching items`);
    }
  }
  if (isObject(value)) {
    const keys = Object.keys(value);
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) add('schema.minProperties', 'Object has too few properties');
    if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) add('schema.maxProperties', 'Object has too many properties');
    for (const name of schema.required ?? []) if (!(name in value)) diagnostics.push(schemaError('schema.required', `Missing required property ${name}`, pointer(path, name)));
    for (const [name, child] of Object.entries(schema.properties ?? {})) if (name in value) diagnostics.push(...evaluate(child, value[name], root, pointer(path, name)));
    const extras = keys.filter((name) => !(name in (schema.properties ?? {})));
    if (schema.additionalProperties === false) for (const name of extras) diagnostics.push(schemaError('schema.additionalProperties', `Unexpected property ${name}`, pointer(path, name)));
    else if (isObject(schema.additionalProperties) || typeof schema.additionalProperties === 'boolean') for (const name of extras) diagnostics.push(...evaluate(schema.additionalProperties, value[name], root, pointer(path, name)));
  }
  for (const child of schema.allOf ?? []) diagnostics.push(...evaluate(child, value, root, path));
  if (schema.anyOf && !schema.anyOf.some((child) => evaluate(child, value, root, path).length === 0)) add('schema.anyOf', 'Value must match at least one branch');
  if (schema.oneOf && schema.oneOf.filter((child) => evaluate(child, value, root, path).length === 0).length !== 1) add('schema.oneOf', 'Value must match exactly one branch');
  if (schema.not && evaluate(schema.not, value, root, path).length === 0) add('schema.not', 'Value matches a forbidden schema');
  if (schema.if) diagnostics.push(...evaluate(evaluate(schema.if, value, root, path).length === 0 ? schema.then ?? true : schema.else ?? true, value, root, path));
  return diagnostics;
}

export function validateJsonSchema({ schema, value }) {
  assertKnownKeywords(schema);
  const diagnostics = evaluate(schema, value, schema, '#');
  return { valid: diagnostics.length === 0, diagnostics };
}
