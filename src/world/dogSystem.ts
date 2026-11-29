import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { CollisionWorld } from './collisionWorld';

export type DogBehaviorState = 'walk' | 'sniff' | 'sit' | 'yield' | 'happy';

export interface PettableDogInfo {
  id: string;
  name: string;
  x: number;
  z: number;
  dist: number;
  rewardReady: boolean;
  cooldownRemainingSec: number;
}

export interface DogPetResult {
  petted: boolean;
  dogId: string;
  dogName: string;
  rewardYen: number;
  rewardGranted: boolean;
  cooldownRemainingSec: number;
}

export interface MinimapDogPoint {
  x: number;
  z: number;
}

interface DogZoneConfig {
  id: string;
  name: string;
  coatTintHex: number;
  scale: number;
  cruiseSpeedMs: number;
  waypoints: ReadonlyArray<{ x: number; z: number }>;
}

interface DogUniformRefs {
  uWalkPhase: { value: number };
  uWalkAmp: { value: number };
  uTailWag: { value: number };
  uTailLift: { value: number };
  uHeadYaw: { value: number };
  uHeadPitch: { value: number };
  uHeadRoll: { value: number };
  uSitBlend: { value: number };
  uBreathPhase: { value: number };
  uHappyWiggle: { value: number };
}

interface DogInstance {
  config: DogZoneConfig;
  root: THREE.Group;
  meshHolder: THREE.Group;
  uniforms: DogUniformRefs;
  material: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: DogBehaviorState;
  stateTimer: number;
  stateDuration: number;
  walkPhase: number;
  walkAmp: number;
  tailPhase: number;
  breathPhase: number;
  sitBlend: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  happyWiggle: number;
  happyHopY: number;
  wpIdx: number;
  targetX: number;
  targetZ: number;
  yieldDirX: number;
  yieldDirZ: number;
  petRewardCooldownSec: number;
  lastHeartEmitSec: number;
}

const DOG_OPT_URL = './assets/props/optimized/dog_opt.glb';
const DOG_COLLISION_RADIUS = 0.34;
const DOG_HEIGHT_M = 0.7;
const DOG_PET_REWARD_YEN = 100;
const DOG_PET_REWARD_COOLDOWN_SEC = 25.0;
const DOG_SHADER_KEY = 'living-dog-rig-v1';
const DOG_ANIMATE_MAX_DIST = 95.0;
const DOG_VISIBLE_MAX_DIST = 140.0;

/**
 * PHASE 5-F2: 3エリアに配置する自律散歩犬の定義。
 * - 全個体で最適化済み `dog_opt.glb` のジオメトリ＆テクスチャを完全共有（VRAM増分ほぼゼロ・castShadow=false）。
 * - 歩道・公園・駅前広場の安全ルートを気ままに散歩／匂い嗅ぎ／お座り休憩する。
 */
const DOG_CONFIGS: readonly DogZoneConfig[] = [
  {
    id: 'dog_ne_sidewalk',
    name: 'ハチ',
    coatTintHex: 0xffffff,
    scale: 0.94,
    cruiseSpeedMs: 1.12,
    waypoints: [
      { x: 7.9, z: -15.0 },
      { x: 7.9, z: -26.5 },
      { x: 9.2, z: -30.0 },
      { x: 9.2, z: -14.0 },
      { x: 11.2, z: -9.4 },
      { x: 21.5, z: -9.4 },
      { x: 21.5, z: -7.6 },
      { x: 9.6, z: -8.6 },
    ],
  },
  {
    id: 'dog_park_sakura',
    name: 'モモ',
    coatTintHex: 0xffe8c2,
    scale: 1.03,
    cruiseSpeedMs: 1.24,
    waypoints: [
      { x: 48.5, z: -98.0 },
      { x: 55.0, z: -94.0 },
      { x: 61.5, z: -98.0 },
      { x: 63.0, z: -105.5 },
      { x: 55.0, z: -110.2 },
      { x: 47.0, z: -105.5 },
      { x: 42.5, z: -102.0 },
    ],
  },
  {
    id: 'dog_plaza_station',
    name: 'コロ',
    coatTintHex: 0xd0a282,
    scale: 0.96,
    cruiseSpeedMs: 1.16,
    waypoints: [
      { x: -24.0, z: 93.5 },
      { x: -22.2, z: 101.5 },
      { x: -24.0, z: 110.5 },
      { x: -20.5, z: 115.0 },
      { x: -19.2, z: 104.5 },
      { x: -21.0, z: 91.5 },
    ],
  },
];

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * 3D ハートエフェクト用の共有 64px テクスチャ（1回のみ生成）。
 */
function createHeartSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size * 0.5, size * 0.54);

    // 柔らかなピンクハロー
    const glow = ctx.createRadialGradient(0, -2, 4, 0, -2, 28);
    glow.addColorStop(0, 'rgba(255, 110, 150, 0.55)');
    glow.addColorStop(1, 'rgba(255, 110, 150, 0.0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -2, 28, 0, Math.PI * 2);
    ctx.fill();

    // ハートシェイプ本体
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.bezierCurveTo(-22, 2, -24, -18, -10, -20);
    ctx.bezierCurveTo(-3, -21, 0, -13, 0, -11);
    ctx.bezierCurveTo(0, -13, 3, -21, 10, -20);
    ctx.bezierCurveTo(24, -18, 22, 2, 0, 16);
    ctx.closePath();

    const fill = ctx.createLinearGradient(0, -20, 0, 16);
    fill.addColorStop(0, '#ff85a8');
    fill.addColorStop(0.45, '#ff477e');
    fill.addColorStop(1, '#e11d48');
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255, 240, 246, 0.92)';
    ctx.stroke();

    // ハイライト艶
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-8.5, -11, 4.2, 2.3, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1 ドローコール・ゼロアロケーションの 3D ハート浮遊パーティクルプール。
 */
class HeartParticlePool {
  private static readonly MAX_HEARTS = 28;
  private readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly positions: Float32Array;
  private readonly alphas: Float32Array;
  private readonly sizes: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;

  private readonly velX = new Float32Array(HeartParticlePool.MAX_HEARTS);
  private readonly velY = new Float32Array(HeartParticlePool.MAX_HEARTS);
  private readonly velZ = new Float32Array(HeartParticlePool.MAX_HEARTS);
  private readonly age = new Float32Array(HeartParticlePool.MAX_HEARTS);
  private readonly life = new Float32Array(HeartParticlePool.MAX_HEARTS);
  private readonly phase = new Float32Array(HeartParticlePool.MAX_HEARTS);
  private activeCount = 0;
  private cursor = 0;

  constructor(parent: THREE.Group) {
    const count = HeartParticlePool.MAX_HEARTS;
    this.positions = new Float32Array(count * 3);
    this.alphas = new Float32Array(count);
    this.sizes = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      this.positions[i * 3 + 1] = -999;
      this.alphas[i] = 0;
      this.sizes[i] = 0;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);
    this.geometry.setAttribute('aSize', this.sizeAttr);

    this.texture = createHeartSpriteTexture();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.texture },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aSize;
        varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp((aSize * 210.0 * uPixelRatio) / dist, 0.0, 64.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.05) discard;
          gl_FragColor = vec4(tex.rgb, tex.a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'DogHeartParticles';
    this.points.frustumCulled = false;
    this.points.visible = false;
    parent.add(this.points);
  }

  public burst(x: number, y: number, z: number, count = 6): void {
    for (let k = 0; k < count; k += 1) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % HeartParticlePool.MAX_HEARTS;

      const angle = (k / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
      const spread = 0.14 + Math.random() * 0.22;
      this.positions[idx * 3] = x + Math.cos(angle) * spread;
      this.positions[idx * 3 + 1] = y + 0.56 + Math.random() * 0.22;
      this.positions[idx * 3 + 2] = z + Math.sin(angle) * spread;

      this.velX[idx] = Math.cos(angle) * (0.16 + Math.random() * 0.18);
      this.velY[idx] = 0.62 + Math.random() * 0.42;
      this.velZ[idx] = Math.sin(angle) * (0.16 + Math.random() * 0.18);
      this.age[idx] = 0;
      this.life[idx] = 1.15 + Math.random() * 0.55;
      this.phase[idx] = Math.random() * Math.PI * 2;
      this.alphas[idx] = 1.0;
      this.sizes[idx] = 0.24 + Math.random() * 0.14;
    }
    this.activeCount = HeartParticlePool.MAX_HEARTS;
    this.points.visible = true;
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }

  public update(dt: number, dpr: number): void {
    if (this.activeCount === 0) return;
    this.material.uniforms.uPixelRatio.value = Math.min(2, Math.max(0.75, dpr));

    let alive = 0;
    for (let i = 0; i < HeartParticlePool.MAX_HEARTS; i += 1) {
      const maxLife = this.life[i];
      if (maxLife <= 0) continue;

      const nextAge = this.age[i] + dt;
      if (nextAge >= maxLife) {
        this.life[i] = 0;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        this.positions[i * 3 + 1] = -999;
        continue;
      }

      this.age[i] = nextAge;
      const t = nextAge / maxLife;
      const sway = Math.sin(nextAge * 6.5 + this.phase[i]) * 0.24;

      this.positions[i * 3] += (this.velX[i] + sway * 0.25) * dt;
      this.positions[i * 3 + 1] += this.velY[i] * (1.0 - t * 0.35) * dt;
      this.positions[i * 3 + 2] += (this.velZ[i] - sway * 0.25) * dt;

      // ぽわっと現れてふんわり消えるフェードカーブ
      const fadeIn = Math.min(1, t / 0.16);
      const fadeOut = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1;
      this.alphas[i] = Math.max(0, fadeIn * fadeOut);
      alive += 1;
    }

    this.activeCount = alive;
    this.points.visible = alive > 0;
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

/**
 * PHASE 5-F2: 最適化犬モデル (`dog_opt.glb`) への GPU プロシージャル骨格変形シェーダ注入。
 * - dog.glb は骨格・アニメーション未内蔵の単一メッシュのため、実測頂点座標に基づき
 *   4脚の斜め対角トロット歩幅＋膝曲げ＋足先リフト・尻尾のしなり振り・首/頭の左右/上下/首傾げ・
 *   お座り時の後躯沈み込み＆後脚畳み・呼吸による胸の上下を頂点シェーダで滑らかに付与する。
 * - 全犬インスタンスでシェーダプログラムとジオメトリ＆テクスチャを共有（M1 iPad Air 60FPS 維持）。
 */
function createAnimatedDogMaterial(
  baseMaterial: THREE.MeshStandardMaterial,
  coatTintHex: number,
  uniforms: DogUniformRefs,
): THREE.MeshStandardMaterial {
  const mat = baseMaterial.clone();
  mat.color.setHex(coatTintHex);
  mat.envMapIntensity = 0.82;
  mat.customProgramCacheKey = () => DOG_SHADER_KEY;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWalkPhase = uniforms.uWalkPhase;
    shader.uniforms.uWalkAmp = uniforms.uWalkAmp;
    shader.uniforms.uTailWag = uniforms.uTailWag;
    shader.uniforms.uTailLift = uniforms.uTailLift;
    shader.uniforms.uHeadYaw = uniforms.uHeadYaw;
    shader.uniforms.uHeadPitch = uniforms.uHeadPitch;
    shader.uniforms.uHeadRoll = uniforms.uHeadRoll;
    shader.uniforms.uSitBlend = uniforms.uSitBlend;
    shader.uniforms.uBreathPhase = uniforms.uBreathPhase;
    shader.uniforms.uHappyWiggle = uniforms.uHappyWiggle;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWalkPhase;
uniform float uWalkAmp;
uniform float uTailWag;
uniform float uTailLift;
uniform float uHeadYaw;
uniform float uHeadPitch;
uniform float uHeadRoll;
uniform float uSitBlend;
uniform float uBreathPhase;
uniform float uHappyWiggle;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  vec3 dp = transformed;

  // 1. 尻尾のしなり振り＆持ち上げ (実測ピボット: (0, 0.413, -0.336), 先端 z=-0.619)
  float tailMask = smoothstep(-0.30, -0.385, dp.z) * smoothstep(0.27, 0.355, dp.y);
  if (tailMask > 0.001) {
    float tailDist = clamp((-0.336 - dp.z) / 0.284, 0.0, 1.0);
    float wagA = uTailWag * (0.42 + 0.92 * tailDist) * tailMask;
    float liftA = uTailLift * (0.45 + 0.75 * tailDist) * tailMask;
    vec3 tRel = dp - vec3(0.0, 0.413, -0.336);
    float cL = cos(liftA);
    float sL = sin(liftA);
    tRel = vec3(tRel.x, tRel.y * cL - tRel.z * sL, tRel.y * sL + tRel.z * cL);
    float cW = cos(wagA);
    float sW = sin(wagA);
    tRel = vec3(tRel.x * cW + tRel.z * sW, tRel.y, -tRel.x * sW + tRel.z * cW);
    dp = mix(dp, vec3(0.0, 0.413, -0.336) + tRel, tailMask);
  }

  // 2. 首・頭の左右見回し・匂い嗅ぎ前傾・首傾げ (実測ピボット: (0, 0.455, 0.325))
  float headMask = smoothstep(0.265, 0.415, dp.z) * smoothstep(0.285, 0.425, dp.y);
  if (headMask > 0.001) {
    vec3 hPivot = vec3(0.0, 0.455, 0.325);
    vec3 hRel = dp - hPivot;
    float rA = uHeadRoll * headMask;
    float cR = cos(rA);
    float sR = sin(rA);
    hRel = vec3(hRel.x * cR - hRel.y * sR, hRel.x * sR + hRel.y * cR, hRel.z);

    float pA = uHeadPitch * headMask;
    float cP = cos(pA);
    float sP = sin(pA);
    hRel = vec3(hRel.x, hRel.y * cP - hRel.z * sP, hRel.y * sP + hRel.z * cP);

    float yA = uHeadYaw * headMask;
    float cY = cos(yA);
    float sY = sin(yA);
    hRel = vec3(hRel.x * cY + hRel.z * sY, hRel.y, -hRel.x * sY + hRel.z * cY);

    dp = mix(dp, hPivot + hRel, headMask);
  }

  // 3. 4脚の対角トロット歩幅・膝屈伸・足先リフト (肩 z=+0.301 / 股関節 z=-0.219)
  float legY = smoothstep(0.325, 0.185, dp.y);
  if (legY > 0.001 && uWalkAmp > 0.001) {
    float kneeY = smoothstep(0.185, 0.065, dp.y);
    float isFront = smoothstep(-0.04, 0.15, dp.z);
    float isRear = smoothstep(0.04, -0.14, dp.z);
    float isLeft = smoothstep(0.018, -0.036, dp.x);
    float isRight = smoothstep(-0.018, 0.036, dp.x);

    float wFL = isFront * isLeft;
    float wFR = isFront * isRight;
    float wRL = isRear * isLeft;
    float wRR = isRear * isRight;
    float wSum = wFL + wFR + wRL + wRR;

    if (wSum > 0.001) {
      float gaitScale = uWalkAmp * (1.0 - uSitBlend * 0.92);
      float sA = sin(uWalkPhase);
      float cA = cos(uWalkPhase);
      float sB = -sA;
      float cB = -cA;

      // FL & RR が同位相、FR & RL が逆位相の自然な四足対角歩様
      float swingSin = (wFL * sA + wRR * sA + wFR * sB + wRL * sB) / wSum;
      float swingCos = (wFL * cA + wRR * cA + wFR * cB + wRL * cB) / wSum;

      vec3 legPivot = (
        wFL * vec3(-0.092, 0.320, 0.301) +
        wFR * vec3( 0.092, 0.320, 0.301) +
        wRL * vec3(-0.104, 0.332, -0.219) +
        wRR * vec3( 0.104, 0.332, -0.219)
      ) / wSum;

      float strideAngle = swingSin * 0.44 * gaitScale * legY;
      vec3 lRel = dp - legPivot;
      float cs = cos(strideAngle);
      float sn = sin(strideAngle);
      lRel = vec3(lRel.x, lRel.y * cs + lRel.z * sn, -lRel.y * sn + lRel.z * cs);

      // 遊脚フェーズの足先リフト＆膝曲げ
      float lift = max(0.0, swingCos) * gaitScale * kneeY;
      lRel.y += lift * 0.056;
      lRel.z -= lift * 0.032;

      dp = mix(dp, legPivot + lRel, clamp(wSum * legY, 0.0, 1.0));
    }
  }

  // 4. お座り休憩ポーズ (前脚は接地固定、後躯を滑らかに下げて後ろ脚を前へ畳む)
  if (uSitBlend > 0.001) {
    float rearBodyMask = smoothstep(0.30, -0.08, dp.z);
    float rearLegMask = smoothstep(-0.02, -0.14, dp.z) * smoothstep(0.28, 0.08, dp.y);
    float frontChestLift = smoothstep(0.10, 0.36, dp.z) * smoothstep(0.24, 0.46, dp.y);

    dp.y -= 0.255 * uSitBlend * rearBodyMask;
    dp.z += 0.075 * uSitBlend * rearBodyMask;
    dp.z += 0.115 * uSitBlend * rearLegMask;
    dp.y += 0.028 * uSitBlend * frontChestLift;
  }

  // 5. 生きている呼吸モーション＆なでられ時の喜びボディ揺れ
  float chestMask = smoothstep(-0.22, 0.04, dp.z) * smoothstep(0.36, 0.14, dp.z) * smoothstep(0.20, 0.38, dp.y);
  float breathWave = sin(uBreathPhase);
  dp.y += breathWave * 0.0075 * chestMask;
  dp.x *= 1.0 + breathWave * 0.024 * chestMask;

  if (uHappyWiggle > 0.001) {
    dp.x += sin(uWalkPhase * 2.4 + dp.z * 5.0) * 0.017 * uHappyWiggle;
  }

  // 足裏の地面めり込み防止クランプ
  dp.y = max(0.0, dp.y);
  transformed = dp;
}`,
      );
  };
  mat.needsUpdate = true;
  return mat;
}

/**
 * PHASE 5-F2: 街と公園を気ままに散歩する犬 AI ＋ ふれあい「🐾 なでる」システム。
 */
export class DogSystem {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly maxAnisotropy: number;
  private readonly root: THREE.Group;
  private readonly hearts: HeartParticlePool;
  private readonly dogs: DogInstance[] = [];

  private templateGeometry: THREE.BufferGeometry | null = null;
  private templateMaterial: THREE.MeshStandardMaterial | null = null;
  private isDisposed = false;
  private currentDpr = 1.0;

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    maxAnisotropy: number,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.maxAnisotropy = Math.min(4, Math.max(1, maxAnisotropy));

    this.root = new THREE.Group();
    this.root.name = 'Phase5F2LivingDogs';
    this.scene.add(this.root);

    this.hearts = new HeartParticlePool(this.root);
    void this.loadAndSpawn();
  }

  public getLoadedCount(): number {
    return this.dogs.length;
  }

  public getTotalCount(): number {
    return DOG_CONFIGS.length;
  }

  public setDpr(dpr: number): void {
    this.currentDpr = dpr;
  }

  private async loadAndSpawn(): Promise<void> {
    try {
      const gltf = await getGltfLoader().loadAsync(DOG_OPT_URL);
      if (this.isDisposed) return;

      let foundMesh: THREE.Mesh | null = null;
      gltf.scene.traverse((obj) => {
        if (!foundMesh && obj instanceof THREE.Mesh && obj.geometry) {
          foundMesh = obj;
        }
      });
      if (!foundMesh) return;

      const srcMesh = foundMesh as THREE.Mesh;
      this.templateGeometry = srcMesh.geometry;
      const rawMat = Array.isArray(srcMesh.material)
        ? srcMesh.material[0]
        : srcMesh.material;

      let baseStdMat: THREE.MeshStandardMaterial;
      if (rawMat instanceof THREE.MeshStandardMaterial) {
        baseStdMat = rawMat;
      } else {
        baseStdMat = new THREE.MeshStandardMaterial({
          color: 0xc2935b,
          roughness: 0.78,
          metalness: 0.0,
        });
      }

      if (baseStdMat.map) baseStdMat.map.anisotropy = this.maxAnisotropy;
      if (baseStdMat.roughnessMap) {
        baseStdMat.roughnessMap.anisotropy = this.maxAnisotropy;
      }
      this.templateMaterial = baseStdMat;

      for (let i = 0; i < DOG_CONFIGS.length; i += 1) {
        const cfg = DOG_CONFIGS[i];
        const startWp = cfg.waypoints[0];
        const nextWp = cfg.waypoints[1 % cfg.waypoints.length];
        const groundY = this.collisionWorld.getGroundHeight(startWp.x, startWp.z);
        const startYaw = Math.atan2(nextWp.x - startWp.x, nextWp.z - startWp.z);

        const uniforms: DogUniformRefs = {
          uWalkPhase: { value: Math.random() * Math.PI * 2 },
          uWalkAmp: { value: 0 },
          uTailWag: { value: 0 },
          uTailLift: { value: 0.14 },
          uHeadYaw: { value: 0 },
          uHeadPitch: { value: 0 },
          uHeadRoll: { value: 0 },
          uSitBlend: { value: 0 },
          uBreathPhase: { value: Math.random() * Math.PI * 2 },
          uHappyWiggle: { value: 0 },
        };

        const dogMat = createAnimatedDogMaterial(
          baseStdMat,
          cfg.coatTintHex,
          uniforms,
        );
        const mesh = new THREE.Mesh(this.templateGeometry, dogMat);
        mesh.name = `${cfg.id}_mesh`;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;

        const meshHolder = new THREE.Group();
        meshHolder.scale.setScalar(cfg.scale);
        meshHolder.add(mesh);

        const dogRoot = new THREE.Group();
        dogRoot.name = cfg.id;
        dogRoot.position.set(startWp.x, groundY, startWp.z);
        dogRoot.rotation.set(0, startYaw, 0);
        dogRoot.add(meshHolder);
        this.root.add(dogRoot);

        this.dogs.push({
          config: cfg,
          root: dogRoot,
          meshHolder,
          uniforms,
          material: dogMat,
          x: startWp.x,
          y: groundY,
          z: startWp.z,
          yaw: startYaw,
          speed: 0,
          state: i === 1 ? 'sniff' : 'walk',
          stateTimer: 0,
          stateDuration: i === 1 ? 3.5 : randRange(6.5, 10.5),
          walkPhase: uniforms.uWalkPhase.value,
          walkAmp: 0,
          tailPhase: Math.random() * Math.PI * 2,
          breathPhase: uniforms.uBreathPhase.value,
          sitBlend: 0,
          headYaw: 0,
          headPitch: 0,
          headRoll: 0,
          happyWiggle: 0,
          happyHopY: 0,
          wpIdx: 1 % cfg.waypoints.length,
          targetX: nextWp.x,
          targetZ: nextWp.z,
          yieldDirX: 0,
          yieldDirZ: 0,
          petRewardCooldownSec: 0,
          lastHeartEmitSec: -99,
        });
      }
    } catch (err: unknown) {
      console.warn('[DogSystem] Failed to load dog_opt.glb:', err);
    }
  }

  public findPettableDog(
    playerX: number,
    playerZ: number,
    maxDist = 2.65,
  ): PettableDogInfo | null {
    let best: PettableDogInfo | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < this.dogs.length; i += 1) {
      const d = this.dogs[i];
      const dist = Math.hypot(d.x - playerX, d.z - playerZ);
      if (dist <= bestDist) {
        bestDist = dist;
        best = {
          id: d.config.id,
          name: d.config.name,
          x: d.x,
          z: d.z,
          dist,
          rewardReady: d.petRewardCooldownSec <= 0.01,
          cooldownRemainingSec: Math.ceil(d.petRewardCooldownSec),
        };
      }
    }
    return best;
  }

  public petDog(
    dogId: string,
    playerX: number,
    playerZ: number,
  ): DogPetResult | null {
    const dog = this.dogs.find((d) => d.config.id === dogId);
    if (!dog) return null;

    dog.state = 'happy';
    dog.stateTimer = 0;
    dog.stateDuration = 2.8;
    dog.speed = 0;
    dog.lastHeartEmitSec = 0;

    // プレイヤーの方を嬉しそうに向く
    const dx = playerX - dog.x;
    const dz = playerZ - dog.z;
    if (dx * dx + dz * dz > 1e-4) {
      dog.yaw = Math.atan2(dx, dz);
    }

    // 3D ハートエフェクト放出
    this.hearts.burst(dog.x, dog.y, dog.z, 7);

    const rewardGranted = dog.petRewardCooldownSec <= 0.01;
    if (rewardGranted) {
      dog.petRewardCooldownSec = DOG_PET_REWARD_COOLDOWN_SEC;
    }

    return {
      petted: true,
      dogId: dog.config.id,
      dogName: dog.config.name,
      rewardYen: rewardGranted ? DOG_PET_REWARD_YEN : 0,
      rewardGranted,
      cooldownRemainingSec: Math.ceil(dog.petRewardCooldownSec),
    };
  }

  public fillMinimapDogs(out: MinimapDogPoint[], maxCount: number): number {
    const count = Math.min(this.dogs.length, maxCount, out.length);
    for (let i = 0; i < count; i += 1) {
      out[i].x = this.dogs[i].x;
      out[i].z = this.dogs[i].z;
    }
    return count;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3 | null,
    playerSpeedMs: number,
    isDriving: boolean,
    vehicleObstacles: readonly TrafficObstacle[],
    cameraFocusPos: THREE.Vector3,
  ): void {
    if (this.isDisposed || dt <= 0) return;

    this.hearts.update(dt, this.currentDpr);

    for (let i = 0; i < this.dogs.length; i += 1) {
      const dog = this.dogs[i];
      if (dog.petRewardCooldownSec > 0) {
        dog.petRewardCooldownSec = Math.max(0, dog.petRewardCooldownSec - dt);
      }

      const focusDist = Math.hypot(
        dog.x - cameraFocusPos.x,
        dog.z - cameraFocusPos.z,
      );
      if (focusDist > DOG_VISIBLE_MAX_DIST) {
        dog.root.visible = false;
        continue;
      }
      dog.root.visible = true;
      if (focusDist > DOG_ANIMATE_MAX_DIST) {
        continue;
      }

      this.updateDogInstance(
        dog,
        dt,
        playerPos,
        playerSpeedMs,
        isDriving,
        vehicleObstacles,
      );
    }
  }

  private updateDogInstance(
    dog: DogInstance,
    dt: number,
    playerPos: THREE.Vector3 | null,
    playerSpeedMs: number,
    isDriving: boolean,
    vehicleObstacles: readonly TrafficObstacle[],
  ): void {
    dog.stateTimer += dt;
    dog.breathPhase = (dog.breathPhase + dt * 2.65) % (Math.PI * 2);

    // 1. 車両・急接近プレイヤーの安全回避チェック（なでられ喜び中を除く）
    let threatDist = Infinity;
    let threatX = 0;
    let threatZ = 0;

    for (let i = 0; i < vehicleObstacles.length; i += 1) {
      const v = vehicleObstacles[i];
      const dx = dog.x - v.x;
      const dz = dog.z - v.z;
      const approxR = Math.hypot(v.halfW, v.halfD) + 3.4;
      const distSq = dx * dx + dz * dz;
      if (distSq < approxR * approxR) {
        const d = Math.sqrt(distSq);
        if (d < threatDist) {
          threatDist = d;
          threatX = v.x;
          threatZ = v.z;
        }
      }
    }

    let playerDist = Infinity;
    if (playerPos) {
      playerDist = Math.hypot(playerPos.x - dog.x, playerPos.z - dog.z);
      if (!isDriving && playerSpeedMs > 3.6 && playerDist < 2.2) {
        if (playerDist < threatDist) {
          threatDist = playerDist;
          threatX = playerPos.x;
          threatZ = playerPos.z;
        }
      }
    }

    if (threatDist < Infinity && dog.state !== 'happy') {
      const awayX = dog.x - threatX;
      const awayZ = dog.z - threatZ;
      const len = Math.hypot(awayX, awayZ);
      dog.yieldDirX = len > 1e-4 ? awayX / len : Math.cos(dog.yaw);
      dog.yieldDirZ = len > 1e-4 ? awayZ / len : -Math.sin(dog.yaw);
      if (dog.state !== 'yield') {
        dog.state = 'yield';
        dog.stateTimer = 0;
        dog.stateDuration = 1.4;
      }
    }

    // 2. ステート別の移動・姿勢ターゲット計算
    let desiredSpeed = 0;
    let moveDirX = Math.sin(dog.yaw);
    let moveDirZ = Math.cos(dog.yaw);
    let targetSit = 0;
    let targetHeadYaw = 0;
    let targetHeadPitch = 0;
    let targetHeadRoll = 0;
    let tailRate = 5.5;
    let tailAmp = 0.22;
    let targetTailLift = 0.18;
    let targetHappyWiggle = 0;
    let targetHopY = 0;

    if (dog.state === 'happy') {
      desiredSpeed = 0;
      targetSit = 0;
      tailRate = 21.0;
      tailAmp = 0.68;
      targetTailLift = 0.42;
      targetHappyWiggle = 1.0;
      targetHeadPitch = -0.32;
      targetHeadRoll = Math.sin(dog.stateTimer * 6.5) * 0.24;
      targetHopY =
        Math.abs(Math.sin(dog.stateTimer * Math.PI * 2.8)) *
        0.095 *
        Math.max(0, 1 - dog.stateTimer / Math.max(0.5, dog.stateDuration));

      if (playerPos) {
        const toPx = playerPos.x - dog.x;
        const toPz = playerPos.z - dog.z;
        if (toPx * toPx + toPz * toPz > 0.01) {
          const aimYaw = Math.atan2(toPx, toPz);
          dog.yaw = normalizeAngle(
            dog.yaw + normalizeAngle(aimYaw - dog.yaw) * Math.min(1, dt * 8.0),
          );
        }
      }

      // 喜び中にもう一度ハートを追加放出
      if (dog.stateTimer - dog.lastHeartEmitSec > 0.85 && dog.stateTimer < 2.1) {
        dog.lastHeartEmitSec = dog.stateTimer;
        this.hearts.burst(dog.x, dog.y, dog.z, 4);
      }

      if (dog.stateTimer >= dog.stateDuration) {
        this.transitionToWalk(dog);
      }
    } else if (dog.state === 'yield') {
      // 接近する車両・ダッシュから離れる方向へ素早く小走り回避、または離隔後に立ち止まって見送る
      const stillClose = threatDist < 4.4;
      if (stillClose) {
        desiredSpeed = 1.75;
        moveDirX = dog.yieldDirX;
        moveDirZ = dog.yieldDirZ;
      } else {
        desiredSpeed = 0;
      }
      tailRate = 3.2;
      tailAmp = 0.08;
      targetTailLift = -0.14;
      targetHeadPitch = -0.12;

      if (!stillClose && dog.stateTimer >= 0.9) {
        this.transitionToWalk(dog);
      }
    } else if (dog.state === 'sniff') {
      desiredSpeed = 0;
      targetSit = 0;
      targetHeadPitch = 0.56 + Math.sin(dog.stateTimer * 13.5) * 0.06;
      targetHeadYaw = Math.sin(dog.stateTimer * 3.1) * 0.34;
      targetHeadRoll = Math.cos(dog.stateTimer * 3.1) * 0.08;
      tailRate = 7.2;
      tailAmp = 0.24;
      targetTailLift = 0.12;

      if (dog.stateTimer >= dog.stateDuration) {
        if (Math.random() < 0.32) {
          dog.state = 'sit';
          dog.stateTimer = 0;
          dog.stateDuration = randRange(4.8, 7.6);
        } else {
          this.transitionToWalk(dog);
        }
      }
    } else if (dog.state === 'sit') {
      desiredSpeed = 0;
      targetSit = 1;
      targetHeadYaw = Math.sin(dog.stateTimer * 1.15) * 0.38;
      targetHeadPitch = -0.16;
      targetHeadRoll = Math.sin(dog.stateTimer * 0.85) * 0.1;
      tailRate = 4.6;
      tailAmp = 0.18;
      targetTailLift = -0.12;

      if (dog.stateTimer >= dog.stateDuration) {
        this.transitionToWalk(dog);
      }
    } else {
      // 'walk': 散歩フェーズ
      const dx = dog.targetX - dog.x;
      const dz = dog.targetZ - dog.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.75) {
        this.advanceWaypoint(dog);
      } else {
        moveDirX = dx / dist;
        moveDirZ = dz / dist;
      }

      // 徒歩プレイヤーがすぐそばで立ち止まったら興味を示して減速・立ち止まる
      if (playerPos && !isDriving && playerDist < 2.25 && playerSpeedMs < 2.4) {
        desiredSpeed = 0;
        tailRate = 11.5;
        tailAmp = 0.42;
        targetTailLift = 0.28;
      } else {
        desiredSpeed = dog.config.cruiseSpeedMs;
        tailRate = 7.4;
        tailAmp = 0.28;
        targetTailLift = 0.22;
      }

      targetHeadYaw = Math.sin(dog.stateTimer * 1.35) * 0.18;
      targetHeadPitch = 0.04;

      if (dog.stateTimer >= dog.stateDuration && desiredSpeed > 0.2) {
        dog.stateTimer = 0;
        if (Math.random() < 0.56) {
          dog.state = 'sniff';
          dog.stateDuration = randRange(3.2, 5.4);
        } else {
          dog.state = 'sit';
          dog.stateDuration = randRange(4.8, 7.8);
        }
      }
    }

    // プレイヤーが近く（< 5m）にいるときは首をプレイヤー方向へ可愛く向けて尻尾を速く振る
    if (
      playerPos &&
      !isDriving &&
      playerDist < 5.0 &&
      dog.state !== 'yield' &&
      dog.state !== 'sniff'
    ) {
      const toPlayerYaw = Math.atan2(playerPos.x - dog.x, playerPos.z - dog.z);
      const relYaw = normalizeAngle(toPlayerYaw - dog.yaw);
      targetHeadYaw = Math.max(-0.72, Math.min(0.72, relYaw * 0.85));
      targetHeadPitch = Math.min(targetHeadPitch, -0.22);
      tailRate = Math.max(tailRate, 13.5);
      tailAmp = Math.max(tailAmp, 0.44);
      targetTailLift = Math.max(targetTailLift, 0.26);
    }

    // 3. 速度・位置・向き・接地更新（障害物コリジョン遵守）
    const speedBlend = 1 - Math.exp(-7.5 * dt);
    dog.speed += (desiredSpeed - dog.speed) * speedBlend;

    if (dog.speed > 0.03) {
      const nextX = dog.x + moveDirX * dog.speed * dt;
      const nextZ = dog.z + moveDirZ * dog.speed * dt;
      const resolved = this.collisionWorld.resolveHorizontalCollision(
        nextX,
        dog.y,
        nextZ,
        DOG_COLLISION_RADIUS,
        DOG_HEIGHT_M,
      );
      const movedDist = Math.hypot(resolved.x - dog.x, resolved.z - dog.z);
      dog.x = resolved.x;
      dog.z = resolved.z;

      // 障害物に押し戻された場合は次ウェイポイントへ切替
      if (resolved.collided && movedDist < dog.speed * dt * 0.25 && dog.state === 'walk') {
        this.advanceWaypoint(dog);
      }

      const desiredYaw = Math.atan2(moveDirX, moveDirZ);
      const diffYaw = normalizeAngle(desiredYaw - dog.yaw);
      dog.yaw = normalizeAngle(dog.yaw + diffYaw * Math.min(1, dt * 6.8));
    }

    // プレイヤーとの最小距離分離（めり込み防止）
    if (playerPos && !isDriving && playerDist < 0.78 && playerDist > 1e-4) {
      const push = (0.78 - playerDist) * 0.6;
      const rx = (dog.x - playerPos.x) / playerDist;
      const rz = (dog.z - playerPos.z) / playerDist;
      const resolved = this.collisionWorld.resolveHorizontalCollision(
        dog.x + rx * push,
        dog.y,
        dog.z + rz * push,
        DOG_COLLISION_RADIUS,
        DOG_HEIGHT_M,
      );
      dog.x = resolved.x;
      dog.z = resolved.z;
    }

    const groundY = this.collisionWorld.getGroundHeight(dog.x, dog.z);
    dog.y += (groundY - dog.y) * Math.min(1, dt * 14.0);
    if (Math.abs(dog.y - groundY) < 0.002) {
      dog.y = groundY;
    }

    // 4. プロシージャル骨格シェーダ uniform 更新
    const targetWalkAmp = Math.min(1, dog.speed / Math.max(0.4, dog.config.cruiseSpeedMs));
    dog.walkAmp += (targetWalkAmp - dog.walkAmp) * Math.min(1, dt * 9.0);
    if (dog.walkAmp > 0.01 || dog.state === 'happy') {
      const phaseRate =
        dog.state === 'happy'
          ? 9.5
          : 5.2 + dog.speed * 5.6;
      dog.walkPhase = (dog.walkPhase + dt * phaseRate) % (Math.PI * 200);
    }

    dog.tailPhase = (dog.tailPhase + dt * tailRate) % (Math.PI * 200);
    dog.sitBlend += (targetSit - dog.sitBlend) * Math.min(1, dt * 4.2);
    dog.headYaw += (targetHeadYaw - dog.headYaw) * Math.min(1, dt * 6.2);
    dog.headPitch += (targetHeadPitch - dog.headPitch) * Math.min(1, dt * 6.2);
    dog.headRoll += (targetHeadRoll - dog.headRoll) * Math.min(1, dt * 6.2);
    dog.happyWiggle += (targetHappyWiggle - dog.happyWiggle) * Math.min(1, dt * 7.0);
    dog.happyHopY += (targetHopY - dog.happyHopY) * Math.min(1, dt * 14.0);

    const u = dog.uniforms;
    u.uWalkPhase.value = dog.walkPhase;
    u.uWalkAmp.value = dog.walkAmp;
    u.uTailWag.value = Math.sin(dog.tailPhase) * tailAmp;
    u.uTailLift.value += (targetTailLift - u.uTailLift.value) * Math.min(1, dt * 5.5);
    u.uHeadYaw.value = dog.headYaw;
    u.uHeadPitch.value = dog.headPitch;
    u.uHeadRoll.value = dog.headRoll;
    u.uSitBlend.value = dog.sitBlend;
    u.uBreathPhase.value = dog.breathPhase;
    u.uHappyWiggle.value = dog.happyWiggle;

    // 5. ルート体のバウンス・歩行ロール・喜びホップ反映
    const walkBounce = Math.abs(Math.sin(dog.walkPhase)) * 0.024 * dog.walkAmp * (1 - dog.sitBlend);
    const walkRoll = Math.sin(dog.walkPhase) * 0.048 * dog.walkAmp * (1 - dog.sitBlend);
    const walkPitch = Math.cos(dog.walkPhase * 2) * 0.02 * dog.walkAmp * (1 - dog.sitBlend);

    dog.root.position.set(dog.x, dog.y + walkBounce + dog.happyHopY, dog.z);
    dog.root.rotation.set(walkPitch, dog.yaw, walkRoll);
  }

  private transitionToWalk(dog: DogInstance): void {
    dog.state = 'walk';
    dog.stateTimer = 0;
    dog.stateDuration = randRange(6.2, 11.5);
    this.advanceWaypoint(dog);
  }

  private advanceWaypoint(dog: DogInstance): void {
    const wps = dog.config.waypoints;
    dog.wpIdx = (dog.wpIdx + 1) % wps.length;
    const next = wps[dog.wpIdx];
    // 毎回まったく同じ軌跡にならないよう歩道・広場内でわずかな揺らぎを付与
    dog.targetX = next.x + (Math.random() - 0.5) * 0.9;
    dog.targetZ = next.z + (Math.random() - 0.5) * 0.9;
  }

  public dispose(): void {
    this.isDisposed = true;
    this.hearts.dispose();

    for (let i = 0; i < this.dogs.length; i += 1) {
      this.dogs[i].root.removeFromParent();
      this.dogs[i].material.dispose();
    }
    this.dogs.length = 0;

    if (this.templateGeometry) {
      this.templateGeometry.dispose();
      this.templateGeometry = null;
    }
    if (this.templateMaterial) {
      this.templateMaterial.map?.dispose();
      this.templateMaterial.roughnessMap?.dispose();
      this.templateMaterial.dispose();
      this.templateMaterial = null;
    }
    this.scene.remove(this.root);
  }
}
