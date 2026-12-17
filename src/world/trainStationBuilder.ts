import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import type { CollisionWorld } from './collisionWorld';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';

function resolvePublicAssetUrl(relativePath: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string' &&
    import.meta.env.BASE_URL.length > 0
      ? import.meta.env.BASE_URL
      : './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

/** PHASE 6-TRAIN1b: 分離済み駅ホーム単体 GLB（30,929 tris / 3 DC） */
export const TRAIN_STATION_ONLY_GLB_URL = resolvePublicAssetUrl(
  'assets/train/station_only_lite.glb',
);

/** PHASE 6-TRAIN1b: 分離済み電車本体単体 GLB（28,514 tris / 4 DC / ローカル Z 軸直進配置） */
export const TRAIN_CAR_GLB_URL = resolvePublicAssetUrl(
  'assets/train/train_car_lite.glb',
);

/**
 * PHASE 6-TRAIN1b:
 * station_only_lite.glb（30,929 tris）＆ train_car_lite.glb（28,514 tris）の共通配置基準寸法。
 * - 両ファイルは同一原点で書き出し済みのため、同座標・同スケール・同回転で線路上に厳密整列する。
 * - 駅 BBox: X∈[-20.87, +17.68], Y∈[-3.16, +7.81], Z∈[-62.90, +22.68]
 * - 電車 BBox: X∈[-1.70, +1.70] (幅 3.40m), Y∈[-2.81, +2.67] (高 5.49m), Z∈[-43.39, +15.75] (長 59.14m, 正面 +Z)
 * - プラットフォーム床面: rawY ≈ -1.32 / 軌道底面: rawY ≈ -3.16
 * - scale = 0.72 適用時: 車両幅 2.45m（ゆりかもめ実寸 2.49m 相当）・ホーム高 1.325m
 */
export const TRAIN_STATION_SCALE = 0.72;
const RAW_STATION_MIN_Y = -3.1579;
// FIX-STATION-LIGHTING: station_only_lite.glb 実測ホーム床上面 (scaledY = 1.324m) に +1mm で厳密一致
const RAW_PLATFORM_FLOOR_Y = -1.3175;
export const TRAIN_STATION_PLATFORM_HEIGHT =
  (RAW_PLATFORM_FLOOR_Y - RAW_STATION_MIN_Y) * TRAIN_STATION_SCALE; // ≈ 1.325m

export type StationTrainState =
  | 'away'
  | 'arriving'
  | 'stopped'
  | 'departing'
  | 'arrived_stay';

export interface TrainStationPlacementSpec {
  /** コライダー・ノード識別用プレフィックス（例: 'city_train_station' / 'takeshiba_train_station'） */
  readonly idPrefix: string;
  /** 駅名表示（ミニマップ・HUD 用） */
  readonly stationName: string;
  /** 子ども向けひらがな駅名表示 */
  readonly stationHiragana: string;
  /** 駅入口看板の1行目タイトル（見切れ防止のため簡潔表記） */
  readonly signTitle: string;
  /** 行き先表示（例: 'たけしば いき' / 'もとのまち いき'） */
  readonly destinationLabel: string;
  /** 片道運賃（円） */
  readonly fareYen: number;
  /** 駅モデル原点ワールド X (m) */
  readonly originX: number;
  /** 駅モデル原点ワールド Z (m) */
  readonly originZ: number;
  /** 設置地面高さ Y (m) */
  readonly baseGroundY: number;
  /** Y 軸回転 (rad) — 既定 -Math.PI/2 で西ホームが北向き（-Z 開放）になる */
  readonly rotationY: number;
  /** 均等スケール（既定 0.72） */
  readonly scale?: number;
}

export interface TrainStationMinimapRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly entranceX: number;
  readonly entranceZ: number;
  readonly label: string;
}

export interface TrainStationWorldPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface TrainStationSpawnPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface TrainStationUpdateCallbacks {
  readonly onGatePass?: () => void;
  readonly onGateBlocked?: () => void;
  readonly onTrainApproaching?: () => void;
  readonly onTrainArrived?: () => void;
}

export interface TrainStationRuntimeState {
  trainState: StationTrainState;
  trainOffsetLz: number;
  isGateOpen: boolean;
  isPlayerNearGate: boolean;
  isPlayerOnPlatform: boolean;
  isPlayerInConcourse: boolean;
}

export interface TrainStationHandle {
  readonly group: THREE.Group;
  readonly ticketMachinePos: TrainStationWorldPoint;
  readonly ticketGatePos: TrainStationWorldPoint;
  readonly boardingPos: TrainStationWorldPoint;
  readonly arrivalSpawnPose: TrainStationSpawnPose;
  readonly entranceSignPos: TrainStationWorldPoint;
  readonly minimapRect: TrainStationMinimapRect;
  readonly setNightFactor: (factor: number) => void;
  readonly update: (
    dt: number,
    nowMs: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    hasTicket: boolean,
    canInteractOnFoot: boolean,
    callbacks?: TrainStationUpdateCallbacks,
  ) => TrainStationRuntimeState;
  readonly tryOpenGateManually: (
    hasTicket: boolean,
    fromPlatformSide: boolean,
  ) => 'opened' | 'blocked';
  readonly requestTrainArrival: () => void;
  readonly startTrainDeparture: () => void;
  readonly triggerArrivalStop: () => void;
  readonly resetStationState: () => void;
  readonly getTrainState: () => StationTrainState;
  readonly getTrainWorldCenter: (out: THREE.Vector3) => THREE.Vector3;
  readonly dispose: () => void;
}

/** 既存市街地・中央駅（竹芝線ホーム）の確定配置（南外周道路外側歩道 Z=142..146 のすぐ南・駅前ロータリー正面） */
export const CITY_TRAIN_STATION_SPEC: TrainStationPlacementSpec = {
  idPrefix: 'city_train_station',
  stationName: '中央駅（竹芝線）',
  stationHiragana: 'ちゅうおうえき',
  signTitle: 'ちゅうおうえき（中央駅）',
  destinationLabel: 'たけしば いき',
  fareYen: 200,
  originX: -1.5,
  originZ: 161.2,
  baseGroundY: 0.0,
  rotationY: -Math.PI / 2,
  scale: TRAIN_STATION_SCALE,
};

/** 竹芝エリア・竹芝駅（帰還用ホーム）の確定配置（竹芝南側オープン広場・高層ビル群＆海辺正面） */
export const TAKESHIBA_TRAIN_STATION_SPEC: TrainStationPlacementSpec = {
  idPrefix: 'takeshiba_train_station',
  stationName: '竹芝駅',
  stationHiragana: 'たけしばえき',
  signTitle: 'たけしばえき（竹芝駅）',
  destinationLabel: 'もとのまち いき',
  fareYen: 200,
  originX: -12.0,
  originZ: 76.0,
  baseGroundY: 0.06,
  rotationY: -Math.PI / 2,
  scale: TRAIN_STATION_SCALE,
};

interface CachedGlbTemplate {
  scene: THREE.Group;
  rawMinY: number;
  longAxis: 'z' | 'x';
}

interface TrackedStationEmissive {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  dayIntensity: number;
  nightIntensity: number;
}

let cachedStationOnlyPromise: Promise<CachedGlbTemplate> | null = null;
let cachedStationOnlyTemplate: CachedGlbTemplate | null = null;

let cachedTrainCarPromise: Promise<CachedGlbTemplate> | null = null;
let cachedTrainCarTemplate: CachedGlbTemplate | null = null;

const UNLIT_COLOR = new THREE.Color(0x000000);

// 駅内ローカル配置定数（入口スロープ → 駅門 → コンコース → 券売機 → 自動改札機 → ホーム乗車口）
// FIX-STATION-LIGHTING: station_only_lite.glb 実測コンクリート土台北縁 lx=-15.024 の外側へスロープを配置
const STATION_PLATFORM_NORTH_EDGE_LX = -15.02;
const STATION_RAMP_FOOT_LX = -18.55;
const STATION_RAMP_TOP_LX = STATION_PLATFORM_NORTH_EDGE_LX;
const STATION_RAMP_CENTER_LZ = -0.85;
const STATION_RAMP_MIN_LZ = -3.15;
const STATION_RAMP_MAX_LZ = 1.45;
const STATION_ARCH_LX = -15.05;
const STATION_TICKET_LX = -9.8;
const STATION_TICKET_LZ = 2.35;
const STATION_GATE_LX = -6.5;
const STATION_GATE_LZ = -0.85;
const STATION_BOARDING_LX = -2.45;
const STATION_BOARDING_LZ = -0.85;
const STATION_ARRIVAL_SPAWN_LX = -3.65;

// 動く電車の走行アニメーション定数（ローカル Z 軸方向・+Z が進行方向/先頭車両）
const TRAIN_AWAY_ENTER_LZ = -84.0;
const TRAIN_DEPART_EXIT_LZ = 88.0;
const TRAIN_ARRIVE_DURATION_SEC = 3.2;
const TRAIN_DEPART_DURATION_SEC = 2.35;
const TRAIN_ARRIVED_GLIDE_SEC = 0.85;
const TRAIN_ARRIVED_GLIDE_START_LZ = -4.2;
const TRAIN_ARRIVED_STAY_MIN_SEC = 5.5;
const TRAIN_ARRIVED_STAY_MAX_SEC = 16.0;

function sanitizeGlbTemplate(root: THREE.Group, maxAnisotropy: number): void {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = true;
    obj.frustumCulled = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (!m) continue;
      if (m instanceof THREE.MeshPhysicalMaterial) {
        if (m.transmission > 0) {
          m.transmission = 0;
          m.transparent = true;
          m.opacity = Math.min(m.opacity, 0.42);
        }
        m.ior = 1.45;
      }
      if (
        m instanceof THREE.MeshStandardMaterial ||
        m instanceof THREE.MeshPhysicalMaterial
      ) {
        // FIX-STATION-LIGHTING: 駅舎・電車のメタリック影部が暗転しないよう IBL 強度下限を保護
        m.envMapIntensity = Math.max(
          0.84,
          Math.min(m.envMapIntensity ?? 1.0, 0.96),
        );
        if (m.map) m.map.anisotropy = aniso;
        if (m.normalMap) m.normalMap.anisotropy = aniso;
        if (m.roughnessMap) m.roughnessMap.anisotropy = aniso;
        if (m.emissiveMap) m.emissiveMap.anisotropy = aniso;
        m.needsUpdate = true;
      }
    }
  });
}

function disposeGlbTemplateRoot(root: THREE.Group): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTexs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry && !seenGeos.has(obj.geometry)) {
      seenGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || seenMats.has(m)) continue;
      seenMats.add(m);
      const std = m as THREE.MeshStandardMaterial;
      const texCandidates = [
        std.map,
        std.normalMap,
        std.roughnessMap,
        std.metalnessMap,
        std.emissiveMap,
        std.aoMap,
      ];
      for (const tex of texCandidates) {
        if (tex && !seenTexs.has(tex) && !isSharedPbrTexture(tex)) {
          seenTexs.add(tex);
          tex.dispose();
        }
      }
      m.dispose();
    }
  });
}

/**
 * station_only_lite.glb（駅ホーム単体）を 1 回だけロードし共有テンプレート化する。
 */
export function loadSharedStationOnlyTemplate(
  maxAnisotropy: number,
): Promise<CachedGlbTemplate> {
  if (cachedStationOnlyTemplate) {
    return Promise.resolve(cachedStationOnlyTemplate);
  }
  if (!cachedStationOnlyPromise) {
    cachedStationOnlyPromise = getGltfLoader()
      .loadAsync(TRAIN_STATION_ONLY_GLB_URL)
      .then((gltf) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        sanitizeGlbTemplate(root, maxAnisotropy);
        const box = new THREE.Box3().setFromObject(root);
        const rawMinY = Number.isFinite(box.min.y)
          ? box.min.y
          : RAW_STATION_MIN_Y;
        const sizeX = box.max.x - box.min.x;
        const sizeZ = box.max.z - box.min.z;
        const tpl: CachedGlbTemplate = {
          scene: root,
          rawMinY,
          longAxis: sizeZ >= sizeX ? 'z' : 'x',
        };
        cachedStationOnlyTemplate = tpl;
        return tpl;
      })
      .catch((err) => {
        cachedStationOnlyPromise = null;
        throw err;
      });
  }
  return cachedStationOnlyPromise;
}

/**
 * train_car_lite.glb（電車本体単体）を 1 回だけロードし共有テンプレート化する。
 * バウンディングボックスから長辺軸（Z 軸方向）を確認して走行方向を保証する。
 */
export function loadSharedTrainCarTemplate(
  maxAnisotropy: number,
): Promise<CachedGlbTemplate> {
  if (cachedTrainCarTemplate) {
    return Promise.resolve(cachedTrainCarTemplate);
  }
  if (!cachedTrainCarPromise) {
    cachedTrainCarPromise = getGltfLoader()
      .loadAsync(TRAIN_CAR_GLB_URL)
      .then((gltf) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        sanitizeGlbTemplate(root, maxAnisotropy);
        const box = new THREE.Box3().setFromObject(root);
        const rawMinY = Number.isFinite(box.min.y) ? box.min.y : -2.8121;
        const sizeX = box.max.x - box.min.x;
        const sizeZ = box.max.z - box.min.z;
        const tpl: CachedGlbTemplate = {
          scene: root,
          rawMinY,
          longAxis: sizeZ >= sizeX ? 'z' : 'x',
        };
        cachedTrainCarTemplate = tpl;
        return tpl;
      })
      .catch((err) => {
        cachedTrainCarPromise = null;
        throw err;
      });
  }
  return cachedTrainCarPromise;
}

/** 共有駅・電車テンプレートキャッシュの完全破棄（エンジン dispose 時） */
export function disposeSharedTrainStationTemplate(): void {
  if (cachedStationOnlyTemplate) {
    disposeGlbTemplateRoot(cachedStationOnlyTemplate.scene);
    cachedStationOnlyTemplate = null;
  }
  cachedStationOnlyPromise = null;

  if (cachedTrainCarTemplate) {
    disposeGlbTemplateRoot(cachedTrainCarTemplate.scene);
    cachedTrainCarTemplate = null;
  }
  cachedTrainCarPromise = null;
}

function localToWorldXZ(
  spec: TrainStationPlacementSpec,
  lx: number,
  lz: number,
): { x: number; z: number } {
  const cos = Math.cos(spec.rotationY);
  const sin = Math.sin(spec.rotationY);
  return {
    x: spec.originX + lx * cos + lz * sin,
    z: spec.originZ - lx * sin + lz * cos,
  };
}

export interface TrainStationLayoutInfo {
  readonly ticketMachinePos: TrainStationWorldPoint;
  readonly ticketGatePos: TrainStationWorldPoint;
  readonly boardingPos: TrainStationWorldPoint;
  readonly arrivalSpawnPose: TrainStationSpawnPose;
  readonly entranceSignPos: TrainStationWorldPoint;
  readonly minimapRect: TrainStationMinimapRect;
}

/**
 * 3D メッシュやテクスチャを生成せずに駅のインタラクト座標・到着スポーン・ミニマップ矩形のみを算出する純粋関数。
 * 竹芝エリアの起動時遅延ロード中も安全に座標参照でき、実インスタンスと 0mm 一致を保証する。
 */
export function computeTrainStationLayout(
  spec: TrainStationPlacementSpec,
): TrainStationLayoutInfo {
  const platformH = TRAIN_STATION_PLATFORM_HEIGHT;
  const ticketWorldXZ = localToWorldXZ(
    spec,
    STATION_TICKET_LX,
    STATION_TICKET_LZ - 1.15,
  );
  const gateWorldXZ = localToWorldXZ(spec, STATION_GATE_LX, STATION_GATE_LZ);
  const boardingWorldXZ = localToWorldXZ(
    spec,
    STATION_BOARDING_LX - 0.35,
    STATION_BOARDING_LZ,
  );
  const arrivalWorldXZ = localToWorldXZ(
    spec,
    STATION_ARRIVAL_SPAWN_LX,
    STATION_BOARDING_LZ,
  );
  const entranceWorldXZ = localToWorldXZ(
    spec,
    STATION_ARCH_LX,
    STATION_RAMP_CENTER_LZ,
  );

  const corners = [
    localToWorldXZ(spec, -15.05, -45.3),
    localToWorldXZ(spec, 12.75, -45.3),
    localToWorldXZ(spec, -15.05, 16.35),
    localToWorldXZ(spec, 12.75, 16.35),
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.z < minZ) minZ = c.z;
    if (c.z > maxZ) maxZ = c.z;
  }

  return {
    ticketMachinePos: {
      x: ticketWorldXZ.x,
      y: spec.baseGroundY + platformH,
      z: ticketWorldXZ.z,
    },
    ticketGatePos: {
      x: gateWorldXZ.x,
      y: spec.baseGroundY + platformH,
      z: gateWorldXZ.z,
    },
    boardingPos: {
      x: boardingWorldXZ.x,
      y: spec.baseGroundY + platformH,
      z: boardingWorldXZ.z,
    },
    arrivalSpawnPose: {
      x: arrivalWorldXZ.x,
      y: spec.baseGroundY + platformH,
      z: arrivalWorldXZ.z,
      // ホーム出口（自動改札・北 -Z 方向）を向く
      yaw: Math.PI,
    },
    entranceSignPos: {
      x: entranceWorldXZ.x,
      y: spec.baseGroundY + platformH,
      z: entranceWorldXZ.z,
    },
    minimapRect: {
      minX,
      maxX,
      minZ,
      maxZ,
      entranceX: entranceWorldXZ.x,
      entranceZ: entranceWorldXZ.z,
      label: spec.stationName,
    },
  };
}

const SIGN_FONT_FAMILY =
  '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';

/**
 * FIX-STATION-LIGHTING:
 * どんな文字数・端末フォント環境でも看板幅の 86% 以内に中央揃えで収め、
 * 左右の文字見切れを構造上 0% にする二重ガード描画（measureText 動的縮小 + fillText maxWidth）。
 */
function drawFittedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  baseFontPx: number,
  minFontPx: number,
  maxWidthPx: number,
): void {
  let fontPx = baseFontPx;
  ctx.font = `bold ${fontPx}px ${SIGN_FONT_FAMILY}`;
  const measured = ctx.measureText(text).width;
  if (measured > maxWidthPx && measured > 0) {
    fontPx = Math.max(
      minFontPx,
      Math.floor(baseFontPx * (maxWidthPx / measured)),
    );
    ctx.font = `bold ${fontPx}px ${SIGN_FONT_FAMILY}`;
    // 縮小後もフォント丸め誤差で超過する場合は 1px 刻みで微調整
    while (fontPx > minFontPx && ctx.measureText(text).width > maxWidthPx) {
      fontPx -= 1;
      ctx.font = `bold ${fontPx}px ${SIGN_FONT_FAMILY}`;
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX, centerY, maxWidthPx);
}

function createStationSignTexture(
  title: string,
  subtitle: string,
  accentColor: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const width = 512;
  const height = 192;
  const safeMaxWidth = Math.round(width * 0.86); // 440px (86% 以内に確実に収める)
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 0, width, 22);
    ctx.fillRect(0, 174, width, 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 28, width - 16, height - 54);

    ctx.fillStyle = '#f8fafc';
    drawFittedCenteredText(ctx, title, width * 0.5, 76, 40, 20, safeMaxWidth);

    ctx.fillStyle = '#bae6fd';
    drawFittedCenteredText(ctx, subtitle, width * 0.5, 132, 28, 16, safeMaxWidth);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createTicketScreenTexture(
  destinationLabel: string,
  fareYen: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const width = 256;
  const height = 256;
  const safeMaxWidth = Math.round(width * 0.86); // 220px
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c2340';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, width, 48);
    ctx.fillStyle = '#ffffff';
    drawFittedCenteredText(ctx, '① きっぷうりば', 128, 25, 22, 14, safeMaxWidth);

    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(18, 66, 220, 110);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 66, 220, 110);

    ctx.fillStyle = '#e0f2fe';
    drawFittedCenteredText(ctx, destinationLabel, 128, 102, 22, 14, 204);

    ctx.fillStyle = '#fde047';
    drawFittedCenteredText(ctx, `¥${fareYen}`, 128, 148, 38, 24, 204);

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(28, 194, 200, 42);
    ctx.fillStyle = '#052e16';
    drawFittedCenteredText(ctx, 'きっぷを かう', 128, 215, 20, 14, 188);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createFloorArrowTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(64, 14);
    ctx.lineTo(112, 66);
    ctx.lineTo(84, 66);
    ctx.lineTo(84, 114);
    ctx.lineTo(44, 114);
    ctx.lineTo(44, 66);
    ctx.lineTo(16, 66);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * PHASE 6-TRAIN1b:
 * 分離済み駅ホーム（station_only_lite.glb）＋独立して入線・停車・発車する電車（train_car_lite.glb）
 * ＋入口スロープ階段＋自動券売機＋自動改札機（可動フラップ＆安全コライダー）＋ひらがな案内サインを構築する。
 */
export function buildTrainStationInstance(
  parent: THREE.Object3D,
  collisionWorld: CollisionWorld,
  spec: TrainStationPlacementSpec,
  maxAnisotropy: number,
  options: {
    sharedPbr?: SharedPbrTexturePack;
    onReady?: () => void;
  } = {},
): TrainStationHandle {
  const scale = spec.scale ?? TRAIN_STATION_SCALE;
  const platformH = TRAIN_STATION_PLATFORM_HEIGHT;
  const prefix = spec.idPrefix;

  const root = new THREE.Group();
  root.name = `TrainStation_${prefix}`;
  root.position.set(spec.originX, spec.baseGroundY, spec.originZ);
  root.rotation.y = spec.rotationY;
  parent.add(root);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const clonedMaterials: THREE.Material[] = [];
  const trackedEmissives: TrackedStationEmissive[] = [];
  const colliderIds: string[] = [];
  const surfaceIds: string[] = [];

  let isDisposed = false;
  let currentNightFactor = 0;
  let stationRawMinY = RAW_STATION_MIN_Y;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTexs.push(t);
    return t;
  };

  const addLocalCollider = (
    suffix: string,
    minLx: number,
    maxLx: number,
    minLz: number,
    maxLz: number,
    minY: number,
    maxY: number,
    vehicleOnly = false,
  ): string => {
    const id = `${prefix}__${suffix}`;
    const cLx = (minLx + maxLx) * 0.5;
    const cLz = (minLz + maxLz) * 0.5;
    const w = maxLx - minLx;
    const d = maxLz - minLz;
    const world = localToWorldXZ(spec, cLx, cLz);
    collisionWorld.upsertCollider(
      id,
      world.x,
      world.z,
      w,
      d,
      spec.rotationY,
      spec.baseGroundY + minY,
      spec.baseGroundY + maxY,
      vehicleOnly,
    );
    colliderIds.push(id);
    return id;
  };

  const addLocalSurface = (
    suffix: string,
    minLx: number,
    maxLx: number,
    minLz: number,
    maxLz: number,
    slopeAxis: 'none' | 'localX' | 'localZ',
    startY: number,
    endY: number,
    allowVehicle = false,
  ): void => {
    const id = `${prefix}__surf_${suffix}`;
    const cLx = (minLx + maxLx) * 0.5;
    const cLz = (minLz + maxLz) * 0.5;
    const w = maxLx - minLx;
    const d = maxLz - minLz;
    const world = localToWorldXZ(spec, cLx, cLz);
    collisionWorld.upsertWalkableSurface(
      id,
      world.x,
      world.z,
      w,
      d,
      spec.rotationY,
      slopeAxis,
      spec.baseGroundY + startY,
      spec.baseGroundY + endY,
      allowVehicle,
    );
    surfaceIds.push(id);
  };

  // =========================================================================
  // 1. 歩行可能サーフェス＆安全コライダー（GLBロード前から即時有効）
  // =========================================================================
  // FIX-STATION-LIGHTING:
  // station_only_lite.glb の実測コンクリート土台は lx∈[-15.024, -1.394], lz∈[-44.516, +15.835] で
  // 高さ Y=1.324m の水平プラットフォーム。入口スロープを土台の完全外側 lx∈[-18.55, -15.02] へ配置し、
  // 土台全域へ隙間なく platform_main を接続することでコンクリートへの身体めり込みを完全解消する。
  addLocalSurface(
    'entrance_ramp',
    STATION_RAMP_FOOT_LX,
    STATION_RAMP_TOP_LX,
    STATION_RAMP_MIN_LZ,
    STATION_RAMP_MAX_LZ,
    'localX',
    0,
    platformH,
    false,
  );
  // メインホーム床面（実測コンクリート土台・コンコース〜ホーム全域・スロープ終端と4cm重複で継ぎ目ゼロ）
  addLocalSurface(
    'platform_main',
    STATION_PLATFORM_NORTH_EDGE_LX - 0.04,
    -1.38,
    -44.2,
    15.8,
    'none',
    platformH,
    platformH,
    false,
  );

  // 車両進入防止ガード（入口スロープ手前・車がスロープやホームへ乗り上げるのを防止、徒歩は通過可能）
  addLocalCollider(
    'veh_guard_entrance',
    STATION_RAMP_FOOT_LX - 0.3,
    STATION_RAMP_FOOT_LX + 0.2,
    STATION_RAMP_MIN_LZ - 0.35,
    STATION_RAMP_MAX_LZ + 0.35,
    0,
    2.0,
    true,
  );
  // スロープ両側の手すりガード（スロープ脇からの転落およびコンクリート側面への横めり込みを防止）
  addLocalCollider(
    'ramp_guard_left',
    STATION_RAMP_FOOT_LX,
    STATION_RAMP_TOP_LX,
    STATION_RAMP_MIN_LZ - 0.14,
    STATION_RAMP_MIN_LZ + 0.06,
    0,
    platformH + 1.1,
    false,
  );
  addLocalCollider(
    'ramp_guard_right',
    STATION_RAMP_FOOT_LX,
    STATION_RAMP_TOP_LX,
    STATION_RAMP_MAX_LZ - 0.06,
    STATION_RAMP_MAX_LZ + 0.14,
    0,
    platformH + 1.1,
    false,
  );
  // 入口左右のホーム土台外縁ガード（歩道から土台壁面へのめり込み・ホーム北縁からの転落を防止）
  addLocalCollider(
    'front_wall_left',
    STATION_PLATFORM_NORTH_EDGE_LX - 0.16,
    STATION_PLATFORM_NORTH_EDGE_LX + 0.48,
    -44.6,
    STATION_RAMP_MIN_LZ,
    0,
    platformH + 2.4,
    false,
  );
  addLocalCollider(
    'front_wall_right',
    STATION_PLATFORM_NORTH_EDGE_LX - 0.16,
    STATION_PLATFORM_NORTH_EDGE_LX + 0.48,
    STATION_RAMP_MAX_LZ,
    16.2,
    0,
    platformH + 2.4,
    false,
  );
  // ホーム線路端の常設安全ガード（電車不在時も線路へ転落しない・電車停車時は車体側面と一致）
  addLocalCollider('train_body', -1.35, 1.45, -31.5, 11.6, 0, 4.2, false);
  // 列車前後の線路転落防止ガード
  addLocalCollider('track_guard_east', -1.5, 12.6, -44.8, -31.4, 0, 2.6, false);
  addLocalCollider('track_guard_west', -1.5, 12.6, 11.5, 16.4, 0, 2.6, false);
  // 反対側線路＆対向ホーム外周の安全封鎖
  addLocalCollider('far_side_block', 1.4, 12.8, -31.5, 11.6, 0, 4.5, false);
  // ホーム両端エンドガード
  addLocalCollider('end_guard_east', -15.1, -1.4, -44.6, -42.6, 0, platformH + 2.2, false);
  addLocalCollider('end_guard_west', -15.1, -1.4, 15.7, 16.8, 0, platformH + 2.2, false);

  // コンコース区画フェンス（改札を迂回せず自然に「スロープ → 券売機 → 自動改札 → ホーム」を通る導線）
  addLocalCollider(
    'concourse_fence_left',
    STATION_PLATFORM_NORTH_EDGE_LX,
    -6.3,
    -4.85,
    -4.45,
    platformH,
    platformH + 1.8,
    false,
  );
  addLocalCollider(
    'concourse_fence_right',
    STATION_PLATFORM_NORTH_EDGE_LX,
    -6.3,
    3.65,
    4.05,
    platformH,
    platformH + 1.8,
    false,
  );
  addLocalCollider(
    'gate_wing_left',
    -6.75,
    -6.25,
    -4.65,
    -1.65,
    platformH,
    platformH + 1.8,
    false,
  );
  addLocalCollider(
    'gate_wing_right',
    -6.75,
    -6.25,
    -0.05,
    3.85,
    platformH,
    platformH + 1.8,
    false,
  );
  // 自動改札機の可動ゲートバー用コライダー（切符所持またはホーム側からの退出時に無効化）
  const gateBarrierColliderId = addLocalCollider(
    'ticket_gate_bar',
    -6.72,
    -6.28,
    -1.65,
    -0.05,
    platformH,
    platformH + 1.9,
    false,
  );

  // =========================================================================
  // 2. 軽量プロシージャル設備（スロープ・券売機・自動改札機・ひらがな案内サイン）
  // =========================================================================
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd2da,
      normalMap: options.sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: options.sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263140,
      normalMap: options.sharedPbr?.galvanizedMetalNormalMap ?? null,
      roughnessMap: options.sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.48,
      metalness: 0.65,
      envMapIntensity: 0.85,
    }),
  );
  const silverMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2cdd8,
      roughness: 0.32,
      metalness: 0.78,
      envMapIntensity: 0.88,
    }),
  );
  const fenceGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbfe3f7,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      envMapIntensity: 0.9,
    }),
  );
  const yellowTactileMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );

  // 2-A. 入口バリアフリースロープ＆手すり（コンクリート土台北縁 lx=-15.02 の外側へ厳密接合）
  const rampLen = STATION_RAMP_TOP_LX - STATION_RAMP_FOOT_LX; // 3.53m
  const rampW = STATION_RAMP_MAX_LZ - STATION_RAMP_MIN_LZ; // 4.60m
  const rampCenterLx = (STATION_RAMP_FOOT_LX + STATION_RAMP_TOP_LX) * 0.5;
  const rampCenterLz = STATION_RAMP_CENTER_LZ;
  const rampSlopeAngle = Math.atan2(platformH, rampLen);
  const rampHyp = Math.hypot(rampLen, platformH);
  const rampDeckThickness = 0.12;

  // スロープ天板：法線方向へ -thickness/2 オフセットし上面を厳密に Y=0..platformH へ一致させる
  const rampDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rampHyp, rampDeckThickness, rampW)),
    concreteMat,
  );
  rampDeck.position.set(
    rampCenterLx + Math.sin(rampSlopeAngle) * (rampDeckThickness * 0.5),
    platformH * 0.5 - Math.cos(rampSlopeAngle) * (rampDeckThickness * 0.5),
    rampCenterLz,
  );
  rampDeck.rotation.z = rampSlopeAngle;
  rampDeck.receiveShadow = true;
  root.add(rampDeck);

  // スロープ下の楔状コンクリート基礎（地上 Y=0 から土台側面まで隙間ゼロで密着）
  const wedgeShape = new THREE.Shape();
  wedgeShape.moveTo(0, 0);
  wedgeShape.lineTo(rampLen + 0.08, 0);
  wedgeShape.lineTo(rampLen + 0.08, Math.max(0.05, platformH - 0.04));
  wedgeShape.lineTo(rampLen, Math.max(0.05, platformH - 0.04));
  wedgeShape.closePath();
  const rampWedgeGeo = trackGeo(
    new THREE.ExtrudeGeometry(wedgeShape, {
      depth: rampW - 0.06,
      bevelEnabled: false,
    }),
  );
  rampWedgeGeo.translate(
    STATION_RAMP_FOOT_LX,
    0,
    rampCenterLz - (rampW - 0.06) * 0.5,
  );
  const rampBase = new THREE.Mesh(rampWedgeGeo, concreteMat);
  rampBase.receiveShadow = true;
  root.add(rampBase);

  for (const sideSign of [-1, 1]) {
    const railLz = rampCenterLz + sideSign * (rampW * 0.5 - 0.1);
    const rail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(rampHyp, 0.07, 0.07)),
      silverMetalMat,
    );
    rail.position.set(rampCenterLx, platformH * 0.5 + 0.88, railLz);
    rail.rotation.z = rampSlopeAngle;
    root.add(rail);
    for (const frac of [0.06, 0.5, 0.94]) {
      const postLx = STATION_RAMP_FOOT_LX + rampLen * frac;
      const py = platformH * frac;
      const post = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.92, 6)),
        darkMetalMat,
      );
      post.position.set(postLx, py + 0.46, railLz);
      root.add(post);
    }
  }

  // 2-B. 駅入口案内アーチ看板（ひらがな併記・自動フィットで左右見切れゼロ）
  const signTex = trackTex(
    createStationSignTexture(
      spec.signTitle,
      `${spec.destinationLabel} / ¥${spec.fareYen}`,
      '#0284c7',
      maxAnisotropy,
    ),
  );
  const signFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.08,
      envMapIntensity: 0.82,
    }),
  );
  trackedEmissives.push({
    mat: signFaceMat,
    baseColor: new THREE.Color(0xffffff),
    dayIntensity: 0.25,
    nightIntensity: 0.95,
  });

  const archPillarHeight = 3.55;
  for (const postLz of [STATION_RAMP_MIN_LZ + 0.1, STATION_RAMP_MAX_LZ - 0.1]) {
    const pillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.2, archPillarHeight, 0.2)),
      darkMetalMat,
    );
    pillar.position.set(
      STATION_ARCH_LX,
      platformH + archPillarHeight * 0.5,
      postLz,
    );
    root.add(pillar);
  }
  const signBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 1.25, 4.65)),
    [
      signFaceMat,
      signFaceMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
    ],
  );
  signBox.position.set(STATION_ARCH_LX, platformH + 3.1, rampCenterLz);
  root.add(signBox);

  // 2-C. 日本式 自動券売機（コンコース右側 lx=-9.8, lz=2.35）
  const ticketGroup = new THREE.Group();
  ticketGroup.position.set(STATION_TICKET_LX, platformH, STATION_TICKET_LZ);
  root.add(ticketGroup);

  const kioskBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.18, 1.82, 0.72)),
    darkMetalMat,
  );
  kioskBody.position.set(0, 0.91, 0);
  ticketGroup.add(kioskBody);

  const kioskHeaderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.35,
      roughness: 0.36,
      metalness: 0.2,
    }),
  );
  trackedEmissives.push({
    mat: kioskHeaderMat,
    baseColor: new THREE.Color(0x38bdf8),
    dayIntensity: 0.32,
    nightIntensity: 0.95,
  });
  const kioskHeader = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.22, 0.28, 0.76)),
    kioskHeaderMat,
  );
  kioskHeader.position.set(0, 1.88, 0);
  ticketGroup.add(kioskHeader);

  const screenTex = trackTex(
    createTicketScreenTexture(spec.destinationLabel, spec.fareYen, maxAnisotropy),
  );
  const screenMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
      roughness: 0.24,
      metalness: 0.08,
    }),
  );
  trackedEmissives.push({
    mat: screenMat,
    baseColor: new THREE.Color(0xffffff),
    dayIntensity: 0.5,
    nightIntensity: 1.05,
  });
  const screenPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.76, 0.72)),
    screenMat,
  );
  screenPlane.position.set(0, 1.26, -0.366);
  screenPlane.rotation.y = Math.PI;
  ticketGroup.add(screenPlane);

  const trayShelf = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.9, 0.08, 0.22)),
    silverMetalMat,
  );
  trayShelf.position.set(0, 0.74, -0.44);
  ticketGroup.add(trayShelf);

  // 券売機の上の分かりやすい案内プレート「① きっぷうりば」
  const ticketStepTex = trackTex(
    createStationSignTexture(
      '① きっぷうりば',
      `${spec.destinationLabel} ¥${spec.fareYen}`,
      '#f59e0b',
      maxAnisotropy,
    ),
  );
  const ticketStepMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: ticketStepTex,
      emissiveMap: ticketStepTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.42,
      roughness: 0.38,
      metalness: 0.08,
    }),
  );
  trackedEmissives.push({
    mat: ticketStepMat,
    baseColor: new THREE.Color(0xffffff),
    dayIntensity: 0.35,
    nightIntensity: 0.95,
  });
  const ticketStepBoard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.65, 0.58, 0.12)),
    [
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      ticketStepMat,
      ticketStepMat,
    ],
  );
  ticketStepBoard.position.set(0, 2.38, -0.05);
  ticketGroup.add(ticketStepBoard);

  addLocalCollider(
    'ticket_machine',
    STATION_TICKET_LX - 0.62,
    STATION_TICKET_LX + 0.62,
    STATION_TICKET_LZ - 0.42,
    STATION_TICKET_LZ + 0.42,
    platformH,
    platformH + 2.0,
    false,
  );

  // 2-D. コンコース区画ガラスフェンス＆日本式 自動改札機（lx = -6.5, lz = -0.85）
  const addGlassFenceSpan = (
    cx: number,
    cz: number,
    lengthX: number,
    lengthZ: number,
  ): void => {
    const isAlongX = lengthX >= lengthZ;
    const panelW = isAlongX ? lengthX : 0.08;
    const panelD = isAlongX ? 0.08 : lengthZ;
    const railTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(isAlongX ? lengthX : 0.1, 0.07, isAlongX ? 0.1 : lengthZ)),
      silverMetalMat,
    );
    railTop.position.set(cx, platformH + 1.06, cz);
    root.add(railTop);

    const railBot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(isAlongX ? lengthX : 0.09, 0.14, isAlongX ? 0.09 : lengthZ)),
      darkMetalMat,
    );
    railBot.position.set(cx, platformH + 0.07, cz);
    root.add(railBot);

    const glass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(panelW, 0.88, panelD)),
      fenceGlassMat,
    );
    glass.position.set(cx, platformH + 0.58, cz);
    root.add(glass);
  };

  // 左右コンコース外縁ガラスフェンス（土台北縁 lx=-15.02 から自動改札 lx=-6.5 まで隙間なく接続）
  addGlassFenceSpan(-10.76, -4.65, 8.52, 0.08);
  addGlassFenceSpan(-10.76, 3.85, 8.52, 0.08);
  // 改札機左右ウィングガラスフェンス
  addGlassFenceSpan(STATION_GATE_LX, -3.3, 0.08, 2.7);
  addGlassFenceSpan(STATION_GATE_LX, 2.0, 0.08, 3.7);

  // 自動改札機本体（左右キャビネット＋ICタッチ部＋LEDランプ＋可動フラップ扉2枚）
  const gateGroup = new THREE.Group();
  gateGroup.position.set(STATION_GATE_LX, platformH, STATION_GATE_LZ);
  root.add(gateGroup);

  const gateBodyGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.94, 0.34));
  const gateTopTrimGeo = trackGeo(new THREE.BoxGeometry(1.22, 0.08, 0.38));
  const icReaderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.15,
    }),
  );
  trackedEmissives.push({
    mat: icReaderMat,
    baseColor: new THREE.Color(0x38bdf8),
    dayIntensity: 0.55,
    nightIntensity: 1.15,
  });

  const gateLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );
  const gateFlapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0x991b1b),
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.18,
    }),
  );

  for (const side of [-1, 1]) {
    const cabZ = side * 0.92;
    const cab = new THREE.Mesh(gateBodyGeo, silverMetalMat);
    cab.position.set(0, 0.47, cabZ);
    gateGroup.add(cab);

    const topTrim = new THREE.Mesh(gateTopTrimGeo, darkMetalMat);
    topTrim.position.set(0, 0.96, cabZ);
    gateGroup.add(topTrim);

    // 入口側のIC/きっぷタッチパネル
    const icPad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.03, 0.2)),
      icReaderMat,
    );
    icPad.position.set(-0.36, 1.01, cabZ);
    icPad.rotation.z = 0.18;
    gateGroup.add(icPad);

    // 状態表示ランプ（進行方向から視認可能）
    const lamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.24)),
      gateLampMat,
    );
    lamp.position.set(-0.56, 0.84, cabZ);
    gateGroup.add(lamp);

    const exitLamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.24)),
      gateLampMat,
    );
    exitLamp.position.set(0.56, 0.84, cabZ);
    gateGroup.add(exitLamp);
  }

  // 可動ゲートフラップ（左右から中央へ向かって閉じる・開くとキャビネット側へ収納回転）
  const leftFlapPivot = new THREE.Group();
  leftFlapPivot.position.set(0, 0.56, -0.74);
  gateGroup.add(leftFlapPivot);
  const leftFlapMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.06, 0.52, 0.68)),
    gateFlapMat,
  );
  leftFlapMesh.position.set(0, 0, 0.34);
  leftFlapPivot.add(leftFlapMesh);

  const rightFlapPivot = new THREE.Group();
  rightFlapPivot.position.set(0, 0.56, 0.74);
  gateGroup.add(rightFlapPivot);
  const rightFlapMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.06, 0.52, 0.68)),
    gateFlapMat,
  );
  rightFlapMesh.position.set(0, 0, -0.34);
  rightFlapPivot.add(rightFlapMesh);

  // 改札上の案内看板「② かいさつぐち」
  for (const postZ of [-1.05, 1.05]) {
    const gPost = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 2.55, 6)),
      darkMetalMat,
    );
    gPost.position.set(0, 1.275, postZ);
    gateGroup.add(gPost);
  }
  const gateSignTex = trackTex(
    createStationSignTexture(
      '② かいさつぐち',
      'きっぷを もって とおろう！',
      '#10b981',
      maxAnisotropy,
    ),
  );
  const gateSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gateSignTex,
      emissiveMap: gateSignTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.4,
      roughness: 0.38,
      metalness: 0.08,
    }),
  );
  trackedEmissives.push({
    mat: gateSignMat,
    baseColor: new THREE.Color(0xffffff),
    dayIntensity: 0.32,
    nightIntensity: 0.98,
  });
  const gateSignBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.62, 2.35)),
    [
      gateSignMat,
      gateSignMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
    ],
  );
  gateSignBox.position.set(0, 2.58, 0);
  gateGroup.add(gateSignBox);

  // 2-E. 子ども向け床ガイド矢印（①券売機 → ②改札 → ③のりば）
  const floorArrowTex = trackTex(createFloorArrowTexture(maxAnisotropy));
  const arrowTicketMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: floorArrowTex,
      color: 0xfacc15,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const arrowGateMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: floorArrowTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const arrowBoardMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: floorArrowTex,
      color: 0x34d399,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const arrowGeo = trackGeo(new THREE.PlaneGeometry(0.92, 0.92));
  const arrowToTicket = new THREE.Mesh(arrowGeo, arrowTicketMat);
  arrowToTicket.rotation.x = -Math.PI / 2;
  arrowToTicket.rotation.z = Math.PI; // +Z（券売機方向）を指す
  arrowToTicket.position.set(-9.8, platformH + 0.03, 0.45);
  root.add(arrowToTicket);

  const arrowToGate = new THREE.Mesh(arrowGeo, arrowGateMat);
  arrowToGate.rotation.x = -Math.PI / 2;
  arrowToGate.rotation.z = -Math.PI / 2; // +X（改札方向）を指す
  arrowToGate.position.set(-8.35, platformH + 0.03, STATION_GATE_LZ);
  root.add(arrowToGate);

  const arrowToTrain = new THREE.Mesh(arrowGeo, arrowBoardMat);
  arrowToTrain.rotation.x = -Math.PI / 2;
  arrowToTrain.rotation.z = -Math.PI / 2; // +X（ホーム電車方向）を指す
  arrowToTrain.position.set(-4.65, platformH + 0.03, STATION_BOARDING_LZ);
  root.add(arrowToTrain);

  // 2-F. 乗車口ホーム床マーカー＆点字ガイドライン（電車ドア直前 lx=-2.45, lz=-0.85）
  const tactileLine = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.32, 16.0)),
    yellowTactileMat,
  );
  tactileLine.rotation.x = -Math.PI / 2;
  tactileLine.position.set(-2.12, platformH + 0.022, STATION_BOARDING_LZ);
  root.add(tactileLine);

  const boardGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.1,
    }),
  );
  trackedEmissives.push({
    mat: boardGlowMat,
    baseColor: new THREE.Color(0x0ea5e9),
    dayIntensity: 0.38,
    nightIntensity: 1.15,
  });
  const boardingPad = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.1, 2.6)),
    boardGlowMat,
  );
  boardingPad.rotation.x = -Math.PI / 2;
  boardingPad.position.set(
    STATION_BOARDING_LX - 0.2,
    platformH + 0.026,
    STATION_BOARDING_LZ,
  );
  root.add(boardingPad);

  // 乗車口案内ボード（ホーム頭上吊り下げ表示）
  const boardSignTex = trackTex(
    createStationSignTexture(
      `③ のりば（${spec.destinationLabel}）`,
      'でんしゃが とまったら のろう！',
      '#10b981',
      maxAnisotropy,
    ),
  );
  const boardSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: boardSignTex,
      emissiveMap: boardSignTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.4,
      roughness: 0.4,
      metalness: 0.08,
    }),
  );
  trackedEmissives.push({
    mat: boardSignMat,
    baseColor: new THREE.Color(0xffffff),
    dayIntensity: 0.32,
    nightIntensity: 1.0,
  });
  const boardSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.72, 2.95)),
    [
      boardSignMat,
      boardSignMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
    ],
  );
  boardSign.position.set(-3.1, platformH + 2.95, STATION_BOARDING_LZ);
  root.add(boardSign);

  // =========================================================================
  // 3. 分離済み station_only_lite.glb ＆ train_car_lite.glb の非同期ロード
  // =========================================================================
  const applyNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    for (let i = 0; i < trackedEmissives.length; i += 1) {
      const te = trackedEmissives[i];
      const intensity =
        te.dayIntensity +
        (te.nightIntensity - te.dayIntensity) * currentNightFactor;
      if (intensity > 0.005) {
        te.mat.emissive.copy(te.baseColor);
        te.mat.emissiveIntensity = intensity;
      } else {
        te.mat.emissive.copy(UNLIT_COLOR);
        te.mat.emissiveIntensity = 0;
      }
    }
  };
  applyNightFactor(0);

  const attachLightEmissiveClone = (cloned: THREE.Object3D): void => {
    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = false;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      let changed = false;
      const nextMats = mats.map((m) => {
        if (
          m instanceof THREE.MeshStandardMaterial &&
          m.name.toLowerCase().includes('light')
        ) {
          const c = m.clone();
          clonedMaterials.push(c);
          trackedEmissives.push({
            mat: c,
            baseColor: new THREE.Color(0xfff1d6),
            dayIntensity: 0.22,
            nightIntensity: 1.35,
          });
          changed = true;
          return c;
        }
        return m;
      });
      if (changed) {
        obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
      }
    });
  };

  let stationModelWrap: THREE.Group | null = null;
  // 独立して線路（ローカル Z 軸）上を移動する電車コンテナ
  const trainCarMover = new THREE.Group();
  trainCarMover.name = `TrainCarMover_${prefix}`;
  trainCarMover.position.set(0, -stationRawMinY * scale, TRAIN_AWAY_ENTER_LZ);
  trainCarMover.visible = false;
  root.add(trainCarMover);

  let trainCarModelWrap: THREE.Group | null = null;

  loadSharedStationOnlyTemplate(maxAnisotropy)
    .then((tpl) => {
      if (isDisposed) return;
      stationRawMinY = tpl.rawMinY;
      const cloned = tpl.scene.clone(true);
      attachLightEmissiveClone(cloned);

      const wrap = new THREE.Group();
      wrap.name = `StationOnlyGlbWrap_${prefix}`;
      wrap.scale.setScalar(scale);
      wrap.position.set(0, -stationRawMinY * scale, 0);
      wrap.add(cloned);
      root.add(wrap);
      stationModelWrap = wrap;

      // 同一原点で書き出された電車モデルも駅底面基準 Y へ厳密同期
      trainCarMover.position.y = -stationRawMinY * scale;
      applyNightFactor(currentNightFactor);
      options.onReady?.();
    })
    .catch((err: unknown) => {
      console.warn('[TrainStation] Failed to load station_only_lite.glb:', err);
    });

  loadSharedTrainCarTemplate(maxAnisotropy)
    .then((tpl) => {
      if (isDisposed) return;
      const cloned = tpl.scene.clone(true);
      attachLightEmissiveClone(cloned);

      const wrap = new THREE.Group();
      wrap.name = `TrainCarGlbWrap_${prefix}`;
      wrap.scale.setScalar(scale);
      wrap.add(cloned);
      trainCarMover.add(wrap);
      trainCarModelWrap = wrap;
      applyNightFactor(currentNightFactor);
    })
    .catch((err: unknown) => {
      console.warn('[TrainStation] Failed to load train_car_lite.glb:', err);
    });

  // =========================================================================
  // 4. 自動改札機 ＆ 動く電車（入線・停車・発車・到着待機）ランタイム制御
  // =========================================================================
  let trainState: StationTrainState = 'away';
  let trainStateTimer = 0;
  let trainOffsetLz = TRAIN_AWAY_ENTER_LZ;
  let trainDeparturePassive = false;

  let gateOpen01 = 0;
  let gateOpenHoldTimer = 0;
  let gateBlockedFlashTimer = 0;
  let lastGateBlockedToastMs = -10000;
  let lastGatePassSoundMs = -10000;
  let gateColliderEnabled = true;

  const invCos = Math.cos(-spec.rotationY);
  const invSin = Math.sin(-spec.rotationY);
  const pulseClock = { sec: 0 };

  const runtimeState: TrainStationRuntimeState = {
    trainState: 'away',
    trainOffsetLz: TRAIN_AWAY_ENTER_LZ,
    isGateOpen: false,
    isPlayerNearGate: false,
    isPlayerOnPlatform: false,
    isPlayerInConcourse: false,
  };

  const applyTrainTransform = (): void => {
    trainCarMover.position.z = trainOffsetLz;
    trainCarMover.visible =
      trainState !== 'away' &&
      trainOffsetLz > TRAIN_AWAY_ENTER_LZ - 2 &&
      trainOffsetLz < TRAIN_DEPART_EXIT_LZ + 2;
  };

  const setGateBarrierEnabled = (enabled: boolean): void => {
    if (gateColliderEnabled === enabled) return;
    gateColliderEnabled = enabled;
    collisionWorld.setColliderEnabled(gateBarrierColliderId, enabled);
  };

  const requestTrainArrival = (): void => {
    if (trainState === 'away') {
      trainState = 'arriving';
      trainStateTimer = 0;
      trainOffsetLz = TRAIN_AWAY_ENTER_LZ;
      trainDeparturePassive = false;
      applyTrainTransform();
    } else if (trainState === 'arrived_stay') {
      // 既に停車中ならそのまま乗車待機へ
      trainState = 'stopped';
      trainStateTimer = 0;
      trainOffsetLz = 0;
      applyTrainTransform();
    }
  };

  const startTrainDeparture = (): void => {
    trainState = 'departing';
    trainStateTimer = 0;
    trainOffsetLz = 0;
    trainDeparturePassive = false;
    applyTrainTransform();
  };

  const triggerArrivalStop = (): void => {
    trainState = 'arrived_stay';
    trainStateTimer = 0;
    trainOffsetLz = TRAIN_ARRIVED_GLIDE_START_LZ;
    trainDeparturePassive = false;
    applyTrainTransform();
  };

  const resetStationState = (): void => {
    trainState = 'away';
    trainStateTimer = 0;
    trainOffsetLz = TRAIN_AWAY_ENTER_LZ;
    trainDeparturePassive = false;
    gateOpen01 = 0;
    gateOpenHoldTimer = 0;
    gateBlockedFlashTimer = 0;
    leftFlapPivot.rotation.y = 0;
    rightFlapPivot.rotation.y = 0;
    setGateBarrierEnabled(true);
    applyTrainTransform();
  };

  const tryOpenGateManually = (
    hasTicket: boolean,
    fromPlatformSide: boolean,
  ): 'opened' | 'blocked' => {
    if (fromPlatformSide || hasTicket) {
      gateOpenHoldTimer = Math.max(gateOpenHoldTimer, 2.8);
      setGateBarrierEnabled(false);
      if (!fromPlatformSide && hasTicket && trainState === 'away') {
        requestTrainArrival();
      }
      return 'opened';
    }
    gateBlockedFlashTimer = 1.4;
    return 'blocked';
  };

  const update = (
    dt: number,
    nowMs: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    hasTicket: boolean,
    canInteractOnFoot: boolean,
    callbacks?: TrainStationUpdateCallbacks,
  ): TrainStationRuntimeState => {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    pulseClock.sec += safeDt;

    // プレイヤー座標を駅ローカル (lx, lz) へゼロアロケーション変換
    const relX = playerX - spec.originX;
    const relZ = playerZ - spec.originZ;
    const lx = relX * invCos + relZ * invSin;
    const lz = -relX * invSin + relZ * invCos;
    const platformY = spec.baseGroundY + platformH;
    const onPlatformLevel = Math.abs(playerY - platformY) <= 1.45;

    const isPlayerInConcourse =
      onPlatformLevel &&
      lx >= STATION_PLATFORM_NORTH_EDGE_LX - 0.15 &&
      lx <= -6.5 &&
      lz >= -4.8 &&
      lz <= 4.1;
    const isPlayerOnPlatform =
      onPlatformLevel && lx > -6.35 && lx <= -1.2 && lz >= -43.0 && lz <= 16.0;

    // 自動改札機の近接判定＆安全挟み込み防止判定
    const dGateLx = lx - STATION_GATE_LX;
    const dGateLz = lz - STATION_GATE_LZ;
    const isNearGate =
      canInteractOnFoot &&
      onPlatformLevel &&
      Math.abs(dGateLx) <= 2.35 &&
      Math.abs(dGateLz) <= 1.35;
    const isInGatePinchZone =
      onPlatformLevel && Math.abs(dGateLx) <= 1.45 && Math.abs(dGateLz) <= 1.45;
    const isApproachingFromPlatform = dGateLx > 0.08;

    if (gateBlockedFlashTimer > 0) {
      gateBlockedFlashTimer = Math.max(0, gateBlockedFlashTimer - safeDt);
    }

    if (isNearGate) {
      if (isApproachingFromPlatform || hasTicket) {
        const wasClosed = gateOpenHoldTimer <= 0.05 && gateOpen01 < 0.35;
        gateOpenHoldTimer = 2.4;
        if (wasClosed && nowMs - lastGatePassSoundMs > 1400) {
          lastGatePassSoundMs = nowMs;
          callbacks?.onGatePass?.();
        }
        // 切符を持って改札を通るときに電車が不在なら即座に入線開始
        if (!isApproachingFromPlatform && hasTicket && trainState === 'away') {
          requestTrainArrival();
          callbacks?.onTrainApproaching?.();
        }
      } else if (!isInGatePinchZone || dGateLx < -0.25) {
        // 切符未所持でコンコース側から接近 → 優しく案内＆ゲート閉鎖維持
        if (Math.abs(dGateLx) <= 1.85 && nowMs - lastGateBlockedToastMs > 2800) {
          lastGateBlockedToastMs = nowMs;
          gateBlockedFlashTimer = 1.4;
          callbacks?.onGateBlocked?.();
        }
      }
    }

    if (gateOpenHoldTimer > 0) {
      gateOpenHoldTimer = Math.max(0, gateOpenHoldTimer - safeDt);
    }

    // 安全挟み込み防止: ゲート内側にプレイヤーがいる間は決してコライダーを有効化しない
    const shouldGateBeOpen =
      gateOpenHoldTimer > 0 || (isInGatePinchZone && !gateColliderEnabled);
    setGateBarrierEnabled(!shouldGateBeOpen);

    const targetOpen = shouldGateBeOpen ? 1 : 0;
    const openSpeed = targetOpen > gateOpen01 ? 7.5 : 4.2;
    if (gateOpen01 < targetOpen) {
      gateOpen01 = Math.min(targetOpen, gateOpen01 + safeDt * openSpeed);
    } else if (gateOpen01 > targetOpen) {
      gateOpen01 = Math.max(targetOpen, gateOpen01 - safeDt * openSpeed);
    }

    // フラップ扉を滑らかに開閉（+X 方向へスイング収納）
    const flapAngle = gateOpen01 * 1.38;
    leftFlapPivot.rotation.y = -flapAngle;
    rightFlapPivot.rotation.y = flapAngle;

    // 改札ランプ色更新（開通: 鮮やかな緑 / 未所持ブロック: 赤点滅 / 待機: スカイブルー）
    if (shouldGateBeOpen) {
      gateLampMat.color.setHex(0x22c55e);
      gateLampMat.emissive.setHex(0x22c55e);
      gateLampMat.emissiveIntensity = 1.1;
    } else if (gateBlockedFlashTimer > 0) {
      const blink = Math.sin(pulseClock.sec * 18) > 0;
      gateLampMat.color.setHex(blink ? 0xef4444 : 0xf59e0b);
      gateLampMat.emissive.setHex(blink ? 0xef4444 : 0xd97706);
      gateLampMat.emissiveIntensity = blink ? 1.35 : 0.65;
    } else if (hasTicket) {
      gateLampMat.color.setHex(0x34d399);
      gateLampMat.emissive.setHex(0x10b981);
      gateLampMat.emissiveIntensity = 0.85;
    } else {
      gateLampMat.color.setHex(0x38bdf8);
      gateLampMat.emissive.setHex(0x0284c7);
      gateLampMat.emissiveIntensity = 0.65;
    }

    // ガイド矢印の強調（次のステップがひと目でわかる）
    const pulse = 0.72 + 0.28 * Math.sin(pulseClock.sec * 4.5);
    arrowTicketMat.opacity = !hasTicket && isPlayerInConcourse ? pulse : 0.25;
    arrowGateMat.opacity = hasTicket && isPlayerInConcourse ? pulse : 0.25;
    arrowBoardMat.opacity = hasTicket && isPlayerOnPlatform ? pulse : 0.25;

    // ホームに進入したタイミングで電車が未入線なら自動で入線させる
    if (isPlayerOnPlatform && trainState === 'away' && hasTicket) {
      requestTrainArrival();
      callbacks?.onTrainApproaching?.();
    }

    // 動く電車アニメーション更新（ローカル Z 軸走行）
    if (trainState === 'arriving') {
      trainStateTimer += safeDt;
      const t = Math.min(1, trainStateTimer / TRAIN_ARRIVE_DURATION_SEC);
      // 滑らかな減速（3次イーズアウト）でホームへ入線・停車
      const eased = 1 - (1 - t) * (1 - t) * (1 - t);
      trainOffsetLz = TRAIN_AWAY_ENTER_LZ * (1 - eased);
      applyTrainTransform();
      if (t >= 1) {
        trainState = 'stopped';
        trainStateTimer = 0;
        trainOffsetLz = 0;
        applyTrainTransform();
        callbacks?.onTrainArrived?.();
      }
    } else if (trainState === 'departing') {
      trainStateTimer += safeDt;
      const t = Math.min(1, trainStateTimer / TRAIN_DEPART_DURATION_SEC);
      // 滑らかな加速（2.2乗イーズイン）で先頭 +Z 方向へ発車
      const eased = Math.pow(t, 2.2);
      trainOffsetLz = TRAIN_DEPART_EXIT_LZ * eased;
      applyTrainTransform();
      if (t >= 1) {
        trainState = 'away';
        trainStateTimer = 0;
        trainOffsetLz = TRAIN_AWAY_ENTER_LZ;
        trainDeparturePassive = false;
        applyTrainTransform();
      }
    } else if (trainState === 'arrived_stay') {
      trainStateTimer += safeDt;
      if (trainStateTimer <= TRAIN_ARRIVED_GLIDE_SEC) {
        const g = Math.min(1, trainStateTimer / TRAIN_ARRIVED_GLIDE_SEC);
        const eased = 1 - (1 - g) * (1 - g);
        trainOffsetLz = TRAIN_ARRIVED_GLIDE_START_LZ * (1 - eased);
      } else {
        trainOffsetLz = 0;
      }
      applyTrainTransform();
      // 降車後、プレイヤーがホームを離れてしばらくしたら自然に走り去る（次の乗車でまた入線を楽しめる）
      if (
        (!isPlayerOnPlatform && trainStateTimer >= TRAIN_ARRIVED_STAY_MIN_SEC) ||
        (!isPlayerOnPlatform &&
          !isPlayerInConcourse &&
          trainStateTimer >= 3.2) ||
        trainStateTimer >= TRAIN_ARRIVED_STAY_MAX_SEC
      ) {
        if (!hasTicket || !isPlayerOnPlatform) {
          trainState = 'departing';
          trainStateTimer = 0;
          trainOffsetLz = 0;
          trainDeparturePassive = true;
          applyTrainTransform();
        }
      }
    } else if (trainState === 'stopped') {
      trainOffsetLz = 0;
      applyTrainTransform();
      // プレイヤーが駅から遠く離れたら次の訪問時に入線演出を楽しめるよう静かにリセット
      if (!isPlayerOnPlatform && !isPlayerInConcourse && lx < -22) {
        trainStateTimer += safeDt;
        if (trainStateTimer >= 8.0) {
          trainState = 'departing';
          trainStateTimer = 0;
          trainDeparturePassive = true;
        }
      } else {
        trainStateTimer = 0;
      }
    } else {
      // 'away'
      if (trainDeparturePassive) {
        trainDeparturePassive = false;
      }
      applyTrainTransform();
    }

    // 乗車口床パッドの色を電車停車状態に同期
    if (trainState === 'stopped' || trainState === 'arrived_stay') {
      boardGlowMat.color.setHex(hasTicket ? 0x34d399 : 0x38bdf8);
    } else if (trainState === 'arriving') {
      boardGlowMat.color.setHex(0xfacc15);
    } else {
      boardGlowMat.color.setHex(0x38bdf8);
    }

    runtimeState.trainState = trainState;
    runtimeState.trainOffsetLz = trainOffsetLz;
    runtimeState.isGateOpen = shouldGateBeOpen;
    runtimeState.isPlayerNearGate = isNearGate;
    runtimeState.isPlayerOnPlatform = isPlayerOnPlatform;
    runtimeState.isPlayerInConcourse = isPlayerInConcourse;
    return runtimeState;
  };

  const getTrainWorldCenter = (out: THREE.Vector3): THREE.Vector3 => {
    const world = localToWorldXZ(spec, 0, trainOffsetLz - 4.0);
    return out.set(world.x, spec.baseGroundY + platformH + 1.4, world.z);
  };

  const layout = computeTrainStationLayout(spec);

  return {
    group: root,
    ticketMachinePos: layout.ticketMachinePos,
    ticketGatePos: layout.ticketGatePos,
    boardingPos: layout.boardingPos,
    arrivalSpawnPose: layout.arrivalSpawnPose,
    entranceSignPos: layout.entranceSignPos,
    minimapRect: layout.minimapRect,
    setNightFactor: applyNightFactor,
    update,
    tryOpenGateManually,
    requestTrainArrival,
    startTrainDeparture,
    triggerArrivalStop,
    resetStationState,
    getTrainState: () => trainState,
    getTrainWorldCenter,
    dispose: () => {
      isDisposed = true;
      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      for (const id of surfaceIds) {
        collisionWorld.removeWalkableSurface(id);
      }
      if (stationModelWrap) {
        stationModelWrap.removeFromParent();
        stationModelWrap = null;
      }
      if (trainCarModelWrap) {
        trainCarModelWrap.removeFromParent();
        trainCarModelWrap = null;
      }
      trainCarMover.removeFromParent();
      for (const m of clonedMaterials) {
        m.dispose();
      }
      clonedMaterials.length = 0;
      for (const g of ownedGeos) {
        g.dispose();
      }
      for (const m of ownedMats) {
        m.dispose();
      }
      for (const t of ownedTexs) {
        t.dispose();
      }
      root.removeFromParent();
    },
  };
}
