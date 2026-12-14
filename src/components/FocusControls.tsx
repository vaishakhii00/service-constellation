import React from 'react';
import { Flame, Route, X } from 'lucide-react';
import { useConstellationStore } from '../store/useConstellationStore';

export const FocusControls: React.FC = () => {
  const selectedNodeId = useConstellationStore((s) => s.selectedNodeId);
  const selectNode = useConstellationStore((s) => s.selectNode);
  const focusDepth = useConstellationStore((s) => s.focusDepth);
  const setFocusDepth = useConstellationStore((s) => s.setFocusDepth);
  const triggerBlastRadius = useConstellationStore((s) => s.triggerBlastRadius);
  const blastResult = useConstellationStore((s) => s.blastResult);
  const clearBlastRadius = useConstellationStore((s) => s.clearBlastRadius);
  const pathResult = useConstellationStore((s) => s.pathResult);
  const pathFromId = useConstellationStore((s) => s.pathFromId);
  const pathToId = useConstellationStore((s) => s.pathToId);
  const clearPath = useConstellationStore((s) => s.clearPath);
  const theme = useConstellationStore((s) => s.theme);

  if (!selectedNodeId && !blastResult && !pathResult) {
    return null;
  }

  const glass = theme === 'dark' ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900';

  return (
    <>
      <div className="pointer-events-none fixed left-3 top-16 z-20 flex flex-col gap-2 max-w-[260px]">
        {selectedNodeId && (
          <div
            className={`pointer-events-auto ${glass} rounded-xl p-3 flex flex-col gap-2.5`}
            data-testid="focus-lens-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Focus Lens</div>
                <div className="truncate font-mono-code text-xs font-semibold text-cyan-300">
                  {selectedNodeId}
                </div>
              </div>
              <button
                onClick={() => {
                  selectNode(null);
                  clearBlastRadius();
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
                title="Clear Focus (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1.5 text-orange-300">
                <span className="h-2 w-2 rounded-full bg-orange-400" />
                Callers
              </span>
              <span className="flex items-center gap-1.5 text-cyan-300">
                <span className="h-2 w-2 rounded-full bg-cyan-400" />
                Dependencies
              </span>
            </div>

            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Hop Depth</span>
                <span className="font-mono-code text-cyan-300">
                  {focusDepth} {focusDepth === 1 ? 'hop' : 'hops'}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                value={focusDepth}
                onChange={(e) => setFocusDepth(Number(e.target.value))}
                className="accent-cyan-400 cursor-pointer"
                data-testid="focus-depth-slider"
              />
            </label>

            <button
              onClick={() => triggerBlastRadius(selectedNodeId)}
              data-testid="blast-radius-button"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/25 transition cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" />
              Blast Radius
            </button>
          </div>
        )}

        {blastResult && (
          <div
            className={`pointer-events-auto ${glass} rounded-xl p-3 border-rose-500/40 flex flex-col gap-1.5`}
            data-testid="blast-radius-counter"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                <Flame className="w-3.5 h-3.5" />
                Impact: {blastResult.originId}
              </span>
              <button
                onClick={clearBlastRadius}
                className="rounded p-0.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
              <div className="rounded-lg bg-rose-500/10 py-1.5 px-1">
                <div className="font-mono-code text-sm font-bold text-rose-300">
                  {blastResult.impactedServices}
                </div>
                <div className="text-[10px] text-slate-400">Services</div>
              </div>
              <div className="rounded-lg bg-rose-500/10 py-1.5 px-1">
                <div className="font-mono-code text-sm font-bold text-amber-300">
                  {blastResult.impactedDatabases}
                </div>
                <div className="text-[10px] text-slate-400">DBs</div>
              </div>
              <div className="rounded-lg bg-rose-500/10 py-1.5 px-1">
                <div className="font-mono-code text-sm font-bold text-slate-200">
                  {blastResult.impactedInstances}
                </div>
                <div className="text-[10px] text-slate-400">Nodes</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {pathResult && (
        <div
          className={`pointer-events-auto fixed top-16 left-1/2 -translate-x-1/2 z-20 max-w-md ${glass} rounded-xl px-3.5 py-2.5 border-yellow-400/40 flex flex-col gap-1`}
          data-testid="path-tracer-banner"
        >
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-yellow-200">
              <Route className="w-3.5 h-3.5 text-yellow-300" />
              Shortest Path · {pathResult.found ? `${pathResult.hops} hops` : 'No path'}
            </span>
            <button
              onClick={clearPath}
              className="rounded p-0.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="text-[11px] font-mono-code text-slate-200 break-words">
            {pathResult.found
              ? pathResult.nodeIds.join(' → ')
              : `No dependency path between ${pathFromId} and ${pathToId}.`}
          </div>
        </div>
      )}
    </>
  );
};
