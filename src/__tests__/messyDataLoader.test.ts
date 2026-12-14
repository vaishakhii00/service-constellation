import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { buildDataVerificationSummary } from '../components/VerifyDataModal';
import { parseExcelWorkbook } from '../engine/excelSync';
import { parseServiceInput } from '../engine/parser';
import { useConstellationStore } from '../store/useConstellationStore';

/**
 * Builds a realistic messy Excel workbook containing:
 * - Leading blank row + interior blank rows
 * - Alternate sheet names (" Service Inventory ", "DEPS", "Wave Plan")
 * - Column name variants (" Service Name ", "Resource Type", "Instance Count", "Migration State", "Exempt?", "From Service", "Dependency")
 * - Extra whitespace in service IDs
 * - Mixed-case & exact duplicate services
 * - Unknown services referenced in Dependencies and Waves
 * - Invalid node counts, unrecognized status, incomplete dependency row, and self-loop
 */
export function buildMessyTestWorkbookBytes(): Uint8Array {
  const wb = XLSX.utils.book_new();

  // Sheet 1: " Service Inventory " (row 1 blank, row 2 header, data starting row 3)
  const servicesAoA: unknown[][] = [
    ['', '', '', '', '', '', ''], // Row 1: leading blank row
    [
      ' Service Name ',
      'Resource Type',
      'Instance Count',
      'Migration State',
      'Exempt?',
      'Squad',
      'Remarks',
    ], // Row 2: header variants
    ['  svc_orders_api  ', 'service', '3', 'EC2', 'N', 'Core', 'Primary API'], // Row 3: extra spaces
    ['', '', '', '', '', '', ''], // Row 4: interior blank row
    ['svc_auth', 'svc', 'two', 'EKS', 'N', 'Identity', 'Bad node count'], // Row 5: invalid node count ("two")
    ['db_orders', 'rds', '2', 'EC2', 'N', 'Data', ''], // Row 6: DB alias "rds"
    ['svc_legacy_gw', 'service', '1', 'EC2', 'Y', 'Platform', 'Legacy mainframe'], // Row 7: stays_on_ec2 = Y
    ['SVC_ORDERS_API', 'service', '4', 'In Progress', 'N', 'Core', 'Mixed case dup'], // Row 8: mixed-case duplicate of row 3
    ['svc_staging_test', 'service', '1', 'staging_env', 'N', 'QA', 'Unknown status'], // Row 9: unrecognized status
  ];
  const wsServices = XLSX.utils.aoa_to_sheet(servicesAoA);
  XLSX.utils.book_append_sheet(wb, wsServices, ' Service Inventory ');

  // Sheet 2: "DEPS" (row 1 header, row 2+ data)
  const depsAoA: unknown[][] = [
    [' From Service ', ' Dependency '], // Row 1: header
    ['SVC_ORDERS_API', 'Db_Orders'], // Row 2: mixed-case refs matching Services
    ['', ''], // Row 3: interior blank row
    ['svc_auth', 'svc_auth'], // Row 4: self-loop
    ['svc_orders_api', ''], // Row 5: missing callee
    ['svc_phantom_caller', 'db_phantom'], // Row 6: both unknown services missing from Services
    ['svc_legacy_gw', 'svc_orders_api'], // Row 7: valid stays-on-ec2 edge
  ];
  const wsDeps = XLSX.utils.aoa_to_sheet(depsAoA);
  XLSX.utils.book_append_sheet(wb, wsDeps, 'DEPS');

  // Sheet 3: "Wave Plan"
  const wavesAoA: unknown[][] = [
    ['Phase', 'Seq', 'Component', 'Target Date'], // Row 1: header
    ['Wave 1', 1, 'SVC_ORDERS_API', '2026-12-30'], // Row 2: mixed case
    ['Wave 2', 2, 'svc_not_anywhere', '2027-01-15'], // Row 3: unknown wave service
  ];
  const wsWaves = XLSX.utils.aoa_to_sheet(wavesAoA);
  XLSX.utils.book_append_sheet(wb, wsWaves, 'Wave Plan');

  const raw = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}

describe('Hardened real-data loader, sheet/row warnings, and verification summary', () => {
  it('handles messy Excel workbooks and logs sheet + exact row number for every quirk', () => {
    const bytes = buildMessyTestWorkbookBytes();
    const parsed = parseExcelWorkbook(bytes);

    // Duplicate SVC_ORDERS_API merged cleanly into canonical svc_orders_api without creating 2 nodes
    const ordersNodes = parsed.nodes.filter((n) => n.id.toLowerCase() === 'svc_orders_api');
    expect(ordersNodes).toHaveLength(1);
    expect(ordersNodes[0].id).toBe('svc_orders_api');
    expect(ordersNodes[0].nodeCount).toBe(4);
    expect(ordersNodes[0].status).toBe('in-progress');

    // Resource Type = rds -> database; invalid node count ("two") -> fallback 1; stays_on_ec2 = Y
    expect(parsed.nodes.find((n) => n.id === 'db_orders')?.kind).toBe('database');
    expect(parsed.nodes.find((n) => n.id === 'svc_auth')?.nodeCount).toBe(1);
    expect(parsed.nodes.find((n) => n.id === 'svc_auth')?.status).toBe('eks');
    expect(parsed.nodes.find((n) => n.id === 'svc_legacy_gw')?.status).toBe('stays-on-ec2');
    expect(parsed.nodes.find((n) => n.id === 'svc_staging_test')?.status).toBe('ec2');

    // Unknown services in Dependencies created implicitly (with DB heuristic applied)
    const phantomCaller = parsed.nodes.find((n) => n.id === 'svc_phantom_caller');
    const phantomDb = parsed.nodes.find((n) => n.id === 'db_phantom');
    expect(phantomCaller?.implicit).toBe(true);
    expect(phantomCaller?.kind).toBe('service');
    expect(phantomDb?.implicit).toBe(true);
    expect(phantomDb?.kind).toBe('database');

    // Valid normalized edges preserved; self-loop and incomplete row skipped
    expect(parsed.edges.some((e) => e.source === 'svc_orders_api' && e.target === 'db_orders')).toBe(true);
    expect(parsed.edges.some((e) => e.source === 'svc_phantom_caller' && e.target === 'db_phantom')).toBe(true);
    expect(parsed.edges.some((e) => e.source === 'svc_auth' && e.target === 'svc_auth')).toBe(false);

    // Every problem reports exact Excel sheet name and row number
    const dupWarn = parsed.warnings.find((w) => w.category === 'duplicate');
    expect(dupWarn?.sheet).toBe(' Service Inventory ');
    expect(dupWarn?.row).toBe(8);

    const blankSvcWarn = parsed.warnings.find(
      (w) => w.category === 'empty-entry' && w.sheet === ' Service Inventory '
    );
    expect(blankSvcWarn?.row).toBe(4);

    const badCountWarn = parsed.warnings.find((w) => w.category === 'node-count');
    expect(badCountWarn?.sheet).toBe(' Service Inventory ');
    expect(badCountWarn?.row).toBe(5);

    const blankDepWarn = parsed.warnings.find(
      (w) => w.category === 'empty-entry' && w.sheet === 'DEPS'
    );
    expect(blankDepWarn?.row).toBe(3);

    const selfLoopWarn = parsed.warnings.find(
      (w) => w.sheet === 'DEPS' && w.row === 4
    );
    expect(selfLoopWarn).toBeDefined();

    const incompleteDepWarn = parsed.warnings.find(
      (w) => w.sheet === 'DEPS' && w.row === 5
    );
    expect(incompleteDepWarn).toBeDefined();

    const unknownDepWarns = parsed.warnings.filter(
      (w) => w.category === 'implicit-node' && w.sheet === 'DEPS' && w.row === 6
    );
    expect(unknownDepWarns).toHaveLength(2);

    const caseWarns = parsed.warnings.filter((w) => w.category === 'case-mismatch');
    expect(caseWarns.some((w) => w.sheet === 'DEPS' && w.row === 2)).toBe(true);
    expect(caseWarns.some((w) => w.sheet === 'Wave Plan' && w.row === 2)).toBe(true);

    const waveUnknownWarn = parsed.warnings.find((w) => w.category === 'unknown-wave-service');
    expect(waveUnknownWarn?.sheet).toBe('Wave Plan');
    expect(waveUnknownWarn?.row).toBe(3);
  });

  it('handles messy CSV headers, blank rows, mixed case, and emits CSV sheet/row warnings', () => {
    const messyCsv = [
      ' From Service , Dependency ',
      'svc_api, db_users',
      '',
      'SVC_API, svc_auth',
      'svc_broken, ',
    ].join('\n');

    const parsed = parseServiceInput(messyCsv);
    expect(parsed.nodes.filter((n) => n.id.toLowerCase() === 'svc_api')).toHaveLength(1);
    expect(parsed.edges).toHaveLength(2);
    expect(parsed.warnings.some((w) => w.sheet === 'CSV' && w.row === 3 && w.category === 'empty-entry')).toBe(true);
    expect(parsed.warnings.some((w) => w.sheet === 'CSV' && w.row === 4 && w.category === 'case-mismatch')).toBe(true);
    expect(parsed.warnings.some((w) => w.sheet === 'CSV' && w.row === 5 && w.category === 'syntax')).toBe(true);
  });

  it('computes Verify My Data summary counts and plain-word examples per direction convention', () => {
    const bytes = buildMessyTestWorkbookBytes();
    const store = useConstellationStore.getState();
    store.loadExcelBuffer(bytes.buffer as ArrayBuffer, 'messy-real-export.xlsx', Date.now(), null);

    const after = useConstellationStore.getState();
    expect(after.verifyDataOpen).toBe(true);
    expect(after.dataSource.fileName).toBe('messy-real-export.xlsx');

    const summaryStd = buildDataVerificationSummary({
      nodes: after.topology.nodes,
      edges: after.topology.edges,
      warnings: after.warnings,
      dataSource: after.dataSource,
      directionConvention: 'standard',
    });

    // Services: svc_orders_api, svc_auth, svc_legacy_gw, svc_staging_test, svc_phantom_caller (5)
    // Databases: db_orders, db_phantom (2)
    expect(summaryStd.servicesCount).toBe(5);
    expect(summaryStd.databasesCount).toBe(2);
    expect(summaryStd.edgesCount).toBe(3);
    expect(summaryStd.staysOnEc2Count).toBe(1);
    expect(summaryStd.warningsCount).toBeGreaterThanOrEqual(8);
    expect(summaryStd.exampleEdge?.standardSentence).toBe('svc_orders_api calls db_orders');
    expect(summaryStd.exampleEdge?.flippedSentence).toBe('db_orders calls svc_orders_api');

    // Flip direction -> summary reflects flipped active edge cleanly
    after.setDirectionConvention('flipped');
    const flippedState = useConstellationStore.getState();
    const summaryFlipped = buildDataVerificationSummary({
      nodes: flippedState.topology.nodes,
      edges: flippedState.topology.edges,
      warnings: flippedState.warnings,
      dataSource: flippedState.dataSource,
      directionConvention: 'flipped',
    });
    expect(summaryFlipped.exampleEdge?.standardSentence).toBe('svc_orders_api calls db_orders');
    expect(summaryFlipped.exampleEdge?.flippedSentence).toBe('db_orders calls svc_orders_api');

    // Restore standard direction & verify modal close works
    flippedState.setDirectionConvention('standard');
    flippedState.setVerifyDataOpen(false);
    expect(useConstellationStore.getState().verifyDataOpen).toBe(false);
  });
});
