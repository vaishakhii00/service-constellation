import { Texture } from 'pixi.js';
import { MigrationStatus } from '../types/graph';

export const STATUS_COLORS: Record<MigrationStatus, number> = {
  ec2: 0xf59e0b,            // Warm Amber
  'in-progress': 0x38bdf8,  // Sky Blue
  eks: 0x2dd4bf,            // Cool Cyan/Teal
  'stays-on-ec2': 0x94a3b8, // Locked Slate/Silver-Amber
};

export const STATUS_HEX: Record<MigrationStatus, string> = {
  ec2: '#F59E0B',
  'in-progress': '#38BDF8',
  eks: '#2DD4BF',
  'stays-on-ec2': '#94A3B8',
};

export const STATUS_LABELS: Record<MigrationStatus, string> = {
  ec2: 'EC2',
  'in-progress': 'In Progress',
  eks: 'EKS',
  'stays-on-ec2': 'Stays on EC2',
};

export function isEksZone(status: MigrationStatus): boolean {
  return status === 'eks';
}

export const FOCUS_INBOUND_COLOR = 0xfb923c;  // Warm Amber/Orange for callers
export const FOCUS_OUTBOUND_COLOR = 0x22d3ee; // Electric Cyan for dependencies
export const PATH_HIGHLIGHT_COLOR = 0xfef08a; // Starlight Gold for shortest path

function makeRadialCanvas(size: number, stops: [number, string][]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export interface TextureAtlas {
  glowWhite: Texture;
  nebulaWhite: Texture;
  particleDot: Texture;
  discWhite: Texture;
  ringWhite: Texture;
  destroy: () => void;
}

/**
 * Generates reusable pre-baked radial textures so WebGL draws thousands of glowing
 * stars, particles, and nebulae at 60fps via hardware tinting without blur shaders.
 */
export function createTextureAtlas(): TextureAtlas {
  const glowCanvas = makeRadialCanvas(128, [
    [0, 'rgba(255,255,255,1)'],
    [0.18, 'rgba(255,255,255,0.75)'],
    [0.45, 'rgba(255,255,255,0.22)'],
    [1, 'rgba(255,255,255,0)'],
  ]);

  const nebulaCanvas = makeRadialCanvas(256, [
    [0, 'rgba(255,255,255,0.28)'],
    [0.45, 'rgba(255,255,255,0.12)'],
    [0.78, 'rgba(255,255,255,0.03)'],
    [1, 'rgba(255,255,255,0)'],
  ]);

  const particleCanvas = makeRadialCanvas(32, [
    [0, 'rgba(255,255,255,1)'],
    [0.4, 'rgba(255,255,255,0.85)'],
    [1, 'rgba(255,255,255,0)'],
  ]);

  const discCanvas = document.createElement('canvas');
  discCanvas.width = 64;
  discCanvas.height = 64;
  const dCtx = discCanvas.getContext('2d')!;
  dCtx.fillStyle = '#ffffff';
  dCtx.beginPath();
  dCtx.arc(32, 32, 28, 0, Math.PI * 2);
  dCtx.fill();

  const ringCanvas = document.createElement('canvas');
  ringCanvas.width = 64;
  ringCanvas.height = 64;
  const rCtx = ringCanvas.getContext('2d')!;
  rCtx.strokeStyle = '#ffffff';
  rCtx.lineWidth = 3.5;
  rCtx.beginPath();
  rCtx.ellipse(32, 32, 29, 14, 0, 0, Math.PI * 2);
  rCtx.stroke();

  const glowWhite = Texture.from(glowCanvas);
  const nebulaWhite = Texture.from(nebulaCanvas);
  const particleDot = Texture.from(particleCanvas);
  const discWhite = Texture.from(discCanvas);
  const ringWhite = Texture.from(ringCanvas);

  return {
    glowWhite,
    nebulaWhite,
    particleDot,
    discWhite,
    ringWhite,
    destroy: () => {
      glowWhite.destroy(true);
      nebulaWhite.destroy(true);
      particleDot.destroy(true);
      discWhite.destroy(true);
      ringWhite.destroy(true);
    },
  };
}

export function hexStringToNumber(hex: string): number {
  const clean = hex.replace('#', '');
  const parsed = parseInt(clean, 16);
  return Number.isNaN(parsed) ? 0x38bdf8 : parsed;
}
