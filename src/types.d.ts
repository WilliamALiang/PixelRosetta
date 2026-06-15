export type DiagnosticSeverity = 'info' | 'warning' | 'error';

export interface SourceTrace {
  sourceLayerIds: string[];
}

export interface Diagnostic extends Partial<SourceTrace> {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  path?: string;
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
  visible?: boolean;
  opacity?: number;
  styles?: Record<string, unknown>;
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
}

export interface AgentPageSpec {
  schemaVersion: '1.0.0';
  metadata: Record<string, unknown>;
  capabilities: Record<string, unknown>;
  tokens: Record<string, unknown[]>;
  layoutTree: LayoutNode;
  componentTree: ComponentNode;
  assets: Asset[];
  diagnostics: Diagnostic[];
}

export interface ValidationOptions {
  confidenceThreshold?: number;
}

export interface ValidationResult {
  valid: boolean;
  diagnostics: Diagnostic[];
}

export function validatePageSpec(spec: unknown, options?: ValidationOptions): ValidationResult;
