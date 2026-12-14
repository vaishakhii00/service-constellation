import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, ShieldAlert, X } from 'lucide-react';
import { STATUS_LABELS } from '../canvas/textures';
import { downloadBytes } from '../engine/excelSync';
import { useConstellationStore } from '../store/useConstellationStore';
import { MigrationStatus } from '../types/graph';

const OPTIONS: { value: MigrationStatus; label: string }[] = [
  { value: 'ec2', label: 'EC2' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'eks', label: 'EKS' },
  { value: 'stays-on-ec2', label: 'Stays on EC2' },
];

export const RecordMigrationModal: React.FC = () => {
  const nodeId = useConstellationStore((s) => s.recordModalNodeId);
  const openRecordModal = useConstellationStore((s) => s.openRecordModal);
  const realStatuses = useConstellationStore((s) => s.realStatuses);
  const recordActualMigration = useConstellationStore((s) => s.recordActualMigration);
  const theme = useConstellationStore((s) => s.theme);

  const [newStatus, setNewStatus] = useState<MigrationStatus>('eks');
  const [note, setNote] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (nodeId) {
      const cur = realStatuses[nodeId] ?? 'ec2';
      setNewStatus(cur === 'ec2' || cur === 'in-progress' ? 'eks' : cur);
      setNote('');
      setConfirmName('');
    }
  }, [nodeId, realStatuses]);

  if (!nodeId) return null;

  const oldStatus = realStatuses[nodeId] ?? 'ec2';
  const matches = confirmName.trim() === nodeId;
  const isDark = theme === 'dark';

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matches || saving) return;
    setSaving(true);

    const { updatedBytes, backupBytes, baseName } = recordActualMigration(
      nodeId,
      newStatus,
      note
    );

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const updatedFilename = `${baseName}-updated-${stamp}.xlsx`;
    const backupFilename = `${baseName}-backup-${stamp}.xlsx`;

    // Always keep a backup copy, and never silently overwrite the original file
    downloadBytes(backupBytes, backupFilename);

    const win = window as unknown as {
      showSaveFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandle>;
    };
    if (win.showSaveFilePicker) {
      try {
        const handle = await win.showSaveFilePicker({
          suggestedName: updatedFilename,
          types: [
            {
              description: 'Excel Workbook (.xlsx)',
              accept: {
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
              },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(new Blob([updatedBytes.buffer as ArrayBuffer]));
        await writable.close();
        setSaving(false);
        return;
      } catch {
        // User cancelled native save dialog -> fallback to safe copy download
      }
    }

    downloadBytes(updatedBytes, updatedFilename);
    setSaving(false);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        onClick={() => openRecordModal(null)}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-md rounded-2xl p-5 flex flex-col gap-4 border-amber-500/40 ${
            isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900'
          }`}
          data-testid="record-migration-modal"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <h2 className="font-display text-sm font-semibold">Record Actual Migration</h2>
                <p className="text-[11px] text-slate-400">
                  Exports a new Excel copy with a Change Log row plus a backup copy. Never overwrites
                  your original file.
                </p>
              </div>
            </div>
            <button
              onClick={() => openRecordModal(null)}
              className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleConfirm} className="flex flex-col gap-3 text-xs">
            <div className="rounded-xl bg-slate-500/10 p-3 flex items-center justify-between">
              <span className="font-mono-code font-bold text-cyan-300">{nodeId}</span>
              <span className="text-[11px] text-slate-400">
                Current: <strong className="text-slate-200">{STATUS_LABELS[oldStatus]}</strong>
              </span>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">New Actual Status</label>
              <div className="grid grid-cols-2 gap-1.5">
                {OPTIONS.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => setNewStatus(opt.value)}
                    className={`rounded-lg py-1.5 px-2 border text-[11px] font-medium cursor-pointer ${
                      newStatus === opt.value
                        ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                        : 'border-slate-500/25 text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Change Log Note (optional)
              </label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Cutover verified in prod-eks-us-east-1"
                className="w-full rounded-lg border border-slate-500/30 bg-slate-900/60 px-2.5 py-1.5 text-xs outline-none focus:border-cyan-400/50"
                data-testid="record-note-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-amber-300">
                Type <code className="font-mono-code font-bold">{nodeId}</code> to confirm:
              </label>
              <input
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                placeholder={nodeId}
                autoFocus
                className="w-full rounded-lg border border-amber-500/40 bg-slate-950/70 px-2.5 py-1.5 font-mono-code text-xs outline-none focus:border-amber-400"
                data-testid="record-confirm-input"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => openRecordModal(null)}
                className="rounded-xl px-3 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!matches || saving}
                data-testid="record-confirm-btn"
                className="flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Save Updated Copy & Backup
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
