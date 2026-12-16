import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from '../engine/loaders';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import {
  CITY_METRICS,
  type CollisionWorld,
  type WalkableSlopeAxis,
} from './collisionWorld';
import { mergeSimpleGeometries } from './infraGeometry';
import {
  KONBINI_NORTH_ATM_ASSET_PATH,
  KONBINI_NORTH_ATM_SPEC,
  KONBINI_NORTH_BASKET_ASSET_PATH,
  KONBINI_NORTH_BASKET_SCALE,
  KONBINI_NORTH_BASKET_SPECS,
  KONBINI_NORTH_CLERK_SPEC,
  KONBINI_NORTH_COLLIDERS,
  KONBINI_NORTH_COOLER_ASSET_PATH,
  KONBINI_NORTH_COOLER_SPEC,
  KONBINI_NORTH_DOOR_SPEC,
  KONBINI_NORTH_ID,
  KONBINI_NORTH_METRICS,
  KONBINI_NORTH_REGISTER_ASSET_PATH,
  KONBINI_NORTH_REGISTER_SPECS,
  KONBINI_NORTH_SURFACES,
  KONBINI_NORTH_TRANSFORM,
  classifyKonbiniNorthMesh,
  computeKonbiniClerkTargetLocalYaw,
  createKonbiniNorthRuntimeState,
  isKonbiniNorthGlassPaneMeshName,
  resetKonbiniNorthRuntimeState,
  stepKonbiniNorthState,
  type KonbiniNorthUpdateResult,
} from './konbiniNorthConfig';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import type { WeatherLightingModifier } from './weather';
import type { PropImpactSystem } from './propImpactSystem';

export { KONBINI_NORTH_METRICS, type KonbiniNorthUpdateResult };

export interface JapaneseLandmarkMinimapRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly kind: 'konbini' | 'temple';
}

export interface JapaneseLandmarksOptions {
  sharedPbr?: SharedPbrTexturePack;
  onVegetationMaterialReady?: (mat: THREE.MeshStandardMaterial) => void;
  onRoadMaterialReady?: (mat: THREE.MeshStandardMaterial) => void;
  propImpactSystem?: PropImpactSystem;
}

export interface JapaneseLandmarksHandle {
  group: THREE.Group;
  setNightFactor: (factor: number) => void;
  updateAtmosphere: (
    fogColor: THREE.Color,
    nightFactor: number,
    weatherMod: WeatherLightingModifier | null,
  ) => void;
  /** PHASE 5-KONBINI1 / 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニの28m内装カリング・自動ドア開閉・店員更新（未精算引き止め反応含む）・入店＆近接判定（ゼロアロケーション） */
  updateKonbiniNorth: (
    dt: number,
    nowMs: number,
    playerX: number,
    playerZ: number,
    isOnFoot: boolean,
    actorX: number,
    actorZ: number,
    cameraX: number,
    cameraZ: number,
    allowTriggers: boolean,
    out: KonbiniNorthUpdateResult,
    isAlertingUnpaid?: boolean,
  ) => void;
  /** PHASE 5-KONBINI2: 既存共有 NPC テンプレートを北通りコンビニ店内レジ店員として装着（28m内装カリング配下・追加VRAM 0） */
  attachKonbiniNorthClerkTemplate: (template: LoadedPedestrianTemplate) => void;
  /** PHASE 5-KONBINI1: タイトル復帰・ニューゲーム・車両乗車時に店内状態とドアを即時リセット */
  resetKonbiniNorthState: (out?: KonbiniNorthUpdateResult) => void;
  getMinimapBuildings: () => readonly JapaneseLandmarkMinimapRect[];
  dispose: () => void;
}

interface SpotPlacement {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly baseY: number;
  readonly scale?: number;
}

interface TrackedEmissiveMat {
  mat: THREE.MeshStandardMaterial;
  color: THREE.Color;
  dayIntensity: number;
  nightIntensity: number;
}

interface FujiShaderUniforms {
  uFujiFogColor: { value: THREE.Color };
  uFujiHazeMin: { value: number };
  uFujiHazeMax: { value: number };
  uFujiLightScale: { value: number };
  uFujiHeightMin: { value: number };
  uFujiHeightMax: { value: number };
}

const SW_Y = CITY_METRICS.sidewalkHeight; // 0.12

// ---------------------------------------------------------------------------
// 1. アセットパス定義（PHASE 5-CITY2 / 5-ATM1 / 5-KONBINI2）
// ---------------------------------------------------------------------------
const FUJI_GLB_URL = './assets/buildings/mount_fuji_volcano_wide_area_model_-_japan.glb';
const KONBINI_GLB_URL = './assets/buildings/convenience_store.glb';
const TEMPLE_GLB_URL = './assets/buildings/japanese_temple.glb';
const STAND_GLB_URL = './assets/props/convenience_store_stand.glb';
const POSTBOX_GLB_URL = './assets/props/japanese_red_post_box.glb';
const CHERRY_TREE_GLB_URL = './assets/props/japanese_cherry_tree_low-poly.glb';
const STONE_LANTERN_GLB_URL = './assets/props/japanese_stone_lantern.glb';
const JAPANESE_SET_GLB_URL = './assets/props/japanese_set.glb';
const KONBINI_ATM_GLB_URL = `./${KONBINI_NORTH_ATM_ASSET_PATH}`;
const KONBINI_COOLER_GLB_URL = `./${KONBINI_NORTH_COOLER_ASSET_PATH}`;
const KONBINI_REGISTER_GLB_URL = `./${KONBINI_NORTH_REGISTER_ASSET_PATH}`;
const KONBINI_BASKET_GLB_URL = `./${KONBINI_NORTH_BASKET_ASSET_PATH}`;

// ---------------------------------------------------------------------------
// 2. 配置定義（5-CITY1 外構・開口部・全NPC/AIバス/犬/コイン/公園遊具と完全非干渉）
// ---------------------------------------------------------------------------

/** コンビニ（2店舗・同一GLB共有・北通り西側＆南通り東側、前面駐車場＋ガードレール開口連動） */
export const KONBINI_PLACEMENTS: readonly SpotPlacement[] = [
  {
    id: 'city2_konbini_north',
    x: -26.8,
    z: -58.0,
    yaw: Math.PI / 2,
    baseY: SW_Y + 0.005,
  },
  {
    id: 'city2_konbini_south',
    x: 26.8,
    z: 69.5,
    yaw: -Math.PI / 2,
    baseY: SW_Y + 0.005,
  },
];

/** 売店・キオスク（2箇所・同一GLB共有・さくら中央公園西側ポケット＆駅前広場北西プロムナード） */
export const STAND_PLACEMENTS: readonly SpotPlacement[] = [
  {
    id: 'city2_stand_park_w',
    x: 17.4,
    z: -108.4,
    yaw: Math.PI / 2,
    baseY: 0,
  },
  {
    id: 'city2_stand_plaza_nw',
    x: -36.6,
    z: 88.6,
    yaw: Math.PI / 2,
    baseY: 0,
  },
];

/** 赤い郵便ポスト（8箇所・1 DC InstancedMesh 共有・投函口 +Z を歩道側向き） */
export const POSTBOX_PLACEMENTS: readonly SpotPlacement[] = [
  { id: 'city2_postbox_konbini_n', x: -11.4, z: -51.8, yaw: Math.PI / 2, baseY: SW_Y },
  { id: 'city2_postbox_konbini_s', x: 11.4, z: 63.8, yaw: -Math.PI / 2, baseY: SW_Y },
  { id: 'city2_postbox_cross_nw', x: -11.4, z: -17.0, yaw: Math.PI / 2, baseY: SW_Y },
  { id: 'city2_postbox_cross_ne', x: 11.4, z: -24.5, yaw: -Math.PI / 2, baseY: SW_Y },
  { id: 'city2_postbox_west_ave', x: -23.5, z: 11.4, yaw: Math.PI, baseY: SW_Y },
  { id: 'city2_postbox_east_ave', x: 44.5, z: 11.4, yaw: Math.PI, baseY: SW_Y },
  { id: 'city2_postbox_plaza_s', x: -25.8, z: 115.2, yaw: Math.PI / 2, baseY: 0 },
  { id: 'city2_postbox_park_s', x: 49.5, z: -83.4, yaw: 0, baseY: 0 },
];

/** 桜の木（18本・7 DC InstancedMesh 共有・幹中心基準・幹のみ極小コライダー） */
export const CHERRY_TREE_PLACEMENTS: readonly SpotPlacement[] = [
  // さくら中央公園（8本: 芝生ポケット・既存樹木/遊具/遊歩道と非干渉）
  { id: 'city2_sakura_p1', x: 24.8, z: -117.5, yaw: 0.4, baseY: 0, scale: 1.06 },
  { id: 'city2_sakura_p2', x: 35.0, z: -117.5, yaw: 1.8, baseY: 0, scale: 0.96 },
  { id: 'city2_sakura_p3', x: 75.5, z: -117.5, yaw: 3.1, baseY: 0, scale: 1.08 },
  { id: 'city2_sakura_p4', x: 86.5, z: -117.5, yaw: 4.5, baseY: 0, scale: 0.94 },
  { id: 'city2_sakura_p5', x: 47.0, z: -86.2, yaw: 2.3, baseY: 0, scale: 1.02 },
  { id: 'city2_sakura_p6', x: 36.0, z: -86.4, yaw: 5.1, baseY: 0, scale: 0.92 },
  { id: 'city2_sakura_p7', x: 74.5, z: -86.4, yaw: 0.9, baseY: 0, scale: 1.05 },
  { id: 'city2_sakura_p8', x: 86.0, z: -86.4, yaw: 3.7, baseY: 0, scale: 1.0 },
  // 寺院・鳥居境内まわり（5本: 東側静謐エリアの和風景観形成）
  { id: 'city2_sakura_t1', x: 96.5, z: -74.5, yaw: 1.2, baseY: 0, scale: 1.1 },
  { id: 'city2_sakura_t2', x: 96.5, z: -57.5, yaw: 4.1, baseY: 0, scale: 1.04 },
  { id: 'city2_sakura_t3', x: 108.5, z: -76.5, yaw: 2.7, baseY: 0, scale: 1.14 },
  { id: 'city2_sakura_t4', x: 108.5, z: -55.5, yaw: 5.5, baseY: 0, scale: 1.08 },
  { id: 'city2_sakura_t5', x: 117.8, z: -66.0, yaw: 0.3, baseY: 0, scale: 1.12 },
  // 主要通り・駅前広場アクセント（5本）
  { id: 'city2_sakura_c1', x: -13.5, z: -46.0, yaw: 2.0, baseY: SW_Y, scale: 0.92 },
  { id: 'city2_sakura_c2', x: 14.5, z: -56.0, yaw: 4.8, baseY: SW_Y, scale: 0.95 },
  { id: 'city2_sakura_c3', x: 14.5, z: 58.0, yaw: 1.4, baseY: SW_Y, scale: 0.94 },
  { id: 'city2_sakura_c4', x: -42.5, z: 98.0, yaw: 3.4, baseY: 0, scale: 1.0 },
  { id: 'city2_sakura_c5', x: 42.5, z: 98.0, yaw: 5.8, baseY: 0, scale: 1.0 },
];

/** 石灯籠（8基・4 DC InstancedMesh 共有・和紙火袋の夜間温発光連動） */
export const STONE_LANTERN_PLACEMENTS: readonly SpotPlacement[] = [
  // 寺院参道両脇（4基）
  { id: 'city2_lantern_t1', x: 99.8, z: -69.2, yaw: 0, baseY: 0 },
  { id: 'city2_lantern_t2', x: 99.8, z: -62.8, yaw: Math.PI, baseY: 0 },
  { id: 'city2_lantern_t3', x: 103.6, z: -69.2, yaw: 0, baseY: 0 },
  { id: 'city2_lantern_t4', x: 103.6, z: -62.8, yaw: Math.PI, baseY: 0 },
  // さくら中央公園 噴水外周の静かな四隅（4基・既存ベンチ/グローブ灯/遊歩道と非干渉）
  { id: 'city2_lantern_p1', x: 45.6, z: -106.4, yaw: Math.PI * 0.25, baseY: 0 },
  { id: 'city2_lantern_p2', x: 64.4, z: -106.4, yaw: -Math.PI * 0.25, baseY: 0 },
  { id: 'city2_lantern_p3', x: 45.6, z: -97.6, yaw: Math.PI * 0.75, baseY: 0 },
  { id: 'city2_lantern_p4', x: 64.4, z: -97.6, yaw: -Math.PI * 0.75, baseY: 0 },
];

/** 静謐な東側独立区画の日本寺院（1棟）＆参道鳥居（1基） */
const TEMPLE_PLACEMENT: SpotPlacement = {
  id: 'city2_temple_main',
  x: 110.0,
  z: -66.0,
  yaw: -Math.PI / 2,
  baseY: 0,
};

const TORII_PLACEMENT: SpotPlacement = {
  id: 'city2_torii_gate',
  x: 96.5,
  z: -66.0,
  yaw: -Math.PI / 2,
  baseY: 0,
};

const LANDMARK_MINIMAP_RECTS: readonly JapaneseLandmarkMinimapRect[] = [
  { minX: -35.7, maxX: -18.0, minZ: -62.3, maxZ: -53.7, kind: 'konbini' },
  { minX: 18.0, maxX: 35.7, minZ: 65.2, maxZ: 73.8, kind: 'konbini' },
  { minX: 106.0, maxX: 114.0, minZ: -69.4, maxZ: -62.6, kind: 'temple' },
];

// ---------------------------------------------------------------------------
// 3. 共通ユーティリティ（サニタイズ・反転面補正・実行列 OBB・接地影）
// ---------------------------------------------------------------------------

const UNLIT_COLOR = new THREE.Color(0x000000);
const WARM_KONBINI_GLOW = new THREE.Color(0xfff4dd);
const WARM_LANTERN_GLOW = new THREE.Color(0xffbe68);
const FUJI_SUNSET_TINT = new THREE.Color(0xffd2b3);
const WHITE_COLOR = new THREE.Color(0xffffff);

/**
 * M1 iPad Air 最適化向け GLB マテリアル共通サニタイズ:
 * - 全メッシュ castShadow = false 強制
 * - KHR_materials_transmission（全シーン二重パス）を無効化
 * - anisotropy 上限 4・過度な metalness 正規化・envMapIntensity 統一
 */
function sanitizeLandmarkMaterials(
  root: THREE.Object3D,
  anisotropy: number,
  options: {
    receiveShadow: boolean;
    clampMetalnessMax?: number;
    minRoughness?: number;
    envMapIntensity?: number;
    cutoutBlendAlpha?: boolean;
  },
): void {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = options.receiveShadow;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);

      if (mat instanceof THREE.MeshPhysicalMaterial) {
        if (mat.transmission > 0) {
          mat.transmission = 0;
          mat.thickness = 0;
          mat.ior = 1.5;
          mat.transparent = true;
          mat.opacity = Math.min(mat.opacity, 0.55);
        }
        if (mat.clearcoat > 0.45) {
          mat.clearcoat = 0.25;
        }
      }

      if (mat instanceof THREE.MeshStandardMaterial) {
        if (mat.map) mat.map.anisotropy = anisotropy;
        if (mat.normalMap) mat.normalMap.anisotropy = anisotropy;
        if (mat.roughnessMap) mat.roughnessMap.anisotropy = anisotropy;
        if (mat.emissiveMap) mat.emissiveMap.anisotropy = anisotropy;

        if (options.clampMetalnessMax !== undefined) {
          mat.metalness = Math.min(mat.metalness, options.clampMetalnessMax);
        }
        if (options.minRoughness !== undefined) {
          mat.roughness = Math.max(mat.roughness, options.minRoughness);
        }
        if (options.envMapIntensity !== undefined) {
          mat.envMapIntensity = options.envMapIntensity;
        }
        if (options.cutoutBlendAlpha && mat.transparent && mat.map) {
          mat.transparent = false;
          mat.alphaTest = 0.42;
          mat.depthWrite = true;
          mat.side = THREE.DoubleSide;
        }
        mat.needsUpdate = true;
      }
    }
  });
}

/**
 * PHASE 5-KONBINI2: ロード時 1 回のみ全実頂点を mesh.matrixWorld で走査して
 * 厳密な実測 Box3 を算出し、回転ノードを含む GLB でも 0mm 接地を保証する（毎フレーム確保 0）。
 */
function computePreciseVertexBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const posAttr = obj.geometry?.getAttribute('position');
    if (!posAttr) return;
    const matWorld = obj.matrixWorld;
    for (let i = 0; i < posAttr.count; i += 1) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(matWorld);
      box.expandByPoint(v);
    }
  });
  return box;
}

/**
 * 負の行列式（鏡像反転ノード）を焼き込んだ BufferGeometry の三角形巻き順を反転して
 * 裏面カリング破綻を防止する。
 */
function flipGeometryWinding(geo: THREE.BufferGeometry): void {
  const idx = geo.getIndex();
  if (idx) {
    const arr = idx.array;
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const tmp = arr[i + 1];
      (arr as Uint16Array | Uint32Array)[i + 1] = arr[i + 2];
      (arr as Uint16Array | Uint32Array)[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  } else {
    const pos = geo.getAttribute('position');
    if (pos) {
      for (const attrName of Object.keys(geo.attributes)) {
        const attr = geo.getAttribute(attrName);
        if (!(attr instanceof THREE.BufferAttribute) || attr.itemSize < 1) continue;
        const size = attr.itemSize;
        const arr = attr.array as Float32Array;
        for (let i = 0; i + 2 < attr.count; i += 3) {
          for (let k = 0; k < size; k += 1) {
            const i1 = (i + 1) * size + k;
            const i2 = (i + 2) * size + k;
            const tmp = arr[i1];
            arr[i1] = arr[i2];
            arr[i2] = tmp;
          }
        }
        attr.needsUpdate = true;
      }
    }
  }
}

/**
 * 静的 GLB 内の複数サブメッシュをマテリアル単位で結合・正規化焼き込みし、
 * InstancedMesh 共有に最適化された (geometry, material) バケット一覧を返す。
 */
function bakeAndMergeByMaterial(
  template: THREE.Object3D,
  normMatrix: THREE.Matrix4,
  filterMesh?: (mesh: THREE.Mesh) => boolean,
): Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> {
  template.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const combined = new THREE.Matrix4();

  template.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    if (filterMesh && !filterMesh(obj)) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat) return;

    combined.multiplyMatrices(normMatrix, obj.matrixWorld);
    const baked = obj.geometry.clone();
    baked.applyMatrix4(combined);
    if (combined.determinant() < 0) {
      flipGeometryWinding(baked);
      baked.computeVertexNormals();
    }
    const list = buckets.get(mat);
    if (list) {
      list.push(baked);
    } else {
      buckets.set(mat, [baked]);
    }
  });

  const merged: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
  for (const [material, geos] of buckets.entries()) {
    const geo =
      geos.length === 1 ? geos[0] : mergeSimpleGeometries(geos, true);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    merged.push({ geometry: geo, material });
  }
  return merged;
}

/**
 * 手動回転式に頼らず、実 Object3D の updateMatrixWorld(true) + localToWorld により
 * ローカル矩形 [minX..maxX] x [minZ..maxZ] からワールド OBB コライダーを登録する。
 */
function registerColliderViaObjectMatrix(
  collisionWorld: CollisionWorld,
  colliderIds: string[],
  id: string,
  refObject: THREE.Object3D,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  minY: number,
  maxY: number,
  vehicleOnly = false,
): void {
  refObject.updateMatrixWorld(true);
  const rcx = (minX + maxX) * 0.5;
  const rcz = (minZ + maxZ) * 0.5;
  const pC = new THREE.Vector3(rcx, 0, rcz);
  const pX0 = new THREE.Vector3(minX, 0, rcz);
  const pX1 = new THREE.Vector3(maxX, 0, rcz);
  const pZ0 = new THREE.Vector3(rcx, 0, minZ);
  const pZ1 = new THREE.Vector3(rcx, 0, maxZ);

  refObject.localToWorld(pC);
  refObject.localToWorld(pX0);
  refObject.localToWorld(pX1);
  refObject.localToWorld(pZ0);
  refObject.localToWorld(pZ1);

  const width = Math.max(0.2, Math.hypot(pX1.x - pX0.x, pX1.z - pX0.z));
  const depth = Math.max(0.2, Math.hypot(pZ1.x - pZ0.x, pZ1.z - pZ0.z));
  const yaw = Math.atan2(pZ1.x - pZ0.x, pZ1.z - pZ0.z);

  collisionWorld.upsertCollider(
    id,
    pC.x,
    pC.z,
    width,
    depth,
    yaw,
    minY,
    maxY,
    vehicleOnly,
  );
  if (!colliderIds.includes(id)) {
    colliderIds.push(id);
  }
}

/**
 * PHASE 5-KONBINI1: 実 Object3D の updateMatrixWorld(true) + localToWorld 基準で
 * 軽量歩行可能サーフェスをワールド座標へ登録する（手動回転式禁止）。
 */
function registerWalkableSurfaceViaObjectMatrix(
  collisionWorld: CollisionWorld,
  surfaceIds: string[],
  id: string,
  refObject: THREE.Object3D,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  slopeAxis: WalkableSlopeAxis,
  startLocalY: number,
  endLocalY: number,
  allowVehicle: boolean,
): void {
  refObject.updateMatrixWorld(true);
  const rcx = (minX + maxX) * 0.5;
  const rcz = (minZ + maxZ) * 0.5;
  const pC = new THREE.Vector3(rcx, 0, rcz);
  const pX0 = new THREE.Vector3(minX, 0, rcz);
  const pX1 = new THREE.Vector3(maxX, 0, rcz);
  const pZ0 = new THREE.Vector3(rcx, startLocalY, minZ);
  const pZ1 = new THREE.Vector3(rcx, endLocalY, maxZ);

  refObject.localToWorld(pC);
  refObject.localToWorld(pX0);
  refObject.localToWorld(pX1);
  refObject.localToWorld(pZ0);
  refObject.localToWorld(pZ1);

  const width = Math.max(0.1, Math.hypot(pX1.x - pX0.x, pX1.z - pX0.z));
  const depth = Math.max(0.1, Math.hypot(pZ1.x - pZ0.x, pZ1.z - pZ0.z));
  const yaw = Math.atan2(pZ1.x - pZ0.x, pZ1.z - pZ0.z);

  collisionWorld.upsertWalkableSurface(
    id,
    pC.x,
    pC.z,
    width,
    depth,
    yaw,
    slopeAxis,
    pZ0.y,
    pZ1.y,
    allowVehicle,
  );
  if (!surfaceIds.includes(id)) {
    surfaceIds.push(id);
  }
}

/**
 * 128x128 柔らか角丸矩形ベイク接地影（AOデカール）テクスチャ（約 0.08MB VRAM）
 */
function createLandmarkAoTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = size * 0.5;
    for (let y = 0; y < size; y += 1) {
      const ny = (y + 0.5 - half) / half;
      for (let x = 0; x < size; x += 1) {
        const nx = (x + 0.5 - half) / half;
        const ax = Math.max(0, Math.abs(nx) - 0.54);
        const ay = Math.max(0, Math.abs(ny) - 0.54);
        const dist = Math.hypot(ax, ay) / 0.46;
        const t = Math.max(0, Math.min(1, 1 - dist));
        const alpha = Math.pow(t, 1.85);
        const idx = (y * size + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 4. メインビルダー（PHASE 5-CITY2）
// ---------------------------------------------------------------------------

/**
 * PHASE 5-CITY2: 日本のランドマーク（遠景富士山・寺院＆鳥居）と街並み象徴アセット
 * （コンビニ2店舗・売店2基・赤い郵便ポスト8基・桜の木18本・石灯籠8基）を一括構築する。
 * - 全 GLB を1回のみロードし、InstancedMesh 共有＋マテリアル別静的結合で高フレームレートを死守。
 * - castShadow 追加 0・KHR_materials_transmission 無効化・実 Object3D 変換行列基準 OBB。
 */
export function buildJapaneseLandmarks(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  options: JapaneseLandmarksOptions = {},
): JapaneseLandmarksHandle {
  const root = new THREE.Group();
  root.name = 'Phase5City2JapaneseLandmarks';
  scene.add(root);

  const gltfLoader = getGltfLoader();
  const anisotropy = Math.min(4, Math.max(1, maxAnisotropy));

  let isDisposed = false;
  let currentNightFactor = 0;

  const colliderIds: string[] = [];
  const surfaceIds: string[] = [];
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const ownedInstancedMeshes: THREE.InstancedMesh[] = [];
  const loadedTemplates: THREE.Object3D[] = [];
  const trackedEmissives: TrackedEmissiveMat[] = [];

  // PHASE 5-KONBINI1 / 5-KONBINI2: 北通りコンビニ（旗艦店）ランタイム参照（毎フレーム新規確保ゼロ）
  const konbiniNorthState = createKonbiniNorthRuntimeState();
  let konbiniNorthInteriorGroup: THREE.Group | null = null;
  let konbiniNorthDoorLeftGroup: THREE.Group | null = null;
  let konbiniNorthDoorRightGroup: THREE.Group | null = null;
  let konbiniNorthInteriorLight: THREE.PointLight | null = null;

  // PHASE 5-KONBINI2: 北通りコンビニ レジ店員 NPC（既存共有 NPC テンプレート流用・28m内装距離カリング連動）
  let pendingClerkTemplate: LoadedPedestrianTemplate | null = null;
  let konbiniNorthClerkGroup: THREE.Group | null = null;
  let konbiniNorthClerkMixer: THREE.AnimationMixer | null = null;
  let konbiniNorthClerkIdleClip: THREE.AnimationClip | null = null;
  let konbiniNorthClerkIdleAction: THREE.AnimationAction | null = null;
  let konbiniNorthClerkYaw: number = KONBINI_NORTH_CLERK_SPEC.defaultLocalYaw;
  let konbiniNorthClerkPosZ: number = KONBINI_NORTH_CLERK_SPEC.localZ;
  let konbiniNorthClerkLeanX = 0;

  const syncKonbiniNorthClerk = (): void => {
    if (isDisposed || !konbiniNorthInteriorGroup || !pendingClerkTemplate) return;
    const tpl = pendingClerkTemplate;

    if (!konbiniNorthClerkGroup) {
      const clonedModel = SkeletonUtils.clone(tpl.scene);
      clonedModel.scale.setScalar(tpl.baseScaleFactor);
      clonedModel.position.set(0, tpl.baseMinYOffset, 0);
      clonedModel.traverse((node) => {
        if (node instanceof THREE.SkinnedMesh) {
          node.frustumCulled = false;
        }
        if (node instanceof THREE.Mesh) {
          node.castShadow = false;
          node.receiveShadow = true;
        }
      });

      const clerkWrapper = new THREE.Group();
      clerkWrapper.name = 'KonbiniNorthCashierClerk';
      clerkWrapper.position.set(
        KONBINI_NORTH_CLERK_SPEC.localX,
        KONBINI_NORTH_CLERK_SPEC.localY,
        KONBINI_NORTH_CLERK_SPEC.localZ,
      );
      clerkWrapper.rotation.y = KONBINI_NORTH_CLERK_SPEC.defaultLocalYaw;
      clerkWrapper.add(clonedModel);
      konbiniNorthInteriorGroup.add(clerkWrapper);

      konbiniNorthClerkGroup = clerkWrapper;
      konbiniNorthClerkMixer = new THREE.AnimationMixer(clonedModel);
      konbiniNorthClerkYaw = KONBINI_NORTH_CLERK_SPEC.defaultLocalYaw;
    }

    const idleClip = tpl.retargetedClips.idle;
    if (
      konbiniNorthClerkMixer &&
      idleClip &&
      idleClip !== konbiniNorthClerkIdleClip
    ) {
      if (konbiniNorthClerkIdleAction) {
        konbiniNorthClerkIdleAction.stop();
      }
      konbiniNorthClerkIdleClip = idleClip;
      konbiniNorthClerkIdleAction = konbiniNorthClerkMixer.clipAction(idleClip);
      konbiniNorthClerkIdleAction.setLoop(THREE.LoopRepeat, Infinity);
      konbiniNorthClerkIdleAction.reset().play();
      konbiniNorthClerkMixer.update(0);
    }
  };

  const attachKonbiniNorthClerkTemplate = (
    template: LoadedPedestrianTemplate,
  ): void => {
    if (isDisposed) return;
    pendingClerkTemplate = template;
    syncKonbiniNorthClerk();
  };

  const syncKonbiniNorthLightIntensity = (): void => {
    if (!konbiniNorthInteriorLight) return;
    konbiniNorthInteriorLight.intensity = konbiniNorthState.interiorVisible
      ? 1.35 + currentNightFactor * 1.45
      : 0;
  };

  const registerKonbiniNorthPhysics = (
    refObject: THREE.Object3D,
    baseY: number,
  ): void => {
    for (let i = 0; i < KONBINI_NORTH_COLLIDERS.length; i += 1) {
      const def = KONBINI_NORTH_COLLIDERS[i];
      registerColliderViaObjectMatrix(
        collisionWorld,
        colliderIds,
        `${KONBINI_NORTH_ID}__${def.suffix}`,
        refObject,
        def.minX,
        def.maxX,
        def.minZ,
        def.maxZ,
        baseY + def.minLocalY,
        baseY + def.maxLocalY,
        def.vehicleOnly === true,
      );
    }
    for (let i = 0; i < KONBINI_NORTH_SURFACES.length; i += 1) {
      const surf = KONBINI_NORTH_SURFACES[i];
      registerWalkableSurfaceViaObjectMatrix(
        collisionWorld,
        surfaceIds,
        `${KONBINI_NORTH_ID}__surf_${surf.suffix}`,
        refObject,
        surf.minX,
        surf.maxX,
        surf.minZ,
        surf.maxZ,
        surf.slopeAxis,
        surf.startLocalY,
        surf.endLocalY,
        surf.allowVehicle,
      );
    }
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return t;
  };

  // =========================================================================
  // 0. 寺院境内の軽量石畳アプローチ（共有 PBR 再利用・追加テクスチャ 0・1 DC・castShadow=false）
  // =========================================================================
  const templeCourtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2bcb2,
      normalMap: options.sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: options.sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  options.onRoadMaterialReady?.(templeCourtMat);

  const courtApproachGeo = new THREE.PlaneGeometry(17.0, 5.4);
  courtApproachGeo.rotateX(-Math.PI / 2);
  courtApproachGeo.translate(103.5, 0.004, -66.0);
  const courtSanctuaryGeo = new THREE.PlaneGeometry(12.4, 12.0);
  courtSanctuaryGeo.rotateX(-Math.PI / 2);
  courtSanctuaryGeo.translate(110.2, 0.005, -66.0);
  const mergedCourtGeo = trackGeo(
    mergeSimpleGeometries([courtApproachGeo, courtSanctuaryGeo], true),
  );
  const templeCourtMesh = new THREE.Mesh(mergedCourtGeo, templeCourtMat);
  templeCourtMesh.name = 'City2TempleStoneCourtyard';
  templeCourtMesh.castShadow = false;
  templeCourtMesh.receiveShadow = true;
  root.add(templeCourtMesh);

  // =========================================================================
  // 1. ベイク接地影（AOデカール）1 DC InstancedMesh（コンビニ2・売店2・ポスト8・桜18・石灯籠8・寺院1・鳥居柱2）
  // =========================================================================
  const aoEntries: Array<{
    x: number;
    y: number;
    z: number;
    w: number;
    d: number;
    yaw: number;
  }> = [];

  for (const k of KONBINI_PLACEMENTS) {
    aoEntries.push({ x: k.x, y: k.baseY + 0.0052, z: k.z, w: 9.8, d: 19.2, yaw: k.yaw });
  }
  for (const s of STAND_PLACEMENTS) {
    aoEntries.push({ x: s.x, y: s.baseY + 0.0082, z: s.z, w: 4.9, d: 2.5, yaw: s.yaw });
  }
  for (const p of POSTBOX_PLACEMENTS) {
    aoEntries.push({ x: p.x, y: p.baseY + 0.0052, z: p.z, w: 1.35, d: 0.98, yaw: p.yaw });
  }
  for (const c of CHERRY_TREE_PLACEMENTS) {
    const sc = c.scale ?? 1.0;
    const dia = 3.2 * sc;
    aoEntries.push({ x: c.x, y: c.baseY + (c.baseY > 0 ? 0.0052 : 0.0125), z: c.z, w: dia, d: dia, yaw: c.yaw });
  }
  for (const l of STONE_LANTERN_PLACEMENTS) {
    aoEntries.push({ x: l.x, y: l.baseY + 0.0125, z: l.z, w: 1.3, d: 1.3, yaw: l.yaw });
  }
  aoEntries.push({
    x: TEMPLE_PLACEMENT.x,
    y: 0.0085,
    z: TEMPLE_PLACEMENT.z,
    w: 8.6,
    d: 9.8,
    yaw: TEMPLE_PLACEMENT.yaw,
  });
  // 鳥居の左右柱接地影
  aoEntries.push(
    { x: TORII_PLACEMENT.x, y: 0.0085, z: TORII_PLACEMENT.z - 1.65, w: 1.35, d: 1.35, yaw: 0 },
    { x: TORII_PLACEMENT.x, y: 0.0085, z: TORII_PLACEMENT.z + 1.65, w: 1.35, d: 1.35, yaw: 0 },
  );

  const aoTex = trackTex(createLandmarkAoTexture());
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: aoTex,
      color: 0x0b0f17,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const aoQuadGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  aoQuadGeo.rotateX(-Math.PI / 2);
  const aoInst = new THREE.InstancedMesh(aoQuadGeo, aoMat, aoEntries.length);
  aoInst.name = 'City2LandmarkAoDecals';
  aoInst.castShadow = false;
  aoInst.receiveShadow = false;
  aoInst.renderOrder = 1;
  const aoDummy = new THREE.Object3D();
  for (let i = 0; i < aoEntries.length; i += 1) {
    const e = aoEntries[i];
    aoDummy.position.set(e.x, e.y, e.z);
    aoDummy.rotation.set(0, e.yaw, 0);
    aoDummy.scale.set(e.w, 1, e.d);
    aoDummy.updateMatrix();
    aoInst.setMatrixAt(i, aoDummy.matrix);
  }
  aoInst.instanceMatrix.needsUpdate = true;
  aoInst.computeBoundingBox();
  aoInst.computeBoundingSphere();
  aoInst.frustumCulled = true;
  root.add(aoInst);
  ownedInstancedMeshes.push(aoInst);

  // =========================================================================
  // 2. ロード前すり抜け防止用の暫定コライダー事前登録（実ロード完了後に実行列 OBB で上書き）
  // =========================================================================
  const tempRef = new THREE.Object3D();
  for (const k of KONBINI_PLACEMENTS) {
    tempRef.position.set(k.x, k.baseY, k.z);
    tempRef.rotation.set(0, k.yaw, 0);
    tempRef.scale.set(1, 1, 1);
    if (k.id === KONBINI_NORTH_ID) {
      // PHASE 5-KONBINI1: 北通りコンビニは最初から外壁分割＋什器OBB＆店内歩行サーフェスを登録
      registerKonbiniNorthPhysics(tempRef, k.baseY);
    } else {
      registerColliderViaObjectMatrix(
        collisionWorld,
        colliderIds,
        `${k.id}__body`,
        tempRef,
        -4.3,
        4.3,
        -8.85,
        8.85,
        k.baseY,
        k.baseY + 3.5,
      );
    }
  }
  for (const s of STAND_PLACEMENTS) {
    tempRef.position.set(s.x, 0, s.z);
    tempRef.rotation.set(0, s.yaw, 0);
    tempRef.scale.set(1, 1, 1);
    registerColliderViaObjectMatrix(
      collisionWorld,
      colliderIds,
      s.id,
      tempRef,
      -2.18,
      2.18,
      -0.98,
      0.98,
      s.baseY,
      s.baseY + 2.35,
    );
  }
  for (const p of POSTBOX_PLACEMENTS) {
    tempRef.position.set(p.x, 0, p.z);
    tempRef.rotation.set(0, p.yaw, 0);
    tempRef.scale.set(1, 1, 1);
    registerColliderViaObjectMatrix(
      collisionWorld,
      colliderIds,
      p.id,
      tempRef,
      -0.46,
      0.46,
      -0.28,
      0.28,
      p.baseY,
      p.baseY + 1.36,
    );
  }
  for (const c of CHERRY_TREE_PLACEMENTS) {
    tempRef.position.set(c.x, 0, c.z);
    tempRef.rotation.set(0, c.yaw, 0);
    tempRef.scale.set(1, 1, 1);
    registerColliderViaObjectMatrix(
      collisionWorld,
      colliderIds,
      c.id,
      tempRef,
      -0.26,
      0.26,
      -0.26,
      0.26,
      c.baseY,
      c.baseY + 3.2,
    );
  }
  for (const l of STONE_LANTERN_PLACEMENTS) {
    tempRef.position.set(l.x, 0, l.z);
    tempRef.rotation.set(0, l.yaw, 0);
    tempRef.scale.set(1, 1, 1);
    registerColliderViaObjectMatrix(
      collisionWorld,
      colliderIds,
      l.id,
      tempRef,
      -0.36,
      0.36,
      -0.36,
      0.36,
      l.baseY,
      l.baseY + 1.75,
    );
  }
  tempRef.position.set(TEMPLE_PLACEMENT.x, 0, TEMPLE_PLACEMENT.z);
  tempRef.rotation.set(0, TEMPLE_PLACEMENT.yaw, 0);
  tempRef.scale.set(1, 1, 1);
  registerColliderViaObjectMatrix(
    collisionWorld,
    colliderIds,
    TEMPLE_PLACEMENT.id,
    tempRef,
    -3.4,
    3.4,
    -3.9,
    3.9,
    0,
    12.8,
  );
  // 鳥居の左右柱のみ個別 OBB（中央 ~2.7m は鳥居くぐり通行可能）
  tempRef.position.set(TORII_PLACEMENT.x, 0, TORII_PLACEMENT.z);
  tempRef.rotation.set(0, TORII_PLACEMENT.yaw, 0);
  tempRef.scale.set(1, 1, 1);
  registerColliderViaObjectMatrix(
    collisionWorld,
    colliderIds,
    `${TORII_PLACEMENT.id}_pillar_l`,
    tempRef,
    -2.05,
    -1.25,
    -0.46,
    0.46,
    0,
    5.4,
  );
  registerColliderViaObjectMatrix(
    collisionWorld,
    colliderIds,
    `${TORII_PLACEMENT.id}_pillar_r`,
    tempRef,
    1.25,
    2.05,
    -0.46,
    0.46,
    0,
    5.4,
  );

  const applyEmissives = (factor: number): void => {
    for (let i = 0; i < trackedEmissives.length; i += 1) {
      const e = trackedEmissives[i];
      const intensity = e.dayIntensity + (e.nightIntensity - e.dayIntensity) * factor;
      if (intensity > 0.005) {
        e.mat.emissive.copy(e.color);
        e.mat.emissiveIntensity = intensity;
      } else {
        e.mat.emissive.copy(UNLIT_COLOR);
        e.mat.emissiveIntensity = 0;
      }
    }
  };

  // =========================================================================
  // 3. 遠景ランドマーク：富士山（大気遠近法カスタムユニフォーム・天候＆時間帯連動・1 DC）
  // =========================================================================
  const fujiState: {
    uniforms: FujiShaderUniforms | null;
    baseMat: THREE.MeshStandardMaterial | null;
  } = { uniforms: null, baseMat: null };
  const fujiColorScratch = new THREE.Color();

  const loadMountFuji = async (): Promise<void> => {
    try {
      const gltf = await gltfLoader.loadAsync(FUJI_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: false,
        clampMetalnessMax: 0.0,
        minRoughness: 0.92,
        envMapIntensity: 0.32,
      });

      const rawBox = new THREE.Box3().setFromObject(template);
      const rawCenter = new THREE.Vector3();
      rawBox.getCenter(rawCenter);

      // 広域 DEM 裾野が市街地・西側新都心 (Z > -230) へ一切侵入せず、
      // 都市景観軸（北西方向）の遠景で雄大な冠雪シルエットを仰ぎ見られる実寸遠景配置
      const scaleXZ = 0.038;
      const scaleY = 0.095;
      const baseWorldY = -6.0;
      const peakWorldY = baseWorldY + (rawBox.max.y - rawBox.min.y) * scaleY;

      const uniforms: FujiShaderUniforms = {
        uFujiFogColor: { value: new THREE.Color(0xc6e2fb) },
        uFujiHazeMin: { value: 0.22 },
        uFujiHazeMax: { value: 0.58 },
        uFujiLightScale: { value: 1.0 },
        uFujiHeightMin: { value: baseWorldY + 12.0 },
        uFujiHeightMax: { value: peakWorldY },
      };
      fujiState.uniforms = uniforms;

      template.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
          // 都市 FogExp2 による完全白飛び・消失を回避し、富士山専用の大気遠近法＋天候霞で調和させる
          mat.fog = false;
          mat.side = THREE.FrontSide;
          fujiState.baseMat = mat;
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uFujiFogColor = uniforms.uFujiFogColor;
            shader.uniforms.uFujiHazeMin = uniforms.uFujiHazeMin;
            shader.uniforms.uFujiHazeMax = uniforms.uFujiHazeMax;
            shader.uniforms.uFujiLightScale = uniforms.uFujiLightScale;
            shader.uniforms.uFujiHeightMin = uniforms.uFujiHeightMin;
            shader.uniforms.uFujiHeightMax = uniforms.uFujiHeightMax;

            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>
                varying float vFujiWorldY;`,
              )
              .replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
                vFujiWorldY = (modelMatrix * vec4(transformed, 1.0)).y;`,
              );

            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
                uniform vec3 uFujiFogColor;
                uniform float uFujiHazeMin;
                uniform float uFujiHazeMax;
                uniform float uFujiLightScale;
                uniform float uFujiHeightMin;
                uniform float uFujiHeightMax;
                varying float vFujiWorldY;`,
              )
              .replace(
                '#include <dithering_fragment>',
                `float fujiAlt = clamp((vFujiWorldY - uFujiHeightMin) / max(1.0, uFujiHeightMax - uFujiHeightMin), 0.0, 1.0);
                float fujiHaze = mix(uFujiHazeMax, uFujiHazeMin, pow(fujiAlt, 0.72));
                vec3 fujiLit = gl_FragColor.rgb * uFujiLightScale;
                gl_FragColor.rgb = mix(fujiLit, uFujiFogColor, clamp(fujiHaze, 0.0, 0.99));
                #include <dithering_fragment>`,
              );
          };
          mat.customProgramCacheKey = () => 'city2-mt-fuji-atmosphere-v1';
          mat.needsUpdate = true;
        }
      });

      const fujiModel = template.clone(true);
      fujiModel.scale.set(scaleXZ, scaleY, scaleXZ);
      fujiModel.position.set(
        -rawCenter.x * scaleXZ,
        baseWorldY - rawBox.min.y * scaleY,
        -rawCenter.z * scaleXZ,
      );

      const holder = new THREE.Group();
      holder.name = 'City2MountFujiBackdrop';
      holder.position.set(-680, 0, -1380);
      holder.rotation.y = 0.24;
      holder.add(fujiModel);
      root.add(holder);
    } catch (err: unknown) {
      console.warn('[City2] Failed to load Mount Fuji GLB:', err);
    }
  };

  // =========================================================================
  // 4. コンビニ（convenience_store.glb）
  //    - 南通り（city2_konbini_south）: 従来どおり外観専用・scale 0.78・1枚OBBを完全保護
  //    - 北通り（city2_konbini_north / PHASE 5-KONBINI1）:
  //      外観常時表示＋店内什器28m距離カリング＋実GLB自動ドア分離スライド＋透過店舗ガラス＋分割OBB＆歩行サーフェス
  // =========================================================================
  const loadConvenienceStores = async (): Promise<void> => {
    try {
      const gltf = await gltfLoader.loadAsync(KONBINI_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: true,
        clampMetalnessMax: 0.22,
        minRoughness: 0.45,
        envMapIntensity: 0.84,
      });

      const rawBox = new THREE.Box3().setFromObject(template);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      if (rawSize.y < 1e-4) return;

      const coreCenterX = KONBINI_NORTH_TRANSFORM.coreCenterX; // -2.9
      const coreCenterZ = KONBINI_NORTH_TRANSFORM.coreCenterZ; // -16.85

      // 夜間・店内発光対象（看板帯 MaterialView18_6・店内蛍光灯 MaterialView18_8・飲料ケース MaterialView18_12）を登録
      const seenNightMats = new Set<THREE.Material>();
      template.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial) || seenNightMats.has(mat)) continue;
          seenNightMats.add(mat);
          if (mat.name === 'MaterialView18_6' || mat.name === 'MaterialView18_18') {
            trackedEmissives.push({
              mat,
              color: WARM_KONBINI_GLOW,
              dayIntensity: 0.06,
              nightIntensity: 0.94,
            });
          } else if (mat.name === 'MaterialView18_8') {
            // 24時間コンビニの天井蛍光灯パネル（昼も穏やかに点灯・夜間は明るく売場を演出）
            trackedEmissives.push({
              mat,
              color: WARM_KONBINI_GLOW,
              dayIntensity: 0.42,
              nightIntensity: 1.05,
            });
          } else if (mat.name === 'MaterialView18_12') {
            // 店内飲料冷蔵ケース発光
            trackedEmissives.push({
              mat,
              color: WARM_KONBINI_GLOW,
              dayIntensity: 0.22,
              nightIntensity: 0.78,
            });
          }
        }
      });
      applyEmissives(currentNightFactor);

      const konbiniGroup = new THREE.Group();
      konbiniGroup.name = 'City2ConvenienceStores';

      // --- A. 南通りコンビニ（city2_konbini_south）: 従来仕様・scale=0.78・1枚OBB完全保護 ---
      const southPlacement = KONBINI_PLACEMENTS.find(
        (p) => p.id !== KONBINI_NORTH_ID,
      );
      if (southPlacement) {
        const southScale = 0.78;
        const southNormMatrix = new THREE.Matrix4().compose(
          new THREE.Vector3(
            -coreCenterX * southScale,
            -rawBox.min.y * southScale,
            -coreCenterZ * southScale,
          ),
          new THREE.Quaternion(),
          new THREE.Vector3(southScale, southScale, southScale),
        );
        const southBuckets = bakeAndMergeByMaterial(template, southNormMatrix);
        const southGroup = new THREE.Group();
        southGroup.name = 'City2KonbiniSouthExterior';
        southGroup.position.set(
          southPlacement.x,
          southPlacement.baseY,
          southPlacement.z,
        );
        southGroup.rotation.y = southPlacement.yaw;

        for (const bucket of southBuckets) {
          trackGeo(bucket.geometry);
          const mesh = new THREE.Mesh(bucket.geometry, bucket.material);
          mesh.castShadow = false;
          mesh.receiveShadow = true;
          mesh.frustumCulled = true;
          southGroup.add(mesh);
        }
        konbiniGroup.add(southGroup);

        const wallMinX = (-8.4 - coreCenterX) * southScale;
        const wallMaxX = (2.6 - coreCenterX) * southScale;
        const wallMinZ = (-28.2 - coreCenterZ) * southScale;
        const wallMaxZ = (-5.5 - coreCenterZ) * southScale;
        const wallHeight = rawSize.y * southScale;
        registerColliderViaObjectMatrix(
          collisionWorld,
          colliderIds,
          `${southPlacement.id}__body`,
          southGroup,
          wallMinX,
          wallMaxX,
          wallMinZ,
          wallMaxZ,
          southPlacement.baseY,
          southPlacement.baseY + wallHeight,
        );
      }

      // --- B. 北通りコンビニ（city2_konbini_north / PHASE 5-KONBINI1）: 入店可能・自動ドア・28m内装カリング ---
      const northPlacement = KONBINI_PLACEMENTS.find(
        (p) => p.id === KONBINI_NORTH_ID,
      );
      if (northPlacement) {
        const scaleXZ = KONBINI_NORTH_TRANSFORM.scaleXZ;
        const scaleY = KONBINI_NORTH_TRANSFORM.scaleY;
        const northNormMatrix = new THREE.Matrix4().compose(
          new THREE.Vector3(
            -coreCenterX * scaleXZ,
            -rawBox.min.y * scaleY,
            -coreCenterZ * scaleXZ,
          ),
          new THREE.Quaternion(),
          new THREE.Vector3(scaleXZ, scaleY, scaleXZ),
        );

        // 透過店舗ガラス（正面窓 _3DGeom318・自動ドアガラス _3DGeom311 用、transmission=0・追加テクスチャ0）
        const storefrontGlassMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xcbe8ff,
            transparent: true,
            opacity: 0.28,
            roughness: 0.14,
            metalness: 0.08,
            depthWrite: false,
            side: THREE.DoubleSide,
            envMapIntensity: 0.92,
          }),
        );

        // 左右自動ドア葉を元蝶番（90°内開き状態）から開口面裏トラック（raw Z=-8.125）の閉状態へ整列する行列
        const doorSpec = KONBINI_NORTH_DOOR_SPEC;
        const leftDoorAlignRaw = new THREE.Matrix4()
          .makeTranslation(doorSpec.leftClosedAnchorRawX, 0, doorSpec.closedTrackRawZ)
          .multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2))
          .multiply(
            new THREE.Matrix4().makeTranslation(
              -doorSpec.leftHingeRawX,
              0,
              -doorSpec.leftHingeRawZ,
            ),
          );
        const rightDoorAlignRaw = new THREE.Matrix4()
          .makeTranslation(doorSpec.rightClosedAnchorRawX, 0, doorSpec.closedTrackRawZ)
          .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))
          .multiply(
            new THREE.Matrix4().makeTranslation(
              -doorSpec.rightHingeRawX,
              0,
              -doorSpec.rightHingeRawZ,
            ),
          );

        const leftDoorBakeMatrix = new THREE.Matrix4().multiplyMatrices(
          northNormMatrix,
          leftDoorAlignRaw,
        );
        const rightDoorBakeMatrix = new THREE.Matrix4().multiplyMatrices(
          northNormMatrix,
          rightDoorAlignRaw,
        );

        const exteriorBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
        const interiorBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
        const doorLeftBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
        const doorRightBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

        const meshBox = new THREE.Box3();
        const combined = new THREE.Matrix4();

        const pushToBucket = (
          map: Map<THREE.Material, THREE.BufferGeometry[]>,
          mat: THREE.Material,
          geo: THREE.BufferGeometry,
        ): void => {
          const list = map.get(mat);
          if (list) {
            list.push(geo);
          } else {
            map.set(mat, [geo]);
          }
        };

        template.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
          const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          if (!origMat) return;

          meshBox.setFromObject(obj);
          const rawCenterX = (meshBox.min.x + meshBox.max.x) * 0.5;
          const role = classifyKonbiniNorthMesh(
            obj.name || '',
            rawCenterX,
            meshBox.min.z,
            meshBox.max.z,
          );
          if (role === 'hidden_backroom' || role === 'replaced_fixture') return;

          const targetMat = isKonbiniNorthGlassPaneMeshName(obj.name || '')
            ? storefrontGlassMat
            : origMat;

          const baseMatrix =
            role === 'door_left'
              ? leftDoorBakeMatrix
              : role === 'door_right'
                ? rightDoorBakeMatrix
                : northNormMatrix;
          combined.multiplyMatrices(baseMatrix, obj.matrixWorld);

          const baked = obj.geometry.clone();
          baked.applyMatrix4(combined);
          if (combined.determinant() < 0) {
            flipGeometryWinding(baked);
            baked.computeVertexNormals();
          }

          if (role === 'door_left') {
            pushToBucket(doorLeftBuckets, targetMat, baked);
          } else if (role === 'door_right') {
            pushToBucket(doorRightBuckets, targetMat, baked);
          } else if (role === 'interior') {
            pushToBucket(interiorBuckets, targetMat, baked);
          } else {
            pushToBucket(exteriorBuckets, targetMat, baked);
          }
        });

        const buildMergedGroup = (
          groupName: string,
          buckets: Map<THREE.Material, THREE.BufferGeometry[]>,
        ): THREE.Group => {
          const grp = new THREE.Group();
          grp.name = groupName;
          for (const [material, geos] of buckets.entries()) {
            const geo = trackGeo(
              geos.length === 1 ? geos[0] : mergeSimpleGeometries(geos, true),
            );
            geo.computeBoundingBox();
            geo.computeBoundingSphere();
            const mesh = new THREE.Mesh(geo, material);
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            mesh.frustumCulled = true;
            if (material === storefrontGlassMat) {
              mesh.renderOrder = 2;
            }
            grp.add(mesh);
          }
          return grp;
        };

        const northRoot = new THREE.Group();
        northRoot.name = 'City2KonbiniNorthFlagship';
        northRoot.position.set(
          northPlacement.x,
          northPlacement.baseY,
          northPlacement.z,
        );
        northRoot.rotation.y = northPlacement.yaw;

        const extGroup = buildMergedGroup('KonbiniNorthExterior', exteriorBuckets);
        const intGroup = buildMergedGroup('KonbiniNorthInterior', interiorBuckets);
        const doorLeftGroup = buildMergedGroup('KonbiniNorthDoorLeft', doorLeftBuckets);
        const doorRightGroup = buildMergedGroup('KonbiniNorthDoorRight', doorRightBuckets);

        intGroup.visible = konbiniNorthState.interiorVisible;
        const slideNow =
          KONBINI_NORTH_DOOR_SPEC.slideDistanceNormX * konbiniNorthState.doorOpen01;
        doorLeftGroup.position.x = -slideNow;
        doorRightGroup.position.x = slideNow;

        // 軽量店内照明（影なし・常設・28m以遠は intensity=0 でシェーダ再コンパイル回避）
        const indoorLight = new THREE.PointLight(0xfff7ea, 0, 14, 1.5);
        indoorLight.position.set(0.0, 2.75, 2.2);
        indoorLight.castShadow = false;
        northRoot.add(indoorLight);

        northRoot.add(extGroup);
        northRoot.add(intGroup);
        northRoot.add(doorLeftGroup);
        northRoot.add(doorRightGroup);
        konbiniGroup.add(northRoot);

        konbiniNorthInteriorGroup = intGroup;
        konbiniNorthDoorLeftGroup = doorLeftGroup;
        konbiniNorthDoorRightGroup = doorRightGroup;
        konbiniNorthInteriorLight = indoorLight;
        syncKonbiniNorthLightIntensity();
        syncKonbiniNorthClerk();

        // 実 Object3D の matrixWorld を基準に外壁分割＋店内什器OBB（ATM・冷蔵ケース・買い物カゴ含む）＆店内歩行サーフェスを確定同期
        root.add(konbiniGroup);
        registerKonbiniNorthPhysics(northRoot, northPlacement.baseY);

        // PHASE 5-ATM1: 北通りコンビニ店内 ATM コーナー設置（28m内装距離カリング連動・castShadow=false・追加テクスチャ0）
        void (async () => {
          try {
            const atmGltf = await gltfLoader.loadAsync(KONBINI_ATM_GLB_URL);
            if (isDisposed) return;
            const atmModel = atmGltf.scene;
            loadedTemplates.push(atmModel);
            sanitizeLandmarkMaterials(atmModel, anisotropy, {
              receiveShadow: true,
              clampMetalnessMax: 0.45,
              minRoughness: 0.32,
              envMapIntensity: 0.85,
            });
            atmModel.updateMatrixWorld(true);

            const atmBox = new THREE.Box3().setFromObject(atmModel);
            const atmSize = new THREE.Vector3();
            const atmCenter = new THREE.Vector3();
            atmBox.getSize(atmSize);
            atmBox.getCenter(atmCenter);

            const safeHeight = atmSize.y > 0.001 ? atmSize.y : 1;
            const normScale = KONBINI_NORTH_ATM_SPEC.targetHeightMeters / safeHeight;

            atmModel.scale.multiplyScalar(normScale);
            atmModel.position.set(
              -atmCenter.x * normScale,
              -atmBox.min.y * normScale,
              -atmCenter.z * normScale,
            );

            const atmWrapper = new THREE.Group();
            atmWrapper.name = 'KonbiniNorthAtmCorner';
            atmWrapper.position.set(
              KONBINI_NORTH_ATM_SPEC.localX,
              KONBINI_NORTH_ATM_SPEC.localY,
              KONBINI_NORTH_ATM_SPEC.localZ,
            );
            atmWrapper.rotation.y = KONBINI_NORTH_ATM_SPEC.localYaw;
            atmWrapper.add(atmModel);
            intGroup.add(atmWrapper);
          } catch (atmErr: unknown) {
            console.warn('[City2] Failed to load atm_6_mb_lite.glb:', atmErr);
          }
        })();

        // PHASE 5-KONBINI2: 業務用3ドア冷蔵ケース（triple_door_commercial_refrigerator_lite.glb）
        // 28m内装カリング配下・Box3実頂点下端を店内床面 Y=0.196m (world 0.321m) に 0mm 接地
        void (async () => {
          try {
            const coolerGltf = await gltfLoader.loadAsync(KONBINI_COOLER_GLB_URL);
            if (isDisposed) return;
            const coolerModel = coolerGltf.scene;
            loadedTemplates.push(coolerModel);
            sanitizeLandmarkMaterials(coolerModel, anisotropy, {
              receiveShadow: true,
              clampMetalnessMax: 0.35,
              minRoughness: 0.28,
              envMapIntensity: 0.85,
            });

            const coolerBox = computePreciseVertexBounds(coolerModel);
            const coolerSize = new THREE.Vector3();
            const coolerCenter = new THREE.Vector3();
            coolerBox.getSize(coolerSize);
            coolerBox.getCenter(coolerCenter);
            if (coolerSize.x < 1e-4 || coolerSize.y < 1e-4 || coolerSize.z < 1e-4) {
              return;
            }

            const sx = KONBINI_NORTH_COOLER_SPEC.targetWidthMeters / coolerSize.x;
            const sy = KONBINI_NORTH_COOLER_SPEC.targetHeightMeters / coolerSize.y;
            const sz = KONBINI_NORTH_COOLER_SPEC.targetDepthMeters / coolerSize.z;

            coolerModel.scale.set(sx, sy, sz);
            coolerModel.position.set(
              -coolerCenter.x * sx,
              -coolerBox.min.y * sy,
              -coolerCenter.z * sz,
            );

            const coolerWrapper = new THREE.Group();
            coolerWrapper.name = 'KonbiniNorthTripleDoorCooler';
            coolerWrapper.position.set(
              KONBINI_NORTH_COOLER_SPEC.localX,
              KONBINI_NORTH_COOLER_SPEC.localY,
              KONBINI_NORTH_COOLER_SPEC.localZ,
            );
            coolerWrapper.rotation.y = KONBINI_NORTH_COOLER_SPEC.localYaw;
            coolerWrapper.add(coolerModel);
            intGroup.add(coolerWrapper);
          } catch (coolerErr: unknown) {
            console.warn(
              '[City2] Failed to load triple_door_commercial_refrigerator_lite.glb:',
              coolerErr,
            );
          }
        })();

        // PHASE 5-KONBINI2: リアルレジ（cash_register_lite.glb）2台（ジオメトリ/マテリアル共有・天板 Y=0.980m に 0mm 接地）
        void (async () => {
          try {
            const regGltf = await gltfLoader.loadAsync(KONBINI_REGISTER_GLB_URL);
            if (isDisposed) return;
            const regTemplate = regGltf.scene;
            loadedTemplates.push(regTemplate);
            sanitizeLandmarkMaterials(regTemplate, anisotropy, {
              receiveShadow: true,
              clampMetalnessMax: 0.5,
              minRoughness: 0.28,
              envMapIntensity: 0.85,
            });

            const regBox = computePreciseVertexBounds(regTemplate);
            const regSize = new THREE.Vector3();
            const regCenter = new THREE.Vector3();
            regBox.getSize(regSize);
            regBox.getCenter(regCenter);
            if (regSize.y < 1e-4) return;

            for (let i = 0; i < KONBINI_NORTH_REGISTER_SPECS.length; i += 1) {
              const spec = KONBINI_NORTH_REGISTER_SPECS[i];
              const instance = regTemplate.clone(true);
              const s = spec.targetScale;
              instance.scale.setScalar(s);
              instance.position.set(
                -regCenter.x * s,
                -regBox.min.y * s,
                -regCenter.z * s,
              );

              const regWrapper = new THREE.Group();
              regWrapper.name = `KonbiniNorthCashRegister_${i}`;
              regWrapper.position.set(spec.localX, spec.localY, spec.localZ);
              regWrapper.rotation.y = spec.localYaw;
              regWrapper.add(instance);
              intGroup.add(regWrapper);
            }
          } catch (regErr: unknown) {
            console.warn(
              '[City2] Failed to load cash_register_lite.glb:',
              regErr,
            );
          }
        })();

        // PHASE 5-KONBINI2: 買い物カゴ（3d_shopping_basket_lite.glb）4個を 1 DC InstancedMesh で共有配置
        // 床置き3個は床面 Y=0.196m (world 0.321m)・カウンター上1個は天板 Y=0.980m (world 1.105m) に 0mm 接地
        void (async () => {
          try {
            const basketGltf = await gltfLoader.loadAsync(KONBINI_BASKET_GLB_URL);
            if (isDisposed) return;
            const basketTemplate = basketGltf.scene;
            loadedTemplates.push(basketTemplate);
            sanitizeLandmarkMaterials(basketTemplate, anisotropy, {
              receiveShadow: true,
              clampMetalnessMax: 0.15,
              minRoughness: 0.38,
              envMapIntensity: 0.8,
            });

            const basketBox = computePreciseVertexBounds(basketTemplate);
            const basketSize = new THREE.Vector3();
            const basketCenter = new THREE.Vector3();
            basketBox.getSize(basketSize);
            basketBox.getCenter(basketCenter);
            if (basketSize.y < 1e-4) return;

            const s = KONBINI_NORTH_BASKET_SCALE;
            const normMatrix = new THREE.Matrix4().compose(
              new THREE.Vector3(
                -basketCenter.x * s,
                -basketBox.min.y * s,
                -basketCenter.z * s,
              ),
              new THREE.Quaternion(),
              new THREE.Vector3(s, s, s),
            );
            const buckets = bakeAndMergeByMaterial(basketTemplate, normMatrix);
            const basketGroup = new THREE.Group();
            basketGroup.name = 'KonbiniNorthShoppingBaskets';
            const dummy = new THREE.Object3D();

            for (const bucket of buckets) {
              trackGeo(bucket.geometry);
              const inst = new THREE.InstancedMesh(
                bucket.geometry,
                bucket.material,
                KONBINI_NORTH_BASKET_SPECS.length,
              );
              inst.castShadow = false;
              inst.receiveShadow = true;
              inst.frustumCulled = true;
              for (let i = 0; i < KONBINI_NORTH_BASKET_SPECS.length; i += 1) {
                const spec = KONBINI_NORTH_BASKET_SPECS[i];
                dummy.position.set(spec.localX, spec.localY, spec.localZ);
                dummy.rotation.set(0, spec.localYaw, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                inst.setMatrixAt(i, dummy.matrix);
              }
              inst.instanceMatrix.needsUpdate = true;
              inst.computeBoundingBox();
              inst.computeBoundingSphere();
              basketGroup.add(inst);
              ownedInstancedMeshes.push(inst);
            }
            intGroup.add(basketGroup);
          } catch (basketErr: unknown) {
            console.warn(
              '[City2] Failed to load 3d_shopping_basket_lite.glb:',
              basketErr,
            );
          }
        })();
        return;
      }

      root.add(konbiniGroup);
    } catch (err: unknown) {
      console.warn('[City2] Failed to load convenience_store.glb:', err);
    }
  };

  // =========================================================================
  // 5. 売店・キオスク（convenience_store_stand.glb — 2基 InstancedMesh 共有）
  // =========================================================================
  const loadConvenienceStands = async (): Promise<void> => {
    try {
      const gltf = await gltfLoader.loadAsync(STAND_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: true,
        clampMetalnessMax: 0.2,
        minRoughness: 0.48,
        envMapIntensity: 0.82,
      });

      const rawBox = new THREE.Box3().setFromObject(template);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);
      if (rawSize.y < 1e-4) return;

      // 元 GLB のカウンター開放面 (-Z) をローカル +Z へ回転補正し、実高 2.35m へ正規化
      const scale = 2.35 / rawSize.y;
      const normMatrix = new THREE.Matrix4()
        .makeRotationY(Math.PI)
        .multiply(
          new THREE.Matrix4().compose(
            new THREE.Vector3(-rawCenter.x * scale, -rawBox.min.y * scale, -rawCenter.z * scale),
            new THREE.Quaternion(),
            new THREE.Vector3(scale, scale, scale),
          ),
        );

      const mergedBuckets = bakeAndMergeByMaterial(template, normMatrix);
      const standGroup = new THREE.Group();
      standGroup.name = 'City2ConvenienceStands';
      const dummy = new THREE.Object3D();

      const normBounds = new THREE.Box3();
      for (const bucket of mergedBuckets) {
        trackGeo(bucket.geometry);
        if (bucket.geometry.boundingBox) {
          normBounds.union(bucket.geometry.boundingBox);
        }
        const inst = new THREE.InstancedMesh(
          bucket.geometry,
          bucket.material,
          STAND_PLACEMENTS.length,
        );
        inst.castShadow = false;
        inst.receiveShadow = true;
        for (let i = 0; i < STAND_PLACEMENTS.length; i += 1) {
          const s = STAND_PLACEMENTS[i];
          dummy.position.set(s.x, s.baseY, s.z);
          dummy.rotation.set(0, s.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        inst.frustumCulled = true;
        standGroup.add(inst);
        ownedInstancedMeshes.push(inst);
      }

      const colliderRef = new THREE.Object3D();
      standGroup.add(colliderRef);
      for (const s of STAND_PLACEMENTS) {
        colliderRef.position.set(s.x, s.baseY, s.z);
        colliderRef.rotation.set(0, s.yaw, 0);
        colliderRef.scale.set(1, 1, 1);
        registerColliderViaObjectMatrix(
          collisionWorld,
          colliderIds,
          s.id,
          colliderRef,
          normBounds.min.x * 0.94,
          normBounds.max.x * 0.94,
          normBounds.min.z * 0.94,
          normBounds.max.z * 0.94,
          s.baseY,
          s.baseY + normBounds.max.y,
        );
      }
      standGroup.remove(colliderRef);
      root.add(standGroup);
    } catch (err: unknown) {
      console.warn('[City2] Failed to load convenience_store_stand.glb:', err);
    }
  };

  // =========================================================================
  // 6. 赤い郵便ポスト（japanese_red_post_box.glb — 8基・1 DC InstancedMesh 共有）
  // =========================================================================
  const loadRedPostBoxes = async (): Promise<void> => {
    try {
      const gltf = await gltfLoader.loadAsync(POSTBOX_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: true,
        clampMetalnessMax: 0.35,
        minRoughness: 0.34,
        envMapIntensity: 0.85,
      });

      const rawBox = new THREE.Box3().setFromObject(template);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);
      if (rawSize.y < 1e-4) return;

      // 郵便差出箱13号 実寸高 1.36m（投函口 +Z は歩道側向き）
      const scale = 1.36 / rawSize.y;
      const normMatrix = new THREE.Matrix4().compose(
        new THREE.Vector3(-rawCenter.x * scale, -rawBox.min.y * scale, -rawCenter.z * scale),
        new THREE.Quaternion(),
        new THREE.Vector3(scale, scale, scale),
      );

      const mergedBuckets = bakeAndMergeByMaterial(template, normMatrix);
      const postGroup = new THREE.Group();
      postGroup.name = 'City2JapanesePostBoxes';
      const dummy = new THREE.Object3D();
      const normBounds = new THREE.Box3();
      const postInsts: THREE.InstancedMesh[] = [];

      for (const bucket of mergedBuckets) {
        trackGeo(bucket.geometry);
        if (bucket.geometry.boundingBox) {
          normBounds.union(bucket.geometry.boundingBox);
        }
        const inst = new THREE.InstancedMesh(
          bucket.geometry,
          bucket.material,
          POSTBOX_PLACEMENTS.length,
        );
        inst.castShadow = false;
        inst.receiveShadow = true;

        for (let i = 0; i < POSTBOX_PLACEMENTS.length; i += 1) {
          const p = POSTBOX_PLACEMENTS[i];
          dummy.position.set(p.x, p.baseY, p.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        inst.frustumCulled = true;
        postGroup.add(inst);
        ownedInstancedMeshes.push(inst);
        postInsts.push(inst);
      }

      const colliderRef = new THREE.Object3D();
      postGroup.add(colliderRef);
      for (const p of POSTBOX_PLACEMENTS) {
        colliderRef.position.set(p.x, p.baseY, p.z);
        colliderRef.rotation.set(0, p.yaw, 0);
        colliderRef.scale.set(1, 1, 1);
        registerColliderViaObjectMatrix(
          collisionWorld,
          colliderIds,
          p.id,
          colliderRef,
          normBounds.min.x * 0.92,
          normBounds.max.x * 0.92,
          normBounds.min.z * 0.92,
          normBounds.max.z * 0.92,
          p.baseY,
          p.baseY + normBounds.max.y,
        );
      }
      postGroup.remove(colliderRef);
      root.add(postGroup);

      if (options.propImpactSystem && postInsts.length > 0) {
        for (let i = 0; i < POSTBOX_PLACEMENTS.length; i += 1) {
          const p = POSTBOX_PLACEMENTS[i];
          const parts = postInsts.map((mesh) => ({ mesh, index: i }));
          options.propImpactSystem.registerProp({
            colliderId: p.id,
            category: 'postbox',
            tier: 'medium',
            kind: 'pole_fall',
            pivotX: p.x,
            pivotY: p.baseY,
            pivotZ: p.z,
            heightMeters: 1.36,
            instancedParts: parts,
          });
        }
      }
    } catch (err: unknown) {
      console.warn('[City2] Failed to load japanese_red_post_box.glb:', err);
    }
  };

  // =========================================================================
  // 7. 桜の木（japanese_cherry_tree_low-poly.glb — 18本・7 DC InstancedMesh 共有）
  // =========================================================================
  const loadCherryTrees = async (): Promise<void> => {
    try {
      const gltf = await gltfLoader.loadAsync(CHERRY_TREE_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      // 花びら BLEND を alphaTest 切り抜きへ変換して描画順破綻＆オーバードローを解消
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: true,
        clampMetalnessMax: 0.02,
        minRoughness: 0.78,
        envMapIntensity: 0.80,
        cutoutBlendAlpha: true,
      });

      // 雨天時の自然な湿り表現を WeatherController へ登録
      const regVeg = new Set<THREE.Material>();
      template.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial && !regVeg.has(mat)) {
            regVeg.add(mat);
            options.onVegetationMaterialReady?.(mat);
          }
        }
      });

      const rawBox = new THREE.Box3().setFromObject(template);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      if (rawSize.y < 1e-4) return;

      // 実測幹根元中心 (Y < 0.5m: cx=0.316, cz=0.486) を原点揃えにし、幹とコライダーを厳密一致
      const trunkCenterX = 0.316;
      const trunkCenterZ = 0.486;
      const baseScale = 6.3 / rawSize.y; // 基準樹高 6.3m（個体差 0.92..1.14 → 5.8..7.2m）
      const normMatrix = new THREE.Matrix4().compose(
        new THREE.Vector3(
          -trunkCenterX * baseScale,
          -rawBox.min.y * baseScale,
          -trunkCenterZ * baseScale,
        ),
        new THREE.Quaternion(),
        new THREE.Vector3(baseScale, baseScale, baseScale),
      );

      const mergedBuckets = bakeAndMergeByMaterial(template, normMatrix);
      const cherryGroup = new THREE.Group();
      cherryGroup.name = 'City2JapaneseCherryTrees';
      const dummy = new THREE.Object3D();

      for (const bucket of mergedBuckets) {
        trackGeo(bucket.geometry);
        const inst = new THREE.InstancedMesh(
          bucket.geometry,
          bucket.material,
          CHERRY_TREE_PLACEMENTS.length,
        );
        inst.castShadow = false;
        inst.receiveShadow = true;

        for (let i = 0; i < CHERRY_TREE_PLACEMENTS.length; i += 1) {
          const c = CHERRY_TREE_PLACEMENTS[i];
          const sc = c.scale ?? 1.0;
          dummy.position.set(c.x, c.baseY, c.z);
          dummy.rotation.set(0, c.yaw, 0);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        inst.frustumCulled = true;
        cherryGroup.add(inst);
        ownedInstancedMeshes.push(inst);
      }

      // 幹のみ極小 OBB（枝葉での引っかかり防止・既存 vegetationSystem.ts と同一仕様）
      const colliderRef = new THREE.Object3D();
      cherryGroup.add(colliderRef);
      for (const c of CHERRY_TREE_PLACEMENTS) {
        const sc = c.scale ?? 1.0;
        const trunkHalf = 0.25 * sc;
        colliderRef.position.set(c.x, c.baseY, c.z);
        colliderRef.rotation.set(0, c.yaw, 0);
        colliderRef.scale.set(1, 1, 1);
        registerColliderViaObjectMatrix(
          collisionWorld,
          colliderIds,
          c.id,
          colliderRef,
          -trunkHalf,
          trunkHalf,
          -trunkHalf,
          trunkHalf,
          c.baseY,
          c.baseY + 3.2,
        );
      }
      cherryGroup.remove(colliderRef);
      root.add(cherryGroup);
    } catch (err: unknown) {
      console.warn('[City2] Failed to load japanese_cherry_tree_low-poly.glb:', err);
    }
  };

  // =========================================================================
  // 8. 石灯籠（japanese_stone_lantern.glb — 8基・4 DC InstancedMesh 共有・夜間温発光）
  // =========================================================================
  const loadStoneLanterns = async (): Promise<void> => {
    try {
      const gltf = await gltfLoader.loadAsync(STONE_LANTERN_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: true,
        clampMetalnessMax: 0.08,
        minRoughness: 0.72,
        envMapIntensity: 0.80,
      });

      // 火袋の和紙マテリアル（paper）を夜間温発光へ連動
      const seenPaper = new Set<THREE.Material>();
      template.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (
            mat instanceof THREE.MeshStandardMaterial &&
            !seenPaper.has(mat) &&
            mat.name.toLowerCase().includes('paper')
          ) {
            seenPaper.add(mat);
            trackedEmissives.push({
              mat,
              color: WARM_LANTERN_GLOW,
              dayIntensity: 0.02,
              nightIntensity: 1.35,
            });
          }
        }
      });
      applyEmissives(currentNightFactor);

      const rawBox = new THREE.Box3().setFromObject(template);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);
      if (rawSize.y < 1e-4) return;

      const scale = 1.75 / rawSize.y; // 実寸高 1.75m・幅 0.77m
      const normMatrix = new THREE.Matrix4().compose(
        new THREE.Vector3(-rawCenter.x * scale, -rawBox.min.y * scale, -rawCenter.z * scale),
        new THREE.Quaternion(),
        new THREE.Vector3(scale, scale, scale),
      );

      const mergedBuckets = bakeAndMergeByMaterial(template, normMatrix);
      const lanternGroup = new THREE.Group();
      lanternGroup.name = 'City2JapaneseStoneLanterns';
      const dummy = new THREE.Object3D();
      const normBounds = new THREE.Box3();
      const lanternInsts: THREE.InstancedMesh[] = [];

      for (const bucket of mergedBuckets) {
        trackGeo(bucket.geometry);
        if (bucket.geometry.boundingBox) {
          normBounds.union(bucket.geometry.boundingBox);
        }
        const inst = new THREE.InstancedMesh(
          bucket.geometry,
          bucket.material,
          STONE_LANTERN_PLACEMENTS.length,
        );
        inst.castShadow = false;
        inst.receiveShadow = true;

        for (let i = 0; i < STONE_LANTERN_PLACEMENTS.length; i += 1) {
          const l = STONE_LANTERN_PLACEMENTS[i];
          dummy.position.set(l.x, l.baseY, l.z);
          dummy.rotation.set(0, l.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        inst.frustumCulled = true;
        lanternGroup.add(inst);
        ownedInstancedMeshes.push(inst);
        lanternInsts.push(inst);
      }

      const colliderRef = new THREE.Object3D();
      lanternGroup.add(colliderRef);
      for (let i = 0; i < STONE_LANTERN_PLACEMENTS.length; i += 1) {
        const l = STONE_LANTERN_PLACEMENTS[i];
        colliderRef.position.set(l.x, l.baseY, l.z);
        colliderRef.rotation.set(0, l.yaw, 0);
        colliderRef.scale.set(1, 1, 1);
        registerColliderViaObjectMatrix(
          collisionWorld,
          colliderIds,
          l.id,
          colliderRef,
          normBounds.min.x * 0.9,
          normBounds.max.x * 0.9,
          normBounds.min.z * 0.9,
          normBounds.max.z * 0.9,
          l.baseY,
          l.baseY + normBounds.max.y,
        );

        if (options.propImpactSystem && lanternInsts.length > 0) {
          options.propImpactSystem.registerProp({
            colliderId: l.id,
            category: 'lantern',
            tier: 'heavy',
            kind: 'pole_fall',
            pivotX: l.x,
            pivotY: l.baseY,
            pivotZ: l.z,
            heightMeters: 1.75,
            instancedParts: lanternInsts.map((mesh) => ({ mesh, index: i })),
          });
        }
      }
      lanternGroup.remove(colliderRef);
      root.add(lanternGroup);
    } catch (err: unknown) {
      console.warn('[City2] Failed to load japanese_stone_lantern.glb:', err);
    }
  };

  // =========================================================================
  // 9. 日本寺院（japanese_temple.glb — 1棟・1 DC）＆ 参道鳥居（japanese_set.glb 鳥居のみ・1 DC）
  // =========================================================================
  const loadTempleAndTorii = async (): Promise<void> => {
    try {
      const gltf = await gltfLoader.loadAsync(TEMPLE_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: true,
        clampMetalnessMax: 0.14,
        minRoughness: 0.68,
        envMapIntensity: 0.82,
      });

      const rawBox = new THREE.Box3().setFromObject(template);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);
      if (rawSize.y > 1e-4) {
        const scale = 12.8 / rawSize.y; // 実高 12.8m・幅 6.85m・奥行 8.01m
        const templeModel = template.clone(true);
        templeModel.scale.setScalar(scale);
        templeModel.position.set(
          -rawCenter.x * scale,
          -rawBox.min.y * scale,
          -rawCenter.z * scale,
        );

        const holder = new THREE.Group();
        holder.name = TEMPLE_PLACEMENT.id;
        holder.position.set(TEMPLE_PLACEMENT.x, TEMPLE_PLACEMENT.baseY, TEMPLE_PLACEMENT.z);
        holder.rotation.y = TEMPLE_PLACEMENT.yaw;
        holder.add(templeModel);
        root.add(holder);
        holder.updateMatrixWorld(true);

        // 本堂外壁（正面階段の前面張出しを除く実測本体 Z[-1000..+1000]）を実 Object3D 行列で OBB 確定
        registerColliderViaObjectMatrix(
          collisionWorld,
          colliderIds,
          TEMPLE_PLACEMENT.id,
          templeModel,
          -950,
          950,
          -950,
          1050,
          0,
          12.8,
        );
      }
    } catch (err: unknown) {
      console.warn('[City2] Failed to load japanese_temple.glb:', err);
    }

    try {
      const gltf = await gltfLoader.loadAsync(JAPANESE_SET_GLB_URL);
      if (isDisposed) return;

      const template = gltf.scene;
      loadedTemplates.push(template);
      template.updateMatrixWorld(true);
      sanitizeLandmarkMaterials(template, anisotropy, {
        receiveShadow: true,
        clampMetalnessMax: 0.08,
        minRoughness: 0.72,
        envMapIntensity: 0.80,
      });

      // japanese_set.glb からは鳥居ゲート (Torii_G1_partsA_Torii_0) のみ採用し、
      // 重複する小型祠 (temple_Temple_0) は除外して高精細 japanese_temple.glb と美しく組み合わせる
      const foundTorii: { mesh: THREE.Mesh | null } = { mesh: null };
      template.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.name.toLowerCase().includes('torii')) {
          foundTorii.mesh = obj;
        }
      });

      if (foundTorii.mesh) {
        const srcMesh = foundTorii.mesh;
        const rawBox = new THREE.Box3().setFromObject(srcMesh);
        const rawSize = new THREE.Vector3();
        const rawCenter = new THREE.Vector3();
        rawBox.getSize(rawSize);
        rawBox.getCenter(rawCenter);
        if (rawSize.y > 1e-4) {
          const scale = 5.4 / rawSize.y; // 実高 5.4m・幅 6.26m・中央くぐり幅 ~2.7m
          const normMatrix = new THREE.Matrix4().compose(
            new THREE.Vector3(-rawCenter.x * scale, -rawBox.min.y * scale, -rawCenter.z * scale),
            new THREE.Quaternion(),
            new THREE.Vector3(scale, scale, scale),
          );
          const buckets = bakeAndMergeByMaterial(
            template,
            normMatrix,
            (m) => m === srcMesh,
          );
          if (buckets.length > 0) {
            const b = buckets[0];
            trackGeo(b.geometry);
            const mesh = new THREE.Mesh(b.geometry, b.material);
            mesh.name = TORII_PLACEMENT.id;
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            mesh.position.set(TORII_PLACEMENT.x, TORII_PLACEMENT.baseY, TORII_PLACEMENT.z);
            mesh.rotation.y = TORII_PLACEMENT.yaw;
            root.add(mesh);
            mesh.updateMatrixWorld(true);

            // 左右の鳥居柱のみ個別 OBB（中央を歩いてくぐり抜け可能）
            const pillarCenterX = 20.0 * scale;
            const pillarHalf = 4.6 * scale;
            registerColliderViaObjectMatrix(
              collisionWorld,
              colliderIds,
              `${TORII_PLACEMENT.id}_pillar_l`,
              mesh,
              -pillarCenterX - pillarHalf,
              -pillarCenterX + pillarHalf,
              -pillarHalf,
              pillarHalf,
              0,
              5.4,
            );
            registerColliderViaObjectMatrix(
              collisionWorld,
              colliderIds,
              `${TORII_PLACEMENT.id}_pillar_r`,
              mesh,
              pillarCenterX - pillarHalf,
              pillarCenterX + pillarHalf,
              -pillarHalf,
              pillarHalf,
              0,
              5.4,
            );
          }
        }
      }
    } catch (err: unknown) {
      console.warn('[City2] Failed to load japanese_set.glb (Torii):', err);
    }
  };

  // 非同期ロード開始（メインスレッド非ブロック）
  void loadMountFuji();
  void loadConvenienceStores();
  void loadConvenienceStands();
  void loadRedPostBoxes();
  void loadCherryTrees();
  void loadStoneLanterns();
  void loadTempleAndTorii();

  let lastNightFactor = -1;
  const setNightFactor = (factor: number): void => {
    const clamped = Math.max(0, Math.min(1, factor));
    if (Math.abs(clamped - lastNightFactor) < 0.004) return;
    lastNightFactor = clamped;
    currentNightFactor = clamped;
    applyEmissives(clamped);
    syncKonbiniNorthLightIntensity();
  };

  /**
   * PHASE 5-KONBINI1 / 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニ（旗艦店）の 28m 内装距離カリング・自動ドア水平スライド・
   * 店員 Idle ＆接近/未精算引き止め反応・売場店内ゾーン＆入店チャイム＆ATM/レジ/3棚ゾーン近接判定をゼロアロケーションで毎フレーム更新する。
   */
  const updateKonbiniNorth = (
    dt: number,
    nowMs: number,
    playerX: number,
    playerZ: number,
    isOnFoot: boolean,
    actorX: number,
    actorZ: number,
    cameraX: number,
    cameraZ: number,
    allowTriggers: boolean,
    out: KonbiniNorthUpdateResult,
    isAlertingUnpaid = false,
  ): void => {
    const prevVisible = konbiniNorthState.interiorVisible;
    stepKonbiniNorthState(
      konbiniNorthState,
      dt,
      nowMs,
      playerX,
      playerZ,
      isOnFoot,
      actorX,
      actorZ,
      cameraX,
      cameraZ,
      allowTriggers,
      out,
    );

    if (konbiniNorthInteriorGroup && konbiniNorthInteriorGroup.visible !== out.interiorVisible) {
      konbiniNorthInteriorGroup.visible = out.interiorVisible;
    }
    if (prevVisible !== out.interiorVisible) {
      syncKonbiniNorthLightIntensity();
    }
    if (konbiniNorthDoorLeftGroup && konbiniNorthDoorRightGroup) {
      const slide = KONBINI_NORTH_DOOR_SPEC.slideDistanceNormX * out.doorOpen01;
      konbiniNorthDoorLeftGroup.position.x = -slide;
      konbiniNorthDoorRightGroup.position.x = slide;
    }
    // PHASE 5-KONBINI2 / 5-KONBINI3a: 28m 内装表示中のみ店員の Idle アニメーション＆プレイヤー向き直り／未精算引き止め反応を更新（ゼロアロケーション）
    if (out.interiorVisible && konbiniNorthClerkGroup) {
      const clampedDt = dt > 0 ? Math.min(dt, 0.05) : 0;
      if (konbiniNorthClerkMixer && konbiniNorthClerkIdleAction && clampedDt > 0) {
        konbiniNorthClerkMixer.update(
          isAlertingUnpaid ? clampedDt * 1.45 : clampedDt,
        );
      }
      const targetYaw = computeKonbiniClerkTargetLocalYaw(
        playerX,
        playerZ,
        out.isInsideKonbini,
        isAlertingUnpaid,
      );
      const turnRate = isAlertingUnpaid
        ? KONBINI_NORTH_CLERK_SPEC.alertTurnLerpRate
        : KONBINI_NORTH_CLERK_SPEC.turnLerpRate;
      const yawAlpha = 1 - Math.exp(-turnRate * clampedDt);
      konbiniNorthClerkYaw += (targetYaw - konbiniNorthClerkYaw) * yawAlpha;
      konbiniNorthClerkGroup.rotation.y = konbiniNorthClerkYaw;

      // 未精算引き止め時: 壁・カウンターを貫通しない安全範囲（norm Z 4.98 -> 5.26）で自動ドア側へ一歩寄りつつ呼び止め前傾
      const targetPosZ = isAlertingUnpaid
        ? KONBINI_NORTH_CLERK_SPEC.alertStepLocalZ
        : KONBINI_NORTH_CLERK_SPEC.localZ;
      const moveAlpha = 1 - Math.exp(-8.0 * clampedDt);
      konbiniNorthClerkPosZ += (targetPosZ - konbiniNorthClerkPosZ) * moveAlpha;
      konbiniNorthClerkGroup.position.z = konbiniNorthClerkPosZ;

      const targetLeanX = isAlertingUnpaid
        ? 0.075 + Math.sin(nowMs * 0.014) * 0.045
        : 0;
      konbiniNorthClerkLeanX += (targetLeanX - konbiniNorthClerkLeanX) * moveAlpha;
      konbiniNorthClerkGroup.rotation.x = konbiniNorthClerkLeanX;
    }
  };

  const resetKonbiniNorthState = (out?: KonbiniNorthUpdateResult): void => {
    resetKonbiniNorthRuntimeState(konbiniNorthState, out);
    if (konbiniNorthDoorLeftGroup && konbiniNorthDoorRightGroup) {
      konbiniNorthDoorLeftGroup.position.x = 0;
      konbiniNorthDoorRightGroup.position.x = 0;
    }
    konbiniNorthClerkYaw = KONBINI_NORTH_CLERK_SPEC.defaultLocalYaw;
    konbiniNorthClerkPosZ = KONBINI_NORTH_CLERK_SPEC.localZ;
    konbiniNorthClerkLeanX = 0;
    if (konbiniNorthClerkGroup) {
      konbiniNorthClerkGroup.rotation.y = konbiniNorthClerkYaw;
      konbiniNorthClerkGroup.rotation.x = 0;
      konbiniNorthClerkGroup.position.z = konbiniNorthClerkPosZ;
    }
  };

  /**
   * 富士山の大気遠近法・天候霞・昼夕夜トーンをゼロアロケーションで更新する。
   * 晴天時はくっきり雄大に見え、曇り/小雨/本降り/霧/夜間は自然に霞む・暗くなる。
   */
  const updateAtmosphere = (
    fogColor: THREE.Color,
    nightFactor: number,
    weatherMod: WeatherLightingModifier | null,
  ): void => {
    const rainAmt = weatherMod ? weatherMod.rainAmount : 0;
    const overcast = weatherMod ? weatherMod.overcastAmount : 0;
    const fogAmt = weatherMod ? weatherMod.fogAmount : 0;

    // AO デカールの昼夜・雨天透過度調整（黒潰れ防止）
    aoMat.opacity = 0.38 * (1 - nightFactor * 0.58) * (1 - rainAmt * 0.25);

    const uniforms = fujiState.uniforms;
    if (!uniforms) return;

    const sunsetFactor =
      nightFactor > 0.05 && nightFactor < 0.92
        ? Math.sin(((nightFactor - 0.05) / 0.87) * Math.PI)
        : 0;

    // 晴天時: 冠雪山頂はクリア(0.18)・裾野は淡い大気霞(0.54)
    // 曇天/雨/霧: 自然に霞みが増し、濃霧時はほぼ霧へ溶け込む
    let hazeMin = 0.18 + overcast * 0.34 + rainAmt * 0.28 + fogAmt * 0.76;
    let hazeMax = 0.54 + overcast * 0.28 + rainAmt * 0.18 + fogAmt * 0.44;
    hazeMin += nightFactor * 0.16;
    hazeMax += nightFactor * 0.18;

    uniforms.uFujiFogColor.value.copy(fogColor);
    uniforms.uFujiHazeMin.value = Math.min(0.95, hazeMin);
    uniforms.uFujiHazeMax.value = Math.min(0.99, Math.max(hazeMin + 0.04, hazeMax));

    // 昼=1.05 / 夕方=0.92 / 夜=0.22（天候減光も自然連動）
    const dayNightScale = 1.05 * (1 - nightFactor * 0.79);
    const weatherDim = 1.0 - overcast * 0.18 - rainAmt * 0.22;
    uniforms.uFujiLightScale.value = Math.max(0.16, dayNightScale * weatherDim);

    if (fujiState.baseMat) {
      fujiColorScratch.copy(WHITE_COLOR).lerp(FUJI_SUNSET_TINT, sunsetFactor * 0.55 * (1 - overcast));
      fujiState.baseMat.color.copy(fujiColorScratch);
    }
  };

  setNightFactor(0);

  return {
    group: root,
    setNightFactor,
    updateAtmosphere,
    updateKonbiniNorth,
    attachKonbiniNorthClerkTemplate,
    resetKonbiniNorthState,
    getMinimapBuildings: () => LANDMARK_MINIMAP_RECTS,
    dispose: () => {
      isDisposed = true;
      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      colliderIds.length = 0;
      for (const sid of surfaceIds) {
        collisionWorld.removeWalkableSurface(sid);
      }
      surfaceIds.length = 0;
      // PHASE 5-KONBINI2: PedestrianManager 共有 NPC ジオメトリ/テクスチャを保護するため root 破棄前に店員を切り離す
      if (konbiniNorthClerkMixer) {
        konbiniNorthClerkMixer.stopAllAction();
        konbiniNorthClerkMixer = null;
      }
      konbiniNorthClerkIdleAction = null;
      konbiniNorthClerkIdleClip = null;
      if (konbiniNorthClerkGroup && konbiniNorthClerkGroup.parent) {
        konbiniNorthClerkGroup.parent.remove(konbiniNorthClerkGroup);
      }
      konbiniNorthClerkGroup = null;
      pendingClerkTemplate = null;
      konbiniNorthInteriorGroup = null;
      konbiniNorthDoorLeftGroup = null;
      konbiniNorthDoorRightGroup = null;
      konbiniNorthInteriorLight = null;
      trackedEmissives.length = 0;
      fujiState.uniforms = null;
      fujiState.baseMat = null;
      scene.remove(root);

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTexs = new Set<THREE.Texture>();

      for (const inst of ownedInstancedMeshes) {
        inst.dispose();
      }
      ownedInstancedMeshes.length = 0;

      for (const g of ownedGeometries) {
        if (!disposedGeos.has(g)) {
          disposedGeos.add(g);
          g.dispose();
        }
      }
      ownedGeometries.length = 0;

      for (const m of ownedMaterials) {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
      ownedMaterials.length = 0;

      for (const t of ownedTextures) {
        if (!isSharedPbrTexture(t) && !disposedTexs.has(t)) {
          disposedTexs.add(t);
          t.dispose();
        }
      }
      ownedTextures.length = 0;

      const disposeTree = (node: THREE.Object3D) => {
        node.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat || disposedMats.has(mat)) continue;
            disposedMats.add(mat);
            const std = mat as THREE.MeshStandardMaterial;
            const maps: Array<THREE.Texture | null | undefined> = [
              std.map,
              std.normalMap,
              std.roughnessMap,
              std.metalnessMap,
              std.aoMap,
              std.emissiveMap,
              std.alphaMap,
            ];
            for (const tex of maps) {
              if (tex && !isSharedPbrTexture(tex) && !disposedTexs.has(tex)) {
                disposedTexs.add(tex);
                tex.dispose();
              }
            }
            mat.dispose();
          }
        });
      };

      disposeTree(root);
      for (const tpl of loadedTemplates) {
        disposeTree(tpl);
      }
      loadedTemplates.length = 0;
    },
  };
}
