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
  TAKESHIBA_BOARDWALK_RECTS,
  TAKESHIBA_BOARDWALK_Y,
  TAKESHIBA_BRIDGE_Z,
  TAKESHIBA_BUILDING_COLLIDERS,
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC,
  TAKESHIBA_CRUISE_TICKET_FARE_YEN,
  TAKESHIBA_FERRIS_WHEEL_SPEC,
  TAKESHIBA_GREEN_PATCHES,
  TAKESHIBA_LAND_RECT,
  TAKESHIBA_LIGHTHOUSE_POS,
  TAKESHIBA_MAIN_BOULEVARD_RECT,
  TAKESHIBA_PIER_RECT,
  TAKESHIBA_PIER_Y,
  TAKESHIBA_PROMENADE_Y,
  TAKESHIBA_STATION_PLAZA_RECT,
  TAKESHIBA_WATER_Y,
} from './takeshibaBaysideConfig';
import { buildTakeshibaFloraAndProps } from './takeshibaBaysideFloraAndProps';
import { createTakeshibaBaysideTextureBundle } from './takeshibaBaysideTextures';
import { createRealisticLawnPbr } from './vegetationSystem';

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
// CanvasTexture ヘルパー（日本語・ひらがな併記看板・海面法線・ハロー・AO・吊り橋）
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

    // 微細なヘアライン陰影グラデーション（単色ベタ看板感を解消）
    const sheen = ctx.createLinearGradient(0, 0, 0, height);
    sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.00)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, width, 16);
    ctx.fillRect(0, height - 14, width, 14);

    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 22, width - 20, height - 42);

    if (motif === 'aquarium') {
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
      const vTopDown = y / (h - 1);
      const liftPhase = (vTopDown * 4) % 1;
      const horizSeam = liftPhase < 0.035 || liftPhase > 0.965 ? 0.84 : 1.0;
      const wetRaw = Math.max(0, (vTopDown - 0.68) / 0.32);
      const wetSmooth = wetRaw * wetRaw * (3 - 2 * wetRaw);

      for (let x = 0; x < w; x += 1) {
        const u = x / w;
        const nMacro = samplePeriodicNoise(u, vTopDown, 6, 4, 3109);
        const nGrain = samplePeriodicNoise(u, vTopDown, 36, 18, 3251);
        const nStreak = samplePeriodicNoise(u, vTopDown * 0.22, 42, 1, 3389);
        const panelPhase = (u * 8) % 1;
        const vertSeam = panelPhase < 0.018 || panelPhase > 0.982 ? 0.86 : 1.0;
        const tideWave = samplePeriodicNoise(u, 0.5, 10, 1, 3491) * 0.16;
        const localWet = Math.max(0, Math.min(1, wetSmooth * (0.82 + tideWave * 1.6)));
        const rainStreak =
          nStreak > 0.64 ? ((nStreak - 0.64) / 0.36) * (0.28 + vTopDown * 0.72) * 20 : 0;

        const base = 148 + (nMacro - 0.5) * 20 + (nGrain - 0.5) * 16 - rainStreak;
        const seamMul = Math.min(horizSeam, vertSeam);
        const wetDarken = 1.0 - localWet * 0.44;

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

/** 共有アトラスの TR 象限（チョークボードメニュー）を使った A 型メニュー看板ジオメトリ */
function makeChalkboardBoardGeo(
  x: number,
  y: number,
  z: number,
  ry = 0,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const p = new THREE.PlaneGeometry(0.68, 0.92);
    const uv = p.attributes.uv;
    uv.setXY(0, 0.51, 0.99);
    uv.setXY(1, 0.99, 0.99);
    uv.setXY(2, 0.51, 0.51);
    uv.setXY(3, 0.99, 0.51);
    uv.needsUpdate = true;
    if (side < 0) p.rotateY(Math.PI);
    p.rotateX(side * -0.18);
    p.translate(0, 0.54, side * 0.14);
    parts.push(p);
  }
  const merged = mergeSimpleGeometries(parts, true);
  if (ry !== 0) merged.rotateY(ry);
  merged.translate(x, y, z);
  return merged;
}

/** 看板の立体アルミ額縁フレーム＋スポット照明アーム部品をパーツ配列へ追加する */
function appendSignFrameAndSpots(
  frameParts: THREE.BufferGeometry[],
  bulbParts: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  thick: number,
  facing: '+z' | '-z' | '+x' | '-x',
  spotCount: number,
): void {
  const trim = 0.11;
  const fDepth = thick + 0.08;
  const isZ = facing === '+z' || facing === '-z';
  const dir = facing === '+z' || facing === '+x' ? 1 : -1;

  if (isZ) {
    frameParts.push(makeBox(w + trim * 2, trim, fDepth, x, y + h * 0.5 + trim * 0.5, z));
    frameParts.push(makeBox(w + trim * 2, trim, fDepth, x, y - h * 0.5 - trim * 0.5, z));
    frameParts.push(makeBox(trim, h, fDepth, x - w * 0.5 - trim * 0.5, y, z));
    frameParts.push(makeBox(trim, h, fDepth, x + w * 0.5 + trim * 0.5, y, z));
    for (let i = 0; i < spotCount; i += 1) {
      const t = spotCount === 1 ? 0 : (i / (spotCount - 1) - 0.5) * (w * 0.72);
      const sx = x + t;
      const topY = y + h * 0.5 + trim;
      frameParts.push(makeBox(0.05, 0.05, 0.58, sx, topY + 0.08, z + dir * 0.3));
      frameParts.push(makeCyl(0.07, 0.04, 0.14, 8, sx, topY + 0.01, z + dir * 0.56, dir * 0.45, 0, 0));
      bulbParts.push(makeBox(0.09, 0.04, 0.09, sx, topY - 0.04, z + dir * 0.54));
    }
  } else {
    frameParts.push(makeBox(fDepth, trim, w + trim * 2, x, y + h * 0.5 + trim * 0.5, z));
    frameParts.push(makeBox(fDepth, trim, w + trim * 2, x, y - h * 0.5 - trim * 0.5, z));
    frameParts.push(makeBox(fDepth, h, trim, x, y, z - w * 0.5 - trim * 0.5));
    frameParts.push(makeBox(fDepth, h, trim, x, y, z + w * 0.5 + trim * 0.5));
    for (let i = 0; i < spotCount; i += 1) {
      const t = spotCount === 1 ? 0 : (i / (spotCount - 1) - 0.5) * (w * 0.72);
      const sz = z + t;
      const topY = y + h * 0.5 + trim;
      frameParts.push(makeBox(0.58, 0.05, 0.05, x + dir * 0.3, topY + 0.08, sz));
      frameParts.push(makeCyl(0.07, 0.04, 0.14, 8, x + dir * 0.56, topY + 0.01, sz, 0, 0, -dir * 0.45));
      bulbParts.push(makeBox(0.09, 0.04, 0.09, x + dir * 0.54, topY - 0.04, sz));
    }
  }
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
  // 0. 共有 PBR テクスチャ＆建築マテリアル群（PHASE 6-BAYSIDE-VISUAL 全面リアル化）
  // =========================================================================
  const texBundle = createTakeshibaBaysideTextureBundle(aniso);
  for (let i = 0; i < texBundle.allTextures.length; i += 1) {
    trackTex(texBundle.allTextures[i]);
  }
  const bayWaterNormalTex = trackTex(createBayWaterNormalTexture(aniso));
  const lampHaloTex = trackTex(createSoftHaloTexture());
  const contactAoTex = trackTex(createContactAoTexture());

  // 打ち放し建築コンクリート（水族館・観覧車基礎・灯台）
  const archConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6ebef,
      map: texBundle.archConcrete.map,
      normalMap: texBundle.archConcrete.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.82,
    }),
  );

  // 商業建築タイル／石材パネル外壁（マーケット・カフェ・レストラン・プランター）
  const commercialStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeae2d6,
      map: texBundle.commercialStoneWall.map,
      normalMap: texBundle.commercialStoneWall.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.8,
    }),
  );

  // 落ち着いたダーク御影石・基礎幅木・腰壁（レンガ石材調）
  const darkGraniteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5d646d,
      map: texBundle.commercialStoneWall.map,
      normalMap: texBundle.commercialStoneWall.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.06,
      envMapIntensity: 0.8,
    }),
  );

  // 海辺の木目サイディング・軒天・ルーバー（温かみのある天然シダー材）
  const coastalWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9b896,
      map: texBundle.coastalWoodSiding.map,
      normalMap: texBundle.coastalWoodSiding.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.82,
      metalness: 0.03,
      envMapIntensity: 0.78,
    }),
  );

  const darkTimberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x876246,
      map: texBundle.coastalWoodSiding.map,
      normalMap: texBundle.coastalWoodSiding.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.03,
      envMapIntensity: 0.76,
    }),
  );

  // 立平葺き金属屋根（ダークチャコール・亜鉛チタン調）
  const slateRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5868,
      map: texBundle.standingSeamRoof.map,
      normalMap: texBundle.standingSeamRoof.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.56,
      metalness: 0.52,
      envMapIntensity: 0.88,
    }),
  );

  // マーケット用 銅褐色ブロンズ金属折板屋根（安っぽい単色オレンジを完全脱却）
  const bronzeMetalRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c4a3a,
      map: texBundle.standingSeamRoof.map,
      normalMap: texBundle.standingSeamRoof.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.54,
      metalness: 0.48,
      envMapIntensity: 0.86,
    }),
  );

  // 水族館用 ブラッシュドチタン＆オーシャン亜鉛メタリック屋根
  const aquariumRoofMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x628ea6,
      map: texBundle.standingSeamRoof.map,
      normalMap: texBundle.standingSeamRoof.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.42,
      metalness: 0.64,
      envMapIntensity: 0.92,
    }),
  );

  const steelWhiteMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xd8e0e8,
        roughness: 0.42,
        metalness: 0.62,
      }),
      sharedPbr,
      0.38,
      0.88,
    ),
  );

  const steelNavyMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x223850,
        roughness: 0.44,
        metalness: 0.64,
      }),
      sharedPbr,
      0.42,
      0.86,
    ),
  );

  const castIronMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x29323d,
        roughness: 0.52,
        metalness: 0.7,
      }),
      sharedPbr,
      0.46,
      0.86,
    ),
  );

  const concreteSeawallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb6bfc9,
      map: sharedPbr?.curbColorMap ?? null,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );

  // 建築カーテンウォール＆ショーウィンドウ用 低不透明反射ガラス（transmission 禁止遵守）
  const archClearGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbfe2f5,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.28,
      envMapIntensity: 0.98,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // 水族館カーテンウォール背後の大水槽バックドロップ
  const aquariumTankMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.aquariumTankBackdrop,
      emissiveMap: texBundle.aquariumTankBackdrop,
      roughness: 0.28,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(aquariumTankMat, 0x7dd3fc, 0.24, 1.15);

  const warmWindowGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c7f99,
      emissiveMap: sharedPbr?.buildingWindowEmissiveMap ?? null,
      roughness: 0.16,
      metalness: 0.24,
      envMapIntensity: 0.94,
    }),
  );
  registerNightEmissive(warmWindowGlassMat, 0xffdf9e, 0.05, 1.05);

  const shopWarmGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0d4,
      roughness: 0.3,
      metalness: 0.05,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(shopWarmGlowMat, 0xffd584, 0.22, 1.35);

  // 店内壁（ショーウィンドウ越しに見える温かい商業インテリア）
  const shopInteriorWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0e4d2,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.78,
    }),
  );
  registerNightEmissive(shopInteriorWallMat, 0xffe0ad, 0.08, 0.58);

  // チョークボード用共有アトラスマテリアル
  const chalkboardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.propAtlasMap,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.76,
    }),
  );

  // 施設サインの額縁＆スポットライト共有パーツ（全施設でまとめて 2 DC 化！）
  const allSignFrameParts: THREE.BufferGeometry[] = [];
  const allSignBulbParts: THREE.BufferGeometry[] = [];

  // =========================================================================
  // 1. 地盤・自然石インターロッキング舗装・芝生帯・ウッドデッキ・桟橋・護岸・東京湾水面
  // =========================================================================
  const plazaBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xddd7cc,
      map: texBundle.stonePaving.map,
      normalMap: texBundle.stonePaving.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.8,
    }),
  );

  // FIX-BAYSIDE-QUALITY1 保護: ウッドデッキ直下の重なり天面を完全排除（Y=-0.10 止め）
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
  addLandBox(landParts, -74.0, 74.0, -44.0, -22.0, underDeckTopY, underDeckH);
  addLandBox(landParts, 60.0, 74.0, -22.0, 59.0, underDeckTopY, underDeckH);
  const landMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(landParts, true)),
    plazaBaseMat,
  );
  landMesh.name = 'TakeshibaLandApron';
  landMesh.castShadow = false;
  landMesh.receiveShadow = true;
  group.add(landMesh);

  // 中央メインストリート＆駅前広場の暖色砂岩アシュラー舗装
  const boulevardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6dfd4,
      map: texBundle.boulevardPaving,
      normalMap: texBundle.stonePaving.normalMap,
      normalScale: new THREE.Vector2(0.56, 0.56),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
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

  // 海辺の緑地帯・芝生ポケット（元の街共有 createRealisticLawnPbr を再利用＋御影石縁石境界！）
  const lawnPbr = createRealisticLawnPbr(aniso, 6, 10);
  for (let i = 0; i < lawnPbr.textures.length; i += 1) {
    trackTex(lawnPbr.textures[i]);
  }
  const greenPatchMat = trackMat(lawnPbr.material);
  greenPatchMat.envMapIntensity = 0.76;
  greenPatchMat.polygonOffset = true;
  greenPatchMat.polygonOffsetFactor = -1;
  greenPatchMat.polygonOffsetUnits = -1;

  const greenParts: THREE.BufferGeometry[] = [];
  const curbBorderParts: THREE.BufferGeometry[] = [];
  for (const r of TAKESHIBA_GREEN_PATCHES) {
    const w = r.maxX - r.minX;
    const d = r.maxZ - r.minZ;
    const cx = (r.minX + r.maxX) * 0.5;
    const cz = (r.minZ + r.maxZ) * 0.5;
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(cx, TAKESHIBA_BASE_GROUND_Y + 0.012, cz);
    greenParts.push(g);

    // 芝生帯を囲む低い御影石見切り縁石（段差を視覚的に明瞭化）
    const cy = TAKESHIBA_BASE_GROUND_Y + 0.04;
    curbBorderParts.push(makeBox(w + 0.24, 0.08, 0.16, cx, cy, r.minZ));
    curbBorderParts.push(makeBox(w + 0.24, 0.08, 0.16, cx, cy, r.maxZ));
    curbBorderParts.push(makeBox(0.16, 0.08, d, r.minX, cy, cz));
    curbBorderParts.push(makeBox(0.16, 0.08, d, r.maxX, cy, cz));
  }
  // メインストリート左右の見切り石帯
  curbBorderParts.push(
    makeBox(
      0.22,
      0.03,
      clippedBoulevardRect.maxZ - clippedBoulevardRect.minZ,
      clippedBoulevardRect.minX - 0.11,
      TAKESHIBA_BASE_GROUND_Y + 0.014,
      (clippedBoulevardRect.minZ + clippedBoulevardRect.maxZ) * 0.5,
    ),
  );
  curbBorderParts.push(
    makeBox(
      0.22,
      0.03,
      clippedBoulevardRect.maxZ - clippedBoulevardRect.minZ,
      clippedBoulevardRect.maxX + 0.11,
      TAKESHIBA_BASE_GROUND_Y + 0.014,
      (clippedBoulevardRect.minZ + clippedBoulevardRect.maxZ) * 0.5,
    ),
  );

  const greenMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(greenParts, true)),
    greenPatchMat,
  );
  greenMesh.name = 'TakeshibaGreenPatches';
  greenMesh.receiveShadow = true;
  group.add(greenMesh);

  const curbBorderMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(curbBorderParts, true)),
    concreteSeawallMat,
  );
  curbBorderMesh.name = 'TakeshibaGraniteBorders';
  curbBorderMesh.receiveShadow = true;
  group.add(curbBorderMesh);

  // ウッドデッキ（北岸・東岸）＆ 船着き場桟橋（Pier）512px リアル板目＋法線＋ビス頭 PBR
  const boardwalkDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8b490,
      map: texBundle.woodDeck.map,
      normalMap: texBundle.woodDeck.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.8,
      metalness: 0.04,
      envMapIntensity: 0.82,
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

  // ウッドデッキ・桟橋の海側端部 金属縁取りトリム（面一・貫通ゼロ）
  const deckTrimParts: THREE.BufferGeometry[] = [
    // 北岸海側縁取り（桟橋開口を分割）
    makeBox(56.0, 0.17, 0.14, -46.0, TAKESHIBA_BOARDWALK_Y - 0.084, -44.02),
    makeBox(70.0, 0.17, 0.14, 39.0, TAKESHIBA_BOARDWALK_Y - 0.084, -44.02),
    // 東岸海側縁取り
    makeBox(0.14, 0.17, 103.0, 74.02, TAKESHIBA_BOARDWALK_Y - 0.084, 7.5),
    // 桟橋 3 辺の鋼製エッジビーム
    makeBox(0.18, 0.35, pierD, TAKESHIBA_PIER_RECT.minX - 0.04, TAKESHIBA_PIER_Y - 0.174, pierCz),
    makeBox(0.18, 0.35, pierD, TAKESHIBA_PIER_RECT.maxX + 0.04, TAKESHIBA_PIER_Y - 0.174, pierCz),
    makeBox(pierW + 0.24, 0.35, 0.18, pierCx, TAKESHIBA_PIER_Y - 0.174, TAKESHIBA_PIER_RECT.minZ - 0.04),
  ];
  const deckTrimMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(deckTrimParts, true)),
    castIronMat,
  );
  deckTrimMesh.name = 'TakeshibaDeckSteelEdgeTrim';
  deckTrimMesh.receiveShadow = true;
  group.add(deckTrimMesh);

  // FIX-BAYSIDE-QUALITY1 保護: 護岸笠石＋桟橋下コンクリート杭（上面 Y=-0.23m 止め）
  const copingTopY = TAKESHIBA_BOARDWALK_Y - 0.014;
  const copingH = 0.42;
  const copingCy = copingTopY - copingH * 0.5;
  const seawallParts: THREE.BufferGeometry[] = [
    makeBox(57.0, copingH, 0.44, -46.5, copingCy, -44.22),
    makeBox(70.44, copingH, 0.44, 39.22, copingCy, -44.22),
    makeBox(0.44, copingH, 103.0, 74.22, copingCy, 7.5),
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

  // 東京湾の波アニメ海面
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
  // 2. 回る大観覧車（鋼鉄トラス・コンクリート段台座・窓枠付きゴンドラ＋夜間イルミ）
  // =========================================================================
  const fw = TAKESHIBA_FERRIS_WHEEL_SPEC;
  const ferrisGroup = new THREE.Group();
  ferrisGroup.name = 'TakeshibaFerrisWheel';
  ferrisGroup.position.set(fw.centerX, fw.baseY, fw.centerZ);
  ferrisGroup.rotation.y = fw.rotationY;
  group.add(ferrisGroup);

  // コンクリート打ち放し段状台座＋階段ステップ＋搭乗棟外壁
  const ferrisBaseParts: THREE.BufferGeometry[] = [
    makeBox(18.8, 0.65, 14.0, 0, 0.325, 0),
    makeBox(15.6, 0.28, 10.8, 0, 0.79, 0),
    // 搭乗スロープ階段段差
    makeBox(4.8, 0.22, 0.9, -5.2, 0.11, 7.35),
    makeBox(4.8, 0.44, 0.9, -5.2, 0.22, 6.65),
    // 搭乗ゲート棟コンクリート躯体
    makeBox(7.0, 3.65, 4.3, -5.2, 2.55, 3.8),
  ];
  const ferrisBaseMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(ferrisBaseParts, true)),
    archConcreteMat,
  );
  ferrisBaseMesh.receiveShadow = true;
  ferrisGroup.add(ferrisBaseMesh);

  // 搭乗棟の木目庇軒天・ダーク金属屋根・アルミ窓枠＋台座転落防止柵＋支柱アンカーシュー
  const ferrisTrimMetalParts: THREE.BufferGeometry[] = [
    makeBox(7.8, 0.26, 5.1, -5.2, 4.5, 3.9),
    // 搭乗棟正面の窓マリオン
    makeBox(5.6, 0.1, 0.14, -5.2, 3.55, 6.0),
    makeBox(5.6, 0.1, 0.14, -5.2, 1.35, 6.0),
    makeBox(0.1, 2.25, 0.14, -7.9, 2.45, 6.0),
    makeBox(0.1, 2.25, 0.14, -6.1, 2.45, 6.0),
    makeBox(0.1, 2.25, 0.14, -4.3, 2.45, 6.0),
    makeBox(0.1, 2.25, 0.14, -2.5, 2.45, 6.0),
    // 台座外周安全手すり
    makeBox(18.6, 0.08, 0.08, 0, 1.55, -6.8),
    makeBox(0.08, 0.08, 13.6, 9.2, 1.55, 0),
    makeBox(0.08, 0.08, 13.6, -9.2, 1.55, 0),
  ];
  const legSpreadX = 7.4;
  const legSpreadZ = 2.6;
  const hubY = fw.hubHeight;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Aフレーム支柱根元の重厚な鋼製ボルトアンカーシュー
      ferrisTrimMetalParts.push(
        makeBox(1.55, 0.55, 1.45, sx * legSpreadX, 0.88, sz * (legSpreadZ + 1.4)),
      );
      ferrisTrimMetalParts.push(
        makeBox(1.82, 0.14, 1.72, sx * legSpreadX, 0.68, sz * (legSpreadZ + 1.4)),
      );
    }
  }
  // ハブ軸受けフランジハウジング
  ferrisTrimMetalParts.push(
    makeCyl(1.95, 1.95, 0.45, 16, 0, hubY, -2.05, Math.PI * 0.5, 0, 0),
    makeCyl(1.95, 1.95, 0.45, 16, 0, hubY, 2.05, Math.PI * 0.5, 0, 0),
  );
  ferrisGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(ferrisTrimMetalParts, true)), castIronMat),
  );

  // 搭乗棟の暖かい窓面＋軒天
  ferrisGroup.add(
    new THREE.Mesh(trackGeo(makeBox(5.4, 2.1, 0.12, -5.2, 2.45, 5.95)), warmWindowGlassMat),
  );
  ferrisGroup.add(
    new THREE.Mesh(trackGeo(makeBox(7.5, 0.08, 4.8, -5.2, 4.35, 3.9)), coastalWoodMat),
  );

  // Aフレーム鋼鉄支柱4本＋二段クロス梁＋斜めトラスブレース
  const legParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const start = new THREE.Vector3(sx * legSpreadX, 0.85, sz * (legSpreadZ + 1.4));
      const end = new THREE.Vector3(0, hubY, sz * 1.45);
      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
      const cyl = new THREE.CylinderGeometry(0.4, 0.58, len, 12);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir.clone().normalize(),
      );
      cyl.applyQuaternion(q);
      cyl.translate(mid.x, mid.y, mid.z);
      legParts.push(cyl);
    }
    // 2段水平クロス梁＆斜め補強ブレース
    legParts.push(makeBox(0.36, 0.36, 5.6, sx * 4.5, hubY * 0.38, 0));
    legParts.push(makeBox(0.32, 0.32, 4.3, sx * 2.4, hubY * 0.68, 0));
    legParts.push(makeBox(0.24, 0.24, 6.2, sx * 3.45, hubY * 0.53, 0, 0.62, 0, 0));
    legParts.push(makeBox(0.24, 0.24, 6.2, sx * 3.45, hubY * 0.53, 0, -0.62, 0, 0));
  }
  legParts.push(makeCyl(1.45, 1.45, 4.6, 16, 0, hubY, 0, Math.PI * 0.5, 0, 0));
  const ferrisLegsMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(legParts, true)),
    steelWhiteMat,
  );
  ferrisGroup.add(ferrisLegsMesh);

  // 観覧車看板（立体額縁＆スポットライト付き）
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
      roughness: 0.34,
      metalness: 0.1,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(ferrisSignMat, 0xffffff, 0.2, 0.95);
  const ferrisSignMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.6, 1.9, 0.22)),
    ferrisSignMat,
  );
  ferrisSignMesh.position.set(-5.2, 5.45, 5.98);
  ferrisGroup.add(ferrisSignMesh);

  const ferrisSignFrameParts: THREE.BufferGeometry[] = [];
  const ferrisSignBulbParts: THREE.BufferGeometry[] = [];
  appendSignFrameAndSpots(ferrisSignFrameParts, ferrisSignBulbParts, -5.2, 5.45, 5.98, 6.6, 1.9, 0.22, '+z', 3);
  ferrisGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(ferrisSignFrameParts, true)), castIronMat),
  );
  ferrisGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(ferrisSignBulbParts, true)), shopWarmGlowMat),
  );

  // 回転ホイール本体（二重外リム＋内トラスリング＋斜めウェブ材＋16 スポーク 1 DC）
  const wheelRotorGroup = new THREE.Group();
  wheelRotorGroup.name = 'FerrisWheelRotor';
  wheelRotorGroup.position.set(0, hubY, 0);
  ferrisGroup.add(wheelRotorGroup);

  const rimParts: THREE.BufferGeometry[] = [];
  for (const rz of [-1.08, 1.08]) {
    const outerRing = new THREE.TorusGeometry(fw.wheelRadius, 0.3, 8, 48);
    outerRing.translate(0, 0, rz);
    rimParts.push(outerRing);

    const innerRing = new THREE.TorusGeometry(fw.wheelRadius * 0.74, 0.2, 8, 40);
    innerRing.translate(0, 0, rz);
    rimParts.push(innerRing);

    const hubRing = new THREE.TorusGeometry(fw.wheelRadius * 0.24, 0.2, 8, 24);
    hubRing.translate(0, 0, rz);
    rimParts.push(hubRing);
  }
  const innerR = fw.wheelRadius * 0.74;
  for (let i = 0; i < fw.gondolaCount; i += 1) {
    const angle = (i / fw.gondolaCount) * Math.PI * 2;
    const nextAngle = ((i + 0.5) / fw.gondolaCount) * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (const rz of [-1.08, 1.08]) {
      const spoke = new THREE.CylinderGeometry(0.11, 0.11, fw.wheelRadius, 6);
      spoke.rotateZ(angle - Math.PI * 0.5);
      spoke.translate(ca * fw.wheelRadius * 0.5, sa * fw.wheelRadius * 0.5, rz);
      rimParts.push(spoke);

      // 外輪〜内輪のトラス斜材
      const p0x = ca * innerR;
      const p0y = sa * innerR;
      const p1x = Math.cos(nextAngle) * fw.wheelRadius;
      const p1y = Math.sin(nextAngle) * fw.wheelRadius;
      const dLen = Math.hypot(p1x - p0x, p1y - p0y);
      const dAng = Math.atan2(p1y - p0y, p1x - p0x);
      rimParts.push(
        makeCyl(0.07, 0.07, dLen, 5, (p0x + p1x) * 0.5, (p0y + p1y) * 0.5, rz, 0, 0, dAng - Math.PI * 0.5),
      );
    }
    rimParts.push(
      makeCyl(0.11, 0.11, 2.24, 6, ca * fw.wheelRadius, sa * fw.wheelRadius, 0, Math.PI * 0.5, 0, 0),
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
      const rz = side === 0 ? -1.3 : 1.3;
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

  // モダンパノラマゴンドラ 16 基（メタリックボディ 1 DC ＋ 鋼製窓枠 1 DC ＋ パノラマガラス 1 DC）
  const gondolaBodyGeo = trackGeo(
    mergeSimpleGeometries(
      [
        // 丸み屋根キャップ＋ベンチレーター
        makeCyl(0.76, 1.12, 0.38, 10, 0, -1.2, 0),
        makeCyl(0.32, 0.42, 0.14, 8, 0, -0.96, 0),
        // 下部ボディシェル（わずかにテーパーさせた現代ゴンドラ造形）
        makeCyl(1.16, 1.0, 0.96, 8, 0, -2.62, 0, 0, Math.PI * 0.125, 0),
      ],
      true,
    ),
  );
  const gondolaFrameGeo = trackGeo(
    mergeSimpleGeometries(
      [
        // 吊り下げヨーク＆ハンガーバー
        makeBox(0.18, 0.98, 0.18, 0, -0.52, 0),
        makeBox(0.65, 0.12, 0.34, 0, -0.98, 0),
        // 上下窓枠リング＆4隅ピラー
        makeCyl(1.14, 1.14, 0.08, 8, 0, -1.39, 0, 0, Math.PI * 0.125, 0),
        makeCyl(1.16, 1.16, 0.08, 8, 0, -2.14, 0, 0, Math.PI * 0.125, 0),
        makeBox(0.08, 0.78, 0.08, -0.78, -1.77, -0.78),
        makeBox(0.08, 0.78, 0.08, 0.78, -1.77, -0.78),
        makeBox(0.08, 0.78, 0.08, -0.78, -1.77, 0.78),
        makeBox(0.08, 0.78, 0.08, 0.78, -1.77, 0.78),
      ],
      true,
    ),
  );
  const gondolaGlassGeo = trackGeo(
    makeCyl(1.09, 1.12, 0.74, 8, 0, -1.77, 0, 0, Math.PI * 0.125, 0),
  );

  const gondolaBodyMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.32,
        metalness: 0.42,
      }),
      sharedPbr,
      0.22,
      0.9,
    ),
  );
  const gondolaGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbce3fa,
      roughness: 0.12,
      metalness: 0.32,
      envMapIntensity: 0.96,
    }),
  );
  registerNightEmissive(gondolaGlassMat, 0xffe4a8, 0.04, 0.95);

  const gondolaBodyInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(gondolaBodyGeo, gondolaBodyMat, fw.gondolaCount);
  const gondolaFrameInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(gondolaFrameGeo, castIronMat, fw.gondolaCount);
  const gondolaGlassInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(gondolaGlassGeo, gondolaGlassMat, fw.gondolaCount);
  gondolaBodyInst.castShadow = false;
  gondolaFrameInst.castShadow = false;
  gondolaGlassInst.castShadow = false;
  // 落ち着いた現代的ゴンドラメタリック色
  const gondolaPalette = [
    0xd44a5c, 0xd97336, 0xc9a336, 0x2f9968, 0x228ca8, 0x3b6dc4, 0x7e52b8, 0xc7528a,
  ];
  for (let i = 0; i < fw.gondolaCount; i += 1) {
    _gondolaColor.setHex(gondolaPalette[i % gondolaPalette.length]);
    gondolaBodyInst.setColorAt(i, _gondolaColor);
  }
  if (gondolaBodyInst.instanceColor) gondolaBodyInst.instanceColor.needsUpdate = true;
  ferrisGroup.add(gondolaBodyInst, gondolaFrameInst, gondolaGlassInst);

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
      gondolaFrameInst.setMatrixAt(i, _gondolaDummy.matrix);
      gondolaGlassInst.setMatrixAt(i, _gondolaDummy.matrix);
    }
    gondolaBodyInst.instanceMatrix.needsUpdate = true;
    gondolaFrameInst.instanceMatrix.needsUpdate = true;
    gondolaGlassInst.instanceMatrix.needsUpdate = true;
  };
  updateFerrisGondolas(0);

  // =========================================================================
  // 3. 「たけしば すいぞくかん」リアル現代臨海建築 ＋ 屋外イルカ＆クジラ水槽モニュメント
  // =========================================================================
  const aqGroup = new THREE.Group();
  aqGroup.name = 'TakeshibaAquarium';
  aqGroup.position.set(-44.0, TAKESHIBA_BASE_GROUND_Y, -5.0);
  group.add(aqGroup);

  // 3-A. コンクリート打ち放し躯体・左右ウイングフィン・エントランスピロティ柱列
  const aqConcreteParts: THREE.BufferGeometry[] = [
    // メイン奥側躯体（正面ガラスカーテンウォールの後ろ 1.8m を空けて立体奥行きを確保）
    makeBox(33.2, 9.2, 17.6, 0, 4.6, -1.8),
    // 上層展望ギャラリー躯体
    makeBox(22.4, 3.2, 12.6, 0, 10.6, -2.1),
    // 左右の重厚な斜めカット・建築コンクリートフィン壁
    makeBox(3.4, 9.5, 4.4, -14.8, 4.75, 8.9),
    makeBox(3.4, 9.5, 4.4, 14.8, 4.75, 8.9),
    // ピロティ大庇の下部基礎ステップ＆左右の対柱（4本柱列）
    makeBox(15.6, 0.24, 3.6, 0, 0.12, 9.7),
    makeCyl(0.32, 0.38, 4.5, 12, -6.2, 2.35, 10.55),
    makeCyl(0.32, 0.38, 4.5, 12, -3.4, 2.35, 10.55),
    makeCyl(0.32, 0.38, 4.5, 12, 3.4, 2.35, 10.55),
    makeCyl(0.32, 0.38, 4.5, 12, 6.2, 2.35, 10.55),
  ];
  const aqConcreteMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(aqConcreteParts, true)),
    archConcreteMat,
  );
  aqConcreteMesh.receiveShadow = true;
  aqGroup.add(aqConcreteMesh);

  // 3-B. 御影石基礎幅木・ピロティ柱台座・東側海望テラス段差
  const aqGraniteParts: THREE.BufferGeometry[] = [
    makeBox(33.8, 0.65, 20.6, 0, 0.325, -0.6),
    makeBox(3.65, 0.85, 4.65, -14.8, 0.425, 8.9),
    makeBox(3.65, 0.85, 4.65, 14.8, 0.425, 8.9),
    makeCyl(0.5, 0.56, 0.5, 12, -6.2, 0.25, 10.55),
    makeCyl(0.5, 0.56, 0.5, 12, -3.4, 0.25, 10.55),
    makeCyl(0.5, 0.56, 0.5, 12, 3.4, 0.25, 10.55),
    makeCyl(0.5, 0.56, 0.5, 12, 6.2, 0.25, 10.55),
  ];
  const aqGraniteMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(aqGraniteParts, true)),
    darkGraniteMat,
  );
  aqGraniteMesh.receiveShadow = true;
  aqGroup.add(aqGraniteMesh);

  // 3-C. 立体曲線メタリック大波屋根（薄いアーチシェル＋構造リブトラス＋木目軒天）
  const waveArchShape = new THREE.Shape();
  const waveSegs = 28;
  for (let i = 0; i <= waveSegs; i += 1) {
    const t = i / waveSegs;
    const wx = -18.2 + t * 36.4;
    const wyTop = 1.6 + Math.sin(t * Math.PI * 3.0) * 0.72 + Math.sin(t * Math.PI) * 1.45;
    if (i === 0) waveArchShape.moveTo(wx, wyTop);
    else waveArchShape.lineTo(wx, wyTop);
  }
  for (let i = waveSegs; i >= 0; i -= 1) {
    const t = i / waveSegs;
    const wx = -18.2 + t * 36.4;
    const wyBot = 1.05 + Math.sin(t * Math.PI * 3.0) * 0.72 + Math.sin(t * Math.PI) * 1.45;
    waveArchShape.lineTo(wx, wyBot);
  }
  waveArchShape.closePath();
  const waveShellGeo = new THREE.ExtrudeGeometry(waveArchShape, {
    depth: 22.6,
    bevelEnabled: false,
  });
  waveShellGeo.translate(0, 11.45, -11.4);

  const aqRoofMetalParts: THREE.BufferGeometry[] = [
    waveShellGeo,
    // エントランス大庇（スリムなメタリック水平キャンチレバー）
    makeBox(15.6, 0.44, 4.0, 0, 4.82, 9.6),
    // 各層メタリック庇・水平コーニス帯
    makeBox(34.2, 0.42, 20.8, 0, 9.25, -0.7),
    makeBox(23.2, 0.36, 14.2, 0, 12.15, -1.8),
  ];
  aqGroup.add(
    new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(aqRoofMetalParts, true)),
      aquariumRoofMetalMat,
    ),
  );

  // エントランス大庇裏の木目軒天（温かみのある現代日本公共建築テイスト）
  aqGroup.add(
    new THREE.Mesh(trackGeo(makeBox(14.8, 0.08, 3.4, 0, 4.58, 9.5)), coastalWoodMat),
  );

  // 3-D. 大型ガラスカーテンウォール（アルミ縦横マリオン枠＋奥行き大水槽＋低不透明反射ガラス）
  const aqMullionParts: THREE.BufferGeometry[] = [];
  // 正面カーテンウォール 縦マリオン 11 本＋横トランサム 4 段
  for (let i = -5; i <= 5; i += 1) {
    aqMullionParts.push(makeBox(0.14, 8.2, 0.24, i * 2.55, 4.85, 8.88));
  }
  for (const ty of [0.85, 2.85, 4.85, 6.85, 8.85]) {
    aqMullionParts.push(makeBox(26.2, 0.14, 0.24, 0, ty, 8.88));
  }
  // 中央エントランス自動ドアフレーム
  aqMullionParts.push(
    makeBox(0.16, 2.8, 0.3, -2.55, 1.5, 9.02),
    makeBox(0.16, 2.8, 0.3, 2.55, 1.5, 9.02),
    makeBox(5.26, 0.18, 0.3, 0, 2.88, 9.02),
  );
  // 上層展望デッキガラス枠
  for (let i = -4; i <= 4; i += 1) {
    aqMullionParts.push(makeBox(0.12, 2.4, 0.2, i * 2.25, 10.65, 4.35));
  }
  aqMullionParts.push(makeBox(18.6, 0.12, 0.2, 0, 11.82, 4.35));
  // 屋根下構造アーチ支柱列（ピロティ上・波屋根支持）
  for (const rx of [-14.0, -7.0, 0, 7.0, 14.0]) {
    aqMullionParts.push(makeCyl(0.18, 0.2, 2.2, 8, rx, 11.2, 8.6));
    aqMullionParts.push(makeCyl(0.18, 0.2, 2.2, 8, rx, 11.2, -10.2));
  }
  // 東側・北側海望ガラス帯のマリオン
  for (let z = -7.5; z <= 5.5; z += 2.6) {
    aqMullionParts.push(makeBox(0.22, 5.8, 0.12, 16.65, 4.8, z));
  }
  aqMullionParts.push(
    makeBox(0.22, 0.14, 13.6, 16.65, 1.95, -1.0),
    makeBox(0.22, 0.14, 13.6, 16.65, 4.8, -1.0),
    makeBox(0.22, 0.14, 13.6, 16.65, 7.65, -1.0),
  );
  for (let x = -12.0; x <= 12.0; x += 3.0) {
    aqMullionParts.push(makeBox(0.12, 5.4, 0.22, x, 4.9, -10.65));
  }
  aqMullionParts.push(
    makeBox(24.4, 0.14, 0.22, 0, 2.25, -10.65),
    makeBox(24.4, 0.14, 0.22, 0, 4.9, -10.65),
    makeBox(24.4, 0.14, 0.22, 0, 7.55, -10.65),
  );
  // 館内アトリウムの奥行きスラブ＆内部柱（ガラス越しに透けて見える構造）
  aqMullionParts.push(makeBox(25.2, 0.35, 1.8, 0, 4.65, 7.8));
  aqGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(aqMullionParts, true)), steelNavyMat),
  );

  // 奥行き大水槽バックドロップ（ガラス面より 1.6m 奥へ配置し立体視差を生む）
  const aqTankBackdropParts: THREE.BufferGeometry[] = [];
  const frontTank = new THREE.PlaneGeometry(25.4, 8.0);
  frontTank.translate(0, 4.8, 7.15);
  aqTankBackdropParts.push(frontTank);
  const upperTank = new THREE.PlaneGeometry(18.0, 2.3);
  upperTank.translate(0, 10.6, 3.85);
  aqTankBackdropParts.push(upperTank);
  const eastTank = new THREE.PlaneGeometry(13.2, 5.5);
  eastTank.rotateY(Math.PI * 0.5);
  eastTank.translate(16.05, 4.8, -1.0);
  aqTankBackdropParts.push(eastTank);
  const northTank = new THREE.PlaneGeometry(23.8, 5.2);
  northTank.rotateY(Math.PI);
  northTank.translate(0, 4.9, -10.1);
  aqTankBackdropParts.push(northTank);
  aqGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(aqTankBackdropParts, true)), aquariumTankMat),
  );

  // 表層カーテンウォール低不透明反射ガラス（大水槽の奥行きを透過させつつ青空を反射）
  const aqGlassParts: THREE.BufferGeometry[] = [
    makeBox(25.8, 8.0, 0.06, 0, 4.85, 8.85),
    makeBox(18.2, 2.35, 0.06, 0, 10.65, 4.32),
    makeBox(0.06, 5.6, 13.4, 16.62, 4.8, -1.0),
    makeBox(24.0, 5.2, 0.06, 0, 4.9, -10.62),
  ];
  const aqGlassMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(aqGlassParts, true)),
    archClearGlassMat,
  );
  aqGlassMesh.renderOrder = 2;
  aqGroup.add(aqGlassMesh);

  // エントランス庇ダウンライト＆柱根元夜間アップライト
  const aqLightParts: THREE.BufferGeometry[] = [];
  for (let lx = -5.6; lx <= 5.6; lx += 2.8) {
    aqLightParts.push(makeCyl(0.16, 0.16, 0.06, 8, lx, 4.53, 9.8));
  }
  for (const cx of [-6.2, -3.4, 3.4, 6.2]) {
    aqLightParts.push(makeCyl(0.42, 0.44, 0.06, 10, cx, 0.52, 10.55));
  }
  aqGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(aqLightParts, true)), shopWarmGlowMat),
  );

  // 「たけしば すいぞくかん」立体額縁サイン＋スポットライト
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
      roughness: 0.32,
      metalness: 0.1,
      envMapIntensity: 0.85,
    }),
  );
  registerNightEmissive(aqSignMat, 0xffffff, 0.22, 1.0);
  const aqSignMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(11.6, 2.45, 0.26)),
    aqSignMat,
  );
  aqSignMesh.position.set(0, 6.35, 11.15);
  aqGroup.add(aqSignMesh);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, -44.0, TAKESHIBA_BASE_GROUND_Y + 6.35, 6.15, 11.6, 2.45, 0.26, '+z', 4);

  // 水族館エントランス脇の自立式案内板（ショー時刻・館内ガイド、既存建物コライダー内側で導線非干渉）
  const aqGuideTex = trackTex(
    createBaysideSignTexture(
      'すいぞくかん ごあんない',
      'イルカショー 11:00 / 14:00・だいすいそう 2F',
      '#082f49',
      '#38bdf8',
      '#e0f2fe',
      aniso,
      'aquarium',
    ),
  );
  const aqGuideMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: aqGuideTex,
      emissiveMap: aqGuideTex,
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(aqGuideMat, 0xffffff, 0.16, 0.9);
  aqGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeBox(2.8, 0.16, 0.44, -9.8, 0.08, 10.65),
            makeCyl(0.055, 0.065, 2.15, 8, -11.0, 1.15, 10.65),
            makeCyl(0.055, 0.065, 2.15, 8, -8.6, 1.15, 10.65),
          ],
          true,
        ),
      ),
      steelNavyMat,
    ),
  );
  const aqGuideFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.6, 1.02, 0.14)),
    aqGuideMat,
  );
  aqGuideFace.position.set(-9.8, 1.72, 10.65);
  aqGroup.add(aqGuideFace);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, -53.8, TAKESHIBA_BASE_GROUND_Y + 1.72, 5.65, 2.6, 1.02, 0.14, '+z', 2);

  // 屋外展示プール＆イルカ・クジラモニュメント（水族館正面 (-44, +15)）
  const monGroup = new THREE.Group();
  monGroup.name = 'TakeshibaAquariumMonument';
  monGroup.position.set(-44.0, TAKESHIBA_BASE_GROUND_Y, 15.0);
  group.add(monGroup);

  const poolRimParts: THREE.BufferGeometry[] = [
    makeBox(10.8, 0.86, 0.68, 0, 0.43, -3.1),
    makeBox(10.8, 0.86, 0.68, 0, 0.43, 3.1),
    makeBox(0.68, 0.86, 6.88, -5.06, 0.43, 0),
    makeBox(0.68, 0.86, 6.88, 5.06, 0.43, 0),
    // 笠石オーバーハング
    makeBox(11.0, 0.12, 0.82, 0, 0.9, -3.1),
    makeBox(11.0, 0.12, 0.82, 0, 0.9, 3.1),
    makeBox(0.82, 0.12, 7.02, -5.06, 0.9, 0),
    makeBox(0.82, 0.12, 7.02, 5.06, 0.9, 0),
  ];
  const poolRimMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(poolRimParts, true)),
    commercialStoneMat,
  );
  poolRimMesh.receiveShadow = true;
  monGroup.add(poolRimMesh);

  // 中央多段岩礁台座（御影石質感）
  const rockParts: THREE.BufferGeometry[] = [
    makeCyl(1.65, 2.25, 0.72, 10, 0, 0.36, 0),
    makeCyl(1.15, 1.58, 0.56, 9, -0.35, 0.88, -0.15),
    makeCyl(0.75, 1.1, 0.44, 8, 1.45, 0.65, 0.35),
  ];
  monGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(rockParts, true)), darkGraniteMat),
  );

  // 屋外展示水槽のターコイズ水面
  const poolWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0891b2,
      normalMap: bayWaterNormalTex,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.14,
      metalness: 0.14,
      envMapIntensity: 0.94,
    }),
  );
  registerNightEmissive(poolWaterMat, 0x22d3ee, 0.08, 0.72);
  monGroup.add(new THREE.Mesh(trackGeo(makeBox(9.44, 0.12, 5.54, 0, 0.74, 0)), poolWaterMat));

  // パティナ調メタリック・クジラ＆跳ねるイルカ彫刻（高質感ブロンズブルー仕上げ）
  const marineSculptMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x3b8aa8,
        roughness: 0.34,
        metalness: 0.68,
      }),
      sharedPbr,
      0.28,
      0.92,
    ),
  );
  const marineSculptParts: THREE.BufferGeometry[] = [];
  const whaleBody = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, -1.9),
      new THREE.Vector2(0.45, -1.55),
      new THREE.Vector2(0.86, -0.75),
      new THREE.Vector2(0.92, 0.25),
      new THREE.Vector2(0.64, 1.25),
      new THREE.Vector2(0.24, 1.85),
      new THREE.Vector2(0.01, 2.1),
    ],
    16,
  );
  whaleBody.rotateZ(Math.PI * 0.42);
  whaleBody.translate(-0.7, 2.15, -0.2);
  marineSculptParts.push(whaleBody);
  marineSculptParts.push(makeBox(0.18, 0.9, 1.55, 1.1, 1.75, -0.2, 0, 0, 0.45));
  marineSculptParts.push(makeBox(0.95, 0.16, 0.65, -0.6, 1.65, 0.78, 0.32, 0.2, 0));
  marineSculptParts.push(makeBox(0.95, 0.16, 0.65, -0.6, 1.65, -1.18, -0.32, -0.2, 0));

  const dolphinBody = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, -1.1),
      new THREE.Vector2(0.26, -0.75),
      new THREE.Vector2(0.38, 0.0),
      new THREE.Vector2(0.24, 0.75),
      new THREE.Vector2(0.08, 1.15),
      new THREE.Vector2(0.01, 1.3),
    ],
    14,
  );
  dolphinBody.rotateZ(-Math.PI * 0.34);
  dolphinBody.translate(2.15, 3.05, 0.45);
  marineSculptParts.push(dolphinBody);
  marineSculptParts.push(makeBox(0.14, 0.45, 0.75, 1.15, 2.48, 0.45, 0, 0, -0.5));
  monGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(marineSculptParts, true)), marineSculptMat),
  );

  // =========================================================================
  // 4. おみやげ「たけしばマーケット」（現代日本の臨海商業建築へ全面刷新）
  //    座標 (-44, 35.5) / コライダー X∈[-57,-31], Z∈[28,43]
  //    店頭店員 (-30.15, 37.6) = ローカル (13.85, 2.10) と完全非干渉！
  // =========================================================================
  const mktGroup = new THREE.Group();
  mktGroup.name = 'TakeshibaSouvenirMarket';
  mktGroup.position.set(-44.0, TAKESHIBA_BASE_GROUND_Y, 35.5);
  group.add(mktGroup);

  // 4-A. 基礎コンクリート幅木＆石材腰壁（ダーク御影石）
  const mktPlinthParts: THREE.BufferGeometry[] = [
    makeBox(25.8, 0.3, 14.8, 0, 0.15, 0),
    // 北・西の腰壁
    makeBox(25.6, 0.92, 0.32, 0, 0.62, -7.15),
    makeBox(0.32, 0.92, 14.6, -12.65, 0.62, 0),
    // 東・南ショーウィンドウ下の腰壁
    makeBox(0.34, 0.72, 14.5, 12.62, 0.5, 0),
    makeBox(25.4, 0.72, 0.34, 0, 0.5, 7.12),
  ];
  const mktPlinthMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktPlinthParts, true)),
    darkGraniteMat,
  );
  mktPlinthMesh.receiveShadow = true;
  mktGroup.add(mktPlinthMesh);

  // 4-B. タイル目地石材パネル外壁（東・南に 1.3m 奥行きのある凹型ショーウィンドウベイを形成）
  const mktWallParts: THREE.BufferGeometry[] = [
    // 建物コア（東 x=+11.35、南 z=+5.85 で止めてショーウィンドウ空間を確保）
    makeBox(24.05, 5.9, 13.05, -0.68, 3.15, -0.68),
    // 東側上部ファサード帯（y=3.55..6.1）＋左右コーナー壁
    makeBox(1.5, 2.55, 14.4, 12.0, 4.82, 0),
    makeBox(1.5, 3.55, 1.65, 12.0, 1.85, -6.38),
    makeBox(1.5, 3.55, 1.65, 12.0, 1.85, 6.38),
    // 南側上部ファサード帯（y=3.55..6.1）＋左右コーナー壁
    makeBox(25.4, 2.55, 1.5, 0, 4.82, 6.45),
    makeBox(3.8, 3.55, 1.5, -10.8, 1.85, 6.45),
    makeBox(3.8, 3.55, 1.5, 10.8, 1.85, 6.45),
    // 2階切妻妻壁ボリューム
    makeBox(24.8, 1.55, 13.8, 0, 6.8, 0),
  ];
  const mktWallMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktWallParts, true)),
    commercialStoneMat,
  );
  mktWallMesh.receiveShadow = true;
  mktGroup.add(mktWallMesh);

  // 4-C. 縦木目ルーバーアクセント＆木目軒天（軒裏）＆立体店内床・木製陳列棚
  const mktWoodParts: THREE.BufferGeometry[] = [];
  // 東側・南側上部壁の縦シダールーバー列
  for (let lz = -6.6; lz <= 6.6; lz += 0.42) {
    if (Math.abs(lz) < 5.3) continue; // 看板設置部を避ける
    mktWoodParts.push(makeBox(0.14, 2.2, 0.1, 12.78, 4.85, lz));
  }
  for (let lx = -11.8; lx <= 11.8; lx += 0.46) {
    if (Math.abs(lx) < 5.6) continue;
    mktWoodParts.push(makeBox(0.1, 2.2, 0.14, lx, 4.85, 7.24));
  }
  // 屋根軒裏の木目軒天（前後オーバーハング下）
  mktWoodParts.push(
    makeBox(27.0, 0.1, 1.5, 0, 6.66, -7.8),
    makeBox(27.0, 0.1, 1.5, 0, 6.66, 7.8),
    makeBox(1.2, 0.1, 16.4, -13.1, 6.66, 0),
    makeBox(1.2, 0.1, 16.4, 13.1, 6.66, 0),
  );
  // 凹型ショーウィンドウ内部：床板＆3段木製陳列棚（東側＋南側）
  mktWoodParts.push(
    makeBox(1.35, 0.12, 11.2, 11.98, 0.86, 0),
    makeBox(17.8, 0.12, 1.35, 0, 0.86, 6.48),
  );
  // 東側ショーウィンドウ内 3 段木製棚板＆側板
  for (const sy of [1.22, 1.92, 2.62]) {
    mktWoodParts.push(makeBox(0.62, 0.06, 9.8, 11.78, sy, 0));
  }
  for (const sz of [-4.8, -1.6, 1.6, 4.8]) {
    mktWoodParts.push(makeBox(0.64, 2.2, 0.08, 11.78, 1.92, sz));
  }
  // 南側ショーウィンドウ内 3 段木製棚板＆側板
  for (const sy of [1.22, 1.92, 2.62]) {
    mktWoodParts.push(makeBox(15.6, 0.06, 0.62, 0, sy, 6.26));
  }
  for (const sx of [-7.6, -3.8, 0, 3.8, 7.6]) {
    mktWoodParts.push(makeBox(0.08, 2.2, 0.64, sx, 1.92, 6.26));
  }
  // 店頭ディスプレイ棚（東側ローカル x=13.8, z=-3.0、既存 OBB bayside_market_rack と完全一致）
  mktWoodParts.push(
    makeBox(1.12, 0.86, 5.2, 13.8, 0.43, -3.0),
    makeBox(1.18, 0.08, 5.3, 13.8, 0.88, -3.0),
    makeBox(0.66, 0.34, 4.9, 13.62, 1.09, -3.0),
  );
  const mktWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktWoodParts, true)),
    coastalWoodMat,
  );
  mktWoodMesh.receiveShadow = true;
  mktGroup.add(mktWoodMesh);

  // 4-D. 立体店内バックウォール＆ショーウィンドウ内スポットライト
  const mktInteriorBackParts: THREE.BufferGeometry[] = [
    makeBox(0.08, 2.7, 11.2, 11.38, 2.2, 0),
    makeBox(17.6, 2.7, 0.08, 0, 2.2, 5.88),
  ];
  mktGroup.add(
    new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(mktInteriorBackParts, true)),
      shopInteriorWallMat,
    ),
  );

  // 4-E. 立体商品シルエット群（箱・ボトル・土産袋・海のぬいぐるみシルエット / 2色 2 DC）
  const mktGoodsWarmParts: THREE.BufferGeometry[] = [];
  const mktGoodsCoolParts: THREE.BufferGeometry[] = [];
  const shelfYs = [1.25, 1.95, 2.65];
  // 東側ショーウィンドウ内商品
  for (let s = 0; s < shelfYs.length; s += 1) {
    const sy = shelfYs[s];
    for (let k = 0; k < 12; k += 1) {
      const sz = -4.3 + k * 0.78;
      const target = (k + s) % 2 === 0 ? mktGoodsWarmParts : mktGoodsCoolParts;
      if ((k + s) % 3 === 0) {
        // ぬいぐるみ・丸型土産シルエット
        target.push(makeCyl(0.14, 0.17, 0.28, 7, 11.82, sy + 0.15, sz));
        target.push(makeCyl(0.09, 0.12, 0.14, 7, 11.82, sy + 0.34, sz));
      } else if ((k + s) % 3 === 1) {
        // 菓子ギフト箱＆土産袋
        target.push(makeBox(0.28, 0.34, 0.36, 11.82, sy + 0.18, sz));
      } else {
        // 瓶・ドリンクボトル 2 本セット
        target.push(makeCyl(0.06, 0.08, 0.34, 7, 11.82, sy + 0.18, sz - 0.1));
        target.push(makeCyl(0.06, 0.08, 0.3, 7, 11.82, sy + 0.16, sz + 0.1));
      }
    }
  }
  // 南側ショーウィンドウ内商品
  for (let s = 0; s < shelfYs.length; s += 1) {
    const sy = shelfYs[s];
    for (let k = 0; k < 16; k += 1) {
      const sx = -7.0 + k * 0.93;
      const target = (k + s) % 2 === 0 ? mktGoodsCoolParts : mktGoodsWarmParts;
      if ((k + s) % 3 === 0) {
        target.push(makeBox(0.38, 0.34, 0.28, sx, sy + 0.18, 6.3));
      } else if ((k + s) % 3 === 1) {
        target.push(makeCyl(0.15, 0.18, 0.3, 7, sx, sy + 0.16, 6.3));
      } else {
        target.push(makeCyl(0.065, 0.085, 0.36, 7, sx - 0.12, sy + 0.19, 6.3));
        target.push(makeCyl(0.065, 0.085, 0.32, 7, sx + 0.12, sy + 0.17, 6.3));
      }
    }
  }
  // 店頭屋外ラック上の立体土産ボックス・カゴ
  for (let r = 0; r < 5; r += 1) {
    const rz = -4.9 + r * 0.95;
    const target = r % 2 === 0 ? mktGoodsWarmParts : mktGoodsCoolParts;
    target.push(makeBox(0.46, 0.32, 0.62, 13.78, 1.08, rz));
    target.push(makeCyl(0.14, 0.16, 0.28, 7, 13.62, 1.4, rz));
  }
  const mktGoodsWarmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd98a5f,
      roughness: 0.62,
      metalness: 0.06,
      envMapIntensity: 0.8,
    }),
  );
  const mktGoodsCoolMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b92b5,
      roughness: 0.52,
      metalness: 0.12,
      envMapIntensity: 0.82,
    }),
  );
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(mktGoodsWarmParts, true)), mktGoodsWarmMat),
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(mktGoodsCoolParts, true)), mktGoodsCoolMat),
  );

  // 4-F. 厚みのある折板金属切妻屋根＋棟カバー（ブロンズ金属 PBR）
  const mktRoofParts: THREE.BufferGeometry[] = [
    makeBox(27.6, 0.38, 9.2, 0, 7.82, -4.15, 0.24, 0, 0),
    makeBox(27.6, 0.38, 9.2, 0, 7.82, 4.15, -0.24, 0, 0),
    makeBox(27.8, 0.42, 0.78, 0, 8.95, 0),
  ];
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(mktRoofParts, true)), bronzeMetalRoofMat),
  );

  // 4-G. アルミサッシ枠・軒先フレーム・雨どい＆竪樋・オーニング支持ブラケット
  const mktMetalParts: THREE.BufferGeometry[] = [
    // 軒先破風・雨どい・コーナー竪樋
    makeBox(27.7, 0.24, 0.16, 0, 6.72, -8.56),
    makeBox(27.7, 0.24, 0.16, 0, 6.72, 8.56),
    makeCyl(0.06, 0.06, 6.7, 8, -12.78, 3.35, -7.28),
    makeCyl(0.06, 0.06, 6.7, 8, 12.78, 3.35, -7.28),
    makeCyl(0.06, 0.06, 6.7, 8, -12.78, 3.35, 7.28),
    makeCyl(0.06, 0.06, 6.7, 8, 12.78, 3.35, 7.28),
    // 東ショーウィンドウ アルミサッシ縦横マリオン
    makeBox(0.14, 0.12, 11.4, 12.68, 0.88, 0),
    makeBox(0.14, 0.12, 11.4, 12.68, 3.52, 0),
    makeBox(0.14, 0.08, 11.4, 12.68, 2.86, 0),
    // 南ショーウィンドウ アルミサッシ縦横マリオン
    makeBox(18.0, 0.12, 0.14, 0, 0.88, 7.18),
    makeBox(18.0, 0.12, 0.14, 0, 3.52, 7.18),
    makeBox(18.0, 0.08, 0.14, 0, 2.86, 7.18),
  ];
  for (const sz of [-5.55, -2.75, 0, 2.75, 5.55]) {
    mktMetalParts.push(makeBox(0.14, 2.72, 0.12, 12.68, 2.2, sz));
  }
  for (const sx of [-8.85, -5.9, -2.95, 0, 2.95, 5.9, 8.85]) {
    mktMetalParts.push(makeBox(0.12, 2.72, 0.14, sx, 2.2, 7.18));
  }
  // オーニング鋼製ブラケット＆吊りロッド（店員位置 z=+2.10 と完全非干渉）
  for (const az of [-6.4, -2.2, 0.2, 4.4, 6.4]) {
    mktMetalParts.push(makeBox(2.2, 0.07, 0.07, 13.65, 3.82, az, 0, 0, -0.24));
    mktMetalParts.push(makeBox(1.85, 0.05, 0.05, 13.5, 4.28, az, 0, 0, 0.28));
  }
  for (const ax of [-10.2, -5.0, 0, 5.0, 10.2]) {
    mktMetalParts.push(makeBox(0.07, 0.07, 2.2, ax, 3.82, 8.15, 0.24, 0, 0));
    mktMetalParts.push(makeBox(0.05, 0.05, 1.85, ax, 4.28, 8.0, -0.28, 0, 0));
  }
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(mktMetalParts, true)), castIronMat),
  );

  // ショーウィンドウ反射ガラス（低不透明で立体陳列棚＆商品が自然に見える）
  const mktGlassParts: THREE.BufferGeometry[] = [
    makeBox(0.05, 2.6, 11.2, 12.65, 2.2, 0),
    makeBox(17.8, 2.6, 0.05, 0, 2.2, 7.15),
  ];
  const mktGlassMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktGlassParts, true)),
    archClearGlassMat,
  );
  mktGlassMesh.renderOrder = 2;
  mktGroup.add(mktGlassMesh);

  // 軒先ダウンライト＆店内スポットバー（夕方・夜間点灯）
  const mktLightParts: THREE.BufferGeometry[] = [];
  for (let lz = -5.2; lz <= 5.2; lz += 2.6) {
    mktLightParts.push(makeCyl(0.11, 0.11, 0.05, 8, 12.0, 3.45, lz));
    mktLightParts.push(makeCyl(0.11, 0.11, 0.05, 8, 13.1, 6.62, lz));
  }
  for (let lx = -7.5; lx <= 7.5; lx += 3.0) {
    mktLightParts.push(makeCyl(0.11, 0.11, 0.05, 8, lx, 3.45, 6.5));
    mktLightParts.push(makeCyl(0.11, 0.11, 0.05, 8, lx, 6.62, 7.75));
  }
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(mktLightParts, true)), shopWarmGlowMat),
  );

  // 織り目ストライプオーニング（落ち着いたワインレッド×オフホワイト）
  const marketAwningMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2556e,
      map: texBundle.wovenAwningMap,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.76,
    }),
  );
  const mktAwningParts: THREE.BufferGeometry[] = [
    makeBox(2.25, 0.12, 13.6, 13.68, 3.88, 0, 0, 0, -0.24),
    makeBox(0.06, 0.24, 13.6, 14.76, 3.52, 0),
    makeBox(22.2, 0.12, 2.25, 0, 3.88, 8.18, 0.24, 0, 0),
    makeBox(22.2, 0.24, 0.06, 0, 3.52, 9.26),
  ];
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(mktAwningParts, true)), marketAwningMat),
  );

  // お土産屋さん看板（東側＋南側 2 面・アルミ額縁＋スポットライト付き）
  const mktSignTex = trackTex(
    createBaysideSignTexture(
      'おみやげ たけしばマーケット',
      'ぬいぐるみ・おかし・うみのグッズ',
      '#701a3c',
      '#e5b449',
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
    trackGeo(new THREE.BoxGeometry(0.24, 2.0, 10.2)),
    mktSignMat,
  );
  mktSignEast.position.set(12.92, 5.2, 0);
  mktGroup.add(mktSignEast);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, -44.0 + 12.92, TAKESHIBA_BASE_GROUND_Y + 5.2, 35.5, 10.2, 2.0, 0.24, '+x', 3);

  const mktSignSouth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.8, 2.0, 0.24)),
    mktSignMat,
  );
  mktSignSouth.position.set(0, 5.2, 7.42);
  mktGroup.add(mktSignSouth);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, -44.0, TAKESHIBA_BASE_GROUND_Y + 5.2, 35.5 + 7.42, 10.8, 2.0, 0.24, '+z', 3);

  // のぼり旗 4 本（注水ベース＋ステンレス竿＋織り目布面）
  const noboriPoleParts: THREE.BufferGeometry[] = [];
  const noboriClothParts: THREE.BufferGeometry[] = [];
  const noboriOffsets: ReadonlyArray<readonly [number, number]> = [
    [14.2, 4.8],
    [14.2, 6.8],
    [9.8, 8.6],
    [-9.8, 8.6],
  ];
  for (const [nx, nz] of noboriOffsets) {
    noboriPoleParts.push(makeBox(0.36, 0.24, 0.36, nx, 0.12, nz));
    noboriPoleParts.push(makeCyl(0.024, 0.03, 3.05, 6, nx, 1.65, nz));
    noboriPoleParts.push(makeBox(0.72, 0.032, 0.032, nx + 0.36, 3.12, nz));
    noboriClothParts.push(makeBox(0.68, 1.72, 0.025, nx + 0.36, 2.24, nz, 0, 0.08, 0));
  }
  mktGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(noboriPoleParts, true)), steelWhiteMat),
  );
  const noboriClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9425a,
      map: texBundle.wovenAwningMap,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.76,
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

  // 1F 石材タイル外壁＆基礎
  const restStoneParts: THREE.BufferGeometry[] = [
    makeBox(21.6, 3.9, 15.4, 0, 1.95, 0),
    makeBox(22.4, 0.34, 16.4, 0, 0.17, 0),
  ];
  const restStoneMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(restStoneParts, true)),
    commercialStoneMat,
  );
  restStoneMesh.receiveShadow = true;
  restGroup.add(restStoneMesh);

  // 2F 海辺シダー木目サイディング外壁＋ウッドベランダ床＆軒天
  const restWoodParts: THREE.BufferGeometry[] = [
    makeBox(21.2, 3.7, 15.0, 0, 5.75, 0),
    makeBox(23.2, 0.26, 17.4, -0.8, 0.13, 0),
    makeBox(22.8, 0.34, 16.8, -0.6, 3.92, 0),
    // 2Fバルコニー木製手すり笠木＆屋根軒天
    makeBox(22.6, 0.09, 0.16, -0.5, 5.02, -8.1),
    makeBox(0.16, 0.09, 16.2, -11.4, 5.02, 0),
    makeBox(23.4, 0.1, 1.6, 0, 7.62, -8.2),
    makeBox(23.4, 0.1, 1.6, 0, 7.62, 8.2),
  ];
  const restWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(restWoodParts, true)),
    coastalWoodMat,
  );
  restWoodMesh.receiveShadow = true;
  restGroup.add(restWoodMesh);

  // ダークスチール柱・バルコニー手すり支柱・窓マリオン・雨どい
  const restMetalParts: THREE.BufferGeometry[] = [
    // 1Fベランダ柱列
    makeBox(0.28, 3.85, 0.28, -11.3, 1.95, -7.8),
    makeBox(0.28, 3.85, 0.28, -11.3, 1.95, -2.6),
    makeBox(0.28, 3.85, 0.28, -11.3, 1.95, 2.6),
    makeBox(0.28, 3.85, 0.28, -11.3, 1.95, 7.8),
    // 2Fガラスバルコニー枠
    makeBox(22.4, 0.08, 0.08, -0.5, 4.46, -8.1),
    makeBox(0.08, 0.08, 16.0, -11.4, 4.46, 0),
    // 西・北パノラマ窓の横トランサム
    makeBox(0.16, 0.14, 13.0, -10.82, 3.95, 0),
    makeBox(0.16, 0.12, 13.0, -10.82, 6.72, 0),
    makeBox(0.16, 0.12, 13.0, -10.82, 1.05, 0),
    makeBox(17.2, 0.14, 0.16, 0, 3.95, -7.72),
    makeBox(17.2, 0.12, 0.16, 0, 6.72, -7.72),
    makeBox(17.2, 0.12, 0.16, 0, 1.05, -7.72),
  ];
  for (let wz = -6.4; wz <= 6.4; wz += 2.13) {
    restMetalParts.push(makeBox(0.16, 5.75, 0.12, -10.82, 3.9, wz));
  }
  for (let wx = -8.4; wx <= 8.4; wx += 2.4) {
    restMetalParts.push(makeBox(0.12, 5.75, 0.16, wx, 3.9, -7.72));
  }
  restGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(restMetalParts, true)), castIronMat),
  );

  // 立平葺きダークスレート金属切妻屋根
  const restRoofParts: THREE.BufferGeometry[] = [
    makeBox(23.8, 0.4, 9.8, 0, 8.75, -4.25, 0.25, 0, 0),
    makeBox(23.8, 0.4, 9.8, 0, 8.75, 4.25, -0.25, 0, 0),
    makeBox(24.0, 0.36, 0.72, 0, 9.95, 0),
  ];
  restGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(restRoofParts, true)), slateRoofMat),
  );

  // パノラマ窓ガラス＋2Fガラスバルコニー風防
  const restGlassParts: THREE.BufferGeometry[] = [
    makeBox(0.24, 5.65, 12.8, -10.72, 3.88, 0),
    makeBox(17.0, 5.65, 0.24, 0, 3.88, -7.62),
  ];
  restGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(restGlassParts, true)), warmWindowGlassMat),
  );
  const restBalconyGlass = new THREE.Mesh(
    trackGeo(
      mergeSimpleGeometries(
        [
          makeBox(22.2, 0.88, 0.05, -0.5, 4.54, -8.08),
          makeBox(0.05, 0.88, 15.8, -11.38, 4.54, 0),
        ],
        true,
      ),
    ),
    archClearGlassMat,
  );
  restBalconyGlass.renderOrder = 2;
  restGroup.add(restBalconyGlass);

  // 軒先ダウンライト
  const restLightParts: THREE.BufferGeometry[] = [];
  for (let wz = -6.0; wz <= 6.0; wz += 3.0) {
    restLightParts.push(makeCyl(0.11, 0.11, 0.05, 8, -11.2, 3.72, wz));
  }
  restGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(restLightParts, true)), shopWarmGlowMat),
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
      roughness: 0.34,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  registerNightEmissive(restSignMat, 0xffffff, 0.2, 0.95);
  const restSignWest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 2.0, 9.8)),
    restSignMat,
  );
  restSignWest.position.set(-11.18, 6.25, 0);
  restGroup.add(restSignWest);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, 45.0 - 11.18, TAKESHIBA_BASE_GROUND_Y + 6.25, 26.0, 9.8, 2.0, 0.24, '-x', 3);

  // 5-B. うみべの カフェ (+17, +10) — 北側店頭店員 (17.0, 3.15) = ローカル (0, -6.85) 保護
  const cafeGroup = new THREE.Group();
  cafeGroup.name = 'TakeshibaSeasideCafe';
  cafeGroup.position.set(17.0, TAKESHIBA_BASE_GROUND_Y, 10.0);
  group.add(cafeGroup);

  // 石材腰壁＋基礎幅木
  const cafeBaseParts: THREE.BufferGeometry[] = [
    makeBox(13.8, 0.28, 11.8, 0, 0.14, 0),
    makeBox(13.5, 1.05, 11.5, 0, 0.65, 0),
  ];
  const cafeBaseMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(cafeBaseParts, true)),
    commercialStoneMat,
  );
  cafeBaseMesh.receiveShadow = true;
  cafeGroup.add(cafeBaseMesh);

  // 上部シダー木目サイディング外壁＆凹型窓インテリアカウンター＋木目軒天
  const cafeWoodParts: THREE.BufferGeometry[] = [
    // 奥へ 1.0m 控えた躯体コア（西・北に立体ウィンドウ空間を作る）
    makeBox(12.2, 3.85, 10.2, 0.6, 3.08, 0.6),
    // 上部パラペット帯＋角柱壁
    makeBox(13.5, 1.35, 11.5, 0, 4.35, 0),
    makeBox(1.5, 2.7, 1.5, -6.0, 2.45, -5.0),
    makeBox(1.5, 2.7, 1.5, -6.0, 2.45, 5.0),
    makeBox(1.5, 2.7, 1.5, 6.0, 2.45, -5.0),
    // 軒裏木目軒天
    makeBox(14.3, 0.08, 12.3, 0, 5.02, 0),
    // 店内カウンター天板（窓越しに見える奥行き家具）
    makeBox(0.75, 0.96, 8.2, -5.75, 1.15, 0),
    makeBox(9.4, 0.96, 0.75, 0.2, 1.15, -4.85),
  ];
  const cafeWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(cafeWoodParts, true)),
    coastalWoodMat,
  );
  cafeWoodMesh.receiveShadow = true;
  cafeGroup.add(cafeWoodMesh);

  // 店内壁（暖かいカフェ照明が映える背景）
  cafeGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeBox(0.08, 2.65, 8.8, -5.42, 2.42, 0),
            makeBox(10.0, 2.65, 0.08, 0, 2.42, -4.45),
          ],
          true,
        ),
      ),
      shopInteriorWallMat,
    ),
  );

  // ダークスチール屋根笠木・アルミ窓マリオン・オーニング支持アーム
  const cafeMetalParts: THREE.BufferGeometry[] = [
    makeBox(14.6, 0.34, 12.6, 0, 5.22, 0),
    // 西・北ウィンドウ横枠
    makeBox(0.14, 0.12, 9.2, -6.72, 1.12, 0),
    makeBox(0.14, 0.12, 9.2, -6.72, 3.68, 0),
    makeBox(0.14, 0.08, 9.2, -6.72, 2.95, 0),
    makeBox(10.4, 0.12, 0.14, 0, 1.12, -5.72),
    makeBox(10.4, 0.12, 0.14, 0, 3.68, -5.72),
    makeBox(10.4, 0.08, 0.14, 0, 2.95, -5.72),
    // エスプレッソマシン＆ケーキケース風シルエット（窓内）
    makeBox(0.42, 0.45, 0.72, -5.75, 1.85, -1.6),
    makeBox(0.85, 0.42, 0.48, 1.6, 1.84, -4.85),
  ];
  for (const cz of [-4.4, -2.2, 0, 2.2, 4.4]) {
    cafeMetalParts.push(makeBox(0.14, 2.65, 0.1, -6.72, 2.4, cz));
  }
  for (const cx of [-5.0, -2.5, 0, 2.5, 5.0]) {
    cafeMetalParts.push(makeBox(0.1, 2.65, 0.14, cx, 2.4, -5.72));
  }
  // オーニング鋼製アーム
  for (const az of [-5.0, 0, 5.0]) {
    cafeMetalParts.push(makeBox(2.2, 0.06, 0.06, -7.65, 3.62, az, 0, 0, 0.25));
  }
  for (const ax of [-5.6, -2.2, 2.2, 5.6]) {
    cafeMetalParts.push(makeBox(0.06, 0.06, 2.2, ax, 3.62, -6.65, -0.25, 0, 0));
  }
  cafeGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(cafeMetalParts, true)), castIronMat),
  );

  // カフェ反射ガラス（透過でカウンター＆ペンダントライトが見える）
  const cafeGlassMesh = new THREE.Mesh(
    trackGeo(
      mergeSimpleGeometries(
        [
          makeBox(0.05, 2.52, 8.9, -6.7, 2.4, 0),
          makeBox(10.1, 2.52, 0.05, 0, 2.4, -5.7),
        ],
        true,
      ),
    ),
    archClearGlassMat,
  );
  cafeGlassMesh.renderOrder = 2;
  cafeGroup.add(cafeGlassMesh);

  // 店内ペンダントライト＆軒下ダウンライト
  const cafeLightParts: THREE.BufferGeometry[] = [];
  for (const lz of [-3.0, 0, 3.0]) {
    cafeLightParts.push(makeCyl(0.14, 0.18, 0.16, 8, -5.9, 3.18, lz));
  }
  for (const lx of [-3.2, 0, 3.2]) {
    cafeLightParts.push(makeCyl(0.14, 0.18, 0.16, 8, lx, 3.18, -4.95));
  }
  cafeGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(cafeLightParts, true)), shopWarmGlowMat),
  );

  // カフェ織り目ストライプオーニング
  const cafeAwningMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0e7ca8,
      map: texBundle.wovenAwningMap,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.78,
    }),
  );
  cafeGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeBox(2.25, 0.12, 10.8, -7.65, 3.68, 0, 0, 0, 0.25),
            makeBox(0.06, 0.22, 10.8, -8.72, 3.32, 0),
            makeBox(12.2, 0.12, 2.25, 0, 3.68, -6.65, -0.25, 0, 0),
            makeBox(12.2, 0.22, 0.06, 0, 3.32, -7.72),
          ],
          true,
        ),
      ),
      cafeAwningMat,
    ),
  );

  // カフェ入口脇の A 型メニュー黒板（店員 (0,-6.85) から離した (-4.6, -6.3) に配置）
  cafeGroup.add(
    new THREE.Mesh(trackGeo(makeChalkboardBoardGeo(-4.6, 0, -6.3, 0.28)), chalkboardMat),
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
    trackGeo(new THREE.BoxGeometry(0.24, 1.65, 7.6)),
    cafeSignMat,
  );
  cafeSignWest.position.set(-7.0, 5.25, 0);
  cafeGroup.add(cafeSignWest);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, 17.0 - 7.0, TAKESHIBA_BASE_GROUND_Y + 5.25, 10.0, 7.6, 1.65, 0.24, '-x', 3);

  // 5-C. 海辺の屋台・軽食ショップ 3 棟（中空スタッフ接客空間＋タイル腰壁＋木製天板＋黒板メニュー）
  //      中央たこやき屋台店員 (22.75, 39.82, floorOffsetY=0.12) がカウンター後ろに自然に立つ構造！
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
      awningHex: 0x0284c7,
      signBg: '#0c4a6e',
      signAccent: '#38bdf8',
    },
    {
      cx: 22.75,
      cz: 41.0,
      title: 'あつあつ たこやき',
      sub: 'できたて 6こいり ¥450',
      awningHex: 0xb91c1c,
      signBg: '#7f1d1d',
      signAccent: '#f97316',
    },
    {
      cx: 32.25,
      cz: 41.0,
      title: 'クレープ ＆ ドリンク',
      sub: 'いちご・バナナチョコ ¥400',
      awningHex: 0xd97706,
      signBg: '#78350f',
      signAccent: '#facc15',
    },
  ];

  const stallStoneParts: THREE.BufferGeometry[] = [];
  const stallWoodParts: THREE.BufferGeometry[] = [];
  const stallMetalParts: THREE.BufferGeometry[] = [];
  const stallGlowParts: THREE.BufferGeometry[] = [];
  const stallChalkParts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < stallDefs.length; i += 1) {
    const st = stallDefs[i];
    const y0 = TAKESHIBA_BASE_GROUND_Y;

    // タイル腰壁カウンター前壁＋左右側壁（中央 z∈[-1.65, -0.35] は中空で店員が立てる！）
    stallStoneParts.push(
      makeBox(6.1, 1.06, 0.56, st.cx, y0 + 0.53, st.cz - 1.98),
      makeBox(0.42, 1.06, 2.2, st.cx - 2.84, y0 + 0.53, st.cz - 0.8),
      makeBox(0.42, 1.06, 2.2, st.cx + 2.84, y0 + 0.53, st.cz - 0.8),
      // 背面キッチン躯体下部
      makeBox(6.1, 1.06, 2.15, st.cx, y0 + 0.53, st.cz + 1.22),
    );

    // 木製カウンター天板・内部床マット (y0 + 0.12 = 店員 floorOffsetY 厳密一致)・背面木製キャビネット＆軒天
    stallWoodParts.push(
      makeBox(6.35, 0.11, 0.96, st.cx, y0 + 1.11, st.cz - 2.02),
      makeBox(5.26, 0.12, 1.78, st.cx, y0 + 0.06, st.cz - 0.95),
      makeBox(6.1, 2.28, 2.15, st.cx, y0 + 2.2, st.cz + 1.22),
      makeBox(6.2, 0.1, 4.7, st.cx, y0 + 3.3, st.cz - 0.05),
    );

    // ダークスチール構造フレーム柱・屋根笠木・カウンター上調理機器シルエット（左右端配置で中央店員非干渉）
    stallMetalParts.push(
      makeBox(0.18, 3.32, 0.18, st.cx - 2.94, y0 + 1.66, st.cz - 2.12),
      makeBox(0.18, 3.32, 0.18, st.cx + 2.94, y0 + 1.66, st.cz - 2.12),
      makeBox(0.18, 3.32, 0.18, st.cx - 2.94, y0 + 1.66, st.cz + 2.22),
      makeBox(0.18, 3.32, 0.18, st.cx + 2.94, y0 + 1.66, st.cz + 2.22),
      makeBox(6.4, 0.24, 4.9, st.cx, y0 + 3.44, st.cz - 0.05),
      // 調理カウンター機器シルエット（右端・左端へ配置）
      makeBox(0.95, 0.32, 0.52, st.cx - 1.95, y0 + 1.32, st.cz - 1.92),
      makeCyl(0.16, 0.2, 0.56, 8, st.cx + 2.05, y0 + 1.44, st.cz - 1.92),
    );

    // 屋台内部の暖かいダウンライト＆背面間接照明バー
    stallGlowParts.push(
      makeBox(5.2, 0.12, 0.18, st.cx, y0 + 3.22, st.cz - 1.3),
      makeCyl(0.12, 0.16, 0.14, 8, st.cx - 1.6, y0 + 2.98, st.cz - 1.75),
      makeCyl(0.12, 0.16, 0.14, 8, st.cx + 1.6, y0 + 2.98, st.cz - 1.75),
    );

    // 各屋台横のチョークボードミニメニュー
    stallChalkParts.push(makeChalkboardBoardGeo(st.cx - 3.38, y0, st.cz - 1.9, 0.22));

    // 個別カラーの織り目ストライプオーニング＋先端フリル
    const awningMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: st.awningHex,
        map: texBundle.wovenAwningMap,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0.78,
      }),
    );
    group.add(
      new THREE.Mesh(
        trackGeo(
          mergeSimpleGeometries(
            [
              makeBox(6.6, 0.12, 2.4, st.cx, y0 + 3.22, st.cz - 2.95, -0.24, 0, 0),
              makeBox(6.6, 0.24, 0.06, st.cx, y0 + 2.86, st.cz - 4.08),
            ],
            true,
          ),
        ),
        awningMat,
      ),
    );

    // 屋台ひらがな看板（立体アルミ額縁＋スポット付き）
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
        roughness: 0.34,
        metalness: 0.06,
        envMapIntensity: 0.84,
      }),
    );
    registerNightEmissive(stSignMat, 0xffffff, 0.22, 0.96);
    const stSignMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.6, 1.25, 0.2)),
      stSignMat,
    );
    stSignMesh.position.set(st.cx, y0 + 4.18, st.cz - 2.15);
    group.add(stSignMesh);
    appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, st.cx, y0 + 4.18, st.cz - 2.15, 5.6, 1.25, 0.2, '-z', 2);
  }
  const stallsStoneMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(stallStoneParts, true)),
    commercialStoneMat,
  );
  stallsStoneMesh.receiveShadow = true;
  const stallsWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(stallWoodParts, true)),
    coastalWoodMat,
  );
  stallsWoodMesh.receiveShadow = true;
  group.add(
    stallsStoneMesh,
    stallsWoodMesh,
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallMetalParts, true)), castIronMat),
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallGlowParts, true)), shopWarmGlowMat),
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallChalkParts, true)), chalkboardMat),
  );

  // =========================================================================
  // 6. 船着き場待合シェルター・駅前案内板・乗船券売所・灯台・遠景吊り橋
  // =========================================================================

  // 6-A. 船着き場待合シェルター（桟橋上 -14.7, -49.5 — 木目軒天＋ガラス風防＋内蔵ベンチ）
  const pierShelterMetalParts: THREE.BufferGeometry[] = [
    // キャノピー鋼鉄フレーム＆軒先梁
    makeBox(3.95, 0.22, 5.85, -14.7, TAKESHIBA_PIER_Y + 3.26, -49.5),
    // フランジ付き鋼管柱 4 本
    makeCyl(0.11, 0.13, 3.22, 10, -16.2, TAKESHIBA_PIER_Y + 1.61, -51.8),
    makeCyl(0.11, 0.13, 3.22, 10, -13.2, TAKESHIBA_PIER_Y + 1.61, -51.8),
    makeCyl(0.11, 0.13, 3.22, 10, -16.2, TAKESHIBA_PIER_Y + 1.61, -47.2),
    makeCyl(0.11, 0.13, 3.22, 10, -13.2, TAKESHIBA_PIER_Y + 1.61, -47.2),
    makeCyl(0.2, 0.22, 0.06, 10, -16.2, TAKESHIBA_PIER_Y + 0.03, -51.8),
    makeCyl(0.2, 0.22, 0.06, 10, -13.2, TAKESHIBA_PIER_Y + 0.03, -51.8),
    makeCyl(0.2, 0.22, 0.06, 10, -16.2, TAKESHIBA_PIER_Y + 0.03, -47.2),
    makeCyl(0.2, 0.22, 0.06, 10, -13.2, TAKESHIBA_PIER_Y + 0.03, -47.2),
    // 風防ガラス枠フレーム
    makeBox(0.12, 0.1, 4.5, -16.15, TAKESHIBA_PIER_Y + 2.45, -49.5),
    makeBox(0.12, 0.1, 4.5, -16.15, TAKESHIBA_PIER_Y + 0.35, -49.5),
    makeBox(0.12, 2.1, 0.1, -16.15, TAKESHIBA_PIER_Y + 1.4, -49.5),
  ];
  group.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(pierShelterMetalParts, true)), steelNavyMat),
  );
  // シェルター木目軒天＋待合ベンチ
  group.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeBox(3.65, 0.08, 5.5, -14.7, TAKESHIBA_PIER_Y + 3.12, -49.5),
            makeBox(0.5, 0.08, 3.8, -15.65, TAKESHIBA_PIER_Y + 0.48, -49.5),
          ],
          true,
        ),
      ),
      coastalWoodMat,
    ),
  );
  const shelterGlassMesh = new THREE.Mesh(
    trackGeo(makeBox(0.05, 2.02, 4.4, -16.15, TAKESHIBA_PIER_Y + 1.4, -49.5)),
    archClearGlassMat,
  );
  shelterGlassMesh.renderOrder = 2;
  group.add(shelterGlassMesh);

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
    trackGeo(new THREE.BoxGeometry(0.22, 1.35, 4.8)),
    pierSignMat,
  );
  pierSignMesh.position.set(-13.15, TAKESHIBA_PIER_Y + 3.45, -49.5);
  group.add(pierSignMesh);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, -13.15, TAKESHIBA_PIER_Y + 3.45, -49.5, 4.8, 1.35, 0.22, '+x', 2);

  // 駅前ウェルカム案内板（石材ベース＋フランジ付き支柱＋立体額縁＆スポット）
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
      trackGeo(makeBox(5.2, 0.22, 0.62, 0, 0.11, 0)),
      darkGraniteMat,
    ),
  );
  welcomeBoardGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeCyl(0.08, 0.095, 2.9, 10, -2.25, 1.55, 0),
            makeCyl(0.08, 0.095, 2.9, 10, 2.25, 1.55, 0),
            makeCyl(0.15, 0.16, 0.06, 10, -2.25, 0.24, 0),
            makeCyl(0.15, 0.16, 0.06, 10, 2.25, 0.24, 0),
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
  welcomeBoardFace.position.set(0, 2.18, 0);
  welcomeBoardGroup.add(welcomeBoardFace);
  group.add(welcomeBoardGroup);
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, -2.0, TAKESHIBA_PROMENADE_Y + 2.18, 51.0, 5.0, 1.65, 0.18, '+z', 2);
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

  // 6-B. 桟橋入口の遊覧船 乗船券売所（FIX-BAYSIDE-QUALITY1 中空窓口＆係員視界を完全保護＋外装リアル化）
  const tb = TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC;
  const ticketBoothGroup = new THREE.Group();
  ticketBoothGroup.name = 'TakeshibaCruiseTicketBooth';
  ticketBoothGroup.position.set(tb.x, TAKESHIBA_PIER_Y, tb.z);
  group.add(ticketBoothGroup);

  const wallT = 0.22;
  // 石材パネル腰壁・側壁・背面壁（正面 y=1.05..2.26 は開放窓口）
  const boothWallParts: THREE.BufferGeometry[] = [
    makeBox(tb.width, 1.05, wallT, 0, 0.525, tb.depth * 0.5 - wallT * 0.5),
    makeBox(wallT, 2.26, tb.depth, -tb.width * 0.5 + wallT * 0.5, 1.13, 0),
    makeBox(wallT, 2.26, tb.depth, tb.width * 0.5 - wallT * 0.5, 1.13, 0),
    makeBox(
      tb.width - wallT * 2,
      2.26,
      wallT,
      0,
      1.13,
      -tb.depth * 0.5 + wallT * 0.5,
    ),
    makeBox(tb.width + 0.48, 0.24, tb.depth + 0.62, 0, 2.38, 0.12),
  ];
  const boothWallMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(boothWallParts, true)),
    commercialStoneMat,
  );
  boothWallMesh.receiveShadow = true;
  ticketBoothGroup.add(boothWallMesh);

  // 内部受付デスク・床マット・軒裏木目軒天
  const boothInteriorWoodParts: THREE.BufferGeometry[] = [
    makeBox(tb.width - wallT * 2 - 0.04, 0.08, 0.48, 0, 1.01, 0.34),
    makeBox(tb.width - wallT * 2 - 0.06, 0.03, tb.depth - wallT * 2 - 0.04, 0, 0.015, 0),
    makeBox(tb.width + 0.38, 0.06, tb.depth + 0.52, 0, 2.26, 0.12),
  ];
  const boothInteriorWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(boothInteriorWoodParts, true)),
    coastalWoodMat,
  );
  boothInteriorWoodMesh.receiveShadow = true;
  ticketBoothGroup.add(boothInteriorWoodMesh);

  // 立平金属傾斜屋根＋ダークマリン鋼フレーム＋ステンレス受け渡しカウンター棚＋アルミ窓口マリオン
  const glassZ = tb.depth * 0.5 - 0.11;
  ticketBoothGroup.add(
    new THREE.Mesh(
      trackGeo(makeBox(tb.width + 0.68, 0.22, tb.depth + 0.84, 0, 2.62, 0.14, 0.08, 0, 0)),
      slateRoofMat,
    ),
  );
  const boothNavyParts: THREE.BufferGeometry[] = [
    // お客様側カウンター棚＆下部巾木
    makeBox(tb.width + 0.26, 0.09, 0.46, 0, 1.06, tb.depth * 0.5 + 0.12),
    makeBox(tb.width + 0.12, 0.14, tb.depth + 0.12, 0, 0.07, 0),
    // 軒先ピラー
    makeCyl(0.055, 0.065, 1.22, 8, -tb.width * 0.46, 1.66, tb.depth * 0.5 + 0.04),
    makeCyl(0.055, 0.065, 1.22, 8, tb.width * 0.46, 1.66, tb.depth * 0.5 + 0.04),
    // 受付ガラスの縦マリオン2本＋上部ランマ枠＋下部受け渡し開口レール（y=1.06..1.44 開放維持）
    makeBox(0.05, 1.18, 0.06, -0.62, 1.65, glassZ),
    makeBox(0.05, 1.18, 0.06, 0.62, 1.65, glassZ),
    makeBox(tb.width - wallT * 2, 0.06, 0.07, 0, 2.22, glassZ),
    makeBox(1.24, 0.045, 0.05, 0, 1.44, glassZ),
  ];
  ticketBoothGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(boothNavyParts, true)), steelNavyMat),
  );

  // 内部背面壁の航路＆運賃案内ボード（FIX-BAYSIDE-QUALITY1 維持）
  const boothInteriorBoardTex = trackTex(createTicketBoothInteriorBoardTexture(aniso));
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

  // ブース天井の暖かい室内灯バー
  ticketBoothGroup.add(
    new THREE.Mesh(trackGeo(makeBox(1.78, 0.06, 0.24, 0, 2.21, 0.06)), shopWarmGlowMat),
  );

  // 軽量半透明ガラス（transmission 不使用・中央下部 y=1.06..1.44 は開放維持）
  const boothGlassParts: THREE.BufferGeometry[] = [
    makeBox(tb.width - wallT * 2 - 0.02, 0.76, 0.02, 0, 1.82, glassZ),
    makeBox(0.45, 0.36, 0.02, -0.86, 1.25, glassZ),
    makeBox(0.45, 0.36, 0.02, 0.86, 1.25, glassZ),
  ];
  const boothGlassMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(boothGlassParts, true)),
    archClearGlassMat,
  );
  boothGlassMesh.renderOrder = 2;
  ticketBoothGroup.add(boothGlassMesh);

  // 屋根上の「ゆうらんせん のりば / ¥300」立体額縁看板＋スポット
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
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, tb.x, TAKESHIBA_PIER_Y + 3.24, tb.z + 0.12, 2.9, 1.02, 0.16, '+z', 2);

  // 乗船券売所 OBB コライダー完全維持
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

  // 桟橋先端の「ゆうらんせん のりば」案内スタンド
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
            makeCyl(0.11, 0.12, 0.05, 8, -0.95, 0.025, 0),
            makeCyl(0.11, 0.12, 0.05, 8, 0.95, 0.025, 0),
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
  appendSignFrameAndSpots(allSignFrameParts, allSignBulbParts, -11.2, TAKESHIBA_PIER_Y + 1.88, -62.7, 2.3, 0.86, 0.12, '+z', 2);

  // 全施設の立体看板アルミ額縁＋スポットライトを一括統合（2 DC！）
  if (allSignFrameParts.length > 0) {
    group.add(
      new THREE.Mesh(trackGeo(mergeSimpleGeometries(allSignFrameParts, true)), castIronMat),
    );
  }
  if (allSignBulbParts.length > 0) {
    group.add(
      new THREE.Mesh(trackGeo(mergeSimpleGeometries(allSignBulbParts, true)), shopWarmGlowMat),
    );
  }

  // 6-C. 港の灯台（防波堤上 +64, -78・夜間回転ビーコン付き）
  const lhGroup = new THREE.Group();
  lhGroup.name = 'TakeshibaHarborLighthouse';
  lhGroup.position.set(TAKESHIBA_LIGHTHOUSE_POS.x, TAKESHIBA_WATER_Y, TAKESHIBA_LIGHTHOUSE_POS.z);
  group.add(lhGroup);

  lhGroup.add(
    new THREE.Mesh(
      trackGeo(makeCyl(6.2, 8.8, 2.8, 12, 0, 1.1, 0)),
      concreteSeawallMat,
    ),
  );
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
      16,
    ),
  );
  lhGroup.add(new THREE.Mesh(lhBodyGeo, archConcreteMat));

  const lhRedMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xc22b2b,
        roughness: 0.48,
        metalness: 0.24,
      }),
      sharedPbr,
      0.3,
      0.84,
    ),
  );
  lhGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeSimpleGeometries(
          [
            makeCyl(1.75, 1.88, 2.6, 16, 0, 10.6, 0),
            makeCyl(0.2, 1.55, 1.6, 14, 0, 18.7, 0),
          ],
          true,
        ),
      ),
      lhRedMat,
    ),
  );

  // 灯台ギャラリー手すりリング＆灯室縦フレーム
  const lhGalleryParts: THREE.BufferGeometry[] = [];
  const railRing = new THREE.TorusGeometry(1.92, 0.05, 6, 16);
  railRing.rotateX(Math.PI * 0.5);
  railRing.translate(0, 16.55, 0);
  lhGalleryParts.push(railRing);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    lhGalleryParts.push(makeCyl(0.04, 0.04, 0.8, 6, Math.cos(a) * 1.9, 16.15, Math.sin(a) * 1.9));
    lhGalleryParts.push(makeCyl(0.045, 0.045, 2.15, 6, Math.cos(a) * 1.22, 16.85, Math.sin(a) * 1.22));
  }
  lhGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(lhGalleryParts, true)), castIronMat),
  );

  const lhLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.18,
      metalness: 0.1,
      envMapIntensity: 0.9,
    }),
  );
  registerNightEmissive(lhLanternMat, 0xfff3a8, 0.25, 2.2);
  lhGroup.add(new THREE.Mesh(trackGeo(makeCyl(1.15, 1.15, 2.1, 14, 0, 16.85, 0)), lhLanternMat));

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

  // 6-D. FIX-BAYSIDE-QUALITY1 保護: リアル東京湾吊り橋（Z = -172）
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

  const bridgeTowerSteelMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xcfd6de,
        roughness: 0.46,
        metalness: 0.34,
      }),
      sharedPbr,
      0.42,
      0.84,
    ),
  );

  const bridgeTrussSteelMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x627080,
        roughness: 0.48,
        metalness: 0.54,
      }),
      sharedPbr,
      0.42,
      0.84,
    ),
  );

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

  const bridgeCableMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x9aa6b5,
        roughness: 0.34,
        metalness: 0.72,
      }),
      sharedPbr,
      0.42,
      0.88,
    ),
  );

  const bridgeConcreteParts: THREE.BufferGeometry[] = [];
  for (const tx of [-82, 82]) {
    bridgeConcreteParts.push(makeBox(22.0, 4.2, 26.0, tx, 0.3, 0));
    bridgeConcreteParts.push(makeBox(17.6, 3.2, 22.0, tx, 4.0, 0));
    bridgeConcreteParts.push(makeBox(14.4, 2.2, 19.0, tx, 6.6, 0));
  }
  for (const ax of [-205, 205]) {
    const inward = ax < 0 ? 1 : -1;
    bridgeConcreteParts.push(makeBox(26.0, 6.0, 25.0, ax, 1.2, 0));
    bridgeConcreteParts.push(makeBox(22.0, 10.5, 22.0, ax, 9.4, 0));
    bridgeConcreteParts.push(makeBox(16.0, 8.0, 19.5, ax - inward * 2.5, 18.4, 0));
    bridgeConcreteParts.push(makeBox(8.5, 3.6, 17.5, ax + inward * 6.5, 16.0, 0));
  }
  for (const px of [-144, 144, -238, 238]) {
    bridgeConcreteParts.push(makeBox(5.4, 13.8, 4.2, px, 5.1, -4.6));
    bridgeConcreteParts.push(makeBox(5.4, 13.8, 4.2, px, 5.1, 4.6));
    bridgeConcreteParts.push(makeBox(5.6, 2.2, 13.8, px, 11.2, 0));
  }
  bridgeGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(bridgeConcreteParts, true)), bridgeConcreteMat),
  );

  const bridgeTowerParts: THREE.BufferGeometry[] = [];
  for (const tx of [-82, 82]) {
    bridgeTowerParts.push(makeBox(5.2, 2.8, 5.4, tx, 8.9, -6.4));
    bridgeTowerParts.push(makeBox(5.2, 2.8, 5.4, tx, 8.9, 6.4));
    for (const tz of [-6.4, 6.4]) {
      bridgeTowerParts.push(makeBox(4.0, 18.0, 4.4, tx, 19.3, tz));
      bridgeTowerParts.push(makeBox(3.5, 16.0, 3.9, tx, 36.3, tz));
      bridgeTowerParts.push(makeBox(3.1, 12.6, 3.5, tx, 50.6, tz));
      bridgeTowerParts.push(makeBox(4.4, 0.75, 4.8, tx, 28.2, tz));
      bridgeTowerParts.push(makeBox(3.9, 0.75, 4.3, tx, 44.2, tz));
      bridgeTowerParts.push(makeBox(4.2, 1.8, 4.0, tx, 56.9, tz));
      bridgeTowerParts.push(makeCyl(0.14, 0.2, 1.6, 6, tx, 58.3, tz));
    }
    bridgeTowerParts.push(makeBox(3.4, 2.4, 13.0, tx, 11.4, 0));
    bridgeTowerParts.push(makeBox(3.1, 3.0, 13.0, tx, 33.8, 0));
    bridgeTowerParts.push(makeBox(2.9, 3.4, 12.8, tx, 52.8, 0));
    for (const tz of [-4.4, 4.4]) {
      bridgeTowerParts.push(makeBox(2.6, 2.2, 2.4, tx, 31.8, tz));
      bridgeTowerParts.push(makeBox(2.4, 2.4, 2.4, tx, 50.5, tz));
    }
  }
  bridgeGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(bridgeTowerParts, true)), bridgeTowerSteelMat),
  );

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

  const bridgeDeckSpan = 488;
  const bridgeDeckParts: THREE.BufferGeometry[] = [
    makeBox(bridgeDeckSpan, 0.95, 11.4, 0, 17.85, 0),
    makeBox(bridgeDeckSpan, 1.05, 0.45, 0, 18.75, -5.55),
    makeBox(bridgeDeckSpan, 1.05, 0.45, 0, 18.75, 5.55),
    makeBox(bridgeDeckSpan, 0.55, 0.45, 0, 18.5, 0),
    makeBox(bridgeDeckSpan, 0.9, 10.8, 0, 12.2, 0),
    makeBox(bridgeDeckSpan, 0.75, 0.35, 0, 12.85, -5.25),
    makeBox(bridgeDeckSpan, 0.75, 0.35, 0, 12.85, 5.25),
  ];
  bridgeGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(bridgeDeckParts, true)), bridgeDeckRoadMat),
  );

  const trussChordParts: THREE.BufferGeometry[] = [
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 17.55, -5.72),
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 17.55, 5.72),
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 12.25, -5.72),
    makeBox(bridgeDeckSpan, 0.62, 0.62, 0, 12.25, 5.72),
  ];
  bridgeGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(trussChordParts, true)), bridgeTrussSteelMat),
  );

  const trussBayW = 8.0;
  const trussH = 5.3;
  const trussDiagLen = Math.hypot(trussBayW * 0.5, trussH);
  const trussDiagAng = Math.atan2(trussH, trussBayW * 0.5);
  const trussBayGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeBox(0.42, trussH, 0.46, -trussBayW * 0.5, 0, 0),
        makeBox(trussDiagLen, 0.38, 0.42, -trussBayW * 0.25, 0, 0, 0, 0, trussDiagAng),
        makeBox(trussDiagLen, 0.38, 0.42, trussBayW * 0.25, 0, 0, 0, 0, -trussDiagAng),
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
      _gondolaDummy.position.set(-212.0 + b * trussBayW, trussMidY, tz);
      _gondolaDummy.rotation.set(0, 0, 0);
      _gondolaDummy.scale.setScalar(1);
      _gondolaDummy.updateMatrix();
      bridgeTrussInst.setMatrixAt(trussIdx, _gondolaDummy.matrix);
      trussIdx += 1;
    }
  }
  bridgeTrussInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(bridgeTrussInst);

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
      bridgeCableParts.push(
        makeCyl(0.42, 0.42, len + 0.35, 6, mx, my, cz, 0, 0, ang - Math.PI * 0.5),
      );
    }
  }
  for (let hx = -188; hx <= 188; hx += 9.5) {
    if (Math.abs(Math.abs(hx) - 82) < 5.5) continue;
    const topY = evalCableY(hx);
    const bottomY = 17.8;
    const drop = topY - bottomY;
    if (drop < 1.2) continue;
    for (const cz of [-6.2, 6.2]) {
      bridgeCableParts.push(makeCyl(0.11, 0.11, drop, 6, hx, bottomY + drop * 0.5, cz));
      bridgeCableParts.push(makeBox(0.75, 0.85, 0.95, hx, topY, cz));
    }
  }
  bridgeGroup.add(
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(bridgeCableParts, true)), bridgeCableMat),
  );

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
      _gondolaDummy.position.set(bx, evalCableY(bx) + 0.36, cz);
      _gondolaDummy.rotation.set(0, 0, 0);
      _gondolaDummy.scale.setScalar(1);
      _gondolaDummy.updateMatrix();
      bridgeCableLightInst.setMatrixAt(clIdx, _gondolaDummy.matrix);
      clIdx += 1;
    }
  }
  bridgeCableLightInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(bridgeCableLightInst);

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
    _gondolaDummy.position.set(-218 + (i / (deckLightCount - 1)) * 436, 19.35, 5.72);
    _gondolaDummy.rotation.set(0, 0, 0);
    _gondolaDummy.scale.setScalar(1);
    _gondolaDummy.updateMatrix();
    bridgeDeckLightInst.setMatrixAt(i, _gondolaDummy.matrix);
  }
  bridgeDeckLightInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(bridgeDeckLightInst);
  const bridgeTowerNightGlowColor = new THREE.Color(0xeef4ff);

  // =========================================================================
  // 7. 建物コライダー登録 ＋ リアル植栽・街具・排水グレーチング・AO 一括構築
  // =========================================================================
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

  const { lampHaloInst, lampHaloMat, aoMat } = buildTakeshibaFloraAndProps({
    group,
    collisionWorld,
    aniso,
    sharedPbr,
    texBundle,
    mats: {
      steelWhiteMat,
      steelNavyMat,
      castIronMat,
      concreteSeawallMat,
      coastalWoodMat,
      darkTimberMat,
      commercialStoneMat,
    },
    lampHaloTex,
    contactAoTex,
    trackGeo,
    trackMat,
    trackTex,
    registerNightEmissive,
  });

  // =========================================================================
  // 8. ランタイム更新（観覧車回転・波アニメ・灯台ビーコン・昼夜発光）
  // =========================================================================
  let elapsedSec = 0;
  let wheelAngle = 0;
  let currentNightFactor = 0;

  const setNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    const nf = currentNightFactor;

    bayWaterMat.color.setRGB(
      0.102 - nf * 0.068,
      0.447 - nf * 0.285,
      0.62 - nf * 0.34,
    );

    lampHaloInst.visible = nf > 0.12;
    lampHaloMat.opacity = Math.max(0, (nf - 0.12) / 0.88) * 0.56;
    aoMat.opacity = 0.34 * (1 - nf * 0.45);
    beaconMat.opacity = Math.max(0, (nf - 0.18) / 0.82) * 0.24;

    // FIX-BAYSIDE-QUALITY1 保護: 吊り橋ライトアップは夕方〜夜間のみ表示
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

    wheelAngle = (wheelAngle + fw.angularSpeedRadSec * safeDt) % (Math.PI * 2);
    wheelRotorGroup.rotation.z = wheelAngle;
    updateFerrisGondolas(wheelAngle);

    bayWaterNormalTex.offset.x = (elapsedSec * 0.022) % 1;
    bayWaterNormalTex.offset.y = (elapsedSec * 0.014) % 1;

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
