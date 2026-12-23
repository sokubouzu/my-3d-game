import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import {
  KUROSHIO_FOREST_STONE_SPEC,
  KUROSHIO_FRAGMENT_CATALOG,
  KUROSHIO_OFFSHORE_PLATE_SPEC,
  KUROSHIO_SEALED_BUOYS,
  KUROSHIO_STAND_SPEC,
  KUROSHIO_VAULT_SPEC,
  type KuroshioBuoyId,
  type KuroshioFragmentDef,
  type KuroshioFragmentId,
  type KuroshioStage,
} from '../gameplay/kuroshioMysteryLogic';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr } from './infraGeometry';
import {
  ISLAND_WATER_Y,
  sampleIslandGroundY,
  sampleIslandOceanWaveOffset,
} from './islandAreaConfig';
import type { IslandTextureBundle } from './islandTextures';
import { PlacementRegistry } from './placementHelper';
import type { SharedPbrTexturePack } from './sharedPbrTextures';

export interface IslandKuroshioVisualsHandle {
  readonly group: THREE.Group;
  readonly setNightFactor: (factor: number) => void;
  readonly syncMysteryState: (
    stage: KuroshioStage,
    foundFragments: readonly KuroshioFragmentId[],
    clearedBuoyIds?: readonly string[],
    hideAct4BuoysForChallenge?: boolean,
  ) => void;
  readonly triggerBuoyClearFlash: (buoyId: KuroshioBuoyId) => void;
  readonly startUnlockCinematic: () => void;
  readonly isUnlockCinematicActive: () => boolean;
  readonly computeUnlockCinematicCamera: (
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
  ) => boolean;
  readonly update: (dt: number, oceanTimeSec?: number) => void;
  readonly dispose: () => void;
}

const FONT_STACK = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';

function makeSoftGlowTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba: string,
): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0.0, innerRgba);
    g.addColorStop(0.45, midRgba);
    g.addColorStop(1.0, outerRgba);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 序章展示スタンド用：古い新聞切り抜き＆黒潮号の海図パネル（512x512） */
function createPrologueBoardTexture(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    // 温かみのあるアンティーク紙・木額縁
    ctx.fillStyle = '#3b2819';
    ctx.fillRect(0, 0, size, size);
    const bg = ctx.createLinearGradient(0, 24, 0, size - 24);
    bg.addColorStop(0, '#f3e5c3');
    bg.addColorStop(0.55, '#ead4a4');
    bg.addColorStop(1, '#d9be86');
    ctx.fillStyle = bg;
    ctx.fillRect(20, 20, size - 40, size - 40);

    // 紙の経年シミ
    ctx.fillStyle = 'rgba(130, 88, 38, 0.12)';
    ctx.beginPath();
    ctx.arc(110, 410, 95, 0, Math.PI * 2);
    ctx.arc(430, 120, 75, 0, Math.PI * 2);
    ctx.fill();

    // 上部見出し帯
    ctx.fillStyle = '#2c1e12';
    ctx.fillRect(36, 36, size - 72, 68);
    ctx.strokeStyle = '#d4a448';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, size - 84, 56);
    ctx.fillStyle = '#fef3c7';
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('150ねんまえ の きろく', size / 2, 79);

    // 左：古い新聞切り抜き風
    ctx.fillStyle = '#f8f0d8';
    ctx.fillRect(42, 124, 210, 286);
    ctx.strokeStyle = '#6b4f26';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 124, 210, 286);
    ctx.fillStyle = '#5b1e16';
    ctx.font = `900 18px ${FONT_STACK}`;
    ctx.fillText('めいじ の しんぶん', 147, 156);
    ctx.fillStyle = '#2a1c12';
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText('くろしおごう', 147, 190);
    ctx.font = `700 17px ${FONT_STACK}`;
    ctx.fillText('あらし の よる に', 147, 218);
    ctx.fillText('すがた を けす', 147, 242);

    // 帆船シルエット
    ctx.strokeStyle = '#3b2819';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(82, 315);
    ctx.lineTo(212, 315);
    ctx.lineTo(192, 342);
    ctx.lineTo(100, 342);
    ctx.closePath();
    ctx.fillStyle = '#473020';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(147, 260);
    ctx.lineTo(147, 315);
    ctx.moveTo(118, 274);
    ctx.lineTo(118, 315);
    ctx.stroke();
    ctx.fillStyle = '#efe2c0';
    ctx.beginPath();
    ctx.moveTo(147, 264);
    ctx.lineTo(186, 294);
    ctx.lineTo(147, 304);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 波
    ctx.strokeStyle = '#3b5c73';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 2; i += 1) {
      ctx.beginPath();
      const wy = 356 + i * 16;
      ctx.moveTo(72, wy);
      ctx.quadraticCurveTo(110, wy - 10, 147, wy);
      ctx.quadraticCurveTo(184, wy + 10, 222, wy);
      ctx.stroke();
    }
    ctx.fillStyle = '#4a3520';
    ctx.font = `700 13px ${FONT_STACK}`;
    ctx.fillText('ほんとう に かいぞく？', 147, 396);

    // 右：しおかぜじま海図パネル
    ctx.fillStyle = '#cddbe0';
    ctx.fillRect(268, 124, 202, 286);
    ctx.strokeStyle = '#5c4322';
    ctx.lineWidth = 3;
    ctx.strokeRect(268, 124, 202, 286);

    // 島シルエット
    ctx.fillStyle = '#d8be89';
    ctx.strokeStyle = '#6b4f26';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(369, 268, 62, 58, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 航路破線
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = '#8a2b20';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(286, 376);
    ctx.quadraticCurveTo(318, 336, 326, 294);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4つの紋章マーク（位置示唆）
    const markers: ReadonlyArray<readonly [number, number, string]> = [
      [330, 252, '嵐'],
      [368, 220, '灯'],
      [414, 266, '？'],
      [350, 304, '⚓'],
    ];
    ctx.font = `800 16px ${FONT_STACK}`;
    for (let i = 0; i < markers.length; i += 1) {
      const [mx, my, ch] = markers[i];
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(mx, my, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.fillText(ch, mx, my + 6);
    }

    // 方位図（右上）
    ctx.save();
    ctx.translate(432, 162);
    ctx.strokeStyle = '#3b2819';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, 22);
    ctx.lineTo(-5, 0);
    ctx.closePath();
    ctx.fillStyle = '#8a2b20';
    ctx.fill();
    ctx.fillStyle = '#2c1e12';
    ctx.font = `800 11px ${FONT_STACK}`;
    ctx.fillText('N', 0, -25);
    ctx.restore();

    ctx.fillStyle = '#2c1e12';
    ctx.font = `800 15px ${FONT_STACK}`;
    ctx.fillText('しおかぜじま ふるい かいず', 369, 398);

    // 下部案内リボン
    ctx.fillStyle = '#6b4f26';
    ctx.fillRect(42, 428, size - 84, 42);
    ctx.fillStyle = '#fef3c7';
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.fillText('しらべて ぼうけん を はじめよう', size / 2, 456);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/** 封印石碑：古代の鉄扉テクスチャ（512x512） */
function createVaultIronDoorTexture(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2b323b';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 6) {
      const shade = 36 + ((x * 13) % 18);
      ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 14})`;
      ctx.fillRect(x, 0, 6, size);
    }
    const bandYs = [62, 240, 424];
    for (let i = 0; i < bandYs.length; i += 1) {
      const by = bandYs[i];
      ctx.fillStyle = '#1f252d';
      ctx.fillRect(0, by, size, 32);
      ctx.strokeStyle = '#5c4b32';
      ctx.lineWidth = 3;
      ctx.strokeRect(0, by, size, 32);
      for (let rx = 32; rx < size; rx += 64) {
        ctx.fillStyle = '#9a7a48';
        ctx.beginPath();
        ctx.arc(rx, by + 16, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = '#b48a3e';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(size * 0.5, 256, 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/** PHASE 6-ISLAND3c: クリア後の記念ボード『祝！黒潮号の秘宝 発見記念＆号外掲示』（512x512） */
function createCelebrationBoardTexture(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f294a';
    ctx.fillRect(0, 0, size, size);
    const bg = ctx.createLinearGradient(0, 18, 0, size - 18);
    bg.addColorStop(0, '#fffbeb');
    bg.addColorStop(0.55, '#fef3c7');
    bg.addColorStop(1, '#fde68a');
    ctx.fillStyle = bg;
    ctx.fillRect(18, 18, size - 36, size - 36);

    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, size - 48, size - 48);

    // 上部祝賀リボン
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(36, 36, size - 72, 74);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, size - 84, 62);
    ctx.fillStyle = '#fde68a';
    ctx.font = `900 25px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('🎉 祝！黒潮号の秘宝 発見！', size / 2, 81);

    // ミニ新聞・号外カード
    ctx.fillStyle = '#f8f5ec';
    ctx.fillRect(46, 128, 258, 278);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(46, 128, 258, 278);
    ctx.fillStyle = '#1e293b';
    ctx.font = `900 20px ${FONT_STACK}`;
    ctx.fillText('東京ベイ新聞', 152, 160);
    // 赤丸号外スタンプ
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(266, 154, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.font = `900 13px ${FONT_STACK}`;
    ctx.fillText('号外', 266, 159);
    ctx.fillStyle = '#111827';
    ctx.font = `900 21px ${FONT_STACK}`;
    ctx.fillText('150年の謎', 175, 210);
    ctx.fillText('ついに解明！', 175, 240);
    ctx.fillStyle = '#475569';
    ctx.font = `700 14px ${FONT_STACK}`;
    ctx.fillText('あらし の よる むら を すくった', 175, 286);
    ctx.fillText('「いのち の はこびや」だった！', 175, 312);
    ctx.fillStyle = '#b45309';
    ctx.font = `800 16px ${FONT_STACK}`;
    ctx.fillText('報奨金 ¥40,000 贈呈', 175, 362);

    // 右：蒼海の羅針盤エンブレム
    ctx.fillStyle = '#0c4a6e';
    ctx.beginPath();
    ctx.arc(392, 266, 76, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(392, 266, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(392, 214);
    ctx.lineTo(405, 266);
    ctx.lineTo(392, 318);
    ctx.lineTo(379, 266);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f294a';
    ctx.font = `800 15px ${FONT_STACK}`;
    ctx.fillText('蒼海の羅針盤', 392, 372);

    // 下部案内
    ctx.fillStyle = '#b45309';
    ctx.fillRect(42, 424, size - 84, 44);
    ctx.fillStyle = '#fffbeb';
    ctx.font = `900 19px ${FONT_STACK}`;
    ctx.fillText('しらべて「しんぶん ごうがい」を よもう！', size / 2, 453);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/** PHASE 6-ISLAND3c: 記念ボード用・金＆蒼ストライプ装飾リボンテクスチャ（128x64） */
function createFestivalRibbonTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const colors = ['#f59e0b', '#0284c7', '#fef08a', '#0ea5e9'];
    for (let x = 0; x < 128; x += 16) {
      ctx.fillStyle = colors[(x / 16) % colors.length];
      ctx.fillRect(x, 0, 16, 64);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(0, 10, 128, 10);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** PHASE 6-ISLAND3c: 『蒼海の羅針盤』文字盤テクスチャ（256x256 diffuse + emissive） */
function createCompassDialTextures(
  aniso: number,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 256;
  const cM = document.createElement('canvas');
  cM.width = size;
  cM.height = size;
  const ctxM = cM.getContext('2d');

  const cE = document.createElement('canvas');
  cE.width = size;
  cE.height = size;
  const ctxE = cE.getContext('2d');

  const drawRose = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
    ctx.fillStyle = isEmissive ? '#000000' : '#082f49';
    ctx.fillRect(0, 0, size, size);
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 118);
    if (isEmissive) {
      g.addColorStop(0.0, '#7dd3fc');
      g.addColorStop(0.55, '#0369a1');
      g.addColorStop(1.0, '#000000');
    } else {
      g.addColorStop(0.0, '#0ea5e9');
      g.addColorStop(0.6, '#0369a1');
      g.addColorStop(1.0, '#082f49');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 106, 0, Math.PI * 2);
    ctx.stroke();

    // 8方位コンパスローズ
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2;
      const len = i % 2 === 0 ? 88 : 58;
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(ang);
      ctx.fillStyle = i === 0 ? '#fde047' : i % 2 === 0 ? '#fef3c7' : '#bae6fd';
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(10, 0);
      ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#fef08a';
    ctx.font = `900 22px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 128, 30);
  };

  if (ctxM) drawRose(ctxM, false);
  if (ctxE) drawRose(ctxE, true);

  const map = new THREE.CanvasTexture(cM);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  map.needsUpdate = true;
  const emissiveMap = new THREE.CanvasTexture(cE);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = aniso;
  emissiveMap.needsUpdate = true;
  return { map, emissiveMap };
}

function resolvePublicAssetUrl(relativePath: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string' &&
    import.meta.env.BASE_URL.length > 0
      ? import.meta.env.BASE_URL
      : './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
}

/** 封印石碑：4つの紋章レリーフ個別テクスチャ（256x256 diffuse + emissive） */
function createEmblemReliefTextures(
  frag: KuroshioFragmentDef,
  aniso: number,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 256;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctxM = cMap.getContext('2d');

  const cEm = document.createElement('canvas');
  cEm.width = size;
  cEm.height = size;
  const ctxE = cEm.getContext('2d');

  const glyph =
    frag.id === 'arashi'
      ? '嵐'
      : frag.id === 'todai'
        ? '灯'
        : frag.id === 'shiome'
          ? '潮'
          : '誓';

  if (ctxM) {
    ctxM.fillStyle = '#3c4043';
    ctxM.fillRect(0, 0, size, size);
    ctxM.fillStyle = '#2d3136';
    ctxM.beginPath();
    ctxM.arc(128, 128, 114, 0, Math.PI * 2);
    ctxM.fill();
    ctxM.strokeStyle = '#9f834c';
    ctxM.lineWidth = 14;
    ctxM.stroke();
    ctxM.strokeStyle = '#6f5c35';
    ctxM.lineWidth = 4;
    ctxM.beginPath();
    ctxM.arc(128, 128, 86, 0, Math.PI * 2);
    ctxM.stroke();
    ctxM.fillStyle = '#d1d5db';
    ctxM.font = `900 108px ${FONT_STACK}`;
    ctxM.textAlign = 'center';
    ctxM.textBaseline = 'middle';
    ctxM.fillText(glyph, 128, 134);
  }

  if (ctxE) {
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);
    ctxE.strokeStyle = frag.emblemColor;
    ctxE.lineWidth = 10;
    ctxE.beginPath();
    ctxE.arc(128, 128, 92, 0, Math.PI * 2);
    ctxE.stroke();
    ctxE.fillStyle = frag.emblemColor;
    ctxE.font = `900 108px ${FONT_STACK}`;
    ctxE.textAlign = 'center';
    ctxE.textBaseline = 'middle';
    ctxE.fillText(glyph, 128, 134);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  map.needsUpdate = true;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = aniso;
  emissiveMap.needsUpdate = true;
  return { map, emissiveMap };
}

/** 第1幕：夜の森の隠し石碑（diffuse 苔むした石 + emissive 黒地青白夜光文字） */
function createForestStoneTextures(
  aniso: number,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 512;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctxM = cMap.getContext('2d');

  const cEm = document.createElement('canvas');
  cEm.width = size;
  cEm.height = size;
  const ctxE = cEm.getContext('2d');

  if (ctxM) {
    const grad = ctxM.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#4f5d52');
    grad.addColorStop(0.55, '#595f5b');
    grad.addColorStop(1, '#3b433c');
    ctxM.fillStyle = grad;
    ctxM.fillRect(0, 0, size, size);

    // 苔パッチ＆風化キズ
    for (let i = 0; i < 42; i += 1) {
      const px = ((i * 97) % 470) + 20;
      const py = ((i * 151) % 470) + 20;
      const r = 18 + (i % 4) * 14;
      ctxM.fillStyle =
        i % 3 === 0 ? 'rgba(54, 83, 45, 0.34)' : 'rgba(38, 43, 40, 0.22)';
      ctxM.beginPath();
      ctxM.arc(px, py, r, 0, Math.PI * 2);
      ctxM.fill();
    }

    // 刻み枠（昼はかすかに見えるだけ）
    ctxM.strokeStyle = 'rgba(30, 41, 36, 0.65)';
    ctxM.lineWidth = 8;
    ctxM.strokeRect(46, 42, size - 92, size - 84);

    // 嵐紋章と薄い刻印文字
    ctxM.strokeStyle = 'rgba(30, 41, 36, 0.58)';
    ctxM.lineWidth = 6;
    ctxM.beginPath();
    ctxM.arc(256, 152, 68, 0, Math.PI * 2);
    ctxM.stroke();
    ctxM.fillStyle = 'rgba(28, 38, 36, 0.56)';
    ctxM.font = `900 84px ${FONT_STACK}`;
    ctxM.textAlign = 'center';
    ctxM.textBaseline = 'middle';
    ctxM.fillText('嵐', 256, 156);

    ctxM.font = `700 28px ${FONT_STACK}`;
    const lines = [
      'われわれ は',
      'かいぞく ではない',
      'あらし の よる',
      'こめ と くすり を',
      'はこびつづけた',
    ];
    for (let i = 0; i < lines.length; i += 1) {
      ctxM.fillText(lines[i], 256, 268 + i * 42);
    }
  }

  if (ctxE) {
    // 外壁は完全黒・夜光鉱石の文字と嵐の紋章だけ発光
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);

    ctxE.strokeStyle = '#38bdf8';
    ctxE.lineWidth = 6;
    ctxE.strokeRect(46, 42, size - 92, size - 84);

    ctxE.strokeStyle = '#7dd3fc';
    ctxE.lineWidth = 8;
    ctxE.beginPath();
    ctxE.arc(256, 152, 68, 0, Math.PI * 2);
    ctxE.stroke();

    ctxE.fillStyle = '#bae6fd';
    ctxE.font = `900 84px ${FONT_STACK}`;
    ctxE.textAlign = 'center';
    ctxE.textBaseline = 'middle';
    ctxE.fillText('嵐', 256, 156);

    ctxE.fillStyle = '#7dd3fc';
    ctxE.font = `800 28px ${FONT_STACK}`;
    const lines = [
      'われわれ は',
      'かいぞく ではない',
      'あらし の よる',
      'こめ と くすり を',
      'はこびつづけた',
    ];
    for (let i = 0; i < lines.length; i += 1) {
      ctxE.fillText(lines[i], 256, 268 + i * 42);
    }
  }

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  map.needsUpdate = true;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = aniso;
  emissiveMap.needsUpdate = true;
  return { map, emissiveMap };
}

/** 第2幕：沖合の離れ岩に打ち込まれた真鍮暗号プレート（512x512 diffuse + emissive） */
function createOffshoreBrassPlateTextures(
  aniso: number,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 512;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctxM = cMap.getContext('2d');

  const cEm = document.createElement('canvas');
  cEm.width = size;
  cEm.height = size;
  const ctxE = cEm.getContext('2d');

  if (ctxM) {
    const g = ctxM.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, '#c89e47');
    g.addColorStop(0.5, '#e2bd63');
    g.addColorStop(1, '#9c732c');
    ctxM.fillStyle = g;
    ctxM.fillRect(0, 0, size, size);

    // 緑青アクセントと外縁フレーム
    ctxM.strokeStyle = '#3f3016';
    ctxM.lineWidth = 22;
    ctxM.strokeRect(11, 11, size - 22, size - 22);
    ctxM.strokeStyle = '#fef3c7';
    ctxM.lineWidth = 5;
    ctxM.strokeRect(34, 34, size - 68, size - 68);

    // 四隅のリベット
    for (const [rx, ry] of [
      [56, 56],
      [size - 56, 56],
      [56, size - 56],
      [size - 56, size - 56],
    ]) {
      ctxM.fillStyle = '#4a3518';
      ctxM.beginPath();
      ctxM.arc(rx, ry, 14, 0, Math.PI * 2);
      ctxM.fill();
      ctxM.fillStyle = '#f8e3a1';
      ctxM.beginPath();
      ctxM.arc(rx - 3, ry - 3, 6, 0, Math.PI * 2);
      ctxM.fill();
    }

    // 大きな灯台紋章
    ctxM.fillStyle = '#2b1f0e';
    ctxM.beginPath();
    ctxM.arc(256, 178, 92, 0, Math.PI * 2);
    ctxM.fill();
    ctxM.strokeStyle = '#fde68a';
    ctxM.lineWidth = 8;
    ctxM.stroke();

    // 灯台シルエット＋光線
    ctxM.fillStyle = '#fef3c7';
    ctxM.beginPath();
    ctxM.moveTo(232, 240);
    ctxM.lineTo(244, 134);
    ctxM.lineTo(268, 134);
    ctxM.lineTo(280, 240);
    ctxM.closePath();
    ctxM.fill();
    ctxM.fillStyle = '#f59e0b';
    ctxM.fillRect(242, 112, 28, 22);
    ctxM.beginPath();
    ctxM.moveTo(236, 112);
    ctxM.lineTo(256, 92);
    ctxM.lineTo(276, 112);
    ctxM.closePath();
    ctxM.fill();

    // 大きな刻印（4x ズームでくっきり読める）
    ctxM.fillStyle = '#22180b';
    ctxM.font = `900 54px ${FONT_STACK}`;
    ctxM.textAlign = 'center';
    ctxM.fillText('黒潮 の 誓い', 256, 342);
    ctxM.font = `800 32px ${FONT_STACK}`;
    ctxM.fillText('灯台 300°・4x かいどく', 256, 404);
    ctxM.font = `800 24px ${FONT_STACK}`;
    ctxM.fillText('すくわれた しょうねん より', 256, 448);
  }

  if (ctxE) {
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);
    ctxE.strokeStyle = '#f59e0b';
    ctxE.lineWidth = 10;
    ctxE.strokeRect(34, 34, size - 68, size - 68);
    ctxE.fillStyle = '#fde68a';
    ctxE.beginPath();
    ctxE.arc(256, 124, 18, 0, Math.PI * 2);
    ctxE.fill();
    ctxE.strokeStyle = '#fbbf24';
    ctxE.lineWidth = 8;
    ctxE.beginPath();
    ctxE.arc(256, 178, 92, 0, Math.PI * 2);
    ctxE.stroke();
    ctxE.fillStyle = '#fde68a';
    ctxE.font = `900 54px ${FONT_STACK}`;
    ctxE.textAlign = 'center';
    ctxE.fillText('黒潮 の 誓い', 256, 342);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;
  map.needsUpdate = true;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = aniso;
  emissiveMap.needsUpdate = true;
  return { map, emissiveMap };
}

/** 第4幕：紅い封印海標（ブイ）本体用 風化塗装スチール＆リベット＆真鍮帯テクスチャ（256x256） */
function createSealedBuoyFloatTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, '#f3f4f6');
    grad.addColorStop(0.45, '#d1d5db');
    grad.addColorStop(0.75, '#9ca3af');
    grad.addColorStop(1.0, '#4b5563');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 水平真鍮バンド跡＆リベット列
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(0, 92, size, 22);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(0, 88, size, 4);
    ctx.fillRect(0, 114, size, 4);
    for (let x = 16; x < size; x += 32) {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
      ctx.beginPath();
      ctx.arc(x, 103, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(x - 1, 102, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 縦の溶接線＆潮風スジ
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.fillRect(x, 0, 3, size);
    }
    for (let i = 0; i < 28; i += 1) {
      const px = (i * 59) % size;
      const py = 128 + ((i * 31) % 120);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.14)';
      ctx.beginPath();
      ctx.ellipse(px, py, 10 + (i % 10), 4 + (i % 5), 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/** 第4幕：上空へ伸びる半透明ライトビーコン柱の縦グラデーション（64x256） */
function createBeaconBeamTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.85)');
    g.addColorStop(0.18, 'rgba(255, 255, 255, 0.56)');
    g.addColorStop(0.62, 'rgba(255, 255, 255, 0.22)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** 第4幕：海標の水面マーカーリング（128x128） */
function createBuoyWaterRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(64, 64, 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * PHASE 6-ISLAND3a / 3b: 大型歴史ミステリー『消えた黒潮号と、しおかぜじまの真実』の3D構造物群を構築。
 * - 全構造物を placementHelper.ts（PlacementRegistry）経由で9点最小地面高さ接地＆明示コライダー登録。
 * - カスタム ShaderMaterial / THREE.Points / castShadow=true は不使用（iPad Air 60FPS / WebKit 安全）。
 */
export function buildIslandKuroshioVisuals(
  parent: THREE.Group,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  texBundle: IslandTextureBundle,
  sharedPbr: SharedPbrTexturePack | undefined,
): IslandKuroshioVisualsHandle {
  const group = new THREE.Group();
  group.name = 'IslandKuroshioMysteryVisuals';
  parent.add(group);

  const placementRegistry = new PlacementRegistry(collisionWorld);
  const trackedGeos: THREE.BufferGeometry[] = [];
  const trackedMats: THREE.Material[] = [];
  const trackedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    trackedTexs.push(t);
    return t;
  };

  const addMesh = (
    target: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    target.add(m);
    return m;
  };

  // --- 共有 PBR マテリアル群 ---
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.dressedStone.map,
      normalMap: texBundle.dressedStone.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const mossyStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.dressedStone.map,
      normalMap: texBundle.dressedStone.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      color: 0x9aa896,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.68,
    }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.76,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      color: 0x6b4c35,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const brassMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xd4a448,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.32,
        metalness: 0.8,
        envMapIntensity: 0.9,
      }),
      sharedPbr,
    ),
  );
  const lanternGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.lighthousePlaster.map,
      color: 0xfff3c4,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );

  // =========================================================================
  // 1. 序章展示スタンド（案内所横：「150ねんまえ の きろく」）
  // =========================================================================
  const standGroup = new THREE.Group();
  standGroup.name = 'KuroshioPrologueStand';

  addMesh(standGroup, trackGeo(new THREE.BoxGeometry(1.52, 0.24, 0.84)), stoneMat, 0, 0.12, 0);
  addMesh(standGroup, trackGeo(new THREE.BoxGeometry(0.14, 1.85, 0.14)), darkWoodMat, -0.58, 1.12, 0);
  addMesh(standGroup, trackGeo(new THREE.BoxGeometry(0.14, 1.85, 0.14)), darkWoodMat, 0.58, 1.12, 0);
  // 背面・枠・屋根
  addMesh(standGroup, trackGeo(new THREE.BoxGeometry(1.26, 1.24, 0.1)), woodMat, 0, 1.38, -0.02);
  const boardTex = trackTex(createPrologueBoardTexture(maxAnisotropy));
  const celebrationBoardTex = trackTex(createCelebrationBoardTexture(maxAnisotropy));
  const boardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: boardTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.62,
      metalness: 0.05,
      envMapIntensity: 0.8,
    }),
  );
  // +3cm 分離で Z ファイティング完全回避
  addMesh(standGroup, trackGeo(new THREE.PlaneGeometry(1.16, 1.14)), boardMat, 0, 1.38, 0.06);
  // 小さな庇屋根
  addMesh(standGroup, trackGeo(new THREE.BoxGeometry(1.66, 0.1, 0.92)), darkWoodMat, 0, 2.16, 0.04, 0.22, 0, 0);
  // 庇下の小さな常夜灯ランタン＋真鍮金具
  addMesh(standGroup, trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.16, 8)), lanternGlassMat, 0, 2.04, 0.34);
  addMesh(standGroup, trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 8)), brassMat, 0, 2.12, 0.34);
  addMesh(standGroup, trackGeo(new THREE.BoxGeometry(0.12, 0.08, 0.08)), brassMat, -0.58, 1.98, 0.06);
  addMesh(standGroup, trackGeo(new THREE.BoxGeometry(0.12, 0.08, 0.08)), brassMat, 0.58, 1.98, 0.06);

  // PHASE 6-ISLAND3c: クリア後の記念ボード祝賀リボン装飾（通常時非表示・0 DC）
  const festivalRibbonTex = trackTex(createFestivalRibbonTexture());
  const festivalRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: festivalRibbonTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.12, 0.12),
      roughness: 0.42,
      metalness: 0.18,
      emissive: new THREE.Color(0x92400e),
      emissiveIntensity: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  const standCelebrationGroup = new THREE.Group();
  standCelebrationGroup.name = 'KuroshioStandCelebrationDecor';
  standCelebrationGroup.visible = false;
  addMesh(standCelebrationGroup, trackGeo(new THREE.BoxGeometry(1.72, 0.12, 0.1)), festivalRibbonMat, 0, 2.05, 0.42);
  addMesh(standCelebrationGroup, trackGeo(new THREE.BoxGeometry(0.12, 0.46, 0.06)), festivalRibbonMat, -0.76, 1.82, 0.42, 0, 0, 0.08);
  addMesh(standCelebrationGroup, trackGeo(new THREE.BoxGeometry(0.12, 0.46, 0.06)), festivalRibbonMat, 0.76, 1.82, 0.42, 0, 0, -0.08);
  standGroup.add(standCelebrationGroup);

  placementRegistry.placeGroundedObject({
    object: standGroup,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: KUROSHIO_STAND_SPEC.x,
    z: KUROSHIO_STAND_SPEC.z,
    halfW: 0.78,
    halfD: 0.44,
    yawRad: KUROSHIO_STAND_SPEC.yaw,
    grounding: { embedDepth: 0.04 },
    collider: {
      kind: 'box',
      id: 'island_kuroshio_stand',
      halfW: 0.78,
      halfH: 1.15,
      halfD: 0.44,
    },
  });

  // =========================================================================
  // 2. 海賊の入り江・奥『黒潮の封印石碑（真の宝物庫の入口＋開錠シネマティック）』
  // =========================================================================
  const vaultGroup = new THREE.Group();
  vaultGroup.name = 'KuroshioSealedVault';

  // 基壇・左右石柱・上部アーチ石梁・奥行きのある宝物庫石室（背面を奥 z=-0.82 へ）
  addMesh(vaultGroup, trackGeo(new THREE.BoxGeometry(3.15, 0.32, 2.1)), stoneMat, 0, 0.16, -0.28);
  addMesh(vaultGroup, trackGeo(new THREE.BoxGeometry(0.58, 3.0, 1.56)), mossyStoneMat, -1.16, 1.66, -0.28);
  addMesh(vaultGroup, trackGeo(new THREE.BoxGeometry(0.58, 3.0, 1.56)), mossyStoneMat, 1.16, 1.66, -0.28);
  addMesh(vaultGroup, trackGeo(new THREE.BoxGeometry(3.22, 0.58, 1.68)), stoneMat, 0, 3.22, -0.28);
  addMesh(vaultGroup, trackGeo(new THREE.BoxGeometry(2.16, 0.34, 1.48)), mossyStoneMat, 0, 3.64, -0.28);
  addMesh(vaultGroup, trackGeo(new THREE.BoxGeometry(2.16, 2.95, 0.36)), stoneMat, 0, 1.68, -0.96);

  // 観音開き・左右鉄扉ピボット（ヒンジ x=±0.89, z=0.06、中央に 2cm 継ぎ目分離）
  const vaultDoorTex = trackTex(createVaultIronDoorTexture(maxAnisotropy));
  const vaultDoorMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        map: vaultDoorTex,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.48,
        metalness: 0.68,
        envMapIntensity: 0.85,
      }),
      sharedPbr,
    ),
  );
  const vaultDoorLeftPivot = new THREE.Group();
  vaultDoorLeftPivot.name = 'KuroshioVaultDoorLeft';
  vaultDoorLeftPivot.position.set(-0.89, 1.63, 0.06);
  vaultGroup.add(vaultDoorLeftPivot);
  addMesh(vaultDoorLeftPivot, trackGeo(new THREE.BoxGeometry(0.87, 2.62, 0.14)), vaultDoorMat, 0.445, 0, 0);

  const vaultDoorRightPivot = new THREE.Group();
  vaultDoorRightPivot.name = 'KuroshioVaultDoorRight';
  vaultDoorRightPivot.position.set(0.89, 1.63, 0.06);
  vaultGroup.add(vaultDoorRightPivot);
  addMesh(vaultDoorRightPivot, trackGeo(new THREE.BoxGeometry(0.87, 2.62, 0.14)), vaultDoorMat, -0.445, 0, 0);

  // 4つの紋章レリーフ（左右鉄扉へ取り付け、開門時に扉と一緒に外へ開く！）
  const emblemGlowTex = trackTex(
    makeSoftGlowTexture(
      'rgba(255, 255, 255, 0.88)',
      'rgba(186, 230, 253, 0.45)',
      'rgba(56, 189, 248, 0.0)',
    ),
  );
  const emblemControls = new Map<
    KuroshioFragmentId,
    {
      mat: THREE.MeshStandardMaterial;
      haloMat: THREE.MeshBasicMaterial;
      haloMesh: THREE.Mesh;
      baseEmissiveHex: number;
      unlocked: boolean;
    }
  >();
  // [leftPivotかどうか, localX, localY]
  const emblemDoorMounts: ReadonlyArray<readonly [boolean, number, number]> = [
    [true, 0.43, 0.55],   // arashi (左上)
    [false, -0.43, 0.55], // todai (右上)
    [true, 0.43, -0.39],  // shiome (左下)
    [false, -0.43, -0.39], // chikai (右下)
  ];
  const emblemGeo = trackGeo(new THREE.CylinderGeometry(0.3, 0.32, 0.09, 20));
  emblemGeo.rotateX(Math.PI * 0.5);
  const emblemHaloGeo = trackGeo(new THREE.PlaneGeometry(0.92, 0.92));

  for (let i = 0; i < KUROSHIO_FRAGMENT_CATALOG.length; i += 1) {
    const frag = KUROSHIO_FRAGMENT_CATALOG[i];
    const [onLeft, ex, ey] = emblemDoorMounts[i];
    const targetPivot = onLeft ? vaultDoorLeftPivot : vaultDoorRightPivot;
    const texPair = createEmblemReliefTextures(frag, maxAnisotropy);
    trackTex(texPair.map);
    trackTex(texPair.emissiveMap);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: texPair.map,
        emissiveMap: texPair.emissiveMap,
        emissive: new THREE.Color(frag.glowColorHex),
        emissiveIntensity: 0.0,
        roughness: 0.42,
        metalness: 0.52,
        envMapIntensity: 0.85,
      }),
    );
    addMesh(targetPivot, emblemGeo, mat, ex, ey, 0.12);
    const haloMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: emblemGlowTex,
        color: frag.glowColorHex,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const haloMesh = addMesh(targetPivot, emblemHaloGeo, haloMat, ex, ey, 0.185);
    haloMesh.visible = false;
    emblemControls.set(frag.id, {
      mat,
      haloMat,
      haloMesh,
      baseEmissiveHex: frag.glowColorHex,
      unlocked: false,
    });
  }

  // --- 真の黄金宝箱（tresure_chest.glb）＆ 浮遊する『蒼海の羅針盤』 ---
  const vaultTreasurePivot = new THREE.Group();
  vaultTreasurePivot.name = 'KuroshioTrueTreasureAndCompass';
  vaultTreasurePivot.position.set(0, 0.32, -0.26);
  vaultTreasurePivot.visible = false;
  vaultGroup.add(vaultTreasurePivot);

  // 黄金アクセント台座（共有金属PBR＋石台座）
  addMesh(vaultTreasurePivot, trackGeo(new THREE.BoxGeometry(1.42, 0.18, 0.96)), stoneMat, 0, 0.09, 0);
  addMesh(vaultTreasurePivot, trackGeo(new THREE.BoxGeometry(1.3, 0.06, 0.84)), brassMat, 0, 0.21, 0);

  const chestAnchor = new THREE.Group();
  chestAnchor.name = 'KuroshioGoldenChestAnchor';
  chestAnchor.position.set(0, 0.24, 0);
  vaultTreasurePivot.add(chestAnchor);

  // GLB ロード完了前・失敗時にも破綻しない軽量フォールバック宝箱（ロード後に非表示）
  const fallbackChestGroup = new THREE.Group();
  addMesh(fallbackChestGroup, trackGeo(new THREE.BoxGeometry(0.92, 0.44, 0.6)), darkWoodMat, 0, 0.22, 0);
  addMesh(fallbackChestGroup, trackGeo(new THREE.BoxGeometry(0.96, 0.1, 0.64)), brassMat, 0, 0.46, 0);
  chestAnchor.add(fallbackChestGroup);

  let chestGlbLoaded = false;
  let chestGlbLoading = false;
  let vaultDisposed = false;
  const _chestBox = new THREE.Box3();
  const _chestSize = new THREE.Vector3();
  const _chestCenter = new THREE.Vector3();

  const ensureVaultChestLoaded = (): void => {
    if (vaultDisposed || chestGlbLoaded || chestGlbLoading) return;
    chestGlbLoading = true;
    const loader = getGltfLoader();
    const url = resolvePublicAssetUrl('assets/island/tresure_chest.glb');
    loader.load(
      url,
      (gltf) => {
        chestGlbLoading = false;
        if (vaultDisposed) {
          gltf.scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry?.dispose();
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (let i = 0; i < mats.length; i += 1) mats[i]?.dispose();
            }
          });
          return;
        }
        gltf.scene.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          node.castShadow = false;
          node.receiveShadow = true;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (let i = 0; i < mats.length; i += 1) {
            const m = mats[i];
            if (!m) continue;
            if (
              'transmission' in m &&
              typeof (m as THREE.MeshPhysicalMaterial).transmission === 'number' &&
              (m as THREE.MeshPhysicalMaterial).transmission > 0
            ) {
              (m as THREE.MeshPhysicalMaterial).transmission = 0;
            }
            if (m instanceof THREE.MeshStandardMaterial) {
              m.emissive.setHex(0x5c3b09);
              m.emissiveIntensity = 0.22;
              m.metalness = Math.min(0.85, Math.max(0.32, m.metalness));
              m.roughness = Math.max(0.24, Math.min(0.68, m.roughness));
              m.envMapIntensity = 1.05;
              m.needsUpdate = true;
              trackMat(m);
            }
            trackGeo(node.geometry);
          }
        });
        const wrap = new THREE.Group();
        wrap.add(gltf.scene);
        wrap.updateMatrixWorld(true);
        _chestBox.setFromObject(wrap);
        _chestBox.getSize(_chestSize);
        const maxSpan = Math.max(0.001, Math.max(_chestSize.x, _chestSize.z));
        const s = 1.04 / maxSpan;
        gltf.scene.scale.setScalar(s);
        wrap.updateMatrixWorld(true);
        _chestBox.setFromObject(wrap);
        _chestBox.getCenter(_chestCenter);
        gltf.scene.position.set(-_chestCenter.x, -_chestBox.min.y, -_chestCenter.z);
        chestAnchor.add(wrap);
        fallbackChestGroup.visible = false;
        chestGlbLoaded = true;
      },
      undefined,
      (err) => {
        chestGlbLoading = false;
        console.warn('[islandKuroshio] Failed to load tresure_chest.glb:', err);
      },
    );
  };

  // 『蒼海の羅針盤』立体コンパス（真鍮ジンバル＋文字盤Canvas＋蒼色ガラスドーム＋針＋オーラ）
  const compassPivot = new THREE.Group();
  compassPivot.name = 'KuroshioAzureCompassMonument';
  compassPivot.position.set(0, 1.38, 0.08);
  vaultTreasurePivot.add(compassPivot);

  const compassRingOuter = addMesh(compassPivot, trackGeo(new THREE.TorusGeometry(0.34, 0.032, 10, 28)), brassMat, 0, 0, 0);
  const compassRingInner = addMesh(compassPivot, trackGeo(new THREE.TorusGeometry(0.27, 0.022, 8, 24)), brassMat, 0, 0, 0, Math.PI * 0.5);
  compassRingOuter.frustumCulled = false;
  compassRingInner.frustumCulled = false;

  const dialTexPair = createCompassDialTextures(maxAnisotropy);
  trackTex(dialTexPair.map);
  trackTex(dialTexPair.emissiveMap);
  const compassDialMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: dialTexPair.map,
      emissiveMap: dialTexPair.emissiveMap,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.35,
      envMapIntensity: 1.0,
    }),
  );
  const dialDisc = addMesh(compassPivot, trackGeo(new THREE.CylinderGeometry(0.23, 0.23, 0.055, 22)), compassDialMat, 0, 0, 0, Math.PI * 0.5);
  dialDisc.frustumCulled = false;

  // quality-guard-ignore: 蒼海の羅針盤の半透明蒼色ガラスドーム表現
  const compassGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.42,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  const glassDome = addMesh(compassPivot, trackGeo(new THREE.SphereGeometry(0.22, 16, 12)), compassGlassMat, 0, 0, 0);
  glassDome.frustumCulled = false;

  const compassNeedleGroup = new THREE.Group();
  addMesh(compassNeedleGroup, trackGeo(new THREE.ConeGeometry(0.04, 0.21, 6)), brassMat, 0, 0.1, 0.04);
  addMesh(compassNeedleGroup, trackGeo(new THREE.ConeGeometry(0.04, 0.16, 6)), brassMat, 0, -0.075, 0.04, Math.PI);
  compassPivot.add(compassNeedleGroup);

  const compassHaloTex = trackTex(
    makeSoftGlowTexture(
      'rgba(254, 249, 195, 0.95)',
      'rgba(56, 189, 248, 0.46)',
      'rgba(14, 165, 233, 0.0)',
    ),
  );
  const compassHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: compassHaloTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const compassHaloMesh = addMesh(compassPivot, trackGeo(new THREE.PlaneGeometry(1.35, 1.35)), compassHaloMat, 0, 0, -0.08);
  compassHaloMesh.frustumCulled = false;

  // --- 開錠シネマティック専用：黄金＆蒼色の天への光柱 ＋ 金貨72粒 InstancedMesh ---
  const cinematicBeamTex = trackTex(createBeaconBeamTexture());
  const cinematicRingTex = trackTex(createBuoyWaterRingTexture());

  const cinematicFxGroup = new THREE.Group();
  cinematicFxGroup.name = 'KuroshioUnlockCinematicFx';
  cinematicFxGroup.visible = false;
  vaultGroup.add(cinematicFxGroup);

  const pillarOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: cinematicBeamTex,
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const pillarInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: cinematicBeamTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const pillarOuterMesh = addMesh(cinematicFxGroup, trackGeo(new THREE.CylinderGeometry(0.65, 1.45, 26, 16, 1, true)), pillarOuterMat, 0, 13.0, 0.15);
  const pillarInnerMesh = addMesh(cinematicFxGroup, trackGeo(new THREE.CylinderGeometry(0.28, 0.62, 24, 12, 1, true)), pillarInnerMat, 0, 12.0, 0.15);
  pillarOuterMesh.frustumCulled = false;
  pillarInnerMesh.frustumCulled = false;
  pillarOuterMesh.renderOrder = 15;
  pillarInnerMesh.renderOrder = 16;

  const shockRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: cinematicRingTex,
      color: 0xfef08a,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const shockRingGeo = trackGeo(new THREE.PlaneGeometry(3.2, 3.2));
  shockRingGeo.rotateX(-Math.PI * 0.5);
  const shockRingMesh = addMesh(cinematicFxGroup, shockRingGeo, shockRingMat, 0, 0.22, 0.35);
  shockRingMesh.frustumCulled = false;

  // 金貨＆きらめきパーティクル（InstancedMesh 72粒・THREE.Points / ShaderMaterial 不使用）
  const COIN_FX_COUNT = 72;
  const coinGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 10));
  const coinMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        emissive: new THREE.Color(0xd97706),
        emissiveIntensity: 0.72,
        roughness: 0.22,
        metalness: 0.85,
        envMapIntensity: 1.2,
      }),
      sharedPbr,
    ),
  );
  const coinInst = new THREE.InstancedMesh(coinGeo, coinMat, COIN_FX_COUNT);
  coinInst.name = 'KuroshioUnlockCoinFountain';
  coinInst.castShadow = false;
  coinInst.receiveShadow = false;
  coinInst.frustumCulled = false;
  coinInst.visible = false;
  cinematicFxGroup.add(coinInst);

  const coinAngles = new Float32Array(COIN_FX_COUNT);
  const coinSpeedsR = new Float32Array(COIN_FX_COUNT);
  const coinSpeedsY = new Float32Array(COIN_FX_COUNT);
  const coinDelays = new Float32Array(COIN_FX_COUNT);
  const coinSpins = new Float32Array(COIN_FX_COUNT);
  for (let i = 0; i < COIN_FX_COUNT; i += 1) {
    const seed = (i * 2654435761) >>> 0;
    coinAngles[i] = ((seed & 1023) / 1024) * Math.PI * 2;
    coinSpeedsR[i] = 0.55 + (((seed >>> 10) & 255) / 255) * 1.95;
    coinSpeedsY[i] = 3.2 + (((seed >>> 18) & 255) / 255) * 3.8;
    coinDelays[i] = 0.95 + (i % 18) * 0.055;
    coinSpins[i] = 4.0 + (i % 7) * 1.3;
  }
  const _coinDummy = new THREE.Object3D();

  placementRegistry.placeGroundedObject({
    object: vaultGroup,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: KUROSHIO_VAULT_SPEC.x,
    z: KUROSHIO_VAULT_SPEC.z,
    halfW: 1.5,
    halfD: 0.9,
    yawRad: KUROSHIO_VAULT_SPEC.yaw,
    grounding: { embedDepth: 0.12 },
    collider: {
      kind: 'box',
      id: 'island_kuroshio_vault',
      halfW: 1.5,
      halfH: 1.85,
      halfD: 0.8,
    },
  });

  // =========================================================================
  // 3. 第1幕：夜の森の隠し石碑（夜間のみ夜光鉱石の文字＆『嵐』紋章が青白く発光）
  // =========================================================================
  const forestStoneGroup = new THREE.Group();
  forestStoneGroup.name = 'KuroshioForestNightStone';

  addMesh(forestStoneGroup, trackGeo(new THREE.BoxGeometry(1.36, 0.34, 0.92)), mossyStoneMat, 0, 0.17, 0);
  addMesh(forestStoneGroup, trackGeo(new THREE.BoxGeometry(1.06, 2.02, 0.42)), mossyStoneMat, 0, 1.32, 0);
  addMesh(forestStoneGroup, trackGeo(new THREE.BoxGeometry(0.92, 0.26, 0.38)), mossyStoneMat, 0, 2.42, 0);

  const stoneTexPair = createForestStoneTextures(maxAnisotropy);
  trackTex(stoneTexPair.map);
  trackTex(stoneTexPair.emissiveMap);
  const forestStoneFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: stoneTexPair.map,
      normalMap: texBundle.dressedStone.normalMap,
      emissiveMap: stoneTexPair.emissiveMap,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.0,
      roughness: 0.84,
      metalness: 0.08,
      envMapIntensity: 0.76,
    }),
  );
  // 石碑前面より +3cm 前方に配置し Z ファイティング完全防止
  addMesh(forestStoneGroup, trackGeo(new THREE.PlaneGeometry(0.94, 1.84)), forestStoneFaceMat, 0, 1.34, 0.24);

  // 夜間のみ遠くから神秘的な気配がわかる控えめな青白いオーラ（Additive MeshBasicMaterial 1 DC）
  const stoneAuraTex = trackTex(
    makeSoftGlowTexture(
      'rgba(186, 230, 253, 0.72)',
      'rgba(56, 189, 248, 0.28)',
      'rgba(14, 165, 233, 0.0)',
    ),
  );
  const stoneAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: stoneAuraTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  const stoneAuraMesh = addMesh(
    forestStoneGroup,
    trackGeo(new THREE.PlaneGeometry(2.6, 3.0)),
    stoneAuraMat,
    0,
    1.42,
    0.34,
  );
  stoneAuraMesh.visible = false;

  placementRegistry.placeGroundedObject({
    object: forestStoneGroup,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: KUROSHIO_FOREST_STONE_SPEC.x,
    z: KUROSHIO_FOREST_STONE_SPEC.z,
    halfW: 0.68,
    halfD: 0.45,
    yawRad: KUROSHIO_FOREST_STONE_SPEC.yaw,
    grounding: { embedDepth: 0.1 },
    collider: {
      kind: 'box',
      id: 'island_kuroshio_forest_stone',
      halfW: 0.68,
      halfH: 1.28,
      halfD: 0.45,
    },
  });

  // =========================================================================
  // 4. 第2幕：沖合の離れ岩＆真鍮暗号プレート（灯台 4x 双眼鏡ターゲット）
  //    方位角 300°（北西）・距離 120.0m・水上バイク全コースから 46.9m 以上離隔
  // =========================================================================
  const offshoreGroup = new THREE.Group();
  offshoreGroup.name = 'KuroshioOffshoreCipherRock';

  // 海底 (-3.4m) から海面 (+4.0m) へそびえる岩礁シルエット
  addMesh(offshoreGroup, trackGeo(new THREE.DodecahedronGeometry(3.8, 1)), mossyStoneMat, 0, -0.1, -0.8, 0.2, 0.5, 0.1);
  addMesh(offshoreGroup, trackGeo(new THREE.DodecahedronGeometry(2.6, 0)), stoneMat, -2.5, -0.8, 0.2, 0.4, 1.1, -0.2);
  addMesh(offshoreGroup, trackGeo(new THREE.DodecahedronGeometry(2.4, 0)), stoneMat, 2.7, -0.9, 0.3, -0.3, 0.8, 0.25);
  addMesh(offshoreGroup, trackGeo(new THREE.ConeGeometry(2.1, 3.2, 7)), stoneMat, 0.3, 2.9, -1.6, -0.1, 0.4, 0.08);
  // 白波の輪
  const foamTex = trackTex(
    makeSoftGlowTexture(
      'rgba(240, 249, 255, 0.0)',
      'rgba(224, 242, 254, 0.48)',
      'rgba(224, 242, 254, 0.0)',
    ),
  );
  const foamRingGeo = trackGeo(new THREE.PlaneGeometry(11.5, 11.5));
  foamRingGeo.rotateX(-Math.PI * 0.5);
  const foamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: foamTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  // 海面 +0.16m で波に埋もれにくく Z ファイティング回避
  addMesh(offshoreGroup, foamRingGeo, foamMat, 0, 0.16, 0);

  // 真鍮の暗号プレート台座＋正面パネル（+Z 正面 → rockYaw で灯台双眼鏡へ正対）
  const plateTexPair = createOffshoreBrassPlateTextures(maxAnisotropy);
  trackTex(plateTexPair.map);
  trackTex(plateTexPair.emissiveMap);
  const plateFrameMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x3b2c1a,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.52,
        metalness: 0.65,
      }),
      sharedPbr,
    ),
  );
  const plateFaceMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        map: plateTexPair.map,
        emissiveMap: plateTexPair.emissiveMap,
        emissive: new THREE.Color(0xfbbf24),
        emissiveIntensity: 0.24,
        roughness: 0.3,
        metalness: 0.72,
        envMapIntensity: 0.92,
      }),
      sharedPbr,
    ),
  );
  // プレート中心 Y = ISLAND_WATER_Y + 3.60 = +2.35m（KUROSHIO_OFFSHORE_PLATE_SPEC.y と完全一致）
  const plateLocalY = KUROSHIO_OFFSHORE_PLATE_SPEC.y - ISLAND_WATER_Y;
  addMesh(offshoreGroup, trackGeo(new THREE.BoxGeometry(3.45, 2.25, 0.26)), plateFrameMat, 0, plateLocalY, 2.35);
  addMesh(offshoreGroup, trackGeo(new THREE.PlaneGeometry(3.2, 2.02)), plateFaceMat, 0, plateLocalY, 2.51);
  // プレート上部の小さな常夜灯ビーコン（夜間でも見失わない控えめな光）
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.lighthousePlaster.map,
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );
  addMesh(offshoreGroup, trackGeo(new THREE.SphereGeometry(0.18, 10, 8)), beaconMat, 0, plateLocalY + 1.24, 2.48);

  placementRegistry.placeGroundedObject({
    object: offshoreGroup,
    parent: group,
    sampleGroundY: () => ISLAND_WATER_Y,
    x: KUROSHIO_OFFSHORE_PLATE_SPEC.x,
    z: KUROSHIO_OFFSHORE_PLATE_SPEC.z,
    halfW: 4.0,
    halfD: 4.0,
    yawRad: KUROSHIO_OFFSHORE_PLATE_SPEC.rockYaw,
    collider: {
      kind: 'none',
      reason:
        'Offshore sea stack at bearing 300deg / r=141m beyond walkable shore clamp and 46m clear of all watercraft courses',
    },
  });

  // =========================================================================
  // 5. 第4幕：3つの『紅い封印海標（ブイ）』＆ライトビーコン柱（フリーライド時のみ表示）
  // =========================================================================
  const buoyFloatTex = trackTex(createSealedBuoyFloatTexture(maxAnisotropy));
  const beaconBeamTex = trackTex(createBeaconBeamTexture());
  const buoyRingTex = trackTex(createBuoyWaterRingTexture());

  const buoyRootGroup = new THREE.Group();
  buoyRootGroup.name = 'KuroshioAct4SealedBuoys';
  buoyRootGroup.visible = false;
  group.add(buoyRootGroup);

  const buoyBaseCylGeo = trackGeo(new THREE.CylinderGeometry(1.75, 1.5, 1.15, 16));
  const buoyConeGeo = trackGeo(new THREE.CylinderGeometry(0.95, 1.72, 1.35, 16));
  const buoyBrassRingGeo = trackGeo(new THREE.TorusGeometry(1.72, 0.08, 8, 22));
  buoyBrassRingGeo.rotateX(Math.PI * 0.5);
  const buoyCapRingGeo = trackGeo(new THREE.TorusGeometry(0.96, 0.06, 8, 18));
  buoyCapRingGeo.rotateX(Math.PI * 0.5);
  const buoyCageStrutGeo = trackGeo(new THREE.BoxGeometry(0.11, 2.55, 0.11));
  const buoyCrownRingGeo = trackGeo(new THREE.TorusGeometry(0.62, 0.055, 8, 16));
  buoyCrownRingGeo.rotateX(Math.PI * 0.5);
  const buoyLanternCoreGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.72, 12));
  const buoyLanternBarGeo = trackGeo(new THREE.BoxGeometry(1.22, 0.12, 0.12));
  const buoyFinialGeo = trackGeo(new THREE.ConeGeometry(0.28, 0.65, 8));
  const buoyWaterRingGeo = trackGeo(new THREE.PlaneGeometry(9.6, 9.6));
  buoyWaterRingGeo.rotateX(-Math.PI * 0.5);
  const beaconOuterGeo = trackGeo(new THREE.CylinderGeometry(0.58, 1.65, 38.0, 12, 1, true));
  const beaconInnerGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.68, 34.0, 10, 1, true));

  interface SealedBuoyVisualEntry {
    readonly id: KuroshioBuoyId;
    readonly index: number;
    readonly x: number;
    readonly z: number;
    readonly root: THREE.Group;
    readonly bobPivot: THREE.Group;
    readonly lanternPivot: THREE.Group;
    readonly bodyMat: THREE.MeshStandardMaterial;
    readonly lanternMat: THREE.MeshStandardMaterial;
    readonly ringMesh: THREE.Mesh;
    readonly ringMat: THREE.MeshBasicMaterial;
    readonly beaconOuter: THREE.Mesh;
    readonly beaconOuterMat: THREE.MeshBasicMaterial;
    readonly beaconInner: THREE.Mesh;
    readonly beaconInnerMat: THREE.MeshBasicMaterial;
    cleared: boolean;
    clearFlashSec: number;
  }

  const buoyVisuals: SealedBuoyVisualEntry[] = [];
  for (let i = 0; i < KUROSHIO_SEALED_BUOYS.length; i += 1) {
    const def = KUROSHIO_SEALED_BUOYS[i];
    const bRoot = new THREE.Group();
    bRoot.name = `KuroshioSealedBuoy_${def.id}`;
    const bobPivot = new THREE.Group();
    bRoot.add(bobPivot);

    const bodyMat = trackMat(
      applySharedMetalPbr(
        new THREE.MeshStandardMaterial({
          map: buoyFloatTex,
          color: 0xdc2626,
          normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
          roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
          roughness: 0.42,
          metalness: 0.48,
          envMapIntensity: 0.88,
          emissive: new THREE.Color(0x991b1b),
          emissiveIntensity: 0.25,
        }),
        sharedPbr,
      ),
    );
    const lanternMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: texBundle.lighthousePlaster.map,
        color: 0xfef3c7,
        emissive: new THREE.Color(0xf43f5e),
        emissiveIntensity: 1.35,
        roughness: 0.22,
        metalness: 0.08,
      }),
    );

    const floatBase = addMesh(bobPivot, buoyBaseCylGeo, bodyMat, 0, 0.35, 0);
    const floatCone = addMesh(bobPivot, buoyConeGeo, bodyMat, 0, 1.55, 0);
    const brassMid = addMesh(bobPivot, buoyBrassRingGeo, brassMat, 0, 0.92, 0);
    const brassTop = addMesh(bobPivot, buoyCapRingGeo, brassMat, 0, 2.2, 0);
    floatBase.frustumCulled = false;
    floatCone.frustumCulled = false;
    brassMid.frustumCulled = false;
    brassTop.frustumCulled = false;

    // 鉄格子ランタンケージ（4本支柱）
    for (let k = 0; k < 4; k += 1) {
      const ang = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      const sx = Math.cos(ang) * 0.72;
      const sz = Math.sin(ang) * 0.72;
      const strut = addMesh(bobPivot, buoyCageStrutGeo, plateFrameMat, sx, 3.35, sz, 0, -ang, 0);
      strut.frustumCulled = false;
    }
    const crownRing = addMesh(bobPivot, buoyCrownRingGeo, brassMat, 0, 4.55, 0);
    crownRing.frustumCulled = false;

    const lanternPivot = new THREE.Group();
    lanternPivot.position.set(0, 3.85, 0);
    bobPivot.add(lanternPivot);
    const lCore = addMesh(lanternPivot, buoyLanternCoreGeo, lanternMat, 0, 0, 0);
    const lBar = addMesh(lanternPivot, buoyLanternBarGeo, brassMat, 0, 0, 0);
    lCore.frustumCulled = false;
    lBar.frustumCulled = false;

    const dome = addMesh(bobPivot, buoyFinialGeo, brassMat, 0, 4.92, 0);
    dome.frustumCulled = false;

    // 水面マーカーリング（解除時に金色ショックウェーブ拡大演出）
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: buoyRingTex,
        color: 0xfb7185,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      }),
    );
    const ringMesh = addMesh(bRoot, buoyWaterRingGeo, ringMat, 0, 0.16, 0);
    ringMesh.receiveShadow = false;
    ringMesh.renderOrder = 12;
    ringMesh.frustumCulled = false;

    // 上空へ伸びる半透明の紅金ライトビーコン柱（遠くから一目で見える！）
    const beaconOuterMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: beaconBeamTex,
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const beaconOuter = addMesh(bRoot, beaconOuterGeo, beaconOuterMat, 0, 19.2, 0);
    beaconOuter.receiveShadow = false;
    beaconOuter.renderOrder = 13;
    beaconOuter.frustumCulled = false;

    const beaconInnerMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: beaconBeamTex,
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const beaconInner = addMesh(bRoot, beaconInnerGeo, beaconInnerMat, 0, 17.2, 0);
    beaconInner.receiveShadow = false;
    beaconInner.renderOrder = 13;
    beaconInner.frustumCulled = false;

    placementRegistry.placeGroundedObject({
      object: bRoot,
      parent: buoyRootGroup,
      sampleGroundY: () => ISLAND_WATER_Y,
      x: def.x,
      z: def.z,
      halfW: 2.2,
      halfD: 2.2,
      yawRad: 0,
      collider: {
        kind: 'none',
        reason:
          'Offshore Act 4 pass-through sealed sea buoy (5.5m trigger radius, clear of shore and watercraft courses)',
      },
    });

    buoyVisuals.push({
      id: def.id,
      index: i,
      x: def.x,
      z: def.z,
      root: bRoot,
      bobPivot,
      lanternPivot,
      bodyMat,
      lanternMat,
      ringMesh,
      ringMat,
      beaconOuter,
      beaconOuterMat,
      beaconInner,
      beaconInnerMat,
      cleared: false,
      clearFlashSec: 0,
    });
  }

  // --- 動的状態管理 ---
  let currentNightFactor = 0;
  let currentStage: KuroshioStage = 'not_started';
  let currentHideBuoysForChallenge = false;
  let pulseTimeSec = 0;
  let cinematicActive = false;
  let cinematicElapsedSec = 0;
  const CINEMATIC_DURATION_SEC = 4.2;
  const vaultBaseLocalY = vaultGroup.position.y;
  const _cinCamLocalPos = new THREE.Vector3();
  const _cinCamLocalLook = new THREE.Vector3();

  const easeOutCubic = (t: number): number => {
    const c = Math.max(0, Math.min(1, t));
    return 1 - (1 - c) * (1 - c) * (1 - c);
  };
  const easeInOutSine = (t: number): number => {
    const c = Math.max(0, Math.min(1, t));
    return -(Math.cos(Math.PI * c) - 1) * 0.5;
  };

  const updateNightAndEmblems = (oceanTimeSec = pulseTimeSec): void => {
    const nf = currentNightFactor;
    const pulse = 0.85 + Math.sin(pulseTimeSec * 2.2) * 0.15;
    const isCompleted = currentStage === 'completed';

    // クリア後の記念ボード＆祝賀リボン切替
    const nextBoardTex = isCompleted ? celebrationBoardTex : boardTex;
    if (boardMat.map !== nextBoardTex) {
      boardMat.map = nextBoardTex;
      boardMat.needsUpdate = true;
    }
    standCelebrationGroup.visible = isCompleted;

    // 展示スタンド常夜灯
    lanternGlassMat.emissiveIntensity = (isCompleted ? 0.55 : 0.22) + nf * 1.45;
    // 沖合プレート常夜灯ビーコン＆控えめ反射
    beaconMat.emissiveIntensity = 0.35 + nf * 1.55;
    plateFaceMat.emissiveIntensity = 0.18 + nf * 0.52 * pulse;

    // 第1幕：夜の森石碑（昼間はほぼ無発光、夜間は夜光鉱石が青白く発光）
    const isNightGlow = Math.max(0, Math.min(1, (nf - 0.25) / 0.55));
    const alreadyDecoded =
      currentStage === 'act2_binoculars' ||
      currentStage === 'act3_ready' ||
      currentStage === 'act4_buoys' ||
      currentStage === 'final_vault' ||
      isCompleted;
    const stoneGlowStrength = isNightGlow * (alreadyDecoded ? 0.95 : 1.45) * pulse;
    forestStoneFaceMat.emissiveIntensity = stoneGlowStrength;
    stoneAuraMat.opacity = isNightGlow * (alreadyDecoded ? 0.24 : 0.42) * pulse;
    stoneAuraMesh.visible = stoneAuraMat.opacity > 0.02;

    // 封印石碑：獲得済み紋章レリーフのみ発光（開錠シネマティック中は黄金に強く輝く）
    let unlockedCount = 0;
    emblemControls.forEach((ctrl) => {
      if (ctrl.unlocked) unlockedCount += 1;
    });
    const allFourLit = unlockedCount >= KUROSHIO_FRAGMENT_CATALOG.length || isCompleted;
    emblemControls.forEach((ctrl) => {
      if (ctrl.unlocked || isCompleted || cinematicActive) {
        if (cinematicActive && cinematicElapsedSec < 1.2) {
          ctrl.mat.emissive.setHex(0xfbbf24);
          ctrl.haloMat.color.setHex(0xfde047);
          const surge = 1.6 + Math.sin(cinematicElapsedSec * 14.0) * 0.4;
          ctrl.mat.emissiveIntensity = surge;
          ctrl.haloMat.opacity = 0.85;
        } else {
          ctrl.mat.emissive.setHex(ctrl.baseEmissiveHex);
          ctrl.haloMat.color.setHex(ctrl.baseEmissiveHex);
          const boost = allFourLit ? 1.38 : 1.0;
          ctrl.mat.emissiveIntensity = (0.72 + nf * 0.85) * pulse * boost;
          ctrl.haloMat.opacity = Math.min(0.88, (0.28 + nf * 0.32) * pulse * boost);
        }
        ctrl.haloMesh.visible = true;
      } else {
        ctrl.mat.emissiveIntensity = 0.0;
        ctrl.haloMat.opacity = 0.0;
        ctrl.haloMesh.visible = false;
      }
    });

    // --- 扉開閉・黄金宝箱・『蒼海の羅針盤』・開錠シネマティックFX ---
    if (cinematicActive) {
      const t = cinematicElapsedSec;
      const tremor =
        t < 0.85 ? Math.sin(t * 58.0) * 0.022 * (1 - t / 0.85) : 0;
      vaultGroup.position.y = vaultBaseLocalY + tremor;

      const doorProg = easeOutCubic((t - 0.55) / 1.35);
      vaultDoorLeftPivot.rotation.y = -doorProg * 1.92;
      vaultDoorRightPivot.rotation.y = doorProg * 1.92;

      vaultTreasurePivot.visible = true;
      const riseProg = easeOutCubic((t - 1.0) / 1.3);
      vaultTreasurePivot.position.set(0, 0.32, -0.58 + riseProg * 0.62);
      compassPivot.position.y = 1.18 + riseProg * 0.36 + Math.sin(t * 2.8) * 0.05;
      compassPivot.rotation.y = t * 1.65;
      compassRingInner.rotation.x = t * 1.35;
      compassNeedleGroup.rotation.z = Math.sin(t * 3.0) * 0.14;
      compassDialMat.emissiveIntensity = 1.0 + Math.sin(t * 5.0) * 0.28;
      compassHaloMat.opacity = 0.55 + riseProg * 0.35;

      // 光柱 & 衝撃波リング & 金貨72粒噴水
      cinematicFxGroup.visible = true;
      const beamIn = easeOutCubic((t - 0.9) / 0.55);
      const beamOut = t > 2.7 ? 1 - easeOutCubic((t - 2.7) / 1.45) : 1.0;
      const beamAlpha = Math.max(0, beamIn * beamOut);
      pillarOuterMat.opacity = 0.52 * beamAlpha;
      pillarInnerMat.opacity = 0.68 * beamAlpha;
      pillarOuterMesh.rotation.y = t * 0.95;
      pillarInnerMesh.rotation.y = -t * 1.45;
      const ringProg = Math.max(0, Math.min(1, (t - 0.95) / 1.55));
      const rScale = 0.6 + ringProg * 2.4;
      shockRingMesh.scale.set(rScale, 1, rScale);
      shockRingMat.opacity = ringProg > 0 && ringProg < 1 ? (1 - ringProg) * 0.85 : 0;

      let showCoins = false;
      for (let i = 0; i < COIN_FX_COUNT; i += 1) {
        const lt = t - coinDelays[i];
        if (lt <= 0 || lt >= 2.2) {
          _coinDummy.position.set(0, -10, 0);
          _coinDummy.scale.setScalar(0.001);
        } else {
          showCoins = true;
          const ang = coinAngles[i] + lt * 0.85;
          const rad = coinSpeedsR[i] * lt * 0.72;
          const y = 0.65 + coinSpeedsY[i] * lt - 3.6 * lt * lt;
          _coinDummy.position.set(Math.cos(ang) * rad, Math.max(0.28, y), Math.sin(ang) * rad + 0.12);
          _coinDummy.rotation.set(lt * coinSpins[i], ang, lt * coinSpins[i] * 0.7);
          const fadeScale = lt > 1.7 ? Math.max(0.001, (2.2 - lt) / 0.5) : 1.0;
          _coinDummy.scale.setScalar(fadeScale);
        }
        _coinDummy.updateMatrix();
        coinInst.setMatrixAt(i, _coinDummy.matrix);
      }
      coinInst.visible = showCoins;
      if (showCoins) {
        coinInst.instanceMatrix.needsUpdate = true;
      }
    } else if (isCompleted) {
      vaultGroup.position.y = vaultBaseLocalY;
      vaultDoorLeftPivot.rotation.y = -1.92;
      vaultDoorRightPivot.rotation.y = 1.92;
      vaultTreasurePivot.visible = true;
      vaultTreasurePivot.position.set(0, 0.32, 0.04);
      compassPivot.position.y = 1.54 + Math.sin(pulseTimeSec * 2.1) * 0.06;
      compassPivot.rotation.y = pulseTimeSec * 0.72;
      compassRingInner.rotation.x = pulseTimeSec * 0.55;
      compassNeedleGroup.rotation.z = Math.sin(pulseTimeSec * 1.4) * 0.1;
      compassDialMat.emissiveIntensity = 0.85 + nf * 0.45 + Math.sin(pulseTimeSec * 2.4) * 0.12;
      compassHaloMat.opacity = 0.42 + nf * 0.2;
      cinematicFxGroup.visible = false;
      coinInst.visible = false;
    } else {
      vaultGroup.position.y = vaultBaseLocalY;
      vaultDoorLeftPivot.rotation.y = 0;
      vaultDoorRightPivot.rotation.y = 0;
      vaultTreasurePivot.visible = false;
      cinematicFxGroup.visible = false;
      coinInst.visible = false;
    }

    // 第4幕：3基の紅い封印海標（stage === 'act4_buoys' かつチャレンジ非計測時のみ表示）
    const showAct4Buoys =
      currentStage === 'act4_buoys' && !currentHideBuoysForChallenge;
    buoyRootGroup.visible = showAct4Buoys;
    if (showAct4Buoys) {
      for (let i = 0; i < buoyVisuals.length; i += 1) {
        const b = buoyVisuals[i];
        const wave = sampleIslandOceanWaveOffset(b.x, b.z, oceanTimeSec);
        b.bobPivot.position.y = wave * 0.85;
        b.bobPivot.rotation.set(
          Math.sin(oceanTimeSec * 1.45 + b.index * 1.7) * 0.075,
          0,
          Math.cos(oceanTimeSec * 1.2 + b.index * 1.1) * 0.068,
        );
        b.lanternPivot.rotation.y = pulseTimeSec * (b.cleared ? 0.55 : 2.2) + b.index;

        if (b.cleared) {
          b.bodyMat.color.setHex(0x0284c7);
          b.bodyMat.emissive.setHex(0x0369a1);
          b.bodyMat.emissiveIntensity = 0.25 + nf * 0.35;
          b.lanternMat.emissive.setHex(0x38bdf8);
          b.lanternMat.emissiveIntensity = 0.65 + nf * 0.55;
          b.beaconOuter.visible = false;
          b.beaconInner.visible = false;
          if (b.clearFlashSec > 0) {
            const ft = 1 - b.clearFlashSec / 0.75;
            const ringScale = 1.0 + ft * 2.1;
            b.ringMesh.scale.set(ringScale, 1, ringScale);
            b.ringMat.color.setHex(0xfef08a);
            b.ringMat.opacity = (1 - ft) * 0.95;
          } else {
            b.ringMesh.scale.set(0.88, 1, 0.88);
            b.ringMat.color.setHex(0x38bdf8);
            b.ringMat.opacity = 0.32 + nf * 0.14;
          }
        } else {
          const bPulse = 0.72 + Math.sin(pulseTimeSec * 3.8 + b.index * 1.4) * 0.28;
          b.bodyMat.color.setHex(0xdc2626);
          b.bodyMat.emissive.setHex(0x991b1b);
          b.bodyMat.emissiveIntensity = 0.28 * bPulse + nf * 0.28;
          b.lanternMat.emissive.setHex(0xfbbf24);
          b.lanternMat.emissiveIntensity = 1.15 * bPulse + nf * 0.75;
          b.beaconOuter.visible = true;
          b.beaconInner.visible = true;
          b.beaconOuterMat.opacity = (0.26 + nf * 0.16) * bPulse;
          b.beaconInnerMat.opacity = (0.22 + nf * 0.14) * bPulse;
          const rScale = 0.92 + 0.18 * Math.sin(pulseTimeSec * 3.2 + b.index);
          b.ringMesh.scale.set(rScale, 1, rScale);
          b.ringMat.color.setHex(bPulse > 0.85 ? 0xfbbf24 : 0xfb7185);
          b.ringMat.opacity = 0.56 + 0.28 * bPulse;
        }
        b.ringMesh.position.y = wave + 0.18;
      }
    }
  };

  return {
    group,
    setNightFactor: (factor: number) => {
      currentNightFactor = Math.max(0, Math.min(1, factor));
      updateNightAndEmblems();
    },
    syncMysteryState: (
      stage: KuroshioStage,
      foundFragments: readonly KuroshioFragmentId[],
      clearedBuoyIds: readonly string[] = [],
      hideAct4BuoysForChallenge = false,
    ) => {
      currentStage = stage;
      currentHideBuoysForChallenge = hideAct4BuoysForChallenge;
      const foundSet = new Set<KuroshioFragmentId>(foundFragments);
      emblemControls.forEach((ctrl, fragId) => {
        ctrl.unlocked = foundSet.has(fragId);
      });
      const clearedSet = new Set<string>(clearedBuoyIds);
      for (let i = 0; i < buoyVisuals.length; i += 1) {
        buoyVisuals[i].cleared = clearedSet.has(buoyVisuals[i].id);
      }
      if (stage === 'final_vault' || stage === 'completed') {
        ensureVaultChestLoaded();
      }
      updateNightAndEmblems();
    },
    triggerBuoyClearFlash: (buoyId: KuroshioBuoyId) => {
      for (let i = 0; i < buoyVisuals.length; i += 1) {
        if (buoyVisuals[i].id === buoyId) {
          buoyVisuals[i].cleared = true;
          buoyVisuals[i].clearFlashSec = 0.75;
          break;
        }
      }
    },
    startUnlockCinematic: () => {
      ensureVaultChestLoaded();
      cinematicActive = true;
      cinematicElapsedSec = 0;
      updateNightAndEmblems();
    },
    isUnlockCinematicActive: () => cinematicActive,
    computeUnlockCinematicCamera: (
      outPos: THREE.Vector3,
      outLookAt: THREE.Vector3,
    ) => {
      if (!cinematicActive) return false;
      const p = easeInOutSine(cinematicElapsedSec / CINEMATIC_DURATION_SEC);
      // 低い斜めアングル → 正面寄りの宝箱＆『蒼海の羅針盤』クローズアップ
      _cinCamLocalPos.set(
        THREE.MathUtils.lerp(-2.55, 0.35, p),
        THREE.MathUtils.lerp(1.45, 2.05, p),
        THREE.MathUtils.lerp(5.85, 3.65, p),
      );
      _cinCamLocalLook.set(
        0,
        THREE.MathUtils.lerp(1.75, 1.52, p),
        THREE.MathUtils.lerp(0.0, 0.04, p),
      );
      vaultGroup.updateMatrixWorld(true);
      outPos.copy(_cinCamLocalPos);
      outLookAt.copy(_cinCamLocalLook);
      vaultGroup.localToWorld(outPos);
      vaultGroup.localToWorld(outLookAt);
      return true;
    },
    update: (dt: number, oceanTimeSec = pulseTimeSec) => {
      if (!group.visible) return;
      const safeDt = Math.min(0.1, Math.max(0, dt));
      pulseTimeSec += safeDt;
      if (cinematicActive) {
        cinematicElapsedSec += safeDt;
        if (cinematicElapsedSec >= CINEMATIC_DURATION_SEC) {
          cinematicActive = false;
          cinematicElapsedSec = CINEMATIC_DURATION_SEC;
        }
      }
      for (let i = 0; i < buoyVisuals.length; i += 1) {
        if (buoyVisuals[i].clearFlashSec > 0) {
          buoyVisuals[i].clearFlashSec = Math.max(
            0,
            buoyVisuals[i].clearFlashSec - safeDt,
          );
        }
      }
      updateNightAndEmblems(oceanTimeSec);
    },
    dispose: () => {
      vaultDisposed = true;
      placementRegistry.dispose({ removeObjectsFromParent: true });
      for (let i = 0; i < trackedGeos.length; i += 1) {
        trackedGeos[i].dispose();
      }
      for (let i = 0; i < trackedMats.length; i += 1) {
        trackedMats[i].dispose();
      }
      for (let i = 0; i < trackedTexs.length; i += 1) {
        trackedTexs[i].dispose();
      }
      group.removeFromParent();
    },
  };
}
