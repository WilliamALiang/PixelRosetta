import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { exportPageSpec } from '../src/core/pipeline.js';
import { sketchArchiveWithGradientFill, sketchArchiveWithImageFill } from './helpers/sketch-archive.js';

const fixturePath = new URL('../fixtures/normalized/home.json', import.meta.url);

test('exportPageSpec extracts non-color design tokens with source traceability', async () => {
  const spec = await exportPageSpec(fixturePath, { adapter: 'html' });

  assert.deepEqual(spec.tokens.typography, [
    {
      id: 'typography-inter-56-700-64',
      fontFamily: 'Inter',
      fontSize: 56,
      fontWeight: 700,
      lineHeight: 64,
      sourceLayerIds: ['hero-title']
    },
    {
      id: 'typography-inter-16-600-20',
      fontFamily: 'Inter',
      fontSize: 16,
      fontWeight: 600,
      lineHeight: 20,
      sourceLayerIds: ['button-label']
    }
  ]);

  assert.deepEqual(spec.tokens.spacing, [
    {
      id: 'spacing-28',
      value: 28,
      sourceLayerIds: ['hero-title', 'primary-button']
    }
  ]);

  assert.deepEqual(spec.tokens.radii, [
    {
      id: 'radius-8',
      value: 8,
      sourceLayerIds: ['primary-button', 'button-bg']
    }
  ]);

  assert.deepEqual(spec.tokens.shadows, [
    {
      id: 'shadow-0-8-20-0-1d4ed833',
      x: 0,
      y: 8,
      blur: 20,
      spread: 0,
      color: '#1d4ed833',
      sourceLayerIds: ['button-bg']
    }
  ]);

  assert.deepEqual(spec.tokens.borders, [
    {
      id: 'border-1-1d4ed8',
      width: 1,
      color: '#1d4ed8',
      sourceLayerIds: ['button-bg']
    }
  ]);

  assert.deepEqual(spec.tokens.opacity, [
    {
      id: 'opacity-0_92',
      value: 0.92,
      sourceLayerIds: ['logo-image']
    }
  ]);
});

test('exportPageSpec does not emit gradient fills as color tokens', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-token-gradient-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithGradientFill());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });

  assert.equal(
    spec.tokens.colors.some((token) => token.value.includes('gradient(')),
    false
  );
});

test('exportPageSpec does not emit image fills as color tokens', async () => {
  const sketchDir = await mkdtemp(join(tmpdir(), 'pixelrosetta-token-image-fill-source-'));
  const sketchPath = join(sketchDir, 'home.sketch');
  await writeFile(sketchPath, sketchArchiveWithImageFill());

  const spec = await exportPageSpec(sketchPath, { adapter: 'html' });

  assert.equal(
    spec.tokens.colors.some((token) => token.value.startsWith('url(')),
    false
  );
});
