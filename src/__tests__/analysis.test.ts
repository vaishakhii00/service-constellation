import { describe, expect, it } from 'vitest';
import { parseServiceInput } from '../engine/parser';
import { buildTopologyGraph } from '../engine/graphBuilder';
import { computeAnalysisSummary } from '../engine/analysis';
import { computeBlastRadius } from '../engine/blastRadius';
import { computeCrossEnvWarnings, generateMigrationWaves } from '../engine/wavePlanner';
import { traceShortestPath } from '../engine/pathTracer';
import { SAMPLE_RAW_TEXT, SAMPLE_STATUS_SEEDS } from '../data/sampleDataset';

describe('topology analysis, blast radius, waves, and shortest path', () => {
  it('detects circular dependencies (SCC), orphans, shared DBs, and top centrality', () => {
    const parsed = parseServiceInput(SAMPLE_RAW_TEXT, { statusOverrides: SAMPLE_STATUS_SEEDS });
    const built = buildTopologyGraph(parsed, 'prefix');
    const summary = computeAnalysisSummary(built.graph, built.nodes, built.cycles);

    // 3-node payment cycle
    expect(summary.cycles.length).toBeGreaterThanOrEqual(1);
    const flatCycleNodes = summary.cycles.flat();
    expect(flatCycleNodes).toContain('svc_pay_reconciler');
    expect(flatCycleNodes).toContain('svc_pay_ledger_sync');
    expect(flatCycleNodes).toContain('svc_pay_audit');

    // Orphans
    expect(summary.orphans).toContain('svc_legacy_cron');
    expect(summary.orphans).toContain('svc_unused_bridge');

    // Shared DBs
    expect(summary.sharedDatabases.some((d) => d.id === 'db_orders')).toBe(true);
    expect(summary.sharedDatabases.some((d) => d.id === 'db_events')).toBe(true);

    // Top 10 centrality
    expect(summary.topCentrality).toHaveLength(10);
  });

  it('computes hop-by-hop upstream blast radius correctly', () => {
    const raw = `
part 1: STATES OF MIGRATION
svc_web: [inbound:{}, outbound:{svc_api}]
svc_mobile: [inbound:{}, outbound:{svc_api}]
svc_api: [inbound:{svc_web, svc_mobile}, outbound:{db_core}]
db_core: [inbound:{svc_api}, outbound:{}]

part 2: NODES CONNECTED TO EACH SERVICE / DATABASE
svc_web: 2 nodes
svc_mobile: 3 nodes
svc_api: 4 nodes
db_core: 1 node
`;
    const built = buildTopologyGraph(parseServiceInput(raw));
    const blast = computeBlastRadius(built.graph, 'db_core');

    expect(blast.hopMap['db_core']).toBe(0);
    expect(blast.hopMap['svc_api']).toBe(1);
    expect(blast.hopMap['svc_web']).toBe(2);
    expect(blast.hopMap['svc_mobile']).toBe(2);
    expect(blast.waves).toHaveLength(2);
    expect(blast.impactedServices).toBe(3);
    expect(blast.impactedInstances).toBe(9);
  });

  it('generates migration waves excluding DBs and stays-on-ec2 by default while keeping SCCs together', () => {
    const raw = `
part 1: STATES OF MIGRATION
svc_edge: [inbound:{}, outbound:{svc_a}]
svc_a: [inbound:{svc_edge, svc_b}, outbound:{svc_b, db_leaf}]
svc_b: [inbound:{svc_a}, outbound:{svc_a}]
svc_locked: [inbound:{}, outbound:{}]
db_leaf: [inbound:{svc_a}, outbound:{}]
`;
    const built = buildTopologyGraph(
      parseServiceInput(raw, { statusOverrides: { svc_locked: 'stays-on-ec2' } })
    );
    const waves = generateMigrationWaves(built.graph, built.nodes);

    const allWaveNodes = waves.flatMap((w) => w.nodeIds);
    expect(allWaveNodes).not.toContain('db_leaf');
    expect(allWaveNodes).not.toContain('svc_locked');

    expect(waves.length).toBe(2);
    // Wave 1: circular pair kept together
    expect(waves[0].nodeIds).toContain('svc_a');
    expect(waves[0].nodeIds).toContain('svc_b');
    expect(waves[0].containsCycle).toBe(true);
    // Wave 2: edge caller last
    expect(waves[1].nodeIds).toContain('svc_edge');
  });

  it('traces shortest dependency path and detects cross-environment warnings', () => {
    const built = buildTopologyGraph(
      parseServiceInput(SAMPLE_RAW_TEXT, { statusOverrides: SAMPLE_STATUS_SEEDS })
    );
    const path = traceShortestPath(built.graph, 'svc_edge_cdn', 'db_sessions');
    expect(path.found).toBe(true);
    expect(path.directed).toBe(true);
    expect(path.nodeIds[0]).toBe('svc_edge_cdn');
    expect(path.nodeIds[path.nodeIds.length - 1]).toBe('db_sessions');
    expect(path.hops).toBeGreaterThanOrEqual(2);

    const statusLookup: Record<string, 'ec2' | 'in-progress' | 'eks' | 'stays-on-ec2'> = {};
    for (const n of built.nodes) statusLookup[n.id] = n.status;
    // Moving svc_ord_api from EC2 to EKS while svc_edge_graphql (EC2) calls it triggers a warning
    statusLookup['svc_ord_api'] = 'eks';
    const crossWarnings = computeCrossEnvWarnings(built.edges, statusLookup, 'svc_ord_api');
    expect(crossWarnings.length).toBeGreaterThan(0);
  });
});
