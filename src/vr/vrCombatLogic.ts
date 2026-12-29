/**
 * PHASE 7-ZF2: ZERO FRONTIER 戦闘中核ロジックエンジン（純粋 TypeScript モジュール）。
 * - Three.js・React・DOM への依存ゼロ（`./vrTypes.ts` と `./vrCombatTypes.ts` のみ参照）。
 * - `node --experimental-strip-types` で直接ロード・単体テスト可能。
 * - 30FPS / 60FPS のフレーム境界差に左右されない任務時刻（missionTimeSec）ベースの決定論評価を行う。
 */

import {
  VR_OFFICIAL_TOP_RANKERS,
  VR_STAGE_CATALOG,
  createDefaultZeroFrontierDiverProfile,
  type VrAccessMode,
  type VrActionCheckResult,
  type VrDiverProgressionSummary,
  type VrDiverRank,
  type VrRankingBoardRow,
  type VrScenePhase,
  type VrStageId,
  type VrTargetKind,
  type ZeroFrontierDiverProfile,
} from './vrTypes.ts';
import {
  VR_COMBAT_CONSTANTS,
  VR_EVOLUTION_CATALOG,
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
  type VrDiveCommsHudSnapshot,
  type VrDiveCommsLine,
  type VrDodgeAttemptResult,
  type VrEnemyKind,
  type VrEvolutionDef,
  type VrEvolutionId,
  type VrKacchoCombarCategory,
  type VrKacchoCombarEntry,
  type VrKacchoCombarTrigger,
  type VrPulseAttemptResult,
  type VrRealSfxKey,
  type VrRealSfxSpec,
  type VrReversalGrade,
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
  reversalWindowPerfectSec: VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PERFECT_SEC,
  reversalWindowStandardSec: VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_GOOD_SEC,
  reversalWindowPracticeSec: VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PRACTICE_SEC,
  reversalComboWindowSec: VR_COMBAT_CONSTANTS.REVERSAL_COMBO_WINDOW_SEC,
};

/**
 * 2段階反転タイミング評価（純粋関数）：
 * - PERFECT: 着弾直前 `0 <= timeToImpact <= perfectWindowSec (0.22s)` → ENERGY +50
 * - GOOD: `perfectWindowSec < timeToImpact <= goodWindowSec (0.36s / 練習・チュートリアル 0.40s)` → ENERGY +35
 * - MISS: 受付外 → ENERGY +0
 */
export function evaluateReversalTiming(
  timeToImpactSec: number,
  isPracticeOrTutorial = false,
  perfectWindowSec: number = VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PERFECT_SEC,
  goodWindowSecOverride?: number,
): { readonly grade: VrReversalGrade; readonly energyGain: number } {
  if (typeof timeToImpactSec !== 'number' || !Number.isFinite(timeToImpactSec)) {
    return { grade: 'miss', energyGain: 0 };
  }
  const safePerfect = Math.max(0, perfectWindowSec);
  const defaultOuter = isPracticeOrTutorial
    ? VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PRACTICE_SEC
    : VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_GOOD_SEC;
  const safeGood = Math.max(
    safePerfect,
    goodWindowSecOverride !== undefined && Number.isFinite(goodWindowSecOverride)
      ? Math.max(0, goodWindowSecOverride)
      : defaultOuter,
  );

  if (timeToImpactSec < -FLOAT_EPS) {
    return { grade: 'miss', energyGain: 0 };
  }
  if (timeToImpactSec <= safePerfect + FLOAT_EPS) {
    return {
      grade: 'perfect',
      energyGain: VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_PERFECT,
    };
  }
  if (timeToImpactSec <= safeGood + FLOAT_EPS) {
    return {
      grade: 'good',
      energyGain: VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_GOOD,
    };
  }
  return { grade: 'miss', energyGain: 0 };
}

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
 * 戦闘結果から決定論的にスコアと総合評価ランク（クリア時 `S`〜`C`、敗北/中断時 `D`）を算出する。
 * - 撃破数・反転成功回数（PERFECT 加点あり）・クリアタイム・被弾量／残りシールド・ZERO NOVA 使用数から評価する。
 */
export function computeVrCombatScoreAndRank(
  input: VrScoreCalcInput,
): { totalScore: number; rank: VrCombatRank } {
  const safeTimeMs = sanitizeNonNegativeNumber(input.missionTimeMs, 0);
  const defeated = Math.floor(sanitizeNonNegativeNumber(input.defeatedCount, 0));
  const reversals = Math.floor(sanitizeNonNegativeNumber(input.reversalCount, 0));
  const rawPerfect =
    input.perfectReversalCount !== undefined
      ? Math.floor(sanitizeNonNegativeNumber(input.perfectReversalCount, 0))
      : 0;
  const perfectReversals = Math.min(reversals, rawPerfect);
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
  const perfectBonus = perfectReversals * 220;
  const novaBonus = novas * 180;

  if (input.outcome !== 'victory') {
    const partialScore = Math.max(
      0,
      Math.round(defeatScore + reversalScore + perfectBonus + novaBonus),
    );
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
  // 残りシールド比が明示された場合、高シールド維持への小さな補正を加える（無傷時は 900 のまま）
  if (
    damageTaken > FLOAT_EPS &&
    input.remainingShield !== undefined &&
    input.maxShield !== undefined &&
    input.maxShield > 0
  ) {
    const shieldRatio = Math.max(
      0,
      Math.min(1, sanitizeNonNegativeNumber(input.remainingShield, 0) / input.maxShield),
    );
    durabilityBonus = Math.max(durabilityBonus, Math.round(shieldRatio * 450));
  }

  const totalScore = Math.max(
    100,
    Math.round(
      clearBase +
        timeBonus +
        defeatScore +
        reversalScore +
        perfectBonus +
        novaBonus +
        durabilityBonus,
    ),
  );

  // クリア時は S / A / B / C の 4 段階評価
  let rank: VrCombatRank;
  if (isLab) {
    if (totalScore >= 4800) {
      rank = 'S';
    } else if (totalScore >= 3800) {
      rank = 'A';
    } else if (totalScore >= 2800) {
      rank = 'B';
    } else {
      rank = 'C';
    }
  } else {
    if (totalScore >= 3400) {
      rank = 'S';
    } else if (totalScore >= 2600) {
      rank = 'A';
    } else if (totalScore >= 1900) {
      rank = 'B';
    } else {
      rank = 'C';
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
  private counterBoostUntilSec = 0;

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
  private perfectReversalCount = 0;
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
      reversalWindowPerfectSec: sanitizePositiveConfig(
        configOverride?.reversalWindowPerfectSec,
        DEFAULT_STAGE_RULE_CONFIG.reversalWindowPerfectSec ??
          VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PERFECT_SEC,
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
    this.counterBoostUntilSec = 0;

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
    this.perfectReversalCount = 0;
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
    this.counterBoostUntilSec = 0;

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
    this.perfectReversalCount = 0;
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
      this.counterBoostUntilSec = 0;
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
   * チュートリアル Step 3（反転初体験）中のみ 0.40秒の親切判定へ緩和する。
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
    return this.grantBonusEnergy(amount);
  }

  /**
   * 能力進化（コア・サイフォン等）による安全なエネルギー補給。
   */
  grantBonusEnergy(amount: number): {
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
   * 能力進化（アーク・インパクト等）による安全な HP（シールド）回復。
   */
  healShield(amount: number): {
    shieldHealed: number;
    shieldAfter: number;
  } {
    if (this.phase !== 'stage' || this.outcome !== 'playing') {
      return {
        shieldHealed: 0,
        shieldAfter: this.shield,
      };
    }
    const safeAmount = Math.max(0, Math.round(sanitizeNonNegativeNumber(amount, 0)));
    const prevShield = this.shield;
    this.shield = Math.min(this.config.maxShield, prevShield + safeAmount);
    return {
      shieldHealed: this.shield - prevShield,
      shieldAfter: this.shield,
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
   * - タイマーは本番 Wave 1 から 0 計測、シールド全回復、被弾ダメージ統計リセット、反転窓を標準 0.36秒（PERFECT 0.22秒）へ復帰。
   * - チュートリアルで端末復旧や反転で獲得したエネルギーはそのまま本番へ持ち越す。
   */
  beginMainWavesAfterTutorial(): void {
    if (this.phase !== 'stage' || this.outcome !== 'playing') return;
    this.tutorialPracticeWindowActive = false;
    this.missionTimeSec = 0;
    this.shield = this.config.maxShield;
    this.damageTaken = 0;
    this.defeatedCount = 0;
    this.reversalCount = 0;
    this.perfectReversalCount = 0;
    this.zeroNovaUsedCount = 0;
    this.lastHitReason = 'unknown';
    this.comboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.maxComboMultiplier = VR_COMBAT_CONSTANTS.REVERSAL_COMBO_MIN;
    this.lastReversalMissionTimeSec = null;
    this.counterBoostUntilSec = 0;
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

  getReversalPerfectWindowSec(): number {
    const perfect =
      this.config.reversalWindowPerfectSec ??
      VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PERFECT_SEC;
    return Math.min(perfect, this.getReversalWindowSec());
  }

  isCounterBoostActive(): boolean {
    return remainingSec(this.counterBoostUntilSec, this.missionTimeSec) > 0;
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
    const counterBoostRemainingSec = remainingSec(
      this.counterBoostUntilSec,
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
      counterBoostRemainingSec,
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
      perfectReversalCount: this.perfectReversalCount,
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
      reversalGrade: 'miss',
      reversedAttackIds: [],
      reversedSourceEnemyIds: [],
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

    const isPracticeOrTut =
      this.stageId === 'practice_abstract' || this.tutorialPracticeWindowActive;
    const windowSec = this.getReversalWindowSec();
    const perfectWindowSec = this.getReversalPerfectWindowSec();
    const playerRadiusM =
      params.playerRadiusM ?? VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M;
    const reversedAttackIds: string[] = [];
    const reversedSourceEnemyIds: string[] = [];
    let rawEnergyGain = 0;
    let heaviestStrength: VrTelegraphStrength | null = null;
    let bestGrade: VrReversalGrade = 'miss';
    let perfectHitCount = 0;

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
      const evalRes = evaluateReversalTiming(
        timeToImpact,
        isPracticeOrTut,
        perfectWindowSec,
        windowSec,
      );
      if (evalRes.grade === 'miss') {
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
      if (
        wave.sourceEnemyId.length > 0 &&
        !reversedSourceEnemyIds.includes(wave.sourceEnemyId)
      ) {
        reversedSourceEnemyIds.push(wave.sourceEnemyId);
      }

      rawEnergyGain += evalRes.energyGain;
      if (evalRes.grade === 'perfect') {
        perfectHitCount += 1;
      }
      if (
        evalRes.grade === 'perfect' ||
        (evalRes.grade === 'good' && bestGrade === 'miss')
      ) {
        bestGrade = evalRes.grade;
      }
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
    const reversalTriggered =
      reversedAttackIds.length > 0 && bestGrade !== 'miss';

    if (reversalTriggered && bestGrade !== 'miss') {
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
      this.counterBoostUntilSec =
        this.missionTimeSec + VR_COMBAT_CONSTANTS.COUNTER_BOOST_DURATION_SEC;
      if (this.comboMultiplier > this.maxComboMultiplier) {
        this.maxComboMultiplier = this.comboMultiplier;
      }
      this.reversalCount += reversedAttackIds.length;
      this.perfectReversalCount += perfectHitCount;

      const prevEnergy = this.energy;
      this.energy = Math.min(this.config.maxEnergy, prevEnergy + rawEnergyGain);
      totalEnergyGained = this.energy - prevEnergy;
      novaBecameReady =
        prevEnergy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST &&
        this.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST;

      this.pendingEvents.push({
        type: 'reversal_succeeded',
        attackIds: reversedAttackIds,
        sourceEnemyIds: reversedSourceEnemyIds,
        grade: bestGrade,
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
      reversalGrade: bestGrade,
      reversedAttackIds,
      reversedSourceEnemyIds,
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
      if (damage <= 0) {
        events.push({
          type: 'wave_expired_harmless',
          attackId: wave.attackId,
        });
        continue;
      }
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
    grade?: Exclude<VrReversalGrade, 'miss'>;
  }): {
    triggered: boolean;
    grade: VrReversalGrade;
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
        grade: 'miss',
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
    this.counterBoostUntilSec =
      this.missionTimeSec + VR_COMBAT_CONSTANTS.COUNTER_BOOST_DURATION_SEC;
    if (this.comboMultiplier > this.maxComboMultiplier) {
      this.maxComboMultiplier = this.comboMultiplier;
    }
    this.reversalCount += 1;

    const grade: Exclude<VrReversalGrade, 'miss'> =
      params.grade ?? (params.heavy ? 'perfect' : 'good');
    if (grade === 'perfect') {
      this.perfectReversalCount += 1;
    }
    const rawGain =
      grade === 'perfect'
        ? VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_PERFECT
        : VR_COMBAT_CONSTANTS.REVERSAL_ENERGY_GOOD;
    const prevEnergy = this.energy;
    this.energy = Math.min(this.config.maxEnergy, prevEnergy + rawGain);
    const energyGain = this.energy - prevEnergy;
    const novaBecameReady =
      prevEnergy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST &&
      this.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST;

    return {
      triggered: true,
      grade,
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
    const remainingShield = Math.max(0, Math.round(this.shield));
    const { totalScore, rank } = computeVrCombatScoreAndRank({
      stageId: this.stageId,
      outcome,
      missionTimeMs,
      defeatedCount: this.defeatedCount,
      reversalCount: this.reversalCount,
      perfectReversalCount: this.perfectReversalCount,
      maxComboMultiplier: this.maxComboMultiplier,
      zeroNovaUsedCount: this.zeroNovaUsedCount,
      damageTaken: this.damageTaken,
      remainingShield,
      maxShield: this.config.maxShield,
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
      perfectReversalCount: this.perfectReversalCount,
      maxComboMultiplier: this.maxComboMultiplier,
      zeroNovaUsedCount: this.zeroNovaUsedCount,
      terminalUsedCount: this.terminalUsedCount,
      damageTaken: this.damageTaken,
      remainingShield,
      acquiredEvolutions: [],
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
  readonly enteredStep4Nova: boolean;
  readonly inFreePractice: boolean;
  readonly practiceReversalCount: number;
  readonly step: VrTutorialStepId;
}

export interface VrTutorialZeroNovaResult {
  readonly recorded: boolean;
  readonly enteredFreePractice: boolean;
  readonly practiceNovaCount: number;
  readonly step: VrTutorialStepId;
}

export interface VrTutorialInversionMissResult {
  readonly attemptCount: number;
  readonly showAssistOffer: boolean;
  readonly autoCompleted: boolean;
  readonly enteredFreePractice: boolean;
  readonly step: VrTutorialStepId;
}

/**
 * UPGRADE-ZF1-STORY-FLOW-AND-RANKING: 強制終了廃止・自由練習モード対応 実践チュートリアル純粋ステートマシン。
 * - STEP_1_MOVE（発光床へ移動）
 *   → STEP_2_TERMINAL（停止端末パルス起動・エネルギー+30）
 *   → STEP_3_INVERSION（予告波0.40秒で反転初体験・2回失敗で親切補助／3回目で自由練習へ移行）
 *   → STEP_4_ZERO_NOVA（エネルギー100%で『ゼロ・ノヴァ』を1回試す）
 *   → FREE_PRACTICE（自由練習モード：何度でも反転＆ゼロ・ノヴァを練習可能、強制遷移なし）
 *   → COMPLETE（プレイヤーが「模擬戦へ進む（START）」または「スキップ」を押した時のみ本番 Wave 1 へ移行）
 */
export class VrChapter1TutorialStateMachine {
  private step: VrTutorialStepId = 'INACTIVE';
  private terminalHits = 0;
  private inversionFailedAttempts = 0;
  private basicTasksCompleted = false;
  private practiceReversalCount = 0;
  private practiceNovaCount = 0;
  private completionReason: VrTutorialCompletionReason = 'none';
  private readyBannerRemainingSec = 0;

  start(active: boolean): void {
    this.terminalHits = 0;
    this.inversionFailedAttempts = 0;
    this.basicTasksCompleted = false;
    this.practiceReversalCount = 0;
    this.practiceNovaCount = 0;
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

  isBasicTasksCompleted(): boolean {
    return this.basicTasksCompleted;
  }

  isInFreePractice(): boolean {
    return this.step === 'FREE_PRACTICE';
  }

  isActive(): boolean {
    return (
      this.step === 'STEP_1_MOVE' ||
      this.step === 'STEP_2_TERMINAL' ||
      this.step === 'STEP_3_INVERSION' ||
      this.step === 'STEP_4_ZERO_NOVA' ||
      this.step === 'FREE_PRACTICE'
    );
  }

  isPracticeReversalWindowActive(): boolean {
    return (
      this.step === 'STEP_3_INVERSION' ||
      this.step === 'STEP_4_ZERO_NOVA' ||
      this.step === 'FREE_PRACTICE'
    );
  }

  isShowingReadyBanner(): boolean {
    return this.step === 'COMPLETE' && this.readyBannerRemainingSec > FLOAT_EPS;
  }

  isBlockingMainWaves(): boolean {
    return this.isActive() || this.isShowingReadyBanner();
  }

  getTerminalProgress01(): number {
    if (
      this.step === 'STEP_3_INVERSION' ||
      this.step === 'STEP_4_ZERO_NOVA' ||
      this.step === 'FREE_PRACTICE' ||
      this.step === 'COMPLETE'
    ) {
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
    if (this.step === 'STEP_3_INVERSION') {
      this.practiceReversalCount += 1;
      this.step = 'STEP_4_ZERO_NOVA';
      return {
        completed: true,
        enteredStep4Nova: true,
        inFreePractice: false,
        practiceReversalCount: this.practiceReversalCount,
        step: this.step,
      };
    }
    if (this.step === 'STEP_4_ZERO_NOVA' || this.step === 'FREE_PRACTICE') {
      this.practiceReversalCount += 1;
      return {
        completed: false,
        enteredStep4Nova: false,
        inFreePractice: this.step === 'FREE_PRACTICE',
        practiceReversalCount: this.practiceReversalCount,
        step: this.step,
      };
    }
    return {
      completed: false,
      enteredStep4Nova: false,
      inFreePractice: false,
      practiceReversalCount: this.practiceReversalCount,
      step: this.step,
    };
  }

  recordZeroNovaPracticeCast(): VrTutorialZeroNovaResult {
    if (this.step === 'STEP_4_ZERO_NOVA') {
      this.practiceNovaCount += 1;
      this.basicTasksCompleted = true;
      this.completionReason = 'completed';
      this.step = 'FREE_PRACTICE';
      this.readyBannerRemainingSec = 0;
      return {
        recorded: true,
        enteredFreePractice: true,
        practiceNovaCount: this.practiceNovaCount,
        step: this.step,
      };
    }
    if (this.step === 'FREE_PRACTICE') {
      this.practiceNovaCount += 1;
      return {
        recorded: true,
        enteredFreePractice: false,
        practiceNovaCount: this.practiceNovaCount,
        step: this.step,
      };
    }
    return {
      recorded: false,
      enteredFreePractice: false,
      practiceNovaCount: this.practiceNovaCount,
      step: this.step,
    };
  }

  recordInversionWaveResolvedWithoutReversal(): VrTutorialInversionMissResult {
    if (this.step !== 'STEP_3_INVERSION') {
      return {
        attemptCount: this.inversionFailedAttempts,
        showAssistOffer: false,
        autoCompleted: false,
        enteredFreePractice: false,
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
      // 強制終了せず、自由練習モードへ安全移行して納得いくまで練習できるようにする
      this.step = 'FREE_PRACTICE';
      this.basicTasksCompleted = true;
      this.completionReason = 'assist_fallback';
      this.readyBannerRemainingSec = 0;
      return {
        attemptCount: this.inversionFailedAttempts,
        showAssistOffer: true,
        autoCompleted: true,
        enteredFreePractice: true,
        step: this.step,
      };
    }

    return {
      attemptCount: this.inversionFailedAttempts,
      showAssistOffer,
      autoCompleted: false,
      enteredFreePractice: false,
      step: this.step,
    };
  }

  /**
   * プレイヤー操作「模擬戦へ進む（START）」による明示的な本番 Wave 1 移行。
   */
  startMainBattle(): { started: boolean; step: VrTutorialStepId } {
    if (this.step === 'INACTIVE') {
      return { started: false, step: this.step };
    }
    if (this.step === 'COMPLETE' && this.readyBannerRemainingSec <= FLOAT_EPS) {
      return { started: false, step: this.step };
    }
    if (!this.basicTasksCompleted) {
      this.completionReason = 'skipped';
    } else if (this.completionReason === 'none') {
      this.completionReason = 'completed';
    }
    this.step = 'COMPLETE';
    this.readyBannerRemainingSec = 0;
    return { started: true, step: this.step };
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
        totalSteps: 4,
        titleJa: 'ひかる ゆか へ いどう しよう！',
        hintJa: 'ひだりスティック（WASD）で まえの シアンこうりん へ すすもう',
        terminalProgress01: 0,
        inversionFailedAttempts: 0,
        showAssistOffer: false,
        showReadyBanner: false,
        completionReason: this.completionReason,
        inFreePractice: false,
        basicTasksCompleted: false,
        practiceReversalCount: this.practiceReversalCount,
        practiceNovaCount: this.practiceNovaCount,
      };
    }

    if (this.step === 'STEP_2_TERMINAL') {
      return {
        active: true,
        step: 'STEP_2_TERMINAL',
        stepNumber: 2,
        totalSteps: 4,
        titleJa: 'ていしたんまつ を パルスで きどう！',
        hintJa: 'パルスしゃげき（みぎボタン／J）を あてて でんりょく 100% ＆ エネルギー+30 ほきゅう！',
        terminalProgress01: this.getTerminalProgress01(),
        inversionFailedAttempts: 0,
        showAssistOffer: false,
        showReadyBanner: false,
        completionReason: this.completionReason,
        inFreePractice: false,
        basicTasksCompleted: false,
        practiceReversalCount: this.practiceReversalCount,
        practiceNovaCount: this.practiceNovaCount,
      };
    }

    if (this.step === 'STEP_3_INVERSION') {
      return {
        active: true,
        step: 'STEP_3_INVERSION',
        stepNumber: 3,
        totalSteps: 4,
        titleJa: 'よこくは で『反転』を たいけん！',
        hintJa: showAssistOffer
          ? '光ったら『かいひ』で反転！もう1回チャレンジするか、右上の「模擬戦へ進む」で本番へ！'
          : '赤い輪 が 金・シアンに光る しゅんかん（0.40秒）に かいひボタン を おそう！',
        terminalProgress01: 1,
        inversionFailedAttempts: this.inversionFailedAttempts,
        showAssistOffer,
        showReadyBanner: false,
        completionReason: this.completionReason,
        inFreePractice: false,
        basicTasksCompleted: false,
        practiceReversalCount: this.practiceReversalCount,
        practiceNovaCount: this.practiceNovaCount,
      };
    }

    if (this.step === 'STEP_4_ZERO_NOVA') {
      return {
        active: true,
        step: 'STEP_4_ZERO_NOVA',
        stepNumber: 4,
        totalSteps: 4,
        titleJa: '切り札『ゼロ・ノヴァ』を ためそう！',
        hintJa: 'エネルギー100%！みぎの「とくしゅ（ゼロ・ノヴァ／Q）」ボタンで 広範囲パルスを 発動しよう！',
        terminalProgress01: 1,
        inversionFailedAttempts: this.inversionFailedAttempts,
        showAssistOffer: false,
        showReadyBanner: false,
        completionReason: this.completionReason,
        inFreePractice: false,
        basicTasksCompleted: false,
        practiceReversalCount: this.practiceReversalCount,
        practiceNovaCount: this.practiceNovaCount,
      };
    }

    if (this.step === 'FREE_PRACTICE') {
      return {
        active: true,
        step: 'FREE_PRACTICE',
        stepNumber: 4,
        totalSteps: 4,
        titleJa: '自由練習モード（練習完了・継続可能）',
        hintJa:
          '何度でも『反転』や『ゼロ・ノヴァ』を練習できるよ！準備ができたら右上の「模擬戦へ進む（START）」を押そう！',
        terminalProgress01: 1,
        inversionFailedAttempts: this.inversionFailedAttempts,
        showAssistOffer: false,
        showReadyBanner: false,
        completionReason: this.completionReason,
        inFreePractice: true,
        basicTasksCompleted: true,
        practiceReversalCount: this.practiceReversalCount,
        practiceNovaCount: this.practiceNovaCount,
      };
    }

    if (showReadyBanner) {
      return {
        active: false,
        step: 'COMPLETE',
        stepNumber: 4,
        totalSteps: 4,
        titleJa: 'SIMULATION READY // WAVE 1 START',
        hintJa: 'シールドぜんかいふく！ ほんばん げいげき かいし！',
        terminalProgress01: 1,
        inversionFailedAttempts: this.inversionFailedAttempts,
        showAssistOffer: false,
        showReadyBanner: true,
        completionReason: this.completionReason,
        inFreePractice: false,
        basicTasksCompleted: this.basicTasksCompleted,
        practiceReversalCount: this.practiceReversalCount,
        practiceNovaCount: this.practiceNovaCount,
      };
    }

    return {
      active: false,
      step: this.step,
      stepNumber: this.step === 'COMPLETE' ? 4 : 0,
      totalSteps: 4,
      titleJa: '',
      hintJa: '',
      terminalProgress01: this.step === 'COMPLETE' ? 1 : 0,
      inversionFailedAttempts: this.inversionFailedAttempts,
      showAssistOffer: false,
      showReadyBanner: false,
      completionReason: this.completionReason,
      inFreePractice: false,
      basicTasksCompleted: this.basicTasksCompleted,
      practiceReversalCount: this.practiceReversalCount,
      practiceNovaCount: this.practiceNovaCount,
    };
  }
}

// =============================================================================
// UPGRADE-ZF2-COMBAT-FEEL-AND-BUDDY:
// 相棒「カッチョ」リアルタイム戦術コムバー 優先度キュー (P1..P4) ＆ 系統別クールダウン
// =============================================================================

export interface VrKacchoActiveCombarState {
  readonly seq: number;
  readonly entry: VrKacchoCombarEntry;
  readonly startedAtSec: number;
  readonly expiresAtSec: number;
}

/**
 * 状況トリガーと予兆回数から、カッチョの 1 行短縮セリフ仕様（最大 18〜20 文字）を構築する純粋関数。
 */
export function buildKacchoCombarEntry(
  trigger: VrKacchoCombarTrigger,
  telegraphWarnCount = 1,
): VrKacchoCombarEntry {
  switch (trigger) {
    case 'telegraph_warn':
      return {
        trigger,
        category: 'tactical_warn',
        priority: 1,
        tone: 'orange',
        emotion: 'alert',
        textJa: telegraphWarnCount <= 2 ? '光ったら回避っ！' : 'いまっ！',
        durationSec: 2.0,
        cooldownSec: 8.0,
        spin: false,
      };
    case 'energy_full':
      return {
        trigger,
        category: 'tactical_nova',
        priority: 1,
        tone: 'gold',
        emotion: 'excited',
        textJa: '満タン！とくしゅ撃とう！',
        durationSec: 2.8,
        cooldownSec: 10.0,
        spin: true,
      };
    case 'hp_low':
      return {
        trigger,
        category: 'tactical_hp',
        priority: 1,
        tone: 'orange',
        emotion: 'alert',
        textJa: 'あぶない！少し距離とって！',
        durationSec: 2.8,
        cooldownSec: 12.0,
        spin: false,
      };
    case 'reversal_perfect':
      return {
        trigger,
        category: 'praise_reversal',
        priority: 2,
        tone: 'gold',
        emotion: 'proud',
        textJa: '神タイミング！！しびれるー！',
        durationSec: 2.4,
        cooldownSec: 8.0,
        spin: true,
      };
    case 'reversal_good':
      return {
        trigger,
        category: 'praise_reversal',
        priority: 2,
        tone: 'gold',
        emotion: 'excited',
        textJa: 'ナイス反転！いま反撃だ！',
        durationSec: 2.3,
        cooldownSec: 8.0,
        spin: true,
      };
    case 'enemy_defeat':
      return {
        trigger,
        category: 'praise_kill',
        priority: 2,
        tone: 'gold',
        emotion: 'happy',
        textJa: 'いいぞ！その調子！',
        durationSec: 2.1,
        cooldownSec: 10.0,
        spin: false,
      };
    case 'energy_full_idle':
      return {
        trigger,
        category: 'rescue_nova',
        priority: 3,
        tone: 'cyan',
        emotion: 'happy',
        textJa: 'とくしゅ溜まってるよ！',
        durationSec: 2.5,
        cooldownSec: 14.0,
        spin: false,
      };
    case 'consecutive_hits':
      return {
        trigger,
        category: 'rescue_dodge',
        priority: 3,
        tone: 'orange',
        emotion: 'alert',
        textJa: '赤い輪の外へステップ！',
        durationSec: 2.5,
        cooldownSec: 12.0,
        spin: false,
      };
    case 'walker_spawn':
      return {
        trigger,
        category: 'wave_info',
        priority: 4,
        tone: 'cyan',
        emotion: 'alert',
        textJa: 'デカいぞ！足元の衝撃波に注意！',
        durationSec: 3.0,
        cooldownSec: 12.0,
        spin: false,
      };
  }
}

/**
 * カッチョ戦術コムバーの優先度キュー（P1最優先〜P4）＆系統別クールダウン（8〜14秒）管理クラス。
 * - セリフ渋滞を防ぎつつ、上位優先度（P1 < P2 < P3 < P4）は即座に割り込み表示する。
 * - 下位優先度は現在表示中のセリフが終わった直後に 1 件だけ待機昇格する（最優先のみ保持）。
 */
export class VrKacchoCombarQueue {
  private seq = 0;
  private active: VrKacchoActiveCombarState | null = null;
  private queued: {
    readonly entry: VrKacchoCombarEntry;
    readonly queuedAtSec: number;
  } | null = null;
  private readonly categoryCooldownUntil = new Map<
    VrKacchoCombarCategory,
    number
  >();
  private telegraphWarnCount = 0;

  reset(): void {
    this.active = null;
    this.queued = null;
    this.categoryCooldownUntil.clear();
    this.telegraphWarnCount = 0;
  }

  getActive(): VrKacchoActiveCombarState | null {
    return this.active;
  }

  getTelegraphWarnCount(): number {
    return this.telegraphWarnCount;
  }

  isCategoryOnCooldown(
    category: VrKacchoCombarCategory,
    nowSec: number,
  ): boolean {
    const until = this.categoryCooldownUntil.get(category) ?? -Infinity;
    return until - nowSec > FLOAT_EPS;
  }

  enqueue(
    trigger: VrKacchoCombarTrigger,
    nowSec: number,
  ): {
    readonly accepted: boolean;
    readonly displayedImmediately: boolean;
    readonly queuedForNext: boolean;
    readonly active: VrKacchoActiveCombarState | null;
  } {
    const safeNow = sanitizeNonNegativeNumber(nowSec, 0);
    this.step(safeNow);

    const previewWarnCount =
      trigger === 'telegraph_warn'
        ? this.telegraphWarnCount + 1
        : this.telegraphWarnCount;
    const entry = buildKacchoCombarEntry(trigger, previewWarnCount);

    if (this.isCategoryOnCooldown(entry.category, safeNow)) {
      return {
        accepted: false,
        displayedImmediately: false,
        queuedForNext: false,
        active: this.active,
      };
    }

    if (trigger === 'telegraph_warn') {
      this.telegraphWarnCount = previewWarnCount;
    }

    // 空き、または新規が現在より厳密に高優先度（数値が小さい）なら即時表示・割り込み
    if (
      this.active === null ||
      entry.priority < this.active.entry.priority
    ) {
      this.activateEntry(entry, safeNow);
      return {
        accepted: true,
        displayedImmediately: true,
        queuedForNext: false,
        active: this.active,
      };
    }

    // 同等以下の優先度は 1 スロット待機キューへ（より高優先度なら置換、同優先度なら新しい方を採用）
    if (
      this.queued === null ||
      entry.priority <= this.queued.entry.priority
    ) {
      this.queued = { entry, queuedAtSec: safeNow };
      return {
        accepted: true,
        displayedImmediately: false,
        queuedForNext: true,
        active: this.active,
      };
    }

    return {
      accepted: false,
      displayedImmediately: false,
      queuedForNext: false,
      active: this.active,
    };
  }

  step(nowSec: number): VrKacchoActiveCombarState | null {
    const safeNow = sanitizeNonNegativeNumber(nowSec, 0);
    if (this.active !== null && safeNow >= this.active.expiresAtSec - FLOAT_EPS) {
      this.active = null;
    }

    if (this.active === null && this.queued !== null) {
      const candidate = this.queued;
      this.queued = null;
      // 待機が 4 秒以上古くなった戦術コールは鮮度切れとして破棄
      if (
        safeNow - candidate.queuedAtSec <= 4.0 + FLOAT_EPS &&
        !this.isCategoryOnCooldown(candidate.entry.category, safeNow)
      ) {
        this.activateEntry(candidate.entry, safeNow);
      }
    }

    return this.active;
  }

  private activateEntry(entry: VrKacchoCombarEntry, nowSec: number): void {
    this.seq += 1;
    this.categoryCooldownUntil.set(entry.category, nowSec + entry.cooldownSec);
    this.active = {
      seq: this.seq,
      entry,
      startedAtSec: nowSec,
      expiresAtSec: nowSec + entry.durationSec,
    };
  }
}

// =============================================================================
// UPGRADE-ZF2-COMBAT-FEEL-AND-BUDDY:
// Wave 間「3択能力進化」（高体感 6 種・1プレイ限定ビルド）純粋ロジック
// =============================================================================

export function getEvolutionDefById(id: VrEvolutionId): VrEvolutionDef | null {
  for (let i = 0; i < VR_EVOLUTION_CATALOG.length; i += 1) {
    if (VR_EVOLUTION_CATALOG[i].id === id) {
      return VR_EVOLUTION_CATALOG[i];
    }
  }
  return null;
}

/**
 * 6 種プールから獲得済み ID を除外し、重複なしで最大 `count` 枚（既定 3 枚）をランダム抽選する純粋関数。
 */
export function drawEvolutionChoices(
  ownedIds: readonly VrEvolutionId[],
  count = 3,
  rng: () => number = Math.random,
): readonly VrEvolutionDef[] {
  const safeCount = Math.max(0, Math.floor(count));
  if (safeCount === 0) return [];

  const ownedSet = new Set<VrEvolutionId>(ownedIds);
  const pool: VrEvolutionDef[] = [];
  for (let i = 0; i < VR_EVOLUTION_CATALOG.length; i += 1) {
    const def = VR_EVOLUTION_CATALOG[i];
    if (!ownedSet.has(def.id)) {
      pool.push(def);
    }
  }

  // Fisher-Yates シャッフル（決定論 RNG 差し替え可能）
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const raw = rng();
    const clamped =
      typeof raw === 'number' && Number.isFinite(raw)
        ? Math.max(0, Math.min(0.999999999, raw))
        : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, Math.min(safeCount, pool.length));
}

export interface VrPlayerAttackEffectInput {
  readonly baseDamage: number;
  readonly isZeroNova: boolean;
  readonly isCounterBoosted: boolean;
  readonly distanceToTargetM: number;
  readonly ownedEvolutions: readonly VrEvolutionId[];
  readonly targetFlinched?: boolean;
}

export interface VrPlayerAttackEffectResult {
  readonly damage: number;
  readonly healHp: number;
  readonly counterBoostApplied: boolean;
  readonly arcImpactTriggered: boolean;
  readonly flinchBonusApplied: boolean;
}

/**
 * 通常パルス／カウンター強化弾／ZERO NOVA に対して、
 * カウンターブースト（1.5倍）・アーク・インパクト（7m以内 1.6倍＆HP+5）・敵ひるみ（1.35倍）を合算する純粋関数。
 */
export function computePlayerAttackEffect(
  input: VrPlayerAttackEffectInput,
): VrPlayerAttackEffectResult {
  const base = sanitizeNonNegativeNumber(input.baseDamage, 0);
  const dist = sanitizeNonNegativeNumber(input.distanceToTargetM, Infinity);
  let mult = 1.0;

  const counterBoostApplied = !input.isZeroNova && input.isCounterBoosted;
  if (counterBoostApplied) {
    mult *= VR_COMBAT_CONSTANTS.COUNTER_BOOST_DAMAGE_MULT;
  }

  const hasArcImpact = input.ownedEvolutions.includes('arc_impact');
  const arcImpactTriggered =
    hasArcImpact &&
    dist <= VR_COMBAT_CONSTANTS.EVO_ARC_IMPACT_MAX_DIST_M + FLOAT_EPS &&
    (input.isZeroNova || input.isCounterBoosted);
  let healHp = 0;
  if (arcImpactTriggered) {
    mult *= VR_COMBAT_CONSTANTS.EVO_ARC_IMPACT_DAMAGE_MULT;
    healHp = VR_COMBAT_CONSTANTS.EVO_ARC_IMPACT_HEAL_HP;
  }

  const flinchBonusApplied = input.targetFlinched === true;
  if (flinchBonusApplied) {
    mult *= VR_COMBAT_CONSTANTS.REVERSAL_ENEMY_FLINCH_DAMAGE_MULT;
  }

  return {
    damage: Math.round(base * mult * 100) / 100,
    healHp,
    counterBoostApplied,
    arcImpactTriggered,
    flinchBonusApplied,
  };
}

/**
 * クラスター・パルス（通常パルス 4 発ごとの着弾小爆発）が発動するかを判定する純粋関数。
 */
export function computeClusterPulseTrigger(
  shotNumber: number,
  ownedEvolutions: readonly VrEvolutionId[],
): boolean {
  if (!ownedEvolutions.includes('cluster_pulse')) return false;
  if (!Number.isInteger(shotNumber) || shotNumber <= 0) return false;
  return shotNumber % VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_INTERVAL_SHOTS === 0;
}

/**
 * クロノ・リバース（敵全体の移動・攻撃速度 0.45 倍）の現在タイムスケールを返す純粋関数。
 */
export function computeEnemyTimeScale(chronoSlowRemainingSec: number): number {
  if (
    typeof chronoSlowRemainingSec === 'number' &&
    Number.isFinite(chronoSlowRemainingSec) &&
    chronoSlowRemainingSec > FLOAT_EPS
  ) {
    return VR_COMBAT_CONSTANTS.EVO_CHRONO_REVERSE_SPEED_SCALE;
  }
  return 1.0;
}

/**
 * コア・サイフォン（撃破後 3 秒間の移動速度 1.25 倍）の現在倍率を返す純粋関数。
 */
export function computePlayerSpeedMultiplier(
  coreSiphonSpeedRemainingSec: number,
): number {
  if (
    typeof coreSiphonSpeedRemainingSec === 'number' &&
    Number.isFinite(coreSiphonSpeedRemainingSec) &&
    coreSiphonSpeedRemainingSec > FLOAT_EPS
  ) {
    return VR_COMBAT_CONSTANTS.EVO_CORE_SIPHON_SPEED_MULT;
  }
  return 1.0;
}

// =============================================================================
// UPGRADE-ZF1-STORY-FLOW-AND-RANKING:
// 受付アンドロイド『アリア』導入セリフ / 公式ランキング統合 / ダイバーランク昇格 / ダイブ直後通信
// =============================================================================

export interface VrAriaReceptionDialogue {
  readonly diverRank: VrDiverRank;
  readonly ariaNameJa: string;
  readonly ariaTag: string;
  readonly ariaLineJa: string;
  readonly ariaProximityJa: string;
  readonly kacchoLineJa: string;
  readonly rankBadgeJa: string;
}

/**
 * プレイヤーの現在ダイバーランクに応じた受付アンドロイド『アリア』公式導入セリフ＆カッチョのひとことを返す純粋関数。
 */
export function buildAriaReceptionDialogue(
  diverRank: VrDiverRank,
): VrAriaReceptionDialogue {
  if (diverRank === 'RANK_E') {
    return {
      diverRank: 'RANK_E',
      ariaNameJa: 'アリア',
      ariaTag: 'ARIA // OFFICIAL CONCIERGE',
      ariaLineJa:
        'おかえりなさい、公式ダイバー。セクター01のハイスコア更新および記録登録が可能です。',
      ariaProximityJa:
        'おかえりなさい、公式ダイバー。セクター01の記録更新・登録が可能です。',
      kacchoLineJa: '次は S ランク狙っていこうぜ！',
      rankBadgeJa: 'RANK E（公式ルーキー）',
    };
  }
  return {
    diverRank: 'UNRANKED',
    ariaNameJa: 'アリア',
    ariaTag: 'ARIA // OFFICIAL CONCIERGE',
    ariaLineJa:
      'ようこそ、ZERO FRONTIER 竹芝アリーナへ。統合AI暴走を想定した公式シナリオ――セクター01認定試験の受付が可能です。',
    ariaProximityJa:
      'ようこそ、ZERO FRONTIER 竹芝アリーナへ。セクター01認定試験の受付が可能です。',
    kacchoLineJa:
      'うわー！ここが公式アリーナか！認定試験を突破してランキングに名前を載せようぜ！',
    rankBadgeJa: 'UNRANKED（未認定）',
  };
}

/**
 * ダイバープロフィール（diverRank / bestScore / clearCount / totalReversals / hasSeenSector01Intro）を
 * 旧セーブ・null・破損入力から安全に復元・正規化する純粋関数。
 */
export function sanitizeZeroFrontierDiverProfile(
  raw: unknown,
): ZeroFrontierDiverProfile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultZeroFrontierDiverProfile();
  }
  const obj = raw as Record<string, unknown>;
  const diverRank: VrDiverRank = obj.diverRank === 'RANK_E' ? 'RANK_E' : 'UNRANKED';
  const bestScore = Math.min(
    999_999,
    Math.floor(sanitizeNonNegativeNumber(Number(obj.bestScore), 0)),
  );
  const clearCount = Math.min(
    999_999,
    Math.floor(sanitizeNonNegativeNumber(Number(obj.clearCount), 0)),
  );
  const totalReversals = Math.min(
    999_999,
    Math.floor(sanitizeNonNegativeNumber(Number(obj.totalReversals), 0)),
  );
  const hasSeenSector01Intro = obj.hasSeenSector01Intro === true;

  return {
    diverRank,
    bestScore: typeof obj.bestScore === 'number' ? bestScore : 0,
    clearCount: typeof obj.clearCount === 'number' ? clearCount : 0,
    totalReversals: typeof obj.totalReversals === 'number' ? totalReversals : 0,
    hasSeenSector01Intro,
  };
}

/**
 * ダイバーランク・ベストスコア・クリア回数から、公式ランキングボードの仮順位（#1〜#99 または未認定 null）を算出する純粋関数。
 * - 未認定（UNRANKED）または未クリア時は null（UNRANKED（圏外））。
 * - スコアが高いほど単調非増加（同じか上位の順位番号）になる。
 */
export function computeProvisionalOfficialRank(
  diverRank: VrDiverRank,
  bestScore: number,
  clearCount: number,
): number | null {
  if (diverRank === 'UNRANKED') {
    return null;
  }
  const safeClears = Math.floor(sanitizeNonNegativeNumber(clearCount, 0));
  const safeScore = Math.floor(sanitizeNonNegativeNumber(bestScore, 0));
  if (safeClears <= 0 || safeScore <= 0) {
    return null;
  }

  if (safeScore >= VR_OFFICIAL_TOP_RANKERS[0].score) return 1;
  if (safeScore >= VR_OFFICIAL_TOP_RANKERS[1].score) return 2;
  if (safeScore >= VR_OFFICIAL_TOP_RANKERS[2].score) return 3;

  // セクター01 認定ダイバー（RANK E）は Top 100 圏内（#99〜#4）へ滑らかに順位変動
  let rawRank: number;
  if (safeScore <= 6000) {
    // 0..6,000pt -> #98..#30（C/B/A/S 評価更新で明確に順位上昇）
    rawRank = 98 - (safeScore / 6000) * 68;
  } else if (safeScore <= 20000) {
    // 6,000..20,000pt -> #30..#14
    rawRank = 30 - ((safeScore - 6000) / 14000) * 16;
  } else {
    // 20,000..81,399pt -> #14..#4
    rawRank = 14 - ((safeScore - 20000) / 61400) * 10;
  }
  return Math.max(4, Math.min(99, Math.round(rawRank)));
}

/**
 * 公式トップランカー3名＋プレイヤー現在順位を統合したランキングボード行配列を構築する純粋関数。
 */
export function buildOfficialRankingBoard(
  profile: ZeroFrontierDiverProfile,
  playerNameJa = 'キミ（プレイヤー）',
): readonly VrRankingBoardRow[] {
  const playerRank = computeProvisionalOfficialRank(
    profile.diverRank,
    profile.bestScore,
    profile.clearCount,
  );

  const playerRow: VrRankingBoardRow = {
    rank: playerRank,
    rankLabelJa:
      playerRank !== null ? `#${playerRank}` : 'UNRANKED（圏外）',
    nameJa: playerNameJa,
    callsign: profile.diverRank === 'RANK_E' ? 'ROOKIE' : 'CHALLENGER',
    score: playerRank !== null ? profile.bestScore : null,
    styleJa:
      playerRank !== null
        ? `公式ルーキー認定済（クリア ${profile.clearCount}回・累計反転 ${profile.totalReversals}回）`
        : 'セクター01認定試験クリアで公式ランキング登録解放',
    diverRankLabel: profile.diverRank === 'RANK_E' ? 'RANK E' : 'UNRANKED',
    isPlayer: true,
    inTop100: playerRank !== null && playerRank <= 100,
  };

  const npcRows: VrRankingBoardRow[] = VR_OFFICIAL_TOP_RANKERS.map((npc) => {
    const shiftedRank =
      playerRank !== null && playerRank <= npc.rank ? npc.rank + 1 : npc.rank;
    return {
      rank: shiftedRank,
      rankLabelJa: `#${shiftedRank}`,
      nameJa: npc.nameJa,
      callsign: npc.callsign,
      score: npc.score,
      styleJa: npc.styleJa,
      diverRankLabel: npc.diverRankLabel,
      isPlayer: false,
      inTop100: true,
    };
  });

  if (playerRank !== null && playerRank <= 3) {
    const merged = [...npcRows, playerRow].sort(
      (a, b) => (a.rank ?? 999) - (b.rank ?? 999),
    );
    return merged;
  }

  return [...npcRows, playerRow];
}

/**
 * 戦闘結果を受けてダイバープロフィール更新・`UNRANKED → RANK E` 昇格判定・仮順位上昇量を算出する純粋関数。
 */
export function evaluateDiverRankProgression(
  prevProfile: ZeroFrontierDiverProfile,
  summary: Pick<
    VrCombatResultSummary,
    'stageId' | 'outcome' | 'totalScore' | 'reversalCount'
  >,
): {
  readonly nextProfile: ZeroFrontierDiverProfile;
  readonly progression: VrDiverProgressionSummary;
} {
  const prevRank = prevProfile.diverRank;
  const prevProvisionalRank = computeProvisionalOfficialRank(
    prevProfile.diverRank,
    prevProfile.bestScore,
    prevProfile.clearCount,
  );
  const safeScore = Math.floor(sanitizeNonNegativeNumber(summary.totalScore, 0));
  const safeReversals = Math.floor(
    sanitizeNonNegativeNumber(summary.reversalCount, 0),
  );
  const nextTotalReversals = Math.min(
    999_999,
    prevProfile.totalReversals + safeReversals,
  );

  const isSector01Clear =
    summary.stageId === 'chapter1_lab' && summary.outcome === 'victory';

  if (!isSector01Clear) {
    const nextProfile: ZeroFrontierDiverProfile = {
      ...prevProfile,
      totalReversals: nextTotalReversals,
    };
    return {
      nextProfile,
      progression: {
        previousRank: prevRank,
        newRank: prevRank,
        promotedToRankE: false,
        previousProvisionalRank: prevProvisionalRank,
        newProvisionalRank: prevProvisionalRank,
        rankImprovedBy: 0,
        isNewBestScore: false,
      },
    };
  }

  const promotedToRankE = prevRank === 'UNRANKED';
  const newRank: VrDiverRank = 'RANK_E';
  const nextClearCount = Math.min(999_999, prevProfile.clearCount + 1);
  const isNewBestScore = safeScore > prevProfile.bestScore;
  const nextBestScore = Math.max(prevProfile.bestScore, safeScore);
  const newProvisionalRank = computeProvisionalOfficialRank(
    newRank,
    nextBestScore,
    nextClearCount,
  );

  const rankImprovedBy =
    prevProvisionalRank !== null &&
    newProvisionalRank !== null &&
    newProvisionalRank < prevProvisionalRank
      ? prevProvisionalRank - newProvisionalRank
      : 0;

  const nextProfile: ZeroFrontierDiverProfile = {
    diverRank: newRank,
    bestScore: nextBestScore,
    clearCount: nextClearCount,
    totalReversals: nextTotalReversals,
    hasSeenSector01Intro: prevProfile.hasSeenSector01Intro,
  };

  return {
    nextProfile,
    progression: {
      previousRank: prevRank,
      newRank,
      promotedToRankE,
      previousProvisionalRank: prevProvisionalRank,
      newProvisionalRank,
      rankImprovedBy,
      isNewBestScore,
    },
  };
}

const SECTOR01_FIRST_DIVE_COMMS_LINES: readonly VrDiveCommsLine[] = [
  {
    id: 's01_first_1',
    speaker: 'aria',
    speakerTag: 'ARIA // SYSTEM',
    textJa:
      'リンク確立。セクター01・旧エネルギー研究所へ接続。統合AI『フロンティア』の侵食コードを確認しました。',
    durationSec: 3.0,
    emotion: 'normal',
  },
  {
    id: 's01_first_2',
    speaker: 'aria',
    speakerTag: 'ARIA // SYSTEM',
    textJa:
      '警備ドローンおよびウォーカーを鎮圧し、電力ロックを解除してください。',
    durationSec: 2.5,
    emotion: 'normal',
  },
  {
    id: 's01_first_3',
    speaker: 'kaccho',
    speakerTag: 'カッチョ',
    textJa:
      'ここを突破すれば公式ダイバー昇格だ！光る瞬間の『反転』と『ゼロ・ノヴァ』で決めよう！',
    durationSec: 2.5,
    emotion: 'excited',
  },
] as const;

const SECTOR01_REPEAT_DIVE_COMMS_LINES: readonly VrDiveCommsLine[] = [
  {
    id: 's01_repeat_1',
    speaker: 'aria',
    speakerTag: 'ARIA // SYSTEM',
    textJa: 'セクター01、リンク開始。ベスト記録の更新を期待しています。',
    durationSec: 1.3,
    emotion: 'normal',
  },
  {
    id: 's01_repeat_2',
    speaker: 'kaccho',
    speakerTag: 'カッチョ',
    textJa: 'よし、今日もバシッと決めていくぜ！',
    durationSec: 1.2,
    emotion: 'happy',
  },
] as const;

/**
 * セクター01模擬戦本編開始時のダイブ直後通信スクリプトを初回(8.0秒)／2回目以降(2.5秒)で選択する純粋関数。
 */
export function selectSector01DiveCommsScript(hasSeenSector01Intro: boolean): {
  readonly isFirstDiveScript: boolean;
  readonly totalDurationSec: number;
  readonly lines: readonly VrDiveCommsLine[];
} {
  const isFirstDiveScript = !hasSeenSector01Intro;
  const lines = isFirstDiveScript
    ? SECTOR01_FIRST_DIVE_COMMS_LINES
    : SECTOR01_REPEAT_DIVE_COMMS_LINES;
  let totalDurationSec = 0;
  for (let i = 0; i < lines.length; i += 1) {
    totalDurationSec += lines[i].durationSec;
  }
  return {
    isFirstDiveScript,
    totalDurationSec: Math.round(totalDurationSec * 100) / 100,
    lines,
  };
}

/**
 * ダイブ直後の非拘束・自動送りオペレーター＆カッチョ通信コントローラ（純粋ステートマシン）。
 * - 既存の戦闘コムバー（VrKacchoCombarQueue）と重ならないようアクティブ中を明示通知し、スキップで即座に解除できる。
 */
export class VrDiveCommsController {
  private active = false;
  private isFirstDiveScript = true;
  private lines: readonly VrDiveCommsLine[] = [];
  private lineIndex = 0;
  private lineRemainingSec = 0;

  start(hasSeenSector01Intro: boolean): VrDiveCommsHudSnapshot | null {
    const script = selectSector01DiveCommsScript(hasSeenSector01Intro);
    if (script.lines.length === 0) {
      this.reset();
      return null;
    }
    this.active = true;
    this.isFirstDiveScript = script.isFirstDiveScript;
    this.lines = script.lines;
    this.lineIndex = 0;
    this.lineRemainingSec = script.lines[0].durationSec;
    return this.getSnapshot();
  }

  reset(): void {
    this.active = false;
    this.lines = [];
    this.lineIndex = 0;
    this.lineRemainingSec = 0;
  }

  skip(): boolean {
    if (!this.active) return false;
    this.reset();
    return true;
  }

  isActive(): boolean {
    return this.active;
  }

  step(dtSec: number): boolean {
    if (
      !this.active ||
      typeof dtSec !== 'number' ||
      !Number.isFinite(dtSec) ||
      dtSec <= 0
    ) {
      return false;
    }

    const safeDt = Math.min(dtSec, VR_COMBAT_CONSTANTS.MAX_DT_SEC);
    this.lineRemainingSec -= safeDt;
    if (this.lineRemainingSec > FLOAT_EPS) {
      return false;
    }

    while (this.lineRemainingSec <= FLOAT_EPS && this.active) {
      const overflow = -this.lineRemainingSec;
      this.lineIndex += 1;
      if (this.lineIndex >= this.lines.length) {
        this.reset();
        return true;
      }
      this.lineRemainingSec = this.lines[this.lineIndex].durationSec - overflow;
    }
    return true;
  }

  getSnapshot(): VrDiveCommsHudSnapshot | null {
    if (!this.active || this.lineIndex < 0 || this.lineIndex >= this.lines.length) {
      return null;
    }
    const line = this.lines[this.lineIndex];
    return {
      active: true,
      isFirstDiveScript: this.isFirstDiveScript,
      lineIndex: this.lineIndex,
      totalLines: this.lines.length,
      speaker: line.speaker,
      speakerTag: line.speakerTag,
      textJa: line.textJa,
      emotion: line.emotion,
      remainingSec: Math.max(0, Math.round(this.lineRemainingSec * 100) / 100),
    };
  }
}

// =============================================================================
// PR #2.5: 実録 MP3 効果音カタログ・デバウンス／フォールバック判定・ゼロ・ノヴァ演出計算（純粋ロジック）
// =============================================================================

/**
 * VR 模擬戦用 実録 MP3 効果音カタログ（全 26 キー）。
 * - `preload: true` の 23 キー（合計約 1.40 MB <= 1.5 MB 目安）のみを VR 入室時に事前ロード。
 * - `vr_evo_chrono` / `vr_evo_bolt` / `vr_evo_heal` は該当進化取得時にオンデマンドプリロード。
 */
export const VR_REAL_SFX_CATALOG: Readonly<Record<VrRealSfxKey, VrRealSfxSpec>> = {
  vr_pulse_shot: {
    key: 'vr_pulse_shot',
    filename: 'vr_pulse_shot.mp3',
    preload: true,
    gain: 0.38,
    minIntervalSec: 0.048,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 4,
    sendWet: false,
  },
  vr_counter_shot: {
    key: 'vr_counter_shot',
    filename: 'vr_counter_shot.mp3',
    preload: true,
    gain: 0.52,
    minIntervalSec: 0.052,
    pitchMin: 0.97,
    pitchMax: 1.04,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_hit_confirm: {
    key: 'vr_hit_confirm',
    filename: 'vr_hit_confirm.mp3',
    preload: true,
    gain: 0.40,
    minIntervalSec: 0.048,
    pitchMin: 0.94,
    pitchMax: 1.06,
    maxConcurrent: 4,
    sendWet: false,
  },
  vr_cluster_boom: {
    key: 'vr_cluster_boom',
    filename: 'vr_cluster_boom.mp3',
    preload: true,
    gain: 0.68,
    minIntervalSec: 0.068,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_enemy_charge: {
    key: 'vr_enemy_charge',
    filename: 'vr_enemy_charge.mp3',
    preload: true,
    gain: 0.54,
    minIntervalSec: 0.12,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_reversal_slash: {
    key: 'vr_reversal_slash',
    filename: 'vr_reversal_slash.mp3',
    preload: true,
    gain: 0.82,
    minIntervalSec: 0.065,
    pitchMin: 0.98,
    pitchMax: 1.03,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_reversal_charge: {
    key: 'vr_reversal_charge',
    filename: 'vr_reversal_charge.mp3',
    preload: true,
    gain: 0.78,
    minIntervalSec: 0.055,
    pitchMin: 0.98,
    pitchMax: 1.05,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_reversal_gain: {
    key: 'vr_reversal_gain',
    filename: 'vr_reversal_gain.mp3',
    preload: true,
    gain: 0.82,
    minIntervalSec: 0.065,
    pitchMin: 0.98,
    pitchMax: 1.06,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_step_boost: {
    key: 'vr_step_boost',
    filename: 'vr_step_boost.mp3',
    preload: true,
    gain: 0.56,
    minIntervalSec: 0.085,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 2,
    sendWet: false,
  },
  vr_drone_fire: {
    key: 'vr_drone_fire',
    filename: 'vr_drone_fire.mp3',
    preload: true,
    gain: 0.52,
    minIntervalSec: 0.06,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 3,
    sendWet: false,
  },
  vr_cannon_fire: {
    key: 'vr_cannon_fire',
    filename: 'vr_cannon_fire.mp3',
    preload: true,
    gain: 0.72,
    minIntervalSec: 0.07,
    pitchMin: 0.94,
    pitchMax: 1.04,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_impact_boom: {
    key: 'vr_impact_boom',
    filename: 'vr_impact_boom.mp3',
    preload: true,
    gain: 0.76,
    minIntervalSec: 0.055,
    pitchMin: 0.94,
    pitchMax: 1.05,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_mech_step_1: {
    key: 'vr_mech_step_1',
    filename: 'vr_mech_step_1.mp3',
    preload: true,
    gain: 0.48,
    minIntervalSec: 0.14,
    pitchMin: 0.94,
    pitchMax: 1.06,
    maxConcurrent: 2,
    sendWet: false,
  },
  vr_mech_step_2: {
    key: 'vr_mech_step_2',
    filename: 'vr_mech_step_2.mp3',
    preload: true,
    gain: 0.48,
    minIntervalSec: 0.14,
    pitchMin: 0.94,
    pitchMax: 1.06,
    maxConcurrent: 2,
    sendWet: false,
  },
  vr_mech_step_3: {
    key: 'vr_mech_step_3',
    filename: 'vr_mech_step_3.mp3',
    preload: true,
    gain: 0.48,
    minIntervalSec: 0.14,
    pitchMin: 0.94,
    pitchMax: 1.06,
    maxConcurrent: 2,
    sendWet: false,
  },
  vr_defeat_drone: {
    key: 'vr_defeat_drone',
    filename: 'vr_defeat_drone.mp3',
    preload: true,
    gain: 0.78,
    minIntervalSec: 0.06,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_defeat_walker: {
    key: 'vr_defeat_walker',
    filename: 'vr_defeat_walker.mp3',
    preload: true,
    gain: 0.90,
    minIntervalSec: 0.08,
    pitchMin: 0.96,
    pitchMax: 1.03,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_mech_collapse: {
    key: 'vr_mech_collapse',
    filename: 'vr_mech_collapse.mp3',
    preload: true,
    gain: 0.86,
    minIntervalSec: 0.08,
    pitchMin: 0.96,
    pitchMax: 1.03,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_nova_release: {
    key: 'vr_nova_release',
    filename: 'vr_nova_release.mp3',
    preload: true,
    gain: 0.92,
    minIntervalSec: 0.25,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_nova_blast: {
    key: 'vr_nova_blast',
    filename: 'vr_nova_blast.mp3',
    preload: true,
    gain: 0.94,
    minIntervalSec: 0.25,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_nova_hit: {
    key: 'vr_nova_hit',
    filename: 'vr_nova_hit.mp3',
    preload: true,
    gain: 0.86,
    minIntervalSec: 0.07,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_player_hit: {
    key: 'vr_player_hit',
    filename: 'vr_player_hit.mp3',
    preload: true,
    gain: 0.76,
    minIntervalSec: 0.11,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: false,
  },
  vr_evo_pick: {
    key: 'vr_evo_pick',
    filename: 'vr_evo_pick.mp3',
    preload: true,
    gain: 0.76,
    minIntervalSec: 0.12,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_evo_chrono: {
    key: 'vr_evo_chrono',
    filename: 'vr_evo_chrono.mp3',
    preload: false,
    gain: 0.78,
    minIntervalSec: 0.15,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_evo_bolt: {
    key: 'vr_evo_bolt',
    filename: 'vr_evo_bolt.mp3',
    preload: false,
    gain: 0.62,
    minIntervalSec: 0.12,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_evo_heal: {
    key: 'vr_evo_heal',
    filename: 'vr_evo_heal.mp3',
    preload: false,
    gain: 0.66,
    minIntervalSec: 0.15,
    pitchMin: 0.98,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
};

export const VR_PRELOAD_SFX_KEYS: readonly VrRealSfxKey[] = (
  Object.keys(VR_REAL_SFX_CATALOG) as VrRealSfxKey[]
).filter((key) => VR_REAL_SFX_CATALOG[key].preload);

/**
 * `import.meta.env.BASE_URL` 準拠の安全な VR 音声 URL を構築する純粋関数。
 */
export function buildVrSfxUrl(baseUrl: string, key: VrRealSfxKey): string {
  const trimmed = typeof baseUrl === 'string' && baseUrl.length > 0 ? baseUrl : './';
  const normalizedBase = trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  const spec = VR_REAL_SFX_CATALOG[key];
  return `${normalizedBase}assets/audio/vr/${spec.filename}`;
}

export interface VrRealSfxPlaybackPlan {
  readonly mode: 'real' | 'fallback_synth' | 'debounced';
  readonly reason: 'ok' | 'min_interval' | 'max_concurrent' | 'buffer_not_ready';
  readonly spec: VrRealSfxSpec;
}

/**
 * 実録 MP3 再生時のデバウンス・同時発音上限・シンセフォールバック判定（純粋関数）。
 */
export function evaluateRealSfxPlaybackPlan(params: {
  readonly key: VrRealSfxKey;
  readonly nowSec: number;
  readonly lastPlayedAtSec: number;
  readonly activeCountForKey: number;
  readonly hasDecodedBuffer: boolean;
}): VrRealSfxPlaybackPlan {
  const spec = VR_REAL_SFX_CATALOG[params.key];
  const elapsed = params.nowSec - params.lastPlayedAtSec;
  if (Number.isFinite(elapsed) && elapsed < spec.minIntervalSec - FLOAT_EPS) {
    return { mode: 'debounced', reason: 'min_interval', spec };
  }
  if (!params.hasDecodedBuffer) {
    return { mode: 'fallback_synth', reason: 'buffer_not_ready', spec };
  }
  if (params.activeCountForKey >= spec.maxConcurrent) {
    return { mode: 'debounced', reason: 'max_concurrent', spec };
  }
  return { mode: 'real', reason: 'ok', spec };
}

export interface ZeroNovaFxState {
  readonly cutinActive: boolean;
  readonly cutinRemainingSec: number;
  readonly cutinProgress01: number;
  readonly fovOffsetDeg: number;
  readonly shakeActive: boolean;
}

/**
 * 『ゼロ・ノヴァ』発動からの経過時間（秒）に基づき、
 * HUD カットイン残時間・カメラ FOV 衝撃パルス（最大 +7.5°）・シェイク活性を算出する純粋関数。
 */
export function computeZeroNovaFxState(
  elapsedSec: number,
  lowStimulus = false,
): ZeroNovaFxState {
  const cutinDur = VR_COMBAT_CONSTANTS.ZERO_NOVA_CUTIN_DURATION_SEC;
  const fovDur = VR_COMBAT_CONSTANTS.ZERO_NOVA_FOV_PULSE_DURATION_SEC;
  const shakeDur = VR_COMBAT_CONSTANTS.ZERO_NOVA_SHAKE_DURATION_SEC;

  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return {
      cutinActive: false,
      cutinRemainingSec: 0,
      cutinProgress01: 0,
      fovOffsetDeg: 0,
      shakeActive: false,
    };
  }

  const cutinActive = elapsedSec < cutinDur - FLOAT_EPS;
  const cutinRemainingSec = cutinActive ? Math.max(0, cutinDur - elapsedSec) : 0;
  const cutinProgress01 = Math.max(0, Math.min(1, elapsedSec / cutinDur));

  const maxFovDeg = lowStimulus
    ? VR_COMBAT_CONSTANTS.ZERO_NOVA_FOV_PULSE_MAX_DEG * 0.4
    : VR_COMBAT_CONSTANTS.ZERO_NOVA_FOV_PULSE_MAX_DEG;

  let fovOffsetDeg = 0;
  if (elapsedSec < fovDur - FLOAT_EPS) {
    const attackSec = 0.055;
    if (elapsedSec <= attackSec) {
      const u = elapsedSec / attackSec;
      const easeOut = 1 - (1 - u) * (1 - u);
      fovOffsetDeg = maxFovDeg * easeOut;
    } else {
      const u = (elapsedSec - attackSec) / Math.max(0.01, fovDur - attackSec);
      const inv = Math.max(0, Math.min(1, 1 - u));
      fovOffsetDeg = maxFovDeg * inv * inv * inv;
    }
  }

  const shakeActive = !lowStimulus && elapsedSec < shakeDur - FLOAT_EPS;

  return {
    cutinActive,
    cutinRemainingSec,
    cutinProgress01,
    fovOffsetDeg,
    shakeActive,
  };
}

/**
 * ゼロ・ノヴァ発動中心から敵を押し出す水平ノックバックベクトルを算出する純粋関数。
 */
export function computeZeroNovaKnockbackOffset(
  originX: number,
  originZ: number,
  enemyX: number,
  enemyZ: number,
  pushDistanceM: number,
): { readonly dx: number; readonly dz: number } {
  const safePush = sanitizeNonNegativeNumber(pushDistanceM, 0);
  if (safePush <= FLOAT_EPS) {
    return { dx: 0, dz: 0 };
  }
  const vx = enemyX - originX;
  const vz = enemyZ - originZ;
  const len = Math.hypot(vx, vz);
  if (!Number.isFinite(len) || len <= 1e-4) {
    return { dx: 0, dz: safePush };
  }
  return {
    dx: (vx / len) * safePush,
    dz: (vz / len) * safePush,
  };
}



