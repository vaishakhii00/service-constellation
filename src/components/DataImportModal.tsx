import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeftRight, FileSpreadsheet, FileUp, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { SAMPLE_RAW_TEXT, SAMPLE_STATUS_SEEDS } from '../data/sampleDataset';
import { createSampleWorkbookBytes, downloadBytes } from '../engine/excelSync';
import { useConstellationStore } from '../store/useConstellationStore';

export const DataImportModal: React.FC = () => {
  const open = useConstellationStore((s) => s.importModalOpen);
  const setOpen = useConstellationStore((s) => s.setImportModalOpen);
  const rawInput = useConstellationStore((s) => s.rawInput);
  const dbPattern = useConstellationStore((s) => s.dbPattern);
  const directionConvention = useConstellationStore((s) => s.directionConvention);
  const setDirectionConvention = useConstellationStore((s) => s.setDirectionConvention);
  const edges = useConstellationStore((s) => s.topology.edges);
  const loadDataset = useConstellationStore((s) => s.loadDataset);
  const loadExcelBuffer = useConstellationStore((s) => s.loadExcelBuffer);
  const theme = useConstellationStore((s) => s.theme);

  const [draft, setDraft] = useState(rawInput);
  const [pattern, setPattern] = useState(dbPattern);
  const [conv, setConv] = useState(directionConvention);
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    if (file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls')) {
      const buf = await file.arrayBuffer();
      loadExcelBuffer(buf, file.name, file.lastModified, null);
      setOpen(false);
      return;
    }
    const text = await file.text();
    setDraft(text);
  };

  const applyImport = () => {
    setLoading(true);
    setTimeout(() => {
      loadDataset(draft, { dbPattern: pattern, directionConvention: conv });
      setLoading(false);
      setOpen(false);
    }, 30);
  };

  const loadSample = () => {
    setLoading(true);
    setTimeout(() => {
      setDraft(SAMPLE_RAW_TEXT);
      loadDataset(SAMPLE_RAW_TEXT, {
        dbPattern: '^db',
        statusSeeds: SAMPLE_STATUS_SEEDS,
        directionConvention: conv,
        kind: 'sample',
      });
      setLoading(false);
      setOpen(false);
    }, 30);
  };

  const isDark = theme === 'dark';
  const sampleEdge = edges[0];
  const exampleText = sampleEdge
    ? conv === 'standard'
      ? `${sampleEdge.source} calls ${sampleEdge.target}`
      : `${sampleEdge.target} calls ${sampleEdge.source}`
    : conv === 'standard'
      ? 'svc1 calls svc5'
      : 'svc5 calls svc1';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-2xl rounded-2xl p-5 flex flex-col gap-4 ${
              isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900'
            }`}
            data-testid="data-import-modal"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold">Import Service Topology</h2>
                <p className="text-xs text-slate-400">
                  Primary: Excel (.xlsx) / CSV workbook · Secondary: Raw Part 1 / Part 2 text.
                </p>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Direction Convention Control + Plain-Words Example */}
            <div className="rounded-xl border border-slate-500/25 bg-slate-900/45 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-col gap-0.5">
                <div className="font-medium flex items-center gap-1.5 text-cyan-300">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Direction Convention:{' '}
                  <span className="font-mono-code">
                    {conv === 'standard' ? 'Standard (outbound = calls)' : 'Flipped (reversed)'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Example in plain words:{' '}
                  <span className="font-mono-code text-slate-200">"{exampleText}"</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = conv === 'standard' ? 'flipped' : 'standard';
                  setConv(next);
                  setDirectionConvention(next);
                }}
                data-testid="flip-direction-btn"
                className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
              >
                Flip Direction
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-500/35 bg-slate-500/10 px-3 py-1.5 text-xs hover:border-cyan-400/50 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5 text-cyan-400" />
                  Upload .xlsx / .csv / .txt
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.txt,.json,.csv,.log"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />

                <button
                  onClick={() => downloadBytes(createSampleWorkbookBytes(), 'migration-template.xlsx')}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel Template (.xlsx)
                </button>

                <button
                  onClick={loadSample}
                  className="flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Sample
                </button>
              </div>

              <label className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400">DB Regex:</span>
                <input
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  className="w-28 rounded-lg border border-slate-500/30 bg-slate-900/60 px-2 py-1 font-mono-code text-xs outline-none focus:border-cyan-400/50"
                />
              </label>
            </div>

            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={11}
              spellCheck={false}
              data-testid="import-textarea"
              placeholder="part 1: STATES OF MIGRATION&#10;svc1: [inbound:{svc2, db1}, outbound:{svc3}]&#10;...&#10;part 2: NODES CONNECTED TO EACH SERVICE / DATABASE&#10;svc1: 3 nodes"
              className="w-full rounded-xl border border-slate-500/30 bg-slate-950/70 p-3 font-mono-code text-xs text-slate-200 outline-none focus:border-cyan-400/50"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setOpen(false)}
                className="rounded-xl px-4 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={applyImport}
                disabled={loading}
                data-testid="apply-import-btn"
                className="flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/25 px-4 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/35 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                Parse & Render
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
