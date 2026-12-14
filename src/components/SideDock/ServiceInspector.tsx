import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckSquare,
  ClipboardList,
  Database,
  Expand,
  Flame,
  Lock,
  Pin,
  Route,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { isEksZone, STATUS_HEX, STATUS_LABELS } from '../../canvas/textures';
import { useConstellationStore } from '../../store/useConstellationStore';
import { MigrationStatus } from '../../types/graph';
import { ImpactChecklistTab } from './ImpactChecklistTab';

const STATUS_OPTIONS: { value: MigrationStatus; label: string }[] = [
  { value: 'ec2', label: 'EC2' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'eks', label: 'EKS' },
  { value: 'stays-on-ec2', label: 'Stays on EC2' },
];

export const ServiceInspector: React.FC = () => {
  const [subTab, setSubTab] = useState<'overview' | 'impact'>('overview');
  const selectedId = useConstellationStore((s) => s.selectedNodeId);
  const topology = useConstellationStore((s) => s.topology);
  const realStatuses = useConstellationStore((s) => s.realStatuses);
  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const simulateStatusChange = useConstellationStore((s) => s.simulateStatusChange);
  const openRecordModal = useConstellationStore((s) => s.openRecordModal);
  const toggleDatabaseInPlan = useConstellationStore((s) => s.toggleDatabaseInPlan);
  const selectNode = useConstellationStore((s) => s.selectNode);
  const notes = useConstellationStore((s) => s.notes);
  const setNodeNote = useConstellationStore((s) => s.setNodeNote);
  const pinnedIds = useConstellationStore((s) => s.pinnedIds);
  const togglePinNode = useConstellationStore((s) => s.togglePinNode);
  const explodedIds = useConstellationStore((s) => s.explodedIds);
  const toggleExplodeNode = useConstellationStore((s) => s.toggleExplodeNode);
  const triggerBlastRadius = useConstellationStore((s) => s.triggerBlastRadius);
  const setPathEndpoints = useConstellationStore((s) => s.setPathEndpoints);
  const pathFromId = useConstellationStore((s) => s.pathFromId);
  const checkedChecklistItems = useConstellationStore((s) => s.checkedChecklistItems);

  if (!selectedId || !topology.nodeMap[selectedId]) {
    return (
      <div className="p-4 text-xs text-slate-400">
        Select any star or database in the constellation to inspect its callers, dependencies,
        migration state, risk score, and migration impact checklist.
      </div>
    );
  }

  const node = topology.nodeMap[selectedId];
  const realStatus = realStatuses[selectedId] ?? node.status;
  const isLockedOnEc2 = realStatus === 'stays-on-ec2';
  const inbound = topology.graph.hasNode(selectedId)
    ? topology.graph.inNeighbors(selectedId).sort()
    : [];
  const outbound = topology.graph.hasNode(selectedId)
    ? topology.graph.outNeighbors(selectedId).sort()
    : [];
  const isPinned = pinnedIds.includes(selectedId);
  const isExploded = explodedIds.includes(selectedId);
  const eksCallers = inbound.filter((id) => {
    const st = topology.nodeMap[id]?.status;
    return st ? isEksZone(st) : false;
  });
  const checkedCount = (checkedChecklistItems[selectedId] ?? []).length;

  return (
    <div className="flex flex-col gap-3.5 p-4 text-xs" data-testid="service-inspector">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {node.kind === 'database' ? (
            <Database className="w-5 h-5 text-indigo-400 shrink-0" />
          ) : isLockedOnEc2 ? (
            <Lock className="w-5 h-5 text-amber-400 shrink-0" />
          ) : (
            <Server className="w-5 h-5 text-cyan-400 shrink-0" />
          )}
          <div className="min-w-0">
            <h3 className="truncate font-mono-code text-sm font-bold">{node.id}</h3>
            <p className="text-[11px] text-slate-400">
              {node.kind === 'database' ? 'Database' : 'Service'} · {STATUS_LABELS[node.status]} ·{' '}
              {node.community}
            </p>
          </div>
        </div>
        <span
          className="rounded-md px-2 py-0.5 text-[10px] font-mono-code font-bold shrink-0"
          style={{
            color: STATUS_HEX[node.status],
            backgroundColor: `${STATUS_HEX[node.status]}22`,
          }}
        >
          Risk {node.riskScore}/100
        </span>
      </div>

      {/* Overview vs Migration Impact & Changes Sub-Tab */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-500/25 bg-slate-950/50 p-1">
        <button
          onClick={() => setSubTab('overview')}
          data-testid="inspector-subtab-overview"
          className={`rounded-lg py-1.5 text-[11px] font-medium cursor-pointer transition ${
            subTab === 'overview'
              ? 'bg-cyan-500/20 text-cyan-200 font-semibold border border-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Overview
        </button>
        <button
          onClick={() => setSubTab('impact')}
          data-testid="inspector-subtab-impact"
          className={`rounded-lg py-1.5 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition ${
            subTab === 'impact'
              ? 'bg-cyan-500/20 text-cyan-200 font-semibold border border-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ClipboardList className="w-3 h-3" />
          <span>Impact &amp; Changes</span>
          {checkedCount > 0 && (
            <span className="rounded-full bg-teal-500/25 px-1.5 text-[9px] text-teal-200 font-mono-code">
              {checkedCount}
            </span>
          )}
        </button>
      </div>

      {subTab === 'impact' ? (
        <ImpactChecklistTab node={node} />
      ) : (
        <>

      {/* Derived Alerts */}
      {node.status === 'stays-on-ec2' && (
        <div
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-200 flex flex-col gap-1"
          data-testid="stays-on-ec2-banner"
        >
          <div className="font-semibold flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            Permanent EC2 Workload (Locked)
          </div>
          <div className="text-amber-100/80">
            Excluded from migration waves & auto-suggestions.
            {eksCallers.length > 0 && (
              <>
                {' '}
                Called by <strong>{eksCallers.length}</strong> migrated EKS service
                {eksCallers.length === 1 ? '' : 's'} (cross-env traffic).
              </>
            )}
          </div>
        </div>
      )}

      {node.kind === 'database' && (
        <label className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-2.5 text-[11px] flex items-center justify-between gap-2 cursor-pointer">
          <div>
            <div className="font-semibold text-indigo-200">Database Category</div>
            <div className="text-[10px] text-slate-400">
              Excluded from suggested waves by default
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-indigo-200 shrink-0">
            <input
              type="checkbox"
              checked={Boolean(node.includedInPlan)}
              onChange={() => toggleDatabaseInPlan(node.id)}
              className="accent-indigo-400"
              data-testid="db-include-in-plan"
            />
            Include in plan
          </span>
        </label>
      )}

      {node.sccId !== null && (
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-2.5 text-[11px] text-red-200 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          <span>Part of a circular dependency cycle — migrate cycle peers together.</span>
        </div>
      )}

      {/* Metrics row */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-500/10 p-2">
          <div className="font-mono-code text-sm font-bold">{node.nodeCount}</div>
          <div className="text-[10px] text-slate-400">Instances</div>
        </div>
        <div className="rounded-lg bg-orange-500/10 p-2">
          <div className="font-mono-code text-sm font-bold text-orange-300">{node.inDegree}</div>
          <div className="text-[10px] text-slate-400">Callers</div>
        </div>
        <div className="rounded-lg bg-cyan-500/10 p-2">
          <div className="font-mono-code text-sm font-bold text-cyan-300">{node.outDegree}</div>
          <div className="text-[10px] text-slate-400">Deps</div>
        </div>
      </div>

      {/* Status Simulation vs Read-Only Safe Controls */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span>{simulationMode ? 'Simulate Status (Temporary)' : 'Real Status (Read-Only)'}</span>
          {simulationMode && node.status !== realStatus && (
            <button
              onClick={() => setSubTab('impact')}
              className="text-[10px] text-amber-300 hover:underline cursor-pointer"
              title="Inspect updated Impact Checklist after simulated move"
            >
              Real: {STATUS_LABELS[realStatus]} · View Impact →
            </button>
          )}
        </div>

        {simulationMode && (
          <button
            onClick={() =>
              simulateStatusChange(node.id, isEksZone(node.status) ? 'ec2' : 'eks')
            }
            data-testid="simulate-move-btn"
            className={`mb-2 w-full flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition cursor-pointer ${
              isLockedOnEc2
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200/80'
                : 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
            }`}
          >
            {isLockedOnEc2 ? (
              <>
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                Locked: Stays on EC2 (Cannot Simulate Move)
              </>
            ) : (
              <>Simulate move → {isEksZone(node.status) ? 'EC2' : 'EKS'}</>
            )}
          </button>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {STATUS_OPTIONS.map((opt) => {
            const active = node.status === opt.value;
            const disabled = !simulationMode;
            return (
              <button
                key={opt.value}
                disabled={disabled}
                onClick={() => simulateStatusChange(node.id, opt.value)}
                data-testid={`status-btn-${opt.value}`}
                title={
                  !simulationMode
                    ? 'Enable Simulation in top bar to test temporary moves'
                    : isLockedOnEc2
                      ? 'Locked Stays-on-EC2 service — click to see refusal notice'
                      : `Simulate moving to ${opt.label}`
                }
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium border transition ${
                  active
                    ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                    : 'border-slate-500/20 bg-slate-500/5 text-slate-400'
                } ${
                  disabled
                    ? 'opacity-65 cursor-not-allowed'
                    : isLockedOnEc2
                      ? 'opacity-75 hover:border-rose-400/40 cursor-pointer'
                      : 'hover:text-slate-100 cursor-pointer'
                }`}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full mr-1.5"
                  style={{ backgroundColor: STATUS_HEX[opt.value] }}
                />
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => openRecordModal(node.id)}
          data-testid="record-actual-migration-btn"
          className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Record Actual Migration...
        </button>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          onClick={() => triggerBlastRadius(node.id)}
          className="flex items-center justify-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
        >
          <Flame className="w-3.5 h-3.5" />
          Blast
        </button>
        <button
          onClick={() => toggleExplodeNode(node.id)}
          className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] cursor-pointer ${
            isExploded
              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
              : 'border-slate-500/25 bg-slate-500/10 text-slate-300'
          }`}
        >
          <Expand className="w-3.5 h-3.5" />
          {isExploded ? 'Collapse' : 'Explode'}
        </button>
        <button
          onClick={() => togglePinNode(node.id)}
          className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] cursor-pointer ${
            isPinned
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              : 'border-slate-500/25 bg-slate-500/10 text-slate-300'
          }`}
        >
          <Pin className="w-3.5 h-3.5" />
          {isPinned ? 'Pinned' : 'Pin'}
        </button>
      </div>

      {/* Path Tracer Start/End */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setPathEndpoints(node.id, null)}
          className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-slate-500/25 bg-slate-500/10 py-1.5 text-[11px] text-slate-200 hover:border-yellow-400/50 cursor-pointer"
        >
          <Route className="w-3.5 h-3.5 text-yellow-300" />
          Set Path Start
        </button>
        {pathFromId && pathFromId !== node.id && (
          <button
            onClick={() => setPathEndpoints(pathFromId, node.id)}
            className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-yellow-400/50 bg-yellow-400/15 py-1.5 text-[11px] text-yellow-200 hover:bg-yellow-400/25 cursor-pointer"
          >
            Trace to Here
          </button>
        )}
      </div>

      {/* Inbound Callers */}
      <div>
        <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-orange-300">
          <ArrowDownLeft className="w-3.5 h-3.5" />
          Callers ({inbound.length})
        </div>
        <div className="flex flex-wrap gap-1">
          {inbound.length === 0 ? (
            <span className="text-[11px] text-slate-500">No callers</span>
          ) : (
            inbound.map((id) => (
              <button
                key={id}
                onClick={() => selectNode(id, true)}
                className="rounded-md bg-orange-500/10 border border-orange-500/25 px-2 py-0.5 font-mono-code text-[11px] text-orange-200 hover:bg-orange-500/25 cursor-pointer"
              >
                {id}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Outbound Dependencies */}
      <div>
        <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-cyan-300">
          <ArrowUpRight className="w-3.5 h-3.5" />
          Dependencies ({outbound.length})
        </div>
        <div className="flex flex-wrap gap-1">
          {outbound.length === 0 ? (
            <span className="text-[11px] text-slate-500">No dependencies</span>
          ) : (
            outbound.map((id) => (
              <button
                key={id}
                onClick={() => selectNode(id, true)}
                className="rounded-md bg-cyan-500/10 border border-cyan-500/25 px-2 py-0.5 font-mono-code text-[11px] text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
              >
                {id}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Notes */}
      <div>
        <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-400">
          <CheckSquare className="w-3 h-3" />
          Service Notes
        </label>
        <textarea
          rows={3}
          value={notes[node.id] ?? ''}
          onChange={(e) => setNodeNote(node.id, e.target.value)}
          placeholder="Add owner, Helm chart notes, or cutover notes..."
          className="w-full rounded-lg border border-slate-500/25 bg-slate-900/40 p-2 text-xs outline-none focus:border-cyan-400/50"
        />
      </div>
        </>
      )}
    </div>
  );
};
