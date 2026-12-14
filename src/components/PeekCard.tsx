import React from 'react';
import { Database, Server } from 'lucide-react';
import { STATUS_HEX } from '../canvas/textures';
import { useConstellationStore } from '../store/useConstellationStore';

export const PeekCard: React.FC = () => {
  const hoveredId = useConstellationStore((s) => s.hoveredNodeId);
  const hoveredEdgeId = useConstellationStore((s) => s.hoveredEdgeId);
  const selectedEdgeId = useConstellationStore((s) => s.selectedEdgeId);
  const pos = useConstellationStore((s) => s.hoverScreenPos);
  const nodeMap = useConstellationStore((s) => s.topology.nodeMap);
  const theme = useConstellationStore((s) => s.theme);

  if (!hoveredId || !pos || hoveredEdgeId || selectedEdgeId) return null;
  const node = nodeMap[hoveredId];
  if (!node) return null;

  const isDark = theme === 'dark';
  const totalDeg = Math.max(1, node.inDegree + node.outDegree);
  const inPct = Math.round((node.inDegree / totalDeg) * 100);
  const outPct = 100 - inPct;

  const left = Math.min(window.innerWidth - 260, pos.x + 16);
  const top = Math.min(window.innerHeight - 150, pos.y + 16);

  return (
    <div
      className={`pointer-events-none fixed z-40 w-60 rounded-xl p-3 transition-opacity duration-100 ${
        isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900'
      }`}
      style={{ left, top }}
      data-testid="hover-peek-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {node.kind === 'database' ? (
            <Database className="w-4 h-4 text-indigo-400 shrink-0" />
          ) : (
            <Server className="w-4 h-4 text-cyan-400 shrink-0" />
          )}
          <span className="truncate font-mono-code text-xs font-semibold">{node.id}</span>
        </div>
        <span
          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono-code font-semibold uppercase"
          style={{
            color: STATUS_HEX[node.status],
            backgroundColor: `${STATUS_HEX[node.status]}20`,
          }}
        >
          {node.status}
        </span>
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
        <span>{node.community}</span>
        <span className="font-mono-code text-slate-300">{node.nodeCount} nodes</span>
      </div>

      <div className="mt-2.5">
        <div className="flex justify-between text-[10px] font-mono-code mb-1">
          <span className="text-orange-300">IN {node.inDegree}</span>
          <span className="text-slate-400">Risk {node.riskScore}</span>
          <span className="text-cyan-300">OUT {node.outDegree}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-700/60 flex">
          <div className="h-full bg-orange-400" style={{ width: `${inPct}%` }} />
          <div className="h-full bg-cyan-400" style={{ width: `${outPct}%` }} />
        </div>
      </div>
    </div>
  );
};
