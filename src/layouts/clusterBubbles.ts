import * as d3 from 'd3';
import { isEksZone } from '../canvas/textures';
import { ServiceEdge, ServiceNode } from '../types/graph';
import { ClusterRibbon, CommunityHull, LayoutResult, NodePosition } from '../types/layout';
import { nodeVisualRadius } from './constellation';

interface PackedCircle extends d3.SimulationNodeDatum {
  x: number;
  y: number;
  r: number;
  nodeId: string;
}

interface ZoneCluster {
  key: string;
  communityId: string;
  label: string;
  color: string;
  zone: 'ec2' | 'eks';
  nodes: ServiceNode[];
  innerPositions: Record<string, { dx: number; dy: number; r: number }>;
  r: number;
  totalInstances: number;
  x: number;
  y: number;
}

function packZoneClusters(clusters: ZoneCluster[], side: 'ec2' | 'eks', minCenterDist: number) {
  if (clusters.length === 0) return;

  const packInput = clusters.map((c) => ({
    key: c.key,
    r: c.r + 22,
    x: 0,
    y: 0,
  }));
  d3.packSiblings(packInput);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of packInput) {
    minX = Math.min(minX, p.x - p.r);
    maxX = Math.max(maxX, p.x + p.r);
    minY = Math.min(minY, p.y - p.r);
    maxY = Math.max(maxY, p.y + p.r);
  }
  const midY = (minY + maxY) * 0.5;
  const shiftX =
    side === 'ec2'
      ? -minCenterDist - maxX
      : minCenterDist - minX;

  const byKey = new Map(packInput.map((p) => [p.key, p]));
  for (const c of clusters) {
    const packed = byKey.get(c.key);
    if (packed) {
      c.x = packed.x + shiftX;
      c.y = packed.y - midY;
    }
  }
}

/**
 * Computes two-zone Cluster Bubbles layout:
 * - Packs services/databases inside (community, zone) bubbles
 * - Places EC2 bubbles on the left (x < 0) and EKS bubbles on the right (x > 0)
 * - Aggregates cross-bubble edges into thick weighted ribbons with blended end colors
 */
export function computeClusterBubblesLayout(
  nodes: ServiceNode[],
  edges: ServiceEdge[],
  communities: { id: string; label: string; color: string; nodeIds: string[] }[]
): LayoutResult {
  if (nodes.length === 0) {
    return { positions: {}, hulls: [], ribbons: [] };
  }

  const commColorMap = new Map<string, string>();
  const commLabelMap = new Map<string, string>();
  for (const c of communities) {
    commColorMap.set(c.id, c.color);
    commLabelMap.set(c.id, c.label);
  }

  const bucketMap = new Map<string, ZoneCluster>();
  const nodeClusterKey = new Map<string, string>();

  for (const node of nodes) {
    const zone: 'ec2' | 'eks' = isEksZone(node.status) ? 'eks' : 'ec2';
    const commId = node.community || 'core';
    const key = `${commId}__${zone}`;
    nodeClusterKey.set(node.id, key);

    let cluster = bucketMap.get(key);
    if (!cluster) {
      cluster = {
        key,
        communityId: commId,
        label: commLabelMap.get(commId) ?? commId,
        color: zone === 'eks' ? '#2DD4BF' : commColorMap.get(commId) ?? '#F59E0B',
        zone,
        nodes: [],
        innerPositions: {},
        r: 48,
        totalInstances: 0,
        x: 0,
        y: 0,
      };
      bucketMap.set(key, cluster);
    }
    cluster.nodes.push(node);
    cluster.totalInstances += node.nodeCount;
  }

  // Pack nodes cleanly inside each bubble
  for (const cluster of bucketMap.values()) {
    const circles: PackedCircle[] = cluster.nodes.map((n) => ({
      nodeId: n.id,
      r: nodeVisualRadius(n) + 8,
      x: 0,
      y: 0,
    }));
    d3.packSiblings(circles);

    let maxDist = 28;
    for (const c of circles) {
      const dist = Math.hypot(c.x, c.y) + c.r;
      if (dist > maxDist) maxDist = dist;
      cluster.innerPositions[c.nodeId] = {
        dx: c.x,
        dy: c.y,
        r: nodeVisualRadius(nodes.find((n) => n.id === c.nodeId)!),
      };
    }
    cluster.r = Math.max(46, maxDist + 14);
  }

  const ec2Clusters = [...bucketMap.values()].filter((c) => c.zone === 'ec2');
  const eksClusters = [...bucketMap.values()].filter((c) => c.zone === 'eks');
  const minZoneMargin = nodes.length > 300 ? 180 : 120;

  packZoneClusters(ec2Clusters, 'ec2', minZoneMargin);
  packZoneClusters(eksClusters, 'eks', minZoneMargin);

  const positions: Record<string, NodePosition> = {};
  const hulls: CommunityHull[] = [];
  const clusterByKey = new Map<string, ZoneCluster>();

  for (const c of [...ec2Clusters, ...eksClusters]) {
    clusterByKey.set(c.key, c);
    for (const n of c.nodes) {
      const inner = c.innerPositions[n.id];
      positions[n.id] = {
        x: c.x + inner.dx,
        y: c.y + inner.dy,
        radius: inner.r,
      };
    }
    hulls.push({
      id: c.key,
      label: `${c.label} (${c.zone === 'eks' ? 'EKS' : 'EC2'})`,
      color: c.zone === 'eks' ? '#2DD4BF' : c.color,
      cx: c.x,
      cy: c.y,
      radius: c.r,
      nodeCount: c.nodes.length,
      totalInstances: c.totalInstances,
      zone: c.zone,
    });
  }

  // Aggregate edges into thick inter-bubble ribbons
  const ribbonWeights = new Map<string, { a: string; b: string; weight: number }>();
  for (const edge of edges) {
    const ka = nodeClusterKey.get(edge.source);
    const kb = nodeClusterKey.get(edge.target);
    if (!ka || !kb || ka === kb) continue;
    const pairKey = ka < kb ? `${ka}|||${kb}` : `${kb}|||${ka}`;
    const existing = ribbonWeights.get(pairKey);
    if (existing) {
      existing.weight += edge.weight;
    } else {
      ribbonWeights.set(pairKey, { a: ka, b: kb, weight: edge.weight });
    }
  }

  const ribbons: ClusterRibbon[] = [];
  let idx = 0;
  for (const [pairKey, info] of ribbonWeights.entries()) {
    const ca = clusterByKey.get(info.a);
    const cb = clusterByKey.get(info.b);
    if (!ca || !cb) continue;
    const mx = (ca.x + cb.x) * 0.5;
    const my = (ca.y + cb.y) * 0.5;
    const dx = cb.x - ca.x;
    const dy = cb.y - ca.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const arch = ((idx % 2 === 0 ? 1 : -1) * Math.min(90, len * 0.16));
    ribbons.push({
      id: `ribbon-${pairKey}`,
      sourceCommunity: ca.key,
      targetCommunity: cb.key,
      sourceColor: ca.color,
      targetColor: cb.color,
      weight: info.weight,
      x1: ca.x,
      y1: ca.y,
      x2: cb.x,
      y2: cb.y,
      cx: mx - (dy / len) * arch,
      cy: my + (dx / len) * arch,
    });
    idx++;
  }

  return { positions, hulls, ribbons };
}
