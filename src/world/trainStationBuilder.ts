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

export const TRAIN_STATION_GLB_URL = resolvePublicAssetUrl(
  'assets/train/train_station_merged_lite.glb',
);

/**
 * PHASE 6-TRAIN1a:
 * train_station_merged_lite.glb（4 DC / 59,443 tris / transmission なし）の配置基準寸法。
 * - 元GLB変換後 BBox: X∈[-20.87, +17.68], Y∈[-3.16, +7.81], Z∈[-62.90, +22.68]
 * - プラットフォーム床面: rawY ≈ -1.32 / 軌道底面: rawY ≈ -3.16
 * - scale = 0.72 適用時: 車両幅 2.45m（ゆりかもめ実寸 2.49m 相当）・ホーム高 1.325m・全長 61.6m × 奥行 27.8m
 */
export const TRAIN_STATION_SCALE = 0.72;
const RAW_STATION_MIN_Y = -3.16;
const RAW_PLATFORM_FLOOR_Y = -1.32;
export const TRAIN_STATION_PLATFORM_HEIGHT =
  (RAW_PLATFORM_FLOOR_Y - RAW_STATION_MIN_Y) * TRAIN_STATION_SCALE; // ≈ 1.325m

export interface TrainStationPlacementSpec {
  /** コライダー・ノード識別用プレフィックス（例: 'city_train_station' / 'takeshiba_train_station'） */
  readonly idPrefix: string;
  /** 駅名表示（案内看板・券売機画面用） */
  readonly stationName: string;
  /** 行き先表示（例: '竹芝エリアゆき' / '中央駅ゆき'） */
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

export interface TrainStationHandle {
  readonly group: THREE.Group;
  readonly ticketMachinePos: TrainStationWorldPoint;
  readonly boardingPos: TrainStationWorldPoint;
  readonly arrivalSpawnPose: TrainStationSpawnPose;
  readonly entranceSignPos: TrainStationWorldPoint;
  readonly minimapRect: TrainStationMinimapRect;
  readonly setNightFactor: (factor: number) => void;
  readonly dispose: () => void;
}

/** 既存市街地・中央駅（竹芝線ホーム）の確定配置（南外周道路外側歩道 Z=142..146 のすぐ南・駅前ロータリー正面） */
export const CITY_TRAIN_STATION_SPEC: TrainStationPlacementSpec = {
  idPrefix: 'city_train_station',
  stationName: '中央駅（竹芝線）',
  destinationLabel: '竹芝エリアゆき',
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
  destinationLabel: '中央駅ゆき',
  fareYen: 200,
  originX: -12.0,
  originZ: 76.0,
  baseGroundY: 0.06,
  rotationY: -Math.PI / 2,
  scale: TRAIN_STATION_SCALE,
};

interface CachedStationTemplate {
  scene: THREE.Group;
  rawMinY: number;
}

interface TrackedStationEmissive {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  dayIntensity: number;
  nightIntensity: number;
}

let cachedStationPromise: Promise<CachedStationTemplate> | null = null;
let cachedStationTemplate: CachedStationTemplate | null = null;

const UNLIT_COLOR = new THREE.Color(0x000000);

function sanitizeStationTemplate(root: THREE.Group, maxAnisotropy: number): void {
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
        m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, 0.84);
        if (m.map) m.map.anisotropy = aniso;
        if (m.normalMap) m.normalMap.anisotropy = aniso;
        if (m.roughnessMap) m.roughnessMap.anisotropy = aniso;
        if (m.emissiveMap) m.emissiveMap.anisotropy = aniso;
        m.needsUpdate = true;
      }
    }
  });
}

/**
 * train_station_merged_lite.glb を 1 回だけロードし、ジオメトリ＆テクスチャを共有テンプレートとして保持する。
 * 竹芝側の帰還駅ではこのテンプレートをクローン再利用するため、追加 VRAM をほぼゼロに抑えられる。
 */
export function loadSharedTrainStationTemplate(
  maxAnisotropy: number,
): Promise<CachedStationTemplate> {
  if (cachedStationTemplate) {
    return Promise.resolve(cachedStationTemplate);
  }
  if (!cachedStationPromise) {
    cachedStationPromise = getGltfLoader()
      .loadAsync(TRAIN_STATION_GLB_URL)
      .then((gltf) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        sanitizeStationTemplate(root, maxAnisotropy);
        const box = new THREE.Box3().setFromObject(root);
        const rawMinY = Number.isFinite(box.min.y) ? box.min.y : RAW_STATION_MIN_Y;
        const tpl: CachedStationTemplate = { scene: root, rawMinY };
        cachedStationTemplate = tpl;
        return tpl;
      })
      .catch((err) => {
        cachedStationPromise = null;
        throw err;
      });
  }
  return cachedStationPromise;
}

/** 共有キャッシュの完全破棄（エンジン dispose 時） */
export function disposeSharedTrainStationTemplate(): void {
  if (!cachedStationTemplate) {
    cachedStationPromise = null;
    return;
  }
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTexs = new Set<THREE.Texture>();
  cachedStationTemplate.scene.traverse((obj) => {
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
  cachedStationTemplate = null;
  cachedStationPromise = null;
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
  readonly boardingPos: TrainStationWorldPoint;
  readonly arrivalSpawnPose: TrainStationSpawnPose;
  readonly entranceSignPos: TrainStationWorldPoint;
  readonly minimapRect: TrainStationMinimapRect;
}

const STATION_RAMP_CENTER_LZ = -0.85;
const STATION_ARCH_LX = -15.55;
const STATION_TICKET_LX = -9.8;
const STATION_TICKET_LZ = 2.35;
const STATION_BOARDING_LX = -2.45;
const STATION_BOARDING_LZ = -0.85;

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
  const boardingWorldXZ = localToWorldXZ(
    spec,
    STATION_BOARDING_LX - 0.35,
    STATION_BOARDING_LZ,
  );
  const arrivalWorldXZ = localToWorldXZ(spec, -6.4, STATION_BOARDING_LZ);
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
    boardingPos: {
      x: boardingWorldXZ.x,
      y: spec.baseGroundY + platformH,
      z: boardingWorldXZ.z,
    },
    arrivalSpawnPose: {
      x: arrivalWorldXZ.x,
      y: spec.baseGroundY + platformH,
      z: arrivalWorldXZ.z,
      // ホーム出口（北 -Z 方向）を向く
      yaw: Math.PI,
    },
    entranceSignPos: {
      x: entranceWorldXZ.x,
      y: spec.baseGroundY,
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

function createStationSignTexture(
  title: string,
  subtitle: string,
  accentColor: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 0, 512, 22);
    ctx.fillRect(0, 174, 512, 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 28, 496, 138);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 46px "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 76);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 30px "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.fillText(subtitle, 256, 132);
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
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c2340';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, 256, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('きっぷうりば', 128, 25);

    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(20, 68, 216, 108);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 68, 216, 108);

    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(destinationLabel, 128, 104);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText(`¥${fareYen}`, 128, 148);

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(36, 196, 184, 38);
    ctx.fillStyle = '#052e16';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('タッチして購入', 128, 215);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * 駅ホーム＆停車電車（train_station_merged_lite.glb）＋入口スロープ階段＋自動券売機＋案内サインを構築し、
 * 歩行可能サーフェス・列車/線路転落防止 OBB コライダーを登録する。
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
  ): void => {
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
  // 入口スロープ＆階段（外周歩道/広場 lx=-15.6 Y=0 -> ホームコンコース lx=-11.2 Y=platformH）
  addLocalSurface('entrance_ramp', -15.6, -11.2, -3.1, 1.4, 'localX', 0, platformH, false);
  // メインホーム床面（西ホーム全域・階段上端と重ねて継ぎ目ゼロ）
  addLocalSurface('platform_main', -11.4, -1.58, -42.5, 15.8, 'none', platformH, platformH, false);
  // 券売機前のコンコース張出し床（lx∈[-13.5, -11.2], lz∈[1.2, 4.6]）
  addLocalSurface('platform_ticket_bay', -13.4, -11.2, 1.2, 4.4, 'none', platformH, platformH, false);

  // 車両進入防止ガード（入口スロープ前・車がホームへ乗り上げるのを防止、徒歩は通過可能）
  addLocalCollider('veh_guard_entrance', -15.8, -14.8, -3.4, 1.7, 0, 2.0, true);
  // 入口左右のホーム縁ガード（歩道からホーム側面へのめり込み防止）
  addLocalCollider('front_wall_left', -15.2, -13.6, -44.0, -3.2, 0, 3.6, false);
  addLocalCollider('front_wall_right', -15.2, -13.6, 1.5, 16.4, 0, 3.6, false);
  // 停車電車本体（ホーム端 lx=-1.58 のすぐ先に列車側面 lx=-1.22、接触しつつめり込まない）
  addLocalCollider('train_body', -1.35, 1.45, -31.5, 11.6, 0, 4.2, false);
  // 列車前後の線路転落防止ガード（ホーム端から軌道へ落ちない安全壁）
  addLocalCollider('track_guard_east', -1.5, 12.6, -44.8, -31.4, 0, 2.6, false);
  addLocalCollider('track_guard_west', -1.5, 12.6, 11.5, 16.4, 0, 2.6, false);
  // 反対側（南側）線路＆対向ホーム外周の安全封鎖
  addLocalCollider('far_side_block', 1.4, 12.8, -31.5, 11.6, 0, 4.5, false);
  // ホーム両端エンドガード
  addLocalCollider('end_guard_east', -15.0, -1.4, -44.6, -42.6, 0, 2.6, false);
  addLocalCollider('end_guard_west', -15.0, -1.4, 15.7, 16.8, 0, 2.6, false);

  // =========================================================================
  // 2. 軽量プロシージャル設備（入口スロープ階段・自動券売機・案内サイン・乗車口ガイド）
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
      color: 0xb8c4d0,
      roughness: 0.34,
      metalness: 0.78,
      envMapIntensity: 0.88,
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

  // 2-A. 入口バリアフリースロープ＆ステップ（lx=-15.6 -> -11.2, lz=-3.1..1.4）
  const rampLen = 4.4;
  const rampW = 4.5;
  const rampCenterLx = -13.4;
  const rampCenterLz = -0.85;
  const rampSlopeAngle = Math.atan2(platformH, rampLen);
  const rampHyp = Math.hypot(rampLen, platformH);

  // 傾斜スロープ床板（左半分バリアフリー・右半分ステップ付きに見える一体造形）
  const rampDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rampHyp, 0.16, rampW)),
    concreteMat,
  );
  rampDeck.position.set(rampCenterLx, platformH * 0.5 - 0.06, rampCenterLz);
  rampDeck.rotation.z = rampSlopeAngle;
  rampDeck.receiveShadow = true;
  root.add(rampDeck);

  // スロープ下部土台ブロック（横から見ても宙に浮かないソリッド基礎）
  const rampBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rampLen * 0.55, platformH * 0.65, rampW - 0.04)),
    concreteMat,
  );
  rampBase.position.set(-12.4, platformH * 0.325, rampCenterLz);
  rampBase.receiveShadow = true;
  root.add(rampBase);

  // 左右手すりバー（2本のみ・軽量）
  for (const sideSign of [-1, 1]) {
    const railLz = rampCenterLz + sideSign * (rampW * 0.5 - 0.1);
    const rail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(rampHyp, 0.07, 0.07)),
      silverMetalMat,
    );
    rail.position.set(rampCenterLx, platformH * 0.5 + 0.88, railLz);
    rail.rotation.z = rampSlopeAngle;
    root.add(rail);
    for (const postLx of [-15.3, -13.4, -11.5]) {
      const t = (postLx - -15.6) / rampLen;
      const py = t * platformH;
      const post = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.92, 6)),
        darkMetalMat,
      );
      post.position.set(postLx, py + 0.46, railLz);
      root.add(post);
    }
  }

  // 2-B. 駅入口案内アーチ看板（歩道・広場側からすぐ見える位置 lx=-15.5, lz=-0.85）
  const signTex = trackTex(
    createStationSignTexture(
      `🚃 ${spec.stationName}`,
      `${spec.destinationLabel} / 運賃 ¥${spec.fareYen}`,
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

  const archLx = -15.55;
  for (const postLz of [-3.05, 1.35]) {
    const pillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.2, 3.6, 0.2)),
      darkMetalMat,
    );
    pillar.position.set(archLx, 1.8, postLz);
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
  signBox.position.set(archLx, 3.35, rampCenterLz);
  root.add(signBox);

  // 2-C. 日本式 自動券売機（コンコース右側 lx=-9.8, lz=2.3, 入口通路側 -Z 向き）
  const ticketLx = -9.8;
  const ticketLz = 2.35;
  const ticketGroup = new THREE.Group();
  ticketGroup.position.set(ticketLx, platformH, ticketLz);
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
    dayIntensity: 0.28,
    nightIntensity: 0.92,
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
    dayIntensity: 0.48,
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

  // 券売機本体コライダー（操作しやすいよう実寸のみ）
  addLocalCollider(
    'ticket_machine',
    ticketLx - 0.62,
    ticketLx + 0.62,
    ticketLz - 0.42,
    ticketLz + 0.42,
    platformH,
    platformH + 2.0,
    false,
  );

  // 2-D. 乗車口ホーム床マーカー＆点字ガイドライン（電車ドア直前 lx=-2.35, lz=-0.85）
  const boardingLx = -2.45;
  const boardingLz = -0.85;
  const tactileLine = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.32, 16.0)),
    yellowTactileMat,
  );
  tactileLine.rotation.x = -Math.PI / 2;
  tactileLine.position.set(-2.12, platformH + 0.022, boardingLz);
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
    dayIntensity: 0.35,
    nightIntensity: 1.15,
  });
  const boardingPad = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.1, 2.6)),
    boardGlowMat,
  );
  boardingPad.rotation.x = -Math.PI / 2;
  boardingPad.position.set(boardingLx - 0.2, platformH + 0.026, boardingLz);
  root.add(boardingPad);

  // 乗車口案内ボード（ホーム頭上吊り下げ表示）
  const boardSignTex = trackTex(
    createStationSignTexture(
      `🚪 乗車口（${spec.destinationLabel}）`,
      'きっぷを持ってここへ',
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
    dayIntensity: 0.3,
    nightIntensity: 1.0,
  });
  const boardSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.72, 2.75)),
    [
      boardSignMat,
      boardSignMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
    ],
  );
  boardSign.position.set(-3.1, platformH + 2.95, boardingLz);
  root.add(boardSign);

  // =========================================================================
  // 3. train_station_merged_lite.glb 本体の非同期ロード＆テンプレート共有配置
  // =========================================================================
  const applyNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    for (let i = 0; i < trackedEmissives.length; i += 1) {
      const te = trackedEmissives[i];
      const intensity =
        te.dayIntensity + (te.nightIntensity - te.dayIntensity) * currentNightFactor;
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

  let stationModelWrap: THREE.Group | null = null;
  loadSharedTrainStationTemplate(maxAnisotropy)
    .then((tpl) => {
      if (isDisposed) return;
      const cloned = tpl.scene.clone(true);
      // 昼夜エミッシブ制御を駅インスタンスごとに独立させるため Light_Texture マテリアルのみ軽量複製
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
              dayIntensity: 0.15,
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

      const wrap = new THREE.Group();
      wrap.name = `TrainStationGlbWrap_${prefix}`;
      wrap.scale.setScalar(scale);
      wrap.position.set(0, -tpl.rawMinY * scale, 0);
      wrap.add(cloned);
      root.add(wrap);
      stationModelWrap = wrap;
      applyNightFactor(currentNightFactor);
      options.onReady?.();
    })
    .catch((err: unknown) => {
      console.warn('[TrainStation] Failed to load station GLB:', err);
    });

  // =========================================================================
  // 4. ワールド座標のインタラクトポイント・到着スポーン・ミニマップ矩形を確定
  // =========================================================================
  const layout = computeTrainStationLayout(spec);

  return {
    group: root,
    ticketMachinePos: layout.ticketMachinePos,
    boardingPos: layout.boardingPos,
    arrivalSpawnPose: layout.arrivalSpawnPose,
    entranceSignPos: layout.entranceSignPos,
    minimapRect: layout.minimapRect,
    setNightFactor: applyNightFactor,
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
