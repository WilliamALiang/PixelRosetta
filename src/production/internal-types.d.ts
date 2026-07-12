import type { DeliveryJob, DeliveryJobTransition, ProductionDiagnostic } from '../types.d.ts';
export interface DeliveryCheckpointHashes { inputHashSet: Record<string, string>; artifactHashSet: Record<string, string>; policyHash: string; }
export declare function writeProductionArtifact(filePath: string, value: unknown): Promise<string>;
export declare function writeDeliveryJob(jobFile: string, genesisJob: DeliveryJob): Promise<DeliveryJob>;
export declare function readDeliveryJob(jobFile: string): Promise<DeliveryJob>;
export declare function validateDeliveryCheckpoint(job: DeliveryJob, observedHashes: DeliveryCheckpointHashes): { valid: boolean; diagnostics: ProductionDiagnostic[] };
export declare function loadResumableDeliveryJob(jobFile: string, observedHashes: DeliveryCheckpointHashes): Promise<{ job: DeliveryJob; valid: boolean; diagnostics: ProductionDiagnostic[] }>;
