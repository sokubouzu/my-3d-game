/**
 * PHASE 6-ISLAND2a: しおかぜじま 水上バイク操縦物理・3コース海上リングチャレンジ＆フリーライド・
 * 障害ブイ・サメ警告/接触・スコア/ランク・後方互換セーブ正規化の純粋 TypeScript リーフモジュール。
 * - Three.js や DOM に一切依存しない（循環参照・TDZ ゼロ、Node --experimental-strip-types 単体テスト直接実行可）。
 * - 進行方向規約: watercraft.glb (+Z 前向き) に合わせ、yaw 時の前方は (sin(yaw), cos(yaw))、
 *   右旋回 (steer > 0) で yaw 減少・船体ロール正 (右傾き)、加速で船首ピッチ負 (船首上げ)。
 */

import {
  ISLAND_DOCKED_SHIP_POSE,
  ISLAND_PIER_RECT,
  ISLAND_PIER_Y,
  ISLAND_SHARK_ORBIT,
  ISLAND_WATER_Y,
  computeIslandSharkPoseY,
  getIslandShoreSignedDist,
  sampleIslandOceanWaveOffset,
  type IslandSharkPoseYOut,
} from '../world/islandAreaConfig';

export type WatercraftModeId = 'free_ride' | 'easy' | 'normal' | 'hard';
export type WatercraftChallengeCourseId = 'easy' | 'normal' | 'hard';
export type WatercraftRank = 'S' | 'A' | 'B' | 'C';

export interface IslandWatercraftSaveRecord {
  bestTimesMs: Partial<Record<string, number>>;
  bestRanks: Partial<Record<string, string>>;
  firstSBonusClaimed: Partial<Record<string, boolean>>;
}

export interface WatercraftRingDef {
  readonly index: number;
  readonly x: number;
  readonly z: number;
  /** 進入の目安方向 (rad, atan2(dx, dz)) */
  readonly facingYaw: number;
  /** 通過判定半径 (m) */
  readonly radius: number;
  /** 空中リングかどうか */
  readonly isAerial: boolean;
  /** 海面基準のリング中心高さ (m)。水面リングは 0 */
  readonly heightAboveWater: number;
}

export interface WatercraftJumpRampDef {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly z: number;
  /** 進入方向 yaw (rad, atan2(dx, dz)) — +Z が飛び出し先端 */
  readonly yaw: number;
  readonly length: number;
  readonly width: number;
  readonly height: number;
}

export type WatercraftAirBonusTier = 'none' | 'jump' | 'big_jump' | 'super_air';

export interface WatercraftAirBonusEval {
  readonly tier: WatercraftAirBonusTier;
  readonly label: string;
  readonly boostGain: number;
}

export interface WatercraftBuoyDef {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface WatercraftCourseDef {
  readonly id: WatercraftModeId;
  readonly title: string;
  readonly subtitle: string;
  readonly difficultyLabel: string;
  readonly description: string;
  readonly isChallenge: boolean;
  readonly startX: number;
  readonly startZ: number;
  readonly startYaw: number;
  readonly rings: readonly WatercraftRingDef[];
  readonly jumpRamps: readonly WatercraftJumpRampDef[];
  readonly obstacleBuoys: readonly WatercraftBuoyDef[];
  /** S/A/B ランク基準タイム (ms)。フリーライドは 0 */
  readonly sRankMs: number;
  readonly aRankMs: number;
  readonly bRankMs: number;
  /** クリア基本報酬 (C/B/A/S) と初回Sランクボーナス (円) */
  readonly clearRewardByRank: Readonly<Record<WatercraftRank, number>>;
  readonly firstSBonusYen: number;
}

/** 桟橋東側フローティングドック・看板・係留水上バイク・安全帰還の単一ソース座標 */
export const ISLAND_WATERCRAFT_DOCK_SPEC = {
  /** フローティングドック中心（木造桟橋東側 X=-28.0 の海側、20cm 分離で Z ファイティングゼロ） */
  dockX: -25.5,
  dockZ: 46.0,
  dockWidth: 4.6,
  dockDepth: 5.0,
  dockDeckHeightAboveWater: 0.34,
  /** 案内看板（桟橋東寄り甲板上・ボラード/ランタン非干渉） */
  signX: -28.9,
  signZ: 45.2,
  signYaw: -Math.PI * 0.5,
  /** 係留中水上バイク待機座標（ドック東側海面） */
  mooredX: -21.8,
  mooredZ: 46.0,
  mooredYaw: 1.18,
  /** 桟橋上からの搭乗インタラクト中心＆範囲 */
  interactX: -28.8,
  interactZ: 46.0,
  interactRange: 4.8,
  /** 海上からドックへ近づいたときの「さんばしへ もどる」近接範囲 */
  dockReturnRange: 9.5,
  /** 桟橋上への安全帰還ポーズ（乾いた桟橋中央・海中落下ゼロ） */
  returnPierX: -30.8,
  returnPierY: ISLAND_PIER_Y,
  returnPierZ: 46.0,
  returnPierYaw: Math.PI * 0.72,
  /** ライダー座席オフセット（watercraft.glb 実測サドル Z≈-0.36m, 座面 Y≈0.73m に厳密整合） */
  riderOffsetY: 0.34,
  riderOffsetZ: -0.36,
  riderForwardLeanRad: 0.16,
} as const;

/** 水上バイク行動可能海域・境界定数 */
export const WATERCRAFT_MIN_SHORE_SIGNED_DIST_M = 8.2;
export const WATERCRAFT_OUTER_BOUNDARY_RADIUS_M = 172.0;
export const WATERCRAFT_HULL_RADIUS_M = 1.35;
export const WATERCRAFT_SHARK_WARN_DIST_M = 28.0;
export const WATERCRAFT_SHARK_DANGER_DIST_M = 16.0;
export const WATERCRAFT_SHARK_DIRECT_HIT_DIST_M = 4.2;
export const WATERCRAFT_SHARK_HIT_DIST_M = WATERCRAFT_SHARK_DIRECT_HIT_DIST_M;
export const WATERCRAFT_SHARK_ESCAPE_SAFE_DIST_M = 22.0;
export const WATERCRAFT_SHARK_ESCAPE_SPEED_KMH = 38.0;
export const WATERCRAFT_SHARK_DWELL_TRIGGER_SEC = 1.65;
export const WATERCRAFT_SHARK_ESCAPE_COOLDOWN_SEC = 6.0;
export const WATERCRAFT_SHARK_ESCAPE_BOOST_REWARD = 25.0;
export const WATERCRAFT_SHARK_BREACH_DURATION_SEC = 1.4;
export const WATERCRAFT_SHARK_SPAWN_GRACE_SEC = 2.2;
export const WATERCRAFT_SHARK_CHASE_MAX_SPEED_MS = 14.2;
export const WATERCRAFT_SHARK_MAX_LEASH_DIST_M = 52.0;
export const WATERCRAFT_SHARK_INITIAL_ORBIT_ANGLE = 0.4;
export const WATERCRAFT_SHARK_HIT_COOLDOWN_SEC = 2.4;
export const WATERCRAFT_BUOY_HIT_COOLDOWN_SEC = 1.15;

/** PHASE 6-ISLAND2a-4: 海上フローティングジャンプ台＆ジャンプ物理定数 */
export const WATERCRAFT_RAMP_DEFAULT_LENGTH_M = 8.0;
export const WATERCRAFT_RAMP_DEFAULT_WIDTH_M = 4.6;
export const WATERCRAFT_RAMP_DEFAULT_HEIGHT_M = 1.9;
export const WATERCRAFT_JUMP_MIN_LAUNCH_SPEED_KMH = 25.0;
export const WATERCRAFT_JUMP_GRAVITY = 18.8;
export const WATERCRAFT_JUMP_BOOST_GRAVITY = 13.6;
export const WATERCRAFT_SHARK_LEAP_SAFE_HEIGHT_M = 1.8;
export const WATERCRAFT_AIR_BONUS_JUMP_SEC = 0.65;
export const WATERCRAFT_AIR_BONUS_BIG_SEC = 1.15;
export const WATERCRAFT_AIR_BONUS_SUPER_SEC = 1.65;

export function evaluateWatercraftAirBonus(
  airTimeSec: number,
  passedAerialRing: boolean,
): WatercraftAirBonusEval {
  if (passedAerialRing || airTimeSec >= WATERCRAFT_AIR_BONUS_SUPER_SEC) {
    return { tier: 'super_air', label: 'SUPER AIR!!', boostGain: 35 };
  }
  if (airTimeSec >= WATERCRAFT_AIR_BONUS_BIG_SEC) {
    return { tier: 'big_jump', label: 'BIG JUMP!', boostGain: 25 };
  }
  if (airTimeSec >= WATERCRAFT_AIR_BONUS_JUMP_SEC) {
    return { tier: 'jump', label: 'JUMP!', boostGain: 15 };
  }
  return { tier: 'none', label: '', boostGain: 0 };
}

/** 桟橋＋フローティングドックの水上バイク衝突除外 AABB */
export const WATERCRAFT_PIER_DOCK_OBSTACLE = {
  minX: ISLAND_PIER_RECT.minX - 1.4,
  maxX: ISLAND_WATERCRAFT_DOCK_SPEC.dockX + ISLAND_WATERCRAFT_DOCK_SPEC.dockWidth * 0.5 + 0.5,
  minZ: ISLAND_PIER_RECT.minZ - 1.2,
  maxZ: ISLAND_PIER_RECT.maxZ + 1.4,
} as const;

/** 桟橋南側に停泊中の海賊船（pirate_ship.glb）の衝突除外 AABB */
export const WATERCRAFT_SHIP_OBSTACLE = {
  minX: ISLAND_DOCKED_SHIP_POSE.x - ISLAND_DOCKED_SHIP_POSE.length * 0.5 - 1.0,
  maxX: ISLAND_DOCKED_SHIP_POSE.x + ISLAND_DOCKED_SHIP_POSE.length * 0.5 + 1.0,
  minZ: ISLAND_DOCKED_SHIP_POSE.z - ISLAND_DOCKED_SHIP_POSE.beam * 0.5 - 1.0,
  maxZ: ISLAND_DOCKED_SHIP_POSE.z + ISLAND_DOCKED_SHIP_POSE.beam * 0.5 + 1.0,
} as const;

interface RingAerialOverride {
  readonly heightAboveWater: number;
  readonly radius?: number;
}

function buildRingsFromPoints(
  points: ReadonlyArray<readonly [number, number]>,
  radius: number,
  startX: number,
  startZ: number,
  aerialOverrides?: Readonly<Record<number, RingAerialOverride>>,
): readonly WatercraftRingDef[] {
  const rings: WatercraftRingDef[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const [x, z] = points[i];
    const prevX = i === 0 ? startX : points[i - 1][0];
    const prevZ = i === 0 ? startZ : points[i - 1][1];
    const nextX = i + 1 < points.length ? points[i + 1][0] : x + (x - prevX);
    const nextZ = i + 1 < points.length ? points[i + 1][1] : z + (z - prevZ);
    const dx = nextX - prevX;
    const dz = nextZ - prevZ;
    const facingYaw = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(dx, dz) : 0;
    const aerial = aerialOverrides ? aerialOverrides[i] : undefined;
    rings.push({
      index: i,
      x,
      z,
      facingYaw,
      radius: aerial?.radius ?? radius,
      isAerial: aerial !== undefined,
      heightAboveWater: aerial?.heightAboveWater ?? 0,
    });
  }
  return rings;
}

function createCourseRampBeforeRing(
  id: string,
  label: string,
  prevX: number,
  prevZ: number,
  ringX: number,
  ringZ: number,
  distBeforeRing = 12.5,
): WatercraftJumpRampDef {
  const dx = ringX - prevX;
  const dz = ringZ - prevZ;
  const dist = Math.hypot(dx, dz);
  const dirX = dist > 1e-4 ? dx / dist : 0;
  const dirZ = dist > 1e-4 ? dz / dist : 1;
  return {
    id,
    label,
    x: ringX - dirX * distBeforeRing,
    z: ringZ - dirZ * distBeforeRing,
    yaw: Math.atan2(dirX, dirZ),
    length: WATERCRAFT_RAMP_DEFAULT_LENGTH_M,
    width: WATERCRAFT_RAMP_DEFAULT_WIDTH_M,
    height: WATERCRAFT_RAMP_DEFAULT_HEIGHT_M,
  };
}

/** 常設フリーライド用 海上ジャンプ台 3 基（島外周の見通し良好な安全海域） */
export const ISLAND_FREERIDE_JUMP_RAMPS: readonly WatercraftJumpRampDef[] = [
  {
    id: 'ramp_free_beach',
    label: 'ビーチおき ちょくせんジャンプ',
    x: 24.0,
    z: 92.0,
    yaw: Math.PI * 0.5,
    length: WATERCRAFT_RAMP_DEFAULT_LENGTH_M,
    width: WATERCRAFT_RAMP_DEFAULT_WIDTH_M,
    height: WATERCRAFT_RAMP_DEFAULT_HEIGHT_M,
  },
  {
    id: 'ramp_free_lighthouse',
    label: 'とうだいおき けしきばえジャンプ',
    x: 2.0,
    z: -116.0,
    yaw: -Math.PI * 0.5,
    length: WATERCRAFT_RAMP_DEFAULT_LENGTH_M,
    width: WATERCRAFT_RAMP_DEFAULT_WIDTH_M,
    height: WATERCRAFT_RAMP_DEFAULT_HEIGHT_M,
  },
  {
    id: 'ramp_free_cove',
    label: 'いりえおき スリルジャンプ',
    x: 70.0,
    z: 24.0,
    yaw: Math.PI,
    length: WATERCRAFT_RAMP_DEFAULT_LENGTH_M,
    width: WATERCRAFT_RAMP_DEFAULT_WIDTH_M,
    height: WATERCRAFT_RAMP_DEFAULT_HEIGHT_M,
  },
];

const EASY_START = { x: -19.0, z: 50.0, yaw: 1.16 } as const;
const EASY_RING_POINTS: ReadonlyArray<readonly [number, number]> = [
  [10.0, 62.0],
  [48.0, 66.0],
  [86.0, 66.0],
  [112.0, 86.0],
  [98.0, 112.0],
  [64.0, 126.0],
  [22.0, 122.0],
  [-12.0, 108.0],
  [-22.0, 80.0],
];

const NORMAL_START = { x: -19.0, z: 50.0, yaw: 1.16 } as const;
const NORMAL_RING_POINTS: ReadonlyArray<readonly [number, number]> = [
  [6.0, 62.0],
  [44.0, 70.0],
  [80.0, 62.0],
  [100.0, 32.0],
  [102.0, -8.0],
  [90.0, -46.0],
  [62.0, -78.0],
  [20.0, -92.0],
  [-24.0, -94.0],
  [-66.0, -78.0],
  [-94.0, -44.0],
  [-102.0, -4.0],
  [-94.0, 38.0],
  [-72.0, 76.0],
  [-24.0, 82.0],
];
const NORMAL_AERIAL_OVERRIDES: Readonly<Record<number, RingAerialOverride>> = {
  4: { heightAboveWater: 3.4, radius: 4.4 },
  8: { heightAboveWater: 3.5, radius: 4.4 },
};
const NORMAL_JUMP_RAMPS: readonly WatercraftJumpRampDef[] = [
  createCourseRampBeforeRing(
    'normal_ramp_east',
    'ひがしおき ジャンプ',
    NORMAL_RING_POINTS[3][0],
    NORMAL_RING_POINTS[3][1],
    NORMAL_RING_POINTS[4][0],
    NORMAL_RING_POINTS[4][1],
  ),
  createCourseRampBeforeRing(
    'normal_ramp_north',
    'きたおき ジャンプ',
    NORMAL_RING_POINTS[7][0],
    NORMAL_RING_POINTS[7][1],
    NORMAL_RING_POINTS[8][0],
    NORMAL_RING_POINTS[8][1],
  ),
];

const HARD_START = { x: -19.0, z: 50.0, yaw: 1.18 } as const;
const HARD_RING_POINTS: ReadonlyArray<readonly [number, number]> = [
  [4.0, 58.0],
  [30.0, 54.0],
  [58.0, 74.0],
  [76.0, 46.0],
  [98.0, 22.0],
  [74.0, 2.0],
  [96.0, -24.0],
  [70.0, -48.0],
  [42.0, -78.0],
  [6.0, -72.0],
  [-30.0, -88.0],
  [-58.0, -60.0],
  [-90.0, -36.0],
  [-74.0, -4.0],
  [-94.0, 28.0],
  [-74.0, 66.0],
  [-24.0, 80.0],
];
const HARD_AERIAL_OVERRIDES: Readonly<Record<number, RingAerialOverride>> = {
  13: { heightAboveWater: 3.4, radius: 4.4 },
  16: { heightAboveWater: 3.6, radius: 4.5 },
};
const HARD_JUMP_RAMPS: readonly WatercraftJumpRampDef[] = [
  createCourseRampBeforeRing(
    'hard_ramp_west',
    'にしおき ジャンプ',
    HARD_RING_POINTS[12][0],
    HARD_RING_POINTS[12][1],
    HARD_RING_POINTS[13][0],
    HARD_RING_POINTS[13][1],
  ),
  createCourseRampBeforeRing(
    'hard_ramp_finish',
    'ゴールまえ ビッグジャンプ',
    HARD_RING_POINTS[15][0],
    HARD_RING_POINTS[15][1],
    HARD_RING_POINTS[16][0],
    HARD_RING_POINTS[16][1],
  ),
];

/** むずかしい（エキスパート・スラローム）専用：大型赤白フロート障害ブイ 14 基 */
const HARD_OBSTACLE_BUOYS: readonly WatercraftBuoyDef[] = [
  { id: 'buoy_01', x: 18.0, z: 62.0, radius: 1.5 },
  { id: 'buoy_02', x: 44.0, z: 60.0, radius: 1.5 },
  { id: 'buoy_03', x: 66.0, z: 62.0, radius: 1.5 },
  { id: 'buoy_04', x: 86.0, z: 36.0, radius: 1.5 },
  { id: 'buoy_05', x: 84.0, z: 12.0, radius: 1.5 },
  { id: 'buoy_06', x: 86.0, z: -12.0, radius: 1.5 },
  { id: 'buoy_07', x: 82.0, z: -36.0, radius: 1.5 },
  { id: 'buoy_08', x: 54.0, z: -64.0, radius: 1.5 },
  { id: 'buoy_09', x: 24.0, z: -76.0, radius: 1.5 },
  { id: 'buoy_10', x: -12.0, z: -80.0, radius: 1.5 },
  { id: 'buoy_11', x: -46.0, z: -72.0, radius: 1.5 },
  { id: 'buoy_12', x: -76.0, z: -46.0, radius: 1.5 },
  { id: 'buoy_13', x: -82.0, z: 12.0, radius: 1.5 },
  { id: 'buoy_14', x: -84.0, z: 48.0, radius: 1.5 },
];

export const WATERCRAFT_COURSES: Readonly<Record<WatercraftModeId, WatercraftCourseDef>> = {
  free_ride: {
    id: 'free_ride',
    title: 'フリーライド',
    subtitle: 'じかん せいげん なし！ しまの うみを じゆうに かけめぐろう',
    difficultyLabel: 'じゆう ラン',
    description:
      'ドリフト・ターボブースト・かいじょうジャンプ台の れんしゅうにも ピッタリ！ いつでも さんばしへ もどれるよ。',
    isChallenge: false,
    startX: -19.0,
    startZ: 49.5,
    startYaw: 1.15,
    rings: [],
    jumpRamps: [],
    obstacleBuoys: [],
    sRankMs: 0,
    aRankMs: 0,
    bRankMs: 0,
    clearRewardByRank: { S: 0, A: 0, B: 0, C: 0 },
    firstSBonusYen: 0,
  },
  easy: {
    id: 'easy',
    title: 'かんたん（ビーチ・スプリント）',
    subtitle: 'しろすなビーチ おき を きもちよく かけぬける 9リング',
    difficultyLabel: '★☆☆ かんたん',
    description:
      'ゆるやかな カーブと ひろい かいめん。ターボブーストを つかって Sランクを めざそう！',
    isChallenge: true,
    startX: EASY_START.x,
    startZ: EASY_START.z,
    startYaw: EASY_START.yaw,
    rings: buildRingsFromPoints(EASY_RING_POINTS, 5.4, EASY_START.x, EASY_START.z),
    jumpRamps: [],
    obstacleBuoys: [],
    // 総距離 ~345m: ドリフト＋ブースト活用で S=21.0s, A=27.0s, B=35.0s
    sRankMs: 21000,
    aRankMs: 27000,
    bRankMs: 35000,
    clearRewardByRank: { S: 300, A: 250, B: 200, C: 150 },
    firstSBonusYen: 500,
  },
  normal: {
    id: 'normal',
    title: 'ふつう（しま 1しゅう）',
    subtitle: 'ジャンプだい 2き ＆ くうちゅうリングを めぐる 15リング',
    difficultyLabel: '★★☆ ふつう',
    description:
      'しおかぜじまを ぐるっと 1しゅう！ ジャンプだいで くうちゅうリングを とびこえよう！',
    isChallenge: true,
    startX: NORMAL_START.x,
    startZ: NORMAL_START.z,
    startYaw: NORMAL_START.yaw,
    rings: buildRingsFromPoints(
      NORMAL_RING_POINTS,
      5.0,
      NORMAL_START.x,
      NORMAL_START.z,
      NORMAL_AERIAL_OVERRIDES,
    ),
    jumpRamps: NORMAL_JUMP_RAMPS,
    obstacleBuoys: [],
    // 総距離 ~615m: S=34.0s, A=42.0s, B=52.0s
    sRankMs: 34000,
    aRankMs: 42000,
    bRankMs: 52000,
    clearRewardByRank: { S: 450, A: 350, B: 280, C: 200 },
    firstSBonusYen: 800,
  },
  hard: {
    id: 'hard',
    title: 'むずかしい（エキスパート・スラローム）',
    subtitle: 'ブイ＆ジャンプだい 2き ＆ ゴールビッグジャンプ 17リング',
    difficultyLabel: '★★★ むずかしい',
    description:
      '14この しょうがいブイを かわして ジャンプだいで くうちゅうリングへ！',
    isChallenge: true,
    startX: HARD_START.x,
    startZ: HARD_START.z,
    startYaw: HARD_START.yaw,
    rings: buildRingsFromPoints(
      HARD_RING_POINTS,
      4.6,
      HARD_START.x,
      HARD_START.z,
      HARD_AERIAL_OVERRIDES,
    ),
    jumpRamps: HARD_JUMP_RAMPS,
    obstacleBuoys: HARD_OBSTACLE_BUOYS,
    // 総距離 ~616m + 狭路スラローム旋回: S=36.0s, A=45.0s, B=56.0s
    sRankMs: 36000,
    aRankMs: 45000,
    bRankMs: 56000,
    clearRewardByRank: { S: 650, A: 500, B: 380, C: 260 },
    firstSBonusYen: 1200,
  },
};

const ACTIVE_RAMPS_BY_MODE: Readonly<Record<WatercraftModeId, readonly WatercraftJumpRampDef[]>> = {
  free_ride: ISLAND_FREERIDE_JUMP_RAMPS,
  easy: ISLAND_FREERIDE_JUMP_RAMPS,
  normal: [...ISLAND_FREERIDE_JUMP_RAMPS, ...NORMAL_JUMP_RAMPS],
  hard: [...ISLAND_FREERIDE_JUMP_RAMPS, ...HARD_JUMP_RAMPS],
};

export function getActiveWatercraftJumpRamps(
  mode: WatercraftModeId,
): readonly WatercraftJumpRampDef[] {
  return ACTIVE_RAMPS_BY_MODE[mode];
}

export const WATERCRAFT_MODE_ORDER: readonly WatercraftModeId[] = [
  'free_ride',
  'easy',
  'normal',
  'hard',
];

export const WATERCRAFT_CHALLENGE_IDS: readonly WatercraftChallengeCourseId[] = [
  'easy',
  'normal',
  'hard',
];

export function isWatercraftChallengeCourseId(
  id: string,
): id is WatercraftChallengeCourseId {
  return id === 'easy' || id === 'normal' || id === 'hard';
}

export function createDefaultIslandWatercraftSave(): IslandWatercraftSaveRecord {
  return {
    bestTimesMs: {},
    bestRanks: {},
    firstSBonusClaimed: {},
  };
}

const VALID_WATERCRAFT_RANKS = new Set<string>(['S', 'A', 'B', 'C']);

function rankOrderValue(rank: string | undefined): number {
  if (rank === 'S') return 4;
  if (rank === 'A') return 3;
  if (rank === 'B') return 2;
  if (rank === 'C') return 1;
  return 0;
}

/**
 * PHASE 6-ISLAND2a: 水上バイク戦績セーブを無例外で正規化する（旧セーブ欠損・破損値完全吸収）。
 */
export function sanitizeIslandWatercraftSave(
  raw: unknown,
): IslandWatercraftSaveRecord {
  const bestTimesMs: Partial<Record<string, number>> = {};
  const bestRanks: Partial<Record<string, string>> = {};
  const firstSBonusClaimed: Partial<Record<string, boolean>> = {};

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { bestTimesMs, bestRanks, firstSBonusClaimed };
  }
  const obj = raw as Record<string, unknown>;

  if (obj.bestTimesMs && typeof obj.bestTimesMs === 'object' && !Array.isArray(obj.bestTimesMs)) {
    const src = obj.bestTimesMs as Record<string, unknown>;
    for (let i = 0; i < WATERCRAFT_CHALLENGE_IDS.length; i += 1) {
      const cid = WATERCRAFT_CHALLENGE_IDS[i];
      const val = src[cid];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 3000 && val <= 3600000) {
        bestTimesMs[cid] = Math.round(val);
      }
    }
  }

  if (obj.bestRanks && typeof obj.bestRanks === 'object' && !Array.isArray(obj.bestRanks)) {
    const src = obj.bestRanks as Record<string, unknown>;
    for (let i = 0; i < WATERCRAFT_CHALLENGE_IDS.length; i += 1) {
      const cid = WATERCRAFT_CHALLENGE_IDS[i];
      const val = src[cid];
      if (typeof val === 'string' && VALID_WATERCRAFT_RANKS.has(val)) {
        bestRanks[cid] = val;
      }
    }
  }

  if (
    obj.firstSBonusClaimed &&
    typeof obj.firstSBonusClaimed === 'object' &&
    !Array.isArray(obj.firstSBonusClaimed)
  ) {
    const src = obj.firstSBonusClaimed as Record<string, unknown>;
    for (let i = 0; i < WATERCRAFT_CHALLENGE_IDS.length; i += 1) {
      const cid = WATERCRAFT_CHALLENGE_IDS[i];
      if (src[cid] === true) {
        firstSBonusClaimed[cid] = true;
      }
    }
  }

  return { bestTimesMs, bestRanks, firstSBonusClaimed };
}

export function computeWatercraftCoursePathLength(courseId: WatercraftChallengeCourseId): number {
  const c = WATERCRAFT_COURSES[courseId];
  let total = 0;
  let px = c.startX;
  let pz = c.startZ;
  for (let i = 0; i < c.rings.length; i += 1) {
    const r = c.rings[i];
    total += Math.hypot(r.x - px, r.z - pz);
    px = r.x;
    pz = r.z;
  }
  return total;
}

export function evaluateWatercraftRank(
  courseId: WatercraftChallengeCourseId,
  elapsedMs: number,
): WatercraftRank {
  const c = WATERCRAFT_COURSES[courseId];
  if (elapsedMs <= c.sRankMs) return 'S';
  if (elapsedMs <= c.aRankMs) return 'A';
  if (elapsedMs <= c.bRankMs) return 'B';
  return 'C';
}

export interface WatercraftFinishOutcome {
  readonly courseId: WatercraftChallengeCourseId;
  readonly elapsedMs: number;
  readonly maxCombo: number;
  readonly rank: WatercraftRank;
  readonly isNewBestTime: boolean;
  readonly clearRewardYen: number;
  readonly firstSBonusYen: number;
  readonly totalRewardYen: number;
  readonly nextSave: IslandWatercraftSaveRecord;
}

/**
 * チャレンジ完走時のランク判定・初回 S ランクボーナス（各コース1回限り）・ベストタイム更新を算出する。
 */
export function finalizeWatercraftChallengeRun(
  prevSave: IslandWatercraftSaveRecord,
  courseId: WatercraftChallengeCourseId,
  elapsedMs: number,
  maxCombo: number,
): WatercraftFinishOutcome {
  const safeMs = Math.max(1000, Math.round(elapsedMs));
  const course = WATERCRAFT_COURSES[courseId];
  const rank = evaluateWatercraftRank(courseId, safeMs);
  const prevBest = prevSave.bestTimesMs[courseId];
  const isNewBestTime = prevBest === undefined || safeMs < prevBest;

  const prevRank = prevSave.bestRanks[courseId];
  const bestRank =
    rankOrderValue(rank) >= rankOrderValue(prevRank) ? rank : (prevRank ?? rank);

  const alreadyClaimedS = prevSave.firstSBonusClaimed[courseId] === true;
  const firstSBonusYen = rank === 'S' && !alreadyClaimedS ? course.firstSBonusYen : 0;
  const clearRewardYen = course.clearRewardByRank[rank];
  const totalRewardYen = clearRewardYen + firstSBonusYen;

  const nextSave: IslandWatercraftSaveRecord = {
    bestTimesMs: {
      ...prevSave.bestTimesMs,
      [courseId]: isNewBestTime ? safeMs : prevBest,
    },
    bestRanks: {
      ...prevSave.bestRanks,
      [courseId]: bestRank,
    },
    firstSBonusClaimed: {
      ...prevSave.firstSBonusClaimed,
      ...(rank === 'S' || alreadyClaimedS ? { [courseId]: true } : {}),
    },
  };

  return {
    courseId,
    elapsedMs: safeMs,
    maxCombo: Math.max(0, Math.floor(maxCombo)),
    rank,
    isNewBestTime,
    clearRewardYen,
    firstSBonusYen,
    totalRewardYen,
    nextSave,
  };
}

export function formatWatercraftTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const centis = Math.floor((clamped % 1000) / 10);
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const cc = String(centis).padStart(2, '0');
  return `${mm}:${ss}.${cc}`;
}

// ============================================================================
// 水上バイク操縦物理シミュレーション（ゼロアロケーション・フレーム独立）
// ============================================================================

export interface WatercraftControlInput {
  /** ステアリング (-1 = 左, +1 = 右) */
  readonly steer: number;
  /** アクセル (0..1) */
  readonly throttle: number;
  /** ブレーキ / バック (0..1) */
  readonly brake: number;
  /** ドリフト補助（スペース / ハンドブレーキ） */
  readonly driftAssist: boolean;
  /** ターボブースト発動（Shift / タッチブーストボタン） */
  readonly boost: boolean;
}

export type WatercraftSharkThreatStage = 'none' | 'warn' | 'danger' | 'attack';
export type WatercraftSharkAttackPhase = 'none' | 'breaching' | 'gameover';
export type WatercraftSharkAttackReason = 'direct_hit' | 'lingered';

export interface WatercraftSharkGameOverInfo {
  readonly mode: WatercraftModeId;
  readonly isChallenge: boolean;
  readonly courseTitle: string;
  readonly reason: WatercraftSharkAttackReason;
  readonly passedRings: number;
  readonly totalRings: number;
}

export type IslandSharkAiMode = 'patrol' | 'stalk' | 'breach';

export interface IslandSharkAiState {
  mode: IslandSharkAiMode;
  orbitAngle: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitchRad: number;
  rollRad: number;
  dorsalAlert01: number;
  breachElapsedSec: number;
  breachDurationSec: number;
  breachStartX: number;
  breachStartZ: number;
  breachTargetX: number;
  breachTargetZ: number;
  breachEndX: number;
  breachEndZ: number;
  breachImpactTriggered: boolean;
}

export interface IslandSharkAiCraftTarget {
  readonly active: boolean;
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly allowStalk: boolean;
  readonly alertLevel?: number;
  readonly surgeTimerSec?: number;
}

export interface IslandSharkAiStepResult {
  breachImpactNow: boolean;
  breachCompletedNow: boolean;
  isAirborne: boolean;
}

const _sharkPoseScratch: IslandSharkPoseYOut = {
  rootY: ISLAND_WATER_Y,
  bellyBottomY: ISLAND_WATER_Y,
  dorsalTipY: ISLAND_WATER_Y,
  waterlineLocalY: 0,
  divePitchRad: 0,
};

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return normalizeAngle(current + diff * Math.max(0, Math.min(1, alpha)));
}

export function createIslandSharkAiState(): IslandSharkAiState {
  const angle = WATERCRAFT_SHARK_INITIAL_ORBIT_ANGLE;
  const x = ISLAND_SHARK_ORBIT.centerX + Math.cos(angle) * ISLAND_SHARK_ORBIT.radiusX;
  const z = ISLAND_SHARK_ORBIT.centerZ + Math.sin(angle) * ISLAND_SHARK_ORBIT.radiusZ;
  const tx = -Math.sin(angle) * ISLAND_SHARK_ORBIT.radiusX;
  const tz = Math.cos(angle) * ISLAND_SHARK_ORBIT.radiusZ;
  return {
    mode: 'patrol',
    orbitAngle: angle,
    x,
    y: ISLAND_WATER_Y - 1.1,
    z,
    yaw: Math.atan2(tx, tz),
    pitchRad: 0,
    rollRad: ISLAND_SHARK_ORBIT.bankRollBiasRad,
    dorsalAlert01: 0,
    breachElapsedSec: 0,
    breachDurationSec: WATERCRAFT_SHARK_BREACH_DURATION_SEC,
    breachStartX: x,
    breachStartZ: z,
    breachTargetX: x,
    breachTargetZ: z,
    breachEndX: x,
    breachEndZ: z,
    breachImpactTriggered: false,
  };
}

export function resetIslandSharkAi(state: IslandSharkAiState): void {
  const angle = WATERCRAFT_SHARK_INITIAL_ORBIT_ANGLE;
  const x = ISLAND_SHARK_ORBIT.centerX + Math.cos(angle) * ISLAND_SHARK_ORBIT.radiusX;
  const z = ISLAND_SHARK_ORBIT.centerZ + Math.sin(angle) * ISLAND_SHARK_ORBIT.radiusZ;
  const tx = -Math.sin(angle) * ISLAND_SHARK_ORBIT.radiusX;
  const tz = Math.cos(angle) * ISLAND_SHARK_ORBIT.radiusZ;
  state.mode = 'patrol';
  state.orbitAngle = angle;
  state.x = x;
  state.y = ISLAND_WATER_Y - 1.1;
  state.z = z;
  state.yaw = Math.atan2(tx, tz);
  state.pitchRad = 0;
  state.rollRad = ISLAND_SHARK_ORBIT.bankRollBiasRad;
  state.dorsalAlert01 = 0;
  state.breachElapsedSec = 0;
  state.breachDurationSec = WATERCRAFT_SHARK_BREACH_DURATION_SEC;
  state.breachStartX = x;
  state.breachStartZ = z;
  state.breachTargetX = x;
  state.breachTargetZ = z;
  state.breachEndX = x;
  state.breachEndZ = z;
  state.breachImpactTriggered = false;
}

export function startIslandSharkBreach(
  state: IslandSharkAiState,
  targetX: number,
  targetZ: number,
): void {
  const dx = targetX - state.x;
  const dz = targetZ - state.z;
  const dist = Math.hypot(dx, dz);
  const dirX = dist > 1e-4 ? dx / dist : Math.sin(state.yaw);
  const dirZ = dist > 1e-4 ? dz / dist : Math.cos(state.yaw);
  // 遠すぎる場合は後方 9.5m から、近すぎる場合は後方 5.5m から跳躍して水上バイクの上を越える放物線にする
  const startBackDist = dist > 9.5 ? 9.5 : dist < 4.5 ? 5.5 : dist;
  state.mode = 'breach';
  state.breachElapsedSec = 0;
  state.breachDurationSec = WATERCRAFT_SHARK_BREACH_DURATION_SEC;
  state.breachStartX = targetX - dirX * startBackDist;
  state.breachStartZ = targetZ - dirZ * startBackDist;
  state.breachTargetX = targetX;
  state.breachTargetZ = targetZ;
  state.breachEndX = targetX + dirX * 4.5;
  state.breachEndZ = targetZ + dirZ * 4.5;
  state.breachImpactTriggered = false;
  state.x = state.breachStartX;
  state.z = state.breachStartZ;
  state.yaw = Math.atan2(dirX, dirZ);
  state.dorsalAlert01 = 1;
}

export function stepIslandSharkAi(
  state: IslandSharkAiState,
  dt: number,
  oceanTimeSec: number,
  sharkNormalizedHeight: number,
  craftTarget: IslandSharkAiCraftTarget | null,
  out: IslandSharkAiStepResult,
): IslandSharkAiStepResult {
  out.breachImpactNow = false;
  out.breachCompletedNow = false;
  out.isAirborne = false;

  const safeDt = Math.max(0, Math.min(0.05, dt));

  if (state.mode === 'breach') {
    state.breachElapsedSec = Math.min(
      state.breachDurationSec,
      state.breachElapsedSec + safeDt,
    );
    const u = Math.max(
      0,
      Math.min(1, state.breachElapsedSec / Math.max(0.1, state.breachDurationSec)),
    );
    const invU = 1 - u;
    // u=0.5 で breachTarget を通過する 2 次ベジェ風（制御点を調整して target を滑らかに通る軌道）
    const ctrlX = 2 * state.breachTargetX - 0.5 * (state.breachStartX + state.breachEndX);
    const ctrlZ = 2 * state.breachTargetZ - 0.5 * (state.breachStartZ + state.breachEndZ);
    state.x = invU * invU * state.breachStartX + 2 * invU * u * ctrlX + u * u * state.breachEndX;
    state.z = invU * invU * state.breachStartZ + 2 * invU * u * ctrlZ + u * u * state.breachEndZ;

    const waterY = ISLAND_WATER_Y + sampleIslandOceanWaveOffset(state.x, state.z, oceanTimeSec);
    // 海面下 -1.85m から +3.8m の大跳躍放物線
    state.y = waterY - 1.85 + Math.sin(u * Math.PI) * 5.65;
    // モデル規約: 負ピッチが頭上げ（上昇時は頭を向け、落下時は頭を下へ）
    state.pitchRad = -Math.cos(u * Math.PI) * 0.86;
    state.rollRad = Math.sin(u * Math.PI * 1.35) * 0.52;
    state.dorsalAlert01 = 1;
    out.isAirborne = state.y > waterY + 0.35;

    if (!state.breachImpactTriggered && u >= 0.48) {
      state.breachImpactTriggered = true;
      out.breachImpactNow = true;
    }
    if (u >= 1) {
      out.breachCompletedNow = true;
    }
    return out;
  }

  // 通常周回座標の進行
  state.orbitAngle += ISLAND_SHARK_ORBIT.speedRadSec * safeDt;
  const orbitX =
    ISLAND_SHARK_ORBIT.centerX + Math.cos(state.orbitAngle) * ISLAND_SHARK_ORBIT.radiusX;
  const orbitZ =
    ISLAND_SHARK_ORBIT.centerZ + Math.sin(state.orbitAngle) * ISLAND_SHARK_ORBIT.radiusZ;
  const tx = -Math.sin(state.orbitAngle) * ISLAND_SHARK_ORBIT.radiusX;
  const tz = Math.cos(state.orbitAngle) * ISLAND_SHARK_ORBIT.radiusZ;
  const orbitYaw = Math.atan2(tx, tz);

  let allowStalk = false;
  if (craftTarget && craftTarget.active && craftTarget.allowStalk) {
    const alertLvl = Math.max(0, Math.min(2, craftTarget.alertLevel ?? 0));
    const surgeBoost = (craftTarget.surgeTimerSec ?? 0) > 0 ? 1 : 0;
    const effWarnDist = WATERCRAFT_SHARK_WARN_DIST_M + alertLvl * 5.0 + surgeBoost * 14.0;
    const effLeashDist = WATERCRAFT_SHARK_MAX_LEASH_DIST_M + alertLvl * 10.0 + surgeBoost * 22.0;
    const distToCraft = Math.hypot(craftTarget.x - state.x, craftTarget.z - state.z);
    const distCraftFromOrbit = Math.hypot(
      craftTarget.x - ISLAND_SHARK_ORBIT.centerX,
      craftTarget.z - ISLAND_SHARK_ORBIT.centerZ,
    );
    const craftShoreSigned = getIslandShoreSignedDist(craftTarget.x, craftTarget.z);
    if (
      distToCraft <= effWarnDist &&
      distCraftFromOrbit <= effLeashDist &&
      craftShoreSigned >= WATERCRAFT_MIN_SHORE_SIGNED_DIST_M + 2.0
    ) {
      allowStalk = true;
    }
  }

  if (allowStalk && craftTarget) {
    state.mode = 'stalk';
    const interceptX = craftTarget.x + craftTarget.vx * 0.35;
    const interceptZ = craftTarget.z + craftTarget.vz * 0.35;
    const dx = interceptX - state.x;
    const dz = interceptZ - state.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.25 && safeDt > 0) {
      const moveDist = Math.min(dist, WATERCRAFT_SHARK_CHASE_MAX_SPEED_MS * safeDt);
      const dirX = dx / dist;
      const dirZ = dz / dist;
      state.x += dirX * moveDist;
      state.z += dirZ * moveDist;
      state.yaw = lerpAngle(state.yaw, Math.atan2(dirX, dirZ), safeDt * 4.2);
    }
    // 浅瀬・桟橋側への乗り上げを確実に防止（海岸線から +10.5m 以上を維持）
    const sharkShore = getIslandShoreSignedDist(state.x, state.z);
    if (sharkShore < 10.5) {
      const r = Math.hypot(state.x, state.z);
      if (r > 1e-4) {
        const push = 10.5 - sharkShore;
        state.x += (state.x / r) * push;
        state.z += (state.z / r) * push;
      }
    }
    state.dorsalAlert01 = Math.min(1, state.dorsalAlert01 + safeDt * 2.2);
  } else {
    state.mode = 'patrol';
    const dx = orbitX - state.x;
    const dz = orbitZ - state.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.8 && safeDt > 0) {
      const moveDist = Math.min(dist, 9.5 * safeDt);
      const dirX = dx / dist;
      const dirZ = dz / dist;
      state.x += dirX * moveDist;
      state.z += dirZ * moveDist;
      state.yaw = lerpAngle(state.yaw, Math.atan2(dirX, dirZ), safeDt * 3.0);
    } else {
      state.x = orbitX;
      state.z = orbitZ;
      state.yaw = lerpAngle(state.yaw, orbitYaw, safeDt > 0 ? safeDt * 5.0 : 1);
    }
    state.dorsalAlert01 = Math.max(0, state.dorsalAlert01 - safeDt * 1.4);
  }

  const waterSurfaceY = ISLAND_WATER_Y + sampleIslandOceanWaveOffset(state.x, state.z, oceanTimeSec);
  computeIslandSharkPoseY(
    waterSurfaceY,
    sharkNormalizedHeight,
    oceanTimeSec,
    _sharkPoseScratch,
  );
  // 警戒・追跡時は背びれを少し高く立てて迫力と視認性を上げる
  state.y = _sharkPoseScratch.rootY + state.dorsalAlert01 * 0.16;
  state.pitchRad = _sharkPoseScratch.divePitchRad;
  state.rollRad = ISLAND_SHARK_ORBIT.bankRollBiasRad;
  return out;
}

export interface WatercraftSimState {
  mode: WatercraftModeId;
  active: boolean;
  finished: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  yawRate: number;
  pitchRad: number;
  rollRad: number;
  throttle: number;
  forwardSpeed: number;
  speedKmh: number;
  boostGauge: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  driftIntensity: number; // 0..1
  /** チャレンジ進行 */
  elapsedMs: number;
  currentRingIndex: number;
  totalRings: number;
  combo: number;
  maxCombo: number;
  /** 衝突・スリル・サメ脅威状態 */
  sharkWarningLevel: number; // 0..1
  sharkThreatStage: WatercraftSharkThreatStage;
  sharkAttackGauge: number; // 0..1
  sharkDangerEntered: boolean;
  sharkEscapeCooldownSec: number;
  sharkGraceSec: number;
  sharkAttackPhase: WatercraftSharkAttackPhase;
  sharkAttackReason: WatercraftSharkAttackReason | null;
  sharkAttackTimerSec: number;
  sharkDistanceMeters: number;
  sharkHitCooldownSec: number;
  buoyHitCooldownSec: number;
  boundaryToastCooldownSec: number;
  cameraShakeSec: number;
  nearDockReturn: boolean;
  /** PHASE 6-ISLAND2a-4: 海上ジャンプ台・滞空・着水スプリング・エアタイムボーナス状態 */
  jumpY: number;
  jumpVy: number;
  isOnRamp: boolean;
  isAirborne: boolean;
  activeRampId: string | null;
  airTimeSec: number;
  maxJumpHeight: number;
  boostedLaunch: boolean;
  passedAerialRingInAir: boolean;
  landingDip: number;
  landingDipVel: number;
  lastAirBonusTier: WatercraftAirBonusTier;
  lastAirBonusLabel: string;
  lastAirBonusBoostGain: number;
  lastAirBonusAirTimeSec: number;
  airBonusPopupTimerSec: number;
}

export interface WatercraftStepEvents {
  ringPassed: boolean;
  ringCombo: number;
  courseFinished: boolean;
  buoyHit: boolean;
  sharkHit: boolean;
  sharkBreachStarted: boolean;
  sharkBreachReason: WatercraftSharkAttackReason | null;
  sharkEscaped: boolean;
  sharkGameOverReady: boolean;
  boundaryHit: boolean;
  outerBoundaryHit: boolean;
  boostStarted: boolean;
  jumpTakeoff: boolean;
  jumpTakeoffBoosted: boolean;
  jumpLanded: boolean;
  jumpLandImpactIntensity: number;
  airBonusTier: WatercraftAirBonusTier;
  airBonusLabel: string;
  airBonusBoostGain: number;
  aerialRingPassed: boolean;
  rampSideHit: boolean;
}

export function resetWatercraftJumpState(state: WatercraftSimState): void {
  state.jumpY = 0;
  state.jumpVy = 0;
  state.isOnRamp = false;
  state.isAirborne = false;
  state.activeRampId = null;
  state.airTimeSec = 0;
  state.maxJumpHeight = 0;
  state.boostedLaunch = false;
  state.passedAerialRingInAir = false;
  state.landingDip = 0;
  state.landingDipVel = 0;
  state.lastAirBonusTier = 'none';
  state.lastAirBonusLabel = '';
  state.lastAirBonusBoostGain = 0;
  state.lastAirBonusAirTimeSec = 0;
  state.airBonusPopupTimerSec = 0;
}

export function createWatercraftSimState(): WatercraftSimState {
  return {
    mode: 'free_ride',
    active: false,
    finished: false,
    x: ISLAND_WATERCRAFT_DOCK_SPEC.mooredX,
    y: ISLAND_WATER_Y,
    z: ISLAND_WATERCRAFT_DOCK_SPEC.mooredZ,
    vx: 0,
    vz: 0,
    yaw: ISLAND_WATERCRAFT_DOCK_SPEC.mooredYaw,
    yawRate: 0,
    pitchRad: 0,
    rollRad: 0,
    throttle: 0,
    forwardSpeed: 0,
    speedKmh: 0,
    boostGauge: 60,
    isBoosting: false,
    isDrifting: false,
    driftIntensity: 0,
    elapsedMs: 0,
    currentRingIndex: 0,
    totalRings: 0,
    combo: 0,
    maxCombo: 0,
    sharkWarningLevel: 0,
    sharkThreatStage: 'none',
    sharkAttackGauge: 0,
    sharkDangerEntered: false,
    sharkEscapeCooldownSec: 0,
    sharkGraceSec: 0,
    sharkAttackPhase: 'none',
    sharkAttackReason: null,
    sharkAttackTimerSec: 0,
    sharkDistanceMeters: 999,
    sharkHitCooldownSec: 0,
    buoyHitCooldownSec: 0,
    boundaryToastCooldownSec: 0,
    cameraShakeSec: 0,
    nearDockReturn: false,
    jumpY: 0,
    jumpVy: 0,
    isOnRamp: false,
    isAirborne: false,
    activeRampId: null,
    airTimeSec: 0,
    maxJumpHeight: 0,
    boostedLaunch: false,
    passedAerialRingInAir: false,
    landingDip: 0,
    landingDipVel: 0,
    lastAirBonusTier: 'none',
    lastAirBonusLabel: '',
    lastAirBonusBoostGain: 0,
    lastAirBonusAirTimeSec: 0,
    airBonusPopupTimerSec: 0,
  };
}

export function resetWatercraftForMode(
  state: WatercraftSimState,
  mode: WatercraftModeId,
): void {
  const course = WATERCRAFT_COURSES[mode];
  state.mode = mode;
  state.active = true;
  state.finished = false;
  state.x = course.startX;
  state.z = course.startZ;
  state.y = ISLAND_WATER_Y;
  state.vx = 0;
  state.vz = 0;
  state.yaw = course.startYaw;
  state.yawRate = 0;
  state.pitchRad = 0;
  state.rollRad = 0;
  state.throttle = 0;
  state.forwardSpeed = 0;
  state.speedKmh = 0;
  state.boostGauge = mode === 'free_ride' ? 65 : 50;
  state.isBoosting = false;
  state.isDrifting = false;
  state.driftIntensity = 0;
  state.elapsedMs = 0;
  state.currentRingIndex = 0;
  state.totalRings = course.rings.length;
  state.combo = 0;
  state.maxCombo = 0;
  state.sharkWarningLevel = 0;
  state.sharkThreatStage = 'none';
  state.sharkAttackGauge = 0;
  state.sharkDangerEntered = false;
  state.sharkEscapeCooldownSec = 0;
  state.sharkGraceSec = WATERCRAFT_SHARK_SPAWN_GRACE_SEC;
  state.sharkAttackPhase = 'none';
  state.sharkAttackReason = null;
  state.sharkAttackTimerSec = 0;
  state.sharkDistanceMeters = 999;
  state.sharkHitCooldownSec = 0;
  state.buoyHitCooldownSec = 0;
  state.boundaryToastCooldownSec = 0;
  state.cameraShakeSec = 0;
  state.nearDockReturn = false;
  resetWatercraftJumpState(state);
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function pushOutOfAabb(
  state: WatercraftSimState,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  radius: number,
): boolean {
  const exMinX = minX - radius;
  const exMaxX = maxX + radius;
  const exMinZ = minZ - radius;
  const exMaxZ = maxZ + radius;
  if (
    state.x <= exMinX ||
    state.x >= exMaxX ||
    state.z <= exMinZ ||
    state.z >= exMaxZ
  ) {
    return false;
  }
  const dLeft = state.x - exMinX;
  const dRight = exMaxX - state.x;
  const dTop = state.z - exMinZ;
  const dBottom = exMaxZ - state.z;
  const minPen = Math.min(dLeft, dRight, dTop, dBottom);
  if (minPen === dLeft) {
    state.x = exMinX - 0.04;
    if (state.vx > 0) state.vx *= -0.35;
  } else if (minPen === dRight) {
    state.x = exMaxX + 0.04;
    if (state.vx < 0) state.vx *= -0.35;
  } else if (minPen === dTop) {
    state.z = exMinZ - 0.04;
    if (state.vz > 0) state.vz *= -0.35;
  } else {
    state.z = exMaxZ + 0.04;
    if (state.vz < 0) state.vz *= -0.35;
  }
  state.vx *= 0.72;
  state.vz *= 0.72;
  return true;
}

export interface WatercraftPerformanceBonus {
  readonly boostRegenMultiplier?: number;
  readonly speedMultiplier?: number;
  readonly jumpMultiplier?: number;
}

/**
 * 1フレーム分の水上バイク物理・ドリフト・ブースト・波連動姿勢・境界衝突・サメ/ブイ/リング判定を更新する（ゼロアロケーション）。
 */
export function stepWatercraftSimulation(
  state: WatercraftSimState,
  input: WatercraftControlInput,
  dt: number,
  oceanTimeSec: number,
  sharkPos: { readonly x: number; readonly z: number } | null,
  eventsOut: WatercraftStepEvents,
  bonus?: WatercraftPerformanceBonus,
): WatercraftStepEvents {
  eventsOut.ringPassed = false;
  eventsOut.ringCombo = state.combo;
  eventsOut.courseFinished = false;
  eventsOut.buoyHit = false;
  eventsOut.sharkHit = false;
  eventsOut.sharkBreachStarted = false;
  eventsOut.sharkBreachReason = null;
  eventsOut.sharkEscaped = false;
  eventsOut.sharkGameOverReady = false;
  eventsOut.boundaryHit = false;
  eventsOut.outerBoundaryHit = false;
  eventsOut.boostStarted = false;
  eventsOut.jumpTakeoff = false;
  eventsOut.jumpTakeoffBoosted = false;
  eventsOut.jumpLanded = false;
  eventsOut.jumpLandImpactIntensity = 0;
  eventsOut.airBonusTier = 'none';
  eventsOut.airBonusLabel = '';
  eventsOut.airBonusBoostGain = 0;
  eventsOut.aerialRingPassed = false;
  eventsOut.rampSideHit = false;

  if (!state.active) return eventsOut;

  const safeDt = Math.max(0.001, Math.min(0.05, dt));
  const steer = Math.max(-1, Math.min(1, input.steer));
  const throttle = Math.max(0, Math.min(1, input.throttle));
  const brake = Math.max(0, Math.min(1, input.brake));

  if (state.sharkHitCooldownSec > 0) {
    state.sharkHitCooldownSec = Math.max(0, state.sharkHitCooldownSec - safeDt);
  }
  if (state.buoyHitCooldownSec > 0) {
    state.buoyHitCooldownSec = Math.max(0, state.buoyHitCooldownSec - safeDt);
  }
  if (state.boundaryToastCooldownSec > 0) {
    state.boundaryToastCooldownSec = Math.max(0, state.boundaryToastCooldownSec - safeDt);
  }
  if (state.cameraShakeSec > 0) {
    state.cameraShakeSec = Math.max(0, state.cameraShakeSec - safeDt);
  }
  if (state.sharkGraceSec > 0) {
    state.sharkGraceSec = Math.max(0, state.sharkGraceSec - safeDt);
  }
  if (state.sharkEscapeCooldownSec > 0) {
    state.sharkEscapeCooldownSec = Math.max(0, state.sharkEscapeCooldownSec - safeDt);
  }
  if (state.airBonusPopupTimerSec > 0) {
    state.airBonusPopupTimerSec = Math.max(0, state.airBonusPopupTimerSec - safeDt);
    if (state.airBonusPopupTimerSec <= 0) {
      state.lastAirBonusTier = 'none';
      state.lastAirBonusLabel = '';
      state.lastAirBonusBoostGain = 0;
      state.lastAirBonusAirTimeSec = 0;
    }
  }

  // サメ飛びかかり演出中・ゲームオーバー中は操作ロック＆ジャンプ状態完全リセット＆タイマー即停止
  if (state.sharkAttackPhase !== 'none') {
    resetWatercraftJumpState(state);
    state.throttle = 0;
    state.isBoosting = false;
    state.isDrifting = false;
    state.driftIntensity = 0;
    const damp = Math.exp(-3.4 * safeDt);
    state.vx *= damp;
    state.vz *= damp;
    state.x += state.vx * safeDt;
    state.z += state.vz * safeDt;
    const fwdX = Math.sin(state.yaw);
    const fwdZ = Math.cos(state.yaw);
    state.forwardSpeed = state.vx * fwdX + state.vz * fwdZ;
    state.speedKmh = Math.round(Math.hypot(state.vx, state.vz) * 3.6);
    const waveY = sampleIslandOceanWaveOffset(state.x, state.z, oceanTimeSec);
    state.y = ISLAND_WATER_Y + waveY - 0.14;
    const rockFactor = state.sharkAttackPhase === 'breaching' ? 1.0 : 0.35;
    state.pitchRad = Math.sin(oceanTimeSec * 9.5) * 0.14 * rockFactor;
    state.rollRad = Math.cos(oceanTimeSec * 7.8) * 0.24 * rockFactor;
    if (state.sharkAttackPhase === 'breaching') {
      state.sharkAttackTimerSec += safeDt;
      if (state.sharkAttackTimerSec >= WATERCRAFT_SHARK_BREACH_DURATION_SEC) {
        state.sharkAttackPhase = 'gameover';
        eventsOut.sharkGameOverReady = true;
      }
    }
    return eventsOut;
  }

  state.throttle = throttle;

  const course = WATERCRAFT_COURSES[state.mode];

  // 1) ターボブースト状態＆ゲージ管理
  const wasBoosting = state.isBoosting;
  const canStartBoost = state.boostGauge >= 12.0;
  const wantsBoost = input.boost && !state.finished && (wasBoosting ? state.boostGauge > 0.5 : canStartBoost);
  state.isBoosting = wantsBoost;
  if (state.isBoosting && !wasBoosting) {
    eventsOut.boostStarted = true;
  }

  const boostRegenMul = Math.max(0.5, bonus?.boostRegenMultiplier ?? 1.0);
  const speedMul = Math.max(0.8, bonus?.speedMultiplier ?? 1.0);
  const jumpMul = Math.max(0.8, bonus?.jumpMultiplier ?? 1.0);

  if (state.isBoosting) {
    state.boostGauge = Math.max(0, state.boostGauge - 33.0 * safeDt);
    if (state.boostGauge <= 0.1) {
      state.isBoosting = false;
    }
  } else {
    // 時間経過による穏やかな回復（前進中ほど回復しやすい・蒼海の羅針盤で+20%）
    const passiveRate = (state.forwardSpeed > 4.0 ? 5.2 : 2.2) * boostRegenMul;
    state.boostGauge = Math.min(100, state.boostGauge + passiveRate * safeDt);
  }

  // 2) 現在の船体基底ベクトル（+Z 前方、+X 左）
  const fwdX = Math.sin(state.yaw);
  const fwdZ = Math.cos(state.yaw);
  const leftX = Math.cos(state.yaw);
  const leftZ = -Math.sin(state.yaw);

  let vFwd = state.vx * fwdX + state.vz * fwdZ;
  let vLat = state.vx * leftX + state.vz * leftZ;

  // 3) ドリフト判定（空中・ランプ上は無効）
  const wantsDrift =
    !state.finished &&
    !state.isAirborne &&
    !state.isOnRamp &&
    Math.abs(steer) > 0.45 &&
    vFwd > 9.0 &&
    (Math.abs(steer) > 0.65 || input.driftAssist || brake > 0.25);
  const targetDrift = wantsDrift ? Math.min(1, (vFwd - 8.0) / 12.0) * Math.abs(steer) : 0;
  state.driftIntensity += (targetDrift - state.driftIntensity) * Math.min(1, safeDt * 6.5);
  state.isDrifting = state.driftIntensity > 0.24;

  // ドリフト旋回中のブーストゲージ回復（技術的な報酬！蒼海の羅針盤で+20%）
  if (state.isDrifting && !state.isBoosting) {
    state.boostGauge = Math.min(
      100,
      state.boostGauge + 19.0 * boostRegenMul * state.driftIntensity * safeDt,
    );
  }

  // 4) ステアリング＆ヨー角速度（空中は控えめな姿勢調整）
  const speedSteerFactor = 0.42 + 0.58 * Math.min(1, Math.abs(vFwd) / 8.5);
  const reverseSign = vFwd < -0.6 ? -1 : 1;
  const maxTurnRate = state.isAirborne
    ? 0.8
    : (2.15 + state.driftIntensity * 0.68) * speedSteerFactor;
  const targetYawRate = -steer * maxTurnRate * reverseSign;
  const yawResponsiveness = state.isAirborne ? 4.5 : state.isDrifting ? 6.5 : 8.5;
  state.yawRate += (targetYawRate - state.yawRate) * Math.min(1, safeDt * yawResponsiveness);
  state.yaw = normalizeAngle(state.yaw + state.yawRate * safeDt);

  // 5) 推進・ブレーキ・水上/空中ドラッグ・横滑りグリップ（クロシオ・ゴールド仕様で最高速＆加速+7%）
  const effectiveThrottle = state.finished ? 0 : state.isBoosting ? Math.max(throttle, 0.95) : throttle;
  const maxFwdSpeed = (state.isBoosting ? 33.5 : 24.5) * speedMul;
  const thrustAccel = (state.isBoosting ? 34.0 : 22.0) * speedMul;

  if (effectiveThrottle > 0.01) {
    const headroom = Math.max(0, 1 - Math.max(0, vFwd) / maxFwdSpeed);
    const minFactor = state.isBoosting ? 0.38 : 0.35;
    const airThrustScale = state.isAirborne ? 0.1 : 1.0;
    vFwd +=
      effectiveThrottle *
      thrustAccel *
      airThrustScale *
      (minFactor + (1 - minFactor) * headroom) *
      safeDt;
  }

  if (brake > 0.01 && !state.finished && !state.isAirborne) {
    if (vFwd > 0.5) {
      vFwd = Math.max(0, vFwd - brake * 21.0 * safeDt);
    } else {
      vFwd = Math.max(-6.8, vFwd - brake * 8.5 * safeDt);
    }
  }

  // 水面／空中ドラッグ（空中では抵抗を減らし勢いよく放物線飛行）
  const linDrag = state.isAirborne ? 0.045 : effectiveThrottle > 0.05 ? 0.14 : 0.56;
  const quadDrag = state.isAirborne ? 0.0012 : 0.0075;
  const dragDecel = (linDrag * vFwd + quadDrag * vFwd * Math.abs(vFwd)) * safeDt;
  vFwd -= dragDecel;
  if (!state.isAirborne && vFwd > maxFwdSpeed * 1.06) {
    vFwd += (maxFwdSpeed - vFwd) * Math.min(1, safeDt * 3.5);
  }

  // ドリフト時は横グリップを緩め、空中はほぼ慣性維持、ランプ上は安定直進
  const latGrip = state.isAirborne
    ? 0.35
    : state.isOnRamp
      ? 6.2
      : 4.2 - state.driftIntensity * 2.55;
  if (state.isDrifting) {
    vLat += steer * Math.max(0, vFwd) * 0.16 * state.driftIntensity * safeDt;
  }
  vLat *= Math.exp(-latGrip * safeDt);

  // 更新後の船体向きからワールド速度を再合成
  const newFwdX = Math.sin(state.yaw);
  const newFwdZ = Math.cos(state.yaw);
  const newLeftX = Math.cos(state.yaw);
  const newLeftZ = -Math.sin(state.yaw);

  state.vx = newFwdX * vFwd + newLeftX * vLat;
  state.vz = newFwdZ * vFwd + newLeftZ * vLat;

  state.x += state.vx * safeDt;
  state.z += state.vz * safeDt;

  // 5.5) 海上フローティングジャンプ台：進入・スロープ上昇・離陸・側面/背面安全押し戻し
  const activeRamps = getActiveWatercraftJumpRamps(state.mode);
  let activeRampPitchTarget = 0;
  let onRampMatched = false;

  for (let i = 0; i < activeRamps.length; i += 1) {
    const ramp = activeRamps[i];
    if (state.isAirborne && state.jumpY > ramp.height + 0.4) {
      continue;
    }
    const rfx = Math.sin(ramp.yaw);
    const rfz = Math.cos(ramp.yaw);
    const rlx = Math.cos(ramp.yaw);
    const rlz = -Math.sin(ramp.yaw);
    const dx = state.x - ramp.x;
    const dz = state.z - ramp.z;
    const localX = dx * rlx + dz * rlz;
    const localZ = dx * rfx + dz * rfz;
    const halfW = ramp.width * 0.5;
    const halfL = ramp.length * 0.5;

    if (state.isOnRamp && state.activeRampId === ramp.id) {
      onRampMatched = true;
      if (localZ >= halfL) {
        // 先端から離陸！進入速度＆ブースト状態に応じた放物線初速を算出
        const vAlong = state.vx * rfx + state.vz * rfz;
        state.isOnRamp = false;
        state.activeRampId = null;
        if (vAlong > 3.0) {
          const minLaunchMs = WATERCRAFT_JUMP_MIN_LAUNCH_SPEED_KMH / 3.6;
          state.isAirborne = true;
          state.jumpY = ramp.height;
          state.airTimeSec = 0;
          state.maxJumpHeight = ramp.height;
          state.passedAerialRingInAir = false;
          if (vAlong < minLaunchMs) {
            state.jumpVy = Math.max(1.8, vAlong * 0.42) * jumpMul;
            state.boostedLaunch = false;
          } else if (state.isBoosting) {
            const boostExcess = Math.min(1, Math.max(0, (vAlong - 24.0) / 9.5));
            state.jumpVy = (8.4 + boostExcess * 1.9) * jumpMul;
            state.boostedLaunch = true;
            state.vx += rfx * 1.2 * jumpMul;
            state.vz += rfz * 1.2 * jumpMul;
          } else {
            const launchNorm = Math.min(
              1,
              Math.max(0, (vAlong - minLaunchMs) / (24.5 - minLaunchMs)),
            );
            state.jumpVy = (4.2 + launchNorm * 3.7) * jumpMul;
            state.boostedLaunch = false;
            state.vx += rfx * 0.6 * jumpMul;
            state.vz += rfz * 0.6 * jumpMul;
          }
          eventsOut.jumpTakeoff = true;
          eventsOut.jumpTakeoffBoosted = state.boostedLaunch;
        } else {
          // ごく低速での先端落下
          state.isAirborne = true;
          state.jumpY = ramp.height;
          state.jumpVy = 0.8;
          state.boostedLaunch = false;
          state.airTimeSec = 0;
          state.maxJumpHeight = ramp.height;
          state.passedAerialRingInAir = false;
        }
      } else if (Math.abs(localX) > halfW + 0.35) {
        // 横方向へ外れた場合は自然落下
        state.isOnRamp = false;
        state.activeRampId = null;
        state.isAirborne = true;
        state.jumpVy = 0;
        state.boostedLaunch = false;
        state.airTimeSec = 0;
        state.maxJumpHeight = state.jumpY;
        state.passedAerialRingInAir = false;
      } else if (localZ < -halfL) {
        // 進入側へ引き返した場合
        state.isOnRamp = false;
        state.activeRampId = null;
        state.jumpY = 0;
        state.jumpVy = 0;
      } else {
        // スロープ傾斜に沿って滑らかに上昇
        const t = Math.max(0, Math.min(1, (localZ + halfL) / ramp.length));
        state.jumpY = Math.max(0, -0.05 + t * (ramp.height + 0.05));
        state.jumpVy = 0;
        activeRampPitchTarget = -Math.atan2(ramp.height + 0.05, ramp.length) - 0.04;
      }
      break;
    }

    if (!state.isAirborne && !state.isOnRamp) {
      const exW = halfW + WATERCRAFT_HULL_RADIUS_M;
      const exL = halfL + WATERCRAFT_HULL_RADIUS_M;
      if (Math.abs(localX) <= exW && Math.abs(localZ) <= exL) {
        const headingDot = newFwdX * rfx + newFwdZ * rfz;
        const speedAlong = state.vx * rfx + state.vz * rfz;
        const isFrontEntry =
          localZ <= -halfL + 2.4 &&
          Math.abs(localX) <= halfW - 0.12 &&
          headingDot > 0.42 &&
          speedAlong > 0.8;
        if (isFrontEntry) {
          state.isOnRamp = true;
          state.activeRampId = ramp.id;
          onRampMatched = true;
          const t = Math.max(0, Math.min(1, (localZ + halfL) / ramp.length));
          state.jumpY = Math.max(0, -0.05 + t * (ramp.height + 0.05));
          state.jumpVy = 0;
          activeRampPitchTarget = -Math.atan2(ramp.height + 0.05, ramp.length) - 0.04;
          break;
        }
        // 側面・背面衝突：乗り上げさせず安全に外側へ押し戻す
        const dLeft = Math.abs(localX - exW);
        const dRight = Math.abs(localX + exW);
        const dRear = Math.abs(localZ - exL);
        let pushLocalX = localX;
        let pushLocalZ = localZ;
        let normalLocalX = 0;
        let normalLocalZ = 0;
        if (dRear <= dLeft && dRear <= dRight) {
          pushLocalZ = exL + 0.06;
          normalLocalZ = 1;
        } else if (dLeft <= dRight) {
          pushLocalX = exW + 0.06;
          normalLocalX = 1;
        } else {
          pushLocalX = -exW - 0.06;
          normalLocalX = -1;
        }
        state.x = ramp.x + rlx * pushLocalX + rfx * pushLocalZ;
        state.z = ramp.z + rlz * pushLocalX + rfz * pushLocalZ;
        const nwx = rlx * normalLocalX + rfx * normalLocalZ;
        const nwz = rlz * normalLocalX + rfz * normalLocalZ;
        state.vx = state.vx * 0.58 + nwx * 3.8;
        state.vz = state.vz * 0.58 + nwz * 3.8;
        state.cameraShakeSec = Math.max(state.cameraShakeSec, 0.16);
        eventsOut.rampSideHit = true;
      }
    }
  }
  if (state.isOnRamp && !onRampMatched) {
    state.isOnRamp = false;
    state.activeRampId = null;
    state.jumpY = 0;
    state.jumpVy = 0;
  }

  // 5.6) 滞空放物線積分＆着水スプリング＆エアタイムボーナス判定
  if (state.isAirborne) {
    const gravity = state.boostedLaunch
      ? WATERCRAFT_JUMP_BOOST_GRAVITY
      : WATERCRAFT_JUMP_GRAVITY;
    state.airTimeSec += safeDt;
    state.jumpVy -= gravity * safeDt;
    state.jumpY += state.jumpVy * safeDt;
    if (state.jumpY > state.maxJumpHeight) {
      state.maxJumpHeight = state.jumpY;
    }
    if (state.jumpY <= 0) {
      const impactVy = Math.abs(state.jumpVy);
      const finalAirTime = state.airTimeSec;
      const passedAerial = state.passedAerialRingInAir;
      const impactIntensity = Math.max(
        0.65,
        Math.min(2.0, 0.55 + impactVy / 9.5 + (passedAerial ? 0.35 : 0)),
      );
      state.landingDipVel = -Math.min(4.6, 1.4 + impactVy * 0.24);
      // 着水時は気持ちよく加速を続けられるよう速度を 96% 維持
      state.vx *= 0.96;
      state.vz *= 0.96;
      state.cameraShakeSec = Math.max(
        state.cameraShakeSec,
        Math.min(0.42, 0.14 + impactIntensity * 0.14),
      );

      const bonus = evaluateWatercraftAirBonus(finalAirTime, passedAerial);
      if (bonus.tier !== 'none') {
        state.boostGauge = Math.min(100, state.boostGauge + bonus.boostGain);
        state.lastAirBonusTier = bonus.tier;
        state.lastAirBonusLabel = bonus.label;
        state.lastAirBonusBoostGain = bonus.boostGain;
        state.lastAirBonusAirTimeSec = finalAirTime;
        state.airBonusPopupTimerSec = 2.2;
        eventsOut.airBonusTier = bonus.tier;
        eventsOut.airBonusLabel = bonus.label;
        eventsOut.airBonusBoostGain = bonus.boostGain;
      }

      eventsOut.jumpLanded = true;
      eventsOut.jumpLandImpactIntensity = impactIntensity;
      state.jumpY = 0;
      state.jumpVy = 0;
      state.isAirborne = false;
      state.boostedLaunch = false;
      state.airTimeSec = 0;
      state.maxJumpHeight = 0;
      state.passedAerialRingInAir = false;
    }
  }

  // 着水スプリング沈み込み減衰更新
  if (Math.abs(state.landingDip) > 1e-4 || Math.abs(state.landingDipVel) > 1e-4) {
    const springAccel = -58.0 * state.landingDip - 9.5 * state.landingDipVel;
    state.landingDipVel += springAccel * safeDt;
    state.landingDip = Math.max(
      -0.62,
      Math.min(0.24, state.landingDip + state.landingDipVel * safeDt),
    );
    if (Math.abs(state.landingDip) < 0.002 && Math.abs(state.landingDipVel) < 0.01) {
      state.landingDip = 0;
      state.landingDipVel = 0;
    }
  }

  // 6) 境界衝突＆押し戻し（浅瀬/海岸線・桟橋/ドック・海賊船・外周ブイ境界）
  const shoreSigned = getIslandShoreSignedDist(state.x, state.z);
  if (shoreSigned < WATERCRAFT_MIN_SHORE_SIGNED_DIST_M) {
    const r = Math.hypot(state.x, state.z);
    const nx = r > 1e-4 ? state.x / r : 0;
    const nz = r > 1e-4 ? state.z / r : 1;
    const push = WATERCRAFT_MIN_SHORE_SIGNED_DIST_M - shoreSigned + 0.08;
    state.x += nx * push;
    state.z += nz * push;
    const vn = state.vx * nx + state.vz * nz;
    if (vn < 0) {
      state.vx -= nx * vn * 1.45;
      state.vz -= nz * vn * 1.45;
    }
    state.vx *= 0.72;
    state.vz *= 0.72;
    eventsOut.boundaryHit = true;
  }

  if (
    pushOutOfAabb(
      state,
      WATERCRAFT_PIER_DOCK_OBSTACLE.minX,
      WATERCRAFT_PIER_DOCK_OBSTACLE.maxX,
      WATERCRAFT_PIER_DOCK_OBSTACLE.minZ,
      WATERCRAFT_PIER_DOCK_OBSTACLE.maxZ,
      WATERCRAFT_HULL_RADIUS_M,
    )
  ) {
    eventsOut.boundaryHit = true;
  }

  if (
    pushOutOfAabb(
      state,
      WATERCRAFT_SHIP_OBSTACLE.minX,
      WATERCRAFT_SHIP_OBSTACLE.maxX,
      WATERCRAFT_SHIP_OBSTACLE.minZ,
      WATERCRAFT_SHIP_OBSTACLE.maxZ,
      WATERCRAFT_HULL_RADIUS_M,
    )
  ) {
    eventsOut.boundaryHit = true;
  }

  const distFromOrigin = Math.hypot(state.x, state.z);
  if (distFromOrigin > WATERCRAFT_OUTER_BOUNDARY_RADIUS_M) {
    const scale = WATERCRAFT_OUTER_BOUNDARY_RADIUS_M / distFromOrigin;
    const nx = -state.x / distFromOrigin;
    const nz = -state.z / distFromOrigin;
    state.x *= scale;
    state.z *= scale;
    const vn = state.vx * nx + state.vz * nz;
    if (vn < 0) {
      state.vx -= nx * vn * 1.4;
      state.vz -= nz * vn * 1.4;
    }
    state.vx *= 0.78;
    state.vz *= 0.78;
    eventsOut.outerBoundaryHit = true;
  }

  // 7) むずかしいコース障害ブイ衝突（大減速＆弾き＆コンボリセット、十分高空なら飛び越え可）
  if (course.obstacleBuoys.length > 0 && !state.finished && state.jumpY < 2.2) {
    for (let i = 0; i < course.obstacleBuoys.length; i += 1) {
      const b = course.obstacleBuoys[i];
      const dx = state.x - b.x;
      const dz = state.z - b.z;
      const dist = Math.hypot(dx, dz);
      const minDist = b.radius + WATERCRAFT_HULL_RADIUS_M;
      if (dist < minDist) {
        const nx = dist > 1e-4 ? dx / dist : newFwdX;
        const nz = dist > 1e-4 ? dz / dist : newFwdZ;
        const pen = minDist - dist + 0.12;
        state.x += nx * pen;
        state.z += nz * pen;
        if (state.buoyHitCooldownSec <= 0) {
          state.vx = state.vx * 0.38 + nx * 6.5;
          state.vz = state.vz * 0.38 + nz * 6.5;
          state.combo = 0;
          state.buoyHitCooldownSec = WATERCRAFT_BUOY_HIT_COOLDOWN_SEC;
          state.cameraShakeSec = Math.max(state.cameraShakeSec, 0.35);
          eventsOut.buoyHit = true;
        }
      }
    }
  }

  // 8) ホオジロザメ 3段階脅威（jumpY > 1.8m の大ジャンプ中は直撃・滞在攻撃を完全回避して飛び越え可能！）
  if (sharkPos && !state.finished && state.sharkGraceSec <= 0) {
    const sdx = state.x - sharkPos.x;
    const sdz = state.z - sharkPos.z;
    const sDist = Math.hypot(sdx, sdz);
    const totalSpeedKmhNow = Math.hypot(state.vx, state.vz) * 3.6;
    const leapingOverShark = state.jumpY > WATERCRAFT_SHARK_LEAP_SAFE_HEIGHT_M;
    state.sharkDistanceMeters = sDist;

    if (leapingOverShark) {
      state.sharkAttackGauge = Math.max(0, state.sharkAttackGauge - safeDt * 0.85);
      if (sDist <= WATERCRAFT_SHARK_WARN_DIST_M) {
        state.sharkThreatStage = 'warn';
        const warnNorm = Math.max(
          0,
          (WATERCRAFT_SHARK_WARN_DIST_M - sDist) /
            (WATERCRAFT_SHARK_WARN_DIST_M - WATERCRAFT_SHARK_DANGER_DIST_M),
        );
        state.sharkWarningLevel = Math.max(0.08, Math.min(0.45, warnNorm * 0.45));
      } else {
        state.sharkThreatStage = 'none';
        state.sharkWarningLevel = 0;
      }
    } else if (sDist <= WATERCRAFT_SHARK_DIRECT_HIT_DIST_M) {
      state.sharkThreatStage = 'attack';
      state.sharkWarningLevel = 1;
      state.sharkAttackGauge = 1;
      state.sharkAttackPhase = 'breaching';
      state.sharkAttackReason = 'direct_hit';
      state.sharkAttackTimerSec = 0;
      state.sharkDangerEntered = false;
      state.combo = 0;
      state.isBoosting = false;
      resetWatercraftJumpState(state);
      state.cameraShakeSec = Math.max(state.cameraShakeSec, 0.85);
      eventsOut.sharkHit = true;
      eventsOut.sharkBreachStarted = true;
      eventsOut.sharkBreachReason = 'direct_hit';
    } else if (sDist <= WATERCRAFT_SHARK_DANGER_DIST_M) {
      state.sharkThreatStage = 'danger';
      state.sharkDangerEntered = true;
      const dangerNorm =
        1 -
        (sDist - WATERCRAFT_SHARK_DIRECT_HIT_DIST_M) /
          (WATERCRAFT_SHARK_DANGER_DIST_M - WATERCRAFT_SHARK_DIRECT_HIT_DIST_M);
      state.sharkWarningLevel = Math.max(0.55, Math.min(1, 0.55 + 0.45 * dangerNorm));

      if (totalSpeedKmhNow < WATERCRAFT_SHARK_ESCAPE_SPEED_KMH && !state.isBoosting) {
        state.sharkAttackGauge = Math.min(
          1,
          state.sharkAttackGauge + safeDt / WATERCRAFT_SHARK_DWELL_TRIGGER_SEC,
        );
        if (state.sharkAttackGauge >= 1) {
          state.sharkThreatStage = 'attack';
          state.sharkWarningLevel = 1;
          state.sharkAttackPhase = 'breaching';
          state.sharkAttackReason = 'lingered';
          state.sharkAttackTimerSec = 0;
          state.sharkDangerEntered = false;
          state.combo = 0;
          state.isBoosting = false;
          resetWatercraftJumpState(state);
          state.cameraShakeSec = Math.max(state.cameraShakeSec, 0.85);
          eventsOut.sharkHit = true;
          eventsOut.sharkBreachStarted = true;
          eventsOut.sharkBreachReason = 'lingered';
        }
      } else {
        state.sharkAttackGauge = Math.max(0, state.sharkAttackGauge - safeDt * 0.45);
      }
    } else if (sDist <= WATERCRAFT_SHARK_WARN_DIST_M) {
      state.sharkThreatStage = 'warn';
      const warnNorm =
        (WATERCRAFT_SHARK_WARN_DIST_M - sDist) /
        (WATERCRAFT_SHARK_WARN_DIST_M - WATERCRAFT_SHARK_DANGER_DIST_M);
      state.sharkWarningLevel = Math.max(0.08, Math.min(0.55, warnNorm * 0.55));
      state.sharkAttackGauge = Math.max(0, state.sharkAttackGauge - safeDt * 0.65);

      if (
        state.sharkDangerEntered &&
        sDist >= WATERCRAFT_SHARK_ESCAPE_SAFE_DIST_M &&
        (totalSpeedKmhNow >= WATERCRAFT_SHARK_ESCAPE_SPEED_KMH || state.isBoosting)
      ) {
        state.sharkDangerEntered = false;
        if (state.sharkEscapeCooldownSec <= 0) {
          state.sharkEscapeCooldownSec = WATERCRAFT_SHARK_ESCAPE_COOLDOWN_SEC;
          state.boostGauge = Math.min(
            100,
            state.boostGauge + WATERCRAFT_SHARK_ESCAPE_BOOST_REWARD,
          );
          eventsOut.sharkEscaped = true;
        }
      }
    } else {
      if (state.sharkDangerEntered && sDist >= WATERCRAFT_SHARK_ESCAPE_SAFE_DIST_M) {
        state.sharkDangerEntered = false;
        if (state.sharkEscapeCooldownSec <= 0) {
          state.sharkEscapeCooldownSec = WATERCRAFT_SHARK_ESCAPE_COOLDOWN_SEC;
          state.boostGauge = Math.min(
            100,
            state.boostGauge + WATERCRAFT_SHARK_ESCAPE_BOOST_REWARD,
          );
          eventsOut.sharkEscaped = true;
        }
      }
      state.sharkThreatStage = 'none';
      state.sharkWarningLevel = 0;
      state.sharkAttackGauge = Math.max(0, state.sharkAttackGauge - safeDt * 0.9);
    }
  } else {
    state.sharkThreatStage = 'none';
    state.sharkWarningLevel = 0;
    state.sharkAttackGauge = 0;
    state.sharkDangerEntered = false;
    state.sharkDistanceMeters = 999;
  }

  // 9) 波高サンプリング＆船体バンク（ロール）＆加速/ランプ/空中ピッチ
  const waveCenter = sampleIslandOceanWaveOffset(state.x, state.z, oceanTimeSec);
  const waveBow = sampleIslandOceanWaveOffset(
    state.x + newFwdX * 1.55,
    state.z + newFwdZ * 1.55,
    oceanTimeSec,
  );
  const waveStern = sampleIslandOceanWaveOffset(
    state.x - newFwdX * 1.55,
    state.z - newFwdZ * 1.55,
    oceanTimeSec,
  );
  const waveSlopePitch = Math.atan2(waveStern - waveBow, 3.1) * 0.85;

  const currentFwd = state.vx * newFwdX + state.vz * newFwdZ;
  const totalSpeed = Math.hypot(state.vx, state.vz);
  state.forwardSpeed = currentFwd;
  state.speedKmh = Math.round(totalSpeed * 3.6);

  // 速度が上がるとプレーニングして船体がわずかに浮き上がり、ジャンプ高度と着水沈み込みを合成
  const planingLift = Math.min(0.14, Math.max(0, currentFwd) * 0.005);
  state.y =
    ISLAND_WATER_Y +
    waveCenter -
    0.14 +
    planingLift +
    state.jumpY +
    state.landingDip;

  let targetPitch: number;
  if (state.isOnRamp) {
    targetPitch = activeRampPitchTarget;
  } else if (state.isAirborne) {
    // 離陸上向き → 頂点水平 → 降下わずかに前下がり
    targetPitch = Math.max(-0.36, Math.min(0.24, -state.jumpVy * 0.034));
  } else {
    const accelBowLift =
      -(effectiveThrottle * 0.095 + (state.isBoosting ? 0.075 : 0)) *
      Math.min(1, Math.max(0.2, Math.abs(currentFwd) / 14.0));
    const brakeNoseDip = brake * 0.055 * Math.min(1, Math.max(0, currentFwd) / 12.0);
    targetPitch = Math.max(
      -0.24,
      Math.min(0.18, waveSlopePitch + accelBowLift + brakeNoseDip + state.landingDip * 0.22),
    );
  }
  state.pitchRad += (targetPitch - state.pitchRad) * Math.min(1, safeDt * 8.5);

  // 右旋回 (steer > 0) で右傾き (rollRad > 0)、空中は控えめな姿勢ロール
  const bankScale = Math.min(1, totalSpeed / 11.0);
  const targetRoll = state.isAirborne
    ? steer * 0.24
    : state.isOnRamp
      ? steer * 0.08
      : steer * (0.28 + state.driftIntensity * 0.18) * bankScale;
  state.rollRad += (targetRoll - state.rollRad) * Math.min(1, safeDt * 8.5);

  // 10) ドック帰還近接判定
  const dockDist = Math.hypot(
    state.x - ISLAND_WATERCRAFT_DOCK_SPEC.mooredX,
    state.z - ISLAND_WATERCRAFT_DOCK_SPEC.mooredZ,
  );
  state.nearDockReturn = dockDist <= ISLAND_WATERCRAFT_DOCK_SPEC.dockReturnRange;

  // 11) 海上リングチャレンジ進行＆リング通過判定（空中リングは高度条件あり）
  if (course.isChallenge && !state.finished) {
    state.elapsedMs += safeDt * 1000;
    const targetRing = course.rings[state.currentRingIndex];
    if (targetRing) {
      const rDist = Math.hypot(state.x - targetRing.x, state.z - targetRing.z);
      const passed = targetRing.isAerial
        ? rDist <= targetRing.radius + 1.2 &&
          state.jumpY >= 1.35 &&
          Math.abs(state.jumpY + 0.55 - targetRing.heightAboveWater) <= 3.15
        : rDist <= targetRing.radius + 0.85;
      if (passed) {
        state.currentRingIndex += 1;
        state.combo += 1;
        if (state.combo > state.maxCombo) {
          state.maxCombo = state.combo;
        }
        // リング通過でターボブースト +22% 即時回復！
        state.boostGauge = Math.min(100, state.boostGauge + 22.0);
        eventsOut.ringPassed = true;
        eventsOut.ringCombo = state.combo;
        if (targetRing.isAerial) {
          state.passedAerialRingInAir = true;
          eventsOut.aerialRingPassed = true;
        }

        if (state.currentRingIndex >= course.rings.length) {
          state.finished = true;
          state.isBoosting = false;
          eventsOut.courseFinished = true;
        }
      }
    }
  }

  return eventsOut;
}
