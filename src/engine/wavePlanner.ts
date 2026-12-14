import Graph, { DirectedGraph } from 'graphology';
import { stronglyConnectedComponents } from 'graphology-components';
import {
  CrossEnvWarning,
  CustomWaveEntry,
  MigrationStatus,
  MigrationSuggestion,
  MigrationWave,
  PlanStrategy,
  ServiceEdge,
  ServiceNode,
  WavePlanValidationWarning,
} from '../types/graph';

export function isOnEks(status: MigrationStatus): boolean {
  return status === 'eks';
}

export function isLockedOnEc2(node: Pick<ServiceNode, 'status' | 'staysOnEc2'>): boolean {
  return node.status === 'stays-on-ec2' || Boolean(node.staysOnEc2);
}

/**
 * Generates recommended migration waves:
 * - Excludes already-migrated (EKS), Stays-on-EC2, and Databases (unless explicitly includedInPlan)
 * - Keeps strongly connected components (circular groups) together in the same wave
 * - Respects PlanStrategy: 'dependencies-first' (default) vs 'callers-first'
 */
export function generateMigrationWaves(
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  nodes: ServiceNode[],
  strategy: PlanStrategy = 'dependencies-first'
): MigrationWave[] {
  const eligible = nodes.filter(
    (n) =>
      n.status !== 'eks' &&
      !isLockedOnEc2(n) &&
      (n.kind !== 'database' || Boolean(n.includedInPlan))
  );
  if (eligible.length === 0) return [];

  const eligibleSet = new Set(eligible.map((n) => n.id));
  const sccs = stronglyConnectedComponents(graph as unknown as Graph).filter((comp) =>
    comp.some((id) => eligibleSet.has(id))
  );
  const nodeToComp = new Map<string, number>();
  const filteredSccs = sccs.map((comp, idx) => {
    const kept = comp.filter((id) => eligibleSet.has(id));
    for (const id of kept) nodeToComp.set(id, idx);
    return kept;
  });

  const compCount = filteredSccs.length;
  const compDeps = Array.from({ length: compCount }, () => new Set<number>());

  graph.forEachEdge((_, __, source, target) => {
    const cSrc = nodeToComp.get(source);
    const cTgt = nodeToComp.get(target);
    if (cSrc === undefined || cTgt === undefined || cSrc === cTgt) return;
    if (strategy === 'dependencies-first') {
      // Caller (source) waits for dependency (target)
      compDeps[cSrc].add(cTgt);
    } else {
      // Dependency (target) waits for caller (source)
      compDeps[cTgt].add(cSrc);
    }
  });

  const memo = new Map<number, number>();
  const visiting = new Set<number>();

  const getDepth = (cIdx: number): number => {
    if (memo.has(cIdx)) return memo.get(cIdx)!;
    if (visiting.has(cIdx)) return 0;
    visiting.add(cIdx);
    let maxDep = -1;
    for (const dep of compDeps[cIdx]) {
      maxDep = Math.max(maxDep, getDepth(dep));
    }
    visiting.delete(cIdx);
    const d = maxDep + 1;
    memo.set(cIdx, d);
    return d;
  };

  const waveBuckets = new Map<number, { ids: string[]; hasCycle: boolean; notes: Set<string> }>();
  for (let c = 0; c < compCount; c++) {
    const depth = getDepth(c);
    if (!waveBuckets.has(depth)) {
      waveBuckets.set(depth, { ids: [], hasCycle: false, notes: new Set() });
    }
    const bucket = waveBuckets.get(depth)!;
    const compNodes = filteredSccs[c];
    bucket.ids.push(...compNodes);
    if (compNodes.length > 1) {
      bucket.hasCycle = true;
      bucket.notes.add(`Circular group kept together (${compNodes.join(' ↔ ')})`);
    }
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const sortedDepths = [...waveBuckets.keys()].sort((a, b) => a - b);

  return sortedDepths.map((depth, idx) => {
    const bucket = waveBuckets.get(depth)!;
    const sortedIds = [...bucket.ids].sort((a, b) => {
      const na = nodeMap.get(a);
      const nb = nodeMap.get(b);
      if (!na || !nb) return a.localeCompare(b);
      return na.riskScore - nb.riskScore || a.localeCompare(b);
    });

    const notes = [...bucket.notes];
    if (idx === 0) {
      notes.unshift(
        strategy === 'dependencies-first'
          ? 'Lowest-dependency services — no unmigrated eligible dependencies'
          : 'Ingress / edge callers first — no unmigrated eligible callers'
      );
    }

    return {
      id: `wave-${idx + 1}`,
      index: idx + 1,
      title: `Wave ${idx + 1} (${sortedIds.length} svc)`,
      nodeIds: sortedIds,
      containsCycle: bucket.hasCycle,
      notes,
    };
  });
}

export interface SuggestionBundle {
  suggestions: MigrationSuggestion[];
  nextBest: MigrationSuggestion | null;
  suggestionMap: Record<string, MigrationSuggestion>;
}

/**
 * Computes live per-service migration suggestions from the current state (real or simulated):
 * - Excludes EKS, Stays-on-EC2, and Databases (unless explicitly includedInPlan)
 * - Evaluates readiness under PlanStrategy ('dependencies-first' vs 'callers-first')
 * - Flags shared databases, circular SCC groups, and cross-environment call impact
 * - Picks the "next best service to migrate"
 */
export function computeMigrationSuggestions(
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  nodes: ServiceNode[],
  waves: MigrationWave[],
  strategy: PlanStrategy = 'dependencies-first'
): SuggestionBundle {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const waveIndexByNode = new Map<string, number>();
  for (const w of waves) {
    for (const id of w.nodeIds) waveIndexByNode.set(id, w.index);
  }

  const eligible = nodes.filter(
    (n) =>
      n.status !== 'eks' &&
      !isLockedOnEc2(n) &&
      (n.kind !== 'database' || Boolean(n.includedInPlan))
  );

  const eligibleSet = new Set(eligible.map((n) => n.id));
  const suggestions: MigrationSuggestion[] = [];

  for (const node of eligible) {
    const outNeighbors = graph.hasNode(node.id) ? graph.outNeighbors(node.id) : [];
    const inNeighbors = graph.hasNode(node.id) ? graph.inNeighbors(node.id) : [];

    // Direct dependencies / callers that are still eligible on EC2/in-progress (excluding same-SCC peers)
    const rawBlockers = strategy === 'dependencies-first' ? outNeighbors : inNeighbors;
    const unreadyBlockers: string[] = [];
    const sameSccPeers: string[] = [];

    for (const peerId of rawBlockers) {
      const peer = nodeMap.get(peerId);
      if (!peer) continue;
      if (node.sccId !== null && peer.sccId === node.sccId) {
        if (peer.status !== 'eks' && !isLockedOnEc2(peer)) {
          sameSccPeers.push(peerId);
        }
        continue;
      }
      if (eligibleSet.has(peerId)) {
        unreadyBlockers.push(peerId);
      }
    }

    // Shared DB dependencies
    const sharedDbs: string[] = [];
    for (const depId of outNeighbors) {
      const dep = nodeMap.get(depId);
      if (dep && dep.kind === 'database' && dep.inDegree >= 2) {
        sharedDbs.push(depId);
      }
    }

    // Stays-on-EC2 neighbors (permanent cross-env coupling)
    const lockedNeighbors = [...new Set([...outNeighbors, ...inNeighbors])].filter((id) => {
      const peer = nodeMap.get(id);
      return peer ? isLockedOnEc2(peer) : false;
    });

    // Cross-environment call delta if moved from EC2 -> EKS right now
    let crossEnvDelta = 0;
    for (const peerId of [...outNeighbors, ...inNeighbors]) {
      const peer = nodeMap.get(peerId);
      if (!peer) continue;
      if (isOnEks(peer.status)) {
        // Moving to EKS eliminates a current cross-env call
        crossEnvDelta -= 1;
      } else {
        // Neighbor stays on EC2 (or in-progress/locked), so moving creates a cross-env call
        crossEnvDelta += 1;
      }
    }

    // Compute recommendation score / risk level
    const secondaryCount = strategy === 'dependencies-first' ? inNeighbors.length : outNeighbors.length;
    const factors: string[] = [];

    if (unreadyBlockers.length === 0) {
      factors.push(
        strategy === 'dependencies-first'
          ? 'No unmigrated dependencies'
          : 'No unmigrated callers'
      );
    } else {
      factors.push(
        `${unreadyBlockers.length} unmigrated ${
          strategy === 'dependencies-first' ? 'dependency' : 'caller'
        }${unreadyBlockers.length > 1 ? 's' : ''} (${unreadyBlockers.slice(0, 2).join(', ')})`
      );
    }

    factors.push(
      `${secondaryCount} ${strategy === 'dependencies-first' ? 'caller' : 'dep'}${
        secondaryCount === 1 ? '' : 's'
      }`
    );

    if (sameSccPeers.length > 0) {
      factors.push(`Circular group with ${sameSccPeers.join(', ')} (move together)`);
    }
    if (sharedDbs.length > 0) {
      factors.push(`Shared DB${sharedDbs.length > 1 ? 's' : ''}: ${sharedDbs.join(', ')}`);
    }
    if (lockedNeighbors.length > 0) {
      factors.push(`Stays-on-EC2 neighbor${lockedNeighbors.length > 1 ? 's' : ''}: ${lockedNeighbors.join(', ')}`);
    }
    if (crossEnvDelta <= 0) {
      factors.push(
        crossEnvDelta === 0
          ? 'Neutral cross-env call impact'
          : `Reduces cross-env calls by ${Math.abs(crossEnvDelta)}`
      );
    } else {
      factors.push(`Adds ${crossEnvDelta} temporary cross-env call${crossEnvDelta === 1 ? '' : 's'}`);
    }

    // Risk score & level
    let riskScore = node.riskScore;
    if (unreadyBlockers.length > 0) riskScore = Math.min(100, riskScore + unreadyBlockers.length * 10);
    if (sharedDbs.length > 0) riskScore = Math.min(100, riskScore + sharedDbs.length * 6);

    const riskLevel: 'Low' | 'Medium' | 'High' =
      riskScore < 35 && unreadyBlockers.length === 0 && sameSccPeers.length === 0
        ? 'Low'
        : riskScore >= 65 || unreadyBlockers.length >= 2 || (sameSccPeers.length > 0 && unreadyBlockers.length > 0)
          ? 'High'
          : 'Medium';

    const waveIndex = waveIndexByNode.get(node.id) ?? Math.max(1, waves.length);

    let reason = '';
    if (unreadyBlockers.length === 0 && sameSccPeers.length === 0) {
      reason = `${
        strategy === 'dependencies-first' ? 'No unmigrated dependencies' : 'No unmigrated callers'
      }; ${secondaryCount} ${strategy === 'dependencies-first' ? 'caller' : 'dep'}${
        secondaryCount === 1 ? '' : 's'
      }; ${riskLevel.toLowerCase()} risk`;
      if (sharedDbs.length > 0) {
        reason += ` (uses shared ${sharedDbs[0]})`;
      }
    } else if (unreadyBlockers.length === 0 && sameSccPeers.length > 0) {
      reason = `Circular group with ${sameSccPeers.join(', ')} — migrate wave together`;
    } else {
      reason = `Wait for ${unreadyBlockers.slice(0, 2).join(', ')}${
        unreadyBlockers.length > 2 ? ` +${unreadyBlockers.length - 2}` : ''
      } first`;
    }

    suggestions.push({
      nodeId: node.id,
      waveIndex,
      reason,
      riskLevel,
      riskScore,
      factors,
      unreadyBlockers,
      sharedDbs,
      crossEnvDelta,
    });
  }

  // Sort: ready first, earlier wave first, minimizes cross-env calls, fewer dependents/secondary churn, lower risk
  suggestions.sort((a, b) => {
    const aReady = a.unreadyBlockers.length === 0 ? 0 : 1;
    const bReady = b.unreadyBlockers.length === 0 ? 0 : 1;
    if (aReady !== bReady) return aReady - bReady;
    if (a.waveIndex !== b.waveIndex) return a.waveIndex - b.waveIndex;
    if (a.crossEnvDelta !== b.crossEnvDelta) return a.crossEnvDelta - b.crossEnvDelta;
    if (a.riskScore !== b.riskScore) return a.riskScore - b.riskScore;
    return a.nodeId.localeCompare(b.nodeId);
  });

  const suggestionMap: Record<string, MigrationSuggestion> = {};
  for (const s of suggestions) suggestionMap[s.nodeId] = s;

  return {
    suggestions,
    nextBest: suggestions[0] ?? null,
    suggestionMap,
  };
}

/**
 * Evaluates all cross-environment calls where one endpoint is in EKS and the other is on EC2
 * (including In Progress and Stays on EC2).
 */
export function computeCrossEnvWarnings(
  edges: ServiceEdge[],
  statusLookup: Record<string, MigrationStatus>,
  focusNodeId?: string
): CrossEnvWarning[] {
  const warnings: CrossEnvWarning[] = [];

  for (const edge of edges) {
    if (focusNodeId && edge.source !== focusNodeId && edge.target !== focusNodeId) {
      continue;
    }
    const srcStatus = statusLookup[edge.source] ?? 'ec2';
    const tgtStatus = statusLookup[edge.target] ?? 'ec2';

    const srcOnEks = isOnEks(srcStatus);
    const tgtOnEks = isOnEks(tgtStatus);

    if (!srcOnEks && tgtOnEks) {
      warnings.push({
        edgeId: edge.id,
        sourceId: edge.source,
        targetId: edge.target,
        sourceStatus: srcStatus,
        targetStatus: tgtStatus,
        message:
          srcStatus === 'stays-on-ec2'
            ? `"${edge.source}" stays on EC2 and calls migrated "${edge.target}" on EKS (permanent cross-env traffic).`
            : `Caller "${edge.source}" (EC2) makes a cross-environment call to "${edge.target}" (EKS).`,
      });
    } else if (srcOnEks && !tgtOnEks) {
      warnings.push({
        edgeId: edge.id,
        sourceId: edge.source,
        targetId: edge.target,
        sourceStatus: srcStatus,
        targetStatus: tgtStatus,
        message:
          tgtStatus === 'stays-on-ec2'
            ? `"${edge.target}" stays on EC2 and is called by migrated "${edge.source}" on EKS (cross-env traffic).`
            : `"${edge.source}" (EKS) calls "${edge.target}" still on EC2.`,
      });
    }
  }

  return warnings;
}

/**
 * Converts suggested waves into editable CustomWaveEntry rows.
 */
export function suggestedWavesToCustomEntries(waves: MigrationWave[]): CustomWaveEntry[] {
  const entries: CustomWaveEntry[] = [];
  for (const w of waves) {
    const waveName = `Wave ${w.index}`;
    w.nodeIds.forEach((serviceId, i) => {
      entries.push({
        wave: waveName,
        order: i + 1,
        service: serviceId,
        plannedDate: '',
        notes: w.notes[0] ?? '',
      });
    });
  }
  return entries;
}

/**
 * Projects CustomWaveEntry rows (+ optional empty wave headers) into MigrationWave[] for display & playback.
 */
export function buildWavesFromCustomEntries(
  customWaves: CustomWaveEntry[],
  waveNames: string[],
  nodes: ServiceNode[]
): MigrationWave[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const orderedNames = [...waveNames];
  for (const entry of customWaves) {
    const name = entry.wave.trim() || 'Wave 1';
    if (!orderedNames.includes(name)) orderedNames.push(name);
  }

  return orderedNames.map((name, idx) => {
    const items = customWaves
      .filter((e) => (e.wave.trim() || 'Wave 1') === name && e.service.trim())
      .sort((a, b) => a.order - b.order);
    const nodeIds = items.map((i) => i.service);
    const sccs = new Set<number>();
    for (const id of nodeIds) {
      const scc = nodeMap.get(id)?.sccId;
      if (scc !== null && scc !== undefined) sccs.add(scc);
    }
    const noteSet = new Set(items.map((i) => i.notes).filter((n): n is string => Boolean(n?.trim())));
    return {
      id: `custom-${name}`,
      index: idx + 1,
      title: name,
      nodeIds,
      containsCycle: sccs.size > 0,
      notes: [...noteSet],
    };
  });
}

/**
 * Validates a user's custom wave plan ("My plan") against the dependency graph and node rules:
 * - Contradicts dependency/caller order under strategy (e.g. "svc5 is in Wave 1 but depends on svc8 in Wave 3")
 * - Stays-on-EC2 or non-included DBs assigned to a wave
 * - Split circular dependency (SCC) groups
 * - Duplicate assignments or missing eligible unmigrated services
 */
export function validateCustomWaves(
  customWaves: CustomWaveEntry[],
  waveNames: string[],
  graph: DirectedGraph<ServiceNode, ServiceEdge>,
  nodes: ServiceNode[],
  strategy: PlanStrategy = 'dependencies-first'
): WavePlanValidationWarning[] {
  const warnings: WavePlanValidationWarning[] = [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const waveOrderMap = new Map<string, number>();
  waveNames.forEach((w, idx) => waveOrderMap.set(w, idx + 1));
  for (const e of customWaves) {
    const name = e.wave.trim() || 'Wave 1';
    if (!waveOrderMap.has(name)) {
      waveOrderMap.set(name, waveOrderMap.size + 1);
    }
  }

  const assignedWaveByNode = new Map<string, { waveName: string; waveRank: number }>();
  const seenCounts = new Map<string, number>();

  for (const entry of customWaves) {
    const svc = entry.service.trim();
    if (!svc) continue;
    const waveName = entry.wave.trim() || 'Wave 1';
    const rank = waveOrderMap.get(waveName) ?? 1;
    seenCounts.set(svc, (seenCounts.get(svc) ?? 0) + 1);

    const node = nodeMap.get(svc);
    if (!node) {
      warnings.push({
        id: `unknown-${waveName}-${svc}`,
        severity: 'warning',
        serviceId: svc,
        wave: waveName,
        message: `"${svc}" in ${waveName} does not exist in the loaded service graph.`,
      });
      continue;
    }

    if (isLockedOnEc2(node)) {
      warnings.push({
        id: `locked-${waveName}-${svc}`,
        severity: 'error',
        serviceId: svc,
        wave: waveName,
        message: `"${svc}" stays on EC2 and cannot be assigned to ${waveName}.`,
      });
    } else if (node.kind === 'database' && !node.includedInPlan) {
      warnings.push({
        id: `db-${waveName}-${svc}`,
        severity: 'warning',
        serviceId: svc,
        wave: waveName,
        message: `Database "${svc}" is in ${waveName} but is not marked "Include in plan".`,
      });
    } else if (node.status === 'eks') {
      warnings.push({
        id: `already-eks-${waveName}-${svc}`,
        severity: 'warning',
        serviceId: svc,
        wave: waveName,
        message: `"${svc}" in ${waveName} is already migrated to EKS.`,
      });
    }

    if (!assignedWaveByNode.has(svc)) {
      assignedWaveByNode.set(svc, { waveName, waveRank: rank });
    }
  }

  for (const [svc, count] of seenCounts.entries()) {
    if (count > 1) {
      warnings.push({
        id: `dup-${svc}`,
        severity: 'error',
        serviceId: svc,
        message: `"${svc}" appears ${count} times across waves.`,
      });
    }
  }

  // Dependency / Caller order checks & cycle split checks
  for (const [svc, { waveName, waveRank }] of assignedWaveByNode.entries()) {
    const node = nodeMap.get(svc);
    if (!node || !graph.hasNode(svc)) continue;

    const peers =
      strategy === 'dependencies-first' ? graph.outNeighbors(svc) : graph.inNeighbors(svc);

    for (const peerId of peers) {
      const peer = nodeMap.get(peerId);
      if (!peer) continue;
      if (isLockedOnEc2(peer) || peer.status === 'eks') continue;
      if (peer.kind === 'database' && !peer.includedInPlan) continue;

      const peerWave = assignedWaveByNode.get(peerId);
      if (node.sccId !== null && peer.sccId === node.sccId) {
        if (peerWave && peerWave.waveRank !== waveRank && svc < peerId) {
          warnings.push({
            id: `scc-split-${svc}-${peerId}`,
            severity: 'warning',
            serviceId: svc,
            wave: waveName,
            message: `Circular group "${svc}" ↔ "${peerId}" is split between ${waveName} and ${peerWave.waveName}.`,
          });
        }
        continue;
      }

      if (!peerWave) {
        warnings.push({
          id: `missing-peer-${svc}-${peerId}`,
          severity: 'warning',
          serviceId: svc,
          wave: waveName,
          message:
            strategy === 'dependencies-first'
              ? `"${svc}" is in ${waveName} but depends on "${peerId}" which is in no wave.`
              : `"${svc}" is in ${waveName} but its caller "${peerId}" is in no wave.`,
        });
      } else if (peerWave.waveRank > waveRank) {
        warnings.push({
          id: `order-${svc}-${peerId}`,
          severity: 'error',
          serviceId: svc,
          wave: waveName,
          message:
            strategy === 'dependencies-first'
              ? `"${svc}" is in ${waveName} (pos ${waveRank}) but depends on "${peerId}" in ${peerWave.waveName} (pos ${peerWave.waveRank}).`
              : `"${svc}" is in ${waveName} (pos ${waveRank}) but caller "${peerId}" is in ${peerWave.waveName} (pos ${peerWave.waveRank}).`,
        });
      }
    }
  }

  // Check eligible unmigrated services missing from all waves
  if (customWaves.length > 0 || waveNames.length > 0) {
    for (const node of nodes) {
      if (node.status === 'eks' || isLockedOnEc2(node)) continue;
      if (node.kind === 'database' && !node.includedInPlan) continue;
      if (!assignedWaveByNode.has(node.id)) {
        warnings.push({
          id: `unassigned-${node.id}`,
          severity: 'warning',
          serviceId: node.id,
          message: `"${node.id}" is still on EC2 and is in no wave.`,
        });
      }
    }
  }

  return warnings;
}


