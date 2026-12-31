/**
 * PHASE 7-ZF2: ZERO FRONTIER 戦闘 VFX ＆ 携行パルスブラスター描画モジュール（Agent B）。
 * - カスタムシェーダーおよび点群オブジェクトを一切使用せず、標準 MeshBasicMaterial /
 *   MeshStandardMaterial + 固定長 InstancedMesh / 再利用メッシュプールで構成（M1 iPad Air 60FPS 維持）。
 * - 毎フレームの GC アロケーション（new Vector3 / Matrix4 / Quaternion / Color 等）完全ゼロ。
 * - Z ファイティング防止（地面予告波 Y = originY + 0.036〜0.055m 階層分離 + polygonOffset）と
 *   低刺激モード（タイミング視認性維持＋加算ピーク/火花抑制）を完全サポート。
 */

import * as THREE from 'three';
import type {
  VrDataRelayRenderItem,
  VrEnemyKind,
  VrPulseProjectileRenderItem,
  VrRelayLinkRenderItem,
  VrSniperLaserRenderItem,
  VrTelegraphRenderItem,
} from './vrCombatTypes';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';

export interface VrHomingMissileRenderItem {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly scale: number;
  readonly isInfinityBolt?: boolean;
}

export interface VrBossLaserRenderState {
  readonly active: boolean;
  readonly startX: number;
  readonly startY: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endY: number;
  readonly endZ: number;
  readonly impactOnFloor: boolean;
}

export interface VrBossMissileRenderItem {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly scale: number;
}

export interface VrCombatVfxHandle {
  readonly root: THREE.Group;
  attachPlayerBlaster(handBoneOrParent: THREE.Object3D | null): void;
  setBlasterVisible(visible: boolean): void;
  aimBlasterAtWorldTarget(targetX: number, targetY: number, targetZ: number): void;
  getMuzzleWorldPosition(out: THREE.Vector3): boolean;
  triggerBlasterRecoil(): void;
  setLowStimulus(lowStimulus: boolean): void;
  setActive(active: boolean): void;
  resetRun(): void;
  syncProjectiles(items: readonly VrPulseProjectileRenderItem[]): void;
  syncEnemyProjectiles(items: readonly VrPulseProjectileRenderItem[]): void;
  syncHomingMissiles(items: readonly VrHomingMissileRenderItem[]): void;
  syncTelegraphs(items: readonly VrTelegraphRenderItem[]): void;
  syncBossLaserBeam(state: VrBossLaserRenderState | null): void;
  syncBossMissiles(items: readonly VrBossMissileRenderItem[]): void;
  syncSniperLasers(items: readonly VrSniperLaserRenderItem[]): void;
  syncDataRelays(
    relays: readonly VrDataRelayRenderItem[],
    links: readonly VrRelayLinkRenderItem[],
  ): void;
  spawnBossArmorBreakEffect(x: number, y: number, z: number): void;
  spawnBossSlamShockwave(x: number, y: number, z: number, radiusM: number): void;
  spawnHitSparks(
    x: number,
    y: number,
    z: number,
    colorKind: 'cyan' | 'orange' | 'electric',
    count?: number,
  ): void;
  spawnReversalBurst(params: {
    playerX: number;
    playerY: number;
    playerZ: number;
    sourceX: number;
    sourceY: number;
    sourceZ: number;
    heavy?: boolean;
  }): void;
  spawnZeroNovaDome(x: number, y: number, z: number, maxRadiusM: number): void;
  spawnPlasmaBladeSlash(
    x: number,
    y: number,
    z: number,
    yaw: number,
    radiusM: number,
  ): void;
  spawnDashAfterimageRing(
    x: number,
    y: number,
    z: number,
    yaw: number,
    radiusM: number,
    colorKind: 'cyan' | 'white' | 'orange',
  ): void;
  spawnDelayedSlashBurst(
    x: number,
    y: number,
    z: number,
    radiusM: number,
  ): void;
  spawnAtlasChargeOrb(
    x: number,
    y: number,
    z: number,
    durationSec: number,
  ): void;
  spawnAtlasBusterBeam(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    lengthM: number,
  ): void;
  spawnEnemyDefeatEffect(
    x: number,
    y: number,
    z: number,
    enemyKind: VrEnemyKind,
  ): void;
  spawnEnemyMuzzleFlash(
    x: number,
    y: number,
    z: number,
    heavy: boolean,
  ): void;
  spawnProjectileImpactExplosion(params: {
    x: number;
    y: number;
    z: number;
    heavy: boolean;
    isFloor: boolean;
    normalX?: number;
    normalY?: number;
    normalZ?: number;
  }): void;
  spawnFootstepDust(x: number, y: number, z: number): void;
  syncBoltStepRings(
    items: readonly {
      x: number;
      y: number;
      z: number;
      radiusM: number;
      life01: number;
    }[],
  ): void;
  spawnClusterExplosion(x: number, y: number, z: number, radiusM: number): void;
  spawnCounterShockWave(x: number, y: number, z: number, radiusM: number): void;
  update(dt: number, playerPos: { x: number; y: number; z: number }): void;
  dispose(): void;
}

// =============================================================================
// 固定長プール上限・定数
// =============================================================================

const MAX_SNIPER_LASERS = 4;
const MAX_DATA_RELAYS = 2;
const MAX_RELAY_LINKS = 12;

const MAX_RING_TELEGRAPHS = 12;
const MAX_RING_OUTER_INSTANCES = MAX_RING_TELEGRAPHS * 2; // normal + heavy 外側強化リング
const MAX_ENEMY_TELEGRAPH_RINGS = 12;
const MAX_BOLT_STEP_RINGS = 6;
const MAX_LINE_TELEGRAPHS = 12;
const MAX_LINE_CORRIDOR_INSTANCES = MAX_LINE_TELEGRAPHS * 2; // normal + heavy 外側ガード枠
const MAX_PROJECTILES = 48;
const MAX_ENEMY_PROJECTILES = 32;
const MAX_HOMING_MISSILES = 12;
const MAX_BLADE_SLASHES = 2;
const MAX_LASER_BEAMS = 2;
const MAX_HIT_SPARKS = 96;
const MAX_REVERSAL_BURSTS = 6;
const MAX_REVERSAL_RINGS = MAX_REVERSAL_BURSTS * 2;
const MAX_REVERSAL_ORBS = 48;
const MAX_NOVA_DOMES = 3;
const MAX_DEFEAT_RINGS = 24;
const MAX_DEFEAT_FRAGS = 96;
const MAX_EXPLOSION_FLASHES = 24;
const MAX_BLAST_RINGS = 32;
const MAX_SMOKE_PUFFS = 56;
const MAX_SCORCH_MARKS = 16;

const MAX_SAFE_DT = 0.1;

// 予告波 Y オフセット階層（0.035m〜0.055m に厳密分離して Z ファイティング完全防止）
const TELEGRAPH_Y_RING_FILL = 0.036;
const TELEGRAPH_Y_LINE_CORRIDOR = 0.038;
const TELEGRAPH_Y_RING_OUTER = 0.044;
const TELEGRAPH_Y_LINE_GAUGE = 0.048;
const TELEGRAPH_Y_RING_CONVERGE = 0.050;
const TELEGRAPH_Y_REVERSAL_FLASH = 0.055;
// 着弾焦げリング・足元ダストリング Y オフセット（予告波 0.036m〜 と 2cm 近く分離して干渉ゼロ）
const SCORCH_Y_FLOOR = 0.022;
const DUST_Y_FLOOR = 0.028;
const BOLT_STEP_Y_FLOOR = 0.064;

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

// =============================================================================
// 事前確保カラー定数（毎フレーム生成ゼロ）
// =============================================================================

const COL_WARN_RED = new THREE.Color(0xff2828);
const COL_WARN_RED_DEEP = new THREE.Color(0xd91616);
const COL_WARN_RED_LIGHT = new THREE.Color(0xff6b5c);
const COL_WARN_HEAVY_OUTER = new THREE.Color(0xff1e00);
const COL_REVERSAL_GOLD = new THREE.Color(0xffdf40);
const COL_REVERSAL_CYAN = new THREE.Color(0x38f6ff);
const COL_REVERSAL_WHITE_CYAN = new THREE.Color(0xd8ffff);
const COL_REVERSAL_FILL = new THREE.Color(0x52f2ff);
const COL_PROJ_NORMAL_CORE = new THREE.Color(0xeaffff);
const COL_PROJ_NORMAL_AURA = new THREE.Color(0x1eeeff);
const COL_PROJ_EMPOWERED_CORE = new THREE.Color(0xfffbe0);
const COL_PROJ_EMPOWERED_AURA = new THREE.Color(0x38f6ff);
const COL_BOLT_STEP_CYAN = new THREE.Color(0x38f0ff);
const COL_BOLT_STEP_GOLD = new THREE.Color(0xffe066);
const COL_SPARK_CYAN_A = new THREE.Color(0x38f6ff);
const COL_SPARK_CYAN_B = new THREE.Color(0xc8ffff);
const COL_SPARK_ORANGE_A = new THREE.Color(0xff8c24);
const COL_SPARK_ORANGE_B = new THREE.Color(0xffd24c);
const COL_SPARK_ELEC_A = new THREE.Color(0xe4ffff);
const COL_SPARK_ELEC_B = new THREE.Color(0x38d9ff);
const COL_HOLO_CYAN_A = new THREE.Color(0x38f6ff);
const COL_HOLO_CYAN_B = new THREE.Color(0xbefcff);
const COL_HOLO_CYAN_DEEP = new THREE.Color(0x0ea5e9);
const COL_WHITE = new THREE.Color(0xffffff);
const COL_BLAST_CORE = new THREE.Color(0xfff6d4);
const COL_BLAST_FIRE = new THREE.Color(0xff7b1c);
const COL_BLAST_RED = new THREE.Color(0xd9260a);
const COL_EMBER_DARK = new THREE.Color(0x3b150c);
const COL_SMOKE_DARK = new THREE.Color(0x1f2530);
const COL_SMOKE_MID = new THREE.Color(0x374151);
const COL_DUST_RING = new THREE.Color(0xc8dce8);

// =============================================================================
// 内部プールスロット型
// =============================================================================

interface SparkSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
  gravity: number;
}

interface ReversalRingSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  startRadius: number;
  endRadius: number;
  tiltX: number;
  tiltZ: number;
  spinSpeed: number;
  yaw: number;
}

interface ReversalChestFlashSlot {
  active: boolean;
  age: number;
  life: number;
  heavy: boolean;
}

interface ReversalOrbSlot {
  active: boolean;
  age: number;
  delay: number;
  life: number;
  startX: number;
  startY: number;
  startZ: number;
  ctrlOffsetX: number;
  ctrlOffsetY: number;
  ctrlOffsetZ: number;
  baseScale: number;
}

interface NovaDomeSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  maxRadiusM: number;
  group: THREE.Group;
  outerDome: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  midDome: THREE.Mesh;
  midMat: THREE.MeshBasicMaterial;
  innerDome: THREE.Mesh;
  innerMat: THREE.MeshBasicMaterial;
  floorRing: THREE.Mesh;
  floorMat: THREE.MeshBasicMaterial;
  floorRingInner: THREE.Mesh;
  floorMatInner: THREE.MeshBasicMaterial;
  energyPillar: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  eqTorus: THREE.Mesh;
  eqMat: THREE.MeshBasicMaterial;
}

interface DefeatRingSlot {
  active: boolean;
  age: number;
  delay: number;
  life: number;
  x: number;
  y: number;
  z: number;
  startRadius: number;
  endRadius: number;
  riseSpeed: number;
  spinSpeed: number;
  yaw: number;
}

interface DefeatFragSlot {
  active: boolean;
  age: number;
  delay: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  baseScale: number;
  gravity: number;
  isHotDebris: boolean;
}

interface ExplosionFlashSlot {
  active: boolean;
  age: number;
  delay: number;
  life: number;
  x: number;
  y: number;
  z: number;
  startRadius: number;
  endRadius: number;
  isMuzzle: boolean;
}

interface BlastRingSlot {
  active: boolean;
  age: number;
  delay: number;
  life: number;
  x: number;
  y: number;
  z: number;
  startRadius: number;
  endRadius: number;
  tiltX: number;
  tiltZ: number;
  yaw: number;
  spinSpeed: number;
  kind: 'fire' | 'dust';
  hasCustomNormal: boolean;
  nx: number;
  ny: number;
  nz: number;
}

interface SmokePuffSlot {
  active: boolean;
  age: number;
  delay: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  rotX: number;
  rotY: number;
  spinY: number;
}

interface ScorchMarkSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  yaw: number;
  isFloor: boolean;
  nx: number;
  ny: number;
  nz: number;
}

// =============================================================================
// ヘルパー：Canvas2D プロシージャルテクスチャ生成（すべて dispose() 対象）
// =============================================================================

function createCanvas2D(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

function finalizeLocalTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** ブラスター下部グリップ・フレーム用 ダークガンメタル＆ローレットテクスチャ (256x256) */
function createBlasterGunmetalTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const col = createCanvas2D(size, size);
  const rough = createCanvas2D(size, size);

  if (col.ctx && rough.ctx) {
    const c = col.ctx;
    const r = rough.ctx;

    const grad = c.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#1e2938');
    grad.addColorStop(0.45, '#2b394d');
    grad.addColorStop(0.75, '#192330');
    grad.addColorStop(1, '#273547');
    c.fillStyle = grad;
    c.fillRect(0, 0, size, size);

    r.fillStyle = 'rgb(148,148,148)';
    r.fillRect(0, 0, size, size);

    // 微細ブラッシュドヘアライン
    for (let y = 0; y < size; y += 2) {
      const shade = (y * 17) % 19;
      c.fillStyle =
        shade > 9 ? 'rgba(255,255,255,0.035)' : 'rgba(6,12,20,0.05)';
      c.fillRect(0, y, size, 1);
    }

    // グリップ領域の微細ダイヤローレット
    c.strokeStyle = 'rgba(110, 140, 175, 0.14)';
    c.lineWidth = 1;
    r.strokeStyle = 'rgb(198,198,198)';
    r.lineWidth = 1;
    for (let i = -size; i < size * 2; i += 12) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + size, size);
      c.stroke();

      c.beginPath();
      c.moveTo(i + size, 0);
      c.lineTo(i, size);
      c.stroke();

      r.beginPath();
      r.moveTo(i, 0);
      r.lineTo(i + size, size);
      r.stroke();
    }

    // シャーシ精密シームライン
    c.fillStyle = '#0f1722';
    c.fillRect(0, 84, size, 3);
    c.fillRect(0, 172, size, 3);
    c.fillStyle = 'rgba(150, 185, 220, 0.22)';
    c.fillRect(0, 87, size, 1);
    c.fillRect(0, 175, size, 1);
  }

  return {
    map: finalizeLocalTexture(col.canvas, true, true, anisotropy),
    roughnessMap: finalizeLocalTexture(rough.canvas, false, true, anisotropy),
  };
}

/** 予告波リング：内側グラデーション塗りつぶし (256x256) */
function createRingFillTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    const h = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(h, h, 4, h, h, h - 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.18)');
    grad.addColorStop(0.86, 'rgba(255,255,255,0.46)');
    grad.addColorStop(0.96, 'rgba(255,255,255,0.62)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(h, h, h - 2, 0, Math.PI * 2);
    ctx.fill();

    // 内側補助ガイド円弧
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(h, h, h * 0.52, 0, Math.PI * 2);
    ctx.stroke();

    // 8方向微細照準ティック
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * 2 * i) / 8;
      ctx.beginPath();
      ctx.moveTo(h + Math.cos(a) * h * 0.72, h + Math.sin(a) * h * 0.72);
      ctx.lineTo(h + Math.cos(a) * h * 0.90, h + Math.sin(a) * h * 0.90);
      ctx.stroke();
    }
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 予告波リング：くっきりした外周境界＆サイバー目盛り (256x256) */
function createRingBorderTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    const h = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // メイン外周太リング（白床の上でもクッキリ視認可能）
    ctx.strokeStyle = 'rgba(255,255,255,1.0)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(h, h, h - 9, 0, Math.PI * 2);
    ctx.stroke();

    // 内側セカンダリリング
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(h, h, h - 22, 0, Math.PI * 2);
    ctx.stroke();

    // 24分割サイバーティック目盛り
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i += 1) {
      const a = (Math.PI * 2 * i) / 24;
      const len = i % 3 === 0 ? 15 : 8;
      ctx.beginPath();
      ctx.moveTo(h + Math.cos(a) * (h - 14), h + Math.sin(a) * (h - 14));
      ctx.lineTo(h + Math.cos(a) * (h - 14 - len), h + Math.sin(a) * (h - 14 - len));
      ctx.stroke();
    }
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 予告波リング：内側から外周へ向かって収束するタイミングウェーブ (256x256) */
function createRingConvergeTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    const h = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(h, h, h * 0.58, h, h, h - 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.84, 'rgba(255,255,255,0.88)');
    grad.addColorStop(0.95, 'rgba(255,255,255,1.0)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(h, h, h - 2, 0, Math.PI * 2);
    ctx.fill();

    // 鋭い先端リーディングエッジ
    ctx.strokeStyle = 'rgba(255,255,255,1.0)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(h, h, h - 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 反転ウィンドウ瞬間フラッシュ専用リングテクスチャ (256x256) */
function createRingFlashTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    const h = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    const halo = ctx.createRadialGradient(h, h, h * 0.62, h, h, h);
    halo.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    halo.addColorStop(0.58, 'rgba(216,255,255,0.42)');
    halo.addColorStop(0.84, 'rgba(255,255,255,1.0)');
    halo.addColorStop(0.94, 'rgba(56,246,255,0.75)');
    halo.addColorStop(1.0, 'rgba(56,246,255,0.0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(h, h, h, 0, Math.PI * 2);
    ctx.fill();

    // 鮮烈な二重シャープエッジ
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(h, h, h - 12, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(216,255,255,0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(h, h, h - 28, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 直線ライン予告波：警告コリドー枠＋進行方向シェブロン (256x256) */
function createLineCorridorTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // 内側半透明警戒ベース
    const fillGrad = ctx.createLinearGradient(0, 0, size, 0);
    fillGrad.addColorStop(0.0, 'rgba(255,255,255,0.68)');
    fillGrad.addColorStop(0.14, 'rgba(255,255,255,0.20)');
    fillGrad.addColorStop(0.5, 'rgba(255,255,255,0.14)');
    fillGrad.addColorStop(0.86, 'rgba(255,255,255,0.20)');
    fillGrad.addColorStop(1.0, 'rgba(255,255,255,0.68)');
    ctx.fillStyle = fillGrad;
    ctx.fillRect(6, 4, size - 12, size - 8);

    // 左右くっきりサイドレール
    ctx.fillStyle = 'rgba(255,255,255,1.0)';
    ctx.fillRect(4, 2, 14, size - 4);
    ctx.fillRect(size - 18, 2, 14, size - 4);

    // 始点＆先端キャップバー
    ctx.fillRect(4, 2, size - 8, 10);
    ctx.fillRect(4, size - 12, size - 8, 10);

    // 進行方向 (+Z = V減少 / テクスチャ下→上へ配置調整) シェブロン矢印
    ctx.strokeStyle = 'rgba(255,255,255,0.62)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let row = 0; row < 4; row += 1) {
      const cy = 44 + row * 56;
      ctx.beginPath();
      ctx.moveTo(64, cy - 16);
      ctx.lineTo(size * 0.5, cy + 12);
      ctx.lineTo(size - 64, cy - 16);
      ctx.stroke();
    }
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 直線ライン予告波：進行する収束ゲージ帯 (256x256) */
function createLineGaugeTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // V=0 が -Z(始点)、V=1 が +Z(先端) → Canvas の上(y=0)は V=1、下(y=size)は V=0
    // PlaneGeometry rotateX(-PI/2) 後: ローカル +Z は Canvas 下 (y=size)、ローカル -Z は Canvas 上 (y=0)
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.16)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.54)');
    grad.addColorStop(0.90, 'rgba(255,255,255,0.96)');
    grad.addColorStop(1.0, 'rgba(255,255,255,1.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(14, 0, size - 28, size);

    // 鋭い先端リーディングバー
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(8, size - 14, size - 16, 14);
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 直線ライン反転フラッシュ枠 (256x256) */
function createLineFlashTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    const edgeL = ctx.createLinearGradient(0, 0, 64, 0);
    edgeL.addColorStop(0, 'rgba(255,255,255,1.0)');
    edgeL.addColorStop(0.35, 'rgba(180,255,255,0.85)');
    edgeL.addColorStop(1, 'rgba(56,246,255,0.0)');
    ctx.fillStyle = edgeL;
    ctx.fillRect(0, 0, 64, size);

    const edgeR = ctx.createLinearGradient(size, 0, size - 64, 0);
    edgeR.addColorStop(0, 'rgba(255,255,255,1.0)');
    edgeR.addColorStop(0.35, 'rgba(180,255,255,0.85)');
    edgeR.addColorStop(1, 'rgba(56,246,255,0.0)');
    ctx.fillStyle = edgeR;
    ctx.fillRect(size - 64, 0, 64, size);

    // 中央エネルギーフラッシュ帯
    const center = ctx.createLinearGradient(0, 0, size, 0);
    center.addColorStop(0, 'rgba(56,246,255,0.0)');
    center.addColorStop(0.5, 'rgba(216,255,255,0.55)');
    center.addColorStop(1, 'rgba(56,246,255,0.0)');
    ctx.fillStyle = center;
    ctx.fillRect(0, 0, size, size);

    // 始点・終点シャープフラッシュ
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, 12);
    ctx.fillRect(0, size - 12, size, 12);
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** パルス光弾オーラ用 縦方向減衰グラデーション (64x128) */
function createProjectileAuraTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const { canvas, ctx } = createCanvas2D(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.45, 'rgba(120,248,255,0.75)');
    grad.addColorStop(0.80, 'rgba(32,216,255,0.28)');
    grad.addColorStop(1.0, 'rgba(14,165,233,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 反転衝撃リング＆ZERO NOVA床リング用 クリーンSFショックウェーブ (256x256) */
function createShockwaveRingTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    const h = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(h, h, h * 0.45, h, h, h);
    grad.addColorStop(0.0, 'rgba(56,246,255,0.0)');
    grad.addColorStop(0.58, 'rgba(56,246,255,0.22)');
    grad.addColorStop(0.82, 'rgba(216,255,255,0.95)');
    grad.addColorStop(0.91, 'rgba(255,255,255,1.0)');
    grad.addColorStop(1.0, 'rgba(56,246,255,0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(h, h, h, 0, Math.PI * 2);
    ctx.fill();

    // 幾何学サイバー内輪
    ctx.strokeStyle = 'rgba(230,255,255,0.88)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(h, h, h * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    // 12方向エネルギーノッチ
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i += 1) {
      const a = (Math.PI * 2 * i) / 12;
      ctx.beginPath();
      ctx.moveTo(h + Math.cos(a) * h * 0.72, h + Math.sin(a) * h * 0.72);
      ctx.lineTo(h + Math.cos(a) * h * 0.92, h + Math.sin(a) * h * 0.92);
      ctx.stroke();
    }
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** ZERO NOVA ドーム球用 クリーンSFヘックスエネルギードームテクスチャ (256x256) */
function createNovaDomeTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // 垂直グラデーション（赤道付近の衝撃波帯が最も鮮烈）
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, 'rgba(180,252,255,0.18)');
    grad.addColorStop(0.55, 'rgba(56,240,255,0.34)');
    grad.addColorStop(0.84, 'rgba(200,255,255,0.86)');
    grad.addColorStop(0.95, 'rgba(255,255,255,1.0)');
    grad.addColorStop(1.0, 'rgba(56,240,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // クリーンSF ハニカムエネルギー格子
    ctx.strokeStyle = 'rgba(220, 255, 255, 0.52)';
    ctx.lineWidth = 1.6;
    const r = 16;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = -1; row <= Math.ceil(size / dy) + 1; row += 1) {
      for (let col = -1; col <= Math.ceil(size / dx) + 1; col += 1) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 !== 0 ? dy * 0.5 : 0);
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const a = (Math.PI / 3) * k;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    // 水平エネルギーバンド
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(0, size - 24, size, 5);
    ctx.fillStyle = 'rgba(165,252,255,0.55)';
    ctx.fillRect(0, size - 48, size, 2);
  }
  return finalizeLocalTexture(canvas, true, true, anisotropy);
}

/** 爆発・着弾・足元ダスト共用の白ベース衝撃波リングテクスチャ (128x128) */
function createBlastRingTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    const h = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(h, h, h * 0.42, h, h, h);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    grad.addColorStop(0.80, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.90, 'rgba(255,255,255,1.0)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(h, h, h, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(h, h, h * 0.83, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

/** 砲弾着弾時の赤熱焦げリング＆クレーターテクスチャ (128x128) */
function createScorchRingTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    const h = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // 中心の焦げ黒クレーター＋外周の赤熱リング
    const grad = ctx.createRadialGradient(h, h, 2, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(28, 22, 20, 0.88)');
    grad.addColorStop(0.48, 'rgba(42, 28, 22, 0.72)');
    grad.addColorStop(0.68, 'rgba(255, 118, 36, 0.92)');
    grad.addColorStop(0.80, 'rgba(255, 196, 92, 0.85)');
    grad.addColorStop(0.90, 'rgba(180, 48, 16, 0.42)');
    grad.addColorStop(1.0, 'rgba(20, 14, 12, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(h, h, h - 1, 0, Math.PI * 2);
    ctx.fill();

    // 放射状の焦げ亀裂ディテール
    ctx.strokeStyle = 'rgba(255, 140, 44, 0.52)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 10; i += 1) {
      const a = (Math.PI * 2 * i) / 10 + (i % 2) * 0.14;
      ctx.beginPath();
      ctx.moveTo(h + Math.cos(a) * (h * 0.28), h + Math.sin(a) * (h * 0.28));
      ctx.lineTo(h + Math.cos(a) * (h * 0.78), h + Math.sin(a) * (h * 0.78));
      ctx.stroke();
    }
  }
  return finalizeLocalTexture(canvas, true, false, anisotropy);
}

// =============================================================================
// 携行非致死装備「パルスブラスター MK-I」構築
// =============================================================================

interface PulseBlasterRig {
  readonly mount: THREE.Group;
  readonly recoilGroup: THREE.Group;
  readonly muzzleAnchor: THREE.Object3D;
  readonly muzzleFlashGroup: THREE.Group;
  readonly coilMat: THREE.MeshStandardMaterial;
  readonly muzzleFlashMat: THREE.MeshBasicMaterial;
  readonly geometries: THREE.BufferGeometry[];
  readonly materials: THREE.Material[];
}

function createPulseBlasterRig(
  pearlPbr: ReturnType<typeof getOrCreateVrPbrTextures>,
  gunmetalMap: THREE.CanvasTexture,
  gunmetalRoughMap: THREE.CanvasTexture,
): PulseBlasterRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // パールホワイト曲面バレルハウジング材質
  const pearlMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: pearlPbr.pearlPanelMap,
      roughnessMap: pearlPbr.pearlPanelRoughnessMap,
      bumpMap: pearlPbr.pearlPanelBumpMap,
      bumpScale: 0.004,
      emissive: new THREE.Color(0x18d8ff),
      emissiveMap: pearlPbr.pearlPanelEmissiveMap,
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.18,
      envMapIntensity: 0.9,
    }),
  );

  // ダークガンメタル下部グリップ＆フレーム材質
  const gunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263242,
      map: gunmetalMap,
      roughnessMap: gunmetalRoughMap,
      roughness: 0.62,
      metalness: 0.64,
      envMapIntensity: 0.85,
    }),
  );

  // 高光沢チタン・マズルリング材質
  const titaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9bb2c9,
      map: gunmetalMap,
      roughnessMap: gunmetalRoughMap,
      roughness: 0.28,
      metalness: 0.82,
      envMapIntensity: 0.95,
    }),
  );

  // 3連シアン発光エネルギーコイル材質（極小発光パーツ）
  // quality-guard-ignore: glowing energy coil emissive accent
  const coilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9ef8ff,
      emissive: new THREE.Color(0x1eeeff),
      emissiveIntensity: 1.7,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );

  // マズルフラッシュ加算発光材質
  const muzzleFlashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xa8fbff,
      map: pearlPbr.softGlowMap,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const mount = new THREE.Group();
  mount.name = 'ZeroFrontierPulseBlasterMount';
  mount.visible = false;

  const recoilGroup = new THREE.Group();
  recoilGroup.name = 'PulseBlasterRecoilGroup';
  mount.add(recoilGroup);

  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(px, py, pz);
    mesh.rotation.set(rx, ry, rz);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    recoilGroup.add(mesh);
    return mesh;
  };

  // 1. パールホワイト曲面バレルハウジング（LatheGeometry による流線形エアロカウル）
  const cowlProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.016, -0.072),
    new THREE.Vector2(0.036, -0.058),
    new THREE.Vector2(0.045, -0.012),
    new THREE.Vector2(0.044, 0.085),
    new THREE.Vector2(0.038, 0.195),
    new THREE.Vector2(0.028, 0.252),
    new THREE.Vector2(0.020, 0.262),
  ];
  const cowlGeo = trackGeo(new THREE.LatheGeometry(cowlProfile, 16));
  cowlGeo.rotateX(Math.PI * 0.5);
  addPart(cowlGeo, pearlMat, 0, 0.072, 0.0, 0, 0, 0, 0.78, 1.0, 1.0);

  // 上部流線形照準レール
  const topRailGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.015, 0.22));
  addPart(topRailGeo, pearlMat, 0, 0.116, 0.068);

  // サイト後端＆前端ドット（クリーンホロ照準）
  const sightPostGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.014, 0.016));
  addPart(sightPostGeo, gunmetalMat, 0, 0.128, -0.024);
  const sightGlowGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.006, 0.008));
  addPart(sightGlowGeo, coilMat, 0, 0.130, -0.015);

  // 左右曲面サイドシュラウドパネル
  const shroudGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.038, 0.20));
  addPart(shroudGeo, pearlMat, 0.033, 0.074, 0.092, 0, 0.03, -0.14);
  addPart(shroudGeo, pearlMat, -0.033, 0.074, 0.092, 0, -0.03, 0.14);

  // 2. ダークガンメタル下部フレーム＆人間工学グリップ
  const lowerReceiverGeo = trackGeo(new THREE.BoxGeometry(0.048, 0.036, 0.235));
  addPart(lowerReceiverGeo, gunmetalMat, 0, 0.040, 0.072);

  // 人間工学傾斜グリップ（原点 0,0,0 = 手のひら中心）
  const gripGeo = trackGeo(new THREE.CylinderGeometry(0.021, 0.024, 0.118, 12));
  addPart(gripGeo, gunmetalMat, 0, -0.018, -0.014, -0.30, 0, 0, 0.84, 1.0, 1.18);

  // グリップ底面エネルギーバッテリーキャップ
  const pommelGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.020, 0.018, 12));
  addPart(pommelGeo, pearlMat, 0, -0.076, -0.032, -0.30, 0, 0, 0.88, 1.0, 1.22);

  // トリガーガードアーチ＆トリガー
  const guardGeo = trackGeo(new THREE.TorusGeometry(0.024, 0.0045, 6, 14, Math.PI * 1.15));
  addPart(guardGeo, gunmetalMat, 0, 0.018, 0.034, 0, Math.PI * 0.5, Math.PI * 0.85);
  const triggerGeo = trackGeo(new THREE.BoxGeometry(0.007, 0.022, 0.008));
  addPart(triggerGeo, titaniumMat, 0, 0.020, 0.026, 0.35, 0, 0);

  // アンダーバレルキャパシタロッド
  const underRodGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.165, 10));
  underRodGeo.rotateX(Math.PI * 0.5);
  addPart(underRodGeo, gunmetalMat, 0, 0.028, 0.135);

  // 3. 内部シアン発光コアロッド＋3連シアン発光エネルギーコイル
  const coreRodGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.175, 10));
  coreRodGeo.rotateX(Math.PI * 0.5);
  addPart(coreRodGeo, coilMat, 0, 0.072, 0.132);

  const coilRingGeo = trackGeo(new THREE.TorusGeometry(0.036, 0.0062, 8, 18));
  const coilZs = [0.068, 0.122, 0.176];
  for (let i = 0; i < coilZs.length; i += 1) {
    addPart(coilRingGeo, coilMat, 0, 0.072, coilZs[i], 0, 0, 0, 0.86, 1.0, 1.0);
  }

  // 4. 先端マズルリング＆インナーエミッタークラウン
  const muzzleOuterGeo = trackGeo(new THREE.TorusGeometry(0.029, 0.0075, 8, 18));
  addPart(muzzleOuterGeo, titaniumMat, 0, 0.072, 0.258);
  const muzzleInnerGeo = trackGeo(new THREE.TorusGeometry(0.019, 0.0042, 8, 16));
  addPart(muzzleInnerGeo, coilMat, 0, 0.072, 0.264);

  // 5. 銃口先端アンカー（弾丸・ビーム発射起点の厳密ワールド座標取得用）
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.name = 'PulseBlasterMuzzleAnchor';
  muzzleAnchor.position.set(0, 0.072, 0.285);
  recoilGroup.add(muzzleAnchor);

  // 6. マズルフラッシュ（3枚交差スターバースト＋前方エネルギーコーン＋フレア円盤）
  const muzzleFlashGroup = new THREE.Group();
  muzzleFlashGroup.name = 'PulseBlasterMuzzleFlash';
  muzzleFlashGroup.position.set(0, 0.072, 0.285);
  muzzleFlashGroup.visible = false;
  recoilGroup.add(muzzleFlashGroup);

  const flashBladeGeo = trackGeo(new THREE.PlaneGeometry(0.16, 0.26));
  flashBladeGeo.rotateX(Math.PI * 0.5);
  flashBladeGeo.translate(0, 0, 0.11);
  for (let i = 0; i < 3; i += 1) {
    const blade = new THREE.Mesh(flashBladeGeo, muzzleFlashMat);
    blade.rotation.z = (Math.PI / 3) * i;
    blade.castShadow = false;
    blade.receiveShadow = false;
    blade.frustumCulled = false;
    muzzleFlashGroup.add(blade);
  }

  const flashDiscGeo = trackGeo(new THREE.PlaneGeometry(0.22, 0.22));
  const flashDisc = new THREE.Mesh(flashDiscGeo, muzzleFlashMat);
  flashDisc.castShadow = false;
  flashDisc.receiveShadow = false;
  flashDisc.frustumCulled = false;
  muzzleFlashGroup.add(flashDisc);

  return {
    mount,
    recoilGroup,
    muzzleAnchor,
    muzzleFlashGroup,
    coilMat,
    muzzleFlashMat,
    geometries,
    materials,
  };
}

// =============================================================================
// メインファクトリ：createVrCombatVfx
// =============================================================================

export function createVrCombatVfx(
  parentRoot: THREE.Group,
  maxAnisotropy?: number,
): VrCombatVfxHandle {
  const anisotropy =
    typeof maxAnisotropy === 'number' && Number.isFinite(maxAnisotropy)
      ? Math.max(1, Math.min(8, Math.round(maxAnisotropy)))
      : 4;

  const vrPbr = getOrCreateVrPbrTextures(anisotropy);

  const root = new THREE.Group();
  root.name = 'ZeroFrontierCombatVfxRoot';
  root.visible = false;
  parentRoot.add(root);

  // 破棄リスト（共有 vrPbrTextures は絶対にここへ入れない）
  const localGeometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];
  const localTextures: THREE.Texture[] = [];

  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    localGeometries.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    localMaterials.push(m);
    return m;
  };
  const regTex = <T extends THREE.Texture>(t: T): T => {
    localTextures.push(t);
    return t;
  };

  // =========================================================================
  // 独自プロシージャル CanvasTexture 群
  // =========================================================================
  const gunmetalTexSet = createBlasterGunmetalTextures(anisotropy);
  regTex(gunmetalTexSet.map);
  regTex(gunmetalTexSet.roughnessMap);

  const ringFillTex = regTex(createRingFillTexture(anisotropy));
  const ringBorderTex = regTex(createRingBorderTexture(anisotropy));
  const ringConvergeTex = regTex(createRingConvergeTexture(anisotropy));
  const ringFlashTex = regTex(createRingFlashTexture(anisotropy));
  const lineCorridorTex = regTex(createLineCorridorTexture(anisotropy));
  const lineGaugeTex = regTex(createLineGaugeTexture(anisotropy));
  const lineFlashTex = regTex(createLineFlashTexture(anisotropy));
  const projAuraTex = regTex(createProjectileAuraTexture(anisotropy));
  const shockwaveRingTex = regTex(createShockwaveRingTexture(anisotropy));
  const novaDomeTex = regTex(createNovaDomeTexture(anisotropy));
  const blastRingTex = regTex(createBlastRingTexture(anisotropy));
  const scorchRingTex = regTex(createScorchRingTexture(anisotropy));

  // =========================================================================
  // ゼロアロケーション用スクラッチオブジェクト群
  // =========================================================================
  const scratchMatrix = new THREE.Matrix4();
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const scratchPos = new THREE.Vector3();
  const scratchScale = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const scratchColor = new THREE.Color();
  const scratchBoneScale = new THREE.Vector3();

  // InstancedMesh 初期化ヘルパー（全スロットをゼロスケール＋白インスタンスカラーで事前確保）
  const createPoolInstancedMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    name: string,
    withColors: boolean,
    renderOrder = 0,
  ): THREE.InstancedMesh => {
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = name;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    inst.renderOrder = renderOrder;
    for (let i = 0; i < count; i += 1) {
      inst.setMatrixAt(i, zeroMatrix);
      if (withColors) {
        inst.setColorAt(i, COL_WHITE);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (withColors && inst.instanceColor) {
      inst.instanceColor.needsUpdate = true;
    }
    root.add(inst);
    return inst;
  };

  // =========================================================================
  // 1. 携行パルスブラスター MK-I
  // =========================================================================
  const blaster = createPulseBlasterRig(
    vrPbr,
    gunmetalTexSet.map,
    gunmetalTexSet.roughnessMap,
  );
  for (let i = 0; i < blaster.geometries.length; i += 1) {
    localGeometries.push(blaster.geometries[i]);
  }
  for (let i = 0; i < blaster.materials.length; i += 1) {
    localMaterials.push(blaster.materials[i]);
  }

  let attachedBlasterParent: THREE.Object3D | null = null;
  let blasterVisibleRequested = false;
  let blasterRecoilAmount = 0;
  let blasterMuzzleFlashTimer = 0;
  let blasterFlashSeed = 0;

  // =========================================================================
  // 2. 予告波（Telegraph Wave）2系統プール（Ring 最大12 / Line 最大12）
  // =========================================================================
  const flatUnitDiscGeo = regGeo(new THREE.PlaneGeometry(2, 2));
  flatUnitDiscGeo.rotateX(-Math.PI * 0.5);

  const flatUnitQuadGeo = regGeo(new THREE.PlaneGeometry(1, 1));
  flatUnitQuadGeo.rotateX(-Math.PI * 0.5);

  const ringFillMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: ringFillTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const ringOuterMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: ringBorderTex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
    }),
  );
  const ringConvergeMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: ringConvergeTex,
      transparent: true,
      opacity: 0.90,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -5,
    }),
  );
  const ringFlashMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: ringFlashTex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -6,
    }),
  );

  const lineCorridorMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: lineCorridorTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
  );
  const lineGaugeMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: lineGaugeTex,
      transparent: true,
      opacity: 0.84,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
  );
  const lineFlashMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: lineFlashTex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -6,
    }),
  );

  // 敵周囲の3段階収束リング（外枠リング＋収束内リング、すべて RingGeometry + MeshBasicMaterial NormalBlending プール）
  const enemyRingOuterGeo = regGeo(new THREE.RingGeometry(0.86, 1.0, 28));
  enemyRingOuterGeo.rotateX(-Math.PI * 0.5);
  const enemyRingInnerGeo = regGeo(new THREE.RingGeometry(0.76, 0.92, 28));
  enemyRingInnerGeo.rotateX(-Math.PI * 0.5);
  const enemyRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // ボルト・ステップ進化用の軽量電撃床リング（RingGeometry + MeshBasicMaterial NormalBlending プール）
  const boltStepRingGeo = regGeo(new THREE.RingGeometry(0.72, 1.0, 28));
  boltStepRingGeo.rotateX(-Math.PI * 0.5);
  const boltStepRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -4,
    }),
  );

  const ringFillInst = createPoolInstancedMesh(
    flatUnitDiscGeo,
    ringFillMat,
    MAX_RING_TELEGRAPHS,
    'VrTelegraphRingFillPool',
    true,
    20,
  );
  const ringOuterInst = createPoolInstancedMesh(
    flatUnitDiscGeo,
    ringOuterMat,
    MAX_RING_OUTER_INSTANCES,
    'VrTelegraphRingOuterPool',
    true,
    22,
  );
  const ringConvergeInst = createPoolInstancedMesh(
    flatUnitDiscGeo,
    ringConvergeMat,
    MAX_RING_TELEGRAPHS,
    'VrTelegraphRingConvergePool',
    true,
    24,
  );
  const ringFlashInst = createPoolInstancedMesh(
    flatUnitDiscGeo,
    ringFlashMat,
    MAX_RING_TELEGRAPHS,
    'VrTelegraphRingFlashPool',
    true,
    25,
  );

  const lineCorridorInst = createPoolInstancedMesh(
    flatUnitQuadGeo,
    lineCorridorMat,
    MAX_LINE_CORRIDOR_INSTANCES,
    'VrTelegraphLineCorridorPool',
    true,
    21,
  );
  const lineGaugeInst = createPoolInstancedMesh(
    flatUnitQuadGeo,
    lineGaugeMat,
    MAX_LINE_TELEGRAPHS,
    'VrTelegraphLineGaugePool',
    true,
    23,
  );
  const lineFlashInst = createPoolInstancedMesh(
    flatUnitQuadGeo,
    lineFlashMat,
    MAX_LINE_TELEGRAPHS,
    'VrTelegraphLineFlashPool',
    true,
    25,
  );

  const enemyRingOuterInst = createPoolInstancedMesh(
    enemyRingOuterGeo,
    enemyRingMat,
    MAX_ENEMY_TELEGRAPH_RINGS,
    'VrTelegraphEnemyOuterPool',
    true,
    26,
  );
  const enemyRingInnerInst = createPoolInstancedMesh(
    enemyRingInnerGeo,
    enemyRingMat,
    MAX_ENEMY_TELEGRAPH_RINGS,
    'VrTelegraphEnemyInnerPool',
    true,
    27,
  );
  const boltStepRingInst = createPoolInstancedMesh(
    boltStepRingGeo,
    boltStepRingMat,
    MAX_BOLT_STEP_RINGS,
    'VrEvoBoltStepRingPool',
    true,
    26,
  );

  let prevRingFillCount = 0;
  let prevRingOuterCount = 0;
  let prevRingFlashCount = 0;
  let prevLineCorridorCount = 0;
  let prevLineGaugeCount = 0;
  let prevLineFlashCount = 0;
  let prevEnemyRingCount = 0;
  let prevBoltStepCount = 0;
  let anyTelegraphInReversal = false;

  // =========================================================================
  // 3. パルス光弾プール（2層 InstancedMesh, 最大48発）
  // =========================================================================
  const projCoreGeo = regGeo(new THREE.CylinderGeometry(0.028, 0.018, 0.56, 8));
  projCoreGeo.rotateX(Math.PI * 0.5);

  const projAuraGeo = regGeo(new THREE.CylinderGeometry(0.088, 0.044, 0.92, 8, 1, true));
  projAuraGeo.rotateX(Math.PI * 0.5);

  const projCoreMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const projAuraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: projAuraTex,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const projCoreInst = createPoolInstancedMesh(
    projCoreGeo,
    projCoreMat,
    MAX_PROJECTILES,
    'VrPulseProjectileCorePool',
    true,
    30,
  );
  const projAuraInst = createPoolInstancedMesh(
    projAuraGeo,
    projAuraMat,
    MAX_PROJECTILES,
    'VrPulseProjectileAuraPool',
    true,
    29,
  );
  let prevProjectileCount = 0;

  // 3b. 敵プラズマ弾プール（3層 InstancedMesh：発光弾頭コア＋オーラ＋光尾トレイル, 最大32発）
  const enemyProjTrailGeo = regGeo(
    new THREE.CylinderGeometry(0.085, 0.012, 1.95, 8, 1, true),
  );
  enemyProjTrailGeo.rotateX(Math.PI * 0.5);
  enemyProjTrailGeo.translate(0, 0, -1.02);

  const enemyProjCoreMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff5dc,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const enemyProjAuraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff4c18,
      map: projAuraTex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const enemyProjTrailMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff6b22,
      map: projAuraTex,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const enemyProjCoreInst = createPoolInstancedMesh(
    projCoreGeo,
    enemyProjCoreMat,
    MAX_ENEMY_PROJECTILES,
    'VrEnemyPlasmaCorePool',
    false,
    31,
  );
  const enemyProjAuraInst = createPoolInstancedMesh(
    projAuraGeo,
    enemyProjAuraMat,
    MAX_ENEMY_PROJECTILES,
    'VrEnemyPlasmaAuraPool',
    false,
    30,
  );
  const enemyProjTrailInst = createPoolInstancedMesh(
    enemyProjTrailGeo,
    enemyProjTrailMat,
    MAX_ENEMY_PROJECTILES,
    'VrEnemyPlasmaTrailPool',
    false,
    29,
  );
  let prevEnemyProjectileCount = 0;

  // =========================================================================
  // 4. 着弾・放電スパークプール（最大96粒 InstancedMesh）
  // =========================================================================
  const sparkGeo = regGeo(new THREE.OctahedronGeometry(0.052, 0));
  sparkGeo.scale(0.45, 0.45, 2.9);

  const sparkMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const sparkInst = createPoolInstancedMesh(
    sparkGeo,
    sparkMat,
    MAX_HIT_SPARKS,
    'VrHitSparksPool',
    true,
    32,
  );

  const sparkSlots: SparkSlot[] = [];
  for (let i = 0; i < MAX_HIT_SPARKS; i += 1) {
    sparkSlots.push({
      active: false,
      age: 0,
      life: 0.3,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      baseScale: 1,
      gravity: 11.5,
    });
  }
  let sparkCursor = 0;
  let activeSparkCount = 0;

  // =========================================================================
  // 5. ジャスト反転成功演出プール（二重衝撃リング＋胸フラッシュ＋吸収光球トレイル）
  // =========================================================================
  const reversalRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x62f8ff,
      map: shockwaveRingTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -5,
    }),
  );
  const reversalRingInst = createPoolInstancedMesh(
    flatUnitDiscGeo,
    reversalRingMat,
    MAX_REVERSAL_RINGS,
    'VrReversalShockRingPool',
    true,
    34,
  );

  const reversalRingSlots: ReversalRingSlot[] = [];
  for (let i = 0; i < MAX_REVERSAL_RINGS; i += 1) {
    reversalRingSlots.push({
      active: false,
      age: 0,
      life: 0.5,
      x: 0,
      y: 0,
      z: 0,
      startRadius: 0.4,
      endRadius: 4.5,
      tiltX: 0,
      tiltZ: 0,
      spinSpeed: 2.0,
      yaw: 0,
    });
  }
  let reversalRingCursor = 0;
  let activeReversalRingCount = 0;

  // プレイヤー胸元のエネルギー収束フラッシュオーラ（固定1個再利用）
  const chestFlashGeo = regGeo(new THREE.OctahedronGeometry(0.42, 1));
  const chestFlashMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x9cfaff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const chestFlashMesh = new THREE.Mesh(chestFlashGeo, chestFlashMat);
  chestFlashMesh.name = 'VrReversalChestFlash';
  chestFlashMesh.visible = false;
  chestFlashMesh.castShadow = false;
  chestFlashMesh.receiveShadow = false;
  chestFlashMesh.frustumCulled = false;
  chestFlashMesh.renderOrder = 36;
  root.add(chestFlashMesh);

  const chestFlashSlot: ReversalChestFlashSlot = {
    active: false,
    age: 0,
    life: 0.3,
    heavy: false,
  };

  // source -> プレイヤー胸元へ弧を描いて高速吸収されるシアンエネルギー球プール（SphereGeometry + NormalBlending）
  const orbCoreGeo = regGeo(new THREE.SphereGeometry(0.11, 10, 8));
  const orbAuraGeo = regGeo(new THREE.SphereGeometry(0.21, 10, 8));
  const orbCoreMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xe6ffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const orbAuraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x24eaff,
      transparent: true,
      opacity: 0.52,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );

  const orbCoreInst = createPoolInstancedMesh(
    orbCoreGeo,
    orbCoreMat,
    MAX_REVERSAL_ORBS,
    'VrReversalOrbCorePool',
    false,
    35,
  );
  const orbAuraInst = createPoolInstancedMesh(
    orbAuraGeo,
    orbAuraMat,
    MAX_REVERSAL_ORBS,
    'VrReversalOrbAuraPool',
    false,
    34,
  );

  const reversalOrbSlots: ReversalOrbSlot[] = [];
  for (let i = 0; i < MAX_REVERSAL_ORBS; i += 1) {
    reversalOrbSlots.push({
      active: false,
      age: 0,
      delay: 0,
      life: 0.36,
      startX: 0,
      startY: 0,
      startZ: 0,
      ctrlOffsetX: 0,
      ctrlOffsetY: 0,
      ctrlOffsetZ: 0,
      baseScale: 1,
    });
  }
  let reversalOrbCursor = 0;
  let activeReversalOrbCount = 0;

  // =========================================================================
  // 6. 広範囲パルス『ZERO NOVA』4層空間エフェクトプール（最大3個・NormalBlending＆depthWrite:false）
  //    3重シアン＆白衝撃ドーム(Sphere) + 地面高速拡大リング2重(Ring) + 垂直エネルギー柱(Cylinder)
  // =========================================================================
  const novaOuterDomeGeo = regGeo(
    new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
  );
  const novaMidDomeGeo = regGeo(
    new THREE.SphereGeometry(0.96, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
  );
  const novaInnerDomeGeo = regGeo(
    new THREE.SphereGeometry(0.88, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
  );
  const novaFloorRingOuterGeo = regGeo(new THREE.RingGeometry(0.76, 1.0, 48));
  novaFloorRingOuterGeo.rotateX(-Math.PI * 0.5);
  const novaFloorRingInnerGeo = regGeo(new THREE.RingGeometry(0.56, 0.86, 48));
  novaFloorRingInnerGeo.rotateX(-Math.PI * 0.5);
  const novaEnergyPillarGeo = regGeo(
    new THREE.CylinderGeometry(0.52, 1.12, 1.0, 20, 1, true),
  );
  novaEnergyPillarGeo.translate(0, 0.5, 0);
  const novaEqTorusGeo = regGeo(new THREE.TorusGeometry(1, 0.026, 8, 48));
  novaEqTorusGeo.rotateX(Math.PI * 0.5);

  const novaSlots: NovaDomeSlot[] = [];
  for (let i = 0; i < MAX_NOVA_DOMES; i += 1) {
    const group = new THREE.Group();
    group.name = `VrZeroNovaDome_${i}`;
    group.visible = false;
    root.add(group);

    // 衝撃ドーム層1: 外殻シアン・ヘックスエネルギードーム
    const outerMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x38f6ff,
        map: novaDomeTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const outerDome = new THREE.Mesh(novaOuterDomeGeo, outerMat);
    outerDome.castShadow = false;
    outerDome.receiveShadow = false;
    outerDome.frustumCulled = false;
    outerDome.renderOrder = 38;
    group.add(outerDome);

    // 衝撃ドーム層2: 中層アイスシアン衝撃波シェル
    const midMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xbefcff,
        map: novaDomeTex,
        transparent: true,
        opacity: 0.62,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const midDome = new THREE.Mesh(novaMidDomeGeo, midMat);
    midDome.castShadow = false;
    midDome.receiveShadow = false;
    midDome.frustumCulled = false;
    midDome.renderOrder = 37;
    group.add(midDome);

    // 衝撃ドーム層3: 内殻ピュアホワイト瞬間バーストコア
    const innerMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const innerDome = new THREE.Mesh(novaInnerDomeGeo, innerMat);
    innerDome.castShadow = false;
    innerDome.receiveShadow = false;
    innerDome.frustumCulled = false;
    innerDome.renderOrder = 36;
    group.add(innerDome);

    // 地面高速拡大リング層1（外側シアン先導波）
    const floorMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x38f6ff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -6,
      }),
    );
    const floorRing = new THREE.Mesh(novaFloorRingOuterGeo, floorMat);
    floorRing.position.y = 0.06;
    floorRing.castShadow = false;
    floorRing.receiveShadow = false;
    floorRing.frustumCulled = false;
    floorRing.renderOrder = 35;
    group.add(floorRing);

    // 地面高速拡大リング層2（内側ホワイト追撃波・2.8cm Y分離でZファイティング完全ゼロ）
    const floorMatInner = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xf0ffff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -8,
      }),
    );
    const floorRingInner = new THREE.Mesh(novaFloorRingInnerGeo, floorMatInner);
    floorRingInner.position.y = 0.088;
    floorRingInner.castShadow = false;
    floorRingInner.receiveShadow = false;
    floorRingInner.frustumCulled = false;
    floorRingInner.renderOrder = 36;
    group.add(floorRingInner);

    // 垂直エネルギー柱（発動直後に一気に天へ立ち上がり、瞬時に収束消滅）
    const pillarMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xd8ffff,
        map: novaDomeTex,
        transparent: true,
        opacity: 0.86,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const energyPillar = new THREE.Mesh(novaEnergyPillarGeo, pillarMat);
    energyPillar.position.y = 0.02;
    energyPillar.castShadow = false;
    energyPillar.receiveShadow = false;
    energyPillar.frustumCulled = false;
    energyPillar.renderOrder = 40;
    group.add(energyPillar);

    // 赤道衝撃波トーラス
    const eqMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    const eqTorus = new THREE.Mesh(novaEqTorusGeo, eqMat);
    eqTorus.castShadow = false;
    eqTorus.receiveShadow = false;
    eqTorus.frustumCulled = false;
    eqTorus.renderOrder = 39;
    group.add(eqTorus);

    novaSlots.push({
      active: false,
      age: 0,
      life: 0.88,
      x: 0,
      y: 0,
      z: 0,
      maxRadiusM: 16.5,
      group,
      outerDome,
      outerMat,
      midDome,
      midMat,
      innerDome,
      innerMat,
      floorRing,
      floorMat,
      floorRingInner,
      floorMatInner,
      energyPillar,
      pillarMat,
      eqTorus,
      eqMat,
    });
  }
  let novaCursor = 0;

  // =========================================================================
  // 7. 敵撃破クリーンSF演出プール（上昇ホログラムリング24＋回転多面体フラグメント96）
  // =========================================================================
  const defeatRingGeo = regGeo(new THREE.TorusGeometry(1, 0.036, 6, 28));
  defeatRingGeo.rotateX(Math.PI * 0.5);

  const defeatRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const defeatRingInst = createPoolInstancedMesh(
    defeatRingGeo,
    defeatRingMat,
    MAX_DEFEAT_RINGS,
    'VrEnemyDefeatHoloRingPool',
    true,
    33,
  );

  const defeatRingSlots: DefeatRingSlot[] = [];
  for (let i = 0; i < MAX_DEFEAT_RINGS; i += 1) {
    defeatRingSlots.push({
      active: false,
      age: 0,
      delay: 0,
      life: 0.72,
      x: 0,
      y: 0,
      z: 0,
      startRadius: 0.4,
      endRadius: 1.8,
      riseSpeed: 1.6,
      spinSpeed: 2.5,
      yaw: 0,
    });
  }
  let defeatRingCursor = 0;
  let activeDefeatRingCount = 0;

  const defeatFragGeo = regGeo(new THREE.OctahedronGeometry(0.105, 0));
  const defeatFragMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const defeatFragInst = createPoolInstancedMesh(
    defeatFragGeo,
    defeatFragMat,
    MAX_DEFEAT_FRAGS,
    'VrEnemyDefeatHoloFragPool',
    true,
    33,
  );

  const defeatFragSlots: DefeatFragSlot[] = [];
  for (let i = 0; i < MAX_DEFEAT_FRAGS; i += 1) {
    defeatFragSlots.push({
      active: false,
      age: 0,
      delay: 0,
      life: 0.85,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      baseScale: 1,
      gravity: 0,
      isHotDebris: false,
    });
  }
  let defeatFragCursor = 0;
  let activeDefeatFragCount = 0;

  // =========================================================================
  // 8. リアル大爆発＆砲撃着弾「ドカン！」プール（フラッシュ球・2重衝撃リング・黒煙パフ・赤熱焦げリング）
  // =========================================================================
  const explosionFlashGeo = regGeo(new THREE.IcosahedronGeometry(0.55, 1));
  const explosionFlashMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const explosionFlashInst = createPoolInstancedMesh(
    explosionFlashGeo,
    explosionFlashMat,
    MAX_EXPLOSION_FLASHES,
    'VrExplosionFlashSpherePool',
    true,
    37,
  );
  const explosionFlashSlots: ExplosionFlashSlot[] = [];
  for (let i = 0; i < MAX_EXPLOSION_FLASHES; i += 1) {
    explosionFlashSlots.push({
      active: false,
      age: 0,
      delay: 0,
      life: 0.28,
      x: 0,
      y: 0,
      z: 0,
      startRadius: 0.35,
      endRadius: 2.2,
      isMuzzle: false,
    });
  }
  let explosionFlashCursor = 0;
  let activeExplosionFlashCount = 0;

  const blastRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: blastRingTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -4,
    }),
  );
  const blastRingInst = createPoolInstancedMesh(
    flatUnitDiscGeo,
    blastRingMat,
    MAX_BLAST_RINGS,
    'VrBlastShockRingPool',
    true,
    35,
  );
  const blastRingSlots: BlastRingSlot[] = [];
  for (let i = 0; i < MAX_BLAST_RINGS; i += 1) {
    blastRingSlots.push({
      active: false,
      age: 0,
      delay: 0,
      life: 0.45,
      x: 0,
      y: 0,
      z: 0,
      startRadius: 0.3,
      endRadius: 3.2,
      tiltX: 0,
      tiltZ: 0,
      yaw: 0,
      spinSpeed: 2.2,
      kind: 'fire',
      hasCustomNormal: false,
      nx: 0,
      ny: 1,
      nz: 0,
    });
  }
  let blastRingCursor = 0;
  let activeBlastRingCount = 0;

  const smokePuffGeo = regGeo(new THREE.IcosahedronGeometry(0.42, 1));
  const smokePuffMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.46,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const smokePuffInst = createPoolInstancedMesh(
    smokePuffGeo,
    smokePuffMat,
    MAX_SMOKE_PUFFS,
    'VrExplosionSmokePuffPool',
    true,
    27,
  );
  const smokePuffSlots: SmokePuffSlot[] = [];
  for (let i = 0; i < MAX_SMOKE_PUFFS; i += 1) {
    smokePuffSlots.push({
      active: false,
      age: 0,
      delay: 0,
      life: 0.95,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      startScale: 0.5,
      endScale: 2.0,
      rotX: 0,
      rotY: 0,
      spinY: 0,
    });
  }
  let smokePuffCursor = 0;
  let activeSmokePuffCount = 0;

  const scorchMarkMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: scorchRingTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const scorchMarkInst = createPoolInstancedMesh(
    flatUnitDiscGeo,
    scorchMarkMat,
    MAX_SCORCH_MARKS,
    'VrImpactScorchMarkPool',
    true,
    19,
  );
  const scorchMarkSlots: ScorchMarkSlot[] = [];
  for (let i = 0; i < MAX_SCORCH_MARKS; i += 1) {
    scorchMarkSlots.push({
      active: false,
      age: 0,
      life: 2.1,
      x: 0,
      y: 0,
      z: 0,
      radius: 1.0,
      yaw: 0,
      isFloor: true,
      nx: 0,
      ny: 1,
      nz: 0,
    });
  }
  let scorchMarkCursor = 0;
  let activeScorchMarkCount = 0;

  // =========================================================================
  // 状態管理＆内部ユーティリティ
  // =========================================================================
  let isActive = false;
  let lowStimulus = false;
  let elapsedTime = 0;
  let disposed = false;
  let rngState = 0x51a7c0de;

  // 決定論的軽量 PRNG（GC ゼロ）
  const nextRand = (): number => {
    let x = rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    rngState = x;
    return ((x >>> 0) % 100000) / 100000;
  };

  const applyLowStimulusMaterialParams = (): void => {
    const addFactor = lowStimulus ? 0.48 : 1.0;
    // 予告波本体の NormalBlending 視認性（オレンジ -> 白シアン切替）は 100% 維持
    ringFillMat.opacity = lowStimulus ? 0.34 : 0.42;
    ringOuterMat.opacity = 0.96;
    ringConvergeMat.opacity = 0.90;
    lineCorridorMat.opacity = 0.92;
    lineGaugeMat.opacity = 0.84;

    // 加算発光系ピークを約 48% へ抑制
    ringFlashMat.opacity = 0.92 * addFactor;
    lineFlashMat.opacity = 0.90 * addFactor;
    projCoreMat.opacity = lowStimulus ? 0.82 : 0.96;
    projAuraMat.opacity = 0.68 * addFactor;
    enemyProjCoreMat.opacity = lowStimulus ? 0.86 : 0.98;
    enemyProjAuraMat.opacity = 0.88 * addFactor;
    enemyProjTrailMat.opacity = 0.68 * addFactor;
    sparkMat.opacity = 0.94 * addFactor;
    reversalRingMat.opacity = 0.92 * addFactor;
    orbCoreMat.opacity = lowStimulus ? 0.78 : 0.95;
    orbAuraMat.opacity = 0.48 * addFactor;
    defeatRingMat.opacity = 0.88 * addFactor;
    defeatFragMat.opacity = 0.92 * addFactor;
    explosionFlashMat.opacity = 0.94 * addFactor;
    blastRingMat.opacity = 0.92 * addFactor;
    smokePuffMat.opacity = lowStimulus ? 0.34 : 0.48;
    scorchMarkMat.opacity = lowStimulus ? 0.72 : 0.92;
    blaster.muzzleFlashMat.opacity = 0.92 * addFactor;
  };
  applyLowStimulusMaterialParams();

  /** ブラスターの親アタッチ状態・表示状態を同期（街では100%非表示＆親から切り離し） */
  const syncBlasterMount = (): void => {
    const shouldShow =
      !disposed && isActive && blasterVisibleRequested && attachedBlasterParent !== null;

    if (!shouldShow) {
      if (blaster.mount.parent) {
        blaster.mount.parent.remove(blaster.mount);
      }
      blaster.mount.visible = false;
      blaster.muzzleFlashGroup.visible = false;
      return;
    }

    const parent = attachedBlasterParent;
    if (!parent) return;

    if (blaster.mount.parent !== parent) {
      parent.add(blaster.mount);
    }

    // 親ボーンのワールドスケール（cm リグ 0.01 / m リグ 1.0）を自動補正
    parent.updateWorldMatrix(true, false);
    parent.getWorldScale(scratchBoneScale);
    const avgScale =
      (Math.abs(scratchBoneScale.x) +
        Math.abs(scratchBoneScale.y) +
        Math.abs(scratchBoneScale.z)) /
      3;
    const meterScale =
      Number.isFinite(avgScale) && avgScale > 1e-4
        ? Math.max(0.05, Math.min(200.0, 1.0 / avgScale))
        : 1.0;

    const isHandBone =
      (parent as THREE.Bone).isBone === true ||
      /hand|wrist/i.test(parent.name);

    blaster.mount.scale.setScalar(meterScale);
    if (isHandBone) {
      // Mixamo RightHand ボーン：+Y=指先方向、+Z=手のひら側、+X=親指側
      blaster.mount.position.set(
        0.008 * meterScale,
        0.072 * meterScale,
        0.030 * meterScale,
      );
      blaster.mount.rotation.set(-Math.PI * 0.45, 0.06, -Math.PI * 0.5);
    } else {
      // フォールバック親ノード（player.root 等：正面 +Z、上 +Y、右手側 -X）
      blaster.mount.position.set(
        -0.26 * meterScale,
        1.04 * meterScale,
        0.30 * meterScale,
      );
      blaster.mount.rotation.set(0.03, 0.0, 0.0);
    }

    blaster.mount.visible = true;
  };

  /** 方向ベクトルに +Z 軸を安全整列（反平行時もゼロ割り・NaN なし） */
  const alignQuatToDirZ = (dx: number, dy: number, dz: number): void => {
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq < 1e-10) {
      scratchQuat.identity();
      return;
    }
    const invLen = 1.0 / Math.sqrt(lenSq);
    scratchDir.set(dx * invLen, dy * invLen, dz * invLen);
    if (scratchDir.z < -0.9998) {
      scratchQuat.setFromAxisAngle(AXIS_Y, Math.PI);
    } else {
      scratchQuat.setFromUnitVectors(AXIS_Z, scratchDir);
    }
  };

  const spawnHitSparksImpl = (
    x: number,
    y: number,
    z: number,
    colorKind: 'cyan' | 'orange' | 'electric',
    count = 10,
  ): void => {
    if (disposed || !isActive) return;
    const rawCount = Math.max(1, Math.min(32, Math.round(count)));
    const finalCount = lowStimulus
      ? Math.max(2, Math.round(rawCount * 0.5))
      : rawCount;

    const colA =
      colorKind === 'orange'
        ? COL_SPARK_ORANGE_A
        : colorKind === 'electric'
          ? COL_SPARK_ELEC_A
          : COL_SPARK_CYAN_A;
    const colB =
      colorKind === 'orange'
        ? COL_SPARK_ORANGE_B
        : colorKind === 'electric'
          ? COL_SPARK_ELEC_B
          : COL_SPARK_CYAN_B;

    for (let i = 0; i < finalCount; i += 1) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % MAX_HIT_SPARKS;
      const s = sparkSlots[idx];
      if (!s.active) {
        activeSparkCount += 1;
      }
      s.active = true;
      s.age = 0;
      s.life = 0.22 + nextRand() * 0.24;
      s.x = x + (nextRand() - 0.5) * 0.12;
      s.y = y + (nextRand() - 0.5) * 0.12;
      s.z = z + (nextRand() - 0.5) * 0.12;

      const theta = nextRand() * Math.PI * 2;
      const elev = (nextRand() - 0.22) * Math.PI * 0.72;
      const speed = 3.2 + nextRand() * 6.8;
      const cosE = Math.cos(elev);
      s.vx = Math.cos(theta) * cosE * speed;
      s.vy = Math.sin(elev) * speed + 1.8;
      s.vz = Math.sin(theta) * cosE * speed;
      s.baseScale = 0.7 + nextRand() * 0.85;
      s.gravity = colorKind === 'electric' ? 4.5 : 11.5;

      scratchColor.copy(colA).lerp(colB, nextRand());
      sparkInst.setColorAt(idx, scratchColor);
    }

    if (sparkInst.instanceColor) {
      sparkInst.instanceColor.needsUpdate = true;
    }
  };

  /** 法線方向へ +Y 軸を安全整列（壁面着弾リング・焦げマーク用、ゼロアロケーション） */
  const alignQuatToUpNormal = (nx: number, ny: number, nz: number): void => {
    const lenSq = nx * nx + ny * ny + nz * nz;
    if (lenSq < 1e-10) {
      scratchQuat.identity();
      return;
    }
    const invLen = 1.0 / Math.sqrt(lenSq);
    scratchDir.set(nx * invLen, ny * invLen, nz * invLen);
    if (scratchDir.y < -0.9998) {
      scratchQuat.setFromAxisAngle(AXIS_Z, Math.PI);
    } else {
      scratchQuat.setFromUnitVectors(AXIS_Y, scratchDir);
    }
  };

  const spawnExplosionFlashSlot = (
    x: number,
    y: number,
    z: number,
    startRadius: number,
    endRadius: number,
    life: number,
    delay: number,
    isMuzzle: boolean,
  ): void => {
    const idx = explosionFlashCursor;
    explosionFlashCursor = (explosionFlashCursor + 1) % MAX_EXPLOSION_FLASHES;
    const slot = explosionFlashSlots[idx];
    if (!slot.active) {
      activeExplosionFlashCount += 1;
    }
    slot.active = true;
    slot.age = 0;
    slot.delay = delay;
    slot.life = life;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.startRadius = startRadius;
    slot.endRadius = endRadius;
    slot.isMuzzle = isMuzzle;
  };

  const spawnBlastRingSlot = (params: {
    x: number;
    y: number;
    z: number;
    startRadius: number;
    endRadius: number;
    life: number;
    delay: number;
    tiltX: number;
    tiltZ: number;
    spinSpeed: number;
    kind: 'fire' | 'dust';
    hasCustomNormal?: boolean;
    nx?: number;
    ny?: number;
    nz?: number;
  }): void => {
    const idx = blastRingCursor;
    blastRingCursor = (blastRingCursor + 1) % MAX_BLAST_RINGS;
    const slot = blastRingSlots[idx];
    if (!slot.active) {
      activeBlastRingCount += 1;
    }
    slot.active = true;
    slot.age = 0;
    slot.delay = params.delay;
    slot.life = params.life;
    slot.x = params.x;
    slot.y = params.y;
    slot.z = params.z;
    slot.startRadius = params.startRadius;
    slot.endRadius = params.endRadius;
    slot.tiltX = params.tiltX;
    slot.tiltZ = params.tiltZ;
    slot.yaw = nextRand() * Math.PI * 2;
    slot.spinSpeed = params.spinSpeed;
    slot.kind = params.kind;
    slot.hasCustomNormal = params.hasCustomNormal === true;
    slot.nx = params.nx ?? 0;
    slot.ny = params.ny ?? 1;
    slot.nz = params.nz ?? 0;
  };

  const spawnSmokePuffs = (
    x: number,
    y: number,
    z: number,
    count: number,
    spreadRadius: number,
    baseScale: number,
    baseDelay: number,
  ): void => {
    const finalCount = lowStimulus
      ? Math.max(2, Math.round(count * 0.55))
      : count;
    for (let i = 0; i < finalCount; i += 1) {
      const idx = smokePuffCursor;
      smokePuffCursor = (smokePuffCursor + 1) % MAX_SMOKE_PUFFS;
      const p = smokePuffSlots[idx];
      if (!p.active) {
        activeSmokePuffCount += 1;
      }
      const ang = (Math.PI * 2 * i) / finalCount + (nextRand() - 0.5) * 0.65;
      const rOff = (0.2 + nextRand() * 0.8) * spreadRadius;
      p.active = true;
      p.age = 0;
      p.delay = baseDelay + nextRand() * 0.09;
      p.life = 0.68 + nextRand() * 0.55;
      p.x = x + Math.cos(ang) * rOff;
      p.y = y + (nextRand() - 0.25) * spreadRadius * 0.6;
      p.z = z + Math.sin(ang) * rOff;
      const outV = (0.75 + nextRand() * 1.45) * Math.max(0.8, spreadRadius);
      p.vx = Math.cos(ang) * outV;
      p.vy = 1.15 + nextRand() * 1.85;
      p.vz = Math.sin(ang) * outV;
      p.startScale = baseScale * (0.45 + nextRand() * 0.35);
      p.endScale = baseScale * (1.45 + nextRand() * 0.85);
      p.rotX = nextRand() * Math.PI * 2;
      p.rotY = nextRand() * Math.PI * 2;
      p.spinY = (nextRand() - 0.5) * 2.4;

      scratchColor.copy(COL_SMOKE_DARK).lerp(COL_SMOKE_MID, nextRand());
      smokePuffInst.setColorAt(idx, scratchColor);
    }
    if (smokePuffInst.instanceColor) {
      smokePuffInst.instanceColor.needsUpdate = true;
    }
  };

  // -------------------------------------------------------------------------
  // 12. PR #3 Z-カード必殺技プール（3連ミサイル／プラズマ斬撃弧／極太レーザー）
  //     すべて事前確保・MeshBasicMaterial・NormalBlending・depthWrite: false・regGeo/regMat 登録
  // -------------------------------------------------------------------------
  const COL_MISSILE_BODY = new THREE.Color(0x67f8ff);
  const COL_MISSILE_TRAIL = new THREE.Color(0xfbbf24);
  const COL_INFINITY_BOLT = new THREE.Color(0xe0ffff);
  const COL_INFINITY_AURA = new THREE.Color(0xa78bfa);

  const homingBodyGeo = regGeo(new THREE.ConeGeometry(0.11, 0.72, 8));
  homingBodyGeo.rotateX(Math.PI * 0.5);
  const homingAuraGeo = regGeo(new THREE.CylinderGeometry(0.15, 0.05, 1.05, 8, 1, true));
  homingAuraGeo.rotateX(Math.PI * 0.5);
  homingAuraGeo.translate(0, 0, -0.35);

  const homingBodyMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const homingAuraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.68,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const homingBodyInst = new THREE.InstancedMesh(
    homingBodyGeo,
    homingBodyMat,
    MAX_HOMING_MISSILES,
  );
  homingBodyInst.name = 'VrVfxHomingMissileBody';
  homingBodyInst.castShadow = false;
  homingBodyInst.receiveShadow = false;
  homingBodyInst.frustumCulled = false;
  homingBodyInst.renderOrder = 32;
  root.add(homingBodyInst);

  const homingAuraInst = new THREE.InstancedMesh(
    homingAuraGeo,
    homingAuraMat,
    MAX_HOMING_MISSILES,
  );
  homingAuraInst.name = 'VrVfxHomingMissileAura';
  homingAuraInst.castShadow = false;
  homingAuraInst.receiveShadow = false;
  homingAuraInst.frustumCulled = false;
  homingAuraInst.renderOrder = 31;
  root.add(homingAuraInst);
  let prevHomingMissileCount = 0;

  // PR #8: プラズマ・ブレード改 巨大2重 X 字クロス光斬撃プール（半径 7.5〜8.5m 級）
  // すべて MeshBasicMaterial (NormalBlending, depthWrite: false) + regGeo/regMat 完全解放
  const bladeArcOuterGeo = regGeo(
    new THREE.RingGeometry(0.42, 1.0, 32, 1, -Math.PI * 0.62, Math.PI * 1.24),
  );
  bladeArcOuterGeo.rotateX(-Math.PI * 0.5);
  const bladeArcInnerGeo = regGeo(
    new THREE.RingGeometry(0.70, 0.98, 32, 1, -Math.PI * 0.56, Math.PI * 1.12),
  );
  bladeArcInnerGeo.rotateX(-Math.PI * 0.5);
  const bladeCoreGeo = regGeo(new THREE.SphereGeometry(0.95, 12, 10));
  const bladeGroundRingGeo = regGeo(new THREE.RingGeometry(0.74, 1.0, 28));
  bladeGroundRingGeo.rotateX(-Math.PI * 0.5);

  interface BladeSlashSlot {
    active: boolean;
    age: number;
    life: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    radiusM: number;
    group: THREE.Group;
    crossAGroup: THREE.Group;
    crossBGroup: THREE.Group;
    sweepMesh: THREE.Mesh;
    outerMatA: THREE.MeshBasicMaterial;
    innerMatA: THREE.MeshBasicMaterial;
    outerMatB: THREE.MeshBasicMaterial;
    innerMatB: THREE.MeshBasicMaterial;
    sweepMat: THREE.MeshBasicMaterial;
    coreMesh: THREE.Mesh;
    coreMat: THREE.MeshBasicMaterial;
    groundRing: THREE.Mesh;
    groundRingMat: THREE.MeshBasicMaterial;
  }
  const bladeSlashSlots: BladeSlashSlot[] = [];
  let activeBladeSlashCount = 0;
  let bladeSlashCursor = 0;
  for (let i = 0; i < MAX_BLADE_SLASHES; i += 1) {
    const group = new THREE.Group();
    group.name = `VrVfxPlasmaBlade_${i}`;
    group.visible = false;

    // 斜め斬撃 A (+0.58 rad)
    const crossAGroup = new THREE.Group();
    crossAGroup.rotation.set(0.18, -0.35, 0.58);
    const outerMatA = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.88,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const outerMeshA = new THREE.Mesh(bladeArcOuterGeo, outerMatA);
    outerMeshA.castShadow = false;
    outerMeshA.receiveShadow = false;
    outerMeshA.frustumCulled = false;
    outerMeshA.renderOrder = 38;
    crossAGroup.add(outerMeshA);

    const innerMatA = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const innerMeshA = new THREE.Mesh(bladeArcInnerGeo, innerMatA);
    innerMeshA.position.y = 0.04;
    innerMeshA.castShadow = false;
    innerMeshA.receiveShadow = false;
    innerMeshA.frustumCulled = false;
    innerMeshA.renderOrder = 39;
    crossAGroup.add(innerMeshA);
    group.add(crossAGroup);

    // 斜め斬撃 B (-0.58 rad — X 字クロス交差)
    const crossBGroup = new THREE.Group();
    crossBGroup.rotation.set(-0.18, 0.35, -0.58);
    const outerMatB = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.86,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const outerMeshB = new THREE.Mesh(bladeArcOuterGeo, outerMatB);
    outerMeshB.castShadow = false;
    outerMeshB.receiveShadow = false;
    outerMeshB.frustumCulled = false;
    outerMeshB.renderOrder = 38;
    crossBGroup.add(outerMeshB);

    const innerMatB = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0ffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const innerMeshB = new THREE.Mesh(bladeArcInnerGeo, innerMatB);
    innerMeshB.position.y = 0.04;
    innerMeshB.castShadow = false;
    innerMeshB.receiveShadow = false;
    innerMeshB.frustumCulled = false;
    innerMeshB.renderOrder = 39;
    crossBGroup.add(innerMeshB);
    group.add(crossBGroup);

    // 水平ワイド薙ぎ払い弧
    const sweepMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.78,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const sweepMesh = new THREE.Mesh(bladeArcOuterGeo, sweepMat);
    sweepMesh.position.y = -0.15;
    sweepMesh.castShadow = false;
    sweepMesh.receiveShadow = false;
    sweepMesh.frustumCulled = false;
    sweepMesh.renderOrder = 37;
    group.add(sweepMesh);

    // 中央白シアン閃光コア
    const coreMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xecfeff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    const coreMesh = new THREE.Mesh(bladeCoreGeo, coreMat);
    coreMesh.castShadow = false;
    coreMesh.receiveShadow = false;
    coreMesh.frustumCulled = false;
    coreMesh.renderOrder = 40;
    group.add(coreMesh);

    // 地面衝撃リング（Z ファイティング回避のためグループ基準から -1.0m -> 床 +0.06m）
    const groundRingMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x38f6ff,
        transparent: true,
        opacity: 0.86,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const groundRing = new THREE.Mesh(bladeGroundRingGeo, groundRingMat);
    groundRing.position.y = -1.02;
    groundRing.castShadow = false;
    groundRing.receiveShadow = false;
    groundRing.frustumCulled = false;
    groundRing.renderOrder = 36;
    group.add(groundRing);

    root.add(group);
    bladeSlashSlots.push({
      active: false,
      age: 0,
      life: 0.44,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      radiusM: 8.2,
      group,
      crossAGroup,
      crossBGroup,
      sweepMesh,
      outerMatA,
      innerMatA,
      outerMatB,
      innerMatB,
      sweepMat,
      coreMesh,
      coreMat,
      groundRing,
      groundRingMat,
    });
  }

  // PR #8: 軽量トレイル＆残像＆時間差爆散リング共用プール（InstancedMesh 1 DC）
  const MAX_TRAIL_RINGS = 24;
  interface TrailRingSlot {
    active: boolean;
    age: number;
    life: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    startR: number;
    endR: number;
    isHorizontal: boolean;
    colorKind: 'cyan' | 'white' | 'orange';
  }
  const trailRingSlots: TrailRingSlot[] = [];
  let activeTrailRingCount = 0;
  let trailRingCursor = 0;
  for (let i = 0; i < MAX_TRAIL_RINGS; i += 1) {
    trailRingSlots.push({
      active: false,
      age: 0,
      life: 0.3,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      startR: 0.4,
      endR: 1.8,
      isHorizontal: false,
      colorKind: 'cyan',
    });
  }
  const trailRingGeo = regGeo(new THREE.RingGeometry(0.62, 1.0, 20));
  const trailRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.84,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const trailRingInst = createPoolInstancedMesh(
    trailRingGeo,
    trailRingMat,
    MAX_TRAIL_RINGS,
    'VrVfxTrailRingPool',
    true,
    37,
  );
  const COL_TRAIL_CYAN = new THREE.Color(0x38f6ff);
  const COL_TRAIL_WHITE = new THREE.Color(0xecfeff);
  const COL_TRAIL_ORANGE = new THREE.Color(0xfb923c);

  // PR #8: アトラス・バスター収束チャージ光球（0.14s）
  const atlasChargeGroup = new THREE.Group();
  atlasChargeGroup.name = 'VrVfxAtlasChargeOrb';
  atlasChargeGroup.visible = false;
  const atlasChargeCoreGeo = regGeo(new THREE.SphereGeometry(0.7, 14, 12));
  const atlasChargeCoreMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.96,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const atlasChargeCoreMesh = new THREE.Mesh(atlasChargeCoreGeo, atlasChargeCoreMat);
  atlasChargeCoreMesh.castShadow = false;
  atlasChargeCoreMesh.receiveShadow = false;
  atlasChargeCoreMesh.frustumCulled = false;
  atlasChargeCoreMesh.renderOrder = 40;
  atlasChargeGroup.add(atlasChargeCoreMesh);

  const atlasChargeRingGeo = regGeo(new THREE.RingGeometry(0.82, 1.25, 24));
  const atlasChargeRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.88,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const atlasChargeRingMesh = new THREE.Mesh(atlasChargeRingGeo, atlasChargeRingMat);
  atlasChargeRingMesh.castShadow = false;
  atlasChargeRingMesh.receiveShadow = false;
  atlasChargeRingMesh.frustumCulled = false;
  atlasChargeRingMesh.renderOrder = 39;
  atlasChargeGroup.add(atlasChargeRingMesh);
  root.add(atlasChargeGroup);
  let atlasChargeActive = false;
  let atlasChargeAge = 0;
  let atlasChargeDuration = 0.14;

  // アトラス・バスター：直径約 2.4m 級の極太 3 重貫通レーザー（白コア＋黄金内筒＋深紅外筒）
  const laserOuterGeo = regGeo(new THREE.CylinderGeometry(1.20, 1.20, 1.0, 18, 1, true));
  laserOuterGeo.rotateX(Math.PI * 0.5);
  laserOuterGeo.translate(0, 0, 0.5);
  const laserMidGeo = regGeo(new THREE.CylinderGeometry(0.76, 0.76, 1.0, 16, 1, true));
  laserMidGeo.rotateX(Math.PI * 0.5);
  laserMidGeo.translate(0, 0, 0.5);
  const laserCoreGeo = regGeo(new THREE.CylinderGeometry(0.38, 0.38, 1.0, 12, 1, true));
  laserCoreGeo.rotateX(Math.PI * 0.5);
  laserCoreGeo.translate(0, 0, 0.5);
  const laserMuzzleGeo = regGeo(new THREE.RingGeometry(0.55, 1.75, 26));

  interface LaserBeamSlot {
    active: boolean;
    age: number;
    life: number;
    lengthM: number;
    group: THREE.Group;
    outerMat: THREE.MeshBasicMaterial;
    midMat: THREE.MeshBasicMaterial;
    coreMat: THREE.MeshBasicMaterial;
    muzzleMesh: THREE.Mesh;
    muzzleMat: THREE.MeshBasicMaterial;
  }
  const laserBeamSlots: LaserBeamSlot[] = [];
  let activeLaserBeamCount = 0;
  let laserBeamCursor = 0;
  for (let i = 0; i < MAX_LASER_BEAMS; i += 1) {
    const group = new THREE.Group();
    group.name = `VrVfxAtlasBuster_${i}`;
    group.visible = false;

    const outerMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xdc2626,
        transparent: true,
        opacity: 0.58,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const outerMesh = new THREE.Mesh(laserOuterGeo, outerMat);
    outerMesh.castShadow = false;
    outerMesh.receiveShadow = false;
    outerMesh.frustumCulled = false;
    outerMesh.renderOrder = 37;
    group.add(outerMesh);

    const midMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.84,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const midMesh = new THREE.Mesh(laserMidGeo, midMat);
    midMesh.castShadow = false;
    midMesh.receiveShadow = false;
    midMesh.frustumCulled = false;
    midMesh.renderOrder = 38;
    group.add(midMesh);

    const coreMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const coreMesh = new THREE.Mesh(laserCoreGeo, coreMat);
    coreMesh.castShadow = false;
    coreMesh.receiveShadow = false;
    coreMesh.frustumCulled = false;
    coreMesh.renderOrder = 39;
    group.add(coreMesh);

    const muzzleMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const muzzleMesh = new THREE.Mesh(laserMuzzleGeo, muzzleMat);
    muzzleMesh.position.z = 0.25;
    muzzleMesh.castShadow = false;
    muzzleMesh.receiveShadow = false;
    muzzleMesh.frustumCulled = false;
    muzzleMesh.renderOrder = 40;
    group.add(muzzleMesh);

    root.add(group);
    laserBeamSlots.push({
      active: false,
      age: 0,
      life: 0.65,
      lengthM: 28,
      group,
      outerMat,
      midMat,
      coreMat,
      muzzleMesh,
      muzzleMat,
    });
  }

  // =========================================================================
  // PR #4 (ATLAS-01 ボス専用事前確保 VFX プール：扇状赤予測帯・極太2重熱線・ボスミサイル・破砕/衝撃リング)
  // =========================================================================
  const MAX_CONE_TELEGRAPHS = 2;
  const MAX_BOSS_MISSILES = 8;
  const MAX_BOSS_WAVE_RINGS = 6;

  // 1) 扇状赤予測帯プール（CircleGeometry 扇形 + 収束扇 + 反転閃光枠、Z-fighting 回避）
  const coneHalfAngleDefault = 0.62;
  const bossConeSectorGeo = regGeo(
    new THREE.CircleGeometry(1.0, 24, -coneHalfAngleDefault, coneHalfAngleDefault * 2),
  );
  bossConeSectorGeo.rotateX(-Math.PI * 0.5);
  bossConeSectorGeo.rotateY(-Math.PI * 0.5);

  const bossConeBorderGeo = regGeo(
    new THREE.RingGeometry(0.955, 1.0, 24, 1, -coneHalfAngleDefault, coneHalfAngleDefault * 2),
  );
  bossConeBorderGeo.rotateX(-Math.PI * 0.5);
  bossConeBorderGeo.rotateY(-Math.PI * 0.5);

  interface BossConeTelegraphSlot {
    readonly group: THREE.Group;
    readonly fillMesh: THREE.Mesh;
    readonly fillMat: THREE.MeshBasicMaterial;
    readonly progressMesh: THREE.Mesh;
    readonly progressMat: THREE.MeshBasicMaterial;
    readonly borderMesh: THREE.Mesh;
    readonly borderMat: THREE.MeshBasicMaterial;
  }
  const bossConeSlots: BossConeTelegraphSlot[] = [];
  for (let i = 0; i < MAX_CONE_TELEGRAPHS; i += 1) {
    const group = new THREE.Group();
    group.visible = false;

    const fillMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2828,
        transparent: true,
        opacity: 0.24,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      }),
    );
    const fillMesh = new THREE.Mesh(bossConeSectorGeo, fillMat);
    fillMesh.castShadow = false;
    fillMesh.receiveShadow = false;
    fillMesh.frustumCulled = false;
    fillMesh.renderOrder = 12;
    group.add(fillMesh);

    const progressMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xff6b5c,
        transparent: true,
        opacity: 0.36,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -3,
      }),
    );
    const progressMesh = new THREE.Mesh(bossConeSectorGeo, progressMat);
    progressMesh.position.y = 0.008;
    progressMesh.castShadow = false;
    progressMesh.receiveShadow = false;
    progressMesh.frustumCulled = false;
    progressMesh.renderOrder = 13;
    group.add(progressMesh);

    const borderMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xff3b2f,
        transparent: true,
        opacity: 0.88,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -4,
      }),
    );
    const borderMesh = new THREE.Mesh(bossConeBorderGeo, borderMat);
    borderMesh.position.y = 0.015;
    borderMesh.castShadow = false;
    borderMesh.receiveShadow = false;
    borderMesh.frustumCulled = false;
    borderMesh.renderOrder = 14;
    group.add(borderMesh);

    root.add(group);
    bossConeSlots.push({
      group,
      fillMesh,
      fillMat,
      progressMesh,
      progressMat,
      borderMesh,
      borderMat,
    });
  }

  // 2) ボス連続掃射・極太赤熱2重ビーム（CylinderGeometry 2重）＋床接触灼熱スパークリング
  const bossLaserOuterGeo = regGeo(
    new THREE.CylinderGeometry(0.46, 0.42, 1.0, 14, 1, true),
  );
  bossLaserOuterGeo.rotateX(Math.PI * 0.5);
  bossLaserOuterGeo.translate(0, 0, 0.5);

  const bossLaserCoreGeo = regGeo(
    new THREE.CylinderGeometry(0.19, 0.17, 1.0, 10, 1, true),
  );
  bossLaserCoreGeo.rotateX(Math.PI * 0.5);
  bossLaserCoreGeo.translate(0, 0, 0.5);

  const bossLaserImpactGeo = regGeo(new THREE.RingGeometry(0.32, 1.38, 20));
  bossLaserImpactGeo.rotateX(-Math.PI * 0.5);

  const bossLaserGroup = new THREE.Group();
  bossLaserGroup.visible = false;

  const bossLaserOuterMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff3b18,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const bossLaserOuterMesh = new THREE.Mesh(bossLaserOuterGeo, bossLaserOuterMat);
  bossLaserOuterMesh.castShadow = false;
  bossLaserOuterMesh.receiveShadow = false;
  bossLaserOuterMesh.frustumCulled = false;
  bossLaserOuterMesh.renderOrder = 36;
  bossLaserGroup.add(bossLaserOuterMesh);

  const bossLaserCoreMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff5d6,
      transparent: true,
      opacity: 0.96,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const bossLaserCoreMesh = new THREE.Mesh(bossLaserCoreGeo, bossLaserCoreMat);
  bossLaserCoreMesh.castShadow = false;
  bossLaserCoreMesh.receiveShadow = false;
  bossLaserCoreMesh.frustumCulled = false;
  bossLaserCoreMesh.renderOrder = 37;
  bossLaserGroup.add(bossLaserCoreMesh);
  root.add(bossLaserGroup);

  const bossLaserImpactMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff7a1f,
      transparent: true,
      opacity: 0.9,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
    }),
  );
  const bossLaserImpactMesh = new THREE.Mesh(bossLaserImpactGeo, bossLaserImpactMat);
  bossLaserImpactMesh.visible = false;
  bossLaserImpactMesh.castShadow = false;
  bossLaserImpactMesh.receiveShadow = false;
  bossLaserImpactMesh.frustumCulled = false;
  bossLaserImpactMesh.renderOrder = 38;
  root.add(bossLaserImpactMesh);
  let bossLaserSparkTimer = 0;

  // 3) ボスミサイル斉射プール（InstancedMesh 本体 + 噴射フレア）
  const bossMissileBodyGeo = regGeo(new THREE.ConeGeometry(0.18, 0.92, 8));
  bossMissileBodyGeo.rotateX(Math.PI * 0.5);
  const bossMissileBodyMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff4020,
      transparent: true,
      opacity: 0.95,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const bossMissileBodyInst = new THREE.InstancedMesh(
    bossMissileBodyGeo,
    bossMissileBodyMat,
    MAX_BOSS_MISSILES,
  );
  bossMissileBodyInst.castShadow = false;
  bossMissileBodyInst.receiveShadow = false;
  bossMissileBodyInst.frustumCulled = false;
  bossMissileBodyInst.renderOrder = 32;
  root.add(bossMissileBodyInst);

  const bossMissileFlareGeo = regGeo(new THREE.ConeGeometry(0.24, 0.72, 8));
  bossMissileFlareGeo.rotateX(-Math.PI * 0.5);
  bossMissileFlareGeo.translate(0, 0, -0.58);
  const bossMissileFlareMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffc838,
      transparent: true,
      opacity: 0.86,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const bossMissileFlareInst = new THREE.InstancedMesh(
    bossMissileFlareGeo,
    bossMissileFlareMat,
    MAX_BOSS_MISSILES,
  );
  bossMissileFlareInst.castShadow = false;
  bossMissileFlareInst.receiveShadow = false;
  bossMissileFlareInst.frustumCulled = false;
  bossMissileFlareInst.renderOrder = 31;
  root.add(bossMissileFlareInst);
  let prevBossMissileCount = 0;

  // 4) ボス装甲ブレイク破砕リング＆四脚プレス大衝撃波リングプール
  const bossWaveRingGeo = regGeo(new THREE.RingGeometry(0.76, 1.0, 40));
  bossWaveRingGeo.rotateX(-Math.PI * 0.5);

  interface BossWaveRingSlot {
    active: boolean;
    age: number;
    life: number;
    maxRadiusM: number;
    readonly mesh: THREE.Mesh;
    readonly mat: THREE.MeshBasicMaterial;
  }
  const bossWaveRingSlots: BossWaveRingSlot[] = [];
  let bossWaveRingCursor = 0;
  let activeBossWaveRingCount = 0;
  for (let i = 0; i < MAX_BOSS_WAVE_RINGS; i += 1) {
    const mat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x38f6ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -3,
      }),
    );
    const mesh = new THREE.Mesh(bossWaveRingGeo, mat);
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 35;
    root.add(mesh);
    bossWaveRingSlots.push({
      active: false,
      age: 0,
      life: 0.65,
      maxRadiusM: 12,
      mesh,
      mat,
    });
  }

  // ---------------------------------------------------------------------------
  // 5) PR #6: 狙撃ドローン長射程赤レーザー照準線＆モノリス着弾スパークプール（NormalBlending）
  // ---------------------------------------------------------------------------
  const sniperCoreGeo = regGeo(
    new THREE.CylinderGeometry(0.022, 0.022, 1.0, 6, 1, true),
  );
  sniperCoreGeo.rotateX(Math.PI * 0.5);
  sniperCoreGeo.translate(0, 0, 0.5);
  const sniperGlowGeo = regGeo(
    new THREE.CylinderGeometry(0.068, 0.068, 1.0, 6, 1, true),
  );
  sniperGlowGeo.rotateX(Math.PI * 0.5);
  sniperGlowGeo.translate(0, 0, 0.5);
  const sniperSparkGeo = regGeo(new THREE.RingGeometry(0.11, 0.34, 16));

  interface SniperLaserSlot {
    readonly group: THREE.Group;
    readonly coreMesh: THREE.Mesh;
    readonly glowMesh: THREE.Mesh;
    readonly coreMat: THREE.MeshBasicMaterial;
    readonly glowMat: THREE.MeshBasicMaterial;
    readonly sparkMesh: THREE.Mesh;
    readonly sparkMat: THREE.MeshBasicMaterial;
  }
  const sniperLaserSlots: SniperLaserSlot[] = [];
  for (let i = 0; i < MAX_SNIPER_LASERS; i += 1) {
    const group = new THREE.Group();
    group.visible = false;
    const coreMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2a5a,
        transparent: true,
        opacity: 0.94,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    const glowMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xff1e56,
        transparent: true,
        opacity: 0.42,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    const coreMesh = new THREE.Mesh(sniperCoreGeo, coreMat);
    coreMesh.castShadow = false;
    coreMesh.receiveShadow = false;
    coreMesh.frustumCulled = false;
    coreMesh.renderOrder = 39;
    const glowMesh = new THREE.Mesh(sniperGlowGeo, glowMat);
    glowMesh.castShadow = false;
    glowMesh.receiveShadow = false;
    glowMesh.frustumCulled = false;
    glowMesh.renderOrder = 38;
    group.add(glowMesh);
    group.add(coreMesh);
    root.add(group);

    const sparkMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xff3b64,
        transparent: true,
        opacity: 0.9,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const sparkMesh = new THREE.Mesh(sniperSparkGeo, sparkMat);
    sparkMesh.visible = false;
    sparkMesh.castShadow = false;
    sparkMesh.receiveShadow = false;
    sparkMesh.frustumCulled = false;
    sparkMesh.renderOrder = 40;
    root.add(sparkMesh);

    sniperLaserSlots.push({
      group,
      coreMesh,
      glowMesh,
      coreMat,
      glowMat,
      sparkMesh,
      sparkMat,
    });
  }

  // ---------------------------------------------------------------------------
  // 6) PR #6: Phase 2 暴走データリレー 2 基プール（合計 4 DC / InstancedMesh / NormalBlending）
  // ---------------------------------------------------------------------------
  const relayPillarGeo = regGeo(new THREE.CylinderGeometry(0.42, 0.72, 2.2, 8));
  relayPillarGeo.translate(0, 1.1, 0);
  const relayPillarMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xd946ef,
      transparent: true,
      opacity: 0.88,
      blending: THREE.NormalBlending,
    }),
  );
  const relayPillarInst = new THREE.InstancedMesh(
    relayPillarGeo,
    relayPillarMat,
    MAX_DATA_RELAYS,
  );
  relayPillarInst.castShadow = false;
  relayPillarInst.receiveShadow = false;
  relayPillarInst.frustumCulled = false;
  relayPillarInst.renderOrder = 26;
  root.add(relayPillarInst);

  const relayCrystalGeo = regGeo(new THREE.OctahedronGeometry(0.58, 0));
  const relayCrystalMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2a5a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.NormalBlending,
    }),
  );
  const relayCrystalInst = new THREE.InstancedMesh(
    relayCrystalGeo,
    relayCrystalMat,
    MAX_DATA_RELAYS,
  );
  relayCrystalInst.castShadow = false;
  relayCrystalInst.receiveShadow = false;
  relayCrystalInst.frustumCulled = false;
  relayCrystalInst.renderOrder = 27;
  root.add(relayCrystalInst);

  const relayRingGeo = regGeo(new THREE.RingGeometry(1.15, 1.62, 24));
  relayRingGeo.rotateX(-Math.PI * 0.5);
  const relayRingMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2a5a,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const relayRingInst = new THREE.InstancedMesh(
    relayRingGeo,
    relayRingMat,
    MAX_DATA_RELAYS,
  );
  relayRingInst.castShadow = false;
  relayRingInst.receiveShadow = false;
  relayRingInst.frustumCulled = false;
  relayRingInst.renderOrder = 25;
  root.add(relayRingInst);

  const relayLinkGeo = regGeo(
    new THREE.CylinderGeometry(0.055, 0.055, 1.0, 6, 1, true),
  );
  relayLinkGeo.rotateX(Math.PI * 0.5);
  relayLinkGeo.translate(0, 0, 0.5);
  const relayLinkMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff3864,
      transparent: true,
      opacity: 0.68,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const relayLinkInst = new THREE.InstancedMesh(
    relayLinkGeo,
    relayLinkMat,
    MAX_RELAY_LINKS,
  );
  relayLinkInst.castShadow = false;
  relayLinkInst.receiveShadow = false;
  relayLinkInst.frustumCulled = false;
  relayLinkInst.renderOrder = 24;
  root.add(relayLinkInst);

  let prevRelayCount = 0;
  let prevRelayLinkCount = 0;
  let sniperSparkFxTimer = 0;
  const cachedRelayPos = [
    { x: 0, y: 0, z: 0, hp01: 1, alive: false, hitFlash01: 0 },
    { x: 0, y: 0, z: 0, hp01: 1, alive: false, hitFlash01: 0 },
  ];

  const scratchRelayColor = new THREE.Color();
  const relayColorBase = new THREE.Color(0x9b1c6d);
  const relayColorFlash = new THREE.Color(0xffffff);
  const relayCrystalBase = new THREE.Color(0xff2a5a);
  const relayCrystalLow = new THREE.Color(0xfbbf24);

  const spawnBossWaveRingInternal = (
    x: number,
    y: number,
    z: number,
    maxRadiusM: number,
    colorHex: number,
    lifeSec: number,
    tiltX = 0,
    tiltZ = 0,
  ): void => {
    const idx = bossWaveRingCursor;
    bossWaveRingCursor = (bossWaveRingCursor + 1) % MAX_BOSS_WAVE_RINGS;
    const slot = bossWaveRingSlots[idx];
    if (!slot.active) {
      activeBossWaveRingCount += 1;
    }
    slot.active = true;
    slot.age = 0;
    slot.life = lifeSec;
    slot.maxRadiusM = Math.max(2.0, maxRadiusM);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = lowStimulus ? 0.62 : 0.94;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(tiltX, 0, tiltZ);
    slot.mesh.scale.set(0.6, 1, 0.6);
  };

  const resetAllPools = (): void => {
    // 0a. PR #6 狙撃レーザー＆暴走データリレープール退避
    for (let i = 0; i < MAX_SNIPER_LASERS; i += 1) {
      sniperLaserSlots[i].group.visible = false;
      sniperLaserSlots[i].sparkMesh.visible = false;
    }
    sniperSparkFxTimer = 0;
    for (let i = 0; i < MAX_DATA_RELAYS; i += 1) {
      relayPillarInst.setMatrixAt(i, zeroMatrix);
      relayCrystalInst.setMatrixAt(i, zeroMatrix);
      relayRingInst.setMatrixAt(i, zeroMatrix);
      cachedRelayPos[i].alive = false;
    }
    relayPillarInst.instanceMatrix.needsUpdate = true;
    relayCrystalInst.instanceMatrix.needsUpdate = true;
    relayRingInst.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_RELAY_LINKS; i += 1) {
      relayLinkInst.setMatrixAt(i, zeroMatrix);
    }
    relayLinkInst.instanceMatrix.needsUpdate = true;
    prevRelayCount = 0;
    prevRelayLinkCount = 0;

    // 0. PR #4 ボス専用プール退避
    for (let i = 0; i < MAX_CONE_TELEGRAPHS; i += 1) {
      bossConeSlots[i].group.visible = false;
    }
    bossLaserGroup.visible = false;
    bossLaserImpactMesh.visible = false;
    bossLaserSparkTimer = 0;
    for (let i = 0; i < MAX_BOSS_MISSILES; i += 1) {
      bossMissileBodyInst.setMatrixAt(i, zeroMatrix);
      bossMissileFlareInst.setMatrixAt(i, zeroMatrix);
    }
    bossMissileBodyInst.instanceMatrix.needsUpdate = true;
    bossMissileFlareInst.instanceMatrix.needsUpdate = true;
    prevBossMissileCount = 0;
    for (let i = 0; i < MAX_BOSS_WAVE_RINGS; i += 1) {
      bossWaveRingSlots[i].active = false;
      bossWaveRingSlots[i].mesh.visible = false;
    }
    activeBossWaveRingCount = 0;

    // 1. 光弾プール退避
    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      projCoreInst.setMatrixAt(i, zeroMatrix);
      projAuraInst.setMatrixAt(i, zeroMatrix);
    }
    projCoreInst.instanceMatrix.needsUpdate = true;
    projAuraInst.instanceMatrix.needsUpdate = true;
    prevProjectileCount = 0;

    for (let i = 0; i < MAX_HOMING_MISSILES; i += 1) {
      homingBodyInst.setMatrixAt(i, zeroMatrix);
      homingAuraInst.setMatrixAt(i, zeroMatrix);
    }
    homingBodyInst.instanceMatrix.needsUpdate = true;
    homingAuraInst.instanceMatrix.needsUpdate = true;
    prevHomingMissileCount = 0;

    for (let i = 0; i < MAX_BLADE_SLASHES; i += 1) {
      bladeSlashSlots[i].active = false;
      bladeSlashSlots[i].group.visible = false;
    }
    activeBladeSlashCount = 0;

    for (let i = 0; i < MAX_TRAIL_RINGS; i += 1) {
      trailRingSlots[i].active = false;
      trailRingInst.setMatrixAt(i, zeroMatrix);
    }
    trailRingInst.instanceMatrix.needsUpdate = true;
    activeTrailRingCount = 0;

    atlasChargeActive = false;
    atlasChargeAge = 0;
    atlasChargeGroup.visible = false;

    for (let i = 0; i < MAX_LASER_BEAMS; i += 1) {
      laserBeamSlots[i].active = false;
      laserBeamSlots[i].group.visible = false;
    }
    activeLaserBeamCount = 0;

    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      enemyProjCoreInst.setMatrixAt(i, zeroMatrix);
      enemyProjAuraInst.setMatrixAt(i, zeroMatrix);
      enemyProjTrailInst.setMatrixAt(i, zeroMatrix);
    }
    enemyProjCoreInst.instanceMatrix.needsUpdate = true;
    enemyProjAuraInst.instanceMatrix.needsUpdate = true;
    enemyProjTrailInst.instanceMatrix.needsUpdate = true;
    prevEnemyProjectileCount = 0;

    // 2. 予告波プール退避
    for (let i = 0; i < MAX_RING_TELEGRAPHS; i += 1) {
      ringFillInst.setMatrixAt(i, zeroMatrix);
      ringConvergeInst.setMatrixAt(i, zeroMatrix);
      ringFlashInst.setMatrixAt(i, zeroMatrix);
    }
    for (let i = 0; i < MAX_RING_OUTER_INSTANCES; i += 1) {
      ringOuterInst.setMatrixAt(i, zeroMatrix);
    }
    for (let i = 0; i < MAX_LINE_CORRIDOR_INSTANCES; i += 1) {
      lineCorridorInst.setMatrixAt(i, zeroMatrix);
    }
    for (let i = 0; i < MAX_LINE_TELEGRAPHS; i += 1) {
      lineGaugeInst.setMatrixAt(i, zeroMatrix);
      lineFlashInst.setMatrixAt(i, zeroMatrix);
    }
    for (let i = 0; i < MAX_ENEMY_TELEGRAPH_RINGS; i += 1) {
      enemyRingOuterInst.setMatrixAt(i, zeroMatrix);
      enemyRingInnerInst.setMatrixAt(i, zeroMatrix);
    }
    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      boltStepRingInst.setMatrixAt(i, zeroMatrix);
    }
    ringFillInst.instanceMatrix.needsUpdate = true;
    ringOuterInst.instanceMatrix.needsUpdate = true;
    ringConvergeInst.instanceMatrix.needsUpdate = true;
    ringFlashInst.instanceMatrix.needsUpdate = true;
    lineCorridorInst.instanceMatrix.needsUpdate = true;
    lineGaugeInst.instanceMatrix.needsUpdate = true;
    lineFlashInst.instanceMatrix.needsUpdate = true;
    enemyRingOuterInst.instanceMatrix.needsUpdate = true;
    enemyRingInnerInst.instanceMatrix.needsUpdate = true;
    boltStepRingInst.instanceMatrix.needsUpdate = true;
    prevRingFillCount = 0;
    prevRingOuterCount = 0;
    prevRingFlashCount = 0;
    prevLineCorridorCount = 0;
    prevLineGaugeCount = 0;
    prevLineFlashCount = 0;
    prevEnemyRingCount = 0;
    prevBoltStepCount = 0;
    anyTelegraphInReversal = false;

    // 3. スパークプール退避
    for (let i = 0; i < MAX_HIT_SPARKS; i += 1) {
      sparkSlots[i].active = false;
      sparkInst.setMatrixAt(i, zeroMatrix);
    }
    sparkInst.instanceMatrix.needsUpdate = true;
    activeSparkCount = 0;

    // 4. 反転リング・胸フラッシュ・吸収光球退避
    for (let i = 0; i < MAX_REVERSAL_RINGS; i += 1) {
      reversalRingSlots[i].active = false;
      reversalRingInst.setMatrixAt(i, zeroMatrix);
    }
    reversalRingInst.instanceMatrix.needsUpdate = true;
    activeReversalRingCount = 0;

    chestFlashSlot.active = false;
    chestFlashMesh.visible = false;

    for (let i = 0; i < MAX_REVERSAL_ORBS; i += 1) {
      reversalOrbSlots[i].active = false;
      orbCoreInst.setMatrixAt(i, zeroMatrix);
      orbAuraInst.setMatrixAt(i, zeroMatrix);
    }
    orbCoreInst.instanceMatrix.needsUpdate = true;
    orbAuraInst.instanceMatrix.needsUpdate = true;
    activeReversalOrbCount = 0;

    // 5. ZERO NOVA ドーム退避
    for (let i = 0; i < MAX_NOVA_DOMES; i += 1) {
      novaSlots[i].active = false;
      novaSlots[i].group.visible = false;
    }

    // 6. 撃破ホログラムリング＆フラグメント退避
    for (let i = 0; i < MAX_DEFEAT_RINGS; i += 1) {
      defeatRingSlots[i].active = false;
      defeatRingInst.setMatrixAt(i, zeroMatrix);
    }
    defeatRingInst.instanceMatrix.needsUpdate = true;
    activeDefeatRingCount = 0;

    for (let i = 0; i < MAX_DEFEAT_FRAGS; i += 1) {
      defeatFragSlots[i].active = false;
      defeatFragInst.setMatrixAt(i, zeroMatrix);
    }
    defeatFragInst.instanceMatrix.needsUpdate = true;
    activeDefeatFragCount = 0;

    // 7. 爆発フラッシュ・衝撃リング・黒煙パフ・焦げリング退避
    for (let i = 0; i < MAX_EXPLOSION_FLASHES; i += 1) {
      explosionFlashSlots[i].active = false;
      explosionFlashInst.setMatrixAt(i, zeroMatrix);
    }
    explosionFlashInst.instanceMatrix.needsUpdate = true;
    activeExplosionFlashCount = 0;

    for (let i = 0; i < MAX_BLAST_RINGS; i += 1) {
      blastRingSlots[i].active = false;
      blastRingInst.setMatrixAt(i, zeroMatrix);
    }
    blastRingInst.instanceMatrix.needsUpdate = true;
    activeBlastRingCount = 0;

    for (let i = 0; i < MAX_SMOKE_PUFFS; i += 1) {
      smokePuffSlots[i].active = false;
      smokePuffInst.setMatrixAt(i, zeroMatrix);
    }
    smokePuffInst.instanceMatrix.needsUpdate = true;
    activeSmokePuffCount = 0;

    for (let i = 0; i < MAX_SCORCH_MARKS; i += 1) {
      scorchMarkSlots[i].active = false;
      scorchMarkInst.setMatrixAt(i, zeroMatrix);
    }
    scorchMarkInst.instanceMatrix.needsUpdate = true;
    activeScorchMarkCount = 0;

    // 8. ブラスター一時演出リセット
    blasterRecoilAmount = 0;
    blasterMuzzleFlashTimer = 0;
    blaster.recoilGroup.position.set(0, 0, 0);
    blaster.recoilGroup.rotation.set(0, 0, 0);
    blaster.muzzleFlashGroup.visible = false;
  };

  // =========================================================================
  // 公開ハンドルメソッド実装
  // =========================================================================

  // ブラスター照準追従専用スクラッチ（毎フレーム GC 確保ゼロ）
  const aimBlasterWorldPos = new THREE.Vector3();
  const aimBlasterFwd = new THREE.Vector3();
  const aimBlasterRight = new THREE.Vector3();
  const aimBlasterUp = new THREE.Vector3();
  const aimBlasterBasis = new THREE.Matrix4();
  const aimBlasterWorldQuat = new THREE.Quaternion();
  const aimBlasterParentWorldQuat = new THREE.Quaternion();

  const handle: VrCombatVfxHandle = {
    root,

    attachPlayerBlaster(handBoneOrParent: THREE.Object3D | null): void {
      if (disposed) return;
      if (handBoneOrParent === null) {
        if (blaster.mount.parent) {
          blaster.mount.parent.remove(blaster.mount);
        }
        attachedBlasterParent = null;
        blaster.mount.visible = false;
        blaster.muzzleFlashGroup.visible = false;
        return;
      }
      attachedBlasterParent = handBoneOrParent;
      syncBlasterMount();
    },

    setBlasterVisible(visible: boolean): void {
      if (disposed) return;
      blasterVisibleRequested = visible;
      syncBlasterMount();
    },

    aimBlasterAtWorldTarget(
      targetX: number,
      targetY: number,
      targetZ: number,
    ): void {
      if (disposed || !blaster.mount.visible || !blaster.mount.parent) return;
      const parent = blaster.mount.parent;
      parent.updateWorldMatrix(true, false);
      blaster.mount.updateWorldMatrix(false, false);
      blaster.mount.getWorldPosition(aimBlasterWorldPos);

      aimBlasterFwd.set(
        targetX - aimBlasterWorldPos.x,
        targetY - aimBlasterWorldPos.y,
        targetZ - aimBlasterWorldPos.z,
      );
      if (aimBlasterFwd.lengthSq() < 1e-6) return;
      aimBlasterFwd.normalize();

      // ワールド +Y を基準にブラスターを正立させ、ローカル +Z を厳密に標的へ一致させる
      aimBlasterRight.crossVectors(AXIS_Y, aimBlasterFwd);
      if (aimBlasterRight.lengthSq() < 1e-6) {
        aimBlasterRight.set(1, 0, 0);
      } else {
        aimBlasterRight.normalize();
      }
      aimBlasterUp.crossVectors(aimBlasterFwd, aimBlasterRight).normalize();
      aimBlasterBasis.makeBasis(aimBlasterRight, aimBlasterUp, aimBlasterFwd);
      aimBlasterWorldQuat.setFromRotationMatrix(aimBlasterBasis);

      parent.getWorldQuaternion(aimBlasterParentWorldQuat);
      blaster.mount.quaternion
        .copy(aimBlasterParentWorldQuat)
        .invert()
        .multiply(aimBlasterWorldQuat);
      blaster.mount.updateMatrixWorld(true);
    },

    getMuzzleWorldPosition(out: THREE.Vector3): boolean {
      if (disposed || !blaster.mount.visible || !blaster.mount.parent) {
        return false;
      }
      blaster.mount.updateMatrixWorld(true);
      blaster.muzzleAnchor.getWorldPosition(out);
      return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
    },

    triggerBlasterRecoil(): void {
      if (disposed || !isActive) return;
      blasterRecoilAmount = 1.0;
      blasterMuzzleFlashTimer = lowStimulus ? 0.062 : 0.085;
      blasterFlashSeed = (blasterFlashSeed + 1.37) % (Math.PI * 2);
      if (blaster.mount.visible) {
        blaster.muzzleFlashGroup.visible = true;
        blaster.muzzleFlashGroup.rotation.z = blasterFlashSeed;
        const fScale = lowStimulus ? 0.72 : 1.05;
        blaster.muzzleFlashGroup.scale.setScalar(fScale);
      }
    },

    setLowStimulus(value: boolean): void {
      lowStimulus = value;
      applyLowStimulusMaterialParams();
    },

    setActive(active: boolean): void {
      if (disposed) return;
      isActive = active;
      root.visible = active;
      syncBlasterMount();
    },

    resetRun(): void {
      if (disposed) return;
      resetAllPools();
    },

    syncProjectiles(items: readonly VrPulseProjectileRenderItem[]): void {
      if (disposed) return;
      const count = Math.min(items.length, MAX_PROJECTILES);

      for (let i = 0; i < count; i += 1) {
        const it = items[i];
        const empowered = it.empowered === true;
        const baseSc = Number.isFinite(it.scale) && it.scale > 0 ? it.scale : 1.0;
        const sc = empowered ? baseSc * 1.34 : baseSc;
        alignQuatToDirZ(it.dirX, it.dirY, it.dirZ);

        scratchPos.set(it.x, it.y, it.z);
        scratchScale.set(sc, sc, empowered ? sc * 1.25 : sc);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        projCoreInst.setMatrixAt(i, scratchMatrix);
        projCoreInst.setColorAt(
          i,
          empowered ? COL_PROJ_EMPOWERED_CORE : COL_PROJ_NORMAL_CORE,
        );

        // オーラシェルはわずかに後方へ伸ばして疾走感を演出
        scratchScale.set(
          sc * (empowered ? 1.24 : 1.08),
          sc * (empowered ? 1.24 : 1.08),
          sc * (empowered ? 1.42 : 1.18),
        );
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        projAuraInst.setMatrixAt(i, scratchMatrix);
        projAuraInst.setColorAt(
          i,
          empowered ? COL_PROJ_EMPOWERED_AURA : COL_PROJ_NORMAL_AURA,
        );
      }

      if (count < prevProjectileCount) {
        for (let i = count; i < prevProjectileCount; i += 1) {
          projCoreInst.setMatrixAt(i, zeroMatrix);
          projAuraInst.setMatrixAt(i, zeroMatrix);
        }
      }

      if (count > 0 || prevProjectileCount > 0) {
        projCoreInst.instanceMatrix.needsUpdate = true;
        projAuraInst.instanceMatrix.needsUpdate = true;
        if (projCoreInst.instanceColor) projCoreInst.instanceColor.needsUpdate = true;
        if (projAuraInst.instanceColor) projAuraInst.instanceColor.needsUpdate = true;
      }
      prevProjectileCount = count;
    },

    syncEnemyProjectiles(items: readonly VrPulseProjectileRenderItem[]): void {
      if (disposed) return;
      const count = Math.min(items.length, MAX_ENEMY_PROJECTILES);

      for (let i = 0; i < count; i += 1) {
        const it = items[i];
        const sc = Number.isFinite(it.scale) && it.scale > 0 ? it.scale : 1.0;
        alignQuatToDirZ(it.dirX, it.dirY, it.dirZ);

        scratchPos.set(it.x, it.y, it.z);
        // 敵プラズマ弾は視認性の高い発光弾頭＋オーラ＋後方光尾トレイルの3層構成
        scratchScale.set(sc * 1.85, sc * 1.85, sc * 1.45);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        enemyProjCoreInst.setMatrixAt(i, scratchMatrix);

        scratchScale.set(sc * 2.35, sc * 2.35, sc * 1.85);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        enemyProjAuraInst.setMatrixAt(i, scratchMatrix);

        scratchScale.set(sc * 1.55, sc * 1.55, sc * 1.25);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        enemyProjTrailInst.setMatrixAt(i, scratchMatrix);
      }

      if (count < prevEnemyProjectileCount) {
        for (let i = count; i < prevEnemyProjectileCount; i += 1) {
          enemyProjCoreInst.setMatrixAt(i, zeroMatrix);
          enemyProjAuraInst.setMatrixAt(i, zeroMatrix);
          enemyProjTrailInst.setMatrixAt(i, zeroMatrix);
        }
      }

      if (count > 0 || prevEnemyProjectileCount > 0) {
        enemyProjCoreInst.instanceMatrix.needsUpdate = true;
        enemyProjAuraInst.instanceMatrix.needsUpdate = true;
        enemyProjTrailInst.instanceMatrix.needsUpdate = true;
      }
      prevEnemyProjectileCount = count;
    },

    syncHomingMissiles(items: readonly VrHomingMissileRenderItem[]): void {
      if (disposed) return;
      const count = Math.min(items.length, MAX_HOMING_MISSILES);

      for (let i = 0; i < count; i += 1) {
        const it = items[i];
        const sc = Number.isFinite(it.scale) && it.scale > 0 ? it.scale : 1.0;
        const isInf = it.isInfinityBolt === true;
        alignQuatToDirZ(it.dirX, it.dirY, it.dirZ);

        scratchPos.set(it.x, it.y, it.z);
        scratchScale.set(sc, sc, sc);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        homingBodyInst.setMatrixAt(i, scratchMatrix);
        homingBodyInst.setColorAt(
          i,
          isInf ? COL_INFINITY_BOLT : COL_MISSILE_BODY,
        );

        scratchScale.set(sc * 1.15, sc * 1.15, sc * 1.25);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        homingAuraInst.setMatrixAt(i, scratchMatrix);
        homingAuraInst.setColorAt(
          i,
          isInf ? COL_INFINITY_AURA : COL_MISSILE_TRAIL,
        );
      }

      if (count < prevHomingMissileCount) {
        for (let i = count; i < prevHomingMissileCount; i += 1) {
          homingBodyInst.setMatrixAt(i, zeroMatrix);
          homingAuraInst.setMatrixAt(i, zeroMatrix);
        }
      }

      if (count > 0 || prevHomingMissileCount > 0) {
        homingBodyInst.instanceMatrix.needsUpdate = true;
        homingAuraInst.instanceMatrix.needsUpdate = true;
        if (homingBodyInst.instanceColor) homingBodyInst.instanceColor.needsUpdate = true;
        if (homingAuraInst.instanceColor) homingAuraInst.instanceColor.needsUpdate = true;
      }
      prevHomingMissileCount = count;
    },

    spawnPlasmaBladeSlash(
      x: number,
      y: number,
      z: number,
      yaw: number,
      radiusM: number,
    ): void {
      if (disposed || !isActive) return;
      const idx = bladeSlashCursor;
      bladeSlashCursor = (bladeSlashCursor + 1) % MAX_BLADE_SLASHES;
      const slot = bladeSlashSlots[idx];
      if (!slot.active) {
        activeBladeSlashCount += 1;
      }
      slot.active = true;
      slot.age = 0;
      slot.life = lowStimulus ? 0.34 : 0.44;
      slot.x = x;
      slot.y = y + 1.08;
      slot.z = z;
      slot.yaw = yaw;
      slot.radiusM = Math.max(4.0, radiusM);
      slot.group.visible = true;
      slot.group.position.set(slot.x, slot.y, slot.z);
      slot.group.rotation.set(0, yaw, 0);
      slot.crossAGroup.scale.set(slot.radiusM * 0.45, 1, slot.radiusM * 0.45);
      slot.crossBGroup.scale.set(slot.radiusM * 0.45, 1, slot.radiusM * 0.45);
      slot.sweepMesh.scale.set(slot.radiusM * 0.52, 1, slot.radiusM * 0.52);
      slot.coreMesh.scale.set(1.2, 1.2, 1.2);
      slot.groundRing.scale.set(1.2, 1, 1.2);
      const baseAlpha = lowStimulus ? 0.55 : 0.92;
      slot.outerMatA.opacity = baseAlpha;
      slot.innerMatA.opacity = lowStimulus ? 0.68 : 0.98;
      slot.outerMatB.opacity = baseAlpha;
      slot.innerMatB.opacity = lowStimulus ? 0.68 : 0.96;
      slot.sweepMat.opacity = lowStimulus ? 0.48 : 0.82;
      slot.coreMat.opacity = lowStimulus ? 0.58 : 0.95;
      slot.groundRingMat.opacity = lowStimulus ? 0.52 : 0.88;
    },

    spawnDashAfterimageRing(
      x: number,
      y: number,
      z: number,
      yaw: number,
      radiusM: number,
      colorKind: 'cyan' | 'white' | 'orange',
    ): void {
      if (disposed || !isActive) return;
      const idx = trailRingCursor;
      trailRingCursor = (trailRingCursor + 1) % MAX_TRAIL_RINGS;
      const slot = trailRingSlots[idx];
      if (!slot.active) {
        activeTrailRingCount += 1;
      }
      slot.active = true;
      slot.age = 0;
      slot.life = lowStimulus ? 0.22 : 0.30;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.yaw = yaw;
      slot.startR = Math.max(0.25, radiusM * 0.65);
      slot.endR = Math.max(0.55, radiusM * 1.45);
      slot.isHorizontal = false;
      slot.colorKind = colorKind;
    },

    spawnDelayedSlashBurst(
      x: number,
      y: number,
      z: number,
      radiusM: number,
    ): void {
      if (disposed || !isActive) return;
      const idx = trailRingCursor;
      trailRingCursor = (trailRingCursor + 1) % MAX_TRAIL_RINGS;
      const slot = trailRingSlots[idx];
      if (!slot.active) {
        activeTrailRingCount += 1;
      }
      slot.active = true;
      slot.age = 0;
      slot.life = lowStimulus ? 0.26 : 0.38;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.yaw = 0;
      slot.startR = Math.max(0.6, radiusM * 0.28);
      slot.endR = Math.max(1.8, radiusM * 1.25);
      slot.isHorizontal = true;
      slot.colorKind = 'white';
      handle.spawnHitSparks(x, y + 0.4, z, 'electric', lowStimulus ? 6 : 16);
    },

    spawnAtlasChargeOrb(
      x: number,
      y: number,
      z: number,
      durationSec: number,
    ): void {
      if (disposed || !isActive) return;
      atlasChargeActive = true;
      atlasChargeAge = 0;
      atlasChargeDuration = Math.max(0.06, durationSec);
      atlasChargeGroup.visible = true;
      atlasChargeGroup.position.set(x, y + 1.15, z);
      atlasChargeGroup.scale.set(0.4, 0.4, 0.4);
      atlasChargeCoreMat.opacity = lowStimulus ? 0.65 : 0.96;
      atlasChargeRingMat.opacity = lowStimulus ? 0.58 : 0.92;
    },

    spawnAtlasBusterBeam(
      x: number,
      y: number,
      z: number,
      dirX: number,
      dirZ: number,
      lengthM: number,
    ): void {
      if (disposed || !isActive) return;
      atlasChargeActive = false;
      atlasChargeGroup.visible = false;
      const idx = laserBeamCursor;
      laserBeamCursor = (laserBeamCursor + 1) % MAX_LASER_BEAMS;
      const slot = laserBeamSlots[idx];
      if (!slot.active) {
        activeLaserBeamCount += 1;
      }
      const len = Math.hypot(dirX, dirZ);
      const nx = len > 1e-4 ? dirX / len : 0;
      const nz = len > 1e-4 ? dirZ / len : 1;
      const beamYaw = Math.atan2(nx, nz);

      slot.active = true;
      slot.age = 0;
      slot.life = lowStimulus ? 0.52 : 0.65;
      slot.lengthM = Math.max(6.0, lengthM);
      slot.group.visible = true;
      slot.group.position.set(x, y + 1.15, z);
      slot.group.rotation.set(0, beamYaw, 0);
      slot.group.scale.set(0.85, 0.85, slot.lengthM);
      slot.outerMat.opacity = lowStimulus ? 0.36 : 0.62;
      slot.midMat.opacity = lowStimulus ? 0.58 : 0.86;
      slot.coreMat.opacity = lowStimulus ? 0.74 : 0.99;
      slot.muzzleMat.opacity = lowStimulus ? 0.56 : 0.94;
    },

    syncBossLaserBeam(state: VrBossLaserRenderState | null): void {
      if (disposed || !isActive || !state || !state.active) {
        bossLaserGroup.visible = false;
        bossLaserImpactMesh.visible = false;
        return;
      }
      const dx = state.endX - state.startX;
      const dy = state.endY - state.startY;
      const dz = state.endZ - state.startZ;
      const len = Math.hypot(dx, dy, dz);
      if (!Number.isFinite(len) || len < 0.2) {
        bossLaserGroup.visible = false;
        bossLaserImpactMesh.visible = false;
        return;
      }
      alignQuatToDirZ(dx / len, dy / len, dz / len);
      const pulse = lowStimulus
        ? 1.0 + 0.06 * Math.sin(elapsedTime * 24.0)
        : 1.0 + 0.14 * Math.sin(elapsedTime * 38.0);

      bossLaserGroup.visible = true;
      bossLaserGroup.position.set(state.startX, state.startY, state.startZ);
      bossLaserGroup.quaternion.copy(scratchQuat);
      bossLaserGroup.scale.set(pulse, pulse, len);
      bossLaserOuterMat.opacity = lowStimulus ? 0.52 : 0.78;
      bossLaserCoreMat.opacity = lowStimulus ? 0.78 : 0.96;

      if (state.impactOnFloor) {
        bossLaserImpactMesh.visible = true;
        bossLaserImpactMesh.position.set(state.endX, state.endY + 0.052, state.endZ);
        const rScale = 0.85 + 0.25 * Math.sin(elapsedTime * 28.0);
        bossLaserImpactMesh.scale.set(rScale, 1, rScale);
        bossLaserImpactMesh.rotation.y = elapsedTime * 5.2;
        bossLaserImpactMat.opacity = lowStimulus ? 0.58 : 0.9;
        if (bossLaserSparkTimer <= 0) {
          bossLaserSparkTimer = lowStimulus ? 0.09 : 0.045;
          handle.spawnHitSparks(
            state.endX,
            state.endY + 0.12,
            state.endZ,
            'orange',
            lowStimulus ? 2 : 5,
          );
        }
      } else {
        bossLaserImpactMesh.visible = false;
      }
    },

    syncBossMissiles(items: readonly VrBossMissileRenderItem[]): void {
      if (disposed) return;
      const count = Math.min(items.length, MAX_BOSS_MISSILES);
      for (let i = 0; i < count; i += 1) {
        const it = items[i];
        const sc = Number.isFinite(it.scale) && it.scale > 0 ? it.scale : 1.0;
        alignQuatToDirZ(it.dirX, it.dirY, it.dirZ);
        scratchPos.set(it.x, it.y, it.z);
        scratchScale.set(sc, sc, sc);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        bossMissileBodyInst.setMatrixAt(i, scratchMatrix);

        const flareScale = sc * (0.85 + 0.25 * Math.sin(elapsedTime * 34 + i));
        scratchScale.set(flareScale, flareScale, flareScale);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        bossMissileFlareInst.setMatrixAt(i, scratchMatrix);
      }
      if (count < prevBossMissileCount) {
        for (let i = count; i < prevBossMissileCount; i += 1) {
          bossMissileBodyInst.setMatrixAt(i, zeroMatrix);
          bossMissileFlareInst.setMatrixAt(i, zeroMatrix);
        }
      }
      if (count > 0 || prevBossMissileCount > 0) {
        bossMissileBodyInst.instanceMatrix.needsUpdate = true;
        bossMissileFlareInst.instanceMatrix.needsUpdate = true;
      }
      prevBossMissileCount = count;
    },

    syncSniperLasers(items: readonly VrSniperLaserRenderItem[]): void {
      if (disposed || !isActive) {
        for (let i = 0; i < MAX_SNIPER_LASERS; i += 1) {
          sniperLaserSlots[i].group.visible = false;
          sniperLaserSlots[i].sparkMesh.visible = false;
        }
        return;
      }
      const count = Math.min(items.length, MAX_SNIPER_LASERS);
      for (let i = 0; i < MAX_SNIPER_LASERS; i += 1) {
        const slot = sniperLaserSlots[i];
        if (i >= count) {
          slot.group.visible = false;
          slot.sparkMesh.visible = false;
          continue;
        }
        const it = items[i];
        const dx = it.endX - it.startX;
        const dy = it.endY - it.startY;
        const dz = it.endZ - it.startZ;
        const len = Math.hypot(dx, dy, dz);
        if (!Number.isFinite(len) || len < 0.08) {
          slot.group.visible = false;
          slot.sparkMesh.visible = false;
          continue;
        }
        alignQuatToDirZ(dx / len, dy / len, dz / len);
        slot.group.visible = true;
        slot.group.position.set(it.startX, it.startY, it.startZ);
        slot.group.quaternion.copy(scratchQuat);

        const strobe = 0.5 + 0.5 * Math.sin(elapsedTime * 34.0 + i * 1.7);
        const thickness = it.isInReversalWindow
          ? 1.55 + strobe * 0.75
          : 0.92 + it.progress01 * 0.48;
        slot.group.scale.set(thickness, thickness, len);

        if (it.isInReversalWindow) {
          const flashHex = it.isInPerfectWindow && strobe > 0.45 ? 0x38f6ff : 0xfde047;
          slot.coreMat.color.setHex(flashHex);
          slot.glowMat.color.setHex(0x38f6ff);
          slot.coreMat.opacity = lowStimulus ? 0.8 : 0.98;
          slot.glowMat.opacity = lowStimulus ? 0.45 : 0.72;
        } else {
          slot.coreMat.color.setHex(0xff2a5a);
          slot.glowMat.color.setHex(0xc026d3);
          slot.coreMat.opacity = lowStimulus ? 0.65 : 0.92;
          slot.glowMat.opacity = lowStimulus ? 0.25 : 0.44;
        }

        if (it.blockedByMonolith) {
          const nx = Number.isFinite(it.normalX) ? it.normalX : 0;
          const nz = Number.isFinite(it.normalZ) ? it.normalZ : 1;
          const nLen = Math.hypot(nx, nz) || 1;
          const unx = nx / nLen;
          const unz = nz / nLen;
          alignQuatToDirZ(unx, 0, unz);
          slot.sparkMesh.visible = true;
          slot.sparkMesh.position.set(
            it.endX + unx * 0.04,
            it.endY,
            it.endZ + unz * 0.04,
          );
          slot.sparkMesh.quaternion.copy(scratchQuat);
          const sScale = 0.85 + 0.4 * strobe;
          slot.sparkMesh.scale.set(sScale, sScale, 1);
          slot.sparkMat.color.setHex(it.isInReversalWindow ? 0xfde047 : 0xff2a5a);
          slot.sparkMat.opacity = lowStimulus ? 0.6 : 0.92;
          if (sniperSparkFxTimer <= 0) {
            sniperSparkFxTimer = lowStimulus ? 0.14 : 0.08;
            handle.spawnHitSparks(
              it.endX + unx * 0.05,
              it.endY,
              it.endZ + unz * 0.05,
              'orange',
              lowStimulus ? 2 : 3,
            );
          }
        } else {
          slot.sparkMesh.visible = false;
        }
      }
    },

    syncDataRelays(
      relays: readonly VrDataRelayRenderItem[],
      links: readonly VrRelayLinkRenderItem[],
    ): void {
      if (disposed || !isActive) {
        if (prevRelayCount > 0 || prevRelayLinkCount > 0) {
          for (let i = 0; i < MAX_DATA_RELAYS; i += 1) {
            relayPillarInst.setMatrixAt(i, zeroMatrix);
            relayCrystalInst.setMatrixAt(i, zeroMatrix);
            relayRingInst.setMatrixAt(i, zeroMatrix);
            cachedRelayPos[i].alive = false;
          }
          relayPillarInst.instanceMatrix.needsUpdate = true;
          relayCrystalInst.instanceMatrix.needsUpdate = true;
          relayRingInst.instanceMatrix.needsUpdate = true;
          for (let i = 0; i < MAX_RELAY_LINKS; i += 1) {
            relayLinkInst.setMatrixAt(i, zeroMatrix);
          }
          relayLinkInst.instanceMatrix.needsUpdate = true;
          prevRelayCount = 0;
          prevRelayLinkCount = 0;
        }
        return;
      }

      const rCount = Math.min(relays.length, MAX_DATA_RELAYS);
      let aliveIdx = 0;
      for (let i = 0; i < rCount; i += 1) {
        const r = relays[i];
        cachedRelayPos[i].x = r.x;
        cachedRelayPos[i].y = r.y;
        cachedRelayPos[i].z = r.z;
        cachedRelayPos[i].hp01 = r.hp01;
        cachedRelayPos[i].alive = r.alive;
        cachedRelayPos[i].hitFlash01 = r.hitFlash01;

        if (!r.alive) {
          relayPillarInst.setMatrixAt(i, zeroMatrix);
          relayCrystalInst.setMatrixAt(i, zeroMatrix);
          relayRingInst.setMatrixAt(i, zeroMatrix);
          continue;
        }

        scratchQuat.identity();
        scratchPos.set(r.x, r.y, r.z);
        const hScale = 0.85 + 0.15 * Math.max(0, Math.min(1, r.hp01));
        scratchScale.set(1, hScale, 1);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        relayPillarInst.setMatrixAt(i, scratchMatrix);
        scratchRelayColor
          .copy(relayColorBase)
          .lerp(relayColorFlash, Math.max(0, Math.min(1, r.hitFlash01)));
        relayPillarInst.setColorAt(i, scratchRelayColor);

        const bobY = r.y + 2.75 + Math.sin(elapsedTime * 3.4 + i * 2.1) * 0.16;
        scratchPos.set(r.x, bobY, r.z);
        scratchEuler.set(elapsedTime * 1.1, elapsedTime * 2.2 + i, 0);
        scratchQuat.setFromEuler(scratchEuler);
        const cScale = 0.92 + Math.sin(elapsedTime * 6.0 + i) * 0.08 + r.hitFlash01 * 0.25;
        scratchScale.set(cScale, cScale, cScale);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        relayCrystalInst.setMatrixAt(i, scratchMatrix);
        scratchRelayColor
          .copy(relayCrystalLow)
          .lerp(relayCrystalBase, Math.max(0, Math.min(1, r.hp01)));
        scratchRelayColor.lerp(
          relayColorFlash,
          Math.max(0, Math.min(1, r.hitFlash01)),
        );
        relayCrystalInst.setColorAt(i, scratchRelayColor);

        scratchQuat.identity();
        scratchPos.set(r.x, r.y + 0.05, r.z);
        const ringPulse = 0.95 + 0.12 * Math.sin(elapsedTime * 4.5 + i);
        scratchScale.set(ringPulse, 1, ringPulse);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        relayRingInst.setMatrixAt(i, scratchMatrix);
        aliveIdx += 1;
      }
      for (let i = rCount; i < MAX_DATA_RELAYS; i += 1) {
        relayPillarInst.setMatrixAt(i, zeroMatrix);
        relayCrystalInst.setMatrixAt(i, zeroMatrix);
        relayRingInst.setMatrixAt(i, zeroMatrix);
        cachedRelayPos[i].alive = false;
      }
      relayPillarInst.instanceMatrix.needsUpdate = true;
      relayCrystalInst.instanceMatrix.needsUpdate = true;
      relayRingInst.instanceMatrix.needsUpdate = true;
      if (relayPillarInst.instanceColor) {
        relayPillarInst.instanceColor.needsUpdate = true;
      }
      if (relayCrystalInst.instanceColor) {
        relayCrystalInst.instanceColor.needsUpdate = true;
      }
      prevRelayCount = aliveIdx;

      const lCount = Math.min(links.length, MAX_RELAY_LINKS);
      for (let i = 0; i < lCount; i += 1) {
        const lk = links[i];
        const dx = lk.endX - lk.startX;
        const dy = lk.endY - lk.startY;
        const dz = lk.endZ - lk.startZ;
        const len = Math.hypot(dx, dy, dz);
        if (!Number.isFinite(len) || len < 0.1) {
          relayLinkInst.setMatrixAt(i, zeroMatrix);
          continue;
        }
        alignQuatToDirZ(dx / len, dy / len, dz / len);
        scratchPos.set(lk.startX, lk.startY, lk.startZ);
        const beamW = 0.9 + 0.35 * Math.sin(elapsedTime * 16.0 + i * 1.1);
        scratchScale.set(beamW, beamW, len);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        relayLinkInst.setMatrixAt(i, scratchMatrix);
      }
      for (let i = lCount; i < prevRelayLinkCount; i += 1) {
        relayLinkInst.setMatrixAt(i, zeroMatrix);
      }
      if (lCount > 0 || prevRelayLinkCount > 0) {
        relayLinkInst.instanceMatrix.needsUpdate = true;
      }
      prevRelayLinkCount = lCount;
    },

    spawnBossArmorBreakEffect(x: number, y: number, z: number): void {
      if (disposed || !isActive) return;
      // シアン＆金の大破砕リング 3 重展開＋大量のシアン／ゴールド破砕スパーク
      spawnBossWaveRingInternal(x, y + 0.08, z, 15.5, 0x38f6ff, 0.72, 0, 0);
      spawnBossWaveRingInternal(x, y + 1.9, z, 11.5, 0xfde047, 0.62, 0.36, 0.2);
      spawnBossWaveRingInternal(x, y + 2.1, z, 10.5, 0x67e8f9, 0.58, -0.34, -0.22);
      handle.spawnHitSparks(x, y + 2.2, z, 'electric', lowStimulus ? 10 : 24);
      handle.spawnHitSparks(x, y + 1.6, z, 'orange', lowStimulus ? 8 : 18);
    },

    spawnBossSlamShockwave(x: number, y: number, z: number, radiusM: number): void {
      if (disposed || !isActive) return;
      const safeR = Math.max(4.0, radiusM);
      spawnBossWaveRingInternal(x, y + 0.075, z, safeR * 1.04, 0xff451a, 0.65, 0, 0);
      spawnBossWaveRingInternal(x, y + 0.12, z, safeR * 0.78, 0xffb038, 0.52, 0, 0);
      handle.spawnHitSparks(x, y + 0.4, z, 'orange', lowStimulus ? 10 : 22);
      handle.spawnFootstepDust(x, y, z);
    },

    syncTelegraphs(items: readonly VrTelegraphRenderItem[]): void {
      if (disposed) return;

      let ringFillIdx = 0;
      let ringOuterIdx = 0;
      let ringFlashIdx = 0;
      let lineCorridorIdx = 0;
      let lineGaugeIdx = 0;
      let lineFlashIdx = 0;
      let enemyRingIdx = 0;
      let coneIdx = 0;
      let hasReversalWindow = false;

      const flashPulse = lowStimulus
        ? 1.0 + 0.014 * Math.sin(elapsedTime * 22.0)
        : 1.0 + 0.032 * Math.sin(elapsedTime * 36.0);

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const progress = Math.max(0.0, Math.min(1.0, item.progress01));
        const inReversal = item.isInReversalWindow;
        const inPerfect = item.isInPerfectWindow === true;
        const isHeavy = item.strength === 'heavy';
        if (inReversal) {
          hasReversalWindow = true;
        }

        // 敵周囲の収束リング（外枠リング＋内リングが外枠へ向かって収束、受付突入で赤→金/シアン閃光切替）
        if (
          enemyRingIdx < MAX_ENEMY_TELEGRAPH_RINGS &&
          typeof item.enemyX === 'number' &&
          typeof item.enemyY === 'number' &&
          typeof item.enemyZ === 'number'
        ) {
          const baseR =
            typeof item.enemyRingRadiusM === 'number' && item.enemyRingRadiusM > 0.2
              ? item.enemyRingRadiusM
              : isHeavy
                ? 1.75
                : 1.05;
          const outerR = inReversal ? baseR * flashPulse : baseR;
          const innerR = Math.max(0.18, baseR * (0.22 + 0.78 * progress));

          scratchEuler.set(0.28, elapsedTime * (inReversal ? 2.8 : 1.1), 0, 'YXZ');
          scratchQuat.setFromEuler(scratchEuler);
          scratchPos.set(item.enemyX, item.enemyY, item.enemyZ);

          scratchScale.set(outerR, 1, outerR);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          enemyRingOuterInst.setMatrixAt(enemyRingIdx, scratchMatrix);
          enemyRingOuterInst.setColorAt(
            enemyRingIdx,
            inReversal
              ? inPerfect
                ? COL_REVERSAL_GOLD
                : COL_REVERSAL_CYAN
              : COL_WARN_RED,
          );

          scratchScale.set(innerR, 1, innerR);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          enemyRingInnerInst.setMatrixAt(enemyRingIdx, scratchMatrix);
          enemyRingInnerInst.setColorAt(
            enemyRingIdx,
            inReversal
              ? inPerfect
                ? COL_REVERSAL_CYAN
                : COL_REVERSAL_GOLD
              : COL_WARN_RED_LIGHT,
          );
          enemyRingIdx += 1;
        }

        if (item.shape === 'ring') {
          if (ringFillIdx >= MAX_RING_TELEGRAPHS) continue;
          const r = Math.max(0.2, item.radiusM);
          const outerScale = inReversal ? r * flashPulse : r;

          // ① 内側警告エリア塗りつぶし（予兆：赤 / 反転ウィンドウ：金＆シアン）
          scratchQuat.identity();
          scratchPos.set(
            item.originX,
            item.originY + TELEGRAPH_Y_RING_FILL,
            item.originZ,
          );
          scratchScale.set(r, 1, r);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          ringFillInst.setMatrixAt(ringFillIdx, scratchMatrix);
          ringFillInst.setColorAt(
            ringFillIdx,
            inReversal
              ? COL_REVERSAL_FILL
              : isHeavy
                ? COL_WARN_RED_DEEP
                : COL_WARN_RED,
          );

          // ② 外周到達予定警告リング（反転ウィンドウ突入で赤 → 鮮やかな金／シアンへ閃光切替）
          scratchPos.set(
            item.originX,
            item.originY + TELEGRAPH_Y_RING_OUTER,
            item.originZ,
          );
          scratchScale.set(outerScale, 1, outerScale);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          ringOuterInst.setMatrixAt(ringOuterIdx, scratchMatrix);
          ringOuterInst.setColorAt(
            ringOuterIdx,
            inReversal
              ? COL_REVERSAL_GOLD
              : isHeavy
                ? COL_WARN_HEAVY_OUTER
                : COL_WARN_RED,
          );
          ringOuterIdx += 1;

          // heavy 時は二重太リング＋高コントラスト外縁
          if (isHeavy && ringOuterIdx < MAX_RING_OUTER_INSTANCES) {
            const heavyOuterR = outerScale * 1.08;
            scratchPos.set(
              item.originX,
              item.originY + TELEGRAPH_Y_RING_OUTER + 0.001,
              item.originZ,
            );
            scratchScale.set(heavyOuterR, 1, heavyOuterR);
            scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
            ringOuterInst.setMatrixAt(ringOuterIdx, scratchMatrix);
            ringOuterInst.setColorAt(
              ringOuterIdx,
              inReversal ? COL_REVERSAL_CYAN : COL_WARN_RED_LIGHT,
            );
            ringOuterIdx += 1;
          }

          // ③ 内側から外周へ progress01 (0..1) で広がる収束タイミングリング
          const convR = Math.max(0.08, r * Math.max(0.06, progress));
          scratchPos.set(
            item.originX,
            item.originY + TELEGRAPH_Y_RING_CONVERGE,
            item.originZ,
          );
          scratchScale.set(convR, 1, convR);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          ringConvergeInst.setMatrixAt(ringFillIdx, scratchMatrix);
          ringConvergeInst.setColorAt(
            ringFillIdx,
            inReversal
              ? inPerfect
                ? COL_REVERSAL_GOLD
                : COL_REVERSAL_CYAN
              : COL_WARN_RED_LIGHT,
          );

          // ④ 反転ウィンドウ瞬間の金／シアンエッジ強調フラッシュ
          if (inReversal && ringFlashIdx < MAX_RING_TELEGRAPHS) {
            const flashR = r * (isHeavy ? 1.07 : 1.03) * flashPulse;
            scratchPos.set(
              item.originX,
              item.originY + TELEGRAPH_Y_REVERSAL_FLASH,
              item.originZ,
            );
            scratchScale.set(flashR, 1, flashR);
            scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
            ringFlashInst.setMatrixAt(ringFlashIdx, scratchMatrix);
            ringFlashInst.setColorAt(
              ringFlashIdx,
              inPerfect ? COL_REVERSAL_GOLD : COL_REVERSAL_CYAN,
            );
            ringFlashIdx += 1;
          }

          ringFillIdx += 1;
        } else if (item.shape === 'line') {
          // 直線ライン／照準コリドー
          if (lineGaugeIdx >= MAX_LINE_TELEGRAPHS) continue;
          const halfW = Math.max(0.2, item.radiusM);
          const fullW = halfW * 2.0;
          const len = Math.max(0.5, item.lengthM);

          let dx = item.dirX;
          let dz = item.dirZ;
          const dLen = Math.hypot(dx, dz);
          if (dLen > 1e-5) {
            dx /= dLen;
            dz /= dLen;
          } else {
            dx = 0;
            dz = 1;
          }

          const yaw = Math.atan2(dx, dz);
          scratchQuat.setFromAxisAngle(AXIS_Y, yaw);
          const midX = item.originX + dx * (len * 0.5);
          const midZ = item.originZ + dz * (len * 0.5);

          // ① 警告コリドー枠（予兆：赤 / 反転ウィンドウ：金＆シアン）
          const corridorW = inReversal ? fullW * flashPulse : fullW;
          scratchPos.set(
            midX,
            item.originY + TELEGRAPH_Y_LINE_CORRIDOR,
            midZ,
          );
          scratchScale.set(corridorW, 1, len);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          lineCorridorInst.setMatrixAt(lineCorridorIdx, scratchMatrix);
          lineCorridorInst.setColorAt(
            lineCorridorIdx,
            inReversal
              ? COL_REVERSAL_GOLD
              : isHeavy
                ? COL_WARN_HEAVY_OUTER
                : COL_WARN_RED,
          );
          lineCorridorIdx += 1;

          // heavy 時は二重幅広強調ガード枠
          if (isHeavy && lineCorridorIdx < MAX_LINE_CORRIDOR_INSTANCES) {
            scratchPos.set(
              midX,
              item.originY + TELEGRAPH_Y_LINE_CORRIDOR + 0.001,
              midZ,
            );
            scratchScale.set(corridorW * 1.14, 1, len + 0.16);
            scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
            lineCorridorInst.setMatrixAt(lineCorridorIdx, scratchMatrix);
            lineCorridorInst.setColorAt(
              lineCorridorIdx,
              inReversal ? COL_REVERSAL_CYAN : COL_WARN_RED_LIGHT,
            );
            lineCorridorIdx += 1;
          }

          // ② 内側を進行する収束ゲージ帯（progress01 で origin -> 先端へ伸長）
          const gaugeLen = Math.max(0.14, len * Math.max(0.04, progress));
          const gaugeMidX = item.originX + dx * (gaugeLen * 0.5);
          const gaugeMidZ = item.originZ + dz * (gaugeLen * 0.5);
          scratchPos.set(
            gaugeMidX,
            item.originY + TELEGRAPH_Y_LINE_GAUGE,
            gaugeMidZ,
          );
          scratchScale.set(fullW * 0.88, 1, gaugeLen);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          lineGaugeInst.setMatrixAt(lineGaugeIdx, scratchMatrix);
          lineGaugeInst.setColorAt(
            lineGaugeIdx,
            inReversal
              ? inPerfect
                ? COL_REVERSAL_GOLD
                : COL_REVERSAL_CYAN
              : COL_WARN_RED_LIGHT,
          );

          // ③ 反転ウィンドウ瞬間の金／シアンエッジフラッシュ
          if (inReversal && lineFlashIdx < MAX_LINE_TELEGRAPHS) {
            scratchPos.set(
              midX,
              item.originY + TELEGRAPH_Y_REVERSAL_FLASH,
              midZ,
            );
            scratchScale.set(fullW * 1.1 * flashPulse, 1, len + 0.12);
            scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
            lineFlashInst.setMatrixAt(lineFlashIdx, scratchMatrix);
            lineFlashInst.setColorAt(
              lineFlashIdx,
              inPerfect ? COL_REVERSAL_GOLD : COL_REVERSAL_CYAN,
            );
            lineFlashIdx += 1;
          }

          lineGaugeIdx += 1;
        } else if (item.shape === 'cone') {
          if (coneIdx >= MAX_CONE_TELEGRAPHS) continue;
          const slot = bossConeSlots[coneIdx];
          const rangeM = Math.max(2.0, item.lengthM);
          const dirLen = Math.hypot(item.dirX, item.dirZ);
          const nx = dirLen > 1e-4 ? item.dirX / dirLen : 0;
          const nz = dirLen > 1e-4 ? item.dirZ / dirLen : 1;
          const coneYaw = Math.atan2(nx, nz);

          slot.group.visible = true;
          slot.group.position.set(
            item.originX,
            item.originY + TELEGRAPH_Y_RING_FILL,
            item.originZ,
          );
          slot.group.rotation.set(0, coneYaw, 0);
          slot.group.scale.set(rangeM, 1, rangeM);

          const progScale = Math.max(0.08, progress);
          slot.progressMesh.scale.set(progScale, 1, progScale);

          if (inReversal) {
            slot.fillMat.color.copy(inPerfect ? COL_REVERSAL_GOLD : COL_REVERSAL_CYAN);
            slot.fillMat.opacity = lowStimulus ? 0.24 : 0.36;
            slot.progressMat.color.copy(
              inPerfect ? COL_REVERSAL_WHITE_CYAN : COL_REVERSAL_GOLD,
            );
            slot.progressMat.opacity = lowStimulus ? 0.38 : 0.56;
            slot.borderMat.color.copy(inPerfect ? COL_REVERSAL_GOLD : COL_REVERSAL_CYAN);
            slot.borderMat.opacity = lowStimulus ? 0.78 : 0.98;
          } else {
            slot.fillMat.color.copy(COL_WARN_RED_DEEP);
            slot.fillMat.opacity = lowStimulus ? 0.16 : 0.26;
            slot.progressMat.color.copy(COL_WARN_RED_LIGHT);
            slot.progressMat.opacity = lowStimulus ? 0.24 : 0.38;
            slot.borderMat.color.copy(COL_WARN_RED);
            slot.borderMat.opacity = lowStimulus ? 0.68 : 0.9;
          }
          coneIdx += 1;
        }
      }

      for (let i = coneIdx; i < MAX_CONE_TELEGRAPHS; i += 1) {
        bossConeSlots[i].group.visible = false;
      }

      // 未使用スロットをスケール 0 へ退避
      for (let i = ringFillIdx; i < prevRingFillCount; i += 1) {
        ringFillInst.setMatrixAt(i, zeroMatrix);
        ringConvergeInst.setMatrixAt(i, zeroMatrix);
      }
      for (let i = ringOuterIdx; i < prevRingOuterCount; i += 1) {
        ringOuterInst.setMatrixAt(i, zeroMatrix);
      }
      for (let i = ringFlashIdx; i < prevRingFlashCount; i += 1) {
        ringFlashInst.setMatrixAt(i, zeroMatrix);
      }
      for (let i = lineCorridorIdx; i < prevLineCorridorCount; i += 1) {
        lineCorridorInst.setMatrixAt(i, zeroMatrix);
      }
      for (let i = lineGaugeIdx; i < prevLineGaugeCount; i += 1) {
        lineGaugeInst.setMatrixAt(i, zeroMatrix);
      }
      for (let i = lineFlashIdx; i < prevLineFlashCount; i += 1) {
        lineFlashInst.setMatrixAt(i, zeroMatrix);
      }
      for (let i = enemyRingIdx; i < prevEnemyRingCount; i += 1) {
        enemyRingOuterInst.setMatrixAt(i, zeroMatrix);
        enemyRingInnerInst.setMatrixAt(i, zeroMatrix);
      }

      if (ringFillIdx > 0 || prevRingFillCount > 0) {
        ringFillInst.instanceMatrix.needsUpdate = true;
        if (ringFillInst.instanceColor) ringFillInst.instanceColor.needsUpdate = true;
        ringConvergeInst.instanceMatrix.needsUpdate = true;
        if (ringConvergeInst.instanceColor) {
          ringConvergeInst.instanceColor.needsUpdate = true;
        }
      }
      if (ringOuterIdx > 0 || prevRingOuterCount > 0) {
        ringOuterInst.instanceMatrix.needsUpdate = true;
        if (ringOuterInst.instanceColor) ringOuterInst.instanceColor.needsUpdate = true;
      }
      if (ringFlashIdx > 0 || prevRingFlashCount > 0) {
        ringFlashInst.instanceMatrix.needsUpdate = true;
        if (ringFlashInst.instanceColor) ringFlashInst.instanceColor.needsUpdate = true;
      }
      if (lineCorridorIdx > 0 || prevLineCorridorCount > 0) {
        lineCorridorInst.instanceMatrix.needsUpdate = true;
        if (lineCorridorInst.instanceColor) {
          lineCorridorInst.instanceColor.needsUpdate = true;
        }
      }
      if (lineGaugeIdx > 0 || prevLineGaugeCount > 0) {
        lineGaugeInst.instanceMatrix.needsUpdate = true;
        if (lineGaugeInst.instanceColor) lineGaugeInst.instanceColor.needsUpdate = true;
      }
      if (lineFlashIdx > 0 || prevLineFlashCount > 0) {
        lineFlashInst.instanceMatrix.needsUpdate = true;
        if (lineFlashInst.instanceColor) lineFlashInst.instanceColor.needsUpdate = true;
      }
      if (enemyRingIdx > 0 || prevEnemyRingCount > 0) {
        enemyRingOuterInst.instanceMatrix.needsUpdate = true;
        enemyRingInnerInst.instanceMatrix.needsUpdate = true;
        if (enemyRingOuterInst.instanceColor) {
          enemyRingOuterInst.instanceColor.needsUpdate = true;
        }
        if (enemyRingInnerInst.instanceColor) {
          enemyRingInnerInst.instanceColor.needsUpdate = true;
        }
      }

      prevRingFillCount = ringFillIdx;
      prevRingOuterCount = ringOuterIdx;
      prevRingFlashCount = ringFlashIdx;
      prevLineCorridorCount = lineCorridorIdx;
      prevLineGaugeCount = lineGaugeIdx;
      prevLineFlashCount = lineFlashIdx;
      prevEnemyRingCount = enemyRingIdx;
      anyTelegraphInReversal = hasReversalWindow;
    },

    spawnHitSparks(
      x: number,
      y: number,
      z: number,
      colorKind: 'cyan' | 'orange' | 'electric',
      count?: number,
    ): void {
      spawnHitSparksImpl(x, y, z, colorKind, count ?? 10);
    },

    spawnReversalBurst(params: {
      playerX: number;
      playerY: number;
      playerZ: number;
      sourceX: number;
      sourceY: number;
      sourceZ: number;
      heavy?: boolean;
    }): void {
      if (disposed || !isActive) return;
      const isHeavy = params.heavy === true;

      // ① プレイヤー足元＋腰高さの鮮やかなシアン二重衝撃リング
      for (let layer = 0; layer < 2; layer += 1) {
        const idx = reversalRingCursor;
        reversalRingCursor = (reversalRingCursor + 1) % MAX_REVERSAL_RINGS;
        const slot = reversalRingSlots[idx];
        if (!slot.active) {
          activeReversalRingCount += 1;
        }
        slot.active = true;
        slot.age = 0;
        slot.life = isHeavy ? 0.58 : 0.46;
        slot.x = params.playerX;
        slot.y = params.playerY + (layer === 0 ? 0.065 : 0.92);
        slot.z = params.playerZ;
        slot.startRadius = layer === 0 ? 0.45 : 0.35;
        slot.endRadius =
          layer === 0
            ? isHeavy
              ? 6.0
              : 4.5
            : isHeavy
              ? 4.0
              : 3.1;
        slot.tiltX = layer === 0 ? 0 : (nextRand() - 0.5) * 0.24;
        slot.tiltZ = layer === 0 ? 0 : (nextRand() - 0.5) * 0.24;
        slot.spinSpeed = layer === 0 ? 2.6 : -4.2;
        slot.yaw = nextRand() * Math.PI * 2;

        reversalRingInst.setColorAt(
          idx,
          layer === 0 ? COL_REVERSAL_CYAN : COL_REVERSAL_WHITE_CYAN,
        );
      }
      if (reversalRingInst.instanceColor) {
        reversalRingInst.instanceColor.needsUpdate = true;
      }

      // ② プレイヤー胸元チャージフラッシュ
      chestFlashSlot.active = true;
      chestFlashSlot.age = 0;
      chestFlashSlot.life = isHeavy ? 0.34 : 0.26;
      chestFlashSlot.heavy = isHeavy;
      chestFlashMesh.visible = true;
      chestFlashMesh.position.set(
        params.playerX,
        params.playerY + 1.05,
        params.playerZ,
      );

      // ③ 敵からプレイヤー胸元へ弧を描いて吸い込まれるシアンエネルギー球 3 発（プール済み SphereGeometry）
      const orbCount = 3;

      const srcDx = params.sourceX - params.playerX;
      const srcDz = params.sourceZ - params.playerZ;
      const dist = Math.hypot(srcDx, srcDz);
      const perpX = dist > 1e-3 ? -srcDz / dist : 1;
      const perpZ = dist > 1e-3 ? srcDx / dist : 0;

      for (let i = 0; i < orbCount; i += 1) {
        const idx = reversalOrbCursor;
        reversalOrbCursor = (reversalOrbCursor + 1) % MAX_REVERSAL_ORBS;
        const orb = reversalOrbSlots[idx];
        if (!orb.active) {
          activeReversalOrbCount += 1;
        }
        orb.active = true;
        orb.age = 0;
        orb.delay = i * 0.036;
        orb.life = 0.34 + i * 0.03;

        // 敵位置から左右・上方に展開し、弧を描いてプレイヤーへ収束
        const lateralSign = i === 0 ? -1 : i === 1 ? 0 : 1;
        const spreadR = i === 1 ? 0.25 : 0.65;
        orb.startX = params.sourceX + perpX * lateralSign * spreadR;
        orb.startY = Math.max(params.playerY + 0.65, params.sourceY + 0.85 + (i === 1 ? 0.35 : 0));
        orb.startZ = params.sourceZ + perpZ * lateralSign * spreadR;

        const lateralArc = lateralSign * (1.7 + (isHeavy ? 0.45 : 0));
        const verticalArc = i === 1 ? 2.1 : 1.35;
        orb.ctrlOffsetX = perpX * lateralArc;
        orb.ctrlOffsetY = verticalArc;
        orb.ctrlOffsetZ = perpZ * lateralArc;
        orb.baseScale = isHeavy ? 1.28 : 1.08;
      }

      // ④ 爽快な電撃シアンマイクロスパークをプレイヤー周囲へ
      spawnHitSparksImpl(
        params.playerX,
        params.playerY + 0.95,
        params.playerZ,
        'electric',
        isHeavy ? 14 : 9,
      );
    },

    spawnZeroNovaDome(
      x: number,
      y: number,
      z: number,
      maxRadiusM: number,
    ): void {
      if (disposed || !isActive) return;
      const idx = novaCursor;
      novaCursor = (novaCursor + 1) % MAX_NOVA_DOMES;
      const slot = novaSlots[idx];
      slot.active = true;
      slot.age = 0;
      slot.life = 0.88;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.maxRadiusM = Math.max(4.0, maxRadiusM);
      slot.group.position.set(x, y, z);
      slot.group.visible = true;
      slot.outerDome.scale.setScalar(0.6);
      slot.midDome.scale.setScalar(0.45);
      slot.innerDome.scale.setScalar(0.35);
      slot.floorRing.scale.set(0.6, 1, 0.6);
      slot.floorRingInner.scale.set(0.45, 1, 0.45);
      slot.energyPillar.scale.set(1.1, 1.0, 1.1);
      slot.energyPillar.visible = true;
      slot.eqTorus.scale.set(0.6, 1, 0.6);
      slot.eqTorus.position.y = 0.25;

      // 発動中心から放射状シアン放電スパーク
      spawnHitSparksImpl(x, y + 1.0, z, 'electric', 26);
    },

    spawnEnemyDefeatEffect(
      x: number,
      y: number,
      z: number,
      enemyKind: VrEnemyKind,
    ): void {
      if (disposed || !isActive) return;

      const isHeavyUnit = enemyKind === 'sentinel_02';
      const isHolo = enemyKind === 'hologram_target';
      const centerY = y + (isHeavyUnit ? 1.55 : isHolo ? 1.15 : 1.28);

      // ホログラム練習ターゲット（ファミリーモード）：明るく透明感のあるシアン分解演出を維持
      if (isHolo) {
        const ringCount = 2;
        const fragCount = lowStimulus ? 6 : 10;
        spawnHitSparksImpl(x, centerY, z, 'cyan', 10);

        for (let i = 0; i < ringCount; i += 1) {
          const idx = defeatRingCursor;
          defeatRingCursor = (defeatRingCursor + 1) % MAX_DEFEAT_RINGS;
          const slot = defeatRingSlots[idx];
          if (!slot.active) activeDefeatRingCount += 1;
          slot.active = true;
          slot.age = 0;
          slot.delay = i * 0.085;
          slot.life = 0.68;
          slot.x = x;
          slot.y = y + 0.25 + i * 0.32;
          slot.z = z;
          slot.startRadius = 0.28 + i * 0.14;
          slot.endRadius = 1.25 * (1.0 + i * 0.22);
          slot.riseSpeed = 1.4 + i * 0.55;
          slot.spinSpeed = (i % 2 === 0 ? 1 : -1) * (2.6 + i * 0.9);
          slot.yaw = nextRand() * Math.PI * 2;
          defeatRingInst.setColorAt(idx, i === 0 ? COL_HOLO_CYAN_B : COL_HOLO_CYAN_A);
        }
        if (defeatRingInst.instanceColor) defeatRingInst.instanceColor.needsUpdate = true;

        for (let i = 0; i < fragCount; i += 1) {
          const idx = defeatFragCursor;
          defeatFragCursor = (defeatFragCursor + 1) % MAX_DEFEAT_FRAGS;
          const f = defeatFragSlots[idx];
          if (!f.active) activeDefeatFragCount += 1;
          f.active = true;
          f.age = 0;
          f.delay = 0;
          f.life = 0.55 + nextRand() * 0.42;
          const ang = (Math.PI * 2 * i) / fragCount + (nextRand() - 0.5) * 0.4;
          const radialOffset = 0.18 + nextRand() * 0.35;
          f.x = x + Math.cos(ang) * radialOffset;
          f.y = y + 0.35 + nextRand() * 0.75;
          f.z = z + Math.sin(ang) * radialOffset;
          const outSpeed = 1.45 * (0.55 + nextRand() * 0.85);
          f.vx = Math.cos(ang) * outSpeed;
          f.vy = 1.6 + nextRand() * 1.9;
          f.vz = Math.sin(ang) * outSpeed;
          f.rotX = nextRand() * Math.PI * 2;
          f.rotY = nextRand() * Math.PI * 2;
          f.rotZ = nextRand() * Math.PI * 2;
          f.spinX = (nextRand() - 0.5) * 11.0;
          f.spinY = (nextRand() - 0.5) * 11.0;
          f.spinZ = (nextRand() - 0.5) * 11.0;
          f.baseScale = 0.95 * (0.65 + nextRand() * 0.65);
          f.gravity = 0;
          f.isHotDebris = false;
          scratchColor
            .copy(i % 3 === 0 ? COL_HOLO_CYAN_B : COL_HOLO_CYAN_A)
            .lerp(COL_HOLO_CYAN_DEEP, nextRand() * 0.35);
          defeatFragInst.setColorAt(idx, scratchColor);
        }
        if (defeatFragInst.instanceColor) defeatFragInst.instanceColor.needsUpdate = true;
        return;
      }

      // =====================================================================
      // 敵機撃破リアル多段大爆発シーケンス（ドローン／大型ウォーカー）:
      //  ① 中心の高輝度フラッシュ球（ウォーカーは二段大爆炎）
      //  ② 水平＆斜めの2重衝撃リング（ウォーカーは足元衝撃波も追加）
      //  ③ 回転しながら飛び散る赤熱装甲破片＆オレンジ/シアン火花メッシュ
      //  ④ 遅れて広がり薄れる黒煙パフ
      // =====================================================================

      // ① 高輝度中心フラッシュ球（赤熱フラッシュ直後 0.03s 遅れで炸裂）
      spawnExplosionFlashSlot(
        x,
        centerY,
        z,
        isHeavyUnit ? 0.55 : 0.32,
        isHeavyUnit ? 3.85 : 2.15,
        isHeavyUnit ? 0.42 : 0.28,
        0.03,
        false,
      );
      if (isHeavyUnit) {
        // ウォーカーは肩・胸部コアの二次爆炎も重ねて豪快に爆散
        spawnExplosionFlashSlot(
          x + (nextRand() - 0.5) * 0.85,
          centerY + 0.52,
          z + (nextRand() - 0.5) * 0.85,
          0.42,
          2.85,
          0.38,
          0.11,
          false,
        );
      }

      // ② 水平＆斜めの2重衝撃リング
      spawnBlastRingSlot({
        x,
        y: centerY,
        z,
        startRadius: isHeavyUnit ? 0.65 : 0.38,
        endRadius: isHeavyUnit ? 5.2 : 2.9,
        life: isHeavyUnit ? 0.52 : 0.38,
        delay: 0.035,
        tiltX: 0,
        tiltZ: 0,
        spinSpeed: 2.2,
        kind: 'fire',
      });
      spawnBlastRingSlot({
        x,
        y: centerY,
        z,
        startRadius: isHeavyUnit ? 0.55 : 0.32,
        endRadius: isHeavyUnit ? 4.4 : 2.55,
        life: isHeavyUnit ? 0.48 : 0.36,
        delay: 0.055,
        tiltX: 0.62,
        tiltZ: -0.44,
        spinSpeed: -3.2,
        kind: 'fire',
      });
      if (isHeavyUnit) {
        // ウォーカー撃破時の地面衝撃波＋床焦げリング
        spawnBlastRingSlot({
          x,
          y: y + DUST_Y_FLOOR,
          z,
          startRadius: 0.75,
          endRadius: 6.2,
          life: 0.58,
          delay: 0.04,
          tiltX: 0,
          tiltZ: 0,
          spinSpeed: -1.6,
          kind: 'fire',
        });
        const scIdx = scorchMarkCursor;
        scorchMarkCursor = (scorchMarkCursor + 1) % MAX_SCORCH_MARKS;
        const sc = scorchMarkSlots[scIdx];
        if (!sc.active) activeScorchMarkCount += 1;
        sc.active = true;
        sc.age = 0;
        sc.life = 2.6;
        sc.x = x;
        sc.y = y + SCORCH_Y_FLOOR;
        sc.z = z;
        sc.radius = 2.25;
        sc.yaw = nextRand() * Math.PI * 2;
        sc.isFloor = true;
        sc.nx = 0;
        sc.ny = 1;
        sc.nz = 0;
      }

      // ③ 回転しながら飛び散る赤熱装甲破片＆高密度火花
      spawnHitSparksImpl(
        x,
        centerY,
        z,
        'orange',
        isHeavyUnit ? 26 : 16,
      );
      spawnHitSparksImpl(
        x,
        centerY + (isHeavyUnit ? 0.35 : 0.12),
        z,
        'electric',
        isHeavyUnit ? 14 : 8,
      );

      const rawFragCount = isHeavyUnit ? 28 : 16;
      const fragCount = lowStimulus
        ? Math.max(8, Math.round(rawFragCount * 0.55))
        : rawFragCount;

      for (let i = 0; i < fragCount; i += 1) {
        const idx = defeatFragCursor;
        defeatFragCursor = (defeatFragCursor + 1) % MAX_DEFEAT_FRAGS;
        const f = defeatFragSlots[idx];
        if (!f.active) {
          activeDefeatFragCount += 1;
        }
        f.active = true;
        f.age = 0;
        f.delay = 0.03;
        f.life = (isHeavyUnit ? 0.75 : 0.58) + nextRand() * 0.45;

        const ang = (Math.PI * 2 * i) / fragCount + (nextRand() - 0.5) * 0.48;
        const radialOffset = 0.18 + nextRand() * (isHeavyUnit ? 0.95 : 0.35);
        f.x = x + Math.cos(ang) * radialOffset;
        f.y = centerY + (nextRand() - 0.45) * (isHeavyUnit ? 1.45 : 0.6);
        f.z = z + Math.sin(ang) * radialOffset;

        const outSpeed = (isHeavyUnit ? 6.2 : 4.2) * (0.55 + nextRand() * 0.95);
        f.vx = Math.cos(ang) * outSpeed;
        f.vy = (isHeavyUnit ? 3.8 : 2.8) + nextRand() * (isHeavyUnit ? 4.8 : 3.2);
        f.vz = Math.sin(ang) * outSpeed;

        f.rotX = nextRand() * Math.PI * 2;
        f.rotY = nextRand() * Math.PI * 2;
        f.rotZ = nextRand() * Math.PI * 2;
        f.spinX = (nextRand() - 0.5) * 16.0;
        f.spinY = (nextRand() - 0.5) * 16.0;
        f.spinZ = (nextRand() - 0.5) * 16.0;
        f.baseScale = (isHeavyUnit ? 1.55 : 1.05) * (0.65 + nextRand() * 0.75);
        f.gravity = 13.8;
        f.isHotDebris = true;

        scratchColor
          .copy(i % 3 === 0 ? COL_BLAST_CORE : COL_BLAST_FIRE)
          .lerp(COL_BLAST_RED, nextRand() * 0.45);
        defeatFragInst.setColorAt(idx, scratchColor);
      }
      if (defeatFragInst.instanceColor) {
        defeatFragInst.instanceColor.needsUpdate = true;
      }

      // ④ 遅れて広がり薄れる黒煙パフ
      spawnSmokePuffs(
        x,
        centerY,
        z,
        isHeavyUnit ? 11 : 6,
        isHeavyUnit ? 1.15 : 0.55,
        isHeavyUnit ? 1.65 : 1.05,
        0.09,
      );
    },

    spawnEnemyMuzzleFlash(
      x: number,
      y: number,
      z: number,
      heavy: boolean,
    ): void {
      if (disposed || !isActive) return;
      spawnExplosionFlashSlot(
        x,
        y,
        z,
        heavy ? 0.24 : 0.16,
        heavy ? 0.92 : 0.56,
        heavy ? 0.14 : 0.10,
        0,
        true,
      );
      spawnHitSparksImpl(x, y, z, 'orange', heavy ? 8 : 4);
    },

    spawnProjectileImpactExplosion(params: {
      x: number;
      y: number;
      z: number;
      heavy: boolean;
      isFloor: boolean;
      normalX?: number;
      normalY?: number;
      normalZ?: number;
    }): void {
      if (disposed || !isActive) return;
      const { x, y, z, heavy, isFloor } = params;
      const nx = params.normalX ?? 0;
      const ny = params.normalY ?? 1;
      const nz = params.normalZ ?? 0;

      // ① オレンジ〜白の着弾爆炎球
      spawnExplosionFlashSlot(
        x,
        isFloor ? y + 0.18 : y,
        z,
        heavy ? 0.34 : 0.22,
        heavy ? 2.15 : 1.25,
        heavy ? 0.32 : 0.22,
        0,
        false,
      );

      // ② 地面または壁面に沿った着弾ショックリング
      spawnBlastRingSlot({
        x: isFloor ? x : x + nx * 0.06,
        y: isFloor ? Math.max(y, 0) + DUST_Y_FLOOR : y,
        z: isFloor ? z : z + nz * 0.06,
        startRadius: heavy ? 0.35 : 0.22,
        endRadius: heavy ? 3.25 : 1.85,
        life: heavy ? 0.42 : 0.30,
        delay: 0.01,
        tiltX: 0,
        tiltZ: 0,
        spinSpeed: 2.8,
        kind: 'fire',
        hasCustomNormal: !isFloor,
        nx,
        ny,
        nz,
      });

      // ③ 飛散火花＆赤熱破片
      spawnHitSparksImpl(
        x,
        isFloor ? y + 0.16 : y,
        z,
        'orange',
        heavy ? 16 : 8,
      );

      if (heavy) {
        const debrisCount = lowStimulus ? 4 : 8;
        for (let i = 0; i < debrisCount; i += 1) {
          const idx = defeatFragCursor;
          defeatFragCursor = (defeatFragCursor + 1) % MAX_DEFEAT_FRAGS;
          const f = defeatFragSlots[idx];
          if (!f.active) activeDefeatFragCount += 1;
          f.active = true;
          f.age = 0;
          f.delay = 0;
          f.life = 0.38 + nextRand() * 0.32;
          const ang = (Math.PI * 2 * i) / debrisCount + nextRand() * 0.5;
          f.x = x;
          f.y = isFloor ? y + 0.15 : y;
          f.z = z;
          const spd = 3.2 + nextRand() * 4.5;
          f.vx = (isFloor ? Math.cos(ang) : nx * 0.8 + Math.cos(ang) * 0.5) * spd;
          f.vy = (isFloor ? 3.2 : 1.6) + nextRand() * 3.8;
          f.vz = (isFloor ? Math.sin(ang) : nz * 0.8 + Math.sin(ang) * 0.5) * spd;
          f.rotX = nextRand() * Math.PI * 2;
          f.rotY = nextRand() * Math.PI * 2;
          f.rotZ = nextRand() * Math.PI * 2;
          f.spinX = (nextRand() - 0.5) * 14.0;
          f.spinY = (nextRand() - 0.5) * 14.0;
          f.spinZ = (nextRand() - 0.5) * 14.0;
          f.baseScale = 0.72 + nextRand() * 0.55;
          f.gravity = 14.5;
          f.isHotDebris = true;
          scratchColor.copy(COL_BLAST_FIRE).lerp(COL_BLAST_CORE, nextRand() * 0.5);
          defeatFragInst.setColorAt(idx, scratchColor);
        }
        if (defeatFragInst.instanceColor) defeatFragInst.instanceColor.needsUpdate = true;

        // ④ 黒煙パフ（控えめな3〜4粒で着弾の重量感を強調）
        spawnSmokePuffs(
          x,
          isFloor ? y + 0.32 : y,
          z,
          4,
          0.45,
          0.82,
          0.04,
        );
      }

      // ⑤ 短時間残る赤熱焦げリング（床／壁面対応）
      const scIdx = scorchMarkCursor;
      scorchMarkCursor = (scorchMarkCursor + 1) % MAX_SCORCH_MARKS;
      const sc = scorchMarkSlots[scIdx];
      if (!sc.active) activeScorchMarkCount += 1;
      sc.active = true;
      sc.age = 0;
      sc.life = heavy ? 2.2 : 1.3;
      sc.x = isFloor ? x : x + nx * 0.04;
      sc.y = isFloor ? Math.max(y, 0) + SCORCH_Y_FLOOR : y;
      sc.z = isFloor ? z : z + nz * 0.04;
      sc.radius = heavy ? 1.35 : 0.78;
      sc.yaw = nextRand() * Math.PI * 2;
      sc.isFloor = isFloor;
      sc.nx = nx;
      sc.ny = ny;
      sc.nz = nz;
    },

    spawnFootstepDust(x: number, y: number, z: number): void {
      if (disposed || !isActive) return;
      spawnBlastRingSlot({
        x,
        y: y + DUST_Y_FLOOR,
        z,
        startRadius: 0.24,
        endRadius: 1.28,
        life: 0.36,
        delay: 0,
        tiltX: 0,
        tiltZ: 0,
        spinSpeed: 1.4,
        kind: 'dust',
      });
    },

    syncBoltStepRings(
      items: readonly {
        x: number;
        y: number;
        z: number;
        radiusM: number;
        life01: number;
      }[],
    ): void {
      if (disposed) return;
      const count = Math.min(items.length, MAX_BOLT_STEP_RINGS);
      for (let i = 0; i < count; i += 1) {
        const it = items[i];
        const life01 = Math.max(0.05, Math.min(1.0, it.life01));
        const pulse = 0.94 + 0.08 * Math.sin(elapsedTime * 28.0 + i * 1.9);
        const rad = Math.max(0.3, it.radiusM) * pulse;
        scratchEuler.set(0, elapsedTime * 3.4 + i * 1.1, 0, 'YXZ');
        scratchQuat.setFromEuler(scratchEuler);
        scratchPos.set(it.x, it.y + BOLT_STEP_Y_FLOOR, it.z);
        scratchScale.set(rad, 1, rad);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        boltStepRingInst.setMatrixAt(i, scratchMatrix);

        const blink = 0.5 + 0.5 * Math.sin(elapsedTime * 34.0 + i * 2.3);
        scratchColor
          .copy(COL_BOLT_STEP_CYAN)
          .lerp(COL_BOLT_STEP_GOLD, blink * 0.45)
          .multiplyScalar(0.35 + 0.65 * life01);
        boltStepRingInst.setColorAt(i, scratchColor);
      }

      if (count < prevBoltStepCount) {
        for (let i = count; i < prevBoltStepCount; i += 1) {
          boltStepRingInst.setMatrixAt(i, zeroMatrix);
        }
      }
      if (count > 0 || prevBoltStepCount > 0) {
        boltStepRingInst.instanceMatrix.needsUpdate = true;
        if (boltStepRingInst.instanceColor) {
          boltStepRingInst.instanceColor.needsUpdate = true;
        }
      }
      prevBoltStepCount = count;
    },

    spawnClusterExplosion(x: number, y: number, z: number, radiusM: number): void {
      if (disposed || !isActive) return;
      const r = Math.max(1.2, radiusM);
      spawnExplosionFlashSlot(x, y, z, 0.28, r * 0.52, 0.22, 0, false);
      spawnBlastRingSlot({
        x,
        y: Math.max(0.08, y),
        z,
        startRadius: 0.35,
        endRadius: r,
        life: 0.32,
        delay: 0,
        tiltX: 0,
        tiltZ: 0,
        spinSpeed: 3.4,
        kind: 'fire',
      });
      spawnHitSparksImpl(x, y, z, 'electric', 12);
    },

    spawnCounterShockWave(x: number, y: number, z: number, radiusM: number): void {
      if (disposed || !isActive) return;
      const r = Math.max(2.0, radiusM);
      const idx = reversalRingCursor;
      reversalRingCursor = (reversalRingCursor + 1) % MAX_REVERSAL_RINGS;
      const slot = reversalRingSlots[idx];
      if (!slot.active) {
        activeReversalRingCount += 1;
      }
      slot.active = true;
      slot.age = 0;
      slot.life = 0.48;
      slot.x = x;
      slot.y = y + 0.14;
      slot.z = z;
      slot.startRadius = 0.6;
      slot.endRadius = r;
      slot.tiltX = 0;
      slot.tiltZ = 0;
      slot.spinSpeed = -5.2;
      slot.yaw = nextRand() * Math.PI * 2;
      reversalRingInst.setColorAt(idx, COL_REVERSAL_GOLD);
      if (reversalRingInst.instanceColor) {
        reversalRingInst.instanceColor.needsUpdate = true;
      }
      spawnHitSparksImpl(x, y + 0.85, z, 'electric', 16);
    },

    update(dt: number, playerPos: { x: number; y: number; z: number }): void {
      if (disposed || !isActive) return;
      if (!Number.isFinite(dt) || dt <= 0) return;

      const safeDt = dt > MAX_SAFE_DT ? MAX_SAFE_DT : dt;
      elapsedTime += safeDt;
      const addFactor = lowStimulus ? 0.48 : 1.0;

      // 1. パルスブラスター：エネルギーコイル明滅・リコイル復帰・マズルフラッシュ減衰
      if (blasterRecoilAmount > 0) {
        blasterRecoilAmount = Math.max(0, blasterRecoilAmount - safeDt * 7.8);
        const kick = blasterRecoilAmount * blasterRecoilAmount;
        const vibX = Math.sin(elapsedTime * 95.0) * 0.004 * kick;
        blaster.recoilGroup.position.set(vibX, 0.006 * kick, -0.032 * kick);
        blaster.recoilGroup.rotation.set(-0.15 * kick, 0, 0);
      } else if (
        blaster.recoilGroup.position.z !== 0 ||
        blaster.recoilGroup.rotation.x !== 0
      ) {
        blaster.recoilGroup.position.set(0, 0, 0);
        blaster.recoilGroup.rotation.set(0, 0, 0);
      }

      if (blasterMuzzleFlashTimer > 0) {
        blasterMuzzleFlashTimer = Math.max(0, blasterMuzzleFlashTimer - safeDt);
        const ratio = blasterMuzzleFlashTimer / (lowStimulus ? 0.062 : 0.085);
        if (blasterMuzzleFlashTimer <= 0 || !blaster.mount.visible) {
          blaster.muzzleFlashGroup.visible = false;
        } else {
          blaster.muzzleFlashGroup.visible = true;
          const sc = (0.55 + ratio * 0.65) * (lowStimulus ? 0.72 : 1.0);
          blaster.muzzleFlashGroup.scale.set(sc, sc, sc * (0.85 + ratio * 0.4));
          blaster.muzzleFlashMat.opacity = 0.94 * ratio * addFactor;
        }
      }

      const idleBreath = 1.45 + 0.32 * Math.sin(elapsedTime * 4.4);
      const shotBoost = blasterRecoilAmount * (lowStimulus ? 0.8 : 1.75);
      blaster.coilMat.emissiveIntensity =
        (idleBreath + shotBoost) * (lowStimulus ? 0.72 : 1.0);

      // 2. 予告波ジャスト反転ウィンドウの瞬間点滅パルス
      if (anyTelegraphInReversal) {
        const flicker = lowStimulus
          ? 0.84 + 0.16 * Math.sin(elapsedTime * 20.0)
          : 0.72 + 0.28 * Math.sin(elapsedTime * 38.0);
        ringFlashMat.opacity = 0.96 * flicker * addFactor;
        lineFlashMat.opacity = 0.94 * flicker * addFactor;
      }

      // 3. 着弾・放電スパークプール更新
      if (activeSparkCount > 0) {
        const drag = Math.exp(-2.8 * safeDt);
        for (let i = 0; i < MAX_HIT_SPARKS; i += 1) {
          const s = sparkSlots[i];
          if (!s.active) continue;
          s.age += safeDt;
          if (s.age >= s.life) {
            s.active = false;
            activeSparkCount -= 1;
            sparkInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          s.vx *= drag;
          s.vz *= drag;
          s.vy = s.vy * drag - s.gravity * safeDt;
          s.x += s.vx * safeDt;
          s.y += s.vy * safeDt;
          s.z += s.vz * safeDt;
          if (s.y < 0.03) {
            s.y = 0.03;
            s.vy = Math.abs(s.vy) * 0.38;
          }

          const t = s.age / s.life;
          const shrink = (1.0 - t) * s.baseScale;
          alignQuatToDirZ(s.vx, s.vy, s.vz);
          scratchPos.set(s.x, s.y, s.z);
          scratchScale.set(shrink, shrink, shrink * (1.2 + (1.0 - t) * 0.7));
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          sparkInst.setMatrixAt(i, scratchMatrix);
        }
        sparkInst.instanceMatrix.needsUpdate = true;
      }

      // 4. ジャスト反転：シアン二重衝撃リング更新
      if (activeReversalRingCount > 0) {
        for (let i = 0; i < MAX_REVERSAL_RINGS; i += 1) {
          const r = reversalRingSlots[i];
          if (!r.active) continue;
          r.age += safeDt;
          if (r.age >= r.life) {
            r.active = false;
            activeReversalRingCount -= 1;
            reversalRingInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = r.age / r.life;
          const easeOut = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
          const rad = r.startRadius + (r.endRadius - r.startRadius) * easeOut;
          const fadeOut = Math.max(0.0, 1.0 - t * t);
          r.yaw += r.spinSpeed * safeDt;

          scratchEuler.set(r.tiltX, r.yaw, r.tiltZ, 'YXZ');
          scratchQuat.setFromEuler(scratchEuler);
          scratchPos.set(r.x, r.y + t * 0.14, r.z);
          // インスタンス共通 opacity のため、終盤はスケール厚み＆色輝度で滑らかにフェード
          scratchScale.set(rad, 1, rad);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          reversalRingInst.setMatrixAt(i, scratchMatrix);

          scratchColor
            .copy(COL_REVERSAL_CYAN)
            .lerp(COL_REVERSAL_WHITE_CYAN, Math.max(0, 1.0 - t * 2.2))
            .multiplyScalar(fadeOut);
          reversalRingInst.setColorAt(i, scratchColor);
        }
        reversalRingInst.instanceMatrix.needsUpdate = true;
        if (reversalRingInst.instanceColor) {
          reversalRingInst.instanceColor.needsUpdate = true;
        }
      }

      // 4b. ジャスト反転：プレイヤー胸元フラッシュ更新
      if (chestFlashSlot.active) {
        chestFlashSlot.age += safeDt;
        if (chestFlashSlot.age >= chestFlashSlot.life) {
          chestFlashSlot.active = false;
          chestFlashMesh.visible = false;
        } else {
          const t = chestFlashSlot.age / chestFlashSlot.life;
          const ease = 1.0 - (1.0 - t) * (1.0 - t);
          const sc = (chestFlashSlot.heavy ? 1.55 : 1.15) * (0.45 + ease * 1.1);
          chestFlashMesh.position.set(
            playerPos.x,
            playerPos.y + 1.05,
            playerPos.z,
          );
          chestFlashMesh.rotation.y += safeDt * 7.5;
          chestFlashMesh.scale.setScalar(sc);
          chestFlashMat.opacity = (1.0 - t) * (1.0 - t) * 0.72 * addFactor;
        }
      }

      // 4c. ジャスト反転：source -> プレイヤー胸元へ弧を描いて吸い込まれる吸収エネルギー光球
      if (activeReversalOrbCount > 0) {
        const targetX = playerPos.x;
        const targetY = playerPos.y + 1.08;
        const targetZ = playerPos.z;

        for (let i = 0; i < MAX_REVERSAL_ORBS; i += 1) {
          const orb = reversalOrbSlots[i];
          if (!orb.active) continue;
          orb.age += safeDt;

          if (orb.age < orb.delay) {
            orbCoreInst.setMatrixAt(i, zeroMatrix);
            orbAuraInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const localAge = orb.age - orb.delay;
          if (localAge >= orb.life) {
            orb.active = false;
            activeReversalOrbCount -= 1;
            orbCoreInst.setMatrixAt(i, zeroMatrix);
            orbAuraInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const rawT = localAge / orb.life;
          // 終盤ほど加速して胸元へ「シュバッ！」と吸い込まれるイージング
          const t = rawT * rawT * (1.5 - 0.5 * rawT);
          const invT = 1.0 - t;

          const ctrlX = (orb.startX + targetX) * 0.5 + orb.ctrlOffsetX;
          const ctrlY = (orb.startY + targetY) * 0.5 + orb.ctrlOffsetY;
          const ctrlZ = (orb.startZ + targetZ) * 0.5 + orb.ctrlOffsetZ;

          const px =
            invT * invT * orb.startX +
            2 * invT * t * ctrlX +
            t * t * targetX;
          const py =
            invT * invT * orb.startY +
            2 * invT * t * ctrlY +
            t * t * targetY;
          const pz =
            invT * invT * orb.startZ +
            2 * invT * t * ctrlZ +
            t * t * targetZ;

          // ベジェ接線方向へ軽く引き伸ばして高速トレイル感を演出
          const tanX = 2 * invT * (ctrlX - orb.startX) + 2 * t * (targetX - ctrlX);
          const tanY = 2 * invT * (ctrlY - orb.startY) + 2 * t * (targetY - ctrlY);
          const tanZ = 2 * invT * (ctrlZ - orb.startZ) + 2 * t * (targetZ - ctrlZ);
          alignQuatToDirZ(tanX, tanY, tanZ);

          const envelope = Math.sin(rawT * Math.PI);
          const coreSc = orb.baseScale * (0.45 + 0.75 * envelope);
          const stretchZ = 1.35 + rawT * 1.45;

          scratchPos.set(px, py, pz);
          scratchScale.set(coreSc, coreSc, coreSc * stretchZ);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          orbCoreInst.setMatrixAt(i, scratchMatrix);

          scratchScale.set(coreSc * 1.25, coreSc * 1.25, coreSc * stretchZ * 1.25);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          orbAuraInst.setMatrixAt(i, scratchMatrix);
        }
        orbCoreInst.instanceMatrix.needsUpdate = true;
        orbAuraInst.instanceMatrix.needsUpdate = true;
      }

      // 5. ZERO NOVA 4層空間エフェクト更新（3重ドーム + 2重高速地面リング + 垂直エネルギー柱）
      for (let i = 0; i < MAX_NOVA_DOMES; i += 1) {
        const dome = novaSlots[i];
        if (!dome.active) continue;
        dome.age += safeDt;
        if (dome.age >= dome.life) {
          dome.active = false;
          dome.group.visible = false;
          continue;
        }

        const t = dome.age / dome.life;
        const inv = 1.0 - t;
        const easeOut = 1.0 - inv * inv * inv;
        const curRadius = 0.7 + (dome.maxRadiusM - 0.7) * easeOut;

        // 層1: 外殻シアン衝撃ドーム
        dome.outerDome.scale.set(curRadius, curRadius * 0.74, curRadius);
        dome.outerDome.rotation.y += safeDt * 1.15;
        dome.outerMat.opacity = inv * inv * 0.68 * addFactor;

        // 層2: 中層アイスシアン衝撃波シェル（やや遅れて追撃拡散）
        const midT = Math.min(1.0, t * 1.18);
        const midInv = 1.0 - midT;
        const midEase = 1.0 - midInv * midInv * midInv;
        const midRadius = 0.5 + (dome.maxRadiusM * 0.92 - 0.5) * midEase;
        dome.midDome.scale.set(midRadius, midRadius * 0.68, midRadius);
        dome.midDome.rotation.y -= safeDt * 1.6;
        dome.midMat.opacity = midInv * midInv * 0.58 * addFactor;

        // 層3: 内殻ピュアホワイト瞬間バーストコア
        const innerFade = Math.max(0.0, 1.0 - t * 2.35);
        const innerRadius = 0.4 + dome.maxRadiusM * 0.78 * Math.min(1.0, t * 2.1);
        dome.innerDome.scale.set(
          innerRadius,
          innerRadius * 0.64,
          innerRadius,
        );
        dome.innerMat.opacity = innerFade * innerFade * 0.74 * addFactor;

        // 地面高速拡大リング1（外側シアン先導衝撃波）
        const outerRingT = Math.min(1.0, t * 1.25);
        const outerRingInv = 1.0 - outerRingT;
        const outerRingEase = 1.0 - outerRingInv * outerRingInv * outerRingInv;
        const ringR = 0.7 + (dome.maxRadiusM * 1.12 - 0.7) * outerRingEase;
        dome.floorRing.scale.set(ringR, 1, ringR);
        dome.floorRing.rotation.y -= safeDt * 1.5;
        dome.floorMat.opacity = outerRingInv * 0.92 * addFactor;

        // 地面高速拡大リング2（内側ピュアホワイト追撃衝撃波）
        const innerRingT = Math.max(0.0, Math.min(1.0, (t - 0.06) / 0.82));
        const innerRingInv = 1.0 - innerRingT;
        const innerRingEase = 1.0 - innerRingInv * innerRingInv;
        const ringR2 = 0.45 + (dome.maxRadiusM * 0.94 - 0.45) * innerRingEase;
        dome.floorRingInner.scale.set(ringR2, 1, ringR2);
        dome.floorRingInner.rotation.y += safeDt * 1.9;
        dome.floorMatInner.opacity =
          t < 0.06 ? 0 : innerRingInv * innerRingInv * 0.88 * addFactor;

        // 垂直エネルギー柱（発動直後に一気に高さ 13.5m まで立ち上がり、t=0.58 で収束消滅）
        if (t < 0.58) {
          const pT = t / 0.58;
          const pRise = Math.min(1.0, pT * 3.6);
          const pRiseEase = 1.0 - (1.0 - pRise) * (1.0 - pRise);
          const pFade = Math.max(0.0, 1.0 - pT);
          const pillarRadius = 1.25 + pRiseEase * 2.1 * (0.4 + pFade * 0.6);
          const pillarHeight = 1.4 + pRiseEase * 12.2;
          dome.energyPillar.visible = true;
          dome.energyPillar.scale.set(pillarRadius, pillarHeight, pillarRadius);
          dome.energyPillar.rotation.y += safeDt * 2.8;
          dome.pillarMat.opacity = pFade * pFade * 0.86 * addFactor;
        } else {
          dome.energyPillar.visible = false;
        }

        // 赤道衝撃波トーラス
        dome.eqTorus.scale.set(curRadius * 1.02, 1.1 + t * 1.1, curRadius * 1.02);
        dome.eqTorus.position.y = 0.22 + easeOut * 1.8;
        dome.eqMat.opacity = inv * inv * 0.86 * addFactor;
      }

      // 6. 敵撃破：上昇ホログラムリング更新
      if (activeDefeatRingCount > 0) {
        for (let i = 0; i < MAX_DEFEAT_RINGS; i += 1) {
          const r = defeatRingSlots[i];
          if (!r.active) continue;
          r.age += safeDt;
          if (r.age < r.delay) {
            defeatRingInst.setMatrixAt(i, zeroMatrix);
            continue;
          }
          const localAge = r.age - r.delay;
          if (localAge >= r.life) {
            r.active = false;
            activeDefeatRingCount -= 1;
            defeatRingInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = localAge / r.life;
          const easeOut = 1.0 - (1.0 - t) * (1.0 - t);
          const rad = r.startRadius + (r.endRadius - r.startRadius) * easeOut;
          const fade = Math.max(0.0, 1.0 - t * t);
          r.yaw += r.spinSpeed * safeDt;

          scratchQuat.setFromAxisAngle(AXIS_Y, r.yaw);
          scratchPos.set(r.x, r.y + r.riseSpeed * localAge, r.z);
          scratchScale.set(rad, Math.max(0.15, fade), rad);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          defeatRingInst.setMatrixAt(i, scratchMatrix);

          scratchColor.copy(COL_HOLO_CYAN_A).multiplyScalar(fade);
          defeatRingInst.setColorAt(i, scratchColor);
        }
        defeatRingInst.instanceMatrix.needsUpdate = true;
        if (defeatRingInst.instanceColor) {
          defeatRingInst.instanceColor.needsUpdate = true;
        }
      }

      // 7. 敵撃破：ホログラム多面体＆回転飛散する赤熱装甲破片更新
      if (activeDefeatFragCount > 0) {
        const drag = Math.exp(-1.6 * safeDt);
        let colorDirty = false;
        for (let i = 0; i < MAX_DEFEAT_FRAGS; i += 1) {
          const f = defeatFragSlots[i];
          if (!f.active) continue;
          f.age += safeDt;
          if (f.age < f.delay) {
            defeatFragInst.setMatrixAt(i, zeroMatrix);
            continue;
          }
          const localAge = f.age - f.delay;
          if (localAge >= f.life) {
            f.active = false;
            activeDefeatFragCount -= 1;
            defeatFragInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = localAge / f.life;
          f.vx *= drag;
          f.vz *= drag;
          if (f.gravity > 0) {
            f.vy -= f.gravity * safeDt;
          }
          f.x += f.vx * safeDt;
          f.y += f.vy * safeDt;
          f.z += f.vz * safeDt;
          if (f.isHotDebris && f.y < 0.06) {
            f.y = 0.06;
            f.vy = Math.abs(f.vy) * 0.42;
            f.vx *= 0.72;
            f.vz *= 0.72;
          }
          f.rotX += f.spinX * safeDt;
          f.rotY += f.spinY * safeDt;
          f.rotZ += f.spinZ * safeDt;

          const shrink = Math.max(0.02, (1.0 - t * t) * f.baseScale);
          scratchEuler.set(f.rotX, f.rotY, f.rotZ, 'YXZ');
          scratchQuat.setFromEuler(scratchEuler);
          scratchPos.set(f.x, f.y, f.z);
          scratchScale.set(
            f.isHotDebris ? shrink * 1.45 : shrink,
            f.isHotDebris ? shrink * 0.62 : shrink * 1.25,
            shrink,
          );
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          defeatFragInst.setMatrixAt(i, scratchMatrix);

          if (f.isHotDebris) {
            // 白熱 → オレンジ → 赤熱 → 暗赤へと冷却フェード
            if (t < 0.35) {
              scratchColor.copy(COL_BLAST_CORE).lerp(COL_BLAST_FIRE, t / 0.35);
            } else {
              scratchColor
                .copy(COL_BLAST_FIRE)
                .lerp(COL_EMBER_DARK, (t - 0.35) / 0.65);
            }
            scratchColor.multiplyScalar(Math.max(0.0, 1.0 - t * 0.85));
            defeatFragInst.setColorAt(i, scratchColor);
            colorDirty = true;
          }
        }
        defeatFragInst.instanceMatrix.needsUpdate = true;
        if (colorDirty && defeatFragInst.instanceColor) {
          defeatFragInst.instanceColor.needsUpdate = true;
        }
      }

      // 8. 爆発＆マズルフラッシュ球更新
      if (activeExplosionFlashCount > 0) {
        for (let i = 0; i < MAX_EXPLOSION_FLASHES; i += 1) {
          const fl = explosionFlashSlots[i];
          if (!fl.active) continue;
          fl.age += safeDt;
          if (fl.age < fl.delay) {
            explosionFlashInst.setMatrixAt(i, zeroMatrix);
            continue;
          }
          const localAge = fl.age - fl.delay;
          if (localAge >= fl.life) {
            fl.active = false;
            activeExplosionFlashCount -= 1;
            explosionFlashInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = localAge / fl.life;
          const easeOut = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
          const rad = fl.startRadius + (fl.endRadius - fl.startRadius) * easeOut;
          const fade = Math.max(0.0, (1.0 - t) * (1.0 - t));

          scratchQuat.setFromAxisAngle(AXIS_Y, elapsedTime * 4.5 + i);
          scratchPos.set(fl.x, fl.y, fl.z);
          scratchScale.setScalar(rad);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          explosionFlashInst.setMatrixAt(i, scratchMatrix);

          if (fl.isMuzzle) {
            scratchColor
              .copy(COL_BLAST_CORE)
              .lerp(COL_BLAST_FIRE, t)
              .multiplyScalar(fade);
          } else if (t < 0.28) {
            scratchColor
              .copy(COL_BLAST_CORE)
              .lerp(COL_BLAST_FIRE, t / 0.28)
              .multiplyScalar(0.95 + (1 - t) * 0.2);
          } else {
            scratchColor
              .copy(COL_BLAST_FIRE)
              .lerp(COL_BLAST_RED, (t - 0.28) / 0.72)
              .multiplyScalar(fade * 1.15);
          }
          explosionFlashInst.setColorAt(i, scratchColor);
        }
        explosionFlashInst.instanceMatrix.needsUpdate = true;
        if (explosionFlashInst.instanceColor) {
          explosionFlashInst.instanceColor.needsUpdate = true;
        }
      }

      // 9. 爆発2重衝撃リング・着弾ショックリング・足元ダストリング更新
      if (activeBlastRingCount > 0) {
        for (let i = 0; i < MAX_BLAST_RINGS; i += 1) {
          const r = blastRingSlots[i];
          if (!r.active) continue;
          r.age += safeDt;
          if (r.age < r.delay) {
            blastRingInst.setMatrixAt(i, zeroMatrix);
            continue;
          }
          const localAge = r.age - r.delay;
          if (localAge >= r.life) {
            r.active = false;
            activeBlastRingCount -= 1;
            blastRingInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = localAge / r.life;
          const easeOut = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
          const rad = r.startRadius + (r.endRadius - r.startRadius) * easeOut;
          const fade = Math.max(0.0, 1.0 - t * t);
          r.yaw += r.spinSpeed * safeDt;

          if (r.hasCustomNormal) {
            alignQuatToUpNormal(r.nx, r.ny, r.nz);
          } else {
            scratchEuler.set(r.tiltX, r.yaw, r.tiltZ, 'YXZ');
            scratchQuat.setFromEuler(scratchEuler);
          }
          scratchPos.set(r.x, r.y, r.z);
          scratchScale.set(rad, 1, rad);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          blastRingInst.setMatrixAt(i, scratchMatrix);

          if (r.kind === 'dust') {
            scratchColor.copy(COL_DUST_RING).multiplyScalar(fade * 0.58);
          } else if (t < 0.25) {
            scratchColor
              .copy(COL_BLAST_CORE)
              .lerp(COL_BLAST_FIRE, t / 0.25)
              .multiplyScalar(fade);
          } else {
            scratchColor
              .copy(COL_BLAST_FIRE)
              .lerp(COL_BLAST_RED, (t - 0.25) / 0.75)
              .multiplyScalar(fade);
          }
          blastRingInst.setColorAt(i, scratchColor);
        }
        blastRingInst.instanceMatrix.needsUpdate = true;
        if (blastRingInst.instanceColor) {
          blastRingInst.instanceColor.needsUpdate = true;
        }
      }

      // 10. 遅れて広がり薄れる黒煙パフ更新
      if (activeSmokePuffCount > 0) {
        const drag = Math.exp(-1.5 * safeDt);
        for (let i = 0; i < MAX_SMOKE_PUFFS; i += 1) {
          const p = smokePuffSlots[i];
          if (!p.active) continue;
          p.age += safeDt;
          if (p.age < p.delay) {
            smokePuffInst.setMatrixAt(i, zeroMatrix);
            continue;
          }
          const localAge = p.age - p.delay;
          if (localAge >= p.life) {
            p.active = false;
            activeSmokePuffCount -= 1;
            smokePuffInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = localAge / p.life;
          p.vx *= drag;
          p.vz *= drag;
          p.vy *= Math.exp(-0.65 * safeDt);
          p.x += p.vx * safeDt;
          p.y += p.vy * safeDt;
          p.z += p.vz * safeDt;
          p.rotY += p.spinY * safeDt;

          // 序盤は大きく膨らみ、終盤は薄れながら縮小消滅
          const expandT = Math.min(1.0, t / 0.55);
          const shrinkT = t > 0.6 ? (t - 0.6) / 0.4 : 0;
          const sc =
            (p.startScale + (p.endScale - p.startScale) * (1 - (1 - expandT) * (1 - expandT))) *
            Math.max(0.02, 1.0 - shrinkT * shrinkT);

          scratchEuler.set(p.rotX, p.rotY, 0, 'YXZ');
          scratchQuat.setFromEuler(scratchEuler);
          scratchPos.set(p.x, p.y, p.z);
          scratchScale.setScalar(sc);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          smokePuffInst.setMatrixAt(i, scratchMatrix);
        }
        smokePuffInst.instanceMatrix.needsUpdate = true;
      }

      // 11. 着弾赤熱焦げリング更新（短時間残って冷却＆消滅）
      if (activeScorchMarkCount > 0) {
        for (let i = 0; i < MAX_SCORCH_MARKS; i += 1) {
          const sc = scorchMarkSlots[i];
          if (!sc.active) continue;
          sc.age += safeDt;
          if (sc.age >= sc.life) {
            sc.active = false;
            activeScorchMarkCount -= 1;
            scorchMarkInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = sc.age / sc.life;
          const fadeOut = t > 0.65 ? Math.max(0.02, 1.0 - (t - 0.65) / 0.35) : 1.0;
          const r = sc.radius * (0.85 + Math.min(0.15, t * 1.5)) * (0.65 + 0.35 * fadeOut);

          if (sc.isFloor) {
            scratchQuat.setFromAxisAngle(AXIS_Y, sc.yaw);
          } else {
            alignQuatToUpNormal(sc.nx, sc.ny, sc.nz);
          }
          scratchPos.set(sc.x, sc.y, sc.z);
          scratchScale.set(r, 1, r);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          scorchMarkInst.setMatrixAt(i, scratchMatrix);

          // 序盤は赤熱ハイライト、後半は落ち着いた焦げ色へ冷却
          const cool = Math.min(1.0, t * 1.35);
          scratchColor
            .copy(COL_WHITE)
            .lerp(COL_SMOKE_MID, cool * 0.55)
            .multiplyScalar(fadeOut);
          scorchMarkInst.setColorAt(i, scratchColor);
        }
        scorchMarkInst.instanceMatrix.needsUpdate = true;
        if (scorchMarkInst.instanceColor) {
          scorchMarkInst.instanceColor.needsUpdate = true;
        }
      }

      // 12. プラズマ・ブレード改 巨大2重X字クロス光斬撃アニメーション更新
      if (activeBladeSlashCount > 0) {
        for (let i = 0; i < MAX_BLADE_SLASHES; i += 1) {
          const sl = bladeSlashSlots[i];
          if (!sl.active) continue;
          sl.age += safeDt;
          if (sl.age >= sl.life) {
            sl.active = false;
            sl.group.visible = false;
            activeBladeSlashCount -= 1;
            continue;
          }
          const t = sl.age / sl.life;
          const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
          const curRadius = sl.radiusM * (0.42 + 0.62 * easeOut);
          sl.crossAGroup.rotation.y = -0.35 + easeOut * 1.45;
          sl.crossAGroup.scale.set(curRadius, 1, curRadius);
          sl.crossBGroup.rotation.y = 0.35 - easeOut * 1.45;
          sl.crossBGroup.scale.set(curRadius, 1, curRadius);
          sl.sweepMesh.rotation.y = -0.8 + easeOut * 1.9;
          sl.sweepMesh.scale.set(curRadius * 1.06, 1, curRadius * 1.06);
          const coreSc = (1.6 - easeOut * 1.1) * (lowStimulus ? 0.72 : 1.0);
          sl.coreMesh.scale.set(coreSc, coreSc, coreSc);
          const gRingSc = sl.radiusM * (0.35 + 0.78 * easeOut);
          sl.groundRing.scale.set(gRingSc, 1, gRingSc);
          const fade = Math.max(0, 1 - t * t);
          const baseOuter = lowStimulus ? 0.52 : 0.9;
          const baseInner = lowStimulus ? 0.66 : 0.98;
          sl.outerMatA.opacity = baseOuter * fade;
          sl.innerMatA.opacity = baseInner * fade;
          sl.outerMatB.opacity = baseOuter * fade;
          sl.innerMatB.opacity = baseInner * fade;
          sl.sweepMat.opacity = (lowStimulus ? 0.45 : 0.8) * fade;
          sl.coreMat.opacity = (lowStimulus ? 0.55 : 0.95) * Math.max(0, 1 - t * 1.8);
          sl.groundRingMat.opacity = (lowStimulus ? 0.48 : 0.86) * fade;
        }
      }

      // 12b. PR #8 残像・ミサイルトレイル・時間差爆散リングプール更新
      if (activeTrailRingCount > 0) {
        let updatedAnyTrail = false;
        for (let i = 0; i < MAX_TRAIL_RINGS; i += 1) {
          const tr = trailRingSlots[i];
          if (!tr.active) continue;
          tr.age += safeDt;
          if (tr.age >= tr.life) {
            tr.active = false;
            activeTrailRingCount -= 1;
            trailRingInst.setMatrixAt(i, zeroMatrix);
            updatedAnyTrail = true;
            continue;
          }
          const t = tr.age / tr.life;
          const easeOut = 1 - (1 - t) * (1 - t);
          const r = tr.startR + (tr.endR - tr.startR) * easeOut;
          const fade = Math.max(0, 1 - t * t);
          scratchPos.set(tr.x, tr.y, tr.z);
          if (tr.isHorizontal) {
            scratchEuler.set(-Math.PI * 0.5, tr.yaw, 0);
          } else {
            scratchEuler.set(0, tr.yaw, 0);
          }
          scratchQuat.setFromEuler(scratchEuler);
          scratchScale.set(r, r, 1);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          trailRingInst.setMatrixAt(i, scratchMatrix);
          const baseCol =
            tr.colorKind === 'white'
              ? COL_TRAIL_WHITE
              : tr.colorKind === 'orange'
                ? COL_TRAIL_ORANGE
                : COL_TRAIL_CYAN;
          scratchColor.copy(baseCol).multiplyScalar(fade);
          trailRingInst.setColorAt(i, scratchColor);
          updatedAnyTrail = true;
        }
        if (updatedAnyTrail) {
          trailRingInst.instanceMatrix.needsUpdate = true;
          if (trailRingInst.instanceColor) {
            trailRingInst.instanceColor.needsUpdate = true;
          }
        }
      }

      // 12c. PR #8 アトラス・バスター収束チャージ光球更新
      if (atlasChargeActive) {
        atlasChargeAge += safeDt;
        if (atlasChargeAge >= atlasChargeDuration) {
          atlasChargeActive = false;
          atlasChargeGroup.visible = false;
        } else {
          const u = atlasChargeAge / atlasChargeDuration;
          const coreScale = 0.4 + u * 1.15;
          atlasChargeGroup.scale.set(coreScale, coreScale, coreScale);
          atlasChargeRingMesh.rotation.z = elapsedTime * 18.0;
          const ringScale = 1.65 - u * 0.95;
          atlasChargeRingMesh.scale.set(ringScale, ringScale, 1);
        }
      }

      // 13. アトラス・バスター 極太 2.4m 3 重レーザーアニメーション更新
      if (activeLaserBeamCount > 0) {
        for (let i = 0; i < MAX_LASER_BEAMS; i += 1) {
          const bm = laserBeamSlots[i];
          if (!bm.active) continue;
          bm.age += safeDt;
          if (bm.age >= bm.life) {
            bm.active = false;
            bm.group.visible = false;
            activeLaserBeamCount -= 1;
            continue;
          }
          const t = bm.age / bm.life;
          const pulseWidth =
            t < 0.12
              ? 0.55 + (t / 0.12) * 0.55
              : t < 0.78
                ? 1.0 + Math.sin(elapsedTime * 42.0) * 0.08
                : Math.max(0.08, 1.0 * (1 - (t - 0.78) / 0.22));
          bm.group.scale.set(pulseWidth, pulseWidth, bm.lengthM);
          bm.muzzleMesh.rotation.z = elapsedTime * 10.0 + i;
          const fade = t < 0.72 ? 1.0 : Math.max(0, 1 - (t - 0.72) / 0.28);
          bm.outerMat.opacity = (lowStimulus ? 0.36 : 0.62) * fade;
          bm.midMat.opacity = (lowStimulus ? 0.58 : 0.86) * fade;
          bm.coreMat.opacity = (lowStimulus ? 0.74 : 0.99) * fade;
          bm.muzzleMat.opacity = (lowStimulus ? 0.56 : 0.94) * fade;
        }
      }

      // 14. PR #4 ボス熱線スパークタイマー ＆ 装甲ブレイク／プレス衝撃リング更新
      if (bossLaserSparkTimer > 0) {
        bossLaserSparkTimer = Math.max(0, bossLaserSparkTimer - safeDt);
      }
      // 15. PR #6 狙撃モノリススパークタイマー ＆ 生存中データリレー上空クリスタル回転同期
      if (sniperSparkFxTimer > 0) {
        sniperSparkFxTimer = Math.max(0, sniperSparkFxTimer - safeDt);
      }
      if (prevRelayCount > 0) {
        let updatedRelayCrystal = false;
        for (let i = 0; i < MAX_DATA_RELAYS; i += 1) {
          const r = cachedRelayPos[i];
          if (!r.alive) continue;
          const bobY = r.y + 2.75 + Math.sin(elapsedTime * 3.4 + i * 2.1) * 0.16;
          scratchPos.set(r.x, bobY, r.z);
          scratchEuler.set(elapsedTime * 1.1, elapsedTime * 2.2 + i, 0);
          scratchQuat.setFromEuler(scratchEuler);
          const cScale = 0.92 + Math.sin(elapsedTime * 6.0 + i) * 0.08 + r.hitFlash01 * 0.25;
          scratchScale.set(cScale, cScale, cScale);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          relayCrystalInst.setMatrixAt(i, scratchMatrix);
          updatedRelayCrystal = true;
        }
        if (updatedRelayCrystal) {
          relayCrystalInst.instanceMatrix.needsUpdate = true;
        }
      }
      if (activeBossWaveRingCount > 0) {
        for (let i = 0; i < MAX_BOSS_WAVE_RINGS; i += 1) {
          const wr = bossWaveRingSlots[i];
          if (!wr.active) continue;
          wr.age += safeDt;
          if (wr.age >= wr.life) {
            wr.active = false;
            wr.mesh.visible = false;
            activeBossWaveRingCount -= 1;
            continue;
          }
          const t = wr.age / wr.life;
          const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
          const curR = 0.6 + easeOut * wr.maxRadiusM;
          wr.mesh.scale.set(curR, 1, curR);
          wr.mat.opacity = (lowStimulus ? 0.62 : 0.94) * Math.max(0, 1 - t * t);
        }
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      isActive = false;

      if (blaster.mount.parent) {
        blaster.mount.parent.remove(blaster.mount);
      }
      attachedBlasterParent = null;
      blaster.mount.visible = false;

      if (root.parent) {
        root.parent.remove(root);
      }

      homingBodyInst.dispose();
      homingAuraInst.dispose();
      trailRingInst.dispose();
      bossMissileBodyInst.dispose();
      bossMissileFlareInst.dispose();
      relayPillarInst.dispose();
      relayCrystalInst.dispose();
      relayRingInst.dispose();
      relayLinkInst.dispose();
      for (let i = 0; i < localGeometries.length; i += 1) {
        localGeometries[i].dispose();
      }
      for (let i = 0; i < localMaterials.length; i += 1) {
        localMaterials[i].dispose();
      }
      for (let i = 0; i < localTextures.length; i += 1) {
        localTextures[i].dispose();
      }
      localGeometries.length = 0;
      localMaterials.length = 0;
      localTextures.length = 0;
    },
  };

  return handle;
}
