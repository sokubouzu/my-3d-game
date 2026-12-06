import * as THREE from 'three';
import { CITY_METRICS } from './collisionWorld';
import {
  createSeamlessWaterNormalTexture,
  createWaterDropletParticleTexture,
} from './parkFountain';
import { samplePeriodicNoise } from './sharedPbrTextures';

export interface PuddlePlacementSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly widthX: number;
  readonly lengthZ: number;
  readonly yaw: number;
  /** 0..3: 512px アトラス内の4種有機的シルエット形状 */
  readonly shapeVariant: 0 | 1 | 2 | 3;
  /** 水たまりが形成され始める閾値（窪みの深さ差: 0.06〜0.34） */
  readonly formThreshold: number;
  /** 個体波紋フェーズシード */
  readonly seed: number;
}

export interface PuddleSampleResult {
  inPuddle: boolean;
  depth01: number;
  surfaceY: number;
}

export interface RainPuddleStats {
  puddleCount: number;
  activeDrawCallsWhenRaining: number;
  activeDrawCallsWhenDry: number;
  castShadowCount: number;
  colliderCount: number;
  waterAssetRoute: string;
  estimatedVramBaseMB: number;
  estimatedVramWithMipmapsMB: number;
}

interface SplashParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  floorY: number;
}

const PUDDLE_SHADER_KEY = 'phase5f3a-rain-puddles-v1';
const SPLASH_PARTICLE_COUNT = 160;
const SPLASH_GRAVITY = -11.5;

// Y 階層設計（既存路面・L字側溝・マンホール・点字ブロック・道路標示と Z ファイティング完全回避）
const SW_Y = CITY_METRICS.sidewalkHeight; // 0.120
const INNER_ROAD_PUDDLE_Y = 0.0088; // 車道 0.000 / 側溝 0.005 / マンホール 0.007 の上、白線 0.012 の下
const INNER_SW_PUDDLE_Y = SW_Y + 0.0078; // 0.1278 (歩道 0.120 / AO 0.125 / 点字 0.126 の上)
const OUTER_ROAD_PUDDLE_Y = 0.0148; // 拡張/外周車道 0.006 / 側溝 0.011 / マンホール 0.013 の上、白線 0.018 の下
const ROTARY_PLAZA_PUDDLE_Y = 0.0115; // 駅前広場タイル 0.002 / 点字 0.010 の上
const ROTARY_ROAD_PUDDLE_Y = 0.0172; // ロータリー車道 0.011 / マンホール 0.016 の上
const PARK_WALKWAY_PUDDLE_Y = 0.0195; // 公園遊歩道 0.014 / 中央広場 0.017 の上
const EAST_STREET_PUDDLE_Y = 0.012; // 東側商店街 Street 0.004 の上

const PUDDLE_DAY_TINT = new THREE.Color(0x283440);
const PUDDLE_SUNSET_TINT = new THREE.Color(0x3a2f33);
const PUDDLE_NIGHT_TINT = new THREE.Color(0x16202c);
const PUDDLE_TINT_SCRATCH = new THREE.Color();

const SPLASH_DAY_COLOR = new THREE.Color(0xdff1ff);
const SPLASH_NIGHT_COLOR = new THREE.Color(0x94b8de);
const SPLASH_COLOR_SCRATCH = new THREE.Color();

/**
 * 36箇所の自然な路面窪み・歩道脇・駅前ロータリー・公園遊歩道・商店街・新都心の水たまり配置。
 * - すべての既存マンホール・点字ブロック・ベンチ・噴水・ボラードを回避。
 * - コライダー追加 0・castShadow 0。
 */
export const RAIN_PUDDLE_PLACEMENTS: readonly PuddlePlacementSpec[] = [
  // --- 1. 内側コア車道（10箇所：初期スポーン付近・交差点アプローチ・側溝沿い窪み） ---
  { id: 'inner_road_s1', x: -3.7, y: INNER_ROAD_PUDDLE_Y, z: 16.5, widthX: 3.1, lengthZ: 4.8, yaw: 0.18, shapeVariant: 0, formThreshold: 0.08, seed: 0.11 },
  { id: 'inner_road_s2', x: 3.8, y: INNER_ROAD_PUDDLE_Y, z: 36.5, widthX: 2.8, lengthZ: 4.4, yaw: -0.22, shapeVariant: 2, formThreshold: 0.14, seed: 0.27 },
  { id: 'inner_road_s3', x: -3.6, y: INNER_ROAD_PUDDLE_Y, z: 58.5, widthX: 3.2, lengthZ: 5.1, yaw: 0.09, shapeVariant: 1, formThreshold: 0.2, seed: 0.43 },
  { id: 'inner_road_n1', x: 3.7, y: INNER_ROAD_PUDDLE_Y, z: -16.0, widthX: 3.0, lengthZ: 4.6, yaw: -0.15, shapeVariant: 3, formThreshold: 0.09, seed: 0.52 },
  { id: 'inner_road_n2', x: -3.8, y: INNER_ROAD_PUDDLE_Y, z: -38.0, widthX: 3.3, lengthZ: 5.2, yaw: 0.24, shapeVariant: 0, formThreshold: 0.17, seed: 0.68 },
  { id: 'inner_road_n3', x: 3.6, y: INNER_ROAD_PUDDLE_Y, z: -61.5, widthX: 2.9, lengthZ: 4.5, yaw: -0.12, shapeVariant: 1, formThreshold: 0.25, seed: 0.79 },
  { id: 'inner_road_e1', x: 16.8, y: INNER_ROAD_PUDDLE_Y, z: 3.7, widthX: 4.7, lengthZ: 3.0, yaw: 0.14, shapeVariant: 2, formThreshold: 0.11, seed: 0.19 },
  { id: 'inner_road_e2', x: 43.5, y: INNER_ROAD_PUDDLE_Y, z: -3.6, widthX: 5.0, lengthZ: 3.1, yaw: -0.2, shapeVariant: 3, formThreshold: 0.22, seed: 0.34 },
  { id: 'inner_road_w1', x: -17.5, y: INNER_ROAD_PUDDLE_Y, z: -3.7, widthX: 4.9, lengthZ: 3.1, yaw: -0.16, shapeVariant: 1, formThreshold: 0.1, seed: 0.61 },
  { id: 'inner_road_w2', x: -43.0, y: INNER_ROAD_PUDDLE_Y, z: 3.8, widthX: 4.6, lengthZ: 2.9, yaw: 0.21, shapeVariant: 0, formThreshold: 0.19, seed: 0.87 },

  // --- 2. 内側歩道脇（6箇所：歩道中腹の浅い水たまり、点字ブロック・自販機非干渉） ---
  { id: 'inner_sw_se', x: 8.2, y: INNER_SW_PUDDLE_Y, z: 21.0, widthX: 2.2, lengthZ: 3.4, yaw: 0.28, shapeVariant: 1, formThreshold: 0.12, seed: 0.15 },
  { id: 'inner_sw_sw', x: -8.2, y: INNER_SW_PUDDLE_Y, z: 32.0, widthX: 2.1, lengthZ: 3.2, yaw: -0.35, shapeVariant: 3, formThreshold: 0.18, seed: 0.39 },
  { id: 'inner_sw_ne', x: 8.2, y: INNER_SW_PUDDLE_Y, z: -20.5, widthX: 2.3, lengthZ: 3.3, yaw: -0.19, shapeVariant: 0, formThreshold: 0.15, seed: 0.57 },
  { id: 'inner_sw_nw', x: -8.2, y: INNER_SW_PUDDLE_Y, z: -31.5, widthX: 2.1, lengthZ: 3.5, yaw: 0.31, shapeVariant: 2, formThreshold: 0.23, seed: 0.72 },
  { id: 'inner_sw_e', x: 24.5, y: INNER_SW_PUDDLE_Y, z: 8.2, widthX: 3.4, lengthZ: 2.1, yaw: 0.12, shapeVariant: 3, formThreshold: 0.16, seed: 0.84 },
  { id: 'inner_sw_w', x: -24.0, y: INNER_SW_PUDDLE_Y, z: -8.2, widthX: 3.3, lengthZ: 2.1, yaw: -0.26, shapeVariant: 2, formThreshold: 0.21, seed: 0.93 },

  // --- 3. 外周道路ループ＆幹線アプローチ（6箇所） ---
  { id: 'outer_n1', x: -34.0, y: OUTER_ROAD_PUDDLE_Y, z: -130.0, widthX: 5.6, lengthZ: 3.4, yaw: 0.11, shapeVariant: 0, formThreshold: 0.13, seed: 0.08 },
  { id: 'outer_n2', x: 52.0, y: OUTER_ROAD_PUDDLE_Y, z: -137.5, widthX: 5.2, lengthZ: 3.3, yaw: -0.18, shapeVariant: 2, formThreshold: 0.24, seed: 0.29 },
  { id: 'outer_s1', x: 46.0, y: OUTER_ROAD_PUDDLE_Y, z: 130.2, widthX: 5.4, lengthZ: 3.5, yaw: 0.22, shapeVariant: 1, formThreshold: 0.16, seed: 0.48 },
  { id: 'outer_w1', x: -130.2, y: OUTER_ROAD_PUDDLE_Y, z: -34.0, widthX: 3.5, lengthZ: 5.5, yaw: -0.14, shapeVariant: 3, formThreshold: 0.15, seed: 0.64 },
  { id: 'outer_w2', x: -137.4, y: OUTER_ROAD_PUDDLE_Y, z: 42.0, widthX: 3.3, lengthZ: 5.2, yaw: 0.25, shapeVariant: 0, formThreshold: 0.26, seed: 0.77 },
  { id: 'outer_e1', x: 130.2, y: OUTER_ROAD_PUDDLE_Y, z: 38.0, widthX: 3.4, lengthZ: 5.4, yaw: -0.21, shapeVariant: 1, formThreshold: 0.19, seed: 0.91 },

  // --- 4. 駅前ロータリー広場＆ロータリー車道（5箇所） ---
  { id: 'rotary_plaza_w1', x: -24.0, y: ROTARY_PLAZA_PUDDLE_Y, z: 97.5, widthX: 2.8, lengthZ: 3.8, yaw: 0.34, shapeVariant: 2, formThreshold: 0.11, seed: 0.22 },
  { id: 'rotary_plaza_w2', x: -23.6, y: ROTARY_PLAZA_PUDDLE_Y, z: 111.0, widthX: 2.7, lengthZ: 3.6, yaw: -0.29, shapeVariant: 0, formThreshold: 0.18, seed: 0.45 },
  { id: 'rotary_plaza_e', x: 22.8, y: ROTARY_PLAZA_PUDDLE_Y, z: 104.0, widthX: 2.6, lengthZ: 3.9, yaw: 0.17, shapeVariant: 3, formThreshold: 0.14, seed: 0.67 },
  { id: 'rotary_road_n', x: 4.5, y: ROTARY_ROAD_PUDDLE_Y, z: 89.2, widthX: 4.4, lengthZ: 2.9, yaw: -0.32, shapeVariant: 1, formThreshold: 0.12, seed: 0.75 },
  { id: 'rotary_road_s', x: -5.2, y: ROTARY_ROAD_PUDDLE_Y, z: 118.4, widthX: 4.5, lengthZ: 2.9, yaw: 0.28, shapeVariant: 2, formThreshold: 0.21, seed: 0.89 },

  // --- 5. さくら中央公園 遊歩道（4箇所：噴水・ベンチ非干渉） ---
  { id: 'park_path_w', x: 38.5, y: PARK_WALKWAY_PUDDLE_Y, z: -102.0, widthX: 3.5, lengthZ: 2.4, yaw: 0.15, shapeVariant: 0, formThreshold: 0.12, seed: 0.17 },
  { id: 'park_path_e', x: 71.5, y: PARK_WALKWAY_PUDDLE_Y, z: -102.0, widthX: 3.6, lengthZ: 2.5, yaw: -0.24, shapeVariant: 3, formThreshold: 0.17, seed: 0.38 },
  { id: 'park_path_n', x: 55.0, y: PARK_WALKWAY_PUDDLE_Y, z: -112.5, widthX: 2.5, lengthZ: 3.5, yaw: 0.31, shapeVariant: 1, formThreshold: 0.2, seed: 0.62 },
  { id: 'park_path_s', x: 55.0, y: PARK_WALKWAY_PUDDLE_Y, z: -91.5, widthX: 2.6, lengthZ: 3.4, yaw: -0.19, shapeVariant: 2, formThreshold: 0.14, seed: 0.82 },

  // --- 6. 東側「日本商店街」エリア（3箇所：提灯や店舗明かりが映り込む情緒ある水たまり） ---
  { id: 'east_conn', x: 155.0, y: OUTER_ROAD_PUDDLE_Y, z: 2.2, widthX: 4.4, lengthZ: 2.8, yaw: 0.14, shapeVariant: 1, formThreshold: 0.13, seed: 0.26 },
  { id: 'east_street_n', x: 192.4, y: EAST_STREET_PUDDLE_Y, z: -26.5, widthX: 2.7, lengthZ: 4.3, yaw: -0.12, shapeVariant: 0, formThreshold: 0.1, seed: 0.54 },
  { id: 'east_street_s', x: 192.2, y: EAST_STREET_PUDDLE_Y, z: 8.5, widthX: 2.8, lengthZ: 4.5, yaw: 0.21, shapeVariant: 3, formThreshold: 0.16, seed: 0.78 },

  // --- 7. 西側「新都心・商業エリア」大通り（2箇所） ---
  { id: 'west_ave_1', x: -185.0, y: OUTER_ROAD_PUDDLE_Y, z: -3.4, widthX: 5.4, lengthZ: 3.3, yaw: -0.16, shapeVariant: 2, formThreshold: 0.14, seed: 0.33 },
  { id: 'west_ave_2', x: -222.0, y: OUTER_ROAD_PUDDLE_Y, z: 3.5, widthX: 5.6, lengthZ: 3.4, yaw: 0.19, shapeVariant: 0, formThreshold: 0.22, seed: 0.71 },
];

/**
 * 512×512 4種有機的水たまりシルエットアトラス（2×2タイル、RGBA8）。
 * - 正円・四角形を排除し、多調波極座標変形＋シームレス2Dノイズで不規則な自然窪みを生成。
 * - R: 水面アルファ＆深さベースマスク（縁が柔らかく路面へ溶け込む）
 * - G: 水たまり外周の湿り暗がりリム（濡れ滲み）
 * - B: 中央深さ勾配（鏡面反射・色味の自然変化用）
 */
function createOrganicPuddleMaskAtlas(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const variantSpecs = [
    { seed: 1031, a2: 0.17, p2: 0.4, a3: 0.11, p3: 1.9, a4: 0.06, p4: 0.7, a5: 0.04, p5: 2.8 },
    { seed: 2089, a2: 0.21, p2: 1.2, a3: 0.09, p3: 3.6, a4: 0.08, p4: 2.1, a5: 0.05, p5: 0.5 },
    { seed: 3191, a2: 0.14, p2: 2.5, a3: 0.14, p3: 0.8, a4: 0.07, p4: 4.3, a5: 0.04, p5: 1.7 },
    { seed: 4273, a2: 0.19, p2: 3.9, a3: 0.12, p3: 2.4, a4: 0.06, p4: 1.1, a5: 0.055, p5: 3.8 },
  ] as const;

  const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let vIdx = 0; vIdx < 4; vIdx += 1) {
    const spec = variantSpecs[vIdx];
    const ox = (vIdx & 1) * half;
    const oy = (vIdx >> 1) * half;

    for (let ly = 0; ly < half; ly += 1) {
      const nv = ly / (half - 1);
      const ny = nv * 2 - 1; // -1 .. +1
      for (let lx = 0; lx < half; lx += 1) {
        const nu = lx / (half - 1);
        const nx = nu * 2 - 1; // -1 .. +1
        const r = Math.hypot(nx, ny);
        const theta = Math.atan2(ny, nx);

        // 多調波の有機的な外形半径（0.48..0.84 付近で複雑にうねる）
        const harmonic =
          0.66 +
          spec.a2 * Math.cos(2 * theta + spec.p2) +
          spec.a3 * Math.cos(3 * theta + spec.p3) +
          spec.a4 * Math.cos(4 * theta + spec.p4) +
          spec.a5 * Math.cos(5 * theta + spec.p5);

        // 路面アスファルト粒に沿った局所的な凸凹歪み
        const nLow = samplePeriodicNoise(nu, nv, 4, 4, spec.seed) - 0.5;
        const nMid = samplePeriodicNoise(nu, nv, 9, 9, spec.seed + 77) - 0.5;
        const nFine = samplePeriodicNoise(nu, nv, 18, 18, spec.seed + 199) - 0.5;
        const localRadius = Math.min(
          0.91,
          Math.max(0.28, harmonic + nLow * 0.2 + nMid * 0.09 + nFine * 0.035),
        );

        // タイル端に絶対に触れないセーフティフェード（四角クリップ完全防止）
        const boxEdge = Math.max(Math.abs(nx), Math.abs(ny));
        const borderGuard = 1.0 - smoothstep(0.86, 0.97, boxEdge);

        // 正規化距離 (0=中心, 1=水たまり外縁)
        const dNorm = r / localRadius;
        const waterField = Math.max(0, 1.0 - dNorm) * borderGuard;
        // R: なめらかな水面存在ポテンシャル（シェーダで雨量に応じて拡大・縮小）
        const rChan = smoothstep(0.0, 0.65, waterField);
        // G: 水たまり周囲に広がる湿り暗がりリム
        const dampField = Math.max(0, 1.16 - dNorm) * borderGuard;
        const gChan = smoothstep(0.02, 0.42, dampField);
        // B: 中心ほど深い水深プロファイル
        const bChan = smoothstep(0.05, 0.85, waterField);

        const idx = ((oy + ly) * size + (ox + lx)) * 4;
        img.data[idx] = Math.round(rChan * 255);
        img.data[idx + 1] = Math.round(gChan * 255);
        img.data[idx + 2] = Math.round(bChan * 255);
        img.data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * PHASE 5-F3a: リアルな地面の水たまり（鏡面反射・雨粒波紋アニメーション・足元＆タイヤ水しぶき）。
 *
 * - 水素材: 既存 5-F1 噴水の 512px 完全シームレス手続き型水ノーマルマップ生成技術を再利用し、
 *   512px 4種有機的シルエットアトラス＋GPU 2層同心雨粒波紋シェーダを組み合わせ（外部大容量素材不要）。
 * - 描画負荷: 水たまり 36 箇所 = 1 DC InstancedMesh（乾燥時は visible=false で 0 DC）、
 *   足元/タイヤ水しぶき = 1 DC 固定160粒 Points（非アクティブ時は 0 DC）。
 * - castShadow = 0・コライダー追加 0・毎フレームゼロアロケーション。
 */
export class RainPuddleSystem {
  private readonly scene: THREE.Scene;
  private readonly placements: readonly PuddlePlacementSpec[];

  private readonly maskAtlasTex: THREE.CanvasTexture;
  private readonly waterNormalTex: THREE.CanvasTexture;
  private readonly dropletTex: THREE.CanvasTexture;

  private readonly puddleGeo: THREE.BufferGeometry;
  private readonly puddleMat: THREE.MeshStandardMaterial;
  private readonly puddleInst: THREE.InstancedMesh;

  // シェーダ共有ユニフォーム（毎フレームゼロアロケーション更新）
  private readonly uPuddleLevel = { value: 0.0 };
  private readonly uRainRate = { value: 0.0 };
  private readonly uPuddleTime = { value: 0.0 };
  private readonly uNightFactor = { value: 0.0 };

  private puddleLevel = 0.0;
  private elapsedSec = 0.0;
  private rippleTimeSec = 0.0;
  private lastRainRate = 0.0;

  // 足元・タイヤ水しぶきパーティクル（160粒固定プール・ゼロアロケーション）
  private readonly splashGeo: THREE.BufferGeometry;
  private readonly splashMat: THREE.PointsMaterial;
  private readonly splashPoints: THREE.Points;
  private readonly splashPosArray: Float32Array;
  private readonly splashPosAttr: THREE.BufferAttribute;
  private readonly splashes: SplashParticle[] = [];
  private splashSeed = 246813579;
  private wheelSprayAccum = 0;

  private readonly sampleScratch: PuddleSampleResult = {
    inPuddle: false,
    depth01: 0,
    surfaceY: 0,
  };

  constructor(
    scene: THREE.Scene,
    maxAnisotropy: number,
    placements: readonly PuddlePlacementSpec[] = RAIN_PUDDLE_PLACEMENTS,
  ) {
    this.scene = scene;
    this.placements = placements;

    const aniso = Math.min(4, Math.max(1, maxAnisotropy));
    this.maskAtlasTex = createOrganicPuddleMaskAtlas(aniso);
    // 既存 5-F1 の 512px 完全シームレス水面法線マップ技術を再利用
    this.waterNormalTex = createSeamlessWaterNormalTexture(512, aniso, 1);
    this.waterNormalTex.repeat.set(2.0, 2.0);
    // 既存 5-F1 の 64px ソフト水滴テクスチャを再利用（プレイヤー滴下水滴とも共有可能）
    this.dropletTex = createWaterDropletParticleTexture();

    // 水平 1x1 基準平面（+Y 法線、UV 0..1）
    this.puddleGeo = new THREE.PlaneGeometry(1, 1);
    this.puddleGeo.rotateX(-Math.PI / 2);

    const count = placements.length;
    const paramsArr = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const p = placements[i];
      paramsArr[i * 4] = p.shapeVariant;
      paramsArr[i * 4 + 1] = p.seed;
      paramsArr[i * 4 + 2] = p.formThreshold;
      paramsArr[i * 4 + 3] = Math.sqrt(p.widthX * p.lengthZ);
    }
    this.puddleGeo.setAttribute(
      'aPuddleParams',
      new THREE.InstancedBufferAttribute(paramsArr, 4),
    );

    this.puddleMat = new THREE.MeshStandardMaterial({
      color: PUDDLE_DAY_TINT.clone(),
      normalMap: this.waterNormalTex,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.055,
      metalness: 0.14,
      envMapIntensity: 2.05,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: true,
    });

    this.installPuddleShader(this.puddleMat);

    this.puddleInst = new THREE.InstancedMesh(this.puddleGeo, this.puddleMat, count);
    this.puddleInst.name = 'Phase5F3aRainPuddles';
    this.puddleInst.castShadow = false;
    this.puddleInst.receiveShadow = true;
    this.puddleInst.frustumCulled = false;
    this.puddleInst.renderOrder = 2;
    this.puddleInst.visible = false;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.widthX, 1, p.lengthZ);
      dummy.updateMatrix();
      this.puddleInst.setMatrixAt(i, dummy.matrix);
    }
    this.puddleInst.instanceMatrix.needsUpdate = true;
    this.scene.add(this.puddleInst);

    // 足元＆タイヤ水しぶきパーティクル（160粒固定バッファ）
    this.splashPosArray = new Float32Array(SPLASH_PARTICLE_COUNT * 3);
    for (let i = 0; i < SPLASH_PARTICLE_COUNT; i += 1) {
      this.splashPosArray[i * 3 + 1] = -999;
      this.splashes.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.35,
        floorY: 0,
      });
    }
    this.splashPosAttr = new THREE.BufferAttribute(this.splashPosArray, 3);
    this.splashPosAttr.setUsage(THREE.DynamicDrawUsage);

    this.splashGeo = new THREE.BufferGeometry();
    this.splashGeo.setAttribute('position', this.splashPosAttr);

    this.splashMat = new THREE.PointsMaterial({
      color: SPLASH_DAY_COLOR.getHex(),
      map: this.dropletTex,
      size: 0.11,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true,
    });

    this.splashPoints = new THREE.Points(this.splashGeo, this.splashMat);
    this.splashPoints.name = 'Phase5F3aPuddleSplashes';
    this.splashPoints.castShadow = false;
    this.splashPoints.receiveShadow = false;
    this.splashPoints.frustumCulled = false;
    this.splashPoints.visible = false;
    this.scene.add(this.splashPoints);
  }

  /**
   * 共有 64px ソフト水滴テクスチャを他モジュール（PlayerWetnessController 等）へ供給し VRAM を節約。
   */
  public getSharedDropletTexture(): THREE.Texture {
    return this.dropletTex;
  }

  public getPuddleLevel(): number {
    return this.puddleLevel;
  }

  public getStats(): RainPuddleStats {
    return {
      puddleCount: this.placements.length,
      activeDrawCallsWhenRaining: 2, // Puddle InstancedMesh (1) + Splash Points (1)
      activeDrawCallsWhenDry: 0,
      castShadowCount: 0,
      colliderCount: 0,
      waterAssetRoute:
        'Reused 5-F1 procedural 512px seamless multi-wave water normal + 512px 4-shape organic puddle mask atlas + GPU dual-layer raindrop ripple normal shader (Poly Haven API unreachable in VM)',
      // puddleMaskAtlas 512x512 RGBA8 (1.00 / 1.33) + waterNormal 512x512 RGBA8 (1.00 / 1.33) + droplet 64x64 RGBA8 (0.016 / 0.021)
      estimatedVramBaseMB: 2.02,
      estimatedVramWithMipmapsMB: 2.69,
    };
  }

  private installPuddleShader(mat: THREE.MeshStandardMaterial): void {
    const maskTex = this.maskAtlasTex;
    const uLevel = this.uPuddleLevel;
    const uRain = this.uRainRate;
    const uTime = this.uPuddleTime;
    const uNight = this.uNightFactor;

    mat.customProgramCacheKey = () => PUDDLE_SHADER_KEY;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPuddleMaskAtlas = { value: maskTex };
      shader.uniforms.uPuddleLevel = uLevel;
      shader.uniforms.uRainRate = uRain;
      shader.uniforms.uPuddleTime = uTime;
      shader.uniforms.uPuddleNight = uNight;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute vec4 aPuddleParams;
varying vec2 vPuddleLocalUv;
varying vec4 vPuddleParams;
varying vec3 vPuddleViewTangent;
varying vec3 vPuddleViewBitangent;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vPuddleLocalUv = uv;
vPuddleParams = aPuddleParams;
#ifdef USE_INSTANCING
  vPuddleViewTangent = normalize((modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vPuddleViewBitangent = normalize((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
#else
  vPuddleViewTangent = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vPuddleViewBitangent = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
#endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D uPuddleMaskAtlas;
uniform float uPuddleLevel;
uniform float uRainRate;
uniform float uPuddleTime;
uniform float uPuddleNight;
varying vec2 vPuddleLocalUv;
varying vec4 vPuddleParams;
varying vec3 vPuddleViewTangent;
varying vec3 vPuddleViewBitangent;

vec2 puddleHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// 1層のランダム雨粒着水リング波紋：xy=法線勾配、z=波頭微ハイライト
vec3 evalPuddleRippleLayer(vec2 uvMetric, float tSec, float seedOff) {
  vec2 cell = floor(uvMetric);
  vec2 local = fract(uvMetric);
  vec2 grad = vec2(0.0);
  float crest = 0.0;

  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 nb = cell + vec2(float(ox), float(oy));
      vec2 rnd = puddleHash22(nb + vec2(seedOff * 17.3, seedOff * 31.7));
      // ランダム着水周期（約 0.85〜1.35 秒ごと）
      float cycle = fract(tSec * (0.76 + rnd.x * 0.42) + rnd.y);
      vec2 center = vec2(float(ox), float(oy)) + 0.18 + 0.64 * puddleHash22(nb + vec2(floor(tSec * (0.76 + rnd.x * 0.42) + rnd.y) * 5.7, 9.1));
      vec2 delta = local - center;
      float dist = length(delta);
      float ringRadius = cycle * 0.72;
      float band = dist - ringRadius;
      float width = 0.055 + cycle * 0.045;
      float env = exp(-(band * band) / (width * width)) * (1.0 - cycle) * smoothstep(0.0, 0.07, cycle) * smoothstep(0.88, 0.15, dist);
      float waveSlope = -sin(band * 56.0) * env;
      vec2 dir = delta / max(dist, 0.002);
      grad += dir * waveSlope;
      crest += max(0.0, cos(band * 56.0)) * env;
    }
  }
  return vec3(grad, crest);
}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
float pVariant = floor(vPuddleParams.x + 0.5);
vec2 pTileOff = vec2(mod(pVariant, 2.0) * 0.5, floor(pVariant * 0.5) * 0.5);
vec2 pAtlasUv = pTileOff + clamp(vPuddleLocalUv, 0.01, 0.99) * 0.5;
vec3 pMask = texture2D(uPuddleMaskAtlas, pAtlasUv).rgb;

// 窪み閾値を超えると中央から外側へ有機的に広がり、止むと縁からゆっくり乾いて消える
float pLocalFill = clamp((uPuddleLevel - vPuddleParams.z * 0.55) / max(0.25, 1.0 - vPuddleParams.z * 0.55), 0.0, 1.0);
float pGrowCut = mix(0.94, 0.16, pLocalFill);
float pWaterAlpha = smoothstep(pGrowCut, pGrowCut + 0.24, pMask.r) * smoothstep(0.0, 0.18, pLocalFill);
float pDampRim = smoothstep(pGrowCut - 0.12, pGrowCut + 0.16, pMask.g) * (1.0 - pWaterAlpha) * pLocalFill * 0.48;
float pTotalAlpha = clamp(pWaterAlpha * (0.76 + 0.16 * pMask.b) + pDampRim, 0.0, 0.92);
if (pTotalAlpha < 0.01) discard;

// 雨粒の波紋（2層スケール合成：雨天時に活発、止みかけで静かな鏡面へ収束）
float pRippleScale = max(1.6, vPuddleParams.w * 0.65);
vec2 pMetricUv = vPuddleLocalUv * pRippleScale;
vec3 pRip1 = evalPuddleRippleLayer(pMetricUv, uPuddleTime, vPuddleParams.y);
vec3 pRip2 = evalPuddleRippleLayer(pMetricUv * 1.62 + vec2(3.7, 1.9), uPuddleTime * 1.18 + 0.4, vPuddleParams.y + 0.53);
float pRippleStrength = uRainRate * pWaterAlpha;
vec2 pRippleGrad = (pRip1.xy * 0.58 + pRip2.xy * 0.42) * pRippleStrength;
float pRippleCrest = clamp((pRip1.z * 0.6 + pRip2.z * 0.4) * pRippleStrength, 0.0, 1.0);

// 縁の濡れ滲みは暗めアスファルト調、中央水面は空・街灯が映える澄んだ暗水色＋波紋ハイライト
vec3 pRimCol = vec3(0.06, 0.07, 0.085);
vec3 pWaterCol = mix(diffuseColor.rgb * 0.85, diffuseColor.rgb * 1.15, pMask.b);
vec3 pCrestTint = mix(vec3(0.55, 0.64, 0.72), vec3(0.42, 0.48, 0.56), uPuddleNight);
diffuseColor.rgb = mix(pRimCol, pWaterCol, pWaterAlpha) + pCrestTint * pRippleCrest * 0.26;
diffuseColor.a = pTotalAlpha;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
// 水面本体は極低粗さ（鏡面反射）、外周の湿り滲み縁はやや高め粗さで自然に路面へ接続
roughnessFactor = mix(0.28, 0.045 + pRippleCrest * 0.08, pWaterAlpha);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
// 既存の 512px 風波ノーマルマップに雨粒の同心波紋法線摂動をビュー空間接線基底で合成
normal = normalize(normal + (vPuddleViewTangent * pRippleGrad.x + vPuddleViewBitangent * pRippleGrad.y) * 0.34);`,
        );
    };
    mat.needsUpdate = true;
  }

  private nextRand(): number {
    this.splashSeed = (Math.imul(this.splashSeed, 1664525) + 1013904223) >>> 0;
    return this.splashSeed / 0xffffffff;
  }

  /**
   * 指定ワールド (x, z) が現在形成中の水たまりの上にあるかを O(N=36) ゼロアロケーションで判定。
   */
  public samplePuddleAt(
    x: number,
    z: number,
    out: PuddleSampleResult,
  ): boolean {
    out.inPuddle = false;
    out.depth01 = 0;
    out.surfaceY = 0;

    if (this.puddleLevel < 0.14) return false;

    for (let i = 0; i < this.placements.length; i += 1) {
      const p = this.placements[i];
      const fill =
        (this.puddleLevel - p.formThreshold * 0.55) /
        Math.max(0.25, 1.0 - p.formThreshold * 0.55);
      if (fill < 0.18) continue;

      const rx = x - p.x;
      const rz = z - p.z;
      const maxR = Math.max(p.widthX, p.lengthZ) * 0.45;
      if (rx * rx + rz * rz > maxR * maxR) continue;

      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      const lx = rx * cos - rz * sin;
      const lz = rx * sin + rz * cos;
      // 水たまりサイズに応じた有効楕円半径（実際の有機シルエット内部に整合）
      const radiusFactor = 0.28 + 0.14 * Math.min(1, fill);
      const nx = lx / (p.widthX * radiusFactor);
      const nz = lz / (p.lengthZ * radiusFactor);
      const dSq = nx * nx + nz * nz;
      if (dSq <= 1.0) {
        out.inPuddle = true;
        out.depth01 = Math.min(1, (1.0 - Math.sqrt(dSq)) * Math.min(1, fill));
        out.surfaceY = p.y;
        return true;
      }
    }
    return false;
  }

  /**
   * プレイヤーの足元（歩行・ダッシュ・着地）から控えめでリアルな水しぶきを発生させる。
   */
  public emitFootSplash(
    x: number,
    surfaceY: number,
    z: number,
    horizontalSpeedMs: number,
    isLanding = false,
  ): void {
    const intensityMul = 0.45 + 0.55 * Math.max(0, Math.min(1, this.lastRainRate));
    const baseCount = isLanding
      ? 12
      : horizontalSpeedMs > 3.0
        ? 8
        : 5;
    const count = Math.max(2, Math.round(baseCount * intensityMul));
    const speedScale =
      (isLanding
        ? 1.45
        : Math.max(0.65, Math.min(1.5, horizontalSpeedMs / 3.2))) *
      (0.72 + 0.28 * intensityMul);

    for (let i = 0; i < count; i += 1) {
      const angle = this.nextRand() * Math.PI * 2;
      const outSpeed = (0.45 + this.nextRand() * 0.95) * speedScale;
      const upSpeed = (1.15 + this.nextRand() * 1.45) * speedScale;
      this.spawnSplashParticle(
        x + Math.cos(angle) * (0.06 + this.nextRand() * 0.1),
        surfaceY + 0.04,
        z + Math.sin(angle) * (0.06 + this.nextRand() * 0.1),
        Math.cos(angle) * outSpeed,
        upSpeed,
        Math.sin(angle) * outSpeed,
        0.24 + this.nextRand() * 0.18,
        surfaceY,
      );
    }
  }

  /**
   * 車両（車・スーパーカー・バイク・自転車・AI交通）のタイヤ通過時に水しぶきを発生させる。
   * 水たまり通過中であれば true を返す（水はね音トリガー用）。
   */
  public emitVehicleWheelSplashes(
    x: number,
    z: number,
    yaw: number,
    halfW: number,
    halfD: number,
    speedMs: number,
    isTwoWheeled: boolean,
    dt: number,
    isPlayerVehicle = false,
  ): boolean {
    const absSpeed = Math.abs(speedMs);
    if (absSpeed < 0.85 || this.puddleLevel < 0.18) return false;

    // まず車体中心付近で広域判定し、水たまり近傍のときのみタイヤ別しぶきを発生
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const leftX = Math.cos(yaw);
    const leftZ = -Math.sin(yaw);

    const rearOffset = -halfD * 0.62;
    const frontOffset = halfD * 0.58;
    const sideOffset = isTwoWheeled ? 0 : halfW * 0.82;

    let hitAny = false;
    let hitY = 0;

    // 後輪側（メイン水しぶき）＆前輪側を確認
    const checkPoints: ReadonlyArray<[number, number]> = isTwoWheeled
      ? [
          [x + fwdX * rearOffset, z + fwdZ * rearOffset],
          [x + fwdX * frontOffset, z + fwdZ * frontOffset],
        ]
      : [
          [x + fwdX * rearOffset + leftX * sideOffset, z + fwdZ * rearOffset + leftZ * sideOffset],
          [x + fwdX * rearOffset - leftX * sideOffset, z + fwdZ * rearOffset - leftZ * sideOffset],
          [x + fwdX * frontOffset + leftX * sideOffset, z + fwdZ * frontOffset + leftZ * sideOffset],
          [x + fwdX * frontOffset - leftX * sideOffset, z + fwdZ * frontOffset - leftZ * sideOffset],
        ];

    const speedNorm = Math.min(1, absSpeed / 22.0);
    const rainSplashMul = 0.45 + 0.55 * Math.max(0, Math.min(1, this.lastRainRate));
    const ratePerSec = (isPlayerVehicle ? 46 : 20) * (0.35 + speedNorm * 0.95) * rainSplashMul;
    this.wheelSprayAccum += dt * ratePerSec;
    const maxBudget = isPlayerVehicle ? 5 : 2;
    let spawnCount = Math.min(maxBudget, Math.floor(this.wheelSprayAccum));
    if (spawnCount > 0) {
      this.wheelSprayAccum -= spawnCount;
    }

    const dirSign = speedMs >= 0 ? 1 : -1;
    for (let i = 0; i < checkPoints.length; i += 1) {
      const wx = checkPoints[i][0];
      const wz = checkPoints[i][1];
      if (!this.samplePuddleAt(wx, wz, this.sampleScratch)) continue;
      hitAny = true;
      hitY = this.sampleScratch.surfaceY;

      if (spawnCount > 0) {
        const perWheel = Math.max(1, Math.ceil(spawnCount / 2));
        for (let k = 0; k < perWheel && spawnCount > 0; k += 1) {
          spawnCount -= 1;
          const sideSign = isTwoWheeled
            ? this.nextRand() < 0.5
              ? -1
              : 1
            : i % 2 === 0
              ? 1
              : -1;
          const lateral = (0.65 + this.nextRand() * 1.45) * (0.55 + speedNorm * 0.85) * sideSign;
          const backward = -(0.6 + this.nextRand() * 1.8) * dirSign * (0.45 + speedNorm * 0.9);
          const upward = (1.1 + this.nextRand() * 2.1) * (0.55 + speedNorm * 0.95);
          this.spawnSplashParticle(
            wx + (this.nextRand() - 0.5) * 0.16,
            hitY + 0.05,
            wz + (this.nextRand() - 0.5) * 0.16,
            leftX * lateral + fwdX * backward,
            upward,
            leftZ * lateral + fwdZ * backward,
            0.22 + this.nextRand() * 0.2,
            hitY,
          );
        }
      }
    }

    if (!hitAny && this.wheelSprayAccum > 2) {
      this.wheelSprayAccum = 0;
    }
    return hitAny;
  }

  private spawnSplashParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    floorY: number,
  ): void {
    for (let i = 0; i < SPLASH_PARTICLE_COUNT; i += 1) {
      const p = this.splashes[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.age = 0;
        p.life = life;
        p.floorY = floorY;
        return;
      }
    }
  }

  /**
   * 毎フレーム更新：
   * - 雨天時に水たまりが徐々に現れて広がり、止むとゆっくり乾いて消滅
   * - 昼・夕・夜に応じた鏡面反射トーン＆波紋アニメーション
   * - 足元＆タイヤの水しぶきパーティクル更新（ゼロアロケーション）
   */
  public update(
    dt: number,
    rainAmount: number,
    nightFactor: number,
    sunsetFactor = 0,
  ): void {
    if (dt <= 0) return;
    this.elapsedSec += dt;

    const clampedRain = Math.max(0, Math.min(1, rainAmount));
    this.lastRainRate = clampedRain;
    this.rippleTimeSec += dt * (0.58 + clampedRain * 0.42);
    if (clampedRain > 0.08) {
      // 小雨(0.34)では浅く繊細な水たまり(約0.41)、本降り(1.0)では十分な広がりへ双方向補間
      const target = Math.min(1, Math.pow(clampedRain, 0.82));
      if (this.puddleLevel < target) {
        this.puddleLevel = Math.min(
          target,
          this.puddleLevel + dt * 0.085 * Math.max(0.45, clampedRain),
        );
      } else if (this.puddleLevel > target) {
        this.puddleLevel = Math.max(target, this.puddleLevel - dt * 0.052);
      }
    } else {
      // 晴れ・曇り・霧へ切替後は約 14 秒かけて縁からゆっくり乾いて消える
      this.puddleLevel = Math.max(0, this.puddleLevel - dt * 0.072);
    }

    const showPuddles = this.puddleLevel > 0.004;
    this.puddleInst.visible = showPuddles;

    if (showPuddles) {
      this.uPuddleLevel.value = this.puddleLevel;
      this.uRainRate.value = clampedRain;
      this.uPuddleTime.value = this.rippleTimeSec;
      this.uNightFactor.value = nightFactor;

      // 512px 風波法線マップをわずかに流し、静水ではなく屋外の風揺らぎを表現
      const flowMul = 0.025 + clampedRain * 0.055;
      this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + dt * flowMul) % 1;
      this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y + dt * flowMul * 0.72) % 1;
      const normalStrength = 0.07 + clampedRain * 0.11;
      this.puddleMat.normalScale.set(normalStrength, normalStrength);

      // 時間帯に応じた水面色＆PMREM鏡面反射強度（昼の空・夕焼け・夜の街灯/ネオン映り込み）
      PUDDLE_TINT_SCRATCH.copy(PUDDLE_DAY_TINT)
        .lerp(PUDDLE_SUNSET_TINT, sunsetFactor)
        .lerp(PUDDLE_NIGHT_TINT, nightFactor);
      this.puddleMat.color.copy(PUDDLE_TINT_SCRATCH);
      this.puddleMat.envMapIntensity =
        2.05 + sunsetFactor * 0.3 + nightFactor * 0.65;
    }

    // 足元＆タイヤの水しぶきパーティクル更新
    let aliveCount = 0;
    const posArr = this.splashPosArray;
    for (let i = 0; i < SPLASH_PARTICLE_COUNT; i += 1) {
      const p = this.splashes[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.life || p.y < p.floorY) {
        p.active = false;
        posArr[i * 3 + 1] = -999;
        continue;
      }

      p.vy += SPLASH_GRAVITY * dt;
      p.vx *= 1 - Math.min(0.4, dt * 1.4);
      p.vz *= 1 - Math.min(0.4, dt * 1.4);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      posArr[i * 3] = p.x;
      posArr[i * 3 + 1] = p.y;
      posArr[i * 3 + 2] = p.z;
      aliveCount += 1;
    }

    if (aliveCount > 0) {
      this.splashPoints.visible = true;
      SPLASH_COLOR_SCRATCH.copy(SPLASH_DAY_COLOR).lerp(
        SPLASH_NIGHT_COLOR,
        nightFactor,
      );
      this.splashMat.color.copy(SPLASH_COLOR_SCRATCH);
      this.splashPosAttr.needsUpdate = true;
    } else if (this.splashPoints.visible) {
      this.splashPoints.visible = false;
    }
  }

  public dispose(): void {
    this.scene.remove(this.puddleInst);
    this.puddleInst.dispose();
    this.puddleGeo.dispose();
    this.puddleMat.dispose();

    this.scene.remove(this.splashPoints);
    this.splashGeo.dispose();
    this.splashMat.dispose();

    this.maskAtlasTex.dispose();
    this.waterNormalTex.dispose();
    this.dropletTex.dispose();
  }
}
