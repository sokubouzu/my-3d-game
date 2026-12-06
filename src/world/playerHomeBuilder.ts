import * as THREE from 'three';
import { CITY_METRICS, type CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr, mergeSimpleGeometries } from './infraGeometry';
import {
  isSharedPbrTexture,
  samplePeriodicNoise,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';

export interface HomeMinimapRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly garageMinX: number;
  readonly garageMaxX: number;
  readonly garageMinZ: number;
  readonly garageMaxZ: number;
  readonly iconX: number;
  readonly iconZ: number;
}

export interface PlayerHomeMetrics {
  readonly lotOrigin: { readonly x: number; readonly y: number; readonly z: number };
  readonly lotBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly baseY: number;
  };
  readonly houseInteriorBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly floorY: number;
    readonly ceilingY: number;
  };
  readonly garageInteriorBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly floorY: number;
    readonly ceilingY: number;
  };
  readonly garageBayPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly garageDrivewayZone: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garageParkDetectBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garagePanelPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly garageInteriorPanelPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly garageSafeDismountPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly frontDoorCenter: { readonly x: number; readonly y: number; readonly z: number };
  readonly homeFrontSpawnPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly homeDrivewayRoadPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly homeBedInteractPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly homeBedSpawnPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly minimapRect: HomeMinimapRect;
}

const SW_Y = CITY_METRICS.sidewalkHeight; // 0.12
const LOT_ORIGIN_X = -41.8;
const LOT_ORIGIN_Z = -20.8;

/**
 * PHASE 5-HOME1: 西ニュータウン住宅区画（lot_nw_milestone 差し替え）の主人公の自宅＆マイガレージ基準座標。
 * すべての室内判定・ガレージ判定・ミニマップ・セーブ復帰・雨宿り判定がこの単一ソースを参照する。
 */
export const PLAYER_HOME_METRICS: PlayerHomeMetrics = {
  lotOrigin: { x: LOT_ORIGIN_X, y: SW_Y, z: LOT_ORIGIN_Z },
  lotBounds: {
    minX: -52.4,
    maxX: -31.2,
    minZ: -29.4,
    maxZ: -12.2,
    baseY: SW_Y,
  },
  houseInteriorBounds: {
    minX: LOT_ORIGIN_X - 3.56, // -45.36
    maxX: LOT_ORIGIN_X + 9.16, // -32.64
    minZ: LOT_ORIGIN_Z - 6.56, // -27.36
    maxZ: LOT_ORIGIN_Z + 2.56, // -18.24
    floorY: SW_Y + 0.12, // 0.24
    ceilingY: SW_Y + 3.22, // 3.34
  },
  garageInteriorBounds: {
    minX: LOT_ORIGIN_X - 9.96, // -51.76
    maxX: LOT_ORIGIN_X - 4.04, // -45.84
    minZ: LOT_ORIGIN_Z - 6.56, // -27.36
    maxZ: LOT_ORIGIN_Z + 1.76, // -19.04
    floorY: SW_Y + 0.005, // 0.125
    ceilingY: SW_Y + 3.26, // 3.38
  },
  garageBayPose: {
    x: LOT_ORIGIN_X - 7.0, // -48.8
    y: SW_Y + 0.005, // 0.125
    z: LOT_ORIGIN_Z - 2.6, // -23.4
    yaw: 0, // 南向き (+Z) でそのまま西大通りへ発進可能
  },
  garageDrivewayZone: {
    minX: LOT_ORIGIN_X - 10.4, // -52.2
    maxX: LOT_ORIGIN_X - 3.8, // -45.6
    minZ: LOT_ORIGIN_Z - 6.6, // -27.4
    maxZ: LOT_ORIGIN_Z + 7.8, // -13.0
  },
  garageParkDetectBounds: {
    minX: LOT_ORIGIN_X - 9.9, // -51.7
    maxX: LOT_ORIGIN_X - 4.1, // -45.9
    minZ: LOT_ORIGIN_Z - 6.5, // -27.3
    maxZ: LOT_ORIGIN_Z + 3.4, // -17.4
  },
  garagePanelPos: {
    x: LOT_ORIGIN_X - 4.12, // -45.92
    y: SW_Y,
    z: LOT_ORIGIN_Z + 2.08, // -18.72
  },
  garageInteriorPanelPos: {
    x: LOT_ORIGIN_X - 4.15, // -45.95
    y: SW_Y + 0.005,
    z: LOT_ORIGIN_Z - 2.4, // -23.2
  },
  garageSafeDismountPose: {
    x: LOT_ORIGIN_X - 4.85, // -46.65
    y: SW_Y + 0.005,
    z: LOT_ORIGIN_Z - 2.4, // -23.2
    yaw: -Math.PI * 0.5,
  },
  frontDoorCenter: {
    x: LOT_ORIGIN_X + 2.2, // -39.6
    y: SW_Y + 0.06,
    z: LOT_ORIGIN_Z + 2.68, // -18.12
  },
  homeFrontSpawnPose: {
    x: LOT_ORIGIN_X + 2.2, // -39.6
    y: SW_Y,
    z: LOT_ORIGIN_Z + 6.8, // -14.0 (玄関前アプローチ上)
    yaw: 0, // 南の大通り向き
  },
  homeDrivewayRoadPose: {
    x: LOT_ORIGIN_X - 7.0, // -48.8
    y: 0,
    z: -3.2, // 西大通り北側車線（ガレージ正面）
    yaw: Math.PI, // 北向き（ガレージ方向）
  },
  homeBedInteractPos: {
    x: LOT_ORIGIN_X - 0.55, // -42.35
    y: SW_Y + 0.12,
    z: LOT_ORIGIN_Z - 4.2, // -25.0
  },
  homeBedSpawnPose: {
    x: LOT_ORIGIN_X - 0.3, // -42.1
    y: SW_Y + 0.12,
    z: LOT_ORIGIN_Z - 4.2, // -25.0
    yaw: Math.PI * 0.5, // リビング向き
  },
  minimapRect: {
    minX: LOT_ORIGIN_X - 10.2, // -52.0
    maxX: LOT_ORIGIN_X + 9.4, // -32.4
    minZ: LOT_ORIGIN_Z - 6.8, // -27.6
    maxZ: LOT_ORIGIN_Z + 2.8, // -18.0
    garageMinX: LOT_ORIGIN_X - 10.2,
    garageMaxX: LOT_ORIGIN_X - 3.8,
    garageMinZ: LOT_ORIGIN_Z - 6.8,
    garageMaxZ: LOT_ORIGIN_Z + 2.0,
    iconX: LOT_ORIGIN_X + 0.6,
    iconZ: LOT_ORIGIN_Z - 2.0,
  },
};

export function isPositionInsideHomeInterior(x: number, z: number): boolean {
  const b = PLAYER_HOME_METRICS.houseInteriorBounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

export function isPositionInsideGarageInterior(x: number, z: number): boolean {
  const b = PLAYER_HOME_METRICS.garageInteriorBounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

export interface PlayerHomeUpdateResult {
  isInsideHome: boolean;
  isInsideGarage: boolean;
  isNearBed: boolean;
  isNearGaragePanel: boolean;
  isDoorOpen: boolean;
  isShutterOpen: boolean;
}

export interface PlayerHomeStats {
  drawCalls: number;
  castShadowCount: number;
  colliderCount: number;
  maxTexturePx: number;
  estimatedVramWithMipmapsMB: number;
}

export interface PlayerHomeHandle {
  group: THREE.Group;
  update: (
    dt: number,
    playerX: number,
    playerZ: number,
    isOnFoot: boolean,
    actorX: number,
    actorZ: number,
    canOpenGarageShutter: boolean,
    out: PlayerHomeUpdateResult,
  ) => void;
  setNightFactor: (factor: number) => void;
  getWettableMaterials: () => readonly THREE.MeshStandardMaterial[];
  getMinimapRect: () => HomeMinimapRect;
  getStats: () => PlayerHomeStats;
  dispose: () => void;
}

export interface PlayerHomeOptions {
  sharedPbr?: SharedPbrTexturePack;
}

// ---------------------------------------------------------------------------
// 軽量手続き型 CanvasTexture 生成群（すべて 128〜512px 以下、ミップ込み計 ~1.88MB）
// ---------------------------------------------------------------------------

function createOakFloorTexture(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b98d5c';
    ctx.fillRect(0, 0, size, size);
    const plankCount = 8;
    const plankH = size / plankCount;
    for (let p = 0; p < plankCount; p += 1) {
      const y0 = p * plankH;
      const tone = ((p * 37) % 19) - 9;
      const r = Math.min(255, Math.max(0, 186 + tone));
      const g = Math.min(255, Math.max(0, 142 + Math.round(tone * 0.8)));
      const b = Math.min(255, Math.max(0, 94 + Math.round(tone * 0.6)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y0, size, plankH);

      // 細かな木目ライン
      for (let i = 0; i < 18; i += 1) {
        const gy = y0 + ((i + 0.5) / 18) * plankH;
        const alpha = 0.04 + ((p * 7 + i * 13) % 7) * 0.012;
        ctx.strokeStyle = i % 3 === 0 ? `rgba(88, 56, 28, ${alpha})` : `rgba(232, 202, 160, ${alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 32; x <= size; x += 32) {
          const wave = Math.sin((x / size) * Math.PI * 2 + p * 1.4 + i * 0.6) * 1.6;
          ctx.lineTo(x, gy + wave);
        }
        ctx.stroke();
      }

      // 横目地
      ctx.fillStyle = 'rgba(72, 48, 24, 0.36)';
      ctx.fillRect(0, y0, size, 2);
      // 縦ジョイント（千鳥配置）
      const jointX = ((p * 173 + 96) % (size - 48)) + 24;
      ctx.fillRect(jointX, y0, 2, plankH);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function createPlasterWallTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const n1 = samplePeriodicNoise(x / size, y / size, 12, 12, 11);
        const n2 = samplePeriodicNoise(x / size, y / size, 32, 32, 43);
        const v = (n1 - 0.5) * 10 + (n2 - 0.5) * 7;
        const idx = (y * size + x) * 4;
        data[idx] = Math.min(255, Math.max(0, Math.round(238 + v)));
        data[idx + 1] = Math.min(255, Math.max(0, Math.round(233 + v)));
        data[idx + 2] = Math.min(255, Math.max(0, Math.round(223 + v)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function createCedarSlatTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#4a3222';
    ctx.fillRect(0, 0, size, size);
    const slatCount = 12;
    const slatW = size / slatCount;
    for (let i = 0; i < slatCount; i += 1) {
      const x0 = i * slatW;
      const shade = ((i * 29) % 15) - 7;
      ctx.fillStyle = `rgb(${112 + shade}, ${76 + Math.round(shade * 0.7)}, ${48 + Math.round(shade * 0.5)})`;
      ctx.fillRect(x0 + 2, 0, slatW - 4, size);
      ctx.fillStyle = 'rgba(32, 18, 10, 0.75)';
      ctx.fillRect(x0, 0, 2.2, size);
      ctx.fillStyle = 'rgba(210, 165, 118, 0.16)';
      ctx.fillRect(x0 + 3, 0, 2.5, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function createGarageShutterTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6f7782';
    ctx.fillRect(0, 0, size, size);
    const ribCount = 16;
    const ribH = size / ribCount;
    for (let i = 0; i < ribCount; i += 1) {
      const y0 = i * ribH;
      const grad = ctx.createLinearGradient(0, y0, 0, y0 + ribH);
      grad.addColorStop(0, '#505761');
      grad.addColorStop(0.22, '#8b94a0');
      grad.addColorStop(0.55, '#767e89');
      grad.addColorStop(0.88, '#5a626d');
      grad.addColorStop(1, '#3e444d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y0, size, ribH);
    }
    // 中央ハンドルバーのアクセント
    ctx.fillStyle = '#2d323a';
    ctx.fillRect(size * 0.38, size - 22, size * 0.24, 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function createHomeNameplateTexture(aniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#1e2633');
    grad.addColorStop(1, '#2f3a4a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d4b47c';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // 家アイコン
    ctx.strokeStyle = '#f8e6bd';
    ctx.fillStyle = '#e8c47a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(40, 68);
    ctx.lineTo(74, 34);
    ctx.lineTo(108, 68);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(50, 68, 48, 30);
    ctx.fillStyle = '#1e2633';
    ctx.fillRect(67, 78, 14, 20);

    // MY HOME テキスト
    ctx.fillStyle = '#fff9ec';
    ctx.font = '800 44px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('MY HOME', 132, 54);

    ctx.fillStyle = '#d9c59c';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('WEST RESIDENTIAL 1-4  •  GARAGE', 134, 92);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function createFabricWeaveTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d9d3c8';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(130, 122, 110, 0.16)' : 'rgba(255, 252, 245, 0.14)';
      ctx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(120, 112, 102, 0.14)' : 'rgba(255, 252, 245, 0.12)';
      ctx.fillRect(x, 0, 2, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function createContactAoTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 6, half, half, half - 2);
    grad.addColorStop(0.0, 'rgba(12, 16, 24, 0.62)');
    grad.addColorStop(0.55, 'rgba(12, 16, 24, 0.34)');
    grad.addColorStop(1.0, 'rgba(12, 16, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * ジオメトリをローカル位置・回転で配置して静的結合配列へ追加する軽量ヘルパー。
 */
function pushBox(
  bucket: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  rotX = 0,
  rotZ = 0,
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX !== 0) g.rotateX(rotX);
  if (rotY !== 0) g.rotateY(rotY);
  if (rotZ !== 0) g.rotateZ(rotZ);
  g.translate(x, y, z);
  bucket.push(g);
}

function pushCylinder(
  bucket: THREE.BufferGeometry[],
  rTop: number,
  rBot: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  rotX = 0,
  rotZ = 0,
): void {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
  if (rotX !== 0) g.rotateX(rotX);
  if (rotZ !== 0) g.rotateZ(rotZ);
  g.translate(x, y, z);
  bucket.push(g);
}

/**
 * PHASE 5-HOME1: 主人公の自宅（シームレス徒歩入室・内装・ベッド）＆マイガレージ（開閉シャッター・駐車ベイ）を構築する。
 *
 * M1 iPad Air (8GB / 60FPS) 最適化仕様:
 * - すべてのメッシュ・ライトで castShadow = false を厳守（リアルタイム影追加 0）
 * - マテリアル別 mergeSimpleGeometries 統合により全体で ~19 DC に集約
 * - テクスチャ最大 512px（ミップ込み約 1.88 MB）＋ 5-G4a/5-G4c 共有 PBR 法線/粗さ再利用
 * - 全静的壁・家具コライダーは root.updateMatrixWorld(true) 後の実 Object3D 行列 (localToWorld) から算出
 * - 毎フレーム更新ループ内での新規オブジェクト確保 0・レイキャスト 0
 */
export function buildPlayerHomeAndGarage(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  options: PlayerHomeOptions = {},
): PlayerHomeHandle {
  const root = new THREE.Group();
  root.name = 'Phase5Home1PlayerHome';
  root.position.set(LOT_ORIGIN_X, SW_Y, LOT_ORIGIN_Z);
  scene.add(root);
  root.updateMatrixWorld(true);

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const sharedPbr = options.sharedPbr;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const wettableMats: THREE.MeshStandardMaterial[] = [];
  const colliderIds: string[] = [];
  const surfaceIds: string[] = [];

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

  // ローカル座標の軸揃え矩形を実 Object3D 行列 (localToWorld) 経由で CollisionWorld へ登録
  const localMinScratch = new THREE.Vector3();
  const localMaxScratch = new THREE.Vector3();

  const registerLocalCollider = (
    suffix: string,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    vehicleOnly = false,
  ): void => {
    localMinScratch.set(minX, minY, minZ);
    localMaxScratch.set(maxX, maxY, maxZ);
    root.localToWorld(localMinScratch);
    root.localToWorld(localMaxScratch);
    const id = `player_home__${suffix}`;
    const cx = (localMinScratch.x + localMaxScratch.x) * 0.5;
    const cz = (localMinScratch.z + localMaxScratch.z) * 0.5;
    const w = Math.abs(localMaxScratch.x - localMinScratch.x);
    const d = Math.abs(localMaxScratch.z - localMinScratch.z);
    const wMinY = Math.min(localMinScratch.y, localMaxScratch.y);
    const wMaxY = Math.max(localMinScratch.y, localMaxScratch.y);
    collisionWorld.upsertCollider(id, cx, cz, w, d, 0, wMinY, wMaxY, vehicleOnly);
    colliderIds.push(id);
  };

  const registerLocalSurface = (
    suffix: string,
    minX: number,
    maxX: number,
    topLocalY: number,
    minZ: number,
    maxZ: number,
    allowVehicle: boolean,
  ): void => {
    localMinScratch.set(minX, topLocalY, minZ);
    localMaxScratch.set(maxX, topLocalY, maxZ);
    root.localToWorld(localMinScratch);
    root.localToWorld(localMaxScratch);
    const id = `player_home__surf_${suffix}`;
    const cx = (localMinScratch.x + localMaxScratch.x) * 0.5;
    const cz = (localMinScratch.z + localMaxScratch.z) * 0.5;
    const w = Math.abs(localMaxScratch.x - localMinScratch.x);
    const d = Math.abs(localMaxScratch.z - localMinScratch.z);
    collisionWorld.upsertWalkableSurface(
      id,
      cx,
      cz,
      w,
      d,
      0,
      'none',
      localMinScratch.y,
      localMaxScratch.y,
      allowVehicle,
    );
    surfaceIds.push(id);
  };

  // =========================================================================
  // 1. 共有手続き型テクスチャ＆PBRマテリアル定義（全テクスチャ <= 512px）
  // =========================================================================
  const oakTex = trackTex(createOakFloorTexture(aniso));
  const plasterTex = trackTex(createPlasterWallTexture(aniso));
  const cedarTex = trackTex(createCedarSlatTexture(aniso));
  const shutterTex = trackTex(createGarageShutterTexture(aniso));
  const signTex = trackTex(createHomeNameplateTexture(aniso));
  const fabricTex = trackTex(createFabricWeaveTexture(aniso));
  const aoTex = trackTex(createContactAoTexture());

  const extPlasterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f0e7,
      map: plasterTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.8,
    }),
  );
  wettableMats.push(extPlasterMat);

  const intPlasterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6f2ea,
      map: plasterTex,
      roughness: 0.9,
      metalness: 0.01,
      envMapIntensity: 0.72,
    }),
  );

  const charcoalSidingMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x2c323b,
        roughness: sharedPbr ? 0.84 : 0.48,
        metalness: 0.36,
      }),
      sharedPbr,
      0.26,
      0.84,
    ),
  );
  wettableMats.push(charcoalSidingMat);

  const cedarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8b998,
      map: cedarTex,
      roughness: 0.76,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );

  const oakFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6ecdc,
      map: oakTex,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.82,
    }),
  );

  const oakFurnitureMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2935e,
      map: oakTex,
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.8,
    }),
  );

  const concreteFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8e9399,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  wettableMats.push(concreteFloorMat);

  const slateTileMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b515b,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.82,
    }),
  );
  wettableMats.push(slateTileMat);

  const darkMetalMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x262b33,
        roughness: sharedPbr ? 0.78 : 0.36,
        metalness: 0.72,
      }),
      sharedPbr,
      0.24,
      0.86,
    ),
  );

  const glassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcce6f8,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.14,
      envMapIntensity: 1.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const fabricLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xede8df,
      map: fabricTex,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );

  const fabricAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b647d,
      map: fabricTex,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.74,
    }),
  );

  const sofaFabricMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x697078,
      map: fabricTex,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.74,
    }),
  );

  const plantLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3f7a49,
      roughness: 0.76,
      metalness: 0.02,
      envMapIntensity: 0.78,
      side: THREE.DoubleSide,
    }),
  );

  const redToolMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8352e,
      roughness: 0.42,
      metalness: 0.45,
      envMapIntensity: 0.86,
    }),
  );

  // 夜間発光連動マテリアル群
  const warmLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff7e6,
      emissive: new THREE.Color(0xffd79a),
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.05,
    }),
  );

  const garageLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      emissive: new THREE.Color(0xdbeeff),
      emissiveIntensity: 0.2,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );

  const upperWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4d6075,
      emissive: new THREE.Color(0xffd699),
      emissiveIntensity: 0.0,
      roughness: 0.16,
      metalness: 0.3,
      envMapIntensity: 1.1,
    }),
  );

  const monitorScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b2738,
      emissive: new THREE.Color(0x5ea3e8),
      emissiveIntensity: 0.32,
      roughness: 0.2,
      metalness: 0.12,
    }),
  );

  const keypadLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: new THREE.Color(0x10b981),
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.1,
    }),
  );

  const shutterMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x9aa3ae,
        map: shutterTex,
        roughness: sharedPbr ? 0.84 : 0.44,
        metalness: 0.56,
      }),
      sharedPbr,
      0.24,
      0.86,
    ),
  );

  const signPlateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: new THREE.Color(0xffefc9),
      emissiveIntensity: 0.08,
      roughness: 0.36,
      metalness: 0.35,
      envMapIntensity: 0.88,
    }),
  );

  // =========================================================================
  // 2. 静的ジオメトリバケット構築（マテリアル別に結合してドローコール最小化）
  // =========================================================================
  const extPlasterGeos: THREE.BufferGeometry[] = [];
  const intPlasterGeos: THREE.BufferGeometry[] = [];
  const charcoalGeos: THREE.BufferGeometry[] = [];
  const cedarGeos: THREE.BufferGeometry[] = [];
  const oakFloorGeos: THREE.BufferGeometry[] = [];
  const oakFurnGeos: THREE.BufferGeometry[] = [];
  const concreteGeos: THREE.BufferGeometry[] = [];
  const slateGeos: THREE.BufferGeometry[] = [];
  const darkMetalGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const fabricLightGeos: THREE.BufferGeometry[] = [];
  const fabricAccentGeos: THREE.BufferGeometry[] = [];
  const sofaGeos: THREE.BufferGeometry[] = [];
  const plantLeafGeos: THREE.BufferGeometry[] = [];
  const redToolGeos: THREE.BufferGeometry[] = [];
  const warmLampGeos: THREE.BufferGeometry[] = [];
  const garageLightGeos: THREE.BufferGeometry[] = [];
  const upperWindowGeos: THREE.BufferGeometry[] = [];
  const monitorGeos: THREE.BufferGeometry[] = [];
  const keypadLedGeos: THREE.BufferGeometry[] = [];

  // -------------------------------------------------------------------------
  // 2-A. 基礎・ガレージ床・室内フローリング・玄関ポーチ・アプローチ敷石
  // -------------------------------------------------------------------------
  // 住宅基礎（コンクリート立ち上がり）
  pushBox(concreteGeos, 13.26, 0.14, 9.66, 2.8, 0.06, -2.0);
  // 1F 室内オークフローリング（y = 0.12 上面）
  pushBox(oakFloorGeos, 12.76, 0.02, 9.16, 2.8, 0.11, -2.0);
  // 玄関土間スレートタイル（ドア内側）
  pushBox(slateGeos, 2.75, 0.012, 1.72, 2.2, 0.118, 1.74);
  // 玄関外ポーチ段差（y = 0.06 上面）
  pushBox(slateGeos, 3.6, 0.065, 1.48, 2.2, 0.032, 3.52);
  // 玄関アプローチ飛び石風大型敷石（z = 4.3..8.4）
  for (let i = 0; i < 4; i += 1) {
    pushBox(slateGeos, 2.15, 0.022, 0.86, 2.2, 0.014, 4.75 + i * 1.08);
  }

  // ガレージ床コンクリートスラブ（y = 0.005 上面、歩道と完全段差なし）
  pushBox(concreteGeos, 6.42, 0.02, 8.85, -7.0, -0.004, -2.4);
  // ガレージ内駐車ガイドライン（左右白線＋奥側車止めバー）
  pushBox(fabricLightGeos, 0.09, 0.004, 5.2, -8.55, 0.008, -2.6);
  pushBox(fabricLightGeos, 0.09, 0.004, 5.2, -5.45, 0.008, -2.6);
  pushBox(fabricLightGeos, 3.19, 0.004, 0.09, -7.0, 0.008, -5.2);
  pushBox(darkMetalGeos, 1.9, 0.08, 0.14, -7.0, 0.045, -4.95);

  // 歩行・走行可能サーフェス登録（レイキャストゼロ O(1)）
  registerLocalSurface('porch', 0.45, 3.95, 0.06, 2.78, 4.24, false);
  registerLocalSurface('house_floor', -3.56, 9.16, 0.12, -6.56, 2.56, false);
  registerLocalSurface('garage_floor', -9.98, -4.02, 0.005, -6.58, 2.15, true);

  // -------------------------------------------------------------------------
  // 2-B. ガレージ外壁・屋根・内装ディテール（幅 6.4m × 奥行 8.8m × 高 3.45m）
  // -------------------------------------------------------------------------
  // 西外壁 (x = -10.08)
  pushBox(charcoalGeos, 0.24, 3.45, 8.8, -10.08, 1.725, -2.4);
  registerLocalCollider('garage_wall_w', -10.2, -9.96, 0, 3.5, -6.8, 2.0);
  // 北外壁 (z = -6.68)
  pushBox(charcoalGeos, 6.4, 3.45, 0.24, -7.0, 1.725, -6.68);
  registerLocalCollider('garage_wall_n', -10.2, -3.8, 0, 3.5, -6.8, -6.56);
  // 南面シャッター左右柱＆上部リンテル（開口 x ∈ [-9.4, -4.6] = 4.8m、高 2.75m）
  pushBox(charcoalGeos, 0.8, 3.45, 0.3, -9.8, 1.725, 1.88);
  registerLocalCollider('garage_pier_l', -10.2, -9.4, 0, 3.5, 1.72, 2.04);
  pushBox(charcoalGeos, 0.8, 3.45, 0.3, -4.2, 1.725, 1.88);
  registerLocalCollider('garage_pier_r', -4.6, -3.8, 0, 3.5, 1.72, 2.04);
  pushBox(charcoalGeos, 6.4, 0.72, 0.34, -7.0, 3.1, 1.88);
  // シャッター枠アルミトリム＆上部格納ボックス
  pushBox(darkMetalGeos, 4.92, 0.14, 0.38, -7.0, 2.79, 1.88);
  pushBox(darkMetalGeos, 0.08, 2.75, 0.36, -9.38, 1.375, 1.88);
  pushBox(darkMetalGeos, 0.08, 2.75, 0.36, -4.62, 1.375, 1.88);
  // ガレージ屋根スラブ＆庇オーバーハング
  pushBox(charcoalGeos, 6.8, 0.28, 9.4, -7.1, 3.56, -2.25);
  pushBox(intPlasterGeos, 5.96, 0.06, 8.36, -7.0, 3.29, -2.4);
  // ガレージ天井 LED ベースライト × 2
  pushBox(darkMetalGeos, 0.22, 0.06, 2.4, -8.2, 3.23, -2.5);
  pushBox(garageLightGeos, 0.16, 0.03, 2.32, -8.2, 3.19, -2.5);
  pushBox(darkMetalGeos, 0.22, 0.06, 2.4, -5.8, 3.23, -2.5);
  pushBox(garageLightGeos, 0.16, 0.03, 2.32, -5.8, 3.19, -2.5);
  // ガレージ正面ブラケット外灯 × 2
  pushBox(darkMetalGeos, 0.16, 0.24, 0.14, -9.8, 2.35, 2.08);
  pushBox(warmLampGeos, 0.11, 0.15, 0.08, -9.8, 2.33, 2.13);
  pushBox(darkMetalGeos, 0.16, 0.24, 0.14, -4.2, 2.35, 2.08);
  pushBox(warmLampGeos, 0.11, 0.15, 0.08, -4.2, 2.33, 2.13);
  // ガレージ操作キーパッド（外壁右柱 & 室内東壁）
  pushBox(darkMetalGeos, 0.22, 0.34, 0.06, -4.12, 1.32, 2.06);
  pushBox(keypadLedGeos, 0.12, 0.05, 0.02, -4.12, 1.4, 2.09);
  pushBox(darkMetalGeos, 0.06, 0.34, 0.24, -4.07, 1.32, -2.4);
  pushBox(keypadLedGeos, 0.02, 0.05, 0.12, -4.1, 1.4, -2.4);
  // ガレージ奥壁のワークベンチ＆赤いツールキャビネット＆スペアタイヤ棚
  pushBox(darkMetalGeos, 2.2, 0.06, 0.62, -7.8, 0.88, -6.18);
  pushBox(darkMetalGeos, 0.08, 0.88, 0.56, -8.82, 0.44, -6.18);
  pushBox(darkMetalGeos, 0.08, 0.88, 0.56, -6.78, 0.44, -6.18);
  pushBox(oakFurnGeos, 2.22, 0.05, 0.64, -7.8, 0.92, -6.18);
  pushBox(redToolGeos, 0.82, 0.92, 0.52, -5.85, 0.46, -6.22);
  pushBox(darkMetalGeos, 0.74, 0.04, 0.04, -5.85, 0.78, -5.95);
  pushBox(darkMetalGeos, 0.74, 0.04, 0.04, -5.85, 0.56, -5.95);
  pushBox(darkMetalGeos, 0.74, 0.04, 0.04, -5.85, 0.34, -5.95);
  // 壁掛けツールペグボード
  pushBox(darkMetalGeos, 1.9, 0.84, 0.04, -7.8, 1.62, -6.53);
  // 奥側タイヤラック上のスペアタイヤ2本
  pushCylinder(darkMetalGeos, 0.32, 0.32, 0.22, 14, -9.35, 0.34, -6.12, 0, Math.PI * 0.5);
  pushCylinder(darkMetalGeos, 0.32, 0.32, 0.22, 14, -9.35, 0.34, -5.45, 0, Math.PI * 0.5);
  registerLocalCollider('garage_workbench', -9.75, -5.3, 0, 1.2, -6.56, -5.18);

  // -------------------------------------------------------------------------
  // 2-C. 自宅1F 外壁・内壁・天井・窓（透明ガラス＋サッシ＋カーテン）・玄関庇
  // -------------------------------------------------------------------------
  // 西側仕切り壁（自宅とガレージの境界 x ∈ [-4.04, -3.56]）
  pushBox(intPlasterGeos, 0.48, 3.35, 9.6, -3.8, 1.675, -2.0);
  registerLocalCollider('house_wall_w', -4.04, -3.56, 0, 3.5, -6.8, 2.8);

  // 東外壁 (x = +9.28)
  pushBox(extPlasterGeos, 0.14, 3.35, 9.6, 9.33, 1.675, -2.0);
  pushBox(intPlasterGeos, 0.12, 3.22, 9.16, 9.22, 1.72, -2.0);
  registerLocalCollider('house_wall_e', 9.16, 9.4, 0, 3.5, -6.8, 2.8);

  // 南外壁（正面: 玄関開口 x ∈ [1.3, 3.1] & 大窓開口 x ∈ [4.9, 8.3]）
  // 左壁 x ∈ [-3.8, 1.3] (width 5.1m) + 和モダン縦格子シダーアクセント
  pushBox(extPlasterGeos, 5.1, 3.35, 0.14, -1.25, 1.675, 2.73);
  pushBox(intPlasterGeos, 4.86, 3.22, 0.12, -1.13, 1.72, 2.62);
  pushBox(cedarGeos, 2.2, 2.85, 0.08, -0.1, 1.56, 2.83);
  registerLocalCollider('house_wall_s_left', -3.8, 1.3, 0, 3.5, 2.54, 2.84);

  // 玄関上部欄間壁 (x ∈ [1.3, 3.1], y ∈ [2.42, 3.35]) & アルミ玄関枠
  pushBox(extPlasterGeos, 1.84, 0.93, 0.24, 2.2, 2.885, 2.68);
  pushBox(darkMetalGeos, 0.08, 2.34, 0.28, 1.32, 1.29, 2.68);
  pushBox(darkMetalGeos, 0.08, 2.34, 0.28, 3.08, 1.29, 2.68);
  pushBox(darkMetalGeos, 1.88, 0.08, 0.28, 2.2, 2.42, 2.68);
  // 玄関車両進入ガード（徒歩は完全通過可能・車両のみブロック）
  registerLocalCollider('house_porch_vehicle_guard', 0.5, 3.9, 0, 2.2, 2.55, 3.55, true);

  // 玄関東〜リビング窓間の袖壁 x ∈ [3.1, 4.9] (width 1.8m)
  pushBox(extPlasterGeos, 1.8, 3.35, 0.14, 4.0, 1.675, 2.73);
  pushBox(intPlasterGeos, 1.8, 3.22, 0.12, 4.0, 1.72, 2.62);
  registerLocalCollider('house_wall_s_mid', 3.1, 4.9, 0, 3.5, 2.54, 2.84);

  // 南側リビング大窓 x ∈ [4.9, 8.3] (幅 3.4m, 腰壁 y=0..0.72, ガラス y=0.72..2.52, 垂れ壁 y=2.52..3.35)
  pushBox(extPlasterGeos, 3.4, 0.72, 0.24, 6.6, 0.36, 2.68);
  pushBox(extPlasterGeos, 3.4, 0.83, 0.24, 6.6, 2.935, 2.68);
  pushBox(darkMetalGeos, 3.44, 0.07, 0.26, 6.6, 0.72, 2.68);
  pushBox(darkMetalGeos, 3.44, 0.07, 0.26, 6.6, 2.52, 2.68);
  pushBox(darkMetalGeos, 0.07, 1.84, 0.26, 4.93, 1.62, 2.68);
  pushBox(darkMetalGeos, 0.07, 1.84, 0.26, 6.6, 1.62, 2.68);
  pushBox(darkMetalGeos, 0.07, 1.84, 0.26, 8.27, 1.62, 2.68);
  pushBox(glassGeos, 3.32, 1.76, 0.03, 6.6, 1.62, 2.68);
  // 南窓カーテンレール＆リネンカーテン左右
  pushBox(darkMetalGeos, 3.85, 0.04, 0.04, 6.6, 2.66, 2.48);
  pushBox(fabricLightGeos, 0.44, 2.1, 0.09, 5.02, 1.6, 2.47);
  pushBox(fabricLightGeos, 0.44, 2.1, 0.09, 8.18, 1.6, 2.47);

  // 南東隅柱 x ∈ [8.3, 9.4]
  pushBox(extPlasterGeos, 1.1, 3.35, 0.14, 8.85, 1.675, 2.73);
  pushBox(intPlasterGeos, 0.9, 3.22, 0.12, 8.75, 1.72, 2.62);
  registerLocalCollider('house_wall_s_right', 4.9, 9.4, 0, 3.5, 2.54, 2.84);

  // 北外壁（背面: 庭窓 x ∈ [2.2, 5.8]）
  pushBox(extPlasterGeos, 6.0, 3.35, 0.14, -0.8, 1.675, -6.73);
  pushBox(intPlasterGeos, 5.76, 3.22, 0.12, -0.68, 1.72, -6.62);
  pushBox(extPlasterGeos, 3.6, 0.88, 0.24, 4.0, 0.44, -6.68);
  pushBox(extPlasterGeos, 3.6, 0.87, 0.24, 4.0, 2.915, -6.68);
  pushBox(darkMetalGeos, 3.64, 0.07, 0.26, 4.0, 0.88, -6.68);
  pushBox(darkMetalGeos, 3.64, 0.07, 0.26, 4.0, 2.48, -6.68);
  pushBox(darkMetalGeos, 0.07, 1.64, 0.26, 2.23, 1.68, -6.68);
  pushBox(darkMetalGeos, 0.07, 1.64, 0.26, 4.0, 1.68, -6.68);
  pushBox(darkMetalGeos, 0.07, 1.64, 0.26, 5.77, 1.68, -6.68);
  pushBox(glassGeos, 3.52, 1.56, 0.03, 4.0, 1.68, -6.68);
  pushBox(darkMetalGeos, 4.0, 0.04, 0.04, 4.0, 2.62, -6.48);
  pushBox(fabricLightGeos, 0.42, 1.98, 0.09, 2.34, 1.62, -6.47);
  pushBox(fabricLightGeos, 0.42, 1.98, 0.09, 5.66, 1.62, -6.47);
  pushBox(extPlasterGeos, 3.6, 3.35, 0.14, 7.6, 1.675, -6.73);
  pushBox(intPlasterGeos, 3.36, 3.22, 0.12, 7.48, 1.72, -6.62);
  registerLocalCollider('house_wall_n', -3.8, 9.4, 0, 3.5, -6.82, -6.54);

  // 1F 室内天井（見上げた時に絶対に空が抜けない完全密閉＋化粧シダー梁3本）
  pushBox(intPlasterGeos, 12.82, 0.12, 9.22, 2.8, 3.28, -2.0);
  pushBox(cedarGeos, 0.18, 0.12, 9.12, -1.0, 3.17, -2.0);
  pushBox(cedarGeos, 0.18, 0.12, 9.12, 2.8, 3.17, -2.0);
  pushBox(cedarGeos, 0.18, 0.12, 9.12, 6.4, 3.17, -2.0);
  // 1F 天井シーリングライト × 2 + 玄関ダウンライト
  pushBox(darkMetalGeos, 0.96, 0.06, 0.96, 6.2, 3.2, -2.2);
  pushBox(warmLampGeos, 0.86, 0.04, 0.86, 6.2, 3.17, -2.2);
  pushBox(darkMetalGeos, 0.82, 0.06, 0.82, -1.3, 3.2, -3.5);
  pushBox(warmLampGeos, 0.72, 0.04, 0.72, -1.3, 3.17, -3.5);
  pushBox(warmLampGeos, 0.34, 0.04, 0.34, 2.2, 3.18, 1.6);

  // 玄関キャノピー庇（片持ち庇＋木目軒天＋暖色ポーチダウンライト）
  pushBox(charcoalGeos, 4.1, 0.16, 1.78, 2.2, 2.74, 3.62);
  pushBox(cedarGeos, 3.92, 0.04, 1.64, 2.2, 2.64, 3.6);
  pushBox(warmLampGeos, 0.36, 0.03, 0.36, 2.2, 2.61, 3.55);

  // -------------------------------------------------------------------------
  // 2-D. 2F 現代和モダン外観（奥行きのある2トーン・バルコニー・勾配軒先屋根）
  // -------------------------------------------------------------------------
  // 2F 主体ボリューム（チャコールガルバリウム × オフホワイト漆喰の切替）
  pushBox(charcoalGeos, 6.6, 3.05, 8.8, -0.5, 4.88, -2.35);
  pushBox(extPlasterGeos, 6.6, 3.05, 8.2, 6.1, 4.88, -2.65);
  // 2F 南面バルコニー（木目軒天＋ガラス手すり＋アルミ笠木）
  pushBox(charcoalGeos, 6.5, 0.18, 1.4, 6.05, 3.44, 2.05);
  pushBox(glassGeos, 6.2, 0.96, 0.04, 6.05, 4.0, 2.68);
  pushBox(darkMetalGeos, 6.32, 0.06, 0.08, 6.05, 4.5, 2.68);
  pushBox(darkMetalGeos, 0.07, 1.0, 0.07, 3.0, 4.0, 2.68);
  pushBox(darkMetalGeos, 0.07, 1.0, 0.07, 6.05, 4.0, 2.68);
  pushBox(darkMetalGeos, 0.07, 1.0, 0.07, 9.1, 4.0, 2.68);
  // 2F 夜間発光窓（南2面・東1面・西1面）
  pushBox(darkMetalGeos, 2.35, 1.48, 0.1, -0.8, 4.95, 2.08);
  pushBox(upperWindowGeos, 2.18, 1.32, 0.06, -0.8, 4.95, 2.11);
  pushBox(darkMetalGeos, 3.1, 1.95, 0.1, 6.05, 4.6, 1.48);
  pushBox(upperWindowGeos, 2.92, 1.78, 0.06, 6.05, 4.6, 1.51);
  pushBox(darkMetalGeos, 0.1, 1.32, 1.9, 9.42, 4.95, -2.4);
  pushBox(upperWindowGeos, 0.06, 1.16, 1.72, 9.45, 4.95, -2.4);
  // 2F 軒先庇＆低勾配モダンルーフ
  pushBox(charcoalGeos, 14.2, 0.28, 10.6, 2.8, 6.55, -2.05, 0, -0.045, 0);
  pushBox(cedarGeos, 13.8, 0.06, 1.15, 2.8, 6.32, 2.55);

  // -------------------------------------------------------------------------
  // 2-E. 門柱（MY HOME 表札・郵便受け・インターホン・暖色ポーチ灯）
  // -------------------------------------------------------------------------
  const gpX = 4.4;
  const gpZ = 8.15;
  pushBox(extPlasterGeos, 0.96, 1.48, 0.28, gpX, 0.74, gpZ);
  pushBox(charcoalGeos, 1.02, 0.08, 0.34, gpX, 1.5, gpZ);
  pushBox(darkMetalGeos, 0.42, 0.1, 0.06, gpX, 0.76, gpZ + 0.14);
  pushBox(darkMetalGeos, 0.12, 0.18, 0.05, gpX - 0.28, 1.06, gpZ + 0.14);
  pushBox(darkMetalGeos, 0.28, 0.12, 0.16, gpX, 1.6, gpZ + 0.04);
  pushBox(warmLampGeos, 0.2, 0.05, 0.1, gpX, 1.54, gpZ + 0.05);
  registerLocalCollider('gate_pillar', gpX - 0.52, gpX + 0.52, 0, 1.65, gpZ - 0.2, gpZ + 0.2);

  // -------------------------------------------------------------------------
  // 2-F. 1F 室内家具一式（ベッド・ローテーブル・ソファ・デスク・モニター・シューズボックス・観葉植物）
  // -------------------------------------------------------------------------
  const fy = 0.12; // 室内床 Y

  // (1) ベッド（枕×2・掛け布団・ヘッドボード・サイドテーブル＆ランプ）
  // ベッド本体 x ∈ [-3.46, -1.24], z ∈ [-5.12, -3.28]
  pushBox(oakFurnGeos, 2.22, 0.22, 1.84, -2.35, fy + 0.15, -4.2);
  pushBox(oakFurnGeos, 0.12, 1.04, 1.88, -3.42, fy + 0.52, -4.2);
  // マットレス
  pushBox(fabricLightGeos, 2.06, 0.22, 1.72, -2.3, fy + 0.37, -4.2);
  // 掛け布団（足元〜中央を覆う立体ドレープ）
  pushBox(fabricAccentGeos, 1.48, 0.1, 1.78, -1.96, fy + 0.49, -4.2);
  pushBox(fabricLightGeos, 0.26, 0.11, 1.78, -2.68, fy + 0.5, -4.2); // 折り返し襟
  // 枕 × 2
  pushBox(fabricLightGeos, 0.42, 0.14, 0.64, -3.08, fy + 0.54, -4.64, 0, 0, -0.14);
  pushBox(fabricLightGeos, 0.42, 0.14, 0.64, -3.08, fy + 0.54, -3.76, 0, 0, -0.14);
  // サイドテーブル＆暖色ベッドサイドランプ
  pushBox(oakFurnGeos, 0.54, 0.5, 0.56, -3.18, fy + 0.25, -5.66);
  pushCylinder(darkMetalGeos, 0.08, 0.1, 0.14, 10, -3.18, fy + 0.57, -5.66);
  pushCylinder(warmLampGeos, 0.14, 0.18, 0.24, 12, -3.18, fy + 0.76, -5.66);
  registerLocalCollider('furn_bed', -3.5, -1.2, 0, 1.2, -5.98, -3.26);

  // (2) デスク＆モニター＆チェア（北側書斎コーナー x ∈ [0.4, 2.2], z ∈ [-6.48, -5.68]）
  pushBox(oakFurnGeos, 1.8, 0.06, 0.78, 1.3, fy + 0.73, -6.08);
  pushBox(darkMetalGeos, 0.06, 0.72, 0.72, 0.46, fy + 0.36, -6.08);
  pushBox(darkMetalGeos, 0.06, 0.72, 0.72, 2.14, fy + 0.36, -6.08);
  // ワイドモニター＆スタンド＆キーボード
  pushBox(darkMetalGeos, 0.22, 0.03, 0.18, 1.3, fy + 0.78, -6.26);
  pushBox(darkMetalGeos, 0.06, 0.22, 0.05, 1.3, fy + 0.9, -6.3);
  pushBox(darkMetalGeos, 0.92, 0.48, 0.05, 1.3, fy + 1.12, -6.28);
  pushBox(monitorGeos, 0.86, 0.42, 0.02, 1.3, fy + 1.12, -6.245);
  pushBox(darkMetalGeos, 0.42, 0.025, 0.15, 1.3, fy + 0.77, -5.92);
  // デスクランプ
  pushCylinder(darkMetalGeos, 0.08, 0.09, 0.03, 10, 0.68, fy + 0.775, -6.24);
  pushBox(darkMetalGeos, 0.03, 0.36, 0.03, 0.68, fy + 0.96, -6.24, 0, 0, -0.18);
  pushBox(warmLampGeos, 0.18, 0.05, 0.09, 0.76, fy + 1.13, -6.24);
  // チェア
  pushBox(sofaGeos, 0.48, 0.07, 0.48, 1.3, fy + 0.45, -5.32);
  pushBox(sofaGeos, 0.46, 0.46, 0.07, 1.3, fy + 0.72, -5.1);
  pushCylinder(darkMetalGeos, 0.04, 0.04, 0.42, 8, 1.3, fy + 0.22, -5.32);
  pushBox(darkMetalGeos, 0.46, 0.04, 0.06, 1.3, fy + 0.03, -5.32);
  pushBox(darkMetalGeos, 0.06, 0.04, 0.46, 1.3, fy + 0.03, -5.32);
  registerLocalCollider('furn_desk', 0.38, 2.22, 0, 1.5, -6.5, -5.0);

  // (3) リビングエリア（ラグ・3人掛けソファ・ローテーブル・TVボード＆液晶TV）
  // 織りラグ（非衝突）
  pushBox(fabricLightGeos, 4.4, 0.012, 3.8, 6.2, fy + 0.006, -2.2);
  // 3人掛けモダンソファ x ∈ [4.25, 5.18], z ∈ [-3.4, -1.0] (東向き)
  pushBox(sofaGeos, 0.88, 0.26, 2.38, 4.72, fy + 0.22, -2.2);
  pushBox(sofaGeos, 0.24, 0.56, 2.38, 4.38, fy + 0.56, -2.2);
  pushBox(sofaGeos, 0.9, 0.46, 0.18, 4.72, fy + 0.36, -3.32);
  pushBox(sofaGeos, 0.9, 0.46, 0.18, 4.72, fy + 0.36, -1.08);
  pushBox(fabricAccentGeos, 0.16, 0.34, 0.36, 4.58, fy + 0.52, -2.92, 0, 0, -0.2);
  pushBox(fabricAccentGeos, 0.16, 0.34, 0.36, 4.58, fy + 0.52, -1.48, 0, 0, -0.2);
  pushBox(oakFurnGeos, 0.06, 0.1, 0.06, 4.36, fy + 0.05, -3.3);
  pushBox(oakFurnGeos, 0.06, 0.1, 0.06, 5.08, fy + 0.05, -3.3);
  pushBox(oakFurnGeos, 0.06, 0.1, 0.06, 4.36, fy + 0.05, -1.1);
  pushBox(oakFurnGeos, 0.06, 0.1, 0.06, 5.08, fy + 0.05, -1.1);
  registerLocalCollider('furn_sofa', 4.24, 5.2, 0, 1.0, -3.44, -0.96);

  // オーク製ローテーブル x ∈ [5.85, 6.85], z ∈ [-2.9, -1.5]
  pushBox(oakFurnGeos, 0.96, 0.06, 1.38, 6.35, fy + 0.39, -2.2);
  pushBox(darkMetalGeos, 0.05, 0.37, 0.05, 5.96, fy + 0.185, -2.8);
  pushBox(darkMetalGeos, 0.05, 0.37, 0.05, 6.74, fy + 0.185, -2.8);
  pushBox(darkMetalGeos, 0.05, 0.37, 0.05, 5.96, fy + 0.185, -1.6);
  pushBox(darkMetalGeos, 0.05, 0.37, 0.05, 6.74, fy + 0.185, -1.6);
  // テーブル上のマグカップ＆雑誌
  pushCylinder(fabricLightGeos, 0.045, 0.042, 0.1, 10, 6.22, fy + 0.47, -2.42);
  pushBox(fabricAccentGeos, 0.24, 0.02, 0.32, 6.46, fy + 0.43, -1.96, 0.18);
  registerLocalCollider('furn_low_table', 5.84, 6.86, 0, 0.65, -2.92, -1.48);

  // 東壁 TV ボード＆薄型テレビ x ∈ [8.56, 9.12], z ∈ [-3.5, -0.9]
  pushBox(oakFurnGeos, 0.5, 0.44, 2.5, 8.84, fy + 0.24, -2.2);
  pushBox(darkMetalGeos, 0.06, 0.88, 1.56, 8.96, fy + 1.02, -2.2);
  pushBox(monitorGeos, 0.02, 0.8, 1.48, 8.92, fy + 1.02, -2.2);
  registerLocalCollider('furn_tv_board', 8.54, 9.14, 0, 1.5, -3.5, -0.9);

  // (4) 玄関シューズボックス x ∈ [3.68, 4.98], z ∈ [1.94, 2.48]
  pushBox(oakFurnGeos, 1.3, 1.02, 0.48, 4.33, fy + 0.51, 2.22);
  pushBox(darkMetalGeos, 0.32, 0.03, 0.2, 4.1, fy + 1.04, 2.22); // キートレイ
  registerLocalCollider('furn_shoebox', 3.66, 5.0, 0, 1.2, 1.94, 2.52);

  // (5) 観葉植物 × 2（LatheGeometry 陶製鉢＋多方向葉カード群）
  const addPottedPlant = (px: number, pz: number, suffix: string) => {
    const potPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(0.22, 0.18),
      new THREE.Vector2(0.24, 0.42),
      new THREE.Vector2(0.2, 0.44),
      new THREE.Vector2(0.17, 0.38),
    ];
    const potGeo = new THREE.LatheGeometry(potPts, 14);
    potGeo.translate(px, fy, pz);
    fabricLightGeos.push(potGeo);
    // 幹
    pushCylinder(cedarGeos, 0.03, 0.045, 0.72, 8, px, fy + 0.66, pz);
    // 多方向リーフ群（箱や球体禁止のため放射状リーフパネルで有機的に造形）
    for (let i = 0; i < 9; i += 1) {
      const ang = (i / 9) * Math.PI * 2;
      const tier = i % 3;
      const ly = fy + 0.88 + tier * 0.22;
      const rOut = 0.24 + (2 - tier) * 0.06;
      const leaf = new THREE.PlaneGeometry(0.24, 0.42);
      leaf.rotateX(-0.62 - tier * 0.12);
      leaf.rotateY(ang);
      leaf.translate(
        px + Math.sin(ang) * rOut,
        ly,
        pz + Math.cos(ang) * rOut,
      );
      plantLeafGeos.push(leaf);
    }
    registerLocalCollider(suffix, px - 0.28, px + 0.28, 0, 1.4, pz - 0.28, pz + 0.28);
  };
  addPottedPlant(8.52, 1.92, 'furn_plant_se');
  addPottedPlant(-2.96, 1.92, 'furn_plant_sw');

  // =========================================================================
  // 3. 静的バケットをマテリアル別に結合・シーン配置（castShadow = false 厳守）
  // =========================================================================
  let drawCallCount = 0;
  const finalizeBucket = (
    geos: THREE.BufferGeometry[],
    mat: THREE.Material,
    name: string,
    receiveShadow = true,
  ): void => {
    if (geos.length === 0) return;
    const merged = trackGeo(mergeSimpleGeometries(geos));
    for (let i = 0; i < geos.length; i += 1) {
      geos[i].dispose();
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = receiveShadow;
    root.add(mesh);
    drawCallCount += 1;
  };

  finalizeBucket(extPlasterGeos, extPlasterMat, 'HomeExtPlaster');
  finalizeBucket(intPlasterGeos, intPlasterMat, 'HomeIntPlaster');
  finalizeBucket(charcoalGeos, charcoalSidingMat, 'HomeCharcoalSiding');
  finalizeBucket(cedarGeos, cedarMat, 'HomeCedarAccents');
  finalizeBucket(oakFloorGeos, oakFloorMat, 'HomeOakFloor');
  finalizeBucket(oakFurnGeos, oakFurnitureMat, 'HomeOakFurniture');
  finalizeBucket(concreteGeos, concreteFloorMat, 'HomeGarageConcrete');
  finalizeBucket(slateGeos, slateTileMat, 'HomeSlateTiles');
  finalizeBucket(darkMetalGeos, darkMetalMat, 'HomeDarkMetal');
  finalizeBucket(glassGeos, glassMat, 'HomeGlassWindows', false);
  finalizeBucket(fabricLightGeos, fabricLightMat, 'HomeFabricLight');
  finalizeBucket(fabricAccentGeos, fabricAccentMat, 'HomeFabricAccent');
  finalizeBucket(sofaGeos, sofaFabricMat, 'HomeSofaFabric');
  finalizeBucket(plantLeafGeos, plantLeafMat, 'HomePlantFoliage', false);
  finalizeBucket(redToolGeos, redToolMat, 'HomeGarageToolChest');
  finalizeBucket(warmLampGeos, warmLampMat, 'HomeWarmLamps', false);
  finalizeBucket(garageLightGeos, garageLightMat, 'HomeGarageLights', false);
  finalizeBucket(upperWindowGeos, upperWindowMat, 'HomeUpperWindows', false);
  finalizeBucket(monitorGeos, monitorScreenMat, 'HomeScreens', false);
  finalizeBucket(keypadLedGeos, keypadLedMat, 'HomeKeypadLeds', false);

  // MY HOME 表札プレート（門柱前面）
  const signGeo = trackGeo(new THREE.PlaneGeometry(0.76, 0.2));
  const signMesh = new THREE.Mesh(signGeo, signPlateMat);
  signMesh.name = 'HomeGateNameplate';
  signMesh.position.set(gpX, 1.18, gpZ + 0.145);
  signMesh.castShadow = false;
  signMesh.receiveShadow = false;
  root.add(signMesh);
  drawCallCount += 1;

  // =========================================================================
  // 4. 可動玄関引き戸（スライド開閉）＆可動ガレージシャッター（上下開閉）
  // =========================================================================
  const doorClosedX = 2.2;
  const doorOpenX = 3.94;
  const frontDoorGroup = new THREE.Group();
  frontDoorGroup.name = 'HomeFrontSlidingDoor';
  frontDoorGroup.position.set(doorClosedX, 1.27, 2.66);

  const doorPanelGeo = trackGeo(new THREE.BoxGeometry(1.86, 2.28, 0.07));
  const doorPanelMesh = new THREE.Mesh(doorPanelGeo, cedarMat);
  doorPanelMesh.castShadow = false;
  doorPanelMesh.receiveShadow = true;
  frontDoorGroup.add(doorPanelMesh);
  drawCallCount += 1;

  const doorGlassGeo = trackGeo(new THREE.BoxGeometry(0.28, 1.72, 0.082));
  const doorGlassMesh = new THREE.Mesh(doorGlassGeo, glassMat);
  doorGlassMesh.position.set(-0.36, 0.04, 0);
  doorGlassMesh.castShadow = false;
  frontDoorGroup.add(doorGlassMesh);
  drawCallCount += 1;

  const doorHandleGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.56, 0.14));
  const doorHandleMesh = new THREE.Mesh(doorHandleGeo, darkMetalMat);
  doorHandleMesh.position.set(-0.72, -0.05, 0);
  doorHandleMesh.castShadow = false;
  frontDoorGroup.add(doorHandleMesh);
  drawCallCount += 1;
  root.add(frontDoorGroup);

  // 可動ガレージシャッター（上部リンテルへ巻き上げ式、屋根貫通なし）
  const shutterFullHeight = 2.74;
  const shutterTopY = 2.74;
  const shutterGeo = trackGeo(new THREE.BoxGeometry(4.78, shutterFullHeight, 0.08));
  // ピボットを上端 (y=0) へ移動し scale.y で下端から巻き上げる
  shutterGeo.translate(0, -shutterFullHeight * 0.5, 0);
  const garageShutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
  garageShutterMesh.name = 'HomeGarageShutter';
  garageShutterMesh.position.set(-7.0, shutterTopY, 1.88);
  garageShutterMesh.castShadow = false;
  garageShutterMesh.receiveShadow = true;
  root.add(garageShutterMesh);
  drawCallCount += 1;

  // =========================================================================
  // 5. 家具・建物接地感のベイク AO デカール（1 DC InstancedMesh / castShadow=0）
  // =========================================================================
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const aoGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  aoGeo.rotateX(-Math.PI * 0.5);
  const aoEntries: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // [localX, localY, localZ, width, depth]
    [-2.35, fy + 0.008, -4.2, 2.6, 2.2], // ベッド下
    [4.72, fy + 0.015, -2.2, 1.25, 2.65], // ソファ下
    [6.35, fy + 0.015, -2.2, 1.25, 1.65], // ローテーブル下
    [1.3, fy + 0.008, -6.0, 2.0, 1.25], // デスク下
    [4.33, fy + 0.008, 2.22, 1.5, 0.72], // シューズボックス下
    [-7.0, 0.012, -2.6, 3.6, 5.6], // ガレージ駐車ベイ中央
  ];
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoEntries.length);
  aoInst.name = 'HomeBakedAoDecals';
  aoInst.castShadow = false;
  aoInst.receiveShadow = false;
  const aoDummy = new THREE.Object3D();
  for (let i = 0; i < aoEntries.length; i += 1) {
    const [ax, ay, az, aw, ad] = aoEntries[i];
    aoDummy.position.set(ax, ay, az);
    aoDummy.rotation.set(0, 0, 0);
    aoDummy.scale.set(aw, 1, ad);
    aoDummy.updateMatrix();
    aoInst.setMatrixAt(i, aoDummy.matrix);
  }
  aoInst.instanceMatrix.needsUpdate = true;
  aoInst.computeBoundingBox();
  aoInst.computeBoundingSphere();
  aoInst.frustumCulled = true;
  root.add(aoInst);
  drawCallCount += 1;

  // =========================================================================
  // 6. 軽量室内暖色 PointLight（castShadow = false・距離カリング）
  // =========================================================================
  const interiorLight = new THREE.PointLight(0xffdfa8, 0.85, 18, 1.5);
  interiorLight.castShadow = false;
  interiorLight.position.set(2.4, 2.95, -2.1);
  root.add(interiorLight);

  // 動的コライダー（玄関ドア・ガレージシャッター）初期状態＝閉
  const DOOR_COLLIDER_ID = 'player_home__front_sliding_door';
  const SHUTTER_COLLIDER_ID = 'player_home__garage_shutter_door';
  let doorColliderActive = false;
  let shutterColliderActive = false;
  let doorOpen01 = 0;
  let shutterOpen01 = 0;
  let currentNightFactor = 0;

  const setDoorCollider = (active: boolean): void => {
    if (active === doorColliderActive) return;
    doorColliderActive = active;
    if (active) {
      collisionWorld.upsertCollider(
        DOOR_COLLIDER_ID,
        LOT_ORIGIN_X + 2.2,
        LOT_ORIGIN_Z + 2.68,
        1.88,
        0.2,
        0,
        SW_Y,
        SW_Y + 2.45,
      );
    } else {
      collisionWorld.removeCollider(DOOR_COLLIDER_ID);
    }
  };

  const setShutterCollider = (active: boolean): void => {
    if (active === shutterColliderActive) return;
    shutterColliderActive = active;
    if (active) {
      collisionWorld.upsertCollider(
        SHUTTER_COLLIDER_ID,
        LOT_ORIGIN_X - 7.0,
        LOT_ORIGIN_Z + 1.88,
        4.84,
        0.24,
        0,
        SW_Y,
        SW_Y + 2.8,
      );
    } else {
      collisionWorld.removeCollider(SHUTTER_COLLIDER_ID);
    }
  };

  setDoorCollider(true);
  setShutterCollider(true);

  const stats: PlayerHomeStats = {
    drawCalls: drawCallCount,
    castShadowCount: 0,
    colliderCount: colliderIds.length + 2,
    maxTexturePx: 512,
    estimatedVramWithMipmapsMB: 1.88,
  };

  return {
    group: root,
    update: (
      dt,
      playerX,
      playerZ,
      isOnFoot,
      actorX,
      actorZ,
      canOpenGarageShutter,
      out,
    ) => {
      const clampedDt = Math.min(dt, 0.05);

      const insideHome = isPositionInsideHomeInterior(playerX, playerZ);
      const insideGarage = isPositionInsideGarageInterior(actorX, actorZ);

      // 1. 玄関引き戸の自動開閉（徒歩接近時のみ開放、車両では開かない）
      const doorDx = playerX - PLAYER_HOME_METRICS.frontDoorCenter.x;
      const doorDz = playerZ - PLAYER_HOME_METRICS.frontDoorCenter.z;
      const nearFrontDoor = isOnFoot && doorDx * doorDx + doorDz * doorDz <= 2.65 * 2.65;
      const doorTarget = nearFrontDoor ? 1 : 0;
      const doorAlpha = 1 - Math.exp(-7.5 * clampedDt);
      doorOpen01 += (doorTarget - doorOpen01) * doorAlpha;
      if (Math.abs(doorOpen01 - doorTarget) < 0.004) doorOpen01 = doorTarget;
      frontDoorGroup.position.x = doorClosedX + (doorOpenX - doorClosedX) * doorOpen01;
      setDoorCollider(doorOpen01 < 0.62);

      // 2. ガレージシャッターの自動開閉（大型車時は canOpenGarageShutter=false で閉鎖維持）
      const shutterDx = actorX - (LOT_ORIGIN_X - 7.0);
      const shutterDz = actorZ - (LOT_ORIGIN_Z + 1.88);
      const inGarageOrApron =
        canOpenGarageShutter &&
        (insideGarage ||
          (Math.abs(shutterDx) <= 3.6 && shutterDz >= -6.2 && shutterDz <= 5.4));
      const shutterTarget = inGarageOrApron ? 1 : 0;
      const shutterAlpha = 1 - Math.exp(-4.8 * clampedDt);
      shutterOpen01 += (shutterTarget - shutterOpen01) * shutterAlpha;
      if (Math.abs(shutterOpen01 - shutterTarget) < 0.004) shutterOpen01 = shutterTarget;
      const scaleY = Math.max(0.06, 1 - shutterOpen01 * 0.94);
      garageShutterMesh.scale.y = scaleY;
      setShutterCollider(shutterOpen01 < 0.68);

      // 3. 室内ライトの距離カリング（26m以遠はオフで負荷ゼロ）
      const homeDx = actorX - (LOT_ORIGIN_X + 2.4);
      const homeDz = actorZ - (LOT_ORIGIN_Z - 2.1);
      const nearHome = homeDx * homeDx + homeDz * homeDz <= 26 * 26;
      interiorLight.visible = nearHome;
      if (nearHome) {
        interiorLight.intensity = 0.65 + currentNightFactor * 1.45;
      }

      // 4. ベッド・ガレージパネル近接判定（O(1) ゼロアロケーション）
      const bedDx = playerX - PLAYER_HOME_METRICS.homeBedInteractPos.x;
      const bedDz = playerZ - PLAYER_HOME_METRICS.homeBedInteractPos.z;
      const nearBed = isOnFoot && insideHome && bedDx * bedDx + bedDz * bedDz <= 2.35 * 2.35;

      const extPanelDx = playerX - PLAYER_HOME_METRICS.garagePanelPos.x;
      const extPanelDz = playerZ - PLAYER_HOME_METRICS.garagePanelPos.z;
      const intPanelDx = playerX - PLAYER_HOME_METRICS.garageInteriorPanelPos.x;
      const intPanelDz = playerZ - PLAYER_HOME_METRICS.garageInteriorPanelPos.z;
      const nearGaragePanel =
        isOnFoot &&
        (insideGarage ||
          extPanelDx * extPanelDx + extPanelDz * extPanelDz <= 2.5 * 2.5 ||
          intPanelDx * intPanelDx + intPanelDz * intPanelDz <= 2.5 * 2.5);

      out.isInsideHome = insideHome;
      out.isInsideGarage = insideGarage;
      out.isNearBed = nearBed;
      out.isNearGaragePanel = nearGaragePanel;
      out.isDoorOpen = doorOpen01 >= 0.62;
      out.isShutterOpen = shutterOpen01 >= 0.68;
    },
    setNightFactor: (factor) => {
      const f = Math.max(0, Math.min(1, factor));
      if (Math.abs(f - currentNightFactor) < 0.005) return;
      currentNightFactor = f;
      warmLampMat.emissiveIntensity = 0.25 + f * 1.55;
      garageLightMat.emissiveIntensity = 0.2 + f * 1.35;
      upperWindowMat.emissiveIntensity = f * 1.15;
      monitorScreenMat.emissiveIntensity = 0.28 + f * 0.62;
      signPlateMat.emissiveIntensity = 0.08 + f * 0.82;
      aoMat.opacity = 0.34 - f * 0.1;
    },
    getWettableMaterials: () => wettableMats,
    getMinimapRect: () => PLAYER_HOME_METRICS.minimapRect,
    getStats: () => stats,
    dispose: () => {
      scene.remove(root);
      collisionWorld.removeCollider(DOOR_COLLIDER_ID);
      collisionWorld.removeCollider(SHUTTER_COLLIDER_ID);
      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      for (const id of surfaceIds) {
        collisionWorld.removeWalkableSurface(id);
      }
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) {
        if (!isSharedPbrTexture(t)) t.dispose();
      }
    },
  };
}
