/**
 * PHASE 7-ZF2: ZERO FRONTIER 戦闘・VFX・敵AI・HUD・本格プロシージャルWeb Audio 共通型契約（純粋 TypeScript リーフモジュール）。
 * - Three.js・React・DOM・他モジュールへの実行時依存ゼロ（`./vrTypes.ts` のみ参照）。
 * - 循環参照・TDZ 完全ゼロ、`node --experimental-strip-types` で直接ロード・単体テスト可能。
 * - Swarm 並列実装（Logic / VFX / Enemy / HUD & Manager / Audio）の単一インターフェース契約として機能する。
 */

import type {
  VrAccessMode,
  VrActionCheckResult,
  VrScenePhase,
  VrStageId,
  VrTargetKind,
} from './vrTypes.ts';

export const VR_COMBAT_CONSTANTS = {
  /** バックグラウンド復帰時の巨大 deltaTime スパイク防止上限（30FPS=0.0333s は無クランプ通過） */
  MAX_DT_SEC: 0.1,
  /** 浮動小数点丸め誤差許容幅（0.180s/0.300s 境界を厳密成立させ、0.181s/0.301s を確実に除外） */
  FLOAT_EPS: 1e-7,
  PLAYER_RADIUS_M: 0.42,
  PLAYER_MAX_SHIELD: 100,
  PLAYER_LOW_SHIELD_THRESHOLD: 35,
  PLAYER_MAX_ENERGY: 100,
  /** 回避ステップ定数 */
  DODGE_COOLDOWN_SEC: 0.8,
  DODGE_DURATION_SEC: 0.22,
  DODGE_INVULN_SEC: 0.24,
  DODGE_SPEED_MPS: 15.2,
  /** ジャスト回避『反転（REVERSAL）』受付時間（境界含む） */
  REVERSAL_WINDOW_STANDARD_SEC: 0.18,
  REVERSAL_WINDOW_PRACTICE_SEC: 0.3,
  REVERSAL_ENERGY_NORMAL: 25,
  REVERSAL_ENERGY_HEAVY: 50,
  /** 連続反転コンボ（3.0秒以内 +0.1、最大 1.5×、3.0秒超で 1.0× リセット） */
  REVERSAL_COMBO_WINDOW_SEC: 3.0,
  REVERSAL_COMBO_STEP: 0.1,
  REVERSAL_COMBO_MIN: 1.0,
  REVERSAL_COMBO_MAX: 1.5,
  /** 反転成立時の短いヒットストップ／スロー演出時間 */
  REVERSAL_HITSTOP_SEC: 0.09,
  REVERSAL_TIME_SCALE: 0.15,
  /** 広範囲パルス『ZERO NOVA』定数 */
  ZERO_NOVA_ENERGY_COST: 100,
  ZERO_NOVA_RADIUS_M: 16.5,
  ZERO_NOVA_DAMAGE: 110,
  ZERO_NOVA_STUN_SEC: 3.4,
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
}

export function createInitialVrTutorialHudSnapshot(): VrTutorialHudSnapshot {
  return {
    active: false,
    step: 'INACTIVE',
    stepNumber: 0,
    totalSteps: 3,
    titleJa: '',
    hintJa: '',
    terminalProgress01: 0,
    inversionFailedAttempts: 0,
    showAssistOffer: false,
    showReadyBanner: false,
    completionReason: 'none',
  };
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

export type VrEnemyKind = 'hologram_target' | 'sec_drone_01' | 'sentinel_02';

export type VrEnemyAiState =
  | 'spawn'
  | 'hover'
  | 'patrol'
  | 'telegraph_charge'
  | 'attack_release'
  | 'recovery'
  | 'stunned'
  | 'defeated';

export type VrTelegraphShape = 'ring' | 'line';

export type VrTelegraphStrength = 'normal' | 'heavy';

export type VrDefeatReasonKind =
  | 'drone_line_pulse'
  | 'sentinel_shockwave'
  | 'practice_wave'
  | 'unknown';

export type VrBuddyCalloutKind =
  | 'battle_start'
  | 'telegraph_warn'
  | 'reversal_success'
  | 'nova_ready'
  | 'shield_low'
  | 'wave_clear'
  | 'victory'
  | 'tutorial_step';

export type VrBuddyCalloutEmotion =
  | 'normal'
  | 'happy'
  | 'excited'
  | 'alert'
  | 'proud';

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
}

export interface VrPulseProjectileRenderItem {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly scale: number;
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
}

export interface VrCombatStageRuleConfig {
  readonly maxShield: number;
  readonly maxEnergy: number;
  readonly dodgeCooldownSec: number;
  readonly dodgeDurationSec: number;
  readonly dodgeInvulnSec: number;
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
  readonly reversedAttackIds: readonly string[];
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
  readonly dodgeCooldownRemainingSec: number;
  readonly dodgeActiveRemainingSec: number;
  readonly invulnRemainingSec: number;
  readonly dashDirX: number;
  readonly dashDirZ: number;
  readonly pulseCooldownRemainingSec: number;
  readonly terminalCooldownRemainingSec: number;
  readonly defeatedCount: number;
  readonly reversalCount: number;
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
  readonly maxComboMultiplier: number;
  readonly zeroNovaUsedCount: number;
  readonly damageTaken: number;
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
  readonly maxComboMultiplier: number;
  readonly zeroNovaUsedCount: number;
  readonly terminalUsedCount: number;
  readonly damageTaken: number;
  readonly isNewBest: boolean;
  /** 仮記録表示のみ（街の財布残高・本番経済台帳には一切書き込まない） */
  readonly mockRewardLabel: string;
  readonly defeatHintTitleJa: string | null;
  readonly defeatHintBodyJa: string | null;
}

// =============================================================================
// Web Audio 戦闘サウンドエンジン契約（Agent E <-> Agent D）
// =============================================================================

export type VrCombatBgmTrackId = 'clean_lab_pulse' | 'zero_frontier_engage';

export type VrCombatSeKind =
  | 'pulse_fire'
  | 'pulse_hit'
  | 'dodge_step'
  | 'telegraph_charge'
  | 'reversal_window_cue'
  | 'reversal_success'
  | 'nova_ready'
  | 'zero_nova_cast'
  | 'enemy_defeat'
  | 'player_hit'
  | 'shield_low_warn'
  | 'terminal_activate'
  | 'result_fanfare'
  | 'vr_ui_click'
  | 'sentinel_footstep'
  | 'enemy_plasma_fire'
  | 'enemy_projectile_impact';

export interface VrCombatSePayload {
  readonly kind: VrCombatSeKind;
  readonly comboMultiplier?: number;
  readonly energyGain?: number;
  readonly heavy?: boolean;
  readonly armored?: boolean;
  readonly enemyKind?: VrEnemyKind;
  readonly outcome?: 'victory' | 'defeat' | 'aborted';
  readonly rank?: VrCombatRank;
  readonly distanceM?: number;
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
  setPaused(paused: boolean): void;
  setBgmIntensity(params: VrCombatBgmIntensityParams): void;
  triggerReversalDucking(): void;
  playSe(event: VrCombatSePayload): void;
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
  readonly energyGain: number;
  readonly comboMultiplier: number;
  readonly labelJa: string;
}

export interface VrKacchoHudCallout {
  readonly seq: number;
  readonly kind: VrBuddyCalloutKind;
  readonly textJa: string;
  readonly emotion: VrBuddyCalloutEmotion;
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
  readonly hitFlash01: number;
  readonly novaFlash01: number;
  readonly combatResult: VrCombatResultSummary | null;
  readonly tutorial: VrTutorialHudSnapshot;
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
    hitFlash01: 0,
    novaFlash01: 0,
    combatResult: null,
    tutorial: createInitialVrTutorialHudSnapshot(),
  };
}
