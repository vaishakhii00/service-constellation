import React, { useEffect, useMemo, useRef } from 'react';
import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  computeEffectiveStatuses,
  computeFilteredIds,
  computeFocusSubgraph,
} from '../engine/visibility';
import { nodeVisualRadius } from '../layouts/constellation';
import { useConstellationStore } from '../store/useConstellationStore';
import { Point2D } from '../types/layout';
import {
  createTextureAtlas,
  FOCUS_INBOUND_COLOR,
  FOCUS_OUTBOUND_COLOR,
  hexStringToNumber,
  isEksZone,
  PATH_HIGHLIGHT_COLOR,
  STATUS_COLORS,
} from './textures';
import {
  computeQuadControlPoint,
  cubicBezierPoint,
  generateStarfield,
  lerpColor,
  quadBezierPoint,
} from './renderers/math';

export const ConstellationCanvas: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stars = useMemo(() => generateStarfield(160), []);

  // Mutable animation & interaction state kept in ref so 60fps ticker never triggers React re-renders
  const animRef = useRef<{
    curPositions: Record<string, Point2D>;
    camera: { x: number; y: number; zoom: number };
    targetCamera: { x: number; y: number; zoom: number } | null;
    panning: boolean;
    panStartScreen: Point2D;
    panStartCam: Point2D;
    draggingNodeId: string | null;
    dragStartWorld: Point2D | null;
    didDragMove: boolean;
    lassoActive: boolean;
    lassoStartWorld: Point2D | null;
    lassoEndWorld: Point2D | null;
    lastClickTime: number;
    lastClickNodeId: string | null;
    lastBgClickTime: number;
    labelPool: Map<string, Text>;
    hullLabelPool: Map<string, Text>;
    nebulaSprites: Map<string, Sprite>;
    glowSprites: Map<string, Sprite>;
    coreSprites: Map<string, Sprite>;
    specularSprites: Map<string, Sprite>;
    dbRingSprites: Map<string, Sprite>;
    visCache: {
      key: string;
      effectiveStatuses: ReturnType<typeof computeEffectiveStatuses>;
      visibleNodes: Set<string>;
      visibleEdges: Set<string>;
      focus: ReturnType<typeof computeFocusSubgraph>;
    } | null;
    edgeCacheKey: string;
    bgThemeDrawn: 'dark' | 'light' | null;
    lastAppliedCameraTs: number;
    app: Application | null;
  }>({
    curPositions: {},
    camera: { x: 0, y: 0, zoom: 0.75 },
    targetCamera: null,
    panning: false,
    panStartScreen: { x: 0, y: 0 },
    panStartCam: { x: 0, y: 0 },
    draggingNodeId: null,
    dragStartWorld: null,
    didDragMove: false,
    lassoActive: false,
    lassoStartWorld: null,
    lassoEndWorld: null,
    lastClickTime: 0,
    lastClickNodeId: null,
    lastBgClickTime: 0,
    labelPool: new Map(),
    hullLabelPool: new Map(),
    nebulaSprites: new Map(),
    glowSprites: new Map(),
    coreSprites: new Map(),
    specularSprites: new Map(),
    dbRingSprites: new Map(),
    visCache: null,
    edgeCacheKey: '',
    bgThemeDrawn: null,
    lastAppliedCameraTs: 0,
    app: null,
  });

  useEffect(() => {
    const containerEl = hostRef.current;
    if (!containerEl) return;

    let cancelled = false;
    let appInstance: Application | null = null;
    const atlas = createTextureAtlas();

    const initPixi = async () => {
      const app = new Application();
      await app.init({
        resizeTo: containerEl,
        backgroundAlpha: 0,
        antialias: true,
        preference: 'webgl',
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        preserveDrawingBuffer: false,
      });

      if (cancelled) {
        app.destroy(true, { children: true });
        return;
      }

      appInstance = app;
      animRef.current.app = app;
      app.canvas.style.display = 'block';
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      containerEl.appendChild(app.canvas);

      // On-demand PNG snapshot extractor
      (
        window as unknown as { __constellationExtractCanvas?: () => HTMLCanvasElement }
      ).__constellationExtractCanvas = () => app.renderer.extract.canvas(app.stage) as HTMLCanvasElement;

      // Static cached background stars (never cleared/redrawn per frame!)
      const bgLayer = new Graphics();
      const worldLayer = new Container();
      const zoneLayer = new Graphics();
      const nebulaLayer = new Container();
      const edgeLayer = new Graphics();
      const particleLayer = new Graphics();
      const nodeGlowLayer = new Container();
      const nodeLayer = new Graphics();
      const fxLayer = new Graphics();
      const labelLayer = new Container();

      worldLayer.addChild(
        zoneLayer,
        nebulaLayer,
        edgeLayer,
        particleLayer,
        nodeGlowLayer,
        nodeLayer,
        fxLayer,
        labelLayer
      );
      app.stage.addChild(bgLayer, worldLayer);

      const screenToWorld = (sx: number, sy: number): Point2D => {
        const w = app.screen.width;
        const h = app.screen.height;
        const cam = animRef.current.camera;
        return {
          x: (sx - w * 0.5) / cam.zoom + cam.x,
          y: (sy - h * 0.5) / cam.zoom + cam.y,
        };
      };

      const hitTestNode = (wx: number, wy: number): string | null => {
        const state = useConstellationStore.getState();
        const effectiveStatuses =
          state.comparisonView === 'real' && state.simulationMode
            ? state.realStatuses
            : computeEffectiveStatuses(state.topology.nodes);
        const { visibleNodes } = computeFilteredIds(
          state.topology.nodes,
          state.topology.edges,
          state.filters,
          state.hiddenIds,
          effectiveStatuses
        );

        let bestId: string | null = null;
        let bestDist = Infinity;
        for (const node of state.topology.nodes) {
          if (!visibleNodes.has(node.id)) continue;
          const pos = animRef.current.curPositions[node.id] ?? state.layout.positions[node.id];
          if (!pos) continue;
          const hitR = Math.max(
            16,
            nodeVisualRadius(node) + 6 / Math.max(0.4, animRef.current.camera.zoom)
          );
          const dist = Math.hypot(wx - pos.x, wy - pos.y);
          if (dist <= hitR && dist < bestDist) {
            bestDist = dist;
            bestId = node.id;
          }
        }
        return bestId;
      };

      const hitTestEdge = (wx: number, wy: number): string | null => {
        const state = useConstellationStore.getState();
        const vis = animRef.current.visCache;
        const visibleEdges = vis?.visibleEdges;
        if (!visibleEdges || visibleEdges.size === 0) return null;

        const maxDist = Math.max(7, 10 / Math.max(0.45, animRef.current.camera.zoom));
        let bestId: string | null = null;
        let bestDist = Infinity;

        for (const edge of state.topology.edges) {
          if (!visibleEdges.has(edge.id)) continue;
          const p0 = animRef.current.curPositions[edge.source];
          const p1 = animRef.current.curPositions[edge.target];
          if (!p0 || !p1) continue;

          // Quick bounding box reject
          const minX = Math.min(p0.x, p1.x) - 90;
          const maxX = Math.max(p0.x, p1.x) + 90;
          const minY = Math.min(p0.y, p1.y) - 90;
          const maxY = Math.max(p0.y, p1.y) + 90;
          if (wx < minX || wx > maxX || wy < minY || wy > maxY) continue;

          const customCurve = state.layout.edgeCurves?.[edge.id];
          const cp = customCurve ? null : computeQuadControlPoint(p0, p1, 0.14);
          for (let s = 1; s <= 9; s++) {
            const t = s / 10;
            const pt = customCurve
              ? cubicBezierPoint(
                  p0,
                  { x: customCurve.cx1, y: customCurve.cy1 },
                  { x: customCurve.cx2, y: customCurve.cy2 },
                  p1,
                  t
                )
              : quadBezierPoint(p0, cp!, p1, t);
            const d = Math.hypot(wx - pt.x, wy - pt.y);
            if (d <= maxDist && d < bestDist) {
              bestDist = d;
              bestId = edge.id;
            }
          }
        }
        return bestId;
      };

      const hitTestHullLabel = (
        wx: number,
        wy: number
      ): { communityId: string; insideCircle: boolean } | null => {
        const state = useConstellationStore.getState();
        if (state.viewMode !== 'constellation' && state.viewMode !== 'bubbles') return null;

        const zoom = animRef.current.camera.zoom;
        const labelHalfW = 72 / Math.max(0.5, Math.min(1.3, zoom));
        const labelHalfH = 18 / Math.max(0.5, Math.min(1.3, zoom));

        for (const hull of state.layout.hulls) {
          const ly = state.viewMode === 'bubbles' ? hull.cy - hull.radius - 12 : hull.cy;
          if (
            (state.viewMode === 'bubbles' || zoom < 0.68) &&
            Math.abs(wx - hull.cx) <= labelHalfW &&
            Math.abs(wy - ly) <= labelHalfH
          ) {
            return { communityId: hull.id, insideCircle: false };
          }
          if (state.viewMode === 'bubbles') {
            const dist = Math.hypot(wx - hull.cx, wy - hull.cy);
            if (dist <= hull.radius) {
              return { communityId: hull.id, insideCircle: true };
            }
          }
        }
        return null;
      };

      const HOVER_DELAY_MS = 220;
      let hoverTimer: number | null = null;
      let pendingHover: { kind: 'node' | 'edge'; id: string; x: number; y: number } | null = null;

      const cancelPendingHover = () => {
        if (hoverTimer !== null) {
          window.clearTimeout(hoverTimer);
          hoverTimer = null;
        }
        pendingHover = null;
      };

      const clearHoverOverlays = () => {
        cancelPendingHover();
        const st = useConstellationStore.getState();
        if (st.hoveredNodeId) st.setHoveredNode(null, null);
        if (st.hoveredEdgeId && !st.selectedEdgeId) st.setHoveredEdge(null, null);
      };

      const scheduleHover = (
        kind: 'node' | 'edge',
        id: string,
        clientX: number,
        clientY: number
      ) => {
        const st = useConstellationStore.getState();
        if (st.selectedEdgeId && kind === 'node') {
          return;
        }
        const alreadyActive =
          (kind === 'node' && st.hoveredNodeId === id) ||
          (kind === 'edge' && st.hoveredEdgeId === id);

        if (alreadyActive) {
          if (kind === 'node') st.setHoveredNode(id, { x: clientX, y: clientY });
          else if (!st.selectedEdgeId) st.setHoveredEdge(id, { x: clientX, y: clientY });
          return;
        }

        if (pendingHover && pendingHover.kind === kind && pendingHover.id === id) {
          pendingHover.x = clientX;
          pendingHover.y = clientY;
          return;
        }

        clearHoverOverlays();
        pendingHover = { kind, id, x: clientX, y: clientY };
        hoverTimer = window.setTimeout(() => {
          hoverTimer = null;
          const snap = pendingHover;
          pendingHover = null;
          if (!snap) return;
          const cur = useConstellationStore.getState();
          if (
            cur.tourOpen ||
            cur.importModalOpen ||
            cur.verifyDataOpen ||
            cur.commandPaletteOpen ||
            cur.shortcutsOpen
          ) {
            return;
          }
          if (snap.kind === 'node') {
            cur.setHoveredNode(snap.id, { x: snap.x, y: snap.y });
          } else {
            cur.setHoveredEdge(snap.id, { x: snap.x, y: snap.y });
          }
        }, HOVER_DELAY_MS);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button === 2) return;
        clearHoverOverlays();
        const rect = app.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const worldPt = screenToWorld(sx, sy);

        const hitId = hitTestNode(worldPt.x, worldPt.y);
        animRef.current.targetCamera = null;
        animRef.current.didDragMove = false;

        if (hitId) {
          const state = useConstellationStore.getState();
          if (e.ctrlKey || e.metaKey) {
            state.toggleMultiSelectNode(hitId);
            return;
          }
          animRef.current.draggingNodeId = hitId;
          animRef.current.dragStartWorld = worldPt;
          return;
        }

        if (e.shiftKey) {
          animRef.current.lassoActive = true;
          animRef.current.lassoStartWorld = worldPt;
          animRef.current.lassoEndWorld = worldPt;
          app.canvas.style.cursor = 'crosshair';
          return;
        }

        animRef.current.panning = true;
        animRef.current.panStartScreen = { x: sx, y: sy };
        animRef.current.panStartCam = {
          x: animRef.current.camera.x,
          y: animRef.current.camera.y,
        };
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = app.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const worldPt = screenToWorld(sx, sy);
        const state = useConstellationStore.getState();

        if (animRef.current.lassoActive) {
          animRef.current.lassoEndWorld = worldPt;
          app.canvas.style.cursor = 'crosshair';
          return;
        }

        if (animRef.current.draggingNodeId) {
          const dragId = animRef.current.draggingNodeId;
          const start = animRef.current.dragStartWorld;
          if (start && Math.hypot(worldPt.x - start.x, worldPt.y - start.y) > 5) {
            animRef.current.didDragMove = true;
          }
          if (animRef.current.didDragMove) {
            animRef.current.curPositions[dragId] = { x: worldPt.x, y: worldPt.y };
            app.canvas.style.cursor = 'grabbing';
          }
          return;
        }

        if (animRef.current.panning) {
          const dx = (sx - animRef.current.panStartScreen.x) / animRef.current.camera.zoom;
          const dy = (sy - animRef.current.panStartScreen.y) / animRef.current.camera.zoom;
          animRef.current.camera.x = animRef.current.panStartCam.x - dx;
          animRef.current.camera.y = animRef.current.panStartCam.y - dy;
          app.canvas.style.cursor = 'grabbing';
          return;
        }

        if (
          e.target !== app.canvas ||
          state.tourOpen ||
          state.importModalOpen ||
          state.verifyDataOpen ||
          state.commandPaletteOpen ||
          state.shortcutsOpen
        ) {
          clearHoverOverlays();
          return;
        }

        const hitId = hitTestNode(worldPt.x, worldPt.y);
        if (hitId) {
          scheduleHover('node', hitId, e.clientX, e.clientY);
          app.canvas.style.cursor = 'pointer';
          return;
        }

        const hitEdge = hitTestEdge(worldPt.x, worldPt.y);
        if (hitEdge) {
          scheduleHover('edge', hitEdge, e.clientX, e.clientY);
          app.canvas.style.cursor = 'pointer';
          return;
        }

        clearHoverOverlays();
        const hitHull = hitTestHullLabel(worldPt.x, worldPt.y);
        app.canvas.style.cursor = hitHull ? 'pointer' : 'grab';
      };

      const onPointerUp = (e: PointerEvent) => {
        const state = useConstellationStore.getState();

        if (animRef.current.lassoActive) {
          const a = animRef.current.lassoStartWorld;
          const b = animRef.current.lassoEndWorld;
          animRef.current.lassoActive = false;
          animRef.current.lassoStartWorld = null;
          animRef.current.lassoEndWorld = null;

          if (a && b && Math.hypot(b.x - a.x, b.y - a.y) > 8) {
            const minX = Math.min(a.x, b.x);
            const maxX = Math.max(a.x, b.x);
            const minY = Math.min(a.y, b.y);
            const maxY = Math.max(a.y, b.y);
            const visibleNodes = animRef.current.visCache?.visibleNodes;
            const matched: string[] = [];
            for (const n of state.topology.nodes) {
              if (visibleNodes && !visibleNodes.has(n.id)) continue;
              const pos = animRef.current.curPositions[n.id];
              if (pos && pos.x >= minX && pos.x <= maxX && pos.y >= minY && pos.y <= maxY) {
                matched.push(n.id);
              }
            }
            state.setMultiSelectedIds(matched);
            if (matched.length > 0) {
              state.showToast(`Selected ${matched.length} services`, 'info');
            }
          }
          app.canvas.style.cursor = 'grab';
          return;
        }

        if (animRef.current.draggingNodeId) {
          const draggedId = animRef.current.draggingNodeId;
          const pos = animRef.current.curPositions[draggedId];
          const startPos = animRef.current.dragStartWorld;
          const wasMoved = animRef.current.didDragMove;
          animRef.current.draggingNodeId = null;
          animRef.current.dragStartWorld = null;

          if (wasMoved && pos) {
            const crossedBoundary =
              startPos !== null &&
              ((startPos.x < 0 && pos.x >= 0) || (startPos.x >= 0 && pos.x < 0));
            if (state.simulationMode && crossedBoundary) {
              if (state.realStatuses[draggedId] === 'stays-on-ec2') {
                state.simulateStatusChange(draggedId, 'eks');
              } else {
                const targetStatus = pos.x >= 0 ? 'eks' : 'ec2';
                const curStatus = state.topology.nodeMap[draggedId]?.status;
                if (curStatus !== targetStatus) {
                  state.simulateStatusChange(draggedId, targetStatus);
                }
              }
            } else {
              state.setPinnedPosition(draggedId, { x: pos.x, y: pos.y });
              state.showToast(`Repositioned & pinned ${draggedId}`, 'info');
            }
          } else if (!wasMoved) {
            const now = performance.now();
            if (
              animRef.current.lastClickNodeId === draggedId &&
              now - animRef.current.lastClickTime < 320
            ) {
              animRef.current.lastClickTime = 0;
              animRef.current.lastClickNodeId = null;
              if (state.viewMode === 'bubbles') {
                state.toggleExplodeNode(draggedId);
              } else {
                state.selectNode(draggedId, true);
              }
            } else {
              animRef.current.lastClickTime = now;
              animRef.current.lastClickNodeId = draggedId;
              if (
                e.shiftKey &&
                !state.pathPickMode &&
                state.selectedNodeId &&
                state.selectedNodeId !== draggedId
              ) {
                state.setPathEndpoints(state.selectedNodeId, draggedId);
              } else {
                state.selectNode(draggedId, false);
              }
            }
          }
        } else if (animRef.current.panning) {
          const rect = app.canvas.getBoundingClientRect();
          const sx = e.clientX - rect.left;
          const sy = e.clientY - rect.top;
          const moved = Math.hypot(
            sx - animRef.current.panStartScreen.x,
            sy - animRef.current.panStartScreen.y
          );
          animRef.current.panning = false;
          if (moved < 4) {
            const worldPt = screenToWorld(sx, sy);
            const now = performance.now();
            const hitEdge = hitTestEdge(worldPt.x, worldPt.y);
            if (hitEdge) {
              state.selectEdge(hitEdge);
            } else {
              const hitHull = hitTestHullLabel(worldPt.x, worldPt.y);
              if (hitHull) {
                const isDbl = now - animRef.current.lastBgClickTime < 320;
                animRef.current.lastBgClickTime = now;
                if (isDbl && state.viewMode === 'bubbles') {
                  const members = state.topology.nodes.filter(
                    (n) => `comm-${n.community}` === hitHull.communityId
                  );
                  for (const m of members) {
                    state.toggleExplodeNode(m.id);
                  }
                } else if (!hitHull.insideCircle || state.viewMode === 'bubbles') {
                  state.selectCommunity(hitHull.communityId);
                } else {
                  state.selectNode(null);
                  state.selectEdge(null);
                  state.selectCommunity(null);
                }
              } else if (now - animRef.current.lastBgClickTime < 320) {
                animRef.current.lastBgClickTime = 0;
                state.fitAllCamera();
              } else {
                animRef.current.lastBgClickTime = now;
                state.selectNode(null);
                state.selectEdge(null);
                state.selectCommunity(null);
              }
            }
          }
        }
        state.setCurrentCamera({ ...animRef.current.camera });
        app.canvas.style.cursor = 'grab';
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        clearHoverOverlays();
        const rect = app.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const before = screenToWorld(sx, sy);

        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const nextZoom = Math.max(0.18, Math.min(3.6, animRef.current.camera.zoom * factor));
        animRef.current.camera.zoom = nextZoom;
        animRef.current.targetCamera = null;

        const w = app.screen.width;
        const h = app.screen.height;
        animRef.current.camera.x = before.x - (sx - w * 0.5) / nextZoom;
        animRef.current.camera.y = before.y - (sy - h * 0.5) / nextZoom;

        useConstellationStore.getState().setCurrentCamera({ ...animRef.current.camera });
      };

      const onPointerLeave = () => {
        clearHoverOverlays();
      };

      app.canvas.addEventListener('pointerdown', onPointerDown);
      app.canvas.addEventListener('pointerleave', onPointerLeave);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      app.canvas.addEventListener('wheel', onWheel, { passive: false });

      let elapsed = 0;
      const tickerFn = (ticker: { deltaTime: number }) => {
        const dt = Math.min(2.5, ticker.deltaTime);
        elapsed += dt * 0.0167;

        const state = useConstellationStore.getState();
        const isDark = state.theme === 'dark';
        const w = app.screen.width;
        const h = app.screen.height;

        // Sync store camera target (e.g. from Cmd+K fly-to)
        if (state.cameraTarget && state.cameraTarget.ts !== animRef.current.lastAppliedCameraTs) {
          animRef.current.lastAppliedCameraTs = state.cameraTarget.ts;
          animRef.current.targetCamera = {
            x: state.cameraTarget.x,
            y: state.cameraTarget.y,
            zoom: state.cameraTarget.zoom,
          };
        }

        const cam = animRef.current.camera;
        if (animRef.current.targetCamera) {
          const ease = state.reducedMotion ? 1 : 0.14 * dt;
          cam.x += (animRef.current.targetCamera.x - cam.x) * ease;
          cam.y += (animRef.current.targetCamera.y - cam.y) * ease;
          cam.zoom += (animRef.current.targetCamera.zoom - cam.zoom) * ease;
          if (
            Math.abs(animRef.current.targetCamera.x - cam.x) < 0.4 &&
            Math.abs(animRef.current.targetCamera.y - cam.y) < 0.4 &&
            Math.abs(animRef.current.targetCamera.zoom - cam.zoom) < 0.004
          ) {
            cam.x = animRef.current.targetCamera.x;
            cam.y = animRef.current.targetCamera.y;
            cam.zoom = animRef.current.targetCamera.zoom;
            animRef.current.targetCamera = null;
          }
        }

        worldLayer.position.set(w * 0.5 - cam.x * cam.zoom, h * 0.5 - cam.y * cam.zoom);
        worldLayer.scale.set(cam.zoom);

        // 1. Static Cached Starfield / Subtle Grid (built ONCE per theme, only shifted subtly on pan)
        if (animRef.current.bgThemeDrawn !== state.theme) {
          animRef.current.bgThemeDrawn = state.theme;
          bgLayer.clear();
          if (isDark) {
            for (const s of stars) {
              bgLayer
                .circle(s.x, s.y, s.size * 0.85)
                .fill({ color: s.tint, alpha: s.alpha * 0.42 });
            }
          } else {
            for (let gx = -1600; gx <= 1600; gx += 52) {
              for (let gy = -1200; gy <= 1200; gy += 52) {
                bgLayer.circle(gx, gy, 1.0).fill({ color: 0x94a3b8, alpha: 0.22 });
              }
            }
          }
        }
        bgLayer.position.set(w * 0.5 - cam.x * 0.08, h * 0.5 - cam.y * 0.08);

        // 2. Smooth Node Position Interpolation
        const nodes = state.topology.nodes;
        const edges = state.topology.edges;
        const posLerp = state.reducedMotion ? 1 : Math.min(1, 0.16 * dt);
        let maxDelta = 0;

        const showRealBaseline = state.simulationMode && state.comparisonView === 'real';

        for (const node of nodes) {
          if (animRef.current.draggingNodeId === node.id && animRef.current.didDragMove) {
            maxDelta = Math.max(maxDelta, 1);
            continue;
          }
          const target =
            (showRealBaseline ? state.realBaselinePositions?.[node.id] : undefined) ??
            (state.playPlanActive ? state.playPlanLayoutPositions?.[node.id] : undefined) ??
            (!showRealBaseline ? state.pinnedPositions[node.id] : undefined) ??
            state.layout.positions[node.id] ??
            { x: 0, y: 0 };
          const cur = animRef.current.curPositions[node.id];
          if (!cur) {
            animRef.current.curPositions[node.id] = { x: target.x, y: target.y };
            maxDelta = Math.max(maxDelta, 10);
          } else {
            const dx = (target.x - cur.x) * posLerp;
            const dy = (target.y - cur.y) * posLerp;
            if (Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08) {
              cur.x += dx;
              cur.y += dy;
              maxDelta = Math.max(maxDelta, Math.abs(dx), Math.abs(dy));
            } else {
              cur.x = target.x;
              cur.y = target.y;
            }
          }
        }

        // 3. Cached Visibility & Focus Lens (includes hover 1-hop focus when nothing is selected)
        const visKey = [
          state.topology.nodes.length,
          state.topology.edges.length,
          state.selectedNodeId ?? '',
          state.hoveredNodeId ?? '',
          state.focusDepth,
          state.hiddenIds.join(','),
          state.filters.kind,
          state.filters.community,
          state.filters.onlyCircular,
          state.filters.onlyOrphans,
          state.filters.minEdgeWeight,
          state.filters.nodeCountRange.join('-'),
          state.filters.statuses.join(','),
          state.filters.search,
          state.analysis.statusCounts.ec2,
          state.analysis.statusCounts['in-progress'],
          state.analysis.statusCounts.eks,
          state.analysis.statusCounts['stays-on-ec2'],
          state.playPlanActive ? `pp-${state.playPlanWaveStep}` : 'pp-off',
          showRealBaseline ? 'cmp-real' : 'cmp-sim',
          state.selectedCommunityId ?? '',
        ].join('|');

        if (!animRef.current.visCache || animRef.current.visCache.key !== visKey) {
          const effectiveStatuses = showRealBaseline
            ? { ...state.realStatuses }
            : state.playPlanActive && state.playPlanStatusOverrides
              ? state.playPlanStatusOverrides
              : computeEffectiveStatuses(nodes);
          const { visibleNodes, visibleEdges } = computeFilteredIds(
            nodes,
            edges,
            state.filters,
            state.hiddenIds,
            effectiveStatuses
          );
          const focusOrigin = state.selectedNodeId ?? state.hoveredNodeId;
          const focusDepth = state.selectedNodeId ? state.focusDepth : 1;
          const focus = computeFocusSubgraph(
            state.topology.graph,
            focusOrigin,
            focusDepth
          );
          animRef.current.visCache = {
            key: visKey,
            effectiveStatuses,
            visibleNodes,
            visibleEdges,
            focus,
          };
        }

        const { effectiveStatuses, visibleNodes, visibleEdges, focus } = animRef.current.visCache;
        const pathNodeSet = new Set(state.pathResult?.nodeIds ?? []);
        const pathEdgeSet = new Set(state.pathResult?.edgeIds ?? []);
        const activePlanWaves =
          state.planMode === 'custom' ? state.customWaveObjects : state.waves;
        const highlightedWaveSet = state.highlightedWaveId
          ? new Set(activePlanWaves.find((wv) => wv.id === state.highlightedWaveId)?.nodeIds ?? [])
          : null;

        // 4. EC2 (left) vs EKS (right) Zone Backdrop + Cluster Bubbles Ribbons & Enclosures
        zoneLayer.clear();
        const showZoneBackdrop = state.viewMode !== 'flow';
        if (showZoneBackdrop) {
          zoneLayer
            .rect(-3600, -2400, 3585, 4800)
            .fill({ color: 0xf59e0b, alpha: isDark ? 0.028 : 0.045 });
          zoneLayer
            .rect(15, -2400, 3585, 4800)
            .fill({ color: 0x2dd4bf, alpha: isDark ? 0.032 : 0.05 });
          zoneLayer
            .moveTo(0, -2400)
            .lineTo(0, 2400)
            .stroke({ width: 1.5 / cam.zoom, color: isDark ? 0x475569 : 0x94a3b8, alpha: 0.45 });
        }

        // Cluster Bubbles: thick solid ribbons blended from end colors + bubble hulls
        if (state.viewMode === 'bubbles') {
          for (const ribbon of state.layout.ribbons) {
            const c0 = hexStringToNumber(ribbon.sourceColor);
            const c1 = hexStringToNumber(ribbon.targetColor);
            const thickness = Math.min(26, 3.2 + Math.sqrt(ribbon.weight) * 3.8);
            const ribbonAlpha = focus.active ? 0.09 : isDark ? 0.22 : 0.25;
            const segs = 10;
            const pA = { x: ribbon.x1, y: ribbon.y1 };
            const cp = { x: ribbon.cx, y: ribbon.cy };
            const pB = { x: ribbon.x2, y: ribbon.y2 };
            let prev = pA;
            for (let s = 1; s <= segs; s++) {
              const t = s / segs;
              const pt = quadBezierPoint(pA, cp, pB, t);
              const segCol = lerpColor(c0, c1, (s - 0.5) / segs);
              zoneLayer
                .moveTo(prev.x, prev.y)
                .lineTo(pt.x, pt.y)
                .stroke({ width: thickness, color: segCol, alpha: ribbonAlpha, cap: 'round' });
              prev = pt;
            }
          }

          for (const hull of state.layout.hulls) {
            const hullCol = hexStringToNumber(hull.color);
            const isCommSel = state.selectedCommunityId === hull.id;
            zoneLayer
              .circle(hull.cx, hull.cy, hull.radius)
              .fill({ color: hullCol, alpha: isCommSel ? 0.14 : isDark ? 0.075 : 0.09 })
              .stroke({
                width: isCommSel ? 2.6 : 1.6,
                color: isCommSel ? 0xfbbf24 : hullCol,
                alpha: isCommSel ? 0.9 : focus.active ? 0.2 : isDark ? 0.48 : 0.52,
              });
          }
        }

        // 4b. Subtle Community Nebulae (Constellation) & Hull Sprites (Constellation + Bubbles)
        const showNebulae = state.viewMode === 'constellation' || state.viewMode === 'bubbles';
        const activeHulls = showNebulae ? state.layout.hulls : [];
        const usedHullIds = new Set<string>();

        for (const hull of activeHulls) {
          usedHullIds.add(hull.id);
          let sprite = animRef.current.nebulaSprites.get(hull.id);
          if (!sprite) {
            sprite = new Sprite(atlas.nebulaWhite);
            sprite.anchor.set(0.5);
            nebulaLayer.addChild(sprite);
            animRef.current.nebulaSprites.set(hull.id, sprite);
          }
          sprite.visible = state.viewMode === 'constellation';
          sprite.position.set(hull.cx, hull.cy);
          const diameter = hull.radius * 2.05;
          sprite.width = diameter;
          sprite.height = diameter;
          sprite.tint = hexStringToNumber(hull.color);
          sprite.alpha =
            state.selectedCommunityId === hull.id
              ? 0.34
              : focus.active
                ? 0.08
                : isDark
                  ? 0.2
                  : 0.1;
        }
        for (const [id, sprite] of animRef.current.nebulaSprites.entries()) {
          if (!usedHullIds.has(id)) sprite.visible = false;
        }

        // 5. Solid Curved Edges (Cross-Zone = Amber-to-Cyan Solid Gradient + Glow + Midpoint Marker)
        const skipEdgeStride = edges.length > 700 && cam.zoom < 0.4 ? 2 : 1;
        const nextEdgeKey = `${visKey}|${state.viewMode}|${state.theme}|${state.pathResult?.edgeIds.join(',') ?? ''}|${state.hoveredEdgeId ?? ''}|${state.selectedEdgeId ?? ''}|${skipEdgeStride}`;
        const edgesNeedRebuild = maxDelta > 0.15 || animRef.current.edgeCacheKey !== nextEdgeKey;

        if (edgesNeedRebuild) {
          animRef.current.edgeCacheKey = nextEdgeKey;
          edgeLayer.clear();
          const useFastStraight = edges.length > 600 && maxDelta > 0.25;

          for (let ei = 0; ei < edges.length; ei++) {
            const edge = edges[ei];
            if (!visibleEdges.has(edge.id)) continue;
            const isHighlightedEdge =
              edge.id === state.hoveredEdgeId || edge.id === state.selectedEdgeId;
            if (
              ei % skipEdgeStride !== 0 &&
              !focus.active &&
              !pathEdgeSet.has(edge.id) &&
              !isHighlightedEdge
            )
              continue;

            const p0 = animRef.current.curPositions[edge.source];
            const p1 = animRef.current.curPositions[edge.target];
            if (!p0 || !p1) continue;

            const srcStatus = effectiveStatuses[edge.source] ?? 'ec2';
            const tgtStatus = effectiveStatuses[edge.target] ?? 'ec2';
            const srcEks = isEksZone(srcStatus);
            const tgtEks = isEksZone(tgtStatus);
            const isCrossZone = srcEks !== tgtEks;
            const sameZoneColor = srcEks ? 0x2dd4bf : 0xf59e0b;

            const isPathEdge = pathEdgeSet.has(edge.id);
            const isInboundFocus = focus.inboundEdges.has(edge.id);
            const isOutboundFocus = focus.outboundEdges.has(edge.id);

            let alpha = isDark
              ? isCrossZone
                ? 0.58
                : edges.length > 500
                  ? 0.11
                  : 0.18
              : isCrossZone
                ? 0.65
                : 0.24;
            let color =
              state.viewMode === 'flow'
                ? hexStringToNumber(state.topology.nodeMap[edge.source]?.communityColor ?? '#38BDF8')
                : sameZoneColor;
            let strokeWidth = Math.min(3.8, (isCrossZone ? 1.7 : 0.95) + edge.weight * 0.4);

            if (focus.active) {
              if (isInboundFocus) {
                color = FOCUS_INBOUND_COLOR;
                alpha = 0.9;
                strokeWidth = Math.max(2.0, strokeWidth * 1.35);
              } else if (isOutboundFocus) {
                color = FOCUS_OUTBOUND_COLOR;
                alpha = 0.9;
                strokeWidth = Math.max(2.0, strokeWidth * 1.35);
              } else {
                alpha = 0.04;
              }
            }

            if (isPathEdge) {
              color = PATH_HIGHLIGHT_COLOR;
              alpha = 0.98;
              strokeWidth = 3.0;
            }

            if (isHighlightedEdge) {
              if (!isCrossZone) color = 0xfef08a;
              alpha = 0.98;
              strokeWidth = Math.max(2.8, strokeWidth * 1.6);
            }

            const customCurve = state.layout.edgeCurves?.[edge.id];

            if (useFastStraight) {
              if (isCrossZone) {
                const mx = (p0.x + p1.x) * 0.5;
                const my = (p0.y + p1.y) * 0.5;
                edgeLayer
                  .moveTo(p0.x, p0.y)
                  .lineTo(mx, my)
                  .stroke({ width: strokeWidth, color: srcEks ? 0x2dd4bf : 0xf59e0b, alpha });
                edgeLayer
                  .moveTo(mx, my)
                  .lineTo(p1.x, p1.y)
                  .stroke({ width: strokeWidth, color: tgtEks ? 0x2dd4bf : 0xf59e0b, alpha });
              } else {
                edgeLayer
                  .moveTo(p0.x, p0.y)
                  .lineTo(p1.x, p1.y)
                  .stroke({ width: strokeWidth, color, alpha });
              }
            } else if (isCrossZone && !isPathEdge && (!focus.active || isInboundFocus || isOutboundFocus)) {
              // Solid continuous amber-to-cyan gradient + outer glow + midpoint marker for cross-env calls
              const cp = customCurve ? null : computeQuadControlPoint(p0, p1, 0.14);
              const startColor = srcEks ? 0x2dd4bf : 0xf59e0b;
              const endColor = tgtEks ? 0x2dd4bf : 0xf59e0b;
              const segs = 8;

              if (customCurve) {
                edgeLayer
                  .moveTo(p0.x, p0.y)
                  .bezierCurveTo(customCurve.cx1, customCurve.cy1, customCurve.cx2, customCurve.cy2, p1.x, p1.y)
                  .stroke({ width: strokeWidth * 2.7, color: 0xfef08a, alpha: alpha * 0.18 });
              } else {
                edgeLayer
                  .moveTo(p0.x, p0.y)
                  .quadraticCurveTo(cp!.x, cp!.y, p1.x, p1.y)
                  .stroke({ width: strokeWidth * 2.7, color: 0xfef08a, alpha: alpha * 0.18 });
              }

              let prev = p0;
              for (let s = 1; s <= segs; s++) {
                const t = s / segs;
                const pt = customCurve
                  ? cubicBezierPoint(
                      p0,
                      { x: customCurve.cx1, y: customCurve.cy1 },
                      { x: customCurve.cx2, y: customCurve.cy2 },
                      p1,
                      t
                    )
                  : quadBezierPoint(p0, cp!, p1, t);
                const segCol = lerpColor(startColor, endColor, (s - 0.5) / segs);
                edgeLayer
                  .moveTo(prev.x, prev.y)
                  .lineTo(pt.x, pt.y)
                  .stroke({ width: strokeWidth, color: segCol, alpha, cap: 'round' });
                prev = pt;
              }

              // Small solid midpoint marker distinguishing cross-environment edge
              const midPt = customCurve
                ? cubicBezierPoint(
                    p0,
                    { x: customCurve.cx1, y: customCurve.cy1 },
                    { x: customCurve.cx2, y: customCurve.cy2 },
                    p1,
                    0.5
                  )
                : quadBezierPoint(p0, cp!, p1, 0.5);
              edgeLayer
                .circle(midPt.x, midPt.y, Math.max(2.3, strokeWidth * 1.15))
                .fill({ color: 0xfde68a, alpha: Math.min(0.95, alpha + 0.25) });
            } else if (customCurve) {
              if (state.viewMode === 'flow' && !focus.active && !isPathEdge) {
                const segs = 6;
                let prev = p0;
                for (let s = 1; s <= segs; s++) {
                  const t = s / segs;
                  const pt = cubicBezierPoint(
                    p0,
                    { x: customCurve.cx1, y: customCurve.cy1 },
                    { x: customCurve.cx2, y: customCurve.cy2 },
                    p1,
                    t
                  );
                  const segColor = lerpColor(0xf59e0b, 0x2dd4bf, t);
                  edgeLayer
                    .moveTo(prev.x, prev.y)
                    .lineTo(pt.x, pt.y)
                    .stroke({ width: strokeWidth, color: segColor, alpha: 0.48 });
                  prev = pt;
                }
              } else {
                edgeLayer
                  .moveTo(p0.x, p0.y)
                  .bezierCurveTo(
                    customCurve.cx1,
                    customCurve.cy1,
                    customCurve.cx2,
                    customCurve.cy2,
                    p1.x,
                    p1.y
                  )
                  .stroke({ width: strokeWidth, color, alpha });
              }
            } else {
              const cp = computeQuadControlPoint(p0, p1, 0.14);
              edgeLayer
                .moveTo(p0.x, p0.y)
                .quadraticCurveTo(cp.x, cp.y, p1.x, p1.y)
                .stroke({ width: strokeWidth, color, alpha });
            }
          }
        }

        // 6. Calm Particles: ONLY on selected service's edges or traced path!
        particleLayer.clear();
        if (!state.reducedMotion && (focus.active || pathEdgeSet.size > 0)) {
          for (let ei = 0; ei < edges.length; ei++) {
            const edge = edges[ei];
            if (!visibleEdges.has(edge.id)) continue;
            const isPathEdge = pathEdgeSet.has(edge.id);
            const isInboundFocus = focus.inboundEdges.has(edge.id);
            const isOutboundFocus = focus.outboundEdges.has(edge.id);
            if (!isPathEdge && !isInboundFocus && !isOutboundFocus) continue;

            const p0 = animRef.current.curPositions[edge.source];
            const p1 = animRef.current.curPositions[edge.target];
            if (!p0 || !p1) continue;

            const pCol = isPathEdge
              ? 0xfef08a
              : isInboundFocus
                ? FOCUS_INBOUND_COLOR
                : FOCUS_OUTBOUND_COLOR;
            const customCurve = state.layout.edgeCurves?.[edge.id];
            const speed = isPathEdge ? 0.5 : 0.36;

            for (let pi = 0; pi < 2; pi++) {
              const t = (elapsed * speed + (ei * 0.17 + pi * 0.5)) % 1;
              const pt = customCurve
                ? cubicBezierPoint(
                    p0,
                    { x: customCurve.cx1, y: customCurve.cy1 },
                    { x: customCurve.cx2, y: customCurve.cy2 },
                    p1,
                    t
                  )
                : quadBezierPoint(p0, computeQuadControlPoint(p0, p1, 0.14), p1, t);

              const pRadius = 2.4 / Math.max(0.65, Math.sqrt(cam.zoom));
              particleLayer.circle(pt.x, pt.y, pRadius).fill({ color: pCol, alpha: 0.92 });
            }
          }
        }

        // 7. Nodes, DB Gravity Rings & Quiet Glow Sprites
        nodeLayer.clear();
        fxLayer.clear();
        const usedNodeIds = new Set<string>();
        const usedDbIds = new Set<string>();
        const blastNow = state.blastAnimationStart ? performance.now() - state.blastAnimationStart : 0;

        if (state.blastResult && !state.reducedMotion) {
          const originPos = animRef.current.curPositions[state.blastResult.originId];
          if (originPos) {
            const waveCycle = (blastNow % 2200) / 2200;
            const maxWaveR = 140 + state.blastResult.waves.length * 115;
            const ringR = waveCycle * maxWaveR;
            fxLayer
              .circle(originPos.x, originPos.y, ringR)
              .stroke({ width: 2.2 / cam.zoom, color: 0xf43f5e, alpha: (1 - waveCycle) * 0.6 });
          }
        }

        if (
          animRef.current.lassoActive &&
          animRef.current.lassoStartWorld &&
          animRef.current.lassoEndWorld
        ) {
          const a = animRef.current.lassoStartWorld;
          const b = animRef.current.lassoEndWorld;
          const rx = Math.min(a.x, b.x);
          const ry = Math.min(a.y, b.y);
          const rw = Math.abs(b.x - a.x);
          const rh = Math.abs(b.y - a.y);
          fxLayer
            .rect(rx, ry, rw, rh)
            .fill({ color: 0x38bdf8, alpha: 0.1 })
            .stroke({ width: 1.5 / cam.zoom, color: 0x38bdf8, alpha: 0.9 });
        }

        if (state.selectedCommunityId && state.viewMode === 'constellation') {
          const selHull = activeHulls.find((h) => h.id === state.selectedCommunityId);
          if (selHull) {
            fxLayer
              .circle(selHull.cx, selHull.cy, selHull.radius)
              .stroke({ width: 2 / cam.zoom, color: 0xfbbf24, alpha: 0.8 });
          }
        }

        const multiSelectSet = new Set(state.multiSelectedIds);

        const showWavesOnCanvas =
          state.showWaveOutlines ||
          state.highlightedWaveId !== null ||
          (state.dockOpen && state.dockTab === 'waves');
        const waveOutlinePalette = [0x38bdf8, 0xa855f7, 0x34d399, 0xfbbf24, 0xf472b6, 0x818cf8];
        const waveColorMap = new Map<string, { color: number; waveId: string }>();
        if (showWavesOnCanvas) {
          for (const wv of activePlanWaves) {
            const col = waveOutlinePalette[(wv.index - 1) % waveOutlinePalette.length];
            for (const nid of wv.nodeIds) {
              waveColorMap.set(nid, { color: col, waveId: wv.id });
            }
          }
        }

        const impactMarkerMap = new Map<string, number>();
        if (state.impactPreviewNodeId && state.topology.graph.hasNode(state.impactPreviewNodeId)) {
          const pId = state.impactPreviewNodeId;
          for (const caller of state.topology.graph.inNeighbors(pId)) {
            impactMarkerMap.set(caller, 0xf97316); // Caller needs endpoint/DNS/config update
          }
          for (const dep of state.topology.graph.outNeighbors(pId)) {
            impactMarkerMap.set(dep, 0x38bdf8); // Dep/DB needs egress/SG/CIDR update
            const depNode = state.topology.nodeMap[dep];
            if (depNode?.kind === 'database') {
              for (const peer of state.topology.graph.inNeighbors(dep)) {
                if (peer !== pId && !impactMarkerMap.has(peer)) {
                  impactMarkerMap.set(peer, 0xc084fc); // Shared-DB coordination peer
                }
              }
            }
          }
        }

        const denseGraph = nodes.length > 260;
        const padWorld = 140 / cam.zoom;
        const viewMinX = cam.x - (w * 0.5) / cam.zoom - padWorld;
        const viewMaxX = cam.x + (w * 0.5) / cam.zoom + padWorld;
        const viewMinY = cam.y - (h * 0.5) / cam.zoom - padWorld;
        const viewMaxY = cam.y + (h * 0.5) / cam.zoom + padWorld;

        for (const node of nodes) {
          const isVisible = visibleNodes.has(node.id);
          const pos = animRef.current.curPositions[node.id];
          const inView =
            pos &&
            pos.x >= viewMinX &&
            pos.x <= viewMaxX &&
            pos.y >= viewMinY &&
            pos.y <= viewMaxY;

          if (!isVisible || !pos || !inView) {
            const gs = animRef.current.glowSprites.get(node.id);
            if (gs) gs.visible = false;
            const cs = animRef.current.coreSprites.get(node.id);
            if (cs) cs.visible = false;
            const ss = animRef.current.specularSprites.get(node.id);
            if (ss) ss.visible = false;
            const ds = animRef.current.dbRingSprites.get(node.id);
            if (ds) ds.visible = false;
            continue;
          }
          usedNodeIds.add(node.id);

          const st = effectiveStatuses[node.id] ?? node.status;
          const baseColor = STATUS_COLORS[st];
          const isSelected = state.selectedNodeId === node.id;
          const isHovered = state.hoveredNodeId === node.id;
          const isPinned = state.pinnedIds.includes(node.id);
          const isExploded = state.explodedIds.includes(node.id);
          const isPathNode = pathNodeSet.has(node.id);
          const blastHop = state.blastResult?.hopMap[node.id];
          const inWave = highlightedWaveSet ? highlightedWaveSet.has(node.id) : true;

          let nodeAlpha = 1;
          if (focus.active) {
            const inFocus =
              isSelected || focus.inboundNodes.has(node.id) || focus.outboundNodes.has(node.id);
            nodeAlpha = inFocus ? 1 : 0.14;
          }
          if (!inWave) {
            nodeAlpha = Math.min(nodeAlpha, 0.18);
          }

          const radius = nodeVisualRadius(node);

          // Quieter glow halo
          let glowSprite = animRef.current.glowSprites.get(node.id);
          if (!glowSprite) {
            glowSprite = new Sprite(atlas.glowWhite);
            glowSprite.anchor.set(0.5);
            nodeGlowLayer.addChild(glowSprite);
            animRef.current.glowSprites.set(node.id, glowSprite);
          }
          glowSprite.visible = !denseGraph || isSelected || isHovered;
          glowSprite.position.set(pos.x, pos.y);
          const glowScale = (radius * (isSelected || isHovered ? 3.8 : 2.3)) / 64;
          glowSprite.scale.set(glowScale);
          glowSprite.tint = isPathNode ? PATH_HIGHLIGHT_COLOR : baseColor;
          glowSprite.alpha =
            nodeAlpha * (isDark ? (isSelected ? 0.65 : 0.24) : isSelected ? 0.35 : 0.12);

          // GPU Sprite core disc + subtle highlight
          let coreSprite = animRef.current.coreSprites.get(node.id);
          if (!coreSprite) {
            coreSprite = new Sprite(atlas.discWhite);
            coreSprite.anchor.set(0.5);
            nodeGlowLayer.addChild(coreSprite);
            animRef.current.coreSprites.set(node.id, coreSprite);
          }
          coreSprite.visible = true;
          coreSprite.position.set(pos.x, pos.y);
          coreSprite.scale.set(radius / 28);
          coreSprite.tint = baseColor;
          coreSprite.alpha = nodeAlpha * 0.94;

          let specSprite = animRef.current.specularSprites.get(node.id);
          if (!specSprite) {
            specSprite = new Sprite(atlas.discWhite);
            specSprite.anchor.set(0.5);
            nodeGlowLayer.addChild(specSprite);
            animRef.current.specularSprites.set(node.id, specSprite);
          }
          specSprite.visible = !denseGraph || isSelected || isHovered;
          specSprite.position.set(pos.x - radius * 0.25, pos.y - radius * 0.25);
          specSprite.scale.set((radius * 0.32) / 28);
          specSprite.tint = 0xffffff;
          specSprite.alpha = nodeAlpha * 0.34;

          // DB ring sprite
          if (node.kind === 'database') {
            usedDbIds.add(node.id);
            let ringSprite = animRef.current.dbRingSprites.get(node.id);
            if (!ringSprite) {
              ringSprite = new Sprite(atlas.ringWhite);
              ringSprite.anchor.set(0.5);
              nodeGlowLayer.addChild(ringSprite);
              animRef.current.dbRingSprites.set(node.id, ringSprite);
            }
            ringSprite.visible = true;
            ringSprite.position.set(pos.x, pos.y);
            ringSprite.scale.set((radius + 8) / 29);
            ringSprite.tint = baseColor;
            ringSprite.alpha = nodeAlpha * 0.55;
          }

          if (blastHop !== undefined) {
            const flashPhase = Math.max(0, Math.sin((blastNow - blastHop * 220) * 0.008));
            const ringCol = blastHop === 0 ? 0xfef08a : 0xf43f5e;
            nodeLayer
              .circle(pos.x, pos.y, radius + 6 + flashPhase * 4)
              .stroke({ width: 2.0, color: ringCol, alpha: nodeAlpha * (0.45 + 0.55 * flashPhase) });
          }

          if (st === 'in-progress') {
            nodeLayer
              .circle(pos.x, pos.y, radius + 4)
              .stroke({ width: 1.8, color: 0x38bdf8, alpha: nodeAlpha * 0.78 });
          } else if (st === 'stays-on-ec2') {
            nodeLayer
              .circle(pos.x, pos.y, radius + 4)
              .stroke({ width: 1.6, color: 0xf59e0b, alpha: nodeAlpha * 0.55 });
            // Padlock glyph in center of locked Stays-on-EC2 node
            const lx = pos.x;
            const ly = pos.y + 1.5;
            nodeLayer
              .arc(lx, ly - 3, 3.2, Math.PI, Math.PI * 2)
              .stroke({ width: 1.5, color: 0x0f172a, alpha: nodeAlpha * 0.9 });
            nodeLayer
              .roundRect(lx - 4.2, ly - 2.5, 8.4, 6.2, 1.5)
              .fill({ color: 0x0f172a, alpha: nodeAlpha * 0.9 });
          }

          // Subtle colored wave outline (Plan view / wave preview)
          const waveMeta = waveColorMap.get(node.id);
          if (waveMeta) {
            const isActiveWave = state.highlightedWaveId === waveMeta.waveId;
            nodeLayer
              .circle(pos.x, pos.y, radius + 7.5)
              .stroke({
                width: isActiveWave ? 2.1 : 1.25,
                color: waveMeta.color,
                alpha: nodeAlpha * (isActiveWave ? 0.78 : 0.34),
              });
          }

          // Impact preview marker badge (Phase 6)
          const impactMarkerColor = impactMarkerMap.get(node.id);
          if (impactMarkerColor !== undefined) {
            const mx = pos.x + radius * 0.88;
            const my = pos.y - radius * 0.88;
            nodeLayer
              .circle(pos.x, pos.y, radius + 9.2)
              .stroke({ width: 1.5, color: impactMarkerColor, alpha: 0.72 });
            nodeLayer.circle(mx, my, 4.4).fill({ color: impactMarkerColor, alpha: 0.96 });
            nodeLayer.circle(mx, my, 4.4).stroke({ width: 1.1, color: 0x05070d, alpha: 0.9 });
          }

          // Derived circular dependency warning ring (replaces manual Blocked status)
          if (node.sccId !== null) {
            nodeLayer
              .circle(pos.x, pos.y, radius + 5.2)
              .stroke({ width: 1.6, color: 0xef4444, alpha: nodeAlpha * 0.8 });
          }

          if (multiSelectSet.has(node.id)) {
            nodeLayer
              .circle(pos.x, pos.y, radius + 7.2)
              .stroke({ width: 2.2, color: 0x38bdf8, alpha: 0.96 });
          }

          if (state.simulationMode && node.id in state.simulatedStatuses) {
            nodeLayer
              .circle(pos.x, pos.y, radius + 8.6)
              .stroke({
                width: 1.8,
                color: showRealBaseline ? 0xf59e0b : 0x2dd4bf,
                alpha: 0.9,
              });
          }

          if (node.id in state.pinnedPositions && !showRealBaseline) {
            nodeLayer
              .circle(pos.x - radius * 0.85, pos.y - radius * 0.85, 3)
              .fill({ color: 0xfbbf24, alpha: 0.95 });
          }

          if (isSelected || isPathNode || isPinned) {
            nodeLayer
              .circle(pos.x, pos.y, radius + 5.5)
              .stroke({
                width: isSelected ? 2.4 : 1.7,
                color: isPathNode ? PATH_HIGHLIGHT_COLOR : isPinned ? 0xfbbf24 : 0xffffff,
                alpha: nodeAlpha * 0.95,
              });
          } else if (focus.active && focus.inboundNodes.has(node.id)) {
            nodeLayer
              .circle(pos.x, pos.y, radius + 3.2)
              .stroke({ width: 1.5, color: FOCUS_INBOUND_COLOR, alpha: 0.85 });
          } else if (focus.active && focus.outboundNodes.has(node.id)) {
            nodeLayer
              .circle(pos.x, pos.y, radius + 3.2)
              .stroke({ width: 1.5, color: FOCUS_OUTBOUND_COLOR, alpha: 0.85 });
          }

          if (isExploded) {
            const podDots = Math.min(node.nodeCount, 24);
            const expRadius = radius + 28 + podDots * 1.4;
            nodeLayer
              .circle(pos.x, pos.y, expRadius)
              .stroke({ width: 1, color: baseColor, alpha: nodeAlpha * 0.32 });
            for (let p = 0; p < podDots; p++) {
              const ang = (p / podDots) * Math.PI * 2;
              const px = pos.x + Math.cos(ang) * expRadius;
              const py = pos.y + Math.sin(ang) * expRadius;
              nodeLayer
                .moveTo(pos.x, pos.y)
                .lineTo(px, py)
                .stroke({ width: 0.8, color: baseColor, alpha: nodeAlpha * 0.3 });
              nodeLayer.circle(px, py, 3.6).fill({ color: baseColor, alpha: nodeAlpha });
            }
          }
        }

        for (const [id, sprite] of animRef.current.glowSprites.entries()) {
          if (!usedNodeIds.has(id)) sprite.visible = false;
        }
        for (const [id, sprite] of animRef.current.coreSprites.entries()) {
          if (!usedNodeIds.has(id)) sprite.visible = false;
        }
        for (const [id, sprite] of animRef.current.specularSprites.entries()) {
          if (!usedNodeIds.has(id)) sprite.visible = false;
        }
        for (const [id, sprite] of animRef.current.dbRingSprites.entries()) {
          if (!usedDbIds.has(id)) sprite.visible = false;
        }

        // 8. Semantic Zoom Labels (Viewport-culled & readable)
        const labelScale = 1 / Math.max(0.52, Math.min(1.35, cam.zoom));
        const usedLabels = new Set<string>();
        const usedHullLabels = new Set<string>();

        if (state.viewMode === 'bubbles' || (cam.zoom < 0.68 && showNebulae)) {
          for (const hull of activeHulls) {
            usedHullLabels.add(hull.id);
            let txt = animRef.current.hullLabelPool.get(hull.id);
            if (!txt) {
              txt = new Text({
                text: hull.label,
                style: {
                  fontFamily: 'Space Grotesk, Inter, sans-serif',
                  fontSize: 14,
                  fontWeight: '600',
                  fill: isDark ? 0xf1f5f9 : 0x0f172a,
                  letterSpacing: 0.4,
                },
              });
              txt.anchor.set(0.5);
              labelLayer.addChild(txt);
              animRef.current.hullLabelPool.set(hull.id, txt);
            }
            txt.text = hull.label;
            txt.style.fill = isDark ? 0xf1f5f9 : 0x0f172a;
            txt.position.set(
              hull.cx,
              state.viewMode === 'bubbles' ? hull.cy - hull.radius - 12 : hull.cy
            );
            txt.scale.set(labelScale * (state.viewMode === 'bubbles' ? 0.92 : 1.1));
            txt.alpha = state.viewMode === 'bubbles' ? 0.85 : Math.max(0.22, 1 - cam.zoom * 1.15);
            txt.visible = true;
          }
        }
        for (const [id, txt] of animRef.current.hullLabelPool.entries()) {
          if (!usedHullLabels.has(id)) txt.visible = false;
        }

        const showAllMidLabels = cam.zoom >= (denseGraph ? 0.78 : 0.48) || nodes.length <= 90;
        const maxLabelsBudget = denseGraph ? 120 : 400;
        let renderedLabels = 0;

        for (const node of nodes) {
          if (!usedNodeIds.has(node.id)) continue;
          const pos = animRef.current.curPositions[node.id];
          if (!pos) continue;

          const isPriority =
            state.selectedNodeId === node.id ||
            state.hoveredNodeId === node.id ||
            focus.inboundNodes.has(node.id) ||
            focus.outboundNodes.has(node.id) ||
            pathNodeSet.has(node.id) ||
            node.inDegree >= 4 ||
            node.kind === 'database';

          if (!showAllMidLabels && !isPriority) continue;
          if (!isPriority && renderedLabels >= maxLabelsBudget) continue;

          renderedLabels += 1;
          usedLabels.add(node.id);
          let txt = animRef.current.labelPool.get(node.id);
          if (!txt) {
            txt = new Text({
              text: node.label,
              style: {
                fontFamily: 'JetBrains Mono, monospace',
                fontSize: 11,
                fontWeight: '500',
                fill: isDark ? 0xe2e8f0 : 0x0f172a,
              },
            });
            txt.anchor.set(0.5, 0);
            labelLayer.addChild(txt);
            animRef.current.labelPool.set(node.id, txt);
          }

          const wantText = cam.zoom > 1.28 ? `${node.label} (${node.nodeCount})` : node.label;
          if (txt.text !== wantText) txt.text = wantText;

          const wantColor =
            state.selectedNodeId === node.id
              ? isDark
                ? 0xffffff
                : 0x020617
              : isDark
                ? 0xe2e8f0
                : 0x1e293b;
          if (txt.style.fill !== wantColor) txt.style.fill = wantColor;

          const r = nodeVisualRadius(node);
          txt.position.set(pos.x, pos.y + r + 7);
          txt.scale.set(labelScale * 0.94);

          let lAlpha = 0.88;
          if (focus.active) {
            const inFocus =
              state.selectedNodeId === node.id ||
              focus.inboundNodes.has(node.id) ||
              focus.outboundNodes.has(node.id);
            lAlpha = inFocus ? 1 : 0.1;
          } else if (cam.zoom < 0.48 && !isPriority) {
            lAlpha = 0;
          }
          txt.alpha = lAlpha;
          txt.visible = lAlpha > 0.05;
        }

        for (const [id, txt] of animRef.current.labelPool.entries()) {
          if (!usedLabels.has(id)) txt.visible = false;
        }
      };

      app.ticker.add(tickerFn);

      (app as unknown as { __cleanup?: () => void }).__cleanup = () => {
        cancelPendingHover();
        app.ticker.remove(tickerFn);
        app.canvas.removeEventListener('pointerdown', onPointerDown);
        app.canvas.removeEventListener('pointerleave', onPointerLeave);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        app.canvas.removeEventListener('wheel', onWheel);
      };
    };

    initPixi();

    return () => {
      cancelled = true;
      if (appInstance) {
        (appInstance as unknown as { __cleanup?: () => void }).__cleanup?.();
        appInstance.destroy(true, { children: true });
      }
      atlas.destroy();
      animRef.current.labelPool.clear();
      animRef.current.hullLabelPool.clear();
      animRef.current.nebulaSprites.clear();
      animRef.current.glowSprites.clear();
      animRef.current.coreSprites.clear();
      animRef.current.specularSprites.clear();
      animRef.current.dbRingSprites.clear();
      animRef.current.visCache = null;
      animRef.current.edgeCacheKey = '';
      animRef.current.bgThemeDrawn = null;
      animRef.current.app = null;
    };
  }, [stars]);

  const theme = useConstellationStore((s) => s.theme);
  const viewMode = useConstellationStore((s) => s.viewMode);
  const dockOpen = useConstellationStore((s) => s.dockOpen);
  const showZones = viewMode !== 'flow';

  return (
    <div
      className={`relative w-full h-full overflow-hidden transition-colors duration-300 ${
        theme === 'dark'
          ? 'bg-[radial-gradient(ellipse_at_center,#0B1224_0%,#05070D_75%)]'
          : 'bg-[radial-gradient(ellipse_at_center,#F8FAFC_0%,#E2E8F0_100%)]'
      }`}
    >
      {showZones && (
        <div
          className={`pointer-events-none fixed top-16 left-4 z-10 flex justify-between text-[11px] font-semibold uppercase tracking-widest transition-[right] duration-200 ${
            dockOpen ? 'right-[416px]' : 'right-4'
          }`}
        >
          <div className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-amber-300/90 backdrop-blur-sm">
            AWS EC2
          </div>
          <div className="rounded-full border border-teal-400/30 bg-teal-500/10 px-3 py-1 text-teal-300/90 backdrop-blur-sm">
            EKS / Kubernetes
          </div>
        </div>
      )}
      <div ref={hostRef} className="w-full h-full" data-testid="constellation-canvas-host" />
    </div>
  );
};
