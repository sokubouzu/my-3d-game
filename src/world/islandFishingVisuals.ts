import * as THREE from 'three';
import {
  findCatchableSpecies,
  ISLAND_BBQ_GRILL_SPEC,
  ISLAND_FISHING_SHOP_SPEC,
  ISLAND_FISHING_SPOTS,
  type CatchableSpeciesDef,
  type FishingRodId,
  type FishingRodTheme,
  type FishingSimState,
  type NaburaState,
} from '../gameplay/islandFishingLogic';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr } from './infraGeometry';
import {
  ISLAND_WATER_Y,
  sampleIslandGroundY,
  sampleIslandOceanWaveOffset,
} from './islandAreaConfig';
import type { IslandTextureBundle } from './islandTextures';
import { createNormalTextureFromHeight } from './normalTextureUtil';
import { PlacementRegistry } from './placementHelper';
import { samplePeriodicNoise, type SharedPbrTexturePack } from './sharedPbrTextures';

export interface IslandFishingVisualsHandle {
  readonly group: THREE.Group;
  readonly setNightFactor: (factor: number) => void;
  readonly syncFishingVisuals: (
    dt: number,
    oceanTimeSec: number,
    sim: FishingSimState,
    nabura: NaburaState,
    playerPos: THREE.Vector3,
    playerYaw: number,
    cameraQuat?: THREE.Quaternion,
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

/** 魚種ごとの高精細 鱗＋模様 PBR テクスチャペア（256x128） */
function createSpeciesScalePbr(
  sp: CatchableSpeciesDef,
  aniso: number,
): { map: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const heights = new Float32Array(w * h);

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, sp.primaryColor);
    grad.addColorStop(0.55, sp.primaryColor);
    grad.addColorStop(0.88, sp.bellyColor);
    grad.addColorStop(1.0, sp.bellyColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // パターン描画
    ctx.save();
    if (sp.pattern === 'mackerel_wave') {
      ctx.strokeStyle = sp.accentColor;
      ctx.lineWidth = 4;
      for (let x = 8; x < w; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.quadraticCurveTo(x + 8, 28, x - 4, 58);
        ctx.stroke();
      }
    } else if (sp.pattern === 'bold_stripes' || sp.pattern === 'dark_bars') {
      ctx.fillStyle = sp.accentColor;
      ctx.globalAlpha = sp.pattern === 'bold_stripes' ? 0.88 : 0.42;
      for (let x = 18; x < w; x += 36) {
        ctx.fillRect(x, 0, 14, h * 0.85);
      }
    } else if (sp.pattern === 'tai_spots') {
      ctx.fillStyle = sp.accentColor;
      ctx.globalAlpha = 0.72;
      for (let i = 0; i < 32; i += 1) {
        const sx = ((i * 47) % (w - 24)) + 12;
        const sy = ((i * 23) % 52) + 12;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.pattern === 'mottled_red' || sp.pattern === 'flat_camo' || sp.pattern === 'grouper_bands') {
      ctx.fillStyle = sp.accentColor;
      ctx.globalAlpha = 0.48;
      for (let i = 0; i < 42; i += 1) {
        const sx = ((i * 61) % w);
        const sy = ((i * 37) % (h * 0.78));
        ctx.beginPath();
        ctx.ellipse(sx, sy, 9 + (i % 7), 6 + (i % 5), 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.pattern === 'silver_stripe' || sp.pattern === 'amber_band') {
      ctx.fillStyle = sp.accentColor;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(0, h * 0.46, w, 10);
    } else if (sp.pattern === 'neon_dorsal') {
      ctx.fillStyle = sp.accentColor;
      ctx.fillRect(0, 0, w, h * 0.24);
      ctx.fillStyle = '#fef08a';
      for (let i = 0; i < 18; i += 1) {
        ctx.beginPath();
        ctx.arc(20 + i * 13, 38 + (i % 3) * 14, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.pattern === 'squid_speck') {
      ctx.fillStyle = sp.accentColor;
      ctx.globalAlpha = 0.38;
      for (let i = 0; i < 55; i += 1) {
        ctx.beginPath();
        ctx.arc((i * 41) % w, (i * 29) % h, 2 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.pattern === 'tuna_metallic' || sp.pattern === 'mirror_silver') {
      const shine = ctx.createLinearGradient(0, h * 0.25, 0, h * 0.75);
      shine.addColorStop(0, 'rgba(255,255,255,0)');
      shine.addColorStop(0.5, 'rgba(220,242,255,0.52)');
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.fillRect(0, h * 0.25, w, h * 0.5);
    }
    ctx.restore();

    // 鱗メッシュ（全魚種共通の立体ハイライト）
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    for (let row = 0; row < 12; row += 1) {
      const cy = row * 11 + 5;
      const offsetX = row % 2 === 0 ? 0 : 6;
      for (let col = 0; col < 22; col += 1) {
        const cx = col * 12 + offsetX;
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, -Math.PI * 0.35, Math.PI * 0.35);
        ctx.stroke();
      }
    }
  }

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const scaleWave =
        Math.sin((x / 12) * Math.PI * 2) * 0.28 +
        Math.sin((y / 11) * Math.PI * 2) * 0.28;
      heights[y * w + x] = Math.max(0, Math.min(1, 0.5 + scaleWave * 0.4));
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  // 正方ハイト配列へ簡易リサンプルして createNormalTextureFromHeight 再利用
  const sq = 128;
  const sqH = new Float32Array(sq * sq);
  for (let y = 0; y < sq; y += 1) {
    for (let x = 0; x < sq; x += 1) {
      sqH[y * sq + x] = heights[y * w + x * 2];
    }
  }
  const normalMap = createNormalTextureFromHeight(sqH, sq, 1.0, aniso, 1, 1);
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
  const spotMarkers: THREE.Group[] = [];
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
    spotMarkers.push(mGroup);
  }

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

  // グリップ＆リールシート
  const gripMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.44, 10)),
    corkMat,
  );
  gripMesh.rotation.x = Math.PI * 0.5;
  gripMesh.position.z = 0.06;
  rodRoot.add(gripMesh);

  const seatMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 10)),
    rodMetalMat,
  );
  seatMesh.rotation.x = Math.PI * 0.5;
  seatMesh.position.z = 0.24;
  rodRoot.add(seatMesh);

  // スピニングリール＆回転ハンドル
  const reelGroup = new THREE.Group();
  reelGroup.position.set(0, -0.065, 0.26);
  rodRoot.add(reelGroup);
  const spool = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.055, 12)),
    rodAccentMat,
  );
  spool.rotation.x = Math.PI * 0.5;
  reelGroup.add(spool);
  const crankPivot = new THREE.Group();
  crankPivot.position.set(0.035, 0, -0.01);
  reelGroup.add(crankPivot);
  addBox(crankPivot, 0.012, 0.07, 0.012, 0.008, 0.032, 0, rodMetalMat);
  addBox(crankPivot, 0.028, 0.018, 0.018, 0.022, 0.062, 0, evaMat);

  // しなる6セグメントブランクス＋ガイドリング
  const rodSegments: THREE.Group[] = [];
  let segParent: THREE.Object3D = rodRoot;
  const segLen = 0.38;
  for (let i = 0; i < ROD_SEGMENT_COUNT; i += 1) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0, i === 0 ? 0.31 : segLen);
    segParent.add(pivot);
    const r0 = 0.018 - i * 0.0022;
    const r1 = 0.0158 - i * 0.0022;
    const segMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(Math.max(0.004, r1), Math.max(0.006, r0), segLen, 8)),
      rodBlankMat,
    );
    segMesh.rotation.x = Math.PI * 0.5;
    segMesh.position.z = segLen * 0.5;
    pivot.add(segMesh);
    // ガイドリング
    const guide = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(Math.max(0.008, 0.02 - i * 0.002), 0.003, 6, 10)),
      rodAccentMat,
    );
    guide.position.set(0, -0.024 + i * 0.002, segLen * 0.92);
    pivot.add(guide);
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

  // 赤白ウキ（ボバー）
  const bobberGroup = new THREE.Group();
  bobberGroup.name = 'IslandFishingBobber';
  bobberGroup.visible = false;
  const bobberRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0x9f1239,
      emissiveIntensity: 0.25,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.28,
    }),
  );
  const bobTop = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    bobberRedMat,
  );
  const bobBot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
    coolerWhiteMat,
  );
  const bobStick = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6)),
    rodAccentMat,
  );
  bobStick.position.y = 0.16;
  bobberGroup.add(bobTop, bobBot, bobStick);
  group.add(bobberGroup);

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
    { model: THREE.Group; tailPivot: THREE.Group | null }
  >();
  let activeShowcaseId: string | null = null;
  let showcaseElapsedSec = 0;

  const eyeWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.14,
    }),
  );
  const eyePupilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0f17,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      roughness: 0.08,
    }),
  );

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

  const getOrCreateShowcaseModel = (
    speciesId: string,
  ): { model: THREE.Group; tailPivot: THREE.Group | null } | null => {
    const cached = showcaseCache.get(speciesId);
    if (cached) return cached;
    const sp = findCatchableSpecies(speciesId);
    if (!sp) return null;

    if (sp.kind === 'oddity') {
      const m = buildOddityModel(sp);
      showcaseRoot.add(m);
      const entry = { model: m, tailPivot: null };
      showcaseCache.set(speciesId, entry);
      return entry;
    }

    const scalePbr = createSpeciesScalePbr(sp, maxAnisotropy);
    trackTex(scalePbr.map);
    trackTex(scalePbr.normalMap);
    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: scalePbr.map,
        normalMap: scalePbr.normalMap,
        roughness: sp.pattern === 'mirror_silver' ? 0.18 : 0.32,
        metalness: sp.pattern === 'mirror_silver' || sp.pattern === 'tuna_metallic' ? 0.55 : 0.18,
      }),
    );
    const finMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: sp.accentColor,
        transparent: true,
        opacity: 0.72,
        roughness: 0.4,
        side: THREE.DoubleSide,
      }),
    );

    const model = new THREE.Group();
    let sx = 0.28;
    let sy = 0.36;
    let sz = 0.92;
    switch (sp.bodyProfile) {
      case 'flat_deep':
        sx = 0.18;
        sy = 0.52;
        sz = 0.86;
        break;
      case 'flatfish':
        sx = 0.62;
        sy = 0.1;
        sz = 0.96;
        break;
      case 'ribbon':
        sx = 0.08;
        sy = 0.22;
        sz = 1.65;
        break;
      case 'squid':
        sx = 0.24;
        sy = 0.24;
        sz = 0.76;
        break;
      case 'rockfish':
        sx = 0.3;
        sy = 0.42;
        sz = 0.78;
        break;
      case 'torpedo':
      case 'giant_boss':
        sx = 0.34;
        sy = 0.4;
        sz = sp.bodyProfile === 'giant_boss' ? 1.25 : 1.05;
        break;
      default:
        break;
    }

    const body = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.5, 16, 12)), bodyMat);
    body.scale.set(sx, sy, sz);
    model.add(body);

    // 立体目玉（左右）
    if (sp.bodyProfile !== 'squid') {
      const eyeOffsetX = sx * 0.38;
      const eyeY = sp.bodyProfile === 'flatfish' ? sy * 0.48 : sy * 0.14;
      const eyeZ = sz * 0.3;
      for (const side of [-1, 1] as const) {
        const ew = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.048, 8, 8)), eyeWhiteMat);
        ew.position.set(side * eyeOffsetX, eyeY, eyeZ);
        const ep = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.028, 8, 8)), eyePupilMat);
        ep.position.set(side * (eyeOffsetX + 0.025), eyeY, eyeZ + 0.022);
        model.add(ew, ep);
      }
    }

    // 背びれ・胸びれ
    if (sp.bodyProfile !== 'squid') {
      const dorsal = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(sz * 0.45, sy * 0.46)), finMat);
      dorsal.rotation.y = Math.PI * 0.5;
      dorsal.position.set(0, sy * 0.58, -sz * 0.04);
      model.add(dorsal);
      for (const side of [-1, 1] as const) {
        const pec = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.24, 0.14)), finMat);
        pec.position.set(side * sx * 0.52, -sy * 0.08, sz * 0.1);
        pec.rotation.y = side * 0.65;
        model.add(pec);
      }
    } else {
      // アオリイカ触腕＆ヒレ
      for (let t = 0; t < 6; t += 1) {
        const a = (t / 6) * Math.PI * 2;
        const tent = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.028, 0.42, 6)), finMat);
        tent.rotation.x = -Math.PI * 0.5;
        tent.position.set(Math.cos(a) * 0.075, Math.sin(a) * 0.075, -sz * 0.64);
        model.add(tent);
      }
      const wing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.55, 0.48)), finMat);
      wing.rotation.x = Math.PI * 0.5;
      wing.position.set(0, 0, sz * 0.14);
      model.add(wing);
    }

    // 可動尾びれ
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -sz * 0.46);
    const tail = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(sp.bodyProfile === 'ribbon' ? 0.09 : sy * 0.58, 0.34, 4)),
      finMat,
    );
    tail.rotation.x = Math.PI * 0.5;
    tail.scale.set(0.18, 1, 1);
    tail.position.z = -0.16;
    tailPivot.add(tail);
    model.add(tailPivot);

    showcaseRoot.add(model);
    const entry = { model, tailPivot };
    showcaseCache.set(speciesId, entry);
    return entry;
  };

  let nightFactor = 0;
  let elapsedSec = 0;
  let thrashSplashAccum = 0;

  return {
    group,
    setNightFactor: (factor: number) => {
      nightFactor = Math.max(0, Math.min(1, factor));
      shopSignMat.emissiveIntensity = 0.12 + nightFactor * 0.85;
      bbqSignMat.emissiveIntensity = 0.12 + nightFactor * 0.85;
      charcoalMat.emissiveIntensity = 0.85 + nightFactor * 1.45;
    },
    syncFishingVisuals: (
      dt: number,
      oceanTimeSec: number,
      sim: FishingSimState,
      nabura: NaburaState,
      playerPos: THREE.Vector3,
      playerYaw: number,
      cameraQuat?: THREE.Quaternion,
    ) => {
      const safeDt = Math.max(0, Math.min(0.05, dt));
      elapsedSec += safeDt;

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

      // 釣り竿・糸・ウキ・ターゲットリング更新
      if (sim.active) {
        applyRodVisual(sim.rodId);
        rodRoot.visible = sim.phase !== 'caught_reveal';
        const rx = Math.cos(playerYaw);
        const rz = -Math.sin(playerYaw);
        const fx = Math.sin(playerYaw);
        const fz = Math.cos(playerYaw);
        rodRoot.position.set(
          playerPos.x + rx * 0.28 + fx * 0.34,
          playerPos.y + 1.06,
          playerPos.z + rz * 0.28 + fz * 0.34,
        );
        const chargePitch = sim.isChargingCast ? -0.35 - sim.castPower01 * 0.55 : -0.38;
        const fightPitch = sim.phase === 'fighting' ? -0.58 - (sim.lineTension / 100) * 0.3 : chargePitch;
        rodRoot.rotation.order = 'YXZ';
        rodRoot.rotation.set(fightPitch, playerYaw, 0);

        const bendFactor =
          sim.phase === 'fighting'
            ? 0.08 + (sim.lineTension / 100) * 0.25 + (sim.isThrashing ? Math.sin(elapsedSec * 36) * 0.045 : 0)
            : sim.phase === 'bite'
              ? 0.14 + Math.sin(elapsedSec * 24) * 0.03
              : sim.phase === 'nibble'
                ? 0.04
                : 0.015;
        for (let i = 0; i < rodSegments.length; i += 1) {
          rodSegments[i].rotation.x = bendFactor * (0.55 + i * 0.2);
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

        // ウキ＆釣り糸
        const showLineAndBobber =
          sim.phase === 'casting' ||
          sim.phase === 'waiting' ||
          sim.phase === 'nibble' ||
          sim.phase === 'bite' ||
          sim.phase === 'fighting';
        bobberGroup.visible = showLineAndBobber;
        fishingLine.visible = showLineAndBobber;
        if (showLineAndBobber) {
          bobberGroup.position.set(sim.bobberX, sim.bobberY, sim.bobberZ);
          rodTipAnchor.getWorldPosition(_tipWorld);
          _invGroup.copy(group.matrixWorld).invert();
          _tipWorld.applyMatrix4(_invGroup);
          _tmpVec.set(sim.bobberX, sim.bobberY, sim.bobberZ).applyMatrix4(_invGroup);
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
        }

        // お披露目中の 3D 魚/珍品 回転＆尾びれアニメーション
        if (showcaseRoot.visible && activeShowcaseId) {
          showcaseElapsedSec += safeDt;
          showcaseRoot.position.set(
            playerPos.x + fx * 1.45,
            playerPos.y + 1.42 + Math.sin(showcaseElapsedSec * 2.6) * 0.06,
            playerPos.z + fz * 1.45,
          );
          showcaseRoot.rotation.y = playerYaw + Math.PI * 0.35 + showcaseElapsedSec * 0.85;
          const cached = showcaseCache.get(activeShowcaseId);
          if (cached?.tailPivot) {
            cached.tailPivot.rotation.y = Math.sin(showcaseElapsedSec * 11.5) * 0.36;
          }
        }
      } else {
        rodRoot.visible = false;
        fishingLine.visible = false;
        bobberGroup.visible = false;
        aimRing.visible = false;
        showcaseRoot.visible = false;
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
      const sizeScale = Math.max(0.75, Math.min(1.65, 0.85 + sizeCm / 135));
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
      void spotMarkers;
      group.removeFromParent();
    },
  };
}
