import { describe, expect, it } from 'vitest';
import { DEFAULT_CHECKLIST_TEMPLATE } from '../config/checklistTemplate';
import { buildTopologyGraph } from '../engine/graphBuilder';
import {
  formatChecklistMarkdown,
  generateServiceImpactChecklist,
} from '../engine/impactChecklist';
import { parseServiceInput } from '../engine/parser';
import { useConstellationStore } from '../store/useConstellationStore';

const SAMPLE = `
part 1: STATES OF MIGRATION
svc_gateway: [outbound:{svc_checkout}]
svc_legacy_cron: [outbound:{svc_checkout}]
svc_checkout: [inbound:{svc_gateway, svc_legacy_cron}, outbound:{svc_pay, db_orders}]
svc_billing: [outbound:{db_orders}]
svc_pay: [inbound:{svc_checkout}]
db_orders: [inbound:{svc_checkout, svc_billing}]

part 2: NODES CONNECTED TO EACH SERVICE / DATABASE
svc_gateway: 2 nodes
svc_legacy_cron: 1 nodes
svc_checkout: 6 nodes
svc_billing: 2 nodes
svc_pay: 2 nodes
db_orders: 3 nodes
`;

describe('Migration impact & change checklist (Phase 6)', () => {
  it('generates WHAT/WHERE items for callers, stays-on-ec2 cross-env, dependencies, replicas=nodeCount, and shared DBs', () => {
    const parsed = parseServiceInput(SAMPLE, {
      statusOverrides: { svc_legacy_cron: 'stays-on-ec2', svc_pay: 'eks' },
    });
    const built = buildTopologyGraph(parsed);
    const statusMap = Object.fromEntries(built.nodes.map((n) => [n.id, n.status]));
    const checkout = built.nodeMap['svc_checkout'];

    const checklist = generateServiceImpactChecklist(
      checkout,
      built,
      DEFAULT_CHECKLIST_TEMPLATE,
      statusMap
    );

    expect(checklist.callerIds).toEqual(['svc_gateway', 'svc_legacy_cron']);
    expect(checklist.dependencyIds).toEqual(['db_orders', 'svc_pay']);
    expect(checklist.sharedDbPeerIds).toEqual(['svc_billing']);

    const callerLegacy = checklist.sections
      .find((s) => s.id === 'callers')!
      .items.find((i) => i.relatedNodeId === 'svc_legacy_cron')!;
    expect(callerLegacy.detail).toContain('STAYS ON EC2');

    const dbDep = checklist.sections
      .find((s) => s.id === 'dependencies')!
      .items.find((i) => i.relatedNodeId === 'db_orders')!;
    expect(dbDep.detail).toContain('DB firewall/Security Group');
    expect(dbDep.detail).toContain('6 pods');

    const platManifests = checklist.sections
      .find((s) => s.id === 'platform')!
      .items.find((i) => i.id === 'plat-plat-manifests')!;
    expect(platManifests.detail).toContain('replicas=6');

    const sharedDb = checklist.sections.find((s) => s.id === 'shared-dbs')!.items[0];
    expect(sharedDb.detail).toContain('db_orders');
    expect(sharedDb.detail).toContain('svc_billing');

    const md = formatChecklistMarkdown(checklist, ['caller-svc_gateway']);
    expect(md).toContain('[x] **Update svc_gateway');
    expect(md).toContain('[ ] **Update svc_legacy_cron');
    expect(md).toContain('replicas = `6`');
  });

  it('respects direction flip and custom template persistence in store', () => {
    const store = useConstellationStore.getState();
    store.loadDataset(SAMPLE, { directionConvention: 'flipped' });

    const flippedTopo = useConstellationStore.getState().topology;
    const checkout = flippedTopo.nodeMap['svc_checkout'];
    const statusMap = useConstellationStore.getState().realStatuses;

    // When flipped, inbound/outbound directions invert
    const flippedChecklist = generateServiceImpactChecklist(
      checkout,
      flippedTopo,
      DEFAULT_CHECKLIST_TEMPLATE,
      statusMap
    );
    expect(flippedChecklist.callerIds).toContain('db_orders');
    expect(flippedChecklist.dependencyIds).toContain('svc_gateway');

    // Template edit + item toggle
    useConstellationStore.getState().updateChecklistTemplate({
      ...DEFAULT_CHECKLIST_TEMPLATE,
      platformItems: [
        ...DEFAULT_CHECKLIST_TEMPLATE.platformItems,
        {
          id: 'custom-mesh',
          label: 'Configure Istio VirtualService for {service}',
          detail: 'Bind {replicas} pods to service mesh.',
          enabled: true,
        },
      ],
    });
    const updatedTpl = useConstellationStore.getState().checklistTemplate;
    expect(updatedTpl.platformItems.some((i) => i.id === 'custom-mesh')).toBe(true);

    useConstellationStore.getState().toggleChecklistItem('svc_checkout', 'caller-db_orders');
    expect(useConstellationStore.getState().checkedChecklistItems['svc_checkout']).toContain(
      'caller-db_orders'
    );
    useConstellationStore.getState().resetChecklistTemplate();
  });
});
