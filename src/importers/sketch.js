import { readFile } from 'node:fs/promises';

import { readNormalizedDesign, toFilePath } from './normalized.js';

const SKETCH_BINARY_UNSUPPORTED = 'Binary .sketch archive parsing requires a zip parser and is outside this dependency-light v1 boundary.';

export const SKETCH_IMPORTER = {
  name: 'sketch',
  version: '1.0.0'
};

export const SKETCH_JSON_IMPORTER = {
  name: 'sketch-json',
  version: '1.0.0'
};

export function sketchUnsupportedDesign(filePath) {
  const absolutePath = toFilePath(filePath);

  return {
    unsupported: true,
    sourceFile: absolutePath,
    importer: SKETCH_IMPORTER,
    page: null,
    canvas: null,
    root: null,
    layerCount: 0,
    assets: [],
    diagnostics: [
      {
        code: 'importer.sketchBinaryUnsupported',
        severity: 'warning',
        message: SKETCH_BINARY_UNSUPPORTED,
        path: absolutePath
      }
    ]
  };
}

export async function readSketchDesign(filePath) {
  const absolutePath = toFilePath(filePath);

  if (absolutePath.endsWith('.sketch.json')) {
    const design = await readNormalizedDesign(absolutePath);
    return {
      ...design,
      importer: SKETCH_JSON_IMPORTER
    };
  }

  const bytes = await readFile(absolutePath);
  const isZipArchive = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (absolutePath.endsWith('.sketch') && isZipArchive) {
    return sketchUnsupportedDesign(absolutePath);
  }

  return sketchUnsupportedDesign(absolutePath);
}
