import * as THREE from 'three';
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
 * PHASE 6-ISLAND1a: しおかぜじま専用 PBR テクスチャ一式を生成する（すべて最大 512px）。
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
    contactAoTex,
    allTextures,
    dispose: () => {
      for (let i = 0; i < allTextures.length; i += 1) {
        allTextures[i].dispose();
      }
    },
  };
}
