export type DiagnosticSeverity = 'info' | 'warning' | 'error';
export type CssPaint = string;

export interface SourceTrace {
  sourceLayerIds: string[];
}

export interface ProjectSourceRef {
  path: string;
  line?: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
}

export interface Diagnostic extends Partial<SourceTrace> {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  path?: string;
}

export interface ProjectAwareBindingDiagnostic extends Diagnostic {}

export interface ProjectAwareMetadata {
  evidence?: string[];
  confidence?: number;
  reasons?: string[];
  diagnostics?: ProjectAwareBindingDiagnostic[];
  sourceRefs?: ProjectSourceRef[];
}

export interface Geometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutNode extends SourceTrace {
  id: string;
  type: string;
  name: string;
  geometry: Geometry;
  zIndex?: number;
  sketchClass?: string;
  visible?: boolean;
  opacity?: number;
  rotation?: number;
  mask?: boolean;
  styles?: { fills?: CssPaint[] } & Record<string, unknown>;
  text?: NormalizedTextStyle;
  shape?: 'shape' | 'rounded-rect' | 'ellipse' | string;
  path?: NormalizedVectorPath;
  asset?: NormalizedAssetRef;
  slice?: {
    exportFormats?: Array<{ format: string; scale: number; suffix: string }>;
    hasExportOptions?: boolean;
  };
  layoutHints?: Record<string, unknown>;
  children: LayoutNode[];
}

export interface ComponentCandidate {
  target: string;
  confidence: number;
  ruleId: string;
  reason?: string;
}

export interface ComponentNode extends SourceTrace {
  id: string;
  role: string;
  target: string | null;
  confidence: number;
  selectedRuleId: string | null;
  props: Record<string, unknown>;
  children: ComponentNode[];
  candidates: ComponentCandidate[];
  unmapped?: boolean;
}

export interface Asset extends SourceTrace {
  id: string;
  type: 'image' | 'vector' | 'icon';
  path: string;
  width: number;
  height: number;
  hash: string;
  generated?: boolean;
  nativeExport?: boolean;
  designExportProvider?: string;
  displayScale?: number;
  intrinsicSize?: { width: number; height: number };
  exportOptions?: Record<string, unknown>;
}

export interface NormalizedTextStyle {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle?: 'normal' | 'italic' | string;
  lineHeight: number;
  textAlign?: 'left' | 'center' | 'right' | 'justify' | string;
  verticalAlign?: 'top' | 'middle' | 'bottom' | string;
  letterSpacing?: number;
  textDecorations?: Array<'underline' | 'line-through' | string>;
  postScriptName?: string;
  variableAxes?: Record<string, number>;
  runs?: NormalizedTextRun[];
}

export interface NormalizedTextRun {
  content: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  fontStyle?: 'normal' | 'italic' | string;
  lineHeight?: number;
  letterSpacing?: number;
  textDecorations?: Array<'underline' | 'line-through' | string>;
  color?: string;
  postScriptName?: string;
  variableAxes?: Record<string, number>;
}

export interface NormalizedAssetRef {
  id: string;
  type?: Asset['type'] | string;
  path: string;
  hash?: string;
  width?: number;
  height?: number;
  replacement?: boolean;
  generated?: boolean;
  nativeExport?: boolean;
  designExportProvider?: string;
  sourceLayerIds?: string[];
  displayScale?: number;
  exportOptions?: Record<string, unknown>;
}

export type NormalizedPathCommand =
  | { type: 'M' | 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Z' };

export interface NormalizedVectorPath {
  type: 'polygon' | 'path' | string;
  closed?: boolean;
  points?: Array<{ x: number; y: number }>;
  commands?: NormalizedPathCommand[];
}

export interface NormalizedDesignNode {
  sourceId: string;
  type: string;
  name: string;
  geometry: Geometry;
  sketchClass?: string;
  text?: NormalizedTextStyle;
  shape?: 'shape' | 'rounded-rect' | 'ellipse' | string;
  path?: NormalizedVectorPath;
  roleHint?: string;
  styles: { fills?: CssPaint[] } & Record<string, unknown>;
  asset?: NormalizedAssetRef;
  slice?: {
    exportFormats?: Array<{ format: string; scale: number; suffix: string }>;
    hasExportOptions?: boolean;
  };
  zIndex: number;
  visible: boolean;
  opacity: number;
  rotation: number;
  mask?: boolean;
  children: NormalizedDesignNode[];
}

export interface NormalizedDesign {
  schemaVersion: string;
  sourceFile: string;
  source?: Record<string, unknown>;
  importer: { name: string; version: string };
  page: {
    id: string;
    name: string;
    artboardId?: string;
    artboardName?: string;
    artboardRole?: string;
  };
  pages?: Array<{
    id?: string;
    name: string;
    artboards: Array<{ id?: string; name: string; role?: string; x: number; y: number; width: number; height: number }>;
  }>;
  resources?: {
    artboards: Array<{ id?: string; name: string; role?: string; association?: string; x: number; y: number; width: number; height: number }>;
  };
  resourceRoots?: NormalizedDesignNode[];
  canvas: { width: number; height: number };
  root: NormalizedDesignNode;
  layerCount: number;
  assets: Asset[];
  unsupportedSketchFacts?: UnsupportedSketchFact[];
  diagnostics: Diagnostic[];
}

export type DomFidelityStatus =
  | 'exact'
  | 'asset-exact'
  | 'semantic-equivalent'
  | 'approximate'
  | 'unsupported';

export interface DomFidelityTarget {
  domTag?: string | null;
  cssProperties?: string[];
  metadata?: boolean;
}

export interface DomFidelityMatrixEntry {
  category: string;
  sketchFacts: string[];
  target: DomFidelityTarget;
  defaultStatus: DomFidelityStatus;
}

export interface DomFidelityCoverageEntry extends DomFidelityMatrixEntry {
  status: DomFidelityStatus;
}

export interface DomFidelityDiagnostic extends Partial<SourceTrace> {
  category: string;
  severity: DiagnosticSeverity;
  status: DomFidelityStatus;
  reason?: string;
}

export interface DomFidelityReport {
  schemaVersion: 'pixelrosetta.dom-fidelity.v1';
  coverage: DomFidelityCoverageEntry[];
  diagnostics: DomFidelityDiagnostic[];
}

export interface ResourceBinding {
  pageLayerId?: string;
  resourceLayerId?: string;
  resourceArtboardId?: string;
  matchKind?: string;
  confidence?: number;
  assetId?: string;
  decision:
    | 'use-asset'
    | 'render-vector'
    | 'render-structured'
    | 'ignore-empty'
    | 'component-library'
    | 'unavailable'
    | string;
  reason?: string;
  exportOptions?: Record<string, unknown>;
  provider?: 'linear' | 'rbush' | string;
  generated?: boolean;
  nativeExport?: boolean;
  designExportProvider?: string;
  rasterProvider?: string;
  rasterFallback?: VectorRasterizationDecision;
}

export interface UnsupportedSketchFact extends Partial<SourceTrace> {
  sourceKind: string;
  category: string;
  reason: string;
  productionImpact: 'required' | 'conditional' | 'informational';
  evidenceRefs?: string[];
}

export interface MappingRule {
  id: string;
  match: {
    layerName?: string;
    type?: string;
    roleHint?: string;
    shape?: string;
    hasTextChild?: boolean;
  };
  mapTo: {
    role: string;
    target: string;
    props?: Record<string, unknown>;
  };
  confidence: number;
}

export interface MappingConfig {
  confidenceThreshold?: number;
  rules?: MappingRule[];
}

export interface DesignSelectionOptions {
  pageId?: string;
  pageName?: string;
  artboardSelection?: 'all-pages' | 'all-artboards' | string;
  artboardId?: string;
  artboardName?: string;
  artboardIds?: string[];
  artboardNames?: string[];
  pageArtboardId?: string;
  pageArtboardName?: string;
  resourceArtboardSelection?: 'auto' | 'all' | 'none' | string;
  resourceArtboardId?: string;
  resourceArtboardName?: string;
  resourceArtboardIds?: string[];
  resourceArtboardNames?: string[];
  includeResourceArtboards?: boolean;
}

export interface ExportPageSpecOptions extends DesignSelectionOptions {
  adapter?: 'html' | string;
  profile?: string;
  confidenceThreshold?: number;
  config?: MappingConfig;
  assetOutDir?: string;
  compactLayoutTree?: boolean;
  semanticPatch?: SemanticTaggingPatch | Record<string, unknown>;
  semanticModelProvider?: SemanticModelProvider;
  vectorRasterizer?: VectorRasterizerProvider;
  designExportProvider?: DesignExportProvider;
  maxGeneratedVectorAssets?: number;
  maxVectorRasterDimension?: number;
  maxDesignExportDimension?: number;
}

export interface CreateSemanticTaggingRequestFromDesignOptions extends DesignSelectionOptions {
  semanticTaggingOptions?: Record<string, unknown>;
}

export interface CreateSemanticTaggingRequestFromDesignResult {
  preBinding: true;
  metadata: Record<string, unknown>;
  request: SemanticTaggingRequest;
  diagnostics: Diagnostic[];
}

export interface ColorToken extends SourceTrace {
  id: string;
  value: string;
}

export interface TypographyToken extends SourceTrace {
  id: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
}

export interface SpacingToken extends SourceTrace {
  id: string;
  value: number;
}

export interface RadiusToken extends SourceTrace {
  id: string;
  value: number;
}

export interface ShadowToken extends SourceTrace {
  id: string;
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
}

export interface BorderToken extends SourceTrace {
  id: string;
  width: number;
  color: string;
}

export interface OpacityToken extends SourceTrace {
  id: string;
  value: number;
}

export interface DesignTokens {
  colors: ColorToken[];
  typography: TypographyToken[];
  spacing: SpacingToken[];
  radii: RadiusToken[];
  shadows: ShadowToken[];
  borders: BorderToken[];
  opacity: OpacityToken[];
}

export interface AgentPageSpec {
  schemaVersion: '1.0.0';
  metadata: Record<string, unknown>;
  capabilities: Record<string, unknown>;
  tokens: DesignTokens;
  layoutTree: LayoutNode;
  componentTree: ComponentNode;
  assets: Asset[];
  diagnostics: Diagnostic[];
  resourceBindings?: ResourceBinding[];
  semanticTagging?: {
    schemaVersion: 'pixelrosetta.semantic-tagging.v1';
    acceptedTagCount: number;
    requestCandidateCount?: number;
    diagnosticCount?: number;
  };
  unsupportedSketchFacts?: UnsupportedSketchFact[];
}

export interface PageSpecBatchItem {
  pageId?: string;
  pageName?: string;
  artboardId?: string;
  artboardName?: string;
  artboardRole?: string;
  spec: AgentPageSpec;
}

export interface PageSpecBatch {
  schemaVersion: 'pixelrosetta.page-spec-batch.v1';
  sourceFile?: string;
  selection: Record<string, unknown>;
  items: PageSpecBatchItem[];
}

export interface WriteHtmlPreviewOptions {
  includeDebugFlatPreview?: boolean;
}

export interface WriteHtmlPreviewResult {
  previewPath: string;
  debugFlatPreviewPath?: string;
}

export interface ResourceBindingsReport {
  schemaVersion: 'pixelrosetta.resource-bindings-report.v1';
  summary: {
    total: number;
    useAsset: number;
    generatedAssets: number;
    nativeExports: number;
    unavailable: number;
    renderVector: number;
    renderStructured: number;
    ignoredEmpty: number;
    coveredByAncestorAsset: number;
    componentLibraryMatches: number;
  };
  bindings: ResourceBinding[];
}

export type PreviewLayoutStrategy = 'flex-row' | 'flex-column' | 'grid';

export interface PreviewLayoutReportEntry {
  nodeId: string;
  sourceLayerIds: string[];
  name: string | null;
  strategy: PreviewLayoutStrategy;
  source: string;
  confidence: number;
  gap?: number;
  rowCount?: number;
  columnCount?: number;
  ignoredChildNodeIds?: string[];
  ignoredChildCount?: number;
  childCount: number;
}

export interface PreviewLayoutReport {
  schemaVersion: 'pixelrosetta.preview-layout-report.v1';
  summary: {
    total: number;
    flexRowCount: number;
    flexColumnCount: number;
    gridCount: number;
    ignoredChildCount: number;
    geometryInferredCount: number;
    autoLayoutHintCount: number;
  };
  layouts: PreviewLayoutReportEntry[];
}

export interface PreviewFidelitySummary {
  totalDiagnostics: number;
  unsupportedDiagnostics: number;
  approximateDiagnostics: number;
  unsupportedCategories: string[];
  approximateCategories: string[];
  coverageStatusCounts: Partial<Record<DomFidelityStatus, number>>;
  diagnosticStatusCounts: Partial<Record<DomFidelityStatus, number>>;
}

export interface VectorRasterizerInput {
  resourceLayer?: Record<string, unknown>;
  resourceLayerId?: string;
  resourceArtboardId?: string;
  width?: number;
  height?: number;
}

export interface VectorRasterizerResult {
  bytes?: Uint8Array;
  contentType?: string;
}

export interface VectorRasterizerProvider {
  available?: boolean;
  packageName?: string;
  rasterize?(input: VectorRasterizerInput): VectorRasterizerResult | Uint8Array | Promise<VectorRasterizerResult | Uint8Array>;
}

export interface DesignExportLayerInput {
  layer: Record<string, unknown>;
  layerId: string;
  pageLayerId?: string;
  resourceLayer?: Record<string, unknown>;
  resourceLayerId?: string;
  resourceArtboardId?: string;
  sourceLayerIds: string[];
  width?: number;
  height?: number;
  format: 'png' | string;
}

export interface DesignExportArtboardInput {
  artboardId: string;
  artboardName?: string;
  layer?: Record<string, unknown>;
  layerId?: string;
  sourceLayerIds: string[];
  width?: number;
  height?: number;
  format: 'png' | string;
}

export interface DesignExportResult {
  bytes?: Uint8Array;
  contentType?: string;
  intrinsicSize?: { width: number; height: number };
  intrinsicWidth?: number;
  intrinsicHeight?: number;
  width?: number;
  height?: number;
  scale?: number;
  displayScale?: number;
  manifestPath?: string;
  assetPath?: string;
}

export interface DesignExportProvider {
  available?: boolean;
  packageName?: string;
  exportLayer?(input: DesignExportLayerInput): DesignExportResult | Uint8Array | Promise<DesignExportResult | Uint8Array | null> | null;
  exportArtboard?(input: DesignExportArtboardInput): DesignExportResult | Uint8Array | Promise<DesignExportResult | Uint8Array | null> | null;
  version?(input?: { signal?: AbortSignal }): Promise<Record<string, unknown>>;
  assertProvenance?(input?: { signal?: AbortSignal }): Promise<Record<string, unknown>>;
}

export interface ResolvedNativeEvidenceFile {
  relativePath: string;
  path: string;
  byteLength: number;
  sha256: string;
  width?: number;
  height?: number;
  artboardId?: string;
  layerId?: string;
  coveredSourceIds?: string[];
}

export interface NativeEvidenceValidation {
  schemaVersion: 'pixelrosetta.native-evidence-validation.v1';
  status: 'pass' | 'blocked';
  inputHashes: { designSha256: string; manifestSha256: string; manifestSemanticSha256: string; checksumsSha256: string };
  manifest: Record<string, unknown> | null;
  references: ResolvedNativeEvidenceFile[];
  assets: ResolvedNativeEvidenceFile[];
  fonts: Array<ResolvedNativeEvidenceFile & { postScriptName: string }>;
  diagnostics: ProductionDiagnostic[];
}

export function createNativeEvidenceProvider(validation: NativeEvidenceValidation): DesignExportProvider;
export interface NativeEvidenceExecutionContext { signal?: AbortSignal; cleanupScope?: ProductionCleanupScope; }
export interface NativeEvidenceFontGrant { postScriptName: string; sha256: string; spdxLicenseId: string; grantId: string; grantTextSha256: string; scope: 'ui-delivery'; }
export interface NativeEvidencePackInput { designFile: string; outDir: string; selection: { pageIds?: string[]; artboardIds: string[] }; fontSources?: string[]; redistributeFonts?: NativeEvidenceFontGrant[]; }
export interface NativeEvidenceValidationInput { designFile: string; packDir: string; selection?: { pageIds?: string[]; artboardIds?: string[] }; fontSources?: string[]; }
export function createNativeEvidencePack(input: NativeEvidencePackInput, context?: NativeEvidenceExecutionContext): Promise<{ packDir: string | null; validation: NativeEvidenceValidation }>;
export function validateNativeEvidencePack(input: NativeEvidenceValidationInput, context?: NativeEvidenceExecutionContext): Promise<NativeEvidenceValidation>;
export type SketchFactStatus = 'exact' | 'native-asset' | 'semantic-equivalent' | 'out-of-scope' | 'unsupported';
export interface SketchFact { id: string; sourceLayerIds: string[]; category: string; sourceKind: string; targetKind: string | null; status: SketchFactStatus; productionImpact: 'required' | 'conditional' | 'informational'; sourcePath: string; evidenceRefs: string[]; diagnosticRefs: string[]; }
export interface SketchFactLedger { schemaVersion: 'pixelrosetta.sketch-fact-ledger.v1'; status: 'complete' | 'incomplete'; source: Record<string, unknown>; selection: { artboardIds: string[] }; facts: SketchFact[]; summary: Record<string, number>; diagnosticIds: string[]; }
export function buildSketchFactLedger(options: Record<string, unknown>): SketchFactLedger;
export function validateSketchFactLedger(ledger: SketchFactLedger, context?: Record<string, unknown>): { valid: boolean; diagnostics: ProductionDiagnostic[] };
export function verifyCompilerDecisionCoverage(input: { ledger: SketchFactLedger; decisions?: Array<{ factIds?: string[]; evidenceRefs?: string[]; diagnosticRefs?: string[] }> }): { status: 'pass' | 'blocked'; uncoveredFactIds: string[]; diagnostics: ProductionDiagnostic[] };

export interface DesignExportManifestAsset {
  path: string;
  pageLayerId?: string;
  resourceLayerId?: string;
  layerId?: string;
  sourceLayerIds?: string[];
  contentType?: string;
  scale?: number;
}

export interface DesignExportManifest {
  schemaVersion?: 'pixelrosetta.design-export-manifest.v1' | string;
  provider?: string;
  packageName?: string;
  assets?: DesignExportManifestAsset[];
  exports?: DesignExportManifestAsset[];
}

export interface SketchtoolDesignExportProviderOptions {
  designFile: string;
  sketchtoolPath?: string;
  exportRootDir?: string;
  scale?: number;
  timeoutMs?: number;
  optional?: boolean;
  allowBareCommand?: boolean;
  maxOutputBytes?: number;
  signal?: AbortSignal;
  cleanupScope?: ProductionCleanupScope;
}

export interface DesignExportProviderLoaderOptions {
  designFile?: string;
  manifestPath?: string;
  provider?: string;
  sketchtoolPath?: string;
  exportRootDir?: string;
  nativeEvidenceValidation?: NativeEvidenceValidation;
}

export type OptionalFidelityProviderName =
  | 'sketchSchema'
  | 'spatialIndex'
  | 'bitmapProcessor'
  | 'vectorRasterizer'
  | 'designExportProvider'
  | 'fontMetrics'
  | 'pixelDiff'
  | 'perceptualDiff'
  | 'reviewDiff'
  | 'vectorGeometry'
  | 'layoutEngine'
  | 'computerVision';

export interface OptionalFidelityCapability {
  available: boolean;
  packageName: string;
}

export type OptionalFidelityCapabilityMap = Record<OptionalFidelityProviderName, OptionalFidelityCapability>;

export interface BitmapProcessingOperation {
  type: 'crop' | 'resize' | 'composite' | string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface BitmapProcessingDecision {
  assetId?: string;
  action: 'use-original' | 'process-bitmap' | string;
  provider: 'css-object-fit' | 'sharp' | string;
  reason:
    | 'bitmap-source-missing'
    | 'css-object-fit-sufficient'
    | 'sharp-unavailable'
    | 'sharp-available'
    | string;
  operations?: BitmapProcessingOperation[];
}

export interface VectorRasterizationDecision {
  resourceLayerId?: string;
  decision: 'unavailable' | 'generate-raster-fallback' | string;
  provider: 'none' | '@resvg/resvg-js' | string;
  reason: 'resvg-unavailable-vector-only-slice' | 'resvg-available-vector-only-slice' | string;
  generated?: true;
}

export interface TextMetricsDecision {
  nodeId?: string;
  sourceLayerIds?: string[];
  provider: 'sketch-css' | 'fontkit' | string;
  fontFamily: string | null;
  fontSize: number | null;
  lineHeight: number | null;
  reason: 'fontkit-unavailable' | 'fontkit-available' | 'sketch-text-attributes-missing' | string;
}

export interface TextMetricsReport {
  schemaVersion: 'pixelrosetta.text-metrics.v1';
  decisions: TextMetricsDecision[];
}

export interface VisualSimilarityMetric {
  key: 'pixelDiff' | 'perceptualDiff' | 'reviewDiff' | string;
  provider: 'pixelmatch' | 'ssim.js' | 'resemblejs' | string;
}

export interface VisualSimilarityDiagnostic {
  key: 'pixelDiff' | 'perceptualDiff' | 'reviewDiff' | string;
  provider: string | null;
  expectedProvider?: string;
  reason: 'provider-unavailable' | 'provider-mismatch' | string;
}

export interface VisualSimilarityPlan {
  metrics: VisualSimilarityMetric[];
  diagnostics: VisualSimilarityDiagnostic[];
}

export interface WritePreviewArtifactsOptions extends WriteHtmlPreviewOptions {
  names?: {
    preview?: string;
    debugFlatPreview?: string;
    domFidelityReport?: string;
    resourceBindingsReport?: string;
    previewLayoutReport?: string;
    designExportManifest?: string;
    referenceArtboard?: string;
  };
  designReferenceProvider?: DesignExportProvider | null;
}

export interface WritePreviewArtifactsResult extends WriteHtmlPreviewResult {
  previewMode: 'structured';
  debugFlatPreviewMode?: 'debug-flat';
  domFidelityReportPath: string;
  resourceBindingsReportPath: string;
  previewLayoutReportPath: string;
  designExportManifestPath?: string;
  referenceArtboardPath?: string;
  fidelitySummary: PreviewFidelitySummary;
  fidelityDiagnostics: DomFidelityDiagnostic[];
}

export interface ValidationOptions {
  confidenceThreshold?: number;
}

export interface ValidationResult {
  valid: boolean;
  diagnostics: Diagnostic[];
}

export interface GeneratedFile {
  path: string;
  role: string;
}

export interface ComponentLibraryRegistration {
  id: string;
  priority?: number;
}

export interface ComponentBindingConfig {
  componentLibraries?: ComponentLibraryRegistration[];
  threshold?: number;
  overrides?: Array<Record<string, unknown>>;
  disable?: Array<Record<string, unknown>>;
  style?: Record<string, unknown>;
}

export interface FeedbackMemoryRecord {
  id: string;
  kind: 'component-mapping' | 'slot' | 'theme' | 'style' | string;
  status: 'approved' | 'rejected' | 'pending' | string;
  signature?: Record<string, unknown>;
  binding?: Record<string, unknown>;
  evidence?: string[];
  reason?: string;
  [key: string]: unknown;
}

export interface FeedbackMemoryProject {
  projectFingerprint: string;
  records: FeedbackMemoryRecord[];
}

export interface FeedbackMemory {
  schemaVersion: 'pixelrosetta.feedback-memory.v1';
  projects: FeedbackMemoryProject[];
  diagnostics?: Array<Diagnostic | Record<string, unknown>>;
}

export interface FeedbackMemorySummary {
  schemaVersion: 'pixelrosetta.feedback-memory.v1';
  projectFingerprint: string | null;
  projectCount: number;
  recordCount: number;
  approvedCount: number;
  rejectedCount: number;
  pendingCount: number;
  staleCount: number;
  mismatchedProjectCount: number;
  conflictCount: number;
  diagnostics: Array<Diagnostic | Record<string, unknown>>;
}

export type ResponsiveLayoutStrategy =
  | 'flex-row'
  | 'flex-column'
  | 'grid'
  | 'constrained-absolute'
  | 'absolute'
  | 'leaf'
  | string;

export interface ResponsiveLayoutNode {
  schemaVersion: 'pixelrosetta.responsive-layout.v1';
  nodeId: string;
  sourceLayerIds: string[];
  strategy: ResponsiveLayoutStrategy;
  confidence: number;
  gap?: number;
  padding?: { top: number; right: number; bottom: number; left: number };
  grid?: {
    rowCount: number;
    columnCount: number;
    rowTracks: number[];
    columnTracks: number[];
    items: Array<{
      nodeId: string;
      gridRow: number;
      gridColumn: number;
      marginLeft: number;
      marginTop: number;
    }>;
  };
  ignoredChildNodeIds?: string[];
  constraints?: Record<string, unknown>;
  reasons: string[];
  diagnostics: Array<Diagnostic | Record<string, unknown>>;
  children: ResponsiveLayoutNode[];
}

export interface ResponsiveLayoutSummary {
  flexRowCount: number;
  flexColumnCount: number;
  gridCount: number;
  constrainedAbsoluteCount: number;
  absoluteCount: number;
  diagnosticCount: number;
}

export interface ResponsiveLayoutReport {
  schemaVersion: 'pixelrosetta.responsive-layout.v1';
  root: ResponsiveLayoutNode;
  summary: ResponsiveLayoutSummary;
}

export interface ResponsiveCssReport {
  schemaVersion: 'pixelrosetta.responsive-css.v1';
  enabled: boolean;
  blockCount: number;
  diagnostics: Array<Diagnostic | Record<string, unknown>>;
}

export interface AdapterSdkV3LibraryRegistration {
  id: string;
  priority?: number;
  versionRange?: string;
}

export interface AdapterSdkV3ComponentCapability {
  libraryId: string;
  roles: string[];
  props: string[];
  slots: string[];
  themeCapabilities: string[];
  stylePolicy: Record<string, unknown>;
}

export interface AdapterSdkV3SlotContract {
  accepts: string[];
  required: boolean;
  regionHints?: string[];
}

export interface AdapterSdkV3ThemeSurface {
  kind: 'token' | 'css-var' | string;
  valueType: 'string' | 'number' | string;
  variable?: string;
  components: string[];
}

export interface AdapterSdkV3Registry {
  componentLibraries: AdapterSdkV3LibraryRegistration[];
  capabilityMatrix: Record<string, AdapterSdkV3ComponentCapability>;
  slotContracts: Record<string, Record<string, AdapterSdkV3SlotContract>>;
  themeSurfaces: Record<string, AdapterSdkV3ThemeSurface>;
  stylePolicies: Record<string, Record<string, unknown>>;
}

export interface AdapterSdkV3 {
  schemaVersion: 'pixelrosetta.adapter.v3';
  adapterSdkVersion: 3;
  id: string;
  displayName?: string;
  runtime: 'vue3' | string;
  componentLibraries?: AdapterSdkV3LibraryRegistration[];
  registry: AdapterSdkV3Registry;
  components: Array<Record<string, unknown>>;
  diagnostics?: Array<Diagnostic | Record<string, unknown>>;
}

export interface AdapterRegistrySummary {
  schemaVersion: 'pixelrosetta.adapter-registry-summary.v1';
  adapterId: string | null;
  libraryIds: string[];
  componentCount: number;
  roleCoverage: string[];
  themeSurfaceCount: number;
  slotContractCount: number;
}

export interface AdapterConformanceReport {
  schemaVersion: 'pixelrosetta.adapter-conformance.v1';
  summary: {
    adapterCount: number;
    validCount: number;
    invalidCount: number;
    diagnosticCount: number;
    roleCoverage: string[];
  };
  adapters: Array<{
    adapterId: string | null;
    schemaVersion: string | null;
    valid: boolean;
    summary: {
      componentCount: number;
      libraryIds: string[];
      roleCoverage: string[];
      slotContractCount: number;
      themeSurfaceCount: number;
    };
    diagnostics: Array<Diagnostic | Record<string, unknown>>;
  }>;
  diagnostics: Array<Diagnostic | Record<string, unknown>>;
}

export interface ThemeCompilerReport {
  schemaVersion: 'pixelrosetta.theme-compiler.v1';
  summary: {
    totalEntries: number;
    projectThemeCount: number;
    officialThemeCount: number;
    sharedOverrideCount: number;
    componentLocalFallbackCount: number;
  };
  entries: Array<{
    id: string;
    library?: string | null;
    component?: string;
    property?: string;
    strategy: 'project-theme' | 'official-theme' | 'shared-override' | 'component-local-fallback' | string;
    operation?: string;
    path?: string | null;
    current?: unknown;
    target?: unknown;
    reasons: string[];
  }>;
  diagnostics: Array<Diagnostic | Record<string, unknown>>;
}

export interface ComponentBindingCandidate extends ProjectAwareMetadata {
  library: string;
  component: string;
  confidence: number;
  reasons?: string[];
}

export interface SelectedComponentBinding extends ProjectAwareMetadata {
  library: string;
  component: string;
  confidence?: number;
  reasons?: string[];
}

export interface ComponentSlotAssignment {
  slot: string;
  sourceLayerIds: string[];
  content?: { text?: string };
  confidence: number;
  reasons: string[];
}

export interface ComponentBindingDecision {
  sourceLayerIds?: string[];
  semanticRole?: string;
  candidates: ComponentBindingCandidate[];
  selected: null | SelectedComponentBinding;
  fallback: boolean;
  reasons: string[];
  slotAssignments?: ComponentSlotAssignment[];
}

export interface ProjectUiLibrary extends ProjectAwareMetadata {
  id: string;
  version: string | null;
  installed: boolean;
  evidence: string[];
  confidence: number;
  reasons: string[];
  diagnostics: ProjectAwareBindingDiagnostic[];
  sourceRefs: ProjectSourceRef[];
}

export interface ProjectThemeSource extends ProjectAwareMetadata {
  library: string;
  source: string;
  cssVars?: Record<string, string>;
  tokens?: Record<string, string | number>;
  confidence: number;
  reasons: string[];
  diagnostics: ProjectAwareBindingDiagnostic[];
  sourceRefs: ProjectSourceRef[];
}

export interface ProjectLocalComponentSlot {
  name: string;
  accepts?: string[];
}

export interface ProjectLocalComponent extends ProjectAwareMetadata {
  name: string;
  file: string;
  roles: string[];
  props: Record<string, unknown>;
  slots: ProjectLocalComponentSlot[];
  confidence: number;
  reasons: string[];
  diagnostics: ProjectAwareBindingDiagnostic[];
  evidence: string[];
  sourceRefs: ProjectSourceRef[];
}

export interface ProjectContextReport {
  projectRoot: string;
  projectFingerprint: string;
  filesRead: string[];
  dependencies: Record<string, string>;
  entryFiles: string[];
  uiLibraries: ProjectUiLibrary[];
  themeSources: ProjectThemeSource[];
  localComponents: ProjectLocalComponent[];
  diagnostics: ProjectAwareBindingDiagnostic[];
}

export interface ProjectPatchEntry extends ProjectAwareMetadata {
  id?: string;
  library?: string;
  component?: string;
  targetFile?: string | null;
  strategy?: string;
  operation?: string;
  path?: string;
  current?: unknown;
  suggested?: unknown;
  scope?: string;
  selector?: string;
  properties?: Record<string, unknown>;
  confidence?: number;
  reasons?: string[];
  diagnostics?: ProjectAwareBindingDiagnostic[];
  sourceRefs?: ProjectSourceRef[];
}

export interface ProjectPatchRejection extends ProjectAwareMetadata {
  component?: string;
  property?: string;
  reason: string;
  confidence?: number;
  reasons?: string[];
  diagnostics?: ProjectAwareBindingDiagnostic[];
  sourceRefs?: ProjectSourceRef[];
}

export interface ProjectPatchPlan {
  patches: ProjectPatchEntry[];
  diagnostics?: ProjectAwareBindingDiagnostic[];
  rejected?: ProjectPatchRejection[];
}

export interface GenerateHtmlUiOptions {
  outDir: string;
}

export interface GenerateHtmlUiResult {
  target: 'html';
  files: GeneratedFile[];
  diagnostics: Diagnostic[];
}

export type ReactGenerationProfile = 'absolute' | 'component';

export interface GenerateReactUiOptions {
  outDir: string;
  profile?: ReactGenerationProfile;
}

export interface GenerateReactUiResult {
  target: 'react';
  profile: ReactGenerationProfile;
  files: GeneratedFile[];
  diagnostics: Diagnostic[];
}

export type VueGenerationProfile = 'absolute' | 'component';

export interface GenerateVueUiOptions {
  outDir: string;
  profile?: VueGenerationProfile;
  componentBindingConfig?: ComponentBindingConfig | null;
  projectRoot?: string | null;
  integrationPack?: boolean;
  bindingMemoryFile?: string | null;
  feedbackMemoryFile?: string | null;
  responsiveCss?: boolean;
  responsiveBreakpoints?: boolean;
  allowedUiLibraries?: string[];
  forbiddenDependencies?: string[];
}

export interface GenerateVueUiResult {
  target: 'vue';
  profile: VueGenerationProfile;
  files: GeneratedFile[];
  diagnostics: Diagnostic[];
}

export interface VueAssetReportEntry extends SourceTrace {
  id: string;
  path: string | null;
  type: string;
  displayWidth: number | null;
  displayHeight: number | null;
  intrinsicWidth: number | null;
  intrinsicHeight: number | null;
}

export interface VueOversizedAssetReportEntry extends VueAssetReportEntry {
  ratio: number;
  reason: 'intrinsic-display-ratio' | string;
}

export interface VueAssetReport {
  schemaVersion: 'pixelrosetta.asset-report.v1';
  assets: VueAssetReportEntry[];
  oversized: VueOversizedAssetReportEntry[];
}

export interface VueAssetPolicyDecision extends SourceTrace {
  nodeId: string;
  assetId: string;
  path?: string;
  decision: 'use-design-asset' | string;
  reason: 'replacement-resource-binding' | 'replacement-design-asset' | string;
  bitmapProcessing?: BitmapProcessingDecision;
  resourceLayerId?: string;
  resourceArtboardId?: string;
  confidence?: number | null;
}

export interface VueAssetPolicyReport {
  schemaVersion: 'pixelrosetta.asset-policy.v1';
  decisions: VueAssetPolicyDecision[];
}

export interface VueGenerationReport {
  target: 'vue';
  profile: VueGenerationProfile;
  files: GeneratedFile[];
  diagnostics: Diagnostic[];
  sourceLayerIds: string[];
  responsiveLayout: ResponsiveLayoutReport;
  responsiveCss: ResponsiveCssReport;
  responsiveBreakpoints?: Record<string, unknown>;
  assetReport: VueAssetReport;
  assetPolicy: VueAssetPolicyReport;
  textMetrics: TextMetricsReport;
}

export type IntegrationStatus = 'pass' | 'warn' | 'block';
export type IntegrationDiagnosticSeverity = 'warn' | 'block' | 'warning' | 'error';
export type IntegrationActionKind =
  | 'create-generated-file'
  | 'update-generated-file'
  | 'theme-patch'
  | 'shared-style-override'
  | 'component-map-update'
  | 'manual-step';

export interface IntegrationActionPreflight {
  targetHash?: string | null;
}

export interface IntegrationDiagnostic {
  code: string;
  severity: IntegrationDiagnosticSeverity;
  message: string;
  actionId?: string;
  path?: string;
  adapterId?: string;
}

export interface IntegrationPlanFile {
  path: string;
  role: string;
}

export interface IntegrationAction {
  id: string;
  kind: IntegrationActionKind;
  library?: string;
  targetPath?: string | null;
  operation?: string;
  contentFile?: string;
  risk?: 'low' | 'medium' | 'high';
  confidence?: number;
  requiresAcceptance?: boolean;
  autoSafe?: boolean;
  supported?: boolean;
  evidence?: string[];
  diagnostics?: Array<IntegrationDiagnostic | ProjectAwareBindingDiagnostic | ProjectPatchRejection | Record<string, unknown>>;
  preflight?: IntegrationActionPreflight;
}

export interface IntegrationPlan {
  schemaVersion: 'pixelrosetta.integration-plan.v1';
  createdAt: string;
  source: {
    designFile?: string | null;
    pageSpecHash?: string | null;
  } & Record<string, unknown>;
  project: {
    root?: string | null;
    packageJsonHash?: string | null;
    detectedVueVersion?: string | null;
  } & Record<string, unknown>;
  policy: {
    defaultMode: 'dry-run';
    allowProjectWrites: false;
    allowPackageInstall: false;
  };
  actions: IntegrationAction[];
  files: IntegrationPlanFile[];
  diagnostics: IntegrationDiagnostic[];
}

export interface IntegrationAdapterLockEntry {
  id: string;
  adapterSdkVersion: number;
  libraryVersionRange?: string | null;
  detectedLibraryVersion?: string | null;
  catalogHash: string;
}

export interface IntegrationAdapterLock {
  schemaVersion: 'pixelrosetta.adapter-lock.v1';
  runtime: string;
  adapters: IntegrationAdapterLockEntry[];
}

export interface IntegrationValidationReport {
  schemaVersion: 'pixelrosetta.integration-validation.v1';
  status: IntegrationStatus;
  diagnostics: IntegrationDiagnostic[];
}

export interface ApplyIntegrationPlanOptions {
  planFile: string;
  projectRoot: string;
  acceptedActionIds?: string[];
  dryRun?: boolean;
  outDir?: string | null;
}

export interface ApplyIntegrationPlanAppliedAction {
  actionId: string;
  path: string;
  bytes: number;
}

export interface ApplyIntegrationPlanSkippedAction {
  actionId: string;
  reason: string;
  path?: string;
  kind?: string;
  bytes?: number;
}

export interface ApplyIntegrationPlanReport {
  schemaVersion: 'pixelrosetta.apply-report.v1';
  status: 'pass' | 'warn';
  dryRun: boolean;
  applied: ApplyIntegrationPlanAppliedAction[];
  skipped: ApplyIntegrationPlanSkippedAction[];
  diagnostics: IntegrationDiagnostic[];
  touchedFiles: string[];
  reportPath?: string;
}

export type GuardedRepairPlanStatus = 'clean' | 'needs-review' | 'blocked';
export type GuardedRepairApplyStatus = 'pass' | 'warn' | 'fail';

export interface GuardedRepairDiagnostic {
  code: string;
  severity: 'info' | 'warn' | 'block';
  message: string;
  [key: string]: unknown;
}

export interface GuardedRepairAction {
  id: string;
  sourceSuggestionId?: string | null;
  kind:
    | 'css-patch-write'
    | 'component-map-update'
    | 'style-entry-import'
    | 'library-style-import'
    | 'theme-css-write'
    | 'unsupported'
    | string;
  sourceKind?:
    | 'component-remap'
    | 'slot-remap'
    | 'style-entry-import'
    | 'library-style-import'
    | 'theme-token-adjustment'
    | string;
  risk?: 'low' | 'medium' | 'high';
  requiresAcceptance?: boolean;
  supported?: boolean;
  targetPath?: string | null;
  importSource?: string | null;
  themeSource?: {
    strategy?: 'project-theme-source' | 'unified-theme-override' | string;
    source?: string | null;
    library?: string | null;
  } | null;
  targetArtifact?: string | null;
  contentFile?: string | null;
  contentHash?: string | null;
  patchFile?: string | null;
  patchHash?: string | null;
  repairedComponentMapFile?: string | null;
  repairedComponentMapHash?: string | null;
  evidence?: string[];
  futureVersion?: 'v9.2' | 'v9.3' | string;
  reason?: string;
  preflight?: Record<string, unknown>;
}

export interface GuardedRepairRecommendation {
  id: string;
  kind: string;
  message: string;
  futureVersion?: 'v9.2' | 'v9.3' | string;
  [key: string]: unknown;
}

export interface CreateGuardedRepairPlanOptions {
  handoffFile: string;
  qualityRepairPlanFile: string;
  projectRoot: string;
  outDir: string;
  componentMapFile?: string | null;
  adapterLockFile?: string | null;
  bindingReportFile?: string | null;
  integrationPlanFile?: string | null;
  projectContextFile?: string | null;
  themeDeltaReportFile?: string | null;
}

export interface CreateGuardedRepairPlanResult {
  status: GuardedRepairPlanStatus;
  planFile: string;
  actions: GuardedRepairAction[];
  diagnostics: GuardedRepairDiagnostic[];
  recommendations: GuardedRepairRecommendation[];
}

export interface ApplyGuardedRepairOptions {
  guardedRepairPlanFile: string;
  projectRoot: string;
  acceptedRepairIds?: string[];
  dryRun?: boolean;
  outDir?: string | null;
  integrationPackDir?: string | null;
}

export interface ApplyGuardedRepairAppliedAction {
  repairId: string;
  kind?: string;
  path: string;
  bytes: number;
}

export interface ApplyGuardedRepairSkippedAction {
  repairId: string;
  kind?: string;
  reason: string;
  path?: string;
  bytes?: number;
}

export interface ApplyGuardedRepairResult {
  schemaVersion: 'pixelrosetta.guarded-repair-apply-report.v1';
  status: GuardedRepairApplyStatus;
  dryRun: boolean;
  applied: ApplyGuardedRepairAppliedAction[];
  skipped: ApplyGuardedRepairSkippedAction[];
  diagnostics: GuardedRepairDiagnostic[];
  touchedFiles: string[];
  reportPath?: string;
}

export interface QualityDiagnostic {
  code: string;
  severity: 'info' | 'warn' | 'block';
  message: string;
  nodeId?: string | null;
  path?: string | null;
  actionId?: string | null;
  [key: string]: unknown;
}

export interface QualityDimensionResult {
  score: number;
  degraded?: boolean;
  evidence: string[];
  diagnostics: QualityDiagnostic[];
  similarity?: VisualSimilarityPlan;
}

export interface QualityDimensions {
  visual: QualityDimensionResult;
  componentMapping: QualityDimensionResult;
  projectIntegration: QualityDimensionResult;
}

export interface EvaluateIntegrationQualityOptions {
  planFile: string;
  projectRoot: string;
  pageSpecFile?: string | null;
  visualEvidenceFile?: string | null;
  expectedScreenshot?: string | null;
  actualScreenshot?: string | null;
  threshold?: number;
  outDir?: string | null;
}

export interface EvaluateIntegrationQualityResult {
  status: 'pass' | 'warn' | 'fail';
  score: number;
  threshold: number;
  dimensions: QualityDimensions;
  reportFile?: string | null;
  repairPlanFile?: string | null;
}

export interface QualityReport extends EvaluateIntegrationQualityResult {
  schemaVersion: 'pixelrosetta.quality-report.v1';
  createdAt: string;
  weights: { visual: number; componentMapping: number; projectIntegration: number };
  inputs: Record<string, unknown>;
  diagnostics: QualityDiagnostic[];
}

export interface QualityRepairSuggestion {
  id: string;
  kind: 'component-remap' | 'slot-remap' | 'theme-token-adjustment' | 'shared-override-adjustment' | 'project-import-fix' | 'visual-layout-review' | 'manual-review';
  dimension: 'visual' | 'componentMapping' | 'projectIntegration';
  risk: 'low' | 'medium' | 'high';
  confidence: number;
  requiresAcceptance: boolean;
  target: Record<string, unknown>;
  evidence: string[];
  proposedChange: Record<string, unknown>;
  futureApply: { supported: false; reason: string };
}

export interface QualityRepairPlan {
  schemaVersion: 'pixelrosetta.quality-repair-plan.v1';
  createdAt: string;
  status: 'clean' | 'needs-review' | 'blocked';
  sourceReport: string;
  suggestions: QualityRepairSuggestion[];
  diagnostics: QualityDiagnostic[];
}

export interface ScreenshotViewport {
  width?: number;
  height?: number;
}

export interface ScreenshotCluster {
  bounds: Geometry;
  changedPixels: number;
  changedRatio: number;
}

export interface ScreenshotDiffReport {
  valid: boolean;
  changedRatio: number;
  diffImagePath?: string;
  diagnostics: Diagnostic[];
  analysis?: {
    classification: string;
    clusters: ScreenshotCluster[];
  };
}

export interface RepairPlanSuggestion extends SourceTrace {
  id: string;
  patchType: string;
  confidence?: number;
  reason?: string;
  patch: Record<string, unknown>;
}

export interface RepairPlan {
  schemaVersion?: string;
  planPath?: string;
  suggestions: RepairPlanSuggestion[];
  diagnostics: Diagnostic[];
}

export interface ApplyHtmlRepairPlanResult {
  applied: Array<{ id: string; selector?: string; patchType?: string }>;
  skipped: Array<{ id: string; reason: string }>;
  diagnostics: Diagnostic[];
  reportPath: string;
}

export interface RepairLoopIteration {
  index: number;
  screenshotPath: string;
  diffReportPath?: string;
  repairPlanPath?: string;
  repairReportPath?: string;
  valid: boolean;
  changedRatio: number | null;
  diagnostics: Diagnostic[];
}

export interface RunHtmlRepairLoopInput {
  generatedDir: string;
  pageSpec: AgentPageSpec | Record<string, unknown>;
  expectedPath: string;
  outDir: string;
  viewport?: ScreenshotViewport;
  threshold?: number;
  maxIterations?: number;
  maxPatchesPerIteration?: number;
}

export interface RunHtmlRepairLoopResult {
  status: 'passed' | 'repaired' | 'blocked' | 'failed';
  iterations: RepairLoopIteration[];
  diagnostics: Diagnostic[];
}

export interface RunHtmlRepairLoopDependencies {
  capturePreviewScreenshot?: (input: {
    previewPath: string;
    outDir: string;
    viewport?: ScreenshotViewport;
  }) => Promise<{ screenshotPath: string; viewport?: ScreenshotViewport; diagnostics?: Diagnostic[] }>;
  compareScreenshots?: (input: {
    actualPath: string;
    expectedPath: string;
    outDir: string;
    threshold: number;
  }) => Promise<ScreenshotDiffReport>;
  createRepairPlan?: (input: {
    pageSpec: AgentPageSpec | Record<string, unknown>;
    diffReport: ScreenshotDiffReport;
    outDir: string;
  }) => Promise<RepairPlan>;
  applyHtmlRepairPlan?: (input: {
    generatedDir: string;
    repairPlan: RepairPlan;
    maxPatches: number;
  }) => Promise<ApplyHtmlRepairPlanResult>;
}

export type AgentHandoffStatus = 'ready' | 'needs-review' | 'blocked';
export type VisualEvidenceStatus = 'available' | 'partial' | 'degraded' | 'invalid';
export type AdapterValidationStatus = 'pass' | 'warn' | 'fail';

export interface AgentWorkflowSummary {
  schemaVersion: 'pixelrosetta.workflow-summary.v1';
  status: AgentHandoffStatus;
  summary: string;
  artifacts: Record<string, string[]>;
  diagnostics: {
    blockingCount: number;
    warningCount: number;
    visualEvidenceDegraded: boolean;
  };
  componentLibraries: {
    mode: 'multi-library';
    configField: 'componentLibraries';
    examples: string[];
  };
  safeNextSteps: Array<Record<string, unknown>>;
}

export interface CreateAgentHandoffOptions {
  planFile: string;
  projectRoot: string;
  outDir: string;
  qualityReportFile?: string | null;
  qualityRepairPlanFile?: string | null;
  visualEvidenceFile?: string | null;
  pageSpecFile?: string | null;
  expectedScreenshot?: string | null;
  actualScreenshot?: string | null;
  diffReportFile?: string | null;
  diffImageFile?: string | null;
}

export interface CreateAgentHandoffResult {
  status: AgentHandoffStatus;
  handoffFile: string;
  visualEvidenceFile?: string | null;
  workflowSummary: AgentWorkflowSummary;
  diagnostics: Diagnostic[];
}

export interface CreateReviewReportOptions {
  outDir: string;
  handoffFile?: string | null;
  qualityReportFile?: string | null;
  componentMapFile?: string | null;
  responsiveLayoutFile?: string | null;
  themeCompilerFile?: string | null;
  feedbackMemoryFile?: string | null;
}

export interface ReviewReportSections {
  handoff: Record<string, unknown>;
  quality: Record<string, unknown>;
  componentMap: Record<string, unknown>;
  responsiveLayout: Record<string, unknown>;
  themeCompiler: Record<string, unknown>;
  feedback: Record<string, unknown>;
}

export interface CreateReviewReportResult {
  schemaVersion: 'pixelrosetta.review-report.v1';
  reportFile: string;
  sections: ReviewReportSections;
  diagnostics: Diagnostic[];
}

export interface ValidateComponentAdapterOptions {
  adapterFile?: string | null;
  adapter?: Record<string, unknown> | null;
  fixturesDir?: string | null;
  outDir?: string | null;
}

export interface ValidateComponentAdapterResult {
  status: AdapterValidationStatus;
  score: number;
  report: Record<string, unknown>;
  reportFile?: string | null;
}

export const AGENT_API_SCHEMA_VERSION: 'pixelrosetta.agent-api.v1';
export const BENCHMARK_CORPUS_SCHEMA_VERSION: 'pixelrosetta.benchmark-corpus.v1';
export const BENCHMARK_REPORT_SCHEMA_VERSION: 'pixelrosetta.benchmark-report.v1';
export const PROJECT_COMPATIBILITY_REPORT_SCHEMA_VERSION: 'pixelrosetta.project-compatibility.v1';
export const ADAPTER_SDK_V3_SCHEMA_VERSION: 'pixelrosetta.adapter.v3';
export const ADAPTER_REGISTRY_SUMMARY_SCHEMA_VERSION: 'pixelrosetta.adapter-registry-summary.v1';
export const ADAPTER_CONFORMANCE_REPORT_SCHEMA_VERSION: 'pixelrosetta.adapter-conformance.v1';
export const ADAPTER_AUTHORING_KIT_SCHEMA_VERSION: 'pixelrosetta.adapter-authoring-kit.v1';
export const COMPOSITION_PLAN_SCHEMA_VERSION: 'pixelrosetta.composition-plan.v1';
export const AGENT_DECISION_CONTRACT_VERSION: 'pixelrosetta.composition-agent-decision.v1';
export const SEMANTIC_TAGGING_SCHEMA_VERSION: 'pixelrosetta.semantic-tagging.v1';
export const RESPONSIVE_LAYOUT_SCHEMA_VERSION: 'pixelrosetta.responsive-layout.v1';
export const RESPONSIVE_CSS_REPORT_SCHEMA_VERSION: 'pixelrosetta.responsive-css.v1';
export const RESPONSIVE_BREAKPOINT_REPORT_SCHEMA_VERSION: 'pixelrosetta.responsive-breakpoints.v1';
export const REVIEW_REPORT_SCHEMA_VERSION: 'pixelrosetta.review-report.v1';
export const REVIEW_ACTIONS_SCHEMA_VERSION: 'pixelrosetta.review-actions.v1';
export const THEME_GUARDED_SUGGESTIONS_SCHEMA_VERSION: 'pixelrosetta.theme-guarded-suggestions.v1';
export const FEEDBACK_MEMORY_SCHEMA_VERSION: 'pixelrosetta.feedback-memory.v1';
export const THEME_COMPILER_REPORT_SCHEMA_VERSION: 'pixelrosetta.theme-compiler.v1';
export const AGENT_WORKFLOW_REPORT_SCHEMA_VERSION: 'pixelrosetta.agent-workflow.v1';
export const RESOURCE_BINDINGS_REPORT_SCHEMA_VERSION: 'pixelrosetta.resource-bindings-report.v1';
export const OPTIONAL_FIDELITY_PROVIDER_PACKAGES: Record<OptionalFidelityProviderName, string>;

export interface CompositionAgentDecisionPatchDiagnostic {
  code: string;
  severity: 'block';
  message: string;
  path?: string;
  [key: string]: unknown;
}

export type SemanticRole =
  | 'search-field'
  | 'input'
  | 'button'
  | 'icon'
  | 'image'
  | 'background'
  | 'card'
  | 'list'
  | 'list-item'
  | 'tab'
  | 'navigation'
  | 'text'
  | 'unknown';

export interface SemanticTaggingCandidate {
  candidateId: string;
  nodeId: string;
  sourceLayerIds: string[];
  immutableFacts: {
    type?: string;
    name?: string;
    geometry?: Geometry;
    shape?: string;
    styles?: Record<string, unknown>;
    asset?: Record<string, unknown>;
    layoutHints?: Record<string, unknown>;
    opacity?: number;
    rotation?: number;
    mask?: boolean;
    text: string[];
    children: Array<{
      nodeId?: string;
      sourceLayerIds?: string[];
      type?: string;
      name?: string;
      geometry?: Geometry;
      shape?: string;
      text?: string[];
      styles?: Record<string, unknown>;
      asset?: Record<string, unknown>;
    }>;
  };
  ruleHints: string[];
  allowedRoles: SemanticRole[];
}

export interface SemanticTaggingRequest {
  schemaVersion: 'pixelrosetta.semantic-tagging.v1';
  page: Record<string, unknown>;
  options: SemanticTaggingRequestOptions;
  candidates: SemanticTaggingCandidate[];
}

export interface SemanticTaggingRequestOptions {
  maxCandidateTextFacts?: number;
  maxChildFacts?: number;
  maxChildTextFacts?: number;
  maxUncoveredCandidates?: number;
  [key: string]: unknown;
}

export interface SemanticTaggingPatchTag {
  candidateId: string;
  role: SemanticRole;
  confidence: number;
  outputPreference?: 'dom' | 'component' | 'asset' | 'icon' | 'image' | 'background' | 'unknown';
  evidence?: string[];
  sourceLayerIds?: string[];
  immutableFacts?: Record<string, unknown>;
}

export interface SemanticTaggingPatch {
  schemaVersion: 'pixelrosetta.semantic-tagging.v1';
  tags: SemanticTaggingPatchTag[];
}

export interface AcceptedSemanticTag {
  candidateId: string;
  nodeId: string;
  sourceLayerIds: string[];
  role: SemanticRole;
  confidence: number;
  outputPreference: 'dom' | 'component' | 'asset' | 'icon' | 'image' | 'background' | 'unknown';
  evidence: string[];
}

export interface SemanticTaggingPatchDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  candidateId?: string;
  role?: string;
  confidence?: unknown;
  outputPreference?: string;
}

export interface SemanticTaggingPatchReport {
  schemaVersion: 'pixelrosetta.semantic-tagging.v1';
  acceptedTags: AcceptedSemanticTag[];
  diagnostics: SemanticTaggingPatchDiagnostic[];
}

export interface SemanticTaggingUncoveredCandidate {
  candidateId: string;
  nodeId: string;
  name: string | null;
  sourceLayerIds: string[];
  ruleHints: string[];
  reasons: string[];
}

export interface SemanticTaggingCoverageSummary {
  candidateCount: number;
  returnedTagCount: number;
  acceptedTagCount: number;
  rejectedTagCount: number;
  diagnosticCount: number;
  roleCounts: Record<string, number>;
  outputPreferenceCounts: Record<string, number>;
  uncoveredImportantCandidateCount: number;
  uncoveredImportantCandidates: SemanticTaggingUncoveredCandidate[];
}

export interface SemanticModelProvider {
  completeJson(input: {
    task?: 'semantic-tagging' | string;
    schemaVersion: string;
    system: string;
    request: unknown;
    responseSchema: unknown;
  }): Promise<unknown>;
}

export interface SemanticTaggedPageSpec extends AgentPageSpec {
  semanticTagging: {
    schemaVersion: 'pixelrosetta.semantic-tagging.v1';
    acceptedTagCount: number;
  };
}

export function validatePageSpec(spec: unknown, options?: ValidationOptions): ValidationResult;

export function inspectDesignFile(filePath: string | URL): Promise<Record<string, unknown>>;
export function parseDesignFile(filePath: string | URL, options?: DesignSelectionOptions): Promise<NormalizedDesign>;
export interface NativeEvidenceFontInventoryEntry {
  family: string;
  postScriptName: string;
  weight: number;
  style: string;
  variableAxes: Record<string, number>;
  sourceLayerIds: string[];
  availability: 'available' | 'missing';
  redistributionStatus: 'not-authorized' | 'authorized';
  expectedSha256?: string;
  path?: string;
  byteLength?: number;
  sha256?: string;
}
export function inspectEvidencePng(bytes: Buffer, options?: { maxPixels?: number; signal?: AbortSignal }): {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  colorSpace: 'srgb';
  alphaBounds: { x: number; y: number; width: number; height: number };
  visiblePixelCount: number;
};
export function collectSketchFontInventory(design: NormalizedDesign): NativeEvidenceFontInventoryEntry[];
export function createSemanticTaggingRequestFromDesign(
  filePath: string | URL,
  options?: CreateSemanticTaggingRequestFromDesignOptions
): Promise<CreateSemanticTaggingRequestFromDesignResult>;
export function exportPageSpec(filePath: string | URL, options?: ExportPageSpecOptions): Promise<AgentPageSpec>;
export function exportPageSpecBatch(filePath: string | URL, options?: ExportPageSpecOptions): Promise<PageSpecBatch>;
export const DESIGN_EXPORT_MANIFEST_SCHEMA_VERSION: 'pixelrosetta.design-export-manifest.v1';
export function pngIntrinsicSize(bytes: Uint8Array): { width: number; height: number } | null;
export function loadDesignExportManifestProvider(manifestPath?: string | null): Promise<DesignExportProvider | null>;
export function loadSketchtoolDesignExportProvider(options?: SketchtoolDesignExportProviderOptions): Promise<DesignExportProvider | null>;
export function loadDesignExportProvider(options?: DesignExportProviderLoaderOptions): Promise<DesignExportProvider | null>;
export function normalizeResourceName(value: unknown): string;
export function resourceSizeRatioClose(
  left?: { width?: number; height?: number },
  right?: { width?: number; height?: number }
): boolean;
export function matchResourceCandidates(
  pageNodes?: Array<Record<string, unknown>>,
  resourceCandidates?: Array<Record<string, unknown>>,
  options?: Record<string, unknown>
): ResourceBinding[];
export const FIDELITY_STATUSES: DomFidelityStatus[];
export const DOM_FIDELITY_MATRIX: DomFidelityMatrixEntry[];
export const PREVIEW_LAYOUT_REPORT_SCHEMA_VERSION: 'pixelrosetta.preview-layout-report.v1';
export function createDomFidelityReport(spec: AgentPageSpec): DomFidelityReport;
export function summarizeDomFidelityReport(report: DomFidelityReport): PreviewFidelitySummary;
export function createResourceBindingsReport(spec: AgentPageSpec): ResourceBindingsReport;
export function createPreviewLayoutReport(spec: AgentPageSpec): PreviewLayoutReport;
export function createDesignExportManifest(spec: AgentPageSpec): DesignExportManifest | null;
export function renderHtmlPreview(spec: AgentPageSpec): string;
export function renderFlatDebugPreview(spec: AgentPageSpec): string;
export function writeHtmlPreview(
  spec: AgentPageSpec,
  outDir: string,
  options?: WriteHtmlPreviewOptions
): Promise<WriteHtmlPreviewResult>;
export function writePreviewArtifacts(
  spec: AgentPageSpec,
  outDir: string,
  options?: WritePreviewArtifactsOptions
): Promise<WritePreviewArtifactsResult>;
export function optionalFidelityCapabilities(): OptionalFidelityCapabilityMap;
export function planBitmapProcessing(options?: {
  asset?: Record<string, unknown>;
  targetGeometry?: Record<string, unknown>;
  provider?: OptionalFidelityCapability | Record<string, unknown>;
}): BitmapProcessingDecision;
export function planVectorRasterization(options?: {
  resourceLayerId?: string;
  provider?: OptionalFidelityCapability | Record<string, unknown>;
}): VectorRasterizationDecision;
export function renderVectorResourceSvg(resourceLayer?: Record<string, unknown>): string;
export function isSafeVectorResourceForRasterization(resourceLayer?: Record<string, unknown>): boolean;
export function createResvgVectorRasterizer(Resvg?: unknown): VectorRasterizerProvider;
export function loadDefaultVectorRasterizer(): Promise<VectorRasterizerProvider>;
export function resolveTextMetrics(options?: {
  text?: Record<string, unknown>;
  provider?: OptionalFidelityCapability | Record<string, unknown>;
}): TextMetricsDecision;
export function planVisualSimilarity(
  providers?: Record<string, OptionalFidelityCapability | Record<string, unknown>>
): VisualSimilarityPlan;
export function generateHtmlUi(spec: AgentPageSpec, options: GenerateHtmlUiOptions): Promise<GenerateHtmlUiResult>;
export function generateReactUi(spec: AgentPageSpec, options: GenerateReactUiOptions): Promise<GenerateReactUiResult>;
export function generateVueUi(spec: AgentPageSpec, options: GenerateVueUiOptions): Promise<GenerateVueUiResult>;
export function createAgentHandoff(options: CreateAgentHandoffOptions): Promise<CreateAgentHandoffResult>;
export function createReviewReport(options: CreateReviewReportOptions): Promise<CreateReviewReportResult>;
export function createGuardedRepairPlan(
  options: CreateGuardedRepairPlanOptions
): Promise<CreateGuardedRepairPlanResult>;
export function applyGuardedRepair(
  options: ApplyGuardedRepairOptions
): Promise<ApplyGuardedRepairResult>;
export function evaluateIntegrationQuality(
  options: EvaluateIntegrationQualityOptions
): Promise<EvaluateIntegrationQualityResult>;
export function validateComponentAdapter(
  options: ValidateComponentAdapterOptions
): Promise<ValidateComponentAdapterResult>;
export function runHtmlRepairLoop(
  input: RunHtmlRepairLoopInput,
  dependencies?: RunHtmlRepairLoopDependencies
): Promise<RunHtmlRepairLoopResult>;

export function loadBenchmarkCorpus(options?: { manifestFile?: string }): Promise<Record<string, unknown>>;
export function summarizeBenchmarkResults(results?: Array<Record<string, unknown>>): Record<string, unknown>;
export function evaluateBenchmarkGates(options?: {
  summary?: Record<string, unknown>;
  thresholds?: Record<string, unknown>;
}): Record<string, unknown>;
export function runBenchmarkCorpus(options: {
  manifestFile?: string;
  outDir: string;
  runner?: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
}): Promise<Record<string, unknown>>;
export function runVueProjectCompatibilityMatrix(options: {
  pageSpec: AgentPageSpec | Record<string, unknown>;
  cases: Array<{
    id: string;
    name?: string;
    projectRoot: string;
    componentBindingConfig?: Record<string, unknown> | null;
    integrationPack?: boolean;
    responsiveCss?: boolean;
  }>;
  outDir: string;
  generateVueUi?: (spec: Record<string, unknown>, options: Record<string, unknown>) => Promise<Record<string, unknown>>;
}): Promise<Record<string, unknown>>;
export function inferResponsiveLayout(node?: LayoutNode | Record<string, unknown>): Record<string, unknown>;
export function inferPageResponsiveLayout(pageSpec?: AgentPageSpec | Record<string, unknown>): Record<string, unknown>;
export function buildResponsiveCss(options?: { responsiveLayout?: Record<string, unknown> }): Record<string, unknown>;
export const DEFAULT_RESPONSIVE_BREAKPOINTS: Array<{ id: string; width: number }>;
export function inferBreakpointResponsiveLayout(options?: {
  pageSpec?: AgentPageSpec | Record<string, unknown>;
  breakpoints?: Array<{ id: string; width: number }>;
}): Record<string, unknown>;
export function normalizeAdapterToV3(adapter?: Record<string, unknown>): Record<string, unknown>;
export function validateAdapterV3(adapter?: Record<string, unknown>): Record<string, unknown>;
export function adapterRegistrySummary(adapter?: Record<string, unknown>): Record<string, unknown>;
export function runAdapterConformance(options?: {
  adapters?: Array<Record<string, unknown>>;
  requiredRoles?: string[];
  requiredSlots?: Record<string, string[]>;
}): Record<string, unknown>;
export function createAdapterAuthoringKit(options?: {
  adapterId: string;
  displayName?: string | null;
  packageName?: string | null;
  versionRange?: string;
  components?: Array<Record<string, unknown>> | null;
  requiredRoles?: string[];
}): Record<string, unknown>;
export function createCompositionPlan(pageSpec: AgentPageSpec, options?: {
  bindingReport?: Record<string, unknown>;
  componentLibraries?: Array<string | ComponentLibraryRegistration>;
  componentLibrary?: string;
  themeResults?: Record<string, unknown>;
  sharedOverrides?: Record<string, unknown>;
  source?: string;
  debugFlatPreviewPath?: string;
}): Record<string, unknown>;
export function createCompositionPlan(options?: {
  bindingReport?: Record<string, unknown>;
}): Record<string, unknown>;
export function validateCompositionAgentDecisionPatch(
  compositionPlan: Record<string, unknown>,
  patch: Record<string, unknown>
): CompositionAgentDecisionPatchDiagnostic[];
export function createSemanticTaggingRequest(
  pageSpec?: AgentPageSpec | Record<string, unknown>,
  options?: SemanticTaggingRequestOptions
): SemanticTaggingRequest;
export function validateSemanticTaggingPatch(
  request?: SemanticTaggingRequest | Record<string, unknown>,
  patch?: SemanticTaggingPatch | Record<string, unknown>
): SemanticTaggingPatchReport;
export function applySemanticTagsToPageSpec(
  pageSpec?: AgentPageSpec | Record<string, unknown>,
  acceptedTags?: AcceptedSemanticTag[] | Array<Record<string, unknown>>
): SemanticTaggedPageSpec | Record<string, unknown>;
export function summarizeSemanticTaggingCoverage(
  request?: SemanticTaggingRequest | Record<string, unknown>,
  patch?: SemanticTaggingPatch | Record<string, unknown>,
  validation?: SemanticTaggingPatchReport | Record<string, unknown>,
  options?: SemanticTaggingRequestOptions | Record<string, unknown>
): SemanticTaggingCoverageSummary;
export function runSemanticTaggingLoop(options?: {
  pageSpec: AgentPageSpec | Record<string, unknown>;
  modelProvider: SemanticModelProvider;
  options?: SemanticTaggingRequestOptions | Record<string, unknown>;
}): Promise<{
  request: SemanticTaggingRequest;
  patch: unknown;
  validation: SemanticTaggingPatchReport;
  summary: SemanticTaggingCoverageSummary;
  pageSpec: SemanticTaggedPageSpec | Record<string, unknown>;
}>;
export function createThemeGuardedRepairPlan(options?: {
  themeCompilerReport?: Record<string, unknown>;
  targetPath?: string;
}): Record<string, unknown>;
export function reviewActionsToFeedbackMemory(options?: {
  projectFingerprint?: string | null;
  actions?: Array<Record<string, unknown>>;
}): Record<string, unknown>;
export function normalizeFeedbackMemory(memory?: Record<string, unknown>): Record<string, unknown>;
export function memoryForProject(memory?: Record<string, unknown>, projectFingerprint?: string | null): Record<string, unknown> | null;
export function mergeFeedbackMemory(options?: {
  current?: Record<string, unknown>;
  feedback?: Record<string, unknown>;
  projectFingerprint?: string | null;
}): Record<string, unknown>;
export function componentMapFromFeedback(memory?: Record<string, unknown>, projectFingerprint?: string | null): Record<string, unknown> | null;
export function summarizeFeedbackMemory(
  memory?: Record<string, unknown>,
  options?: { projectFingerprint?: string | null; staleBefore?: string | null; now?: Date }
): Record<string, unknown>;
export function pruneFeedbackMemory(
  memory?: Record<string, unknown>,
  options?: {
    projectFingerprint?: string | null;
    keepRejected?: boolean;
    staleBefore?: string | null;
    now?: Date;
  }
): Record<string, unknown>;
export function mergeFeedbackMemories(
  memories?: Array<Record<string, unknown>>,
  options?: { projectFingerprint?: string | null }
): Record<string, unknown>;
export function compileThemeStrategy(options?: {
  themeResults?: Record<string, unknown>;
  sharedOverridesPlan?: Record<string, unknown> | null;
}): Record<string, unknown>;
export function runAgentWorkflow(options?: {
  pageSpec: AgentPageSpec | Record<string, unknown>;
  outDir: string;
  projectRoot?: string | null;
  componentBindingConfig?: Record<string, unknown> | null;
  responsiveCss?: boolean;
  responsiveBreakpoints?: boolean;
  feedbackMemoryFile?: string | null;
  semanticModelProvider?: SemanticModelProvider | null;
}): Promise<Record<string, unknown>>;

export interface GenerateUiPackageOptions {
  pageSpecs: Array<AgentPageSpec | Record<string, unknown>>;
  factLedger: Record<string, unknown>;
  designFile: string;
  nativeEvidencePackDir: string;
  selection: { artboardIds: string[] };
  fontSources: string[];
  outDir: string;
}
export type UiPackageCandidate = {
  status: 'candidate'; candidateDir: string;
  files: Array<{ path: string; role: string; sha256: string; byteLength: number }>;
  compilerPlan: { schemaVersion: 'pixelrosetta.vue-compiler-plan.v1'; status: 'pass'; uncertainties: []; decisions: Array<Record<string, unknown>> };
  diagnostics: [];
} | {
  status: 'blocked'; files: [];
  compilerPlan: { schemaVersion: 'pixelrosetta.vue-compiler-plan.v1'; status: 'blocked'; uncertainties: Array<Record<string, unknown>>; decisions: Array<Record<string, unknown>> };
  diagnostics: Array<Record<string, unknown>>;
};
export function generateUiPackage(options: GenerateUiPackageOptions, execution?: { signal?: AbortSignal | null }): Promise<UiPackageCandidate>;
export function createIntegrationPlan(options: Record<string, unknown>): Record<string, unknown>;
export interface ProductionGateReport {
  schemaVersion: 'pixelrosetta.production-gate-report.v1';
  gate: 'build' | 'determinism' | 'visual' | 'responsive' | 'accessibility' | 'evidence';
  status: 'pass' | 'blocked' | 'error';
  reportHash: string;
  inputHashes: Record<string, string>;
  diagnostics: Array<Record<string, unknown>>;
}
export function verifyUiPackage(options: { packageDir: string }): Promise<{
  schemaVersion: 'pixelrosetta.ui-package-verification.v1';
  status: 'pass' | 'blocked';
  diagnostics: Array<Record<string, unknown>>;
}>;
