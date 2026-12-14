import * as XLSX from 'xlsx';
import { STATUS_LABELS } from '../canvas/textures';
import { SAMPLE_RAW_TEXT, SAMPLE_STATUS_SEEDS } from '../data/sampleDataset';
import {
  ChangeLogEntry,
  CustomWaveEntry,
  DataWarning,
  MigrationStatus,
  NodeKind,
  ParsedGraphData,
  ServiceEdge,
  ServiceNode,
} from '../types/graph';
import { parseServiceInput } from './parser';

export interface ExcelParseOptions {
  dbPattern?: string | RegExp;
  flipDirection?: boolean;
}

interface ParsedSheetRow {
  rowNum: number;
  isBlank: boolean;
  valuesByCol: Record<string, string>;
}

const SERVICE_SHEET_ALIASES = [
  'services',
  'service',
  'serviceinventory',
  'inventory',
  'nodes',
  'workloads',
  'apps',
  'microservices',
];
const DEPS_SHEET_ALIASES = [
  'dependencies',
  'dependency',
  'deps',
  'edges',
  'connections',
  'calls',
  'links',
];
const WAVES_SHEET_ALIASES = ['waves', 'wave', 'waveplan', 'migrationplan', 'plan', 'phases'];
const LOG_SHEET_ALIASES = ['changelog', 'audit', 'auditlog', 'history', 'migrations', 'changes'];

const SERVICE_COL_ALIASES = [
  'service',
  'service_name',
  'servicename',
  'svc',
  'name',
  'id',
  'app',
  'application',
  'component',
  'microservice',
  'workload',
];
const TYPE_COL_ALIASES = [
  'type',
  'kind',
  'node_type',
  'nodetype',
  'category',
  'resource_type',
  'asset_type',
];
const NODES_COL_ALIASES = [
  'nodes',
  'node_count',
  'nodecount',
  'instances',
  'instance_count',
  'pods',
  'replicas',
  'count',
  'hosts',
];
const STATUS_COL_ALIASES = [
  'status',
  'state',
  'migration_status',
  'migration_state',
  'env',
  'environment',
  'target_env',
  'platform',
];
const STAYS_COL_ALIASES = [
  'stays_on_ec2',
  'staysonec2',
  'stay_on_ec2',
  'pinned_to_ec2',
  'stays',
  'permanent_ec2',
  'exempt',
  'exclude',
  'locked',
];
const OWNER_COL_ALIASES = ['owner', 'team', 'squad', 'maintainer', 'group', 'tribe'];
const NOTES_COL_ALIASES = ['notes', 'note', 'comment', 'comments', 'description', 'remarks'];
const INCLUDE_PLAN_ALIASES = ['include_in_plan', 'includeinplan', 'included_in_plan', 'in_plan', 'migrate_db'];

const CALLER_COL_ALIASES = [
  'caller',
  'source',
  'from',
  'from_service',
  'src',
  'client',
  'upstream',
  'dependent',
  'service',
  'consumer',
];
const CALLEE_COL_ALIASES = [
  'callee',
  'target',
  'to',
  'to_service',
  'dst',
  'dest',
  'destination',
  'downstream',
  'dependency',
  'depends_on',
  'provider',
];

const WAVE_NAME_ALIASES = ['wave', 'wave_name', 'wavename', 'phase', 'batch', 'group'];
const WAVE_ORDER_ALIASES = ['order', 'seq', 'sequence', 'step', 'priority', 'rank', 'index'];
const WAVE_DATE_ALIASES = ['planned_date', 'planneddate', 'date', 'target_date', 'eta', 'schedule'];

function normalizeColHeader(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeSheetKey(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function findSheetByAliases(sheetNames: string[], aliases: string[]): string | undefined {
  for (const alias of aliases) {
    const exact = sheetNames.find((n) => normalizeSheetKey(n) === alias);
    if (exact) return exact;
  }
  return undefined;
}

function resolveColValue(
  valuesByCol: Record<string, string>,
  aliases: string[]
): { value: string; matchedHeader: string | null } {
  const keys = Object.keys(valuesByCol);
  for (const alias of aliases) {
    if (alias in valuesByCol) {
      return { value: valuesByCol[alias], matchedHeader: alias };
    }
    const compactAlias = alias.replace(/_/g, '');
    const fuzzyKey = keys.find((k) => k.replace(/_/g, '') === compactAlias);
    if (fuzzyKey) {
      return { value: valuesByCol[fuzzyKey], matchedHeader: fuzzyKey };
    }
  }
  return { value: '', matchedHeader: null };
}

function hasAnyAlias(normalizedHeaders: string[], aliases: string[]): boolean {
  const compactSet = new Set(normalizedHeaders.map((h) => h.replace(/_/g, '')));
  return aliases.some(
    (a) => normalizedHeaders.includes(a) || compactSet.has(a.replace(/_/g, ''))
  );
}

function sanitizeId(raw: string): { sanitized: string; hadSpaceQuirk: boolean } {
  const trimmed = raw.trim();
  const collapsed = trimmed.replace(/\s+/g, '_');
  const hadSpaceQuirk = raw.length > 0 && (raw !== trimmed || /\s/.test(trimmed));
  return { sanitized: collapsed, hadSpaceQuirk };
}

function normalizeExcelStatus(
  raw: unknown,
  staysFlag?: unknown
): { status: MigrationStatus; unrecognizedRaw: string | null } {
  const stays = String(staysFlag ?? '').trim().toLowerCase();
  if (stays === 'y' || stays === 'yes' || stays === 'true' || stays === '1') {
    return { status: 'stays-on-ec2', unrecognizedRaw: null };
  }
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');

  if (!s || s === 'ec2' || s === 'aws ec2' || s === 'pending' || s === 'todo') {
    return { status: 'ec2', unrecognizedRaw: null };
  }
  if (
    s === 'eks' ||
    s === 'kubernetes' ||
    s === 'k8s' ||
    s === 'migrated' ||
    s === 'done' ||
    s === 'eks/kubernetes'
  ) {
    return { status: 'eks', unrecognizedRaw: null };
  }
  if (s === 'in progress' || s === 'migrating' || s === 'wip' || s === 'active') {
    return { status: 'in-progress', unrecognizedRaw: null };
  }
  if (s === 'stays on ec2' || s === 'stay on ec2' || s === 'stays' || s === 'exempt' || s === 'locked') {
    return { status: 'stays-on-ec2', unrecognizedRaw: null };
  }
  return { status: 'ec2', unrecognizedRaw: String(raw).trim() };
}

function isTruthyFlag(val: unknown): boolean {
  const s = String(val ?? '').trim().toLowerCase();
  return s === 'y' || s === 'yes' || s === 'true' || s === '1';
}

function compileDbRegex(pattern?: string | RegExp): RegExp {
  if (!pattern) return /^db/i;
  if (pattern instanceof RegExp) return pattern;
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return /^db/i;
  }
}

/**
 * Reads an Excel worksheet into normalized rows while preserving exact 1-based Excel row numbers
 * and interior blank rows (trailing empty sheet grid rows are trimmed cleanly).
 */
function readSheetWithRowNumbers(ws: XLSX.WorkSheet): {
  headerRowNum: number | null;
  normalizedHeaders: string[];
  rows: ParsedSheetRow[];
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    blankrows: true,
  });

  let lastNonEmptyIdx = -1;
  for (let r = matrix.length - 1; r >= 0; r--) {
    const cells = matrix[r] ?? [];
    if (cells.some((c) => String(c ?? '').trim() !== '')) {
      lastNonEmptyIdx = r;
      break;
    }
  }
  if (lastNonEmptyIdx === -1) {
    return { headerRowNum: null, normalizedHeaders: [], rows: [] };
  }

  let headerIdx = -1;
  for (let r = 0; r <= lastNonEmptyIdx; r++) {
    const cells = matrix[r] ?? [];
    if (cells.some((c) => String(c ?? '').trim() !== '')) {
      headerIdx = r;
      break;
    }
  }
  if (headerIdx === -1) {
    return { headerRowNum: null, normalizedHeaders: [], rows: [] };
  }

  const headerCells = matrix[headerIdx] ?? [];
  const normalizedHeaders = headerCells.map((cell) => normalizeColHeader(cell));
  const rows: ParsedSheetRow[] = [];

  for (let r = headerIdx + 1; r <= lastNonEmptyIdx; r++) {
    const cells = matrix[r] ?? [];
    const isBlank = cells.every((c) => String(c ?? '').trim() === '');
    const valuesByCol: Record<string, string> = {};
    if (!isBlank) {
      for (let c = 0; c < normalizedHeaders.length; c++) {
        const key = normalizedHeaders[c];
        if (!key) continue;
        valuesByCol[key] = String(cells[c] ?? '');
      }
    }
    rows.push({
      rowNum: r + 1,
      isBlank,
      valuesByCol,
    });
  }

  return {
    headerRowNum: headerIdx + 1,
    normalizedHeaders,
    rows,
  };
}

/**
 * Parses an Excel (.xlsx) workbook buffer tolerating column name variants, extra spaces,
 * interior blank rows, mixed case, duplicate services, and unknown Dependencies endpoints,
 * logging every issue with exact sheet and 1-based Excel row number.
 */
export function parseExcelWorkbook(
  buffer: ArrayBuffer | Uint8Array,
  options: ExcelParseOptions = {}
): ParsedGraphData {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const wb = XLSX.read(bytes, { type: 'array' });
  const dbRegex = compileDbRegex(options.dbPattern);
  const warnings: DataWarning[] = [];
  let warnIdx = 0;

  const pushWarning = (w: Omit<DataWarning, 'id'>) => {
    warnings.push({ id: `xl-warn-${++warnIdx}`, ...w });
  };

  const servicesSheetName =
    findSheetByAliases(wb.SheetNames, SERVICE_SHEET_ALIASES) ?? wb.SheetNames[0];
  const depsSheetName = findSheetByAliases(wb.SheetNames, DEPS_SHEET_ALIASES);
  const wavesSheetName = findSheetByAliases(wb.SheetNames, WAVES_SHEET_ALIASES);
  const logSheetName = findSheetByAliases(wb.SheetNames, LOG_SHEET_ALIASES);

  const nodeMap = new Map<string, ServiceNode>();
  const canonicalByLower = new Map<string, string>();

  if (servicesSheetName && wb.Sheets[servicesSheetName]) {
    const { headerRowNum, normalizedHeaders, rows } = readSheetWithRowNumbers(
      wb.Sheets[servicesSheetName]
    );

    if (headerRowNum !== null && !hasAnyAlias(normalizedHeaders, SERVICE_COL_ALIASES)) {
      pushWarning({
        sheet: servicesSheetName,
        row: headerRowNum,
        line: headerRowNum,
        category: 'syntax',
        severity: 'error',
        message: `Sheet "${servicesSheetName}" (row ${headerRowNum}) is missing a recognizable service name column (e.g. service, name, id).`,
        raw: normalizedHeaders.filter(Boolean).join(', '),
      });
    }

    for (const row of rows) {
      if (row.isBlank) {
        pushWarning({
          sheet: servicesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'empty-entry',
          severity: 'info',
          message: `Blank row skipped in ${servicesSheetName} at row ${row.rowNum}.`,
        });
        continue;
      }

      const rawIdStr = resolveColValue(row.valuesByCol, SERVICE_COL_ALIASES).value;
      const { sanitized, hadSpaceQuirk } = sanitizeId(rawIdStr);
      if (!sanitized) {
        pushWarning({
          sheet: servicesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'syntax',
          severity: 'warning',
          message: `Missing service name in ${servicesSheetName} at row ${row.rowNum}.`,
          resolution: 'Row skipped.',
        });
        continue;
      }

      if (hadSpaceQuirk) {
        pushWarning({
          sheet: servicesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'syntax',
          severity: 'info',
          message: `Extra spaces normalized in "${rawIdStr}" → "${sanitized}" (${servicesSheetName} row ${row.rowNum}).`,
          resolution: `Normalized ID to "${sanitized}".`,
        });
      }

      const lowerKey = sanitized.toLowerCase();
      let canonicalId = sanitized;
      if (canonicalByLower.has(lowerKey)) {
        canonicalId = canonicalByLower.get(lowerKey)!;
        const caseNote = canonicalId !== sanitized ? ` (case variant of "${canonicalId}")` : '';
        pushWarning({
          sheet: servicesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'duplicate',
          severity: 'warning',
          message: `Duplicate service "${sanitized}"${caseNote} at ${servicesSheetName} row ${row.rowNum}.`,
          raw: rawIdStr.trim(),
          resolution: `Merged latest attributes under "${canonicalId}".`,
        });
      } else {
        canonicalByLower.set(lowerKey, canonicalId);
      }

      const rawType = resolveColValue(row.valuesByCol, TYPE_COL_ALIASES)
        .value.trim()
        .toLowerCase();
      const kind: NodeKind =
        rawType === 'db' || rawType === 'database' || rawType === 'rds' || rawType === 'datastore'
          ? 'database'
          : rawType === 'service' || rawType === 'svc' || rawType === 'api' || rawType === 'app'
            ? 'service'
            : dbRegex.test(canonicalId)
              ? 'database'
              : 'service';

      const rawNodesStr = resolveColValue(row.valuesByCol, NODES_COL_ALIASES).value.trim();
      let nodeCount = 1;
      if (rawNodesStr !== '') {
        const parsedNodes = Number(rawNodesStr);
        if (!Number.isFinite(parsedNodes) || parsedNodes < 1) {
          pushWarning({
            sheet: servicesSheetName,
            row: row.rowNum,
            line: row.rowNum,
            category: 'node-count',
            severity: 'warning',
            message: `Invalid node count "${rawNodesStr}" for "${canonicalId}" at ${servicesSheetName} row ${row.rowNum}.`,
            resolution: 'Defaulted to 1 node.',
          });
        } else {
          nodeCount = Math.round(parsedNodes);
        }
      }

      const rawStatusVal = resolveColValue(row.valuesByCol, STATUS_COL_ALIASES).value;
      const rawStaysVal = resolveColValue(row.valuesByCol, STAYS_COL_ALIASES).value;
      const { status, unrecognizedRaw } = normalizeExcelStatus(rawStatusVal, rawStaysVal);
      if (unrecognizedRaw) {
        pushWarning({
          sheet: servicesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'syntax',
          severity: 'warning',
          message: `Unrecognized status "${unrecognizedRaw}" for "${canonicalId}" at ${servicesSheetName} row ${row.rowNum}.`,
          resolution: 'Defaulted status to EC2.',
        });
      }

      const owner = resolveColValue(row.valuesByCol, OWNER_COL_ALIASES).value.trim() || undefined;
      const note = resolveColValue(row.valuesByCol, NOTES_COL_ALIASES).value.trim() || undefined;
      const includedInPlan = isTruthyFlag(
        resolveColValue(row.valuesByCol, INCLUDE_PLAN_ALIASES).value
      );

      nodeMap.set(canonicalId, {
        id: canonicalId,
        label: canonicalId,
        kind,
        nodeCount,
        status,
        staysOnEc2: status === 'stays-on-ec2',
        includedInPlan: kind === 'database' ? includedInPlan : true,
        community: 'unassigned',
        communityColor: '#38BDF8',
        inDegree: 0,
        outDegree: 0,
        centrality: 0,
        riskScore: 0,
        sccId: null,
        owner,
        note,
      });
    }
  } else {
    pushWarning({
      sheet: 'Workbook',
      row: undefined,
      line: null,
      category: 'syntax',
      severity: 'error',
      message: 'No "Services" sheet found in Excel workbook.',
    });
  }

  const edges: ServiceEdge[] = [];
  const seenEdges = new Set<string>();

  const resolveEndpoint = (
    rawVal: string,
    sheetName: string,
    rowNum: number
  ): string | null => {
    const { sanitized, hadSpaceQuirk } = sanitizeId(rawVal);
    if (!sanitized) return null;
    if (hadSpaceQuirk) {
      pushWarning({
        sheet: sheetName,
        row: rowNum,
        line: rowNum,
        category: 'syntax',
        severity: 'info',
        message: `Extra spaces trimmed in "${rawVal}" → "${sanitized}" (${sheetName} row ${rowNum}).`,
      });
    }
    const lower = sanitized.toLowerCase();
    const existing = canonicalByLower.get(lower);
    if (existing) {
      if (existing !== sanitized) {
        pushWarning({
          sheet: sheetName,
          row: rowNum,
          line: rowNum,
          category: 'case-mismatch',
          severity: 'info',
          message: `Mixed-case reference "${sanitized}" at ${sheetName} row ${rowNum} matched to "${existing}".`,
          resolution: `Normalized to "${existing}".`,
        });
      }
      return existing;
    }

    // Unknown service referenced in Dependencies -> add implicitly & warn with sheet + row
    canonicalByLower.set(lower, sanitized);
    const kind: NodeKind = dbRegex.test(sanitized) ? 'database' : 'service';
    nodeMap.set(sanitized, {
      id: sanitized,
      label: sanitized,
      kind,
      nodeCount: 1,
      status: 'ec2',
      staysOnEc2: false,
      includedInPlan: kind !== 'database',
      community: 'unassigned',
      communityColor: '#38BDF8',
      inDegree: 0,
      outDegree: 0,
      centrality: 0,
      riskScore: 0,
      sccId: null,
      implicit: true,
    });
    pushWarning({
      sheet: sheetName,
      row: rowNum,
      line: rowNum,
      category: 'implicit-node',
      severity: 'warning',
      message: `Unknown service "${sanitized}" at ${sheetName} row ${rowNum} (missing from ${servicesSheetName ?? 'Services'}).`,
      resolution: 'Added automatically with 1 node on EC2.',
    });
    return sanitized;
  };

  if (depsSheetName && wb.Sheets[depsSheetName]) {
    const { headerRowNum, normalizedHeaders, rows } = readSheetWithRowNumbers(
      wb.Sheets[depsSheetName]
    );

    if (
      headerRowNum !== null &&
      (!hasAnyAlias(normalizedHeaders, CALLER_COL_ALIASES) ||
        !hasAnyAlias(normalizedHeaders, CALLEE_COL_ALIASES))
    ) {
      pushWarning({
        sheet: depsSheetName,
        row: headerRowNum,
        line: headerRowNum,
        category: 'syntax',
        severity: 'error',
        message: `Sheet "${depsSheetName}" (row ${headerRowNum}) is missing caller/callee columns (e.g. caller/source/from and callee/target/to).`,
        raw: normalizedHeaders.filter(Boolean).join(', '),
      });
    }

    for (const row of rows) {
      if (row.isBlank) {
        pushWarning({
          sheet: depsSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'empty-entry',
          severity: 'info',
          message: `Blank row skipped in ${depsSheetName} at row ${row.rowNum}.`,
        });
        continue;
      }

      const rawCallerStr = resolveColValue(row.valuesByCol, CALLER_COL_ALIASES).value;
      const rawCalleeStr = resolveColValue(row.valuesByCol, CALLEE_COL_ALIASES).value;
      if (!rawCallerStr.trim() || !rawCalleeStr.trim()) {
        pushWarning({
          sheet: depsSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'syntax',
          severity: 'warning',
          message: `Incomplete dependency at ${depsSheetName} row ${row.rowNum} (missing ${!rawCallerStr.trim() ? 'caller' : 'callee'}).`,
          resolution: 'Row skipped.',
        });
        continue;
      }

      const resolvedCaller = resolveEndpoint(rawCallerStr, depsSheetName, row.rowNum);
      const resolvedCallee = resolveEndpoint(rawCalleeStr, depsSheetName, row.rowNum);
      if (!resolvedCaller || !resolvedCallee) continue;

      if (resolvedCaller === resolvedCallee) {
        pushWarning({
          sheet: depsSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'syntax',
          severity: 'info',
          message: `Self-dependency "${resolvedCaller} → ${resolvedCallee}" skipped at ${depsSheetName} row ${row.rowNum}.`,
        });
        continue;
      }

      const source = options.flipDirection ? resolvedCallee : resolvedCaller;
      const target = options.flipDirection ? resolvedCaller : resolvedCallee;

      const key = `${source}->${target}`;
      if (seenEdges.has(key)) {
        const existing = edges.find((e) => e.id === key);
        if (existing) existing.weight += 1;
        continue;
      }
      seenEdges.add(key);
      edges.push({
        id: key,
        source,
        target,
        weight: 1,
        asymmetric: false,
        declaredBy: 'both',
      });
    }
  } else {
    pushWarning({
      sheet: 'Workbook',
      row: undefined,
      line: null,
      category: 'syntax',
      severity: 'warning',
      message: 'No "Dependencies" sheet found in Excel workbook.',
    });
  }

  const customWaves: CustomWaveEntry[] = [];
  if (wavesSheetName && wb.Sheets[wavesSheetName]) {
    const { rows } = readSheetWithRowNumbers(wb.Sheets[wavesSheetName]);
    for (const row of rows) {
      if (row.isBlank) {
        pushWarning({
          sheet: wavesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'empty-entry',
          severity: 'info',
          message: `Blank row skipped in ${wavesSheetName} at row ${row.rowNum}.`,
        });
        continue;
      }
      const wave = resolveColValue(row.valuesByCol, WAVE_NAME_ALIASES).value.trim();
      const rawSvc = resolveColValue(row.valuesByCol, SERVICE_COL_ALIASES).value;
      const { sanitized: svcSanitized } = sanitizeId(rawSvc);
      if (!wave || !svcSanitized) {
        if (wave && !svcSanitized) {
          // Empty placeholder row from template like Wave 1 with blank service
          continue;
        }
        pushWarning({
          sheet: wavesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'syntax',
          severity: 'info',
          message: `Incomplete row in ${wavesSheetName} at row ${row.rowNum} (missing wave name).`,
        });
        continue;
      }

      const canonical = canonicalByLower.get(svcSanitized.toLowerCase()) ?? svcSanitized;
      if (canonical !== svcSanitized) {
        pushWarning({
          sheet: wavesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'case-mismatch',
          severity: 'info',
          message: `Mixed-case service "${svcSanitized}" in ${wavesSheetName} row ${row.rowNum} matched to "${canonical}".`,
        });
      } else if (!nodeMap.has(canonical)) {
        pushWarning({
          sheet: wavesSheetName,
          row: row.rowNum,
          line: row.rowNum,
          category: 'unknown-wave-service',
          severity: 'warning',
          message: `Wave "${wave}" references unknown service "${canonical}" at ${wavesSheetName} row ${row.rowNum}.`,
        });
      }

      const orderRaw = resolveColValue(row.valuesByCol, WAVE_ORDER_ALIASES).value.trim();
      const orderNum = orderRaw ? Number(orderRaw) : row.rowNum;
      customWaves.push({
        wave,
        order: Number.isFinite(orderNum) ? orderNum : row.rowNum,
        service: canonical,
        plannedDate: resolveColValue(row.valuesByCol, WAVE_DATE_ALIASES).value.trim() || undefined,
        notes: resolveColValue(row.valuesByCol, NOTES_COL_ALIASES).value.trim() || undefined,
      });
    }
  }

  const changeLog: ChangeLogEntry[] = [];
  if (logSheetName && wb.Sheets[logSheetName]) {
    const { rows } = readSheetWithRowNumbers(wb.Sheets[logSheetName]);
    for (const row of rows) {
      if (row.isBlank) continue;
      const rawSvc = resolveColValue(row.valuesByCol, SERVICE_COL_ALIASES).value;
      const { sanitized } = sanitizeId(rawSvc);
      if (!sanitized) continue;
      const canonical = canonicalByLower.get(sanitized.toLowerCase()) ?? sanitized;
      changeLog.push({
        timestamp: resolveColValue(row.valuesByCol, ['timestamp', 'time', 'date', 'changed_at']).value.trim(),
        service: canonical,
        oldStatus: normalizeExcelStatus(
          resolveColValue(row.valuesByCol, ['old_status', 'oldstatus', 'from', 'from_status']).value
        ).status,
        newStatus: normalizeExcelStatus(
          resolveColValue(row.valuesByCol, ['new_status', 'newstatus', 'to', 'to_status', 'status']).value
        ).status,
        note: resolveColValue(row.valuesByCol, NOTES_COL_ALIASES).value.trim(),
      });
    }
  }

  const nodes = [...nodeMap.values()];
  const totalServices = nodes.filter((n) => n.kind === 'service').length;
  const totalDatabases = nodes.filter((n) => n.kind === 'database').length;
  const totalInstances = nodes.reduce((sum, n) => sum + n.nodeCount, 0);

  return {
    nodes,
    edges,
    warnings,
    customWaves,
    changeLog,
    stats: {
      totalServices,
      totalDatabases,
      totalInstances,
      asymmetricEdges: 0,
    },
  };
}

/**
 * Serializes topology, custom waves, and Change Log into a standard 4-sheet Excel (.xlsx) workbook.
 */
export function buildWorkbookBytes(params: {
  nodes: ServiceNode[];
  edges: ServiceEdge[];
  customWaves?: CustomWaveEntry[];
  changeLog?: ChangeLogEntry[];
}): Uint8Array {
  const wb = XLSX.utils.book_new();

  const servicesRows = params.nodes.map((n) => ({
    service: n.id,
    type: n.kind === 'database' ? 'db' : 'service',
    nodes: n.nodeCount,
    status: STATUS_LABELS[n.status],
    stays_on_ec2: n.status === 'stays-on-ec2' ? 'Y' : 'N',
    owner: n.owner ?? '',
    notes: n.note ?? '',
    include_in_plan: n.kind === 'database' ? (n.includedInPlan ? 'Y' : 'N') : 'Y',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(servicesRows), 'Services');

  const depsRows = params.edges.map((e) => ({
    caller: e.source,
    callee: e.target,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(depsRows), 'Dependencies');

  const waveRows = (params.customWaves ?? []).map((w) => ({
    wave: w.wave,
    order: w.order,
    service: w.service,
    planned_date: w.plannedDate ?? '',
    notes: w.notes ?? '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      waveRows.length > 0
        ? waveRows
        : [{ wave: 'Wave 1', order: 1, service: '', planned_date: '', notes: '' }]
    ),
    'Waves'
  );

  const logRows = (params.changeLog ?? []).map((l) => ({
    timestamp: l.timestamp,
    service: l.service,
    old_status: STATUS_LABELS[l.oldStatus],
    new_status: STATUS_LABELS[l.newStatus],
    note: l.note,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      logRows.length > 0
        ? logRows
        : [{ timestamp: '', service: '', old_status: '', new_status: '', note: '' }]
    ),
    'Change Log'
  );

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

/**
 * Generates an example Excel workbook from the built-in 62-service + 12-DB sample dataset
 * including sample Waves entries.
 */
export function createSampleWorkbookBytes(): Uint8Array {
  const parsed = parseServiceInput(SAMPLE_RAW_TEXT, { statusOverrides: SAMPLE_STATUS_SEEDS });
  const sampleCustomWaves: CustomWaveEntry[] = [
    { wave: 'Wave 1 - Foundation', order: 1, service: 'svc_inv_categories', plannedDate: '2026-12-20', notes: 'Low caller count' },
    { wave: 'Wave 1 - Foundation', order: 2, service: 'svc_ana_features', plannedDate: '2026-12-20', notes: '' },
    { wave: 'Wave 2 - Core Orders', order: 1, service: 'svc_ord_api', plannedDate: '2027-01-05', notes: 'Verify db_orders SG rules' },
  ];
  return buildWorkbookBytes({
    nodes: parsed.nodes,
    edges: parsed.edges,
    customWaves: sampleCustomWaves,
    changeLog: [],
  });
}

export function downloadBytes(bytes: Uint8Array, filename: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
