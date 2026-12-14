import { describe, expect, it } from 'vitest';
import { parseServiceInput } from '../engine/parser';
import { SAMPLE_RAW_TEXT, SAMPLE_STATUS_SEEDS } from '../data/sampleDataset';

describe('parseServiceInput', () => {
  it('parses malformed raw syntax like [inbound]:{...}, stray spaces, and empty entries without crashing', () => {
    const raw = `
part 1:STATES OF MIGRATION
svc1: [inbound:{svc2, svc3, db1}, outbound:{svc5, svc11, db3}]
svc2: [inbound]:{svc1,db2} , outbound:{svc4 , db1}
.
.
svcn:

part 2:NODES CONNECTED TO EACH SERVICE / DATABASE
svc1: 3 nodes
db1: 2 nodes
svc2: bad_count
`;
    const result = parseServiceInput(raw);

    const ids = new Set(result.nodes.map((n) => n.id));
    expect(ids.has('svc1')).toBe(true);
    expect(ids.has('svc2')).toBe(true);
    expect(ids.has('svcn')).toBe(true);
    expect(ids.has('db1')).toBe(true);
    expect(ids.has('db3')).toBe(true);

    const svc1 = result.nodes.find((n) => n.id === 'svc1')!;
    const db1 = result.nodes.find((n) => n.id === 'db1')!;
    const svc2 = result.nodes.find((n) => n.id === 'svc2')!;
    expect(svc1.nodeCount).toBe(3);
    expect(svc1.kind).toBe('service');
    expect(db1.nodeCount).toBe(2);
    expect(db1.kind).toBe('database');
    expect(svc2.nodeCount).toBe(1); // Fallback for malformed count

    // Check merged edges without duplicates (svc2->svc1 appears in svc1.inbound and svc2.outbound? No: svc1.inbound={svc2} means svc2->svc1; svc2.inbound={svc1} means svc1->svc2)
    expect(result.edges.some((e) => e.source === 'svc2' && e.target === 'svc1')).toBe(true);
    expect(result.edges.some((e) => e.source === 'svc1' && e.target === 'svc5')).toBe(true);
    expect(result.edges.some((e) => e.source === 'svc2' && e.target === 'db1')).toBe(true);

    // Should record syntax, empty-entry, and node-count warnings
    expect(result.warnings.some((w) => w.category === 'syntax')).toBe(true);
    expect(result.warnings.some((w) => w.category === 'empty-entry')).toBe(true);
    expect(result.warnings.some((w) => w.category === 'node-count')).toBe(true);
  });

  it('flags directional asymmetry when A lists outbound B but B omits inbound A', () => {
    const raw = `
part 1: STATES OF MIGRATION
svcA: [inbound:{}, outbound:{svcB}]
svcB: [inbound:{}, outbound:{}]
`;
    const result = parseServiceInput(raw);
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0].asymmetric).toBe(true);
    expect(result.edges[0].declaredBy).toBe('source-only');
    expect(result.warnings.some((w) => w.category === 'asymmetry')).toBe(true);
  });

  it('supports configurable database regex classification', () => {
    const raw = `
part 1: STATES OF MIGRATION
pg_orders: [inbound:{svc_api}, outbound:{}]
svc_api: [inbound:{}, outbound:{pg_orders}]
`;
    const result = parseServiceInput(raw, { dbPattern: '^(db|pg_)' });
    const pg = result.nodes.find((n) => n.id === 'pg_orders')!;
    const api = result.nodes.find((n) => n.id === 'svc_api')!;
    expect(pg.kind).toBe('database');
    expect(api.kind).toBe('service');
  });

  it('parses JSON and CSV formats cleanly', () => {
    const jsonInput = JSON.stringify({
      nodes: [
        { id: 'svc_a', nodeCount: 4, status: 'kubernetes' },
        { id: 'db_main', nodeCount: 2, status: 'ec2' },
      ],
      edges: [{ source: 'svc_a', target: 'db_main', weight: 3 }],
    });
    const jsonRes = parseServiceInput(jsonInput);
    expect(jsonRes.nodes).toHaveLength(2);
    expect(jsonRes.edges).toHaveLength(1);
    expect(jsonRes.nodes.find((n) => n.id === 'svc_a')?.status).toBe('eks');
    expect(jsonRes.nodes.find((n) => n.id === 'db_main')?.kind).toBe('database');

    const csvInput = `source,target,weight\nsvc_web,svc_api,2\nsvc_api,db_core,1`;
    const csvRes = parseServiceInput(csvInput);
    expect(csvRes.nodes).toHaveLength(3);
    expect(csvRes.edges).toHaveLength(2);
    expect(csvRes.edges.find((e) => e.source === 'svc_web')?.weight).toBe(2);
  });

  it('parses the generated ~60-service + 12-db sample dataset cleanly', () => {
    const res = parseServiceInput(SAMPLE_RAW_TEXT, { statusOverrides: SAMPLE_STATUS_SEEDS });
    expect(res.stats.totalServices).toBeGreaterThanOrEqual(55);
    expect(res.stats.totalDatabases).toBe(12);
    expect(res.edges.length).toBeGreaterThan(70);
    // Intentional quirks in sample dataset produce helpful warnings
    expect(res.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('flips edge direction when flipDirection is true', () => {
    const raw = `
part 1: STATES OF MIGRATION
svc_a: [inbound:{}, outbound:{svc_b}]
svc_b: [inbound:{svc_a}, outbound:{}]
`;
    const standard = parseServiceInput(raw, { flipDirection: false });
    const flipped = parseServiceInput(raw, { flipDirection: true });

    expect(standard.edges[0].source).toBe('svc_a');
    expect(standard.edges[0].target).toBe('svc_b');
    expect(flipped.edges[0].source).toBe('svc_b');
    expect(flipped.edges[0].target).toBe('svc_a');
  });
});
