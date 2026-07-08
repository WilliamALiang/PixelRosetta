import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { SKETCH_BITMAP_PNG } from './sketch-archive.js';

export async function writeFakeSketchtool(dir, {
  logPath = join(dir, 'sketchtool-args.log'),
  pngBytes = SKETCH_BITMAP_PNG,
  emptyItems = []
} = {}) {
  const sketchtoolPath = join(dir, 'fake-sketchtool.cjs');
  const script = `#!/usr/bin/env node
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const args = process.argv.slice(2);
writeFileSync(${JSON.stringify(logPath)}, JSON.stringify(args) + '\\n', { flag: 'a' });

function flagValue(name) {
  const inline = args.find((arg) => arg.startsWith(name + '='));
  if (inline) {
    return inline.slice(name.length + 1);
  }
  const index = args.indexOf(name);
  return index === -1 ? null : args[index + 1];
}

const outputDir = flagValue('--output') || process.cwd();
const item = flagValue('--item') || (flagValue('--items') || 'layer').split(',')[0];
mkdirSync(outputDir, { recursive: true });
const emptyItems = new Set(${JSON.stringify(emptyItems)});
if (emptyItems.has(item)) {
  process.exit(0);
}
writeFileSync(join(outputDir, item + '.png'), Buffer.from(${JSON.stringify(Buffer.from(pngBytes).toString('base64'))}, 'base64'));
`;
  await writeFile(sketchtoolPath, script, 'utf8');
  await chmod(sketchtoolPath, 0o755);
  return { sketchtoolPath, logPath };
}
