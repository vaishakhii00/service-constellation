import React, { useEffect } from 'react';
import { ConstellationCanvas } from './canvas/ConstellationCanvas';
import { CanvasControlsOverlay } from './components/CanvasControlsOverlay';
import { CommandPalette } from './components/CommandPalette';
import { DataImportModal } from './components/DataImportModal';
import { EdgeTooltipCard } from './components/EdgeTooltipCard';
import { FocusControls } from './components/FocusControls';
import { GuidedTourModal } from './components/GuidedTourModal';
import { PeekCard } from './components/PeekCard';
import { RecordMigrationModal } from './components/RecordMigrationModal';
import { AnalysisPanel } from './components/SideDock/AnalysisPanel';
import { DataWarningsPanel } from './components/SideDock/DataWarningsPanel';
import { SideDock } from './components/SideDock/SideDock';
import { SimulatePanel } from './components/SideDock/SimulatePanel';
import { WavePlannerPanel } from './components/SideDock/WavePlannerPanel';
import { SimulationBanner } from './components/SimulationBanner';
import { TopBar } from './components/TopBar';
import { VerifyDataModal } from './components/VerifyDataModal';
import { useConstellationStore } from './store/useConstellationStore';

export const App: React.FC = () => {
  const theme = useConstellationStore((s) => s.theme);
  const autoReload = useConstellationStore((s) => s.autoReload);
  const fileHandle = useConstellationStore((s) => s.fileHandle);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Auto-reload linked Excel/CSV file when modified on disk
  useEffect(() => {
    if (!autoReload || !fileHandle) return;
    const timer = window.setInterval(async () => {
      const state = useConstellationStore.getState();
      if (!state.fileHandle) return;
      try {
        const file = await state.fileHandle.getFile();
        if (
          state.dataSource.lastModifiedMs &&
          file.lastModified > state.dataSource.lastModifiedMs
        ) {
          await state.reloadFromFileHandle();
        }
      } catch {
        // Ignore transient permission or read errors
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [autoReload, fileHandle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      const state = useConstellationStore.getState();

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        state.setCommandPaletteOpen(!state.commandPaletteOpen);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !inInput && state.simulationMode) {
        e.preventDefault();
        if (e.shiftKey) state.redoSimulation();
        else state.undoSimulation();
        return;
      }

      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        state.setCommandPaletteOpen(true);
        return;
      }

      if (e.key === 'Escape') {
        if (state.shortcutsOpen) state.setShortcutsOpen(false);
        else if (state.tourOpen) state.setTourOpen(false);
        else if (state.verifyDataOpen) state.setVerifyDataOpen(false);
        else if (state.commandPaletteOpen) state.setCommandPaletteOpen(false);
        else if (state.importModalOpen) state.setImportModalOpen(false);
        else if (state.recordModalNodeId) state.openRecordModal(null);
        else if (state.pathPickMode) state.togglePathPickMode();
        else if (state.selectedEdgeId) state.selectEdge(null);
        else if (state.selectedCommunityId) state.selectCommunity(null);
        else if (state.multiSelectedIds.length > 0) state.clearMultiSelect();
        else {
          state.selectNode(null);
          state.clearBlastRadius();
          state.clearPath();
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        state.setShortcutsOpen(!state.shortcutsOpen);
        return;
      }

      if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        state.dismissSimHint();
        state.setDockOpen(true, 'simulate');
        return;
      }

      if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        state.fitAllCamera();
        return;
      }

      if (e.key === '1') state.setViewMode('constellation');
      else if (e.key === '2') state.setViewMode('flow');
      else if (e.key === '3') state.setViewMode('hierarchy');
      else if (e.key === '4') state.setViewMode('bubbles');

      if (
        state.selectedNodeId &&
        ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        const g = state.topology.graph;
        if (!g.hasNode(state.selectedNodeId)) return;
        e.preventDefault();
        const out = g.outNeighbors(state.selectedNodeId).sort();
        const inc = g.inNeighbors(state.selectedNodeId).sort();
        const all = [...out, ...inc];
        if (all.length === 0) return;

        let nextId: string | undefined;
        if (e.key === 'ArrowRight') nextId = out[0] ?? all[0];
        else if (e.key === 'ArrowLeft') nextId = inc[0] ?? all[0];
        else if (e.key === 'ArrowDown') nextId = all[0];
        else if (e.key === 'ArrowUp') nextId = all[all.length - 1];

        if (nextId) {
          state.selectNode(nextId, true);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className={`relative w-screen h-screen overflow-hidden ${theme === 'dark' ? 'dark' : ''}`}>
      <TopBar />
      <SimulationBanner />
      <ConstellationCanvas />
      <FocusControls />
      <CanvasControlsOverlay />
      <PeekCard />
      <EdgeTooltipCard />
      <SideDock
        analysisPanel={<AnalysisPanel />}
        simulatePanel={<SimulatePanel />}
        wavesPanel={<WavePlannerPanel />}
        warningsPanel={<DataWarningsPanel />}
      />
      <CommandPalette />
      <DataImportModal />
      <RecordMigrationModal />
      <VerifyDataModal />
      <GuidedTourModal />
    </div>
  );
};

export default App;
