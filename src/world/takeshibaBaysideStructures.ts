import * as THREE from 'three';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr, mergeSimpleGeometries } from './infraGeometry';
import { createNormalTextureFromHeight } from './normalTextureUtil';
import {
  samplePeriodicNoise,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import {
  TAKESHIBA_BASE_GROUND_Y,
  TAKESHIBA_BENCHES,
  TAKESHIBA_BOARDWALK_RECTS,
  TAKESHIBA_BOARDWALK_Y,
  TAKESHIBA_BOLLARDS,
  TAKESHIBA_BRIDGE_Z,
  TAKESHIBA_BUILDING_COLLIDERS,
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC,
  TAKESHIBA_CRUISE_TICKET_FARE_YEN,
  TAKESHIBA_FERRIS_WHEEL_SPEC,
  TAKESHIBA_GREEN_PATCHES,
  TAKESHIBA_LAND_RECT,
  TAKESHIBA_LIGHTHOUSE_POS,
  TAKESHIBA_MAIN_BOULEVARD_RECT,
  TAKESHIBA_PARASOL_TABLES,
  TAKESHIBA_PIER_RECT,
  TAKESHIBA_PIER_Y,
  TAKESHIBA_PROMENADE_Y,
  TAKESHIBA_RAILING_SEGMENTS,
  TAKESHIBA_STATION_PLAZA_RECT,
  TAKESHIBA_STREETLAMPS,
  TAKESHIBA_TREES,
  TAKESHIBA_WATER_Y,
  sampleTakeshibaGroundY,
} from './takeshibaBaysideConfig';

export interface TakeshibaBaysideStructuresHandle {
  readonly group: THREE.Group;
  readonly update: (dt: number) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly dispose: () => void;
}

interface NightEmissiveEntry {
  readonly mat: THREE.MeshStandardMaterial;
  readonly color: THREE.Color;
  readonly dayIntensity: number;
  readonly nightIntensity: number;
}

const SIGN_FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
const UNLIT_BLACK = new THREE.Color(0x000000);

// ゼロアロケーション再利用スクラッチ（毎フレームの観覧車ゴンドラ更新用）
const _gondolaDummy = new THREE.Object3D();
const _gondolaColor = new THREE.Color();

// ============================================================================
// CanvasTexture ヘルパー（日本語・ひらがな併記看板・舗装・ウッドデッキ・ショーウィンドウ）
// ============================================================================

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  basePx: number,
  minPx: number,
  maxWidth: number,
): void {
  let fontPx = basePx;
  ctx.font = `bold ${fontPx}px ${SIGN_FONT}`;
  const measured = ctx.measureText(text).width;
  if (measured > maxWidth && measured > 0) {
    fontPx = Math.max(minPx, Math.floor(basePx * (maxWidth / measured)));
    ctx.font = `bold ${fontPx}px ${SIGN_FONT}`;
    while (fontPx > minPx && ctx.measureText(text).width > maxWidth) {
      fontPx -= 1;
      ctx.font = `bold ${fontPx}px ${SIGN_FONT}`;
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy, maxWidth);
}

function createBaysideSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  textHex: string,
  anisotropy: number,
  motif: 'none' | 'aquarium' | 'ferris' | 'market' | 'restaurant' | 'cafe' | 'pier' | 'welcome' = 'none',
): THREE.CanvasTexture {
  const width = 512;
  const height = 192;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, width, 18);
    ctx.fillRect(0, height - 16, width, 16);

    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 24, width - 20, height - 46);

    // 可愛いイラストモチーフ（子どもにもひと目で分かるアイコン）
    if (motif === 'aquarium') {
      // 左にクジラ、右にペンギンのシンプルイラスト
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.ellipse(58, 96, 26, 17, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(80, 96);
      ctx.lineTo(96, 82);
      ctx.lineTo(96, 110);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(46, 92, 3, 0, Math.PI * 2);
      ctx.fill();
      // 右：ペンギン
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.ellipse(454, 98, 16, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(454, 102, 10, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(449, 86);
      ctx.lineTo(459, 86);
      ctx.lineTo(454, 93);
      ctx.closePath();
      ctx.fill();
    } else if (motif === 'ferris') {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(54, 96, 24, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(54, 96);
        ctx.lineTo(54 + Math.cos(a) * 24, 96 + Math.sin(a) * 24);
        ctx.stroke();
      }
    } else if (motif === 'market') {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(34, 78, 36, 36);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(49, 78, 6, 36);
      ctx.fillRect(34, 93, 36, 6);
    } else if (motif === 'pier') {
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(30, 102);
      ctx.lineTo(82, 102);
      ctx.lineTo(74, 118);
      ctx.lineTo(38, 118);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(42, 86, 28, 16);
    } else if (motif === 'restaurant') {
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(54, 98, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(54, 98, 14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (motif === 'cafe') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(36, 84, 32, 26);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(69, 96, 8, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(32, 112, 42, 5);
    } else if (motif === 'welcome') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(54, 96, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(54, 78);
      ctx.lineTo(60, 96);
      ctx.lineTo(54, 114);
      ctx.lineTo(48, 96);
      ctx.closePath();
      ctx.fill();
    }

    const textMaxW = motif === 'aquarium' ? 320 : motif !== 'none' ? 360 : 444;
    const textCenterX = motif === 'aquarium' || motif === 'none' ? width * 0.5 : width * 0.54;

    ctx.fillStyle = textHex;
    drawFittedText(ctx, title, textCenterX, 74, 38, 18, textMaxW);

    ctx.fillStyle = textHex;
    ctx.globalAlpha = 0.88;
    drawFittedText(ctx, subtitle, textCenterX, 132, 24, 14, textMaxW);
    ctx.globalAlpha = 1.0;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createStonePavingTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d3cdc2';
    ctx.fillRect(0, 0, size, size);
    const cols = 4;
    const rows = 8;
    const tw = size / cols;
    const th = size / rows;
    for (let r = 0; r < rows; r += 1) {
      const shift = (r % 2) * (tw * 0.5);
      for (let c = -1; c <= cols; c += 1) {
        const n = samplePeriodicNoise((c + 2) / 6, (r + 1) / 8, 4, 8, 311);
        const shade = Math.round(196 + (n - 0.5) * 26);
        const warmR = Math.min(238, shade + 10);
        const warmG = Math.min(234, shade + 5);
        const warmB = Math.max(150, shade - 4);
        ctx.fillStyle = `rgb(${warmR},${warmG},${warmB})`;
        const x = c * tw + shift;
        const y = r * th;
        ctx.fillRect(x + 1.5, y + 1.5, tw - 3, th - 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 32);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createWoodDeckTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6c4930';
    ctx.fillRect(0, 0, size, size);
    const plankCount = 8;
    const ph = size / plankCount;
    for (let i = 0; i < plankCount; i += 1) {
      const y = i * ph;
      const tone = samplePeriodicNoise(0.25, i / plankCount, 2, 8, 613);
      const r = Math.round(156 + (tone - 0.5) * 28);
      const g = Math.round(112 + (tone - 0.5) * 22);
      const b = Math.round(76 + (tone - 0.5) * 16);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y + 1.5, size, ph - 3);

      // 木目ライン
      ctx.strokeStyle = 'rgba(72, 42, 22, 0.22)';
      ctx.lineWidth = 1;
      for (let gIdx = 0; gIdx < 3; gIdx += 1) {
        const gy = y + 6 + gIdx * (ph * 0.28);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(size, gy + (tone - 0.5) * 3);
        ctx.stroke();
      }
      // 継手線
      const jointX = ((i * 73 + 40) % 210) + 22;
      ctx.fillStyle = 'rgba(56, 34, 18, 0.58)';
      ctx.fillRect(jointX, y + 1.5, 2, ph - 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createBayWaterNormalTexture(anisotropy: number): THREE.DataTexture {
  const size = 256;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const w1 = Math.sin(u * Math.PI * 6 + v * Math.PI * 2) * 0.28;
      const w2 = Math.cos(u * Math.PI * 4 - v * Math.PI * 8) * 0.22;
      const n1 = samplePeriodicNoise(u, v, 8, 8, 907) * 0.34;
      const n2 = samplePeriodicNoise(u, v, 20, 20, 991) * 0.16;
      heights[row + x] = 0.5 + (w1 + w2) * 0.32 + (n1 + n2 - 0.25);
    }
  }
  return createNormalTextureFromHeight(heights, size, 1.35, anisotropy, 24, 24);
}

function createStripedAwningTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const stripes = 8;
    const sw = 256 / stripes;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#d6d6d6';
      ctx.fillRect(i * sw, 0, sw, 128);
    }
    // 先端フリル影
    const grad = ctx.createLinearGradient(0, 98, 0, 128);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 98, 256, 30);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/** お土産屋さんの商品棚が見えるショーウィンドウ風 CanvasTexture */
function createSouvenirShowcaseTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 明るい店内背景
    const bg = ctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#fff7ed');
    bg.addColorStop(1, '#ffedd5');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 256);

    // 3段の商品棚
    const shelfYs = [72, 146, 218];
    const itemColors = ['#38bdf8', '#fb7185', '#facc15', '#34d399', '#a78bfa', '#f97316'];
    for (let s = 0; s < shelfYs.length; s += 1) {
      const sy = shelfYs[s];
      ctx.fillStyle = '#92400e';
      ctx.fillRect(16, sy, 480, 10);
      for (let k = 0; k < 9; k += 1) {
        const ix = 32 + k * 50;
        const col = itemColors[(s * 3 + k) % itemColors.length];
        ctx.fillStyle = col;
        if ((k + s) % 3 === 0) {
          // イルカ・海のぬいぐるみシルエット
          ctx.beginPath();
          ctx.arc(ix + 16, sy - 20, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ix + 12, sy - 24, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // お菓子箱・お土産ボックス
          ctx.fillRect(ix, sy - 38, 34, 38);
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.fillRect(ix + 14, sy - 38, 6, 38);
        }
      }
    }

    // ガラス枠と斜め反射ハイライト
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(80, 0);
    ctx.lineTo(20, 256);
    ctx.moveTo(290, 0);
    ctx.lineTo(230, 256);
    ctx.stroke();

    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 248);
    ctx.beginPath();
    ctx.moveTo(256, 4);
    ctx.lineTo(256, 252);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createSoftHaloTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 2, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(255, 224, 152, 0.78)');
    grad.addColorStop(0.45, 'rgba(255, 200, 112, 0.32)');
    grad.addColorStop(1.0, 'rgba(255, 180, 80, 0.0)');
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

function createContactAoTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 3, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(10, 16, 26, 0.65)');
    grad.addColorStop(0.6, 'rgba(10, 16, 26, 0.28)');
    grad.addColorStop(1.0, 'rgba(10, 16, 26, 0.0)');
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

/** FIX-BAYSIDE-QUALITY1: きっぷうりば内部の時刻表・航路案内ボード（256x128 軽量 CanvasTexture） */
function createTicketBoothInteriorBoardTexture(
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f2942';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold 18px ${SIGN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('とうきょうわん クルーズ', w * 0.5, 24);

    // 簡易航路図（左）
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(14, 42, 108, 72);
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(68, 78, 38, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(68, 100, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 運賃＆出航案内（右）
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(132, 42, 110, 72);
    ctx.fillStyle = '#fde047';
    ctx.font = `bold 18px ${SIGN_FONT}`;
    ctx.fillText(`おとな ¥${TAKESHIBA_CRUISE_TICKET_FARE_YEN}`, 187, 64);
    ctx.fillStyle = '#bae6fd';
    ctx.font = `bold 13px ${SIGN_FONT}`;
    ctx.fillText('まいじ ずいじ しゅっこう', 187, 92);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * FIX-BAYSIDE-QUALITY1: 吊り橋の橋脚・アンカレイジ用 512x256 海洋コンクリート CanvasTexture。
 * 型枠目地・水平打継ぎ・雨垂れ風化・喫水線付近（下部）の濃い濡れ汚れを 1 枚で表現（約 0.67MB VRAM）。
 */
function createBridgeConcreteTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    for (let y = 0; y < h; y += 1) {
      // y=0 上端 (v=1), y=h-1 下端・喫水線 (v=0)
      const vTopDown = y / (h - 1);
      // 水平打継ぎライン（4段）
      const liftPhase = (vTopDown * 4) % 1;
      const horizSeam =
        liftPhase < 0.035 || liftPhase > 0.965 ? 0.84 : 1.0;

      // 喫水線付近（下部 30%）の潮位・濡れ暗化＆海藻帯
      const wetRaw = Math.max(0, (vTopDown - 0.68) / 0.32);
      const wetSmooth = wetRaw * wetRaw * (3 - 2 * wetRaw);

      for (let x = 0; x < w; x += 1) {
        const u = x / w;
        const nMacro = samplePeriodicNoise(u, vTopDown, 6, 4, 3109);
        const nGrain = samplePeriodicNoise(u, vTopDown, 36, 18, 3251);
        const nStreak = samplePeriodicNoise(u, vTopDown * 0.22, 42, 1, 3389);

        // 縦型枠目地（8列）
        const panelPhase = (u * 8) % 1;
        const vertSeam =
          panelPhase < 0.018 || panelPhase > 0.982 ? 0.86 : 1.0;

        // 潮位の波打つ濡れ境界
        const tideWave = samplePeriodicNoise(u, 0.5, 10, 1, 3491) * 0.16;
        const localWet = Math.max(
          0,
          Math.min(1, wetSmooth * (0.82 + tideWave * 1.6)),
        );
        const rainStreak =
          nStreak > 0.64
            ? ((nStreak - 0.64) / 0.36) * (0.28 + vTopDown * 0.72) * 20
            : 0;

        const base =
          148 +
          (nMacro - 0.5) * 20 +
          (nGrain - 0.5) * 16 -
          rainStreak;
        const seamMul = Math.min(horizSeam, vertSeam);
        const wetDarken = 1.0 - localWet * 0.44;

        // 濡れ帯の下端はわずかに潮緑・暗灰寄りへ
        const r = (base * wetDarken - localWet * 10) * seamMul;
        const g = (base * wetDarken + 2 - localWet * 6) * seamMul;
        const b = (base * wetDarken + 5 - localWet * 12) * seamMul;

        const idx = (y * w + x) * 4;
        data[idx] = Math.max(36, Math.min(208, Math.round(r)));
        data[idx + 1] = Math.max(40, Math.min(212, Math.round(g)));
        data[idx + 2] = Math.max(42, Math.min(216, Math.round(b)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// ジオメトリ合成ユーティリティ
// ============================================================================

function makeBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeCyl(
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

// ============================================================================
// メインビルダー：竹芝ベイサイドエリア全構造物・動く演出・完全コライダー
// ============================================================================

export function buildTakeshibaBaysideStructures(
  parent: THREE.Object3D,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  sharedPbr?: SharedPbrTexturePack,
): TakeshibaBaysideStructuresHandle {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const group = new THREE.Group();
  group.name = 'TakeshibaBaysideStructures';
  parent.add(group);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const nightEmissives: NightEmissiveEntry[] = [];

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
  const registerNightEmissive = (
    mat: THREE.MeshStandardMaterial,
    hex: number,
    dayIntensity: number,
    nightIntensity: number,
  ): void => {
    nightEmissives.push({
      mat,
      color: new THREE.Color(hex),
      dayIntensity,
      nightIntensity,
    });
  };

  // =========================================================================
  // 0. 共有マテリアル＆テクスチャ生成（共有 PBR を全面活用し VRAM 極小化）
  // =========================================================================
  const stonePavingTex = trackTex(createStonePavingTexture(aniso));
  const woodDeckTex = trackTex(createWoodDeckTexture(aniso));
  const bayWaterNormalTex = trackTex(createBayWaterNormalTexture(aniso));
  const stripedAwningTex = trackTex(createStripedAwningTexture(aniso));
  const showcaseTex = trackTex(createSouvenirShowcaseTexture(aniso));
  const lampHaloTex = trackTex(createSoftHaloTexture());
  const contactAoTex = trackTex(createContactAoTexture());

  const whiteArchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.84,
    }),
  );

  const creamStuccoMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4eadc,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.03,
      envMapIntensity: 0.8,
    }),
  );

  const oceanBlueArchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.56,
      metalness: 0.14,
      envMapIntensity: 0.86,
    }),
  );

  const skyAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.42,
      metalness: 0.18,
      envMapIntensity: 0.86,
    }),
  );

  const coastalWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc28a5c,
      map: woodDeckTex,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.03,
      envMapIntensity: 0.78,
    }),
  );

  const darkTimberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b452a,
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 0.76,
    }),
  );

  const slateRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughness: 0.62,
      metalness: 0.22,
      envMapIntensity: 0.84,
    }),
  );

  const terracottaRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb4533c,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.76,
      metalness: 0.06,
      envMapIntensity: 0.8,
    }),
  );

  const steelWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.38,
      metalness: 0.62,
      envMapIntensity: 0.88,
    }),
  );
  applySharedMetalPbr(steelWhiteMat, sharedPbr);

  const steelNavyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      roughness: 0.42,
      metalness: 0.64,
      envMapIntensity: 0.86,
    }),
  );
  applySharedMetalPbr(steelNavyMat, sharedPbr);

  const castIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a3441,
      roughness: 0.54,
      metalness: 0.68,
      envMapIntensity: 0.84,
    }),
  );
  applySharedMetalPbr(castIronMat, sharedPbr);

  const concreteSeawallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb9c2cc,
      map: sharedPbr?.curbColorMap ?? null,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );

  const aquariumGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.16,
      metalness: 0.22,
      envMapIntensity: 0.94,
    }),
  );
  registerNightEmissive(aquariumGlassMat, 0x38d9ff, 0.06, 0.88);

  const warmWindowGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7aa4c4,
      emissiveMap: sharedPbr?.buildingWindowEmissiveMap ?? null,
      roughness: 0.18,
      metalness: 0.2,
      envMapIntensity: 0.92,
    }),
  );
  registerNightEmissive(warmWindowGlassMat, 0xffdf9e, 0.0, 1.05);

  const shopWarmGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe4b5,
      roughness: 0.35,
      metalness: 0.08,
      envMapIntensity: 0.82,
    }),
  );
  registerNightEmissive(shopWarmGlowMat, 0xffd584, 0.14, 1.05);

  // =========================================================================
  // 1. 地盤・石畳・ウッドデッキプロムナード・桟橋・護岸・東京湾水面
  // =========================================================================
  const plazaBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdfd8cc,
      map: stonePavingTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.8,
    }),
  );

  // FIX-BAYSIDE-QUALITY1: ウッドデッキ直下の重なり天面を完全排除（陸地天面 Y=0.060 は内陸部のみとし、
  // デッキ直下は上面 Y=-0.10 の護岸基礎ブロックへ分離して距離依存 Z-fighting を根絶）
  const landSlabH = 2.4;
  const landBottomY = TAKESHIBA_BASE_GROUND_Y - landSlabH;
  const underDeckTopY = -0.1;
  const underDeckH = underDeckTopY - landBottomY;
  const underDeckCy = (underDeckTopY + landBottomY) * 0.5;
  const addLandBox = (
    parts: THREE.BufferGeometry[],
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    topY: number,
    height: number,
  ): void => {
    parts.push(
      makeBox(
        maxX - minX,
        height,
        maxZ - minZ,
        (minX + maxX) * 0.5,
        topY - height * 0.5,
        (minZ + maxZ) * 0.5,
      ),
    );
  };
  const landParts: THREE.BufferGeometry[] = [];
  // 内陸舗装ベース（北・東ウッドデッキと XZ 非重複）
  addLandBox(
    landParts,
    TAKESHIBA_LAND_RECT.minX,
    60.0,
    -22.0,
    TAKESHIBA_LAND_RECT.maxZ,
    TAKESHIBA_BASE_GROUND_Y,
    landSlabH,
  );
  addLandBox(
    landParts,
    60.0,
    TAKESHIBA_LAND_RECT.maxX,
    59.0,
    TAKESHIBA_LAND_RECT.maxZ,
    TAKESHIBA_BASE_GROUND_Y,
    landSlabH,
  );
  addLandBox(
    landParts,
    TAKESHIBA_LAND_RECT.minX,
    -74.0,
    TAKESHIBA_LAND_RECT.minZ,
    -22.0,
    TAKESHIBA_BASE_GROUND_Y,
    landSlabH,
  );
  // ウッドデッキ直下の護岸基礎（デッキ下面 Y=-0.084 より更に下の Y=-0.10 止め）
  addLandBox(
    landParts,
    -74.0,
    74.0,
    -44.0,
    -22.0,
    underDeckTopY,
    underDeckH,
  );
  addLandBox(
    landParts,
    60.0,
    74.0,
    -22.0,
    59.0,
    underDeckTopY,
    underDeckH,
  );
  const landMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(landParts, true)),
    plazaBaseMat,
  );
  landMesh.name = 'TakeshibaLandApron';
  landMesh.castShadow = false;
  landMesh.receiveShadow = true;
  group.add(landMesh);

  // 中央メインストリート＆駅前広場の明るい舗装アクセント（非重複クリップ＋polygonOffset で Z-fighting 完全防止）
  const boulevardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6d5bc,
      map: stonePavingTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.86,
      metalness: 0.03,
      envMapIntensity: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const clippedBoulevardRect = {
    minX: TAKESHIBA_MAIN_BOULEVARD_RECT.minX,
    maxX: TAKESHIBA_MAIN_BOULEVARD_RECT.maxX,
    minZ: TAKESHIBA_MAIN_BOULEVARD_RECT.minZ,
    maxZ: Math.min(
      TAKESHIBA_MAIN_BOULEVARD_RECT.maxZ,
      TAKESHIBA_STATION_PLAZA_RECT.minZ,
    ),
  };
  const bvdParts: THREE.BufferGeometry[] = [];
  for (const r of [clippedBoulevardRect, TAKESHIBA_STATION_PLAZA_RECT]) {
    const g = new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ);
    g.rotateX(-Math.PI / 2);
    g.translate(
      (r.minX + r.maxX) * 0.5,
      TAKESHIBA_PROMENADE_Y,
      (r.minZ + r.maxZ) * 0.5,
    );
    bvdParts.push(g);
  }
  const boulevardMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(bvdParts, true)),
    boulevardMat,
  );
  boulevardMesh.name = 'TakeshibaMainBoulevard';
  boulevardMesh.receiveShadow = true;
  group.add(boulevardMesh);

  // 海辺の緑地帯・芝生ポケット
  const greenPatchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b7a47,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.74,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const greenParts: THREE.BufferGeometry[] = [];
  for (const r of TAKESHIBA_GREEN_PATCHES) {
    const g = new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ);
    g.rotateX(-Math.PI / 2);
    g.translate(
      (r.minX + r.maxX) * 0.5,
      TAKESHIBA_BASE_GROUND_Y + 0.012,
      (r.minZ + r.maxZ) * 0.5,
    );
    greenParts.push(g);
  }
  const greenMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(greenParts, true)),
    greenPatchMat,
  );
  greenMesh.name = 'TakeshibaGreenPatches';
  greenMesh.receiveShadow = true;
  group.add(greenMesh);

  // ウッドデッキ（北岸・東岸）＆ 船着き場桟橋（Pier）を1つの結合メッシュで描画
  // FIX-BAYSIDE-QUALITY1: 直下の重複天面を除去済みのため不要な polygonOffset を外し、
  // 接地影 AO・デカールとの深度干渉および桟橋杭の角度依存フリッカーを根絶
  const boardwalkDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a373,
      map: woodDeckTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 0.8,
    }),
  );
  const deckParts: THREE.BufferGeometry[] = [];
  for (const r of TAKESHIBA_BOARDWALK_RECTS) {
    deckParts.push(
      makeBox(
        r.maxX - r.minX,
        0.16,
        r.maxZ - r.minZ,
        (r.minX + r.maxX) * 0.5,
        TAKESHIBA_BOARDWALK_Y - 0.08,
        (r.minZ + r.maxZ) * 0.5,
      ),
    );
  }
  // 桟橋デッキ（上面 Y=0.082 / 下面 Y=-0.258）
  const pierW = TAKESHIBA_PIER_RECT.maxX - TAKESHIBA_PIER_RECT.minX;
  const pierD = TAKESHIBA_PIER_RECT.maxZ - TAKESHIBA_PIER_RECT.minZ;
  const pierCx = (TAKESHIBA_PIER_RECT.minX + TAKESHIBA_PIER_RECT.maxX) * 0.5;
  const pierCz = (TAKESHIBA_PIER_RECT.minZ + TAKESHIBA_PIER_RECT.maxZ) * 0.5;
  deckParts.push(
    makeBox(pierW, 0.34, pierD, pierCx, TAKESHIBA_PIER_Y - 0.17, pierCz),
  );
  const boardwalkMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(deckParts, true)),
    boardwalkDeckMat,
  );
  boardwalkMesh.name = 'TakeshibaWoodBoardwalkAndPier';
  boardwalkMesh.receiveShadow = true;
  group.add(boardwalkMesh);

  // FIX-BAYSIDE-QUALITY1: 護岸笠石＋桟橋下のコンクリート杭（ウッドデッキ貫通バグの根本修正）
  // - 笠石は桟橋入口 (X∈[-18,+4]) を開口分割し、ウッドデッキ外縁 (Z=-44.22 / X=74.22) かつ
  //   上面 Y=TAKESHIBA_BOARDWALK_Y-0.014 (0.062m) に抑えて床面貫通を 0mm 化
  // - 桟橋コンクリート杭は上面 Y=-0.23m（桟橋床下面 Y=-0.258m に 2.8cm 接合・上面 Y=+0.082m より
  //   31.2cm 下方）へ下げ、旧設定 (topY=+0.100m > 0.082m) による 8 角形灰色プレートの床突き抜けを根治
  const copingTopY = TAKESHIBA_BOARDWALK_Y - 0.014;
  const copingH = 0.42;
  const copingCy = copingTopY - copingH * 0.5;
  const seawallParts: THREE.BufferGeometry[] = [
    // 北岸西側 護岸笠石 (X∈[-75, -18], Z∈[-44.44, -44.00])
    makeBox(57.0, copingH, 0.44, -46.5, copingCy, -44.22),
    // 北岸東側 護岸笠石 (X∈[+4, +74.44], Z∈[-44.44, -44.00])
    makeBox(70.44, copingH, 0.44, 39.22, copingCy, -44.22),
    // 東岸 護岸笠石 (X∈[+74.00, +74.44], Z∈[-44, +59])
    makeBox(0.44, copingH, 103.0, 74.22, copingCy, 7.5),
    // 護岸下部コンクリート壁面（海面下 -2.34m まで連続接地）
    makeBox(57.0, underDeckH, 0.44, -46.5, underDeckCy, -44.22),
    makeBox(70.44, underDeckH, 0.44, 39.22, underDeckCy, -44.22),
    makeBox(0.44, underDeckH, 103.0, 74.22, underDeckCy, 7.5),
  ];
  for (let px = -16.8; px <= 2.8; px += 4.9) {
    for (let pz = -46.5; pz >= -62.5; pz -= 5.2) {
      seawallParts.push(makeCyl(0.32, 0.38, 2.7, 8, px, -1.58, pz));
    }
  }
  const seawallMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(seawallParts, true)),
    concreteSeawallMat,
  );
  seawallMesh.name = 'TakeshibaSeawallAndPilings';
  seawallMesh.receiveShadow = true;
  group.add(seawallMesh);

  // 東京湾の波アニメ海面（1 DC・UV スクロールで穏やかにきらめく）
  const bayWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a729e,
      normalMap: bayWaterNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.16,
      metalness: 0.18,
      envMapIntensity: 0.96,
    }),
  );
  const bayWaterGeo = trackGeo(new THREE.PlaneGeometry(980, 980));
  bayWaterGeo.rotateX(-Math.PI / 2);
  const bayWaterMesh = new THREE.Mesh(bayWaterGeo, bayWaterMat);
  bayWaterMesh.name = 'TakeshibaBayWater';
  bayWaterMesh.position.set(110, TAKESHIBA_WATER_Y, -170);
  bayWaterMesh.castShadow = false;
  bayWaterMesh.receiveShadow = false;
  group.add(bayWaterMesh);

  // =========================================================================
  // 2. 回る大観覧車（ランドマーク・16 ゴンドラ常時水平回転＋夜間イルミ）
  // =========================================================================
  const fw = TAKESHIBA_FERRIS_WHEEL_SPEC;
  const ferrisGroup = new THREE.Group();
  ferrisGroup.name = 'TakeshibaFerrisWheel';
  ferrisGroup.position.set(fw.centerX, fw.baseY, fw.centerZ);
  ferrisGroup.rotation.y = fw.rotationY;
  group.add(ferrisGroup);

  // 土台プラットフォーム＋搭乗ゲート棟＋Aフレーム支柱（マテリアル別に結合）
  const ferrisBaseParts: THREE.BufferGeometry[] = [
    makeBox(18.6, 0.65, 13.8, 0, 0.325, 0),
    makeBox(15.2, 0.25, 10.6, 0, 0.775, 0),
    // チケット・搭乗ブース
    makeBox(6.8, 3.6, 4.2, -5.2, 2.45, 3.8),
  ];
  const ferrisBaseMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(ferrisBaseParts, true)),
    whiteArchMat,
  );
  ferrisBaseMesh.receiveShadow = true;
  ferrisGroup.add(ferrisBaseMesh);

  // Aフレーム鋼鉄支柱4本＋クロスブレース
  const legParts: THREE.BufferGeometry[] = [];
  const legSpreadX = 7.4;
  const legSpreadZ = 2.6;
  const hubY = fw.hubHeight;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const start = new THREE.Vector3(sx * legSpreadX, 0.65, sz * (legSpreadZ + 1.4));
      const end = new THREE.Vector3(0, hubY, sz * 1.45);
      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
      const cyl = new THREE.CylinderGeometry(0.38, 0.56, len, 10);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir.clone().normalize(),
      );
      cyl.applyQuaternion(q);
      cyl.translate(mid.x, mid.y, mid.z);
      legParts.push(cyl);
    }
    // 水平クロス梁
    legParts.push(makeBox(0.38, 0.38, 5.4, sx * 3.8, hubY * 0.48, 0));
  }
  // 中央ハブ車軸
  legParts.push(makeCyl(1.45, 1.45, 4.4, 16, 0, hubY, 0, Math.PI * 0.5, 0, 0));
  const ferrisLegsMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(legParts, true)),
    steelWhiteMat,
  );
  ferrisGroup.add(ferrisLegsMesh);

  // 観覧車看板（搭乗口正面）
  const ferrisSignTex = trackTex(
    createBaysideSignTexture(
      'たけしば だい かんらんしゃ',
      'うみ と まち が みえるよ！',
      '#1e1b4b',
      '#f59e0b',
      '#ffffff',
      aniso,
      'ferris',
    ),
  );
  const ferrisSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: ferrisSignTex,
      emissiveMap: ferrisSignTex,
      roughness: 0.36,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(ferrisSignMat, 0xffffff, 0.2, 0.95);
  const ferrisSignMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.6, 1.9, 0.24)),
    ferrisSignMat,
  );
  ferrisSignMesh.position.set(-5.2, 4.8, 5.95);
  ferrisGroup.add(ferrisSignMesh);

  // 回転ホイール本体（二重外リム＋内トラスリング＋16 スポークを結合 1 DC）
  const wheelRotorGroup = new THREE.Group();
  wheelRotorGroup.name = 'FerrisWheelRotor';
  wheelRotorGroup.position.set(0, hubY, 0);
  ferrisGroup.add(wheelRotorGroup);

  const rimParts: THREE.BufferGeometry[] = [];
  for (const rz of [-1.05, 1.05]) {
    const outerRing = new THREE.TorusGeometry(fw.wheelRadius, 0.28, 8, 48);
    outerRing.translate(0, 0, rz);
    rimParts.push(outerRing);

    const innerRing = new THREE.TorusGeometry(fw.wheelRadius * 0.72, 0.18, 8, 40);
    innerRing.translate(0, 0, rz);
    rimParts.push(innerRing);

    const hubRing = new THREE.TorusGeometry(fw.wheelRadius * 0.24, 0.18, 8, 24);
    hubRing.translate(0, 0, rz);
    rimParts.push(hubRing);
  }
  for (let i = 0; i < fw.gondolaCount; i += 1) {
    const angle = (i / fw.gondolaCount) * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (const rz of [-1.05, 1.05]) {
      const spoke = new THREE.CylinderGeometry(0.11, 0.11, fw.wheelRadius, 6);
      spoke.rotateZ(angle - Math.PI * 0.5);
      spoke.translate(ca * fw.wheelRadius * 0.5, sa * fw.wheelRadius * 0.5, rz);
      rimParts.push(spoke);
    }
    // ゴンドラ吊り下げ横バー
    rimParts.push(
      makeCyl(
        0.1,
        0.1,
        2.2,
        6,
        ca * fw.wheelRadius,
        sa * fw.wheelRadius,
        0,
        Math.PI * 0.5,
        0,
        0,
      ),
    );
  }
  const wheelRimMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(rimParts, true)),
    steelWhiteMat,
  );
  wheelRotorGroup.add(wheelRimMesh);

  // 観覧車夜間 LED イルミネーションノード（32 基 InstancedMesh 1 DC）
  const ledCount = fw.gondolaCount * 2;
  const ferrisLedGeo = trackGeo(new THREE.SphereGeometry(0.32, 8, 6));
  const ferrisLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.1,
      envMapIntensity: 0.75,
    }),
  );
  registerNightEmissive(ferrisLedMat, 0xffffff, 0.08, 1.65);
  const ferrisLedInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(ferrisLedGeo, ferrisLedMat, ledCount);
  ferrisLedInst.castShadow = false;
  ferrisLedInst.receiveShadow = false;
  const ledPalette = [
    0xf43f5e, 0xf97316, 0xfacc15, 0x22c55e, 0x06b6d4, 0x3b82f6, 0xa855f7, 0xec4899,
  ];
  for (let i = 0; i < fw.gondolaCount; i += 1) {
    const angle = (i / fw.gondolaCount) * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    _gondolaColor.setHex(ledPalette[i % ledPalette.length]);
    for (let side = 0; side < 2; side += 1) {
      const idx = i * 2 + side;
      const rz = side === 0 ? -1.28 : 1.28;
      _gondolaDummy.position.set(ca * (fw.wheelRadius - 0.1), sa * (fw.wheelRadius - 0.1), rz);
      _gondolaDummy.rotation.set(0, 0, 0);
      _gondolaDummy.scale.setScalar(1);
      _gondolaDummy.updateMatrix();
      ferrisLedInst.setMatrixAt(idx, _gondolaDummy.matrix);
      ferrisLedInst.setColorAt(idx, _gondolaColor);
    }
  }
  ferrisLedInst.instanceMatrix.needsUpdate = true;
  if (ferrisLedInst.instanceColor) ferrisLedInst.instanceColor.needsUpdate = true;
  wheelRotorGroup.add(ferrisLedInst);

  // カラフルなゴンドラ 16 基（本体 1 DC ＋ パノラマ窓 1 DC — 常時水平を保つ！）
  const gondolaBodyGeo = trackGeo(
    mergeSimpleGeometries(
      [
        // 吊り下げアーム
        makeBox(0.16, 1.15, 0.16, 0, -0.58, 0),
        // 丸み屋根キャップ
        makeCyl(0.75, 1.12, 0.42, 8, 0, -1.22, 0),
        // キャビン下部シェル
        makeBox(2.0, 1.05, 1.65, 0, -2.55, 0),
      ],
      true,
    ),
  );
  const gondolaGlassGeo = trackGeo(makeBox(1.88, 0.92, 1.54, 0, -1.78, 0));

  const gondolaBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.2,
      envMapIntensity: 0.88,
    }),
  );
  const gondolaGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc8ebff,
      roughness: 0.14,
      metalness: 0.24,
      envMapIntensity: 0.94,
    }),
  );
  registerNightEmissive(gondolaGlassMat, 0xffe4a8, 0.04, 0.92);

  const gondolaBodyInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(gondolaBodyGeo, gondolaBodyMat, fw.gondolaCount);
  const gondolaGlassInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(gondolaGlassGeo, gondolaGlassMat, fw.gondolaCount);
  gondolaBodyInst.castShadow = false;
  gondolaGlassInst.castShadow = false;
  for (let i = 0; i < fw.gondolaCount; i += 1) {
    _gondolaColor.setHex(ledPalette[i % ledPalette.length]);
    gondolaBodyInst.setColorAt(i, _gondolaColor);
  }
  if (gondolaBodyInst.instanceColor) gondolaBodyInst.instanceColor.needsUpdate = true;
  // ferrisGroup に直接置くことでホイール角に応じて常に水平姿勢 (rotation=0) を高速更新
  ferrisGroup.add(gondolaBodyInst);
  ferrisGroup.add(gondolaGlassInst);

  const updateFerrisGondolas = (wheelAngle: number): void => {
    for (let i = 0; i < fw.gondolaCount; i += 1) {
      const a = wheelAngle + (i / fw.gondolaCount) * Math.PI * 2;
      _gondolaDummy.position.set(
        Math.cos(a) * fw.wheelRadius,
        hubY + Math.sin(a) * fw.wheelRadius,
        0,
      );
      _gondolaDummy.rotation.set(0, 0, 0);
      _gondolaDummy.scale.setScalar(1);
      _gondolaDummy.updateMatrix();
      gondolaBodyInst.setMatrixAt(i, _gondolaDummy.matrix);
      gondolaGlassInst.setMatrixAt(i, _gondolaDummy.matrix);
    }
    gondolaBodyInst.instanceMatrix.needsUpdate = true;
    gondolaGlassInst.instanceMatrix.needsUpdate = true;
  };
  updateFerrisGondolas(0);

  // =========================================================================
  // 3. 水族館（たけしば すいぞくかん）＋ 屋外イルカ＆クジラ水槽モニュメント
  // =========================================================================
  const aqGroup = new THREE.Group();
  aqGroup.name = 'TakeshibaAquarium';
  aqGroup.position.set(-44.0, TAKESHIBA_BASE_GROUND_Y, -5.0);
  group.add(aqGroup);

  // 白い段状モダン外壁＋側翼＋エントランス支柱
  const aqWhiteParts: THREE.BufferGeometry[] = [
    // メイン2層ボリューム（X:34m × Z:20m × H:9.2m）
    makeBox(33.2, 9.2, 19.6, 0, 4.6, -0.8),
    // 上層展望デッキボリューム
    makeBox(22.0, 3.2, 13.6, 0, 10.6, -1.6),
    // 正面ガラスファサード左右の白い斜めフィン壁
    makeBox(3.4, 9.4, 3.2, -14.8, 4.7, 9.6),
    makeBox(3.4, 9.4, 3.2, 14.8, 4.7, 9.6),
    // エントランス庇の柱
    makeCyl(0.32, 0.36, 4.4, 10, -5.4, 2.2, 10.4),
    makeCyl(0.32, 0.36, 4.4, 10, 5.4, 2.2, 10.4),
  ];
  const aqWhiteMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(aqWhiteParts, true)),
    whiteArchMat,
  );
  aqWhiteMesh.receiveShadow = true;
  aqGroup.add(aqWhiteMesh);

  // 波モチーフの曲線屋根（ExtrudeGeometry で波打つシルエット）＋青い外装バンド
  const waveShape = new THREE.Shape();
  waveShape.moveTo(-17.8, 0);
  const waveSegs = 24;
  for (let i = 0; i <= waveSegs; i += 1) {
    const t = i / waveSegs;
    const wx = -17.8 + t * 35.6;
    const wy = 1.45 + Math.sin(t * Math.PI * 3.0) * 0.95 + Math.sin(t * Math.PI) * 1.1;
    waveShape.lineTo(wx, wy);
  }
  waveShape.lineTo(17.8, 0);
  waveShape.closePath();
  const waveRoofGeo = new THREE.ExtrudeGeometry(waveShape, {
    depth: 21.8,
    bevelEnabled: false,
  });
  waveRoofGeo.translate(0, 11.6, -11.2);

  const aqBlueParts: THREE.BufferGeometry[] = [
    waveRoofGeo,
    // エントランス曲庇＆ブルーライン帯
    makeBox(13.2, 0.65, 3.4, 0, 4.65, 9.8),
    makeBox(33.8, 0.55, 20.2, 0, 9.15, -0.8),
    makeBox(22.6, 0.5, 14.2, 0, 12.1, -1.6),
  ];
  const aqBlueMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(aqBlueParts, true)),
    oceanBlueArchMat,
  );
  aqGroup.add(aqBlueMesh);

  // パノラマガラスファサード＋マリオン柱
  const aqGlassParts: THREE.BufferGeometry[] = [
    makeBox(25.6, 7.6, 0.45, 0, 4.4, 9.0),
    makeBox(18.0, 2.2, 0.45, 0, 10.5, 5.25),
    // 東側・北側の海望ガラス帯
    makeBox(0.45, 5.6, 13.5, 16.65, 4.6, -1.0),
    makeBox(24.0, 5.2, 0.45, 0, 4.8, -10.65),
  ];
  const aqGlassMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(aqGlassParts, true)),
    aquariumGlassMat,
  );
  aqGroup.add(aqGlassMesh);

  // 入口アーチ＆「たけしば すいぞくかん」看板（ペンギン＆クジラ入り）
  const aqSignTex = trackTex(
    createBaysideSignTexture(
      'たけしば すいぞくかん',
      'イルカ・ペンギン・うみの いきもの',
      '#0c4a6e',
      '#38bdf8',
      '#ffffff',
      aniso,
      'aquarium',
    ),
  );
  const aqSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: aqSignTex,
      emissiveMap: aqSignTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.85,
    }),
  );
  registerNightEmissive(aqSignMat, 0xffffff, 0.22, 1.0);
  const aqSignMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(11.6, 2.55, 0.3)),
    aqSignMat,
  );
  aqSignMesh.position.set(0, 6.25, 11.15);
  aqGroup.add(aqSignMesh);

  // 屋外展示プール＆イルカ・クジラモニュメント（水族館正面 (-44, +15)）
  const monGroup = new THREE.Group();
  monGroup.name = 'TakeshibaAquariumMonument';
  monGroup.position.set(-44.0, TAKESHIBA_BASE_GROUND_Y, 15.0);
  group.add(monGroup);

  const poolRimParts: THREE.BufferGeometry[] = [
    makeBox(10.6, 0.92, 0.65, 0, 0.46, -3.1),
    makeBox(10.6, 0.92, 0.65, 0, 0.46, 3.1),
    makeBox(0.65, 0.92, 6.8, -5.0, 0.46, 0),
    makeBox(0.65, 0.92, 6.8, 5.0, 0.46, 0),
    // 中央モニュメント台座岩
    makeCyl(1.45, 2.0, 1.1, 10, 0, 0.55, 0),
  ];
  const poolRimMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(poolRimParts, true)),
    whiteArchMat,
  );
  poolRimMesh.receiveShadow = true;
  monGroup.add(poolRimMesh);

  // 屋外展示水槽のターコイズ水面（夜間ライトアップ付き）
  const poolWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      normalMap: bayWaterNormalTex,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.14,
      metalness: 0.12,
      envMapIntensity: 0.92,
    }),
  );
  registerNightEmissive(poolWaterMat, 0x22d3ee, 0.08, 0.72);
  const poolWaterMesh = new THREE.Mesh(
    trackGeo(makeBox(9.4, 0.12, 5.6, 0, 0.74, 0)),
    poolWaterMat,
  );
  monGroup.add(poolWaterMesh);

  // 跳ねるイルカ＆親クジラの彫刻モニュメント（滑らかな多段造形）
  const marineSculptParts: THREE.BufferGeometry[] = [];
  // 親クジラ胴体（楕円プロファイル LatheGeometry）
  const whalePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -1.9),
    new THREE.Vector2(0.45, -1.55),
    new THREE.Vector2(0.86, -0.75),
    new THREE.Vector2(0.92, 0.25),
    new THREE.Vector2(0.64, 1.25),
    new THREE.Vector2(0.24, 1.85),
    new THREE.Vector2(0.01, 2.1),
  ];
  const whaleBody = new THREE.LatheGeometry(whalePts, 14);
  whaleBody.rotateZ(Math.PI * 0.42);
  whaleBody.translate(-0.7, 2.15, -0.2);
  marineSculptParts.push(whaleBody);
  // クジラ尾びれ＆胸びれ
  marineSculptParts.push(makeBox(0.18, 0.9, 1.55, 1.1, 1.75, -0.2, 0, 0, 0.45));
  marineSculptParts.push(makeBox(0.95, 0.16, 0.65, -0.6, 1.65, 0.78, 0.32, 0.2, 0));
  marineSculptParts.push(makeBox(0.95, 0.16, 0.65, -0.6, 1.65, -1.18, -0.32, -0.2, 0));

  // 跳ねる子イルカ（右上でアーチジャンプ）
  const dolphinBody = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, -1.1),
      new THREE.Vector2(0.26, -0.75),
      new THREE.Vector2(0.38, 0.0),
      new THREE.Vector2(0.24, 0.75),
      new THREE.Vector2(0.08, 1.15),
      new THREE.Vector2(0.01, 1.3),
    ],
    12,
  );
  dolphinBody.rotateZ(-Math.PI * 0.34);
  dolphinBody.translate(2.15, 3.05, 0.45);
  marineSculptParts.push(dolphinBody);
  marineSculptParts.push(makeBox(0.14, 0.45, 0.75, 1.15, 2.48, 0.45, 0, 0, -0.5));

  const marineSculptMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(marineSculptParts, true)),
    skyAccentMat,
  );
  monGroup.add(marineSculptMesh);

  // =========================================================================
  // 4. お土産屋さん（おみやげ ショップ「たけしばマーケット」）
  // =========================================================================
  const mktGroup = new THREE.Group();
  mktGroup.name = 'TakeshibaSouvenirMarket';
  mktGroup.position.set(-44.0, TAKESHIBA_BASE_GROUND_Y, 35.5);
  group.add(mktGroup);

  const mktWallParts: THREE.BufferGeometry[] = [
    makeBox(25.4, 5.8, 14.4, 0, 2.9, 0),
    // 2階屋根裏アクセント切妻壁
    makeBox(24.6, 1.6, 13.6, 0, 6.5, 0),
  ];
  const mktWallMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktWallParts, true)),
    creamStuccoMat,
  );
  mktWallMesh.receiveShadow = true;
  mktGroup.add(mktWallMesh);

  // 温かみのあるテラコッタ切妻屋根＋庇
  const mktRoofParts: THREE.BufferGeometry[] = [
    makeBox(27.0, 0.45, 8.6, 0, 7.65, -3.7, 0.24, 0, 0),
    makeBox(27.0, 0.45, 8.6, 0, 7.65, 3.7, -0.24, 0, 0),
    makeBox(27.2, 0.55, 0.7, 0, 8.68, 0),
  ];
  const mktRoofMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktRoofParts, true)),
    terracottaRoofMat,
  );
  mktGroup.add(mktRoofMesh);

  // カラフルなストライプオーニング（東正面＆南側面）
  const marketAwningMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      map: stripedAwningTex,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.76,
    }),
  );
  const mktAwningParts: THREE.BufferGeometry[] = [
    makeBox(2.2, 0.16, 13.6, 13.6, 3.85, 0, 0, 0, -0.26),
    makeBox(22.0, 0.16, 2.2, 0, 3.85, 8.1, 0.26, 0, 0),
  ];
  const mktAwningMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktAwningParts, true)),
    marketAwningMat,
  );
  mktGroup.add(mktAwningMesh);

  // 商品棚の見えるショーウィンドウ（東側メイン通り向き＆南側広場向き）
  const showcaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: showcaseTex,
      emissiveMap: showcaseTex,
      roughness: 0.22,
      metalness: 0.08,
      envMapIntensity: 0.88,
    }),
  );
  registerNightEmissive(showcaseMat, 0xfff3d6, 0.18, 0.92);
  const showcaseEast = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(11.6, 2.8)),
    showcaseMat,
  );
  showcaseEast.position.set(12.78, 2.0, 0);
  showcaseEast.rotation.y = Math.PI * 0.5;
  mktGroup.add(showcaseEast);

  const showcaseSouth = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(16.0, 2.8)),
    showcaseMat,
  );
  showcaseSouth.position.set(0, 2.0, 7.28);
  mktGroup.add(showcaseSouth);

  // お土産屋さん看板（東側＋南側 2 面）
  const mktSignTex = trackTex(
    createBaysideSignTexture(
      'おみやげ たけしばマーケット',
      'ぬいぐるみ・おかし・うみのグッズ',
      '#831843',
      '#facc15',
      '#ffffff',
      aniso,
      'market',
    ),
  );
  const mktSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: mktSignTex,
      emissiveMap: mktSignTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(mktSignMat, 0xffffff, 0.2, 0.95);
  const mktSignEast = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 2.1, 10.2)),
    mktSignMat,
  );
  mktSignEast.position.set(12.95, 5.2, 0);
  mktGroup.add(mktSignEast);

  const mktSignSouth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.8, 2.1, 0.28)),
    mktSignMat,
  );
  mktSignSouth.position.set(0, 5.2, 7.42);
  mktGroup.add(mktSignSouth);

  // 店頭ディスプレイ棚＆カラフルのぼり旗（東側店頭）
  const marketRackParts: THREE.BufferGeometry[] = [
    makeBox(1.1, 1.15, 5.2, 13.8, 0.58, -3.0),
    makeBox(0.8, 0.42, 0.8, 13.8, 1.36, -4.4),
    makeBox(0.8, 0.42, 0.8, 13.8, 1.36, -3.0),
    makeBox(0.8, 0.42, 0.8, 13.8, 1.36, -1.6),
  ];
  const marketRackMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(marketRackParts, true)),
    coastalWoodMat,
  );
  mktGroup.add(marketRackMesh);

  // のぼり旗 4 本（ポール＋布面）
  const noboriPoleParts: THREE.BufferGeometry[] = [];
  const noboriClothParts: THREE.BufferGeometry[] = [];
  const noboriOffsets: ReadonlyArray<readonly [number, number]> = [
    [14.2, 4.8],
    [14.2, 6.8],
    [9.8, 8.6],
    [-9.8, 8.6],
  ];
  for (const [nx, nz] of noboriOffsets) {
    noboriPoleParts.push(makeCyl(0.03, 0.035, 3.1, 6, nx, 1.55, nz));
    noboriPoleParts.push(makeBox(0.7, 0.04, 0.04, nx + 0.35, 3.05, nz));
    noboriClothParts.push(makeBox(0.68, 1.75, 0.03, nx + 0.35, 2.15, nz));
  }
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(noboriPoleParts, true)), steelWhiteMat),
  );
  const noboriClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.78,
    }),
  );
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(noboriClothParts, true)), noboriClothMat),
  );

  // =========================================================================
  // 5. 飲食店エリア（シーフードレストラン・うみべのカフェ・海辺の屋台 3 棟）
  // =========================================================================

  // 5-A. シーフード レストラン「うみべの レストラン」 (+45, +26)
  const restGroup = new THREE.Group();
  restGroup.name = 'TakeshibaSeafoodRestaurant';
  restGroup.position.set(45.0, TAKESHIBA_BASE_GROUND_Y, 26.0);
  group.add(restGroup);

  const restWallParts: THREE.BufferGeometry[] = [
    makeBox(21.4, 7.6, 15.2, 0, 3.8, 0),
    // 2階海望デッキバルコニー手すり壁
    makeBox(22.2, 1.1, 0.4, 0, 4.4, -8.0),
    makeBox(0.4, 1.1, 16.0, -11.0, 4.4, 0),
  ];
  const restWallMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(restWallParts, true)),
    creamStuccoMat,
  );
  restWallMesh.receiveShadow = true;
  restGroup.add(restWallMesh);

  const restTimberParts: THREE.BufferGeometry[] = [
    // 1階ウッドベランダ床＆柱
    makeBox(23.0, 0.28, 17.2, -0.8, 0.14, 0),
    makeBox(22.6, 0.35, 16.6, -0.6, 3.9, 0),
    makeBox(0.32, 3.8, 0.32, -11.2, 1.9, -7.6),
    makeBox(0.32, 3.8, 0.32, -11.2, 1.9, 0),
    makeBox(0.32, 3.8, 0.32, -11.2, 1.9, 7.6),
  ];
  restGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(restTimberParts, true)), darkTimberMat),
  );

  const restRoofParts: THREE.BufferGeometry[] = [
    makeBox(23.4, 0.45, 9.4, 0, 8.65, -4.1, 0.26, 0, 0),
    makeBox(23.4, 0.45, 9.4, 0, 8.65, 4.1, -0.26, 0, 0),
  ];
  restGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(restRoofParts, true)), slateRoofMat),
  );

  const restGlassParts: THREE.BufferGeometry[] = [
    makeBox(0.35, 5.8, 12.6, -10.75, 3.6, 0),
    makeBox(16.8, 5.6, 0.35, 0, 3.6, -7.65),
  ];
  restGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(restGlassParts, true)), warmWindowGlassMat),
  );

  const restSignTex = trackTex(
    createBaysideSignTexture(
      'うみべの レストラン',
      'シーフード・海のみえる テラスせき',
      '#1e3a5f',
      '#f97316',
      '#ffffff',
      aniso,
      'restaurant',
    ),
  );
  const restSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: restSignTex,
      emissiveMap: restSignTex,
      roughness: 0.35,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(restSignMat, 0xffffff, 0.2, 0.95);
  const restSignWest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 2.0, 9.8)),
    restSignMat,
  );
  restSignWest.position.set(-11.15, 6.2, 0);
  restGroup.add(restSignWest);

  // 5-B. うみべの カフェ (+17, +10)
  const cafeGroup = new THREE.Group();
  cafeGroup.name = 'TakeshibaSeasideCafe';
  cafeGroup.position.set(17.0, TAKESHIBA_BASE_GROUND_Y, 10.0);
  group.add(cafeGroup);

  const cafeWhiteMesh = new THREE.Mesh(
    trackGeo(
      mergeSimpleGeometries(
        [
          makeBox(13.4, 4.9, 11.4, 0, 2.45, 0),
          makeBox(14.4, 0.55, 12.4, 0, 5.15, 0),
        ],
        true,
      ),
    ),
    whiteArchMat,
  );
  cafeWhiteMesh.receiveShadow = true;
  cafeGroup.add(cafeWhiteMesh);

  const cafeAwningMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      map: stripedAwningTex,
      roughness: 0.75,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );
  cafeGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeBox(2.2, 0.16, 10.8, -7.6, 3.6, 0, 0, 0, 0.26),
            makeBox(12.2, 0.16, 2.2, 0, 3.6, -6.6, -0.26, 0, 0),
          ],
          true,
        ),
      ),
      cafeAwningMat,
    ),
  );
  cafeGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeBox(0.32, 2.9, 8.8, -6.75, 1.85, 0),
            makeBox(10.2, 2.9, 0.32, 0, 1.85, -5.75),
          ],
          true,
        ),
      ),
      shopWarmGlowMat,
    ),
  );

  const cafeSignTex = trackTex(
    createBaysideSignTexture(
      'うみべの カフェ',
      'ケーキ・コーヒー・テラスせき',
      '#0369a1',
      '#fde047',
      '#ffffff',
      aniso,
      'cafe',
    ),
  );
  const cafeSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: cafeSignTex,
      emissiveMap: cafeSignTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(cafeSignMat, 0xffffff, 0.2, 0.95);
  const cafeSignWest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 1.65, 7.6)),
    cafeSignMat,
  );
  cafeSignWest.position.set(-6.95, 5.15, 0);
  cafeGroup.add(cafeSignWest);

  // 5-C. 海辺の屋台・軽食ショップ 3 棟（カラフルオーニング＆ひらがなメニュー看板）
  const stallDefs: ReadonlyArray<{
    readonly cx: number;
    readonly cz: number;
    readonly title: string;
    readonly sub: string;
    readonly awningHex: number;
    readonly signBg: string;
    readonly signAccent: string;
  }> = [
    {
      cx: 13.25,
      cz: 41.0,
      title: 'うみべの ソフトクリーム',
      sub: 'バニラ・うみソーダ ¥350',
      awningHex: 0x38bdf8,
      signBg: '#0c4a6e',
      signAccent: '#38bdf8',
    },
    {
      cx: 22.75,
      cz: 41.0,
      title: 'あつあつ たこやき',
      sub: 'できたて 6こいり ¥450',
      awningHex: 0xef4444,
      signBg: '#7f1d1d',
      signAccent: '#f97316',
    },
    {
      cx: 32.25,
      cz: 41.0,
      title: 'クレープ ＆ ドリンク',
      sub: 'いちご・バナナチョコ ¥400',
      awningHex: 0xf59e0b,
      signBg: '#78350f',
      signAccent: '#facc15',
    },
  ];

  const stallWoodParts: THREE.BufferGeometry[] = [];
  const stallGlowParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < stallDefs.length; i += 1) {
    const st = stallDefs[i];
    const y0 = TAKESHIBA_BASE_GROUND_Y;
    // 屋台本体・カウンター・屋根枠
    stallWoodParts.push(makeBox(6.1, 1.15, 4.6, st.cx, y0 + 0.58, st.cz));
    stallWoodParts.push(makeBox(6.3, 0.14, 1.0, st.cx, y0 + 1.18, st.cz - 2.15));
    stallWoodParts.push(makeBox(6.1, 2.2, 2.6, st.cx, y0 + 2.25, st.cz + 1.0));
    stallWoodParts.push(makeBox(0.24, 2.2, 0.24, st.cx - 2.85, y0 + 2.25, st.cz - 2.05));
    stallWoodParts.push(makeBox(0.24, 2.2, 0.24, st.cx + 2.85, y0 + 2.25, st.cz - 2.05));
    // 屋台内部の暖かい明かり面
    stallGlowParts.push(makeBox(5.4, 1.65, 0.18, st.cx, y0 + 2.15, st.cz - 0.32));

    // 個別カラーのストライプオーニング
    const awningMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: st.awningHex,
        map: stripedAwningTex,
        roughness: 0.74,
        metalness: 0.04,
        envMapIntensity: 0.78,
      }),
    );
    const awningMesh = new THREE.Mesh(
      trackGeo(makeBox(6.6, 0.18, 2.8, st.cx, y0 + 3.35, st.cz - 1.5, -0.24, 0, 0)),
      awningMat,
    );
    group.add(awningMesh);

    // 屋台ひらがな看板（北向き・南向き両側から視認可能）
    const stSignTex = trackTex(
      createBaysideSignTexture(
        st.title,
        st.sub,
        st.signBg,
        st.signAccent,
        '#ffffff',
        aniso,
      ),
    );
    const stSignMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: stSignTex,
        emissiveMap: stSignTex,
        roughness: 0.35,
        metalness: 0.06,
        envMapIntensity: 0.84,
      }),
    );
    registerNightEmissive(stSignMat, 0xffffff, 0.22, 0.96);
    const stSignMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.6, 1.25, 0.22)),
      stSignMat,
    );
    stSignMesh.position.set(st.cx, y0 + 4.1, st.cz - 2.1);
    group.add(stSignMesh);
  }
  const stallsWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(stallWoodParts, true)),
    coastalWoodMat,
  );
  stallsWoodMesh.receiveShadow = true;
  group.add(stallsWoodMesh);
  group.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallGlowParts, true)), shopWarmGlowMat),
  );

  // =========================================================================
  // 6. 船着き場待合シェルター・駅前ウェルカム案内板・揺れる遊覧船 2 隻・灯台・遠景吊り橋
  // =========================================================================

  // 6-A. 船着き場待合シェルター（桟橋上 -14.7, -49.5）
  const pierShelterParts: THREE.BufferGeometry[] = [
    makeBox(3.8, 0.18, 5.6, -14.7, TAKESHIBA_PIER_Y + 3.2, -49.5),
    makeCyl(0.1, 0.12, 3.2, 8, -16.2, TAKESHIBA_PIER_Y + 1.6, -51.8),
    makeCyl(0.1, 0.12, 3.2, 8, -13.2, TAKESHIBA_PIER_Y + 1.6, -51.8),
    makeCyl(0.1, 0.12, 3.2, 8, -16.2, TAKESHIBA_PIER_Y + 1.6, -47.2),
    makeCyl(0.1, 0.12, 3.2, 8, -13.2, TAKESHIBA_PIER_Y + 1.6, -47.2),
    makeBox(0.28, 2.1, 4.4, -16.1, TAKESHIBA_PIER_Y + 1.2, -49.5),
  ];
  group.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(pierShelterParts, true)), steelNavyMat),
  );
  const pierSignTex = trackTex(
    createBaysideSignTexture(
      'ふなつきば / ゆうらんせん',
      'とうきょうわん クルーズ のりば',
      '#082f49',
      '#38bdf8',
      '#ffffff',
      aniso,
      'pier',
    ),
  );
  const pierSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: pierSignTex,
      emissiveMap: pierSignTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(pierSignMat, 0xffffff, 0.22, 0.96);
  const pierSignMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 1.35, 4.8)),
    pierSignMat,
  );
  pierSignMesh.position.set(-13.15, TAKESHIBA_PIER_Y + 3.4, -49.5);
  group.add(pierSignMesh);

  // 駅前ウェルカム案内板（駅スロープ出てすぐ北東 (-2.2, 51.5) に配置・導線を塞がない）
  const welcomeSignTex = trackTex(
    createBaysideSignTexture(
      'ようこそ たけしば ベイサイド！',
      '← すいぞくかん・おみやげ　↑ ふなつきば　→ かんらんしゃ',
      '#0f172a',
      '#06b6d4',
      '#ffffff',
      aniso,
      'welcome',
    ),
  );
  const welcomeSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: welcomeSignTex,
      emissiveMap: welcomeSignTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(welcomeSignMat, 0xffffff, 0.22, 0.94);
  const welcomeBoardGroup = new THREE.Group();
  welcomeBoardGroup.position.set(-2.0, TAKESHIBA_PROMENADE_Y, 51.0);
  welcomeBoardGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeCyl(0.08, 0.09, 2.8, 8, -2.2, 1.4, 0),
            makeCyl(0.08, 0.09, 2.8, 8, 2.2, 1.4, 0),
          ],
          true,
        ),
      ),
      steelNavyMat,
    ),
  );
  const welcomeBoardFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.0, 1.65, 0.18)),
    welcomeSignMat,
  );
  welcomeBoardFace.position.set(0, 2.15, 0);
  welcomeBoardGroup.add(welcomeBoardFace);
  group.add(welcomeBoardGroup);
  collisionWorld.upsertCollider(
    'bayside_welcome_board',
    -2.0,
    51.0,
    5.1,
    0.55,
    0,
    TAKESHIBA_BASE_GROUND_Y,
    TAKESHIBA_BASE_GROUND_Y + 3.2,
    false,
  );

  // 6-B. PHASE 6-BAYSIDE2: 桟橋入口の遊覧船 乗船券売所（「ゆうらんせん のりば / ¥300」）＆桟橋先端の乗船案内サイン
  // （旧プロシージャル船2隻は撤去し、実GLBの海賊遊覧船・すれ違いタグボートへ takeshibaCruiseBoats.ts で完全置換）
  const tb = TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC;
  const ticketBoothGroup = new THREE.Group();
  ticketBoothGroup.name = 'TakeshibaCruiseTicketBooth';
  ticketBoothGroup.position.set(tb.x, TAKESHIBA_PIER_Y, tb.z);
  group.add(ticketBoothGroup);

  // FIX-BAYSIDE-QUALITY1: 内部に案内係員が見える立体窓口構造（中空壁＋受付カウンター＋内部時刻表＋透過ガラス）
  const wallT = 0.22;
  const boothWhiteParts: THREE.BufferGeometry[] = [
    // 正面腰壁（高さ 1.05m・この上部を開口＋透過ガラス窓口化）
    makeBox(tb.width, 1.05, wallT, 0, 0.525, tb.depth * 0.5 - wallT * 0.5),
    // 左右側壁（床〜庇までフル高さ）
    makeBox(wallT, 2.26, tb.depth, -tb.width * 0.5 + wallT * 0.5, 1.13, 0),
    makeBox(wallT, 2.26, tb.depth, tb.width * 0.5 - wallT * 0.5, 1.13, 0),
    // 背面壁（床〜庇までフル高さ）
    makeBox(
      tb.width - wallT * 2,
      2.26,
      wallT,
      0,
      1.13,
      -tb.depth * 0.5 + wallT * 0.5,
    ),
    // 天井・軒先スラブ
    makeBox(tb.width + 0.48, 0.24, tb.depth + 0.62, 0, 2.38, 0.12),
  ];
  const boothWhiteMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(boothWhiteParts, true)),
    whiteArchMat,
  );
  boothWhiteMesh.receiveShadow = true;
  ticketBoothGroup.add(boothWhiteMesh);

  // 内部カウンター天板＆床マット（窓口越しに見える奥行きディテール）
  const boothInteriorWoodParts: THREE.BufferGeometry[] = [
    // 内部受付デスク天板（係員のすぐ手前）
    makeBox(tb.width - wallT * 2 - 0.04, 0.08, 0.48, 0, 1.01, 0.34),
    // 内部床マット
    makeBox(tb.width - wallT * 2 - 0.06, 0.03, tb.depth - wallT * 2 - 0.04, 0, 0.015, 0),
  ];
  const boothInteriorWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(boothInteriorWoodParts, true)),
    coastalWoodMat,
  );
  boothInteriorWoodMesh.receiveShadow = true;
  ticketBoothGroup.add(boothInteriorWoodMesh);

  // 濃いマリンブルーの傾斜屋根＆外側カウンター棚＆アルミ窓枠マリオン
  const glassZ = tb.depth * 0.5 - 0.11;
  const boothNavyParts: THREE.BufferGeometry[] = [
    makeBox(tb.width + 0.64, 0.22, tb.depth + 0.8, 0, 2.62, 0.14, 0.08, 0, 0),
    // お客様側カウンター棚
    makeBox(tb.width + 0.24, 0.1, 0.44, 0, 1.06, tb.depth * 0.5 + 0.12),
    // 軒先ピラー
    makeCyl(0.055, 0.065, 1.22, 8, -tb.width * 0.46, 1.66, tb.depth * 0.5 + 0.04),
    makeCyl(0.055, 0.065, 1.22, 8, tb.width * 0.46, 1.66, tb.depth * 0.5 + 0.04),
    // 受付ガラスの縦マリオン2本＋上部ランマ枠＋下部受け渡し開口レール（y=1.06..1.42 は開放開口）
    makeBox(0.05, 1.18, 0.06, -0.62, 1.65, glassZ),
    makeBox(0.05, 1.18, 0.06, 0.62, 1.65, glassZ),
    makeBox(tb.width - wallT * 2, 0.06, 0.07, 0, 2.22, glassZ),
    makeBox(1.24, 0.045, 0.05, 0, 1.44, glassZ),
  ];
  ticketBoothGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(boothNavyParts, true)), steelNavyMat),
  );

  // 内部背面壁の航路＆運賃案内ボード（係員の背後に見えて立体感と奥行きを演出）
  const boothInteriorBoardTex = trackTex(
    createTicketBoothInteriorBoardTexture(aniso),
  );
  const boothInteriorBoardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: boothInteriorBoardTex,
      emissiveMap: boothInteriorBoardTex,
      roughness: 0.42,
      metalness: 0.06,
      envMapIntensity: 0.8,
    }),
  );
  registerNightEmissive(boothInteriorBoardMat, 0xffffff, 0.18, 0.88);
  const boothInteriorBoardMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.74, 0.86)),
    boothInteriorBoardMat,
  );
  boothInteriorBoardMesh.position.set(0, 1.68, -tb.depth * 0.5 + wallT + 0.015);
  ticketBoothGroup.add(boothInteriorBoardMesh);

  // ブース天井の暖かい室内灯バー（昼も自然な明るさ・夕方〜夜間は係員と窓口を明るく照らす）
  const boothCeilingLightMesh = new THREE.Mesh(
    trackGeo(makeBox(1.78, 0.06, 0.24, 0, 2.22, 0.06)),
    shopWarmGlowMat,
  );
  ticketBoothGroup.add(boothCeilingLightMesh);

  // 軽量半透明ガラス（transmission 不使用・中央下部 y=1.06..1.44 はチケット受け渡し用に開放）
  const boothGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdcf4ff,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.18,
      envMapIntensity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const boothGlassParts: THREE.BufferGeometry[] = [
    // 上部ワイドガラス (y=1.44..2.20)
    makeBox(tb.width - wallT * 2 - 0.02, 0.76, 0.02, 0, 1.82, glassZ),
    // 左右サイドガラス下部 (y=1.06..1.44, 中央 1.24m は開放開口)
    makeBox(0.45, 0.36, 0.02, -0.86, 1.25, glassZ),
    makeBox(0.45, 0.36, 0.02, 0.86, 1.25, glassZ),
  ];
  const boothGlassMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(boothGlassParts, true)),
    boothGlassMat,
  );
  boothGlassMesh.renderOrder = 2;
  ticketBoothGroup.add(boothGlassMesh);

  // 屋根上の「ゆうらんせん のりば / ¥300」ひらがな併記イルミ看板
  const cruiseBoothSignTex = trackTex(
    createBaysideSignTexture(
      `ゆうらんせん のりば / ¥${TAKESHIBA_CRUISE_TICKET_FARE_YEN}`,
      'とうきょうわん クルーズ きっぷうりば',
      '#0c4a6e',
      '#f59e0b',
      '#ffffff',
      aniso,
      'pier',
    ),
  );
  const cruiseBoothSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: cruiseBoothSignTex,
      emissiveMap: cruiseBoothSignTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(cruiseBoothSignMat, 0xffffff, 0.24, 0.98);
  const boothRoofSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.9, 1.02, 0.16)),
    cruiseBoothSignMat,
  );
  boothRoofSign.position.set(0, 3.24, 0.12);
  ticketBoothGroup.add(boothRoofSign);

  // 乗船券売所 OBB コライダー（桟橋入口の東側通行路を広く確保）
  collisionWorld.upsertCollider(
    tb.colliderId,
    tb.x,
    tb.z,
    tb.width + 0.18,
    tb.depth + 0.28,
    0,
    TAKESHIBA_PIER_Y,
    TAKESHIBA_PIER_Y + tb.height,
    false,
  );

  // 桟橋先端の「ふねに のるばしょ」案内スタンド（海賊船の目の前・手すり内側 -11.2, -62.9）
  const boardSignTex = trackTex(
    createBaysideSignTexture(
      '⛵ ゆうらんせん のりば',
      'チケットを もって ふねに のろう！',
      '#1e3a5f',
      '#38bdf8',
      '#ffffff',
      aniso,
      'pier',
    ),
  );
  const boardSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: boardSignTex,
      emissiveMap: boardSignTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(boardSignMat, 0xffffff, 0.22, 0.95);
  const boardStandGroup = new THREE.Group();
  boardStandGroup.name = 'TakeshibaCruiseBoardingSign';
  boardStandGroup.position.set(-11.2, TAKESHIBA_PIER_Y, -62.7);
  boardStandGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeCyl(0.05, 0.06, 2.2, 8, -0.95, 1.1, 0),
            makeCyl(0.05, 0.06, 2.2, 8, 0.95, 1.1, 0),
          ],
          true,
        ),
      ),
      steelNavyMat,
    ),
  );
  const boardStandFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.3, 0.86, 0.12)),
    boardSignMat,
  );
  boardStandFace.position.set(0, 1.88, 0);
  boardStandGroup.add(boardStandFace);
  group.add(boardStandGroup);

  // 6-C. 港の灯台（防波堤上 +64, -78・夜間回転ビーコン付き）
  const lhGroup = new THREE.Group();
  lhGroup.name = 'TakeshibaHarborLighthouse';
  lhGroup.position.set(TAKESHIBA_LIGHTHOUSE_POS.x, TAKESHIBA_WATER_Y, TAKESHIBA_LIGHTHOUSE_POS.z);
  group.add(lhGroup);

  // 石積み防波堤マウンド
  lhGroup.add(
    new THREE.Mesh(
      trackGeo(makeCyl(6.2, 8.8, 2.8, 12, 0, 1.1, 0)),
      concreteSeawallMat,
    ),
  );
  // 白い灯台塔体（LatheGeometry）
  const lhBodyGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(2.3, 2.3),
        new THREE.Vector2(1.9, 8.5),
        new THREE.Vector2(1.5, 14.8),
        new THREE.Vector2(1.95, 15.2),
        new THREE.Vector2(1.95, 15.8),
        new THREE.Vector2(1.4, 15.8),
      ],
      14,
    ),
  );
  lhGroup.add(new THREE.Mesh(lhBodyGeo, whiteArchMat));

  // 赤いストライプ帯＆ドーム屋根
  const lhRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.48,
      metalness: 0.14,
      envMapIntensity: 0.84,
    }),
  );
  const lhRedParts: THREE.BufferGeometry[] = [
    makeCyl(1.75, 1.88, 2.6, 14, 0, 10.6, 0),
    makeCyl(0.2, 1.55, 1.6, 12, 0, 18.7, 0),
  ];
  lhGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(lhRedParts, true)), lhRedMat),
  );

  // 灯室ガラス＆夜間回転光条
  const lhLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.18,
      metalness: 0.1,
      envMapIntensity: 0.9,
    }),
  );
  registerNightEmissive(lhLanternMat, 0xfff3a8, 0.25, 2.2);
  lhGroup.add(new THREE.Mesh(trackGeo(makeCyl(1.15, 1.15, 2.1, 12, 0, 16.85, 0)), lhLanternMat));

  const lighthouseBeaconGroup = new THREE.Group();
  lighthouseBeaconGroup.position.set(0, 16.85, 0);
  const beaconMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const beaconCone = trackGeo(new THREE.ConeGeometry(4.2, 34, 12, 1, true));
  beaconCone.rotateX(Math.PI * 0.5);
  beaconCone.translate(0, 0, 17);
  const beaconMeshA = new THREE.Mesh(beaconCone, beaconMat);
  const beaconMeshB = new THREE.Mesh(beaconCone, beaconMat);
  beaconMeshB.rotation.y = Math.PI;
  lighthouseBeaconGroup.add(beaconMeshA, beaconMeshB);
  lhGroup.add(lighthouseBeaconGroup);

  // 6-D. FIX-BAYSIDE-QUALITY1: リアル東京湾吊り橋（レインボーブリッジ風・Z = -172）
  // - 橋脚・アンカレイジ（海洋コンクリート目地＋喫水線濡れ汚れ）、ライトグレー鋼板主塔＋3段横梁＋航空障害灯、
  //   二層道路桁＋開放型3D鋼鉄ワーレントラス（InstancedMesh 1 DC）、メタリック鋼線ケーブル＆等間隔垂直ハンガー、
  //   昼間カラフル球を全撤去し夕方〜夜間のみ上品な白色主塔照明＆ケーブル/道路ライトアップを点灯
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'TakeshibaRainbowBridgeBackdrop';
  bridgeGroup.position.set(0, TAKESHIBA_WATER_Y, TAKESHIBA_BRIDGE_Z);
  group.add(bridgeGroup);

  const bridgeConcreteTex = trackTex(createBridgeConcreteTexture(aniso));
  const bridgeConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2c8ce,
      map: bridgeConcreteTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );

  // 主塔の鋼板塗装マテリアル（真っ白を避けた落ち着いたライトグレー〜オフホワイト・夜間のみ上品な白色照明）
  const bridgeTowerSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcfd6de,
      roughness: 0.46,
      metalness: 0.34,
      envMapIntensity: 0.84,
    }),
  );
  applySharedMetalPbr(bridgeTowerSteelMat, sharedPbr);

  // 橋体トラス鋼鉄マテリアル（重厚な鋼鉄グレー）
  const bridgeTrussSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x627080,
      roughness: 0.48,
      metalness: 0.54,
      envMapIntensity: 0.84,
    }),
  );
  applySharedMetalPbr(bridgeTrussSteelMat, sharedPbr);

  // 二層道路デッキ＆側壁マテリアル（陰影が締まるダークスレート）
  const bridgeDeckRoadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.82,
      metalness: 0.14,
      envMapIntensity: 0.76,
    }),
  );

  // メインケーブル＆ハンガーロープ用メタリック鋼線マテリアル
  const bridgeCableMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa6b5,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 0.88,
    }),
  );
  applySharedMetalPbr(bridgeCableMat, sharedPbr);

  // 1) 橋脚・アンカレイジ・アプローチ橋脚（海洋コンクリート 1 DC）
  const bridgeConcreteParts: THREE.BufferGeometry[] = [];
  // 主塔 2 基の多段ケーソン橋脚 (X = -82, +82)
  for (const tx of [-82, 82]) {
    bridgeConcreteParts.push(makeBox(22.0, 4.2, 26.0, tx, 0.3, 0));
    bridgeConcreteParts.push(makeBox(17.6, 3.2, 22.0, tx, 4.0, 0));
    bridgeConcreteParts.push(makeBox(14.4, 2.2, 19.0, tx, 6.6, 0));
  }
  // 両岸の大型コンクリート・アンカレイジ (X = -205, +205)
  for (const ax of [-205, 205]) {
    const inward = ax < 0 ? 1 : -1;
    bridgeConcreteParts.push(makeBox(26.0, 6.0, 25.0, ax, 1.2, 0));
    bridgeConcreteParts.push(makeBox(22.0, 10.5, 22.0, ax, 9.4, 0));
    bridgeConcreteParts.push(makeBox(16.0, 8.0, 19.5, ax - inward * 2.5, 18.4, 0));
    // ケーブル定着部の段差キャップ
    bridgeConcreteParts.push(makeBox(8.5, 3.6, 17.5, ax + inward * 6.5, 16.0, 0));
  }
  // 側径間・アプローチ高架の補助橋脚 (X = ±144, ±238)
  for (const px of [-144, 144, -238, 238]) {
    bridgeConcreteParts.push(makeBox(5.4, 13.8, 4.2, px, 5.1, -4.6));
    bridgeConcreteParts.push(makeBox(5.4, 13.8, 4.2, px, 5.1, 4.6));
    bridgeConcreteParts.push(makeBox(5.6, 2.2, 13.8, px, 11.2, 0));
  }
  const bridgeConcreteMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(bridgeConcreteParts, true)),
    bridgeConcreteMat,
  );
  bridgeGroup.add(bridgeConcreteMesh);

  // 2) 主塔本体（ライトグレー鋼板＋基礎段差＋水平フランジ帯＋3段立体クロスビーム＋ケーブルサドル 1 DC）
  const bridgeTowerParts: THREE.BufferGeometry[] = [];
  for (const tx of [-82, 82]) {
    // 橋脚上の鋼製ベース段差
    bridgeTowerParts.push(makeBox(5.2, 2.8, 5.4, tx, 8.9, -6.4));
    bridgeTowerParts.push(makeBox(5.2, 2.8, 5.4, tx, 8.9, 6.4));
    // 左右タワー脚（下部→中段→上部へわずかにテーパー段差をつけた重厚シルエット）
    for (const tz of [-6.4, 6.4]) {
      bridgeTowerParts.push(makeBox(4.0, 18.0, 4.4, tx, 19.3, tz));
      bridgeTowerParts.push(makeBox(3.5, 16.0, 3.9, tx, 36.3, tz));
      bridgeTowerParts.push(makeBox(3.1, 12.6, 3.5, tx, 50.6, tz));
      // 鋼板継手の水平リブ（陰影アクセント）
      bridgeTowerParts.push(makeBox(4.4, 0.75, 4.8, tx, 28.2, tz));
      bridgeTowerParts.push(makeBox(3.9, 0.75, 4.3, tx, 44.2, tz));
      // 頂部ケーブルサドル＆点検マスト台座
      bridgeTowerParts.push(makeBox(4.2, 1.8, 4.0, tx, 56.9, tz));
      bridgeTowerParts.push(makeCyl(0.14, 0.2, 1.6, 6, tx, 58.3, tz));
    }
    // 3段の立体横梁（クロスビーム）：下部桁受け梁・中段横梁・頂部ポータル横梁＋ハンチ補強
    bridgeTowerParts.push(makeBox(3.4, 2.4, 13.0, tx, 11.4, 0));
    bridgeTowerParts.push(makeBox(3.1, 3.0, 13.0, tx, 33.8, 0));
    bridgeTowerParts.push(makeBox(2.9, 3.4, 12.8, tx, 52.8, 0));
    // 横梁端部の斜めハンチ（レインボーブリッジ主塔らしい立体感）
    for (const tz of [-4.4, 4.4]) {
      bridgeTowerParts.push(makeBox(2.6, 2.2, 2.4, tx, 31.8, tz));
      bridgeTowerParts.push(makeBox(2.4, 2.4, 2.4, tx, 50.5, tz));
    }
  }
  const bridgeTowerMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(bridgeTowerParts, true)),
    bridgeTowerSteelMat,
  );
  bridgeGroup.add(bridgeTowerMesh);

  // 3) 主塔頂部の赤い航空障害灯（4基統合 1 DC・昼は控えめな赤、夕/夜は明瞭に点灯）
  const bridgeAviationBeaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.26,
      metalness: 0.15,
    }),
  );
  registerNightEmissive(bridgeAviationBeaconMat, 0xff2b2b, 0.28, 2.4);
  const aviationBeaconParts: THREE.BufferGeometry[] = [];
  for (const tx of [-82, 82]) {
    for (const tz of [-6.4, 6.4]) {
      const sg = new THREE.SphereGeometry(0.46, 8, 6);
      sg.translate(tx, 59.2, tz);
      aviationBeaconParts.push(sg);
    }
  }
  bridgeGroup.add(
    new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(aviationBeaconParts, true)),
      bridgeAviationBeaconMat,
    ),
  );

  // 4) 二層構造 道路桁（上層高速道路＋側壁パラペット＋下層一般道/ゆりかもめ床 1 DC）
  const bridgeDeckSpan = 488;
  const bridgeDeckParts: THREE.BufferGeometry[] = [
    // 上層デッキ本体 (y=17.8)
    makeBox(bridgeDeckSpan, 0.95, 11.4, 0, 17.85, 0),
    // 上層左右パラペット壁（陰影を強調）
    makeBox(bridgeDeckSpan, 1.05, 0.45, 0, 18.75, -5.55),
    makeBox(bridgeDeckSpan, 1.05, 0.45, 0, 18.75, 5.55),
    // 上層中央分離帯ライン
    makeBox(bridgeDeckSpan, 0.55, 0.45, 0, 18.5, 0),
    // 下層デッキ本体 (y=12.2)
    makeBox(bridgeDeckSpan, 0.9, 10.8, 0, 12.2, 0),
    makeBox(bridgeDeckSpan, 0.75, 0.35, 0, 12.85, -5.25),
    makeBox(bridgeDeckSpan, 0.75, 0.35, 0, 12.85, 5.25),
  ];
  bridgeGroup.add(
    new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(bridgeDeckParts, true)),
      bridgeDeckRoadMat,
    ),
  );

  // 5) 開放型 3D 鋼鉄ワーレントラス側面フレーム（上下弦材 1 DC ＋ 54 スパン × 両面 InstancedMesh 1 DC）
  const trussChordParts: THREE.BufferGeometry[] = [
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 17.55, -5.72),
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 17.55, 5.72),
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 12.25, -5.72),
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 12.25, 5.72),
  ];
  bridgeGroup.add(
    new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(trussChordParts, true)),
      bridgeTrussSteelMat,
    ),
  );

  const trussBayW = 8.0;
  const trussH = 5.3;
  const trussDiagLen = Math.hypot(trussBayW * 0.5, trussH);
  const trussDiagAng = Math.atan2(trussH, trussBayW * 0.5);
  const trussBayGeo = trackGeo(
    mergeSimpleGeometries(
      [
        // 垂直ポスト
        makeBox(0.42, trussH, 0.46, -trussBayW * 0.5, 0, 0),
        // V 字ワーレン斜材 2 本
        makeBox(
          trussDiagLen,
          0.38,
          0.42,
          -trussBayW * 0.25,
          0,
          0,
          0,
          0,
          trussDiagAng,
        ),
        makeBox(
          trussDiagLen,
          0.38,
          0.42,
          trussBayW * 0.25,
          0,
          0,
          0,
          0,
          -trussDiagAng,
        ),
      ],
      true,
    ),
  );
  const trussBaysPerSide = 54;
  const bridgeTrussInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(trussBayGeo, bridgeTrussSteelMat, trussBaysPerSide * 2);
  bridgeTrussInst.castShadow = false;
  bridgeTrussInst.receiveShadow = false;
  let trussIdx = 0;
  const trussMidY = 14.9;
  for (const tz of [-5.72, 5.72]) {
    for (let b = 0; b < trussBaysPerSide; b += 1) {
      const bx = -212.0 + b * trussBayW;
      _gondolaDummy.position.set(bx, trussMidY, tz);
      _gondolaDummy.rotation.set(0, 0, 0);
      _gondolaDummy.scale.setScalar(1);
      _gondolaDummy.updateMatrix();
      bridgeTrussInst.setMatrixAt(trussIdx, _gondolaDummy.matrix);
      trussIdx += 1;
    }
  }
  bridgeTrussInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(bridgeTrussInst);

  // 6) メタリック鋼線メインケーブル＆等間隔垂直ハンガーロープ（1 DC 統合）
  const evalCableY = (x: number): number => {
    const absX = Math.abs(x);
    if (absX <= 82) {
      const u = x / 82;
      return 21.4 + u * u * 35.1;
    }
    const u = Math.max(0, 1 - (absX - 82) / 123);
    return 17.2 + u * u * 39.3;
  };

  const bridgeCableParts: THREE.BufferGeometry[] = [];
  const cableSegs = 44;
  for (let s = 0; s < cableSegs; s += 1) {
    const x0 = -205 + (s / cableSegs) * 410;
    const x1 = -205 + ((s + 1) / cableSegs) * 410;
    const y0 = evalCableY(x0);
    const y1 = evalCableY(x1);
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5;
    for (const cz of [-6.2, 6.2]) {
      // 円筒形メインケーブル（+Y 軸を角度回転してセグメント方向へ整列）
      bridgeCableParts.push(
        makeCyl(0.42, 0.42, len + 0.35, 6, mx, my, cz, 0, 0, ang - Math.PI * 0.5),
      );
    }
  }
  // 等間隔の垂直ハンガーロープ＋ケーブルバンド（主径間＆側径間を整然と吊る）
  for (let hx = -188; hx <= 188; hx += 9.5) {
    if (Math.abs(Math.abs(hx) - 82) < 5.5) continue;
    const topY = evalCableY(hx);
    const bottomY = 17.8;
    const drop = topY - bottomY;
    if (drop < 1.2) continue;
    for (const cz of [-6.2, 6.2]) {
      bridgeCableParts.push(makeCyl(0.11, 0.11, drop, 6, hx, bottomY + drop * 0.5, cz));
      // ケーブル締結バンド
      bridgeCableParts.push(makeBox(0.75, 0.85, 0.95, hx, topY, cz));
    }
  }
  bridgeGroup.add(
    new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(bridgeCableParts, true)),
      bridgeCableMat,
    ),
  );

  // 7) 夕方〜夜間専用の上品な東京湾ライトアップ（昼間は visible=false で 0 DC・カラフル球完全撤去）
  const bridgeCableLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      roughness: 0.2,
      metalness: 0.08,
    }),
  );
  registerNightEmissive(bridgeCableLightMat, 0xeef6ff, 0.0, 1.55);
  const cableLightXs: number[] = [];
  for (let lx = -190; lx <= 190; lx += 11.5) {
    if (Math.abs(Math.abs(lx) - 82) < 4.5) continue;
    cableLightXs.push(lx);
  }
  const bridgeCableLightInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(
    trackGeo(new THREE.SphereGeometry(0.26, 6, 5)),
    bridgeCableLightMat,
    cableLightXs.length * 2,
  );
  bridgeCableLightInst.castShadow = false;
  bridgeCableLightInst.receiveShadow = false;
  bridgeCableLightInst.visible = false;
  let clIdx = 0;
  for (const cz of [-6.25, 6.25]) {
    for (let i = 0; i < cableLightXs.length; i += 1) {
      const bx = cableLightXs[i];
      const by = evalCableY(bx) + 0.36;
      _gondolaDummy.position.set(bx, by, cz);
      _gondolaDummy.rotation.set(0, 0, 0);
      _gondolaDummy.scale.setScalar(1);
      _gondolaDummy.updateMatrix();
      bridgeCableLightInst.setMatrixAt(clIdx, _gondolaDummy.matrix);
      clIdx += 1;
    }
  }
  bridgeCableLightInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(bridgeCableLightInst);

  // 夜間専用：上層高速道路の控えめな暖色街灯ライン（昼間は visible=false で 0 DC）
  const bridgeDeckLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe8bd,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );
  registerNightEmissive(bridgeDeckLightMat, 0xffd58a, 0.0, 1.4);
  const deckLightCount = 30;
  const bridgeDeckLightInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(
    trackGeo(new THREE.BoxGeometry(0.95, 0.28, 0.28)),
    bridgeDeckLightMat,
    deckLightCount,
  );
  bridgeDeckLightInst.castShadow = false;
  bridgeDeckLightInst.receiveShadow = false;
  bridgeDeckLightInst.visible = false;
  for (let i = 0; i < deckLightCount; i += 1) {
    const dx = -218 + (i / (deckLightCount - 1)) * 436;
    _gondolaDummy.position.set(dx, 19.35, 5.72);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.setScalar(1);
    _gondolaDummy.updateMatrix();
    bridgeDeckLightInst.setMatrixAt(i, _gondolaDummy.matrix);
  }
  bridgeDeckLightInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(bridgeDeckLightInst);
  const bridgeTowerNightGlowColor = new THREE.Color(0xeef4ff);

  // =========================================================================
  // 7. InstancedMesh / 結合メッシュによる街具一括配置＋完全コライダー登録
  // =========================================================================

  // 7-A. 建物・施設 OBB コライダー全 10 基を単一ソース定数から登録
  for (let i = 0; i < TAKESHIBA_BUILDING_COLLIDERS.length; i += 1) {
    const b = TAKESHIBA_BUILDING_COLLIDERS[i];
    collisionWorld.upsertCollider(
      b.id,
      (b.minX + b.maxX) * 0.5,
      (b.minZ + b.maxZ) * 0.5,
      b.maxX - b.minX,
      b.maxZ - b.minZ,
      0,
      TAKESHIBA_BASE_GROUND_Y,
      TAKESHIBA_BASE_GROUND_Y + b.maxY,
      false,
    );
  }
  // お土産屋さん店頭ディスプレイ棚 OBB
  collisionWorld.upsertCollider(
    'bayside_market_rack',
    -30.2,
    32.5,
    1.25,
    5.4,
    0,
    TAKESHIBA_BASE_GROUND_Y,
    TAKESHIBA_BASE_GROUND_Y + 1.8,
    false,
  );

  // 7-B. 海辺の転落防止柵・桟橋柵・線路フェンス・西側外周壁（見た目 2 DC ＋ 連続 OBB）
  const railMetalParts: THREE.BufferGeometry[] = [];
  const wallStoneParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < TAKESHIBA_RAILING_SEGMENTS.length; i += 1) {
    const seg = TAKESHIBA_RAILING_SEGMENTS[i];
    const dx = seg.x1 - seg.x0;
    const dz = seg.z1 - seg.z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.1) continue;
    const cx = (seg.x0 + seg.x1) * 0.5;
    const cz = (seg.z0 + seg.z1) * 0.5;
    const rotY = Math.atan2(-dz, dx);
    const groundY = sampleTakeshibaGroundY(cx, cz);

    if (seg.kind === 'perimeter_wall') {
      wallStoneParts.push(
        makeBox(len, 1.65, 0.55, cx, groundY + 0.825, cz, 0, rotY, 0),
      );
      collisionWorld.upsertCollider(
        `bayside_${seg.id}`,
        cx,
        cz,
        len + 0.3,
        0.65,
        rotY,
        groundY,
        groundY + 2.4,
        false,
      );
    } else {
      const h = seg.kind === 'track_fence' ? 1.45 : 1.12;
      // 上部手すり＋中間バー＋下部バー
      railMetalParts.push(makeBox(len, 0.08, 0.08, cx, groundY + h, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.05, 0.05, cx, groundY + h * 0.62, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.05, 0.05, cx, groundY + h * 0.28, cz, 0, rotY, 0));
      const postCount = Math.max(2, Math.round(len / 3.0) + 1);
      for (let p = 0; p < postCount; p += 1) {
        const t = p / (postCount - 1);
        const px = seg.x0 + dx * t;
        const pz = seg.z0 + dz * t;
        railMetalParts.push(makeBox(0.08, h, 0.08, px, groundY + h * 0.5, pz));
      }
      collisionWorld.upsertCollider(
        `bayside_${seg.id}`,
        cx,
        cz,
        len + 0.25,
        0.42,
        rotY,
        groundY - 0.5,
        groundY + 2.2,
        false,
      );
    }
  }
  if (railMetalParts.length > 0) {
    group.add(
      new THREE.Mesh(trackGeo(mergeSimpleGeometries(railMetalParts, true)), steelWhiteMat),
    );
  }
  if (wallStoneParts.length > 0) {
    const wallMesh = new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(wallStoneParts, true)),
      concreteSeawallMat,
    );
    wallMesh.receiveShadow = true;
    group.add(wallMesh);
  }

  // 7-C. 係船ボラード（LatheGeometry 1 DC InstancedMesh + コライダー）
  const bollardGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.26, 0),
        new THREE.Vector2(0.24, 0.12),
        new THREE.Vector2(0.15, 0.18),
        new THREE.Vector2(0.14, 0.52),
        new THREE.Vector2(0.23, 0.62),
        new THREE.Vector2(0.22, 0.72),
        new THREE.Vector2(0.01, 0.75),
      ],
      10,
    ),
  );
  const bollardInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(bollardGeo, castIronMat, TAKESHIBA_BOLLARDS.length);
  bollardInst.castShadow = false;
  for (let i = 0; i < TAKESHIBA_BOLLARDS.length; i += 1) {
    const b = TAKESHIBA_BOLLARDS[i];
    const gy = sampleTakeshibaGroundY(b.x, b.z);
    _gondolaDummy.position.set(b.x, gy, b.z);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.setScalar(1);
    _gondolaDummy.updateMatrix();
    bollardInst.setMatrixAt(i, _gondolaDummy.matrix);
    collisionWorld.upsertCollider(
      `bayside_bollard_${i}`,
      b.x,
      b.z,
      0.55,
      0.55,
      0,
      gy,
      gy + 0.9,
      false,
    );
  }
  bollardInst.instanceMatrix.needsUpdate = true;
  group.add(bollardInst);

  // 7-D. 海辺のベンチ（木製座面＆背もたれ 1 DC ＋ 鋼脚 1 DC ＋ コライダー）
  const benchWoodGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeBox(2.0, 0.08, 0.5, 0, 0.46, 0),
        makeBox(2.0, 0.42, 0.07, 0, 0.76, -0.22, -0.16, 0, 0),
      ],
      true,
    ),
  );
  const benchLegGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeBox(0.1, 0.46, 0.5, -0.82, 0.23, 0),
        makeBox(0.1, 0.46, 0.5, 0.82, 0.23, 0),
      ],
      true,
    ),
  );
  const benchWoodInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(benchWoodGeo, coastalWoodMat, TAKESHIBA_BENCHES.length);
  const benchLegInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(benchLegGeo, castIronMat, TAKESHIBA_BENCHES.length);
  for (let i = 0; i < TAKESHIBA_BENCHES.length; i += 1) {
    const bn = TAKESHIBA_BENCHES[i];
    const gy = sampleTakeshibaGroundY(bn.x, bn.z);
    _gondolaDummy.position.set(bn.x, gy, bn.z);
    _gondolaDummy.rotation.set(0, bn.yaw, 0);
    _gondolaDummy.scale.setScalar(1);
    _gondolaDummy.updateMatrix();
    benchWoodInst.setMatrixAt(i, _gondolaDummy.matrix);
    benchLegInst.setMatrixAt(i, _gondolaDummy.matrix);
    collisionWorld.upsertCollider(
      `bayside_bench_${i}`,
      bn.x,
      bn.z,
      2.1,
      0.72,
      bn.yaw,
      gy,
      gy + 1.1,
      false,
    );
  }
  benchWoodInst.instanceMatrix.needsUpdate = true;
  benchLegInst.instanceMatrix.needsUpdate = true;
  group.add(benchWoodInst, benchLegInst);

  // 7-E. パラソル付きテーブル＆チェア（テーブル+ポール 1 DC ＋ カラフル傘 1 DC ＋ チェア 1 DC）
  const tableGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeCyl(0.75, 0.75, 0.08, 12, 0, 0.78, 0),
        makeCyl(0.05, 0.06, 2.55, 8, 0, 1.28, 0),
        makeCyl(0.38, 0.42, 0.08, 10, 0, 0.04, 0),
      ],
      true,
    ),
  );
  const parasolConeGeo = trackGeo(
    new THREE.ConeGeometry(1.65, 0.56, 10, 1, true),
  );
  parasolConeGeo.translate(0, 2.48, 0);
  const chairGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeBox(0.46, 0.06, 0.46, 0, 0.45, 0),
        makeBox(0.46, 0.44, 0.06, 0, 0.7, -0.21),
        makeCyl(0.03, 0.03, 0.45, 6, -0.18, 0.225, -0.18),
        makeCyl(0.03, 0.03, 0.45, 6, 0.18, 0.225, -0.18),
        makeCyl(0.03, 0.03, 0.45, 6, -0.18, 0.225, 0.18),
        makeCyl(0.03, 0.03, 0.45, 6, 0.18, 0.225, 0.18),
      ],
      true,
    ),
  );
  const parasolMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stripedAwningTex,
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
      envMapIntensity: 0.8,
    }),
  );
  const tableInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(tableGeo, steelWhiteMat, TAKESHIBA_PARASOL_TABLES.length);
  const parasolInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(parasolConeGeo, parasolMat, TAKESHIBA_PARASOL_TABLES.length);
  const chairInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(chairGeo, coastalWoodMat, TAKESHIBA_PARASOL_TABLES.length * 2);
  const parasolPalette = [0x0ea5e9, 0xf97316, 0xf43f5e, 0x10b981];

  for (let i = 0; i < TAKESHIBA_PARASOL_TABLES.length; i += 1) {
    const pt = TAKESHIBA_PARASOL_TABLES[i];
    const gy = sampleTakeshibaGroundY(pt.x, pt.z);
    _gondolaDummy.position.set(pt.x, gy, pt.z);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.setScalar(1);
    _gondolaDummy.updateMatrix();
    tableInst.setMatrixAt(i, _gondolaDummy.matrix);
    parasolInst.setMatrixAt(i, _gondolaDummy.matrix);
    _gondolaColor.setHex(parasolPalette[pt.colorIndex % parasolPalette.length]);
    parasolInst.setColorAt(i, _gondolaColor);

    // テーブル左右の 2 脚
    _gondolaDummy.position.set(pt.x - 1.02, gy, pt.z);
    _gondolaDummy.rotation.set(0, Math.PI * 0.5, 0);
    _gondolaDummy.updateMatrix();
    chairInst.setMatrixAt(i * 2, _gondolaDummy.matrix);

    _gondolaDummy.position.set(pt.x + 1.02, gy, pt.z);
    _gondolaDummy.rotation.set(0, -Math.PI * 0.5, 0);
    _gondolaDummy.updateMatrix();
    chairInst.setMatrixAt(i * 2 + 1, _gondolaDummy.matrix);

    collisionWorld.upsertCollider(
      `bayside_parasol_table_${i}`,
      pt.x,
      pt.z,
      2.35,
      1.65,
      0,
      gy,
      gy + 1.2,
      false,
    );
  }
  tableInst.instanceMatrix.needsUpdate = true;
  parasolInst.instanceMatrix.needsUpdate = true;
  if (parasolInst.instanceColor) parasolInst.instanceColor.needsUpdate = true;
  chairInst.instanceMatrix.needsUpdate = true;
  group.add(tableInst, parasolInst, chairInst);

  // 7-F. 海辺の街灯 28 基（ポール 1 DC ＋ 発光グローブ 1 DC ＋ 夜間光輪 1 DC ＋ コライダー）
  const lampPoleGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeCyl(0.16, 0.22, 0.55, 8, 0, 0.275, 0),
        makeCyl(0.07, 0.11, 4.15, 8, 0, 2.55, 0),
        makeBox(0.95, 0.08, 0.08, 0, 4.45, 0),
      ],
      true,
    ),
  );
  const lampGlobeGeo = trackGeo(
    mergeSimpleGeometries(
      [
        new THREE.SphereGeometry(0.24, 10, 8).translate(-0.44, 4.72, 0),
        new THREE.SphereGeometry(0.24, 10, 8).translate(0.44, 4.72, 0),
      ],
      true,
    ),
  );
  const lampGlobeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.22,
      metalness: 0.08,
      envMapIntensity: 0.9,
    }),
  );
  registerNightEmissive(lampGlobeMat, 0xffdf99, 0.05, 1.9);

  const lampHaloGeo = trackGeo(new THREE.PlaneGeometry(7.2, 7.2));
  lampHaloGeo.rotateX(-Math.PI / 2);
  const lampHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lampHaloTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );

  const lampPoleInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(lampPoleGeo, steelNavyMat, TAKESHIBA_STREETLAMPS.length);
  const lampGlobeInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(lampGlobeGeo, lampGlobeMat, TAKESHIBA_STREETLAMPS.length);
  const lampHaloInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >(lampHaloGeo, lampHaloMat, TAKESHIBA_STREETLAMPS.length);
  lampHaloInst.visible = false;

  for (let i = 0; i < TAKESHIBA_STREETLAMPS.length; i += 1) {
    const lm = TAKESHIBA_STREETLAMPS[i];
    const gy = sampleTakeshibaGroundY(lm.x, lm.z);
    _gondolaDummy.position.set(lm.x, gy, lm.z);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.setScalar(1);
    _gondolaDummy.updateMatrix();
    lampPoleInst.setMatrixAt(i, _gondolaDummy.matrix);
    lampGlobeInst.setMatrixAt(i, _gondolaDummy.matrix);

    _gondolaDummy.position.set(lm.x, gy + 0.025, lm.z);
    _gondolaDummy.updateMatrix();
    lampHaloInst.setMatrixAt(i, _gondolaDummy.matrix);

    collisionWorld.upsertCollider(
      `bayside_lamp_${i}`,
      lm.x,
      lm.z,
      0.46,
      0.46,
      0,
      gy,
      gy + 4.8,
      false,
    );
  }
  lampPoleInst.instanceMatrix.needsUpdate = true;
  lampGlobeInst.instanceMatrix.needsUpdate = true;
  lampHaloInst.instanceMatrix.needsUpdate = true;
  group.add(lampPoleInst, lampGlobeInst, lampHaloInst);

  // 7-G. 海辺の街路樹（ヤシの木＆常緑広葉樹＋石造プランター InstancedMesh + コライダー）
  const planterGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeBox(1.85, 0.52, 1.85, 0, 0.26, 0),
        makeBox(2.02, 0.1, 2.02, 0, 0.54, 0),
      ],
      true,
    ),
  );
  const planterInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(planterGeo, concreteSeawallMat, TAKESHIBA_TREES.length);

  // ヤシの木ジオメトリ（カーブ幹＋8本の弓状葉）
  const palmTrunkParts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 5; s += 1) {
    const rBot = 0.24 - s * 0.025;
    const rTop = 0.21 - s * 0.024;
    const leanX = s * s * 0.04;
    palmTrunkParts.push(makeCyl(rTop, rBot, 1.18, 7, leanX, 0.55 + s * 1.1, 0, 0, 0, -s * 0.03));
  }
  const palmTrunkGeo = trackGeo(mergeSimpleGeometries(palmTrunkParts, true));

  const palmFrondParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 8; f += 1) {
    const a = (f / 8) * Math.PI * 2;
    const frond = makeBox(0.56, 0.06, 2.55, 0, 0, 1.25, 0.28, 0, 0);
    frond.rotateY(a);
    frond.translate(0.62, 5.95, 0);
    palmFrondParts.push(frond);
  }
  const palmFrondGeo = trackGeo(mergeSimpleGeometries(palmFrondParts, true));

  // 常緑広葉樹ジオメトリ（幹＋枝＋有機的多重樹冠）
  const broadTrunkGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeCyl(0.14, 0.22, 2.7, 7, 0, 1.65, 0),
        makeCyl(0.08, 0.11, 1.2, 6, 0.35, 3.1, 0.15, 0.15, 0, -0.52),
        makeCyl(0.08, 0.11, 1.2, 6, -0.35, 3.15, -0.15, -0.15, 0, 0.48),
      ],
      true,
    ),
  );
  const broadCrownParts: THREE.BufferGeometry[] = [
    new THREE.DodecahedronGeometry(1.55, 1).scale(1.15, 0.85, 1.1).translate(0, 4.25, 0),
    new THREE.DodecahedronGeometry(1.18, 1).scale(1.1, 0.82, 1.05).translate(0.95, 3.75, 0.45),
    new THREE.DodecahedronGeometry(1.12, 1).scale(1.05, 0.85, 1.1).translate(-0.92, 3.8, -0.35),
    new THREE.DodecahedronGeometry(1.05, 1).scale(1.05, 0.8, 1.05).translate(0.1, 4.95, -0.2),
  ];
  const broadCrownGeo = trackGeo(mergeSimpleGeometries(broadCrownParts, true));

  const barkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f533c,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.72,
    }),
  );
  const palmLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b8c47,
      roughness: 0.76,
      metalness: 0.02,
      envMapIntensity: 0.76,
    }),
  );
  const broadLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2f7d40,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.74,
    }),
  );

  const palmTrees = TAKESHIBA_TREES.filter((t) => t.kind === 'palm');
  const broadTrees = TAKESHIBA_TREES.filter((t) => t.kind === 'broadleaf');

  const palmTrunkInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(palmTrunkGeo, barkMat, Math.max(1, palmTrees.length));
  const palmFrondInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(palmFrondGeo, palmLeafMat, Math.max(1, palmTrees.length));
  const broadTrunkInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(broadTrunkGeo, barkMat, Math.max(1, broadTrees.length));
  const broadCrownInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(broadCrownGeo, broadLeafMat, Math.max(1, broadTrees.length));

  let palmIdx = 0;
  let broadIdx = 0;
  for (let i = 0; i < TAKESHIBA_TREES.length; i += 1) {
    const tr = TAKESHIBA_TREES[i];
    const gy = sampleTakeshibaGroundY(tr.x, tr.z);
    _gondolaDummy.position.set(tr.x, gy, tr.z);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.setScalar(1);
    _gondolaDummy.updateMatrix();
    planterInst.setMatrixAt(i, _gondolaDummy.matrix);

    _gondolaDummy.position.set(tr.x, gy + 0.1, tr.z);
    _gondolaDummy.rotation.set(0, (i * 1.37) % (Math.PI * 2), 0);
    _gondolaDummy.scale.setScalar(tr.scale);
    _gondolaDummy.updateMatrix();
    if (tr.kind === 'palm') {
      palmTrunkInst.setMatrixAt(palmIdx, _gondolaDummy.matrix);
      palmFrondInst.setMatrixAt(palmIdx, _gondolaDummy.matrix);
      palmIdx += 1;
    } else {
      broadTrunkInst.setMatrixAt(broadIdx, _gondolaDummy.matrix);
      broadCrownInst.setMatrixAt(broadIdx, _gondolaDummy.matrix);
      broadIdx += 1;
    }

    collisionWorld.upsertCollider(
      `bayside_planter_${i}`,
      tr.x,
      tr.z,
      2.05,
      2.05,
      0,
      gy,
      gy + 3.2,
      false,
    );
  }
  planterInst.instanceMatrix.needsUpdate = true;
  palmTrunkInst.count = palmIdx;
  palmFrondInst.count = palmIdx;
  broadTrunkInst.count = broadIdx;
  broadCrownInst.count = broadIdx;
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmFrondInst.instanceMatrix.needsUpdate = true;
  broadTrunkInst.instanceMatrix.needsUpdate = true;
  broadCrownInst.instanceMatrix.needsUpdate = true;
  group.add(planterInst, palmTrunkInst, palmFrondInst, broadTrunkInst, broadCrownInst);

  // 7-H. 街具のベイク接地影 AO デカール（1 DC InstancedMesh）
  const aoCount =
    TAKESHIBA_BENCHES.length +
    TAKESHIBA_PARASOL_TABLES.length +
    TAKESHIBA_TREES.length;
  const aoGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactAoTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const aoInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >(aoGeo, aoMat, aoCount);
  let aoIdx = 0;
  for (let i = 0; i < TAKESHIBA_BENCHES.length; i += 1) {
    const bn = TAKESHIBA_BENCHES[i];
    const gy = sampleTakeshibaGroundY(bn.x, bn.z);
    _gondolaDummy.position.set(bn.x, gy + 0.015, bn.z);
    _gondolaDummy.rotation.set(0, bn.yaw, 0);
    _gondolaDummy.scale.set(2.4, 1, 1.1);
    _gondolaDummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _gondolaDummy.matrix);
    aoIdx += 1;
  }
  for (let i = 0; i < TAKESHIBA_PARASOL_TABLES.length; i += 1) {
    const pt = TAKESHIBA_PARASOL_TABLES[i];
    const gy = sampleTakeshibaGroundY(pt.x, pt.z);
    _gondolaDummy.position.set(pt.x, gy + 0.015, pt.z);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.set(3.2, 1, 3.2);
    _gondolaDummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _gondolaDummy.matrix);
    aoIdx += 1;
  }
  for (let i = 0; i < TAKESHIBA_TREES.length; i += 1) {
    const tr = TAKESHIBA_TREES[i];
    const gy = sampleTakeshibaGroundY(tr.x, tr.z);
    _gondolaDummy.position.set(tr.x, gy + 0.015, tr.z);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.set(2.8, 1, 2.8);
    _gondolaDummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _gondolaDummy.matrix);
    aoIdx += 1;
  }
  aoInst.instanceMatrix.needsUpdate = true;
  group.add(aoInst);

  // =========================================================================
  // 8. ランタイム更新（観覧車回転・波アニメ・船揺れ・灯台ビーコン・昼夜発光）
  // =========================================================================
  let elapsedSec = 0;
  let wheelAngle = 0;
  let currentNightFactor = 0;

  const setNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    const nf = currentNightFactor;

    // 東京湾の水色（昼：爽やかブルー → 夕/夜：深い湾岸ネイビー）
    bayWaterMat.color.setRGB(
      0.102 - nf * 0.068,
      0.447 - nf * 0.285,
      0.62 - nf * 0.34,
    );

    // 街灯の地上ソフト光輪と接地影透過度
    lampHaloInst.visible = nf > 0.12;
    lampHaloMat.opacity = Math.max(0, (nf - 0.12) / 0.88) * 0.56;
    aoMat.opacity = 0.34 * (1 - nf * 0.45);

    // 灯台の回転光条
    beaconMat.opacity = Math.max(0, (nf - 0.18) / 0.82) * 0.24;

    // FIX-BAYSIDE-QUALITY1: 吊り橋ライトアップは夕方〜夜間のみ表示（昼は 0 DC・リアルな鋼橋景観）
    const bridgeNightVisible = nf > 0.22;
    bridgeCableLightInst.visible = bridgeNightVisible;
    bridgeDeckLightInst.visible = bridgeNightVisible;
    const towerLit01 = Math.max(0, (nf - 0.22) / 0.78);
    if (towerLit01 > 0.01) {
      bridgeTowerSteelMat.emissive.copy(bridgeTowerNightGlowColor);
      bridgeTowerSteelMat.emissiveIntensity = towerLit01 * 0.36;
    } else {
      bridgeTowerSteelMat.emissive.copy(UNLIT_BLACK);
      bridgeTowerSteelMat.emissiveIntensity = 0;
    }

    // 建物窓・看板・観覧車 LED・街灯グローブの一括エミッシブ制御
    for (let i = 0; i < nightEmissives.length; i += 1) {
      const e = nightEmissives[i];
      const intensity = e.dayIntensity + (e.nightIntensity - e.dayIntensity) * nf;
      if (intensity > 0.01) {
        e.mat.emissive.copy(e.color);
        e.mat.emissiveIntensity = intensity;
      } else {
        e.mat.emissive.copy(UNLIT_BLACK);
        e.mat.emissiveIntensity = 0;
      }
    }
  };

  const update = (dt: number): void => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    elapsedSec += safeDt;

    // 1. 大観覧車の回転＆16ゴンドラの常時水平維持
    wheelAngle = (wheelAngle + fw.angularSpeedRadSec * safeDt) % (Math.PI * 2);
    wheelRotorGroup.rotation.z = wheelAngle;
    updateFerrisGondolas(wheelAngle);

    // 2. 穏やかな東京湾の波 UV スクロール
    bayWaterNormalTex.offset.x = (elapsedSec * 0.022) % 1;
    bayWaterNormalTex.offset.y = (elapsedSec * 0.014) % 1;

    // 3. 灯台の夜間回転ビーコン＆観覧車イルミネーションの穏やかな輝き脈動
    if (currentNightFactor > 0.15) {
      lighthouseBeaconGroup.rotation.y = (elapsedSec * 0.55) % (Math.PI * 2);
      const pulse = 0.88 + 0.18 * Math.sin(elapsedSec * 2.4);
      ferrisLedMat.emissiveIntensity = (0.08 + 1.57 * currentNightFactor) * pulse;
    }
  };

  setNightFactor(0);

  return {
    group,
    update,
    setNightFactor,
    dispose: () => {
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
