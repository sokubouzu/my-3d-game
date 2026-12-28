/**
 * PHASE 7-ZF1: ZERO FRONTIER VR アリーナ＆VR 試験室 共有高精細プロシージャル PBR テクスチャパック。
 * - 512x512〜1024x512 の CanvasTexture を初回生成時のみ構築してモジュールキャッシュする。
 * - ShaderMaterial / THREE.Points / 外部通信 / '/assets/' 直書きを一切使用しない。
 * - 色・発光マップは SRGBColorSpace、Roughness・Bump マップは NoColorSpace（リニア）で厳密統一。
 */
import * as THREE from 'three';

export interface VrPbrTexturePack {
  readonly pearlPanelMap: THREE.CanvasTexture;
  readonly pearlPanelRoughnessMap: THREE.CanvasTexture;
  readonly pearlPanelBumpMap: THREE.CanvasTexture;
  readonly pearlPanelEmissiveMap: THREE.CanvasTexture;
  readonly cleanFloorMap: THREE.CanvasTexture;
  readonly cleanFloorRoughnessMap: THREE.CanvasTexture;
  readonly cleanFloorBumpMap: THREE.CanvasTexture;
  readonly cleanFloorEmissiveMap: THREE.CanvasTexture;
  readonly labWallMap: THREE.CanvasTexture;
  readonly labWallRoughnessMap: THREE.CanvasTexture;
  readonly labWallBumpMap: THREE.CanvasTexture;
  readonly labWallEmissiveMap: THREE.CanvasTexture;
  readonly arenaLogoSignMap: THREE.CanvasTexture;
  readonly arenaLogoSignEmissiveMap: THREE.CanvasTexture;
  readonly arenaBigVisionMap: THREE.CanvasTexture;
  readonly arenaBigVisionEmissiveMap: THREE.CanvasTexture;
  readonly holoMonitorMap: THREE.CanvasTexture;
  readonly holoMonitorEmissiveMap: THREE.CanvasTexture;
  readonly cityPromoBoardMap: THREE.CanvasTexture;
  readonly cityPromoBoardEmissiveMap: THREE.CanvasTexture;
  readonly deckTileMap: THREE.CanvasTexture;
  readonly deckTileRoughnessMap: THREE.CanvasTexture;
  readonly deckTileBumpMap: THREE.CanvasTexture;
  readonly softGlowMap: THREE.CanvasTexture;
  readonly rooftopHoloLogoMap: THREE.CanvasTexture;
  readonly kacchoHoloFaceMap: THREE.CanvasTexture;
  readonly conciergePlateMap: THREE.CanvasTexture;
  readonly conciergeWelcomeMap: THREE.CanvasTexture;
  readonly holoAnalysisMap: THREE.CanvasTexture;
  readonly dispatchGateMap: THREE.CanvasTexture;
  readonly dispatchGateEmissiveMap: THREE.CanvasTexture;
  readonly floorHatchMap: THREE.CanvasTexture;
  readonly floorHatchBumpMap: THREE.CanvasTexture;
}

let cachedPack: VrPbrTexturePack | null = null;
let cachedAnisotropy = 1;

function clampAnisotropy(maxAnisotropy?: number): number {
  if (typeof maxAnisotropy !== 'number' || !Number.isFinite(maxAnisotropy)) {
    return 4;
  }
  return Math.max(1, Math.min(8, Math.round(maxAnisotropy)));
}

function hash2D(x: number, y: number, seed: number): number {
  let n =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return n / 4294967295;
}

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

function finalizeTexture(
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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawHexagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const px = cx + Math.cos(a) * radius;
    const py = cy + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// ===========================================================================
// a) パールホワイト曲面パネル (512x512)
// ===========================================================================
function createPearlPanelSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const col = createCanvas2D(size, size);
  const rough = createCanvas2D(size, size);
  const bump = createCanvas2D(size, size);
  const em = createCanvas2D(size, size);

  if (col.ctx && rough.ctx && bump.ctx && em.ctx) {
    const c = col.ctx;
    const r = rough.ctx;
    const b = bump.ctx;
    const e = em.ctx;

    // ベース: 明るい光沢パールホワイト曲面パネルグラデーション
    const baseGrad = c.createLinearGradient(0, 0, size, size);
    baseGrad.addColorStop(0, '#f4f8fd');
    baseGrad.addColorStop(0.35, '#ffffff');
    baseGrad.addColorStop(0.68, '#ebf2fa');
    baseGrad.addColorStop(1, '#f4f9ff');
    c.fillStyle = baseGrad;
    c.fillRect(0, 0, size, size);

    // Roughness ベース: 乗算後の実効ラフネスが 0.30〜0.40 になるよう 0.80〜0.92 (204〜235) に校正
    r.fillStyle = 'rgb(214, 214, 214)';
    r.fillRect(0, 0, size, size);

    // Bump ベース: フラット中立
    b.fillStyle = 'rgb(138, 138, 138)';
    b.fillRect(0, 0, size, size);

    // Emissive ベース: 完全黒
    e.fillStyle = '#000000';
    e.fillRect(0, 0, size, size);

    // 微細ブラッシュドヘアライン（横方向）
    for (let y = 0; y < size; y += 2) {
      const h = hash2D(y, 17, 101);
      const alpha = 0.02 + h * 0.028;
      c.fillStyle = h > 0.5 ? `rgba(255,255,255,${alpha.toFixed(3)})` : `rgba(170,190,212,${alpha.toFixed(3)})`;
      c.fillRect(0, y, size, 1);

      const rv = Math.round(198 + h * 34); // 0.78..0.91
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(0, y, size, 2);

      const bv = Math.round(132 + (h - 0.5) * 14);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(0, y, size, 1);
    }

    // パネル区画ごとの微細トーン差（段違い建築コンポジット）
    const hSeams = [0, 128, 256, 384, 512];
    const rowSplits = [
      [0, 256, 512],
      [0, 160, 384, 512],
      [0, 224, 448, 512],
      [0, 128, 352, 512],
    ];

    for (let row = 0; row < 4; row += 1) {
      const y0 = hSeams[row];
      const y1 = hSeams[row + 1];
      const splits = rowSplits[row];
      for (let i = 0; i < splits.length - 1; i += 1) {
        const x0 = splits[i];
        const x1 = splits[i + 1];
        const tone = hash2D(i, row, 307);
        const shade = Math.round(234 + tone * 18);
        c.fillStyle = `rgba(${shade - 6}, ${shade}, ${Math.min(255, shade + 8)}, 0.34)`;
        c.fillRect(x0 + 3, y0 + 3, x1 - x0 - 6, y1 - y0 - 6);

        // 上端ハイライトベベル
        c.fillStyle = 'rgba(255,255,255,0.65)';
        c.fillRect(x0 + 3, y0 + 3, x1 - x0 - 6, 2);
        b.fillStyle = 'rgb(184,184,184)';
        b.fillRect(x0 + 3, y0 + 3, x1 - x0 - 6, 2);

        // 下端シャドウベベル
        c.fillStyle = 'rgba(130,152,178,0.45)';
        c.fillRect(x0 + 3, y1 - 5, x1 - x0 - 6, 2);
        b.fillStyle = 'rgb(96,96,96)';
        b.fillRect(x0 + 3, y1 - 5, x1 - x0 - 6, 2);

        // 各パネル四隅のフラッシュ微細リベット
        const corners = [
          [x0 + 12, y0 + 12],
          [x1 - 12, y0 + 12],
          [x0 + 12, y1 - 12],
          [x1 - 12, y1 - 12],
        ];
        for (let k = 0; k < corners.length; k += 1) {
          const [rx, ry] = corners[k];
          c.fillStyle = 'rgba(148, 168, 188, 0.55)';
          c.beginPath();
          c.arc(rx, ry, 2.2, 0, Math.PI * 2);
          c.fill();
          b.fillStyle = 'rgb(76,76,76)';
          b.beginPath();
          b.arc(rx, ry, 2.2, 0, Math.PI * 2);
          b.fill();
        }
      }
    }

    // 精密パネル目地ライン（横・縦）
    c.fillStyle = '#9db1c7';
    r.fillStyle = 'rgb(142,142,142)'; // 目地はややマット (0.56)
    b.fillStyle = 'rgb(34,34,34)';
    for (let row = 0; row < 4; row += 1) {
      const y = hSeams[row];
      c.fillRect(0, y, size, 3);
      r.fillRect(0, y, size, 3);
      b.fillRect(0, y, size, 3);

      const splits = rowSplits[row];
      for (let i = 1; i < splits.length - 1; i += 1) {
        const x = splits[i];
        c.fillRect(x - 1, y, 3, 128);
        r.fillRect(x - 1, y, 3, 128);
        b.fillRect(x - 1, y, 3, 128);
      }
    }

    // 微発光シアンアクセントスリット（洗練された極細ライン）
    const cyanStrips = [
      { x: 24, y: 127, w: 180, h: 3 },
      { x: 296, y: 127, w: 140, h: 3 },
      { x: 64, y: 383, w: 220, h: 3 },
      { x: 368, y: 383, w: 108, h: 3 },
    ];
    for (let i = 0; i < cyanStrips.length; i += 1) {
      const s = cyanStrips[i];
      c.fillStyle = '#5eeeff';
      c.fillRect(s.x, s.y, s.w, s.h);
      r.fillStyle = 'rgb(52,52,52)';
      r.fillRect(s.x, s.y, s.w, s.h);

      e.fillStyle = '#18dcff';
      e.fillRect(s.x, s.y, s.w, s.h);
      e.fillStyle = '#a8f8ff';
      e.fillRect(s.x + 8, s.y + 1, Math.max(4, s.w - 16), 1);
    }

    // 控えめな建築コードステンシル
    c.fillStyle = 'rgba(105, 132, 162, 0.42)';
    c.font = 'bold 11px monospace';
    c.fillText('ZF // AERO-SHELL 01', 18, 28);
    c.fillText('SEC-B4', 392, 284);
  }

  return {
    map: finalizeTexture(col.canvas, true, true, anisotropy),
    roughnessMap: finalizeTexture(rough.canvas, false, true, anisotropy),
    bumpMap: finalizeTexture(bump.canvas, false, true, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, true, anisotropy),
  };
}

// ===========================================================================
// b) SFクリーン床パネル (512x512)
// ===========================================================================
function createCleanFloorSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const col = createCanvas2D(size, size);
  const rough = createCanvas2D(size, size);
  const bump = createCanvas2D(size, size);
  const em = createCanvas2D(size, size);

  if (col.ctx && rough.ctx && bump.ctx && em.ctx) {
    const c = col.ctx;
    const r = rough.ctx;
    const b = bump.ctx;
    const e = em.ctx;

    // 光沢白グレークリーンタイルベース
    c.fillStyle = '#eef4fa';
    c.fillRect(0, 0, size, size);

    // タイル面は乗算後に 0.28〜0.36 の上品な光沢となるよう 0.74〜0.86 に校正
    r.fillStyle = 'rgb(198, 198, 198)';
    r.fillRect(0, 0, size, size);

    b.fillStyle = 'rgb(144, 144, 144)';
    b.fillRect(0, 0, size, size);

    e.fillStyle = '#000000';
    e.fillRect(0, 0, size, size);

    // 4x4 モジュラータイル分割
    const cell = 128;
    for (let gy = 0; gy < 4; gy += 1) {
      for (let gx = 0; gx < 4; gx += 1) {
        const x0 = gx * cell;
        const y0 = gy * cell;
        const h = hash2D(gx, gy, 509);
        const lum = Math.round(234 + h * 15);
        c.fillStyle = `rgb(${lum - 5}, ${lum + 1}, ${Math.min(255, lum + 8)})`;
        c.fillRect(x0 + 4, y0 + 4, cell - 8, cell - 8);

        // 内側の微細反射グラデーション
        const tg = c.createLinearGradient(x0, y0, x0 + cell, y0 + cell);
        tg.addColorStop(0, 'rgba(255,255,255,0.32)');
        tg.addColorStop(1, 'rgba(170,194,218,0.12)');
        c.fillStyle = tg;
        c.fillRect(x0 + 4, y0 + 4, cell - 8, cell - 8);

        const rv = Math.round(182 + h * 36); // 0.71..0.85
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(x0 + 4, y0 + 4, cell - 8, cell - 8);

        // 内枠の極細ディテールライン
        c.strokeStyle = 'rgba(148, 174, 200, 0.35)';
        c.lineWidth = 1;
        c.strokeRect(x0 + 12.5, y0 + 12.5, cell - 25, cell - 25);
      }
    }

    // マット目地（グレー・高ラフネス 0.78）
    c.fillStyle = '#90a6bc';
    r.fillStyle = 'rgb(198, 198, 198)';
    b.fillStyle = 'rgb(36, 36, 36)';
    for (let i = 0; i <= 4; i += 1) {
      const p = i * cell;
      if (p < size) {
        c.fillRect(0, p, size, 4);
        c.fillRect(p, 0, 4, size);
        r.fillRect(0, p, size, 4);
        r.fillRect(p, 0, 4, size);
        b.fillRect(0, p, size, 4);
        b.fillRect(p, 0, 4, size);
      }
    }

    // 主要グリッドの発光シアン導線（大ブロック境界 256px 周期）
    const glowCoords = [2, 258];
    for (let i = 0; i < glowCoords.length; i += 1) {
      const g = glowCoords[i];
      c.fillStyle = '#38e8ff';
      c.fillRect(0, g, size, 2);
      c.fillRect(g, 0, 2, size);

      e.fillStyle = '#00d8ff';
      e.fillRect(0, g - 1, size, 4);
      e.fillRect(g - 1, 0, 4, size);
      e.fillStyle = '#b4faff';
      e.fillRect(0, g, size, 2);
      e.fillRect(g, 0, 2, size);
    }

    // 交差ノードの光点ダイヤ
    for (let iy = 0; iy < glowCoords.length; iy += 1) {
      for (let ix = 0; ix < glowCoords.length; ix += 1) {
        const cx = glowCoords[ix] + 1;
        const cy = glowCoords[iy] + 1;
        c.fillStyle = '#a8f8ff';
        c.beginPath();
        c.arc(cx, cy, 6, 0, Math.PI * 2);
        c.fill();

        e.fillStyle = '#7ef6ff';
        e.beginPath();
        e.arc(cx, cy, 7, 0, Math.PI * 2);
        e.fill();
      }
    }

    // 安全マーキング帯（爽やかなシアン・スカイブルー斜線）
    c.save();
    c.beginPath();
    c.rect(14, 488, 228, 12);
    c.clip();
    c.fillStyle = 'rgba(14, 165, 233, 0.25)';
    c.fillRect(14, 488, 228, 12);
    c.strokeStyle = 'rgba(2, 132, 199, 0.52)';
    c.lineWidth = 4;
    for (let x = 0; x < 260; x += 16) {
      c.beginPath();
      c.moveTo(x, 502);
      c.lineTo(x + 12, 486);
      c.stroke();
    }
    c.restore();

    // クリーン識別記号
    c.fillStyle = 'rgba(71, 108, 145, 0.45)';
    c.font = 'bold 11px monospace';
    c.fillText('CLEAN-GRID // ZF-00', 274, 498);
  }

  return {
    map: finalizeTexture(col.canvas, true, true, anisotropy),
    roughnessMap: finalizeTexture(rough.canvas, false, true, anisotropy),
    bumpMap: finalizeTexture(bump.canvas, false, true, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, true, anisotropy),
  };
}

// ===========================================================================
// c) SF研究所ウォールパネル (512x512)
// ===========================================================================
function createLabWallSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const col = createCanvas2D(size, size);
  const rough = createCanvas2D(size, size);
  const bump = createCanvas2D(size, size);
  const em = createCanvas2D(size, size);

  if (col.ctx && rough.ctx && bump.ctx && em.ctx) {
    const c = col.ctx;
    const r = rough.ctx;
    const b = bump.ctx;
    const e = em.ctx;

    // ベース: 明るくクリーンな研究所パールホワイト外壁
    const bg = c.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, '#eaf1f8');
    bg.addColorStop(0.5, '#f6faff');
    bg.addColorStop(1, '#dfe9f4');
    c.fillStyle = bg;
    c.fillRect(0, 0, size, size);

    r.fillStyle = 'rgb(208, 208, 208)'; // 乗算後に約 0.36..0.44 のサテン壁面へ校正
    r.fillRect(0, 0, size, size);

    b.fillStyle = 'rgb(140, 140, 140)';
    b.fillRect(0, 0, size, size);

    e.fillStyle = '#000000';
    e.fillRect(0, 0, size, size);

    // 上部＆下部の建築リブ溝バンド
    const ribBands = [
      { y: 20, h: 64 },
      { y: 424, h: 68 },
    ];
    for (let bi = 0; bi < ribBands.length; bi += 1) {
      const band = ribBands[bi];
      c.fillStyle = '#c4d3e3';
      c.fillRect(0, band.y, size, band.h);
      for (let ry = band.y + 4; ry < band.y + band.h; ry += 10) {
        c.fillStyle = '#eef5fc';
        c.fillRect(0, ry, size, 4);
        c.fillStyle = '#8fa4ba';
        c.fillRect(0, ry + 4, size, 3);

        b.fillStyle = 'rgb(196, 196, 196)';
        b.fillRect(0, ry, size, 4);
        b.fillStyle = 'rgb(44, 44, 44)';
        b.fillRect(0, ry + 4, size, 3);

        r.fillStyle = 'rgb(88, 88, 88)';
        r.fillRect(0, ry, size, 4);
        r.fillStyle = 'rgb(156, 156, 156)';
        r.fillRect(0, ry + 4, size, 3);
      }
    }

    // 中央ダークチタンユーティリティチャンネル帯
    c.fillStyle = '#253549';
    c.fillRect(0, 224, size, 64);
    r.fillStyle = 'rgb(148, 148, 148)';
    r.fillRect(0, 224, size, 64);
    b.fillStyle = 'rgb(52, 52, 52)';
    b.fillRect(0, 224, size, 64);

    // チャンネル内の換気ルーバー＆モジュール分割
    for (let x = 24; x < size; x += 128) {
      c.fillStyle = '#182434';
      c.fillRect(x, 236, 76, 40);
      b.fillStyle = 'rgb(28, 28, 28)';
      b.fillRect(x, 236, 76, 40);

      for (let lx = x + 6; lx < x + 70; lx += 8) {
        c.fillStyle = '#3b516b';
        c.fillRect(lx, 240, 3, 32);
        b.fillStyle = 'rgb(120, 120, 120)';
        b.fillRect(lx, 240, 3, 32);
      }
    }

    // 縦の精密パネル境界線
    c.fillStyle = '#8ba0b7';
    b.fillStyle = 'rgb(36, 36, 36)';
    for (let x = 0; x < size; x += 128) {
      c.fillRect(x, 0, 3, size);
      b.fillRect(x, 0, 3, size);
    }

    // 発光シアン導線（上下メイン光ファイバーライン＋分岐セグメント）
    const conduitYs = [108, 220, 290, 404];
    for (let i = 0; i < conduitYs.length; i += 1) {
      const cy = conduitYs[i];
      const thickness = i === 1 || i === 2 ? 4 : 3;
      c.fillStyle = '#3ef0ff';
      c.fillRect(0, cy, size, thickness);
      r.fillStyle = 'rgb(48, 48, 48)';
      r.fillRect(0, cy, size, thickness);

      e.fillStyle = '#00ddff';
      e.fillRect(0, cy - 1, size, thickness + 2);
      e.fillStyle = '#c4fbff';
      e.fillRect(0, cy + 1, size, Math.max(1, thickness - 2));
    }

    // 診断用シアン・ブルー LED インジケーターバー
    for (let i = 0; i < 4; i += 1) {
      const bx = i * 128 + 18;
      for (let seg = 0; seg < 4; seg += 1) {
        const sx = bx + seg * 16;
        const isBlue = seg === 3;
        c.fillStyle = isBlue ? '#3b82f6' : '#22eaff';
        c.fillRect(sx, 148, 10, 6);
        e.fillStyle = isBlue ? '#2563eb' : '#00e5ff';
        e.fillRect(sx, 148, 10, 6);
      }
      c.fillStyle = 'rgba(72, 100, 130, 0.55)';
      c.font = 'bold 12px monospace';
      c.fillText(`LAB-0${i + 1}`, bx, 178);
    }
  }

  return {
    map: finalizeTexture(col.canvas, true, true, anisotropy),
    roughnessMap: finalizeTexture(rough.canvas, false, true, anisotropy),
    bumpMap: finalizeTexture(bump.canvas, false, true, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, true, anisotropy),
  };
}

// ===========================================================================
// d-1) 高精細サイバーロゴ看板「ZERO FRONTIER ARENA」 (1024x512)
// ===========================================================================
function createArenaLogoSignSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;
  const col = createCanvas2D(w, h);
  const em = createCanvas2D(w, h);

  const drawSign = (ctx: CanvasRenderingContext2D, isEmissive: boolean): void => {
    if (isEmissive) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
    } else {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#040e21');
      bg.addColorStop(0.5, '#092246');
      bg.addColorStop(1, '#041024');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 背景の微細サイバーハニカム格子
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.08)';
      ctx.lineWidth = 1.5;
      for (let gy = 24; gy < h; gy += 48) {
        for (let gx = 24; gx < w; gx += 56) {
          drawHexagon(ctx, gx + ((gy / 48) % 2) * 28, gy, 22);
          ctx.stroke();
        }
      }
    }

    // 放射シアン光輪オーラ
    const aura = ctx.createRadialGradient(220, 256, 18, 220, 256, 220);
    aura.addColorStop(0, isEmissive ? 'rgba(0, 228, 255, 0.42)' : 'rgba(56, 238, 255, 0.38)');
    aura.addColorStop(0.55, isEmissive ? 'rgba(37, 99, 235, 0.16)' : 'rgba(37, 99, 235, 0.18)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);

    // 外周ネオンフレーム＆コーナーブラケット
    ctx.strokeStyle = isEmissive ? '#00d8ff' : '#38e8ff';
    ctx.lineWidth = 6;
    drawRoundedRectPath(ctx, 18, 18, w - 36, h - 36, 26);
    ctx.stroke();

    ctx.strokeStyle = isEmissive ? '#2563eb' : 'rgba(96, 165, 250, 0.65)';
    ctx.lineWidth = 2.5;
    drawRoundedRectPath(ctx, 32, 32, w - 64, h - 64, 18);
    ctx.stroke();

    // 左側サイバーエンブレム（多層六角形＋軌道リング＋コアダイヤ）
    const ex = 192;
    const ey = 256;
    ctx.save();
    ctx.strokeStyle = '#38efff';
    ctx.lineWidth = 7;
    drawHexagon(ctx, ex, ey, 118);
    ctx.stroke();

    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 134, 48, -0.35, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#a5f8ff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 134, 48, 0.35, 0, Math.PI * 2);
    ctx.stroke();

    // 中央発光コア
    ctx.fillStyle = '#e0fcff';
    ctx.beginPath();
    ctx.moveTo(ex, ey - 54);
    ctx.lineTo(ex + 42, ey);
    ctx.lineTo(ex, ey + 54);
    ctx.lineTo(ex - 42, ey);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#00d8ff';
    ctx.beginPath();
    ctx.arc(ex, ey, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // メインタイトル「ZERO FRONTIER」
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const titleGrad = ctx.createLinearGradient(350, 120, 960, 250);
    titleGrad.addColorStop(0, '#ffffff');
    titleGrad.addColorStop(0.55, '#a8f6ff');
    titleGrad.addColorStop(1, '#38e2ff');

    ctx.save();
    ctx.shadowColor = '#00d8ff';
    ctx.shadowBlur = isEmissive ? 22 : 16;
    ctx.fillStyle = titleGrad;
    ctx.font = '900 78px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('ZERO FRONTIER', 352, 186);
    ctx.restore();

    // サブバー「ARENA」バッジ＋英語副題
    drawRoundedRectPath(ctx, 354, 248, 198, 56, 12);
    ctx.fillStyle = isEmissive ? '#00c4f0' : '#0ea5e9';
    ctx.fill();

    ctx.fillStyle = '#041226';
    ctx.font = '900 34px "Segoe UI", Arial, sans-serif';
    ctx.fillText('ARENA', 392, 278);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '700 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText('TAKESHIBA BAYSIDE VR DOME', 572, 278);

    // 水平発光セパレータ
    const lineGrad = ctx.createLinearGradient(354, 0, 964, 0);
    lineGrad.addColorStop(0, '#38efff');
    lineGrad.addColorStop(0.75, '#3b82f6');
    lineGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
    ctx.fillStyle = lineGrad;
    ctx.fillRect(354, 326, 610, 4);

    // 日本語サブコピー
    ctx.fillStyle = '#f0f9ff';
    ctx.font = '700 30px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('次世代フルダイブVR体験アリーナ・入場無料', 354, 376);

    ctx.fillStyle = '#67e8f9';
    ctx.font = '700 20px monospace';
    ctx.fillText('FULL-DIVE SIMULATOR // OPEN NOW // FAMILY & ACTION', 354, 424);
  };

  if (col.ctx) drawSign(col.ctx, false);
  if (em.ctx) drawSign(em.ctx, true);

  return {
    map: finalizeTexture(col.canvas, true, false, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, false, anisotropy),
  };
}

// ===========================================================================
// d-2) 大型サイバービジョン（人気ランキング・話題ニュース速報） (1024x512)
// ===========================================================================
function createArenaBigVisionSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;
  const col = createCanvas2D(w, h);
  const em = createCanvas2D(w, h);

  const drawVision = (ctx: CanvasRenderingContext2D, isEmissive: boolean): void => {
    ctx.fillStyle = isEmissive ? '#000000' : '#051226';
    ctx.fillRect(0, 0, w, h);

    // 上部ニュース速報バー
    ctx.fillStyle = isEmissive ? '#0c2748' : '#0f2c52';
    ctx.fillRect(0, 0, w, 74);
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(0, 72, w, 3);

    // LIVE NEWS バッジ
    drawRoundedRectPath(ctx, 20, 16, 170, 42, 8);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 22px "Segoe UI", Arial, sans-serif';
    ctx.fillText('LIVE NEWS', 105, 38);

    // 速報テキスト
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 26px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('竹芝ベイサイドで大人気！『ZERO FRONTIER』体験アリーナ大盛況！', 208, 39);

    // 左カード: 人気ランキング (WEEKLY TOP RANKING)
    drawRoundedRectPath(ctx, 24, 96, 548, 344, 16);
    ctx.fillStyle = isEmissive ? 'rgba(6, 26, 52, 0.55)' : 'rgba(11, 34, 66, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#67e8f9';
    ctx.font = '900 22px monospace';
    ctx.fillText('WEEKLY TOP RANKING // VR TEST CHAMBER', 44, 130);

    const rankings = [
      { rank: '01', name: 'SORA-X', score: '9,840 PT', ratio: 0.96, color: '#38f2ff' },
      { rank: '02', name: 'KACCHO-FAN', score: '9,520 PT', ratio: 0.89, color: '#38bdf8' },
      { rank: '03', name: 'BAY-RUNNER', score: '9,180 PT', ratio: 0.82, color: '#60a5fa' },
      { rank: '04', name: 'MIRAI-07', score: '8,910 PT', ratio: 0.76, color: '#818cf8' },
    ];
    for (let i = 0; i < rankings.length; i += 1) {
      const item = rankings[i];
      const ry = 176 + i * 64;

      drawRoundedRectPath(ctx, 44, ry - 20, 50, 38, 8);
      ctx.fillStyle = i === 0 ? '#facc15' : '#0284c7';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = i === 0 ? '#0f172a' : '#ffffff';
      ctx.font = '900 21px monospace';
      ctx.fillText(item.rank, 69, ry);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 23px "Segoe UI", Arial, sans-serif';
      ctx.fillText(item.name, 112, ry - 4);

      ctx.textAlign = 'right';
      ctx.fillStyle = item.color;
      ctx.font = '900 22px monospace';
      ctx.fillText(item.score, 548, ry - 4);

      // プログレスバー背景＆発光バー
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(112, ry + 12, 436, 8);
      ctx.fillStyle = item.color;
      ctx.fillRect(112, ry + 12, Math.round(436 * item.ratio), 8);
    }

    // 右カード: トレンド＆入場案内
    drawRoundedRectPath(ctx, 596, 96, 404, 344, 16);
    ctx.fillStyle = isEmissive ? 'rgba(6, 26, 52, 0.55)' : 'rgba(10, 31, 60, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#93c5fd';
    ctx.font = '900 20px monospace';
    ctx.fillText('TRENDING // DIVE STATUS', 618, 130);

    // 簡易ホログラムコア図解
    const cx = 798;
    const cy = 224;
    ctx.strokeStyle = '#38f2ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#60a5fa';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 78, 26, -0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 78, 26, 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e0faff';
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();

    // ステータス情報
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('ファミリー練習室 0円！', 798, 324);

    ctx.fillStyle = '#67e8f9';
    ctx.font = '700 21px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('正面うけつけ スタッフまで！', 798, 362);

    drawRoundedRectPath(ctx, 646, 386, 304, 38, 19);
    ctx.fillStyle = '#06b6d4';
    ctx.fill();
    ctx.fillStyle = '#041226';
    ctx.font = '900 20px monospace';
    ctx.fillText('SYNC 99.4% // WAIT: 0 MIN', 798, 406);

    // 下部ティッカー帯
    ctx.fillStyle = isEmissive ? '#08203d' : '#0a2547';
    ctx.fillRect(0, 456, w, 56);
    ctx.fillStyle = '#38e8ff';
    ctx.fillRect(0, 456, w, 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 21px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText(
      '>>> ZERO FRONTIER ARENA 好評開催中！ >>> 安全なVR空間で最新システムを体験しよう >>>',
      26,
      486,
    );

    // 微細 LED スキャンライン
    if (!isEmissive) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      for (let sy = 0; sy < h; sy += 4) {
        ctx.fillRect(0, sy, w, 1);
      }
    }
  };

  if (col.ctx) drawVision(col.ctx, false);
  if (em.ctx) drawVision(em.ctx, true);

  return {
    map: finalizeTexture(col.canvas, true, false, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, false, anisotropy),
  };
}

// ===========================================================================
// d-3) 研究所内ホログラムモニター (512x512)
// ===========================================================================
function createHoloMonitorSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const col = createCanvas2D(size, size);
  const em = createCanvas2D(size, size);

  const drawHolo = (ctx: CanvasRenderingContext2D, isEmissive: boolean): void => {
    ctx.fillStyle = isEmissive ? '#000000' : '#031526';
    ctx.fillRect(0, 0, size, size);

    // 微細方眼グリッド
    ctx.strokeStyle = isEmissive ? 'rgba(0, 210, 255, 0.16)' : 'rgba(56, 232, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 32; i < size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // 外枠
    ctx.strokeStyle = '#22eeff';
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, 14, 14, size - 28, size - 28, 16);
    ctx.stroke();

    // ヘッダー
    ctx.fillStyle = '#38efff';
    ctx.font = '900 20px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZERO FRONTIER // DIVE OS v7.1', 34, 46);
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(34, 64, 444, 2);

    // 中央レーダー＆ワイヤーフレームコア
    const cx = 256;
    const cy = 228;
    const radii = [112, 82, 50];
    for (let i = 0; i < radii.length; i += 1) {
      ctx.strokeStyle = i === 0 ? '#22eeff' : 'rgba(96, 165, 250, 0.78)';
      ctx.lineWidth = i === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radii[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    // 八面体ワイヤーフレーム
    ctx.strokeStyle = '#c8fbff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 68);
    ctx.lineTo(cx + 58, cy);
    ctx.lineTo(cx, cy + 68);
    ctx.lineTo(cx - 58, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 58, cy);
    ctx.lineTo(cx + 58, cy);
    ctx.moveTo(cx, cy - 68);
    ctx.lineTo(cx, cy + 68);
    ctx.stroke();

    // 波形グラフ（下部）
    ctx.strokeStyle = '#38f8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 36; x <= 476; x += 8) {
      const t = (x - 36) / 440;
      const y = 382 + Math.sin(t * Math.PI * 8) * 18 * Math.sin(t * Math.PI);
      if (x === 36) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // テレメトリバー
    const labels = ['SYNC 99.8%', 'FIELD OK', 'LINK READY'];
    for (let i = 0; i < labels.length; i += 1) {
      const bx = 36 + i * 150;
      drawRoundedRectPath(ctx, bx, 424, 136, 46, 8);
      ctx.fillStyle = 'rgba(6, 182, 212, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#38e8ff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e0fcff';
      ctx.font = '800 17px monospace';
      ctx.fillText(labels[i], bx + 68, 448);
    }
  };

  if (col.ctx) drawHolo(col.ctx, false);
  if (em.ctx) drawHolo(em.ctx, true);

  return {
    map: finalizeTexture(col.canvas, true, false, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, false, anisotropy),
  };
}

// ===========================================================================
// d-4) 元の街・さくら中央駅前 告知ボード（竹芝アリーナ宣伝） (1024x512)
// ===========================================================================
function createCityPromoBoardSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;
  const col = createCanvas2D(w, h);
  const em = createCanvas2D(w, h);

  const drawPromo = (ctx: CanvasRenderingContext2D, isEmissive: boolean): void => {
    if (isEmissive) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
    } else {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#04142c');
      bg.addColorStop(0.52, '#0a2d5c');
      bg.addColorStop(1, '#041a38');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }

    // 右側ベイサイド・未来ドームの輝きオーラ
    const glow = ctx.createRadialGradient(808, 236, 20, 808, 236, 210);
    glow.addColorStop(0, isEmissive ? 'rgba(0, 232, 255, 0.50)' : 'rgba(56, 240, 255, 0.45)');
    glow.addColorStop(0.6, 'rgba(37, 99, 235, 0.18)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(540, 0, 484, h);

    // 外周サイバー枠
    ctx.strokeStyle = '#38efff';
    ctx.lineWidth = 6;
    drawRoundedRectPath(ctx, 16, 16, w - 32, h - 32, 24);
    ctx.stroke();

    // 上部 NEW OPEN ピルバッジ
    drawRoundedRectPath(ctx, 44, 42, 376, 48, 24);
    ctx.fillStyle = '#06b6d4';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#041226';
    ctx.font = '900 23px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('NEW OPEN // 竹芝ベイサイドエリア', 232, 67);

    // メインタイトル
    ctx.textAlign = 'left';
    ctx.save();
    ctx.shadowColor = '#00d8ff';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 60px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('ZERO FRONTIER', 44, 152);
    ctx.fillStyle = '#67e8f9';
    ctx.font = '900 44px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('VR ARENA', 44, 210);
    ctx.restore();

    // 日本語キャッチコピー
    ctx.fillStyle = '#f0f9ff';
    ctx.font = '800 32px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('いま大話題の 未来VRアリーナ 誕生！', 44, 282);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '700 24px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('光る巨大ホログラムが目印・ファミリー体験 0円！', 44, 330);

    // 右側イラスト: 曲面ドームシルエット＋屋上ホログラムリング＋東京湾ウェーブ
    const dx = 812;
    const dy = 286;
    // 屋上ホログラムリング
    ctx.strokeStyle = '#38f2ff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(dx, dy - 122, 92, 30, -0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(dx, dy - 122, 72, 22, 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e0fcff';
    ctx.beginPath();
    ctx.moveTo(dx, dy - 156);
    ctx.lineTo(dx + 24, dy - 122);
    ctx.lineTo(dx, dy - 88);
    ctx.lineTo(dx - 24, dy - 122);
    ctx.closePath();
    ctx.fill();

    // 流線型ドーム外殻シルエット
    ctx.fillStyle = isEmissive ? '#4cc9f0' : '#eaf4ff';
    ctx.beginPath();
    ctx.moveTo(dx - 138, dy + 24);
    ctx.quadraticCurveTo(dx - 110, dy - 86, dx, dy - 78);
    ctx.quadraticCurveTo(dx + 110, dy - 86, dx + 138, dy + 24);
    ctx.closePath();
    ctx.fill();

    // ドームガラスアーチ＆シアンライン
    ctx.fillStyle = '#0c4a6e';
    ctx.beginPath();
    ctx.moveTo(dx - 88, dy + 24);
    ctx.quadraticCurveTo(dx, dy - 56, dx + 88, dy + 24);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#22eeff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(dx - 138, dy + 24);
    ctx.quadraticCurveTo(dx - 110, dy - 86, dx, dy - 78);
    ctx.quadraticCurveTo(dx + 110, dy - 86, dx + 138, dy + 24);
    ctx.stroke();

    // 波ライン
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = dx - 150; x <= dx + 150; x += 10) {
      const wy = dy + 46 + Math.sin((x - dx) * 0.06) * 5;
      if (x === dx - 150) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    // 下部アクセス案内帯
    drawRoundedRectPath(ctx, 44, 386, 936, 82, 16);
    ctx.fillStyle = isEmissive ? '#0d3663' : '#0e3c70';
    ctx.fill();
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 28px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('さくら中央駅から 電車で「竹芝ベイサイド」へすぐ！  >>>', w * 0.5, 428);
  };

  if (col.ctx) drawPromo(col.ctx, false);
  if (em.ctx) drawPromo(em.ctx, true);

  return {
    map: finalizeTexture(col.canvas, true, false, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, false, anisotropy),
  };
}

// ===========================================================================
// e) フューチャーデッキ石材タイル (512x512) + 光粒子用 softGlowMap (64x64)
// ===========================================================================
function createDeckTileSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const col = createCanvas2D(size, size);
  const rough = createCanvas2D(size, size);
  const bump = createCanvas2D(size, size);

  if (col.ctx && rough.ctx && bump.ctx) {
    const c = col.ctx;
    const r = rough.ctx;
    const b = bump.ctx;

    c.fillStyle = '#ced8e3';
    c.fillRect(0, 0, size, size);

    r.fillStyle = 'rgb(168, 168, 168)'; // 石材ベース 0.66
    r.fillRect(0, 0, size, size);

    b.fillStyle = 'rgb(138, 138, 138)';
    b.fillRect(0, 0, size, size);

    // 馬踏み目地の大判御影石／建築タイル (4行×2列オフセット)
    const rows = 4;
    const rowH = size / rows;
    const colW = 256;

    for (let row = 0; row < rows; row += 1) {
      const y0 = row * rowH;
      const offset = (row % 2) * (colW * 0.5);
      for (let colIdx = -1; colIdx <= 2; colIdx += 1) {
        const x0 = colIdx * colW + offset;
        const h = hash2D(colIdx + 4, row, 823);
        const base = Math.round(196 + h * 24);
        c.fillStyle = `rgb(${base - 4}, ${base + 2}, ${Math.min(255, base + 10)})`;
        c.fillRect(x0 + 3, y0 + 3, colW - 6, rowH - 6);

        // 面取りハイライト
        c.fillStyle = 'rgba(255, 255, 255, 0.24)';
        c.fillRect(x0 + 3, y0 + 3, colW - 6, 2);
        b.fillStyle = 'rgb(172, 172, 172)';
        b.fillRect(x0 + 3, y0 + 3, colW - 6, 2);

        const rv = Math.round(146 + h * 42); // 0.57..0.74
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(x0 + 3, y0 + 3, colW - 6, rowH - 6);
      }
    }

    // 石材微細鉱物粒（決定論的パターン）
    for (let i = 0; i < 2400; i += 1) {
      const px = Math.floor(hash2D(i, 3, 911) * size);
      const py = Math.floor(hash2D(i, 7, 919) * size);
      const tone = hash2D(i, 11, 929);
      const sz = tone > 0.7 ? 2 : 1;
      c.fillStyle =
        tone > 0.5
          ? 'rgba(255, 255, 255, 0.16)'
          : 'rgba(84, 100, 118, 0.16)';
      c.fillRect(px, py, sz, sz);

      const bv = tone > 0.5 ? 156 : 118;
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(px, py, sz, sz);
    }

    // 目地溝
    c.fillStyle = '#6c7c8e';
    r.fillStyle = 'rgb(224, 224, 224)';
    b.fillStyle = 'rgb(40, 40, 40)';
    for (let row = 0; row < rows; row += 1) {
      const y0 = row * rowH;
      c.fillRect(0, y0, size, 3);
      r.fillRect(0, y0, size, 3);
      b.fillRect(0, y0, size, 3);

      const offset = (row % 2) * (colW * 0.5);
      for (let colIdx = 0; colIdx <= 2; colIdx += 1) {
        const vx = (colIdx * colW + offset) % size;
        c.fillRect(vx, y0, 3, rowH);
        r.fillRect(vx, y0, 3, rowH);
        b.fillRect(vx, y0, 3, rowH);
      }
    }
  }

  return {
    map: finalizeTexture(col.canvas, true, true, anisotropy),
    roughnessMap: finalizeTexture(rough.canvas, false, true, anisotropy),
    bumpMap: finalizeTexture(bump.canvas, false, true, anisotropy),
  };
}

function createSoftGlowMap(anisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.24, 'rgba(180, 250, 255, 0.85)');
    grad.addColorStop(0.55, 'rgba(34, 228, 255, 0.34)');
    grad.addColorStop(0.82, 'rgba(14, 165, 233, 0.08)');
    grad.addColorStop(1, 'rgba(0, 140, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return finalizeTexture(canvas, true, false, anisotropy);
}

// ===========================================================================
// f) 屋上空間ホログラムロゴ「ZERO FRONTIER」 (1024x384・昼空 NormalBlending 鮮明視認設計)
// ===========================================================================
function createRooftopHoloLogoMap(anisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 384;
  const { canvas, ctx } = createCanvas2D(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // 昼の青空背景でも白飛びせず文字がクッキリ読める濃紺〜ダークシアン半透明ホロフレーム
    drawRoundedRectPath(ctx, 18, 22, w - 36, h - 44, 28);
    const panelBg = ctx.createLinearGradient(0, 22, 0, h - 22);
    panelBg.addColorStop(0, 'rgba(4, 22, 52, 0.86)');
    panelBg.addColorStop(0.5, 'rgba(7, 40, 82, 0.82)');
    panelBg.addColorStop(1, 'rgba(4, 20, 48, 0.88)');
    ctx.fillStyle = panelBg;
    ctx.fill();

    // 中心のシアンホログラムバックライト（控えめにして文字コントラストを保護）
    const aura = ctx.createRadialGradient(w * 0.5, h * 0.46, 30, w * 0.5, h * 0.46, w * 0.46);
    aura.addColorStop(0, 'rgba(0, 220, 255, 0.24)');
    aura.addColorStop(0.6, 'rgba(14, 130, 235, 0.10)');
    aura.addColorStop(1, 'rgba(0, 20, 60, 0.0)');
    ctx.fillStyle = aura;
    ctx.fill();

    // 外枠ネオンボーダー（鮮やかエレクトリックシアン＋内側ブルーライン）
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 6;
    drawRoundedRectPath(ctx, 18, 22, w - 36, h - 44, 28);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 2.5;
    drawRoundedRectPath(ctx, 32, 34, w - 64, h - 68, 20);
    ctx.stroke();

    // 四隅サイバーコーナーブラケット
    const drawCorner = (cx: number, cy: number, dx: number, dy: number): void => {
      ctx.strokeStyle = '#b8fbff';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx + dx * 52, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * 44);
      ctx.stroke();
    };
    drawCorner(22, 26, 1, 1);
    drawCorner(w - 22, 26, -1, 1);
    drawCorner(22, h - 26, 1, -1);
    drawCorner(w - 22, h - 26, -1, -1);

    // 左右六角形エンブレム装飾
    for (const sx of [96, w - 96]) {
      ctx.fillStyle = 'rgba(0, 212, 255, 0.16)';
      drawHexagon(ctx, sx, h * 0.5, 42);
      ctx.fill();
      ctx.strokeStyle = '#28f0ff';
      ctx.lineWidth = 4;
      drawHexagon(ctx, sx, h * 0.5, 42);
      ctx.stroke();
      ctx.strokeStyle = '#d8fdff';
      ctx.lineWidth = 2.5;
      drawHexagon(ctx, sx, h * 0.5, 24);
      ctx.stroke();
    }

    // ホログラム走査線（文字の下層に薄く配置して視認性維持）
    ctx.fillStyle = 'rgba(56, 238, 255, 0.08)';
    for (let y = 40; y < h - 40; y += 8) {
      ctx.fillRect(36, y, w - 72, 2);
    }

    // メイン空間ホログラムタイトル「ZERO FRONTIER」（濃紺縁取り＋強ドロップシャドウ＋鮮やか白〜シアン文字）
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 88px "Segoe UI", "Helvetica Neue", Arial, sans-serif';

    // 濃紺アウトライン＋ドロップシャドウ
    ctx.shadowColor = 'rgba(2, 10, 28, 0.95)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#03122a';
    ctx.strokeText('ZERO FRONTIER', w * 0.5, 162);

    // 鮮やかな白〜シアン塗り＋シアン発光グロウ
    ctx.shadowColor = '#00d8ff';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 0;
    const textGrad = ctx.createLinearGradient(0, 104, 0, 224);
    textGrad.addColorStop(0, '#ffffff');
    textGrad.addColorStop(0.5, '#d8fbff');
    textGrad.addColorStop(1, '#38efff');
    ctx.fillStyle = textGrad;
    ctx.fillText('ZERO FRONTIER', w * 0.5, 162);

    // サブタイトル帯（濃いネイビーピル＋高コントラスト文字）
    drawRoundedRectPath(ctx, 180, 240, w - 360, 56, 14);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(2, 18, 42, 0.85)';
    ctx.fill();
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#a8f8ff';
    ctx.font = '800 28px "Segoe UI", Arial, sans-serif';
    ctx.fillText('TAKESHIBA FULL-DIVE VR ARENA', w * 0.5, 269);
    ctx.restore();
  }
  return finalizeTexture(canvas, true, false, anisotropy);
}

// ===========================================================================
// g) 屋上カッチョ立体ホログラム用 笑顔バイザーフェイス (256x128・昼空 NormalBlending 鮮明コントラスト)
// ===========================================================================
function createKacchoHoloFaceMap(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const { canvas, ctx } = createCanvas2D(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // 濃いネイビーの曲面バイザー本体（昼空でも顔パーツが埋もれず一目で分かるコントラスト）
    drawRoundedRectPath(ctx, 4, 4, w - 8, h - 8, 28);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, 'rgba(5, 20, 46, 0.96)');
    bg.addColorStop(0.5, 'rgba(9, 34, 72, 0.95)');
    bg.addColorStop(1, 'rgba(4, 16, 38, 0.97)');
    ctx.fillStyle = bg;
    ctx.fill();

    // バイザー外周シアンエッジライン
    ctx.strokeStyle = '#38f0ff';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 微細なホロ走査線
    ctx.fillStyle = 'rgba(56, 232, 255, 0.09)';
    for (let y = 10; y < h - 10; y += 6) {
      ctx.fillRect(10, y, w - 20, 1.5);
    }

    ctx.save();
    ctx.strokeStyle = '#e8feff';
    ctx.fillStyle = '#e8feff';
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // カッチョの嬉しい ^ ^ 笑顔LEDアイ（クッキリ太め）
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(56, 64);
    ctx.quadraticCurveTo(80, 28, 104, 64);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(152, 64);
    ctx.quadraticCurveTo(176, 28, 200, 64);
    ctx.stroke();

    // ほっぺの鮮やかシアン輝点チーク
    ctx.fillStyle = '#38f4ff';
    ctx.shadowBlur = 8;
    for (const cx of [48, 208]) {
      ctx.beginPath();
      ctx.arc(cx - 6, 80, 4, 0, Math.PI * 2);
      ctx.arc(cx, 81.5, 4, 0, Math.PI * 2);
      ctx.arc(cx + 6, 80, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // クッキリ笑顔の口
    ctx.fillStyle = '#b8fbff';
    ctx.beginPath();
    ctx.arc(128, 84, 18, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  return finalizeTexture(canvas, true, false, anisotropy);
}

// ===========================================================================
// h) VR受付コンシェルジュ ホロネームプレート ＆ 接近ウェルカムバナー (512x160)
// ===========================================================================
function createConciergePlateMap(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const { canvas, ctx } = createCanvas2D(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    drawRoundedRectPath(ctx, 10, 12, w - 20, h - 24, 20);
    const bg = ctx.createLinearGradient(0, 12, w, h - 12);
    bg.addColorStop(0, 'rgba(4, 34, 66, 0.82)');
    bg.addColorStop(0.5, 'rgba(8, 56, 98, 0.86)');
    bg.addColorStop(1, 'rgba(4, 34, 66, 0.82)');
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.strokeStyle = '#5cf2ff';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 左端シアンステータスバー
    ctx.fillStyle = '#38f4ff';
    ctx.fillRect(28, 34, 8, h - 68);

    ctx.save();
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 12;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7bf5ff';
    ctx.font = '800 26px "Segoe UI", Arial, monospace';
    ctx.fillText('CONCIERGE // AI GUIDE', 54, 54);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('VRうけつけ', 54, 106);
    ctx.restore();

    // 右側ミニ六角アイコン
    ctx.strokeStyle = '#7bf5ff';
    ctx.lineWidth = 3;
    drawHexagon(ctx, w - 68, h * 0.5, 30);
    ctx.stroke();
    ctx.fillStyle = '#a8fbff';
    ctx.beginPath();
    ctx.arc(w - 68, h * 0.5, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, true, false, anisotropy);
}

function createConciergeWelcomeMap(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const { canvas, ctx } = createCanvas2D(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    drawRoundedRectPath(ctx, 8, 10, w - 16, h - 20, 22);
    const bg = ctx.createLinearGradient(0, 10, w, h - 10);
    bg.addColorStop(0, 'rgba(6, 46, 86, 0.88)');
    bg.addColorStop(0.5, 'rgba(12, 82, 134, 0.92)');
    bg.addColorStop(1, 'rgba(6, 46, 86, 0.88)');
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.strokeStyle = '#8ef8ff';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#8ef8ff';
    ctx.font = '800 22px "Segoe UI", Arial, monospace';
    ctx.fillText('WELCOME TO ZERO FRONTIER ARENA', w * 0.5, 48);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    ctx.fillText('ようこそ ZERO FRONTIER へ！', w * 0.5, 104);
    ctx.restore();
  }
  return finalizeTexture(canvas, true, false, anisotropy);
}

// ===========================================================================
// i) ホログラム解析モニター（波形・機体スキャン・稼働表示） (512x512, AdditiveBlending対応)
// ===========================================================================
function createHoloAnalysisMap(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = createCanvas2D(size, size);
  if (ctx) {
    // AdditiveBlending 用に完全黒ベースで描画
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    // 淡いホログラム背景発光グラデーション
    const bg = ctx.createRadialGradient(256, 256, 24, 256, 256, 265);
    bg.addColorStop(0, 'rgba(0, 218, 255, 0.22)');
    bg.addColorStop(0.6, 'rgba(6, 118, 180, 0.12)');
    bg.addColorStop(1, 'rgba(0, 20, 48, 0.02)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // 微細スキャンライン＆グリッド
    ctx.strokeStyle = 'rgba(42, 232, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 32; i < size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 16);
      ctx.lineTo(i, size - 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(16, i);
      ctx.lineTo(size - 16, i);
      ctx.stroke();
    }

    // 外枠フレーム＆四隅ブラケット
    ctx.strokeStyle = '#36f0ff';
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, 14, 14, size - 28, size - 28, 14);
    ctx.stroke();

    ctx.strokeStyle = '#c8fdff';
    ctx.lineWidth = 6;
    const drawCorner = (x: number, y: number, dx: number, dy: number): void => {
      ctx.beginPath();
      ctx.moveTo(x + dx * 32, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * 32);
      ctx.stroke();
    };
    drawCorner(14, 14, 1, 1);
    drawCorner(size - 14, 14, -1, 1);
    drawCorner(14, size - 14, 1, -1);
    drawCorner(size - 14, size - 14, -1, -1);

    // ヘッダーバー
    ctx.fillStyle = 'rgba(12, 198, 245, 0.24)';
    ctx.fillRect(28, 28, size - 56, 36);
    ctx.fillStyle = '#9ffaff';
    ctx.font = '900 18px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZERO FRONTIER // LAB TELEMETRY', 38, 46);
    ctx.fillStyle = '#38f6ff';
    ctx.fillRect(28, 66, size - 56, 2);

    // 左上: リアルタイム波形解析グラフ
    drawRoundedRectPath(ctx, 28, 82, 224, 152, 10);
    ctx.strokeStyle = 'rgba(56, 238, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#67e8f9';
    ctx.font = '800 13px monospace';
    ctx.fillText('INVERSION WAVEFORM', 40, 100);

    // 2重正弦波
    ctx.strokeStyle = '#42f5ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 38; x <= 240; x += 6) {
      const t = (x - 38) / 202;
      const y = 158 + Math.sin(t * Math.PI * 6) * 28 * Math.sin(t * Math.PI);
      if (x === 38) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(186, 252, 255, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let x = 38; x <= 240; x += 6) {
      const t = (x - 38) / 202;
      const y = 158 + Math.cos(t * Math.PI * 10) * 14 * Math.sin(t * Math.PI);
      if (x === 38) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 左下: スペクトラム周波数バー
    drawRoundedRectPath(ctx, 28, 246, 224, 156, 10);
    ctx.strokeStyle = 'rgba(56, 238, 255, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#67e8f9';
    ctx.font = '800 13px monospace';
    ctx.fillText('POWER GRID SPECTRUM', 40, 264);

    const barHeights = [46, 78, 92, 64, 102, 86, 54, 96, 72, 60];
    for (let i = 0; i < barHeights.length; i += 1) {
      const bx = 40 + i * 20;
      const bh = barHeights[i];
      ctx.fillStyle = i % 3 === 0 ? '#a8fbff' : '#22eaff';
      ctx.fillRect(bx, 388 - bh, 13, bh);
    }

    // 右側: 機体スキャン・ワイヤーフレーム図解
    drawRoundedRectPath(ctx, 264, 82, 220, 320, 10);
    ctx.strokeStyle = 'rgba(56, 238, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#67e8f9';
    ctx.font = '800 13px monospace';
    ctx.fillText('MECH SCAN // UNIT-02', 276, 100);

    const mx = 374;
    const my = 228;
    // ターゲット円リング
    ctx.strokeStyle = 'rgba(56, 238, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mx, my, 82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, 52, 0, Math.PI * 2);
    ctx.stroke();

    // 二足歩行機体ワイヤーフレームシルエット
    ctx.strokeStyle = '#c4fdff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    // 胴体六角形
    ctx.moveTo(mx, my - 56);
    ctx.lineTo(mx + 34, my - 30);
    ctx.lineTo(mx + 28, my + 8);
    ctx.lineTo(mx, my + 20);
    ctx.lineTo(mx - 28, my + 8);
    ctx.lineTo(mx - 34, my - 30);
    ctx.closePath();
    // 脚部ライン
    ctx.moveTo(mx - 20, my + 14);
    ctx.lineTo(mx - 38, my + 56);
    ctx.lineTo(mx - 26, my + 98);
    ctx.moveTo(mx + 20, my + 14);
    ctx.lineTo(mx + 38, my + 56);
    ctx.lineTo(mx + 26, my + 98);
    // 左右ポッド
    ctx.moveTo(mx - 34, my - 22);
    ctx.lineTo(mx - 58, my - 12);
    ctx.lineTo(mx - 54, my + 14);
    ctx.moveTo(mx + 34, my - 22);
    ctx.lineTo(mx + 58, my - 12);
    ctx.lineTo(mx + 54, my + 14);
    ctx.stroke();

    // 機体コア輝点
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx, my - 14, 9, 0, Math.PI * 2);
    ctx.fill();

    // ステータス表示フッター
    const pills = [
      { label: 'GRID: ACTIVE', x: 28, w: 146 },
      { label: 'SYNC: 99.6%', x: 184, w: 144 },
      { label: 'CHAMBER-01', x: 338, w: 146 },
    ];
    for (let i = 0; i < pills.length; i += 1) {
      const p = pills[i];
      drawRoundedRectPath(ctx, p.x, 420, p.w, 56, 10);
      ctx.fillStyle = 'rgba(0, 210, 255, 0.16)';
      ctx.fill();
      ctx.strokeStyle = '#38f2ff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#d4fdff';
      ctx.font = '900 16px monospace';
      ctx.fillText(p.label, p.x + p.w * 0.5, 448);
    }
  }
  return finalizeTexture(canvas, true, false, anisotropy);
}

// ===========================================================================
// j) 敵出撃ゲート・装甲ブラストシャッター (512x512)
// ===========================================================================
function createDispatchGateSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const col = createCanvas2D(size, size);
  const em = createCanvas2D(size, size);

  if (col.ctx && em.ctx) {
    const c = col.ctx;
    const e = em.ctx;

    // ベース: ダークチタン装甲ドア
    const bg = c.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, '#1e2c3e');
    bg.addColorStop(0.5, '#2b3e55');
    bg.addColorStop(1, '#182433');
    c.fillStyle = bg;
    c.fillRect(0, 0, size, size);

    e.fillStyle = '#000000';
    e.fillRect(0, 0, size, size);

    // 水平シャッター装甲リブ
    for (let y = 84; y < size - 44; y += 44) {
      c.fillStyle = '#354b66';
      c.fillRect(16, y, size - 32, 32);
      c.fillStyle = '#141e2c';
      c.fillRect(16, y + 32, size - 32, 12);
      c.fillStyle = 'rgba(186, 230, 253, 0.14)';
      c.fillRect(16, y, size - 32, 3);
    }

    // 中央縦分割ブラストシーム
    c.fillStyle = '#0f172a';
    c.fillRect(size * 0.5 - 6, 76, 12, size - 110);

    // 上部警戒シアン×ダーク斜線帯
    c.save();
    c.beginPath();
    c.rect(16, 16, size - 32, 48);
    c.clip();
    c.fillStyle = '#111d2e';
    c.fillRect(16, 16, size - 32, 48);
    c.strokeStyle = 'rgba(56, 232, 255, 0.42)';
    c.lineWidth = 14;
    for (let x = -40; x < size + 40; x += 36) {
      c.beginPath();
      c.moveTo(x, 68);
      c.lineTo(x + 28, 12);
      c.stroke();
    }
    c.restore();

    // ゲート識別プレート
    drawRoundedRectPath(ctxSafe(c), 120, 22, 272, 36, 8);
    c.fillStyle = '#071627';
    c.fill();
    c.strokeStyle = '#38efff';
    c.lineWidth = 2.5;
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#9ffaff';
    c.font = '900 18px monospace';
    c.fillText('DISPATCH BAY // UNIT LAUNCH', size * 0.5, 40);

    e.textAlign = 'center';
    e.textBaseline = 'middle';
    e.fillStyle = '#22eeff';
    e.font = '900 18px monospace';
    e.fillText('DISPATCH BAY // UNIT LAUNCH', size * 0.5, 40);

    // 左右＆中央シアンエネルギーロック発光スリット
    const slits = [
      { x: 26, y: 86, w: 10, h: size - 126 },
      { x: size - 36, y: 86, w: 10, h: size - 126 },
      { x: size * 0.5 - 3, y: 92, w: 6, h: size - 138 },
    ];
    for (let i = 0; i < slits.length; i += 1) {
      const s = slits[i];
      c.fillStyle = '#42f4ff';
      c.fillRect(s.x, s.y, s.w, s.h);
      e.fillStyle = '#18e6ff';
      e.fillRect(s.x - 1, s.y, s.w + 2, s.h);
      e.fillStyle = '#d4fdff';
      e.fillRect(s.x + 2, s.y, Math.max(2, s.w - 4), s.h);
    }

    // 中央ロック六角コアマーク
    c.strokeStyle = '#38f2ff';
    c.lineWidth = 5;
    drawHexagon(c, size * 0.5, size * 0.54, 48);
    c.stroke();
    e.strokeStyle = '#24eeff';
    e.lineWidth = 5;
    drawHexagon(e, size * 0.5, size * 0.54, 48);
    e.stroke();
  }

  return {
    map: finalizeTexture(col.canvas, true, false, anisotropy),
    emissiveMap: finalizeTexture(em.canvas, true, false, anisotropy),
  };
}

function ctxSafe(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
  return ctx;
}

// ===========================================================================
// k) 円形フロアハッチ (256x256: color / bump)
// ===========================================================================
function createFloorHatchSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const col = createCanvas2D(size, size);
  const bump = createCanvas2D(size, size);

  if (col.ctx && bump.ctx) {
    const c = col.ctx;
    const b = bump.ctx;
    const half = size * 0.5;

    c.fillStyle = '#d7e3ef';
    c.fillRect(0, 0, size, size);
    b.fillStyle = 'rgb(138,138,138)';
    b.fillRect(0, 0, size, size);

    // 外周ダークチタンハッチリング
    c.beginPath();
    c.arc(half, half, 118, 0, Math.PI * 2);
    c.fillStyle = '#5a7088';
    c.fill();
    b.beginPath();
    b.arc(half, half, 118, 0, Math.PI * 2);
    b.fillStyle = 'rgb(76,76,76)';
    b.fill();

    // 内側パール金属プレート
    c.beginPath();
    c.arc(half, half, 102, 0, Math.PI * 2);
    const pg = c.createRadialGradient(half - 20, half - 20, 12, half, half, 102);
    pg.addColorStop(0, '#f3f8fd');
    pg.addColorStop(0.65, '#dce7f3');
    pg.addColorStop(1, '#bcccd9');
    c.fillStyle = pg;
    c.fill();
    b.beginPath();
    b.arc(half, half, 102, 0, Math.PI * 2);
    b.fillStyle = 'rgb(168,168,168)';
    b.fill();

    // 中央分割線＆ハッチ回転溝
    c.strokeStyle = '#6c8299';
    c.lineWidth = 4;
    b.strokeStyle = 'rgb(44,44,44)';
    b.lineWidth = 4;
    for (let i = 0; i < 3; i += 1) {
      const a = (i * Math.PI) / 3;
      const x0 = half + Math.cos(a) * 98;
      const y0 = half + Math.sin(a) * 98;
      const x1 = half - Math.cos(a) * 98;
      const y1 = half - Math.sin(a) * 98;
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
      b.beginPath();
      b.moveTo(x0, y0);
      b.lineTo(x1, y1);
      b.stroke();
    }

    // 中央ハブキャップ
    c.beginPath();
    c.arc(half, half, 34, 0, Math.PI * 2);
    c.fillStyle = '#8fa4ba';
    c.fill();
    c.beginPath();
    c.arc(half, half, 24, 0, Math.PI * 2);
    c.fillStyle = '#e7f1fa';
    c.fill();

    // シアンステータスアーク（3箇所）
    c.strokeStyle = '#24e8ff';
    c.lineWidth = 5;
    for (let i = 0; i < 3; i += 1) {
      const a0 = (i * Math.PI * 2) / 3 + 0.18;
      const a1 = a0 + 0.65;
      c.beginPath();
      c.arc(half, half, 82, a0, a1);
      c.stroke();
    }

    // 外周8点ボルト
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const bx = half + Math.cos(a) * 110;
      const by = half + Math.sin(a) * 110;
      c.fillStyle = '#cbd5e1';
      c.beginPath();
      c.arc(bx, by, 4, 0, Math.PI * 2);
      c.fill();
      b.fillStyle = 'rgb(210,210,210)';
      b.beginPath();
      b.arc(bx, by, 4, 0, Math.PI * 2);
      b.fill();
    }
  }

  return {
    map: finalizeTexture(col.canvas, true, false, anisotropy),
    bumpMap: finalizeTexture(bump.canvas, false, false, anisotropy),
  };
}

/**
 * ZERO FRONTIER 共有プロシージャル PBR テクスチャパックを初回のみ生成して返す。
 */
export function getOrCreateVrPbrTextures(
  maxAnisotropy?: number,
): VrPbrTexturePack {
  const anisotropy = clampAnisotropy(maxAnisotropy);
  if (cachedPack) {
    if (anisotropy > cachedAnisotropy) {
      cachedAnisotropy = anisotropy;
      const allTex: THREE.CanvasTexture[] = [
        cachedPack.pearlPanelMap,
        cachedPack.pearlPanelRoughnessMap,
        cachedPack.pearlPanelBumpMap,
        cachedPack.pearlPanelEmissiveMap,
        cachedPack.cleanFloorMap,
        cachedPack.cleanFloorRoughnessMap,
        cachedPack.cleanFloorBumpMap,
        cachedPack.cleanFloorEmissiveMap,
        cachedPack.labWallMap,
        cachedPack.labWallRoughnessMap,
        cachedPack.labWallBumpMap,
        cachedPack.labWallEmissiveMap,
        cachedPack.arenaLogoSignMap,
        cachedPack.arenaLogoSignEmissiveMap,
        cachedPack.arenaBigVisionMap,
        cachedPack.arenaBigVisionEmissiveMap,
        cachedPack.holoMonitorMap,
        cachedPack.holoMonitorEmissiveMap,
        cachedPack.cityPromoBoardMap,
        cachedPack.cityPromoBoardEmissiveMap,
        cachedPack.deckTileMap,
        cachedPack.deckTileRoughnessMap,
        cachedPack.deckTileBumpMap,
        cachedPack.softGlowMap,
        cachedPack.rooftopHoloLogoMap,
        cachedPack.kacchoHoloFaceMap,
        cachedPack.conciergePlateMap,
        cachedPack.conciergeWelcomeMap,
        cachedPack.holoAnalysisMap,
        cachedPack.dispatchGateMap,
        cachedPack.dispatchGateEmissiveMap,
        cachedPack.floorHatchMap,
        cachedPack.floorHatchBumpMap,
      ];
      for (let i = 0; i < allTex.length; i += 1) {
        allTex[i].anisotropy = anisotropy;
        allTex[i].needsUpdate = true;
      }
    }
    return cachedPack;
  }

  cachedAnisotropy = anisotropy;
  const pearl = createPearlPanelSet(anisotropy);
  const cleanFloor = createCleanFloorSet(anisotropy);
  const labWall = createLabWallSet(anisotropy);
  const logoSign = createArenaLogoSignSet(anisotropy);
  const bigVision = createArenaBigVisionSet(anisotropy);
  const holoMonitor = createHoloMonitorSet(anisotropy);
  const cityPromo = createCityPromoBoardSet(anisotropy);
  const deckTile = createDeckTileSet(anisotropy);
  const softGlowMap = createSoftGlowMap(anisotropy);
  const rooftopHoloLogoMap = createRooftopHoloLogoMap(anisotropy);
  const kacchoHoloFaceMap = createKacchoHoloFaceMap(anisotropy);
  const conciergePlateMap = createConciergePlateMap(anisotropy);
  const conciergeWelcomeMap = createConciergeWelcomeMap(anisotropy);
  const holoAnalysisMap = createHoloAnalysisMap(anisotropy);
  const dispatchGate = createDispatchGateSet(anisotropy);
  const floorHatch = createFloorHatchSet(anisotropy);

  cachedPack = {
    pearlPanelMap: pearl.map,
    pearlPanelRoughnessMap: pearl.roughnessMap,
    pearlPanelBumpMap: pearl.bumpMap,
    pearlPanelEmissiveMap: pearl.emissiveMap,
    cleanFloorMap: cleanFloor.map,
    cleanFloorRoughnessMap: cleanFloor.roughnessMap,
    cleanFloorBumpMap: cleanFloor.bumpMap,
    cleanFloorEmissiveMap: cleanFloor.emissiveMap,
    labWallMap: labWall.map,
    labWallRoughnessMap: labWall.roughnessMap,
    labWallBumpMap: labWall.bumpMap,
    labWallEmissiveMap: labWall.emissiveMap,
    arenaLogoSignMap: logoSign.map,
    arenaLogoSignEmissiveMap: logoSign.emissiveMap,
    arenaBigVisionMap: bigVision.map,
    arenaBigVisionEmissiveMap: bigVision.emissiveMap,
    holoMonitorMap: holoMonitor.map,
    holoMonitorEmissiveMap: holoMonitor.emissiveMap,
    cityPromoBoardMap: cityPromo.map,
    cityPromoBoardEmissiveMap: cityPromo.emissiveMap,
    deckTileMap: deckTile.map,
    deckTileRoughnessMap: deckTile.roughnessMap,
    deckTileBumpMap: deckTile.bumpMap,
    softGlowMap,
    rooftopHoloLogoMap,
    kacchoHoloFaceMap,
    conciergePlateMap,
    conciergeWelcomeMap,
    holoAnalysisMap,
    dispatchGateMap: dispatchGate.map,
    dispatchGateEmissiveMap: dispatchGate.emissiveMap,
    floorHatchMap: floorHatch.map,
    floorHatchBumpMap: floorHatch.bumpMap,
  };

  return cachedPack;
}

/**
 * モジュールキャッシュされた共有 VR PBR テクスチャパックを全破棄する。
 */
export function disposeSharedVrPbrTextures(): void {
  if (!cachedPack) return;
  cachedPack.pearlPanelMap.dispose();
  cachedPack.pearlPanelRoughnessMap.dispose();
  cachedPack.pearlPanelBumpMap.dispose();
  cachedPack.pearlPanelEmissiveMap.dispose();
  cachedPack.cleanFloorMap.dispose();
  cachedPack.cleanFloorRoughnessMap.dispose();
  cachedPack.cleanFloorBumpMap.dispose();
  cachedPack.cleanFloorEmissiveMap.dispose();
  cachedPack.labWallMap.dispose();
  cachedPack.labWallRoughnessMap.dispose();
  cachedPack.labWallBumpMap.dispose();
  cachedPack.labWallEmissiveMap.dispose();
  cachedPack.arenaLogoSignMap.dispose();
  cachedPack.arenaLogoSignEmissiveMap.dispose();
  cachedPack.arenaBigVisionMap.dispose();
  cachedPack.arenaBigVisionEmissiveMap.dispose();
  cachedPack.holoMonitorMap.dispose();
  cachedPack.holoMonitorEmissiveMap.dispose();
  cachedPack.cityPromoBoardMap.dispose();
  cachedPack.cityPromoBoardEmissiveMap.dispose();
  cachedPack.deckTileMap.dispose();
  cachedPack.deckTileRoughnessMap.dispose();
  cachedPack.deckTileBumpMap.dispose();
  cachedPack.softGlowMap.dispose();
  cachedPack.rooftopHoloLogoMap.dispose();
  cachedPack.kacchoHoloFaceMap.dispose();
  cachedPack.conciergePlateMap.dispose();
  cachedPack.conciergeWelcomeMap.dispose();
  cachedPack.holoAnalysisMap.dispose();
  cachedPack.dispatchGateMap.dispose();
  cachedPack.dispatchGateEmissiveMap.dispose();
  cachedPack.floorHatchMap.dispose();
  cachedPack.floorHatchBumpMap.dispose();
  cachedPack = null;
  cachedAnisotropy = 1;
}
