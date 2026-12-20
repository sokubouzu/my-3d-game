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

const SPRAY_PARTICLES = 220;
const RIPPLE_SLOTS = 16;
const FIREWORK_PARTICLES = 480;

const _dummy = new THREE.Object3D();
const _boxScratch = new THREE.Box3();
const _sizeScratch = new THREE.Vector3();
const _centerScratch = new THREE.Vector3();
const _flashColorScratch = new THREE.Color();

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
    base.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
    base.addColorStop(0.35, 'rgba(242, 251, 255, 0.72)');
    base.addColorStop(0.7, 'rgba(220, 244, 255, 0.24)');
    base.addColorStop(1.0, 'rgba(210, 240, 255, 0.0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    // 柔らかい飛沫クラスタを重ねて自然な白泡シルエットにする
    let seed = 4173;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 + rand() * 0.5;
      const dist = 12 + rand() * 22;
      const cx = h + Math.cos(ang) * dist;
      const cy = h + Math.sin(ang) * dist;
      const r = 16 + rand() * 16;
      const puff = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      puff.addColorStop(0.0, 'rgba(255, 255, 255, 0.5)');
      puff.addColorStop(0.6, 'rgba(232, 248, 255, 0.2)');
      puff.addColorStop(1.0, 'rgba(220, 244, 255, 0.0)');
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
    grad.addColorStop(0.24, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.52, 'rgba(255, 255, 255, 0.34)');
    grad.addColorStop(0.8, 'rgba(255, 255, 255, 0.08)');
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
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, h * 0.36, h, h, h - 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.52, 'rgba(235,248,255,0.28)');
    grad.addColorStop(0.72, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.88, 'rgba(205,238,255,0.36)');
    grad.addColorStop(1.0, 'rgba(205,238,255,0.0)');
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

const BILLBOARD_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec4 aColor;
  attribute vec2 aSize;
  attribute vec3 aVel;

  varying vec2 vUv;
  varying vec4 vColor;

  void main() {
    vUv = uv;
    vColor = aColor;
    if (aColor.a <= 0.004 || aSize.x <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

    vec3 axisX = camRight;
    vec3 axisY = camUp;
    if (aSize.y > aSize.x * 1.06) {
      float velLen = length(aVel);
      if (velLen > 0.05) {
        vec2 screenVel = vec2(dot(aVel, camRight), dot(aVel, camUp));
        float svLen = length(screenVel);
        if (svLen > 0.05) {
          vec2 dir = screenVel / svLen;
          vec2 perp = vec2(-dir.y, dir.x);
          axisY = normalize(camRight * dir.x + camUp * dir.y);
          axisX = normalize(camRight * perp.x + camUp * perp.y);
        }
      }
    }

    vec3 worldPos = aCenter + axisX * (position.x * aSize.x) + axisY * (position.y * aSize.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const FIREWORK_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vColor;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float a = tex.a * vColor.a;
    if (a <= 0.004) discard;
    float core = smoothstep(0.45, 0.96, tex.a);
    vec3 col = mix(vColor.rgb * 1.18, vec3(1.0, 0.98, 0.92), core * 0.62);
    gl_FragColor = vec4(col, a);
  }
`;

const FOAM_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vColor;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float a = tex.a * vColor.a;
    if (a <= 0.004) discard;
    gl_FragColor = vec4(vColor.rgb * tex.rgb, a);
  }
`;

const RIPPLE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec4 aColor;
  attribute vec2 aSize;

  varying vec2 vUv;
  varying vec4 vColor;

  void main() {
    vUv = uv;
    vColor = aColor;
    if (aColor.a <= 0.004 || aSize.x <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec3 worldPos = vec3(
      aCenter.x + position.x * aSize.x,
      aCenter.y,
      aCenter.z + position.y * aSize.y
    );
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

function createBaseQuadGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  const positions = new Float32Array([
    -0.5, -0.5, 0,
    0.5, -0.5, 0,
    0.5, 0.5, 0,
    -0.5, 0.5, 0,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  return geo;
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

type FireworkStyle = 'chrysanthemum' | 'willow' | 'double_ring';

interface FireworkShellSchedule {
  readonly launchProgress01: number;
  readonly fwdDistM: number;
  readonly sideOffsetM: number;
  readonly burstY: number;
  readonly colorHexA: number;
  readonly colorHexB: number;
  readonly radius: number;
  readonly starCount: number;
  readonly style: FireworkStyle;
}

// 発射瞬間に船の進行方向正面（fwd 86..102m, side -20..+20m, 高度 30..44m）へロックして必ず視界内に収める
const FIREWORK_SCHEDULE: readonly FireworkShellSchedule[] = [
  { launchProgress01: 0.37, fwdDistM: 90, sideOffsetM: -18, burstY: 30, colorHexA: 0xffd166, colorHexB: 0xfff3b0, radius: 17, starCount: 44, style: 'chrysanthemum' },
  { launchProgress01: 0.425, fwdDistM: 96, sideOffsetM: 14, burstY: 34, colorHexA: 0xff5ca8, colorHexB: 0xffd6ec, radius: 19, starCount: 48, style: 'double_ring' },
  { launchProgress01: 0.48, fwdDistM: 88, sideOffsetM: -6, burstY: 32, colorHexA: 0x22d3ee, colorHexB: 0xcffafe, radius: 18, starCount: 46, style: 'chrysanthemum' },
  { launchProgress01: 0.535, fwdDistM: 98, sideOffsetM: 20, burstY: 38, colorHexA: 0xff7849, colorHexB: 0xffe066, radius: 20, starCount: 48, style: 'willow' },
  { launchProgress01: 0.59, fwdDistM: 92, sideOffsetM: -20, burstY: 35, colorHexA: 0x34d399, colorHexB: 0xd9f99d, radius: 18, starCount: 46, style: 'chrysanthemum' },
  { launchProgress01: 0.645, fwdDistM: 95, sideOffsetM: 8, burstY: 40, colorHexA: 0xc084fc, colorHexB: 0xf5d0fe, radius: 21, starCount: 50, style: 'double_ring' },
  { launchProgress01: 0.7, fwdDistM: 90, sideOffsetM: -14, burstY: 36, colorHexA: 0xffd166, colorHexB: 0xff70a6, radius: 19, starCount: 48, style: 'willow' },
  { launchProgress01: 0.755, fwdDistM: 94, sideOffsetM: 16, burstY: 42, colorHexA: 0xff3b5c, colorHexB: 0xffe66d, radius: 22, starCount: 52, style: 'chrysanthemum' },
  // フィナーレ同時連続2発
  { launchProgress01: 0.79, fwdDistM: 98, sideOffsetM: -16, burstY: 41, colorHexA: 0xff3b5c, colorHexB: 0xffd166, radius: 23, starCount: 54, style: 'double_ring' },
  { launchProgress01: 0.805, fwdDistM: 98, sideOffsetM: 16, burstY: 43, colorHexA: 0x22d3ee, colorHexB: 0xfde047, radius: 24, starCount: 56, style: 'willow' },
];

/**
 * PHASE 6-BAYSIDE-OCEAN1 / FIX-OCEAN1-POLISH:
 * 2大イベントクルーズ（本物GLBイルカ＆アニメ付きシロナガスクジラ／視界正面大迫力花火）専用3D演出システム。
 * - GLB（dolphin.glb / blue_whale.glb）は竹芝滞在時に遅延ロードし、読込中・失敗時はフォールバックで継続動作。
 * - 花火（1 DC ビルボード/ストリーク加算 Shader）・水しぶき＆潮吹き（1 DC 真アルファ白泡ビルボード）・
 *   波紋リング（1 DC 真アルファ白波リング）はいずれも castShadow = false / frustumCulled = false / 毎フレームGCゼロ。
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
  let whaleBreachSplashFired = false;
  let whaleSpoutAccum = 0;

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
  // 3. 水しぶき・クジラ潮吹き（1 DC InstancedBufferGeometry 真アルファ白泡ビルボード）
  // =========================================================================
  const sprayTex = trackTex(createFoamMistTexture());
  const sprayCenterArr = new Float32Array(SPRAY_PARTICLES * 3);
  const sprayColorArr = new Float32Array(SPRAY_PARTICLES * 4);
  const spraySizeArr = new Float32Array(SPRAY_PARTICLES * 2);
  const sprayVelDummyArr = new Float32Array(SPRAY_PARTICLES * 3);
  const sprayVx = new Float32Array(SPRAY_PARTICLES);
  const sprayVy = new Float32Array(SPRAY_PARTICLES);
  const sprayVz = new Float32Array(SPRAY_PARTICLES);
  const sprayAge = new Float32Array(SPRAY_PARTICLES);
  const sprayLife = new Float32Array(SPRAY_PARTICLES);
  const sprayStartSize = new Float32Array(SPRAY_PARTICLES);
  const sprayEndSize = new Float32Array(SPRAY_PARTICLES);
  const sprayBaseAlpha = new Float32Array(SPRAY_PARTICLES);
  const sprayGravity = new Float32Array(SPRAY_PARTICLES);
  for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
    sprayAge[i] = 99;
    sprayLife[i] = 1;
    sprayColorArr[i * 4 + 3] = 0;
  }
  let sprayCursor = 0;

  const sprayGeo = trackGeo(createBaseQuadGeometry());
  const sprayCenterAttr = new THREE.InstancedBufferAttribute(sprayCenterArr, 3);
  sprayCenterAttr.setUsage(THREE.DynamicDrawUsage);
  const sprayColorAttr = new THREE.InstancedBufferAttribute(sprayColorArr, 4);
  sprayColorAttr.setUsage(THREE.DynamicDrawUsage);
  const spraySizeAttr = new THREE.InstancedBufferAttribute(spraySizeArr, 2);
  spraySizeAttr.setUsage(THREE.DynamicDrawUsage);
  const sprayVelAttr = new THREE.InstancedBufferAttribute(sprayVelDummyArr, 3);
  sprayGeo.setAttribute('aCenter', sprayCenterAttr);
  sprayGeo.setAttribute('aColor', sprayColorAttr);
  sprayGeo.setAttribute('aSize', spraySizeAttr);
  sprayGeo.setAttribute('aVel', sprayVelAttr);
  sprayGeo.instanceCount = SPRAY_PARTICLES;

  const sprayMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: sprayTex } },
      vertexShader: BILLBOARD_VERTEX_SHADER,
      fragmentShader: FOAM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  const sprayMesh = new THREE.Mesh(sprayGeo, sprayMat);
  sprayMesh.name = 'CruiseMarineSprayBillboards';
  sprayMesh.frustumCulled = false;
  sprayMesh.renderOrder = 14;
  sprayMesh.visible = false;
  group.add(sprayMesh);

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
    baseAlpha = 0.88,
    gravity = 9.8,
  ): void => {
    const idx = sprayCursor;
    sprayCursor = (sprayCursor + 1) % SPRAY_PARTICLES;
    sprayCenterArr[idx * 3] = x;
    sprayCenterArr[idx * 3 + 1] = y;
    sprayCenterArr[idx * 3 + 2] = z;
    sprayVx[idx] = vx;
    sprayVy[idx] = vy;
    sprayVz[idx] = vz;
    sprayAge[idx] = 0;
    sprayLife[idx] = lifeSec;
    sprayStartSize[idx] = startSize;
    sprayEndSize[idx] = endSize;
    sprayBaseAlpha[idx] = baseAlpha;
    sprayGravity[idx] = gravity;
    // 終生純白〜淡い水色のまま保ち、アルファのみ減衰させて黒茶濁りを完全根絶
    sprayColorArr[idx * 4] = 0.96;
    sprayColorArr[idx * 4 + 1] = 0.99;
    sprayColorArr[idx * 4 + 2] = 1.0;
    sprayColorArr[idx * 4 + 3] = baseAlpha;
    spraySizeArr[idx * 2] = startSize;
    spraySizeArr[idx * 2 + 1] = startSize;
  };

  // =========================================================================
  // 4. 水面波紋リング（1 DC InstancedBufferGeometry 真アルファ白波リング）
  // =========================================================================
  const rippleTex = trackTex(createRippleRingTexture());
  const rippleCenterArr = new Float32Array(RIPPLE_SLOTS * 3);
  const rippleColorArr = new Float32Array(RIPPLE_SLOTS * 4);
  const rippleSizeArr = new Float32Array(RIPPLE_SLOTS * 2);
  const rippleX = new Float32Array(RIPPLE_SLOTS);
  const rippleZ = new Float32Array(RIPPLE_SLOTS);
  const rippleAge = new Float32Array(RIPPLE_SLOTS);
  const rippleMaxScale = new Float32Array(RIPPLE_SLOTS);
  const rippleLife = new Float32Array(RIPPLE_SLOTS);
  for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
    rippleAge[i] = 99;
    rippleLife[i] = 1;
    rippleMaxScale[i] = 1;
    rippleColorArr[i * 4 + 3] = 0;
  }
  let rippleCursor = 0;

  const rippleGeo = trackGeo(createBaseQuadGeometry());
  const rippleCenterAttr = new THREE.InstancedBufferAttribute(rippleCenterArr, 3);
  rippleCenterAttr.setUsage(THREE.DynamicDrawUsage);
  const rippleColorAttr = new THREE.InstancedBufferAttribute(rippleColorArr, 4);
  rippleColorAttr.setUsage(THREE.DynamicDrawUsage);
  const rippleSizeAttr = new THREE.InstancedBufferAttribute(rippleSizeArr, 2);
  rippleSizeAttr.setUsage(THREE.DynamicDrawUsage);
  rippleGeo.setAttribute('aCenter', rippleCenterAttr);
  rippleGeo.setAttribute('aColor', rippleColorAttr);
  rippleGeo.setAttribute('aSize', rippleSizeAttr);
  rippleGeo.instanceCount = RIPPLE_SLOTS;

  const rippleMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: rippleTex } },
      vertexShader: RIPPLE_VERTEX_SHADER,
      fragmentShader: FOAM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  const rippleMesh = new THREE.Mesh(rippleGeo, rippleMat);
  rippleMesh.name = 'CruiseWaterRipplesMesh';
  rippleMesh.frustumCulled = false;
  rippleMesh.renderOrder = 12;
  rippleMesh.visible = false;
  group.add(rippleMesh);

  const spawnRipple = (
    x: number,
    z: number,
    maxScale: number,
    lifeSec: number,
  ): void => {
    const idx = rippleCursor;
    rippleCursor = (rippleCursor + 1) % RIPPLE_SLOTS;
    rippleX[idx] = x;
    rippleZ[idx] = z;
    rippleAge[idx] = 0;
    rippleMaxScale[idx] = maxScale;
    rippleLife[idx] = lifeSec;
    rippleColorArr[idx * 4] = 0.94;
    rippleColorArr[idx * 4 + 1] = 0.98;
    rippleColorArr[idx * 4 + 2] = 1.0;
    rippleColorArr[idx * 4 + 3] = 0.86;
  };

  // =========================================================================
  // 5. 東京湾 打ち上げ花火（1 DC ビルボード＆ストリーク加算シェーダー）
  // =========================================================================
  const fwTex = trackTex(createFireworkGlowTexture());
  const fwCenterArr = new Float32Array(FIREWORK_PARTICLES * 3);
  const fwColorArr = new Float32Array(FIREWORK_PARTICLES * 4);
  const fwSizeArr = new Float32Array(FIREWORK_PARTICLES * 2);
  const fwVelArr = new Float32Array(FIREWORK_PARTICLES * 3);
  const fwBaseR = new Float32Array(FIREWORK_PARTICLES);
  const fwBaseG = new Float32Array(FIREWORK_PARTICLES);
  const fwBaseB = new Float32Array(FIREWORK_PARTICLES);
  const fwAge = new Float32Array(FIREWORK_PARTICLES);
  const fwLife = new Float32Array(FIREWORK_PARTICLES);
  const fwBaseWidth = new Float32Array(FIREWORK_PARTICLES);
  const fwBaseLength = new Float32Array(FIREWORK_PARTICLES);
  const fwGravity = new Float32Array(FIREWORK_PARTICLES);
  const fwDrag = new Float32Array(FIREWORK_PARTICLES);
  const fwIsHalo = new Uint8Array(FIREWORK_PARTICLES);
  for (let i = 0; i < FIREWORK_PARTICLES; i += 1) {
    fwAge[i] = 99;
    fwLife[i] = 1;
    fwColorArr[i * 4 + 3] = 0;
  }
  let fwCursor = 0;

  const fwGeo = trackGeo(createBaseQuadGeometry());
  const fwCenterAttr = new THREE.InstancedBufferAttribute(fwCenterArr, 3);
  fwCenterAttr.setUsage(THREE.DynamicDrawUsage);
  const fwColorAttr = new THREE.InstancedBufferAttribute(fwColorArr, 4);
  fwColorAttr.setUsage(THREE.DynamicDrawUsage);
  const fwSizeAttr = new THREE.InstancedBufferAttribute(fwSizeArr, 2);
  fwSizeAttr.setUsage(THREE.DynamicDrawUsage);
  const fwVelAttr = new THREE.InstancedBufferAttribute(fwVelArr, 3);
  fwVelAttr.setUsage(THREE.DynamicDrawUsage);
  fwGeo.setAttribute('aCenter', fwCenterAttr);
  fwGeo.setAttribute('aColor', fwColorAttr);
  fwGeo.setAttribute('aSize', fwSizeAttr);
  fwGeo.setAttribute('aVel', fwVelAttr);
  fwGeo.instanceCount = FIREWORK_PARTICLES;

  const fwMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: fwTex } },
      vertexShader: BILLBOARD_VERTEX_SHADER,
      fragmentShader: FIREWORK_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  const fwMesh = new THREE.Mesh(fwGeo, fwMat);
  fwMesh.name = 'CruiseFireworksBillboards';
  fwMesh.frustumCulled = false;
  fwMesh.renderOrder = 22;
  fwMesh.visible = false;
  group.add(fwMesh);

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
  let flashY = 38;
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
    colorHex: number,
    lifeSec: number,
    width: number,
    length: number,
    gravity: number,
    dragPer60: number,
    isHalo = false,
  ): void => {
    const idx = fwCursor;
    fwCursor = (fwCursor + 1) % FIREWORK_PARTICLES;
    fwCenterArr[idx * 3] = x;
    fwCenterArr[idx * 3 + 1] = y;
    fwCenterArr[idx * 3 + 2] = z;
    fwVelArr[idx * 3] = vx;
    fwVelArr[idx * 3 + 1] = vy;
    fwVelArr[idx * 3 + 2] = vz;
    fwAge[idx] = 0;
    fwLife[idx] = lifeSec;
    fwBaseWidth[idx] = width;
    fwBaseLength[idx] = length;
    fwGravity[idx] = gravity;
    fwDrag[idx] = dragPer60;
    fwIsHalo[idx] = isHalo ? 1 : 0;
    _flashColorScratch.setHex(colorHex);
    fwBaseR[idx] = _flashColorScratch.r;
    fwBaseG[idx] = _flashColorScratch.g;
    fwBaseB[idx] = _flashColorScratch.b;
    fwColorArr[idx * 4] = _flashColorScratch.r;
    fwColorArr[idx * 4 + 1] = _flashColorScratch.g;
    fwColorArr[idx * 4 + 2] = _flashColorScratch.b;
    fwColorArr[idx * 4 + 3] = isHalo ? 0.85 : 1.0;
    fwSizeArr[idx * 2] = width;
    fwSizeArr[idx * 2 + 1] = length;
  };

  const triggerFireworkBurst = (
    spec: FireworkShellSchedule,
    bx: number,
    bz: number,
  ): void => {
    const by = spec.burstY;

    // 破裂瞬間の大迫力ブルームフラッシュ（1枚の大径ビルボード）
    spawnFireworkParticle(
      bx,
      by,
      bz,
      0,
      0.5,
      0,
      spec.colorHexA,
      0.46,
      spec.radius * 1.15,
      spec.radius * 1.15,
      0,
      0.99,
      true,
    );

    const count = spec.starCount;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const isWillow = spec.style === 'willow';
    const isDoubleRing = spec.style === 'double_ring';

    for (let i = 0; i < count; i += 1) {
      const yNorm = 1 - (i / Math.max(1, count - 1)) * 2;
      const radAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * i;
      const isInner = isDoubleRing ? i % 3 === 0 : i % 4 === 0;

      const speedBase = isInner
        ? 0.54
        : 0.96 + ((i * 19) % 11) * 0.016;
      const speed = speedBase * spec.radius * (isWillow ? 0.78 : 0.96);
      const vx = Math.cos(theta) * radAtY * speed;
      const vy = yNorm * speed + (isWillow ? 1.8 : 2.6);
      const vz = Math.sin(theta) * radAtY * speed;

      const life = isWillow
        ? 2.85 + ((i * 7) % 5) * 0.16
        : isInner
          ? 1.95
          : 2.35 + ((i * 7) % 5) * 0.14;
      const w = isWillow ? 1.55 : isInner ? 1.95 : 2.15;
      const len = isWillow ? 4.8 : isInner ? 2.6 : 4.2;
      const grav = isWillow ? 3.8 : 4.6;
      const drag = isWillow ? 0.955 : 0.968;

      spawnFireworkParticle(
        bx,
        by,
        bz,
        vx,
        vy,
        vz,
        isInner ? spec.colorHexB : spec.colorHexA,
        life,
        w,
        len,
        grav,
        drag,
        false,
      );
    }

    flashX = bx;
    flashY = by;
    flashZ = bz;
    flashColor.setHex(spec.colorHexA);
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
    sprayMesh.visible = false;
    rippleMesh.visible = false;
    fwMesh.visible = false;
    fwLight.visible = false;
    fwLight.intensity = 0;
    flashIntensity = 0;
    whaleCall1Fired = false;
    whaleBreachSplashFired = false;
    whaleSpoutAccum = 0;
    dolphinPrevAboveWater.fill(0);
    for (let i = 0; i < shells.length; i += 1) {
      shells[i].state = 'idle';
      shells[i].timer = 0;
      shells[i].trailAccum = 0;
    }
    for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
      sprayAge[i] = 99;
      sprayColorArr[i * 4 + 3] = 0;
    }
    for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
      rippleAge[i] = 99;
      rippleColorArr[i * 4 + 3] = 0;
    }
    for (let i = 0; i < FIREWORK_PARTICLES; i += 1) {
      fwAge[i] = 99;
      fwColorArr[i * 4 + 3] = 0;
    }
    sprayColorAttr.needsUpdate = true;
    rippleColorAttr.needsUpdate = true;
    fwColorAttr.needsUpdate = true;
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
                0.86,
                10.4,
              );
            }
            spawnRipple(wx, wz, 6.8, 1.75);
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

      // 2) 後半ハイライト：巨大シロナガスクジラ（船の正面〜斜め前 44..51m に常に美しく配置）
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

        let offsetY = -5.2;
        let pitch = 0;
        let roll = 0;

        if (u < 0.28) {
          // 第1幕：浮上＆豪快な白い潮吹き（0.00..0.28）
          const t = u / 0.28;
          const arch = Math.sin(t * Math.PI);
          offsetY = -3.8 + arch * 5.4;
          pitch = -Math.cos(t * Math.PI) * 0.22;
          if (!whaleCall1Fired && t > 0.14) {
            whaleCall1Fired = true;
            audioHooks?.onWhaleCall?.();
          }
          if (t > 0.18 && t < 0.78) {
            whaleSpoutAccum += safeDt;
            if (whaleSpoutAccum >= 0.04) {
              whaleSpoutAccum = 0;
              const spoutX = wx + wSin * 5.6;
              const spoutZ = wz + wCos * 5.6;
              for (let k = 0; k < 3; k += 1) {
                const spread = (k - 1) * 1.15;
                spawnSpray(
                  spoutX + wCos * spread * 0.35,
                  waveY + Math.max(0.4, offsetY + 1.9),
                  spoutZ - wSin * spread * 0.35,
                  wCos * spread * 1.2 + (Math.random() - 0.5) * 0.8,
                  10.8 + Math.random() * 3.2,
                  -wSin * spread * 1.2 + (Math.random() - 0.5) * 0.8,
                  1.35 + Math.random() * 0.35,
                  1.9,
                  5.2,
                  0.92,
                  6.8,
                );
              }
            }
          }
        } else if (u < 0.68) {
          // 第2幕：大迫力のブリーチング（海面から +11.5m 大跳躍 → 豪快着水！）
          const t = (u - 0.28) / 0.4;
          if (t < 0.14) {
            offsetY = -4.2 - Math.sin((t / 0.14) * Math.PI) * 2.1;
            pitch = -0.34;
          } else if (t < 0.78) {
            const jt = (t - 0.14) / 0.64;
            const arc = Math.sin(jt * Math.PI);
            offsetY = -4.8 + Math.pow(arc, 0.84) * 16.3;
            pitch = -0.82 + jt * 1.62;
            roll = Math.sin(jt * Math.PI) * 0.48;
            if (jt < 0.26 && Math.random() < 0.72) {
              spawnSpray(
                wx + (Math.random() - 0.5) * 4.5,
                waveY + 0.5,
                wz + (Math.random() - 0.5) * 4.5,
                (Math.random() - 0.5) * 5.2,
                6.2 + Math.random() * 4.6,
                (Math.random() - 0.5) * 5.2,
                1.1,
                1.8,
                4.6,
                0.86,
                9.2,
              );
            }
          } else {
            const st = (t - 0.78) / 0.22;
            offsetY = -4.8 - st * 1.6;
            pitch = 0.64 * (1 - st);
            if (!whaleBreachSplashFired) {
              whaleBreachSplashFired = true;
              audioHooks?.onWhaleSplash?.();
              for (let s = 0; s < 64; s += 1) {
                const ang = (s / 64) * Math.PI * 2;
                const rad = 2.6 + (s % 5) * 1.25;
                const spd = 2.4 + ((s * 29) % 13) * 0.45;
                spawnSpray(
                  wx + Math.cos(ang) * rad,
                  waveY + 0.45,
                  wz + Math.sin(ang) * rad,
                  Math.cos(ang) * spd,
                  8.2 + ((s * 17) % 11) * 0.95,
                  Math.sin(ang) * spd,
                  1.4 + ((s * 13) % 6) * 0.2,
                  2.1,
                  5.6,
                  0.92,
                  8.8,
                );
              }
              spawnRipple(wx, wz, 28.0, 3.4);
              spawnRipple(wx + 2.8, wz - 2.2, 20.0, 2.7);
            }
          }
        } else {
          // 第3幕：再浮上・潮吹き → 巨大な尾びれを掲げて潜水
          const t = (u - 0.68) / 0.32;
          const dive = Math.sin(t * Math.PI);
          offsetY = -4.6 + dive * 4.8 - t * 2.1;
          pitch = t < 0.42 ? -0.18 : 0.72 * ((t - 0.42) / 0.58);
          if (t > 0.1 && t < 0.45) {
            whaleSpoutAccum += safeDt;
            if (whaleSpoutAccum >= 0.05) {
              whaleSpoutAccum = 0;
              const spoutX = wx + wSin * 5.4;
              const spoutZ = wz + wCos * 5.4;
              spawnSpray(
                spoutX,
                waveY + Math.max(0.4, offsetY + 1.8),
                spoutZ,
                (Math.random() - 0.5) * 1.4,
                9.8 + Math.random() * 2.8,
                (Math.random() - 0.5) * 1.4,
                1.28,
                1.9,
                5.0,
                0.9,
                6.8,
              );
            }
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
    // B. 夜景＆打ち上げ花火クルーズ演出（船正面基準 30..44m 高度・視界完全保証）
    // -----------------------------------------------------------------------
    if (courseId === 'night_fireworks') {
      const riseDuration = 0.95;
      for (let i = 0; i < shells.length; i += 1) {
        const sh = shells[i];
        const spec = FIREWORK_SCHEDULE[sh.scheduleIndex];
        if (sh.state === 'idle' && progress01 >= spec.launchProgress01) {
          sh.state = 'rising';
          sh.timer = 0;
          sh.trailAccum = 0;
          // 打ち上げ瞬間に船の進行方向正面へ固定（どの進捗でも見上げず正面にド迫力展開）
          sh.launchX = shipPos.x + fwdX * spec.fwdDistM + rightX * spec.sideOffsetM;
          sh.launchZ = shipPos.z + fwdZ * spec.fwdDistM + rightZ * spec.sideOffsetM;
          audioHooks?.onFireworkLaunch?.();
        } else if (sh.state === 'rising') {
          sh.timer += safeDt;
          const r01 = Math.min(1, sh.timer / riseDuration);
          const easeOut = 1 - (1 - r01) * (1 - r01);
          const curY =
            TAKESHIBA_WATER_Y +
            1.5 +
            (spec.burstY - (TAKESHIBA_WATER_Y + 1.5)) * easeOut;

          sh.trailAccum += safeDt;
          if (sh.trailAccum >= 0.032) {
            sh.trailAccum = 0;
            // 輝く打ち上げ弾頭
            spawnFireworkParticle(
              sh.launchX,
              curY,
              sh.launchZ,
              (Math.random() - 0.5) * 0.6,
              18.0,
              (Math.random() - 0.5) * 0.6,
              0xfff7d6,
              0.16,
              2.8,
              5.4,
              0,
              0.99,
            );
            // ヒューッと尾を引く黄金スパーク
            spawnFireworkParticle(
              sh.launchX + (Math.random() - 0.5) * 0.45,
              curY - 0.8,
              sh.launchZ + (Math.random() - 0.5) * 0.45,
              (Math.random() - 0.5) * 1.4,
              -3.5,
              (Math.random() - 0.5) * 1.4,
              0xffd27d,
              0.55,
              1.3,
              3.4,
              2.0,
              0.96,
            );
          }
          if (sh.timer >= riseDuration) {
            sh.state = 'burst';
            triggerFireworkBurst(spec, sh.launchX, sh.launchZ);
            audioHooks?.onFireworkBurst?.(spec.radius >= 22 ? 1.0 : 0.8);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // C. 水しぶき・波紋リング・花火ビルボード物理更新（毎フレームGCゼロ）
    // -----------------------------------------------------------------------
    let anySpray = false;
    for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
      if (sprayAge[i] >= sprayLife[i]) continue;
      sprayAge[i] += safeDt;
      if (sprayAge[i] >= sprayLife[i]) {
        sprayColorArr[i * 4 + 3] = 0;
        continue;
      }
      anySpray = true;
      const t = sprayAge[i] / sprayLife[i];
      const life01 = 1 - t;
      sprayVy[i] -= sprayGravity[i] * safeDt;
      sprayCenterArr[i * 3] += sprayVx[i] * safeDt;
      sprayCenterArr[i * 3 + 1] += sprayVy[i] * safeDt;
      sprayCenterArr[i * 3 + 2] += sprayVz[i] * safeDt;
      const damp = Math.pow(0.985, safeDt * 60);
      sprayVx[i] *= damp;
      sprayVz[i] *= damp;

      const sz =
        sprayStartSize[i] +
        (sprayEndSize[i] - sprayStartSize[i]) * Math.pow(t, 0.72);
      spraySizeArr[i * 2] = sz;
      spraySizeArr[i * 2 + 1] = sz;
      sprayColorArr[i * 4 + 3] = sprayBaseAlpha[i] * life01 * life01;
    }
    sprayMesh.visible = anySpray;
    if (anySpray) {
      sprayCenterAttr.needsUpdate = true;
      sprayColorAttr.needsUpdate = true;
      spraySizeAttr.needsUpdate = true;
    }

    let anyRipple = false;
    for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
      if (rippleAge[i] >= rippleLife[i]) continue;
      rippleAge[i] += safeDt;
      if (rippleAge[i] >= rippleLife[i]) {
        rippleColorArr[i * 4 + 3] = 0;
        continue;
      }
      anyRipple = true;
      const t = rippleAge[i] / rippleLife[i];
      const easeOut = 1 - (1 - t) * (1 - t);
      const diam = 1.6 + rippleMaxScale[i] * easeOut;
      const wy =
        TAKESHIBA_WATER_Y +
        sampleTakeshibaOceanWaveOffset(rippleX[i], rippleZ[i], oceanTimeSec) +
        0.14;
      rippleCenterArr[i * 3] = rippleX[i];
      rippleCenterArr[i * 3 + 1] = wy;
      rippleCenterArr[i * 3 + 2] = rippleZ[i];
      rippleSizeArr[i * 2] = diam;
      rippleSizeArr[i * 2 + 1] = diam;
      rippleColorArr[i * 4 + 3] = (1 - t) * (1 - t) * 0.86;
    }
    rippleMesh.visible = anyRipple;
    if (anyRipple) {
      rippleCenterAttr.needsUpdate = true;
      rippleColorAttr.needsUpdate = true;
      rippleSizeAttr.needsUpdate = true;
    }

    let anyFirework = false;
    for (let i = 0; i < FIREWORK_PARTICLES; i += 1) {
      if (fwAge[i] >= fwLife[i]) continue;
      fwAge[i] += safeDt;
      if (fwAge[i] >= fwLife[i]) {
        fwColorArr[i * 4 + 3] = 0;
        continue;
      }
      anyFirework = true;
      const t = fwAge[i] / fwLife[i];
      const life01 = 1 - t;
      const baseIdx = i * 3;
      fwVelArr[baseIdx + 1] -= fwGravity[i] * safeDt;
      const drag = Math.pow(fwDrag[i], safeDt * 60);
      fwVelArr[baseIdx] *= drag;
      fwVelArr[baseIdx + 2] *= drag;
      fwCenterArr[baseIdx] += fwVelArr[baseIdx] * safeDt;
      fwCenterArr[baseIdx + 1] += fwVelArr[baseIdx + 1] * safeDt;
      fwCenterArr[baseIdx + 2] += fwVelArr[baseIdx + 2] * safeDt;

      if (fwIsHalo[i] === 1) {
        const sc = 0.65 + t * 0.9;
        fwSizeArr[i * 2] = fwBaseWidth[i] * sc;
        fwSizeArr[i * 2 + 1] = fwBaseLength[i] * sc;
        fwColorArr[i * 4] = fwBaseR[i];
        fwColorArr[i * 4 + 1] = fwBaseG[i];
        fwColorArr[i * 4 + 2] = fwBaseB[i];
        fwColorArr[i * 4 + 3] = life01 * life01 * 0.78;
      } else {
        const twinkle =
          life01 < 0.45 ? 0.58 + 0.42 * Math.sin(oceanTimeSec * 28 + i * 3.7) : 1.0;
        const sizeFade = 0.45 + 0.55 * life01;
        fwSizeArr[i * 2] = fwBaseWidth[i] * sizeFade;
        fwSizeArr[i * 2 + 1] = fwBaseLength[i] * (0.4 + 0.6 * life01);
        fwColorArr[i * 4] = fwBaseR[i];
        fwColorArr[i * 4 + 1] = fwBaseG[i];
        fwColorArr[i * 4 + 2] = fwBaseB[i];
        fwColorArr[i * 4 + 3] = Math.pow(life01, 0.68) * twinkle;
      }
    }
    fwMesh.visible = anyFirework;
    if (anyFirework) {
      fwCenterAttr.needsUpdate = true;
      fwColorAttr.needsUpdate = true;
      fwSizeAttr.needsUpdate = true;
      fwVelAttr.needsUpdate = true;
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
