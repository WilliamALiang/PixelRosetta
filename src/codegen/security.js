const BREAKOUT = /[;{}<>`\\]|<\/\s*(style|script|template)/i;
const ACTIVE_URL = /(?:javascript|vbscript|data):|@import|expression\s*\(/i;
const SAFE_IMPORTS = new Set(['vue', 'ant-design-vue', 'vant']);

export function assertSafeCssValue(value, label = 'CSS value') {
  const text = String(value ?? '');
  if (BREAKOUT.test(text) || ACTIVE_URL.test(text)) throw new Error(`${label} contains an active URL or CSS/template breakout.`);
  for (const match of text.matchAll(/url\(([^)]+)\)/gi)) assertSafeAssetPath(match[1].trim().replace(/^['"]|['"]$/g, ''));
  return text;
}

export function assertSafeAssetPath(value) {
  const path = String(value ?? '').replaceAll('\\', '/');
  if (!path.startsWith('assets/') || path.startsWith('/') || path.split('/').includes('..') || ACTIVE_URL.test(path) || BREAKOUT.test(path)) throw new Error(`Unsafe generated asset path: ${value}`);
  return path;
}

export function assertSafeImport(spec) {
  if (!SAFE_IMPORTS.has(spec?.source) || !/^[A-Za-z_$][\w$]*$/.test(spec?.name ?? '') || !/^[A-Za-z_$][\w$]*$/.test(spec?.as ?? '')) throw new Error(`Unsafe generated import: ${JSON.stringify(spec)}`);
  return spec;
}

export function assertIntentLabel(value) {
  if (!['activate', 'change', 'submit'].includes(value)) throw new Error(`Unsupported generated event intent: ${value}`);
  return value;
}

export function assertCssEnum(value, allowed, label) {
  if (!allowed.includes(value)) throw new Error(`Unsupported ${label}: ${value}`);
  return value;
}
