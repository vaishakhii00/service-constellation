import { ServiceEdge, ServiceNode } from '../types/graph';
import { LayoutResult, NodePosition } from '../types/layout';
import { nodeVisualRadius } from './constellation';

/**
 * Two-sided Orange-to-Teal Flow Lineage layout:
 * - When a node is selected: callers sit on the LEFT (amber/orange), selected center,
 *   and dependencies sit on the RIGHT (cyan/teal) with smooth S-curve Bezier handles.
 * - When nothing is selected: arranges the entire dependency lineage left-to-right
 *   (edge callers on left -> core services -> databases on right).
 */
export function computeFlowLineageLayout(
  nodes: ServiceNode[],
  edges: ServiceEdge[],
  selectedNodeId: string | null
): LayoutResult {
  if (nodes.length === 0) {
    return { positions: {}, hulls: [], ribbons: [] };
  }

  const positions: Record<string, NodePosition> = {};
  const edgeCurves: Record<string, { cx1: number; cy1: number; cx2: number; cy2: number }> = {};

  if (selectedNodeId && nodes.some((n) => n.id === selectedNodeId)) {
    // Focused two-sided lineage around selectedNodeId
    const inAdj = new Map<string, string[]>();
    const outAdj = new Map<string, string[]>();
    for (const n of nodes) {
      inAdj.set(n.id, []);
      outAdj.set(n.id, []);
    }
    for (const e of edges) {
      inAdj.get(e.target)?.push(e.source);
      outAdj.get(e.source)?.push(e.target);
    }

    const leftDepth = new Map<string, number>();
    const lq: { id: string; d: number }[] = [{ id: selectedNodeId, d: 0 }];
    const lSeen = new Set([selectedNodeId]);
    while (lq.length > 0) {
      const curr = lq.shift()!;
      if (curr.d >= 3) continue;
      for (const caller of inAdj.get(curr.id) ?? []) {
        if (!lSeen.has(caller)) {
          lSeen.add(caller);
          leftDepth.set(caller, curr.d + 1);
          lq.push({ id: caller, d: curr.d + 1 });
        }
      }
    }

    const rightDepth = new Map<string, number>();
    const rq: { id: string; d: number }[] = [{ id: selectedNodeId, d: 0 }];
    const rSeen = new Set([selectedNodeId]);
    while (rq.length > 0) {
      const curr = rq.shift()!;
      if (curr.d >= 3) continue;
      for (const dep of outAdj.get(curr.id) ?? []) {
        if (!rSeen.has(dep) && !leftDepth.has(dep)) {
          rSeen.add(dep);
          rightDepth.set(dep, curr.d + 1);
          rq.push({ id: dep, d: curr.d + 1 });
        }
      }
    }

    // Center selected node
    const centerNode = nodes.find((n) => n.id === selectedNodeId)!;
    positions[selectedNodeId] = { x: 0, y: 0, radius: nodeVisualRadius(centerNode) };

    const placeColumn = (colNodes: ServiceNode[], xPos: number) => {
      const gapY = Math.max(54, Math.min(88, 680 / Math.max(1, colNodes.length)));
      const startY = -((colNodes.length - 1) * gapY) * 0.5;
      colNodes.forEach((n, idx) => {
        positions[n.id] = {
          x: xPos + (idx % 2 === 0 ? -12 : 12),
          y: startY + idx * gapY,
          radius: nodeVisualRadius(n),
        };
      });
    };

    for (let d = 1; d <= 3; d++) {
      const lCol = nodes.filter((n) => leftDepth.get(n.id) === d);
      if (lCol.length > 0) placeColumn(lCol, -d * 270);
      const rCol = nodes.filter((n) => rightDepth.get(n.id) === d);
      if (rCol.length > 0) placeColumn(rCol, d * 270);
    }

    // Remaining peripheral nodes arranged cleanly in a lower arc
    const unplaced = nodes.filter((n) => !positions[n.id]);
    const cols = Math.max(1, Math.ceil(Math.sqrt(unplaced.length * 2)));
    unplaced.forEach((n, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      positions[n.id] = {
        x: (col - (cols - 1) * 0.5) * 115,
        y: 440 + row * 85,
        radius: nodeVisualRadius(n),
      };
    });
  } else {
    // Global left-to-right lineage columns: Ingress/Callers (Left) -> Services -> Databases (Right)
    const colOf = new Map<string, number>();
    const outAdj = new Map<string, string[]>();
    const inDeg = new Map<string, number>();
    for (const n of nodes) {
      outAdj.set(n.id, []);
      inDeg.set(n.id, 0);
    }
    for (const e of edges) {
      outAdj.get(e.source)?.push(e.target);
      inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
    }

    const q = nodes
      .filter((n) => (inDeg.get(n.id) ?? 0) === 0)
      .map((n) => ({ id: n.id, c: 0 }));
    for (const item of q) colOf.set(item.id, 0);

    const visits = new Map<string, number>();
    while (q.length > 0) {
      const curr = q.shift()!;
      const v = (visits.get(curr.id) ?? 0) + 1;
      if (v > nodes.length) continue;
      visits.set(curr.id, v);
      for (const next of outAdj.get(curr.id) ?? []) {
        const nextC = Math.min(5, curr.c + 1);
        if ((colOf.get(next) ?? -1) < nextC) {
          colOf.set(next, nextC);
          q.push({ id: next, c: nextC });
        }
      }
    }

    let maxSvcCol = 2;
    for (const n of nodes) {
      if (!colOf.has(n.id)) colOf.set(n.id, 2);
      if (n.kind === 'service') maxSvcCol = Math.max(maxSvcCol, colOf.get(n.id)!);
    }
    for (const n of nodes) {
      if (n.kind === 'database') colOf.set(n.id, maxSvcCol + 1);
    }

    const buckets = new Map<number, ServiceNode[]>();
    for (const n of nodes) {
      const c = colOf.get(n.id) ?? 0;
      if (!buckets.has(c)) buckets.set(c, []);
      buckets.get(c)!.push(n);
    }

    const cols = [...buckets.keys()].sort((a, b) => a - b);
    const colSpacing = 280;
    const startX = -((cols.length - 1) * colSpacing) * 0.5;

    cols.forEach((c, cIdx) => {
      const list = buckets.get(c)!.sort((a, b) => a.community.localeCompare(b.community));
      const gapY = Math.max(54, Math.min(82, 820 / Math.max(1, list.length)));
      const startY = -((list.length - 1) * gapY) * 0.5;
      list.forEach((n, rIdx) => {
        positions[n.id] = {
          x: startX + cIdx * colSpacing + (rIdx % 2 === 0 ? -14 : 14),
          y: startY + rIdx * gapY,
          radius: nodeVisualRadius(n),
        };
      });
    });
  }

  // Compute luminous S-curve cubic Bezier handles for every edge
  for (const e of edges) {
    const p0 = positions[e.source];
    const p1 = positions[e.target];
    if (!p0 || !p1) continue;
    const dx = Math.max(90, Math.abs(p1.x - p0.x) * 0.48);
    const dir = p1.x >= p0.x ? 1 : -1;
    edgeCurves[e.id] = {
      cx1: p0.x + dx * dir,
      cy1: p0.y,
      cx2: p1.x - dx * dir,
      cy2: p1.y,
    };
  }

  return { positions, hulls: [], ribbons: [], edgeCurves };
}
