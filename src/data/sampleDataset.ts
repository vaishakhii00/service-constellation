import { MigrationStatus } from '../types/graph';

interface SampleNodeSpec {
  id: string;
  outbound: string[];
  nodes: number;
  status: MigrationStatus;
}

const SAMPLE_SPECS: SampleNodeSpec[] = [
  // Edge & Gateway (6 services)
  { id: 'svc_edge_cdn', outbound: ['svc_edge_waf', 'svc_edge_router'], nodes: 6, status: 'eks' },
  { id: 'svc_edge_waf', outbound: ['svc_edge_gateway'], nodes: 4, status: 'eks' },
  { id: 'svc_edge_router', outbound: ['svc_edge_gateway', 'svc_edge_ratelimit'], nodes: 5, status: 'eks' },
  { id: 'svc_edge_ratelimit', outbound: ['db_sessions'], nodes: 4, status: 'eks' },
  { id: 'svc_edge_gateway', outbound: ['svc_auth_verify', 'svc_ord_api', 'svc_inv_catalog', 'svc_pay_checkout', 'svc_notif_prefs'], nodes: 10, status: 'in-progress' },
  { id: 'svc_edge_graphql', outbound: ['svc_ord_api', 'svc_inv_catalog', 'svc_auth_profile'], nodes: 6, status: 'ec2' },

  // Auth & Identity (7 services + 2 DBs)
  { id: 'svc_auth_verify', outbound: ['svc_auth_token', 'db_sessions'], nodes: 8, status: 'eks' },
  { id: 'svc_auth_token', outbound: ['svc_auth_keys', 'db_sessions'], nodes: 5, status: 'eks' },
  { id: 'svc_auth_keys', outbound: [], nodes: 3, status: 'eks' },
  { id: 'svc_auth_login', outbound: ['svc_auth_token', 'svc_auth_mfa', 'db_users', 'svc_notif_dispatcher'], nodes: 6, status: 'in-progress' },
  { id: 'svc_auth_mfa', outbound: ['svc_notif_sms', 'db_users'], nodes: 3, status: 'ec2' },
  { id: 'svc_auth_profile', outbound: ['db_users', 'svc_auth_rbac'], nodes: 4, status: 'ec2' },
  { id: 'svc_auth_rbac', outbound: ['db_users'], nodes: 3, status: 'eks' },

  // Orders & Checkout (9 services + 2 DBs)
  { id: 'svc_ord_api', outbound: ['svc_ord_cart', 'svc_ord_validator', 'svc_ord_history', 'db_orders'], nodes: 8, status: 'ec2' },
  { id: 'svc_ord_cart', outbound: ['db_cart', 'svc_inv_pricing', 'svc_inv_stock'], nodes: 6, status: 'ec2' },
  { id: 'svc_ord_validator', outbound: ['svc_auth_verify', 'svc_inv_stock', 'svc_pay_fraud'], nodes: 4, status: 'ec2' },
  { id: 'svc_ord_saga', outbound: ['svc_pay_charge', 'svc_inv_reserve', 'svc_ful_dispatch', 'db_orders', 'svc_notif_dispatcher'], nodes: 5, status: 'ec2' },
  { id: 'svc_ord_history', outbound: ['db_orders', 'svc_ana_events'], nodes: 4, status: 'in-progress' },
  { id: 'svc_ord_returns', outbound: ['db_orders', 'svc_pay_refund', 'svc_ful_tracker'], nodes: 3, status: 'ec2' },
  { id: 'svc_ord_invoices', outbound: ['db_orders', 'svc_notif_email'], nodes: 3, status: 'eks' },
  { id: 'svc_ord_subscriptions', outbound: ['svc_ord_saga', 'svc_pay_charge', 'db_orders'], nodes: 4, status: 'ec2' },
  { id: 'svc_ord_discounts', outbound: ['svc_inv_pricing', 'db_cart'], nodes: 3, status: 'eks' },

  // Payments & Ledger (9 services + 2 DBs, includes 3-node cycle)
  { id: 'svc_pay_checkout', outbound: ['svc_ord_saga', 'svc_pay_vault', 'svc_pay_fraud'], nodes: 7, status: 'ec2' },
  { id: 'svc_pay_charge', outbound: ['svc_pay_gateway', 'svc_pay_ledger', 'db_payments'], nodes: 6, status: 'ec2' },
  { id: 'svc_pay_gateway', outbound: ['svc_pay_vault', 'svc_ana_events'], nodes: 4, status: 'stays-on-ec2' },
  { id: 'svc_pay_vault', outbound: ['db_payments'], nodes: 4, status: 'eks' },
  { id: 'svc_pay_fraud', outbound: ['svc_ana_features', 'db_payments'], nodes: 5, status: 'in-progress' },
  { id: 'svc_pay_refund', outbound: ['svc_pay_gateway', 'svc_pay_ledger', 'db_payments'], nodes: 3, status: 'ec2' },
  { id: 'svc_pay_ledger', outbound: ['db_ledger', 'svc_pay_reconciler'], nodes: 4, status: 'ec2' },
  // Circular dependency group (derived cycle warning)
  { id: 'svc_pay_reconciler', outbound: ['svc_pay_ledger_sync', 'db_ledger'], nodes: 3, status: 'ec2' },
  { id: 'svc_pay_ledger_sync', outbound: ['svc_pay_audit', 'db_ledger'], nodes: 2, status: 'ec2' },
  { id: 'svc_pay_audit', outbound: ['svc_pay_reconciler', 'svc_ana_events'], nodes: 2, status: 'ec2' },

  // Inventory & Catalog (8 services + 2 DBs)
  { id: 'svc_inv_catalog', outbound: ['db_catalog', 'svc_inv_search', 'svc_inv_media'], nodes: 7, status: 'eks' },
  { id: 'svc_inv_search', outbound: ['db_catalog', 'svc_ana_events'], nodes: 6, status: 'eks' },
  { id: 'svc_inv_media', outbound: ['db_catalog'], nodes: 4, status: 'eks' },
  { id: 'svc_inv_pricing', outbound: ['db_catalog', 'svc_ana_features'], nodes: 4, status: 'in-progress' },
  { id: 'svc_inv_stock', outbound: ['db_inventory', 'svc_ful_warehouse'], nodes: 5, status: 'ec2' },
  { id: 'svc_inv_reserve', outbound: ['db_inventory', 'svc_ana_events'], nodes: 5, status: 'ec2' },
  { id: 'svc_inv_replenish', outbound: ['db_inventory', 'svc_ful_suppliers'], nodes: 2, status: 'ec2' },
  { id: 'svc_inv_categories', outbound: ['db_catalog'], nodes: 2, status: 'eks' },

  // Fulfillment & Shipping (7 services + 1 DB)
  { id: 'svc_ful_dispatch', outbound: ['svc_ful_routing', 'svc_ful_labels', 'db_warehouse', 'svc_notif_dispatcher'], nodes: 5, status: 'ec2' },
  { id: 'svc_ful_routing', outbound: ['svc_ful_carriers', 'db_warehouse'], nodes: 4, status: 'ec2' },
  { id: 'svc_ful_labels', outbound: ['svc_ful_carriers'], nodes: 3, status: 'eks' },
  { id: 'svc_ful_carriers', outbound: ['svc_ana_events'], nodes: 3, status: 'eks' },
  { id: 'svc_ful_tracker', outbound: ['svc_ful_carriers', 'db_warehouse', 'svc_notif_sms'], nodes: 4, status: 'in-progress' },
  { id: 'svc_ful_warehouse', outbound: ['db_warehouse'], nodes: 4, status: 'ec2' },
  { id: 'svc_ful_suppliers', outbound: ['db_warehouse'], nodes: 2, status: 'stays-on-ec2' },

  // Analytics & Telemetry (7 services + 2 DBs)
  { id: 'svc_ana_events', outbound: ['svc_ana_pipeline', 'db_events'], nodes: 12, status: 'eks' },
  { id: 'svc_ana_pipeline', outbound: ['svc_ana_aggregator', 'svc_ana_features', 'db_events'], nodes: 8, status: 'eks' },
  { id: 'svc_ana_aggregator', outbound: ['db_metrics', 'db_events'], nodes: 5, status: 'in-progress' },
  { id: 'svc_ana_features', outbound: ['db_metrics'], nodes: 6, status: 'ec2' },
  { id: 'svc_ana_reporting', outbound: ['db_metrics', 'db_orders'], nodes: 3, status: 'ec2' },
  { id: 'svc_ana_anomaly', outbound: ['db_metrics', 'svc_notif_webhook'], nodes: 3, status: 'eks' },
  { id: 'svc_ana_exporter', outbound: ['db_metrics'], nodes: 2, status: 'eks' },

  // Notifications & Comms (6 services + 1 DB)
  { id: 'svc_notif_dispatcher', outbound: ['svc_notif_email', 'svc_notif_sms', 'svc_notif_push', 'svc_notif_prefs'], nodes: 5, status: 'in-progress' },
  { id: 'svc_notif_email', outbound: ['db_templates', 'svc_ana_events'], nodes: 4, status: 'eks' },
  { id: 'svc_notif_sms', outbound: ['db_templates', 'svc_ana_events'], nodes: 3, status: 'ec2' },
  { id: 'svc_notif_push', outbound: ['db_templates'], nodes: 4, status: 'eks' },
  { id: 'svc_notif_webhook', outbound: ['svc_ana_events'], nodes: 2, status: 'eks' },
  { id: 'svc_notif_prefs', outbound: ['db_templates', 'db_users'], nodes: 3, status: 'ec2' },

  // Orphans (2 legacy services with no connections)
  { id: 'svc_legacy_cron', outbound: [], nodes: 1, status: 'stays-on-ec2' },
  { id: 'svc_unused_bridge', outbound: [], nodes: 1, status: 'ec2' },

  // 12 Databases (gravity wells)
  { id: 'db_users', outbound: [], nodes: 3, status: 'ec2' },
  { id: 'db_sessions', outbound: [], nodes: 4, status: 'eks' },
  { id: 'db_orders', outbound: [], nodes: 5, status: 'ec2' },
  { id: 'db_cart', outbound: [], nodes: 3, status: 'ec2' },
  { id: 'db_payments', outbound: [], nodes: 4, status: 'ec2' },
  { id: 'db_ledger', outbound: [], nodes: 3, status: 'ec2' },
  { id: 'db_inventory', outbound: [], nodes: 4, status: 'ec2' },
  { id: 'db_catalog', outbound: [], nodes: 4, status: 'eks' },
  { id: 'db_warehouse', outbound: [], nodes: 3, status: 'ec2' },
  { id: 'db_events', outbound: [], nodes: 6, status: 'eks' },
  { id: 'db_metrics', outbound: [], nodes: 4, status: 'eks' },
  { id: 'db_templates', outbound: [], nodes: 2, status: 'eks' },
];

function buildSampleDataset(): {
  rawText: string;
  statusSeeds: Record<string, MigrationStatus>;
} {
  const inboundMap = new Map<string, string[]>();
  const statusSeeds: Record<string, MigrationStatus> = {};

  for (const spec of SAMPLE_SPECS) {
    inboundMap.set(spec.id, []);
    statusSeeds[spec.id] = spec.status;
  }
  for (const spec of SAMPLE_SPECS) {
    for (const target of spec.outbound) {
      inboundMap.get(target)?.push(spec.id);
    }
  }

  const part1Lines: string[] = ['part 1: STATES OF MIGRATION'];
  for (const spec of SAMPLE_SPECS) {
    let inbound = [...(inboundMap.get(spec.id) ?? [])];
    const outbound = [...spec.outbound];

    // Add 2 intentional realistic quirks to showcase the forgiving parser + Data Warnings drawer
    if (spec.id === 'svc_edge_waf') {
      // Syntax quirk matching user's example: `[inbound]:{...}`
      part1Lines.push(
        `${spec.id}: [inbound]:{${inbound.join(', ')}} , outbound:{${outbound.join(' , ')}}`
      );
      continue;
    }

    if (spec.id === 'svc_ord_history') {
      // Omit one inbound caller (`svc_ord_api`) to trigger a helpful asymmetry warning
      inbound = inbound.filter((c) => c !== 'svc_ord_api');
    }

    if (inbound.length === 0 && outbound.length === 0) {
      part1Lines.push(`${spec.id}:`);
    } else {
      part1Lines.push(
        `${spec.id}: [inbound:{${inbound.join(', ')}}, outbound:{${outbound.join(', ')}}]`
      );
    }
  }

  const part2Lines: string[] = ['', 'part 2: NODES CONNECTED TO EACH SERVICE / DATABASE'];
  for (const spec of SAMPLE_SPECS) {
    part2Lines.push(`${spec.id}: ${spec.nodes} ${spec.nodes === 1 ? 'node' : 'nodes'}`);
  }

  return {
    rawText: [...part1Lines, ...part2Lines].join('\n'),
    statusSeeds,
  };
}

const built = buildSampleDataset();

export const SAMPLE_RAW_TEXT = built.rawText;
export const SAMPLE_STATUS_SEEDS = built.statusSeeds;
