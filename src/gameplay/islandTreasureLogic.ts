/**
 * PHASE 6-ISLAND1b: しおかぜじま「たからさがし（全8種）」および島環境音ミックスの純粋ロジックリーフモジュール。
 * - Three.js や他モジュールに一切依存しない（循環参照・TDZ ゼロ、Node 単体テスト直接実行可）。
 * - すべての座標は islandAreaConfig.ts の乾いた陸地・障害物回避済み地点と一致。
 */

export type IslandTreasureSpotId =
  | 'pier_info'
  | 'white_beach'
  | 'palm_forest'
  | 'lighthouse'
  | 'pirate_cove';

export type IslandTreasureVisualKind =
  | 'bottle'
  | 'conch'
  | 'pearl_clam'
  | 'gold_medal'
  | 'stone_tablet'
  | 'glass_orb'
  | 'compass'
  | 'king_chest';

export interface IslandTreasureDef {
  readonly id: string;
  readonly spotId: IslandTreasureSpotId;
  readonly spotLabel: string;
  readonly icon: string;
  readonly name: string;
  readonly shortDescription: string;
  readonly areaHint: string;
  readonly rewardYen: number;
  readonly isGrandPrize: boolean;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly visualKind: IslandTreasureVisualKind;
  readonly interactRadius: number;
  readonly inspectVerb: string;
}

export interface IslandTreasureSaveRecord {
  discoveredIds: string[];
  completionBonusClaimed: boolean;
}

export type TreasureSensorBand =
  | 'off'
  | 'complete'
  | 'idle'
  | 'far'
  | 'close'
  | 'very_close';

export interface TreasureSensorState {
  readonly enabled: boolean;
  readonly band: TreasureSensorBand;
  readonly nearestId: string | null;
  readonly nearestDistanceMeters: number | null;
  readonly blinkHz: number;
  readonly sonarIntervalSec: number;
  readonly showSparkle: boolean;
  readonly statusLabel: string;
  readonly discoveredCount: number;
  readonly totalCount: number;
}

export interface TreasureDiscoveryOutcome {
  readonly newlyDiscovered: boolean;
  readonly treasure: IslandTreasureDef | null;
  readonly itemRewardYen: number;
  readonly completionBonusYen: number;
  readonly totalRewardYen: number;
  readonly justCompletedAll: boolean;
  readonly nextState: IslandTreasureSaveRecord;
}

export interface IslandAmbientMix {
  surfWeight: number;
  windWeight: number;
  birdWeight: number;
}

export interface IslandTreasureNpcHint {
  readonly isAllComplete: boolean;
  readonly targetSpotLabel: string | null;
  readonly hintText: string;
}

export const ISLAND_TREASURE_NORMAL_REWARD_YEN = 200;
export const ISLAND_TREASURE_GRAND_REWARD_YEN = 500;
export const ISLAND_TREASURE_COMPLETION_BONUS_YEN = 1000;

/**
 * 全8種のたからものカタログ（5スポットへバランス良く分散）。
 * - さんばし＆あんないじょ: 1種
 * - しろすな ビーチ: 2種
 * - ヤシの もり: 2種
 * - しおかぜ とうだい: 1種
 * - かいぞくの いりえ: 2種（目玉の「でんせつの かいぞくおうの たからばこ」含む）
 */
export const ISLAND_TREASURE_CATALOG: readonly IslandTreasureDef[] = [
  {
    id: 'treasure_pier_bottle',
    spotId: 'pier_info',
    spotLabel: 'さんばし・あんないじょ',
    icon: '🍾',
    name: 'ふるい こうかいちずの ボトル',
    shortDescription: 'むかしの ふなのりが うみに ながした ちず が はいった ガラスの ボトル だよ。',
    areaHint: 'さんばし から きて、しまの あんないじょ の うしろ や よこ を さがしてみよう！',
    rewardYen: ISLAND_TREASURE_NORMAL_REWARD_YEN,
    isGrandPrize: false,
    x: -25.4,
    z: 24.4,
    yaw: 0.4,
    visualKind: 'bottle',
    interactRadius: 2.8,
    inspectVerb: 'たからを しらべる',
  },
  {
    id: 'treasure_beach_conch',
    spotId: 'white_beach',
    spotLabel: 'しろすな ビーチ',
    icon: '🐚',
    name: 'にじいろの ほらがい',
    shortDescription: 'たいよう に てらされる と にじいろ に きらきら ひかる ふしぎな ほらがい だよ。',
    areaHint: 'しろすな ビーチ の にし側、パラソル の ちかく の すなはま を みてみよう！',
    rewardYen: ISLAND_TREASURE_NORMAL_REWARD_YEN,
    isGrandPrize: false,
    x: -10.4,
    z: 31.8,
    yaw: -0.35,
    visualKind: 'conch',
    interactRadius: 2.8,
    inspectVerb: 'たからを しらべる',
  },
  {
    id: 'treasure_beach_pearl',
    spotId: 'white_beach',
    spotLabel: 'しろすな ビーチ',
    icon: '🦪',
    name: 'ひかる しんじゅの かい',
    shortDescription: 'しろくて まるい おおきな しんじゅ が やさしく ひかる たから の かいがら だよ。',
    areaHint: 'しろすな ビーチ の いちばん ひがし側 の すなはま を たんけん してみよう！',
    rewardYen: ISLAND_TREASURE_NORMAL_REWARD_YEN,
    isGrandPrize: false,
    x: 25.2,
    z: 30.8,
    yaw: 2.1,
    visualKind: 'pearl_clam',
    interactRadius: 2.8,
    inspectVerb: 'たからを しらべる',
  },
  {
    id: 'treasure_forest_medal',
    spotId: 'palm_forest',
    spotLabel: 'ヤシの もり',
    icon: '🏅',
    name: 'みなみのしまの きんのメダル',
    shortDescription: 'たいよう と ヤシの き が ほられた、まぶしい きんいろ の こだい メダル だよ。',
    areaHint: 'しまの まんなか、ヤシの もり の にし側 の こかげ を さがしてみよう！',
    rewardYen: ISLAND_TREASURE_NORMAL_REWARD_YEN,
    isGrandPrize: false,
    x: -16.5,
    z: 2.5,
    yaw: 0.8,
    visualKind: 'gold_medal',
    interactRadius: 2.8,
    inspectVerb: 'たからを しらべる',
  },
  {
    id: 'treasure_forest_tablet',
    spotId: 'palm_forest',
    spotLabel: 'ヤシの もり',
    icon: '🪨',
    name: 'こだいの せきばんのかけら',
    shortDescription: 'しおかぜじま の ひみつ が きざまれた、きんいろ の もよう が ある いし だ よ。',
    areaHint: 'ヤシの もり の ひがし側、とうだい へ の みち の ちかく を あるいてみよう！',
    rewardYen: ISLAND_TREASURE_NORMAL_REWARD_YEN,
    isGrandPrize: false,
    x: 15.8,
    z: -9.8,
    yaw: -0.6,
    visualKind: 'stone_tablet',
    interactRadius: 2.8,
    inspectVerb: 'たからを しらべる',
  },
  {
    id: 'treasure_lighthouse_orb',
    spotId: 'lighthouse',
    spotLabel: 'しおかぜ とうだい',
    icon: '🔮',
    name: 'とうだいの ガラスだま',
    shortDescription: 'あおい うみ の いろ を とじこめた みたいな、あみつき の ガラス うきだま だよ。',
    areaHint: 'きた の たかだい、「しおかぜ とうだい」の にし側 を ぐるっと まわってみよう！',
    rewardYen: ISLAND_TREASURE_NORMAL_REWARD_YEN,
    isGrandPrize: false,
    x: -6.0,
    z: -42.5,
    yaw: 1.2,
    visualKind: 'glass_orb',
    interactRadius: 2.8,
    inspectVerb: 'たからを しらべる',
  },
  {
    id: 'treasure_cove_compass',
    spotId: 'pirate_cove',
    spotLabel: 'かいぞくの いりえ',
    icon: '🧭',
    name: 'かいぞくの コンパス',
    shortDescription: 'いつでも たから の ほうこう を さす と いわれる しんちゅう の コンパス だよ。',
    areaHint: '「いわの もん」を くぐって「かいぞくの いりえ」の みなみ側 を さがしてみよう！',
    rewardYen: ISLAND_TREASURE_NORMAL_REWARD_YEN,
    isGrandPrize: false,
    x: 38.2,
    z: 6.2,
    yaw: -1.1,
    visualKind: 'compass',
    interactRadius: 2.8,
    inspectVerb: 'たからを しらべる',
  },
  {
    id: 'treasure_cove_king_chest',
    spotId: 'pirate_cove',
    spotLabel: 'かいぞくの いりえ',
    icon: '👑',
    name: 'でんせつの かいぞくおうの たからばこ',
    shortDescription: 'かいぞくおう が のこした いちばん おおきな たからばこ！ きんか が ぎっしり！',
    areaHint: '「かいぞくの いりえ」の いちばん おく に ある、いし の だいざ の うえ だよ！',
    rewardYen: ISLAND_TREASURE_GRAND_REWARD_YEN,
    isGrandPrize: true,
    x: 44.5,
    z: 2.0,
    yaw: -Math.PI * 0.5,
    visualKind: 'king_chest',
    interactRadius: 3.15,
    inspectVerb: 'たからばこを あける',
  },
];

export const VALID_ISLAND_TREASURE_IDS: ReadonlySet<string> = new Set(
  ISLAND_TREASURE_CATALOG.map((t) => t.id),
);

export const ISLAND_TREASURE_TOTAL_COUNT = ISLAND_TREASURE_CATALOG.length;

export function createDefaultIslandTreasureSave(): IslandTreasureSaveRecord {
  return {
    discoveredIds: [],
    completionBonusClaimed: false,
  };
}

/**
 * 旧セーブデータ（欠損）や破損値・重複ID・未知IDを例外なく正規化する後方互換パーサー。
 */
export function sanitizeIslandTreasureSave(
  raw: unknown,
): IslandTreasureSaveRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultIslandTreasureSave();
  }
  const obj = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const discoveredIds: string[] = [];
  if (Array.isArray(obj.discoveredIds)) {
    for (let i = 0; i < obj.discoveredIds.length; i += 1) {
      const candidate = obj.discoveredIds[i];
      if (
        typeof candidate === 'string' &&
        VALID_ISLAND_TREASURE_IDS.has(candidate) &&
        !seen.has(candidate)
      ) {
        seen.add(candidate);
        discoveredIds.push(candidate);
      }
    }
  }
  const completionBonusClaimed =
    obj.completionBonusClaimed === true &&
    discoveredIds.length >= ISLAND_TREASURE_TOTAL_COUNT;
  return {
    discoveredIds,
    completionBonusClaimed,
  };
}

export function findIslandTreasureById(id: string): IslandTreasureDef | null {
  for (let i = 0; i < ISLAND_TREASURE_CATALOG.length; i += 1) {
    if (ISLAND_TREASURE_CATALOG[i].id === id) {
      return ISLAND_TREASURE_CATALOG[i];
    }
  }
  return null;
}

/**
 * 距離連動「たからセンサー」の反応段階・点滅周期・ソナー間隔を算出する。
 * - 全8種発見済み: 自動静穏化（'complete' / 「ぜんぶ みつけたよ！」）
 * - 28m〜16m: 'far'（青緑ゆっくり点滅＋低めソナー音）
 * - 16m〜6m: 'close'（黄色中速点滅＋中音ソナー音）
 * - 6m以内: 'very_close'（金色高速点滅＋きらめき音＆光パーティクル）
 */
export function evaluateTreasureSensor(
  playerX: number,
  playerZ: number,
  discoveredIds: readonly string[],
  sensorEnabled: boolean,
): TreasureSensorState {
  const discoveredSet = new Set(discoveredIds);
  let discoveredCount = 0;
  let nearest: IslandTreasureDef | null = null;
  let nearestDist = Infinity;

  for (let i = 0; i < ISLAND_TREASURE_CATALOG.length; i += 1) {
    const t = ISLAND_TREASURE_CATALOG[i];
    if (discoveredSet.has(t.id)) {
      discoveredCount += 1;
      continue;
    }
    const d = Math.hypot(playerX - t.x, playerZ - t.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = t;
    }
  }

  const totalCount = ISLAND_TREASURE_CATALOG.length;
  if (discoveredCount >= totalCount || nearest === null) {
    return {
      enabled: sensorEnabled,
      band: 'complete',
      nearestId: null,
      nearestDistanceMeters: null,
      blinkHz: 0,
      sonarIntervalSec: 0,
      showSparkle: false,
      statusLabel: 'ぜんぶ みつけたよ！',
      discoveredCount,
      totalCount,
    };
  }

  if (!sensorEnabled) {
    return {
      enabled: false,
      band: 'off',
      nearestId: null,
      nearestDistanceMeters: null,
      blinkHz: 0,
      sonarIntervalSec: 0,
      showSparkle: false,
      statusLabel: 'センサー OFF',
      discoveredCount,
      totalCount,
    };
  }

  const roundedDist = Math.round(nearestDist * 10) / 10;
  if (nearestDist <= 6.0) {
    return {
      enabled: true,
      band: 'very_close',
      nearestId: nearest.id,
      nearestDistanceMeters: roundedDist,
      blinkHz: 4.2,
      sonarIntervalSec: 0.55,
      showSparkle: true,
      statusLabel: 'すぐそこ！',
      discoveredCount,
      totalCount,
    };
  }
  if (nearestDist <= 16.0) {
    return {
      enabled: true,
      band: 'close',
      nearestId: nearest.id,
      nearestDistanceMeters: roundedDist,
      blinkHz: 2.0,
      sonarIntervalSec: 1.15,
      showSparkle: false,
      statusLabel: 'ちかい！',
      discoveredCount,
      totalCount,
    };
  }
  if (nearestDist <= 28.0) {
    return {
      enabled: true,
      band: 'far',
      nearestId: nearest.id,
      nearestDistanceMeters: roundedDist,
      blinkHz: 0.95,
      sonarIntervalSec: 2.1,
      showSparkle: false,
      statusLabel: 'とおい はんのう',
      discoveredCount,
      totalCount,
    };
  }

  return {
    enabled: true,
    band: 'idle',
    nearestId: nearest.id,
    nearestDistanceMeters: roundedDist,
    blinkHz: 0,
    sonarIntervalSec: 0,
    showSparkle: false,
    statusLabel: 'さがしてみよう',
    discoveredCount,
    totalCount,
  };
}

/**
 * 至近距離（各宝物の interactRadius 以内）で未発見かつ最も近い宝物を返す。
 */
export function findNearbyInspectableTreasure(
  playerX: number,
  playerZ: number,
  discoveredIds: readonly string[],
): IslandTreasureDef | null {
  const discoveredSet = new Set(discoveredIds);
  let best: IslandTreasureDef | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < ISLAND_TREASURE_CATALOG.length; i += 1) {
    const t = ISLAND_TREASURE_CATALOG[i];
    if (discoveredSet.has(t.id)) continue;
    const d = Math.hypot(playerX - t.x, playerZ - t.z);
    if (d <= t.interactRadius && d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

/**
 * 宝物発見時の状態遷移と報酬計算（二重報酬・コンプリートボーナス二重付与を厳格防止）。
 */
export function discoverIslandTreasure(
  currentState: IslandTreasureSaveRecord,
  treasureId: string,
): TreasureDiscoveryOutcome {
  const safeState = sanitizeIslandTreasureSave(currentState);
  const treasure = findIslandTreasureById(treasureId);
  if (!treasure) {
    return {
      newlyDiscovered: false,
      treasure: null,
      itemRewardYen: 0,
      completionBonusYen: 0,
      totalRewardYen: 0,
      justCompletedAll: false,
      nextState: safeState,
    };
  }

  if (safeState.discoveredIds.includes(treasure.id)) {
    return {
      newlyDiscovered: false,
      treasure,
      itemRewardYen: 0,
      completionBonusYen: 0,
      totalRewardYen: 0,
      justCompletedAll: false,
      nextState: safeState,
    };
  }

  const nextDiscovered = [...safeState.discoveredIds, treasure.id];
  const isNowAllComplete = nextDiscovered.length >= ISLAND_TREASURE_TOTAL_COUNT;
  const shouldAwardCompletionBonus =
    isNowAllComplete && !safeState.completionBonusClaimed;
  const itemRewardYen = treasure.rewardYen;
  const completionBonusYen = shouldAwardCompletionBonus
    ? ISLAND_TREASURE_COMPLETION_BONUS_YEN
    : 0;

  return {
    newlyDiscovered: true,
    treasure,
    itemRewardYen,
    completionBonusYen,
    totalRewardYen: itemRewardYen + completionBonusYen,
    justCompletedAll: shouldAwardCompletionBonus,
    nextState: {
      discoveredIds: nextDiscovered,
      completionBonusClaimed:
        safeState.completionBonusClaimed || shouldAwardCompletionBonus,
    },
  };
}

const NPC_ROLE_PREFERRED_SPOT: Readonly<Record<string, IslandTreasureSpotId>> = {
  island_guide: 'pier_info',
  island_tourist_pier: 'pier_info',
  island_tourist_beach_a: 'white_beach',
  island_tourist_beach_b: 'white_beach',
  island_tourist_lighthouse: 'lighthouse',
  island_tourist_trail: 'palm_forest',
};

/**
 * 島の案内所係員・観光客 NPC 向けの未発見宝物ヒント台詞（全発見時は祝福メッセージ）を生成する。
 */
export function buildIslandTreasureNpcHint(
  npcRole: string,
  discoveredIds: readonly string[],
): IslandTreasureNpcHint {
  const discoveredSet = new Set(discoveredIds);
  const remaining: IslandTreasureDef[] = [];
  for (let i = 0; i < ISLAND_TREASURE_CATALOG.length; i += 1) {
    const t = ISLAND_TREASURE_CATALOG[i];
    if (!discoveredSet.has(t.id)) {
      remaining.push(t);
    }
  }

  if (remaining.length === 0) {
    return {
      isAllComplete: true,
      targetSpotLabel: null,
      hintText:
        'すごい！ しおかぜじま の たからもの を ぜんぶ 8こ みつけたんだね！ きみは りっぱな だいぼうけんか だよ！',
    };
  }

  const preferredSpot = NPC_ROLE_PREFERRED_SPOT[npcRole];
  const preferredItem = preferredSpot
    ? remaining.find((item) => item.spotId === preferredSpot)
    : undefined;
  const pick = preferredItem ?? remaining[0];

  return {
    isAllComplete: false,
    targetSpotLabel: pick.spotLabel,
    hintText: `そういえば「${pick.spotLabel}」の あたりに たから が かくれてる うわさ だよ！ ヒント：${pick.areaHint}（のこり ${remaining.length}こ）`,
  };
}

/**
 * プレイヤーの島内位置から波音・海風・ウミネコ鳴き声の軽量ミックス比率（0..1）を算出する。
 * - 砂浜・桟橋付近: 波音強め
 * - ヤシの森・灯台高台: 海風と鳥の声強め
 */
export function computeIslandAmbientMix(
  playerX: number,
  playerZ: number,
  groundY: number,
  out?: IslandAmbientMix,
): IslandAmbientMix {
  // 高台（灯台 Y≈8.2m）度合い
  const highFactor = Math.max(0, Math.min(1, (groundY - 2.2) / 5.5));
  // 砂浜・桟橋近接度合い（南側 Z>20 または桟橋）
  const beachNear = Math.max(0, Math.min(1, (playerZ - 14.0) / 20.0));
  const pierNear =
    playerX >= -42.0 && playerX <= -24.0 && playerZ >= 26.0 ? 1.0 : 0.0;
  const coveNear = Math.max(
    0,
    Math.min(1, 1.0 - Math.hypot(playerX - 44.0, playerZ - 2.0) / 18.0),
  );
  const shoreFocus = Math.max(beachNear, pierNear, coveNear * 0.78);
  // ヤシの森（中央 X∈[-24,24], Z∈[-20,18]）度合い
  const forestDist = Math.hypot(playerX * 0.9, playerZ - 2.0);
  const forestFocus = Math.max(0, Math.min(1, 1.0 - forestDist / 26.0));

  const surfWeight = Math.max(
    0.26,
    Math.min(1.0, 0.42 + shoreFocus * 0.56 - highFactor * 0.24 - forestFocus * 0.14),
  );
  const windWeight = Math.max(
    0.22,
    Math.min(1.0, 0.28 + highFactor * 0.68 + forestFocus * 0.34),
  );
  const birdWeight = Math.max(
    0.28,
    Math.min(1.0, 0.36 + highFactor * 0.56 + forestFocus * 0.48),
  );

  if (out) {
    out.surfWeight = surfWeight;
    out.windWeight = windWeight;
    out.birdWeight = birdWeight;
    return out;
  }
  return { surfWeight, windWeight, birdWeight };
}
