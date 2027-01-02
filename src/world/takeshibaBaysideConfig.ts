/**
 * PHASE 6-BAYSIDE1: 竹芝ベイサイドエリアの単一ソース配置・レイアウト・コライダー定数。
 * - Three.js や他モジュールに一切依存しない純粋 TypeScript リーフモジュール（循環参照・TDZ 完全ゼロ）。
 * - 3D 建築・InstancedMesh 街具・当たり判定 OBB・観光客 NPC・ミニマップ・全体マップのすべてが
 *   このファイルの座標定義を参照するため、見た目と当たり判定・マップ表示が 0mm で完全一致する。
 */

export const TAKESHIBA_ROOT_NAME = 'TakeshibaDistrictRoot';

/** 竹芝駅（TAKESHIBA_TRAIN_STATION_SPEC.baseGroundY = 0.06）と厳密一致する基準地盤高さ (m) */
export const TAKESHIBA_BASE_GROUND_Y = 0.06;
export const TAKESHIBA_PROMENADE_Y = 0.068;
export const TAKESHIBA_BOARDWALK_Y = 0.076;
export const TAKESHIBA_PIER_Y = 0.082;
export const TAKESHIBA_WATER_Y = -1.35;

export interface TakeshibaRect2D {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export const TAKESHIBA_WORLD_BOUNDS: TakeshibaRect2D = {
  minX: -74.5,
  maxX: 121.6,
  minZ: -64.0,
  maxZ: 89.5,
};

/** 陸地舗装ベース（幅 150m × 奥行 134m） */
export const TAKESHIBA_LAND_RECT: TakeshibaRect2D = {
  minX: -75.0,
  maxX: 74.0,
  minZ: -44.0,
  maxZ: 90.0,
};

/** ウッドデッキ・海辺プロムナード帯（北岸・東岸） */
export const TAKESHIBA_BOARDWALK_RECTS: readonly TakeshibaRect2D[] = [
  // 北側ベイサイドウッドデッキ（幅 148m × 奥行 22m）
  { minX: -74.0, maxX: 74.0, minZ: -44.0, maxZ: -22.0 },
  // 東側海辺プロムナード（幅 14m × 奥行 81m）
  { minX: 60.0, maxX: 74.0, minZ: -22.0, maxZ: 59.0 },
];

/** 海へ突き出す船着き場・木製桟橋（幅 22m × 奥行 20m） */
export const TAKESHIBA_PIER_RECT: TakeshibaRect2D = {
  minX: -18.0,
  maxX: 4.0,
  minZ: -64.0,
  maxZ: -44.0,
};

/** 竹芝駅正面から桟橋へ直通する中央メインストリート舗装 */
export const TAKESHIBA_MAIN_BOULEVARD_RECT: TakeshibaRect2D = {
  minX: -20.0,
  maxX: 6.0,
  minZ: -22.0,
  maxZ: 58.0,
};

/** 駅前ウェルカム広場 */
export const TAKESHIBA_STATION_PLAZA_RECT: TakeshibaRect2D = {
  minX: -36.0,
  maxX: 36.0,
  minZ: 44.0,
  maxZ: 59.0,
};

/** 海辺の緑地帯・芝生パークポケット（ミニマップ・3D 両方で同期） */
export const TAKESHIBA_GREEN_PATCHES: readonly TakeshibaRect2D[] = [
  { minX: -72.0, maxX: -63.0, minZ: -18.0, maxZ: 46.0 },
  { minX: 25.5, maxX: 32.0, minZ: -16.0, maxZ: 12.0 },
  { minX: -30.0, maxX: -22.0, minZ: -16.0, maxZ: 6.0 },
];

export type TakeshibaFacilityKind =
  | 'aquarium'
  | 'ferris_wheel'
  | 'restaurant'
  | 'cafe'
  | 'market'
  | 'stall'
  | 'pier_shelter'
  | 'monument'
  | 'arena';

export interface TakeshibaBuildingRect {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly maxY: number;
  readonly kind: TakeshibaFacilityKind;
  readonly label: string;
}

/**
 * 竹芝ベイサイドエリアの全主要施設フットプリント（3D 建築・OBB コライダー・ミニマップ単一ソース）。
 */
export const TAKESHIBA_BUILDING_COLLIDERS: readonly TakeshibaBuildingRect[] = [
  {
    id: 'bayside_aquarium',
    minX: -61.0,
    maxX: -27.0,
    minZ: -16.0,
    maxZ: 6.0,
    maxY: 14.5,
    kind: 'aquarium',
    label: 'すいぞくかん',
  },
  {
    id: 'bayside_aquarium_monument',
    minX: -49.5,
    maxX: -38.5,
    minZ: 11.5,
    maxZ: 18.5,
    maxY: 4.8,
    kind: 'monument',
    label: 'イルカすいそう',
  },
  {
    id: 'bayside_souvenir_market',
    minX: -57.0,
    maxX: -31.0,
    minZ: 28.0,
    maxZ: 43.0,
    maxY: 9.2,
    kind: 'market',
    label: 'おみやげ',
  },
  {
    id: 'bayside_ferris_wheel_base',
    minX: 33.0,
    maxX: 53.0,
    minZ: -16.0,
    maxZ: 0.0,
    maxY: 47.0,
    kind: 'ferris_wheel',
    label: 'かんらんしゃ',
  },
  {
    id: 'bayside_seaside_cafe',
    minX: 10.0,
    maxX: 24.0,
    minZ: 4.0,
    maxZ: 16.0,
    maxY: 7.4,
    kind: 'cafe',
    label: 'カフェ',
  },
  {
    id: 'bayside_seafood_restaurant',
    minX: 34.0,
    maxX: 56.0,
    minZ: 18.0,
    maxZ: 34.0,
    maxY: 10.6,
    kind: 'restaurant',
    label: 'レストラン',
  },
  {
    id: 'bayside_stall_softcream',
    minX: 10.0,
    maxX: 16.5,
    minZ: 38.5,
    maxZ: 43.5,
    maxY: 4.2,
    kind: 'stall',
    label: 'ソフトクリーム',
  },
  {
    id: 'bayside_stall_takoyaki',
    minX: 19.5,
    maxX: 26.0,
    minZ: 38.5,
    maxZ: 43.5,
    maxY: 4.2,
    kind: 'stall',
    label: 'たこやき',
  },
  {
    id: 'bayside_stall_crepe',
    minX: 29.0,
    maxX: 35.5,
    minZ: 38.5,
    maxZ: 43.5,
    maxY: 4.2,
    kind: 'stall',
    label: 'クレープ',
  },
  {
    id: 'bayside_pier_shelter',
    minX: -16.8,
    maxX: -12.6,
    minZ: -52.5,
    maxZ: -46.5,
    maxY: 3.8,
    kind: 'pier_shelter',
    label: 'ふなつきば',
  },
  {
    id: 'bayside_zero_frontier_arena',
    minX: 96.4,
    maxX: 111.86,
    minZ: 24.9,
    maxZ: 56.4,
    maxY: 16.5,
    kind: 'arena',
    label: 'VRアリーナ',
  },
];

/** 観覧車の中心座標・回転仕様 */
export const TAKESHIBA_FERRIS_WHEEL_SPEC = {
  centerX: 43.0,
  centerZ: -8.0,
  baseY: TAKESHIBA_BASE_GROUND_Y,
  hubHeight: 26.5,
  wheelRadius: 20.0,
  rotationY: -0.26,
  gondolaCount: 16,
  angularSpeedRadSec: 0.11,
} as const;

/** 海辺の転落防止柵・エリア外周安全壁セグメント（見た目＋連続 OBB を単一ソース化） */
export interface TakeshibaRailingSegment {
  readonly id: string;
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly kind: 'waterfront_rail' | 'pier_rail' | 'track_fence' | 'perimeter_wall';
}

export const TAKESHIBA_RAILING_SEGMENTS: readonly TakeshibaRailingSegment[] = [
  // 北岸ウォーターフロント転落防止柵（桟橋入口 X∈[-18, +4] を開放）
  { id: 'rail_north_west', x0: -73.8, z0: -43.7, x1: -18.0, z1: -43.7, kind: 'waterfront_rail' },
  { id: 'rail_north_east', x0: 4.0, z0: -43.7, x1: 73.7, z1: -43.7, kind: 'waterfront_rail' },
  // 桟橋（船着き場）3辺の転落防止柵
  { id: 'rail_pier_west', x0: -17.7, z0: -43.7, x1: -17.7, z1: -63.7, kind: 'pier_rail' },
  { id: 'rail_pier_east', x0: 3.7, z0: -43.7, x1: 3.7, z1: -63.7, kind: 'pier_rail' },
  { id: 'rail_pier_tip', x0: -17.7, z0: -63.7, x1: 3.7, z1: -63.7, kind: 'pier_rail' },
  // 東岸ウォーターフロント転落防止柵（PHASE 7-ZF1: Z∈[45.2, 58.0] を ZERO FRONTIER ARENA 拡張デッキ口として開放）
  { id: 'rail_east_shore', x0: 73.7, z0: -43.7, x1: 73.7, z1: 45.2, kind: 'waterfront_rail' },
  // 西側エリア外周プロムナード壁
  { id: 'wall_west_border', x0: -73.8, z0: -43.7, x1: -73.8, z1: 59.0, kind: 'perimeter_wall' },
  // 線路沿い安全フェンス（竹芝駅左右・線路侵入と転落を防止）
  { id: 'fence_track_west', x0: -73.8, z0: 59.0, x1: -28.6, z1: 59.0, kind: 'track_fence' },
  { id: 'fence_track_west_ret', x0: -28.6, z0: 59.0, x1: -28.6, z1: 62.0, kind: 'track_fence' },
  { id: 'fence_track_east', x0: 33.6, z0: 59.0, x1: 73.7, z1: 59.0, kind: 'track_fence' },
  { id: 'fence_track_east_ret', x0: 33.6, z0: 59.0, x1: 33.6, z1: 62.0, kind: 'track_fence' },
];

export interface TakeshibaPointPose {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

/** 海辺・プロムナードのベンチ配置（InstancedMesh + 個別 OBB） */
export const TAKESHIBA_BENCHES: readonly TakeshibaPointPose[] = [
  // 北岸ウッドデッキ（海向き）
  { x: -56.0, z: -38.5, yaw: Math.PI },
  { x: -42.0, z: -38.5, yaw: Math.PI },
  { x: -28.0, z: -38.5, yaw: Math.PI },
  { x: 14.0, z: -38.5, yaw: Math.PI },
  { x: 28.0, z: -38.5, yaw: Math.PI },
  { x: 46.0, z: -38.5, yaw: Math.PI },
  { x: 58.0, z: -38.5, yaw: Math.PI },
  // 東岸プロムナード（東京湾東側向き）
  { x: 68.5, z: -12.0, yaw: Math.PI * 0.5 },
  { x: 68.5, z: 8.0, yaw: Math.PI * 0.5 },
  { x: 68.5, z: 28.0, yaw: Math.PI * 0.5 },
  // 中央メインプロムナード沿い
  { x: -18.2, z: 18.0, yaw: Math.PI * 0.5 },
  { x: -18.2, z: 36.0, yaw: Math.PI * 0.5 },
  { x: 4.2, z: 22.0, yaw: -Math.PI * 0.5 },
  // 駅前広場
  { x: -24.0, z: 50.5, yaw: 0 },
  { x: 14.0, z: 50.5, yaw: 0 },
];

export interface TakeshibaParasolSpec {
  readonly x: number;
  readonly z: number;
  readonly colorIndex: number;
}

/** パラソル付きテラス席テーブル（カフェ前・レストラン前・北岸デッキ） */
export const TAKESHIBA_PARASOL_TABLES: readonly TakeshibaParasolSpec[] = [
  // うみべのカフェ テラス席（北側オープンテラス）
  { x: 11.5, z: -3.0, colorIndex: 0 },
  { x: 17.5, z: -3.0, colorIndex: 1 },
  { x: 23.0, z: -3.0, colorIndex: 2 },
  { x: 11.5, z: -10.5, colorIndex: 1 },
  { x: 17.5, z: -10.5, colorIndex: 0 },
  { x: 23.0, z: -10.5, colorIndex: 3 },
  // シーフードレストラン 西側テラス席
  { x: 27.5, z: 22.0, colorIndex: 2 },
  { x: 27.5, z: 29.0, colorIndex: 0 },
  // 海辺ウッドデッキの休憩テーブル
  { x: -34.0, z: -28.0, colorIndex: 3 },
  { x: -46.0, z: -28.0, colorIndex: 0 },
  { x: 48.0, z: -28.0, colorIndex: 1 },
  // 屋台ショップ前フードコート席
  { x: 13.2, z: 32.5, colorIndex: 2 },
  { x: 22.8, z: 32.5, colorIndex: 3 },
];

/** 港の係船ボラード（北岸・桟橋・東岸） */
export const TAKESHIBA_BOLLARDS: ReadonlyArray<{ readonly x: number; readonly z: number }> = [
  { x: -66.0, z: -42.4 },
  { x: -50.0, z: -42.4 },
  { x: -34.0, z: -42.4 },
  { x: -16.4, z: -55.0 },
  { x: -16.4, z: -61.5 },
  { x: 2.4, z: -48.0 },
  { x: 2.4, z: -55.0 },
  { x: 2.4, z: -61.5 },
  { x: 14.0, z: -42.4 },
  { x: 30.0, z: -42.4 },
  { x: 46.0, z: -42.4 },
  { x: 62.0, z: -42.4 },
  { x: 72.2, z: -28.0 },
  { x: 72.2, z: -6.0 },
  { x: 72.2, z: 16.0 },
  { x: 72.2, z: 38.0 },
];

/** 海辺の街灯（夕方・夜間に暖色グローブ点灯・InstancedMesh 共通） */
export const TAKESHIBA_STREETLAMPS: ReadonlyArray<{ readonly x: number; readonly z: number }> = [
  // 北岸ウッドデッキ沿い
  { x: -64.0, z: -41.5 },
  { x: -46.0, z: -41.5 },
  { x: -26.0, z: -41.5 },
  { x: 10.0, z: -41.5 },
  { x: 28.0, z: -41.5 },
  { x: 46.0, z: -41.5 },
  { x: 64.0, z: -41.5 },
  // 桟橋左右
  { x: -16.6, z: -45.5 },
  { x: -16.6, z: -59.0 },
  { x: 2.6, z: -45.5 },
  { x: 2.6, z: -59.0 },
  // 東岸プロムナード
  { x: 71.2, z: -22.0 },
  { x: 71.2, z: 0.0 },
  { x: 71.2, z: 22.0 },
  { x: 71.2, z: 44.0 },
  // 中央メインプロムナード
  { x: -19.2, z: -14.0 },
  { x: -19.2, z: 6.0 },
  { x: -19.2, z: 26.0 },
  { x: -19.2, z: 46.0 },
  { x: 5.2, z: -14.0 },
  { x: 5.2, z: 6.0 },
  { x: 5.2, z: 26.0 },
  { x: 5.2, z: 46.0 },
  // 駅前広場＆水族館前
  { x: -34.0, z: 22.0 },
  { x: -54.0, z: 22.0 },
  { x: -32.0, z: 54.0 },
  { x: 22.0, z: 54.0 },
  { x: 48.0, z: 48.0 },
];

/** 海辺の街路樹＆石造プランター（InstancedMesh 統合・プランター OBB 登録） */
export interface TakeshibaTreeSpec {
  readonly x: number;
  readonly z: number;
  readonly kind: 'palm' | 'broadleaf';
  readonly scale: number;
}

export const TAKESHIBA_TREES: readonly TakeshibaTreeSpec[] = [
  // 北岸プロムナードのヤシ並木
  { x: -64.0, z: -25.0, kind: 'palm', scale: 1.08 },
  { x: -52.0, z: -25.0, kind: 'palm', scale: 0.96 },
  { x: -24.0, z: -25.0, kind: 'palm', scale: 1.04 },
  { x: 10.0, z: -25.0, kind: 'palm', scale: 1.02 },
  { x: 26.0, z: -25.0, kind: 'palm', scale: 0.98 },
  { x: 58.0, z: -25.0, kind: 'palm', scale: 1.1 },
  // 東岸ヤシ並木
  { x: 62.5, z: -4.0, kind: 'palm', scale: 1.0 },
  { x: 62.5, z: 16.0, kind: 'palm', scale: 0.95 },
  { x: 62.5, z: 36.0, kind: 'palm', scale: 1.06 },
  // 中央メインプロムナード＆広場の常緑広葉樹
  { x: -22.5, z: 12.0, kind: 'broadleaf', scale: 1.05 },
  { x: -22.5, z: 30.0, kind: 'broadleaf', scale: 0.96 },
  { x: -22.5, z: 47.0, kind: 'broadleaf', scale: 1.02 },
  { x: 7.5, z: 24.0, kind: 'broadleaf', scale: 0.98 },
  { x: 7.5, z: 48.0, kind: 'broadleaf', scale: 1.04 },
  // 西側グリーン帯の樹木
  { x: -67.5, z: -8.0, kind: 'broadleaf', scale: 1.12 },
  { x: -67.5, z: 10.0, kind: 'broadleaf', scale: 1.0 },
  { x: -67.5, z: 28.0, kind: 'broadleaf', scale: 1.08 },
  { x: -67.5, z: 44.0, kind: 'palm', scale: 1.0 },
  // 駅前広場＆南東
  { x: -42.0, z: 51.0, kind: 'broadleaf', scale: 1.0 },
  { x: 46.0, z: 48.0, kind: 'palm', scale: 1.05 },
];

/** 桟橋先端に係留する主役遊覧船（pirate_ship.glb）の停泊基準（ミニマップ・3D単一ソース） */
export interface TakeshibaBoatSpec {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly length: number;
  readonly beam: number;
  readonly accentHex: number;
  readonly bobPhase: number;
  readonly bobAmp: number;
  readonly rollAmp: number;
}

export const TAKESHIBA_BOATS: readonly TakeshibaBoatSpec[] = [
  {
    id: 'boat_pirate_cruise',
    name: 'とうきょうわん ゆうらんせん（かいぞくせん）',
    x: -7.0,
    z: -68.5,
    yaw: -Math.PI * 0.5,
    length: 20.5,
    beam: 6.6,
    accentHex: 0xb45309,
    bobPhase: 0.0,
    bobAmp: 0.14,
    rollAmp: 0.028,
  },
];

/** PHASE 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1: 遊覧船乗船券売所・乗船口・安全下船・2大イベントクルーズの単一ソース定義 */
export const TAKESHIBA_CRUISE_TICKET_FARE_YEN = 300;
export const TAKESHIBA_CRUISE_TICKET_MAX_STACK = 9;
export const TAKESHIBA_CRUISE_DURATION_SEC = 54.0;

/**
 * PHASE 6-BAYSIDE-OCEAN1: 東京湾リアル海面の波頂点高さ・デッキ安全クリアランス定数。
 * - 北/東ウッドデッキ下面: 0.076 - 0.16 = -0.084m（デッキ直下基礎天面 -0.100m）
 * - 木製桟橋下面: 0.082 - 0.34 = -0.258m
 * - 海面基準 Y = -1.35m、最大波頂点振幅 = +0.24m（沖合）/ +0.08m（桟橋・岸壁近傍減衰）
 * - 最悪波頂点 Y = -1.11m であり、桟橋下面（-0.258m）との安全クリアランス >= 0.852m、
 *   ウッドデッキ下面（-0.084m）との安全クリアランス >= 1.026m を数値で厳格担保する。
 */
export const TAKESHIBA_OCEAN_MAX_WAVE_AMPLITUDE_M = 0.24;
export const TAKESHIBA_PIER_UNDERSIDE_Y = TAKESHIBA_PIER_Y - 0.34; // -0.258m
export const TAKESHIBA_BOARDWALK_UNDERSIDE_Y = TAKESHIBA_BOARDWALK_Y - 0.16; // -0.084m

/**
 * CPU 側でシェーダーと同一の東京湾波高 (m)・勾配をサンプリングする軽量関数（ゼロアロケーション）。
 * 船体ピッチ/ロール揺れ・波しぶき高さ同期に使用する。
 */
export function sampleTakeshibaOceanWaveOffset(
  worldX: number,
  worldZ: number,
  timeSec: number,
): number {
  // 岸壁・桟橋近傍（陸地・桟橋直下含む）は穏やかに減衰し貫通を物理的に防止
  const distNorth = Math.max(0, -44.0 - worldZ);
  const distEast = Math.max(0, worldX - 74.0);
  const inPierZone = worldX > -22.0 && worldX < 8.0 && worldZ > -68.0;
  const rawOffshore = inPierZone
    ? Math.max(0, (-64.0 - worldZ) / 24.0)
    : Math.min(1, Math.max(distNorth, distEast) / 26.0);
  const ampScale = 0.28 + 0.72 * Math.max(0, Math.min(1, rawOffshore));

  const w1 = Math.sin(worldX * 0.048 + worldZ * 0.032 + timeSec * 1.15) * 0.105;
  const w2 = Math.sin(-worldX * 0.031 + worldZ * 0.064 + timeSec * 1.48) * 0.072;
  const w3 = Math.cos(worldX * 0.095 - worldZ * 0.082 + timeSec * 2.05) * 0.038;
  const w4 = Math.sin(worldX * 0.14 + worldZ * 0.11 - timeSec * 2.45) * 0.022;
  const disp = (w1 + w2 + w3 + w4) * ampScale;
  return Math.max(
    -TAKESHIBA_OCEAN_MAX_WAVE_AMPLITUDE_M,
    Math.min(TAKESHIBA_OCEAN_MAX_WAVE_AMPLITUDE_M, disp),
  );
}

/** PHASE 6-BAYSIDE-OCEAN1 / 6-ISLAND1a: イベントクルーズ＆島航路 コースID */
export type BaysideCruiseCourseId = 'wildlife' | 'night_fireworks' | 'island_ferry';

export interface BaysideCruiseCourseSpec {
  readonly id: BaysideCruiseCourseId;
  readonly icon: string;
  readonly titleJa: string;
  readonly shortTitleJa: string;
  readonly badgeJa: string;
  readonly descriptionJa: string;
  readonly rewardHintJa: string;
  readonly fareYen: number;
  readonly durationSec: number;
  readonly autoSwitchToNight: boolean;
}

export const TAKESHIBA_CRUISE_COURSES: readonly BaysideCruiseCourseSpec[] = [
  {
    id: 'wildlife',
    icon: '🐬',
    titleJa: 'イルカ・クジラ ウォッチングびん',
    shortTitleJa: 'イルカ＆クジラ',
    badgeJa: 'おすすめ：ひる・ゆうがた',
    descriptionJa:
      'イルカの むれ が ふねの よこで ジャンプ！ おきあい では おおきな クジラ の だいジャンプ と しおふき が みられるよ！',
    rewardHintJa: '📸 はっけんしゃしん ごほうび：最大 ¥300（イルカ ¥100 / クジラ ¥200）',
    fareYen: TAKESHIBA_CRUISE_TICKET_FARE_YEN,
    durationSec: 54.0,
    autoSwitchToNight: false,
  },
  {
    id: 'night_fireworks',
    icon: '🎆',
    titleJa: 'とうきょうわん やけい＆はなび クルーズ',
    shortTitleJa: 'やけい＆はなび',
    badgeJa: 'じどうで よる に きりかえ！',
    descriptionJa:
      'ひる でも しゅっこうじ に じどうで よる に きりかえ！ キラキラの やけい と おおぞらの うちあげはなび を たのしもう！',
    rewardHintJa: '🎁 かんしょうボーナス ¥150 ＋ 📸 きねんしゃしん ¥150（最大 ¥300）',
    fareYen: TAKESHIBA_CRUISE_TICKET_FARE_YEN,
    durationSec: 56.0,
    autoSwitchToNight: true,
  },
  {
    id: 'island_ferry',
    icon: '🏝️',
    titleJa: 'しおかぜじま ゆき',
    shortTitleJa: 'しおかぜじま',
    badgeJa: 'あたらしい エリアへ 上陸！',
    descriptionJa:
      'しろい すなはま・しおかぜ とうだい・かいぞく の いりえ が ある リアルな しまへ しゅっぱつ！',
    rewardHintJa: '🚢 かえりは しまの あんないじょ で もどれるよ（むりょう きっぷ きゅうさい あり）',
    fareYen: TAKESHIBA_CRUISE_TICKET_FARE_YEN,
    durationSec: 16.5,
    autoSwitchToNight: false,
  },
];

export function getTakeshibaCruiseCourseSpec(
  courseId: BaysideCruiseCourseId,
): BaysideCruiseCourseSpec {
  if (courseId === 'night_fireworks') return TAKESHIBA_CRUISE_COURSES[1];
  if (courseId === 'island_ferry') return TAKESHIBA_CRUISE_COURSES[2];
  return TAKESHIBA_CRUISE_COURSES[0];
}

export const TAKESHIBA_CRUISE_REWARD_DOLPHIN_YEN = 100;
export const TAKESHIBA_CRUISE_REWARD_WHALE_YEN = 200;
export const TAKESHIBA_CRUISE_REWARD_NIGHT_VIEW_YEN = 150;
export const TAKESHIBA_CRUISE_REWARD_NIGHT_PHOTO_YEN = 150;

/** 桟橋入口の乗船券売所（X∈[-15.5,-12.9], Z∈[-45.8,-44.2]、シェルター・街灯・観光客動線と非干渉） */
export const TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC = {
  colliderId: 'bayside_cruise_ticket_booth',
  x: -14.2,
  z: -45.0,
  width: 2.6,
  depth: 1.6,
  height: 2.85,
  interactX: -13.2,
  interactY: TAKESHIBA_PIER_Y,
  interactZ: -43.5,
  interactRange: 4.2,
} as const;

/** 桟橋先端の遊覧船のりば（乗船インタラクト＆安全下船ポイント） */
export const TAKESHIBA_CRUISE_BOARDING_SPEC = {
  interactX: -7.0,
  interactY: TAKESHIBA_PIER_Y,
  interactZ: -61.8,
  interactRange: 5.4,
  /** 帰港後の安全下船位置（桟橋中央・全手すり＆シェルターから4m以上離隔） */
  disembarkX: -7.0,
  disembarkY: TAKESHIBA_PIER_Y,
  disembarkZ: -58.2,
  disembarkYaw: 0,
} as const;

/** 東京湾楕円周遊クルーズの閉ループ制御点（桟橋先端 -X 出航 → 水族館沖 → 吊り橋 → 灯台＆観覧車沖 → 桟橋先端 -X 帰港） */
export const TAKESHIBA_CRUISE_ROUTE_POINTS: ReadonlyArray<{
  readonly x: number;
  readonly z: number;
}> = [
  { x: -7.0, z: -68.5 },
  { x: -32.0, z: -70.5 },
  { x: -64.0, z: -88.0 },
  { x: -68.0, z: -124.0 },
  { x: -32.0, z: -148.0 },
  { x: 20.0, z: -150.0 },
  { x: 78.0, z: -136.0 },
  { x: 96.0, z: -104.0 },
  { x: 60.0, z: -96.0 },
  { x: 24.0, z: -80.0 },
  { x: 8.0, z: -70.0 },
];

/** 沖合をゆったりすれ違うタグボート（tow_boat_lite.glb）の楕円周回軌道 */
export const TAKESHIBA_PASSING_BOAT_ORBIT = {
  centerX: 14.0,
  centerZ: -120.0,
  radiusX: 48.0,
  radiusZ: 14.0,
  angularSpeedRadSec: 0.145,
  targetLengthMeters: 12.0,
} as const;

/** 港の灯台＆遠景レインボーブリッジ風吊り橋 */
export const TAKESHIBA_LIGHTHOUSE_POS = { x: 64.0, z: -78.0 } as const;
export const TAKESHIBA_BRIDGE_Z = -172.0;

/** PHASE 6-BAYSIDE-LIFE1: 竹芝エリア NPC の会話役割カテゴリ */
export type TakeshibaNpcDialogueRole =
  | 'staff_ticket'
  | 'staff_market'
  | 'staff_softcream'
  | 'staff_takoyaki'
  | 'staff_crepe'
  | 'tourist_family'
  | 'tourist_aquarium'
  | 'tourist_ferris'
  | 'tourist_stalls'
  | 'tourist_waterfront'
  | 'tourist_seated'
  | 'tourist_plaza'
  | 'vr_reception_staff'
  | 'vr_spectator_hype'
  | 'vr_spectator_dodge'
  | 'vr_spectator_hologram'
  | 'vr_off_blaze'
  | 'vr_hidden_broker';

/** PHASE 6-BAYSIDE-LIFE1: 竹芝エリア着座可能シート（ベンチ15基＋テラス席イス26脚＝全41席） */
export interface TakeshibaSeatSpec {
  readonly id: string;
  readonly kind: 'bench' | 'terrace_chair';
  readonly label: string;
  readonly x: number;
  readonly z: number;
  readonly facingYaw: number;
  /** プレイヤー着座時のモデル原点 X/Z（Mixamo Sitting の -0.34m 後方オフセットを補正） */
  readonly seatRootX: number;
  readonly seatRootZ: number;
  /** 立ち上がり時の OBB 外安全座標 X/Z */
  readonly standX: number;
  readonly standZ: number;
  /** 観光客 NPC が座って専有している席（プレイヤーと重ならないよう空席判定に使用） */
  readonly occupiedByNpcId: string | null;
}

const TAKESHIBA_OCCUPIED_SEATS: Readonly<Record<string, string>> = {
  takeshiba_chair_0_l: 'takeshiba_npc_sit_cafe',
  takeshiba_chair_11_r: 'takeshiba_npc_sit_foodcourt',
  takeshiba_bench_1: 'takeshiba_npc_sit_deck_bench',
};

let cachedTakeshibaSeats: readonly TakeshibaSeatSpec[] | null = null;

/**
 * PHASE 6-BAYSIDE-LIFE1: 竹芝エリア全 41 席（ベンチ 15 基＋テラス席イス 26 脚）の単一ソース定義を遅延生成する。
 * - ベンチは前方 +0.98m へ安全起立、テラス席イスはテーブル OBB（幅 2.35m）外側の後方 -0.72m へ安全起立。
 */
export function getTakeshibaSeats(): readonly TakeshibaSeatSpec[] {
  if (cachedTakeshibaSeats) return cachedTakeshibaSeats;
  const seats: TakeshibaSeatSpec[] = [];

  for (let i = 0; i < TAKESHIBA_BENCHES.length; i += 1) {
    const bn = TAKESHIBA_BENCHES[i];
    const id = `takeshiba_bench_${i}`;
    const fwdX = Math.sin(bn.yaw);
    const fwdZ = Math.cos(bn.yaw);
    const label =
      i <= 6
        ? 'うみべの ベンチ'
        : i <= 9
          ? 'ひがしうみべ ベンチ'
          : i <= 12
            ? 'プロムナード ベンチ'
            : 'えきまえ ベンチ';
    seats.push({
      id,
      kind: 'bench',
      label,
      x: bn.x,
      z: bn.z,
      facingYaw: bn.yaw,
      seatRootX: bn.x + fwdX * 0.4,
      seatRootZ: bn.z + fwdZ * 0.4,
      standX: bn.x + fwdX * 0.98,
      standZ: bn.z + fwdZ * 0.98,
      occupiedByNpcId: TAKESHIBA_OCCUPIED_SEATS[id] ?? null,
    });
  }

  for (let i = 0; i < TAKESHIBA_PARASOL_TABLES.length; i += 1) {
    const pt = TAKESHIBA_PARASOL_TABLES[i];
    const label =
      i <= 5
        ? 'カフェ テラスせき'
        : i <= 7
          ? 'レストラン テラスせき'
          : i <= 10
            ? 'うみべ テラスせき'
            : 'やたい テラスせき';
    // 左イス（テーブル中心 +X 向き）
    const leftId = `takeshiba_chair_${i}_l`;
    const leftX = pt.x - 1.02;
    seats.push({
      id: leftId,
      kind: 'terrace_chair',
      label,
      x: leftX,
      z: pt.z,
      facingYaw: Math.PI * 0.5,
      seatRootX: leftX + 0.36,
      seatRootZ: pt.z,
      standX: leftX - 0.72,
      standZ: pt.z,
      occupiedByNpcId: TAKESHIBA_OCCUPIED_SEATS[leftId] ?? null,
    });
    // 右イス（テーブル中心 -X 向き）
    const rightId = `takeshiba_chair_${i}_r`;
    const rightX = pt.x + 1.02;
    seats.push({
      id: rightId,
      kind: 'terrace_chair',
      label,
      x: rightX,
      z: pt.z,
      facingYaw: -Math.PI * 0.5,
      seatRootX: rightX - 0.36,
      seatRootZ: pt.z,
      standX: rightX + 0.72,
      standZ: pt.z,
      occupiedByNpcId: TAKESHIBA_OCCUPIED_SEATS[rightId] ?? null,
    });
  }

  cachedTakeshibaSeats = seats;
  return cachedTakeshibaSeats;
}

export function findTakeshibaSeatById(seatId: string): TakeshibaSeatSpec | null {
  const seats = getTakeshibaSeats();
  for (let i = 0; i < seats.length; i += 1) {
    if (seats[i].id === seatId) return seats[i];
  }
  return null;
}

/** PHASE 6-BAYSIDE-LIFE1: 竹芝エリア専用 観光客 NPC 14 名（散策 9 名・着席休憩 3 名・海/屋台眺め 2 名） */
export type TakeshibaTouristBehavior = 'walk' | 'sit' | 'gaze';

export interface TakeshibaTouristRouteSpec {
  readonly id: string;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly dialogueRole: TakeshibaNpcDialogueRole;
  readonly behavior: TakeshibaTouristBehavior;
  readonly preferredModelId: 'claire' | 'ch29' | 'ch01' | 'talking_phone' | 'ch42';
  readonly isChild: boolean;
  /** FIX-BAYSIDE-QUALITY1: プレイヤー実測身長 1.70m を基準とした自然等身大ターゲット身長 (m) */
  readonly targetHeightMeters: number;
  readonly speed: number;
  readonly pauseSec: number;
  readonly lookAtX?: number;
  readonly lookAtZ?: number;
  /** behavior === 'sit' 時に着席する TAKESHIBA_SEATS の ID */
  readonly seatId?: string;
  readonly waypoints: ReadonlyArray<{ readonly x: number; readonly z: number }>;
}

export const TAKESHIBA_TOURIST_ROUTES: readonly TakeshibaTouristRouteSpec[] = [
  // 1-2. 親子連れA（北岸ウッドデッキ〜桟橋をゆっくり散策）
  {
    id: 'takeshiba_npc_parent_a',
    speakerName: 'おやこの おかあさん',
    speakerSubtitle: 'たけしば かんこうきゃく',
    dialogueRole: 'tourist_family',
    behavior: 'walk',
    preferredModelId: 'claire',
    isChild: false,
    targetHeightMeters: 1.66,
    speed: 1.12,
    pauseSec: 4.5,
    lookAtX: -7.0,
    lookAtZ: -70.0,
    waypoints: [
      { x: -10.5, z: -34.0 },
      { x: -7.5, z: -56.0 },
      { x: -1.5, z: -56.0 },
      { x: 0.5, z: -34.0 },
    ],
  },
  {
    id: 'takeshiba_npc_child_a',
    speakerName: 'あそびにきた こども',
    speakerSubtitle: 'たけしば かんこうきゃく',
    dialogueRole: 'tourist_family',
    behavior: 'walk',
    preferredModelId: 'talking_phone',
    isChild: true,
    targetHeightMeters: 1.52,
    speed: 1.12,
    pauseSec: 4.5,
    lookAtX: -7.0,
    lookAtZ: -70.0,
    waypoints: [
      { x: -9.3, z: -34.0 },
      { x: -6.3, z: -56.0 },
      { x: -0.3, z: -56.0 },
      { x: 1.7, z: -34.0 },
    ],
  },
  // 3-4. 親子連れB（水族館前広場〜お土産屋さん通り）
  {
    id: 'takeshiba_npc_parent_b',
    speakerName: 'おやこの おとうさん',
    speakerSubtitle: 'すいぞくかん かえり',
    dialogueRole: 'tourist_aquarium',
    behavior: 'walk',
    preferredModelId: 'ch01',
    isChild: false,
    targetHeightMeters: 1.75,
    speed: 1.08,
    pauseSec: 5.0,
    lookAtX: -44.0,
    lookAtZ: 15.0,
    waypoints: [
      { x: -35.5, z: 14.0 },
      { x: -26.5, z: 24.0 },
      { x: -26.5, z: 36.0 },
      { x: -26.5, z: 24.0 },
      { x: -37.5, z: 24.0 },
    ],
  },
  {
    id: 'takeshiba_npc_child_b',
    speakerName: 'イルカずきの こども',
    speakerSubtitle: 'すいぞくかん かえり',
    dialogueRole: 'tourist_aquarium',
    behavior: 'walk',
    preferredModelId: 'claire',
    isChild: true,
    targetHeightMeters: 1.5,
    speed: 1.08,
    pauseSec: 5.0,
    lookAtX: -44.0,
    lookAtZ: 15.0,
    waypoints: [
      { x: -34.3, z: 14.0 },
      { x: -25.3, z: 24.0 },
      { x: -25.3, z: 36.0 },
      { x: -25.3, z: 24.0 },
      { x: -36.3, z: 24.0 },
    ],
  },
  // 5. メインプロムナード散策（駅から海辺へ）
  {
    id: 'takeshiba_npc_stroll_main',
    speakerName: 'おさんぽの おねえさん',
    speakerSubtitle: 'たけしば かんこうきゃく',
    dialogueRole: 'tourist_plaza',
    behavior: 'walk',
    preferredModelId: 'ch29',
    isChild: false,
    targetHeightMeters: 1.65,
    speed: 1.24,
    pauseSec: 3.5,
    waypoints: [
      { x: -10.5, z: 48.0 },
      { x: -10.5, z: 18.0 },
      { x: -10.5, z: -18.0 },
      { x: -2.0, z: -18.0 },
      { x: -2.0, z: 24.0 },
      { x: -2.0, z: 48.0 },
    ],
  },
  // 6. 観覧車＆北東デッキの観光客
  {
    id: 'takeshiba_npc_ferris_viewer',
    speakerName: 'かんらんしゃ まえの おにいさん',
    speakerSubtitle: 'たけしば かんこうきゃく',
    dialogueRole: 'tourist_ferris',
    behavior: 'walk',
    preferredModelId: 'ch01',
    isChild: false,
    targetHeightMeters: 1.76,
    speed: 1.18,
    pauseSec: 5.5,
    lookAtX: 43.0,
    lookAtZ: -8.0,
    waypoints: [
      { x: 28.0, z: -20.0 },
      { x: 56.0, z: -20.0 },
      { x: 56.0, z: 6.0 },
      { x: 28.0, z: 6.0 },
    ],
  },
  // 7. 屋台・フードコート通りを楽しむ観光客
  {
    id: 'takeshiba_npc_food_court',
    speakerName: 'たべあるきの かんこうきゃく',
    speakerSubtitle: 'やたいどおり さんさくちゅう',
    dialogueRole: 'tourist_stalls',
    behavior: 'walk',
    preferredModelId: 'talking_phone',
    isChild: false,
    targetHeightMeters: 1.67,
    speed: 1.15,
    pauseSec: 4.4,
    lookAtX: 22.75,
    lookAtZ: 41.0,
    waypoints: [
      { x: 8.0, z: 35.4 },
      { x: 37.8, z: 35.4 },
      { x: 37.8, z: 46.2 },
      { x: 10.5, z: 46.2 },
      { x: 8.0, z: 42.0 },
    ],
  },
  // 8. 北西ウォーターフロント散歩客
  {
    id: 'takeshiba_npc_nw_deck',
    speakerName: 'うみべ さんぽの おにいさん',
    speakerSubtitle: 'ウッドデッキ さんさくちゅう',
    dialogueRole: 'tourist_waterfront',
    behavior: 'walk',
    preferredModelId: 'ch42',
    isChild: false,
    targetHeightMeters: 1.69,
    speed: 1.28,
    pauseSec: 3.4,
    lookAtX: -32.0,
    lookAtZ: -80.0,
    waypoints: [
      { x: -60.0, z: -34.5 },
      { x: -21.0, z: -34.5 },
      { x: -21.0, z: -31.0 },
      { x: -60.0, z: -31.0 },
    ],
  },
  // 9. 東岸プロムナードの海眺め散歩客
  {
    id: 'takeshiba_npc_east_promenade',
    speakerName: 'うみかぜの かんこうきゃく',
    speakerSubtitle: 'ひがし プロムナード',
    dialogueRole: 'tourist_waterfront',
    behavior: 'walk',
    preferredModelId: 'ch01',
    isChild: false,
    targetHeightMeters: 1.73,
    speed: 1.16,
    pauseSec: 5.2,
    lookAtX: 88.0,
    lookAtZ: 8.0,
    waypoints: [
      { x: 65.0, z: -26.0 },
      { x: 65.0, z: 2.0 },
      { x: 65.0, z: 32.0 },
      { x: 65.0, z: 50.0 },
    ],
  },
  // 10. テラス席（カフェ前）でくつろぐ観光客
  {
    id: 'takeshiba_npc_sit_cafe',
    speakerName: 'テラスで ひとやすみ の おねえさん',
    speakerSubtitle: 'カフェ テラスせき',
    dialogueRole: 'tourist_seated',
    behavior: 'sit',
    preferredModelId: 'claire',
    isChild: false,
    targetHeightMeters: 1.65,
    speed: 0,
    pauseSec: 0,
    seatId: 'takeshiba_chair_0_l',
    waypoints: [{ x: 10.48, z: -3.0 }],
  },
  // 11. テラス席（屋台前フードコート）でくつろぐ観光客
  {
    id: 'takeshiba_npc_sit_foodcourt',
    speakerName: 'やたいまえで きゅうけいちゅう',
    speakerSubtitle: 'やたい テラスせき',
    dialogueRole: 'tourist_seated',
    behavior: 'sit',
    preferredModelId: 'ch29',
    isChild: false,
    targetHeightMeters: 1.67,
    speed: 0,
    pauseSec: 0,
    seatId: 'takeshiba_chair_11_r',
    waypoints: [{ x: 14.22, z: 32.5 }],
  },
  // 12. 北岸ウッドデッキのベンチで海を眺める観光客
  {
    id: 'takeshiba_npc_sit_deck_bench',
    speakerName: 'うみを ながめる かんこうきゃく',
    speakerSubtitle: 'うみべの ベンチ',
    dialogueRole: 'tourist_seated',
    behavior: 'sit',
    preferredModelId: 'ch01',
    isChild: false,
    targetHeightMeters: 1.74,
    speed: 0,
    pauseSec: 0,
    seatId: 'takeshiba_bench_1',
    waypoints: [{ x: -42.0, z: -38.5 }],
  },
  // 13. 北岸手すり際で海賊船と吊り橋を眺める観光客
  {
    id: 'takeshiba_npc_gaze_pier',
    speakerName: 'ふねと はしを みる かんこうきゃく',
    speakerSubtitle: 'うみべ てすり まえ',
    dialogueRole: 'tourist_waterfront',
    behavior: 'gaze',
    preferredModelId: 'ch42',
    isChild: false,
    targetHeightMeters: 1.71,
    speed: 0,
    pauseSec: 0,
    lookAtX: -7.0,
    lookAtZ: -78.0,
    waypoints: [{ x: -22.5, z: -42.2 }],
  },
  // 14. 屋台の前で美味しそうな屋台を眺める観光客
  {
    id: 'takeshiba_npc_gaze_stalls',
    speakerName: 'やたいを みる かんこうきゃく',
    speakerSubtitle: 'やたいどおり まえ',
    dialogueRole: 'tourist_stalls',
    behavior: 'gaze',
    preferredModelId: 'ch29',
    isChild: false,
    targetHeightMeters: 1.66,
    speed: 0,
    pauseSec: 0,
    lookAtX: 22.75,
    lookAtZ: 41.0,
    waypoints: [{ x: 22.6, z: 36.8 }],
  },
  // 15-17. PHASE 7-ZF1: ZERO FRONTIER ARENA 前デッキで見上げて盛り上がる見物客 3 名
  {
    id: 'takeshiba_npc_vr_fan_1',
    speakerName: 'アリーナまえの おにいさん',
    speakerSubtitle: 'VRアリーナ けんぶつきゃく',
    dialogueRole: 'vr_spectator_hype',
    behavior: 'gaze',
    preferredModelId: 'ch01',
    isChild: false,
    targetHeightMeters: 1.74,
    speed: 0,
    pauseSec: 0,
    lookAtX: 105.0,
    lookAtZ: 42.0,
    waypoints: [{ x: 86.4, z: 36.2 }],
  },
  {
    id: 'takeshiba_npc_vr_fan_2',
    speakerName: 'わくわく している こども',
    speakerSubtitle: 'VRアリーナ けんぶつきゃく',
    dialogueRole: 'vr_spectator_dodge',
    behavior: 'gaze',
    preferredModelId: 'talking_phone',
    isChild: true,
    targetHeightMeters: 1.54,
    speed: 0,
    pauseSec: 0,
    lookAtX: 105.0,
    lookAtZ: 42.0,
    waypoints: [{ x: 85.8, z: 48.4 }],
  },
  {
    id: 'takeshiba_npc_vr_fan_3',
    speakerName: 'ホログラムを みる おねえさん',
    speakerSubtitle: 'VRアリーナ けんぶつきゃく',
    dialogueRole: 'vr_spectator_hologram',
    behavior: 'gaze',
    preferredModelId: 'ch29',
    isChild: false,
    targetHeightMeters: 1.65,
    speed: 0,
    pauseSec: 0,
    lookAtX: 105.0,
    lookAtZ: 42.0,
    waypoints: [{ x: 80.6, z: 39.2 }],
  },
];

/**
 * PHASE 6-BAYSIDE-LIFE1: 竹芝ベイサイド全 5 店舗＋PHASE 7-ZF1 VRアリーナ受付スタッフ NPC 配置定義（既存共有リアル人物モデル再利用）。
 * - すべて Box3 実測身長正規化（1.65〜1.74m）＆ Idle 再生＆接近時の自然な接客向き直り＆会話対応。
 * - たけしばマーケット店員は東側オープンカウンター内へ整理（外での棒立ち解消）。
 */
export interface TakeshibaStaffSpec {
  readonly id: string;
  readonly roleLabel: string;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly dialogueRole: TakeshibaNpcDialogueRole;
  readonly preferredModelId: 'claire' | 'ch29' | 'ch01' | 'talking_phone' | 'ch42';
  readonly x: number;
  readonly z: number;
  /** 地面高さからの追加床段差（屋台・カウンター内部マット等） */
  readonly floorOffsetY: number;
  readonly defaultYaw: number;
  readonly targetHeightMeters: number;
  /** プレイヤー接近時に向き直る最大水平距離 (m) */
  readonly greetRangeMeters: number;
  /** カウンター外にいる屋外スタッフは直接円形押し出し衝突も有効化（ブース/カウンター内は既存 OBB が保護） */
  readonly enableDirectCollision: boolean;
  /** 屋外接地影 AO を描画するか（ブース・屋台・カウンター内は床が隠れるため不要） */
  readonly showFootAo: boolean;
  /** PR #10B: 特別連動 NPC の衣装カラー識別＆頭上ラベル */
  readonly specialVisualVariant?: 'off_blaze' | 'hidden_broker';
  readonly overheadLabel?: string;
}

export const TAKESHIBA_STAFF_SPECS: readonly TakeshibaStaffSpec[] = [
  // 1. 遊覧船きっぷうりば 案内係員（ガラス受付窓の内側・+Z 側のお客様向き）
  {
    id: 'takeshiba_staff_ticket_booth',
    roleLabel: 'ゆうらんせん きっぷうりば係員',
    speakerName: 'きっぷうりばの かかりいん',
    speakerSubtitle: 'ゆうらんせん のりば',
    dialogueRole: 'staff_ticket',
    preferredModelId: 'ch01',
    x: TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.x,
    z: TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.z - 0.14,
    floorOffsetY: 0.0,
    defaultYaw: 0,
    targetHeightMeters: 1.74,
    greetRangeMeters: 5.0,
    enableDirectCollision: false,
    showFootAo: false,
  },
  // 2. おみやげ たけしばマーケット 店員（東側オープンレジカウンター内・+X 通り向き）
  {
    id: 'takeshiba_staff_souvenir_market',
    roleLabel: 'たけしばマーケット店員',
    speakerName: 'たけしばマーケット てんいん',
    speakerSubtitle: 'おみやげ コーナー',
    dialogueRole: 'staff_market',
    preferredModelId: 'ch29',
    x: -32.02,
    z: 39.05,
    floorOffsetY: 0.14,
    defaultYaw: Math.PI * 0.5,
    targetHeightMeters: 1.66,
    greetRangeMeters: 5.2,
    enableDirectCollision: false,
    showFootAo: false,
  },
  // 3. うみべのソフトクリーム屋台 店員（開放カウンター内側・北向き -Z）
  {
    id: 'takeshiba_staff_softcream_stall',
    roleLabel: 'うみべのソフト店員',
    speakerName: 'ソフトクリームやの てんいん',
    speakerSubtitle: 'うみべの ソフトクリーム',
    dialogueRole: 'staff_softcream',
    preferredModelId: 'claire',
    x: 13.25,
    z: 40.02,
    floorOffsetY: 0.12,
    defaultYaw: Math.PI,
    targetHeightMeters: 1.65,
    greetRangeMeters: 5.0,
    enableDirectCollision: false,
    showFootAo: false,
  },
  // 4. あつあつたこやき屋台 店員（開放カウンター内側・北向き -Z）
  {
    id: 'takeshiba_staff_takoyaki_stall',
    roleLabel: 'あつあつたこやき店員',
    speakerName: 'たこやきやの てんいん',
    speakerSubtitle: 'あつあつ たこやき',
    dialogueRole: 'staff_takoyaki',
    preferredModelId: 'ch42',
    x: 22.75,
    z: 40.02,
    floorOffsetY: 0.12,
    defaultYaw: Math.PI,
    targetHeightMeters: 1.7,
    greetRangeMeters: 5.0,
    enableDirectCollision: false,
    showFootAo: false,
  },
  // 5. クレープ＆ドリンク屋台 店員（開放カウンター内側・北向き -Z）
  {
    id: 'takeshiba_staff_crepe_stall',
    roleLabel: 'クレープ＆ドリンク店員',
    speakerName: 'クレープやの てんいん',
    speakerSubtitle: 'クレープ ＆ ドリンク',
    dialogueRole: 'staff_crepe',
    preferredModelId: 'talking_phone',
    x: 32.25,
    z: 40.02,
    floorOffsetY: 0.12,
    defaultYaw: Math.PI,
    targetHeightMeters: 1.66,
    greetRangeMeters: 5.0,
    enableDirectCollision: false,
    showFootAo: false,
  },
  // 6. PHASE 7-ZF1: ZERO FRONTIER ARENA 専任受付スタッフ（エントランス大アーチ前カウンター内側・西向き -X）
  {
    id: 'takeshiba_staff_vr_reception',
    roleLabel: 'ZERO FRONTIER ARENA 受付スタッフ',
    speakerName: 'VRうけつけ スタッフ',
    speakerSubtitle: 'ZERO FRONTIER ARENA',
    dialogueRole: 'vr_reception_staff',
    preferredModelId: 'claire',
    x: 93.3,
    z: 42.0,
    floorOffsetY: 0.0,
    defaultYaw: -Math.PI * 0.5,
    targetHeightMeters: 1.66,
    greetRangeMeters: 6.0,
    enableDirectCollision: false,
    showFootAo: true,
  },
  // 7. PR #10B: オフの #2 ミナト・アカリ（BLAZE）— 北岸海沿いウッドデッキテラス（VR_WORLD_LINK_NPC_SPECS 同期）
  {
    id: 'takeshiba_npc_off_blaze',
    roleLabel: 'オフの #2 ミナト・アカリ（BLAZE）',
    speakerName: 'ミナト・アカリ（オフの BLAZE）',
    speakerSubtitle: '世界 #2 ダイバー // 竹芝海沿いテラス',
    dialogueRole: 'vr_off_blaze',
    preferredModelId: 'ch42',
    x: 37.5,
    z: -40.8,
    floorOffsetY: 0.0,
    defaultYaw: Math.PI * 0.85,
    targetHeightMeters: 1.68,
    greetRangeMeters: 6.5,
    enableDirectCollision: true,
    showFootAo: true,
    specialVisualVariant: 'off_blaze',
    overheadLabel: '★ #2 BLAZE',
  },
  // 8. PR #10B: 隠れ Z-カードブローカー『鑑定士クロウ』— VRアリーナ裏通りデッキ（VR_WORLD_LINK_NPC_SPECS 同期）
  {
    id: 'takeshiba_npc_hidden_broker',
    roleLabel: '隠れ Z-カードブローカー 鑑定士クロウ',
    speakerName: '鑑定士クロウ',
    speakerSubtitle: '隠れZ-カードブローカー // アリーナ裏通り',
    dialogueRole: 'vr_hidden_broker',
    preferredModelId: 'ch01',
    x: 116.8,
    z: 42.0,
    floorOffsetY: 0.0,
    defaultYaw: -Math.PI * 0.65,
    targetHeightMeters: 1.76,
    greetRangeMeters: 6.5,
    enableDirectCollision: true,
    showFootAo: true,
    specialVisualVariant: 'hidden_broker',
    overheadLabel: '◆ 鑑定士クロウ',
  },
];

/** 上空を旋回するカモメ 8 羽 */
export interface TakeshibaSeagullOrbitSpec {
  readonly centerX: number;
  readonly centerZ: number;
  readonly radiusX: number;
  readonly radiusZ: number;
  readonly altitude: number;
  readonly angularSpeed: number;
  readonly phase: number;
  readonly scale: number;
}

export const TAKESHIBA_SEAGULL_ORBITS: readonly TakeshibaSeagullOrbitSpec[] = [
  { centerX: -8, centerZ: -54, radiusX: 24, radiusZ: 16, altitude: 14.5, angularSpeed: 0.34, phase: 0.0, scale: 1.05 },
  { centerX: 10, centerZ: -52, radiusX: 28, radiusZ: 18, altitude: 17.0, angularSpeed: -0.29, phase: 1.1, scale: 0.96 },
  { centerX: -28, centerZ: -38, radiusX: 22, radiusZ: 15, altitude: 15.5, angularSpeed: 0.31, phase: 2.3, scale: 1.0 },
  { centerX: 34, centerZ: -36, radiusX: 26, radiusZ: 18, altitude: 20.5, angularSpeed: -0.26, phase: 3.4, scale: 1.08 },
  { centerX: 0, centerZ: -20, radiusX: 36, radiusZ: 22, altitude: 23.0, angularSpeed: 0.24, phase: 4.5, scale: 0.95 },
  { centerX: 54, centerZ: -12, radiusX: 20, radiusZ: 28, altitude: 18.5, angularSpeed: 0.28, phase: 5.2, scale: 1.02 },
  { centerX: -14, centerZ: -64, radiusX: 18, radiusZ: 14, altitude: 12.2, angularSpeed: -0.37, phase: 0.7, scale: 0.92 },
  { centerX: 24, centerZ: -66, radiusX: 22, radiusZ: 14, altitude: 13.8, angularSpeed: 0.33, phase: 2.9, scale: 0.98 },
  // PHASE 6-BAYSIDE2: 沖合クルーズ航路沿いを舞うカモメ 4 羽（既存 1 DC InstancedMesh 統合）
  { centerX: -48, centerZ: -112, radiusX: 28, radiusZ: 20, altitude: 14.0, angularSpeed: 0.3, phase: 1.6, scale: 1.04 },
  { centerX: 14, centerZ: -142, radiusX: 36, radiusZ: 18, altitude: 16.5, angularSpeed: -0.27, phase: 3.8, scale: 1.08 },
  { centerX: 74, centerZ: -118, radiusX: 26, radiusZ: 22, altitude: 15.2, angularSpeed: 0.29, phase: 0.4, scale: 1.0 },
  { centerX: 38, centerZ: -94, radiusX: 24, radiusZ: 16, altitude: 13.0, angularSpeed: -0.35, phase: 5.0, scale: 0.96 },
];

/**
 * O(1) ゼロアロケーション地盤高さ評価（駅スロープ Y=0.06 と 0mm 整合）。
 */
export function sampleTakeshibaGroundY(x: number, z: number): number {
  if (
    x >= TAKESHIBA_PIER_RECT.minX &&
    x <= TAKESHIBA_PIER_RECT.maxX &&
    z >= TAKESHIBA_PIER_RECT.minZ &&
    z <= TAKESHIBA_PIER_RECT.maxZ
  ) {
    return TAKESHIBA_PIER_Y;
  }
  // PHASE 7-ZF1 / POLISH-ZF1-WIDE-AND-PLAZA: ZERO FRONTIER ARENA 専用拡張ベイサイド・フューチャーデッキ（Y=0.076m 厳密一致）
  if (x >= 73.8 && x <= 122.0 && z >= 15.0 && z <= 65.5) {
    return TAKESHIBA_BOARDWALK_Y;
  }
  for (let i = 0; i < TAKESHIBA_BOARDWALK_RECTS.length; i += 1) {
    const r = TAKESHIBA_BOARDWALK_RECTS[i];
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return TAKESHIBA_BOARDWALK_Y;
    }
  }
  if (
    x >= TAKESHIBA_MAIN_BOULEVARD_RECT.minX &&
    x <= TAKESHIBA_MAIN_BOULEVARD_RECT.maxX &&
    z >= TAKESHIBA_MAIN_BOULEVARD_RECT.minZ &&
    z <= TAKESHIBA_MAIN_BOULEVARD_RECT.maxZ
  ) {
    return TAKESHIBA_PROMENADE_Y;
  }
  return TAKESHIBA_BASE_GROUND_Y;
}
