import Graph, { DirectedGraph } from 'graphology';
import { bidirectional } from 'graphology-shortest-path/unweighted';
import { ServiceEdge, ServiceNode } from '../types/graph';

export interface PathTraceResult {
  found: boolean;
  directed: boolean;
  nodeIds: string[];
  edgeIds: string[];
  hops: number;
}

/**
 * Finds the shortest directed path between `fromId` and `toId`.
 * Falls back to undirected shortest path if no directed path exists, marking `directed: false`.
 */
export function traceShortestPath(
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  fromId: string,
  toId: string
): PathTraceResult {
  if (!graph.hasNode(fromId) || !graph.hasNode(toId)) {
    return { found: false, directed: false, nodeIds: [], edgeIds: [], hops: 0 };
  }
  if (fromId === toId) {
    return { found: true, directed: true, nodeIds: [fromId], edgeIds: [], hops: 0 };
  }

  // BFS directed path first
  const directedPath = findDirectedShortestPath(graph, fromId, toId);
  if (directedPath) {
    const edgeIds: string[] = [];
    for (let i = 0; i < directedPath.length - 1; i++) {
      const edgeKey = graph.edge(directedPath[i], directedPath[i + 1]);
      if (edgeKey) edgeIds.push(edgeKey);
    }
    return {
      found: true,
      directed: true,
      nodeIds: directedPath,
      edgeIds,
      hops: directedPath.length - 1,
    };
  }

  // Fallback: undirected traversal using Graphology shortest path
  const undirectedPath = bidirectional(graph as unknown as Graph, fromId, toId);
  if (undirectedPath && undirectedPath.length > 0) {
    const edgeIds: string[] = [];
    for (let i = 0; i < undirectedPath.length - 1; i++) {
      const a = undirectedPath[i];
      const b = undirectedPath[i + 1];
      const forward = graph.edge(a, b);
      const backward = graph.edge(b, a);
      if (forward) edgeIds.push(forward);
      else if (backward) edgeIds.push(backward);
    }
    return {
      found: true,
      directed: false,
      nodeIds: undirectedPath,
      edgeIds,
      hops: undirectedPath.length - 1,
    };
  }

  return { found: false, directed: false, nodeIds: [], edgeIds: [], hops: 0 };
}

function findDirectedShortestPath(
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  fromId: string,
  toId: string
): string[] | null {
  const queue: string[] = [fromId];
  const parent = new Map<string, string | null>([[fromId, null]]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const next of graph.outNeighbors(curr)) {
      if (parent.has(next)) continue;
      parent.set(next, curr);
      if (next === toId) {
        const path: string[] = [];
        let cursor: string | null = toId;
        while (cursor !== null) {
          path.push(cursor);
          cursor = parent.get(cursor) ?? null;
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}
