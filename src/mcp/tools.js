import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { exportPageSpec, inspectDesignFile, parseDesignFile } from '../core/pipeline.js';
import { writeHtmlPreview } from '../render/html-preview.js';
import { validatePageSpec } from '../schema/validate.js';

const designFileProperty = {
  type: 'string',
  description: 'Path to a normalized design file or supported design export.'
};

const outDirProperty = {
  type: 'string',
  description: 'Directory where large artifacts should be written.'
};

export const pixelRosettaTools = [
  {
    name: 'inspect_design_file',
    description: 'Inspect a design source and return page, layer, asset, and diagnostic summary data.',
    inputSchema: {
      type: 'object',
      required: ['designFile'],
      properties: { designFile: designFileProperty }
    }
  },
  {
    name: 'parse_design_file',
    description: 'Parse a design source into a normalized Design AST artifact and return its path.',
    inputSchema: {
      type: 'object',
      required: ['designFile', 'outDir'],
      properties: { designFile: designFileProperty, outDir: outDirProperty }
    }
  },
  {
    name: 'export_page_spec',
    description: 'Export a design source into Agent Page Spec artifacts suitable for coding agents.',
    inputSchema: {
      type: 'object',
      required: ['designFile', 'outDir'],
      properties: {
        designFile: designFileProperty,
        outDir: outDirProperty,
        profile: { type: 'string', description: 'Optional project profile name.' }
      }
    }
  },
  {
    name: 'render_ui_preview',
    description: 'Export a design source into Agent Page Spec artifacts and a static HTML UI preview.',
    inputSchema: {
      type: 'object',
      required: ['designFile', 'outDir'],
      properties: {
        designFile: designFileProperty,
        outDir: outDirProperty,
        profile: { type: 'string', description: 'Optional project profile name.' }
      }
    }
  },
  {
    name: 'validate_page_spec',
    description: 'Validate an Agent Page Spec artifact and return structured diagnostics.',
    inputSchema: {
      type: 'object',
      required: ['pageSpecFile'],
      properties: {
        pageSpecFile: { type: 'string', description: 'Path to an Agent Page Spec JSON artifact.' }
      }
    }
  }
];

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function toolResult(structuredContent) {
  return { structuredContent };
}

async function parseTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const ast = await parseDesignFile(args.designFile);
  const artifactPath = join(args.outDir, 'design-ast.json');
  await writeJsonArtifact(artifactPath, ast);
  return toolResult({ artifactPath, diagnostics: ast.diagnostics ?? [] });
}

async function exportTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);

  return toolResult({
    pageSpecPath,
    diagnosticsPath,
    assetCount: spec.assets.length,
    diagnostics: spec.diagnostics
  });
}

async function previewTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  const preview = await writeHtmlPreview(spec, args.outDir);

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);

  return toolResult({
    pageSpecPath,
    diagnosticsPath,
    previewPath: preview.previewPath,
    diagnostics: spec.diagnostics
  });
}

export async function callPixelRosettaTool(name, args = {}) {
  if (name === 'inspect_design_file') {
    return toolResult(await inspectDesignFile(args.designFile));
  }

  if (name === 'parse_design_file') {
    return parseTool(args);
  }

  if (name === 'export_page_spec') {
    return exportTool(args);
  }

  if (name === 'render_ui_preview') {
    return previewTool(args);
  }

  if (name === 'validate_page_spec') {
    const spec = JSON.parse(await readFile(args.pageSpecFile, 'utf8'));
    return toolResult(validatePageSpec(spec));
  }

  throw new Error(`Unknown PixelRosetta MCP tool: ${name}`);
}
