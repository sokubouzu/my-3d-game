import * as THREE from 'three';
import { CITY_METRICS } from './collisionWorld';
import { JAPANESE_CITY_PLACEMENTS } from './cityLayout';
import {
  EXPANDED_BENCH_PLACEMENTS,
  EXPANDED_LAMP_PLACEMENTS,
} from './expandedWorld';
import { STREET_LIGHT_PLACEMENTS } from './streetLights';
import { createNormalTextureFromHeight } from './normalTextureUtil';
import {
  samplePeriodicNoise,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import type { PropAoAnchorSpecs } from './japaneseProps';
import type { PlacedAssetFootprint } from './cityBuilder';
import {
  PARK_FACILITY_PLACEMENTS,
  type ParkFacilityFootprint,
} from './parkPlaygroundBuilder';

export interface GroundDetailsOptions {
  sharedPbr?: SharedPbrTexturePack;
  propAoAnchors?: PropAoAnchorSpecs;
}

export interface GroundDetailsStats {
  aoRectCount: number;
  aoRadialCount: number;
  gutterCount: number;
  manholeCount: number;
  tactileCount: number;
  totalDrawCalls: number;
  castShadowCount: number;
  estimatedVramBaseMB: number;
  estimatedVramWithMipmapsMB: number;
}

export interface GroundDetailsHandle {
  group: THREE.Group;
  /** cityBuilder の GLB ロード完了時に建物・自販機の実測フットプリントへ AO デカールを精密同期 */
  updateDynamicAo: (footprint: PlacedAssetFootprint) => void;
  /** PHASE 5-F3c-1: さくら中央公園遊具・東屋の実測フットプリントへ芝生上 AO デカールを精密同期 */
  updateParkFacilityAo: (footprint: ParkFacilityFootprint) => void;
  /** 昼・夕・夜および雨天に合わせて AO デカールの透過度を滑らかに調整（黒潰れ・白浮き防止） */
  setLightingState: (nightFactor: number, rainAmount: number) => void;
  /** WeatherController.registerExtraRoadMaterial へ登録する不透明路面ディテールマテリアル群 */
  getWettableMaterials: () => readonly THREE.MeshStandardMaterial[];
  getStats: () => GroundDetailsStats;
  dispose: () => void;
}

interface RectAoEntry {
  id?: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  yaw: number;
}

interface RadialAoEntry {
  x: number;
  y: number;
  z: number;
  diameter: number;
}

interface GutterRunSpec {
  /** 縁石壁の固定軸座標 (m) */
  curbCoord: number;
  /** 走行方向開始座標 (m) */
  start: number;
  /** 走行方向終了座標 (m) */
  end: number;
  /** 'x' = 東西道路沿い (curbCoord=Z), 'z' = 南北道路沿い (curbCoord=X) */
  axis: 'x' | 'z';
  /** 縁石から車道側へ向かう符号 (+1 or -1) */
  roadDir: 1 | -1;
  /** 描画 Y 高さ (m) */
  y: number;
}

interface ManholeEntry {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale?: number;
}

interface TactileTileEntry {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0.0 = JIS点状ブロック (警告), 0.5 = JIS線状ブロック (誘導) */
  modeHalf: 0.0 | 0.5;
}

// ---------------------------------------------------------------------------
// 定数・高さレイヤー設計（既存路面・道路標示と Z ファイティング完全回避）
// ---------------------------------------------------------------------------
const SW_Y = CITY_METRICS.sidewalkHeight; // 0.120
const INNER_SW_AO_Y = SW_Y + 0.005; // 0.125 (歩道 0.120 の直上)
const PLAZA_AO_Y = 0.008; // 駅前広場/外周歩道 (0.002) の直上
const PARK_LAWN_AO_Y = 0.013; // 公園芝生 (0.007) の直上・遊歩道 (0.014) の下
const PARK_PLAZA_AO_Y = 0.023; // 公園中央円形広場 (0.017) の直上

const INNER_GUTTER_Y = 0.005; // 内側車道 (0.000) の上・内側白線 (0.012) の下
const EXPANDED_GUTTER_Y = 0.011; // 拡張/外周車道 (0.006) の上・拡張白線 (0.018) の下
const GUTTER_WIDTH_M = 0.56;
const GUTTER_MODULE_LEN_M = 6.0;

const INNER_MANHOLE_Y = 0.007; // 内側車道 (0.000) の上・内側白線 (0.012) の下
const EXPANDED_MANHOLE_Y = 0.013; // 拡張/外周車道 (0.006) の上・拡張白線 (0.018) の下
const ROTARY_MANHOLE_Y = 0.016; // ロータリー車道 (0.011) の上・破線 (0.018) の下

const INNER_TACTILE_Y = SW_Y + 0.006; // 0.126 (内側歩道 0.120 の直上)
const OUTER_TACTILE_Y = 0.010; // 拡張歩道/駅前広場 (0.002) の直上

const TACTILE_TILE_W = 0.30; // JIS 30cm 幅
const TACTILE_TILE_L = 0.60; // JIS 30cm × 2 枚連装

// AO ベース透過度（昼・晴天基準：控えめなソフト暗がりで黒潰れ・白浮きを防止）
const AO_RECT_DAY_OPACITY = 0.42;
const AO_RADIAL_DAY_OPACITY = 0.36;

// VRAM 概算（1024*1024 バイト基準）:
// - aoRectMap         : 128x128 RGBA8 = 0.0625 MB base / 0.0833 MB w/ mip
// - aoRadialMap       : 128x128 RGBA8 = 0.0625 MB base / 0.0833 MB w/ mip
// - gutterColorMap    : 512x128 RGBA8 = 0.2500 MB base / 0.3333 MB w/ mip
// - gutterRoughMap    : 256x64  RG8   = 0.0313 MB base / 0.0417 MB w/ mip
// - manholeColorMap   : 256x256 RGBA8 = 0.2500 MB base / 0.3333 MB w/ mip
// - manholeNormalMap  : 256x256 RGBA8 = 0.2500 MB base / 0.3333 MB w/ mip
// - manholeRoughMap   : 128x128 RG8   = 0.0313 MB base / 0.0417 MB w/ mip
// - tactileColorMap   : 256x256 RGBA8 = 0.2500 MB base / 0.3333 MB w/ mip
// - tactileNormalMap  : 256x256 RGBA8 = 0.2500 MB base / 0.3333 MB w/ mip
// - tactileRoughMap   : 128x128 RG8   = 0.0313 MB base / 0.0417 MB w/ mip
// 合計: 1.4688 MB base / 1.9583 MB w/ mipmaps（2.0 MB 上限以内・追加 DC 5・castShadow 0）
const ESTIMATED_VRAM_BASE_MB = 1.47;
const ESTIMATED_VRAM_MIP_MB = 1.96;

/**
 * PHASE 5-G4b: ベイク接地影（AOデカール）＆路面・歩道ディテール（L字側溝・マンホール・点字ブロック）。
 * - 純粋な視覚レイヤー（コライダー追加ゼロ・castShadow 追加ゼロ）。
 * - すべて InstancedMesh でバッチ化（合計 5 ドローコール <= 6、追加 VRAM 約 1.96MB <= 2MB）。
 * - polygonOffset + 厳密な高さ階層設計により遠近カメラ移動での Z ファイティングを完全防止。
 */
export function buildGroundDetails(
  scene: THREE.Scene,
  maxAnisotropy: number,
  options: GroundDetailsOptions = {},
): GroundDetailsHandle {
  const root = new THREE.Group();
  root.name = 'Phase5G4bGroundDetails';
  scene.add(root);

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const instancedMeshes: THREE.InstancedMesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // =========================================================================
  // 1. ベイク接地影（AOデカール）— Rounded-Rect (1 DC) + Radial (1 DC)
  // =========================================================================
  const aoRectTex = trackTex(createRoundedRectAoTexture(128));
  const aoRadialTex = trackTex(createRadialAoTexture(128));

  // MeshBasicMaterial を採用することで雨天・夕方の鏡面反射による「白浮き」を根絶
  const aoRectMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: aoRectTex,
      color: 0x0b0f17,
      transparent: true,
      opacity: AO_RECT_DAY_OPACITY,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const aoRadialMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: aoRadialTex,
      color: 0x0b0f17,
      transparent: true,
      opacity: AO_RADIAL_DAY_OPACITY,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const unitQuadGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  unitQuadGeo.rotateX(-Math.PI / 2);

  const rectAoList = collectRectAoEntries(options.propAoAnchors);
  const radialAoList = collectRadialAoEntries(options.propAoAnchors);

  const dynamicAoSlotById = new Map<string, number>();
  const dummy = new THREE.Object3D();

  const aoRectInst = new THREE.InstancedMesh(
    unitQuadGeo,
    aoRectMat,
    Math.max(1, rectAoList.length),
  );
  aoRectInst.name = 'Phase5G4b_AoRectDecals';
  aoRectInst.castShadow = false;
  aoRectInst.receiveShadow = false;
  aoRectInst.frustumCulled = false;
  aoRectInst.renderOrder = 1;

  for (let i = 0; i < rectAoList.length; i += 1) {
    const e = rectAoList[i];
    if (e.id) {
      dynamicAoSlotById.set(e.id, i);
    }
    dummy.position.set(e.x, e.y, e.z);
    dummy.rotation.set(0, e.yaw, 0);
    dummy.scale.set(e.w, 1, e.d);
    dummy.updateMatrix();
    aoRectInst.setMatrixAt(i, dummy.matrix);
  }
  aoRectInst.count = rectAoList.length;
  aoRectInst.instanceMatrix.needsUpdate = true;
  root.add(aoRectInst);
  instancedMeshes.push(aoRectInst);

  const aoRadialInst = new THREE.InstancedMesh(
    unitQuadGeo,
    aoRadialMat,
    Math.max(1, radialAoList.length),
  );
  aoRadialInst.name = 'Phase5G4b_AoRadialDecals';
  aoRadialInst.castShadow = false;
  aoRadialInst.receiveShadow = false;
  aoRadialInst.frustumCulled = false;
  aoRadialInst.renderOrder = 1;

  for (let i = 0; i < radialAoList.length; i += 1) {
    const e = radialAoList[i];
    dummy.position.set(e.x, e.y, e.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(e.diameter, 1, e.diameter);
    dummy.updateMatrix();
    aoRadialInst.setMatrixAt(i, dummy.matrix);
  }
  aoRadialInst.count = radialAoList.length;
  aoRadialInst.instanceMatrix.needsUpdate = true;
  root.add(aoRadialInst);
  instancedMeshes.push(aoRadialInst);

  // =========================================================================
  // 2. 車道⇔歩道境界の「L字側溝＋グレーチング帯」（1 DC）
  // =========================================================================
  const gutterMaps = createCurbGutterTextures(aniso);
  trackTex(gutterMaps.colorMap);
  trackTex(gutterMaps.roughnessMap);

  const gutterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gutterMaps.colorMap,
      normalMap: options.sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: gutterMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.14,
      envMapIntensity: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // ローカル X = 進行方向 6.0m, ローカル -Z = 縁石側 (canvas y=0), ローカル +Z = 車道側 (canvas y=127)
  const gutterGeo = trackGeo(
    new THREE.PlaneGeometry(GUTTER_MODULE_LEN_M, GUTTER_WIDTH_M),
  );
  gutterGeo.rotateX(-Math.PI / 2);

  const gutterTransforms = collectGutterModuleTransforms();
  const gutterInst = new THREE.InstancedMesh(
    gutterGeo,
    gutterMat,
    Math.max(1, gutterTransforms.length),
  );
  gutterInst.name = 'Phase5G4b_CurbGutters';
  gutterInst.castShadow = false;
  gutterInst.receiveShadow = true;
  gutterInst.frustumCulled = false;

  for (let i = 0; i < gutterTransforms.length; i += 1) {
    const g = gutterTransforms[i];
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.yaw, 0);
    dummy.scale.set(g.scaleLen, 1, 1);
    dummy.updateMatrix();
    gutterInst.setMatrixAt(i, dummy.matrix);
  }
  gutterInst.count = gutterTransforms.length;
  gutterInst.instanceMatrix.needsUpdate = true;
  root.add(gutterInst);
  instancedMeshes.push(gutterInst);

  // =========================================================================
  // 3. 路面の日本式マンホール配置（1 DC, 30箇所）
  // =========================================================================
  const manholeMaps = createJapaneseManholeTextures(aniso);
  trackTex(manholeMaps.colorMap);
  trackTex(manholeMaps.normalMap);
  trackTex(manholeMaps.roughnessMap);

  const manholeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: manholeMaps.colorMap,
      normalMap: manholeMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: manholeMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.50,
      envMapIntensity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // 円盤ジオメトリで不透明描画（透過オーバードローゼロ・鮮明な円形シルエット）
  const manholeGeo = trackGeo(new THREE.CircleGeometry(0.40, 20));
  manholeGeo.rotateX(-Math.PI / 2);

  const manholes = collectJapaneseManholes();
  const manholeInst = new THREE.InstancedMesh(
    manholeGeo,
    manholeMat,
    Math.max(1, manholes.length),
  );
  manholeInst.name = 'Phase5G4b_JapaneseManholes';
  manholeInst.castShadow = false;
  manholeInst.receiveShadow = true;
  manholeInst.frustumCulled = false;

  for (let i = 0; i < manholes.length; i += 1) {
    const m = manholes[i];
    const s = m.scale ?? 1.0;
    dummy.position.set(m.x, m.y, m.z);
    dummy.rotation.set(0, m.yaw, 0);
    dummy.scale.set(s, 1, s);
    dummy.updateMatrix();
    manholeInst.setMatrixAt(i, dummy.matrix);
  }
  manholeInst.count = manholes.length;
  manholeInst.instanceMatrix.needsUpdate = true;
  root.add(manholeInst);
  instancedMeshes.push(manholeInst);

  // =========================================================================
  // 4. 横断歩道前・駅前広場の黄色点字ブロック配置（1 DC, JIS点状＋線状アトラス）
  // =========================================================================
  const tactileMaps = createJapaneseTactileTextures(aniso);
  trackTex(tactileMaps.colorMap);
  trackTex(tactileMaps.normalMap);
  trackTex(tactileMaps.roughnessMap);

  const tactileMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tactileMaps.colorMap,
      normalMap: tactileMaps.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: tactileMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  // 1 InstancedMesh (1 DC) 内で左半分=点状ブロック(0.0) / 右半分=線状ブロック(0.5) を切り替える
  tactileMat.customProgramCacheKey = () => 'phase5_g4b_tactile_atlas_v1';
  tactileMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aTactileHalf;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv.x = vMapUv.x * 0.46 + 0.02 + aTactileHalf;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv.x = vNormalMapUv.x * 0.46 + 0.02 + aTactileHalf;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv.x = vRoughnessMapUv.x * 0.46 + 0.02 + aTactileHalf;
#endif`,
      );
  };
  tactileMat.needsUpdate = true;

  const tactileGeo = trackGeo(
    new THREE.PlaneGeometry(TACTILE_TILE_W, TACTILE_TILE_L),
  );
  tactileGeo.rotateX(-Math.PI / 2);

  const tactileTiles = collectTactileTiles();
  const modeArray = new Float32Array(Math.max(1, tactileTiles.length));
  for (let i = 0; i < tactileTiles.length; i += 1) {
    modeArray[i] = tactileTiles[i].modeHalf;
  }
  tactileGeo.setAttribute(
    'aTactileHalf',
    new THREE.InstancedBufferAttribute(modeArray, 1),
  );

  const tactileInst = new THREE.InstancedMesh(
    tactileGeo,
    tactileMat,
    Math.max(1, tactileTiles.length),
  );
  tactileInst.name = 'Phase5G4b_YellowTactilePaving';
  tactileInst.castShadow = false;
  tactileInst.receiveShadow = true;
  tactileInst.frustumCulled = false;

  for (let i = 0; i < tactileTiles.length; i += 1) {
    const t = tactileTiles[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tactileInst.setMatrixAt(i, dummy.matrix);
  }
  tactileInst.count = tactileTiles.length;
  tactileInst.instanceMatrix.needsUpdate = true;
  root.add(tactileInst);
  instancedMeshes.push(tactileInst);

  // =========================================================================
  // 動的更新・ライティング連動・統計・破棄
  // =========================================================================
  let lastNight = -1;
  let lastRain = -1;
  let isDisposed = false;

  const setLightingState = (nightFactor: number, rainAmount: number): void => {
    const nf = Math.max(0, Math.min(1, nightFactor));
    const rf = Math.max(0, Math.min(1, rainAmount));
    if (
      Math.abs(nf - lastNight) < 0.008 &&
      Math.abs(rf - lastRain) < 0.008
    ) {
      return;
    }
    lastNight = nf;
    lastRain = rf;

    // 昼(1.0) → 夕(約0.86) → 夜(0.56)、さらに雨天時は拡散光に合わせて 0.80 倍へ和らげる
    const timeMul = 1.0 - nf * 0.44;
    const weatherMul = 1.0 - rf * 0.20;
    const scale = timeMul * weatherMul;
    aoRectMat.opacity = AO_RECT_DAY_OPACITY * scale;
    aoRadialMat.opacity = AO_RADIAL_DAY_OPACITY * scale;
  };

  const updateDynamicAo = (footprint: PlacedAssetFootprint): void => {
    if (isDisposed) return;
    const slot = dynamicAoSlotById.get(footprint.instanceId);
    if (slot === undefined) return;

    const isBuilding = footprint.category === 'buildings';
    // 接地影ソフトペナンブラ分を周囲へ自然にはみ出させる
    const padX = isBuilding ? Math.min(2.2, Math.max(1.1, footprint.width * 0.16)) : 0.45;
    const padZ = isBuilding ? Math.min(2.2, Math.max(1.1, footprint.depth * 0.16)) : 0.45;
    const aoY =
      footprint.groundY >= 0.10
        ? footprint.groundY + 0.006
        : Math.max(0.006, footprint.groundY + 0.006);

    dummy.position.set(footprint.cx, aoY, footprint.cz);
    dummy.rotation.set(0, footprint.rotationY, 0);
    dummy.scale.set(footprint.width + padX, 1, footprint.depth + padZ);
    dummy.updateMatrix();
    aoRectInst.setMatrixAt(slot, dummy.matrix);
    aoRectInst.instanceMatrix.needsUpdate = true;
  };

  const updateParkFacilityAo = (footprint: ParkFacilityFootprint): void => {
    if (isDisposed) return;
    const slot = dynamicAoSlotById.get(footprint.id);
    if (slot === undefined) return;

    const padX = Math.min(1.05, Math.max(0.55, footprint.width * 0.14));
    const padZ = Math.min(1.05, Math.max(0.55, footprint.depth * 0.14));

    dummy.position.set(footprint.cx, PARK_LAWN_AO_Y, footprint.cz);
    dummy.rotation.set(0, footprint.rotationY, 0);
    dummy.scale.set(footprint.width + padX, 1, footprint.depth + padZ);
    dummy.updateMatrix();
    aoRectInst.setMatrixAt(slot, dummy.matrix);
    aoRectInst.instanceMatrix.needsUpdate = true;
  };

  setLightingState(0, 0);

  const wettableMaterials: readonly THREE.MeshStandardMaterial[] = [
    gutterMat,
    manholeMat,
    tactileMat,
  ];

  const stats: GroundDetailsStats = {
    aoRectCount: rectAoList.length,
    aoRadialCount: radialAoList.length,
    gutterCount: gutterTransforms.length,
    manholeCount: manholes.length,
    tactileCount: tactileTiles.length,
    totalDrawCalls: 5,
    castShadowCount: 0,
    estimatedVramBaseMB: ESTIMATED_VRAM_BASE_MB,
    estimatedVramWithMipmapsMB: ESTIMATED_VRAM_MIP_MB,
  };

  return {
    group: root,
    updateDynamicAo,
    updateParkFacilityAo,
    setLightingState,
    getWettableMaterials: () => wettableMaterials,
    getStats: () => stats,
    dispose: () => {
      if (isDisposed) return;
      isDisposed = true;
      scene.remove(root);
      for (const inst of instancedMeshes) {
        inst.dispose();
      }
      instancedMeshes.length = 0;
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
      dynamicAoSlotById.clear();
    },
  };
}

// ===========================================================================
// 配置座標収集（単一ソース・既存構造物/路面と完全整合）
// ===========================================================================

function collectRectAoEntries(
  propAnchors?: PropAoAnchorSpecs,
): RectAoEntry[] {
  const out: RectAoEntry[] = [];

  // 1-A. 既存市街地＋拡張外周の建物 GLB 群 (20棟) + ペア自販機 GLB (3基)
  //      初期は placeholderFootprint で配置し、GLB ロード完了時に updateDynamicAo で実測コアへ精密同期
  for (const p of JAPANESE_CITY_PLACEMENTS) {
    if (p.category !== 'buildings' && p.category !== 'props') continue;
    const fp = p.placeholderFootprint;
    if (!fp) continue;
    const groundY = p.groundSurfaceY ?? 0.0;
    const aoY = groundY >= 0.10 ? groundY + 0.006 : Math.max(0.006, groundY + 0.006);
    const pad = p.category === 'buildings' ? 1.4 : 0.45;
    out.push({
      id: p.instanceId,
      x: p.x,
      y: aoY,
      z: p.z,
      w: fp.width + pad,
      d: fp.depth + pad,
      yaw: p.rotationY,
    });
  }

  // 1-B. 共有 GLB 自販機 10基（japaneseProps.ts、cityLayout 3基と合わせて計 13基）
  if (propAnchors) {
    for (const vm of propAnchors.vendingMachines) {
      const aoY = vm.baseY >= 0.10 ? INNER_SW_AO_Y : PLAZA_AO_Y;
      out.push({
        id: vm.id,
        x: vm.x,
        y: aoY,
        z: vm.z,
        w: 1.46,
        d: 1.24,
        yaw: vm.yaw,
      });
    }
  }

  // 1-C. 公園・駅前広場ベンチ 14脚（expandedWorld.ts）
  const parkCx =
    (CITY_METRICS.parkBounds.minX + CITY_METRICS.parkBounds.maxX) * 0.5;
  const parkCz =
    (CITY_METRICS.parkBounds.minZ + CITY_METRICS.parkBounds.maxZ) * 0.5;
  for (const b of EXPANDED_BENCH_PLACEMENTS) {
    let aoY = PLAZA_AO_Y;
    if (b.id.startsWith('bench_park_')) {
      const distCenter = Math.hypot(b.x - parkCx, b.z - parkCz);
      // 中央円形広場 (r=8.6, Y=0.017) 上の4脚と芝生 (Y=0.007) 上の6脚を厳密分離
      aoY = distCenter < 8.4 ? PARK_PLAZA_AO_Y : PARK_LAWN_AO_Y;
    }
    out.push({
      x: b.x,
      y: aoY,
      z: b.z,
      w: 2.32,
      d: 1.12,
      yaw: b.yaw,
    });
  }

  // 1-D. さくら中央公園の空間再統合遊具4ユニット＋東屋2基（PHASE 5-F3c-1、芝生 Y=0.007 -> AO Y=0.013）
  //      初期は PARK_FACILITY_PLACEMENTS の目安実寸で配置し、GLBロード後に updateParkFacilityAo で精密同期
  for (const pf of PARK_FACILITY_PLACEMENTS) {
    const padX = Math.min(1.05, Math.max(0.55, pf.initialWidth * 0.14));
    const padZ = Math.min(1.05, Math.max(0.55, pf.initialDepth * 0.14));
    out.push({
      id: pf.id,
      x: pf.x,
      y: PARK_LAWN_AO_Y,
      z: pf.z,
      w: pf.initialWidth + padX,
      d: pf.initialDepth + padZ,
      yaw: pf.yaw,
    });
  }

  // 1-E. 中央駅エントランスコンコース＆東側バスシェルター 2基（駅前広場タイル Y=0.002 -> AO Y=0.008）
  const rotCz = CITY_METRICS.rotaryCenter.z; // 104
  out.push(
    { x: -35.7, y: PLAZA_AO_Y, z: rotCz, w: 6.8, d: 24.0, yaw: 0 },
    { x: 26.5, y: PLAZA_AO_Y, z: 95.5, w: 3.1, d: 6.0, yaw: 0 },
    { x: 26.5, y: PLAZA_AO_Y, z: 112.5, w: 3.1, d: 6.0, yaw: 0 },
  );

  return out;
}

function collectRadialAoEntries(
  propAnchors?: PropAoAnchorSpecs,
): RadialAoEntry[] {
  const out: RadialAoEntry[] = [];

  // 1. 街灯 34基（内側歩道 14基 + 外周ループ 20基）
  for (const sl of STREET_LIGHT_PLACEMENTS) {
    out.push({
      x: sl.x,
      y: sl.baseY >= 0.10 ? INNER_SW_AO_Y : PLAZA_AO_Y,
      z: sl.z,
      diameter: 1.08,
    });
  }

  // 2. 中央交差点 信号機支柱 4基（trafficLights.ts: (±6.7, ±6.7), 内側歩道 Y=0.12）
  const signalCorners: ReadonlyArray<[number, number]> = [
    [6.7, 6.7],
    [-6.7, -6.7],
    [6.7, -6.7],
    [-6.7, 6.7],
  ];
  for (const [sx, sz] of signalCorners) {
    out.push({
      x: sx,
      y: INNER_SW_AO_Y,
      z: sz,
      diameter: 1.32,
    });
  }

  // 3. 道路標識 32基（止まれ・速度40/60・横断歩道 16基 + カーブシェブロン 16基）＆店舗看板ポール 14本
  if (propAnchors) {
    for (const rs of propAnchors.roadSigns) {
      out.push({
        x: rs.x,
        y: rs.baseY >= 0.10 ? INNER_SW_AO_Y : PLAZA_AO_Y,
        z: rs.z,
        diameter: 0.78,
      });
    }
    for (const sp of propAnchors.signPoles) {
      out.push({
        x: sp.x,
        y: sp.baseY >= 0.10 ? INNER_SW_AO_Y : PLAZA_AO_Y,
        z: sp.z,
        diameter: sp.radius * 2.0,
      });
    }
  }

  // 4. 公園・駅前広場の夜間グローブ灯 14基
  for (const lamp of EXPANDED_LAMP_PLACEMENTS) {
    out.push({
      x: lamp.x,
      y: lamp.surfaceY + 0.006,
      z: lamp.z,
      diameter: 0.96,
    });
  }

  // 5. G2 大型ダブル街灯 4基（g2GlbEnhancements.ts）
  const g2DoubleLamps: ReadonlyArray<[number, number]> = [
    [-31, 83.2],
    [31, 83.2],
    [-119.5, -56.5],
    [119.5, -14.5],
  ];
  for (const [lx, lz] of g2DoubleLamps) {
    out.push({ x: lx, y: PLAZA_AO_Y, z: lz, diameter: 1.68 });
  }

  // 6. 中央駅キャノピー前方鋼管支柱 5本（expandedWorld.ts）
  const rotCz = CITY_METRICS.rotaryCenter.z;
  for (const zOff of [-10.2, -5.1, 0, 5.1, 10.2]) {
    out.push({
      x: -28.7,
      y: PLAZA_AO_Y,
      z: rotCz + zOff,
      diameter: 1.18,
    });
  }

  // 7. さくら中央公園 多段石造噴水ベース接地影（中央円形広場 Y=0.017 -> AO Y=0.022）
  const parkCx =
    (CITY_METRICS.parkBounds.minX + CITY_METRICS.parkBounds.maxX) * 0.5;
  const parkCz =
    (CITY_METRICS.parkBounds.minZ + CITY_METRICS.parkBounds.maxZ) * 0.5;
  out.push({
    x: parkCx,
    y: 0.022,
    z: parkCz,
    diameter: 6.9,
  });

  return out;
}

/**
 * 車道⇔歩道境界の L 字側溝＋グレーチング帯モジュール配置。
 * 横断歩道・交差点隅切り・東西接続道路・公園入口・ガソリンスタンド出入口を厳密除外する。
 */
function collectGutterModuleTransforms(): Array<{
  x: number;
  y: number;
  z: number;
  yaw: number;
  scaleLen: number;
}> {
  const roadHalf = CITY_METRICS.roadHalfWidth; // 6.0
  const ringSpan = CITY_METRICS.outerRingHalfSpan; // 134
  const ringHalfW = CITY_METRICS.outerRingHalfWidth; // 8.0
  const straightHalf = ringSpan - CITY_METRICS.outerRingCornerRadius; // 92
  const ringInEdge = ringSpan - ringHalfW; // 126
  const ringOutEdge = ringSpan + ringHalfW; // 142

  const runs: GutterRunSpec[] = [
    // --- A. 内側 4 街区の歩道縁石直下（±11.2m .. ±79.8m、中央横断歩道 ±6.8..±10.0m と完全非干渉）---
    // 北通り（Z ∈ [-79.8, -11.2]）
    { curbCoord: -roadHalf, start: -79.8, end: -11.2, axis: 'z', roadDir: 1, y: INNER_GUTTER_Y },
    { curbCoord: roadHalf, start: -79.8, end: -11.2, axis: 'z', roadDir: -1, y: INNER_GUTTER_Y },
    // 南通り（Z ∈ [11.2, 79.8]）
    { curbCoord: -roadHalf, start: 11.2, end: 79.8, axis: 'z', roadDir: 1, y: INNER_GUTTER_Y },
    { curbCoord: roadHalf, start: 11.2, end: 79.8, axis: 'z', roadDir: -1, y: INNER_GUTTER_Y },
    // 西通り（X ∈ [-79.8, -11.2]）
    { curbCoord: -roadHalf, start: -79.8, end: -11.2, axis: 'x', roadDir: 1, y: INNER_GUTTER_Y },
    { curbCoord: roadHalf, start: -79.8, end: -11.2, axis: 'x', roadDir: -1, y: INNER_GUTTER_Y },
    // 東通り（X ∈ [11.2, 79.8]）
    { curbCoord: -roadHalf, start: 11.2, end: 79.8, axis: 'x', roadDir: 1, y: INNER_GUTTER_Y },
    { curbCoord: roadHalf, start: 11.2, end: 79.8, axis: 'x', roadDir: -1, y: INNER_GUTTER_Y },

    // --- B. 拡張幹線道路（北・西・東アーム 80.2..120.8m、T字横断歩道 ±122.2..±125.0m 手前まで）---
    // 北延長：西側連続、東側は公園西口（Z ∈ [-106.5, -97.5]）を開放
    { curbCoord: -roadHalf, start: -120.8, end: -80.2, axis: 'z', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: roadHalf, start: -120.8, end: -106.5, axis: 'z', roadDir: -1, y: EXPANDED_GUTTER_Y },
    { curbCoord: roadHalf, start: -97.5, end: -80.2, axis: 'z', roadDir: -1, y: EXPANDED_GUTTER_Y },
    // 西延長
    { curbCoord: -roadHalf, start: -120.8, end: -80.2, axis: 'x', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: roadHalf, start: -120.8, end: -80.2, axis: 'x', roadDir: -1, y: EXPANDED_GUTTER_Y },
    // 東延長
    { curbCoord: -roadHalf, start: 80.2, end: 120.8, axis: 'x', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: roadHalf, start: 80.2, end: 120.8, axis: 'x', roadDir: -1, y: EXPANDED_GUTTER_Y },

    // --- C. 外周道路ループ直線区間（4方向T字開口 ±15m・東西接続道路開口 ±15m・公園北口・GS出入口を除外）---
    // 北直線（外側 z=-142、内側 z=-126）
    { curbCoord: -ringOutEdge, start: -straightHalf, end: straightHalf, axis: 'x', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: -ringInEdge, start: -straightHalf, end: -15.0, axis: 'x', roadDir: -1, y: EXPANDED_GUTTER_Y },
    { curbCoord: -ringInEdge, start: 15.0, end: 49.0, axis: 'x', roadDir: -1, y: EXPANDED_GUTTER_Y },
    { curbCoord: -ringInEdge, start: 61.0, end: straightHalf, axis: 'x', roadDir: -1, y: EXPANDED_GUTTER_Y },
    // 南直線（内側 z=+126、外側 z=+142）
    { curbCoord: ringInEdge, start: -straightHalf, end: -15.0, axis: 'x', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: ringInEdge, start: 15.0, end: straightHalf, axis: 'x', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: ringOutEdge, start: -straightHalf, end: straightHalf, axis: 'x', roadDir: -1, y: EXPANDED_GUTTER_Y },
    // 西直線（外側 x=-142 は西新都心接続部 [-15, +15] を開放、内側 x=-126 は GS 出入口 [-88, -64] と T 字 [-15, +15] を開放）
    { curbCoord: -ringOutEdge, start: -straightHalf, end: -15.0, axis: 'z', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: -ringOutEdge, start: 15.0, end: straightHalf, axis: 'z', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: -ringInEdge, start: -straightHalf, end: -88.0, axis: 'z', roadDir: -1, y: EXPANDED_GUTTER_Y },
    { curbCoord: -ringInEdge, start: -64.0, end: -15.0, axis: 'z', roadDir: -1, y: EXPANDED_GUTTER_Y },
    { curbCoord: -ringInEdge, start: 15.0, end: straightHalf, axis: 'z', roadDir: -1, y: EXPANDED_GUTTER_Y },
    // 東直線（外側 x=+142 は東商店街接続部 [-15, +15] を開放、内側 x=+126 は T 字 [-15, +15] を開放）
    { curbCoord: ringInEdge, start: -straightHalf, end: -15.0, axis: 'z', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: ringInEdge, start: 15.0, end: straightHalf, axis: 'z', roadDir: 1, y: EXPANDED_GUTTER_Y },
    { curbCoord: ringOutEdge, start: -straightHalf, end: -15.0, axis: 'z', roadDir: -1, y: EXPANDED_GUTTER_Y },
    { curbCoord: ringOutEdge, start: 15.0, end: straightHalf, axis: 'z', roadDir: -1, y: EXPANDED_GUTTER_Y },
  ];

  const out: Array<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    scaleLen: number;
  }> = [];

  const halfW = GUTTER_WIDTH_M * 0.5;

  for (const run of runs) {
    const totalLen = run.end - run.start;
    if (totalLen < 1.0) continue;
    const count = Math.max(1, Math.round(totalLen / GUTTER_MODULE_LEN_M));
    const step = totalLen / count;
    const scaleLen = step / GUTTER_MODULE_LEN_M;
    const crossCenter = run.curbCoord + run.roadDir * halfW;

    // 回転規約: ローカル -Z = 縁石側 (canvas y=0), ローカル +Z = 車道側 (canvas y=127)
    let yaw = 0;
    if (run.axis === 'x') {
      yaw = run.roadDir > 0 ? 0 : Math.PI;
    } else {
      yaw = run.roadDir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }

    for (let i = 0; i < count; i += 1) {
      const alongCenter = run.start + (i + 0.5) * step;
      out.push({
        x: run.axis === 'x' ? alongCenter : crossCenter,
        y: run.y,
        z: run.axis === 'x' ? crossCenter : alongCenter,
        yaw,
        scaleLen,
      });
    }
  }

  return out;
}

/**
 * 市街地車道・拡張幹線・外周道路・駅前ロータリーの日本式マンホール 30 箇所。
 * 横断歩道・中央線・駐車車両位置と干渉しない車線中央〜路肩寄りに自然配置する。
 */
function collectJapaneseManholes(): ManholeEntry[] {
  const rotC = CITY_METRICS.rotaryCenter; // (0, 104)
  const rotAngles: ReadonlyArray<number> = [
    Math.PI * 0.18,
    Math.PI * 0.72,
    Math.PI * 1.22,
    Math.PI * 1.78,
  ];
  const rotaryManholes: ManholeEntry[] = rotAngles.map((a, idx) => {
    // ロータリー破線 (r=15.5) を避けて内側車線寄り r=13.2 / 外側車線寄り r=18.0 へ交互配置
    const r = idx % 2 === 0 ? 13.2 : 18.0;
    return {
      x: rotC.x + Math.cos(a) * r,
      y: ROTARY_MANHOLE_Y,
      z: rotC.z + Math.sin(a) * r,
      yaw: -a + 0.4,
      scale: 0.98,
    };
  });

  return [
    // --- 内側市街地 幹線車道 (12箇所, Y = 0.007) ---
    // 中央交差点付近（十字路内・横断歩道から離隔）
    { x: -2.4, y: INNER_MANHOLE_Y, z: -2.6, yaw: 0.25 },
    { x: 2.6, y: INNER_MANHOLE_Y, z: 2.4, yaw: 1.75 },
    // 北通り（Z < -12、駐車車両 ±4.35m を避けて走行車線寄り）
    { x: -1.9, y: INNER_MANHOLE_Y, z: -28.0, yaw: 0.8 },
    { x: 2.1, y: INNER_MANHOLE_Y, z: -52.0, yaw: 2.1 },
    { x: -2.2, y: INNER_MANHOLE_Y, z: -72.0, yaw: 0.45 },
    // 南通り（Z > +12）
    { x: -2.1, y: INNER_MANHOLE_Y, z: 26.0, yaw: 1.1 },
    { x: 2.0, y: INNER_MANHOLE_Y, z: 48.0, yaw: 2.6 },
    { x: -1.8, y: INNER_MANHOLE_Y, z: 70.0, yaw: 0.15 },
    // 西通り（X < -12）
    { x: -28.0, y: INNER_MANHOLE_Y, z: -2.1, yaw: 0.5 },
    { x: -58.0, y: INNER_MANHOLE_Y, z: 2.2, yaw: 1.9 },
    // 東通り（X > +12）
    { x: 30.0, y: INNER_MANHOLE_Y, z: -2.0, yaw: 2.8 },
    { x: 60.0, y: INNER_MANHOLE_Y, z: 2.1, yaw: 0.9 },

    // --- 拡張幹線道路 N/W/E アーム (6箇所, Y = 0.013) ---
    { x: -2.2, y: EXPANDED_MANHOLE_Y, z: -96.0, yaw: 0.35 },
    { x: 2.1, y: EXPANDED_MANHOLE_Y, z: -114.0, yaw: 1.45 },
    { x: -94.0, y: EXPANDED_MANHOLE_Y, z: 2.0, yaw: 2.2 },
    { x: -112.0, y: EXPANDED_MANHOLE_Y, z: -2.2, yaw: 0.7 },
    { x: 96.0, y: EXPANDED_MANHOLE_Y, z: -2.1, yaw: 1.65 },
    { x: 114.0, y: EXPANDED_MANHOLE_Y, z: 2.0, yaw: 2.95 },

    // --- 外周道路ループ (8箇所, Y = 0.013, 車線中央 ±2.1m / ±6.0m で破線 ±4.0m を回避) ---
    { x: -56.0, y: EXPANDED_MANHOLE_Y, z: -131.8, yaw: 0.4 },
    { x: 42.0, y: EXPANDED_MANHOLE_Y, z: -136.2, yaw: 1.85 },
    { x: -48.0, y: EXPANDED_MANHOLE_Y, z: 136.1, yaw: 2.4 },
    { x: 54.0, y: EXPANDED_MANHOLE_Y, z: 131.9, yaw: 0.95 },
    { x: -131.9, y: EXPANDED_MANHOLE_Y, z: -48.0, yaw: 1.3 },
    { x: -136.2, y: EXPANDED_MANHOLE_Y, z: 46.0, yaw: 2.7 },
    { x: 136.1, y: EXPANDED_MANHOLE_Y, z: -44.0, yaw: 0.6 },
    { x: 131.8, y: EXPANDED_MANHOLE_Y, z: 52.0, yaw: 2.05 },

    // --- 駅前ロータリー環状車道 (4箇所, Y = 0.016) ---
    ...rotaryManholes,
  ];
}

/**
 * 主要横断歩道の手前歩道端（点状警告ブロック）および
 * 中央駅エントランス〜北広場プロムナード〜東側バス停導線（線状誘導＋分岐点状ブロック）。
 */
function collectTactileTiles(): TactileTileEntry[] {
  const out: TactileTileEntry[] = [];

  /**
   * 横断歩道端へ 0.30m×0.60m の点状警告ブロック列を並べる。
   * - axis = 'z': 横断歩道幅が Z 方向（南北に並ぶ、xFixed 固定、yaw = 0）
   * - axis = 'x': 横断歩道幅が X 方向（東西に並ぶ、zFixed 固定、yaw = Math.PI/2）
   */
  const addDotStrip = (
    axis: 'x' | 'z',
    fixedCoord: number,
    centerAlong: number,
    tileCount: number,
    y: number,
  ): void => {
    const totalLen = tileCount * TACTILE_TILE_L;
    const start = centerAlong - totalLen * 0.5;
    const yaw = axis === 'z' ? 0 : Math.PI / 2;
    for (let i = 0; i < tileCount; i += 1) {
      const along = start + (i + 0.5) * TACTILE_TILE_L;
      out.push({
        x: axis === 'z' ? fixedCoord : along,
        y,
        z: axis === 'z' ? along : fixedCoord,
        yaw,
        modeHalf: 0.0,
      });
    }
  };

  /**
   * 直線導線へ 0.30m×0.60m の線状誘導ブロック列を並べる。
   * - axis = 'z': Z 方向へ直進（誘導バーが Z 軸向き、yaw = 0）
   * - axis = 'x': X 方向へ直進（誘導バーが X 軸向き、yaw = Math.PI/2）
   */
  const addLineRun = (
    axis: 'x' | 'z',
    fixedCoord: number,
    from: number,
    to: number,
    y: number,
  ): void => {
    const minV = Math.min(from, to);
    const maxV = Math.max(from, to);
    const len = maxV - minV;
    if (len < 0.35) return;
    const count = Math.max(1, Math.round(len / TACTILE_TILE_L));
    const step = len / count;
    const yaw = axis === 'z' ? 0 : Math.PI / 2;
    for (let i = 0; i < count; i += 1) {
      const along = minV + (i + 0.5) * step;
      out.push({
        x: axis === 'z' ? fixedCoord : along,
        y,
        z: axis === 'z' ? along : fixedCoord,
        yaw,
        modeHalf: 0.5,
      });
    }
  };

  // -------------------------------------------------------------------------
  // A. 中央交差点 4方向横断歩道の手前歩道端（8箇所, Y = 0.126, 信号支柱 (±6.7,±6.7) から 0.5m 離隔）
  // -------------------------------------------------------------------------
  // 北横断歩道 (z=-8.4) 両側歩道端 x=±6.55
  addDotStrip('z', -6.55, -8.4, 4, INNER_TACTILE_Y);
  addDotStrip('z', 6.55, -8.4, 4, INNER_TACTILE_Y);
  // 南横断歩道 (z=+8.4) 両側歩道端 x=±6.55
  addDotStrip('z', -6.55, 8.4, 4, INNER_TACTILE_Y);
  addDotStrip('z', 6.55, 8.4, 4, INNER_TACTILE_Y);
  // 西横断歩道 (x=-8.4) 両側歩道端 z=±6.55
  addDotStrip('x', -6.55, -8.4, 4, INNER_TACTILE_Y);
  addDotStrip('x', 6.55, -8.4, 4, INNER_TACTILE_Y);
  // 東横断歩道 (x=+8.4) 両側歩道端 z=±6.55
  addDotStrip('x', -6.55, 8.4, 4, INNER_TACTILE_Y);
  addDotStrip('x', 6.55, 8.4, 4, INNER_TACTILE_Y);

  // 中央交差点4隅の短い誘導リードイン（横断歩道警告ブロック ±6.70 から角合流点 ±8.25/±8.10 へ隙間・重なりゼロで接続）
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      // 東西歩道端から奥へ
      addLineRun('x', sz * 8.4, sx * 6.70, sx * 8.25, INNER_TACTILE_Y);
      // 南北歩道端から奥へ
      addLineRun('z', sx * 8.4, sz * 6.70, sz * 8.10, INNER_TACTILE_Y);
      // コーナー合流点の点状ジャンクション (0.30m × 0.60m)
      out.push({
        x: sx * 8.4,
        y: INNER_TACTILE_Y,
        z: sz * 8.4,
        yaw: 0,
        modeHalf: 0.0,
      });
    }
  }

  // -------------------------------------------------------------------------
  // B. 外周 T 字路・ロータリー北入口・東西接続横断歩道の手前歩道端（Y = 0.010）
  // -------------------------------------------------------------------------
  // 北 T 字路横断歩道 (z=-123.6)
  addDotStrip('z', -6.55, -123.6, 4, OUTER_TACTILE_Y);
  addDotStrip('z', 6.55, -123.6, 4, OUTER_TACTILE_Y);
  // 南 T 字路横断歩道 (z=+123.8)
  addDotStrip('z', -6.55, 123.8, 4, OUTER_TACTILE_Y);
  addDotStrip('z', 6.55, 123.8, 4, OUTER_TACTILE_Y);
  // 西 T 字路横断歩道 (x=-123.6)
  addDotStrip('x', -6.55, -123.6, 4, OUTER_TACTILE_Y);
  addDotStrip('x', 6.55, -123.6, 4, OUTER_TACTILE_Y);
  // 東 T 字路横断歩道 (x=+123.6)
  addDotStrip('x', -6.55, 123.6, 4, OUTER_TACTILE_Y);
  addDotStrip('x', 6.55, 123.6, 4, OUTER_TACTILE_Y);
  // ロータリー北入口横断歩道 (z=82.4)
  addDotStrip('z', -6.55, 82.4, 4, OUTER_TACTILE_Y);
  addDotStrip('z', 6.55, 82.4, 4, OUTER_TACTILE_Y);
  // 西新都心接続横断歩道 (x=-144.4, 平坦部のみ)
  addDotStrip('x', -6.55, -144.4, 4, OUTER_TACTILE_Y);
  addDotStrip('x', 6.55, -144.4, 4, OUTER_TACTILE_Y);
  // 東日本商店街接続横断歩道 (x=+144.4)
  addDotStrip('x', -6.55, 144.4, 4, OUTER_TACTILE_Y);
  addDotStrip('x', 6.55, 144.4, 4, OUTER_TACTILE_Y);

  // -------------------------------------------------------------------------
  // C. 中央駅エントランス 〜 北側広場プロムナード 〜 東側バス停 導線（Y = 0.010）
  //    支柱(-28.7, 104±5.1)・ベンチ(-27.2, 97.5/110.5)・自転車(-25.8, 100.6)・
  //    広場灯(±23.5, 91/117)・ロータリーボラード(r=21.4)と完全非干渉
  // -------------------------------------------------------------------------
  // 1) 中央駅コンコース開口 (z=106.5, 支柱間) の警告パッド & 西プロムナードへの誘導線
  addDotStrip('z', -31.2, 106.5, 3, OUTER_TACTILE_Y);
  addLineRun('x', 106.5, -31.05, -24.75, OUTER_TACTILE_Y);
  // 曲がり角の点状ジャンクション (-24.6, 106.5, z∈[106.2,106.8])
  out.push({ x: -24.6, y: OUTER_TACTILE_Y, z: 106.5, yaw: 0, modeHalf: 0.0 });

  // 2) 西プロムナードを北上 (x=-24.6, z=82.4 .. 106.2)
  addLineRun('z', -24.6, 82.4, 106.2, OUTER_TACTILE_Y);
  // 北西角の点状ジャンクション (-24.6, 82.1, z∈[81.8,82.4])
  out.push({ x: -24.6, y: OUTER_TACTILE_Y, z: 82.1, yaw: 0, modeHalf: 0.0 });

  // 3) 北側広場プロムナードを横断歩道警告パッド (±6.70) へ東西接続 (z=82.1)
  addLineRun('x', 82.1, -24.45, -6.70, OUTER_TACTILE_Y);
  addLineRun('x', 82.1, 6.70, 24.45, OUTER_TACTILE_Y);
  // 北東角の点状ジャンクション (+24.6, 82.1, z∈[81.8,82.4])
  out.push({ x: 24.6, y: OUTER_TACTILE_Y, z: 82.1, yaw: 0, modeHalf: 0.0 });

  // 4) 東側バス停プロムナードを南下 (x=+24.6) 〜 北・南バスシェルター乗降警告ブロック
  addLineRun('z', 24.6, 82.4, 93.7, OUTER_TACTILE_Y);
  // 北バスシェルター (26.5, 95.5, z∈[93.7,97.3]) 乗降口 点状ブロック
  addDotStrip('z', 24.6, 95.5, 6, OUTER_TACTILE_Y);
  addLineRun('z', 24.6, 97.3, 110.7, OUTER_TACTILE_Y);
  // 南バスシェルター (26.5, 112.5, z∈[110.7,114.3]) 乗降口 点状ブロック
  addDotStrip('z', 24.6, 112.5, 6, OUTER_TACTILE_Y);

  return out;
}

// ===========================================================================
// 手続き型テクスチャ生成（すべて 128px〜512px、合計 <= 2.0MB w/ mipmaps）
// ===========================================================================

function createCompactRgRoughnessTexture(
  roughnessField: Float32Array,
  width: number,
  height: number,
  anisotropy: number,
  wrapMode: THREE.Wrapping,
): THREE.DataTexture {
  const total = width * height;
  const data = new Uint8Array(total * 2);
  for (let i = 0; i < total; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(roughnessField[i] * 255)));
    const o = i * 2;
    data[o] = v;
    data[o + 1] = v;
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGFormat);
  tex.wrapS = wrapMode;
  tex.wrapT = wrapMode;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** 128px 角丸矩形ソフト接地影 (AO) テクスチャ（RGB=255固定・αのみで減衰し縁のにじみ防止） */
function createRoundedRectAoTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const halfCore = 0.30;
    const cornerR = 0.08;
    const falloff = 0.16;

    for (let y = 0; y < size; y += 1) {
      const py = (y + 0.5) / size - 0.5;
      for (let x = 0; x < size; x += 1) {
        const px = (x + 0.5) / size - 0.5;

        // 角丸矩形の SDF
        const qx = Math.abs(px) - (halfCore - cornerR);
        const qy = Math.abs(py) - (halfCore - cornerR);
        const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
        const inside = Math.min(Math.max(qx, qy), 0);
        const sdf = outside + inside - cornerR;

        let alpha = 0;
        if (sdf <= 0) {
          // 建物・什器直下コア（外周に向かってわずかにソフト化）
          const edgeT = Math.min(1, -sdf / 0.10);
          alpha = 0.78 + 0.22 * edgeT;
        } else if (sdf < falloff) {
          // 2段ソフトペナンブラ（クワッド外縁 4% は厳密に 0.0）
          const t = 1 - sdf / falloff;
          const smooth = t * t * (3 - 2 * t);
          alpha = 0.78 * Math.pow(smooth, 1.35);
        }

        const idx = (y * size + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 128px 放射ソフト接地影 (AO) テクスチャ（支柱・標識・噴水ベース用） */
function createRadialAoTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y += 1) {
      const py = (y + 0.5) / size - 0.5;
      for (let x = 0; x < size; x += 1) {
        const px = (x + 0.5) / size - 0.5;
        const r = Math.hypot(px, py) / 0.48;

        let alpha = 0;
        if (r < 1.0) {
          // 支柱根元の締まった影 + 滑らかなガウス調減衰
          const core = Math.exp(-r * r * 5.2) * 0.55;
          const penumbra = Math.pow(1 - r, 1.85) * 0.52;
          alpha = Math.min(1.0, core + penumbra);
        }

        const idx = (y * size + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 512x128 共有 L 字側溝＋定期金属グレーチング＋縁石際薄暗がり帯テクスチャ
 * （+ 256x64 RG8 粗さマップでコンクリート部マット/金属グレーチング半光沢を両立）。
 */
function createCurbGutterTextures(anisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.DataTexture;
} {
  const width = 512;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const rW = 256;
  const rH = 64;
  const roughField = new Float32Array(rW * rH);

  // グレーチング配置領域（6.0m 中の 1 箇所 ≈ 0.68m 幅、縁石寄り〜水路中央）
  const grateX0 = 224;
  const grateX1 = 286;
  const grateY0 = 10;
  const grateY1 = 94;

  if (ctx) {
    const img = ctx.createImageData(width, height);
    const data = img.data;

    for (let y = 0; y < height; y += 1) {
      // y=0: 縁石壁側 (-Z), y=127: 車道アスファルト側 (+Z)
      const v = y / (height - 1);
      for (let x = 0; x < width; x += 1) {
        const u = x / width;

        // 6m を 6 枚の 1m プレキャスト L 字ブロックへ分割
        const blockIdx = Math.floor(u * 6);
        const blockFrac = u * 6 - blockIdx;
        const blockTone = ((blockIdx * 37) % 5 - 2) * 2.4;

        const nMacro = samplePeriodicNoise(u, v, 6, 2, 3109);
        const nGrain = samplePeriodicNoise(u, v, 48, 12, 3137);
        const nFine = samplePeriodicNoise(u, v, 128, 32, 3169);

        // 1m ごとの縦目地
        const dJoint = Math.min(blockFrac, 1 - blockFrac) * (width / 6);
        let jointMul = 1.0;
        if (dJoint < 1.8) {
          jointMul = 0.56 + (dJoint / 1.8) * 0.20;
        } else if (dJoint < 4.0) {
          jointMul = 1.03 - ((dJoint - 1.8) / 2.2) * 0.03;
        }

        // 縁石際の薄い接地暗がり＆雨水筋 (y ∈ [0, 32])
        const curbAo = v < 0.24 ? 1.0 - Math.pow(1 - v / 0.24, 1.7) * 0.34 : 1.0;
        // 水路のわずかな排水跡ライン (v ≈ 0.28)
        const flowDist = Math.abs(v - 0.28);
        const flowTint = flowDist < 0.11 ? (1 - flowDist / 0.11) * 14 : 0;

        // ベースコンクリート色（縁石と馴染む明灰〜中灰コンクリート）
        let base =
          152 +
          blockTone +
          (nMacro - 0.5) * 16 +
          (nGrain - 0.5) * 18 +
          (nFine - 0.5) * 12 -
          flowTint;
        let r = base * curbAo * jointMul;
        let g = (base + 2) * curbAo * jointMul;
        let b = (base + 5) * curbAo * jointMul;

        // 車道端のアスファルト接合タール目地（y ∈ [115, 127] で暗灰アスファルトへ馴染ませる）
        if (y >= 114) {
          const t = (y - 114) / 13;
          const tarBlend = t * t * (3 - 2 * t);
          const aspBase = 58 + (nFine - 0.5) * 16;
          r = r * (1 - tarBlend) + aspBase * tarBlend;
          g = g * (1 - tarBlend) + (aspBase + 2) * tarBlend;
          b = b * (1 - tarBlend) + (aspBase + 5) * tarBlend;
        }

        // グレーチング周辺のわずかな湿り汚れハロー
        if (
          x >= grateX0 - 6 &&
          x <= grateX1 + 6 &&
          y >= grateY0 - 4 &&
          y <= grateY1 + 5
        ) {
          const inGrate =
            x >= grateX0 && x <= grateX1 && y >= grateY0 && y <= grateY1;
          if (!inGrate) {
            r *= 0.84;
            g *= 0.84;
            b *= 0.85;
          } else {
            const bx = x - grateX0;
            const by = y - grateY0;
            const gw = grateX1 - grateX0;
            const gh = grateY1 - grateY0;
            const isFrame = bx < 4 || bx > gw - 4 || by < 4 || by > gh - 4;
            const isCrossBar = by % 16 < 3;
            const isBearingBar = bx % 6 < 2;

            if (isFrame) {
              const fVal = 66 + (nFine - 0.5) * 14;
              r = fVal;
              g = fVal + 3;
              b = fVal + 7;
            } else if (isBearingBar || isCrossBar) {
              // 亜鉛メッキ鋼の細目スリットバー
              const steel = 126 + (nGrain - 0.5) * 20 + (isCrossBar ? -8 : 6);
              r = steel;
              g = steel + 4;
              b = steel + 9;
            } else {
              // 排水溝内部の暗がりスリット
              r = 22;
              g = 25;
              b = 30;
            }
          }
        }

        const idx = (y * width + x) * 4;
        data[idx] = Math.max(18, Math.min(225, Math.round(r)));
        data[idx + 1] = Math.max(20, Math.min(228, Math.round(g)));
        data[idx + 2] = Math.max(24, Math.min(232, Math.round(b)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // 256x64 RG8 粗さマップ（コンクリート 0.84..0.94 / 金属グレーチングバー 0.42..0.52 / スリット 0.96）
  for (let ry = 0; ry < rH; ry += 1) {
    const sy = ry * 2;
    const v = ry / (rH - 1);
    for (let rx = 0; rx < rW; rx += 1) {
      const sx = rx * 2;
      const u = rx / rW;
      const n = samplePeriodicNoise(u, v, 16, 4, 3203);
      let rough = 0.84 + n * 0.09;
      if (sy < 22) {
        rough = 0.78 + n * 0.08;
      }
      if (
        sx >= grateX0 &&
        sx <= grateX1 &&
        sy >= grateY0 &&
        sy <= grateY1
      ) {
        const bx = sx - grateX0;
        const by = sy - grateY0;
        const gw = grateX1 - grateX0;
        const gh = grateY1 - grateY0;
        const isFrame = bx < 4 || bx > gw - 4 || by < 4 || by > gh - 4;
        const isBar = bx % 6 < 2 || by % 16 < 3;
        rough = isFrame ? 0.56 : isBar ? 0.44 + n * 0.08 : 0.96;
      }
      // DataTexture (flipY=false) の行順を CanvasTexture (flipY=true) の縁石側(y=0 -> v=1)へ厳密一致させる
      roughField[(rH - 1 - ry) * rW + rx] = rough;
    }
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = anisotropy;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  const roughnessMap = createCompactRgRoughnessTexture(
    roughField,
    rW,
    rH,
    anisotropy,
    THREE.ClampToEdgeWrapping,
  );

  return { colorMap, roughnessMap };
}

/**
 * 256px 日本式鋳鉄マンホール PBR テクスチャ一式
 * （アルベド 256px RGBA8 + 法線 256px RGBA8 + 粗さ 128px RG8）。
 */
function createJapaneseManholeTextures(anisotropy: number): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const half = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const heights = new Float32Array(size * size);
  const rSize = 128;
  const roughField = new Float32Array(rSize * rSize);

  const evalManholeSample = (
    u: number,
    v: number,
  ): { h: number; metalWear: number; isGroove: boolean; isTar: boolean } => {
    const dx = u - 0.5;
    const dy = v - 0.5;
    const r = Math.hypot(dx, dy) * 2.0; // 0..1 at circle edge
    const angle = Math.atan2(dy, dx);
    const nIron = samplePeriodicNoise(u, v, 36, 36, 4111);
    const nMicro = samplePeriodicNoise(u, v, 80, 80, 4153);

    // 外周タール接合帯 (r > 0.93)
    if (r > 0.93) {
      return {
        h: 0.34 + (nMicro - 0.5) * 0.08,
        metalWear: 0.0,
        isGroove: false,
        isTar: true,
      };
    }
    // 鋳鉄外枠リング（受け枠, r ∈ [0.83, 0.93]）
    if (r > 0.83) {
      const bevel = 1 - Math.abs((r - 0.88) / 0.05);
      return {
        h: 0.72 + bevel * 0.14 + (nIron - 0.5) * 0.05,
        metalWear: 0.72,
        isGroove: false,
        isTar: false,
      };
    }
    // 蓋と受け枠の隙間溝 (r ∈ [0.795, 0.83])
    if (r > 0.795) {
      return { h: 0.08, metalWear: 0.0, isGroove: true, isTar: false };
    }

    // 蓋本体：同心リング + 12本放射リブ + 日本式幾何学スリップ防止パターン
    let h = 0.42 + (nIron - 0.5) * 0.05 + (nMicro - 0.5) * 0.04;
    let wear = 0.25;

    // 鍵穴（こじ開け用スロット 2 箇所）
    const keyDist1 = Math.hypot(dx - 0.33, dy);
    const keyDist2 = Math.hypot(dx + 0.33, dy);
    if (keyDist1 < 0.024 || keyDist2 < 0.024) {
      return { h: 0.06, metalWear: 0.0, isGroove: true, isTar: false };
    }

    // 同心円リブ (r ≈ 0.76, 0.54, 0.26)
    const ring1 = Math.abs(r - 0.76);
    const ring2 = Math.abs(r - 0.54);
    const ring3 = Math.abs(r - 0.26);
    if (ring1 < 0.026 || ring2 < 0.024 || ring3 < 0.024) {
      h = Math.max(h, 0.84);
      wear = Math.max(wear, 0.82);
    }

    // 外輪・中輪の放射リブ (12 分割) & インターロック T 突起
    if (r > 0.27 && r < 0.75) {
      const sectorCount = r > 0.55 ? 24 : 12;
      const sectorAng = ((angle + Math.PI) / (Math.PI * 2)) * sectorCount;
      const frac = sectorAng - Math.floor(sectorAng);
      const distSpoke = Math.min(frac, 1 - frac);
      if (distSpoke < 0.14) {
        h = Math.max(h, 0.80);
        wear = Math.max(wear, 0.78);
      } else {
        // 滑り止めエンボス小突起（日本式市章パターン）
        const midR = r > 0.55 ? Math.abs(r - 0.65) : Math.abs(r - 0.40);
        const midA = Math.abs(frac - 0.5);
        if (midR < 0.042 && midA < 0.22) {
          h = Math.max(h, 0.76);
          wear = Math.max(wear, 0.74);
        }
      }
    }

    // 中央市章メダリオン（幾何学 4 弁モチーフ）
    if (r < 0.24) {
      const petal = Math.abs(Math.sin(angle * 2));
      const innerRing = Math.abs(r - 0.13);
      if (r < 0.065 || (innerRing < 0.026 && petal > 0.35)) {
        h = Math.max(h, 0.86);
        wear = Math.max(wear, 0.86);
      }
    }

    return { h, metalWear: wear, isGroove: false, isTar: false };
  };

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y += 1) {
      const v = (y + 0.5) / size;
      const row = y * size;
      for (let x = 0; x < size; x += 1) {
        const u = (x + 0.5) / size;
        const s = evalManholeSample(u, v);
        heights[row + x] = s.h;

        const nDust = samplePeriodicNoise(u, v, 18, 18, 4217);
        let rCol = 66;
        let gCol = 70;
        let bCol = 75;

        if (s.isTar) {
          const tVal = 48 + (nDust - 0.5) * 14;
          rCol = tVal;
          gCol = tVal + 2;
          bCol = tVal + 5;
        } else if (s.isGroove) {
          rCol = 28;
          gCol = 30;
          bCol = 34;
        } else {
          // 凸部はタイヤ通過で磨かれた青灰鋳鉄、凹部はやや酸化・埃を帯びた暗鉄
          const ironBase = 62 + s.metalWear * 42 + (nDust - 0.5) * 16;
          const rustShift = (1 - s.metalWear) * 6;
          rCol = ironBase + rustShift;
          gCol = ironBase + 2 + rustShift * 0.3;
          bCol = ironBase + 6 - rustShift * 0.4;
        }

        // 外周の微細暗がり
        const rNorm = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
        const vig = rNorm > 0.86 ? 1.0 - Math.min(1, (rNorm - 0.86) / 0.14) * 0.14 : 1.0;

        const idx = (row + x) * 4;
        data[idx] = Math.max(20, Math.min(195, Math.round(rCol * vig)));
        data[idx + 1] = Math.max(22, Math.min(198, Math.round(gCol * vig)));
        data[idx + 2] = Math.max(25, Math.min(205, Math.round(bCol * vig)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  for (let ry = 0; ry < rSize; ry += 1) {
    const v = (ry + 0.5) / rSize;
    for (let rx = 0; rx < rSize; rx += 1) {
      const u = (rx + 0.5) / rSize;
      const s = evalManholeSample(u, v);
      const rough = s.isTar
        ? 0.90
        : s.isGroove
          ? 0.94
          : 0.82 - s.metalWear * 0.36; // 凸部 ~0.46 / 凹部 ~0.82
      roughField[ry * rSize + rx] = Math.max(0.40, Math.min(0.95, rough));
    }
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = anisotropy;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  const normalMap = createNormalTextureFromHeight(
    heights,
    size,
    1.85,
    anisotropy,
    1,
    1,
  );
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;

  const roughnessMap = createCompactRgRoughnessTexture(
    roughField,
    rSize,
    rSize,
    anisotropy,
    THREE.ClampToEdgeWrapping,
  );

  return { colorMap, normalMap, roughnessMap };
}

/**
 * 256px JIS T 9251 黄色点字ブロック PBR アトラステクスチャ一式
 * - 左半分 (x ∈ [0, 128)): 点状ブロック（警告） 30cm × 2 枚連装（各 5×5 突起）
 * - 右半分 (x ∈ [128, 256)): 線状ブロック（誘導） 30cm × 2 枚連装（各 4 本平行バー）
 * - アルベド 256px RGBA8 + 法線 256px RGBA8 + 粗さ 128px RG8
 */
function createJapaneseTactileTextures(anisotropy: number): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const halfW = size / 2; // 128
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const heights = new Float32Array(size * size);
  const rSize = 128;
  const roughField = new Float32Array(rSize * rSize);

  const evalTactileSample = (
    px: number,
    py: number,
  ): { h: number; raised: number; isJoint: boolean } => {
    const isLineHalf = px >= halfW;
    // 各半分 (128x256) を 2 枚の 128x128 正方形タイル (30cm×30cm) として計算
    // 境界 4px のマージンを設け、シェーダの u∈[0.02,0.48] / [0.52,0.98] でブリードゼロ化
    const localX = isLineHalf ? px - halfW : px;
    const localY = py % halfW;
    const tx = (localX + 0.5) / halfW; // 0..1 within 30cm tile
    const ty = (localY + 0.5) / halfW; // 0..1 within 30cm tile

    // タイル外縁の目地（UV リマップ領域 0.04..0.96 の内側に微細目地を配置）
    const edgeX = Math.min(tx, 1 - tx);
    const edgeY = Math.min(ty, 1 - ty);
    if (edgeX < 0.055 || edgeY < 0.028) {
      return { h: 0.16, raised: 0.0, isJoint: true };
    }

    const u = px / size;
    const v = py / size;
    const grain = (samplePeriodicNoise(u, v, 64, 64, 5107) - 0.5) * 0.04;

    if (!isLineHalf) {
      // JIS 点状ブロック: 5 × 5 の平頭円錐台ドーム
      const padX = 0.10;
      const padY = 0.08;
      const gx = ((tx - padX) / (1 - padX * 2)) * 5.0;
      const gy = ((ty - padY) / (1 - padY * 2)) * 5.0;
      if (gx >= 0 && gx <= 5 && gy >= 0 && gy <= 5) {
        const fx = gx - Math.floor(gx) - 0.5;
        const fy = gy - Math.floor(gy) - 0.5;
        const dist = Math.hypot(fx, fy);
        // 半径 0.30 で立ち上がり、半径 0.16 以内はフラット頂面
        if (dist < 0.32) {
          const ramp =
            dist <= 0.15
              ? 1.0
              : Math.max(0, 1 - (dist - 0.15) / 0.17);
          const smooth = ramp * ramp * (3 - 2 * ramp);
          return {
            h: 0.38 + smooth * 0.56 + grain,
            raised: smooth,
            isJoint: false,
          };
        }
      }
      return { h: 0.38 + grain, raised: 0.0, isJoint: false };
    }

    // JIS 線状ブロック: 4 本の平行誘導バー（V = 進行方向）
    const padX = 0.11;
    const padY = 0.075;
    if (tx >= padX && tx <= 1 - padX && ty >= padY && ty <= 1 - padY) {
      const barCoord = ((tx - padX) / (1 - padX * 2)) * 4.0;
      const barFrac = barCoord - Math.floor(barCoord) - 0.5;
      const absBarX = Math.abs(barFrac);
      const endDistY = Math.min(ty - padY, 1 - padY - ty);
      const endCap = Math.min(1, endDistY / 0.045);

      if (absBarX < 0.27) {
        const sideRamp =
          absBarX <= 0.14
            ? 1.0
            : Math.max(0, 1 - (absBarX - 0.14) / 0.13);
        const profile = sideRamp * sideRamp * (3 - 2 * sideRamp) * endCap;
        return {
          h: 0.38 + profile * 0.56 + grain,
          raised: profile,
          isJoint: false,
        };
      }
    }

    return { h: 0.38 + grain, raised: 0.0, isJoint: false };
  };

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const row = y * size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const s = evalTactileSample(x, y);
        heights[row + x] = s.h;

        const nWear = samplePeriodicNoise(u, v, 8, 12, 5209);
        const nDirt = samplePeriodicNoise(u, v, 28, 28, 5261);
        const nGrain = samplePeriodicNoise(u, v, 84, 84, 5303);

        // 実在の JIS 安全黄コンクリート色（蛍光黄を避け、靴の微細汚れ・凸部摩耗を表現）
        let r = 212 + s.raised * 18 + (nWear - 0.5) * 14 + (nGrain - 0.5) * 12;
        let g = 168 + s.raised * 15 + (nWear - 0.5) * 12 + (nGrain - 0.5) * 10;
        let b = 34 + s.raised * 10 + (nDirt - 0.5) * 10;

        // 凹部谷間のうっすらした靴汚れ・砂埃
        const valleyDirt = (1 - s.raised) * (0.06 + (1 - nDirt) * 0.09);
        r *= 1 - valleyDirt;
        g *= 1 - valleyDirt;
        b = b * (1 - valleyDirt) + 52 * valleyDirt;

        if (s.isJoint) {
          r *= 0.55;
          g *= 0.56;
          b = b * 0.55 + 24;
        }

        const idx = (row + x) * 4;
        data[idx] = Math.max(45, Math.min(242, Math.round(r)));
        data[idx + 1] = Math.max(42, Math.min(208, Math.round(g)));
        data[idx + 2] = Math.max(20, Math.min(96, Math.round(b)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  for (let ry = 0; ry < rSize; ry += 1) {
    const sy = ry * 2;
    for (let rx = 0; rx < rSize; rx += 1) {
      const sx = rx * 2;
      const s = evalTactileSample(sx, sy);
      const rough = s.isJoint
        ? 0.94
        : 0.86 - s.raised * 0.22; // 凸面 ~0.64 / 凹面 ~0.86
      roughField[ry * rSize + rx] = Math.max(0.58, Math.min(0.95, rough));
    }
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = anisotropy;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  const normalMap = createNormalTextureFromHeight(
    heights,
    size,
    1.95,
    anisotropy,
    1,
    1,
  );
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;

  const roughnessMap = createCompactRgRoughnessTexture(
    roughField,
    rSize,
    rSize,
    anisotropy,
    THREE.ClampToEdgeWrapping,
  );

  return { colorMap, normalMap, roughnessMap };
}
