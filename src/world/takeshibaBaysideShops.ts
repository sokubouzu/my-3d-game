import * as THREE from 'three';
import { mergeSimpleGeometries } from './infraGeometry';
import { TAKESHIBA_BASE_GROUND_Y } from './takeshibaBaysideConfig';

const SHOP_FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';

export interface TakeshibaShopsBuildOptions {
  readonly group: THREE.Group;
  readonly mktGroup: THREE.Group;
  readonly aniso: number;
  readonly mats: {
    readonly commercialStoneMat: THREE.MeshStandardMaterial;
    readonly coastalWoodMat: THREE.MeshStandardMaterial;
    readonly darkTimberMat: THREE.MeshStandardMaterial;
    readonly castIronMat: THREE.MeshStandardMaterial;
    readonly steelWhiteMat: THREE.MeshStandardMaterial;
    readonly shopInteriorWallMat: THREE.MeshStandardMaterial;
    readonly shopWarmGlowMat: THREE.MeshStandardMaterial;
    readonly archClearGlassMat: THREE.MeshStandardMaterial;
    readonly chalkboardMat: THREE.MeshStandardMaterial;
    readonly wovenAwningMap: THREE.CanvasTexture;
  };
  readonly createSignTexture: (
    title: string,
    subtitle: string,
    bgHex: string,
    accentHex: string,
    textHex: string,
    anisotropy: number,
  ) => THREE.CanvasTexture;
  readonly appendSignFrameAndSpots: (
    cx: number,
    cy: number,
    cz: number,
    faceW: number,
    faceH: number,
    depth: number,
    facing: '+x' | '-x' | '+z' | '-z',
    spotCount: number,
  ) => void;
  readonly makeChalkboardBoardGeo: (
    x: number,
    y: number,
    z: number,
    rotY: number,
  ) => THREE.BufferGeometry;
  readonly trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  readonly trackMat: <T extends THREE.Material>(m: T) => T;
  readonly trackTex: <T extends THREE.Texture>(t: T) => T;
  readonly registerNightEmissive: (
    mat: THREE.MeshStandardMaterial,
    hex: number,
    dayIntensity: number,
    nightIntensity: number,
  ) => void;
}

export interface TakeshibaShopsHandle {
  readonly update: (dt: number) => void;
}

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

function makeSphere(
  r: number,
  wSegs: number,
  hSegs: number,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, wSegs, hSegs);
  g.scale(sx, sy, sz);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeAtlasBox(
  w: number,
  h: number,
  d: number,
  frontRect: readonly [number, number, number, number],
  sideRect: readonly [number, number, number, number],
  x: number,
  y: number,
  z: number,
  ry = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // +X(0..3), -X(4..7), +Y(8..11), -Y(12..15), +Z(16..19), -Z(20..23)
  for (let face = 0; face < 6; face += 1) {
    const isFront = face === 4 || face === 5 || face === 0 || face === 1;
    const [u0, v0, u1, v1] = isFront ? frontRect : sideRect;
    const base = face * 4;
    uv.setXY(base + 0, u0, v1);
    uv.setXY(base + 1, u1, v1);
    uv.setXY(base + 2, u0, v0);
    uv.setXY(base + 3, u1, v0);
  }
  uv.needsUpdate = true;
  if (ry !== 0) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

function makeAtlasPlane(
  w: number,
  h: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  rx = 0,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

/**
 * 頂点カラー付き軽量ジオメトリビルダー（1 DC で多色立体小物・ぬいぐるみ・食材を一括描画）。
 */
interface ColoredMeshBuilder {
  readonly pos: number[];
  readonly norm: number[];
  readonly col: number[];
}

const _tmpColor = new THREE.Color();

function createColoredBuilder(): ColoredMeshBuilder {
  return { pos: [], norm: [], col: [] };
}

function pushColoredGeo(
  builder: ColoredMeshBuilder,
  rawGeo: THREE.BufferGeometry,
  hex: number,
): void {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  const pAttr = geo.attributes.position;
  const nAttr = geo.attributes.normal;
  _tmpColor.setHex(hex);
  const r = _tmpColor.r;
  const g = _tmpColor.g;
  const b = _tmpColor.b;

  for (let i = 0; i < pAttr.count; i += 1) {
    builder.pos.push(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i));
    builder.norm.push(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i));
    builder.col.push(r, g, b);
  }
  if (geo !== rawGeo) geo.dispose();
  rawGeo.dispose();
}

function finalizeColoredGeometry(
  builder: ColoredMeshBuilder,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(builder.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(builder.norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(builder.col, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** ローカル座標系で構築した複数パーツを (tx, ty, tz, ry) へ配置して追加するヘルパー */
function pushLocalGeo(
  builder: ColoredMeshBuilder,
  geo: THREE.BufferGeometry,
  hex: number,
  tx: number,
  ty: number,
  tz: number,
  ry = 0,
  scale = 1,
): void {
  if (scale !== 1) geo.scale(scale, scale, scale);
  if (ry !== 0) geo.rotateY(ry);
  geo.translate(tx, ty, tz);
  pushColoredGeo(builder, geo, hex);
}

// ============================================================================
// 1. 海のぬいぐるみ4種（イルカ・ペンギン・クジラ・カメ）立体造形ヘルパー
// ============================================================================

function appendDolphinPlush(
  b: ColoredMeshBuilder,
  x: number,
  y: number,
  z: number,
  ry: number,
  scale = 1,
  bodyHex = 0x38bdf8,
): void {
  // 胴体（水色）＋白いお腹
  pushLocalGeo(b, makeSphere(0.11, 8, 6, 1.0, 0.92, 1.85, 0, 0.13, 0), bodyHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.088, 7, 5, 0.92, 0.65, 1.55, 0, 0.08, 0.02), 0xf8fafc, x, y, z, ry, scale);
  // くちばし（吻）
  pushLocalGeo(b, makeCyl(0.025, 0.052, 0.11, 7, 0, 0.11, 0.22, Math.PI * 0.5, 0, 0), bodyHex, x, y, z, ry, scale);
  // 背びれ・左右胸びれ・尾びれ
  pushLocalGeo(b, makeBox(0.024, 0.095, 0.07, 0, 0.23, -0.02, -0.35, 0, 0), bodyHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.11, 0.02, 0.06, -0.11, 0.1, 0.05, 0, 0.25, -0.25), bodyHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.11, 0.02, 0.06, 0.11, 0.1, 0.05, 0, -0.25, 0.25), bodyHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.16, 0.022, 0.075, 0, 0.12, -0.22), bodyHex, x, y, z, ry, scale);
  // つぶらな目（左右）
  pushLocalGeo(b, makeSphere(0.015, 5, 4, 1, 1, 1, -0.072, 0.155, 0.145), 0x111827, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.015, 5, 4, 1, 1, 1, 0.072, 0.155, 0.145), 0x111827, x, y, z, ry, scale);
}

function appendPenguinPlush(
  b: ColoredMeshBuilder,
  x: number,
  y: number,
  z: number,
  ry: number,
  scale = 1,
  backHex = 0x1e3a5f,
): void {
  // 丸い胴体＋頭
  pushLocalGeo(b, makeSphere(0.115, 8, 6, 1.0, 1.28, 0.96, 0, 0.15, 0), backHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.088, 8, 6, 1.0, 0.96, 0.96, 0, 0.3, 0.01), backHex, x, y, z, ry, scale);
  // ふっくら白いお腹＆顔頬
  pushLocalGeo(b, makeSphere(0.092, 7, 5, 0.92, 1.15, 0.65, 0, 0.15, 0.058), 0xf8fafc, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.068, 6, 5, 0.95, 0.8, 0.55, 0, 0.295, 0.055), 0xf8fafc, x, y, z, ry, scale);
  // オレンジのくちばし＆足
  pushLocalGeo(b, makeCyl(0.008, 0.028, 0.06, 6, 0, 0.29, 0.105, Math.PI * 0.5, 0, 0), 0xf59e0b, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.055, 0.022, 0.075, -0.052, 0.012, 0.04), 0xf59e0b, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.055, 0.022, 0.075, 0.052, 0.012, 0.04), 0xf59e0b, x, y, z, ry, scale);
  // 左右フリッパー
  pushLocalGeo(b, makeBox(0.028, 0.12, 0.06, -0.115, 0.17, 0.01, 0, 0, 0.24), backHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.028, 0.12, 0.06, 0.115, 0.17, 0.01, 0, 0, -0.24), backHex, x, y, z, ry, scale);
  // 目
  pushLocalGeo(b, makeSphere(0.014, 5, 4, 1, 1, 1, -0.036, 0.315, 0.088), 0x111827, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.014, 5, 4, 1, 1, 1, 0.036, 0.315, 0.088), 0x111827, x, y, z, ry, scale);
}

function appendWhalePlush(
  b: ColoredMeshBuilder,
  x: number,
  y: number,
  z: number,
  ry: number,
  scale = 1,
  bodyHex = 0x1d4ed8,
): void {
  // ふっくらクジラ胴体＋クリーム色のお腹
  pushLocalGeo(b, makeSphere(0.135, 8, 6, 1.05, 0.92, 1.55, 0, 0.13, 0.02), bodyHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.115, 7, 5, 0.98, 0.62, 1.38, 0, 0.075, 0.04), 0xe0f2fe, x, y, z, ry, scale);
  // 胸びれ・広い尾びれ
  pushLocalGeo(b, makeBox(0.11, 0.024, 0.065, -0.14, 0.09, 0.04, 0, 0.18, -0.2), bodyHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.11, 0.024, 0.065, 0.14, 0.09, 0.04, 0, -0.18, 0.2), bodyHex, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.2, 0.026, 0.085, 0, 0.13, -0.22, 0.18, 0, 0), bodyHex, x, y, z, ry, scale);
  // 目
  pushLocalGeo(b, makeSphere(0.016, 5, 4, 1, 1, 1, -0.105, 0.13, 0.15), 0x111827, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.016, 5, 4, 1, 1, 1, 0.105, 0.13, 0.15), 0x111827, x, y, z, ry, scale);
}

function appendTurtlePlush(
  b: ColoredMeshBuilder,
  x: number,
  y: number,
  z: number,
  ry: number,
  scale = 1,
): void {
  // 甲羅（深緑ドーム＋明るい縁）
  pushLocalGeo(b, makeSphere(0.13, 8, 6, 1.05, 0.62, 1.22, 0, 0.1, -0.01), 0x15803d, x, y, z, ry, scale);
  pushLocalGeo(b, makeCyl(0.135, 0.14, 0.032, 9, 0, 0.065, -0.01), 0x86efac, x, y, z, ry, scale);
  // 頭＆4本ヒレ（若草色）
  pushLocalGeo(b, makeSphere(0.06, 7, 5, 0.95, 0.92, 1.08, 0, 0.125, 0.17), 0x4ade80, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.12, 0.025, 0.06, -0.14, 0.06, 0.07, 0, 0.35, -0.12), 0x4ade80, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.12, 0.025, 0.06, 0.14, 0.06, 0.07, 0, -0.35, 0.12), 0x4ade80, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.085, 0.024, 0.055, -0.11, 0.055, -0.11, 0, -0.3, -0.08), 0x4ade80, x, y, z, ry, scale);
  pushLocalGeo(b, makeBox(0.085, 0.024, 0.055, 0.11, 0.055, -0.11, 0, 0.3, 0.08), 0x4ade80, x, y, z, ry, scale);
  // 目
  pushLocalGeo(b, makeSphere(0.013, 5, 4, 1, 1, 1, -0.038, 0.145, 0.215), 0x111827, x, y, z, ry, scale);
  pushLocalGeo(b, makeSphere(0.013, 5, 4, 1, 1, 1, 0.038, 0.145, 0.215), 0x111827, x, y, z, ry, scale);
}

// ============================================================================
// 2. 共有 512px お土産パッケージ＆値札POP アトラス / 屋台メニューボード アトラス
// ============================================================================

/**
 * 512x512 お土産パッケージ・ギフト箱・紙袋・値札POP 共有アトラス（3x2 グリッド）。
 * 各セル UV:
 * - (0,1) 左上: とうきょうわん クッキー（青波＋灯台）
 * - (1,1) 中上: たけしば サブレ（夕焼け＋帆船）
 * - (2,1) 右上: かんらんしゃ チョコ（紺＋観覧車）
 * - (0,0) 左下: イルカ まんじゅう（水色＋イルカ）
 * - (1,0) 中下: たけしばマーケット 紙袋（クリーム＋リボン帯）
 * - (2,0) 右下: 値札POP（にんき！おみやげ ¥500〜）
 */
function createSouvenirPackageAtlas(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cw = size / 3;
    const ch = size / 2;

    const drawCard = (
      col: number,
      rowTop: number,
      bg1: string,
      bg2: string,
      border: string,
      title: string,
      sub: string,
      drawIcon: (cx: number, cy: number) => void,
    ) => {
      const x0 = col * cw;
      const y0 = rowTop * ch;
      const grad = ctx.createLinearGradient(x0, y0, x0, y0 + ch);
      grad.addColorStop(0, bg1);
      grad.addColorStop(1, bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, cw, ch);

      ctx.strokeStyle = border;
      ctx.lineWidth = 6;
      ctx.strokeRect(x0 + 6, y0 + 6, cw - 12, ch - 12);

      drawIcon(x0 + cw * 0.5, y0 + ch * 0.42);

      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(x0 + 12, y0 + ch * 0.67, cw - 24, ch * 0.25);

      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 17px ${SHOP_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, x0 + cw * 0.5, y0 + ch * 0.76, cw - 30);

      ctx.fillStyle = '#475569';
      ctx.font = `bold 12px ${SHOP_FONT}`;
      ctx.fillText(sub, x0 + cw * 0.5, y0 + ch * 0.87, cw - 30);
    };

    // (0, top) とうきょうわん クッキー
    drawCard(0, 0, '#0369a1', '#0ea5e9', '#bae6fd', 'とうきょうわん クッキー', 'TOKYO BAY COOKIE', (cx, cy) => {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(cx + 34, cy - 30, 14, 0, Math.PI * 2);
      ctx.fill();
      // 灯台
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 12, cy - 36, 24, 54);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx - 12, cy - 18, 24, 12);
      ctx.fillRect(cx - 16, cy - 42, 32, 8);
      // 波
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx - 26, cy + 28, 18, Math.PI, 0);
      ctx.arc(cx + 10, cy + 28, 18, Math.PI, 0);
      ctx.stroke();
    });

    // (1, top) たけしば サブレ
    drawCard(1, 0, '#d97706', '#f59e0b', '#fef3c7', 'たけしば サブレ', 'TAKESHIBA SABLE', (cx, cy) => {
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(cx, cy - 12, 26, 0, Math.PI * 2);
      ctx.fill();
      // 帆船
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.moveTo(cx - 32, cy + 16);
      ctx.lineTo(cx + 32, cy + 16);
      ctx.lineTo(cx + 22, cy + 32);
      ctx.lineTo(cx - 22, cy + 32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx - 2, cy - 34);
      ctx.lineTo(cx + 26, cy + 12);
      ctx.lineTo(cx - 2, cy + 12);
      ctx.closePath();
      ctx.fill();
    });

    // (2, top) かんらんしゃ チョコ
    drawCard(2, 0, '#312e81', '#be185d', '#fbcfe8', 'かんらんしゃ チョコ', 'BAYSIDE CHOCO', (cx, cy) => {
      ctx.strokeStyle = '#f9a8d4';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 34, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 4);
        ctx.lineTo(cx + Math.cos(a) * 34, cy - 4 + Math.sin(a) * 34);
        ctx.stroke();
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 36, cy - 4 + Math.sin(a) * 36, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // (0, bottom) イルカ まんじゅう
    drawCard(0, 1, '#0d9488', '#2dd4bf', '#ccfbf1', 'イルカ まんじゅう', 'うみの おみやげ', (cx, cy) => {
      ctx.fillStyle = '#f0fdfa';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 38, 22, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.arc(cx + 16, cy - 5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#99f6e4';
      ctx.beginPath();
      ctx.moveTo(cx - 32, cy + 4);
      ctx.lineTo(cx - 48, cy - 12);
      ctx.lineTo(cx - 44, cy + 16);
      ctx.closePath();
      ctx.fill();
    });

    // (1, bottom) たけしばマーケット 紙袋
    drawCard(1, 1, '#fff7ed', '#fed7aa', '#9f1239', 'たけしば マーケット', 'おみやげ バッグ', (cx, cy) => {
      ctx.fillStyle = '#9f1239';
      ctx.fillRect(cx - 60, cy - 4, 120, 18);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(cx, cy + 5, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9f1239';
      ctx.font = `bold 16px ${SHOP_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('海', cx, cy + 6);
    });

    // (2, bottom) 値札POP（にんき！おみやげ）
    const px = 2 * cw;
    const py = ch;
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(px, py, cw, ch);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 8;
    ctx.strokeRect(px + 8, py + 8, cw - 16, ch - 16);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(px + 18, py + 22, cw - 36, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 24px ${SHOP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ にんき！', px + cw * 0.5, py + 45);
    ctx.fillStyle = '#1e293b';
    ctx.font = `bold 22px ${SHOP_FONT}`;
    ctx.fillText('うみの おみやげ', px + cw * 0.5, py + 112, cw - 28);
    ctx.fillStyle = '#b91c1c';
    ctx.font = `bold 34px ${SHOP_FONT}`;
    ctx.fillText('¥500〜', px + cw * 0.5, py + 174);
    ctx.fillStyle = '#475569';
    ctx.font = `bold 15px ${SHOP_FONT}`;
    ctx.fillText('ぬいぐるみ・おかし', px + cw * 0.5, py + 222, cw - 24);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 512x512 屋台3店舗＆マーケットカウンター用 明るいメニューポスター＆POP 共有アトラス（2x2 グリッド）。
 * - 左上 (0,0.5..0.5,1): ソフトクリーム メニュー
 * - 右上 (0.5,0.5..1,1): たこやき メニュー
 * - 左下 (0,0..0.5,0.5): クレープ＆ドリンク メニュー
 * - 右下 (0.5,0..1,0.5): おみやげ たけしばマーケット カウンター案内＆のぼり柄
 */
function createStallMenuAtlas(aniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size / 2;

    const drawMenuQuad = (
      qx: number,
      qy: number,
      bg: string,
      headerBg: string,
      headerText: string,
      items: ReadonlyArray<readonly [string, string, string]>,
    ) => {
      ctx.fillStyle = bg;
      ctx.fillRect(qx, qy, h, h);
      ctx.strokeStyle = headerBg;
      ctx.lineWidth = 8;
      ctx.strokeRect(qx + 6, qy + 6, h - 12, h - 12);

      ctx.fillStyle = headerBg;
      ctx.fillRect(qx + 10, qy + 10, h - 20, 50);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 24px ${SHOP_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(headerText, qx + h * 0.5, qy + 36, h - 28);

      for (let i = 0; i < items.length; i += 1) {
        const [name, price, dotColor] = items[i];
        const rowY = qy + 92 + i * 52;
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(qx + 32, rowY, 12, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.font = `bold 19px ${SHOP_FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(name, qx + 52, rowY, h - 115);

        ctx.fillStyle = '#b91c1c';
        ctx.font = `bold 20px ${SHOP_FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(price, qx + h - 20, rowY);
      }
    };

    // 左上: ソフトクリーム
    drawMenuQuad(0, 0, '#f0f9ff', '#0284c7', '🍦 ソフトクリーム', [
      ['バニラ ソフト', '¥350', '#fef3c7'],
      ['うみ ラムネ', '¥380', '#38bdf8'],
      ['いちご ミックス', '¥380', '#f472b6'],
    ]);

    // 右上: たこやき
    drawMenuQuad(h, 0, '#fff7ed', '#b91c1c', '🐙 あつあつ たこやき', [
      ['ソース・マヨ 6こ', '¥450', '#92400e'],
      ['ねぎ たこやき', '¥500', '#16a34a'],
      ['チーズ たこやき', '¥520', '#facc15'],
    ]);

    // 左下: クレープ＆ドリンク
    drawMenuQuad(0, h, '#fefce8', '#d97706', '🍓 クレープ＆ドリンク', [
      ['いちご クリーム', '¥420', '#ef4444'],
      ['チョコ バナナ', '¥400', '#78350f'],
      ['うみ ソーダ', '¥300', '#0ea5e9'],
    ]);

    // 右下: たけしばマーケット案内＆レジPOP
    drawMenuQuad(h, h, '#fdf2f8', '#9f1239', '🎁 たけしば おみやげ', [
      ['うみの ぬいぐるみ', '¥900', '#38bdf8'],
      ['とうきょうわん 菓子', '¥650', '#f59e0b'],
      ['マリン ざっか', '¥450', '#14b8a6'],
    ]);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/** 64x64 控えめな湯気パーティクル用ソフト放射テクスチャ */
function createSteamSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 2, h, h, h - 2);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.45, 'rgba(248, 250, 252, 0.32)');
    grad.addColorStop(1.0, 'rgba(248, 250, 252, 0.0)');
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

/** 店舗共通レジ＆注文トレイを色付きビルダーへ追加 */
function appendRegisterAndTray(
  b: ColoredMeshBuilder,
  regX: number,
  topY: number,
  regZ: number,
  trayX: number,
  trayZ: number,
  ry: number,
  trayHex: number,
): void {
  // レジ本体・キャッシュドロワー・傾斜画面・キーパッド
  pushLocalGeo(b, makeBox(0.38, 0.1, 0.34, 0, 0.05, 0), 0x1e293b, regX, topY, regZ, ry);
  pushLocalGeo(b, makeBox(0.32, 0.18, 0.24, 0, 0.19, 0.03), 0x334155, regX, topY, regZ, ry);
  pushLocalGeo(b, makeBox(0.24, 0.11, 0.03, 0, 0.24, -0.09, -0.35, 0, 0), 0x38bdf8, regX, topY, regZ, ry);
  pushLocalGeo(b, makeBox(0.22, 0.03, 0.14, 0, 0.14, -0.07, 0.25, 0, 0), 0xe2e8f0, regX, topY, regZ, ry);
  // 注文・おつりトレイ
  pushLocalGeo(b, makeBox(0.34, 0.025, 0.24, 0, 0.014, 0), trayHex, trayX, topY, trayZ, ry);
  pushLocalGeo(b, makeBox(0.28, 0.012, 0.18, 0, 0.028, 0), 0xf8fafc, trayX, topY, trayZ, ry);
}

/**
 * PHASE 6-BAYSIDE-LIFE1:
 * ① 屋台 3 店舗の「シャッター閉鎖感」完全解消＋明るい店内＆店員視認構造＋店ごとのリアル調理器具・商品・湯気・提灯・のぼり
 * ② おみやげ「たけしばマーケット」の立体商品全面刷新（海のぬいぐるみ 4 種・パッケージ菓子・紙袋・ミニ帆船ボトル・マグ・キーホルダー・ビーチグッズ・値札 POP）＆東側オープンレジカウンター新設
 */
export function buildTakeshibaShopsAndMarket(
  opts: TakeshibaShopsBuildOptions,
): TakeshibaShopsHandle {
  const {
    group,
    mktGroup,
    aniso,
    mats,
    createSignTexture,
    appendSignFrameAndSpots,
    makeChalkboardBoardGeo,
    trackGeo,
    trackMat,
    trackTex,
    registerNightEmissive,
  } = opts;

  const souvenirAtlasTex = trackTex(createSouvenirPackageAtlas(aniso));
  const souvenirAtlasMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: souvenirAtlasTex,
      roughness: 0.52,
      metalness: 0.05,
      envMapIntensity: 0.82,
    }),
  );

  const stallMenuAtlasTex = trackTex(createStallMenuAtlas(aniso));
  const stallMenuMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: stallMenuAtlasTex,
      emissiveMap: stallMenuAtlasTex,
      roughness: 0.4,
      metalness: 0.04,
      envMapIntensity: 0.82,
    }),
  );
  registerNightEmissive(stallMenuMat, 0xffffff, 0.16, 0.85);

  const coloredPropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.08,
      envMapIntensity: 0.82,
    }),
  );

  const lanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.65,
      metalness: 0.02,
      envMapIntensity: 0.78,
    }),
  );
  registerNightEmissive(lanternMat, 0xff6b35, 0.24, 1.35);

  // =========================================================================
  // A. おみやげ「たけしばマーケット」商品陳列全面刷新 ＋ 東側オープンレジカウンター
  //    mktGroup ローカル座標（ワールド原点 -44.0, y0, 35.5）
  //    東カウンター店員ローカル (11.98, 0.14, 3.55) = ワールド (-32.02, 39.05)
  // =========================================================================
  const mktColorProps = createColoredBuilder();
  const mktPkgGeos: THREE.BufferGeometry[] = [];
  const mktGlassBottleGeos: THREE.BufferGeometry[] = [];
  const mktMenuPlaneGeos: THREE.BufferGeometry[] = [];

  // 6 種のパッケージ UV 矩形 (u0, v0, u1, v1)
  const pkgRects: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.01, 0.51, 0.323, 0.99], // とうきょうわん クッキー
    [0.343, 0.51, 0.656, 0.99], // たけしば サブレ
    [0.676, 0.51, 0.99, 0.99], // かんらんしゃ チョコ
    [0.01, 0.01, 0.323, 0.49], // イルカ まんじゅう
    [0.343, 0.01, 0.656, 0.49], // たけしばマーケット 紙袋
  ];
  const popTagRect: readonly [number, number, number, number] = [0.676, 0.01, 0.99, 0.49];

  // A-1. 東側オープンレジカウンター設備（ローカル z ∈ [+1.7, +5.4], x = 12.62）
  //      カウンター天板＋レジ＋注文トレイ＋紙袋＋POPスタンド＋背面おみやげ案内ボード
  appendRegisterAndTray(mktColorProps, 12.56, 1.12, 2.52, 12.6, 3.65, Math.PI * 0.5, 0x9f1239);
  // カウンター横の紙袋＆おすすめぬいぐるみ展示
  mktPkgGeos.push(makeAtlasBox(0.24, 0.34, 0.32, pkgRects[4], pkgRects[4], 12.58, 1.29, 4.55, Math.PI * 0.5));
  mktPkgGeos.push(makeAtlasBox(0.22, 0.32, 0.28, pkgRects[4], pkgRects[4], 12.58, 1.28, 4.92, Math.PI * 0.5));
  appendDolphinPlush(mktColorProps, 12.58, 1.12, 4.12, Math.PI * 0.55, 0.78, 0x38bdf8);
  // 卓上値札POP
  mktPkgGeos.push(makeAtlasBox(0.03, 0.24, 0.18, popTagRect, popTagRect, 12.64, 1.24, 3.05, 0));
  // カウンター背面壁の案内ポスター（ローカル x=11.43, y=2.15, z=3.55）
  mktMenuPlaneGeos.push(
    makeAtlasPlane(2.15, 1.15, 0.51, 0.01, 0.99, 0.49, 11.44, 2.15, 3.55, Math.PI * 0.5),
  );

  // A-2. 東側ショーウィンドウ内 3 段棚（ローカル z ∈ [-4.7, +1.4], x = 11.82）
  //      下段 y=1.25: 菓子ギフト箱＆紙袋 / 中段 y=1.95: 海のぬいぐるみコーナー / 上段 y=2.65: マリン雑貨＆ミニ帆船ボトル
  for (let k = 0; k < 7; k += 1) {
    const sz = -4.2 + k * 0.88;
    const rect = pkgRects[k % pkgRects.length];
    const hBox = k % 3 === 0 ? 0.36 : 0.26;
    const dBox = k % 2 === 0 ? 0.38 : 0.3;
    mktPkgGeos.push(makeAtlasBox(0.26, hBox, dBox, rect, rect, 11.84, 1.25 + hBox * 0.5, sz, Math.PI * 0.5));
    if (k % 2 === 1) {
      mktPkgGeos.push(makeAtlasBox(0.22, 0.22, 0.28, pkgRects[(k + 2) % 4], pkgRects[(k + 2) % 4], 11.82, 1.25 + hBox + 0.11, sz, Math.PI * 0.5));
    }
  }
  // 中段：海のぬいぐるみ 4 種勢ぞろい（東側通り +X 向き）
  const eastPlushZs = [-4.2, -3.3, -2.4, -1.5, -0.6, 0.3, 1.1];
  for (let k = 0; k < eastPlushZs.length; k += 1) {
    const sz = eastPlushZs[k];
    const yaw = Math.PI * 0.5 + (k % 2 === 0 ? 0.14 : -0.14);
    const kind = k % 4;
    if (kind === 0) appendDolphinPlush(mktColorProps, 11.86, 1.95, sz, yaw, 1.02, k === 0 ? 0x38bdf8 : 0x60a5fa);
    else if (kind === 1) appendPenguinPlush(mktColorProps, 11.86, 1.95, sz, yaw, 1.0, 0x1e3a5f);
    else if (kind === 2) appendWhalePlush(mktColorProps, 11.86, 1.95, sz, yaw, 1.0, 0x1d4ed8);
    else appendTurtlePlush(mktColorProps, 11.86, 1.95, sz, yaw, 1.02);
  }
  // 上段：ミニチュア帆船ボトル・マグカップ・キーホルダー掛けラック
  const mugColors = [0x0284c7, 0xf43f5e, 0xf59e0b, 0x14b8a6, 0xf8fafc];
  for (let k = 0; k < 6; k += 1) {
    const sz = -4.1 + k * 1.04;
    if (k % 3 === 0) {
      // ミニチュア帆船ボトル（横向きガラス瓶＋コルク＋中の小さな木造船と白帆）
      mktGlassBottleGeos.push(makeCyl(0.085, 0.085, 0.3, 8, 11.86, 2.74, sz, Math.PI * 0.5, 0, 0));
      pushLocalGeo(mktColorProps, makeCyl(0.036, 0.042, 0.06, 6, 0, 0, 0.17, Math.PI * 0.5, 0, 0), 0xb45309, 11.86, 2.74, sz);
      pushLocalGeo(mktColorProps, makeBox(0.06, 0.035, 0.16, 0, -0.02, -0.01), 0x78350f, 11.86, 2.74, sz);
      pushLocalGeo(mktColorProps, makeBox(0.018, 0.085, 0.06, 0, 0.035, 0.01), 0xf8fafc, 11.86, 2.74, sz);
      pushLocalGeo(mktColorProps, makeBox(0.09, 0.03, 0.2, 0, 0.015, 0), 0x713f12, 11.86, 2.65, sz);
    } else if (k % 3 === 1) {
      // カラフルなマリンマグカップ 2 個セット
      for (const dz of [-0.14, 0.14]) {
        const mc = mugColors[(k + (dz > 0 ? 1 : 0)) % mugColors.length];
        pushLocalGeo(mktColorProps, makeCyl(0.062, 0.058, 0.14, 8, 0, 0.07, 0), mc, 11.86, 2.65, sz + dz);
        pushLocalGeo(mktColorProps, makeBox(0.024, 0.08, 0.055, 0, 0.075, 0.07), mc, 11.86, 2.65, sz + dz);
      }
    } else {
      // 貝殻・キーホルダー掛け回転ラック
      pushLocalGeo(mktColorProps, makeCyl(0.016, 0.02, 0.38, 6, 0, 0.19, 0), 0x94a3b8, 11.86, 2.65, sz);
      pushLocalGeo(mktColorProps, makeCyl(0.11, 0.12, 0.022, 8, 0, 0.012, 0), 0x475569, 11.86, 2.65, sz);
      pushLocalGeo(mktColorProps, makeBox(0.02, 0.02, 0.34, 0, 0.35, 0), 0x94a3b8, 11.86, 2.65, sz);
      for (let c = 0; c < 4; c += 1) {
        const cz = -0.12 + c * 0.08;
        const charmHex = [0x38bdf8, 0xfbbf24, 0xf472b6, 0x34d399][c];
        pushLocalGeo(mktColorProps, makeSphere(0.026, 5, 4, 1, 1.2, 0.7, 0, 0.28, cz), charmHex, 11.86, 2.65, sz);
      }
    }
  }

  // A-3. 南側ショーウィンドウ内 3 段棚（ローカル x ∈ [-7.2, +7.2], z = 6.30, 南 +Z 向き）
  //      下段 y=1.25: 菓子ギフト箱＆おみやげ紙袋 / 中段 y=1.95: 海のぬいぐるみ大集合 / 上段 y=2.65: 雑貨＆POP
  for (let k = 0; k < 13; k += 1) {
    const sx = -6.6 + k * 1.1;
    const rect = pkgRects[k % pkgRects.length];
    const wBox = k % 2 === 0 ? 0.42 : 0.32;
    const hBox = k % 3 === 0 ? 0.36 : 0.26;
    mktPkgGeos.push(makeAtlasBox(wBox, hBox, 0.26, rect, rect, sx, 1.25 + hBox * 0.5, 6.3));
    if (k % 3 === 1) {
      mktPkgGeos.push(makeAtlasBox(0.28, 0.22, 0.22, pkgRects[(k + 1) % 4], pkgRects[(k + 1) % 4], sx, 1.25 + hBox + 0.11, 6.28));
    }
  }
  for (let k = 0; k < 12; k += 1) {
    const sx = -6.4 + k * 1.16;
    const yaw = (k % 2 === 0 ? 0.16 : -0.16);
    const kind = k % 4;
    if (kind === 0) appendDolphinPlush(mktColorProps, sx, 1.95, 6.3, yaw, 1.04, k % 8 === 0 ? 0x38bdf8 : 0x818cf8);
    else if (kind === 1) appendPenguinPlush(mktColorProps, sx, 1.95, 6.3, yaw, 1.02, 0x1e293b);
    else if (kind === 2) appendWhalePlush(mktColorProps, sx, 1.95, 6.3, yaw, 1.02, 0x2563eb);
    else appendTurtlePlush(mktColorProps, sx, 1.95, 6.3, yaw, 1.04);
  }
  for (let k = 0; k < 10; k += 1) {
    const sx = -6.3 + k * 1.4;
    if (k % 3 === 0) {
      // 帆船ボトル
      mktGlassBottleGeos.push(makeCyl(0.085, 0.085, 0.32, 8, sx, 2.74, 6.3, 0, 0, Math.PI * 0.5));
      pushLocalGeo(mktColorProps, makeCyl(0.036, 0.042, 0.06, 6, 0.18, 0, 0, 0, 0, Math.PI * 0.5), 0xb45309, sx, 2.74, 6.3);
      pushLocalGeo(mktColorProps, makeBox(0.16, 0.035, 0.06, -0.01, -0.02, 0), 0x78350f, sx, 2.74, 6.3);
      pushLocalGeo(mktColorProps, makeBox(0.06, 0.085, 0.018, 0.01, 0.035, 0), 0xf8fafc, sx, 2.74, 6.3);
      pushLocalGeo(mktColorProps, makeBox(0.2, 0.03, 0.09, 0, 0.015, 0), 0x713f12, sx, 2.65, 6.3);
    } else if (k % 3 === 1) {
      // 値札POP＋マリンマグカップ
      mktPkgGeos.push(makeAtlasBox(0.24, 0.28, 0.04, popTagRect, popTagRect, sx - 0.16, 2.79, 6.32));
      const mc = mugColors[k % mugColors.length];
      pushLocalGeo(mktColorProps, makeCyl(0.065, 0.06, 0.15, 8, 0.14, 0.075, 0), mc, sx, 2.65, 6.3);
      pushLocalGeo(mktColorProps, makeBox(0.05, 0.08, 0.024, 0.21, 0.08, 0), mc, sx, 2.65, 6.3);
    } else {
      // キーホルダー掛けラック
      pushLocalGeo(mktColorProps, makeCyl(0.016, 0.02, 0.38, 6, 0, 0.19, 0), 0x94a3b8, sx, 2.65, 6.3);
      pushLocalGeo(mktColorProps, makeCyl(0.11, 0.12, 0.022, 8, 0, 0.012, 0), 0x475569, sx, 2.65, 6.3);
      pushLocalGeo(mktColorProps, makeBox(0.34, 0.02, 0.02, 0, 0.35, 0), 0x94a3b8, sx, 2.65, 6.3);
      for (let c = 0; c < 4; c += 1) {
        const cx = -0.12 + c * 0.08;
        const charmHex = [0x0ea5e9, 0xf59e0b, 0xec4899, 0x10b981][c];
        pushLocalGeo(mktColorProps, makeSphere(0.026, 5, 4, 1, 1.2, 0.7, cx, 0.28, 0), charmHex, sx, 2.65, 6.3);
      }
    }
  }

  // A-4. 店頭屋外ディスプレイ台（ローカル x = 13.8, z ∈ [-5.3, -0.7] / 下段 y=0.92, 上段 y=1.26）
  //      海のぬいぐるみ・おみやげ菓子箱・カラフル浮き輪＆ビーチボール・値札POPスタンド
  appendDolphinPlush(mktColorProps, 13.66, 1.26, -4.65, Math.PI * 0.45, 1.08, 0x38bdf8);
  appendPenguinPlush(mktColorProps, 13.66, 1.26, -3.75, Math.PI * 0.52, 1.06, 0x1e3a5f);
  appendWhalePlush(mktColorProps, 13.66, 1.26, -2.85, Math.PI * 0.48, 1.05, 0x1d4ed8);
  appendTurtlePlush(mktColorProps, 13.66, 1.26, -1.95, Math.PI * 0.56, 1.08);
  appendDolphinPlush(mktColorProps, 13.66, 1.26, -1.15, Math.PI * 0.4, 0.96, 0xf472b6);

  // 下段前面：パッケージおみやげ箱＆ビーチグッズ（ビーチボール・浮き輪・砂遊びバケツ）
  mktPkgGeos.push(makeAtlasBox(0.32, 0.26, 0.44, pkgRects[0], pkgRects[0], 14.08, 1.05, -4.55, Math.PI * 0.5));
  mktPkgGeos.push(makeAtlasBox(0.32, 0.26, 0.44, pkgRects[1], pkgRects[1], 14.08, 1.05, -3.65, Math.PI * 0.5));
  mktPkgGeos.push(makeAtlasBox(0.3, 0.28, 0.4, pkgRects[2], pkgRects[2], 14.08, 1.06, -2.75, Math.PI * 0.5));
  // カラフルなビーチボール＆浮き輪＆バケツ
  pushLocalGeo(mktColorProps, makeSphere(0.16, 8, 6, 1, 1, 1, 0, 0.16, 0), 0xf43f5e, 14.06, 0.92, -1.9);
  pushLocalGeo(mktColorProps, makeSphere(0.165, 8, 6, 0.42, 1.01, 1.01, 0, 0.16, 0), 0xfef08a, 14.06, 0.92, -1.9);
  const floatRingGeo = new THREE.TorusGeometry(0.16, 0.055, 6, 12);
  floatRingGeo.rotateX(Math.PI * 0.5);
  pushLocalGeo(mktColorProps, floatRingGeo, 0x0ea5e9, 14.06, 0.98, -1.2);
  const floatRingGeo2 = new THREE.TorusGeometry(0.15, 0.05, 6, 12);
  floatRingGeo2.rotateX(Math.PI * 0.5);
  pushLocalGeo(mktColorProps, floatRingGeo2, 0xfb7185, 14.06, 1.08, -1.2);
  // 店頭ラックの値札POPスタンド（2基）
  mktPkgGeos.push(makeAtlasBox(0.04, 0.3, 0.24, popTagRect, popTagRect, 14.12, 1.48, -4.15));
  mktPkgGeos.push(makeAtlasBox(0.04, 0.3, 0.24, popTagRect, popTagRect, 14.12, 1.48, -1.5));
  pushLocalGeo(mktColorProps, makeCyl(0.012, 0.014, 0.42, 5, 0, 0.21, 0), 0x475569, 14.12, 0.92, -4.15);
  pushLocalGeo(mktColorProps, makeCyl(0.012, 0.014, 0.42, 5, 0, 0.21, 0), 0x475569, 14.12, 0.92, -1.5);

  // マーケット商品メッシュを一括登録（計 4 DC）
  const mktColorMesh = new THREE.Mesh(
    trackGeo(finalizeColoredGeometry(mktColorProps)),
    coloredPropMat,
  );
  mktColorMesh.receiveShadow = true;
  const mktPkgMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktPkgGeos, true)),
    souvenirAtlasMat,
  );
  mktPkgMesh.receiveShadow = true;
  const mktBottleMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktGlassBottleGeos, true)),
    mats.archClearGlassMat,
  );
  mktBottleMesh.renderOrder = 2;
  const mktMenuMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(mktMenuPlaneGeos, true)),
    stallMenuMat,
  );
  mktGroup.add(mktColorMesh, mktPkgMesh, mktBottleMesh, mktMenuMesh);

  // =========================================================================
  // B. 海辺の屋台 3 店舗（完全開放カウンター・明るい店内・背面棚＆メニュー・店別調理小物）
  //    ① うみべのソフトクリーム (13.25, 41.0)
  //    ② あつあつたこやき       (22.75, 41.0)
  //    ③ クレープ＆ドリンク     (32.25, 41.0)
  // =========================================================================
  const stallDefs: ReadonlyArray<{
    readonly kind: 'softcream' | 'takoyaki' | 'crepe';
    readonly cx: number;
    readonly cz: number;
    readonly title: string;
    readonly sub: string;
    readonly awningHex: number;
    readonly signBg: string;
    readonly signAccent: string;
    readonly menuUv: readonly [number, number, number, number];
  }> = [
    {
      kind: 'softcream',
      cx: 13.25,
      cz: 41.0,
      title: 'うみべの ソフトクリーム',
      sub: 'バニラ・うみソーダ ¥350',
      awningHex: 0x0284c7,
      signBg: '#0c4a6e',
      signAccent: '#38bdf8',
      menuUv: [0.01, 0.51, 0.49, 0.99],
    },
    {
      kind: 'takoyaki',
      cx: 22.75,
      cz: 41.0,
      title: 'あつあつ たこやき',
      sub: 'できたて 6こいり ¥450',
      awningHex: 0xb91c1c,
      signBg: '#7f1d1d',
      signAccent: '#f97316',
      menuUv: [0.51, 0.51, 0.99, 0.99],
    },
    {
      kind: 'crepe',
      cx: 32.25,
      cz: 41.0,
      title: 'クレープ ＆ ドリンク',
      sub: 'いちご・バナナチョコ ¥400',
      awningHex: 0xd97706,
      signBg: '#78350f',
      signAccent: '#facc15',
      menuUv: [0.01, 0.01, 0.49, 0.49],
    },
  ];

  const stallStoneParts: THREE.BufferGeometry[] = [];
  const stallWoodParts: THREE.BufferGeometry[] = [];
  const stallInteriorWallParts: THREE.BufferGeometry[] = [];
  const stallMetalParts: THREE.BufferGeometry[] = [];
  const stallGlowParts: THREE.BufferGeometry[] = [];
  const stallChalkParts: THREE.BufferGeometry[] = [];
  const stallMenuPosterParts: THREE.BufferGeometry[] = [];
  const stallLanternParts: THREE.BufferGeometry[] = [];
  const stallColorProps = createColoredBuilder();

  const y0 = TAKESHIBA_BASE_GROUND_Y;

  for (let i = 0; i < stallDefs.length; i += 1) {
    const st = stallDefs[i];
    const counterTopY = y0 + 1.15;
    const counterZ = st.cz - 1.98;

    // 1) 外装タイル腰壁（正面 y=0..1.04 のみ・上部 y=1.15..3.25 は完全開放！）＋左右下半腰壁＋薄い背面壁
    stallStoneParts.push(
      makeBox(6.1, 1.04, 0.52, st.cx, y0 + 0.52, counterZ),
      makeBox(0.36, 1.04, 4.15, st.cx - 2.86, y0 + 0.52, st.cz + 0.02),
      makeBox(0.36, 1.04, 4.15, st.cx + 2.86, y0 + 0.52, st.cz + 0.02),
      // 薄い背面外装壁（奥へ下げて奥行 3.1m の明るい店内空間を確保）
      makeBox(6.1, 3.32, 0.34, st.cx, y0 + 1.66, st.cz + 2.02),
    );

    // 2) 明るく清潔なクリーム色の店内背面壁・奥側壁（暗く閉ざされた茶色板を完全廃止）
    stallInteriorWallParts.push(
      makeBox(5.48, 2.26, 0.08, st.cx, y0 + 2.18, st.cz + 1.8),
      makeBox(0.08, 2.26, 2.0, st.cx - 2.68, y0 + 2.18, st.cz + 0.82),
      makeBox(0.08, 2.26, 2.0, st.cx + 2.68, y0 + 2.18, st.cz + 0.82),
    );

    // 3) 木製カウンター天板・店内床マット (y0+0.12 = 店員足元一致)・背面2段ディスプレイ棚＆作業台・明るい軒天
    stallWoodParts.push(
      makeBox(6.35, 0.11, 0.96, st.cx, y0 + 1.095, st.cz - 2.0),
      makeBox(5.36, 0.12, 3.32, st.cx, y0 + 0.06, st.cz - 0.05),
      // 背面作業キャビネット＆2段棚
      makeBox(5.34, 0.9, 0.64, st.cx, y0 + 0.57, st.cz + 1.44),
      makeBox(5.28, 0.06, 0.36, st.cx, y0 + 1.56, st.cz + 1.56),
      makeBox(5.28, 0.06, 0.36, st.cx, y0 + 2.12, st.cz + 1.56),
      // 天井軒天
      makeBox(6.2, 0.09, 4.72, st.cx, y0 + 3.3, st.cz - 0.05),
    );

    // 4) ダークスチール構造フレーム4本柱＆屋根笠木（正面開口の邪魔をしない細身フレーム）
    stallMetalParts.push(
      makeBox(0.16, 3.32, 0.16, st.cx - 2.94, y0 + 1.66, st.cz - 2.1),
      makeBox(0.16, 3.32, 0.16, st.cx + 2.94, y0 + 1.66, st.cz - 2.1),
      makeBox(0.16, 3.32, 0.16, st.cx - 2.94, y0 + 1.66, st.cz + 2.18),
      makeBox(0.16, 3.32, 0.16, st.cx + 2.94, y0 + 1.66, st.cz + 2.18),
      makeBox(6.4, 0.22, 4.92, st.cx, y0 + 3.44, st.cz - 0.05),
    );

    // 5) 暖かい店内照明（天井ライトバー＋吊り下げペンダントライト 3 灯＋背面棚間接灯）
    stallGlowParts.push(
      makeBox(5.0, 0.09, 0.22, st.cx, y0 + 3.22, st.cz - 0.4),
      makeBox(4.8, 0.06, 0.12, st.cx, y0 + 2.08, st.cz + 1.62),
      makeCyl(0.13, 0.18, 0.14, 8, st.cx - 1.75, y0 + 2.88, st.cz - 1.72),
      makeCyl(0.13, 0.18, 0.14, 8, st.cx, y0 + 2.92, st.cz - 1.72),
      makeCyl(0.13, 0.18, 0.14, 8, st.cx + 1.75, y0 + 2.88, st.cz - 1.72),
    );
    for (const px of [-1.75, 0, 1.75]) {
      stallMetalParts.push(makeCyl(0.015, 0.015, 0.34, 5, st.cx + px, y0 + 3.1, st.cz - 1.72));
    }

    // 6) 背面壁の大型カラーメニューポスター（正面からよく見える位置）＆カウンター上ミニPOPスタンド
    const [mu0, mv0, mu1, mv1] = st.menuUv;
    stallMenuPosterParts.push(
      makeAtlasPlane(2.35, 1.18, mu0, mv0, mu1, mv1, st.cx, y0 + 2.48, st.cz + 1.74, Math.PI),
      // 卓上メニューPOP（カウンター右寄り）
      makeAtlasPlane(0.32, 0.36, mu0, mv0, mu1, mv1, st.cx + 1.18, counterTopY + 0.2, counterZ - 0.14, Math.PI, -0.18),
    );
    pushLocalGeo(stallColorProps, makeBox(0.34, 0.03, 0.14, 0, 0.015, 0), 0x475569, st.cx + 1.18, counterTopY, counterZ - 0.12);

    // 7) 店舗共通：レジ＆注文トレイ（カウンター右側、店員の正面を塞がない位置）
    appendRegisterAndTray(
      stallColorProps,
      st.cx + 2.15,
      counterTopY,
      counterZ + 0.05,
      st.cx + 1.56,
      counterZ - 0.14,
      Math.PI,
      st.awningHex,
    );

    // 8) 各店舗ごとの具体的な調理器具・商品プロップ
    if (st.kind === 'takoyaki') {
      // --- あつあつ たこやき屋 ---
      // 黒い鋳鉄たこ焼き鉄板グリル（左〜中央寄り）
      const grillX = st.cx - 1.48;
      const grillZ = counterZ + 0.02;
      pushLocalGeo(stallColorProps, makeBox(1.16, 0.12, 0.64, 0, 0.06, 0), 0x334155, grillX, counterTopY, grillZ);
      pushLocalGeo(stallColorProps, makeBox(1.06, 0.04, 0.56, 0, 0.13, 0), 0x111827, grillX, counterTopY, grillZ);
      // 3x5 のくぼみ＋焼きたてのこんがりたこ焼き玉 15 個
      for (let gx = 0; gx < 5; gx += 1) {
        for (let gz = 0; gz < 3; gz += 1) {
          const bx = -0.38 + gx * 0.19;
          const bz = -0.16 + gz * 0.16;
          pushLocalGeo(stallColorProps, makeCyl(0.056, 0.056, 0.02, 7, bx, 0.15, bz), 0x1f2937, grillX, counterTopY, grillZ);
          pushLocalGeo(stallColorProps, makeSphere(0.052, 7, 5, 1, 0.92, 1, bx, 0.185, bz), 0xd97706, grillX, counterTopY, grillZ);
        }
      }
      // 舟盛りパック 3 舟（ソース・マヨ・青のり表現）
      for (let bIdx = 0; bIdx < 3; bIdx += 1) {
        const boatX = st.cx - 0.35 + bIdx * 0.36;
        const boatZ = counterZ - 0.18;
        pushLocalGeo(stallColorProps, makeBox(0.28, 0.04, 0.18, 0, 0.022, 0), 0xe6c79c, boatX, counterTopY, boatZ);
        for (let t = 0; t < 6; t += 1) {
          const tx = -0.08 + (t % 3) * 0.08;
          const tz = t < 3 ? -0.038 : 0.038;
          pushLocalGeo(stallColorProps, makeSphere(0.036, 6, 4, 1, 0.88, 1, tx, 0.062, tz), 0xc2691e, boatX, counterTopY, boatZ);
          // 濃い茶ソースキャップ＋マヨネーズ＋青のり
          pushLocalGeo(stallColorProps, makeSphere(0.028, 5, 4, 1, 0.45, 1, tx, 0.088, tz), 0x451a03, boatX, counterTopY, boatZ);
          pushLocalGeo(stallColorProps, makeBox(0.044, 0.01, 0.012, tx, 0.098, tz), 0xfef9c3, boatX, counterTopY, boatZ);
          pushLocalGeo(stallColorProps, makeBox(0.014, 0.012, 0.014, tx + 0.008, 0.102, tz - 0.006), 0x15803d, boatX, counterTopY, boatZ);
        }
      }
      // ソース＆マヨネーズ絞りボトル
      pushLocalGeo(stallColorProps, makeCyl(0.038, 0.042, 0.2, 8, 0, 0.1, 0), 0x5c240c, st.cx - 2.28, counterTopY, counterZ - 0.12);
      pushLocalGeo(stallColorProps, makeCyl(0.008, 0.032, 0.07, 6, 0, 0.23, 0), 0xdc2626, st.cx - 2.28, counterTopY, counterZ - 0.12);
      pushLocalGeo(stallColorProps, makeCyl(0.038, 0.042, 0.2, 8, 0, 0.1, 0), 0xfef08a, st.cx - 2.16, counterTopY, counterZ - 0.14);
      pushLocalGeo(stallColorProps, makeCyl(0.008, 0.032, 0.07, 6, 0, 0.23, 0), 0xef4444, st.cx - 2.16, counterTopY, counterZ - 0.14);

      // 軒先の赤提灯 4 基（LatheGeometry 蛇腹＋上下黒口金）
      for (const lx of [-2.15, -0.75, 0.75, 2.15]) {
        const lan = new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.06, 0.0),
            new THREE.Vector2(0.14, 0.07),
            new THREE.Vector2(0.16, 0.19),
            new THREE.Vector2(0.14, 0.31),
            new THREE.Vector2(0.06, 0.38),
          ],
          10,
        );
        lan.translate(st.cx + lx, y0 + 2.66, st.cz - 2.22);
        stallLanternParts.push(lan);
        stallMetalParts.push(
          makeCyl(0.07, 0.07, 0.04, 8, st.cx + lx, y0 + 3.06, st.cz - 2.22),
          makeCyl(0.068, 0.068, 0.035, 8, st.cx + lx, y0 + 2.64, st.cz - 2.22),
        );
      }
      // 屋台横の赤のぼり旗（左前）
      stallMetalParts.push(
        makeBox(0.32, 0.18, 0.32, st.cx + 3.28, y0 + 0.09, st.cz - 2.15),
        makeCyl(0.02, 0.024, 2.85, 6, st.cx + 3.28, y0 + 1.5, st.cz - 2.15),
        makeBox(0.64, 0.026, 0.026, st.cx + 3.6, y0 + 2.88, st.cz - 2.15),
      );
      pushLocalGeo(stallColorProps, makeBox(0.6, 1.56, 0.025, 0, 0, 0), 0xdc2626, st.cx + 3.6, y0 + 2.08, st.cz - 2.15);
      pushLocalGeo(stallColorProps, makeBox(0.46, 0.24, 0.03, 0, 0.35, 0), 0xfef08a, st.cx + 3.6, y0 + 2.08, st.cz - 2.15);
    } else if (st.kind === 'crepe') {
      // --- クレープ ＆ ドリンク屋 ---
      // 丸いクレープ焼き鉄板＋焼き生地＋木製トンボ
      const griddleX = st.cx - 1.58;
      const griddleZ = counterZ + 0.04;
      pushLocalGeo(stallColorProps, makeBox(0.68, 0.12, 0.68, 0, 0.06, 0), 0xcbd5e1, griddleX, counterTopY, griddleZ);
      pushLocalGeo(stallColorProps, makeCyl(0.28, 0.28, 0.035, 14, 0, 0.135, 0), 0x1e293b, griddleX, counterTopY, griddleZ);
      pushLocalGeo(stallColorProps, makeCyl(0.22, 0.22, 0.01, 14, 0, 0.156, 0), 0xfde68a, griddleX, counterTopY, griddleZ);
      // 木製トンボ
      pushLocalGeo(stallColorProps, makeBox(0.22, 0.018, 0.024, 0.08, 0.17, 0.04, 0, 0.45, 0), 0xb45309, griddleX, counterTopY, griddleZ);
      pushLocalGeo(stallColorProps, makeBox(0.018, 0.018, 0.24, 0.14, 0.17, 0.12, 0, 0.45, 0), 0xb45309, griddleX, counterTopY, griddleZ);

      // 三角包みクレープのディスプレイスタンド（いちご・チョコバナナ等 4 本）
      const standX = st.cx - 0.48;
      const standZ = counterZ - 0.18;
      pushLocalGeo(stallColorProps, makeBox(0.76, 0.035, 0.22, 0, 0.018, 0), 0xfef3c7, standX, counterTopY, standZ);
      pushLocalGeo(stallColorProps, makeBox(0.74, 0.12, 0.18, 0, 0.09, 0.02), 0xfde68a, standX, counterTopY, standZ);
      const crepeWraps = [0xfda4af, 0xfcd34d, 0x93c5fd, 0xf9a8d4];
      const crepeToppings = [0xef4444, 0x78350f, 0xfacc15, 0xef4444];
      for (let c = 0; c < 4; c += 1) {
        const cx = -0.26 + c * 0.175;
        pushLocalGeo(stallColorProps, makeCyl(0.062, 0.012, 0.22, 8, cx, 0.21, 0), crepeWraps[c], standX, counterTopY, standZ);
        pushLocalGeo(stallColorProps, makeSphere(0.056, 7, 5, 1, 0.85, 1, cx, 0.33, 0), 0xfffbeb, standX, counterTopY, standZ);
        pushLocalGeo(stallColorProps, makeSphere(0.022, 5, 4, 1, 1, 1, cx - 0.02, 0.365, -0.02), crepeToppings[c], standX, counterTopY, standZ);
        pushLocalGeo(stallColorProps, makeSphere(0.02, 5, 4, 1, 1, 1, cx + 0.022, 0.355, 0.01), crepeToppings[(c + 1) % 4], standX, counterTopY, standZ);
      }

      // ストロー付きカラフルドリンクカップ 3 個
      const drinkColors = [0xf472b6, 0x38bdf8, 0xfbbf24];
      for (let d = 0; d < 3; d += 1) {
        const dx = st.cx + 0.38 + d * 0.18;
        const dz = counterZ - 0.16;
        pushLocalGeo(stallColorProps, makeCyl(0.052, 0.04, 0.15, 8, 0, 0.075, 0), drinkColors[d], dx, counterTopY, dz);
        pushLocalGeo(stallColorProps, makeSphere(0.05, 7, 5, 1, 0.6, 1, 0, 0.155, 0), 0xe2e8f0, dx, counterTopY, dz);
        pushLocalGeo(stallColorProps, makeCyl(0.008, 0.008, 0.12, 5, 0.012, 0.21, 0, 0, 0, -0.22), 0xffffff, dx, counterTopY, dz);
      }

      // シロップボトル 4 本（いちご・チョコ・キャラメル・抹茶）
      const syrupColors = [0xdc2626, 0x5c240c, 0xd97706, 0x16a34a];
      for (let s = 0; s < 4; s += 1) {
        const sx = st.cx - 2.38 + s * 0.13;
        pushLocalGeo(stallColorProps, makeCyl(0.036, 0.04, 0.19, 8, 0, 0.095, 0), syrupColors[s], sx, counterTopY, counterZ + 0.12);
        pushLocalGeo(stallColorProps, makeCyl(0.014, 0.028, 0.07, 6, 0, 0.22, 0), 0xf8fafc, sx, counterTopY, counterZ + 0.12);
      }
    } else {
      // --- うみべの ソフトクリーム屋 ---
      // ソフトクリームサーバーマシン（ステンレス筐体・3本レバー・ドリップトレイ・ノズル）
      const srvX = st.cx - 1.65;
      const srvZ = counterZ + 0.04;
      pushLocalGeo(stallColorProps, makeBox(0.62, 0.78, 0.56, 0, 0.39, 0), 0xe2e8f0, srvX, counterTopY, srvZ);
      pushLocalGeo(stallColorProps, makeBox(0.58, 0.16, 0.58, 0, 0.72, -0.01), 0x0284c7, srvX, counterTopY, srvZ);
      pushLocalGeo(stallColorProps, makeBox(0.54, 0.05, 0.16, 0, 0.14, -0.32), 0x475569, srvX, counterTopY, srvZ);
      for (const lx of [-0.15, 0, 0.15]) {
        pushLocalGeo(stallColorProps, makeCyl(0.018, 0.018, 0.18, 6, lx, 0.42, -0.32, 0.35, 0, 0), 0x1e293b, srvX, counterTopY, srvZ);
        pushLocalGeo(stallColorProps, makeCyl(0.024, 0.016, 0.06, 6, lx, 0.3, -0.3, 0, 0, 0), 0xf8fafc, srvX, counterTopY, srvZ);
      }

      // ワッフルコーンホルダー（重ねたコーン 3 山）
      const holderX = st.cx - 0.96;
      const holderZ = counterZ - 0.08;
      pushLocalGeo(stallColorProps, makeBox(0.42, 0.04, 0.18, 0, 0.02, 0), 0x0ea5e9, holderX, counterTopY, holderZ);
      for (const cx of [-0.13, 0, 0.13]) {
        pushLocalGeo(stallColorProps, makeCyl(0.045, 0.012, 0.16, 8, cx, 0.12, 0), 0xd99b4e, holderX, counterTopY, holderZ);
        pushLocalGeo(stallColorProps, makeCyl(0.045, 0.012, 0.16, 8, cx, 0.18, 0), 0xe6b066, holderX, counterTopY, holderZ);
      }

      // 色違いの渦巻きソフト見本ディスプレイ 3 本（バニラ・ラムネ・いちご）
      const dispX = st.cx - 0.15;
      const dispZ = counterZ - 0.2;
      pushLocalGeo(stallColorProps, makeBox(0.72, 0.045, 0.2, 0, 0.022, 0), 0xf0f9ff, dispX, counterTopY, dispZ);
      const swirlColors = [0xfffbeb, 0x38bdf8, 0xf472b6];
      for (let s = 0; s < 3; s += 1) {
        const sx = -0.22 + s * 0.22;
        pushLocalGeo(stallColorProps, makeCyl(0.048, 0.015, 0.14, 8, sx, 0.11, 0), 0xd99b4e, dispX, counterTopY, dispZ);
        const swirlGeo = new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.056, 0.175),
            new THREE.Vector2(0.06, 0.21),
            new THREE.Vector2(0.042, 0.235),
            new THREE.Vector2(0.048, 0.265),
            new THREE.Vector2(0.028, 0.295),
            new THREE.Vector2(0.032, 0.32),
            new THREE.Vector2(0.004, 0.36),
          ],
          10,
        );
        swirlGeo.translate(sx, 0, 0);
        pushLocalGeo(stallColorProps, swirlGeo, swirlColors[s], dispX, counterTopY, dispZ);
      }

      // かき氷＆うみソーダカップ 3 個
      const shaveColors = [0x0ea5e9, 0x4ade80, 0xfb7185];
      for (let k = 0; k < 3; k += 1) {
        const kx = st.cx + 0.56 + k * 0.19;
        const kz = counterZ - 0.16;
        pushLocalGeo(stallColorProps, makeCyl(0.058, 0.042, 0.11, 8, 0, 0.055, 0), 0xf8fafc, kx, counterTopY, kz);
        pushLocalGeo(stallColorProps, makeSphere(0.062, 7, 5, 1, 0.9, 1, 0, 0.135, 0), shaveColors[k], kx, counterTopY, kz);
        pushLocalGeo(stallColorProps, makeCyl(0.008, 0.008, 0.11, 5, 0.015, 0.19, 0, 0, 0, -0.3), 0xfef08a, kx, counterTopY, kz);
      }
    }

    // 背面棚の商品・カップストック（奥行きのあるリアル営業店舗感）
    for (let k = 0; k < 6; k += 1) {
      const bx = st.cx - 2.1 + k * 0.84;
      const shelfHex = [0x38bdf8, 0xf59e0b, 0xf472b6, 0xf8fafc, 0x34d399, 0xfbbf24][(k + i) % 6];
      pushLocalGeo(stallColorProps, makeBox(0.28, 0.24, 0.24, 0, 0.12, 0), shelfHex, bx, y0 + 1.59, st.cz + 1.54);
      pushLocalGeo(stallColorProps, makeCyl(0.05, 0.04, 0.16, 7, 0.24, 0.08, 0), 0xf8fafc, bx, y0 + 1.59, st.cz + 1.54);
    }

    // チョークボードミニメニュー
    stallChalkParts.push(makeChalkboardBoardGeo(st.cx - 3.38, y0, st.cz - 1.9, 0.22));

    // 視界を塞がない高めの織り目ストライプオーニング
    const awningMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: st.awningHex,
        map: mats.wovenAwningMap,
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
              makeBox(6.6, 0.11, 2.15, st.cx, y0 + 3.36, st.cz - 2.88, -0.15, 0, 0),
              makeBox(6.6, 0.2, 0.06, st.cx, y0 + 3.12, st.cz - 3.92),
            ],
            true,
          ),
        ),
        awningMat,
      ),
    );

    // 屋台ひらがな看板（立体アルミ額縁＋スポット付き）
    const stSignTex = trackTex(
      createSignTexture(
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
    appendSignFrameAndSpots(
      st.cx,
      y0 + 4.18,
      st.cz - 2.15,
      5.6,
      1.25,
      0.2,
      '-z',
      2,
    );
  }

  const stallsStoneMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(stallStoneParts, true)),
    mats.commercialStoneMat,
  );
  stallsStoneMesh.receiveShadow = true;
  const stallsWoodMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(stallWoodParts, true)),
    mats.coastalWoodMat,
  );
  stallsWoodMesh.receiveShadow = true;
  const stallsInteriorMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(stallInteriorWallParts, true)),
    mats.shopInteriorWallMat,
  );
  stallsInteriorMesh.receiveShadow = true;
  const stallsPropMesh = new THREE.Mesh(
    trackGeo(finalizeColoredGeometry(stallColorProps)),
    coloredPropMat,
  );
  stallsPropMesh.receiveShadow = true;
  group.add(
    stallsStoneMesh,
    stallsWoodMesh,
    stallsInteriorMesh,
    stallsPropMesh,
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallMetalParts, true)), mats.castIronMat),
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallGlowParts, true)), mats.shopWarmGlowMat),
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallChalkParts, true)), mats.chalkboardMat),
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallMenuPosterParts, true)), stallMenuMat),
    new THREE.Mesh(trackGeo(mergeSimpleGeometries(stallLanternParts, true)), lanternMat),
  );

  // =========================================================================
  // C. たこやき鉄板から立ち上る控えめな湯気パーティクル（18 粒固定・1 DC・ゼロ確保）
  // =========================================================================
  const steamCount = 18;
  const steamPosArr = new Float32Array(steamCount * 3);
  const steamPhases = new Float32Array(steamCount);
  const steamBaseX = 22.75 - 1.48;
  const steamBaseY = y0 + 1.38;
  const steamBaseZ = 41.0 - 1.96;

  for (let i = 0; i < steamCount; i += 1) {
    steamPhases[i] = i / steamCount;
    const ox = ((i * 37) % 100) / 100 - 0.5;
    const oz = ((i * 67) % 100) / 100 - 0.5;
    steamPosArr[i * 3 + 0] = steamBaseX + ox * 0.85;
    steamPosArr[i * 3 + 1] = steamBaseY + steamPhases[i] * 0.95;
    steamPosArr[i * 3 + 2] = steamBaseZ + oz * 0.42;
  }

  const steamGeo = trackGeo(new THREE.BufferGeometry());
  const steamPosAttr = new THREE.BufferAttribute(steamPosArr, 3);
  steamPosAttr.setUsage(THREE.DynamicDrawUsage);
  steamGeo.setAttribute('position', steamPosAttr);

  const steamTex = trackTex(createSteamSpriteTexture());
  const steamMat = trackMat(
    new THREE.PointsMaterial({
      map: steamTex,
      color: 0xffffff,
      size: 0.34,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const steamPoints = new THREE.Points(steamGeo, steamMat);
  steamPoints.name = 'TakeshibaTakoyakiSteam';
  steamPoints.frustumCulled = false;
  group.add(steamPoints);

  let steamElapsedSec = 0;

  const update = (dt: number): void => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    steamElapsedSec += safeDt;
    for (let i = 0; i < steamCount; i += 1) {
      let ph = steamPhases[i] + safeDt * 0.38;
      if (ph >= 1) ph -= 1;
      steamPhases[i] = ph;
      const seedX = ((i * 37) % 100) / 100 - 0.5;
      const seedZ = ((i * 67) % 100) / 100 - 0.5;
      const sway = Math.sin(steamElapsedSec * 1.7 + i * 1.3) * 0.08 * ph;
      steamPosArr[i * 3 + 0] = steamBaseX + seedX * 0.85 + sway;
      steamPosArr[i * 3 + 1] = steamBaseY + ph * 0.98;
      steamPosArr[i * 3 + 2] = steamBaseZ + seedZ * 0.42 - ph * 0.14;
    }
    steamPosAttr.needsUpdate = true;
  };

  return { update };
}
