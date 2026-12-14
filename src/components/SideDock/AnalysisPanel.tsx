import React from 'react';
import {
  AlertOctagon,
  Database,
  Download,
  FileCode2,
  FileSpreadsheet,
  Image,
  RefreshCcw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { STATUS_HEX } from '../../canvas/textures';
import {
  exportGraphJson,
  exportPngSnapshot,
  exportSvgSnapshot,
  exportWavesCsv,
} from '../../engine/exporters';
import { useConstellationStore } from '../../store/useConstellationStore';

export const AnalysisPanel: React.FC = () => {
  const analysis = useConstellationStore((s) => s.analysis);
  const topology = useConstellationStore((s) => s.topology);
  const waves = useConstellationStore((s) => s.waves);
  const layout = useConstellationStore((s) => s.layout);
  const theme = useConstellationStore((s) => s.theme);
  const selectNode = useConstellationStore((s) => s.selectNode);
  const setFilters = useConstellationStore((s) => s.setFilters);

  const total = Math.max(1, topology.nodes.length);
  const eksPct = Math.round((analysis.statusCounts.eks / total) * 100);
  const staysOnEc2Nodes = topology.nodes
    .filter((n) => n.status === 'stays-on-ec2')
    .map((n) => {
      const eksCallers = topology.graph.hasNode(n.id)
        ? topology.graph.inNeighbors(n.id).filter((c) => topology.nodeMap[c]?.status === 'eks')
        : [];
      return { id: n.id, eksCallers };
    });

  return (
    <div className="p-4 flex flex-col gap-4 text-xs" data-testid="analysis-panel">
      {/* Export Toolbar */}
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Exports
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            onClick={() => exportPngSnapshot(theme)}
            data-testid="export-png"
            className="flex flex-col items-center gap-1 rounded-lg border border-slate-500/25 bg-slate-500/10 py-1.5 hover:border-cyan-400/50 cursor-pointer"
          >
            <Image className="w-3.5 h-3.5 text-cyan-300" />
            <span className="text-[10px]">PNG</span>
          </button>
          <button
            onClick={() =>
              exportSvgSnapshot(topology.nodes, topology.edges, layout.positions, theme)
            }
            data-testid="export-svg"
            className="flex flex-col items-center gap-1 rounded-lg border border-slate-500/25 bg-slate-500/10 py-1.5 hover:border-cyan-400/50 cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5 text-indigo-300" />
            <span className="text-[10px]">SVG</span>
          </button>
          <button
            onClick={() => exportGraphJson(topology.nodes, topology.edges)}
            data-testid="export-json"
            className="flex flex-col items-center gap-1 rounded-lg border border-slate-500/25 bg-slate-500/10 py-1.5 hover:border-cyan-400/50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-300" />
            <span className="text-[10px]">JSON</span>
          </button>
          <button
            onClick={() => exportWavesCsv(waves, topology.nodeMap)}
            data-testid="export-csv"
            className="flex flex-col items-center gap-1 rounded-lg border border-slate-500/25 bg-slate-500/10 py-1.5 hover:border-cyan-400/50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-amber-300" />
            <span className="text-[10px]">CSV</span>
          </button>
        </div>
      </div>

      {/* Progress Overview */}
      <div className="rounded-xl border border-slate-500/20 bg-slate-200/60 dark:bg-slate-900/35 p-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-semibold">Migration Progress</span>
          <span className="font-mono-code text-cyan-700 dark:text-cyan-300 font-bold">
            {eksPct}% on EKS
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-300 dark:bg-slate-800 overflow-hidden flex">
          <div
            className="h-full bg-teal-500 dark:bg-teal-400"
            style={{ width: `${(analysis.statusCounts.eks / total) * 100}%` }}
          />
          <div
            className="h-full bg-sky-500 dark:bg-sky-400"
            style={{ width: `${(analysis.statusCounts['in-progress'] / total) * 100}%` }}
          />
          <div
            className="h-full bg-amber-500 dark:bg-amber-400"
            style={{ width: `${(analysis.statusCounts.ec2 / total) * 100}%` }}
          />
          <div
            className="h-full bg-slate-500 dark:bg-slate-400"
            style={{ width: `${(analysis.statusCounts['stays-on-ec2'] / total) * 100}%` }}
          />
        </div>
      </div>

      {/* Stays on EC2 Cross-Env Traffic */}
      {staysOnEc2Nodes.length > 0 && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5 flex flex-col gap-1.5">
          <div className="font-semibold text-amber-800 dark:text-amber-300">
            Stays on EC2 ({staysOnEc2Nodes.length})
          </div>
          {staysOnEc2Nodes.map((item) => (
            <button
              key={item.id}
              onClick={() => selectNode(item.id, true)}
              className="text-left text-[11px] hover:underline cursor-pointer"
            >
              <span className="font-mono-code font-semibold">{item.id}</span> stays on EC2
              {item.eksCallers.length > 0
                ? ` · called by ${item.eksCallers.length} EKS service${item.eksCallers.length === 1 ? '' : 's'} (cross-env traffic)`
                : ' · no EKS callers'}
            </button>
          ))}
        </div>
      )}

      {/* Top 10 Most Depended-On Services */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-cyan-700 dark:text-cyan-300">
          <TrendingUp className="w-3.5 h-3.5" />
          Top 10 Most Depended-On Hubs
        </div>
        <div className="flex flex-col gap-1">
          {analysis.topCentrality.map((item, idx) => (
            <button
              key={item.id}
              onClick={() => selectNode(item.id, true)}
              className="flex items-center justify-between rounded-lg bg-slate-500/10 px-2.5 py-1.5 hover:bg-cyan-500/15 transition cursor-pointer text-left"
            >
              <span className="truncate font-mono-code text-[11px]">
                <span className="text-slate-500 mr-1.5">{idx + 1}.</span>
                {item.id}
              </span>
              <span className="shrink-0 font-mono-code text-[10px] text-orange-700 dark:text-orange-300">
                {item.inDegree} callers · {Math.round(item.score * 100)}% PR
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Circular Dependencies (SCC) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-300">
            <RefreshCcw className="w-3.5 h-3.5" />
            Circular Dependencies ({analysis.cycles.length})
          </span>
          {analysis.cycles.length > 0 && (
            <button
              onClick={() => setFilters({ onlyCircular: true })}
              className="text-[10px] text-red-700 dark:text-red-300 underline cursor-pointer"
            >
              Isolate
            </button>
          )}
        </div>
        {analysis.cycles.length === 0 ? (
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            No circular dependency cycles detected.
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {analysis.cycles.map((comp, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 flex flex-wrap gap-1"
              >
                {comp.map((id) => (
                  <button
                    key={id}
                    onClick={() => selectNode(id, true)}
                    className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono-code text-[10px] text-red-800 dark:text-red-200 hover:bg-red-500/35 cursor-pointer"
                  >
                    {id}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Shared Databases */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
          <Database className="w-3.5 h-3.5" />
          Shared Databases ({analysis.sharedDatabases.length})
        </div>
        <div className="flex flex-col gap-1.5">
          {analysis.sharedDatabases.slice(0, 6).map((db) => (
            <div
              key={db.id}
              className="rounded-lg border border-indigo-500/25 bg-indigo-500/10 dark:bg-indigo-500/5 p-2"
            >
              <div className="flex items-center justify-between">
                <button
                  onClick={() => selectNode(db.id, true)}
                  className="font-mono-code text-[11px] font-semibold text-indigo-800 dark:text-indigo-200 hover:underline cursor-pointer"
                >
                  {db.id}
                </button>
                <span className="text-[10px] text-slate-600 dark:text-slate-400">
                  {db.dependents.length} callers · {db.nodeCount} nodes
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Orphans */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
          <AlertOctagon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          Orphans / Zero-Edge ({analysis.orphans.length})
        </div>
        <div className="flex flex-wrap gap-1">
          {analysis.orphans.length === 0 ? (
            <span className="text-[11px] text-slate-500">None</span>
          ) : (
            analysis.orphans.map((id) => (
              <button
                key={id}
                onClick={() => selectNode(id, true)}
                className="rounded bg-slate-500/15 px-2 py-0.5 font-mono-code text-[10px] text-slate-700 dark:text-slate-300 hover:bg-slate-500/30 cursor-pointer"
              >
                {id}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Migration Risk Score Leaderboard */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
          <ShieldAlert className="w-3.5 h-3.5" />
          Highest Migration Risk Scores
        </div>
        <div className="flex flex-col gap-1">
          {analysis.riskLeaderboard.slice(0, 8).map((r) => (
            <button
              key={r.id}
              onClick={() => selectNode(r.id, true)}
              className="flex items-center justify-between rounded-lg bg-slate-500/10 px-2.5 py-1 hover:bg-slate-500/20 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 font-mono-code text-[11px] truncate">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: STATUS_HEX[r.status] }}
                />
                {r.id}
              </span>
              <span className="font-mono-code text-[11px] font-bold text-amber-700 dark:text-amber-300">
                {r.riskScore}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
