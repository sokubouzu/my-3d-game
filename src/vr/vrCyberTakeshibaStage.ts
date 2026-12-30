import * as THREE from 'three';
import { CollisionWorld } from '../world/collisionWorld';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import type {
  VrBoostPadRuntimeState,
  VrBoostPadSpec,
  VrCoverMonolithSpec,
} from './vrCombatTypes';
import {
  SECTOR02_BOOST_PADS,
  SECTOR02_COVER_MONOLITHS,
  VR_STAGE_ARENA_DEFINITIONS,
} from './vrCombatLogic';

/**
 * PHASE-8-ZF4A-CYBER-TAKESHIBA-STAGE:
 * 超軽量 76m×56m 電脳竹芝ベイサイドステージ（公開リーグ戦会場）。
 *
 * 描画予算（M1 iPad Air 55〜60 FPS 死守）:
 * - ドローコール: 18 DC（目標 25 DC 以下）
 * - 三角形数: 約 3,600 tris（目標 15,000 tris 以下）
 * - 追加ポイントライト 0 基 / カスタムシェーダ 0 件 / パーティクル点群 0 件 / シャドウ投影有効 0 件
 * - すべての透過発光は NormalBlending で黒潰れ・白飛びを防止
 * - 毎フレームの new THREE.* 確保 0 件、dispose() で全リソースを 100% 解放
 */

export { SECTOR02_BOOST_PADS, SECTOR02_COVER_MONOLITHS };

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

const DECK_WIDTH_X = 76.0;
const DECK_DEPTH_Z = 56.0;
const DECK_HALF_X = DECK_WIDTH_X * 0.5;
const DECK_HALF_Z = DECK_DEPTH_Z * 0.5;
const BOUNDARY_WALL_HEIGHT = 5.4;
const BAY_WATER_Y = -4.5;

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

function createCyberDeckTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;

  // 1. ダークネイビー床＋シアン＆マゼンタ電脳グリッド（アルベド）
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c1530';
    ctx.fillRect(0, 0, size, size);

    // 細かなマット舗装パネルの陰影（単調さ＆ベタ塗り回避）
    for (let gy = 0; gy < 4; gy += 1) {
      for (let gx = 0; gx < 4; gx += 1) {
        const shade = (gx + gy) % 2 === 0 ? '#0f1b3c' : '#0b142d';
        ctx.fillStyle = shade;
        ctx.fillRect(gx * 128 + 3, gy * 128 + 3, 122, 122);
      }
    }

    // 細サブグリッド（淡いインディゴ）
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i += 1) {
      const p = i * 64;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // メインシアン外枠グリッド
    ctx.strokeStyle = 'rgba(56, 246, 255, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);

    // 中央クロスにマゼンタアクセントライン
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 16);
    ctx.lineTo(size * 0.5, size - 16);
    ctx.moveTo(16, size * 0.5);
    ctx.lineTo(size - 16, size * 0.5);
    ctx.stroke();

    // 四隅ノードマーカー
    ctx.fillStyle = '#38f6ff';
    ctx.fillRect(0, 0, 12, 12);
    ctx.fillRect(size - 12, 0, 12, 12);
    ctx.fillRect(0, size - 12, 12, 12);
    ctx.fillRect(size - 12, size - 12, 12, 12);
  }

  // 2. 低反射ラフネスマップ（グレア＆白飛びを防止）
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d');
  if (rctx) {
    rctx.fillStyle = '#c4c4c4';
    rctx.fillRect(0, 0, 256, 256);
    rctx.strokeStyle = '#707070';
    rctx.lineWidth = 4;
    rctx.strokeRect(2, 2, 252, 252);
  }

  // 3. グリッド線専用エミッシブマップ（床面は黒、ラインのみ上品に発光）
  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const ectx = emCanvas.getContext('2d');
  if (ectx) {
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, size, size);
    ectx.strokeStyle = '#1d9bf0';
    ectx.lineWidth = 3;
    ectx.strokeRect(2, 2, size - 4, size - 4);
    ectx.strokeStyle = 'rgba(217, 70, 239, 0.55)';
    ectx.lineWidth = 2;
    ectx.beginPath();
    ectx.moveTo(size * 0.5, 24);
    ectx.lineTo(size * 0.5, size - 24);
    ectx.moveTo(24, size * 0.5);
    ectx.lineTo(size - 24, size * 0.5);
    ectx.stroke();
    ectx.fillStyle = '#38f6ff';
    ectx.fillRect(0, 0, 10, 10);
    ectx.fillRect(size - 10, 0, 10, 10);
    ectx.fillRect(0, size - 10, 10, 10);
    ectx.fillRect(size - 10, size - 10, 10, 10);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), anisotropy, 19, 14, true),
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
      19,
      14,
      true,
    ),
  };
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
    // 対角テクスチャディテール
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

function createBoostPadArrowTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // 淡い発光コア円盤
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 118);
    grad.addColorStop(0.0, 'rgba(186, 250, 255, 0.85)');
    grad.addColorStop(0.45, 'rgba(56, 246, 255, 0.42)');
    grad.addColorStop(0.85, 'rgba(14, 165, 233, 0.16)');
    grad.addColorStop(1.0, 'rgba(14, 165, 233, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.fill();

    // 加速ゲージ破線リング
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 10]);
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3連シェブロン加速矢印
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

    // 下から上へ緩やかに透ける光の境界グラデーション
    const grad = ctx.createLinearGradient(0, size, 0, 0);
    grad.addColorStop(0.0, 'rgba(34, 211, 238, 0.58)');
    grad.addColorStop(0.28, 'rgba(56, 189, 248, 0.24)');
    grad.addColorStop(0.75, 'rgba(99, 102, 241, 0.14)');
    grad.addColorStop(1.0, 'rgba(232, 121, 249, 0.04)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 六角ハニカムグリッド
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

    // 足元のシアン保護帯 ＆ 上端マゼンタ細ライン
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
    // 水平窓帯＋ランダム発光パターン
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
    // 屋上エッジネオンライン
    ctx.fillStyle = 'rgba(186, 250, 255, 0.95)';
    ctx.fillRect(0, 0, size, 6);
    // 垂直コーナーライン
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

    // 細かなデータ波グリッド
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i += 1) {
      const p = i * 64;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
    }

    // 緩やかな波面スキャンライン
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
    // 暗紺半透明パネルベース（NormalBlending で鮮明かつ白飛びなし）
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0.0, 'rgba(6, 16, 46, 0.90)');
    bg.addColorStop(0.5, 'rgba(11, 24, 64, 0.86)');
    bg.addColorStop(1.0, 'rgba(24, 12, 54, 0.90)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 走査線オーバーレイ
    ctx.fillStyle = 'rgba(56, 246, 255, 0.06)';
    for (let y = 0; y < h; y += 8) {
      ctx.fillRect(0, y, w, 2);
    }

    // ネオン枠線
    ctx.strokeStyle = variant === 'live' ? '#38f6ff' : '#e879f9';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // 上部ステータスバー
    ctx.fillStyle =
      variant === 'live' ? 'rgba(14, 165, 233, 0.34)' : 'rgba(192, 38, 211, 0.32)';
    ctx.fillRect(14, 14, w - 28, 42);

    ctx.font = '900 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'left';
    ctx.fillText('ZERO FRONTIER OFFICIAL // SECTOR-02 LIVE', 26, 42);

    // LIVE インジケータドット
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

      // 観客熱狂オーディオ波形バー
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
      ctx.fillText('BOOST PADS ONLINE [4] // COVER MONOLITHS [6]', 28, 152);

      // タイムターゲットゲージバー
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

function buildMonolithBodyGeometry(): THREE.BufferGeometry {
  // チャンファー（斜め面取り）付き低〜中背丈サイバーモノリス（3.2m × 1.4m × 2.6m）
  const hw = 1.6;
  const hd = 0.7;
  const c = 0.24;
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
    depth: 2.52,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  // Extrude は +Z 方向なので X軸 -90° 回転して Y ∈ [0, 2.6] に接地させる
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, 0.04, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildMonolithNeonTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 上部ネオンエッジバー（本体と +3cm 分離して Z-fighting 回避）
  const topFront = new THREE.BoxGeometry(2.86, 0.09, 0.06);
  topFront.translate(0, 2.48, 0.74);
  parts.push(topFront);

  const topBack = new THREE.BoxGeometry(2.86, 0.09, 0.06);
  topBack.translate(0, 2.48, -0.74);
  parts.push(topBack);

  // 左右縦エネルギーピラーライン
  for (const sx of [-1.42, 1.42]) {
    for (const sz of [-0.73, 0.73]) {
      const strip = new THREE.BoxGeometry(0.07, 2.24, 0.05);
      strip.translate(sx, 1.24, sz);
      parts.push(strip);
    }
  }

  // 足元保護ネオンベースライン
  const baseFront = new THREE.BoxGeometry(2.92, 0.06, 0.05);
  baseFront.translate(0, 0.09, 0.74);
  parts.push(baseFront);

  const baseBack = new THREE.BoxGeometry(2.92, 0.06, 0.05);
  baseBack.translate(0, 0.09, -0.74);
  parts.push(baseBack);

  return mergeSimpleGeometries(parts, true);
}

function buildDeckPerimeterFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const beamH = 0.28;
  const beamT = 0.72;

  // 4辺エッジビーム（床 y=0 に対して外縁へ分離配置）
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

  // 海側（北辺）手すり支柱 10本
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
  // 海側ネオン手すり上段ライン（y=1.00m）
  const bayTopRail = new THREE.BoxGeometry(DECK_WIDTH_X + 0.4, 0.08, 0.08);
  bayTopRail.translate(0, 1.0, -DECK_HALF_Z - 0.22);
  parts.push(bayTopRail);

  // デッキ4辺足元ネオンガイドライン（y=0.04m、床と4cm分離）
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
  // 西側〜北西方向へ抜けるゆりかもめ風高架ガイドウェイ（X = -46.5m, Y = 8.4m）
  const deckSpan = new THREE.BoxGeometry(5.2, 0.95, 132.0);
  deckSpan.translate(-46.5, 8.4, -10.0);
  parts.push(deckSpan);

  // 高架側壁パラペット
  for (const dx of [-2.45, 2.45]) {
    const wall = new THREE.BoxGeometry(0.32, 0.85, 132.0);
    wall.translate(-46.5 + dx, 9.25, -10.0);
    parts.push(wall);
  }

  // 橋脚ピアー 8本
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

  // 主桁デッキ（2層シルエット）
  const upperDeck = new THREE.BoxGeometry(spanLen, 1.6, 4.2);
  upperDeck.translate(0, deckY, bridgeZ);
  parts.push(upperDeck);

  // ツイン主塔（左右各 2 本柱 + 3 段クロスビーム）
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

  // メイン懸垂ケーブル（主塔間 & 側径間を軽量斜めセグメントで表現）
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
  // 0. 独立 CollisionWorld（76m×56m 4辺外周壁 ＋ 遮蔽モノリス 6基 OBB）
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

  // 4辺外周 OBB（内面が厳密に X=±38, Z=±28 と一致）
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

  // 遮蔽モノリス 6基 OBB（純粋定義配列と 0mm 同期）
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

  // =========================================================================
  // 1. 専用軽量ライティング（追加ポイントライト 0 基・すべて castShadow = false）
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

  // =========================================================================
  // 2. 第1層：戦闘デッキ（76m × 56m・ダークネイビー低反射床＋電脳グリッド＋海側ネオン手すり）
  // =========================================================================
  const deckTex = createCyberDeckTextures(anisotropy);
  trackTex(deckTex.map);
  trackTex(deckTex.roughnessMap);
  trackTex(deckTex.emissiveMap);

  // DC #1: 戦闘デッキ床
  const deckFloorGeo = trackGeo(new THREE.PlaneGeometry(DECK_WIDTH_X, DECK_DEPTH_Z));
  deckFloorGeo.rotateX(-Math.PI * 0.5);
  const deckFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: deckTex.map,
      roughnessMap: deckTex.roughnessMap,
      emissive: new THREE.Color(0x38f6ff),
      emissiveMap: deckTex.emissiveMap,
      emissiveIntensity: 0.52,
      roughness: 0.74,
      metalness: 0.16,
      envMapIntensity: 0.78,
    }),
  );
  const deckFloorMesh = new THREE.Mesh(deckFloorGeo, deckFloorMat);
  deckFloorMesh.position.set(0, 0, 0);
  deckFloorMesh.castShadow = false;
  deckFloorMesh.receiveShadow = false;
  root.add(deckFloorMesh);

  // DC #2: 外周フレーム＆海側手すり支柱
  const darkMetalTex = trackTex(
    createTechArmorTexture(anisotropy, '#101a38', '#17254d', '#38bdf8'),
  );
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

  // DC #3: 海側ネオン手すり＆デッキ外周ガイドライン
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
  // 3. 第2層：遮蔽モノリス 6基（InstancedMesh 統合）＆ 戦術ブーストパッド 4基
  // =========================================================================
  const monolithArmorTex = trackTex(
    createTechArmorTexture(anisotropy, '#142044', '#1d2d5c', '#22d3ee'),
  );
  const monolithBodyGeo = trackGeo(buildMonolithBodyGeometry());
  const monolithBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: monolithArmorTex,
      roughness: 0.48,
      metalness: 0.36,
      envMapIntensity: 0.85,
    }),
  );
  // DC #4: モノリス本体 6基統合
  const monolithBodyInst = trackInst(
    new THREE.InstancedMesh(
      monolithBodyGeo,
      monolithBodyMat,
      SECTOR02_COVER_MONOLITHS.length,
    ),
  );
  // DC #5: モノリスネオン縁取り 6基統合
  const monolithTrimGeo = trackGeo(buildMonolithNeonTrimGeometry());
  const monolithTrimMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38f6ff,
      blending: THREE.NormalBlending,
    }),
  );
  const monolithTrimInst = trackInst(
    new THREE.InstancedMesh(
      monolithTrimGeo,
      monolithTrimMat,
      SECTOR02_COVER_MONOLITHS.length,
    ),
  );

  const scratchObj = new THREE.Object3D();
  const scratchColor = new THREE.Color();
  const colorMonolithCyan = new THREE.Color(0x38f6ff);
  const colorMonolithMagenta = new THREE.Color(0xe879f9);

  for (let i = 0; i < SECTOR02_COVER_MONOLITHS.length; i += 1) {
    const m = SECTOR02_COVER_MONOLITHS[i];
    scratchObj.position.set(m.x, 0, m.z);
    scratchObj.rotation.set(0, 0, 0);
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    monolithBodyInst.setMatrixAt(i, scratchObj.matrix);
    monolithTrimInst.setMatrixAt(i, scratchObj.matrix);
    monolithTrimInst.setColorAt(
      i,
      i === 2 || i === 3 ? colorMonolithMagenta : colorMonolithCyan,
    );
  }
  monolithBodyInst.instanceMatrix.needsUpdate = true;
  monolithTrimInst.instanceMatrix.needsUpdate = true;
  if (monolithTrimInst.instanceColor) {
    monolithTrimInst.instanceColor.needsUpdate = true;
  }
  root.add(monolithBodyInst);
  root.add(monolithTrimInst);

  // 戦術ブーストパッド 4基（ベースリング＋回転発光リング＋中央加速矢印ディスク）
  const padCount = SECTOR02_BOOST_PADS.length;

  // DC #6: ブーストパッド外周ベースカラー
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

  // DC #7: ブーストパッド多重回転リング（ready=シアン / cooldown=控えめ待機インディゴ）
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

  // DC #8: ブーストパッド中央加速シェブロン＆ゲージ円盤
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

  const colorPadReady = new THREE.Color(0x38f6ff);
  const colorPadBurst = new THREE.Color(0xfef08a);
  const colorPadCooldown = new THREE.Color(0x3b4d7a);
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

    // 矢印がアリーナ中央へ向くように配置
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
  // 4. 第3層：光の境界壁・竹芝電脳遠景・ゆりかもめ高架・東京湾波面・レインボーブリッジ・上空観戦ホロ2面
  // =========================================================================

  // DC #9: 光の六角グリッド境界壁（4辺統合・非衝突・NormalBlending）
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

  // DC #10: 竹芝ポートシティ風高層ビル群（本体 1 InstancedMesh）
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

  // DC #11: 高層ビル ネオン窓帯＆エッジ光（1 InstancedMesh）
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

    // 窓シェルを外側へ 14cm 離して Z-fighting を完全防止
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

  // DC #12: ゆりかもめ風高架デッキ＆橋脚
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

  // DC #13: ゆりかもめ風データライトトレイン（高架上を滑走）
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

  // DC #14: 東京湾データ波面グリッド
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

  // DC #15: 遠景レインボーブリッジ風シルエット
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

  // DC #16 & #17: 公開マッチ演出・上空巨大ホロモニター 2面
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
  holoLiveMesh.position.set(-20.0, 19.5, -42.0);
  holoLiveMesh.rotation.set(0.14, 0.24, 0, 'YXZ');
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
  holoTargetMesh.position.set(20.0, 19.5, -42.0);
  holoTargetMesh.rotation.set(0.14, -0.24, 0, 'YXZ');
  holoTargetMesh.castShadow = false;
  holoTargetMesh.receiveShadow = false;
  root.add(holoTargetMesh);

  // DC #18: 上空ホロモニター外枠（2面 InstancedMesh）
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
    scratchObj.position.set(-20.0, 19.5 + bobOffsetY, -42.0);
    scratchObj.rotation.set(0.14, 0.24, 0, 'YXZ');
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    holoFrameInst.setMatrixAt(0, scratchObj.matrix);

    scratchObj.position.set(20.0, 19.5 - bobOffsetY * 0.85, -42.0);
    scratchObj.rotation.set(0.14, -0.24, 0, 'YXZ');
    scratchObj.updateMatrix();
    holoFrameInst.setMatrixAt(1, scratchObj.matrix);
    holoFrameInst.instanceMatrix.needsUpdate = true;
  };
  syncHoloFrameTransforms(0);
  root.add(holoFrameInst);

  // =========================================================================
  // 5. ランタイム制御（update / syncBoostPadStates / reset / dispose）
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

  const update = (dt: number): void => {
    if (isDisposed || !isActive) return;
    const safeDt = dt > 0 ? (dt < 0.1 ? dt : 0.1) : 0;
    if (safeDt <= 0) return;
    elapsedSec += safeDt;

    // 1. 東京湾データ波面の緩やかなスクロールシフト
    bayWaveTex.offset.y = (elapsedSec * 0.032) % 1;
    bayWaveTex.offset.x = Math.sin(elapsedSec * 0.18) * 0.04;

    // 2. 光の境界壁＆上空観戦ホロモニターの微脈動
    boundaryMat.opacity = 0.33 + 0.05 * Math.sin(elapsedSec * 1.9);
    const holoBob = Math.sin(elapsedSec * 1.05) * 0.32;
    holoLiveMesh.position.y = 19.5 + holoBob;
    holoTargetMesh.position.y = 19.5 - holoBob * 0.85;
    const holoAlpha = 0.87 + 0.06 * Math.sin(elapsedSec * 2.4);
    holoLiveMat.opacity = holoAlpha;
    holoTargetMat.opacity = holoAlpha;
    syncHoloFrameTransforms(holoBob);

    // 3. ゆりかもめ風データトレインの滑らかなループ走行
    const trainCycle = ((elapsedSec * 14.0) % 140.0) - 70.0;
    lightTrainMesh.position.z = trainCycle;

    // 4. 戦術ブーストパッド 4基の回転＆待機／クールダウン色同期（ゼロアロケーション）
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
        // クールダウン中は控えめな待機色から復帰直前に向かってじわっとシアンへ戻る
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
    update,
    dispose,
  };
}
