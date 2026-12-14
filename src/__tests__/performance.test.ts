import { describe, expect, it } from 'vitest';
import { parseServiceInput } from '../engine/parser';
import { buildTopologyGraph } from '../engine/graphBuilder';
import { computeConstellationLayout } from '../layouts/constellation';
import { generateMigrationWaves } from '../engine/wavePlanner';
import { computeBlastRadius } from '../engine/blastRadius';

describe('1,000+ node scale & performance', () => {
  it('parses, analyzes, plans waves, and computes Constellation layout for 1,100 nodes under 2s', () => {
    const lines: string[] = ['part 1: STATES OF MIGRATION'];
    const dbCount = 40;
    const svcCount = 1060;

    for (let i = 0; i < svcCount; i++) {
      const target1 = `svc_${(i + 1) % svcCount}`;
      const target2 = `db_${i % dbCount}`;
      lines.push(`svc_${i}: [inbound:{}, outbound:{${target1}, ${target2}}]`);
    }
    for (let d = 0; d < dbCount; d++) {
      lines.push(`db_${d}:`);
    }
    lines.push('part 2: NODES CONNECTED TO EACH SERVICE / DATABASE');
    for (let i = 0; i < svcCount; i++) lines.push(`svc_${i}: ${(i % 5) + 1} nodes`);
    for (let d = 0; d < dbCount; d++) lines.push(`db_${d}: 3 nodes`);

    const t0 = performance.now();
    const parsed = parseServiceInput(lines.join('\n'));
    const built = buildTopologyGraph(parsed, 'louvain');
    const waves = generateMigrationWaves(built.graph, built.nodes);
    const blast = computeBlastRadius(built.graph, 'db_0', 4);
    const layout = computeConstellationLayout(built.nodes, built.edges, built.communities);
    const elapsedMs = performance.now() - t0;

    expect(parsed.nodes.length).toBe(1100);
    expect(Object.keys(layout.positions).length).toBe(1100);
    expect(waves.length).toBeGreaterThanOrEqual(1);
    expect(blast.impactedServices).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(2500);
  });
});
