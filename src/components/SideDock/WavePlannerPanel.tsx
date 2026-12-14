import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Database,
  Eye,
  FlaskConical,
  GripVertical,
  Pause,
  Play,
  Sparkles,
  Square,
} from 'lucide-react';
import { STATUS_HEX } from '../../canvas/textures';
import { useConstellationStore } from '../../store/useConstellationStore';
import { CustomPlanEditor } from './CustomPlanEditor';

const WAVE_BADGE_HEX = ['#38bdf8', '#a855f7', '#34d399', '#fbbf24', '#f472b6', '#818cf8'];

function riskBadgeClass(level: 'Low' | 'Medium' | 'High') {
  if (level === 'Low') return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  if (level === 'Medium') return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
  return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
}

export const WavePlannerPanel: React.FC = () => {
  const planMode = useConstellationStore((s) => s.planMode);
  const setPlanMode = useConstellationStore((s) => s.setPlanMode);
  const waves = useConstellationStore((s) => s.waves);
  const customWaveObjects = useConstellationStore((s) => s.customWaveObjects);
  const customPlanWarnings = useConstellationStore((s) => s.customPlanWarnings);
  const topology = useConstellationStore((s) => s.topology);
  const highlightedWaveId = useConstellationStore((s) => s.highlightedWaveId);
  const setHighlightedWave = useConstellationStore((s) => s.setHighlightedWave);
  const showWaveOutlines = useConstellationStore((s) => s.showWaveOutlines);
  const toggleShowWaveOutlines = useConstellationStore((s) => s.toggleShowWaveOutlines);
  const moveNodeToWave = useConstellationStore((s) => s.moveNodeToWave);
  const simulationMode = useConstellationStore((s) => s.simulationMode);
  const simulateStatusChange = useConstellationStore((s) => s.simulateStatusChange);
  const simulateWave = useConstellationStore((s) => s.simulateWave);
  const simulateWholePlan = useConstellationStore((s) => s.simulateWholePlan);
  const simPlanPlayback = useConstellationStore((s) => s.simPlanPlayback);
  const startSimPlanPlayback = useConstellationStore((s) => s.startSimPlanPlayback);
  const stepSimPlanPlayback = useConstellationStore((s) => s.stepSimPlanPlayback);
  const stopSimPlanPlayback = useConstellationStore((s) => s.stopSimPlanPlayback);
  const planStrategy = useConstellationStore((s) => s.planStrategy);
  const setPlanStrategy = useConstellationStore((s) => s.setPlanStrategy);
  const suggestPlan = useConstellationStore((s) => s.suggestPlan);
  const nextBestSuggestion = useConstellationStore((s) => s.nextBestSuggestion);
  const suggestionMap = useConstellationStore((s) => s.suggestionMap);
  const selectNode = useConstellationStore((s) => s.selectNode);
  const crossEnvWarnings = useConstellationStore((s) => s.crossEnvWarnings);

  const playPlanActive = useConstellationStore((s) => s.playPlanActive);
  const playPlanPlaying = useConstellationStore((s) => s.playPlanPlaying);
  const playPlanWaveStep = useConstellationStore((s) => s.playPlanWaveStep);
  const startPlayPlan = useConstellationStore((s) => s.startPlayPlan);
  const stopPlayPlan = useConstellationStore((s) => s.stopPlayPlan);
  const setPlayPlanPlaying = useConstellationStore((s) => s.setPlayPlanPlaying);
  const setPlayPlanStep = useConstellationStore((s) => s.setPlayPlanStep);

  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [dragOverWaveId, setDragOverWaveId] = useState<string | null>(null);

  const activeWaves = planMode === 'custom' ? customWaveObjects : waves;

  useEffect(() => {
    if (!playPlanActive || !playPlanPlaying) return;
    const timer = window.setInterval(() => {
      const state = useConstellationStore.getState();
      if (!state.playPlanActive || !state.playPlanPlaying) return;
      const targetLen =
        state.planMode === 'custom' ? state.customWaveObjects.length : state.waves.length;
      if (state.playPlanWaveStep >= targetLen) {
        state.setPlayPlanPlaying(false);
      } else {
        state.setPlayPlanStep(state.playPlanWaveStep + 1);
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [playPlanActive, playPlanPlaying]);

  useEffect(() => {
    if (!simPlanPlayback.active || !simPlanPlayback.playing) return;
    const timer = window.setInterval(() => {
      const state = useConstellationStore.getState();
      if (!state.simPlanPlayback.active || !state.simPlanPlayback.playing) return;
      state.stepSimPlanPlayback(true);
    }, 1400);
    return () => window.clearInterval(timer);
  }, [simPlanPlayback.active, simPlanPlayback.playing]);

  return (
    <div className="p-4 flex flex-col gap-3 text-xs" data-testid="wave-planner-panel">
      {/* Suggested Plan vs My Plan Segmented Toggle */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-500/25 bg-slate-950/50 p-1">
        <button
          onClick={() => setPlanMode('suggested')}
          data-testid="plan-mode-suggested"
          className={`rounded-lg py-1.5 text-[11px] font-medium cursor-pointer transition ${
            planMode === 'suggested'
              ? 'bg-cyan-500/20 text-cyan-200 font-semibold border border-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Suggested Plan
        </button>
        <button
          onClick={() => setPlanMode('custom')}
          data-testid="plan-mode-custom"
          className={`rounded-lg py-1.5 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition ${
            planMode === 'custom'
              ? 'bg-cyan-500/20 text-cyan-200 font-semibold border border-cyan-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>My Plan</span>
          {customPlanWarnings.length > 0 && (
            <span className="rounded-full bg-amber-500/25 px-1.5 py-0.2 text-[9px] text-amber-300 font-mono-code">
              {customPlanWarnings.length}
            </span>
          )}
        </button>
      </div>

      {/* Header + Suggest Plan + Outlines */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold">
            {planMode === 'custom' ? 'My Migration Plan' : 'Suggested Plan'}
          </h3>
          <p className="text-[11px] text-slate-400">
            {planMode === 'custom'
              ? 'Edit waves, validate dependencies, export copy'
              : `Recomputes from ${simulationMode ? 'simulated' : 'real'} state · DBs & Stays-on-EC2 excluded`}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {planMode === 'suggested' && (
            <button
              onClick={suggestPlan}
              data-testid="suggest-plan-btn"
              className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 flex items-center gap-1 cursor-pointer"
              title="Recompute optimal migration order"
            >
              <Sparkles className="w-3 h-3" />
              Suggest
            </button>
          )}
          <button
            onClick={toggleShowWaveOutlines}
            data-testid="toggle-wave-outlines"
            className={`rounded-lg border px-2 py-1 text-[11px] flex items-center gap-1 cursor-pointer ${
              showWaveOutlines
                ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-500/30 text-slate-400 hover:text-slate-200'
            }`}
            title="Show wave rings on canvas"
          >
            <Eye className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Plan Strategy Toggle */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-500/20 bg-slate-900/40 p-2">
        <span className="text-[11px] text-slate-400 font-medium">Strategy</span>
        <div className="flex rounded-lg border border-slate-500/25 overflow-hidden text-[11px]">
          <button
            onClick={() => setPlanStrategy('dependencies-first')}
            data-testid="plan-strategy-deps"
            className={`px-2 py-1 cursor-pointer transition ${
              planStrategy === 'dependencies-first'
                ? 'bg-cyan-500/20 text-cyan-200 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Dependencies first
          </button>
          <button
            onClick={() => setPlanStrategy('callers-first')}
            data-testid="plan-strategy-callers"
            className={`px-2 py-1 cursor-pointer transition ${
              planStrategy === 'callers-first'
                ? 'bg-cyan-500/20 text-cyan-200 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Callers first
          </button>
        </div>
      </div>

      {/* Rollout Preview & Batch Simulation Controls */}
      <div className="rounded-xl border border-slate-500/25 bg-slate-900/45 p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-300">
            {playPlanActive
              ? `Visual Preview: Wave ${playPlanWaveStep} / ${activeWaves.length}`
              : simPlanPlayback.active
                ? `Sim Rollout: Wave ${simPlanPlayback.step} / ${activeWaves.length}`
                : 'Simulate & Preview Rollout'}
          </span>
          {!playPlanActive ? (
            <button
              onClick={startPlayPlan}
              disabled={activeWaves.length === 0}
              data-testid="play-plan-btn"
              className="rounded-lg border border-teal-400/40 bg-teal-500/15 px-2 py-1 text-[10px] font-medium text-teal-200 hover:bg-teal-500/25 flex items-center gap-1 cursor-pointer disabled:opacity-40"
              title="Visual animation only — does not touch real or simulated state"
            >
              <Play className="w-3 h-3" />
              Play visual
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setPlayPlanPlaying(false);
                  setPlayPlanStep(playPlanWaveStep - 1);
                }}
                disabled={playPlanWaveStep <= 0}
                data-testid="play-plan-prev"
                className="rounded border border-slate-500/30 p-1 text-slate-300 hover:border-cyan-400/40 disabled:opacity-35 cursor-pointer"
                title="Previous wave"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                onClick={() => setPlayPlanPlaying(!playPlanPlaying)}
                data-testid="play-plan-toggle"
                className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-1 text-[10px] text-cyan-200 flex items-center gap-1 cursor-pointer"
              >
                {playPlanPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {playPlanPlaying ? 'Pause' : 'Resume'}
              </button>
              <button
                onClick={() => {
                  setPlayPlanPlaying(false);
                  setPlayPlanStep(playPlanWaveStep + 1);
                }}
                disabled={playPlanWaveStep >= activeWaves.length}
                data-testid="play-plan-next"
                className="rounded border border-slate-500/30 p-1 text-slate-300 hover:border-cyan-400/40 disabled:opacity-35 cursor-pointer"
                title="Next wave"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
              <button
                onClick={stopPlayPlan}
                data-testid="play-plan-stop"
                className="rounded border border-rose-400/35 bg-rose-500/10 px-1.5 py-1 text-[10px] text-rose-200 flex items-center gap-1 cursor-pointer"
                title="Stop visual playback"
              >
                <Square className="w-2.5 h-2.5" />
                Stop
              </button>
            </div>
          )}
        </div>

        {/* One-click Simulate whole plan + Step-by-step Simulation overlay controls */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-700/50">
          <button
            onClick={simulateWholePlan}
            disabled={activeWaves.length === 0}
            data-testid="simulate-whole-plan-btn"
            className="flex-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/25 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
            title="Apply all waves of the active plan to the Simulation overlay (never changes real Excel state)"
          >
            <FlaskConical className="w-3 h-3 text-amber-300" />
            Simulate whole plan
          </button>

          {!simPlanPlayback.active ? (
            <button
              onClick={startSimPlanPlayback}
              disabled={activeWaves.length === 0}
              data-testid="step-sim-plan-btn"
              className="rounded-lg border border-amber-400/35 bg-slate-900/60 px-2 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-500/20 flex items-center gap-1 cursor-pointer disabled:opacity-40"
              title="Play waves step-by-step into Simulation overlay"
            >
              <Play className="w-3 h-3" />
              Step waves
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                onClick={() => stepSimPlanPlayback(false)}
                disabled={simPlanPlayback.step >= activeWaves.length}
                data-testid="sim-step-next-btn"
                className="rounded border border-amber-400/45 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-100 cursor-pointer disabled:opacity-35"
              >
                Next Wave
              </button>
              <button
                onClick={stopSimPlanPlayback}
                className="rounded border border-rose-400/35 bg-rose-500/10 px-1.5 py-1 text-[10px] text-rose-200 cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>

      {planMode === 'custom' ? (
        <CustomPlanEditor />
      ) : (
        <>
          {/* Next Best Service Spotlight */}
      {nextBestSuggestion ? (
        <div
          data-testid="next-best-card"
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-emerald-300">
              Next Best Service
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${riskBadgeClass(
                nextBestSuggestion.riskLevel
              )}`}
            >
              {nextBestSuggestion.riskLevel} Risk ({nextBestSuggestion.riskScore})
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => selectNode(nextBestSuggestion.nodeId, true)}
              data-testid="next-best-select"
              className="font-mono-code text-sm font-semibold text-emerald-100 hover:underline text-left cursor-pointer"
            >
              {nextBestSuggestion.nodeId}
            </button>
            {simulationMode && (
              <button
                onClick={() => simulateStatusChange(nextBestSuggestion.nodeId, 'eks')}
                data-testid="next-best-simulate"
                className="rounded-md border border-teal-400/40 bg-teal-500/20 px-2 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-500/30 cursor-pointer"
              >
                Simulate → EKS
              </button>
            )}
          </div>

          <p className="text-[11px] text-emerald-100/90 leading-snug">
            {nextBestSuggestion.reason}
          </p>

          <div className="flex flex-wrap gap-1 mt-0.5">
            {nextBestSuggestion.factors.slice(0, 4).map((f) => (
              <span
                key={f}
                className="rounded bg-slate-900/50 border border-slate-500/25 px-1.5 py-0.5 text-[10px] text-slate-300"
              >
                {f}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-teal-500/30 bg-teal-500/10 p-3 text-[11px] text-teal-200">
          All eligible services are already on EKS (remaining nodes are Stays-on-EC2 or Databases).
        </div>
      )}

      {crossEnvWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            {crossEnvWarnings.length} Cross-Environment Calls Active
          </div>
        </div>
      )}

      {/* Waves List */}
      <div className="flex flex-col gap-2.5">
        {waves.map((wave) => {
          const isPreview = highlightedWaveId === wave.id;
          const isOver = dragOverWaveId === wave.id;
          const waveColor = WAVE_BADGE_HEX[(wave.index - 1) % WAVE_BADGE_HEX.length];
          return (
            <div
              key={wave.id}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverWaveId(wave.id);
              }}
              onDragLeave={() => setDragOverWaveId(null)}
              onDrop={(e) => {
                e.preventDefault();
                const droppedId = e.dataTransfer.getData('text/plain') || draggedNodeId;
                if (droppedId) moveNodeToWave(droppedId, wave.id);
                setDraggedNodeId(null);
                setDragOverWaveId(null);
              }}
              data-testid={`wave-card-${wave.index}`}
              className={`rounded-xl border p-2.5 transition ${
                isOver
                  ? 'border-cyan-400 bg-cyan-500/15'
                  : isPreview
                    ? 'border-cyan-400/70 bg-cyan-500/10'
                    : 'border-slate-500/25 bg-slate-900/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/25"
                    style={{ backgroundColor: waveColor }}
                  />
                  <span className="font-display font-semibold text-xs truncate">
                    Wave {wave.index}
                  </span>
                  <span className="text-[10px] font-mono-code text-slate-400">
                    ({wave.nodeIds.length})
                  </span>
                  {wave.containsCycle && (
                    <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-red-300">
                      CYCLE
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setHighlightedWave(isPreview ? null : wave.id)}
                    data-testid={`wave-preview-${wave.index}`}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] flex items-center gap-1 border cursor-pointer ${
                      isPreview
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-500/25 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    {isPreview ? 'Showing' : 'Focus'}
                  </button>
                  <button
                    onClick={() => simulateWave(wave.nodeIds, `Wave ${wave.index}`)}
                    data-testid={`simulate-wave-${wave.index}`}
                    className="rounded-md px-1.5 py-0.5 text-[10px] flex items-center gap-1 border border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                    title="Simulate moving this wave into EKS in the temporary overlay"
                  >
                    <FlaskConical className="w-3 h-3" />
                    Simulate wave
                  </button>
                </div>
              </div>

              {wave.notes.length > 0 && (
                <div className="mb-2 text-[10px] text-slate-400">{wave.notes[0]}</div>
              )}

              <div className="flex flex-col gap-1">
                {wave.nodeIds.map((id) => {
                  const node = topology.nodeMap[id];
                  if (!node) return null;
                  const sug = suggestionMap[id];
                  return (
                    <div
                      key={id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedNodeId(id);
                        e.dataTransfer.setData('text/plain', id);
                      }}
                      onDragEnd={() => {
                        setDraggedNodeId(null);
                        setDragOverWaveId(null);
                      }}
                      onClick={() => selectNode(id, true)}
                      data-testid={`wave-chip-${id}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-500/20 bg-slate-800/60 px-2 py-1 hover:border-cyan-400/50 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <GripVertical className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: STATUS_HEX[node.status] }}
                          />
                          <span className="font-mono-code text-[11px] font-medium truncate">
                            {id}
                          </span>
                          {sug && sug.sharedDbs.length > 0 && (
                            <span
                              className="text-amber-300/80 shrink-0"
                              title={`Shared DB: ${sug.sharedDbs.join(', ')}`}
                            >
                              <Database className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        {sug && (
                          <div className="pl-4 text-[10px] text-slate-400 truncate" title={sug.reason}>
                            {sug.reason}
                          </div>
                        )}
                      </div>
                      {sug && (
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold shrink-0 ${riskBadgeClass(
                            sug.riskLevel
                          )}`}
                        >
                          {sug.riskLevel}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
};

