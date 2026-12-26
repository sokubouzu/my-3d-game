import { useEffect, useRef } from 'react';
import { CITY_METRICS } from '../world/collisionWorld';
import type { WestNewTownMinimapRect } from '../world/westNewTown';
import type { EastJapanStreetMinimapRect } from '../world/eastJapanStreet';
import type { JapaneseLandmarkMinimapRect } from '../world/japaneseLandmarks';
import type { HomeMinimapRect } from '../world/playerHomeBuilder';
import type { TrainStationMinimapRect } from '../world/trainStationBuilder';
import type { TakeshibaBuildingRect } from '../world/takeshibaAreaBuilder';
import {
  TAKESHIBA_BOARDWALK_RECTS,
  TAKESHIBA_BOATS,
  TAKESHIBA_FERRIS_WHEEL_SPEC,
  TAKESHIBA_GREEN_PATCHES,
  TAKESHIBA_LAND_RECT,
  TAKESHIBA_MAIN_BOULEVARD_RECT,
  TAKESHIBA_PIER_RECT,
  TAKESHIBA_STATION_PLAZA_RECT,
} from '../world/takeshibaBaysideConfig';
import {
  ISLAND_BUILDING_COLLIDERS,
  ISLAND_DOCKED_SHIP_POSE,
  ISLAND_LIGHTHOUSE_POS,
  ISLAND_OUTLINE_POLYGON,
  ISLAND_PIER_RECT,
  ISLAND_TRAIL_POLYLINES,
} from '../world/islandAreaConfig';
import type { WorldAreaId } from '../gameplay';
import type { MapDestinationPin } from '../world/mapPoiRegistry';

export interface MinimapVehiclePoint {
  id: string;
  x: number;
  z: number;
  yaw: number;
  isActive: boolean;
  isWrecked?: boolean;
  isBurning?: boolean;
}

export interface MinimapCoinPoint {
  x: number;
  z: number;
}

export interface MinimapGateTarget {
  active: boolean;
  x: number;
  z: number;
  kind: 'start' | 'checkpoint' | 'goal' | 'kuroshio_buoy';
}

export interface MinimapMissionTarget {
  active: boolean;
  x: number;
  z: number;
  kind: 'delivery' | 'bus_stop' | 'bus_pickup';
}

export interface MinimapScenicPin {
  x: number;
  z: number;
  discovered: boolean;
}

export interface MinimapDogDot {
  x: number;
  z: number;
}

export interface MinimapSnapshot {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  cameraYaw: number;
  isDriving: boolean;
  drivableCount: number;
  drivableVehicles: MinimapVehiclePoint[];
  trafficCount: number;
  trafficVehicles: MinimapVehiclePoint[];
  /** PHASE 5-C1: 追跡中の警察パトカー（赤青点滅マーカー表示用・ゼロアロケーション） */
  policeCount: number;
  policeVehicles: MinimapVehiclePoint[];
  wantedLevel: number;
  coinCount: number;
  coins: MinimapCoinPoint[];
  /** PHASE 5-F2: フォトジェニック景観スポット＆自律散歩犬マーカー（ゼロアロケーション） */
  scenicSpotCount: number;
  scenicSpots: MinimapScenicPin[];
  dogCount: number;
  dogs: MinimapDogDot[];
  timeAttackActive: boolean;
  targetGate: MinimapGateTarget;
  /** PHASE 5-LOOP1: 進行中ミッションの目的地ピン（ゼロアロケーション参照渡し） */
  missionTarget: MinimapMissionTarget;
  /** PHASE 5-G3a: 西側新都心エリアの実測主要建物輪郭（参照渡し・ゼロアロケーション） */
  westNewTownBuildings: readonly WestNewTownMinimapRect[];
  /** PHASE 5-G3b: 東側日本商店街エリアの実測主要建物・塀輪郭（参照渡し・ゼロアロケーション） */
  eastJapanStreetBuildings: readonly EastJapanStreetMinimapRect[];
  /** PHASE 5-CITY2: コンビニ＆日本寺院ランドマーク輪郭（参照渡し・ゼロアロケーション） */
  japaneseLandmarkBuildings: readonly JapaneseLandmarkMinimapRect[];
  /** PHASE 5-HOME1: 主人公の自宅＆マイガレージ輪郭＆アイコン（参照渡し・ゼロアロケーション） */
  homeRect: HomeMinimapRect | null;
  /** PHASE 6-TRAIN1a: 現在エリア・中央駅＆竹芝駅マーカー・竹芝建物輪郭 */
  activeArea: WorldAreaId;
  cityStationRect: TrainStationMinimapRect | null;
  takeshibaStationRect: TrainStationMinimapRect | null;
  takeshibaBuildings: readonly TakeshibaBuildingRect[];
}

export interface MinimapProps {
  getSnapshot: (out: MinimapSnapshot) => void;
  /** PHASE 6-MAP1: 詳細全体マップで設定した目的地ピン */
  destinationPin?: MapDestinationPin | null;
  /** PHASE 6-MAP1: ミニマップタップ時に詳細全体マップを開くハンドラ */
  onOpenFullMap?: () => void;
}

const MINIMAP_SIZE_PX = 140;
const MINIMAP_HALF_PX = MINIMAP_SIZE_PX * 0.5;
const RADAR_RANGE_FOOT_METERS = 92;
const RADAR_RANGE_DRIVE_METERS = 148;
const FRAME_INTERVAL_MS = 33; // ~30fps 更新で描画負荷を極小化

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

export function createEmptyMinimapSnapshot(): MinimapSnapshot {
  const drivableVehicles: MinimapVehiclePoint[] = [];
  for (let i = 0; i < 16; i += 1) {
    drivableVehicles.push({ id: '', x: 0, z: 0, yaw: 0, isActive: false });
  }
  const trafficVehicles: MinimapVehiclePoint[] = [];
  for (let i = 0; i < 12; i += 1) {
    trafficVehicles.push({ id: '', x: 0, z: 0, yaw: 0, isActive: false });
  }
  const policeVehicles: MinimapVehiclePoint[] = [];
  for (let i = 0; i < 4; i += 1) {
    policeVehicles.push({ id: '', x: 0, z: 0, yaw: 0, isActive: false });
  }
  const coins: MinimapCoinPoint[] = [];
  for (let i = 0; i < 48; i += 1) {
    coins.push({ x: 0, z: 0 });
  }
  const scenicSpots: MinimapScenicPin[] = [];
  for (let i = 0; i < 12; i += 1) {
    scenicSpots.push({ x: 0, z: 0, discovered: false });
  }
  const dogs: MinimapDogDot[] = [];
  for (let i = 0; i < 6; i += 1) {
    dogs.push({ x: 0, z: 0 });
  }
  return {
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    cameraYaw: 0,
    isDriving: false,
    drivableCount: 0,
    drivableVehicles,
    trafficCount: 0,
    trafficVehicles,
    policeCount: 0,
    policeVehicles,
    wantedLevel: 0,
    coinCount: 0,
    coins,
    scenicSpotCount: 0,
    scenicSpots,
    dogCount: 0,
    dogs,
    timeAttackActive: false,
    targetGate: { active: false, x: 0, z: 0, kind: 'start' },
    missionTarget: { active: false, x: 0, z: 0, kind: 'delivery' },
    westNewTownBuildings: [],
    eastJapanStreetBuildings: [],
    japaneseLandmarkBuildings: [],
    homeRect: null,
    activeArea: 'city',
    cityStationRect: null,
    takeshibaStationRect: null,
    takeshibaBuildings: [],
  };
}

/**
 * 3-C / 4-A / 5-G3a / 5-G3b: 画面右上の軽量 2D Canvas レーダーミニマップ。
 * - 3D カメラの追加レンダリング（マルチパス描画）を一切行わず、2D 図形のみで描画。
 * - 既存360mマップ（外周道路ループ・都市公園・駅前ロータリー広場）、
 *   西側新都心エリア、および東側日本商店街エリア（接続道路・商店街通り・実測建物輪郭）へ自動同期。
 * - 徒歩時 92m / 運転時 148m にスムーズズーム切替し、高速走行時も先のカーブを確認可能。
 */
export function Minimap({
  getSnapshot,
  destinationPin = null,
  onOpenFullMap,
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const getSnapshotRef = useRef(getSnapshot);
  getSnapshotRef.current = getSnapshot;
  const destinationPinRef = useRef<MapDestinationPin | null>(destinationPin);
  destinationPinRef.current = destinationPin;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(MINIMAP_SIZE_PX * dpr);
    canvas.height = Math.round(MINIMAP_SIZE_PX * dpr);

    const snapshot = createEmptyMinimapSnapshot();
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

    let currentRangeMeters = RADAR_RANGE_FOOT_METERS;
    let rafId = 0;
    let lastDrawTime = 0;

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (now - lastDrawTime < FRAME_INTERVAL_MS) return;
      lastDrawTime = now;

      getSnapshotRef.current(snapshot);

      const targetRange = snapshot.isDriving
        ? RADAR_RANGE_DRIVE_METERS
        : RADAR_RANGE_FOOT_METERS;
      currentRangeMeters += (targetRange - currentRangeMeters) * 0.14;
      const scale = (MINIMAP_HALF_PX - 6) / currentRangeMeters;

      const cx = MINIMAP_HALF_PX;
      const cy = MINIMAP_HALF_PX;
      const px = snapshot.playerX;
      const pz = snapshot.playerZ;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, MINIMAP_SIZE_PX, MINIMAP_SIZE_PX);

      // 円形クリッピングマスク
      ctx.beginPath();
      ctx.arc(cx, cy, MINIMAP_HALF_PX - 2, 0, Math.PI * 2);
      ctx.clip();

      // 背景（ワールド外周外）
      ctx.fillStyle = '#090f1c';
      ctx.fillRect(0, 0, MINIMAP_SIZE_PX, MINIMAP_SIZE_PX);

      // ワールド座標 -> ミニマップ 2D 座標（北上: -Z が上, +X が右）
      const toX = (wx: number) => cx + (wx - px) * scale;
      const toY = (wz: number) => cy + (wz - pz) * scale;

      const drawStationIcon = (
        rect: TrainStationMinimapRect,
        clampToEdge: boolean,
      ) => {
        // 駅舎フットプリント
        const sx = toX(rect.minX);
        const sy = toY(rect.minZ);
        const sw = (rect.maxX - rect.minX) * scale;
        const sh = (rect.maxZ - rect.minZ) * scale;
        ctx.fillStyle = 'rgba(14, 165, 233, 0.34)';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(sx, sy, sw, sh);

        // 駅入口「駅」バッジ（レーダー外でも方向を案内可能）
        let bx = toX(rect.entranceX);
        let by = toY(rect.entranceZ);
        const dx = bx - cx;
        const dy = by - cy;
        const dist = Math.hypot(dx, dy);
        const maxR = MINIMAP_HALF_PX - 11;
        if (dist > maxR) {
          if (!clampToEdge) return;
          bx = cx + (dx / dist) * maxR;
          by = cy + (dy / dist) * maxR;
        }
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, 7.2, 0, Math.PI * 2);
        ctx.fillStyle = '#0284c7';
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 8.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('駅', bx, by + 0.5);
        ctx.restore();
      };

      if (snapshot.activeArea === 'island') {
        // PHASE 6-ISLAND1a: しおかぜじま専用ミニマップ
        ctx.fillStyle = '#0c4f73';
        ctx.fillRect(0, 0, MINIMAP_SIZE_PX, MINIMAP_SIZE_PX);

        // 浅瀬グロウ
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < ISLAND_OUTLINE_POLYGON.length; i += 1) {
          const p = ISLAND_OUTLINE_POLYGON[i];
          const sx = toX(p.x * 1.12);
          const sy = toY(p.z * 1.12);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(20, 184, 166, 0.34)';
        ctx.fill();

        // 島本体（白砂）
        ctx.beginPath();
        for (let i = 0; i < ISLAND_OUTLINE_POLYGON.length; i += 1) {
          const p = ISLAND_OUTLINE_POLYGON[i];
          const sx = toX(p.x);
          const sy = toY(p.z);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = '#e7dcc3';
        ctx.fill();
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // 緑地・森
        ctx.beginPath();
        for (let i = 0; i < ISLAND_OUTLINE_POLYGON.length; i += 1) {
          const p = ISLAND_OUTLINE_POLYGON[i];
          const sx = toX(p.x * 0.78);
          const sy = toY(p.z * 0.72 - 4);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = '#2d7a47';
        ctx.fill();
        ctx.restore();

        // 散策路
        ctx.save();
        ctx.strokeStyle = '#d6c5a3';
        ctx.lineWidth = Math.max(1.5, 1.8 * scale);
        ctx.lineCap = 'round';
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

        // 桟橋＆停泊中の海賊船
        ctx.fillStyle = '#9a6b44';
        ctx.fillRect(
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

        // 施設
        for (let i = 0; i < ISLAND_BUILDING_COLLIDERS.length; i += 1) {
          const b = ISLAND_BUILDING_COLLIDERS[i];
          ctx.fillStyle =
            b.kind === 'lighthouse'
              ? '#dc2626'
              : b.kind === 'info_center'
                ? '#0284c7'
                : '#78350f';
          ctx.fillRect(
            toX(b.minX),
            toY(b.minZ),
            (b.maxX - b.minX) * scale,
            (b.maxZ - b.minZ) * scale,
          );
        }

        // ミニバッジ（船・灯・宝）
        const islandBadges: ReadonlyArray<{ x: number; z: number; ch: string; bg: string }> = [
          { x: -34, z: 48, ch: '船', bg: '#0d9488' },
          { x: ISLAND_LIGHTHOUSE_POS.x, z: ISLAND_LIGHTHOUSE_POS.z, ch: '灯', bg: '#dc2626' },
          { x: 44.5, z: 2.0, ch: '宝', bg: '#b45309' },
        ];
        for (let i = 0; i < islandBadges.length; i += 1) {
          const mb = islandBadges[i];
          const mx = toX(mb.x);
          const my = toY(mb.z);
          if (Math.hypot(mx - cx, my - cy) > MINIMAP_HALF_PX - 9) continue;
          ctx.save();
          ctx.beginPath();
          ctx.arc(mx, my, 5.6, 0, Math.PI * 2);
          ctx.fillStyle = mb.bg;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.0;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 7.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(mb.ch, mx, my + 0.5);
          ctx.restore();
        }
      } else if (snapshot.activeArea === 'takeshiba') {
        // PHASE 6-BAYSIDE1: 竹芝ベイサイド専用ミニマップ（東京湾・ウッドデッキ・桟橋・遊覧船・観覧車・水族館・飲食店・お土産・竹芝駅）
        ctx.fillStyle = '#0c3b66';
        ctx.fillRect(0, 0, MINIMAP_SIZE_PX, MINIMAP_SIZE_PX);

        // 海面のきらめき波ライン
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
        ctx.lineWidth = 1.0;
        for (let wz = -90; wz <= 60; wz += 22) {
          const sx = toX(-95);
          const sy = toY(wz);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(toX(120), sy);
          ctx.stroke();
        }

        // 陸地舗装ベース
        ctx.fillStyle = '#25374e';
        ctx.fillRect(
          toX(TAKESHIBA_LAND_RECT.minX),
          toY(TAKESHIBA_LAND_RECT.minZ),
          (TAKESHIBA_LAND_RECT.maxX - TAKESHIBA_LAND_RECT.minX) * scale,
          (TAKESHIBA_LAND_RECT.maxZ - TAKESHIBA_LAND_RECT.minZ) * scale,
        );

        // 海辺の緑地帯
        ctx.fillStyle = '#1f6f4a';
        for (let i = 0; i < TAKESHIBA_GREEN_PATCHES.length; i += 1) {
          const g = TAKESHIBA_GREEN_PATCHES[i];
          ctx.fillRect(
            toX(g.minX),
            toY(g.minZ),
            (g.maxX - g.minX) * scale,
            (g.maxZ - g.minZ) * scale,
          );
        }

        // 中央プロムナード＆駅前広場
        ctx.fillStyle = '#475c77';
        for (const r of [TAKESHIBA_MAIN_BOULEVARD_RECT, TAKESHIBA_STATION_PLAZA_RECT]) {
          ctx.fillRect(
            toX(r.minX),
            toY(r.minZ),
            (r.maxX - r.minX) * scale,
            (r.maxZ - r.minZ) * scale,
          );
        }

        // ウッドデッキ＆船着き場桟橋
        ctx.fillStyle = '#9a6b44';
        for (let i = 0; i < TAKESHIBA_BOARDWALK_RECTS.length; i += 1) {
          const r = TAKESHIBA_BOARDWALK_RECTS[i];
          ctx.fillRect(
            toX(r.minX),
            toY(r.minZ),
            (r.maxX - r.minX) * scale,
            (r.maxZ - r.minZ) * scale,
          );
        }
        ctx.fillStyle = '#b07b4f';
        ctx.fillRect(
          toX(TAKESHIBA_PIER_RECT.minX),
          toY(TAKESHIBA_PIER_RECT.minZ),
          (TAKESHIBA_PIER_RECT.maxX - TAKESHIBA_PIER_RECT.minX) * scale,
          (TAKESHIBA_PIER_RECT.maxZ - TAKESHIBA_PIER_RECT.minZ) * scale,
        );
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(
          toX(TAKESHIBA_PIER_RECT.minX),
          toY(TAKESHIBA_PIER_RECT.minZ),
          (TAKESHIBA_PIER_RECT.maxX - TAKESHIBA_PIER_RECT.minX) * scale,
          (TAKESHIBA_PIER_RECT.maxZ - TAKESHIBA_PIER_RECT.minZ) * scale,
        );

        // 係留中の遊覧船・フェリー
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
          ctx.lineWidth = 0.9;
          ctx.strokeRect(
            (-bt.beam * 0.5) * scale,
            (-bt.length * 0.5) * scale,
            bt.beam * scale,
            bt.length * scale,
          );
          ctx.restore();
        }

        // 各施設シルエット（種類ごとに分かりやすく色分け）
        const tBldgs = snapshot.takeshibaBuildings;
        for (let i = 0; i < tBldgs.length; i += 1) {
          const b = tBldgs[i];
          const bx = toX(b.minX);
          const by = toY(b.minZ);
          const bw = (b.maxX - b.minX) * scale;
          const bh = (b.maxZ - b.minZ) * scale;
          let fill = '#64748b';
          let stroke = 'rgba(226, 232, 240, 0.55)';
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
          ctx.lineWidth = 1.0;
          ctx.strokeRect(bx, by, bw, bh);
        }

        // 大観覧車の円形アイコン（ひと目で位置が分かる）
        const fwX = toX(TAKESHIBA_FERRIS_WHEEL_SPEC.centerX);
        const fwY = toY(TAKESHIBA_FERRIS_WHEEL_SPEC.centerZ);
        const fwR = Math.max(4.5, 7.5 * scale);
        ctx.save();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(fwX, fwY, fwR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(fwX, fwY, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 主要施設のミニバッジ（水・買・食・船）
        const miniBadges: ReadonlyArray<{
          x: number;
          z: number;
          ch: string;
          bg: string;
        }> = [
          { x: -44, z: -5, ch: '水', bg: '#0284c7' },
          { x: -44, z: 35.5, ch: '買', bg: '#db2777' },
          { x: 45, z: 26, ch: '食', bg: '#ea580c' },
          { x: -7, z: -54, ch: '船', bg: '#0d9488' },
        ];
        for (let i = 0; i < miniBadges.length; i += 1) {
          const mb = miniBadges[i];
          const mx = toX(mb.x);
          const my = toY(mb.z);
          if (Math.hypot(mx - cx, my - cy) > MINIMAP_HALF_PX - 9) continue;
          ctx.save();
          ctx.beginPath();
          ctx.arc(mx, my, 5.6, 0, Math.PI * 2);
          ctx.fillStyle = mb.bg;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.0;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 7.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(mb.ch, mx, my + 0.5);
          ctx.restore();
        }

        // 帰還用竹芝駅（常にレーダー端まで案内表示）
        if (snapshot.takeshibaStationRect) {
          drawStationIcon(snapshot.takeshibaStationRect, true);
        }
      } else {
      // 1. 拡張マップ全体 (既存 360m × 360m)
      const worldLeft = toX(-worldHalf);
      const worldTop = toY(-worldHalf);
      const worldSpan = worldHalf * 2 * scale;
      ctx.fillStyle = '#131d2f';
      ctx.fillRect(worldLeft, worldTop, worldSpan, worldSpan);

      // 1.5. PHASE 5-G3a: 西側「新都心・商業エリア」ベース領域 (X∈[-724, -166], Z∈[-81, +153])
      const wntLeft = toX(wnt.minX);
      const wntTop = toY(wnt.minZ);
      const wntW = (wnt.maxX - wnt.minX) * scale;
      const wntH = (wnt.maxZ - wnt.minZ) * scale;
      ctx.fillStyle = '#162235';
      ctx.fillRect(wntLeft, wntTop, wntW, wntH);

      // 1.6. PHASE 5-G3b: 東側「日本商店街エリア」ベース領域 (X∈[+157, +235], Z∈[-91, +50])
      const ejsLeft = toX(ejs.frontageCenterX - ejs.frontageHalfWidth);
      const ejsTop = toY(ejs.minZ);
      const ejsW = (ejs.maxX + 4 - (ejs.frontageCenterX - ejs.frontageHalfWidth)) * scale;
      const ejsH = (ejs.maxZ - ejs.minZ) * scale;
      ctx.fillStyle = '#1d2230';
      ctx.fillRect(ejsLeft, ejsTop, ejsW, ejsH);

      // 2. 内側コア市街地ブロック (160m × 160m)
      const innerLeft = toX(-innerHalf);
      const innerTop = toY(-innerHalf);
      const innerSpan = innerHalf * 2 * scale;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(innerLeft, innerTop, innerSpan, innerSpan);

      // 3. 都市公園エリア（さくら中央公園: 緑の芝生＋遊歩道＋中央噴水）
      const parkX = toX(parkB.minX);
      const parkY = toY(parkB.minZ);
      const parkW = (parkB.maxX - parkB.minX) * scale;
      const parkH = (parkB.maxZ - parkB.minZ) * scale;
      ctx.fillStyle = '#166534';
      ctx.fillRect(parkX, parkY, parkW, parkH);
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(parkX, parkY, parkW, parkH);
      // 公園内十字遊歩道＆中央噴水
      const parkCx = toX((parkB.minX + parkB.maxX) * 0.5);
      const parkCy = toY((parkB.minZ + parkB.maxZ) * 0.5);
      ctx.strokeStyle = 'rgba(214, 211, 209, 0.65)';
      ctx.lineWidth = Math.max(1.2, 3.0 * scale);
      ctx.beginPath();
      ctx.moveTo(parkX, parkCy);
      ctx.lineTo(parkX + parkW, parkCy);
      ctx.moveTo(parkCx, parkY);
      ctx.lineTo(parkCx, parkY + parkH);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(parkCx, parkCy, Math.max(1.6, 2.8 * scale), 0, Math.PI * 2);
      ctx.fill();

      // 4. 駅前ロータリー広場（舗装エプロン）
      ctx.fillStyle = '#3b4759';
      ctx.fillRect(
        toX(plazaB.minX),
        toY(plazaB.minZ),
        (plazaB.maxX - plazaB.minX) * scale,
        (plazaB.maxZ - plazaB.minZ) * scale,
      );

      // 5. 内側歩道帯（±10m）
      ctx.fillStyle = '#475569';
      ctx.fillRect(toX(-swOuter), innerTop, swOuter * 2 * scale, innerSpan);
      ctx.fillRect(innerLeft, toY(-swOuter), innerSpan, swOuter * 2 * scale);

      // 6. 外周道路ループ（直線＋R=42mコーナー、幅16m）
      const ringLeft = toX(-ringSpan);
      const ringTop = toY(-ringSpan);
      const ringSize = ringSpan * 2 * scale;
      const ringRad = ringCornerR * scale;
      strokeRoundedRectPath(ctx, ringLeft, ringTop, ringSize, ringSize, ringRad);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(3.5, ringHalfW * 2 * scale);
      ctx.stroke();

      // 7. 十字幹線車道（外周ループ ±134m まで延長接続）
      const armSpan = ringSpan * 2 * scale;
      ctx.fillStyle = '#334155';
      ctx.fillRect(toX(-roadHalf), ringTop, roadHalf * 2 * scale, armSpan);
      ctx.fillRect(ringLeft, toY(-roadHalf), armSpan, roadHalf * 2 * scale);

      // 7.5. PHASE 5-G3a: 西側新都心 接続道路＋東西メイン大通り＋南北交差ストリート
      ctx.fillStyle = '#334155';
      // 接続道路 (-166 .. -134, Z=0, 幅15m) + 新都心メイン大通り (-724 .. -166, Z=0, 幅15m)
      ctx.fillRect(
        toX(wnt.minX),
        toY(-wnt.avenueHalfWidth),
        (-ringSpan - wnt.minX) * scale,
        wnt.avenueHalfWidth * 2 * scale,
      );
      // 新都心の主要南北交差ストリート (幅15m)
      const crossW = wnt.avenueHalfWidth * 2 * scale;
      const crossH = (wnt.maxZ - wnt.minZ) * scale;
      for (let i = 0; i < wnt.crossStreetXs.length; i += 1) {
        const sx = wnt.crossStreetXs[i];
        ctx.fillRect(toX(sx - wnt.avenueHalfWidth), wntTop, crossW, crossH);
      }

      // 7.6. PHASE 5-G3a: 西側新都心の主要建物輪郭（実測 AABB）
      const wntBuildings = snapshot.westNewTownBuildings;
      if (wntBuildings.length > 0) {
        ctx.lineWidth = 0.75;
        for (let i = 0; i < wntBuildings.length; i += 1) {
          const b = wntBuildings[i];
          const bx = toX(b.minX);
          const by = toY(b.minZ);
          const bw = (b.maxX - b.minX) * scale;
          const bh = (b.maxZ - b.minZ) * scale;
          if (
            bx + bw < -4 ||
            bx > MINIMAP_SIZE_PX + 4 ||
            by + bh < -4 ||
            by > MINIMAP_SIZE_PX + 4
          ) {
            continue;
          }
          // 高層ビルほどやや明るいスレートブルーで立体感を演出
          ctx.fillStyle = b.height >= 20 ? '#475569' : b.height >= 12 ? '#334155' : '#293548';
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.strokeRect(bx, by, bw, bh);
        }
      }

      // 7.7. PHASE 5-G3b: 東側日本商店街 接続道路＋西側連絡通り＋商店街メイン通り＋南北横通り
      ctx.fillStyle = '#334155';
      // 接続道路 (+134 .. +194, Z=0, 幅8.4m)
      ctx.fillRect(
        toX(ringSpan),
        toY(-ejs.connectorHalfWidth),
        (ejs.mainStreetCenterX + ejs.mainStreetHalfWidth - ringSpan) * scale,
        ejs.connectorHalfWidth * 2 * scale,
      );
      // 西側連絡通り (X=+161.5, Z=-80.5..+31.8)
      const ejsRoadMinZ = ejs.northCrossZ - ejs.northCrossHalfWidth;
      const ejsRoadMaxZ = ejs.southCrossZ + ejs.southCrossHalfWidth;
      ctx.fillRect(
        toX(ejs.frontageCenterX - ejs.frontageHalfWidth),
        toY(ejsRoadMinZ),
        ejs.frontageHalfWidth * 2 * scale,
        (ejsRoadMaxZ - ejsRoadMinZ) * scale,
      );
      // 商店街メイン通り (X=+192.33, 幅約6m, Z=-80.5..+31.8)
      ctx.fillRect(
        toX(ejs.mainStreetCenterX - ejs.mainStreetHalfWidth),
        toY(ejsRoadMinZ),
        ejs.mainStreetHalfWidth * 2 * scale,
        (ejsRoadMaxZ - ejsRoadMinZ) * scale,
      );
      // 北横通り＆南横通り (X=+161.5..+220)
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

      // 7.8. PHASE 5-G3b: 東側日本商店街の実測建物＆塀輪郭
      const ejsBuildings = snapshot.eastJapanStreetBuildings;
      if (ejsBuildings.length > 0) {
        ctx.lineWidth = 0.75;
        for (let i = 0; i < ejsBuildings.length; i += 1) {
          const b = ejsBuildings[i];
          const bx = toX(b.minX);
          const by = toY(b.minZ);
          const bw = (b.maxX - b.minX) * scale;
          const bh = (b.maxZ - b.minZ) * scale;
          if (
            bx + bw < -4 ||
            bx > MINIMAP_SIZE_PX + 4 ||
            by + bh < -4 ||
            by > MINIMAP_SIZE_PX + 4
          ) {
            continue;
          }
          if (b.isWallOnly) {
            ctx.fillStyle = '#3f3f46';
            ctx.fillRect(bx, by, bw, bh);
          } else {
            // 商店街の温かみあるブラウン／スレートトーンで西側新都心と区別
            ctx.fillStyle = b.height >= 12 ? '#574c45' : b.height >= 7 ? '#473f3a' : '#3a3430';
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
            ctx.strokeRect(bx, by, bw, bh);
          }
        }
      }

      // 7.9. PHASE 5-CITY2: コンビニ＆日本寺院ランドマーク輪郭
      const landmarkBuildings = snapshot.japaneseLandmarkBuildings;
      if (landmarkBuildings.length > 0) {
        ctx.lineWidth = 0.85;
        for (let i = 0; i < landmarkBuildings.length; i += 1) {
          const b = landmarkBuildings[i];
          const bx = toX(b.minX);
          const by = toY(b.minZ);
          const bw = (b.maxX - b.minX) * scale;
          const bh = (b.maxZ - b.minZ) * scale;
          if (
            bx + bw < -4 ||
            bx > MINIMAP_SIZE_PX + 4 ||
            by + bh < -4 ||
            by > MINIMAP_SIZE_PX + 4
          ) {
            continue;
          }
          if (b.kind === 'konbini') {
            ctx.fillStyle = '#0f766e';
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = 'rgba(94, 234, 212, 0.78)';
            ctx.strokeRect(bx, by, bw, bh);
          } else {
            ctx.fillStyle = '#7f1d1d';
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = 'rgba(252, 165, 165, 0.78)';
            ctx.strokeRect(bx, by, bw, bh);
          }
        }
      }

      // 7.10. PHASE 5-HOME1: 主人公の自宅＆マイガレージ輪郭＋🏠アイコン（遠方時は外縁方向ピン）
      const hr = snapshot.homeRect;
      if (hr) {
        const hx = toX(hr.minX);
        const hy = toY(hr.minZ);
        const hw = (hr.maxX - hr.minX) * scale;
        const hh = (hr.maxZ - hr.minZ) * scale;
        if (
          hx + hw >= -6 &&
          hx <= MINIMAP_SIZE_PX + 6 &&
          hy + hh >= -6 &&
          hy <= MINIMAP_SIZE_PX + 6
        ) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.42)';
          ctx.fillRect(hx, hy, hw, hh);
          ctx.strokeStyle = '#fcd34d';
          ctx.lineWidth = 1.25;
          ctx.strokeRect(hx, hy, hw, hh);
          // ガレージ側をティール系アクセントで区画表示
          const gx = toX(hr.garageMinX);
          const gy = toY(hr.garageMinZ);
          const gw = (hr.garageMaxX - hr.garageMinX) * scale;
          const gh = (hr.garageMaxZ - hr.garageMinZ) * scale;
          ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.fillRect(gx, gy, gw, gh);
        }

        let ix = toX(hr.iconX);
        let iy = toY(hr.iconZ);
        const idx = ix - cx;
        const idy = iy - cy;
        const idist = Math.hypot(idx, idy);
        const clampR = MINIMAP_HALF_PX - 11;
        if (idist > clampR && idist > 1e-4) {
          ix = cx + (idx / idist) * clampR;
          iy = cy + (idy / idist) * clampR;
        }
        ctx.save();
        ctx.translate(ix, iy);
        ctx.beginPath();
        ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(120, 53, 15, 0.92)';
        ctx.fill();
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        // ベクター家シルエット（高DPI鮮明・絵文字フォント依存なし）
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.moveTo(0, -4.4);
        ctx.lineTo(4.4, -0.4);
        ctx.lineTo(3.0, -0.4);
        ctx.lineTo(3.0, 3.8);
        ctx.lineTo(-3.0, 3.8);
        ctx.lineTo(-3.0, -0.4);
        ctx.lineTo(-4.4, -0.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 8. 駅前ロータリー環状車道＋中央緑地島
      const rotX = toX(rotC.x);
      const rotY = toY(rotC.z);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(rotX, rotY, rotOutR * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#166534';
      ctx.beginPath();
      ctx.arc(rotX, rotY, rotInR * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // 9. 中央線（外周ループ＋幹線道路＋西側新都心＆東側日本商店街接続破線）
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.36)';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([3, 3]);
      strokeRoundedRectPath(ctx, ringLeft, ringTop, ringSize, ringSize, ringRad);
      ctx.stroke();
      ctx.beginPath();
      // 南北中央線
      ctx.moveTo(toX(0), toY(-ringSpan));
      ctx.lineTo(toX(0), toY(-swOuter));
      ctx.moveTo(toX(0), toY(swOuter));
      ctx.lineTo(toX(0), toY(rotC.z - rotOutR));
      // 東西中央線（西側新都心メイン大通り〜東側日本商店街入口まで一直線に延伸）
      ctx.moveTo(toX(wnt.minX + 4), toY(0));
      ctx.lineTo(toX(-swOuter), toY(0));
      ctx.moveTo(toX(swOuter), toY(0));
      ctx.lineTo(toX(ejs.mainStreetCenterX), toY(0));
      ctx.stroke();
      ctx.setLineDash([]);

      // 10. 中央交差点4方向横断歩道マーカー（±8.4m）
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(toX(-roadHalf + 0.6), toY(-8.4));
      ctx.lineTo(toX(roadHalf - 0.6), toY(-8.4));
      ctx.moveTo(toX(-roadHalf + 0.6), toY(8.4));
      ctx.lineTo(toX(roadHalf - 0.6), toY(8.4));
      ctx.moveTo(toX(-8.4), toY(-roadHalf + 0.6));
      ctx.lineTo(toX(-8.4), toY(roadHalf - 0.6));
      ctx.moveTo(toX(8.4), toY(-roadHalf + 0.6));
      ctx.lineTo(toX(8.4), toY(roadHalf - 0.6));
      ctx.stroke();

      // 拡張マップ・西側新都心・東側日本商店街外周枠線
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(worldLeft, worldTop, worldSpan, worldSpan);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.36)';
      ctx.strokeRect(wntLeft, wntTop, wntW, wntH);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.4)';
      ctx.strokeRect(ejsLeft, ejsTop, ejsW, ejsH);

      // 5.5. 4-B: 通常時は近くの未取得ゴールドコインを小さな点で描画
      if (!snapshot.timeAttackActive && snapshot.coinCount > 0) {
        const coinVisRadSq = (MINIMAP_HALF_PX - 4) * (MINIMAP_HALF_PX - 4);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.9)';
        ctx.lineWidth = 0.85;
        for (let i = 0; i < snapshot.coinCount; i += 1) {
          const c = snapshot.coins[i];
          const mx = toX(c.x);
          const my = toY(c.z);
          const dx = mx - cx;
          const dy = my - cy;
          if (dx * dx + dy * dy > coinVisRadSq) continue;
          ctx.beginPath();
          ctx.arc(mx, my, 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 5.6. 4-B: タイムアタック目標ゲート（通常時は START ゲートを緑で表示、タイムアタック中は次ゲートをパルス強調）
      if (snapshot.targetGate.active) {
        const tg = snapshot.targetGate;
        let gx = toX(tg.x);
        let gy = toY(tg.z);
        const dx = gx - cx;
        const dy = gy - cy;
        const dist = Math.hypot(dx, dy);
        const gateClampR = MINIMAP_HALF_PX - 9;
        const isClamped = dist > gateClampR;
        if (isClamped && dist > 1e-4) {
          gx = cx + (dx / dist) * gateClampR;
          gy = cy + (dy / dist) * gateClampR;
        }

        const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
        const isGoal = tg.kind === 'goal';
        const isStart = tg.kind === 'start';
        const isBuoy = tg.kind === 'kuroshio_buoy';
        const mainColor = isBuoy
          ? '#f43f5e'
          : isGoal
            ? '#fbbf24'
            : isStart
              ? '#34d399'
              : '#38bdf8';
        const haloColor = isBuoy
          ? 'rgba(251, 191, 36, 0.58)'
          : isGoal
            ? 'rgba(251, 191, 36, 0.45)'
            : isStart
              ? 'rgba(52, 211, 153, 0.35)'
              : 'rgba(56, 189, 248, 0.45)';

        ctx.save();
        ctx.translate(gx, gy);
        if (isClamped) {
          // レーダー外にある場合は端へ方向三角形マーカーを表示
          const dirAngle = Math.atan2(dy, dx);
          ctx.rotate(dirAngle);
          ctx.beginPath();
          ctx.moveTo(6.2, 0);
          ctx.lineTo(-3.6, -4.4);
          ctx.lineTo(-1.8, 0);
          ctx.lineTo(-3.6, 4.4);
          ctx.closePath();
          ctx.fillStyle = mainColor;
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          // レーダー内にある場合は脈動ハロー＋二重リング
          const haloR = (snapshot.timeAttackActive ? 7.2 : 5.6) + pulse * 2.4;
          ctx.beginPath();
          ctx.arc(0, 0, haloR, 0, Math.PI * 2);
          ctx.strokeStyle = haloColor;
          ctx.lineWidth = 1.8;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(0, 0, snapshot.timeAttackActive ? 4.4 : 3.6, 0, Math.PI * 2);
          ctx.fillStyle = mainColor;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 5.7. PHASE 5-LOOP1: 進行中ミッションの目的地ピン（高視認色＋レーダー外時は外縁方向矢印）
      if (snapshot.missionTarget.active) {
        const mt = snapshot.missionTarget;
        let mx = toX(mt.x);
        let my = toY(mt.z);
        const dx = mx - cx;
        const dy = my - cy;
        const dist = Math.hypot(dx, dy);
        const clampR = MINIMAP_HALF_PX - 8.5;
        const isClamped = dist > clampR;
        if (isClamped && dist > 1e-4) {
          mx = cx + (dx / dist) * clampR;
          my = cy + (dy / dist) * clampR;
        }

        const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
        const mainColor =
          mt.kind === 'delivery'
            ? '#f97316'
            : mt.kind === 'bus_stop'
              ? '#10b981'
              : '#38bdf8';
        const haloColor =
          mt.kind === 'delivery'
            ? 'rgba(249, 115, 22, 0.55)'
            : mt.kind === 'bus_stop'
              ? 'rgba(16, 185, 129, 0.55)'
              : 'rgba(56, 189, 248, 0.55)';

        ctx.save();
        ctx.translate(mx, my);
        if (isClamped) {
          const dirAngle = Math.atan2(dy, dx);
          ctx.rotate(dirAngle);
          ctx.beginPath();
          ctx.moveTo(7.4, 0);
          ctx.lineTo(-4.0, -5.0);
          ctx.lineTo(-1.8, 0);
          ctx.lineTo(-4.0, 5.0);
          ctx.closePath();
          ctx.fillStyle = mainColor;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, 7.6 + pulse * 3.0, 0, Math.PI * 2);
          ctx.strokeStyle = haloColor;
          ctx.lineWidth = 2.0;
          ctx.stroke();

          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = mainColor;
          ctx.fillRect(-4.1, -4.1, 8.2, 8.2);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(-4.1, -4.1, 8.2, 8.2);
        }
        ctx.restore();
      }

      // 6. AI 交通車両（オレンジの向き付き矩形）
      for (let i = 0; i < snapshot.trafficCount; i += 1) {
        const tv = snapshot.trafficVehicles[i];
        const mx = toX(tv.x);
        const my = toY(tv.z);
        const dx = mx - cx;
        const dy = my - cy;
        if (dx * dx + dy * dy > (MINIMAP_HALF_PX + 6) * (MINIMAP_HALF_PX + 6)) {
          continue;
        }
        const angle = Math.atan2(Math.cos(tv.yaw), Math.sin(tv.yaw));
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(angle);
        ctx.fillStyle = '#fb923c';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.lineWidth = 1;
        ctx.fillRect(-3.6, -2.1, 7.2, 4.2);
        ctx.strokeRect(-3.6, -2.1, 7.2, 4.2);
        ctx.restore();
      }

      // 7. 運転可能車両6台（シアン／ゴールド／バイオレット／ピンク／自転車ミントの強調アイコン・発火/残骸状態も区別表示・レーダー外でも端に表示）
      const clampRadius = MINIMAP_HALF_PX - 9;
      for (let i = 0; i < snapshot.drivableCount; i += 1) {
        const dv = snapshot.drivableVehicles[i];
        if (dv.isActive) continue; // 乗車中の自車はプレイヤー矢印で表現

        let mx = toX(dv.x);
        let my = toY(dv.z);
        const dx = mx - cx;
        const dy = my - cy;
        const dist = Math.hypot(dx, dy);
        const isClamped = dist > clampRadius;
        if (isClamped && dist > 1e-4) {
          mx = cx + (dx / dist) * clampRadius;
          my = cy + (dy / dist) * clampRadius;
        }

        const isSupercar = dv.id.includes('furai') || dv.id.includes('mazda');
        const isSports = dv.id.includes('porsche');
        const isBicycle = dv.id.includes('bicycle');
        const isBike = !isBicycle && (dv.id.includes('bike') || dv.id.includes('harley'));
        const baseFill = isBicycle
          ? '#2dd4bf'
          : isBike
            ? '#f472b6'
            : isSupercar
              ? '#c084fc'
              : isSports
                ? '#facc15'
                : '#38bdf8';
        const fill = dv.isWrecked
          ? '#475569'
          : dv.isBurning
            ? '#f97316'
            : baseFill;

        ctx.save();
        ctx.translate(mx, my);
        if (dv.isBurning) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 0.016);
          ctx.beginPath();
          ctx.arc(0, 0, 5.5 + pulse * 2.4, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        if (isClamped) {
          ctx.beginPath();
          ctx.arc(0, 0, isBicycle ? 3.0 : isBike ? 3.2 : 3.6, 0, Math.PI * 2);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = dv.isWrecked ? '#ef4444' : '#0f172a';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          const angle = Math.atan2(Math.cos(dv.yaw), Math.sin(dv.yaw));
          ctx.rotate(angle);
          ctx.fillStyle = fill;
          ctx.strokeStyle = dv.isWrecked ? '#94a3b8' : '#ffffff';
          ctx.lineWidth = 1.1;
          if (isBicycle) {
            ctx.fillRect(-3.4, -1.4, 6.8, 2.8);
            ctx.strokeRect(-3.4, -1.4, 6.8, 2.8);
          } else if (isBike) {
            ctx.fillRect(-3.8, -1.6, 7.6, 3.2);
            ctx.strokeRect(-3.8, -1.6, 7.6, 3.2);
          } else {
            ctx.fillRect(-4.6, -2.7, 9.2, 5.4);
            ctx.strokeRect(-4.6, -2.7, 9.2, 5.4);
          }
          if (dv.isWrecked) {
            ctx.rotate(-angle);
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(-2.6, -2.6);
            ctx.lineTo(2.6, 2.6);
            ctx.moveTo(2.6, -2.6);
            ctx.lineTo(-2.6, 2.6);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 7.2. PHASE 5-F2: フォトジェニック景観スポット（未発見=ピンクダイヤ、発見済=エメラルド小点）＆犬マーカー
      for (let i = 0; i < snapshot.scenicSpotCount; i += 1) {
        const sp = snapshot.scenicSpots[i];
        const mx = toX(sp.x);
        const my = toY(sp.z);
        const dSq = (mx - cx) * (mx - cx) + (my - cy) * (my - cy);
        if (dSq > (MINIMAP_HALF_PX - 5) * (MINIMAP_HALF_PX - 5)) continue;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.PI / 4);
        if (sp.discovered) {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
          ctx.fillRect(-2.1, -2.1, 4.2, 4.2);
        } else {
          ctx.fillStyle = '#f472b6';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.0;
          ctx.fillRect(-3.0, -3.0, 6.0, 6.0);
          ctx.strokeRect(-3.0, -3.0, 6.0, 6.0);
        }
        ctx.restore();
      }
      for (let i = 0; i < snapshot.dogCount; i += 1) {
        const dg = snapshot.dogs[i];
        const mx = toX(dg.x);
        const my = toY(dg.z);
        const dSq = (mx - cx) * (mx - cx) + (my - cy) * (my - cy);
        if (dSq > (MINIMAP_HALF_PX - 6) * (MINIMAP_HALF_PX - 6)) continue;
        ctx.beginPath();
        ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      // 7.5. PHASE 5-C1: 追跡パトカー（赤青交互点滅マーカー＋ハロー、レーダー外でも端へ赤青点滅ビーコン表示）
      if (snapshot.policeCount > 0) {
        const policeClampR = MINIMAP_HALF_PX - 8.5;
        const flashToggle = Math.floor(now / 190) % 2 === 0;
        const flashPulse = 0.5 + 0.5 * Math.sin(now * 0.018);

        for (let i = 0; i < snapshot.policeCount; i += 1) {
          const pv = snapshot.policeVehicles[i];
          const isRedPhase = i % 2 === 0 ? flashToggle : !flashToggle;
          const mainCol = isRedPhase ? '#ef4444' : '#3b82f6';
          const altCol = isRedPhase ? '#3b82f6' : '#ef4444';
          const haloCol = isRedPhase
            ? 'rgba(239, 68, 68, 0.55)'
            : 'rgba(59, 130, 246, 0.55)';

          let mx = toX(pv.x);
          let my = toY(pv.z);
          const dx = mx - cx;
          const dy = my - cy;
          const dist = Math.hypot(dx, dy);
          const isClamped = dist > policeClampR;
          if (isClamped && dist > 1e-4) {
            mx = cx + (dx / dist) * policeClampR;
            my = cy + (dy / dist) * policeClampR;
          }

          ctx.save();
          ctx.translate(mx, my);

          // 点滅ハローリング
          ctx.beginPath();
          ctx.arc(0, 0, (isClamped ? 5.6 : 6.8) + flashPulse * 2.4, 0, Math.PI * 2);
          ctx.strokeStyle = haloCol;
          ctx.lineWidth = 2.0;
          ctx.stroke();

          if (isClamped) {
            ctx.beginPath();
            ctx.arc(0, 0, 4.1, 0, Math.PI * 2);
            ctx.fillStyle = mainCol;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.3;
            ctx.stroke();
          } else {
            const angle = Math.atan2(Math.cos(pv.yaw), Math.sin(pv.yaw));
            ctx.rotate(angle);
            // 前半分・後半分で赤青を交互切替する視認性の高いパトカーマーカー
            ctx.fillStyle = mainCol;
            ctx.fillRect(-4.8, -2.9, 4.8, 5.8);
            ctx.fillStyle = altCol;
            ctx.fillRect(0, -2.9, 4.8, 5.8);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.25;
            ctx.strokeRect(-4.8, -2.9, 9.6, 5.8);
          }
          ctx.restore();
        }
      }

      // PHASE 6-TRAIN1a: 中央駅（竹芝線）マーカー（南外周道路の南側・案内表示）
      if (snapshot.cityStationRect) {
        drawStationIcon(snapshot.cityStationRect, true);
      }
      } // end if (snapshot.activeArea === 'takeshiba') else

      // PHASE 6-MAP1: ユーザー設定の目的地ピン（同一エリア時：レーダー内は脈動ピン、範囲外は外縁方向矢印）
      const destPin = destinationPinRef.current;
      if (destPin && destPin.area === snapshot.activeArea) {
        let dpx = toX(destPin.x);
        let dpy = toY(destPin.z);
        const ddx = dpx - cx;
        const ddy = dpy - cy;
        const dDist = Math.hypot(ddx, ddy);
        const pinClampR = MINIMAP_HALF_PX - 8.5;
        const isPinClamped = dDist > pinClampR;
        if (isPinClamped && dDist > 1e-4) {
          dpx = cx + (ddx / dDist) * pinClampR;
          dpy = cy + (ddy / dDist) * pinClampR;
        }
        const pinPulse = 0.5 + 0.5 * Math.sin(now * 0.011);

        ctx.save();
        ctx.translate(dpx, dpy);
        if (isPinClamped) {
          const dirAngle = Math.atan2(ddy, ddx);
          ctx.rotate(dirAngle);
          ctx.beginPath();
          ctx.moveTo(8.0, 0);
          ctx.lineTo(-4.4, -5.2);
          ctx.lineTo(-2.0, 0);
          ctx.lineTo(-4.4, 5.2);
          ctx.closePath();
          ctx.fillStyle = '#f43f5e';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, 6.8 + pinPulse * 3.0, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
          ctx.lineWidth = 1.9;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
          ctx.fillStyle = '#f43f5e';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 8. カメラ視線方向コーン（薄い扇形）
      const camAngle = Math.atan2(
        Math.cos(snapshot.cameraYaw),
        Math.sin(snapshot.cameraYaw),
      );
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 26, camAngle - 0.36, camAngle + 0.36);
      ctx.closePath();
      ctx.fillStyle = 'rgba(125, 211, 252, 0.14)';
      ctx.fill();
      ctx.restore();

      // 9. プレイヤー位置と向き（中央の方向矢印）
      const playerAngle = Math.atan2(
        Math.cos(snapshot.playerYaw),
        Math.sin(snapshot.playerYaw),
      );
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(playerAngle);
      ctx.beginPath();
      ctx.moveTo(7.5, 0); // 先端
      ctx.lineTo(-5.2, -4.6);
      ctx.lineTo(-2.6, 0);
      ctx.lineTo(-5.2, 4.6);
      ctx.closePath();
      ctx.fillStyle = snapshot.isDriving ? '#38bdf8' : '#22c55e';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // 内側レーダーリング
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, MINIMAP_HALF_PX * 0.52, 0, Math.PI * 2);
      ctx.stroke();

      // 手配中はレーダー外周に赤青点滅リングを表示
      if (snapshot.wantedLevel > 0) {
        const borderIsRed = Math.floor(now / 240) % 2 === 0;
        ctx.strokeStyle = borderIsRed
          ? 'rgba(239, 68, 68, 0.85)'
          : 'rgba(59, 130, 246, 0.85)';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.arc(cx, cy, MINIMAP_HALF_PX - 3.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="minimap-container" aria-label="Minimap">
      {onOpenFullMap ? (
        <button
          type="button"
          className="minimap-frame minimap-trigger-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={onOpenFullMap}
          aria-label="ぜんたいマップを ひらく"
          title="タップ または Mキー で ぜんたいマップ"
        >
          <canvas
            ref={canvasRef}
            className="minimap-canvas"
            style={{ width: MINIMAP_SIZE_PX, height: MINIMAP_SIZE_PX }}
          />
          <span className="minimap-north" aria-hidden="true">
            N
          </span>
          <span className="minimap-expand-badge" aria-hidden="true">
            🗺
          </span>
        </button>
      ) : (
        <div className="minimap-frame">
          <canvas
            ref={canvasRef}
            className="minimap-canvas"
            style={{ width: MINIMAP_SIZE_PX, height: MINIMAP_SIZE_PX }}
          />
          <span className="minimap-north" aria-hidden="true">
            N
          </span>
        </div>
      )}
    </div>
  );
}
