import type { WalkableSlopeAxis } from './collisionWorld';

/**
 * PHASE 5-KONBINI1: 北通りコンビニ（旗艦店 `city2_konbini_north`）専用の
 * 実測ベース座標定義・メッシュ分類・自動ドア制御・OBB／歩行サーフェス定義・28m内装距離カリング＆入店判定ロジック。
 *
 * - `public/assets/buildings/convenience_store.glb` の全348インスタンスを Node 22 で厳密実測した座標に準拠。
 * - `city2_konbini_south`（南通りコンビニ）には一切適用せず、北通り旗艦店のみを入店可能化する。
 * - Three.js 依存を持たない純粋 TypeScript モジュールとして設計し、毎フレーム新規確保ゼロ・Node 22 直接ユニットテスト対応。
 */

export const KONBINI_NORTH_ID = 'city2_konbini_north';

/** 北通りコンビニ配置＆正規化定数（XZ は既存 0.78 完全一致・Y のみ 0.98 で開口高 2.01m / 天井高 2.99m を確保） */
export const KONBINI_NORTH_TRANSFORM = {
  x: -26.8,
  baseY: 0.125, // CITY_METRICS.sidewalkHeight (0.12) + 0.005
  z: -58.0,
  yaw: Math.PI / 2,
  scaleXZ: 0.78,
  scaleY: 0.98,
  coreCenterX: -2.9,
  coreCenterZ: -16.85,
} as const;

/**
 * 自動ドア実測仕様（convenience_store.glb の `_3DGeom309` / `_3DGeom311` / `_3DGeom312` 実メッシュ流用）:
 * - 元 GLB では左右各 1.00m 幅のガラス引き戸が内側へ 90° 開いた状態（X=-1.925 / X=+0.025, Z[-9.10..-8.10]）で配置されている。
 * - ロード時に各葉を蝶番基準で ∓90° 回転させて開口面裏トラック（raw Z = -8.125）へ配置し、
 *   プレイヤー接近時に左右 ±0.98m raw（±0.764m norm）水平スライド開閉する（Zファイティングゼロ）。
 */
export const KONBINI_NORTH_DOOR_SPEC = {
  /** 元 GLB 開口幅: raw X[-1.95..+0.05] = 2.00m * 0.78 = 1.56m */
  openingWidthMeters: 1.56,
  /** 元 GLB 開口高: raw Y[0.20..2.25] = 2.05m * 0.98 = 2.01m (身長 1.70m プレイヤー頭上余裕 +31cm) */
  openingHeightMeters: 2.009,
  /** 自動ドア左右分割判定の raw X 閾値（左葉 X≈-1.925, 右葉 X≈+0.025） */
  splitRawX: -1.0,
  /** 左葉の元蝶番座標（raw 空間） */
  leftHingeRawX: -1.925,
  leftHingeRawZ: -8.1,
  /** 左葉を閉状態に配置する基準左端 X とトラック Z（raw 空間） */
  leftClosedAnchorRawX: -1.95,
  /** 右葉の元蝶番座標（raw 空間） */
  rightHingeRawX: 0.025,
  rightHingeRawZ: -8.1,
  /** 右葉を閉状態に配置する基準右端 X（raw 空間） */
  rightClosedAnchorRawX: 0.05,
  /** 固定ガラス面 `_3DGeom318` (raw Z=-8.05) の 7.5cm 内側トラック（Zファイティング完全防止） */
  closedTrackRawZ: -8.125,
  /** 全開時の片側水平スライド量（norm ローカル X: 0.98m raw * 0.78 = 0.7644m → 実効開口 1.53m） */
  slideDistanceNormX: 0.764,
  /** 自動ドア開放トリガー半径（ドア中心からの水平距離 m） */
  triggerRadiusMeters: 3.4,
  /** スムーズ開閉速度係数（exp(-rate * dt)） */
  animRate: 8.5,
} as const;

export interface KonbiniLocalColliderDef {
  readonly suffix: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minLocalY: number;
  readonly maxLocalY: number;
  readonly vehicleOnly?: boolean;
}

export interface KonbiniLocalSurfaceDef {
  readonly suffix: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly slopeAxis: WalkableSlopeAxis;
  readonly startLocalY: number;
  readonly endLocalY: number;
  readonly allowVehicle: boolean;
}

const WALL_TOP_LOCAL_Y = 4.4 * KONBINI_NORTH_TRANSFORM.scaleY; // 4.312m
const APRON_TOP_LOCAL_Y = 0.15 * KONBINI_NORTH_TRANSFORM.scaleY; // 0.147m (world 0.272m)
const FLOOR_TOP_LOCAL_Y = 0.2 * KONBINI_NORTH_TRANSFORM.scaleY; // 0.196m (world 0.321m)

/**
 * 北通りコンビニ（norm 空間）の外壁分割 OBB・車両進入ガード・店内什器 OBB 一覧（計 16 基）。
 * すべて実 Object3D の updateMatrixWorld(true) + localToWorld 経由でワールド OBB へ変換登録する。
 *
 * - 通路幅検証（プレイヤー衝突半径 0.38m / 直径 0.76m に対して全通路 >= 1.14m 確保・閉じ込めゼロ）:
 *   - 正面自動ドア開口: norm X[+0.72..+2.32] = 1.60m（視覚開口 1.56m と一致）
 *   - 棚間通路（4列ゴンドラ）: 各 1.24m
 *   - レジ前メイン通路: 1.42m
 *   - 入口ロビー横断通路: 2.71m / 奥横断通路: 1.14m
 */
export const KONBINI_NORTH_COLLIDERS: readonly KonbiniLocalColliderDef[] = [
  // --- 外壁・バックヤード仕切り・軒先柱（7基） ---
  {
    suffix: 'wall_back',
    minX: -4.02,
    maxX: 4.02,
    minZ: -8.85,
    maxZ: -2.7,
    minLocalY: 0,
    maxLocalY: WALL_TOP_LOCAL_Y,
  },
  {
    suffix: 'wall_south',
    minX: -4.02,
    maxX: -3.74,
    minZ: -2.85,
    maxZ: 7.74,
    minLocalY: 0,
    maxLocalY: WALL_TOP_LOCAL_Y,
  },
  {
    suffix: 'wall_north',
    minX: 3.74,
    maxX: 4.02,
    minZ: -2.85,
    maxZ: 7.74,
    minLocalY: 0,
    maxLocalY: WALL_TOP_LOCAL_Y,
  },
  {
    suffix: 'wall_front_left',
    minX: -3.98,
    maxX: 0.72,
    minZ: 6.72,
    maxZ: 7.02,
    minLocalY: 0,
    maxLocalY: WALL_TOP_LOCAL_Y,
  },
  {
    suffix: 'wall_front_right',
    minX: 2.32,
    maxX: 3.98,
    minZ: 6.72,
    maxZ: 7.02,
    minLocalY: 0,
    maxLocalY: WALL_TOP_LOCAL_Y,
  },
  {
    suffix: 'porch_pillar_center',
    minX: -0.14,
    maxX: 0.14,
    minZ: 7.5,
    maxZ: 7.78,
    minLocalY: 0,
    maxLocalY: WALL_TOP_LOCAL_Y,
  },
  {
    suffix: 'porch_table',
    minX: -2.5,
    maxX: -1.15,
    minZ: 7.05,
    maxZ: 7.74,
    minLocalY: 0,
    maxLocalY: 1.05,
  },

  // --- 車両専用ガード（2基: 徒歩プレイヤー・カメラは完全素通り、四輪/二輪の店内突入を防止） ---
  {
    suffix: 'door_vehicle_guard',
    minX: 0.68,
    maxX: 2.36,
    minZ: 6.7,
    maxZ: 7.04,
    minLocalY: 0,
    maxLocalY: 2.4,
    vehicleOnly: true,
  },
  {
    suffix: 'porch_vehicle_guard',
    minX: -3.98,
    maxX: 3.98,
    minZ: 7.5,
    maxZ: 7.78,
    minLocalY: 0,
    maxLocalY: 2.4,
    vehicleOnly: true,
  },

  // --- 店内什器（7基: 冷蔵ケース・窓際什器・4列陳列棚・レジカウンター） ---
  {
    suffix: 'cooler_south',
    minX: -3.9,
    maxX: -3.38,
    minZ: 4.06,
    maxZ: 6.78,
    minLocalY: 0,
    maxLocalY: 2.05,
  },
  {
    suffix: 'front_display',
    minX: -2.28,
    maxX: 0.24,
    minZ: 6.3,
    maxZ: 6.8,
    minLocalY: 0,
    maxLocalY: 1.0,
  },
  {
    suffix: 'gondola_1',
    minX: -2.5,
    maxX: -2.18,
    minZ: -1.56,
    maxZ: 3.59,
    minLocalY: 0,
    maxLocalY: 2.15,
  },
  {
    suffix: 'gondola_2',
    minX: -0.94,
    maxX: -0.62,
    minZ: -1.56,
    maxZ: 3.59,
    minLocalY: 0,
    maxLocalY: 2.15,
  },
  {
    suffix: 'gondola_3',
    minX: 0.62,
    maxX: 0.94,
    minZ: -1.56,
    maxZ: 3.59,
    minLocalY: 0,
    maxLocalY: 2.15,
  },
  {
    suffix: 'gondola_4',
    minX: 2.18,
    maxX: 2.5,
    minZ: -1.56,
    maxZ: 0.98,
    minLocalY: 0,
    maxLocalY: 2.15,
  },
  {
    suffix: 'cashier_counter',
    minX: 2.36,
    maxX: 2.88,
    minZ: 3.34,
    maxZ: 6.78,
    minLocalY: 0,
    maxLocalY: 1.3,
  },
  // --- PHASE 5-ATM1: 北通りコンビニ店内 銀行ATMコーナー（1基・北壁際・通路幅1.90m確保） ---
  {
    suffix: 'atm_unit',
    minX: 2.84,
    maxX: 3.72,
    minZ: 1.86,
    maxZ: 2.54,
    minLocalY: FLOOR_TOP_LOCAL_Y,
    maxLocalY: FLOOR_TOP_LOCAL_Y + 1.72,
  },
];

/** PHASE 5-ATM1: 将来の銀行・スーパー・駅等でも再利用可能な共通 ATM GLB アセットパス */
export const KONBINI_NORTH_ATM_ASSET_PATH =
  'assets/props/facilities/atm_6_mb_lite.glb';

/**
 * PHASE 5-ATM1: 北通りコンビニ店内 ATM コーナーの実測配置仕様（norm 空間 & ワールド座標）。
 * - 入口自動ドア（norm X=+1.52, Z=+6.86）から入ってすぐ右前方・レジ奥の北壁際（norm X=+3.28, Z=+2.20）。
 * - 正面（+Z モデルのローカル yaw = -PI/2 → norm -X / world +Z）を 1.90m 幅の広い店内通路側へ向け、
 *   陳列棚（gondola_4 maxZ=0.98）・レジ（cashier_counter minZ=3.34）・自動ドア動線を一切塞がない。
 * - `northRoot` 配下の `KonbiniNorthInterior` へ子要素として組み込み、28m 内装距離カリングへ自動連動。
 */
export const KONBINI_NORTH_ATM_SPEC = {
  colliderSuffix: 'atm_unit',
  /** norm ローカル配置中心（床面 Y = FLOOR_TOP_LOCAL_Y = 0.196m → world Y = 0.321m 厳密接地） */
  localX: 3.28,
  localY: FLOOR_TOP_LOCAL_Y,
  localZ: 2.2,
  /** モデル正面(+Z)を norm -X（店内通路側 = world +Z）へ向けるローカル Y 回転 */
  localYaw: -Math.PI / 2,
  /** 実寸正規化ターゲット高さ（1.65〜1.75m 基準 → 1.70m: 幅 0.675m × 奥行 0.872m × 高 1.700m） */
  targetHeightMeters: 1.7,
  /** ATM 筐体ワールド中心（worldX = -26.8 + localZ, worldZ = -58.0 - localX） */
  centerWorld: {
    x: KONBINI_NORTH_TRANSFORM.x + 2.2, // -24.60
    y: KONBINI_NORTH_TRANSFORM.baseY + FLOOR_TOP_LOCAL_Y, // 0.321
    z: KONBINI_NORTH_TRANSFORM.z - 3.28, // -61.28
  },
  /** ATM 正面操作面のワールド座標（norm X=2.84, Z=2.20 → world (-24.60, 0.321, -60.84)） */
  interactPointWorld: {
    x: KONBINI_NORTH_TRANSFORM.x + 2.2, // -24.60
    y: KONBINI_NORTH_TRANSFORM.baseY + FLOOR_TOP_LOCAL_Y, // 0.321
    z: KONBINI_NORTH_TRANSFORM.z - 2.84, // -60.84
  },
  /** 徒歩プレイヤー近接インタラクト半径（ATM 正面から 2.2m 以内） */
  interactRadiusMeters: 2.2,
  interactRadiusSq: 2.2 * 2.2,
} as const;

/**
 * 北通りコンビニ（norm 空間）の歩行可能サーフェス定義（計 3 面）。
 * - 駐車エプロン進入スロープ（歩道 0.12m -> エプロン 0.272m、車両追従許可）
 * - 前面駐車エプロン平坦面（`_3DGeom289` 上面 0.272m、車両追従許可）
 * - 軒先テラス〜店内売場床（`_3DGeom286` 上面 0.321m、徒歩専用）
 */
export const KONBINI_NORTH_SURFACES: readonly KonbiniLocalSurfaceDef[] = [
  {
    suffix: 'apron_ramp',
    minX: -3.98,
    maxX: 3.98,
    minZ: 12.68,
    maxZ: 13.24,
    slopeAxis: 'localZ',
    startLocalY: APRON_TOP_LOCAL_Y,
    endLocalY: -0.005, // world Y = 0.120m (歩道面へ滑らか接続)
    allowVehicle: true,
  },
  {
    suffix: 'apron_flat',
    minX: -3.98,
    maxX: 3.98,
    minZ: 8.46,
    maxZ: 12.72,
    slopeAxis: 'none',
    startLocalY: APRON_TOP_LOCAL_Y,
    endLocalY: APRON_TOP_LOCAL_Y,
    allowVehicle: true,
  },
  {
    suffix: 'interior_floor',
    minX: -3.98,
    maxX: 3.98,
    minZ: -2.9,
    maxZ: 8.48,
    slopeAxis: 'none',
    startLocalY: FLOOR_TOP_LOCAL_Y,
    endLocalY: FLOOR_TOP_LOCAL_Y,
    allowVehicle: false,
  },
];

/**
 * 北通りコンビニの単一基準ワールド座標メトリクス
 * （`x=-26.8, baseY=0.125, z=-58.0, yaw=+PI/2` → `worldX = -26.8 + normZ`, `worldZ = -58.0 - normX`）
 */
export const KONBINI_NORTH_METRICS = {
  /** 自動ドア開口中央のワールド座標（norm X=+1.521, norm Z=+6.864） */
  doorCenterWorld: {
    x: -19.936,
    y: KONBINI_NORTH_TRANSFORM.baseY + FLOOR_TOP_LOCAL_Y, // 0.321
    z: -59.521,
  },
  /** 売場室内ゾーンのワールド矩形（自動ドアガラス線より内側〜奥仕切り壁手前） */
  interiorBounds: {
    minX: -29.65,
    maxX: -19.98,
    minZ: -61.9,
    maxZ: -54.1,
    floorY: KONBINI_NORTH_TRANSFORM.baseY + FLOOR_TOP_LOCAL_Y, // 0.321
    ceilingY: KONBINI_NORTH_TRANSFORM.baseY + 3.25 * KONBINI_NORTH_TRANSFORM.scaleY, // 3.310
  },
  /** 28m 内装距離カリング基準点（売場中心付近） */
  cullingCenterWorld: {
    x: -24.8,
    z: -58.0,
  },
  /** 28m 表示 / 30m 非表示ヒステリシス（自宅 v3 と同一基準） */
  cullShowDistSq: 28.0 * 28.0,
  cullHideDistSq: 30.0 * 30.0,
  /** 自動ドア開閉トリガー距離の二乗（3.4m） */
  doorTriggerDistSq:
    KONBINI_NORTH_DOOR_SPEC.triggerRadiusMeters *
    KONBINI_NORTH_DOOR_SPEC.triggerRadiusMeters,
  /** 入店チャイム連打防止クールダウン（3.5秒） */
  chimeCooldownMs: 3500,
  /** 店内滞在時の 3人称カメラ上限天井高（蛍光灯・天井スラブとのめり込み防止） */
  indoorCeilingY:
    KONBINI_NORTH_TRANSFORM.baseY + 3.25 * KONBINI_NORTH_TRANSFORM.scaleY - 0.28, // 3.030m
  /** 雨宿り判定用の屋根＋軒先庇ワールド矩形（`rainShelter.ts` と同一値） */
  roofShelterBounds: {
    minX: -35.65,
    maxX: -18.0,
    minZ: -62.25,
    maxZ: -53.75,
  },
} as const;

export type KonbiniNorthMeshRole =
  | 'door_left'
  | 'door_right'
  | 'exterior'
  | 'interior'
  | 'hidden_backroom';

/** 自動ドア可動パネルを構成する GLB メッシュ名（ハンドル・ドアガラス・アルミドア枠） */
export const KONBINI_NORTH_DOOR_MESH_NAMES: ReadonlySet<string> = new Set([
  '_3DGeom309',
  '_3DGeom311',
  '_3DGeom312',
]);

/** 透過店舗ガラスへ差し替える GLB メッシュ名（正面窓ガラス・自動ドアガラス） */
export const KONBINI_NORTH_GLASS_PANE_MESH_NAMES: ReadonlySet<string> = new Set([
  '_3DGeom311',
  '_3DGeom318',
]);

/** 閉鎖バックヤード奥（raw Z < -20.6 の非視認雑多パーツ）の描画除外リスト */
export const KONBINI_NORTH_EXCLUDED_BACKROOM_MESH_NAMES: ReadonlySet<string> = new Set([
  '_3DGeom270',
  '_3DGeom280',
  '_3DGeom281',
  '_3DGeom282',
  '_3DGeom283',
  '_3DGeom284',
  '_3DGeom291',
  '_3DGeom292',
]);

/** 常時表示の外観・建築躯体メッシュ名 */
const KONBINI_NORTH_EXTERIOR_MESH_NAMES: ReadonlySet<string> = new Set([
  '_3DGeom285', // 建物外壁・間仕切り躯体
  '_3DGeom286', // 軒先テラス〜店内床タイル
  '_3DGeom287', // 軒先見切りストリップ
  '_3DGeom288', // バックヤード床
  '_3DGeom289', // 駐車エプロン基礎
  '_3DGeom290', // 店内上部帯トリム
  '_3DGeom317', // 正面アルミサッシ枠
  '_3DGeom318', // 正面店舗窓ガラス
  '_3DGeom87', // 構造柱
  '_3DGeom102', // 天井梁フレーム
  '_3DGeom47', // 屋根スラブ
  '_3DGeom48', // 屋上面
  '_3DGeom110', // キャノピー躯体
  '_3DGeom111', // 店舗ファサード看板帯
  '_3DGeom18', // 軒先折畳シャッター外枠
  '_3DGeom2', // 折畳シャッター羽根
  '_3DGeom4',
  '_3DGeom5',
  '_3DGeom6',
  '_3DGeom7',
  '_3DGeom8',
  '_3DGeom36', // 軒先ベンチ・椅子
  '_3DGeom37',
  '_3DGeom46', // 軒先テーブル
  '_3DGeom114', // 軒先防犯カメラ／外灯
  '_3DGeom115',
  '_3DGeom116',
  '_3DGeom117',
  '_3DGeom118',
  '_3DGeom321', // 外壁側エアコン室外機
  '_3DGeom322',
  '_3DGeom323',
  '_3DGeom324',
]);

/**
 * Three.js GLTFLoader が重複ノード名へ付与する連番サフィックス（例: `_3DGeom312_1`, `_3DGeom309_3`）を
 * 除去して元 GLB の `_3DGeom#` 名へ正規化する（ゼロアロケーション相当の軽量判定）。
 */
export function normalizeKonbiniMeshName(meshName: string): string {
  const match = /^(_?3DGeom\d+)(?:_\d+)?$/.exec(meshName);
  if (!match) return meshName;
  const base = match[1];
  return base.charCodeAt(0) === 95 ? base : `_${base}`;
}

/**
 * `convenience_store.glb` の各サブメッシュを
 * 「自動ドア左/右」「常時表示外観」「28mカリング内装」「非視認バックヤード除外」へ厳密分類する。
 */
export function classifyKonbiniNorthMesh(
  meshName: string,
  rawCenterX: number,
  rawMinZ: number,
  rawMaxZ: number,
): KonbiniNorthMeshRole {
  const baseName = normalizeKonbiniMeshName(meshName);
  if (KONBINI_NORTH_DOOR_MESH_NAMES.has(baseName)) {
    return rawCenterX < KONBINI_NORTH_DOOR_SPEC.splitRawX
      ? 'door_left'
      : 'door_right';
  }
  if (KONBINI_NORTH_EXCLUDED_BACKROOM_MESH_NAMES.has(baseName)) {
    return 'hidden_backroom';
  }
  // 軒先（raw Z > -7.2）の蛍光灯・防犯カメラは外観グループとして常時表示
  if (
    (baseName === '_3DGeom119' ||
      baseName === '_3DGeom121' ||
      baseName === '_3DGeom122') &&
    rawMinZ > -7.2
  ) {
    return 'exterior';
  }
  if (
    (baseName === '_3DGeom112' || baseName === '_3DGeom113') &&
    rawMaxZ > -7.0
  ) {
    return 'exterior';
  }
  if (KONBINI_NORTH_EXTERIOR_MESH_NAMES.has(baseName)) {
    return 'exterior';
  }
  // 閉鎖バックヤード側（raw Z < -20.6）の蛍光灯等は不要のため除外
  if (rawMaxZ < -20.6) {
    return 'hidden_backroom';
  }
  return 'interior';
}

export function isKonbiniNorthGlassPaneMeshName(meshName: string): boolean {
  return KONBINI_NORTH_GLASS_PANE_MESH_NAMES.has(
    normalizeKonbiniMeshName(meshName),
  );
}

/**
 * 指定ワールド XZ 座標が北通りコンビニ売場室内にあるか O(1) 判定する（ゼロアロケーション）。
 */
export function isPositionInsideKonbiniNorth(x: number, z: number): boolean {
  const b = KONBINI_NORTH_METRICS.interiorBounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

/**
 * PHASE 5-ATM1: 徒歩プレイヤーが北通りコンビニ店内 ATM の正面操作圏内（約 2.2m 以内）にいるか O(1) 判定する。
 * - 店内滞在判定と併用するため、外壁の裏（屋外）からの誤反応を 100% 防止する。
 */
export function isPlayerNearKonbiniNorthAtm(
  playerX: number,
  playerZ: number,
  isOnFoot: boolean,
  allowTriggers: boolean,
): boolean {
  if (!allowTriggers || !isOnFoot) return false;
  if (!isPositionInsideKonbiniNorth(playerX, playerZ)) return false;
  const dx = playerX - KONBINI_NORTH_ATM_SPEC.interactPointWorld.x;
  const dz = playerZ - KONBINI_NORTH_ATM_SPEC.interactPointWorld.z;
  return dx * dx + dz * dz <= KONBINI_NORTH_ATM_SPEC.interactRadiusSq;
}

export interface KonbiniNorthUpdateResult {
  /** 徒歩プレイヤーが北通りコンビニ売場店内に滞在しているか */
  isInsideKonbini: boolean;
  /** このフレームで屋外→店内へ踏み入れ、入店チャイムを発火すべきか（3.5秒クールダウン済み） */
  enteredThisFrame: boolean;
  /** 自動ドア開度（0=全閉, 1=全開） */
  doorOpen01: number;
  /** 28m/30m 距離カリングによる店内什器グループの現在可視状態 */
  interiorVisible: boolean;
  /** 店内滞在時の 3人称カメラ上限天井高 (m) */
  indoorCeilingY: number;
  /** PHASE 5-ATM1: 徒歩プレイヤーが店内 ATM 操作圏内（約 2.2m 以内）にいるか */
  isNearAtm: boolean;
}

export interface KonbiniNorthRuntimeState {
  interiorVisible: boolean;
  doorOpen01: number;
  wasInsideKonbini: boolean;
  lastChimeTriggerMs: number;
}

export function createKonbiniNorthRuntimeState(): KonbiniNorthRuntimeState {
  return {
    interiorVisible: false,
    doorOpen01: 0,
    wasInsideKonbini: false,
    lastChimeTriggerMs: -10000,
  };
}

export function resetKonbiniNorthRuntimeState(
  state: KonbiniNorthRuntimeState,
  out?: KonbiniNorthUpdateResult,
): void {
  state.wasInsideKonbini = false;
  state.doorOpen01 = 0;
  if (out) {
    out.isInsideKonbini = false;
    out.enteredThisFrame = false;
    out.doorOpen01 = 0;
    out.interiorVisible = state.interiorVisible;
    out.indoorCeilingY = KONBINI_NORTH_METRICS.indoorCeilingY;
    out.isNearAtm = false;
  }
}

/**
 * 毎フレームの北通りコンビニ状態更新（28m内装距離カリング・自動ドア開閉・入店ゾーン＆チャイムクールダウン判定・ATM近接判定）。
 * - 新規オブジェクト確保 0（`out` へインプレース書込）。
 * - タイトル画面・車両乗車中・ポーズ復帰時の誤発火や残留を防止。
 */
export function stepKonbiniNorthState(
  state: KonbiniNorthRuntimeState,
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
): void {
  // 1. 28m/30m 距離カリング（プレイヤー／カメラの近い方でヒステリシス判定）
  const cx = KONBINI_NORTH_METRICS.cullingCenterWorld.x;
  const cz = KONBINI_NORTH_METRICS.cullingCenterWorld.z;
  const aDx = actorX - cx;
  const aDz = actorZ - cz;
  const cDx = cameraX - cx;
  const cDz = cameraZ - cz;
  const minDistSq = Math.min(aDx * aDx + aDz * aDz, cDx * cDx + cDz * cDz);

  if (!state.interiorVisible && minDistSq <= KONBINI_NORTH_METRICS.cullShowDistSq) {
    state.interiorVisible = true;
  } else if (
    state.interiorVisible &&
    minDistSq >= KONBINI_NORTH_METRICS.cullHideDistSq
  ) {
    state.interiorVisible = false;
  }

  // 2. 店内ゾーン判定（徒歩かつプレイ中のみ true）
  const isInsideNow =
    allowTriggers && isOnFoot && isPositionInsideKonbiniNorth(playerX, playerZ);

  // 3. 自動ドア接近トリガー（徒歩時・ドア中心から 3.4m 以内）
  let targetDoorOpen = 0;
  if (allowTriggers && isOnFoot && state.interiorVisible) {
    const dDx = playerX - KONBINI_NORTH_METRICS.doorCenterWorld.x;
    const dDz = playerZ - KONBINI_NORTH_METRICS.doorCenterWorld.z;
    if (dDx * dDx + dDz * dDz <= KONBINI_NORTH_METRICS.doorTriggerDistSq) {
      targetDoorOpen = 1;
    }
  }
  const clampedDt = dt > 0 ? Math.min(dt, 0.05) : 0;
  const lerpAlpha = 1 - Math.exp(-KONBINI_NORTH_DOOR_SPEC.animRate * clampedDt);
  state.doorOpen01 += (targetDoorOpen - state.doorOpen01) * lerpAlpha;
  if (state.doorOpen01 < 0.002 && targetDoorOpen === 0) {
    state.doorOpen01 = 0;
  } else if (state.doorOpen01 > 0.998 && targetDoorOpen === 1) {
    state.doorOpen01 = 1;
  }

  // 4. 入店チャイム発火判定（屋外→店内の立ち上がりエッジ & 3.5秒クールダウン）
  let enteredThisFrame = false;
  if (
    allowTriggers &&
    isInsideNow &&
    !state.wasInsideKonbini &&
    nowMs - state.lastChimeTriggerMs >= KONBINI_NORTH_METRICS.chimeCooldownMs
  ) {
    enteredThisFrame = true;
    state.lastChimeTriggerMs = nowMs;
  }
  state.wasInsideKonbini = isInsideNow;

  // 5. PHASE 5-ATM1: 店内 ATM 近接判定（店内滞在・徒歩・プレイ中・正面 2.2m 以内）
  let isNearAtm = false;
  if (isInsideNow) {
    const atmDx = playerX - KONBINI_NORTH_ATM_SPEC.interactPointWorld.x;
    const atmDz = playerZ - KONBINI_NORTH_ATM_SPEC.interactPointWorld.z;
    isNearAtm = atmDx * atmDx + atmDz * atmDz <= KONBINI_NORTH_ATM_SPEC.interactRadiusSq;
  }

  out.isInsideKonbini = isInsideNow;
  out.enteredThisFrame = enteredThisFrame;
  out.doorOpen01 = state.doorOpen01;
  out.interiorVisible = state.interiorVisible;
  out.indoorCeilingY = KONBINI_NORTH_METRICS.indoorCeilingY;
  out.isNearAtm = isNearAtm;
}
