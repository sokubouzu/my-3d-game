import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from '../engine/loaders';
import { mergeSimpleGeometries } from './infraGeometry';
import {
  TAKESHIBA_WATER_Y,
  sampleTakeshibaOceanWaveOffset,
  type BaysideCruiseCourseId,
} from './takeshibaBaysideConfig';

export interface CruiseEventAudioHooks {
  readonly onDolphinSplash?: () => void;
  readonly onWhaleCall?: () => void;
  readonly onWhaleSplash?: () => void;
  readonly onFireworkLaunch?: () => void;
  readonly onFireworkBurst?: (intensity01: number) => void;
}

export interface CruiseFireworkFlashOut {
  x: number;
  y: number;
  z: number;
  readonly color: THREE.Color;
  intensity: number;
}

export interface TakeshibaCruiseEventsHandle {
  readonly group: THREE.Group;
  readonly ensureModelsLoaded: () => void;
  readonly update: (
    dt: number,
    oceanTimeSec: number,
    isCruising: boolean,
    courseId: BaysideCruiseCourseId | null,
    progress01: number,
    shipPos: THREE.Vector3,
    shipYaw: number,
    audioHooks?: CruiseEventAudioHooks,
  ) => void;
  readonly getFireworkFlash: (out: CruiseFireworkFlashOut) => boolean;
  readonly reset: () => void;
  readonly dispose: () => void;
}

const DOLPHIN_COUNT = 4;
const DOLPHIN_TARGET_LENGTH_M = 2.8;
// dolphin.glb の静止ジャンプ弧（尾が下・頭が上）を水平遊泳姿勢へ整える補正角 (+0.30 rad)
const DOLPHIN_REST_PITCH_LEVEL_RAD = 0.3;

const WHALE_TARGET_LENGTH_M = 20.0;

const SPRAY_PARTICLES = 380;
const WHALE_COLUMN_SLOTS = 8;
const RIPPLE_SLOTS = 12;

const FW_PARTICLE_SLOTS = 720;
const FW_BUCKET_COUNT = 7;
const FW_BUCKET_CAPACITY = 220;
const FW_HALO_POOL_SIZE = 8;

const _dummy = new THREE.Object3D();
const _boxScratch = new THREE.Box3();
const _sizeScratch = new THREE.Vector3();
const _centerScratch = new THREE.Vector3();
const _flashColorScratch = new THREE.Color();
const _quatScratch = new THREE.Quaternion();
const _velDirScratch = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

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
        for (const k of [
          'map',
          'normalMap',
          'roughnessMap',
          'metalnessMap',
          'emissiveMap',
          'aoMap',
        ]) {
          const val = rec[k];
          if (val instanceof THREE.Texture) {
            texs.add(val);
          }
        }
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  texs.forEach((t) => t.dispose());
}

/**
 * 読み込み済み海洋生物 GLB の安全マテリアル補正・transmission 無効化・濡れた皮膚 PBR 正規化。
 */
function sanitizeMarineMaterials(
  root: THREE.Object3D,
  kind: 'dolphin' | 'whale',
): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = false;
    node.receiveShadow = true;
    // スキンメッシュや高速ジャンプ中のカリング消失を防ぐ
    node.frustumCulled = false;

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
        pm.transparent = false;
        pm.opacity = 1;
        pm.depthWrite = true;
      }

      if (
        m instanceof THREE.MeshStandardMaterial ||
        m instanceof THREE.MeshPhysicalMaterial
      ) {
        m.envMapIntensity = 0.9;
        m.side = THREE.DoubleSide;
        if (kind === 'dolphin') {
          m.metalness = 0.08;
          m.roughness = 0.32;
          if (m.color.r < 0.05 && m.color.g < 0.05 && m.color.b < 0.05) {
            m.color.setRGB(0.45, 0.52, 0.6);
          }
        } else {
          // blue_whale.glb は ORM テクスチャ内蔵（roughnessMap G 平均 ≈ 0.435, metalnessMap B 平均 ≈ 0.018）
          m.metalness = Math.min(m.metalness, 0.14);
          m.roughness = m.roughnessMap ? 0.82 : 0.34;
          if (m.color.r < 0.05 && m.color.g < 0.05 && m.color.b < 0.05) {
            m.color.setRGB(0.28, 0.36, 0.48);
          }
        }
        m.needsUpdate = true;
      }
    }
  });
}

/**
 * Box3 実測から長軸を +Z（頭方向）、背中を +Y、中心を原点 (0,0,0) に揃え、
 * 指定の全長（m）へ自動スケール正規化する。
 */
function normalizeMarineGlb(
  rawScene: THREE.Object3D,
  targetLengthMeters: number,
  pitchLevelOffsetRad: number,
): THREE.Group {
  const wrapper = new THREE.Group();
  const orientGroup = new THREE.Group();
  orientGroup.add(rawScene);
  wrapper.add(orientGroup);

  wrapper.updateMatrixWorld(true);
  _boxScratch.setFromObject(wrapper);
  _boxScratch.getSize(_sizeScratch);

  if (_sizeScratch.x > _sizeScratch.z * 1.15) {
    orientGroup.rotation.y += Math.PI * 0.5;
  }
  if (pitchLevelOffsetRad !== 0) {
    orientGroup.rotation.x = pitchLevelOffsetRad;
  }

  wrapper.updateMatrixWorld(true);
  _boxScratch.setFromObject(wrapper);
  _boxScratch.getSize(_sizeScratch);

  const rawLength = Math.max(0.001, Math.max(_sizeScratch.z, _sizeScratch.x));
  const scaleFactor = targetLengthMeters / rawLength;
  orientGroup.scale.setScalar(scaleFactor);

  wrapper.updateMatrixWorld(true);
  _boxScratch.setFromObject(wrapper);
  _boxScratch.getCenter(_centerScratch);

  // ジャンプ弧のピッチ・ロール回転軸が胴体中心と一致するようセンタリング
  orientGroup.position.set(
    -_centerScratch.x,
    -_centerScratch.y,
    -_centerScratch.z,
  );
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function paintGeometryVertexColors(
  geo: THREE.BufferGeometry,
  colorFn: (x: number, y: number, z: number, out: THREE.Color) => void,
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  const pos = nonIdx.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIdx;
}

/**
 * 読込待機中・通信失敗時用の軽量フォールバック立体イルカ（+Z 頭・+Y 背中）。
 */
function createFallbackDolphinGeometry(): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -1.35),
    new THREE.Vector2(0.08, -1.05),
    new THREE.Vector2(0.15, -0.72),
    new THREE.Vector2(0.24, -0.32),
    new THREE.Vector2(0.31, 0.08),
    new THREE.Vector2(0.3, 0.42),
    new THREE.Vector2(0.25, 0.72),
    new THREE.Vector2(0.16, 0.94),
    new THREE.Vector2(0.09, 1.08),
    new THREE.Vector2(0.055, 1.24),
    new THREE.Vector2(0.01, 1.32),
  ];
  const body = new THREE.LatheGeometry(profile, 14);
  body.rotateX(Math.PI * 0.5);
  body.scale(0.88, 1.06, 1.0);
  body.computeVertexNormals();

  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0, 0);
  dorsalShape.quadraticCurveTo(0.18, 0.28, -0.08, 0.42);
  dorsalShape.quadraticCurveTo(-0.22, 0.24, -0.36, 0);
  dorsalShape.closePath();
  const dorsal = new THREE.ExtrudeGeometry(dorsalShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  dorsal.translate(0, 0, -0.025);
  dorsal.rotateY(Math.PI * 0.5);
  dorsal.translate(0, 0.25, 0.05);

  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.quadraticCurveTo(0.22, -0.06, 0.42, -0.26);
  finShape.quadraticCurveTo(0.24, -0.3, 0.02, -0.18);
  finShape.closePath();
  const makeFlipper = (side: -1 | 1): THREE.BufferGeometry => {
    const f = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 1,
    });
    f.translate(0, 0, -0.0175);
    f.rotateX(Math.PI * 0.42);
    if (side < 0) {
      f.scale(-1, 1, 1);
      f.computeVertexNormals();
    }
    f.translate(side * 0.2, -0.08, 0.34);
    return f;
  };

  const flukeShape = new THREE.Shape();
  flukeShape.moveTo(0, 0.06);
  flukeShape.quadraticCurveTo(0.26, -0.04, 0.44, -0.22);
  flukeShape.quadraticCurveTo(0.22, -0.24, 0.03, -0.11);
  flukeShape.lineTo(0, -0.15);
  flukeShape.lineTo(-0.03, -0.11);
  flukeShape.quadraticCurveTo(-0.22, -0.24, -0.44, -0.22);
  flukeShape.quadraticCurveTo(-0.26, -0.04, 0, 0.06);
  flukeShape.closePath();
  const fluke = new THREE.ExtrudeGeometry(flukeShape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  fluke.translate(0, 0, -0.02);
  fluke.rotateX(Math.PI * 0.5);
  fluke.translate(0, 0.0, -1.24);

  const merged = mergeSimpleGeometries(
    [body, dorsal, makeFlipper(1), makeFlipper(-1), fluke],
    true,
  );
  const dorsalCol = new THREE.Color(0x274d6d);
  const flankCol = new THREE.Color(0x5b86a6);
  const bellyCol = new THREE.Color(0xeef6fc);
  return paintGeometryVertexColors(merged, (_x, y, z, out) => {
    const t = Math.max(0, Math.min(1, (y + 0.22) / 0.46));
    if (t < 0.42) {
      out.copy(bellyCol).lerp(flankCol, t / 0.42);
    } else {
      out.copy(flankCol).lerp(dorsalCol, (t - 0.42) / 0.58);
    }
    if (z < -1.1 || y > 0.34) {
      out.lerp(dorsalCol, 0.55);
    }
  });
}

/**
 * 読込待機中・通信失敗時用の軽量フォールバック立体クジラ（+Z 頭・+Y 背中）。
 */
function createFallbackWhaleGeometry(): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.04, -8.8),
    new THREE.Vector2(0.45, -7.2),
    new THREE.Vector2(0.88, -5.0),
    new THREE.Vector2(1.42, -2.5),
    new THREE.Vector2(1.92, 0.2),
    new THREE.Vector2(2.02, 2.8),
    new THREE.Vector2(1.82, 5.1),
    new THREE.Vector2(1.38, 6.8),
    new THREE.Vector2(0.85, 8.0),
    new THREE.Vector2(0.18, 8.65),
  ];
  const body = new THREE.LatheGeometry(profile, 16);
  body.rotateX(Math.PI * 0.5);
  body.scale(1.06, 0.88, 1.0);
  body.computeVertexNormals();

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.45);
  tailShape.quadraticCurveTo(1.5, -0.1, 2.85, -1.35);
  tailShape.quadraticCurveTo(1.65, -1.7, 0.24, -0.68);
  tailShape.lineTo(0, -1.05);
  tailShape.lineTo(-0.24, -0.68);
  tailShape.quadraticCurveTo(-1.65, -1.7, -2.85, -1.35);
  tailShape.quadraticCurveTo(-1.5, -0.1, 0, 0.45);
  tailShape.closePath();
  const tail = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  tail.translate(0, 0, -0.12);
  tail.rotateX(Math.PI * 0.5);
  tail.translate(0, 0.05, -8.35);

  const merged = mergeSimpleGeometries([body, tail], true);
  const backCol = new THREE.Color(0x1b2b3e);
  const sideCol = new THREE.Color(0x334b63);
  const bellyCol = new THREE.Color(0xd2dde8);
  return paintGeometryVertexColors(merged, (_x, y, _z, out) => {
    const t = Math.max(0, Math.min(1, (y + 1.35) / 2.65));
    if (t < 0.36) {
      out.copy(bellyCol).lerp(sideCol, t / 0.36);
    } else {
      out.copy(sideCol).lerp(backCol, (t - 0.36) / 0.64);
    }
  });
}

function createFoamMistTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const base = ctx.createRadialGradient(h, h, 2, h, h, h - 2);
    base.addColorStop(0.0, 'rgba(255, 255, 255, 0.98)');
    base.addColorStop(0.36, 'rgba(246, 252, 255, 0.78)');
    base.addColorStop(0.7, 'rgba(226, 246, 255, 0.28)');
    base.addColorStop(1.0, 'rgba(215, 242, 255, 0.0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    // 柔らかい飛沫クラスタを重ねて自然な白泡シルエットにする
    let seed = 4173;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 9; i += 1) {
      const ang = (i / 9) * Math.PI * 2 + rand() * 0.5;
      const dist = 10 + rand() * 20;
      const cx = h + Math.cos(ang) * dist;
      const cy = h + Math.sin(ang) * dist;
      const r = 16 + rand() * 16;
      const puff = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      puff.addColorStop(0.0, 'rgba(255, 255, 255, 0.58)');
      puff.addColorStop(0.6, 'rgba(238, 250, 255, 0.24)');
      puff.addColorStop(1.0, 'rgba(226, 246, 255, 0.0)');
      ctx.fillStyle = puff;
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
  return tex;
}

/**
 * クジラ巨体着水・海面突破用の白い水柱テクスチャ（256x256）。
 * 下端（v=0, canvas下）に濃密な白泡ベース、上端（v=1, canvas上）へ立ち上がる飛沫ストリークを描く。
 */
function createWaterColumnTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // 縦方向の柔らかい白霧本体
    const bodyGrad = ctx.createLinearGradient(0, size, 0, 0);
    bodyGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
    bodyGrad.addColorStop(0.28, 'rgba(246, 252, 255, 0.86)');
    bodyGrad.addColorStop(0.65, 'rgba(235, 248, 255, 0.52)');
    bodyGrad.addColorStop(0.88, 'rgba(225, 245, 255, 0.16)');
    bodyGrad.addColorStop(1.0, 'rgba(220, 242, 255, 0.0)');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, size, size);

    // 勢いよく噴き上がる白い水筋ストリーク群
    let seed = 7331;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 24; i += 1) {
      const cx = size * (0.08 + rand() * 0.84);
      const halfW = 8 + rand() * 18;
      const topY = size * (0.04 + rand() * 0.34);
      const streak = ctx.createLinearGradient(cx, size, cx, topY);
      streak.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
      streak.addColorStop(0.55, 'rgba(248, 253, 255, 0.65)');
      streak.addColorStop(1.0, 'rgba(232, 248, 255, 0.0)');
      ctx.fillStyle = streak;
      ctx.beginPath();
      ctx.moveTo(cx - halfW, size);
      ctx.quadraticCurveTo(cx - halfW * 0.4, (size + topY) * 0.5, cx, topY);
      ctx.quadraticCurveTo(cx + halfW * 0.4, (size + topY) * 0.5, cx + halfW, size);
      ctx.closePath();
      ctx.fill();
    }

    // 根元の泡クラウドを強調
    for (let i = 0; i < 12; i += 1) {
      const cx = (i / 11) * size;
      const cy = size - 18 - rand() * 34;
      const r = 28 + rand() * 24;
      const puff = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      puff.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
      puff.addColorStop(0.6, 'rgba(242, 250, 255, 0.42)');
      puff.addColorStop(1.0, 'rgba(235, 248, 255, 0.0)');
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 左右と下端の境界を滑らかにマスク
    ctx.globalCompositeOperation = 'destination-in';
    const horizMask = ctx.createLinearGradient(0, 0, size, 0);
    horizMask.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    horizMask.addColorStop(0.16, 'rgba(255,255,255,0.95)');
    horizMask.addColorStop(0.5, 'rgba(255,255,255,1.0)');
    horizMask.addColorStop(0.84, 'rgba(255,255,255,0.95)');
    horizMask.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = horizMask;
    ctx.fillRect(0, 0, size, size);

    const botMask = ctx.createLinearGradient(0, size, 0, size * 0.88);
    botMask.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    botMask.addColorStop(0.35, 'rgba(255,255,255,0.9)');
    botMask.addColorStop(1.0, 'rgba(255,255,255,1.0)');
    ctx.fillStyle = botMask;
    ctx.fillRect(0, size * 0.88, size, size * 0.12);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createFireworkGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 0, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.94)');
    grad.addColorStop(0.46, 'rgba(255, 255, 255, 0.52)');
    grad.addColorStop(0.74, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createRippleRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, h * 0.24, h, h, h - 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.32, 'rgba(240,250,255,0.34)');
    grad.addColorStop(0.44, 'rgba(255,255,255,0.88)');
    grad.addColorStop(0.56, 'rgba(232,248,255,0.22)');
    grad.addColorStop(0.72, 'rgba(242,251,255,0.44)');
    grad.addColorStop(0.82, 'rgba(255,255,255,0.96)');
    grad.addColorStop(0.92, 'rgba(220,244,255,0.34)');
    grad.addColorStop(1.0, 'rgba(220,244,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * どの水平・見上げ角度からも確実に立体視認できる 3 面直交クロスカード（XY / YZ / XZ）。
 * カスタム GLSL ビルボードや Sprite 依存を排除し、iPad WebGL2 で 100% 安定描画する。
 */
function createCrossedCardGeometry(): THREE.BufferGeometry {
  const pXY = new THREE.PlaneGeometry(1, 1);
  const pYZ = new THREE.PlaneGeometry(1, 1);
  pYZ.rotateY(Math.PI * 0.5);
  const pXZ = new THREE.PlaneGeometry(1, 1);
  pXZ.rotateX(Math.PI * 0.5);
  return mergeSimpleGeometries([pXY, pYZ, pXZ], true);
}

/**
 * クジラ水柱用：底面が Y=0・頂点が Y=1 の円錐スカート＋2枚直交縦プルームカード統合ジオメトリ。
 */
function createWaterColumnGeometry(): THREE.BufferGeometry {
  const cone = new THREE.CylinderGeometry(0.46, 0.22, 1.0, 14, 2, true);
  cone.translate(0, 0.5, 0);
  const cardA = new THREE.PlaneGeometry(1.0, 1.0);
  cardA.translate(0, 0.5, 0);
  const cardB = new THREE.PlaneGeometry(1.0, 1.0);
  cardB.rotateY(Math.PI * 0.5);
  cardB.translate(0, 0.5, 0);
  return mergeSimpleGeometries([cone, cardA, cardB], true);
}

interface DolphinLaneSpec {
  readonly sideOffsetM: number;
  readonly forwardOffsetM: number;
  readonly phaseOffset: number;
  readonly freq: number;
  readonly jumpHeightM: number;
  readonly scale: number;
}

// 船の左右前方で交互にジャンプし、デッキ目線・全体ビュー双方で見やすい配置
const DOLPHIN_LANES: readonly DolphinLaneSpec[] = [
  { sideOffsetM: 9.2, forwardOffsetM: 18.5, phaseOffset: 0.0, freq: 2.35, jumpHeightM: 2.45, scale: 1.06 },
  { sideOffsetM: 13.6, forwardOffsetM: 14.2, phaseOffset: 1.7, freq: 2.15, jumpHeightM: 2.15, scale: 0.96 },
  { sideOffsetM: -9.4, forwardOffsetM: 17.0, phaseOffset: 3.15, freq: 2.42, jumpHeightM: 2.55, scale: 1.03 },
  { sideOffsetM: -13.8, forwardOffsetM: 22.0, phaseOffset: 4.6, freq: 2.22, jumpHeightM: 2.2, scale: 0.93 },
];

interface WhaleJumpSpec {
  readonly uStart: number;
  readonly uEnd: number;
  readonly windupEnd: number;
  readonly landStart: number;
  readonly baseSubmergedY: number;
  readonly peakHeightM: number;
  readonly rollAmp: number;
  readonly centerColHeightM: number;
  readonly centerColWidthM: number;
  readonly ringRadiusM: number;
  readonly landingSprayCount: number;
  readonly hasSpoutCall: boolean;
}

// 全3回ジャンプそれぞれに飛び出し・空中滴り・豪快着水（10〜16m水柱＋半径14〜22m波紋）を完全保証
const WHALE_JUMPS: readonly WhaleJumpSpec[] = [
  {
    uStart: 0.0,
    uEnd: 0.31,
    windupEnd: 0.16,
    landStart: 0.76,
    baseSubmergedY: -4.2,
    peakHeightM: 7.8,
    rollAmp: 0.28,
    centerColHeightM: 12.5,
    centerColWidthM: 9.5,
    ringRadiusM: 18.5,
    landingSprayCount: 72,
    hasSpoutCall: true,
  },
  {
    uStart: 0.31,
    uEnd: 0.68,
    windupEnd: 0.16,
    landStart: 0.78,
    baseSubmergedY: -4.8,
    peakHeightM: 11.6,
    rollAmp: 0.48,
    centerColHeightM: 15.8,
    centerColWidthM: 12.5,
    ringRadiusM: 22.0,
    landingSprayCount: 96,
    hasSpoutCall: false,
  },
  {
    uStart: 0.68,
    uEnd: 1.0,
    windupEnd: 0.14,
    landStart: 0.74,
    baseSubmergedY: -4.4,
    peakHeightM: 8.8,
    rollAmp: -0.38,
    centerColHeightM: 14.2,
    centerColWidthM: 11.2,
    ringRadiusM: 20.5,
    landingSprayCount: 84,
    hasSpoutCall: false,
  },
];

// 7 色別共有 MeshBasicMaterial バケット（Points / instanceColor / ShaderMaterial 完全廃止）
const FW_BUCKET_COLORS: readonly number[] = [
  0xff2a55, // 0: Crimson Red
  0xffd23f, // 1: Rich Gold
  0x22f59e, // 2: Emerald Green
  0x22e8ff, // 3: Electric Cyan
  0xff4dff, // 4: Neon Magenta
  0xff7a29, // 5: Bright Orange
  0xfff9e6, // 6: Brilliant Warm White
];

type FireworkStyle = 'chrysanthemum' | 'willow' | 'double_ring';

interface FireworkShellSchedule {
  readonly launchProgress01: number;
  readonly fwdDistM: number;
  readonly sideOffsetM: number;
  /** 海面（TAKESHIBA_WATER_Y）からの破裂高度 (m) */
  readonly burstHeightAboveWaterM: number;
  readonly bucketA: number;
  readonly bucketB: number;
  /** 目標半径 (m) -> 直径 24..36m */
  readonly radius: number;
  readonly starCount: number;
  readonly style: FireworkStyle;
}

// 発射瞬間に船の進行方向正面〜やや斜め上（距離 65..102m, 高度 24..44m）へロック。
// 吊り橋・夜景ビルの手前〜真上に入り、デッキ／全体ビュー双方で視界上半分に大きく鮮やかに収まる。
const FIREWORK_SCHEDULE: readonly FireworkShellSchedule[] = [
  { launchProgress01: 0.34, fwdDistM: 76, sideOffsetM: -12, burstHeightAboveWaterM: 25, bucketA: 1, bucketB: 6, radius: 13.0, starCount: 64, style: 'chrysanthemum' },
  { launchProgress01: 0.375, fwdDistM: 84, sideOffsetM: 14, burstHeightAboveWaterM: 30, bucketA: 0, bucketB: 1, radius: 14.5, starCount: 72, style: 'double_ring' },
  { launchProgress01: 0.41, fwdDistM: 72, sideOffsetM: 0, burstHeightAboveWaterM: 27, bucketA: 3, bucketB: 6, radius: 13.5, starCount: 66, style: 'chrysanthemum' },
  { launchProgress01: 0.445, fwdDistM: 92, sideOffsetM: 18, burstHeightAboveWaterM: 36, bucketA: 4, bucketB: 6, radius: 15.0, starCount: 74, style: 'double_ring' },
  { launchProgress01: 0.48, fwdDistM: 80, sideOffsetM: -16, burstHeightAboveWaterM: 31, bucketA: 2, bucketB: 1, radius: 14.0, starCount: 68, style: 'chrysanthemum' },
  { launchProgress01: 0.515, fwdDistM: 88, sideOffsetM: 10, burstHeightAboveWaterM: 34, bucketA: 1, bucketB: 5, radius: 15.5, starCount: 64, style: 'willow' },
  { launchProgress01: 0.55, fwdDistM: 78, sideOffsetM: -8, burstHeightAboveWaterM: 29, bucketA: 5, bucketB: 1, radius: 14.0, starCount: 68, style: 'chrysanthemum' },
  { launchProgress01: 0.585, fwdDistM: 96, sideOffsetM: 20, burstHeightAboveWaterM: 39, bucketA: 3, bucketB: 4, radius: 16.0, starCount: 78, style: 'double_ring' },
  { launchProgress01: 0.62, fwdDistM: 82, sideOffsetM: -14, burstHeightAboveWaterM: 33, bucketA: 0, bucketB: 6, radius: 14.5, starCount: 68, style: 'chrysanthemum' },
  { launchProgress01: 0.655, fwdDistM: 90, sideOffsetM: 12, burstHeightAboveWaterM: 38, bucketA: 2, bucketB: 3, radius: 15.0, starCount: 76, style: 'double_ring' },
  { launchProgress01: 0.69, fwdDistM: 86, sideOffsetM: -18, burstHeightAboveWaterM: 35, bucketA: 1, bucketB: 6, radius: 16.0, starCount: 66, style: 'willow' },
  { launchProgress01: 0.725, fwdDistM: 74, sideOffsetM: 6, burstHeightAboveWaterM: 28, bucketA: 4, bucketB: 1, radius: 13.8, starCount: 68, style: 'chrysanthemum' },
  { launchProgress01: 0.76, fwdDistM: 94, sideOffsetM: -12, burstHeightAboveWaterM: 40, bucketA: 0, bucketB: 5, radius: 16.5, starCount: 80, style: 'double_ring' },
  // フィナーレ3連発（同時開花）
  { launchProgress01: 0.79, fwdDistM: 98, sideOffsetM: -20, burstHeightAboveWaterM: 38, bucketA: 0, bucketB: 1, radius: 16.5, starCount: 76, style: 'double_ring' },
  { launchProgress01: 0.805, fwdDistM: 100, sideOffsetM: 18, burstHeightAboveWaterM: 42, bucketA: 3, bucketB: 6, radius: 17.0, starCount: 76, style: 'chrysanthemum' },
  { launchProgress01: 0.82, fwdDistM: 96, sideOffsetM: 0, burstHeightAboveWaterM: 44, bucketA: 1, bucketB: 6, radius: 17.5, starCount: 68, style: 'willow' },
];

/**
 * PHASE 6-BAYSIDE-OCEAN1 / FIX-OCEAN1-POLISH / FIX-OCEAN1-POLISH2:
 * 2大イベントクルーズ（本物GLBイルカ＆アニメ付きシロナガスクジラ毎ジャンプ大水柱／
 * iPad WebGL2 完全保証の視界正面大輪花火）専用3D演出システム。
 * - カスタム GLSL / Points / instanceColor を全廃し、共有 MeshBasicMaterial の
 *   InstancedMesh ＋ プール済み Sprite/Mesh（fog: false, toneMapped: false, depthWrite: false,
 *   frustumCulled = false, castShadow = false）で 100% 堅牢描画。
 */
export function createTakeshibaCruiseEvents(
  parent: THREE.Object3D,
): TakeshibaCruiseEventsHandle {
  const group = new THREE.Group();
  group.name = 'TakeshibaCruiseEventsRoot';
  group.visible = false;
  parent.add(group);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const loadedGlbTrees: THREE.Object3D[] = [];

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

  // =========================================================================
  // 1. イルカの群れ（本物 dolphin.glb 4体共有クローン ＋ 読込中フォールバック）
  // =========================================================================
  const fallbackDolphinGeo = trackGeo(createFallbackDolphinGeometry());
  const fallbackDolphinMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.08,
      envMapIntensity: 0.9,
    }),
  );
  const dolphinFallbackInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(fallbackDolphinGeo, fallbackDolphinMat, DOLPHIN_COUNT);
  dolphinFallbackInst.name = 'CruiseDolphinPodFallbackInst';
  dolphinFallbackInst.castShadow = false;
  dolphinFallbackInst.receiveShadow = false;
  dolphinFallbackInst.frustumCulled = false;
  dolphinFallbackInst.visible = false;
  group.add(dolphinFallbackInst);

  const dolphinGlbPodGroup = new THREE.Group();
  dolphinGlbPodGroup.name = 'CruiseDolphinPodGlbGroup';
  dolphinGlbPodGroup.visible = false;
  group.add(dolphinGlbPodGroup);
  const dolphinGlbNodes: THREE.Group[] = [];
  let dolphinGlbLoaded = false;

  const dolphinPrevAboveWater = new Uint8Array(DOLPHIN_COUNT);

  // =========================================================================
  // 2. 巨大シロナガスクジラ（本物 blue_whale.glb + Swimming アニメ ＋ フォールバック）
  // =========================================================================
  const fallbackWhaleGeo = trackGeo(createFallbackWhaleGeometry());
  const fallbackWhaleMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.08,
      envMapIntensity: 0.88,
    }),
  );
  const whaleFallbackMesh = new THREE.Mesh(fallbackWhaleGeo, fallbackWhaleMat);
  whaleFallbackMesh.name = 'CruiseWhaleFallback';
  whaleFallbackMesh.castShadow = false;
  whaleFallbackMesh.receiveShadow = false;
  whaleFallbackMesh.frustumCulled = false;
  whaleFallbackMesh.visible = false;
  group.add(whaleFallbackMesh);

  let whaleGlbRoot: THREE.Group | null = null;
  let whaleMixer: THREE.AnimationMixer | null = null;
  let whaleGlbLoaded = false;

  let whaleCall1Fired = false;
  const whaleJumpTakeoffFired = new Uint8Array(WHALE_JUMPS.length);
  const whaleJumpLandingFired = new Uint8Array(WHALE_JUMPS.length);
  let whaleSpoutAccum = 0;
  let whaleDripAccum = 0;

  // GLB 遅延ロード
  let modelsLoadStarted = false;
  let isDisposed = false;

  const ensureModelsLoaded = (): void => {
    if (modelsLoadStarted || isDisposed) return;
    modelsLoadStarted = true;

    const loader = getGltfLoader();

    // イルカ GLB（KHR_materials_pbrSpecularGlossiness 互換プラグイン経由）
    loader.load(
      resolvePublicAssetUrl('assets/bayside/dolphin.glb'),
      (gltf) => {
        if (isDisposed) {
          disposeObjectTree(gltf.scene);
          return;
        }
        sanitizeMarineMaterials(gltf.scene, 'dolphin');
        const normalizedMaster = normalizeMarineGlb(
          gltf.scene,
          DOLPHIN_TARGET_LENGTH_M,
          DOLPHIN_REST_PITCH_LEVEL_RAD,
        );
        loadedGlbTrees.push(normalizedMaster);
        for (let i = 0; i < DOLPHIN_COUNT; i += 1) {
          const clone =
            i === 0 ? normalizedMaster : normalizedMaster.clone(true);
          clone.name = `CruiseDolphinGlb_${i}`;
          clone.rotation.order = 'YXZ';
          dolphinGlbPodGroup.add(clone);
          dolphinGlbNodes.push(clone);
        }
        dolphinGlbLoaded = true;
        dolphinFallbackInst.visible = false;
      },
      undefined,
      (err) => {
        console.warn('[TakeshibaCruiseEvents] dolphin.glb load failed, keeping fallback:', err);
      },
    );

    // シロナガスクジラ GLB（24ジョイント スキン + Swimming 4.125s クリップ）
    loader.load(
      resolvePublicAssetUrl('assets/bayside/blue_whale.glb'),
      (gltf) => {
        if (isDisposed) {
          disposeObjectTree(gltf.scene);
          return;
        }
        const cloned = SkeletonUtils.clone(gltf.scene);
        sanitizeMarineMaterials(cloned, 'whale');
        const normalized = normalizeMarineGlb(
          cloned,
          WHALE_TARGET_LENGTH_M,
          0.0,
        );
        normalized.name = 'CruiseBlueWhaleGlb';
        normalized.rotation.order = 'YXZ';
        normalized.visible = false;
        group.add(normalized);
        loadedGlbTrees.push(normalized);
        whaleGlbRoot = normalized;

        if (gltf.animations && gltf.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(cloned);
          const swimClip =
            gltf.animations.find((c) => c.name.toLowerCase().includes('swim')) ??
            gltf.animations[0];
          const action = mixer.clipAction(swimClip);
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.timeScale = 1.05;
          action.play();
          whaleMixer = mixer;
        }

        whaleGlbLoaded = true;
        whaleFallbackMesh.visible = false;
      },
      undefined,
      (err) => {
        console.warn('[TakeshibaCruiseEvents] blue_whale.glb load failed, keeping fallback:', err);
      },
    );
  };

  // =========================================================================
  // 3. 水しぶき・クジラ潮吹き・空中滴り（1 DC InstancedMesh 純白 MeshBasicMaterial）
  // =========================================================================
  const crossedCardGeo = trackGeo(createCrossedCardGeometry());
  const sprayTex = trackTex(createFoamMistTexture());
  const sprayMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf8fdff,
      map: sprayTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const sprayInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >(crossedCardGeo, sprayMat, SPRAY_PARTICLES);
  sprayInst.name = 'CruiseMarineSprayInst';
  sprayInst.count = 0;
  sprayInst.castShadow = false;
  sprayInst.receiveShadow = false;
  sprayInst.frustumCulled = false;
  sprayInst.renderOrder = 14;
  sprayInst.visible = false;
  group.add(sprayInst);

  const sprayX = new Float32Array(SPRAY_PARTICLES);
  const sprayY = new Float32Array(SPRAY_PARTICLES);
  const sprayZ = new Float32Array(SPRAY_PARTICLES);
  const sprayVx = new Float32Array(SPRAY_PARTICLES);
  const sprayVy = new Float32Array(SPRAY_PARTICLES);
  const sprayVz = new Float32Array(SPRAY_PARTICLES);
  const sprayAge = new Float32Array(SPRAY_PARTICLES);
  const sprayLife = new Float32Array(SPRAY_PARTICLES);
  const sprayStartSize = new Float32Array(SPRAY_PARTICLES);
  const sprayEndSize = new Float32Array(SPRAY_PARTICLES);
  const sprayGravity = new Float32Array(SPRAY_PARTICLES);
  for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
    sprayAge[i] = 99;
    sprayLife[i] = 1;
  }
  let sprayCursor = 0;

  const spawnSpray = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    lifeSec: number,
    startSize: number,
    endSize: number,
    gravity = 9.8,
  ): void => {
    const idx = sprayCursor;
    sprayCursor = (sprayCursor + 1) % SPRAY_PARTICLES;
    sprayX[idx] = x;
    sprayY[idx] = y;
    sprayZ[idx] = z;
    sprayVx[idx] = vx;
    sprayVy[idx] = vy;
    sprayVz[idx] = vz;
    sprayAge[idx] = 0;
    sprayLife[idx] = lifeSec;
    sprayStartSize[idx] = startSize;
    sprayEndSize[idx] = endSize;
    sprayGravity[idx] = gravity;
  };

  // =========================================================================
  // 3B. クジラ専用 10〜16m 豪快水柱プール（プール共有ジオメトリ・個別透明度減衰）
  // =========================================================================
  const waterColumnGeo = trackGeo(createWaterColumnGeometry());
  const waterColumnTex = trackTex(createWaterColumnTexture());

  interface WaterColumnSlot {
    readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    readonly mat: THREE.MeshBasicMaterial;
    x: number;
    z: number;
    yaw: number;
    age: number;
    life: number;
    maxWidth: number;
    maxHeight: number;
    baseOpacity: number;
  }
  const waterColumns: WaterColumnSlot[] = [];
  for (let i = 0; i < WHALE_COLUMN_SLOTS; i += 1) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: waterColumnTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(waterColumnGeo, mat);
    mesh.name = `CruiseWhaleWaterColumn_${i}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 15;
    mesh.visible = false;
    group.add(mesh);
    waterColumns.push({
      mesh,
      mat,
      x: 0,
      z: 0,
      yaw: 0,
      age: 99,
      life: 1,
      maxWidth: 1,
      maxHeight: 1,
      baseOpacity: 0.92,
    });
  }
  let waterColumnCursor = 0;

  const spawnWaterColumn = (
    x: number,
    z: number,
    maxWidth: number,
    maxHeight: number,
    lifeSec: number,
    yaw = 0,
    baseOpacity = 0.92,
  ): void => {
    const slot = waterColumns[waterColumnCursor];
    waterColumnCursor = (waterColumnCursor + 1) % WHALE_COLUMN_SLOTS;
    slot.x = x;
    slot.z = z;
    slot.yaw = yaw;
    slot.age = 0;
    slot.life = lifeSec;
    slot.maxWidth = maxWidth;
    slot.maxHeight = maxHeight;
    slot.baseOpacity = baseOpacity;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, TAKESHIBA_WATER_Y + 0.05, z);
    slot.mesh.rotation.set(0, yaw, 0);
    slot.mesh.scale.set(maxWidth * 0.55, 0.4, maxWidth * 0.55);
    slot.mat.opacity = baseOpacity * 0.65;
  };

  // =========================================================================
  // 4. 水面波紋リングプール（半径 14〜22m 拡大＋滑らかな真アルファ減衰）
  // =========================================================================
  const ripplePlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  ripplePlaneGeo.rotateX(-Math.PI * 0.5);
  const rippleTex = trackTex(createRippleRingTexture());

  interface RippleSlot {
    readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    readonly mat: THREE.MeshBasicMaterial;
    x: number;
    z: number;
    age: number;
    life: number;
    maxDiam: number;
    baseOpacity: number;
  }
  const ripples: RippleSlot[] = [];
  for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf5fbff,
        map: rippleTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(ripplePlaneGeo, mat);
    mesh.name = `CruiseWaterRipple_${i}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 12;
    mesh.visible = false;
    group.add(mesh);
    ripples.push({
      mesh,
      mat,
      x: 0,
      z: 0,
      age: 99,
      life: 1,
      maxDiam: 1,
      baseOpacity: 0.88,
    });
  }
  let rippleCursor = 0;

  const spawnRipple = (
    x: number,
    z: number,
    maxDiam: number,
    lifeSec: number,
    baseOpacity = 0.88,
  ): void => {
    const slot = ripples[rippleCursor];
    rippleCursor = (rippleCursor + 1) % RIPPLE_SLOTS;
    slot.x = x;
    slot.z = z;
    slot.age = 0;
    slot.life = lifeSec;
    slot.maxDiam = maxDiam;
    slot.baseOpacity = baseOpacity;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, TAKESHIBA_WATER_Y + 0.14, z);
    slot.mesh.scale.set(2.0, 1.0, 2.0);
    slot.mat.opacity = baseOpacity;
  };

  // クジラ着水（毎回）の 3 段階・最大迫力スプラッシュ統合ヘルパー
  const triggerWhaleLandingSplash = (
    wx: number,
    wz: number,
    waveY: number,
    wSin: number,
    wCos: number,
    whaleYaw: number,
    spec: WhaleJumpSpec,
    audioHooks?: CruiseEventAudioHooks,
  ): void => {
    audioHooks?.onWhaleSplash?.();

    // ① 高さ 10〜16m 級の 3 層白い水柱（中央メイン＋頭部側＋尾側）
    spawnWaterColumn(
      wx,
      wz,
      spec.centerColWidthM,
      spec.centerColHeightM,
      2.45,
      whaleYaw,
      0.94,
    );
    spawnWaterColumn(
      wx + wSin * 5.6,
      wz + wCos * 5.6,
      spec.centerColWidthM * 0.74,
      spec.centerColHeightM * 0.78,
      2.15,
      whaleYaw + 0.6,
      0.86,
    );
    spawnWaterColumn(
      wx - wSin * 5.6,
      wz - wCos * 5.6,
      spec.centerColWidthM * 0.7,
      spec.centerColHeightM * 0.74,
      2.05,
      whaleYaw - 0.5,
      0.84,
    );

    // ② 半径 14〜22m（直径 28〜44m）へ広がる 3 重の白い波紋リング
    const maxDiam = spec.ringRadiusM * 2.0;
    spawnRipple(wx, wz, maxDiam * 0.74, 3.1, 0.92);
    spawnRipple(wx, wz, maxDiam * 0.88, 3.65, 0.84);
    spawnRipple(wx + wSin * 1.4, wz + wCos * 1.4, maxDiam, 4.15, 0.76);

    // ③ 四方へ豪快に吹き飛ぶ多数の純白飛沫パーティクル
    const count = spec.landingSprayCount;
    for (let s = 0; s < count; s += 1) {
      const ang = (s / count) * Math.PI * 2 + (s % 3) * 0.14;
      const bodyOffset = ((s % 9) - 4) * 1.85;
      const rad = 2.0 + (s % 5) * 1.15;
      const spd = 3.6 + ((s * 29) % 13) * 0.68;
      spawnSpray(
        wx + wSin * bodyOffset + Math.cos(ang) * rad,
        waveY + 0.45 + (s % 4) * 0.45,
        wz + wCos * bodyOffset + Math.sin(ang) * rad,
        Math.cos(ang) * spd,
        8.6 + ((s * 17) % 11) * 0.98,
        Math.sin(ang) * spd,
        1.55 + ((s * 13) % 7) * 0.16,
        2.5 + (s % 3) * 0.55,
        5.8 + (s % 4) * 0.72,
        8.9,
      );
    }
  };

  // =========================================================================
  // 5. 東京湾 打ち上げ花火（7色別 InstancedMesh ＋ 8基プール Sprite ブルーム）
  //    - fog: false / toneMapped: false / depthWrite: false / frustumCulled = false
  //    - Points / instanceColor / カスタム ShaderMaterial 不使用で iPad WebGL2 100% 保証
  // =========================================================================
  const fwTex = trackTex(createFireworkGlowTexture());
  const fwBucketMeshes: Array<
    THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  > = [];
  for (let b = 0; b < FW_BUCKET_COUNT; b += 1) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: FW_BUCKET_COLORS[b],
        map: fwTex,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    const inst = new THREE.InstancedMesh<
      THREE.BufferGeometry,
      THREE.MeshBasicMaterial
    >(crossedCardGeo, mat, FW_BUCKET_CAPACITY);
    inst.name = `CruiseFireworkBucket_${b}`;
    inst.count = 0;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    inst.renderOrder = 22;
    inst.visible = false;
    group.add(inst);
    fwBucketMeshes.push(inst);
  }
  const fwBucketCounts = new Int32Array(FW_BUCKET_COUNT);

  interface FireworkHaloSlot {
    readonly sprite: THREE.Sprite;
    readonly mat: THREE.SpriteMaterial;
    age: number;
    life: number;
    startScale: number;
    endScale: number;
  }
  const fwHalos: FireworkHaloSlot[] = [];
  for (let i = 0; i < FW_HALO_POOL_SIZE; i += 1) {
    const mat = trackMat(
      new THREE.SpriteMaterial({
        map: fwTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.name = `CruiseFireworkHaloSprite_${i}`;
    sprite.castShadow = false;
    sprite.receiveShadow = false;
    sprite.frustumCulled = false;
    sprite.renderOrder = 21;
    sprite.visible = false;
    group.add(sprite);
    fwHalos.push({
      sprite,
      mat,
      age: 99,
      life: 1,
      startScale: 10,
      endScale: 32,
    });
  }
  let fwHaloCursor = 0;

  const spawnFireworkHalo = (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    radius: number,
  ): void => {
    const slot = fwHalos[fwHaloCursor];
    fwHaloCursor = (fwHaloCursor + 1) % FW_HALO_POOL_SIZE;
    slot.age = 0;
    slot.life = 0.65;
    slot.startScale = radius * 0.9;
    slot.endScale = radius * 2.25;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.92;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.set(slot.startScale, slot.startScale, 1);
    slot.sprite.visible = true;
  };

  const fwX = new Float32Array(FW_PARTICLE_SLOTS);
  const fwY = new Float32Array(FW_PARTICLE_SLOTS);
  const fwZ = new Float32Array(FW_PARTICLE_SLOTS);
  const fwVx = new Float32Array(FW_PARTICLE_SLOTS);
  const fwVy = new Float32Array(FW_PARTICLE_SLOTS);
  const fwVz = new Float32Array(FW_PARTICLE_SLOTS);
  const fwAge = new Float32Array(FW_PARTICLE_SLOTS);
  const fwLife = new Float32Array(FW_PARTICLE_SLOTS);
  const fwBaseWidth = new Float32Array(FW_PARTICLE_SLOTS);
  const fwBaseLength = new Float32Array(FW_PARTICLE_SLOTS);
  const fwGravity = new Float32Array(FW_PARTICLE_SLOTS);
  const fwDragRate = new Float32Array(FW_PARTICLE_SLOTS);
  const fwBucket = new Uint8Array(FW_PARTICLE_SLOTS);
  const fwIsHead = new Uint8Array(FW_PARTICLE_SLOTS);
  for (let i = 0; i < FW_PARTICLE_SLOTS; i += 1) {
    fwAge[i] = 99;
    fwLife[i] = 1;
  }
  let fwCursor = 0;

  const fwLight = new THREE.PointLight(0xffcc66, 0, 260, 1.2);
  fwLight.castShadow = false;
  fwLight.visible = false;
  group.add(fwLight);

  interface ActiveShell {
    scheduleIndex: number;
    state: 'idle' | 'rising' | 'burst';
    timer: number;
    trailAccum: number;
    launchX: number;
    launchZ: number;
  }
  const shells: ActiveShell[] = FIREWORK_SCHEDULE.map((_, idx) => ({
    scheduleIndex: idx,
    state: 'idle',
    timer: 0,
    trailAccum: 0,
    launchX: 0,
    launchZ: -120,
  }));

  let flashX = 0;
  let flashY = 34;
  let flashZ = -120;
  let flashIntensity = 0;
  const flashColor = new THREE.Color(0xffcc66);

  const spawnFireworkParticle = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    bucketIdx: number,
    lifeSec: number,
    width: number,
    length: number,
    gravity: number,
    dragRate: number,
    isHead = false,
  ): void => {
    const idx = fwCursor;
    fwCursor = (fwCursor + 1) % FW_PARTICLE_SLOTS;
    fwX[idx] = x;
    fwY[idx] = y;
    fwZ[idx] = z;
    fwVx[idx] = vx;
    fwVy[idx] = vy;
    fwVz[idx] = vz;
    fwAge[idx] = 0;
    fwLife[idx] = lifeSec;
    fwBaseWidth[idx] = width;
    fwBaseLength[idx] = length;
    fwGravity[idx] = gravity;
    fwDragRate[idx] = dragRate;
    fwBucket[idx] = bucketIdx >= 0 && bucketIdx < FW_BUCKET_COUNT ? bucketIdx : 6;
    fwIsHead[idx] = isHead ? 1 : 0;
  };

  const triggerFireworkBurst = (
    spec: FireworkShellSchedule,
    bx: number,
    bz: number,
  ): void => {
    const by = TAKESHIBA_WATER_Y + spec.burstHeightAboveWaterM;
    const primaryHex = FW_BUCKET_COLORS[spec.bucketA];

    // 中心の大輪ブルームフラッシュ（Sprite 1枚・最大 34〜39m 径）
    spawnFireworkHalo(bx, by, bz, primaryHex, spec.radius);

    const count = spec.starCount;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const isWillow = spec.style === 'willow';
    const isDoubleRing = spec.style === 'double_ring';

    // 外殻の黄金角球状分布（菊型 / 冠菊型 / 二重芯）→ 実測直径 24〜36m
    for (let i = 0; i < count; i += 1) {
      const yNorm = 1 - (i / Math.max(1, count - 1)) * 2;
      const radAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * i;
      const isInner = isDoubleRing ? i % 3 === 0 : i % 4 === 0;

      const speedMul = isInner
        ? 0.56
        : 1.12 + ((i * 19) % 11) * 0.012;
      const speed = speedMul * spec.radius * (isWillow ? 0.94 : 1.0);
      const vx = Math.cos(theta) * radAtY * speed;
      const vy = yNorm * speed + (isWillow ? 1.8 : 2.2);
      const vz = Math.sin(theta) * radAtY * speed;

      const life = isWillow
        ? 3.15 + ((i * 7) % 5) * 0.14
        : isInner
          ? 2.1
          : 2.55 + ((i * 7) % 5) * 0.12;
      const w = isWillow ? 1.65 : isInner ? 1.6 : 1.85;
      const len = isWillow ? 5.6 : isInner ? 2.8 : 4.5;
      const grav = isWillow ? 3.8 : 2.85;
      const dragRate = isWillow ? 1.08 : 1.02;

      spawnFireworkParticle(
        bx,
        by,
        bz,
        vx,
        vy,
        vz,
        isInner ? spec.bucketB : spec.bucketA,
        life,
        w,
        len,
        grav,
        dragRate,
        false,
      );
    }

    // 菊型・冠菊型に追加する中心芯（めしべ）白金コア 16 粒
    const coreCount = 16;
    for (let i = 0; i < coreCount; i += 1) {
      const yNorm = 1 - (i / (coreCount - 1)) * 2;
      const radAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * (i + 7);
      const speed = spec.radius * 0.42;
      spawnFireworkParticle(
        bx,
        by,
        bz,
        Math.cos(theta) * radAtY * speed,
        yNorm * speed + 1.0,
        Math.sin(theta) * radAtY * speed,
        6,
        1.75,
        1.5,
        2.4,
        2.2,
        1.15,
        false,
      );
    }

    flashX = bx;
    flashY = by;
    flashZ = bz;
    _flashColorScratch.setHex(primaryHex);
    flashColor.copy(_flashColorScratch);
    flashIntensity = 1.45;
    fwLight.position.set(bx, by, bz);
    fwLight.color.copy(flashColor);
    fwLight.intensity = 18.0;
    fwLight.visible = true;
  };

  let lastCruiseActive = false;

  const reset = (): void => {
    group.visible = false;
    dolphinFallbackInst.visible = false;
    dolphinGlbPodGroup.visible = false;
    whaleFallbackMesh.visible = false;
    if (whaleGlbRoot) whaleGlbRoot.visible = false;

    sprayInst.count = 0;
    sprayInst.visible = false;
    for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
      sprayAge[i] = 99;
    }

    for (let i = 0; i < WHALE_COLUMN_SLOTS; i += 1) {
      waterColumns[i].age = 99;
      waterColumns[i].mat.opacity = 0;
      waterColumns[i].mesh.visible = false;
    }

    for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
      ripples[i].age = 99;
      ripples[i].mat.opacity = 0;
      ripples[i].mesh.visible = false;
    }

    for (let b = 0; b < FW_BUCKET_COUNT; b += 1) {
      fwBucketMeshes[b].count = 0;
      fwBucketMeshes[b].visible = false;
    }
    for (let i = 0; i < FW_HALO_POOL_SIZE; i += 1) {
      fwHalos[i].age = 99;
      fwHalos[i].mat.opacity = 0;
      fwHalos[i].sprite.visible = false;
    }
    for (let i = 0; i < FW_PARTICLE_SLOTS; i += 1) {
      fwAge[i] = 99;
    }

    fwLight.visible = false;
    fwLight.intensity = 0;
    flashIntensity = 0;

    whaleCall1Fired = false;
    whaleJumpTakeoffFired.fill(0);
    whaleJumpLandingFired.fill(0);
    whaleSpoutAccum = 0;
    whaleDripAccum = 0;
    dolphinPrevAboveWater.fill(0);

    for (let i = 0; i < shells.length; i += 1) {
      shells[i].state = 'idle';
      shells[i].timer = 0;
      shells[i].trailAccum = 0;
    }
    lastCruiseActive = false;
  };

  const update = (
    dt: number,
    oceanTimeSec: number,
    isCruising: boolean,
    courseId: BaysideCruiseCourseId | null,
    progress01: number,
    shipPos: THREE.Vector3,
    shipYaw: number,
    audioHooks?: CruiseEventAudioHooks,
  ): void => {
    if (!isCruising || courseId === null) {
      if (lastCruiseActive) {
        reset();
      }
      return;
    }
    if (!lastCruiseActive) {
      reset();
      lastCruiseActive = true;
      group.visible = true;
    }

    const safeDt = Math.min(0.05, Math.max(0, dt));
    const fwdX = Math.sin(shipYaw);
    const fwdZ = Math.cos(shipYaw);
    const rightX = Math.cos(shipYaw);
    const rightZ = -Math.sin(shipYaw);

    // -----------------------------------------------------------------------
    // A. イルカ・クジラ ウォッチング演出（本物 GLB 優先＋フォールバック）
    // -----------------------------------------------------------------------
    if (courseId === 'wildlife') {
      ensureModelsLoaded();

      // 1) 前半：イルカの群れ並走＆連続ジャンプ（progress 0.14 .. 0.46）
      const dolphinsActive = progress01 >= 0.14 && progress01 <= 0.46;
      if (dolphinGlbLoaded) {
        dolphinGlbPodGroup.visible = dolphinsActive;
        dolphinFallbackInst.visible = false;
      } else {
        dolphinGlbPodGroup.visible = false;
        dolphinFallbackInst.visible = dolphinsActive;
      }

      if (dolphinsActive) {
        const entryFade = Math.min(1, (progress01 - 0.14) / 0.045);
        const exitFade = Math.min(1, (0.46 - progress01) / 0.045);
        const envelope = Math.min(entryFade, exitFade);

        for (let i = 0; i < DOLPHIN_COUNT; i += 1) {
          const lane = DOLPHIN_LANES[i];
          const phase = oceanTimeSec * lane.freq + lane.phaseOffset;
          const sinP = Math.sin(phase);
          const cosP = Math.cos(phase);

          const surge = Math.sin(phase * 0.5) * 3.0;
          const lateral = lane.sideOffsetM + Math.cos(phase * 0.45) * 1.2;
          const wx = shipPos.x + fwdX * (lane.forwardOffsetM + surge) + rightX * lateral;
          const wz = shipPos.z + fwdZ * (lane.forwardOffsetM + surge) + rightZ * lateral;
          const waveY =
            TAKESHIBA_WATER_Y + sampleTakeshibaOceanWaveOffset(wx, wz, oceanTimeSec);

          const jumpArc =
            sinP >= 0
              ? Math.pow(sinP, 0.8) * lane.jumpHeightM * envelope
              : sinP * 1.65 - (1 - envelope) * 1.5;
          const wy = waveY + jumpArc;

          const pitch = -Math.atan2(cosP * 0.95, 1.0) * (0.68 + 0.32 * envelope);
          const bank = (lane.sideOffsetM > 0 ? -0.18 : 0.18) * sinP;
          const swayYaw = Math.sin(phase * 2.2) * 0.07;

          if (dolphinGlbLoaded && dolphinGlbNodes[i]) {
            const node = dolphinGlbNodes[i];
            node.position.set(wx, wy, wz);
            node.rotation.set(pitch, shipYaw + swayYaw, bank);
            node.scale.setScalar(lane.scale);
          } else {
            _dummy.position.set(wx, wy, wz);
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(pitch, shipYaw + swayYaw, bank);
            _dummy.scale.setScalar(lane.scale);
            _dummy.updateMatrix();
            dolphinFallbackInst.setMatrixAt(i, _dummy.matrix);
          }

          // 水面突破（飛び出し／着水）時の純白水しぶき＆白波リング
          const nowAbove = wy > waveY + 0.06 ? 1 : 0;
          if (nowAbove !== dolphinPrevAboveWater[i] && envelope > 0.3) {
            for (let s = 0; s < 12; s += 1) {
              const ang = (s / 12) * Math.PI * 2 + phase;
              const spd = 1.2 + ((s * 37) % 10) * 0.22;
              spawnSpray(
                wx + Math.cos(ang) * 0.38,
                waveY + 0.18,
                wz + Math.sin(ang) * 0.38,
                Math.cos(ang) * spd + fwdX * 1.1,
                3.4 + ((s * 17) % 7) * 0.45,
                Math.sin(ang) * spd + fwdZ * 1.1,
                0.76 + ((s * 13) % 5) * 0.1,
                0.95,
                2.55,
                10.4,
              );
            }
            spawnRipple(wx, wz, 7.2, 1.85, 0.82);
            if (nowAbove === 1 && i % 2 === 0) {
              audioHooks?.onDolphinSplash?.();
            }
          }
          dolphinPrevAboveWater[i] = nowAbove;
        }
        if (!dolphinGlbLoaded) {
          dolphinFallbackInst.instanceMatrix.needsUpdate = true;
        }
      }

      // 2) 後半ハイライト：巨大シロナガスクジラ（全3回ジャンプすべてに飛び出し・空中滴り・10〜16m水柱＆半径14〜22m波紋）
      const whaleActive = progress01 >= 0.49 && progress01 <= 0.83;
      if (whaleGlbLoaded && whaleGlbRoot) {
        whaleGlbRoot.visible = whaleActive;
        whaleFallbackMesh.visible = false;
      } else {
        if (whaleGlbRoot) whaleGlbRoot.visible = false;
        whaleFallbackMesh.visible = whaleActive;
      }

      if (whaleActive) {
        if (whaleMixer) {
          whaleMixer.update(safeDt);
        }

        const u = Math.max(0, Math.min(1, (progress01 - 0.49) / 0.34));
        const fwdDist = 44.0 + Math.sin(u * Math.PI) * 7.0;
        const sideDist = -14.0 + u * 28.0;
        const wx = shipPos.x + fwdX * fwdDist + rightX * sideDist;
        const wz = shipPos.z + fwdZ * fwdDist + rightZ * sideDist;
        // 船から横顔〜斜め3/4シルエットが最も迫力ある向きで優雅に横切る
        const whaleYaw = shipYaw + 0.62 - u * 0.25;
        const wSin = Math.sin(whaleYaw);
        const wCos = Math.cos(whaleYaw);
        const waveY =
          TAKESHIBA_WATER_Y + sampleTakeshibaOceanWaveOffset(wx, wz, oceanTimeSec);

        // 現在のジャンプ番号を特定（スキップフレームがあっても過去ジャンプの着水漏れを完全防止）
        let jumpIdx = WHALE_JUMPS.length - 1;
        for (let j = 0; j < WHALE_JUMPS.length; j += 1) {
          if (u < WHALE_JUMPS[j].uEnd) {
            jumpIdx = j;
            break;
          }
        }
        for (let prev = 0; prev < jumpIdx; prev += 1) {
          if (whaleJumpLandingFired[prev] === 0) {
            whaleJumpLandingFired[prev] = 1;
            triggerWhaleLandingSplash(
              wx,
              wz,
              waveY,
              wSin,
              wCos,
              whaleYaw,
              WHALE_JUMPS[prev],
              audioHooks,
            );
          }
        }

        const jump = WHALE_JUMPS[jumpIdx];
        const jt = Math.max(
          0,
          Math.min(1, (u - jump.uStart) / Math.max(0.001, jump.uEnd - jump.uStart)),
        );

        let offsetY = jump.baseSubmergedY;
        let pitch = 0;
        let roll = 0;

        if (jt < jump.windupEnd) {
          // 予備潜水＆潮吹き（初回はホエールソング再生）
          const wt = jt / Math.max(0.001, jump.windupEnd);
          offsetY = jump.baseSubmergedY + (jump.hasSpoutCall ? Math.sin(wt * Math.PI) * 3.8 : -Math.sin(wt * Math.PI) * 1.9);
          pitch = jump.hasSpoutCall ? -Math.cos(wt * Math.PI) * 0.2 : -0.32 * Math.sin(wt * Math.PI);
          if (jump.hasSpoutCall && !whaleCall1Fired && wt > 0.16) {
            whaleCall1Fired = true;
            audioHooks?.onWhaleCall?.();
          }
          if (wt > 0.12 && wt < 0.88) {
            whaleSpoutAccum += safeDt;
            if (whaleSpoutAccum >= 0.042) {
              whaleSpoutAccum = 0;
              const spoutX = wx + wSin * 5.6;
              const spoutZ = wz + wCos * 5.6;
              for (let k = 0; k < 3; k += 1) {
                const spread = (k - 1) * 1.15;
                spawnSpray(
                  spoutX + wCos * spread * 0.35,
                  waveY + Math.max(0.5, offsetY + 1.9),
                  spoutZ - wSin * spread * 0.35,
                  wCos * spread * 1.2 + (Math.random() - 0.5) * 0.8,
                  10.8 + Math.random() * 3.2,
                  -wSin * spread * 1.2 + (Math.random() - 0.5) * 0.8,
                  1.35 + Math.random() * 0.35,
                  2.0,
                  5.4,
                  6.8,
                );
              }
            }
          }
        } else if (jt < jump.landStart) {
          // ブリーチング跳躍弧
          const arcT = (jt - jump.windupEnd) / Math.max(0.001, jump.landStart - jump.windupEnd);
          const arc = Math.sin(arcT * Math.PI);
          offsetY = jump.baseSubmergedY + Math.pow(arc, 0.84) * (jump.peakHeightM - jump.baseSubmergedY);
          pitch = -0.82 + arcT * 1.62;
          roll = Math.sin(arcT * Math.PI) * jump.rollAmp;

          // ① 飛び出し時（海面突破瞬間）：吹き上がる飛沫群＋水柱＋白波リング（全ジャンプ必須）
          if (whaleJumpTakeoffFired[jumpIdx] === 0 && offsetY > -1.2 && arcT < 0.45) {
            whaleJumpTakeoffFired[jumpIdx] = 1;
            spawnWaterColumn(wx + wSin * 3.2, wz + wCos * 3.2, 6.2, 7.6, 1.35, whaleYaw, 0.86);
            spawnWaterColumn(wx - wSin * 2.4, wz - wCos * 2.4, 5.0, 5.8, 1.15, whaleYaw + 0.8, 0.78);
            spawnRipple(wx, wz, 22.0, 2.35, 0.82);
            spawnRipple(wx + wSin * 2.4, wz + wCos * 2.4, 16.0, 1.9, 0.76);
            for (let s = 0; s < 32; s += 1) {
              const ang = (s / 32) * Math.PI * 2;
              const bodyOff = ((s % 5) - 2) * 2.2;
              const spd = 2.6 + ((s * 23) % 9) * 0.45;
              spawnSpray(
                wx + wSin * bodyOff + Math.cos(ang) * 2.0,
                waveY + 0.35,
                wz + wCos * bodyOff + Math.sin(ang) * 2.0,
                Math.cos(ang) * spd,
                6.8 + ((s * 17) % 9) * 0.78,
                Math.sin(ang) * spd,
                1.18 + ((s * 11) % 5) * 0.14,
                1.9,
                4.4,
                9.2,
              );
            }
          }

          // ② 空中〜降下中：巨体から海面へ滴り落ちる白い飛沫トレイル（全ジャンプ必須）
          if (offsetY > 0.2) {
            whaleDripAccum += safeDt;
            if (whaleDripAccum >= 0.028) {
              whaleDripAccum = 0;
              for (let d = 0; d < 5; d += 1) {
                const bodyAlong = -7.5 + (d / 4) * 15.0 + (Math.random() - 0.5) * 1.4;
                const dropX = wx + wSin * bodyAlong + (Math.random() - 0.5) * 1.6;
                const dropZ = wz + wCos * bodyAlong + (Math.random() - 0.5) * 1.6;
                const dropY = waveY + Math.max(0.4, offsetY - 0.4 - Math.sin(pitch) * bodyAlong * 0.45);
                spawnSpray(
                  dropX,
                  dropY,
                  dropZ,
                  (Math.random() - 0.5) * 2.0,
                  -1.4 + Math.random() * 1.8,
                  (Math.random() - 0.5) * 2.0,
                  0.85 + Math.random() * 0.45,
                  0.85 + Math.random() * 0.5,
                  1.9 + Math.random() * 0.9,
                  10.5,
                );
              }
            }
          }
        } else {
          // ③ 着水時（全ジャンプ・最大迫力）：高さ 10〜16m 水柱＋半径 14〜22m 多重波紋＋大量飛沫＋重低音着水音
          const st = (jt - jump.landStart) / Math.max(0.001, 1 - jump.landStart);
          offsetY = jump.baseSubmergedY - st * 1.7;
          pitch = 0.64 * (1 - st);
          if (whaleJumpLandingFired[jumpIdx] === 0) {
            whaleJumpLandingFired[jumpIdx] = 1;
            triggerWhaleLandingSplash(
              wx,
              wz,
              waveY,
              wSin,
              wCos,
              whaleYaw,
              jump,
              audioHooks,
            );
          }
        }

        const activeWhale =
          whaleGlbLoaded && whaleGlbRoot ? whaleGlbRoot : whaleFallbackMesh;
        activeWhale.position.set(wx, waveY + offsetY, wz);
        activeWhale.rotation.order = 'YXZ';
        activeWhale.rotation.set(pitch, whaleYaw, roll);
      }
    } else {
      dolphinFallbackInst.visible = false;
      dolphinGlbPodGroup.visible = false;
      whaleFallbackMesh.visible = false;
      if (whaleGlbRoot) whaleGlbRoot.visible = false;
    }

    // -----------------------------------------------------------------------
    // B. 夜景＆打ち上げ花火クルーズ演出（船正面基準 距離 72..102m・高度 25..44m）
    // -----------------------------------------------------------------------
    if (courseId === 'night_fireworks') {
      const riseDuration = 0.88;
      for (let i = 0; i < shells.length; i += 1) {
        const sh = shells[i];
        const spec = FIREWORK_SCHEDULE[sh.scheduleIndex];
        if (sh.state === 'idle' && progress01 >= spec.launchProgress01) {
          sh.state = 'rising';
          sh.timer = 0;
          sh.trailAccum = 0;
          sh.launchX = shipPos.x + fwdX * spec.fwdDistM + rightX * spec.sideOffsetM;
          sh.launchZ = shipPos.z + fwdZ * spec.fwdDistM + rightZ * spec.sideOffsetM;
          audioHooks?.onFireworkLaunch?.();
        } else if (sh.state === 'rising') {
          sh.timer += safeDt;
          const r01 = Math.min(1, sh.timer / riseDuration);
          const easeOut = 1 - (1 - r01) * (1 - r01);
          const launchBaseY = TAKESHIBA_WATER_Y + 1.5;
          const burstWorldY = TAKESHIBA_WATER_Y + spec.burstHeightAboveWaterM;
          const curY = launchBaseY + (burstWorldY - launchBaseY) * easeOut;

          sh.trailAccum += safeDt;
          if (sh.trailAccum >= 0.025) {
            sh.trailAccum = 0;
            // 輝く打ち上げ弾頭（白金・バケット6）
            spawnFireworkParticle(
              sh.launchX,
              curY,
              sh.launchZ,
              (Math.random() - 0.5) * 0.5,
              18.0,
              (Math.random() - 0.5) * 0.5,
              6,
              0.15,
              2.6,
              5.6,
              0,
              0.05,
              true,
            );
            // ヒューッと尾を引く黄金スパーク（金・バケット1）
            spawnFireworkParticle(
              sh.launchX + (Math.random() - 0.5) * 0.5,
              curY - 0.9,
              sh.launchZ + (Math.random() - 0.5) * 0.5,
              (Math.random() - 0.5) * 1.4,
              -3.2,
              (Math.random() - 0.5) * 1.4,
              1,
              0.62,
              1.3,
              3.2,
              2.2,
              0.85,
              false,
            );
          }
          if (sh.timer >= riseDuration) {
            sh.state = 'burst';
            triggerFireworkBurst(spec, sh.launchX, sh.launchZ);
            audioHooks?.onFireworkBurst?.(spec.radius >= 16 ? 1.0 : 0.82);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // C. 水しぶき・水柱・波紋リング・花火パーティクル物理更新（毎フレームGCゼロ）
    // -----------------------------------------------------------------------
    let activeSprayCount = 0;
    for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
      if (sprayAge[i] >= sprayLife[i]) continue;
      sprayAge[i] += safeDt;
      if (sprayAge[i] >= sprayLife[i]) continue;
      const t = sprayAge[i] / sprayLife[i];
      sprayVy[i] -= sprayGravity[i] * safeDt;
      sprayX[i] += sprayVx[i] * safeDt;
      sprayY[i] += sprayVy[i] * safeDt;
      sprayZ[i] += sprayVz[i] * safeDt;
      const damp = Math.exp(-0.9 * safeDt);
      sprayVx[i] *= damp;
      sprayVz[i] *= damp;

      // 膨らんでから終盤滑らかに縮小消滅（不透明白を維持しつつ濁りゼロ）
      let sz: number;
      if (t < 0.72) {
        const gt = t / 0.72;
        sz = sprayStartSize[i] + (sprayEndSize[i] - sprayStartSize[i]) * Math.pow(gt, 0.72);
      } else {
        const ft = (t - 0.72) / 0.28;
        sz = sprayEndSize[i] * (1 - ft * ft);
      }
      if (sz > 0.04) {
        _dummy.position.set(sprayX[i], sprayY[i], sprayZ[i]);
        _dummy.quaternion.identity();
        _dummy.scale.set(sz, sz, sz);
        _dummy.updateMatrix();
        sprayInst.setMatrixAt(activeSprayCount, _dummy.matrix);
        activeSprayCount += 1;
      }
    }
    sprayInst.count = activeSprayCount;
    sprayInst.visible = activeSprayCount > 0;
    if (activeSprayCount > 0) {
      sprayInst.instanceMatrix.needsUpdate = true;
    }

    // クジラ専用 10〜16m 水柱プール更新（急速上昇 → 広がり → 滑らかな透明減衰）
    for (let i = 0; i < WHALE_COLUMN_SLOTS; i += 1) {
      const col = waterColumns[i];
      if (col.age >= col.life) continue;
      col.age += safeDt;
      if (col.age >= col.life) {
        col.mat.opacity = 0;
        col.mesh.visible = false;
        continue;
      }
      const t = col.age / col.life;
      let hFactor: number;
      let wFactor: number;
      let op: number;
      if (t < 0.14) {
        const st = t / 0.14;
        const ease = 1 - (1 - st) * (1 - st);
        hFactor = 0.08 + 0.92 * ease;
        wFactor = 0.55 + 0.35 * ease;
        op = col.baseOpacity * (0.65 + 0.35 * ease);
      } else if (t < 0.42) {
        const st = (t - 0.14) / 0.28;
        hFactor = 1.0 - 0.08 * st;
        wFactor = 0.9 + 0.25 * st;
        op = col.baseOpacity;
      } else {
        const st = (t - 0.42) / 0.58;
        hFactor = 0.92 * (1 - st * 0.62);
        wFactor = 1.15 + 0.28 * st;
        op = col.baseOpacity * (1 - st) * (1 - st);
      }
      const wy =
        TAKESHIBA_WATER_Y +
        sampleTakeshibaOceanWaveOffset(col.x, col.z, oceanTimeSec) +
        0.05;
      col.mesh.position.set(col.x, wy, col.z);
      col.mesh.scale.set(
        col.maxWidth * wFactor,
        col.maxHeight * hFactor,
        col.maxWidth * wFactor,
      );
      col.mat.opacity = Math.max(0, Math.min(1, op));
    }

    // 波紋リングプール更新（半径 14〜22m へ拡大しながら滑らかな透明減衰）
    for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
      const rp = ripples[i];
      if (rp.age >= rp.life) continue;
      rp.age += safeDt;
      if (rp.age >= rp.life) {
        rp.mat.opacity = 0;
        rp.mesh.visible = false;
        continue;
      }
      const t = rp.age / rp.life;
      const easeOut = 1 - (1 - t) * (1 - t);
      const diam = 2.0 + (rp.maxDiam - 2.0) * easeOut;
      const wy =
        TAKESHIBA_WATER_Y +
        sampleTakeshibaOceanWaveOffset(rp.x, rp.z, oceanTimeSec) +
        0.14;
      rp.mesh.position.set(rp.x, wy, rp.z);
      rp.mesh.scale.set(diam, 1.0, diam);
      rp.mat.opacity = rp.baseOpacity * (1 - t) * (1 - t);
    }

    // 7 色別 InstancedMesh 花火パーティクル更新
    fwBucketCounts.fill(0);
    for (let i = 0; i < FW_PARTICLE_SLOTS; i += 1) {
      if (fwAge[i] >= fwLife[i]) continue;
      fwAge[i] += safeDt;
      if (fwAge[i] >= fwLife[i]) continue;
      const t = fwAge[i] / fwLife[i];
      const life01 = 1 - t;
      fwVy[i] -= fwGravity[i] * safeDt;
      const drag = Math.exp(-fwDragRate[i] * safeDt);
      fwVx[i] *= drag;
      fwVz[i] *= drag;
      fwX[i] += fwVx[i] * safeDt;
      fwY[i] += fwVy[i] * safeDt;
      fwZ[i] += fwVz[i] * safeDt;

      const bucketIdx = fwBucket[i];
      const slotIdx = fwBucketCounts[bucketIdx];
      if (slotIdx >= FW_BUCKET_CAPACITY) continue;

      let widthScale: number;
      let lenScale: number;
      if (fwIsHead[i] === 1) {
        widthScale = fwBaseWidth[i] * (0.7 + 0.3 * life01);
        lenScale = fwBaseLength[i] * (0.7 + 0.3 * life01);
      } else {
        const twinkle =
          life01 < 0.45 ? 0.56 + 0.44 * Math.sin(oceanTimeSec * 28 + i * 3.7) : 1.0;
        const fade = life01 < 0.35 ? (life01 / 0.35) : 1.0;
        widthScale = fwBaseWidth[i] * (0.55 + 0.45 * life01) * fade * twinkle;
        lenScale = fwBaseLength[i] * (0.45 + 0.55 * life01) * fade * twinkle;
      }

      if (widthScale <= 0.03) continue;

      _dummy.position.set(fwX[i], fwY[i], fwZ[i]);
      const speedSq =
        fwVx[i] * fwVx[i] + fwVy[i] * fwVy[i] + fwVz[i] * fwVz[i];
      if (speedSq > 0.04) {
        const invLen = 1 / Math.sqrt(speedSq);
        _velDirScratch.set(
          fwVx[i] * invLen,
          fwVy[i] * invLen,
          fwVz[i] * invLen,
        );
        _quatScratch.setFromUnitVectors(_upVec, _velDirScratch);
        _dummy.quaternion.copy(_quatScratch);
      } else {
        _dummy.quaternion.identity();
      }
      _dummy.scale.set(widthScale, lenScale, widthScale);
      _dummy.updateMatrix();
      fwBucketMeshes[bucketIdx].setMatrixAt(slotIdx, _dummy.matrix);
      fwBucketCounts[bucketIdx] = slotIdx + 1;
    }
    for (let b = 0; b < FW_BUCKET_COUNT; b += 1) {
      const cnt = fwBucketCounts[b];
      fwBucketMeshes[b].count = cnt;
      fwBucketMeshes[b].visible = cnt > 0;
      if (cnt > 0) {
        fwBucketMeshes[b].instanceMatrix.needsUpdate = true;
      }
    }

    // 破裂中心 Sprite ブルームハロー更新
    for (let i = 0; i < FW_HALO_POOL_SIZE; i += 1) {
      const h = fwHalos[i];
      if (h.age >= h.life) continue;
      h.age += safeDt;
      if (h.age >= h.life) {
        h.mat.opacity = 0;
        h.sprite.visible = false;
        continue;
      }
      const t = h.age / h.life;
      const easeOut = 1 - (1 - t) * (1 - t);
      const sc = h.startScale + (h.endScale - h.startScale) * easeOut;
      h.sprite.scale.set(sc, sc, 1);
      h.mat.opacity = 0.92 * (1 - t) * (1 - t);
    }

    if (flashIntensity > 0.005) {
      flashIntensity *= Math.exp(-safeDt * 2.1);
      fwLight.intensity = flashIntensity * 14.0;
      fwLight.visible = flashIntensity > 0.02;
    } else {
      flashIntensity = 0;
      fwLight.visible = false;
      fwLight.intensity = 0;
    }
  };

  const getFireworkFlash = (out: CruiseFireworkFlashOut): boolean => {
    out.x = flashX;
    out.y = flashY;
    out.z = flashZ;
    out.color.copy(flashColor);
    out.intensity = flashIntensity;
    return flashIntensity > 0.01;
  };

  return {
    group,
    ensureModelsLoaded,
    update,
    getFireworkFlash,
    reset,
    dispose: () => {
      isDisposed = true;
      if (whaleMixer) {
        whaleMixer.stopAllAction();
        whaleMixer = null;
      }
      whaleGlbRoot = null;
      dolphinGlbNodes.length = 0;
      for (let i = 0; i < loadedGlbTrees.length; i += 1) {
        disposeObjectTree(loadedGlbTrees[i]);
        loadedGlbTrees[i].removeFromParent();
      }
      loadedGlbTrees.length = 0;
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
