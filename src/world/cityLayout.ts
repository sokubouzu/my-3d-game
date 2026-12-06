import type { WalkableSlopeAxis } from './collisionWorld';

export type AssetCategory = 'buildings' | 'vehicles' | 'props';
export type ScaleFitMode = 'height' | 'length';

export interface LocalColliderSpec {
  /** コライダー ID サフィックス（`${instanceId}__${suffix}`） */
  suffix: string;
  /** 元 GLB ワールド座標（スケール前）の最小/最大 X */
  minX: number;
  maxX: number;
  /** 元 GLB ワールド座標（スケール前）の最小/最大 Z */
  minZ: number;
  maxZ: number;
  /** 任意: 元 GLB ワールド座標（スケール前）の上端 Y（未指定時はモデル全高） */
  maxY?: number;
  /** 任意: true の場合は車両のみ侵入防止し、徒歩プレイヤーは通過可能（外階段・玄関ポーチ保護用） */
  vehicleOnly?: boolean;
}

export interface LocalWalkableSurfaceSpec {
  /** サーフェス ID サフィックス（`${instanceId}__surf_${suffix}`） */
  suffix: string;
  /** 元 GLB ワールド座標（スケール前）の最小/最大 X */
  minX: number;
  maxX: number;
  /** 元 GLB ワールド座標（スケール前）の最小/最大 Z */
  minZ: number;
  maxZ: number;
  /** 傾斜軸（'none'=水平床, 'localX'=minX->maxXスロープ, 'localZ'=minZ->maxZスロープ） */
  slopeAxis: WalkableSlopeAxis;
  /** 元 GLB 空間の開始側上面 Y */
  startY: number;
  /** 元 GLB 空間の終端側上面 Y（水平床の場合は startY と同値） */
  endY: number;
  /** 任意: 車両タイヤ高さを追従させるか（true=車道/駐車場/低段差床、false=階段/高床ポーチ） */
  allowVehicle?: boolean;
}

export interface CityAssetPlacement {
  /** 配置インスタンス固有 ID */
  instanceId: string;
  /** docs/ASSET_MANIFEST.json の id */
  assetId: string;
  /** カテゴリ */
  category: AssetCategory;
  /** public/ からの相対 URL (./assets/...) */
  url: string;
  /** 配置 X 座標 (m) */
  x: number;
  /** 配置 Z 座標 (m) */
  z: number;
  /** Y 軸回転 (rad) */
  rotationY: number;
  /** スケール基準: 建物・小物は height、車両は length */
  fitMode: ScaleFitMode;
  /** 基準軸の目標寸法 (m) */
  targetSize: number;
  /** 水平フットプリント（幅・奥行の最大辺）上限 (m) */
  maxFootprint: number;
  /** コリジョンを有効にするか */
  hasCollision: boolean;
  /** コリジョンボックスの縮小率 (0.88〜0.95 程度、軒先・ミラーの引っかかり緩和) */
  colliderShrink?: number;
  /** ロード完了前の暫定コリジョン幅・奥行・高さ (m) */
  placeholderFootprint?: { width: number; depth: number; height: number };
  /** リアルタイムシャドウを落とすか (M1 iPad Air 最適化) */
  castShadow: boolean;
  /** ロード優先度 (小さいほど先にロード) */
  priority: number;
  /**
   * PHASE 5-Fix1: 正規化・BBox計測・描画から除外する不要ノード名一覧
   * （例: tokyo_japanese_house の巨大白色地面板 Carretera_Material_0）。
   */
  excludeNodeNames?: readonly string[];
  /**
   * PHASE 5-Fix1: 元 GLB 空間で実際の地面・基礎上端とみなす Y 座標。
   * 地下へ突き出た基礎スカート等で Box3.min.y が下がり建物が宙浮きするのを防止する。
   */
  rawGroundY?: number;
  /**
   * PHASE 5-Fix1: 接地先となるワールド地面高さ (m)。
   * 内側コア街区歩道上は 0.12、外周エリアは 0.0（薄い舗装スラブ付き店舗は +0.02 で Z ファイティング回避）。
   */
  groundSurfaceY?: number;
  /**
   * PHASE 5-Fix1: 建物本体・塀など実体構造物のみへ絞った分割 OBB コライダー定義（元 GLB 座標系）。
   * 庭・駐車場・玄関前アプローチ・軒先下をプレイヤーが歩けるようにする。
   */
  localColliders?: readonly LocalColliderSpec[];
  /**
   * PHASE 5-FIX4b: 敷地床・玄関ポーチ・外階段スロープの実測歩行可能サーフェス定義（元 GLB 座標系）。
   */
  walkableSurfaces?: readonly LocalWalkableSurfaceSpec[];
}

/**
 * PHASE 5-Fix1 / 5-FIX4b: 各建物 GLB の実測構造物 OBB および歩行可能サーフェス・階段スロープ定義。
 */
const BUSTER_BROWN_COLLIDERS: readonly LocalColliderSpec[] = [
  // 店舗建物本体（Object_8/9/10/11: 駐車場・周囲芝生は歩行可能化）
  { suffix: 'store', minX: -8.15, maxX: 7.82, minZ: 9.0, maxZ: 30.3 },
  // ロードサイド看板台座（Object_4/5）
  { suffix: 'sign', minX: -0.5, maxX: 0.25, minZ: -6.2, maxZ: -3.9 },
];

const BUSTER_BROWN_WALKABLE_SURFACES: readonly LocalWalkableSurfaceSpec[] = [
  // 駐車場舗装面（Object_7: Y = 0.059）
  { suffix: 'parking', minX: -13.02, maxX: 12.98, minZ: -6.65, maxZ: 34.23, slopeAxis: 'none', startY: 0.059, endY: 0.059, allowVehicle: true },
  // 正面看板周りの一段高い芝生・縁石アイランド（Object_12: Y = 0.324, 駐車場比 +0.165〜0.228m）
  { suffix: 'front_island', minX: -6.98, maxX: 6.95, minZ: -6.34, maxZ: -3.54, slopeAxis: 'none', startY: 0.324, endY: 0.324, allowVehicle: true },
  // 西側外周の芝生・縁石帯（Object_12: Y = 0.324）
  { suffix: 'west_grass', minX: -14.49, maxX: -13.01, minZ: -6.94, maxZ: 34.82, slopeAxis: 'none', startY: 0.324, endY: 0.324, allowVehicle: true },
  // 東側外周の芝生・縁石帯（Object_12: Y = 0.324）
  { suffix: 'east_grass', minX: 12.86, maxX: 14.35, minZ: -6.94, maxZ: 34.82, slopeAxis: 'none', startY: 0.324, endY: 0.324, allowVehicle: true },
];

const TOKYO_HOUSE_EXCLUDE_NODES: readonly string[] = ['Carretera_Material_0'];
const TOKYO_HOUSE_COLLIDERS: readonly LocalColliderSpec[] = [
  // 2階建て住宅本体メイン（玄関ドア Puerta Z=256.3 手前の玄関ポーチアルコーブを開放・東壁 X=423.0 で東側縁側ステップと非干渉）
  { suffix: 'house', minX: -376.5, maxX: 423.0, minZ: 256.0, maxZ: 1011.6 },
  // 1階東側張出し居室（Ventana.004 / Casa_1_Concretre_0: X=24.1..423.0, Z=183.2..258.0）
  { suffix: 'house_front_east', minX: 24.1, maxX: 423.0, minZ: 183.2, maxZ: 258.0 },
  // 玄関西脇のコンクリート花壇（Maceta_Muros_0: 上端 rawY = -11.4）
  { suffix: 'planter_front', minX: -368.6, maxX: -156.0, minZ: 149.2, maxZ: 258.0, maxY: -11.4 },
  // 前面擁壁（Muro_1: X=-672..-341 の幅約3.1mの車庫・玄関入口を完全開放）
  { suffix: 'wall_front', minX: -340.6, maxX: 658.4, minZ: -28.2, maxZ: 16.9, maxY: 100.0 },
  // 西側外周塀（Muro_2）
  { suffix: 'wall_west', minX: -695.1, maxX: -672.2, minZ: -28.1, maxZ: 1150.3, maxY: 89.0 },
  // 東側外周塀（Muro_3）
  { suffix: 'wall_east', minX: 656.3, maxX: 673.8, minZ: -6.4, maxZ: 1123.2, maxY: 89.0 },
  // 裏側外周塀（Muro_atr）
  { suffix: 'wall_rear', minX: -680.0, maxX: 674.0, minZ: 1122.1, maxZ: 1149.4, maxY: 105.9 },
  // 車両専用ガード：前階段・高床芝生・裏階段への車両誤進入およびスタック防止（徒歩プレイヤーは通行可）
  { suffix: 'veh_guard_front_stairs', minX: -230.0, maxX: 658.0, minZ: 16.9, maxZ: 183.2, maxY: 30.0, vehicleOnly: true },
  { suffix: 'veh_guard_rear_stairs', minX: -506.0, maxX: 658.0, minZ: 1002.0, maxZ: 1122.1, maxY: 40.0, vehicleOnly: true },
];

const TOKYO_HOUSE_WALKABLE_SURFACES: readonly LocalWalkableSurfaceSpec[] = [
  // 西側駐車スペース傾斜床（Plane_Suelo_H_0: Z=-26->1141 で rawY -99.4 -> -73.8 / +0.006〜+0.244m）
  { suffix: 'driveway_ramp', minX: -675.0, maxX: -210.0, minZ: -28.0, maxZ: 1125.0, slopeAxis: 'localZ', startY: -99.4, endY: -73.8, allowVehicle: true },
  // 前面西側の外階段スロープ（Escaleras_2: X=-230->-154 で rawY -95.0 -> -21.5 / +0.047〜+0.731m）
  { suffix: 'front_stairs_x', minX: -230.0, maxX: -154.0, minZ: 15.0, maxZ: 152.0, slopeAxis: 'localX', startY: -95.0, endY: -21.5, allowVehicle: false },
  // 前面踊り場テラス（Escaleras_2 上段: rawY = -21.5 / +0.731m）
  { suffix: 'front_terrace', minX: -156.0, maxX: 54.0, minZ: 15.0, maxZ: 150.0, slopeAxis: 'none', startY: -21.5, endY: -21.5, allowVehicle: false },
  // 玄関アプローチ階段スロープ（Escaleras_A: Z=116->152 で rawY -21.5 -> +27.5 / +0.731〜+1.187m）
  { suffix: 'porch_stairs_z', minX: -156.0, maxX: 30.0, minZ: 116.0, maxZ: 152.0, slopeAxis: 'localZ', startY: -21.5, endY: 27.5, allowVehicle: false },
  // 玄関ポーチ床（Escaleras_A 上段〜Puerta 前: rawY = +27.5 / +1.187m）
  { suffix: 'front_porch', minX: -156.0, maxX: 30.0, minZ: 150.0, maxZ: 262.0, slopeAxis: 'none', startY: 27.5, endY: 27.5, allowVehicle: false },
  // 東・裏の高床芝生庭園（Tierra_G_Cesped_0: rawY = -28.4 / +0.667m）
  { suffix: 'garden_lawn', minX: -36.0, maxX: 658.0, minZ: 15.0, maxZ: 1125.0, slopeAxis: 'none', startY: -28.4, endY: -28.4, allowVehicle: false },
  // 東側縁側ステップ（Escalon_Escaleras_B_0: X=425->462 で rawY -3.7 -> -28.4 / +0.897〜+0.667m）
  { suffix: 'east_side_step', minX: 425.0, maxX: 462.0, minZ: 295.0, maxZ: 496.0, slopeAxis: 'localX', startY: -3.7, endY: -28.4, allowVehicle: false },
  // 裏階段・西側上りスロープ（Escaleras_D: X=-506->-342 で rawY -75.0 -> +31.2 / +0.233〜+1.221m）
  { suffix: 'rear_stairs_west', minX: -506.0, maxX: -342.0, minZ: 1002.0, maxZ: 1125.0, slopeAxis: 'localX', startY: -75.0, endY: 31.2, allowVehicle: false },
  // 裏勝手口ポーチ（Escaleras_D 上段〜Puerta.001 前: rawY = +31.2 / +1.221m）
  { suffix: 'rear_porch', minX: -344.0, maxX: -22.0, minZ: 1002.0, maxZ: 1125.0, slopeAxis: 'none', startY: 31.2, endY: 31.2, allowVehicle: false },
  // 裏階段・東側下りスロープ（Escaleras_D 東端〜裏庭芝生: X=-24->16 で rawY +31.2 -> -28.4）
  { suffix: 'rear_stairs_east', minX: -24.0, maxX: 16.0, minZ: 1002.0, maxZ: 1125.0, slopeAxis: 'localX', startY: 31.2, endY: -28.4, allowVehicle: false },
];

/**
 * PHASE 5-CITY1: L字型外壁フットプリント（屋根軒先 ~1.7m および前面左側の玄関ポーチ/前庭を開放）
 */
const MILESTONE_HOUSE_COLLIDERS: readonly LocalColliderSpec[] = [
  // 主棟外壁コア（StoneWall / Walls / WoodenWall 実測 X[-6.58..4.92], Z[-6.57..0.35]）
  { suffix: 'main', minX: -6.58, maxX: 4.92, minZ: -6.57, maxZ: 0.35 },
  // 正面玄関張出し棟（FrontDoor Z=1.69 付近: X[-0.56..3.65], Z[0.35..1.90] — 左前庭 5.7m×1.5m を完全開放）
  { suffix: 'front_wing', minX: -0.56, maxX: 3.65, minZ: 0.35, maxZ: 1.9 },
];

/**
 * PHASE 5-CITY1: 外壁のみへ精密化した住宅コア（全周の敷地土台スラブ yard_base 上を通行可能化）
 */
const JAPANESE_HOUSE_COLLIDERS: readonly LocalColliderSpec[] = [
  { suffix: 'body', minX: -0.86, maxX: 1.24, minZ: -1.04, maxZ: 1.06 },
];

const JAPANESE_HOUSE_WALKABLE_SURFACES: readonly LocalWalkableSurfaceSpec[] = [
  // 敷地土台スラブ（Object_8 / Material_7: rawY = +0.016, rawGroundY -0.015 比 +0.076〜0.078m）
  { suffix: 'yard_base', minX: -1.03, maxX: 1.37, minZ: -1.43, maxZ: 1.39, slopeAxis: 'none', startY: 0.016, endY: 0.016, allowVehicle: true },
];

/**
 * PHASE 5-CITY1: psx_japanese_house の外壁基準分割コライダー（軒先・AC・前面右アルコーブを開放）
 */
const PSX_JAPANESE_HOUSE_COLLIDERS: readonly LocalColliderSpec[] = [
  // 主棟外壁（Y∈[-2.06, 0.2] 実測壁面: X[-2.32..2.55], Z[-4.38..3.45]）
  { suffix: 'main', minX: -2.32, maxX: 2.55, minZ: -4.38, maxZ: 3.45 },
  // 正面左側張出し部（X[-2.32..0.05], Z[3.45..4.32] — 正面右側玄関アルコーブ 3.5m×1.3m を開放）
  { suffix: 'front_wing', minX: -2.32, maxX: 0.05, minZ: 3.45, maxZ: 4.32 },
];

/**
 * PHASE 5-CITY1: 田舎屋レストランの外壁基準分割コライダー
 * （正面 4.5m 奥行の石畳アプローチ広場 Z[3.35..6.82] と西側くぼみ庭 X[-5.25..-2.42], Z[-4.85..-0.35] を完全開放）
 */
const INAKAYA_COLLIDERS: readonly LocalColliderSpec[] = [
  // 正面店舗棟（主要外壁・AC室外機マウント基準）
  { suffix: 'front', minX: -5.15, maxX: 2.2, minZ: -0.35, maxZ: 3.35 },
  // 中央くびれ棟（西側凹み中庭を開放）
  { suffix: 'mid', minX: -2.42, maxX: 2.15, minZ: -4.85, maxZ: -0.35 },
  // 奥側棟
  { suffix: 'rear', minX: -5.25, maxX: 2.15, minZ: -6.2, maxZ: -4.85 },
  // 石畳広場南端の灯籠・看板柱のみ極小 OBB
  { suffix: 'sign_pillar', minX: -0.34, maxX: 0.24, minZ: 6.08, maxZ: 6.86, maxY: 2.2 },
];

const INAKAYA_WALKABLE_SURFACES: readonly LocalWalkableSurfaceSpec[] = [
  // 店舗周囲の石畳・敷地土台エプロン（Inakaya_final: rawY = -0.112, rawGroundY -0.240 比 +0.166m）
  { suffix: 'lot_apron', minX: -5.28, maxX: 2.22, minZ: -6.21, maxZ: 6.82, slopeAxis: 'none', startY: -0.112, endY: -0.112, allowVehicle: true },
];

/**
 * 1-D / 5-Fix1 / 5-CITY1:
 * 単体の日本風住宅・商業店舗・駐車車両・街の小物のみを配置し、
 * 不要な白い地面板（Carretera_Material_0）の除去・地下基礎による宙浮き補正（rawGroundY）・
 * 全建物での実外壁基準 OBB（localColliders）統一により接地と庭・駐車場・アプローチ通行を両立する。
 */
export const JAPANESE_CITY_PLACEMENTS: readonly CityAssetPlacement[] = [
  // =========================================================================
  // 1. 北西ブロック (X < -10, Z < -10): 飲食・戸建て住宅区画
  // =========================================================================
  {
    instanceId: 'nw_inakaya_restaurant',
    assetId: 'japanese_restaurant_inakaya',
    category: 'buildings',
    url: './assets/buildings/japanese_restaurant_inakaya.glb',
    x: -20,
    z: -22,
    rotationY: 0,
    fitMode: 'height',
    targetSize: 8.2,
    maxFootprint: 20.0,
    hasCollision: true,
    rawGroundY: -0.24,
    groundSurfaceY: 0.12,
    localColliders: INAKAYA_COLLIDERS,
    walkableSurfaces: INAKAYA_WALKABLE_SURFACES,
    placeholderFootprint: { width: 9.4, depth: 12.2, height: 8.2 },
    castShadow: true,
    priority: 1,
  },
  {
    instanceId: 'nw_milestone_house',
    assetId: 'dae_final_assignment_milestone_house',
    category: 'buildings',
    url: './assets/buildings/dae_final_assignment_milestone_house.glb',
    x: -40,
    z: -20,
    rotationY: 0,
    fitMode: 'height',
    targetSize: 7.8,
    maxFootprint: 18.0,
    hasCollision: true,
    rawGroundY: -0.02,
    groundSurfaceY: 0.12,
    localColliders: MILESTONE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 10.8, depth: 6.8, height: 7.8 },
    castShadow: true,
    priority: 2,
  },

  // =========================================================================
  // 2. 北東ブロック (X > +10, Z < -10): 日本住宅区画
  // =========================================================================
  {
    instanceId: 'ne_japanese_house_1',
    assetId: 'japanese_house',
    category: 'buildings',
    url: './assets/buildings/japanese_house.glb',
    x: 18,
    z: -18,
    rotationY: -Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.2,
    maxFootprint: 12.0,
    hasCollision: true,
    rawGroundY: -0.015,
    groundSurfaceY: 0.12,
    localColliders: JAPANESE_HOUSE_COLLIDERS,
    walkableSurfaces: JAPANESE_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 5.5, depth: 5.6, height: 7.2 },
    castShadow: true,
    priority: 1,
  },
  {
    instanceId: 'ne_japanese_house_2',
    assetId: 'japanese_house',
    category: 'buildings',
    url: './assets/buildings/japanese_house.glb',
    x: 18,
    z: -32,
    rotationY: -Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.2,
    maxFootprint: 12.0,
    hasCollision: true,
    rawGroundY: -0.015,
    groundSurfaceY: 0.12,
    localColliders: JAPANESE_HOUSE_COLLIDERS,
    walkableSurfaces: JAPANESE_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 5.5, depth: 5.6, height: 7.2 },
    castShadow: true,
    priority: 2,
  },
  {
    instanceId: 'ne_psx_japanese_house_1',
    assetId: 'psx_japanese_house',
    category: 'buildings',
    url: './assets/buildings/psx_japanese_house.glb',
    x: 34,
    z: -19,
    rotationY: 0,
    fitMode: 'height',
    targetSize: 6.8,
    maxFootprint: 15.0,
    hasCollision: true,
    groundSurfaceY: 0.12,
    localColliders: PSX_JAPANESE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 6.8, depth: 11.0, height: 6.8 },
    castShadow: true,
    priority: 2,
  },
  {
    instanceId: 'ne_tokyo_house_1',
    assetId: 'tokyo_japanese_house__casa_japonesa_low_poly',
    category: 'buildings',
    url: './assets/buildings/tokyo_japanese_house__casa_japonesa_low_poly.glb',
    x: 46,
    z: -44,
    rotationY: 0,
    fitMode: 'height',
    targetSize: 7.0,
    maxFootprint: 18.0,
    hasCollision: true,
    excludeNodeNames: TOKYO_HOUSE_EXCLUDE_NODES,
    rawGroundY: -100.0,
    groundSurfaceY: 0.12,
    localColliders: TOKYO_HOUSE_COLLIDERS,
    walkableSurfaces: TOKYO_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 13.0, depth: 11.0, height: 7.0 },
    castShadow: true,
    priority: 3,
  },

  // =========================================================================
  // 3. 南西ブロック (X < -10, Z > +10): 商業店舗・住宅区画
  // =========================================================================
  {
    instanceId: 'sw_japanese_house',
    assetId: 'japanese_house',
    category: 'buildings',
    url: './assets/buildings/japanese_house.glb',
    x: -18,
    z: 18,
    rotationY: Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.2,
    maxFootprint: 12.0,
    hasCollision: true,
    rawGroundY: -0.015,
    groundSurfaceY: 0.12,
    localColliders: JAPANESE_HOUSE_COLLIDERS,
    walkableSurfaces: JAPANESE_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 5.5, depth: 5.6, height: 7.2 },
    castShadow: true,
    priority: 1,
  },
  {
    instanceId: 'sw_milestone_house',
    assetId: 'dae_final_assignment_milestone_house',
    category: 'buildings',
    url: './assets/buildings/dae_final_assignment_milestone_house.glb',
    x: -20,
    z: 36,
    rotationY: Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.8,
    maxFootprint: 18.0,
    hasCollision: true,
    rawGroundY: -0.02,
    groundSurfaceY: 0.12,
    localColliders: MILESTONE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 8.5, depth: 11.5, height: 7.8 },
    castShadow: true,
    priority: 2,
  },
  {
    instanceId: 'sw_shoe_store',
    assetId: 'buster_brown_shoe_store',
    category: 'buildings',
    url: './assets/buildings/buster_brown_shoe_store.glb',
    x: -50,
    z: 38,
    rotationY: Math.PI / 2,
    fitMode: 'height',
    targetSize: 10.5,
    maxFootprint: 36.0,
    hasCollision: true,
    rawGroundY: 0.059,
    groundSurfaceY: 0.14,
    localColliders: BUSTER_BROWN_COLLIDERS,
    walkableSurfaces: BUSTER_BROWN_WALKABLE_SURFACES,
    placeholderFootprint: { width: 19, depth: 14, height: 7.2 },
    castShadow: true,
    priority: 3,
  },

  // =========================================================================
  // 4. 南東ブロック (X > +10, Z > +10): 住宅区画
  // =========================================================================
  {
    instanceId: 'se_japanese_house',
    assetId: 'japanese_house',
    category: 'buildings',
    url: './assets/buildings/japanese_house.glb',
    x: 18,
    z: 18,
    rotationY: -Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.2,
    maxFootprint: 12.0,
    hasCollision: true,
    rawGroundY: -0.015,
    groundSurfaceY: 0.12,
    localColliders: JAPANESE_HOUSE_COLLIDERS,
    walkableSurfaces: JAPANESE_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 5.5, depth: 5.6, height: 7.2 },
    castShadow: true,
    priority: 1,
  },
  {
    instanceId: 'se_psx_japanese_house',
    assetId: 'psx_japanese_house',
    category: 'buildings',
    url: './assets/buildings/psx_japanese_house.glb',
    x: 34,
    z: 20,
    rotationY: Math.PI,
    fitMode: 'height',
    targetSize: 6.8,
    maxFootprint: 15.0,
    hasCollision: true,
    groundSurfaceY: 0.12,
    localColliders: PSX_JAPANESE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 6.8, depth: 11.0, height: 6.8 },
    castShadow: true,
    priority: 2,
  },
  {
    instanceId: 'se_tokyo_house',
    assetId: 'tokyo_japanese_house__casa_japonesa_low_poly',
    category: 'buildings',
    url: './assets/buildings/tokyo_japanese_house__casa_japonesa_low_poly.glb',
    x: 46,
    z: 46,
    rotationY: Math.PI,
    fitMode: 'height',
    targetSize: 7.0,
    maxFootprint: 18.0,
    hasCollision: true,
    excludeNodeNames: TOKYO_HOUSE_EXCLUDE_NODES,
    rawGroundY: -100.0,
    groundSurfaceY: 0.12,
    localColliders: TOKYO_HOUSE_COLLIDERS,
    walkableSurfaces: TOKYO_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 13.0, depth: 11.0, height: 7.0 },
    castShadow: true,
    priority: 3,
  },

  // =========================================================================
  // 5. 駐車車両 (車道路肩・全長 4.2〜4.8m 目安 / バイク 2.3m、Y = 0 厳守)
  //    3-A: 内側走行レーン (±1.65m) のAI交通車両と干渉しない路肩位置 (±4.35m) へ整列
  // =========================================================================
  {
    instanceId: 'veh_innova_north',
    assetId: '2011_-_13_toyota_kijang_innova_2.0_g_tgn40',
    category: 'vehicles',
    url: './assets/vehicles/2011_-_13_toyota_kijang_innova_2.0_g_tgn40.glb',
    x: 4.35,
    z: -16,
    rotationY: 0,
    fitMode: 'length',
    targetSize: 4.6,
    maxFootprint: 4.8,
    hasCollision: true,
    colliderShrink: 0.92,
    placeholderFootprint: { width: 1.9, depth: 4.6, height: 1.8 },
    castShadow: true,
    priority: 1,
  },
  // ※ veh_porsche_north (free_1975_porsche_911_930_turbo.glb / x:-4.2, z:-22) は
  //    作業ID 2-C にて同一位置のまま運転可能スポーツカー（2台目）へ昇格したため静的配置から除外。
  // ※ veh_mazda_furai_east (2008__mazda_furai.glb / x:18, z:4.35, rotationY:-Math.PI/2) は
  //    作業ID 5-Fix2 にて同一位置のまま運転可能スーパーカー（4台目）へ昇格したため静的配置から除外。
  // ※ PHASE 5-QA: 道路上に動かないまま放置されていた静的パトカー 2 台
  //    (veh_thunderbolt_west / veh_thunderbolt_south) を撤去し、パトカーは手配追跡中のみ
  //    PoliceSystem から動的に出動・手配解除後に完全撤収する設計へ統一。
  // ※ veh_harley_bike (harley_custom_bike_v1.2.glb / x:4.75, z:14) は
  //    同一位置のまま運転可能バイク（3台目: type='bike'）へ昇格したため静的配置から除外。

  // =========================================================================
  // 6. 街の小物 (単体モデルのみ、内側歩道上は Y = 0.12 厳密接地)
  // =========================================================================
  {
    instanceId: 'prop_vending_nw',
    assetId: 'japanese_inspired_vending_machines',
    category: 'props',
    url: './assets/props/japanese_inspired_vending_machines.glb',
    x: -10.3,
    z: -14,
    rotationY: Math.PI / 2,
    fitMode: 'height',
    targetSize: 1.95,
    maxFootprint: 4.2,
    hasCollision: true,
    groundSurfaceY: 0.12,
    colliderShrink: 0.92,
    placeholderFootprint: { width: 1.1, depth: 2.4, height: 1.95 },
    castShadow: false,
    priority: 1,
  },
  {
    instanceId: 'prop_vending_se',
    assetId: 'japanese_inspired_vending_machines',
    category: 'props',
    url: './assets/props/japanese_inspired_vending_machines.glb',
    x: 10.3,
    z: 14,
    rotationY: -Math.PI / 2,
    fitMode: 'height',
    targetSize: 1.95,
    maxFootprint: 4.2,
    hasCollision: true,
    groundSurfaceY: 0.12,
    colliderShrink: 0.92,
    placeholderFootprint: { width: 1.1, depth: 2.4, height: 1.95 },
    castShadow: false,
    priority: 2,
  },
  {
    instanceId: 'prop_vending_sw',
    assetId: 'japanese_inspired_vending_machines',
    category: 'props',
    url: './assets/props/japanese_inspired_vending_machines.glb',
    x: -10.3,
    z: 24,
    rotationY: Math.PI / 2,
    fitMode: 'height',
    targetSize: 1.95,
    maxFootprint: 4.2,
    hasCollision: true,
    groundSurfaceY: 0.12,
    colliderShrink: 0.92,
    placeholderFootprint: { width: 1.1, depth: 2.4, height: 1.95 },
    castShadow: false,
    priority: 2,
  },
  // ※ prop_dog_ne (dog.glb / x:7.8, z:-15) は PHASE 5-F2 にて PBR 最適化済み dog_opt.glb へ更新のうえ
  //    DogSystem (src/world/dogSystem.ts) による自律散歩・匂い嗅ぎ・お座り・ふれあい犬（街中・公園・駅前3匹）へ昇格したため静的配置から除外。

  // =========================================================================
  // 7. 拡張エリア外周沿いの既存承認済み建物クローン (Phase 4-A / 5-Fix1, Y = 0, castShadow: false)
  //    既存テンプレートキャッシュ再利用のため追加ダウンロードゼロ
  // =========================================================================
  {
    instanceId: 'ext_nw_milestone_house',
    assetId: 'dae_final_assignment_milestone_house',
    category: 'buildings',
    url: './assets/buildings/dae_final_assignment_milestone_house.glb',
    x: -34,
    z: -102,
    rotationY: Math.PI,
    fitMode: 'height',
    targetSize: 7.8,
    maxFootprint: 18.0,
    hasCollision: true,
    rawGroundY: -0.02,
    groundSurfaceY: 0.0,
    localColliders: MILESTONE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 11.5, depth: 8.5, height: 7.8 },
    castShadow: false,
    priority: 4,
  },
  {
    instanceId: 'ext_nw_inakaya',
    assetId: 'japanese_restaurant_inakaya',
    category: 'buildings',
    url: './assets/buildings/japanese_restaurant_inakaya.glb',
    x: -64,
    z: -102,
    rotationY: 0,
    fitMode: 'height',
    targetSize: 8.2,
    maxFootprint: 18.0,
    hasCollision: true,
    rawGroundY: -0.24,
    groundSurfaceY: 0.0,
    localColliders: INAKAYA_COLLIDERS,
    walkableSurfaces: INAKAYA_WALKABLE_SURFACES,
    placeholderFootprint: { width: 9.4, depth: 12.2, height: 8.2 },
    castShadow: false,
    priority: 4,
  },
  {
    instanceId: 'ext_w_north_house',
    assetId: 'japanese_house',
    category: 'buildings',
    url: './assets/buildings/japanese_house.glb',
    x: -102,
    z: -42,
    rotationY: Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.4,
    maxFootprint: 12.0,
    hasCollision: true,
    rawGroundY: -0.015,
    groundSurfaceY: 0.0,
    localColliders: JAPANESE_HOUSE_COLLIDERS,
    walkableSurfaces: JAPANESE_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 5.5, depth: 5.6, height: 7.4 },
    castShadow: false,
    priority: 4,
  },
  {
    instanceId: 'ext_w_south_psx_house',
    assetId: 'psx_japanese_house',
    category: 'buildings',
    url: './assets/buildings/psx_japanese_house.glb',
    x: -102,
    z: 42,
    rotationY: Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.0,
    maxFootprint: 15.0,
    hasCollision: true,
    groundSurfaceY: 0.0,
    localColliders: PSX_JAPANESE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 11.2, depth: 7.0, height: 7.0 },
    castShadow: false,
    priority: 4,
  },
  {
    instanceId: 'ext_e_north_house',
    assetId: 'japanese_house',
    category: 'buildings',
    url: './assets/buildings/japanese_house.glb',
    x: 102,
    z: -40,
    rotationY: -Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.4,
    maxFootprint: 12.0,
    hasCollision: true,
    rawGroundY: -0.015,
    groundSurfaceY: 0.0,
    localColliders: JAPANESE_HOUSE_COLLIDERS,
    walkableSurfaces: JAPANESE_HOUSE_WALKABLE_SURFACES,
    placeholderFootprint: { width: 5.5, depth: 5.6, height: 7.4 },
    castShadow: false,
    priority: 4,
  },
  {
    instanceId: 'ext_e_south_milestone_house',
    assetId: 'dae_final_assignment_milestone_house',
    category: 'buildings',
    url: './assets/buildings/dae_final_assignment_milestone_house.glb',
    x: 102,
    z: 42,
    rotationY: -Math.PI / 2,
    fitMode: 'height',
    targetSize: 7.8,
    maxFootprint: 18.0,
    hasCollision: true,
    rawGroundY: -0.02,
    groundSurfaceY: 0.0,
    localColliders: MILESTONE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 6.8, depth: 10.8, height: 7.8 },
    castShadow: false,
    priority: 4,
  },
  {
    instanceId: 'ext_sw_shoe_store',
    assetId: 'buster_brown_shoe_store',
    category: 'buildings',
    url: './assets/buildings/buster_brown_shoe_store.glb',
    x: -68,
    z: 102,
    rotationY: Math.PI,
    fitMode: 'height',
    targetSize: 9.2,
    maxFootprint: 26.0,
    hasCollision: true,
    rawGroundY: 0.059,
    groundSurfaceY: 0.02,
    localColliders: BUSTER_BROWN_COLLIDERS,
    walkableSurfaces: BUSTER_BROWN_WALKABLE_SURFACES,
    placeholderFootprint: { width: 10, depth: 14, height: 5.5 },
    castShadow: false,
    priority: 4,
  },
  {
    instanceId: 'ext_se_psx_house',
    assetId: 'psx_japanese_house',
    category: 'buildings',
    url: './assets/buildings/psx_japanese_house.glb',
    x: 68,
    z: 102,
    rotationY: 0,
    fitMode: 'height',
    targetSize: 7.0,
    maxFootprint: 15.0,
    hasCollision: true,
    groundSurfaceY: 0.0,
    localColliders: PSX_JAPANESE_HOUSE_COLLIDERS,
    placeholderFootprint: { width: 7.0, depth: 11.2, height: 7.0 },
    castShadow: false,
    priority: 4,
  },
];
