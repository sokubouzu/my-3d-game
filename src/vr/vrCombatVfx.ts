/**
 * PHASE 7-ZF2: ZERO FRONTIER 戦闘 VFX ＆ 携行パルスブラスター描画モジュール（Agent B）。
 * - カスタム ShaderMaterial および THREE.Points を一切使用せず、標準 MeshBasicMaterial /
 *   MeshStandardMaterial + 固定長 InstancedMesh / 再利用メッシュプールで構成（M1 iPad Air 60FPS 維持）。
 * - 毎フレームの GC アロケーション（new Vector3 / Matrix4 / Quaternion / Color 等）完全ゼロ。
 * - Z ファイティング防止（地面予告波 Y = originY + 0.036〜0.055m 階層分離 + polygonOffset）と
 *   低刺激モード（タイミング視認性維持＋加算ピーク/火花抑制）を完全サポート。
 */

import * as THREE from 'three';
import type {
  VrEnemyKind,
  VrPulseProjectileRenderItem,
  VrTelegraphRenderItem,
} from './vrCombatTypes';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';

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
  syncTelegraphs(items: readonly VrTelegraphRenderItem[]): void;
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
  spawnEnemyDefeatEffect(
    x: number,
    y: number,
    z: number,
    enemyKind: VrEnemyKind,
  ): void;
  update(dt: number, playerPos: { x: number; y: number; z: number }): void;
  dispose(): void;
}

// =============================================================================
// 固定長プール上限・定数
// =============================================================================

const MAX_RING_TELEGRAPHS = 12;
const MAX_RING_OUTER_INSTANCES = MAX_RING_TELEGRAPHS * 2; // normal + heavy 外側強化リング
const MAX_LINE_TELEGRAPHS = 12;
const MAX_LINE_CORRIDOR_INSTANCES = MAX_LINE_TELEGRAPHS * 2; // normal + heavy 外側ガード枠
const MAX_PROJECTILES = 48;
const MAX_ENEMY_PROJECTILES = 32;
const MAX_HIT_SPARKS = 96;
const MAX_REVERSAL_BURSTS = 6;
const MAX_REVERSAL_RINGS = MAX_REVERSAL_BURSTS * 2;
const MAX_REVERSAL_ORBS = 48;
const MAX_NOVA_DOMES = 3;
const MAX_DEFEAT_RINGS = 24;
const MAX_DEFEAT_FRAGS = 96;

const MAX_SAFE_DT = 0.1;

// 予告波 Y オフセット階層（0.035m〜0.055m に厳密分離して Z ファイティング完全防止）
const TELEGRAPH_Y_RING_FILL = 0.036;
const TELEGRAPH_Y_LINE_CORRIDOR = 0.038;
const TELEGRAPH_Y_RING_OUTER = 0.044;
const TELEGRAPH_Y_LINE_GAUGE = 0.048;
const TELEGRAPH_Y_RING_CONVERGE = 0.050;
const TELEGRAPH_Y_REVERSAL_FLASH = 0.055;

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

// =============================================================================
// 事前確保カラー定数（毎フレーム生成ゼロ）
// =============================================================================

const COL_WARN_ORANGE = new THREE.Color(0xff7a1a);
const COL_WARN_ORANGE_DEEP = new THREE.Color(0xff5200);
const COL_WARN_ORANGE_LIGHT = new THREE.Color(0xffb347);
const COL_WARN_HEAVY_OUTER = new THREE.Color(0xff3b00);
const COL_REVERSAL_CYAN = new THREE.Color(0x38f6ff);
const COL_REVERSAL_WHITE_CYAN = new THREE.Color(0xd8ffff);
const COL_REVERSAL_FILL = new THREE.Color(0x52f2ff);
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
  innerDome: THREE.Mesh;
  innerMat: THREE.MeshBasicMaterial;
  floorRing: THREE.Mesh;
  floorMat: THREE.MeshBasicMaterial;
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
      color: 0xd8ffff,
      map: ringFlashTex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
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
      color: 0xd8ffff,
      map: lineFlashTex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -6,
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
    false,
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
    false,
    25,
  );

  let prevRingFillCount = 0;
  let prevRingOuterCount = 0;
  let prevRingFlashCount = 0;
  let prevLineCorridorCount = 0;
  let prevLineGaugeCount = 0;
  let prevLineFlashCount = 0;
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
      color: 0xeaffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const projAuraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x1eeeff,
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
    false,
    30,
  );
  const projAuraInst = createPoolInstancedMesh(
    projAuraGeo,
    projAuraMat,
    MAX_PROJECTILES,
    'VrPulseProjectileAuraPool',
    false,
    29,
  );
  let prevProjectileCount = 0;

  // 3b. 敵プラズマ弾プール（2層 InstancedMesh, 最大32発・共有ジオメトリ再利用）
  const enemyProjCoreMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff0d4,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const enemyProjAuraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xff3b18,
      map: projAuraTex,
      transparent: true,
      opacity: 0.82,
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

  // source -> プレイヤー胸元へ弧を描いて高速吸収されるエネルギー光球プール（最大48個）
  const orbCoreGeo = regGeo(new THREE.IcosahedronGeometry(0.085, 1));
  const orbAuraGeo = regGeo(new THREE.IcosahedronGeometry(0.18, 1));
  const orbCoreMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xeaffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const orbAuraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x24eaff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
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
  // 6. 広範囲パルス『ZERO NOVA』ドームプール（最大3個）
  // =========================================================================
  const novaOuterDomeGeo = regGeo(
    new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
  );
  const novaInnerDomeGeo = regGeo(
    new THREE.SphereGeometry(0.92, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
  );
  const novaEqTorusGeo = regGeo(new THREE.TorusGeometry(1, 0.022, 8, 48));
  novaEqTorusGeo.rotateX(Math.PI * 0.5);

  const novaSlots: NovaDomeSlot[] = [];
  for (let i = 0; i < MAX_NOVA_DOMES; i += 1) {
    const group = new THREE.Group();
    group.name = `VrZeroNovaDome_${i}`;
    group.visible = false;
    root.add(group);

    const outerMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x4ef6ff,
        map: novaDomeTex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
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

    const innerMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xd8ffff,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const innerDome = new THREE.Mesh(novaInnerDomeGeo, innerMat);
    innerDome.castShadow = false;
    innerDome.receiveShadow = false;
    innerDome.frustumCulled = false;
    innerDome.renderOrder = 37;
    group.add(innerDome);

    const floorMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x70f8ff,
        map: shockwaveRingTex,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -6,
      }),
    );
    const floorRing = new THREE.Mesh(flatUnitDiscGeo, floorMat);
    floorRing.position.y = 0.06;
    floorRing.castShadow = false;
    floorRing.receiveShadow = false;
    floorRing.frustumCulled = false;
    floorRing.renderOrder = 36;
    group.add(floorRing);

    const eqMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xc8ffff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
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
      life: 0.82,
      x: 0,
      y: 0,
      z: 0,
      maxRadiusM: 16.5,
      group,
      outerDome,
      outerMat,
      innerDome,
      innerMat,
      floorRing,
      floorMat,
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
    });
  }
  let defeatFragCursor = 0;
  let activeDefeatFragCount = 0;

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
    enemyProjCoreMat.opacity = lowStimulus ? 0.84 : 0.96;
    enemyProjAuraMat.opacity = 0.82 * addFactor;
    sparkMat.opacity = 0.94 * addFactor;
    reversalRingMat.opacity = 0.92 * addFactor;
    orbCoreMat.opacity = lowStimulus ? 0.78 : 0.95;
    orbAuraMat.opacity = 0.48 * addFactor;
    defeatRingMat.opacity = 0.88 * addFactor;
    defeatFragMat.opacity = 0.88 * addFactor;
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

  const resetAllPools = (): void => {
    // 1. 光弾プール退避
    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      projCoreInst.setMatrixAt(i, zeroMatrix);
      projAuraInst.setMatrixAt(i, zeroMatrix);
    }
    projCoreInst.instanceMatrix.needsUpdate = true;
    projAuraInst.instanceMatrix.needsUpdate = true;
    prevProjectileCount = 0;

    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      enemyProjCoreInst.setMatrixAt(i, zeroMatrix);
      enemyProjAuraInst.setMatrixAt(i, zeroMatrix);
    }
    enemyProjCoreInst.instanceMatrix.needsUpdate = true;
    enemyProjAuraInst.instanceMatrix.needsUpdate = true;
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
    ringFillInst.instanceMatrix.needsUpdate = true;
    ringOuterInst.instanceMatrix.needsUpdate = true;
    ringConvergeInst.instanceMatrix.needsUpdate = true;
    ringFlashInst.instanceMatrix.needsUpdate = true;
    lineCorridorInst.instanceMatrix.needsUpdate = true;
    lineGaugeInst.instanceMatrix.needsUpdate = true;
    lineFlashInst.instanceMatrix.needsUpdate = true;
    prevRingFillCount = 0;
    prevRingOuterCount = 0;
    prevRingFlashCount = 0;
    prevLineCorridorCount = 0;
    prevLineGaugeCount = 0;
    prevLineFlashCount = 0;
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

    // 7. ブラスター一時演出リセット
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
        const sc = Number.isFinite(it.scale) && it.scale > 0 ? it.scale : 1.0;
        alignQuatToDirZ(it.dirX, it.dirY, it.dirZ);

        scratchPos.set(it.x, it.y, it.z);
        scratchScale.set(sc, sc, sc);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        projCoreInst.setMatrixAt(i, scratchMatrix);

        // オーラシェルはわずかに後方へ伸ばして疾走感を演出
        scratchScale.set(sc * 1.08, sc * 1.08, sc * 1.18);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        projAuraInst.setMatrixAt(i, scratchMatrix);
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
        // 敵プラズマ弾は視認性の高い太めのエネルギー塊として描画
        scratchScale.set(sc * 1.65, sc * 1.65, sc * 1.35);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        enemyProjCoreInst.setMatrixAt(i, scratchMatrix);

        scratchScale.set(sc * 2.05, sc * 2.05, sc * 1.65);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        enemyProjAuraInst.setMatrixAt(i, scratchMatrix);
      }

      if (count < prevEnemyProjectileCount) {
        for (let i = count; i < prevEnemyProjectileCount; i += 1) {
          enemyProjCoreInst.setMatrixAt(i, zeroMatrix);
          enemyProjAuraInst.setMatrixAt(i, zeroMatrix);
        }
      }

      if (count > 0 || prevEnemyProjectileCount > 0) {
        enemyProjCoreInst.instanceMatrix.needsUpdate = true;
        enemyProjAuraInst.instanceMatrix.needsUpdate = true;
      }
      prevEnemyProjectileCount = count;
    },

    syncTelegraphs(items: readonly VrTelegraphRenderItem[]): void {
      if (disposed) return;

      let ringFillIdx = 0;
      let ringOuterIdx = 0;
      let ringFlashIdx = 0;
      let lineCorridorIdx = 0;
      let lineGaugeIdx = 0;
      let lineFlashIdx = 0;
      let hasReversalWindow = false;

      const flashPulse = lowStimulus
        ? 1.0 + 0.012 * Math.sin(elapsedTime * 22.0)
        : 1.0 + 0.028 * Math.sin(elapsedTime * 34.0);

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const progress = Math.max(0.0, Math.min(1.0, item.progress01));
        const inReversal = item.isInReversalWindow;
        const isHeavy = item.strength === 'heavy';
        if (inReversal) {
          hasReversalWindow = true;
        }

        if (item.shape === 'ring') {
          if (ringFillIdx >= MAX_RING_TELEGRAPHS) continue;
          const r = Math.max(0.2, item.radiusM);
          const outerScale = inReversal ? r * flashPulse : r;

          // ① 内側警告エリア塗りつぶし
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
                ? COL_WARN_ORANGE_DEEP
                : COL_WARN_ORANGE,
          );

          // ② 外周到達予定警告リング（ジャスト反転ウィンドウ突入で白シアンへ瞬間切替）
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
              ? COL_REVERSAL_CYAN
              : isHeavy
                ? COL_WARN_HEAVY_OUTER
                : COL_WARN_ORANGE,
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
              inReversal ? COL_REVERSAL_WHITE_CYAN : COL_WARN_ORANGE_LIGHT,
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
            inReversal ? COL_REVERSAL_WHITE_CYAN : COL_WARN_ORANGE_LIGHT,
          );

          // ④ ジャスト反転ウィンドウ瞬間の白シアンエッジ強調フラッシュ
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
            ringFlashIdx += 1;
          }

          ringFillIdx += 1;
        } else {
          // 直線ライン／ホーミングパルス型コリドー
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

          // ① 警告コリドー枠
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
              ? COL_REVERSAL_CYAN
              : isHeavy
                ? COL_WARN_HEAVY_OUTER
                : COL_WARN_ORANGE,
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
              inReversal ? COL_REVERSAL_WHITE_CYAN : COL_WARN_ORANGE_LIGHT,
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
            inReversal ? COL_REVERSAL_WHITE_CYAN : COL_WARN_ORANGE_LIGHT,
          );

          // ③ ジャスト反転ウィンドウ瞬間の白シアンエッジフラッシュ
          if (inReversal && lineFlashIdx < MAX_LINE_TELEGRAPHS) {
            scratchPos.set(
              midX,
              item.originY + TELEGRAPH_Y_REVERSAL_FLASH,
              midZ,
            );
            scratchScale.set(fullW * 1.1 * flashPulse, 1, len + 0.12);
            scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
            lineFlashInst.setMatrixAt(lineFlashIdx, scratchMatrix);
            lineFlashIdx += 1;
          }

          lineGaugeIdx += 1;
        }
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
      }

      prevRingFillCount = ringFillIdx;
      prevRingOuterCount = ringOuterIdx;
      prevRingFlashCount = ringFlashIdx;
      prevLineCorridorCount = lineCorridorIdx;
      prevLineGaugeCount = lineGaugeIdx;
      prevLineFlashCount = lineFlashIdx;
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

      // ③ source からプレイヤー胸元へ弧を描いて高速吸収されるエネルギー光球トレイル（6〜10個）
      const rawOrbCount = isHeavy ? 10 : 7;
      const orbCount = lowStimulus
        ? Math.max(5, Math.round(rawOrbCount * 0.6))
        : rawOrbCount;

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
        orb.delay = i * 0.022;
        orb.life = 0.28 + nextRand() * 0.14;

        // 予告波ソース周辺からわずかに散開してスタート
        const spreadAngle = (Math.PI * 2 * i) / orbCount + nextRand() * 0.4;
        const spreadR = 0.35 + nextRand() * 0.85;
        orb.startX = params.sourceX + Math.cos(spreadAngle) * spreadR;
        orb.startY = Math.max(params.playerY + 0.35, params.sourceY + 0.55 + nextRand() * 0.65);
        orb.startZ = params.sourceZ + Math.sin(spreadAngle) * spreadR;

        // 優雅な弧を描く制御点オフセット（左右交互スイング＋上方アーチ）
        const sideSign = i % 2 === 0 ? 1 : -1;
        const lateralArc = sideSign * (1.1 + nextRand() * 1.9);
        const verticalArc = 0.9 + nextRand() * 1.6;
        orb.ctrlOffsetX = perpX * lateralArc + (nextRand() - 0.5) * 0.4;
        orb.ctrlOffsetY = verticalArc;
        orb.ctrlOffsetZ = perpZ * lateralArc + (nextRand() - 0.5) * 0.4;
        orb.baseScale = (isHeavy ? 1.18 : 0.95) * (0.8 + nextRand() * 0.4);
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
      slot.life = 0.82;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.maxRadiusM = Math.max(4.0, maxRadiusM);
      slot.group.position.set(x, y, z);
      slot.group.visible = true;
      slot.outerDome.scale.setScalar(0.5);
      slot.innerDome.scale.setScalar(0.5);
      slot.floorRing.scale.set(0.5, 1, 0.5);
      slot.eqTorus.scale.set(0.5, 1, 0.5);
      slot.eqTorus.position.y = 0.25;

      // 発動中心から放射状シアン放電スパーク
      spawnHitSparksImpl(x, y + 1.0, z, 'electric', 20);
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
      const ringCount = isHeavyUnit ? 3 : 2;
      const baseRadius = isHeavyUnit ? 3.1 : isHolo ? 1.25 : 1.65;
      const rawFragCount = isHeavyUnit ? 22 : isHolo ? 10 : 14;
      const fragCount = lowStimulus
        ? Math.max(6, Math.round(rawFragCount * 0.55))
        : rawFragCount;

      // ① クリーンSF 機械ショート火花（非グロテスク・オレンジ＋電撃シアン：SENTINEL-02 は全高 2.7m ボディ中央へ引き上げ）
      spawnHitSparksImpl(
        x,
        y + (isHeavyUnit ? 1.55 : 0.7),
        z,
        isHolo ? 'cyan' : 'orange',
        isHeavyUnit ? 18 : isHolo ? 10 : 12,
      );
      if (!isHolo) {
        spawnHitSparksImpl(
          x,
          y + (isHeavyUnit ? 2.0 : 0.9),
          z,
          'electric',
          isHeavyUnit ? 14 : 7,
        );
      }

      // ② 回転しながら上昇分解するシアンホログラムリング
      for (let i = 0; i < ringCount; i += 1) {
        const idx = defeatRingCursor;
        defeatRingCursor = (defeatRingCursor + 1) % MAX_DEFEAT_RINGS;
        const slot = defeatRingSlots[idx];
        if (!slot.active) {
          activeDefeatRingCount += 1;
        }
        slot.active = true;
        slot.age = 0;
        slot.delay = i * 0.085;
        slot.life = isHeavyUnit ? 0.9 : 0.68;
        slot.x = x;
        slot.y = y + (isHeavyUnit ? 0.45 + i * 0.65 : 0.25 + i * 0.32);
        slot.z = z;
        slot.startRadius = (isHeavyUnit ? 0.42 : 0.28) + i * 0.14;
        slot.endRadius = baseRadius * (1.0 + i * 0.22);
        slot.riseSpeed = (isHeavyUnit ? 1.75 : 1.4) + i * 0.55;
        slot.spinSpeed = (i % 2 === 0 ? 1 : -1) * (2.6 + i * 0.9);
        slot.yaw = nextRand() * Math.PI * 2;

        defeatRingInst.setColorAt(
          idx,
          i === 0 ? COL_HOLO_CYAN_B : COL_HOLO_CYAN_A,
        );
      }
      if (defeatRingInst.instanceColor) {
        defeatRingInst.instanceColor.needsUpdate = true;
      }

      // ③ 回転しながら分解上昇して消えるシアン多面体ホログラムフラグメント
      for (let i = 0; i < fragCount; i += 1) {
        const idx = defeatFragCursor;
        defeatFragCursor = (defeatFragCursor + 1) % MAX_DEFEAT_FRAGS;
        const f = defeatFragSlots[idx];
        if (!f.active) {
          activeDefeatFragCount += 1;
        }
        f.active = true;
        f.age = 0;
        f.life = 0.55 + nextRand() * 0.42;

        const ang = (Math.PI * 2 * i) / fragCount + (nextRand() - 0.5) * 0.4;
        const radialOffset = 0.18 + nextRand() * (isHeavyUnit ? 1.08 : 0.35);
        f.x = x + Math.cos(ang) * radialOffset;
        f.y = y + (isHeavyUnit ? 0.55 + nextRand() * 2.05 : 0.35 + nextRand() * 0.75);
        f.z = z + Math.sin(ang) * radialOffset;

        const outSpeed = (isHeavyUnit ? 2.2 : 1.45) * (0.55 + nextRand() * 0.85);
        f.vx = Math.cos(ang) * outSpeed;
        f.vy = 1.6 + nextRand() * (isHeavyUnit ? 2.6 : 1.9);
        f.vz = Math.sin(ang) * outSpeed;

        f.rotX = nextRand() * Math.PI * 2;
        f.rotY = nextRand() * Math.PI * 2;
        f.rotZ = nextRand() * Math.PI * 2;
        f.spinX = (nextRand() - 0.5) * 11.0;
        f.spinY = (nextRand() - 0.5) * 11.0;
        f.spinZ = (nextRand() - 0.5) * 11.0;
        f.baseScale = (isHeavyUnit ? 1.35 : 0.95) * (0.65 + nextRand() * 0.65);

        scratchColor
          .copy(i % 3 === 0 ? COL_HOLO_CYAN_B : COL_HOLO_CYAN_A)
          .lerp(COL_HOLO_CYAN_DEEP, nextRand() * 0.35);
        defeatFragInst.setColorAt(idx, scratchColor);
      }
      if (defeatFragInst.instanceColor) {
        defeatFragInst.instanceColor.needsUpdate = true;
      }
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

      // 5. ZERO NOVA 広範囲エネルギードーム更新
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
        const curRadius = 0.6 + (dome.maxRadiusM - 0.6) * easeOut;

        dome.outerDome.scale.set(curRadius, curRadius * 0.72, curRadius);
        dome.outerDome.rotation.y += safeDt * 1.1;
        dome.outerMat.opacity = inv * inv * 0.68 * addFactor;

        const innerFade = Math.max(0.0, 1.0 - t * 2.2);
        dome.innerDome.scale.set(
          curRadius * 0.94,
          curRadius * 0.66,
          curRadius * 0.94,
        );
        dome.innerMat.opacity = innerFade * innerFade * 0.48 * addFactor;

        const ringR = curRadius * 1.04;
        dome.floorRing.scale.set(ringR, 1, ringR);
        dome.floorRing.rotation.y -= safeDt * 1.4;
        dome.floorMat.opacity = inv * 0.92 * addFactor;

        dome.eqTorus.scale.set(curRadius * 1.01, 1.0 + t * 0.9, curRadius * 1.01);
        dome.eqTorus.position.y = 0.18 + easeOut * 1.5;
        dome.eqMat.opacity = inv * inv * 0.85 * addFactor;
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

      // 7. 敵撃破：回転分解上昇ホログラム多面体フラグメント更新
      if (activeDefeatFragCount > 0) {
        const drag = Math.exp(-1.9 * safeDt);
        for (let i = 0; i < MAX_DEFEAT_FRAGS; i += 1) {
          const f = defeatFragSlots[i];
          if (!f.active) continue;
          f.age += safeDt;
          if (f.age >= f.life) {
            f.active = false;
            activeDefeatFragCount -= 1;
            defeatFragInst.setMatrixAt(i, zeroMatrix);
            continue;
          }

          const t = f.age / f.life;
          f.vx *= drag;
          f.vz *= drag;
          f.x += f.vx * safeDt;
          f.y += f.vy * safeDt;
          f.z += f.vz * safeDt;
          f.rotX += f.spinX * safeDt;
          f.rotY += f.spinY * safeDt;
          f.rotZ += f.spinZ * safeDt;

          const shrink = (1.0 - t * t) * f.baseScale;
          scratchEuler.set(f.rotX, f.rotY, f.rotZ, 'YXZ');
          scratchQuat.setFromEuler(scratchEuler);
          scratchPos.set(f.x, f.y, f.z);
          scratchScale.set(shrink, shrink * 1.25, shrink);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          defeatFragInst.setMatrixAt(i, scratchMatrix);
        }
        defeatFragInst.instanceMatrix.needsUpdate = true;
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
