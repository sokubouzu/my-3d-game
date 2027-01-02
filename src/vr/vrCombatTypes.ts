/**
 * PHASE 7-ZF2: ZERO FRONTIER 戦闘・VFX・敵AI・HUD・本格プロシージャルWeb Audio 共通型契約（純粋 TypeScript リーフモジュール）。
 * - Three.js・React・DOM・他モジュールへの実行時依存ゼロ（`./vrTypes.ts` のみ参照）。
 * - 循環参照・TDZ 完全ゼロ、`node --experimental-strip-types` で直接ロード・単体テスト可能。
 * - Swarm 並列実装（Logic / VFX / Enemy / HUD & Manager / Audio）の単一インターフェース契約として機能する。
 */

import type {
  VrAccessMode,
  VrActionCheckResult,
  VrDiverRank,
  VrScenePhase,
  VrSpecialMoveId,
  VrStageId,
  VrSuitBackPartId,
  VrSuitCategory,
  VrSuitColorId,
  VrSuitCustomSaveData,
  VrSuitCustomSelection,
  VrSuitHeadPartId,
  VrSuitItemId,
  VrSuitPartId,
  VrSuitPartSlot,
  VrSuitShoulderPartId,
  VrSuitTier,
  VrTargetKind,
  VrZCardId,
  VrZCardRarity,
} from './vrTypes.ts';

export type {
  VrSuitBackPartId,
  VrSuitCategory,
  VrSuitColorId,
  VrSuitCustomSaveData,
  VrSuitCustomSelection,
  VrSuitHeadPartId,
  VrSuitItemId,
  VrSuitPartId,
  VrSuitPartSlot,
  VrSuitShoulderPartId,
  VrSuitTier,
};

export const VR_COMBAT_CONSTANTS = {
  /** バックグラウンド復帰時の巨大 deltaTime スパイク防止上限（30FPS=0.0333s は無クランプ通過） */
  MAX_DT_SEC: 0.1,
  /** 浮動小数点丸め誤差許容幅（境界を厳密成立させ、境界外を確実に除外） */
  FLOAT_EPS: 1e-7,
  PLAYER_RADIUS_M: 0.42,
  PLAYER_MAX_SHIELD: 100,
  /** HP(シールド) 35%以下で危機警告・カッチョ即時戦術コール発火 */
  PLAYER_LOW_SHIELD_THRESHOLD: 35,
  PLAYER_MAX_ENERGY: 100,
  /** 回避ステップ定数 */
  DODGE_COOLDOWN_SEC: 0.8,
  DODGE_DURATION_SEC: 0.22,
  DODGE_INVULN_SEC: 0.24,
  DODGE_SPEED_MPS: 15.2,
  /** 2段階ジャスト回避『反転（REVERSAL）』受付時間（着弾直前ウィンドウ、境界含む） */
  REVERSAL_WINDOW_PERFECT_SEC: 0.22,
  REVERSAL_WINDOW_GOOD_SEC: 0.36,
  /** 標準受付上限（GOOD 外枠と統一） */
  REVERSAL_WINDOW_STANDARD_SEC: 0.36,
  /** 練習室・チュートリアル練習用の広め受付猶予 */
  REVERSAL_WINDOW_PRACTICE_SEC: 0.4,
  /** 反転成功時のエネルギー回収量（PERFECT +50 / GOOD +35） */
  REVERSAL_ENERGY_PERFECT: 50,
  REVERSAL_ENERGY_GOOD: 35,
  REVERSAL_ENERGY_NORMAL: 35,
  REVERSAL_ENERGY_HEAVY: 50,
  /** 反転成功時の敵ひるみ＆プレイヤーカウンターブースト */
  REVERSAL_ENEMY_FLINCH_SEC: 2.5,
  REVERSAL_ENEMY_FLINCH_DAMAGE_MULT: 1.35,
  COUNTER_BOOST_DURATION_SEC: 3.0,
  COUNTER_BOOST_DAMAGE_MULT: 1.5,
  /** 連続反転コンボ（3.0秒以内 +0.1、最大 1.5×、3.0秒超で 1.0× リセット） */
  REVERSAL_COMBO_WINDOW_SEC: 3.0,
  REVERSAL_COMBO_STEP: 0.1,
  REVERSAL_COMBO_MIN: 1.0,
  REVERSAL_COMBO_MAX: 1.5,
  /** 反転成立時の極短スローモーション（combatDt のみ 0.15x、カメラ・HUD・入力は rawDt 独立） */
  REVERSAL_HITSTOP_SEC: 0.1,
  REVERSAL_TIME_SCALE: 0.15,
  /** 広範囲パルス『ZERO NOVA』定数 */
  ZERO_NOVA_ENERGY_COST: 100,
  ZERO_NOVA_RADIUS_M: 16.5,
  ZERO_NOVA_DAMAGE: 110,
  ZERO_NOVA_STUN_SEC: 3.4,
  /** ゼロ・ノヴァ 4層派手演出定数（PR #2.5 / PR #8 統一 0.07s ヒットストップ） */
  ZERO_NOVA_CUTIN_DURATION_SEC: 0.75,
  ZERO_NOVA_SHAKE_DURATION_SEC: 0.26,
  ZERO_NOVA_FOV_PULSE_DURATION_SEC: 0.34,
  ZERO_NOVA_FOV_PULSE_MAX_DEG: 7.5,
  ZERO_NOVA_HITSTOP_SEC: 0.07,
  /** 初心者の別解：エネルギー制御端末起動による補給 */
  TERMINAL_ENERGY_GAIN: 35,
  TERMINAL_SHIELD_HEAL: 40,
  TERMINAL_RECHARGE_COOLDOWN_SEC: 12.0,
  /** パルス射撃＆照準補助定数 */
  PULSE_FIRE_INTERVAL_SEC: 0.15,
  PULSE_SPEED_MPS: 42.0,
  PULSE_MAX_RANGE_M: 28.0,
  PULSE_HIT_RADIUS_M: 0.34,
  PULSE_DAMAGE: 20,
  AIM_ASSIST_MAX_DIST_M: 24.0,
  AIM_ASSIST_MIN_DOT: 0.84,
  /** Wave 間 3択能力進化（6種）バランス定数 */
  EVO_CHRONO_REVERSE_DURATION_SEC: 1.5,
  EVO_CHRONO_REVERSE_SPEED_SCALE: 0.45,
  EVO_BOLT_STEP_DURATION_SEC: 1.5,
  EVO_BOLT_STEP_RADIUS_M: 2.6,
  EVO_BOLT_STEP_TICK_SEC: 0.3,
  EVO_BOLT_STEP_TICK_DAMAGE: 10,
  EVO_CLUSTER_PULSE_INTERVAL_SHOTS: 4,
  EVO_CLUSTER_PULSE_RADIUS_M: 3.8,
  EVO_CLUSTER_PULSE_DAMAGE: 24,
  EVO_CORE_SIPHON_ENERGY_GAIN: 25,
  EVO_CORE_SIPHON_SPEED_MULT: 1.25,
  EVO_CORE_SIPHON_SPEED_DURATION_SEC: 3.0,
  EVO_COUNTER_SHOCK_RADIUS_M: 6.0,
  EVO_COUNTER_SHOCK_DAMAGE: 32,
  EVO_COUNTER_SHOCK_FLINCH_SEC: 2.5,
  EVO_ARC_IMPACT_MAX_DIST_M: 7.0,
  EVO_ARC_IMPACT_DAMAGE_MULT: 1.6,
  EVO_ARC_IMPACT_HEAL_HP: 5,
} as const;

export const VR_TUTORIAL_CONSTANTS = {
  MOVE_TARGET_X: 0,
  MOVE_TARGET_Z: 10.2,
  MOVE_TARGET_RADIUS_M: 2.15,
  TERMINAL_X: 0,
  TERMINAL_Z: 5.0,
  TERMINAL_AIM_HEIGHT_M: 1.45,
  TERMINAL_HIT_RADIUS_M: 1.15,
  TERMINAL_REQUIRED_HITS: 4,
  TERMINAL_ENERGY_REWARD: 30,
  DRONE_X: 0,
  DRONE_Y: 1.75,
  DRONE_Z: -3.4,
  INVERSION_WAVE_RADIUS_M: 13.5,
  INVERSION_WAVE_CHARGE_SEC: 1.65,
  INVERSION_WAVE_INTERVAL_SEC: 1.25,
  INVERSION_ASSIST_HINT_ATTEMPT: 2,
  INVERSION_AUTO_PASS_ATTEMPT: 3,
  READY_BANNER_DURATION_SEC: 1.5,
} as const;

export type VrTutorialStepId =
  | 'INACTIVE'
  | 'STEP_1_MOVE'
  | 'STEP_2_TERMINAL'
  | 'STEP_3_INVERSION'
  | 'STEP_4_ZERO_NOVA'
  | 'FREE_PRACTICE'
  | 'COMPLETE';

export type VrTutorialCompletionReason =
  | 'none'
  | 'completed'
  | 'assist_fallback'
  | 'skipped';

export interface VrTutorialHudSnapshot {
  readonly active: boolean;
  readonly step: VrTutorialStepId;
  readonly stepNumber: number;
  readonly totalSteps: number;
  readonly titleJa: string;
  readonly hintJa: string;
  readonly terminalProgress01: number;
  readonly inversionFailedAttempts: number;
  readonly showAssistOffer: boolean;
  readonly showReadyBanner: boolean;
  readonly completionReason: VrTutorialCompletionReason;
  readonly inFreePractice: boolean;
  readonly basicTasksCompleted: boolean;
  readonly practiceReversalCount: number;
  readonly practiceNovaCount: number;
}

export function createInitialVrTutorialHudSnapshot(): VrTutorialHudSnapshot {
  return {
    active: false,
    step: 'INACTIVE',
    stepNumber: 0,
    totalSteps: 4,
    titleJa: '',
    hintJa: '',
    terminalProgress01: 0,
    inversionFailedAttempts: 0,
    showAssistOffer: false,
    showReadyBanner: false,
    completionReason: 'none',
    inFreePractice: false,
    basicTasksCompleted: false,
    practiceReversalCount: 0,
    practiceNovaCount: 0,
  };
}

export const VR_BOSS_ATLAS_CONSTANTS = {
  BOSS_NAME_JA: '重装甲機 ATLAS-01',
  BOSS_CODE_NAME: 'ATLAS-01',
  MAX_HP: 2400,
  MAX_ARMOR: 400,
  NORMAL_DAMAGE_MULT: 0.7,
  BREAK_DAMAGE_MULT: 2.0,
  BREAK_DURATION_SEC: 5.0,
  PHASE2_HP_RATIO: 0.5,
  INTRO_BANNER_DURATION_SEC: 3.0,
  HITSTOP_BREAK_SEC: 0.08,
  HITSTOP_DEFEAT_SEC: 0.08,
  LASER_TELEGRAPH_CHARGE_P1_SEC: 0.95,
  LASER_TELEGRAPH_CHARGE_P2_SEC: 0.85,
  LASER_SWEEP_START_NORM: 0.3,
  LASER_SWEEP_END_NORM: 0.78,
  LASER_HALF_ANGLE_RAD: 0.62,
  LASER_RANGE_M: 22.0,
  LASER_DAMAGE: 26,
  SLAM_TELEGRAPH_CHARGE_P1_SEC: 0.95,
  SLAM_TELEGRAPH_CHARGE_P2_SEC: 0.85,
  SLAM_RADIUS_M: 12.2,
  SLAM_DAMAGE: 30,
  MISSILE_COUNT_P1: 3,
  MISSILE_COUNT_P2: 4,
  MISSILE_RING_RADIUS_M: 3.4,
  MISSILE_IMPACT_DELAY_SEC: 1.05,
  MISSILE_STAGGER_SEC: 0.28,
  MISSILE_DAMAGE: 20,
  /** 装甲削り量（反転・プラズマブレード・アトラスバスター特効） */
  ARMOR_DMG_PULSE_NORMAL: 6,
  ARMOR_DMG_PULSE_EMPOWERED: 24,
  ARMOR_DMG_CLUSTER: 18,
  ARMOR_DMG_REVERSAL_GOOD: 125,
  ARMOR_DMG_REVERSAL_PERFECT: 165,
  ARMOR_DMG_ZERO_NOVA: 145,
  ARMOR_DMG_TRI_MISSILE_EACH: 48,
  ARMOR_DMG_PLASMA_BLADE: 195,
  ARMOR_DMG_ATLAS_BUSTER: 215,
  ARMOR_DMG_INFINITY_BOLT: 38,
} as const;

export type VrBossAttackKind = 'laser_sweep' | 'quad_slam' | 'missile_barrage';

export type VrBossPhase = 1 | 2;

export type VrBossVariantId = 'atlas_01_standard' | 'atlas_01_overclock';

export interface VrBossProfileConfig {
  readonly variantId: VrBossVariantId;
  readonly nameJa: string;
  readonly codeName: string;
  readonly warningBannerTitle: string;
  readonly warningBannerSubtitle: string;
  readonly maxHp: number;
  readonly maxArmor: number;
  readonly tempoScale: number;
  readonly damageScale: number;
  readonly hasOverclockRing: boolean;
  readonly modelKey: 'boss_atlas_01';
}

export const VR_SNIPER_DRONE_CONSTANTS = {
  HP: 95,
  HOVER_Y: 3.15,
  TELEGRAPH_CHARGE_SEC: 1.1,
  TRACK_CUTOFF_REMAINING_SEC: 0.36,
  REVERSAL_STUN_SEC: 3.5,
  REVERSAL_DAMAGE_MULT: 1.5,
  SHOT_SPEED_MPS: 64.0,
  SHOT_DAMAGE: 24,
  MAX_RANGE_M: 46.0,
  PREFERRED_MIN_DIST_M: 18.0,
  PREFERRED_MAX_DIST_M: 28.0,
  LASER_HALF_WIDTH_M: 0.72,
  RECOVERY_SEC: 0.95,
  ATTACK_INTERVAL_SEC: 2.35,
} as const;

export const VR_DATA_RELAY_CONSTANTS = {
  MAX_HP: 140,
  HIT_RADIUS_M: 1.35,
  AIM_HEIGHT_M: 1.65,
  BARRIER_DAMAGE_MULT: 0.55,
  DESTROY_ENERGY_GAIN: 25,
  ALL_DESTROYED_FLINCH_SEC: 3.0,
} as const;

export const VR_SECTOR02_BLAZE_CONSTANTS = {
  TARGET_TIME_SEC: 180,
  WARNING_REMAINING_SEC: 30,
  BEAT_BLAZE_BONUS_ZC: 250,
  FIRST_CLEAR_BONUS_ZC: 350,
  AUDIENCE_CHEER_COOLDOWN_SEC: 6.0,
} as const;

export interface VrDataRelaySpec {
  readonly id: string;
  readonly labelJa: string;
  readonly x: number;
  readonly z: number;
  readonly maxHp: number;
  readonly hitRadiusM: number;
  readonly aimHeightM: number;
}

export interface VrDataRelayState extends VrDataRelaySpec {
  readonly hp: number;
  readonly alive: boolean;
  readonly hitFlashTimerSec: number;
}

export interface VrDataRelayHudSnapshot {
  readonly active: boolean;
  readonly aliveCount: number;
  readonly totalCount: number;
  readonly barrierActive: boolean;
  readonly barrierDamageMult: number;
}

export type VrBlazePaceStatus = 'pace_ok' | 'warning' | 'target_over';

export interface VrBlazePaceHudSnapshot {
  readonly elapsedSec: number;
  readonly targetSec: number;
  readonly remainingSec: number;
  readonly status: VrBlazePaceStatus;
  readonly statusLabelJa: string;
}

export interface VrSniperLaserRenderItem {
  readonly startX: number;
  readonly startY: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endY: number;
  readonly endZ: number;
  readonly blockedByMonolith: boolean;
  readonly normalX: number;
  readonly normalZ: number;
  readonly progress01: number;
  readonly isInReversalWindow: boolean;
  readonly isInPerfectWindow: boolean;
}

export interface VrDataRelayRenderItem {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly hp01: number;
  readonly alive: boolean;
  readonly hitFlash01: number;
}

export interface VrRelayLinkRenderItem {
  readonly startX: number;
  readonly startY: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endY: number;
  readonly endZ: number;
}

export type VrArenaEnvironmentId = 'sector01_lab' | 'sector02_cyber_takeshiba';

export interface VrCoverMonolithSpec {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly widthX: number;
  readonly depthZ: number;
  readonly heightY: number;
  readonly radiusM: number;
}

export interface VrBoostPadSpec {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly triggerRadiusM: number;
  readonly cooldownSec: number;
}

export interface VrStageArenaDefinition {
  readonly id: VrArenaEnvironmentId;
  readonly shape: 'circle' | 'rect';
  readonly floorY: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly innerWalkableRadiusM: number;
  readonly enemyMaxRadiusM: number;
  readonly centralTerminalRadiusM: number;
  readonly hasCentralTerminal: boolean;
  readonly spawnPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly monoliths: readonly VrCoverMonolithSpec[];
  readonly boostPads: readonly VrBoostPadSpec[];
}

export const VR_BOOST_PAD_CONSTANTS = {
  TRIGGER_RADIUS_M: 2.2,
  PAD_COOLDOWN_SEC: 7.0,
  SPEED_MULT: 1.55,
  SPEED_DURATION_SEC: 3.5,
  MAX_COMBINED_SPEED_MULT: 1.75,
  ENERGY_GAIN: 20,
  DODGE_COOLDOWN_SCALE: 0.65,
  DODGE_COOLDOWN_DURATION_SEC: 2.5,
  FOV_OFFSET_MAX_DEG: 4.5,
  FOV_OFFSET_LOW_STIM_DEG: 2.2,
  FOV_RAMP_IN_SEC: 0.16,
  FOV_RAMP_OUT_SEC: 0.45,
} as const;

export interface VrBoostPadRuntimeState {
  readonly id: string;
  readonly cooldownRemainingSec: number;
  readonly ready: boolean;
  readonly justActivatedPulse01: number;
}

export interface VrBoostBuffState {
  readonly speedRemainingSec: number;
  readonly dodgeCooldownRemainingSec: number;
  readonly activeElapsedSec: number;
  readonly lastEnergyGained: number;
  readonly activationCount: number;
}

export interface VrSegmentMonolithHit {
  readonly hit: boolean;
  readonly monolithId: string | null;
  readonly hitX: number;
  readonly hitZ: number;
  readonly t: number;
  readonly distanceM: number;
  readonly normalX: number;
  readonly normalZ: number;
}

export type VrCombatActionKind =
  | 'move'
  | 'pulse_fire'
  | 'dodge_step'
  | 'zero_nova'
  | 'activate_terminal'
  | 'pause';

export type VrCombatOutcome = 'playing' | 'victory' | 'defeat' | 'aborted';

export type VrCombatRank = 'S' | 'A' | 'B' | 'C' | 'D';

export type VrEnemyKind =
  | 'hologram_target'
  | 'sec_drone_01'
  | 'sniper_drone_02'
  | 'sentinel_02'
  | 'boss_atlas_01';

export type VrEnemyAiState =
  | 'spawn'
  | 'hover'
  | 'patrol'
  | 'telegraph_charge'
  | 'attack_release'
  | 'recovery'
  | 'stunned'
  | 'defeated';

export type VrTelegraphShape = 'ring' | 'line' | 'cone';

export type VrTelegraphStrength = 'normal' | 'heavy';

/** 2段階反転判定グレード（PERFECT: 0.22s / GOOD: 0.36s [練習 0.40s] / MISS） */
export type VrReversalGrade = 'perfect' | 'good' | 'miss';

export type VrDefeatReasonKind =
  | 'drone_line_pulse'
  | 'sniper_drone_shot'
  | 'sentinel_shockwave'
  | 'practice_wave'
  | 'atlas_laser'
  | 'atlas_slam'
  | 'atlas_missile'
  | 'unknown';

export type VrBuddyCalloutKind =
  | 'battle_start'
  | 'telegraph_warn'
  | 'reversal_success'
  | 'nova_ready'
  | 'shield_low'
  | 'wave_clear'
  | 'victory'
  | 'tutorial_step'
  | 'enemy_defeat'
  | 'rescue_hint'
  | 'walker_spawn';

export type VrBuddyCalloutEmotion =
  | 'normal'
  | 'happy'
  | 'excited'
  | 'alert'
  | 'proud';

export type VrKacchoCombarPriority = 1 | 2 | 3 | 4;

export type VrKacchoCombarTone = 'cyan' | 'orange' | 'gold';

export type VrKacchoCombarTrigger =
  | 'telegraph_warn'
  | 'energy_full'
  | 'hp_low'
  | 'reversal_perfect'
  | 'reversal_good'
  | 'enemy_defeat'
  | 'energy_full_idle'
  | 'consecutive_hits'
  | 'walker_spawn';

export type VrKacchoCombarCategory =
  | 'tactical_warn'
  | 'tactical_nova'
  | 'tactical_hp'
  | 'praise_reversal'
  | 'praise_kill'
  | 'rescue_nova'
  | 'rescue_dodge'
  | 'wave_info';

export interface VrKacchoCombarEntry {
  readonly trigger: VrKacchoCombarTrigger;
  readonly category: VrKacchoCombarCategory;
  readonly priority: VrKacchoCombarPriority;
  readonly tone: VrKacchoCombarTone;
  readonly emotion: VrBuddyCalloutEmotion;
  readonly textJa: string;
  readonly durationSec: number;
  readonly cooldownSec: number;
  readonly spin: boolean;
}

export type VrEvolutionId =
  | 'chrono_reverse'
  | 'bolt_step'
  | 'cluster_pulse'
  | 'core_siphon'
  | 'counter_shock'
  | 'arc_impact';

export type VrEvolutionCategory = 'reversal' | 'speed' | 'firepower' | 'melee';

export interface VrEvolutionDef {
  readonly id: VrEvolutionId;
  readonly nameJa: string;
  readonly shortNameJa: string;
  readonly category: VrEvolutionCategory;
  readonly categoryLabelJa: string;
  readonly icon: string;
  readonly descriptionJa: string;
  readonly accentColor: string;
}

export const VR_EVOLUTION_CATALOG: readonly VrEvolutionDef[] = [
  {
    id: 'chrono_reverse',
    nameJa: 'クロノ・リバース',
    shortNameJa: 'クロノ',
    category: 'reversal',
    categoryLabelJa: '反転',
    icon: '⏱️',
    descriptionJa: '反転成功後、敵全体の移動・攻撃速度が 1.5秒間 0.45倍 になる',
    accentColor: '#38f6ff',
  },
  {
    id: 'bolt_step',
    nameJa: 'ボルト・ステップ',
    shortNameJa: 'ボルト',
    category: 'speed',
    categoryLabelJa: 'スピード',
    icon: '⚡',
    descriptionJa: '回避ステップ地点に電撃リングを 1.5秒 残し、触れた敵へ継続ダメージ',
    accentColor: '#60a5fa',
  },
  {
    id: 'cluster_pulse',
    nameJa: 'クラスター・パルス',
    shortNameJa: 'クラスター',
    category: 'firepower',
    categoryLabelJa: '重火力',
    icon: '💥',
    descriptionJa: '通常パルス 4発ごとに着弾小爆発（範囲ダメージ＋衝撃リング）が発生',
    accentColor: '#fb923c',
  },
  {
    id: 'core_siphon',
    nameJa: 'コア・サイフォン',
    shortNameJa: 'サイフォン',
    category: 'firepower',
    categoryLabelJa: '重火力',
    icon: '🔋',
    descriptionJa: '敵撃破ごとにエネルギー +25 ＆ 3秒間 移動速度 1.25倍',
    accentColor: '#34d399',
  },
  {
    id: 'counter_shock',
    nameJa: 'カウンター・ショック',
    shortNameJa: 'ショック',
    category: 'melee',
    categoryLabelJa: '近接',
    icon: '🌀',
    descriptionJa: '反転成功時に周囲 6m へ衝撃波を放ち、周囲の敵へダメージ＆ひるみ付与',
    accentColor: '#a78bfa',
  },
  {
    id: 'arc_impact',
    nameJa: 'アーク・インパクト',
    shortNameJa: 'アーク',
    category: 'melee',
    categoryLabelJa: '近接',
    icon: '🔥',
    descriptionJa: '距離 7m 以内の「とくしゅ」またはカウンター強化弾が威力 1.6倍＆HP+5回復',
    accentColor: '#fbbf24',
  },
] as const;

export interface VrCombatActionCheckInput {
  readonly phase: VrScenePhase;
  readonly activeRunId: number;
  readonly eventRunId: number;
  readonly accessMode: VrAccessMode;
  readonly stageId: VrStageId | null;
  readonly action: VrCombatActionKind;
  readonly targetKind: VrTargetKind;
}

/**
 * 敵または練習ホログラムターゲットが放出する予告波（Telegraph Wave）仕様。
 * `attackId` は1回の攻撃につき一意であり、同一 `attackId` からのエネルギー吸収は最大1回に制限される。
 */
export interface VrTelegraphWaveSpec {
  readonly attackId: string;
  readonly sourceEnemyId: string;
  readonly sourceKind: VrEnemyKind;
  readonly shape: VrTelegraphShape;
  readonly strength: VrTelegraphStrength;
  readonly originX: number;
  readonly originY: number;
  readonly originZ: number;
  /** `shape === 'line'` の正規化水平方向ベクトル（`'ring'` 時は 0, 1） */
  readonly dirX: number;
  readonly dirZ: number;
  /** `'ring'` の場合は衝撃波外半径 (m)、`'line'` の場合は直線ビーム半幅 (m) */
  readonly radiusM: number;
  /** `'line'` の場合の射程長 (m)、`'ring'` の場合は 0 */
  readonly lengthM: number;
  readonly spawnMissionTimeSec: number;
  readonly impactMissionTimeSec: number;
  readonly damage: number;
}

export interface VrActiveTelegraphState extends VrTelegraphWaveSpec {
  reversalCueEmitted: boolean;
  absorbed: boolean;
  resolved: boolean;
}

export interface VrEnemySnapshot {
  readonly id: string;
  readonly kind: VrEnemyKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly aimHeightOffsetM: number;
  readonly hitRadiusM: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly state: VrEnemyAiState;
  readonly stunRemainingSec: number;
  readonly flinchRemainingSec?: number;
  readonly isArmored: boolean;
  readonly alive: boolean;
}

export interface VrEnemyWaveProgress {
  readonly stageId: VrStageId | null;
  readonly waveIndex: number;
  readonly totalWaves: number;
  readonly waveObjectiveJa: string;
  readonly remainingTargetsInWave: number;
  readonly allWavesEnemiesCleared: boolean;
  readonly requiresTerminalToFinish: boolean;
  readonly practiceReversalDone: boolean;
  readonly awaitingNextWaveAdvance?: boolean;
}

export interface VrPulseProjectileRenderItem {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly scale: number;
  readonly empowered?: boolean;
}

export interface VrTelegraphRenderItem {
  readonly attackId: string;
  readonly shape: VrTelegraphShape;
  readonly strength: VrTelegraphStrength;
  readonly originX: number;
  readonly originY: number;
  readonly originZ: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly radiusM: number;
  readonly lengthM: number;
  readonly progress01: number;
  readonly isInReversalWindow: boolean;
  readonly isInPerfectWindow?: boolean;
  /** 敵周囲の収束リング表示用座標（省略時は origin を使用） */
  readonly enemyX?: number;
  readonly enemyY?: number;
  readonly enemyZ?: number;
  readonly enemyRingRadiusM?: number;
}

export interface VrCombatStageRuleConfig {
  readonly maxShield: number;
  readonly maxEnergy: number;
  readonly dodgeCooldownSec: number;
  readonly dodgeDurationSec: number;
  readonly dodgeInvulnSec: number;
  readonly reversalWindowPerfectSec?: number;
  readonly reversalWindowStandardSec: number;
  readonly reversalWindowPracticeSec: number;
  readonly reversalComboWindowSec: number;
}

export interface VrDodgeAttemptResult {
  readonly started: boolean;
  readonly reason:
    | 'ok'
    | 'cooldown'
    | 'paused'
    | 'not_playing'
    | VrActionCheckResult['reason'];
  readonly dashDirX: number;
  readonly dashDirZ: number;
  readonly reversalTriggered: boolean;
  readonly reversalGrade: VrReversalGrade;
  readonly reversedAttackIds: readonly string[];
  readonly reversedSourceEnemyIds: readonly string[];
  readonly totalEnergyGained: number;
  readonly energyAfter: number;
  readonly comboMultiplierAfter: number;
  readonly novaBecameReady: boolean;
  readonly heaviestStrength: VrTelegraphStrength | null;
}

export interface VrPulseAttemptResult {
  readonly fired: boolean;
  readonly reason:
    | 'ok'
    | 'fire_interval'
    | 'paused'
    | 'not_playing'
    | VrActionCheckResult['reason'];
}

export interface VrZeroNovaAttemptResult {
  readonly activated: boolean;
  readonly reason:
    | 'ok'
    | 'insufficient_energy'
    | 'paused'
    | 'not_playing'
    | VrActionCheckResult['reason'];
  readonly energyAfter: number;
  readonly clearedWaveCount: number;
}

export interface VrTerminalAttemptResult {
  readonly activated: boolean;
  readonly reason:
    | 'ok'
    | 'terminal_cooldown'
    | 'paused'
    | 'not_playing'
    | VrActionCheckResult['reason'];
  readonly energyGained: number;
  readonly shieldHealed: number;
  readonly energyAfter: number;
  readonly shieldAfter: number;
  readonly novaBecameReady: boolean;
}

export type VrCombatLogicEvent =
  | {
      readonly type: 'reversal_window_entered';
      readonly attackId: string;
      readonly sourceEnemyId: string;
      readonly strength: VrTelegraphStrength;
    }
  | {
      readonly type: 'reversal_succeeded';
      readonly attackIds: readonly string[];
      readonly sourceEnemyIds: readonly string[];
      readonly grade: Exclude<VrReversalGrade, 'miss'>;
      readonly energyGain: number;
      readonly energyAfter: number;
      readonly comboMultiplier: number;
      readonly heavy: boolean;
      readonly novaBecameReady: boolean;
    }
  | {
      readonly type: 'combo_expired';
    }
  | {
      readonly type: 'player_hit';
      readonly attackId: string;
      readonly sourceEnemyId: string;
      readonly sourceKind: VrEnemyKind;
      readonly shape: VrTelegraphShape;
      readonly damage: number;
      readonly shieldAfter: number;
      readonly lowShieldNow: boolean;
      readonly defeatedPlayer: boolean;
    }
  | {
      readonly type: 'wave_expired_harmless';
      readonly attackId: string;
    }
  | {
      readonly type: 'zero_nova_cast';
      readonly clearedWaveCount: number;
    }
  | {
      readonly type: 'terminal_activated';
      readonly energyGained: number;
      readonly shieldHealed: number;
      readonly novaBecameReady: boolean;
    }
  | {
      readonly type: 'run_finished';
      readonly summary: VrCombatResultSummary;
    };

export interface VrCombatLogicState {
  readonly runId: number;
  readonly phase: VrScenePhase;
  readonly accessMode: VrAccessMode;
  readonly stageId: VrStageId | null;
  readonly outcome: VrCombatOutcome;
  readonly isPaused: boolean;
  readonly missionTimeSec: number;
  readonly shield: number;
  readonly maxShield: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly comboMultiplier: number;
  readonly maxComboMultiplier: number;
  readonly lastReversalMissionTimeSec: number | null;
  readonly comboRemainingSec: number;
  readonly counterBoostRemainingSec: number;
  readonly dodgeCooldownRemainingSec: number;
  readonly dodgeActiveRemainingSec: number;
  readonly invulnRemainingSec: number;
  readonly dashDirX: number;
  readonly dashDirZ: number;
  readonly pulseCooldownRemainingSec: number;
  readonly terminalCooldownRemainingSec: number;
  readonly defeatedCount: number;
  readonly reversalCount: number;
  readonly perfectReversalCount: number;
  readonly zeroNovaUsedCount: number;
  readonly terminalUsedCount: number;
  readonly damageTaken: number;
  readonly lastHitReason: VrDefeatReasonKind;
  readonly activeWaves: readonly VrActiveTelegraphState[];
}

export interface VrScoreCalcInput {
  readonly stageId: VrStageId;
  readonly outcome: 'victory' | 'defeat' | 'aborted';
  readonly missionTimeMs: number;
  readonly defeatedCount: number;
  readonly reversalCount: number;
  readonly perfectReversalCount?: number;
  readonly maxComboMultiplier: number;
  readonly zeroNovaUsedCount: number;
  readonly damageTaken: number;
  readonly remainingShield?: number;
  readonly maxShield?: number;
  readonly destructionBonusScore?: number;
}

export interface VrCombatResultSummary {
  readonly runId: number;
  readonly stageId: VrStageId;
  readonly stageTitleJa: string;
  readonly outcome: 'victory' | 'defeat' | 'aborted';
  readonly missionTimeMs: number;
  readonly totalScore: number;
  readonly rank: VrCombatRank;
  readonly defeatedCount: number;
  readonly reversalCount: number;
  readonly perfectReversalCount: number;
  readonly maxComboMultiplier: number;
  readonly zeroNovaUsedCount: number;
  readonly terminalUsedCount: number;
  readonly damageTaken: number;
  readonly remainingShield: number;
  readonly acquiredEvolutions: readonly VrEvolutionDef[];
  readonly isNewBest: boolean;
  /** 仮記録表示のみ（街の財布残高・本番経済台帳には一切書き込まない） */
  readonly mockRewardLabel: string;
  readonly defeatHintTitleJa: string | null;
  readonly defeatHintBodyJa: string | null;
}

// =============================================================================
// Web Audio 戦闘サウンドエンジン契約（Agent E <-> Agent D）
// =============================================================================

export type VrCombatBgmTrackId =
  | 'clean_lab_pulse'
  | 'zero_frontier_engage'
  | 'story_tension';

export type VrStoryMissionId =
  | 'chapter1_lab'
  | 'chapter1_boss_atlas'
  | 'sector02_cyber_takeshiba';

export type VrStorySpeakerId = 'aria' | 'kaccho' | 'blaze';

export type VrStoryKenBurnsPreset =
  | 'zoom_in_right'
  | 'zoom_in_left'
  | 'pan_up_zoom';

export interface VrStoryPanelDef {
  readonly panelIndex: number;
  readonly imageBasename: string;
  readonly speaker: VrStorySpeakerId;
  readonly speakerLabelJa: string;
  readonly textJa: string;
  readonly kenBurns: VrStoryKenBurnsPreset;
  readonly durationSec: number;
}

export interface VrStoryMissionDef {
  readonly stageId: VrStoryMissionId;
  readonly aliasId: string;
  readonly sectorCode: string;
  readonly missionTitleJa: string;
  readonly accentColor: string;
  readonly fallbackGradientCss: string;
  readonly panels: readonly [VrStoryPanelDef, VrStoryPanelDef, VrStoryPanelDef];
  readonly briefObjectivesJa: readonly [string, string, string];
}

export const VR_DIVE_TRANSITION_CONSTANTS = {
  FULL_DURATION_SEC: 2.0,
  REMATCH_DURATION_SEC: 0.6,
  FULL_FLASH_START_SEC: 1.45,
  REMATCH_FLASH_START_SEC: 0.25,
  FOV_MAX_DEG: 12.0,
  FOV_LOW_STIM_MAX_DEG: 5.0,
  FOV_DECAY_DURATION_SEC: 0.55,
} as const;

export type VrDiveTransitionPhase = 'inactive' | 'tunnel' | 'flash';

export interface VrDiveTransitionHudSnapshot {
  readonly active: boolean;
  readonly isShortRematch: boolean;
  readonly phase: VrDiveTransitionPhase;
  readonly elapsedSec: number;
  readonly durationSec: number;
  readonly progress01: number;
  readonly syncPercent: number;
  readonly flashAlpha01: number;
  readonly sectorCode: string;
  readonly stageTitleJa: string;
}

export const VR_KACCHO_ADVICE_CONSTANTS = {
  MIN_COOLDOWN_SEC: 8.0,
  DISPLAY_DURATION_SEC: 3.4,
  OPENING_CALL_DELAY_SEC: 1.5,
  SHIELD_PINCH_RATIO: 0.4,
  REVERSAL_CHANCE_SCENE_COOLDOWN_SEC: 16.0,
  BIG_CHANCE_SCENE_COOLDOWN_SEC: 6.0,
} as const;

export type VrKacchoAdviceSceneId =
  | 'opening_call'
  | 'reversal_chance'
  | 'energy_full'
  | 'shield_pinch'
  | 'big_chance'
  | 'pace_climax';

export type VrKacchoAdvicePriority = 1 | 2;

export interface VrKacchoAdviceEntry {
  readonly sceneId: VrKacchoAdviceSceneId;
  readonly priority: VrKacchoAdvicePriority;
  readonly textJa: string;
  readonly emotion: VrBuddyCalloutEmotion;
  readonly tone: VrKacchoCombarTone;
  readonly durationSec: number;
  readonly bounce: boolean;
  readonly glow: boolean;
}

export interface VrKacchoActiveAdviceState {
  readonly seq: number;
  readonly entry: VrKacchoAdviceEntry;
  readonly startedAtSec: number;
  readonly expiresAtSec: number;
}

export type VrRealSfxKey =
  | 'vr_pulse_shot'
  | 'vr_counter_shot'
  | 'vr_hit_confirm'
  | 'vr_cluster_boom'
  | 'vr_enemy_charge'
  | 'vr_reversal_slash'
  | 'vr_reversal_charge'
  | 'vr_reversal_gain'
  | 'vr_step_boost'
  | 'vr_drone_fire'
  | 'vr_cannon_fire'
  | 'vr_impact_boom'
  | 'vr_mech_step_1'
  | 'vr_mech_step_2'
  | 'vr_mech_step_3'
  | 'vr_defeat_drone'
  | 'vr_defeat_walker'
  | 'vr_mech_collapse'
  | 'vr_nova_release'
  | 'vr_nova_blast'
  | 'vr_nova_hit'
  | 'vr_player_hit'
  | 'vr_evo_pick'
  | 'vr_evo_chrono'
  | 'vr_evo_bolt'
  | 'vr_evo_heal'
  // PR #3: ロビー・カード発行・ショップ・Z-カード専用技（すべてオンデマンド読み込み）
  | 'vr_ui_confirm_10'
  | 'vr_ui_confirm_14'
  | 'vr_shop_register'
  | 'vr_card_display_1'
  | 'vr_item_get_2'
  | 'vr_card_gleam_1'
  | 'vr_card_gleam_3'
  | 'vr_stadium_cheer'
  | 'vr_cheer_applause'
  | 'vr_missile'
  | 'vr_melee_hit_4'
  | 'vr_cannon_fire_2'
  | 'vr_warp'
  // PR #4: ボス ATLAS-01 専用実録効果音（すべてオンデマンド読み込み preload: false）
  | 'vr_space_base_siren'
  | 'vr_alarm_siren'
  | 'vr_mech_boot_2'
  | 'vr_giant_mech_arm_3'
  | 'vr_glass_shatter_1'
  | 'vr_rock_split'
  // PR #6: 第2章 狙撃ドローン・公開マッチ大歓声（オンデマンド読込）
  | 'vr_heavy_sniper_fire'
  | 'vr_radar_detector'
  | 'vr_big_applause'
  // PR #9: 電脳竹芝 建造物＆外壁パネル破壊音（すべてオンデマンド読込）
  | 'vr_structure_collapse_lg_1'
  | 'vr_structure_collapse_lg_2'
  | 'vr_structure_collapse_sm_1'
  | 'vr_structure_collapse_sm_2';

export interface VrRealSfxSpec {
  readonly key: VrRealSfxKey;
  readonly filename: string;
  readonly preload: boolean;
  readonly gain: number;
  readonly minIntervalSec: number;
  readonly pitchMin: number;
  readonly pitchMax: number;
  readonly maxConcurrent: number;
  readonly sendWet: boolean;
}

export type VrCombatSeKind =
  | 'pulse_fire'
  | 'pulse_hit'
  | 'dodge_step'
  | 'telegraph_charge'
  | 'reversal_window_cue'
  | 'reversal_success'
  | 'nova_ready'
  | 'zero_nova_cast'
  | 'nova_hit'
  | 'cluster_boom'
  | 'enemy_defeat'
  | 'player_hit'
  | 'shield_low_warn'
  | 'terminal_activate'
  | 'result_fanfare'
  | 'vr_ui_click'
  | 'sentinel_footstep'
  | 'enemy_plasma_fire'
  | 'enemy_projectile_impact'
  | 'evo_pick'
  | 'evo_chrono'
  | 'evo_bolt'
  | 'evo_heal'
  // PR #3: ロビー・発行機・ショップ・Z-カード必殺技 SE
  | 'ui_confirm'
  | 'shop_register'
  | 'card_issue_start'
  | 'card_issue_reveal'
  | 'card_tri_missile'
  | 'card_plasma_blade'
  | 'card_atlas_buster'
  | 'card_zero_infinity'
  // PR #4: ATLAS-01 ボス専用 SE
  | 'boss_intro_warning'
  | 'boss_phase2_alarm'
  | 'boss_laser_sweep'
  | 'boss_slam_impact'
  | 'boss_missile_launch'
  | 'boss_armor_break'
  | 'boss_defeat_climax'
  // PR #5: 電脳竹芝 戦術ブーストパッド発動 SE
  | 'boost_pad_trigger'
  // PR #6: 狙撃ドローン・データリレー破壊・公開マッチ大歓声 SE
  | 'sniper_lock_cue'
  | 'sniper_fire'
  | 'relay_destroy'
  | 'relay_all_break'
  | 'audience_cheer'
  // PR #7: フルダイブ突入＆カッチョ助言チャイム SE
  | 'vr_dive_warp'
  | 'kaccho_chime'
  // PR #9: 破壊可能建造物＆外壁ネオンパネル破壊 SE
  | 'destructible_hit'
  | 'destructible_break_large'
  | 'destructible_break_small'
  | 'destructible_break_glass';

export interface VrCombatSePayload {
  readonly kind: VrCombatSeKind;
  readonly comboMultiplier?: number;
  readonly energyGain?: number;
  readonly heavy?: boolean;
  readonly armored?: boolean;
  readonly empowered?: boolean;
  readonly enemyKind?: VrEnemyKind;
  readonly outcome?: 'victory' | 'defeat' | 'aborted';
  readonly rank?: VrCombatRank;
  readonly distanceM?: number;
  readonly cardRarity?: VrZCardRarity;
}

export interface VrZCardCombatModifiers {
  readonly equippedCardIds: readonly VrZCardId[];
  readonly pulseIntervalScale: number;
  readonly pulseSpeedScale: number;
  readonly reversalWindowBonusSec: number;
  readonly damageTakenScale: number;
  readonly dodgeDistanceScale: number;
  readonly hasThunderPhantom: boolean;
  readonly hasChronoDistortion: boolean;
  readonly hasZeroInfinity: boolean;
  readonly specialMoveId: VrSpecialMoveId;
  readonly specialMoveLabelEn: string;
  readonly specialMoveLabelJa: string;
  readonly specialMoveIcon: string;
}

export interface VrCombatBgmIntensityParams {
  readonly waveIndex: number;
  readonly totalWaves: number;
  readonly comboMultiplier: number;
  readonly lowShield: boolean;
}

export interface IVrCombatAudioEngine {
  unlockAndResume(): void;
  startBgm(trackId: VrCombatBgmTrackId, initialWave?: number): void;
  stopBgm(immediate?: boolean): void;
  startStoryBgm?(): void;
  stopStoryBgm?(fadeSec?: number): void;
  setPaused(paused: boolean): void;
  setBgmIntensity(params: VrCombatBgmIntensityParams): void;
  triggerReversalDucking(): void;
  playSe(event: VrCombatSePayload): void;
  preloadSfxKey?(key: VrRealSfxKey): void;
  syncMasterAudio(muted: boolean, masterVolume01: number): void;
  stopAllImmediate(): void;
  dispose(): void;
}

// =============================================================================
// HUD・UI スナップショット契約（Agent D <-> App.tsx）
// =============================================================================

export interface VrLockOnHudTarget {
  readonly enemyId: string;
  readonly kind: VrEnemyKind;
  /** 画面上の正規化座標 (0.0 = 左/上端 〜 1.0 = 右/下端) */
  readonly screenX01: number;
  readonly screenY01: number;
  readonly hp01: number;
  readonly distanceM: number;
  readonly isStunned: boolean;
}

export interface VrReversalPopupSnapshot {
  readonly seq: number;
  readonly grade: Exclude<VrReversalGrade, 'miss'>;
  readonly energyGain: number;
  readonly comboMultiplier: number;
  readonly labelJa: string;
}

export interface VrKacchoHudCallout {
  readonly seq: number;
  readonly kind: VrBuddyCalloutKind;
  readonly textJa: string;
  readonly emotion: VrBuddyCalloutEmotion;
  readonly tone?: VrKacchoCombarTone;
  readonly priority?: VrKacchoCombarPriority;
  readonly sceneId?: VrKacchoAdviceSceneId;
  readonly isAdviceBubble?: boolean;
}

export type VrDiveCommsSpeaker = 'aria' | 'kaccho' | 'blaze';

export interface VrDiveCommsLine {
  readonly id: string;
  readonly speaker: VrDiveCommsSpeaker;
  readonly speakerTag: string;
  readonly textJa: string;
  readonly durationSec: number;
  readonly emotion: VrBuddyCalloutEmotion;
}

export interface VrDiveCommsHudSnapshot {
  readonly active: boolean;
  readonly isFirstDiveScript: boolean;
  readonly lineIndex: number;
  readonly totalLines: number;
  readonly speaker: VrDiveCommsSpeaker;
  readonly speakerTag: string;
  readonly textJa: string;
  readonly emotion: VrBuddyCalloutEmotion;
  readonly remainingSec: number;
}

export interface VrBossHudSnapshot {
  readonly active: boolean;
  readonly nameJa: string;
  readonly codeName: string;
  readonly variantId?: VrBossVariantId;
  readonly warningBannerTitle?: string;
  readonly warningBannerSubtitle?: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly armor: number;
  readonly maxArmor: number;
  readonly isBroken: boolean;
  readonly breakRemainingSec: number;
  readonly breakDurationSec: number;
  readonly phase: VrBossPhase;
  readonly activeAttack: VrBossAttackKind | null;
  readonly introBannerRemainingSec: number;
  readonly introBannerProgress01: number;
}

export interface VrCombatHudSnapshot {
  readonly active: boolean;
  readonly runId: number;
  readonly phase: VrScenePhase;
  readonly accessMode: VrAccessMode;
  readonly stageId: VrStageId | null;
  readonly stageTitleJa: string;
  readonly isPaused: boolean;
  readonly lowStimulus: boolean;
  readonly missionTimeMs: number;
  readonly shield: number;
  readonly maxShield: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly isNovaReady: boolean;
  readonly comboMultiplier: number;
  readonly comboRemainingSec: number;
  readonly counterBoostRemainingSec: number;
  readonly reversalCount: number;
  readonly defeatedCount: number;
  readonly dodgeCooldownRemainingSec: number;
  readonly dodgeCooldownTotalSec: number;
  readonly isFiringPulse: boolean;
  readonly isDodging: boolean;
  readonly isInReversalFlashWindow: boolean;
  readonly waveIndex: number;
  readonly totalWaves: number;
  readonly waveObjectiveJa: string;
  readonly remainingTargetsInWave: number;
  readonly terminalAvailable: boolean;
  readonly terminalCooldownRemainingSec: number;
  readonly nearbyTerminal: boolean;
  readonly nearbyTerminalDistM: number;
  readonly lockOnTarget: VrLockOnHudTarget | null;
  readonly reversalPopup: VrReversalPopupSnapshot | null;
  readonly kacchoCallout: VrKacchoHudCallout | null;
  readonly diveComms: VrDiveCommsHudSnapshot | null;
  readonly diveTransition: VrDiveTransitionHudSnapshot | null;
  readonly hitFlash01: number;
  readonly reversalFlash01: number;
  readonly novaFlash01: number;
  readonly novaCutinRemainingSec: number;
  readonly novaCutinSeq: number;
  readonly activeSpecialMoveId: VrSpecialMoveId;
  readonly activeSpecialMoveLabelEn: string;
  readonly activeSpecialMoveLabelJa: string;
  readonly activeSpecialMoveIcon: string;
  readonly equippedCardIds: readonly VrZCardId[];
  readonly chronoPiercingReady: boolean;
  readonly pendingEvolutionChoices: readonly VrEvolutionDef[] | null;
  readonly pendingEvolutionAfterWave: number;
  readonly activeEvolutions: readonly VrEvolutionDef[];
  readonly combatResult: VrCombatResultSummary | null;
  readonly tutorial: VrTutorialHudSnapshot;
  readonly boss: VrBossHudSnapshot | null;
  readonly dataRelay: VrDataRelayHudSnapshot | null;
  readonly blazePace: VrBlazePaceHudSnapshot | null;
  readonly boostRemainingSec: number;
  readonly boostEnergyBonus: number;
  readonly boostDodgeCdRemainingSec: number;
  readonly isLowShieldDanger: boolean;
  readonly lowShieldSeverity01: number;
  readonly damagePopup: VrDamagePopupSnapshot | null;
  readonly vsCard: VrVsCardHudSnapshot | null;
  readonly specialHitPopup: VrSpecialHitPopupSnapshot | null;
  readonly destructionPopup: VrDestructionPopupSnapshot | null;
}

export const VR_DESTRUCTIBLE_CONSTANTS = {
  PROP_SCORE_REWARD: 250,
  FACADE_PANEL_SCORE_REWARD: 150,
  DESTROY_ENERGY_GAIN: 6,
  POPUP_DURATION_SEC: 1.15,
  HIT_FLASH_DURATION_SEC: 0.16,
  CAMERA_WALL_MARGIN_M: 0.85,
  CAMERA_MIN_SAFE_DIST_M: 2.4,
  CAMERA_COLLISION_PADDING_M: 0.25,
} as const;

export type VrDestructibleKind =
  | 'cyber_kiosk'
  | 'holo_ad_tower'
  | 'neon_barricade'
  | 'facade_neon_panel';

export type VrDestructibleSfxStyle =
  | 'small_structure'
  | 'glass_tower'
  | 'heavy_structure'
  | 'glass_panel';

export interface VrDestructibleSpec {
  readonly id: string;
  readonly kind: VrDestructibleKind;
  readonly labelJa: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly aimHeightM: number;
  readonly collisionRadiusM: number;
  readonly hitRadiusM: number;
  readonly maxHp: number;
  readonly scoreReward: number;
  readonly energyReward: number;
  readonly sfxStyle: VrDestructibleSfxStyle;
  readonly hostMonolithId?: string;
  readonly rotY?: number;
  readonly accentHex: number;
}

export interface VrDestructibleRuntimeState extends VrDestructibleSpec {
  readonly hp: number;
  readonly destroyed: boolean;
  readonly hitFlashTimerSec: number;
}

export interface VrDestructionPopupSnapshot {
  readonly seq: number;
  readonly labelJa: string;
  readonly scoreGain: number;
  readonly energyGain: number;
  readonly isFacadePanel: boolean;
}

export interface VrCameraWallAvoidanceResult {
  readonly obstructed: boolean;
  readonly safeDistanceM: number;
  readonly hitMonolithId: string | null;
}

export const VR_DAMAGE_FEEDBACK_CONSTANTS = {
  VIGNETTE_DURATION_SEC: 0.34,
  SUIT_FLASH_DURATION_SEC: 0.24,
  HEAVY_DAMAGE_THRESHOLD: 15,
  LOW_SHIELD_DANGER_RATIO: 0.35,
  LOW_SHIELD_WARN_INTERVAL_SEC: 2.6,
  PLAYER_KNOCKBACK_LIGHT_M: 0.48,
  PLAYER_KNOCKBACK_HEAVY_M: 0.85,
  DAMAGE_POPUP_DURATION_SEC: 0.72,
} as const;

export const VR_VS_CARD_CONSTANTS = {
  DURATION_SEC: 1.6,
} as const;

export const VR_SPECIAL_MOVE_CONSTANTS = {
  PLASMA_BLADE_DASH_DURATION_SEC: 0.16,
  PLASMA_BLADE_SLASH_RADIUS_M: 8.2,
  PLASMA_BLADE_HITSTOP_SEC: 0.08,
  PLASMA_BLADE_DETONATE_DELAY_SEC: 0.12,
  PLASMA_BLADE_AFTERIMAGE_COUNT: 4,
  TRI_MISSILE_STAGGER_SEC: 0.08,
  ATLAS_BUSTER_CHARGE_DURATION_SEC: 0.14,
  ATLAS_BUSTER_BEAM_DURATION_SEC: 0.65,
  ATLAS_BUSTER_BEAM_DIAMETER_M: 2.4,
  ATLAS_BUSTER_TICK_COUNT: 4,
  SPECIAL_HIT_POPUP_DURATION_SEC: 1.15,
} as const;

export interface VrPlayerDamageFeedbackState {
  readonly hitVignetteAlpha01: number;
  readonly suitHitFlash01: number;
  readonly isLowShieldDanger: boolean;
  readonly lowShieldSeverity01: number;
}

export interface VrDamagePopupSnapshot {
  readonly seq: number;
  readonly damage: number;
  readonly heavy: boolean;
}

export interface VrVsCardSpec {
  readonly stageId: Exclude<VrStageId, 'practice_abstract'>;
  readonly headerTag: string;
  readonly titleJa: string;
  readonly subtitleJa: string;
  readonly quoteJa: string;
  readonly accentColor: string;
  readonly secondaryColor: string;
  readonly icon: string;
}

export interface VrVsCardHudSnapshot {
  readonly active: boolean;
  readonly stageId: Exclude<VrStageId, 'practice_abstract'>;
  readonly headerTag: string;
  readonly titleJa: string;
  readonly subtitleJa: string;
  readonly quoteJa: string;
  readonly accentColor: string;
  readonly secondaryColor: string;
  readonly icon: string;
  readonly elapsedSec: number;
  readonly durationSec: number;
  readonly progress01: number;
}

export interface VrSpecialHitPopupSnapshot {
  readonly seq: number;
  readonly specialMoveId: VrSpecialMoveId;
  readonly hitCount: number;
  readonly labelJa: string;
}

export type VrPlasmaBladePhase =
  | 'idle'
  | 'dash'
  | 'slash_hitstop'
  | 'delayed_detonate'
  | 'done';

export interface VrPlasmaBladeSequenceEval {
  readonly phase: VrPlasmaBladePhase;
  readonly dashProgress01: number;
  readonly afterimageIndex: number;
  readonly shouldTriggerSlash: boolean;
  readonly shouldTriggerDetonate: boolean;
  readonly isFinished: boolean;
}

export interface VrAtlasBusterSequenceEval {
  readonly phase: 'idle' | 'charge' | 'beam' | 'done';
  readonly chargeProgress01: number;
  readonly beamProgress01: number;
  readonly shouldFireBeam: boolean;
  readonly activeTickIndex: number;
  readonly isFinished: boolean;
}

export function createInitialVrCombatHudSnapshot(): VrCombatHudSnapshot {
  return {
    active: false,
    runId: 0,
    phase: 'city',
    accessMode: 'family',
    stageId: null,
    stageTitleJa: '',
    isPaused: false,
    lowStimulus: false,
    missionTimeMs: 0,
    shield: VR_COMBAT_CONSTANTS.PLAYER_MAX_SHIELD,
    maxShield: VR_COMBAT_CONSTANTS.PLAYER_MAX_SHIELD,
    energy: 0,
    maxEnergy: VR_COMBAT_CONSTANTS.PLAYER_MAX_ENERGY,
    isNovaReady: false,
    comboMultiplier: VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN,
    comboRemainingSec: 0,
    counterBoostRemainingSec: 0,
    reversalCount: 0,
    defeatedCount: 0,
    dodgeCooldownRemainingSec: 0,
    dodgeCooldownTotalSec: VR_COMBAT_CONSTANTS.DODGE_COOLDOWN_SEC,
    isFiringPulse: false,
    isDodging: false,
    isInReversalFlashWindow: false,
    waveIndex: 1,
    totalWaves: 3,
    waveObjectiveJa: '',
    remainingTargetsInWave: 0,
    terminalAvailable: false,
    terminalCooldownRemainingSec: 0,
    nearbyTerminal: false,
    nearbyTerminalDistM: Infinity,
    lockOnTarget: null,
    reversalPopup: null,
    kacchoCallout: null,
    diveComms: null,
    diveTransition: null,
    hitFlash01: 0,
    reversalFlash01: 0,
    novaFlash01: 0,
    novaCutinRemainingSec: 0,
    novaCutinSeq: 0,
    activeSpecialMoveId: 'zero_nova',
    activeSpecialMoveLabelEn: 'ZERO NOVA',
    activeSpecialMoveLabelJa: 'ゼロ・ノヴァ',
    activeSpecialMoveIcon: '💥',
    equippedCardIds: [],
    chronoPiercingReady: false,
    pendingEvolutionChoices: null,
    pendingEvolutionAfterWave: 0,
    activeEvolutions: [],
    combatResult: null,
    tutorial: createInitialVrTutorialHudSnapshot(),
    boss: null,
    dataRelay: null,
    blazePace: null,
    boostRemainingSec: 0,
    boostEnergyBonus: 0,
    boostDodgeCdRemainingSec: 0,
    isLowShieldDanger: false,
    lowShieldSeverity01: 0,
    damagePopup: null,
    vsCard: null,
    specialHitPopup: null,
    destructionPopup: null,
  };
}

// =============================================================================
// PR #10A (UPGRADE-ZF8A-VR-SUIT-CUSTOMIZE): VRスーツ・カスタマイズ（4階級・8カラー・3部位12パーツ）
// =============================================================================

export interface VrSuitTierBadgeMeta {
  readonly tier: VrSuitTier;
  readonly order: number;
  readonly labelEn: 'STANDARD' | 'PRO' | 'ELITE' | 'ICON';
  readonly labelJa: string;
  readonly borderColor: string;
  readonly badgeBg: string;
  readonly textColor: string;
  readonly glowColor: string;
}

export const VR_SUIT_TIER_META: Readonly<Record<VrSuitTier, VrSuitTierBadgeMeta>> = {
  standard: {
    tier: 'standard',
    order: 0,
    labelEn: 'STANDARD',
    labelJa: '標準',
    borderColor: '#7dd3fc',
    badgeBg: 'rgba(14, 116, 144, 0.88)',
    textColor: '#e0f2fe',
    glowColor: 'rgba(56, 189, 248, 0.28)',
  },
  pro: {
    tier: 'pro',
    order: 1,
    labelEn: 'PRO',
    labelJa: 'プロ仕様',
    borderColor: '#34d399',
    badgeBg: 'linear-gradient(135deg, #0284c7, #10b981)',
    textColor: '#ecfdf5',
    glowColor: 'rgba(52, 211, 153, 0.42)',
  },
  elite: {
    tier: 'elite',
    order: 2,
    labelEn: 'ELITE',
    labelJa: 'エリート',
    borderColor: '#fbbf24',
    badgeBg: 'linear-gradient(135deg, #d97706, #fbbf24)',
    textColor: '#fffbeb',
    glowColor: 'rgba(251, 191, 36, 0.48)',
  },
  icon: {
    tier: 'icon',
    order: 3,
    labelEn: 'ICON',
    labelJa: '象徴・王者',
    borderColor: '#67e8f9',
    badgeBg: 'linear-gradient(135deg, #06b6d4, #a855f7, #f59e0b)',
    textColor: '#ffffff',
    glowColor: 'rgba(103, 232, 249, 0.62)',
  },
};

export interface VrSuitUnlockSpec {
  readonly initialOwned?: boolean;
  readonly autoUnlockRank?: VrDiverRank;
  readonly autoUnlockBeatBlaze?: boolean;
  readonly purchaseMinRank?: VrDiverRank;
  readonly costZc: number;
  readonly unlockHintJa: string;
}

export interface VrSuitColorDef {
  readonly id: VrSuitColorId;
  readonly category: 'color';
  readonly nameJa: string;
  readonly codeName: string;
  readonly tier: VrSuitTier;
  readonly taglineJa: string;
  readonly unlock: VrSuitUnlockSpec;
  readonly primaryHex: number;
  readonly secondaryHex: number;
  readonly accentHex: number;
  readonly accentSecondaryHex: number;
  readonly primaryCss: string;
  readonly secondaryCss: string;
  readonly accentCss: string;
  readonly accentSecondaryCss: string;
  readonly primaryEmissiveHex: number;
  readonly secondaryEmissiveHex: number;
  readonly primaryEmissiveIntensity: number;
  readonly secondaryEmissiveIntensity: number;
  readonly visorEmissiveIntensity: number;
  readonly trimEmissiveIntensity: number;
  readonly primaryRoughness: number;
  readonly primaryMetalness: number;
  readonly secondaryRoughness: number;
  readonly secondaryMetalness: number;
  readonly prismAura?: boolean;
}

export const VR_SUIT_COLOR_CATALOG: readonly VrSuitColorDef[] = [
  {
    id: 'unit_white',
    category: 'color',
    nameJa: 'スタンダード・ホワイト',
    codeName: 'UNIT WHITE',
    tier: 'standard',
    taglineJa: '清潔な白×濃灰×シアン発光の標準ダイバースーツ。',
    unlock: {
      initialOwned: true,
      costZc: 0,
      unlockHintJa: '初期所持',
    },
    primaryHex: 0xf7fbff,
    secondaryHex: 0x2a3646,
    accentHex: 0x28f2ff,
    accentSecondaryHex: 0x67e8f9,
    primaryCss: '#f7fbff',
    secondaryCss: '#2a3646',
    accentCss: '#28f2ff',
    accentSecondaryCss: '#67e8f9',
    primaryEmissiveHex: 0x283f58,
    secondaryEmissiveHex: 0x182738,
    primaryEmissiveIntensity: 0.36,
    secondaryEmissiveIntensity: 0.3,
    visorEmissiveIntensity: 1.65,
    trimEmissiveIntensity: 1.55,
    primaryRoughness: 0.34,
    primaryMetalness: 0.12,
    secondaryRoughness: 0.44,
    secondaryMetalness: 0.22,
  },
  {
    id: 'azure_pulse',
    category: 'color',
    nameJa: 'アジュール・パルス',
    codeName: 'AZURE PULSE',
    tier: 'pro',
    taglineJa: '深青×銀×高輝度シアン。公式ダイバー認定の証。',
    unlock: {
      autoUnlockRank: 'RANK_E',
      costZc: 0,
      unlockHintJa: 'RANK E 到達で自動解放',
    },
    primaryHex: 0x1e4fd6,
    secondaryHex: 0xc8d6e6,
    accentHex: 0x24ecff,
    accentSecondaryHex: 0x93c5fd,
    primaryCss: '#1e4fd6',
    secondaryCss: '#c8d6e6',
    accentCss: '#24ecff',
    accentSecondaryCss: '#93c5fd',
    primaryEmissiveHex: 0x0b2e73,
    secondaryEmissiveHex: 0x2a3f5c,
    primaryEmissiveIntensity: 0.42,
    secondaryEmissiveIntensity: 0.28,
    visorEmissiveIntensity: 1.8,
    trimEmissiveIntensity: 1.72,
    primaryRoughness: 0.28,
    primaryMetalness: 0.36,
    secondaryRoughness: 0.32,
    secondaryMetalness: 0.48,
  },
  {
    id: 'stealth_obsidian',
    category: 'color',
    nameJa: 'ステルス・オブシディアン',
    codeName: 'STEALTH OBSIDIAN',
    tier: 'pro',
    taglineJa: '漆黒×ガンメタ×エメラルド発光の隠密高機動カラー。',
    unlock: {
      costZc: 600,
      unlockHintJa: '600 ZC で購入解放',
    },
    primaryHex: 0x171c24,
    secondaryHex: 0x404b5a,
    accentHex: 0x10f5a0,
    accentSecondaryHex: 0x34d399,
    primaryCss: '#171c24',
    secondaryCss: '#404b5a',
    accentCss: '#10f5a0',
    accentSecondaryCss: '#34d399',
    primaryEmissiveHex: 0x07241b,
    secondaryEmissiveHex: 0x132620,
    primaryEmissiveIntensity: 0.32,
    secondaryEmissiveIntensity: 0.28,
    visorEmissiveIntensity: 1.85,
    trimEmissiveIntensity: 1.78,
    primaryRoughness: 0.4,
    primaryMetalness: 0.42,
    secondaryRoughness: 0.36,
    secondaryMetalness: 0.56,
  },
  {
    id: 'cyber_violet',
    category: 'color',
    nameJa: 'サイバー・バイオレット',
    codeName: 'CYBER VIOLET',
    tier: 'pro',
    taglineJa: '暗紫×黒×ネオンマゼンタ。電脳竹芝の夜に映える一着。',
    unlock: {
      autoUnlockRank: 'RANK_D',
      costZc: 0,
      unlockHintJa: 'RANK D 到達で自動解放',
    },
    primaryHex: 0x3c1e6e,
    secondaryHex: 0x161822,
    accentHex: 0xf43fff,
    accentSecondaryHex: 0xc084fc,
    primaryCss: '#3c1e6e',
    secondaryCss: '#161822',
    accentCss: '#f43fff',
    accentSecondaryCss: '#c084fc',
    primaryEmissiveHex: 0x260d4c,
    secondaryEmissiveHex: 0x1c102d,
    primaryEmissiveIntensity: 0.44,
    secondaryEmissiveIntensity: 0.28,
    visorEmissiveIntensity: 1.9,
    trimEmissiveIntensity: 1.82,
    primaryRoughness: 0.28,
    primaryMetalness: 0.4,
    secondaryRoughness: 0.38,
    secondaryMetalness: 0.44,
  },
  {
    id: 'blaze_crimson',
    category: 'color',
    nameJa: 'ブレイズ・クリムゾン',
    codeName: 'BLAZE CRIMSON',
    tier: 'elite',
    taglineJa: '鮮紅×黒×マグマオレンジ。世界 #2 BLAZE の象徴カラー！',
    unlock: {
      autoUnlockBeatBlaze: true,
      purchaseMinRank: 'RANK_D',
      costZc: 1600,
      unlockHintJa: '#2 BLAZE 記録撃破 or RANK D＆1,600 ZC',
    },
    primaryHex: 0xdc2626,
    secondaryHex: 0x191c24,
    accentHex: 0xff6a1a,
    accentSecondaryHex: 0xfbbf24,
    primaryCss: '#dc2626',
    secondaryCss: '#191c24',
    accentCss: '#ff6a1a',
    accentSecondaryCss: '#fbbf24',
    primaryEmissiveHex: 0x61100a,
    secondaryEmissiveHex: 0x26120c,
    primaryEmissiveIntensity: 0.48,
    secondaryEmissiveIntensity: 0.3,
    visorEmissiveIntensity: 1.95,
    trimEmissiveIntensity: 1.88,
    primaryRoughness: 0.24,
    primaryMetalness: 0.46,
    secondaryRoughness: 0.36,
    secondaryMetalness: 0.48,
  },
  {
    id: 'aegis_titanium',
    category: 'color',
    nameJa: 'イージス・チタニウム',
    codeName: 'AEGIS TITANIUM',
    tier: 'elite',
    taglineJa: '白銀×濃紺×アイスブルー。世界 #3 AEGIS の鉄壁カラー。',
    unlock: {
      autoUnlockRank: 'RANK_C',
      costZc: 0,
      unlockHintJa: 'RANK C 到達で自動解放',
    },
    primaryHex: 0xdce8f4,
    secondaryHex: 0x1b3052,
    accentHex: 0x72e8ff,
    accentSecondaryHex: 0xe0f2fe,
    primaryCss: '#dce8f4',
    secondaryCss: '#1b3052',
    accentCss: '#72e8ff',
    accentSecondaryCss: '#e0f2fe',
    primaryEmissiveHex: 0x2f5378,
    secondaryEmissiveHex: 0x10203a,
    primaryEmissiveIntensity: 0.44,
    secondaryEmissiveIntensity: 0.34,
    visorEmissiveIntensity: 1.92,
    trimEmissiveIntensity: 1.86,
    primaryRoughness: 0.2,
    primaryMetalness: 0.62,
    secondaryRoughness: 0.32,
    secondaryMetalness: 0.54,
  },
  {
    id: 'royal_champion',
    category: 'color',
    nameJa: 'ロイヤル・チャンピオン',
    codeName: 'ROYAL CHAMPION',
    tier: 'icon',
    taglineJa: '漆黒×シャンパンゴールド×白金発光。プロ王者格の威光。',
    unlock: {
      purchaseMinRank: 'RANK_C',
      costZc: 2800,
      unlockHintJa: 'RANK C ＆ 2,800 ZC',
    },
    primaryHex: 0x151821,
    secondaryHex: 0xe8c776,
    accentHex: 0xfff1b8,
    accentSecondaryHex: 0xf59e0b,
    primaryCss: '#151821',
    secondaryCss: '#e8c776',
    accentCss: '#fff1b8',
    accentSecondaryCss: '#f59e0b',
    primaryEmissiveHex: 0x282110,
    secondaryEmissiveHex: 0x6b511b,
    primaryEmissiveIntensity: 0.36,
    secondaryEmissiveIntensity: 0.52,
    visorEmissiveIntensity: 2.0,
    trimEmissiveIntensity: 1.95,
    primaryRoughness: 0.26,
    primaryMetalness: 0.52,
    secondaryRoughness: 0.18,
    secondaryMetalness: 0.78,
  },
  {
    id: 'phantom_zero',
    category: 'color',
    nameJa: 'ファントム・ゼロ',
    codeName: 'PHANTOM ZERO',
    tier: 'icon',
    taglineJa: '純白パール×漆黒フレーム×極光プリズム。世界 #1 ZERO への憧れ！',
    unlock: {
      purchaseMinRank: 'RANK_C',
      costZc: 4500,
      unlockHintJa: 'RANK C ＆ 4,500 ZC',
    },
    primaryHex: 0xfafdff,
    secondaryHex: 0x171c26,
    accentHex: 0x64f7ff,
    accentSecondaryHex: 0xffd96b,
    primaryCss: '#fafdff',
    secondaryCss: '#171c26',
    accentCss: '#64f7ff',
    accentSecondaryCss: '#ffd96b',
    primaryEmissiveHex: 0x3b688a,
    secondaryEmissiveHex: 0x243347,
    primaryEmissiveIntensity: 0.54,
    secondaryEmissiveIntensity: 0.38,
    visorEmissiveIntensity: 2.05,
    trimEmissiveIntensity: 2.0,
    primaryRoughness: 0.16,
    primaryMetalness: 0.48,
    secondaryRoughness: 0.22,
    secondaryMetalness: 0.68,
    prismAura: true,
  },
] as const;

export interface VrSuitPartDef {
  readonly id: VrSuitPartId;
  readonly category: VrSuitPartSlot;
  readonly nameJa: string;
  readonly codeName: string;
  readonly tier: VrSuitTier;
  readonly taglineJa: string;
  readonly visualDetailJa: string;
  readonly unlock: VrSuitUnlockSpec;
}

export const VR_SUIT_PART_CATALOG: readonly VrSuitPartDef[] = [
  // ① 頭部（4種）
  {
    id: 'head_standard',
    category: 'head',
    nameJa: '標準ヘルメット',
    codeName: 'STD HELMET',
    tier: 'standard',
    taglineJa: '軽量流線形の標準フルフェイス。',
    visualDetailJa: 'クリーンな丸みフォルム＋水平シアン発光バイザー',
    unlock: {
      initialOwned: true,
      costZc: 0,
      unlockHintJa: '初期所持',
    },
  },
  {
    id: 'head_tactical_visor',
    category: 'head',
    nameJa: '鋭角タクティカルバイザー',
    codeName: 'TACTICAL VISOR',
    tier: 'pro',
    taglineJa: '精悍な額フードと通信フィンを備えた実戦型。',
    visualDetailJa: '鋭角バイザーフード＋発光アイバー＋後方通信フィン',
    unlock: {
      autoUnlockRank: 'RANK_E',
      costZc: 450,
      unlockHintJa: 'RANK E 到達 or 450 ZC',
    },
  },
  {
    id: 'head_dual_blade',
    category: 'head',
    nameJa: 'デュアル・ブレードアンテナ',
    codeName: 'DUAL BLADE',
    tier: 'elite',
    taglineJa: '左右へ鋭く伸びる双角アンテナがエースの証。',
    visualDetailJa: '大型V字ブレードアンテナ＋発光エッジ＋後方クレスト',
    unlock: {
      purchaseMinRank: 'RANK_D',
      costZc: 1100,
      unlockHintJa: 'RANK D ＆ 1,100 ZC',
    },
  },
  {
    id: 'head_sovereign_crown',
    category: 'head',
    nameJa: 'ソブリン・王冠クレスト',
    codeName: 'SOVEREIGN CROWN',
    tier: 'icon',
    taglineJa: '発光V字クレストと側頭フィンを戴く王者の冠。',
    visualDetailJa: '高輝度王冠クレスト＋側頭大型フィン＋ホロ光冠',
    unlock: {
      purchaseMinRank: 'RANK_C',
      costZc: 2200,
      unlockHintJa: 'RANK C ＆ 2,200 ZC',
    },
  },
  // ② 肩部（4種）
  {
    id: 'shoulder_standard',
    category: 'shoulder',
    nameJa: '標準ショルダー',
    codeName: 'STD SHOULDER',
    tier: 'standard',
    taglineJa: '動きやすさ重視のコンパクト肩装甲。',
    visualDetailJa: '流線形ドームポールドロン（基本シルエット）',
    unlock: {
      initialOwned: true,
      costZc: 0,
      unlockHintJa: '初期所持',
    },
  },
  {
    id: 'shoulder_heavy_pauldron',
    category: 'shoulder',
    nameJa: '重装ポールダロン',
    codeName: 'HEAVY PAULDRON',
    tier: 'pro',
    taglineJa: '厚みを増した頼もしいプロリーグ仕様の肩甲。',
    visualDetailJa: '面取り多層シェル＋ダーク縁フレーム＋発光ライン',
    unlock: {
      costZc: 550,
      unlockHintJa: '550 ZC で購入解放',
    },
  },
  {
    id: 'shoulder_blade_fins',
    category: 'shoulder',
    nameJa: 'ブレード・フィン肩装甲',
    codeName: 'BLADE FINS',
    tier: 'elite',
    taglineJa: '外側へ跳ね上がる発光フィンで鋭いシルエットに。',
    visualDetailJa: '跳ね上げ2連ブレードフィン＋高輝度エッジライン',
    unlock: {
      purchaseMinRank: 'RANK_D',
      costZc: 1300,
      unlockHintJa: 'RANK D ＆ 1,300 ZC',
    },
  },
  {
    id: 'shoulder_imperial_mantle',
    category: 'shoulder',
    nameJa: 'インペリアル・アーマー',
    codeName: 'IMPERIAL MANTLE',
    tier: 'icon',
    taglineJa: '大型2段装甲＋高輝度ネオンラインの象徴肩甲。',
    visualDetailJa: '2段大型マント装甲＋垂直発光クレスト＋ホロフレア',
    unlock: {
      purchaseMinRank: 'RANK_C',
      costZc: 2500,
      unlockHintJa: 'RANK C ＆ 2,500 ZC',
    },
  },
  // ③ 背部（4種：TPS視点で最も「格の差」が見える象徴部位）
  {
    id: 'back_standard',
    category: 'back',
    nameJa: '標準バックパック',
    codeName: 'STD PACK',
    tier: 'standard',
    taglineJa: 'シンプルで均整の取れた標準スラスターパック。',
    visualDetailJa: 'コンパクト2基ポッド＋下部噴射ノズル',
    unlock: {
      initialOwned: true,
      costZc: 0,
      unlockHintJa: '初期所持',
    },
  },
  {
    id: 'back_twin_thruster',
    category: 'back',
    nameJa: 'ツイン・高機動スラスター',
    codeName: 'TWIN THRUSTER',
    tier: 'pro',
    taglineJa: '大きく張り出す左右2基の噴射ユニット＆発光スリット。',
    visualDetailJa: '大型ハの字スラスター2基＋上部スタビライザー＋長尺スリット',
    unlock: {
      autoUnlockRank: 'RANK_D',
      costZc: 0,
      unlockHintJa: 'RANK D 到達で自動解放',
    },
  },
  {
    id: 'back_holo_wings',
    category: 'back',
    nameJa: 'ツイン・ホロエナジーウィング',
    codeName: 'HOLO WINGS',
    tier: 'elite',
    taglineJa: '左右へ展開する半透明の光のブレード翼！',
    visualDetailJa: '多枚ブレード光の翼（脈動アニメ＋ブースト連動展開）',
    unlock: {
      autoUnlockRank: 'RANK_C',
      purchaseMinRank: 'RANK_D',
      costZc: 1800,
      unlockHintJa: 'RANK C 到達 or RANK D＆1,800 ZC',
    },
  },
  {
    id: 'back_zero_halo',
    category: 'back',
    nameJa: 'ゼロ・オーラヘイロー',
    codeName: 'ZERO HALO',
    tier: 'icon',
    taglineJa: '背後で回転する多重エネルギー光輪＋翼フィンの頂点象徴。',
    visualDetailJa: '多重回転光輪（逆回転デュアルリング＋6基パイロン＋翼フィン）',
    unlock: {
      purchaseMinRank: 'RANK_C',
      costZc: 3600,
      unlockHintJa: 'RANK C ＆ 3,600 ZC',
    },
  },
] as const;

export type VrSuitUnlockSource =
  | 'initial'
  | 'purchased'
  | 'world'
  | 'rank'
  | 'blaze'
  | 'locked';

export type VrSuitPurchaseBlockReason =
  | 'ok'
  | 'already_unlocked'
  | 'rank_auto_only'
  | 'rank_required'
  | 'insufficient_zc'
  | 'unknown_item';

export interface VrSuitItemUnlockStatus {
  readonly itemId: VrSuitItemId;
  readonly unlocked: boolean;
  readonly unlockSource: VrSuitUnlockSource;
  readonly canPurchase: boolean;
  readonly purchaseBlockReason: VrSuitPurchaseBlockReason;
  readonly costZc: number;
  readonly missingZc: number;
  readonly requiredRank: VrDiverRank | null;
}

export interface VrSuitEquipResult {
  readonly ok: boolean;
  readonly reason: 'ok' | 'locked' | 'unknown_item';
  readonly itemId: VrSuitItemId;
  readonly nextSuitCustom: VrSuitCustomSaveData;
}

export interface VrSuitPurchaseResult {
  readonly ok: boolean;
  readonly reason: VrSuitPurchaseBlockReason;
  readonly itemId: VrSuitItemId;
  readonly zcSpent: number;
  readonly nextZc: number;
  readonly nextSuitCustom: VrSuitCustomSaveData;
}

