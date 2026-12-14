import React from 'react';
import { ArrowRight, Globe, Network, Shield, X } from 'lucide-react';
import { isEksZone } from '../canvas/textures';
import { useConstellationStore } from '../store/useConstellationStore';

export const EdgeTooltipCard: React.FC = () => {
  const hoveredEdgeId = useConstellationStore((s) => s.hoveredEdgeId);
  const hoveredNodeId = useConstellationStore((s) => s.hoveredNodeId);
  const selectedEdgeId = useConstellationStore((s) => s.selectedEdgeId);
  const pos = useConstellationStore((s) => s.edgeHoverScreenPos);
  const edges = useConstellationStore((s) => s.topology.edges);
  const nodeMap = useConstellationStore((s) => s.topology.nodeMap);
  const selectEdge = useConstellationStore((s) => s.selectEdge);
  const theme = useConstellationStore((s) => s.theme);

  if (hoveredNodeId) return null;
  const activeId = selectedEdgeId ?? hoveredEdgeId;
  if (!activeId) return null;

  const edge = edges.find((e) => e.id === activeId);
  if (!edge) return null;

  const src = nodeMap[edge.source];
  const tgt = nodeMap[edge.target];
  const srcEks = src ? isEksZone(src.status) : false;
  const tgtEks = tgt ? isEksZone(tgt.status) : false;
  const isCrossZone = srcEks !== tgtEks;
  const isDark = theme === 'dark';

  const left = pos
    ? Math.max(12, Math.min(window.innerWidth - 330, pos.x + 14))
    : Math.max(12, window.innerWidth * 0.5 - 155);
  const top = pos
    ? Math.max(68, Math.min(window.innerHeight - 200, pos.y + 14))
    : 84;

  return (
    <div
      data-testid="edge-tooltip-card"
      style={{ left, top }}
      className={`${
        selectedEdgeId ? 'pointer-events-auto' : 'pointer-events-none'
      } fixed z-40 w-80 rounded-xl p-3 text-xs shadow-2xl ${
        isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="font-mono-code text-[11px] font-semibold flex items-center gap-1.5 flex-wrap">
          <span className={srcEks ? 'text-teal-300' : 'text-amber-300'}>{edge.source}</span>
          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
          <span className={tgtEks ? 'text-teal-300' : 'text-amber-300'}>{edge.target}</span>
        </div>
        {selectedEdgeId && (
          <button
            onClick={() => selectEdge(null)}
            className="text-slate-400 hover:text-white cursor-pointer shrink-0"
            aria-label="Close edge details"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="mt-1 text-[11px] text-slate-300">
        <span className="font-mono-code">{edge.source}</span> calls{' '}
        <span className="font-mono-code">{edge.target}</span>
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
            isCrossZone
              ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
              : 'border-slate-500/35 bg-slate-800/70 text-slate-300'
          }`}
        >
          {isCrossZone
            ? `Cross-Zone (${srcEks ? 'EKS' : 'EC2'} → ${tgtEks ? 'EKS' : 'EC2'})`
            : `Same Zone (${srcEks ? 'EKS' : 'EC2'})`}
        </span>
        {edge.asymmetric && (
          <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200">
            Asymmetric link
          </span>
        )}
      </div>

      {isCrossZone && (
        <div className="mt-2.5 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 space-y-1 text-[10px] text-amber-100/90">
          <div className="font-semibold text-amber-200">Required changes for cross-zone call:</div>
          <div className="flex items-start gap-1.5">
            <Network className="w-3 h-3 text-amber-300 shrink-0 mt-0.5" />
            <span>
              <strong>Network path:</strong> Route across VPC subnets / ALB / NLB or PrivateLink.
            </span>
          </div>
          <div className="flex items-start gap-1.5">
            <Shield className="w-3 h-3 text-amber-300 shrink-0 mt-0.5" />
            <span>
              <strong>Security Group / NetworkPolicy:</strong> Authorize EKS pod/NAT CIDR &amp; target port.
            </span>
          </div>
          <div className="flex items-start gap-1.5">
            <Globe className="w-3 h-3 text-amber-300 shrink-0 mt-0.5" />
            <span>
              <strong>DNS / Discovery:</strong> Use Ingress / Route 53 endpoint instead of localhost/cluster-local DNS.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
