import { DirectedGraph } from 'graphology';
import {
  AnalysisSummary,
  MigrationStatus,
  ServiceEdge,
  ServiceNode,
} from '../types/graph';

export function computeAnalysisSummary(
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  nodes: ServiceNode[],
  cycles: string[][]
): AnalysisSummary {
  const statusCounts: Record<MigrationStatus, number> = {
    ec2: 0,
    'in-progress': 0,
    eks: 0,
    'stays-on-ec2': 0,
  };

  for (const n of nodes) {
    statusCounts[n.status] = (statusCounts[n.status] ?? 0) + 1;
  }

  const topCentrality = [...nodes]
    .sort((a, b) => b.inDegree - a.inDegree || b.centrality - a.centrality)
    .slice(0, 10)
    .map((n) => ({
      id: n.id,
      score: n.centrality,
      inDegree: n.inDegree,
      outDegree: n.outDegree,
    }));

  const orphans = nodes
    .filter((n) => n.inDegree === 0 && n.outDegree === 0)
    .map((n) => n.id)
    .sort();

  const sharedDatabases = nodes
    .filter((n) => n.kind === 'database' && n.inDegree >= 2)
    .map((db) => ({
      id: db.id,
      dependents: graph.hasNode(db.id) ? graph.inNeighbors(db.id).sort() : [],
      nodeCount: db.nodeCount,
    }))
    .sort((a, b) => b.dependents.length - a.dependents.length);

  const riskLeaderboard = [...nodes]
    .sort((a, b) => b.riskScore - a.riskScore || b.inDegree - a.inDegree)
    .slice(0, 15)
    .map((n) => ({
      id: n.id,
      riskScore: n.riskScore,
      kind: n.kind,
      status: n.status,
    }));

  return {
    topCentrality,
    cycles,
    orphans,
    sharedDatabases,
    riskLeaderboard,
    statusCounts,
  };
}
