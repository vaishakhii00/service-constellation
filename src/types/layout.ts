export type ViewMode = 'constellation' | 'flow' | 'hierarchy' | 'bubbles';

export interface Point2D {
  x: number;
  y: number;
}

export interface NodePosition extends Point2D {
  radius?: number;
  tier?: number;
}

export interface CommunityHull {
  id: string;
  label: string;
  color: string;
  cx: number;
  cy: number;
  radius: number;
  nodeCount: number;
  totalInstances: number;
  zone?: 'ec2' | 'eks';
}

export interface ClusterRibbon {
  id: string;
  sourceCommunity: string;
  targetCommunity: string;
  sourceColor: string;
  targetColor: string;
  weight: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
}

export interface LayoutResult {
  positions: Record<string, NodePosition>;
  hulls: CommunityHull[];
  ribbons: ClusterRibbon[];
  edgeCurves?: Record<string, { cx1: number; cy1: number; cx2: number; cy2: number }>;
}
