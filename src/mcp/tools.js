import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { validateComponentAdapter } from '../codegen/adapters/validate.js';
import { applyGuardedRepair } from '../codegen/guarded-repair/apply.js';
import { createGuardedRepairPlan } from '../codegen/guarded-repair/create.js';
import { createAgentHandoff } from '../codegen/handoff/create.js';
import { generateHtmlUi } from '../codegen/html.js';
import { evaluateIntegrationQuality } from '../codegen/quality/evaluate.js';
import { applyIntegrationPlan } from '../codegen/integration/apply.js';
import { generateReactUi } from '../codegen/react.js';
import { generateVueUi } from '../codegen/vue.js';
import {
  buildDeliveryManifest,
  integrateDeliveryPages,
  packageImports,
  resolveTargetModule,
  stablePageName
} from '../codegen/delivery-manifest.js';
import {
  createSemanticTaggingRequestFromDesign,
  exportPageSpec,
  exportPageSpecBatch,
  inspectDesignFile,
  loadDesignExportProvider,
  parseDesignFile
} from '../core/pipeline.js';
import { applyHtmlRepairPlan } from '../repair/apply-html.js';
import { runHtmlRepairLoop } from '../repair/loop.js';
import { createRepairPlan } from '../repair/plan.js';
import { writePreviewArtifacts } from '../render/preview-artifacts.js';
import { validatePageSpec } from '../schema/validate.js';
import {
  applySemanticTagsToPageSpec,
  createSemanticTaggingRequest,
  validateSemanticTaggingPatch
} from '../semantic/tagging.js';
import { writeSemanticTaggingArtifacts } from '../semantic/artifacts.js';
import { compareScreenshots } from '../visual/diff.js';
import { capturePreviewScreenshot } from '../visual/screenshot.js';
import { deliverUiPackage, inspectProductionReadiness, resumeDeliveryJob } from '../production/index.js';
import { createNativeEvidencePack, validateNativeEvidencePack } from '../agent-api.js';
import { generateUiPackage } from '../codegen/vue/package-compiler.js';
import { createIntegrationPlan } from '../codegen/vue/integration-plan.js';
import { verifyUiPackage } from '../production/verification/verify-package.js';
import { verifyProjectDelivery } from '../project-delivery/verify.js';
import { withArtifactIndex } from './artifact-index.js';

// v2/v3 EN: MCP tools are thin wrappers; core modules own parsing, rendering, diffing, and repair behavior.
// v2/v3 中文：MCP 工具保持薄封装；解析、渲染、diff 和修复逻辑由核心模块负责。
const designFileProperty = {
  type: 'string',
  description: 'Path to a normalized design file or supported design export.'
};

const outDirProperty = {
  type: 'string',
  description: 'Directory where generated artifacts should be written. Use a dedicated directory inside the agent workspace, a system temporary directory, or an explicit user-requested delivery directory. This must not be the PixelRosetta plugin source directory or the design source directory unless the user explicitly selected that directory for delivery.'
};

const productionRequestInputSchema = {
  type: 'object', additionalProperties: false,
  required: ['schemaVersion', 'designFile', 'selection', 'nativeEvidence', 'target', 'fontSources', 'outDir'],
  properties: {
    schemaVersion: { type: 'string', enum: ['pixelrosetta.production-request.v1'] }, designFile: designFileProperty,
    selection: { type: 'object', additionalProperties: false, required: ['artboardIds'], properties: { artboardIds: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string' } } } },
    nativeEvidence: { type: 'object', additionalProperties: false, required: ['mode'], properties: { mode: { type: 'string', enum: ['auto', 'pack', 'local'] }, packPath: { type: 'string' } } },
    target: { type: 'object', additionalProperties: false, required: ['framework', 'language', 'outputKind'], properties: { framework: { type: 'string', enum: ['vue'] }, language: { type: 'string', enum: ['typescript'] }, outputKind: { type: 'string', enum: ['ui-package'] } } },
    fontSources: { type: 'array', items: { type: 'string' } }, policyFile: { type: 'string' }, outDir: outDirProperty
  }
};

const transientSemanticOutDirProperty = {
  type: 'string',
  description: 'Directory for transient semantic-tagging artifacts. Use a dedicated directory inside the agent workspace, a system temporary directory, or an explicit user-requested delivery directory. This must not be the PixelRosetta plugin source directory or the design source directory.'
};

const designExportManifestProperty = {
  type: 'string',
  description: 'Optional path to a PixelRosetta design export manifest that maps Sketch layer ids to native PNG assets.'
};

const designExportProviderProperties = {
  designExportManifest: designExportManifestProperty,
  designExportProvider: {
    type: 'string',
    description: 'Optional native design export provider. Binary .sketch inputs default to safe auto export when available; use auto explicitly for the same behavior or sketchtool to require Sketch layer PNG export.'
  },
  sketchtoolPath: {
    type: 'string',
    description: 'Optional path to Sketch.app sketchtool when designExportProvider is auto or sketchtool.'
  }
};

const semanticPatchProperties = {
  semanticPatch: {
    type: 'object',
    description: 'Optional PixelRosetta semantic tag patch JSON. The patch is validated before it can affect resource binding or code generation.'
  },
  semanticPatchFile: {
    type: 'string',
    description: 'Optional path to a PixelRosetta semantic tag patch JSON file.'
  }
};

const designSelectionProperties = {
  pageId: { type: 'string', description: 'Optional Sketch page id to read.' },
  pageName: { type: 'string', description: 'Optional Sketch page name to read.' },
  artboardSelection: {
    type: 'string',
    description: 'Optional Sketch artboard selection mode. Use all-pages for all page artboards or all-artboards to include resource sheets too.'
  },
  artboardId: { type: 'string', description: 'Optional Sketch artboard id to render as the page.' },
  artboardName: { type: 'string', description: 'Optional Sketch artboard name to render as the page.' },
  artboardIds: {
    type: 'array',
    items: { type: 'string' },
    description: 'Optional multiple Sketch artboard ids for batch export.'
  },
  artboardNames: {
    type: 'array',
    items: { type: 'string' },
    description: 'Optional multiple Sketch artboard names for batch export.'
  },
  resourceArtboardSelection: {
    type: 'string',
    description: 'Optional resource artboard mode: auto, all, or none. Resource artboards provide cut assets and icon fallbacks.'
  },
  resourceArtboardId: { type: 'string', description: 'Optional resource/cut artboard id to associate with the selected page.' },
  resourceArtboardName: { type: 'string', description: 'Optional resource/cut artboard name to associate with the selected page.' }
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
      properties: { designFile: designFileProperty, outDir: outDirProperty, ...designSelectionProperties }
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
        profile: { type: 'string', description: 'Optional project profile name.' },
        ...designExportProviderProperties,
        ...semanticPatchProperties,
        ...designSelectionProperties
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
        profile: { type: 'string', description: 'Optional project profile name.' },
        ...designExportProviderProperties,
        ...semanticPatchProperties,
        includeDebugFlatPreview: { type: 'boolean', description: 'When true, also write debug-flat-preview.html as a debug-only flat preview.' },
        ...designSelectionProperties
      }
    }
  },
  {
    name: 'render_ui_screenshot',
    description: 'Render a static PixelRosetta HTML preview into a deterministic PNG screenshot artifact.',
    inputSchema: {
      type: 'object',
      required: ['previewPath', 'outDir'],
      properties: {
        previewPath: {
          type: 'string',
          description: 'Exact previewPath returned by render_ui_preview. Batch previews are named preview-<artboardId>.html; never guess preview.html, index.html, or page-*/preview.html.'
        },
        outDir: outDirProperty,
        viewport: {
          type: 'object',
          description: 'Optional screenshot viewport in CSS pixels.',
          properties: {
            width: { type: 'number' },
            height: { type: 'number' }
          }
        }
      }
    }
  },
  {
    name: 'compare_ui_preview',
    description: 'Compare two PNG screenshots and write a structured diff report with a diff image artifact.',
    inputSchema: {
      type: 'object',
      required: ['actualPath', 'expectedPath', 'outDir'],
      properties: {
        actualPath: { type: 'string', description: 'Path to the actual PNG screenshot.' },
        expectedPath: { type: 'string', description: 'Path to the expected PNG screenshot.' },
        outDir: outDirProperty,
        threshold: { type: 'number', description: 'Allowed changed pixel ratio before the report is invalid.' }
      }
    }
  },
  {
    name: 'analyze_ui_diff',
    description: 'Compare two PNG screenshots and include clustered visual-drift analysis for repair planning.',
    inputSchema: {
      type: 'object',
      required: ['actualPath', 'expectedPath', 'outDir'],
      properties: {
        actualPath: { type: 'string', description: 'Path to the actual PNG screenshot.' },
        expectedPath: { type: 'string', description: 'Path to the expected PNG screenshot.' },
        outDir: outDirProperty,
        threshold: { type: 'number', description: 'Allowed changed pixel ratio before the report is invalid.' }
      }
    }
  },
  {
    name: 'generate_ui_code',
    description: 'Generate source-traceable static UI code artifacts from a design source through Agent Page Spec.',
    inputSchema: {
      type: 'object',
      required: ['designFile', 'outDir'],
      properties: {
        designFile: designFileProperty,
        outDir: outDirProperty,
        target: { type: 'string', description: 'Code generation target. Supports html, react, or vue.' },
        profile: { type: 'string', description: 'Optional project profile name.' },
        ...designExportProviderProperties,
        ...semanticPatchProperties,
        ...designSelectionProperties,
        reactProfile: { type: 'string', description: 'React generation profile: absolute or component.' },
        vueProfile: { type: 'string', description: 'Vue generation profile: absolute or component.' },
        pageMode: {
          type: 'string',
          enum: ['single', 'one-file-per-artboard'],
          description: 'Generate one package per selected page artboard. Multiple explicit selections always use one-file-per-artboard.'
        },
        componentBindingConfig: {
          type: 'object',
          description: 'Optional Vue Component Binding Protocol v1 config. Use componentLibraries for mixed Ant Design Vue, Vant, and project-local adapters.'
        },
        projectRoot: { type: 'string', description: 'Optional Vue project root for read-only project-aware binding.' },
        targetModule: { type: 'string', description: 'Workspace-relative module directory used as the only integration destination.' },
        allowedUiLibraries: { type: 'array', items: { type: 'string' }, description: 'UI libraries allowed in generated source.' },
        forbiddenDependencies: { type: 'array', items: { type: 'string' }, description: 'Dependencies that must not appear in generated source.' },
        integrate: { type: 'boolean', description: 'Validate and integrate generated pages into targetModule when true.' },
        integrationPack: { type: 'boolean', description: 'When true, write v6 Vue Project Integration Pack artifacts for dry-run review.' },
        bindingMemoryFile: { type: 'string', description: 'Optional component-map.generated.json file to reuse previous project binding choices.' }
      }
    }
  },
  {
    name: 'create_repair_plan',
    description: 'Create source-traceable repair suggestions from an Agent Page Spec and a visual diff report.',
    inputSchema: {
      type: 'object',
      required: ['pageSpecFile', 'diffReportFile', 'outDir'],
      properties: {
        pageSpecFile: { type: 'string', description: 'Path to an Agent Page Spec JSON artifact.' },
        diffReportFile: { type: 'string', description: 'Path to a PixelRosetta diff report JSON artifact.' },
        outDir: outDirProperty
      }
    }
  },
  {
    name: 'apply_html_repair_plan',
    description: 'Apply bounded, source-matched repair suggestions to generated HTML/CSS artifacts.',
    inputSchema: {
      type: 'object',
      required: ['generatedDir', 'repairPlanFile'],
      properties: {
        generatedDir: { type: 'string', description: 'Directory containing generated index.html and styles.css.' },
        repairPlanFile: { type: 'string', description: 'Path to a PixelRosetta repair-plan JSON artifact.' },
        maxPatches: { type: 'number', description: 'Maximum number of repair suggestions to apply.' }
      }
    }
  },
  {
    name: 'run_repair_loop',
    description: 'Run a bounded screenshot, diff, repair, and verify loop over generated HTML artifacts.',
    inputSchema: {
      type: 'object',
      required: ['generatedDir', 'pageSpecFile', 'expectedPath', 'outDir'],
      properties: {
        generatedDir: { type: 'string' },
        pageSpecFile: { type: 'string' },
        expectedPath: { type: 'string' },
        outDir: outDirProperty,
        maxIterations: { type: 'number' },
        maxPatchesPerIteration: { type: 'number' },
        threshold: { type: 'number' },
        viewport: {
          type: 'object',
          properties: {
            width: { type: 'number' },
            height: { type: 'number' }
          }
        }
      }
    }
  },
  {
    name: 'convert_design_to_code',
    description: 'Export Page Spec and html, React, or Vue artifacts from a design source in one agent-friendly call.',
    inputSchema: {
      type: 'object',
      required: ['designFile', 'outDir'],
      properties: {
        designFile: designFileProperty,
        outDir: outDirProperty,
        target: { type: 'string', description: 'Code generation target: html, react, or vue.' },
        profile: { type: 'string' },
        ...designExportProviderProperties,
        ...semanticPatchProperties,
        ...designSelectionProperties,
        reactProfile: { type: 'string' },
        vueProfile: { type: 'string' },
        componentBindingConfig: {
          type: 'object',
          description: 'Optional Vue Component Binding Protocol v1 config. Use componentLibraries for mixed Ant Design Vue, Vant, and project-local adapters.'
        },
        projectRoot: { type: 'string', description: 'Optional Vue project root for read-only project-aware binding.' },
        allowedUiLibraries: { type: 'array', items: { type: 'string' }, description: 'UI libraries allowed during Vue component binding.' },
        forbiddenDependencies: { type: 'array', items: { type: 'string' }, description: 'Dependencies excluded during Vue component binding.' },
        integrationPack: { type: 'boolean', description: 'When true, write v6 Vue Project Integration Pack artifacts for dry-run review.' },
        bindingMemoryFile: { type: 'string', description: 'Optional component-map.generated.json file to reuse previous project binding choices.' }
      }
    }
  },
  {
    name: 'convert_design_to_react',
    description: 'Export Page Spec and React artifacts from a design source in one agent-friendly call.',
    inputSchema: {
      type: 'object',
      required: ['designFile', 'outDir'],
      properties: {
        designFile: designFileProperty,
        outDir: outDirProperty,
        profile: { type: 'string' },
        ...designExportProviderProperties,
        ...semanticPatchProperties,
        ...designSelectionProperties,
        reactProfile: { type: 'string', description: 'React generation profile: absolute or component.' }
      }
    }
  },
  {
    name: 'apply_integration_plan',
    description: 'Apply explicitly accepted, validated PixelRosetta Vue integration-plan actions to a target project.',
    inputSchema: {
      type: 'object',
      required: ['planFile', 'projectRoot'],
      properties: {
        planFile: { type: 'string', description: 'Path to pixelrosetta.integration-plan.json.' },
        projectRoot: { type: 'string', description: 'Target Vue project root. Must match the plan project root.' },
        acceptedActionIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Action ids explicitly accepted for apply.'
        },
        dryRun: { type: 'boolean', description: 'When true, validate and report without writing project files.' },
        outDir: outDirProperty
      }
    }
  },
  {
    name: 'evaluate_integration_quality',
    description: 'Evaluate a PixelRosetta Vue integration pack and write quality report and repair-plan artifacts.',
    inputSchema: {
      type: 'object',
      required: ['planFile', 'projectRoot', 'outDir'],
      properties: {
        planFile: { type: 'string', description: 'Path to pixelrosetta.integration-plan.json.' },
        projectRoot: { type: 'string', description: 'Target Vue project root for static quality checks.' },
        pageSpecFile: { type: 'string', description: 'Optional Agent Page Spec JSON artifact.' },
        visualEvidenceFile: { type: 'string', description: 'Optional PixelRosetta Visual Evidence Protocol JSON artifact.' },
        expectedScreenshot: { type: 'string', description: 'Optional expected PNG screenshot.' },
        actualScreenshot: { type: 'string', description: 'Optional generated PNG screenshot.' },
        threshold: { type: 'number', description: 'Quality score threshold.' },
        outDir: outDirProperty
      }
    }
  },
  {
    name: 'create_agent_handoff',
    description: 'Write a conservative PixelRosetta agent handoff artifact with workflowSummary safe next-step hints from validated integration-pack evidence.',
    inputSchema: {
      type: 'object',
      required: ['planFile', 'projectRoot', 'outDir'],
      properties: {
        planFile: { type: 'string', description: 'Path to pixelrosetta.integration-plan.json.' },
        projectRoot: { type: 'string', description: 'Target Vue project root. Must match the plan project root.' },
        outDir: outDirProperty,
        qualityReportFile: { type: 'string', description: 'Optional pixelrosetta.quality-report.json artifact.' },
        qualityRepairPlanFile: { type: 'string', description: 'Optional pixelrosetta.quality-repair-plan.json artifact used to build safe next-step hints.' },
        visualEvidenceFile: { type: 'string', description: 'Optional PixelRosetta Visual Evidence Protocol JSON artifact.' },
        pageSpecFile: { type: 'string', description: 'Optional Agent Page Spec JSON artifact.' },
        expectedScreenshot: { type: 'string', description: 'Optional expected PNG screenshot.' },
        actualScreenshot: { type: 'string', description: 'Optional actual PNG screenshot.' },
        diffReportFile: { type: 'string', description: 'Optional visual diff report JSON artifact.' },
        diffImageFile: { type: 'string', description: 'Optional visual diff PNG artifact.' }
      }
    }
  },
  {
    name: 'create_guarded_repair_plan',
    description: 'Create a PixelRosetta v9.1/v9.2/v9.3 guarded repair plan from v8 handoff, v7 quality repair, and optional integration-pack artifacts.',
    inputSchema: {
      type: 'object',
      required: ['handoffFile', 'qualityRepairPlanFile', 'projectRoot', 'outDir'],
      properties: {
        handoffFile: { type: 'string', description: 'Path to pixelrosetta.agent-handoff.json.' },
        qualityRepairPlanFile: { type: 'string', description: 'Path to pixelrosetta.quality-repair-plan.json.' },
        projectRoot: { type: 'string', description: 'Target Vue project root. Must match the handoff project root.' },
        componentMapFile: { type: 'string', description: 'Optional path to PixelRosetta component-map.generated.json for v9.2 component-map repair.' },
        adapterLockFile: { type: 'string', description: 'Optional path to PixelRosetta adapter-lock.generated.json for v9.2 component-map validation.' },
        bindingReportFile: { type: 'string', description: 'Optional path to PixelRosetta component-bindings-report.json evidence.' },
        integrationPlanFile: { type: 'string', description: 'Optional path to pixelrosetta.integration-plan.json for v9.3 project integration repair evidence.' },
        projectContextFile: { type: 'string', description: 'Optional path to PixelRosetta project-context-report.json for v9.3 project integration repair evidence.' },
        themeDeltaReportFile: { type: 'string', description: 'Optional path to PixelRosetta theme-delta-report.json for v9.3 theme repair evidence.' },
        outDir: outDirProperty
      }
    }
  },
  {
    name: 'apply_guarded_repair',
    description: 'Dry-run or apply explicitly accepted PixelRosetta v9.1/v9.2 guarded repair actions.',
    inputSchema: {
      type: 'object',
      required: ['guardedRepairPlanFile', 'projectRoot'],
      properties: {
        guardedRepairPlanFile: { type: 'string', description: 'Path to pixelrosetta.guarded-repair-plan.json.' },
        projectRoot: { type: 'string', description: 'Target Vue project root. Must match the guarded repair plan.' },
        acceptedRepairIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Repair action ids explicitly accepted for apply.'
        },
        integrationPackDir: { type: 'string', description: 'Optional PixelRosetta integration pack directory for accepted v9.2 component-map updates.' },
        dryRun: { type: 'boolean', description: 'When true, validate and report without writing project files.' },
        outDir: outDirProperty
      }
    }
  },
  {
    name: 'validate_component_adapter',
    description: 'Validate a declarative Vue component-library adapter file and optional fixtures without importing project code.',
    inputSchema: {
      type: 'object',
      required: ['adapterFile'],
      properties: {
        adapterFile: { type: 'string', description: 'Path to a declarative adapter JSON artifact.' },
        fixturesDir: { type: 'string', description: 'Optional directory of adapter validation fixtures.' },
        outDir: outDirProperty
      }
    }
  },
  {
    name: 'create_design_semantic_tagging_request',
    description: 'Create a pre-binding bounded semantic tagging request directly from a design file, before resource binding, native export, preview, or code generation.',
    inputSchema: {
      type: 'object',
      required: ['designFile', 'outDir'],
      properties: {
        designFile: designFileProperty,
        outDir: transientSemanticOutDirProperty,
        ...designSelectionProperties
      }
    }
  },
  {
    name: 'create_semantic_tagging_request',
    description: 'Create a bounded semantic tagging request JSON artifact from an Agent Page Spec. This tool does not call a model.',
    inputSchema: {
      type: 'object',
      required: ['pageSpecFile', 'outDir'],
      properties: {
        pageSpecFile: { type: 'string', description: 'Path to an Agent Page Spec JSON artifact.' },
        outDir: transientSemanticOutDirProperty
      }
    }
  },
  {
    name: 'validate_semantic_tagging_patch',
    description: 'Validate an agent/model semantic tag patch against an immutable semantic tagging request JSON artifact.',
    inputSchema: {
      type: 'object',
      required: ['requestFile', 'patchFile', 'outDir'],
      properties: {
        requestFile: { type: 'string', description: 'Path to semantic-tagging-request.json.' },
        patchFile: { type: 'string', description: 'Path to a semantic tag patch JSON artifact.' },
        outDir: transientSemanticOutDirProperty
      }
    }
  },
  {
    name: 'apply_semantic_tagging_patch',
    description: 'Validate and apply a semantic tag patch to an Agent Page Spec JSON artifact.',
    inputSchema: {
      type: 'object',
      required: ['pageSpecFile', 'patchFile', 'outDir'],
      properties: {
        pageSpecFile: { type: 'string', description: 'Path to an Agent Page Spec JSON artifact.' },
        patchFile: { type: 'string', description: 'Path to a semantic tag patch JSON artifact.' },
        outDir: transientSemanticOutDirProperty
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
  },
  { name: 'inspect_production_readiness', description: 'Validate a production request and return read-only readiness without modifying an application project.', inputSchema: productionRequestInputSchema },
  { name: 'deliver_ui_package', description: 'Run fail-closed UI-package delivery and return pass, blocked, or error evidence.', inputSchema: productionRequestInputSchema },
  { name: 'resume_delivery_job', description: 'Resume a durable delivery job only after its persisted checkpoint is validated.', inputSchema: { type: 'object', additionalProperties: false, required: ['jobFile'], properties: { jobFile: { type: 'string' } } } }
  ,{ name: 'generate_ui_package', description: 'Generate an unsealed production Vue UI delivery candidate.', inputSchema: { type: 'object', additionalProperties: false, required: ['pageSpecFiles', 'factLedgerFile', 'designFile', 'nativeEvidencePackDir', 'selection', 'fontSources', 'outDir'], properties: { pageSpecFiles: { type: 'array', minItems: 1, items: { type: 'string' } }, factLedgerFile: { type: 'string' }, designFile: { type: 'string' }, nativeEvidencePackDir: { type: 'string' }, selection: { type: 'object', additionalProperties: false, required: ['artboardIds'], properties: { artboardIds: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string' } } } }, fontSources: { type: 'array', items: { type: 'string' } }, outDir: outDirProperty } } }
  ,{ name: 'create_integration_plan', description: 'Create read-only integration guidance for a Vue UI delivery candidate.', inputSchema: { type: 'object', additionalProperties: false, required: ['files', 'contracts', 'dependencies', 'verificationCases'], properties: { files: { type: 'array', items: { type: 'object', properties: {}, additionalProperties: true } }, contracts: { type: 'object', properties: {}, additionalProperties: true }, dependencies: { type: 'object', properties: {}, additionalProperties: true }, verificationCases: { type: 'object', properties: {}, additionalProperties: true } } } }
  ,{ name: 'verify_ui_package', description: 'Read-only verification of a sealed UI package and every manifest-bound file hash.', inputSchema: { type: 'object', additionalProperties: false, required: ['requestFile'], properties: { requestFile: { type: 'string' } } } }
  ,{
    name: 'create_native_evidence_pack', description: 'Create and validate a Portable Native Evidence Pack V2 for exact Sketch artboard IDs.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['designFile', 'artboardIds', 'outDir'], properties: { designFile: { type: 'string' }, artboardIds: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', minLength: 1 } }, outDir: outDirProperty, fontSources: { type: 'array', items: { type: 'string' } }, redistributeFonts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['postScriptName', 'sha256', 'spdxLicenseId', 'grantId', 'grantTextSha256', 'scope'], properties: { postScriptName: { type: 'string', minLength: 1 }, sha256: { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' }, spdxLicenseId: { type: 'string', minLength: 1 }, grantId: { type: 'string', minLength: 1 }, grantTextSha256: { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' }, scope: { type: 'string', enum: ['ui-delivery'] } } } } } }
  },
  { name: 'validate_native_evidence_pack', description: 'Validate every checksum, native raster, layer, and exact font fact in a Native Evidence Pack V2.', inputSchema: { type: 'object', additionalProperties: false, required: ['designFile', 'packDir'], properties: { designFile: { type: 'string' }, packDir: { type: 'string' }, artboardIds: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', minLength: 1 } }, fontSources: { type: 'array', items: { type: 'string' } } } } }
  ,{
    name: 'verify_project_delivery',
    description: 'Fail-closed completion gate for project-direct Vue work: run a real build, visit real HTTP pages, capture screenshots, and emit a machine-generated receipt.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['projectRoot', 'sourceFiles', 'build', 'routes', 'outDir'],
      properties: {
        projectRoot: { type: 'string', description: 'Absolute target project root.' },
        sourceFiles: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', minLength: 1 }, description: 'Project source files implemented for this delivery, relative to projectRoot or absolute paths inside it.' },
        build: {
          type: 'object',
          additionalProperties: false,
          required: ['executable', 'args'],
          properties: {
            executable: { type: 'string', enum: ['npm', 'npx', 'pnpm', 'yarn', 'bun'] },
            args: { type: 'array', minItems: 1, items: { type: 'string' } },
            cwd: { type: 'string', description: 'Optional build directory inside projectRoot.' },
            timeoutMs: { type: 'integer', minimum: 1, maximum: 1800000 },
            maxOutputBytes: { type: 'integer', minimum: 1024, maximum: 10485760 }
          }
        },
        routes: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'url', 'expectedText'],
            properties: {
              id: { type: 'string', minLength: 1 },
              url: { type: 'string', minLength: 1 },
              readySelector: { type: 'string', minLength: 1 },
              expectedText: { type: 'string', minLength: 1, description: 'Distinctive text that uniquely identifies this implemented page.' }
            }
          }
        },
        outDir: outDirProperty,
        viewport: {
          type: 'object',
          additionalProperties: false,
          properties: {
            width: { type: 'integer', minimum: 320, maximum: 4096 },
            height: { type: 'integer', minimum: 320, maximum: 4096 }
          }
        },
        navigationTimeoutMs: { type: 'integer', minimum: 1, maximum: 180000 }
      }
    }
  }
];

async function writeJsonArtifact(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function readJsonArtifact(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function toolResult(structuredContent) {
  return { structuredContent: withArtifactIndex(structuredContent) };
}

const KNOWN_UI_LIBRARIES = new Set(['ant-design-vue', 'vant', 'ultron-ui', 'element-plus', 'naive-ui', '@arco-design/web-vue']);

export function isUiLibraryDependency(dependency, configuredLibraries = []) {
  return KNOWN_UI_LIBRARIES.has(dependency) || configuredLibraries.includes(dependency);
}

export function validateDeliverySource(source, path) {
  const errors = [];
  if (/\.vue$/i.test(path)) {
    if (!/<template(?:\s|>)/i.test(source)) errors.push({ code: 'vue_template_missing', path });
    const template = source.match(/<template(?:\s[^>]*)?>([\s\S]*?)<\/template>/i)?.[1];
    if (template !== undefined) {
      const stack = [];
      for (const match of template.matchAll(/<\/?([A-Za-z][\w.-]*)(?:\s[^>]*)?\s*\/?>/g)) {
        const token = match[0];
        const tag = match[1];
        if (!tag || token.endsWith('/>') || /^<(?:img|input|br|hr|meta|link)\b/i.test(token)) continue;
        if (token.startsWith('</')) {
          if (stack.pop() !== tag) {
            errors.push({ code: 'vue_template_malformed', path });
            break;
          }
        } else stack.push(tag);
      }
      if (stack.length > 0 && !errors.some((error) => error.code === 'vue_template_malformed')) {
        errors.push({ code: 'vue_template_malformed', path });
      }
    }
  }
  return errors;
}

function designSelectionOptions(args = {}) {
  return {
    pageId: args.pageId,
    pageName: args.pageName,
    artboardSelection: args.artboardSelection,
    artboardId: args.artboardId,
    artboardName: args.artboardName,
    artboardIds: args.artboardIds,
    artboardNames: args.artboardNames,
    pageArtboardId: args.pageArtboardId,
    pageArtboardName: args.pageArtboardName,
    resourceArtboardSelection: args.resourceArtboardSelection,
    resourceArtboardId: args.resourceArtboardId,
    resourceArtboardName: args.resourceArtboardName,
    resourceArtboardIds: args.resourceArtboardIds,
    resourceArtboardNames: args.resourceArtboardNames
  };
}

async function designExportOptions(args = {}) {
  const designExportProvider = await loadDesignExportProvider({
    designFile: args.designFile,
    manifestPath: args.designExportManifest,
    provider: args.designExportProvider,
    sketchtoolPath: args.sketchtoolPath,
    exportRootDir: args.outDir ? join(args.outDir, '.pixelrosetta-sketchtool-export') : undefined
  });
  return designExportProvider ? { designExportProvider } : {};
}

async function semanticPatchOptions(args = {}) {
  if (args.semanticPatch) {
    return { semanticPatch: args.semanticPatch };
  }
  if (args.semanticPatchFile) {
    return { semanticPatch: await readJsonArtifact(args.semanticPatchFile) };
  }
  return {};
}

function needsBatchExport(options = {}) {
  return ['all-pages', 'all-artboards'].includes(options.artboardSelection) ||
    (options.artboardIds?.length ?? 0) > 1 ||
    (options.artboardNames?.length ?? 0) > 1;
}

function artifactSegment(value, index) {
  return String(value ?? `item-${index + 1}`)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${index + 1}`;
}

function normalizedDeliveryAssetPath(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const normalized = value.trim().replaceAll('\\', '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) return null;
  const parts = normalized.split('/').filter((part) => part && part !== '.');
  if (parts.length === 0 || parts.includes('..')) return null;
  return parts.join('/');
}

async function collectBatchDeliveryAssets(batch, outDir, targetRoot) {
  const records = new Map();
  const errors = [];
  for (const item of batch.items) {
    for (const asset of item.spec.assets ?? []) {
      const relativePath = normalizedDeliveryAssetPath(asset.path);
      if (!relativePath) {
        errors.push({
          code: 'invalid_asset_path',
          artboardId: item.artboardId,
          assetId: asset.id ?? null,
          path: asset.path ?? null
        });
        continue;
      }
      const current = records.get(relativePath) ?? {
        relativePath,
        sourcePath: join(outDir, ...relativePath.split('/')),
        artboardIds: new Set(),
        pageIds: new Set(),
        assetIds: new Set(),
        declaredHashes: new Set()
      };
      current.artboardIds.add(item.artboardId);
      if (item.pageId) current.pageIds.add(item.pageId);
      if (asset.id) current.assetIds.add(asset.id);
      if (asset.hash) current.declaredHashes.add(asset.hash);
      records.set(relativePath, current);
    }
  }

  const assets = [];
  for (const record of records.values()) {
    if (record.declaredHashes.size > 1) {
      errors.push({
        code: 'conflicting_asset_definition',
        path: record.relativePath,
        hashes: [...record.declaredHashes]
      });
      continue;
    }
    try {
      const stat = await lstat(record.sourcePath);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('asset is not a regular file');
      const bytes = await readFile(record.sourcePath);
      assets.push({
        pageId: [...record.pageIds][0] ?? null,
        pageIds: [...record.pageIds],
        artboardIds: [...record.artboardIds],
        assetIds: [...record.assetIds],
        relativePath: record.relativePath,
        sourcePath: record.sourcePath,
        targetPath: targetRoot
          ? join(targetRoot, 'views', ...record.relativePath.split('/'))
          : null,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        byteLength: bytes.length
      });
    } catch (error) {
      errors.push({
        code: 'missing_asset_source',
        path: record.relativePath,
        sourcePath: record.sourcePath,
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return { assets, errors };
}

async function writePageSpecBatchArtifacts(batch, outDir, {
  includePreview = false,
  includeDebugFlatPreview = false,
  designReferenceProvider = null
} = {}) {
  await mkdir(outDir, { recursive: true });
  const items = [];

  for (const [index, item] of batch.items.entries()) {
    const segment = artifactSegment(item.artboardId, index);
    const pageSpecPath = join(outDir, `page-spec-${segment}.json`);
    const diagnosticsPath = join(outDir, `diagnostics-${segment}.json`);
    await writeJsonArtifact(pageSpecPath, item.spec);
    await writeJsonArtifact(diagnosticsPath, item.spec.diagnostics);

    const previewArtifacts = includePreview
      ? await writePreviewArtifacts(item.spec, outDir, {
        includeDebugFlatPreview,
        designReferenceProvider,
        names: {
          preview: `preview-${segment}.html`,
          debugFlatPreview: `debug-flat-preview-${segment}.html`,
          domFidelityReport: `dom-fidelity-report-${segment}.json`,
          resourceBindingsReport: `resource-bindings-report-${segment}.json`,
          designExportManifest: `design-export-manifest-${segment}.json`,
          referenceArtboard: `reference-artboard-${segment}.png`
        }
      })
      : null;

    items.push({
      pageId: item.pageId,
      pageName: item.pageName,
      artboardId: item.artboardId,
      artboardName: item.artboardName,
      artboardRole: item.artboardRole,
      pageSpecPath,
      diagnosticsPath,
      ...(previewArtifacts ?? {})
    });
  }

  const manifest = {
    schemaVersion: batch.schemaVersion,
    sourceFile: batch.sourceFile,
    selection: batch.selection,
    items
  };
  const manifestPath = join(outDir, 'page-spec.manifest.json');
  await writeJsonArtifact(manifestPath, manifest);
  const previewPaths = items
    .map((item) => item.previewPath)
    .filter((path) => typeof path === 'string' && path.length > 0);
  return {
    manifestPath,
    pageCount: items.length,
    items,
    ...(previewPaths.length > 0 ? { previewPaths } : {})
  };
}

function generatorForTarget(target) {
  if (target === 'html') {
    return generateHtmlUi;
  }
  if (target === 'react') {
    return generateReactUi;
  }
  if (target === 'vue') {
    return generateVueUi;
  }
  throw new Error(`Unsupported generate target: ${target}`);
}

async function parseTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const ast = await parseDesignFile(args.designFile, designSelectionOptions(args));
  const artifactPath = join(args.outDir, 'design-ast.json');
  await writeJsonArtifact(artifactPath, ast);
  return toolResult({ artifactPath, diagnostics: ast.diagnostics ?? [] });
}

async function exportTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const selectionOptions = designSelectionOptions(args);
  const exportOptions = await designExportOptions(args);
  const semanticOptions = await semanticPatchOptions(args);
  if (needsBatchExport(selectionOptions)) {
    const batch = await exportPageSpecBatch(args.designFile, {
      profile: args.profile ?? 'default',
      assetOutDir: args.outDir,
      ...selectionOptions,
      ...exportOptions,
      ...semanticOptions
    });
    return toolResult(await writePageSpecBatchArtifacts(batch, args.outDir));
  }

  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir,
    ...selectionOptions,
    ...exportOptions,
    ...semanticOptions
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, args.outDir);

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);

  return toolResult({
    pageSpecPath,
    diagnosticsPath,
    ...semanticArtifacts,
    assetCount: spec.assets.length,
    diagnostics: spec.diagnostics
  });
}

async function previewTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const selectionOptions = designSelectionOptions(args);
  const exportOptions = await designExportOptions(args);
  const semanticOptions = await semanticPatchOptions(args);
  if (needsBatchExport(selectionOptions)) {
    const batch = await exportPageSpecBatch(args.designFile, {
      profile: args.profile ?? 'default',
      assetOutDir: args.outDir,
      ...selectionOptions,
      ...exportOptions,
      ...semanticOptions
    });
    return toolResult(await writePageSpecBatchArtifacts(batch, args.outDir, {
      includePreview: true,
      includeDebugFlatPreview: Boolean(args.includeDebugFlatPreview),
      designReferenceProvider: exportOptions.designExportProvider
    }));
  }

  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir,
    ...selectionOptions,
    ...exportOptions,
    ...semanticOptions
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  const preview = await writePreviewArtifacts(spec, args.outDir, {
    includeDebugFlatPreview: Boolean(args.includeDebugFlatPreview),
    designReferenceProvider: exportOptions.designExportProvider
  });
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, args.outDir);

  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);

  return toolResult({
    pageSpecPath,
    diagnosticsPath,
    ...preview,
    ...semanticArtifacts,
    diagnostics: spec.diagnostics
  });
}

async function createSemanticTaggingRequestTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const pageSpec = await readJsonArtifact(args.pageSpecFile);
  const request = createSemanticTaggingRequest(pageSpec);
  const requestPath = join(args.outDir, 'semantic-tagging-request.json');
  await writeJsonArtifact(requestPath, request);
  return toolResult({
    requestPath,
    candidateCount: request.candidates.length
  });
}

async function createDesignSemanticTaggingRequestTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const result = await createSemanticTaggingRequestFromDesign(args.designFile, designSelectionOptions(args));
  const requestPath = join(args.outDir, 'semantic-tagging-request.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  await writeJsonArtifact(requestPath, result.request);
  await writeJsonArtifact(diagnosticsPath, result.diagnostics);
  return toolResult({
    requestPath,
    diagnosticsPath,
    preBinding: true,
    candidateCount: result.request.candidates.length,
    diagnostics: result.diagnostics
  });
}

async function validateSemanticTaggingPatchTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const request = await readJsonArtifact(args.requestFile);
  const patch = await readJsonArtifact(args.patchFile);
  const validation = validateSemanticTaggingPatch(request, patch);
  const validationPath = join(args.outDir, 'semantic-tagging-validation.json');
  await writeJsonArtifact(validationPath, validation);
  return toolResult({
    validationPath,
    acceptedTagCount: validation.acceptedTags.length,
    diagnostics: validation.diagnostics
  });
}

async function applySemanticTaggingPatchTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const pageSpec = await readJsonArtifact(args.pageSpecFile);
  const patch = await readJsonArtifact(args.patchFile);
  const request = createSemanticTaggingRequest(pageSpec);
  const validation = validateSemanticTaggingPatch(request, patch);
  const nextSpec = applySemanticTagsToPageSpec(pageSpec, validation.acceptedTags);
  const requestPath = join(args.outDir, 'semantic-tagging-request.json');
  const validationPath = join(args.outDir, 'semantic-tagging-validation.json');
  const pageSpecPath = join(args.outDir, 'page-spec.semantic.json');
  await writeJsonArtifact(requestPath, request);
  await writeJsonArtifact(validationPath, validation);
  await writeJsonArtifact(pageSpecPath, nextSpec);
  return toolResult({
    pageSpecPath,
    requestPath,
    validationPath,
    acceptedTagCount: validation.acceptedTags.length,
    diagnostics: validation.diagnostics
  });
}

async function generateTool(args) {
  const target = args.target ?? 'html';

  await mkdir(args.outDir, { recursive: true });
  const exportOptions = await designExportOptions(args);
  const semanticOptions = await semanticPatchOptions(args);
  const selectionOptions = designSelectionOptions(args);
  if (needsBatchExport(selectionOptions)) {
    const batch = await exportPageSpecBatch(args.designFile, {
      profile: args.profile ?? 'default',
      assetOutDir: args.outDir,
      ...selectionOptions,
      ...exportOptions,
      ...semanticOptions
    });
    const pageSpecArtifacts = await writePageSpecBatchArtifacts(batch, args.outDir);
    const generator = generatorForTarget(target);
    const items = [];
    for (const [index, item] of batch.items.entries()) {
      const segment = artifactSegment(item.artboardId, index);
      const pageOutDir = join(args.outDir, `page-${segment}`);
      const codegen = target === 'vue'
        ? await generator(item.spec, {
          outDir: pageOutDir,
          profile: args.vueProfile ?? 'absolute',
          componentBindingConfig: args.componentBindingConfig ?? null,
          projectRoot: args.projectRoot ?? null,
          integrationPack: Boolean(args.integrationPack),
          bindingMemoryFile: args.bindingMemoryFile ?? null,
          allowedUiLibraries: args.allowedUiLibraries ?? [],
          forbiddenDependencies: args.forbiddenDependencies ?? []
        })
        : await generator(item.spec, {
          outDir: pageOutDir,
          profile: target === 'react' ? (args.reactProfile ?? 'absolute') : undefined
        });
      items.push({
        pageId: item.pageId,
        pageName: item.pageName,
        artboardId: item.artboardId,
        artboardName: item.artboardName,
        artboardRole: item.artboardRole,
        outDir: pageOutDir,
        files: codegen.files ?? []
      });
    }
    const forbiddenDependencies = Array.isArray(args.forbiddenDependencies)
      ? args.forbiddenDependencies.filter((dependency) => typeof dependency === 'string' && dependency.trim())
      : [];
    const allowedUiLibraries = Array.isArray(args.allowedUiLibraries)
      ? args.allowedUiLibraries.filter((dependency) => typeof dependency === 'string' && dependency.trim())
      : [];
    const validation = { valid: true, errors: [] };
    const dependencies = new Set();
    const configuredUiLibraries = Array.isArray(args.componentBindingConfig?.componentLibraries)
      ? args.componentBindingConfig.componentLibraries.map((entry) => entry?.id).filter(Boolean)
      : [];
    for (const item of items) {
      for (const file of item.files) {
        if (typeof file.path !== 'string' || !/\.(vue|[cm]?[jt]sx?)$/i.test(file.path)) continue;
        const source = await readFile(file.path, 'utf8');
        validation.errors.push(...validateDeliverySource(source, file.path));
        for (const dependency of packageImports(source)) {
          dependencies.add(dependency);
          if (isUiLibraryDependency(dependency, configuredUiLibraries)
            && allowedUiLibraries.length > 0
            && !allowedUiLibraries.includes(dependency)) {
            validation.errors.push({
              code: 'ui_library_not_allowed',
              dependency,
              path: file.path,
              pageId: item.pageId
            });
          }
        }
        for (const dependency of forbiddenDependencies) {
          if (!source.includes(dependency)) continue;
          validation.errors.push({
            code: 'forbidden_dependency',
            dependency,
            path: file.path,
            pageId: item.pageId
          });
        }
      }
    }
    validation.valid = validation.errors.length === 0;
    let targetRoot = null;
    if (args.integrate) {
      try {
        targetRoot = resolveTargetModule(args.projectRoot, args.targetModule);
      } catch (error) {
        validation.errors.push({ code: 'invalid_target_module', message: error instanceof Error ? error.message : String(error) });
        validation.valid = false;
      }
    }
    const assetCollection = await collectBatchDeliveryAssets(batch, args.outDir, targetRoot);
    validation.errors.push(...assetCollection.errors);
    validation.valid = validation.errors.length === 0;
    const deliveryAssets = assetCollection.assets;
    const pages = items.map((item, index) => {
      const source = item.files.find((file) => typeof file.path === 'string' && file.path.endsWith('App.vue'))?.path;
      const fileName = stablePageName(item.artboardName, index);
      return {
        pageId: item.pageId,
        artboardId: item.artboardId,
        artboardName: item.artboardName,
        sourcePath: source ?? null,
        targetPath: targetRoot ? join(targetRoot, 'views', fileName) : null,
        route: `/${String(item.artboardId ?? `page-${index + 1}`).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}`,
        assets: deliveryAssets
          .filter((asset) => asset.artboardIds.includes(item.artboardId))
          .map((asset) => asset.sourcePath),
        validation: { valid: Boolean(source) }
      };
    });
    const targetNames = pages.map((page) => page.targetPath ? basename(page.targetPath) : stablePageName(page.artboardName));
    for (const name of new Set(targetNames.filter((candidate, index) => targetNames.indexOf(candidate) !== index))) {
      validation.errors.push({ code: 'duplicate_page_target', targetName: name });
      validation.valid = false;
    }
    for (const page of pages) {
      if (page.sourcePath) continue;
      validation.errors.push({ code: 'missing_page_source', pageId: page.pageId });
      validation.valid = false;
    }
    const routes = pages.map((page) => ({ pageId: page.pageId, path: page.route, targetPath: page.targetPath }));
    const assetTargets = deliveryAssets.map((asset) => asset.targetPath).filter(Boolean);
    for (const targetPath of new Set(assetTargets.filter((candidate, index) => assetTargets.indexOf(candidate) !== index))) {
      validation.errors.push({ code: 'duplicate_asset_target', targetPath });
      validation.valid = false;
    }
    const routePaths = routes.map((route) => route.path);
    for (const path of new Set(routePaths.filter((candidate, index) => routePaths.indexOf(candidate) !== index))) {
      validation.errors.push({ code: 'duplicate_route_path', path });
      validation.valid = false;
    }
    if (args.integrate && validation.valid) {
      try {
        await integrateDeliveryPages({
          projectRoot: args.projectRoot,
          targetModule: args.targetModule,
          pages,
          routes,
          assets: deliveryAssets
        });
      } catch (error) {
        validation.errors.push({ code: 'integration_failed', message: error instanceof Error ? error.message : String(error) });
        validation.valid = false;
      }
    }
    const deliveryManifest = buildDeliveryManifest({
      projectRoot: args.projectRoot ?? null,
      targetModule: args.targetModule ?? null,
      pages,
      assets: deliveryAssets,
      routes,
      dependencies: [...dependencies],
      validation
    });
    deliveryManifest.sourceFile = batch.sourceFile;
    deliveryManifest.target = target;
    const deliveryStatus = validation.valid ? (args.integrate ? 'integrated' : 'generated') : 'failed';
    deliveryManifest.deliveryStatus = deliveryStatus;
    const deliveryManifestPath = join(args.outDir, 'delivery-manifest.json');
    await writeJsonArtifact(deliveryManifestPath, deliveryManifest);
    return toolResult({
      target,
      deliveryStatus,
      deliveryManifestPath,
      pageCount: items.length,
      items,
      pageSpecManifestPath: pageSpecArtifacts.manifestPath,
      pageSpecItems: pageSpecArtifacts.items,
      manifest: deliveryManifest,
      validation
    });
  }
  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir,
    ...selectionOptions,
    ...exportOptions,
    ...semanticOptions
  });
  // v2/v3 EN: MCP keeps generation source-traceable by routing every target through Page Spec.
  // v2/v3 中文：MCP 的代码生成统一经过 Page Spec，以保留来源追踪。
  const generator = generatorForTarget(target);
  const codegen = target === 'vue'
    ? await generator(spec, {
      outDir: args.outDir,
      profile: args.vueProfile ?? 'absolute',
      componentBindingConfig: args.componentBindingConfig ?? null,
      projectRoot: args.projectRoot ?? null,
      integrationPack: Boolean(args.integrationPack),
      bindingMemoryFile: args.bindingMemoryFile ?? null,
      allowedUiLibraries: args.allowedUiLibraries ?? [],
      forbiddenDependencies: args.forbiddenDependencies ?? []
    })
    : await generator(spec, {
      outDir: args.outDir,
      profile: target === 'react' ? (args.reactProfile ?? 'absolute') : undefined
    });
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, args.outDir);
  return toolResult({ ...codegen, ...semanticArtifacts });
}

async function repairPlanTool(args) {
  const pageSpec = JSON.parse(await readFile(args.pageSpecFile, 'utf8'));
  const diffReport = JSON.parse(await readFile(args.diffReportFile, 'utf8'));
  return toolResult(await createRepairPlan({ pageSpec, diffReport, outDir: args.outDir }));
}

async function applyHtmlRepairTool(args) {
  const repairPlan = JSON.parse(await readFile(args.repairPlanFile, 'utf8'));
  return toolResult(await applyHtmlRepairPlan({
    generatedDir: args.generatedDir,
    repairPlan,
    maxPatches: args.maxPatches ?? 5
  }));
}

async function repairLoopTool(args) {
  const pageSpec = JSON.parse(await readFile(args.pageSpecFile, 'utf8'));
  return toolResult(await runHtmlRepairLoop({
    generatedDir: args.generatedDir,
    pageSpec,
    expectedPath: args.expectedPath,
    outDir: args.outDir,
    maxIterations: args.maxIterations ?? 3,
    maxPatchesPerIteration: args.maxPatchesPerIteration ?? 5,
    threshold: args.threshold ?? 0.01,
    viewport: args.viewport
  }));
}

async function convertDesignToReactTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const exportOptions = await designExportOptions(args);
  const semanticOptions = await semanticPatchOptions(args);
  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir,
    ...designSelectionOptions(args),
    ...exportOptions,
    ...semanticOptions
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, args.outDir);
  // v4 EN: Agent conversion keeps the Page Spec artifact boundary and then emits React files.
  // v4 中文：Agent 一键转换会先保留 Page Spec 产物边界，再输出 React 文件。
  const codegen = await generateReactUi(spec, {
    outDir: args.outDir,
    profile: args.reactProfile ?? 'absolute'
  });
  return toolResult({ pageSpecPath, diagnosticsPath, ...semanticArtifacts, codegen });
}

async function convertDesignToCodeTool(args) {
  await mkdir(args.outDir, { recursive: true });
  const target = args.target ?? 'react';
  const selectionOptions = designSelectionOptions(args);
  if (needsBatchExport(selectionOptions)) {
    return generateTool({
      ...args,
      target,
      pageMode: 'one-file-per-artboard'
    });
  }
  const exportOptions = await designExportOptions(args);
  const semanticOptions = await semanticPatchOptions(args);
  const spec = await exportPageSpec(args.designFile, {
    profile: args.profile ?? 'default',
    assetOutDir: args.outDir,
    ...selectionOptions,
    ...exportOptions,
    ...semanticOptions
  });
  const pageSpecPath = join(args.outDir, 'page-spec.json');
  const diagnosticsPath = join(args.outDir, 'diagnostics.json');
  await writeJsonArtifact(pageSpecPath, spec);
  await writeJsonArtifact(diagnosticsPath, spec.diagnostics);
  const semanticArtifacts = await writeSemanticTaggingArtifacts(spec, semanticOptions.semanticPatch, args.outDir);

  const generator = generatorForTarget(target);
  const codegen = target === 'vue'
    ? await generator(spec, {
      outDir: args.outDir,
      profile: args.vueProfile ?? 'absolute',
      componentBindingConfig: args.componentBindingConfig ?? null,
      projectRoot: args.projectRoot ?? null,
      integrationPack: Boolean(args.integrationPack),
      bindingMemoryFile: args.bindingMemoryFile ?? null,
      allowedUiLibraries: args.allowedUiLibraries ?? [],
      forbiddenDependencies: args.forbiddenDependencies ?? []
    })
    : await generator(spec, {
      outDir: args.outDir,
      profile: target === 'react' ? (args.reactProfile ?? 'absolute') : undefined
    });
  return toolResult({ pageSpecPath, diagnosticsPath, ...semanticArtifacts, codegen });
}

export async function callPixelRosettaTool(name, args = {}, context = {}) {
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

  if (name === 'render_ui_screenshot') {
    return toolResult(await capturePreviewScreenshot(args));
  }

  if (name === 'compare_ui_preview') {
    return toolResult(await compareScreenshots(args));
  }

  if (name === 'analyze_ui_diff') {
    return toolResult(await compareScreenshots(args));
  }

  if (name === 'generate_ui_code') {
    return generateTool(args);
  }

  if (name === 'create_repair_plan') {
    return repairPlanTool(args);
  }

  if (name === 'apply_html_repair_plan') {
    return applyHtmlRepairTool(args);
  }

  if (name === 'run_repair_loop') {
    return repairLoopTool(args);
  }

  if (name === 'convert_design_to_react') {
    return convertDesignToReactTool(args);
  }

  if (name === 'convert_design_to_code') {
    return convertDesignToCodeTool(args);
  }

  if (name === 'apply_integration_plan') {
    return toolResult(await applyIntegrationPlan({
      planFile: args.planFile,
      projectRoot: args.projectRoot,
      acceptedActionIds: args.acceptedActionIds ?? [],
      dryRun: Boolean(args.dryRun),
      outDir: args.outDir ?? null
    }));
  }

  if (name === 'evaluate_integration_quality') {
    return toolResult(await evaluateIntegrationQuality({
      planFile: args.planFile,
      projectRoot: args.projectRoot,
      pageSpecFile: args.pageSpecFile ?? null,
      visualEvidenceFile: args.visualEvidenceFile ?? null,
      expectedScreenshot: args.expectedScreenshot ?? null,
      actualScreenshot: args.actualScreenshot ?? null,
      threshold: args.threshold ?? 0.85,
      outDir: args.outDir
    }));
  }

  if (name === 'create_agent_handoff') {
    return toolResult(await createAgentHandoff({
      planFile: args.planFile,
      projectRoot: args.projectRoot,
      outDir: args.outDir,
      qualityReportFile: args.qualityReportFile ?? null,
      qualityRepairPlanFile: args.qualityRepairPlanFile ?? null,
      visualEvidenceFile: args.visualEvidenceFile ?? null,
      pageSpecFile: args.pageSpecFile ?? null,
      expectedScreenshot: args.expectedScreenshot ?? null,
      actualScreenshot: args.actualScreenshot ?? null,
      diffReportFile: args.diffReportFile ?? null,
      diffImageFile: args.diffImageFile ?? null
    }));
  }

  if (name === 'create_guarded_repair_plan') {
    return toolResult(await createGuardedRepairPlan({
      handoffFile: args.handoffFile,
      qualityRepairPlanFile: args.qualityRepairPlanFile,
      projectRoot: args.projectRoot,
      componentMapFile: args.componentMapFile ?? null,
      adapterLockFile: args.adapterLockFile ?? null,
      bindingReportFile: args.bindingReportFile ?? null,
      integrationPlanFile: args.integrationPlanFile ?? null,
      projectContextFile: args.projectContextFile ?? null,
      themeDeltaReportFile: args.themeDeltaReportFile ?? null,
      outDir: args.outDir
    }));
  }

  if (name === 'apply_guarded_repair') {
    return toolResult(await applyGuardedRepair({
      guardedRepairPlanFile: args.guardedRepairPlanFile,
      projectRoot: args.projectRoot,
      acceptedRepairIds: args.acceptedRepairIds ?? [],
      dryRun: Boolean(args.dryRun),
      outDir: args.outDir ?? null,
      integrationPackDir: args.integrationPackDir ?? null
    }));
  }

  if (name === 'validate_component_adapter') {
    return toolResult(await validateComponentAdapter({
      adapterFile: args.adapterFile,
      fixturesDir: args.fixturesDir ?? null,
      outDir: args.outDir ?? null
    }));
  }

  if (name === 'create_design_semantic_tagging_request') {
    return createDesignSemanticTaggingRequestTool(args);
  }

  if (name === 'create_semantic_tagging_request') {
    return createSemanticTaggingRequestTool(args);
  }

  if (name === 'validate_semantic_tagging_patch') {
    return validateSemanticTaggingPatchTool(args);
  }

  if (name === 'apply_semantic_tagging_patch') {
    return applySemanticTaggingPatchTool(args);
  }

  if (name === 'validate_page_spec') {
    const spec = await readJsonArtifact(args.pageSpecFile);
    return toolResult(validatePageSpec(spec));
  }

  if (name === 'inspect_production_readiness') return toolResult(await inspectProductionReadiness(args, { signal: context.signal }));
  if (name === 'deliver_ui_package') return toolResult(await deliverUiPackage(args, { signal: context.signal }));
  if (name === 'resume_delivery_job') return toolResult(await resumeDeliveryJob({ jobFile: args.jobFile }, { signal: context.signal }));
  if (name === 'create_native_evidence_pack') return toolResult(await createNativeEvidencePack({ designFile: args.designFile, outDir: args.outDir, selection: { artboardIds: args.artboardIds }, fontSources: args.fontSources ?? [], redistributeFonts: args.redistributeFonts ?? [] }, { signal: context.signal, cleanupScope: context.cleanupScope }));
  if (name === 'validate_native_evidence_pack') return toolResult(await validateNativeEvidencePack({ designFile: args.designFile, packDir: args.packDir, ...(args.artboardIds?.length ? { selection: { artboardIds: args.artboardIds } } : {}), fontSources: args.fontSources ?? [] }, { signal: context.signal, cleanupScope: context.cleanupScope }));
  if (name === 'generate_ui_package') return toolResult(await generateUiPackage({ pageSpecs: await Promise.all(args.pageSpecFiles.map(readJsonArtifact)), factLedger: await readJsonArtifact(args.factLedgerFile), designFile: args.designFile, nativeEvidencePackDir: args.nativeEvidencePackDir, selection: args.selection, fontSources: args.fontSources, outDir: args.outDir }, { signal: context.signal, cleanupScope: context.cleanupScope }));
  if (name === 'create_integration_plan') return toolResult(createIntegrationPlan(args));
  if (name === 'verify_ui_package') { const request = await readJsonArtifact(args.requestFile); return toolResult(await verifyUiPackage({ packageDir: request.packageDir ?? request.packageRoot })); }
  if (name === 'verify_project_delivery') return toolResult(await verifyProjectDelivery(args, {
    signal: context.signal,
    cleanupScope: context.cleanupScope
  }));

  throw new Error(`Unknown PixelRosetta MCP tool: ${name}`);
}
