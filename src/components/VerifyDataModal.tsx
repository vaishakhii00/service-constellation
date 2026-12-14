import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Database,
  FileCheck2,
  GitBranch,
  Lock,
  Server,
  X,
} from 'lucide-react';
import { useConstellationStore } from '../store/useConstellationStore';
import {
  DataSourceMeta,
  DataVerificationSummary,
  DataWarning,
  DirectionConvention,
  ServiceEdge,
  ServiceNode,
} from '../types/graph';

export function buildDataVerificationSummary(params: {
  nodes: ServiceNode[];
  edges: ServiceEdge[];
  warnings: DataWarning[];
  dataSource: DataSourceMeta;
  directionConvention: DirectionConvention;
}): DataVerificationSummary {
  const nodeMap = new Map(params.nodes.map((n) => [n.id, n]));
  const sampleEdge =
    params.edges.find(
      (e) =>
        nodeMap.get(e.source)?.kind === 'service' && nodeMap.get(e.target)?.kind === 'database'
    ) ??
    params.edges[0] ??
    null;

  let exampleEdge: DataVerificationSummary['exampleEdge'] = null;
  if (sampleEdge) {
    const standardCaller =
      params.directionConvention === 'standard' ? sampleEdge.source : sampleEdge.target;
    const standardCallee =
      params.directionConvention === 'standard' ? sampleEdge.target : sampleEdge.source;
    exampleEdge = {
      source: sampleEdge.source,
      target: sampleEdge.target,
      standardSentence: `${standardCaller} calls ${standardCallee}`,
      flippedSentence: `${standardCallee} calls ${standardCaller}`,
    };
  }

  return {
    fileName: params.dataSource.fileName,
    sourceKind: params.dataSource.kind,
    servicesCount: params.nodes.filter((n) => n.kind === 'service').length,
    databasesCount: params.nodes.filter((n) => n.kind === 'database').length,
    edgesCount: params.edges.length,
    staysOnEc2Count: params.nodes.filter((n) => n.status === 'stays-on-ec2').length,
    warningsCount: params.warnings.length,
    exampleEdge,
  };
}

export const VerifyDataModal: React.FC = () => {
  const open = useConstellationStore((s) => s.verifyDataOpen);
  const setOpen = useConstellationStore((s) => s.setVerifyDataOpen);
  const nodes = useConstellationStore((s) => s.topology.nodes);
  const edges = useConstellationStore((s) => s.topology.edges);
  const warnings = useConstellationStore((s) => s.warnings);
  const dataSource = useConstellationStore((s) => s.dataSource);
  const directionConvention = useConstellationStore((s) => s.directionConvention);
  const setDirectionConvention = useConstellationStore((s) => s.setDirectionConvention);
  const setDockOpen = useConstellationStore((s) => s.setDockOpen);
  const theme = useConstellationStore((s) => s.theme);

  const summary = buildDataVerificationSummary({
    nodes,
    edges,
    warnings,
    dataSource,
    directionConvention,
  });

  const isDark = theme === 'dark';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            onClick={(e) => e.stopPropagation()}
            data-testid="verify-data-modal"
            className={`w-full max-w-xl rounded-2xl p-5 flex flex-col gap-4 border border-cyan-400/35 shadow-2xl ${
              isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-cyan-300 font-display text-base font-semibold">
                  <FileCheck2 className="w-4 h-4" />
                  Verify My Data
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Loaded{' '}
                  <span className="font-mono-code text-slate-200">{summary.fileName}</span> ·
                  Confirm counts and dependency direction before planning.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close Verify My Data"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 4 Key Counts */}
            <div className="grid grid-cols-4 gap-2 text-center" data-testid="verify-counts-grid">
              <div className="rounded-xl border border-slate-500/25 bg-slate-900/50 p-2.5">
                <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                  <Server className="w-3 h-3 text-cyan-400" />
                  Services
                </div>
                <div
                  className="mt-1 font-mono-code text-lg font-bold text-slate-100"
                  data-testid="verify-count-services"
                >
                  {summary.servicesCount}
                </div>
              </div>
              <div className="rounded-xl border border-slate-500/25 bg-slate-900/50 p-2.5">
                <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                  <Database className="w-3 h-3 text-indigo-400" />
                  Databases
                </div>
                <div
                  className="mt-1 font-mono-code text-lg font-bold text-slate-100"
                  data-testid="verify-count-databases"
                >
                  {summary.databasesCount}
                </div>
              </div>
              <div className="rounded-xl border border-slate-500/25 bg-slate-900/50 p-2.5">
                <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                  <GitBranch className="w-3 h-3 text-teal-400" />
                  Edges
                </div>
                <div
                  className="mt-1 font-mono-code text-lg font-bold text-slate-100"
                  data-testid="verify-count-edges"
                >
                  {summary.edgesCount}
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5">
                <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-amber-300">
                  <Lock className="w-3 h-3" />
                  Stays EC2
                </div>
                <div
                  className="mt-1 font-mono-code text-lg font-bold text-amber-200"
                  data-testid="verify-count-stays"
                >
                  {summary.staysOnEc2Count}
                </div>
              </div>
            </div>

            {/* Direction Convention Plain-Words Verification */}
            <div
              className="rounded-xl border border-slate-500/25 bg-slate-900/55 p-3 flex flex-col gap-2"
              data-testid="verify-direction-box"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Confirm Call Direction ({directionConvention === 'standard' ? 'Standard' : 'Flipped'})
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDirectionConvention(
                      directionConvention === 'standard' ? 'flipped' : 'standard'
                    )
                  }
                  data-testid="verify-flip-direction-btn"
                  className="rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                >
                  Flip Direction
                </button>
              </div>

              {summary.exampleEdge ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div
                    data-testid="verify-example-standard"
                    className={`rounded-lg border p-2 ${
                      directionConvention === 'standard'
                        ? 'border-cyan-400/55 bg-cyan-500/15 text-slate-100'
                        : 'border-slate-600/30 bg-slate-950/40 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider mb-0.5">
                      <span>Standard</span>
                      {directionConvention === 'standard' && (
                        <span className="text-cyan-300">Active</span>
                      )}
                    </div>
                    <div className="font-mono-code">"{summary.exampleEdge.standardSentence}"</div>
                  </div>
                  <div
                    data-testid="verify-example-flipped"
                    className={`rounded-lg border p-2 ${
                      directionConvention === 'flipped'
                        ? 'border-cyan-400/55 bg-cyan-500/15 text-slate-100'
                        : 'border-slate-600/30 bg-slate-950/40 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider mb-0.5">
                      <span>Flipped</span>
                      {directionConvention === 'flipped' && (
                        <span className="text-cyan-300">Active</span>
                      )}
                    </div>
                    <div className="font-mono-code">"{summary.exampleEdge.flippedSentence}"</div>
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">
                  No dependency edges found in this dataset yet.
                </div>
              )}
            </div>

            {/* Warnings Summary Bar */}
            {summary.warningsCount > 0 ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>
                    <strong>{summary.warningsCount}</strong> parser warning(s) logged with sheet
                    &amp; row numbers.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setDockOpen(true, 'warnings');
                  }}
                  data-testid="verify-view-warnings-btn"
                  className="shrink-0 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30 cursor-pointer"
                >
                  View Warnings
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Clean parse: 0 sheet or syntax warnings.</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                data-testid="verify-confirm-btn"
                className="rounded-xl border border-cyan-400/50 bg-cyan-500/25 px-4 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/35 cursor-pointer"
              >
                Looks Right · Continue
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
