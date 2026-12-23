/**
 * PHASE 6-ISLAND2b: しおかぜじま「本格うみづりシステム」の純粋 TypeScript リーフモジュール。
 * - Three.js・DOM・他モジュールに一切依存しない（循環参照・TDZ 完全ゼロ、Node --experimental-strip-types 単体テスト直接実行可）。
 * - 竿レンタル＆購入・エサ/ルアー戦略・3スポット＆ナブラ・魚14種＋珍品5種・5フェーズ本格ファイト・
 *   クーラーボックス・つりぐや買取・竹芝水族館納品（初回+30%ボーナス二重防止）・うみべBBQ料理＆バフ・
 *   後方互換セーブ正規化を単一ソースで管理する。
 */

export const ISLAND_PIER_DECK_Y = 0.55;
export const ISLAND_SEA_LEVEL_Y = -1.25;
export const COOLER_MAX_CAPACITY = 20;
export const FISH_SPECIES_COUNT = 14;
export const ODDITY_SPECIES_COUNT = 5;
export const TOTAL_CATCH_SPECIES_COUNT = FISH_SPECIES_COUNT + ODDITY_SPECIES_COUNT;
export const RENTAL_ROD_FEE_YEN = 150;
export const FREE_TRIAL_ISOMI_GRANT = 3;
export const AQUARIUM_FIRST_BONUS_RATE = 0.3;
export const NABURA_ACTIVE_DURATION_SEC = 26.0;
export const NABURA_COOLDOWN_DURATION_SEC = 10.0;
export const NABURA_HIT_RADIUS_M = 4.8;
/** PHASE 6-ISLAND3b: 第3幕『黒潮号の封印ボトル』専用ID（図鑑19種・クーラー枠とは独立） */
export const KUROSHIO_SEALED_BOTTLE_ID = 'kuroshio_sealed_bottle' as const;

export type FishingSpotId = 'pier' | 'beach' | 'cove_rock';
export type FishingRodId =
  | 'trial_bamboo'
  | 'rental_family'
  | 'basic_spinning'
  | 'carbon_surf'
  | 'master_gold';
export type FishingRodTheme = 'bamboo' | 'rental' | 'basic' | 'carbon' | 'master';
export type FishingBaitId = 'isomi' | 'okiami' | 'metal_jig';
export type FishingTimeOfDay = 'morning' | 'day' | 'sunset' | 'night';
export type FishingWeather = 'sunny' | 'cloudy' | 'drizzle' | 'rain' | 'fog';
export type FishingModalTab = 'none' | 'shop' | 'sell' | 'bbq' | 'dex';
export type FishingNearbyKind = 'none' | 'shop' | 'bbq' | 'spot';

export type FishingPhase =
  | 'aim'
  | 'casting'
  | 'waiting'
  | 'nibble'
  | 'bite'
  | 'fighting'
  | 'caught_reveal'
  | 'escaped'
  | 'line_snapped';

export type FishingFailReason =
  | 'none'
  | 'early_hook'
  | 'missed_bite'
  | 'slack_escape'
  | 'line_snap'
  | 'max_distance';

export type FishBodyProfile =
  | 'small_oval'
  | 'streamlined'
  | 'flat_deep'
  | 'rockfish'
  | 'squid'
  | 'flatfish'
  | 'ribbon'
  | 'torpedo'
  | 'giant_boss';

export type FishPatternKind =
  | 'silver_stripe'
  | 'mackerel_wave'
  | 'sand_plain'
  | 'mottled_red'
  | 'dark_bars'
  | 'squid_speck'
  | 'tai_spots'
  | 'flat_camo'
  | 'mirror_silver'
  | 'bold_stripes'
  | 'amber_band'
  | 'neon_dorsal'
  | 'grouper_bands'
  | 'tuna_metallic'
  | 'oddity';

export type FishingFoodBuffKind = 'dash_speed' | 'sea_power' | 'fishing_luck';

export interface FishingFoodBuffState {
  kind: FishingFoodBuffKind;
  label: string;
  dashSpeedMultiplier: number;
  watercraftBoostRegenMultiplier: number;
  luckBonusActive: boolean;
  remainingSec: number;
  durationSec: number;
}

export interface FishingSpotDef {
  readonly id: FishingSpotId;
  readonly name: string;
  readonly hiraganaLabel: string;
  readonly difficultyLabel: string;
  readonly description: string;
  readonly standX: number;
  readonly standZ: number;
  readonly facingYaw: number;
  readonly poleX: number;
  readonly poleZ: number;
  readonly interactRange: number;
  readonly minCastM: number;
  readonly naburaDistM: number;
  readonly naburaSpreadLateralM: number;
}

export interface FishingRodDef {
  readonly id: FishingRodId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly priceYen: number;
  readonly isPermanent: boolean;
  readonly maxCastM: number;
  readonly lineStrength: number;
  readonly bigFishBonus: number;
  readonly hitWindowMul: number;
  readonly reelPower: number;
  readonly theme: FishingRodTheme;
}

export interface FishingBaitDef {
  readonly id: FishingBaitId;
  readonly name: string;
  readonly description: string;
  readonly priceYen: number;
  readonly bundleCount: number;
  readonly isLure: boolean;
  readonly biteSpeedMul: number;
  readonly bigFishBonus: number;
  readonly naburaBonus: number;
  readonly castBonusM: number;
}

export interface CatchableSpeciesDef {
  readonly id: string;
  readonly kind: 'fish' | 'oddity';
  readonly name: string;
  readonly hiragana: string;
  readonly icon: string;
  readonly rarity: 1 | 2 | 3 | 4 | 5;
  readonly bodyProfile: FishBodyProfile;
  readonly minCm: number;
  readonly maxCm: number;
  readonly stdCm: number;
  readonly baseWeightKg: number;
  readonly basePriceYen: number;
  readonly baseWeight: number;
  readonly spots: readonly FishingSpotId[];
  readonly preferredTimes: readonly FishingTimeOfDay[];
  readonly nightOnly?: boolean;
  readonly rainBoost: number;
  readonly naburaBoost: number;
  readonly jigBoost: number;
  readonly fightStrength: number;
  readonly thrashFreq: number;
  readonly primaryColor: string;
  readonly bellyColor: string;
  readonly accentColor: string;
  readonly pattern: FishPatternKind;
  readonly trivia: string;
  readonly spotHint: string;
}

export interface IslandFishingCoolerItem {
  uid: string;
  speciesId: string;
  sizeCm: number;
  weightKg: number;
  sellPriceYen: number;
  caughtAtSpot: FishingSpotId;
}

export interface IslandFishingDexEntry {
  count: number;
  maxCm: number;
}

export interface IslandAquariumDonationEntry {
  maxCm: number;
  count: number;
  bonusClaimed: boolean;
}

export interface IslandFishingSaveRecord {
  ownedRodIds: FishingRodId[];
  equippedRodId: FishingRodId | null;
  baits: Record<FishingBaitId, number>;
  equippedBaitId: FishingBaitId;
  cooler: IslandFishingCoolerItem[];
  dex: Record<string, IslandFishingDexEntry>;
  aquariumDonated: Record<string, IslandAquariumDonationEntry>;
  totalCaughtCount: number;
  totalAquariumDonatedCount: number;
}

export interface FishingCatchResult {
  readonly speciesId: string;
  readonly kind: 'fish' | 'oddity';
  readonly name: string;
  readonly hiragana: string;
  readonly icon: string;
  readonly rarity: 1 | 2 | 3 | 4 | 5;
  readonly sizeCm: number;
  readonly weightKg: number;
  readonly sellPriceYen: number;
  readonly isBigSize: boolean;
  readonly naburaDirectHit: boolean;
  readonly caughtAtSpot: FishingSpotId;
  readonly trivia: string;
  readonly isKuroshioSealedBottle?: boolean;
}

export type FishingSizeRank = 'S' | 'M' | 'L' | 'BIG' | 'KING';

export interface CatchNoveltyInfo {
  readonly isNewSpecies: boolean;
  readonly isNewRecord: boolean;
  readonly previousMaxCm: number | null;
  readonly bestMaxCm: number;
  readonly recordDeltaCm: number;
  readonly remainingToRecordCm: number;
  readonly sizeRank: FishingSizeRank;
}

export interface FishingCatchRevealInfo extends FishingCatchResult, CatchNoveltyInfo {
  readonly savedInCooler: boolean;
  readonly coolerFull: boolean;
}

export interface BigCatchRankingEntry {
  readonly rank: 1 | 2 | 3;
  readonly speciesId: string;
  readonly name: string;
  readonly hiragana: string;
  readonly icon: string;
  readonly rarity: 1 | 2 | 3 | 4 | 5;
  readonly maxCm: number;
  readonly count: number;
  readonly sizeRank: FishingSizeRank;
}

export interface NaburaState {
  active: boolean;
  spotId: FishingSpotId;
  timerSec: number;
  worldX: number;
  worldZ: number;
  lateralOffsetM: number;
  distM: number;
  radiusM: number;
  phaseSec: number;
}

export interface FishingSimState {
  active: boolean;
  spotId: FishingSpotId;
  rodId: FishingRodId;
  baitId: FishingBaitId;
  phase: FishingPhase;
  phaseTimerSec: number;
  aimYawOffset: number;
  castPower01: number;
  castPowerDir: 1 | -1;
  isChargingCast: boolean;
  castStartX: number;
  castStartZ: number;
  castTargetX: number;
  castTargetZ: number;
  castDistM: number;
  bobberX: number;
  bobberY: number;
  bobberZ: number;
  naburaDirectHit: boolean;
  isKuroshioBottleHooked: boolean;
  nibblesRemaining: number;
  waitUntilNextEventSec: number;
  biteWindowSec: number;
  biteRemainingSec: number;
  pendingCatch: FishingCatchResult | null;
  revealInfo: FishingCatchRevealInfo | null;
  fishDistanceM: number;
  fishMaxDistanceM: number;
  fishLateralOffsetM: number;
  fishStamina: number;
  lineTension: number;
  isThrashing: boolean;
  thrashTimerSec: number;
  slackTimerSec: number;
  sharkPassRolled: boolean;
  sharkThrillActive: boolean;
  sharkThrillTimerSec: number;
  reelSpinAngle: number;
  failReason: FishingFailReason;
  metalJigLost: boolean;
}

export interface FishingStepInput {
  aimDir: -1 | 0 | 1;
  actionHeld: boolean;
  actionPressed: boolean;
  actionReleased: boolean;
}

export interface FishingStepContext {
  timeOfDay: FishingTimeOfDay;
  weather: FishingWeather;
  nabura: NaburaState;
  luckBuffActive: boolean;
  kuroshioAct3Ready?: boolean;
  compassRareBonus?: number;
  getOceanWaveOffset: (x: number, z: number) => number;
}

export interface FishingStepEvents {
  castStartedNow: boolean;
  castSplashNow: boolean;
  naburaHitNow: boolean;
  nibbleNow: boolean;
  biteStartedNow: boolean;
  hookSuccessNow: boolean;
  thrashStartedNow: boolean;
  reelTickNow: boolean;
  dragWarnNow: boolean;
  sharkPassTriggeredNow: boolean;
  caughtNow: boolean;
  escapedNow: boolean;
  lineSnappedNow: boolean;
}

/** 桟橋陸側・しおかぜ つりぐや（案内所・水上バイク・小道・宝と非干渉確認済み） */
export const ISLAND_FISHING_SHOP_SPEC = {
  x: -31.2,
  z: 24.6,
  yaw: 0.0,
  interactX: -31.2,
  interactZ: 26.2,
  interactRange: 4.4,
  npcX: -28.35,
  npcZ: 25.45,
  npcYaw: -0.22,
} as const;

/** 桟橋陸側西寄り・うみべBBQキッチン（釣り具店と連携して釣った魚をすぐ調理可能） */
export const ISLAND_BBQ_GRILL_SPEC = {
  x: -37.2,
  z: 23.8,
  yaw: 0.25,
  tableX: -36.4,
  tableZ: 21.4,
  tableYaw: 0.25,
  interactX: -36.4,
  interactZ: 25.0,
  interactRange: 4.2,
} as const;

/** しおかぜじま 3つの釣りスポット（全地点 乾いた足場＆沖合水深クリアランス検証済み） */
export const ISLAND_FISHING_SPOTS: readonly FishingSpotDef[] = [
  {
    id: 'pier',
    name: '木造桟橋',
    hiraganaLabel: 'もくぞう さんばし',
    difficultyLabel: '★ にゅうもん〜ちゅうきゅう',
    description: 'アジ・サバ・キス・カサゴ・クロダイ。よるは タチウオ や アオリイカ も！',
    standX: -38.6,
    standZ: 46.5,
    facingYaw: -Math.PI * 0.5,
    poleX: -39.1,
    poleZ: 44.2,
    interactRange: 4.2,
    minCastM: 7.0,
    naburaDistM: 18.0,
    naburaSpreadLateralM: 5.0,
  },
  {
    id: 'beach',
    name: '白砂ビーチ',
    hiraganaLabel: 'しらさな ビーチ',
    difficultyLabel: '★★ えんとう サーフ',
    description: 'シロギス・ヒラメ・マダイ・スズキ（ブリ）・ナブラねらいの シイラ も！',
    standX: 6.4,
    standZ: 39.8,
    facingYaw: 0.0,
    poleX: 4.4,
    poleZ: 39.2,
    interactRange: 4.4,
    minCastM: 8.0,
    naburaDistM: 20.0,
    naburaSpreadLateralM: 6.0,
  },
  {
    id: 'cove_rock',
    name: '海賊の入り江 岩場',
    hiraganaLabel: 'かいぞくの いりえ いわば',
    difficultyLabel: '★★★ じょうきゅう・おおもの',
    description: 'イシダイ・ブリ・クエ・そして でんせつの クロマグロ が まってるぞ！',
    standX: 48.2,
    standZ: 16.2,
    facingYaw: 1.28,
    poleX: 47.2,
    poleZ: 18.2,
    interactRange: 4.5,
    minCastM: 8.0,
    naburaDistM: 21.0,
    naburaSpreadLateralM: 5.5,
  },
];

/** 釣り竿 5定義（無料救済たけざお＋レンタル1種＋購入マイ竿3種） */
export const FISHING_RODS: readonly FishingRodDef[] = [
  {
    id: 'trial_bamboo',
    name: 'おためし たけざお',
    shortName: 'たけざお',
    description: 'おかねが たりない とき の むりょう レンタル。まずは つりを たのしもう！',
    priceYen: 0,
    isPermanent: false,
    maxCastM: 13.0,
    lineStrength: 0.8,
    bigFishBonus: 0.0,
    hitWindowMul: 0.95,
    reelPower: 0.9,
    theme: 'bamboo',
  },
  {
    id: 'rental_family',
    name: 'レンタル・ファミリーロッド',
    shortName: 'レンタルざお',
    description: 'つかいやすく はじめの いっぽ に ぴったり（1かい きょうきゅう・¥150）',
    priceYen: RENTAL_ROD_FEE_YEN,
    isPermanent: false,
    maxCastM: 16.0,
    lineStrength: 0.95,
    bigFishBonus: 0.06,
    hitWindowMul: 1.0,
    reelPower: 1.0,
    theme: 'rental',
  },
  {
    id: 'basic_spinning',
    name: 'ベーシック・スピニングざお',
    shortName: 'ベーシックざお',
    description: 'とびきょり アップ！ ちゅうがた の さかな まで あんてい して たたかえる',
    priceYen: 1200,
    isPermanent: true,
    maxCastM: 21.0,
    lineStrength: 1.28,
    bigFishBonus: 0.18,
    hitWindowMul: 1.12,
    reelPower: 1.18,
    theme: 'basic',
  },
  {
    id: 'carbon_surf',
    name: 'カーボン・サーフプロざお',
    shortName: 'カーボンざお',
    description: 'とおく まで とぶ ほんかく カーボン。おおもの や いわば の ファイト に つよい！',
    priceYen: 3500,
    isPermanent: true,
    maxCastM: 27.0,
    lineStrength: 1.68,
    bigFishBonus: 0.36,
    hitWindowMul: 1.25,
    reelPower: 1.38,
    theme: 'carbon',
  },
  {
    id: 'master_gold',
    name: 'しおかぜマスター・きんロッド',
    shortName: 'きんロッド',
    description: 'さいこう の とびきょり・つよさ！ でんせつの クロマグロ に いどむ さいしゅう さお！',
    priceYen: 8000,
    isPermanent: true,
    maxCastM: 33.0,
    lineStrength: 2.3,
    bigFishBonus: 0.62,
    hitWindowMul: 1.4,
    reelPower: 1.65,
    theme: 'master',
  },
];

/** エサ・ルアー 3定義 */
export const FISHING_BAITS: readonly FishingBaitDef[] = [
  {
    id: 'isomi',
    name: 'イソメ',
    description: 'こざかな〜ちゅうがた が よく つれる 定番エサ（5こ セット）',
    priceYen: 50,
    bundleCount: 5,
    isLure: false,
    biteSpeedMul: 1.25,
    bigFishBonus: 0.0,
    naburaBonus: 1.0,
    castBonusM: 0.0,
  },
  {
    id: 'okiami',
    name: 'オキアミ とくじょう',
    description: 'ちゅうがた〜おおもの の ヒットりつ アップ！（5こ セット）',
    priceYen: 150,
    bundleCount: 5,
    isLure: false,
    biteSpeedMul: 1.08,
    bigFishBonus: 0.3,
    naburaBonus: 1.15,
    castBonusM: 1.0,
  },
  {
    id: 'metal_jig',
    name: 'メタルジグ・ルアー',
    description: 'えんとう＆ナブラで ブリ・シイラ・マグロ ねらい！（いとぎれ時 のみ ロスト）',
    priceYen: 400,
    bundleCount: 1,
    isLure: true,
    biteSpeedMul: 0.92,
    bigFishBonus: 0.55,
    naburaBonus: 1.75,
    castBonusM: 4.5,
  },
];

/** 魚14種 ＋ 魚以外の変なもの5種（計19種）カタログ */
export const FISHING_SPECIES_CATALOG: readonly CatchableSpeciesDef[] = [
  // ---- ★1 (3魚種) ----
  {
    id: 'maaji',
    kind: 'fish',
    name: 'マアジ',
    hiragana: 'まあじ',
    icon: '🐟',
    rarity: 1,
    bodyProfile: 'streamlined',
    minCm: 14,
    maxCm: 36,
    stdCm: 24,
    baseWeightKg: 0.18,
    basePriceYen: 120,
    baseWeight: 26,
    spots: ['pier', 'beach'],
    preferredTimes: ['morning', 'day', 'sunset'],
    rainBoost: 1.05,
    naburaBoost: 1.25,
    jigBoost: 0.85,
    fightStrength: 0.72,
    thrashFreq: 0.28,
    primaryColor: '#56758f',
    bellyColor: '#e6edf2',
    accentColor: '#d9d073',
    pattern: 'silver_stripe',
    trivia: 'からだ の よこ に「ぜいご」と いう とげ が あるよ。あじフライ が だいにんき！',
    spotHint: 'もくぞう さんばし・しらさな ビーチ（あさ〜ゆうがた）',
  },
  {
    id: 'saba',
    kind: 'fish',
    name: 'サバ',
    hiragana: 'さば',
    icon: '🐟',
    rarity: 1,
    bodyProfile: 'streamlined',
    minCm: 22,
    maxCm: 48,
    stdCm: 33,
    baseWeightKg: 0.42,
    basePriceYen: 150,
    baseWeight: 23,
    spots: ['pier', 'beach', 'cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset'],
    rainBoost: 1.15,
    naburaBoost: 1.55,
    jigBoost: 1.2,
    fightStrength: 0.88,
    thrashFreq: 0.34,
    primaryColor: '#1f5e78',
    bellyColor: '#e8eff2',
    accentColor: '#143347',
    pattern: 'mackerel_wave',
    trivia: 'せなか に かっこいい なみもよう が ある はやおよぎ の さかな だよ！',
    spotHint: 'どの スポット でも ナブラ で よく つれるよ',
  },
  {
    id: 'shirogisu',
    kind: 'fish',
    name: 'シロギス',
    hiragana: 'しろぎす',
    icon: '🐟',
    rarity: 1,
    bodyProfile: 'streamlined',
    minCm: 12,
    maxCm: 29,
    stdCm: 19,
    baseWeightKg: 0.11,
    basePriceYen: 140,
    baseWeight: 22,
    spots: ['pier', 'beach'],
    preferredTimes: ['morning', 'day'],
    rainBoost: 0.9,
    naburaBoost: 0.8,
    jigBoost: 0.45,
    fightStrength: 0.65,
    thrashFreq: 0.25,
    primaryColor: '#c9b79c',
    bellyColor: '#f7f5f0',
    accentColor: '#e6d3b3',
    pattern: 'sand_plain',
    trivia: '「すなはま の じょおう」と よばれる、うつくしい パールいろ の さかな！',
    spotHint: 'しらさな ビーチ の すなはま・さんばし（ひる）',
  },
  // ---- ★2 (3魚種) ----
  {
    id: 'kasago',
    kind: 'fish',
    name: 'カサゴ',
    hiragana: 'かさご',
    icon: '🐠',
    rarity: 2,
    bodyProfile: 'rockfish',
    minCm: 15,
    maxCm: 34,
    stdCm: 23,
    baseWeightKg: 0.32,
    basePriceYen: 260,
    baseWeight: 16,
    spots: ['pier', 'cove_rock'],
    preferredTimes: ['sunset', 'night', 'morning'],
    rainBoost: 1.25,
    naburaBoost: 0.75,
    jigBoost: 0.7,
    fightStrength: 1.05,
    thrashFreq: 0.38,
    primaryColor: '#b34329',
    bellyColor: '#f0b699',
    accentColor: '#5c1f14',
    pattern: 'mottled_red',
    trivia: 'いわ の すきま に かくれる めてる い。からあげ や みそしる が ぜっぴん！',
    spotHint: 'もくぞう さんばし・かいぞくの いりえ いわば（ゆう〜よる）',
  },
  {
    id: 'kurodai',
    kind: 'fish',
    name: 'クロダイ',
    hiragana: 'くろだい',
    icon: '🐟',
    rarity: 2,
    bodyProfile: 'flat_deep',
    minCm: 24,
    maxCm: 54,
    stdCm: 36,
    baseWeightKg: 0.95,
    basePriceYen: 340,
    baseWeight: 14,
    spots: ['pier', 'beach', 'cove_rock'],
    preferredTimes: ['morning', 'sunset', 'night'],
    rainBoost: 1.35,
    naburaBoost: 0.95,
    jigBoost: 0.65,
    fightStrength: 1.25,
    thrashFreq: 0.42,
    primaryColor: '#48525c',
    bellyColor: '#cfd6de',
    accentColor: '#252c33',
    pattern: 'dark_bars',
    trivia: 'とっても あたま が よくて、つりびと の あこがれ「チヌ」とも よばれるよ。',
    spotHint: 'もくぞう さんばし・いりえ いわば（あめ や ゆうがた UP）',
  },
  {
    id: 'aoriika',
    kind: 'fish',
    name: 'アオリイカ',
    hiragana: 'あおりいか',
    icon: '🦑',
    rarity: 2,
    bodyProfile: 'squid',
    minCm: 16,
    maxCm: 44,
    stdCm: 28,
    baseWeightKg: 0.72,
    basePriceYen: 380,
    baseWeight: 13,
    spots: ['pier', 'cove_rock'],
    preferredTimes: ['sunset', 'night'],
    rainBoost: 1.15,
    naburaBoost: 1.0,
    jigBoost: 1.25,
    fightStrength: 1.15,
    thrashFreq: 0.4,
    primaryColor: '#d9c5b2',
    bellyColor: '#faf2eb',
    accentColor: '#7a5248',
    pattern: 'squid_speck',
    trivia: '「イカ の おうさま」と よばれるほど あまくて おいしい！ よる に げんき。',
    spotHint: 'もくぞう さんばし・いりえ いわば（よる 出現UP！）',
  },
  // ---- ★3 (3魚種) ----
  {
    id: 'madai',
    kind: 'fish',
    name: 'マダイ',
    hiragana: 'まだい',
    icon: '🐟',
    rarity: 3,
    bodyProfile: 'flat_deep',
    minCm: 28,
    maxCm: 76,
    stdCm: 45,
    baseWeightKg: 1.85,
    basePriceYen: 620,
    baseWeight: 10,
    spots: ['beach', 'cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset'],
    rainBoost: 1.05,
    naburaBoost: 1.25,
    jigBoost: 1.15,
    fightStrength: 1.55,
    thrashFreq: 0.46,
    primaryColor: '#d96268',
    bellyColor: '#fcebef',
    accentColor: '#6bb8f5',
    pattern: 'tai_spots',
    trivia: 'おいわい に かかせない「さかな の おうさま」！ あおい ほしの ような てん が キレイ。',
    spotHint: 'しらさな ビーチ・かいぞくの いりえ いわば',
  },
  {
    id: 'hirame',
    kind: 'fish',
    name: 'ヒラメ',
    hiragana: 'ひらめ',
    icon: '🐟',
    rarity: 3,
    bodyProfile: 'flatfish',
    minCm: 34,
    maxCm: 88,
    stdCm: 52,
    baseWeightKg: 2.1,
    basePriceYen: 680,
    baseWeight: 9,
    spots: ['beach'],
    preferredTimes: ['morning', 'sunset', 'day'],
    rainBoost: 1.2,
    naburaBoost: 1.25,
    jigBoost: 1.35,
    fightStrength: 1.62,
    thrashFreq: 0.44,
    primaryColor: '#8c6e4e',
    bellyColor: '#f5efe6',
    accentColor: '#4a3826',
    pattern: 'flat_camo',
    trivia: '「ひだり ヒラメ に みぎ カレイ」— すな に もぐって こざかな を ねらうよ！',
    spotHint: 'しらさな ビーチ の えんとう サーフ（あさ・ゆうがた）',
  },
  {
    id: 'tachiuo',
    kind: 'fish',
    name: 'タチウオ',
    hiragana: 'たちうお',
    icon: '🗡️',
    rarity: 3,
    bodyProfile: 'ribbon',
    minCm: 55,
    maxCm: 128,
    stdCm: 86,
    baseWeightKg: 1.2,
    basePriceYen: 650,
    baseWeight: 12,
    spots: ['pier', 'beach', 'cove_rock'],
    preferredTimes: ['sunset', 'night'],
    nightOnly: true,
    rainBoost: 1.15,
    naburaBoost: 1.45,
    jigBoost: 1.65,
    fightStrength: 1.5,
    thrashFreq: 0.48,
    primaryColor: '#d4dce6',
    bellyColor: '#f7fafc',
    accentColor: '#8fa4bf',
    pattern: 'mirror_silver',
    trivia: 'ぴかぴか の ぎんいろ で かたな みたい な さかな！ ゆうがた と よる だけ でてくるよ。',
    spotHint: 'ゆうがた・よる げんてい！（どの スポット でも OK）',
  },
  // ---- ★4 (3魚種) ----
  {
    id: 'ishidai',
    kind: 'fish',
    name: 'イシダイ',
    hiragana: 'いしだい',
    icon: '🐠',
    rarity: 4,
    bodyProfile: 'flat_deep',
    minCm: 30,
    maxCm: 68,
    stdCm: 44,
    baseWeightKg: 2.3,
    basePriceYen: 1050,
    baseWeight: 7.0,
    spots: ['cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset'],
    rainBoost: 1.2,
    naburaBoost: 1.0,
    jigBoost: 0.9,
    fightStrength: 1.98,
    thrashFreq: 0.56,
    primaryColor: '#d6d4cc',
    bellyColor: '#eceae4',
    accentColor: '#1f2428',
    pattern: 'bold_stripes',
    trivia: 'くろ と しろ の しましま で、かたい サザエ も わりくずす パワー の もちぬし！',
    spotHint: 'かいぞくの いりえ いわば（ひる〜ゆうがた）',
  },
  {
    id: 'buri',
    kind: 'fish',
    name: 'ブリ',
    hiragana: 'ぶり',
    icon: '🐟',
    rarity: 4,
    bodyProfile: 'torpedo',
    minCm: 56,
    maxCm: 108,
    stdCm: 76,
    baseWeightKg: 5.4,
    basePriceYen: 1200,
    baseWeight: 6.2,
    spots: ['beach', 'cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset'],
    rainBoost: 1.25,
    naburaBoost: 2.3,
    jigBoost: 2.1,
    fightStrength: 2.25,
    thrashFreq: 0.62,
    primaryColor: '#2c546e',
    bellyColor: '#f2f5f7',
    accentColor: '#d6b647',
    pattern: 'amber_band',
    trivia: 'おおきく なる と なまえ が かわる しゅっせうお！ ナブラ と メタルジグ が だいすき。',
    spotHint: 'しらさな ビーチ・いりえ いわば（ナブラ＆ジグで 大チャンス！）',
  },
  {
    id: 'shiira',
    kind: 'fish',
    name: 'シイラ',
    hiragana: 'しいら',
    icon: '🐬',
    rarity: 4,
    bodyProfile: 'torpedo',
    minCm: 58,
    maxCm: 132,
    stdCm: 88,
    baseWeightKg: 4.8,
    basePriceYen: 1280,
    baseWeight: 5.8,
    spots: ['beach', 'cove_rock'],
    preferredTimes: ['morning', 'day'],
    rainBoost: 0.9,
    naburaBoost: 2.8,
    jigBoost: 2.2,
    fightStrength: 2.35,
    thrashFreq: 0.66,
    primaryColor: '#1f8a96',
    bellyColor: '#e8e074',
    accentColor: '#39d17b',
    pattern: 'neon_dorsal',
    trivia: 'あおい せなか と きいろい おなか が ぴかぴか ひかる！ ナブラ に あつまる ジャンプ じょうず。',
    spotHint: 'しらさな ビーチ・いりえ いわば（ひるの ナブラ が いちばん！）',
  },
  // ---- ★5 (2魚種: 伝説級ボス) ----
  {
    id: 'kue',
    kind: 'fish',
    name: 'クエ',
    hiragana: 'くえ',
    icon: '🐡',
    rarity: 5,
    bodyProfile: 'giant_boss',
    minCm: 62,
    maxCm: 124,
    stdCm: 88,
    baseWeightKg: 11.5,
    basePriceYen: 2600,
    baseWeight: 2.5,
    spots: ['cove_rock'],
    preferredTimes: ['sunset', 'night', 'morning'],
    rainBoost: 1.5,
    naburaBoost: 1.1,
    jigBoost: 1.35,
    fightStrength: 2.75,
    thrashFreq: 0.72,
    primaryColor: '#66533e',
    bellyColor: '#cbbba2',
    accentColor: '#30251a',
    pattern: 'grouper_bands',
    trivia: 'まぼろし の こうきゅうぎょ！ いわば の おく に すむ ずっしり おおきな ボス だぞ。',
    spotHint: 'かいぞくの いりえ いわば（よる・あめ・オキアミ／ジグ）',
  },
  {
    id: 'kuromaguro',
    kind: 'fish',
    name: 'クロマグロ',
    hiragana: 'くろまぐろ',
    icon: '👑',
    rarity: 5,
    bodyProfile: 'giant_boss',
    minCm: 110,
    maxCm: 235,
    stdCm: 162,
    baseWeightKg: 42.0,
    basePriceYen: 4200,
    baseWeight: 1.7,
    spots: ['cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset'],
    rainBoost: 1.25,
    naburaBoost: 3.8,
    jigBoost: 2.8,
    fightStrength: 3.25,
    thrashFreq: 0.82,
    primaryColor: '#1a2f4d',
    bellyColor: '#dce3eb',
    accentColor: '#4895d9',
    pattern: 'tuna_metallic',
    trivia: 'うみ の おうじゃ！ つりあげる のは しおかぜじま さいこう の チャレンジ！',
    spotHint: 'かいぞくの いりえ いわば × ナブラ × メタルジグ！',
  },
  // ---- 魚以外の変なもの (全5種) ----
  {
    id: 'old_boot',
    kind: 'oddity',
    name: 'ふるい ながぐつ',
    hiragana: 'ふるい ながぐつ',
    icon: '🥾',
    rarity: 1,
    bodyProfile: 'small_oval',
    minCm: 24,
    maxCm: 31,
    stdCm: 27,
    baseWeightKg: 0.9,
    basePriceYen: 10,
    baseWeight: 4.5,
    spots: ['pier', 'beach', 'cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset', 'night'],
    rainBoost: 1.35,
    naburaBoost: 0.2,
    jigBoost: 0.2,
    fightStrength: 0.55,
    thrashFreq: 0.12,
    primaryColor: '#4f5d42',
    bellyColor: '#2d3326',
    accentColor: '#8c6d46',
    pattern: 'oddity',
    trivia: 'うわっ、さかな か と おもったら だれか の ながぐつ！ おみせ で ¥10 リサイクル しよう。',
    spotHint: 'たまーに つれちゃう 珍品（どの スポット でも）',
  },
  {
    id: 'empty_can',
    kind: 'oddity',
    name: 'あきかん',
    hiragana: 'あきかん',
    icon: '🥫',
    rarity: 1,
    bodyProfile: 'small_oval',
    minCm: 11,
    maxCm: 14,
    stdCm: 12,
    baseWeightKg: 0.12,
    basePriceYen: 10,
    baseWeight: 4.0,
    spots: ['pier', 'beach', 'cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset', 'night'],
    rainBoost: 1.1,
    naburaBoost: 0.15,
    jigBoost: 0.2,
    fightStrength: 0.48,
    thrashFreq: 0.1,
    primaryColor: '#b91c1c',
    bellyColor: '#d1d5db',
    accentColor: '#fef08a',
    pattern: 'oddity',
    trivia: 'うみ は きれいに まもろうね！ おみせ で リサイクル すると ¥10 もらえるよ。',
    spotHint: 'たまーに つれちゃう 珍品（どの スポット でも）',
  },
  {
    id: 'rusty_anchor',
    kind: 'oddity',
    name: 'さびた いかりのかけら',
    hiragana: 'さびた いかりのかけら',
    icon: '⚓',
    rarity: 2,
    bodyProfile: 'rockfish',
    minCm: 28,
    maxCm: 48,
    stdCm: 36,
    baseWeightKg: 4.2,
    basePriceYen: 150,
    baseWeight: 2.2,
    spots: ['pier', 'cove_rock'],
    preferredTimes: ['morning', 'day', 'sunset', 'night'],
    rainBoost: 1.15,
    naburaBoost: 0.25,
    jigBoost: 0.5,
    fightStrength: 1.35,
    thrashFreq: 0.18,
    primaryColor: '#5c4033',
    bellyColor: '#3b2f2f',
    accentColor: '#995c36',
    pattern: 'oddity',
    trivia: 'むかし の かいぞくせん が おとした のかな？ こっとうひん として ¥150 で うれるよ！',
    spotHint: 'もくぞう さんばし・かいぞくの いりえ いわば',
  },
  {
    id: 'message_bottle',
    kind: 'oddity',
    name: 'なぞの メッセージボトル',
    hiragana: 'なぞの めっせーじぼとる',
    icon: '📜',
    rarity: 3,
    bodyProfile: 'streamlined',
    minCm: 22,
    maxCm: 28,
    stdCm: 25,
    baseWeightKg: 0.48,
    basePriceYen: 300,
    baseWeight: 1.6,
    spots: ['beach', 'cove_rock', 'pier'],
    preferredTimes: ['morning', 'day', 'sunset', 'night'],
    rainBoost: 1.25,
    naburaBoost: 0.3,
    jigBoost: 0.35,
    fightStrength: 0.7,
    thrashFreq: 0.14,
    primaryColor: '#48a89a',
    bellyColor: '#d9f5f0',
    accentColor: '#e8d8b0',
    pattern: 'oddity',
    trivia: 'メモ：「クロマグロ は いわば の ナブラ に あらわる。あめ の よる は クエ も ねらえ！」',
    spotHint: 'しらさな ビーチ や いりえ に ながれつく よ',
  },
  {
    id: 'ancient_gold_coin',
    kind: 'oddity',
    name: 'こだいの きんか',
    hiragana: 'こだいの きんか',
    icon: '🪙',
    rarity: 5,
    bodyProfile: 'small_oval',
    minCm: 6,
    maxCm: 10,
    stdCm: 8,
    baseWeightKg: 0.28,
    basePriceYen: 1200,
    baseWeight: 0.45,
    spots: ['cove_rock', 'beach'],
    preferredTimes: ['morning', 'day', 'sunset', 'night'],
    rainBoost: 1.1,
    naburaBoost: 0.6,
    jigBoost: 0.75,
    fightStrength: 0.6,
    thrashFreq: 0.15,
    primaryColor: '#f5b82e',
    bellyColor: '#d98a1c',
    accentColor: '#fff5b8',
    pattern: 'oddity',
    trivia: '大あたり！！ かいぞくおう の たからばこ から おちた まぼろし の きんか かも！',
    spotHint: 'いりえ いわば・ビーチ で ちょうていかくりつ！',
  },
];

export const FISHING_SPECIES_MAP: Readonly<Record<string, CatchableSpeciesDef>> = (() => {
  const m: Record<string, CatchableSpeciesDef> = {};
  for (let i = 0; i < FISHING_SPECIES_CATALOG.length; i += 1) {
    m[FISHING_SPECIES_CATALOG[i].id] = FISHING_SPECIES_CATALOG[i];
  }
  return m;
})();

const VALID_ROD_IDS = new Set<string>(FISHING_RODS.map((r) => r.id));
const VALID_PERMANENT_ROD_IDS = new Set<string>(
  FISHING_RODS.filter((r) => r.isPermanent).map((r) => r.id),
);
const VALID_BAIT_IDS = new Set<string>(FISHING_BAITS.map((b) => b.id));
const VALID_SPOT_IDS = new Set<string>(ISLAND_FISHING_SPOTS.map((s) => s.id));

let coolerUidCounter = 1;

function nextCoolerUid(): string {
  coolerUidCounter += 1;
  return `fish_${Date.now().toString(36)}_${coolerUidCounter.toString(36)}`;
}

export function findFishingSpotDef(id: FishingSpotId): FishingSpotDef {
  for (let i = 0; i < ISLAND_FISHING_SPOTS.length; i += 1) {
    if (ISLAND_FISHING_SPOTS[i].id === id) return ISLAND_FISHING_SPOTS[i];
  }
  return ISLAND_FISHING_SPOTS[0];
}

export function findFishingRodDef(id: FishingRodId): FishingRodDef {
  for (let i = 0; i < FISHING_RODS.length; i += 1) {
    if (FISHING_RODS[i].id === id) return FISHING_RODS[i];
  }
  return FISHING_RODS[0];
}

export function findFishingBaitDef(id: FishingBaitId): FishingBaitDef {
  for (let i = 0; i < FISHING_BAITS.length; i += 1) {
    if (FISHING_BAITS[i].id === id) return FISHING_BAITS[i];
  }
  return FISHING_BAITS[0];
}

export function findCatchableSpecies(id: string): CatchableSpeciesDef | null {
  return FISHING_SPECIES_MAP[id] ?? null;
}

export function getAllFishSpecies(): readonly CatchableSpeciesDef[] {
  return FISHING_SPECIES_CATALOG.filter((s) => s.kind === 'fish');
}

export function countAquariumDonatedSpecies(
  save: IslandFishingSaveRecord,
): number {
  let count = 0;
  for (let i = 0; i < FISHING_SPECIES_CATALOG.length; i += 1) {
    const sp = FISHING_SPECIES_CATALOG[i];
    if (sp.kind !== 'fish') continue;
    const entry = save.aquariumDonated[sp.id];
    if (entry && entry.count > 0) count += 1;
  }
  return count;
}

export function countDiscoveredSpecies(
  save: IslandFishingSaveRecord,
  kind?: 'fish' | 'oddity',
): number {
  let count = 0;
  for (let i = 0; i < FISHING_SPECIES_CATALOG.length; i += 1) {
    const sp = FISHING_SPECIES_CATALOG[i];
    if (kind && sp.kind !== kind) continue;
    const entry = save.dex[sp.id];
    if (entry && entry.count > 0) count += 1;
  }
  return count;
}

export function createDefaultIslandFishingSave(): IslandFishingSaveRecord {
  return {
    ownedRodIds: [],
    equippedRodId: null,
    baits: {
      isomi: 5,
      okiami: 0,
      metal_jig: 0,
    },
    equippedBaitId: 'isomi',
    cooler: [],
    dex: {},
    aquariumDonated: {},
    totalCaughtCount: 0,
    totalAquariumDonatedCount: 0,
  };
}

function clampNonNegInt(val: unknown, fallback = 0, max = 999999): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return fallback;
  return Math.min(max, Math.floor(val));
}

function clampPositiveNum(val: unknown, fallback: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return fallback;
  return Math.min(max, val);
}

/**
 * 旧セーブ・破損データ・未知ID を無例外で安全に正規化する後方互換サニタイザー。
 */
export function sanitizeIslandFishingSave(raw: unknown): IslandFishingSaveRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultIslandFishingSave();
  }
  const obj = raw as Record<string, unknown>;

  const ownedSet = new Set<FishingRodId>();
  if (Array.isArray(obj.ownedRodIds)) {
    for (let i = 0; i < obj.ownedRodIds.length; i += 1) {
      const id = obj.ownedRodIds[i];
      if (typeof id === 'string' && VALID_PERMANENT_ROD_IDS.has(id)) {
        ownedSet.add(id as FishingRodId);
      }
    }
  }
  const ownedRodIds = Array.from(ownedSet);

  let equippedRodId: FishingRodId | null = null;
  if (
    typeof obj.equippedRodId === 'string' &&
    VALID_ROD_IDS.has(obj.equippedRodId) &&
    ownedSet.has(obj.equippedRodId as FishingRodId)
  ) {
    equippedRodId = obj.equippedRodId as FishingRodId;
  } else if (ownedRodIds.length > 0) {
    equippedRodId = ownedRodIds[ownedRodIds.length - 1];
  }

  const rawBaits =
    obj.baits && typeof obj.baits === 'object' && !Array.isArray(obj.baits)
      ? (obj.baits as Record<string, unknown>)
      : {};
  const baits: Record<FishingBaitId, number> = {
    isomi: clampNonNegInt(rawBaits.isomi, 0, 99),
    okiami: clampNonNegInt(rawBaits.okiami, 0, 99),
    metal_jig: clampNonNegInt(rawBaits.metal_jig, 0, 1),
  };

  let equippedBaitId: FishingBaitId = 'isomi';
  if (
    typeof obj.equippedBaitId === 'string' &&
    VALID_BAIT_IDS.has(obj.equippedBaitId)
  ) {
    equippedBaitId = obj.equippedBaitId as FishingBaitId;
  }
  if (baits[equippedBaitId] <= 0) {
    if (baits.isomi > 0) equippedBaitId = 'isomi';
    else if (baits.okiami > 0) equippedBaitId = 'okiami';
    else if (baits.metal_jig > 0) equippedBaitId = 'metal_jig';
  }

  const cooler: IslandFishingCoolerItem[] = [];
  const seenUids = new Set<string>();
  if (Array.isArray(obj.cooler)) {
    for (
      let i = 0;
      i < obj.cooler.length && cooler.length < COOLER_MAX_CAPACITY;
      i += 1
    ) {
      const item = obj.cooler[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.speciesId !== 'string') continue;
      const sp = findCatchableSpecies(rec.speciesId);
      if (!sp) continue;
      let uid =
        typeof rec.uid === 'string' && rec.uid.length > 0 && rec.uid.length <= 48
          ? rec.uid
          : `migrated_${i}_${sp.id}`;
      if (seenUids.has(uid)) uid = `${uid}_${i}`;
      seenUids.add(uid);
      const caughtAtSpot: FishingSpotId =
        typeof rec.caughtAtSpot === 'string' && VALID_SPOT_IDS.has(rec.caughtAtSpot)
          ? (rec.caughtAtSpot as FishingSpotId)
          : sp.spots[0];
      cooler.push({
        uid,
        speciesId: sp.id,
        sizeCm: Math.round(clampPositiveNum(rec.sizeCm, sp.stdCm, 400) * 10) / 10,
        weightKg: Math.round(clampPositiveNum(rec.weightKg, sp.baseWeightKg, 500) * 100) / 100,
        sellPriceYen: clampNonNegInt(rec.sellPriceYen, sp.basePriceYen, 100000),
        caughtAtSpot,
      });
    }
  }

  const dex: Record<string, IslandFishingDexEntry> = {};
  if (obj.dex && typeof obj.dex === 'object' && !Array.isArray(obj.dex)) {
    const entries = Object.entries(obj.dex as Record<string, unknown>);
    for (let i = 0; i < entries.length; i += 1) {
      const [spId, val] = entries[i];
      const sp = findCatchableSpecies(spId);
      if (!sp || !val || typeof val !== 'object' || Array.isArray(val)) continue;
      const r = val as Record<string, unknown>;
      const count = clampNonNegInt(r.count, 0, 99999);
      const maxCm = Math.round(clampPositiveNum(r.maxCm, sp.minCm, 400) * 10) / 10;
      if (count > 0) {
        dex[sp.id] = { count, maxCm };
      }
    }
  }

  const aquariumDonated: Record<string, IslandAquariumDonationEntry> = {};
  if (
    obj.aquariumDonated &&
    typeof obj.aquariumDonated === 'object' &&
    !Array.isArray(obj.aquariumDonated)
  ) {
    const entries = Object.entries(
      obj.aquariumDonated as Record<string, unknown>,
    );
    for (let i = 0; i < entries.length; i += 1) {
      const [spId, val] = entries[i];
      const sp = findCatchableSpecies(spId);
      if (!sp || sp.kind !== 'fish' || !val || typeof val !== 'object' || Array.isArray(val)) {
        continue;
      }
      const r = val as Record<string, unknown>;
      const count = clampNonNegInt(r.count, 0, 99999);
      const maxCm = Math.round(clampPositiveNum(r.maxCm, sp.minCm, 400) * 10) / 10;
      const bonusClaimed = r.bonusClaimed === true || count > 0;
      if (count > 0) {
        aquariumDonated[sp.id] = { maxCm, count, bonusClaimed };
      }
    }
  }

  return {
    ownedRodIds,
    equippedRodId,
    baits,
    equippedBaitId,
    cooler,
    dex,
    aquariumDonated,
    totalCaughtCount: clampNonNegInt(obj.totalCaughtCount, 0, 999999),
    totalAquariumDonatedCount: clampNonNegInt(
      obj.totalAquariumDonatedCount,
      0,
      999999,
    ),
  };
}

export function cloneFishingSave(
  save: IslandFishingSaveRecord,
): IslandFishingSaveRecord {
  const dex: Record<string, IslandFishingDexEntry> = {};
  for (const [k, v] of Object.entries(save.dex)) {
    dex[k] = { count: v.count, maxCm: v.maxCm };
  }
  const aquariumDonated: Record<string, IslandAquariumDonationEntry> = {};
  for (const [k, v] of Object.entries(save.aquariumDonated)) {
    aquariumDonated[k] = {
      maxCm: v.maxCm,
      count: v.count,
      bonusClaimed: v.bonusClaimed,
    };
  }
  return {
    ownedRodIds: [...save.ownedRodIds],
    equippedRodId: save.equippedRodId,
    baits: { ...save.baits },
    equippedBaitId: save.equippedBaitId,
    cooler: save.cooler.map((item) => ({ ...item })),
    dex,
    aquariumDonated,
    totalCaughtCount: save.totalCaughtCount,
    totalAquariumDonatedCount: save.totalAquariumDonatedCount,
  };
}

/** 装備中の実効ロッド ID を返す（所有ロッド優先、無ければセッションレンタル竿） */
export function resolveActiveFishingRodId(
  save: IslandFishingSaveRecord,
  sessionRentalRodId: 'rental_family' | 'trial_bamboo' | null,
): FishingRodId | null {
  if (save.equippedRodId && save.ownedRodIds.includes(save.equippedRodId)) {
    return save.equippedRodId;
  }
  return sessionRentalRodId;
}

/** エサ＆ルアーの合計所持数 */
export function getTotalBaitCount(save: IslandFishingSaveRecord): number {
  return (
    Math.max(0, save.baits.isomi) +
    Math.max(0, save.baits.okiami) +
    Math.max(0, save.baits.metal_jig)
  );
}

/** レンタル竿（¥150 または 所持金不足時の無料おためし竹ざお救済） */
export function rentFishingRod(
  walletBalance: number,
): {
  ok: boolean;
  rodId: 'rental_family' | 'trial_bamboo';
  costYen: number;
  isFreeRescue: boolean;
  message: string;
} {
  if (walletBalance >= RENTAL_ROD_FEE_YEN) {
    return {
      ok: true,
      rodId: 'rental_family',
      costYen: RENTAL_ROD_FEE_YEN,
      isFreeRescue: false,
      message: 'レンタル・ファミリーロッド を かりたよ！（¥150）',
    };
  }
  return {
    ok: true,
    rodId: 'trial_bamboo',
    costYen: 0,
    isFreeRescue: true,
    message: 'おかねが たりないから「おためし たけざお」を むりょう で かしてあげるよ！',
  };
}

export interface FishingShopResult {
  readonly ok: boolean;
  readonly costYen: number;
  readonly nextSave: IslandFishingSaveRecord;
  readonly message: string;
}

/** マイ釣り竿購入（永続所有・自動装備） */
export function buyFishingRod(
  save: IslandFishingSaveRecord,
  rodId: FishingRodId,
  walletBalance: number,
): FishingShopResult {
  const rod = findFishingRodDef(rodId);
  if (!rod.isPermanent) {
    return {
      ok: false,
      costYen: 0,
      nextSave: save,
      message: 'この さお は レンタル せんよう だよ',
    };
  }
  if (save.ownedRodIds.includes(rod.id)) {
    return {
      ok: false,
      costYen: 0,
      nextSave: save,
      message: 'もう もっている さお だよ！',
    };
  }
  if (walletBalance < rod.priceYen) {
    return {
      ok: false,
      costYen: 0,
      nextSave: save,
      message: `おかね が たりないよ（¥${rod.priceYen.toLocaleString('en-US')} ひつよう）`,
    };
  }
  const next = cloneFishingSave(save);
  next.ownedRodIds.push(rod.id);
  next.equippedRodId = rod.id;
  return {
    ok: true,
    costYen: rod.priceYen,
    nextSave: next,
    message: `${rod.name} を かって そうび したよ！`,
  };
}

/** エサ／ルアー購入 */
export function buyFishingBait(
  save: IslandFishingSaveRecord,
  baitId: FishingBaitId,
  walletBalance: number,
): FishingShopResult {
  const bait = findFishingBaitDef(baitId);
  if (bait.isLure && save.baits.metal_jig >= 1) {
    return {
      ok: false,
      costYen: 0,
      nextSave: save,
      message: 'メタルジグ・ルアー は もう もっているよ！',
    };
  }
  if (!bait.isLure && save.baits[baitId] >= 99) {
    return {
      ok: false,
      costYen: 0,
      nextSave: save,
      message: 'これ いじょう もてないよ（さいだい 99こ）',
    };
  }
  if (walletBalance < bait.priceYen) {
    return {
      ok: false,
      costYen: 0,
      nextSave: save,
      message: `おかね が たりないよ（¥${bait.priceYen.toLocaleString('en-US')} ひつよう）`,
    };
  }
  const next = cloneFishingSave(save);
  next.baits[baitId] = bait.isLure
    ? 1
    : Math.min(99, next.baits[baitId] + bait.bundleCount);
  next.equippedBaitId = baitId;
  return {
    ok: true,
    costYen: bait.priceYen,
    nextSave: next,
    message: bait.isLure
      ? `${bait.name} を かって そうび したよ！`
      : `${bait.name} を ${bait.bundleCount}こ かったよ！`,
  };
}

/** ソフトロック防止：エサ0かつ所持金¥50未満の時だけ無料イソメを3個補給 */
export function claimFreeTrialIsomi(
  save: IslandFishingSaveRecord,
  walletBalance: number,
): FishingShopResult {
  if (getTotalBaitCount(save) > 0 || walletBalance >= 50) {
    return {
      ok: false,
      costYen: 0,
      nextSave: save,
      message: 'エサ か おかね を もっている ときは つかえないよ',
    };
  }
  const next = cloneFishingSave(save);
  next.baits.isomi = FREE_TRIAL_ISOMI_GRANT;
  next.equippedBaitId = 'isomi';
  return {
    ok: true,
    costYen: 0,
    nextSave: next,
    message: `おためし イソメ を ${FREE_TRIAL_ISOMI_GRANT}こ もらったよ！`,
  };
}

/** 釣った獲物の重み付き抽選・サイズ・売価計算 */
export function rollFishingCatch(
  params: {
    spotId: FishingSpotId;
    rodId: FishingRodId;
    baitId: FishingBaitId;
    timeOfDay: FishingTimeOfDay;
    weather: FishingWeather;
    naburaDirectHit: boolean;
    luckBuffActive: boolean;
    compassRareBonus?: number;
  },
  rng: () => number = Math.random,
): FishingCatchResult {
  const rod = findFishingRodDef(params.rodId);
  const bait = findFishingBaitDef(params.baitId);
  const isRainy = params.weather === 'rain' || params.weather === 'drizzle';
  const compassBonus = Math.max(0, params.compassRareBonus ?? 0);
  const bigBonus =
    rod.bigFishBonus +
    bait.bigFishBonus +
    (params.luckBuffActive ? 0.45 : 0) +
    compassBonus;

  const candidates: Array<{ sp: CatchableSpeciesDef; weight: number }> = [];
  let totalWeight = 0;

  for (let i = 0; i < FISHING_SPECIES_CATALOG.length; i += 1) {
    const sp = FISHING_SPECIES_CATALOG[i];
    if (!sp.spots.includes(params.spotId)) continue;
    if (
      sp.nightOnly &&
      params.timeOfDay !== 'night' &&
      params.timeOfDay !== 'sunset'
    ) {
      continue;
    }

    let w = sp.baseWeight;
    if (sp.preferredTimes.includes(params.timeOfDay)) {
      w *= 1.45;
    } else if (sp.kind === 'fish') {
      w *= 0.48;
    }

    if (isRainy) {
      w *= sp.rainBoost;
    }

    if (params.baitId === 'metal_jig') {
      w *= sp.jigBoost;
    }

    if (params.naburaDirectHit) {
      w *= sp.naburaBoost * (params.baitId === 'metal_jig' ? bait.naburaBonus : 1.0);
    }

    // 竿・エサ・幸運バフで高レア魚が出やすく、珍品のジャンク率が下がる
    if (sp.kind === 'fish') {
      if (sp.rarity >= 4) {
        w *= 1 + bigBonus * 1.45;
      } else if (sp.rarity === 3) {
        w *= 1 + bigBonus * 0.85;
      } else if (sp.rarity === 1) {
        w *= Math.max(0.45, 1 - bigBonus * 0.32);
      }
    } else if (sp.id === 'ancient_gold_coin') {
      w *= 1 + (params.luckBuffActive ? 0.9 : 0) + (params.naburaDirectHit ? 0.2 : 0);
    } else if (sp.rarity === 1 && params.naburaDirectHit) {
      w *= 0.2;
    }

    if (w > 0.01) {
      candidates.push({ sp, weight: w });
      totalWeight += w;
    }
  }

  let picked = candidates[0]?.sp ?? FISHING_SPECIES_CATALOG[0];
  let roll = rng() * totalWeight;
  for (let i = 0; i < candidates.length; i += 1) {
    roll -= candidates[i].weight;
    if (roll <= 0) {
      picked = candidates[i].sp;
      break;
    }
  }

  // 個体サイズ（標準寄り＋大物ボーナスで大きい方に少しシフト）
  const rAvg = (rng() + rng()) * 0.5;
  const luckShift = Math.min(
    0.26,
    (params.naburaDirectHit ? 0.1 : 0) +
      (params.luckBuffActive ? 0.08 : 0) +
      compassBonus * 0.14 +
      rod.bigFishBonus * 0.12,
  );
  const tSize = Math.max(0, Math.min(1, rAvg + luckShift - 0.05));
  const sizeCm =
    Math.round((picked.minCm + (picked.maxCm - picked.minCm) * tSize) * 10) / 10;
  const sizeRatio = sizeCm / Math.max(1, picked.stdCm);
  const weightKg =
    Math.max(
      0.05,
      Math.round(picked.baseWeightKg * Math.pow(sizeRatio, 2.55) * 100) / 100,
    );
  const priceMul =
    picked.kind === 'oddity'
      ? 1.0
      : 0.75 + 0.75 * ((sizeCm - picked.minCm) / Math.max(1, picked.maxCm - picked.minCm));
  const sellPriceYen = Math.max(10, Math.round(picked.basePriceYen * priceMul));
  const isBigSize =
    picked.kind === 'fish' &&
    sizeCm >= picked.minCm + (picked.maxCm - picked.minCm) * 0.76;

  return {
    speciesId: picked.id,
    kind: picked.kind,
    name: picked.name,
    hiragana: picked.hiragana,
    icon: picked.icon,
    rarity: picked.rarity,
    sizeCm,
    weightKg,
    sellPriceYen,
    isBigSize,
    naburaDirectHit: params.naburaDirectHit,
    caughtAtSpot: params.spotId,
    trivia: picked.trivia,
  };
}

/** 種別のサイズ幅 (minCm..maxCm) に応じたサイズランクを計算 */
export function computeFishingSizeRank(
  species: CatchableSpeciesDef,
  sizeCm: number,
): FishingSizeRank {
  const span = Math.max(0.1, species.maxCm - species.minCm);
  const ratio = Math.max(0, Math.min(1, (sizeCm - species.minCm) / span)) + 1e-9;
  if (ratio >= 0.9) return 'KING';
  if (ratio >= 0.75) return 'BIG';
  if (ratio >= 0.5) return 'L';
  if (ratio >= 0.25) return 'M';
  return 'S';
}

/** 種別 ID からサイズランクを計算（未知 ID は M） */
export function computeFishingSizeRankById(
  speciesId: string,
  sizeCm: number,
): FishingSizeRank {
  const sp = findCatchableSpecies(speciesId);
  if (!sp) return 'M';
  return computeFishingSizeRank(sp, sizeCm);
}

/** 図鑑の記録比較（初釣獲・自己ベスト更新・差分・あと何cm・サイズランク） */
export function evaluateCatchNovelty(
  save: IslandFishingSaveRecord,
  catchRes: FishingCatchResult,
): CatchNoveltyInfo {
  const prevDex = save.dex[catchRes.speciesId];
  const hasPrev = Boolean(prevDex && prevDex.count > 0);
  const currTenths = Math.round(catchRes.sizeCm * 10);
  const prevTenths = hasPrev && prevDex ? Math.round(prevDex.maxCm * 10) : null;
  const isNewSpecies = !hasPrev;
  const isNewRecord = prevTenths === null || currTenths > prevTenths;
  const previousMaxCm = prevTenths !== null ? prevTenths / 10 : null;
  const bestMaxCm =
    prevTenths === null ? currTenths / 10 : Math.max(prevTenths, currTenths) / 10;
  const recordDeltaCm =
    prevTenths !== null && currTenths > prevTenths ? (currTenths - prevTenths) / 10 : 0;
  let remainingToRecordCm = 0;
  if (!isNewSpecies && !isNewRecord && prevTenths !== null) {
    const gapTenths = prevTenths - currTenths;
    remainingToRecordCm = gapTenths > 0 ? gapTenths / 10 : 0.1;
  }
  const sizeRank = computeFishingSizeRankById(catchRes.speciesId, catchRes.sizeCm);

  return {
    isNewSpecies,
    isNewRecord,
    previousMaxCm,
    bestMaxCm,
    recordDeltaCm,
    remainingToRecordCm,
    sizeRank,
  };
}

/** 釣果を図鑑に記録しつつ（任意で）クーラーボックスへ追加 */
export function recordAndStoreCatch(
  save: IslandFishingSaveRecord,
  catchRes: FishingCatchResult,
  storeInCooler: boolean,
): {
  nextSave: IslandFishingSaveRecord;
  revealInfo: FishingCatchRevealInfo;
} {
  const novelty = evaluateCatchNovelty(save, catchRes);
  const next = cloneFishingSave(save);
  const prevDex = next.dex[catchRes.speciesId];

  next.dex[catchRes.speciesId] = {
    count: (prevDex?.count ?? 0) + 1,
    maxCm: Math.max(prevDex?.maxCm ?? 0, catchRes.sizeCm),
  };
  next.totalCaughtCount += 1;

  let savedInCooler = false;
  let coolerFull = false;
  if (storeInCooler) {
    if (next.cooler.length < COOLER_MAX_CAPACITY) {
      next.cooler.push({
        uid: nextCoolerUid(),
        speciesId: catchRes.speciesId,
        sizeCm: catchRes.sizeCm,
        weightKg: catchRes.weightKg,
        sellPriceYen: catchRes.sellPriceYen,
        caughtAtSpot: catchRes.caughtAtSpot,
      });
      savedInCooler = true;
    } else {
      coolerFull = true;
    }
  }

  return {
    nextSave: next,
    revealInfo: {
      ...catchRes,
      ...novelty,
      savedInCooler,
      coolerFull,
    },
  };
}

/** 大物ランキング TOP3（魚 kind === 'fish' のみ・最大サイズ降順・最大3件） */
export function getTopBigCatchRanking(
  save: IslandFishingSaveRecord,
  limit = 3,
): BigCatchRankingEntry[] {
  const safeLimit = Math.max(0, Math.min(3, Math.floor(limit)));
  if (safeLimit === 0) return [];

  const candidates: Array<{
    sp: CatchableSpeciesDef;
    maxCm: number;
    count: number;
  }> = [];

  for (let i = 0; i < FISHING_SPECIES_CATALOG.length; i += 1) {
    const sp = FISHING_SPECIES_CATALOG[i];
    if (sp.kind !== 'fish') continue;
    const entry = save.dex[sp.id];
    if (!entry || entry.count <= 0 || entry.maxCm <= 0) continue;
    candidates.push({ sp, maxCm: entry.maxCm, count: entry.count });
  }

  candidates.sort((a, b) => {
    if (b.maxCm !== a.maxCm) return b.maxCm - a.maxCm;
    if (b.sp.rarity !== a.sp.rarity) return b.sp.rarity - a.sp.rarity;
    if (b.count !== a.count) return b.count - a.count;
    return a.sp.id.localeCompare(b.sp.id);
  });

  return candidates.slice(0, safeLimit).map((item, idx) => ({
    rank: (idx + 1) as 1 | 2 | 3,
    speciesId: item.sp.id,
    name: item.sp.name,
    hiragana: item.sp.hiragana,
    icon: item.sp.icon,
    rarity: item.sp.rarity,
    maxCm: item.maxCm,
    count: item.count,
    sizeRank: computeFishingSizeRank(item.sp, item.maxCm),
  }));
}

/** クーラーの1匹をつりぐやへ売却 */
export function sellCoolerItem(
  save: IslandFishingSaveRecord,
  uid: string,
): {
  ok: boolean;
  earnedYen: number;
  nextSave: IslandFishingSaveRecord;
  message: string;
} {
  const idx = save.cooler.findIndex((c) => c.uid === uid);
  if (idx < 0) {
    return { ok: false, earnedYen: 0, nextSave: save, message: 'みつからなかったよ' };
  }
  const next = cloneFishingSave(save);
  const [removed] = next.cooler.splice(idx, 1);
  const sp = findCatchableSpecies(removed.speciesId);
  return {
    ok: true,
    earnedYen: removed.sellPriceYen,
    nextSave: next,
    message: `${sp?.name ?? 'アイテム'} を ¥${removed.sellPriceYen.toLocaleString('en-US')} で うったよ！`,
  };
}

/** クーラー内すべてを一括売却 */
export function sellAllCoolerItems(
  save: IslandFishingSaveRecord,
): {
  ok: boolean;
  soldCount: number;
  earnedYen: number;
  nextSave: IslandFishingSaveRecord;
  message: string;
} {
  if (save.cooler.length === 0) {
    return {
      ok: false,
      soldCount: 0,
      earnedYen: 0,
      nextSave: save,
      message: 'クーラーボックス が からっぽ だよ',
    };
  }
  let earnedYen = 0;
  for (let i = 0; i < save.cooler.length; i += 1) {
    earnedYen += save.cooler[i].sellPriceYen;
  }
  const soldCount = save.cooler.length;
  const next = cloneFishingSave(save);
  next.cooler = [];
  return {
    ok: true,
    soldCount,
    earnedYen,
    nextSave: next,
    message: `${soldCount}こ まとめて ¥${earnedYen.toLocaleString('en-US')} で うったよ！`,
  };
}

/** 竹芝水族館へ魚を納品（初回新種のみ +30% ボーナス、二重取得完全防止） */
export function donateFishToAquarium(
  save: IslandFishingSaveRecord,
  uid: string,
): {
  ok: boolean;
  baseYen: number;
  bonusYen: number;
  totalEarnedYen: number;
  isFirstTimeSpecies: boolean;
  donatedSpeciesCount: number;
  nextSave: IslandFishingSaveRecord;
  message: string;
} {
  const idx = save.cooler.findIndex((c) => c.uid === uid);
  if (idx < 0) {
    return {
      ok: false,
      baseYen: 0,
      bonusYen: 0,
      totalEarnedYen: 0,
      isFirstTimeSpecies: false,
      donatedSpeciesCount: countAquariumDonatedSpecies(save),
      nextSave: save,
      message: 'さかな が みつからないよ',
    };
  }
  const target = save.cooler[idx];
  const sp = findCatchableSpecies(target.speciesId);
  if (!sp || sp.kind !== 'fish') {
    return {
      ok: false,
      baseYen: 0,
      bonusYen: 0,
      totalEarnedYen: 0,
      isFirstTimeSpecies: false,
      donatedSpeciesCount: countAquariumDonatedSpecies(save),
      nextSave: save,
      message: 'さかな いがい の もの は すいぞくかん へ おくれないよ！',
    };
  }

  const next = cloneFishingSave(save);
  next.cooler.splice(idx, 1);

  const prev = next.aquariumDonated[sp.id];
  const alreadyClaimed = Boolean(prev && prev.bonusClaimed);
  const baseYen = target.sellPriceYen;
  const bonusYen = alreadyClaimed
    ? 0
    : Math.max(30, Math.round(baseYen * AQUARIUM_FIRST_BONUS_RATE));
  const totalEarnedYen = baseYen + bonusYen;

  next.aquariumDonated[sp.id] = {
    maxCm: Math.max(prev?.maxCm ?? 0, target.sizeCm),
    count: (prev?.count ?? 0) + 1,
    bonusClaimed: true,
  };
  next.totalAquariumDonatedCount += 1;

  const donatedSpeciesCount = countAquariumDonatedSpecies(next);
  return {
    ok: true,
    baseYen,
    bonusYen,
    totalEarnedYen,
    isFirstTimeSpecies: !alreadyClaimed,
    donatedSpeciesCount,
    nextSave: next,
    message: !alreadyClaimed
      ? `${sp.name} を すいぞくかん に とうろく！（初回ボーナス +¥${bonusYen}！）`
      : `${sp.name} を すいぞくかん へ おくったよ！（¥${baseYen}）`,
  };
}

/** うみべBBQキッチンで魚を調理して食べる（一時バフを付与） */
export function cookCoolerFish(
  save: IslandFishingSaveRecord,
  uid: string,
): {
  ok: boolean;
  dishName: string;
  buff: FishingFoodBuffState | null;
  nextSave: IslandFishingSaveRecord;
  message: string;
} {
  const idx = save.cooler.findIndex((c) => c.uid === uid);
  if (idx < 0) {
    return {
      ok: false,
      dishName: '',
      buff: null,
      nextSave: save,
      message: 'さかな が みつからないよ',
    };
  }
  const target = save.cooler[idx];
  const sp = findCatchableSpecies(target.speciesId);
  if (!sp || sp.kind !== 'fish') {
    return {
      ok: false,
      dishName: '',
      buff: null,
      nextSave: save,
      message: 'これは たべられないよ！ おみせ で リサイクル しよう',
    };
  }

  const next = cloneFishingSave(save);
  next.cooler.splice(idx, 1);

  let dishName: string;
  let buff: FishingFoodBuffState;
  if (sp.rarity >= 4) {
    dishName = `${sp.name} の ごうか かいせんBBQ`;
    buff = {
      kind: 'fishing_luck',
      label: 'たいりょうパワー（つり運＆大物UP・ダッシュUP）',
      dashSpeedMultiplier: 1.2,
      watercraftBoostRegenMultiplier: 1.4,
      luckBonusActive: true,
      remainingSec: 300,
      durationSec: 300,
    };
  } else if (sp.rarity === 3 || target.weightKg >= 1.5) {
    dishName = `${sp.name} の さしみ・どんぶり`;
    buff = {
      kind: 'sea_power',
      label: 'うみのちから（バイク回復UP・ダッシュUP）',
      dashSpeedMultiplier: 1.22,
      watercraftBoostRegenMultiplier: 1.55,
      luckBonusActive: false,
      remainingSec: 240,
      durationSec: 240,
    };
  } else {
    dishName = `${sp.name} の しおやき`;
    buff = {
      kind: 'dash_speed',
      label: 'すいすいパワー（ダッシュ速度UP）',
      dashSpeedMultiplier: 1.24,
      watercraftBoostRegenMultiplier: 1.0,
      luckBonusActive: false,
      remainingSec: 210,
      durationSec: 210,
    };
  }

  return {
    ok: true,
    dishName,
    buff,
    nextSave: next,
    message: `🔥「${dishName}」を たべた！ ${buff.label}`,
  };
}

/** ナブラ（魚群ボイル）位置計算・サイクル更新 */
export function computeNaburaWorldPoint(
  spot: FishingSpotDef,
  distM: number,
  lateralOffsetM: number,
): { x: number; z: number } {
  const fx = Math.sin(spot.facingYaw);
  const fz = Math.cos(spot.facingYaw);
  const rx = Math.cos(spot.facingYaw);
  const rz = -Math.sin(spot.facingYaw);
  return {
    x: spot.standX + fx * distM + rx * lateralOffsetM,
    z: spot.standZ + fz * distM + rz * lateralOffsetM,
  };
}

export function createNaburaState(
  initialSpotId: FishingSpotId = 'beach',
): NaburaState {
  const spot = findFishingSpotDef(initialSpotId);
  const pt = computeNaburaWorldPoint(spot, spot.naburaDistM, 0);
  return {
    active: true,
    spotId: spot.id,
    timerSec: NABURA_ACTIVE_DURATION_SEC,
    worldX: pt.x,
    worldZ: pt.z,
    lateralOffsetM: 0,
    distM: spot.naburaDistM,
    radiusM: NABURA_HIT_RADIUS_M,
    phaseSec: 0,
  };
}

export function stepNaburaState(
  nabura: NaburaState,
  dt: number,
  rng: () => number = Math.random,
  options?: {
    readonly cooldownMultiplier?: number;
    readonly activeDurationMultiplier?: number;
  },
): void {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  nabura.phaseSec += safeDt;
  nabura.timerSec -= safeDt;
  if (nabura.timerSec > 0) return;

  if (nabura.active) {
    nabura.active = false;
    const cooldownMul = Math.max(0.35, options?.cooldownMultiplier ?? 1.0);
    nabura.timerSec = NABURA_COOLDOWN_DURATION_SEC * cooldownMul;
    return;
  }

  // 次のナブラ発生スポットを選択
  const idx = Math.floor(rng() * ISLAND_FISHING_SPOTS.length) % ISLAND_FISHING_SPOTS.length;
  const spot = ISLAND_FISHING_SPOTS[idx];
  const lateral = (rng() * 2 - 1) * spot.naburaSpreadLateralM;
  const dist = spot.naburaDistM + (rng() * 2 - 1) * 3.0;
  const pt = computeNaburaWorldPoint(spot, dist, lateral);
  const durationMul = Math.max(0.5, options?.activeDurationMultiplier ?? 1.0);
  nabura.active = true;
  nabura.spotId = spot.id;
  nabura.timerSec = NABURA_ACTIVE_DURATION_SEC * durationMul;
  nabura.lateralOffsetM = lateral;
  nabura.distM = dist;
  nabura.worldX = pt.x;
  nabura.worldZ = pt.z;
}

/** PHASE 6-ISLAND3b: 第3幕『黒潮号の封印ボトル』の確定釣果を生成（クーラー枠・図鑑19種を消費しない） */
export function createKuroshioSealedBottleCatch(
  spotId: FishingSpotId,
  naburaDirectHit: boolean,
): FishingCatchResult {
  return {
    speciesId: KUROSHIO_SEALED_BOTTLE_ID,
    kind: 'oddity',
    name: '黒潮号の封印ボトル',
    hiragana: 'くろしおごう の ふういんボトル',
    icon: '🍾',
    rarity: 4,
    sizeCm: 36.0,
    weightKg: 1.45,
    sellPriceYen: 0,
    isBigSize: false,
    naburaDirectHit,
    caughtAtSpot: spotId,
    trivia:
      'あかい ふうろう で とじられた ふるい ガラスびん。なかに まかれた ようひし が みえる！',
    isKuroshioSealedBottle: true,
  };
}

export function createFishingSimState(): FishingSimState {
  return {
    active: false,
    spotId: 'pier',
    rodId: 'rental_family',
    baitId: 'isomi',
    phase: 'aim',
    phaseTimerSec: 0,
    aimYawOffset: 0,
    castPower01: 0,
    castPowerDir: 1,
    isChargingCast: false,
    castStartX: 0,
    castStartZ: 0,
    castTargetX: 0,
    castTargetZ: 0,
    castDistM: 0,
    bobberX: 0,
    bobberY: ISLAND_SEA_LEVEL_Y,
    bobberZ: 0,
    naburaDirectHit: false,
    isKuroshioBottleHooked: false,
    nibblesRemaining: 0,
    waitUntilNextEventSec: 0,
    biteWindowSec: 1.4,
    biteRemainingSec: 0,
    pendingCatch: null,
    revealInfo: null,
    fishDistanceM: 0,
    fishMaxDistanceM: 0,
    fishLateralOffsetM: 0,
    fishStamina: 100,
    lineTension: 0,
    isThrashing: false,
    thrashTimerSec: 0,
    slackTimerSec: 0,
    sharkPassRolled: false,
    sharkThrillActive: false,
    sharkThrillTimerSec: 0,
    reelSpinAngle: 0,
    failReason: 'none',
    metalJigLost: false,
  };
}

export function resetFishingStepEvents(out: FishingStepEvents): void {
  out.castStartedNow = false;
  out.castSplashNow = false;
  out.naburaHitNow = false;
  out.nibbleNow = false;
  out.biteStartedNow = false;
  out.hookSuccessNow = false;
  out.thrashStartedNow = false;
  out.reelTickNow = false;
  out.dragWarnNow = false;
  out.sharkPassTriggeredNow = false;
  out.caughtNow = false;
  out.escapedNow = false;
  out.lineSnappedNow = false;
}

export function beginFishingAtSpot(
  sim: FishingSimState,
  spotId: FishingSpotId,
  rodId: FishingRodId,
  baitId: FishingBaitId,
): void {
  const spot = findFishingSpotDef(spotId);
  sim.active = true;
  sim.spotId = spotId;
  sim.rodId = rodId;
  sim.baitId = baitId;
  sim.phase = 'aim';
  sim.phaseTimerSec = 0;
  sim.aimYawOffset = 0;
  sim.castPower01 = 0;
  sim.castPowerDir = 1;
  sim.isChargingCast = false;
  sim.castStartX = spot.standX;
  sim.castStartZ = spot.standZ;
  sim.castTargetX = spot.standX + Math.sin(spot.facingYaw) * spot.minCastM;
  sim.castTargetZ = spot.standZ + Math.cos(spot.facingYaw) * spot.minCastM;
  sim.castDistM = spot.minCastM;
  sim.bobberX = sim.castTargetX;
  sim.bobberY = ISLAND_SEA_LEVEL_Y;
  sim.bobberZ = sim.castTargetZ;
  sim.naburaDirectHit = false;
  sim.isKuroshioBottleHooked = false;
  sim.nibblesRemaining = 0;
  sim.waitUntilNextEventSec = 0;
  sim.biteRemainingSec = 0;
  sim.pendingCatch = null;
  sim.revealInfo = null;
  sim.fishDistanceM = 0;
  sim.fishMaxDistanceM = 0;
  sim.fishLateralOffsetM = 0;
  sim.fishStamina = 100;
  sim.lineTension = 0;
  sim.isThrashing = false;
  sim.thrashTimerSec = 0;
  sim.slackTimerSec = 0;
  sim.sharkPassRolled = false;
  sim.sharkThrillActive = false;
  sim.sharkThrillTimerSec = 0;
  sim.failReason = 'none';
  sim.metalJigLost = false;
}

export function resetFishingToAim(sim: FishingSimState): void {
  beginFishingAtSpot(sim, sim.spotId, sim.rodId, sim.baitId);
}

/** 5フェーズ釣りセッション更新（ゼロアロケーション） */
export function stepFishingSession(
  sim: FishingSimState,
  input: FishingStepInput,
  dt: number,
  ctx: FishingStepContext,
  rng: () => number,
  eventsOut: FishingStepEvents,
): void {
  resetFishingStepEvents(eventsOut);
  if (!sim.active) return;

  const safeDt = Math.max(0, Math.min(0.05, dt));
  const spot = findFishingSpotDef(sim.spotId);
  const rod = findFishingRodDef(sim.rodId);
  const bait = findFishingBaitDef(sim.baitId);

  sim.phaseTimerSec += safeDt;

  if (sim.sharkThrillActive) {
    sim.sharkThrillTimerSec = Math.max(0, sim.sharkThrillTimerSec - safeDt);
    if (sim.sharkThrillTimerSec <= 0) {
      sim.sharkThrillActive = false;
    }
  }

  if (sim.phase === 'aim') {
    if (input.aimDir !== 0 && !sim.isChargingCast) {
      sim.aimYawOffset = Math.max(
        -0.52,
        Math.min(0.52, sim.aimYawOffset + input.aimDir * 0.92 * safeDt),
      );
    }

    if (input.actionPressed && !sim.isChargingCast) {
      sim.isChargingCast = true;
      sim.castPower01 = 0.08;
      sim.castPowerDir = 1;
    }

    if (sim.isChargingCast) {
      if (input.actionHeld) {
        sim.castPower01 += sim.castPowerDir * 1.18 * safeDt;
        if (sim.castPower01 >= 1.0) {
          sim.castPower01 = 1.0;
          sim.castPowerDir = -1;
        } else if (sim.castPower01 <= 0.1) {
          sim.castPower01 = 0.1;
          sim.castPowerDir = 1;
        }
      }
      if (input.actionReleased || !input.actionHeld) {
        sim.isChargingCast = false;
        const maxDist = rod.maxCastM + bait.castBonusM;
        const dist = spot.minCastM + (maxDist - spot.minCastM) * sim.castPower01;
        const yaw = spot.facingYaw + sim.aimYawOffset;
        sim.castStartX = spot.standX + Math.sin(spot.facingYaw) * 1.6;
        sim.castStartZ = spot.standZ + Math.cos(spot.facingYaw) * 1.6;
        sim.castTargetX = spot.standX + Math.sin(yaw) * dist;
        sim.castTargetZ = spot.standZ + Math.cos(yaw) * dist;
        sim.castDistM = dist;
        sim.bobberX = sim.castStartX;
        sim.bobberY = ISLAND_PIER_DECK_Y + 1.8;
        sim.bobberZ = sim.castStartZ;
        sim.phase = 'casting';
        sim.phaseTimerSec = 0;
        eventsOut.castStartedNow = true;
      }
    } else {
      const previewYaw = spot.facingYaw + sim.aimYawOffset;
      const previewDist = spot.minCastM + (rod.maxCastM + bait.castBonusM - spot.minCastM) * 0.45;
      sim.castTargetX = spot.standX + Math.sin(previewYaw) * previewDist;
      sim.castTargetZ = spot.standZ + Math.cos(previewYaw) * previewDist;
    }
    return;
  }

  if (sim.phase === 'casting') {
    const dur = 0.62;
    const t = Math.min(1, sim.phaseTimerSec / dur);
    sim.bobberX = sim.castStartX + (sim.castTargetX - sim.castStartX) * t;
    sim.bobberZ = sim.castStartZ + (sim.castTargetZ - sim.castStartZ) * t;
    const arc = Math.sin(t * Math.PI) * (3.2 + sim.castDistM * 0.08);
    sim.bobberY =
      (ISLAND_PIER_DECK_Y + 1.6) * (1 - t) + ISLAND_SEA_LEVEL_Y * t + arc;

    if (t >= 1) {
      const wave = ctx.getOceanWaveOffset(sim.castTargetX, sim.castTargetZ);
      sim.bobberX = sim.castTargetX;
      sim.bobberZ = sim.castTargetZ;
      sim.bobberY = ISLAND_SEA_LEVEL_Y + wave;
      eventsOut.castSplashNow = true;

      const hitNabura =
        ctx.nabura.active &&
        ctx.nabura.spotId === sim.spotId &&
        Math.hypot(
          sim.castTargetX - ctx.nabura.worldX,
          sim.castTargetZ - ctx.nabura.worldZ,
        ) <= ctx.nabura.radiusM + 1.6;
      sim.naburaDirectHit = hitNabura;
      if (hitNabura) eventsOut.naburaHitNow = true;

      const hitBottle =
        Boolean(ctx.kuroshioAct3Ready) &&
        (hitNabura || (sim.spotId === 'cove_rock' && ctx.timeOfDay === 'night'));
      sim.isKuroshioBottleHooked = hitBottle;
      if (hitBottle) {
        sim.pendingCatch = createKuroshioSealedBottleCatch(sim.spotId, hitNabura);
        sim.nibblesRemaining = 1 + Math.floor(rng() * 2);
        sim.waitUntilNextEventSec = 1.2 + rng() * 0.7;
      } else {
        sim.pendingCatch = rollFishingCatch(
          {
            spotId: sim.spotId,
            rodId: sim.rodId,
            baitId: sim.baitId,
            timeOfDay: ctx.timeOfDay,
            weather: ctx.weather,
            naburaDirectHit: hitNabura,
            luckBuffActive: ctx.luckBuffActive,
            compassRareBonus: ctx.compassRareBonus,
          },
          rng,
        );
        sim.nibblesRemaining = 1 + Math.floor(rng() * 3); // 1〜3回の前アタリ
        const baseWait = (1.65 + rng() * 1.6) / bait.biteSpeedMul;
        sim.waitUntilNextEventSec = hitNabura ? baseWait * 0.62 : baseWait;
      }
      sim.phase = 'waiting';
      sim.phaseTimerSec = 0;
    }
    return;
  }

  if (sim.phase === 'waiting') {
    const wave = ctx.getOceanWaveOffset(sim.bobberX, sim.bobberZ);
    sim.bobberY = ISLAND_SEA_LEVEL_Y + wave + Math.sin(sim.phaseTimerSec * 3.8) * 0.04;
    sim.waitUntilNextEventSec -= safeDt;
    if (sim.waitUntilNextEventSec <= 0) {
      if (sim.nibblesRemaining > 0) {
        sim.nibblesRemaining -= 1;
        sim.phase = 'nibble';
        sim.phaseTimerSec = 0;
        eventsOut.nibbleNow = true;
      } else {
        const rarity = sim.pendingCatch?.rarity ?? 1;
        const baseWin = Math.max(0.95, 1.85 - (rarity - 1) * 0.22);
        sim.biteWindowSec = sim.isKuroshioBottleHooked
          ? Math.max(1.35, 1.55 * rod.hitWindowMul)
          : baseWin * rod.hitWindowMul;
        sim.biteRemainingSec = sim.biteWindowSec;
        sim.phase = 'bite';
        sim.phaseTimerSec = 0;
        eventsOut.biteStartedNow = true;
      }
    }
    return;
  }

  if (sim.phase === 'nibble') {
    const wave = ctx.getOceanWaveOffset(sim.bobberX, sim.bobberZ);
    const dip = Math.sin(Math.min(1, sim.phaseTimerSec / 0.55) * Math.PI) * 0.22;
    sim.bobberY = ISLAND_SEA_LEVEL_Y + wave - dip;

    if (input.actionPressed) {
      sim.phase = 'escaped';
      sim.phaseTimerSec = 0;
      sim.failReason = 'early_hook';
      eventsOut.escapedNow = true;
      return;
    }

    if (sim.phaseTimerSec >= 0.62) {
      sim.phase = 'waiting';
      sim.phaseTimerSec = 0;
      sim.waitUntilNextEventSec = 0.85 + rng() * 1.15;
    }
    return;
  }

  if (sim.phase === 'bite') {
    const wave = ctx.getOceanWaveOffset(sim.bobberX, sim.bobberZ);
    sim.bobberY = ISLAND_SEA_LEVEL_Y + wave - 0.55;
    sim.biteRemainingSec -= safeDt;

    if (input.actionPressed) {
      const sp = sim.pendingCatch
        ? findCatchableSpecies(sim.pendingCatch.speciesId)
        : null;
      const startDist = sim.isKuroshioBottleHooked
        ? Math.max(9.0, Math.min(22.0, sim.castDistM))
        : Math.max(8.0, sim.castDistM);
      sim.fishDistanceM = startDist;
      sim.fishMaxDistanceM = sim.isKuroshioBottleHooked
        ? Math.max(startDist + 12.0, rod.maxCastM + 12.0)
        : Math.max(startDist + 8.0, rod.maxCastM + 10.0);
      sim.fishLateralOffsetM = 0;
      sim.fishStamina = 100;
      sim.lineTension = 32;
      sim.isThrashing = false;
      sim.thrashTimerSec = sim.isKuroshioBottleHooked
        ? 1.35
        : Math.max(0.85, 1.5 - (sp?.thrashFreq ?? 0.3) * 0.6);
      sim.slackTimerSec = 0;
      sim.sharkPassRolled = false;
      sim.phase = 'fighting';
      sim.phaseTimerSec = 0;
      eventsOut.hookSuccessNow = true;
      return;
    }

    if (sim.biteRemainingSec <= 0) {
      sim.phase = 'escaped';
      sim.phaseTimerSec = 0;
      sim.failReason = 'missed_bite';
      eventsOut.escapedNow = true;
    }
    return;
  }

  if (sim.phase === 'fighting') {
    const sp = sim.pendingCatch
      ? findCatchableSpecies(sim.pendingCatch.speciesId)
      : null;
    const isBottle = sim.isKuroshioBottleHooked;
    const strength = isBottle ? 1.45 : (sp?.fightStrength ?? 1.0);
    const thrashFreq = isBottle ? 0.44 : (sp?.thrashFreq ?? 0.35);

    // 封印ボトル戦は確定で沖合ホオジロザメ通過スリルを発生（通常魚は ★4/★5 のみ確率発生）
    if (isBottle) {
      if (!sim.sharkPassRolled && sim.phaseTimerSec >= 1.2) {
        sim.sharkPassRolled = true;
        sim.sharkThrillActive = true;
        sim.sharkThrillTimerSec = 5.8;
        eventsOut.sharkPassTriggeredNow = true;
      }
    } else if (
      !sim.sharkPassRolled &&
      sp &&
      sp.kind === 'fish' &&
      sp.rarity >= 4 &&
      sim.phaseTimerSec >= 1.4
    ) {
      sim.sharkPassRolled = true;
      const chance = sp.rarity >= 5 ? 0.42 : 0.24;
      if (rng() < chance) {
        sim.sharkThrillActive = true;
        sim.sharkThrillTimerSec = 5.5;
        eventsOut.sharkPassTriggeredNow = true;
      }
    }

    // 暴れ／落ち着きサイクル切替
    sim.thrashTimerSec -= safeDt;
    if (sim.thrashTimerSec <= 0) {
      sim.isThrashing = !sim.isThrashing;
      if (sim.isThrashing) {
        sim.thrashTimerSec = 0.9 + rng() * (0.9 + thrashFreq * 0.9);
        eventsOut.thrashStartedNow = true;
      } else {
        sim.thrashTimerSec = Math.max(1.2, 2.5 - thrashFreq * 0.9 + rng() * 0.9);
      }
    }

    const reeling = input.actionHeld;
    if (reeling) {
      sim.slackTimerSec = 0;
      sim.reelSpinAngle += safeDt * (sim.isThrashing ? 4.5 : 14.0);
      if (sim.isThrashing) {
        // 暴れている最中に巻くとテンション急上昇！
        const spike = (34.0 * strength) / rod.lineStrength;
        sim.lineTension += spike * safeDt;
        sim.fishDistanceM += Math.max(0.2, 0.85 * strength / rod.reelPower) * safeDt;
        eventsOut.dragWarnNow = true;
      } else {
        const pullSpeed = Math.max(
          1.4,
          (4.6 * rod.reelPower) / (0.65 + strength * 0.42),
        );
        sim.fishDistanceM = Math.max(0, sim.fishDistanceM - pullSpeed * safeDt);
        const calmTensionGain = isBottle
          ? (11.5 * strength) / Math.max(1.15, rod.lineStrength) - 8.5
          : (16.5 * strength) / rod.lineStrength - 8.5;
        sim.lineTension += calmTensionGain * safeDt;
        sim.lineTension = Math.max(22, sim.lineTension);
        sim.fishStamina = Math.max(0, sim.fishStamina - 14.0 * safeDt);
        eventsOut.reelTickNow = true;
      }
    } else {
      // リール停止時はテンション回復、ただし暴れ中は少し引き離される
      const cool = sim.isThrashing ? 11.0 : 32.0;
      sim.lineTension = Math.max(8, sim.lineTension - cool * safeDt);
      if (sim.isThrashing) {
        const driftOut = isBottle
          ? (1.45 * strength) / Math.max(1.15, rod.lineStrength)
          : (1.9 * strength) / rod.lineStrength;
        sim.fishDistanceM += Math.max(0.4, driftOut) * safeDt;
        sim.slackTimerSec = 0;
      } else {
        sim.slackTimerSec += safeDt;
      }
    }

    // 魚の左右への走り位置更新
    const swaySpeed = sim.isThrashing ? 4.2 : 1.5;
    const swayAmp = sim.isThrashing ? 2.4 + strength * 0.65 : 1.1;
    sim.fishLateralOffsetM +=
      (Math.sin(sim.phaseTimerSec * swaySpeed) * swayAmp - sim.fishLateralOffsetM) *
      Math.min(1, safeDt * 4.2);

    const yaw = spot.facingYaw + sim.aimYawOffset * 0.6;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    sim.bobberX = spot.standX + fx * sim.fishDistanceM + rx * sim.fishLateralOffsetM;
    sim.bobberZ = spot.standZ + fz * sim.fishDistanceM + rz * sim.fishLateralOffsetM;
    const wave = ctx.getOceanWaveOffset(sim.bobberX, sim.bobberZ);
    sim.bobberY =
      ISLAND_SEA_LEVEL_Y +
      wave +
      (sim.isThrashing ? Math.sin(sim.phaseTimerSec * 28) * 0.16 : -0.18);

    // 糸切れ判定（100%超過：封印ボトル戦では metal_jig をロストさせない親切保護）
    if (sim.lineTension >= 100) {
      sim.lineTension = 100;
      sim.phase = 'line_snapped';
      sim.phaseTimerSec = 0;
      sim.failReason = 'line_snap';
      sim.metalJigLost = sim.baitId === 'metal_jig' && !sim.isKuroshioBottleHooked;
      eventsOut.lineSnappedNow = true;
      return;
    }

    // バラシ判定（緩めすぎ or 糸が出きり）
    if (sim.slackTimerSec >= 4.2) {
      sim.phase = 'escaped';
      sim.phaseTimerSec = 0;
      sim.failReason = 'slack_escape';
      eventsOut.escapedNow = true;
      return;
    }
    if (sim.fishDistanceM >= sim.fishMaxDistanceM) {
      sim.phase = 'escaped';
      sim.phaseTimerSec = 0;
      sim.failReason = 'max_distance';
      eventsOut.escapedNow = true;
      return;
    }

    // 釣り上げ成功！
    if (sim.fishDistanceM <= 0.8) {
      sim.fishDistanceM = 0;
      sim.lineTension = 0;
      sim.isThrashing = false;
      sim.phase = 'caught_reveal';
      sim.phaseTimerSec = 0;
      eventsOut.caughtNow = true;
    }
  }
}
