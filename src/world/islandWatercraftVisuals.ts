import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import {
  ISLAND_FREERIDE_JUMP_RAMPS,
  ISLAND_WATERCRAFT_DOCK_SPEC,
  WATERCRAFT_COURSES,
  WATERCRAFT_OUTER_BOUNDARY_RADIUS_M,
  type WatercraftJumpRampDef,
  type WatercraftSimState,
} from '../gameplay/islandWatercraftLogic';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr } from './infraGeometry';
import {
  ISLAND_PIER_Y,
  ISLAND_WATER_Y,
  sampleIslandGroundY,
  sampleIslandOceanWaveOffset,
} from './islandAreaConfig';
import type { IslandTextureBundle } from './islandTextures';
import { PlacementRegistry } from './placementHelper';
import type { SharedPbrTexturePack } from './sharedPbrTextures';

export interface IslandWatercraftVisualsHandle {
  readonly group: THREE.Group;
  readonly ensureLoaded: () => Promise<void>;
  readonly getRiderAnchor: () => THREE.Group;
  readonly setNightFactor: (factor: number) => void;
  readonly syncState: (
    dt: number,
    oceanTimeSec: number,
    sim: WatercraftSimState,
    cameraQuat?: THREE.Quaternion,
  ) => void;
  readonly triggerRingPassFlash: () => void;
  readonly triggerSplashBurst: (intensity?: number) => void;
  readonly triggerLandingSplashBurst: (wx: number, wz: number, intensity?: number) => void;
  readonly triggerWaterColumnBurst: (wx: number, wz: number, intensity?: number) => void;
  readonly clearSpray: () => void;
  readonly setGoldSkinEnabled: (enabled: boolean) => void;
  readonly dispose: () => void;
}

const SIGN_FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
const SPRAY_PARTICLE_COUNT = 160;
const OUTER_BUOY_COUNT = 16;

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _upAxis = new THREE.Vector3(0, 1, 0);
const _spinQuat = new THREE.Quaternion();
const _billboardBaseQuat = new THREE.Quaternion();
const _fallbackCamPos = new THREE.Vector3();
const _fallbackTarget = new THREE.Vector3();
const _fallbackLookMat = new THREE.Matrix4();

function resolvePublicAssetUrl(relativePath: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string' &&
    import.meta.env.BASE_URL.length > 0
      ? import.meta.env.BASE_URL
      : './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
}

function sanitizeWatercraftGlbMaterials(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = false;
    node.receiveShadow = true;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (!m) continue;
      if (
        'transmission' in m &&
        typeof (m as THREE.MeshPhysicalMaterial).transmission === 'number' &&
        (m as THREE.MeshPhysicalMaterial).transmission > 0
      ) {
        const pm = m as THREE.MeshPhysicalMaterial;
        pm.transmission = 0;
        pm.transparent = true;
        pm.opacity = Math.min(pm.opacity || 1, 0.56);
        pm.depthWrite = false;
      }
      if (
        m instanceof THREE.MeshStandardMaterial ||
        m instanceof THREE.MeshPhysicalMaterial
      ) {
        m.envMapIntensity = 0.9;
        m.roughness = Math.max(0.18, Math.min(0.88, m.roughness));
        m.needsUpdate = true;
      }
    }
  });
}

function createWatercraftSignTexture(aniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#0c4a6e');
    bg.addColorStop(0.55, '#0369a1');
    bg.addColorStop(1.0, '#0f3a5c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(26, 22, w - 52, 46, 12);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0c4a6e';
    ctx.font = `900 24px ${SIGN_FONT}`;
    ctx.fillText('🚤 すいじょうバイク のりば', w * 0.5, 46, w - 70);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 28px ${SIGN_FONT}`;
    ctx.fillText('かいじょう リングチャレンジ', w * 0.5, 114, w - 54);

    ctx.fillStyle = '#bae6fd';
    ctx.font = `700 18px ${SIGN_FONT}`;
    ctx.fillText('フリーライド ＆ 3コース たいせん！', w * 0.5, 160, w - 54);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.roundRect(42, 188, w - 84, 40, 10);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.font = `800 17px ${SIGN_FONT}`;
    ctx.fillText('ちかづいて「のる」をおしてね！', w * 0.5, 209, w - 100);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function createWatercraftVWakeTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    let seed = 4241;
    const nextRand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const drawArm = (side: -1 | 1) => {
      for (let s = 0; s < 60; s += 1) {
        const t = s / 59;
        const y = h * (0.03 + t * 0.92) + (nextRand() - 0.5) * 4.5;
        const jitterX = (nextRand() - 0.5) * (2.5 + t * 9.0);
        const cx = w * 0.5 + side * (5 + t * 50) + jitterX;
        const rad = 3.6 + t * 13.5 * (0.72 + nextRand() * 0.46);
        const fadeIn = t < 0.06 ? t / 0.06 : 1;
        const brokenRibbon = 0.72 + 0.28 * Math.sin(t * 22.0 + side * 1.1);
        const alpha = (1 - t * 0.84) * 0.86 * fadeIn * brokenRibbon;
        const g = ctx.createRadialGradient(cx, y, 0.5, cx, y, rad);
        g.addColorStop(0.0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(222, 246, 255, ${(alpha * 0.56).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(222, 246, 255, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      // 泡の粒散らし
      for (let b = 0; b < 44; b += 1) {
        const t = nextRand() * 0.9;
        const y = h * (0.06 + t * 0.88);
        const cx = w * 0.5 + side * (4 + t * 50) + (nextRand() - 0.5) * (8 + t * 14);
        const rad = 1.5 + nextRand() * 4.0;
        const alpha = (1 - t * 0.82) * 0.68;
        ctx.fillStyle = `rgba(248, 253, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawArm(-1);
    drawArm(1);

    // 2本の V 字アーム間に広がる薄い泡のウェイクウォッシュ
    for (let s = 0; s < 26; s += 1) {
      const t = (s + 0.35) / 26;
      const y = h * (0.08 + t * 0.82);
      const halfSpread = 4 + t * 38;
      const cx = w * 0.5 + (nextRand() - 0.5) * halfSpread * 1.3;
      const rad = 7.0 + t * 14.0 * (0.75 + nextRand() * 0.45);
      const alpha = (1 - t * 0.88) * 0.3;
      const g = ctx.createRadialGradient(cx, y, 0.8, cx, y, rad);
      g.addColorStop(0.0, `rgba(236, 250, 255, ${alpha.toFixed(3)})`);
      g.addColorStop(0.6, `rgba(216, 244, 255, ${(alpha * 0.42).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(216, 244, 255, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // ジェットノズル直後の中央泡筋（べったり板に見えない粒状オーバーラップ）
    for (let s = 0; s < 44; s += 1) {
      const t = s / 43;
      const y = h * (0.02 + t * 0.86);
      const cx = w * 0.5 + (nextRand() - 0.5) * (3 + t * 8);
      const rx = 4.8 + t * 9.5 * (0.72 + nextRand() * 0.42);
      const alpha = (1 - t * 0.88) * 0.84;
      const g = ctx.createRadialGradient(cx, y, 0.5, cx, y, rx);
      g.addColorStop(0.0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
      g.addColorStop(0.55, `rgba(228, 249, 255, ${(alpha * 0.54).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(228, 249, 255, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, y, rx, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 128x128 共有・不規則飛沫テクスチャ（丸玉感ゼロの泡房＋ギザギザ飛沫＋周辺水滴）。
 * 初期化時に1回だけ生成し、全パーティクルで共有する。
 */
function createWaterSpraySplashTexture(): THREE.CanvasTexture {
  const size = 128;
  const half = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    let seed = 1337;
    const nextRand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // 1) 中央の不規則に重なる泡クラウド（12房、四辺から最低 6px の余白を確保）
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2 + (nextRand() - 0.5) * 0.65;
      const dist = 4 + nextRand() * 19;
      const cx = half + Math.cos(ang) * dist;
      const cy = half + Math.sin(ang) * dist;
      const r = 12 + nextRand() * 17;
      const maxR = Math.min(r, cx - 6, size - 6 - cx, cy - 6, size - 6 - cy);
      if (maxR <= 2) continue;
      const alpha = 0.5 + nextRand() * 0.28;
      const coreAlpha = Math.min(1, alpha * 1.25);
      const g = ctx.createRadialGradient(cx, cy, maxR * 0.08, cx, cy, maxR);
      g.addColorStop(0.0, `rgba(255, 255, 255, ${coreAlpha.toFixed(3)})`);
      g.addColorStop(0.45, `rgba(232, 248, 255, ${(alpha * 0.82).toFixed(3)})`);
      g.addColorStop(0.82, `rgba(196, 232, 250, ${(alpha * 0.24).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(196, 232, 250, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2) 外周に散るギザギザな飛沫スプラッシュ粒（22粒、端から最低 6px 余白）
    for (let i = 0; i < 22; i += 1) {
      const ang = nextRand() * Math.PI * 2;
      const dist = 18 + nextRand() * 32;
      const cx = half + Math.cos(ang) * dist;
      const cy = half + Math.sin(ang) * dist;
      const r = 2.6 + nextRand() * 5.8;
      const maxR = Math.min(r, cx - 6, size - 6 - cx, cy - 6, size - 6 - cy);
      if (maxR <= 1.2) continue;
      const alpha = 0.62 + nextRand() * 0.34;
      const g = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, maxR);
      g.addColorStop(0.0, `rgba(255, 255, 255, ${Math.min(1, alpha).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(220, 245, 255, ${(alpha * 0.58).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(220, 245, 255, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3) コア部の高輝度ミストハイライト（6房）
    for (let i = 0; i < 6; i += 1) {
      const cx = half + (nextRand() - 0.5) * 18;
      const cy = half + (nextRand() - 0.5) * 18;
      const r = 7 + nextRand() * 8;
      const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, r);
      g.addColorStop(0.0, 'rgba(255, 255, 255, 0.78)');
      g.addColorStop(0.6, 'rgba(240, 252, 255, 0.34)');
      g.addColorStop(1.0, 'rgba(240, 252, 255, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createBuoyStripeTexture(
  stripeColorA: string,
  stripeColorB: string,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bands = 4;
    const bh = size / bands;
    for (let i = 0; i < bands; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? stripeColorA : stripeColorB;
      ctx.fillRect(0, i * bh, size, bh);
    }
    // 視認用の反射帯
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(0, size * 0.44, size, size * 0.08);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRingEnergyTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 4; i += 1) {
      ctx.fillRect(i * 32, 0, 12, size);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillRect(0, 48, size, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * PHASE 6-ISLAND2a-4: 海上ジャンプ台の滑り止めデッキ＋黄色×黒 進行方向シェブロン (256x512 共有 CanvasTexture)。
 * UV の上端 (v=1 / y=0) が飛び出し先端 (+Z) になるよう描画する。
 */
function createJumpRampChevronTexture(aniso: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 滑り止めチャコールデッキベース
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, w, h);

    // 細かな木目・滑り止めスリット
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let y = 0; y < h; y += 16) {
      ctx.fillRect(0, y, w, 2);
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    for (let y = 8; y < h; y += 16) {
      ctx.fillRect(0, y, w, 2);
    }

    // 左右ハザードストライプ（黄×黒）
    const bandW = 24;
    for (let y = -w; y < h + w; y += 36) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(bandW, y - 14);
      ctx.lineTo(bandW, y + 6);
      ctx.lineTo(0, y + 20);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w - bandW, y - 14);
      ctx.lineTo(w, y);
      ctx.lineTo(w, y + 20);
      ctx.lineTo(w - bandW, y + 6);
      ctx.closePath();
      ctx.fill();
    }

    // 進行方向（上向き＝飛び出し先端側）の黄色シェブロン 4 本
    const chevYs = [92, 200, 308, 416];
    for (let i = 0; i < chevYs.length; i += 1) {
      const cy = chevYs[i];
      // 黒の縁取りでコントラスト強化
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 42;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(46, cy + 44);
      ctx.lineTo(w * 0.5, cy - 28);
      ctx.lineTo(w - 46, cy + 44);
      ctx.stroke();

      ctx.strokeStyle = i === 0 ? '#fef08a' : '#facc15';
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.moveTo(46, cy + 44);
      ctx.lineTo(w * 0.5, cy - 28);
      ctx.lineTo(w - 46, cy + 44);
      ctx.stroke();
    }

    // 飛び出し先端（上端）の警戒バー
    ctx.fillStyle = '#f97316';
    ctx.fillRect(0, 0, w, 16);
    ctx.fillStyle = '#fef08a';
    for (let x = 0; x < w; x += 32) {
      ctx.fillRect(x, 0, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geos.add(obj.geometry);
      const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < ms.length; i += 1) {
        const mat = ms[i];
        if (!mat) continue;
        mats.add(mat);
        const rec = mat as unknown as Record<string, unknown>;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
          const v = rec[k];
          if (v instanceof THREE.Texture) texs.add(v);
        }
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  texs.forEach((t) => t.dispose());
}

/**
 * PHASE 6-ISLAND2a: 桟橋東側フローティングドック・案内看板・watercraft.glb・航跡/水しぶき・
 * 海上リング（現在目標＋次リング予告＋3Dガイド矢印）・障害ブイ・外周ブイを構築＆制御する。
 */
export function buildIslandWatercraftVisuals(
  parent: THREE.Group,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  texBundle: IslandTextureBundle,
  sharedPbr: SharedPbrTexturePack | undefined,
): IslandWatercraftVisualsHandle {
  const group = new THREE.Group();
  group.name = 'IslandWatercraftVisuals';
  parent.add(group);

  const placementRegistry = new PlacementRegistry(collisionWorld);
  const trackedGeos: THREE.BufferGeometry[] = [];
  const trackedMats: THREE.Material[] = [];
  const trackedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    trackedTexs.push(t);
    return t;
  };

  const addMesh = (
    target: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    target.add(m);
    return m;
  };

  // --- 共有 PBR マテリアル群（全テクスチャ付き・castShadow = false） ---
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.78,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      color: 0x6c4f38,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.74,
    }),
  );
  const pontoonFloatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.56,
      metalness: 0.14,
      envMapIntensity: 0.82,
    }),
  );
  const bumperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.78,
      metalness: 0.05,
      envMapIntensity: 0.72,
    }),
  );
  const metalMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.36,
        metalness: 0.74,
        envMapIntensity: 0.88,
      }),
      sharedPbr,
    ),
  );
  const dockBeaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.1,
    }),
  );
  const signTex = trackTex(createWatercraftSignTexture(maxAnisotropy));
  const signFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.42,
      metalness: 0.04,
      envMapIntensity: 0.82,
    }),
  );

  // =========================================================================
  // 1. 小型フローティングドック（木製フロート＋係留杭＋連絡タラップ、placementHelper 登録）
  // =========================================================================
  const dockRoot = new THREE.Group();
  dockRoot.name = 'IslandWatercraftFloatingDock';

  const dockW = ISLAND_WATERCRAFT_DOCK_SPEC.dockWidth;
  const dockD = ISLAND_WATERCRAFT_DOCK_SPEC.dockDepth;
  const deckH = ISLAND_WATERCRAFT_DOCK_SPEC.dockDeckHeightAboveWater;

  // 浮遊パート（波連動で上下する木製デッキ＋フロート＋バンパー）
  const dockFloatPivot = new THREE.Group();
  dockFloatPivot.name = 'IslandWatercraftFloatDeck';
  dockRoot.add(dockFloatPivot);

  // 主甲板（縁ビームと 2cm 以上分離して Z ファイティング完全防止）
  addMesh(
    dockFloatPivot,
    trackGeo(new THREE.BoxGeometry(dockW - 0.28, 0.18, dockD - 0.28)),
    woodMat,
    0,
    deckH - 0.09,
    0,
  );
  // 4辺ダーク木製縁ビーム
  addMesh(
    dockFloatPivot,
    trackGeo(new THREE.BoxGeometry(dockW, 0.22, 0.16)),
    darkWoodMat,
    0,
    deckH - 0.08,
    dockD * 0.5 - 0.06,
  );
  addMesh(
    dockFloatPivot,
    trackGeo(new THREE.BoxGeometry(dockW, 0.22, 0.16)),
    darkWoodMat,
    0,
    deckH - 0.08,
    -dockD * 0.5 + 0.06,
  );
  addMesh(
    dockFloatPivot,
    trackGeo(new THREE.BoxGeometry(0.16, 0.22, dockD - 0.28)),
    darkWoodMat,
    -dockW * 0.5 + 0.06,
    deckH - 0.08,
    0,
  );
  addMesh(
    dockFloatPivot,
    trackGeo(new THREE.BoxGeometry(0.16, 0.22, dockD - 0.28)),
    darkWoodMat,
    dockW * 0.5 - 0.06,
    deckH - 0.08,
    0,
  );
  // 下部ツインフロート（浮体ポンツーン）
  for (const fx of [-dockW * 0.32, dockW * 0.32] as const) {
    addMesh(
      dockFloatPivot,
      trackGeo(new THREE.BoxGeometry(0.92, 0.42, dockD - 0.36)),
      pontoonFloatMat,
      fx,
      deckH - 0.38,
      0,
    );
  }
  // 東海側ラバー防舷材（水上バイク横付けクッション）
  addMesh(
    dockFloatPivot,
    trackGeo(new THREE.CylinderGeometry(0.09, 0.09, dockD - 0.6, 10)),
    bumperMat,
    dockW * 0.5 + 0.07,
    deckH - 0.06,
    0,
    Math.PI * 0.5,
  );
  // 係留クリート2基
  for (const cz of [-1.4, 1.4] as const) {
    addMesh(
      dockFloatPivot,
      trackGeo(new THREE.BoxGeometry(0.16, 0.08, 0.46)),
      metalMat,
      dockW * 0.5 - 0.32,
      deckH + 0.05,
      cz,
    );
  }

  // 海底固定の係留杭4本＋金属リング＋ソーラービーコン灯
  const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.2, 0.23, 3.6, 10));
  const collarGeo = trackGeo(new THREE.TorusGeometry(0.25, 0.04, 8, 14));
  const pilingOffsets: ReadonlyArray<readonly [number, number]> = [
    [-dockW * 0.5 + 0.32, -dockD * 0.5 + 0.32],
    [dockW * 0.5 - 0.32, -dockD * 0.5 + 0.32],
    [-dockW * 0.5 + 0.32, dockD * 0.5 - 0.32],
    [dockW * 0.5 - 0.32, dockD * 0.5 - 0.32],
  ];
  for (let i = 0; i < pilingOffsets.length; i += 1) {
    const [px, pz] = pilingOffsets[i];
    addMesh(dockRoot, pilingGeo, darkWoodMat, px, -0.42, pz);
    addMesh(dockRoot, collarGeo, metalMat, px, deckH + 0.08, pz, Math.PI * 0.5);
  }
  // 南東隅のソーラービーコン柱
  addMesh(
    dockRoot,
    trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.9, 10)),
    metalMat,
    dockW * 0.5 - 0.32,
    deckH + 0.55,
    dockD * 0.5 - 0.32,
  );
  addMesh(
    dockRoot,
    trackGeo(new THREE.SphereGeometry(0.14, 12, 10)),
    dockBeaconMat,
    dockW * 0.5 - 0.32,
    deckH + 1.08,
    dockD * 0.5 - 0.32,
  );

  // 木製桟橋東縁（X=-28.0, Y=0.55）とフローティングドックを結ぶ連絡タラップ（見た目演出）
  const pierRelTopY = ISLAND_PIER_Y - ISLAND_WATER_Y; // +1.80m
  const gangwayRunX = 1.95;
  const gangwayDropY = pierRelTopY - deckH;
  const gangwayLen = Math.hypot(gangwayRunX, gangwayDropY);
  const gangwayRoll = Math.atan2(gangwayDropY, gangwayRunX);
  addMesh(
    dockRoot,
    trackGeo(new THREE.BoxGeometry(gangwayLen, 0.1, 1.65)),
    woodMat,
    -dockW * 0.5 - 0.12,
    (pierRelTopY + deckH) * 0.5 - 0.05,
    0,
    0,
    0,
    -gangwayRoll,
  );

  placementRegistry.placeGroundedObject({
    object: dockRoot,
    parent: group,
    sampleGroundY: () => ISLAND_WATER_Y,
    x: ISLAND_WATERCRAFT_DOCK_SPEC.dockX,
    z: ISLAND_WATERCRAFT_DOCK_SPEC.dockZ,
    halfW: dockW * 0.5,
    halfD: dockD * 0.5,
    yawRad: 0,
    collider: {
      kind: 'box',
      id: 'island_watercraft_floating_dock',
      halfW: dockW * 0.5,
      halfH: 1.5,
      halfD: dockD * 0.5,
      offsetY: -0.6,
    },
  });

  // =========================================================================
  // 2. 桟橋の案内看板（ひらがな表記、placementHelper 接地＋コライダー登録）
  // =========================================================================
  const signRoot = new THREE.Group();
  signRoot.name = 'IslandWatercraftSignboard';
  addMesh(
    signRoot,
    trackGeo(new THREE.BoxGeometry(0.11, 2.05, 0.11)),
    darkWoodMat,
    -0.56,
    1.025,
    0,
  );
  addMesh(
    signRoot,
    trackGeo(new THREE.BoxGeometry(0.11, 2.05, 0.11)),
    darkWoodMat,
    0.56,
    1.025,
    0,
  );
  addMesh(
    signRoot,
    trackGeo(new THREE.BoxGeometry(1.48, 0.86, 0.08)),
    darkWoodMat,
    0,
    1.46,
    0,
  );
  // 表面・裏面サインパネル（枠と 5cm 前後分離して Z ファイティングゼロ）
  addMesh(
    signRoot,
    trackGeo(new THREE.PlaneGeometry(1.36, 0.74)),
    signFaceMat,
    0,
    1.46,
    0.048,
  );
  addMesh(
    signRoot,
    trackGeo(new THREE.PlaneGeometry(1.36, 0.74)),
    signFaceMat,
    0,
    1.46,
    -0.048,
    0,
    Math.PI,
  );
  // 小屋根
  addMesh(
    signRoot,
    trackGeo(new THREE.BoxGeometry(1.64, 0.09, 0.42)),
    pontoonFloatMat,
    0,
    1.98,
    0,
  );

  placementRegistry.placeGroundedObject({
    object: signRoot,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: ISLAND_WATERCRAFT_DOCK_SPEC.signX,
    z: ISLAND_WATERCRAFT_DOCK_SPEC.signZ,
    halfW: 0.76,
    halfD: 0.24,
    yawRad: ISLAND_WATERCRAFT_DOCK_SPEC.signYaw,
    collider: {
      kind: 'box',
      id: 'island_watercraft_signboard',
      halfW: 0.72,
      halfH: 1.0,
      halfD: 0.22,
      yawRad: ISLAND_WATERCRAFT_DOCK_SPEC.signYaw,
    },
  });

  // =========================================================================
  // 3. 水上バイク本体ルート（public/assets/island/watercraft.glb 遅延ロード）
  // =========================================================================
  const craftRoot = new THREE.Group();
  craftRoot.name = 'IslandWatercraftRoot';
  craftRoot.rotation.order = 'YXZ';
  craftRoot.position.set(
    ISLAND_WATERCRAFT_DOCK_SPEC.mooredX,
    ISLAND_WATER_Y - 0.14,
    ISLAND_WATERCRAFT_DOCK_SPEC.mooredZ,
  );
  craftRoot.rotation.set(0, ISLAND_WATERCRAFT_DOCK_SPEC.mooredYaw, 0);
  group.add(craftRoot);

  const craftHullTilt = new THREE.Group();
  craftHullTilt.name = 'IslandWatercraftHullTilt';
  craftHullTilt.rotation.order = 'YXZ';
  craftRoot.add(craftHullTilt);

  const riderAnchor = new THREE.Group();
  riderAnchor.name = 'IslandWatercraftRiderAnchor';
  craftHullTilt.add(riderAnchor);

  interface WatercraftMatSnapshot {
    readonly name: string;
    readonly mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
    readonly color: THREE.Color;
    readonly metalness: number;
    readonly roughness: number;
    readonly emissive: THREE.Color;
    readonly emissiveIntensity: number;
    readonly envMapIntensity: number;
  }

  const originalHullMatSnapshots: WatercraftMatSnapshot[] = [];
  let goldSkinEnabled = false;

  // 特別仕様「クロシオ・ゴールド」時のさりげない黄金エンブレム＆サイドアクセント（共有金属PBR・castShadow=false）
  const goldTrimMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        emissive: new THREE.Color(0x92400e),
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.88,
        envMapIntensity: 1.15,
      }),
      sharedPbr,
    ),
  );
  const goldAccentGroup = new THREE.Group();
  goldAccentGroup.name = 'WatercraftKuroshioGoldTrim';
  goldAccentGroup.visible = false;
  const bowCrestGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
  bowCrestGeo.scale(1.0, 0.45, 1.85);
  addMesh(goldAccentGroup, bowCrestGeo, goldTrimMat, 0, 0.72, 1.18, -0.22, 0, 0);
  const sideRailGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.055, 1.48));
  addMesh(goldAccentGroup, sideRailGeo, goldTrimMat, 0.56, 0.56, -0.04);
  addMesh(goldAccentGroup, sideRailGeo, goldTrimMat, -0.56, 0.56, -0.04);
  craftHullTilt.add(goldAccentGroup);

  const applyGoldSkinToLoadedModel = (): void => {
    goldAccentGroup.visible = goldSkinEnabled;
    for (let i = 0; i < originalHullMatSnapshots.length; i += 1) {
      const snap = originalHullMatSnapshots[i];
      const m = snap.mat;
      if (!goldSkinEnabled) {
        m.color.copy(snap.color);
        m.metalness = snap.metalness;
        m.roughness = snap.roughness;
        m.emissive.copy(snap.emissive);
        m.emissiveIntensity = snap.emissiveIntensity;
        m.envMapIntensity = snap.envMapIntensity;
      } else if (snap.name.includes('Foot') || snap.name.includes('Pad')) {
        m.color.setHex(0x1e3a8a);
        m.metalness = 0.28;
        m.roughness = 0.44;
        m.emissive.setHex(0x0c1e4a);
        m.emissiveIntensity = 0.12;
        m.envMapIntensity = 0.95;
      } else if (snap.name.includes('Registration')) {
        m.color.setHex(0xfef08a);
        m.metalness = 0.65;
        m.roughness = 0.28;
        m.emissive.setHex(0x78500a);
        m.emissiveIntensity = 0.18;
        m.envMapIntensity = 1.1;
      } else if (snap.name.includes('Glass')) {
        m.color.setHex(0x38bdf8);
        m.emissive.setHex(0x0284c7);
        m.emissiveIntensity = 0.22;
        m.envMapIntensity = 1.05;
      } else if (snap.name.includes('Mirror')) {
        m.color.setHex(0xfde68a);
        m.metalness = 0.9;
        m.roughness = 0.15;
        m.emissive.setHex(0x3b2606);
        m.emissiveIntensity = 0.08;
        m.envMapIntensity = 1.2;
      } else {
        // メイン外装 Base_047Other02: 深みのあるロイヤルゴールド
        m.color.setHex(0xf6c453);
        m.metalness = 0.72;
        m.roughness = 0.24;
        m.emissive.setHex(0x3b2606);
        m.emissiveIntensity = 0.14;
        m.envMapIntensity = 1.15;
      }
      m.needsUpdate = true;
    }
  };

  let glbModel: THREE.Group | null = null;
  let loadPromise: Promise<void> | null = null;
  let disposed = false;

  const ensureLoaded = (): Promise<void> => {
    if (disposed || glbModel) return Promise.resolve();
    if (loadPromise) return loadPromise;

    const loader = getGltfLoader();
    const url = resolvePublicAssetUrl('assets/island/watercraft.glb');
    loadPromise = new Promise<void>((resolve) => {
      loader.load(
        url,
        (gltf) => {
          if (disposed) {
            disposeObjectTree(gltf.scene);
            resolve();
            return;
          }
          sanitizeWatercraftGlbMaterials(gltf.scene);
          const captured = new Set<THREE.Material>();
          gltf.scene.traverse((node) => {
            if (!(node instanceof THREE.Mesh)) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (let i = 0; i < mats.length; i += 1) {
              const m = mats[i];
              if (
                !m ||
                captured.has(m) ||
                !(
                  m instanceof THREE.MeshStandardMaterial ||
                  m instanceof THREE.MeshPhysicalMaterial
                )
              ) {
                continue;
              }
              captured.add(m);
              originalHullMatSnapshots.push({
                name: m.name || '',
                mat: m,
                color: m.color.clone(),
                metalness: m.metalness,
                roughness: m.roughness,
                emissive: m.emissive.clone(),
                emissiveIntensity: m.emissiveIntensity,
                envMapIntensity: m.envMapIntensity,
              });
            }
          });
          const wrap = new THREE.Group();
          wrap.name = 'WatercraftGlbNormalized';
          wrap.add(gltf.scene);
          wrap.updateMatrixWorld(true);
          _box.setFromObject(wrap);
          _box.getSize(_size);
          _box.getCenter(_center);
          // 実測全長 3.30m・+Z 前向き・minY = 0 へ厳密正規化
          const len = Math.max(0.001, _size.z);
          const scale = 3.3 / len;
          gltf.scene.scale.setScalar(scale);
          wrap.updateMatrixWorld(true);
          _box.setFromObject(wrap);
          _box.getCenter(_center);
          gltf.scene.position.set(-_center.x, -_box.min.y, -_center.z);
          wrap.updateMatrixWorld(true);

          glbModel = wrap;
          craftHullTilt.add(wrap);
          applyGoldSkinToLoadedModel();
          resolve();
        },
        undefined,
        (err) => {
          console.warn('[islandWatercraft] Failed to load watercraft.glb:', err);
          loadPromise = null;
          resolve();
        },
      );
    });
    return loadPromise;
  };

  // =========================================================================
  // 4. 速度・ブースト連動 V 字航跡（波面追従ウェイク 1 DC）＆
  //    3層カメラ向きビルボード水しぶき（InstancedMesh 1 DC・カスタムシェーダー不使用）
  // =========================================================================
  const wakeTex = trackTex(createWatercraftVWakeTexture());
  const wakeGeo = trackGeo(new THREE.PlaneGeometry(6.4, 15.0, 2, 8));
  // V字先端(v=1)を z=0（船尾直後）、広がる尾側(v=0)を z=-15.0（後方）、法線を +Y に焼き込む
  wakeGeo.rotateX(-Math.PI * 0.5);
  wakeGeo.rotateY(Math.PI);
  wakeGeo.translate(0, 0, -7.5);
  const wakePosAttr = wakeGeo.attributes.position as THREE.BufferAttribute;
  wakePosAttr.setUsage(THREE.DynamicDrawUsage);

  const wakeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: wakeTex,
      color: 0xf8fdff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
    }),
  );
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.name = 'WatercraftVWake';
  wakeMesh.frustumCulled = false;
  wakeMesh.renderOrder = 10;
  wakeMesh.castShadow = false;
  wakeMesh.receiveShadow = false;
  wakeMesh.visible = false;
  // 船体の喫水沈み込みに影響されないよう group 直下へ配置し、各頂点 Y を実海面+0.10m へ追従
  group.add(wakeMesh);

  // 160粒ゼロアロケーション 3層水しぶきプール（ジェット噴流＋左右バウスプレー＋サメ水柱、1 DC）
  const sprayTex = trackTex(createWaterSpraySplashTexture());
  const sprayBillboardGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const sprayMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: sprayTex,
      color: 0xf8fdff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const sprayInst = new THREE.InstancedMesh(
    sprayBillboardGeo,
    sprayMat,
    SPRAY_PARTICLE_COUNT,
  );
  sprayInst.name = 'WatercraftSprayBillboards';
  sprayInst.count = 0;
  sprayInst.castShadow = false;
  sprayInst.receiveShadow = false;
  sprayInst.frustumCulled = false;
  sprayInst.renderOrder = 14;
  sprayInst.visible = false;
  sprayInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(sprayInst);

  const sprayPos = new Float32Array(SPRAY_PARTICLE_COUNT * 3);
  const sprayVel = new Float32Array(SPRAY_PARTICLE_COUNT * 3);
  const sprayLife = new Float32Array(SPRAY_PARTICLE_COUNT);
  const sprayMaxLife = new Float32Array(SPRAY_PARTICLE_COUNT);
  const sprayStartSize = new Float32Array(SPRAY_PARTICLE_COUNT);
  const sprayEndSize = new Float32Array(SPRAY_PARTICLE_COUNT);
  const sprayAngle = new Float32Array(SPRAY_PARTICLE_COUNT);
  const spraySpin = new Float32Array(SPRAY_PARTICLE_COUNT);
  const sprayGravity = new Float32Array(SPRAY_PARTICLE_COUNT);
  const sprayDrag = new Float32Array(SPRAY_PARTICLE_COUNT);

  for (let i = 0; i < SPRAY_PARTICLE_COUNT; i += 1) {
    sprayPos[i * 3 + 1] = -999;
    sprayLife[i] = 0;
    sprayMaxLife[i] = 0.6;
  }

  let hasLiveSpray = false;
  let sprayCursor = 0;
  let jetEmitAccum = 0;
  let bowEmitAccum = 0;
  let sprayBurstPending = 0;
  let prevWaveY = 0;
  let hasPrevWaveY = false;
  let sprayRngState = 918273;
  const nextSprayRand = (): number => {
    sprayRngState = (sprayRngState * 1664525 + 1013904223) >>> 0;
    return sprayRngState / 4294967296;
  };

  const spawnSprayParticle = (
    wx: number,
    wy: number,
    wz: number,
    vx: number,
    vy: number,
    vz: number,
    lifeSec: number,
    startSize: number,
    endSize: number,
    gravity: number,
    drag: number,
    spinRadSec: number,
  ): void => {
    if (
      !Number.isFinite(wx) ||
      !Number.isFinite(wy) ||
      !Number.isFinite(wz) ||
      !Number.isFinite(vx) ||
      !Number.isFinite(vy) ||
      !Number.isFinite(vz)
    ) {
      return;
    }
    const idx = sprayCursor;
    sprayCursor = (sprayCursor + 1) % SPRAY_PARTICLE_COUNT;
    const o = idx * 3;
    sprayPos[o] = wx;
    sprayPos[o + 1] = wy;
    sprayPos[o + 2] = wz;
    sprayVel[o] = vx;
    sprayVel[o + 1] = vy;
    sprayVel[o + 2] = vz;
    sprayLife[idx] = lifeSec;
    sprayMaxLife[idx] = lifeSec;
    sprayStartSize[idx] = startSize;
    sprayEndSize[idx] = endSize;
    sprayGravity[idx] = gravity;
    sprayDrag[idx] = drag;
    spraySpin[idx] = spinRadSec;
    sprayAngle[idx] = nextSprayRand() * Math.PI * 2;
    hasLiveSpray = true;
  };

  const clearAllSpray = (): void => {
    for (let i = 0; i < SPRAY_PARTICLE_COUNT; i += 1) {
      sprayLife[i] = 0;
      sprayPos[i * 3 + 1] = -999;
    }
    jetEmitAccum = 0;
    bowEmitAccum = 0;
    sprayBurstPending = 0;
    hasPrevWaveY = false;
    hasLiveSpray = false;
    sprayInst.count = 0;
    sprayInst.visible = false;
    wakeMesh.visible = false;
    wakeMat.opacity = 0;
  };

  const emitWaterColumn = (wx: number, wz: number, intensity = 2.0): void => {
    if (!Number.isFinite(wx) || !Number.isFinite(wz)) return;
    const count = Math.min(44, Math.round(22 * Math.max(0.6, intensity)));
    const baseY = ISLAND_WATER_Y + 0.25;
    for (let k = 0; k < count; k += 1) {
      const ang = (k / count) * Math.PI * 2 + (nextSprayRand() - 0.5) * 0.35;
      const radial = 1.8 + nextSprayRand() * 4.4;
      const tallFactor = k % 3 === 0 ? 1.0 : 0.72;
      spawnSprayParticle(
        wx + Math.cos(ang) * (0.4 + nextSprayRand() * 1.15),
        baseY + nextSprayRand() * 0.35,
        wz + Math.sin(ang) * (0.4 + nextSprayRand() * 1.15),
        Math.cos(ang) * radial,
        (5.0 + nextSprayRand() * 6.2) * tallFactor,
        Math.sin(ang) * radial,
        0.58 + nextSprayRand() * 0.48,
        0.85 + nextSprayRand() * 0.5,
        1.9 + nextSprayRand() * 0.9,
        12.0,
        1.1,
        (nextSprayRand() - 0.5) * 3.4,
      );
    }
  };

  /**
   * PHASE 6-ISLAND2a-4: 着水スプラッシュバースト（既存 160 粒ビルボードプール再利用・追加 DC 0・新シェーダー 0）。
   */
  const emitLandingSplashBurst = (wx: number, wz: number, intensity = 1.2): void => {
    if (!Number.isFinite(wx) || !Number.isFinite(wz)) return;
    const k = Math.max(0.6, Math.min(2.0, intensity));
    const count = Math.min(48, Math.round(28 * k));
    const baseY = ISLAND_WATER_Y + 0.22;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + (nextSprayRand() - 0.5) * 0.28;
      const isTallPlume = i % 3 === 0;
      const radial = (3.0 + nextSprayRand() * 5.2) * (0.78 + 0.28 * k);
      const upVel = (isTallPlume ? 5.2 + nextSprayRand() * 3.6 : 3.8 + nextSprayRand() * 2.8) * (0.8 + 0.22 * k);
      spawnSprayParticle(
        wx + Math.cos(ang) * (0.65 + nextSprayRand() * 1.15),
        baseY + nextSprayRand() * 0.25,
        wz + Math.sin(ang) * (0.65 + nextSprayRand() * 1.15),
        Math.cos(ang) * radial,
        upVel,
        Math.sin(ang) * radial,
        0.52 + nextSprayRand() * 0.42,
        0.65 + nextSprayRand() * 0.45,
        1.45 + nextSprayRand() * 0.65,
        12.4,
        1.15,
        (nextSprayRand() - 0.5) * 4.4,
      );
    }
  };

  // =========================================================================
  // 5. 海上リング（現在目標：明るいシアン/ゴールド＋次リング予告＋3Dガイド矢印）
  // =========================================================================
  const ringTex = trackTex(createRingEnergyTexture());

  const currentRingGroup = new THREE.Group();
  currentRingGroup.name = 'WatercraftCurrentRing';
  currentRingGroup.visible = false;
  group.add(currentRingGroup);

  const currentRingMainMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: ringTex,
      color: 0x38f8ff,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    }),
  );
  const currentRingOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.88,
    }),
  );
  const currentRingGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  addMesh(
    currentRingGroup,
    trackGeo(new THREE.TorusGeometry(1.0, 0.082, 12, 32)),
    currentRingMainMat,
  );
  addMesh(
    currentRingGroup,
    trackGeo(new THREE.TorusGeometry(1.13, 0.032, 8, 28)),
    currentRingOuterMat,
  );
  addMesh(
    currentRingGroup,
    trackGeo(new THREE.CircleGeometry(0.94, 24)),
    currentRingGlowMat,
  );

  // 次のリング（薄い予告表示）
  const nextRingGroup = new THREE.Group();
  nextRingGroup.name = 'WatercraftNextRingPreview';
  nextRingGroup.visible = false;
  group.add(nextRingGroup);

  const nextRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  addMesh(
    nextRingGroup,
    trackGeo(new THREE.TorusGeometry(1.0, 0.065, 10, 24)),
    nextRingMat,
  );

  // 3D ガイド矢印（水上バイク頭上に浮かび、常に現在の目標リング方向を明示）
  const guideArrowGroup = new THREE.Group();
  guideArrowGroup.name = 'WatercraftGuideArrow';
  guideArrowGroup.visible = false;
  group.add(guideArrowGroup);

  const guideArrowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.94,
    }),
  );
  const guideArrowRimMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.88,
    }),
  );
  // 矢印の先端が +Z 方向を向くよう造形
  addMesh(
    guideArrowGroup,
    trackGeo(new THREE.ConeGeometry(0.42, 0.88, 6)),
    guideArrowMat,
    0,
    0,
    0.48,
    Math.PI * 0.5,
  );
  addMesh(
    guideArrowGroup,
    trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.72)),
    guideArrowRimMat,
    0,
    0,
    -0.24,
  );

  // =========================================================================
  // 6. むずかしいコース専用：大型赤白障害ブイ（InstancedMesh 2 DC）
  // =========================================================================
  const hardBuoys = WATERCRAFT_COURSES.hard.obstacleBuoys;
  const redWhiteTex = trackTex(createBuoyStripeTexture('#dc2626', '#f8fafc'));
  const obstacleBuoyBodyGeo = trackGeo(new THREE.CylinderGeometry(0.92, 1.42, 2.35, 14));
  const obstacleBuoyBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: redWhiteTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.44,
      metalness: 0.08,
      envMapIntensity: 0.85,
    }),
  );
  const obstacleBuoyCapGeo = trackGeo(new THREE.SphereGeometry(0.42, 10, 8));
  const obstacleBuoyCapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      roughness: 0.28,
      metalness: 0.1,
    }),
  );
  const obstacleBuoyInst = new THREE.InstancedMesh(
    obstacleBuoyBodyGeo,
    obstacleBuoyBodyMat,
    hardBuoys.length,
  );
  obstacleBuoyInst.name = 'WatercraftHardObstacleBuoys';
  obstacleBuoyInst.castShadow = false;
  obstacleBuoyInst.receiveShadow = true;
  obstacleBuoyInst.visible = false;
  group.add(obstacleBuoyInst);

  const obstacleBuoyCapInst = new THREE.InstancedMesh(
    obstacleBuoyCapGeo,
    obstacleBuoyCapMat,
    hardBuoys.length,
  );
  obstacleBuoyCapInst.name = 'WatercraftHardObstacleBuoyCaps';
  obstacleBuoyCapInst.castShadow = false;
  obstacleBuoyCapInst.visible = false;
  group.add(obstacleBuoyCapInst);

  // =========================================================================
  // 7. 外周境界ブイ（水上バイク乗車中のみ表示、1 DC）
  // =========================================================================
  const orangeWhiteTex = trackTex(createBuoyStripeTexture('#f97316', '#f8fafc'));
  const outerBuoyGeo = trackGeo(new THREE.CylinderGeometry(0.65, 1.05, 2.2, 10));
  const outerBuoyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: orangeWhiteTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.48,
      metalness: 0.06,
      envMapIntensity: 0.82,
    }),
  );
  const outerBuoyInst = new THREE.InstancedMesh(
    outerBuoyGeo,
    outerBuoyMat,
    OUTER_BUOY_COUNT,
  );
  outerBuoyInst.name = 'WatercraftOuterPerimeterBuoys';
  outerBuoyInst.castShadow = false;
  outerBuoyInst.visible = false;
  for (let i = 0; i < OUTER_BUOY_COUNT; i += 1) {
    const a = (i / OUTER_BUOY_COUNT) * Math.PI * 2;
    const bx = Math.cos(a) * (WATERCRAFT_OUTER_BOUNDARY_RADIUS_M + 2.0);
    const bz = Math.sin(a) * (WATERCRAFT_OUTER_BOUNDARY_RADIUS_M + 2.0);
    _dummy.position.set(bx, ISLAND_WATER_Y + 0.55, bz);
    _dummy.rotation.set(0, a, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    outerBuoyInst.setMatrixAt(i, _dummy.matrix);
  }
  outerBuoyInst.instanceMatrix.needsUpdate = true;
  group.add(outerBuoyInst);

  // =========================================================================
  // 8. PHASE 6-ISLAND2a-4: 海上フローティングジャンプ台（常設3基＋ふつう2基＋むずかしい2基）
  // =========================================================================
  const rampChevronTex = trackTex(createJumpRampChevronTexture(maxAnisotropy));
  const rampChevronMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rampChevronTex,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.82,
    }),
  );
  const rampBeaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.24,
      metalness: 0.1,
    }),
  );
  const rampFlagMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: orangeWhiteTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.55,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );

  interface RampVisualEntry {
    readonly def: WatercraftJumpRampDef;
    readonly root: THREE.Group;
    readonly floatPivot: THREE.Group;
  }

  const rampFloatGeoCache = new Map<string, THREE.BufferGeometry>();
  const getSharedRampGeo = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
    const existing = rampFloatGeoCache.get(key);
    if (existing) return existing;
    const g = trackGeo(make());
    rampFloatGeoCache.set(key, g);
    return g;
  };

  const buildFloatingJumpRamp = (def: WatercraftJumpRampDef): RampVisualEntry => {
    const rampRoot = new THREE.Group();
    rampRoot.name = `JumpRamp_${def.id}`;
    rampRoot.position.set(def.x, ISLAND_WATER_Y, def.z);
    rampRoot.rotation.set(0, def.yaw, 0);

    const floatPivot = new THREE.Group();
    floatPivot.name = `JumpRampFloat_${def.id}`;
    rampRoot.add(floatPivot);

    const halfW = def.width * 0.5;
    const halfL = def.length * 0.5;
    const startY = -0.05;
    const rise = def.height - startY;
    const slopeLen = Math.hypot(def.length, rise);
    const slopeAngle = Math.atan2(rise, def.length);
    const midY = (startY + def.height) * 0.5;
    const slabThick = 0.24;
    const normalY = Math.cos(slopeAngle);
    const normalZ = -Math.sin(slopeAngle);

    // 傾斜木製スロープ本体（下から浮体トラスまで一体支持）
    const deckGeo = getSharedRampGeo(
      `deck_${def.width}_${slopeLen.toFixed(2)}`,
      () => new THREE.BoxGeometry(def.width, slabThick, slopeLen),
    );
    const deckOffset = -slabThick * 0.5;
    addMesh(
      floatPivot,
      deckGeo,
      woodMat,
      0,
      midY + normalY * deckOffset,
      normalZ * deckOffset,
      -slopeAngle,
    );

    // スロープ上面の黄×黒 進行方向シェブロンシート（+3cm 分離で Z ファイティング完全防止）
    const chevGeo = getSharedRampGeo(
      `chev_${def.width}_${slopeLen.toFixed(2)}`,
      () => {
        const g = new THREE.PlaneGeometry(def.width - 0.36, slopeLen - 0.16);
        g.rotateX(-Math.PI * 0.5);
        g.rotateY(Math.PI);
        return g;
      },
    );
    const chevOffset = 0.03;
    addMesh(
      floatPivot,
      chevGeo,
      rampChevronMat,
      0,
      midY + normalY * chevOffset,
      normalZ * chevOffset,
      -slopeAngle,
    );

    // 傾斜サイド縁ビーム（左右2本）
    const railGeo = getSharedRampGeo(
      `rail_${slopeLen.toFixed(2)}`,
      () => new THREE.BoxGeometry(0.18, 0.36, slopeLen + 0.08),
    );
    for (const side of [-1, 1] as const) {
      addMesh(
        floatPivot,
        railGeo,
        darkWoodMat,
        side * (halfW - 0.06),
        midY + normalY * -0.02,
        normalZ * -0.02,
        -slopeAngle,
      );
    }

    // 両サイドの大型オレンジ×白 海用浮きフロート（ポンツーン＋先端円錐ノーズ）
    const pontoonGeo = getSharedRampGeo(
      `pontoon_${def.length}`,
      () => {
        const g = new THREE.CylinderGeometry(0.46, 0.46, def.length + 0.5, 12);
        g.rotateX(Math.PI * 0.5);
        return g;
      },
    );
    const noseGeo = getSharedRampGeo(
      'pontoon_nose',
      () => {
        const g = new THREE.ConeGeometry(0.46, 0.72, 12);
        g.rotateX(Math.PI * 0.5);
        return g;
      },
    );
    const rearCapGeo = getSharedRampGeo(
      'pontoon_rear',
      () => {
        const g = new THREE.ConeGeometry(0.46, 0.72, 12);
        g.rotateX(-Math.PI * 0.5);
        return g;
      },
    );
    const strutGeo = getSharedRampGeo(
      `strut_${def.height}`,
      () => new THREE.CylinderGeometry(0.075, 0.085, def.height + 0.12, 8),
    );
    const midStrutGeo = getSharedRampGeo(
      `mid_strut_${def.height}`,
      () => new THREE.CylinderGeometry(0.065, 0.075, def.height * 0.55, 8),
    );
    const beaconPoleGeo = getSharedRampGeo(
      'beacon_pole',
      () => new THREE.CylinderGeometry(0.055, 0.065, 1.35, 8),
    );
    const beaconBallGeo = getSharedRampGeo(
      'beacon_ball',
      () => new THREE.SphereGeometry(0.18, 10, 8),
    );
    const flagGeo = getSharedRampGeo(
      'ramp_flag',
      () => new THREE.PlaneGeometry(0.68, 0.36),
    );

    for (const side of [-1, 1] as const) {
      const fx = side * (halfW + 0.46);
      addMesh(floatPivot, pontoonGeo, outerBuoyMat, fx, 0.08, 0);
      addMesh(floatPivot, noseGeo, outerBuoyMat, fx, 0.08, halfL + 0.61);
      addMesh(floatPivot, rearCapGeo, outerBuoyMat, fx, 0.08, -(halfL + 0.61));

      // 金属トラス支柱（先端＋中間）
      addMesh(
        floatPivot,
        strutGeo,
        metalMat,
        side * (halfW + 0.06),
        def.height * 0.5,
        halfL - 0.36,
      );
      addMesh(
        floatPivot,
        midStrutGeo,
        metalMat,
        side * (halfW + 0.06),
        def.height * 0.25,
        0,
      );

      // 飛び出し先端ガイドポール＋夜間発光ビーコン＋フラッグ
      const poleX = side * (halfW + 0.08);
      const poleZ = halfL - 0.16;
      addMesh(floatPivot, beaconPoleGeo, metalMat, poleX, def.height + 0.66, poleZ);
      addMesh(floatPivot, beaconBallGeo, rampBeaconMat, poleX, def.height + 1.38, poleZ);
      addMesh(
        floatPivot,
        flagGeo,
        rampFlagMat,
        poleX,
        def.height + 1.06,
        poleZ + 0.36,
        0,
        Math.PI * 0.5,
      );
    }

    // 先端下部の横クロスバー（剛性フレーム）
    const crossGeo = getSharedRampGeo(
      `cross_${def.width}`,
      () => new THREE.BoxGeometry(def.width + 0.96, 0.14, 0.14),
    );
    addMesh(floatPivot, crossGeo, metalMat, 0, def.height * 0.48, halfL - 0.36);

    group.add(rampRoot);
    return { def, root: rampRoot, floatPivot };
  };

  const freerideRampEntries = ISLAND_FREERIDE_JUMP_RAMPS.map(buildFloatingJumpRamp);
  const normalRampEntries = WATERCRAFT_COURSES.normal.jumpRamps.map((d) => {
    const entry = buildFloatingJumpRamp(d);
    entry.root.visible = false;
    return entry;
  });
  const hardRampEntries = WATERCRAFT_COURSES.hard.jumpRamps.map((d) => {
    const entry = buildFloatingJumpRamp(d);
    entry.root.visible = false;
    return entry;
  });

  let ringFlashSec = 0;

  return {
    group,
    ensureLoaded,
    getRiderAnchor: () => riderAnchor,
    setNightFactor: (factor: number) => {
      const nf = Math.max(0, Math.min(1, factor));
      dockBeaconMat.emissiveIntensity = 0.45 + nf * 1.65;
      obstacleBuoyCapMat.emissiveIntensity = 0.55 + nf * 1.4;
      rampBeaconMat.emissiveIntensity = 0.65 + nf * 1.85;
      const r = 0.97 - nf * 0.34;
      const g = 0.99 - nf * 0.21;
      const b = 1.0 - nf * 0.12;
      sprayMat.color.setRGB(r, g, b);
      wakeMat.color.setRGB(r, g, b);
    },
    triggerRingPassFlash: () => {
      ringFlashSec = 0.32;
    },
    triggerSplashBurst: (intensity = 1.0) => {
      sprayBurstPending = Math.max(sprayBurstPending, Math.min(2.0, intensity));
    },
    triggerLandingSplashBurst: (wx: number, wz: number, intensity = 1.2) => {
      emitLandingSplashBurst(wx, wz, intensity);
    },
    triggerWaterColumnBurst: (wx: number, wz: number, intensity = 2.0) => {
      emitWaterColumn(wx, wz, intensity);
    },
    clearSpray: () => {
      clearAllSpray();
    },
    syncState: (
      dt: number,
      oceanTimeSec: number,
      sim: WatercraftSimState,
      cameraQuat?: THREE.Quaternion,
    ) => {
      const safeDt = Math.max(0, Math.min(0.05, dt));

      // フローティングドックの穏やかな波揺れ
      const dockWave = sampleIslandOceanWaveOffset(
        ISLAND_WATERCRAFT_DOCK_SPEC.dockX,
        ISLAND_WATERCRAFT_DOCK_SPEC.dockZ,
        oceanTimeSec,
      );
      dockFloatPivot.position.y = dockWave * 0.72;
      dockFloatPivot.rotation.set(
        Math.sin(oceanTimeSec * 1.15) * 0.015,
        0,
        Math.cos(oceanTimeSec * 0.92) * 0.018,
      );

      // 水上バイク本体の姿勢反映（搭乗中は物理 sim、非搭乗中はドック横で波に揺れて待機）
      if (sim.active) {
        craftRoot.position.set(sim.x, sim.y, sim.z);
        craftRoot.rotation.set(0, sim.yaw, 0);
        craftHullTilt.rotation.set(sim.pitchRad, 0, sim.rollRad);
      } else {
        const mooredWave = sampleIslandOceanWaveOffset(
          ISLAND_WATERCRAFT_DOCK_SPEC.mooredX,
          ISLAND_WATERCRAFT_DOCK_SPEC.mooredZ,
          oceanTimeSec,
        );
        craftRoot.position.set(
          ISLAND_WATERCRAFT_DOCK_SPEC.mooredX,
          ISLAND_WATER_Y + mooredWave - 0.14,
          ISLAND_WATERCRAFT_DOCK_SPEC.mooredZ,
        );
        craftRoot.rotation.set(
          0,
          ISLAND_WATERCRAFT_DOCK_SPEC.mooredYaw + Math.sin(oceanTimeSec * 0.7) * 0.04,
          0,
        );
        craftHullTilt.rotation.set(
          Math.sin(oceanTimeSec * 1.35) * 0.03,
          0,
          Math.cos(oceanTimeSec * 1.05) * 0.045,
        );
      }

      // 外周ブイ表示切替
      outerBuoyInst.visible = sim.active;

      const fwdX = Math.sin(sim.yaw);
      const fwdZ = Math.cos(sim.yaw);
      const leftX = Math.cos(sim.yaw);
      const leftZ = -Math.sin(sim.yaw);

      // 第1層: 実海面波高へ全頂点追従する V 字航跡（+0.10m クリアランス・polygonOffset・1 DC）
      const speedAbs = Math.hypot(sim.vx, sim.vz);
      const speedNorm = Math.min(1, speedAbs / 24.0);
      const airWakeFade = sim.isAirborne
        ? Math.max(0, 1 - sim.jumpY * 0.72)
        : sim.isOnRamp
          ? 0.25
          : 1.0;
      if (
        sim.active &&
        speedAbs > 1.2 &&
        airWakeFade > 0.05 &&
        (!sim.isAirborne || sim.jumpY <= 1.35) &&
        Number.isFinite(sim.x) &&
        Number.isFinite(sim.z)
      ) {
        wakeMesh.visible = true;
        const boostScale = sim.isBoosting ? 1.32 : 1.0;
        const driftWiden = 1.0 + sim.driftIntensity * 0.48;
        const scaleX = (0.74 + speedNorm * 0.66) * driftWiden;
        const scaleZ = (0.55 + speedNorm * 0.85) * boostScale;
        const anchorX = sim.x - fwdX * 0.55;
        const anchorZ = sim.z - fwdZ * 0.55;
        wakeMesh.position.set(anchorX, 0, anchorZ);
        wakeMesh.rotation.set(0, sim.yaw, 0);
        wakeMesh.scale.set(scaleX, 1, scaleZ);
        for (let vi = 0; vi < wakePosAttr.count; vi += 1) {
          const sx = wakePosAttr.getX(vi) * scaleX;
          const sz = wakePosAttr.getZ(vi) * scaleZ;
          const wx = anchorX + leftX * sx + fwdX * sz;
          const wz = anchorZ + leftZ * sx + fwdZ * sz;
          const waveY = sampleIslandOceanWaveOffset(wx, wz, oceanTimeSec);
          wakePosAttr.setY(vi, ISLAND_WATER_Y + waveY + 0.1);
        }
        wakePosAttr.needsUpdate = true;
        wakeMat.opacity =
          Math.min(
            0.92,
            (0.36 + speedNorm * 0.52) * (sim.isBoosting ? 1.15 : 1.0),
          ) * airWakeFade;
      } else {
        wakeMesh.visible = false;
        wakeMat.opacity = 0;
      }

      // 第2層・第3層: 後方ジェット噴流（ルースターテール）＋左右バウ・スプレー（波切り跳ね上げ）
      const seaSurfaceAtCraft =
        ISLAND_WATER_Y +
        (sim.active ? sampleIslandOceanWaveOffset(sim.x, sim.z, oceanTimeSec) : 0);

      let waveCrestHit = false;
      if (sim.active && sim.sharkAttackPhase === 'none' && !sim.isAirborne && !sim.isOnRamp) {
        const waveLocal = seaSurfaceAtCraft - ISLAND_WATER_Y;
        if (hasPrevWaveY && speedAbs > 7.5 && waveLocal - prevWaveY > 0.014) {
          waveCrestHit = true;
        }
        prevWaveY = waveLocal;
        hasPrevWaveY = true;
      } else {
        hasPrevWaveY = false;
      }

      if (
        sim.active &&
        sim.sharkAttackPhase === 'none' &&
        (speedAbs > 1.8 || sim.throttle > 0.12)
      ) {
        // 第2層: 後方ジェット噴流（ルースターテール：滞空時は控えめにして浮遊感を強調）
        const throttleFactor = Math.max(sim.throttle, sim.isBoosting ? 1.0 : 0.0);
        const jetAirScale = sim.isAirborne ? 0.2 : sim.isOnRamp ? 0.45 : 1.0;
        const jetRate =
          (24 +
            speedNorm * 56 +
            throttleFactor * 28 +
            (sim.isBoosting ? 54 : 0)) *
          jetAirScale;
        jetEmitAccum += jetRate * safeDt;
        const jetCount = Math.min(10, Math.floor(jetEmitAccum));
        jetEmitAccum -= jetCount;

        const sternX = sim.x - fwdX * 1.65;
        const sternZ = sim.z - fwdZ * 1.65;
        const sternY = Math.max(seaSurfaceAtCraft + 0.2, sim.y + 0.34);
        for (let k = 0; k < jetCount; k += 1) {
          const rA = nextSprayRand() - 0.5;
          const rB = nextSprayRand();
          const jetBack = -(
            4.0 +
            speedNorm * 6.8 +
            throttleFactor * 2.5 +
            (sim.isBoosting ? 5.0 : 0)
          );
          const upVel =
            2.9 +
            rB * 2.4 +
            throttleFactor * 1.8 +
            (sim.isBoosting ? 2.4 : 0);
          const spread = rA * (1.6 + sim.driftIntensity * 2.4);
          spawnSprayParticle(
            sternX + leftX * (rA * 0.42),
            sternY + rB * 0.12,
            sternZ + leftZ * (rA * 0.42),
            fwdX * jetBack + leftX * spread,
            upVel,
            fwdZ * jetBack + leftZ * spread,
            0.42 + rB * 0.38,
            0.38 + rB * 0.24,
            (0.86 + rB * 0.4) * (sim.isBoosting ? 1.16 : 1.0),
            11.8,
            1.35,
            (nextSprayRand() - 0.5) * 4.5,
          );
        }

        // 第3層: 左右バウ・スプレー（滞空中はゼロ、ランプ上はごく控えめ）
        const bankAbs = Math.abs(sim.rollRad);
        const turnBoost = bankAbs > 0.08 ? Math.min(1, bankAbs / 0.32) : 0;
        const bowAirScale = sim.isAirborne ? 0.0 : sim.isOnRamp ? 0.12 : 1.0;
        const bowRate =
          ((speedAbs > 3.0 ? 14 + speedNorm * 34 : 0) +
            turnBoost * 40 +
            sim.driftIntensity * 46 +
            (sim.isBoosting ? 30 : 0) +
            (waveCrestHit ? 50 : 0)) *
          bowAirScale;
        bowEmitAccum += bowRate * safeDt;
        const bowCount = Math.min(10, Math.floor(bowEmitAccum));
        bowEmitAccum -= bowCount;

        const bowBaseY = Math.max(seaSurfaceAtCraft + 0.18, sim.y + 0.28);
        for (let k = 0; k < bowCount; k += 1) {
          // バンク側（右傾き rollRad > 0 なら右 = -left、左傾きなら左 = +left）を強調
          let side: -1 | 1;
          if (bankAbs > 0.08) {
            const bankedSide: -1 | 1 = sim.rollRad > 0 ? -1 : 1;
            side = nextSprayRand() < 0.74 ? bankedSide : (-bankedSide as -1 | 1);
          } else {
            side = k % 2 === 0 ? -1 : 1;
          }
          const isBankedSide =
            bankAbs > 0.08 &&
            ((sim.rollRad > 0 && side === -1) || (sim.rollRad < 0 && side === 1));
          const chineOffsetFwd = 0.2 + nextSprayRand() * 0.85;
          const rB = nextSprayRand();
          const outSpeed =
            2.6 +
            speedNorm * 3.4 +
            (isBankedSide ? 2.6 + sim.driftIntensity * 3.0 : 0.9) +
            (sim.isBoosting ? 1.5 : 0) +
            (waveCrestHit ? 1.8 : 0);
          const upVel =
            2.0 +
            rB * 2.1 +
            (isBankedSide ? 1.6 + sim.driftIntensity * 1.5 : 0.4) +
            (waveCrestHit ? 1.5 : 0);
          const fwdCarry = speedAbs * 0.24 - 1.2;
          spawnSprayParticle(
            sim.x + fwdX * chineOffsetFwd + leftX * (side * 0.72),
            bowBaseY + rB * 0.1,
            sim.z + fwdZ * chineOffsetFwd + leftZ * (side * 0.72),
            leftX * (side * outSpeed) + fwdX * fwdCarry,
            upVel,
            leftZ * (side * outSpeed) + fwdZ * fwdCarry,
            0.38 + rB * 0.36,
            0.35 + rB * 0.22,
            0.82 + rB * 0.38,
            10.8,
            1.45,
            (nextSprayRand() - 0.5) * 5.2,
          );
        }
      }

      if (sprayBurstPending > 0.05) {
        const burstCount = Math.min(28, Math.round(14 * sprayBurstPending));
        const burstBaseY = Math.max(seaSurfaceAtCraft + 0.22, sim.y + 0.32);
        for (let k = 0; k < burstCount; k += 1) {
          const ang = (k / burstCount) * Math.PI * 2 + (nextSprayRand() - 0.5) * 0.25;
          const spd = 2.8 + nextSprayRand() * 3.8 * sprayBurstPending;
          spawnSprayParticle(
            sim.x + Math.cos(ang) * 0.85,
            burstBaseY,
            sim.z + Math.sin(ang) * 0.85,
            Math.cos(ang) * spd,
            3.2 + nextSprayRand() * 3.2 * Math.min(1.5, sprayBurstPending),
            Math.sin(ang) * spd,
            0.45 + nextSprayRand() * 0.32,
            0.46 + nextSprayRand() * 0.28,
            1.05 + nextSprayRand() * 0.52,
            11.4,
            1.25,
            (nextSprayRand() - 0.5) * 4.2,
          );
        }
        sprayBurstPending = 0;
      }

      if (!hasLiveSpray) {
        if (sprayInst.visible || sprayInst.count !== 0) {
          sprayInst.count = 0;
          sprayInst.visible = false;
        }
      } else {
        if (cameraQuat) {
          _billboardBaseQuat.copy(cameraQuat);
        } else {
          _fallbackCamPos.set(
            sim.x - fwdX * 7.0,
            sim.y + 2.6,
            sim.z - fwdZ * 7.0,
          );
          _fallbackTarget.set(sim.x, sim.y + 1.0, sim.z);
          _fallbackLookMat.lookAt(_fallbackCamPos, _fallbackTarget, _upAxis);
          _billboardBaseQuat.setFromRotationMatrix(_fallbackLookMat);
        }

        let activeSprayCount = 0;
        const seaKillY = ISLAND_WATER_Y - 0.26;
        for (let i = 0; i < SPRAY_PARTICLE_COUNT; i += 1) {
          const life = sprayLife[i];
          if (life <= 0) continue;
          const nextLife = life - safeDt;
          const o = i * 3;
          if (nextLife <= 0) {
            sprayLife[i] = 0;
            sprayPos[o + 1] = -999;
            continue;
          }
          const dragMul = Math.exp(-sprayDrag[i] * safeDt);
          const vx = sprayVel[o] * dragMul;
          const vy = sprayVel[o + 1] - sprayGravity[i] * safeDt;
          const vz = sprayVel[o + 2] * dragMul;
          const px = sprayPos[o] + vx * safeDt;
          const py = sprayPos[o + 1] + vy * safeDt;
          const pz = sprayPos[o + 2] + vz * safeDt;

          // 海面着水（波谷より十分下）または非有限値で即時消滅
          if (
            !Number.isFinite(px) ||
            !Number.isFinite(py) ||
            !Number.isFinite(pz) ||
            (py <= seaKillY && vy < 0)
          ) {
            sprayLife[i] = 0;
            sprayPos[o + 1] = -999;
            continue;
          }

          sprayVel[o] = vx;
          sprayVel[o + 1] = vy;
          sprayVel[o + 2] = vz;
          sprayPos[o] = px;
          sprayPos[o + 1] = py;
          sprayPos[o + 2] = pz;
          sprayLife[i] = nextLife;

          const progress = 1 - nextLife / Math.max(0.05, sprayMaxLife[i]);
          let size: number;
          if (progress < 0.14) {
            size = sprayStartSize[i] * (0.45 + 0.55 * (progress / 0.14));
          } else if (progress < 0.72) {
            const gt = (progress - 0.14) / 0.58;
            size = sprayStartSize[i] + (sprayEndSize[i] - sprayStartSize[i]) * gt;
          } else {
            const ft = (progress - 0.72) / 0.28;
            size = sprayEndSize[i] * (1 - ft * ft);
          }

          const nextAngle = sprayAngle[i] + spraySpin[i] * safeDt;
          sprayAngle[i] = nextAngle;

          if (size > 0.04) {
            _dummy.position.set(px, py, pz);
            _spinQuat.setFromAxisAngle(_zAxis, nextAngle);
            _dummy.quaternion.copy(_billboardBaseQuat).multiply(_spinQuat);
            _dummy.scale.set(size, size, 1);
            _dummy.updateMatrix();
            sprayInst.setMatrixAt(activeSprayCount, _dummy.matrix);
            activeSprayCount += 1;
          }
        }

        hasLiveSpray = activeSprayCount > 0;
        sprayInst.count = activeSprayCount;
        sprayInst.visible = activeSprayCount > 0;
        if (activeSprayCount > 0) {
          sprayInst.instanceMatrix.needsUpdate = true;
        }
      }

      // 海上リング＆ガイド矢印更新
      const course = WATERCRAFT_COURSES[sim.mode];
      const showChallengeVisuals = sim.active && course.isChallenge && !sim.finished;

      if (ringFlashSec > 0) {
        ringFlashSec = Math.max(0, ringFlashSec - safeDt);
      }

      if (showChallengeVisuals) {
        const curRing = course.rings[sim.currentRingIndex];
        if (curRing) {
          currentRingGroup.visible = true;
          const rWave = sampleIslandOceanWaveOffset(curRing.x, curRing.z, oceanTimeSec);
          const pulse = 1.0 + Math.sin(oceanTimeSec * 4.5) * 0.045 + ringFlashSec * 0.4;
          const ringCenterY = curRing.isAerial
            ? ISLAND_WATER_Y + rWave + curRing.heightAboveWater
            : ISLAND_WATER_Y + rWave + curRing.radius * 0.72;
          const ringScale = curRing.isAerial
            ? curRing.radius * 0.76 * pulse
            : curRing.radius * pulse;
          currentRingGroup.position.set(curRing.x, ringCenterY, curRing.z);
          currentRingGroup.rotation.set(0, curRing.facingYaw, 0);
          currentRingGroup.scale.setScalar(ringScale);
          ringTex.offset.x = (oceanTimeSec * 0.65) % 1;
          currentRingMainMat.color.setHex(
            ringFlashSec > 0.02
              ? 0xfef08a
              : curRing.isAerial
                ? 0xffb703
                : 0x38f8ff,
          );

          // 3D ガイド矢印を水上バイク上空に浮かべて目標リング方向へ誘導（空中リング時は上向き傾斜）
          guideArrowGroup.visible = true;
          const targetYaw = Math.atan2(curRing.x - sim.x, curRing.z - sim.z);
          guideArrowGroup.position.set(
            sim.x,
            sim.y + 2.48 + Math.sin(oceanTimeSec * 5.2) * 0.14,
            sim.z,
          );
          guideArrowGroup.rotation.set(curRing.isAerial ? -0.28 : 0, targetYaw, 0);
        } else {
          currentRingGroup.visible = false;
          guideArrowGroup.visible = false;
        }

        const nextRing = course.rings[sim.currentRingIndex + 1];
        if (nextRing) {
          nextRingGroup.visible = true;
          const nWave = sampleIslandOceanWaveOffset(nextRing.x, nextRing.z, oceanTimeSec);
          const nextCenterY = nextRing.isAerial
            ? ISLAND_WATER_Y + nWave + nextRing.heightAboveWater
            : ISLAND_WATER_Y + nWave + nextRing.radius * 0.72;
          const nextScale = nextRing.isAerial
            ? nextRing.radius * 0.74
            : nextRing.radius * 0.94;
          nextRingGroup.position.set(nextRing.x, nextCenterY, nextRing.z);
          nextRingGroup.rotation.set(0, nextRing.facingYaw, 0);
          nextRingGroup.scale.setScalar(nextScale);
        } else {
          nextRingGroup.visible = false;
        }
      } else {
        currentRingGroup.visible = false;
        nextRingGroup.visible = false;
        guideArrowGroup.visible = false;
      }

      // むずかしいコース障害ブイ（赤白大型フロート）の波連動ボビング
      const showHardBuoys = sim.active && course.obstacleBuoys.length > 0;
      obstacleBuoyInst.visible = showHardBuoys;
      obstacleBuoyCapInst.visible = showHardBuoys;
      if (showHardBuoys) {
        for (let i = 0; i < course.obstacleBuoys.length; i += 1) {
          const b = course.obstacleBuoys[i];
          const bw = sampleIslandOceanWaveOffset(b.x, b.z, oceanTimeSec);
          const tiltX = Math.sin(oceanTimeSec * 1.9 + i * 1.3) * 0.09;
          const tiltZ = Math.cos(oceanTimeSec * 1.6 + i * 0.9) * 0.09;
          _dummy.position.set(b.x, ISLAND_WATER_Y + bw + 0.78, b.z);
          _dummy.rotation.set(tiltX, i * 0.6, tiltZ);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          obstacleBuoyInst.setMatrixAt(i, _dummy.matrix);

          _dummy.position.set(
            b.x + Math.sin(tiltZ) * 1.35,
            ISLAND_WATER_Y + bw + 2.08,
            b.z + Math.sin(tiltX) * 1.35,
          );
          _dummy.rotation.set(0, 0, 0);
          _dummy.updateMatrix();
          obstacleBuoyCapInst.setMatrixAt(i, _dummy.matrix);
        }
        obstacleBuoyInst.instanceMatrix.needsUpdate = true;
        obstacleBuoyCapInst.instanceMatrix.needsUpdate = true;
      }

      // PHASE 6-ISLAND2a-4: 海上フローティングジャンプ台の表示切替＆緩やかな波揺れ
      const showNormalRamps = sim.active && sim.mode === 'normal';
      const showHardRamps = sim.active && sim.mode === 'hard';
      for (let i = 0; i < freerideRampEntries.length; i += 1) {
        const entry = freerideRampEntries[i];
        const rw = sampleIslandOceanWaveOffset(entry.def.x, entry.def.z, oceanTimeSec);
        entry.floatPivot.position.y = rw * 0.55;
        entry.floatPivot.rotation.set(
          Math.sin(oceanTimeSec * 1.05 + i * 1.4) * 0.012,
          0,
          Math.cos(oceanTimeSec * 0.88 + i * 1.1) * 0.014,
        );
      }
      for (let i = 0; i < normalRampEntries.length; i += 1) {
        const entry = normalRampEntries[i];
        entry.root.visible = showNormalRamps;
        if (showNormalRamps) {
          const rw = sampleIslandOceanWaveOffset(entry.def.x, entry.def.z, oceanTimeSec);
          entry.floatPivot.position.y = rw * 0.55;
          entry.floatPivot.rotation.set(
            Math.sin(oceanTimeSec * 1.1 + i * 1.8) * 0.012,
            0,
            Math.cos(oceanTimeSec * 0.92 + i * 1.5) * 0.014,
          );
        }
      }
      for (let i = 0; i < hardRampEntries.length; i += 1) {
        const entry = hardRampEntries[i];
        entry.root.visible = showHardRamps;
        if (showHardRamps) {
          const rw = sampleIslandOceanWaveOffset(entry.def.x, entry.def.z, oceanTimeSec);
          entry.floatPivot.position.y = rw * 0.55;
          entry.floatPivot.rotation.set(
            Math.sin(oceanTimeSec * 1.12 + i * 2.0) * 0.012,
            0,
            Math.cos(oceanTimeSec * 0.95 + i * 1.6) * 0.014,
          );
        }
      }
    },
    setGoldSkinEnabled: (enabled: boolean) => {
      if (goldSkinEnabled === enabled) return;
      goldSkinEnabled = enabled;
      applyGoldSkinToLoadedModel();
    },
    dispose: () => {
      disposed = true;
      placementRegistry.dispose();
      if (glbModel) {
        disposeObjectTree(glbModel);
        glbModel = null;
      }
      for (let i = 0; i < trackedGeos.length; i += 1) trackedGeos[i].dispose();
      for (let i = 0; i < trackedMats.length; i += 1) trackedMats[i].dispose();
      for (let i = 0; i < trackedTexs.length; i += 1) trackedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
