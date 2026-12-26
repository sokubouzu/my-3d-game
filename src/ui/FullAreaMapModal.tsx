import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { CITY_METRICS } from '../world/collisionWorld';
import {
  canvasToWorldPoint,
  clampViewCenterToBounds,
  clampWorldPointToArea,
  computeDistanceMeters,
  computeFitViewForBounds,
  createCustomDestinationPin,
  createDestinationPinFromPoi,
  findNearestPoiAtWorldPoint,
  formatDistanceMeters,
  getMapAreaDefinition,
  getMapPoisByArea,
  getPoiCategoryStyle,
  worldToCanvasPoint,
  type MapAreaId,
  type MapDestinationPin,
  type MapPoiCategory,
  type MapPoiEntry,
} from '../world/mapPoiRegistry';
import {
  TAKESHIBA_BOARDWALK_RECTS,
  TAKESHIBA_BOATS,
  TAKESHIBA_FERRIS_WHEEL_SPEC,
  TAKESHIBA_GREEN_PATCHES,
  TAKESHIBA_LIGHTHOUSE_POS,
  TAKESHIBA_PIER_RECT,
} from '../world/takeshibaBaysideConfig';
import {
  ISLAND_BUILDING_COLLIDERS,
  ISLAND_DOCKED_SHIP_POSE,
  ISLAND_LIGHTHOUSE_POS,
  ISLAND_OUTLINE_POLYGON,
  ISLAND_PIER_RECT,
  ISLAND_SHARK_ORBIT,
  ISLAND_TRAIL_POLYLINES,
} from '../world/islandAreaConfig';
import {
  createEmptyMinimapSnapshot,
  type MinimapSnapshot,
} from './Minimap';

export interface FullAreaMapModalProps {
  open: boolean;
  currentArea: MapAreaId;
  destinationPin: MapDestinationPin | null;
  compassUnlocked?: boolean;
  onCompassFastTravel?: (area: MapAreaId) => void;
  getSnapshot: (out: MinimapSnapshot) => void;
  onSetDestinationPin: (pin: MapDestinationPin) => void;
  onClearDestinationPin: () => void;
  onClose: () => void;
}

interface MapSelection {
  readonly area: MapAreaId;
  readonly x: number;
  readonly z: number;
  readonly label: string;
  readonly shortNote: string;
  readonly category: MapPoiCategory | 'custom';
  readonly poiId: string | null;
}

interface ViewTransform {
  centerX: number;
  centerZ: number;
  pxPerMeter: number;
  initializedForArea: MapAreaId | null;
}

interface ActivePointer {
  x: number;
  y: number;
}

interface LabelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const FRAME_INTERVAL_MS = 33; // ~30fps（詳細マップ表示中のみ実行）
const TAP_MAX_MOVE_PX = 12;

function strokeRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function drawRailLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pxPerMeter: number,
): void {
  const bedW = Math.max(4, Math.min(11, 4.4 * pxPerMeter));
  ctx.save();
  ctx.lineCap = 'butt';
  // 軌道敷
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = bedW;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // 枕木風ダッシュ
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.lineWidth = Math.max(1.8, bedW * 0.55);
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // レール中心線（水色アクセント）
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawDestinationDropPin(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  nowMs: number,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
  ctx.save();
  ctx.translate(sx, sy);

  // 足元パルスリング
  ctx.beginPath();
  ctx.arc(0, 0, 9 + pulse * 6, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(251, 113, 133, ${(0.75 - pulse * 0.4).toFixed(2)})`;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // ドロップピン本体（先端が (0, 0)）
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-11, -11, -12, -25, 0, -27);
  ctx.bezierCurveTo(12, -25, 11, -11, 0, 0);
  ctx.closePath();
  ctx.fillStyle = '#f43f5e';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // 中央白丸
  ctx.beginPath();
  ctx.arc(0, -17, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = '#fff1f2';
  ctx.fill();
  ctx.restore();
}

function chooseScaleBarMeters(pxPerMeter: number): number {
  const targetPx = 84;
  const rawMeters = targetPx / Math.max(0.1, pxPerMeter);
  const candidates = [10, 20, 25, 50, 100, 200, 250, 500];
  let best = candidates[0];
  let bestDiff = Math.abs(rawMeters - best);
  for (let i = 1; i < candidates.length; i += 1) {
    const d = Math.abs(rawMeters - candidates[i]);
    if (d < bestDiff) {
      bestDiff = d;
      best = candidates[i];
    }
  }
  return best;
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);
}

/**
 * PHASE 6-MAP1: 軽量 2D Canvas 詳細全体マップモーダル。
 * - open=false の間は一切マウント/描画/rAF更新を行わず、通常プレイの 60FPS / VRAM への影響をゼロに保つ。
 * - もとのまち ⇄ たけしば タブ切替、1本指パン・2本指ピンチズーム・ホイールズーム、
 *   POI/任意地点タップによる目的地ピン設定・距離案内に対応する。
 */
export function FullAreaMapModal({
  open,
  currentArea,
  destinationPin,
  compassUnlocked = false,
  onCompassFastTravel,
  getSnapshot,
  onSetDestinationPin,
  onClearDestinationPin,
  onClose,
}: FullAreaMapModalProps) {
  if (!open) return null;

  return (
    <FullAreaMapModalContent
      currentArea={currentArea}
      destinationPin={destinationPin}
      compassUnlocked={compassUnlocked}
      onCompassFastTravel={onCompassFastTravel}
      getSnapshot={getSnapshot}
      onSetDestinationPin={onSetDestinationPin}
      onClearDestinationPin={onClearDestinationPin}
      onClose={onClose}
    />
  );
}

interface FullAreaMapModalContentProps {
  currentArea: MapAreaId;
  destinationPin: MapDestinationPin | null;
  compassUnlocked: boolean;
  onCompassFastTravel?: (area: MapAreaId) => void;
  getSnapshot: (out: MinimapSnapshot) => void;
  onSetDestinationPin: (pin: MapDestinationPin) => void;
  onClearDestinationPin: () => void;
  onClose: () => void;
}

function FullAreaMapModalContent({
  currentArea,
  destinationPin,
  compassUnlocked,
  onCompassFastTravel,
  getSnapshot,
  onSetDestinationPin,
  onClearDestinationPin,
  onClose,
}: FullAreaMapModalContentProps) {
  const [viewingArea, setViewingArea] = useState<MapAreaId>(currentArea);
  const [selection, setSelection] = useState<MapSelection | null>(() => {
    if (destinationPin && destinationPin.area === currentArea) {
      return {
        area: destinationPin.area,
        x: destinationPin.x,
        z: destinationPin.z,
        label: destinationPin.label,
        shortNote:
          destinationPin.poiId !== null
            ? 'いま セットしている もくてきち'
            : 'ちず で えらんだ ばしょ',
        category: destinationPin.category,
        poiId: destinationPin.poiId,
      };
    }
    return null;
  });
  const [livePlayerPos, setLivePlayerPos] = useState<{
    area: MapAreaId;
    x: number;
    z: number;
  }>({ area: currentArea, x: 0, z: 0 });

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasCssSizeRef = useRef<{ width: number; height: number }>({
    width: 640,
    height: 380,
  });

  const viewRef = useRef<ViewTransform>({
    centerX: 0,
    centerZ: 0,
    pxPerMeter: 1,
    initializedForArea: null,
  });

  const getSnapshotRef = useRef(getSnapshot);
  getSnapshotRef.current = getSnapshot;
  const viewingAreaRef = useRef<MapAreaId>(viewingArea);
  viewingAreaRef.current = viewingArea;
  const selectionRef = useRef<MapSelection | null>(selection);
  selectionRef.current = selection;
  const destinationPinRef = useRef<MapDestinationPin | null>(destinationPin);
  destinationPinRef.current = destinationPin;

  // タッチ・ドラッグ・ピンチ状態（GC最小・ref管理）
  const pointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const dragMovedPxRef = useRef<number>(0);
  const pinchPrevDistRef = useRef<number | null>(null);
  const pinchPrevMidRef = useRef<{ x: number; y: number } | null>(null);
  const tapCandidateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    hadMultiTouch: boolean;
  } | null>(null);

  const areaDef = useMemo(
    () => getMapAreaDefinition(viewingArea),
    [viewingArea],
  );
  const areaPois = useMemo(() => getMapPoisByArea(viewingArea), [viewingArea]);

  const fitViewToArea = useCallback((area: MapAreaId) => {
    const def = getMapAreaDefinition(area);
    const { width, height } = canvasCssSizeRef.current;
    const fit = computeFitViewForBounds(def.bounds, width, height, 26);
    const clampedScale = Math.max(
      def.minPxPerMeter,
      Math.min(def.maxPxPerMeter, fit.pxPerMeter),
    );
    viewRef.current = {
      centerX: fit.centerX,
      centerZ: fit.centerZ,
      pxPerMeter: clampedScale,
      initializedForArea: area,
    };
  }, []);

  const focusOnWorldPoint = useCallback(
    (area: MapAreaId, wx: number, wz: number, targetScale?: number) => {
      const def = getMapAreaDefinition(area);
      const scale = Math.max(
        def.minPxPerMeter,
        Math.min(
          def.maxPxPerMeter,
          targetScale ?? Math.max(viewRef.current.pxPerMeter, def.focusPxPerMeter),
        ),
      );
      const clampedCenter = clampViewCenterToBounds(wx, wz, def.bounds, 48);
      viewRef.current = {
        centerX: clampedCenter.centerX,
        centerZ: clampedCenter.centerZ,
        pxPerMeter: scale,
        initializedForArea: area,
      };
    },
    [],
  );

  const pendingFocusRef = useRef<{
    area: MapAreaId;
    x: number;
    z: number;
    scale: number;
  } | null>(null);

  // エリアタブ切替時に全体フィット（いまのばしょ要求時はプレイヤー位置へフォーカス）
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (pending && pending.area === viewingArea) {
      pendingFocusRef.current = null;
      focusOnWorldPoint(pending.area, pending.x, pending.z, pending.scale);
      return;
    }
    fitViewToArea(viewingArea);
  }, [viewingArea, fitViewToArea, focusOnWorldPoint]);

  const handleSelectAreaTab = useCallback(
    (nextArea: MapAreaId) => {
      pendingFocusRef.current = null;
      setViewingArea(nextArea);
      setSelection((prev) => (prev && prev.area === nextArea ? prev : null));
    },
    [],
  );

  const handleZoomByFactor = useCallback((factor: number) => {
    const def = getMapAreaDefinition(viewingAreaRef.current);
    const v = viewRef.current;
    const nextScale = Math.max(
      def.minPxPerMeter,
      Math.min(def.maxPxPerMeter, v.pxPerMeter * factor),
    );
    v.pxPerMeter = nextScale;
  }, []);

  const handleFitWholeArea = useCallback(() => {
    pendingFocusRef.current = null;
    fitViewToArea(viewingAreaRef.current);
  }, [fitViewToArea]);

  const handleCenterOnPlayer = useCallback(() => {
    const snap = createEmptyMinimapSnapshot();
    getSnapshotRef.current(snap);
    const playerArea: MapAreaId = snap.activeArea;
    const def = getMapAreaDefinition(playerArea);
    if (viewingAreaRef.current !== playerArea) {
      pendingFocusRef.current = {
        area: playerArea,
        x: snap.playerX,
        z: snap.playerZ,
        scale: def.focusPxPerMeter,
      };
      setViewingArea(playerArea);
      return;
    }
    focusOnWorldPoint(playerArea, snap.playerX, snap.playerZ, def.focusPxPerMeter);
  }, [focusOnWorldPoint]);

  const handleSelectPoiChip = useCallback(
    (poi: MapPoiEntry) => {
      setSelection({
        area: poi.area,
        x: poi.x,
        z: poi.z,
        label: poi.label,
        shortNote: poi.shortNote,
        category: poi.category,
        poiId: poi.id,
      });
      focusOnWorldPoint(poi.area, poi.x, poi.z);
    },
    [focusOnWorldPoint],
  );

  const handleSetPinFromSelection = useCallback(() => {
    if (!selection) return;
    if (selection.poiId !== null) {
      const pois = getMapPoisByArea(selection.area);
      const found = pois.find((p) => p.id === selection.poiId);
      if (found) {
        onSetDestinationPin(createDestinationPinFromPoi(found));
        return;
      }
    }
    onSetDestinationPin({
      area: selection.area,
      x: selection.x,
      z: selection.z,
      label: selection.label,
      poiId: selection.poiId,
      category: selection.category,
    });
  }, [selection, onSetDestinationPin]);

  const handleCanvasTapAt = useCallback((localX: number, localY: number) => {
    const area = viewingAreaRef.current;
    const v = viewRef.current;
    const { width, height } = canvasCssSizeRef.current;
    const world = canvasToWorldPoint(
      localX,
      localY,
      v.centerX,
      v.centerZ,
      v.pxPerMeter,
      width,
      height,
    );
    const hitRadiusMeters = Math.max(8, 24 / Math.max(0.25, v.pxPerMeter));
    const nearPoi = findNearestPoiAtWorldPoint(
      area,
      world.x,
      world.z,
      hitRadiusMeters,
    );
    if (nearPoi) {
      setSelection({
        area: nearPoi.area,
        x: nearPoi.x,
        z: nearPoi.z,
        label: nearPoi.label,
        shortNote: nearPoi.shortNote,
        category: nearPoi.category,
        poiId: nearPoi.id,
      });
      return;
    }

    const clamped = clampWorldPointToArea(area, world.x, world.z);
    const customPin = createCustomDestinationPin(area, clamped.x, clamped.z);
    setSelection({
      area: customPin.area,
      x: customPin.x,
      z: customPin.z,
      label: customPin.label,
      shortNote: 'ちず を タップして えらんだ ばしょ',
      category: 'custom',
      poiId: null,
    });
  }, []);

  const handleCanvasPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // iPad Safari で一部イベント捕捉が不要な場合は無視
      }

      const pointers = pointersRef.current;
      pointers.set(e.pointerId, { x: localX, y: localY });

      if (pointers.size === 1) {
        dragMovedPxRef.current = 0;
        pinchPrevDistRef.current = null;
        pinchPrevMidRef.current = null;
        tapCandidateRef.current = {
          pointerId: e.pointerId,
          startX: localX,
          startY: localY,
          hadMultiTouch: false,
        };
      } else {
        if (tapCandidateRef.current) {
          tapCandidateRef.current.hadMultiTouch = true;
        }
        const vals = Array.from(pointers.values());
        if (vals.length >= 2) {
          pinchPrevDistRef.current = Math.hypot(
            vals[1].x - vals[0].x,
            vals[1].y - vals[0].y,
          );
          pinchPrevMidRef.current = {
            x: (vals[0].x + vals[1].x) * 0.5,
            y: (vals[0].y + vals[1].y) * 0.5,
          };
        }
      }
    },
    [],
  );

  const handleCanvasPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const pointers = pointersRef.current;
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      const dx = localX - prev.x;
      const dy = localY - prev.y;
      pointers.set(e.pointerId, { x: localX, y: localY });

      const def = getMapAreaDefinition(viewingAreaRef.current);
      const v = viewRef.current;

      if (pointers.size === 1) {
        dragMovedPxRef.current += Math.hypot(dx, dy);
        if (dragMovedPxRef.current >= 4) {
          const nextCenter = clampViewCenterToBounds(
            v.centerX - dx / v.pxPerMeter,
            v.centerZ - dy / v.pxPerMeter,
            def.bounds,
            60,
          );
          v.centerX = nextCenter.centerX;
          v.centerZ = nextCenter.centerZ;
        }
      } else if (pointers.size >= 2) {
        const vals = Array.from(pointers.values());
        const dist = Math.hypot(vals[1].x - vals[0].x, vals[1].y - vals[0].y);
        const midX = (vals[0].x + vals[1].x) * 0.5;
        const midY = (vals[0].y + vals[1].y) * 0.5;
        const prevDist = pinchPrevDistRef.current;
        const prevMid = pinchPrevMidRef.current;

        if (prevDist !== null && prevDist > 10 && prevMid !== null) {
          const { width, height } = canvasCssSizeRef.current;
          const worldBefore = canvasToWorldPoint(
            midX,
            midY,
            v.centerX,
            v.centerZ,
            v.pxPerMeter,
            width,
            height,
          );
          const zoomRatio = dist / prevDist;
          const nextScale = Math.max(
            def.minPxPerMeter,
            Math.min(def.maxPxPerMeter, v.pxPerMeter * zoomRatio),
          );
          v.pxPerMeter = nextScale;
          const panX = midX - prevMid.x;
          const panY = midY - prevMid.y;
          const nextCenterX =
            worldBefore.x - (midX - width * 0.5 + panX) / nextScale;
          const nextCenterZ =
            worldBefore.z - (midY - height * 0.5 + panY) / nextScale;
          const clamped = clampViewCenterToBounds(
            nextCenterX,
            nextCenterZ,
            def.bounds,
            60,
          );
          v.centerX = clamped.centerX;
          v.centerZ = clamped.centerZ;
        }
        pinchPrevDistRef.current = dist;
        pinchPrevMidRef.current = { x: midX, y: midY };
      }
    },
    [],
  );

  const handleCanvasPointerUpOrCancel = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const canvas = canvasRef.current;
      const pointers = pointersRef.current;
      const last = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (canvas) {
        try {
          if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore
        }
      }

      if (pointers.size < 2) {
        pinchPrevDistRef.current = null;
        pinchPrevMidRef.current = null;
      }

      const candidate = tapCandidateRef.current;
      if (
        e.type === 'pointerup' &&
        candidate &&
        candidate.pointerId === e.pointerId &&
        !candidate.hadMultiTouch &&
        dragMovedPxRef.current <= TAP_MAX_MOVE_PX
      ) {
        const tapX = last ? last.x : candidate.startX;
        const tapY = last ? last.y : candidate.startY;
        handleCanvasTapAt(tapX, tapY);
      }

      if (pointers.size === 0) {
        tapCandidateRef.current = null;
      }
    },
    [handleCanvasTapAt],
  );

  const handleCanvasWheel = useCallback(
    (e: ReactWheelEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const { width, height } = canvasCssSizeRef.current;
      const def = getMapAreaDefinition(viewingAreaRef.current);
      const v = viewRef.current;
      const worldBefore = canvasToWorldPoint(
        localX,
        localY,
        v.centerX,
        v.centerZ,
        v.pxPerMeter,
        width,
        height,
      );
      const zoomFactor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nextScale = Math.max(
        def.minPxPerMeter,
        Math.min(def.maxPxPerMeter, v.pxPerMeter * zoomFactor),
      );
      v.pxPerMeter = nextScale;
      const nextCenterX = worldBefore.x - (localX - width * 0.5) / nextScale;
      const nextCenterZ = worldBefore.z - (localY - height * 0.5) / nextScale;
      const clamped = clampViewCenterToBounds(
        nextCenterX,
        nextCenterZ,
        def.bounds,
        60,
      );
      v.centerX = clamped.centerX;
      v.centerZ = clamped.centerZ;
    },
    [],
  );

  // Canvas 2D 描画ループ（モーダルが開いている間のみ 30fps で実行）
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = canvasWrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const snapshot = createEmptyMinimapSnapshot();
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const syncCanvasSize = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const prevSize = canvasCssSizeRef.current;
      const sizeChanged = prevSize.width !== w || prevSize.height !== h;
      canvasCssSizeRef.current = { width: w, height: h };
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      if (
        sizeChanged ||
        viewRef.current.initializedForArea !== viewingAreaRef.current
      ) {
        const area = viewingAreaRef.current;
        const def = getMapAreaDefinition(area);
        const fit = computeFitViewForBounds(def.bounds, w, h, 26);
        viewRef.current = {
          centerX: fit.centerX,
          centerZ: fit.centerZ,
          pxPerMeter: Math.max(
            def.minPxPerMeter,
            Math.min(def.maxPxPerMeter, fit.pxPerMeter),
          ),
          initializedForArea: area,
        };
      }
    };

    syncCanvasSize();
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncCanvasSize())
        : null;
    resizeObserver?.observe(wrap);
    window.addEventListener('resize', syncCanvasSize);

    let rafId = 0;
    let lastDrawMs = 0;
    let lastPosSyncMs = 0;

    const worldHalf = CITY_METRICS.cityHalfSize; // 180
    const innerHalf = CITY_METRICS.innerCityHalfSize; // 80
    const roadHalf = CITY_METRICS.roadHalfWidth; // 6
    const swOuter = CITY_METRICS.sidewalkOuterHalf; // 10
    const ringSpan = CITY_METRICS.outerRingHalfSpan; // 134
    const ringCornerR = CITY_METRICS.outerRingCornerRadius; // 42
    const ringHalfW = CITY_METRICS.outerRingHalfWidth; // 8
    const parkB = CITY_METRICS.parkBounds;
    const plazaB = CITY_METRICS.plazaBounds;
    const rotC = CITY_METRICS.rotaryCenter;
    const rotInR = CITY_METRICS.rotaryIslandRadius;
    const rotOutR = CITY_METRICS.rotaryOuterRoadRadius;
    const wnt = CITY_METRICS.westNewTown;
    const ejs = CITY_METRICS.eastJapanStreet;

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (now - lastDrawMs < FRAME_INTERVAL_MS) return;
      lastDrawMs = now;

      getSnapshotRef.current(snapshot);
      if (now - lastPosSyncMs >= 250) {
        lastPosSyncMs = now;
        setLivePlayerPos((prev) => {
          if (
            prev.area === snapshot.activeArea &&
            Math.abs(prev.x - snapshot.playerX) < 0.5 &&
            Math.abs(prev.z - snapshot.playerZ) < 0.5
          ) {
            return prev;
          }
          return {
            area: snapshot.activeArea,
            x: snapshot.playerX,
            z: snapshot.playerZ,
          };
        });
      }

      const area = viewingAreaRef.current;
      const def = getMapAreaDefinition(area);
      const v = viewRef.current;
      const { width: cw, height: ch } = canvasCssSizeRef.current;
      const scale = v.pxPerMeter;
      const toX = (wx: number) => cw * 0.5 + (wx - v.centerX) * scale;
      const toY = (wz: number) => ch * 0.5 + (wz - v.centerZ) * scale;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. 背景
      ctx.fillStyle =
        area === 'takeshiba'
          ? '#0a2540'
          : area === 'island'
            ? '#0a4a6e'
            : '#08101e';
      ctx.fillRect(0, 0, cw, ch);

      // さりげない背景グリッド（方向感と距離感を補助）
      const gridStepMeters = scale < 1.0 ? 100 : scale < 2.2 ? 50 : 25;
      const minGridX =
        Math.floor((v.centerX - cw / (2 * scale)) / gridStepMeters) *
        gridStepMeters;
      const maxGridX = v.centerX + cw / (2 * scale);
      const minGridZ =
        Math.floor((v.centerZ - ch / (2 * scale)) / gridStepMeters) *
        gridStepMeters;
      const maxGridZ = v.centerZ + ch / (2 * scale);
      ctx.strokeStyle =
        area === 'takeshiba' || area === 'island'
          ? 'rgba(125, 211, 252, 0.08)'
          : 'rgba(148, 163, 184, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = minGridX; gx <= maxGridX; gx += gridStepMeters) {
        const sx = toX(gx);
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, ch);
      }
      for (let gz = minGridZ; gz <= maxGridZ; gz += gridStepMeters) {
        const sy = toY(gz);
        ctx.moveTo(0, sy);
        ctx.lineTo(cw, sy);
      }
      ctx.stroke();

      if (area === 'island') {
        // =================================================================
        // PHASE 6-ISLAND1a: しおかぜじま 2D 全体描画
        // =================================================================
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.2)';
        ctx.lineWidth = 1.2;
        for (let wz = -60; wz <= 70; wz += 18) {
          ctx.beginPath();
          ctx.moveTo(toX(-74), toY(wz));
          ctx.quadraticCurveTo(toX(10), toY(wz - 4), toX(94), toY(wz));
          ctx.stroke();
        }

        // 浅瀬のターコイズグロウ
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < ISLAND_OUTLINE_POLYGON.length; i += 1) {
          const p = ISLAND_OUTLINE_POLYGON[i];
          const rx = toX(p.x * 1.13);
          const ry = toY(p.z * 1.13);
          if (i === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(20, 184, 166, 0.34)';
        ctx.fill();
        ctx.restore();

        // 島の陸地（白砂外縁）
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < ISLAND_OUTLINE_POLYGON.length; i += 1) {
          const p = ISLAND_OUTLINE_POLYGON[i];
          if (i === 0) ctx.moveTo(toX(p.x), toY(p.z));
          else ctx.lineTo(toX(p.x), toY(p.z));
        }
        ctx.closePath();
        ctx.fillStyle = '#e7dcc3';
        ctx.fill();
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // 中央の緑地＆ヤシの森
        ctx.beginPath();
        for (let i = 0; i < ISLAND_OUTLINE_POLYGON.length; i += 1) {
          const p = ISLAND_OUTLINE_POLYGON[i];
          const mx = toX(p.x * 0.78);
          const my = toY(p.z * 0.72 - 4);
          if (i === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        }
        ctx.closePath();
        ctx.fillStyle = '#2d7a47';
        ctx.fill();
        ctx.restore();

        // 散策路ポリライン
        ctx.save();
        ctx.strokeStyle = '#d6c5a3';
        ctx.lineWidth = Math.max(2.2, 2.2 * scale);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let p = 0; p < ISLAND_TRAIL_POLYLINES.length; p += 1) {
          const line = ISLAND_TRAIL_POLYLINES[p];
          ctx.beginPath();
          for (let i = 0; i < line.length; i += 1) {
            const pt = line[i];
            if (i === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
            else ctx.lineTo(toX(pt.x), toY(pt.z));
          }
          ctx.stroke();
        }
        ctx.restore();

        // 木製桟橋＆係留海賊船
        ctx.fillStyle = '#9a6b44';
        ctx.fillRect(
          toX(ISLAND_PIER_RECT.minX),
          toY(ISLAND_PIER_RECT.minZ),
          (ISLAND_PIER_RECT.maxX - ISLAND_PIER_RECT.minX) * scale,
          (ISLAND_PIER_RECT.maxZ - ISLAND_PIER_RECT.minZ) * scale,
        );
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(
          toX(ISLAND_PIER_RECT.minX),
          toY(ISLAND_PIER_RECT.minZ),
          (ISLAND_PIER_RECT.maxX - ISLAND_PIER_RECT.minX) * scale,
          (ISLAND_PIER_RECT.maxZ - ISLAND_PIER_RECT.minZ) * scale,
        );
        ctx.save();
        ctx.translate(toX(ISLAND_DOCKED_SHIP_POSE.x), toY(ISLAND_DOCKED_SHIP_POSE.z));
        ctx.rotate(-ISLAND_DOCKED_SHIP_POSE.yaw);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(
          (-ISLAND_DOCKED_SHIP_POSE.beam * 0.5) * scale,
          (-ISLAND_DOCKED_SHIP_POSE.length * 0.5) * scale,
          ISLAND_DOCKED_SHIP_POSE.beam * scale,
          ISLAND_DOCKED_SHIP_POSE.length * scale,
        );
        ctx.restore();

        // 施設シルエット
        for (let i = 0; i < ISLAND_BUILDING_COLLIDERS.length; i += 1) {
          const b = ISLAND_BUILDING_COLLIDERS[i];
          ctx.fillStyle =
            b.kind === 'lighthouse'
              ? '#dc2626'
              : b.kind === 'info_center'
                ? '#0284c7'
                : b.kind === 'cove'
                  ? '#78350f'
                  : '#92400e';
          ctx.fillRect(
            toX(b.minX),
            toY(b.minZ),
            (b.maxX - b.minX) * scale,
            (b.maxZ - b.minZ) * scale,
          );
          ctx.strokeStyle = '#fef3c7';
          ctx.lineWidth = 1.1;
          ctx.strokeRect(
            toX(b.minX),
            toY(b.minZ),
            (b.maxX - b.minX) * scale,
            (b.maxZ - b.minZ) * scale,
          );
        }

        // 灯台ハイライト
        ctx.beginPath();
        ctx.arc(
          toX(ISLAND_LIGHTHOUSE_POS.x),
          toY(ISLAND_LIGHTHOUSE_POS.z),
          Math.max(4, 3.6 * scale),
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = '#fef08a';
        ctx.fill();

        // サメ回遊ルート（点線楕円）
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(
          toX(ISLAND_SHARK_ORBIT.centerX),
          toY(ISLAND_SHARK_ORBIT.centerZ),
          ISLAND_SHARK_ORBIT.radiusX * scale,
          ISLAND_SHARK_ORBIT.radiusZ * scale,
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
        ctx.font = 'bold 12px "Hiragino Sans", "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🌊 しおかぜ の うみ', toX(10), toY(64));
        ctx.fillText('🦈 サメ', toX(ISLAND_SHARK_ORBIT.centerX), toY(ISLAND_SHARK_ORBIT.centerZ));
      } else if (area === 'takeshiba') {
        // =================================================================
        // PHASE 6-BAYSIDE1: たけしばベイサイドエリア 2D 全体描画
        // =================================================================
        // 東京湾の波ライン（北側・東側水域）
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = 1.2;
        for (let wz = -82; wz <= -52; wz += 14) {
          const sx = toX(-84);
          const sy = toY(wz);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + 24, sy - 4, sx + 48, sy);
          ctx.quadraticCurveTo(sx + 72, sy + 4, sx + 96, sy);
          ctx.stroke();
        }
        for (let wz = -30; wz <= 70; wz += 20) {
          const sx = toX(78);
          const sy = toY(wz);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + 10, sy - 4, sx + 20, sy);
          ctx.stroke();
        }

        // 陸地ベース
        if (def.landBaseRect) {
          const lb = def.landBaseRect;
          ctx.fillStyle = '#24364e';
          ctx.fillRect(
            toX(lb.minX),
            toY(lb.minZ),
            (lb.maxX - lb.minX) * scale,
            (lb.maxZ - lb.minZ) * scale,
          );

          // 海辺の緑地帯
          ctx.fillStyle = '#1f6f4a';
          for (let i = 0; i < TAKESHIBA_GREEN_PATCHES.length; i += 1) {
            const gp = TAKESHIBA_GREEN_PATCHES[i];
            ctx.fillRect(
              toX(gp.minX),
              toY(gp.minZ),
              (gp.maxX - gp.minX) * scale,
              (gp.maxZ - gp.minZ) * scale,
            );
          }

          // 広場・中央プロムナード
          ctx.fillStyle = 'rgba(71, 92, 119, 0.85)';
          for (let i = 0; i < def.plazaRects.length; i += 1) {
            const p = def.plazaRects[i];
            ctx.fillRect(
              toX(p.minX),
              toY(p.minZ),
              (p.maxX - p.minX) * scale,
              (p.maxZ - p.minZ) * scale,
            );
          }

          // 北岸・東岸ウッドデッキプロムナード
          ctx.fillStyle = '#9a6b44';
          for (let i = 0; i < TAKESHIBA_BOARDWALK_RECTS.length; i += 1) {
            const bw = TAKESHIBA_BOARDWALK_RECTS[i];
            ctx.fillRect(
              toX(bw.minX),
              toY(bw.minZ),
              (bw.maxX - bw.minX) * scale,
              (bw.maxZ - bw.minZ) * scale,
            );
          }

          // 船着き場・桟橋
          ctx.fillStyle = '#b07b4f';
          ctx.fillRect(
            toX(TAKESHIBA_PIER_RECT.minX),
            toY(TAKESHIBA_PIER_RECT.minZ),
            (TAKESHIBA_PIER_RECT.maxX - TAKESHIBA_PIER_RECT.minX) * scale,
            (TAKESHIBA_PIER_RECT.maxZ - TAKESHIBA_PIER_RECT.minZ) * scale,
          );
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.82)';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(
            toX(TAKESHIBA_PIER_RECT.minX),
            toY(TAKESHIBA_PIER_RECT.minZ),
            (TAKESHIBA_PIER_RECT.maxX - TAKESHIBA_PIER_RECT.minX) * scale,
            (TAKESHIBA_PIER_RECT.maxZ - TAKESHIBA_PIER_RECT.minZ) * scale,
          );

          // 護岸ライン強調
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(
            toX(lb.minX),
            toY(lb.minZ),
            (lb.maxX - lb.minX) * scale,
            (lb.maxZ - lb.minZ) * scale,
          );
        }

        // 遊覧船・フェリー＆港の灯台
        for (let i = 0; i < TAKESHIBA_BOATS.length; i += 1) {
          const bt = TAKESHIBA_BOATS[i];
          ctx.save();
          ctx.translate(toX(bt.x), toY(bt.z));
          ctx.rotate(-bt.yaw);
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(
            (-bt.beam * 0.5) * scale,
            (-bt.length * 0.5) * scale,
            bt.beam * scale,
            bt.length * scale,
          );
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(
            (-bt.beam * 0.5) * scale,
            (-bt.length * 0.5) * scale,
            bt.beam * scale,
            bt.length * scale,
          );
          ctx.restore();
        }
        // 灯台マーカー
        ctx.save();
        ctx.beginPath();
        ctx.arc(
          toX(TAKESHIBA_LIGHTHOUSE_POS.x),
          toY(TAKESHIBA_LIGHTHOUSE_POS.z),
          Math.max(4, 3.8 * scale),
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();

        // 東京湾ラベル
        ctx.save();
        ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.font = 'bold 13px "Hiragino Sans", "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🌊 とうきょうわん', toX(18), toY(-74));
        ctx.restore();

        // 線路（竹芝線）
        for (let i = 0; i < def.railSegments.length; i += 1) {
          const rs = def.railSegments[i];
          drawRailLine(ctx, toX(rs.x1), toY(rs.z1), toX(rs.x2), toY(rs.z2), scale);
        }

        // 各施設シルエット（種類別に分かりやすく色分け）
        const tBldgs =
          snapshot.takeshibaBuildings.length > 0
            ? snapshot.takeshibaBuildings
            : def.staticBuildings;
        for (let i = 0; i < tBldgs.length; i += 1) {
          const b = tBldgs[i];
          const bx = toX(b.minX);
          const by = toY(b.minZ);
          const bw = (b.maxX - b.minX) * scale;
          const bh = (b.maxZ - b.minZ) * scale;
          let fill = '#526580';
          let stroke = 'rgba(226, 232, 240, 0.65)';
          if (b.kind === 'aquarium') {
            fill = '#0284c7';
            stroke = '#7dd3fc';
          } else if (b.kind === 'monument') {
            fill = '#06b6d4';
            stroke = '#a5f3fc';
          } else if (b.kind === 'ferris_wheel') {
            fill = '#7c3aed';
            stroke = '#fde047';
          } else if (b.kind === 'market') {
            fill = '#db2777';
            stroke = '#fbcfe8';
          } else if (b.kind === 'restaurant' || b.kind === 'cafe') {
            fill = '#ea580c';
            stroke = '#fed7aa';
          } else if (b.kind === 'stall') {
            fill = '#f59e0b';
            stroke = '#fef08a';
          } else if (b.kind === 'pier_shelter') {
            fill = '#0f766e';
            stroke = '#99f6e4';
          } else if (b.kind === 'arena') {
            fill = '#0891b2';
            stroke = '#67e8f9';
          }
          ctx.fillStyle = fill;
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(bx, by, bw, bh);
        }

        // 大観覧車の円形アイコン
        const fwX = toX(TAKESHIBA_FERRIS_WHEEL_SPEC.centerX);
        const fwY = toY(TAKESHIBA_FERRIS_WHEEL_SPEC.centerZ);
        const fwR = Math.max(8, 8.5 * scale);
        ctx.save();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(fwX, fwY, fwR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // 竹芝駅舎フットプリント
        const st = snapshot.takeshibaStationRect ?? def.stationRect;
        if (st) {
          ctx.fillStyle = 'rgba(14, 165, 233, 0.34)';
          ctx.fillRect(
            toX(st.minX),
            toY(st.minZ),
            (st.maxX - st.minX) * scale,
            (st.maxZ - st.minZ) * scale,
          );
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(
            toX(st.minX),
            toY(st.minZ),
            (st.maxX - st.minX) * scale,
            (st.maxZ - st.minZ) * scale,
          );
        }
      } else {
        // =================================================================
        // もとのまち（city）2D 全体描画
        // =================================================================
        // 1. ベース3エリア領域
        const worldLeft = toX(-worldHalf);
        const worldTop = toY(-worldHalf);
        const worldSpan = worldHalf * 2 * scale;
        ctx.fillStyle = '#131f33';
        ctx.fillRect(worldLeft, worldTop, worldSpan, worldSpan);

        const wntLeft = toX(wnt.minX);
        const wntTop = toY(wnt.minZ);
        const wntW = (wnt.maxX - wnt.minX) * scale;
        const wntH = (wnt.maxZ - wnt.minZ) * scale;
        ctx.fillStyle = '#152236';
        ctx.fillRect(wntLeft, wntTop, wntW, wntH);

        const ejsLeft = toX(ejs.frontageCenterX - ejs.frontageHalfWidth);
        const ejsTop = toY(ejs.minZ);
        const ejsW =
          (ejs.maxX + 4 - (ejs.frontageCenterX - ejs.frontageHalfWidth)) * scale;
        const ejsH = (ejs.maxZ - ejs.minZ) * scale;
        ctx.fillStyle = '#1f2330';
        ctx.fillRect(ejsLeft, ejsTop, ejsW, ejsH);

        // 内側コア市街地ブロック (160m × 160m)
        const innerLeft = toX(-innerHalf);
        const innerTop = toY(-innerHalf);
        const innerSpan = innerHalf * 2 * scale;
        ctx.fillStyle = '#1e2c42';
        ctx.fillRect(innerLeft, innerTop, innerSpan, innerSpan);

        // 2. さくら中央公園（緑地＋十字遊歩道＋中央噴水）
        const parkX = toX(parkB.minX);
        const parkY = toY(parkB.minZ);
        const parkW = (parkB.maxX - parkB.minX) * scale;
        const parkH = (parkB.maxZ - parkB.minZ) * scale;
        ctx.fillStyle = '#166534';
        ctx.fillRect(parkX, parkY, parkW, parkH);
        ctx.strokeStyle = 'rgba(134, 239, 172, 0.58)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(parkX, parkY, parkW, parkH);
        const parkCx = toX((parkB.minX + parkB.maxX) * 0.5);
        const parkCy = toY((parkB.minZ + parkB.maxZ) * 0.5);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.lineWidth = Math.max(1.5, 3.0 * scale);
        ctx.beginPath();
        ctx.moveTo(parkX, parkCy);
        ctx.lineTo(parkX + parkW, parkCy);
        ctx.moveTo(parkCx, parkY);
        ctx.lineTo(parkCx, parkY + parkH);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(parkCx, parkCy, Math.max(2.2, 3.2 * scale), 0, Math.PI * 2);
        ctx.fill();

        // 3. 駅前ロータリー広場
        ctx.fillStyle = '#334155';
        ctx.fillRect(
          toX(plazaB.minX),
          toY(plazaB.minZ),
          (plazaB.maxX - plazaB.minX) * scale,
          (plazaB.maxZ - plazaB.minZ) * scale,
        );

        // 4. 歩道帯・外周道路ループ・十字幹線
        ctx.fillStyle = '#475569';
        ctx.fillRect(toX(-swOuter), innerTop, swOuter * 2 * scale, innerSpan);
        ctx.fillRect(innerLeft, toY(-swOuter), innerSpan, swOuter * 2 * scale);

        const ringLeft = toX(-ringSpan);
        const ringTop = toY(-ringSpan);
        const ringSize = ringSpan * 2 * scale;
        const ringRad = ringCornerR * scale;
        strokeRoundedRectPath(ctx, ringLeft, ringTop, ringSize, ringSize, ringRad);
        ctx.strokeStyle = '#38465b';
        ctx.lineWidth = Math.max(4, ringHalfW * 2 * scale);
        ctx.stroke();

        const armSpan = ringSpan * 2 * scale;
        ctx.fillStyle = '#38465b';
        ctx.fillRect(toX(-roadHalf), ringTop, roadHalf * 2 * scale, armSpan);
        ctx.fillRect(ringLeft, toY(-roadHalf), armSpan, roadHalf * 2 * scale);

        // 西側新都心の道路網
        ctx.fillRect(
          toX(wnt.minX),
          toY(-wnt.avenueHalfWidth),
          (-ringSpan - wnt.minX) * scale,
          wnt.avenueHalfWidth * 2 * scale,
        );
        const crossW = wnt.avenueHalfWidth * 2 * scale;
        for (let i = 0; i < wnt.crossStreetXs.length; i += 1) {
          const sx = wnt.crossStreetXs[i];
          ctx.fillRect(toX(sx - wnt.avenueHalfWidth), wntTop, crossW, wntH);
        }

        // 東側日本商店街の道路網
        ctx.fillRect(
          toX(ringSpan),
          toY(-ejs.connectorHalfWidth),
          (ejs.mainStreetCenterX + ejs.mainStreetHalfWidth - ringSpan) * scale,
          ejs.connectorHalfWidth * 2 * scale,
        );
        const ejsRoadMinZ = ejs.northCrossZ - ejs.northCrossHalfWidth;
        const ejsRoadMaxZ = ejs.southCrossZ + ejs.southCrossHalfWidth;
        ctx.fillRect(
          toX(ejs.frontageCenterX - ejs.frontageHalfWidth),
          toY(ejsRoadMinZ),
          ejs.frontageHalfWidth * 2 * scale,
          (ejsRoadMaxZ - ejsRoadMinZ) * scale,
        );
        ctx.fillRect(
          toX(ejs.mainStreetCenterX - ejs.mainStreetHalfWidth),
          toY(ejsRoadMinZ),
          ejs.mainStreetHalfWidth * 2 * scale,
          (ejsRoadMaxZ - ejsRoadMinZ) * scale,
        );
        ctx.fillRect(
          toX(ejs.frontageCenterX),
          toY(ejs.northCrossZ - ejs.northCrossHalfWidth),
          (220 - ejs.frontageCenterX) * scale,
          ejs.northCrossHalfWidth * 2 * scale,
        );
        ctx.fillRect(
          toX(ejs.frontageCenterX),
          toY(ejs.southCrossZ - ejs.southCrossHalfWidth),
          (220 - ejs.frontageCenterX) * scale,
          ejs.southCrossHalfWidth * 2 * scale,
        );

        // 5. 駅前ロータリー環状車道＋中央緑地
        const rotX = toX(rotC.x);
        const rotY = toY(rotC.z);
        ctx.fillStyle = '#38465b';
        ctx.beginPath();
        ctx.arc(rotX, rotY, rotOutR * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#166534';
        ctx.beginPath();
        ctx.arc(rotX, rotY, rotInR * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 6. 中央線破線
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        strokeRoundedRectPath(ctx, ringLeft, ringTop, ringSize, ringSize, ringRad);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(toX(0), toY(-ringSpan));
        ctx.lineTo(toX(0), toY(rotC.z - rotOutR));
        ctx.moveTo(toX(wnt.minX + 4), toY(0));
        ctx.lineTo(toX(ejs.mainStreetCenterX), toY(0));
        ctx.stroke();
        ctx.setLineDash([]);

        // 7. 建物シルエット（静的街区＋実測西新都心/東商店街/ランドマーク/自宅）
        for (let i = 0; i < def.staticBuildings.length; i += 1) {
          const b = def.staticBuildings[i];
          const bx = toX(b.minX);
          const by = toY(b.minZ);
          const bw = (b.maxX - b.minX) * scale;
          const bh = (b.maxZ - b.minZ) * scale;
          if (bx + bw < -4 || bx > cw + 4 || by + bh < -4 || by > ch + 4) {
            continue;
          }
          if (b.kind === 'home') {
            ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
            ctx.strokeStyle = '#fcd34d';
          } else if (b.kind === 'garage') {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
            ctx.strokeStyle = '#7dd3fc';
          } else if (b.kind === 'konbini') {
            ctx.fillStyle = '#0f766e';
            ctx.strokeStyle = 'rgba(94, 234, 212, 0.8)';
          } else if (b.kind === 'temple') {
            ctx.fillStyle = '#7f1d1d';
            ctx.strokeStyle = 'rgba(252, 165, 165, 0.8)';
          } else if (b.kind === 'commercial') {
            ctx.fillStyle = '#3b4a62';
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          } else {
            ctx.fillStyle = '#2d3b52';
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
          }
          ctx.lineWidth = 1;
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeRect(bx, by, bw, bh);
        }

        // 西側新都心の実測建物
        const wntBldgs = snapshot.westNewTownBuildings;
        if (wntBldgs.length > 0) {
          ctx.lineWidth = 0.8;
          for (let i = 0; i < wntBldgs.length; i += 1) {
            const b = wntBldgs[i];
            const bx = toX(b.minX);
            const by = toY(b.minZ);
            const bw = (b.maxX - b.minX) * scale;
            const bh = (b.maxZ - b.minZ) * scale;
            if (bx + bw < -4 || bx > cw + 4 || by + bh < -4 || by > ch + 4) {
              continue;
            }
            ctx.fillStyle =
              b.height >= 20 ? '#4b5d76' : b.height >= 12 ? '#394960' : '#2c394d';
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
            ctx.strokeRect(bx, by, bw, bh);
          }
        }

        // 東側日本商店街の実測建物
        const ejsBldgs = snapshot.eastJapanStreetBuildings;
        if (ejsBldgs.length > 0) {
          ctx.lineWidth = 0.8;
          for (let i = 0; i < ejsBldgs.length; i += 1) {
            const b = ejsBldgs[i];
            if (b.isWallOnly) continue;
            const bx = toX(b.minX);
            const by = toY(b.minZ);
            const bw = (b.maxX - b.minX) * scale;
            const bh = (b.maxZ - b.minZ) * scale;
            if (bx + bw < -4 || bx > cw + 4 || by + bh < -4 || by > ch + 4) {
              continue;
            }
            ctx.fillStyle = b.height >= 12 ? '#5d5047' : '#4a403a';
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
            ctx.strokeRect(bx, by, bw, bh);
          }
        }

        // 8. 鉄道線路＆中央駅舎
        for (let i = 0; i < def.railSegments.length; i += 1) {
          const rs = def.railSegments[i];
          drawRailLine(ctx, toX(rs.x1), toY(rs.z1), toX(rs.x2), toY(rs.z2), scale);
        }
        const citySt = snapshot.cityStationRect ?? def.stationRect;
        if (citySt) {
          ctx.fillStyle = 'rgba(14, 165, 233, 0.36)';
          ctx.fillRect(
            toX(citySt.minX),
            toY(citySt.minZ),
            (citySt.maxX - citySt.minX) * scale,
            (citySt.maxZ - citySt.minZ) * scale,
          );
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(
            toX(citySt.minX),
            toY(citySt.minZ),
            (citySt.maxX - citySt.minX) * scale,
            (citySt.maxZ - citySt.minZ) * scale,
          );
        }

        // エリア外周枠線
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(worldLeft, worldTop, worldSpan, worldSpan);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
        ctx.strokeRect(wntLeft, wntTop, wntW, wntH);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.strokeRect(ejsLeft, ejsTop, ejsW, ejsH);

        // 9. 駐車中の運転可能車両（現在エリアがもとのまちの場合）
        if (snapshot.activeArea === 'city') {
          for (let i = 0; i < snapshot.drivableCount; i += 1) {
            const dv = snapshot.drivableVehicles[i];
            if (dv.isActive) continue;
            const vx = toX(dv.x);
            const vy = toY(dv.z);
            if (vx < -14 || vx > cw + 14 || vy < -14 || vy > ch + 14) continue;
            const angle = Math.atan2(Math.cos(dv.yaw), Math.sin(dv.yaw));
            const isBicycle = dv.id.includes('bicycle');
            const isBike =
              !isBicycle && (dv.id.includes('bike') || dv.id.includes('harley'));
            const isSupercar = dv.id.includes('furai') || dv.id.includes('mazda');
            const isSports = dv.id.includes('porsche');
            const fill = dv.isWrecked
              ? '#64748b'
              : isBicycle
                ? '#2dd4bf'
                : isBike
                  ? '#f472b6'
                  : isSupercar
                    ? '#c084fc'
                    : isSports
                      ? '#facc15'
                      : '#38bdf8';

            ctx.save();
            ctx.translate(vx, vy);
            ctx.rotate(angle);
            ctx.fillStyle = fill;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.2;
            const len = isBicycle ? 7.6 : isBike ? 8.6 : 11.2;
            const wid = isBicycle ? 3.4 : isBike ? 4.0 : 6.2;
            ctx.fillRect(-len * 0.5, -wid * 0.5, len, wid);
            ctx.strokeRect(-len * 0.5, -wid * 0.5, len, wid);
            ctx.restore();
          }
        }
      }

      // =================================================================
      // 共通レイヤー: ガイド線・POI マーカー・ラベル・プレイヤー・目的地ピン
      // =================================================================
      const pin = destinationPinRef.current;
      const sel = selectionRef.current;

      // プレイヤー → 目的地ピンの破線ガイド（同一エリア表示時）
      if (
        pin &&
        pin.area === area &&
        snapshot.activeArea === area
      ) {
        const p1 = worldToCanvasPoint(
          snapshot.playerX,
          snapshot.playerZ,
          v.centerX,
          v.centerZ,
          scale,
          cw,
          ch,
        );
        const p2 = worldToCanvasPoint(
          pin.x,
          pin.z,
          v.centerX,
          v.centerZ,
          scale,
          cw,
          ch,
        );
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }

      // POI マーカー描画
      const pois = getMapPoisByArea(area);
      const showAllLabels =
        area === 'takeshiba' ? scale >= 2.0 : scale >= 1.5;

      // ラベル重なり防止の配置済みボックスリスト
      const placedLabels: LabelBox[] = [];
      const tryDrawLabelPill = (
        cx: number,
        topY: number,
        text: string,
        accentColor: string,
        force: boolean,
      ) => {
        ctx.save();
        ctx.font = 'bold 11px "Hiragino Sans", "Noto Sans JP", sans-serif';
        const metrics = ctx.measureText(text);
        const padX = 6;
        const boxW = metrics.width + padX * 2;
        const boxH = 19;
        const bx = cx - boxW * 0.5;
        const by = topY;
        const box: LabelBox = {
          x0: bx - 2,
          y0: by - 2,
          x1: bx + boxW + 2,
          y1: by + boxH + 2,
        };
        if (!force) {
          for (let i = 0; i < placedLabels.length; i += 1) {
            if (boxesOverlap(box, placedLabels[i])) {
              ctx.restore();
              return;
            }
          }
        }
        placedLabels.push(box);
        strokeRoundedRectPath(ctx, bx, by, boxW, boxH, 6);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fill();
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = force ? 1.5 : 1.0;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, cx, by + boxH * 0.5 + 0.5);
        ctx.restore();
      };

      // まず全 POI のアイコン丸を描画
      for (let i = 0; i < pois.length; i += 1) {
        const poi = pois[i];
        const sx = toX(poi.x);
        const sy = toY(poi.z);
        if (sx < -24 || sx > cw + 24 || sy < -24 || sy > ch + 24) continue;
        const style = getPoiCategoryStyle(poi.category);
        const isSelected = sel !== null && sel.poiId === poi.id;
        const isPinned = pin !== null && pin.poiId === poi.id;
        const radius = isSelected || isPinned ? 12.5 : 10.2;

        ctx.save();
        if (isSelected) {
          ctx.beginPath();
          ctx.arc(sx, sy, radius + 4.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.0;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fillStyle = style.bgColor;
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#fef08a' : style.color;
        ctx.lineWidth = isSelected ? 2.2 : 1.6;
        ctx.stroke();

        ctx.font = `${isSelected ? 12 : 10.5}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(style.icon, sx, sy + 0.5);
        ctx.restore();
      }

      // 選択中のカスタム地点（POI以外をタップ時）のリング
      if (sel && sel.area === area && sel.poiId === null) {
        const sx = toX(sel.x);
        const sy = toY(sel.z);
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 113, 133, 0.26)';
        ctx.fill();
        ctx.strokeStyle = '#fda4af';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx, sy, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = '#fff1f2';
        ctx.fill();
        ctx.restore();
      }

      // ラベルは選択中 / ピン中 → priority=1 → その他の順に描画して重なり回避
      for (let pass = 0; pass < 3; pass += 1) {
        for (let i = 0; i < pois.length; i += 1) {
          const poi = pois[i];
          const isImportant =
            (sel !== null && sel.poiId === poi.id) ||
            (pin !== null && pin.poiId === poi.id);
          const isP1 = (poi.priority ?? 2) === 1;
          if (pass === 0 && !isImportant) continue;
          if (pass === 1 && (isImportant || !isP1)) continue;
          if (pass === 2 && (isImportant || isP1 || !showAllLabels)) continue;

          const sx = toX(poi.x);
          const sy = toY(poi.z);
          if (sx < -40 || sx > cw + 40 || sy < -20 || sy > ch + 20) continue;
          const style = getPoiCategoryStyle(poi.category);
          tryDrawLabelPill(
            sx,
            sy + (isImportant ? 15 : 13),
            poi.label,
            isImportant ? '#fde047' : style.color,
            pass === 0,
          );
        }
      }

      // 目的地ピン描画（表示中エリアに一致する場合）
      if (pin && pin.area === area) {
        const px = toX(pin.x);
        const py = toY(pin.z);
        drawDestinationDropPin(ctx, px, py, now);
      }

      // プレイヤー現在地＋向き矢印＋視野扇形（表示中エリアにプレイヤーがいる場合）
      if (snapshot.activeArea === area) {
        const px = toX(snapshot.playerX);
        const py = toY(snapshot.playerZ);

        // カメラ視線扇形
        const camAngle = Math.atan2(
          Math.cos(snapshot.cameraYaw),
          Math.sin(snapshot.cameraYaw),
        );
        ctx.save();
        ctx.translate(px, py);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 34, camAngle - 0.38, camAngle + 0.38);
        ctx.closePath();
        ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
        ctx.fill();
        ctx.restore();

        // プレイヤー向き矢印
        const playerAngle = Math.atan2(
          Math.cos(snapshot.playerYaw),
          Math.sin(snapshot.playerYaw),
        );
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.007);
        ctx.save();
        ctx.translate(px, py);
        ctx.beginPath();
        ctx.arc(0, 0, 12 + pulse * 3, 0, Math.PI * 2);
        ctx.strokeStyle = snapshot.isDriving
          ? 'rgba(56, 189, 248, 0.55)'
          : 'rgba(74, 222, 128, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.rotate(playerAngle);
        ctx.beginPath();
        ctx.moveTo(10.5, 0);
        ctx.lineTo(-7.2, -6.5);
        ctx.lineTo(-3.6, 0);
        ctx.lineTo(-7.2, 6.5);
        ctx.closePath();
        ctx.fillStyle = snapshot.isDriving ? '#38bdf8' : '#22c55e';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }

      // =================================================================
      // 画面四隅オーバーレイ: 北コンパス（左上）＆ スケールバー（左下）
      // =================================================================
      // 北コンパス (N)
      ctx.save();
      const compX = 28;
      const compY = 28;
      ctx.beginPath();
      ctx.arc(compX, compY, 17, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // 北向き赤三角
      ctx.beginPath();
      ctx.moveTo(compX, compY - 13);
      ctx.lineTo(compX - 4, compY - 5);
      ctx.lineTo(compX + 4, compY - 5);
      ctx.closePath();
      ctx.fillStyle = '#f87171';
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', compX, compY + 4.5);
      ctx.restore();

      // スケールバー
      const scaleMeters = chooseScaleBarMeters(scale);
      const scalePx = scaleMeters * scale;
      ctx.save();
      const sbX = 16;
      const sbY = ch - 18;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      strokeRoundedRectPath(ctx, sbX - 6, sbY - 19, scalePx + 12, 26, 7);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sbX, sbY - 4);
      ctx.lineTo(sbX, sbY);
      ctx.lineTo(sbX + scalePx, sbY);
      ctx.lineTo(sbX + scalePx, sbY - 4);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${scaleMeters}m`, sbX + scalePx * 0.5, sbY - 4);
      ctx.restore();

      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
    };
  }, []);

  const stopPointer = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };
  const stopTouch = (e: ReactTouchEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const selectionIsSameArea =
    selection !== null && selection.area === livePlayerPos.area;
  const selectionDistanceMeters =
    selection !== null && selectionIsSameArea
      ? computeDistanceMeters(
          livePlayerPos.x,
          livePlayerPos.z,
          selection.x,
          selection.z,
        )
      : null;

  const isSelectionAlreadyPinned =
    selection !== null &&
    destinationPin !== null &&
    destinationPin.area === selection.area &&
    Math.hypot(
      destinationPin.x - selection.x,
      destinationPin.z - selection.z,
    ) < 0.5;

  const selectedStyle = selection
    ? getPoiCategoryStyle(selection.category)
    : null;

  return (
    <div
      className="full-map-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ぜんたいマップ"
      onPointerDown={stopPointer}
      onPointerMove={stopPointer}
      onPointerUp={stopPointer}
      onTouchStart={stopTouch}
      onTouchMove={stopTouch}
      onTouchEnd={stopTouch}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="full-map-shell"
        onPointerDown={stopPointer}
        onTouchStart={stopTouch}
      >
        {/* ヘッダー：エリア切替タブ＋ピン解除＋大きな閉じるボタン */}
        <header className="full-map-header">
          <div className="full-map-title-group">
            <span className="full-map-title-icon" aria-hidden="true">
              🗺️
            </span>
            <div>
              <h2 className="full-map-title">ぜんたいマップ</h2>
              <p className="full-map-subtitle">{areaDef.subtitle}</p>
            </div>
          </div>

          <div
            className="full-map-area-tabs"
            role="tablist"
            aria-label="エリアきりかえ"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewingArea === 'city'}
              className={`full-map-area-tab${
                viewingArea === 'city' ? ' is-active' : ''
              }`}
              onClick={() => handleSelectAreaTab('city')}
            >
              <span>🏙️ もとのまち</span>
              {currentArea === 'city' && (
                <span className="full-map-here-badge">いまここ</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewingArea === 'takeshiba'}
              className={`full-map-area-tab${
                viewingArea === 'takeshiba' ? ' is-active' : ''
              }`}
              onClick={() => handleSelectAreaTab('takeshiba')}
            >
              <span>🌊 たけしば</span>
              {currentArea === 'takeshiba' && (
                <span className="full-map-here-badge">いまここ</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewingArea === 'island'}
              className={`full-map-area-tab${
                viewingArea === 'island' ? ' is-active' : ''
              }`}
              onClick={() => handleSelectAreaTab('island')}
            >
              <span>🏝️ しおかぜじま</span>
              {currentArea === 'island' && (
                <span className="full-map-here-badge">いまここ</span>
              )}
            </button>
          </div>

          <button
            type="button"
            className="full-map-close-btn"
            onClick={onClose}
            aria-label="マップを とじる"
          >
            ✕ とじる
          </button>
        </header>

        {/* PHASE 6-ISLAND3c: 『蒼海の羅針盤』解放時のみ表示されるクイック移動バー */}
        {compassUnlocked && onCompassFastTravel && (
          <div className="full-map-compass-bar">
            <button
              type="button"
              className="full-map-compass-travel-btn"
              onClick={() => {
                onCompassFastTravel(viewingArea);
                onClose();
              }}
            >
              {viewingArea === currentArea
                ? `🧭 そうかいの らしんばん で「${areaDef.label}」の いりぐち へ もどる（むりょう）`
                : `🧭 そうかいの らしんばん で「${areaDef.label}」へ すぐ いく（むりょう）`}
            </button>
          </div>
        )}

        {/* メイン領域：2D マップキャンバス＋操作ボタン＋選択カード */}
        <div className="full-map-main">
          <div ref={canvasWrapRef} className="full-map-canvas-wrap">
            <canvas
              ref={canvasRef}
              className="full-map-canvas"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUpOrCancel}
              onPointerCancel={handleCanvasPointerUpOrCancel}
              onWheel={handleCanvasWheel}
            />

            {/* 右上マップ操作ツールバー（＋ / − / ぜんたい / いまのばしょ） */}
            <div className="full-map-controls" aria-label="ちずの そうさ">
              <button
                type="button"
                className="full-map-ctrl-btn"
                onClick={() => handleZoomByFactor(1.35)}
                aria-label="ちずを かくだい"
              >
                ＋
              </button>
              <button
                type="button"
                className="full-map-ctrl-btn"
                onClick={() => handleZoomByFactor(1 / 1.35)}
                aria-label="ちずを しゅくしょう"
              >
                −
              </button>
              <button
                type="button"
                className="full-map-ctrl-btn is-text"
                onClick={handleFitWholeArea}
                aria-label="エリア ぜんたいを みる"
              >
                ぜんたい
              </button>
              <button
                type="button"
                className="full-map-ctrl-btn is-text is-accent"
                onClick={handleCenterOnPlayer}
                aria-label="いまの ばしょへ うつす"
              >
                いまのばしょ
              </button>
            </div>

            {/* 選択カード（POI または タップ地点） */}
            <div className="full-map-selection-bar">
              {selection ? (
                <div className="full-map-selection-card">
                  <div className="full-map-selection-info">
                    <div className="full-map-selection-head">
                      <span
                        className="full-map-selection-badge"
                        style={{
                          borderColor: selectedStyle?.color ?? '#fb7185',
                          backgroundColor:
                            selectedStyle?.bgColor ?? 'rgba(159,18,57,0.9)',
                        }}
                      >
                        {selectedStyle?.icon ?? '📍'}
                      </span>
                      <div className="full-map-selection-titles">
                        <div className="full-map-selection-name">
                          {selection.label}
                        </div>
                        <div className="full-map-selection-note">
                          {selection.shortNote}
                        </div>
                      </div>
                    </div>

                    <div className="full-map-selection-meta">
                      {selectionIsSameArea && selectionDistanceMeters !== null ? (
                        <span className="full-map-distance-tag">
                          いまの ばしょ から 約{' '}
                          <strong>
                            {formatDistanceMeters(selectionDistanceMeters)}
                          </strong>
                        </span>
                      ) : (
                        <span className="full-map-cross-area-note">
                          {selection.area === 'island'
                            ? '⛵ たけしば の ふなつきば から ふねで いこう！'
                            : '🚃 べつの エリアだよ！ えき や ふなつきば から いこう！'}
                          {!compassUnlocked && '（黒潮号の秘宝で クイック移動 かいほう！）'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="full-map-selection-actions">
                    <button
                      type="button"
                      className={`full-map-pin-btn${
                        isSelectionAlreadyPinned ? ' is-pinned' : ''
                      }`}
                      onClick={handleSetPinFromSelection}
                    >
                      {isSelectionAlreadyPinned
                        ? '📍 セットちゅう'
                        : '📍 ここへ いく'}
                    </button>
                    {destinationPin && (
                      <button
                        type="button"
                        className="full-map-clear-pin-btn"
                        onClick={onClearDestinationPin}
                      >
                        ピンを けす
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="full-map-selection-hint">
                  <span>
                    👆 ちず の ばしょ や しもの スポットを タップすると 📍 ピン を たてられるよ
                  </span>
                  {destinationPin && (
                    <button
                      type="button"
                      className="full-map-clear-pin-btn"
                      onClick={onClearDestinationPin}
                    >
                      📍 {destinationPin.label} の ピンを けす
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* フッター：スポット一覧チップ＆コンパクト凡例 */}
        <footer className="full-map-footer">
          <div className="full-map-poi-chips" aria-label="スポット いちらん">
            {areaPois.map((poi) => {
              const style = getPoiCategoryStyle(poi.category);
              const isSelected = selection?.poiId === poi.id;
              const isPinned = destinationPin?.poiId === poi.id;
              return (
                <button
                  key={poi.id}
                  type="button"
                  className={`full-map-poi-chip${
                    isSelected ? ' is-selected' : ''
                  }${isPinned ? ' is-pinned' : ''}`}
                  onClick={() => handleSelectPoiChip(poi)}
                >
                  <span aria-hidden="true">{style.icon}</span>
                  <span>{poi.label}</span>
                  {isPinned && (
                    <span className="full-map-chip-pin" aria-hidden="true">
                      📍
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="full-map-legend" aria-label="はんれい">
            <span className="full-map-legend-item">
              <i className="full-map-dot is-player" /> じぶん
            </span>
            <span className="full-map-legend-item">
              <i className="full-map-dot is-car" /> くるま
            </span>
            <span className="full-map-legend-item">
              <i className="full-map-dot is-station" /> えき・せんろ
            </span>
            <span className="full-map-legend-item">
              <i className="full-map-dot is-pin" /> もくてきちピン
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
