import * as THREE from 'three';
import {
  applySharedMetalPbr,
  mergeSimpleGeometries,
} from './infraGeometry';
import {
  samplePeriodicNoise,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import type { PropImpactSystem } from './propImpactSystem';

export interface FenceSegmentSpec {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface PlazaLampPlacementLike {
  x: number;
  z: number;
  surfaceY: number;
}

export type TrackGeoFn = <T extends THREE.BufferGeometry>(g: T) => T;
export type TrackMatFn = <T extends THREE.Material>(m: T) => T;
export type TrackTexFn = <T extends THREE.Texture>(t: T) => T;
export type AddColliderFn = (
  id: string,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  rotationY: number,
  minY: number,
  maxY: number,
) => void;

export interface PlazaParkMaterials {
  stoneMat: THREE.MeshStandardMaterial;
  darkStoneMat: THREE.MeshStandardMaterial;
  steelDarkMat: THREE.MeshStandardMaterial;
  steelSilverMat: THREE.MeshStandardMaterial;
  canopyGlassMat: THREE.MeshStandardMaterial;
}

export interface StationPavilionNightMats {
  stationGlassMat: THREE.MeshStandardMaterial;
  stationSignMat: THREE.MeshStandardMaterial;
}

const WHITE_EMISSIVE = new THREE.Color(0xffffff);
const CLOCK_WARM_EMISSIVE = new THREE.Color(0xfff1d0);
const UNLIT_EMISSIVE = new THREE.Color(0x000000);

// ===========================================================================
// 共有ジオメトリ・UV ユーティリティ
// ===========================================================================

function createBoxPart(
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
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return geo;
}

function createCylinderPart(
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
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return geo;
}

/**
 * 2D アトラス矩形 (UV 空間: u0..u1, v0..v1, v=1 が Canvas 上端) を貼った片面クワッドを生成する。
 * デフォルト法線は +Z 向き。回転・平行移動を指定して配置できる。
 */
function createAtlasQuadPart(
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
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  // PlaneGeometry vertex order: TL(0,1), TR(1,1), BL(0,0), BR(1,0)
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  geo.translate(x, y, z);
  return geo;
}

/**
 * 2D アトラス矩形内に収まる円盤ジオメトリを生成する。
 */
function createAtlasDiscPart(
  radius: number,
  segs: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(radius, segs);
  const uv = geo.attributes.uv;
  const du = u1 - u0;
  const dv = v1 - v0;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, u0 + uv.getX(i) * du, v0 + uv.getY(i) * dv);
  }
  uv.needsUpdate = true;
  if (ry !== 0) geo.rotateY(ry);
  geo.translate(x, y, z);
  return geo;
}

/**
 * LatheGeometry の V 座標を頂点 Y 座標から物理高さ比 (0..1) へ再計算する。
 * Three.js 標準の点インデックス均等割ではなく実高さと 1:1 同期させることで、
 * ボラード反射帯・装飾バンドをテクスチャとサブミリ精度で一致させる。
 */
function remapLatheUvByHeight(
  geo: THREE.BufferGeometry,
  minY: number,
  maxY: number,
): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return;
  const span = Math.max(1e-5, maxY - minY);
  for (let i = 0; i < pos.count; i += 1) {
    const v = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    uv.setY(i, v);
  }
  uv.needsUpdate = true;
}

// ===========================================================================
// 共有石材・金属マテリアル生成（5-G4a / 5-G4c 資産を完全再利用・追加 VRAM 0）
// ===========================================================================

export function createPlazaParkMaterials(
  sharedPbr: SharedPbrTexturePack | undefined,
  trackMat: TrackMatFn,
): PlazaParkMaterials {
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9c6be,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: sharedPbr ? 0.95 : 0.78,
      metalness: 0.04,
      envMapIntensity: 0.82,
    }),
  );

  const darkStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a8086,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.46, 0.46),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: sharedPbr ? 0.96 : 0.82,
      metalness: 0.06,
      envMapIntensity: 0.80,
    }),
  );

  const steelDarkMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x2d3540,
        roughness: sharedPbr ? 0.92 : 0.42,
        metalness: 0.68,
      }),
      sharedPbr,
      0.38,
      0.86,
    ),
  );

  const steelSilverMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xb6c0cb,
        roughness: sharedPbr ? 0.74 : 0.34,
        metalness: 0.78,
      }),
      sharedPbr,
      0.32,
      0.90,
    ),
  );

  const canopyGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8ebbd6,
      roughness: 0.14,
      metalness: 0.24,
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 0.56,
    }),
  );

  return {
    stoneMat,
    darkStoneMat,
    steelDarkMat,
    steelSilverMat,
    canopyGlassMat,
  };
}

// ===========================================================================
// 1. 中央駅エントランスキャノピー（1棟／駅前ロータリー西側）
//    Before: 19 DC -> After: 6 DC (-13 DC), 既存 OBB 6件 (本体+柱5本) 完全維持
// ===========================================================================

export function buildDetailedStationPavilion(
  parent: THREE.Group,
  cx: number,
  cz: number,
  mats: PlazaParkMaterials,
  anisotropy: number,
  trackGeo: TrackGeoFn,
  trackMat: TrackMatFn,
  trackTex: TrackTexFn,
  addCollider: AddColliderFn,
): StationPavilionNightMats {
  const g = new THREE.Group();
  g.name = 'StationEntrancePavilion_5G4d';
  g.position.set(cx, 0, cz);

  // 512x512 コンコース奥行き＋ガラス反射 + 256x128 粗さ + 256x128 夜間内照
  const concourseTextures = createStationConcourseTextures(anisotropy);
  trackTex(concourseTextures.colorMap);
  trackTex(concourseTextures.roughnessMap);
  trackTex(concourseTextures.emissiveMap);

  const stationGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: concourseTextures.colorMap,
      roughnessMap: concourseTextures.roughnessMap,
      roughness: 1.0,
      metalness: 0.22,
      envMapIntensity: 0.96,
      emissiveMap: concourseTextures.emissiveMap,
      emissive: UNLIT_EMISSIVE.clone(),
      emissiveIntensity: 0,
    }),
  );

  // 512x128 日本語駅名発光サイン（既存 1024x128 から刷新＆省VRAM化）
  const stationSignTex = trackTex(createUpgradedStationSignTexture(anisotropy));
  const stationSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: stationSignTex,
      emissiveMap: stationSignTex,
      emissive: WHITE_EMISSIVE.clone(),
      emissiveIntensity: 0.1,
      roughness: 0.28,
      metalness: 0.08,
      envMapIntensity: 0.85,
    }),
  );

  // -------------------------------------------------------------------------
  // 1-A. 石材台座・御影石ベース・側壁チーク（1 DC, stoneMat 共有512px法線/粗さ）
  // -------------------------------------------------------------------------
  const stoneParts: THREE.BufferGeometry[] = [];
  // メイン石材台座（既存外形 5.4 x 0.5 x 22.4 を厳密維持、段差面取り＋入口部のみ低く切り欠き風）
  stoneParts.push(createBoxPart(5.4, 0.38, 22.4, -2.2, 0.19, 0));
  stoneParts.push(createBoxPart(5.26, 0.12, 22.24, -2.2, 0.44, 0));
  // 南北両端の建築石材ピラスター（コンコース端の重厚な枠）
  for (const zSign of [-1, 1]) {
    stoneParts.push(createBoxPart(5.3, 4.55, 0.44, -2.2, 2.75, zSign * 10.94));
    // 入口前の御影石スロープ縁取りブロック
    stoneParts.push(createBoxPart(0.32, 0.08, 2.55, 0.44, 0.04, zSign * 2.55));
  }
  const stoneGeo = trackGeo(mergeSimpleGeometries(stoneParts, true));
  const stoneMesh = new THREE.Mesh(stoneGeo, mats.stoneMat);
  stoneMesh.castShadow = false;
  stoneMesh.receiveShadow = true;
  g.add(stoneMesh);

  // -------------------------------------------------------------------------
  // 1-B. ガラスコンコース壁面（1 DC, 512px コンコース奥行き＋反射＋夜間内照）
  // -------------------------------------------------------------------------
  const glassWallGeo = trackGeo(createStationGlassWallGeometry(4.8, 4.5, 21.4));
  glassWallGeo.translate(-2.2, 2.75, 0);
  const glassWallMesh = new THREE.Mesh(glassWallGeo, stationGlassMat);
  glassWallMesh.castShadow = false;
  glassWallMesh.receiveShadow = true;
  g.add(glassWallMesh);

  // -------------------------------------------------------------------------
  // 1-C. ダーク塗装鋼フレーム・庇裏面リブ・自動ドア枠・縦マリオン・サイン筐体（1 DC）
  // -------------------------------------------------------------------------
  const darkParts: THREE.BufferGeometry[] = [];

  // 縦マリオン 9本 (z = -10.2 .. +10.2, 2.55m ピッチ) ＋ 東西側面マリオン
  for (let i = -4; i <= 4; i += 1) {
    darkParts.push(createBoxPart(0.24, 4.62, 0.16, 0.22, 2.8, i * 2.55));
  }
  // 横トランサム（中間枠 y=2.52m・上部枠 y=4.92m・下部水切り y=0.52m）
  darkParts.push(createBoxPart(0.22, 0.14, 21.6, 0.22, 2.52, 0));
  darkParts.push(createBoxPart(0.26, 0.16, 21.6, 0.22, 4.92, 0));
  darkParts.push(createBoxPart(0.22, 0.10, 21.6, 0.22, 0.54, 0));
  // 南北面の横トランサム
  for (const zSign of [-1, 1]) {
    darkParts.push(createBoxPart(4.9, 0.14, 0.16, -2.2, 2.52, zSign * 10.72));
    darkParts.push(createBoxPart(4.9, 0.16, 0.16, -2.2, 4.92, zSign * 10.72));
  }

  // 自動ドアポータル枠 × 2箇所（z_local = +2.55 は 5-G4b 点字ブロック導線と完全正対、-2.55 は対称配置）
  for (const doorZ of [-2.55, 2.55]) {
    // 扉左右ポータル柱
    darkParts.push(createBoxPart(0.32, 2.46, 0.16, 0.26, 1.25, doorZ - 1.2));
    darkParts.push(createBoxPart(0.32, 2.46, 0.16, 0.26, 1.25, doorZ + 1.2));
    // 自動ドアエンジンボックス（上部ヘッダー）＆人感センサーポッド
    darkParts.push(createBoxPart(0.38, 0.26, 2.56, 0.28, 2.46, doorZ));
    darkParts.push(createBoxPart(0.14, 0.08, 0.42, 0.48, 2.52, doorZ));
    // ドア下部ダークマット枠
    darkParts.push(createBoxPart(0.42, 0.04, 2.28, 0.34, 0.02, doorZ));
  }

  // 張り出し大庇（キャノピー）：天窓開口をくり抜いた4辺ボックスフレーム（幅 10.6 x 高 0.36 x 奥行 23.6）
  // 奥側ソリッド屋根 (x ∈ [-5.0, +0.3])
  darkParts.push(createBoxPart(5.3, 0.36, 23.6, -2.35, 5.25, 0));
  // 前縁ファサード梁 (x ∈ [+4.7, +5.6])
  darkParts.push(createBoxPart(0.9, 0.38, 23.6, 5.15, 5.25, 0));
  // 南北端の屋根枠 (x ∈ [+0.3, +4.7], z ∈ [±9.8, ±11.8])
  for (const zSign of [-1, 1]) {
    darkParts.push(createBoxPart(4.4, 0.36, 2.0, 2.5, 5.25, zSign * 10.8));
  }

  // 庇の裏面構造リブ（横梁 9本 + 縦母屋 3本：キャノピー下から見上げた際の建築構造ディテール）
  for (let i = -4; i <= 4; i += 1) {
    const zRib = i * 2.55;
    // 天窓下を横断する主鋼梁リブ (x ∈ [0.25, 4.85])
    darkParts.push(createBoxPart(4.65, 0.18, 0.12, 2.55, 5.02, zRib));
    // 下フランジ（I形鋼風シルエット）
    darkParts.push(createBoxPart(4.65, 0.04, 0.22, 2.55, 4.92, zRib));
  }
  // 庇裏面の縦方向母屋（パーリン 3本）
  for (const px of [1.15, 2.5, 3.85]) {
    darkParts.push(createBoxPart(0.10, 0.12, 20.4, px, 5.16, 0));
  }
  // 前方柱頭をつなぐ受け桁（x = 4.8, y = 4.98）
  darkParts.push(createBoxPart(0.30, 0.22, 22.8, 4.8, 4.98, 0));

  // 駅名発光ファサード看板の筐体＋雨除け庇＋背面取付ブラケット
  darkParts.push(createBoxPart(0.30, 1.38, 11.46, 5.45, 5.95, 0));
  // 看板上端の雨除けキャップリップ
  darkParts.push(createBoxPart(0.42, 0.07, 11.62, 5.51, 6.66, 0));
  // 看板背面支持ブラケット 4本
  for (const bz of [-4.6, -1.6, 1.6, 4.6]) {
    darkParts.push(createBoxPart(0.55, 0.14, 0.14, 5.12, 5.56, bz));
  }

  const darkGeo = trackGeo(mergeSimpleGeometries(darkParts, true));
  const darkMesh = new THREE.Mesh(darkGeo, mats.steelDarkMat);
  darkMesh.castShadow = false;
  darkMesh.receiveShadow = true;
  g.add(darkMesh);

  // -------------------------------------------------------------------------
  // 1-D. アルミパネル・5本柱＋根元ベースプレート・自動ドアサッシ・庇アルミトリム（1 DC）
  // -------------------------------------------------------------------------
  const silverParts: THREE.BufferGeometry[] = [];

  // 前方キャノピー支柱 5本（既存座標 x=+4.8, z=[-10.2,-5.1,0,5.1,10.2] 完全維持）
  const colOffsets: readonly number[] = [-10.2, -5.1, 0, 5.1, 10.2];
  for (let i = 0; i < colOffsets.length; i += 1) {
    const zOff = colOffsets[i];
    // 根元ベースプレート（正方アンカー板 + 4本アンカーボルト頭 + 保護袴カラー）
    silverParts.push(createBoxPart(0.54, 0.045, 0.54, 4.8, 0.0225, zOff));
    for (const bx of [-0.2, 0.2]) {
      for (const bz of [-0.2, 0.2]) {
        silverParts.push(
          createCylinderPart(0.022, 0.022, 0.03, 6, 4.8 + bx, 0.055, zOff + bz),
        );
      }
    }
    // 根元テーパー保護カバー (y = 0.045 .. 0.42)
    silverParts.push(createCylinderPart(0.225, 0.26, 0.38, 12, 4.8, 0.235, zOff));
    // 鋼管柱本体 (y = 0.42 .. 4.74)
    silverParts.push(createCylinderPart(0.185, 0.215, 4.32, 12, 4.8, 2.58, zOff));
    // 柱頭フランジ＆受けリング (y = 4.74 .. 4.92)
    silverParts.push(createCylinderPart(0.27, 0.20, 0.14, 12, 4.8, 4.81, zOff));
    silverParts.push(createBoxPart(0.44, 0.08, 0.44, 4.8, 4.90, zOff));

    // PHASE 5-QA: 前方キャノピー支柱のすり抜け防止 OBB コライダー（既存座標・寸法を完全不変）
    addCollider(
      `station_pavilion_col_${i}`,
      cx + 4.8,
      cz + zOff,
      0.46,
      0.46,
      0,
      0,
      5.1,
    );
  }

  // 自動ドアのアルミサッシ（引き分け2枚扉の縦框・キックプレート・中間安全バー）
  for (const doorZ of [-2.55, 2.55]) {
    // 中央合わせ框 2本 + 外側縦框 2本
    for (const sz of [-1.08, -0.05, 0.05, 1.08]) {
      silverParts.push(createBoxPart(0.06, 2.28, 0.055, 0.30, 1.18, doorZ + sz));
    }
    // 下部ステンレスキックプレート + 腰高ハンドルバー
    silverParts.push(createBoxPart(0.07, 0.18, 2.22, 0.30, 0.13, doorZ));
    silverParts.push(createBoxPart(0.08, 0.045, 2.18, 0.32, 1.08, doorZ));
    // 上部アルミ框
    silverParts.push(createBoxPart(0.06, 0.07, 2.22, 0.30, 2.30, doorZ));
  }

  // キャノピー前縁・側縁のヘアラインアルミ化粧パネル（水平アクセントモール）
  silverParts.push(createBoxPart(0.06, 0.22, 23.68, 5.62, 5.26, 0));
  silverParts.push(createBoxPart(10.68, 0.10, 0.06, 0.3, 5.38, 11.82));
  silverParts.push(createBoxPart(10.68, 0.10, 0.06, 0.3, 5.38, -11.82));
  // 駅名サイン外周の細アルミベゼル枠
  silverParts.push(createBoxPart(0.05, 0.05, 11.24, 5.61, 6.55, 0));
  silverParts.push(createBoxPart(0.05, 0.05, 11.24, 5.61, 5.35, 0));
  silverParts.push(createBoxPart(0.05, 1.24, 0.05, 5.61, 5.95, -5.60));
  silverParts.push(createBoxPart(0.05, 1.24, 0.05, 5.61, 5.95, 5.60));

  const silverGeo = trackGeo(mergeSimpleGeometries(silverParts, true));
  const silverMesh = new THREE.Mesh(silverGeo, mats.steelSilverMat);
  silverMesh.castShadow = false;
  silverMesh.receiveShadow = true;
  g.add(silverMesh);

  // -------------------------------------------------------------------------
  // 1-E. キャノピー上部ガラス天窓（1 DC）
  // -------------------------------------------------------------------------
  const skylightGeo = trackGeo(new THREE.BoxGeometry(4.42, 0.06, 19.62));
  const skylightMesh = new THREE.Mesh(skylightGeo, mats.canopyGlassMat);
  skylightMesh.position.set(2.5, 5.38, 0);
  skylightMesh.castShadow = false;
  skylightMesh.receiveShadow = false;
  g.add(skylightMesh);

  // -------------------------------------------------------------------------
  // 1-F. 駅名発光ファサード看板（1 DC）
  // -------------------------------------------------------------------------
  const signFaceGeo = trackGeo(new THREE.PlaneGeometry(11.1, 1.14));
  const signFaceMesh = new THREE.Mesh(signFaceGeo, stationSignMat);
  signFaceMesh.rotation.y = Math.PI / 2;
  signFaceMesh.position.set(5.63, 5.95, 0);
  signFaceMesh.castShadow = false;
  g.add(signFaceMesh);

  parent.add(g);

  // コンコース建物本体のコリジョン（既存座標・寸法を完全不変）
  addCollider('station_pavilion_main', cx - 2.2, cz, 5.6, 22.6, 0, 0, 5.6);

  return { stationGlassMat, stationSignMat };
}

/**
 * コンコースガラス壁の BoxGeometry の UV を建築スパン (5.10m = 2マリオン間) に完全整列させる。
 */
function createStationGlassWallGeometry(
  widthX: number,
  heightY: number,
  depthZ: number,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(widthX, heightY, depthZ);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const halfH = heightY * 0.5;
  const bayDoubleSpan = 5.1; // 2.55m x 2 ベイで 1 タイル

  for (let i = 0; i < pos.count; i += 1) {
    const nx = Math.abs(norm.getX(i));
    const nz = Math.abs(norm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const v = (y + halfH) / heightY;

    if (nx > 0.5) {
      // 東・西メインファサード (21.4m): z = -10.2 .. +10.2 が 4 タイルに厳密整列
      uv.setXY(i, (z + 10.2) / bayDoubleSpan, v);
    } else if (nz > 0.5) {
      // 南・北側面 (4.8m): 1 タイル
      uv.setXY(i, (x + widthX * 0.5) / widthX, v);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

// ===========================================================================
// 2. 中央駅時計塔モニュメント（1基／ロータリー中央島）
//    Before: 8 DC -> After: 4 DC (-4 DC), 既存中央島コライダー完全維持
// ===========================================================================

export function buildDetailedClockTower(
  islandGroup: THREE.Group,
  mats: PlazaParkMaterials,
  sharedPbr: SharedPbrTexturePack | undefined,
  anisotropy: number,
  trackGeo: TrackGeoFn,
  trackMat: TrackMatFn,
  trackTex: TrackTexFn,
): THREE.MeshStandardMaterial {
  // ブロンズ／ダーク建築金属マテリアル（5-G4c 512px 共有金属 PBR 再利用・追加 VRAM 0）
  const clockBronzeMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x39332d,
        roughness: sharedPbr ? 0.86 : 0.4,
        metalness: 0.72,
      }),
      sharedPbr,
      0.40,
      0.88,
    ),
  );

  // 真鍮／シャンパンゴールド装飾リング＆フィニアル（5-G4c 512px 共有金属 PBR 再利用）
  const clockBrassMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xc8a463,
        roughness: sharedPbr ? 0.66 : 0.3,
        metalness: 0.82,
      }),
      sharedPbr,
      0.28,
      0.92,
    ),
  );

  // 256x256 高視認性リアル時計文字盤（夜間ほのかに発光）
  const clockFaceTex = trackTex(createDetailedClockFaceTexture(anisotropy));
  const clockFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: clockFaceTex,
      emissiveMap: clockFaceTex,
      emissive: CLOCK_WARM_EMISSIVE.clone(),
      emissiveIntensity: 0.08,
      roughness: 0.22,
      metalness: 0.05,
      envMapIntensity: 0.9,
    }),
  );

  // -------------------------------------------------------------------------
  // 2-A. LatheGeometry 段差石材台座（1 DC, darkStoneMat 共有512px法線/粗さ）
  // -------------------------------------------------------------------------
  const baseProfile: THREE.Vector2[] = [
    new THREE.Vector2(1.94, 0.20),
    new THREE.Vector2(1.94, 0.44),
    new THREE.Vector2(1.86, 0.50),
    new THREE.Vector2(1.66, 0.54),
    new THREE.Vector2(1.58, 0.62),
    new THREE.Vector2(1.50, 1.12),
    new THREE.Vector2(1.60, 1.19),
    new THREE.Vector2(1.60, 1.30),
    new THREE.Vector2(1.42, 1.36),
    new THREE.Vector2(1.12, 1.38),
    new THREE.Vector2(1.06, 1.46),
    new THREE.Vector2(0.01, 1.46),
  ];
  const stonePedestalGeo = trackGeo(new THREE.LatheGeometry(baseProfile, 8));
  remapLatheUvByHeight(stonePedestalGeo, 0.2, 1.46);
  const stonePedestalMesh = new THREE.Mesh(stonePedestalGeo, mats.darkStoneMat);
  stonePedestalMesh.castShadow = false;
  stonePedestalMesh.receiveShadow = true;
  islandGroup.add(stonePedestalMesh);

  // -------------------------------------------------------------------------
  // 2-B. LatheGeometry モールディング柱身＋装飾時計頭＋段差尖塔屋根（1 DC）
  // -------------------------------------------------------------------------
  const bronzeParts: THREE.BufferGeometry[] = [];

  // 装飾モールディング柱身 (y = 1.44 .. 5.66)
  const shaftProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.96, 1.44),
    new THREE.Vector2(0.96, 1.56),
    new THREE.Vector2(0.84, 1.66),
    new THREE.Vector2(0.76, 1.76),
    new THREE.Vector2(0.66, 1.88),
    new THREE.Vector2(0.62, 2.86),
    new THREE.Vector2(0.68, 2.93),
    new THREE.Vector2(0.68, 3.00),
    new THREE.Vector2(0.58, 3.08),
    new THREE.Vector2(0.54, 4.26),
    new THREE.Vector2(0.60, 4.33),
    new THREE.Vector2(0.59, 4.40),
    new THREE.Vector2(0.51, 4.48),
    new THREE.Vector2(0.49, 4.98),
    new THREE.Vector2(0.58, 5.14),
    new THREE.Vector2(0.72, 5.34),
    new THREE.Vector2(0.88, 5.56),
    new THREE.Vector2(0.92, 5.68),
  ];
  const shaftGeo = new THREE.LatheGeometry(shaftProfile, 12);
  remapLatheUvByHeight(shaftGeo, 1.44, 5.68);
  bronzeParts.push(shaftGeo);

  // 時計頭本体＋4隅ピラスター＋上下コーニスモールディング (y = 5.64 .. 7.50)
  bronzeParts.push(createBoxPart(1.78, 0.14, 1.78, 0, 5.71, 0));
  bronzeParts.push(createBoxPart(1.52, 1.62, 1.52, 0, 6.56, 0));
  for (const px of [-0.71, 0.71]) {
    for (const pz of [-0.71, 0.71]) {
      bronzeParts.push(createBoxPart(0.22, 1.66, 0.22, px, 6.56, pz));
    }
  }
  // 上部張出し軒コーニス 2段
  bronzeParts.push(createBoxPart(1.76, 0.10, 1.76, 0, 7.39, 0));
  bronzeParts.push(createBoxPart(1.94, 0.13, 1.94, 0, 7.50, 0));

  // 4面の装飾円形時計枠（外周ベゼル）
  const dialDirs: ReadonlyArray<[number, number, number]> = [
    [0, 0.77, 0],
    [0, -0.77, Math.PI],
    [0.77, 0, Math.PI / 2],
    [-0.77, 0, -Math.PI / 2],
  ];
  for (const [ox, oz, ry] of dialDirs) {
    const outerBezel = new THREE.TorusGeometry(0.655, 0.052, 8, 24);
    outerBezel.rotateY(ry);
    outerBezel.translate(ox, 6.56, oz);
    bronzeParts.push(outerBezel);
  }

  // 反り付き四角錘尖塔屋根（LatheGeometry 4角・45度回転で気品ある時計塔冠）
  const roofProfile: THREE.Vector2[] = [
    new THREE.Vector2(1.30, 7.55),
    new THREE.Vector2(1.06, 7.72),
    new THREE.Vector2(0.76, 7.98),
    new THREE.Vector2(0.46, 8.28),
    new THREE.Vector2(0.22, 8.52),
    new THREE.Vector2(0.06, 8.62),
  ];
  const roofGeo = new THREE.LatheGeometry(roofProfile, 4);
  roofGeo.rotateY(Math.PI / 4);
  remapLatheUvByHeight(roofGeo, 7.55, 8.62);
  bronzeParts.push(roofGeo);

  const bronzeGeo = trackGeo(mergeSimpleGeometries(bronzeParts, true));
  const bronzeMesh = new THREE.Mesh(bronzeGeo, clockBronzeMat);
  bronzeMesh.castShadow = false;
  bronzeMesh.receiveShadow = true;
  islandGroup.add(bronzeMesh);

  // -------------------------------------------------------------------------
  // 2-C. 真鍮／ゴールド装飾アクセント＆頂部フィニアル（1 DC）
  // -------------------------------------------------------------------------
  const brassParts: THREE.BufferGeometry[] = [];
  // 柱身装飾リング 3本
  for (const [ringY, ringR] of [
    [1.82, 0.72],
    [2.96, 0.70],
    [4.36, 0.62],
  ] as const) {
    const ring = new THREE.TorusGeometry(ringR, 0.024, 6, 16);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, ringY, 0);
    brassParts.push(ring);
  }
  // 4面の内周真鍮時計ベゼル
  for (const [ox, oz, ry] of dialDirs) {
    const innerRim = new THREE.TorusGeometry(0.618, 0.022, 6, 24);
    innerRim.rotateY(ry);
    innerRim.translate(ox * 1.015, 6.56, oz * 1.015);
    brassParts.push(innerRim);
  }
  // 頂部装飾フィニアル（LatheGeometry 宝珠＋針状先端）
  const finialProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.14, 8.60),
    new THREE.Vector2(0.08, 8.68),
    new THREE.Vector2(0.15, 8.78),
    new THREE.Vector2(0.13, 8.87),
    new THREE.Vector2(0.05, 8.95),
    new THREE.Vector2(0.015, 9.26),
    new THREE.Vector2(0.002, 9.30),
  ];
  const finialGeo = new THREE.LatheGeometry(finialProfile, 10);
  brassParts.push(finialGeo);

  const brassGeo = trackGeo(mergeSimpleGeometries(brassParts, true));
  const brassMesh = new THREE.Mesh(brassGeo, clockBrassMat);
  brassMesh.castShadow = false;
  brassMesh.receiveShadow = false;
  islandGroup.add(brassMesh);

  // -------------------------------------------------------------------------
  // 2-D. 4面時計文字盤を 1 DC へ統合（1 DC）
  // -------------------------------------------------------------------------
  const dialParts: THREE.BufferGeometry[] = [];
  for (const [ox, oz, ry] of dialDirs) {
    const dial = new THREE.CircleGeometry(0.615, 28);
    dial.rotateY(ry);
    dial.translate(ox * 1.022, 6.56, oz * 1.022);
    dialParts.push(dial);
  }
  const dialsGeo = trackGeo(mergeSimpleGeometries(dialParts, true));
  const dialsMesh = new THREE.Mesh(dialsGeo, clockFaceMat);
  dialsMesh.castShadow = false;
  islandGroup.add(dialsMesh);

  return clockFaceMat;
}

// ===========================================================================
// 3. バス・タクシー乗降シェルター（2基／駅前ロータリー東側）
//    Before: 12 DC -> After: 4 DC (-8 DC), 既存 OBB 2基・ベンチ・点字ブロック完全維持
// ===========================================================================

export function buildInstancedBusShelters(
  parent: THREE.Group,
  shelters: ReadonlyArray<{ id: string; x: number; z: number }>,
  mats: PlazaParkMaterials,
  anisotropy: number,
  trackGeo: TrackGeoFn,
  trackMat: TrackMatFn,
  trackTex: TrackTexFn,
  addCollider: AddColliderFn,
): THREE.MeshStandardMaterial {
  // 512x512 共有アトラス（バス停円盤・屋根ヘッダー・時刻表・路線図＆のりば案内）
  const busAtlasTex = trackTex(createBusShelterAtlasTexture(anisotropy));
  const busAtlasMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: busAtlasTex,
      emissiveMap: busAtlasTex,
      emissive: WHITE_EMISSIVE.clone(),
      emissiveIntensity: 0.08,
      roughness: 0.30,
      metalness: 0.05,
      envMapIntensity: 0.85,
    }),
  );

  // -------------------------------------------------------------------------
  // 3-A. ダーク鋼フレーム・支柱フランジ・屋根雨樋/梁・ガラス枠・バス停ポール（1 DC）
  // -------------------------------------------------------------------------
  const darkParts: THREE.BufferGeometry[] = [];

  // 主支柱 2本 (x=0.80, z=±2.40) ＋ 根元アンカーフランジ＆ボルト ＋ 屋根片持ち腕
  for (const pz of [-2.4, 2.4]) {
    // アンカーベースプレート + ボルト 4本
    darkParts.push(createBoxPart(0.28, 0.04, 0.28, 0.8, 0.02, pz));
    for (const bx of [-0.095, 0.095]) {
      for (const bz of [-0.095, 0.095]) {
        darkParts.push(
          createCylinderPart(0.015, 0.015, 0.024, 6, 0.8 + bx, 0.05, pz + bz),
        );
      }
    }
    // 根元保護カラー + 支柱本体
    darkParts.push(createCylinderPart(0.082, 0.094, 0.24, 10, 0.8, 0.16, pz));
    darkParts.push(createCylinderPart(0.062, 0.068, 2.46, 10, 0.8, 1.44, pz));
    // 屋根片持ちガセット腕（支柱から前方 -X へ伸びる梁受け）
    darkParts.push(createBoxPart(1.88, 0.10, 0.09, -0.04, 2.58, pz));
    // 斜め補強ブラケット
    darkParts.push(createBoxPart(0.56, 0.06, 0.07, 0.56, 2.38, pz, 0, 0, -0.46));
  }

  // ガラス背板のアルミ/スチール外周枠＋中間マリオン（3分割ガラス構成）
  darkParts.push(createBoxPart(0.11, 0.08, 4.78, 0.84, 2.30, 0)); // 上枠
  darkParts.push(createBoxPart(0.11, 0.08, 4.78, 0.84, 0.20, 0)); // 下枠
  for (const mz of [-2.36, -0.79, 0.79, 2.36]) {
    darkParts.push(createBoxPart(0.10, 2.12, 0.075, 0.84, 1.25, mz));
  }

  // 屋根フレーム・前縁雨樋（とい）・後縁水切り・裏面梁ディテール
  // 奥側・前側・南北端の屋根外周フレーム（中央に半透明ガラス天窓を収容）
  darkParts.push(createBoxPart(0.52, 0.11, 5.44, 0.84, 2.70, 0)); // 後梁
  darkParts.push(createBoxPart(0.46, 0.12, 5.44, -0.96, 2.68, 0)); // 前縁軒梁
  for (const rz of [-2.56, 2.56]) {
    darkParts.push(createBoxPart(2.32, 0.11, 0.34, -0.05, 2.69, rz));
  }
  // 前縁雨樋チャンネル (x = -1.21, y = 2.64) + 樋受け金物
  darkParts.push(createBoxPart(0.07, 0.09, 5.48, -1.21, 2.64, 0));
  darkParts.push(createBoxPart(0.12, 0.03, 5.48, -1.16, 2.60, 0));
  // 屋根裏面の横梁（垂木 3本 + 中央縦母屋 1本）
  for (const tz of [-1.2, 0, 1.2]) {
    darkParts.push(createBoxPart(1.66, 0.075, 0.065, -0.04, 2.62, tz));
  }
  darkParts.push(createBoxPart(0.07, 0.07, 4.92, -0.06, 2.63, 0));

  // 時刻表・路線図ライトボックス筐体（背板内側の左右ベイ z = ±1.57, ベンチ z∈[-0.86,+0.86] と完全非干渉）
  for (const panelZ of [-1.57, 1.57]) {
    darkParts.push(createBoxPart(0.09, 1.26, 1.38, 0.77, 1.36, panelZ));
  }

  // バス停ポール（既存座標 x = -0.95, z = -2.90 維持）＋ フランジ ＋ 時刻表ケース ＋ 円盤枠
  darkParts.push(createCylinderPart(0.13, 0.145, 0.045, 10, -0.95, 0.0225, -2.9));
  darkParts.push(createCylinderPart(0.038, 0.044, 2.42, 10, -0.95, 1.21, -2.9));
  // ポール中段の時刻表案内ボックス (y = 1.48)
  darkParts.push(createBoxPart(0.11, 0.44, 0.30, -0.95, 1.48, -2.9));
  // バス停円盤サインの外周金属リング枠 (y = 2.36)
  darkParts.push(
    createCylinderPart(0.30, 0.30, 0.055, 20, -0.95, 2.36, -2.9, 0, 0, Math.PI / 2),
  );

  const darkGeo = trackGeo(mergeSimpleGeometries(darkParts, true));

  // -------------------------------------------------------------------------
  // 3-B. アルミ／ステンレス化粧縁・ガラスクランプ・雨樋トリム・ポール金具（1 DC）
  // -------------------------------------------------------------------------
  const silverParts: THREE.BufferGeometry[] = [];
  // ガラス背板のアルミ化粧モール（上下縁 + クランプ金物 8点）
  silverParts.push(createBoxPart(0.03, 0.04, 4.72, 0.78, 2.25, 0));
  silverParts.push(createBoxPart(0.03, 0.04, 4.72, 0.78, 0.25, 0));
  for (const cz of [-2.28, -0.84, 0.84, 2.28]) {
    for (const cy of [0.46, 2.02]) {
      silverParts.push(createBoxPart(0.08, 0.055, 0.055, 0.84, cy, cz));
    }
  }
  // 屋根前縁のシルバーアルミ化粧帯（ヘッダー看板の上端縁に配置してZファイティングを防止）
  silverParts.push(createBoxPart(0.03, 0.035, 5.46, -1.24, 2.755, 0));
  // ライトボックスの細アルミ額縁
  for (const panelZ of [-1.57, 1.57]) {
    silverParts.push(createBoxPart(0.03, 0.035, 1.36, 0.72, 1.97, panelZ));
    silverParts.push(createBoxPart(0.03, 0.035, 1.36, 0.72, 0.75, panelZ));
  }
  // バス停ポールのステンレスリング＆トップキャップ
  silverParts.push(createCylinderPart(0.052, 0.052, 0.05, 10, -0.95, 0.26, -2.9));
  silverParts.push(createCylinderPart(0.050, 0.050, 0.04, 10, -0.95, 2.02, -2.9));

  const silverGeo = trackGeo(mergeSimpleGeometries(silverParts, true));

  // -------------------------------------------------------------------------
  // 3-C. 強化ガラス背板 ＋ 屋根半透明ガラス天窓（1 DC）
  // -------------------------------------------------------------------------
  const glassParts: THREE.BufferGeometry[] = [];
  glassParts.push(createBoxPart(0.04, 2.04, 4.66, 0.85, 1.25, 0));
  glassParts.push(createBoxPart(1.36, 0.04, 4.86, -0.07, 2.71, 0));
  const glassGeo = trackGeo(mergeSimpleGeometries(glassParts, true));

  // -------------------------------------------------------------------------
  // 3-D. 512x512 アトラス看板群（時刻表・路線図・屋根ヘッダー・バス停円盤両面）（1 DC）
  // -------------------------------------------------------------------------
  const atlasParts: THREE.BufferGeometry[] = [];
  // 1) 北側ベイ: 時刻表パネル (BL 象限: u∈[0.015,0.485], v∈[0.015,0.485]) — 西向き (-X)
  atlasParts.push(
    createAtlasQuadPart(
      1.26,
      1.14,
      0.015,
      0.015,
      0.485,
      0.485,
      0.72,
      1.36,
      -1.57,
      -Math.PI / 2,
    ),
  );
  // 2) 南側ベイ: 路線図＆のりば案内パネル (BR 象限: u∈[0.515,0.985], v∈[0.015,0.485]) — 西向き (-X)
  atlasParts.push(
    createAtlasQuadPart(
      1.26,
      1.14,
      0.515,
      0.015,
      0.985,
      0.485,
      0.72,
      1.36,
      1.57,
      -Math.PI / 2,
    ),
  );
  // 3) 屋根前縁のりば案内ヘッダー帯 (TR 上段: u∈[0.515,0.985], v∈[0.765,0.985]) — 西向き (-X)
  atlasParts.push(
    createAtlasQuadPart(
      3.2,
      0.24,
      0.515,
      0.765,
      0.985,
      0.985,
      -1.262,
      2.66,
      0,
      -Math.PI / 2,
    ),
  );
  // 4) バス停ポール円盤サイン両面 (TL 象限: u∈[0.02,0.48], v∈[0.52,0.98])
  atlasParts.push(
    createAtlasDiscPart(
      0.275,
      20,
      0.02,
      0.52,
      0.48,
      0.98,
      -0.982,
      2.36,
      -2.9,
      -Math.PI / 2,
    ),
  );
  atlasParts.push(
    createAtlasDiscPart(
      0.275,
      20,
      0.02,
      0.52,
      0.48,
      0.98,
      -0.918,
      2.36,
      -2.9,
      Math.PI / 2,
    ),
  );
  // 5) ポール中段の小型時刻表スリーブ両面 (TR 下段: u∈[0.52,0.98], v∈[0.52,0.74])
  atlasParts.push(
    createAtlasQuadPart(
      0.26,
      0.38,
      0.52,
      0.52,
      0.98,
      0.74,
      -1.01,
      1.48,
      -2.9,
      -Math.PI / 2,
    ),
  );
  atlasParts.push(
    createAtlasQuadPart(
      0.26,
      0.38,
      0.52,
      0.52,
      0.98,
      0.74,
      -0.89,
      1.48,
      -2.9,
      Math.PI / 2,
    ),
  );

  const atlasGeo = trackGeo(mergeSimpleGeometries(atlasParts, true));

  // 4 つの InstancedMesh で全 2 基を描画（計 4 DC, castShadow = false）
  const count = shelters.length;
  const darkInst = new THREE.InstancedMesh(darkGeo, mats.steelDarkMat, count);
  const silverInst = new THREE.InstancedMesh(silverGeo, mats.steelSilverMat, count);
  const glassInst = new THREE.InstancedMesh(glassGeo, mats.canopyGlassMat, count);
  const atlasInst = new THREE.InstancedMesh(atlasGeo, busAtlasMat, count);

  for (const inst of [darkInst, silverInst, glassInst, atlasInst]) {
    inst.castShadow = false;
    inst.receiveShadow = inst !== glassInst && inst !== atlasInst;
    inst.frustumCulled = false;
  }

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i += 1) {
    const s = shelters[i];
    dummy.position.set(s.x, 0, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    darkInst.setMatrixAt(i, dummy.matrix);
    silverInst.setMatrixAt(i, dummy.matrix);
    glassInst.setMatrixAt(i, dummy.matrix);
    atlasInst.setMatrixAt(i, dummy.matrix);

    // 既存 OBB コライダー完全不変
    addCollider(s.id, s.x + 0.75, s.z, 0.5, 5.2, 0, 0, 2.7);
  }
  darkInst.instanceMatrix.needsUpdate = true;
  silverInst.instanceMatrix.needsUpdate = true;
  glassInst.instanceMatrix.needsUpdate = true;
  atlasInst.instanceMatrix.needsUpdate = true;

  parent.add(darkInst, silverInst, glassInst, atlasInst);
  return busAtlasMat;
}

// ===========================================================================
// 4. 公園・駅前グローブ灯（計14基：公園8・駅前広場6）
//    Before: 2 DC -> After: 2 DC (0 DC 増分), 既存 14 座標・ハロー・OBB 完全維持
// ===========================================================================

export function buildClassicalGlobeLamps(
  parent: THREE.Group,
  placements: readonly PlazaLampPlacementLike[],
  steelDarkMat: THREE.MeshStandardMaterial,
  parkLampGlobeMat: THREE.MeshStandardMaterial,
  lampHaloMat: THREE.SpriteMaterial,
  trackGeo: TrackGeoFn,
  addCollider: AddColliderFn,
  propImpactSystem?: PropImpactSystem,
): THREE.Sprite[] {
  const parts: THREE.BufferGeometry[] = [];

  // 4-A. LatheGeometry によるクラシカル装飾ベース＋テーパー柱身＋首飾り＋グローブ受け皿 (y = 0 .. 3.12)
  const postProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.20, 0.0),
    new THREE.Vector2(0.20, 0.055),
    new THREE.Vector2(0.165, 0.08),
    new THREE.Vector2(0.155, 0.34),
    new THREE.Vector2(0.172, 0.38),
    new THREE.Vector2(0.135, 0.44),
    new THREE.Vector2(0.095, 0.54),
    new THREE.Vector2(0.082, 0.62),
    new THREE.Vector2(0.072, 1.58),
    new THREE.Vector2(0.086, 1.63), // 中間装飾リング
    new THREE.Vector2(0.086, 1.68),
    new THREE.Vector2(0.068, 1.74),
    new THREE.Vector2(0.054, 2.74),
    new THREE.Vector2(0.076, 2.81), // 首飾りカラー
    new THREE.Vector2(0.062, 2.88),
    new THREE.Vector2(0.095, 2.98),
    new THREE.Vector2(0.135, 3.09), // グローブ受けギャラリー
    new THREE.Vector2(0.118, 3.13),
  ];
  const postGeo = new THREE.LatheGeometry(postProfile, 12);
  remapLatheUvByHeight(postGeo, 0, 3.13);
  parts.push(postGeo);

  // 4-B. クラシカル傘（シェード）＋頂部宝珠フィニアル (y = 3.43 .. 3.84)
  const shadeProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.36, 3.43), // 傘の先端縁（外）
    new THREE.Vector2(0.355, 3.455),
    new THREE.Vector2(0.26, 3.53),
    new THREE.Vector2(0.16, 3.60),
    new THREE.Vector2(0.125, 3.65), // 換気トップカラー
    new THREE.Vector2(0.055, 3.69),
    new THREE.Vector2(0.072, 3.74), // フィニアル小玉
    new THREE.Vector2(0.025, 3.80),
    new THREE.Vector2(0.002, 3.85),
  ];
  const shadeGeo = new THREE.LatheGeometry(shadeProfile, 14);
  remapLatheUvByHeight(shadeGeo, 3.43, 3.85);
  parts.push(shadeGeo);

  // 傘の裏面反射キャップ（下から見上げた際に空洞にならないよう閉じる）
  const shadeUnderside = new THREE.CircleGeometry(0.35, 14);
  shadeUnderside.rotateX(Math.PI / 2);
  shadeUnderside.translate(0, 3.44, 0);
  parts.push(shadeUnderside);

  // グローブ受け皿 (r=0.135, y=3.09) から傘の縁 (r=0.35, y=3.44) を支える細身 3 本支柱アーム
  for (let s = 0; s < 3; s += 1) {
    const a = (s / 3) * Math.PI * 2;
    const strut = new THREE.CylinderGeometry(0.011, 0.012, 0.42, 6);
    strut.rotateZ(-0.56);
    strut.translate(0.242, 3.265, 0);
    strut.rotateY(a);
    parts.push(strut);
  }

  const poleWithShadeGeo = trackGeo(mergeSimpleGeometries(parts, true));

  // 4-C. クラシカル乳白ガラスグローブ（LatheGeometry 縦長ランタン球, y = 3.10 .. 3.50）
  const globeProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.11, 3.10),
    new THREE.Vector2(0.165, 3.16),
    new THREE.Vector2(0.205, 3.26),
    new THREE.Vector2(0.21, 3.35),
    new THREE.Vector2(0.185, 3.44),
    new THREE.Vector2(0.12, 3.50),
    new THREE.Vector2(0.01, 3.52),
  ];
  const globeGeo = trackGeo(new THREE.LatheGeometry(globeProfile, 14));
  remapLatheUvByHeight(globeGeo, 3.1, 3.52);

  const count = placements.length;
  const poleInst = new THREE.InstancedMesh(poleWithShadeGeo, steelDarkMat, count);
  const globeInst = new THREE.InstancedMesh(globeGeo, parkLampGlobeMat, count);
  poleInst.name = 'ClassicalParkPlazaLampPosts';
  globeInst.name = 'ClassicalParkPlazaLampGlobes';
  poleInst.castShadow = false;
  poleInst.receiveShadow = true;
  globeInst.castShadow = false;
  globeInst.receiveShadow = false;
  poleInst.frustumCulled = false;
  globeInst.frustumCulled = false;

  const lampHalos: THREE.Sprite[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i += 1) {
    const { x: lx, z: lz } = placements[i];
    dummy.position.set(lx, 0, lz);
    dummy.rotation.set(0, (i * 0.7) % (Math.PI * 2), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    globeInst.setMatrixAt(i, dummy.matrix);

    const halo = new THREE.Sprite(lampHaloMat);
    halo.position.set(lx, 3.33, lz);
    halo.scale.set(2.1, 2.1, 1);
    halo.visible = false;
    parent.add(halo);
    lampHalos.push(halo);

    // 既存コライダー完全不変
    addCollider(`park_plaza_lamp_${i}`, lx, lz, 0.24, 0.24, 0, 0, 3.5);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  globeInst.instanceMatrix.needsUpdate = true;
  parent.add(poleInst, globeInst);

  if (propImpactSystem) {
    for (let i = 0; i < count; i += 1) {
      const { x: lx, z: lz } = placements[i];
      propImpactSystem.registerProp({
        colliderId: `park_plaza_lamp_${i}`,
        category: 'lamp',
        tier: 'medium',
        kind: 'pole_fall',
        pivotX: lx,
        pivotY: 0,
        pivotZ: lz,
        heightMeters: 3.5,
        instancedParts: [
          { mesh: poleInst, index: i },
          { mesh: globeInst, index: i },
        ],
        spriteParts: [{ sprite: lampHalos[i], fadeWhenFallen: true }],
      });
    }
  }

  return lampHalos;
}

// ===========================================================================
// 5. 公園外周柵（8区間／さくら中央公園）
//    Before: 2 DC -> After: 3 DC (+1 DC), 既存 8 区間 OBB・4 方向 8m 出入口完全維持
// ===========================================================================

export function buildDetailedParkFences(
  parent: THREE.Group,
  segments: readonly FenceSegmentSpec[],
  sharedPbr: SharedPbrTexturePack | undefined,
  trackGeo: TrackGeoFn,
  trackMat: TrackMatFn,
  addCollider: AddColliderFn,
): void {
  // 5-A. 共有塗装金属 PBR（5-G4c 再利用・追加 VRAM 0）
  const fenceMetalMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x303940,
        roughness: sharedPbr ? 0.88 : 0.44,
        metalness: 0.64,
      }),
      sharedPbr,
      0.38,
      0.84,
    ),
  );

  // 5-B. 基礎コンクリート帯マテリアル（5-G4a 縁石カラー＋法線＋粗さ再利用・追加 VRAM 0）
  const fenceCurbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: sharedPbr ? 0xe4e3de : 0xb8b8b2,
      map: sharedPbr?.curbColorMap ?? null,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: sharedPbr ? 0.96 : 0.86,
      metalness: 0.03,
      envMapIntensity: 0.8,
    }),
  );

  if (sharedPbr) {
    fenceCurbMat.customProgramCacheKey = () => 'phase5_g4d_park_fence_curb_v1';
    fenceCurbMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aCurbLen;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv.x *= aCurbLen;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv.x *= aCurbLen;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv.x *= aCurbLen;
#endif`,
        );
    };
    fenceCurbMat.needsUpdate = true;
  }

  const postItems: Array<{ x: number; z: number; ry: number }> = [];
  const bayItems: Array<{ x: number; z: number; len: number; ry: number }> = [];
  const curbSpans: Array<{ x: number; z: number; len: number; ry: number }> = [];

  for (const seg of segments) {
    const dx = seg.x1 - seg.x0;
    const dz = seg.z1 - seg.z0;
    const len = Math.hypot(dx, dz);
    const ry = Math.atan2(dx, dz);
    const cx = (seg.x0 + seg.x1) * 0.5;
    const cz = (seg.z0 + seg.z1) * 0.5;

    curbSpans.push({ x: cx, z: cz, len: len + 0.14, ry });
    // 既存 OBB コライダー完全不変
    addCollider(seg.id, cx, cz, 0.24, len, ry, 0, 0.96);

    const bayCount = Math.max(1, Math.round(len / 2.5));
    const postCount = bayCount + 1;
    for (let i = 0; i < postCount; i += 1) {
      const t = i / bayCount;
      postItems.push({
        x: seg.x0 + dx * t,
        z: seg.z0 + dz * t,
        ry,
      });
    }
    const bayLen = len / bayCount;
    for (let i = 0; i < bayCount; i += 1) {
      const t = (i + 0.5) / bayCount;
      bayItems.push({
        x: seg.x0 + dx * t,
        z: seg.z0 + dz * t,
        len: bayLen,
        ry,
      });
    }
  }

  // 1) 基礎コンクリート帯（1 DC, 8 インスタンス, 高さ 0.14m・幅 0.20m・上面面取り）
  const curbGeo = trackGeo(createParkFenceCurbGeometry());
  const curbLenAttr = new Float32Array(curbSpans.length);
  for (let i = 0; i < curbSpans.length; i += 1) {
    curbLenAttr[i] = Math.max(0.5, curbSpans[i].len * 0.5); // curbColorMap 2m 周期 (1m 目地)
  }
  curbGeo.setAttribute(
    'aCurbLen',
    new THREE.InstancedBufferAttribute(curbLenAttr, 1),
  );
  const curbInst = new THREE.InstancedMesh(curbGeo, fenceCurbMat, curbSpans.length);
  curbInst.name = 'ParkFenceConcreteCurbs';
  curbInst.castShadow = false;
  curbInst.receiveShadow = true;
  curbInst.frustumCulled = false;

  // 2) 支柱＋ベースプレート＋段差キャップ（1 DC）
  const postParts: THREE.BufferGeometry[] = [
    // コンクリート基礎上のアンカープレート (y = 0.14 .. 0.168)
    createBoxPart(0.135, 0.028, 0.135, 0, 0.154, 0),
    // 主角柱 (y = 0.168 .. 0.978)
    createBoxPart(0.072, 0.81, 0.072, 0, 0.573, 0),
    // 上部モールディング縁 + ピラミッドキャップ (y = 0.978 .. 1.045)
    createBoxPart(0.104, 0.028, 0.104, 0, 0.992, 0),
    createCylinderPart(0.018, 0.068, 0.042, 4, 0, 1.026, 0, 0, Math.PI / 4, 0),
  ];
  const postGeo = trackGeo(mergeSimpleGeometries(postParts, true));
  const postInst = new THREE.InstancedMesh(postGeo, fenceMetalMat, postItems.length);
  postInst.name = 'ParkFencePosts';
  postInst.castShadow = false;
  postInst.receiveShadow = true;
  postInst.frustumCulled = false;

  // 3) モジュラー縦格子＋上下横桟パネル（1 DC, 単位長 Z∈[-0.5,+0.5] を各ベイ幅へスケール）
  const panelParts: THREE.BufferGeometry[] = [];
  // 上部手すり横桟 (y = 0.915)・上部装飾サブ桟 (y = 0.785)・下部横桟 (y = 0.245)
  panelParts.push(createBoxPart(0.064, 0.044, 1.0, 0, 0.915, 0));
  panelParts.push(createBoxPart(0.046, 0.028, 1.0, 0, 0.785, 0));
  panelParts.push(createBoxPart(0.052, 0.036, 1.0, 0, 0.245, 0));
  // 11 本の細身縦格子バー（ベイ幅 2.5m 時に 0.020m 角相当, 約 21cm ピッチで上品な公園柵）
  const picketCount = 11;
  for (let p = 0; p < picketCount; p += 1) {
    const zUnit = -0.455 + (0.91 * p) / (picketCount - 1);
    panelParts.push(createBoxPart(0.020, 0.67, 0.0085, 0, 0.58, zUnit));
  }
  const panelGeo = trackGeo(mergeSimpleGeometries(panelParts, true));
  const panelInst = new THREE.InstancedMesh(panelGeo, fenceMetalMat, bayItems.length);
  panelInst.name = 'ParkFenceLatticePanels';
  panelInst.castShadow = false;
  panelInst.receiveShadow = true;
  panelInst.frustumCulled = false;

  const dummy = new THREE.Object3D();

  for (let i = 0; i < curbSpans.length; i += 1) {
    const c = curbSpans[i];
    dummy.position.set(c.x, 0, c.z);
    dummy.rotation.set(0, c.ry, 0);
    dummy.scale.set(1, 1, c.len);
    dummy.updateMatrix();
    curbInst.setMatrixAt(i, dummy.matrix);
  }
  curbInst.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < postItems.length; i += 1) {
    const p = postItems[i];
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < bayItems.length; i += 1) {
    const b = bayItems[i];
    dummy.position.set(b.x, 0, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.set(1, 1, b.len);
    dummy.updateMatrix();
    panelInst.setMatrixAt(i, dummy.matrix);
  }
  panelInst.instanceMatrix.needsUpdate = true;

  parent.add(curbInst, postInst, panelInst);
}

/**
 * 公園外周柵用の面取り基礎コンクリート帯（単位長 Z∈[-0.5,+0.5], 幅 0.20m, 高 0.14m）。
 * 側面・上面に 2m 周期の共有縁石テクスチャが歪みなく載る UV を割り当てる。
 */
function createParkFenceCurbGeometry(): THREE.BufferGeometry {
  // 断面プロファイル [x, y, v]（左底 -> 左肩 -> 左天 -> 右天 -> 右肩 -> 右底）
  const prof: ReadonlyArray<readonly [number, number, number]> = [
    [-0.10, 0.0, 0.0],
    [-0.095, 0.11, 0.78],
    [-0.08, 0.14, 1.0],
    [0.08, 0.14, 1.0],
    [0.095, 0.11, 0.78],
    [0.10, 0.0, 0.0],
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < prof.length - 1; i += 1) {
    const [x0, y0, v0] = prof[i];
    const [x1, y1, v1] = prof[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    // 外向き法線（反時計回り: (-dy, dx)）
    const nx = -dy / len;
    const ny = dx / len;

    const base = positions.length / 3;
    positions.push(
      x0, y0, -0.5,
      x0, y0, 0.5,
      x1, y1, 0.5,
      x1, y1, -0.5,
    );
    for (let k = 0; k < 4; k += 1) {
      normals.push(nx, ny, 0);
    }
    uvs.push(0, v0, 1, v0, 1, v1, 0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // 両端キャップ (z = ±0.5)
  for (const zEnd of [-0.5, 0.5]) {
    const nz = zEnd > 0 ? 1 : -1;
    const base = positions.length / 3;
    positions.push(
      -0.10, 0.0, zEnd,
      0.10, 0.0, zEnd,
      0.08, 0.14, zEnd,
      -0.08, 0.14, zEnd,
    );
    for (let k = 0; k < 4; k += 1) {
      normals.push(0, 0, nz);
    }
    uvs.push(0, 0, 0.15, 0, 0.15, 1, 0, 1);
    if (nz > 0) {
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ===========================================================================
// 6. 駅前ボラード（20本／駅前ロータリー外周）
//    Before: 1 DC -> After: 1 DC (0 DC 増分), 既存 20 座標・8 区間 OBB 完全維持
// ===========================================================================

export function buildDetailedPlazaBollards(
  parent: THREE.Group,
  cx: number,
  cz: number,
  radius: number,
  sharedPbr: SharedPbrTexturePack | undefined,
  anisotropy: number,
  trackGeo: TrackGeoFn,
  trackMat: TrackMatFn,
  trackTex: TrackTexFn,
  addCollider: AddColliderFn,
  propImpactSystem?: PropImpactSystem,
): void {
  const coords: Array<{ x: number; z: number; angle: number }> = [];
  // 東・西の歩道円弧（既存角度範囲・本数 20 本を完全維持）
  const arcRanges: ReadonlyArray<[number, number]> = [
    [-Math.PI * 0.34, -Math.PI * 0.09], // 東北側円弧
    [Math.PI * 0.09, Math.PI * 0.34], // 東南側円弧
    [Math.PI * 0.66, Math.PI * 0.91], // 西南側円弧
    [Math.PI * 1.09, Math.PI * 1.34], // 西北側円弧
  ];
  for (const [aStart, aEnd] of arcRanges) {
    const steps = 4;
    for (let i = 0; i <= steps; i += 1) {
      const a = aStart + ((aEnd - aStart) * i) / steps;
      coords.push({
        x: cx + Math.cos(a) * radius,
        z: cz + Math.sin(a) * radius,
        angle: a,
      });
    }
  }

  // 丸頭＋反射帯凹溝＋根元ベースフランジ付きボラード (LatheGeometry, 高さ 0.80m)
  const bollardProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.122, 0.0),
    new THREE.Vector2(0.122, 0.026),
    new THREE.Vector2(0.102, 0.044),
    new THREE.Vector2(0.094, 0.056),
    new THREE.Vector2(0.090, 0.542),
    new THREE.Vector2(0.084, 0.550), // 下側反射帯凹溝
    new THREE.Vector2(0.087, 0.560),
    new THREE.Vector2(0.087, 0.652),
    new THREE.Vector2(0.084, 0.662), // 上側反射帯凹溝
    new THREE.Vector2(0.089, 0.670),
    new THREE.Vector2(0.088, 0.715), // 丸頭ドーム開始
    new THREE.Vector2(0.082, 0.746),
    new THREE.Vector2(0.066, 0.774),
    new THREE.Vector2(0.040, 0.793),
    new THREE.Vector2(0.004, 0.802),
  ];
  const geo = trackGeo(new THREE.LatheGeometry(bollardProfile, 16));
  remapLatheUvByHeight(geo, 0, 0.802);

  // 256x512 ヘアラインステンレス＆日本式プリズム反射帯テクスチャ
  const bollardTex = trackTex(createBollardStainlessTexture(anisotropy));
  const bollardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bollardTex,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 0.28,
      metalness: 0.78,
      envMapIntensity: 0.94,
    }),
  );

  const inst = new THREE.InstancedMesh(geo, bollardMat, coords.length);
  inst.name = 'StationPlazaStainlessBollards';
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.frustumCulled = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < coords.length; i += 1) {
    dummy.position.set(coords[i].x, 0, coords[i].z);
    dummy.rotation.set(0, -coords[i].angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  parent.add(inst);

  // PHASE 5-FIX4b: 横バーの無いボラード列（20本）を1本ごとの実寸径（根元フランジ径 0.244m 準拠: 0.26m × 0.26m）へ個別分割し、
  // ポール間の空間（中心間隔 約4.20m / 有効通過幅 約3.94m）を徒歩プレイヤーが自然に通り抜けられるようにする。
  for (let i = 0; i < coords.length; i += 1) {
    const colliderId = `plaza_bollard_${i}`;
    addCollider(
      colliderId,
      coords[i].x,
      coords[i].z,
      0.26,
      0.26,
      -coords[i].angle,
      0,
      0.82,
    );
    propImpactSystem?.registerProp({
      colliderId,
      category: 'bollard',
      tier: 'light',
      kind: 'pole_fall',
      pivotX: coords[i].x,
      pivotY: 0,
      pivotZ: coords[i].z,
      heightMeters: 0.80,
      instancedParts: [{ mesh: inst, index: i }],
    });
  }
}

// ===========================================================================
// 手続き型 CanvasTexture 生成（すべて 256px〜512px、追加 VRAM 約 2.25MB base / 3.00MB w/ mip）
// ===========================================================================

/**
 * 1. 中央駅コンコース 512x512 アルベド（奥行き＋ガラス反射）＆
 *    256x128 粗さマップ ＆ 256x128 夜間内照エミッシブマップ。
 */
function createStationConcourseTextures(anisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  // --- 1-1. 512x512 アルベド（2ベイ=5.10m幅 x 4.50m高の駅コンコース立面） ---
  const W = 512;
  const H = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = W;
  colorCanvas.height = H;
  const ctx = colorCanvas.getContext('2d');

  if (ctx) {
    // 室内コンコース背景の遠近グラデーション（天井: 暗めの建築天井、奥壁: 温白コンクリート、床: テラゾー）
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0.0, '#1e2c3d');
    bgGrad.addColorStop(0.24, '#2f4052');
    bgGrad.addColorStop(0.62, '#4a5562');
    bgGrad.addColorStop(0.76, '#5c6168');
    bgGrad.addColorStop(1.0, '#3a414a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 室内天井ルーバー＆奥へ伸びる遠近ライン照明（2列）
    ctx.fillStyle = '#253445';
    ctx.fillRect(0, 0, W, 118);
    ctx.strokeStyle = 'rgba(130, 165, 200, 0.16)';
    ctx.lineWidth = 2;
    for (let y = 14; y < 116; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    // 天井埋め込み LED 照明ライン（奥行きパース）
    for (const cx of [128, 384]) {
      const lightGrad = ctx.createLinearGradient(cx, 12, cx, 124);
      lightGrad.addColorStop(0, 'rgba(255, 244, 214, 0.92)');
      lightGrad.addColorStop(1, 'rgba(255, 232, 185, 0.42)');
      ctx.fillStyle = lightGrad;
      ctx.beginPath();
      ctx.moveTo(cx - 38, 10);
      ctx.lineTo(cx + 38, 10);
      ctx.lineTo(cx + 18, 118);
      ctx.lineTo(cx - 18, 118);
      ctx.closePath();
      ctx.fill();
    }

    // 室内奥の構造柱（奥行きシルエット）
    ctx.fillStyle = 'rgba(34, 43, 54, 0.72)';
    ctx.fillRect(6, 112, 34, 340);
    ctx.fillRect(240, 112, 32, 340);
    ctx.fillRect(472, 112, 34, 340);

    // 吊り下げ式コンコース案内サイン（「改札口 / 1・2番線」）
    for (const sx of [62, 310]) {
      // 吊り棒
      ctx.fillStyle = '#1b2430';
      ctx.fillRect(sx + 18, 86, 4, 36);
      ctx.fillRect(sx + 118, 86, 4, 36);
      // サイン本体
      ctx.fillStyle = '#13243b';
      ctx.fillRect(sx, 118, 140, 42);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(sx, 152, 140, 8);
      // 白色ピクト＆文字の簡略表現
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(sx + 10, 126, 22, 20);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(sx + 14, 130, 14, 12);
      ctx.fillStyle = '#eef2f7';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('改札口 GATES', sx + 38, 136);
    }

    // 奥の発車標 LED ボード（電光掲示板）
    ctx.fillStyle = '#0f1722';
    ctx.fillRect(160, 184, 192, 34);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(168, 192, 62, 6);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(238, 192, 102, 6);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(168, 204, 88, 6);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(264, 204, 72, 6);

    // 室内床の温かみのある光沢＆自動改札機シルエット群（下部 y = 340..478）
    const floorGrad = ctx.createLinearGradient(0, 355, 0, H);
    floorGrad.addColorStop(0, '#6a6864');
    floorGrad.addColorStop(0.55, '#595d64');
    floorGrad.addColorStop(1, '#39404a');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 358, W, H - 358);

    // 自動改札機の並び（5基）
    for (let gIdx = 0; gIdx < 5; gIdx += 1) {
      const gx = 54 + gIdx * 92;
      ctx.fillStyle = '#323c48';
      ctx.fillRect(gx, 326, 36, 94);
      // ステンレス天板
      ctx.fillStyle = '#8b99a8';
      ctx.fillRect(gx + 2, 324, 32, 9);
      // IC カードタッチ青ライト + 通行可緑矢印
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(gx + 8, 338, 20, 8);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(gx + 12, 354, 12, 10);
    }

    // ガラス表面の青みがかった反射ティント + 斜め空ハイライト帯（実写カーテンウォール感）
    const glassTint = ctx.createLinearGradient(0, 0, 0, H);
    glassTint.addColorStop(0.0, 'rgba(130, 182, 224, 0.34)');
    glassTint.addColorStop(0.38, 'rgba(105, 158, 204, 0.22)');
    glassTint.addColorStop(0.75, 'rgba(72, 114, 152, 0.18)');
    glassTint.addColorStop(1.0, 'rgba(42, 68, 92, 0.26)');
    ctx.fillStyle = glassTint;
    ctx.fillRect(0, 0, W, H);

    // 斜め空反射ストリーク（2本）
    ctx.save();
    ctx.fillStyle = 'rgba(218, 240, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(40, 0);
    ctx.lineTo(155, 0);
    ctx.lineTo(42, H);
    ctx.lineTo(-40, H);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(205, 232, 255, 0.11)';
    ctx.beginPath();
    ctx.moveTo(295, 0);
    ctx.lineTo(395, 0);
    ctx.lineTo(285, H);
    ctx.lineTo(205, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 日本の駅ガラス衝突防止すりガラス帯（目線高さ付近のドット帯）
    ctx.fillStyle = 'rgba(232, 242, 250, 0.28)';
    ctx.fillRect(0, 314, W, 12);
    ctx.fillStyle = 'rgba(244, 248, 252, 0.42)';
    for (let dx = 8; dx < W; dx += 18) {
      ctx.fillRect(dx, 317, 10, 6);
    }

    // ガラスパネルの目地シールライン（縦 4 分割 + 横トランサム影）
    ctx.fillStyle = 'rgba(18, 26, 36, 0.72)';
    for (const vx of [0, 127, 255, 383, 509]) {
      ctx.fillRect(vx, 0, 3, H);
    }
    ctx.fillRect(0, 224, W, 6);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = anisotropy;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  // --- 1-2. 256x128 粗さマップ（ガラス鏡面 0.14 / すりガラス帯 0.44 / シール目地 0.68） ---
  const RW = 256;
  const RH = 128;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = RW;
  roughCanvas.height = RH;
  const rCtx = roughCanvas.getContext('2d');
  if (rCtx) {
    // 基準ガラス面: RGB 36 (~0.14 roughness)
    rCtx.fillStyle = 'rgb(36, 36, 36)';
    rCtx.fillRect(0, 0, RW, RH);
    // 微細なガラス曇り・水垢ムラ（下部ほどやや高め）
    const rGrad = rCtx.createLinearGradient(0, 0, 0, RH);
    rGrad.addColorStop(0.0, 'rgba(34, 34, 34, 0.2)');
    rGrad.addColorStop(0.75, 'rgba(42, 42, 42, 0.25)');
    rGrad.addColorStop(1.0, 'rgba(90, 90, 90, 0.55)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, RW, RH);
    // すりガラス安全帯 (y ≈ 78..81)
    rCtx.fillStyle = 'rgb(116, 116, 116)';
    rCtx.fillRect(0, 78, RW, 4);
    // シール目地・トランサム（マット 0.68 = 174）
    rCtx.fillStyle = 'rgb(174, 174, 174)';
    for (const vx of [0, 63, 127, 191, 254]) {
      rCtx.fillRect(vx, 0, 2, RH);
    }
    rCtx.fillRect(0, 56, RW, 3);
  }
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = anisotropy;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.needsUpdate = true;

  // --- 1-3. 256x128 夜間内照エミッシブマップ（室内照明・案内サイン・改札・温光ホールのみ発光） ---
  const emCanvas = document.createElement('canvas');
  emCanvas.width = RW;
  emCanvas.height = RH;
  const eCtx = emCanvas.getContext('2d');
  if (eCtx) {
    eCtx.fillStyle = '#080c12';
    eCtx.fillRect(0, 0, RW, RH);

    // 温かみのあるコンコース室内間接光（中央〜下部を柔らかく照らす）
    const hallGlow = eCtx.createLinearGradient(0, 12, 0, RH);
    hallGlow.addColorStop(0.0, '#443522');
    hallGlow.addColorStop(0.32, '#8a6d48');
    hallGlow.addColorStop(0.74, '#a68558');
    hallGlow.addColorStop(1.0, '#483a28');
    eCtx.fillStyle = hallGlow;
    eCtx.fillRect(4, 4, RW - 8, RH - 8);

    // 天井 LED ライン照明（明るく発光）
    eCtx.fillStyle = '#fff3d4';
    for (const cx of [64, 192]) {
      eCtx.beginPath();
      eCtx.moveTo(cx - 19, 3);
      eCtx.lineTo(cx + 19, 3);
      eCtx.lineTo(cx + 9, 30);
      eCtx.lineTo(cx - 9, 30);
      eCtx.closePath();
      eCtx.fill();
    }

    // 吊り下げサインの緑帯＆白文字発光
    for (const sx of [31, 155]) {
      eCtx.fillStyle = '#28486c';
      eCtx.fillRect(sx, 30, 70, 10);
      eCtx.fillStyle = '#4ade80';
      eCtx.fillRect(sx, 38, 70, 3);
      eCtx.fillStyle = '#ffffff';
      eCtx.fillRect(sx + 6, 32, 54, 4);
    }

    // 電光発車標ボード（オレンジ＆グリーン発光）
    eCtx.fillStyle = '#fbbf24';
    eCtx.fillRect(84, 48, 40, 3);
    eCtx.fillStyle = '#4ade80';
    eCtx.fillRect(128, 48, 42, 3);
    eCtx.fillStyle = '#38bdf8';
    eCtx.fillRect(132, 52, 36, 3);

    // 改札機 IC ライト＆矢印発光
    for (let gIdx = 0; gIdx < 5; gIdx += 1) {
      const gx = 27 + gIdx * 46;
      eCtx.fillStyle = '#38bdf8';
      eCtx.fillRect(gx + 4, 84, 10, 3);
      eCtx.fillStyle = '#4ade80';
      eCtx.fillRect(gx + 6, 89, 6, 3);
    }

    // 構造柱・目地・トランサムは暗くマスクして立体感を維持
    eCtx.fillStyle = '#040608';
    eCtx.fillRect(0, 28, 18, 92);
    eCtx.fillRect(120, 28, 16, 92);
    eCtx.fillRect(236, 28, 20, 92);
    for (const vx of [0, 63, 127, 191, 254]) {
      eCtx.fillRect(vx, 0, 2, RH);
    }
    eCtx.fillRect(0, 56, RW, 3);
  }
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.anisotropy = anisotropy;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.needsUpdate = true;

  return { colorMap, roughnessMap, emissiveMap };
}

/**
 * 2. 中央駅ファサード駅名サイン（512x128 CanvasTexture — 高精細駅ナンバリング＆路線ライン付き）。
 */
function createUpgradedStationSignTexture(
  anisotropy: number,
): THREE.CanvasTexture {
  const W = 512;
  const H = 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 深い鉄道ネイビー＋微細な上下光沢グラデーション
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#10233f');
    grad.addColorStop(0.55, '#163158');
    grad.addColorStop(1, '#0e1e36');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 上部細ライン＆下部の路線カラー2色帯（JR/メトロ調エメラルド＋シアン）
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, 4, W, 2);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, 102, W, 18);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 120, W, 8);

    // 左側駅ナンバリングバッジ「JC 01」
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(20, 18, 66, 68);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 6;
    ctx.strokeRect(23, 21, 60, 62);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('JC', 53, 39);
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('01', 53, 66);

    // 右側ミニ鉄道ピクト（電車アイコン）
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(436, 22, 56, 60);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(448, 30, 32, 34);
    ctx.fillStyle = '#163158';
    ctx.fillRect(453, 35, 22, 13);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(452, 54, 6, 4);
    ctx.fillRect(470, 54, 6, 4);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(452, 66);
    ctx.lineTo(445, 76);
    ctx.moveTo(476, 66);
    ctx.lineTo(483, 76);
    ctx.stroke();

    // メイン駅名＋英字サブタイトル
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('中 央 駅  南 口', 260, 44);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('CHUO STATION   South Exit', 260, 82);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 3. 中央駅時計塔 256x256 リアル時刻文字盤（外周影・分目盛・12/3/6/9 数字・装飾針）。
 */
function createDetailedClockFaceTexture(
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const c = size * 0.5;
    const rOuter = c - 3;

    // 温かみのあるエナメル象牙文字盤＋外周ベゼル落ち影グラデーション
    const dialGrad = ctx.createRadialGradient(c, c - 10, 12, c, c, rOuter);
    dialGrad.addColorStop(0.0, '#fffdf7');
    dialGrad.addColorStop(0.76, '#f6f0e2');
    dialGrad.addColorStop(0.92, '#dfd6c2');
    dialGrad.addColorStop(1.0, '#b5aa94');
    ctx.fillStyle = dialGrad;
    ctx.beginPath();
    ctx.arc(c, c, rOuter, 0, Math.PI * 2);
    ctx.fill();

    // 二重レイルウェイ分目盛りトラック
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, rOuter - 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(c, c, rOuter - 18, 0, Math.PI * 2);
    ctx.stroke();

    // 60 分刻み目盛り＆12 時間バトン目盛り
    for (let m = 0; m < 60; m += 1) {
      const a = (m / 60) * Math.PI * 2 - Math.PI / 2;
      const isQuarter = m % 15 === 0;
      const isHour = m % 5 === 0;
      const r0 = isQuarter ? rOuter - 24 : isHour ? rOuter - 22 : rOuter - 16;
      const r1 = rOuter - 8;
      ctx.strokeStyle = '#141e2e';
      ctx.lineWidth = isQuarter ? 5.5 : isHour ? 3.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
      ctx.stroke();
    }

    // 視認性の高い 12 / 3 / 6 / 9 インデックス数字
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('12', c, c - 78);
    ctx.fillText('3', c + 80, c + 1);
    ctx.fillText('6', c, c + 80);
    ctx.fillText('9', c - 80, c + 1);

    // 小さな駅銘記
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('CHUO STA.', c, c - 44);

    // 10時10分の装飾時針・分針（微細ドロップシャドウ付き）
    const drawHand = (
      angleRad: number,
      length: number,
      tail: number,
      width: number,
      color: string,
    ) => {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(angleRad);
      // 影
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.moveTo(-width * 0.6 + 2, tail + 2);
      ctx.lineTo(width * 0.6 + 2, tail + 2);
      ctx.lineTo(width * 0.28 + 2, -length + 2);
      ctx.lineTo(2, -length - 6 + 2);
      ctx.lineTo(-width * 0.28 + 2, -length + 2);
      ctx.closePath();
      ctx.fill();
      // 針本体
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-width * 0.65, tail);
      ctx.lineTo(width * 0.65, tail);
      ctx.lineTo(width * 0.3, -length);
      ctx.lineTo(0, -length - 6);
      ctx.lineTo(-width * 0.3, -length);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // 10:10 -> 時針 (-55deg), 分針 (+60deg), 秒針 (+155deg)
    drawHand((-55 * Math.PI) / 180, 56, 14, 7.5, '#0f172a');
    drawHand((60 * Math.PI) / 180, 82, 18, 5.2, '#0f172a');
    drawHand((152 * Math.PI) / 180, 86, 22, 2.2, '#b91c1c');

    // 中央真鍮キャップピン
    ctx.fillStyle = '#b48a3c';
    ctx.beginPath();
    ctx.arc(c, c, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // ガラス風防のほのかな左上斜めハイライト
    const glossGrad = ctx.createLinearGradient(0, 0, size, size);
    glossGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.22)');
    glossGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.05)');
    glossGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
    glossGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.04)');
    ctx.fillStyle = glossGrad;
    ctx.beginPath();
    ctx.arc(c, c, rOuter, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 4. バス・タクシー乗降シェルター 512x512 共有アトラス（4象限）:
 *    - TL (0..256, 0..256): 日本式バス停丸看板
 *    - TR (256..512, 0..256): 上段=屋根のりばヘッダー帯 / 下段=ポール中段小型時刻表
 *    - BL (0..256, 256..512): 時刻表パネル（6時〜23時）
 *    - BR (256..512, 256..512): 路線図＆バス・タクシーのりば案内
 */
function createBusShelterAtlasTexture(
  anisotropy: number,
): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, S, S);

    // =======================================================================
    // TL (0..256, 0..256): 日本式バス停丸型標識
    // =======================================================================
    {
      const cx = 128;
      const cy = 128;
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(0, 0, 256, 256);

      // 白円盤＋濃紺リング
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, 114, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 102, 0, Math.PI * 2);
      ctx.stroke();

      // 中央青帯
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(26, cy - 30, 204, 60);

      // 上部バスピクト
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 22, 46, 44, 30);
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(cx - 17, 51, 34, 12);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(cx - 17, 68, 7, 4);
      ctx.fillRect(cx + 10, 68, 7, 4);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 16, 76, 8, 5);
      ctx.fillRect(cx + 8, 76, 8, 5);

      // 中央テキスト
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('中央駅南口', cx, cy - 6);
      ctx.font = 'bold 16px sans-serif';
      ctx.fillStyle = '#dbeafe';
      ctx.fillText('BUS STOP', cx, cy + 17);

      // 下部「のりば」ラベル
      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('1・2 番のりば', cx, 186);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('市営バス・タクシー', cx, 208);
    }

    // =======================================================================
    // TR 上段 (256..512, 0..128): 屋根前縁のりばヘッダー帯
    // =======================================================================
    {
      ctx.fillStyle = '#102a52';
      ctx.fillRect(256, 0, 256, 128);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(256, 106, 168, 22);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(424, 106, 88, 22);

      // 番号バッジ
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(268, 20, 44, 68);
      ctx.fillStyle = '#1d4ed8';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('B', 290, 54);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('中央駅南口 のりば', 322, 42);
      ctx.fillStyle = '#bae6fd';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('BUS & TAXI  新都心・公園方面', 322, 74);
    }

    // =======================================================================
    // TR 下段 (256..512, 128..256): ポール中段小型時刻表スリーブ
    // =======================================================================
    {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(256, 128, 256, 128);
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(260, 132, 248, 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('中央駅南口  発車時刻', 384, 145);

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      for (let r = 0; r < 5; r += 1) {
        const y = 162 + r * 18;
        ctx.fillStyle = r % 2 === 0 ? '#ffffff' : '#e2e8f0';
        ctx.fillRect(264, y, 240, 18);
        ctx.strokeRect(264, y, 240, 18);
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(
          `${7 + r * 3} | 05  18  32  46  58`,
          272,
          y + 9,
        );
      }
    }

    // =======================================================================
    // BL (0..256, 256..512): 大型時刻表パネル（TIMETABLE）
    // =======================================================================
    {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 256, 256, 256);

      // ヘッダー帯
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(6, 262, 244, 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('時刻表  TIMETABLE', 16, 279);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('平日・土休日', 242, 279);

      // 方面サブ帯
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 298, 244, 20);
      ctx.fillStyle = '#0c4a6e';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('【01系統】新都心・さくら中央公園 循環', 12, 308);

      // 時刻グリッド (7時〜22時 = 10行代表表示)
      const hours = [
        ['7', '04', '16', '28', '40', '52'],
        ['8', '02', '12', '24', '36', '48'],
        ['9', '05', '20', '35', '50', ''],
        ['10', '08', '23', '38', '53', ''],
        ['12', '05', '20', '35', '50', ''],
        ['14', '08', '23', '38', '53', ''],
        ['16', '04', '18', '32', '46', '58'],
        ['18', '05', '15', '27', '39', '51'],
        ['20', '06', '21', '36', '51', ''],
        ['22', '10', '30', '50', '', ''],
      ];
      for (let i = 0; i < hours.length; i += 1) {
        const y = 322 + i * 16.5;
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f1f5f9';
        ctx.fillRect(8, y, 240, 16);
        // 時ラベル背景
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(8, y, 28, 16);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(hours[i][0], 22, y + 8);

        // 分ラベル（一部急行赤・快速青）
        ctx.textAlign = 'left';
        ctx.font = 'bold 11px monospace';
        for (let k = 1; k < hours[i].length; k += 1) {
          const m = hours[i][k];
          if (!m) continue;
          ctx.fillStyle =
            k === 2 && i % 3 === 0
              ? '#dc2626'
              : k === 4
                ? '#0284c7'
                : '#0f172a';
          ctx.fillText(m, 44 + (k - 1) * 39, y + 8);
        }
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(8, y, 240, 16);
      }

      // 凡例フッター
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('■普通  ', 12, 498);
      ctx.fillStyle = '#dc2626';
      ctx.fillText('■急行(新都心直通)', 58, 498);
      ctx.fillStyle = '#0284c7';
      ctx.fillText('■商店街経由', 168, 498);
    }

    // =======================================================================
    // BR (256..512, 256..512): 路線図＆のりば案内（ROUTE MAP）
    // =======================================================================
    {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(256, 256, 256, 256);

      // ヘッダー
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(262, 262, 244, 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('路線図・のりば案内', 272, 279);
      ctx.fillStyle = '#ccfbf1';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('ROUTE MAP', 498, 279);

      // 路線図背景カード
      ctx.fillStyle = '#eff6ff';
      ctx.fillRect(264, 302, 240, 134);
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(264, 302, 240, 134);

      // 循環路線（緑・青・オレンジ）
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 外周循環線（エメラルド）
      ctx.strokeStyle = '#16a34a';
      ctx.beginPath();
      ctx.moveTo(318, 408);
      ctx.lineTo(318, 336);
      ctx.lineTo(446, 336);
      ctx.lineTo(446, 408);
      ctx.closePath();
      ctx.stroke();

      // 東西新都心〜商店街幹線（ブルー）
      ctx.strokeStyle = '#2563eb';
      ctx.beginPath();
      ctx.moveTo(278, 372);
      ctx.lineTo(490, 372);
      ctx.stroke();

      // 停留所ドット＋ラベル
      const stops: ReadonlyArray<[number, number, string, boolean]> = [
        [382, 408, '中央駅南口(現在地)', true],
        [382, 336, 'さくら中央公園', false],
        [292, 372, '新都心', false],
        [470, 372, '日本商店街', false],
      ];
      for (const [sx, sy, label, isHere] of stops) {
        ctx.fillStyle = isHere ? '#dc2626' : '#ffffff';
        ctx.beginPath();
        ctx.arc(sx, sy, isHere ? 8 : 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isHere ? '#ffffff' : '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = isHere ? '#b91c1c' : '#0f172a';
        ctx.font = isHere ? 'bold 11px sans-serif' : 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, sx, isHere ? sy + 16 : sy - 12);
      }

      // 下部のバス＆タクシーのりば案内ボックス
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(264, 444, 116, 56);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('1番 市内循環バス', 270, 460);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px sans-serif';
      ctx.fillText('公園・新都心・商店街', 270, 476);
      ctx.fillText('運賃 ¥220 (IC可)', 270, 490);

      ctx.fillStyle = '#78350f';
      ctx.fillRect(386, 444, 118, 56);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('2番 タクシーのりば', 392, 460);
      ctx.fillStyle = '#fef3c7';
      ctx.font = '10px sans-serif';
      ctx.fillText('TAXI STAND 24H', 392, 476);
      ctx.fillText('順次乗車願います', 392, 490);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 5. 駅前ボラード 256x512 ヘアラインステンレス＆日本式プリズム反射帯テクスチャ。
 *    v=0 (Canvas y=511): 底面 / v=1 (Canvas y=0): 丸頭頂部
 *    反射帯は LatheGeometry の凹溝 (y=0.55..0.66 / 0.802 -> v∈[0.686, 0.823]) と完全一致。
 */
function createBollardStainlessTexture(
  anisotropy: number,
): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(W, H);
    const data = img.data;

    for (let y = 0; y < H; y += 1) {
      // Canvas y=0 が上端 (v=1.0), y=H-1 が底面 (v=0.0)
      const v = 1 - y / (H - 1);

      // 反射帯レンジ (v ∈ [0.692, 0.816]) および上下の凹溝シャドウ帯
      const inReflective = v >= 0.698 && v <= 0.810;
      const inGroove =
        (v >= 0.682 && v < 0.698) || (v > 0.810 && v <= 0.826);

      // 足元付近 (v < 0.14) のわずかな路面汚れ＆フランジ影
      const baseShadow =
        v < 0.06
          ? 0.78 + (v / 0.06) * 0.14
          : v < 0.14
            ? 0.92 + ((v - 0.06) / 0.08) * 0.08
            : 1.0;

      // ヘアライン研磨の周方向横筋（行ごとに微細な明度変化）
      const lineHair = samplePeriodicNoise(0.25, v, 1, 220, 4101);
      const bandTone = samplePeriodicNoise(0.5, v, 1, 28, 4153);

      for (let x = 0; x < W; x += 1) {
        const u = x / W;
        const idx = (y * W + x) * 4;

        if (inReflective) {
          // 日本式高輝度プリズム反射帯（白×アンバー細ボーダー＋微細ハニカム格子）
          const isAmberEdge = v < 0.716 || v > 0.792;
          const cellX = ((u * 40) % 1 + 1) % 1;
          const cellY = (((v - 0.698) / 0.112) * 8) % 1;
          const diag = Math.abs(cellX - 0.5) + Math.abs(cellY - 0.5);
          const prism = diag < 0.44 ? 1.06 : 0.92;

          if (isAmberEdge) {
            data[idx] = Math.min(255, Math.round(244 * prism));
            data[idx + 1] = Math.min(255, Math.round(176 * prism));
            data[idx + 2] = Math.min(255, Math.round(38 * prism));
          } else {
            // 白銀マイクロプリズム
            data[idx] = Math.min(255, Math.round(242 * prism));
            data[idx + 1] = Math.min(255, Math.round(245 * prism));
            data[idx + 2] = Math.min(255, Math.round(248 * prism));
          }
          data[idx + 3] = 255;
        } else {
          // 周方向ヘアラインステンレス（円周方向に長い異方性ノイズ）
          const fineStreak = samplePeriodicNoise(u, v, 6, 180, 4217);
          const microGrain = samplePeriodicNoise(u, v, 32, 96, 4271);

          // 頭部丸み (v > 0.89) は滑らかな鏡面寄りのハイライト
          const domeBright = v > 0.89 ? ((v - 0.89) / 0.11) * 14 : 0;

          let lum =
            196 +
            (lineHair - 0.5) * 18 +
            (fineStreak - 0.5) * 14 +
            (bandTone - 0.5) * 10 +
            (microGrain - 0.5) * 6 +
            domeBright;

          if (inGroove) {
            lum *= 0.48;
          }
          lum *= baseShadow;

          data[idx] = Math.max(48, Math.min(242, Math.round(lum - 2)));
          data[idx + 1] = Math.max(50, Math.min(245, Math.round(lum + 1)));
          data[idx + 2] = Math.max(54, Math.min(250, Math.round(lum + 5)));
          data[idx + 3] = 255;
        }
      }
    }

    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
