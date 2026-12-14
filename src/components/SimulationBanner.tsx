import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FlaskConical,
  ListChecks,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { STATUS_LABELS } from '../canvas/textures';
import { useConstellationStore } from '../store/useConstellationStore';

export const SimulationBanner: React.FC = () => {
  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const realStatuses = useConstellationStore((s) => s.realStatuses);
  const simulatedStatuses = useConstellationStore((s) => s.simulatedStatuses);
  const simMoveOrder = useConstellationStore((s) => s.simMoveOrder);
  const simUndoStack = useConstellationStore((s) => s.simUndoStack);
  const simRedoStack = useConstellationStore((s) => s.simRedoStack);
  const simNotice = useConstellationStore((s) => s.simNotice);
  const setSimNotice = useConstellationStore((s) => s.setSimNotice);
  const simDiffOpen = useConstellationStore((s) => s.simDiffOpen);
  const setSimDiffOpen = useConstellationStore((s) => s.setSimDiffOpen);
  const undoSimulation = useConstellationStore((s) => s.undoSimulation);
  const redoSimulation = useConstellationStore((s) => s.redoSimulation);
  const resetSimulation = useConstellationStore((s) => s.resetSimulation);
  const toggleSimulationMode = useConstellationStore((s) => s.toggleSimulationMode);
  const simulateStatusChange = useConstellationStore((s) => s.simulateStatusChange);
  const selectNode = useConstellationStore((s) => s.selectNode);
  const crossEnvWarnings = useConstellationStore((s) => s.crossEnvWarnings);
  const nextBestSuggestion = useConstellationStore((s) => s.nextBestSuggestion);
  const customPlanWarnings = useConstellationStore((s) => s.customPlanWarnings);
  const analysis = useConstellationStore((s) => s.analysis);
  const dockOpen = useConstellationStore((s) => s.dockOpen);

  const [copiedOrder, setCopiedOrder] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  const orderedMoves = useMemo(() => {
    const keys = new Set(Object.keys(simulatedStatuses));
    const list: { id: string; real: string; sim: string }[] = [];
    for (const id of simMoveOrder) {
      if (keys.has(id)) {
        list.push({
          id,
          real: STATUS_LABELS[realStatuses[id] ?? 'ec2'],
          sim: STATUS_LABELS[simulatedStatuses[id]],
        });
        keys.delete(id);
      }
    }
    for (const id of keys) {
      list.push({
        id,
        real: STATUS_LABELS[realStatuses[id] ?? 'ec2'],
        sim: STATUS_LABELS[simulatedStatuses[id]],
      });
    }
    return list;
  }, [simulatedStatuses, simMoveOrder, realStatuses]);

  if (!simulationMode) return null;

  const moveCount = orderedMoves.length;

  const handleCopyOrderList = async () => {
    const lines = orderedMoves.map(
      (m, idx) => `${idx + 1}. ${m.id} (${m.real} -> ${m.sim})`
    );
    const payload =
      lines.length > 0
        ? `Simulated Migration Order (${lines.length} moves):\n${lines.join('\n')}`
        : 'No simulated moves yet.';
    try {
      await navigator.clipboard?.writeText(payload);
    } catch {
      // ignore clipboard errors in headless/http contexts
    }
    setCopiedOrder(true);
    setTimeout(() => setCopiedOrder(false), 1800);
  };

  return (
    <>
      {/* Distinct viewport border indicating temporary simulation state */}
      <div className="pointer-events-none fixed inset-0 z-20 border-2 border-amber-400/50" />

      <div
        className={`pointer-events-auto fixed top-15 z-40 flex flex-col items-center gap-1.5 transition-[left,right] duration-200 left-1/2 -translate-x-1/2 ${
          dockOpen ? 'lg:-ml-28' : ''
        }`}
      >
        <div
          className="flex flex-nowrap items-center justify-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-950/95 px-3 py-1 text-[11px] text-amber-100 shadow-xl backdrop-blur-md whitespace-nowrap"
          data-testid="simulation-mode-banner"
        >
          <FlaskConical className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="font-medium text-amber-100">
            Simulation: changes are temporary and never saved to the Excel file
          </span>

          <span
            className="rounded-full bg-amber-400/20 border border-amber-400/45 px-2 py-0.5 font-mono-code text-[10px] font-bold text-amber-200"
            data-testid="simulated-moves-badge"
          >
            {moveCount} move{moveCount === 1 ? '' : 's'}
          </span>

          <span
            className="rounded-full bg-slate-900/70 border border-amber-400/30 px-2 py-0.5 font-mono-code text-[10px] text-amber-200"
            data-testid="sim-cross-env-count"
          >
            {crossEnvWarnings.length} cross-env
          </span>

          <div className="h-3.5 w-px bg-amber-400/30 mx-0.5" />

          <button
            onClick={undoSimulation}
            disabled={simUndoStack.length === 0}
            className="rounded p-1 hover:bg-amber-400/20 disabled:opacity-35 cursor-pointer"
            title="Undo (Ctrl/Cmd+Z)"
            data-testid="sim-undo-btn"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redoSimulation}
            disabled={simRedoStack.length === 0}
            className="rounded p-1 hover:bg-amber-400/20 disabled:opacity-35 cursor-pointer"
            title="Redo (Ctrl/Cmd+Shift+Z)"
            data-testid="sim-redo-btn"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={resetSimulation}
            disabled={moveCount === 0}
            className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] hover:bg-amber-400/20 disabled:opacity-35 cursor-pointer"
            data-testid="sim-reset-btn"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
          <button
            onClick={() => setSimDiffOpen(!simDiffOpen)}
            data-testid="toggle-sim-diff-btn"
            className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
              simDiffOpen
                ? 'border-amber-300 bg-amber-400/30 text-white'
                : 'border-amber-400/40 bg-amber-500/15 text-amber-100 hover:bg-amber-400/25'
            }`}
          >
            <ListChecks className="w-3 h-3" />
            Diff ({moveCount})
          </button>
          <button
            onClick={() => {
              if (moveCount > 0) setConfirmExitOpen(true);
              else toggleSimulationMode(true);
            }}
            data-testid="sim-exit-btn"
            className="flex items-center gap-1 rounded-md bg-amber-400/20 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-400/35 cursor-pointer"
            title="Exit Simulation and discard temporary changes"
          >
            <X className="w-3 h-3" />
            Exit
          </button>
        </div>

        {/* Notice / Stays on EC2 Refusal Toast */}
        {simNotice && (
          <div
            data-testid="sim-notice-banner"
            className="flex items-center gap-2 rounded-full border border-rose-400/60 bg-slate-950/95 px-3 py-1 text-[11px] text-rose-200 shadow-lg"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>{simNotice}</span>
            <button
              onClick={() => setSimNotice(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Expandable Simulation Diff & Live Impact Drawer */}
        {simDiffOpen && (
          <div
            data-testid="simulation-diff-panel"
            className="w-[460px] max-w-[94vw] rounded-2xl border border-amber-400/45 bg-slate-950/95 p-3.5 text-xs text-slate-100 shadow-2xl backdrop-blur-xl flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-display text-xs font-semibold text-amber-200">
                  Simulation Diff vs Real State ({moveCount})
                </div>
                <div className="text-[10px] text-slate-400">
                  Temporary moves in applied order · real Excel state untouched
                </div>
              </div>
              <button
                onClick={handleCopyOrderList}
                disabled={moveCount === 0}
                data-testid="copy-sim-order-btn"
                className="flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer"
              >
                {copiedOrder ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedOrder ? 'Copied!' : 'Copy simulated order as list'}
              </button>
            </div>

            {moveCount === 0 ? (
              <div className="rounded-xl border border-slate-700/60 bg-slate-900/50 p-2.5 text-[11px] text-slate-400">
                Drag any non-locked service across the EC2 ↔ EKS divider, click <strong>Simulate move</strong> in Details, or apply a wave to start simulating.
              </div>
            ) : (
              <div className="max-h-36 overflow-y-auto space-y-1">
                {orderedMoves.map((m, idx) => (
                  <div
                    key={m.id}
                    data-testid={`sim-diff-row-${m.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-700/60 bg-slate-900/65 px-2.5 py-1.5 text-[11px]"
                  >
                    <button
                      onClick={() => selectNode(m.id, true)}
                      className="flex items-center gap-1.5 font-mono-code text-cyan-200 hover:underline cursor-pointer truncate"
                    >
                      <span className="text-slate-500">{idx + 1}.</span>
                      <span>{m.id}</span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] text-slate-400">
                        {m.real} → <strong className="text-amber-200">{m.sim}</strong>
                      </span>
                      <button
                        onClick={() =>
                          simulateStatusChange(m.id, realStatuses[m.id] ?? 'ec2')
                        }
                        className="text-[10px] text-rose-300 hover:underline cursor-pointer"
                        title="Revert this service back to real status"
                      >
                        Revert
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Live Simulated Impact Readout */}
            <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-slate-800">
              <div className="rounded-lg border border-slate-700/60 bg-slate-900/50 p-2">
                <div className="font-semibold text-emerald-300 flex items-center gap-1 mb-0.5">
                  <Sparkles className="w-3 h-3" />
                  Live Next Best Service
                </div>
                {nextBestSuggestion ? (
                  <button
                    onClick={() => selectNode(nextBestSuggestion.nodeId, true)}
                    className="font-mono-code text-slate-100 hover:underline text-left cursor-pointer"
                  >
                    {nextBestSuggestion.nodeId} ({nextBestSuggestion.riskLevel})
                  </button>
                ) : (
                  <span className="text-slate-400">All eligible on EKS</span>
                )}
              </div>

              <div className="rounded-lg border border-slate-700/60 bg-slate-900/50 p-2">
                <div className="font-semibold text-amber-300 mb-0.5">
                  Live Warnings
                </div>
                <div className="text-slate-300">
                  {crossEnvWarnings.length} cross-env · {analysis.sharedDatabases.length} shared DBs ·{' '}
                  {analysis.cycles.length} cycles
                  {customPlanWarnings.length > 0 ? ` · ${customPlanWarnings.length} plan issues` : ''}
                </div>
              </div>
            </div>

            {crossEnvWarnings.length > 0 && (
              <div className="max-h-24 overflow-y-auto rounded-lg border border-amber-500/25 bg-amber-500/5 p-2 space-y-0.5 text-[10px] text-amber-100/90">
                {crossEnvWarnings.slice(0, 6).map((w) => (
                  <div key={w.edgeId}>• {w.message}</div>
                ))}
                {crossEnvWarnings.length > 6 && (
                  <div className="text-amber-300/70">
                    + {crossEnvWarnings.length - 6} more cross-env calls
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Discard confirmation when clicking Exit inside Simulation Banner */}
      {confirmExitOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          data-testid="banner-discard-confirm-modal"
        >
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/45 bg-slate-900 p-4 text-xs text-slate-100 shadow-2xl">
            <h4 className="font-display text-sm font-semibold text-amber-200 mb-1.5">
              Discard {moveCount} temporary simulated move{moveCount === 1 ? '' : 's'}?
            </h4>
            <p className="text-[11px] text-slate-300 leading-relaxed mb-3">
              Simulation changes are temporary and never saved to the Excel file. Exiting now discards them.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmExitOpen(false)}
                className="rounded-lg border border-slate-600 px-3 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Keep Simulating
              </button>
              <button
                onClick={() => {
                  setConfirmExitOpen(false);
                  toggleSimulationMode(true);
                }}
                data-testid="banner-confirm-discard-btn"
                className="rounded-lg border border-amber-400/60 bg-amber-500/25 px-3 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/35 cursor-pointer"
              >
                Discard &amp; Exit
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
