import { DirectedGraph } from 'graphology';
import { BlastRadiusResult, ServiceEdge, ServiceNode } from '../types/graph';

/**
 * Computes the upstream blast radius ("What if `originId` goes down?")
 * using BFS along inbound edges (callers that directly or transitively depend on `originId`).
 */
export function computeBlastRadius(
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  originId: string,
  maxHops = Infinity
): BlastRadiusResult {
  if (!graph.hasNode(originId)) {
    return {
      originId,
      hopMap: {},
      waves: [],
      impactedServices: 0,
      impactedDatabases: 0,
      impactedInstances: 0,
    };
  }

  const hopMap: Record<string, number> = { [originId]: 0 };
  const waves: string[][] = [];
  const queue: { id: string; depth: number }[] = [{ id: originId, depth: 0 }];

  let impactedServices = 0;
  let impactedDatabases = 0;
  let impactedInstances = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= maxHops) continue;

    const callers = graph.inNeighbors(current.id);
    for (const callerId of callers) {
      if (hopMap[callerId] !== undefined) continue;
      const nextDepth = current.depth + 1;
      hopMap[callerId] = nextDepth;

      while (waves.length < nextDepth) {
        waves.push([]);
      }
      waves[nextDepth - 1].push(callerId);

      const attr = graph.getNodeAttributes(callerId);
      if (attr.kind === 'database') impactedDatabases += 1;
      else impactedServices += 1;
      impactedInstances += attr.nodeCount;

      queue.push({ id: callerId, depth: nextDepth });
    }
  }

  return {
    originId,
    hopMap,
    waves,
    impactedServices,
    impactedDatabases,
    impactedInstances,
  };
}
