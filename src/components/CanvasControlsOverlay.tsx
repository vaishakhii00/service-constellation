import React, { useEffect } from 'react';
import {
  Filter,
  FlaskConical,
  Maximize2,
  RotateCcw,
  Route,
  Users,
  X,
} from 'lucide-react';
import { useConstellationStore } from '../store/useConstellationStore';

export const CanvasControlsOverlay: React.FC = () => {
  const theme = useConstellationStore((s) => s.theme);
  const dockOpen = useConstellationStore((s) => s.dockOpen);
  const setDockOpen = useConstellationStore((s) => s.setDockOpen);

  const fitAllCamera = useConstellationStore((s) => s.fitAllCamera);
  const resetLayoutPositions = useConstellationStore((s) => s.resetLayoutPositions);
  const pathPickMode = useConstellationStore((s) => s.pathPickMode);
  const togglePathPickMode = useConstellationStore((s) => s.togglePathPickMode);

  const multiSelectedIds = useConstellationStore((s) => s.multiSelectedIds);
  const clearMultiSelect = useConstellationStore((s) => s.clearMultiSelect);
  const simulateBatchMove = useConstellationStore((s) => s.simulateBatchMove);

  const selectedCommunityId = useConstellationStore((s) => s.selectedCommunityId);
  const selectCommunity = useConstellationStore((s) => s.selectCommunity);
  const communities = useConstellationStore((s) => s.topology.communities);
  const setFilters = useConstellationStore((s) => s.setFilters);

  const simHintDismissed = useConstellationStore((s) => s.simHintDismissed);
  const dismissSimHint = useConstellationStore((s) => s.dismissSimHint);
  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const tourOpen = useConstellationStore((s) => s.tourOpen);

  const actionToast = useConstellationStore((s) => s.actionToast);
  const dismissToast = useConstellationStore((s) => s.dismissToast);

  useEffect(() => {
    if (!actionToast) return;
    const t = window.setTimeout(() => {
      dismissToast();
    }, 2800);
    return () => window.clearTimeout(t);
  }, [actionToast, dismissToast]);

  const glass = theme === 'dark' ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900';

  const activeCommunity = selectedCommunityId
    ? communities.find((c) => c.id === selectedCommunityId || c.label === selectedCommunityId)
    : null;

  return (
    <>
      {/* Subtle first-run Simulate pointer hint (auto-hides once dismissed or Simulation active) */}
      {!simHintDismissed && !simulationMode && !tourOpen && !dockOpen && (
        <div
          data-testid="first-run-sim-hint"
          className="fixed right-4 top-16 z-20 flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-950/90 px-3 py-2 text-[11px] text-amber-100 shadow-xl backdrop-blur-md"
        >
          <FlaskConical className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>
            Want to test moving services? Open <strong>Simulate</strong> without changing Excel.
          </span>
          <button
            onClick={() => {
              dismissSimHint();
              setDockOpen(true, 'simulate');
            }}
            className="rounded-md bg-amber-400/25 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-400/40 cursor-pointer"
          >
            Open
          </button>
          <button
            onClick={dismissSimHint}
            className="text-amber-300/70 hover:text-white cursor-pointer"
            aria-label="Dismiss hint"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Bottom-left compact Canvas Action Bar */}
      <div className="pointer-events-auto fixed bottom-3 left-3 z-20 flex items-center gap-1.5">
        <button
          onClick={fitAllCamera}
          data-testid="fit-all-btn"
          className={`${glass} rounded-xl px-2.5 py-1.5 text-[11px] font-medium flex items-center gap-1.5 hover:border-cyan-400/50 cursor-pointer`}
          title="Fit all visible services into view (or double-click empty canvas)"
        >
          <Maximize2 className="w-3.5 h-3.5 text-cyan-300" />
          Fit all
        </button>
        <button
          onClick={resetLayoutPositions}
          data-testid="reset-layout-btn"
          className={`${glass} rounded-xl px-2.5 py-1.5 text-[11px] font-medium flex items-center gap-1.5 hover:border-cyan-400/50 cursor-pointer`}
          title="Clear pinned positions and recompute layout"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-300" />
          Reset layout
        </button>
        <button
          onClick={togglePathPickMode}
          data-testid="trace-path-btn"
          className={`${glass} rounded-xl px-2.5 py-1.5 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer ${
            pathPickMode
              ? 'border-yellow-400/70 bg-yellow-500/20 text-yellow-200'
              : 'hover:border-yellow-400/50'
          }`}
          title="Click two services to trace the shortest dependency path"
        >
          <Route className="w-3.5 h-3.5 text-yellow-300" />
          {pathPickMode ? 'Pick 2 nodes...' : 'Trace path'}
        </button>
      </div>

      {/* Progressive Multi-Select Batch Action Pill */}
      {multiSelectedIds.length > 0 && (
        <div
          data-testid="multi-select-bar"
          className={`pointer-events-auto fixed bottom-3 z-30 left-1/2 -translate-x-1/2 ${glass} border-cyan-400/60 rounded-full px-3.5 py-1.5 flex items-center gap-2 text-xs shadow-2xl`}
        >
          <span className="font-mono-code font-semibold text-cyan-200">
            {multiSelectedIds.length} selected
          </span>
          <button
            onClick={() => simulateBatchMove(multiSelectedIds, 'eks')}
            data-testid="multi-sim-move-btn"
            className="rounded-full border border-amber-400/60 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/35 cursor-pointer"
          >
            Simulate moving {multiSelectedIds.length} services → EKS
          </button>
          <button
            onClick={clearMultiSelect}
            className="text-slate-400 hover:text-white cursor-pointer"
            title="Clear selection"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Progressive Community Group Action Pill */}
      {activeCommunity && multiSelectedIds.length === 0 && (
        <div
          data-testid="community-action-bar"
          className={`pointer-events-auto fixed bottom-3 z-30 left-1/2 -translate-x-1/2 ${glass} border-indigo-400/50 rounded-full px-3.5 py-1.5 flex items-center gap-2 text-xs shadow-2xl`}
        >
          <Users className="w-3.5 h-3.5 text-indigo-300" />
          <span className="font-semibold text-indigo-200">
            {activeCommunity.label} ({activeCommunity.nodeIds.length})
          </span>
          <button
            onClick={() => setFilters({ community: activeCommunity.id })}
            data-testid="isolate-community-btn"
            className="rounded-full border border-indigo-400/45 bg-indigo-500/20 px-2.5 py-0.5 text-[11px] text-indigo-100 hover:bg-indigo-500/35 flex items-center gap-1 cursor-pointer"
          >
            <Filter className="w-3 h-3" />
            Show only this group
          </button>
          <button
            onClick={() => simulateBatchMove(activeCommunity.nodeIds, 'eks')}
            data-testid="simulate-community-btn"
            className="rounded-full border border-amber-400/55 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/35 cursor-pointer"
          >
            Simulate moving this group → EKS
          </button>
          <button
            onClick={() => selectCommunity(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Clear group selection"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Transient Action Toast */}
      {actionToast && (
        <div
          key={actionToast.id}
          data-testid="action-toast"
          className={`pointer-events-auto fixed bottom-14 left-1/2 -translate-x-1/2 z-40 rounded-full border px-3.5 py-1 text-[11px] font-medium shadow-xl backdrop-blur-md ${
            actionToast.tone === 'amber'
              ? 'border-amber-400/60 bg-amber-950/90 text-amber-100'
              : actionToast.tone === 'rose'
                ? 'border-rose-400/60 bg-rose-950/90 text-rose-100'
                : 'border-cyan-400/50 bg-slate-900/95 text-cyan-100'
          }`}
        >
          {actionToast.message}
        </div>
      )}
    </>
  );
};
