import * as d3 from 'd3';
import { isEksZone } from '../canvas/textures';
import { ServiceEdge, ServiceNode } from '../types/graph';
import { CommunityHull, LayoutResult, NodePosition } from '../types/layout';

interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  kind: ServiceNode['kind'];
  nodeCount: number;
  community: string;
  inEks: boolean;
  targetX: number;
  targetY: number;
  radius: number;
}

interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  weight: number;
  isDbEdge: boolean;
  sameZone: boolean;
}

function seededAngle(index: number): number {
  return index * 2.399963229728653;
}

export function nodeVisualRadius(node: ServiceNode): number {
  const base = node.kind === 'database' ? 18 : 10;
  const countBoost = Math.min(10, Math.sqrt(node.nodeCount) * 2.1);
  const degreeBoost = Math.min(7, (node.inDegree + node.outDegree) * 0.45);
  return base + countBoost + degreeBoost;
}

/**
 * Two-Zone Constellation Layout:
 * - Left Zone (x < 0): AWS EC2 (EC2, In Progress, Stays on EC2)
 * - Right Zone (x > 0): EKS / Kubernetes (EKS)
 * Communities cohere within each zone, and databases gently attract callers in the same zone.
 */
export function computeConstellationLayout(
  nodes: ServiceNode[],
  edges: ServiceEdge[],
  communities: { id: string; label: string; color: string; nodeIds: string[] }[]
): LayoutResult {
  if (nodes.length === 0) {
    return { positions: {}, hulls: [], ribbons: [] };
  }

  const zoneOffset = Math.max(340, Math.min(820, Math.sqrt(nodes.length) * 30));
  const commIndex = new Map<string, number>();
  communities.forEach((c, idx) => commIndex.set(c.id, idx));

  const commCount = Math.max(1, communities.length);

  const simNodes: SimNode[] = nodes.map((n, i) => {
    const inEks = isEksZone(n.status);
    const cIdx = commIndex.get(n.community) ?? 0;
    const zoneCenterX = inEks ? zoneOffset : -zoneOffset;
    const bandY = ((cIdx / commCount) - 0.5) * Math.max(520, Math.sqrt(nodes.length) * 76);
    const angle = seededAngle(i + 7);
    const jitterR = 30 + ((i * 23) % 90);
    const targetX = zoneCenterX + Math.cos(angle) * 70;
    const targetY = bandY;

    return {
      id: n.id,
      kind: n.kind,
      nodeCount: n.nodeCount,
      community: n.community,
      inEks,
      x: targetX + Math.cos(angle) * jitterR,
      y: targetY + Math.sin(angle) * jitterR,
      targetX,
      targetY,
      radius: nodeVisualRadius(n),
    };
  });

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const simNodeIds = new Set(simNodes.map((n) => n.id));
  const simLinks: SimLink[] = edges
    .filter((e) => simNodeIds.has(e.source) && simNodeIds.has(e.target))
    .map((e) => {
      const src = nodeMap.get(e.source);
      const tgt = nodeMap.get(e.target);
      const sameZone = Boolean(src && tgt && isEksZone(src.status) === isEksZone(tgt.status));
      return {
        source: e.source,
        target: e.target,
        weight: e.weight,
        isDbEdge: tgt?.kind === 'database',
        sameZone,
      };
    });

  const ticks = nodes.length > 400 ? 120 : 200;
  const chargeStrength = nodes.length > 400 ? -160 : -240;

  const sim = d3
    .forceSimulation<SimNode>(simNodes)
    .force(
      'link',
      d3
        .forceLink<SimNode, SimLink>(simLinks)
        .id((d) => d.id)
        .distance((l) => (l.sameZone ? (l.isDbEdge ? 68 : 96) : 260))
        .strength((l) => (l.sameZone ? (l.isDbEdge ? 0.5 : 0.28) : 0.03))
    )
    .force('charge', d3.forceManyBody<SimNode>().strength(chargeStrength).theta(0.9).distanceMax(520))
    .force('x', d3.forceX<SimNode>((d) => d.targetX).strength(0.32))
    .force('y', d3.forceY<SimNode>((d) => d.targetY).strength(0.16))
    .force('collide', d3.forceCollide<SimNode>((d) => d.radius + 16).iterations(2))
    .stop();

  const boundaryGap = 90;
  for (let i = 0; i < ticks; i++) {
    sim.tick();
    // Enforce clean physical separation between EC2 (left) and EKS (right) zones
    for (const sn of simNodes) {
      const minBound = boundaryGap + sn.radius;
      if (sn.inEks && (sn.x ?? 0) < minBound) {
        sn.x = minBound;
      } else if (!sn.inEks && (sn.x ?? 0) > -minBound) {
        sn.x = -minBound;
      }
    }
  }

  const positions: Record<string, NodePosition> = {};
  for (const sn of simNodes) {
    positions[sn.id] = {
      x: sn.x ?? 0,
      y: sn.y ?? 0,
      radius: sn.radius,
    };
  }

  // Keep nebulae subtle and scoped within each zone
  const hulls: CommunityHull[] = [];
  return { positions, hulls, ribbons: [] };
}

export function computeCommunityHulls(
  nodes: ServiceNode[],
  communities: { id: string; label: string; color: string; nodeIds: string[] }[],
  positions: Record<string, NodePosition>
): CommunityHull[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const hulls: CommunityHull[] = [];

  for (const comm of communities) {
    const coords = comm.nodeIds
      .map((id) => ({ id, pos: positions[id], node: nodeMap.get(id) }))
      .filter((item): item is { id: string; pos: NodePosition; node: ServiceNode } =>
        Boolean(item.pos && item.node)
      );

    if (coords.length === 0) continue;

    let sx = 0;
    let sy = 0;
    let totalInstances = 0;
    for (const item of coords) {
      sx += item.pos.x;
      sy += item.pos.y;
      totalInstances += item.node.nodeCount;
    }
    const cx = sx / coords.length;
    const cy = sy / coords.length;

    let maxDist = 60;
    for (const item of coords) {
      const d = Math.hypot(item.pos.x - cx, item.pos.y - cy) + (item.pos.radius ?? 16) + 46;
      if (d > maxDist) maxDist = d;
    }

    hulls.push({
      id: comm.id,
      label: comm.label,
      color: comm.color,
      cx,
      cy,
      radius: maxDist,
      nodeCount: coords.length,
      totalInstances,
    });
  }

  return hulls;
}
