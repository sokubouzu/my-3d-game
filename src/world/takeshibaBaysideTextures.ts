import * as THREE from 'three';
import { createNormalTextureFromHeight } from './normalTextureUtil';
import { samplePeriodicNoise } from './sharedPbrTextures';

export interface TakeshibaPbrPair {
  readonly map: THREE.CanvasTexture;
  readonly normalMap: THREE.DataTexture;
}

export interface TakeshibaBaysideTextureBundle {
  readonly stonePaving: TakeshibaPbrPair;
  readonly boulevardPaving: THREE.CanvasTexture;
  readonly woodDeck: TakeshibaPbrPair;
  readonly archConcrete: TakeshibaPbrPair;
  readonly commercialStoneWall: TakeshibaPbrPair;
  readonly coastalWoodSiding: TakeshibaPbrPair;
  readonly standingSeamRoof: TakeshibaPbrPair;
  readonly wovenAwningMap: THREE.CanvasTexture;
  readonly aquariumTankBackdrop: THREE.CanvasTexture;
  readonly propAtlasMap: THREE.CanvasTexture;
  readonly planterSoilMap: THREE.CanvasTexture;
  readonly palmBark: TakeshibaPbrPair;
  readonly palmFrond: TakeshibaPbrPair;
  readonly shrubFoliageMap: THREE.CanvasTexture;
  readonly allTextures: readonly THREE.Texture[];
}

const SIGN_FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';

function createPrng(initialSeed: number): () => number {
  let s = initialSeed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * アルファカットアウト用キャンバスに対し、透明ピクセルの RGB を近傍不透明ピクセル色で埋めて
 * ミップマップ縮小時の白フチ・黒フチを防止する。
 */
function applyAlphaBleed(
  ctx: CanvasRenderingContext2D,
  size: number,
  fallbackR: number,
  fallbackG: number,
  fallbackB: number,
  passes = 10,
): void {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const total = size * size;
  const valid = new Uint8Array(total);
  const nextValid = new Uint8Array(total);

  for (let i = 0; i < total; i += 1) {
    if (d[i * 4 + 3] >= 28) valid[i] = 1;
  }

  for (let p = 0; p < passes; p += 1) {
    nextValid.set(valid);
    for (let y = 0; y < size; y += 1) {
      const row = y * size;
      for (let x = 0; x < size; x += 1) {
        const i = row + x;
        if (valid[i]) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        if (x > 0 && valid[i - 1]) {
          const o = (i - 1) * 4;
          sr += d[o];
          sg += d[o + 1];
          sb += d[o + 2];
          cnt += 1;
        }
        if (x + 1 < size && valid[i + 1]) {
          const o = (i + 1) * 4;
          sr += d[o];
          sg += d[o + 1];
          sb += d[o + 2];
          cnt += 1;
        }
        if (y > 0 && valid[i - size]) {
          const o = (i - size) * 4;
          sr += d[o];
          sg += d[o + 1];
          sb += d[o + 2];
          cnt += 1;
        }
        if (y + 1 < size && valid[i + size]) {
          const o = (i + size) * 4;
          sr += d[o];
          sg += d[o + 1];
          sb += d[o + 2];
          cnt += 1;
        }
        if (cnt > 0) {
          const o = i * 4;
          d[o] = (sr / cnt) | 0;
          d[o + 1] = (sg / cnt) | 0;
          d[o + 2] = (sb / cnt) | 0;
          nextValid[i] = 1;
        }
      }
    }
    valid.set(nextValid);
  }

  for (let i = 0; i < total; i += 1) {
    if (!valid[i]) {
      const o = i * 4;
      d[o] = fallbackR;
      d[o + 1] = fallbackG;
      d[o + 2] = fallbackB;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  aniso: number,
  repeatX: number,
  repeatY: number,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 1. プロムナード自然石／インターロッキング舗装 PBR (512px Color + 256px Normal)
// ============================================================================

function buildStonePavingPbr(aniso: number): TakeshibaPbrPair {
  const size = 512;
  const nSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(nSize * nSize);

  const cols = 6;
  const rows = 12;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const rowF = v * rows;
      const rIdx = Math.floor(rowF);
      const localV = rowF - rIdx;
      const shift = (rIdx % 2) * 0.5;

      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const colF = u * cols + shift;
        const cIdx = Math.floor(colF);
        const localU = colF - cIdx;
        const cellC = ((cIdx % cols) + cols) % cols;
        const cellR = ((rIdx % rows) + rows) % rows;

        const jointU = Math.min(localU, 1 - localU);
        const jointV = Math.min(localV, 1 - localV);
        const jointDist = Math.min(jointU * (rows / cols), jointV);

        const tileSeed = samplePeriodicNoise(
          (cellC + 0.3) / cols,
          (cellR + 0.3) / rows,
          cols,
          rows,
          311,
        );
        const tileWarm = samplePeriodicNoise(
          (cellC + 0.7) / cols,
          (cellR + 0.7) / rows,
          cols,
          rows,
          419,
        );
        const nMacro = samplePeriodicNoise(u, v, 4, 4, 521);
        const nGrain = samplePeriodicNoise(u, v, 42, 42, 613);
        const nSpeck = samplePeriodicNoise(u, v, 110, 110, 733);

        let bevel = 1.0;
        let isJoint = false;
        if (jointDist < 0.065) {
          isJoint = true;
          bevel = 0.56 + (jointDist / 0.065) * 0.22;
        } else if (jointDist < 0.13) {
          bevel = 0.94 + ((jointDist - 0.065) / 0.065) * 0.06;
        }

        const mineral = nSpeck > 0.78 ? 10 : nSpeck < 0.18 ? -12 : 0;
        const base =
          172 +
          (tileSeed - 0.5) * 30 +
          (nMacro - 0.5) * 18 +
          (nGrain - 0.5) * 14 +
          mineral;

        const r = isJoint
          ? 108 + (nGrain - 0.5) * 16
          : (base + 8 + (tileWarm - 0.5) * 14) * bevel;
        const g = isJoint
          ? 105 + (nGrain - 0.5) * 15
          : (base + 4 + (tileWarm - 0.5) * 8) * bevel;
        const b = isJoint
          ? 100 + (nGrain - 0.5) * 14
          : (base - 2 - (tileWarm - 0.5) * 8) * bevel;

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(55, Math.min(236, Math.round(r)));
        data[idx + 1] = Math.max(55, Math.min(234, Math.round(g)));
        data[idx + 2] = Math.max(52, Math.min(230, Math.round(b)));
        data[idx + 3] = 255;

        if ((x & 1) === 0 && (y & 1) === 0) {
          const hVal = isJoint
            ? 0.18 + (jointDist / 0.065) * 0.22
            : 0.72 + (tileSeed - 0.5) * 0.14 + (nGrain - 0.5) * 0.14;
          heights[(y >> 1) * nSize + (x >> 1)] = Math.max(0, Math.min(1, hVal));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = finalizeColorTex(canvas, aniso, 28, 25);
  const normalMap = createNormalTextureFromHeight(heights, nSize, 2.2, aniso, 28, 25);
  return { map, normalMap };
}

/** メインストリート・駅前広場用の暖色御影石・砂岩アシュラー舗装 (512px) */
function buildBoulevardPavingTexture(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cols = 4;
  const rows = 8;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const rowF = v * rows;
      const rIdx = Math.floor(rowF);
      const localV = rowF - rIdx;
      const shift = (rIdx % 2) * 0.5;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const colF = u * cols + shift;
        const cIdx = Math.floor(colF);
        const localU = colF - cIdx;
        const cellC = ((cIdx % cols) + cols) % cols;
        const cellR = ((rIdx % rows) + rows) % rows;

        const jointU = Math.min(localU, 1 - localU);
        const jointV = Math.min(localV, 1 - localV);
        const jointDist = Math.min(jointU * (rows / cols), jointV);
        const isJoint = jointDist < 0.05;

        const tone = samplePeriodicNoise(
          (cellC + 0.5) / cols,
          (cellR + 0.5) / rows,
          cols,
          rows,
          827,
        );
        const nFine = samplePeriodicNoise(u, v, 48, 48, 881);
        const nMacro = samplePeriodicNoise(u, v, 3, 3, 941);
        const bevel = isJoint ? 0.62 : jointDist < 0.11 ? 0.96 : 1.0;

        // 落ち着いた海辺の砂岩・御影石トーン（白飛びを抑えた自然明度）
        const base = 188 + (tone - 0.5) * 24 + (nMacro - 0.5) * 14 + (nFine - 0.5) * 12;
        const r = isJoint ? 124 : (base + 14) * bevel;
        const g = isJoint ? 116 : (base + 4) * bevel;
        const b = isJoint ? 106 : (base - 12) * bevel;

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(60, Math.min(238, Math.round(r)));
        data[idx + 1] = Math.max(58, Math.min(232, Math.round(g)));
        data[idx + 2] = Math.max(54, Math.min(220, Math.round(b)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return finalizeColorTex(canvas, aniso, 10, 20);
}

// ============================================================================
// 2. リアル海辺ウッドデッキ PBR（板目・木目・継手・ビス頭 / 512px + 256px Normal）
// ============================================================================

function buildWoodDeckPbr(aniso: number): TakeshibaPbrPair {
  const size = 512;
  const nSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(nSize * nSize);
  const plankCount = 8;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const jointUs = [0.22, 0.64, 0.41, 0.85, 0.14, 0.53, 0.76, 0.31];

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const pF = v * plankCount;
      const pIdx = Math.floor(pF) % plankCount;
      const localV = pF - Math.floor(pF);
      const edgeGap = Math.min(localV, 1 - localV);
      const isGap = edgeGap < 0.055;
      const isBevel = !isGap && edgeGap < 0.11;
      const jointU = jointUs[pIdx];

      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const duJoint = Math.min(Math.abs(u - jointU), 1 - Math.abs(u - jointU));
        const isButtJoint = duJoint < 0.008;

        // 2本のビス/釘頭（継手両脇およびスパン中央）
        let isNail = false;
        for (const nu of [
          (jointU + 0.025) % 1,
          (jointU + 0.975) % 1,
          (jointU + 0.5) % 1,
        ]) {
          const dnu = Math.min(Math.abs(u - nu), 1 - Math.abs(u - nu));
          if (dnu < 0.0075 && (Math.abs(localV - 0.24) < 0.06 || Math.abs(localV - 0.76) < 0.06)) {
            isNail = true;
            break;
          }
        }

        const boardSide = u < jointU ? 0 : 1;
        const plankTone = samplePeriodicNoise(
          (boardSide + 0.3) * 0.5,
          (pIdx + 0.4) / plankCount,
          2,
          plankCount,
          1013,
        );
        const plankWeather = samplePeriodicNoise(u, v, 3, 2, 1087);

        // 細密な板目＆年輪繊維
        const wave = samplePeriodicNoise(u, v, 4, 12, 1151) * 0.35;
        const grain = Math.sin((localV * 14 + wave * 8 + pIdx * 1.7) * Math.PI);
        const fiber = samplePeriodicNoise(u, v, 24, 96, 1217);

        let r: number;
        let g: number;
        let b: number;
        let hVal: number;

        if (isGap || isButtJoint) {
          r = 46;
          g = 32;
          b = 22;
          hVal = 0.08;
        } else if (isNail) {
          r = 74;
          g = 68;
          b = 64;
          hVal = 0.45;
        } else {
          const base =
            138 +
            (plankTone - 0.5) * 34 +
            (plankWeather - 0.5) * 20 +
            grain * 11 +
            (fiber - 0.5) * 16;
          const bMul = isBevel ? 0.88 : 1.0;
          // 潮風に馴染んだ自然なハードウッド・ウリン/セランガンバツ材の色味
          r = (base + 14) * bMul;
          g = (base * 0.76 + 4) * bMul;
          b = (base * 0.54) * bMul;
          hVal = (0.72 + grain * 0.1 + (fiber - 0.5) * 0.14) * (isBevel ? 0.78 : 1.0);
        }

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(28, Math.min(220, Math.round(r)));
        data[idx + 1] = Math.max(20, Math.min(185, Math.round(g)));
        data[idx + 2] = Math.max(15, Math.min(148, Math.round(b)));
        data[idx + 3] = 255;

        if ((x & 1) === 0 && (y & 1) === 0) {
          heights[(y >> 1) * nSize + (x >> 1)] = Math.max(0, Math.min(1, hVal));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = finalizeColorTex(canvas, aniso, 16, 6);
  const normalMap = createNormalTextureFromHeight(heights, nSize, 2.6, aniso, 16, 6);
  return { map, normalMap };
}

// ============================================================================
// 3. 打ち放しコンクリート＆型枠パネル PBR (水族館・観覧車基礎・橋脚調)
// ============================================================================

function buildArchConcretePbr(aniso: number): TakeshibaPbrPair {
  const size = 512;
  const nSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(nSize * nSize);
  const cols = 4;
  const rows = 4;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const rF = v * rows;
      const rIdx = Math.floor(rF);
      const lv = rF - rIdx;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const cF = u * cols;
        const cIdx = Math.floor(cF);
        const lu = cF - cIdx;

        const dEdge = Math.min(lu, 1 - lu, lv, 1 - lv);
        const isSeam = dEdge < 0.022;

        // 建築打ち放しコンクリート特有の Pコン（セパレーター穴）各パネル 4 箇所
        let isTieHole = false;
        for (const tu of [0.22, 0.78]) {
          for (const tv of [0.28, 0.72]) {
            const d2 = (lu - tu) * (lu - tu) + (lv - tv) * (lv - tv);
            if (d2 < 0.0012) {
              isTieHole = true;
              break;
            }
          }
          if (isTieHole) break;
        }

        const panelShade = samplePeriodicNoise(
          (cIdx + 0.5) / cols,
          (rIdx + 0.5) / rows,
          cols,
          rows,
          1409,
        );
        const nCloud = samplePeriodicNoise(u, v, 5, 5, 1481);
        const nFine = samplePeriodicNoise(u, v, 44, 44, 1553);
        const nStreak = samplePeriodicNoise(u, v * 0.25, 36, 1, 1619);
        const streak = nStreak > 0.68 ? (nStreak - 0.68) * 32 : 0;

        let lum =
          184 +
          (panelShade - 0.5) * 14 +
          (nCloud - 0.5) * 18 +
          (nFine - 0.5) * 12 -
          streak;
        let hVal = 0.68 + (nFine - 0.5) * 0.16;

        if (isSeam) {
          lum *= 0.72;
          hVal = 0.22;
        } else if (isTieHole) {
          lum *= 0.58;
          hVal = 0.14;
        }

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(60, Math.min(228, Math.round(lum)));
        data[idx + 1] = Math.max(62, Math.min(232, Math.round(lum + 3)));
        data[idx + 2] = Math.max(66, Math.min(238, Math.round(lum + 7)));
        data[idx + 3] = 255;

        if ((x & 1) === 0 && (y & 1) === 0) {
          heights[(y >> 1) * nSize + (x >> 1)] = Math.max(0, Math.min(1, hVal));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = finalizeColorTex(canvas, aniso, 2, 2);
  const normalMap = createNormalTextureFromHeight(heights, nSize, 1.9, aniso, 2, 2);
  return { map, normalMap };
}

// ============================================================================
// 4. 現代商業建築タイル／石材パネル外壁 PBR (マーケット・レストラン・カフェ腰壁)
// ============================================================================

function buildCommercialStoneWallPbr(aniso: number): TakeshibaPbrPair {
  const size = 512;
  const nSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(nSize * nSize);
  const cols = 4;
  const rows = 10;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const rF = v * rows;
      const rIdx = Math.floor(rF);
      const lv = rF - rIdx;
      const shift = (rIdx % 2) * 0.5;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const cF = u * cols + shift;
        const cIdx = Math.floor(cF);
        const lu = cF - cIdx;
        const cellC = ((cIdx % cols) + cols) % cols;
        const cellR = ((rIdx % rows) + rows) % rows;

        const ju = Math.min(lu, 1 - lu) * (rows / cols);
        const jv = Math.min(lv, 1 - lv);
        const jd = Math.min(ju, jv);
        const isJoint = jd < 0.075;

        const tone = samplePeriodicNoise(
          (cellC + 0.5) / cols,
          (cellR + 0.5) / rows,
          cols,
          rows,
          1721,
        );
        const nFine = samplePeriodicNoise(u, v, 56, 56, 1789);
        const nMacro = samplePeriodicNoise(u, v, 4, 4, 1847);

        let r: number;
        let g: number;
        let b: number;
        let hVal: number;
        if (isJoint) {
          r = 128;
          g = 122;
          b = 114;
          hVal = 0.2;
        } else {
          const base = 202 + (tone - 0.5) * 26 + (nMacro - 0.5) * 14 + (nFine - 0.5) * 12;
          const bMul = jd < 0.14 ? 0.94 : 1.0;
          r = (base + 12) * bMul;
          g = (base + 4) * bMul;
          b = (base - 10) * bMul;
          hVal = 0.76 + (tone - 0.5) * 0.1 + (nFine - 0.5) * 0.12;
        }

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(70, Math.min(242, Math.round(r)));
        data[idx + 1] = Math.max(66, Math.min(236, Math.round(g)));
        data[idx + 2] = Math.max(60, Math.min(224, Math.round(b)));
        data[idx + 3] = 255;

        if ((x & 1) === 0 && (y & 1) === 0) {
          heights[(y >> 1) * nSize + (x >> 1)] = Math.max(0, Math.min(1, hVal));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = finalizeColorTex(canvas, aniso, 3, 2);
  const normalMap = createNormalTextureFromHeight(heights, nSize, 2.3, aniso, 3, 2);
  return { map, normalMap };
}

// ============================================================================
// 5. 海辺の木目サイディング・ルーバー・軒天 PBR (512px Color + 256px Normal)
// ============================================================================

function buildCoastalWoodSidingPbr(aniso: number): TakeshibaPbrPair {
  const size = 512;
  const nSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(nSize * nSize);
  const slats = 12;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const sF = v * slats;
      const sIdx = Math.floor(sF);
      const lv = sF - sIdx;
      const isGroove = lv < 0.08 || lv > 0.94;
      const overlapShadow = lv < 0.22 ? 0.84 + (lv / 0.22) * 0.16 : 1.0;

      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const slatTone = samplePeriodicNoise(0.25, (sIdx + 0.5) / slats, 2, slats, 1933);
        const grain = Math.sin((lv * 10 + samplePeriodicNoise(u, v, 6, 18, 1997) * 5) * Math.PI);
        const fiber = samplePeriodicNoise(u, v, 32, 96, 2063);

        let r: number;
        let g: number;
        let b: number;
        let hVal: number;
        if (isGroove) {
          r = 58;
          g = 38;
          b = 24;
          hVal = 0.12;
        } else {
          const base = (156 + (slatTone - 0.5) * 30 + grain * 9 + (fiber - 0.5) * 14) * overlapShadow;
          r = base + 18;
          g = base * 0.78 + 4;
          b = base * 0.52;
          hVal = 0.65 + lv * 0.22 + (fiber - 0.5) * 0.1;
        }

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(32, Math.min(232, Math.round(r)));
        data[idx + 1] = Math.max(24, Math.min(198, Math.round(g)));
        data[idx + 2] = Math.max(18, Math.min(156, Math.round(b)));
        data[idx + 3] = 255;

        if ((x & 1) === 0 && (y & 1) === 0) {
          heights[(y >> 1) * nSize + (x >> 1)] = Math.max(0, Math.min(1, hVal));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = finalizeColorTex(canvas, aniso, 2, 2);
  const normalMap = createNormalTextureFromHeight(heights, nSize, 2.2, aniso, 2, 2);
  return { map, normalMap };
}

// ============================================================================
// 6. 立平葺き（スタンディングシーム）折板金属屋根 PBR (256px Color + 256px Normal)
// ============================================================================

function buildStandingSeamRoofPbr(aniso: number): TakeshibaPbrPair {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(size * size);
  const seams = 8;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const sf = (u * seams) % 1;
        const dSeam = Math.min(sf, 1 - sf);
        const isRibTop = dSeam < 0.055;
        const isRibFlank = !isRibTop && dSeam < 0.12;
        const nPaint = samplePeriodicNoise(u, v, 8, 8, 2141);
        const nStreak = samplePeriodicNoise(u, v * 0.4, 32, 2, 2207);

        let lum = 152 + (nPaint - 0.5) * 18 - (nStreak > 0.65 ? (nStreak - 0.65) * 18 : 0);
        let hVal = 0.42 + (nPaint - 0.5) * 0.08;
        if (isRibTop) {
          lum += 28;
          hVal = 0.96;
        } else if (isRibFlank) {
          lum -= 24;
          hVal = 0.62;
        }

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(52, Math.min(230, Math.round(lum)));
        data[idx + 1] = Math.max(56, Math.min(234, Math.round(lum + 4)));
        data[idx + 2] = Math.max(62, Math.min(240, Math.round(lum + 10)));
        data[idx + 3] = 255;
        heights[y * size + x] = hVal;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = finalizeColorTex(canvas, aniso, 5, 2);
  const normalMap = createNormalTextureFromHeight(heights, size, 2.8, aniso, 5, 2);
  return { map, normalMap };
}

// ============================================================================
// 7. 織り目キャンバス・ストライプオーニング (256px)
// ============================================================================

function buildWovenAwningTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const stripes = 8;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      // 軒先フリル付近の自然な日焼け・折り返し影
      const valanceShadow = v > 0.82 ? 1 - ((v - 0.82) / 0.18) * 0.24 : 1.0;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const stripeIdx = Math.floor(u * stripes);
        const isWhite = stripeIdx % 2 === 0;
        const weave = ((x + y) & 1) === 0 ? 5 : -5;
        const thread = samplePeriodicNoise(u, v, 64, 64, 2311);
        const base = (isWhite ? 242 : 168) + weave + (thread - 0.5) * 14;
        const val = base * valanceShadow;
        const idx = (y * size + x) * 4;
        data[idx] = Math.max(60, Math.min(250, Math.round(val)));
        data[idx + 1] = Math.max(60, Math.min(250, Math.round(val)));
        data[idx + 2] = Math.max(60, Math.min(250, Math.round(val)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = finalizeColorTex(canvas, aniso, 2, 1);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ============================================================================
// 8. 水族館大水槽バックドロップ（ガラスカーテンウォール越しに見える奥行き館内）
// ============================================================================

function buildAquariumTankBackdropTexture(aniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 深いアクアリウム・オーシャングラデーション
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#0c4a6e');
    bg.addColorStop(0.32, '#075985');
    bg.addColorStop(0.72, '#082f49');
    bg.addColorStop(1.0, '#041b2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 水面から差し込むコースティクス光条（上品な斜め光帯）
    ctx.save();
    for (let i = 0; i < 9; i += 1) {
      const gx = 34 + i * 56;
      const rayGrad = ctx.createLinearGradient(gx, 0, gx - 26, h * 0.85);
      rayGrad.addColorStop(0, 'rgba(125, 211, 252, 0.24)');
      rayGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.09)');
      rayGrad.addColorStop(1, 'rgba(14, 116, 144, 0.0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(gx - 12, 0);
      ctx.lineTo(gx + 22, 0);
      ctx.lineTo(gx - 8, h * 0.88);
      ctx.lineTo(gx - 42, h * 0.88);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 水槽底面の岩礁・サンゴシルエット
    ctx.fillStyle = '#062033';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h - 42);
    ctx.quadraticCurveTo(64, h - 78, 132, h - 46);
    ctx.quadraticCurveTo(212, h - 86, 290, h - 48);
    ctx.quadraticCurveTo(385, h - 74, 448, h - 52);
    ctx.lineTo(w, h - 40);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // ゆったり泳ぐエイ・サメ・回遊魚の控えめなシルエット
    const drawFish = (fx: number, fy: number, len: number, flip: number) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(flip, 1);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 0, len, len * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-len * 0.85, 0);
      ctx.lineTo(-len * 1.45, -len * 0.36);
      ctx.lineTo(-len * 1.45, len * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawFish(148, 92, 26, 1);
    drawFish(362, 108, 30, -1);
    for (let k = 0; k < 14; k += 1) {
      drawFish(
        60 + ((k * 37) % 390),
        62 + ((k * 23) % 98),
        7 + (k % 4) * 2.5,
        k % 2 === 0 ? 1 : -1,
      );
    }

    // 上昇する繊細な気泡ドット
    ctx.fillStyle = 'rgba(224, 242, 254, 0.32)';
    for (let b = 0; b < 32; b += 1) {
      const bx = 20 + ((b * 43) % (w - 40));
      const by = 24 + ((b * 29) % (h - 60));
      ctx.beginPath();
      ctx.arc(bx, by, 1.2 + (b % 3) * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // 館内ギャラリー2Fスラブ影の横ライン（建築奥行き感）
    ctx.fillStyle = 'rgba(2, 12, 24, 0.42)';
    ctx.fillRect(0, 0, w, 18);
    ctx.fillRect(0, h - 22, w, 22);
  }
  return finalizeColorTex(canvas, aniso, 1, 1, true);
}

// ============================================================================
// 9. 共有 512px 街具・ディテールアトラス（排水グレーチング / 黒板メニュー / 分別ゴミ箱）
//    象限配置:
//      TL (u:0..0.5, v:0.5..1.0): 排水グレーチング
//      TR (u:0.5..1.0, v:0.5..1.0): カフェ・屋台チョークボードメニュー
//      BL (u:0..0.5, v:0..0.5): 分別ゴミ箱（もえるごみ / かん・びん）前面
//      BR (u:0.5..1.0, v:0..0.5): 分別ゴミ箱 側面ステンレス＆ダークパネル
// ============================================================================

function buildPropAtlasTexture(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const half = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // --- TL (0,0..256,256): 排水グレーチング ---
    ctx.fillStyle = '#1b2026';
    ctx.fillRect(0, 0, half, half);
    ctx.fillStyle = '#737c86';
    // 外枠
    ctx.fillRect(0, 0, half, 14);
    ctx.fillRect(0, half - 14, half, 14);
    ctx.fillRect(0, 0, 10, half);
    ctx.fillRect(half - 10, 0, 10, half);
    // 鋼製スリットバー
    for (let x = 18; x < half - 14; x += 14) {
      ctx.fillStyle = '#8b95a1';
      ctx.fillRect(x, 12, 6, half - 24);
      ctx.fillStyle = '#a7b1bc';
      ctx.fillRect(x, 12, 2, half - 24);
    }
    for (let y = 52; y < half - 40; y += 52) {
      ctx.fillStyle = '#68717c';
      ctx.fillRect(10, y, half - 20, 6);
    }

    // --- TR (256,0..512,256): 黒板メニュー ---
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(half, 0, half, half);
    ctx.fillStyle = '#1e2724';
    ctx.fillRect(half + 14, 14, half - 28, half - 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(half + 22, 22, half - 44, half - 44);
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 24px ${SIGN_FONT}`;
    ctx.fillText('OPEN MENU', half + 128, 52);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = `bold 18px ${SIGN_FONT}`;
    ctx.fillText('コーヒー / ケーキ', half + 128, 104);
    ctx.fillStyle = '#fde047';
    ctx.fillText('ソフト・たこやき', half + 128, 146);
    ctx.fillStyle = '#fbcfe8';
    ctx.fillText('クレープ ¥350〜', half + 128, 188);

    // --- BL (0,256..256,512): 海辺分別ゴミ箱（前面） ---
    ctx.fillStyle = '#2b394a';
    ctx.fillRect(0, half, half, half);
    // 2列投入口（左：もえるごみ 赤帯 / 右：かん・ペット 青帯）
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(18, half + 20, 102, 26);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(136, half + 20, 102, 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 13px ${SIGN_FONT}`;
    ctx.fillText('もえるごみ', 69, half + 33);
    ctx.fillText('かん・ペット', 187, half + 33);
    // 投入口シャッター
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(26, half + 58, 86, 42);
    ctx.beginPath();
    ctx.arc(160, half + 79, 17, 0, Math.PI * 2);
    ctx.arc(212, half + 79, 17, 0, Math.PI * 2);
    ctx.fill();
    // 下部パネル枠＆通気ルーバー
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, half + 114, 102, 122);
    ctx.strokeRect(136, half + 114, 102, 122);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `bold 14px ${SIGN_FONT}`;
    ctx.fillText('TAKESHIBA', 128, half + 216);

    // --- BR (256,256..512,512): ゴミ箱側面＆ステンレスフード ---
    ctx.fillStyle = '#334155';
    ctx.fillRect(half, half, half, half);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(half + 16, half + 16, half - 32, half - 32);
  }
  return finalizeColorTex(canvas, aniso, 1, 1, true);
}

// ============================================================================
// 10. プランター培養土・ヤシ樹皮・リアル羽状ヤシ葉・海辺低木カットアウト PBR
// ============================================================================

function buildPlanterSoilTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createPrng(9157);
  if (ctx) {
    ctx.fillStyle = '#3a2f24';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2800; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const v = Math.floor(36 + rand() * 48);
      ctx.fillStyle =
        rand() < 0.14
          ? `rgb(${v + 38}, ${v + 28}, ${v + 12})`
          : `rgb(${v + 12}, ${v + 4}, ${v - 4})`;
      ctx.fillRect(x, y, 2 + rand() * 3.5, 2 + rand() * 3.5);
    }
  }
  return finalizeColorTex(canvas, aniso, 1, 1);
}

/** ヤシの環状節・繊維質樹皮 PBR (256px Color + 256px Normal) */
function buildPalmBarkPbr(aniso: number): TakeshibaPbrPair {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const heights = new Float32Array(size * size);
  const rings = 14;

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const ringPhase = (v * rings) % 1;
      // 葉柄痕の段差（ヤシ特有の横リング）
      const ringRidge = Math.sin(ringPhase * Math.PI);
      const isRingGroove = ringPhase < 0.14;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const nDiag = samplePeriodicNoise(u + v * 0.2, v, 24, 24, 3011);
        const nFiber = samplePeriodicNoise(u, v, 48, 16, 3089);
        const base =
          104 +
          ringRidge * 22 +
          (nDiag - 0.5) * 24 +
          (nFiber - 0.5) * 18 -
          (isRingGroove ? 30 : 0);

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(36, Math.min(182, Math.round(base + 14)));
        data[idx + 1] = Math.max(32, Math.min(168, Math.round(base + 4)));
        data[idx + 2] = Math.max(26, Math.min(148, Math.round(base - 10)));
        data[idx + 3] = 255;

        heights[y * size + x] = Math.max(
          0,
          Math.min(1, 0.5 + ringRidge * 0.34 + (nFiber - 0.5) * 0.18 - (isRingGroove ? 0.32 : 0)),
        );
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const map = finalizeColorTex(canvas, aniso, 1, 4);
  const normalMap = createNormalTextureFromHeight(heights, size, 2.4, aniso, 1, 4);
  return { map, normalMap };
}

/** 羽状複葉ヤシ葉アルファカットアウト PBR (512px RGBA Color + 256px Normal) */
function buildPalmFrondPbr(aniso: number): TakeshibaPbrPair {
  const size = 512;
  const nSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const hCanvas = document.createElement('canvas');
  hCanvas.width = nSize;
  hCanvas.height = nSize;
  const hCtx = hCanvas.getContext('2d');
  const rand = createPrng(44219);

  if (ctx && hCtx) {
    ctx.clearRect(0, 0, size, size);
    hCtx.fillStyle = '#505050';
    hCtx.fillRect(0, 0, nSize, nSize);

    const cx = size * 0.5;
    // 中央の葉軸（ラキス）：根元 y=size-8 から先端 y=16
    const rachisGrad = ctx.createLinearGradient(0, size, 0, 16);
    rachisGrad.addColorStop(0, '#5a6e32');
    rachisGrad.addColorStop(0.5, '#6e8c3d');
    rachisGrad.addColorStop(1, '#84a948');
    ctx.strokeStyle = rachisGrad;
    ctx.lineCap = 'round';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(cx, size - 6);
    ctx.lineTo(cx, 18);
    ctx.stroke();

    hCtx.strokeStyle = '#ececec';
    hCtx.lineWidth = 5;
    hCtx.beginPath();
    hCtx.moveTo(nSize * 0.5, nSize - 3);
    hCtx.lineTo(nSize * 0.5, 9);
    hCtx.stroke();

    // 左右各 28 本の細長い羽状小葉（ピンナ）を描画
    const pairs = 28;
    for (let i = 0; i < pairs; i += 1) {
      const t = i / (pairs - 1); // 0=根元, 1=先端
      const baseY = size - 34 - t * (size - 64);
      // 葉幅エンベロープ（中央が最も長く根元と先端は細まる）
      const env = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94 + 0.14);
      const leafletLen = (48 + env * 176) * (0.92 + rand() * 0.16);
      const leafletWid = 6.2 + env * 4.4;

      for (const side of [-1, 1]) {
        const sweepUp = 26 + t * 54 + (rand() - 0.5) * 14;
        const droop = (1 - t) * 18;
        const tipX = cx + side * leafletLen;
        const tipY = baseY - sweepUp + droop;
        const midX = cx + side * leafletLen * 0.52;
        const midY = baseY - sweepUp * 0.68;

        const hue = 96 + (rand() - 0.5) * 14 + t * 8;
        const sat = 42 + rand() * 14;
        const light = 25 + env * 10 + t * 6 + (rand() - 0.5) * 6;

        const lg = ctx.createLinearGradient(cx, baseY, tipX, tipY);
        lg.addColorStop(0, `hsl(${hue - 4}, ${sat}%, ${Math.max(15, light - 6)}%)`);
        lg.addColorStop(0.55, `hsl(${hue}, ${sat + 4}%, ${light}%)`);
        lg.addColorStop(1, `hsl(${hue + 6}, ${sat + 2}%, ${Math.min(50, light + 7)}%)`);

        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(cx, baseY - leafletWid * 0.35);
        ctx.quadraticCurveTo(midX, midY - leafletWid * 0.65, tipX, tipY);
        ctx.quadraticCurveTo(midX, midY + leafletWid * 0.55, cx, baseY + leafletWid * 0.35);
        ctx.closePath();
        ctx.fill();

        // 中央の葉脈筋
        ctx.strokeStyle = `hsla(${hue + 8}, ${sat + 6}%, ${Math.min(58, light + 14)}%, 0.52)`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx, baseY);
        ctx.quadraticCurveTo(midX, midY, tipX, tipY);
        ctx.stroke();

        // 高さマップ
        const hv = Math.floor(148 + env * 58);
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.beginPath();
        hCtx.moveTo(cx * 0.5, (baseY - leafletWid * 0.35) * 0.5);
        hCtx.quadraticCurveTo(midX * 0.5, (midY - leafletWid * 0.65) * 0.5, tipX * 0.5, tipY * 0.5);
        hCtx.quadraticCurveTo(midX * 0.5, (midY + leafletWid * 0.55) * 0.5, cx * 0.5, (baseY + leafletWid * 0.35) * 0.5);
        hCtx.closePath();
        hCtx.fill();
      }
    }

    applyAlphaBleed(ctx, size, 64, 96, 44, 12);
  }

  const map = finalizeColorTex(canvas, aniso, 1, 1, true);
  const heights = new Float32Array(nSize * nSize);
  if (hCtx) {
    const hImg = hCtx.getImageData(0, 0, nSize, nSize).data;
    for (let i = 0; i < nSize * nSize; i += 1) {
      heights[i] = hImg[i * 4] / 255;
    }
  }
  const normalMap = createNormalTextureFromHeight(heights, nSize, 1.35, aniso, 1, 1);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  return { map, normalMap };
}

/** プランター足元の常緑低木（シャリンバイ・トベラ風）アルファカットアウト (256px) */
function buildShrubFoliageTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createPrng(61543);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const baseY = size * 0.9;

    // 放射状の低木小枝
    ctx.strokeStyle = '#473c2e';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const tips: Array<[number, number]> = [];
    for (let b = 0; b < 9; b += 1) {
      const ang = -Math.PI * 0.85 + (b / 8) * Math.PI * 0.7;
      const len = 72 + rand() * 58;
      const tx = cx + Math.cos(ang) * len;
      const ty = baseY + Math.sin(ang) * len;
      tips.push([tx, ty]);
      ctx.beginPath();
      ctx.moveTo(cx, baseY);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    // 3層の艶のある常緑小葉（海辺低木らしい深緑＋新芽）
    for (let pass = 0; pass < 3; pass += 1) {
      const lBoost = pass === 0 ? -6 : pass === 1 ? 2 : 9;
      for (let i = 0; i < 65; i += 1) {
        const [tx, ty] = tips[i % tips.length];
        const t = 0.25 + rand() * 0.8;
        const lx = cx + (tx - cx) * t + (rand() - 0.5) * 34;
        const ly = baseY + (ty - baseY) * t + (rand() - 0.5) * 28;
        if (lx < 18 || lx > size - 18 || ly < 18 || ly > size - 14) continue;
        const ang = rand() * Math.PI * 2;
        const rw = 10 + rand() * 8;
        const rh = 18 + rand() * 14;
        const hue = 108 + (rand() - 0.5) * 22;
        const sat = 38 + rand() * 18;
        const light = 24 + lBoost + rand() * 10;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `hsla(${hue + 8}, ${sat}%, ${light + 12}%, 0.45)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -rh * 0.7);
        ctx.lineTo(0, rh * 0.7);
        ctx.stroke();
        ctx.restore();
      }
    }

    // さりげない白い小花（シャリンバイのアクセント）
    for (let f = 0; f < 14; f += 1) {
      const fx = 42 + rand() * (size - 84);
      const fy = 48 + rand() * (size - 110);
      ctx.fillStyle = 'rgba(248, 250, 240, 0.85)';
      ctx.beginPath();
      ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    applyAlphaBleed(ctx, size, 48, 82, 42, 10);
  }
  return finalizeColorTex(canvas, aniso, 1, 1, true);
}

/**
 * PHASE 6-BAYSIDE-VISUAL: 竹芝ベイサイドエリア専用プロシージャル PBR テクスチャ一式を生成する。
 * - すべて最大 512px（ミップ込み計約 14MB、竹芝初回進入時にのみ生成し離脱・破棄時に全解放）。
 */
export function createTakeshibaBaysideTextureBundle(
  maxAnisotropy: number,
): TakeshibaBaysideTextureBundle {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  const stonePaving = buildStonePavingPbr(aniso);
  const boulevardPaving = buildBoulevardPavingTexture(aniso);
  const woodDeck = buildWoodDeckPbr(aniso);
  const archConcrete = buildArchConcretePbr(aniso);
  const commercialStoneWall = buildCommercialStoneWallPbr(aniso);
  const coastalWoodSiding = buildCoastalWoodSidingPbr(aniso);
  const standingSeamRoof = buildStandingSeamRoofPbr(aniso);
  const wovenAwningMap = buildWovenAwningTexture(aniso);
  const aquariumTankBackdrop = buildAquariumTankBackdropTexture(aniso);
  const propAtlasMap = buildPropAtlasTexture(aniso);
  const planterSoilMap = buildPlanterSoilTexture(aniso);
  const palmBark = buildPalmBarkPbr(aniso);
  const palmFrond = buildPalmFrondPbr(aniso);
  const shrubFoliageMap = buildShrubFoliageTexture(aniso);

  const alignedNormals = [
    stonePaving.normalMap,
    woodDeck.normalMap,
    archConcrete.normalMap,
    commercialStoneWall.normalMap,
    coastalWoodSiding.normalMap,
    standingSeamRoof.normalMap,
    palmBark.normalMap,
    palmFrond.normalMap,
  ];
  for (let i = 0; i < alignedNormals.length; i += 1) {
    alignedNormals[i].flipY = true;
    alignedNormals[i].needsUpdate = true;
  }

  const allTextures: THREE.Texture[] = [
    stonePaving.map,
    stonePaving.normalMap,
    boulevardPaving,
    woodDeck.map,
    woodDeck.normalMap,
    archConcrete.map,
    archConcrete.normalMap,
    commercialStoneWall.map,
    commercialStoneWall.normalMap,
    coastalWoodSiding.map,
    coastalWoodSiding.normalMap,
    standingSeamRoof.map,
    standingSeamRoof.normalMap,
    wovenAwningMap,
    aquariumTankBackdrop,
    propAtlasMap,
    planterSoilMap,
    palmBark.map,
    palmBark.normalMap,
    palmFrond.map,
    palmFrond.normalMap,
    shrubFoliageMap,
  ];

  return {
    stonePaving,
    boulevardPaving,
    woodDeck,
    archConcrete,
    commercialStoneWall,
    coastalWoodSiding,
    standingSeamRoof,
    wovenAwningMap,
    aquariumTankBackdrop,
    propAtlasMap,
    planterSoilMap,
    palmBark,
    palmFrond,
    shrubFoliageMap,
    allTextures,
  };
}

export interface SharedPalmAndShrubTextures {
  readonly palmBark: TakeshibaPbrPair;
  readonly palmFrond: TakeshibaPbrPair;
  readonly shrubFoliageMap: THREE.CanvasTexture;
  readonly allTextures: readonly THREE.Texture[];
}

/**
 * PHASE 6-ISLAND1a: しおかぜじま等の海辺エリアと共用する軽量ヤシ・海辺低木 PBR テクスチャセットのみ生成する。
 */
export function createSharedPalmAndShrubTextures(
  maxAnisotropy: number,
): SharedPalmAndShrubTextures {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const palmBark = buildPalmBarkPbr(aniso);
  const palmFrond = buildPalmFrondPbr(aniso);
  const shrubFoliageMap = buildShrubFoliageTexture(aniso);
  palmBark.normalMap.flipY = true;
  palmBark.normalMap.needsUpdate = true;
  palmFrond.normalMap.flipY = true;
  palmFrond.normalMap.needsUpdate = true;
  return {
    palmBark,
    palmFrond,
    shrubFoliageMap,
    allTextures: [
      palmBark.map,
      palmBark.normalMap,
      palmFrond.map,
      palmFrond.normalMap,
      shrubFoliageMap,
    ],
  };
}
