export type MigrationStatus = 'ec2' | 'in-progress' | 'eks' | 'stays-on-ec2';

export type NodeKind = 'service' | 'database';

export type CommunityGroupingMode = 'louvain' | 'prefix';

export type DirectionConvention = 'standard' | 'flipped';

export type PlanStrategy = 'dependencies-first' | 'callers-first';

export interface ServiceNode {
  id: string;
  label: string;
  kind: NodeKind;
  nodeCount: number;
  status: MigrationStatus;
  staysOnEc2?: boolean;
  includedInPlan?: boolean;
  community: string;
  communityColor: string;
  inDegree: number;
  outDegree: number;
  centrality: number;
  riskScore: number;
  sccId: number | null;
  note?: string;
  owner?: string;
  pinned?: boolean;
  hidden?: boolean;
  implicit?: boolean;
}

export interface ServiceEdge {
  id: string;
  source: string;
  target: string;
  weight: number;
  asymmetric: boolean;
  declaredBy: 'both' | 'source-only' | 'target-only';
}

export type WarningSeverity = 'info' | 'warning' | 'error';

export type WarningCategory =
  | 'syntax'
  | 'asymmetry'
  | 'node-count'
  | 'empty-entry'
  | 'duplicate'
  | 'implicit-node'
  | 'case-mismatch'
  | 'unknown-wave-service';

export interface DataWarning {
  id: string;
  line: number | null;
  sheet?: string;
  row?: number;
  category: WarningCategory;
  severity: WarningSeverity;
  message: string;
  raw?: string;
  resolution?: string;
}

export interface DataVerificationSummary {
  fileName: string;
  sourceKind: DataSourceMeta['kind'];
  servicesCount: number;
  databasesCount: number;
  edgesCount: number;
  staysOnEc2Count: number;
  warningsCount: number;
  exampleEdge: {
    source: string;
    target: string;
    standardSentence: string;
    flippedSentence: string;
  } | null;
}

export interface CustomWaveEntry {
  wave: string;
  order: number;
  service: string;
  plannedDate?: string;
  notes?: string;
}

export interface ChangeLogEntry {
  timestamp: string;
  service: string;
  oldStatus: MigrationStatus;
  newStatus: MigrationStatus;
  note: string;
}

export interface DataSourceMeta {
  fileName: string;
  kind: 'sample' | 'xlsx' | 'csv' | 'raw';
  lastLoadedAt: string;
  lastModifiedMs?: number;
  hasFileHandle: boolean;
}

export interface ParsedGraphData {
  nodes: ServiceNode[];
  edges: ServiceEdge[];
  warnings: DataWarning[];
  customWaves?: CustomWaveEntry[];
  changeLog?: ChangeLogEntry[];
  stats: {
    totalServices: number;
    totalDatabases: number;
    totalInstances: number;
    asymmetricEdges: number;
  };
}

export interface BlastRadiusResult {
  originId: string;
  hopMap: Record<string, number>;
  waves: string[][];
  impactedServices: number;
  impactedDatabases: number;
  impactedInstances: number;
}

export interface MigrationWave {
  id: string;
  index: number;
  title: string;
  nodeIds: string[];
  containsCycle: boolean;
  notes: string[];
}

export interface CrossEnvWarning {
  edgeId: string;
  sourceId: string;
  targetId: string;
  sourceStatus: MigrationStatus;
  targetStatus: MigrationStatus;
  message: string;
}

export interface AnalysisSummary {
  topCentrality: { id: string; score: number; inDegree: number; outDegree: number }[];
  cycles: string[][];
  orphans: string[];
  sharedDatabases: { id: string; dependents: string[]; nodeCount: number }[];
  riskLeaderboard: { id: string; riskScore: number; kind: NodeKind; status: MigrationStatus }[];
  statusCounts: Record<MigrationStatus, number>;
}

export interface MigrationSuggestion {
  nodeId: string;
  waveIndex: number;
  reason: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  riskScore: number;
  factors: string[];
  unreadyBlockers: string[];
  sharedDbs: string[];
  crossEnvDelta: number;
}

export interface WavePlanValidationWarning {
  id: string;
  severity: 'error' | 'warning';
  serviceId?: string;
  wave?: string;
  message: string;
}

export interface GraphFilters {
  search: string;
  kind: 'all' | 'service' | 'database';
  statuses: MigrationStatus[];
  nodeCountRange: [number, number];
  minEdgeWeight: number;
  community: string | 'all';
  onlyCircular: boolean;
  onlyOrphans: boolean;
}

export interface SavedScenario {
  id: string;
  name: string;
  createdAt: string;
  statuses: Record<string, MigrationStatus>;
  order: string[];
}

export interface ActionToast {
  id: number;
  message: string;
  tone: 'info' | 'amber' | 'rose';
}


