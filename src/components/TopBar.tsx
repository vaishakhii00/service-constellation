import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CircleDot,
  Command,
  Compass,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  GitBranch,
  HelpCircle,
  Keyboard,
  Moon,
  MoveHorizontal,
  PanelRight,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  ZapOff,
} from 'lucide-react';
import { createSampleWorkbookBytes, downloadBytes } from '../engine/excelSync';
import {
  exportGraphJson,
  exportPngSnapshot,
  exportSvgSnapshot,
  exportWavesCsv,
} from '../engine/exporters';
import { useConstellationStore } from '../store/useConstellationStore';
import { ViewMode } from '../types/layout';

const VIEW_TABS: { id: ViewMode; keyHint: string; label: string; icon: React.ReactNode }[] = [
  { id: 'constellation', keyHint: '1', label: 'Constellation', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'flow', keyHint: '2', label: 'Flow', icon: <MoveHorizontal className="w-3.5 h-3.5" /> },
  { id: 'hierarchy', keyHint: '3', label: 'Hierarchy', icon: <GitBranch className="w-3.5 h-3.5" /> },
  { id: 'bubbles', keyHint: '4', label: 'Bubbles', icon: <CircleDot className="w-3.5 h-3.5" /> },
];

export const TopBar: React.FC = () => {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState<null | 'exit' | 'reload'>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const viewMode = useConstellationStore((s) => s.viewMode);
  const setViewMode = useConstellationStore((s) => s.setViewMode);
  const theme = useConstellationStore((s) => s.theme);
  const toggleTheme = useConstellationStore((s) => s.toggleTheme);
  const reducedMotion = useConstellationStore((s) => s.reducedMotion);
  const toggleReducedMotion = useConstellationStore((s) => s.toggleReducedMotion);
  const setCommandPaletteOpen = useConstellationStore((s) => s.setCommandPaletteOpen);
  const setImportModalOpen = useConstellationStore((s) => s.setImportModalOpen);
  const dockOpen = useConstellationStore((s) => s.dockOpen);
  const setDockOpen = useConstellationStore((s) => s.setDockOpen);
  const warnings = useConstellationStore((s) => s.warnings);
  const topology = useConstellationStore((s) => s.topology);
  const waves = useConstellationStore((s) => s.waves);
  const layout = useConstellationStore((s) => s.layout);
  const filters = useConstellationStore((s) => s.filters);
  const setFilters = useConstellationStore((s) => s.setFilters);
  const resetFilters = useConstellationStore((s) => s.resetFilters);
  const groupingMode = useConstellationStore((s) => s.groupingMode);
  const setGroupingMode = useConstellationStore((s) => s.setGroupingMode);
  const pathFromId = useConstellationStore((s) => s.pathFromId);
  const pathToId = useConstellationStore((s) => s.pathToId);
  const setPathEndpoints = useConstellationStore((s) => s.setPathEndpoints);

  const dataSource = useConstellationStore((s) => s.dataSource);
  const loadExcelBuffer = useConstellationStore((s) => s.loadExcelBuffer);
  const loadDataset = useConstellationStore((s) => s.loadDataset);
  const reloadFromFileHandle = useConstellationStore((s) => s.reloadFromFileHandle);
  const autoReload = useConstellationStore((s) => s.autoReload);
  const toggleAutoReload = useConstellationStore((s) => s.toggleAutoReload);

  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const toggleSimulationMode = useConstellationStore((s) => s.toggleSimulationMode);
  const simulatedStatuses = useConstellationStore((s) => s.simulatedStatuses);
  const dismissSimHint = useConstellationStore((s) => s.dismissSimHint);
  const setTourOpen = useConstellationStore((s) => s.setTourOpen);
  const setShortcutsOpen = useConstellationStore((s) => s.setShortcutsOpen);
  const setVerifyDataOpen = useConstellationStore((s) => s.setVerifyDataOpen);

  const isDark = theme === 'dark';
  const glass = isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900';
  const simMoveCount = Object.keys(simulatedStatuses).length;

  const handleOpenExcelFile = async () => {
    const win = window as unknown as {
      showOpenFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandle[]>;
    };
    if (win.showOpenFilePicker) {
      try {
        const [handle] = await win.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'Excel or CSV Topology',
              accept: {
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
                'text/csv': ['.csv'],
              },
            },
          ],
        });
        const file = await handle.getFile();
        if (file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls')) {
          const buf = await file.arrayBuffer();
          loadExcelBuffer(buf, file.name, file.lastModified, handle);
        } else {
          const txt = await file.text();
          loadDataset(txt, { fileName: file.name, kind: 'csv' });
        }
        return;
      } catch {
        // Cancelled or unsupported -> fallback to input
      }
    }
    fileInputRef.current?.click();
  };

  const handleFallbackFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls')) {
      const buf = await file.arrayBuffer();
      loadExcelBuffer(buf, file.name, file.lastModified, null);
    } else {
      const txt = await file.text();
      loadDataset(txt, { fileName: file.name, kind: file.name.endsWith('.csv') ? 'csv' : 'raw' });
    }
    e.target.value = '';
  };

  return (
    <header className="pointer-events-none fixed top-3 inset-x-3 z-30 flex items-center justify-between gap-2">
      {/* Left: Brand + Search + Source-of-Truth File Controls */}
      <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
        <div className={`${glass} rounded-xl px-2.5 py-1.5 flex items-center gap-2 shrink-0`}>
          <div className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
          <span className="font-display text-sm font-semibold tracking-tight whitespace-nowrap">
            Service Constellation
          </span>
        </div>

        <button
          onClick={() => setCommandPaletteOpen(true)}
          data-testid="cmd-palette-trigger"
          className={`${glass} rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 text-xs transition hover:border-cyan-400/50 cursor-pointer shrink-0`}
          title="Search or run command (Cmd+K or /)"
        >
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <kbd
            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-mono-code ${
              isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
            }`}
          >
            <Command className="w-2.5 h-2.5" />K
          </kbd>
        </button>

        {/* Excel Source Pill + Reload */}
        <div
          className={`${glass} rounded-xl px-2 py-1 flex items-center gap-1.5 text-[11px] shrink-0`}
          data-testid="data-source-pill"
        >
          <button
            onClick={handleOpenExcelFile}
            data-testid="open-excel-btn"
            className="flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-medium cursor-pointer"
            title={`Source: ${dataSource.fileName} (Loaded ${dataSource.lastLoadedAt}). Click to open .xlsx/.csv`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline max-w-[140px] truncate">{dataSource.fileName}</span>
            <span className="xl:hidden">Excel</span>
          </button>
          <span className="hidden 2xl:inline text-[10px] text-slate-400 font-mono-code">
            {dataSource.lastLoadedAt}
          </span>
          {dataSource.hasFileHandle && (
            <button
              onClick={() => {
                if (simulationMode && simMoveCount > 0) {
                  setConfirmDiscard('reload');
                } else {
                  void reloadFromFileHandle();
                }
              }}
              className="rounded p-0.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
              title="Reload from linked Excel/CSV file"
              data-testid="reload-file-btn"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}
          <button
            onClick={() => setVerifyDataOpen(true)}
            data-testid="verify-data-trigger"
            className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-500/20 cursor-pointer flex items-center gap-1"
            title="Verify loaded data counts and call direction"
          >
            <FileCheck2 className="w-2.5 h-2.5" />
            <span className="hidden 2xl:inline">Verify</span>
          </button>
          <button
            onClick={() => setImportModalOpen(true)}
            data-testid="open-import-modal"
            className="rounded border border-slate-500/30 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-cyan-400/50 cursor-pointer"
            title="Paste raw text or import template"
          >
            Raw
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.txt"
            className="hidden"
            onChange={handleFallbackFileChange}
          />
        </div>
      </div>

      {/* Center: 4-View Switcher */}
      <nav
        aria-label="Layout Views"
        className={`pointer-events-auto ${glass} rounded-xl p-1 flex items-center gap-1`}
      >
        {VIEW_TABS.map((tab) => {
          const active = viewMode === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setViewMode(tab.id)}
              data-testid={`view-tab-${tab.id}`}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                  : isDark
                    ? 'text-slate-300 hover:bg-white/5 border border-transparent'
                    : 'text-slate-700 hover:bg-slate-900/5 border border-transparent'
              }`}
              title={`${tab.label} View (Key ${tab.keyHint})`}
            >
              {tab.icon}
              <span className="hidden md:inline">{tab.label}</span>
              <span className="text-[10px] opacity-50 font-mono-code">{tab.keyHint}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Prominent Simulation Toggle + Warnings + Advanced + Details */}
      <div className="pointer-events-auto relative flex items-center gap-1.5">
        <button
          onClick={() => {
            dismissSimHint();
            if (simulationMode && simMoveCount > 0) {
              setConfirmDiscard('exit');
            } else {
              toggleSimulationMode(true);
            }
          }}
          data-testid="mode-switch-btn"
          className={`${glass} rounded-xl px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
            simulationMode
              ? 'border-amber-400/80 bg-amber-500/25 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
              : 'border-slate-500/35 text-slate-200 hover:border-amber-400/50 hover:text-amber-200'
          }`}
          title={
            simulationMode
              ? 'Simulation ON — changes are temporary (click to exit)'
              : 'Read-Only real state — click to enter Simulation mode'
          }
        >
          <FlaskConical
            className={`w-3.5 h-3.5 ${simulationMode ? 'text-amber-300' : 'text-slate-400'}`}
          />
          <span>
            {simulationMode
              ? `Simulation${simMoveCount > 0 ? ` (${simMoveCount})` : ' ON'}`
              : 'Simulation'}
          </span>
        </button>

        {warnings.length > 0 && (
          <button
            onClick={() => setDockOpen(true, 'warnings')}
            data-testid="open-warnings-tab"
            className={`${glass} rounded-xl px-2 py-1.5 text-xs font-medium flex items-center gap-1 border-amber-500/35 text-amber-300 hover:border-amber-400/60 transition cursor-pointer`}
            title="Data & asymmetry warnings"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-mono-code text-[11px]">{warnings.length}</span>
          </button>
        )}

        <button
          onClick={() => {
            setHelpOpen((h) => !h);
            setAdvancedOpen(false);
          }}
          data-testid="help-menu-trigger"
          className={`${glass} rounded-xl p-1.5 text-xs font-medium flex items-center justify-center transition cursor-pointer ${
            helpOpen ? 'border-cyan-400/50 text-cyan-300' : ''
          }`}
          title="Guided Tour & Keyboard Shortcuts (?)"
          aria-label="Help and shortcuts"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        <button
          onClick={() => {
            setAdvancedOpen((o) => !o);
            setHelpOpen(false);
          }}
          data-testid="advanced-menu-trigger"
          className={`${glass} rounded-xl px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
            advancedOpen ? 'border-cyan-400/50 text-cyan-300' : ''
          }`}
          title="Filters, Excel Template, Auto-Reload, Exports & Theme"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Advanced</span>
        </button>

        <button
          onClick={() => setDockOpen(!dockOpen)}
          data-testid="toggle-dock"
          className={`${glass} rounded-xl px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
            dockOpen ? 'border-cyan-400/50 text-cyan-300' : ''
          }`}
          title="Toggle Details, Simulate & Plan Panel"
        >
          <PanelRight className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Panel</span>
        </button>

        {helpOpen && (
          <div
            data-testid="help-menu-popover"
            className={`absolute right-0 top-11 w-52 rounded-2xl p-2 text-xs flex flex-col gap-1 ${glass}`}
          >
            <button
              onClick={() => {
                setHelpOpen(false);
                setTourOpen(true);
              }}
              data-testid="open-tour-btn"
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-cyan-500/15 hover:text-cyan-200 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-cyan-300" />
              <span>Reopen Guided Tour</span>
            </button>
            <button
              onClick={() => {
                setHelpOpen(false);
                setShortcutsOpen(true);
              }}
              data-testid="open-shortcuts-btn"
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-cyan-500/15 hover:text-cyan-200 cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5 text-cyan-300" />
              <span>Keyboard Shortcuts (?)</span>
            </button>
          </div>
        )}

        {advancedOpen && (
          <div
            className={`absolute right-0 top-11 w-76 rounded-2xl p-3.5 text-xs flex flex-col gap-3 ${glass}`}
            data-testid="advanced-menu-popover"
          >
            <div className="flex items-center justify-between">
              <span className="font-display font-semibold text-cyan-300">Advanced & Filters</span>
              <button
                onClick={resetFilters}
                className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>

            <button
              onClick={() => downloadBytes(createSampleWorkbookBytes(), 'migration-template.xlsx')}
              data-testid="download-template-xlsx"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 rotate-180" />
              Download Excel Template (.xlsx)
            </button>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-slate-300">Auto-reload linked file (2.5s)</span>
              <input
                type="checkbox"
                checked={autoReload}
                onChange={toggleAutoReload}
                className="accent-cyan-400"
              />
            </label>

            <div className="grid grid-cols-3 gap-1">
              {(['all', 'service', 'database'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setFilters({ kind: k })}
                  className={`rounded-lg py-1 text-[11px] capitalize border cursor-pointer ${
                    filters.kind === k
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-500/20 text-slate-400'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Community</span>
                <button
                  onClick={() =>
                    setGroupingMode(groupingMode === 'louvain' ? 'prefix' : 'louvain')
                  }
                  className="text-[10px] text-cyan-300 underline cursor-pointer"
                >
                  {groupingMode}
                </button>
              </div>
              <select
                value={filters.community}
                onChange={(e) => setFilters({ community: e.target.value })}
                className="rounded-lg border border-slate-500/30 bg-slate-900/70 px-2 py-1 text-xs text-slate-100 outline-none"
              >
                <option value="all">All Communities ({topology.communities.length})</option>
                {topology.communities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.nodeIds.length})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={filters.onlyCircular}
                onChange={(e) => setFilters({ onlyCircular: e.target.checked })}
                className="accent-red-400"
              />
              <span>Only circular dependencies</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={filters.onlyOrphans}
                onChange={(e) => setFilters({ onlyOrphans: e.target.checked })}
                className="accent-cyan-400"
              />
              <span>Only orphans / zero-edge</span>
            </label>

            <div className="border-t border-slate-500/20 pt-2 flex flex-col gap-1.5">
              <div className="text-[11px] text-slate-400">Shortest Path Tracer</div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={pathFromId ?? ''}
                  onChange={(e) => setPathEndpoints(e.target.value || null, pathToId)}
                  className="rounded-lg border border-slate-500/30 bg-slate-900/70 px-1.5 py-1 text-[11px] font-mono-code text-slate-100"
                  data-testid="path-from-select"
                >
                  <option value="">From...</option>
                  {topology.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id}
                    </option>
                  ))}
                </select>
                <select
                  value={pathToId ?? ''}
                  onChange={(e) => setPathEndpoints(pathFromId, e.target.value || null)}
                  className="rounded-lg border border-slate-500/30 bg-slate-900/70 px-1.5 py-1 text-[11px] font-mono-code text-slate-100"
                  data-testid="path-to-select"
                >
                  <option value="">To...</option>
                  {topology.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="border-t border-slate-500/20 pt-2 flex gap-1.5">
              <button
                onClick={toggleTheme}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-slate-500/25 py-1.5 hover:border-cyan-400/50 cursor-pointer"
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </button>
              <button
                onClick={toggleReducedMotion}
                className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg border py-1.5 cursor-pointer ${
                  reducedMotion
                    ? 'border-emerald-400/50 text-emerald-300'
                    : 'border-slate-500/25'
                }`}
              >
                <ZapOff className="w-3.5 h-3.5" />
                <span>Reduced Motion</span>
              </button>
            </div>

            <div className="border-t border-slate-500/20 pt-2">
              <div className="mb-1 text-[11px] text-slate-400 flex items-center gap-1">
                <Download className="w-3 h-3" />
                Export Snapshot / Data
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button
                  onClick={() => exportPngSnapshot(theme)}
                  className="rounded-lg border border-slate-500/25 py-1 text-[10px] hover:border-cyan-400/50 cursor-pointer"
                >
                  PNG
                </button>
                <button
                  onClick={() =>
                    exportSvgSnapshot(topology.nodes, topology.edges, layout.positions, theme)
                  }
                  className="rounded-lg border border-slate-500/25 py-1 text-[10px] hover:border-cyan-400/50 cursor-pointer"
                >
                  SVG
                </button>
                <button
                  onClick={() => exportGraphJson(topology.nodes, topology.edges)}
                  className="rounded-lg border border-slate-500/25 py-1 text-[10px] hover:border-cyan-400/50 cursor-pointer"
                >
                  JSON
                </button>
                <button
                  onClick={() => exportWavesCsv(waves, topology.nodeMap)}
                  className="rounded-lg border border-slate-500/25 py-1 text-[10px] hover:border-cyan-400/50 cursor-pointer"
                >
                  CSV
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {confirmDiscard && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          data-testid="discard-sim-confirm-modal"
        >
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/45 bg-slate-900 p-4 text-xs text-slate-100 shadow-2xl">
            <h4 className="font-display text-sm font-semibold text-amber-200 mb-1.5">
              Discard {simMoveCount} temporary simulated move{simMoveCount === 1 ? '' : 's'}?
            </h4>
            <p className="text-[11px] text-slate-300 leading-relaxed mb-3">
              Changes in Simulation mode are temporary and never saved to Excel.{' '}
              {confirmDiscard === 'reload'
                ? 'Reloading from disk will discard your simulation overlay.'
                : 'Returning to Read-Only mode will discard your simulation overlay.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDiscard(null)}
                data-testid="cancel-discard-sim"
                className="rounded-lg border border-slate-600 px-3 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Keep Simulating
              </button>
              <button
                onClick={() => {
                  const action = confirmDiscard;
                  setConfirmDiscard(null);
                  if (action === 'reload') {
                    void reloadFromFileHandle();
                  } else {
                    toggleSimulationMode(true);
                  }
                }}
                data-testid="confirm-discard-sim"
                className="rounded-lg border border-amber-400/60 bg-amber-500/25 px-3 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/35 cursor-pointer"
              >
                Discard &amp; {confirmDiscard === 'reload' ? 'Reload' : 'Exit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
