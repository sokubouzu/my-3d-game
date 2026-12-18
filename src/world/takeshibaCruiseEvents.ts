import * as THREE from 'three';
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
const SPRAY_PARTICLES = 180;
const RIPPLE_SLOTS = 12;
const FIREWORK_PARTICLES = 320;

const _dummy = new THREE.Object3D();
const _flashColorScratch = new THREE.Color();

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
 * 流線型の立体イルカモデル（Lathe胴体＋背びれ＋胸びれ＋横尾びれ・ツートン頂点カラー・1 DC）。
 * +Z が頭（吻）、+Y が背中、全長約 2.65m。
 */
function createSculptedDolphinGeometry(): THREE.BufferGeometry {
  // LatheGeometry は Y 軸回転体。後で +90° X 回転して +Z を頭方向へ揃える
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -1.35), // 尾柄付け根
    new THREE.Vector2(0.08, -1.05),
    new THREE.Vector2(0.15, -0.72),
    new THREE.Vector2(0.24, -0.32),
    new THREE.Vector2(0.31, 0.08), // 胴体最大部
    new THREE.Vector2(0.30, 0.42),
    new THREE.Vector2(0.25, 0.72), // メロン額部
    new THREE.Vector2(0.16, 0.94),
    new THREE.Vector2(0.09, 1.08), // 吻付け根
    new THREE.Vector2(0.055, 1.24),
    new THREE.Vector2(0.01, 1.32), // 吻先
  ];
  const body = new THREE.LatheGeometry(profile, 14);
  body.rotateX(Math.PI * 0.5);
  body.scale(0.88, 1.06, 1.0);
  body.computeVertexNormals();

  // 鎌形の背びれ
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

  // 左右の胸びれ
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

  // 横長の三日月尾びれ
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
    // 尾びれ・背びれ先端は少し締まった濃青グレーに
    if (z < -1.1 || y > 0.34) {
      out.lerp(dorsalCol, 0.55);
    }
  });
}

/**
 * 大迫力の立体ザトウクジラ風モデル（全長約 17.5m・長い翼状胸びれ・広大な尾びれ・腹側畝ツートン）。
 * +Z が頭方向、+Y が背中。
 */
function createSculptedHumpbackWhaleGeometry(): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.04, -8.8), // 尾柄先端
    new THREE.Vector2(0.45, -7.2),
    new THREE.Vector2(0.88, -5.0),
    new THREE.Vector2(1.42, -2.5),
    new THREE.Vector2(1.92, 0.2), // 胴体最大部
    new THREE.Vector2(2.02, 2.8), // 喉・胸部
    new THREE.Vector2(1.82, 5.1),
    new THREE.Vector2(1.38, 6.8), // 幅広の頭
    new THREE.Vector2(0.85, 8.0),
    new THREE.Vector2(0.18, 8.65),
  ];
  const body = new THREE.LatheGeometry(profile, 18);
  body.rotateX(Math.PI * 0.5);
  body.scale(1.06, 0.88, 1.0);
  body.computeVertexNormals();

  // 小さな背びれコブ（ザトウクジラ特徴）
  const humpShape = new THREE.Shape();
  humpShape.moveTo(0, 0);
  humpShape.quadraticCurveTo(0.45, 0.72, -0.35, 0.82);
  humpShape.quadraticCurveTo(-1.05, 0.45, -1.55, 0);
  humpShape.closePath();
  const hump = new THREE.ExtrudeGeometry(humpShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  hump.translate(0, 0, -0.14);
  hump.rotateY(Math.PI * 0.5);
  hump.translate(0, 1.25, -2.35);

  // ザトウクジラ特有の長い翼状胸びれ（左右各 ~4.6m）
  const pecShape = new THREE.Shape();
  pecShape.moveTo(0, 0);
  pecShape.quadraticCurveTo(1.8, -0.25, 4.4, -1.85);
  pecShape.quadraticCurveTo(3.9, -2.55, 2.4, -2.05);
  pecShape.quadraticCurveTo(1.1, -1.55, 0, -1.05);
  pecShape.closePath();
  const makePectoral = (side: -1 | 1): THREE.BufferGeometry => {
    const f = new THREE.ExtrudeGeometry(pecShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    f.translate(0, 0, -0.11);
    f.rotateX(Math.PI * 0.44);
    f.rotateZ(-0.18);
    if (side < 0) {
      f.scale(-1, 1, 1);
      f.computeVertexNormals();
    }
    f.translate(side * 1.55, -0.35, 2.35);
    return f;
  };

  // 広大な水平尾びれ（翼幅約 5.6m・中央ノッチ付き）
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

  const merged = mergeSimpleGeometries(
    [body, hump, makePectoral(1), makePectoral(-1), tail],
    true,
  );

  const backCol = new THREE.Color(0x1b2b3e);
  const sideCol = new THREE.Color(0x334b63);
  const bellyCol = new THREE.Color(0xd2dde8);
  const whitePecCol = new THREE.Color(0xe6eef5);

  return paintGeometryVertexColors(merged, (x, y, z, out) => {
    const absX = Math.abs(x);
    // 長い胸びれの下面は明るい白模様（ザトウクジラ特徴）
    if (absX > 2.25 && y < 0.05 && z > -1.0 && z < 4.0) {
      out.copy(whitePecCol);
      return;
    }
    const t = Math.max(0, Math.min(1, (y + 1.35) / 2.65));
    if (t < 0.36) {
      // 喉〜腹の縦ひだ模様をほのかに表現
      const pleat = 0.92 + 0.08 * Math.sin(x * 9.5);
      out.copy(bellyCol).lerp(sideCol, t / 0.36).multiplyScalar(pleat);
    } else {
      out.copy(sideCol).lerp(backCol, (t - 0.36) / 0.64);
    }
  });
}

function createRadialSoftDotTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba: string,
): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 1, h, h, h - 1);
    grad.addColorStop(0.0, innerRgba);
    grad.addColorStop(0.42, midRgba);
    grad.addColorStop(1.0, outerRgba);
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
    const grad = ctx.createRadialGradient(h, h, h * 0.42, h, h, h - 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.48, 'rgba(224,246,255,0.22)');
    grad.addColorStop(0.72, 'rgba(255,255,255,0.88)');
    grad.addColorStop(0.88, 'rgba(186,230,253,0.42)');
    grad.addColorStop(1.0, 'rgba(186,230,253,0.0)');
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

interface DolphinLaneSpec {
  readonly sideOffsetM: number;
  readonly forwardOffsetM: number;
  readonly phaseOffset: number;
  readonly freq: number;
  readonly jumpHeightM: number;
  readonly scale: number;
}

const DOLPHIN_LANES: readonly DolphinLaneSpec[] = [
  { sideOffsetM: 11.5, forwardOffsetM: 15.0, phaseOffset: 0.0, freq: 2.35, jumpHeightM: 2.35, scale: 1.08 },
  { sideOffsetM: 16.5, forwardOffsetM: 9.0, phaseOffset: 1.75, freq: 2.15, jumpHeightM: 2.1, scale: 0.94 },
  { sideOffsetM: -11.5, forwardOffsetM: 13.5, phaseOffset: 3.1, freq: 2.42, jumpHeightM: 2.45, scale: 1.02 },
  { sideOffsetM: -16.8, forwardOffsetM: 18.5, phaseOffset: 4.55, freq: 2.22, jumpHeightM: 2.0, scale: 0.9 },
];

interface FireworkShellSchedule {
  readonly launchProgress01: number;
  readonly x: number;
  readonly z: number;
  readonly burstY: number;
  readonly colorHexA: number;
  readonly colorHexB: number;
  readonly radius: number;
  readonly starCount: number;
}

const FIREWORK_SCHEDULE: readonly FireworkShellSchedule[] = [
  { launchProgress01: 0.37, x: -45, z: -202, burstY: 48, colorHexA: 0xffd166, colorHexB: 0xfff3b0, radius: 18, starCount: 34 },
  { launchProgress01: 0.43, x: 5, z: -206, burstY: 54, colorHexA: 0xff5ca8, colorHexB: 0xffd6ec, radius: 21, starCount: 38 },
  { launchProgress01: 0.49, x: 52, z: -204, burstY: 50, colorHexA: 0x38e8ff, colorHexB: 0xbaf6ff, radius: 19, starCount: 36 },
  { launchProgress01: 0.55, x: -18, z: -208, burstY: 58, colorHexA: 0xff6b35, colorHexB: 0xffe066, radius: 22, starCount: 38 },
  { launchProgress01: 0.61, x: 82, z: -198, burstY: 52, colorHexA: 0x4ade80, colorHexB: 0xd9f99d, radius: 20, starCount: 36 },
  { launchProgress01: 0.67, x: 32, z: -210, burstY: 60, colorHexA: 0xc084fc, colorHexB: 0xf5d0fe, radius: 22, starCount: 38 },
  { launchProgress01: 0.73, x: 96, z: -194, burstY: 54, colorHexA: 0xfbbf24, colorHexB: 0xff70a6, radius: 21, starCount: 36 },
  // フィナーレ同時連続2発
  { launchProgress01: 0.785, x: 18, z: -205, burstY: 63, colorHexA: 0xff4d6d, colorHexB: 0xffe66d, radius: 25, starCount: 42 },
  { launchProgress01: 0.805, x: 74, z: -200, burstY: 65, colorHexA: 0x38bdf8, colorHexB: 0xfde047, radius: 26, starCount: 44 },
];

/**
 * PHASE 6-BAYSIDE-OCEAN1: 2大イベントクルーズ（イルカ＆クジラ／夜景＆打ち上げ花火）専用3D演出システム。
 * - 非クルーズ時・竹芝非滞在時は group.visible = false かつ更新ゼロで CPU/GPU 負荷完全ゼロ。
 * - イルカ4頭 InstancedMesh (1 DC) + クジラ (1 DC) + 水しぶき/潮吹き Points (1 DC) + 波紋リング InstancedMesh (1 DC)
 *   + 打ち上げ花火 Points (1 DC) + 軽量花火フラッシュ PointLight 1基（爆発時のみ点灯）。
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
  // 1. イルカの群れ（4頭 InstancedMesh・1 DC）
  // =========================================================================
  const dolphinGeo = trackGeo(createSculptedDolphinGeometry());
  const dolphinMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 0.92,
    }),
  );
  const dolphinInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(dolphinGeo, dolphinMat, DOLPHIN_COUNT);
  dolphinInst.name = 'CruiseDolphinPodInst';
  dolphinInst.castShadow = false;
  dolphinInst.receiveShadow = false;
  dolphinInst.frustumCulled = false;
  dolphinInst.visible = false;
  group.add(dolphinInst);

  const dolphinPrevAboveWater = new Uint8Array(DOLPHIN_COUNT);

  // =========================================================================
  // 2. 巨大ザトウクジラ（1 DC）
  // =========================================================================
  const whaleGeo = trackGeo(createSculptedHumpbackWhaleGeometry());
  const whaleMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.3,
      metalness: 0.06,
      envMapIntensity: 0.88,
    }),
  );
  const whaleMesh = new THREE.Mesh(whaleGeo, whaleMat);
  whaleMesh.name = 'CruiseHumpbackWhale';
  whaleMesh.castShadow = false;
  whaleMesh.receiveShadow = false;
  whaleMesh.frustumCulled = false;
  whaleMesh.visible = false;
  group.add(whaleMesh);

  let whaleCall1Fired = false;
  let whaleBreachSplashFired = false;
  let whaleSpoutAccum = 0;

  // =========================================================================
  // 3. 水しぶき・クジラ潮吹きパーティクル（1 DC Points・ゼロアロケーション）
  // =========================================================================
  const sprayTex = trackTex(
    createRadialSoftDotTexture(
      'rgba(255, 255, 255, 0.95)',
      'rgba(218, 244, 255, 0.62)',
      'rgba(180, 228, 255, 0.0)',
    ),
  );
  const sprayPos = new Float32Array(SPRAY_PARTICLES * 3);
  const sprayCol = new Float32Array(SPRAY_PARTICLES * 3);
  const sprayVx = new Float32Array(SPRAY_PARTICLES);
  const sprayVy = new Float32Array(SPRAY_PARTICLES);
  const sprayVz = new Float32Array(SPRAY_PARTICLES);
  const sprayAge = new Float32Array(SPRAY_PARTICLES);
  const sprayLife = new Float32Array(SPRAY_PARTICLES);
  for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
    sprayAge[i] = 99;
    sprayLife[i] = 1;
    sprayPos[i * 3 + 1] = TAKESHIBA_WATER_Y - 20;
  }
  let sprayCursor = 0;

  const sprayGeo = trackGeo(new THREE.BufferGeometry());
  const sprayPosAttr = new THREE.BufferAttribute(sprayPos, 3);
  sprayPosAttr.setUsage(THREE.DynamicDrawUsage);
  const sprayColAttr = new THREE.BufferAttribute(sprayCol, 3);
  sprayColAttr.setUsage(THREE.DynamicDrawUsage);
  sprayGeo.setAttribute('position', sprayPosAttr);
  sprayGeo.setAttribute('color', sprayColAttr);

  const sprayMat = trackMat(
    new THREE.PointsMaterial({
      map: sprayTex,
      size: 2.8,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.name = 'CruiseMarineSprayPoints';
  sprayPoints.frustumCulled = false;
  sprayPoints.visible = false;
  group.add(sprayPoints);

  const spawnSpray = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    lifeSec: number,
  ): void => {
    const idx = sprayCursor;
    sprayCursor = (sprayCursor + 1) % SPRAY_PARTICLES;
    sprayPos[idx * 3] = x;
    sprayPos[idx * 3 + 1] = y;
    sprayPos[idx * 3 + 2] = z;
    sprayVx[idx] = vx;
    sprayVy[idx] = vy;
    sprayVz[idx] = vz;
    sprayAge[idx] = 0;
    sprayLife[idx] = lifeSec;
    sprayCol[idx * 3] = 0.94;
    sprayCol[idx * 3 + 1] = 0.98;
    sprayCol[idx * 3 + 2] = 1.0;
  };

  // =========================================================================
  // 4. 水面波紋リング（InstancedMesh 12 スロット・1 DC）
  // =========================================================================
  const rippleTex = trackTex(createRippleRingTexture());
  const rippleGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: rippleTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const rippleInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >(rippleGeo, rippleMat, RIPPLE_SLOTS);
  rippleInst.name = 'CruiseWaterRipplesInst';
  rippleInst.frustumCulled = false;
  rippleInst.visible = false;
  group.add(rippleInst);

  const rippleX = new Float32Array(RIPPLE_SLOTS);
  const rippleZ = new Float32Array(RIPPLE_SLOTS);
  const rippleAge = new Float32Array(RIPPLE_SLOTS);
  const rippleMaxScale = new Float32Array(RIPPLE_SLOTS);
  const rippleLife = new Float32Array(RIPPLE_SLOTS);
  for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
    rippleAge[i] = 99;
    rippleLife[i] = 1;
    rippleMaxScale[i] = 1;
  }
  let rippleCursor = 0;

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
  };

  // =========================================================================
  // 5. 東京湾 打ち上げ花火パーティクル（1 DC Additive Points）＆1 PointLight
  // =========================================================================
  const fwTex = trackTex(
    createRadialSoftDotTexture(
      'rgba(255, 255, 255, 1.0)',
      'rgba(255, 240, 200, 0.72)',
      'rgba(255, 180, 100, 0.0)',
    ),
  );
  const fwPos = new Float32Array(FIREWORK_PARTICLES * 3);
  const fwCol = new Float32Array(FIREWORK_PARTICLES * 3);
  const fwBaseR = new Float32Array(FIREWORK_PARTICLES);
  const fwBaseG = new Float32Array(FIREWORK_PARTICLES);
  const fwBaseB = new Float32Array(FIREWORK_PARTICLES);
  const fwVx = new Float32Array(FIREWORK_PARTICLES);
  const fwVy = new Float32Array(FIREWORK_PARTICLES);
  const fwVz = new Float32Array(FIREWORK_PARTICLES);
  const fwAge = new Float32Array(FIREWORK_PARTICLES);
  const fwLife = new Float32Array(FIREWORK_PARTICLES);
  for (let i = 0; i < FIREWORK_PARTICLES; i += 1) {
    fwAge[i] = 99;
    fwLife[i] = 1;
    fwPos[i * 3 + 1] = -999;
  }
  let fwCursor = 0;

  const fwGeo = trackGeo(new THREE.BufferGeometry());
  const fwPosAttr = new THREE.BufferAttribute(fwPos, 3);
  fwPosAttr.setUsage(THREE.DynamicDrawUsage);
  const fwColAttr = new THREE.BufferAttribute(fwCol, 3);
  fwColAttr.setUsage(THREE.DynamicDrawUsage);
  fwGeo.setAttribute('position', fwPosAttr);
  fwGeo.setAttribute('color', fwColAttr);

  const fwMat = trackMat(
    new THREE.PointsMaterial({
      map: fwTex,
      size: 5.2,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const fwPoints = new THREE.Points(fwGeo, fwMat);
  fwPoints.name = 'CruiseFireworksPoints';
  fwPoints.frustumCulled = false;
  fwPoints.visible = false;
  group.add(fwPoints);

  const fwLight = new THREE.PointLight(0xffcc66, 0, 260, 1.2);
  fwLight.castShadow = false;
  fwLight.visible = false;
  group.add(fwLight);

  interface ActiveShell {
    scheduleIndex: number;
    state: 'idle' | 'rising' | 'burst';
    timer: number;
    trailAccum: number;
  }
  const shells: ActiveShell[] = FIREWORK_SCHEDULE.map((_, idx) => ({
    scheduleIndex: idx,
    state: 'idle',
    timer: 0,
    trailAccum: 0,
  }));

  let flashX = 0;
  let flashY = 52;
  let flashZ = -200;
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
  ): void => {
    const idx = fwCursor;
    fwCursor = (fwCursor + 1) % FIREWORK_PARTICLES;
    fwPos[idx * 3] = x;
    fwPos[idx * 3 + 1] = y;
    fwPos[idx * 3 + 2] = z;
    fwVx[idx] = vx;
    fwVy[idx] = vy;
    fwVz[idx] = vz;
    fwAge[idx] = 0;
    fwLife[idx] = lifeSec;
    _flashColorScratch.setHex(colorHex);
    fwBaseR[idx] = _flashColorScratch.r;
    fwBaseG[idx] = _flashColorScratch.g;
    fwBaseB[idx] = _flashColorScratch.b;
    fwCol[idx * 3] = _flashColorScratch.r;
    fwCol[idx * 3 + 1] = _flashColorScratch.g;
    fwCol[idx * 3 + 2] = _flashColorScratch.b;
  };

  const triggerFireworkBurst = (spec: FireworkShellSchedule): void => {
    // 菊型・二重リングの花火星を一気に展開（フィボナッチ球面配置でムラなく豪華）
    const count = spec.starCount;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i += 1) {
      const yNorm = 1 - (i / Math.max(1, count - 1)) * 2;
      const radAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * i;
      const isInner = i % 3 === 0;
      const speed =
        (isInner ? 0.56 : 0.94 + ((i * 19) % 11) * 0.018) * spec.radius * 0.85;
      const vx = Math.cos(theta) * radAtY * speed;
      const vy = yNorm * speed + 2.4;
      const vz = Math.sin(theta) * radAtY * speed;
      spawnFireworkParticle(
        spec.x,
        spec.burstY,
        spec.z,
        vx,
        vy,
        vz,
        isInner ? spec.colorHexB : spec.colorHexA,
        isInner ? 1.85 : 2.45 + ((i * 7) % 5) * 0.14,
      );
    }

    flashX = spec.x;
    flashY = spec.burstY;
    flashZ = spec.z;
    flashColor.setHex(spec.colorHexA);
    flashIntensity = 1.35;
    fwLight.position.set(spec.x, spec.burstY, spec.z);
    fwLight.color.copy(flashColor);
    fwLight.intensity = 18.0;
    fwLight.visible = true;
  };

  let lastCruiseActive = false;

  const reset = (): void => {
    group.visible = false;
    dolphinInst.visible = false;
    whaleMesh.visible = false;
    sprayPoints.visible = false;
    rippleInst.visible = false;
    fwPoints.visible = false;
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
      sprayPos[i * 3 + 1] = TAKESHIBA_WATER_Y - 20;
    }
    for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
      rippleAge[i] = 99;
    }
    for (let i = 0; i < FIREWORK_PARTICLES; i += 1) {
      fwAge[i] = 99;
      fwPos[i * 3 + 1] = -999;
    }
    sprayPosAttr.needsUpdate = true;
    fwPosAttr.needsUpdate = true;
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

    // -----------------------------------------------------------------------
    // A. イルカ・クジラ ウォッチング演出
    // -----------------------------------------------------------------------
    if (courseId === 'wildlife') {
      // 1) 前半：イルカの群れ並走＆連続ジャンプ（progress 0.15 .. 0.45）
      const dolphinsActive = progress01 >= 0.15 && progress01 <= 0.45;
      dolphinInst.visible = dolphinsActive;
      if (dolphinsActive) {
        const entryFade = Math.min(1, (progress01 - 0.15) / 0.045);
        const exitFade = Math.min(1, (0.45 - progress01) / 0.045);
        const envelope = Math.min(entryFade, exitFade);

        const fwdX = Math.sin(shipYaw);
        const fwdZ = Math.cos(shipYaw);
        const rightX = Math.cos(shipYaw);
        const rightZ = -Math.sin(shipYaw);

        for (let i = 0; i < DOLPHIN_COUNT; i += 1) {
          const lane = DOLPHIN_LANES[i];
          const phase = oceanTimeSec * lane.freq + lane.phaseOffset;
          const sinP = Math.sin(phase);
          const cosP = Math.cos(phase);

          // 船の進行方向に合わせて前後にもわずかに泳ぎ進む
          const surge = Math.sin(phase * 0.5) * 3.2;
          const lateral = lane.sideOffsetM + Math.cos(phase * 0.45) * 1.4;
          const wx = shipPos.x + fwdX * (lane.forwardOffsetM + surge) + rightX * lateral;
          const wz = shipPos.z + fwdZ * (lane.forwardOffsetM + surge) + rightZ * lateral;
          const waveY =
            TAKESHIBA_WATER_Y + sampleTakeshibaOceanWaveOffset(wx, wz, oceanTimeSec);

          // 弧を描くジャンプ軌跡（水面下 -1.8m 〜 空中 +jumpHeightM）
          const jumpArc =
            sinP >= 0
              ? Math.pow(sinP, 0.82) * lane.jumpHeightM * envelope
              : sinP * 1.75 - (1 - envelope) * 1.6;
          const wy = waveY + jumpArc;

          // ジャンプ軌道接線に沿った自然なピッチ角（上向き飛び出し → 頂点水平 → 頭から着水）
          const pitch = -Math.atan2(cosP * 0.92, 1.0) * (0.65 + 0.35 * envelope);
          const bank = (lane.sideOffsetM > 0 ? -0.18 : 0.18) * sinP;

          _dummy.position.set(wx, wy, wz);
          _dummy.rotation.order = 'YXZ';
          _dummy.rotation.set(pitch, shipYaw, bank);
          _dummy.scale.setScalar(lane.scale);
          _dummy.updateMatrix();
          dolphinInst.setMatrixAt(i, _dummy.matrix);

          // 水面を突破（飛び出し / 着水）した瞬間に水しぶき＆波紋＆効果音
          const nowAbove = wy > waveY + 0.08 ? 1 : 0;
          if (nowAbove !== dolphinPrevAboveWater[i] && envelope > 0.35) {
            for (let s = 0; s < 10; s += 1) {
              const ang = (s / 10) * Math.PI * 2 + phase;
              const spd = 1.4 + ((s * 37) % 10) * 0.22;
              spawnSpray(
                wx + Math.cos(ang) * 0.4,
                waveY + 0.15,
                wz + Math.sin(ang) * 0.4,
                Math.cos(ang) * spd + fwdX * 1.2,
                3.4 + ((s * 17) % 7) * 0.42,
                Math.sin(ang) * spd + fwdZ * 1.2,
                0.78 + ((s * 13) % 5) * 0.1,
              );
            }
            spawnRipple(wx, wz, 6.2, 1.65);
            if (nowAbove === 1 && i % 2 === 0) {
              audioHooks?.onDolphinSplash?.();
            }
          }
          dolphinPrevAboveWater[i] = nowAbove;
        }
        dolphinInst.instanceMatrix.needsUpdate = true;
      }

      // 2) 後半ハイライト：巨大ザトウクジラ 潮吹き → 大ジャンプ（ブリーチング）→ 尾びれ挨拶（progress 0.49 .. 0.83）
      const whaleActive = progress01 >= 0.49 && progress01 <= 0.83;
      whaleMesh.visible = whaleActive;
      if (whaleActive) {
        const u = Math.max(0, Math.min(1, (progress01 - 0.49) / 0.34));
        // 船の進行前方〜沖合の深い海（Z ∈ [-158, -110]）を優雅に並走（デッキ目線・全体ビュー双方から真正面に見やすい）
        const wx = 26.0 + u * 86.0;
        const wz = -156.0 + u * u * 44.0;
        const nextU = Math.min(1, u + 0.02);
        const nextX = 26.0 + nextU * 86.0;
        const nextZ = -156.0 + nextU * nextU * 44.0;
        const whaleYaw = Math.atan2(nextX - wx, nextZ - wz);
        const waveY =
          TAKESHIBA_WATER_Y + sampleTakeshibaOceanWaveOffset(wx, wz, oceanTimeSec);

        let offsetY = -5.5;
        let pitch = 0;
        let roll = 0;

        if (u < 0.28) {
          // 第1幕：浮上＆大きな潮吹き（0.00..0.28）
          const t = u / 0.28;
          const arch = Math.sin(t * Math.PI);
          offsetY = -4.2 + arch * 5.0;
          pitch = -Math.cos(t * Math.PI) * 0.24;
          if (!whaleCall1Fired && t > 0.16) {
            whaleCall1Fired = true;
            audioHooks?.onWhaleCall?.();
          }
          if (t > 0.22 && t < 0.72) {
            whaleSpoutAccum += safeDt;
            if (whaleSpoutAccum >= 0.045) {
              whaleSpoutAccum = 0;
              const spoutX = wx + Math.sin(whaleYaw) * 5.4;
              const spoutZ = wz + Math.cos(whaleYaw) * 5.4;
              for (let k = 0; k < 3; k += 1) {
                const spread = (k - 1) * 0.9;
                spawnSpray(
                  spoutX + spread * 0.3,
                  waveY + offsetY + 1.4,
                  spoutZ,
                  spread * 0.95 + (Math.random() - 0.5) * 0.7,
                  9.8 + Math.random() * 2.8,
                  (Math.random() - 0.5) * 0.9,
                  1.25 + Math.random() * 0.35,
                );
              }
            }
          }
        } else if (u < 0.68) {
          // 第2幕：大迫力のブリーチング（海面から 10.5m 跳躍 → 豪快着水！）
          const t = (u - 0.28) / 0.4;
          if (t < 0.14) {
            // 助走潜行
            offsetY = -4.5 - Math.sin((t / 0.14) * Math.PI) * 2.2;
            pitch = -0.35;
          } else if (t < 0.78) {
            // 空中アーチ大ジャンプ！
            const jt = (t - 0.14) / 0.64;
            const arc = Math.sin(jt * Math.PI);
            offsetY = -5.0 + Math.pow(arc, 0.85) * 15.2;
            pitch = -0.82 + jt * 1.62;
            roll = Math.sin(jt * Math.PI) * 0.52;
            // 飛び出し水しぶき
            if (jt < 0.22 && Math.random() < 0.65) {
              spawnSpray(
                wx + (Math.random() - 0.5) * 3.5,
                waveY + 0.4,
                wz + (Math.random() - 0.5) * 3.5,
                (Math.random() - 0.5) * 5.2,
                5.5 + Math.random() * 4.2,
                (Math.random() - 0.5) * 5.2,
                1.05,
              );
            }
          } else {
            // 豪快着水＆巨大水柱！
            const st = (t - 0.78) / 0.22;
            offsetY = -5.0 - st * 1.8;
            pitch = 0.65 * (1 - st);
            if (!whaleBreachSplashFired) {
              whaleBreachSplashFired = true;
              audioHooks?.onWhaleSplash?.();
              for (let s = 0; s < 56; s += 1) {
                const ang = (s / 56) * Math.PI * 2;
                const rad = 2.5 + (s % 5) * 1.1;
                const spd = 2.6 + ((s * 29) % 13) * 0.42;
                spawnSpray(
                  wx + Math.cos(ang) * rad,
                  waveY + 0.35,
                  wz + Math.sin(ang) * rad,
                  Math.cos(ang) * spd,
                  7.4 + ((s * 17) % 11) * 0.85,
                  Math.sin(ang) * spd,
                  1.35 + ((s * 13) % 6) * 0.18,
                );
              }
              spawnRipple(wx, wz, 26.0, 3.2);
              spawnRipple(wx + 2.5, wz - 2.0, 19.0, 2.5);
            }
          }
        } else {
          // 第3幕：再浮上・潮吹き → 巨大な尾びれを高く掲げて海へ潜るフィナーレ
          const t = (u - 0.68) / 0.32;
          const dive = Math.sin(t * Math.PI);
          offsetY = -4.8 + dive * 4.4 - t * 2.2;
          pitch = t < 0.42 ? -0.18 : 0.72 * ((t - 0.42) / 0.58);
          if (t > 0.12 && t < 0.42) {
            whaleSpoutAccum += safeDt;
            if (whaleSpoutAccum >= 0.055) {
              whaleSpoutAccum = 0;
              const spoutX = wx + Math.sin(whaleYaw) * 5.2;
              const spoutZ = wz + Math.cos(whaleYaw) * 5.2;
              spawnSpray(
                spoutX,
                waveY + offsetY + 1.5,
                spoutZ,
                (Math.random() - 0.5) * 1.2,
                8.8 + Math.random() * 2.4,
                (Math.random() - 0.5) * 1.2,
                1.15,
              );
            }
          }
        }

        whaleMesh.position.set(wx, waveY + offsetY, wz);
        whaleMesh.rotation.order = 'YXZ';
        whaleMesh.rotation.set(pitch, whaleYaw, roll);
      }
    } else {
      dolphinInst.visible = false;
      whaleMesh.visible = false;
    }

    // -----------------------------------------------------------------------
    // B. 夜景＆打ち上げ花火クルーズ演出（progress 0.36 .. 0.90）
    // -----------------------------------------------------------------------
    if (courseId === 'night_fireworks') {
      const riseDuration = 1.08;
      for (let i = 0; i < shells.length; i += 1) {
        const sh = shells[i];
        const spec = FIREWORK_SCHEDULE[sh.scheduleIndex];
        if (sh.state === 'idle' && progress01 >= spec.launchProgress01) {
          sh.state = 'rising';
          sh.timer = 0;
          sh.trailAccum = 0;
          audioHooks?.onFireworkLaunch?.();
        } else if (sh.state === 'rising') {
          sh.timer += safeDt;
          const r01 = Math.min(1, sh.timer / riseDuration);
          const curY =
            TAKESHIBA_WATER_Y + 2.0 + (spec.burstY - (TAKESHIBA_WATER_Y + 2.0)) * (1 - (1 - r01) * (1 - r01));
          sh.trailAccum += safeDt;
          if (sh.trailAccum >= 0.045) {
            sh.trailAccum = 0;
            spawnFireworkParticle(
              spec.x + (Math.random() - 0.5) * 0.4,
              curY,
              spec.z + (Math.random() - 0.5) * 0.4,
              (Math.random() - 0.5) * 1.4,
              -2.2,
              (Math.random() - 0.5) * 1.4,
              0xffdfa0,
              0.42,
            );
          }
          if (sh.timer >= riseDuration) {
            sh.state = 'burst';
            triggerFireworkBurst(spec);
            audioHooks?.onFireworkBurst?.(spec.radius >= 24 ? 1.0 : 0.78);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // C. 水しぶき・波紋リング・花火パーティクル物理更新（ゼロアロケーション）
    // -----------------------------------------------------------------------
    let anySpray = false;
    for (let i = 0; i < SPRAY_PARTICLES; i += 1) {
      if (sprayAge[i] >= sprayLife[i]) continue;
      sprayAge[i] += safeDt;
      if (sprayAge[i] >= sprayLife[i]) {
        sprayPos[i * 3 + 1] = TAKESHIBA_WATER_Y - 20;
        continue;
      }
      anySpray = true;
      const life01 = 1 - sprayAge[i] / sprayLife[i];
      sprayVy[i] -= 10.8 * safeDt;
      sprayPos[i * 3] += sprayVx[i] * safeDt;
      sprayPos[i * 3 + 1] += sprayVy[i] * safeDt;
      sprayPos[i * 3 + 2] += sprayVz[i] * safeDt;
      sprayVx[i] *= 0.985;
      sprayVz[i] *= 0.985;
      const fade = life01 * life01;
      sprayCol[i * 3] = 0.92 * fade;
      sprayCol[i * 3 + 1] = 0.97 * fade;
      sprayCol[i * 3 + 2] = 1.0 * fade;
    }
    sprayPoints.visible = anySpray;
    if (anySpray) {
      sprayPosAttr.needsUpdate = true;
      sprayColAttr.needsUpdate = true;
    }

    let anyRipple = false;
    for (let i = 0; i < RIPPLE_SLOTS; i += 1) {
      if (rippleAge[i] >= rippleLife[i]) {
        _dummy.position.set(0, TAKESHIBA_WATER_Y - 20, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        rippleInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      rippleAge[i] += safeDt;
      if (rippleAge[i] >= rippleLife[i]) {
        _dummy.position.set(0, TAKESHIBA_WATER_Y - 20, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        rippleInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      anyRipple = true;
      const t = rippleAge[i] / rippleLife[i];
      const sc = 1.5 + rippleMaxScale[i] * (1 - (1 - t) * (1 - t));
      const wy =
        TAKESHIBA_WATER_Y +
        sampleTakeshibaOceanWaveOffset(rippleX[i], rippleZ[i], oceanTimeSec) +
        0.12;
      _dummy.position.set(rippleX[i], wy, rippleZ[i]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(sc, 1, sc);
      _dummy.updateMatrix();
      rippleInst.setMatrixAt(i, _dummy.matrix);
    }
    rippleInst.visible = anyRipple;
    if (anyRipple) {
      rippleInst.instanceMatrix.needsUpdate = true;
    }

    let anyFirework = false;
    for (let i = 0; i < FIREWORK_PARTICLES; i += 1) {
      if (fwAge[i] >= fwLife[i]) continue;
      fwAge[i] += safeDt;
      if (fwAge[i] >= fwLife[i]) {
        fwPos[i * 3 + 1] = -999;
        continue;
      }
      anyFirework = true;
      const life01 = 1 - fwAge[i] / fwLife[i];
      fwVy[i] -= 4.6 * safeDt;
      const drag = Math.pow(0.96, safeDt * 60);
      fwVx[i] *= drag;
      fwVz[i] *= drag;
      fwPos[i * 3] += fwVx[i] * safeDt;
      fwPos[i * 3 + 1] += fwVy[i] * safeDt;
      fwPos[i * 3 + 2] += fwVz[i] * safeDt;
      const twinkle =
        life01 < 0.45 ? 0.55 + 0.45 * Math.sin(oceanTimeSec * 26 + i * 3.7) : 1.0;
      const bright = Math.pow(life01, 0.72) * twinkle;
      fwCol[i * 3] = fwBaseR[i] * bright;
      fwCol[i * 3 + 1] = fwBaseG[i] * bright;
      fwCol[i * 3 + 2] = fwBaseB[i] * bright;
    }
    fwPoints.visible = anyFirework;
    if (anyFirework) {
      fwPosAttr.needsUpdate = true;
      fwColAttr.needsUpdate = true;
    }

    if (flashIntensity > 0.005) {
      flashIntensity *= Math.exp(-safeDt * 2.25);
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
    update,
    getFireworkFlash,
    reset,
    dispose: () => {
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
