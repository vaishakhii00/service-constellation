import { Point2D } from '../../types/layout';

export interface StarSeed {
  x: number;
  y: number;
  size: number;
  alpha: number;
  layer: number; // 0 = far, 1 = mid
  tint: number;
}

export function generateStarfield(count: number): StarSeed[] {
  const stars: StarSeed[] = [];
  const tints = [0xe2e8f0, 0xbae6fd, 0xfde68a, 0xc7d2fe];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    stars.push({
      x: (rand() - 0.5) * 4200,
      y: (rand() - 0.5) * 3200,
      size: 0.7 + rand() * 1.6,
      alpha: 0.15 + rand() * 0.55,
      layer: i % 2,
      tint: tints[i % tints.length],
    });
  }
  return stars;
}

export function quadBezierPoint(
  p0: Point2D,
  cp: Point2D,
  p1: Point2D,
  t: number
): Point2D {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * cp.y + t * t * p1.y,
  };
}

export function cubicBezierPoint(
  p0: Point2D,
  cp1: Point2D,
  cp2: Point2D,
  p1: Point2D,
  t: number
): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * cp1.x + 3 * mt * t2 * cp2.x + t2 * t * p1.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * cp1.y + 3 * mt * t2 * cp2.y + t2 * t * p1.y,
  };
}

export function computeQuadControlPoint(p0: Point2D, p1: Point2D, curvature = 0.16): Point2D {
  const mx = (p0.x + p1.x) * 0.5;
  const my = (p0.y + p1.y) * 0.5;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  return {
    x: mx - dy * curvature,
    y: my + dx * curvature,
  };
}

export function lerpColor(c1: number, c2: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;

  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;

  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return (r << 16) | (g << 8) | b;
}
