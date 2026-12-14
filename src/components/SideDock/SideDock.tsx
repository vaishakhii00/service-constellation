import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BarChart3,
  FlaskConical,
  Layers,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { DockTab, useConstellationStore } from '../../store/useConstellationStore';
import { ServiceInspector } from './ServiceInspector';

const TABS: { id: DockTab; label: string; icon: React.ReactNode }[] = [
  { id: 'inspector', label: 'Details', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
  { id: 'simulate', label: 'Simulate', icon: <FlaskConical className="w-3.5 h-3.5" /> },
  { id: 'waves', label: 'Plan', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'analysis', label: 'Analysis', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { id: 'warnings', label: 'Warnings', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
];

export const SideDock: React.FC<{
  simulatePanel?: React.ReactNode;
  analysisPanel?: React.ReactNode;
  wavesPanel?: React.ReactNode;
  warningsPanel?: React.ReactNode;
}> = ({ simulatePanel, analysisPanel, wavesPanel, warningsPanel }) => {
  const dockOpen = useConstellationStore((s) => s.dockOpen);
  const dockTab = useConstellationStore((s) => s.dockTab);
  const setDockOpen = useConstellationStore((s) => s.setDockOpen);
  const theme = useConstellationStore((s) => s.theme);
  const warnings = useConstellationStore((s) => s.warnings);
  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const simulatedStatuses = useConstellationStore((s) => s.simulatedStatuses);
  const dismissSimHint = useConstellationStore((s) => s.dismissSimHint);

  const isDark = theme === 'dark';
  const simCount = Object.keys(simulatedStatuses).length;

  return (
    <AnimatePresence>
      {dockOpen && (
        <motion.aside
          initial={{ x: 380, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 380, opacity: 0 }}
          transition={{ duration: 0.18 }}
          className={`fixed right-3 top-16 bottom-3 z-30 w-[416px] max-w-[calc(100vw-24px)] rounded-2xl flex flex-col overflow-hidden ${
            isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900'
          }`}
          data-testid="side-dock"
        >
          <div className="flex items-center justify-between border-b border-slate-500/20 px-2 py-2 gap-1">
            <div className="flex items-center gap-1 min-w-0 flex-wrap">
              {TABS.map((t) => {
                const active = dockTab === t.id;
                const isSimTab = t.id === 'simulate';
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      if (isSimTab) dismissSimHint();
                      setDockOpen(true, t.id);
                    }}
                    data-testid={`dock-tab-${t.id}`}
                    className={`flex items-center gap-1 rounded-lg text-[11px] font-medium transition cursor-pointer shrink-0 ${
                      isSimTab
                        ? active
                          ? 'px-3 py-1.5 bg-amber-500/25 text-amber-100 border border-amber-400/70 font-semibold shadow-[0_0_10px_rgba(245,158,11,0.25)]'
                          : 'px-3 py-1.5 bg-amber-500/10 text-amber-200 border border-amber-400/35 hover:bg-amber-500/20 font-semibold'
                        : active
                          ? 'px-2 py-1 bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                          : 'px-2 py-1 text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                    {isSimTab && (simulationMode || simCount > 0) && (
                      <span className="ml-0.5 rounded-full bg-amber-400/30 px-1.5 text-[9px] font-mono-code text-amber-100">
                        {simCount > 0 ? simCount : 'ON'}
                      </span>
                    )}
                    {t.id === 'warnings' && warnings.length > 0 && (
                      <span className="ml-0.5 rounded-full bg-amber-500/25 px-1.5 text-[9px] font-mono-code text-amber-300">
                        {warnings.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setDockOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {dockTab === 'inspector' && <ServiceInspector />}
            {dockTab === 'simulate' && simulatePanel}
            {dockTab === 'waves' && wavesPanel}
            {dockTab === 'analysis' && analysisPanel}
            {dockTab === 'warnings' && warningsPanel}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
