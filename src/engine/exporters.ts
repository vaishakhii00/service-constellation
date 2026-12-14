import { STATUS_HEX } from '../canvas/textures';
import { CustomWaveEntry, MigrationWave, ServiceEdge, ServiceNode } from '../types/graph';
import { NodePosition } from '../types/layout';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportPngSnapshot(theme: 'dark' | 'light'): boolean {
  const win = window as unknown as {
    __constellationExtractCanvas?: () => HTMLCanvasElement;
    __constellationCanvas?: HTMLCanvasElement;
  };
  const srcCanvas = win.__constellationExtractCanvas?.() ?? win.__constellationCanvas;
  if (!srcCanvas) return false;

  const out = document.createElement('canvas');
  out.width = srcCanvas.width;
  out.height = srcCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return false;

  ctx.fillStyle = theme === 'dark' ? '#05070D' : '#F1F5F9';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(srcCanvas, 0, 0);

  out.toBlob((blob) => {
    if (blob) triggerDownload(blob, `service-constellation-${Date.now()}.png`);
  }, 'image/png');
  return true;
}

export function exportSvgSnapshot(
  nodes: ServiceNode[],
  edges: ServiceEdge[],
  positions: Record<string, NodePosition>,
  theme: 'dark' | 'light'
) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const n of nodes) {
    const p = positions[n.id];
    if (!p) continue;
    minX = Math.min(minX, p.x - 80);
    maxX = Math.max(maxX, p.x + 80);
    minY = Math.min(minY, p.y - 80);
    maxY = Math.max(maxY, p.y + 80);
  }
  if (!Number.isFinite(minX)) {
    minX = -400;
    maxX = 400;
    minY = -300;
    maxY = 300;
  }

  const width = Math.max(800, Math.round(maxX - minX));
  const height = Math.max(600, Math.round(maxY - minY));
  const bg = theme === 'dark' ? '#05070D' : '#F8FAFC';
  const labelColor = theme === 'dark' ? '#E2E8F0' : '#0F172A';

  const edgeLines = edges
    .map((e) => {
      const p0 = positions[e.source];
      const p1 = positions[e.target];
      if (!p0 || !p1) return '';
      const mx = (p0.x + p1.x) * 0.5 - (p1.y - p0.y) * 0.16;
      const my = (p0.y + p1.y) * 0.5 + (p1.x - p0.x) * 0.16;
      return `<path d="M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}" fill="none" stroke="#38BDF8" stroke-opacity="0.32" stroke-width="${Math.min(4, 1 + e.weight * 0.5)}" />`;
    })
    .join('\n');

  const nodeCircles = nodes
    .map((n) => {
      const p = positions[n.id];
      if (!p) return '';
      const r = p.radius ?? (n.kind === 'database' ? 18 : 11);
      const fill = STATUS_HEX[n.status];
      const ring =
        n.kind === 'database'
          ? `<ellipse cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" rx="${(r + 8).toFixed(1)}" ry="${((r + 8) * 0.45).toFixed(1)}" fill="none" stroke="${fill}" stroke-opacity="0.65" stroke-width="1.5" />`
          : '';
      return `${ring}<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" fill-opacity="0.92" /><text x="${p.x.toFixed(1)}" y="${(p.y + r + 14).toFixed(1)}" text-anchor="middle" font-family="monospace" font-size="11" fill="${labelColor}">${n.id}</text>`;
    })
    .join('\n');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(0)} ${minY.toFixed(0)} ${width} ${height}" width="${width}" height="${height}">
  <rect x="${minX.toFixed(0)}" y="${minY.toFixed(0)}" width="${width}" height="${height}" fill="${bg}" />
  <g>${edgeLines}</g>
  <g>${nodeCircles}</g>
</svg>`;

  triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `service-constellation-${Date.now()}.svg`);
}

export function exportGraphJson(nodes: ServiceNode[], edges: ServiceEdge[]) {
  const payload = JSON.stringify({ exportedAt: new Date().toISOString(), nodes, edges }, null, 2);
  triggerDownload(new Blob([payload], { type: 'application/json' }), `constellation-graph-${Date.now()}.json`);
}

export function exportWavesCsv(waves: MigrationWave[], nodeMap: Record<string, ServiceNode>) {
  const rows = ['wave,order,id,kind,status,node_count,in_degree,out_degree,risk_score,community'];
  waves.forEach((w) => {
    w.nodeIds.forEach((id, idx) => {
      const n = nodeMap[id];
      if (!n) return;
      rows.push(
        [w.index, idx + 1, n.id, n.kind, n.status, n.nodeCount, n.inDegree, n.outDegree, n.riskScore, n.community].join(',')
      );
    });
  });
  triggerDownload(new Blob([rows.join('\n')], { type: 'text/csv' }), `migration-waves-${Date.now()}.csv`);
}

export function exportCustomWavesCsv(customWaves: CustomWaveEntry[], waveNames: string[]) {
  const esc = (v: string | number | undefined) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const orderedNames = [...waveNames];
  for (const e of customWaves) {
    if (!orderedNames.includes(e.wave)) orderedNames.push(e.wave);
  }
  const rows = ['wave,order,service,planned_date,notes'];
  for (const wName of orderedNames) {
    const items = customWaves
      .filter((e) => e.wave === wName && e.service.trim())
      .sort((a, b) => a.order - b.order);
    items.forEach((item, idx) => {
      rows.push(
        [esc(wName), idx + 1, esc(item.service), esc(item.plannedDate), esc(item.notes)].join(',')
      );
    });
  }
  triggerDownload(new Blob([rows.join('\n')], { type: 'text/csv' }), `my-migration-plan-${Date.now()}.csv`);
}

