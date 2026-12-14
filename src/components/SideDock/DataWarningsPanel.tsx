import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2 } from 'lucide-react';
import { useConstellationStore } from '../../store/useConstellationStore';
import { WarningCategory } from '../../types/graph';

const CATEGORY_LABELS: Record<WarningCategory, string> = {
  asymmetry: 'Asymmetry',
  syntax: 'Syntax',
  'node-count': 'Node Count',
  'empty-entry': 'Blank Row',
  duplicate: 'Duplicate',
  'implicit-node': 'Unknown Svc',
  'case-mismatch': 'Mixed Case',
  'unknown-wave-service': 'Wave Mismatch',
};

export const DataWarningsPanel: React.FC = () => {
  const warnings = useConstellationStore((s) => s.warnings);
  const setVerifyDataOpen = useConstellationStore((s) => s.setVerifyDataOpen);
  const [catFilter, setCatFilter] = useState<WarningCategory | 'all'>('all');

  const categoryCounts = useMemo(() => {
    const map: Partial<Record<WarningCategory, number>> = {};
    for (const w of warnings) {
      map[w.category] = (map[w.category] ?? 0) + 1;
    }
    return map;
  }, [warnings]);

  const activeCategories = useMemo(
    () => (Object.keys(categoryCounts) as WarningCategory[]).filter((c) => (categoryCounts[c] ?? 0) > 0),
    [categoryCounts]
  );

  const filtered =
    catFilter === 'all' ? warnings : warnings.filter((w) => w.category === catFilter);

  return (
    <div className="p-4 flex flex-col gap-3 text-xs" data-testid="warnings-panel">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            Data Warnings ({warnings.length})
          </h3>
          <p className="text-[11px] text-slate-400">
            Sheet, row, syntax quirks, duplicate services, mixed case, and missing/unknown entries.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVerifyDataOpen(true)}
          data-testid="open-verify-from-warnings"
          className="shrink-0 flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
          title="Open Verify My Data summary"
        >
          <FileCheck2 className="w-3 h-3" />
          Verify Data
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        <button
          onClick={() => setCatFilter('all')}
          className={`rounded-md px-2 py-0.5 text-[10px] border cursor-pointer ${
            catFilter === 'all'
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              : 'border-slate-500/25 text-slate-400'
          }`}
        >
          All ({warnings.length})
        </button>
        {activeCategories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCatFilter(cat)}
            data-testid={`warning-filter-${cat}`}
            className={`rounded-md px-2 py-0.5 text-[10px] border cursor-pointer ${
              catFilter === cat
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-slate-500/25 text-slate-400'
            }`}
          >
            {CATEGORY_LABELS[cat] ?? cat} ({categoryCounts[cat]})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-center text-slate-300 flex flex-col items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>No data warnings in this view.</span>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((w) => {
            const locText = w.sheet
              ? w.row
                ? `${w.sheet} · Row ${w.row}`
                : w.sheet
              : w.line
                ? `Line ${w.line}`
                : null;
            return (
              <div
                key={w.id}
                data-testid="data-warning-item"
                className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                  <span className="uppercase text-amber-300">
                    {CATEGORY_LABELS[w.category] ?? w.category}
                  </span>
                  {locText && (
                    <span
                      data-testid="warning-location-badge"
                      className="rounded bg-amber-950/70 border border-amber-400/30 px-1.5 py-0.5 font-mono-code text-[10px] text-amber-200"
                    >
                      {locText}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-100">{w.message}</div>
                {w.raw && (
                  <code className="rounded bg-black/35 px-1.5 py-1 font-mono-code text-[10px] text-slate-300 overflow-x-auto">
                    {w.raw}
                  </code>
                )}
                {w.resolution && (
                  <div className="text-[10px] text-emerald-300/90">✓ {w.resolution}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
