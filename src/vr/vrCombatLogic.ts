/**
 * PHASE 7-ZF2: ZERO FRONTIER 戦闘中核ロジックエンジン（純粋 TypeScript モジュール）。
 * - Three.js・React・DOM への依存ゼロ（`./vrTypes.ts` と `./vrCombatTypes.ts` のみ参照）。
 * - `node --experimental-strip-types` で直接ロード・単体テスト可能。
 * - 30FPS / 60FPS のフレーム境界差に左右されない任務時刻（missionTimeSec）ベースの決定論評価を行う。
 */

import {
  VR_STAGE_CATALOG,
  type VrAccessMode,
  type VrActionCheckResult,
  type VrScenePhase,
  type VrStageId,
  type VrTargetKind,
} from './vrTypes.ts';
import {
  VR_COMBAT_CONSTANTS,
  VR_TUTORIAL_CONSTANTS,
  type VrActiveTelegraphState,
  type VrCombatActionCheckInput,
  type VrCombatActionKind,
  type VrCombatLogicEvent,
  type VrCombatLogicState,
  type VrCombatOutcome,
  type VrCombatRank,
  type VrCombatResultSummary,
  type VrCombatStageRuleConfig,
  type VrDefeatReasonKind,
  type VrDodgeAttemptResult,
  type VrEnemyKind,
  type VrPulseAttemptResult,
  type VrScoreCalcInput,
  type VrTelegraphStrength,
  type VrTelegraphWaveSpec,
  type VrTerminalAttemptResult,
  type VrTutorialCompletionReason,
  type VrTutorialHudSnapshot,
  type VrTutorialStepId,
  type VrZeroNovaAttemptResult,
} from './vrCombatTypes.ts';

const FLOAT_EPS = VR_COMBAT_CONSTANTS.FLOAT_EPS;

const VALID_VR_TARGETS: ReadonlySet<string> = new Set<string>([
  'none',
  'vr_terminal',
  'vr_dummy',
  'vr_drone',
]);

const FORBIDDEN_CITY_TARGETS: ReadonlySet<string> = new Set<string>([
  'city_npc',
  'city_vehicle',
  'city_building',
]);

const VALID_COMBAT_ACTIONS: ReadonlySet<string> = new Set<string>([
  'move',
  'pulse_fire',
  'dodge_step',
  'zero_nova',
  'activate_terminal',
  'pause',
]);

const VALID_STAGE_IDS: ReadonlySet<string> = new Set<string>([
  'practice_abstract',
  'chapter1_lab',
]);

const VALID_ACCESS_MODES: ReadonlySet<string> = new Set<string>([
  'disabled',
  'family',
  'action',
]);

const DEFAULT_STAGE_RULE_CONFIG: VrCombatStageRuleConfig = {
  maxShield: VR_COMBAT_CONSTANTS.PLAYER_MAX_SHIELD,
  maxEnergy: VR_COMBAT_CONSTANTS.PLAYER_MAX_ENERGY,
  dodgeCooldownSec: VR_COMBAT_CONSTANTS.DODGE_COOLDOWN_SEC,
  dodgeDurationSec: VR_COMBAT_CONSTANTS.DODGE_DURATION_SEC,
  dodgeInvulnSec: VR_COMBAT_CONSTANTS.DODGE_INVULN_SEC,
  reversalWindowStandardSec: VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_STANDARD_SEC,
  reversalWindowPracticeSec: VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PRACTICE_SEC,
  reversalComboWindowSec: VR_COMBAT_CONSTANTS.REVERSAL_COMBO_WINDOW_SEC,
};

function sanitizeNonNegativeNumber(raw: number, fallback = 0): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return fallback;
  }
  return raw;
}

function sanitizePositiveConfig(
  raw: number | undefined,
  fallback: number,
  allowZero = false,
): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return fallback;
  }
  if (allowZero ? raw < 0 : raw <= 0) {
    return fallback;
  }
  return raw;
}

function resolveStageTitleJa(stageId: VrStageId | null): string {
  if (stageId === null) {
    return '';
  }
  for (let i = 0; i < VR_STAGE_CATALOG.length; i += 1) {
    if (VR_STAGE_CATALOG[i].id === stageId) {
      return VR_STAGE_CATALOG[i].titleJa;
    }
  }
  return '';
}

function mapEnemyKindToTargetKind(enemyKind: VrEnemyKind): VrTargetKind {
  switch (enemyKind) {
    case 'hologram_target':
      return 'vr_dummy';
    case 'sec_drone_01':
    case 'sentinel_02':
      return 'vr_drone';
  }
}

function mapWaveToDefeatReason(wave: VrTelegraphWaveSpec): VrDefeatReasonKind {
  switch (wave.sourceKind) {
    case 'sec_drone_01':
      return 'drone_line_pulse';
    case 'sentinel_02':
      return 'sentinel_shockwave';
    case 'hologram_target':
      return 'practice_wave';
  }
}

function remainingSec(untilSec: number, nowSec: number): number {
  const diff = untilSec - nowSec;
  return diff > FLOAT_EPS ? diff : 0;
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * VR 戦闘アクションの実行可否を多層安全ゲートで判定する。
 * - `phase !== 'stage'`（`city`/`lobby`/`briefing`/`result`/`returning`）は 100% 拒否。
 * - 無効または不一致の `runId` は 100% 拒否。
 * - 街ターゲット（`city_npc`/`city_vehicle`/`city_building`）および未知ターゲットは 100% 拒否。
 * - `disabled` は全拒否、`family` は練習室の非機械ターゲットのみ許可、`action` は両ステージ全VRターゲット許可。
 */
export function canExecuteVrCombatAction(
  input: VrCombatActionCheckInput,
): VrActionCheckResult {
  if (input.phase !== 'stage') {
    return { allowed: false, reason: 'inactive_phase' };
  }

  if (
    typeof input.activeRunId !== 'number' ||
    typeof input.eventRunId !== 'number' ||
    !Number.isInteger(input.activeRunId) ||
    !Number.isInteger(input.eventRunId) ||
    input.activeRunId <= 0 ||
    input.eventRunId <= 0 ||
    input.eventRunId !== input.activeRunId
  ) {
    return { allowed: false, reason: 'stale_run_id' };
  }

  const targetKey = String(input.targetKind);
  if (FORBIDDEN_CITY_TARGETS.has(targetKey) || !VALID_VR_TARGETS.has(targetKey)) {
    return { allowed: false, reason: 'forbidden_city_target' };
  }

  if (
    input.accessMode === 'disabled' ||
    !VALID_ACCESS_MODES.has(String(input.accessMode))
  ) {
    return { allowed: false, reason: 'mode_disabled' };
  }

  if (
    input.stageId === null ||
    !VALID_STAGE_IDS.has(String(input.stageId))
  ) {
    return { allowed: false, reason: 'invalid_stage' };
  }

  if (!VALID_COMBAT_ACTIONS.has(String(input.action))) {
    return { allowed: false, reason: 'mode_restricted' };
  }

  if (input.accessMode === 'family') {
    if (input.stageId === 'chapter1_lab' || targetKey === 'vr_drone') {
      return { allowed: false, reason: 'mode_restricted' };
    }
    return { allowed: true, reason: 'ok' };
  }

  return { allowed: true, reason: 'ok' };
}

/**
 * プレイヤー位置 `(px, pz)` と当たり半径 `playerRadiusM` が予告波（`ring` / `line`）の危険範囲内にあるか判定する。
 */
export function isPointInsideTelegraphHazard(
  px: number,
  pz: number,
  playerRadiusM: number,
  wave: VrTelegraphWaveSpec,
): boolean {
  if (
    !Number.isFinite(px) ||
    !Number.isFinite(pz) ||
    !Number.isFinite(wave.originX) ||
    !Number.isFinite(wave.originZ)
  ) {
    return false;
  }

  const safePlayerR = sanitizeNonNegativeNumber(playerRadiusM, 0);
  const safeWaveR = sanitizeNonNegativeNumber(wave.radiusM, 0);
  const hitRadius = safeWaveR + safePlayerR + FLOAT_EPS;

  if (wave.shape === 'ring') {
    const dist = Math.hypot(px - wave.originX, pz - wave.originZ);
    return dist <= hitRadius;
  }

  // shape === 'line': 始点 (originX, originZ) から正規化方向 (dirX, dirZ) 長さ lengthM のカプセル廊下
  const safeLength = sanitizeNonNegativeNumber(wave.lengthM, 0);
  const dirLen = Math.hypot(
    Number.isFinite(wave.dirX) ? wave.dirX : 0,
    Number.isFinite(wave.dirZ) ? wave.dirZ : 0,
  );
  if (safeLength <= FLOAT_EPS || dirLen <= FLOAT_EPS) {
    const dist = Math.hypot(px - wave.originX, pz - wave.originZ);
    return dist <= hitRadius;
  }

  const nx = wave.dirX / dirLen;
  const nz = wave.dirZ / dirLen;
  const vx = px - wave.originX;
  const vz = pz - wave.originZ;
  const proj = vx * nx + vz * nz;
  const clampedT = Math.max(0, Math.min(safeLength, proj));
  const closestX = wave.originX + nx * clampedT;
  const closestZ = wave.originZ + nz * clampedT;
  const dist = Math.hypot(px - closestX, pz - closestZ);
  return dist <= hitRadius;
}

/**
 * 戦闘結果から決定論的にスコアとランク（`S`〜`D`）を算出する。
 */
export function computeVrCombatScoreAndRank(
  input: VrScoreCalcInput,
): { totalScore: number; rank: VrCombatRank } {
  const safeTimeMs = sanitizeNonNegativeNumber(input.missionTimeMs, 0);
  const defeated = Math.floor(sanitizeNonNegativeNumber(input.defeatedCount, 0));
  const reversals = Math.floor(sanitizeNonNegativeNumber(input.reversalCount, 0));
  const novas = Math.floor(sanitizeNonNegativeNumber(input.zeroNovaUsedCount, 0));
  const damageTaken = sanitizeNonNegativeNumber(input.damageTaken, 0);
  const rawCombo = sanitizeNonNegativeNumber(
    input.maxComboMultiplier,
    VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN,
  );
  const maxCombo = Math.max(
    VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN,
    Math.min(VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MAX, rawCombo),
  );

  const defeatScore = defeated * 250;
  const reversalScore = Math.round(reversals * 300 * maxCombo);
  const novaBonus = novas * 180;

  if (input.outcome !== 'victory') {
    const partialScore = Math.max(0, Math.round(defeatScore + reversalScore + novaBonus));
    return {
      totalScore: partialScore,
      rank: 'D',
    };
  }

  const isLab = input.stageId === 'chapter1_lab';
  const clearBase = isLab ? 1200 : 800;
  const targetParSec = isLab ? 120 : 60;
  const maxTimeBonus = isLab ? 1500 : 1200;
  const elapsedSec = safeTimeMs / 1000;
  const timeRatio = Math.max(
    0,
    Math.min(1, 1 - Math.max(0, elapsedSec - 10) / targetParSec),
  );
  const timeBonus = Math.round(maxTimeBonus * timeRatio);

  let durabilityBonus = 0;
  if (damageTaken <= FLOAT_EPS) {
    durabilityBonus = 900;
  } else if (damageTaken <= 25) {
    durabilityBonus = 500;
  } else if (damageTaken <= 55) {
    durabilityBonus = 250;
  }

  const totalScore = Math.max(
    100,
    Math.round(
      clearBase +
        timeBonus +
        defeatScore +
        reversalScore +
        novaBonus +
        durabilityBonus,
    ),
  );

  let rank: VrCombatRank;
  if (isLab) {
    if (totalScore >= 4800) {
      rank = 'S';
    } else if (totalScore >= 3800) {
      rank = 'A';
    } else if (totalScore >= 2900) {
      rank = 'B';
    } else if (totalScore >= 1800) {
      rank = 'C';
    } else {
      rank = 'D';
    }
  } else {
    if (totalScore >= 3400) {
      rank = 'S';
    } else if (totalScore >= 2600) {
      rank = 'A';
    } else if (totalScore >= 1900) {
      rank = 'B';
    } else if (totalScore >= 1200) {
      rank = 'C';
    } else {
      rank = 'D';
    }
  }

  return { totalScore, rank };
}

/**
 * 敗北時の直前被弾原因に応じた、わかりやすい日本語ヒントを生成する。
 */
export function buildVrDefeatHint(
  reason: VrDefeatReasonKind,
): { titleJa: string; bodyJa: string } {
  switch (reason) {
    case 'drone_line_pulse':
      return {
        titleJa: 'ドローンの ちょくせんパルスに あたった！',
        bodyJa:
          'ドローンの まえに あかいラインが でたら、よこに ステップかいひ しよう！ さいごに ひかる しゅんかんに かいひすると「はんてん」で エネルギーが たまるよ。シールドが へったら ちゅうおうの せいぎょたんまつで かいふくしよう！',
      };
    case 'sentinel_shockwave':
      return {
        titleJa: 'センチネルの しょうげきはに あたった！',
        bodyJa:
          'ひろがる あかいリングが ひかる しゅんかんに ステップかいひ すると「はんてん」せいこう！ エネルギーを 100% ためて ZERO NOVA を うつか、ちゅうおうの せいぎょたんまつで かいふく＆ほきゅう してみよう！',
      };
    case 'practice_wave':
      return {
        titleJa: 'れんしゅうは（トレーニングウェーブ）に あたった！',
        bodyJa:
          'れんしゅうしつでは「はんてん」の タイミングが ながめ（0.3びょう）だよ！ はもんが ぎらっと ひかったら かいひボタンを押してみよう。ちゅうおうの せいぎょたんまつで シールドかいふくも できるよ！',
      };
    case 'unknown':
      return {
        titleJa: 'シールドが 0 に なってしまった！',
        bodyJa:
          'あかい よこくは を みたら ステップかいひ で よけよう！ タイミングよく よけると「はんてん」で エネルギーが たまるよ。ピンチのときは ちゅうおうの せいぎょたんまつで シールドを かいふくしよう！',
      };
  }
}

/**
 * ZERO FRONTIER の純粋 TypeScript 戦闘ロジックエンジン。
 */
export class VrCombatLogicEngine {
  private readonly config: VrCombatStageRuleConfig;

  private runId = 0;
  private phase: VrScenePhase = 'city';
  private accessMode: VrAccessMode = 'family';
  private stageId: VrStageId | null = null;
  private outcome: VrCombatOutcome = 'aborted';
  private paused = false;
  private missionTimeSec = 0;
  private shield: number;
  private energy = 0;
  private comboMultiplier: number = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
  private maxComboMultiplier: number = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
  private lastReversalMissionTimeSec: number | null = null;

  private dodgeStartMissionTimeSec: number | null = null;
  private dodgeCooldownUntilSec = 0;
  private dodgeActiveUntilSec = 0;
  private invulnUntilSec = 0;
  private dashDirX = 0;
  private dashDirZ = 0;

  private pulseCooldownUntilSec = 0;
  private terminalCooldownUntilSec = 0;

  private defeatedCount = 0;
  private reversalCount = 0;
  private zeroNovaUsedCount = 0;
  private terminalUsedCount = 0;
  private damageTaken = 0;
  private lastHitReason: VrDefeatReasonKind = 'unknown';
  private bestScoreSoFar = 0;
  private tutorialPracticeWindowActive = false;

  private readonly waves: VrActiveTelegraphState[] = [];
  private readonly absorbedAttackIds = new Set<string>();
  private readonly pendingEvents: VrCombatLogicEvent[] = [];

  constructor(configOverride?: Partial<VrCombatStageRuleConfig>) {
    this.config = {
      maxShield: sanitizePositiveConfig(
        configOverride?.maxShield,
        DEFAULT_STAGE_RULE_CONFIG.maxShield,
      ),
      maxEnergy: sanitizePositiveConfig(
        configOverride?.maxEnergy,
        DEFAULT_STAGE_RULE_CONFIG.maxEnergy,
      ),
      dodgeCooldownSec: sanitizePositiveConfig(
        configOverride?.dodgeCooldownSec,
        DEFAULT_STAGE_RULE_CONFIG.dodgeCooldownSec,
        true,
      ),
      dodgeDurationSec: sanitizePositiveConfig(
        configOverride?.dodgeDurationSec,
        DEFAULT_STAGE_RULE_CONFIG.dodgeDurationSec,
        true,
      ),
      dodgeInvulnSec: sanitizePositiveConfig(
        configOverride?.dodgeInvulnSec,
        DEFAULT_STAGE_RULE_CONFIG.dodgeInvulnSec,
        true,
      ),
      reversalWindowStandardSec: sanitizePositiveConfig(
        configOverride?.reversalWindowStandardSec,
        DEFAULT_STAGE_RULE_CONFIG.reversalWindowStandardSec,
        true,
      ),
      reversalWindowPracticeSec: sanitizePositiveConfig(
        configOverride?.reversalWindowPracticeSec,
        DEFAULT_STAGE_RULE_CONFIG.reversalWindowPracticeSec,
        true,
      ),
      reversalComboWindowSec: sanitizePositiveConfig(
        configOverride?.reversalComboWindowSec,
        DEFAULT_STAGE_RULE_CONFIG.reversalComboWindowSec,
      ),
    };
    this.shield = this.config.maxShield;
  }

  startRun(params: {
    runId: number;
    stageId: VrStageId;
    accessMode: VrAccessMode;
    bestScoreSoFar?: number;
  }): boolean {
    if (
      typeof params.runId !== 'number' ||
      !Number.isInteger(params.runId) ||
      params.runId <= 0
    ) {
      return false;
    }
    if (!VALID_STAGE_IDS.has(String(params.stageId))) {
      return false;
    }
    if (
      params.accessMode === 'disabled' ||
      !VALID_ACCESS_MODES.has(String(params.accessMode))
    ) {
      return false;
    }
    if (params.accessMode === 'family' && params.stageId === 'chapter1_lab') {
      return false;
    }

    this.runId = params.runId;
    this.phase = 'stage';
    this.accessMode = params.accessMode;
    this.stageId = params.stageId;
    this.outcome = 'playing';
    this.paused = false;
    this.missionTimeSec = 0;
    this.shield = this.config.maxShield;
    this.energy = 0;
    this.comboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.maxComboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.lastReversalMissionTimeSec = null;

    this.dodgeStartMissionTimeSec = null;
    this.dodgeCooldownUntilSec = 0;
    this.dodgeActiveUntilSec = 0;
    this.invulnUntilSec = 0;
    this.dashDirX = 0;
    this.dashDirZ = 0;

    this.pulseCooldownUntilSec = 0;
    this.terminalCooldownUntilSec = 0;

    this.defeatedCount = 0;
    this.reversalCount = 0;
    this.zeroNovaUsedCount = 0;
    this.terminalUsedCount = 0;
    this.damageTaken = 0;
    this.lastHitReason = 'unknown';
    this.bestScoreSoFar =
      typeof params.bestScoreSoFar === 'number' &&
      Number.isFinite(params.bestScoreSoFar) &&
      params.bestScoreSoFar > 0
        ? Math.floor(params.bestScoreSoFar)
        : 0;
    this.tutorialPracticeWindowActive = false;

    this.waves.length = 0;
    this.absorbedAttackIds.clear();
    this.pendingEvents.length = 0;
    return true;
  }

  resetToCity(): void {
    this.phase = 'city';
    this.runId = 0;
    this.stageId = null;
    this.outcome = 'aborted';
    this.paused = false;
    this.missionTimeSec = 0;
    this.shield = this.config.maxShield;
    this.energy = 0;
    this.comboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.maxComboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.lastReversalMissionTimeSec = null;

    this.dodgeStartMissionTimeSec = null;
    this.dodgeCooldownUntilSec = 0;
    this.dodgeActiveUntilSec = 0;
    this.invulnUntilSec = 0;
    this.dashDirX = 0;
    this.dashDirZ = 0;

    this.pulseCooldownUntilSec = 0;
    this.terminalCooldownUntilSec = 0;

    this.defeatedCount = 0;
    this.reversalCount = 0;
    this.zeroNovaUsedCount = 0;
    this.terminalUsedCount = 0;
    this.damageTaken = 0;
    this.lastHitReason = 'unknown';
    this.bestScoreSoFar = 0;
    this.tutorialPracticeWindowActive = false;

    this.waves.length = 0;
    this.absorbedAttackIds.clear();
    this.pendingEvents.length = 0;
  }

  setPhaseAndMode(phase: VrScenePhase, accessMode: VrAccessMode): void {
    this.phase = phase;
    this.accessMode = accessMode;

    const restrictedNow =
      accessMode === 'disabled' ||
      !VALID_ACCESS_MODES.has(String(accessMode)) ||
      (accessMode === 'family' && this.stageId === 'chapter1_lab');

    if (phase !== 'stage' || restrictedNow) {
      if (this.outcome === 'playing') {
        this.outcome = 'aborted';
      }
      this.paused = false;
      this.tutorialPracticeWindowActive = false;
      this.waves.length = 0;
      this.pendingEvents.length = 0;
      if (phase === 'city' || phase === 'returning') {
        this.runId = 0;
        this.stageId = null;
      }
    }
  }

  setPaused(paused: boolean): void {
    if (this.phase !== 'stage' || this.outcome !== 'playing') {
      this.paused = false;
      return;
    }
    this.paused = Boolean(paused);
  }

  isPaused(): boolean {
    return this.paused;
  }

  getMissionTimeSec(): number {
    return this.missionTimeSec;
  }

  /**
   * チュートリアル Step 3（反転初体験）中のみ仕様書どおり 0.30秒の親切判定へ緩和する。
   */
  setTutorialPracticeWindowActive(active: boolean): void {
    this.tutorialPracticeWindowActive = Boolean(active);
  }

  isTutorialPracticeWindowActive(): boolean {
    return this.tutorialPracticeWindowActive;
  }

  /**
   * チュートリアル停止端末のパルス復旧報酬（仕様書どおり +30 エネルギー）を安全に補給する。
   */
  grantTutorialEnergy(amount: number): {
    energyGained: number;
    energyAfter: number;
    novaBecameReady: boolean;
  } {
    if (this.phase !== 'stage' || this.outcome !== 'playing') {
      return {
        energyGained: 0,
        energyAfter: this.energy,
        novaBecameReady: false,
      };
    }
    const safeAmount = Math.max(0, Math.round(sanitizeNonNegativeNumber(amount, 0)));
    const prevEnergy = this.energy;
    this.energy = Math.min(this.config.maxEnergy, prevEnergy + safeAmount);
    const energyGained = this.energy - prevEnergy;
    const novaBecameReady =
      prevEnergy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST &&
      this.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST;
    return {
      energyGained,
      energyAfter: this.energy,
      novaBecameReady,
    };
  }

  /**
   * チュートリアル中の被弾で敗北・詰みが起きないようシールド下限を保護する。
   */
  clampTutorialShieldFloor(minShield = 50): void {
    if (this.phase !== 'stage' || this.outcome !== 'playing') return;
    const safeMin = Math.max(1, Math.min(this.config.maxShield, Math.round(minShield)));
    if (this.shield < safeMin) {
      this.shield = safeMin;
    }
  }

  /**
   * チュートリアル完了／スキップ後に本番 Wave 1 を開始する際のクリーン遷移。
   * - タイマーは本番 Wave 1 から 0 計測、シールド全回復、被弾ダメージ統計リセット、反転窓を標準 0.18秒へ復帰。
   * - チュートリアルで端末復旧や反転で獲得したエネルギーはそのまま本番へ持ち越す。
   */
  beginMainWavesAfterTutorial(): void {
    if (this.phase !== 'stage' || this.outcome !== 'playing') return;
    this.tutorialPracticeWindowActive = false;
    this.missionTimeSec = 0;
    this.shield = this.config.maxShield;
    this.damageTaken = 0;
    this.lastHitReason = 'unknown';
    this.comboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.maxComboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.lastReversalMissionTimeSec = null;
    this.dodgeStartMissionTimeSec = null;
    this.dodgeCooldownUntilSec = 0;
    this.dodgeActiveUntilSec = 0;
    this.invulnUntilSec = 0;
    this.pulseCooldownUntilSec = 0;
    this.terminalCooldownUntilSec = 0;
    this.waves.length = 0;
    this.absorbedAttackIds.clear();
    this.pendingEvents.length = 0;
  }

  getReversalWindowSec(): number {
    if (this.stageId === 'practice_abstract' || this.tutorialPracticeWindowActive) {
      return this.config.reversalWindowPracticeSec;
    }
    return this.config.reversalWindowStandardSec;
  }

  isAnyWaveInReversalWindow(
    playerX: number,
    playerZ: number,
    playerRadiusM: number = VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
  ): boolean {
    if (this.phase !== 'stage' || this.outcome !== 'playing' || this.paused) {
      return false;
    }
    const windowSec = this.getReversalWindowSec();
    for (let i = 0; i < this.waves.length; i += 1) {
      const wave = this.waves[i];
      if (
        wave.resolved ||
        wave.absorbed ||
        this.absorbedAttackIds.has(wave.attackId)
      ) {
        continue;
      }
      const timeToImpact = wave.impactMissionTimeSec - this.missionTimeSec;
      if (
        timeToImpact >= -FLOAT_EPS &&
        timeToImpact <= windowSec + FLOAT_EPS &&
        isPointInsideTelegraphHazard(playerX, playerZ, playerRadiusM, wave)
      ) {
        return true;
      }
    }
    return false;
  }

  getState(): VrCombatLogicState {
    const comboRemainingSec =
      this.lastReversalMissionTimeSec === null
        ? 0
        : remainingSec(
            this.lastReversalMissionTimeSec + this.config.reversalComboWindowSec,
            this.missionTimeSec,
          );

    return {
      runId: this.runId,
      phase: this.phase,
      accessMode: this.accessMode,
      stageId: this.stageId,
      outcome: this.outcome,
      isPaused: this.paused,
      missionTimeSec: this.missionTimeSec,
      shield: this.shield,
      maxShield: this.config.maxShield,
      energy: this.energy,
      maxEnergy: this.config.maxEnergy,
      comboMultiplier: this.comboMultiplier,
      maxComboMultiplier: this.maxComboMultiplier,
      lastReversalMissionTimeSec: this.lastReversalMissionTimeSec,
      comboRemainingSec,
      dodgeCooldownRemainingSec: remainingSec(
        this.dodgeCooldownUntilSec,
        this.missionTimeSec,
      ),
      dodgeActiveRemainingSec: remainingSec(
        this.dodgeActiveUntilSec,
        this.missionTimeSec,
      ),
      invulnRemainingSec: remainingSec(this.invulnUntilSec, this.missionTimeSec),
      dashDirX: this.dashDirX,
      dashDirZ: this.dashDirZ,
      pulseCooldownRemainingSec: remainingSec(
        this.pulseCooldownUntilSec,
        this.missionTimeSec,
      ),
      terminalCooldownRemainingSec: remainingSec(
        this.terminalCooldownUntilSec,
        this.missionTimeSec,
      ),
      defeatedCount: this.defeatedCount,
      reversalCount: this.reversalCount,
      zeroNovaUsedCount: this.zeroNovaUsedCount,
      terminalUsedCount: this.terminalUsedCount,
      damageTaken: this.damageTaken,
      lastHitReason: this.lastHitReason,
      activeWaves: this.waves.map((wave) => ({ ...wave })),
    };
  }

  registerTelegraphWave(
    wave: VrTelegraphWaveSpec,
    eventRunId?: number,
  ): boolean {
    if (this.phase !== 'stage' || this.outcome !== 'playing') {
      return false;
    }
    if (eventRunId !== undefined && eventRunId !== this.runId) {
      return false;
    }
    const targetKind = mapEnemyKindToTargetKind(wave.sourceKind);
    const check = canExecuteVrCombatAction({
      phase: this.phase,
      activeRunId: this.runId,
      eventRunId: eventRunId ?? this.runId,
      accessMode: this.accessMode,
      stageId: this.stageId,
      action: 'move',
      targetKind,
    });
    if (!check.allowed) {
      return false;
    }
    if (
      typeof wave.attackId !== 'string' ||
      wave.attackId.length === 0 ||
      !Number.isFinite(wave.impactMissionTimeSec) ||
      !Number.isFinite(wave.originX) ||
      !Number.isFinite(wave.originZ)
    ) {
      return false;
    }

    this.waves.push({
      ...wave,
      reversalCueEmitted: false,
      absorbed: this.absorbedAttackIds.has(wave.attackId),
      resolved: false,
    });
    return true;
  }

  clearAllTelegraphWaves(): void {
    this.waves.length = 0;
  }

  removeWavesByEnemy(enemyId: string): void {
    for (let i = this.waves.length - 1; i >= 0; i -= 1) {
      if (this.waves[i].sourceEnemyId === enemyId) {
        this.waves.splice(i, 1);
      }
    }
  }

  tryStartDodge(params: {
    eventRunId: number;
    moveInputX: number;
    moveInputZ: number;
    playerYaw: number;
    playerX: number;
    playerZ: number;
    playerRadiusM?: number;
  }): VrDodgeAttemptResult {
    const deny = (
      reason: VrDodgeAttemptResult['reason'],
    ): VrDodgeAttemptResult => ({
      started: false,
      reason,
      dashDirX: 0,
      dashDirZ: 0,
      reversalTriggered: false,
      reversedAttackIds: [],
      totalEnergyGained: 0,
      energyAfter: this.energy,
      comboMultiplierAfter: this.comboMultiplier,
      novaBecameReady: false,
      heaviestStrength: null,
    });

    const check = this.checkAction('dodge_step', params.eventRunId, 'none');
    if (!check.allowed) {
      return deny(check.reason);
    }
    if (this.outcome !== 'playing') {
      return deny('not_playing');
    }
    if (this.paused) {
      return deny('paused');
    }
    // クールダウン中の連打は即拒否し、invulnRemainingSec を一切延長しない
    if (this.dodgeCooldownUntilSec - this.missionTimeSec > FLOAT_EPS) {
      return deny('cooldown');
    }

    const inX = Number.isFinite(params.moveInputX) ? params.moveInputX : 0;
    const inZ = Number.isFinite(params.moveInputZ) ? params.moveInputZ : 0;
    const inLen = Math.hypot(inX, inZ);
    let dashDirX: number;
    let dashDirZ: number;
    if (inLen > 0.05) {
      dashDirX = inX / inLen;
      dashDirZ = inZ / inLen;
    } else {
      const safeYaw = Number.isFinite(params.playerYaw) ? params.playerYaw : 0;
      dashDirX = -Math.sin(safeYaw);
      dashDirZ = -Math.cos(safeYaw);
    }

    this.dodgeStartMissionTimeSec = this.missionTimeSec;
    this.dodgeCooldownUntilSec =
      this.missionTimeSec + this.config.dodgeCooldownSec;
    this.dodgeActiveUntilSec =
      this.missionTimeSec + this.config.dodgeDurationSec;
    this.invulnUntilSec = this.missionTimeSec + this.config.dodgeInvulnSec;
    this.dashDirX = dashDirX;
    this.dashDirZ = dashDirZ;

    const windowSec = this.getReversalWindowSec();
    const playerRadiusM =
      params.playerRadiusM ?? VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M;
    const reversedAttackIds: string[] = [];
    let rawEnergyGain = 0;
    let heaviestStrength: VrTelegraphStrength | null = null;

    for (let i = 0; i < this.waves.length; i += 1) {
      const wave = this.waves[i];
      if (
        wave.resolved ||
        wave.absorbed ||
        this.absorbedAttackIds.has(wave.attackId)
      ) {
        continue;
      }

      const timeToImpact = wave.impactMissionTimeSec - this.missionTimeSec;
      if (
        timeToImpact < -FLOAT_EPS ||
        timeToImpact > windowSec + FLOAT_EPS
      ) {
        continue;
      }

      if (
        !isPointInsideTelegraphHazard(
          params.playerX,
          params.playerZ,
          playerRadiusM,
          wave,
        )
      ) {
        continue;
      }

      this.absorbedAttackIds.add(wave.attackId);
      reversedAttackIds.push(wave.attackId);
      rawEnergyGain +=
        wave.strength === 'heavy'
          ? VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_HEAVY
          : VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_NORMAL;
      if (wave.strength === 'heavy' || heaviestStrength === null) {
        heaviestStrength = wave.strength;
      }

      // 同一 attackId を共有する全波を吸収・解決済みにする
      for (let j = 0; j < this.waves.length; j += 1) {
        if (this.waves[j].attackId === wave.attackId) {
          this.waves[j].absorbed = true;
          this.waves[j].resolved = true;
        }
      }
    }

    this.pruneResolvedWaves();

    let totalEnergyGained = 0;
    let novaBecameReady = false;
    const reversalTriggered = reversedAttackIds.length > 0;

    if (reversalTriggered) {
      if (
        this.lastReversalMissionTimeSec !== null &&
        this.missionTimeSec - this.lastReversalMissionTimeSec <=
          this.config.reversalComboWindowSec + FLOAT_EPS
      ) {
        this.comboMultiplier = Math.min(
          VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MAX,
          roundTenth(
            this.comboMultiplier + VR_COMBAT_CONSTANTS.REVERSAL_COMBO_STEP,
          ),
        );
      } else {
        this.comboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
      }
      this.lastReversalMissionTimeSec = this.missionTimeSec;
      if (this.comboMultiplier > this.maxComboMultiplier) {
        this.maxComboMultiplier = this.comboMultiplier;
      }
      this.reversalCount += reversedAttackIds.length;

      const prevEnergy = this.energy;
      this.energy = Math.min(this.config.maxEnergy, prevEnergy + rawEnergyGain);
      totalEnergyGained = this.energy - prevEnergy;
      novaBecameReady =
        prevEnergy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST &&
        this.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST;

      this.pendingEvents.push({
        type: 'reversal_succeeded',
        attackIds: reversedAttackIds,
        energyGain: totalEnergyGained,
        energyAfter: this.energy,
        comboMultiplier: this.comboMultiplier,
        heavy: heaviestStrength === 'heavy',
        novaBecameReady,
      });
    }

    return {
      started: true,
      reason: 'ok',
      dashDirX,
      dashDirZ,
      reversalTriggered,
      reversedAttackIds,
      totalEnergyGained,
      energyAfter: this.energy,
      comboMultiplierAfter: this.comboMultiplier,
      novaBecameReady,
      heaviestStrength,
    };
  }

  tryFirePulse(params: { eventRunId: number }): VrPulseAttemptResult {
    const check = this.checkAction('pulse_fire', params.eventRunId, 'none');
    if (!check.allowed) {
      return { fired: false, reason: check.reason };
    }
    if (this.outcome !== 'playing') {
      return { fired: false, reason: 'not_playing' };
    }
    if (this.paused) {
      return { fired: false, reason: 'paused' };
    }
    if (this.pulseCooldownUntilSec - this.missionTimeSec > FLOAT_EPS) {
      return { fired: false, reason: 'fire_interval' };
    }

    this.pulseCooldownUntilSec =
      this.missionTimeSec + VR_COMBAT_CONSTANTS.PULSE_FIRE_INTERVAL_SEC;
    return { fired: true, reason: 'ok' };
  }

  recordTargetDefeated(params: {
    eventRunId: number;
    enemyKind: VrEnemyKind;
  }): boolean {
    const targetKind = mapEnemyKindToTargetKind(params.enemyKind);
    const check = this.checkAction('pulse_fire', params.eventRunId, targetKind);
    if (!check.allowed) {
      return false;
    }
    if (this.outcome !== 'playing' || this.paused) {
      return false;
    }
    this.defeatedCount += 1;
    return true;
  }

  tryCastZeroNova(params: { eventRunId: number }): VrZeroNovaAttemptResult {
    const deny = (
      reason: VrZeroNovaAttemptResult['reason'],
    ): VrZeroNovaAttemptResult => ({
      activated: false,
      reason,
      energyAfter: this.energy,
      clearedWaveCount: 0,
    });

    const check = this.checkAction('zero_nova', params.eventRunId, 'none');
    if (!check.allowed) {
      return deny(check.reason);
    }
    if (this.outcome !== 'playing') {
      return deny('not_playing');
    }
    if (this.paused) {
      return deny('paused');
    }
    if (this.energy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST) {
      return deny('insufficient_energy');
    }

    this.energy = Math.max(
      0,
      this.energy - VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST,
    );
    this.zeroNovaUsedCount += 1;

    let clearedWaveCount = 0;
    for (let i = 0; i < this.waves.length; i += 1) {
      if (!this.waves[i].resolved && !this.waves[i].absorbed) {
        clearedWaveCount += 1;
      }
    }
    this.waves.length = 0;

    this.pendingEvents.push({
      type: 'zero_nova_cast',
      clearedWaveCount,
    });

    return {
      activated: true,
      reason: 'ok',
      energyAfter: this.energy,
      clearedWaveCount,
    };
  }

  tryActivateTerminal(params: { eventRunId: number }): VrTerminalAttemptResult {
    const deny = (
      reason: VrTerminalAttemptResult['reason'],
    ): VrTerminalAttemptResult => ({
      activated: false,
      reason,
      energyGained: 0,
      shieldHealed: 0,
      energyAfter: this.energy,
      shieldAfter: this.shield,
      novaBecameReady: false,
    });

    const check = this.checkAction(
      'activate_terminal',
      params.eventRunId,
      'vr_terminal',
    );
    if (!check.allowed) {
      return deny(check.reason);
    }
    if (this.outcome !== 'playing') {
      return deny('not_playing');
    }
    if (this.paused) {
      return deny('paused');
    }
    if (this.terminalCooldownUntilSec - this.missionTimeSec > FLOAT_EPS) {
      return deny('terminal_cooldown');
    }

    const prevEnergy = this.energy;
    const prevShield = this.shield;
    this.energy = Math.min(
      this.config.maxEnergy,
      prevEnergy + VR_COMBAT_CONSTANTS.TERMINAL_ENERGY_GAIN,
    );
    this.shield = Math.min(
      this.config.maxShield,
      prevShield + VR_COMBAT_CONSTANTS.TERMINAL_SHIELD_HEAL,
    );

    const energyGained = this.energy - prevEnergy;
    const shieldHealed = this.shield - prevShield;
    const novaBecameReady =
      prevEnergy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST &&
      this.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST;

    this.terminalUsedCount += 1;
    this.terminalCooldownUntilSec =
      this.missionTimeSec + VR_COMBAT_CONSTANTS.TERMINAL_RECHARGE_COOLDOWN_SEC;

    this.pendingEvents.push({
      type: 'terminal_activated',
      energyGained,
      shieldHealed,
      novaBecameReady,
    });

    return {
      activated: true,
      reason: 'ok',
      energyGained,
      shieldHealed,
      energyAfter: this.energy,
      shieldAfter: this.shield,
      novaBecameReady,
    };
  }

  step(
    dtSec: number,
    playerX: number,
    playerZ: number,
    playerRadiusM: number = VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
  ): readonly VrCombatLogicEvent[] {
    if (
      this.paused ||
      this.phase !== 'stage' ||
      this.outcome !== 'playing' ||
      typeof dtSec !== 'number' ||
      !Number.isFinite(dtSec) ||
      dtSec <= 0
    ) {
      return [];
    }

    const safeDt = Math.min(dtSec, VR_COMBAT_CONSTANTS.MAX_DT_SEC);
    const prevTime = this.missionTimeSec;
    const nextTime = prevTime + safeDt;
    this.missionTimeSec = nextTime;

    const events: VrCombatLogicEvent[] =
      this.pendingEvents.length > 0
        ? this.pendingEvents.splice(0, this.pendingEvents.length)
        : [];

    const windowSec = this.getReversalWindowSec();

    // 1. 反転ウィンドウ突入通知（フレーム区間 (prevTime, nextTime] で正確な時刻基準評価）
    for (let i = 0; i < this.waves.length; i += 1) {
      const wave = this.waves[i];
      if (
        wave.resolved ||
        wave.absorbed ||
        wave.reversalCueEmitted ||
        this.absorbedAttackIds.has(wave.attackId)
      ) {
        continue;
      }
      const windowStartSec = wave.impactMissionTimeSec - windowSec;
      if (
        windowStartSec <= nextTime + FLOAT_EPS &&
        wave.impactMissionTimeSec >= prevTime - FLOAT_EPS
      ) {
        wave.reversalCueEmitted = true;
        events.push({
          type: 'reversal_window_entered',
          attackId: wave.attackId,
          sourceEnemyId: wave.sourceEnemyId,
          strength: wave.strength,
        });
      }
    }

    // 2. 連続反転コンボ 3.0s 期限切れ評価
    if (
      this.lastReversalMissionTimeSec !== null &&
      nextTime - this.lastReversalMissionTimeSec >
        this.config.reversalComboWindowSec + FLOAT_EPS
    ) {
      this.comboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
      this.lastReversalMissionTimeSec = null;
      events.push({ type: 'combo_expired' });
    }

    // 3. 予告波の命中時刻到達評価（時系列順に決定論処理）
    const impactingWaves: VrActiveTelegraphState[] = [];
    for (let i = 0; i < this.waves.length; i += 1) {
      const wave = this.waves[i];
      if (!wave.resolved && wave.impactMissionTimeSec <= nextTime + FLOAT_EPS) {
        impactingWaves.push(wave);
      }
    }
    if (impactingWaves.length > 1) {
      impactingWaves.sort(
        (a, b) => a.impactMissionTimeSec - b.impactMissionTimeSec,
      );
    }

    for (let i = 0; i < impactingWaves.length; i += 1) {
      const wave = impactingWaves[i];
      wave.resolved = true;

      if (wave.absorbed || this.absorbedAttackIds.has(wave.attackId)) {
        events.push({
          type: 'wave_expired_harmless',
          attackId: wave.attackId,
        });
        continue;
      }

      const insideHazard = isPointInsideTelegraphHazard(
        playerX,
        playerZ,
        playerRadiusM,
        wave,
      );
      const invulnerableAtImpact =
        this.dodgeStartMissionTimeSec !== null &&
        wave.impactMissionTimeSec >=
          this.dodgeStartMissionTimeSec - FLOAT_EPS &&
        wave.impactMissionTimeSec - this.dodgeStartMissionTimeSec <=
          this.config.dodgeInvulnSec + FLOAT_EPS;

      if (!insideHazard || invulnerableAtImpact) {
        events.push({
          type: 'wave_expired_harmless',
          attackId: wave.attackId,
        });
        continue;
      }

      const damage = Math.max(
        0,
        Math.round(sanitizeNonNegativeNumber(wave.damage, 0)),
      );
      this.shield = Math.max(0, this.shield - damage);
      this.damageTaken += damage;
      this.lastHitReason = mapWaveToDefeatReason(wave);

      const defeatedPlayer = this.shield <= 0;
      const lowShieldNow =
        !defeatedPlayer &&
        this.shield <= VR_COMBAT_CONSTANTS.PLAYER_LOW_SHIELD_THRESHOLD;

      events.push({
        type: 'player_hit',
        attackId: wave.attackId,
        sourceEnemyId: wave.sourceEnemyId,
        sourceKind: wave.sourceKind,
        shape: wave.shape,
        damage,
        shieldAfter: this.shield,
        lowShieldNow,
        defeatedPlayer,
      });

      if (defeatedPlayer) {
        this.outcome = 'defeat';
        this.paused = false;
        this.waves.length = 0;
        const summary = this.buildResultSummary('defeat');
        if (summary !== null) {
          events.push({
            type: 'run_finished',
            summary,
          });
        }
        return events;
      }
    }

    this.pruneResolvedWaves();
    return events;
  }

  /**
   * 敵プラズマ弾の直撃判定を正規ダメージ・無敵・敗北パイプラインへ適用する（既存テスト互換）。
   */
  applyProjectileHit(params: {
    eventRunId: number;
    attackId: string;
    sourceEnemyId: string;
    sourceKind: VrEnemyKind;
    damage: number;
  }): {
    hit: boolean;
    defeatedPlayer: boolean;
    shieldAfter: number;
    lowShieldNow: boolean;
    summary: VrCombatResultSummary | null;
  } {
    if (
      this.paused ||
      this.phase !== 'stage' ||
      this.outcome !== 'playing' ||
      params.eventRunId !== this.runId ||
      this.runId <= 0
    ) {
      return {
        hit: false,
        defeatedPlayer: false,
        shieldAfter: this.shield,
        lowShieldNow: false,
        summary: null,
      };
    }

    if (this.absorbedAttackIds.has(params.attackId)) {
      return {
        hit: false,
        defeatedPlayer: false,
        shieldAfter: this.shield,
        lowShieldNow: false,
        summary: null,
      };
    }

    const invulnerableNow =
      this.dodgeStartMissionTimeSec !== null &&
      this.missionTimeSec >= this.dodgeStartMissionTimeSec - FLOAT_EPS &&
      this.missionTimeSec - this.dodgeStartMissionTimeSec <=
        this.config.dodgeInvulnSec + FLOAT_EPS;
    if (invulnerableNow) {
      return {
        hit: false,
        defeatedPlayer: false,
        shieldAfter: this.shield,
        lowShieldNow: false,
        summary: null,
      };
    }

    const damage = Math.max(
      0,
      Math.round(sanitizeNonNegativeNumber(params.damage, 0)),
    );
    this.shield = Math.max(0, this.shield - damage);
    this.damageTaken += damage;
    this.lastHitReason =
      params.sourceKind === 'sentinel_02'
        ? 'sentinel_shockwave'
        : params.sourceKind === 'sec_drone_01'
          ? 'drone_line_pulse'
          : 'practice_wave';

    const defeatedPlayer = this.shield <= 0;
    const lowShieldNow =
      !defeatedPlayer &&
      this.shield <= VR_COMBAT_CONSTANTS.PLAYER_LOW_SHIELD_THRESHOLD;

    let summary: VrCombatResultSummary | null = null;
    if (defeatedPlayer) {
      this.outcome = 'defeat';
      this.paused = false;
      this.waves.length = 0;
      summary = this.buildResultSummary('defeat');
    }

    return {
      hit: true,
      defeatedPlayer,
      shieldAfter: this.shield,
      lowShieldNow,
      summary,
    };
  }

  /**
   * 飛来する敵プラズマ弾に対する直前ジャスト回避『反転』を正規コンボ＆エネルギー規則で評価する。
   */
  triggerProjectileReversal(params: {
    eventRunId: number;
    attackId: string;
    heavy?: boolean;
  }): {
    triggered: boolean;
    energyGain: number;
    comboMultiplierAfter: number;
    novaBecameReady: boolean;
  } {
    if (
      this.paused ||
      this.phase !== 'stage' ||
      this.outcome !== 'playing' ||
      params.eventRunId !== this.runId ||
      this.runId <= 0 ||
      this.absorbedAttackIds.has(params.attackId)
    ) {
      return {
        triggered: false,
        energyGain: 0,
        comboMultiplierAfter: this.comboMultiplier,
        novaBecameReady: false,
      };
    }

    this.absorbedAttackIds.add(params.attackId);

    if (
      this.lastReversalMissionTimeSec !== null &&
      this.missionTimeSec - this.lastReversalMissionTimeSec <=
        this.config.reversalComboWindowSec + FLOAT_EPS
    ) {
      this.comboMultiplier = Math.min(
        VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MAX,
        roundTenth(
          this.comboMultiplier + VR_COMBAT_CONSTANTS.REVERSAL_COMBO_STEP,
        ),
      );
    } else {
      this.comboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    }
    this.lastReversalMissionTimeSec = this.missionTimeSec;
    if (this.comboMultiplier > this.maxComboMultiplier) {
      this.maxComboMultiplier = this.comboMultiplier;
    }
    this.reversalCount += 1;

    const rawGain = params.heavy
      ? VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_HEAVY
      : VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_NORMAL;
    const prevEnergy = this.energy;
    this.energy = Math.min(this.config.maxEnergy, prevEnergy + rawGain);
    const energyGain = this.energy - prevEnergy;
    const novaBecameReady =
      prevEnergy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST &&
      this.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST;

    return {
      triggered: true,
      energyGain,
      comboMultiplierAfter: this.comboMultiplier,
      novaBecameReady,
    };
  }

  completeVictory(eventRunId?: number): VrCombatResultSummary | null {
    if (
      this.phase !== 'stage' ||
      this.outcome !== 'playing' ||
      this.stageId === null
    ) {
      return null;
    }
    if (eventRunId !== undefined && eventRunId !== this.runId) {
      return null;
    }

    this.outcome = 'victory';
    this.paused = false;
    this.waves.length = 0;

    const summary = this.buildResultSummary('victory');
    if (summary !== null) {
      this.pendingEvents.push({
        type: 'run_finished',
        summary,
      });
    }
    return summary;
  }

  abortRun(eventRunId?: number): VrCombatResultSummary | null {
    if (
      this.phase !== 'stage' ||
      this.outcome !== 'playing' ||
      this.stageId === null
    ) {
      return null;
    }
    if (eventRunId !== undefined && eventRunId !== this.runId) {
      return null;
    }

    this.outcome = 'aborted';
    this.paused = false;
    this.waves.length = 0;

    const summary = this.buildResultSummary('aborted');
    if (summary !== null) {
      this.pendingEvents.push({
        type: 'run_finished',
        summary,
      });
    }
    return summary;
  }

  private checkAction(
    action: VrCombatActionKind,
    eventRunId: number,
    targetKind: VrTargetKind,
  ): VrActionCheckResult {
    return canExecuteVrCombatAction({
      phase: this.phase,
      activeRunId: this.runId,
      eventRunId,
      accessMode: this.accessMode,
      stageId: this.stageId,
      action,
      targetKind,
    });
  }

  private pruneResolvedWaves(): void {
    for (let i = this.waves.length - 1; i >= 0; i -= 1) {
      if (this.waves[i].resolved) {
        this.waves.splice(i, 1);
      }
    }
  }

  private buildResultSummary(
    outcome: 'victory' | 'defeat' | 'aborted',
  ): VrCombatResultSummary | null {
    if (this.stageId === null) {
      return null;
    }
    const missionTimeMs = Math.max(0, Math.round(this.missionTimeSec * 1000));
    const { totalScore, rank } = computeVrCombatScoreAndRank({
      stageId: this.stageId,
      outcome,
      missionTimeMs,
      defeatedCount: this.defeatedCount,
      reversalCount: this.reversalCount,
      maxComboMultiplier: this.maxComboMultiplier,
      zeroNovaUsedCount: this.zeroNovaUsedCount,
      damageTaken: this.damageTaken,
    });

    const isNewBest = outcome === 'victory' && totalScore > this.bestScoreSoFar;
    const defeatHint =
      outcome === 'defeat' ? buildVrDefeatHint(this.lastHitReason) : null;

    let mockRewardLabel: string;
    if (outcome === 'victory') {
      mockRewardLabel = `仮リザルト記録（ランク${rank}・街のさいふには影響なし）`;
    } else if (outcome === 'defeat') {
      mockRewardLabel = 'VRちょうせんきろく（街のさいふには影響なし）';
    } else {
      mockRewardLabel = 'ちゅうだんきろく（街のさいふには影響なし）';
    }

    return {
      runId: this.runId,
      stageId: this.stageId,
      stageTitleJa: resolveStageTitleJa(this.stageId),
      outcome,
      missionTimeMs,
      totalScore,
      rank,
      defeatedCount: this.defeatedCount,
      reversalCount: this.reversalCount,
      maxComboMultiplier: this.maxComboMultiplier,
      zeroNovaUsedCount: this.zeroNovaUsedCount,
      terminalUsedCount: this.terminalUsedCount,
      damageTaken: this.damageTaken,
      isNewBest,
      mockRewardLabel,
      defeatHintTitleJa: defeatHint ? defeatHint.titleJa : null,
      defeatHintBodyJa: defeatHint ? defeatHint.bodyJa : null,
    };
  }
}

export type VrTimedCombatCommand =
  | {
      readonly atSec: number;
      readonly type: 'register_wave';
      readonly wave: VrTelegraphWaveSpec;
    }
  | {
      readonly atSec: number;
      readonly type: 'dodge';
      readonly moveInputX?: number;
      readonly moveInputZ?: number;
      readonly playerYaw?: number;
      readonly playerX?: number;
      readonly playerZ?: number;
    }
  | {
      readonly atSec: number;
      readonly type: 'pulse';
    }
  | {
      readonly atSec: number;
      readonly type: 'zero_nova';
    }
  | {
      readonly atSec: number;
      readonly type: 'terminal';
    }
  | {
      readonly atSec: number;
      readonly type: 'defeat_target';
      readonly enemyKind: VrEnemyKind;
    }
  | {
      readonly atSec: number;
      readonly type: 'victory';
    };

export interface VrTimedCombatSimulationInput {
  readonly runId: number;
  readonly stageId: VrStageId;
  readonly accessMode: VrAccessMode;
  readonly fps: number;
  readonly durationSec: number;
  readonly playerX: number;
  readonly playerZ: number;
  readonly commands: readonly VrTimedCombatCommand[];
  readonly configOverride?: Partial<VrCombatStageRuleConfig>;
}

export interface VrTimedCombatSimulationResult {
  readonly state: VrCombatLogicState;
  readonly summary: VrCombatResultSummary | null;
  readonly dodgeResults: readonly VrDodgeAttemptResult[];
  readonly events: readonly VrCombatLogicEvent[];
}

/**
 * 任意の FPS（30FPS / 60FPS 等）で同一の時刻付き戦闘コマンド列を決定論的に再生するシミュレーション関数。
 */
export function simulateTimedCombatSequence(
  input: VrTimedCombatSimulationInput,
): VrTimedCombatSimulationResult {
  const engine = new VrCombatLogicEngine(input.configOverride);
  engine.startRun({
    runId: input.runId,
    stageId: input.stageId,
    accessMode: input.accessMode,
  });

  const sortedCommands = [...input.commands].sort((a, b) => a.atSec - b.atSec);
  let cmdIdx = 0;

  const dodgeResults: VrDodgeAttemptResult[] = [];
  const events: VrCombatLogicEvent[] = [];
  let summary: VrCombatResultSummary | null = null;

  const runDueCommands = (): void => {
    const now = engine.getMissionTimeSec();
    while (
      cmdIdx < sortedCommands.length &&
      sortedCommands[cmdIdx].atSec <= now + FLOAT_EPS
    ) {
      const cmd = sortedCommands[cmdIdx];
      cmdIdx += 1;
      switch (cmd.type) {
        case 'register_wave':
          engine.registerTelegraphWave(cmd.wave, input.runId);
          break;
        case 'dodge':
          dodgeResults.push(
            engine.tryStartDodge({
              eventRunId: input.runId,
              moveInputX: cmd.moveInputX ?? 0,
              moveInputZ: cmd.moveInputZ ?? 0,
              playerYaw: cmd.playerYaw ?? 0,
              playerX: cmd.playerX ?? input.playerX,
              playerZ: cmd.playerZ ?? input.playerZ,
            }),
          );
          break;
        case 'pulse':
          engine.tryFirePulse({ eventRunId: input.runId });
          break;
        case 'zero_nova':
          engine.tryCastZeroNova({ eventRunId: input.runId });
          break;
        case 'terminal':
          engine.tryActivateTerminal({ eventRunId: input.runId });
          break;
        case 'defeat_target':
          engine.recordTargetDefeated({
            eventRunId: input.runId,
            enemyKind: cmd.enemyKind,
          });
          break;
        case 'victory': {
          const res = engine.completeVictory(input.runId);
          if (res !== null) {
            summary = res;
          }
          break;
        }
      }
    }
  };

  const safeFps = input.fps > 0 && Number.isFinite(input.fps) ? input.fps : 60;
  const dt = 1 / safeFps;
  const totalSteps = Math.max(0, Math.round(input.durationSec * safeFps));

  runDueCommands();
  for (let frame = 0; frame < totalSteps; frame += 1) {
    const stepEvents = engine.step(dt, input.playerX, input.playerZ);
    for (let i = 0; i < stepEvents.length; i += 1) {
      const ev = stepEvents[i];
      events.push(ev);
      if (ev.type === 'run_finished') {
        summary = ev.summary;
      }
    }
    runDueCommands();
  }

  return {
    state: engine.getState(),
    summary,
    dodgeResults,
    events,
  };
}

// =============================================================================
// PHASE 7-ZF1/ZF2 (UPGRADE-ZF1-VR-INTERIOR-ONBOARD): 0〜1分 実践チュートリアル純粋状態機械
// =============================================================================

export interface VrTutorialLaunchCheckInput {
  readonly stageId: VrStageId;
  readonly tutorialCompletedPreviously: boolean;
  readonly forceTutorialFromLobby?: boolean;
  readonly isRematch?: boolean;
}

/**
 * 第1章模擬戦（chapter1_lab）開始時に 0〜1分実践チュートリアルを実行するか決定する純粋関数。
 * - 初回出撃時は自動 ON。
 * - 完了後の再戦（リトライ）および次回出撃時はデフォルトで自動省略。
 * - ロビーで「チュートリアルから始める」を選び直した場合のみ再実行可能。
 */
export function shouldRunChapter1Tutorial(
  input: VrTutorialLaunchCheckInput,
): boolean {
  if (input.stageId !== 'chapter1_lab') {
    return false;
  }
  if (input.isRematch) {
    return !input.tutorialCompletedPreviously;
  }
  if (input.forceTutorialFromLobby === true) {
    return true;
  }
  if (input.forceTutorialFromLobby === false) {
    return false;
  }
  return !input.tutorialCompletedPreviously;
}

export interface VrTutorialMoveEvalResult {
  readonly advanced: boolean;
  readonly step: VrTutorialStepId;
}

export interface VrTutorialTerminalHitResult {
  readonly hit: boolean;
  readonly completedStep: boolean;
  readonly progress01: number;
  readonly energyReward: number;
  readonly step: VrTutorialStepId;
}

export interface VrTutorialInversionResult {
  readonly completed: boolean;
  readonly step: VrTutorialStepId;
}

export interface VrTutorialInversionMissResult {
  readonly attemptCount: number;
  readonly showAssistOffer: boolean;
  readonly autoCompleted: boolean;
  readonly step: VrTutorialStepId;
}

/**
 * 仕様書（03/04 DESIGN）準拠「0〜1分 実践チュートリアル」純粋ステートマシン。
 * - STEP_1_MOVE（発光床へ移動）→ STEP_2_TERMINAL（停止端末パルス起動・エネルギー+30）
 *   → STEP_3_INVERSION（予告波0.30秒で反転初体験・2回失敗で親切補助／3回目自動突破）→ COMPLETE（READY演出→Wave1）
 * - ワンタップ skip() でいつでも即座に COMPLETE（本番 Wave 1 直行）へ遷移可能。
 */
export class VrChapter1TutorialStateMachine {
  private step: VrTutorialStepId = 'INACTIVE';
  private terminalHits = 0;
  private inversionFailedAttempts = 0;
  private completionReason: VrTutorialCompletionReason = 'none';
  private readyBannerRemainingSec = 0;

  start(active: boolean): void {
    this.terminalHits = 0;
    this.inversionFailedAttempts = 0;
    this.completionReason = 'none';
    this.readyBannerRemainingSec = 0;
    this.step = active ? 'STEP_1_MOVE' : 'INACTIVE';
  }

  reset(): void {
    this.start(false);
  }

  getStep(): VrTutorialStepId {
    return this.step;
  }

  getCompletionReason(): VrTutorialCompletionReason {
    return this.completionReason;
  }

  isActive(): boolean {
    return (
      this.step === 'STEP_1_MOVE' ||
      this.step === 'STEP_2_TERMINAL' ||
      this.step === 'STEP_3_INVERSION'
    );
  }

  isPracticeReversalWindowActive(): boolean {
    return this.step === 'STEP_3_INVERSION';
  }

  isShowingReadyBanner(): boolean {
    return this.step === 'COMPLETE' && this.readyBannerRemainingSec > FLOAT_EPS;
  }

  isBlockingMainWaves(): boolean {
    return this.isActive() || this.isShowingReadyBanner();
  }

  getTerminalProgress01(): number {
    if (this.step === 'STEP_3_INVERSION' || this.step === 'COMPLETE') {
      return 1;
    }
    return Math.max(
      0,
      Math.min(1, this.terminalHits / VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS),
    );
  }

  evaluatePlayerMove(
    playerX: number,
    playerZ: number,
  ): VrTutorialMoveEvalResult {
    if (
      this.step !== 'STEP_1_MOVE' ||
      !Number.isFinite(playerX) ||
      !Number.isFinite(playerZ)
    ) {
      return { advanced: false, step: this.step };
    }
    const dist = Math.hypot(
      playerX - VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X,
      playerZ - VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z,
    );
    if (dist <= VR_TUTORIAL_CONSTANTS.MOVE_TARGET_RADIUS_M + FLOAT_EPS) {
      this.step = 'STEP_2_TERMINAL';
      this.terminalHits = 0;
      return { advanced: true, step: this.step };
    }
    return { advanced: false, step: this.step };
  }

  recordTerminalPulseHit(): VrTutorialTerminalHitResult {
    if (this.step !== 'STEP_2_TERMINAL') {
      return {
        hit: false,
        completedStep: false,
        progress01: this.getTerminalProgress01(),
        energyReward: 0,
        step: this.step,
      };
    }

    this.terminalHits = Math.min(
      VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS,
      this.terminalHits + 1,
    );
    const progress01 =
      this.terminalHits / VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS;
    if (this.terminalHits >= VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS) {
      this.step = 'STEP_3_INVERSION';
      this.inversionFailedAttempts = 0;
      return {
        hit: true,
        completedStep: true,
        progress01: 1,
        energyReward: VR_TUTORIAL_CONSTANTS.TERMINAL_ENERGY_REWARD,
        step: this.step,
      };
    }

    return {
      hit: true,
      completedStep: false,
      progress01,
      energyReward: 0,
      step: this.step,
    };
  }

  recordInversionReversalSuccess(): VrTutorialInversionResult {
    if (this.step !== 'STEP_3_INVERSION') {
      return { completed: false, step: this.step };
    }
    this.step = 'COMPLETE';
    this.completionReason = 'completed';
    this.readyBannerRemainingSec = VR_TUTORIAL_CONSTANTS.READY_BANNER_DURATION_SEC;
    return { completed: true, step: this.step };
  }

  recordInversionWaveResolvedWithoutReversal(): VrTutorialInversionMissResult {
    if (this.step !== 'STEP_3_INVERSION') {
      return {
        attemptCount: this.inversionFailedAttempts,
        showAssistOffer: false,
        autoCompleted: false,
        step: this.step,
      };
    }

    this.inversionFailedAttempts += 1;
    const showAssistOffer =
      this.inversionFailedAttempts >=
      VR_TUTORIAL_CONSTANTS.INVERSION_ASSIST_HINT_ATTEMPT;

    if (
      this.inversionFailedAttempts >=
      VR_TUTORIAL_CONSTANTS.INVERSION_AUTO_PASS_ATTEMPT
    ) {
      this.step = 'COMPLETE';
      this.completionReason = 'assist_fallback';
      this.readyBannerRemainingSec =
        VR_TUTORIAL_CONSTANTS.READY_BANNER_DURATION_SEC;
      return {
        attemptCount: this.inversionFailedAttempts,
        showAssistOffer: true,
        autoCompleted: true,
        step: this.step,
      };
    }

    return {
      attemptCount: this.inversionFailedAttempts,
      showAssistOffer,
      autoCompleted: false,
      step: this.step,
    };
  }

  skip(): { skipped: boolean; step: VrTutorialStepId } {
    if (this.step === 'INACTIVE') {
      return { skipped: false, step: this.step };
    }
    if (this.step === 'COMPLETE' && this.readyBannerRemainingSec <= FLOAT_EPS) {
      return { skipped: false, step: this.step };
    }
    this.step = 'COMPLETE';
    this.completionReason = 'skipped';
    this.readyBannerRemainingSec = 0;
    return { skipped: true, step: this.step };
  }

  tickReadyBanner(dtSec: number): {
    bannerJustFinished: boolean;
    remainingSec: number;
  } {
    if (
      this.step !== 'COMPLETE' ||
      this.readyBannerRemainingSec <= FLOAT_EPS ||
      typeof dtSec !== 'number' ||
      !Number.isFinite(dtSec) ||
      dtSec <= 0
    ) {
      return {
        bannerJustFinished: false,
        remainingSec: Math.max(0, this.readyBannerRemainingSec),
      };
    }

    const safeDt = Math.min(dtSec, VR_COMBAT_CONSTANTS.MAX_DT_SEC);
    this.readyBannerRemainingSec = Math.max(
      0,
      this.readyBannerRemainingSec - safeDt,
    );
    const bannerJustFinished = this.readyBannerRemainingSec <= FLOAT_EPS;
    if (bannerJustFinished) {
      this.readyBannerRemainingSec = 0;
    }
    return {
      bannerJustFinished,
      remainingSec: this.readyBannerRemainingSec,
    };
  }

  getSnapshot(): VrTutorialHudSnapshot {
    const showReadyBanner = this.isShowingReadyBanner();
    const showAssistOffer =
      this.step === 'STEP_3_INVERSION' &&
      this.inversionFailedAttempts >=
        VR_TUTORIAL_CONSTANTS.INVERSION_ASSIST_HINT_ATTEMPT;

    if (this.step === 'STEP_1_MOVE') {
      return {
        active: true,
        step: 'STEP_1_MOVE',
        stepNumber: 1,
        totalSteps: 3,
        titleJa: 'ひかる ゆか へ いどう しよう！',
        hintJa: 'ひだりスティック（WASD）で まえの シアンこうりん へ すすもう',
        terminalProgress01: 0,
        inversionFailedAttempts: 0,
        showAssistOffer: false,
        showReadyBanner: false,
        completionReason: this.completionReason,
      };
    }

    if (this.step === 'STEP_2_TERMINAL') {
      return {
        active: true,
        step: 'STEP_2_TERMINAL',
        stepNumber: 2,
        totalSteps: 3,
        titleJa: 'ていしたんまつ を パルスで きどう！',
        hintJa: 'パルスしゃげき（みぎボタン／J）を あてて でんりょく 100% ＆ エネルギー+30 ほきゅう！',
        terminalProgress01: this.getTerminalProgress01(),
        inversionFailedAttempts: 0,
        showAssistOffer: false,
        showReadyBanner: false,
        completionReason: this.completionReason,
      };
    }

    if (this.step === 'STEP_3_INVERSION') {
      return {
        active: true,
        step: 'STEP_3_INVERSION',
        stepNumber: 3,
        totalSteps: 3,
        titleJa: 'よこくは で『反転』を たいけん！',
        hintJa: showAssistOffer
          ? 'つうじょう かいひ でも よけられるよ！もう1かい 反転 にチャレンジするか、そのまま本番へ！'
          : 'オレンジの 輪 が 白くひかる しゅんかん（0.30秒）に かいひボタン を おそう！',
        terminalProgress01: 1,
        inversionFailedAttempts: this.inversionFailedAttempts,
        showAssistOffer,
        showReadyBanner: false,
        completionReason: this.completionReason,
      };
    }

    if (showReadyBanner) {
      return {
        active: false,
        step: 'COMPLETE',
        stepNumber: 3,
        totalSteps: 3,
        titleJa: 'SIMULATION READY // WAVE 1 START',
        hintJa: 'シールドぜんかいふく！ ほんばん げいげき かいし！',
        terminalProgress01: 1,
        inversionFailedAttempts: this.inversionFailedAttempts,
        showAssistOffer: false,
        showReadyBanner: true,
        completionReason: this.completionReason,
      };
    }

    return {
      active: false,
      step: this.step,
      stepNumber: this.step === 'COMPLETE' ? 3 : 0,
      totalSteps: 3,
      titleJa: '',
      hintJa: '',
      terminalProgress01: this.step === 'COMPLETE' ? 1 : 0,
      inversionFailedAttempts: this.inversionFailedAttempts,
      showAssistOffer: false,
      showReadyBanner: false,
      completionReason: this.completionReason,
    };
  }
}
