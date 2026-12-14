import { create } from 'zustand';
import {
  ChecklistTemplateConfig,
  DEFAULT_CHECKLIST_TEMPLATE,
  loadSavedChecklistTemplate,
  saveChecklistTemplate,
} from '../config/checklistTemplate';
import { SAMPLE_RAW_TEXT, SAMPLE_STATUS_SEEDS } from '../data/sampleDataset';
import { computeAnalysisSummary } from '../engine/analysis';
import { computeBlastRadius } from '../engine/blastRadius';
import { buildWorkbookBytes, parseExcelWorkbook } from '../engine/excelSync';
import { saveLastFileHandle } from '../engine/fileHandleStore';
import { BuiltTopology, buildTopologyGraph } from '../engine/graphBuilder';
import { parseServiceInput } from '../engine/parser';
import { PathTraceResult, traceShortestPath } from '../engine/pathTracer';
import {
  buildWavesFromCustomEntries,
  computeCrossEnvWarnings,
  computeMigrationSuggestions,
  generateMigrationWaves,
  suggestedWavesToCustomEntries,
  validateCustomWaves,
} from '../engine/wavePlanner';
import { computeLayoutForView } from '../layouts/layoutEngine';
import {
  ActionToast,
  AnalysisSummary,
  BlastRadiusResult,
  ChangeLogEntry,
  CommunityGroupingMode,
  CrossEnvWarning,
  CustomWaveEntry,
  DataSourceMeta,
  DataWarning,
  DirectionConvention,
  GraphFilters,
  MigrationStatus,
  MigrationSuggestion,
  MigrationWave,
  ParsedGraphData,
  PlanStrategy,
  SavedScenario,
  WavePlanValidationWarning,
} from '../types/graph';
import { LayoutResult, ViewMode } from '../types/layout';

export const DEFAULT_FILTERS: GraphFilters = {
  search: '',
  kind: 'all',
  statuses: ['ec2', 'in-progress', 'eks', 'stays-on-ec2'],
  nodeCountRange: [1, 100],
  minEdgeWeight: 1,
  community: 'all',
  onlyCircular: false,
  onlyOrphans: false,
};

export type DockTab = 'inspector' | 'simulate' | 'waves' | 'analysis' | 'warnings';

export interface ConstellationState {
  rawInput: string;
  lastExcelBuffer: ArrayBuffer | null;
  dbPattern: string;
  groupingMode: CommunityGroupingMode;
  directionConvention: DirectionConvention;
  planStrategy: PlanStrategy;

  dataSource: DataSourceMeta;
  fileHandle: FileSystemFileHandle | null;
  autoReload: boolean;

  /** Authoritative real state (never mutated by simulation drags/clicks) */
  realParsed: ParsedGraphData;
  realStatuses: Record<string, MigrationStatus>;
  changeLog: ChangeLogEntry[];
  customWaves: CustomWaveEntry[];
  planMode: 'suggested' | 'custom';
  customWaveNames: string[];
  customWaveObjects: MigrationWave[];
  customPlanWarnings: WavePlanValidationWarning[];

  /** Temporary Simulation Mode overlay */
  simulationMode: boolean;
  simulatedStatuses: Record<string, MigrationStatus>;
  simMoveOrder: string[];
  simUndoStack: { statuses: Record<string, MigrationStatus>; order: string[] }[];
  simRedoStack: { statuses: Record<string, MigrationStatus>; order: string[] }[];
  simNotice: string | null;
  simDiffOpen: boolean;
  simPlanPlayback: { active: boolean; playing: boolean; step: number };
  comparisonView: 'simulated' | 'real';
  realBaselinePositions: Record<string, { x: number; y: number }> | null;
  savedScenarios: SavedScenario[];

  /** Active view-derived topology (real + simulated overlay when simulationMode is ON) */
  topology: BuiltTopology;
  warnings: DataWarning[];
  analysis: AnalysisSummary;
  waves: MigrationWave[];
  layout: LayoutResult;

  notes: Record<string, string>;
  pinnedIds: string[];
  pinnedPositions: Record<string, { x: number; y: number }>;
  hiddenIds: string[];
  explodedIds: string[];

  viewMode: ViewMode;
  theme: 'dark' | 'light';
  reducedMotion: boolean;

  selectedNodeId: string | null;
  multiSelectedIds: string[];
  selectedCommunityId: string | null;
  hoveredNodeId: string | null;
  hoverScreenPos: { x: number; y: number } | null;
  hoveredEdgeId: string | null;
  edgeHoverScreenPos: { x: number; y: number } | null;
  selectedEdgeId: string | null;
  focusDepth: number;

  blastResult: BlastRadiusResult | null;
  blastAnimationStart: number | null;

  pathPickMode: boolean;
  pathFromId: string | null;
  pathToId: string | null;
  pathResult: PathTraceResult | null;

  crossEnvWarnings: CrossEnvWarning[];
  highlightedWaveId: string | null;
  showWaveOutlines: boolean;
  suggestions: MigrationSuggestion[];
  nextBestSuggestion: MigrationSuggestion | null;
  suggestionMap: Record<string, MigrationSuggestion>;

  /** Visual-only Play Plan preview (never mutates real or simulated state) */
  playPlanActive: boolean;
  playPlanPlaying: boolean;
  playPlanWaveStep: number;
  playPlanStatusOverrides: Record<string, MigrationStatus> | null;
  playPlanLayoutPositions: Record<string, { x: number; y: number }> | null;

  checklistTemplate: ChecklistTemplateConfig;
  checkedChecklistItems: Record<string, string[]>;
  impactPreviewNodeId: string | null;

  filters: GraphFilters;

  cameraTarget: { x: number; y: number; zoom: number; ts: number } | null;
  currentCamera: { x: number; y: number; zoom: number };

  dockOpen: boolean;
  dockTab: DockTab;
  commandPaletteOpen: boolean;
  importModalOpen: boolean;
  recordModalNodeId: string | null;
  tourOpen: boolean;
  shortcutsOpen: boolean;
  verifyDataOpen: boolean;
  simHintDismissed: boolean;
  actionToast: ActionToast | null;

  // Actions
  loadDataset: (
    raw: string,
    options?: {
      dbPattern?: string;
      statusSeeds?: Record<string, MigrationStatus>;
      directionConvention?: DirectionConvention;
      fileName?: string;
      kind?: DataSourceMeta['kind'];
    }
  ) => void;
  loadExcelBuffer: (
    buffer: ArrayBuffer,
    fileName: string,
    lastModifiedMs?: number,
    handle?: FileSystemFileHandle | null
  ) => void;
  reloadFromFileHandle: () => Promise<boolean>;
  toggleAutoReload: () => void;

  toggleSimulationMode: (forceDiscard?: boolean) => void;
  simulateStatusChange: (id: string, status: MigrationStatus) => void;
  simulateBatchMove: (ids: string[], status: MigrationStatus) => void;
  removeSimMove: (id: string) => void;
  reorderSimMove: (fromIdx: number, toIdx: number) => void;
  setComparisonView: (view: 'simulated' | 'real') => void;
  saveScenario: (name: string) => SavedScenario;
  loadScenario: (id: string) => void;
  deleteScenario: (id: string) => void;
  importScenarioFromJson: (rawJson: string) => SavedScenario | null;
  simulateWave: (nodeIds: string[], label?: string) => void;
  simulateWholePlan: () => void;
  startSimPlanPlayback: () => void;
  stepSimPlanPlayback: (nextPlaying?: boolean) => void;
  stopSimPlanPlayback: () => void;
  setSimNotice: (msg: string | null) => void;
  setSimDiffOpen: (open: boolean) => void;
  undoSimulation: () => void;
  redoSimulation: () => void;
  resetSimulation: () => void;

  openRecordModal: (nodeId: string | null) => void;
  recordActualMigration: (
    id: string,
    newStatus: MigrationStatus,
    note: string
  ) => { updatedBytes: Uint8Array; backupBytes: Uint8Array; baseName: string };

  toggleDatabaseInPlan: (id: string) => void;
  setGroupingMode: (mode: CommunityGroupingMode) => void;
  setDirectionConvention: (conv: DirectionConvention) => void;
  setPlanStrategy: (strategy: PlanStrategy) => void;
  setViewMode: (mode: ViewMode) => void;
  toggleTheme: () => void;
  toggleReducedMotion: () => void;

  selectNode: (id: string | null, flyTo?: boolean) => void;
  toggleMultiSelectNode: (id: string) => void;
  setMultiSelectedIds: (ids: string[]) => void;
  clearMultiSelect: () => void;
  selectCommunity: (communityId: string | null) => void;
  setHoveredNode: (id: string | null, pos?: { x: number; y: number } | null) => void;
  setHoveredEdge: (id: string | null, pos?: { x: number; y: number } | null) => void;
  selectEdge: (id: string | null) => void;
  setFocusDepth: (depth: number) => void;

  triggerBlastRadius: (originId: string) => void;
  clearBlastRadius: () => void;

  togglePathPickMode: () => void;
  setPathEndpoints: (fromId: string | null, toId: string | null) => void;
  clearPath: () => void;

  setNodeNote: (id: string, note: string) => void;
  togglePinNode: (id: string) => void;
  setPinnedPosition: (id: string, pos: { x: number; y: number }) => void;
  resetLayoutPositions: () => void;
  fitAllCamera: () => void;
  toggleHideNode: (id: string) => void;
  unhideAllNodes: () => void;
  toggleExplodeNode: (id: string) => void;

  moveNodeToWave: (nodeId: string, targetWaveId: string) => void;
  setHighlightedWave: (waveId: string | null) => void;
  suggestPlan: () => void;
  toggleShowWaveOutlines: () => void;

  setPlanMode: (mode: 'suggested' | 'custom') => void;
  initCustomPlanFromSuggested: () => void;
  addCustomWave: (name?: string) => void;
  renameCustomWave: (oldName: string, newName: string) => void;
  deleteCustomWave: (name: string) => void;
  reorderCustomWave: (name: string, direction: 'up' | 'down') => void;
  assignServiceToCustomWave: (serviceId: string, targetWaveName: string | null) => void;
  updateCustomWaveEntryMeta: (
    serviceId: string,
    patch: { plannedDate?: string; notes?: string }
  ) => void;
  exportCustomPlanWorkbook: () => { bytes: Uint8Array; filename: string };

  startPlayPlan: () => void;
  stopPlayPlan: () => void;
  setPlayPlanPlaying: (playing: boolean) => void;
  setPlayPlanStep: (step: number) => void;

  toggleChecklistItem: (serviceId: string, itemId: string) => void;
  updateChecklistTemplate: (config: ChecklistTemplateConfig) => void;
  resetChecklistTemplate: () => void;
  setImpactPreviewNode: (nodeId: string | null) => void;

  setFilters: (patch: Partial<GraphFilters>) => void;
  resetFilters: () => void;

  flyToNode: (id: string, zoom?: number) => void;
  flyToPosition: (x: number, y: number, zoom: number) => void;
  setCurrentCamera: (cam: { x: number; y: number; zoom: number }) => void;

  setDockOpen: (open: boolean, tab?: DockTab) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setImportModalOpen: (open: boolean) => void;
  setTourOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setVerifyDataOpen: (open: boolean) => void;
  dismissSimHint: () => void;
  showToast: (message: string, tone?: 'info' | 'amber' | 'rose') => void;
  dismissToast: () => void;
}

function projectTopology(
  realParsed: ParsedGraphData,
  realStatuses: Record<string, MigrationStatus>,
  simulatedStatuses: Record<string, MigrationStatus>,
  simulationMode: boolean,
  groupingMode: CommunityGroupingMode,
  planStrategy: PlanStrategy,
  viewMode: ViewMode,
  selectedNodeId: string | null
) {
  const effectiveStatuses: Record<string, MigrationStatus> = simulationMode
    ? { ...realStatuses, ...simulatedStatuses }
    : { ...realStatuses };

  const projectedParsed: ParsedGraphData = {
    ...realParsed,
    nodes: realParsed.nodes.map((n) => {
      const st = effectiveStatuses[n.id] ?? n.status;
      return {
        ...n,
        status: st,
        staysOnEc2: st === 'stays-on-ec2',
      };
    }),
  };

  const topology = buildTopologyGraph(projectedParsed, groupingMode);
  const analysis = computeAnalysisSummary(topology.graph, topology.nodes, topology.cycles);
  const waves = generateMigrationWaves(topology.graph, topology.nodes, planStrategy);
  const { suggestions, nextBest, suggestionMap } = computeMigrationSuggestions(
    topology.graph,
    topology.nodes,
    waves,
    planStrategy
  );
  const layout = computeLayoutForView({
    viewMode,
    nodes: topology.nodes,
    edges: topology.edges,
    communities: topology.communities,
    selectedNodeId,
  });
  const maxNodeCount = Math.max(10, ...topology.nodes.map((n) => n.nodeCount));
  const crossEnvWarnings = computeCrossEnvWarnings(topology.edges, effectiveStatuses);

  return {
    topology,
    analysis,
    waves,
    suggestions,
    nextBestSuggestion: nextBest,
    suggestionMap,
    layout,
    maxNodeCount,
    crossEnvWarnings,
  };
}

function deriveCustomPlanState(
  customWaves: CustomWaveEntry[],
  waveNames: string[],
  topology: BuiltTopology,
  planStrategy: PlanStrategy
) {
  const orderedNames = [...waveNames];
  for (const e of customWaves) {
    const wName = e.wave.trim() || 'Wave 1';
    if (!orderedNames.includes(wName)) orderedNames.push(wName);
  }
  const customWaveObjects = buildWavesFromCustomEntries(customWaves, orderedNames, topology.nodes);
  const customPlanWarnings = validateCustomWaves(
    customWaves,
    orderedNames,
    topology.graph,
    topology.nodes,
    planStrategy
  );
  return {
    customWaveNames: orderedNames,
    customWaveObjects,
    customPlanWarnings,
  };
}

function computePlayPlanVisuals(
  state: Pick<
    ConstellationState,
    | 'topology'
    | 'waves'
    | 'customWaveObjects'
    | 'planMode'
    | 'viewMode'
    | 'selectedNodeId'
    | 'realStatuses'
    | 'simulatedStatuses'
    | 'simulationMode'
  >,
  step: number
) {
  const baseStatuses: Record<string, MigrationStatus> = state.simulationMode
    ? { ...state.realStatuses, ...state.simulatedStatuses }
    : { ...state.realStatuses };

  const activeWaves = state.planMode === 'custom' ? state.customWaveObjects : state.waves;
  const movedIds = new Set<string>();
  for (const w of activeWaves) {
    if (w.index <= step) {
      for (const id of w.nodeIds) movedIds.add(id);
    }
  }

  const overrides: Record<string, MigrationStatus> = { ...baseStatuses };
  for (const id of movedIds) {
    overrides[id] = 'eks';
  }

  const visualNodes = state.topology.nodes.map((n) => ({
    ...n,
    status: overrides[n.id] ?? n.status,
  }));

  const visualLayout = computeLayoutForView({
    viewMode: state.viewMode,
    nodes: visualNodes,
    edges: state.topology.edges,
    communities: state.topology.communities,
    selectedNodeId: state.selectedNodeId,
  });

  return {
    playPlanStatusOverrides: overrides,
    playPlanLayoutPositions: visualLayout.positions,
  };
}

const initialParsed = parseServiceInput(SAMPLE_RAW_TEXT, {
  dbPattern: '^db',
  statusOverrides: SAMPLE_STATUS_SEEDS,
});
const initialRealStatuses: Record<string, MigrationStatus> = {};
for (const n of initialParsed.nodes) initialRealStatuses[n.id] = n.status;

const initialProj = projectTopology(
  initialParsed,
  initialRealStatuses,
  {},
  false,
  'louvain',
  'dependencies-first',
  'constellation',
  null
);

export const useConstellationStore = create<ConstellationState>((set, get) => ({
  rawInput: SAMPLE_RAW_TEXT,
  lastExcelBuffer: null,
  dbPattern: '^db',
  groupingMode: 'louvain',
  directionConvention: 'standard',
  planStrategy: 'dependencies-first',

  dataSource: {
    fileName: 'Built-in Sample (62 svc + 12 db)',
    kind: 'sample',
    lastLoadedAt: new Date().toLocaleTimeString(),
    hasFileHandle: false,
  },
  fileHandle: null,
  autoReload: false,

  realParsed: initialParsed,
  realStatuses: initialRealStatuses,
  changeLog: [],
  customWaves: [],
  planMode: 'suggested',
  customWaveNames: [],
  customWaveObjects: [],
  customPlanWarnings: [],

  simulationMode: false,
  simulatedStatuses: {},
  simMoveOrder: [],
  simUndoStack: [],
  simRedoStack: [],
  simNotice: null,
  simDiffOpen: false,
  simPlanPlayback: { active: false, playing: false, step: 0 },
  comparisonView: 'simulated',
  realBaselinePositions: null,
  savedScenarios: [],

  topology: initialProj.topology,
  warnings: initialParsed.warnings,
  analysis: initialProj.analysis,
  waves: initialProj.waves,
  layout: initialProj.layout,

  notes: {},
  pinnedIds: [],
  pinnedPositions: {},
  hiddenIds: [],
  explodedIds: [],

  viewMode: 'constellation',
  theme: 'dark',
  reducedMotion:
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,

  selectedNodeId: null,
  multiSelectedIds: [],
  selectedCommunityId: null,
  hoveredNodeId: null,
  hoverScreenPos: null,
  hoveredEdgeId: null,
  edgeHoverScreenPos: null,
  selectedEdgeId: null,
  focusDepth: 2,

  blastResult: null,
  blastAnimationStart: null,

  pathPickMode: false,
  pathFromId: null,
  pathToId: null,
  pathResult: null,

  crossEnvWarnings: initialProj.crossEnvWarnings,
  highlightedWaveId: null,
  showWaveOutlines: false,
  suggestions: initialProj.suggestions,
  nextBestSuggestion: initialProj.nextBestSuggestion,
  suggestionMap: initialProj.suggestionMap,

  playPlanActive: false,
  playPlanPlaying: false,
  playPlanWaveStep: 0,
  playPlanStatusOverrides: null,
  playPlanLayoutPositions: null,

  checklistTemplate: loadSavedChecklistTemplate(),
  checkedChecklistItems: {},
  impactPreviewNodeId: null,

  filters: {
    ...DEFAULT_FILTERS,
    nodeCountRange: [1, initialProj.maxNodeCount],
  },

  cameraTarget: null,
  currentCamera: { x: 0, y: 0, zoom: 0.75 },

  dockOpen: false,
  dockTab: 'inspector',
  commandPaletteOpen: false,
  importModalOpen: false,
  recordModalNodeId: null,
  tourOpen:
    typeof window !== 'undefined' &&
    Boolean(window.localStorage) &&
    !window.localStorage.getItem('sc-tour-done'),
  shortcutsOpen: false,
  verifyDataOpen: false,
  simHintDismissed:
    typeof window !== 'undefined' &&
    Boolean(window.localStorage?.getItem('sc-sim-hint-done')),
  actionToast: null,

  loadDataset: (raw, opts) => {
    const state = get();
    const dbPattern = opts?.dbPattern ?? state.dbPattern;
    const conv = opts?.directionConvention ?? state.directionConvention;
    const statusSeeds = opts?.statusSeeds ?? {};
    const parsed = parseServiceInput(raw, {
      dbPattern,
      statusOverrides: statusSeeds,
      flipDirection: conv === 'flipped',
    });
    const realStatuses: Record<string, MigrationStatus> = {};
    for (const n of parsed.nodes) realStatuses[n.id] = n.status;

    const proj = projectTopology(
      parsed,
      realStatuses,
      {},
      false,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      null
    );

    const loadedCustom = parsed.customWaves ?? [];
    const customState = deriveCustomPlanState(
      loadedCustom,
      [],
      proj.topology,
      state.planStrategy
    );

    set({
      rawInput: raw,
      lastExcelBuffer: null,
      dbPattern,
      directionConvention: conv,
      dataSource: {
        fileName: opts?.fileName ?? (opts?.kind === 'sample' ? 'Built-in Sample (62 svc + 12 db)' : 'Imported Text/CSV'),
        kind: opts?.kind ?? 'raw',
        lastLoadedAt: new Date().toLocaleTimeString(),
        hasFileHandle: false,
      },
      fileHandle: null,
      realParsed: parsed,
      realStatuses,
      changeLog: parsed.changeLog ?? [],
      customWaves: loadedCustom,
      planMode: loadedCustom.length > 0 ? 'custom' : 'suggested',
      ...customState,
      simulationMode: false,
      simulatedStatuses: {},
      simMoveOrder: [],
      simUndoStack: [],
      simRedoStack: [],
      simNotice: null,
      simDiffOpen: false,
      simPlanPlayback: { active: false, playing: false, step: 0 },
      comparisonView: 'simulated',
      realBaselinePositions: null,
      topology: proj.topology,
      warnings: parsed.warnings,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      selectedNodeId: null,
      multiSelectedIds: [],
      selectedCommunityId: null,
      hoveredNodeId: null,
      hoverScreenPos: null,
      hoveredEdgeId: null,
      edgeHoverScreenPos: null,
      selectedEdgeId: null,
      blastResult: null,
      pathPickMode: false,
      pathFromId: null,
      pathToId: null,
      pathResult: null,
      explodedIds: [],
      hiddenIds: [],
      pinnedIds: [],
      pinnedPositions: {},
      verifyDataOpen: true,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      filters: {
        ...DEFAULT_FILTERS,
        nodeCountRange: [1, proj.maxNodeCount],
      },
      cameraTarget: {
        x: parsed.nodes.some((n) => n.status === 'eks') ? 0 : parsed.nodes.length > 300 ? -420 : -160,
        y: 0,
        zoom: parsed.nodes.length > 300 ? 0.36 : 0.75,
        ts: Date.now(),
      },
    });
  },

  loadExcelBuffer: (buffer, fileName, lastModifiedMs, handle = null) => {
    const state = get();
    const parsed = parseExcelWorkbook(buffer, {
      dbPattern: state.dbPattern,
      flipDirection: state.directionConvention === 'flipped',
    });
    const realStatuses: Record<string, MigrationStatus> = {};
    const notes: Record<string, string> = {};
    for (const n of parsed.nodes) {
      realStatuses[n.id] = n.status;
      if (n.note) notes[n.id] = n.note;
    }

    if (handle) {
      void saveLastFileHandle(handle);
    }

    const proj = projectTopology(
      parsed,
      realStatuses,
      {},
      false,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      null
    );

    const loadedCustom = parsed.customWaves ?? [];
    const customState = deriveCustomPlanState(
      loadedCustom,
      [],
      proj.topology,
      state.planStrategy
    );

    set({
      lastExcelBuffer: buffer,
      dataSource: {
        fileName,
        kind: 'xlsx',
        lastLoadedAt: new Date().toLocaleTimeString(),
        lastModifiedMs,
        hasFileHandle: Boolean(handle),
      },
      fileHandle: handle,
      realParsed: parsed,
      realStatuses,
      notes,
      changeLog: parsed.changeLog ?? [],
      customWaves: loadedCustom,
      planMode: loadedCustom.length > 0 ? 'custom' : 'suggested',
      ...customState,
      simulationMode: false,
      simulatedStatuses: {},
      simMoveOrder: [],
      simUndoStack: [],
      simRedoStack: [],
      simNotice: null,
      simDiffOpen: false,
      simPlanPlayback: { active: false, playing: false, step: 0 },
      comparisonView: 'simulated',
      realBaselinePositions: null,
      topology: proj.topology,
      warnings: parsed.warnings,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      selectedNodeId: null,
      multiSelectedIds: [],
      selectedCommunityId: null,
      hoveredNodeId: null,
      hoverScreenPos: null,
      hoveredEdgeId: null,
      edgeHoverScreenPos: null,
      selectedEdgeId: null,
      blastResult: null,
      pathPickMode: false,
      pathFromId: null,
      pathToId: null,
      pathResult: null,
      explodedIds: [],
      hiddenIds: [],
      pinnedIds: [],
      pinnedPositions: {},
      verifyDataOpen: true,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      filters: {
        ...DEFAULT_FILTERS,
        nodeCountRange: [1, proj.maxNodeCount],
      },
      cameraTarget: {
        x: 0,
        y: 0,
        zoom: parsed.nodes.length > 300 ? 0.35 : 0.75,
        ts: Date.now(),
      },
    });
  },

  reloadFromFileHandle: async () => {
    const handle = get().fileHandle;
    if (!handle) return false;
    try {
      const file = await handle.getFile();
      if (file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls')) {
        const buf = await file.arrayBuffer();
        get().loadExcelBuffer(buf, file.name, file.lastModified, handle);
      } else {
        const text = await file.text();
        get().loadDataset(text, { fileName: file.name, kind: file.name.endsWith('.csv') ? 'csv' : 'raw' });
      }
      return true;
    } catch {
      return false;
    }
  },

  toggleAutoReload: () => set((s) => ({ autoReload: !s.autoReload })),

  toggleSimulationMode: (forceDiscard = true) => {
    const state = get();
    const nextSim = !state.simulationMode;
    if (!nextSim && !forceDiscard && Object.keys(state.simulatedStatuses).length > 0) {
      return;
    }
    const nextSimulated = nextSim ? state.simulatedStatuses : {};
    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      nextSimulated,
      nextSim,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );
    set({
      simulationMode: nextSim,
      simulatedStatuses: nextSimulated,
      simMoveOrder: nextSim ? state.simMoveOrder : [],
      simUndoStack: [],
      simRedoStack: [],
      simNotice: null,
      simDiffOpen: nextSim ? state.simDiffOpen : false,
      simPlanPlayback: { active: false, playing: false, step: 0 },
      comparisonView: 'simulated',
      realBaselinePositions: null,
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      actionToast: {
        id: Date.now(),
        message: nextSim ? 'Simulation Mode active — changes are temporary' : 'Returned to Read-Only real state',
        tone: nextSim ? 'amber' : 'info',
      },
    });
  },

  simulateStatusChange: (id, status) => {
    const state = get();
    if (!state.simulationMode) return;
    if (state.realStatuses[id] === 'stays-on-ec2') {
      const msg = `"${id}" stays on EC2 permanently and cannot be moved in Simulation Mode.`;
      set({
        simNotice: msg,
        actionToast: { id: Date.now(), message: msg, tone: 'rose' },
      });
      return;
    }

    const prevSnapshot = {
      statuses: { ...state.simulatedStatuses },
      order: [...state.simMoveOrder],
    };
    const nextSimulated = { ...state.simulatedStatuses, [id]: status };
    let nextOrder = [...state.simMoveOrder];
    if (nextSimulated[id] === state.realStatuses[id]) {
      delete nextSimulated[id];
      nextOrder = nextOrder.filter((x) => x !== id);
    } else if (!nextOrder.includes(id)) {
      nextOrder.push(id);
    }

    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      nextSimulated,
      true,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );

    const statusLabel = status === 'eks' ? 'EKS' : status === 'ec2' ? 'EC2' : status;
    set({
      simulatedStatuses: nextSimulated,
      simMoveOrder: nextOrder,
      simUndoStack: [...state.simUndoStack, prevSnapshot],
      simRedoStack: [],
      simNotice: null,
      comparisonView: 'simulated',
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      actionToast: {
        id: Date.now(),
        message: `${id} moved to ${statusLabel} in simulation`,
        tone: 'amber',
      },
    });
  },

  simulateBatchMove: (ids, status) => {
    const state = get();
    if (ids.length === 0) return;
    const prevSnapshot = {
      statuses: { ...state.simulatedStatuses },
      order: [...state.simMoveOrder],
    };
    const nextSimulated = { ...state.simulatedStatuses };
    let nextOrder = [...state.simMoveOrder];
    const blocked: string[] = [];
    let changed = 0;

    for (const id of ids) {
      if (state.realStatuses[id] === 'stays-on-ec2') {
        blocked.push(id);
        continue;
      }
      if (status === 'stays-on-ec2') continue;
      const cur = nextSimulated[id] ?? state.realStatuses[id];
      if (cur !== status) changed++;
      if (status === state.realStatuses[id]) {
        delete nextSimulated[id];
        nextOrder = nextOrder.filter((x) => x !== id);
      } else {
        nextSimulated[id] = status;
        if (!nextOrder.includes(id)) nextOrder.push(id);
      }
    }

    if (changed === 0 && blocked.length > 0) {
      const msg = `Blocked Stays-on-EC2 service(s): ${blocked.join(', ')} cannot be moved.`;
      set({
        simulationMode: true,
        simNotice: msg,
        actionToast: { id: Date.now(), message: msg, tone: 'rose' },
      });
      return;
    }

    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      nextSimulated,
      true,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );
    const targetLabel = status === 'eks' ? 'EKS' : 'EC2';
    const notice =
      blocked.length > 0
        ? `Moved ${changed} service(s) → ${targetLabel} (blocked Stays on EC2: ${blocked.join(', ')}).`
        : `Simulated moving ${changed} service(s) → ${targetLabel}.`;

    set({
      simulationMode: true,
      simulatedStatuses: nextSimulated,
      simMoveOrder: nextOrder,
      simUndoStack: changed > 0 ? [...state.simUndoStack, prevSnapshot] : state.simUndoStack,
      simRedoStack: changed > 0 ? [] : state.simRedoStack,
      simNotice: notice,
      comparisonView: 'simulated',
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      actionToast: {
        id: Date.now(),
        message: notice,
        tone: blocked.length > 0 ? 'rose' : 'amber',
      },
    });
  },

  removeSimMove: (id) => {
    const state = get();
    if (!state.simulationMode || !(id in state.simulatedStatuses)) return;
    get().simulateStatusChange(id, state.realStatuses[id] ?? 'ec2');
  },

  reorderSimMove: (fromIdx, toIdx) => {
    const state = get();
    if (
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= state.simMoveOrder.length ||
      toIdx >= state.simMoveOrder.length ||
      fromIdx === toIdx
    ) {
      return;
    }
    const nextOrder = [...state.simMoveOrder];
    const [moved] = nextOrder.splice(fromIdx, 1);
    nextOrder.splice(toIdx, 0, moved);
    set({ simMoveOrder: nextOrder });
  },

  setComparisonView: (view) => {
    const state = get();
    if (view === 'real') {
      const realProj = projectTopology(
        state.realParsed,
        state.realStatuses,
        {},
        false,
        state.groupingMode,
        state.planStrategy,
        state.viewMode,
        state.selectedNodeId
      );
      set({
        comparisonView: 'real',
        realBaselinePositions: realProj.layout.positions,
        actionToast: { id: Date.now(), message: 'Comparing: Real baseline state', tone: 'info' },
      });
    } else {
      set({
        comparisonView: 'simulated',
        actionToast: { id: Date.now(), message: 'Comparing: Simulated state', tone: 'amber' },
      });
    }
  },

  saveScenario: (name) => {
    const state = get();
    const cleanName = name.trim() || `Scenario ${state.savedScenarios.length + 1}`;
    const scenario: SavedScenario = {
      id: `sc-${Date.now()}`,
      name: cleanName,
      createdAt: new Date().toLocaleTimeString(),
      statuses: { ...state.simulatedStatuses },
      order: [...state.simMoveOrder],
    };
    set({
      savedScenarios: [scenario, ...state.savedScenarios],
      actionToast: { id: Date.now(), message: `Saved scenario "${cleanName}"`, tone: 'info' },
    });
    return scenario;
  },

  loadScenario: (id) => {
    const state = get();
    const sc = state.savedScenarios.find((s) => s.id === id);
    if (!sc) return;
    const prevSnapshot = {
      statuses: { ...state.simulatedStatuses },
      order: [...state.simMoveOrder],
    };
    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      sc.statuses,
      true,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );
    set({
      simulationMode: true,
      comparisonView: 'simulated',
      simulatedStatuses: { ...sc.statuses },
      simMoveOrder: [...sc.order],
      simUndoStack: [...state.simUndoStack, prevSnapshot],
      simRedoStack: [],
      simNotice: `Loaded scenario "${sc.name}" into Simulation overlay.`,
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      actionToast: { id: Date.now(), message: `Loaded scenario "${sc.name}"`, tone: 'amber' },
    });
  },

  deleteScenario: (id) =>
    set((s) => ({
      savedScenarios: s.savedScenarios.filter((x) => x.id !== id),
    })),

  importScenarioFromJson: (rawJson) => {
    try {
      const parsed = JSON.parse(rawJson) as Partial<SavedScenario>;
      if (!parsed.statuses || typeof parsed.statuses !== 'object') return null;
      const scenario: SavedScenario = {
        id: `sc-${Date.now()}`,
        name: String(parsed.name || 'Imported Scenario'),
        createdAt: String(parsed.createdAt || new Date().toLocaleTimeString()),
        statuses: parsed.statuses,
        order: Array.isArray(parsed.order) ? parsed.order : Object.keys(parsed.statuses),
      };
      set((s) => ({
        savedScenarios: [scenario, ...s.savedScenarios],
        actionToast: { id: Date.now(), message: `Imported "${scenario.name}"`, tone: 'info' },
      }));
      return scenario;
    } catch {
      return null;
    }
  },

  simulateWave: (nodeIds, label) => {
    const state = get();
    const prevSnapshot = {
      statuses: { ...state.simulatedStatuses },
      order: [...state.simMoveOrder],
    };
    const nextSimulated = { ...state.simulatedStatuses };
    const nextOrder = [...state.simMoveOrder];
    let movedCount = 0;
    const skippedLocked: string[] = [];

    for (const id of nodeIds) {
      if (state.realStatuses[id] === 'stays-on-ec2') {
        skippedLocked.push(id);
        continue;
      }
      if (state.realStatuses[id] !== 'eks') {
        if (nextSimulated[id] !== 'eks') movedCount++;
        nextSimulated[id] = 'eks';
        if (!nextOrder.includes(id)) nextOrder.push(id);
      } else if (nextSimulated[id] && nextSimulated[id] !== 'eks') {
        delete nextSimulated[id];
        const idx = nextOrder.indexOf(id);
        if (idx >= 0) nextOrder.splice(idx, 1);
        movedCount++;
      }
    }

    if (movedCount === 0 && !state.simulationMode) {
      // Enable simulation mode cleanly even if wave had 0 new delta
    }

    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      nextSimulated,
      true,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );

    const notice =
      skippedLocked.length > 0
        ? `${label ? `${label}: ` : ''}Simulated ${movedCount} move(s) → EKS (skipped Stays on EC2: ${skippedLocked.join(', ')}).`
        : movedCount > 0
          ? `${label ? `${label}: ` : ''}Simulated ${movedCount} service(s) → EKS.`
          : 'All eligible services in this wave are already simulated on EKS.';

    set({
      simulationMode: true,
      simulatedStatuses: nextSimulated,
      simMoveOrder: nextOrder,
      simUndoStack: movedCount > 0 ? [...state.simUndoStack, prevSnapshot] : state.simUndoStack,
      simRedoStack: movedCount > 0 ? [] : state.simRedoStack,
      simNotice: notice,
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
    });
  },

  simulateWholePlan: () => {
    const state = get();
    const activeWaves = state.planMode === 'custom' ? state.customWaveObjects : state.waves;
    const allIds = activeWaves.flatMap((w) => w.nodeIds);
    get().simulateWave(
      allIds,
      state.planMode === 'custom' ? 'My Plan (All Waves)' : 'Suggested Plan (All Waves)'
    );
  },

  startSimPlanPlayback: () => {
    const state = get();
    const activeWaves = state.planMode === 'custom' ? state.customWaveObjects : state.waves;
    if (activeWaves.length === 0) return;
    set({
      simulationMode: true,
      simPlanPlayback: { active: true, playing: true, step: 0 },
      simNotice: 'Stepping waves into Simulation overlay...',
    });
  },

  stepSimPlanPlayback: (nextPlaying) => {
    const state = get();
    const activeWaves = state.planMode === 'custom' ? state.customWaveObjects : state.waves;
    const nextStep = state.simPlanPlayback.step + 1;
    const wave = activeWaves[nextStep - 1];
    if (!wave) {
      set({
        simPlanPlayback: {
          active: true,
          playing: false,
          step: activeWaves.length,
        },
        simNotice: 'All plan waves applied to Simulation overlay.',
      });
      return;
    }
    get().simulateWave(wave.nodeIds, wave.title);
    const done = nextStep >= activeWaves.length;
    set({
      simPlanPlayback: {
        active: true,
        playing: done ? false : (nextPlaying ?? get().simPlanPlayback.playing),
        step: nextStep,
      },
    });
  },

  stopSimPlanPlayback: () =>
    set({
      simPlanPlayback: { active: false, playing: false, step: 0 },
    }),

  setSimNotice: (msg) => set({ simNotice: msg }),
  setSimDiffOpen: (open) => set({ simDiffOpen: open }),

  undoSimulation: () => {
    const state = get();
    if (!state.simulationMode || state.simUndoStack.length === 0) return;
    const prev = state.simUndoStack[state.simUndoStack.length - 1];
    const nextUndo = state.simUndoStack.slice(0, -1);
    const nextRedo = [
      ...state.simRedoStack,
      { statuses: { ...state.simulatedStatuses }, order: [...state.simMoveOrder] },
    ];
    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      prev.statuses,
      true,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );
    set({
      simulatedStatuses: prev.statuses,
      simMoveOrder: prev.order,
      simUndoStack: nextUndo,
      simRedoStack: nextRedo,
      simNotice: null,
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
    });
  },

  redoSimulation: () => {
    const state = get();
    if (!state.simulationMode || state.simRedoStack.length === 0) return;
    const next = state.simRedoStack[state.simRedoStack.length - 1];
    const nextRedo = state.simRedoStack.slice(0, -1);
    const nextUndo = [
      ...state.simUndoStack,
      { statuses: { ...state.simulatedStatuses }, order: [...state.simMoveOrder] },
    ];
    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      next.statuses,
      true,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );
    set({
      simulatedStatuses: next.statuses,
      simMoveOrder: next.order,
      simUndoStack: nextUndo,
      simRedoStack: nextRedo,
      simNotice: null,
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
    });
  },

  resetSimulation: () => {
    const state = get();
    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      {},
      state.simulationMode,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      proj.topology,
      state.planStrategy
    );
    set({
      simulatedStatuses: {},
      simMoveOrder: [],
      simUndoStack: [],
      simRedoStack: [],
      simNotice: null,
      simPlanPlayback: { active: false, playing: false, step: 0 },
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
    });
  },

  openRecordModal: (nodeId) => set({ recordModalNodeId: nodeId }),

  recordActualMigration: (id, newStatus, note) => {
    const state = get();
    const oldStatus = state.realStatuses[id] ?? 'ec2';

    // Build backup copy BEFORE applying change
    const realNodesBefore = state.realParsed.nodes.map((n) => ({
      ...n,
      status: state.realStatuses[n.id] ?? n.status,
      note: state.notes[n.id] ?? n.note,
    }));
    const backupBytes = buildWorkbookBytes({
      nodes: realNodesBefore,
      edges: state.realParsed.edges,
      customWaves: state.customWaves,
      changeLog: state.changeLog,
    });

    // Apply real change + Change Log entry
    const entry: ChangeLogEntry = {
      timestamp: new Date().toISOString(),
      service: id,
      oldStatus,
      newStatus,
      note: note.trim(),
    };
    const nextChangeLog = [entry, ...state.changeLog];
    const nextRealStatuses = { ...state.realStatuses, [id]: newStatus };
    const nextRealParsed: ParsedGraphData = {
      ...state.realParsed,
      nodes: state.realParsed.nodes.map((n) =>
        n.id === id
          ? { ...n, status: newStatus, staysOnEc2: newStatus === 'stays-on-ec2' }
          : n
      ),
    };
    const nextSimulated = { ...state.simulatedStatuses };
    delete nextSimulated[id];

    const updatedNodes = nextRealParsed.nodes.map((n) => ({
      ...n,
      status: nextRealStatuses[n.id] ?? n.status,
      note: state.notes[n.id] ?? n.note,
    }));
    const updatedBytes = buildWorkbookBytes({
      nodes: updatedNodes,
      edges: nextRealParsed.edges,
      customWaves: state.customWaves,
      changeLog: nextChangeLog,
    });

    const proj = projectTopology(
      nextRealParsed,
      nextRealStatuses,
      nextSimulated,
      state.simulationMode,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );

    set({
      realParsed: nextRealParsed,
      realStatuses: nextRealStatuses,
      changeLog: nextChangeLog,
      simulatedStatuses: nextSimulated,
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      recordModalNodeId: null,
    });

    const baseName = state.dataSource.fileName.replace(/\.(xlsx|xls|csv|txt)$/i, '').replace(/\s+/g, '-');
    return { updatedBytes, backupBytes, baseName };
  },

  toggleDatabaseInPlan: (id) => {
    const state = get();
    const nextRealParsed: ParsedGraphData = {
      ...state.realParsed,
      nodes: state.realParsed.nodes.map((n) =>
        n.id === id && n.kind === 'database'
          ? { ...n, includedInPlan: !n.includedInPlan }
          : n
      ),
    };
    const proj = projectTopology(
      nextRealParsed,
      state.realStatuses,
      state.simulatedStatuses,
      state.simulationMode,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    set({
      realParsed: nextRealParsed,
      topology: proj.topology,
      analysis: proj.analysis,
      waves: proj.waves,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      layout: proj.layout,
    });
  },

  setGroupingMode: (mode) => {
    const state = get();
    const proj = projectTopology(
      state.realParsed,
      state.realStatuses,
      state.simulatedStatuses,
      state.simulationMode,
      mode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    set({
      groupingMode: mode,
      topology: proj.topology,
      analysis: proj.analysis,
      layout: proj.layout,
    });
  },

  setDirectionConvention: (conv) => {
    const state = get();
    if (state.lastExcelBuffer) {
      const parsed = parseExcelWorkbook(state.lastExcelBuffer, {
        dbPattern: state.dbPattern,
        flipDirection: conv === 'flipped',
      });
      const proj = projectTopology(
        parsed,
        state.realStatuses,
        state.simulatedStatuses,
        state.simulationMode,
        state.groupingMode,
        state.planStrategy,
        state.viewMode,
        state.selectedNodeId
      );
      set({
        directionConvention: conv,
        realParsed: parsed,
        topology: proj.topology,
        warnings: parsed.warnings,
        analysis: proj.analysis,
        waves: proj.waves,
        layout: proj.layout,
        crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      });
      return;
    }

    const parsed = parseServiceInput(state.rawInput, {
      dbPattern: state.dbPattern,
      statusOverrides: state.realStatuses,
      flipDirection: conv === 'flipped',
    });
    const proj = projectTopology(
      parsed,
      state.realStatuses,
      state.simulatedStatuses,
      state.simulationMode,
      state.groupingMode,
      state.planStrategy,
      state.viewMode,
      state.selectedNodeId
    );
    set({
      directionConvention: conv,
      realParsed: parsed,
      topology: proj.topology,
      warnings: parsed.warnings,
      analysis: proj.analysis,
      waves: proj.waves,
      layout: proj.layout,
      crossEnvWarnings: proj.crossEnvWarnings,
      suggestions: proj.suggestions,
      nextBestSuggestion: proj.nextBestSuggestion,
      suggestionMap: proj.suggestionMap,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      blastResult: state.selectedNodeId
        ? computeBlastRadius(proj.topology.graph, state.selectedNodeId)
        : null,
      pathResult:
        state.pathFromId && state.pathToId
          ? traceShortestPath(proj.topology.graph, state.pathFromId, state.pathToId)
          : null,
    });
  },

  setPlanStrategy: (strategy) => {
    const state = get();
    const waves = generateMigrationWaves(state.topology.graph, state.topology.nodes, strategy);
    const { suggestions, nextBest, suggestionMap } = computeMigrationSuggestions(
      state.topology.graph,
      state.topology.nodes,
      waves,
      strategy
    );
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      state.topology,
      strategy
    );
    set({
      planStrategy: strategy,
      waves,
      suggestions,
      nextBestSuggestion: nextBest,
      suggestionMap,
      ...customState,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
    });
  },

  setViewMode: (mode) => {
    const state = get();
    const layout = computeLayoutForView({
      viewMode: mode,
      nodes: state.topology.nodes,
      edges: state.topology.edges,
      communities: state.topology.communities,
      selectedNodeId: state.selectedNodeId,
    });
    const nextState = { ...state, viewMode: mode };
    const playVisuals = state.playPlanActive
      ? computePlayPlanVisuals(nextState, state.playPlanWaveStep)
      : { playPlanStatusOverrides: null, playPlanLayoutPositions: null };
    set({
      viewMode: mode,
      layout,
      ...playVisuals,
      pinnedPositions: {},
      hoveredEdgeId: null,
      selectedEdgeId: null,
      realBaselinePositions:
        state.comparisonView === 'real'
          ? computeLayoutForView({
              viewMode: mode,
              nodes: state.realParsed.nodes,
              edges: state.realParsed.edges,
              communities: state.topology.communities,
              selectedNodeId: state.selectedNodeId,
            }).positions
          : state.realBaselinePositions,
      cameraTarget: {
        x: 0,
        y: 0,
        zoom: mode === 'hierarchy' || mode === 'bubbles' ? 0.56 : mode === 'flow' ? 0.68 : 0.75,
        ts: Date.now(),
      },
    });
  },

  toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
  toggleReducedMotion: () => set((s) => ({ reducedMotion: !s.reducedMotion })),

  selectNode: (id, flyTo = false) => {
    const state = get();
    if (id && state.pathPickMode) {
      if (!state.pathFromId) {
        set({
          pathFromId: id,
          pathToId: null,
          pathResult: null,
          selectedNodeId: id,
          actionToast: { id: Date.now(), message: `Path start: ${id}. Click target service...`, tone: 'info' },
        });
        return;
      }
      if (state.pathFromId !== id) {
        const result = traceShortestPath(state.topology.graph, state.pathFromId, id);
        set({
          pathToId: id,
          pathResult: result,
          pathPickMode: false,
          selectedNodeId: id,
          actionToast: {
            id: Date.now(),
            message: result.found
              ? `Path ${state.pathFromId} → ${id} (${result.hops} hops)`
              : `No path found between ${state.pathFromId} and ${id}`,
            tone: result.found ? 'info' : 'rose',
          },
        });
        return;
      }
    }

    if (!id) {
      const nextLayout =
        state.viewMode === 'flow'
          ? computeLayoutForView({
              viewMode: 'flow',
              nodes: state.topology.nodes,
              edges: state.topology.edges,
              communities: state.topology.communities,
              selectedNodeId: null,
            })
          : state.layout;
      set({
        selectedNodeId: null,
        selectedEdgeId: null,
        layout: nextLayout,
        impactPreviewNodeId: null,
      });
      return;
    }
    const pos = state.pinnedPositions[id] ?? state.layout.positions[id];
    const nextLayout =
      state.viewMode === 'flow'
        ? computeLayoutForView({
            viewMode: 'flow',
            nodes: state.topology.nodes,
            edges: state.topology.edges,
            communities: state.topology.communities,
            selectedNodeId: id,
          })
        : state.layout;

    set({
      selectedNodeId: id,
      selectedEdgeId: null,
      multiSelectedIds: [],
      layout: nextLayout,
      dockOpen: true,
      dockTab: state.dockOpen && state.dockTab === 'simulate' ? 'simulate' : 'inspector',
      impactPreviewNodeId: state.impactPreviewNodeId === id ? state.impactPreviewNodeId : null,
      cameraTarget:
        flyTo && pos
          ? { x: pos.x, y: pos.y, zoom: Math.max(1.05, state.currentCamera.zoom), ts: Date.now() }
          : state.cameraTarget,
    });
  },

  toggleMultiSelectNode: (id) =>
    set((s) => {
      const exists = s.multiSelectedIds.includes(id);
      const next = exists
        ? s.multiSelectedIds.filter((x) => x !== id)
        : [...s.multiSelectedIds, id];
      return {
        multiSelectedIds: next,
        selectedNodeId: id,
      };
    }),

  setMultiSelectedIds: (ids) =>
    set({
      multiSelectedIds: ids,
      selectedCommunityId: null,
      actionToast:
        ids.length > 0
          ? { id: Date.now(), message: `Selected ${ids.length} services`, tone: 'info' }
          : null,
    }),

  clearMultiSelect: () => set({ multiSelectedIds: [] }),

  selectCommunity: (communityId) =>
    set({
      selectedCommunityId: communityId,
      selectedEdgeId: null,
      actionToast: communityId
        ? { id: Date.now(), message: `Selected group "${communityId}"`, tone: 'info' }
        : null,
    }),

  setHoveredNode: (id, pos = null) =>
    set((s) => ({
      hoveredNodeId: id,
      hoverScreenPos: pos,
      hoveredEdgeId: id ? null : s.hoveredEdgeId,
      edgeHoverScreenPos: id ? null : s.edgeHoverScreenPos,
    })),
  setHoveredEdge: (id, pos = null) =>
    set((s) => ({
      hoveredEdgeId: id,
      edgeHoverScreenPos: pos,
      hoveredNodeId: id ? null : s.hoveredNodeId,
      hoverScreenPos: id ? null : s.hoverScreenPos,
    })),
  selectEdge: (id) =>
    set({
      selectedEdgeId: id,
      hoveredEdgeId: id,
      hoveredNodeId: null,
      hoverScreenPos: null,
    }),
  setFocusDepth: (depth) => set({ focusDepth: Math.max(1, Math.min(6, depth)) }),

  triggerBlastRadius: (originId) => {
    const state = get();
    const blastResult = computeBlastRadius(state.topology.graph, originId);
    const pos = state.pinnedPositions[originId] ?? state.layout.positions[originId];
    set({
      selectedNodeId: originId,
      blastResult,
      blastAnimationStart: performance.now(),
      dockOpen: true,
      dockTab: 'inspector',
      cameraTarget: pos
        ? { x: pos.x, y: pos.y, zoom: 0.85, ts: Date.now() }
        : state.cameraTarget,
    });
  },

  clearBlastRadius: () => set({ blastResult: null, blastAnimationStart: null }),

  togglePathPickMode: () =>
    set((s) => {
      const next = !s.pathPickMode;
      return {
        pathPickMode: next,
        pathFromId: next ? null : s.pathFromId,
        pathToId: next ? null : s.pathToId,
        pathResult: next ? null : s.pathResult,
        actionToast: next
          ? { id: Date.now(), message: 'Trace path: click source service, then target service', tone: 'info' }
          : null,
      };
    }),

  setPathEndpoints: (fromId, toId) => {
    const state = get();
    if (fromId && toId) {
      const result = traceShortestPath(state.topology.graph, fromId, toId);
      set({ pathFromId: fromId, pathToId: toId, pathResult: result, pathPickMode: false });
    } else {
      set({ pathFromId: fromId, pathToId: toId, pathResult: null });
    }
  },

  clearPath: () => set({ pathPickMode: false, pathFromId: null, pathToId: null, pathResult: null }),

  setNodeNote: (id, note) =>
    set((s) => ({
      notes: { ...s.notes, [id]: note },
    })),

  togglePinNode: (id) =>
    set((s) => {
      const removing = s.pinnedIds.includes(id);
      const nextPinnedPositions = { ...s.pinnedPositions };
      if (removing) delete nextPinnedPositions[id];
      return {
        pinnedIds: removing ? s.pinnedIds.filter((x) => x !== id) : [...s.pinnedIds, id],
        pinnedPositions: nextPinnedPositions,
      };
    }),

  setPinnedPosition: (id, pos) =>
    set((s) => ({
      pinnedIds: s.pinnedIds.includes(id) ? s.pinnedIds : [...s.pinnedIds, id],
      pinnedPositions: { ...s.pinnedPositions, [id]: pos },
    })),

  resetLayoutPositions: () => {
    const state = get();
    const layout = computeLayoutForView({
      viewMode: state.viewMode,
      nodes: state.topology.nodes,
      edges: state.topology.edges,
      communities: state.topology.communities,
      selectedNodeId: state.selectedNodeId,
    });
    set({
      pinnedPositions: {},
      pinnedIds: [],
      layout,
      actionToast: { id: Date.now(), message: 'Layout reset', tone: 'info' },
    });
    get().fitAllCamera();
  },

  fitAllCamera: () => {
    const state = get();
    const positions = Object.values(state.layout.positions);
    if (positions.length === 0) {
      set({ cameraTarget: { x: 0, y: 0, zoom: 0.75, ts: Date.now() } });
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of positions) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const spanX = Math.max(260, maxX - minX + 180);
    const spanY = Math.max(220, maxY - minY + 180);
    const vw = typeof window !== 'undefined' ? Math.max(480, window.innerWidth - (state.dockOpen ? 420 : 80)) : 1200;
    const vh = typeof window !== 'undefined' ? Math.max(360, window.innerHeight - 140) : 760;
    const zoom = Math.max(0.22, Math.min(1.15, Math.min(vw / spanX, vh / spanY)));
    set({
      cameraTarget: { x: cx, y: cy, zoom, ts: Date.now() },
    });
  },

  toggleHideNode: (id) =>
    set((s) => ({
      hiddenIds: s.hiddenIds.includes(id)
        ? s.hiddenIds.filter((x) => x !== id)
        : [...s.hiddenIds, id],
      selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId,
    })),

  unhideAllNodes: () => set({ hiddenIds: [] }),

  toggleExplodeNode: (id) =>
    set((s) => ({
      explodedIds: s.explodedIds.includes(id)
        ? s.explodedIds.filter((x) => x !== id)
        : [...s.explodedIds, id],
    })),

  moveNodeToWave: (nodeId, targetWaveId) => {
    const state = get();
    const nextWaves = state.waves.map((w) => {
      const filtered = w.nodeIds.filter((id) => id !== nodeId);
      if (w.id === targetWaveId) {
        return { ...w, nodeIds: [...filtered, nodeId] };
      }
      return { ...w, nodeIds: filtered };
    });
    set({ waves: nextWaves });
  },

  setHighlightedWave: (waveId) => set({ highlightedWaveId: waveId }),

  suggestPlan: () => {
    const state = get();
    const waves = generateMigrationWaves(
      state.topology.graph,
      state.topology.nodes,
      state.planStrategy
    );
    const { suggestions, nextBest, suggestionMap } = computeMigrationSuggestions(
      state.topology.graph,
      state.topology.nodes,
      waves,
      state.planStrategy
    );
    set({
      waves,
      suggestions,
      nextBestSuggestion: nextBest,
      suggestionMap,
      showWaveOutlines: true,
      highlightedWaveId: waves[0]?.id ?? null,
      dockOpen: true,
      dockTab: 'waves',
    });
  },

  toggleShowWaveOutlines: () =>
    set((s) => ({ showWaveOutlines: !s.showWaveOutlines })),

  setPlanMode: (mode) => {
    const state = get();
    const customState = deriveCustomPlanState(
      state.customWaves,
      state.customWaveNames,
      state.topology,
      state.planStrategy
    );
    set({
      planMode: mode,
      ...customState,
      highlightedWaveId: null,
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
    });
  },

  initCustomPlanFromSuggested: () => {
    const state = get();
    const entries = suggestedWavesToCustomEntries(state.waves);
    const waveNames = state.waves.map((w) => `Wave ${w.index}`);
    const customState = deriveCustomPlanState(
      entries,
      waveNames,
      state.topology,
      state.planStrategy
    );
    set({
      planMode: 'custom',
      customWaves: entries,
      ...customState,
      highlightedWaveId: null,
    });
  },

  addCustomWave: (name) => {
    const state = get();
    const existing = new Set(state.customWaveNames);
    let idx = state.customWaveNames.length + 1;
    let waveName = (name ?? '').trim();
    if (!waveName) {
      while (existing.has(`Wave ${idx}`)) idx++;
      waveName = `Wave ${idx}`;
    }
    if (existing.has(waveName)) return;
    const nextNames = [...state.customWaveNames, waveName];
    const customState = deriveCustomPlanState(
      state.customWaves,
      nextNames,
      state.topology,
      state.planStrategy
    );
    set({ planMode: 'custom', ...customState });
  },

  renameCustomWave: (oldName, newName) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return;
    const state = get();
    if (state.customWaveNames.includes(trimmed)) return;
    const nextNames = state.customWaveNames.map((n) => (n === oldName ? trimmed : n));
    const nextEntries = state.customWaves.map((e) =>
      e.wave === oldName ? { ...e, wave: trimmed } : e
    );
    const customState = deriveCustomPlanState(
      nextEntries,
      nextNames,
      state.topology,
      state.planStrategy
    );
    set({ customWaves: nextEntries, ...customState });
  },

  deleteCustomWave: (name) => {
    const state = get();
    const nextNames = state.customWaveNames.filter((n) => n !== name);
    const nextEntries = state.customWaves.filter((e) => e.wave !== name);
    const customState = deriveCustomPlanState(
      nextEntries,
      nextNames,
      state.topology,
      state.planStrategy
    );
    set({
      customWaves: nextEntries,
      highlightedWaveId: state.highlightedWaveId === `custom-${name}` ? null : state.highlightedWaveId,
      ...customState,
    });
  },

  reorderCustomWave: (name, direction) => {
    const state = get();
    const idx = state.customWaveNames.indexOf(name);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= state.customWaveNames.length) return;
    const nextNames = [...state.customWaveNames];
    [nextNames[idx], nextNames[swapIdx]] = [nextNames[swapIdx], nextNames[idx]];
    const customState = deriveCustomPlanState(
      state.customWaves,
      nextNames,
      state.topology,
      state.planStrategy
    );
    set({ ...customState });
  },

  assignServiceToCustomWave: (serviceId, targetWaveName) => {
    const state = get();
    const filtered = state.customWaves.filter((e) => e.service !== serviceId);
    const nextNames = [...state.customWaveNames];
    if (targetWaveName) {
      if (!nextNames.includes(targetWaveName)) nextNames.push(targetWaveName);
      const maxOrder = filtered
        .filter((e) => e.wave === targetWaveName)
        .reduce((m, e) => Math.max(m, e.order), 0);
      filtered.push({
        wave: targetWaveName,
        order: maxOrder + 1,
        service: serviceId,
        plannedDate: '',
        notes: '',
      });
    }
    const customState = deriveCustomPlanState(
      filtered,
      nextNames,
      state.topology,
      state.planStrategy
    );
    set({ customWaves: filtered, ...customState });
  },

  updateCustomWaveEntryMeta: (serviceId, patch) => {
    const state = get();
    const nextEntries = state.customWaves.map((e) =>
      e.service === serviceId ? { ...e, ...patch } : e
    );
    const customState = deriveCustomPlanState(
      nextEntries,
      state.customWaveNames,
      state.topology,
      state.planStrategy
    );
    set({ customWaves: nextEntries, ...customState });
  },

  exportCustomPlanWorkbook: () => {
    const state = get();
    // Always use realStatuses for Services sheet so simulation changes never leak into real Excel status
    const realNodes = state.realParsed.nodes.map((n) => ({
      ...n,
      status: state.realStatuses[n.id] ?? n.status,
      note: state.notes[n.id] ?? n.note,
    }));
    const bytes = buildWorkbookBytes({
      nodes: realNodes,
      edges: state.realParsed.edges,
      customWaves: state.customWaves,
      changeLog: state.changeLog,
    });
    const baseName = state.dataSource.fileName
      .replace(/\.(xlsx|xls|csv|txt)$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-');
    return {
      bytes,
      filename: `${baseName || 'migration'}-with-plan-${Date.now()}.xlsx`,
    };
  },

  startPlayPlan: () => {
    const state = get();
    const activeWaves = state.planMode === 'custom' ? state.customWaveObjects : state.waves;
    if (activeWaves.length === 0) return;
    const step = 0;
    const visuals = computePlayPlanVisuals(state, step);
    set({
      playPlanActive: true,
      playPlanPlaying: true,
      playPlanWaveStep: step,
      highlightedWaveId: null,
      showWaveOutlines: true,
      ...visuals,
    });
  },

  stopPlayPlan: () =>
    set({
      playPlanActive: false,
      playPlanPlaying: false,
      playPlanWaveStep: 0,
      playPlanStatusOverrides: null,
      playPlanLayoutPositions: null,
      highlightedWaveId: null,
    }),

  setPlayPlanPlaying: (playing) => set({ playPlanPlaying: playing }),

  setPlayPlanStep: (step) => {
    const state = get();
    const activeWaves = state.planMode === 'custom' ? state.customWaveObjects : state.waves;
    const clamped = Math.max(0, Math.min(activeWaves.length, step));
    const visuals = computePlayPlanVisuals(state, clamped);
    const activeWave = clamped > 0 ? activeWaves.find((w) => w.index === clamped) : null;
    set({
      playPlanActive: true,
      playPlanWaveStep: clamped,
      highlightedWaveId: activeWave?.id ?? null,
      ...visuals,
    });
  },

  toggleChecklistItem: (serviceId, itemId) =>
    set((s) => {
      const current = s.checkedChecklistItems[serviceId] ?? [];
      const exists = current.includes(itemId);
      const nextList = exists
        ? current.filter((x) => x !== itemId)
        : [...current, itemId];
      return {
        checkedChecklistItems: {
          ...s.checkedChecklistItems,
          [serviceId]: nextList,
        },
      };
    }),

  updateChecklistTemplate: (config) => {
    saveChecklistTemplate(config);
    set({ checklistTemplate: config });
  },

  resetChecklistTemplate: () => {
    saveChecklistTemplate(DEFAULT_CHECKLIST_TEMPLATE);
    set({ checklistTemplate: DEFAULT_CHECKLIST_TEMPLATE });
  },

  setImpactPreviewNode: (nodeId) => set({ impactPreviewNodeId: nodeId }),

  setFilters: (patch) =>
    set((s) => ({
      filters: { ...s.filters, ...patch },
    })),

  resetFilters: () => {
    const maxNodeCount = Math.max(10, ...get().topology.nodes.map((n) => n.nodeCount));
    set({
      filters: {
        ...DEFAULT_FILTERS,
        nodeCountRange: [1, maxNodeCount],
      },
    });
  },

  flyToNode: (id, zoom = 1.15) => {
    const pos = get().layout.positions[id];
    if (pos) {
      set({
        selectedNodeId: id,
        cameraTarget: { x: pos.x, y: pos.y, zoom, ts: Date.now() },
      });
    }
  },

  flyToPosition: (x, y, zoom) => set({ cameraTarget: { x, y, zoom, ts: Date.now() } }),
  setCurrentCamera: (cam) => set({ currentCamera: cam }),

  setDockOpen: (open, tab) =>
    set((s) => ({
      dockOpen: open,
      dockTab: tab ?? s.dockTab,
    })),

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setImportModalOpen: (open) => set({ importModalOpen: open }),
  setTourOpen: (open) => {
    if (!open && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('sc-tour-done', '1');
    }
    set({ tourOpen: open });
  },
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  setVerifyDataOpen: (open) => set({ verifyDataOpen: open }),
  dismissSimHint: () => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('sc-sim-hint-done', '1');
    }
    set({ simHintDismissed: true });
  },
  showToast: (message, tone = 'info') =>
    set({ actionToast: { id: Date.now(), message, tone } }),
  dismissToast: () => set({ actionToast: null }),
}));
