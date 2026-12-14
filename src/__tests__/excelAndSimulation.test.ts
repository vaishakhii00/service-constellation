import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { isEksZone } from '../canvas/textures';
import {
  buildWorkbookBytes,
  createSampleWorkbookBytes,
  parseExcelWorkbook,
} from '../engine/excelSync';
import { computeClusterBubblesLayout } from '../layouts/clusterBubbles';
import { useConstellationStore } from '../store/useConstellationStore';

describe('Excel source of truth & Simulation Mode safety', () => {
  it('generates and parses the 4-sheet Excel template (Services, Dependencies, Waves, Change Log)', () => {
    const bytes = createSampleWorkbookBytes();
    const parsed = parseExcelWorkbook(bytes.buffer as ArrayBuffer);

    expect(parsed.stats.totalServices).toBeGreaterThanOrEqual(55);
    expect(parsed.stats.totalDatabases).toBe(12);
    expect(parsed.edges.length).toBeGreaterThan(70);
    expect(parsed.customWaves?.length).toBe(3);

    const locked = parsed.nodes.find((n) => n.id === 'svc_pay_gateway');
    expect(locked?.status).toBe('stays-on-ec2');
    expect(locked?.staysOnEc2).toBe(true);
  });

  it('respects explicit caller -> callee columns and flipDirection in Dependencies sheet', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { service: 'svc_web', type: 'service', nodes: 2, status: 'EC2', stays_on_ec2: 'N' },
        { service: 'db_main', type: 'db', nodes: 1, status: 'EC2', stays_on_ec2: 'N' },
      ]),
      'Services'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([{ caller: 'svc_web', callee: 'db_main' }]),
      'Dependencies'
    );
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));

    const standard = parseExcelWorkbook(bytes, { flipDirection: false });
    expect(standard.edges[0].source).toBe('svc_web');
    expect(standard.edges[0].target).toBe('db_main');

    const flipped = parseExcelWorkbook(bytes, { flipDirection: true });
    expect(flipped.edges[0].source).toBe('db_main');
    expect(flipped.edges[0].target).toBe('svc_web');
  });

  it('keeps real state read-only during Simulation Mode and discards changes on exit', () => {
    const store = useConstellationStore.getState();
    const origStatus = store.realStatuses['svc_ord_api'];
    expect(origStatus).toBe('ec2');

    // Attempt simulation change while Read-Only -> must be ignored
    store.simulateStatusChange('svc_ord_api', 'eks');
    expect(useConstellationStore.getState().topology.nodeMap['svc_ord_api'].status).toBe('ec2');

    // Enter Simulation Mode -> temporary overlay updates topology without mutating realStatuses
    store.toggleSimulationMode();
    expect(useConstellationStore.getState().simulationMode).toBe(true);
    store.simulateStatusChange('svc_ord_api', 'eks');
    expect(useConstellationStore.getState().topology.nodeMap['svc_ord_api'].status).toBe('eks');
    expect(useConstellationStore.getState().realStatuses['svc_ord_api']).toBe('ec2');

    // Locked Stays-on-EC2 cannot be migrated even in Simulation Mode
    store.simulateStatusChange('svc_pay_gateway', 'eks');
    expect(useConstellationStore.getState().topology.nodeMap['svc_pay_gateway'].status).toBe(
      'stays-on-ec2'
    );

    // Undo / Redo works cleanly
    store.undoSimulation();
    expect(useConstellationStore.getState().topology.nodeMap['svc_ord_api'].status).toBe('ec2');
    store.redoSimulation();
    expect(useConstellationStore.getState().topology.nodeMap['svc_ord_api'].status).toBe('eks');

    // Exit Simulation Mode -> discards temporary changes cleanly
    store.toggleSimulationMode();
    expect(useConstellationStore.getState().simulationMode).toBe(false);
    expect(useConstellationStore.getState().topology.nodeMap['svc_ord_api'].status).toBe('ec2');
  });

  it('records actual migration into a new workbook copy + backup with a Change Log entry', () => {
    const store = useConstellationStore.getState();
    const { updatedBytes, backupBytes } = store.recordActualMigration(
      'svc_ord_cart',
      'eks',
      'Prod cutover complete'
    );

    const backupParsed = parseExcelWorkbook(backupBytes.buffer as ArrayBuffer);
    const updatedParsed = parseExcelWorkbook(updatedBytes.buffer as ArrayBuffer);

    expect(backupParsed.nodes.find((n) => n.id === 'svc_ord_cart')?.status).toBe('ec2');
    expect(updatedParsed.nodes.find((n) => n.id === 'svc_ord_cart')?.status).toBe('eks');
    expect(updatedParsed.changeLog?.length).toBeGreaterThanOrEqual(1);
    expect(updatedParsed.changeLog?.[0].service).toBe('svc_ord_cart');
    expect(updatedParsed.changeLog?.[0].newStatus).toBe('eks');
    expect(updatedParsed.changeLog?.[0].note).toBe('Prod cutover complete');
    // Restore original status in test state cleanly
    const bytes = buildWorkbookBytes({
      nodes: backupParsed.nodes,
      edges: backupParsed.edges,
    });
    expect(bytes.byteLength).toBeGreaterThan(0);
  });

  it('tracks simMoveOrder, refuses Stays-on-EC2 moves, applies batch waves, and guards accidental exit', () => {
    const store = useConstellationStore.getState();
    store.resetSimulation();
    if (!useConstellationStore.getState().simulationMode) {
      store.toggleSimulationMode();
    }

    // Attempt moving a Stays-on-EC2 service -> refused with explicit notice
    useConstellationStore.getState().simulateStatusChange('svc_pay_gateway', 'eks');
    expect(useConstellationStore.getState().simNotice).toContain('stays on EC2 permanently');
    expect(useConstellationStore.getState().simulatedStatuses['svc_pay_gateway']).toBeUndefined();

    // Move two EC2 services and confirm move order & live realStatuses safety
    useConstellationStore.getState().simulateStatusChange('svc_ord_api', 'eks');
    useConstellationStore.getState().simulateStatusChange('svc_ord_validator', 'eks');
    expect(useConstellationStore.getState().simMoveOrder).toEqual([
      'svc_ord_api',
      'svc_ord_validator',
    ]);
    expect(useConstellationStore.getState().realStatuses['svc_ord_api']).toBe('ec2');

    // forceDiscard = false must keep simulation active when moves > 0
    useConstellationStore.getState().toggleSimulationMode(false);
    expect(useConstellationStore.getState().simulationMode).toBe(true);

    // Batch wave simulation & whole plan simulation (excluding stays-on-ec2)
    const wave1 = useConstellationStore.getState().waves[0];
    useConstellationStore.getState().simulateWave(wave1.nodeIds, 'Wave 1');
    for (const id of wave1.nodeIds) {
      expect(useConstellationStore.getState().topology.nodeMap[id].status).toBe('eks');
    }
    expect(useConstellationStore.getState().topology.nodeMap['svc_pay_gateway'].status).toBe(
      'stays-on-ec2'
    );

    useConstellationStore.getState().simulateWholePlan();
    expect(useConstellationStore.getState().nextBestSuggestion).toBeNull();

    // Undo whole plan -> restores Wave 1 state cleanly, then force exit resets cleanly
    useConstellationStore.getState().undoSimulation();
    expect(useConstellationStore.getState().nextBestSuggestion).not.toBeNull();
    useConstellationStore.getState().toggleSimulationMode(true);
    expect(useConstellationStore.getState().simulationMode).toBe(false);
    expect(useConstellationStore.getState().simMoveOrder).toEqual([]);
  });

  it('computes two-zone Cluster Bubbles layout with EC2 left, EKS right, and blended weighted ribbons', () => {
    const state = useConstellationStore.getState();
    const res = computeClusterBubblesLayout(
      state.topology.nodes,
      state.topology.edges,
      state.topology.communities
    );

    expect(res.hulls.length).toBeGreaterThanOrEqual(2);
    expect(res.ribbons.length).toBeGreaterThan(0);

    for (const n of state.topology.nodes) {
      const pos = res.positions[n.id];
      expect(pos).toBeDefined();
      if (isEksZone(n.status)) {
        expect(pos.x).toBeGreaterThan(0);
      } else {
        expect(pos.x).toBeLessThan(0);
      }
    }

    for (const r of res.ribbons) {
      expect(r.weight).toBeGreaterThan(0);
      expect(r.sourceColor).toMatch(/^#/);
      expect(r.targetColor).toMatch(/^#/);
    }
  });

  it('supports batch simulation moves, stays-on-ec2 block, move reorder/remove, scenarios, and Real|Simulated comparison', () => {
    const s = useConstellationStore.getState();
    s.resetSimulation();
    if (s.simulationMode) s.toggleSimulationMode(true);

    const ec2Services = s.topology.nodes
      .filter((n) => n.kind === 'service' && s.realStatuses[n.id] === 'ec2')
      .slice(0, 3)
      .map((n) => n.id);
    const staysNode = s.topology.nodes.find((n) => s.realStatuses[n.id] === 'stays-on-ec2');
    expect(ec2Services.length).toBeGreaterThanOrEqual(2);
    expect(staysNode).toBeDefined();

    // Batch move including one stays-on-ec2 node -> blocks locked node, moves eligible services
    useConstellationStore.getState().simulateBatchMove([...ec2Services, staysNode!.id], 'eks');

    let after = useConstellationStore.getState();
    expect(after.simulationMode).toBe(true);
    expect(after.simNotice).toContain(staysNode!.id);
    expect(after.simMoveOrder.slice(0, ec2Services.length)).toEqual(ec2Services);
    expect(after.realStatuses[ec2Services[0]]).toBe('ec2');
    expect(after.topology.nodeMap[ec2Services[0]].status).toBe('eks');
    expect(after.topology.nodeMap[staysNode!.id].status).toBe('stays-on-ec2');

    // Reorder & remove
    after.reorderSimMove(0, 1);
    after = useConstellationStore.getState();
    expect(after.simMoveOrder[0]).toBe(ec2Services[1]);
    expect(after.simMoveOrder[1]).toBe(ec2Services[0]);

    // Real | Simulated toggle preserves overlay while switching comparison view
    after.setComparisonView('real');
    expect(useConstellationStore.getState().comparisonView).toBe('real');
    expect(useConstellationStore.getState().simMoveOrder.length).toBe(ec2Services.length);
    after.setComparisonView('simulated');

    // Save scenario -> reset -> load scenario -> check exact restoration
    const saved = useConstellationStore.getState().saveScenario('Wave Alpha');
    expect(saved.name).toBe('Wave Alpha');
    useConstellationStore.getState().resetSimulation();
    expect(useConstellationStore.getState().simMoveOrder).toEqual([]);

    useConstellationStore.getState().loadScenario(saved.id);
    expect(useConstellationStore.getState().simMoveOrder).toEqual([
      ec2Services[1],
      ec2Services[0],
      ...ec2Services.slice(2),
    ]);

    // Import JSON scenario and load it
    const json = JSON.stringify({
      name: 'Imported Ordering',
      createdAt: '2026-01-01T00:00:00Z',
      statuses: { [ec2Services[0]]: 'eks' },
      order: [ec2Services[0]],
    });
    const imported = useConstellationStore.getState().importScenarioFromJson(json);
    expect(imported).not.toBeNull();
    useConstellationStore.getState().loadScenario(imported!.id);
    expect(useConstellationStore.getState().simMoveOrder).toEqual([ec2Services[0]]);

    // Remove individual move
    useConstellationStore.getState().removeSimMove(ec2Services[0]);
    expect(useConstellationStore.getState().simMoveOrder).toEqual([]);

    // Pinning and reset layout
    useConstellationStore.getState().setPinnedPosition(ec2Services[0], { x: -120, y: 80 });
    expect(useConstellationStore.getState().pinnedPositions[ec2Services[0]]).toEqual({
      x: -120,
      y: 80,
    });
    useConstellationStore.getState().resetLayoutPositions();
    expect(useConstellationStore.getState().pinnedPositions).toEqual({});

    useConstellationStore.getState().toggleSimulationMode(true);
  });
});
