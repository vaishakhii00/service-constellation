import { DirectedGraph } from 'graphology';
import {
  GraphFilters,
  MigrationStatus,
  ServiceEdge,
  ServiceNode,
} from '../types/graph';

export interface FocusSubgraph {
  active: boolean;
  originId: string | null;
  inboundNodes: Set<string>;
  outboundNodes: Set<string>;
  inboundEdges: Set<string>;
  outboundEdges: Set<string>;
}

/**
 * Computes effective status per node.
 */
export function computeEffectiveStatuses(
  nodes: ServiceNode[]
): Record<string, MigrationStatus> {
  const map: Record<string, MigrationStatus> = {};
  for (const n of nodes) map[n.id] = n.status;
  return map;
}

/**
 * Computes which nodes and edges pass current UI filters & hidden list.
 */
export function computeFilteredIds(
  nodes: ServiceNode[],
  edges: ServiceEdge[],
  filters: GraphFilters,
  hiddenIds: string[],
  effectiveStatuses: Record<string, MigrationStatus>
): { visibleNodes: Set<string>; visibleEdges: Set<string> } {
  const hiddenSet = new Set(hiddenIds);
  const statusSet = new Set(filters.statuses);
  const query = filters.search.trim().toLowerCase();

  const visibleNodes = new Set<string>();
  for (const n of nodes) {
    if (hiddenSet.has(n.id)) continue;
    if (filters.kind !== 'all' && n.kind !== filters.kind) continue;

    const st = effectiveStatuses[n.id] ?? n.status;
    if (!statusSet.has(st)) continue;

    if (n.nodeCount < filters.nodeCountRange[0] || n.nodeCount > filters.nodeCountRange[1]) {
      continue;
    }
    if (filters.community !== 'all' && n.community !== filters.community) continue;
    if (filters.onlyCircular && n.sccId === null) continue;
    if (filters.onlyOrphans && (n.inDegree > 0 || n.outDegree > 0)) continue;
    if (query && !n.id.toLowerCase().includes(query) && !n.community.toLowerCase().includes(query)) {
      continue;
    }

    visibleNodes.add(n.id);
  }

  const visibleEdges = new Set<string>();
  for (const e of edges) {
    if (e.weight < filters.minEdgeWeight) continue;
    if (visibleNodes.has(e.source) && visibleNodes.has(e.target)) {
      visibleEdges.add(e.id);
    }
  }

  return { visibleNodes, visibleEdges };
}

/**
 * Computes inbound (callers) and outbound (dependencies) BFS branches up to `depth` hops.
 */
export function computeFocusSubgraph(
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  selectedNodeId: string | null,
  depth: number
): FocusSubgraph {
  if (!selectedNodeId || !graph.hasNode(selectedNodeId)) {
    return {
      active: false,
      originId: null,
      inboundNodes: new Set(),
      outboundNodes: new Set(),
      inboundEdges: new Set(),
      outboundEdges: new Set(),
    };
  }

  const inboundNodes = new Set<string>();
  const outboundNodes = new Set<string>();
  const inboundEdges = new Set<string>();
  const outboundEdges = new Set<string>();

  // BFS Inbound (upstream callers)
  const inQ: { id: string; d: number }[] = [{ id: selectedNodeId, d: 0 }];
  const inVisited = new Set<string>([selectedNodeId]);
  while (inQ.length > 0) {
    const curr = inQ.shift()!;
    if (curr.d >= depth) continue;
    for (const caller of graph.inNeighbors(curr.id)) {
      const edgeKey = graph.edge(caller, curr.id);
      if (edgeKey) inboundEdges.add(edgeKey);
      inboundNodes.add(caller);
      if (!inVisited.has(caller)) {
        inVisited.add(caller);
        inQ.push({ id: caller, d: curr.d + 1 });
      }
    }
  }

  // BFS Outbound (downstream dependencies)
  const outQ: { id: string; d: number }[] = [{ id: selectedNodeId, d: 0 }];
  const outVisited = new Set<string>([selectedNodeId]);
  while (outQ.length > 0) {
    const curr = outQ.shift()!;
    if (curr.d >= depth) continue;
    for (const dep of graph.outNeighbors(curr.id)) {
      const edgeKey = graph.edge(curr.id, dep);
      if (edgeKey) outboundEdges.add(edgeKey);
      outboundNodes.add(dep);
      if (!outVisited.has(dep)) {
        outVisited.add(dep);
        outQ.push({ id: dep, d: curr.d + 1 });
      }
    }
  }

  return {
    active: true,
    originId: selectedNodeId,
    inboundNodes,
    outboundNodes,
    inboundEdges,
    outboundEdges,
  };
}
