import * as THREE from 'three';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { CollisionWorld } from './collisionWorld';
import type { TimeOfDayMode } from './timeOfDay';

type PigeonState = 'pecking' | 'strutting' | 'fleeing' | 'returning';

interface SkyBirdAgent {
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  altitude: number;
  altBobAmp: number;
  orbitAngle: number;
  orbitSpeed: number;
  flapCycle: number;
  flapRate: number;
  glideRatio: number;
  scale: number;
  phaseOffset: number;
  prevX: number;
  prevZ: number;
  prevYaw: number;
}

interface PigeonAgent {
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  state: PigeonState;
  stateTimer: number;
  stateDuration: number;
  targetX: number;
  targetZ: number;
  velX: number;
  velY: number;
  velZ: number;
  wingSpread: number;
  flapPhase: number;
  peckPhase: number;
  bobPhase: number;
  scale: number;
  spookDelay: number;
  pendingSpookDirX: number;
  pendingSpookDirZ: number;
  flightOrbitAngle: number;
  flightAlt: number;
}

export interface WildlifeTickResult {
  pigeonsFlushedCount: number;
}

const SKY_BIRD_SHADER_KEY = 'wildlife-sky-bird-v1';
const PIGEON_SHADER_KEY = 'wildlife-pigeon-v1';
const PIGEON_UPDATE_MAX_DIST = 92.0;

const SKY_BIRD_COUNT = 16;
const PIGEON_HOMES: ReadonlyArray<{ x: number; z: number }> = [
  // さくら中央公園（噴水広場西・東 6羽）
  { x: 49.6, z: -105.0 },
  { x: 50.8, z: -104.1 },
  { x: 48.7, z: -103.5 },
  { x: 60.4, z: -99.3 },
  { x: 61.7, z: -100.5 },
  { x: 59.3, z: -101.2 },
  // 中央駅南口ロータリー広場（西・東タイルプロムナード 6羽）
  { x: -24.2, z: 102.0 },
  { x: -23.0, z: 103.4 },
  { x: -24.6, z: 104.7 },
  { x: 22.6, z: 100.8 },
  { x: 23.8, z: 102.2 },
  { x: 22.4, z: 103.8 },
];

function pushTri(
  positions: number[],
  colors: number[],
  partKinds: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  col: readonly [number, number, number],
  partKind: number,
): void {
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  colors.push(
    col[0],
    col[1],
    col[2],
    col[0],
    col[1],
    col[2],
    col[0],
    col[1],
    col[2],
  );
  partKinds.push(partKind, partKind, partKind);
}

function pushDoubleSidedTri(
  positions: number[],
  colors: number[],
  partKinds: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  colTop: readonly [number, number, number],
  colBot: readonly [number, number, number],
  partKind: number,
): void {
  pushTri(positions, colors, partKinds, a, b, c, colTop, partKind);
  pushTri(positions, colors, partKinds, a, c, b, colBot, partKind);
}

/**
 * 彫刻的な3D飛翔鳥ジオメトリ（流線型胴体・頭部・くちばし・扇状尾羽・曲線翼、約52ポリゴン）。
 * +Z が飛行前方、±X が翼端（翼幅約 1.12m 基準）。
 */
function createSkyBirdGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const kinds: number[] = [];

  const bodyTop: [number, number, number] = [0.22, 0.24, 0.28];
  const bodyBelly: [number, number, number] = [0.68, 0.71, 0.75];
  const headCol: [number, number, number] = [0.16, 0.18, 0.21];
  const beakCol: [number, number, number] = [0.82, 0.62, 0.22];
  const wingTop: [number, number, number] = [0.24, 0.27, 0.32];
  const wingTip: [number, number, number] = [0.1, 0.11, 0.14];
  const wingUnder: [number, number, number] = [0.58, 0.61, 0.66];

  // 流線型胴体（前後尖端＋中央4点リング）
  const nose: [number, number, number] = [0, 0.025, 0.34];
  const tailBase: [number, number, number] = [0, 0.01, -0.22];
  const rTop: [number, number, number] = [0, 0.075, 0.04];
  const rBot: [number, number, number] = [0, -0.048, 0.05];
  const rL: [number, number, number] = [-0.068, 0.015, 0.04];
  const rR: [number, number, number] = [0.068, 0.015, 0.04];

  // 胸〜頭
  pushTri(pos, col, kinds, nose, rTop, rL, headCol, 0);
  pushTri(pos, col, kinds, nose, rR, rTop, headCol, 0);
  pushTri(pos, col, kinds, nose, rL, rBot, bodyBelly, 0);
  pushTri(pos, col, kinds, nose, rBot, rR, bodyBelly, 0);

  // 背中〜尾付け根
  pushTri(pos, col, kinds, tailBase, rL, rTop, bodyTop, 0);
  pushTri(pos, col, kinds, tailBase, rTop, rR, bodyTop, 0);
  pushTri(pos, col, kinds, tailBase, rBot, rL, bodyBelly, 0);
  pushTri(pos, col, kinds, tailBase, rR, rBot, bodyBelly, 0);

  // くちばし
  const beakTip: [number, number, number] = [0, 0.012, 0.44];
  const bL: [number, number, number] = [-0.018, 0.022, 0.32];
  const bR: [number, number, number] = [0.018, 0.022, 0.32];
  const bTop: [number, number, number] = [0, 0.036, 0.32];
  pushTri(pos, col, kinds, beakTip, bTop, bL, beakCol, 0);
  pushTri(pos, col, kinds, beakTip, bR, bTop, beakCol, 0);
  pushTri(pos, col, kinds, beakTip, bL, bR, beakCol, 0);

  // 扇状尾羽
  const tL: [number, number, number] = [-0.11, 0.02, -0.43];
  const tR: [number, number, number] = [0.11, 0.02, -0.43];
  const tM: [number, number, number] = [0, 0.025, -0.46];
  pushDoubleSidedTri(pos, col, kinds, tailBase, tL, tM, wingTip, wingUnder, 0);
  pushDoubleSidedTri(pos, col, kinds, tailBase, tM, tR, wingTip, wingUnder, 0);

  // 左右の関節しなり付き曲線翼（内翼＋外翼）
  for (const side of [-1, 1] as const) {
    const pk = side < 0 ? 2 : 3;
    const sFront: [number, number, number] = [side * 0.055, 0.024, 0.14];
    const sBack: [number, number, number] = [side * 0.055, 0.016, -0.09];
    const mFront: [number, number, number] = [side * 0.31, 0.06, 0.12];
    const mBack: [number, number, number] = [side * 0.29, 0.04, -0.11];
    const tipF: [number, number, number] = [side * 0.58, 0.03, -0.02];
    const tipB: [number, number, number] = [side * 0.52, 0.02, -0.15];

    if (side > 0) {
      pushDoubleSidedTri(pos, col, kinds, sFront, mFront, mBack, wingTop, wingUnder, pk);
      pushDoubleSidedTri(pos, col, kinds, sFront, mBack, sBack, wingTop, wingUnder, pk);
      pushDoubleSidedTri(pos, col, kinds, mFront, tipF, tipB, wingTip, wingUnder, pk);
      pushDoubleSidedTri(pos, col, kinds, mFront, tipB, mBack, wingTip, wingUnder, pk);
    } else {
      pushDoubleSidedTri(pos, col, kinds, sFront, mBack, mFront, wingTop, wingUnder, pk);
      pushDoubleSidedTri(pos, col, kinds, sFront, sBack, mBack, wingTop, wingUnder, pk);
      pushDoubleSidedTri(pos, col, kinds, mFront, tipB, tipF, wingTip, wingUnder, pk);
      pushDoubleSidedTri(pos, col, kinds, mFront, mBack, tipB, wingTip, wingUnder, pk);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPartKind', new THREE.Float32BufferAttribute(kinds, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 公園・駅前広場のハト用3Dジオメトリ（ふっくらした胴体・光沢首・嘴・尾羽・足・展開/収納可能な左右翼）。
 * 足裏 Y = 0 厳密接地、+Z 正面。
 */
function createPigeonGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const kinds: number[] = [];

  const slateLight: [number, number, number] = [0.64, 0.68, 0.74];
  const slateMid: [number, number, number] = [0.46, 0.5, 0.57];
  const neckIridescent: [number, number, number] = [0.24, 0.44, 0.42];
  const headSlate: [number, number, number] = [0.3, 0.34, 0.4];
  const wingBarDark: [number, number, number] = [0.16, 0.18, 0.22];
  const beakCol: [number, number, number] = [0.26, 0.25, 0.27];
  const footCol: [number, number, number] = [0.76, 0.36, 0.34];

  // ふっくらした胴体（中心 Y≈0.135）
  const chestF: [number, number, number] = [0, 0.155, 0.125];
  const rumpB: [number, number, number] = [0, 0.125, -0.145];
  const bTop: [number, number, number] = [0, 0.195, -0.01];
  const bBot: [number, number, number] = [0, 0.072, 0.01];
  const bL: [number, number, number] = [-0.068, 0.135, 0.0];
  const bR: [number, number, number] = [0.068, 0.135, 0.0];

  pushTri(pos, col, kinds, chestF, bTop, bL, neckIridescent, 1);
  pushTri(pos, col, kinds, chestF, bR, bTop, neckIridescent, 1);
  pushTri(pos, col, kinds, chestF, bL, bBot, slateMid, 1);
  pushTri(pos, col, kinds, chestF, bBot, bR, slateMid, 1);

  pushTri(pos, col, kinds, rumpB, bL, bTop, slateLight, 1);
  pushTri(pos, col, kinds, rumpB, bTop, bR, slateLight, 1);
  pushTri(pos, col, kinds, rumpB, bBot, bL, slateMid, 1);
  pushTri(pos, col, kinds, rumpB, bR, bBot, slateMid, 1);

  // 首と頭
  const neckTop: [number, number, number] = [0, 0.255, 0.12];
  const hBack: [number, number, number] = [0, 0.245, 0.065];
  const hFront: [number, number, number] = [0, 0.24, 0.175];
  const hL: [number, number, number] = [-0.036, 0.228, 0.115];
  const hR: [number, number, number] = [0.036, 0.228, 0.115];
  const hBase: [number, number, number] = [0, 0.175, 0.105];

  pushTri(pos, col, kinds, neckTop, hBack, hL, headSlate, 1);
  pushTri(pos, col, kinds, neckTop, hR, hBack, headSlate, 1);
  pushTri(pos, col, kinds, neckTop, hL, hFront, headSlate, 1);
  pushTri(pos, col, kinds, neckTop, hFront, hR, headSlate, 1);
  pushTri(pos, col, kinds, hBase, hL, hBack, neckIridescent, 1);
  pushTri(pos, col, kinds, hBase, hBack, hR, neckIridescent, 1);
  pushTri(pos, col, kinds, hBase, hFront, hL, neckIridescent, 1);
  pushTri(pos, col, kinds, hBase, hR, hFront, neckIridescent, 1);

  // くちばし
  const bkTip: [number, number, number] = [0, 0.225, 0.222];
  const bkL: [number, number, number] = [-0.012, 0.236, 0.168];
  const bkR: [number, number, number] = [0.012, 0.236, 0.168];
  const bkT: [number, number, number] = [0, 0.248, 0.168];
  pushTri(pos, col, kinds, bkTip, bkT, bkL, beakCol, 1);
  pushTri(pos, col, kinds, bkTip, bkR, bkT, beakCol, 1);
  pushTri(pos, col, kinds, bkTip, bkL, bkR, beakCol, 1);

  // 黒い帯入りの扇状尾羽
  const tailL: [number, number, number] = [-0.056, 0.105, -0.27];
  const tailR: [number, number, number] = [0.056, 0.105, -0.27];
  const tailC: [number, number, number] = [0, 0.112, -0.285];
  pushDoubleSidedTri(pos, col, kinds, rumpB, tailL, tailC, wingBarDark, slateMid, 1);
  pushDoubleSidedTri(pos, col, kinds, rumpB, tailC, tailR, wingBarDark, slateMid, 1);

  // 両足（Y = 0 接地、partKind = 0 でつつき中も地面に固定）
  for (const side of [-1, 1] as const) {
    const fx = side * 0.032;
    const legTop: [number, number, number] = [fx, 0.085, 0.005];
    const toeF: [number, number, number] = [fx, 0.0, 0.042];
    const toeB: [number, number, number] = [fx, 0.0, -0.025];
    const toeS: [number, number, number] = [fx + side * 0.016, 0.0, 0.015];
    pushDoubleSidedTri(pos, col, kinds, legTop, toeF, toeS, footCol, footCol, 0);
    pushDoubleSidedTri(pos, col, kinds, legTop, toeS, toeB, footCol, footCol, 0);
  }

  // 左右翼（飛行展開姿勢で生成し、地上ではシェーダで体側へ綺麗に畳む）
  for (const side of [-1, 1] as const) {
    const pk = side < 0 ? 2 : 3;
    const sF: [number, number, number] = [side * 0.058, 0.155, 0.065];
    const sB: [number, number, number] = [side * 0.058, 0.145, -0.075];
    const mF: [number, number, number] = [side * 0.21, 0.17, 0.05];
    const mB: [number, number, number] = [side * 0.195, 0.16, -0.095];
    const tipF: [number, number, number] = [side * 0.34, 0.155, -0.03];
    const tipB: [number, number, number] = [side * 0.30, 0.148, -0.13];

    if (side > 0) {
      pushDoubleSidedTri(pos, col, kinds, sF, mF, mB, slateLight, slateMid, pk);
      pushDoubleSidedTri(pos, col, kinds, sF, mB, sB, slateLight, slateMid, pk);
      pushDoubleSidedTri(pos, col, kinds, mF, tipF, tipB, wingBarDark, slateMid, pk);
      pushDoubleSidedTri(pos, col, kinds, mF, tipB, mB, wingBarDark, slateMid, pk);
    } else {
      pushDoubleSidedTri(pos, col, kinds, sF, mB, mF, slateLight, slateMid, pk);
      pushDoubleSidedTri(pos, col, kinds, sF, sB, mB, slateLight, slateMid, pk);
      pushDoubleSidedTri(pos, col, kinds, mF, tipB, tipF, wingBarDark, slateMid, pk);
      pushDoubleSidedTri(pos, col, kinds, mF, mB, tipB, wingBarDark, slateMid, pk);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPartKind', new THREE.Float32BufferAttribute(kinds, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * PHASE 5-F2: 上空を旋回する鳥の群れ（16羽・1 DC）＋公園＆駅前広場のハト（12羽・1 DC）。
 * - 全メッシュ castShadow = false、ゼロアロケーション更新、距離カリング徹底で M1 iPad Air 60FPS 維持。
 */
export class WildlifeSystem {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly root: THREE.Group;

  // 1. 空を舞う鳥の群れ (16羽 = 1 InstancedMesh)
  private readonly skyBirdGeo: THREE.BufferGeometry;
  private readonly skyBirdMat: THREE.MeshStandardMaterial;
  private readonly skyBirdInst: THREE.InstancedMesh;
  private readonly skyFlapArray: Float32Array;
  private readonly skyFlapAttr: THREE.InstancedBufferAttribute;
  private readonly skyBirds: SkyBirdAgent[] = [];

  // 2. 公園＆駅前広場のハト (12羽 = 1 InstancedMesh)
  private readonly pigeonGeo: THREE.BufferGeometry;
  private readonly pigeonMat: THREE.MeshStandardMaterial;
  private readonly pigeonInst: THREE.InstancedMesh;
  private readonly pigeonStateArray: Float32Array;
  private readonly pigeonStateAttr: THREE.InstancedBufferAttribute;
  private readonly pigeons: PigeonAgent[] = [];

  private readonly dummy = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();
  private lastTimeMode: TimeOfDayMode | null = null;
  private isDisposed = false;

  constructor(scene: THREE.Scene, collisionWorld: CollisionWorld) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;

    this.root = new THREE.Group();
    this.root.name = 'Phase5F2WildlifeSystem';
    this.scene.add(this.root);

    // --- 1. 上空旋回の鳥の群れ (1 DC) ---
    this.skyBirdGeo = createSkyBirdGeometry();
    this.skyFlapArray = new Float32Array(SKY_BIRD_COUNT);
    this.skyFlapAttr = new THREE.InstancedBufferAttribute(this.skyFlapArray, 1);
    this.skyFlapAttr.setUsage(THREE.DynamicDrawUsage);
    this.skyBirdGeo.setAttribute('aFlapAngle', this.skyFlapAttr);

    this.skyBirdMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.skyBirdMat.customProgramCacheKey = () => SKY_BIRD_SHADER_KEY;
    this.skyBirdMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aPartKind;
attribute float aFlapAngle;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
if (aPartKind > 1.5) {
  float side = aPartKind > 2.5 ? 1.0 : -1.0;
  float span = max(0.0, abs(transformed.x) - 0.055);
  float tipFlex = smoothstep(0.22, 0.56, abs(transformed.x));
  float ang = aFlapAngle * (1.0 + 0.42 * tipFlex) * side;
  vec3 rel = transformed - vec3(side * 0.055, 0.02, 0.02);
  float c = cos(ang);
  float s = sin(ang);
  transformed = vec3(side * 0.055, 0.02, 0.02) + vec3(rel.x * c - rel.y * s, rel.x * s + rel.y * c, rel.z);
  transformed.y -= span * abs(aFlapAngle) * 0.08;
}`,
        );
    };
    this.skyBirdMat.needsUpdate = true;

    this.skyBirdInst = new THREE.InstancedMesh(
      this.skyBirdGeo,
      this.skyBirdMat,
      SKY_BIRD_COUNT,
    );
    this.skyBirdInst.name = 'SkyCirclingBirds';
    this.skyBirdInst.castShadow = false;
    this.skyBirdInst.receiveShadow = false;
    this.skyBirdInst.frustumCulled = false;
    this.root.add(this.skyBirdInst);

    // 3つの群れ（中央市街地上空・さくら中央公園上空・中央駅前広場上空）に計16羽配置
    const flockCenters: ReadonlyArray<{ cx: number; cz: number; count: number; baseAlt: number }> = [
      { cx: 0, cz: -4, count: 6, baseAlt: 26 },
      { cx: 55, cz: -102, count: 5, baseAlt: 23 },
      { cx: 0, cz: 102, count: 5, baseAlt: 28 },
    ];
    let bIdx = 0;
    for (const flock of flockCenters) {
      for (let k = 0; k < flock.count && bIdx < SKY_BIRD_COUNT; k += 1) {
        const angle = (k / flock.count) * Math.PI * 2 + Math.random() * 0.4;
        const rX = 24 + Math.random() * 34;
        const rZ = 22 + Math.random() * 32;
        const dirSign = bIdx % 3 === 0 ? -1 : 1;
        const speed = (0.14 + Math.random() * 0.09) * dirSign;
        const initX = flock.cx + Math.cos(angle) * rX;
        const initZ = flock.cz + Math.sin(angle) * rZ;

        this.skyBirds.push({
          centerX: flock.cx + (Math.random() - 0.5) * 16,
          centerZ: flock.cz + (Math.random() - 0.5) * 16,
          radiusX: rX,
          radiusZ: rZ,
          altitude: flock.baseAlt + Math.random() * 14,
          altBobAmp: 1.2 + Math.random() * 1.6,
          orbitAngle: angle,
          orbitSpeed: speed,
          flapCycle: Math.random() * 10,
          flapRate: 5.8 + Math.random() * 2.2,
          glideRatio: 0.45 + Math.random() * 0.25,
          scale: 0.85 + Math.random() * 0.45,
          phaseOffset: Math.random() * Math.PI * 2,
          prevX: initX,
          prevZ: initZ,
          prevYaw: 0,
        });
        bIdx += 1;
      }
    }

    // --- 2. 公園＆駅前広場の地面ハト (12羽 = 1 DC) ---
    this.pigeonGeo = createPigeonGeometry();
    this.pigeonStateArray = new Float32Array(PIGEON_HOMES.length * 3);
    this.pigeonStateAttr = new THREE.InstancedBufferAttribute(
      this.pigeonStateArray,
      3,
    );
    this.pigeonStateAttr.setUsage(THREE.DynamicDrawUsage);
    this.pigeonGeo.setAttribute('aPigeonState', this.pigeonStateAttr);

    this.pigeonMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.74,
      metalness: 0.06,
    });
    this.pigeonMat.customProgramCacheKey = () => PIGEON_SHADER_KEY;
    this.pigeonMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aPartKind;
attribute vec3 aPigeonState;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
{
  float wingSpread = aPigeonState.x;
  float wingFlap = aPigeonState.y;
  float peckPitch = aPigeonState.z;

  if (aPartKind > 1.5) {
    float side = aPartKind > 2.5 ? 1.0 : -1.0;
    // 地上姿勢: 展開翼を体側へ綺麗に折り畳む
    vec3 tucked = vec3(
      side * (0.052 + abs(transformed.x) * 0.075),
      0.132 + (transformed.y - 0.155) * 0.45 - abs(transformed.x) * 0.08,
      transformed.z * 0.65 - abs(transformed.x) * 0.48
    );

    // 飛行姿勢: 肩を中心に羽ばたき＋翼端しなり
    float tipFlex = smoothstep(0.14, 0.33, abs(transformed.x));
    float ang = wingFlap * (1.0 + 0.36 * tipFlex) * side;
    vec3 rel = transformed - vec3(side * 0.055, 0.15, 0.01);
    float c = cos(ang);
    float s = sin(ang);
    vec3 flying = vec3(side * 0.055, 0.15, 0.01) + vec3(rel.x * c - rel.y * s, rel.x * s + rel.y * c, rel.z);

    transformed = mix(tucked, flying, wingSpread);
  }

  // 地上ついばみ・歩行ヘッドボブ（足は地面に固定し、胴体と頭・収納翼が前傾する）
  if (aPartKind > 0.5 && abs(peckPitch) > 0.001) {
    vec3 pPivot = vec3(0.0, 0.085, 0.0);
    vec3 pRel = transformed - pPivot;
    float cp = cos(peckPitch);
    float sp = sin(peckPitch);
    transformed = pPivot + vec3(pRel.x, pRel.y * cp - pRel.z * sp, pRel.y * sp + pRel.z * cp);
  }
}`,
        );
    };
    this.pigeonMat.needsUpdate = true;

    this.pigeonInst = new THREE.InstancedMesh(
      this.pigeonGeo,
      this.pigeonMat,
      PIGEON_HOMES.length,
    );
    this.pigeonInst.name = 'ParkAndPlazaPigeons';
    this.pigeonInst.castShadow = false;
    this.pigeonInst.receiveShadow = true;
    this.pigeonInst.frustumCulled = false;
    this.root.add(this.pigeonInst);

    const pigeonTints = [0xffffff, 0xe8edf5, 0xd8dce6, 0xf2ece6, 0xcfd6e2];
    for (let i = 0; i < PIGEON_HOMES.length; i += 1) {
      const home = PIGEON_HOMES[i];
      const gy = this.collisionWorld.getGroundHeight(home.x, home.z);
      const yaw = Math.random() * Math.PI * 2;
      this.pigeons.push({
        homeX: home.x,
        homeZ: home.z,
        x: home.x,
        y: gy,
        z: home.z,
        yaw,
        pitch: 0,
        roll: 0,
        state: i % 2 === 0 ? 'pecking' : 'strutting',
        stateTimer: Math.random() * 2.0,
        stateDuration: 2.2 + Math.random() * 3.0,
        targetX: home.x + (Math.random() - 0.5) * 3.0,
        targetZ: home.z + (Math.random() - 0.5) * 3.0,
        velX: 0,
        velY: 0,
        velZ: 0,
        wingSpread: 0,
        flapPhase: Math.random() * Math.PI * 2,
        peckPhase: Math.random() * Math.PI * 2,
        bobPhase: Math.random() * Math.PI * 2,
        scale: 0.94 + Math.random() * 0.22,
        spookDelay: -1,
        pendingSpookDirX: 0,
        pendingSpookDirZ: 1,
        flightOrbitAngle: Math.random() * Math.PI * 2,
        flightAlt: 15 + Math.random() * 9,
      });

      this.tempColor.setHex(pigeonTints[i % pigeonTints.length]);
      this.pigeonInst.setColorAt(i, this.tempColor);
    }
    if (this.pigeonInst.instanceColor) {
      this.pigeonInst.instanceColor.needsUpdate = true;
    }

    this.applySkyBirdTimePalette('day');
  }

  public getSkyBirdCount(): number {
    return SKY_BIRD_COUNT;
  }

  public getPigeonCount(): number {
    return this.pigeons.length;
  }

  /** クラクション・自転車ベル・衝突などの衝撃で周囲のハトを一斉に飛び立たせる */
  public triggerDisturbance(x: number, z: number, radius: number): number {
    let flushed = 0;
    const rSq = radius * radius;
    for (let i = 0; i < this.pigeons.length; i += 1) {
      const p = this.pigeons[i];
      if (p.state === 'fleeing' || p.state === 'returning') continue;
      const dx = p.x - x;
      const dz = p.z - z;
      if (dx * dx + dz * dz <= rSq) {
        this.launchPigeon(p, dx, dz);
        flushed += 1;
      }
    }
    return flushed;
  }

  private applySkyBirdTimePalette(mode: TimeOfDayMode): void {
    if (this.lastTimeMode === mode) return;
    this.lastTimeMode = mode;

    // 昼は明るい海鳥・街鳥トーン、夕方は夕焼け空に映えるカラス調ダークシルエット、夜は静かに控えめ
    for (let i = 0; i < SKY_BIRD_COUNT; i += 1) {
      if (mode === 'sunset') {
        this.tempColor.setHex(i % 2 === 0 ? 0x2a2428 : 0x3b3035);
      } else if (mode === 'night') {
        this.tempColor.setHex(0x283248);
      } else {
        this.tempColor.setHex(i % 3 === 0 ? 0xf1f5f9 : i % 3 === 1 ? 0xdbe5f0 : 0x9aa7b8);
      }
      this.skyBirdInst.setColorAt(i, this.tempColor);
    }
    if (this.skyBirdInst.instanceColor) {
      this.skyBirdInst.instanceColor.needsUpdate = true;
    }
  }

  public update(
    dt: number,
    timeOfDay: TimeOfDayMode,
    playerPos: THREE.Vector3 | null,
    playerSpeedMs: number,
    vehicleObstacles: readonly TrafficObstacle[],
    cameraFocusPos: THREE.Vector3,
    out: WildlifeTickResult,
  ): void {
    out.pigeonsFlushedCount = 0;
    if (this.isDisposed || dt <= 0) return;

    this.applySkyBirdTimePalette(timeOfDay);

    // 1. 上空旋回の鳥の群れ更新（夜間は高高度で数羽のみ静かに旋回し、昼・夕方は16羽全員が舞う）
    const activeSkyCount = timeOfDay === 'night' ? 4 : SKY_BIRD_COUNT;
    for (let i = 0; i < SKY_BIRD_COUNT; i += 1) {
      const b = this.skyBirds[i];
      if (i >= activeSkyCount) {
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.skyBirdInst.setMatrixAt(i, this.dummy.matrix);
        this.skyFlapArray[i] = 0;
        continue;
      }

      b.orbitAngle += b.orbitSpeed * dt;
      b.flapCycle += dt;

      // 8の字寄りの自然な楕円旋回＋緩やかな高度上下
      const x =
        b.centerX +
        Math.cos(b.orbitAngle) * b.radiusX +
        Math.sin(b.orbitAngle * 2.0 + b.phaseOffset) * 5.0;
      const z =
        b.centerZ +
        Math.sin(b.orbitAngle) * b.radiusZ +
        Math.cos(b.orbitAngle * 1.5 + b.phaseOffset) * 4.5;
      const altBoost = timeOfDay === 'sunset' ? -2.5 : timeOfDay === 'night' ? 12.0 : 0;
      const y =
        b.altitude +
        altBoost +
        Math.sin(b.orbitAngle * 2.2 + b.phaseOffset) * b.altBobAmp;

      const vx = x - b.prevX;
      const vz = z - b.prevZ;
      const yaw = vx * vx + vz * vz > 1e-6 ? Math.atan2(vx, vz) : b.prevYaw;
      let yawDelta = yaw - b.prevYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      const bankRoll = Math.max(-0.52, Math.min(0.52, -yawDelta * 22.0));

      b.prevX = x;
      b.prevZ = z;
      b.prevYaw = yaw;

      // 数回羽ばたいてからゆったり滑空する本物らしいリズム
      const cyclePos = (b.flapCycle * 0.24) % 1.0;
      const isFlapping = cyclePos > b.glideRatio;
      const flapAngle = isFlapping
        ? Math.sin(b.flapCycle * b.flapRate * Math.PI * 2) * 0.62
        : 0.14 + Math.sin(b.flapCycle * 1.4) * 0.05;

      this.skyFlapArray[i] = flapAngle;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, yaw, bankRoll);
      this.dummy.scale.setScalar(b.scale * (timeOfDay === 'sunset' ? 1.12 : 1.0));
      this.dummy.updateMatrix();
      this.skyBirdInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.skyBirdInst.instanceMatrix.needsUpdate = true;
    this.skyFlapAttr.needsUpdate = true;

    // 2. 公園・駅前広場の地面ハト更新（近接でバサッと一斉に飛び立つ）
    for (let i = 0; i < this.pigeons.length; i += 1) {
      const p = this.pigeons[i];
      const focusDist = Math.hypot(
        p.x - cameraFocusPos.x,
        p.z - cameraFocusPos.z,
      );

      // 夜間は公園のハトも休眠・視界外は距離カリング
      if (focusDist > PIGEON_UPDATE_MAX_DIST && p.state !== 'fleeing' && p.state !== 'returning') {
        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(0, p.yaw, 0);
        this.dummy.scale.setScalar(focusDist > 118 ? 0.001 : p.scale);
        this.dummy.updateMatrix();
        this.pigeonInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      if (this.updatePigeon(p, i, dt, playerPos, playerSpeedMs, vehicleObstacles)) {
        out.pigeonsFlushedCount += 1;
      }

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.pitch, p.yaw, p.roll);
      this.dummy.scale.setScalar(p.scale);
      this.dummy.updateMatrix();
      this.pigeonInst.setMatrixAt(i, this.dummy.matrix);
    }

    this.pigeonInst.instanceMatrix.needsUpdate = true;
    this.pigeonStateAttr.needsUpdate = true;
  }

  private updatePigeon(
    p: PigeonAgent,
    index: number,
    dt: number,
    playerPos: THREE.Vector3 | null,
    playerSpeedMs: number,
    vehicleObstacles: readonly TrafficObstacle[],
  ): boolean {
    let flushedNow = false;
    p.stateTimer += dt;

    // 連鎖飛び立ち遅延タイマー処理
    if (p.spookDelay >= 0 && (p.state === 'pecking' || p.state === 'strutting')) {
      p.spookDelay -= dt;
      if (p.spookDelay <= 0) {
        p.spookDelay = -1;
        this.launchPigeon(p, p.pendingSpookDirX, p.pendingSpookDirZ);
        flushedNow = true;
      }
    }

    // 地上ステート時のみ接近検知（プレイヤー・車両）
    if (p.state === 'pecking' || p.state === 'strutting') {
      let threatX = 0;
      let threatZ = 0;
      let spooked = false;

      if (playerPos) {
        const dx = p.x - playerPos.x;
        const dz = p.z - playerPos.z;
        const spookDist = playerSpeedMs > 3.2 ? 6.8 : 4.6;
        if (dx * dx + dz * dz < spookDist * spookDist) {
          threatX = dx;
          threatZ = dz;
          spooked = true;
        }
      }

      if (!spooked) {
        for (let vIdx = 0; vIdx < vehicleObstacles.length; vIdx += 1) {
          const v = vehicleObstacles[vIdx];
          const dx = p.x - v.x;
          const dz = p.z - v.z;
          const spookR = Math.hypot(v.halfW, v.halfD) + 5.8;
          if (dx * dx + dz * dz < spookR * spookR) {
            threatX = dx;
            threatZ = dz;
            spooked = true;
            break;
          }
        }
      }

      if (spooked) {
        this.launchPigeon(p, threatX, threatZ);
        flushedNow = true;
        // 周囲 5.5m の仲間ハトもわずかな時間差（0.05〜0.24s）でバサバサッと連鎖飛び立ち
        for (let j = 0; j < this.pigeons.length; j += 1) {
          const mate = this.pigeons[j];
          if (mate === p || mate.spookDelay >= 0) continue;
          if (mate.state !== 'pecking' && mate.state !== 'strutting') continue;
          const mdx = mate.x - p.x;
          const mdz = mate.z - p.z;
          if (mdx * mdx + mdz * mdz < 5.5 * 5.5) {
            mate.spookDelay = 0.05 + Math.random() * 0.2;
            mate.pendingSpookDirX = threatX + (Math.random() - 0.5) * 1.4;
            mate.pendingSpookDirZ = threatZ + (Math.random() - 0.5) * 1.4;
          }
        }
      }
    }

    let peckPitch = 0;
    let wingFlap = 0;

    if (p.state === 'pecking') {
      p.wingSpread += (0 - p.wingSpread) * Math.min(1, dt * 8.0);
      p.pitch += (0 - p.pitch) * Math.min(1, dt * 8.0);
      p.roll += (0 - p.roll) * Math.min(1, dt * 8.0);
      p.peckPhase += dt * 7.5;

      // リズミカルな2回連続ついばみ＋一瞬キョロッと顔上げ
      const cyc = p.peckPhase % (Math.PI * 4);
      if (cyc < Math.PI * 1.8) {
        peckPitch = Math.pow(Math.max(0, Math.sin(cyc * 1.7)), 1.6) * 0.88;
      } else {
        peckPitch = -0.06;
      }

      if (p.stateTimer >= p.stateDuration) {
        p.state = 'strutting';
        p.stateTimer = 0;
        p.stateDuration = 1.6 + Math.random() * 2.4;
        const ang = Math.random() * Math.PI * 2;
        const rad = 0.8 + Math.random() * 2.4;
        p.targetX = p.homeX + Math.cos(ang) * rad;
        p.targetZ = p.homeZ + Math.sin(ang) * rad;
      }
    } else if (p.state === 'strutting') {
      p.wingSpread += (0 - p.wingSpread) * Math.min(1, dt * 8.0);
      p.pitch += (0 - p.pitch) * Math.min(1, dt * 8.0);
      p.roll += (0 - p.roll) * Math.min(1, dt * 8.0);

      const dx = p.targetX - p.x;
      const dz = p.targetZ - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.14) {
        const spd = 0.62;
        const step = Math.min(dist, spd * dt);
        p.x += (dx / dist) * step;
        p.z += (dz / dist) * step;
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - p.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        p.yaw += diff * Math.min(1, dt * 8.0);

        // ハト特有の首を前後に振る歩行ヘッドボブ
        p.bobPhase += dt * 11.5;
        peckPitch = Math.sin(p.bobPhase) * 0.24;
      } else {
        p.state = 'pecking';
        p.stateTimer = 0;
        p.stateDuration = 2.0 + Math.random() * 3.4;
      }

      if (p.stateTimer >= p.stateDuration) {
        p.state = 'pecking';
        p.stateTimer = 0;
        p.stateDuration = 2.0 + Math.random() * 3.4;
      }
      p.y = this.collisionWorld.getGroundHeight(p.x, p.z);
    } else if (p.state === 'fleeing') {
      // バサッと急上昇→上空を大きく旋回逃走
      p.wingSpread += (1 - p.wingSpread) * Math.min(1, dt * 14.0);
      p.flapPhase += dt * (p.stateTimer < 1.8 ? 16.5 : 10.5) * Math.PI * 2;
      wingFlap = Math.sin(p.flapPhase) * (p.stateTimer < 1.8 ? 0.82 : 0.56);

      if (p.stateTimer < 2.2) {
        // 離陸急上昇フェーズ
        p.x += p.velX * dt;
        p.y += p.velY * dt;
        p.z += p.velZ * dt;
        p.velY = Math.max(2.0, p.velY - 1.4 * dt);
        p.yaw = Math.atan2(p.velX, p.velZ);
        p.pitch = -0.34;
        p.roll = Math.sin(p.stateTimer * 3.0) * 0.22;
      } else {
        // 上空旋回フェーズ
        p.flightOrbitAngle += dt * 0.72;
        const orbitR = 24.0;
        const desiredX = p.homeX + Math.cos(p.flightOrbitAngle) * orbitR;
        const desiredZ = p.homeZ + Math.sin(p.flightOrbitAngle) * orbitR;
        const desiredY = p.flightAlt;
        const dx = desiredX - p.x;
        const dy = desiredY - p.y;
        const dz = desiredZ - p.z;
        p.x += dx * Math.min(1, dt * 1.4);
        p.y += dy * Math.min(1, dt * 1.2);
        p.z += dz * Math.min(1, dt * 1.4);
        if (dx * dx + dz * dz > 0.04) {
          const aimYaw = Math.atan2(dx, dz);
          let diff = aimYaw - p.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          p.yaw += diff * Math.min(1, dt * 4.5);
        }
        p.pitch = Math.max(-0.25, Math.min(0.25, -dy * 0.08));
        p.roll = -0.32;
      }

      // 一定時間経過しプレイヤーがホーム地点から離れたら舞い戻る
      const playerFar =
        !playerPos ||
        Math.hypot(playerPos.x - p.homeX, playerPos.z - p.homeZ) > 9.5;
      if (p.stateTimer >= p.stateDuration && playerFar) {
        p.state = 'returning';
        p.stateTimer = 0;
      }
    } else {
      // 'returning': 滑空しながら元の公園・広場へ着地
      p.wingSpread += (1 - p.wingSpread) * Math.min(1, dt * 8.0);
      p.flapPhase += dt * 10.0 * Math.PI * 2;

      const groundY = this.collisionWorld.getGroundHeight(p.homeX, p.homeZ);
      const dx = p.homeX - p.x;
      const dy = groundY - p.y;
      const dz = p.homeZ - p.z;
      const horizDist = Math.hypot(dx, dz);
      const totalDist = Math.hypot(horizDist, dy);

      if (totalDist < 0.35 && p.y <= groundY + 0.15) {
        p.x = p.homeX;
        p.y = groundY;
        p.z = p.homeZ;
        p.pitch = 0;
        p.roll = 0;
        p.wingSpread = 0;
        p.state = 'pecking';
        p.stateTimer = 0;
        p.stateDuration = 2.4 + Math.random() * 3.0;
      } else {
        const approachSpeed = Math.max(2.8, Math.min(8.5, totalDist * 0.9));
        const inv = 1 / Math.max(0.01, totalDist);
        p.x += dx * inv * approachSpeed * dt;
        p.y = Math.max(groundY, p.y + dy * inv * approachSpeed * dt);
        p.z += dz * inv * approachSpeed * dt;
        if (horizDist > 0.1) {
          p.yaw = Math.atan2(dx, dz);
        }
        // 着地直前は羽をバタつかせて減速フレア
        const nearGround = p.y - groundY < 2.2;
        wingFlap = nearGround
          ? Math.sin(p.flapPhase * 1.4) * 0.72
          : 0.18 + Math.sin(p.flapPhase * 0.45) * 0.25;
        p.pitch = nearGround ? -0.25 : 0.22;
        p.roll *= Math.exp(-4.0 * dt);
      }
    }

    const base = index * 3;
    this.pigeonStateArray[base] = p.wingSpread;
    this.pigeonStateArray[base + 1] = wingFlap;
    this.pigeonStateArray[base + 2] = peckPitch;
    return flushedNow;
  }

  private launchPigeon(p: PigeonAgent, awayX: number, awayZ: number): void {
    const len = Math.hypot(awayX, awayZ);
    const angleJitter = (Math.random() - 0.5) * 0.9;
    const baseYaw =
      len > 1e-4 ? Math.atan2(awayX, awayZ) : Math.random() * Math.PI * 2;
    const flightYaw = baseYaw + angleJitter;
    const speed = 5.4 + Math.random() * 2.2;

    p.state = 'fleeing';
    p.stateTimer = 0;
    p.stateDuration = 12.0 + Math.random() * 6.0;
    p.spookDelay = -1;
    p.velX = Math.sin(flightYaw) * speed;
    p.velZ = Math.cos(flightYaw) * speed;
    p.velY = 5.4 + Math.random() * 2.1;
    p.yaw = flightYaw;
    p.flightOrbitAngle = Math.atan2(p.z - p.homeZ, p.x - p.homeX);
  }

  public dispose(): void {
    this.isDisposed = true;
    this.scene.remove(this.root);
    this.skyBirdInst.dispose();
    this.skyBirdGeo.dispose();
    this.skyBirdMat.dispose();
    this.pigeonInst.dispose();
    this.pigeonGeo.dispose();
    this.pigeonMat.dispose();
  }
}
