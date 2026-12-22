import * as THREE from 'three';
import {
  computeNaburaWorldPoint,
  findCatchableSpecies,
  ISLAND_BBQ_GRILL_SPEC,
  ISLAND_FISHING_SHOP_SPEC,
  ISLAND_FISHING_SPOTS,
  KUROSHIO_SEALED_BOTTLE_ID,
  type CatchableSpeciesDef,
  type FishingRodId,
  type FishingRodTheme,
  type FishingSimState,
  type FishingSpotId,
  type NaburaState,
} from '../gameplay/islandFishingLogic';
import {
  computeFishingPoseKinematics,
  createFishingPoseKinematics,
} from '../player/fishingPoseMath';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr } from './infraGeometry';
import {
  ISLAND_WATER_Y,
  sampleIslandGroundY,
  sampleIslandOceanWaveOffset,
} from './islandAreaConfig';
import {
  buildAllSpeciesMeshData,
  evaluateFishCrossSection,
  type RawIndexedMeshData,
} from './islandFishMeshMath';
import type { IslandTextureBundle } from './islandTextures';
import { createNormalTextureFromHeight } from './normalTextureUtil';
import { PlacementRegistry } from './placementHelper';
import { samplePeriodicNoise, type SharedPbrTexturePack } from './sharedPbrTextures';

export interface IslandFishingVisualsHandle {
  readonly group: THREE.Group;
  readonly setNightFactor: (factor: number) => void;
  readonly setHiddenSpotMarker: (spotId: FishingSpotId | null) => void;
  readonly syncFishingVisuals: (
    dt: number,
    oceanTimeSec: number,
    sim: FishingSimState,
    nabura: NaburaState,
    playerPos: THREE.Vector3,
    playerYaw: number,
    cameraQuat?: THREE.Quaternion,
    kuroshioAct3Ready?: boolean,
    isNightMode?: boolean,
  ) => void;
  readonly triggerWaterSplash: (wx: number, wz: number, intensity?: number) => void;
  readonly triggerBbqCookSteam: () => void;
  readonly showCatchReveal: (speciesId: string, sizeCm: number) => void;
  readonly hideCatchReveal: () => void;
  readonly dispose: () => void;
}

const SIGN_FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
const SPLASH_POOL_COUNT = 16;
const STEAM_POOL_COUNT = 12;
const NABURA_FISH_COUNT = 8;
const NABURA_BIRD_COUNT = 3;
const ROD_SEGMENT_COUNT = 6;
const LINE_POINT_COUNT = 12;

const _dummy = new THREE.Object3D();
const _spinQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _tipWorld = new THREE.Vector3();
const _invGroup = new THREE.Matrix4();
const _tmpVec = new THREE.Vector3();
const _rodKin = createFishingPoseKinematics();

interface SplashParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
  angle: number;
}

interface SteamParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
}

function createCorkPbrPair(aniso: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const heights = new Float32Array(size * size);
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const n1 = samplePeriodicNoise(u, v, 10, 10, 911);
        const n2 = samplePeriodicNoise(u, v, 32, 32, 929);
        const pit = n2 < 0.2 ? 0.55 : 1.0;
        heights[y * size + x] = Math.max(0, Math.min(1, (n1 * 0.6 + n2 * 0.4) * pit));
        const o = (y * size + x) * 4;
        const tone = (0.82 + n1 * 0.24) * pit;
        d[o] = Math.min(255, Math.round(196 * tone));
        d[o + 1] = Math.min(255, Math.round(146 * tone));
        d[o + 2] = Math.min(255, Math.round(98 * tone));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = aniso;
  const normalMap = createNormalTextureFromHeight(heights, size, 1.15, aniso, 1, 1);
  return { map, normalMap };
}

function createCarbonWeaveTexture(aniso: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141920';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        const shift = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = shift ? '#27313d' : '#1b222c';
        ctx.fillRect(x, y, 4, 8);
        ctx.fillStyle = shift ? '#334152' : '#10151c';
        ctx.fillRect(x + 4, y, 4, 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 8);
  tex.anisotropy = aniso;
  return tex;
}

function createAwningStripeTexture(aniso: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#0369a1' : '#f1f5f9';
      ctx.fillRect(i * sw, 0, sw, h);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0.08)');
    shade.addColorStop(0.85, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

function createCharcoalTexture(aniso: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const e = document.createElement('canvas');
  e.width = size;
  e.height = size;
  const ectx = e.getContext('2d');
  if (ctx && ectx) {
    ctx.fillStyle = '#1f2326';
    ctx.fillRect(0, 0, size, size);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, size, size);
    for (let i = 0; i < 95; i += 1) {
      const rx = ((i * 53) % 120) + 4;
      const ry = ((i * 79) % 120) + 4;
      const rad = 5 + (i % 7);
      const hot = i % 3 === 0;
      ctx.fillStyle = hot ? '#4b2820' : '#2a2d30';
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
      if (hot) {
        const g = ectx.createRadialGradient(rx, ry, 1, rx, ry, rad);
        g.addColorStop(0, '#ff8822');
        g.addColorStop(0.55, '#cc3300');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ectx.fillStyle = g;
        ectx.beginPath();
        ectx.arc(rx, ry, rad, 0, Math.PI * 2);
        ectx.fill();
      }
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  const emissiveMap = new THREE.CanvasTexture(e);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function createSignBoardTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  bgTop: string,
  bgBot: string,
  aniso: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, bgTop);
    bg.addColorStop(1, bgBot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.roundRect(28, 24, w - 56, 54, 14);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 28px ${SIGN_FONT}`;
    ctx.fillText(title, w * 0.5, 52, w - 76);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 25px ${SIGN_FONT}`;
    ctx.fillText(subtitle, w * 0.5, 148, w - 56);

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(48, 192, w - 96, 38, 10);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.font = `700 18px ${SIGN_FONT}`;
    ctx.fillText('ちかづいて E / タップ で つかおう！', w * 0.5, 212, w - 110);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

function createSoftFoamTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(224,242,254,0.72)');
    g.addColorStop(0.8, 'rgba(186,230,253,0.22)');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createRippleRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.92)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(64, 64, 34, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function toBufferGeometry(raw: RawIndexedMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(raw.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(raw.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(raw.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(raw.indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** 共有：放射状ヒレ筋（鰭条）＋先端透過グラデーション 256x256 PBR ペア */
function createFishFinPbrPair(aniso: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const heights = new Float32Array(size * size);

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // 根元(y=size, v=0) → 先端(y=0, v=1) へやわらかく透過
    const grad = ctx.createLinearGradient(0, size, 0, 0);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.96)');
    grad.addColorStop(0.55, 'rgba(244,248,252,0.82)');
    grad.addColorStop(0.86, 'rgba(232,240,248,0.48)');
    grad.addColorStop(1.0, 'rgba(220,234,246,0.10)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 細い放射状の鰭条（フィンレイ）
    const rayCount = 26;
    for (let i = 0; i < rayCount; i += 1) {
      const t = (i + 0.5) / rayCount;
      const xTop = t * size;
      const xBot = (0.5 + (t - 0.5) * 0.82) * size;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.52)' : 'rgba(15,23,42,0.18)';
      ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(xBot, size);
      ctx.lineTo(xTop, 0);
      ctx.stroke();

      // 節状の微細な横線
      if (i % 2 === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        for (let seg = 1; seg <= 6; seg += 1) {
          const fy = size * (1 - seg * 0.14);
          const fx = xBot + (xTop - xBot) * (1 - fy / size);
          ctx.beginPath();
          ctx.moveTo(fx - 3, fy);
          ctx.lineTo(fx + 3, fy);
          ctx.stroke();
        }
      }
    }
  }

  for (let y = 0; y < size; y += 1) {
    const v = 1 - y / size;
    const spread = 0.82 + 0.18 * v;
    for (let x = 0; x < size; x += 1) {
      const u = (x / size - 0.5) / spread + 0.5;
      const ray = Math.sin(u * 26 * Math.PI * 2) * 0.5 + 0.5;
      heights[y * size + x] = Math.max(0, Math.min(1, 0.25 + ray * 0.65 * (1 - v * 0.35)));
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  const normalMap = createNormalTextureFromHeight(heights, size, 0.9, aniso, 1, 1);
  return { map, normalMap };
}

/** 共有：リアルな立体目玉 128x128 テクスチャ（強膜＋虹彩＋艶黒瞳孔＋ハイライト） */
function createFishEyeTexture(aniso: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;

    // 外周リム影
    const sclera = ctx.createRadialGradient(cx, cy, 18, cx, cy, 62);
    sclera.addColorStop(0.0, '#f8fafc');
    sclera.addColorStop(0.75, '#cbd5e1');
    sclera.addColorStop(1.0, '#64748b');
    ctx.fillStyle = sclera;
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fill();

    // 虹彩リング（マテリアル color で種別ごとに銀/金/青味を乗算）
    const iris = ctx.createRadialGradient(cx, cy, 22, cx, cy, 48);
    iris.addColorStop(0.0, '#fefefe');
    iris.addColorStop(0.65, '#cbd5e1');
    iris.addColorStop(1.0, '#334155');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.fill();

    // 虹彩の放射筋
    ctx.strokeStyle = 'rgba(15,23,42,0.22)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28);
      ctx.lineTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46);
      ctx.stroke();
    }

    // 艶のある黒い瞳孔
    ctx.fillStyle = '#05070c';
    ctx.beginPath();
    ctx.arc(cx, cy, 27, 0, Math.PI * 2);
    ctx.fill();

    // ウェットなキャッチライト
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.ellipse(cx - 10, cy - 11, 8, 5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(cx + 12, cy + 12, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

/** 魚種ごとの高精細 濡れた銀鱗＋模様 PBR テクスチャペア（512x256 diffuse + 256x256 normal） */
function createSpeciesScalePbr(
  sp: CatchableSpeciesDef,
  aniso: number,
  gillU: number,
): { map: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  if (ctx) {
    // 1) 自然なカウンターシェーディング（背中 v=1/y=0 → 銀白体側 → パール腹 v=0/y=h）
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, sp.primaryColor);
    grad.addColorStop(0.28, sp.primaryColor);
    grad.addColorStop(0.56, sp.pattern === 'mottled_red' || sp.pattern === 'flat_camo' || sp.pattern === 'grouper_bands' ? sp.primaryColor : '#c7d5e2');
    grad.addColorStop(0.84, sp.bellyColor);
    grad.addColorStop(1.0, sp.bellyColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 2) 魚種固有の特徴模様
    ctx.save();
    if (sp.id === 'maaji') {
      // マアジ：背の青緑から金色の帯＋特徴的な側線「ぜいご」＋黒斑点
      const band = ctx.createLinearGradient(0, h * 0.25, 0, h * 0.52);
      band.addColorStop(0, 'rgba(217,208,115,0)');
      band.addColorStop(0.5, 'rgba(232,216,118,0.68)');
      band.addColorStop(1, 'rgba(217,208,115,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, h * 0.25, w, h * 0.27);
      // ぜいご（側線上の細かなV字稜線）
      ctx.strokeStyle = 'rgba(248,250,252,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = w * 0.26; x < w * 0.96; x += 9) {
        const u = x / w;
        const ly = h * (u < 0.52 ? 0.34 + (u - 0.26) * 0.62 : 0.50);
        ctx.moveTo(x - 4, ly - 5);
        ctx.lineTo(x + 2, ly);
        ctx.lineTo(x - 4, ly + 5);
      }
      ctx.stroke();
      // エラ上後ろの黒斑点
      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.beginPath();
      ctx.ellipse(w * (gillU + 0.02), h * 0.34, 12, 8, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (sp.id === 'saba') {
      // サバ：背中いっぱいの青い波状サバ模様
      ctx.strokeStyle = sp.accentColor;
      ctx.lineCap = 'round';
      for (let x = 22; x < w; x += 22) {
        ctx.lineWidth = 6 + (x % 3) * 1.6;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 14, h * 0.14, x - 12, h * 0.28, x + 8, h * 0.44);
        ctx.stroke();
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(x + 10, 0);
        ctx.quadraticCurveTo(x - 8, h * 0.18, x + 4, h * 0.34);
        ctx.stroke();
      }
      const sheen = ctx.createLinearGradient(0, h * 0.38, 0, h * 0.72);
      sheen.addColorStop(0, 'rgba(125,211,252,0.0)');
      sheen.addColorStop(0.5, 'rgba(224,242,254,0.58)');
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, h * 0.38, w, h * 0.34);
    } else if (sp.id === 'shirogisu') {
      // シロギス：上品なパールシャンパンのグラデーション
      const pearl = ctx.createLinearGradient(0, h * 0.18, 0, h * 0.65);
      pearl.addColorStop(0, 'rgba(230,211,179,0.55)');
      pearl.addColorStop(0.5, 'rgba(255,255,255,0.65)');
      pearl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = pearl;
      ctx.fillRect(0, h * 0.18, w, h * 0.47);
    } else if (sp.id === 'madai') {
      // マダイ：鮮やか桜桃色＋背側の青い星斑点
      const rose = ctx.createLinearGradient(0, 0, 0, h * 0.72);
      rose.addColorStop(0, '#c83e4d');
      rose.addColorStop(0.52, '#eb868a');
      rose.addColorStop(1, 'rgba(252,235,239,0)');
      ctx.fillStyle = rose;
      ctx.fillRect(0, 0, w, h * 0.72);
      ctx.fillStyle = '#3b9eff';
      for (let i = 0; i < 48; i += 1) {
        const sx = 86 + ((i * 73) % (w - 115));
        const sy = 14 + ((i * 37) % Math.round(h * 0.36));
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.6 + (i % 2) * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.id === 'ishidai') {
      // イシダイ：はっきり7本の黒白横縞＋黒い口周り
      ctx.fillStyle = '#181c22';
      ctx.fillRect(0, 0, w * 0.16, h);
      const stripeCount = 6;
      for (let i = 0; i < stripeCount; i += 1) {
        const sx = w * (0.20 + i * 0.125);
        const sw = w * (i % 2 === 0 ? 0.068 : 0.052);
        ctx.globalAlpha = 0.92;
        ctx.fillRect(sx, 0, sw, h * 0.92);
      }
    } else if (sp.id === 'kurodai') {
      // クロダイ：メタリック銀灰＋淡い垂直バー
      const slate = ctx.createLinearGradient(0, 0, 0, h * 0.78);
      slate.addColorStop(0, '#333b45');
      slate.addColorStop(0.45, '#7e8894');
      slate.addColorStop(1, 'rgba(207,214,222,0)');
      ctx.fillStyle = slate;
      ctx.fillRect(0, 0, w, h * 0.78);
      ctx.fillStyle = 'rgba(24,30,38,0.44)';
      for (let x = w * 0.24; x < w * 0.9; x += 56) {
        ctx.fillRect(x, 0, 22, h * 0.78);
      }
    } else if (sp.id === 'buri') {
      // ブリ：青緑背＋くっきり黄金の縦帯（体側ライン）
      const back = ctx.createLinearGradient(0, 0, 0, h * 0.42);
      back.addColorStop(0, '#1e4259');
      back.addColorStop(1, 'rgba(44,84,110,0)');
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, w, h * 0.42);
      const amber = ctx.createLinearGradient(0, h * 0.34, 0, h * 0.56);
      amber.addColorStop(0, 'rgba(214,182,71,0)');
      amber.addColorStop(0.5, 'rgba(234,196,68,0.88)');
      amber.addColorStop(1, 'rgba(214,182,71,0)');
      ctx.fillStyle = amber;
      ctx.fillRect(w * 0.08, h * 0.34, w * 0.92, h * 0.22);
    } else if (sp.id === 'shiira') {
      // シイラ：鮮やかなターコイズ背＋黄金腹＋エメラルド斑点
      const sGrad = ctx.createLinearGradient(0, 0, 0, h);
      sGrad.addColorStop(0.0, '#0c5e8a');
      sGrad.addColorStop(0.28, '#16a3a0');
      sGrad.addColorStop(0.54, '#e7d85c');
      sGrad.addColorStop(1.0, '#f5ec9b');
      ctx.fillStyle = sGrad;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 42; i += 1) {
        const sx = 46 + ((i * 67) % (w - 60));
        const sy = h * 0.14 + ((i * 41) % Math.round(h * 0.58));
        ctx.fillStyle = i % 2 === 0 ? '#065f46' : '#0284c7';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2 + (i % 4) * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.id === 'kuromaguro') {
      // クロマグロ：深い藍黒背＋鋼銀の体側＋ほのかな縦筋
      const tGrad = ctx.createLinearGradient(0, 0, 0, h);
      tGrad.addColorStop(0.0, '#0c1a30');
      tGrad.addColorStop(0.32, '#1f3e66');
      tGrad.addColorStop(0.52, '#9ab2c9');
      tGrad.addColorStop(0.84, '#e8eef5');
      tGrad.addColorStop(1.0, '#f1f5f9');
      ctx.fillStyle = tGrad;
      ctx.fillRect(0, 0, w, h);
      // ほのかな縦筋シマー
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 4;
      for (let x = w * 0.28; x < w * 0.88; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x, h * 0.45);
        ctx.lineTo(x - 6, h * 0.86);
        ctx.stroke();
      }
    } else if (sp.id === 'tachiuo') {
      // タチウオ：鏡のような純銀メタリック
      const mGrad = ctx.createLinearGradient(0, 0, 0, h);
      mGrad.addColorStop(0.0, '#7c93ad');
      mGrad.addColorStop(0.18, '#dbe5f0');
      mGrad.addColorStop(0.5, '#f8fbff');
      mGrad.addColorStop(0.85, '#cfd9e6');
      mGrad.addColorStop(1.0, '#eef4fa');
      ctx.fillStyle = mGrad;
      ctx.fillRect(0, 0, w, h);
    } else if (sp.id === 'hirame') {
      // ヒラメ：砂底カモフラージュ（茶褐色・暗環・淡砂粒）
      ctx.fillStyle = '#826444';
      ctx.fillRect(0, 0, w, h * 0.62);
      for (let i = 0; i < 65; i += 1) {
        const sx = (i * 59) % w;
        const sy = (i * 37) % Math.round(h * 0.58);
        const rx = 10 + (i % 9);
        const ry = 7 + (i % 6);
        ctx.fillStyle = i % 3 === 0 ? '#4d3722' : i % 3 === 1 ? '#b89f7d' : '#634930';
        ctx.globalAlpha = 0.52;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f8f5ef';
      ctx.globalAlpha = 1.0;
      ctx.fillRect(0, h * 0.64, w, h * 0.36);
    } else if (sp.id === 'kasago' || sp.id === 'kue') {
      // カサゴ・クエ：岩礁のマーブル斑＆暗帯
      const isKasago = sp.id === 'kasago';
      for (let i = 0; i < 58; i += 1) {
        const sx = (i * 71) % w;
        const sy = (i * 43) % Math.round(h * 0.84);
        ctx.fillStyle =
          i % 3 === 0
            ? sp.accentColor
            : isKasago
              ? '#ef9a7a'
              : '#9e8b70';
        ctx.globalAlpha = i % 3 === 0 ? 0.56 : 0.34;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 16 + (i % 14), 11 + (i % 9), 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.id === 'aoriika') {
      // アオリイカ：半透明パールクリーム＋赤褐色色素胞斑点
      const qGrad = ctx.createLinearGradient(0, 0, 0, h);
      qGrad.addColorStop(0.0, '#c9aa95');
      qGrad.addColorStop(0.5, '#ede0d4');
      qGrad.addColorStop(1.0, '#faf5f0');
      ctx.fillStyle = qGrad;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 95; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#7a4b3f' : '#a86b58';
        ctx.globalAlpha = 0.25 + (i % 5) * 0.08;
        ctx.beginPath();
        ctx.arc((i * 53) % w, (i * 31) % h, 2 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 3) 鰓蓋（エラ蓋）の立体陰影アーク（3Dジオメトリ段差に一致）
    if (sp.id !== 'aoriika') {
      const gx = w * gillU;
      ctx.save();
      ctx.strokeStyle = 'rgba(15,23,42,0.42)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(gx - 8, h * 0.14);
      ctx.quadraticCurveTo(gx + 18, h * 0.50, gx - 6, h * 0.84);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(gx - 12, h * 0.16);
      ctx.quadraticCurveTo(gx + 13, h * 0.50, gx - 10, h * 0.82);
      ctx.stroke();
      ctx.restore();
    }

    // 4) 繊細な網目・菱形の鱗パターン（頭部は控えめ）
    if (sp.id !== 'aoriika' && sp.id !== 'tachiuo') {
      ctx.save();
      const rowStep = sp.id === 'hirame' ? 10 : 12;
      const colStep = sp.id === 'hirame' ? 12 : 14;
      for (let row = 0; row < h / rowStep + 1; row += 1) {
        const cy = row * rowStep;
        const offsetX = row % 2 === 0 ? 0 : colStep * 0.5;
        for (let col = Math.floor((w * 0.18) / colStep); col < w / colStep + 1; col += 1) {
          const cx = col * colStep + offsetX;
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1.05;
          ctx.beginPath();
          ctx.arc(cx, cy, rowStep * 0.54, -Math.PI * 0.36, Math.PI * 0.36);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(15,23,42,0.12)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(cx + 1.2, cy, rowStep * 0.52, -Math.PI * 0.34, Math.PI * 0.34);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 5) 背中から腹側への濡れたウェット光沢ハイライト帯
    const wetBand = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.58);
    wetBand.addColorStop(0, 'rgba(255,255,255,0.0)');
    wetBand.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    wetBand.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = wetBand;
    ctx.fillRect(0, h * 0.2, w, h * 0.38);
  }

  // 鱗＋鰓蓋のハイトフィールド（256x256 へ高精細サンプリング）
  const sq = 256;
  const sqH = new Float32Array(sq * sq);
  for (let y = 0; y < sq; y += 1) {
    const v = y / sq;
    for (let x = 0; x < sq; x += 1) {
      const u = x / sq;
      let val = 0.5;
      if (sp.id !== 'aoriika' && sp.id !== 'tachiuo') {
        const sX = (u * 512) / 14;
        const sY = (v * 256) / 12;
        const scaleWave =
          Math.sin(sX * Math.PI * 2) * 0.26 +
          Math.sin((sY + (Math.floor(sY) % 2) * 0.5) * Math.PI * 2) * 0.24;
        const headMask = Math.max(0, Math.min(1, (u - 0.16) / 0.12));
        val += scaleWave * 0.42 * headMask;
      }
      if (sp.id !== 'aoriika') {
        const gDist = u - gillU;
        val += Math.exp(-(gDist * gDist) / 0.0005) * (gDist < 0 ? 0.22 : -0.18);
      }
      sqH[y * sq + x] = Math.max(0, Math.min(1, val));
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  const normalMap = createNormalTextureFromHeight(sqH, sq, 1.15, aniso, 1, 1);
  return { map, normalMap };
}

function getRodThemeColors(theme: FishingRodTheme): {
  blankHex: number;
  accentHex: number;
  metalHex: number;
  gripKind: 'cork' | 'eva';
} {
  switch (theme) {
    case 'bamboo':
      return { blankHex: 0xc29e57, accentHex: 0x5c3d22, metalHex: 0x8a7554, gripKind: 'cork' };
    case 'rental':
      return { blankHex: 0x2563eb, accentHex: 0xfacc15, metalHex: 0xb8c2cc, gripKind: 'eva' };
    case 'basic':
      return { blankHex: 0x0f766e, accentHex: 0xe2e8f0, metalHex: 0xcbd5e1, gripKind: 'cork' };
    case 'carbon':
      return { blankHex: 0x334155, accentHex: 0xef4444, metalHex: 0x94a3b8, gripKind: 'eva' };
    case 'master':
      return { blankHex: 0xf5b82e, accentHex: 0x7c2d12, metalHex: 0xfde047, gripKind: 'cork' };
  }
}

/**
 * PHASE 6-ISLAND2b: しおかぜじま本格うみづり施設の3D構築＆動的ビジュアル管理。
 * - つりぐやカウンター・竿ラック・クーラーボックス（placementHelper.ts 9点接地＋コライダー）
 * - うみべBBQグリル・炭火グロー・木製テーブル・湯気（placementHelper.ts 9点接地＋コライダー）
 * - 3スポット看板ポール（placementHelper.ts 9点接地＋コライダー）
 * - ナブラ（白い波紋＋跳ねる小魚 InstancedMesh＋旋回ウミネコ InstancedMesh）
 * - 装備グレード連動＆テンションでしなる6セグメント3D釣り竿・回転リール・3D釣り糸・ウキ・水しぶき
 * - 魚14種＆珍品5種の遅延キャッシュ立体3Dお披露目モデル（鱗PBR＋尾びれアニメーション）
 */
export function buildIslandFishingVisuals(
  parent: THREE.Group,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  texBundle: IslandTextureBundle,
  sharedPbr: SharedPbrTexturePack | undefined,
): IslandFishingVisualsHandle {
  const group = new THREE.Group();
  group.name = 'IslandFishingVisuals';
  parent.add(group);

  const registry = new PlacementRegistry(collisionWorld);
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

  const corkPbr = createCorkPbrPair(maxAnisotropy);
  trackTex(corkPbr.map);
  trackTex(corkPbr.normalMap);
  const carbonTex = trackTex(createCarbonWeaveTexture(maxAnisotropy));
  const awningTex = trackTex(createAwningStripeTexture(maxAnisotropy));
  const charcoalPbr = createCharcoalTexture(maxAnisotropy);
  trackTex(charcoalPbr.map);
  trackTex(charcoalPbr.emissiveMap);
  const foamTex = trackTex(createSoftFoamTexture());
  const rippleTex = trackTex(createRippleRingTexture());

  // 共有 PBR マテリアル群（全テクスチャ付き・ベタ塗りゼロ）
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.78,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      color: 0x6f5139,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.dressedStone.map,
      normalMap: texBundle.dressedStone.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.74,
    }),
  );
  const ironMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x2f3742,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.44,
        metalness: 0.72,
        envMapIntensity: 0.88,
      }),
      sharedPbr,
    ),
  );
  const awningMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: awningTex,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const coolerBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.36,
      metalness: 0.05,
    }),
  );
  const coolerWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.32,
      metalness: 0.02,
    }),
  );
  const corkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: corkPbr.map,
      normalMap: corkPbr.normalMap,
      roughness: 0.86,
      metalness: 0.0,
    }),
  );
  const evaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e242b,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const charcoalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: charcoalPbr.map,
      emissive: 0xff5a1f,
      emissiveMap: charcoalPbr.emissiveMap,
      emissiveIntensity: 0.85,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );

  // =========================================================================
  // 1. しおかぜ つりぐや（木製カウンター＋日よけ＋看板＋立体竿立て＋クーラー）
  // =========================================================================
  const shopRoot = new THREE.Group();
  shopRoot.name = 'IslandFishingShop';

  const addBox = (
    target: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    target.add(m);
    return m;
  };

  // 床デッキ（底面を少し下げて傾斜地でも浮き防止）
  addBox(shopRoot, 4.4, 0.34, 2.8, 0, -0.02, 0, darkWoodMat);
  // カウンター本体
  addBox(shopRoot, 3.6, 0.94, 0.72, 0, 0.62, 0.72, woodMat);
  addBox(shopRoot, 3.84, 0.08, 0.88, 0, 1.12, 0.72, darkWoodMat);
  // 屋根支柱 4 本
  for (const sx of [-1.92, 1.92]) {
    for (const sz of [-1.18, 1.18]) {
      addBox(shopRoot, 0.14, 2.55, 0.14, sx, 1.42, sz, darkWoodMat);
    }
  }
  // 傾斜日よけ屋根
  addBox(shopRoot, 4.45, 0.09, 3.0, 0, 2.68, 0.04, awningMat, 0.14, 0, 0);
  // 看板
  const shopSignTex = trackTex(
    createSignBoardTexture(
      '🎣 しおかぜ つりぐや',
      'さお レンタル・こうにゅう・かいとり',
      '#38bdf8',
      '#0c4a6e',
      '#082f49',
      maxAnisotropy,
    ),
  );
  const shopSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: shopSignTex,
      emissive: 0x38bdf8,
      emissiveMap: shopSignTex,
      emissiveIntensity: 0.12,
      roughness: 0.42,
      metalness: 0.05,
    }),
  );
  addBox(shopRoot, 3.2, 1.02, 0.1, 0, 2.38, 1.42, shopSignMat);
  // 竿立てラック＆ディスプレイ釣り竿4本
  addBox(shopRoot, 1.45, 0.08, 0.34, -1.25, 0.88, -0.78, darkWoodMat);
  const dispThemes: FishingRodTheme[] = ['bamboo', 'rental', 'carbon', 'master'];
  for (let i = 0; i < dispThemes.length; i += 1) {
    const tc = getRodThemeColors(dispThemes[i]);
    const rMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: tc.blankHex,
        map: dispThemes[i] === 'carbon' ? carbonTex : null,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughness: dispThemes[i] === 'master' ? 0.25 : 0.42,
        metalness: dispThemes[i] === 'master' ? 0.78 : 0.25,
      }),
    );
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.03, 2.05, 8)), rMat);
    pole.position.set(-1.68 + i * 0.28, 1.18, -0.78);
    pole.rotation.x = -0.1;
    shopRoot.add(pole);
    const grip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.32, 8)), corkMat);
    grip.position.set(-1.68 + i * 0.28, 0.32, -0.69);
    grip.rotation.x = -0.1;
    shopRoot.add(grip);
  }
  // クーラーボックス（カウンター横）
  addBox(shopRoot, 0.86, 0.46, 0.52, 1.42, 0.38, 0.12, coolerBlueMat);
  addBox(shopRoot, 0.9, 0.11, 0.56, 1.42, 0.65, 0.12, coolerWhiteMat);

  registry.placeGroundedObject({
    object: shopRoot,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: ISLAND_FISHING_SHOP_SPEC.x,
    z: ISLAND_FISHING_SHOP_SPEC.z,
    halfW: 2.2,
    halfD: 1.4,
    yawRad: ISLAND_FISHING_SHOP_SPEC.yaw,
    grounding: { embedDepth: 0.08 },
    collider: {
      kind: 'box',
      id: 'island_fishing_shop_obb',
      halfW: 2.15,
      halfH: 1.45,
      halfD: 1.05,
    },
  });

  // =========================================================================
  // 2. うみべBBQキッチン（石積みコンロ・鉄網・炭火グロー・木製テーブル）
  // =========================================================================
  const bbqRoot = new THREE.Group();
  bbqRoot.name = 'IslandBbqGrill';
  addBox(bbqRoot, 1.85, 0.82, 1.05, 0, 0.39, 0, stoneMat);
  addBox(bbqRoot, 1.52, 0.14, 0.78, 0, 0.84, 0, charcoalMat);
  // 鉄網バー
  for (let i = -3; i <= 3; i += 1) {
    addBox(bbqRoot, 1.62, 0.025, 0.028, 0, 0.94, i * 0.1, ironMat);
  }
  // 看板ポール
  addBox(bbqRoot, 0.12, 2.15, 0.12, -0.95, 1.05, -0.52, darkWoodMat);
  const bbqSignTex = trackTex(
    createSignBoardTexture(
      '🔥 うみべ BBQ キッチン',
      'つった さかな を やいて パワーアップ！',
      '#fb923c',
      '#7c2d12',
      '#431407',
      maxAnisotropy,
    ),
  );
  const bbqSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bbqSignTex,
      emissive: 0xf97316,
      emissiveMap: bbqSignTex,
      emissiveIntensity: 0.12,
      roughness: 0.44,
    }),
  );
  addBox(bbqRoot, 1.95, 0.78, 0.08, -0.2, 2.02, -0.52, bbqSignMat);

  registry.placeGroundedObject({
    object: bbqRoot,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: ISLAND_BBQ_GRILL_SPEC.x,
    z: ISLAND_BBQ_GRILL_SPEC.z,
    halfW: 1.0,
    halfD: 0.6,
    yawRad: ISLAND_BBQ_GRILL_SPEC.yaw,
    grounding: { embedDepth: 0.08 },
    collider: {
      kind: 'box',
      id: 'island_bbq_grill_obb',
      halfW: 0.98,
      halfH: 0.75,
      halfD: 0.58,
    },
  });

  // BBQ テーブル
  const tableRoot = new THREE.Group();
  tableRoot.name = 'IslandBbqTable';
  addBox(tableRoot, 1.9, 0.1, 0.95, 0, 0.78, 0, woodMat);
  for (const lx of [-0.78, 0.78]) {
    for (const lz of [-0.36, 0.36]) {
      addBox(tableRoot, 0.11, 0.78, 0.11, lx, 0.39, lz, darkWoodMat);
    }
  }
  registry.placeGroundedObject({
    object: tableRoot,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: ISLAND_BBQ_GRILL_SPEC.tableX,
    z: ISLAND_BBQ_GRILL_SPEC.tableZ,
    halfW: 0.95,
    halfD: 0.48,
    yawRad: ISLAND_BBQ_GRILL_SPEC.tableYaw,
    grounding: { embedDepth: 0.05 },
    collider: {
      kind: 'box',
      id: 'island_bbq_table_obb',
      halfW: 0.95,
      halfH: 0.6,
      halfD: 0.48,
    },
  });

  // BBQ 湯気 InstancedMesh（12粒・ゼロアロケーション）
  const steamGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const steamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: foamTex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const steamInst = new THREE.InstancedMesh(steamGeo, steamMat, STEAM_POOL_COUNT);
  steamInst.name = 'IslandBbqSteam';
  steamInst.frustumCulled = false;
  steamInst.castShadow = false;
  steamInst.receiveShadow = false;
  group.add(steamInst);
  const steamPool: SteamParticle[] = Array.from({ length: STEAM_POOL_COUNT }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    maxAge: 1.5,
    baseScale: 0.25,
  }));
  const bbqBaseY = sampleIslandGroundY(ISLAND_BBQ_GRILL_SPEC.x, ISLAND_BBQ_GRILL_SPEC.z);
  let steamIdleTimer = 0;

  // =========================================================================
  // 3. 3つの釣りスポット木製ポール＆看板＆エサバケツ
  // =========================================================================
  const spotMarkers: Array<{ id: FishingSpotId; group: THREE.Group }> = [];
  for (let i = 0; i < ISLAND_FISHING_SPOTS.length; i += 1) {
    const sp = ISLAND_FISHING_SPOTS[i];
    const mGroup = new THREE.Group();
    mGroup.name = `IslandFishingSpot_${sp.id}`;
    addBox(mGroup, 0.14, 1.95, 0.14, 0, 0.95, 0, darkWoodMat);
    const spTex = trackTex(
      createSignBoardTexture(
        `🎣 ${sp.hiraganaLabel}`,
        sp.difficultyLabel,
        '#2dd4bf',
        '#0f766e',
        '#042f2e',
        maxAnisotropy,
      ),
    );
    const spMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: spTex,
        emissive: 0x2dd4bf,
        emissiveMap: spTex,
        emissiveIntensity: 0.1,
        roughness: 0.42,
      }),
    );
    addBox(mGroup, 1.55, 0.72, 0.08, 0, 1.55, 0.09, spMat);
    // 足元バケツ
    const bucket = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.19, 0.15, 0.34, 10)),
      coolerBlueMat,
    );
    bucket.position.set(0.42, 0.17, 0.06);
    mGroup.add(bucket);

    registry.placeGroundedObject({
      object: mGroup,
      parent: group,
      sampleGroundY: sampleIslandGroundY,
      x: sp.poleX,
      z: sp.poleZ,
      halfW: 0.4,
      halfD: 0.4,
      yawRad: sp.facingYaw + Math.PI,
      grounding: { embedDepth: 0.06 },
      collider: {
        kind: 'cylinder',
        id: `island_fishing_spot_pole_${sp.id}`,
        radius: 0.32,
        height: 1.9,
      },
    });
    spotMarkers.push({ id: sp.id, group: mGroup });
  }

  const applySpotMarkerVisibility = (hiddenSpotId: FishingSpotId | null): void => {
    for (let i = 0; i < spotMarkers.length; i += 1) {
      spotMarkers[i].group.visible = spotMarkers[i].id !== hiddenSpotId;
    }
  };

  // =========================================================================
  // 4. ナブラ（魚群ボイル）：白い波紋3重＋跳ねる小魚8匹＋旋回ウミネコ3羽
  // =========================================================================
  const naburaGroup = new THREE.Group();
  naburaGroup.name = 'IslandNabura';
  naburaGroup.visible = false;
  group.add(naburaGroup);

  const rippleGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  rippleGeo.rotateX(-Math.PI * 0.5);
  const naburaRings: THREE.Mesh[] = [];
  const naburaRingMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 3; i += 1) {
    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: rippleTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    const ring = new THREE.Mesh(rippleGeo, rMat);
    ring.renderOrder = 11;
    ring.castShadow = false;
    ring.receiveShadow = false;
    naburaGroup.add(ring);
    naburaRings.push(ring);
    naburaRingMats.push(rMat);
  }

  const baitFishGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.52, 6));
  baitFishGeo.rotateX(Math.PI * 0.5);
  const baitFishMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2eef8,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      roughness: 0.22,
      metalness: 0.75,
    }),
  );
  const naburaFishInst = new THREE.InstancedMesh(
    baitFishGeo,
    baitFishMat,
    NABURA_FISH_COUNT,
  );
  naburaFishInst.name = 'IslandNaburaBaitfish';
  naburaFishInst.frustumCulled = false;
  naburaFishInst.castShadow = false;
  naburaGroup.add(naburaFishInst);

  const birdPos = new Float32Array([
    0, 0, 0.22, -0.52, 0.08, -0.1, -0.1, 0.02, -0.2,
    0, 0, 0.22, 0.1, 0.02, -0.2, 0.52, 0.08, -0.1,
  ]);
  const birdGeo = trackGeo(new THREE.BufferGeometry());
  birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPos, 3));
  birdGeo.computeVertexNormals();
  const birdMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }),
  );
  const naburaBirdInst = new THREE.InstancedMesh(
    birdGeo,
    birdMat,
    NABURA_BIRD_COUNT,
  );
  naburaBirdInst.name = 'IslandNaburaBirds';
  naburaBirdInst.frustumCulled = false;
  naburaGroup.add(naburaBirdInst);

  // PHASE 6-ISLAND3b: 第3幕（stage === 'act3_ready'）専用の黄金波紋ヒントサイン（既存 rippleGeo/rippleTex/foamTex 再利用）
  const createGoldHintSignGroup = (name: string): {
    group: THREE.Group;
    rings: THREE.Mesh[];
    ringMats: THREE.MeshBasicMaterial[];
    sheen: THREE.Mesh;
    sheenMat: THREE.MeshBasicMaterial;
  } => {
    const g = new THREE.Group();
    g.name = name;
    g.visible = false;
    group.add(g);
    const rings: THREE.Mesh[] = [];
    const ringMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 2; i += 1) {
      const m = trackMat(
        new THREE.MeshBasicMaterial({
          map: rippleTex,
          color: i === 0 ? 0xfbbf24 : 0xfef08a,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -5,
          polygonOffsetUnits: -5,
        }),
      );
      const r = new THREE.Mesh(rippleGeo, m);
      r.renderOrder = 13;
      r.castShadow = false;
      r.receiveShadow = false;
      r.frustumCulled = false;
      g.add(r);
      rings.push(r);
      ringMats.push(m);
    }
    const sheenMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: foamTex,
        color: 0xfde68a,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      }),
    );
    const sheen = new THREE.Mesh(rippleGeo, sheenMat);
    sheen.renderOrder = 13;
    sheen.castShadow = false;
    sheen.receiveShadow = false;
    sheen.frustumCulled = false;
    g.add(sheen);
    return { group: g, rings, ringMats, sheen, sheenMat };
  };

  const act3NaburaGoldHint = createGoldHintSignGroup('KuroshioAct3NaburaGoldHint');
  const act3CoveGoldHint = createGoldHintSignGroup('KuroshioAct3CoveGoldHint');
  const act3CoveSpot = ISLAND_FISHING_SPOTS.find((s) => s.id === 'cove_rock') ?? ISLAND_FISHING_SPOTS[2];
  const act3CoveHintPt = computeNaburaWorldPoint(act3CoveSpot, 13.5, 0);

  // =========================================================================
  // 5. 3D 釣り竿（しなる6セグメント＋リール回転）＋釣り糸＋ウキ＋水しぶき
  // =========================================================================
  const rodRoot = new THREE.Group();
  rodRoot.name = 'IslandFishingRod';
  rodRoot.visible = false;
  group.add(rodRoot);

  const rodBlankMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      map: carbonTex,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      roughness: 0.36,
      metalness: 0.32,
    }),
  );
  const rodAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      roughness: 0.3,
      metalness: 0.55,
    }),
  );
  const rodMetalMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.28,
        metalness: 0.85,
      }),
      sharedPbr,
    ),
  );

  // グリップ＆リールシート（player.glb 右手握り・三人称カメラでハッキリ見えるリアル寸法）
  const gripMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.026, 0.028, 0.46, 10)),
    corkMat,
  );
  gripMesh.rotation.x = Math.PI * 0.5;
  gripMesh.position.z = -0.02;
  gripMesh.frustumCulled = false;
  rodRoot.add(gripMesh);

  const buttCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.028, 0.05, 10)),
    rodMetalMat,
  );
  buttCap.rotation.x = Math.PI * 0.5;
  buttCap.position.z = -0.25;
  buttCap.frustumCulled = false;
  rodRoot.add(buttCap);

  const seatMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.030, 0.030, 0.16, 10)),
    rodMetalMat,
  );
  seatMesh.rotation.x = Math.PI * 0.5;
  seatMesh.position.z = 0.08;
  seatMesh.frustumCulled = false;
  rodRoot.add(seatMesh);

  // スピニングリール本体＋ベールアーム＋回転ハンドル
  const reelGroup = new THREE.Group();
  reelGroup.position.set(0, -0.075, 0.11);
  rodRoot.add(reelGroup);
  const reelFoot = addBox(reelGroup, 0.018, 0.068, 0.024, 0, 0.038, 0, rodMetalMat);
  reelFoot.frustumCulled = false;
  const reelBody = addBox(reelGroup, 0.044, 0.052, 0.068, 0, -0.008, -0.02, rodMetalMat);
  reelBody.frustumCulled = false;
  const spool = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.042, 0.040, 0.064, 14)),
    rodAccentMat,
  );
  spool.rotation.x = Math.PI * 0.5;
  spool.position.z = 0.036;
  spool.frustumCulled = false;
  reelGroup.add(spool);
  const bail = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.048, 0.005, 6, 14, Math.PI * 1.1)),
    rodMetalMat,
  );
  bail.rotation.x = Math.PI * 0.5;
  bail.position.z = 0.044;
  bail.frustumCulled = false;
  reelGroup.add(bail);
  // 左手クランクハンドル（player.glb 左側 +X へ配置）
  const crankPivot = new THREE.Group();
  crankPivot.position.set(0.042, -0.005, -0.015);
  reelGroup.add(crankPivot);
  const crankArm = addBox(crankPivot, 0.014, 0.078, 0.014, 0.01, 0.036, 0, rodMetalMat);
  crankArm.frustumCulled = false;
  const crankKnob = addBox(crankPivot, 0.032, 0.022, 0.022, 0.026, 0.07, 0, evaMat);
  crankKnob.frustumCulled = false;

  // しなる6セグメントブランクス＋金属フェルール＋ガイドリング＋高視認チップトップ
  const rodSegments: THREE.Group[] = [];
  let segParent: THREE.Object3D = rodRoot;
  const segLen = 0.41;
  for (let i = 0; i < ROD_SEGMENT_COUNT; i += 1) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0, i === 0 ? 0.16 : segLen);
    segParent.add(pivot);
    const r0 = 0.022 - i * 0.0024;
    const r1 = 0.0196 - i * 0.0024;
    const segMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(Math.max(0.0075, r1), Math.max(0.0095, r0), segLen, 8)),
      rodBlankMat,
    );
    segMesh.rotation.x = Math.PI * 0.5;
    segMesh.position.z = segLen * 0.5;
    segMesh.frustumCulled = false;
    pivot.add(segMesh);
    // ガイドリング（先端は視認性の高いアクセントカラー）
    const isTip = i === ROD_SEGMENT_COUNT - 1;
    const guide = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(Math.max(0.011, 0.024 - i * 0.002), isTip ? 0.005 : 0.0036, 6, 12)),
      rodAccentMat,
    );
    guide.position.set(0, -0.026 + i * 0.0024, segLen * 0.94);
    guide.frustumCulled = false;
    pivot.add(guide);
    if (isTip) {
      const tipBead = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.016, 8, 8)),
        rodAccentMat,
      );
      tipBead.position.set(0, 0, segLen);
      tipBead.frustumCulled = false;
      pivot.add(tipBead);
    }
    rodSegments.push(pivot);
    segParent = pivot;
  }
  const rodTipAnchor = new THREE.Object3D();
  rodTipAnchor.position.set(0, 0, segLen);
  segParent.add(rodTipAnchor);

  let appliedRodId: FishingRodId | null = null;
  const applyRodVisual = (rodId: FishingRodId): void => {
    if (appliedRodId === rodId) return;
    appliedRodId = rodId;
    const theme: FishingRodTheme =
      rodId === 'trial_bamboo'
        ? 'bamboo'
        : rodId === 'rental_family'
          ? 'rental'
          : rodId === 'basic_spinning'
            ? 'basic'
            : rodId === 'carbon_surf'
              ? 'carbon'
              : 'master';
    const colors = getRodThemeColors(theme);
    rodBlankMat.color.setHex(colors.blankHex);
    rodBlankMat.map = theme === 'carbon' ? carbonTex : null;
    rodBlankMat.metalness = theme === 'master' ? 0.85 : theme === 'carbon' ? 0.35 : 0.22;
    rodBlankMat.roughness = theme === 'master' ? 0.22 : 0.38;
    rodBlankMat.needsUpdate = true;
    rodAccentMat.color.setHex(colors.accentHex);
    rodMetalMat.color.setHex(colors.metalHex);
    gripMesh.material = colors.gripKind === 'cork' ? corkMat : evaMat;
  };

  // 3D 釣り糸（12頂点事前確保・GC ゼロ）
  const linePositions = new Float32Array(LINE_POINT_COUNT * 3);
  const lineGeo = trackGeo(new THREE.BufferGeometry());
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.88 }),
  );
  const fishingLine = new THREE.Line(lineGeo, lineMat);
  fishingLine.name = 'IslandFishingLine';
  fishingLine.visible = false;
  fishingLine.frustumCulled = false;
  group.add(fishingLine);

  // 赤白ウキ（ボバー：遠投 15〜28m でも視認しやすい高コントラスト配色＆標準 PBR マテリアルのみ）
  const bobberGroup = new THREE.Group();
  bobberGroup.name = 'IslandFishingBobber';
  bobberGroup.visible = false;
  const bobberRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff1744,
      emissive: 0xd50032,
      emissiveIntensity: 0.42,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.24,
      metalness: 0.04,
    }),
  );
  const bobberWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe2e8f0,
      emissiveIntensity: 0.22,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.28,
      metalness: 0.02,
    }),
  );
  const bobberTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe600,
      emissive: 0xffab00,
      emissiveIntensity: 0.65,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.24,
      metalness: 0.06,
    }),
  );
  const bobTop = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    bobberRedMat,
  );
  const bobBot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
    bobberWhiteMat,
  );
  const bobStick = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.018, 0.46, 8)),
    bobberWhiteMat,
  );
  bobStick.position.y = 0.22;
  const bobTipBead = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.056, 8, 8)),
    bobberTipMat,
  );
  bobTipBead.position.y = 0.46;
  bobTop.castShadow = false;
  bobTop.receiveShadow = false;
  bobTop.frustumCulled = false;
  bobBot.castShadow = false;
  bobBot.receiveShadow = false;
  bobBot.frustumCulled = false;
  bobStick.castShadow = false;
  bobStick.receiveShadow = false;
  bobStick.frustumCulled = false;
  bobTipBead.castShadow = false;
  bobTipBead.receiveShadow = false;
  bobTipBead.frustumCulled = false;
  bobberGroup.add(bobTop, bobBot, bobStick, bobTipBead);
  group.add(bobberGroup);

  // ウキ周囲の同心波紋リング 2 本（既存 rippleGeo / rippleTex 再利用・VRAM 追加 0）
  const bobberRippleRings: THREE.Mesh[] = [];
  const bobberRippleMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 2; i += 1) {
    const brMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: rippleTex,
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    const brMesh = new THREE.Mesh(rippleGeo, brMat);
    brMesh.name = `IslandFishingBobberRipple_${i}`;
    brMesh.visible = false;
    brMesh.renderOrder = 12;
    brMesh.castShadow = false;
    brMesh.receiveShadow = false;
    brMesh.frustumCulled = false;
    group.add(brMesh);
    bobberRippleRings.push(brMesh);
    bobberRippleMats.push(brMat);
  }

  // 投げ先ターゲットリング（Aim中）
  const aimRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: rippleTex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  const aimRing = new THREE.Mesh(rippleGeo, aimRingMat);
  aimRing.visible = false;
  aimRing.renderOrder = 12;
  group.add(aimRing);

  // 水しぶき16粒ビルボードプール（1 DC・ゼロアロケーション）
  const splashGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const splashMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: foamTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const splashInst = new THREE.InstancedMesh(
    splashGeo,
    splashMat,
    SPLASH_POOL_COUNT,
  );
  splashInst.name = 'IslandFishingSplash';
  splashInst.frustumCulled = false;
  splashInst.renderOrder = 14;
  group.add(splashInst);

  const splashPool: SplashParticle[] = Array.from({ length: SPLASH_POOL_COUNT }, () => ({
    active: false,
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    maxAge: 0.65,
    baseScale: 0.35,
    angle: 0,
  }));
  let splashCursor = 0;

  const spawnSplashBurst = (wx: number, wz: number, intensity = 1.0): void => {
    const count = Math.min(8, Math.max(3, Math.round(5 * intensity)));
    for (let i = 0; i < count; i += 1) {
      const p = splashPool[splashCursor];
      splashCursor = (splashCursor + 1) % SPLASH_POOL_COUNT;
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * 1.4) * intensity;
      p.active = true;
      p.x = wx + Math.cos(a) * 0.18;
      p.y = ISLAND_WATER_Y + 0.12;
      p.z = wz + Math.sin(a) * 0.18;
      p.vx = Math.cos(a) * sp;
      p.vy = (2.1 + Math.random() * 2.2) * Math.min(1.6, intensity);
      p.vz = Math.sin(a) * sp;
      p.age = 0;
      p.maxAge = 0.45 + Math.random() * 0.25;
      p.baseScale = (0.3 + Math.random() * 0.28) * Math.min(1.8, intensity);
      p.angle = Math.random() * Math.PI * 2;
    }
  };

  const spawnSteamPuff = (burst: boolean): void => {
    const count = burst ? 8 : 1;
    for (let k = 0; k < count; k += 1) {
      const p = steamPool.find((item) => !item.active) ?? steamPool[0];
      p.active = true;
      p.x = ISLAND_BBQ_GRILL_SPEC.x + (Math.random() - 0.5) * 0.9;
      p.y = bbqBaseY + 1.02;
      p.z = ISLAND_BBQ_GRILL_SPEC.z + (Math.random() - 0.5) * 0.5;
      p.vx = (Math.random() - 0.5) * 0.35;
      p.vy = burst ? 1.2 + Math.random() * 0.9 : 0.65 + Math.random() * 0.3;
      p.vz = (Math.random() - 0.5) * 0.35;
      p.age = 0;
      p.maxAge = burst ? 1.15 : 1.7;
      p.baseScale = burst ? 0.36 : 0.24;
    }
  };

  // =========================================================================
  // 6. 釣果 3D お披露目ショーケース（遅延キャッシュ：魚14種＋珍品5種）
  // =========================================================================
  const showcaseRoot = new THREE.Group();
  showcaseRoot.name = 'IslandFishingCatchShowcase';
  showcaseRoot.visible = false;
  group.add(showcaseRoot);

  const showcaseCache = new Map<
    string,
    {
      model: THREE.Group;
      tailPivot: THREE.Group | null;
      pecLeftPivot: THREE.Group | null;
      pecRightPivot: THREE.Group | null;
    }
  >();
  let activeShowcaseId: string | null = null;
  let showcaseElapsedSec = 0;

  // 共有ヒレ筋 PBR（全14種で1ペアのみ VRAM 確保）＆共有リアル魚眼テクスチャ（1枚のみ）
  const sharedFinPbr = createFishFinPbrPair(maxAnisotropy);
  trackTex(sharedFinPbr.map);
  trackTex(sharedFinPbr.normalMap);
  const sharedEyeTex = trackTex(createFishEyeTexture(maxAnisotropy));

  const buildOddityModel = (sp: CatchableSpeciesDef): THREE.Group => {
    const g = new THREE.Group();
    if (sp.id === 'old_boot') {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x4f5d42,
          normalMap: texBundle.coralSand.normalMap,
          roughness: 0.88,
        }),
      );
      const sole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.14, 0.62)), mat);
      sole.position.set(0, -0.18, 0.1);
      const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.13, 0.56, 12)), mat);
      shaft.position.set(0, 0.14, -0.1);
      g.add(sole, shaft);
    } else if (sp.id === 'empty_can') {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xc81e1e,
          normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
          roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
          roughness: 0.34,
          metalness: 0.72,
        }),
      );
      const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.15, 0.42, 14)), mat);
      body.scale.set(0.82, 1, 1.08);
      const rim = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.162, 0.162, 0.04, 14)),
        rodMetalMat,
      );
      rim.position.y = 0.21;
      g.add(body, rim);
    } else if (sp.id === 'rusty_anchor') {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x6b422e,
          normalMap: texBundle.dressedStone.normalMap,
          roughness: 0.84,
          metalness: 0.55,
        }),
      );
      const shank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.76, 8)), mat);
      const bar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.46, 8)), mat);
      bar.rotation.z = Math.PI * 0.5;
      bar.position.y = 0.22;
      const fluke = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.28, 0.048, 8, 14, Math.PI)),
        mat,
      );
      fluke.rotation.z = Math.PI;
      fluke.position.y = -0.14;
      g.add(shank, bar, fluke);
    } else if (sp.id === 'message_bottle') {
      const glassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x5eead4,
          transparent: true,
          opacity: 0.58,
          roughness: 0.12,
          metalness: 0.1,
          depthWrite: false,
        }),
      );
      const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.48, 14)), glassMat);
      const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.11, 0.18, 12)), glassMat);
      neck.position.y = 0.32;
      const cork = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.058, 0.052, 0.09, 10)), corkMat);
      cork.position.y = 0.43;
      const scroll = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.28, 10)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xf4e3be,
            normalMap: texBundle.coralSand.normalMap,
            roughness: 0.9,
          }),
        ),
      );
      scroll.rotation.z = 0.28;
      g.add(body, neck, cork, scroll);
    } else {
      // ancient_gold_coin
      const goldMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xd97706,
          emissiveIntensity: 0.38,
          normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
          roughness: 0.2,
          metalness: 0.9,
        }),
      );
      const coin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.07, 24)), goldMat);
      coin.rotation.x = Math.PI * 0.5;
      const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.025, 8, 24)), goldMat);
      g.add(coin, rim);
    }
    return g;
  };

  const createKuroshioBottleTextures = (aniso: number): {
    glassMap: THREE.CanvasTexture;
    parchmentMap: THREE.CanvasTexture;
    waxMap: THREE.CanvasTexture;
  } => {
    // 深緑アンティークガラス（128x128）
    const gc = document.createElement('canvas');
    gc.width = 128;
    gc.height = 128;
    const gctx = gc.getContext('2d');
    if (gctx) {
      const gg = gctx.createLinearGradient(0, 0, 128, 128);
      gg.addColorStop(0.0, '#0f4c3a');
      gg.addColorStop(0.42, '#1e7b5c');
      gg.addColorStop(0.72, '#0d4a38');
      gg.addColorStop(1.0, '#072a20');
      gctx.fillStyle = gg;
      gctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 24; i += 1) {
        const px = (i * 47) % 120;
        const py = (i * 71) % 120;
        gctx.fillStyle = i % 2 === 0 ? 'rgba(167, 243, 208, 0.12)' : 'rgba(5, 46, 22, 0.22)';
        gctx.beginPath();
        gctx.ellipse(px, py, 6 + (i % 6), 3 + (i % 4), 0.3, 0, Math.PI * 2);
        gctx.fill();
      }
      gctx.fillStyle = 'rgba(236, 253, 245, 0.28)';
      gctx.fillRect(18, 0, 10, 128);
      gctx.fillRect(86, 0, 5, 128);
    }
    const glassMap = trackTex(new THREE.CanvasTexture(gc));
    glassMap.colorSpace = THREE.SRGBColorSpace;
    glassMap.anisotropy = aniso;

    // 巻かれた古い羊皮紙（256x256）
    const pc = document.createElement('canvas');
    pc.width = 256;
    pc.height = 256;
    const pctx = pc.getContext('2d');
    if (pctx) {
      const pg = pctx.createLinearGradient(0, 0, 0, 256);
      pg.addColorStop(0.0, '#f4e4bd');
      pg.addColorStop(0.5, '#e8cfa0');
      pg.addColorStop(1.0, '#caa86f');
      pctx.fillStyle = pg;
      pctx.fillRect(0, 0, 256, 256);
      pctx.strokeStyle = 'rgba(92, 58, 30, 0.42)';
      pctx.lineWidth = 4;
      pctx.strokeRect(14, 14, 228, 228);
      pctx.fillStyle = 'rgba(67, 40, 20, 0.65)';
      for (let i = 0; i < 8; i += 1) {
        pctx.fillRect(36, 46 + i * 22, i % 3 === 0 ? 156 : 182, 5);
      }
      // 小さな黄金の黒潮紋章
      pctx.strokeStyle = '#b45309';
      pctx.lineWidth = 6;
      pctx.beginPath();
      pctx.arc(128, 128, 28, 0, Math.PI * 2);
      pctx.stroke();
    }
    const parchmentMap = trackTex(new THREE.CanvasTexture(pc));
    parchmentMap.colorSpace = THREE.SRGBColorSpace;
    parchmentMap.anisotropy = aniso;

    // 赤い封蝋（128x128）
    const wc = document.createElement('canvas');
    wc.width = 128;
    wc.height = 128;
    const wctx = wc.getContext('2d');
    if (wctx) {
      const wg = wctx.createRadialGradient(54, 48, 8, 64, 64, 66);
      wg.addColorStop(0.0, '#ef4444');
      wg.addColorStop(0.55, '#b91c1c');
      wg.addColorStop(1.0, '#7f1d1d');
      wctx.fillStyle = wg;
      wctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 18; i += 1) {
        wctx.fillStyle = 'rgba(254, 202, 202, 0.14)';
        wctx.beginPath();
        wctx.arc((i * 37) % 120, (i * 53) % 120, 4 + (i % 5), 0, Math.PI * 2);
        wctx.fill();
      }
    }
    const waxMap = trackTex(new THREE.CanvasTexture(wc));
    waxMap.colorSpace = THREE.SRGBColorSpace;
    waxMap.anisotropy = aniso;

    return { glassMap, parchmentMap, waxMap };
  };

  const buildKuroshioSealedBottleModel = (): THREE.Group => {
    const g = new THREE.Group();
    g.name = 'KuroshioSealedBottle3D';
    const tex = createKuroshioBottleTextures(maxAnisotropy);

    // 1) LatheGeometry 深緑アンティークガラス瓶
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -0.34),
      new THREE.Vector2(0.11, -0.36),
      new THREE.Vector2(0.17, -0.33),
      new THREE.Vector2(0.18, -0.26),
      new THREE.Vector2(0.185, 0.08),
      new THREE.Vector2(0.165, 0.16),
      new THREE.Vector2(0.072, 0.24),
      new THREE.Vector2(0.068, 0.37),
      new THREE.Vector2(0.088, 0.39),
      new THREE.Vector2(0.086, 0.42),
      new THREE.Vector2(0.06, 0.42),
    ];
    const bottleGeo = trackGeo(new THREE.LatheGeometry(profile, 20));
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex.glassMap,
        normalMap: sharedPbr?.archConcreteNormalMap ?? null,
        normalScale: new THREE.Vector2(0.12, 0.12),
        color: 0x34d399,
        transparent: true,
        opacity: 0.62,
        roughness: 0.14,
        metalness: 0.14,
        envMapIntensity: 1.15,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const bottleMesh = new THREE.Mesh(bottleGeo, glassMat);
    bottleMesh.renderOrder = 16;
    g.add(bottleMesh);

    // 2) 中に透けて見える巻かれた羊皮紙＆赤い結び紐
    const scrollMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex.parchmentMap,
        normalMap: texBundle.coralSand.normalMap,
        normalScale: new THREE.Vector2(0.16, 0.16),
        roughness: 0.88,
        metalness: 0.0,
      }),
    );
    const waxMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex.waxMap,
        normalMap: sharedPbr?.archConcreteNormalMap ?? null,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.42,
        metalness: 0.05,
      }),
    );
    const scrollGroup = new THREE.Group();
    scrollGroup.position.set(0.0, -0.04, 0.0);
    scrollGroup.rotation.set(0.12, 0.35, 0.22);
    const scrollBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.064, 0.062, 0.36, 14)),
      scrollMat,
    );
    const scrollTie = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.066, 0.011, 8, 16)),
      waxMat,
    );
    scrollTie.rotation.x = Math.PI * 0.5;
    scrollGroup.add(scrollBody, scrollTie);
    g.add(scrollGroup);

    // 3) 真鍮補強バンド（水平2本＋首リング＋縦ストラット4本）
    const brassBandMat = trackMat(
      applySharedMetalPbr(
        new THREE.MeshStandardMaterial({
          color: 0xd9a742,
          normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
          roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
          roughness: 0.28,
          metalness: 0.88,
          envMapIntensity: 1.05,
        }),
        sharedPbr,
      ),
    );
    for (const by of [-0.22, 0.06]) {
      const band = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.186, 0.014, 8, 22)),
        brassBandMat,
      );
      band.rotation.x = Math.PI * 0.5;
      band.position.y = by;
      g.add(band);
    }
    const neckBand = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.074, 0.01, 8, 16)),
      brassBandMat,
    );
    neckBand.rotation.x = Math.PI * 0.5;
    neckBand.position.y = 0.26;
    g.add(neckBand);
    const strapGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.29, 0.012));
    for (let i = 0; i < 4; i += 1) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const strap = new THREE.Mesh(strapGeo, brassBandMat);
      strap.position.set(Math.cos(ang) * 0.188, -0.08, Math.sin(ang) * 0.188);
      strap.rotation.y = -ang + Math.PI * 0.5;
      g.add(strap);
    }

    // 4) コルク栓＆赤い封蝋キャップ＆正面紋章シーリング
    const cork = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.062, 0.056, 0.11, 12)),
      corkMat,
    );
    cork.position.y = 0.43;
    const waxCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.088, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65)),
      waxMat,
    );
    waxCap.position.y = 0.43;
    const waxSealFront = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.058, 0.058, 0.018, 16)),
      waxMat,
    );
    waxSealFront.rotation.x = Math.PI * 0.5;
    waxSealFront.position.set(0, 0.08, 0.194);
    const waxCrestGold = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.036, 0.008, 6, 16)),
      brassBandMat,
    );
    waxCrestGold.position.set(0, 0.08, 0.205);
    g.add(cork, waxCap, waxSealFront, waxCrestGold);

    // 5) 神秘的な黄金のハロー（背面）
    const auraMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: foamTex,
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const aura = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.15, 1.35)), auraMat);
    aura.position.set(0, 0.04, -0.22);
    aura.renderOrder = 14;
    g.add(aura);

    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.frustumCulled = false;
      }
    });
    return g;
  };

  const getOrCreateShowcaseModel = (
    speciesId: string,
  ): {
    model: THREE.Group;
    tailPivot: THREE.Group | null;
    pecLeftPivot: THREE.Group | null;
    pecRightPivot: THREE.Group | null;
  } | null => {
    const cached = showcaseCache.get(speciesId);
    if (cached) return cached;

    if (speciesId === KUROSHIO_SEALED_BOTTLE_ID) {
      const m = buildKuroshioSealedBottleModel();
      showcaseRoot.add(m);
      const entry = {
        model: m,
        tailPivot: null,
        pecLeftPivot: null,
        pecRightPivot: null,
      };
      showcaseCache.set(speciesId, entry);
      return entry;
    }

    const sp = findCatchableSpecies(speciesId);
    if (!sp) return null;

    if (sp.kind === 'oddity') {
      const m = buildOddityModel(sp);
      m.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false;
          obj.frustumCulled = false;
        }
      });
      showcaseRoot.add(m);
      const entry = {
        model: m,
        tailPivot: null,
        pecLeftPivot: null,
        pecRightPivot: null,
      };
      showcaseCache.set(speciesId, entry);
      return entry;
    }

    const meshData = buildAllSpeciesMeshData(speciesId);
    if (!meshData) return null;
    const { spec } = meshData;

    const scalePbr = createSpeciesScalePbr(sp, maxAnisotropy, spec.gillU);
    trackTex(scalePbr.map);
    trackTex(scalePbr.normalMap);

    // 濡れた銀鱗のリアル PBR（metalness 0.28..0.55 / roughness 0.18..0.32）
    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: scalePbr.map,
        normalMap: scalePbr.normalMap,
        metalness: spec.metalness,
        roughness: spec.roughness,
        envMapIntensity: 1.05,
      }),
    );

    // 放射状ヒレ筋＋先端グラデーション透過マテリアル（共有256x256テクスチャ＋種別色味）
    const finMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.finColorHex,
        map: sharedFinPbr.map,
        normalMap: sharedFinPbr.normalMap,
        transparent: true,
        opacity: spec.finOpacity,
        alphaTest: 0.04,
        roughness: 0.28,
        metalness: 0.16,
        envMapIntensity: 0.9,
        side: THREE.DoubleSide,
      }),
    );

    const eyeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.irisHex,
        map: sharedEyeTex,
        roughness: 0.08,
        metalness: 0.24,
        envMapIntensity: 1.2,
      }),
    );

    const model = new THREE.Group();
    model.name = `IslandFish_${speciesId}`;

    // 1) 流線型カスタム魚体メッシュ
    const bodyMesh = new THREE.Mesh(
      trackGeo(toBufferGeometry(meshData.body)),
      bodyMat,
    );
    bodyMesh.castShadow = false;
    bodyMesh.receiveShadow = false;
    bodyMesh.frustumCulled = false;
    model.add(bodyMesh);

    // 2) 背びれ・尻びれ・腹びれ
    if (meshData.bodyFins) {
      const bf = new THREE.Mesh(
        trackGeo(toBufferGeometry(meshData.bodyFins)),
        finMat,
      );
      bf.castShadow = false;
      bf.frustumCulled = false;
      model.add(bf);
    }

    // 2b) クロマグロ・サバ等の小離鰭（finlets：クロマグロは特徴的な黄色）
    if (meshData.finlets) {
      const finletMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: spec.finletColorHex,
          map: sharedFinPbr.map,
          normalMap: sharedFinPbr.normalMap,
          transparent: true,
          opacity: 0.92,
          alphaTest: 0.04,
          roughness: 0.26,
          metalness: 0.22,
          envMapIntensity: 0.95,
          side: THREE.DoubleSide,
        }),
      );
      const fl = new THREE.Mesh(
        trackGeo(toBufferGeometry(meshData.finlets)),
        finletMat,
      );
      fl.castShadow = false;
      fl.frustumCulled = false;
      model.add(fl);
    }

    // 3) 立体目玉（頭部にめり込まず飛び出しすぎない自然な位置＆虹彩向き：SphereGeometry u=0.5 は +X 向き）
    const eyeGeo = trackGeo(new THREE.SphereGeometry(spec.eyeRadius, 14, 12));
    const eyeZ = (0.5 - spec.eyeU) * spec.length;
    const eyeCs = evaluateFishCrossSection(spec, spec.eyeU);
    if (spec.eyeMode === 'flatfish_top') {
      // ヒラメ：有眼側（上面）に2つ並べて配置
      for (const idx of [-1, 1] as const) {
        const em = new THREE.Mesh(eyeGeo, eyeMat);
        em.scale.set(0.56, 0.92, 0.92);
        em.position.set(
          eyeCs.halfW * 0.34 + idx * spec.eyeRadius * 1.42,
          eyeCs.topH * 0.86,
          eyeZ + (idx === 1 ? -0.022 : 0.02),
        );
        // SphereGeometry の +X（瞳孔中心）を上（+Y）へ向ける
        em.rotation.z = Math.PI * 0.5;
        em.frustumCulled = false;
        model.add(em);
      }
    } else if (spec.eyeMode === 'squid_collar') {
      // アオリイカ：外套膜開口カラー両脇に大きめの目
      for (const side of [-1, 1] as const) {
        const em = new THREE.Mesh(eyeGeo, eyeMat);
        em.scale.set(0.62, 0.94, 0.94);
        em.position.set(
          side * Math.max(0.055, eyeCs.halfW * 0.88),
          0.015,
          -spec.length * 0.47,
        );
        em.rotation.y = side === 1 ? 0.14 : Math.PI - 0.14;
        em.frustumCulled = false;
        model.add(em);
      }
    } else {
      const eyeY = eyeCs.centerY + eyeCs.topH * spec.eyeVFrac;
      const sideX = eyeCs.halfW * 0.88;
      for (const side of [-1, 1] as const) {
        const em = new THREE.Mesh(eyeGeo, eyeMat);
        em.scale.set(0.58, 0.96, 0.96);
        em.position.set(side * sideX, eyeY, eyeZ);
        // 左側(+X)は rotation.y=0 で外側(+X)、右側(-X)は PI で外側(-X)へわずかに前向き
        em.rotation.y = side === 1 ? -0.18 : Math.PI + 0.18;
        em.frustumCulled = false;
        model.add(em);
      }
    }

    // 4) 胸びれ（左右個別ピボットで軽くパタパタ揺れる）
    let pecLeftPivot: THREE.Group | null = null;
    let pecRightPivot: THREE.Group | null = null;
    if (meshData.pectoralLeft && meshData.pectoralRight) {
      const pz = (0.5 - spec.pectoralBaseU) * spec.length;
      const py = spec.archetype === 'flatfish'
        ? spec.maxHalfHeightTop * 0.55
        : spec.maxHalfHeightBottom * spec.pectoralBaseV;
      const px = spec.maxHalfWidth * (spec.archetype === 'flatfish' ? 0.32 : 0.78);

      pecLeftPivot = new THREE.Group();
      pecLeftPivot.position.set(px, py, pz);
      const plMesh = new THREE.Mesh(
        trackGeo(toBufferGeometry(meshData.pectoralLeft)),
        finMat,
      );
      plMesh.castShadow = false;
      plMesh.frustumCulled = false;
      pecLeftPivot.add(plMesh);
      model.add(pecLeftPivot);

      pecRightPivot = new THREE.Group();
      pecRightPivot.position.set(-px, py, pz);
      const prMesh = new THREE.Mesh(
        trackGeo(toBufferGeometry(meshData.pectoralRight)),
        finMat,
      );
      prMesh.castShadow = false;
      prMesh.frustumCulled = false;
      pecRightPivot.add(prMesh);
      model.add(pecRightPivot);
    }

    // 5) アオリイカ専用エンペラ（波打つ翼ヒレ）＋触腕ピボット
    let tailPivot: THREE.Group | null = null;
    if (spec.archetype === 'squid') {
      if (meshData.squidEmpera) {
        const emperaMesh = new THREE.Mesh(
          trackGeo(toBufferGeometry(meshData.squidEmpera)),
          finMat,
        );
        emperaMesh.castShadow = false;
        emperaMesh.frustumCulled = false;
        model.add(emperaMesh);
      }
      if (meshData.squidTentacles) {
        tailPivot = new THREE.Group();
        tailPivot.position.set(0, 0, -spec.length * 0.46);
        const tentMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: spec.finColorHex,
            map: scalePbr.map,
            normalMap: scalePbr.normalMap,
            roughness: 0.28,
            metalness: 0.14,
            envMapIntensity: 0.9,
          }),
        );
        const tentMesh = new THREE.Mesh(
          trackGeo(toBufferGeometry(meshData.squidTentacles)),
          tentMat,
        );
        tentMesh.castShadow = false;
        tentMesh.frustumCulled = false;
        tailPivot.add(tentMesh);
        model.add(tailPivot);
      }
    } else if (meshData.caudal) {
      // 6) 可動尾びれ（尾柄付け根ピボットで左右にしなってピチピチ揺れる）
      tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0, -spec.length * 0.48);
      const tailMesh = new THREE.Mesh(
        trackGeo(toBufferGeometry(meshData.caudal)),
        finMat,
      );
      tailMesh.castShadow = false;
      tailMesh.frustumCulled = false;
      tailPivot.add(tailMesh);
      model.add(tailPivot);
    }

    showcaseRoot.add(model);
    const entry = { model, tailPivot, pecLeftPivot, pecRightPivot };
    showcaseCache.set(speciesId, entry);
    return entry;
  };

  let nightFactor = 0;
  let elapsedSec = 0;
  let thrashSplashAccum = 0;
  let biteSplashAccum = 0;

  return {
    group,
    setNightFactor: (factor: number) => {
      nightFactor = Math.max(0, Math.min(1, factor));
      shopSignMat.emissiveIntensity = 0.12 + nightFactor * 0.85;
      bbqSignMat.emissiveIntensity = 0.12 + nightFactor * 0.85;
      charcoalMat.emissiveIntensity = 0.85 + nightFactor * 1.45;
    },
    setHiddenSpotMarker: (spotId: FishingSpotId | null) => {
      applySpotMarkerVisibility(spotId);
    },
    syncFishingVisuals: (
      dt: number,
      oceanTimeSec: number,
      sim: FishingSimState,
      nabura: NaburaState,
      playerPos: THREE.Vector3,
      playerYaw: number,
      cameraQuat?: THREE.Quaternion,
      kuroshioAct3Ready = false,
      isNightMode = false,
    ) => {
      const safeDt = Math.max(0, Math.min(0.05, dt));
      elapsedSec += safeDt;

      // 釣り中のスポット看板＆バケツを一時非表示（終了時は必ず全表示へ復帰）
      applySpotMarkerVisibility(sim.active ? sim.spotId : null);

      // 炭火グロー微脈動
      charcoalMat.emissiveIntensity =
        (0.85 + nightFactor * 1.45) * (0.9 + 0.12 * Math.sin(elapsedSec * 4.2));

      // BBQ 湯気更新
      steamIdleTimer -= safeDt;
      if (steamIdleTimer <= 0) {
        steamIdleTimer = 0.42;
        spawnSteamPuff(false);
      }
      for (let i = 0; i < STEAM_POOL_COUNT; i += 1) {
        const p = steamPool[i];
        if (!p.active) {
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          steamInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.age += safeDt;
        if (p.age >= p.maxAge) {
          p.active = false;
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          steamInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
        const life = p.age / p.maxAge;
        const sc = p.baseScale * (0.8 + life * 2.1) * (1 - life * 0.45);
        _dummy.position.set(p.x, p.y, p.z);
        if (cameraQuat) _dummy.quaternion.copy(cameraQuat);
        else _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(sc, sc, 1);
        _dummy.updateMatrix();
        steamInst.setMatrixAt(i, _dummy.matrix);
      }
      steamInst.instanceMatrix.needsUpdate = true;

      // ナブラ表示更新
      naburaGroup.visible = nabura.active;
      if (nabura.active) {
        const nw = sampleIslandOceanWaveOffset(nabura.worldX, nabura.worldZ, oceanTimeSec);
        const surfY = ISLAND_WATER_Y + nw + 0.08;
        for (let i = 0; i < naburaRings.length; i += 1) {
          const cycle = (nabura.phaseSec * 0.72 + i / naburaRings.length) % 1;
          const sc = 3.2 + cycle * 6.8;
          naburaRings[i].position.set(nabura.worldX, surfY, nabura.worldZ);
          naburaRings[i].scale.set(sc, 1, sc);
          naburaRingMats[i].opacity = (1 - cycle) * 0.78;
        }
        for (let i = 0; i < NABURA_FISH_COUNT; i += 1) {
          const ang = nabura.phaseSec * 2.8 + i * ((Math.PI * 2) / NABURA_FISH_COUNT);
          const hopCycle = (nabura.phaseSec * 2.2 + i * 0.37) % 1;
          const r = 1.4 + (i % 3) * 1.1;
          const fx = nabura.worldX + Math.cos(ang) * r;
          const fz = nabura.worldZ + Math.sin(ang) * r;
          const fy =
            hopCycle < 0.45
              ? surfY + Math.sin((hopCycle / 0.45) * Math.PI) * 0.95
              : surfY - 0.6;
          _dummy.position.set(fx, fy, fz);
          _dummy.rotation.set(
            hopCycle < 0.22 ? -0.45 : 0.45,
            Math.atan2(-Math.sin(ang), Math.cos(ang)),
            0,
          );
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          naburaFishInst.setMatrixAt(i, _dummy.matrix);
        }
        naburaFishInst.instanceMatrix.needsUpdate = true;

        for (let i = 0; i < NABURA_BIRD_COUNT; i += 1) {
          const ang = nabura.phaseSec * 1.25 + i * ((Math.PI * 2) / NABURA_BIRD_COUNT);
          const bx = nabura.worldX + Math.cos(ang) * 4.5;
          const bz = nabura.worldZ + Math.sin(ang) * 4.5;
          const by = surfY + 5.8 + Math.sin(nabura.phaseSec * 2.0 + i) * 0.8;
          const flap = 0.7 + 0.4 * Math.sin(nabura.phaseSec * 7.5 + i * 1.9);
          _dummy.position.set(bx, by, bz);
          _dummy.rotation.set(0, Math.atan2(-Math.sin(ang), Math.cos(ang)), 0.16);
          _dummy.scale.set(1.05, flap, 1.0);
          _dummy.updateMatrix();
          naburaBirdInst.setMatrixAt(i, _dummy.matrix);
        }
        naburaBirdInst.instanceMatrix.needsUpdate = true;
      }

      // PHASE 6-ISLAND3b: 第3幕推理ヒント「黄金の波紋サイン」（ナブラ中心 & 夜の入り江岩場海域）
      const animateGoldHint = (
        hint: typeof act3NaburaGoldHint,
        visible: boolean,
        wx: number,
        wz: number,
        baseRadius: number,
      ): void => {
        hint.group.visible = visible;
        if (!visible) return;
        const hw = sampleIslandOceanWaveOffset(wx, wz, oceanTimeSec);
        const hy = ISLAND_WATER_Y + hw + 0.13;
        for (let i = 0; i < hint.rings.length; i += 1) {
          const cycle = (elapsedSec * 0.52 + i * 0.5) % 1;
          const sc = baseRadius * (0.55 + cycle * 0.9);
          hint.rings[i].position.set(wx, hy, wz);
          hint.rings[i].scale.set(sc, 1, sc);
          hint.ringMats[i].opacity = (1 - cycle * 0.85) * 0.78;
        }
        const sheenPulse = 0.85 + Math.sin(elapsedSec * 3.1) * 0.18;
        hint.sheen.position.set(wx, hy - 0.01, wz);
        hint.sheen.scale.set(baseRadius * 0.92 * sheenPulse, 1, baseRadius * 0.92 * sheenPulse);
        hint.sheenMat.opacity = 0.24 + 0.14 * Math.sin(elapsedSec * 3.1);
      };
      animateGoldHint(
        act3NaburaGoldHint,
        kuroshioAct3Ready && nabura.active,
        nabura.worldX,
        nabura.worldZ,
        7.8,
      );
      animateGoldHint(
        act3CoveGoldHint,
        kuroshioAct3Ready && isNightMode,
        act3CoveHintPt.x,
        act3CoveHintPt.z,
        8.6,
      );

      // 釣り竿・糸・ウキ・ターゲットリング更新（FIX-ISLAND2b-POLISH: fishingPoseMath 単一ソース同期）
      if (sim.active) {
        applyRodVisual(sim.rodId);
        rodRoot.visible = true;

        const kin = computeFishingPoseKinematics(
          {
            phase: sim.phase,
            phaseTimerSec: sim.phaseTimerSec,
            elapsedSec: oceanTimeSec,
            isChargingCast: sim.isChargingCast,
            castPower01: sim.castPower01,
            lineTension01: sim.lineTension / 100,
            isThrashing: sim.isThrashing,
            reelSpinAngle: sim.reelSpinAngle,
            aimYawOffset: sim.aimYawOffset,
          },
          _rodKin,
        );

        // THREE.Object3D rotation.y=playerYaw 規約: ローカル +X(左) = (cos, 0, -sin), ローカル +Z(前) = (sin, 0, cos)
        const leftX = Math.cos(playerYaw);
        const leftZ = -Math.sin(playerYaw);
        const fx = Math.sin(playerYaw);
        const fz = Math.cos(playerYaw);

        rodRoot.position.set(
          playerPos.x + leftX * kin.rodGripX + fx * kin.rodGripZ,
          playerPos.y + kin.rodGripY,
          playerPos.z + leftZ * kin.rodGripX + fz * kin.rodGripZ,
        );
        rodRoot.rotation.order = 'YXZ';
        rodRoot.rotation.set(
          kin.rodPitchRad,
          playerYaw + kin.rodYawOffsetRad,
          kin.rodRollRad,
        );

        for (let i = 0; i < rodSegments.length; i += 1) {
          rodSegments[i].rotation.x = kin.rodBendFactor * (0.45 + i * 0.26);
        }
        crankPivot.rotation.x = sim.reelSpinAngle;
        rodRoot.updateMatrixWorld(true);

        // Aim ターゲットリング
        aimRing.visible = sim.phase === 'aim';
        if (aimRing.visible) {
          const aw = sampleIslandOceanWaveOffset(sim.castTargetX, sim.castTargetZ, oceanTimeSec);
          aimRing.position.set(sim.castTargetX, ISLAND_WATER_Y + aw + 0.1, sim.castTargetZ);
          const sc = sim.isChargingCast ? 2.1 + sim.castPower01 * 1.4 : 2.0 + Math.sin(elapsedSec * 4) * 0.2;
          aimRing.scale.set(sc, 1, sc);
        }

        // ウキ＆釣り糸＆同心波紋リング
        const showLineAndBobber =
          sim.phase === 'casting' ||
          sim.phase === 'waiting' ||
          sim.phase === 'nibble' ||
          sim.phase === 'bite' ||
          sim.phase === 'fighting';
        const showBobberRipples =
          sim.phase === 'waiting' ||
          sim.phase === 'nibble' ||
          sim.phase === 'bite' ||
          sim.phase === 'fighting';
        bobberGroup.visible = showLineAndBobber;
        fishingLine.visible = showLineAndBobber;
        if (sim.phase !== 'bite') {
          biteSplashAccum = 0;
        }
        if (showLineAndBobber) {
          const bobDist = Math.hypot(sim.bobberX - playerPos.x, sim.bobberZ - playerPos.z);
          const distScale =
            1.0 + Math.max(0, Math.min(1.0, (bobDist - 8.0) / 22.0)) * 0.72;
          let bx = sim.bobberX;
          let by = sim.bobberY;
          let bz = sim.bobberZ;
          let rotX = 0;
          let rotZ = 0;

          if (sim.phase === 'waiting') {
            rotX = Math.sin(elapsedSec * 2.1) * 0.06;
            rotZ = Math.cos(elapsedSec * 2.5) * 0.07;
          } else if (sim.phase === 'nibble') {
            bx += Math.sin(sim.phaseTimerSec * 38.0) * 0.045;
            bz += Math.cos(sim.phaseTimerSec * 29.0) * 0.045;
            rotX = Math.sin(sim.phaseTimerSec * 38.0) * 0.22;
            rotZ = Math.cos(sim.phaseTimerSec * 29.0) * 0.18;
          } else if (sim.phase === 'bite') {
            by -= 0.14;
            rotX = 0.42;
            rotZ = Math.sin(sim.phaseTimerSec * 32.0) * 0.24;
            biteSplashAccum -= safeDt;
            if (biteSplashAccum <= 0) {
              biteSplashAccum = 0.18;
              spawnSplashBurst(sim.bobberX, sim.bobberZ, 1.15);
            }
          }

          bobberGroup.position.set(bx, by, bz);
          bobberGroup.rotation.set(rotX, 0, rotZ);
          bobberGroup.scale.setScalar(distScale);

          if (showBobberRipples) {
            const bw = sampleIslandOceanWaveOffset(sim.bobberX, sim.bobberZ, oceanTimeSec);
            const rippleY = ISLAND_WATER_Y + bw + 0.09;
            let speed = 0.55;
            let minScale = 0.72;
            let maxScale = 2.35;
            let baseOpacity = 0.46;
            let ringColorHex = 0xe0f2fe;

            if (sim.phase === 'nibble') {
              speed = 1.45;
              minScale = 0.85;
              maxScale = 3.15;
              baseOpacity = 0.78;
              ringColorHex = 0xbae6fd;
            } else if (sim.phase === 'bite') {
              speed = 2.65;
              minScale = 1.15;
              maxScale = 5.1;
              baseOpacity = 0.96;
              ringColorHex = 0xffffff;
            } else if (sim.phase === 'fighting') {
              speed = sim.isThrashing ? 2.4 : 1.35;
              minScale = 1.0;
              maxScale = sim.isThrashing ? 4.5 : 3.2;
              baseOpacity = sim.isThrashing ? 0.86 : 0.64;
              ringColorHex = 0xf0f9ff;
            }

            for (let i = 0; i < bobberRippleRings.length; i += 1) {
              const cycle = (elapsedSec * speed + i / bobberRippleRings.length) % 1;
              const rScale = (minScale + (maxScale - minScale) * cycle) * distScale;
              bobberRippleRings[i].visible = true;
              bobberRippleRings[i].position.set(sim.bobberX, rippleY, sim.bobberZ);
              bobberRippleRings[i].scale.set(rScale, 1, rScale);
              if (sim.phase === 'bite') {
                bobberRippleMats[i].color.setHex(i === 0 ? 0xffffff : 0xfef08a);
              } else {
                bobberRippleMats[i].color.setHex(ringColorHex);
              }
              bobberRippleMats[i].opacity = (1 - cycle * 0.88) * baseOpacity;
            }
          } else {
            for (let i = 0; i < bobberRippleRings.length; i += 1) {
              bobberRippleRings[i].visible = false;
            }
          }

          rodTipAnchor.getWorldPosition(_tipWorld);
          _invGroup.copy(group.matrixWorld).invert();
          _tipWorld.applyMatrix4(_invGroup);
          _tmpVec.set(bx, by, bz).applyMatrix4(_invGroup);
          const sag =
            sim.phase === 'fighting'
              ? Math.max(0.03, (1 - sim.lineTension / 100) * 0.35)
              : sim.phase === 'casting'
                ? 0.45
                : 0.72;
          const posAttr = lineGeo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < LINE_POINT_COUNT; i += 1) {
            const t = i / (LINE_POINT_COUNT - 1);
            const lx = _tipWorld.x + (_tmpVec.x - _tipWorld.x) * t;
            const lz = _tipWorld.z + (_tmpVec.z - _tipWorld.z) * t;
            const ly =
              _tipWorld.y +
              (_tmpVec.y - _tipWorld.y) * t -
              Math.sin(t * Math.PI) * sag;
            posAttr.setXYZ(i, lx, ly, lz);
          }
          posAttr.needsUpdate = true;

          // ファイト中の激しい暴れ飛沫
          if (sim.phase === 'fighting' && sim.isThrashing) {
            thrashSplashAccum -= safeDt;
            if (thrashSplashAccum <= 0) {
              thrashSplashAccum = 0.2;
              spawnSplashBurst(sim.bobberX, sim.bobberZ, 0.95);
            }
          }
        } else {
          for (let i = 0; i < bobberRippleRings.length; i += 1) {
            bobberRippleRings[i].visible = false;
          }
        }

        // お披露目中の 3D 魚/珍品：右HUDカード・プレイヤー顔を避けた斜め前左で美しい側面＆ヒレ揺れ演出
        if (showcaseRoot.visible && activeShowcaseId) {
          showcaseElapsedSec += safeDt;
          showcaseRoot.position.set(
            playerPos.x + fx * 1.18 + leftX * 0.28,
            playerPos.y + 1.24 + Math.sin(showcaseElapsedSec * 2.2) * 0.035,
            playerPos.z + fz * 1.18 + leftZ * 0.28,
          );
          showcaseRoot.rotation.order = 'YXZ';
          if (activeShowcaseId === KUROSHIO_SEALED_BOTTLE_ID) {
            showcaseRoot.rotation.set(
              Math.sin(showcaseElapsedSec * 1.4) * 0.08,
              playerYaw + showcaseElapsedSec * 0.95,
              Math.sin(showcaseElapsedSec * 1.1) * 0.14,
            );
          } else {
            showcaseRoot.rotation.set(
              -0.12 + Math.sin(showcaseElapsedSec * 2.1) * 0.05,
              playerYaw + Math.PI * 0.42 + Math.sin(showcaseElapsedSec * 1.15) * 0.42,
              0.04 * Math.sin(showcaseElapsedSec * 1.7),
            );
          }
          const cached = showcaseCache.get(activeShowcaseId);
          if (cached?.tailPivot) {
            cached.tailPivot.rotation.y = Math.sin(showcaseElapsedSec * 10.5) * 0.28;
          }
          if (cached?.pecLeftPivot && cached?.pecRightPivot) {
            const flutter = Math.sin(showcaseElapsedSec * 6.8) * 0.14;
            cached.pecLeftPivot.rotation.y = flutter;
            cached.pecRightPivot.rotation.y = -flutter;
          }
        }
      } else {
        rodRoot.visible = false;
        fishingLine.visible = false;
        bobberGroup.visible = false;
        aimRing.visible = false;
        showcaseRoot.visible = false;
        biteSplashAccum = 0;
        for (let i = 0; i < bobberRippleRings.length; i += 1) {
          bobberRippleRings[i].visible = false;
        }
      }

      // 水しぶき更新
      for (let i = 0; i < SPLASH_POOL_COUNT; i += 1) {
        const p = splashPool[i];
        if (!p.active) {
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          splashInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.age += safeDt;
        if (p.age >= p.maxAge) {
          p.active = false;
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          splashInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.vy -= 9.5 * safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;
        const life = p.age / p.maxAge;
        const sc = p.baseScale * (0.75 + life * 1.25) * (1 - life * 0.5);
        _dummy.position.set(p.x, p.y, p.z);
        if (cameraQuat) {
          _spinQuat.setFromAxisAngle(_zAxis, p.angle + life * 1.4);
          _dummy.quaternion.copy(cameraQuat).multiply(_spinQuat);
        } else {
          _dummy.rotation.set(0, 0, p.angle);
        }
        _dummy.scale.set(sc, sc, 1);
        _dummy.updateMatrix();
        splashInst.setMatrixAt(i, _dummy.matrix);
      }
      splashInst.instanceMatrix.needsUpdate = true;
    },
    triggerWaterSplash: (wx: number, wz: number, intensity = 1.0) => {
      spawnSplashBurst(wx, wz, intensity);
    },
    triggerBbqCookSteam: () => {
      spawnSteamPuff(true);
    },
    showCatchReveal: (speciesId: string, sizeCm: number) => {
      const target = getOrCreateShowcaseModel(speciesId);
      if (!target) return;
      showcaseCache.forEach((entry, id) => {
        entry.model.visible = id === speciesId;
      });
      const sizeScale = Math.max(0.72, Math.min(1.38, 0.78 + sizeCm / 185));
      target.model.scale.setScalar(sizeScale);
      activeShowcaseId = speciesId;
      showcaseElapsedSec = 0;
      showcaseRoot.visible = true;
    },
    hideCatchReveal: () => {
      showcaseRoot.visible = false;
      activeShowcaseId = null;
    },
    dispose: () => {
      registry.dispose();
      showcaseCache.clear();
      for (let i = 0; i < trackedGeos.length; i += 1) trackedGeos[i].dispose();
      for (let i = 0; i < trackedMats.length; i += 1) trackedMats[i].dispose();
      for (let i = 0; i < trackedTexs.length; i += 1) trackedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
