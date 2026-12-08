/**
 * PHASE 5-HOME4: 自宅 v3（player_home_luxury_v3.glb）向け
 * Poly Haven CC0 共通家具ライブラリ配置定義・置換対象ノード一覧・TV再整列定数。
 *
 * - 純粋データ定義モジュール（Node 22 ユニットテストから Three.js / DOM なしで直接検証可能）
 * - すべての配置座標は自宅 GLB ローカル基準（1F床 Y=0.32m / 1F天井下端 Y=3.15m / 2F床 Y=3.42m / 2F天井下端 Y=6.14m）
 */

export type FurnitureAssetId =
  | 'modern_wooden_cabinet_1k'
  | 'modern_ceiling_lamp_01_1k'
  | 'side_table_01_1k'
  | 'wooden_display_shelves_01_1k'
  | 'steel_frame_shelves_02_1k';

export interface FurnitureAssetMeta {
  readonly id: FurnitureAssetId;
  readonly url: string;
  readonly polyHavenSlug: string;
  readonly license: 'CC0 1.0';
  readonly rawMinY: number;
  readonly rawMaxY: number;
  readonly rawSizeX: number;
  readonly rawSizeY: number;
  readonly rawSizeZ: number;
  readonly maxTexturePx: number;
}

export const FURNITURE_LIBRARY_MANIFEST: Readonly<Record<FurnitureAssetId, FurnitureAssetMeta>> = {
  modern_wooden_cabinet_1k: {
    id: 'modern_wooden_cabinet_1k',
    url: './assets/props/furniture/modern_wooden_cabinet_1k.glb',
    polyHavenSlug: 'modern_wooden_cabinet',
    license: 'CC0 1.0',
    rawMinY: 0.0,
    rawMaxY: 0.6802,
    rawSizeX: 2.44,
    rawSizeY: 0.6802,
    rawSizeZ: 0.6844,
    maxTexturePx: 1024,
  },
  modern_ceiling_lamp_01_1k: {
    id: 'modern_ceiling_lamp_01_1k',
    url: './assets/props/furniture/modern_ceiling_lamp_01_1k.glb',
    polyHavenSlug: 'modern_ceiling_lamp_01',
    license: 'CC0 1.0',
    rawMinY: 0.2211,
    rawMaxY: 1.1726,
    rawSizeX: 0.4316,
    rawSizeY: 0.9516,
    rawSizeZ: 0.4317,
    maxTexturePx: 1024,
  },
  side_table_01_1k: {
    id: 'side_table_01_1k',
    url: './assets/props/furniture/side_table_01_1k.glb',
    polyHavenSlug: 'side_table_01',
    license: 'CC0 1.0',
    rawMinY: -0.0024,
    rawMaxY: 0.5483,
    rawSizeX: 0.55,
    rawSizeY: 0.5507,
    rawSizeZ: 0.45,
    maxTexturePx: 1024,
  },
  wooden_display_shelves_01_1k: {
    id: 'wooden_display_shelves_01_1k',
    url: './assets/props/furniture/wooden_display_shelves_01_1k.glb',
    polyHavenSlug: 'wooden_display_shelves_01',
    license: 'CC0 1.0',
    rawMinY: 0.0004,
    rawMaxY: 1.5566,
    rawSizeX: 0.3715,
    rawSizeY: 1.5562,
    rawSizeZ: 1.0778,
    maxTexturePx: 1024,
  },
  steel_frame_shelves_02_1k: {
    id: 'steel_frame_shelves_02_1k',
    url: './assets/props/furniture/steel_frame_shelves_02_1k.glb',
    polyHavenSlug: 'steel_frame_shelves_02',
    license: 'CC0 1.0',
    rawMinY: -0.0011,
    rawMaxY: 2.1405,
    rawSizeX: 0.5933,
    rawSizeY: 2.1416,
    rawSizeZ: 0.5024,
    maxTexturePx: 1024,
  },
};

export const FURNITURE_ASSET_IDS: readonly FurnitureAssetId[] = [
  'modern_wooden_cabinet_1k',
  'modern_ceiling_lamp_01_1k',
  'side_table_01_1k',
  'wooden_display_shelves_01_1k',
  'steel_frame_shelves_02_1k',
];

/**
 * PHASE 5-HOME4: 自宅 v3 GLB の原本は破壊せず、
 * 静的結合（batchGroupByMaterial）から除外して非表示化する旧図形家具・簡易照明ノード一覧。
 */
export const HOME_REPLACED_PRIMITIVE_NODE_NAMES: ReadonlySet<string> = new Set<string>([
  // 1F リビング旧TVボード -> modern_wooden_cabinet_1k.glb
  'TV_Board',
  'TV_Board_LED',
  // 1F リビング旧簡易天井ダウンライト -> modern_ceiling_lamp_01_1k.glb
  'Downlight_-0.8_-1.6',
  'Downlight_-2.6_-1.6',
  'Downlight_-0.8_0.8',
  'Downlight_-2.6_0.8',
  // 2F 主寝室旧簡易天井ダウンライト -> modern_ceiling_lamp_01_1k.glb
  'Downlight2F_-1.6_0.2',
  'Downlight2F_-1.6_2.5',
  // 2F 主寝室旧ナイトテーブル2基 -> side_table_01_1k.glb × 2
  'Bed_Nightstand_-0.05',
  'Bed_Nightstand_-3.15',
]);

/**
 * 1F リビング TV_Frame / TV_Screen_Dynamic の Y 再整列オフセット（m）。
 * - 旧 TV_Frame 底面 Y=1.02m -> 新 Y=0.900m（modern_wooden_cabinet_1k 天板 Y=0.898m へ 2mm クリアランス接地）
 * - TV_Screen_Dynamic も同一 -0.12m 移動し、フレームと 0mm 整合を維持
 */
export const HOME_TV_REALIGN_DELTA_Y = -0.12;

export interface HomeFurnitureObbLocal {
  readonly colliderSuffix: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface HomeFurniturePlacementSpec {
  readonly id: string;
  readonly assetId: FurnitureAssetId;
  readonly parentGroup: 'Home_Interior_1F' | 'Home_Interior_2F';
  readonly alignMode: 'floor' | 'ceiling';
  /** 自宅 GLB ローカル座標（alignMode='floor'時は床Y、'ceiling'時は天井取付Y） */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
  /** 新規追加する最小限のローカル OBB（既存 OBB を流用する場合は null） */
  readonly extraObb: HomeFurnitureObbLocal | null;
}

/**
 * PHASE 5-HOME4: 自宅 v3 内へ配置する Poly Haven CC0 家具 5種（計8箇所）の単一配置定義。
 * すべて Home_Interior_1F / Home_Interior_2F 配下へ配置され、28m 内装距離カリングへ自動追従する。
 */
export const HOME_CC0_FURNITURE_PLACEMENTS: readonly HomeFurniturePlacementSpec[] = [
  // 1. 1F リビング TVボード刷新（床 Y=0.32m 接地・天板 Y=0.898m・既存 furn1f_tv_board OBB を流用）
  {
    id: 'home4_1f_tv_cabinet',
    assetId: 'modern_wooden_cabinet_1k',
    parentGroup: 'Home_Interior_1F',
    alignMode: 'floor',
    x: -1.5,
    y: 0.32,
    z: 3.71,
    rotY: Math.PI,
    scaleX: 1.0,
    scaleY: 0.85,
    scaleZ: 0.72,
    extraObb: null,
  },
  // 2. 1F リビング天井ペンダント照明（天井 Y=3.16m 吊り下げ・下端 Y=2.570m・頭上クリアランス 2.25m >= 2.2m）
  {
    id: 'home4_1f_ceiling_lamp',
    assetId: 'modern_ceiling_lamp_01_1k',
    parentGroup: 'Home_Interior_1F',
    alignMode: 'ceiling',
    x: -1.55,
    y: 3.16,
    z: 0.9,
    rotY: 0,
    scaleX: 1.15,
    scaleY: 0.62,
    scaleZ: 1.15,
    extraObb: null,
  },
  // 3. 2F 主寝室天井ペンダント照明（天井 Y=6.14m 吊り下げ・下端 Y=5.645m・頭上クリアランス 2.225m >= 2.2m）
  {
    id: 'home4_2f_ceiling_lamp',
    assetId: 'modern_ceiling_lamp_01_1k',
    parentGroup: 'Home_Interior_2F',
    alignMode: 'ceiling',
    x: -1.6,
    y: 6.14,
    z: -1.8,
    rotY: 0,
    scaleX: 1.1,
    scaleY: 0.52,
    scaleZ: 1.1,
    extraObb: null,
  },
  // 4. 2F 主寝室ナイトテーブル 右（床 Y=3.42m 接地・天板 Y=3.900m で既存 Bed_LampBase_-0.05 と 0mm 接地）
  {
    id: 'home4_2f_nightstand_r',
    assetId: 'side_table_01_1k',
    parentGroup: 'Home_Interior_2F',
    alignMode: 'floor',
    x: -0.05,
    y: 3.42,
    z: -3.51,
    rotY: 0,
    scaleX: 1.0,
    scaleY: 0.8716,
    scaleZ: 1.0,
    extraObb: null,
  },
  // 5. 2F 主寝室ナイトテーブル 左（床 Y=3.42m 接地・天板 Y=3.900m で既存 Bed_LampBase_-3.15 と 0mm 接地）
  {
    id: 'home4_2f_nightstand_l',
    assetId: 'side_table_01_1k',
    parentGroup: 'Home_Interior_2F',
    alignMode: 'floor',
    x: -3.15,
    y: 3.42,
    z: -3.51,
    rotY: 0,
    scaleX: 1.0,
    scaleY: 0.8716,
    scaleZ: 1.0,
    extraObb: null,
  },
  // 6. 1F リビング ソファ西側サイドテーブル（床 Y=0.32m 接地・動線非干渉）
  {
    id: 'home4_1f_sofa_side_table',
    assetId: 'side_table_01_1k',
    parentGroup: 'Home_Interior_1F',
    alignMode: 'floor',
    x: -2.85,
    y: 0.32,
    z: -0.35,
    rotY: Math.PI * 0.5,
    scaleX: 1.0,
    scaleY: 1.0,
    scaleZ: 1.0,
    extraObb: {
      colliderSuffix: 'furn1f_side_table',
      minX: -3.08,
      maxX: -2.62,
      minY: 0.32,
      maxY: 0.87,
      minZ: -0.63,
      maxZ: -0.07,
    },
  },
  // 7. 1F リビング西壁 飾り棚（床 Y=0.32m 接地・勝手口/キッチン/観葉植物と完全非干渉）
  {
    id: 'home4_1f_display_shelves',
    assetId: 'wooden_display_shelves_01_1k',
    parentGroup: 'Home_Interior_1F',
    alignMode: 'floor',
    x: -3.84,
    y: 0.32,
    z: 0.95,
    rotY: 0,
    scaleX: 1.0,
    scaleY: 1.0,
    scaleZ: 1.0,
    extraObb: {
      colliderSuffix: 'furn1f_display_shelves',
      minX: -4.03,
      maxX: -3.65,
      minY: 0.32,
      maxY: 1.88,
      minZ: 0.41,
      maxZ: 1.49,
    },
  },
  // 8. 2F 書斎 洗面所仕切り西壁沿い スチール収納棚（床 Y=3.42m 接地・窓/机/椅子/洗面所扉と完全非干渉）
  {
    id: 'home4_2f_steel_shelves',
    assetId: 'steel_frame_shelves_02_1k',
    parentGroup: 'Home_Interior_2F',
    alignMode: 'floor',
    x: 2.98,
    y: 3.42,
    z: -4.35,
    rotY: -Math.PI * 0.5,
    scaleX: 1.0,
    scaleY: 1.0,
    scaleZ: 1.0,
    extraObb: {
      colliderSuffix: 'furn2f_steel_shelves',
      minX: 2.72,
      maxX: 3.23,
      minY: 3.42,
      maxY: 5.56,
      minZ: -4.65,
      maxZ: -4.05,
    },
  },
];
