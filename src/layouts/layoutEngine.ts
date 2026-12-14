import { ServiceEdge, ServiceNode } from '../types/graph';
import { LayoutResult, ViewMode } from '../types/layout';
import { computeClusterBubblesLayout } from './clusterBubbles';
import { computeConstellationLayout } from './constellation';
import { computeFlowLineageLayout } from './flowLineage';
import { computeHierarchyLayout } from './hierarchy';

export interface LayoutComputeParams {
  viewMode: ViewMode;
  nodes: ServiceNode[];
  edges: ServiceEdge[];
  communities: { id: string; label: string; color: string; nodeIds: string[] }[];
  selectedNodeId: string | null;
}

/**
 * Computes coordinates and edge routing for all 4 views:
 * Constellation (default), Flow (callers left -> dependencies right), Hierarchy, and Bubbles.
 */
export function computeLayoutForView(params: LayoutComputeParams): LayoutResult {
  const { viewMode, nodes, edges, communities, selectedNodeId } = params;
  switch (viewMode) {
    case 'flow':
      return computeFlowLineageLayout(nodes, edges, selectedNodeId);
    case 'hierarchy':
      return computeHierarchyLayout(nodes, edges, communities);
    case 'bubbles':
      return computeClusterBubblesLayout(nodes, edges, communities);
    case 'constellation':
    default:
      return computeConstellationLayout(nodes, edges, communities);
  }
}
