import {
  DataWarning,
  MigrationStatus,
  NodeKind,
  ParsedGraphData,
  ServiceEdge,
  ServiceNode,
} from '../types/graph';

export interface ParseOptions {
  /** Regex string or RegExp used to classify databases (default: /^db/i) */
  dbPattern?: string | RegExp;
  /** Optional initial status overrides keyed by node id */
  statusOverrides?: Record<string, MigrationStatus>;
  /** When true, flips inbound/outbound direction convention (callee<-caller becomes caller->callee reversed) */
  flipDirection?: boolean;
}

interface RawNodeAccumulator {
  id: string;
  declaredInPart1: boolean;
  declaredInPart2: boolean;
  inboundList: string[];
  outboundList: string[];
  nodeCount: number;
  status?: MigrationStatus;
  owner?: string;
}

const DEFAULT_DB_REGEX = /^db/i;

function compileDbRegex(pattern?: string | RegExp): RegExp {
  if (!pattern) return DEFAULT_DB_REGEX;
  if (pattern instanceof RegExp) return pattern;
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return DEFAULT_DB_REGEX;
  }
}

function classifyKind(id: string, dbRegex: RegExp): NodeKind {
  return dbRegex.test(id) ? 'database' : 'service';
}

function sanitizeId(token: string): string {
  return token
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/\s+/g, '_');
}

function parseListItems(rawList: string): string[] {
  if (!rawList.trim()) return [];
  return rawList
    .split(/[,;]+/)
    .map((item) => sanitizeId(item))
    .filter((item) => item.length > 0 && item !== '...' && item !== '.');
}

function normalizeStatus(val: unknown): MigrationStatus | undefined {
  if (typeof val !== 'string') return undefined;
  const s = val.trim().toLowerCase();
  if (s === 'ec2') return 'ec2';
  if (s === 'in-progress' || s === 'in progress' || s === 'migrating') return 'in-progress';
  if (s === 'eks' || s === 'kubernetes' || s === 'k8s') return 'eks';
  if (s === 'stays-on-ec2' || s === 'stays_on_ec2' || s === 'stays on ec2') return 'stays-on-ec2';
  if (s === 'blocked') return 'ec2';
  return undefined;
}

/**
 * Extract inbound, outbound, and optional status from the RHS of a Part 1 line.
 * Tolerates syntax quirks such as:
 *   [inbound:{svc2, svc3}, outbound:{svc5}]
 *   [inbound]:{svc1,db2} , outbound:{svc4 , db1}
 *   inbound:{a,b} outbound:{c}
 *   (empty)
 */
function parsePart1Body(
  body: string,
  lineNum: number,
  rawLine: string,
  warnings: DataWarning[],
  warnCounter: { n: number }
): { inbound: string[]; outbound: string[]; status?: MigrationStatus; hadQuirk: boolean } {
  let hadQuirk = false;
  let cleaned = body.trim();

  if (!cleaned) {
    return { inbound: [], outbound: [], hadQuirk: false };
  }

  // Detect optional inline status tag like @eks or [status:in-progress]
  let status: MigrationStatus | undefined;
  const statusTagMatch = cleaned.match(
    /(?:\[?\s*status\s*:\s*|@)(ec2|in-progress|eks|kubernetes|k8s|stays-on-ec2|stays_on_ec2|blocked)\]?/i
  );
  if (statusTagMatch) {
    status = normalizeStatus(statusTagMatch[1]);
    cleaned = cleaned.replace(statusTagMatch[0], '').trim();
  }

  // Detect malformed bracket patterns like `[inbound]:{...}` or missing closing `]`
  if (/\[inbound\]\s*:/i.test(cleaned) || /\[outbound\]\s*:/i.test(cleaned)) {
    hadQuirk = true;
    warnings.push({
      id: `warn-${++warnCounter.n}`,
      line: lineNum,
      category: 'syntax',
      severity: 'warning',
      message: 'Malformed bracket syntax around inbound/outbound key (e.g. "[inbound]:{...}").',
      raw: rawLine,
      resolution: 'Normalized bracket placement and extracted dependencies.',
    });
  } else if (cleaned.startsWith('[') && !cleaned.endsWith(']')) {
    hadQuirk = true;
    warnings.push({
      id: `warn-${++warnCounter.n}`,
      line: lineNum,
      category: 'syntax',
      severity: 'info',
      message: 'Missing closing "]" bracket on dependency block.',
      raw: rawLine,
      resolution: 'Parsed contents forgivingly without closing bracket.',
    });
  }

  const inboundMatch = cleaned.match(/\[?\s*inbound\s*\]?\s*:\s*\{([^}]*)\}?/i);
  const outboundMatch = cleaned.match(/\[?\s*outbound\s*\]?\s*:\s*\{([^}]*)\}?/i);

  const inbound = inboundMatch ? parseListItems(inboundMatch[1]) : [];
  const outbound = outboundMatch ? parseListItems(outboundMatch[1]) : [];

  if (!inboundMatch && !outboundMatch && cleaned.replace(/[\[\]{}\s,]/g, '').length > 0) {
    warnings.push({
      id: `warn-${++warnCounter.n}`,
      line: lineNum,
      category: 'syntax',
      severity: 'warning',
      message: 'Could not find "inbound:{...}" or "outbound:{...}" clauses on this line.',
      raw: rawLine,
      resolution: 'Registered node with empty connections.',
    });
  }

  return { inbound, outbound, status, hadQuirk };
}

function applyDirectionConvention(data: ParsedGraphData, flip?: boolean): ParsedGraphData {
  if (!flip) return data;
  return {
    ...data,
    edges: data.edges.map((e) => ({
      ...e,
      id: `${e.target}->${e.source}`,
      source: e.target,
      target: e.source,
    })),
  };
}

/**
 * Forgiving parser for raw Service Constellation text, JSON, or CSV.
 * Never throws; collects all formatting anomalies and directional asymmetries in `warnings`.
 */
export function parseServiceInput(input: string, options: ParseOptions = {}): ParsedGraphData {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      nodes: [],
      edges: [],
      warnings: [
        {
          id: 'warn-empty',
          line: null,
          category: 'empty-entry',
          severity: 'info',
          message: 'Input dataset is empty.',
          resolution: 'Paste topology data or load the built-in sample dataset.',
        },
      ],
      stats: { totalServices: 0, totalDatabases: 0, totalInstances: 0, asymmetricEdges: 0 },
    };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const jsonResult = tryParseJson(trimmed, options);
    if (jsonResult) return applyDirectionConvention(jsonResult, options.flipDirection);
  }

  // Detect CSV when first non-empty line looks like comma-separated columns without "part 1"
  const firstLine = trimmed.split(/\r?\n/)[0]?.toLowerCase() ?? '';
  const normCsvHeaders = firstLine
    .split(',')
    .map((h) => h.trim().replace(/^["']|["']$/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''));
  const looksLikeCsv =
    !firstLine.includes('part 1') &&
    !firstLine.includes('{') &&
    normCsvHeaders.length >= 2 &&
    normCsvHeaders.some((h) =>
      [
        'source',
        'caller',
        'from',
        'from_service',
        'src',
        'target',
        'callee',
        'to',
        'to_service',
        'dst',
        'dependency',
        'service',
        'service_name',
        'servicename',
        'name',
        'id',
      ].includes(h)
    );
  if (looksLikeCsv) {
    const csvResult = tryParseCsv(trimmed, options);
    if (csvResult) return applyDirectionConvention(csvResult, options.flipDirection);
  }

  return applyDirectionConvention(parseRawTextFormat(input, options), options.flipDirection);
}

function parseRawTextFormat(input: string, options: ParseOptions): ParsedGraphData {
  const dbRegex = compileDbRegex(options.dbPattern);
  const warnings: DataWarning[] = [];
  const warnCounter = { n: 0 };
  const nodeMap = new Map<string, RawNodeAccumulator>();
  const canonicalByLower = new Map<string, string>();

  const resolveRawId = (rawToken: string, lineNum: number): string => {
    const clean = sanitizeId(rawToken);
    if (!clean) return '';
    const lower = clean.toLowerCase();
    const existing = canonicalByLower.get(lower);
    if (existing) {
      if (existing !== clean) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: lineNum,
          sheet: 'Raw Text',
          row: lineNum,
          category: 'case-mismatch',
          severity: 'info',
          message: `Mixed-case reference "${clean}" matched to "${existing}" (line ${lineNum}).`,
          resolution: `Normalized to "${existing}".`,
        });
      }
      return existing;
    }
    canonicalByLower.set(lower, clean);
    return clean;
  };

  const ensureNode = (id: string): RawNodeAccumulator => {
    let entry = nodeMap.get(id);
    if (!entry) {
      entry = {
        id,
        declaredInPart1: false,
        declaredInPart2: false,
        inboundList: [],
        outboundList: [],
        nodeCount: 1,
      };
      nodeMap.set(id, entry);
    }
    return entry;
  };

  let section: 'none' | 'part1' | 'part2' = 'part1';
  const lines = input.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line || line === '.' || line === '...' || line.startsWith('#') || line.startsWith('//')) {
      continue;
    }

    if (/^part\s*1\b/i.test(line) || /STATES OF MIGRATION/i.test(line)) {
      section = 'part1';
      continue;
    }
    if (/^part\s*2\b/i.test(line) || /NODES CONNECTED TO EACH/i.test(line)) {
      section = 'part2';
      continue;
    }

    // Match `id: rest`
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) {
      warnings.push({
        id: `warn-${++warnCounter.n}`,
        line: lineNum,
        sheet: 'Raw Text',
        row: lineNum,
        category: 'syntax',
        severity: 'warning',
        message: 'Line is missing a ":" delimiter between node name and definition.',
        raw: rawLine,
        resolution: 'Skipped unrecognized line.',
      });
      continue;
    }

    const rawId = line.slice(0, colonIdx);
    const id = resolveRawId(rawId, lineNum);
    if (!id) {
      warnings.push({
        id: `warn-${++warnCounter.n}`,
        line: lineNum,
        sheet: 'Raw Text',
        row: lineNum,
        category: 'empty-entry',
        severity: 'warning',
        message: 'Empty service/database identifier before ":".',
        raw: rawLine,
        resolution: 'Ignored line.',
      });
      continue;
    }

    const body = line.slice(colonIdx + 1).trim();

    if (section === 'part1') {
      const entry = ensureNode(id);
      if (entry.declaredInPart1) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: lineNum,
          sheet: 'Raw Text',
          row: lineNum,
          category: 'duplicate',
          severity: 'info',
          message: `Duplicate Part 1 declaration for "${id}".`,
          raw: rawLine,
          resolution: 'Merged additional inbound/outbound entries.',
        });
      }
      entry.declaredInPart1 = true;

      if (!body) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: lineNum,
          category: 'empty-entry',
          severity: 'info',
          message: `"${id}" has no inbound or outbound declarations.`,
          raw: rawLine,
          resolution: 'Added as isolated/leaf node unless referenced elsewhere.',
        });
        continue;
      }

      const parsed = parsePart1Body(body, lineNum, rawLine, warnings, warnCounter);
      entry.inboundList.push(
        ...parsed.inbound.map((tok) => resolveRawId(tok, lineNum)).filter(Boolean)
      );
      entry.outboundList.push(
        ...parsed.outbound.map((tok) => resolveRawId(tok, lineNum)).filter(Boolean)
      );
      if (parsed.status) {
        entry.status = parsed.status;
      }
    } else {
      // Part 2: `svc1: 3 nodes`
      const entry = ensureNode(id);
      entry.declaredInPart2 = true;
      const numMatch = body.match(/^(\d+)\s*(?:nodes?|pods?|instances?)?$/i);
      if (numMatch) {
        const count = Math.max(1, parseInt(numMatch[1], 10));
        entry.nodeCount = count;
      } else {
        const looseNum = body.match(/(\d+)/);
        if (looseNum) {
          entry.nodeCount = Math.max(1, parseInt(looseNum[1], 10));
          warnings.push({
            id: `warn-${++warnCounter.n}`,
            line: lineNum,
            category: 'node-count',
            severity: 'info',
            message: `Unusual node count format for "${id}": "${body}".`,
            raw: rawLine,
            resolution: `Extracted numeric count (${entry.nodeCount}).`,
          });
        } else {
          entry.nodeCount = 1;
          warnings.push({
            id: `warn-${++warnCounter.n}`,
            line: lineNum,
            category: 'node-count',
            severity: 'warning',
            message: `Could not parse node count for "${id}": "${body}".`,
            raw: rawLine,
            resolution: 'Defaulted to 1 node.',
          });
        }
      }
    }
  }

  return finalizeParsedGraph(nodeMap, dbRegex, options.statusOverrides, warnings, warnCounter);
}

function finalizeParsedGraph(
  nodeMap: Map<string, RawNodeAccumulator>,
  dbRegex: RegExp,
  statusOverrides: Record<string, MigrationStatus> | undefined,
  warnings: DataWarning[],
  warnCounter: { n: number }
): ParsedGraphData {
  // Track directed edge declarations: key = `${source}->${target}`
  const edgeTrack = new Map<
    string,
    { source: string; target: string; outboundDeclared: boolean; inboundDeclared: boolean; weight: number }
  >();

  const ensureImplicit = (id: string) => {
    if (!nodeMap.has(id)) {
      nodeMap.set(id, {
        id,
        declaredInPart1: false,
        declaredInPart2: false,
        inboundList: [],
        outboundList: [],
        nodeCount: 1,
      });
      warnings.push({
        id: `warn-${++warnCounter.n}`,
        line: null,
        category: 'implicit-node',
        severity: 'info',
        message: `"${id}" was referenced in an edge but never declared in Part 1.`,
        resolution: 'Auto-created node with default 1 instance.',
      });
    }
  };

  for (const acc of nodeMap.values()) {
    // Outbound: acc.id -> target
    for (const target of acc.outboundList) {
      if (target === acc.id) continue; // ignore self-loop noise or track separately
      ensureImplicit(target);
      const key = `${acc.id}->${target}`;
      const existing = edgeTrack.get(key);
      if (existing) {
        existing.outboundDeclared = true;
        existing.weight += 1;
      } else {
        edgeTrack.set(key, {
          source: acc.id,
          target,
          outboundDeclared: true,
          inboundDeclared: false,
          weight: 1,
        });
      }
    }

    // Inbound: caller -> acc.id
    for (const caller of acc.inboundList) {
      if (caller === acc.id) continue;
      ensureImplicit(caller);
      const key = `${caller}->${acc.id}`;
      const existing = edgeTrack.get(key);
      if (existing) {
        existing.inboundDeclared = true;
        if (!existing.outboundDeclared) {
          existing.weight += 1;
        }
      } else {
        edgeTrack.set(key, {
          source: caller,
          target: acc.id,
          outboundDeclared: false,
          inboundDeclared: true,
          weight: 1,
        });
      }
    }
  }

  const edges: ServiceEdge[] = [];
  let asymmetricEdges = 0;

  for (const [key, item] of edgeTrack.entries()) {
    const both = item.outboundDeclared && item.inboundDeclared;
    const declaredBy: ServiceEdge['declaredBy'] = both
      ? 'both'
      : item.outboundDeclared
        ? 'source-only'
        : 'target-only';

    const sourceAcc = nodeMap.get(item.source);
    const targetAcc = nodeMap.get(item.target);
    // Only flag asymmetry when both endpoints were explicitly declared in Part 1
    const bothDeclared = Boolean(sourceAcc?.declaredInPart1 && targetAcc?.declaredInPart1);
    const asymmetric = !both && bothDeclared;

    if (asymmetric) {
      asymmetricEdges += 1;
      warnings.push({
        id: `warn-${++warnCounter.n}`,
        line: null,
        category: 'asymmetry',
        severity: 'warning',
        message: item.outboundDeclared
          ? `Mismatch: "${item.source}" declares outbound to "${item.target}", but "${item.target}" does not list "${item.source}" as inbound.`
          : `Mismatch: "${item.target}" declares inbound from "${item.source}", but "${item.source}" does not list "${item.target}" as outbound.`,
        resolution: `Included directed edge ${item.source} → ${item.target} in merged topology.`,
      });
    }

    edges.push({
      id: key,
      source: item.source,
      target: item.target,
      weight: Math.max(1, item.weight),
      asymmetric,
      declaredBy,
    });
  }

  const nodes: ServiceNode[] = [];
  let totalServices = 0;
  let totalDatabases = 0;
  let totalInstances = 0;

  for (const acc of nodeMap.values()) {
    const kind = classifyKind(acc.id, dbRegex);
    if (kind === 'database') totalDatabases += 1;
    else totalServices += 1;
    totalInstances += acc.nodeCount;

    const status: MigrationStatus =
      statusOverrides?.[acc.id] ?? acc.status ?? 'ec2';

    nodes.push({
      id: acc.id,
      label: acc.id,
      kind,
      nodeCount: acc.nodeCount,
      status,
      community: 'unassigned',
      communityColor: '#38BDF8',
      inDegree: 0,
      outDegree: 0,
      centrality: 0,
      riskScore: 0,
      sccId: null,
      owner: acc.owner,
      implicit: !acc.declaredInPart1 && !acc.declaredInPart2,
    });
  }

  return {
    nodes,
    edges,
    warnings,
    stats: {
      totalServices,
      totalDatabases,
      totalInstances,
      asymmetricEdges,
    },
  };
}

function tryParseJson(input: string, options: ParseOptions): ParsedGraphData | null {
  try {
    const data = JSON.parse(input);
    const dbRegex = compileDbRegex(options.dbPattern);
    const warnings: DataWarning[] = [];
    const warnCounter = { n: 0 };
    const nodeMap = new Map<string, RawNodeAccumulator>();

    if (Array.isArray(data?.nodes) && Array.isArray(data?.edges)) {
      for (const n of data.nodes) {
        const id = sanitizeId(String(n.id ?? n.name ?? ''));
        if (!id) continue;
        nodeMap.set(id, {
          id,
          declaredInPart1: true,
          declaredInPart2: true,
          inboundList: [],
          outboundList: [],
          nodeCount: Math.max(1, Number(n.nodeCount ?? n.nodes ?? 1) || 1),
          status: normalizeStatus(n.status),
          owner: typeof n.owner === 'string' ? n.owner : undefined,
        });
      }

      const edges: ServiceEdge[] = [];
      const seen = new Set<string>();
      for (const e of data.edges) {
        const source = sanitizeId(String(e.source ?? e.from ?? ''));
        const target = sanitizeId(String(e.target ?? e.to ?? ''));
        if (!source || !target || source === target) continue;
        if (!nodeMap.has(source)) {
          nodeMap.set(source, {
            id: source,
            declaredInPart1: false,
            declaredInPart2: false,
            inboundList: [],
            outboundList: [],
            nodeCount: 1,
          });
        }
        if (!nodeMap.has(target)) {
          nodeMap.set(target, {
            id: target,
            declaredInPart1: false,
            declaredInPart2: false,
            inboundList: [],
            outboundList: [],
            nodeCount: 1,
          });
        }
        const key = `${source}->${target}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({
          id: key,
          source,
          target,
          weight: Math.max(1, Number(e.weight ?? 1) || 1),
          asymmetric: Boolean(e.asymmetric),
          declaredBy: 'both',
        });
      }

      const nodes: ServiceNode[] = [];
      let totalServices = 0;
      let totalDatabases = 0;
      let totalInstances = 0;
      for (const acc of nodeMap.values()) {
        const kind = classifyKind(acc.id, dbRegex);
        if (kind === 'database') totalDatabases += 1;
        else totalServices += 1;
        totalInstances += acc.nodeCount;
        nodes.push({
          id: acc.id,
          label: acc.id,
          kind,
          nodeCount: acc.nodeCount,
          status: options.statusOverrides?.[acc.id] ?? acc.status ?? 'ec2',
          community: 'unassigned',
          communityColor: '#38BDF8',
          inDegree: 0,
          outDegree: 0,
          centrality: 0,
          riskScore: 0,
          sccId: null,
          owner: acc.owner,
        });
      }
      return {
        nodes,
        edges,
        warnings,
        stats: { totalServices, totalDatabases, totalInstances, asymmetricEdges: 0 },
      };
    }

    // Fallback: record/array of `{ name, inbound, outbound, nodeCount }`
    if (Array.isArray(data)) {
      for (const row of data) {
        const id = sanitizeId(String(row.id ?? row.name ?? ''));
        if (!id) continue;
        nodeMap.set(id, {
          id,
          declaredInPart1: true,
          declaredInPart2: true,
          inboundList: Array.isArray(row.inbound) ? row.inbound.map(String) : [],
          outboundList: Array.isArray(row.outbound) ? row.outbound.map(String) : [],
          nodeCount: Math.max(1, Number(row.nodeCount ?? row.nodes ?? 1) || 1),
          status: normalizeStatus(row.status),
        });
      }
      return finalizeParsedGraph(nodeMap, dbRegex, options.statusOverrides, warnings, warnCounter);
    }

    return null;
  } catch {
    return null;
  }
}

function splitCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function tryParseCsv(input: string, options: ParseOptions): ParsedGraphData | null {
  const rawLines = input.split(/\r?\n/);
  let lastNonEmptyIdx = -1;
  for (let i = rawLines.length - 1; i >= 0; i--) {
    if (rawLines[i].trim()) {
      lastNonEmptyIdx = i;
      break;
    }
  }
  if (lastNonEmptyIdx < 1) return null;

  let headerIdx = 0;
  while (headerIdx <= lastNonEmptyIdx && !rawLines[headerIdx].trim()) headerIdx++;
  if (headerIdx >= lastNonEmptyIdx) return null;

  const headers = splitCsvRow(rawLines[headerIdx]).map((h) =>
    h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  );
  const findCol = (aliases: string[]) =>
    headers.findIndex((h) => aliases.includes(h) || aliases.some((a) => a.replace(/_/g, '') === h.replace(/_/g, '')));

  const dbRegex = compileDbRegex(options.dbPattern);
  const warnings: DataWarning[] = [];
  const warnCounter = { n: 0 };
  const nodeMap = new Map<string, RawNodeAccumulator>();
  const canonicalByLower = new Map<string, string>();

  const resolveCsvId = (rawVal: string, rowNum: number): string => {
    const clean = sanitizeId(rawVal);
    if (!clean) return '';
    const existing = canonicalByLower.get(clean.toLowerCase());
    if (existing) {
      if (existing !== clean) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: rowNum,
          sheet: 'CSV',
          row: rowNum,
          category: 'case-mismatch',
          severity: 'info',
          message: `Mixed-case reference "${clean}" in CSV row ${rowNum} matched to "${existing}".`,
          resolution: `Normalized to "${existing}".`,
        });
      }
      return existing;
    }
    canonicalByLower.set(clean.toLowerCase(), clean);
    return clean;
  };

  const sourceIdx = findCol(['caller', 'source', 'from', 'from_service', 'src']);
  const targetIdx = findCol(['callee', 'target', 'to', 'to_service', 'dst', 'dependency']);

  if (sourceIdx !== -1 && targetIdx !== -1) {
    const weightIdx = findCol(['weight', 'count']);
    for (let i = headerIdx + 1; i <= lastNonEmptyIdx; i++) {
      const rowNum = i + 1;
      const line = rawLines[i].trim();
      if (!line) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: rowNum,
          sheet: 'CSV',
          row: rowNum,
          category: 'empty-entry',
          severity: 'info',
          message: `Blank row skipped in CSV at row ${rowNum}.`,
        });
        continue;
      }
      const cols = splitCsvRow(line);
      const src = resolveCsvId(cols[sourceIdx] ?? '', rowNum);
      const tgt = resolveCsvId(cols[targetIdx] ?? '', rowNum);
      if (!src || !tgt) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: rowNum,
          sheet: 'CSV',
          row: rowNum,
          category: 'syntax',
          severity: 'warning',
          message: `CSV row ${rowNum} missing caller/source or callee/target.`,
          raw: line,
        });
        continue;
      }
      if (!nodeMap.has(src)) {
        nodeMap.set(src, {
          id: src,
          declaredInPart1: true,
          declaredInPart2: false,
          inboundList: [],
          outboundList: [],
          nodeCount: 1,
        });
      }
      if (!nodeMap.has(tgt)) {
        nodeMap.set(tgt, {
          id: tgt,
          declaredInPart1: true,
          declaredInPart2: false,
          inboundList: [],
          outboundList: [],
          nodeCount: 1,
        });
      }
      const w = weightIdx !== -1 ? Math.max(1, parseInt(cols[weightIdx] ?? '1', 10) || 1) : 1;
      for (let k = 0; k < w; k++) {
        nodeMap.get(src)!.outboundList.push(tgt);
        nodeMap.get(tgt)!.inboundList.push(src);
      }
    }
    return finalizeParsedGraph(nodeMap, dbRegex, options.statusOverrides, warnings, warnCounter);
  }

  const nameIdx = findCol(['service', 'service_name', 'servicename', 'name', 'id', 'svc', 'component']);
  if (nameIdx !== -1) {
    const inboundIdx = findCol(['inbound', 'callers']);
    const outboundIdx = findCol(['outbound', 'dependencies', 'callees']);
    const countIdx = findCol(['nodes', 'node_count', 'nodecount', 'instances', 'replicas', 'pods']);
    const statusIdx = findCol(['status', 'state', 'migration_status', 'env']);
    const staysIdx = findCol(['stays_on_ec2', 'staysonec2', 'stays', 'exempt']);
    const ownerIdx = findCol(['owner', 'team', 'squad']);

    for (let i = headerIdx + 1; i <= lastNonEmptyIdx; i++) {
      const rowNum = i + 1;
      const line = rawLines[i].trim();
      if (!line) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: rowNum,
          sheet: 'CSV',
          row: rowNum,
          category: 'empty-entry',
          severity: 'info',
          message: `Blank row skipped in CSV at row ${rowNum}.`,
        });
        continue;
      }
      const cols = splitCsvRow(line);
      const id = resolveCsvId(cols[nameIdx] ?? '', rowNum);
      if (!id) continue;

      if (nodeMap.has(id)) {
        warnings.push({
          id: `warn-${++warnCounter.n}`,
          line: rowNum,
          sheet: 'CSV',
          row: rowNum,
          category: 'duplicate',
          severity: 'warning',
          message: `Duplicate service "${id}" in CSV at row ${rowNum}.`,
          raw: line,
          resolution: `Merged latest fields under "${id}".`,
        });
      }

      const inboundList =
        inboundIdx !== -1
          ? parseListItems((cols[inboundIdx] ?? '').replace(/[|]/g, ','))
              .map((tok) => resolveCsvId(tok, rowNum))
              .filter(Boolean)
          : [];
      const outboundList =
        outboundIdx !== -1
          ? parseListItems((cols[outboundIdx] ?? '').replace(/[|]/g, ','))
              .map((tok) => resolveCsvId(tok, rowNum))
              .filter(Boolean)
          : [];

      let nodeCount = 1;
      if (countIdx !== -1 && (cols[countIdx] ?? '').trim() !== '') {
        const parsed = Number(cols[countIdx]);
        if (!Number.isFinite(parsed) || parsed < 1) {
          warnings.push({
            id: `warn-${++warnCounter.n}`,
            line: rowNum,
            sheet: 'CSV',
            row: rowNum,
            category: 'node-count',
            severity: 'warning',
            message: `Invalid node count "${cols[countIdx]}" for "${id}" at CSV row ${rowNum}.`,
            resolution: 'Defaulted to 1 node.',
          });
        } else {
          nodeCount = Math.round(parsed);
        }
      }

      const staysRaw = staysIdx !== -1 ? (cols[staysIdx] ?? '').trim().toLowerCase() : '';
      const isStays = staysRaw === 'y' || staysRaw === 'yes' || staysRaw === 'true' || staysRaw === '1';
      const rawStatus = statusIdx !== -1 ? (cols[statusIdx] ?? '').trim() : '';
      const status = isStays ? 'stays-on-ec2' : normalizeStatus(rawStatus);

      nodeMap.set(id, {
        id,
        declaredInPart1: true,
        declaredInPart2: countIdx !== -1,
        inboundList,
        outboundList,
        nodeCount,
        status,
        owner: ownerIdx !== -1 ? (cols[ownerIdx] ?? '').trim() || undefined : undefined,
      });
    }
    return finalizeParsedGraph(nodeMap, dbRegex, options.statusOverrides, warnings, warnCounter);
  }

  return null;
}
