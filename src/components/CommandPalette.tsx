import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Database, Flame, Route, Search, Server, Sparkles } from 'lucide-react';
import { STATUS_HEX } from '../canvas/textures';
import { useConstellationStore } from '../store/useConstellationStore';

interface PaletteItem {
  id: string;
  title: string;
  subtitle: string;
  kind: 'node' | 'command';
  badge?: string;
  badgeColor?: string;
  onSelect: () => void;
}

function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase().trim();
  const t = target.toLowerCase();
  if (!q) return 1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 85;
  const idx = t.indexOf(q);
  if (idx !== -1) return 65 - idx * 0.5;

  let qi = 0;
  let score = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      score += 3;
    }
  }
  return qi === q.length ? score : 0;
}

export const CommandPalette: React.FC = () => {
  const open = useConstellationStore((s) => s.commandPaletteOpen);
  const setOpen = useConstellationStore((s) => s.setCommandPaletteOpen);
  const nodes = useConstellationStore((s) => s.topology.nodes);
  const flyToNode = useConstellationStore((s) => s.flyToNode);
  const selectNode = useConstellationStore((s) => s.selectNode);
  const triggerBlastRadius = useConstellationStore((s) => s.triggerBlastRadius);
  const setPathEndpoints = useConstellationStore((s) => s.setPathEndpoints);
  const setFilters = useConstellationStore((s) => s.setFilters);
  const resetFilters = useConstellationStore((s) => s.resetFilters);
  const setViewMode = useConstellationStore((s) => s.setViewMode);
  const setDockOpen = useConstellationStore((s) => s.setDockOpen);
  const theme = useConstellationStore((s) => s.theme);

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim();
    const list: PaletteItem[] = [];

    const blastMatch = q.match(/^(?:show\s+)?blast(?:\s+radius)?(?:\s+of)?\s+(.+)$/i);
    if (blastMatch) {
      const targetToken = blastMatch[1].trim().toLowerCase();
      const matched = nodes.filter((n) => n.id.toLowerCase().includes(targetToken)).slice(0, 6);
      for (const n of matched) {
        list.push({
          id: `cmd-blast-${n.id}`,
          title: `Show blast radius of ${n.id}`,
          subtitle: `${n.inDegree} callers · Risk ${n.riskScore}/100`,
          kind: 'command',
          badge: 'BLAST',
          badgeColor: '#F43F5E',
          onSelect: () => {
            triggerBlastRadius(n.id);
            setOpen(false);
          },
        });
      }
    }

    const pathMatch = q.match(/^path\s+([^\s>-]+)\s*(?:->|to)\s*([^\s]+)$/i);
    if (pathMatch) {
      const fromQ = pathMatch[1].toLowerCase();
      const toQ = pathMatch[2].toLowerCase();
      const fromNode =
        nodes.find((n) => n.id.toLowerCase() === fromQ) ??
        nodes.find((n) => n.id.toLowerCase().includes(fromQ));
      const toNode =
        nodes.find((n) => n.id.toLowerCase() === toQ) ??
        nodes.find((n) => n.id.toLowerCase().includes(toQ));
      if (fromNode && toNode) {
        list.push({
          id: `cmd-path-${fromNode.id}-${toNode.id}`,
          title: `Trace path: ${fromNode.id} → ${toNode.id}`,
          subtitle: 'Compute shortest dependency chain',
          kind: 'command',
          badge: 'PATH',
          badgeColor: '#FACC15',
          onSelect: () => {
            setPathEndpoints(fromNode.id, toNode.id);
            flyToNode(fromNode.id, 0.9);
            setOpen(false);
          },
        });
      }
    }

    const staticCommands: PaletteItem[] = [
      {
        id: 'cmd-unmigrated',
        title: 'Show unmigrated (EC2 only)',
        subtitle: 'Filter constellation to remaining legacy workloads',
        kind: 'command',
        badge: 'FILTER',
        badgeColor: '#F59E0B',
        onSelect: () => {
          setFilters({ statuses: ['ec2', 'in-progress', 'stays-on-ec2'] });
          setOpen(false);
        },
      },
      {
        id: 'cmd-circular',
        title: 'Show circular dependencies',
        subtitle: 'Isolate strongly connected components (cycles)',
        kind: 'command',
        badge: 'FILTER',
        badgeColor: '#EF4444',
        onSelect: () => {
          setFilters({ onlyCircular: true });
          setOpen(false);
        },
      },
      {
        id: 'cmd-reset',
        title: 'Reset all filters',
        subtitle: 'Show every service and database',
        kind: 'command',
        badge: 'RESET',
        badgeColor: '#38BDF8',
        onSelect: () => {
          resetFilters();
          setOpen(false);
        },
      },
      {
        id: 'cmd-waves',
        title: 'Open Migration Plan',
        subtitle: 'View suggested migration order & waves',
        kind: 'command',
        badge: 'PLAN',
        badgeColor: '#2DD4BF',
        onSelect: () => {
          setDockOpen(true, 'waves');
          setOpen(false);
        },
      },
      {
        id: 'cmd-view-constellation',
        title: 'Switch view: Constellation',
        subtitle: 'Force-directed topology overview',
        kind: 'command',
        badge: 'VIEW 1',
        badgeColor: '#38BDF8',
        onSelect: () => {
          setViewMode('constellation');
          setOpen(false);
        },
      },
      {
        id: 'cmd-view-flow',
        title: 'Switch view: Flow',
        subtitle: 'Callers on left, dependencies on right',
        kind: 'command',
        badge: 'VIEW 2',
        badgeColor: '#FB923C',
        onSelect: () => {
          setViewMode('flow');
          setOpen(false);
        },
      },
      {
        id: 'cmd-view-hierarchy',
        title: 'Switch view: Hierarchy',
        subtitle: 'Tiered dependency layers from ingress to databases',
        kind: 'command',
        badge: 'VIEW 3',
        badgeColor: '#34D399',
        onSelect: () => {
          setViewMode('hierarchy');
          setOpen(false);
        },
      },
    ];

    const scoredCmds = staticCommands
      .map((c) => ({ item: c, score: q ? fuzzyScore(q, c.title) : 10 }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, q ? 4 : 3)
      .map((x) => x.item);

    list.push(...scoredCmds);

    const scoredNodes = nodes
      .map((n) => ({
        node: n,
        score: q ? Math.max(fuzzyScore(q, n.id), fuzzyScore(q, n.community) * 0.7) : n.inDegree + 1,
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);

    for (const { node } of scoredNodes) {
      list.push({
        id: `node-${node.id}`,
        title: node.id,
        subtitle: `${node.community} · ${node.nodeCount} nodes · in:${node.inDegree} out:${node.outDegree}`,
        kind: 'node',
        badge: node.status.toUpperCase(),
        badgeColor: STATUS_HEX[node.status],
        onSelect: () => {
          selectNode(node.id, true);
          flyToNode(node.id, 1.2);
          setOpen(false);
        },
      });
    }

    return list;
  }, [
    query,
    nodes,
    triggerBlastRadius,
    setOpen,
    setPathEndpoints,
    flyToNode,
    setFilters,
    resetFilters,
    setDockOpen,
    setViewMode,
    selectNode,
  ]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && items[activeIdx]) {
      e.preventDefault();
      items[activeIdx].onSelect();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const isDark = theme === 'dark';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-[12vh] px-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xl overflow-hidden rounded-2xl ${
              isDark ? 'hud-glass text-slate-100' : 'hud-glass-light text-slate-900'
            }`}
            data-testid="command-palette-modal"
          >
            <div className="flex items-center gap-3 border-b border-slate-500/20 px-4 py-3.5">
              <Search className="w-4 h-4 text-cyan-400 shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder='Search services, or try "blast db_orders", "path svc_edge_cdn -> db_payments"...'
                className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400 font-mono-code"
                data-testid="command-palette-input"
              />
              <kbd className="rounded bg-slate-700/60 px-1.5 py-0.5 text-[10px] font-mono-code text-slate-300">
                ESC
              </kbd>
            </div>

            <div className="max-h-[52vh] overflow-y-auto p-2">
              {items.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No matching services or commands.
                </div>
              ) : (
                items.map((item, idx) => {
                  const active = idx === activeIdx;
                  const nodeObj =
                    item.kind === 'node'
                      ? nodes.find((n) => `node-${n.id}` === item.id)
                      : undefined;
                  return (
                    <button
                      key={item.id}
                      onClick={item.onSelect}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-cyan-500/15 border border-cyan-400/35'
                            : 'bg-cyan-500/10 border border-cyan-500/40'
                          : 'border border-transparent hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.kind === 'command' ? (
                          item.badge === 'BLAST' ? (
                            <Flame className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : item.badge === 'PATH' ? (
                            <Route className="w-4 h-4 text-yellow-300 shrink-0" />
                          ) : (
                            <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
                          )
                        ) : nodeObj?.kind === 'database' ? (
                          <Database className="w-4 h-4 text-indigo-400 shrink-0" />
                        ) : (
                          <Server className="w-4 h-4 text-cyan-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold font-mono-code">
                            {item.title}
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      {item.badge && (
                        <span
                          className="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-mono-code font-semibold"
                          style={{
                            color: item.badgeColor,
                            backgroundColor: `${item.badgeColor}1f`,
                            border: `1px solid ${item.badgeColor}44`,
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
