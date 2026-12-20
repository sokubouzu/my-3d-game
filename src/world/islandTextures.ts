import * as THREE from 'three';
import {
  ISLAND_DECK_RECT,
  ISLAND_DOCKED_SHIP_POSE,
  ISLAND_INFO_CENTER_RECT,
  ISLAND_LIGHTHOUSE_POS,
  ISLAND_MAP_BOARD_POS,
  ISLAND_OUTLINE_POLYGON,
  ISLAND_PIER_RECT,
  ISLAND_TRAIL_POLYLINES,
} from './islandAreaConfig';
import { createNormalTextureFromHeight } from './normalTextureUtil';
import { samplePeriodicNoise } from './sharedPbrTextures';

export interface IslandPbrPair {
  readonly map: THREE.CanvasTexture;
  readonly normalMap: THREE.DataTexture;
}

export interface IslandTextureBundle {
  readonly coralSand: IslandPbrPair;
  readonly islandGrass: IslandPbrPair;
  readonly lighthousePlaster: IslandPbrPair;
  readonly dressedStone: IslandPbrPair;
  readonly weatheredWood: IslandPbrPair;
  readonly oceanNormalMap: THREE.DataTexture;
  readonly islandSignAtlas: THREE.CanvasTexture;
  readonly islandMapBoardTex: THREE.CanvasTexture;
  readonly contactAoTex: THREE.CanvasTexture;
  readonly allTextures: readonly THREE.Texture[];
  readonly dispose: () => void;
}

const SIGN_FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';

function createPrng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  aniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = repeatY === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function buildCoralSandPbr(aniso: number): IslandPbrPair {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(size * size);
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        // 風紋 + 微細サンゴ砂粒
        const ripple = Math.sin((v * 8 + samplePeriodicNoise(u, v, 4, 4, 17) * 1.4) * Math.PI * 2) * 0.5 + 0.5;
        const grain = samplePeriodicNoise(u, v, 64, 64, 31);
        const micro = samplePeriodicNoise(u, v, 128, 128, 53);
        const speck = micro > 0.86 ? 0.14 : micro < 0.12 ? -0.1 : 0;
        const h = Math.max(0, Math.min(1, ripple * 0.34 + grain * 0.42 + micro * 0.24));
        heights[y * size + x] = h;
        const tone = 0.88 + ripple * 0.05 + (grain - 0.5) * 0.09 + speck * 0.25;
        const o = (y * size + x) * 4;
        d[o] = Math.max(0, Math.min(255, Math.round(238 * tone)));
        d[o + 1] = Math.max(0, Math.min(255, Math.round(229 * tone)));
        d[o + 2] = Math.max(0, Math.min(255, Math.round(208 * tone)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const map = finalizeColorTex(canvas, aniso, 14, 14);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  const normalMap = createNormalTextureFromHeight(heights, size, 1.35, aniso, 14, 14);
  return { map, normalMap };
}

function buildIslandGrassPbr(aniso: number): IslandPbrPair {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(size * size);
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const patch = samplePeriodicNoise(u, v, 8, 8, 71);
        const blade = samplePeriodicNoise(u, v, 48, 48, 89);
        const soil = patch < 0.28 ? (0.28 - patch) * 1.4 : 0;
        const h = Math.max(0, Math.min(1, patch * 0.4 + blade * 0.6));
        heights[y * size + x] = h;
        const r = Math.round(62 + blade * 34 + soil * 54);
        const g = Math.round(112 + patch * 36 + blade * 28 - soil * 18);
        const b = Math.round(52 + blade * 16 + soil * 12);
        const o = (y * size + x) * 4;
        d[o] = Math.max(0, Math.min(255, r));
        d[o + 1] = Math.max(0, Math.min(255, g));
        d[o + 2] = Math.max(0, Math.min(255, b));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const map = finalizeColorTex(canvas, aniso, 10, 10);
  const normalMap = createNormalTextureFromHeight(heights, size, 1.5, aniso, 10, 10);
  return { map, normalMap };
}

function buildLighthousePlasterPbr(aniso: number): IslandPbrPair {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(size * size);
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const broad = samplePeriodicNoise(u, v, 8, 8, 101);
        const fine = samplePeriodicNoise(u, v, 64, 64, 131);
        const streak = samplePeriodicNoise(u, v * 0.25, 24, 4, 151);
        const h = Math.max(0, Math.min(1, broad * 0.35 + fine * 0.5 + streak * 0.15));
        heights[y * size + x] = h;
        const dirt = (1 - v) * 0.08 + streak * 0.04;
        const val = 0.94 - dirt + (broad - 0.5) * 0.06 + (fine - 0.5) * 0.05;
        const o = (y * size + x) * 4;
        d[o] = Math.max(0, Math.min(255, Math.round(244 * val)));
        d[o + 1] = Math.max(0, Math.min(255, Math.round(241 * val)));
        d[o + 2] = Math.max(0, Math.min(255, Math.round(234 * val)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const map = finalizeColorTex(canvas, aniso, 2, 2);
  const normalMap = createNormalTextureFromHeight(heights, size, 1.35, aniso, 2, 2);
  return { map, normalMap };
}

function buildDressedStonePbr(aniso: number): IslandPbrPair {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(size * size);
  const rand = createPrng(409);

  if (ctx) {
    // 目地ベース
    ctx.fillStyle = '#6f6e68';
    ctx.fillRect(0, 0, size, size);
    const rows = 8;
    const rowH = size / rows;
    for (let r = 0; r < rows; r += 1) {
      const cols = 4;
      const colW = size / cols;
      const stagger = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c += 1) {
        const bx = c * colW + stagger + 4;
        const by = r * rowH + 4;
        const bw = colW - 8;
        const bh = rowH - 8;
        const tone = 122 + Math.floor((rand() - 0.5) * 44);
        const warm = Math.floor((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${tone + warm}, ${tone + Math.floor(warm * 0.5)}, ${tone - Math.floor(warm * 0.4)})`;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 7);
        ctx.fill();
        ctx.strokeStyle = 'rgba(42, 42, 38, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const n = samplePeriodicNoise(u, v, 32, 32, 173);
        const fine = samplePeriodicNoise(u, v, 96, 96, 197);
        const o = (y * size + x) * 4;
        const lum = (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11) / 255;
        const mortar = lum < 0.43 ? 0.25 : 1.0;
        heights[y * size + x] = Math.max(
          0,
          Math.min(1, mortar * (0.58 + n * 0.24 + fine * 0.18)),
        );
        const grain = 0.88 + n * 0.14 + (fine - 0.5) * 0.12;
        const moss = samplePeriodicNoise(u, v, 6, 6, 211) > 0.72 && mortar > 0.5 ? 0.14 : 0;
        d[o] = Math.max(0, Math.min(255, Math.round(d[o] * grain * (1 - moss * 0.4))));
        d[o + 1] = Math.max(0, Math.min(255, Math.round(d[o + 1] * grain * (1 + moss * 0.08))));
        d[o + 2] = Math.max(0, Math.min(255, Math.round(d[o + 2] * grain * (1 - moss * 0.45))));
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const map = finalizeColorTex(canvas, aniso, 2, 2);
  const normalMap = createNormalTextureFromHeight(heights, size, 2.3, aniso, 2, 2);
  return { map, normalMap };
}

function buildWeatheredWoodPbr(aniso: number): IslandPbrPair {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(size * size);
  const rand = createPrng(907);

  if (ctx) {
    const planks = 8;
    const pw = size / planks;
    for (let i = 0; i < planks; i += 1) {
      const px = i * pw;
      const base = 132 + Math.floor((rand() - 0.5) * 28);
      ctx.fillStyle = `rgb(${base + 18}, ${base - 4}, ${base - 30})`;
      ctx.fillRect(px, 0, pw, size);
      // 板の隙間
      ctx.fillStyle = '#3b2c1f';
      ctx.fillRect(px, 0, 4, size);
      // 釘頭
      ctx.fillStyle = '#403b35';
      for (const ny of [42, size - 42, Math.floor(size * 0.5)]) {
        ctx.beginPath();
        ctx.arc(px + 12, ny, 2.6, 0, Math.PI * 2);
        ctx.arc(px + pw - 10, ny, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const seam = x % Math.floor(pw) < 4 ? 0.15 : 1.0;
        const grain = samplePeriodicNoise(u * 4, v * 0.7, 24, 16, 251);
        const fiber = Math.sin(u * 210 + grain * 4.5) * 0.5 + 0.5;
        const weather = samplePeriodicNoise(u, v, 10, 10, 277);
        const o = (y * size + x) * 4;
        heights[y * size + x] = Math.max(
          0,
          Math.min(1, seam * (0.55 + grain * 0.25 + fiber * 0.2)),
        );
        const mult = 0.84 + grain * 0.16 + fiber * 0.08 - (weather > 0.68 ? 0.08 : 0);
        d[o] = Math.max(0, Math.min(255, Math.round(d[o] * mult)));
        d[o + 1] = Math.max(0, Math.min(255, Math.round(d[o + 1] * mult)));
        d[o + 2] = Math.max(0, Math.min(255, Math.round(d[o + 2] * mult)));
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const map = finalizeColorTex(canvas, aniso, 2, 4);
  const normalMap = createNormalTextureFromHeight(heights, size, 1.9, aniso, 2, 4);
  return { map, normalMap };
}

function buildOceanNormalMap(aniso: number): THREE.DataTexture {
  const size = 512;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const n1 = samplePeriodicNoise(u, v, 6, 6, 307);
      const n2 = samplePeriodicNoise(u, v, 14, 14, 331);
      const n3 = samplePeriodicNoise(u, v, 28, 28, 359);
      const n4 = samplePeriodicNoise(u, v, 56, 56, 383);
      heights[y * size + x] = n1 * 0.42 + n2 * 0.3 + n3 * 0.18 + n4 * 0.1;
    }
  }
  const tex = createNormalTextureFromHeight(heights, size, 2.2, aniso, 1, 1);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildIslandSignAtlas(aniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    const drawCell = (
      cx: number,
      cy: number,
      cw: number,
      ch: number,
      bg: string,
      border: string,
      title: string,
      sub: string,
      textColor = '#ffffff',
    ) => {
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(cx + 6, cy + 6, cw - 12, ch - 12, 14);
      ctx.fill();
      ctx.strokeStyle = border;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 22px ${SIGN_FONT}`;
      ctx.fillText(title, cx + cw * 0.5, cy + ch * 0.41, cw - 28);
      ctx.font = `700 13px ${SIGN_FONT}`;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(sub, cx + cw * 0.5, cy + ch * 0.72, cw - 28);
    };

    // 左上: 案内所看板
    drawCell(0, 0, 256, 128, '#0c4a6e', '#7dd3fc', 'しまの あんないじょ', '🚢 たけしば ゆき きっぷ');
    // 右上: 灯台看板
    drawCell(256, 0, 256, 128, '#7f1d1d', '#fde68a', 'しおかぜ とうだい', 'てんぼう デッキ ＆ ふじさん');
    // 左下: 海賊の入り江
    drawCell(0, 128, 256, 128, '#3f2e1e', '#fbbf24', 'かいぞく の いりえ', 'ひみつ の いわば');
    // 右下: 島マップポスター
    ctx.fillStyle = '#0e4166';
    ctx.beginPath();
    ctx.roundRect(262, 134, 244, 116, 12);
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.ellipse(384, 194, 62, 34, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(384, 214, 34, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `800 14px ${SIGN_FONT}`;
    ctx.fillText('しおかぜじま マップ', 384, 152, 220);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(384, 174, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(424, 194, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeColorTex(canvas, aniso, 1, 1);
}

function buildContactAoTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 2, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(6, 14, 20, 0.72)');
    grad.addColorStop(0.55, 'rgba(6, 14, 20, 0.34)');
    grad.addColorStop(1.0, 'rgba(6, 14, 20, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * FIX-ISLAND1a: 案内所横の外置き「しおかぜじま かんこう マップ」看板用 1024×512 観光案内図。
 * ISLAND_OUTLINE_POLYGON・ISLAND_TRAIL_POLYLINES・各施設/看板座標を単一ソースから正確に描画する。
 */
function buildIslandMapBoardTexture(aniso: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 1) 外枠ボード背景
    ctx.fillStyle = '#0f2744';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4a35a';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // 2) ヘッダーバー
    const headerGrad = ctx.createLinearGradient(16, 12, w - 16, 12);
    headerGrad.addColorStop(0.0, '#0c4a6e');
    headerGrad.addColorStop(0.55, '#0369a1');
    headerGrad.addColorStop(1.0, '#0e7490');
    ctx.fillStyle = headerGrad;
    ctx.beginPath();
    ctx.roundRect(18, 14, w - 36, 46, 10);
    ctx.fill();
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fef9c3';
    ctx.font = `900 26px ${SIGN_FONT}`;
    ctx.fillText('🏝️ しおかぜじま かんこう マップ', 36, 38);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e0f2fe';
    ctx.font = `700 16px ${SIGN_FONT}`;
    ctx.fillText('ようこそ！ みなみの しま へ', w - 38, 38);

    // 3) 左側マップビューポート（world X ∈ [-65..65], Z ∈ [-60..68] を均等スケール配置）
    const vx = 22;
    const vy = 70;
    const vw = 630;
    const vh = 420;
    const mapCx = 338;
    const mapCy = 274;
    const mapScale = 3.05;
    const toX = (wx: number) => mapCx + wx * mapScale;
    const toY = (wz: number) => mapCy + wz * mapScale;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vx, vy, vw, vh, 14);
    ctx.clip();

    // 深い海 → ターコイズ浅瀬のラジアルグラデーション
    const oceanGrad = ctx.createRadialGradient(mapCx, mapCy + 10, 60, mapCx, mapCy + 10, 320);
    oceanGrad.addColorStop(0.0, '#22d3ee');
    oceanGrad.addColorStop(0.55, '#0284c7');
    oceanGrad.addColorStop(1.0, '#0c4a6e');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(vx, vy, vw, vh);

    // さざ波アクセント
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.24)';
    ctx.lineWidth = 2;
    for (const [rx, ry, rw] of [
      [85, 195, 42],
      [510, 150, 48],
      [560, 290, 40],
      [110, 365, 50],
      [525, 430, 56],
      [280, 455, 46],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + rw * 0.25, ry - 5, rx + rw * 0.5, ry);
      ctx.quadraticCurveTo(rx + rw * 0.75, ry + 5, rx + rw, ry);
      ctx.stroke();
    }

    const traceIslandPoly = (scaleFactor: number, shiftX = 0, shiftZ = 0) => {
      ctx.beginPath();
      for (let i = 0; i < ISLAND_OUTLINE_POLYGON.length; i += 1) {
        const pt = ISLAND_OUTLINE_POLYGON[i];
        const px = toX(pt.x * scaleFactor + shiftX);
        const py = toY(pt.z * scaleFactor + shiftZ);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    // 浅瀬のハロー＆白波縁取り
    traceIslandPoly(1.13);
    ctx.fillStyle = 'rgba(94, 234, 212, 0.34)';
    ctx.fill();

    traceIslandPoly(1.03);
    ctx.fillStyle = 'rgba(240, 249, 255, 0.72)';
    ctx.fill();

    // 島本体（白砂ビーチ）
    traceIslandPoly(1.0);
    ctx.fillStyle = '#f5e7c4';
    ctx.fill();
    ctx.strokeStyle = '#d6bc84';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 内側の豊かな緑の森（南側ビーチは白砂を広く残すためやや北へ寄せる）
    traceIslandPoly(0.77, -1.0, -5.0);
    const forestGrad = ctx.createRadialGradient(toX(-2), toY(-8), 16, toX(-2), toY(-6), 145);
    forestGrad.addColorStop(0.0, '#2f8545');
    forestGrad.addColorStop(0.65, '#46a34f');
    forestGrad.addColorStop(1.0, '#67b85c');
    ctx.fillStyle = forestGrad;
    ctx.fill();

    // 南側「しろすなビーチ」の強調砂浜アーク
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(toX(6), toY(32), 78, 28, -0.06, 0, Math.PI * 2);
    ctx.fill();

    // 北側高台・岩場シェーディング
    ctx.fillStyle = 'rgba(100, 116, 139, 0.55)';
    ctx.beginPath();
    ctx.ellipse(toX(0), toY(-42), 56, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.ellipse(toX(0), toY(-40), 40, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // 東側「かいぞくの いりえ」岩場＆岩の門
    ctx.fillStyle = '#78716c';
    for (const [rx, rz, rr] of [
      [41.2, -8.2, 13],
      [48.2, -4.2, 11],
      [51.0, 2.2, 13],
      [48.2, 9.2, 11],
      [40.8, 11.8, 10],
      [34.8, -5.8, 9.5],
      [34.4, 9.6, 9.2],
    ] as const) {
      ctx.beginPath();
      ctx.arc(toX(rx), toY(rz), rr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#d6c7ab';
    ctx.beginPath();
    ctx.ellipse(toX(42.5), toY(2.0), 22, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // 散策路（破線クリーム色）
    ctx.save();
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([8, 6]);
    for (let p = 0; p < ISLAND_TRAIL_POLYLINES.length; p += 1) {
      const line = ISLAND_TRAIL_POLYLINES[p];
      ctx.beginPath();
      for (let i = 0; i < line.length; i += 1) {
        const px = toX(line[i].x);
        const py = toY(line[i].z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 灯台スロープの石段表現
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.5;
    for (let z = -26; z <= -8; z += 3.5) {
      ctx.beginPath();
      ctx.moveTo(toX(-4.0), toY(z));
      ctx.lineTo(toX(4.0), toY(z));
      ctx.stroke();
    }

    // 南西の木造桟橋
    ctx.fillStyle = '#8b5e3c';
    ctx.fillRect(
      toX(ISLAND_PIER_RECT.minX),
      toY(ISLAND_PIER_RECT.minZ),
      (ISLAND_PIER_RECT.maxX - ISLAND_PIER_RECT.minX) * mapScale,
      (ISLAND_PIER_RECT.maxZ - ISLAND_PIER_RECT.minZ) * mapScale,
    );
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(
      toX(ISLAND_PIER_RECT.minX),
      toY(ISLAND_PIER_RECT.minZ),
      (ISLAND_PIER_RECT.maxX - ISLAND_PIER_RECT.minX) * mapScale,
      (ISLAND_PIER_RECT.maxZ - ISLAND_PIER_RECT.minZ) * mapScale,
    );

    // 停泊中の海賊船シルエット
    ctx.save();
    ctx.translate(toX(ISLAND_DOCKED_SHIP_POSE.x), toY(ISLAND_DOCKED_SHIP_POSE.z - 1.0));
    ctx.fillStyle = '#4a2c16';
    ctx.beginPath();
    ctx.moveTo(-28, -5);
    ctx.lineTo(22, -5);
    ctx.lineTo(31, 0);
    ctx.lineTo(22, 6);
    ctx.lineTo(-28, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-10, -14, 16, 10);
    ctx.restore();

    // しまの案内所アイコン
    const infoW = (ISLAND_INFO_CENTER_RECT.maxX - ISLAND_INFO_CENTER_RECT.minX) * mapScale;
    const infoH = (ISLAND_INFO_CENTER_RECT.maxZ - ISLAND_INFO_CENTER_RECT.minZ) * mapScale;
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 2;
    ctx.fillRect(toX(ISLAND_INFO_CENTER_RECT.minX), toY(ISLAND_INFO_CENTER_RECT.minZ), infoW, infoH);
    ctx.strokeRect(toX(ISLAND_INFO_CENTER_RECT.minX), toY(ISLAND_INFO_CENTER_RECT.minZ), infoW, infoH);

    // 展望デッキ＆灯台アイコン
    ctx.fillStyle = '#92400e';
    ctx.fillRect(
      toX(ISLAND_DECK_RECT.minX),
      toY(ISLAND_DECK_RECT.minZ),
      (ISLAND_DECK_RECT.maxX - ISLAND_DECK_RECT.minX) * mapScale,
      (ISLAND_DECK_RECT.maxZ - ISLAND_DECK_RECT.minZ) * mapScale,
    );
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(toX(ISLAND_LIGHTHOUSE_POS.x), toY(ISLAND_LIGHTHOUSE_POS.z), 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // ヤシの木アクセントアイコン
    for (const [px, pz] of [
      [-21, 8.5],
      [-12, -2],
      [12, 20.5],
      [-34, -6],
      [24, -21.5],
    ] as const) {
      ctx.font = `16px ${SIGN_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🌴', toX(px), toY(pz));
    }

    // 宝箱アイコン
    ctx.font = `18px ${SIGN_FONT}`;
    ctx.fillText('💎', toX(44.5), toY(2.0));

    // 北西の遠景「ふじさん」シルエット＆方向矢印
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.roundRect(vx + 12, vy + 12, 166, 46, 10);
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath();
    ctx.moveTo(vx + 22, vy + 49);
    ctx.lineTo(vx + 41, vy + 22);
    ctx.lineTo(vx + 60, vy + 49);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(vx + 34, vy + 32);
    ctx.lineTo(vx + 41, vy + 22);
    ctx.lineTo(vx + 48, vy + 32);
    ctx.lineTo(vx + 44, vy + 30);
    ctx.lineTo(vx + 41, vy + 34);
    ctx.lineTo(vx + 38, vy + 30);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = `900 16px ${SIGN_FONT}`;
    ctx.fillText('↖ 🗻 ふじさん', vx + 66, vy + 36);
    ctx.restore();

    // 北向きコンパスローズ（右上）
    const cx = vx + vw - 44;
    const cy = vy + 44;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 22);
    ctx.lineTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 20);
    ctx.lineTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fef08a';
    ctx.font = `900 13px ${SIGN_FONT}`;
    ctx.fillText('N', cx, cy - 9);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 11px ${SIGN_FONT}`;
    ctx.fillText('きた', cx, cy + 37);
    ctx.restore();

    // ピル型ラベル描画ヘルパー（背景濃い紺で白文字の視認性を最大化・重複なし配置）
    const drawPill = (label: string, lx: number, ly: number, borderColor: string) => {
      ctx.save();
      ctx.font = `900 13.5px ${SIGN_FONT}`;
      const metrics = ctx.measureText(label);
      const pw = Math.max(96, metrics.width + 18);
      const ph = 24;
      const rx = Math.max(vx + 6, Math.min(vx + vw - pw - 6, lx - pw * 0.5));
      const ry = Math.max(vy + 6, Math.min(vy + vh - ph - 6, ly - ph * 0.5));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.roundRect(rx, ry, pw, ph, 12);
      ctx.fill();
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, rx + pw * 0.5, ry + ph * 0.5 + 0.5);
      ctx.restore();
    };

    // 主要 5 スポットラベル
    drawPill('🗼 しおかぜ とうだい', toX(0), toY(-56), '#f87171');
    drawPill('🌴 やしの こみち', toX(-6), toY(1), '#86efac');
    drawPill('🏴‍☠️ かいぞくの いりえ', toX(38), toY(20), '#fbbf24');
    drawPill('🏖️ しろすな ビーチ', toX(15), toY(42), '#fde047');
    drawPill('⚓ さんばし・あんないじょ', toX(-30), toY(52), '#7dd3fc');

    // 看板設置位置（現在地赤いピン + いま ここ！）
    const hereX = toX(ISLAND_MAP_BOARD_POS.x);
    const hereY = toY(ISLAND_MAP_BOARD_POS.z);
    ctx.save();
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(hereX, hereY, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(hereX, hereY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawPill('📍 いま ここ！', hereX - 18, hereY - 24, '#ef4444');

    ctx.restore();

    // ビューポート枠線
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(vx, vy, vw, vh, 14);
    ctx.stroke();

    // 4) 右側・みどころ案内パネル
    const lx = 668;
    const ly = 70;
    const lw = 336;
    const lh = 420;
    ctx.fillStyle = 'rgba(15, 32, 56, 0.94)';
    ctx.beginPath();
    ctx.roundRect(lx, ly, lw, lh, 14);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde68a';
    ctx.font = `900 19px ${SIGN_FONT}`;
    ctx.fillText('✨ しま の みどころ ✨', lx + lw * 0.5, ly + 28);

    const legendItems: ReadonlyArray<{
      readonly icon: string;
      readonly title: string;
      readonly desc: string;
      readonly accent: string;
    }> = [
      { icon: '⚓', title: 'さんばし・あんないじょ', desc: 'かえり の ふね きっぷ は こちら', accent: '#38bdf8' },
      { icon: '🏖️', title: 'しろすな ビーチ', desc: 'まっしろ な すな と パラソル', accent: '#facc15' },
      { icon: '🌴', title: 'やしの こみち', desc: 'とびいし の さんぽみち', accent: '#4ade80' },
      { icon: '🗼', title: 'しおかぜ とうだい', desc: 'いしだん の うえ から ふじさん！', accent: '#f87171' },
      { icon: '🏴‍☠️', title: 'かいぞくの いりえ', desc: 'いわ の もん の おく に たからばこ', accent: '#fbbf24' },
    ];

    for (let i = 0; i < legendItems.length; i += 1) {
      const item = legendItems[i];
      const rowY = ly + 56 + i * 58;
      ctx.fillStyle = 'rgba(30, 58, 95, 0.72)';
      ctx.beginPath();
      ctx.roundRect(lx + 14, rowY, lw - 28, 49, 10);
      ctx.fill();
      ctx.strokeStyle = item.accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `20px ${SIGN_FONT}`;
      ctx.fillText(item.icon, lx + 26, rowY + 25);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 15.5px ${SIGN_FONT}`;
      ctx.fillText(item.title, lx + 58, rowY + 17);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `700 12.5px ${SIGN_FONT}`;
      ctx.fillText(item.desc, lx + 58, rowY + 35);
    }

    // 帰還案内メモ
    ctx.fillStyle = 'rgba(12, 74, 110, 0.9)';
    ctx.beginPath();
    ctx.roundRect(lx + 14, ly + 352, lw - 28, 54, 10);
    ctx.fill();
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.font = `900 14px ${SIGN_FONT}`;
    ctx.fillText('📍 いま ここ！ ＝ あんないじょ よこ', lx + lw * 0.5, ly + 370);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = `700 12.5px ${SIGN_FONT}`;
    ctx.fillText('たけしば ゆき むりょう きっぷ も あり', lx + lw * 0.5, ly + 392);
  }

  return finalizeColorTex(canvas, aniso, 1, 1);
}

/**
 * PHASE 6-ISLAND1a / FIX-ISLAND1a: しおかぜじま専用 PBR テクスチャ一式を生成する（観光マップ看板 1024×512）。
 */
export function createIslandTextureBundle(maxAnisotropy: number): IslandTextureBundle {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const coralSand = buildCoralSandPbr(aniso);
  const islandGrass = buildIslandGrassPbr(aniso);
  const lighthousePlaster = buildLighthousePlasterPbr(aniso);
  const dressedStone = buildDressedStonePbr(aniso);
  const weatheredWood = buildWeatheredWoodPbr(aniso);
  const oceanNormalMap = buildOceanNormalMap(aniso);
  const islandSignAtlas = buildIslandSignAtlas(aniso);
  const islandMapBoardTex = buildIslandMapBoardTexture(aniso);
  const contactAoTex = buildContactAoTexture();

  for (const n of [
    coralSand.normalMap,
    islandGrass.normalMap,
    lighthousePlaster.normalMap,
    dressedStone.normalMap,
    weatheredWood.normalMap,
    oceanNormalMap,
  ]) {
    n.flipY = true;
    n.needsUpdate = true;
  }

  const allTextures: THREE.Texture[] = [
    coralSand.map,
    coralSand.normalMap,
    islandGrass.map,
    islandGrass.normalMap,
    lighthousePlaster.map,
    lighthousePlaster.normalMap,
    dressedStone.map,
    dressedStone.normalMap,
    weatheredWood.map,
    weatheredWood.normalMap,
    oceanNormalMap,
    islandSignAtlas,
    islandMapBoardTex,
    contactAoTex,
  ];

  return {
    coralSand,
    islandGrass,
    lighthousePlaster,
    dressedStone,
    weatheredWood,
    oceanNormalMap,
    islandSignAtlas,
    islandMapBoardTex,
    contactAoTex,
    allTextures,
    dispose: () => {
      for (let i = 0; i < allTextures.length; i += 1) {
        allTextures[i].dispose();
      }
    },
  };
}
