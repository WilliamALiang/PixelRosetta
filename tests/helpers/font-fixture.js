import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MAGIC = 'PIXELROSETTA_TEST_FONT_V1\n';
const LICENSE_TEXT = ['PixelRosetta deterministic test-font fixture.', 'Copyright 2026 PixelRosetta contributors.', 'SPDX-License-Identifier: CC0-1.0', ''].join('\n');

function sha256(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

export const TEST_FONT_LICENSE = Object.freeze({
  spdxLicenseId: 'CC0-1.0',
  grantId: 'pixelrosetta-test-fixture-cc0-v1',
  grantTextSha256: sha256(Buffer.from(LICENSE_TEXT, 'utf8')),
  scope: 'ui-delivery'
});

export async function writeTestFont(dir, { postScriptName = 'PixelRosettaFixture-Regular', family = 'PixelRosetta Fixture', subfamily = 'Regular' } = {}) {
  await mkdir(dir, { recursive: true });
  const metadata = { family, postScriptName, subfamily, variationAxes: {} };
  const bytes = Buffer.from(`${MAGIC}${JSON.stringify(metadata)}\n${LICENSE_TEXT}`, 'utf8');
  const path = join(dir, `${postScriptName}.otf`);
  await writeFile(path, bytes);
  return { path, byteLength: bytes.length, sha256: sha256(bytes), grant: { postScriptName, sha256: sha256(bytes), ...TEST_FONT_LICENSE } };
}

export async function inspectTestFont(filePath, suppliedBytes = null) {
  const text = suppliedBytes ? Buffer.from(suppliedBytes).toString('utf8') : await readFile(filePath, 'utf8');
  if (!text.startsWith(MAGIC)) throw new Error('not a deterministic PixelRosetta test font');
  const metadata = JSON.parse(text.slice(MAGIC.length).split('\n', 1)[0]);
  return [{ family: metadata.family, postScriptName: metadata.postScriptName, style: metadata.subfamily, variationAxes: metadata.variationAxes }];
}
