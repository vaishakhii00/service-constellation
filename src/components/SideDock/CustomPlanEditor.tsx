import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  GripVertical,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { STATUS_HEX } from '../../canvas/textures';
import { downloadBytes } from '../../engine/excelSync';
import { exportCustomWavesCsv } from '../../engine/exporters';
import { isLockedOnEc2 } from '../../engine/wavePlanner';
import { useConstellationStore } from '../../store/useConstellationStore';

const WAVE_BADGE_HEX = ['#38bdf8', '#a855f7', '#34d399', '#fbbf24', '#f472b6', '#818cf8'];

export const CustomPlanEditor: React.FC = () => {
  const customWaves = useConstellationStore((s) => s.customWaves);
  const customWaveNames = useConstellationStore((s) => s.customWaveNames);
  const customWaveObjects = useConstellationStore((s) => s.customWaveObjects);
  const customPlanWarnings = useConstellationStore((s) => s.customPlanWarnings);
  const topology = useConstellationStore((s) => s.topology);
  const highlightedWaveId = useConstellationStore((s) => s.highlightedWaveId);
  const setHighlightedWave = useConstellationStore((s) => s.setHighlightedWave);
  const selectNode = useConstellationStore((s) => s.selectNode);
  const simulateWave = useConstellationStore((s) => s.simulateWave);

  const initCustomPlanFromSuggested = useConstellationStore((s) => s.initCustomPlanFromSuggested);
  const addCustomWave = useConstellationStore((s) => s.addCustomWave);
  const renameCustomWave = useConstellationStore((s) => s.renameCustomWave);
  const deleteCustomWave = useConstellationStore((s) => s.deleteCustomWave);
  const reorderCustomWave = useConstellationStore((s) => s.reorderCustomWave);
  const assignServiceToCustomWave = useConstellationStore((s) => s.assignServiceToCustomWave);
  const exportCustomPlanWorkbook = useConstellationStore((s) => s.exportCustomPlanWorkbook);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverWave, setDragOverWave] = useState<string | null>(null);
  const [editingWave, setEditingWave] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [exportNote, setExportNote] = useState<string | null>(null);

  const assignedSet = useMemo(
    () => new Set(customWaves.map((e) => e.service.trim()).filter(Boolean)),
    [customWaves]
  );

  const unassignedEligible = useMemo(
    () =>
      topology.nodes.filter(
        (n) =>
          n.status !== 'eks' &&
          !isLockedOnEc2(n) &&
          (n.kind !== 'database' || Boolean(n.includedInPlan)) &&
          !assignedSet.has(n.id)
      ),
    [topology.nodes, assignedSet]
  );

  const handleExportXlsx = () => {
    const { bytes, filename } = exportCustomPlanWorkbook();
    downloadBytes(bytes, filename);
    setExportNote(`Exported workbook copy: ${filename}`);
  };

  const handleExportCsv = () => {
    exportCustomWavesCsv(customWaves, customWaveNames);
    setExportNote('Exported My Plan CSV copy');
  };

  const commitRename = (oldName: string) => {
    if (renameDraft.trim()) {
      renameCustomWave(oldName, renameDraft.trim());
    }
    setEditingWave(null);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="custom-plan-editor">
      {/* Actions Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => addCustomWave()}
          data-testid="add-custom-wave-btn"
          className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          Add Wave
        </button>
        <button
          onClick={initCustomPlanFromSuggested}
          data-testid="init-from-suggested-btn"
          className="rounded-lg border border-slate-500/30 bg-slate-900/50 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/40 flex items-center gap-1 cursor-pointer"
          title="Copy auto-suggested waves into My Plan as a starting point"
        >
          <Copy className="w-3 h-3" />
          From Suggested
        </button>
        <button
          onClick={handleExportXlsx}
          data-testid="export-plan-xlsx"
          className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/20 flex items-center gap-1 cursor-pointer"
          title="Download a workbook copy with your Waves sheet (never overwrites original)"
        >
          <FileSpreadsheet className="w-3 h-3" />
          .xlsx Copy
        </button>
        <button
          onClick={handleExportCsv}
          data-testid="export-plan-csv"
          className="rounded-lg border border-slate-500/30 bg-slate-900/50 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/40 flex items-center gap-1 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          .csv
        </button>
      </div>

      {exportNote && (
        <div
          data-testid="custom-plan-export-note"
          className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200"
        >
          {exportNote}
        </div>
      )}

      {/* Plan Validation Warnings */}
      {customPlanWarnings.length > 0 ? (
        <div
          data-testid="custom-plan-warnings"
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-amber-200">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              {customPlanWarnings.length} Plan Validation{' '}
              {customPlanWarnings.length === 1 ? 'Warning' : 'Warnings'}
            </span>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1 text-[10px]">
            {customPlanWarnings.slice(0, 12).map((w) => (
              <div
                key={w.id}
                className={`rounded-md px-2 py-1 border ${
                  w.severity === 'error'
                    ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                    : 'border-amber-500/25 bg-slate-900/40 text-amber-100/90'
                }`}
              >
                {w.message}
              </div>
            ))}
            {customPlanWarnings.length > 12 && (
              <div className="text-amber-300/75 px-1">
                + {customPlanWarnings.length - 12} more warnings
              </div>
            )}
          </div>
        </div>
      ) : (
        customWaveObjects.some((w) => w.nodeIds.length > 0) && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-200 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            Custom plan passes all dependency and safety checks.
          </div>
        )
      )}

      {/* Custom Wave Cards */}
      {customWaveObjects.length === 0 ? (
        <div className="rounded-xl border border-slate-500/35 bg-slate-900/35 p-4 text-center text-[11px] text-slate-400">
          No custom waves yet. Click <strong>Add Wave</strong> or <strong>From Suggested</strong>{' '}
          to start building your migration plan.
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {customWaveObjects.map((wave, idx) => {
            const waveName = wave.title;
            const isPreview = highlightedWaveId === wave.id;
            const isOver = dragOverWave === waveName;
            const color = WAVE_BADGE_HEX[idx % WAVE_BADGE_HEX.length];
            const isEditing = editingWave === waveName;

            return (
              <div
                key={wave.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverWave(waveName);
                }}
                onDragLeave={() => setDragOverWave(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId = e.dataTransfer.getData('text/plain') || draggedId;
                  if (droppedId) assignServiceToCustomWave(droppedId, waveName);
                  setDraggedId(null);
                  setDragOverWave(null);
                }}
                data-testid={`custom-wave-card-${idx + 1}`}
                className={`rounded-xl border p-2.5 transition ${
                  isOver
                    ? 'border-cyan-400 bg-cyan-500/15'
                    : isPreview
                      ? 'border-cyan-400/70 bg-cyan-500/10'
                      : 'border-slate-500/25 bg-slate-900/35'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/25"
                      style={{ backgroundColor: color }}
                    />
                    {isEditing ? (
                      <div className="flex items-center gap-1 flex-1 min-w-0">
                        <input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(waveName);
                            if (e.key === 'Escape') setEditingWave(null);
                          }}
                          autoFocus
                          data-testid={`rename-wave-input-${idx + 1}`}
                          className="w-full rounded border border-cyan-400/50 bg-slate-950/80 px-1.5 py-0.5 text-xs text-slate-100 outline-none"
                        />
                        <button
                          onClick={() => commitRename(waveName)}
                          className="text-emerald-300 hover:text-emerald-200 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-display font-semibold text-xs truncate">
                          {waveName}
                        </span>
                        <span className="text-[10px] font-mono-code text-slate-400">
                          ({wave.nodeIds.length})
                        </span>
                        <button
                          onClick={() => {
                            setEditingWave(waveName);
                            setRenameDraft(waveName);
                          }}
                          data-testid={`rename-wave-btn-${idx + 1}`}
                          className="text-slate-400 hover:text-cyan-300 cursor-pointer"
                          title="Rename wave"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => reorderCustomWave(waveName, 'up')}
                      disabled={idx === 0}
                      data-testid={`move-wave-up-${idx + 1}`}
                      className="rounded border border-slate-500/25 p-0.5 text-slate-400 hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                      title="Move wave earlier"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => reorderCustomWave(waveName, 'down')}
                      disabled={idx === customWaveObjects.length - 1}
                      data-testid={`move-wave-down-${idx + 1}`}
                      className="rounded border border-slate-500/25 p-0.5 text-slate-400 hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                      title="Move wave later"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => setHighlightedWave(isPreview ? null : wave.id)}
                      className={`rounded border px-1.5 py-0.5 text-[10px] flex items-center gap-0.5 cursor-pointer ${
                        isPreview
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-500/25 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => simulateWave(wave.nodeIds, waveName)}
                      disabled={wave.nodeIds.length === 0}
                      data-testid={`custom-simulate-wave-${idx + 1}`}
                      className="rounded border border-amber-400/45 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/25 flex items-center gap-0.5 disabled:opacity-35 cursor-pointer"
                      title="Simulate this wave in the temporary overlay"
                    >
                      <FlaskConical className="w-3 h-3" />
                      Sim
                    </button>
                    <button
                      onClick={() => deleteCustomWave(waveName)}
                      data-testid={`delete-wave-${idx + 1}`}
                      className="rounded border border-rose-500/25 p-0.5 text-rose-300/75 hover:text-rose-200 hover:bg-rose-500/15 cursor-pointer"
                      title="Delete wave"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {wave.nodeIds.length === 0 ? (
                  <div className="rounded-lg border border-slate-600/40 bg-slate-950/35 px-2 py-2 text-[10px] text-slate-500 text-center">
                    Drag services here to assign to {waveName}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {wave.nodeIds.map((id) => {
                      const node = topology.nodeMap[id];
                      const stColor = node ? STATUS_HEX[node.status] : '#94a3b8';
                      return (
                        <div
                          key={id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedId(id);
                            e.dataTransfer.setData('text/plain', id);
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverWave(null);
                          }}
                          data-testid={`custom-wave-chip-${id}`}
                          className="flex items-center gap-1 rounded-md border border-slate-500/25 bg-slate-800/75 px-1.5 py-0.5 font-mono-code text-[10px] hover:border-cyan-400/50 cursor-grab active:cursor-grabbing"
                        >
                          <GripVertical className="w-2.5 h-2.5 text-slate-500" />
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: stColor }}
                          />
                          <button
                            onClick={() => selectNode(id, true)}
                            className="hover:underline cursor-pointer"
                          >
                            {id}
                          </button>
                          <button
                            onClick={() => assignServiceToCustomWave(id, null)}
                            className="text-slate-400 hover:text-rose-300 ml-0.5 cursor-pointer"
                            title="Remove from wave"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Unassigned Eligible Services */}
      {unassignedEligible.length > 0 && (
        <div
          data-testid="unassigned-services-box"
          className="rounded-xl border border-slate-500/25 bg-slate-900/35 p-2.5 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
            <span>Unassigned Eligible Services ({unassignedEligible.length})</span>
          </div>
          <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1">
            {unassignedEligible.map((n) => (
              <div
                key={n.id}
                draggable
                onDragStart={(e) => {
                  setDraggedId(n.id);
                  e.dataTransfer.setData('text/plain', n.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverWave(null);
                }}
                className="flex items-center gap-1 rounded-md border border-slate-500/25 bg-slate-800/65 px-1.5 py-0.5 font-mono-code text-[10px] cursor-grab active:cursor-grabbing"
              >
                <GripVertical className="w-2.5 h-2.5 text-slate-500" />
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: STATUS_HEX[n.status] }}
                />
                <span>{n.id}</span>
                {customWaveNames.length > 0 && (
                  <select
                    aria-label={`Assign ${n.id} to wave`}
                    value=""
                    onChange={(e) => {
                      if (e.target.value) assignServiceToCustomWave(n.id, e.target.value);
                    }}
                    className="ml-0.5 bg-transparent text-[9px] text-cyan-300 outline-none cursor-pointer"
                  >
                    <option value="">+ Wave</option>
                    {customWaveNames.map((wName) => (
                      <option key={wName} value={wName} className="bg-slate-900 text-slate-100">
                        {wName}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
