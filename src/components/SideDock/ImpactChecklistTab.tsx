import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
} from 'lucide-react';
import { ChecklistTemplateItem } from '../../config/checklistTemplate';
import {
  downloadChecklistMarkdown,
  formatChecklistMarkdown,
  generateServiceImpactChecklist,
} from '../../engine/impactChecklist';
import { useConstellationStore } from '../../store/useConstellationStore';
import { MigrationStatus, ServiceNode } from '../../types/graph';

interface Props {
  node: ServiceNode;
}

export const ImpactChecklistTab: React.FC<Props> = ({ node }) => {
  const topology = useConstellationStore((s) => s.topology);
  const realStatuses = useConstellationStore((s) => s.realStatuses);
  const simulatedStatuses = useConstellationStore((s) => s.simulatedStatuses);
  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const checklistTemplate = useConstellationStore((s) => s.checklistTemplate);
  const checkedChecklistItems = useConstellationStore((s) => s.checkedChecklistItems);
  const toggleChecklistItem = useConstellationStore((s) => s.toggleChecklistItem);
  const updateChecklistTemplate = useConstellationStore((s) => s.updateChecklistTemplate);
  const resetChecklistTemplate = useConstellationStore((s) => s.resetChecklistTemplate);
  const impactPreviewNodeId = useConstellationStore((s) => s.impactPreviewNodeId);
  const setImpactPreviewNode = useConstellationStore((s) => s.setImpactPreviewNode);

  const [copied, setCopied] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newDetail, setNewDetail] = useState('');

  const statusMap = useMemo<Record<string, MigrationStatus>>(
    () => (simulationMode ? { ...realStatuses, ...simulatedStatuses } : realStatuses),
    [realStatuses, simulatedStatuses, simulationMode]
  );

  const checklist = useMemo(
    () => generateServiceImpactChecklist(node, topology, checklistTemplate, statusMap),
    [node, topology, checklistTemplate, statusMap]
  );

  const checkedIds = checkedChecklistItems[node.id] ?? [];
  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const doneCount = checklist.allItems.filter((i) => checkedSet.has(i.id)).length;
  const totalCount = checklist.allItems.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const isPreviewActive = impactPreviewNodeId === node.id;

  const handleCopyMarkdown = async () => {
    const md = formatChecklistMarkdown(checklist, checkedIds);
    try {
      await navigator.clipboard?.writeText(md);
    } catch {
      // Fallback for non-secure contexts
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const toggleTemplatePlatformItem = (id: string) => {
    updateChecklistTemplate({
      ...checklistTemplate,
      platformItems: checklistTemplate.platformItems.map((it) =>
        it.id === id ? { ...it, enabled: !it.enabled } : it
      ),
    });
  };

  const removeTemplatePlatformItem = (id: string) => {
    updateChecklistTemplate({
      ...checklistTemplate,
      platformItems: checklistTemplate.platformItems.filter((it) => it.id !== id),
    });
  };

  const addTemplatePlatformItem = () => {
    const label = newLabel.trim();
    if (!label) return;
    const item: ChecklistTemplateItem = {
      id: `custom-${Date.now()}`,
      label,
      detail: newDetail.trim() || 'Custom platform migration step for "{service}".',
      enabled: true,
    };
    updateChecklistTemplate({
      ...checklistTemplate,
      platformItems: [...checklistTemplate.platformItems, item],
    });
    setNewLabel('');
    setNewDetail('');
  };

  return (
    <div className="flex flex-col gap-3" data-testid="impact-checklist-tab">
      {/* Guidance Disclaimer */}
      <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-2.5 text-[11px] text-cyan-100/90 leading-snug">
        Generated guidance from dependency graph &amp; node count (<span className="font-mono-code">replicas={node.nodeCount}</span>). Verify against your AWS/EKS runbook before cutover.
      </div>

      {/* Progress & Controls */}
      <div className="rounded-xl border border-slate-500/25 bg-slate-900/45 p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-300">
            Checklist Progress: <span className="font-mono-code">{doneCount}/{totalCount}</span> ({pct}%)
          </span>
          <button
            onClick={() => setImpactPreviewNode(isPreviewActive ? null : node.id)}
            data-testid="preview-impact-btn"
            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
              isPreviewActive
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-slate-500/30 text-slate-300 hover:border-cyan-400/50'
            }`}
            title="Highlight all affected services and DBs directly on the constellation canvas"
          >
            <Eye className="w-3 h-3" />
            {isPreviewActive ? 'Previewing impact' : 'Preview impact'}
          </button>
        </div>

        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-cyan-400 to-teal-400 transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <button
            onClick={handleCopyMarkdown}
            data-testid="copy-checklist-md"
            className="rounded-lg border border-slate-500/30 bg-slate-900/60 px-2 py-1 text-[10px] text-slate-200 hover:border-cyan-400/50 flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied Markdown' : 'Copy as Markdown'}
          </button>
          <button
            onClick={() => downloadChecklistMarkdown(checklist, checkedIds)}
            data-testid="export-checklist-md"
            className="rounded-lg border border-slate-500/30 bg-slate-900/60 px-2 py-1 text-[10px] text-slate-200 hover:border-cyan-400/50 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            Export .md
          </button>
          <button
            onClick={() => setEditingTemplate((v) => !v)}
            data-testid="edit-checklist-template-btn"
            className={`ml-auto rounded-lg border px-2 py-1 text-[10px] flex items-center gap-1 cursor-pointer ${
              editingTemplate
                ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-500/30 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="w-3 h-3" />
            Template
          </button>
        </div>
      </div>

      {/* Inline Editable Template Config */}
      {editingTemplate && (
        <div
          data-testid="checklist-template-editor"
          className="rounded-xl border border-cyan-500/35 bg-slate-900/75 p-2.5 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-cyan-200">
              Standard Platform Checklist Template
            </span>
            <button
              onClick={resetChecklistTemplate}
              className="text-[10px] text-slate-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
              title="Reset to default items"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
          <p className="text-[10px] text-slate-400">
            Supports placeholders <code className="font-mono-code text-cyan-300">{'{service}'}</code> and{' '}
            <code className="font-mono-code text-cyan-300">{'{replicas}'}</code>.
          </p>
          <div className="max-h-36 overflow-y-auto space-y-1">
            {checklistTemplate.platformItems.map((it) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-1.5 rounded-md border border-slate-500/20 bg-slate-950/50 px-2 py-1 text-[10px]"
              >
                <label className="flex items-center gap-1.5 cursor-pointer min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={it.enabled}
                    onChange={() => toggleTemplatePlatformItem(it.id)}
                  />
                  <span className={it.enabled ? 'text-slate-200 truncate' : 'text-slate-500 line-through truncate'}>
                    {it.label}
                  </span>
                </label>
                <button
                  onClick={() => removeTemplatePlatformItem(it.id)}
                  className="text-slate-500 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-1 pt-1 border-t border-slate-700/50">
            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="New platform item title..."
              data-testid="new-template-item-input"
              className="rounded border border-slate-600/50 bg-slate-950/70 px-2 py-1 text-[11px] outline-none focus:border-cyan-400"
            />
            <div className="flex gap-1">
              <input
                value={newDetail}
                onChange={(e) => setNewDetail(e.target.value)}
                placeholder="Details (optional)..."
                className="flex-1 rounded border border-slate-600/50 bg-slate-950/70 px-2 py-1 text-[11px] outline-none focus:border-cyan-400"
              />
              <button
                onClick={addTemplatePlatformItem}
                data-testid="add-template-item-btn"
                className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-1 text-[10px] text-cyan-200 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checklist Sections */}
      {checklist.sections.map((section) => (
        <div
          key={section.id}
          data-testid={`checklist-section-${section.id}`}
          className="rounded-xl border border-slate-500/25 bg-slate-900/35 p-2.5 flex flex-col gap-1.5"
        >
          <div>
            <div className="font-display font-semibold text-[11px] text-slate-200">
              {section.label}
            </div>
            <div className="text-[10px] text-slate-400">{section.subtitle}</div>
          </div>

          {section.items.length === 0 ? (
            <div className="text-[10px] text-slate-500 italic py-1">
              None detected from current graph.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 mt-0.5">
              {section.items.map((item) => {
                const isChecked = checkedSet.has(item.id);
                return (
                  <label
                    key={item.id}
                    data-testid={`checklist-item-${item.id}`}
                    className={`flex items-start gap-2 rounded-lg border p-2 cursor-pointer transition ${
                      isChecked
                        ? 'border-emerald-500/25 bg-emerald-500/5 opacity-70'
                        : item.severity === 'warning'
                          ? 'border-amber-500/30 bg-amber-500/10'
                          : 'border-slate-500/20 bg-slate-950/35 hover:border-cyan-400/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleChecklistItem(node.id, item.id)}
                      className="mt-0.5 accent-teal-400 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {item.severity === 'warning' && !isChecked && (
                          <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                        )}
                        <span
                          className={`text-[11px] font-medium ${
                            isChecked ? 'line-through text-slate-400' : 'text-slate-100'
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono-code text-cyan-300/80 mt-0.5">
                        WHERE: {item.where}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        {item.detail}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
