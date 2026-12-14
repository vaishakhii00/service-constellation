import Graph, { DirectedGraph, UndirectedGraph } from 'graphology';
import louvain from 'graphology-communities-louvain';
import { stronglyConnectedComponents } from 'graphology-components';
import metrics from 'graphology-metrics';
import {
  CommunityGroupingMode,
  ParsedGraphData,
  ServiceEdge,
  ServiceNode,
} from '../types/graph';

export const NEBULA_PALETTE = [
  '#38BDF8', // Sky
  '#2DD4BF', // Teal
  '#818CF8', // Indigo
  '#C084FC', // Violet
  '#FBBF24', // Amber
  '#FB7185', // Rose
  '#34D399', // Emerald
  '#F97316', // Coral
  '#A78BFA', // Lavender
  '#60A5FA', // Blue
];

export interface BuiltTopology {
  graph: DirectedGraph<ServiceNode, ServiceEdge>;
  nodes: ServiceNode[];
  edges: ServiceEdge[];
  nodeMap: Record<string, ServiceNode>;
  cycles: string[][];
  communities: { id: string; label: string; color: string; nodeIds: string[] }[];
}

function extractPrefixCommunity(id: string): string {
  // Match patterns like `svc_auth_api` -> `auth`, `auth-token` -> `auth`, `db_orders` -> `orders`
  const stripped = id.replace(/^(svc|service|db|api)[_-]/i, '');
  const match = stripped.match(/^([a-zA-Z]+)/);
  if (match && match[1].length >= 2) {
    return match[1].toLowerCase();
  }
  return 'core';
}

function hashColorIndex(label: string): number {
  let hash = 0;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  }
  return hash % NEBULA_PALETTE.length;
}

/**
 * Constructs a Graphology DirectedGraph, computes Louvain/prefix communities,
 * centrality (PageRank), Tarjan SCCs, and migration risk scores.
 */
export function buildTopologyGraph(
  parsed: ParsedGraphData,
  groupingMode: CommunityGroupingMode = 'louvain'
): BuiltTopology {
  const graph = new DirectedGraph<ServiceNode, ServiceEdge>();
  const undirected = new UndirectedGraph();

  // Deep clone nodes so callers can safely mutate store copies
  const nodes: ServiceNode[] = parsed.nodes.map((n) => ({ ...n }));
  const edges: ServiceEdge[] = parsed.edges.map((e) => ({ ...e }));

  for (const node of nodes) {
    graph.addNode(node.id, node);
    undirected.addNode(node.id);
  }

  for (const edge of edges) {
    if (!graph.hasNode(edge.source) || !graph.hasNode(edge.target)) continue;
    if (edge.source === edge.target) continue;
    if (!graph.hasDirectedEdge(edge.source, edge.target)) {
      graph.addDirectedEdgeWithKey(edge.id, edge.source, edge.target, edge);
    }
    if (!undirected.hasEdge(edge.source, edge.target)) {
      undirected.addEdge(edge.source, edge.target, { weight: edge.weight });
    }
  }

  // 1. Degrees
  let maxIn = 1;
  let maxOut = 1;
  for (const node of nodes) {
    node.inDegree = graph.inDegree(node.id);
    node.outDegree = graph.outDegree(node.id);
    if (node.inDegree > maxIn) maxIn = node.inDegree;
    if (node.outDegree > maxOut) maxOut = node.outDegree;
  }

  // 2. PageRank Centrality
  let rawCentrality: Record<string, number> = {};
  if (graph.order > 0) {
    try {
      rawCentrality = metrics.centrality.pagerank(graph as unknown as Graph, {
        getEdgeWeight: 'weight',
        alpha: 0.85,
        maxIterations: 100,
        tolerance: 1e-6,
      });
    } catch {
      for (const node of nodes) rawCentrality[node.id] = node.inDegree / maxIn;
    }
  }
  const centralityVals = Object.values(rawCentrality);
  const maxCentrality = Math.max(1e-9, ...centralityVals);
  for (const node of nodes) {
    node.centrality = Number(((rawCentrality[node.id] ?? 0) / maxCentrality).toFixed(4));
  }

  // 3. Strongly Connected Components (circular dependencies)
  const rawSccs = graph.order > 0 ? stronglyConnectedComponents(graph as unknown as Graph) : [];
  const cycles: string[][] = [];
  const nodeToScc = new Map<string, number>();

  for (const comp of rawSccs) {
    if (comp.length >= 2) {
      const sccIndex = cycles.length;
      cycles.push(comp);
      for (const id of comp) {
        nodeToScc.set(id, sccIndex);
      }
    }
  }

  for (const node of nodes) {
    node.sccId = nodeToScc.get(node.id) ?? null;
  }

  // 4. Community Detection (Louvain or Prefix)
  const communityBuckets = new Map<string, string[]>();
  if (groupingMode === 'louvain' && undirected.order > 0) {
    let assignments: Record<string, number> = {};
    try {
      assignments = undirected.size > 0 ? louvain(undirected) : {};
    } catch {
      assignments = {};
    }

    // Group node IDs per Louvain cluster id
    const clusterMembers = new Map<number, string[]>();
    for (const node of nodes) {
      const cid = assignments[node.id] ?? 0;
      if (!clusterMembers.has(cid)) clusterMembers.set(cid, []);
      clusterMembers.get(cid)!.push(node.id);
    }

    // Name each Louvain community after its dominant prefix or top-degree hub
    let idx = 0;
    for (const [, memberIds] of clusterMembers.entries()) {
      const prefixFreq = new Map<string, number>();
      let topHub = memberIds[0];
      let topDeg = -1;
      for (const id of memberIds) {
        const p = extractPrefixCommunity(id);
        prefixFreq.set(p, (prefixFreq.get(p) ?? 0) + 1);
        const deg = graph.degree(id);
        if (deg > topDeg) {
          topDeg = deg;
          topHub = id;
        }
      }
      let dominantPrefix = topHub;
      let maxCount = 0;
      for (const [p, count] of prefixFreq.entries()) {
        if (count > maxCount) {
          maxCount = count;
          dominantPrefix = p;
        }
      }
      const label =
        memberIds.length === 1
          ? memberIds[0]
          : maxCount >= 2
            ? `${dominantPrefix}-cluster`
            : `cluster-${++idx}`;

      const uniqueLabel = communityBuckets.has(label) ? `${label}-${++idx}` : label;
      communityBuckets.set(uniqueLabel, memberIds);
    }
  } else {
    for (const node of nodes) {
      const prefix = extractPrefixCommunity(node.id);
      if (!communityBuckets.has(prefix)) communityBuckets.set(prefix, []);
      communityBuckets.get(prefix)!.push(node.id);
    }
  }

  const communities: BuiltTopology['communities'] = [];
  const nodeMap: Record<string, ServiceNode> = {};
  for (const node of nodes) {
    nodeMap[node.id] = node;
  }

  let paletteIdx = 0;
  for (const [label, memberIds] of communityBuckets.entries()) {
    const color =
      groupingMode === 'prefix'
        ? NEBULA_PALETTE[hashColorIndex(label)]
        : NEBULA_PALETTE[paletteIdx % NEBULA_PALETTE.length];
    paletteIdx += 1;
    communities.push({ id: label, label, color, nodeIds: memberIds });
    for (const id of memberIds) {
      const node = nodeMap[id];
      if (node) {
        node.community = label;
        node.communityColor = color;
      }
    }
  }

  // 5. Shared DB coupling + Migration Risk Score (0-100)
  const sharedDbs = new Set(
    nodes.filter((n) => n.kind === 'database' && n.inDegree >= 2).map((n) => n.id)
  );

  for (const node of nodes) {
    const inScore = (node.inDegree / maxIn) * 40;
    const outScore = (node.outDegree / maxOut) * 15;

    let dbCoupling = 0;
    if (node.kind === 'database') {
      dbCoupling = sharedDbs.has(node.id) ? Math.min(20, node.inDegree * 4) : 0;
    } else {
      const outNeighbors = graph.outNeighbors(node.id);
      const sharedUsed = outNeighbors.filter((n) => sharedDbs.has(n)).length;
      dbCoupling = Math.min(20, sharedUsed * 7);
    }

    const cycleScore = node.sccId !== null ? 20 : 0;
    const instanceScore = Math.min(5, Math.log2(node.nodeCount + 1) * 1.2);
    node.riskScore = Math.min(100, Math.round(inScore + outScore + dbCoupling + cycleScore + instanceScore));

    // Keep graph attribute reference synchronized
    graph.replaceNodeAttributes(node.id, node);
  }

  return {
    graph,
    nodes,
    edges,
    nodeMap,
    cycles,
    communities,
  };
}
