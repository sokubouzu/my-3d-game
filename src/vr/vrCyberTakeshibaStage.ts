import * as THREE from 'three';
import { CollisionWorld } from '../world/collisionWorld';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import type {
  VrBoostPadRuntimeState,
  VrBoostPadSpec,
  VrCoverMonolithSpec,
  VrDestructibleRuntimeState,
  VrDestructibleSpec,
} from './vrCombatTypes';
import {
  SECTOR02_ALL_DESTRUCTIBLES,
  SECTOR02_BOOST_PADS,
  SECTOR02_COVER_MONOLITHS,
  SECTOR02_DESTRUCTIBLE_PROPS,
  SECTOR02_FACADE_PANELS,
  VR_STAGE_ARENA_DEFINITIONS,
} from './vrCombatLogic';

/**
 * PR #9 (UPGRADE-ZF7-DESTRUCTIBLE-CYBER-CITY):
 * 電脳竹芝ベイサイド 本格市街地＆建物破壊ステージ（76m × 56m）。
 *
 * 描画予算（M1 iPad Air 55〜60 FPS 死守）:
 * - ドローコール: 28 DC（目標 30 DC 以下）
 * - 三角形数: 約 5,400 tris（目標 15,000 tris 以下）
 * - 追加 PointLight 0 基 / ShaderMaterial 0 件 / THREE.Points 0 件 / castShadow = true 0 件
 * - すべての MeshStandardMaterial に CanvasTexture を割り当て（ベタ塗り 0 件）
 * - すべての透過発光は NormalBlending で黒潰れ・白飛びを防止
 * - 事前確保 32 片瓦礫飛散プール（毎フレーム new THREE.* 確保 0 件）、dispose() で全リソース 100% 解放
 */

export {
  SECTOR02_ALL_DESTRUCTIBLES,
  SECTOR02_BOOST_PADS,
  SECTOR02_COVER_MONOLITHS,
  SECTOR02_DESTRUCTIBLE_PROPS,
  SECTOR02_FACADE_PANELS,
};

export const VR_CYBER_TAKESHIBA_THEME = {
  backgroundColorHex: 0x05091d,
  fogColorHex: 0x08102d,
  fogDensity: 0.0042,
  environmentIntensity: 0.86,
  toneMappingExposure: 1.12,
} as const;

export interface VrCyberTakeshibaStageHandle {
  readonly root: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly monoliths: readonly VrCoverMonolithSpec[];
  readonly boostPads: readonly VrBoostPadSpec[];
  readonly setActive: (active: boolean) => void;
  readonly resetStageRun: () => void;
  readonly syncBoostPadStates: (states: readonly VrBoostPadRuntimeState[]) => void;
  readonly syncDestructibleStates: (
    states: readonly VrDestructibleRuntimeState[],
  ) => void;
  readonly spawnDestructionDebris: (
    x: number,
    y: number,
    z: number,
    count: number,
    accentHex: number,
  ) => void;
  readonly update: (dt: number) => void;
  readonly dispose: () => void;
}

interface SkylineTowerSpec {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly rotY: number;
  readonly windowTintHex: number;
}

interface StreetLampSpec {
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
}

interface DebrisSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  baseScale: number;
  ageSec: number;
  lifeSec: number;
}

const DECK_WIDTH_X = 76.0;
const DECK_DEPTH_Z = 56.0;
const DECK_HALF_X = DECK_WIDTH_X * 0.5;
const DECK_HALF_Z = DECK_DEPTH_Z * 0.5;
const BOUNDARY_WALL_HEIGHT = 5.4;
const BAY_WATER_Y = -4.5;
const SKY_HOLO_BASE_Y = 27.5;
const MAX_DEBRIS_PIECES = 32;

const STREET_LAMP_SPECS: readonly StreetLampSpec[] = [
  // 西側大通り歩道縁（非衝突・動線外）
  { x: -33.5, z: 20.0, rotY: Math.PI * 0.5 },
  { x: -33.5, z: 6.0, rotY: Math.PI * 0.5 },
  { x: -33.5, z: -8.0, rotY: Math.PI * 0.5 },
  { x: -33.5, z: -21.0, rotY: Math.PI * 0.5 },
  // 東側大通り歩道縁（非衝突・動線外）
  { x: 33.5, z: 20.0, rotY: -Math.PI * 0.5 },
  { x: 33.5, z: 6.0, rotY: -Math.PI * 0.5 },
  { x: 33.5, z: -8.0, rotY: -Math.PI * 0.5 },
  { x: 33.5, z: -21.0, rotY: -Math.PI * 0.5 },
  // 南側スポーンエントランス門灯 2 本
  { x: -6.8, z: 25.0, rotY: Math.PI * 0.5 },
  { x: 6.8, z: 25.0, rotY: -Math.PI * 0.5 },
];

const SKYLINE_TOWER_SPECS: readonly SkylineTowerSpec[] = [
  // 西側（竹芝ポートシティ・浜松町方向の高層タワー群）
  { x: -56, z: -26, width: 12, depth: 11, height: 42, rotY: 0.04, windowTintHex: 0x38f6ff },
  { x: -60, z: -8, width: 14, depth: 13, height: 56, rotY: -0.02, windowTintHex: 0x60a5fa },
  { x: -54, z: 12, width: 11, depth: 12, height: 38, rotY: 0.06, windowTintHex: 0xf472b6 },
  { x: -62, z: 30, width: 13, depth: 12, height: 48, rotY: -0.05, windowTintHex: 0x38f6ff },
  { x: -78, z: -18, width: 16, depth: 14, height: 68, rotY: 0.0, windowTintHex: 0x818cf8 },
  { x: -80, z: 8, width: 15, depth: 15, height: 74, rotY: 0.03, windowTintHex: 0x22d3ee },
  { x: -74, z: 36, width: 14, depth: 14, height: 54, rotY: -0.03, windowTintHex: 0xf472b6 },
  { x: -50, z: -46, width: 12, depth: 10, height: 34, rotY: 0.12, windowTintHex: 0x38f6ff },
  // 南側（汐留・海岸通り方向）
  { x: -34, z: 46, width: 14, depth: 11, height: 46, rotY: 0.02, windowTintHex: 0x38f6ff },
  { x: -14, z: 50, width: 15, depth: 12, height: 62, rotY: 0.0, windowTintHex: 0x60a5fa },
  { x: 10, z: 52, width: 16, depth: 12, height: 58, rotY: -0.02, windowTintHex: 0xf472b6 },
  { x: 32, z: 46, width: 13, depth: 11, height: 44, rotY: 0.05, windowTintHex: 0x38f6ff },
  { x: -24, z: 68, width: 18, depth: 14, height: 72, rotY: 0.0, windowTintHex: 0x22d3ee },
  { x: 4, z: 72, width: 17, depth: 14, height: 80, rotY: 0.0, windowTintHex: 0x818cf8 },
  { x: 28, z: 66, width: 16, depth: 13, height: 64, rotY: -0.04, windowTintHex: 0x38f6ff },
  // 東側（日の出・芝浦ふ頭方向の電脳ベイサイド高層群）
  { x: 56, z: 26, width: 12, depth: 12, height: 44, rotY: -0.05, windowTintHex: 0xf472b6 },
  { x: 58, z: 6, width: 14, depth: 13, height: 52, rotY: 0.02, windowTintHex: 0x38f6ff },
  { x: 56, z: -14, width: 12, depth: 11, height: 40, rotY: -0.04, windowTintHex: 0x60a5fa },
  { x: 64, z: -34, width: 13, depth: 11, height: 36, rotY: 0.08, windowTintHex: 0x22d3ee },
  { x: 78, z: 18, width: 16, depth: 14, height: 66, rotY: 0.0, windowTintHex: 0x818cf8 },
  { x: 80, z: -6, width: 15, depth: 14, height: 58, rotY: -0.02, windowTintHex: 0x38f6ff },
  // 遠景お台場サイドのアクセントタワー（レインボーブリッジ奥の左右）
  { x: -72, z: -124, width: 16, depth: 14, height: 48, rotY: 0.05, windowTintHex: 0x38f6ff },
  { x: 74, z: -128, width: 16, depth: 14, height: 54, rotY: -0.06, windowTintHex: 0xf472b6 },
  { x: 96, z: -118, width: 15, depth: 13, height: 42, rotY: 0.03, windowTintHex: 0x60a5fa },
];

const KIOSK_SPECS: readonly VrDestructibleSpec[] = SECTOR02_DESTRUCTIBLE_PROPS.filter(
  (p) => p.kind === 'cyber_kiosk',
);
const HOLO_TOWER_SPECS: readonly VrDestructibleSpec[] =
  SECTOR02_DESTRUCTIBLE_PROPS.filter((p) => p.kind === 'holo_ad_tower');
const BARRICADE_SPECS: readonly VrDestructibleSpec[] =
  SECTOR02_DESTRUCTIBLE_PROPS.filter((p) => p.kind === 'neon_barricade');

function clampAnisotropy(maxAnisotropy: number): number {
  if (!Number.isFinite(maxAnisotropy)) return 4;
  return Math.max(1, Math.min(8, Math.round(maxAnisotropy)));
}

function configureTexture(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 床面 CanvasTexture（中央十字路・車線破線・横断歩道ゼブラ・路肩ネオン・裏路地グリッド・主ビル台座）
 */
function createCyberDeckTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const emSize = 512;

  const worldToU = (wx: number, w: number): number =>
    ((wx + DECK_HALF_X) / DECK_WIDTH_X) * w;
  const worldToV = (wz: number, h: number): number =>
    ((wz + DECK_HALF_Z) / DECK_DEPTH_Z) * h;

  const drawRoadLayout = (
    ctx: CanvasRenderingContext2D,
    w: number,
    isEmissive: boolean,
  ): void => {
    if (isEmissive) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, w);
    } else {
      // 裏路地・歩道の暗紺舗装ベース
      ctx.fillStyle = '#0c1632';
      ctx.fillRect(0, 0, w, w);

      // サブグリッド（マットパネル陰影）
      const step = w / 16;
      for (let gy = 0; gy < 16; gy += 1) {
        for (let gx = 0; gx < 16; gx += 1) {
          ctx.fillStyle = (gx + gy) % 2 === 0 ? '#0f1c3d' : '#0a132c';
          ctx.fillRect(gx * step + 1, gy * step + 1, step - 2, step - 2);
        }
      }
    }

    // 細グリッド線
    ctx.strokeStyle = isEmissive
      ? 'rgba(14, 165, 233, 0.22)'
      : 'rgba(56, 189, 248, 0.20)';
    ctx.lineWidth = isEmissive ? 1 : 1.5;
    const gridSteps = 16;
    for (let i = 0; i <= gridSteps; i += 1) {
      const p = (i / gridSteps) * w;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, w);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(w, p);
      ctx.stroke();
    }

    // 1. 南北メイン電脳大通り（X ∈ [-7.2, +7.2]）
    const nsLeft = worldToU(-7.2, w);
    const nsRight = worldToU(7.2, w);
    const ewTop = worldToV(-7.8, w);
    const ewBot = worldToV(3.8, w);

    if (!isEmissive) {
      ctx.fillStyle = '#060c1f';
      ctx.fillRect(nsLeft, 0, nsRight - nsLeft, w);
      ctx.fillRect(0, ewTop, w, ewBot - ewTop);

      // 外周環状ロード帯（裏路地ブースト周回ルートを明示）
      ctx.strokeStyle = '#071026';
      ctx.lineWidth = (5.0 / DECK_WIDTH_X) * w;
      ctx.strokeRect(
        worldToU(-31.5, w),
        worldToV(-22.0, w),
        worldToU(31.5, w) - worldToU(-31.5, w),
        worldToV(22.0, w) - worldToV(-22.0, w),
      );
    }

    // 2. 路肩シアン＆マゼンタネオンライン
    ctx.strokeStyle = isEmissive ? '#22d3ee' : 'rgba(56, 246, 255, 0.9)';
    ctx.lineWidth = isEmissive ? 2.5 : 4.5;
    // 南北道路縁（中央交差点抜き）
    for (const rx of [nsLeft, nsRight]) {
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, ewTop);
      ctx.moveTo(rx, ewBot);
      ctx.lineTo(rx, w);
      ctx.stroke();
    }
    // 東西道路縁（中央交差点抜き）
    ctx.strokeStyle = isEmissive ? '#e879f9' : 'rgba(232, 121, 249, 0.85)';
    for (const rz of [ewTop, ewBot]) {
      ctx.beginPath();
      ctx.moveTo(0, rz);
      ctx.lineTo(nsLeft, rz);
      ctx.moveTo(nsRight, rz);
      ctx.lineTo(w, rz);
      ctx.stroke();
    }

    // 3. 中央破線（車線ディバイダー）
    ctx.strokeStyle = isEmissive ? '#67e8f9' : 'rgba(186, 250, 255, 0.82)';
    ctx.lineWidth = isEmissive ? 2 : 3.5;
    ctx.setLineDash([w * 0.028, w * 0.024]);
    const nsMid = worldToU(0, w);
    ctx.beginPath();
    ctx.moveTo(nsMid, 0);
    ctx.lineTo(nsMid, ewTop - w * 0.02);
    ctx.moveTo(nsMid, ewBot + w * 0.02);
    ctx.lineTo(nsMid, w);
    ctx.stroke();

    const ewMid = worldToV(-2.0, w);
    ctx.beginPath();
    ctx.moveTo(0, ewMid);
    ctx.lineTo(nsLeft - w * 0.02, ewMid);
    ctx.moveTo(nsRight + w * 0.02, ewMid);
    ctx.lineTo(w, ewMid);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4. 中央交差点の横断歩道ゼブラライン（4辺）
    ctx.fillStyle = isEmissive ? '#38bdf8' : 'rgba(224, 242, 254, 0.82)';
    const stripeCount = 7;
    const zebraThickness = w * 0.036;
    // 北・南の横断歩道
    const nsSpan = nsRight - nsLeft - w * 0.02;
    const nsStep = nsSpan / stripeCount;
    for (let i = 0; i < stripeCount; i += 1) {
      const sx = nsLeft + w * 0.01 + i * nsStep + nsStep * 0.18;
      const sw = nsStep * 0.56;
      ctx.fillRect(sx, ewTop - zebraThickness - w * 0.008, sw, zebraThickness);
      ctx.fillRect(sx, ewBot + w * 0.008, sw, zebraThickness);
    }
    // 西・東の横断歩道
    const ewSpan = ewBot - ewTop - w * 0.02;
    const ewStep = ewSpan / 5;
    for (let i = 0; i < 5; i += 1) {
      const sy = ewTop + w * 0.01 + i * ewStep + ewStep * 0.18;
      const sh = ewStep * 0.56;
      ctx.fillRect(nsLeft - zebraThickness - w * 0.008, sy, zebraThickness, sh);
      ctx.fillRect(nsRight + w * 0.008, sy, zebraThickness, sh);
    }

    // 交差点中央サイバーリング
    ctx.strokeStyle = isEmissive ? '#d946ef' : 'rgba(232, 121, 249, 0.65)';
    ctx.lineWidth = isEmissive ? 2 : 3.5;
    ctx.beginPath();
    ctx.arc(nsMid, ewMid, w * 0.045, 0, Math.PI * 2);
    ctx.stroke();

    // 5. 主ビル 6 棟の足元ベースパッド（接地感強化）
    for (let i = 0; i < SECTOR02_COVER_MONOLITHS.length; i += 1) {
      const m = SECTOR02_COVER_MONOLITHS[i];
      const padW = ((m.widthX + 2.2) / DECK_WIDTH_X) * w;
      const padD = ((m.depthZ + 2.2) / DECK_DEPTH_Z) * w;
      const px = worldToU(m.x, w) - padW * 0.5;
      const pz = worldToV(m.z, w) - padD * 0.5;
      if (!isEmissive) {
        ctx.fillStyle = '#091229';
        ctx.fillRect(px, pz, padW, padD);
      }
      ctx.strokeStyle =
        i === 2 || i === 3
          ? isEmissive
            ? '#e879f9'
            : 'rgba(232, 121, 249, 0.72)'
          : isEmissive
            ? '#38f6ff'
            : 'rgba(56, 246, 255, 0.72)';
      ctx.lineWidth = isEmissive ? 1.8 : 3;
      ctx.strokeRect(px, pz, padW, padD);
    }
  };

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  if (ctx) {
    drawRoadLayout(ctx, size, false);
  }

  const emCanvas = document.createElement('canvas');
  emCanvas.width = emSize;
  emCanvas.height = emSize;
  const ectx = emCanvas.getContext('2d');
  if (ectx) {
    drawRoadLayout(ectx, emSize, true);
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d');
  if (rctx) {
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(0, 0, 256, 256);
    rctx.strokeStyle = '#757575';
    rctx.lineWidth = 4;
    rctx.strokeRect(2, 2, 252, 252);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), anisotropy, 1, 1, true),
    roughnessMap: configureTexture(
      new THREE.CanvasTexture(roughCanvas),
      anisotropy,
      19,
      14,
      false,
    ),
    emissiveMap: configureTexture(
      new THREE.CanvasTexture(emCanvas),
      anisotropy,
      1,
      1,
      true,
    ),
  };
}

/**
 * 主ビル棟 6 棟用 512px 外壁＋発光窓グリッド CanvasTexture
 */
function createCyberBuildingFacadeTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const ectx = emCanvas.getContext('2d');

  if (ctx && ectx) {
    ctx.fillStyle = '#111c3d';
    ctx.fillRect(0, 0, size, size);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, size, size);

    // 縦カーテンウォールマリオン
    ctx.fillStyle = '#182852';
    for (let x = 0; x < size; x += 64) {
      ctx.fillRect(x, 0, 6, size);
    }

    // 水平スパンドレル帯＆窓グリッド
    const rows = 16;
    const cols = 8;
    for (let r = 0; r < rows; r += 1) {
      const y = r * 32;
      ctx.fillStyle = '#0b142c';
      ctx.fillRect(0, y, size, 10);

      for (let c = 0; c < cols; c += 1) {
        const x = c * 64 + 10;
        const hash = (r * 37 + c * 17) % 13;
        const lit = hash >= 4;
        if (lit) {
          const isMag = hash >= 11;
          const isWarm = hash === 9 || hash === 10;
          ctx.fillStyle = isMag ? '#e879f9' : isWarm ? '#e0f2fe' : '#38bdf8';
          ctx.fillRect(x, y + 12, 46, 16);
          ectx.fillStyle = isMag ? '#d946ef' : isWarm ? '#bae6fd' : '#22d3ee';
          ectx.fillRect(x, y + 12, 46, 16);
        } else {
          ctx.fillStyle = '#0d1936';
          ctx.fillRect(x, y + 12, 46, 16);
        }
      }
    }

    // 外枠メタルアクセント
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), anisotropy, 1, 2, true),
    emissiveMap: configureTexture(
      new THREE.CanvasTexture(emCanvas),
      anisotropy,
      1,
      2,
      true,
    ),
  };
}

/**
 * 破壊可能な主ビル外壁ネオン看板／ガラスパネル用 512×256 CanvasTexture
 */
function createCyberNeonSignTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0.0, '#09244f');
    grad.addColorStop(0.5, '#133166');
    grad.addColorStop(1.0, '#2c1657');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // ガラス斜めハイライト
    ctx.fillStyle = 'rgba(186, 250, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(40, 0);
    ctx.lineTo(130, 0);
    ctx.lineTo(40, h);
    ctx.lineTo(-20, h);
    ctx.closePath();
    ctx.fill();

    // 走査線
    ctx.fillStyle = 'rgba(56, 246, 255, 0.08)';
    for (let y = 0; y < h; y += 10) {
      ctx.fillRect(0, y, w, 2);
    }

    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.font = '900 44px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.fillText('CYBER NODE', w * 0.5, 112);

    ctx.font = '800 28px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#fde047';
    ctx.fillText('BREAKABLE PANEL', w * 0.5, 166);

    // 下部警告バー
    ctx.fillStyle = '#e879f9';
    ctx.fillRect(28, 198, w - 56, 18);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createTechArmorTexture(
  anisotropy: number,
  baseHex: string,
  panelHex: string,
  lineHex: string,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = panelHex;
    ctx.fillRect(10, 10, size - 20, size * 0.44);
    ctx.fillRect(10, size * 0.52, size - 20, size * 0.42);
    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, size - 16, size - 16);
    ctx.beginPath();
    ctx.moveTo(10, size * 0.5);
    ctx.lineTo(size - 10, size * 0.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 2;
    for (let x = 24; x < size - 16; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x + 12, 34);
      ctx.stroke();
    }
  }
  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createBarricadeHazardTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#f59e0b';
    for (let x = -size; x < size * 2; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x - 40, 88);
      ctx.lineTo(x - 64, 88);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 88, size, size - 88);
    ctx.strokeStyle = '#38f6ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 102, size - 20, size - 118);
    ctx.font = '900 30px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.fillText('CAUTION', size * 0.5, 178);
  }
  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createBoostPadArrowTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 118);
    grad.addColorStop(0.0, 'rgba(186, 250, 255, 0.85)');
    grad.addColorStop(0.45, 'rgba(56, 246, 255, 0.42)');
    grad.addColorStop(0.85, 'rgba(14, 165, 233, 0.16)');
    grad.addColorStop(1.0, 'rgba(14, 165, 233, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 10]);
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const drawChevron = (cy: number, alpha: number) => {
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(76, cy + 26);
      ctx.lineTo(128, cy - 16);
      ctx.lineTo(180, cy + 26);
      ctx.stroke();
    };
    drawChevron(84, 0.98);
    drawChevron(126, 0.82);
    drawChevron(168, 0.56);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createBoundaryWallHexTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createLinearGradient(0, size, 0, 0);
    grad.addColorStop(0.0, 'rgba(34, 211, 238, 0.58)');
    grad.addColorStop(0.28, 'rgba(56, 189, 248, 0.24)');
    grad.addColorStop(0.75, 'rgba(99, 102, 241, 0.14)');
    grad.addColorStop(1.0, 'rgba(232, 121, 249, 0.04)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(103, 232, 249, 0.62)';
    ctx.lineWidth = 2.2;
    const r = 32;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = -1; row < size / dy + 2; row += 1) {
      for (let col = -1; col < size / dx + 2; col += 1) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 !== 0 ? dy * 0.5 : 0);
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const ang = (Math.PI / 3) * k;
          const vx = cx + Math.cos(ang) * r;
          const vy = cy + Math.sin(ang) * r;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    ctx.fillStyle = 'rgba(56, 246, 255, 0.85)';
    ctx.fillRect(0, size - 14, size, 14);
    ctx.fillStyle = 'rgba(232, 121, 249, 0.52)';
    ctx.fillRect(0, 0, size, 6);
  }
  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 12, 1, true);
}

function createSkylineWindowBandTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    for (let row = 0; row < 16; row += 1) {
      const y = row * 16 + 4;
      for (let col = 0; col < 8; col += 1) {
        const hash = (row * 31 + col * 17) % 11;
        if (hash < 4) continue;
        ctx.fillStyle =
          hash >= 9
            ? 'rgba(244, 114, 182, 0.88)'
            : hash >= 7
              ? 'rgba(186, 250, 255, 0.92)'
              : 'rgba(56, 246, 255, 0.72)';
        ctx.fillRect(col * 32 + 5, y, 22, 6);
      }
    }
    ctx.fillStyle = 'rgba(186, 250, 255, 0.95)';
    ctx.fillRect(0, 0, size, 6);
    ctx.fillStyle = 'rgba(56, 246, 255, 0.75)';
    ctx.fillRect(0, 0, 5, size);
    ctx.fillRect(size - 5, 0, 5, size);
  }
  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 2, true);
}

function createBayDataWaveTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#040a1e';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i += 1) {
      const p = i * 64;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
    }
    for (let row = 0; row < 16; row += 1) {
      const baseY = row * 32 + 16;
      ctx.strokeStyle =
        row % 4 === 0
          ? 'rgba(56, 246, 255, 0.56)'
          : 'rgba(59, 130, 246, 0.28)';
      ctx.lineWidth = row % 4 === 0 ? 3 : 1.5;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const wy = baseY + Math.sin((x / size) * Math.PI * 2 + row * 0.7) * 5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  }
  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 14, 11, true);
}

function createSkyHoloMonitorTexture(
  anisotropy: number,
  variant: 'live' | 'target',
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0.0, 'rgba(6, 16, 46, 0.90)');
    bg.addColorStop(0.5, 'rgba(11, 24, 64, 0.86)');
    bg.addColorStop(1.0, 'rgba(24, 12, 54, 0.90)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(56, 246, 255, 0.06)';
    for (let y = 0; y < h; y += 8) {
      ctx.fillRect(0, y, w, 2);
    }

    ctx.strokeStyle = variant === 'live' ? '#38f6ff' : '#e879f9';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle =
      variant === 'live' ? 'rgba(14, 165, 233, 0.34)' : 'rgba(192, 38, 211, 0.32)';
    ctx.fillRect(14, 14, w - 28, 42);

    ctx.font = '900 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'left';
    ctx.fillText('ZERO FRONTIER OFFICIAL // SECTOR-02 LIVE', 26, 42);

    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(w - 34, 35, 8, 0, Math.PI * 2);
    ctx.fill();

    if (variant === 'live') {
      ctx.font = '900 36px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#38f6ff';
      ctx.fillText('VIEWERS: 48,200', 28, 114);
      ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#fde047';
      ctx.fillText('PUBLIC LEAGUE // CYBER TAKESHIBA', 28, 152);
      for (let i = 0; i < 24; i += 1) {
        const barH = 14 + ((i * 19 + 7) % 34);
        ctx.fillStyle = i % 3 === 0 ? '#f472b6' : '#38f6ff';
        ctx.fillRect(28 + i * 19, 224 - barH, 12, barH);
      }
    } else {
      ctx.font = '900 34px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#fde047';
      ctx.fillText('TARGET #2 BLAZE 03:00', 28, 114);
      ctx.font = '800 21px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#67e8f9';
      ctx.fillText('CYBER DISTRICT [6] // DESTRUCTIBLES [8]', 28, 152);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(28, 178, w - 56, 36);
      const barGrad = ctx.createLinearGradient(28, 0, w - 28, 0);
      barGrad.addColorStop(0.0, '#22d3ee');
      barGrad.addColorStop(0.6, '#a855f7');
      barGrad.addColorStop(1.0, '#f472b6');
      ctx.fillStyle = barGrad;
      ctx.fillRect(32, 182, (w - 64) * 0.78, 28);
      ctx.font = '900 17px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('SECTOR-02 BAYSIDE ARENA // 76m x 56m', 44, 202);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** 単位高さ y∈[0,1] の面取り済み電脳オフィスビル本体（衝突寸法 3.2m×1.4m 完全一致） */
function buildCyberBuildingUnitBodyGeometry(): THREE.BufferGeometry {
  const hw = 1.6;
  const hd = 0.7;
  const c = 0.18;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + c, -hd);
  shape.lineTo(hw - c, -hd);
  shape.lineTo(hw, -hd + c);
  shape.lineTo(hw, hd - c);
  shape.lineTo(hw - c, hd);
  shape.lineTo(-hw + c, hd);
  shape.lineTo(-hw, hd - c);
  shape.lineTo(-hw, -hd + c);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.0,
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/** 単位高さ y∈[0,1] のビル縦コーナー＆横階層ネオンエッジ枠（+4cm 分離で Z-fighting 防止） */
function buildCyberBuildingNeonEdgesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1.52, 1.52]) {
    for (const sz of [-0.74, 0.74]) {
      const col = new THREE.BoxGeometry(0.08, 0.99, 0.05);
      col.translate(sx, 0.5, sz);
      parts.push(col);
    }
  }
  for (const fy of [0.32, 0.66, 0.985]) {
    const front = new THREE.BoxGeometry(3.26, 0.025, 0.05);
    front.translate(0, fy, 0.74);
    parts.push(front);
    const back = new THREE.BoxGeometry(3.26, 0.025, 0.05);
    back.translate(0, fy, -0.74);
    parts.push(back);
  }
  return mergeSimpleGeometries(parts, true);
}

/** ビル屋上ペントハウス＋ツイン通信アンテナ＋ビーコン（非Yスケールで歪み防止） */
function buildBuildingRooftopGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cap = new THREE.BoxGeometry(2.5, 0.58, 1.02);
  cap.translate(0, 0.29, 0);
  parts.push(cap);

  const antL = new THREE.CylinderGeometry(0.04, 0.06, 2.3, 6);
  antL.translate(-0.78, 1.44, 0);
  parts.push(antL);

  const antR = new THREE.CylinderGeometry(0.035, 0.055, 1.65, 6);
  antR.translate(0.75, 1.12, 0.12);
  parts.push(antR);

  const beacon = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  beacon.translate(-0.78, 2.66, 0);
  parts.push(beacon);

  return mergeSimpleGeometries(parts, true);
}

/** 頭上高架ペデストリアンデッキ（2基・底面高度 y >= 7.75m） */
function buildSkywalkBridgeBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const span = 19.8;
  const deck = new THREE.BoxGeometry(span, 0.48, 2.1);
  deck.translate(0, 0, 0);
  parts.push(deck);

  for (const sz of [-1.02, 1.02]) {
    const rail = new THREE.BoxGeometry(span, 0.92, 0.12);
    rail.translate(0, 0.68, sz);
    parts.push(rail);
  }
  for (const tx of [-5.8, 0, 5.8]) {
    const archRib = new THREE.BoxGeometry(0.22, 1.85, 2.24);
    archRib.translate(tx, 1.15, 0);
    parts.push(archRib);
  }
  const topBeam = new THREE.BoxGeometry(span, 0.18, 2.24);
  topBeam.translate(0, 2.08, 0);
  parts.push(topBeam);

  return mergeSimpleGeometries(parts, true);
}

function buildSkywalkNeonRibGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const span = 19.6;
  for (const sz of [-1.08, 1.08]) {
    const lowerStrip = new THREE.BoxGeometry(span, 0.08, 0.08);
    lowerStrip.translate(0, -0.22, sz);
    parts.push(lowerStrip);
    const upperStrip = new THREE.BoxGeometry(span, 0.07, 0.07);
    upperStrip.translate(0, 2.08, sz);
    parts.push(upperStrip);
  }
  return mergeSimpleGeometries(parts, true);
}

/** サイバー街灯ポール＆アーム（10本 InstancedMesh） */
function buildStreetLampPoleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.CylinderGeometry(0.22, 0.28, 0.42, 8);
  base.translate(0, 0.21, 0);
  parts.push(base);

  const shaft = new THREE.CylinderGeometry(0.09, 0.13, 6.0, 8);
  shaft.translate(0, 3.2, 0);
  parts.push(shaft);

  const arm = new THREE.BoxGeometry(0.12, 0.14, 1.65);
  arm.translate(0, 6.18, 0.72);
  parts.push(arm);

  return mergeSimpleGeometries(parts, true);
}

/** 破壊可能プロップ①：電脳キオスク端末（4基） */
function buildCyberKioskGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const plinth = new THREE.BoxGeometry(1.72, 0.34, 1.15);
  plinth.translate(0, 0.17, 0);
  parts.push(plinth);

  const body = new THREE.BoxGeometry(1.42, 2.25, 0.86);
  body.translate(0, 1.46, 0);
  parts.push(body);

  const canopy = new THREE.BoxGeometry(1.88, 0.18, 1.38);
  canopy.translate(0, 2.66, 0.14);
  parts.push(canopy);

  return mergeSimpleGeometries(parts, true);
}

/** 破壊可能プロップ②：大型ガラスホロ広告塔（2基） */
function buildHoloAdTowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.CylinderGeometry(1.22, 1.42, 0.55, 8);
  base.translate(0, 0.275, 0);
  parts.push(base);

  const pillar = new THREE.CylinderGeometry(0.92, 0.92, 3.85, 6);
  pillar.translate(0, 2.48, 0);
  parts.push(pillar);

  const crown = new THREE.CylinderGeometry(1.18, 0.96, 0.34, 8);
  crown.translate(0, 4.56, 0);
  parts.push(crown);

  return mergeSimpleGeometries(parts, true);
}

/** 破壊可能プロップ③：ネオンセキュリティバリケード（2基） */
function buildNeonBarricadeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.BoxGeometry(3.05, 1.35, 0.72);
  main.translate(0, 0.675, 0);
  parts.push(main);

  for (const sx of [-1.2, 1.2]) {
    const leg = new THREE.BoxGeometry(0.42, 0.45, 1.15);
    leg.translate(sx, 0.225, 0);
    parts.push(leg);
  }
  const shieldTop = new THREE.BoxGeometry(2.68, 0.78, 0.16);
  shieldTop.translate(0, 1.72, 0);
  parts.push(shieldTop);

  return mergeSimpleGeometries(parts, true);
}

function buildDeckPerimeterFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const beamH = 0.28;
  const beamT = 0.72;

  const north = new THREE.BoxGeometry(DECK_WIDTH_X + beamT * 2, beamH, beamT);
  north.translate(0, beamH * 0.5 - 0.14, -DECK_HALF_Z - beamT * 0.5);
  parts.push(north);

  const south = new THREE.BoxGeometry(DECK_WIDTH_X + beamT * 2, beamH, beamT);
  south.translate(0, beamH * 0.5 - 0.14, DECK_HALF_Z + beamT * 0.5);
  parts.push(south);

  const west = new THREE.BoxGeometry(beamT, beamH, DECK_DEPTH_Z);
  west.translate(-DECK_HALF_X - beamT * 0.5, beamH * 0.5 - 0.14, 0);
  parts.push(west);

  const east = new THREE.BoxGeometry(beamT, beamH, DECK_DEPTH_Z);
  east.translate(DECK_HALF_X + beamT * 0.5, beamH * 0.5 - 0.14, 0);
  parts.push(east);

  for (let i = 0; i < 10; i += 1) {
    const x = -DECK_HALF_X + 3.8 + i * 7.6;
    const post = new THREE.BoxGeometry(0.14, 1.02, 0.14);
    post.translate(x, 0.51, -DECK_HALF_Z - 0.22);
    parts.push(post);
  }

  return mergeSimpleGeometries(parts, true);
}

function buildDeckNeonRailGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bayTopRail = new THREE.BoxGeometry(DECK_WIDTH_X + 0.4, 0.08, 0.08);
  bayTopRail.translate(0, 1.0, -DECK_HALF_Z - 0.22);
  parts.push(bayTopRail);

  const nLine = new THREE.BoxGeometry(DECK_WIDTH_X, 0.05, 0.12);
  nLine.translate(0, 0.04, -DECK_HALF_Z - 0.08);
  parts.push(nLine);

  const sLine = new THREE.BoxGeometry(DECK_WIDTH_X, 0.05, 0.12);
  sLine.translate(0, 0.04, DECK_HALF_Z + 0.08);
  parts.push(sLine);

  const wLine = new THREE.BoxGeometry(0.12, 0.05, DECK_DEPTH_Z);
  wLine.translate(-DECK_HALF_X - 0.08, 0.04, 0);
  parts.push(wLine);

  const eLine = new THREE.BoxGeometry(0.12, 0.05, DECK_DEPTH_Z);
  eLine.translate(DECK_HALF_X + 0.08, 0.04, 0);
  parts.push(eLine);

  return mergeSimpleGeometries(parts, true);
}

function buildLightBoundaryWallsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wallY = BOUNDARY_WALL_HEIGHT * 0.5 + 0.03;
  const pad = 0.14;

  const north = new THREE.PlaneGeometry(DECK_WIDTH_X + pad * 2, BOUNDARY_WALL_HEIGHT);
  north.translate(0, wallY, -DECK_HALF_Z - pad);
  parts.push(north);

  const south = new THREE.PlaneGeometry(DECK_WIDTH_X + pad * 2, BOUNDARY_WALL_HEIGHT);
  south.rotateY(Math.PI);
  south.translate(0, wallY, DECK_HALF_Z + pad);
  parts.push(south);

  const west = new THREE.PlaneGeometry(DECK_DEPTH_Z + pad * 2, BOUNDARY_WALL_HEIGHT);
  west.rotateY(Math.PI * 0.5);
  west.translate(-DECK_HALF_X - pad, wallY, 0);
  parts.push(west);

  const east = new THREE.PlaneGeometry(DECK_DEPTH_Z + pad * 2, BOUNDARY_WALL_HEIGHT);
  east.rotateY(-Math.PI * 0.5);
  east.translate(DECK_HALF_X + pad, wallY, 0);
  parts.push(east);

  return mergeSimpleGeometries(parts, true);
}

function buildYurikamomeViaductGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const deckSpan = new THREE.BoxGeometry(5.2, 0.95, 132.0);
  deckSpan.translate(-46.5, 8.4, -10.0);
  parts.push(deckSpan);

  for (const dx of [-2.45, 2.45]) {
    const wall = new THREE.BoxGeometry(0.32, 0.85, 132.0);
    wall.translate(-46.5 + dx, 9.25, -10.0);
    parts.push(wall);
  }
  for (let i = 0; i < 8; i += 1) {
    const z = -66 + i * 16.5;
    const pier = new THREE.BoxGeometry(1.5, 13.0, 1.5);
    pier.translate(-46.5, 1.9, z);
    parts.push(pier);
  }
  return mergeSimpleGeometries(parts, true);
}

function buildRainbowBridgeSilhouetteGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bridgeZ = -138.0;
  const spanLen = 196.0;
  const deckY = 14.0;
  const towerH = 44.0;

  const upperDeck = new THREE.BoxGeometry(spanLen, 1.6, 4.2);
  upperDeck.translate(0, deckY, bridgeZ);
  parts.push(upperDeck);

  for (const tx of [-46.0, 46.0]) {
    for (const dz of [-3.4, 3.4]) {
      const col = new THREE.BoxGeometry(2.8, towerH, 2.2);
      col.translate(tx, BAY_WATER_Y + towerH * 0.5, bridgeZ + dz);
      parts.push(col);
    }
    for (const cy of [deckY + 8.0, deckY + 18.0, BAY_WATER_Y + towerH - 2.0]) {
      const cross = new THREE.BoxGeometry(2.4, 1.8, 8.2);
      cross.translate(tx, cy, bridgeZ);
      parts.push(cross);
    }
  }

  const topY = BAY_WATER_Y + towerH - 1.5;
  const cableSegments: ReadonlyArray<readonly [number, number, number, number]> = [
    [-96, deckY + 1.5, -46, topY],
    [-46, topY, -22, deckY + 9.0],
    [-22, deckY + 9.0, 0, deckY + 3.2],
    [0, deckY + 3.2, 22, deckY + 9.0],
    [22, deckY + 9.0, 46, topY],
    [46, topY, 96, deckY + 1.5],
  ];
  for (let i = 0; i < cableSegments.length; i += 1) {
    const [x0, y0, x1, y1] = cableSegments[i];
    const segDx = x1 - x0;
    const segDy = y1 - y0;
    const len = Math.hypot(segDx, segDy);
    const angle = Math.atan2(segDy, segDx);
    const cable = new THREE.BoxGeometry(len, 0.72, 0.72);
    cable.rotateZ(angle);
    cable.translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, bridgeZ);
    parts.push(cable);
  }
  return mergeSimpleGeometries(parts, true);
}

function buildHoloMonitorFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const w = 24.4;
  const h = 9.9;
  const barT = 0.28;

  const top = new THREE.BoxGeometry(w, barT, 0.22);
  top.translate(0, h * 0.5, 0);
  parts.push(top);

  const bottom = new THREE.BoxGeometry(w, barT, 0.22);
  bottom.translate(0, -h * 0.5, 0);
  parts.push(bottom);

  const left = new THREE.BoxGeometry(barT, h, 0.22);
  left.translate(-w * 0.5, 0, 0);
  parts.push(left);

  const right = new THREE.BoxGeometry(barT, h, 0.22);
  right.translate(w * 0.5, 0, 0);
  parts.push(right);

  return mergeSimpleGeometries(parts, true);
}

export function createVrCyberTakeshibaStage(
  parent: THREE.Object3D,
  maxAnisotropy: number,
): VrCyberTakeshibaStageHandle {
  const anisotropy = clampAnisotropy(maxAnisotropy);
  const arenaDef = VR_STAGE_ARENA_DEFINITIONS.sector02_cyber_takeshiba;

  const root = new THREE.Group();
  root.name = 'ZeroFrontierCyberTakeshibaStageRoot';
  root.visible = false;
  parent.add(root);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];
  const disposableInstancedMeshes: THREE.InstancedMesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposableGeometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    disposableMaterials.push(mat);
    return mat;
  };
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    disposableTextures.push(tex);
    return tex;
  };
  const trackInst = (inst: THREE.InstancedMesh): THREE.InstancedMesh => {
    inst.castShadow = false;
    inst.receiveShadow = false;
    disposableInstancedMeshes.push(inst);
    return inst;
  };

  // =========================================================================
  // 0. 独立 CollisionWorld（76m×56m 4辺外周壁 ＋ 主ビル 6棟 OBB ＋ 破壊物 8基動的コライダー）
  // =========================================================================
  const collisionWorld = new CollisionWorld(
    44,
    {
      minX: arenaDef.minX - 0.5,
      maxX: arenaDef.maxX + 0.5,
      minZ: arenaDef.minZ - 0.5,
      maxZ: arenaDef.maxZ + 0.5,
    },
    false,
  );
  const removeGroundProvider = collisionWorld.addGroundHeightProvider(
    () => arenaDef.floorY,
  );

  const wallT = 1.6;
  const wallH = 6.0;
  collisionWorld.upsertCollider(
    's02_wall_north',
    0,
    -DECK_HALF_Z - wallT * 0.5,
    DECK_WIDTH_X + wallT * 2,
    wallT,
    0,
    0,
    wallH,
  );
  collisionWorld.upsertCollider(
    's02_wall_south',
    0,
    DECK_HALF_Z + wallT * 0.5,
    DECK_WIDTH_X + wallT * 2,
    wallT,
    0,
    0,
    wallH,
  );
  collisionWorld.upsertCollider(
    's02_wall_west',
    -DECK_HALF_X - wallT * 0.5,
    0,
    wallT,
    DECK_DEPTH_Z + wallT * 2,
    0,
    0,
    wallH,
  );
  collisionWorld.upsertCollider(
    's02_wall_east',
    DECK_HALF_X + wallT * 0.5,
    0,
    wallT,
    DECK_DEPTH_Z + wallT * 2,
    0,
    0,
    wallH,
  );

  // 主ビル棟 6 棟 OBB（高さ 9.5m〜15.5m・フットプリントは純粋定義と 0mm 同期）
  for (let i = 0; i < SECTOR02_COVER_MONOLITHS.length; i += 1) {
    const m = SECTOR02_COVER_MONOLITHS[i];
    collisionWorld.upsertCollider(
      m.id,
      m.x,
      m.z,
      m.widthX,
      m.depthZ,
      0,
      0,
      m.heightY,
    );
  }

  const propColliderRemoved: boolean[] = SECTOR02_DESTRUCTIBLE_PROPS.map(
    () => false,
  );
  const upsertAllDestructibleColliders = (): void => {
    for (let i = 0; i < SECTOR02_DESTRUCTIBLE_PROPS.length; i += 1) {
      const p = SECTOR02_DESTRUCTIBLE_PROPS[i];
      const span = p.collisionRadiusM * 1.65;
      collisionWorld.upsertCollider(
        p.id,
        p.x,
        p.z,
        span,
        span,
        p.rotY ?? 0,
        0,
        Math.max(2.2, p.aimHeightM * 1.4),
      );
      propColliderRemoved[i] = false;
    }
  };
  upsertAllDestructibleColliders();

  // =========================================================================
  // 1. 専用軽量ライティング（追加 PointLight 0 基・castShadow = false）
  // =========================================================================
  const stageLights: THREE.Light[] = [];

  const hemiLight = new THREE.HemisphereLight(0xa5d8ff, 0x162148, 1.38);
  hemiLight.position.set(0, 34, 0);
  hemiLight.visible = false;
  root.add(hemiLight);
  stageLights.push(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.35);
  keyLight.position.set(22, 32, 26);
  keyLight.target.position.set(0, 0, 0);
  keyLight.castShadow = false;
  keyLight.visible = false;
  root.add(keyLight);
  root.add(keyLight.target);
  stageLights.push(keyLight);

  const magentaRimLight = new THREE.DirectionalLight(0xd946ef, 0.55);
  magentaRimLight.position.set(-28, 16, -24);
  magentaRimLight.target.position.set(0, 1, 0);
  magentaRimLight.castShadow = false;
  magentaRimLight.visible = false;
  root.add(magentaRimLight);
  root.add(magentaRimLight.target);
  stageLights.push(magentaRimLight);

  const scratchObj = new THREE.Object3D();
  const scratchColor = new THREE.Color();
  const colorWhite = new THREE.Color(0xffffff);
  const colorHitFlash = new THREE.Color(0xffedd5);
  const colorBuildingCyan = new THREE.Color(0x38f6ff);
  const colorBuildingMagenta = new THREE.Color(0xe879f9);
  const colorPadReady = new THREE.Color(0x38f6ff);
  const colorPadBurst = new THREE.Color(0xfef08a);
  const colorPadCooldown = new THREE.Color(0x3b4d7a);

  // =========================================================================
  // 2. 第1層：大通り＆中央交差点床面（76m×56m）・外周フレーム・海側手すり
  // =========================================================================
  const deckTex = createCyberDeckTextures(anisotropy);
  trackTex(deckTex.map);
  trackTex(deckTex.roughnessMap);
  trackTex(deckTex.emissiveMap);

  // DC #1: 戦闘デッキ床（電脳大通り・横断歩道・路肩ネオンライン）
  const deckFloorGeo = trackGeo(new THREE.PlaneGeometry(DECK_WIDTH_X, DECK_DEPTH_Z));
  deckFloorGeo.rotateX(-Math.PI * 0.5);
  const deckFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: deckTex.map,
      roughnessMap: deckTex.roughnessMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: deckTex.emissiveMap,
      emissiveIntensity: 0.48,
      roughness: 0.76,
      metalness: 0.14,
      envMapIntensity: 0.76,
    }),
  );
  const deckFloorMesh = new THREE.Mesh(deckFloorGeo, deckFloorMat);
  deckFloorMesh.position.set(0, 0, 0);
  deckFloorMesh.castShadow = false;
  deckFloorMesh.receiveShadow = false;
  root.add(deckFloorMesh);

  const darkMetalTex = trackTex(
    createTechArmorTexture(anisotropy, '#101a38', '#17254d', '#38bdf8'),
  );
  // DC #2: 外周フレーム＆海側手すり支柱
  const deckFrameGeo = trackGeo(buildDeckPerimeterFrameGeometry());
  const deckFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      map: darkMetalTex,
      roughness: 0.52,
      metalness: 0.42,
      envMapIntensity: 0.82,
    }),
  );
  const deckFrameMesh = new THREE.Mesh(deckFrameGeo, deckFrameMat);
  deckFrameMesh.castShadow = false;
  deckFrameMesh.receiveShadow = false;
  root.add(deckFrameMesh);

  // DC #3: 海側ネオン手すり＆外周ガイドライン
  const deckNeonGeo = trackGeo(buildDeckNeonRailGeometry());
  const deckNeonMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38f6ff,
      blending: THREE.NormalBlending,
    }),
  );
  const deckNeonMesh = new THREE.Mesh(deckNeonGeo, deckNeonMat);
  deckNeonMesh.castShadow = false;
  deckNeonMesh.receiveShadow = false;
  root.add(deckNeonMesh);

  // =========================================================================
  // 3. 第2層：主ビル棟 6 棟（9.5m〜15.5m）＋破壊可能外壁ネオンパネル 6 枚
  // =========================================================================
  const buildingTex = createCyberBuildingFacadeTextures(anisotropy);
  trackTex(buildingTex.map);
  trackTex(buildingTex.emissiveMap);

  const buildingBodyGeo = trackGeo(buildCyberBuildingUnitBodyGeometry());
  const buildingBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      map: buildingTex.map,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: buildingTex.emissiveMap,
      emissiveIntensity: 0.72,
      roughness: 0.46,
      metalness: 0.38,
      envMapIntensity: 0.85,
    }),
  );
  // DC #4: 主ビル本体 6 棟
  const buildingBodyInst = trackInst(
    new THREE.InstancedMesh(
      buildingBodyGeo,
      buildingBodyMat,
      SECTOR02_COVER_MONOLITHS.length,
    ),
  );

  // DC #5: 主ビル縦横ネオンエッジ枠 6 棟
  const buildingEdgeGeo = trackGeo(buildCyberBuildingNeonEdgesGeometry());
  const buildingEdgeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.NormalBlending,
    }),
  );
  const buildingNeonEdgeInst = trackInst(
    new THREE.InstancedMesh(
      buildingEdgeGeo,
      buildingEdgeMat,
      SECTOR02_COVER_MONOLITHS.length,
    ),
  );

  // DC #6: 主ビル屋上ペントハウス＋ツインアンテナ＋ビーコン 6 棟
  const buildingRoofGeo = trackGeo(buildBuildingRooftopGeometry());
  const buildingRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: darkMetalTex,
      roughness: 0.5,
      metalness: 0.45,
      envMapIntensity: 0.82,
    }),
  );
  const buildingRooftopInst = trackInst(
    new THREE.InstancedMesh(
      buildingRoofGeo,
      buildingRoofMat,
      SECTOR02_COVER_MONOLITHS.length,
    ),
  );

  for (let i = 0; i < SECTOR02_COVER_MONOLITHS.length; i += 1) {
    const m = SECTOR02_COVER_MONOLITHS[i];
    scratchObj.position.set(m.x, 0, m.z);
    scratchObj.rotation.set(0, 0, 0);
    scratchObj.scale.set(1, m.heightY, 1);
    scratchObj.updateMatrix();
    buildingBodyInst.setMatrixAt(i, scratchObj.matrix);
    buildingNeonEdgeInst.setMatrixAt(i, scratchObj.matrix);
    buildingNeonEdgeInst.setColorAt(
      i,
      i === 2 || i === 3 ? colorBuildingMagenta : colorBuildingCyan,
    );

    scratchObj.position.set(m.x, m.heightY, m.z);
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    buildingRooftopInst.setMatrixAt(i, scratchObj.matrix);
  }
  buildingBodyInst.instanceMatrix.needsUpdate = true;
  buildingNeonEdgeInst.instanceMatrix.needsUpdate = true;
  if (buildingNeonEdgeInst.instanceColor) {
    buildingNeonEdgeInst.instanceColor.needsUpdate = true;
  }
  buildingRooftopInst.instanceMatrix.needsUpdate = true;
  root.add(buildingBodyInst);
  root.add(buildingNeonEdgeInst);
  root.add(buildingRooftopInst);

  // DC #7: 破壊可能な外壁ネオン看板／ガラスパネル 6 枚
  const facadeSignTex = trackTex(createCyberNeonSignTexture(anisotropy));
  const facadePanelGeo = trackGeo(new THREE.BoxGeometry(2.4, 2.1, 0.08));
  const facadePanelMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: facadeSignTex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.NormalBlending,
    }),
  );
  const facadePanelInst = trackInst(
    new THREE.InstancedMesh(
      facadePanelGeo,
      facadePanelMat,
      SECTOR02_FACADE_PANELS.length,
    ),
  );
  root.add(facadePanelInst);

  // =========================================================================
  // 4. 市街地臨場感パーツ：頭上高架アーチ 2 基 & サイバー街灯 10 本（すべて非衝突）
  // =========================================================================
  // DC #8: 頭上高架連絡橋デッキ本体 2 基（y = 8.0m）
  const skywalkBodyGeo = trackGeo(buildSkywalkBridgeBodyGeometry());
  const skywalkBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      map: darkMetalTex,
      roughness: 0.5,
      metalness: 0.42,
      envMapIntensity: 0.82,
    }),
  );
  const skywalkBodyInst = trackInst(
    new THREE.InstancedMesh(skywalkBodyGeo, skywalkBodyMat, 2),
  );
  // DC #9: 頭上高架ネオンリブ 2 基
  const skywalkNeonGeo = trackGeo(buildSkywalkNeonRibGeometry());
  const skywalkNeonMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.NormalBlending,
    }),
  );
  const skywalkNeonInst = trackInst(
    new THREE.InstancedMesh(skywalkNeonGeo, skywalkNeonMat, 2),
  );
  const skywalkZs = [8.5, -13.5];
  for (let i = 0; i < skywalkZs.length; i += 1) {
    scratchObj.position.set(0, 8.0, skywalkZs[i]);
    scratchObj.rotation.set(0, 0, 0);
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    skywalkBodyInst.setMatrixAt(i, scratchObj.matrix);
    skywalkNeonInst.setMatrixAt(i, scratchObj.matrix);
    skywalkNeonInst.setColorAt(
      i,
      i === 0 ? colorBuildingCyan : colorBuildingMagenta,
    );
  }
  skywalkBodyInst.instanceMatrix.needsUpdate = true;
  skywalkNeonInst.instanceMatrix.needsUpdate = true;
  if (skywalkNeonInst.instanceColor) skywalkNeonInst.instanceColor.needsUpdate = true;
  root.add(skywalkBodyInst);
  root.add(skywalkNeonInst);

  // DC #10: サイバー街灯ポール 10 本
  const lampPoleGeo = trackGeo(buildStreetLampPoleGeometry());
  const lampPoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: darkMetalTex,
      roughness: 0.45,
      metalness: 0.52,
      envMapIntensity: 0.86,
    }),
  );
  const streetLampPoleInst = trackInst(
    new THREE.InstancedMesh(lampPoleGeo, lampPoleMat, STREET_LAMP_SPECS.length),
  );
  // DC #11: 街灯 LED ヘッド 10 本
  const lampGlowGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.1, 0.72));
  const lampGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.NormalBlending,
    }),
  );
  const streetLampGlowInst = trackInst(
    new THREE.InstancedMesh(lampGlowGeo, lampGlowMat, STREET_LAMP_SPECS.length),
  );
  for (let i = 0; i < STREET_LAMP_SPECS.length; i += 1) {
    const l = STREET_LAMP_SPECS[i];
    scratchObj.position.set(l.x, 0, l.z);
    scratchObj.rotation.set(0, l.rotY, 0);
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    streetLampPoleInst.setMatrixAt(i, scratchObj.matrix);

    const headX = l.x + Math.sin(l.rotY) * 1.15;
    const headZ = l.z + Math.cos(l.rotY) * 1.15;
    scratchObj.position.set(headX, 6.08, headZ);
    scratchObj.updateMatrix();
    streetLampGlowInst.setMatrixAt(i, scratchObj.matrix);
    streetLampGlowInst.setColorAt(
      i,
      i >= 8 ? colorBuildingMagenta : colorBuildingCyan,
    );
  }
  streetLampPoleInst.instanceMatrix.needsUpdate = true;
  streetLampGlowInst.instanceMatrix.needsUpdate = true;
  if (streetLampGlowInst.instanceColor) {
    streetLampGlowInst.instanceColor.needsUpdate = true;
  }
  root.add(streetLampPoleInst);
  root.add(streetLampGlowInst);

  // =========================================================================
  // 5. 破壊可能建造物 8 基（キオスク 4 / ガラス広告塔 2 / バリケード 2）＋ 瓦礫飛散プール 32 片
  // =========================================================================
  const kioskTex = trackTex(
    createTechArmorTexture(anisotropy, '#112247', '#1e3a6d', '#38f6ff'),
  );
  const holoTowerTex = trackTex(
    createTechArmorTexture(anisotropy, '#24144b', '#3b1f75', '#e879f9'),
  );
  const barricadeTex = trackTex(createBarricadeHazardTexture(anisotropy));

  // DC #12: 電脳キオスク端末 4 基
  const kioskGeo = trackGeo(buildCyberKioskGeometry());
  const kioskMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: kioskTex,
      roughness: 0.42,
      metalness: 0.32,
      envMapIntensity: 0.85,
    }),
  );
  const destructibleKioskInst = trackInst(
    new THREE.InstancedMesh(kioskGeo, kioskMat, KIOSK_SPECS.length),
  );
  root.add(destructibleKioskInst);

  // DC #13: 大型ガラスホロ広告塔 2 基
  const holoTowerGeo = trackGeo(buildHoloAdTowerGeometry());
  const holoTowerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: holoTowerTex,
      emissive: new THREE.Color(0xc026d3),
      emissiveMap: holoTowerTex,
      emissiveIntensity: 0.46,
      roughness: 0.25,
      metalness: 0.22,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 0.88,
    }),
  );
  const destructibleHoloTowerInst = trackInst(
    new THREE.InstancedMesh(holoTowerGeo, holoTowerMat, HOLO_TOWER_SPECS.length),
  );
  root.add(destructibleHoloTowerInst);

  // DC #14: ネオンセキュリティバリケード 2 基
  const barricadeGeo = trackGeo(buildNeonBarricadeGeometry());
  const barricadeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barricadeTex,
      roughness: 0.56,
      metalness: 0.36,
      envMapIntensity: 0.82,
    }),
  );
  const destructibleBarricadeInst = trackInst(
    new THREE.InstancedMesh(barricadeGeo, barricadeMat, BARRICADE_SPECS.length),
  );
  root.add(destructibleBarricadeInst);

  // DC #15: 事前確保 瓦礫飛散プール（最大 32 破片・使い回し）
  const debrisGeo = trackGeo(new THREE.DodecahedronGeometry(0.28, 0));
  const debrisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: darkMetalTex,
      roughness: 0.55,
      metalness: 0.42,
      envMapIntensity: 0.8,
    }),
  );
  const debrisInst = trackInst(
    new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS_PIECES),
  );
  const debrisSlots: DebrisSlot[] = [];
  for (let i = 0; i < MAX_DEBRIS_PIECES; i += 1) {
    debrisSlots.push({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      baseScale: 0,
      ageSec: 0,
      lifeSec: 1.0,
    });
    scratchObj.position.set(0, -10, 0);
    scratchObj.scale.set(0, 0, 0);
    scratchObj.updateMatrix();
    debrisInst.setMatrixAt(i, scratchObj.matrix);
    debrisInst.setColorAt(i, colorBuildingCyan);
  }
  debrisInst.instanceMatrix.needsUpdate = true;
  if (debrisInst.instanceColor) debrisInst.instanceColor.needsUpdate = true;
  root.add(debrisInst);

  const resetDestructibleVisuals = (): void => {
    for (let i = 0; i < KIOSK_SPECS.length; i += 1) {
      const k = KIOSK_SPECS[i];
      scratchObj.position.set(k.x, k.y, k.z);
      scratchObj.rotation.set(0, k.rotY ?? 0, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      destructibleKioskInst.setMatrixAt(i, scratchObj.matrix);
      destructibleKioskInst.setColorAt(i, colorWhite);
    }
    destructibleKioskInst.instanceMatrix.needsUpdate = true;
    if (destructibleKioskInst.instanceColor) {
      destructibleKioskInst.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < HOLO_TOWER_SPECS.length; i += 1) {
      const h = HOLO_TOWER_SPECS[i];
      scratchObj.position.set(h.x, h.y, h.z);
      scratchObj.rotation.set(0, h.rotY ?? 0, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      destructibleHoloTowerInst.setMatrixAt(i, scratchObj.matrix);
      destructibleHoloTowerInst.setColorAt(i, colorWhite);
    }
    destructibleHoloTowerInst.instanceMatrix.needsUpdate = true;
    if (destructibleHoloTowerInst.instanceColor) {
      destructibleHoloTowerInst.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < BARRICADE_SPECS.length; i += 1) {
      const b = BARRICADE_SPECS[i];
      scratchObj.position.set(b.x, b.y, b.z);
      scratchObj.rotation.set(0, b.rotY ?? 0, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      destructibleBarricadeInst.setMatrixAt(i, scratchObj.matrix);
      destructibleBarricadeInst.setColorAt(i, colorWhite);
    }
    destructibleBarricadeInst.instanceMatrix.needsUpdate = true;
    if (destructibleBarricadeInst.instanceColor) {
      destructibleBarricadeInst.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < SECTOR02_FACADE_PANELS.length; i += 1) {
      const p = SECTOR02_FACADE_PANELS[i];
      scratchObj.position.set(p.x, p.y, p.z);
      scratchObj.rotation.set(0, p.rotY ?? 0, 0);
      scratchObj.scale.set(1, 1, 1);
      scratchObj.updateMatrix();
      facadePanelInst.setMatrixAt(i, scratchObj.matrix);
      facadePanelInst.setColorAt(i, colorWhite);
    }
    facadePanelInst.instanceMatrix.needsUpdate = true;
    if (facadePanelInst.instanceColor) {
      facadePanelInst.instanceColor.needsUpdate = true;
    }
  };
  resetDestructibleVisuals();

  // インデックス引き用マップ（初期化時1回のみ確保）
  const kioskIndexById = new Map<string, number>();
  KIOSK_SPECS.forEach((s, idx) => kioskIndexById.set(s.id, idx));
  const holoIndexById = new Map<string, number>();
  HOLO_TOWER_SPECS.forEach((s, idx) => holoIndexById.set(s.id, idx));
  const barricadeIndexById = new Map<string, number>();
  BARRICADE_SPECS.forEach((s, idx) => barricadeIndexById.set(s.id, idx));
  const facadeIndexById = new Map<string, number>();
  SECTOR02_FACADE_PANELS.forEach((s, idx) => facadeIndexById.set(s.id, idx));
  const propColliderIndexById = new Map<string, number>();
  SECTOR02_DESTRUCTIBLE_PROPS.forEach((s, idx) =>
    propColliderIndexById.set(s.id, idx),
  );

  let debrisCursor = 0;
  let debrisSeed = 1337;
  const nextRand01 = (): number => {
    debrisSeed = (debrisSeed * 1664525 + 1013904223) >>> 0;
    return debrisSeed / 4294967296;
  };

  // =========================================================================
  // 6. 戦術ブーストパッド 4 基
  // =========================================================================
  const padCount = SECTOR02_BOOST_PADS.length;

  // DC #16: ブーストパッド外周ベースカラー
  const padBaseGeo = trackGeo(new THREE.CylinderGeometry(2.15, 2.35, 0.08, 24, 1, true));
  const padBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: darkMetalTex,
      roughness: 0.44,
      metalness: 0.5,
      side: THREE.DoubleSide,
      envMapIntensity: 0.85,
    }),
  );
  const padBaseInst = trackInst(
    new THREE.InstancedMesh(padBaseGeo, padBaseMat, padCount),
  );

  // DC #17: ブーストパッド多重回転リング
  const padRingGeo = trackGeo(new THREE.RingGeometry(1.52, 2.02, 28));
  padRingGeo.rotateX(-Math.PI * 0.5);
  const padRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.84,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const padRingInst = trackInst(
    new THREE.InstancedMesh(padRingGeo, padRingMat, padCount),
  );

  // DC #18: ブーストパッド中央加速シェブロン円盤
  const padArrowTex = trackTex(createBoostPadArrowTexture(anisotropy));
  const padArrowGeo = trackGeo(new THREE.PlaneGeometry(3.2, 3.2));
  padArrowGeo.rotateX(-Math.PI * 0.5);
  const padArrowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: padArrowTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const padArrowInst = trackInst(
    new THREE.InstancedMesh(padArrowGeo, padArrowMat, padCount),
  );

  const padReadyFlags: boolean[] = [];
  const padCooldownNorms: number[] = [];
  const padPulseFlags: number[] = [];

  for (let i = 0; i < padCount; i += 1) {
    const pad = SECTOR02_BOOST_PADS[i];
    padReadyFlags.push(true);
    padCooldownNorms.push(0);
    padPulseFlags.push(0);

    scratchObj.position.set(pad.x, 0.04, pad.z);
    scratchObj.rotation.set(0, 0, 0);
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    padBaseInst.setMatrixAt(i, scratchObj.matrix);

    scratchObj.position.set(pad.x, 0.055, pad.z);
    scratchObj.updateMatrix();
    padRingInst.setMatrixAt(i, scratchObj.matrix);
    padRingInst.setColorAt(i, colorPadReady);

    const toCenterYaw = Math.atan2(-pad.x, -pad.z);
    scratchObj.position.set(pad.x, 0.085, pad.z);
    scratchObj.rotation.set(0, toCenterYaw, 0);
    scratchObj.updateMatrix();
    padArrowInst.setMatrixAt(i, scratchObj.matrix);
    padArrowInst.setColorAt(i, colorPadReady);
  }
  padBaseInst.instanceMatrix.needsUpdate = true;
  padRingInst.instanceMatrix.needsUpdate = true;
  padArrowInst.instanceMatrix.needsUpdate = true;
  if (padRingInst.instanceColor) padRingInst.instanceColor.needsUpdate = true;
  if (padArrowInst.instanceColor) padArrowInst.instanceColor.needsUpdate = true;
  root.add(padBaseInst);
  root.add(padRingInst);
  root.add(padArrowInst);

  // =========================================================================
  // 7. 境界壁・竹芝遠景・ゆりかもめ・東京湾・レインボーブリッジ・上空ホロ 2 面（y = 27.5m）
  // =========================================================================
  // DC #19: 光の六角グリッド境界壁
  const boundaryTex = trackTex(createBoundaryWallHexTexture(anisotropy));
  const boundaryGeo = trackGeo(buildLightBoundaryWallsGeometry());
  const boundaryMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: boundaryTex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const boundaryWallMesh = new THREE.Mesh(boundaryGeo, boundaryMat);
  boundaryWallMesh.castShadow = false;
  boundaryWallMesh.receiveShadow = false;
  root.add(boundaryWallMesh);

  // DC #20: 竹芝ポートシティ風高層ビル群（本体）
  const skylineBodyTex = trackTex(
    createTechArmorTexture(anisotropy, '#0b122b', '#121d42', '#1e3a6d'),
  );
  const towerUnitGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const skylineBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: skylineBodyTex,
      roughness: 0.72,
      metalness: 0.24,
      envMapIntensity: 0.7,
    }),
  );
  const skylineBodyInst = trackInst(
    new THREE.InstancedMesh(
      towerUnitGeo,
      skylineBodyMat,
      SKYLINE_TOWER_SPECS.length,
    ),
  );

  // DC #21: 高層ビル ネオン窓帯
  const skylineWindowTex = trackTex(createSkylineWindowBandTexture(anisotropy));
  const skylineWindowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: skylineWindowTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const skylineWindowInst = trackInst(
    new THREE.InstancedMesh(
      towerUnitGeo,
      skylineWindowMat,
      SKYLINE_TOWER_SPECS.length,
    ),
  );

  for (let i = 0; i < SKYLINE_TOWER_SPECS.length; i += 1) {
    const t = SKYLINE_TOWER_SPECS[i];
    const baseY = BAY_WATER_Y + t.height * 0.5;
    scratchObj.position.set(t.x, baseY, t.z);
    scratchObj.rotation.set(0, t.rotY, 0);
    scratchObj.scale.set(t.width, t.height, t.depth);
    scratchObj.updateMatrix();
    skylineBodyInst.setMatrixAt(i, scratchObj.matrix);

    scratchObj.scale.set(t.width + 0.28, t.height + 0.14, t.depth + 0.28);
    scratchObj.updateMatrix();
    skylineWindowInst.setMatrixAt(i, scratchObj.matrix);
    scratchColor.setHex(t.windowTintHex);
    skylineWindowInst.setColorAt(i, scratchColor);
  }
  skylineBodyInst.instanceMatrix.needsUpdate = true;
  skylineWindowInst.instanceMatrix.needsUpdate = true;
  if (skylineWindowInst.instanceColor) {
    skylineWindowInst.instanceColor.needsUpdate = true;
  }
  root.add(skylineBodyInst);
  root.add(skylineWindowInst);

  // DC #22: ゆりかもめ風高架デッキ＆橋脚
  const viaductGeo = trackGeo(buildYurikamomeViaductGeometry());
  const viaductMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      map: skylineBodyTex,
      roughness: 0.78,
      metalness: 0.2,
      envMapIntensity: 0.65,
    }),
  );
  const viaductMesh = new THREE.Mesh(viaductGeo, viaductMat);
  viaductMesh.castShadow = false;
  viaductMesh.receiveShadow = false;
  root.add(viaductMesh);

  // DC #23: ゆりかもめ風データライトトレイン
  const lightTrainGeo = trackGeo(new THREE.BoxGeometry(2.6, 1.35, 16.5));
  const lightTrainMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.88,
      blending: THREE.NormalBlending,
    }),
  );
  const lightTrainMesh = new THREE.Mesh(lightTrainGeo, lightTrainMat);
  lightTrainMesh.position.set(-46.5, 9.7, -10.0);
  lightTrainMesh.castShadow = false;
  lightTrainMesh.receiveShadow = false;
  root.add(lightTrainMesh);

  // DC #24: 東京湾データ波面グリッド
  const bayWaveTex = trackTex(createBayDataWaveTexture(anisotropy));
  const bayWaterGeo = trackGeo(new THREE.PlaneGeometry(420, 320));
  bayWaterGeo.rotateX(-Math.PI * 0.5);
  const bayWaterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: bayWaveTex,
      blending: THREE.NormalBlending,
    }),
  );
  const bayWaterMesh = new THREE.Mesh(bayWaterGeo, bayWaterMat);
  bayWaterMesh.position.set(0, BAY_WATER_Y, -42);
  bayWaterMesh.castShadow = false;
  bayWaterMesh.receiveShadow = false;
  root.add(bayWaterMesh);

  // DC #25: 遠景レインボーブリッジ風シルエット
  const bridgeGeo = trackGeo(buildRainbowBridgeSilhouetteGeometry());
  const bridgeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.62,
      blending: THREE.NormalBlending,
    }),
  );
  const bridgeMesh = new THREE.Mesh(bridgeGeo, bridgeMat);
  bridgeMesh.castShadow = false;
  bridgeMesh.receiveShadow = false;
  root.add(bridgeMesh);

  // DC #26 & #27: 上空巨大ホロモニター 2 面（HUD 被り解消のため y = 27.5m へ引き上げ）
  const holoLiveTex = trackTex(createSkyHoloMonitorTexture(anisotropy, 'live'));
  const holoTargetTex = trackTex(createSkyHoloMonitorTexture(anisotropy, 'target'));
  const holoPlaneGeo = trackGeo(new THREE.PlaneGeometry(24.0, 9.5));

  const holoLiveMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: holoLiveTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const holoLiveMesh = new THREE.Mesh(holoPlaneGeo, holoLiveMat);
  holoLiveMesh.position.set(-20.0, SKY_HOLO_BASE_Y, -42.0);
  holoLiveMesh.rotation.set(0.18, 0.24, 0, 'YXZ');
  holoLiveMesh.castShadow = false;
  holoLiveMesh.receiveShadow = false;
  root.add(holoLiveMesh);

  const holoTargetMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: holoTargetTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const holoTargetMesh = new THREE.Mesh(holoPlaneGeo, holoTargetMat);
  holoTargetMesh.position.set(20.0, SKY_HOLO_BASE_Y, -42.0);
  holoTargetMesh.rotation.set(0.18, -0.24, 0, 'YXZ');
  holoTargetMesh.castShadow = false;
  holoTargetMesh.receiveShadow = false;
  root.add(holoTargetMesh);

  // DC #28: 上空ホロモニター外枠（2面 InstancedMesh）
  const holoFrameGeo = trackGeo(buildHoloMonitorFrameGeometry());
  const holoFrameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38f6ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.NormalBlending,
    }),
  );
  const holoFrameInst = trackInst(
    new THREE.InstancedMesh(holoFrameGeo, holoFrameMat, 2),
  );
  const syncHoloFrameTransforms = (bobOffsetY: number): void => {
    scratchObj.position.set(-20.0, SKY_HOLO_BASE_Y + bobOffsetY, -42.0);
    scratchObj.rotation.set(0.18, 0.24, 0, 'YXZ');
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    holoFrameInst.setMatrixAt(0, scratchObj.matrix);

    scratchObj.position.set(20.0, SKY_HOLO_BASE_Y - bobOffsetY * 0.85, -42.0);
    scratchObj.rotation.set(0.18, -0.24, 0, 'YXZ');
    scratchObj.updateMatrix();
    holoFrameInst.setMatrixAt(1, scratchObj.matrix);
    holoFrameInst.instanceMatrix.needsUpdate = true;
  };
  syncHoloFrameTransforms(0);
  root.add(holoFrameInst);

  // =========================================================================
  // 8. ランタイム制御（update / syncDestructibleStates / spawnDestructionDebris / reset / dispose）
  // =========================================================================
  let isActive = false;
  let isDisposed = false;
  let elapsedSec = 0;

  const setActive = (active: boolean): void => {
    if (isDisposed) return;
    isActive = active;
    root.visible = active;
    for (let i = 0; i < stageLights.length; i += 1) {
      stageLights[i].visible = active;
    }
    if (active) {
      root.updateMatrixWorld(true);
    }
  };

  const clearDebrisPool = (): void => {
    for (let i = 0; i < MAX_DEBRIS_PIECES; i += 1) {
      const slot = debrisSlots[i];
      slot.active = false;
      scratchObj.position.set(0, -10, 0);
      scratchObj.scale.set(0, 0, 0);
      scratchObj.updateMatrix();
      debrisInst.setMatrixAt(i, scratchObj.matrix);
    }
    debrisInst.instanceMatrix.needsUpdate = true;
  };

  const resetStageRun = (): void => {
    if (isDisposed) return;
    elapsedSec = 0;
    for (let i = 0; i < padCount; i += 1) {
      padReadyFlags[i] = true;
      padCooldownNorms[i] = 0;
      padPulseFlags[i] = 0;
      padRingInst.setColorAt(i, colorPadReady);
      padArrowInst.setColorAt(i, colorPadReady);
    }
    if (padRingInst.instanceColor) padRingInst.instanceColor.needsUpdate = true;
    if (padArrowInst.instanceColor) padArrowInst.instanceColor.needsUpdate = true;

    upsertAllDestructibleColliders();
    resetDestructibleVisuals();
    clearDebrisPool();
  };

  const syncBoostPadStates = (states: readonly VrBoostPadRuntimeState[]): void => {
    if (isDisposed) return;
    for (let i = 0; i < padCount; i += 1) {
      const st = states[i];
      if (!st) continue;
      const spec = SECTOR02_BOOST_PADS[i];
      padReadyFlags[i] = st.ready;
      padCooldownNorms[i] =
        spec.cooldownSec > 0
          ? Math.max(0, Math.min(1, st.cooldownRemainingSec / spec.cooldownSec))
          : 0;
      padPulseFlags[i] = st.justActivatedPulse01;
    }
  };

  const syncDestructibleStates = (
    states: readonly VrDestructibleRuntimeState[],
  ): void => {
    if (isDisposed) return;
    let kioskDirty = false;
    let holoDirty = false;
    let barricadeDirty = false;
    let facadeDirty = false;

    for (let i = 0; i < states.length; i += 1) {
      const d = states[i];
      const colIdx = propColliderIndexById.get(d.id);
      if (colIdx !== undefined && d.destroyed && !propColliderRemoved[colIdx]) {
        collisionWorld.removeCollider(d.id);
        propColliderRemoved[colIdx] = true;
      }

      const flashColor = d.hitFlashTimerSec > 0.01 ? colorHitFlash : colorWhite;
      const scaleVal = d.destroyed ? 0 : 1;

      const kIdx = kioskIndexById.get(d.id);
      if (kIdx !== undefined) {
        scratchObj.position.set(d.x, d.y, d.z);
        scratchObj.rotation.set(0, d.rotY ?? 0, 0);
        scratchObj.scale.set(scaleVal, scaleVal, scaleVal);
        scratchObj.updateMatrix();
        destructibleKioskInst.setMatrixAt(kIdx, scratchObj.matrix);
        destructibleKioskInst.setColorAt(kIdx, flashColor);
        kioskDirty = true;
        continue;
      }

      const hIdx = holoIndexById.get(d.id);
      if (hIdx !== undefined) {
        scratchObj.position.set(d.x, d.y, d.z);
        scratchObj.rotation.set(0, d.rotY ?? 0, 0);
        scratchObj.scale.set(scaleVal, scaleVal, scaleVal);
        scratchObj.updateMatrix();
        destructibleHoloTowerInst.setMatrixAt(hIdx, scratchObj.matrix);
        destructibleHoloTowerInst.setColorAt(hIdx, flashColor);
        holoDirty = true;
        continue;
      }

      const bIdx = barricadeIndexById.get(d.id);
      if (bIdx !== undefined) {
        scratchObj.position.set(d.x, d.y, d.z);
        scratchObj.rotation.set(0, d.rotY ?? 0, 0);
        scratchObj.scale.set(scaleVal, scaleVal, scaleVal);
        scratchObj.updateMatrix();
        destructibleBarricadeInst.setMatrixAt(bIdx, scratchObj.matrix);
        destructibleBarricadeInst.setColorAt(bIdx, flashColor);
        barricadeDirty = true;
        continue;
      }

      const fIdx = facadeIndexById.get(d.id);
      if (fIdx !== undefined) {
        scratchObj.position.set(d.x, d.y, d.z);
        scratchObj.rotation.set(0, d.rotY ?? 0, 0);
        scratchObj.scale.set(scaleVal, scaleVal, scaleVal);
        scratchObj.updateMatrix();
        facadePanelInst.setMatrixAt(fIdx, scratchObj.matrix);
        facadePanelInst.setColorAt(fIdx, flashColor);
        facadeDirty = true;
      }
    }

    if (kioskDirty) {
      destructibleKioskInst.instanceMatrix.needsUpdate = true;
      if (destructibleKioskInst.instanceColor) {
        destructibleKioskInst.instanceColor.needsUpdate = true;
      }
    }
    if (holoDirty) {
      destructibleHoloTowerInst.instanceMatrix.needsUpdate = true;
      if (destructibleHoloTowerInst.instanceColor) {
        destructibleHoloTowerInst.instanceColor.needsUpdate = true;
      }
    }
    if (barricadeDirty) {
      destructibleBarricadeInst.instanceMatrix.needsUpdate = true;
      if (destructibleBarricadeInst.instanceColor) {
        destructibleBarricadeInst.instanceColor.needsUpdate = true;
      }
    }
    if (facadeDirty) {
      facadePanelInst.instanceMatrix.needsUpdate = true;
      if (facadePanelInst.instanceColor) {
        facadePanelInst.instanceColor.needsUpdate = true;
      }
    }
  };

  const spawnDestructionDebris = (
    x: number,
    y: number,
    z: number,
    count: number,
    accentHex: number,
  ): void => {
    if (isDisposed) return;
    const spawnCount = Math.max(1, Math.min(12, Math.floor(count)));
    let anySpawned = false;
    for (let i = 0; i < spawnCount; i += 1) {
      const idx = debrisCursor;
      debrisCursor = (debrisCursor + 1) % MAX_DEBRIS_PIECES;
      const slot = debrisSlots[idx];

      const angle = (i / spawnCount) * Math.PI * 2 + nextRand01() * 0.55;
      const speed = 3.2 + nextRand01() * 6.4;
      slot.active = true;
      slot.x = x + (nextRand01() - 0.5) * 0.9;
      slot.y = Math.max(0.4, y + (nextRand01() - 0.35) * 1.1);
      slot.z = z + (nextRand01() - 0.5) * 0.9;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = 4.6 + nextRand01() * 6.2;
      slot.vz = Math.sin(angle) * speed;
      slot.rx = nextRand01() * Math.PI;
      slot.ry = nextRand01() * Math.PI;
      slot.rz = nextRand01() * Math.PI;
      slot.vrx = (nextRand01() - 0.5) * 12.0;
      slot.vry = (nextRand01() - 0.5) * 12.0;
      slot.vrz = (nextRand01() - 0.5) * 12.0;
      slot.baseScale = 0.65 + nextRand01() * 0.95;
      slot.ageSec = 0;
      slot.lifeSec = 0.85 + nextRand01() * 0.5;

      // ネオン破片と暗紺コンクリート塊を交互に着色
      if (i % 2 === 0) {
        scratchColor.setHex(accentHex);
      } else {
        scratchColor.setHex(0x64748b);
      }
      debrisInst.setColorAt(idx, scratchColor);
      anySpawned = true;
    }
    if (anySpawned && debrisInst.instanceColor) {
      debrisInst.instanceColor.needsUpdate = true;
    }
  };

  const update = (dt: number): void => {
    if (isDisposed || !isActive) return;
    const safeDt = dt > 0 ? (dt < 0.1 ? dt : 0.1) : 0;
    if (safeDt <= 0) return;
    elapsedSec += safeDt;

    // 1. 東京湾データ波面のスクロールシフト
    bayWaveTex.offset.y = (elapsedSec * 0.032) % 1;
    bayWaveTex.offset.x = Math.sin(elapsedSec * 0.18) * 0.04;

    // 2. 光の境界壁＆上空観戦ホロモニター（y = 27.5m）の微脈動
    boundaryMat.opacity = 0.33 + 0.05 * Math.sin(elapsedSec * 1.9);
    const holoBob = Math.sin(elapsedSec * 1.05) * 0.32;
    holoLiveMesh.position.y = SKY_HOLO_BASE_Y + holoBob;
    holoTargetMesh.position.y = SKY_HOLO_BASE_Y - holoBob * 0.85;
    const holoAlpha = 0.87 + 0.06 * Math.sin(elapsedSec * 2.4);
    holoLiveMat.opacity = holoAlpha;
    holoTargetMat.opacity = holoAlpha;
    syncHoloFrameTransforms(holoBob);

    // 3. ゆりかもめ風データトレインのループ走行
    lightTrainMesh.position.z = ((elapsedSec * 14.0) % 140.0) - 70.0;

    // 4. 戦術ブーストパッド 4 基の回転＆色同期（ゼロアロケーション）
    for (let i = 0; i < padCount; i += 1) {
      const pad = SECTOR02_BOOST_PADS[i];
      const ready = padReadyFlags[i];
      const cdNorm = padCooldownNorms[i];
      const pulse = padPulseFlags[i];

      const spinSpeed = ready ? 1.85 : 0.32;
      const ringScale = ready
        ? 1.0 + 0.06 * Math.sin(elapsedSec * 4.4 + i)
        : 0.92 + (1 - cdNorm) * 0.08;

      scratchObj.position.set(pad.x, 0.055, pad.z);
      scratchObj.rotation.set(0, elapsedSec * spinSpeed * (i % 2 === 0 ? 1 : -1), 0);
      scratchObj.scale.set(ringScale, 1, ringScale);
      scratchObj.updateMatrix();
      padRingInst.setMatrixAt(i, scratchObj.matrix);

      const toCenterYaw = Math.atan2(-pad.x, -pad.z);
      const arrowScale = ready
        ? 0.96 + 0.07 * Math.sin(elapsedSec * 5.2 + i * 1.4)
        : 0.82;
      scratchObj.position.set(pad.x, 0.085, pad.z);
      scratchObj.rotation.set(0, toCenterYaw, 0);
      scratchObj.scale.set(arrowScale, 1, arrowScale);
      scratchObj.updateMatrix();
      padArrowInst.setMatrixAt(i, scratchObj.matrix);

      if (pulse > 0.05) {
        scratchColor.copy(colorPadReady).lerp(colorPadBurst, pulse);
      } else if (ready) {
        scratchColor.copy(colorPadReady);
      } else {
        const recoverRatio = Math.max(0, Math.min(1, 1 - cdNorm));
        scratchColor
          .copy(colorPadCooldown)
          .lerp(colorPadReady, recoverRatio * 0.28);
      }
      padRingInst.setColorAt(i, scratchColor);
      padArrowInst.setColorAt(i, scratchColor);
    }
    padRingInst.instanceMatrix.needsUpdate = true;
    padArrowInst.instanceMatrix.needsUpdate = true;
    if (padRingInst.instanceColor) padRingInst.instanceColor.needsUpdate = true;
    if (padArrowInst.instanceColor) padArrowInst.instanceColor.needsUpdate = true;

    // 5. 事前確保 瓦礫飛散プール更新（放物線＋地面バウンド＋縮小フェードアウト）
    let debrisDirty = false;
    for (let i = 0; i < MAX_DEBRIS_PIECES; i += 1) {
      const slot = debrisSlots[i];
      if (!slot.active) continue;
      slot.ageSec += safeDt;
      if (slot.ageSec >= slot.lifeSec) {
        slot.active = false;
        scratchObj.position.set(0, -10, 0);
        scratchObj.scale.set(0, 0, 0);
        scratchObj.updateMatrix();
        debrisInst.setMatrixAt(i, scratchObj.matrix);
        debrisDirty = true;
        continue;
      }
      slot.vy -= 22.0 * safeDt;
      slot.x += slot.vx * safeDt;
      slot.y += slot.vy * safeDt;
      slot.z += slot.vz * safeDt;
      if (slot.y < 0.14) {
        slot.y = 0.14;
        if (slot.vy < 0) {
          slot.vy = -slot.vy * 0.42;
          slot.vx *= 0.76;
          slot.vz *= 0.76;
        }
      }
      slot.rx += slot.vrx * safeDt;
      slot.ry += slot.vry * safeDt;
      slot.rz += slot.vrz * safeDt;

      const lifeRatio = slot.ageSec / slot.lifeSec;
      const fade =
        lifeRatio > 0.65 ? Math.max(0, 1 - (lifeRatio - 0.65) / 0.35) : 1.0;
      const s = slot.baseScale * fade;
      scratchObj.position.set(slot.x, slot.y, slot.z);
      scratchObj.rotation.set(slot.rx, slot.ry, slot.rz);
      scratchObj.scale.set(s, s * 0.72, s);
      scratchObj.updateMatrix();
      debrisInst.setMatrixAt(i, scratchObj.matrix);
      debrisDirty = true;
    }
    if (debrisDirty) {
      debrisInst.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = (): void => {
    if (isDisposed) return;
    isDisposed = true;
    isActive = false;

    for (let i = 0; i < stageLights.length; i += 1) {
      stageLights[i].visible = false;
    }
    removeGroundProvider();

    if (root.parent) {
      root.parent.remove(root);
    }

    for (let i = 0; i < disposableInstancedMeshes.length; i += 1) {
      disposableInstancedMeshes[i].dispose();
    }
    disposableInstancedMeshes.length = 0;

    for (let i = 0; i < disposableGeometries.length; i += 1) {
      disposableGeometries[i].dispose();
    }
    disposableGeometries.length = 0;

    for (let i = 0; i < disposableMaterials.length; i += 1) {
      disposableMaterials[i].dispose();
    }
    disposableMaterials.length = 0;

    for (let i = 0; i < disposableTextures.length; i += 1) {
      disposableTextures[i].dispose();
    }
    disposableTextures.length = 0;
  };

  return {
    root,
    collisionWorld,
    monoliths: SECTOR02_COVER_MONOLITHS,
    boostPads: SECTOR02_BOOST_PADS,
    setActive,
    resetStageRun,
    syncBoostPadStates,
    syncDestructibleStates,
    spawnDestructionDebris,
    update,
    dispose,
  };
}
