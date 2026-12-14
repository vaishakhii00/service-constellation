import { describe, expect, it } from 'vitest';
import { parseExcelWorkbook } from '../engine/excelSync';
import { buildTopologyGraph } from '../engine/graphBuilder';
import { parseServiceInput } from '../engine/parser';
import {
  computeMigrationSuggestions,
  generateMigrationWaves,
  validateCustomWaves,
} from '../engine/wavePlanner';
import { useConstellationStore } from '../store/useConstellationStore';

const CHAIN_RAW = `
part 1: STATES OF MIGRATION
svc_edge: [outbound:{svc_mid}]
svc_mid: [inbound:{svc_edge}, outbound:{svc_leaf, db_shared}]
svc_leaf: [inbound:{svc_mid, svc_other}, outbound:{db_shared}]
svc_other: [outbound:{db_shared}]
svc_legacy: [inbound:{svc_edge}]
db_shared: [inbound:{svc_mid, svc_leaf, svc_other}]

part 2: NODES CONNECTED TO EACH SERVICE / DATABASE
svc_edge: 2 nodes
svc_mid: 3 nodes
svc_leaf: 2 nodes
svc_other: 2 nodes
svc_legacy: 1 nodes
db_shared: 2 nodes
`;

describe('Migration suggestions engine (Phase 4)', () => {
  it('picks leaf service first under dependencies-first and excludes DBs & stays-on-ec2', () => {
    const parsed = parseServiceInput(CHAIN_RAW, {
      statusOverrides: {
        svc_legacy: 'stays-on-ec2',
      },
    });
    const built = buildTopologyGraph(parsed);
    const waves = generateMigrationWaves(built.graph, built.nodes, 'dependencies-first');
    const bundle = computeMigrationSuggestions(
      built.graph,
      built.nodes,
      waves,
      'dependencies-first'
    );

    const ids = bundle.suggestions.map((s) => s.nodeId);
    expect(ids).not.toContain('db_shared');
    expect(ids).not.toContain('svc_legacy');

    expect(bundle.nextBest).not.toBeNull();
    // svc_leaf and svc_other have 0 unmigrated service dependencies
    expect(['svc_leaf', 'svc_other']).toContain(bundle.nextBest!.nodeId);
    expect(bundle.nextBest!.sharedDbs).toContain('db_shared');
    expect(bundle.suggestionMap['svc_edge'].unreadyBlockers).toContain('svc_mid');
    expect(bundle.suggestionMap['svc_edge'].reason).toContain('Wait for');
  });

  it('prioritizes edge callers first under callers-first strategy', () => {
    const parsed = parseServiceInput(CHAIN_RAW, {
      statusOverrides: {
        svc_legacy: 'stays-on-ec2',
      },
    });
    const built = buildTopologyGraph(parsed);
    const waves = generateMigrationWaves(built.graph, built.nodes, 'callers-first');
    const bundle = computeMigrationSuggestions(
      built.graph,
      built.nodes,
      waves,
      'callers-first'
    );

    expect(['svc_edge', 'svc_other']).toContain(bundle.nextBest!.nodeId);
    expect(bundle.suggestionMap['svc_leaf'].unreadyBlockers).toContain('svc_mid');
  });

  it('visual Play Plan stepper never alters realStatuses or simulatedStatuses', () => {
    const store = useConstellationStore.getState();
    store.loadDataset(CHAIN_RAW, {
      statusSeeds: { svc_legacy: 'stays-on-ec2' },
    });

    const beforeReal = { ...useConstellationStore.getState().realStatuses };
    useConstellationStore.getState().startPlayPlan();
    useConstellationStore.getState().setPlayPlanStep(1);

    const midState = useConstellationStore.getState();
    expect(midState.playPlanActive).toBe(true);
    expect(midState.playPlanWaveStep).toBe(1);
    expect(midState.realStatuses).toEqual(beforeReal);
    expect(Object.keys(midState.simulatedStatuses)).toHaveLength(0);

    // Database toggle allows explicitly including DB in plan
    useConstellationStore.getState().toggleDatabaseInPlan('db_shared');
    const afterDbToggle = useConstellationStore.getState();
    expect(afterDbToggle.suggestionMap['db_shared']).toBeDefined();
    useConstellationStore.getState().stopPlayPlan();
    expect(useConstellationStore.getState().playPlanActive).toBe(false);
  });
});

describe('Custom waves / My Plan validation & export (Phase 5)', () => {
  it('flags dependency contradictions, stays-on-ec2 assignment, un-included DBs, and unassigned services', () => {
    const parsed = parseServiceInput(CHAIN_RAW, {
      statusOverrides: { svc_legacy: 'stays-on-ec2' },
    });
    const built = buildTopologyGraph(parsed);

    const warnings = validateCustomWaves(
      [
        { wave: 'Wave 1', order: 1, service: 'svc_edge' }, // depends on svc_mid in Wave 2 -> violation!
        { wave: 'Wave 1', order: 2, service: 'svc_legacy' }, // stays-on-ec2 -> violation!
        { wave: 'Wave 1', order: 3, service: 'db_shared' }, // DB not included in plan -> warning!
        { wave: 'Wave 2', order: 1, service: 'svc_mid' },
        // svc_leaf and svc_other unassigned -> warning!
      ],
      ['Wave 1', 'Wave 2'],
      built.graph,
      built.nodes,
      'dependencies-first'
    );

    const msgs = warnings.map((w) => w.message).join('\n');
    expect(msgs).toContain('"svc_edge" is in Wave 1');
    expect(msgs).toContain('depends on "svc_mid" in Wave 2');
    expect(msgs).toContain('"svc_legacy" stays on EC2');
    expect(msgs).toContain('Database "db_shared"');
    expect(msgs).toContain('"svc_other" is still on EC2 and is in no wave');
  });

  it('exports custom Waves to an xlsx copy without leaking simulated statuses into real Services sheet', () => {
    const store = useConstellationStore.getState();
    store.loadDataset(CHAIN_RAW, {
      statusSeeds: { svc_legacy: 'stays-on-ec2' },
    });

    // Simulate moving svc_leaf -> EKS temporarily
    useConstellationStore.getState().toggleSimulationMode();
    useConstellationStore.getState().simulateStatusChange('svc_leaf', 'eks');

    // Create custom plan and move a wave
    useConstellationStore.getState().addCustomWave('Sprint A');
    useConstellationStore.getState().assignServiceToCustomWave('svc_leaf', 'Sprint A');
    useConstellationStore.getState().assignServiceToCustomWave('svc_mid', 'Sprint A');

    const { bytes, filename } = useConstellationStore.getState().exportCustomPlanWorkbook();
    expect(filename).toContain('-with-plan-');

    const roundtrip = parseExcelWorkbook(new Uint8Array(bytes));
    expect(roundtrip.customWaves?.map((w) => `${w.wave}:${w.service}`)).toEqual([
      'Sprint A:svc_leaf',
      'Sprint A:svc_mid',
    ]);
    // svc_leaf real status must remain 'ec2' in the exported workbook!
    const leafNode = roundtrip.nodes.find((n) => n.id === 'svc_leaf');
    expect(leafNode?.status).toBe('ec2');
  });
});

