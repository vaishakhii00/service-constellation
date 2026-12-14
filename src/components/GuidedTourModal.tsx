import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  FlaskConical,
  Keyboard,
  Layers,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useConstellationStore } from '../store/useConstellationStore';

const TOUR_STEPS = [
  {
    title: '1. Safe Source of Truth',
    icon: <Sparkles className="w-5 h-5 text-cyan-300" />,
    body: 'Your Excel (.xlsx) or CSV workbook is always Read-Only by default. Dragging or clicking never modifies your real migration state unless you explicitly confirm Record Actual Migration.',
  },
  {
    title: '2. Search & Morph Across 4 Views',
    icon: <Search className="w-5 h-5 text-sky-300" />,
    body: 'Press Cmd/Ctrl+K (or /) to jump to any service. Switch between Constellation (1), Flow (2), Hierarchy (3), and Cluster Bubbles (4) — EC2 sits on the left, EKS on the right.',
  },
  {
    title: '3. Inspect Callers, Blast Radius & Checklists',
    icon: <Compass className="w-5 h-5 text-teal-300" />,
    body: 'Hover nodes or edges for live details. Click a service for its Focus Lens, Blast Radius shockwave, and an interactive Migration Impact & Changes checklist.',
  },
  {
    title: '4. Simulate Safely in the Sandbox',
    icon: <FlaskConical className="w-5 h-5 text-amber-300" />,
    body: 'Open the Simulate tab (or top-bar toggle) to drag services across zones, batch-move multi-selected services (Shift+drag or Ctrl/Cmd+click), flip Real | Simulated, and save JSON scenarios.',
  },
  {
    title: '5. Plan & Validate Migration Waves',
    icon: <Layers className="w-5 h-5 text-emerald-300" />,
    body: 'Use the Plan tab for Dependencies-first or Callers-first suggestions, or build and validate your own waves under My Plan before exporting a clean workbook copy.',
  },
];

const SHORTCUTS = [
  { keys: 'Cmd/Ctrl + K or /', desc: 'Open fuzzy Search & Command Palette' },
  { keys: '1 / 2 / 3 / 4', desc: 'Switch view: Constellation, Flow, Hierarchy, Bubbles' },
  { keys: 'S', desc: 'Open Simulate workspace / toggle Simulation Mode' },
  { keys: 'Cmd/Ctrl + Z', desc: 'Undo last simulated move (Shift+Z to Redo)' },
  { keys: 'Ctrl/Cmd + Click', desc: 'Multi-select services for batch simulation' },
  { keys: 'Shift + Drag', desc: 'Lasso box to multi-select services on canvas' },
  { keys: 'Double-Click Node', desc: 'Focus & zoom into service' },
  { keys: 'Double-Click Space', desc: 'Zoom to fit all visible nodes' },
  { keys: 'Double-Click Bubble', desc: 'Expand/collapse instances in Bubbles view' },
  { keys: 'Arrow Keys', desc: 'Step focus between connected callers & dependencies' },
  { keys: '?', desc: 'Open this keyboard shortcuts sheet' },
  { keys: 'Esc', desc: 'Clear selection, filters, path pick, or close dialogs' },
];

export const GuidedTourModal: React.FC = () => {
  const tourOpen = useConstellationStore((s) => s.tourOpen);
  const setTourOpen = useConstellationStore((s) => s.setTourOpen);
  const shortcutsOpen = useConstellationStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useConstellationStore((s) => s.setShortcutsOpen);
  const [stepIdx, setStepIdx] = useState(0);

  const step = TOUR_STEPS[stepIdx];

  return (
    <>
      {tourOpen && (
        <div
          data-testid="guided-tour-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-cyan-400/40 bg-slate-900/95 p-5 text-slate-100 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {step.icon}
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-cyan-300 font-semibold">
                    Quick Tour · Step {stepIdx + 1} of {TOUR_STEPS.length}
                  </div>
                  <h3 className="font-display text-sm font-bold">{step.title}</h3>
                </div>
              </div>
              <button
                onClick={() => {
                  setStepIdx(0);
                  setTourOpen(false);
                }}
                data-testid="tour-skip-btn"
                className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Skip tour"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-300 leading-relaxed">{step.body}</p>

            <div className="mt-4 flex items-center justify-between">
              <div className="flex items-center gap-1">
                {TOUR_STEPS.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setStepIdx(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === stepIdx ? 'w-5 bg-cyan-400' : 'w-1.5 bg-slate-600'
                    }`}
                    aria-label={`Tour step ${idx + 1}`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setStepIdx(0);
                    setTourOpen(false);
                  }}
                  className="rounded-lg px-2.5 py-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                >
                  Skip
                </button>
                {stepIdx > 0 && (
                  <button
                    onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                    className="rounded-lg border border-slate-600 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-400/50 flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3 h-3" /> Back
                  </button>
                )}
                {stepIdx < TOUR_STEPS.length - 1 ? (
                  <button
                    onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                    data-testid="tour-next-btn"
                    className="rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-3 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30 flex items-center gap-1 cursor-pointer"
                  >
                    Next <ChevronRight className="w-3 h-3" />
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setStepIdx(0);
                      setTourOpen(false);
                    }}
                    data-testid="tour-finish-btn"
                    className="rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    Get Started
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {shortcutsOpen && (
        <div
          data-testid="shortcuts-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-600/60 bg-slate-900/95 p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-cyan-300" />
                <h3 className="font-display text-sm font-bold">Keyboard &amp; Mouse Shortcuts</h3>
              </div>
              <button
                onClick={() => setShortcutsOpen(false)}
                data-testid="close-shortcuts-btn"
                className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
              {SHORTCUTS.map((s) => (
                <div
                  key={s.keys}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-700/60 bg-slate-950/50 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="text-slate-300">{s.desc}</span>
                  <kbd className="rounded bg-slate-800 border border-slate-600 px-1.5 py-0.5 font-mono-code text-[10px] text-cyan-200 shrink-0">
                    {s.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
