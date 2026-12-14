import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FlaskConical,
  GripVertical,
  Layers,
  Lock,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { isEksZone, STATUS_LABELS } from '../../canvas/textures';
import { useConstellationStore } from '../../store/useConstellationStore';
import { SavedScenario } from '../../types/graph';

export const SimulatePanel: React.FC = () => {
  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const toggleSimulationMode = useConstellationStore((s) => s.toggleSimulationMode);
  const comparisonView = useConstellationStore((s) => s.comparisonView);
  const setComparisonView = useConstellationStore((s) => s.setComparisonView);

  const realStatuses = useConstellationStore((s) => s.realStatuses);
  const simulatedStatuses = useConstellationStore((s) => s.simulatedStatuses);
  const simMoveOrder = useConstellationStore((s) => s.simMoveOrder);
  const simUndoStack = useConstellationStore((s) => s.simUndoStack);
  const simRedoStack = useConstellationStore((s) => s.simRedoStack);
  const simNotice = useConstellationStore((s) => s.simNotice);
  const topology = useConstellationStore((s) => s.topology);
  const analysis = useConstellationStore((s) => s.analysis);
  const crossEnvWarnings = useConstellationStore((s) => s.crossEnvWarnings);
  const nextBestSuggestion = useConstellationStore((s) => s.nextBestSuggestion);
  const waves = useConstellationStore((s) => s.waves);
  const customWaveObjects = useConstellationStore((s) => s.customWaveObjects);
  const planMode = useConstellationStore((s) => s.planMode);

  const selectedNodeId = useConstellationStore((s) => s.selectedNodeId);
  const multiSelectedIds = useConstellationStore((s) => s.multiSelectedIds);
  const clearMultiSelect = useConstellationStore((s) => s.clearMultiSelect);
  const selectNode = useConstellationStore((s) => s.selectNode);

  const simulateBatchMove = useConstellationStore((s) => s.simulateBatchMove);
  const removeSimMove = useConstellationStore((s) => s.removeSimMove);
  const reorderSimMove = useConstellationStore((s) => s.reorderSimMove);
  const simulateWave = useConstellationStore((s) => s.simulateWave);
  const simulateWholePlan = useConstellationStore((s) => s.simulateWholePlan);
  const simPlanPlayback = useConstellationStore((s) => s.simPlanPlayback);
  const startSimPlanPlayback = useConstellationStore((s) => s.startSimPlanPlayback);
  const stepSimPlanPlayback = useConstellationStore((s) => s.stepSimPlanPlayback);
  const stopSimPlanPlayback = useConstellationStore((s) => s.stopSimPlanPlayback);
  const undoSimulation = useConstellationStore((s) => s.undoSimulation);
  const redoSimulation = useConstellationStore((s) => s.redoSimulation);
  const resetSimulation = useConstellationStore((s) => s.resetSimulation);

  const savedScenarios = useConstellationStore((s) => s.savedScenarios);
  const saveScenario = useConstellationStore((s) => s.saveScenario);
  const loadScenario = useConstellationStore((s) => s.loadScenario);
  const deleteScenario = useConstellationStore((s) => s.deleteScenario);
  const importScenarioFromJson = useConstellationStore((s) => s.importScenarioFromJson);

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [scenarioName, setScenarioName] = useState('');
  const [copiedOrder, setCopiedOrder] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  const activeWaves = planMode === 'custom' ? customWaveObjects : waves;

  const orderedMoves = useMemo(() => {
    const keys = new Set(Object.keys(simulatedStatuses));
    const list: { id: string; real: string; sim: string; risk: number }[] = [];
    for (const id of simMoveOrder) {
      if (keys.has(id)) {
        list.push({
          id,
          real: STATUS_LABELS[realStatuses[id] ?? 'ec2'],
          sim: STATUS_LABELS[simulatedStatuses[id]],
          risk: topology.nodeMap[id]?.riskScore ?? 0,
        });
        keys.delete(id);
      }
    }
    for (const id of keys) {
      list.push({
        id,
        real: STATUS_LABELS[realStatuses[id] ?? 'ec2'],
        sim: STATUS_LABELS[simulatedStatuses[id]],
        risk: topology.nodeMap[id]?.riskScore ?? 0,
      });
    }
    return list;
  }, [simulatedStatuses, simMoveOrder, realStatuses, topology.nodeMap]);

  const moveCount = orderedMoves.length;
  const ec2Count =
    analysis.statusCounts.ec2 +
    analysis.statusCounts['in-progress'] +
    analysis.statusCounts['stays-on-ec2'];
  const eksCount = analysis.statusCounts.eks;
  const riskyMovesCount = orderedMoves.filter((m) => m.risk >= 55).length;

  const selectedNode = selectedNodeId ? topology.nodeMap[selectedNodeId] : null;
  const selectedLocked = selectedNodeId ? realStatuses[selectedNodeId] === 'stays-on-ec2' : false;

  const handleCopyOrder = async () => {
    const lines = orderedMoves.map((m, i) => `${i + 1}. ${m.id} (${m.real} -> ${m.sim})`);
    const text =
      lines.length > 0
        ? `Simulated Migration Order (${lines.length}):\n${lines.join('\n')}`
        : 'No simulated moves yet.';
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // ignore clipboard errors
    }
    setCopiedOrder(true);
    setTimeout(() => setCopiedOrder(false), 1600);
  };

  const handleExportScenario = (sc: SavedScenario) => {
    const blob = new Blob([JSON.stringify(sc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sc.name.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'scenario'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportScenarioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importScenarioFromJson(text);
    e.target.value = '';
  };

  return (
    <div className="p-4 flex flex-col gap-3 text-xs" data-testid="simulate-panel">
      {/* Header + Prominent ON/OFF Toggle */}
      <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-amber-200">
            <FlaskConical className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Simulation Sandbox</span>
          </div>
          <p className="text-[10px] text-amber-100/80 leading-snug mt-0.5">
            Temporary in-memory overlay · Excel file is never modified
          </p>
        </div>
        <button
          onClick={() => {
            if (simulationMode && moveCount > 0) setConfirmExit(true);
            else toggleSimulationMode(true);
          }}
          data-testid="sim-tab-toggle-btn"
          className={`rounded-lg px-3 py-1.5 text-[11px] font-bold border transition cursor-pointer shrink-0 ${
            simulationMode
              ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.45)]'
              : 'border-amber-400/50 bg-slate-900/70 text-amber-200 hover:bg-amber-500/20'
          }`}
        >
          {simulationMode ? 'ON' : 'Turn ON'}
        </button>
      </div>

      {/* Exit Confirmation inside Simulate Panel */}
      {confirmExit && (
        <div className="rounded-xl border border-rose-400/45 bg-rose-950/60 p-2.5 flex flex-col gap-2">
          <div className="text-[11px] text-rose-100">
            Discard <strong>{moveCount}</strong> simulated move{moveCount === 1 ? '' : 's'} and turn Simulation OFF?
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              onClick={() => setConfirmExit(false)}
              className="rounded border border-slate-600 px-2 py-1 text-[10px] text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                setConfirmExit(false);
                toggleSimulationMode(true);
              }}
              className="rounded bg-rose-500/30 border border-rose-400/50 px-2 py-1 text-[10px] font-semibold text-rose-100 cursor-pointer"
            >
              Discard &amp; Turn OFF
            </button>
          </div>
        </div>
      )}

      {/* Before / After Comparison Switch: Real | Simulated */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-500/25 bg-slate-900/45 p-2">
        <span className="text-[11px] font-medium text-slate-300">Canvas View</span>
        <div className="flex rounded-lg border border-slate-500/30 overflow-hidden text-[11px]">
          <button
            onClick={() => setComparisonView('real')}
            disabled={!simulationMode}
            data-testid="compare-real-btn"
            className={`px-2.5 py-1 transition cursor-pointer disabled:opacity-40 ${
              comparisonView === 'real'
                ? 'bg-emerald-500/25 text-emerald-200 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Show real baseline positions & statuses while highlighting simulated moves"
          >
            Real
          </button>
          <button
            onClick={() => setComparisonView('simulated')}
            data-testid="compare-sim-btn"
            className={`px-2.5 py-1 transition cursor-pointer ${
              comparisonView === 'simulated'
                ? 'bg-amber-500/25 text-amber-200 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Show simulated positions & statuses"
          >
            Simulated
          </button>
        </div>
      </div>

      {/* Live Counters */}
      <div className="grid grid-cols-4 gap-1.5 text-center" data-testid="sim-live-counters">
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-1.5">
          <div className="font-mono-code text-sm font-bold text-amber-200">{crossEnvWarnings.length}</div>
          <div className="text-[9px] text-amber-200/75">Cross-Env</div>
        </div>
        <div className="rounded-lg border border-orange-500/25 bg-orange-500/10 p-1.5">
          <div className="font-mono-code text-sm font-bold text-orange-300">{ec2Count}</div>
          <div className="text-[9px] text-orange-200/75">On EC2</div>
        </div>
        <div className="rounded-lg border border-teal-500/25 bg-teal-500/10 p-1.5">
          <div className="font-mono-code text-sm font-bold text-teal-300">{eksCount}</div>
          <div className="text-[9px] text-teal-200/75">On EKS</div>
        </div>
        <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1.5">
          <div className="font-mono-code text-sm font-bold text-rose-300">{riskyMovesCount}</div>
          <div className="text-[9px] text-rose-200/75">Risky Moves</div>
        </div>
      </div>

      {simNotice && (
        <div className="rounded-lg border border-rose-400/45 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{simNotice}</span>
        </div>
      )}

      {/* Multi-Select Batch Move OR Single Selected Service Quick Move */}
      {multiSelectedIds.length > 0 ? (
        <div
          data-testid="sim-batch-box"
          className="rounded-xl border border-cyan-400/45 bg-cyan-500/10 p-2.5 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-cyan-200">
              {multiSelectedIds.length} Services Selected
            </span>
            <button
              onClick={clearMultiSelect}
              className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
            {multiSelectedIds.map((id) => (
              <span
                key={id}
                className="rounded bg-slate-900/70 border border-cyan-400/30 px-1.5 py-0.5 font-mono-code text-[10px]"
              >
                {id}
              </span>
            ))}
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={() => simulateBatchMove(multiSelectedIds, 'eks')}
              data-testid="batch-simulate-eks-btn"
              className="flex-1 rounded-lg border border-amber-400/50 bg-amber-500/20 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 cursor-pointer"
            >
              Simulate moving {multiSelectedIds.length} → EKS
            </button>
            <button
              onClick={() => simulateBatchMove(multiSelectedIds, 'ec2')}
              className="rounded-lg border border-slate-500/40 bg-slate-900/60 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/40 cursor-pointer"
            >
              → EC2
            </button>
          </div>
        </div>
      ) : selectedNode ? (
        <div className="rounded-xl border border-slate-500/25 bg-slate-900/45 p-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400">Selected Service</div>
            <div className="font-mono-code text-xs font-semibold truncate">{selectedNode.id}</div>
          </div>
          <button
            onClick={() => {
              if (!simulationMode) toggleSimulationMode(true);
              useConstellationStore
                .getState()
                .simulateStatusChange(
                  selectedNode.id,
                  isEksZone(selectedNode.status) ? 'ec2' : 'eks'
                );
            }}
            data-testid="simulate-selected-service-btn"
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold shrink-0 flex items-center gap-1 cursor-pointer ${
              selectedLocked
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
            }`}
          >
            {selectedLocked ? (
              <>
                <Lock className="w-3 h-3" /> Stays on EC2
              </>
            ) : (
              <>
                Simulate this service <ArrowRight className="w-3 h-3" />{' '}
                {isEksZone(selectedNode.status) ? 'EC2' : 'EKS'}
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-600/35 bg-slate-900/30 p-2.5 text-[11px] text-slate-400">
          Tip: Drag nodes across the EC2/EKS divider, <strong>Shift+drag</strong> to lasso-select multiple services, or <strong>Ctrl/Cmd+click</strong> nodes to batch simulate.
        </div>
      )}

      {/* Next Best Service in Simulated State */}
      {nextBestSuggestion && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider font-semibold text-emerald-300">
              <Sparkles className="w-3 h-3" />
              Next Best (Simulated)
            </div>
            <button
              onClick={() => selectNode(nextBestSuggestion.nodeId, true)}
              className="font-mono-code text-xs font-semibold text-emerald-100 hover:underline truncate block cursor-pointer"
            >
              {nextBestSuggestion.nodeId}
            </button>
            <div className="text-[10px] text-emerald-100/80 truncate">{nextBestSuggestion.reason}</div>
          </div>
          <button
            onClick={() => {
              if (!simulationMode) toggleSimulationMode(true);
              useConstellationStore.getState().simulateStatusChange(nextBestSuggestion.nodeId, 'eks');
            }}
            className="rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-2 py-1 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-500/30 shrink-0 cursor-pointer"
          >
            Move → EKS
          </button>
        </div>
      )}

      {/* Action Buttons Grid */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          onClick={() => activeWaves[0] && simulateWave(activeWaves[0].nodeIds, activeWaves[0].title)}
          disabled={activeWaves.length === 0}
          data-testid="sim-tab-wave-btn"
          className="rounded-lg border border-amber-400/40 bg-amber-500/15 py-1.5 px-2 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-40 flex items-center justify-center gap-1 cursor-pointer"
        >
          <Layers className="w-3 h-3" />
          Simulate wave
        </button>
        <button
          onClick={simulateWholePlan}
          disabled={activeWaves.length === 0}
          data-testid="sim-tab-whole-plan-btn"
          className="rounded-lg border border-amber-400/40 bg-amber-500/15 py-1.5 px-2 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-40 flex items-center justify-center gap-1 cursor-pointer"
        >
          <FlaskConical className="w-3 h-3" />
          Whole plan
        </button>
        {!simPlanPlayback.active ? (
          <button
            onClick={startSimPlanPlayback}
            disabled={activeWaves.length === 0}
            data-testid="sim-tab-step-btn"
            className="rounded-lg border border-slate-500/35 bg-slate-900/60 py-1.5 px-2 text-[10px] text-slate-200 hover:border-amber-400/50 disabled:opacity-40 flex items-center justify-center gap-1 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            Step waves
          </button>
        ) : (
          <button
            onClick={() => stepSimPlanPlayback(false)}
            onContextMenu={(e) => {
              e.preventDefault();
              stopSimPlanPlayback();
            }}
            className="rounded-lg border border-cyan-400/50 bg-cyan-500/20 py-1.5 px-2 text-[10px] text-cyan-100 flex items-center justify-center gap-1 cursor-pointer"
          >
            Next ({simPlanPlayback.step}/{activeWaves.length})
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={undoSimulation}
          disabled={!simulationMode || simUndoStack.length === 0}
          className="rounded-lg border border-slate-500/30 bg-slate-900/50 px-2 py-1 text-[10px] text-slate-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
        >
          <Undo2 className="w-3 h-3" /> Undo
        </button>
        <button
          onClick={redoSimulation}
          disabled={!simulationMode || simRedoStack.length === 0}
          className="rounded-lg border border-slate-500/30 bg-slate-900/50 px-2 py-1 text-[10px] text-slate-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
        >
          <Redo2 className="w-3 h-3" /> Redo
        </button>
        <button
          onClick={resetSimulation}
          disabled={moveCount === 0}
          className="rounded-lg border border-slate-500/30 bg-slate-900/50 px-2 py-1 text-[10px] text-slate-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" /> Reset
        </button>
        <button
          onClick={handleCopyOrder}
          disabled={moveCount === 0}
          className="ml-auto rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-100 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
        >
          {copiedOrder ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copiedOrder ? 'Copied!' : 'Copy order'}
        </button>
      </div>

      {/* Simulated Moves in Order (Drag to reorder, remove per move) */}
      <div className="rounded-xl border border-slate-500/25 bg-slate-900/35 p-2.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
          <span>Simulated Moves in Order ({moveCount})</span>
          <span className="text-[10px] text-slate-500">Drag to reorder</span>
        </div>

        {orderedMoves.length === 0 ? (
          <div className="py-2 text-[11px] text-slate-500 italic">
            No simulated moves yet.
          </div>
        ) : (
          <div className="max-h-44 overflow-y-auto space-y-1">
            {orderedMoves.map((m, idx) => (
              <div
                key={m.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIdx(idx);
                }}
                onDrop={() => {
                  if (dragIdx !== null) reorderSimMove(dragIdx, idx);
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                data-testid={`sim-order-item-${m.id}`}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                  dragOverIdx === idx
                    ? 'border-cyan-400 bg-cyan-500/15'
                    : 'border-slate-700/60 bg-slate-950/45'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <GripVertical className="w-3 h-3 text-slate-500 cursor-grab shrink-0" />
                  <span className="font-mono-code text-[10px] text-slate-500">{idx + 1}.</span>
                  <button
                    onClick={() => selectNode(m.id, true)}
                    className="font-mono-code text-cyan-200 hover:underline truncate cursor-pointer"
                  >
                    {m.id}
                  </button>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] text-slate-400">
                    {m.real} → <strong className="text-amber-200">{m.sim}</strong>
                  </span>
                  <button
                    onClick={() => removeSimMove(m.id)}
                    data-testid={`remove-sim-move-${m.id}`}
                    className="text-slate-400 hover:text-rose-300 cursor-pointer"
                    title="Remove simulated move"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Scenarios: Save / Load / Export JSON (never touches Excel) */}
      <div className="rounded-xl border border-slate-500/25 bg-slate-900/35 p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-300">
            Scenarios ({savedScenarios.length})
          </span>
          <label className="text-[10px] text-cyan-300 hover:underline flex items-center gap-1 cursor-pointer">
            <Upload className="w-3 h-3" />
            Import JSON
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImportScenarioFile}
            />
          </label>
        </div>

        <div className="flex gap-1.5">
          <input
            value={scenarioName}
            onChange={(e) => setScenarioName(e.target.value)}
            placeholder="Scenario name (e.g. Option A)"
            data-testid="scenario-name-input"
            className="flex-1 rounded-lg border border-slate-600/50 bg-slate-950/60 px-2 py-1 text-[11px] outline-none focus:border-amber-400"
          />
          <button
            onClick={() => {
              saveScenario(scenarioName);
              setScenarioName('');
            }}
            data-testid="save-scenario-btn"
            className="rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3 h-3" />
            Save scenario
          </button>
        </div>

        {savedScenarios.length > 0 && (
          <div className="max-h-32 overflow-y-auto space-y-1">
            {savedScenarios.map((sc) => (
              <div
                key={sc.id}
                data-testid={`scenario-row-${sc.name}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-700/50 bg-slate-950/45 px-2 py-1.5 text-[10px]"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-200 truncate">{sc.name}</div>
                  <div className="text-slate-500">
                    {Object.keys(sc.statuses).length} moves · {sc.createdAt}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => loadScenario(sc.id)}
                    data-testid={`load-scenario-${sc.name}`}
                    className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Load
                  </button>
                  <button
                    onClick={() => handleExportScenario(sc)}
                    className="rounded border border-slate-600/50 p-0.5 text-slate-300 hover:text-cyan-300 cursor-pointer"
                    title="Export scenario JSON"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => deleteScenario(sc.id)}
                    className="rounded border border-rose-500/30 p-0.5 text-rose-300/75 hover:text-rose-200 cursor-pointer"
                    title="Delete scenario"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
