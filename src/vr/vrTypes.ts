/**
 * PHASE 7-ZF1: ZERO FRONTIER 共通型定義・配置定数・契約インターフェース（純粋 TypeScript リーフモジュール）。
 * - Three.js・DOM・他モジュールへの実行時依存ゼロ（循環参照・TDZ 完全ゼロ、Node --experimental-strip-types 対応）。
 * - すべての VR モジュール（vrPbrTextures / vrArenaFacility / vrStageEnvironment / vrSafetyGuard / vrSessionManager / UI）は
 *   このファイルの型・座標・定数を単一ソースとして参照する。
 */

export type VrScenePhase =
  | 'city'
  | 'lobby'
  | 'briefing'
  | 'stage'
  | 'result'
  | 'returning';

export type VrAccessMode = 'disabled' | 'family' | 'action';

export type VrStageId =
  | 'practice_abstract'
  | 'chapter1_lab'
  | 'chapter1_boss_atlas'
  | 'sector02_cyber_takeshiba';

export type VrActionKind =
  | 'move'
  | 'interact_terminal'
  | 'basic_attack'
  | 'dodge_counter'
  | 'skill'
  | 'equip_item'
  | 'pause';

export type VrTargetKind =
  | 'none'
  | 'vr_terminal'
  | 'vr_dummy'
  | 'vr_drone'
  | 'city_npc'
  | 'city_vehicle'
  | 'city_building';

export type VrResultOutcome = 'clear' | 'failed' | 'aborted';

export type VrActionDenyReason =
  | 'ok'
  | 'inactive_phase'
  | 'stale_run_id'
  | 'mode_disabled'
  | 'mode_restricted'
  | 'forbidden_city_target'
  | 'invalid_stage';

export interface VrActionCheckInput {
  readonly phase: VrScenePhase;
  readonly activeRunId: number;
  readonly eventRunId: number;
  readonly accessMode: VrAccessMode;
  readonly stageId: VrStageId | null;
  readonly action: VrActionKind;
  readonly targetKind: VrTargetKind;
}

export interface VrActionCheckResult {
  readonly allowed: boolean;
  readonly reason: VrActionDenyReason;
}

export interface VrStageEntryCheckResult {
  readonly allowed: boolean;
  readonly reason:
    | 'ok'
    | 'mode_disabled'
    | 'requires_action_mode'
    | 'invalid_stage';
}

export interface VrDirectEntryCheckResult {
  readonly attemptedVrBypass: boolean;
  readonly allowed: boolean;
  readonly blockedReason: string | null;
  readonly fallbackArea: 'city' | 'takeshiba' | null;
  readonly fallbackSpot: 'vr_arena' | null;
}

export interface GuardianMathChallenge {
  readonly id: string;
  readonly questionText: string;
  readonly expectedAnswer: number;
  readonly choices: readonly number[];
}

export type VrDiverRank =
  | 'UNRANKED'
  | 'RANK_E'
  | 'RANK_D'
  | 'RANK_C'
  | 'RANK_B'
  | 'RANK_A'
  | 'RANK_S';

export type VrZCardRarity = 'N' | 'R' | 'SR' | 'SSR' | 'LEGEND';

export type VrZCardId =
  | 'pulse_accelerator'
  | 'aegis_reflect'
  | 'tri_missile_pod'
  | 'thunder_phantom'
  | 'plasma_blade_kai'
  | 'chrono_distortion'
  | 'atlas_buster'
  | 'zero_infinity';

export type VrSpecialMoveId =
  | 'zero_nova'
  | 'tri_missile'
  | 'plasma_blade'
  | 'atlas_buster';

export interface VrPendingCardDrop {
  readonly dropId: string;
  readonly cardId: VrZCardId;
  readonly rarity: VrZCardRarity;
}

export interface VrZCardDef {
  readonly id: VrZCardId;
  readonly rarity: VrZCardRarity;
  readonly nameJa: string;
  readonly codeName: string;
  readonly issueCostZc: number;
  readonly sellPriceYen: number;
  /** null の場合はショップ非売品（LEGEND ドロップ限定） */
  readonly buyPriceYen: number | null;
  readonly icon: string;
  readonly accentColor: string;
  readonly effectSummaryJa: string;
  readonly detailJa: string;
  readonly specialMoveId?: Exclude<VrSpecialMoveId, 'zero_nova'>;
}

export const VR_ZCARD_MAX_PENDING_DROPS = 40;

export const VR_ZCARD_CATALOG: readonly VrZCardDef[] = [
  {
    id: 'pulse_accelerator',
    rarity: 'N',
    nameJa: 'パルス・アクセラレータ',
    codeName: 'PULSE ACCEL',
    issueCostZc: 100,
    sellPriceYen: 500,
    buyPriceYen: 1500,
    icon: '⚡',
    accentColor: '#38bdf8',
    effectSummaryJa: '連射速度 +25% ＆ パルス弾速 +20%',
    detailJa:
      '通常パルスの発射間隔を 20% 短縮し弾速を 20% 引き上げる高速射撃チューニングチップ。',
  },
  {
    id: 'aegis_reflect',
    rarity: 'R',
    nameJa: 'イージス・リフレクト',
    codeName: 'AEGIS REFLECT',
    issueCostZc: 250,
    sellPriceYen: 2000,
    buyPriceYen: 5000,
    icon: '🛡️',
    accentColor: '#34d399',
    effectSummaryJa: '反転受付 +0.06秒 ＆ 被ダメージ 25% 軽減',
    detailJa:
      'PERFECT/GOOD の反転受付ウィンドウを +0.06秒 拡張し、万一の被弾ダメージも 25% 軽減する防衛ユニット。',
  },
  {
    id: 'tri_missile_pod',
    rarity: 'R',
    nameJa: 'トライ・ミサイルポッド',
    codeName: 'TRI MISSILE',
    issueCostZc: 250,
    sellPriceYen: 2000,
    buyPriceYen: 5000,
    icon: '🚀',
    accentColor: '#22d3ee',
    effectSummaryJa: 'とくしゅ換装：3連追尾ホーミングミサイル',
    detailJa:
      '「とくしゅ」がロック対象・最寄り敵を自動追尾する 3連ホーミングミサイル（着弾爆発付き）へ変化！',
    specialMoveId: 'tri_missile',
  },
  {
    id: 'thunder_phantom',
    rarity: 'SR',
    nameJa: 'サンダー・ファントム',
    codeName: 'THUNDER PHANTOM',
    issueCostZc: 600,
    sellPriceYen: 8000,
    buyPriceYen: 20000,
    icon: '🌩️',
    accentColor: '#a78bfa',
    effectSummaryJa: '回避距離 1.4倍 ＆ 感電スロー残像リング展開',
    detailJa:
      '回避ステップ距離が 1.4倍 に伸び、通過地点へ敵速度 0.65倍＆継続ダメージの感電残像リングを展開する。',
  },
  {
    id: 'plasma_blade_kai',
    rarity: 'SR',
    nameJa: 'プラズマ・ブレード改',
    codeName: 'PLASMA BLADE',
    issueCostZc: 600,
    sellPriceYen: 8000,
    buyPriceYen: 20000,
    icon: '⚔️',
    accentColor: '#c084fc',
    effectSummaryJa: 'とくしゅ換装：高速突進＋広範囲プラズマ斬撃',
    detailJa:
      '「とくしゅ」が敵へ高速突進して広範囲を薙ぎ払う高火力光のブレード斬撃（3.5秒強ひるみ）へ変化！',
    specialMoveId: 'plasma_blade',
  },
  {
    id: 'chrono_distortion',
    rarity: 'SSR',
    nameJa: 'クロノ・ディストーション',
    codeName: 'CHRONO DISTORT',
    issueCostZc: 1500,
    sellPriceYen: 45000,
    buyPriceYen: 98000,
    icon: '⏳',
    accentColor: '#fbbf24',
    effectSummaryJa: '反転で敵全体 2.5秒スロー(0.4x) ＋ 次弾 貫通2.0倍',
    detailJa:
      '反転成功で周囲の敵全員を 2.5秒間 0.40倍 スロー化し、次の射撃 1発が必ず貫通クリティカル（威力 2.0倍）になる。',
  },
  {
    id: 'atlas_buster',
    rarity: 'SSR',
    nameJa: 'アトラス・バスター',
    codeName: 'ATLAS BUSTER',
    issueCostZc: 1500,
    sellPriceYen: 45000,
    buyPriceYen: 98000,
    icon: '☄️',
    accentColor: '#f59e0b',
    effectSummaryJa: 'とくしゅ換装：前方極太貫通レーザーキャノン',
    detailJa:
      '「とくしゅ」が前方直線上のすべての敵を貫く多層極太レーザーキャノン（特大火力＋強シェイク）へ変化！',
    specialMoveId: 'atlas_buster',
  },
  {
    id: 'zero_infinity',
    rarity: 'LEGEND',
    nameJa: 'ゼロ・インフィニティ',
    codeName: 'ZERO INFINITY',
    issueCostZc: 3000,
    sellPriceYen: 120000,
    buyPriceYen: null,
    icon: '🌌',
    accentColor: '#67e8f9',
    effectSummaryJa: '限定白銀×虹シアンVRスーツ ＋ 反転で即100%＆自動追撃2発',
    detailJa:
      '白銀×虹シアン発光の限定VRスーツを解放！さらに反転成功でエネルギー即 100% チャージ＆自動追撃弾 2発を発射。',
  },
] as const;

export interface ZeroFrontierEconomyState {
  zc: number;
  ownedCards: Record<string, number>;
  pendingDrops: VrPendingCardDrop[];
  equippedCardIds: VrZCardId[];
}

export interface VrCombatRewardGrant {
  readonly zcEarned: number;
  readonly firstClearBonusZc: number;
  readonly blazeBonusZc?: number;
  readonly totalZcEarned: number;
  readonly droppedCards: readonly VrPendingCardDrop[];
}

export interface ZeroFrontierDiverProfile {
  diverRank: VrDiverRank;
  bestScore: number;
  clearCount: number;
  totalReversals: number;
  hasSeenSector01Intro: boolean;
  /** PR #4: ATLAS-01 ボス戦最速撃破タイム（秒・未撃破時 null）＆撃破回数・初回通信済みフラグ */
  fastestAtlasSec: number | null;
  atlasClearCount: number;
  hasSeenBossAtlasIntro: boolean;
  /** PR #6: SECTOR-02 本戦最速撃破タイム（秒・未クリア時 null）＆クリア回数・初回通信済み・BLAZE記録撃破フラグ */
  fastestSector02Sec: number | null;
  sector02ClearCount: number;
  hasSeenSector02Intro: boolean;
  beatBlazeRecord: boolean;
  /** PR #8: 前回の世界順位（旧セーブ互換オプショナル） */
  lastWorldRank?: number | null;
}

export interface VrOfficialRankingNpcEntry {
  readonly rank: number;
  readonly id: string;
  readonly nameJa: string;
  readonly callsign: string;
  readonly score: number;
  readonly styleJa: string;
  readonly diverRankLabel: string;
  readonly titleJa: string;
  readonly prizeYenBillions: number;
  readonly prizeLabelJa: string;
  readonly sponsors: readonly string[];
  readonly legendEpisodeJa: string;
  readonly isGatekeeper?: boolean;
}

export interface VrGlobalDiverPopulationInfo {
  readonly totalDivers: number;
  readonly dailyNewDivers: number;
  readonly formattedHeaderJa: string;
}

export interface VrWorldRankStats {
  readonly worldRank: number | null;
  readonly totalDivers: number;
  readonly dailyNewDivers: number;
  readonly topPercent: number | null;
  readonly topPercentLabelJa: string;
  readonly nextMilestoneRank: number | null;
  readonly scoreNeededForNextMilestone: number;
  readonly nextMilestoneLabelJa: string;
  readonly inTop100: boolean;
}

export interface VrRankingBoardRow {
  readonly rank: number | null;
  readonly rankLabelJa: string;
  readonly nameJa: string;
  readonly callsign: string;
  readonly score: number | null;
  readonly styleJa: string;
  readonly diverRankLabel: string;
  readonly isPlayer: boolean;
  readonly inTop100: boolean;
  readonly id?: string;
  readonly titleJa?: string;
  readonly prizeLabelJa?: string;
  readonly sponsors?: readonly string[];
  readonly legendEpisodeJa?: string;
  readonly isGatekeeper?: boolean;
  readonly topPercentLabelJa?: string;
  readonly nextMilestoneLabelJa?: string;
}

export interface VrDiverProgressionSummary {
  readonly previousRank: VrDiverRank;
  readonly newRank: VrDiverRank;
  readonly promotedToRankE: boolean;
  readonly promotedToRankD?: boolean;
  readonly promotedToRankC?: boolean;
  readonly unlockedEquipSlotCount?: number;
  readonly previousProvisionalRank: number | null;
  readonly newProvisionalRank: number | null;
  readonly rankImprovedBy: number;
  readonly isNewBestScore: boolean;
  readonly isNewFastestAtlas?: boolean;
  readonly fastestAtlasSec?: number | null;
  readonly isNewFastestSector02?: boolean;
  readonly fastestSector02Sec?: number | null;
  readonly beatBlazeRecordThisRun?: boolean;
  readonly blazeTargetSec?: number;
  readonly totalGlobalDivers?: number;
  readonly overtakenDiversCount?: number;
  readonly worldRankTopPercentLabelJa?: string;
  readonly nextMilestoneLabelJa?: string;
}

export const VR_OFFICIAL_TOP_RANKERS: readonly VrOfficialRankingNpcEntry[] = [
  {
    rank: 1,
    id: 'ranker_zero_kamishiro',
    nameJa: 'カミシロ・レン',
    callsign: 'ZERO',
    score: 98500,
    styleJa: 'ノーダメージ反転の絶対王者',
    diverRankLabel: 'RANK S',
    titleJa: '絶対王者 // 伝説のパイオニア',
    prizeYenBillions: 420,
    prizeLabelJa: '生涯獲得賞金 420 億円',
    sponsors: ['HYPERION DYNAMICS', 'TOKYO QUANTUM'],
    legendEpisodeJa:
      '世界 2,000 万人の頂点に君臨する絶対王者。世界決勝戦は同時視聴 8,000 万人を記録し、電脳竹芝をノーダメージ 01:42 で制覇。伝説の LEGEND カードを世界で唯一自力発掘した男。',
  },
  {
    rank: 2,
    id: 'ranker_blaze_minato',
    nameJa: 'ミナト・アカリ',
    callsign: 'BLAZE',
    score: 89200,
    styleJa: '高速突撃＆ブレードの女王',
    diverRankLabel: 'RANK S-',
    titleJa: '最年少 200 億突破 // 高速機動の女王',
    prizeYenBillions: 265,
    prizeLabelJa: '生涯獲得賞金 265 億円',
    sponsors: ['AERO-FLUX', 'CYBER TAKESHIBA CORP'],
    legendEpisodeJa:
      '史上最年少で獲得賞金 200 億円を突破した高速機動の女王。電脳竹芝の公式基準タイム 03:00 の保持者であり、彼女の愛用カスタム Z-カードは現実のオークションで 3 億円の値がついた。',
  },
  {
    rank: 3,
    id: 'ranker_aegis_kurogane',
    nameJa: 'クロガネ・テツ',
    callsign: 'AEGIS',
    score: 81400,
    styleJa: 'PERFECT 反転無傷の鉄壁防衛',
    diverRankLabel: 'RANK A+',
    titleJa: '鉄壁の守護神 // 完全防御マイスター',
    prizeYenBillions: 188,
    prizeLabelJa: '生涯獲得賞金 188 億円',
    sponsors: ['KUROGANE HEAVY IND.', 'NEO-SHIELD'],
    legendEpisodeJa:
      'あらゆる猛攻を PERFECT 反転だけで無傷突破する『鉄壁の守護神』。彼のシグネチャーモデル Z-カードは発売 3 秒で全世界完売。',
  },
  {
    rank: 100,
    id: 'ranker_gatekeeper_tachibana',
    nameJa: 'タチバナ',
    callsign: 'GATEKEEPER',
    score: 38000,
    styleJa: '攻守完璧なプロリーグの門番',
    diverRankLabel: 'RANK A',
    titleJa: 'メジャープロ契約圏内の門番',
    prizeYenBillions: 12,
    prizeLabelJa: '年間スポンサー契約 12 億円',
    sponsors: ['BAYSIDE TELECOM'],
    legendEpisodeJa:
      '世界登録 2,000 万人超の上位 0.0005%——ここから先がメジャープロ契約圏内。街の誰もが名前を知る『プロリーグの門番』。',
    isGatekeeper: true,
  },
] as const;

export const VR_LEGENDARY_RANKERS: readonly VrOfficialRankingNpcEntry[] =
  VR_OFFICIAL_TOP_RANKERS;

export interface ZeroFrontierSaveRecord {
  accessMode: VrAccessMode;
  guardianUnlocked: boolean;
  totalDives: number;
  unlockedPracticeClear: boolean;
  bestPracticeScore: number;
  bestPracticeTimeMs: number | null;
  chapter1Cleared: boolean;
  /** UPGRADE-ZF1-STORY-FLOW-AND-RANKING: 後方互換オプショナル永続化フィールド */
  diverRank?: VrDiverRank;
  bestScore?: number;
  clearCount?: number;
  totalReversals?: number;
  hasSeenSector01Intro?: boolean;
  /** UPGRADE-ZF3-ZCARD-AND-DUAL-ECONOMY: 二層経済・Z-カード後方互換オプショナル永続化フィールド */
  zc?: number;
  ownedCards?: Record<string, number>;
  pendingDrops?: VrPendingCardDrop[];
  equippedCardIds?: string[];
  /** PHASE-7-ZF3-BOSS-ATLAS01: ボス戦最速撃破タイム・撃破回数後方互換オプショナルフィールド */
  fastestAtlasSec?: number | null;
  atlasClearCount?: number;
  hasSeenBossAtlasIntro?: boolean;
  /** PHASE-8-ZF4B-SECTOR02-BATTLE-AND-RANKC: 第2章本戦最速記録・クリア回数・初回通信・BLAZE記録撃破後方互換オプショナルフィールド */
  fastestSector02Sec?: number | null;
  sector02ClearCount?: number;
  hasSeenSector02Intro?: boolean;
  beatBlazeRecord?: boolean;
  /** PR #7 (UPGRADE-ZF5-STORY-THEATER-AND-DIVE): 視聴済みストーリーシアター ID（後方互換オプショナル） */
  seenStoryMissionIds?: string[];
  /** PR #8 (UPGRADE-ZF6-HUD-IMPACT-AND-RANKING): 前回の世界順位（後方互換オプショナル） */
  lastWorldRank?: number | null;
  /** PR #10A (UPGRADE-ZF8A-VR-SUIT-CUSTOMIZE): VRスーツ・カスタマイズ（後方互換オプショナル） */
  suitCustom?: VrSuitCustomSaveData;
  /** PR #10B (UPGRADE-ZF8B-REAL-WORLD-LINK): 現実の街双方向連動フラグ（後方互換オプショナル） */
  worldLink?: VrWorldLinkSaveData;
}

export interface VrCityReturnSnapshot {
  readonly area: 'city' | 'takeshiba' | 'island';
  readonly playerX: number;
  readonly playerY: number;
  readonly playerZ: number;
  readonly playerYaw: number;
  readonly controlMode: 'foot' | 'vehicle';
  readonly vehicleId: string | null;
  readonly timeOfDay: 'morning' | 'day' | 'sunset' | 'night';
  readonly weather: 'sunny' | 'cloudy' | 'drizzle' | 'rain' | 'fog';
  /** 入場時点の所持金参照ログ（復帰時に財布残高を絶対に上書きしないこと） */
  readonly walletBalanceAtEntryRef: number;
}

export interface VrResultSnapshot {
  readonly runId: number;
  readonly stageId: VrStageId;
  readonly stageTitleJa: string;
  readonly outcome: VrResultOutcome;
  readonly elapsedMs: number;
  readonly practiceScore: number;
  /** 仮リザルト表示専用（本番所持金・台帳へは一切加算しない） */
  readonly mockRewardLabel: string;
  readonly isNewBestScore: boolean;
}

export interface ZeroFrontierStatusSnapshot {
  readonly phase: VrScenePhase;
  readonly accessMode: VrAccessMode;
  readonly guardianUnlocked: boolean;
  readonly activeRunId: number;
  readonly activeStageId: VrStageId | null;
  readonly activeStageTitleJa: string;
  readonly stageElapsedMs: number;
  readonly isStagePaused: boolean;
  readonly nearbyReception: boolean;
  readonly nearbyReceptionDistM: number;
  readonly nearbyTerminal: boolean;
  readonly nearbyTerminalDistM: number;
  readonly terminalActivated: boolean;
  readonly lobbyModalOpen: boolean;
  readonly briefingModalOpen: boolean;
  readonly briefingSeen: boolean;
  readonly chapter1TutorialCompleted: boolean;
  readonly startWithTutorial: boolean;
  readonly guardianModalOpen: boolean;
  readonly guardianModalTargetMode: VrAccessMode | null;
  readonly resultSnapshot: VrResultSnapshot | null;
  readonly blockedBannerMessage: string | null;
  readonly toastMessage: string | null;
  readonly save: ZeroFrontierSaveRecord;
  readonly diverProfile: ZeroFrontierDiverProfile;
  readonly lastProgression: VrDiverProgressionSummary | null;
  readonly economy: ZeroFrontierEconomyState;
  readonly lastCombatReward: VrCombatRewardGrant | null;
  readonly seenStoryMissionIds: readonly VrStageId[];
  readonly storyTheaterStageId: VrStageId | null;
  readonly storyTheaterMode: 'launch' | 'replay' | null;
  /** PR #10A (UPGRADE-ZF8A-VR-SUIT-CUSTOMIZE): 装備・所持スーツカスタム状態 */
  readonly suitCustom: VrSuitCustomSaveData;
  /** PR #10B (UPGRADE-ZF8B-REAL-WORLD-LINK): 現実の街双方向連動状態 */
  readonly worldLink: VrWorldLinkSaveData;
}

export interface VrStageCatalogEntry {
  readonly id: VrStageId;
  readonly titleJa: string;
  readonly subtitleJa: string;
  readonly badgeJa: string;
  readonly descriptionJa: string;
  readonly requiredMode: 'family' | 'action';
  readonly entryFeeYen: number;
  readonly isPreviewBuild: boolean;
}

export const VR_STAGE_CATALOG: readonly VrStageCatalogEntry[] = [
  {
    id: 'practice_abstract',
    titleJa: 'ちゅうしょう れんしゅうしつ',
    subtitleJa: 'VR CLEAN SF TEST CHAMBER',
    badgeJa: 'ファミリーOK・むりょう 0円',
    descriptionJa:
      'しろと シアンの きれいな VRくうかんで、パルスしゃげき・かいひ・0.30びょう ジャストはんてん・せいぎょたんまつ を あんぜんに れんしゅう できるよ！',
    requiredMode: 'family',
    entryFeeYen: 0,
    isPreviewBuild: false,
  },
  {
    id: 'chapter1_lab',
    titleJa: '第1章：ぼうそう けんきゅうじょ',
    subtitleJa: 'CHAPTER 1: SECURITY MECH INTERCEPT',
    badgeJa: 'アクションモード限定（模擬戦：警備機械迎撃）',
    descriptionJa:
      'けいびドローン SEC-DRONE-01 と 二足歩行センチネル SENTINEL-02 を げいげき！ 0.18びょうの ジャストかいひ「はんてん」と こうはんいパルス で 全3ウェーブを とっぱしよう！',
    requiredMode: 'action',
    entryFeeYen: 0,
    isPreviewBuild: false,
  },
  {
    id: 'chapter1_boss_atlas',
    titleJa: 'SECTOR-01 最深部：重装甲機 ATLAS-01 鎮圧戦',
    subtitleJa: 'CHAPTER 1 CLIMAX // GUARDIAN UNIT : ATLAS-01',
    badgeJa: 'RANK E 解放・4.5m四脚重装甲ボス戦',
    descriptionJa:
      '旧エネルギー研究所最深部の 4.5m 四脚重装甲機『ATLAS-01』との決戦！熱線スイープ・四脚プレス・ミサイル斉射を反転して装甲ゲージを破壊し、『BREAK!』5秒間に全火力を叩き込め！',
    requiredMode: 'action',
    entryFeeYen: 0,
    isPreviewBuild: false,
  },
  {
    id: 'sector02_cyber_takeshiba',
    titleJa: 'SECTOR-02：電脳竹芝ベイサイド（公開リーグ本戦）',
    subtitleJa: 'CHAPTER 2 // PUBLIC LEAGUE : CYBER TAKESHIBA',
    badgeJa: '推奨：RANK D〜 ／ クリア報酬：RANK C昇格＆カード枠3解放',
    descriptionJa:
      '暴走 AI『フロンティア』の侵食コードが竹芝都市ネットワークへ拡散。狙撃ドローン・暴走データリレー2基・過電流ボス『ATLAS-01 OVERCLOCK』を突破し、#2 BLAZE の記録 03:00 に挑め！',
    requiredMode: 'action',
    entryFeeYen: 0,
    isPreviewBuild: false,
  },
];

export interface VrWorkshopPreviewItem {
  readonly id: string;
  readonly nameJa: string;
  readonly categoryJa: string;
  readonly specJa: string;
  readonly releaseStepLabel: string;
}

export const VR_WORKSHOP_PREVIEW_ITEMS: readonly VrWorkshopPreviewItem[] = [
  {
    id: 'zf_pulse_blade',
    nameJa: 'パルス ブレード Mk-I',
    categoryJa: 'きんせつ そうび',
    specJa: 'ジャストかいひ「はんてん」からの カウンターが やりやすい 標準モデル',
    releaseStepLabel: 'STEP 4 こうにゅう かいほう よてい',
  },
  {
    id: 'zf_aegis_frame',
    nameJa: 'イージス シールド ユニット',
    categoryJa: 'ぼうぎょ フレーム',
    specJa: 'シアンエネルギーまく で しょうげきを やわらげる VRしえんユニット',
    releaseStepLabel: 'STEP 4 こうにゅう かいほう よてい',
  },
  {
    id: 'zf_kaccho_link',
    nameJa: 'カッチョ リンク ブースター',
    categoryJa: 'あいぼう サポート',
    specJa: 'VRくうかんないで カッチョの スキャン＆アシスト が パワーアップ',
    releaseStepLabel: 'STEP 4 こうにゅう かいほう よてい',
  },
];

export const VR_ACCESS_MODE_LABELS: Readonly<
  Record<VrAccessMode, { readonly ja: string; readonly shortJa: string; readonly descJa: string }>
> = {
  disabled: {
    ja: 'VRむこう',
    shortJa: 'むこう',
    descJa: 'VRしせつへの ダイブを すべて オフに しています。',
  },
  family: {
    ja: 'ファミリー',
    shortJa: 'ファミリー',
    descJa: 'ちゅうしょう れんしゅうしつ のみ あんぜんに あそべます。',
  },
  action: {
    ja: 'アクション',
    shortJa: 'アクション',
    descJa: 'れんしゅうしつ ＋ きかいせん（第1章 にんむ）まで すべて かいほう。',
  },
};

/**
 * 竹芝「ZERO FRONTIER ARENA」確定配置座標（既存施設・ベンチ・街灯・ヤシ・NPCルートと 0mm 非干渉）。
 * - 既存東岸プロムナード（X=74.0）の東側海上へ専用ベイサイド・フューチャーデッキを拡張（X∈[73.8, 122.0], Z∈[15.0, 65.5]）。
 * - 駅前広場（Z∈[44, 59]）の延長線上に幅 12.8m の開放ゲート（Z∈[45.2, 58.0]）を設け、既存要素を一切移動せずに直通接続。
 * - デッキ天面 Y = 0.076m（TAKESHIBA_BOARDWALK_Y 厳密一致）、海面 -1.35m（最大波高 -1.11m）に対し 1.026m 以上のクリアランスを確保。
 */
export const VR_ARENA_PLACEMENT = {
  rootName: 'TakeshibaZeroFrontierArenaRoot',
  /** 拡張専用デッキ範囲 (48.2m × 50.5m：ワイド化スタジアム全幅 43.90m を南北各 3.16m 余裕で収容) */
  deckRect: {
    minX: 73.8,
    maxX: 122.0,
    minZ: 15.0,
    maxZ: 65.5,
    topY: 0.076,
  },
  /** 東岸プロムナードからの開放アプローチ開口 (X=73.7) */
  eastShoreOpening: {
    x: 73.7,
    minZ: 45.2,
    maxZ: 58.0,
  },
  /** アリーナ本体フットプリント（ワイド化スタジアム GLB 実測: 奥行 20.77m × 全幅 43.90m × 全高 16.46m、正面 -X 向き） */
  building: {
    id: 'bayside_zero_frontier_arena',
    centerX: 105.0,
    centerZ: 42.0,
    minX: 92.97,
    maxX: 113.73,
    minZ: 18.3,
    maxZ: 62.2,
    depthX: 20.77,
    widthZ: 43.9,
    heightY: 16.46,
    hologramPeakY: 29.61,
    label: 'VRアリーナ',
  },
  /** エントランス大アーチ前 受付カウンター＆専任スタッフNPC */
  reception: {
    staffId: 'takeshiba_staff_vr_reception',
    staffX: 93.3,
    staffZ: 42.0,
    staffYaw: -Math.PI * 0.5,
    interactX: 91.2,
    interactY: 0.076,
    interactZ: 42.0,
    interactRadiusM: 4.8,
    /** VR退場時の受付前安全復帰座標 */
    returnSpawnX: 89.0,
    returnSpawnY: 0.076,
    returnSpawnZ: 42.0,
    returnSpawnYaw: -Math.PI * 0.5,
  },
  /** デバッグワープ「竹芝 VRアリーナ前」絶景スポーン座標 */
  debugWarpSpawn: {
    x: 82.0,
    y: 0.076,
    z: 47.0,
    yaw: Math.PI * 0.42,
  },
  /** カッチョ接近リアクション範囲 */
  buddyReaction: {
    centerX: 96.0,
    centerZ: 42.0,
    radiusM: 22.0,
  },
  /** 屋上左側最大プロジェクター台座（15.0m 守護神機 GLB 厳密接地、ワイド化 zf_arena_building_hq.glb 実測同期） */
  roofMechMountLocal: {
    x: -4.99,
    y: 14.61,
    z: -7.12,
  },
  /** 屋上中央プロジェクター台座（透過ホログラムロゴ「ZERO / FRONTIER」、ワイド化 GLB 実測同期） */
  roofLogoPedestalLocal: {
    x: -4.75,
    y: 14.61,
    z: 0.27,
  },
  /** 屋上右側プロジェクター台座（大型カッチョ立体ホログラム、ワイド化 GLB 実測同期） */
  roofKacchoPedestalLocal: {
    x: -4.91,
    y: 14.61,
    z: 7.84,
  },
  /** 元の街・さくら中央駅前 サイバー告知ボード（黒潮ニュースビジョン (-20.5, 86.2) の東側対称位置） */
  cityPromoBoard: {
    colliderId: 'city_vr_arena_promo_board',
    x: 20.5,
    z: 86.2,
    yaw: -0.36,
    halfW: 1.75,
    halfH: 2.05,
    halfD: 0.36,
    label: 'ZERO FRONTIER 告知ボード',
  },
} as const;

export type VrArenaNpcRole =
  | 'vr_reception_staff'
  | 'vr_spectator_hype'
  | 'vr_spectator_dodge'
  | 'vr_spectator_hologram';

export interface VrArenaNpcSpec {
  readonly id: string;
  readonly role: VrArenaNpcRole;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly preferredModelId: 'claire' | 'ch29' | 'ch01' | 'talking_phone' | 'ch42';
  readonly x: number;
  readonly z: number;
  readonly defaultYaw: number;
  readonly lookAtX: number;
  readonly lookAtZ: number;
  readonly targetHeightMeters: number;
  readonly isReceptionStaff: boolean;
}

/** 竹芝 ZERO FRONTIER ARENA 専任受付スタッフ 1 名 ＋ 盛り上がる見物客 3 名 */
export const VR_ARENA_NPC_SPECS: readonly VrArenaNpcSpec[] = [
  {
    id: VR_ARENA_PLACEMENT.reception.staffId,
    role: 'vr_reception_staff',
    speakerName: 'VRうけつけ スタッフ',
    speakerSubtitle: 'ZERO FRONTIER ARENA',
    preferredModelId: 'claire',
    x: VR_ARENA_PLACEMENT.reception.staffX,
    z: VR_ARENA_PLACEMENT.reception.staffZ,
    defaultYaw: VR_ARENA_PLACEMENT.reception.staffYaw,
    lookAtX: 88.0,
    lookAtZ: 42.0,
    targetHeightMeters: 1.66,
    isReceptionStaff: true,
  },
  {
    id: 'takeshiba_npc_vr_fan_1',
    role: 'vr_spectator_hype',
    speakerName: 'アリーナまえの おにいさん',
    speakerSubtitle: 'VRアリーナ けんぶつきゃく',
    preferredModelId: 'ch01',
    x: 86.4,
    z: 36.2,
    defaultYaw: Math.atan2(105.0 - 86.4, 42.0 - 36.2),
    lookAtX: 105.0,
    lookAtZ: 42.0,
    targetHeightMeters: 1.74,
    isReceptionStaff: false,
  },
  {
    id: 'takeshiba_npc_vr_fan_2',
    role: 'vr_spectator_dodge',
    speakerName: 'わくわく している こども',
    speakerSubtitle: 'VRアリーナ けんぶつきゃく',
    preferredModelId: 'talking_phone',
    x: 85.8,
    z: 48.4,
    defaultYaw: Math.atan2(105.0 - 85.8, 42.0 - 48.4),
    lookAtX: 105.0,
    lookAtZ: 42.0,
    targetHeightMeters: 1.54,
    isReceptionStaff: false,
  },
  {
    id: 'takeshiba_npc_vr_fan_3',
    role: 'vr_spectator_hologram',
    speakerName: 'ホログラムを みる おねえさん',
    speakerSubtitle: 'VRアリーナ けんぶつきゃく',
    preferredModelId: 'ch29',
    x: 80.6,
    z: 39.2,
    defaultYaw: Math.atan2(105.0 - 80.6, 42.0 - 39.2),
    lookAtX: 105.0,
    lookAtZ: 42.0,
    targetHeightMeters: 1.65,
    isReceptionStaff: false,
  },
];

/**
 * 独立 VR クリーン SF 試験室の確定定数（50m × 50m 角丸八角形・高さ 14.2m）。
 */
export const VR_STAGE_CONFIG = {
  rootName: 'ZeroFrontierVrStageRoot',
  arenaHalfExtentM: 25.0,
  innerWalkableRadiusM: 23.2,
  ceilingHeightM: 14.2,
  galleryHeightM: 6.4,
  floorY: 0.0,
  spawnPose: {
    x: 0.0,
    y: 0.0,
    z: 16.5,
    yaw: Math.PI,
  },
  terminalPos: {
    x: 0.0,
    y: 0.0,
    z: 0.0,
  },
  terminalInteractRadiusM: 3.6,
  terminalColliderHalfM: 0.92,
  worldBounds: {
    minX: -23.6,
    maxX: 23.6,
    minZ: -23.6,
    maxZ: 23.6,
  },
  backgroundColorHex: 0xdcebf7,
  fogColorHex: 0xd8eaf8,
  fogDensity: 0.0042,
} as const;

export function createDefaultZeroFrontierDiverProfile(): ZeroFrontierDiverProfile {
  return {
    diverRank: 'UNRANKED',
    bestScore: 0,
    clearCount: 0,
    totalReversals: 0,
    hasSeenSector01Intro: false,
    fastestAtlasSec: null,
    atlasClearCount: 0,
    hasSeenBossAtlasIntro: false,
    fastestSector02Sec: null,
    sector02ClearCount: 0,
    hasSeenSector02Intro: false,
    beatBlazeRecord: false,
    lastWorldRank: null,
  };
}

export function createDefaultZeroFrontierEconomy(): ZeroFrontierEconomyState {
  return {
    zc: 0,
    ownedCards: {},
    pendingDrops: [],
    equippedCardIds: [],
  };
}

export function createDefaultZeroFrontierSave(): ZeroFrontierSaveRecord {
  return {
    accessMode: 'family',
    guardianUnlocked: false,
    totalDives: 0,
    unlockedPracticeClear: false,
    bestPracticeScore: 0,
    bestPracticeTimeMs: null,
    chapter1Cleared: false,
  };
}

export function createInitialZeroFrontierStatus(): ZeroFrontierStatusSnapshot {
  return {
    phase: 'city',
    accessMode: 'family',
    guardianUnlocked: false,
    activeRunId: 0,
    activeStageId: null,
    activeStageTitleJa: '',
    stageElapsedMs: 0,
    isStagePaused: false,
    nearbyReception: false,
    nearbyReceptionDistM: Infinity,
    nearbyTerminal: false,
    nearbyTerminalDistM: Infinity,
    terminalActivated: false,
    lobbyModalOpen: false,
    briefingModalOpen: false,
    briefingSeen: false,
    chapter1TutorialCompleted: false,
    startWithTutorial: true,
    guardianModalOpen: false,
    guardianModalTargetMode: null,
    resultSnapshot: null,
    blockedBannerMessage: null,
    toastMessage: null,
    save: createDefaultZeroFrontierSave(),
    diverProfile: createDefaultZeroFrontierDiverProfile(),
    lastProgression: null,
    economy: createDefaultZeroFrontierEconomy(),
    lastCombatReward: null,
    seenStoryMissionIds: [],
    storyTheaterStageId: null,
    storyTheaterMode: null,
    suitCustom: createDefaultVrSuitCustomSave(),
    worldLink: createDefaultVrWorldLinkSave(),
  };
}

// =============================================================================
// PR #10A (UPGRADE-ZF8A-VR-SUIT-CUSTOMIZE): VRスーツ・カスタマイズ共通型（純粋リーフ定義）
// =============================================================================

export type VrSuitTier = 'standard' | 'pro' | 'elite' | 'icon';

export type VrSuitPartSlot = 'head' | 'shoulder' | 'back';

export type VrSuitCategory = 'color' | VrSuitPartSlot;

export type VrSuitColorId =
  | 'unit_white'
  | 'azure_pulse'
  | 'stealth_obsidian'
  | 'cyber_violet'
  | 'blaze_crimson'
  | 'aegis_titanium'
  | 'royal_champion'
  | 'phantom_zero';

export type VrSuitHeadPartId =
  | 'head_standard'
  | 'head_tactical_visor'
  | 'head_dual_blade'
  | 'head_sovereign_crown';

export type VrSuitShoulderPartId =
  | 'shoulder_standard'
  | 'shoulder_heavy_pauldron'
  | 'shoulder_blade_fins'
  | 'shoulder_imperial_mantle';

export type VrSuitBackPartId =
  | 'back_standard'
  | 'back_twin_thruster'
  | 'back_holo_wings'
  | 'back_zero_halo';

export type VrSuitPartId =
  | VrSuitHeadPartId
  | VrSuitShoulderPartId
  | VrSuitBackPartId;

export type VrSuitItemId = VrSuitColorId | VrSuitPartId;

export const VR_SUIT_COLOR_IDS: readonly VrSuitColorId[] = [
  'unit_white',
  'azure_pulse',
  'stealth_obsidian',
  'cyber_violet',
  'blaze_crimson',
  'aegis_titanium',
  'royal_champion',
  'phantom_zero',
] as const;

export const VR_SUIT_HEAD_IDS: readonly VrSuitHeadPartId[] = [
  'head_standard',
  'head_tactical_visor',
  'head_dual_blade',
  'head_sovereign_crown',
] as const;

export const VR_SUIT_SHOULDER_IDS: readonly VrSuitShoulderPartId[] = [
  'shoulder_standard',
  'shoulder_heavy_pauldron',
  'shoulder_blade_fins',
  'shoulder_imperial_mantle',
] as const;

export const VR_SUIT_BACK_IDS: readonly VrSuitBackPartId[] = [
  'back_standard',
  'back_twin_thruster',
  'back_holo_wings',
  'back_zero_halo',
] as const;

export interface VrSuitCustomSelection {
  readonly colorId: VrSuitColorId;
  readonly headId: VrSuitHeadPartId;
  readonly shoulderId: VrSuitShoulderPartId;
  readonly backId: VrSuitBackPartId;
}

export interface VrSuitCustomSaveData {
  colorId: VrSuitColorId;
  headId: VrSuitHeadPartId;
  shoulderId: VrSuitShoulderPartId;
  backId: VrSuitBackPartId;
  purchasedIds: VrSuitItemId[];
  /** 次 PR #10B（現実の竹芝・街連動）の解放受け口 */
  worldUnlockedIds: VrSuitItemId[];
}

export function createDefaultVrSuitCustomSave(): VrSuitCustomSaveData {
  return {
    colorId: 'unit_white',
    headId: 'head_standard',
    shoulderId: 'shoulder_standard',
    backId: 'back_standard',
    purchasedIds: [],
    worldUnlockedIds: [],
  };
}

// =============================================================================
// PR #10B (UPGRADE-ZF8B-REAL-WORLD-LINK): 現実の街＆自宅TV双方向連動 共通型・座標定数
// =============================================================================

export type VrWorldLinkNpcId =
  | 'takeshiba_npc_off_blaze'
  | 'takeshiba_npc_hidden_broker';

export interface VrWorldLinkSaveData {
  metOffBlaze: boolean;
  claimedBlazeColor: boolean;
  claimedBlazeShoulder: boolean;
  metHiddenBroker: boolean;
  brokerPurchasedIds: VrSuitItemId[];
}

export function createDefaultVrWorldLinkSave(): VrWorldLinkSaveData {
  return {
    metOffBlaze: false,
    claimedBlazeColor: false,
    claimedBlazeShoulder: false,
    metHiddenBroker: false,
    brokerPurchasedIds: [],
  };
}

export interface VrWorldLinkNpcSpec {
  readonly id: VrWorldLinkNpcId;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly overheadLabel: string;
  readonly preferredModelId: 'ch42' | 'ch01';
  readonly x: number;
  readonly z: number;
  readonly defaultYaw: number;
  readonly targetHeightMeters: number;
  readonly specialVisualVariant: 'off_blaze' | 'hidden_broker';
}

/**
 * PR #10B: 竹芝エリアに安全配置する特別連動 NPC 2 名の単一ソース確定座標。
 * - オフ #2 BLAZE: 北岸海沿いウッドデッキテラス（Y=0.076m、北柵 -43.7m から 2.9m、ベンチ・街灯から 7.6m 以上離隔）
 * - 隠れブローカー『クロウ』: VR アリーナ建物裏手デッキ路地（Y=0.076m、主躯体 maxX=111.86m から 4.94m、東柵 121.86m から 5.06m 離隔）
 */
export const VR_WORLD_LINK_NPC_SPECS: readonly VrWorldLinkNpcSpec[] = [
  {
    id: 'takeshiba_npc_off_blaze',
    speakerName: 'ミナト・アカリ（オフの BLAZE）',
    speakerSubtitle: '世界 #2 ダイバー // 竹芝海沿いテラス',
    overheadLabel: '★ #2 BLAZE',
    preferredModelId: 'ch42',
    x: 37.5,
    z: -40.8,
    defaultYaw: Math.PI * 0.85,
    targetHeightMeters: 1.68,
    specialVisualVariant: 'off_blaze',
  },
  {
    id: 'takeshiba_npc_hidden_broker',
    speakerName: '鑑定士クロウ',
    speakerSubtitle: '隠れZ-カードブローカー // アリーナ裏通り',
    overheadLabel: '◆ 鑑定士クロウ',
    preferredModelId: 'ch01',
    x: 116.8,
    z: 42.0,
    defaultYaw: -Math.PI * 0.65,
    targetHeightMeters: 1.76,
    specialVisualVariant: 'hidden_broker',
  },
] as const;


