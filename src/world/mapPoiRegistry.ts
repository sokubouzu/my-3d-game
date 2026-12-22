/**
 * PHASE 6-MAP1: 全体マップ・目的地ピン用の独立 POI ＆ エリアレイアウトレジストリ。
 * - Three.js および他の world / gameplay / engine モジュールに一切依存しない純粋 TypeScript リーフモジュール。
 * - 街エリア（city）と竹芝エリア（takeshiba）の実コード座標を単一ソースとして管理する。
 * - 今後の竹芝拡張（桟橋・カフェ・科学館など）は MAP_POIS に 1 エントリ追加するだけで全体マップへ自動反映される。
 */

import {
  TAKESHIBA_BUILDING_COLLIDERS,
  TAKESHIBA_LAND_RECT,
  TAKESHIBA_WORLD_BOUNDS,
  type TakeshibaFacilityKind,
} from './takeshibaBaysideConfig';
import {
  ISLAND_BUILDING_COLLIDERS,
  ISLAND_WORLD_BOUNDS,
  type IslandFacilityKind,
} from './islandAreaConfig';

export type MapAreaId = 'city' | 'takeshiba' | 'island';

export type MapPoiCategory =
  | 'home'
  | 'garage'
  | 'station'
  | 'shop'
  | 'atm'
  | 'park'
  | 'plaza'
  | 'landmark'
  | 'waterfront';

export interface MapPoiEntry {
  readonly id: string;
  readonly area: MapAreaId;
  readonly x: number;
  readonly z: number;
  readonly category: MapPoiCategory;
  /** 子どもに分かりやすいひらがな併記ラベル */
  readonly label: string;
  /** マップ選択カードに表示するひとこと説明 */
  readonly shortNote: string;
  /** 1 = 全体ズーム時にもラベル優先表示, 2 = 拡大時・選択時にラベル表示 */
  readonly priority?: 1 | 2;
}

export interface MapPoiCategoryStyle {
  readonly label: string;
  readonly color: string;
  readonly bgColor: string;
  readonly icon: string;
}

export interface MapDestinationPin {
  readonly area: MapAreaId;
  readonly x: number;
  readonly z: number;
  readonly label: string;
  readonly poiId: string | null;
  readonly category: MapPoiCategory | 'custom';
}

export interface MapWorldBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface MapStaticRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly kind?:
    | 'home'
    | 'garage'
    | 'konbini'
    | 'temple'
    | 'commercial'
    | 'residential'
    | 'hero'
    | 'bg'
    | TakeshibaFacilityKind
    | IslandFacilityKind;
}

export interface MapStationStaticRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly entranceX: number;
  readonly entranceZ: number;
  readonly label: string;
}

export interface MapRailSegment {
  readonly x1: number;
  readonly z1: number;
  readonly x2: number;
  readonly z2: number;
}

export interface MapAreaDefinition {
  readonly id: MapAreaId;
  readonly label: string;
  readonly subtitle: string;
  /** 全体マップ描画・フィット用のワールド座標範囲 */
  readonly bounds: MapWorldBounds;
  /** プレイヤーが安全に移動できる実プレイ範囲 */
  readonly playableBounds: MapWorldBounds;
  /** ズームリセット（いまのばしょ）時の推奨スケール (px/m) */
  readonly focusPxPerMeter: number;
  /** 最小・最大ズーム (px/m) */
  readonly minPxPerMeter: number;
  readonly maxPxPerMeter: number;
  /** 駅舎フットプリント＆入口座標（駅のない島エリアでは null） */
  readonly stationRect: MapStationStaticRect | null;
  /** 鉄道路線（2D 線路表現） */
  readonly railSegments: readonly MapRailSegment[];
  /** 公園・緑地矩形 */
  readonly parkRects: readonly MapStaticRect[];
  /** 広場・ロータリー矩形 */
  readonly plazaRects: readonly MapStaticRect[];
  /** 海域・護岸ドロップ等の水辺矩形（竹芝エリア用） */
  readonly waterCutoutRects: readonly MapStaticRect[];
  /** 陸地ベース矩形（竹芝エリア用） */
  readonly landBaseRect: MapStaticRect | null;
  /** 静的建物シルエット（GLB 未ロード時や通常街区でも一貫した全体像を表示） */
  readonly staticBuildings: readonly MapStaticRect[];
  /** エリア内の駅 POI ID */
  readonly stationPoiId: string;
}

export const MAP_PIN_ARRIVAL_RADIUS_METERS = 10;

export const MAP_POI_CATEGORY_STYLES: Readonly<
  Record<MapPoiCategory | 'custom', MapPoiCategoryStyle>
> = {
  home: {
    label: 'じたく',
    color: '#fbbf24',
    bgColor: 'rgba(146, 64, 14, 0.94)',
    icon: '🏠',
  },
  garage: {
    label: 'ガレージ',
    color: '#38bdf8',
    bgColor: 'rgba(12, 74, 110, 0.94)',
    icon: '🚗',
  },
  station: {
    label: 'えき',
    color: '#38bdf8',
    bgColor: 'rgba(2, 132, 199, 0.96)',
    icon: '🚃',
  },
  shop: {
    label: 'おみせ',
    color: '#2dd4bf',
    bgColor: 'rgba(15, 118, 110, 0.94)',
    icon: '🏪',
  },
  atm: {
    label: 'ATM',
    color: '#a78bfa',
    bgColor: 'rgba(91, 33, 182, 0.94)',
    icon: '💳',
  },
  park: {
    label: 'こうえん',
    color: '#4ade80',
    bgColor: 'rgba(22, 101, 52, 0.94)',
    icon: '🌳',
  },
  plaza: {
    label: 'ひろば',
    color: '#facc15',
    bgColor: 'rgba(113, 63, 18, 0.92)',
    icon: '🧭',
  },
  landmark: {
    label: 'スポット',
    color: '#f472b6',
    bgColor: 'rgba(131, 24, 67, 0.94)',
    icon: '⛩️',
  },
  waterfront: {
    label: 'うみべ',
    color: '#67e8f9',
    bgColor: 'rgba(14, 116, 144, 0.94)',
    icon: '🌊',
  },
  custom: {
    label: 'えらんだ ばしょ',
    color: '#fb7185',
    bgColor: 'rgba(159, 18, 57, 0.96)',
    icon: '📍',
  },
};

/**
 * 市街地（city）の静的街区・建物シルエット（実コード cityLayout.ts / playerHomeBuilder.ts / japaneseLandmarks.ts / cityLotExteriors.ts 準拠）
 */
const CITY_STATIC_BUILDINGS: readonly MapStaticRect[] = [
  // 自宅＆マイガレージ（playerHomeBuilder.ts PLAYER_HOME_METRICS.minimapRect）
  { minX: -51.8, maxX: -33.3, minZ: -27.3, maxZ: -16.5, kind: 'home' },
  { minX: -51.8, maxX: -46.0, minZ: -26.0, maxZ: -16.8, kind: 'garage' },
  // コンビニ2店舗＆日本寺院（japaneseLandmarks.ts LANDMARK_MINIMAP_RECTS）
  { minX: -35.7, maxX: -18.0, minZ: -62.3, maxZ: -53.7, kind: 'konbini' },
  { minX: 18.0, maxX: 35.7, minZ: 65.2, maxZ: 73.8, kind: 'konbini' },
  { minX: 106.0, maxX: 114.0, minZ: -69.4, maxZ: -62.6, kind: 'temple' },
  // 外周西ガソリンスタンド（cityLotExteriors.ts lot_ext_w_gas_station）
  { minX: -98.0, maxX: -88.0, minZ: -86.0, maxZ: -66.0, kind: 'commercial' },
  // 内側コア市街地の主要住宅・店舗（cityLayout.ts）
  { minX: -25.0, maxX: -15.0, minZ: -28.0, maxZ: -16.0, kind: 'commercial' }, // いなかや
  { minX: 14.0, maxX: 22.0, minZ: -22.0, maxZ: -14.0, kind: 'residential' },
  { minX: 14.0, maxX: 22.0, minZ: -36.0, maxZ: -28.0, kind: 'residential' },
  { minX: 28.5, maxX: 39.5, minZ: -23.0, maxZ: -15.0, kind: 'residential' },
  { minX: 38.0, maxX: 54.0, minZ: -52.0, maxZ: -36.0, kind: 'residential' },
  { minX: -22.0, maxX: -14.0, minZ: 14.0, maxZ: 22.0, kind: 'residential' },
  { minX: -26.0, maxX: -14.0, minZ: 31.5, maxZ: 40.5, kind: 'residential' },
  { minX: -56.0, maxX: -44.0, minZ: 31.0, maxZ: 45.0, kind: 'commercial' }, // 靴屋
  { minX: 14.0, maxX: 22.0, minZ: 14.0, maxZ: 22.0, kind: 'residential' },
  { minX: 28.5, maxX: 39.5, minZ: 16.0, maxZ: 24.0, kind: 'residential' },
  { minX: 38.0, maxX: 54.0, minZ: 38.0, maxZ: 54.0, kind: 'residential' },
  // 外周エリア住宅・店舗（cityLayout.ts）
  { minX: -40.0, maxX: -28.0, minZ: -107.0, maxZ: -97.0, kind: 'residential' },
  { minX: -69.0, maxX: -59.0, minZ: -108.0, maxZ: -96.0, kind: 'commercial' },
  { minX: -105.0, maxX: -99.0, minZ: -45.0, maxZ: -39.0, kind: 'residential' },
  { minX: -108.0, maxX: -96.0, minZ: 38.0, maxZ: 46.0, kind: 'residential' },
  { minX: 99.0, maxX: 105.0, minZ: -43.0, maxZ: -37.0, kind: 'residential' },
  { minX: 98.5, maxX: 105.5, minZ: 36.5, maxZ: 47.5, kind: 'residential' },
  { minX: -73.0, maxX: -63.0, minZ: 95.0, maxZ: 109.0, kind: 'commercial' },
  { minX: 64.5, maxX: 71.5, minZ: 96.0, maxZ: 108.0, kind: 'residential' },
];

/**
 * PHASE 6-BAYSIDE1: 竹芝ベイサイドエリアの静的施設シルエット（takeshibaBaysideConfig.ts と完全一致）
 */
const TAKESHIBA_STATIC_BUILDINGS: readonly MapStaticRect[] =
  TAKESHIBA_BUILDING_COLLIDERS;

export const MAP_AREA_DEFINITIONS: Readonly<Record<MapAreaId, MapAreaDefinition>> = {
  city: {
    id: 'city',
    label: 'もとのまち',
    subtitle: 'じたく・こうえん・しょうてんがい・ちゅうおうえき',
    bounds: {
      minX: -724,
      maxX: 242,
      minZ: -180,
      maxZ: 180,
    },
    playableBounds: {
      minX: -718,
      maxX: 242,
      minZ: -174,
      maxZ: 174,
    },
    focusPxPerMeter: 2.35,
    minPxPerMeter: 0.45,
    maxPxPerMeter: 6.5,
    // trainStationBuilder.ts computeTrainStationLayout(CITY_TRAIN_STATION_SPEC) と一致
    stationRect: {
      minX: -17.85,
      maxX: 43.8,
      minZ: 146.15,
      maxZ: 173.95,
      entranceX: -0.65,
      entranceZ: 145.65,
      label: 'ちゅうおうえき',
    },
    railSegments: [{ x1: -180, z1: 161.2, x2: 180, z2: 161.2 }],
    parkRects: [{ minX: 14, maxX: 96, minZ: -120, maxZ: -84 }],
    plazaRects: [{ minX: -44, maxX: 44, minZ: 80, maxZ: 122.5 }],
    waterCutoutRects: [],
    landBaseRect: null,
    staticBuildings: CITY_STATIC_BUILDINGS,
    stationPoiId: 'city_station',
  },
  takeshiba: {
    id: 'takeshiba',
    label: 'たけしば',
    subtitle: 'うみべ の かんらんしゃ・すいぞくかん・ふなつきば',
    bounds: {
      minX: -90,
      maxX: 98,
      minZ: -86,
      maxZ: 96,
    },
    playableBounds: TAKESHIBA_WORLD_BOUNDS,
    focusPxPerMeter: 3.1,
    minPxPerMeter: 1.2,
    maxPxPerMeter: 8.5,
    // trainStationBuilder.ts computeTrainStationLayout(TAKESHIBA_TRAIN_STATION_SPEC) と一致
    stationRect: {
      minX: -28.35,
      maxX: 33.3,
      minZ: 60.95,
      maxZ: 88.75,
      entranceX: -11.15,
      entranceZ: 60.45,
      label: 'たけしばえき',
    },
    railSegments: [{ x1: -88, z1: 76.0, x2: 74, z2: 76.0 }],
    parkRects: [],
    plazaRects: [
      { minX: -36, maxX: 36, minZ: 44, maxZ: 59 },
      { minX: -20, maxX: 6, minZ: -22, maxZ: 58 },
    ],
    waterCutoutRects: [],
    landBaseRect: TAKESHIBA_LAND_RECT,
    staticBuildings: TAKESHIBA_STATIC_BUILDINGS,
    stationPoiId: 'takeshiba_station',
  },
  island: {
    id: 'island',
    label: 'しおかぜじま',
    subtitle: 'しろい すなはま・しおかぜ とうだい・かいぞく の いりえ',
    bounds: {
      minX: -76,
      maxX: 98,
      minZ: -68,
      maxZ: 78,
    },
    playableBounds: ISLAND_WORLD_BOUNDS,
    focusPxPerMeter: 3.1,
    minPxPerMeter: 1.25,
    maxPxPerMeter: 8.5,
    stationRect: null,
    railSegments: [],
    parkRects: [],
    plazaRects: [],
    waterCutoutRects: [],
    landBaseRect: null,
    staticBuildings: ISLAND_BUILDING_COLLIDERS,
    stationPoiId: 'island_pier',
  },
};

/**
 * 全エリアの主要スポット（POI）レジストリ。
 * 将来の拡張（竹芝の桟橋・カフェ・科学館など）は、ここへ 1 エントリ追加するだけで
 * 全体マップ・スポット一覧・目的地ピンガイドへ自動反映される。
 */
export const MAP_POIS: readonly MapPoiEntry[] = [
  // =========================================================================
  // もとのまち（city）
  // =========================================================================
  {
    id: 'city_home',
    area: 'city',
    x: -39.3,
    z: -16.6,
    category: 'home',
    label: 'じたく（自宅）',
    shortNote: 'ベッドできゅうけい・セーブ・きがえができる 2かいだてのいえ',
    priority: 1,
  },
  {
    id: 'city_garage',
    area: 'city',
    x: -48.9,
    z: -16.7,
    category: 'garage',
    label: 'マイガレージ',
    shortNote: 'くるまの ほかん や ペイント へんこう が できる',
    priority: 2,
  },
  {
    id: 'city_station',
    area: 'city',
    x: -0.65,
    z: 145.65,
    category: 'station',
    label: 'ちゅうおうえき（中央駅）',
    shortNote: 'きっぷを かって でんしゃで たけしば へ いこう！',
    priority: 1,
  },
  {
    id: 'city_konbini_north',
    area: 'city',
    x: -19.9,
    z: -59.5,
    category: 'shop',
    label: 'きたどおり コンビニ',
    shortNote: 'なかにはいって おかいもの や けいさんれんしゅう が できる',
    priority: 1,
  },
  {
    id: 'city_atm_north',
    area: 'city',
    x: -24.6,
    z: -60.8,
    category: 'atm',
    label: 'ぎんこう ATM',
    shortNote: 'きたどおり コンビニ の なか（おかねの あずけ・ひきだし）',
    priority: 2,
  },
  {
    id: 'city_park',
    area: 'city',
    x: 55.0,
    z: -102.0,
    category: 'park',
    label: 'さくら ちゅうおう こうえん',
    shortNote: 'ふんすい・ブランコ・すべりだい・もくば で あそべる',
    priority: 1,
  },
  {
    id: 'city_plaza',
    area: 'city',
    x: 0.0,
    z: 104.0,
    category: 'plaza',
    label: 'えきまえ ロータリー',
    shortNote: 'とけいとう と バスてい が ある ちゅうおう ひろば',
    priority: 1,
  },
  {
    id: 'city_temple',
    area: 'city',
    x: 104.0,
    z: -66.0,
    category: 'landmark',
    label: 'にほん じいん・とりい',
    shortNote: 'あかい とりい と さくら が きれいな しずかな おてら',
    priority: 1,
  },
  {
    id: 'city_east_street',
    area: 'city',
    x: 192.3,
    z: -4.3,
    category: 'shop',
    label: 'ひがし しょうてんがい',
    shortNote: 'ちょうちん が ならぶ にほん の しょうてんがい',
    priority: 1,
  },
  {
    id: 'city_west_newtown',
    area: 'city',
    x: -265.0,
    z: 0.0,
    category: 'landmark',
    label: 'にし しんとしん',
    shortNote: 'たかい ビル が たちならぶ ひろい おおどおり',
    priority: 1,
  },
  {
    id: 'city_konbini_south',
    area: 'city',
    x: 26.8,
    z: 69.5,
    category: 'shop',
    label: 'みなみどおり コンビニ',
    shortNote: 'えきまえ ロータリー の ちかく に ある おみせ',
    priority: 2,
  },
  {
    id: 'city_gas_station',
    area: 'city',
    x: -104.0,
    z: -76.0,
    category: 'landmark',
    label: 'ガソリンスタンド',
    shortNote: 'がいしゅう どうろ ぞい の ガソリンスタンド',
    priority: 2,
  },
  {
    id: 'city_shoe_store',
    area: 'city',
    x: -50.0,
    z: 38.0,
    category: 'shop',
    label: 'くつやさん（なんせい）',
    shortNote: 'ちゅうしゃじょう つき の おみせ',
    priority: 2,
  },

  // =========================================================================
  // たけしば（takeshiba — PHASE 6-BAYSIDE1 ベイサイド観光区画）
  // =========================================================================
  {
    id: 'takeshiba_station',
    area: 'takeshiba',
    x: -11.15,
    z: 57.0,
    category: 'station',
    label: 'たけしばえき（竹芝駅）',
    shortNote: 'でんしゃ で もとのまち（ちゅうおうえき）へ かえれる',
    priority: 1,
  },
  {
    id: 'takeshiba_ferris_wheel',
    area: 'takeshiba',
    x: 43.0,
    z: -8.0,
    category: 'landmark',
    label: 'たけしば だいかんらんしゃ',
    shortNote: 'うみべ で ゆっくり まわる カラフルな だい かんらんしゃ',
    priority: 1,
  },
  {
    id: 'takeshiba_aquarium',
    area: 'takeshiba',
    x: -44.0,
    z: 8.5,
    category: 'waterfront',
    label: 'たけしば すいぞくかん',
    shortNote: 'なみの やね と イルカ・クジラ の すいそう が めじるし',
    priority: 1,
  },
  {
    id: 'takeshiba_pier',
    area: 'takeshiba',
    x: -7.0,
    z: -52.0,
    category: 'waterfront',
    label: 'ふなつきば / ゆうらんせん',
    shortNote: 'ゆらゆら ゆれる ゆうらんせん と とうだい・つりばし が みえる',
    priority: 1,
  },
  {
    id: 'takeshiba_market',
    area: 'takeshiba',
    x: -30.0,
    z: 35.5,
    category: 'shop',
    label: 'おみやげ たけしばマーケット',
    shortNote: 'ぬいぐるみ や おかし が ならぶ あかるい おみやげやさん',
    priority: 1,
  },
  {
    id: 'takeshiba_restaurant',
    area: 'takeshiba',
    x: 34.0,
    z: 26.0,
    category: 'shop',
    label: 'うみべの レストラン',
    shortNote: 'テラスせき つきの おいしい シーフード レストラン',
    priority: 1,
  },
  {
    id: 'takeshiba_cafe',
    area: 'takeshiba',
    x: 17.0,
    z: 2.0,
    category: 'shop',
    label: 'うみべの カフェ＆テラス',
    shortNote: 'パラソル の した で うみ を みながら やすめる カフェ',
    priority: 2,
  },
  {
    id: 'takeshiba_food_stalls',
    area: 'takeshiba',
    x: 22.8,
    z: 36.5,
    category: 'shop',
    label: 'うみべの やたい（ソフト・たこやき）',
    shortNote: 'ソフトクリーム・たこやき・クレープ の カラフルな おみせ',
    priority: 2,
  },
  {
    id: 'takeshiba_boardwalk',
    area: 'takeshiba',
    x: -24.0,
    z: -33.0,
    category: 'plaza',
    label: 'ベイサイド ウッドデッキ',
    shortNote: 'とうきょうわん と カモメ を ながめる うみべ の さんぽみち',
    priority: 2,
  },

  // =========================================================================
  // しおかぜじま（island — PHASE 6-ISLAND1a 潮風島）
  // =========================================================================
  {
    id: 'island_pier',
    area: 'island',
    x: -34.0,
    z: 48.0,
    category: 'waterfront',
    label: 'しまの さんばし（ふなつきば）',
    shortNote: 'たけしば からの ふね が つく きづくり の さんばし',
    priority: 1,
  },
  {
    id: 'island_info',
    area: 'island',
    x: -18.5,
    z: 31.8,
    category: 'shop',
    label: 'しまの あんないじょ',
    shortNote: 'たけしば ゆき の ふねのきっぷ が かえる ガラスの あんないじょ',
    priority: 1,
  },
  {
    id: 'island_beach',
    area: 'island',
    x: 4.0,
    z: 33.5,
    category: 'waterfront',
    label: 'しろい すなはま ビーチ',
    shortNote: 'パラソル と ビーチチェア が ならぶ なんごく リゾート',
    priority: 1,
  },
  {
    id: 'island_forest_path',
    area: 'island',
    x: -1.5,
    z: 2.0,
    category: 'park',
    label: 'ヤシの もりの こみち',
    shortNote: 'ヤシのき と こうようじゅ に かこまれた さんさくろ',
    priority: 2,
  },
  {
    id: 'island_lighthouse',
    area: 'island',
    x: 0.0,
    z: -36.0,
    category: 'landmark',
    label: 'しおかぜ とうだい＆てんぼう台',
    shortNote: 'たかだい から ふじさん と とうだい の ひかり が みえるよ',
    priority: 1,
  },
  {
    id: 'island_pirate_cove',
    area: 'island',
    x: 43.0,
    z: 2.0,
    category: 'landmark',
    label: 'かいぞく の いりえ',
    shortNote: 'おおきな いわ の おく に ひみつ の たからばこ と おきあいの サメ',
    priority: 1,
  },
  {
    id: 'island_fishing_shop',
    area: 'island',
    x: -31.2,
    z: 24.6,
    category: 'shop',
    label: 'しおかぜ つりぐや',
    shortNote: 'さお レンタル・こうにゅう・エサ・かいとり・すいぞくかん おくり',
    priority: 1,
  },
  {
    id: 'island_bbq_kitchen',
    area: 'island',
    x: -37.2,
    z: 23.8,
    category: 'shop',
    label: 'うみべ BBQ キッチン',
    shortNote: 'つった さかな を やいて パワーアップ バフ を もらえる！',
    priority: 2,
  },
  {
    id: 'island_fish_spot_pier',
    area: 'island',
    x: -38.6,
    z: 46.5,
    category: 'waterfront',
    label: 'つりスポット：さんばし',
    shortNote: 'にゅうもん〜ちゅうきゅう：アジ・サバ・キス・よるの タチウオ',
    priority: 2,
  },
  {
    id: 'island_fish_spot_beach',
    area: 'island',
    x: 6.4,
    z: 39.8,
    category: 'waterfront',
    label: 'つりスポット：ビーチ',
    shortNote: 'えんとう サーフ：ヒラメ・マダイ・ナブラ の シイラ',
    priority: 2,
  },
  {
    id: 'island_fish_spot_cove',
    area: 'island',
    x: 48.2,
    z: 16.2,
    category: 'waterfront',
    label: 'つりスポット：いりえ いわば',
    shortNote: 'じょうきゅう：イシダイ・ブリ・クエ・でんせつ の クロマグロ！',
    priority: 2,
  },
  {
    id: 'island_kuroshio_stand',
    area: 'island',
    x: -11.4,
    z: 26.8,
    category: 'landmark',
    label: '150ねんまえ の きろく',
    shortNote: 'くろしおごう の ふるい しんぶん きりぬき と かいず スタンド',
    priority: 2,
  },
  {
    id: 'island_kuroshio_vault',
    area: 'island',
    x: 39.2,
    z: -2.0,
    category: 'landmark',
    label: 'くろしお の ふういん せきひ',
    shortNote: 'かいぞく の いりえ の おく に ある 4つ の もんしょう の いし とびら',
    priority: 2,
  },
];

export function getMapAreaDefinition(area: MapAreaId): MapAreaDefinition {
  return MAP_AREA_DEFINITIONS[area];
}

export function getMapPoisByArea(area: MapAreaId): readonly MapPoiEntry[] {
  return MAP_POIS.filter((poi) => poi.area === area);
}

export function findMapPoiById(id: string): MapPoiEntry | null {
  for (let i = 0; i < MAP_POIS.length; i += 1) {
    if (MAP_POIS[i].id === id) {
      return MAP_POIS[i];
    }
  }
  return null;
}

export function getPoiCategoryStyle(
  category: MapPoiCategory | 'custom',
): MapPoiCategoryStyle {
  return MAP_POI_CATEGORY_STYLES[category];
}

export function computeDistanceMeters(
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  return Math.hypot(bx - ax, bz - az);
}

export function formatDistanceMeters(meters: number): string {
  const safe = Math.max(0, Number.isFinite(meters) ? meters : 0);
  if (safe >= 1000) {
    return `${(safe / 1000).toFixed(1)}km`;
  }
  return `${Math.round(safe)}m`;
}

export function hasArrivedAtDestinationPin(
  pin: MapDestinationPin | null,
  playerArea: MapAreaId,
  playerX: number,
  playerZ: number,
  arrivalRadiusMeters: number = MAP_PIN_ARRIVAL_RADIUS_METERS,
): boolean {
  if (!pin) return false;
  if (pin.area !== playerArea) return false;
  const dist = computeDistanceMeters(playerX, playerZ, pin.x, pin.z);
  return dist <= arrivalRadiusMeters;
}

export function createDestinationPinFromPoi(poi: MapPoiEntry): MapDestinationPin {
  return {
    area: poi.area,
    x: poi.x,
    z: poi.z,
    label: poi.label,
    poiId: poi.id,
    category: poi.category,
  };
}

export function createCustomDestinationPin(
  area: MapAreaId,
  x: number,
  z: number,
): MapDestinationPin {
  const clamped = clampWorldPointToArea(area, x, z);
  const areaLabel = MAP_AREA_DEFINITIONS[area].label;
  return {
    area,
    x: Math.round(clamped.x * 10) / 10,
    z: Math.round(clamped.z * 10) / 10,
    label: `${areaLabel} の ピン`,
    poiId: null,
    category: 'custom',
  };
}

export function clampWorldPointToArea(
  area: MapAreaId,
  wx: number,
  wz: number,
): { x: number; z: number } {
  const b = MAP_AREA_DEFINITIONS[area].playableBounds;
  return {
    x: Math.max(b.minX, Math.min(b.maxX, wx)),
    z: Math.max(b.minZ, Math.min(b.maxZ, wz)),
  };
}

export function findNearestPoiAtWorldPoint(
  area: MapAreaId,
  wx: number,
  wz: number,
  maxRadiusMeters: number,
): MapPoiEntry | null {
  let best: MapPoiEntry | null = null;
  let bestDistSq = maxRadiusMeters * maxRadiusMeters;
  for (let i = 0; i < MAP_POIS.length; i += 1) {
    const poi = MAP_POIS[i];
    if (poi.area !== area) continue;
    const dx = poi.x - wx;
    const dz = poi.z - wz;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      best = poi;
    }
  }
  return best;
}

export function worldToCanvasPoint(
  wx: number,
  wz: number,
  viewCenterX: number,
  viewCenterZ: number,
  pxPerMeter: number,
  canvasW: number,
  canvasH: number,
): { x: number; y: number } {
  return {
    x: canvasW * 0.5 + (wx - viewCenterX) * pxPerMeter,
    y: canvasH * 0.5 + (wz - viewCenterZ) * pxPerMeter,
  };
}

export function canvasToWorldPoint(
  sx: number,
  sy: number,
  viewCenterX: number,
  viewCenterZ: number,
  pxPerMeter: number,
  canvasW: number,
  canvasH: number,
): { x: number; z: number } {
  const safeScale = Math.max(0.05, pxPerMeter);
  return {
    x: viewCenterX + (sx - canvasW * 0.5) / safeScale,
    z: viewCenterZ + (sy - canvasH * 0.5) / safeScale,
  };
}

export function computeFitViewForBounds(
  bounds: MapWorldBounds,
  canvasW: number,
  canvasH: number,
  paddingPx = 28,
): { centerX: number; centerZ: number; pxPerMeter: number } {
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
  const availW = Math.max(40, canvasW - paddingPx * 2);
  const availH = Math.max(40, canvasH - paddingPx * 2);
  const pxPerMeter = Math.min(availW / spanX, availH / spanZ);
  return {
    centerX: (bounds.minX + bounds.maxX) * 0.5,
    centerZ: (bounds.minZ + bounds.maxZ) * 0.5,
    pxPerMeter: Math.max(0.2, pxPerMeter),
  };
}

export function clampViewCenterToBounds(
  centerX: number,
  centerZ: number,
  bounds: MapWorldBounds,
  marginMeters = 40,
): { centerX: number; centerZ: number } {
  return {
    centerX: Math.max(
      bounds.minX - marginMeters,
      Math.min(bounds.maxX + marginMeters, centerX),
    ),
    centerZ: Math.max(
      bounds.minZ - marginMeters,
      Math.min(bounds.maxZ + marginMeters, centerZ),
    ),
  };
}
