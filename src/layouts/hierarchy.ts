import { isEksZone } from '../canvas/textures';
import { ServiceEdge, ServiceNode } from '../types/graph';
import { LayoutResult, NodePosition } from '../types/layout';
import { nodeVisualRadius } from './constellation';

/**
 * Two-Zone Hierarchy layout:
 * - Vertical axis = topological dependency tier (ingress at top -> databases at bottom)
 * - Horizontal axis = EC2 zone on the left (x < -80), EKS zone on the right (x > +80)
 */
export function computeHierarchyLayout(
  nodes: ServiceNode[],
  edges: ServiceEdge[],
  _communities: { id: string; label: string; color: string; nodeIds: string[] }[]
): LayoutResult {
  if (nodes.length === 0) {
    return { positions: {}, hulls: [], ribbons: [] };
  }

  const outMap = new Map<string, string[]>();
  const inCount = new Map<string, number>();
  for (const n of nodes) {
    outMap.set(n.id, []);
    inCount.set(n.id, 0);
  }
  for (const e of edges) {
    if (!outMap.has(e.source) || !outMap.has(e.target)) continue;
    outMap.get(e.source)!.push(e.target);
    inCount.set(e.target, (inCount.get(e.target) ?? 0) + 1);
  }

  const tierMap = new Map<string, number>();
  const roots = nodes.filter((n) => (inCount.get(n.id) ?? 0) === 0).map((n) => n.id);
  const queue: { id: string; tier: number }[] = roots.map((id) => ({ id, tier: 0 }));
  for (const r of roots) tierMap.set(r, 0);

  const visitCounts = new Map<string, number>();
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const visits = (visitCounts.get(curr.id) ?? 0) + 1;
    if (visits > nodes.length) continue;
    visitCounts.set(curr.id, visits);

    for (const next of outMap.get(curr.id) ?? []) {
      const nextTier = Math.min(8, curr.tier + 1);
      if ((tierMap.get(next) ?? -1) < nextTier) {
        tierMap.set(next, nextTier);
        queue.push({ id: next, tier: nextTier });
      }
    }
  }

  let maxServiceTier = 1;
  for (const n of nodes) {
    if (!tierMap.has(n.id)) tierMap.set(n.id, 2);
    if (n.kind === 'service') {
      maxServiceTier = Math.max(maxServiceTier, tierMap.get(n.id)!);
    }
  }
  for (const n of nodes) {
    if (n.kind === 'database') {
      tierMap.set(n.id, maxServiceTier + 1);
    }
  }

  const tiers = new Map<number, ServiceNode[]>();
  for (const n of nodes) {
    const t = tierMap.get(n.id) ?? 0;
    if (!tiers.has(t)) tiers.set(t, []);
    tiers.get(t)!.push(n);
  }

  const sortedTiers = [...tiers.keys()].sort((a, b) => a - b);
  const tierSpacingY = 135;
  const startY = -((sortedTiers.length - 1) * tierSpacingY) * 0.5;
  const positions: Record<string, NodePosition> = {};

  sortedTiers.forEach((t, tierIdx) => {
    const rowNodes = tiers.get(t)!;
    const ec2Side = rowNodes
      .filter((n) => !isEksZone(n.status))
      .sort((a, b) => a.community.localeCompare(b.community) || a.id.localeCompare(b.id));
    const eksSide = rowNodes
      .filter((n) => isEksZone(n.status))
      .sort((a, b) => a.community.localeCompare(b.community) || a.id.localeCompare(b.id));

    const baseY = startY + tierIdx * tierSpacingY;
    const spacing = 104;

    ec2Side.forEach((n, idx) => {
      const staggerY = (idx % 2 === 0 ? -1 : 1) * (ec2Side.length > 4 ? 18 : 0);
      positions[n.id] = {
        x: -120 - (ec2Side.length - 1 - idx) * spacing,
        y: baseY + staggerY,
        radius: nodeVisualRadius(n),
        tier: tierIdx,
      };
    });

    eksSide.forEach((n, idx) => {
      const staggerY = (idx % 2 === 0 ? -1 : 1) * (eksSide.length > 4 ? 18 : 0);
      positions[n.id] = {
        x: 120 + idx * spacing,
        y: baseY + staggerY,
        radius: nodeVisualRadius(n),
        tier: tierIdx,
      };
    });
  });

  return { positions, hulls: [], ribbons: [] };
}
