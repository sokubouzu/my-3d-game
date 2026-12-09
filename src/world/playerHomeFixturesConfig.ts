/**
 * PHASE 5-HOME5 / 5-HOME6: 自宅 v3（player_home_luxury_v3.glb）ホテルライク化 第2弾＆第3弾
 * 寝室・水回り・家電7種＋1Fキッチン・シンク・冷蔵庫3種＝計10種 GLB（public/assets/props/home_fixtures/）の
 * 単一配置定義・旧図形ノード除外一覧・生活ギミック座標同期定数・OBB 整合定義。
 *
 * - 純粋データ定義モジュール（Node 22 `--experimental-strip-types` ユニットテストから
 *   Three.js / DOM なしで直接インポート＆検証可能）
 * - すべての配置座標は自宅 GLB ローカル基準（1F床 Y=0.32m / 1Fトイレ床 Y=0.332m /
 *   2F床 Y=3.42m / 2F洗面＆浴室床 Y=3.432m）
 */

export type HomeFixtureAssetId =
  | 'modern_bedroom_bed__3d_model_lite'
  | 'toilet__bathroom_3d_model_lite'
  | 'toilet_paper_holder_-_12mb_lite'
  | 'modern_basin_with_cabinet_lite'
  | 'freestanding_bathtub_in_white_acrylic_finish_lite'
  | 'washing_machine_lite'
  | 'air_conditioner_lite'
  | 'small_kitchen_with_oven_lite'
  | 'kitchen_sink_lite'
  | 'refrigerator_3d_model_-_kitchen_appliance_lite';

export interface HomeFixtureAssetMeta {
  readonly id: HomeFixtureAssetId;
  readonly url: string;
  readonly repoRelPath: string;
  readonly sourceStagingPath: string;
  readonly fileSizeBytes: number;
  readonly triangles: number;
  readonly maxTexturePx: number;
  /** テンプレート正規化前に除外する余剰メッシュ/マテリアル（例: washing_machine_lite の20m地面板） */
  readonly excludedMeshNames: readonly string[];
  readonly excludedMaterialNames: readonly string[];
  /** 除外後の実測 GLB 空間バウンディングボックス */
  readonly rawMinX: number;
  readonly rawMaxX: number;
  readonly rawMinY: number;
  readonly rawMaxY: number;
  readonly rawMinZ: number;
  readonly rawMaxZ: number;
  readonly rawSizeX: number;
  readonly rawSizeY: number;
  readonly rawSizeZ: number;
  readonly rawCenterX: number;
  readonly rawCenterY: number;
  readonly rawCenterZ: number;
}

export const HOME_FIXTURE_LIBRARY_MANIFEST: Readonly<
  Record<HomeFixtureAssetId, HomeFixtureAssetMeta>
> = {
  modern_bedroom_bed__3d_model_lite: {
    id: 'modern_bedroom_bed__3d_model_lite',
    url: './assets/props/home_fixtures/modern_bedroom_bed__3d_model_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/modern_bedroom_bed__3d_model_lite.glb',
    sourceStagingPath: 'assets_staging/modern_bedroom_bed__3d_model_lite.glb',
    fileSizeBytes: 1721172,
    triangles: 25580,
    maxTexturePx: 1024,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: 14.8497,
    rawMaxX: 16.7772,
    rawMinY: 1.6255,
    rawMaxY: 2.7404,
    rawMinZ: 3.7444,
    rawMaxZ: 6.0225,
    rawSizeX: 1.9275,
    rawSizeY: 1.1149,
    rawSizeZ: 2.2781,
    rawCenterX: 15.8134,
    rawCenterY: 2.183,
    rawCenterZ: 4.8834,
  },
  toilet__bathroom_3d_model_lite: {
    id: 'toilet__bathroom_3d_model_lite',
    url: './assets/props/home_fixtures/toilet__bathroom_3d_model_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/toilet__bathroom_3d_model_lite.glb',
    sourceStagingPath: 'assets_staging/toilet__bathroom_3d_model_lite.glb',
    fileSizeBytes: 108744,
    triangles: 2609,
    maxTexturePx: 0,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: 10.3814,
    rawMaxX: 11.3541,
    rawMinY: 1.6075,
    rawMaxY: 2.8126,
    rawMinZ: -3.486,
    rawMaxZ: -2.7332,
    rawSizeX: 0.9727,
    rawSizeY: 1.2051,
    rawSizeZ: 0.7529,
    rawCenterX: 10.8677,
    rawCenterY: 2.2101,
    rawCenterZ: -3.1096,
  },
  'toilet_paper_holder_-_12mb_lite': {
    id: 'toilet_paper_holder_-_12mb_lite',
    url: './assets/props/home_fixtures/toilet_paper_holder_-_12mb_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/toilet_paper_holder_-_12mb_lite.glb',
    sourceStagingPath: 'assets_staging/toilet_paper_holder_-_12mb_lite.glb',
    fileSizeBytes: 712444,
    triangles: 2899,
    maxTexturePx: 1024,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: -147.6794,
    rawMaxX: 92.8607,
    rawMinY: -169.9734,
    rawMaxY: 154.403,
    rawMinZ: -102.2381,
    rawMaxZ: 160.9213,
    rawSizeX: 240.5401,
    rawSizeY: 324.3765,
    rawSizeZ: 263.1594,
    rawCenterX: -27.4094,
    rawCenterY: -7.7852,
    rawCenterZ: 29.3416,
  },
  modern_basin_with_cabinet_lite: {
    id: 'modern_basin_with_cabinet_lite',
    url: './assets/props/home_fixtures/modern_basin_with_cabinet_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/modern_basin_with_cabinet_lite.glb',
    sourceStagingPath: 'assets_staging/modern_basin_with_cabinet_lite.glb',
    fileSizeBytes: 2457160,
    triangles: 7336,
    maxTexturePx: 1024,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: -0.89,
    rawMaxX: 0.89,
    rawMinY: -0.0002,
    rawMaxY: 0.9213,
    rawMinZ: -0.2377,
    rawMaxZ: 0.2123,
    rawSizeX: 1.78,
    rawSizeY: 0.9215,
    rawSizeZ: 0.45,
    rawCenterX: 0,
    rawCenterY: 0.4605,
    rawCenterZ: -0.0127,
  },
  freestanding_bathtub_in_white_acrylic_finish_lite: {
    id: 'freestanding_bathtub_in_white_acrylic_finish_lite',
    url: './assets/props/home_fixtures/freestanding_bathtub_in_white_acrylic_finish_lite.glb',
    repoRelPath:
      'public/assets/props/home_fixtures/freestanding_bathtub_in_white_acrylic_finish_lite.glb',
    sourceStagingPath: 'assets_staging/freestanding_bathtub_in_white_acrylic_finish_lite.glb',
    fileSizeBytes: 679612,
    triangles: 28324,
    maxTexturePx: 0,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: -1.01,
    rawMaxX: 0.966,
    rawMinY: -0.3675,
    rawMaxY: 0.331,
    rawMinZ: -0.5113,
    rawMaxZ: 0.4692,
    rawSizeX: 1.976,
    rawSizeY: 0.6986,
    rawSizeZ: 0.9805,
    rawCenterX: -0.022,
    rawCenterY: -0.0183,
    rawCenterZ: -0.0211,
  },
  washing_machine_lite: {
    id: 'washing_machine_lite',
    url: './assets/props/home_fixtures/washing_machine_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/washing_machine_lite.glb',
    sourceStagingPath: 'assets_staging/washing_machine_lite.glb',
    fileSizeBytes: 3592840,
    triangles: 10478, // 全10,480 tris から 20.4m地面板 Object_5 (2 tris) を除外
    maxTexturePx: 1024,
    excludedMeshNames: ['Object_5'],
    excludedMaterialNames: ['ground'],
    rawMinX: -0.8,
    rawMaxX: 0.4463,
    rawMinY: -1.2011,
    rawMaxY: 0.5573,
    rawMinZ: -0.4911,
    rawMaxZ: 0.4911,
    rawSizeX: 1.2462,
    rawSizeY: 1.7584,
    rawSizeZ: 0.9822,
    rawCenterX: -0.1768,
    rawCenterY: -0.3219,
    rawCenterZ: 0,
  },
  air_conditioner_lite: {
    id: 'air_conditioner_lite',
    url: './assets/props/home_fixtures/air_conditioner_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/air_conditioner_lite.glb',
    sourceStagingPath: 'assets_staging/air_conditioner_lite.glb',
    fileSizeBytes: 166876,
    triangles: 2779,
    maxTexturePx: 0,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: -0.444,
    rawMaxX: 1.1007,
    rawMinY: 4.1943,
    rawMaxY: 5.9836,
    rawMinZ: -3.4731,
    rawMaxZ: 3.4731,
    rawSizeX: 1.5447,
    rawSizeY: 1.7893,
    rawSizeZ: 6.9461,
    rawCenterX: 0.3283,
    rawCenterY: 5.0889,
    rawCenterZ: 0,
  },
  small_kitchen_with_oven_lite: {
    id: 'small_kitchen_with_oven_lite',
    url: './assets/props/home_fixtures/small_kitchen_with_oven_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/small_kitchen_with_oven_lite.glb',
    sourceStagingPath: 'assets_staging/small_kitchen_with_oven_lite.glb',
    fileSizeBytes: 1683036,
    triangles: 18000,
    maxTexturePx: 1024,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: -0.805,
    rawMaxX: 0.805,
    rawMinY: 0,
    rawMaxY: 0.9825,
    rawMinZ: -0.258,
    rawMaxZ: 0.3581,
    rawSizeX: 1.61,
    rawSizeY: 0.9825,
    rawSizeZ: 0.6161,
    rawCenterX: 0,
    rawCenterY: 0.4912,
    rawCenterZ: 0.05,
  },
  kitchen_sink_lite: {
    id: 'kitchen_sink_lite',
    url: './assets/props/home_fixtures/kitchen_sink_lite.glb',
    repoRelPath: 'public/assets/props/home_fixtures/kitchen_sink_lite.glb',
    sourceStagingPath: 'assets_staging/kitchen_sink_lite.glb',
    fileSizeBytes: 281984,
    triangles: 4822,
    maxTexturePx: 1024,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: -0.2926,
    rawMaxX: 0.2748,
    rawMinY: -0.3045,
    rawMaxY: 0.3266,
    rawMinZ: -0.4166,
    rawMaxZ: 0.4166,
    rawSizeX: 0.5674,
    rawSizeY: 0.6311,
    rawSizeZ: 0.8332,
    rawCenterX: -0.0089,
    rawCenterY: 0.0111,
    rawCenterZ: 0,
  },
  'refrigerator_3d_model_-_kitchen_appliance_lite': {
    id: 'refrigerator_3d_model_-_kitchen_appliance_lite',
    url: './assets/props/home_fixtures/refrigerator_3d_model_-_kitchen_appliance_lite.glb',
    repoRelPath:
      'public/assets/props/home_fixtures/refrigerator_3d_model_-_kitchen_appliance_lite.glb',
    sourceStagingPath: 'assets_staging/refrigerator_3d_model_-_kitchen_appliance_lite.glb',
    fileSizeBytes: 159576,
    triangles: 1963,
    maxTexturePx: 512,
    excludedMeshNames: [],
    excludedMaterialNames: [],
    rawMinX: -8.6612,
    rawMaxX: -5.7885,
    rawMinY: -0.01,
    rawMaxY: 7.3875,
    rawMinZ: 5.7054,
    rawMaxZ: 9.9097,
    rawSizeX: 2.8727,
    rawSizeY: 7.3976,
    rawSizeZ: 4.2043,
    rawCenterX: -7.2249,
    rawCenterY: 3.6887,
    rawCenterZ: 7.8076,
  },
};

export const HOME_FIXTURE_ASSET_IDS: readonly HomeFixtureAssetId[] = [
  'modern_bedroom_bed__3d_model_lite',
  'toilet__bathroom_3d_model_lite',
  'toilet_paper_holder_-_12mb_lite',
  'modern_basin_with_cabinet_lite',
  'freestanding_bathtub_in_white_acrylic_finish_lite',
  'washing_machine_lite',
  'air_conditioner_lite',
  'small_kitchen_with_oven_lite',
  'kitchen_sink_lite',
  'refrigerator_3d_model_-_kitchen_appliance_lite',
];

/**
 * PHASE 5-HOME5: 自宅 v3 GLB 原本は一切改変せず、
 * batchGroupByMaterial の静的結合から除外して非表示化する旧図形ノード群（45ノード、
 * うち Bed_Nightstand_* 2ノードは 5-HOME4 と合わせて Bed_* 全18ノード完全除外）。
 */
export const HOME5_REPLACED_PRIMITIVE_NODE_NAMES: ReadonlySet<string> = new Set<string>([
  // 2F 主寝室 旧ベッド一式（5-HOME4 の Bed_Nightstand_* 2ノードと合わせて Bed_* 全18ノード）
  'Bed_Base',
  'Bed_Duvet',
  'Bed_Head_LED',
  'Bed_Headboard',
  'Bed_LampBase_-0.05',
  'Bed_LampBase_-3.15',
  'Bed_LampShade_-0.05',
  'Bed_LampShade_-3.15',
  'Bed_LED_Under',
  'Bed_Mattress',
  'Bed_Pillow_L1',
  'Bed_Pillow_L2',
  'Bed_Pillow_R1',
  'Bed_Pillow_R2',
  'Bed_Rug',
  'Bed_Throw',
  // 1F 独立トイレ 旧設備一式（Toilet_* 全11ノード）
  'Toilet_Back',
  'Toilet_Base',
  'Toilet_Faucet',
  'Toilet_LED',
  'Toilet_Lid',
  'Toilet_MiniCounter',
  'Toilet_MiniSink',
  'Toilet_PaperRoll',
  'Toilet_PPHolder',
  'Toilet_Remote',
  'Toilet_Rim',
  // 2F 洗面化粧台 旧一式（Vanity_* 全7ノード）
  'Vanity_Basin',
  'Vanity_Cab',
  'Vanity_Faucet',
  'Vanity_LED_Under',
  'Vanity_Mirror',
  'Vanity_MirrorLED',
  'Vanity_Top',
  // 2F 独立型バスタブ 旧一式（Bathtub_* 全6ノード / 264 tris）
  'Bathtub_Bot',
  'Bathtub_LED',
  'Bathtub_WallB',
  'Bathtub_WallF',
  'Bathtub_WallL',
  'Bathtub_WallR',
  // 2F 洗濯機 旧一式（Washer_* 全3ノード）
  'Washer_Body',
  'Washer_DrumGlass',
  'Washer_DrumRing',
  // 1F / 2F 壁掛けエアコン 旧一式（2ノード）
  'AC_Unit_1F',
  'AC_Unit_2F',
]);

export type FixtureAxisAlign = 'center' | 'min' | 'max';

export interface HomeFixturePlacementSpec {
  readonly id: string;
  readonly assetId: HomeFixtureAssetId;
  readonly parentGroup: 'Home_Interior_1F' | 'Home_Interior_2F';
  /** スケール後・回転前のローカル軸整列基準（min=壁付け/床接地, center=中央揃え） */
  readonly alignX: FixtureAxisAlign;
  readonly alignY: FixtureAxisAlign;
  readonly alignZ: FixtureAxisAlign;
  /** 自宅 GLB ローカル基準の配置座標 */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
}

/**
 * PHASE 5-HOME5: 自宅 v3（Home_Interior_1F / Home_Interior_2F 配下＝28m内装距離カリング自動連動）へ
 * 配置する 7種8箇所の住宅設備・家電単一配置定義。
 * エアコンは 1F/2F で同一テンプレートのジオメトリ・マテリアルを 100% 共有クローン。
 */
export const HOME5_FIXTURE_PLACEMENTS: readonly HomeFixturePlacementSpec[] = [
  // 1. 2F 主寝室ベッド（2F床 Y=3.42m 接地・ヘッドボード北側 -Z・5-HOME4 ナイトテーブル2基と 21.5cm クリアランス）
  {
    id: 'home5_2f_bed',
    assetId: 'modern_bedroom_bed__3d_model_lite',
    parentGroup: 'Home_Interior_2F',
    alignX: 'center',
    alignY: 'min',
    alignZ: 'center',
    x: -1.6,
    y: 3.42,
    z: -2.73,
    rotY: Math.PI,
    scaleX: 1.1,
    scaleY: 1.08,
    scaleZ: 1.06,
  },
  // 2. 1F 独立トイレ本体（1Fトイレ床 Y=0.332m 接地・背面タンク北壁 -Z・正面 +Z・Door_Toilet_1F 開扉時 28cm クリアランス）
  {
    id: 'home5_1f_toilet',
    assetId: 'toilet__bathroom_3d_model_lite',
    parentGroup: 'Home_Interior_1F',
    alignX: 'center',
    alignY: 'min',
    alignZ: 'center',
    x: 2.7,
    y: 0.332,
    z: -5.79,
    rotY: Math.PI * 0.5,
    scaleX: 0.74,
    scaleY: 0.8,
    scaleZ: 0.68,
  },
  // 3. 1F 独立トイレ ペーパーホルダー（西壁 X=1.95m 壁付け・床から 0.72m [Y=1.052m]・開扉時 29cm クリアランス）
  {
    id: 'home5_1f_toilet_paper_holder',
    assetId: 'toilet_paper_holder_-_12mb_lite',
    parentGroup: 'Home_Interior_1F',
    alignX: 'min',
    alignY: 'center',
    alignZ: 'center',
    x: 1.95,
    y: 1.052,
    z: -5.52,
    rotY: 0,
    scaleX: 0.00062,
    scaleY: 0.00062,
    scaleZ: 0.00062,
  },
  // 4. 2F 洗面化粧台（ダブルボウル・2F洗面床 Y=3.432m 接地・背面北壁 -Z・前面 +Z・洗濯機と 57cm 離隔）
  {
    id: 'home5_2f_vanity',
    assetId: 'modern_basin_with_cabinet_lite',
    parentGroup: 'Home_Interior_2F',
    alignX: 'center',
    alignY: 'min',
    alignZ: 'center',
    x: 4.3,
    y: 3.432,
    z: -5.921,
    rotY: 0,
    scaleX: 0.9,
    scaleY: 1.02,
    scaleZ: 1.15,
  },
  // 5. 2F 独立型バスタブ（2F浴室床 Y=3.432m 接地・Shower_* / Bath_Stool / Door_Bath_2F と完全非干渉）
  {
    id: 'home5_2f_bathtub',
    assetId: 'freestanding_bathtub_in_white_acrylic_finish_lite',
    parentGroup: 'Home_Interior_2F',
    alignX: 'center',
    alignY: 'min',
    alignZ: 'center',
    x: 7.18,
    y: 3.432,
    z: -5.58,
    rotY: 0,
    scaleX: 0.88,
    scaleY: 0.88,
    scaleZ: 0.96,
  },
  // 6. 2F 洗濯機（2F洗面床 Y=3.432m 接地・西壁 X=3.36m 寄せ・ドラム扉/操作部 +X 通路向き・Door_Washroom_2F 非干渉）
  {
    id: 'home5_2f_washer',
    assetId: 'washing_machine_lite',
    parentGroup: 'Home_Interior_2F',
    alignX: 'center',
    alignY: 'min',
    alignZ: 'center',
    x: 3.69,
    y: 3.432,
    z: -4.775,
    rotY: Math.PI,
    scaleX: 0.53,
    scaleY: 0.6,
    scaleZ: 0.64,
  },
  // 7. 1F 壁掛けエアコン（北壁 Z=-6.24m 壁付け・吹出口 +Z LDK側・Y=2.52..2.815m・1モデル共有クローン）
  {
    id: 'home5_1f_ac',
    assetId: 'air_conditioner_lite',
    parentGroup: 'Home_Interior_1F',
    alignX: 'min',
    alignY: 'min',
    alignZ: 'center',
    x: 1.025,
    y: 2.52,
    z: -6.24,
    rotY: -Math.PI * 0.5,
    scaleX: 0.155,
    scaleY: 0.165,
    scaleZ: 0.138,
  },
  // 8. 2F 壁掛けエアコン（西壁 X=-4.04m 壁付け・吹出口 +X 主寝室側・Y=5.57..5.865m・1モデル共有クローン）
  {
    id: 'home5_2f_ac',
    assetId: 'air_conditioner_lite',
    parentGroup: 'Home_Interior_2F',
    alignX: 'min',
    alignY: 'min',
    alignZ: 'center',
    x: -4.04,
    y: 5.57,
    z: -4.875,
    rotY: 0,
    scaleX: 0.155,
    scaleY: 0.165,
    scaleZ: 0.138,
  },
];

/**
 * PHASE 5-HOME5: 独立型オーバルバスタブ（freestanding_bathtub_in_white_acrylic_finish_lite）の
 * 内寸実測（全周 360° で内壁半径比 >= 1.05）へ厳密同期する Bath_Water_Surface 制御パラメータ。
 */
export const HOME5_BATH_WATER_SYNC = {
  centerX: 7.18,
  centerZ: -5.58,
  /** 満水時の水面高さ（自宅ローカル Y: 浴槽内底 3.505m〜リム 4.047m の 72% 位置） */
  fullY: 3.872,
  /** 空水時の沈み込み量（emptyY = 3.592m > 浴槽内底 3.505m） */
  fillDropY: 0.28,
  /** オーバル水面の満水時半径（楕円内壁に 100% 収まり角はみ出し 0） */
  fullRadiusX: 0.704,
  fullRadiusZ: 0.374,
  /** 水位低下に伴う楕円半径の絞り係数（空水時 0.88 → 満水時 1.00） */
  emptyRadialScale: 0.88,
} as const;

/**
 * PHASE 5-HOME5: 2F ダブルボウル洗面化粧台（modern_basin_with_cabinet_lite）の
 * 蛇口吐水口・ボウル底・水音・インタラクト座標の厳密同期定義。
 * 洗濯機（西側）と干渉しない右ボウル（X=4.788）をメイン吐水先とし、左右ボウル双方へ
 * 滑らかなクロームグースネック水栓（1 DC 統合メッシュ）を天板後部へ配置して空中吐水を根絶する。
 */
export const HOME5_VANITY_FAUCET_SYNC = {
  counterTopY: 4.238,
  leftBasinCenterX: 3.812,
  rightBasinCenterX: 4.788,
  basinCenterZ: -5.921,
  faucetBaseZ: -6.125,
  /** 右ボウル水栓ノズル先端（水流の開始 Y） */
  spoutTipX: 4.788,
  spoutTipY: 4.445,
  spoutTipZ: -5.921,
  /** 右ボウル内底上面（水流の着水 Y・波紋 Y） */
  bowlInnerBottomY: 4.248,
  rippleY: 4.252,
  /** 徒歩インタラクト基準（洗面台前オープン立ち位置・半径 1.65m） */
  interactLocalX: 4.5,
  interactLocalY: 3.42,
  interactLocalZ: -5.15,
  interactRadius: 1.65,
} as const;

/**
 * 既存 Wash_Towel1 / Wash_Towel2 を旧天板位置（右ボウルと重なる X=4.62..4.90）から
 * 新ダブルボウル洗面台の左右ボウル間フラット天板（X=4.16..4.44, Y=4.238）へ 0 DC 再整列。
 */
export const HOME5_WASH_TOWEL_REALIGN = {
  nodeNames: ['Wash_Towel1', 'Wash_Towel2'] as readonly string[],
  deltaX: -0.46,
  deltaY: -0.014,
  deltaZ: -0.09,
} as const;

export interface HomeFixtureObbLocal {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * PHASE 5-HOME5: 置換した主要設備5箇所の自宅ローカル基準 OBB 整合定義。
 * （旧 Toilet_MiniCounter は非表示化に伴いコライダー登録を廃止し 1F トイレ内の動線を拡大）
 */
export const HOME5_OBB_OVERRIDES: Readonly<
  Record<'furn1f_toilet_bowl' | 'furn2f_vanity' | 'furn2f_washer' | 'furn2f_bathtub' | 'furn2f_bed', HomeFixtureObbLocal>
> = {
  furn1f_toilet_bowl: {
    minX: 2.44,
    maxX: 2.96,
    minY: 0.33,
    maxY: 1.3,
    minZ: -6.15,
    maxZ: -5.42,
  },
  furn2f_vanity: {
    minX: 3.49,
    maxX: 5.11,
    minY: 3.43,
    maxY: 4.38,
    minZ: -6.18,
    maxZ: -5.66,
  },
  furn2f_washer: {
    minX: 3.36,
    maxX: 4.02,
    minY: 3.43,
    maxY: 4.49,
    minZ: -5.09,
    maxZ: -4.46,
  },
  furn2f_bathtub: {
    minX: 6.31,
    maxX: 8.05,
    minY: 3.43,
    maxY: 4.05,
    minZ: -6.05,
    maxZ: -5.11,
  },
  furn2f_bed: {
    minX: -2.66,
    maxX: -0.54,
    minY: 3.42,
    maxY: 4.63,
    minZ: -3.94,
    maxZ: -1.52,
  },
};

/**
 * PHASE 5-HOME6: 自宅 v3 GLB 原本は無変更のまま、1F アイランドキッチン＆冷蔵庫の
 * 旧図形ノード（34静的ノード＋動的 Door_Fridge_Upper 1件＝計35ノード）を結合除外・非表示化。
 * - 壁装飾として活きる Kitchen_Backsplash、レンジフード（Kitchen_Hood_*）、北側背面カップボード＆電子レンジ＆ケトル、
 *   冷蔵庫庫内の飲食物＆LED（Fridge_Bottle/Can/Fruit/Milk/LED_Strip）およびまな板/洗剤類は非破壊維持・再整列する。
 */
export const HOME6_REPLACED_PRIMITIVE_NODE_NAMES: ReadonlySet<string> = new Set<string>([
  // 1F アイランドキッチン本体・天板・引出線・旧IH・鍋フライパン（16ノード）
  'Kitchen_BaseCab',
  'Kitchen_DrawerLine_-2.55',
  'Kitchen_DrawerLine_-1.65',
  'Kitchen_DrawerLine_-0.75',
  'Kitchen_DrawerLine_0.05',
  'KTop_Left',
  'KTop_Back',
  'KTop_Front',
  'KTop_Right',
  'IH_GlassTop',
  'IH_Ring_L',
  'IH_Ring_R',
  'Kitchen_Pan',
  'Kitchen_PanHandle',
  'Kitchen_Pot',
  'Kitchen_PotLid',
  // 1F アイランド旧流し台＆旧水栓（9ノード）
  'Sink_Bottom',
  'Sink_Drain',
  'Sink_Wall_B',
  'Sink_Wall_F',
  'Sink_Wall_L',
  'Sink_Wall_R',
  'Faucet_Base',
  'Faucet_Gooseneck',
  'Faucet_Lever',
  // 1F 旧冷蔵庫外装シェル＆旧大型棚（9ノード、Door_Fridge_Upper は別途動的非表示）
  'Fridge_FreezerBox',
  'Fridge_Back',
  'Fridge_Top',
  'Fridge_WallL',
  'Fridge_WallR',
  'Fridge_InnerBack',
  'Fridge_Shelf_1.28',
  'Fridge_Shelf_1.58',
  'Fridge_Shelf_1.88',
]);

/**
 * PHASE 5-HOME6: 1F システムキッチン（オーブン付き調理台）・ダブルボウル流し台＆蛇口・
 * 両開きステンレス冷蔵庫の 3 種 GLB 配置定義（すべて Home_Interior_1F 配下＝28m 内装距離カリング連動）。
 * - すべてのカウンター天板高さを Y = 1.220m（1F 床 Y = 0.320m + 0.900m）へ厳密統一
 * - 冷蔵庫と流し台は scaleX === scaleZ の等方 XZ スケールとし、扉/蛇口回転時のシア歪みを 0 に抑制
 */
export const HOME6_FIXTURE_PLACEMENTS: readonly HomeFixturePlacementSpec[] = [
  // 1. 1F オーブン付きシステムキッチン（西側アイランド・1F床 Y=0.32m 接地・天板 Y=1.220m・オーブン前面 -Z 通路向き・換気フード直下）
  {
    id: 'home6_1f_kitchen_oven',
    assetId: 'small_kitchen_with_oven_lite',
    parentGroup: 'Home_Interior_1F',
    alignX: 'center',
    alignY: 'min',
    alignZ: 'center',
    x: -2.49,
    y: 0.32,
    z: -4.16,
    rotY: Math.PI,
    scaleX: 1.155,
    scaleY: 1.0465,
    scaleZ: 1.22,
  },
  // 2. 1F ダブルボウルステンレスシンク＆蛇口（中央〜東側アイランド・リム下面 Y=1.220m 厳密着座・専用アンダーキャビネット内へ収容）
  {
    id: 'home6_1f_kitchen_sink',
    assetId: 'kitchen_sink_lite',
    parentGroup: 'Home_Interior_1F',
    alignX: 'center',
    alignY: 'min',
    alignZ: 'center',
    x: -1.0,
    y: 0.89723,
    z: -4.08,
    rotY: Math.PI * 0.5,
    scaleX: 1.06,
    scaleY: 1.06,
    scaleZ: 1.06,
  },
  // 3. 1F 両開きステンレス冷蔵庫（北壁 Z=-6.22m 寄せ・1F床 Y=0.32m 接地・正面 +Z 通路向き・scaleX===scaleZ で両扉ヒンジ無歪み開閉）
  {
    id: 'home6_1f_fridge',
    assetId: 'refrigerator_3d_model_-_kitchen_appliance_lite',
    parentGroup: 'Home_Interior_1F',
    alignX: 'min',
    alignY: 'min',
    alignZ: 'center',
    x: -0.15,
    y: 0.32,
    z: -6.22,
    rotY: -Math.PI * 0.5,
    scaleX: 0.222,
    scaleY: 0.2622,
    scaleZ: 0.222,
  },
];

export const HOME_ALL_FIXTURE_PLACEMENTS: readonly HomeFixturePlacementSpec[] = [
  ...HOME5_FIXTURE_PLACEMENTS,
  ...HOME6_FIXTURE_PLACEMENTS,
];

/**
 * PHASE 5-HOME6: kitchen_sink_lite.glb 蛇口（KitchenSinkFaucet）の 0mm 吐水同期定義。
 * 中央仕切り上（Z=0）ではなく西側ディープボウル内底面へ自然に着水するよう、
 * 蛇口ノードを垂直軸周りに +0.74 rad 旋回させた実測吐水先端座標（自宅 GLB ローカル基準）へ水流・波紋・水音を同期する。
 */
export const HOME6_KITCHEN_FAUCET_SYNC = {
  faucetNodeName: 'KitchenSinkFaucet',
  /** ダブルボウルの中央仕切りを避け西ボウル内へ正確に注水する旋回角（rad） */
  faucetSwivelRad: 0.74,
  counterTopY: 1.22,
  /** 旋回後 KitchenSinkFaucet_KitchenSink_0 の実測吐水口先端（自宅ローカル） */
  spoutTipX: -1.1402,
  spoutTipY: 1.4464,
  spoutTipZ: -3.9873,
  /** 吐水直下のステンレスボウル内底上面（自宅ローカル） */
  sinkInnerBottomY: 0.9469,
  /** 波紋リング高さ（底面 +4mm・Z-fighting 回避） */
  rippleY: 0.951,
  /** キッチン通路（北側）＆リビング側（南側）の双方から操作可能なインタラクト基準 */
  interactLocalX: -1.0,
  interactLocalY: 0.32,
  interactLocalZ: -4.08,
  interactRadius: 2.05,
} as const;

/**
 * PHASE 5-HOME6: refrigerator_3d_model_-_kitchen_appliance_lite.glb（9メッシュ・1,963 tris）の
 * ロード時 Union-Find 分離による両開きステンレス扉ヒンジ＆インタラクト同期定義。
 * - Object_4 は 3 連結島（外殻本体 44 tris / 右扉 119 tris / 左扉 150 tris）へ完全分離可能であり、
 *   ハンドル・トリム・ディスペンサー・温度表示（Object_5〜13）と統合して両側外開きピボットを構築する。
 */
export const HOME6_FRIDGE_SYNC = {
  bodyGroupName: 'Home6_FridgeCabinetBody',
  rightDoorPivotName: 'Home6_FridgeDoorRightPivot',
  leftDoorPivotName: 'Home6_FridgeDoorLeftPivot',
  /** raw GLB 座標系での左右扉ヒンジ位置 */
  rightDoorHingeRawX: -6.254,
  rightDoorHingeRawZ: 5.815,
  leftDoorHingeRawX: -6.254,
  leftDoorHingeRawZ: 9.678,
  /** 左右扉の境界（raw Z） */
  doorSplitMidRawZ: 7.745,
  /** 右扉（+X側）の外開き角度（東側通路へ開放） */
  rightDoorOpenRad: 1.65,
  /** 左扉（-X側）の外開き角度（北側カップボード非干渉の -83° 開放） */
  leftDoorOpenRad: -1.45,
  /** 徒歩インタラクト基準（冷蔵庫正面・キッチン通路側） */
  interactLocalX: -0.15,
  interactLocalY: 0.32,
  interactLocalZ: -5.18,
  interactRadius: 1.75,
} as const;

/**
 * 既存アイランド上のまな板・洗剤・スポンジを新ダブルボウルシンク東側の石天板（X∈[-0.55,+0.38], Y=1.22m）へ 0 DC 再整列。
 */
export const HOME6_KITCHEN_PROP_REALIGN = {
  nodeNames: ['Cutting_Board', 'Dish_Soap', 'Dish_Soap_Pump', 'Dish_Sponge'] as readonly string[],
  deltaX: 0.52,
  deltaY: 0.0,
  deltaZ: 0.0,
} as const;

/**
 * 既存冷蔵庫内の LED・牛乳・ドリンク・缶・フルーツを新カウンターデプス冷蔵庫の庫内（Z∈[-6.16,-5.71]）へ 0 DC 再整列。
 */
export const HOME6_FRIDGE_ITEM_REALIGN = {
  nodeNames: [
    'Fridge_LED_Strip',
    'Fridge_Bottle1',
    'Fridge_Bottle2',
    'Fridge_Can1',
    'Fridge_Can2',
    'Fridge_Can3',
    'Fridge_Fruit1',
    'Fridge_Fruit2',
    'Fridge_Milk1',
    'Fridge_Milk2',
  ] as readonly string[],
  deltaX: 0.0,
  deltaY: 0.0,
  deltaZ: -0.2,
} as const;

/**
 * PHASE 5-HOME6: 1F キッチンアイランド＆冷蔵庫の自宅ローカル基準 OBB 整合定義。
 */
export const HOME6_OBB_OVERRIDES: Readonly<
  Record<'furn1f_kitchen_island' | 'furn1f_kitchen_fridge', HomeFixtureObbLocal>
> = {
  furn1f_kitchen_island: {
    minX: -3.45,
    maxX: 0.4,
    minY: 0.32,
    maxY: 1.25,
    minZ: -4.55,
    maxZ: -3.55,
  },
  furn1f_kitchen_fridge: {
    minX: -0.62,
    maxX: 0.32,
    minY: 0.32,
    maxY: 2.26,
    minZ: -6.22,
    maxZ: -5.58,
  },
};

/**
 * 任意の配置定義に対する、自宅 GLB ローカル空間での最終実測 AABB を純粋計算する（テスト＆監査用）。
 */
export function computeFixturePlacedBounds(spec: HomeFixturePlacementSpec): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  const meta = HOME_FIXTURE_LIBRARY_MANIFEST[spec.assetId];
  const sx = spec.scaleX;
  const sy = spec.scaleY;
  const sz = spec.scaleZ;

  const offX =
    spec.alignX === 'min'
      ? -meta.rawMinX * sx
      : spec.alignX === 'max'
        ? -meta.rawMaxX * sx
        : -meta.rawCenterX * sx;
  const offY =
    spec.alignY === 'min'
      ? -meta.rawMinY * sy
      : spec.alignY === 'max'
        ? -meta.rawMaxY * sy
        : -meta.rawCenterY * sy;
  const offZ =
    spec.alignZ === 'min'
      ? -meta.rawMinZ * sz
      : spec.alignZ === 'max'
        ? -meta.rawMaxZ * sz
        : -meta.rawCenterZ * sz;

  const lx0 = meta.rawMinX * sx + offX;
  const lx1 = meta.rawMaxX * sx + offX;
  const ly0 = meta.rawMinY * sy + offY;
  const ly1 = meta.rawMaxY * sy + offY;
  const lz0 = meta.rawMinZ * sz + offZ;
  const lz1 = meta.rawMaxZ * sz + offZ;

  const c = Math.cos(spec.rotY);
  const s = Math.sin(spec.rotY);
  const cornersX = [lx0, lx1];
  const cornersZ = [lz0, lz1];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const cx of cornersX) {
    for (const cz of cornersZ) {
      const wx = spec.x + cx * c + cz * s;
      const wz = spec.z - cx * s + cz * c;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;
    }
  }
  return {
    minX,
    maxX,
    minY: spec.y + Math.min(ly0, ly1),
    maxY: spec.y + Math.max(ly0, ly1),
    minZ,
    maxZ,
  };
}
