/**
 * PHASE 7-ZF2: ZERO FRONTIER 戦闘中核ロジックエンジン（純粋 TypeScript モジュール）。
 * - Three.js・React・DOM への依存ゼロ（`./vrTypes.ts` と `./vrCombatTypes.ts` のみ参照）。
 * - `node --experimental-strip-types` で直接ロード・単体テスト可能。
 * - 30FPS / 60FPS のフレーム境界差に左右されない任務時刻（missionTimeSec）ベースの決定論評価を行う。
 */

import {
  VR_OFFICIAL_TOP_RANKERS,
  VR_STAGE_CATALOG,
  VR_STAGE_CONFIG,
  VR_ZCARD_CATALOG,
  VR_ZCARD_MAX_PENDING_DROPS,
  createDefaultZeroFrontierDiverProfile,
  createDefaultZeroFrontierEconomy,
  type VrAccessMode,
  type VrActionCheckResult,
  type VrCombatRewardGrant,
  type VrDiverProgressionSummary,
  type VrDiverRank,
  type VrGlobalDiverPopulationInfo,
  type VrPendingCardDrop,
  type VrRankingBoardRow,
  type VrScenePhase,
  type VrSpecialMoveId,
  type VrStageId,
  type VrSuitBackPartId,
  type VrSuitColorId,
  type VrSuitCustomSaveData,
  type VrSuitCustomSelection,
  type VrSuitHeadPartId,
  type VrSuitItemId,
  type VrSuitPartId,
  type VrSuitPartSlot,
  type VrSuitShoulderPartId,
  type VrSuitTier,
  type VrTargetKind,
  type VrWorldRankStats,
  type VrZCardDef,
  type VrZCardId,
  type VrZCardRarity,
  type ZeroFrontierDiverProfile,
  type ZeroFrontierEconomyState,
} from './vrTypes.ts';
import {
  VR_BOOST_PAD_CONSTANTS,
  VR_BOSS_ATLAS_CONSTANTS,
  VR_COMBAT_CONSTANTS,
  VR_DAMAGE_FEEDBACK_CONSTANTS,
  VR_DATA_RELAY_CONSTANTS,
  VR_DESTRUCTIBLE_CONSTANTS,
  VR_DIVE_TRANSITION_CONSTANTS,
  VR_EVOLUTION_CATALOG,
  VR_KACCHO_ADVICE_CONSTANTS,
  VR_SECTOR02_BLAZE_CONSTANTS,
  VR_SPECIAL_MOVE_CONSTANTS,
  VR_SUIT_COLOR_CATALOG,
  VR_SUIT_PART_CATALOG,
  VR_SUIT_TIER_META,
  VR_TUTORIAL_CONSTANTS,
  VR_VS_CARD_CONSTANTS,
  type VrActiveTelegraphState,
  type VrArenaEnvironmentId,
  type VrAtlasBusterSequenceEval,
  type VrBlazePaceHudSnapshot,
  type VrBlazePaceStatus,
  type VrBoostBuffState,
  type VrBoostPadRuntimeState,
  type VrBoostPadSpec,
  type VrBossAttackKind,
  type VrBossPhase,
  type VrBossProfileConfig,
  type VrBossVariantId,
  type VrCameraWallAvoidanceResult,
  type VrCombatActionCheckInput,
  type VrCombatActionKind,
  type VrCombatLogicEvent,
  type VrCombatLogicState,
  type VrCombatOutcome,
  type VrCombatRank,
  type VrCombatResultSummary,
  type VrCombatStageRuleConfig,
  type VrCoverMonolithSpec,
  type VrDataRelayHudSnapshot,
  type VrDataRelaySpec,
  type VrDataRelayState,
  type VrDefeatReasonKind,
  type VrDestructibleRuntimeState,
  type VrDestructibleSpec,
  type VrDiveCommsHudSnapshot,
  type VrDiveCommsLine,
  type VrDiveTransitionPhase,
  type VrDodgeAttemptResult,
  type VrEnemyKind,
  type VrEvolutionDef,
  type VrEvolutionId,
  type VrKacchoActiveAdviceState,
  type VrKacchoAdviceEntry,
  type VrKacchoAdvicePriority,
  type VrKacchoCombarCategory,
  type VrKacchoCombarEntry,
  type VrKacchoCombarTrigger,
  type VrPlasmaBladeSequenceEval,
  type VrPlayerDamageFeedbackState,
  type VrPulseAttemptResult,
  type VrRealSfxKey,
  type VrRealSfxSpec,
  type VrReversalGrade,
  type VrScoreCalcInput,
  type VrSegmentMonolithHit,
  type VrStageArenaDefinition,
  type VrStoryMissionDef,
  type VrStoryMissionId,
  type VrSuitColorDef,
  type VrSuitEquipResult,
  type VrSuitItemUnlockStatus,
  type VrSuitPartDef,
  type VrSuitPurchaseBlockReason,
  type VrSuitPurchaseResult,
  type VrSuitUnlockSource,
  type VrTelegraphStrength,
  type VrTelegraphWaveSpec,
  type VrTerminalAttemptResult,
  type VrTutorialCompletionReason,
  type VrTutorialHudSnapshot,
  type VrTutorialStepId,
  type VrVsCardHudSnapshot,
  type VrVsCardSpec,
  type VrZCardCombatModifiers,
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
  'chapter1_boss_atlas',
  'sector02_cyber_takeshiba',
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
    case 'sniper_drone_02':
    case 'sentinel_02':
    case 'boss_atlas_01':
      return 'vr_drone';
  }
}

function mapWaveToDefeatReason(wave: VrTelegraphWaveSpec): VrDefeatReasonKind {
  switch (wave.sourceKind) {
    case 'sec_drone_01':
      return 'drone_line_pulse';
    case 'sniper_drone_02':
      return 'sniper_drone_shot';
    case 'sentinel_02':
      return 'sentinel_shockwave';
    case 'hologram_target':
      return 'practice_wave';
    case 'boss_atlas_01':
      if (wave.shape === 'cone') return 'atlas_laser';
      if (wave.shape === 'ring' && wave.strength === 'heavy') return 'atlas_slam';
      return 'atlas_missile';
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
 * - `disabled` は全拒否、`family` は練習室の非機械ターゲットのみ許可、`action` は全ステージ全VRターゲット許可。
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
    if (
      input.stageId === 'chapter1_lab' ||
      input.stageId === 'chapter1_boss_atlas' ||
      input.stageId === 'sector02_cyber_takeshiba' ||
      targetKey === 'vr_drone'
    ) {
      return { allowed: false, reason: 'mode_restricted' };
    }
    return { allowed: true, reason: 'ok' };
  }

  return { allowed: true, reason: 'ok' };
}

/**
 * プレイヤー位置 `(px, pz)` と当たり半径 `playerRadiusM` が予告波（`ring` / `line` / `cone`）の危険範囲内にあるか判定する。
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

  if (wave.shape === 'cone') {
    // 扇状スイープ（originX/Z を起点、dirX/Z を扇の中心方向、lengthM を射程、radiusM を半角 rad として評価）
    const safeRange = sanitizeNonNegativeNumber(wave.lengthM, 0);
    const halfAngleRad = Math.max(0.05, Math.min(Math.PI, safeWaveR));
    const vx = px - wave.originX;
    const vz = pz - wave.originZ;
    const dist = Math.hypot(vx, vz);
    if (dist > safeRange + safePlayerR + FLOAT_EPS) {
      return false;
    }
    if (dist <= safePlayerR + 0.85) {
      return true;
    }
    const dirLen = Math.hypot(
      Number.isFinite(wave.dirX) ? wave.dirX : 0,
      Number.isFinite(wave.dirZ) ? wave.dirZ : 0,
    );
    if (dirLen <= FLOAT_EPS) {
      return dist <= safeRange + safePlayerR + FLOAT_EPS;
    }
    const nx = wave.dirX / dirLen;
    const nz = wave.dirZ / dirLen;
    const dot = (vx * nx + vz * nz) / dist;
    const clampedDot = Math.max(-1, Math.min(1, dot));
    const angleDiff = Math.acos(clampedDot);
    const angularPad = Math.asin(Math.min(1, safePlayerR / dist));
    return angleDiff <= halfAngleRad + angularPad + FLOAT_EPS;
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
  const destructionBonus = Math.floor(
    sanitizeNonNegativeNumber(input.destructionBonusScore ?? 0, 0),
  );

  if (input.outcome !== 'victory') {
    const partialScore = Math.max(
      0,
      Math.round(
        defeatScore + reversalScore + perfectBonus + novaBonus + destructionBonus,
      ),
    );
    return {
      totalScore: partialScore,
      rank: 'D',
    };
  }

  const isBoss = input.stageId === 'chapter1_boss_atlas';
  const isSector02 = input.stageId === 'sector02_cyber_takeshiba';
  const isLab = input.stageId === 'chapter1_lab';
  const clearBase = isBoss ? 3200 : isSector02 ? 1800 : isLab ? 1200 : 800;
  const targetParSec = isBoss ? 150 : isSector02 ? 180 : isLab ? 120 : 60;
  const maxTimeBonus = isBoss ? 2400 : isSector02 ? 1800 : isLab ? 1500 : 1200;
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
        destructionBonus +
        durabilityBonus,
    ),
  );

  // クリア時は S / A / B / C の 4 段階評価
  let rank: VrCombatRank;
  if (isBoss) {
    if (totalScore >= 6400) {
      rank = 'S';
    } else if (totalScore >= 5200) {
      rank = 'A';
    } else if (totalScore >= 4000) {
      rank = 'B';
    } else {
      rank = 'C';
    }
  } else if (isSector02) {
    if (totalScore >= 5400) {
      rank = 'S';
    } else if (totalScore >= 4300) {
      rank = 'A';
    } else if (totalScore >= 3200) {
      rank = 'B';
    } else {
      rank = 'C';
    }
  } else if (isLab) {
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
    case 'sniper_drone_shot':
      return {
        titleJa: '狙撃ドローンの 長射程スナイプ弾に あたった！',
        bodyJa:
          '赤い狙撃レーザーが伸びたら、遮蔽モノリス（柱）の裏に隠れると無傷でブロックできるよ！レーザーが金・シアンに光る直前でステップ回避すると『反転』で 3.5秒間ロングスタン＋大チャンスになるよ！',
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
    case 'atlas_laser':
      return {
        titleJa: 'ATLAS-01 の 熱線スイープに あたった！',
        bodyJa:
          '床の赤い扇ゾーンが金・シアンに光る瞬間に「かいひ」すると『反転』で熱線をすり抜けつつ装甲ゲージへ特大ダメージ！ブレイクさせて一気に叩き込もう！',
      };
    case 'atlas_slam':
      return {
        titleJa: 'ATLAS-01 の 四脚プレス衝撃波に あたった！',
        bodyJa:
          'ボス周囲の大きな赤リングが光る瞬間にジャスト回避すると、エネルギー大量回収＆装甲ゲージ大削り！ピンチ時は中央の制御端末でシールド回復も使えるよ！',
      };
    case 'atlas_missile':
      return {
        titleJa: 'ATLAS-01 の ミサイル斉射に あたった！',
        bodyJa:
          '足元へ時間差で展開される赤い着弾ロックリングは連続『反転』の大チャンス！光る瞬間にステップ回避して装甲ゲージを削り切ろう！',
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
  private destructionBonusScore = 0;
  private lastHitReason: VrDefeatReasonKind = 'unknown';
  private bestScoreSoFar = 0;
  private tutorialPracticeWindowActive = false;
  private pulseIntervalScale = 1.0;
  private reversalWindowBonusSec = 0;
  private damageTakenScale = 1.0;
  private dodgeCooldownScale = 1.0;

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
    if (
      params.accessMode === 'family' &&
      (params.stageId === 'chapter1_lab' ||
        params.stageId === 'chapter1_boss_atlas' ||
        params.stageId === 'sector02_cyber_takeshiba')
    ) {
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
    this.destructionBonusScore = 0;
    this.lastHitReason = 'unknown';
    this.bestScoreSoFar =
      typeof params.bestScoreSoFar === 'number' &&
      Number.isFinite(params.bestScoreSoFar) &&
      params.bestScoreSoFar > 0
        ? Math.floor(params.bestScoreSoFar)
        : 0;
    this.tutorialPracticeWindowActive = false;
    this.pulseIntervalScale = 1.0;
    this.reversalWindowBonusSec = 0;
    this.damageTakenScale = 1.0;
    this.dodgeCooldownScale = 1.0;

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
    this.destructionBonusScore = 0;
    this.lastHitReason = 'unknown';
    this.bestScoreSoFar = 0;
    this.tutorialPracticeWindowActive = false;
    this.pulseIntervalScale = 1.0;
    this.reversalWindowBonusSec = 0;
    this.damageTakenScale = 1.0;
    this.dodgeCooldownScale = 1.0;

    this.waves.length = 0;
    this.absorbedAttackIds.clear();
    this.pendingEvents.length = 0;
  }

  setDodgeCooldownScale(scale: number): void {
    this.dodgeCooldownScale =
      typeof scale === 'number' && Number.isFinite(scale) && scale > 0.25
        ? Math.min(2.0, scale)
        : 1.0;
  }

  getDodgeCooldownScale(): number {
    return this.dodgeCooldownScale;
  }

  setZCardModifiers(
    modifiers: Pick<
      VrZCardCombatModifiers,
      'pulseIntervalScale' | 'reversalWindowBonusSec' | 'damageTakenScale'
    >,
  ): void {
    this.pulseIntervalScale =
      Number.isFinite(modifiers.pulseIntervalScale) &&
      modifiers.pulseIntervalScale > 0.2
        ? modifiers.pulseIntervalScale
        : 1.0;
    this.reversalWindowBonusSec =
      Number.isFinite(modifiers.reversalWindowBonusSec) &&
      modifiers.reversalWindowBonusSec >= 0
        ? Math.min(0.25, modifiers.reversalWindowBonusSec)
        : 0;
    this.damageTakenScale =
      Number.isFinite(modifiers.damageTakenScale) &&
      modifiers.damageTakenScale > 0.1
        ? Math.min(1.5, modifiers.damageTakenScale)
        : 1.0;
  }

  setPhaseAndMode(phase: VrScenePhase, accessMode: VrAccessMode): void {
    this.phase = phase;
    this.accessMode = accessMode;

    const restrictedNow =
      accessMode === 'disabled' ||
      !VALID_ACCESS_MODES.has(String(accessMode)) ||
      (accessMode === 'family' &&
        (this.stageId === 'chapter1_lab' ||
          this.stageId === 'chapter1_boss_atlas' ||
          this.stageId === 'sector02_cyber_takeshiba'));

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
   * 建造物・外壁パネル破壊ボーナス（スコア加算＋エネルギー +6）を安全に付与する。
   */
  grantDestructionReward(
    scoreGain: number,
    energyGain: number,
  ): {
    scoreAdded: number;
    totalDestructionBonusScore: number;
    energyGained: number;
    energyAfter: number;
    novaBecameReady: boolean;
  } {
    if (this.phase !== 'stage' || this.outcome !== 'playing') {
      return {
        scoreAdded: 0,
        totalDestructionBonusScore: this.destructionBonusScore,
        energyGained: 0,
        energyAfter: this.energy,
        novaBecameReady: false,
      };
    }
    const safeScore = Math.max(
      0,
      Math.floor(sanitizeNonNegativeNumber(scoreGain, 0)),
    );
    this.destructionBonusScore += safeScore;
    const energyRes = this.grantBonusEnergy(energyGain);
    return {
      scoreAdded: safeScore,
      totalDestructionBonusScore: this.destructionBonusScore,
      energyGained: energyRes.energyGained,
      energyAfter: energyRes.energyAfter,
      novaBecameReady: energyRes.novaBecameReady,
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
    const base =
      this.stageId === 'practice_abstract' || this.tutorialPracticeWindowActive
        ? this.config.reversalWindowPracticeSec
        : this.config.reversalWindowStandardSec;
    return base + this.reversalWindowBonusSec;
  }

  getReversalPerfectWindowSec(): number {
    const perfect =
      (this.config.reversalWindowPerfectSec ??
        VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PERFECT_SEC) +
      this.reversalWindowBonusSec;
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

  /**
   * 狙撃ドローンの照準追尾・遮蔽モノリス遮断に連動して、進行中ライン予告波の向き・射程長をインプレース更新する（GC ゼロ）。
   */
  updateActiveTelegraphLine(
    attackId: string,
    originX: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    lengthM: number,
  ): boolean {
    if (!attackId) return false;
    const safeOx = Number.isFinite(originX) ? originX : 0;
    const safeOz = Number.isFinite(originZ) ? originZ : 0;
    const safeDx = Number.isFinite(dirX) ? dirX : 0;
    const safeDz = Number.isFinite(dirZ) ? dirZ : 1;
    const safeLen = Math.max(0, sanitizeNonNegativeNumber(lengthM, 0));
    let updated = false;
    for (let i = 0; i < this.waves.length; i += 1) {
      const wave = this.waves[i];
      if (wave.attackId !== attackId || wave.resolved || wave.absorbed) {
        continue;
      }
      this.waves[i] = {
        ...wave,
        originX: safeOx,
        originZ: safeOz,
        dirX: safeDx,
        dirZ: safeDz,
        lengthM: safeLen,
      };
      updated = true;
    }
    return updated;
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
      this.missionTimeSec +
      this.config.dodgeCooldownSec * this.dodgeCooldownScale;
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
      this.missionTimeSec +
      VR_COMBAT_CONSTANTS.PULSE_FIRE_INTERVAL_SEC * this.pulseIntervalScale;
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

      const rawDamage = sanitizeNonNegativeNumber(wave.damage, 0);
      const damage =
        rawDamage > 0
          ? Math.max(1, Math.round(rawDamage * this.damageTakenScale))
          : 0;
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

    const rawDamage = sanitizeNonNegativeNumber(params.damage, 0);
    const damage =
      rawDamage > 0
        ? Math.max(1, Math.round(rawDamage * this.damageTakenScale))
        : 0;
    this.shield = Math.max(0, this.shield - damage);
    this.damageTaken += damage;
    this.lastHitReason =
      params.sourceKind === 'boss_atlas_01'
        ? 'atlas_missile'
        : params.sourceKind === 'sentinel_02'
          ? 'sentinel_shockwave'
          : params.sourceKind === 'sniper_drone_02'
            ? 'sniper_drone_shot'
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
      destructionBonusScore: this.destructionBonusScore,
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
 * コア・サイフォン（1.25倍）および電脳竹芝ブーストパッド（1.55倍）の移動速度倍率を安全に合成・上限クランプする純粋関数。
 */
export function computePlayerSpeedMultiplier(
  coreSiphonSpeedRemainingSec: number,
  boostPadSpeedRemainingSec = 0,
): number {
  let mult = 1.0;
  if (
    typeof coreSiphonSpeedRemainingSec === 'number' &&
    Number.isFinite(coreSiphonSpeedRemainingSec) &&
    coreSiphonSpeedRemainingSec > FLOAT_EPS
  ) {
    mult *= VR_COMBAT_CONSTANTS.EVO_CORE_SIPHON_SPEED_MULT;
  }
  if (
    typeof boostPadSpeedRemainingSec === 'number' &&
    Number.isFinite(boostPadSpeedRemainingSec) &&
    boostPadSpeedRemainingSec > FLOAT_EPS
  ) {
    mult *= VR_BOOST_PAD_CONSTANTS.SPEED_MULT;
  }
  return Math.min(VR_BOOST_PAD_CONSTANTS.MAX_COMBINED_SPEED_MULT, mult);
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

const VALID_VR_DIVER_RANKS: ReadonlySet<VrDiverRank> = new Set([
  'UNRANKED',
  'RANK_E',
  'RANK_D',
  'RANK_C',
  'RANK_B',
  'RANK_A',
  'RANK_S',
]);

export function formatDiverRankBadgeJa(diverRank: VrDiverRank): string {
  switch (diverRank) {
    case 'RANK_E':
      return 'RANK E（公式ルーキー）';
    case 'RANK_D':
      return 'RANK D（アデプト）';
    case 'RANK_C':
      return 'RANK C（ベテラン）';
    case 'RANK_B':
      return 'RANK B（熟練ダイバー）';
    case 'RANK_A':
      return 'RANK A（エリートダイバー）';
    case 'RANK_S':
      return 'RANK S（レジェンドダイバー）';
    default:
      return 'UNRANKED（未認定）';
  }
}

function formatDiverRankShortLabel(diverRank: VrDiverRank): string {
  return diverRank === 'UNRANKED' ? 'UNRANKED' : diverRank.replace('_', ' ');
}

const RANK_D_OR_HIGHER: ReadonlySet<VrDiverRank> = new Set<VrDiverRank>([
  'RANK_D',
  'RANK_C',
  'RANK_B',
  'RANK_A',
  'RANK_S',
]);

const RANK_C_OR_HIGHER: ReadonlySet<VrDiverRank> = new Set<VrDiverRank>([
  'RANK_C',
  'RANK_B',
  'RANK_A',
  'RANK_S',
]);

/**
 * プレイヤーの現在ダイバーランクに応じた受付アンドロイド『アリア』公式導入セリフ＆カッチョのひとことを返す純粋関数。
 */
export function buildAriaReceptionDialogue(
  diverRank: VrDiverRank,
): VrAriaReceptionDialogue {
  if (RANK_C_OR_HIGHER.has(diverRank)) {
    return {
      diverRank,
      ariaNameJa: 'アリア',
      ariaTag: 'ARIA // OFFICIAL CONCIERGE',
      ariaLineJa:
        'おかえりなさい、ベテランダイバー。電脳竹芝セクター02制圧を確認済み。Z-カード装備枠【3枠】解放中です。さらなる記録更新に挑戦可能です。',
      ariaProximityJa:
        'おかえりなさい、RANK C ベテランダイバー。カード装備枠3枠解放＆#2 BLAZE記録挑戦が可能です。',
      kacchoLineJa:
        'セクター02制圧だぜ！3枠フル装備で #2 BLAZE の記録もぶち抜こう！',
      rankBadgeJa: formatDiverRankBadgeJa(diverRank),
    };
  }
  if (RANK_D_OR_HIGHER.has(diverRank)) {
    return {
      diverRank,
      ariaNameJa: 'アリア',
      ariaTag: 'ARIA // OFFICIAL CONCIERGE',
      ariaLineJa:
        'おかえりなさい、アデプトダイバー。ATLAS-01 鎮圧を確認済み。公開リーグ戦『SECTOR-02：電脳竹芝ベイサイド』が解放されています。突破で RANK C 昇格＆カード枠3解放です。',
      ariaProximityJa:
        'おかえりなさい、RANK D アデプトダイバー。公開リーグ戦 SECTOR-02 本戦が挑戦可能です。',
      kacchoLineJa:
        '次は公開リーグ戦 SECTOR-02 だ！#2 BLAZE の記録 03:00 に挑もうぜ！',
      rankBadgeJa: formatDiverRankBadgeJa(diverRank),
    };
  }
  if (diverRank !== 'UNRANKED') {
    return {
      diverRank,
      ariaNameJa: 'アリア',
      ariaTag: 'ARIA // OFFICIAL CONCIERGE',
      ariaLineJa:
        'おかえりなさい、公式ダイバー。最深部ボス『ATLAS-01』鎮圧戦が解放されています。Z-カード発行およびショップ利用も可能です。',
      ariaProximityJa:
        'おかえりなさい、公式ダイバー。最深部『ATLAS-01』鎮圧戦とカード端末が利用可能です。',
      kacchoLineJa: '次は最深部の重装甲機 ATLAS-01 と S ランク狙っていこうぜ！',
      rankBadgeJa: formatDiverRankBadgeJa(diverRank),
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
 * ダイバープロフィール（diverRank / bestScore / clearCount / totalReversals / fastestAtlasSec / fastestSector02Sec 等）を
 * 旧セーブ・null・破損入力から安全に復元・正規化する純粋関数。
 */
export function sanitizeZeroFrontierDiverProfile(
  raw: unknown,
): ZeroFrontierDiverProfile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultZeroFrontierDiverProfile();
  }
  const obj = raw as Record<string, unknown>;
  const diverRank: VrDiverRank =
    typeof obj.diverRank === 'string' &&
    VALID_VR_DIVER_RANKS.has(obj.diverRank as VrDiverRank)
      ? (obj.diverRank as VrDiverRank)
      : 'UNRANKED';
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
  const fastestAtlasSec =
    typeof obj.fastestAtlasSec === 'number' &&
    Number.isFinite(obj.fastestAtlasSec) &&
    obj.fastestAtlasSec > 0
      ? Math.min(86_400, Math.round(obj.fastestAtlasSec * 100) / 100)
      : null;
  const atlasClearCount = Math.min(
    999_999,
    Math.floor(sanitizeNonNegativeNumber(Number(obj.atlasClearCount), 0)),
  );
  const hasSeenBossAtlasIntro = obj.hasSeenBossAtlasIntro === true;
  const fastestSector02Sec =
    typeof obj.fastestSector02Sec === 'number' &&
    Number.isFinite(obj.fastestSector02Sec) &&
    obj.fastestSector02Sec > 0
      ? Math.min(86_400, Math.round(obj.fastestSector02Sec * 100) / 100)
      : null;
  const sector02ClearCount = Math.min(
    999_999,
    Math.floor(sanitizeNonNegativeNumber(Number(obj.sector02ClearCount), 0)),
  );
  const hasSeenSector02Intro = obj.hasSeenSector02Intro === true;
  const beatBlazeRecord = obj.beatBlazeRecord === true;
  const lastWorldRank =
    typeof obj.lastWorldRank === 'number' &&
    Number.isFinite(obj.lastWorldRank) &&
    Number.isInteger(obj.lastWorldRank) &&
    obj.lastWorldRank >= 1 &&
    obj.lastWorldRank <= 99_999_999
      ? obj.lastWorldRank
      : null;

  return {
    diverRank,
    bestScore: typeof obj.bestScore === 'number' ? bestScore : 0,
    clearCount: typeof obj.clearCount === 'number' ? clearCount : 0,
    totalReversals: typeof obj.totalReversals === 'number' ? totalReversals : 0,
    hasSeenSector01Intro,
    fastestAtlasSec,
    atlasClearCount: typeof obj.atlasClearCount === 'number' ? atlasClearCount : 0,
    hasSeenBossAtlasIntro,
    fastestSector02Sec,
    sector02ClearCount:
      typeof obj.sector02ClearCount === 'number' ? sector02ClearCount : 0,
    hasSeenSector02Intro,
    beatBlazeRecord,
    lastWorldRank,
  };
}

const GLOBAL_POPULATION_BASE_BY_RANK: Readonly<Record<VrDiverRank, number>> = {
  UNRANKED: 12_420_000,
  RANK_E: 14_850_000,
  RANK_D: 18_640_000,
  RANK_C: 23_480_000,
  RANK_B: 28_200_000,
  RANK_A: 31_800_000,
  RANK_S: 35_400_000,
};

const DAILY_NEW_DIVERS_BASE_BY_RANK: Readonly<Record<VrDiverRank, number>> = {
  UNRANKED: 11_400,
  RANK_E: 13_200,
  RANK_D: 14_820,
  RANK_C: 19_650,
  RANK_B: 26_400,
  RANK_A: 34_800,
  RANK_S: 46_200,
};

/**
 * 世界 1,000 万人超＆進行に応じて増加し続ける登録ダイバー総数と日次増加数を算出する純粋関数。
 */
export function computeGlobalDiverPopulation(
  profile: Pick<
    ZeroFrontierDiverProfile,
    | 'diverRank'
    | 'bestScore'
    | 'clearCount'
    | 'totalReversals'
    | 'atlasClearCount'
    | 'sector02ClearCount'
  >,
  totalDives = 0,
): VrGlobalDiverPopulationInfo {
  const base =
    GLOBAL_POPULATION_BASE_BY_RANK[profile.diverRank] ??
    GLOBAL_POPULATION_BASE_BY_RANK.UNRANKED;
  const safeClears = Math.floor(sanitizeNonNegativeNumber(profile.clearCount, 0));
  const safeDives = Math.floor(sanitizeNonNegativeNumber(totalDives, 0));
  const safeScore = Math.floor(sanitizeNonNegativeNumber(profile.bestScore, 0));
  const safeAtlas = Math.floor(
    sanitizeNonNegativeNumber(profile.atlasClearCount, 0),
  );
  const safeS02 = Math.floor(
    sanitizeNonNegativeNumber(profile.sector02ClearCount, 0),
  );
  const safeRev = Math.floor(
    sanitizeNonNegativeNumber(profile.totalReversals, 0),
  );

  const growth =
    safeClears * 18_420 +
    safeDives * 6_350 +
    safeAtlas * 24_800 +
    safeS02 * 38_500 +
    safeRev * 410 +
    Math.min(250_000, Math.floor(safeScore * 2.4));

  const totalDivers = base + growth;
  const dailyBase =
    DAILY_NEW_DIVERS_BASE_BY_RANK[profile.diverRank] ??
    DAILY_NEW_DIVERS_BASE_BY_RANK.UNRANKED;
  const dailyNewDivers =
    dailyBase +
    Math.min(
      1_800,
      safeClears * 120 + safeDives * 45 + Math.floor(safeScore / 150),
    );
  const formattedHeaderJa = `WORLD DIVERS: ${totalDivers.toLocaleString('en-US')} ▲ +${dailyNewDivers.toLocaleString('en-US')} TODAY`;

  return {
    totalDivers,
    dailyNewDivers,
    formattedHeaderJa,
  };
}

export interface VrRankCalcExtras {
  readonly atlasClearCount?: number;
  readonly fastestAtlasSec?: number | null;
  readonly sector02ClearCount?: number;
  readonly fastestSector02Sec?: number | null;
  readonly beatBlazeRecord?: boolean;
}

function interpolateRankInt(
  score: number,
  minScore: number,
  maxScore: number,
  startRank: number,
  endRank: number,
): number {
  if (maxScore <= minScore) return endRank;
  const t = Math.max(0, Math.min(1, (score - minScore) / (maxScore - minScore)));
  return Math.round(startRank + (endRank - startRank) * t);
}

/**
 * ダイバーランク・ベストスコア・クリア回数（＋ボス/第2章実績）から、世界 1,000 万人超リーグの現実的世界順位を算出する純粋関数。
 * - 未認定（UNRANKED）または未クリア時は null（圏外）。
 * - RANK E: 9,800,000 位 → 2,500,000 位
 * - RANK D: 1,800,000 位 → 250,000 位
 * - RANK C: 180,000 位 → 12,000 位
 * - RANK B: 10,000 位 → 1,200 位
 * - RANK A: 1,000 位 → 11 位（#100 GATEKEEPER 突破圏）
 * - RANK S: 10 位 → #1（>=98,500 #1, >=89,200 #2, >=81,400 #3）
 */
export function computeProvisionalOfficialRank(
  diverRank: VrDiverRank,
  bestScore: number,
  clearCount: number,
  extras?: VrRankCalcExtras,
): number | null {
  if (diverRank === 'UNRANKED') {
    return null;
  }
  const safeClears = Math.floor(sanitizeNonNegativeNumber(clearCount, 0));
  const safeScore = Math.floor(sanitizeNonNegativeNumber(bestScore, 0));
  if (safeClears <= 0 || safeScore <= 0) {
    return null;
  }

  const clearBonusScore = Math.min(2_500, Math.max(0, safeClears - 1) * 180);
  const atlasBonusScore = extras?.atlasClearCount
    ? Math.min(1_800, Math.floor(extras.atlasClearCount) * 260)
    : 0;
  const s02BonusScore = extras?.sector02ClearCount
    ? Math.min(2_400, Math.floor(extras.sector02ClearCount) * 420)
    : 0;
  const blazeBonusScore = extras?.beatBlazeRecord ? 1_200 : 0;
  const effectiveScore =
    safeScore + clearBonusScore + atlasBonusScore + s02BonusScore + blazeBonusScore;

  if (diverRank === 'RANK_S') {
    if (safeScore >= VR_OFFICIAL_TOP_RANKERS[0].score) return 1;
    if (safeScore >= VR_OFFICIAL_TOP_RANKERS[1].score) return 2;
    if (safeScore >= VR_OFFICIAL_TOP_RANKERS[2].score) return 3;
    return Math.max(
      4,
      Math.min(10, interpolateRankInt(safeScore, 45_000, 81_399, 10, 4)),
    );
  }

  if (diverRank === 'RANK_A') {
    if (safeScore >= VR_OFFICIAL_TOP_RANKERS[0].score) return 1;
    if (safeScore >= VR_OFFICIAL_TOP_RANKERS[1].score) return 2;
    if (safeScore >= VR_OFFICIAL_TOP_RANKERS[2].score) return 3;
    if (safeScore >= VR_OFFICIAL_TOP_RANKERS[3].score) {
      return Math.max(
        11,
        Math.min(100, interpolateRankInt(safeScore, 38_000, 81_399, 100, 11)),
      );
    }
    return Math.max(
      101,
      Math.min(1_000, interpolateRankInt(effectiveScore, 10_000, 37_999, 1_000, 101)),
    );
  }

  if (diverRank === 'RANK_B') {
    return Math.max(
      1_200,
      Math.min(10_000, interpolateRankInt(effectiveScore, 4_000, 45_000, 10_000, 1_200)),
    );
  }

  if (diverRank === 'RANK_C') {
    if (effectiveScore <= 8_000) {
      return Math.max(
        12_000,
        Math.min(180_000, interpolateRankInt(effectiveScore, 0, 8_000, 180_000, 72_000)),
      );
    }
    return Math.max(
      12_000,
      Math.min(72_000, interpolateRankInt(effectiveScore, 8_000, 42_000, 72_000, 12_000)),
    );
  }

  if (diverRank === 'RANK_D') {
    if (effectiveScore <= 8_000) {
      return Math.max(
        250_000,
        Math.min(1_800_000, interpolateRankInt(effectiveScore, 0, 8_000, 1_800_000, 840_000)),
      );
    }
    return Math.max(
      250_000,
      Math.min(840_000, interpolateRankInt(effectiveScore, 8_000, 36_000, 840_000, 250_000)),
    );
  }

  // RANK_E: 9,800,000 位 → 2,500,000 位（数百万人の新人をごぼう抜き）
  if (effectiveScore <= 6_000) {
    return Math.max(
      2_500_000,
      Math.min(9_800_000, interpolateRankInt(effectiveScore, 0, 6_000, 9_800_000, 5_600_000)),
    );
  }
  return Math.max(
    2_500_000,
    Math.min(5_600_000, interpolateRankInt(effectiveScore, 6_000, 28_000, 5_600_000, 2_500_000)),
  );
}

function formatTopPercentLabel(worldRank: number | null, totalDivers: number): {
  readonly topPercent: number | null;
  readonly labelJa: string;
} {
  if (worldRank === null || totalDivers <= 0) {
    return { topPercent: null, labelJa: '圏外' };
  }
  const rawPct = Math.max(0.0001, Math.min(100, (worldRank / totalDivers) * 100));
  if (rawPct < 0.01) {
    return { topPercent: rawPct, labelJa: `上位 ${rawPct.toFixed(4)}%` };
  }
  if (rawPct < 0.1) {
    return { topPercent: rawPct, labelJa: `上位 ${rawPct.toFixed(3)}%` };
  }
  if (rawPct < 1.0) {
    return { topPercent: rawPct, labelJa: `上位 ${rawPct.toFixed(2)}%` };
  }
  return { topPercent: rawPct, labelJa: `上位 ${rawPct.toFixed(1)}%` };
}

/**
 * 世界順位・総競技人口・上位%・次の節目ボーダーをまとめて算出する純粋関数。
 */
export function computeWorldRankStats(
  profile: ZeroFrontierDiverProfile,
  totalDives = 0,
): VrWorldRankStats {
  const pop = computeGlobalDiverPopulation(profile, totalDives);
  const worldRank = computeProvisionalOfficialRank(
    profile.diverRank,
    profile.bestScore,
    profile.clearCount,
    {
      atlasClearCount: profile.atlasClearCount,
      fastestAtlasSec: profile.fastestAtlasSec,
      sector02ClearCount: profile.sector02ClearCount,
      fastestSector02Sec: profile.fastestSector02Sec,
      beatBlazeRecord: profile.beatBlazeRecord,
    },
  );
  const pct = formatTopPercentLabel(worldRank, pop.totalDivers);

  if (worldRank === null) {
    return {
      worldRank: null,
      totalDivers: pop.totalDivers,
      dailyNewDivers: pop.dailyNewDivers,
      topPercent: null,
      topPercentLabelJa: '圏外',
      nextMilestoneRank: 9_800_000,
      scoreNeededForNextMilestone: 100,
      nextMilestoneLabelJa: 'セクター01模擬戦クリアで公式ランキング登録！',
      inTop100: false,
    };
  }

  let nextMilestoneRank: number | null = null;
  let targetScore = profile.bestScore;
  let nextMilestoneLabelJa = '世界王座 #1 君臨中！';

  if (worldRank > 5_000_000) {
    nextMilestoneRank = 5_000_000;
    targetScore = 7_500;
    const diff = Math.max(200, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `世界 TOP 5,000,000 まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 2_500_000) {
    nextMilestoneRank = 2_500_000;
    targetScore = 24_000;
    const diff = Math.max(250, targetScore - profile.bestScore);
    nextMilestoneLabelJa =
      profile.diverRank === 'RANK_E'
        ? 'ATLAS-01 撃破（RANK D昇格）で 1,000,000位台へ大幅ジャンプ！'
        : `世界 TOP 2,500,000 まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 1_000_000) {
    nextMilestoneRank = 1_000_000;
    targetScore = 6_500;
    const diff = Math.max(200, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `世界 TOP 1,000,000 まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 250_000) {
    nextMilestoneRank = 250_000;
    targetScore = 30_000;
    const diff = Math.max(300, targetScore - profile.bestScore);
    nextMilestoneLabelJa =
      profile.diverRank === 'RANK_D'
        ? '電脳竹芝クリア（RANK C昇格）で 100,000位圏内へ突入！'
        : `世界 TOP 250,000 まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 100_000) {
    nextMilestoneRank = 100_000;
    targetScore = 6_000;
    const diff = Math.max(200, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `世界 TOP 100,000 まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 50_000) {
    nextMilestoneRank = 50_000;
    targetScore = 18_000;
    const diff = Math.max(300, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `世界 TOP 50,000 まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 10_000) {
    nextMilestoneRank = 10_000;
    targetScore = 36_000;
    const diff = Math.max(400, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `世界 TOP 10,000（上位0.05%）まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 100) {
    nextMilestoneRank = 100;
    targetScore = VR_OFFICIAL_TOP_RANKERS[3].score;
    const diff = Math.max(500, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `プロ門番 #100 まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank > 3) {
    nextMilestoneRank = 3;
    targetScore = VR_OFFICIAL_TOP_RANKERS[2].score;
    const diff = Math.max(500, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `#3 AEGIS まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank === 3) {
    nextMilestoneRank = 2;
    targetScore = VR_OFFICIAL_TOP_RANKERS[1].score;
    const diff = Math.max(100, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `#2 BLAZE まであとスコア +${diff.toLocaleString('en-US')}`;
  } else if (worldRank === 2) {
    nextMilestoneRank = 1;
    targetScore = VR_OFFICIAL_TOP_RANKERS[0].score;
    const diff = Math.max(100, targetScore - profile.bestScore);
    nextMilestoneLabelJa = `#1 ZERO まであとスコア +${diff.toLocaleString('en-US')}`;
  }

  return {
    worldRank,
    totalDivers: pop.totalDivers,
    dailyNewDivers: pop.dailyNewDivers,
    topPercent: pct.topPercent,
    topPercentLabelJa: pct.labelJa,
    nextMilestoneRank,
    scoreNeededForNextMilestone: Math.max(0, targetScore - profile.bestScore),
    nextMilestoneLabelJa,
    inTop100: worldRank <= 100,
  };
}

/**
 * 伝説ランカー4名（#1 ZERO / #2 BLAZE / #3 AEGIS / #100 GATEKEEPER）＋プレイヤー世界順位を統合したランキングボード行配列を構築する純粋関数。
 */
export function buildOfficialRankingBoard(
  profile: ZeroFrontierDiverProfile,
  playerNameJa = 'キミ（プレイヤー）',
  totalDives = 0,
): readonly VrRankingBoardRow[] {
  const stats = computeWorldRankStats(profile, totalDives);
  const playerRank = stats.worldRank;

  const atlasSuffix =
    profile.fastestAtlasSec !== null && profile.fastestAtlasSec > 0
      ? `・ATLAS最速 ${profile.fastestAtlasSec.toFixed(1)}s`
      : '';
  const sector02Suffix =
    profile.fastestSector02Sec !== null && profile.fastestSector02Sec > 0
      ? `・竹芝最速 ${profile.fastestSector02Sec.toFixed(1)}s${
          profile.beatBlazeRecord ? ' [BLAZE撃破]' : ''
        }`
      : '';

  const playerRow: VrRankingBoardRow = {
    rank: playerRank,
    rankLabelJa:
      playerRank !== null
        ? `#${playerRank.toLocaleString('en-US')}位`
        : 'UNRANKED（圏外）',
    nameJa: playerNameJa,
    callsign:
      profile.diverRank === 'UNRANKED'
        ? 'CHALLENGER'
        : profile.diverRank === 'RANK_E'
          ? 'ROOKIE'
          : profile.diverRank === 'RANK_D'
            ? 'ADEPT'
            : profile.diverRank === 'RANK_C'
              ? 'VETERAN'
              : 'OFFICIAL',
    score: playerRank !== null ? profile.bestScore : null,
    styleJa:
      playerRank !== null
        ? `公式ダイバー認定済（クリア ${profile.clearCount}回・累計反転 ${profile.totalReversals}回${atlasSuffix}${sector02Suffix}）`
        : 'セクター01認定試験クリアで世界ランキング登録解放',
    diverRankLabel: formatDiverRankShortLabel(profile.diverRank),
    isPlayer: true,
    inTop100: stats.inTop100,
    topPercentLabelJa: stats.topPercentLabelJa,
    nextMilestoneLabelJa: stats.nextMilestoneLabelJa,
  };

  const npcRows: VrRankingBoardRow[] = VR_OFFICIAL_TOP_RANKERS.map((npc) => {
    const shiftedRank =
      playerRank !== null && playerRank <= npc.rank && npc.rank <= 3
        ? npc.rank + 1
        : npc.rank;
    const npcPct = formatTopPercentLabel(shiftedRank, stats.totalDivers);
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
      id: npc.id,
      titleJa: npc.titleJa,
      prizeLabelJa: npc.prizeLabelJa,
      sponsors: npc.sponsors,
      legendEpisodeJa: npc.legendEpisodeJa,
      isGatekeeper: npc.isGatekeeper,
      topPercentLabelJa: npcPct.labelJa,
    };
  });

  if (playerRank !== null && playerRank <= 3) {
    return [...npcRows, playerRow].sort(
      (a, b) => (a.rank ?? 99_999_999) - (b.rank ?? 99_999_999),
    );
  }

  return [...npcRows, playerRow];
}

/**
 * 戦闘結果を受けてダイバープロフィール更新・`UNRANKED → RANK E → RANK D → RANK C` 昇格判定・
 * 最速タイム更新・`#2 BLAZE` 記録撃破判定・世界順位＆ごぼう抜き人数算出を行う純粋関数。
 */
export function evaluateDiverRankProgression(
  prevProfile: ZeroFrontierDiverProfile,
  summary: Pick<
    VrCombatResultSummary,
    'stageId' | 'outcome' | 'totalScore' | 'reversalCount'
  > & { readonly missionTimeMs?: number },
  totalDives = 0,
): {
  readonly nextProfile: ZeroFrontierDiverProfile;
  readonly progression: VrDiverProgressionSummary;
} {
  const prevRank = prevProfile.diverRank;
  const computedPrevRank = computeProvisionalOfficialRank(
    prevProfile.diverRank,
    prevProfile.bestScore,
    prevProfile.clearCount,
    {
      atlasClearCount: prevProfile.atlasClearCount,
      fastestAtlasSec: prevProfile.fastestAtlasSec,
      sector02ClearCount: prevProfile.sector02ClearCount,
      fastestSector02Sec: prevProfile.fastestSector02Sec,
      beatBlazeRecord: prevProfile.beatBlazeRecord,
    },
  );
  // 旧セーブ互換: lastWorldRank が無ければ算出値へ安全換算し、旧小数値との不整合も防ぐ
  const prevProvisionalRank =
    prevRank === 'UNRANKED'
      ? null
      : typeof prevProfile.lastWorldRank === 'number' &&
          Number.isFinite(prevProfile.lastWorldRank) &&
          prevProfile.lastWorldRank >= 1
        ? Math.floor(prevProfile.lastWorldRank)
        : computedPrevRank;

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
  const isBossAtlasClear =
    summary.stageId === 'chapter1_boss_atlas' && summary.outcome === 'victory';
  const isSector02Clear =
    summary.stageId === 'sector02_cyber_takeshiba' &&
    summary.outcome === 'victory';

  if (!isSector01Clear && !isBossAtlasClear && !isSector02Clear) {
    const nextProfile: ZeroFrontierDiverProfile = {
      ...prevProfile,
      totalReversals: nextTotalReversals,
      lastWorldRank: prevProvisionalRank,
    };
    const stats = computeWorldRankStats(nextProfile, totalDives);
    return {
      nextProfile,
      progression: {
        previousRank: prevRank,
        newRank: prevRank,
        promotedToRankE: false,
        promotedToRankD: false,
        promotedToRankC: false,
        unlockedEquipSlotCount: getZCardEquipSlotLimit(prevRank),
        previousProvisionalRank: prevProvisionalRank,
        newProvisionalRank: stats.worldRank,
        rankImprovedBy: 0,
        isNewBestScore: false,
        isNewFastestAtlas: false,
        fastestAtlasSec: prevProfile.fastestAtlasSec,
        isNewFastestSector02: false,
        fastestSector02Sec: prevProfile.fastestSector02Sec,
        beatBlazeRecordThisRun: false,
        blazeTargetSec: VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC,
        totalGlobalDivers: stats.totalDivers,
        overtakenDiversCount: 0,
        worldRankTopPercentLabelJa: stats.topPercentLabelJa,
        nextMilestoneLabelJa: stats.nextMilestoneLabelJa,
      },
    };
  }

  let promotedToRankE = false;
  let promotedToRankD = false;
  let promotedToRankC = false;
  let newRank: VrDiverRank = prevRank;

  if (isSector02Clear) {
    if (
      prevRank === 'UNRANKED' ||
      prevRank === 'RANK_E' ||
      prevRank === 'RANK_D'
    ) {
      newRank = 'RANK_C';
      promotedToRankC = true;
    }
  } else if (isBossAtlasClear) {
    if (prevRank === 'UNRANKED' || prevRank === 'RANK_E') {
      newRank = 'RANK_D';
      promotedToRankD = true;
    }
  } else if (isSector01Clear) {
    if (prevRank === 'UNRANKED') {
      newRank = 'RANK_E';
      promotedToRankE = true;
    }
  }

  const nextClearCount = Math.min(999_999, prevProfile.clearCount + 1);
  const nextAtlasClearCount = isBossAtlasClear
    ? Math.min(999_999, prevProfile.atlasClearCount + 1)
    : prevProfile.atlasClearCount;
  const nextSector02ClearCount = isSector02Clear
    ? Math.min(999_999, prevProfile.sector02ClearCount + 1)
    : prevProfile.sector02ClearCount;

  let nextFastestAtlasSec = prevProfile.fastestAtlasSec;
  let isNewFastestAtlas = false;
  if (
    isBossAtlasClear &&
    typeof summary.missionTimeMs === 'number' &&
    Number.isFinite(summary.missionTimeMs) &&
    summary.missionTimeMs > 0
  ) {
    const runSec = Math.max(
      0.1,
      Math.round((summary.missionTimeMs / 1000) * 100) / 100,
    );
    if (nextFastestAtlasSec === null || runSec < nextFastestAtlasSec) {
      nextFastestAtlasSec = runSec;
      isNewFastestAtlas = true;
    }
  }

  let nextFastestSector02Sec = prevProfile.fastestSector02Sec;
  let isNewFastestSector02 = false;
  let beatBlazeRecordThisRun = false;
  if (
    isSector02Clear &&
    typeof summary.missionTimeMs === 'number' &&
    Number.isFinite(summary.missionTimeMs) &&
    summary.missionTimeMs > 0
  ) {
    const runSec = Math.max(
      0.1,
      Math.round((summary.missionTimeMs / 1000) * 100) / 100,
    );
    if (nextFastestSector02Sec === null || runSec < nextFastestSector02Sec) {
      nextFastestSector02Sec = runSec;
      isNewFastestSector02 = true;
    }
    beatBlazeRecordThisRun = didBeatBlazeRecord(
      summary.missionTimeMs,
      summary.outcome,
      VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC,
    );
  }

  const nextBeatBlazeRecord =
    prevProfile.beatBlazeRecord || beatBlazeRecordThisRun;
  const isNewBestScore = safeScore > prevProfile.bestScore;
  const nextBestScore = Math.max(prevProfile.bestScore, safeScore);

  const tentativeProfile: ZeroFrontierDiverProfile = {
    diverRank: newRank,
    bestScore: nextBestScore,
    clearCount: nextClearCount,
    totalReversals: nextTotalReversals,
    hasSeenSector01Intro: prevProfile.hasSeenSector01Intro,
    fastestAtlasSec: nextFastestAtlasSec,
    atlasClearCount: nextAtlasClearCount,
    hasSeenBossAtlasIntro: prevProfile.hasSeenBossAtlasIntro,
    fastestSector02Sec: nextFastestSector02Sec,
    sector02ClearCount: nextSector02ClearCount,
    hasSeenSector02Intro: prevProfile.hasSeenSector02Intro,
    beatBlazeRecord: nextBeatBlazeRecord,
    lastWorldRank: null,
  };
  const nextStats = computeWorldRankStats(tentativeProfile, totalDives);
  const newProvisionalRank = nextStats.worldRank;
  const nextProfile: ZeroFrontierDiverProfile = {
    ...tentativeProfile,
    lastWorldRank: newProvisionalRank,
  };

  const rankImprovedBy =
    prevProvisionalRank !== null &&
    newProvisionalRank !== null &&
    newProvisionalRank < prevProvisionalRank
      ? prevProvisionalRank - newProvisionalRank
      : 0;
  const overtakenDiversCount =
    newProvisionalRank === null
      ? 0
      : prevProvisionalRank === null
        ? Math.max(0, nextStats.totalDivers - newProvisionalRank)
        : Math.max(0, prevProvisionalRank - newProvisionalRank);

  return {
    nextProfile,
    progression: {
      previousRank: prevRank,
      newRank,
      promotedToRankE,
      promotedToRankD,
      promotedToRankC,
      unlockedEquipSlotCount: getZCardEquipSlotLimit(newRank),
      previousProvisionalRank: prevProvisionalRank,
      newProvisionalRank,
      rankImprovedBy,
      isNewBestScore,
      isNewFastestAtlas,
      fastestAtlasSec: nextFastestAtlasSec,
      isNewFastestSector02,
      fastestSector02Sec: nextFastestSector02Sec,
      beatBlazeRecordThisRun,
      blazeTargetSec: VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC,
      totalGlobalDivers: nextStats.totalDivers,
      overtakenDiversCount,
      worldRankTopPercentLabelJa: nextStats.topPercentLabelJa,
      nextMilestoneLabelJa: nextStats.nextMilestoneLabelJa,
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

const BOSS_ATLAS_FIRST_DIVE_COMMS_LINES: readonly VrDiveCommsLine[] = [
  {
    id: 'boss_atlas_first_1',
    speaker: 'aria',
    speakerTag: 'ARIA // SYSTEM',
    textJa:
      '高出力反応を確認。旧エネルギー研究所最深部の重装甲機『ATLAS-01』が起動します。',
    durationSec: 2.5,
    emotion: 'alert',
  },
  {
    id: 'boss_atlas_first_2',
    speaker: 'kaccho',
    speakerTag: 'カッチョ',
    textJa:
      'デカい…！正面からじゃ硬いぞ！反転と必殺技で『装甲ゲージ』をぶち壊せ！',
    durationSec: 2.5,
    emotion: 'excited',
  },
] as const;

const BOSS_ATLAS_REPEAT_DIVE_COMMS_LINES: readonly VrDiveCommsLine[] = [
  {
    id: 'boss_atlas_repeat_1',
    speaker: 'aria',
    speakerTag: 'ARIA // SYSTEM',
    textJa: '重装甲機『ATLAS-01』起動。最深部リアクター緊急モードへ移行。',
    durationSec: 1.0,
    emotion: 'alert',
  },
  {
    id: 'boss_atlas_repeat_2',
    speaker: 'kaccho',
    speakerTag: 'カッチョ',
    textJa: '装甲をぶち壊して『BREAK!』に全火力を叩き込め！',
    durationSec: 1.0,
    emotion: 'excited',
  },
] as const;

const SECTOR02_FIRST_DIVE_COMMS_LINES: readonly VrDiveCommsLine[] = [
  {
    id: 's02_first_1',
    speaker: 'aria',
    speakerTag: 'ARIA // LIVE FEED',
    textJa: '公開リーグ・セクター02接続完了。全国4万8千人が観戦中です。',
    durationSec: 2.2,
    emotion: 'normal',
  },
  {
    id: 's02_first_2',
    speaker: 'blaze',
    speakerTag: '#2 BLAZE',
    textJa: 'おっ、噂の新人じゃん！私の竹芝記録 03:00、抜けるもんなら抜いてみな！',
    durationSec: 2.3,
    emotion: 'excited',
  },
  {
    id: 's02_first_3',
    speaker: 'kaccho',
    speakerTag: 'カッチョ',
    textJa: '燃えてきた！ブースト全開でブチ抜いてやろうぜ！',
    durationSec: 2.0,
    emotion: 'excited',
  },
] as const;

const SECTOR02_REPEAT_DIVE_COMMS_LINES: readonly VrDiveCommsLine[] = [
  {
    id: 's02_repeat_1',
    speaker: 'blaze',
    speakerTag: '#2 BLAZE',
    textJa: 'また挑戦？いいよ、本気で見せてもらおうじゃん！',
    durationSec: 1.4,
    emotion: 'happy',
  },
  {
    id: 's02_repeat_2',
    speaker: 'kaccho',
    speakerTag: 'カッチョ',
    textJa: 'よし、記録更新いこうぜ！',
    durationSec: 1.1,
    emotion: 'excited',
  },
] as const;

export const SECTOR02_BLAZE_INTERRUPT_LINES = {
  relayAllDestroyed: {
    id: 's02_blaze_relay_clear',
    speaker: 'blaze',
    speakerTag: '#2 BLAZE',
    textJa: 'やるじゃん、リレー撃破！',
    durationSec: 2.2,
    emotion: 'happy',
  } as VrDiveCommsLine,
  phase3Overclock: {
    id: 's02_blaze_phase3_overclock',
    speaker: 'blaze',
    speakerTag: '#2 BLAZE',
    textJa: '過電流アトラス、行くよ！',
    durationSec: 2.4,
    emotion: 'excited',
  } as VrDiveCommsLine,
} as const;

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
 * ボス戦『ATLAS-01』開始時の通信スクリプトを初回(5.0秒)／2回目以降(2.0秒)で選択する純粋関数。
 */
export function selectBossAtlasDiveCommsScript(hasSeenBossAtlasIntro: boolean): {
  readonly isFirstDiveScript: boolean;
  readonly totalDurationSec: number;
  readonly lines: readonly VrDiveCommsLine[];
} {
  const isFirstDiveScript = !hasSeenBossAtlasIntro;
  const lines = isFirstDiveScript
    ? BOSS_ATLAS_FIRST_DIVE_COMMS_LINES
    : BOSS_ATLAS_REPEAT_DIVE_COMMS_LINES;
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
 * 第2章公開リーグ戦『SECTOR-02』開始時の通信スクリプトを初回(6.5秒)／2回目以降(2.5秒)で選択する純粋関数。
 */
export function selectSector02DiveCommsScript(hasSeenSector02Intro: boolean): {
  readonly isFirstDiveScript: boolean;
  readonly totalDurationSec: number;
  readonly lines: readonly VrDiveCommsLine[];
} {
  const isFirstDiveScript = !hasSeenSector02Intro;
  const lines = isFirstDiveScript
    ? SECTOR02_FIRST_DIVE_COMMS_LINES
    : SECTOR02_REPEAT_DIVE_COMMS_LINES;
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
 * ダイブ直後の非拘束・自動送りオペレーター＆カッチョ＆ライバル通信コントローラ（純粋ステートマシン）。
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
    return this.startWithScript(script);
  }

  startBossAtlas(hasSeenBossAtlasIntro: boolean): VrDiveCommsHudSnapshot | null {
    const script = selectBossAtlasDiveCommsScript(hasSeenBossAtlasIntro);
    return this.startWithScript(script);
  }

  startSector02(hasSeenSector02Intro: boolean): VrDiveCommsHudSnapshot | null {
    const script = selectSector02DiveCommsScript(hasSeenSector02Intro);
    return this.startWithScript(script);
  }

  triggerInterruptLine(line: VrDiveCommsLine): VrDiveCommsHudSnapshot | null {
    return this.startWithScript({
      isFirstDiveScript: false,
      lines: [line],
    });
  }

  private startWithScript(script: {
    readonly isFirstDiveScript: boolean;
    readonly lines: readonly VrDiveCommsLine[];
  }): VrDiveCommsHudSnapshot | null {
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
  // PR #3: ロビーUI・カード発行機・ショップ・Z-カード専用技（すべてオンデマンド読み込み）
  vr_ui_confirm_10: {
    key: 'vr_ui_confirm_10',
    filename: 'vr_ui_confirm_10.mp3',
    preload: false,
    gain: 0.56,
    minIntervalSec: 0.06,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 3,
    sendWet: false,
  },
  vr_ui_confirm_14: {
    key: 'vr_ui_confirm_14',
    filename: 'vr_ui_confirm_14.mp3',
    preload: false,
    gain: 0.60,
    minIntervalSec: 0.06,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 3,
    sendWet: false,
  },
  vr_shop_register: {
    key: 'vr_shop_register',
    filename: 'vr_shop_register.mp3',
    preload: false,
    gain: 0.72,
    minIntervalSec: 0.12,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 2,
    sendWet: false,
  },
  vr_card_display_1: {
    key: 'vr_card_display_1',
    filename: 'vr_card_display_1.mp3',
    preload: false,
    gain: 0.74,
    minIntervalSec: 0.12,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_item_get_2: {
    key: 'vr_item_get_2',
    filename: 'vr_item_get_2.mp3',
    preload: false,
    gain: 0.78,
    minIntervalSec: 0.12,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_card_gleam_1: {
    key: 'vr_card_gleam_1',
    filename: 'vr_card_gleam_1.mp3',
    preload: false,
    gain: 0.78,
    minIntervalSec: 0.08,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_card_gleam_3: {
    key: 'vr_card_gleam_3',
    filename: 'vr_card_gleam_3.mp3',
    preload: false,
    gain: 0.84,
    minIntervalSec: 0.10,
    pitchMin: 0.98,
    pitchMax: 1.03,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_stadium_cheer: {
    key: 'vr_stadium_cheer',
    filename: 'vr_stadium_cheer.mp3',
    preload: false,
    gain: 0.76,
    minIntervalSec: 0.25,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 1,
    sendWet: true,
  },
  vr_cheer_applause: {
    key: 'vr_cheer_applause',
    filename: 'vr_cheer_applause.mp3',
    preload: false,
    gain: 0.74,
    minIntervalSec: 0.25,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 1,
    sendWet: true,
  },
  vr_missile: {
    key: 'vr_missile',
    filename: 'vr_missile.mp3',
    preload: false,
    gain: 0.84,
    minIntervalSec: 0.08,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_melee_hit_4: {
    key: 'vr_melee_hit_4',
    filename: 'vr_melee_hit_4.mp3',
    preload: false,
    gain: 0.86,
    minIntervalSec: 0.08,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 3,
    sendWet: true,
  },
  vr_cannon_fire_2: {
    key: 'vr_cannon_fire_2',
    filename: 'vr_cannon_fire_2.mp3',
    preload: false,
    gain: 0.92,
    minIntervalSec: 0.20,
    pitchMin: 0.97,
    pitchMax: 1.03,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_warp: {
    key: 'vr_warp',
    filename: 'vr_warp.mp3',
    preload: false,
    gain: 0.76,
    minIntervalSec: 0.12,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
  // PR #4: ボス ATLAS-01 専用実録効果音（すべてオンデマンド読み込み、通常模擬戦プリロード容量は不変）
  vr_space_base_siren: {
    key: 'vr_space_base_siren',
    filename: 'vr_space_base_siren.mp3',
    preload: false,
    gain: 0.74,
    minIntervalSec: 0.4,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 1,
    sendWet: true,
  },
  vr_alarm_siren: {
    key: 'vr_alarm_siren',
    filename: 'vr_alarm_siren.mp3',
    preload: false,
    gain: 0.78,
    minIntervalSec: 0.4,
    pitchMin: 0.98,
    pitchMax: 1.02,
    maxConcurrent: 1,
    sendWet: true,
  },
  vr_mech_boot_2: {
    key: 'vr_mech_boot_2',
    filename: 'vr_mech_boot_2.mp3',
    preload: false,
    gain: 0.86,
    minIntervalSec: 0.3,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 1,
    sendWet: true,
  },
  vr_giant_mech_arm_3: {
    key: 'vr_giant_mech_arm_3',
    filename: 'vr_giant_mech_arm_3.mp3',
    preload: false,
    gain: 0.88,
    minIntervalSec: 0.12,
    pitchMin: 0.94,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_glass_shatter_1: {
    key: 'vr_glass_shatter_1',
    filename: 'vr_glass_shatter_1.mp3',
    preload: false,
    gain: 0.92,
    minIntervalSec: 0.18,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_rock_split: {
    key: 'vr_rock_split',
    filename: 'vr_rock_split.mp3',
    preload: false,
    gain: 0.94,
    minIntervalSec: 0.18,
    pitchMin: 0.95,
    pitchMax: 1.03,
    maxConcurrent: 2,
    sendWet: true,
  },
  // PR #6: 第2章 狙撃ドローン＆公開マッチ大歓声（すべて preload: false オンデマンド読込）
  vr_heavy_sniper_fire: {
    key: 'vr_heavy_sniper_fire',
    filename: 'vr_heavy_sniper_fire.mp3',
    preload: false,
    gain: 0.92,
    minIntervalSec: 0.15,
    pitchMin: 0.96,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_radar_detector: {
    key: 'vr_radar_detector',
    filename: 'vr_radar_detector.mp3',
    preload: false,
    gain: 0.42,
    minIntervalSec: 0.25,
    pitchMin: 0.98,
    pitchMax: 1.05,
    maxConcurrent: 1,
    sendWet: false,
  },
  vr_big_applause: {
    key: 'vr_big_applause',
    filename: 'vr_big_applause.mp3',
    preload: false,
    gain: 0.72,
    minIntervalSec: 0.6,
    pitchMin: 0.97,
    pitchMax: 1.03,
    maxConcurrent: 1,
    sendWet: true,
  },
  // PR #9: 電脳竹芝 建造物＆外壁パネル破壊音（すべて preload: false オンデマンド読込）
  vr_structure_collapse_lg_1: {
    key: 'vr_structure_collapse_lg_1',
    filename: 'vr_structure_collapse_lg_1.mp3',
    preload: false,
    gain: 0.9,
    minIntervalSec: 0.14,
    pitchMin: 0.94,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_structure_collapse_lg_2: {
    key: 'vr_structure_collapse_lg_2',
    filename: 'vr_structure_collapse_lg_2.mp3',
    preload: false,
    gain: 0.9,
    minIntervalSec: 0.14,
    pitchMin: 0.94,
    pitchMax: 1.04,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_structure_collapse_sm_1: {
    key: 'vr_structure_collapse_sm_1',
    filename: 'vr_structure_collapse_sm_1.mp3',
    preload: false,
    gain: 0.86,
    minIntervalSec: 0.12,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 2,
    sendWet: true,
  },
  vr_structure_collapse_sm_2: {
    key: 'vr_structure_collapse_sm_2',
    filename: 'vr_structure_collapse_sm_2.mp3',
    preload: false,
    gain: 0.86,
    minIntervalSec: 0.12,
    pitchMin: 0.95,
    pitchMax: 1.05,
    maxConcurrent: 2,
    sendWet: true,
  },
};

export const VR_PRELOAD_SFX_KEYS: readonly VrRealSfxKey[] = (
  Object.keys(VR_REAL_SFX_CATALOG) as VrRealSfxKey[]
).filter((key) => VR_REAL_SFX_CATALOG[key].preload);

export const VR_LOBBY_ONDEMAND_SFX_KEYS: readonly VrRealSfxKey[] = [
  'vr_ui_confirm_10',
  'vr_ui_confirm_14',
  'vr_shop_register',
  'vr_card_display_1',
  'vr_item_get_2',
  'vr_card_gleam_1',
  'vr_card_gleam_3',
  'vr_cheer_applause',
  'vr_stadium_cheer',
] as const;

export const VR_BOSS_ATLAS_ONDEMAND_SFX_KEYS: readonly VrRealSfxKey[] = [
  'vr_space_base_siren',
  'vr_alarm_siren',
  'vr_mech_boot_2',
  'vr_giant_mech_arm_3',
  'vr_glass_shatter_1',
  'vr_rock_split',
  'vr_missile',
  'vr_cannon_fire_2',
  'vr_stadium_cheer',
] as const;

export const VR_SECTOR02_ONDEMAND_SFX_KEYS: readonly VrRealSfxKey[] = [
  'vr_heavy_sniper_fire',
  'vr_radar_detector',
  'vr_glass_shatter_1',
  'vr_rock_split',
  'vr_structure_collapse_lg_1',
  'vr_structure_collapse_lg_2',
  'vr_structure_collapse_sm_1',
  'vr_structure_collapse_sm_2',
  'vr_stadium_cheer',
  'vr_cheer_applause',
  'vr_big_applause',
  'vr_alarm_siren',
  'vr_space_base_siren',
  'vr_mech_boot_2',
  'vr_giant_mech_arm_3',
  'vr_missile',
  'vr_cannon_fire_2',
  'vr_warp',
] as const;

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

// =============================================================================
// PR #3: Z-カード 8 種カタログ・二層経済（ZC / 円）・発行機・ショップ・装備枠・戦闘補正（純粋ロジック）
// =============================================================================

const ZCARD_CATALOG_BY_ID: ReadonlyMap<string, VrZCardDef> = new Map(
  VR_ZCARD_CATALOG.map((card) => [card.id, card]),
);

const ZCARD_IDS_BY_RARITY: Readonly<Record<VrZCardRarity, readonly VrZCardId[]>> = {
  N: VR_ZCARD_CATALOG.filter((c) => c.rarity === 'N').map((c) => c.id),
  R: VR_ZCARD_CATALOG.filter((c) => c.rarity === 'R').map((c) => c.id),
  SR: VR_ZCARD_CATALOG.filter((c) => c.rarity === 'SR').map((c) => c.id),
  SSR: VR_ZCARD_CATALOG.filter((c) => c.rarity === 'SSR').map((c) => c.id),
  LEGEND: VR_ZCARD_CATALOG.filter((c) => c.rarity === 'LEGEND').map((c) => c.id),
};

const MAX_ZC_BALANCE = 9_999_999;
const MAX_OWNED_CARD_STACK = 999;

const SPECIAL_MOVE_META: Readonly<
  Record<
    VrSpecialMoveId,
    {
      readonly labelEn: string;
      readonly labelJa: string;
      readonly icon: string;
    }
  >
> = {
  zero_nova: {
    labelEn: 'ZERO NOVA',
    labelJa: 'ゼロ・ノヴァ',
    icon: '💥',
  },
  tri_missile: {
    labelEn: 'TRI MISSILE',
    labelJa: 'トライ・ミサイルポッド',
    icon: '🚀',
  },
  plasma_blade: {
    labelEn: 'PLASMA BLADE',
    labelJa: 'プラズマ・ブレード改',
    icon: '⚔️',
  },
  atlas_buster: {
    labelEn: 'ATLAS BUSTER',
    labelJa: 'アトラス・バスター',
    icon: '☄️',
  },
};

export function getZCardDefById(cardId: string): VrZCardDef | null {
  return ZCARD_CATALOG_BY_ID.get(cardId) ?? null;
}

/**
 * ランク別 Z-カード装備枠上限を返す純粋関数。
 * - `UNRANKED`: 1枠
 * - `RANK E` / `RANK D`: 2枠
 * - `RANK C` / `RANK B` / `RANK A`: 3枠
 * - `RANK S`: 4枠
 */
export function getZCardEquipSlotLimit(rank: VrDiverRank): number {
  switch (rank) {
    case 'UNRANKED':
      return 1;
    case 'RANK_E':
    case 'RANK_D':
      return 2;
    case 'RANK_C':
    case 'RANK_B':
    case 'RANK_A':
      return 3;
    case 'RANK_S':
      return 4;
  }
}

/**
 * 旧セーブ・破損オブジェクトから安全に二層経済データを復元する純粋関数。
 */
export function sanitizeZeroFrontierEconomy(
  raw: unknown,
  diverRank: VrDiverRank = 'UNRANKED',
): ZeroFrontierEconomyState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultZeroFrontierEconomy();
  }
  const obj = raw as Record<string, unknown>;
  const zc =
    typeof obj.zc === 'number' && Number.isFinite(obj.zc) && obj.zc >= 0
      ? Math.min(MAX_ZC_BALANCE, Math.floor(obj.zc))
      : 0;

  const ownedCards: Record<string, number> = {};
  if (obj.ownedCards && typeof obj.ownedCards === 'object' && !Array.isArray(obj.ownedCards)) {
    const entries = Object.entries(obj.ownedCards as Record<string, unknown>);
    for (let i = 0; i < entries.length; i += 1) {
      const [id, countRaw] = entries[i];
      if (!ZCARD_CATALOG_BY_ID.has(id)) continue;
      if (typeof countRaw !== 'number' || !Number.isFinite(countRaw) || countRaw <= 0) {
        continue;
      }
      ownedCards[id] = Math.min(MAX_OWNED_CARD_STACK, Math.floor(countRaw));
    }
  }

  const pendingDrops: VrPendingCardDrop[] = [];
  if (Array.isArray(obj.pendingDrops)) {
    const seenDropIds = new Set<string>();
    for (
      let i = 0;
      i < obj.pendingDrops.length && pendingDrops.length < VR_ZCARD_MAX_PENDING_DROPS;
      i += 1
    ) {
      const item = obj.pendingDrops[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const d = item as Record<string, unknown>;
      const cardId = typeof d.cardId === 'string' ? d.cardId : '';
      const def = ZCARD_CATALOG_BY_ID.get(cardId);
      if (!def) continue;
      const dropId =
        typeof d.dropId === 'string' && d.dropId.trim().length > 0
          ? d.dropId.trim().slice(0, 64)
          : `drop_${i}_${def.id}`;
      if (seenDropIds.has(dropId)) continue;
      seenDropIds.add(dropId);
      pendingDrops.push({
        dropId,
        cardId: def.id,
        rarity: def.rarity,
      });
    }
  }

  const maxSlots = getZCardEquipSlotLimit(diverRank);
  const equippedCardIds: VrZCardId[] = [];
  if (Array.isArray(obj.equippedCardIds)) {
    const seenEquip = new Set<string>();
    for (let i = 0; i < obj.equippedCardIds.length && equippedCardIds.length < maxSlots; i += 1) {
      const rawId = obj.equippedCardIds[i];
      if (typeof rawId !== 'string') continue;
      if (!ZCARD_CATALOG_BY_ID.has(rawId) || seenEquip.has(rawId)) continue;
      if ((ownedCards[rawId] ?? 0) <= 0) continue;
      seenEquip.add(rawId);
      equippedCardIds.push(rawId as VrZCardId);
    }
  }

  return {
    zc,
    ownedCards,
    pendingDrops,
    equippedCardIds,
  };
}

/**
 * 装備中 Z-カード一覧から、戦闘中の実戦補正およびアクティブ必殺技を算出する純粋関数。
 * 必殺技換装の固定優先順位: `atlas_buster > plasma_blade > tri_missile > zero_nova`
 */
export function computeZCardCombatModifiers(
  equippedCardIds: readonly VrZCardId[],
): VrZCardCombatModifiers {
  const unique: VrZCardId[] = [];
  const set = new Set<VrZCardId>();
  for (let i = 0; i < equippedCardIds.length; i += 1) {
    const id = equippedCardIds[i];
    if (ZCARD_CATALOG_BY_ID.has(id) && !set.has(id)) {
      set.add(id);
      unique.push(id);
    }
  }

  const hasPulseAccel = set.has('pulse_accelerator');
  const hasAegis = set.has('aegis_reflect');
  const hasTriMissile = set.has('tri_missile_pod');
  const hasThunderPhantom = set.has('thunder_phantom');
  const hasPlasmaBlade = set.has('plasma_blade_kai');
  const hasChronoDistortion = set.has('chrono_distortion');
  const hasAtlasBuster = set.has('atlas_buster');
  const hasZeroInfinity = set.has('zero_infinity');

  let specialMoveId: VrSpecialMoveId = 'zero_nova';
  if (hasAtlasBuster) {
    specialMoveId = 'atlas_buster';
  } else if (hasPlasmaBlade) {
    specialMoveId = 'plasma_blade';
  } else if (hasTriMissile) {
    specialMoveId = 'tri_missile';
  }

  const meta = SPECIAL_MOVE_META[specialMoveId];

  return {
    equippedCardIds: unique,
    pulseIntervalScale: hasPulseAccel ? 0.8 : 1.0,
    pulseSpeedScale: hasPulseAccel ? 1.2 : 1.0,
    reversalWindowBonusSec: hasAegis ? 0.06 : 0,
    damageTakenScale: hasAegis ? 0.75 : 1.0,
    dodgeDistanceScale: hasThunderPhantom ? 1.4 : 1.0,
    hasThunderPhantom,
    hasChronoDistortion,
    hasZeroInfinity,
    specialMoveId,
    specialMoveLabelEn: meta.labelEn,
    specialMoveLabelJa: meta.labelJa,
    specialMoveIcon: meta.icon,
  };
}

/**
 * 装備中 Z-カードが必要とするオンデマンド効果音キー一覧を返す純粋関数。
 */
export function getRequiredSfxKeysForEquippedCards(
  equippedCardIds: readonly VrZCardId[],
): readonly VrRealSfxKey[] {
  const keys: VrRealSfxKey[] = [];
  const add = (k: VrRealSfxKey): void => {
    if (!keys.includes(k)) keys.push(k);
  };
  for (let i = 0; i < equippedCardIds.length; i += 1) {
    switch (equippedCardIds[i]) {
      case 'tri_missile_pod':
        add('vr_missile');
        break;
      case 'thunder_phantom':
        add('vr_evo_bolt');
        break;
      case 'plasma_blade_kai':
        add('vr_card_gleam_1');
        add('vr_card_gleam_3');
        add('vr_melee_hit_4');
        break;
      case 'chrono_distortion':
        add('vr_evo_chrono');
        break;
      case 'atlas_buster':
        add('vr_cannon_fire_2');
        break;
      case 'zero_infinity':
        add('vr_warp');
        break;
      default:
        break;
    }
  }
  return keys;
}

function nextSeededUnit(seedState: { value: number }): number {
  seedState.value = (Math.imul(seedState.value, 1_664_525) + 1_013_904_223) >>> 0;
  return seedState.value / 4_294_967_296;
}

function pickRarityFromWeights(
  roll01: number,
  weights: readonly { readonly rarity: VrZCardRarity; readonly weight: number }[],
): VrZCardRarity {
  let total = 0;
  for (let i = 0; i < weights.length; i += 1) {
    total += weights[i].weight;
  }
  let cursor = Math.max(0, Math.min(0.999999, roll01)) * total;
  for (let i = 0; i < weights.length; i += 1) {
    cursor -= weights[i].weight;
    if (cursor < 0) return weights[i].rarity;
  }
  return weights[weights.length - 1].rarity;
}

function pickCardIdForRarity(rarity: VrZCardRarity, roll01: number): VrZCardId {
  const pool = ZCARD_IDS_BY_RARITY[rarity];
  const idx = Math.min(pool.length - 1, Math.floor(Math.max(0, roll01) * pool.length));
  return pool[idx];
}

/**
 * 模擬戦クリア報酬（ZC ＋ 未発行暗号化データドロップ 1〜2 個）を決定論的に算出する純粋関数。
 * - `chapter1_lab` の勝利時のみ付与。練習室・敗北・中断は 0 ZC / 0 ドロップ。
 * - 街の円（Wallet）は一切参照・変更しない。
 */
export function computeVrCombatClearRewards(params: {
  readonly stageId: VrStageId;
  readonly outcome: 'victory' | 'defeat' | 'aborted';
  readonly rank: VrCombatRank;
  readonly isFirstChapter1Clear: boolean;
  readonly isFirstBossAtlasClear?: boolean;
  readonly isFirstSector02Clear?: boolean;
  readonly beatBlazeRecord?: boolean;
  readonly seed?: number;
  readonly runId?: number;
}): VrCombatRewardGrant {
  if (
    (params.stageId !== 'chapter1_lab' &&
      params.stageId !== 'chapter1_boss_atlas' &&
      params.stageId !== 'sector02_cyber_takeshiba') ||
    params.outcome !== 'victory'
  ) {
    return {
      zcEarned: 0,
      firstClearBonusZc: 0,
      blazeBonusZc: 0,
      totalZcEarned: 0,
      droppedCards: [],
    };
  }

  const baseSeed =
    typeof params.seed === 'number' && Number.isFinite(params.seed)
      ? Math.abs(Math.floor(params.seed)) >>> 0
      : (Date.now() ^ ((params.runId ?? 1) * 2654435761)) >>> 0;
  const rng = { value: baseSeed || 0x13579bdf };
  const runTag = Math.max(1, Math.floor(params.runId ?? 1));

  // PR #6: SECTOR-02 電脳竹芝本戦クリア報酬（700〜1,200 ZC ＋ 初回 +350 ZC ＋ BLAZE記録撃破 +250 ZC ＋ 2〜3個ドロップ［1枠SR+確定］）
  if (params.stageId === 'sector02_cyber_takeshiba') {
    let zcEarned = 700;
    switch (params.rank) {
      case 'S':
        zcEarned = 1200;
        break;
      case 'A':
        zcEarned = 1020;
        break;
      case 'B':
        zcEarned = 860;
        break;
      case 'C':
        zcEarned = 700;
        break;
      case 'D':
        zcEarned = 700;
        break;
    }
    const firstClearBonusZc = params.isFirstSector02Clear
      ? VR_SECTOR02_BLAZE_CONSTANTS.FIRST_CLEAR_BONUS_ZC
      : 0;
    const blazeBonusZc = params.beatBlazeRecord
      ? VR_SECTOR02_BLAZE_CONSTANTS.BEAT_BLAZE_BONUS_ZC
      : 0;
    const totalZcEarned = zcEarned + firstClearBonusZc + blazeBonusZc;

    const dropCount = params.rank === 'S' || params.rank === 'A' ? 3 : 2;
    const droppedCards: VrPendingCardDrop[] = [];
    for (let slot = 0; slot < dropCount; slot += 1) {
      const rRoll = nextSeededUnit(rng);
      const cRoll = nextSeededUnit(rng);
      let rarity: VrZCardRarity;
      if (slot === 0) {
        // 1枠目は必ず SR 以上確定（第1章ボスより SSR / LEGEND 排出率を上方優遇）
        if (params.rank === 'S') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'SR', weight: 22 },
            { rarity: 'SSR', weight: 48 },
            { rarity: 'LEGEND', weight: 30 },
          ]);
        } else if (params.rank === 'A') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'SR', weight: 40 },
            { rarity: 'SSR', weight: 44 },
            { rarity: 'LEGEND', weight: 16 },
          ]);
        } else {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'SR', weight: 58 },
            { rarity: 'SSR', weight: 34 },
            { rarity: 'LEGEND', weight: 8 },
          ]);
        }
      } else {
        if (params.rank === 'S') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'R', weight: 14 },
            { rarity: 'SR', weight: 38 },
            { rarity: 'SSR', weight: 32 },
            { rarity: 'LEGEND', weight: 16 },
          ]);
        } else if (params.rank === 'A') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'R', weight: 28 },
            { rarity: 'SR', weight: 40 },
            { rarity: 'SSR', weight: 24 },
            { rarity: 'LEGEND', weight: 8 },
          ]);
        } else {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'R', weight: 40 },
            { rarity: 'SR', weight: 38 },
            { rarity: 'SSR', weight: 18 },
            { rarity: 'LEGEND', weight: 4 },
          ]);
        }
      }
      const cardId = pickCardIdForRarity(rarity, cRoll);
      droppedCards.push({
        dropId: `drop_s02_${runTag}_${baseSeed.toString(36)}_${slot}_${cardId}`,
        cardId,
        rarity,
      });
    }
    return {
      zcEarned,
      firstClearBonusZc,
      blazeBonusZc,
      totalZcEarned,
      droppedCards,
    };
  }

  // PR #4: ボス『ATLAS-01』撃破報酬（500〜900 ZC ＋ 初回 +300 ZC ＋ 2個確定ドロップ・高レア保証・atlas_buster優遇）
  if (params.stageId === 'chapter1_boss_atlas') {
    let zcEarned = 500;
    switch (params.rank) {
      case 'S':
        zcEarned = 900;
        break;
      case 'A':
        zcEarned = 760;
        break;
      case 'B':
        zcEarned = 620;
        break;
      case 'C':
        zcEarned = 500;
        break;
      case 'D':
        zcEarned = 500;
        break;
    }
    const firstClearBonusZc = params.isFirstBossAtlasClear ? 300 : 0;
    const totalZcEarned = zcEarned + firstClearBonusZc;

    const droppedCards: VrPendingCardDrop[] = [];
    for (let slot = 0; slot < 2; slot += 1) {
      const rRoll = nextSeededUnit(rng);
      const cRoll = nextSeededUnit(rng);
      let rarity: VrZCardRarity;
      if (slot === 0) {
        // 1枠目は R〜SSR（Sランク時は LEGEND 排出率アップ）の高レア保証
        if (params.rank === 'S') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'R', weight: 10 },
            { rarity: 'SR', weight: 28 },
            { rarity: 'SSR', weight: 40 },
            { rarity: 'LEGEND', weight: 22 },
          ]);
        } else if (params.rank === 'A') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'R', weight: 22 },
            { rarity: 'SR', weight: 38 },
            { rarity: 'SSR', weight: 34 },
            { rarity: 'LEGEND', weight: 6 },
          ]);
        } else {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'R', weight: 38 },
            { rarity: 'SR', weight: 38 },
            { rarity: 'SSR', weight: 24 },
          ]);
        }
      } else {
        // 2枠目もボス専用高テーブル
        if (params.rank === 'S') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'R', weight: 22 },
            { rarity: 'SR', weight: 42 },
            { rarity: 'SSR', weight: 26 },
            { rarity: 'LEGEND', weight: 10 },
          ]);
        } else if (params.rank === 'A') {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'N', weight: 15 },
            { rarity: 'R', weight: 35 },
            { rarity: 'SR', weight: 35 },
            { rarity: 'SSR', weight: 15 },
          ]);
        } else {
          rarity = pickRarityFromWeights(rRoll, [
            { rarity: 'N', weight: 25 },
            { rarity: 'R', weight: 42 },
            { rarity: 'SR', weight: 25 },
            { rarity: 'SSR', weight: 8 },
          ]);
        }
      }

      // SSR 当選時はボス固有の『アトラス・バスター』を 75% で優遇排出
      const cardId: VrZCardId =
        rarity === 'SSR'
          ? cRoll < 0.75
            ? 'atlas_buster'
            : 'chrono_distortion'
          : pickCardIdForRarity(rarity, cRoll);

      droppedCards.push({
        dropId: `drop_boss_${runTag}_${baseSeed.toString(36)}_${slot}_${cardId}`,
        cardId,
        rarity,
      });
    }

    return {
      zcEarned,
      firstClearBonusZc,
      totalZcEarned,
      droppedCards,
    };
  }

  let zcEarned = 150;
  switch (params.rank) {
    case 'S':
      zcEarned = 340;
      break;
    case 'A':
      zcEarned = 260;
      break;
    case 'B':
      zcEarned = 200;
      break;
    case 'C':
      zcEarned = 150;
      break;
    case 'D':
      zcEarned = 120;
      break;
  }

  const firstClearBonusZc = params.isFirstChapter1Clear ? 120 : 0;
  const totalZcEarned = zcEarned + firstClearBonusZc;

  const droppedCards: VrPendingCardDrop[] = [];
  let dropCount = 1;
  if (params.rank === 'S' || params.rank === 'A') {
    dropCount = 2;
  } else if (params.rank === 'B') {
    dropCount = nextSeededUnit(rng) < 0.4 ? 2 : 1;
  }

  for (let slot = 0; slot < dropCount; slot += 1) {
    const rRoll = nextSeededUnit(rng);
    const cRoll = nextSeededUnit(rng);
    let rarity: VrZCardRarity;
    if (params.rank === 'S') {
      rarity =
        slot === 0
          ? pickRarityFromWeights(rRoll, [
              { rarity: 'SR', weight: 55 },
              { rarity: 'SSR', weight: 37 },
              { rarity: 'LEGEND', weight: 8 },
            ])
          : pickRarityFromWeights(rRoll, [
              { rarity: 'R', weight: 45 },
              { rarity: 'SR', weight: 43 },
              { rarity: 'SSR', weight: 10 },
              { rarity: 'LEGEND', weight: 2 },
            ]);
    } else if (params.rank === 'A') {
      rarity =
        slot === 0
          ? pickRarityFromWeights(rRoll, [
              { rarity: 'R', weight: 42 },
              { rarity: 'SR', weight: 46 },
              { rarity: 'SSR', weight: 12 },
            ])
          : pickRarityFromWeights(rRoll, [
              { rarity: 'N', weight: 40 },
              { rarity: 'R', weight: 45 },
              { rarity: 'SR', weight: 15 },
            ]);
    } else if (params.rank === 'B') {
      rarity =
        slot === 0
          ? pickRarityFromWeights(rRoll, [
              { rarity: 'N', weight: 40 },
              { rarity: 'R', weight: 48 },
              { rarity: 'SR', weight: 12 },
            ])
          : pickRarityFromWeights(rRoll, [
              { rarity: 'N', weight: 65 },
              { rarity: 'R', weight: 35 },
            ]);
    } else {
      rarity = pickRarityFromWeights(rRoll, [
        { rarity: 'N', weight: 65 },
        { rarity: 'R', weight: 35 },
      ]);
    }

    const cardId = pickCardIdForRarity(rarity, cRoll);
    droppedCards.push({
      dropId: `drop_${runTag}_${baseSeed.toString(36)}_${slot}_${cardId}`,
      cardId,
      rarity,
    });
  }

  return {
    zcEarned,
    firstClearBonusZc,
    totalZcEarned,
    droppedCards,
  };
}

/**
 * 戦闘報酬（ZC ＋ 未発行ドロップ）を経済状態へ安全に加算する純粋関数（pendingDrops 上限 40 件保護）。
 */
export function applyCombatRewardsToEconomy(
  economy: ZeroFrontierEconomyState,
  reward: VrCombatRewardGrant,
): ZeroFrontierEconomyState {
  const nextZc = Math.min(
    MAX_ZC_BALANCE,
    Math.max(0, Math.floor(economy.zc)) + Math.max(0, Math.floor(reward.totalZcEarned)),
  );
  const nextPending = economy.pendingDrops.map((d) => ({ ...d }));
  const seen = new Set<string>(nextPending.map((d) => d.dropId));
  for (
    let i = 0;
    i < reward.droppedCards.length && nextPending.length < VR_ZCARD_MAX_PENDING_DROPS;
    i += 1
  ) {
    const drop = reward.droppedCards[i];
    if (seen.has(drop.dropId)) continue;
    seen.add(drop.dropId);
    nextPending.push({ ...drop });
  }
  return {
    zc: nextZc,
    ownedCards: { ...economy.ownedCards },
    pendingDrops: nextPending,
    equippedCardIds: [...economy.equippedCardIds],
  };
}

export interface VrCardIssueSingleResult {
  readonly ok: boolean;
  readonly reason: 'ok' | 'drop_not_found' | 'insufficient_zc';
  readonly issuedCard: VrZCardDef | null;
  readonly dropId: string;
  readonly zcSpent: number;
  readonly requiredZc: number;
  readonly nextEconomy: ZeroFrontierEconomyState;
}

/**
 * 【カード発行機】未発行の暗号化データ 1 件を ZC 消費で物理 Z-カードへ発行する純粋関数。
 */
export function issueSinglePendingCard(
  economy: ZeroFrontierEconomyState,
  dropId: string,
): VrCardIssueSingleResult {
  const idx = economy.pendingDrops.findIndex((d) => d.dropId === dropId);
  if (idx < 0) {
    return {
      ok: false,
      reason: 'drop_not_found',
      issuedCard: null,
      dropId,
      zcSpent: 0,
      requiredZc: 0,
      nextEconomy: economy,
    };
  }
  const drop = economy.pendingDrops[idx];
  const cardDef = getZCardDefById(drop.cardId);
  if (!cardDef) {
    return {
      ok: false,
      reason: 'drop_not_found',
      issuedCard: null,
      dropId,
      zcSpent: 0,
      requiredZc: 0,
      nextEconomy: economy,
    };
  }
  if (economy.zc < cardDef.issueCostZc) {
    return {
      ok: false,
      reason: 'insufficient_zc',
      issuedCard: cardDef,
      dropId,
      zcSpent: 0,
      requiredZc: cardDef.issueCostZc,
      nextEconomy: economy,
    };
  }

  const nextPending = economy.pendingDrops.filter((_, i) => i !== idx);
  const nextOwned: Record<string, number> = { ...economy.ownedCards };
  nextOwned[cardDef.id] = Math.min(
    MAX_OWNED_CARD_STACK,
    (nextOwned[cardDef.id] ?? 0) + 1,
  );

  return {
    ok: true,
    reason: 'ok',
    issuedCard: cardDef,
    dropId,
    zcSpent: cardDef.issueCostZc,
    requiredZc: cardDef.issueCostZc,
    nextEconomy: {
      zc: economy.zc - cardDef.issueCostZc,
      ownedCards: nextOwned,
      pendingDrops: nextPending,
      equippedCardIds: [...economy.equippedCardIds],
    },
  };
}

export interface VrCardIssueBulkResult {
  readonly ok: boolean;
  readonly issuedCards: readonly VrZCardDef[];
  readonly totalZcSpent: number;
  readonly skippedForZcCount: number;
  readonly nextEconomy: ZeroFrontierEconomyState;
}

/**
 * 【カード発行機】N / R レアの未発行データを所持 ZC の範囲でまとめて一括発行する純粋関数。
 * SR / SSR / LEGEND は演出を楽しむため未発行のまま保持する。
 */
export function issueBulkNrPendingCards(
  economy: ZeroFrontierEconomyState,
): VrCardIssueBulkResult {
  let remainingZc = economy.zc;
  const nextOwned: Record<string, number> = { ...economy.ownedCards };
  const nextPending: VrPendingCardDrop[] = [];
  const issuedCards: VrZCardDef[] = [];
  let totalZcSpent = 0;
  let skippedForZcCount = 0;

  for (let i = 0; i < economy.pendingDrops.length; i += 1) {
    const drop = economy.pendingDrops[i];
    const def = getZCardDefById(drop.cardId);
    if (!def || (def.rarity !== 'N' && def.rarity !== 'R')) {
      nextPending.push({ ...drop });
      continue;
    }
    if (remainingZc >= def.issueCostZc) {
      remainingZc -= def.issueCostZc;
      totalZcSpent += def.issueCostZc;
      nextOwned[def.id] = Math.min(MAX_OWNED_CARD_STACK, (nextOwned[def.id] ?? 0) + 1);
      issuedCards.push(def);
    } else {
      skippedForZcCount += 1;
      nextPending.push({ ...drop });
    }
  }

  return {
    ok: issuedCards.length > 0,
    issuedCards,
    totalZcSpent,
    skippedForZcCount,
    nextEconomy: {
      zc: remainingZc,
      ownedCards: nextOwned,
      pendingDrops: nextPending,
      equippedCardIds: [...economy.equippedCardIds],
    },
  };
}

export interface VrShopCardAvailability {
  readonly purchasable: boolean;
  readonly reason: 'ok' | 'not_for_sale' | 'rank_locked';
  readonly unlockHintJa: string;
}

const HIGH_RANK_SSR_UNLOCKED: ReadonlySet<VrDiverRank> = new Set<VrDiverRank>([
  'RANK_D',
  'RANK_C',
  'RANK_B',
  'RANK_A',
  'RANK_S',
]);

/**
 * 【カードショップ】ランク・ベストスコア連動の購入解放条件を判定する純粋関数。
 * - `UNRANKED`: N のみ購入可
 * - `RANK E`: R・SR 入荷
 * - `RANK E` かつベストスコア `45,000` 以上、または `RANK D` 以上: SSR 入荷
 * - `LEGEND`: 非売品
 */
export function getShopCardAvailability(
  card: VrZCardDef,
  profile: Pick<ZeroFrontierDiverProfile, 'diverRank' | 'bestScore'>,
): VrShopCardAvailability {
  if (card.buyPriceYen === null || card.rarity === 'LEGEND') {
    return {
      purchasable: false,
      reason: 'not_for_sale',
      unlockHintJa: '非売品（Sランク勝利ドロップ限定）',
    };
  }
  if (card.rarity === 'N') {
    return { purchasable: true, reason: 'ok', unlockHintJa: '' };
  }
  if (card.rarity === 'R' || card.rarity === 'SR') {
    if (profile.diverRank !== 'UNRANKED') {
      return { purchasable: true, reason: 'ok', unlockHintJa: '' };
    }
    return {
      purchasable: false,
      reason: 'rank_locked',
      unlockHintJa: 'RANK E 昇格で入荷（セクター01初回クリア）',
    };
  }
  // SSR
  if (
    HIGH_RANK_SSR_UNLOCKED.has(profile.diverRank) ||
    (profile.diverRank === 'RANK_E' && profile.bestScore >= 45_000)
  ) {
    return { purchasable: true, reason: 'ok', unlockHintJa: '' };
  }
  return {
    purchasable: false,
    reason: 'rank_locked',
    unlockHintJa: 'RANK E ＆ ベストスコア 45,000 以上（または上位ランク）で入荷',
  };
}

export interface VrShopBuyResult {
  readonly ok: boolean;
  readonly reason:
    | 'ok'
    | 'card_not_found'
    | 'not_for_sale'
    | 'rank_locked'
    | 'insufficient_yen';
  readonly card: VrZCardDef | null;
  readonly yenSpent: number;
  readonly nextWalletBalanceYen: number;
  readonly nextEconomy: ZeroFrontierEconomyState;
}

/**
 * 【カードショップ】街の現実通貨（円）で Z-カードを購入する純粋計算関数。
 */
export function buyZCardWithYen(
  economy: ZeroFrontierEconomyState,
  cardId: VrZCardId,
  walletBalanceYen: number,
  profile: Pick<ZeroFrontierDiverProfile, 'diverRank' | 'bestScore'>,
): VrShopBuyResult {
  const safeWallet = Math.max(0, Math.floor(sanitizeNonNegativeNumber(walletBalanceYen, 0)));
  const card = getZCardDefById(cardId);
  if (!card) {
    return {
      ok: false,
      reason: 'card_not_found',
      card: null,
      yenSpent: 0,
      nextWalletBalanceYen: safeWallet,
      nextEconomy: economy,
    };
  }
  const avail = getShopCardAvailability(card, profile);
  if (!avail.purchasable || card.buyPriceYen === null) {
    return {
      ok: false,
      reason: avail.reason === 'not_for_sale' ? 'not_for_sale' : 'rank_locked',
      card,
      yenSpent: 0,
      nextWalletBalanceYen: safeWallet,
      nextEconomy: economy,
    };
  }
  if (safeWallet < card.buyPriceYen) {
    return {
      ok: false,
      reason: 'insufficient_yen',
      card,
      yenSpent: 0,
      nextWalletBalanceYen: safeWallet,
      nextEconomy: economy,
    };
  }

  const nextOwned: Record<string, number> = { ...economy.ownedCards };
  nextOwned[card.id] = Math.min(MAX_OWNED_CARD_STACK, (nextOwned[card.id] ?? 0) + 1);

  return {
    ok: true,
    reason: 'ok',
    card,
    yenSpent: card.buyPriceYen,
    nextWalletBalanceYen: safeWallet - card.buyPriceYen,
    nextEconomy: {
      zc: economy.zc,
      ownedCards: nextOwned,
      pendingDrops: economy.pendingDrops.map((d) => ({ ...d })),
      equippedCardIds: [...economy.equippedCardIds],
    },
  };
}

export interface VrShopSellResult {
  readonly ok: boolean;
  readonly reason: 'ok' | 'card_not_found' | 'not_owned';
  readonly card: VrZCardDef | null;
  readonly yenEarned: number;
  readonly autoUnequipped: boolean;
  readonly nextEconomy: ZeroFrontierEconomyState;
}

/**
 * 【カードショップ】所持物理 Z-カードを 1 枚売却して街の現実通貨（円）を得る純粋計算関数。
 * 売却後に所持枚数が 0 になったカードが装備中だった場合、自動的に装備解除する安全処理を含む。
 */
export function sellZCardForYen(
  economy: ZeroFrontierEconomyState,
  cardId: VrZCardId,
): VrShopSellResult {
  const card = getZCardDefById(cardId);
  if (!card) {
    return {
      ok: false,
      reason: 'card_not_found',
      card: null,
      yenEarned: 0,
      autoUnequipped: false,
      nextEconomy: economy,
    };
  }
  const currentCount = economy.ownedCards[card.id] ?? 0;
  if (currentCount <= 0) {
    return {
      ok: false,
      reason: 'not_owned',
      card,
      yenEarned: 0,
      autoUnequipped: false,
      nextEconomy: economy,
    };
  }

  const nextOwned: Record<string, number> = { ...economy.ownedCards };
  const remaining = currentCount - 1;
  if (remaining > 0) {
    nextOwned[card.id] = remaining;
  } else {
    delete nextOwned[card.id];
  }

  let autoUnequipped = false;
  let nextEquipped = [...economy.equippedCardIds];
  if (remaining <= 0 && nextEquipped.includes(card.id)) {
    nextEquipped = nextEquipped.filter((id) => id !== card.id);
    autoUnequipped = true;
  }

  return {
    ok: true,
    reason: 'ok',
    card,
    yenEarned: card.sellPriceYen,
    autoUnequipped,
    nextEconomy: {
      zc: economy.zc,
      ownedCards: nextOwned,
      pendingDrops: economy.pendingDrops.map((d) => ({ ...d })),
      equippedCardIds: nextEquipped,
    },
  };
}

export interface VrCardEquipToggleResult {
  readonly ok: boolean;
  readonly equipped: boolean;
  readonly reason:
    | 'equipped'
    | 'unequipped'
    | 'card_not_found'
    | 'not_owned'
    | 'slot_limit_reached';
  readonly slotLimit: number;
  readonly nextEconomy: ZeroFrontierEconomyState;
}

/**
 * 【カード装備】Z-カードの装備／解除をトグルする純粋関数（重複装備不可・ランク別枠上限厳守）。
 */
export function toggleEquipZCard(
  economy: ZeroFrontierEconomyState,
  cardId: VrZCardId,
  diverRank: VrDiverRank,
): VrCardEquipToggleResult {
  const slotLimit = getZCardEquipSlotLimit(diverRank);
  const card = getZCardDefById(cardId);
  if (!card) {
    return {
      ok: false,
      equipped: false,
      reason: 'card_not_found',
      slotLimit,
      nextEconomy: economy,
    };
  }

  const alreadyEquipped = economy.equippedCardIds.includes(card.id);
  if (alreadyEquipped) {
    return {
      ok: true,
      equipped: false,
      reason: 'unequipped',
      slotLimit,
      nextEconomy: {
        zc: economy.zc,
        ownedCards: { ...economy.ownedCards },
        pendingDrops: economy.pendingDrops.map((d) => ({ ...d })),
        equippedCardIds: economy.equippedCardIds.filter((id) => id !== card.id),
      },
    };
  }

  if ((economy.ownedCards[card.id] ?? 0) <= 0) {
    return {
      ok: false,
      equipped: false,
      reason: 'not_owned',
      slotLimit,
      nextEconomy: economy,
    };
  }

  if (economy.equippedCardIds.length >= slotLimit) {
    return {
      ok: false,
      equipped: false,
      reason: 'slot_limit_reached',
      slotLimit,
      nextEconomy: economy,
    };
  }

  return {
    ok: true,
    equipped: true,
    reason: 'equipped',
    slotLimit,
    nextEconomy: {
      zc: economy.zc,
      ownedCards: { ...economy.ownedCards },
      pendingDrops: economy.pendingDrops.map((d) => ({ ...d })),
      equippedCardIds: [...economy.equippedCardIds, card.id],
    },
  };
}

// =============================================================================
// PR #4 (PHASE-7-ZF3-BOSS-ATLAS01): 4.5m四脚重装甲ボス『ATLAS-01』純粋ロジック
// - 解放判定・装甲ゲージ＆BREAK(5.0s / 2.0x)・HP50%以下フェーズ2移行・3大攻撃選択・熱線スイープ角度同期
// =============================================================================

/**
 * ボス戦『ATLAS-01』の解放条件を判定する純粋関数。
 * `RANK E` 以上（セクター01模擬戦を 1 回クリア済み）で解放。
 */
export function isBossAtlasUnlocked(
  profile: Pick<ZeroFrontierDiverProfile, 'diverRank' | 'clearCount'>,
  chapter1Cleared = false,
): boolean {
  if (profile.diverRank !== 'UNRANKED') {
    return true;
  }
  if (profile.clearCount > 0 || chapter1Cleared) {
    return true;
  }
  return false;
}

export interface VrBossAtlasLogicState {
  readonly hp: number;
  readonly maxHp: number;
  readonly armor: number;
  readonly maxArmor: number;
  readonly isBroken: boolean;
  readonly breakRemainingSec: number;
  readonly phase: VrBossPhase;
  readonly phase2Triggered: boolean;
  readonly lastAttack: VrBossAttackKind | null;
  readonly attackCount: number;
  readonly defeated: boolean;
}

export function createInitialBossAtlasState(
  maxHp: number = VR_BOSS_ATLAS_CONSTANTS.MAX_HP,
  maxArmor: number = VR_BOSS_ATLAS_CONSTANTS.MAX_ARMOR,
): VrBossAtlasLogicState {
  const safeHp = Math.max(1, Math.round(sanitizeNonNegativeNumber(maxHp, VR_BOSS_ATLAS_CONSTANTS.MAX_HP)));
  const safeArmor = Math.max(1, Math.round(sanitizeNonNegativeNumber(maxArmor, VR_BOSS_ATLAS_CONSTANTS.MAX_ARMOR)));
  return {
    hp: safeHp,
    maxHp: safeHp,
    armor: safeArmor,
    maxArmor: safeArmor,
    isBroken: false,
    breakRemainingSec: 0,
    phase: 1,
    phase2Triggered: false,
    lastAttack: null,
    attackCount: 0,
    defeated: false,
  };
}

export interface VrBossAtlasDamageInput {
  readonly rawHpDamage: number;
  readonly armorDamage: number;
}

export interface VrBossAtlasDamageResult {
  readonly nextState: VrBossAtlasLogicState;
  readonly appliedHpDamage: number;
  readonly appliedArmorDamage: number;
  readonly damageMultiplier: number;
  readonly breakTriggered: boolean;
  readonly phase2JustEntered: boolean;
  readonly defeatedNow: boolean;
}

/**
 * ATLAS-01 への HP＆装甲ダメージ適用を純粋計算する。
 * - 通常時: 被ダメージ 0.70 倍
 * - `BREAK!` 中: 被ダメージ 2.0 倍
 * - 装甲が 0 到達で `BREAK!`（5.0 秒間）発動
 * - HP 50% 以下到達でフェーズ 2（攻撃テンポ短縮＆ミサイル 4 発）へ移行
 */
export function applyBossAtlasDamage(
  state: VrBossAtlasLogicState,
  input: VrBossAtlasDamageInput,
): VrBossAtlasDamageResult {
  if (state.defeated || state.hp <= 0) {
    return {
      nextState: state,
      appliedHpDamage: 0,
      appliedArmorDamage: 0,
      damageMultiplier: state.isBroken
        ? VR_BOSS_ATLAS_CONSTANTS.BREAK_DAMAGE_MULT
        : VR_BOSS_ATLAS_CONSTANTS.NORMAL_DAMAGE_MULT,
      breakTriggered: false,
      phase2JustEntered: false,
      defeatedNow: false,
    };
  }

  const damageMultiplier = state.isBroken
    ? VR_BOSS_ATLAS_CONSTANTS.BREAK_DAMAGE_MULT
    : VR_BOSS_ATLAS_CONSTANTS.NORMAL_DAMAGE_MULT;

  const rawHp = sanitizeNonNegativeNumber(input.rawHpDamage, 0);
  const appliedHpDamage =
    rawHp > 0 ? Math.max(1, Math.round(rawHp * damageMultiplier)) : 0;
  const nextHp = Math.max(0, state.hp - appliedHpDamage);
  const defeatedNow = nextHp <= 0;

  let nextArmor = state.armor;
  let appliedArmorDamage = 0;
  let nextIsBroken = state.isBroken;
  let nextBreakRemainingSec = state.breakRemainingSec;
  let breakTriggered = false;

  if (!defeatedNow && !state.isBroken) {
    const rawArmor = Math.round(sanitizeNonNegativeNumber(input.armorDamage, 0));
    if (rawArmor > 0) {
      nextArmor = Math.max(0, state.armor - rawArmor);
      appliedArmorDamage = state.armor - nextArmor;
      if (nextArmor <= 0) {
        nextIsBroken = true;
        nextBreakRemainingSec = VR_BOSS_ATLAS_CONSTANTS.BREAK_DURATION_SEC;
        breakTriggered = true;
      }
    }
  }

  let nextPhase: VrBossPhase = state.phase;
  let nextPhase2Triggered = state.phase2Triggered;
  let phase2JustEntered = false;
  if (
    !defeatedNow &&
    !state.phase2Triggered &&
    nextHp <= state.maxHp * VR_BOSS_ATLAS_CONSTANTS.PHASE2_HP_RATIO + FLOAT_EPS
  ) {
    nextPhase = 2;
    nextPhase2Triggered = true;
    phase2JustEntered = true;
  }

  return {
    nextState: {
      ...state,
      hp: nextHp,
      armor: nextArmor,
      isBroken: defeatedNow ? false : nextIsBroken,
      breakRemainingSec: defeatedNow ? 0 : nextBreakRemainingSec,
      phase: nextPhase,
      phase2Triggered: nextPhase2Triggered,
      defeated: defeatedNow,
    },
    appliedHpDamage,
    appliedArmorDamage,
    damageMultiplier,
    breakTriggered,
    phase2JustEntered,
    defeatedNow,
  };
}

export interface VrBossAtlasStepResult {
  readonly nextState: VrBossAtlasLogicState;
  readonly recoveredFromBreak: boolean;
}

/**
 * ATLAS-01 の `BREAK!` 5.0 秒間カウントダウンと装甲全回復復帰を純粋計算する。
 */
export function stepBossAtlasState(
  state: VrBossAtlasLogicState,
  dtSec: number,
): VrBossAtlasStepResult {
  if (
    state.defeated ||
    !state.isBroken ||
    typeof dtSec !== 'number' ||
    !Number.isFinite(dtSec) ||
    dtSec <= 0
  ) {
    return { nextState: state, recoveredFromBreak: false };
  }

  const safeDt = Math.min(dtSec, VR_COMBAT_CONSTANTS.MAX_DT_SEC);
  const nextRem = state.breakRemainingSec - safeDt;
  if (nextRem > FLOAT_EPS) {
    return {
      nextState: {
        ...state,
        breakRemainingSec: Math.max(0, nextRem),
      },
      recoveredFromBreak: false,
    };
  }

  return {
    nextState: {
      ...state,
      armor: state.maxArmor,
      isBroken: false,
      breakRemainingSec: 0,
    },
    recoveredFromBreak: true,
  };
}

export interface VrBossAtlasAttackSelection {
  readonly attack: VrBossAttackKind;
  readonly telegraphChargeSec: number;
  readonly cooldownAfterSec: number;
  readonly missileCount: number;
}

const BOSS_ATTACK_CYCLE: readonly VrBossAttackKind[] = [
  'laser_sweep',
  'quad_slam',
  'missile_barrage',
] as const;

/**
 * ATLAS-01 の 3 大攻撃（熱線スイープ・四脚プレス・ミサイル斉射）を距離・フェーズ・直前攻撃から決定論的に選択する純粋関数。
 * - 同一攻撃の連続選出を禁止し、距離に応じて最適なパターンを織り交ぜる。
 * - フェーズ 2 では予兆・クールダウンを短縮し、ミサイル斉射を 3 発 → 4 発へ強化する。
 */
export function selectNextBossAtlasAttack(params: {
  readonly phase: VrBossPhase;
  readonly distanceToPlayerM: number;
  readonly lastAttack: VrBossAttackKind | null;
  readonly attackIndex: number;
  readonly tempoScale?: number;
}): VrBossAtlasAttackSelection {
  const safeDist = sanitizeNonNegativeNumber(params.distanceToPlayerM, 10);
  const idx = Math.abs(Math.floor(params.attackIndex)) % BOSS_ATTACK_CYCLE.length;
  const rawTempo = params.tempoScale;
  const safeTempo =
    typeof rawTempo === 'number' && Number.isFinite(rawTempo) && rawTempo > 0.25
      ? Math.min(2.0, rawTempo)
      : 1.0;
  let chosen: VrBossAttackKind;

  if (params.lastAttack === null) {
    // 初手は距離が近ければ四脚プレス、それ以外は象徴的な熱線スイープ
    chosen = safeDist <= 7.5 ? 'quad_slam' : 'laser_sweep';
  } else if (safeDist <= 8.2 && params.lastAttack !== 'quad_slam') {
    chosen = 'quad_slam';
  } else if (safeDist >= 14.5 && params.lastAttack !== 'missile_barrage') {
    chosen = idx % 2 === 0 ? 'missile_barrage' : 'laser_sweep';
    if (chosen === params.lastAttack) {
      chosen = 'missile_barrage';
    }
  } else {
    // 3大攻撃をバランスよくローテーション（連続回避）
    const candidate = BOSS_ATTACK_CYCLE[idx];
    if (candidate !== params.lastAttack) {
      chosen = candidate;
    } else {
      chosen = BOSS_ATTACK_CYCLE[(idx + 1) % BOSS_ATTACK_CYCLE.length];
    }
  }

  const isPhase2 = params.phase === 2;
  const baseChargeSec =
    chosen === 'laser_sweep'
      ? isPhase2
        ? VR_BOSS_ATLAS_CONSTANTS.LASER_TELEGRAPH_CHARGE_P2_SEC
        : VR_BOSS_ATLAS_CONSTANTS.LASER_TELEGRAPH_CHARGE_P1_SEC
      : chosen === 'quad_slam'
        ? isPhase2
          ? VR_BOSS_ATLAS_CONSTANTS.SLAM_TELEGRAPH_CHARGE_P2_SEC
          : VR_BOSS_ATLAS_CONSTANTS.SLAM_TELEGRAPH_CHARGE_P1_SEC
        : VR_BOSS_ATLAS_CONSTANTS.MISSILE_IMPACT_DELAY_SEC;
  const baseCooldownSec = isPhase2 ? 1.35 : 2.1;

  const telegraphChargeSec =
    safeTempo === 1.0
      ? baseChargeSec
      : Math.max(0.68, Math.round((baseChargeSec / safeTempo) * 100) / 100);
  const cooldownAfterSec =
    safeTempo === 1.0
      ? baseCooldownSec
      : Math.max(0.95, Math.round((baseCooldownSec / safeTempo) * 100) / 100);

  return {
    attack: chosen,
    telegraphChargeSec,
    cooldownAfterSec,
    missileCount: isPhase2
      ? VR_BOSS_ATLAS_CONSTANTS.MISSILE_COUNT_P2
      : VR_BOSS_ATLAS_CONSTANTS.MISSILE_COUNT_P1,
  };
}

export interface VrBossLaserSweepEval {
  readonly beamActive: boolean;
  readonly sweepProgress01: number;
  readonly beamYawRad: number;
}

/**
 * `Attack_Laser` モーションの正規化位相（0.0〜1.0）から、
 * 薙ぎ払い区間（`0.30〜0.78`）のアクティブ判定および左→右掃射角度を算出する純粋関数。
 */
export function computeBossAtlasLaserSweepState(
  normalizedClipTime01: number,
  centerYawRad: number,
  halfAngleRad: number = VR_BOSS_ATLAS_CONSTANTS.LASER_HALF_ANGLE_RAD,
): VrBossLaserSweepEval {
  const t = Number.isFinite(normalizedClipTime01) ? normalizedClipTime01 : 0;
  const start = VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_START_NORM;
  const end = VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_END_NORM;
  if (t < start - FLOAT_EPS || t > end + FLOAT_EPS) {
    return {
      beamActive: false,
      sweepProgress01: t < start ? 0 : 1,
      beamYawRad: centerYawRad + (t < start ? halfAngleRad : -halfAngleRad),
    };
  }
  const progress01 = Math.max(0, Math.min(1, (t - start) / Math.max(0.01, end - start)));
  // 左 (+halfAngle) から右 (-halfAngle) へ滑らかに掃射
  const beamYawRad = centerYawRad + halfAngleRad * (1 - 2 * progress01);
  return {
    beamActive: true,
    sweepProgress01: progress01,
    beamYawRad,
  };
}

// =============================================================================
// PR #5 (PHASE-8-ZF4A-CYBER-TAKESHIBA-STAGE):
// マルチステージ定義（第1章ラボ ⇔ 第2章電脳竹芝 76m×56m）・遮蔽モノリス衝突＆2D射線遮断・
// 戦術ブーストパッド 4基純粋ロジック・FOV合成・RANK D 解放判定
// =============================================================================

const SECTOR02_MONOLITH_WIDTH_X = 3.2;
const SECTOR02_MONOLITH_DEPTH_Z = 1.4;
const SECTOR02_MONOLITH_RADIUS_M = Math.hypot(
  SECTOR02_MONOLITH_WIDTH_X * 0.5,
  SECTOR02_MONOLITH_DEPTH_Z * 0.5,
);

/**
 * 第2章 電脳竹芝ベイサイド 主ビル棟 6棟（旧モノリス6基の衝突・射線遮断フットプリント完全同期、高さ 9.5m〜15.5m）。
 * プレイヤー移動・敵移動・弾丸着弾・狙撃レーザー遮断・カメラ壁めり込み回避で単一ソース共用する。
 */
export const SECTOR02_COVER_MONOLITHS: readonly VrCoverMonolithSpec[] = [
  {
    id: 's02_monolith_fl',
    x: -11.5,
    z: 8.5,
    widthX: SECTOR02_MONOLITH_WIDTH_X,
    depthZ: SECTOR02_MONOLITH_DEPTH_Z,
    heightY: 10.5,
    radiusM: SECTOR02_MONOLITH_RADIUS_M,
  },
  {
    id: 's02_monolith_fr',
    x: 11.5,
    z: 8.5,
    widthX: SECTOR02_MONOLITH_WIDTH_X,
    depthZ: SECTOR02_MONOLITH_DEPTH_Z,
    heightY: 12.0,
    radiusM: SECTOR02_MONOLITH_RADIUS_M,
  },
  {
    id: 's02_monolith_ml',
    x: -22.5,
    z: -2.0,
    widthX: SECTOR02_MONOLITH_WIDTH_X,
    depthZ: SECTOR02_MONOLITH_DEPTH_Z,
    heightY: 15.5,
    radiusM: SECTOR02_MONOLITH_RADIUS_M,
  },
  {
    id: 's02_monolith_mr',
    x: 22.5,
    z: -2.0,
    widthX: SECTOR02_MONOLITH_WIDTH_X,
    depthZ: SECTOR02_MONOLITH_DEPTH_Z,
    heightY: 14.0,
    radiusM: SECTOR02_MONOLITH_RADIUS_M,
  },
  {
    id: 's02_monolith_nl',
    x: -11.5,
    z: -13.5,
    widthX: SECTOR02_MONOLITH_WIDTH_X,
    depthZ: SECTOR02_MONOLITH_DEPTH_Z,
    heightY: 9.5,
    radiusM: SECTOR02_MONOLITH_RADIUS_M,
  },
  {
    id: 's02_monolith_nr',
    x: 11.5,
    z: -13.5,
    widthX: SECTOR02_MONOLITH_WIDTH_X,
    depthZ: SECTOR02_MONOLITH_DEPTH_Z,
    heightY: 11.5,
    radiusM: SECTOR02_MONOLITH_RADIUS_M,
  },
] as const;

/**
 * 第2章 電脳竹芝ベイサイド 戦術ブーストパッド 4基（アリーナ四方の広域疾走ルート配置）。
 */
export const SECTOR02_BOOST_PADS: readonly VrBoostPadSpec[] = [
  {
    id: 's02_boost_sw',
    x: -20.0,
    z: 14.0,
    triggerRadiusM: VR_BOOST_PAD_CONSTANTS.TRIGGER_RADIUS_M,
    cooldownSec: VR_BOOST_PAD_CONSTANTS.PAD_COOLDOWN_SEC,
  },
  {
    id: 's02_boost_se',
    x: 20.0,
    z: 14.0,
    triggerRadiusM: VR_BOOST_PAD_CONSTANTS.TRIGGER_RADIUS_M,
    cooldownSec: VR_BOOST_PAD_CONSTANTS.PAD_COOLDOWN_SEC,
  },
  {
    id: 's02_boost_nw',
    x: -20.0,
    z: -16.0,
    triggerRadiusM: VR_BOOST_PAD_CONSTANTS.TRIGGER_RADIUS_M,
    cooldownSec: VR_BOOST_PAD_CONSTANTS.PAD_COOLDOWN_SEC,
  },
  {
    id: 's02_boost_ne',
    x: 20.0,
    z: -16.0,
    triggerRadiusM: VR_BOOST_PAD_CONSTANTS.TRIGGER_RADIUS_M,
    cooldownSec: VR_BOOST_PAD_CONSTANTS.PAD_COOLDOWN_SEC,
  },
] as const;

/**
 * マルチステージ純粋アリーナ定義テーブル（第1章ラボ ⇔ 第2章電脳竹芝 76m×56m）。
 */
export const VR_STAGE_ARENA_DEFINITIONS: Readonly<
  Record<VrArenaEnvironmentId, VrStageArenaDefinition>
> = {
  sector01_lab: {
    id: 'sector01_lab',
    shape: 'circle',
    floorY: VR_STAGE_CONFIG.floorY,
    minX: VR_STAGE_CONFIG.worldBounds.minX,
    maxX: VR_STAGE_CONFIG.worldBounds.maxX,
    minZ: VR_STAGE_CONFIG.worldBounds.minZ,
    maxZ: VR_STAGE_CONFIG.worldBounds.maxZ,
    innerWalkableRadiusM: VR_STAGE_CONFIG.innerWalkableRadiusM,
    enemyMaxRadiusM: 18.6,
    centralTerminalRadiusM: 3.45,
    hasCentralTerminal: true,
    spawnPose: {
      x: VR_STAGE_CONFIG.spawnPose.x,
      y: VR_STAGE_CONFIG.spawnPose.y,
      z: VR_STAGE_CONFIG.spawnPose.z,
      yaw: VR_STAGE_CONFIG.spawnPose.yaw,
    },
    monoliths: [],
    boostPads: [],
  },
  sector02_cyber_takeshiba: {
    id: 'sector02_cyber_takeshiba',
    shape: 'rect',
    floorY: 0.0,
    minX: -38.0,
    maxX: 38.0,
    minZ: -28.0,
    maxZ: 28.0,
    innerWalkableRadiusM: 38.0,
    enemyMaxRadiusM: 36.5,
    centralTerminalRadiusM: 0,
    hasCentralTerminal: false,
    spawnPose: {
      x: 0.0,
      y: 0.0,
      z: 22.0,
      yaw: Math.PI,
    },
    monoliths: SECTOR02_COVER_MONOLITHS,
    boostPads: SECTOR02_BOOST_PADS,
  },
} as const;

export function getStageArenaDefinition(
  stageId: VrStageId | VrArenaEnvironmentId | null,
): VrStageArenaDefinition {
  if (stageId === 'sector02_cyber_takeshiba') {
    return VR_STAGE_ARENA_DEFINITIONS.sector02_cyber_takeshiba;
  }
  return VR_STAGE_ARENA_DEFINITIONS.sector01_lab;
}

/**
 * 2D 円エンティティ `(x, z, radiusM)` と遮蔽モノリス AABB 配列との水平押し出し衝突解決（純粋関数）。
 */
export function resolveCircleMonoliths2D(
  x: number,
  z: number,
  radiusM: number,
  monoliths: readonly VrCoverMonolithSpec[],
): { readonly x: number; readonly z: number; readonly collided: boolean } {
  let px = Number.isFinite(x) ? x : 0;
  let pz = Number.isFinite(z) ? z : 0;
  const r = Math.max(0, sanitizeNonNegativeNumber(radiusM, 0));
  let collided = false;

  for (let i = 0; i < monoliths.length; i += 1) {
    const m = monoliths[i];
    const halfW = m.widthX * 0.5;
    const halfD = m.depthZ * 0.5;
    const minX = m.x - halfW;
    const maxX = m.x + halfW;
    const minZ = m.z - halfD;
    const maxZ = m.z + halfD;

    const closestX = px < minX ? minX : px > maxX ? maxX : px;
    const closestZ = pz < minZ ? minZ : pz > maxZ ? maxZ : pz;
    const dx = px - closestX;
    const dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq > 1e-10) {
      if (distSq < r * r) {
        const dist = Math.sqrt(distSq);
        const push = r - dist;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
        collided = true;
      }
    } else {
      // エンティティ中心がモノリス AABB 内部にある場合は最短面方向へ押し出す
      const penLeft = px - minX;
      const penRight = maxX - px;
      const penTop = pz - minZ;
      const penBottom = maxZ - pz;
      const minPen = Math.min(penLeft, penRight, penTop, penBottom);
      if (minPen === penLeft) {
        px = minX - r;
      } else if (minPen === penRight) {
        px = maxX + r;
      } else if (minPen === penTop) {
        pz = minZ - r;
      } else {
        pz = maxZ + r;
      }
      collided = true;
    }
  }

  return { x: px, z: pz, collided };
}

/**
 * プレイヤーまたは敵の水平座標 `(x, z)` を現在ステージのアリーナ境界および遮蔽モノリス外へクランプする純粋関数。
 */
export function clampPositionToStageArena(
  x: number,
  z: number,
  entityRadiusM: number,
  arenaDef: VrStageArenaDefinition,
  options?: { readonly isEnemy?: boolean },
): { readonly x: number; readonly z: number; readonly clamped: boolean } {
  const startX = Number.isFinite(x) ? x : 0;
  const startZ = Number.isFinite(z) ? z : 0;
  const safeR = Math.max(0, sanitizeNonNegativeNumber(entityRadiusM, 0));

  let px = startX;
  let pz = startZ;
  let clamped = false;

  if (arenaDef.monoliths.length > 0) {
    const monoRes = resolveCircleMonoliths2D(px, pz, safeR, arenaDef.monoliths);
    px = monoRes.x;
    pz = monoRes.z;
    if (monoRes.collided) {
      clamped = true;
    }
  }

  if (arenaDef.shape === 'rect') {
    const loX = arenaDef.minX + safeR;
    const hiX = arenaDef.maxX - safeR;
    const loZ = arenaDef.minZ + safeR;
    const hiZ = arenaDef.maxZ - safeR;
    if (px < loX) {
      px = loX;
      clamped = true;
    } else if (px > hiX) {
      px = hiX;
      clamped = true;
    }
    if (pz < loZ) {
      pz = loZ;
      clamped = true;
    } else if (pz > hiZ) {
      pz = hiZ;
      clamped = true;
    }
    return { x: px, z: pz, clamped };
  }

  // 円形アリーナ（第1章ラボ互換）
  if (arenaDef.centralTerminalRadiusM > FLOAT_EPS && options?.isEnemy) {
    const rSq = px * px + pz * pz;
    const minR = arenaDef.centralTerminalRadiusM;
    if (rSq < minR * minR) {
      const r = Math.sqrt(rSq);
      if (r > 0.001) {
        const s = minR / r;
        px *= s;
        pz *= s;
      } else {
        px = 0;
        pz = -minR;
      }
      clamped = true;
    }
  }

  const maxR = options?.isEnemy
    ? arenaDef.enemyMaxRadiusM
    : Math.max(0.1, arenaDef.innerWalkableRadiusM - safeR);
  const rSq = px * px + pz * pz;
  if (rSq > maxR * maxR) {
    const r = Math.sqrt(rSq);
    const s = maxR / r;
    px *= s;
    pz *= s;
    clamped = true;
  }

  return { x: px, z: pz, clamped };
}

/**
 * 2D 線分 `(x1, z1) -> (x2, z2)` と遮蔽モノリス群の最初の交点を高速スラブ法で算出する純粋関数。
 * - 通常の敵弾／プレイヤー弾の遮蔽着弾判定および PR #6 狙撃レーザー遮断でそのまま共用できる。
 */
export function intersectSegmentWithMonoliths2D(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  monoliths: readonly VrCoverMonolithSpec[],
  paddingM = 0,
): VrSegmentMonolithHit {
  const sx = Number.isFinite(x1) ? x1 : 0;
  const sz = Number.isFinite(z1) ? z1 : 0;
  const ex = Number.isFinite(x2) ? x2 : sx;
  const ez = Number.isFinite(z2) ? z2 : sz;
  const dx = ex - sx;
  const dz = ez - sz;
  const segLen = Math.hypot(dx, dz);

  if (monoliths.length === 0) {
    return {
      hit: false,
      monolithId: null,
      hitX: ex,
      hitZ: ez,
      t: 1,
      distanceM: segLen,
      normalX: 0,
      normalZ: 0,
    };
  }

  const pad = Math.max(0, sanitizeNonNegativeNumber(paddingM, 0));
  let bestT = Infinity;
  let bestId: string | null = null;
  let bestNx = 0;
  let bestNz = 0;

  for (let i = 0; i < monoliths.length; i += 1) {
    const m = monoliths[i];
    const minX = m.x - m.widthX * 0.5 - pad;
    const maxX = m.x + m.widthX * 0.5 + pad;
    const minZ = m.z - m.depthZ * 0.5 - pad;
    const maxZ = m.z + m.depthZ * 0.5 + pad;

    let tMin = 0;
    let tMax = 1;
    let enterNx = 0;
    let enterNz = 0;

    if (Math.abs(dx) <= 1e-10) {
      if (sx < minX || sx > maxX) continue;
    } else {
      const invDx = 1 / dx;
      let t1 = (minX - sx) * invDx;
      let t2 = (maxX - sx) * invDx;
      let nxCandidate = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nxCandidate = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        enterNx = nxCandidate;
        enterNz = 0;
      }
      if (t2 < tMax) {
        tMax = t2;
      }
      if (tMin > tMax) continue;
    }

    if (Math.abs(dz) <= 1e-10) {
      if (sz < minZ || sz > maxZ) continue;
    } else {
      const invDz = 1 / dz;
      let t1 = (minZ - sz) * invDz;
      let t2 = (maxZ - sz) * invDz;
      let nzCandidate = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nzCandidate = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        enterNx = 0;
        enterNz = nzCandidate;
      }
      if (t2 < tMax) {
        tMax = t2;
      }
      if (tMin > tMax) continue;
    }

    if (tMin <= tMax && tMin >= 0 && tMin <= 1 && tMin < bestT) {
      bestT = tMin;
      bestId = m.id;
      if (enterNx === 0 && enterNz === 0) {
        // 始点がモノリス内部にある場合は最短外向き法線を設定
        const penL = Math.abs(sx - minX);
        const penR = Math.abs(maxX - sx);
        const penT = Math.abs(sz - minZ);
        const penB = Math.abs(maxZ - sz);
        const minPen = Math.min(penL, penR, penT, penB);
        if (minPen === penL) {
          bestNx = -1;
          bestNz = 0;
        } else if (minPen === penR) {
          bestNx = 1;
          bestNz = 0;
        } else if (minPen === penT) {
          bestNx = 0;
          bestNz = -1;
        } else {
          bestNx = 0;
          bestNz = 1;
        }
      } else {
        bestNx = enterNx;
        bestNz = enterNz;
      }
    }
  }

  if (bestId === null || !Number.isFinite(bestT)) {
    return {
      hit: false,
      monolithId: null,
      hitX: ex,
      hitZ: ez,
      t: 1,
      distanceM: segLen,
      normalX: 0,
      normalZ: 0,
    };
  }

  return {
    hit: true,
    monolithId: bestId,
    hitX: sx + dx * bestT,
    hitZ: sz + dz * bestT,
    t: bestT,
    distanceM: segLen * bestT,
    normalX: bestNx,
    normalZ: bestNz,
  };
}

export function createInitialBoostPadRuntimeStates(
  pads: readonly VrBoostPadSpec[],
): VrBoostPadRuntimeState[] {
  return pads.map((pad) => ({
    id: pad.id,
    cooldownRemainingSec: 0,
    ready: true,
    justActivatedPulse01: 0,
  }));
}

export function createInitialBoostBuffState(): VrBoostBuffState {
  return {
    speedRemainingSec: 0,
    dodgeCooldownRemainingSec: 0,
    activeElapsedSec: 0,
    lastEnergyGained: 0,
    activationCount: 0,
  };
}

export interface VrBoostPadStepResult {
  readonly triggered: boolean;
  readonly triggeredPadId: string | null;
  readonly energyGained: number;
  readonly isFirstActivation: boolean;
  readonly nextPadStates: readonly VrBoostPadRuntimeState[];
  readonly nextBuffState: VrBoostBuffState;
}

/**
 * 戦術ブーストパッド 4基のクールダウン進行・踏破発動・バフタイマー更新を純粋計算する。
 * - 発動条件: 待機完了 (`ready`) かつ距離 `<= triggerRadiusM (2.2m)`。
 * - 効果: 速度 1.55x (3.5s) / エネルギー +20 (上限 maxEnergy) / 回避CD 0.65x (2.5s) / パッド個別CD 7.0s。
 */
export function stepBoostPadsAndBuff(params: {
  readonly dtSec: number;
  readonly playerX: number;
  readonly playerZ: number;
  readonly pads: readonly VrBoostPadSpec[];
  readonly padStates: readonly VrBoostPadRuntimeState[];
  readonly buffState: VrBoostBuffState;
  readonly currentEnergy: number;
  readonly maxEnergy?: number;
}): VrBoostPadStepResult {
  const safeDt =
    typeof params.dtSec === 'number' && Number.isFinite(params.dtSec) && params.dtSec > 0
      ? Math.min(params.dtSec, VR_COMBAT_CONSTANTS.MAX_DT_SEC)
      : 0;
  const px = Number.isFinite(params.playerX) ? params.playerX : 0;
  const pz = Number.isFinite(params.playerZ) ? params.playerZ : 0;
  const maxEnergy = Math.max(
    1,
    sanitizeNonNegativeNumber(
      params.maxEnergy ?? VR_COMBAT_CONSTANTS.PLAYER_MAX_ENERGY,
      VR_COMBAT_CONSTANTS.PLAYER_MAX_ENERGY,
    ),
  );
  const curEnergy = Math.max(
    0,
    Math.min(maxEnergy, sanitizeNonNegativeNumber(params.currentEnergy, 0)),
  );

  let speedRem = Math.max(0, params.buffState.speedRemainingSec - safeDt);
  let dodgeCdRem = Math.max(0, params.buffState.dodgeCooldownRemainingSec - safeDt);
  let activeElapsed =
    speedRem > FLOAT_EPS ? params.buffState.activeElapsedSec + safeDt : 0;
  let lastEnergyGained =
    speedRem > FLOAT_EPS ? params.buffState.lastEnergyGained : 0;
  let activationCount = params.buffState.activationCount;

  let triggered = false;
  let triggeredPadId: string | null = null;
  let energyGained = 0;

  const nextPadStates: VrBoostPadRuntimeState[] = [];
  for (let i = 0; i < params.pads.length; i += 1) {
    const pad = params.pads[i];
    const prev = params.padStates[i];
    let cd = prev ? Math.max(0, prev.cooldownRemainingSec - safeDt) : 0;
    let pulse = prev ? Math.max(0, prev.justActivatedPulse01 - safeDt * 2.2) : 0;
    let ready = cd <= FLOAT_EPS;

    if (!triggered && ready) {
      const dist = Math.hypot(px - pad.x, pz - pad.z);
      if (dist <= pad.triggerRadiusM + FLOAT_EPS) {
        triggered = true;
        triggeredPadId = pad.id;
        cd = pad.cooldownSec;
        ready = false;
        pulse = 1.0;

        speedRem = VR_BOOST_PAD_CONSTANTS.SPEED_DURATION_SEC;
        dodgeCdRem = VR_BOOST_PAD_CONSTANTS.DODGE_COOLDOWN_DURATION_SEC;
        activeElapsed = 0;
        energyGained = Math.min(
          maxEnergy,
          curEnergy + VR_BOOST_PAD_CONSTANTS.ENERGY_GAIN,
        ) - curEnergy;
        lastEnergyGained = VR_BOOST_PAD_CONSTANTS.ENERGY_GAIN;
        activationCount += 1;
      }
    }

    nextPadStates.push({
      id: pad.id,
      cooldownRemainingSec: ready ? 0 : cd,
      ready,
      justActivatedPulse01: pulse,
    });
  }

  return {
    triggered,
    triggeredPadId,
    energyGained,
    isFirstActivation: triggered && activationCount === 1,
    nextPadStates,
    nextBuffState: {
      speedRemainingSec: speedRem,
      dodgeCooldownRemainingSec: dodgeCdRem,
      activeElapsedSec: activeElapsed,
      lastEnergyGained,
      activationCount,
    },
  };
}

/**
 * 戦術ブーストパッド発動中の回避ステップクールダウン倍率（発動中 0.65x / 通常 1.0x）を返す純粋関数。
 */
export function computeDodgeCooldownScale(
  boostDodgeCdRemainingSec: number,
): number {
  if (
    typeof boostDodgeCdRemainingSec === 'number' &&
    Number.isFinite(boostDodgeCdRemainingSec) &&
    boostDodgeCdRemainingSec > FLOAT_EPS
  ) {
    return VR_BOOST_PAD_CONSTANTS.DODGE_COOLDOWN_SCALE;
  }
  return 1.0;
}

/**
 * 戦術ブーストパッド発動中の滑らかなスピード FOV オフセット（+4.5° / 低刺激 +2.2°、終了時 0°）を算出する純粋関数。
 */
export function computeBoostPadFovOffsetDeg(
  boostSpeedRemainingSec: number,
  boostElapsedSec: number,
  lowStimulus = false,
): number {
  if (
    typeof boostSpeedRemainingSec !== 'number' ||
    !Number.isFinite(boostSpeedRemainingSec) ||
    boostSpeedRemainingSec <= FLOAT_EPS
  ) {
    return 0;
  }
  const maxDeg = lowStimulus
    ? VR_BOOST_PAD_CONSTANTS.FOV_OFFSET_LOW_STIM_DEG
    : VR_BOOST_PAD_CONSTANTS.FOV_OFFSET_MAX_DEG;
  const elapsed = Math.max(0, sanitizeNonNegativeNumber(boostElapsedSec, 0));
  const rampIn =
    elapsed < VR_BOOST_PAD_CONSTANTS.FOV_RAMP_IN_SEC
      ? elapsed / VR_BOOST_PAD_CONSTANTS.FOV_RAMP_IN_SEC
      : 1.0;
  const rampOut =
    boostSpeedRemainingSec < VR_BOOST_PAD_CONSTANTS.FOV_RAMP_OUT_SEC
      ? boostSpeedRemainingSec / VR_BOOST_PAD_CONSTANTS.FOV_RAMP_OUT_SEC
      : 1.0;
  const envelope = Math.max(0, Math.min(1, Math.min(rampIn, rampOut)));
  return maxDeg * envelope;
}

/**
 * ゼロ・ノヴァ FOV パルスとブーストパッド FOV オフセットを競合なく安全合成する純粋関数（最大 +9.5°・双方 0 なら厳密 0°）。
 */
export function combineVrCombatFovOffsetDeg(
  novaFovOffsetDeg: number,
  boostFovOffsetDeg: number,
  diveFovOffsetDeg = 0,
): number {
  const nova = sanitizeNonNegativeNumber(novaFovOffsetDeg, 0);
  const boost = sanitizeNonNegativeNumber(boostFovOffsetDeg, 0);
  const dive = sanitizeNonNegativeNumber(diveFovOffsetDeg, 0);
  let combatFov = 0;
  if (nova > FLOAT_EPS && boost > FLOAT_EPS) {
    // ゼロ・ノヴァ演出を優先しつつ、ブースト疾走感の余韻を自然に合成
    combatFov = Math.min(9.5, Math.max(nova, boost) + Math.min(nova, boost) * 0.25);
  } else if (nova > FLOAT_EPS) {
    combatFov = Math.min(9.5, nova);
  } else if (boost > FLOAT_EPS) {
    combatFov = Math.min(9.5, boost);
  }
  if (dive <= FLOAT_EPS) {
    return combatFov;
  }
  return Math.min(
    VR_DIVE_TRANSITION_CONSTANTS.FOV_MAX_DEG,
    Math.max(combatFov, dive),
  );
}

const SECTOR02_UNLOCKED_RANKS: ReadonlySet<VrDiverRank> = new Set<VrDiverRank>([
  'RANK_D',
  'RANK_C',
  'RANK_B',
  'RANK_A',
  'RANK_S',
]);

/**
 * 第2章『SECTOR-02：電脳竹芝ベイサイド』の解放条件を判定する純粋関数。
 * `RANK D`（ATLAS-01 初撃破）以上で解放。
 */
export function isSector02CyberTakeshibaUnlocked(
  profile: Pick<ZeroFrontierDiverProfile, 'diverRank' | 'atlasClearCount'>,
): boolean {
  if (SECTOR02_UNLOCKED_RANKS.has(profile.diverRank)) {
    return true;
  }
  if (profile.atlasClearCount > 0) {
    return true;
  }
  return false;
}

// =============================================================================
// PR #6 (PHASE-8-ZF4B-SECTOR02-BATTLE-AND-RANKC):
// 狙撃レーザー遮蔽判定・暴走データリレー2基＆バリア倍率・BLAZE ペース比較・
// 観客歓声クールダウン・データ駆動ボスプロファイル（ATLAS-01 OVERCLOCK）
// =============================================================================

export const VR_BOSS_PROFILES: Readonly<
  Record<VrBossVariantId, VrBossProfileConfig>
> = {
  atlas_01_standard: {
    variantId: 'atlas_01_standard',
    nameJa: VR_BOSS_ATLAS_CONSTANTS.BOSS_NAME_JA,
    codeName: VR_BOSS_ATLAS_CONSTANTS.BOSS_CODE_NAME,
    warningBannerTitle: '⚠ WARNING // GUARDIAN UNIT : ATLAS-01',
    warningBannerSubtitle:
      'SECTOR-01 DEEP REACTOR // 四脚重装甲機 起動確認 — 反転＆必殺技で装甲を砕け！',
    maxHp: VR_BOSS_ATLAS_CONSTANTS.MAX_HP,
    maxArmor: VR_BOSS_ATLAS_CONSTANTS.MAX_ARMOR,
    tempoScale: 1.0,
    damageScale: 1.0,
    hasOverclockRing: false,
    modelKey: 'boss_atlas_01',
  },
  atlas_01_overclock: {
    variantId: 'atlas_01_overclock',
    nameJa: '過電流重装甲機 ATLAS-01 OVERCLOCK',
    codeName: 'ATLAS-01 OVERCLOCK',
    warningBannerTitle: '⚠ WARNING // OVERCLOCKED UNIT : ATLAS-01',
    warningBannerSubtitle:
      'SECTOR-02 CYBER CORE // 過電流暴走ユニット 起動確認 — 反転＆BREAKで撃破せよ！',
    maxHp: 3000,
    maxArmor: 480,
    tempoScale: 1.15,
    damageScale: 1.1,
    hasOverclockRing: true,
    modelKey: 'boss_atlas_01',
  },
} as const;

export interface VrSniperLaserEvalResult {
  readonly blockedByMonolith: boolean;
  readonly monolithId: string | null;
  readonly endX: number;
  readonly endY: number;
  readonly endZ: number;
  readonly distanceM: number;
  readonly normalX: number;
  readonly normalZ: number;
  readonly canHitPlayer: boolean;
}

/**
 * 狙撃ドローンからプレイヤー方向への 2D 線分を `intersectSegmentWithMonoliths2D` で評価し、
 * 遮蔽モノリスに当たる場合はその手前の表面交点座標でレーザーを止める純粋関数。
 */
export function evaluateSniperLaserLine(params: {
  readonly originX: number;
  readonly originY: number;
  readonly originZ: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly monoliths: readonly VrCoverMonolithSpec[];
  readonly paddingM?: number;
}): VrSniperLaserEvalResult {
  const ox = Number.isFinite(params.originX) ? params.originX : 0;
  const oy = Number.isFinite(params.originY) ? params.originY : 0;
  const oz = Number.isFinite(params.originZ) ? params.originZ : 0;
  const tx = Number.isFinite(params.targetX) ? params.targetX : ox;
  const ty = Number.isFinite(params.targetY) ? params.targetY : oy;
  const tz = Number.isFinite(params.targetZ) ? params.targetZ : oz;
  const pad =
    typeof params.paddingM === 'number' && Number.isFinite(params.paddingM)
      ? Math.max(0, params.paddingM)
      : 0.08;

  const hit = intersectSegmentWithMonoliths2D(
    ox,
    oz,
    tx,
    tz,
    params.monoliths,
    pad,
  );
  if (hit.hit) {
    const rawY = oy + (ty - oy) * hit.t;
    const clampedY = Math.min(2.45, Math.max(0.35, rawY));
    return {
      blockedByMonolith: true,
      monolithId: hit.monolithId,
      endX: hit.hitX,
      endY: clampedY,
      endZ: hit.hitZ,
      distanceM: hit.distanceM,
      normalX: hit.normalX,
      normalZ: hit.normalZ,
      canHitPlayer: false,
    };
  }
  return {
    blockedByMonolith: false,
    monolithId: null,
    endX: tx,
    endY: ty,
    endZ: tz,
    distanceM: hit.distanceM,
    normalX: 0,
    normalZ: 0,
    canHitPlayer: true,
  };
}

/**
 * 第2章 Phase 2『暴走データリレー 2 基』（アリーナ対角・遮蔽モノリス 6基およびブーストパッド 4基と非干渉）。
 */
export const SECTOR02_DATA_RELAYS: readonly VrDataRelaySpec[] = [
  {
    id: 's02_relay_nw',
    labelJa: '北西データリレー',
    x: -26.5,
    z: -14.0,
    maxHp: VR_DATA_RELAY_CONSTANTS.MAX_HP,
    hitRadiusM: VR_DATA_RELAY_CONSTANTS.HIT_RADIUS_M,
    aimHeightM: VR_DATA_RELAY_CONSTANTS.AIM_HEIGHT_M,
  },
  {
    id: 's02_relay_se',
    labelJa: '南東データリレー',
    x: 26.5,
    z: 10.0,
    maxHp: VR_DATA_RELAY_CONSTANTS.MAX_HP,
    hitRadiusM: VR_DATA_RELAY_CONSTANTS.HIT_RADIUS_M,
    aimHeightM: VR_DATA_RELAY_CONSTANTS.AIM_HEIGHT_M,
  },
] as const;

export function createInitialDataRelayStates(
  specs: readonly VrDataRelaySpec[] = SECTOR02_DATA_RELAYS,
): VrDataRelayState[] {
  return specs.map((spec) => ({
    ...spec,
    hp: spec.maxHp,
    alive: true,
    hitFlashTimerSec: 0,
  }));
}

export function getDataRelayBarrierDamageMult(
  relays: readonly VrDataRelayState[],
): number {
  for (let i = 0; i < relays.length; i += 1) {
    if (relays[i].alive) {
      return VR_DATA_RELAY_CONSTANTS.BARRIER_DAMAGE_MULT;
    }
  }
  return 1.0;
}

export interface VrDataRelayDamageResult {
  readonly nextRelays: readonly VrDataRelayState[];
  readonly hit: boolean;
  readonly destroyedNow: boolean;
  readonly allDestroyedNow: boolean;
  readonly aliveCount: number;
  readonly totalCount: number;
  readonly barrierDamageMult: number;
  readonly energyReward: number;
  readonly flinchAllEnemiesSec: number;
  readonly destroyedRelay: VrDataRelayState | null;
}

export function applyDamageToDataRelay(
  relays: readonly VrDataRelayState[],
  relayId: string,
  damage: number,
): VrDataRelayDamageResult {
  const safeDmg = sanitizeNonNegativeNumber(damage, 0);
  let prevAliveCount = 0;
  for (let i = 0; i < relays.length; i += 1) {
    if (relays[i].alive) prevAliveCount += 1;
  }

  let hit = false;
  let destroyedNow = false;
  let destroyedRelay: VrDataRelayState | null = null;
  let nextAliveCount = 0;
  const nextRelays: VrDataRelayState[] = [];

  for (let i = 0; i < relays.length; i += 1) {
    const r = relays[i];
    if (r.id === relayId && r.alive && safeDmg > 0) {
      hit = true;
      const nextHp = Math.max(0, r.hp - safeDmg);
      const alive = nextHp > 0;
      const updated: VrDataRelayState = {
        ...r,
        hp: nextHp,
        alive,
        hitFlashTimerSec: 0.16,
      };
      nextRelays.push(updated);
      if (!alive) {
        destroyedNow = true;
        destroyedRelay = updated;
      } else {
        nextAliveCount += 1;
      }
    } else {
      nextRelays.push(r);
      if (r.alive) nextAliveCount += 1;
    }
  }

  const allDestroyedNow =
    destroyedNow && prevAliveCount > 0 && nextAliveCount === 0;

  return {
    nextRelays,
    hit,
    destroyedNow,
    allDestroyedNow,
    aliveCount: nextAliveCount,
    totalCount: nextRelays.length,
    barrierDamageMult: getDataRelayBarrierDamageMult(nextRelays),
    energyReward: destroyedNow ? VR_DATA_RELAY_CONSTANTS.DESTROY_ENERGY_GAIN : 0,
    flinchAllEnemiesSec: allDestroyedNow
      ? VR_DATA_RELAY_CONSTANTS.ALL_DESTROYED_FLINCH_SEC
      : 0,
    destroyedRelay,
  };
}

export function buildDataRelayHudSnapshot(
  relays: readonly VrDataRelayState[],
  active: boolean,
): VrDataRelayHudSnapshot | null {
  if (!active || relays.length === 0) {
    return null;
  }
  let aliveCount = 0;
  for (let i = 0; i < relays.length; i += 1) {
    if (relays[i].alive) aliveCount += 1;
  }
  const barrierDamageMult =
    aliveCount > 0 ? VR_DATA_RELAY_CONSTANTS.BARRIER_DAMAGE_MULT : 1.0;
  return {
    active: true,
    aliveCount,
    totalCount: relays.length,
    barrierActive: aliveCount > 0,
    barrierDamageMult,
  };
}

/**
 * ライブ記録比較 `vs #2 BLAZE 03:00` の現在ステータスを算出する純粋関数。
 */
export function evaluateBlazePace(
  elapsedSec: number,
  targetSec: number = VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC,
): VrBlazePaceHudSnapshot {
  const safeTarget =
    typeof targetSec === 'number' && Number.isFinite(targetSec) && targetSec > 0
      ? targetSec
      : VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC;
  const safeElapsed = sanitizeNonNegativeNumber(elapsedSec, 0);
  const remainingSec = safeTarget - safeElapsed;

  let status: VrBlazePaceStatus;
  let statusLabelJa: string;
  if (remainingSec < -FLOAT_EPS) {
    status = 'target_over';
    statusLabelJa = 'TARGET OVER';
  } else if (
    remainingSec <=
    VR_SECTOR02_BLAZE_CONSTANTS.WARNING_REMAINING_SEC + FLOAT_EPS
  ) {
    status = 'warning';
    statusLabelJa = 'FINAL 30s';
  } else {
    status = 'pace_ok';
    statusLabelJa = 'PACE OK';
  }

  return {
    elapsedSec: safeElapsed,
    targetSec: safeTarget,
    remainingSec,
    status,
    statusLabelJa,
  };
}

/**
 * `#2 BLAZE` の目標タイム（既定 `180秒 / 03:00`）以内で勝利クリアしたかを判定する純粋関数。
 */
export function didBeatBlazeRecord(
  missionTimeMs: number,
  outcome: 'victory' | 'defeat' | 'aborted',
  targetSec: number = VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC,
): boolean {
  if (outcome !== 'victory') return false;
  if (
    typeof missionTimeMs !== 'number' ||
    !Number.isFinite(missionTimeMs) ||
    missionTimeMs <= 0
  ) {
    return false;
  }
  const safeTarget =
    typeof targetSec === 'number' && Number.isFinite(targetSec) && targetSec > 0
      ? targetSec
      : VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC;
  return missionTimeMs <= safeTarget * 1000 + FLOAT_EPS;
}

/**
 * 公開マッチ観客歓声の最低クールダウン（既定 6.0 秒）を判定する純粋関数。
 */
export function canTriggerAudienceCheer(
  nowSec: number,
  lastCheerAtSec: number,
  cooldownSec: number = VR_SECTOR02_BLAZE_CONSTANTS.AUDIENCE_CHEER_COOLDOWN_SEC,
): boolean {
  if (typeof nowSec !== 'number' || !Number.isFinite(nowSec)) {
    return false;
  }
  if (!Number.isFinite(lastCheerAtSec)) {
    return true;
  }
  const safeCd = Math.max(0, sanitizeNonNegativeNumber(cooldownSec, 6.0));
  return nowSec - lastCheerAtSec >= safeCd - FLOAT_EPS;
}

// =============================================================================
// PR #7 (UPGRADE-ZF5-STORY-THEATER-AND-DIVE):
// モーションコミック式ストーリー導入シアター定義 / フルダイブ演出フェーズ評価 /
// 相棒カッチョ 実戦重要6シーン優先度＆8.0秒クールダウン制御（純粋 TypeScript）
// =============================================================================

export const VR_STORY_THEATER_CATALOG: Readonly<
  Record<VrStoryMissionId, VrStoryMissionDef>
> = {
  chapter1_lab: {
    stageId: 'chapter1_lab',
    aliasId: 'chapter1_sim',
    sectorCode: 'SECTOR-01',
    missionTitleJa: 'SECTOR-01 模擬戦',
    accentColor: '#38f6ff',
    fallbackGradientCss:
      'radial-gradient(circle at 72% 28%, rgba(14, 165, 233, 0.36), rgba(8, 32, 62, 0.92) 52%, rgba(2, 10, 24, 0.98) 100%)',
    panels: [
      {
        panelIndex: 0,
        imageBasename: 'story_s1_01',
        speaker: 'aria',
        speakerLabelJa: 'ARIA',
        textJa:
          '竹芝VRアリーナへようこそ。公式ダイバー認定試験のため、仮想空間へ接続します。',
        kenBurns: 'zoom_in_right',
        durationSec: 4.2,
      },
      {
        panelIndex: 1,
        imageBasename: 'story_s1_02',
        speaker: 'aria',
        speakerLabelJa: 'ARIA',
        textJa:
          '旧エネルギー研究所の警備AIが暴走中。試験区画の安全確保が急務となっています。',
        kenBurns: 'zoom_in_left',
        durationSec: 4.2,
      },
      {
        panelIndex: 2,
        imageBasename: 'story_s1_03',
        speaker: 'kaccho',
        speakerLabelJa: 'カッチョ',
        textJa:
          '相棒、出番だぜ！敵の赤い攻撃を直前で『反転』してエネルギーを奪え！',
        kenBurns: 'pan_up_zoom',
        durationSec: 4.2,
      },
    ],
    briefObjectivesJa: [
      '① 全 3 Wave の暴走メカを撃破せよ',
      '② 敵の攻撃直前に【かいひ】で『反転』→ 必殺技を解放！',
      '③ クリアで公式ダイバー【RANK E】昇格！',
    ],
  },
  chapter1_boss_atlas: {
    stageId: 'chapter1_boss_atlas',
    aliasId: 'chapter1_boss_atlas',
    sectorCode: 'SECTOR-01 DEEP',
    missionTitleJa: 'SECTOR-01 最深部 ATLAS-01',
    accentColor: '#fb923c',
    fallbackGradientCss:
      'radial-gradient(circle at 68% 30%, rgba(234, 88, 12, 0.42), rgba(76, 18, 14, 0.92) 52%, rgba(16, 4, 8, 0.98) 100%)',
    panels: [
      {
        panelIndex: 0,
        imageBasename: 'story_s2_01',
        speaker: 'aria',
        speakerLabelJa: 'ARIA',
        textJa: '緊急警報。研究所最深部の灼熱リアクター隔壁が強制開放されました。',
        kenBurns: 'zoom_in_left',
        durationSec: 4.2,
      },
      {
        panelIndex: 1,
        imageBasename: 'story_s2_02',
        speaker: 'aria',
        speakerLabelJa: 'ARIA',
        textJa:
          '4.5m級・四脚重装甲機『ATLAS-01』が起動。通常攻撃では装甲に阻まれます。',
        kenBurns: 'zoom_in_right',
        durationSec: 4.2,
      },
      {
        panelIndex: 2,
        imageBasename: 'story_s2_03',
        speaker: 'kaccho',
        speakerLabelJa: 'カッチョ',
        textJa:
          '反転と必殺技で『装甲ゲージ』を砕け！『BREAK!』の5秒間が全火力のチャンスだ！',
        kenBurns: 'pan_up_zoom',
        durationSec: 4.2,
      },
    ],
    briefObjectivesJa: [
      '① 熱線・プレス・ミサイルを『反転』でさばけ',
      '② 装甲ゲージを 0 にして『BREAK!（ダメージ2倍）』を狙え',
      '③ 撃破で【RANK D】昇格＆第2章『電脳竹芝』解放！',
    ],
  },
  sector02_cyber_takeshiba: {
    stageId: 'sector02_cyber_takeshiba',
    aliasId: 'sector02_cyber_takeshiba',
    sectorCode: 'SECTOR-02',
    missionTitleJa: 'SECTOR-02 電脳竹芝ベイサイド',
    accentColor: '#e879f9',
    fallbackGradientCss:
      'radial-gradient(circle at 32% 28%, rgba(6, 182, 212, 0.36), rgba(88, 28, 135, 0.56) 46%, rgba(4, 10, 28, 0.98) 100%)',
    panels: [
      {
        panelIndex: 0,
        imageBasename: 'story_s3_01',
        speaker: 'aria',
        speakerLabelJa: 'ARIA',
        textJa:
          '暴走コードが竹芝都市網へ拡散。全国4万8千人が見守る公開リーグ戦として鎮圧を開始します。',
        kenBurns: 'zoom_in_right',
        durationSec: 4.2,
      },
      {
        panelIndex: 1,
        imageBasename: 'story_s3_02',
        speaker: 'blaze',
        speakerLabelJa: 'BLAZE',
        textJa:
          '噂の新人じゃん！狙撃レーザーをかわしてリレー2基を落とせる？私の記録 03:00、抜いてみな！',
        kenBurns: 'zoom_in_left',
        durationSec: 4.2,
      },
      {
        panelIndex: 2,
        imageBasename: 'story_s3_03',
        speaker: 'kaccho',
        speakerLabelJa: 'カッチョ',
        textJa:
          '過電流アトラスまでぶっ飛ばすぞ！ブーストパッドで駆け抜けて記録をブチ抜け！',
        kenBurns: 'pan_up_zoom',
        durationSec: 4.2,
      },
    ],
    briefObjectivesJa: [
      '① 狙撃レーザーは遮蔽物で遮断 or 反転',
      '② Phase 2 の『暴走データリレー2基』を破壊して敵バリア解除',
      '③ クリアで【RANK C】昇格＆Z-カード【3枠目】解放！（目標 #2 BLAZE 03:00）',
    ],
  },
} as const;

export function normalizeStoryMissionId(
  raw: string | null | undefined,
): VrStoryMissionId | null {
  if (typeof raw !== 'string') {
    return null;
  }
  if (raw === 'chapter1_sim' || raw === 'chapter1_lab') {
    return 'chapter1_lab';
  }
  if (raw === 'chapter1_boss_atlas') {
    return 'chapter1_boss_atlas';
  }
  if (raw === 'sector02_cyber_takeshiba') {
    return 'sector02_cyber_takeshiba';
  }
  return null;
}

export function getVrStoryMissionDef(
  stageId: string | null | undefined,
): VrStoryMissionDef | null {
  const id = normalizeStoryMissionId(stageId);
  return id !== null ? VR_STORY_THEATER_CATALOG[id] : null;
}

/**
 * `import.meta.env.BASE_URL` 準拠でストーリー静止画 URL を生成する純粋関数。
 */
export function buildVrStoryImageUrl(
  baseUrl: string,
  basename: string,
  ext: 'jpg' | 'png' = 'jpg',
): string {
  const trimmed =
    typeof baseUrl === 'string' && baseUrl.length > 0 ? baseUrl : './';
  const normalizedBase = trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  const cleanName = basename.replace(/\.(jpg|jpeg|png)$/i, '');
  return `${normalizedBase}assets/vr/story/${cleanName}.${ext}`;
}

export function shouldAutoPlayStoryTheater(params: {
  readonly stageId: VrStageId;
  readonly seenStoryMissionIds: readonly string[];
  readonly isRematch: boolean;
  readonly forceReplay?: boolean;
}): boolean {
  const missionId = normalizeStoryMissionId(params.stageId);
  if (missionId === null) {
    return false;
  }
  if (params.forceReplay === true) {
    return true;
  }
  if (params.isRematch) {
    return false;
  }
  for (let i = 0; i < params.seenStoryMissionIds.length; i += 1) {
    if (normalizeStoryMissionId(params.seenStoryMissionIds[i]) === missionId) {
      return false;
    }
  }
  return true;
}

export function recordSeenStoryMissionId(
  existing: readonly string[],
  stageId: string,
): VrStoryMissionId[] {
  const out: VrStoryMissionId[] = [];
  const seen = new Set<VrStoryMissionId>();
  for (let i = 0; i < existing.length; i += 1) {
    const id = normalizeStoryMissionId(existing[i]);
    if (id !== null && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  const target = normalizeStoryMissionId(stageId);
  if (target !== null && !seen.has(target)) {
    out.push(target);
  }
  return out;
}

export function getVrDiveSectorCode(stageId: VrStageId | null): string {
  switch (stageId) {
    case 'chapter1_lab':
      return 'SECTOR-01';
    case 'chapter1_boss_atlas':
      return 'SECTOR-01 DEEP';
    case 'sector02_cyber_takeshiba':
      return 'SECTOR-02';
    case 'practice_abstract':
      return 'TEST CHAMBER';
    default:
      return 'VR ARENA';
  }
}

export interface VrDiveTransitionEvalResult {
  readonly active: boolean;
  readonly isShortRematch: boolean;
  readonly phase: VrDiveTransitionPhase;
  readonly elapsedSec: number;
  readonly durationSec: number;
  readonly progress01: number;
  readonly syncPercent: number;
  readonly flashAlpha01: number;
  readonly fovOffsetDeg: number;
  readonly sectorCode: string;
}

/**
 * フルダイブ（2.0s）／即再戦ショートダイブ（0.6s）のフェーズ・同期率・閃光・FOV オフセットを評価する純粋関数。
 */
export function computeVrDiveTransitionState(params: {
  readonly elapsedSec: number;
  readonly isShortRematch: boolean;
  readonly lowStimulus?: boolean;
  readonly stageId: VrStageId | null;
}): VrDiveTransitionEvalResult {
  const isShortRematch = params.isShortRematch === true;
  const durationSec = isShortRematch
    ? VR_DIVE_TRANSITION_CONSTANTS.REMATCH_DURATION_SEC
    : VR_DIVE_TRANSITION_CONSTANTS.FULL_DURATION_SEC;
  const flashStartSec = isShortRematch
    ? VR_DIVE_TRANSITION_CONSTANTS.REMATCH_FLASH_START_SEC
    : VR_DIVE_TRANSITION_CONSTANTS.FULL_FLASH_START_SEC;
  const sectorCode = getVrDiveSectorCode(params.stageId);
  const rawElapsed = params.elapsedSec;

  if (
    typeof rawElapsed !== 'number' ||
    !Number.isFinite(rawElapsed) ||
    rawElapsed < 0 ||
    rawElapsed >= durationSec - FLOAT_EPS
  ) {
    return {
      active: false,
      isShortRematch,
      phase: 'inactive',
      elapsedSec: 0,
      durationSec,
      progress01: 1,
      syncPercent: 100,
      flashAlpha01: 0,
      fovOffsetDeg: 0,
      sectorCode,
    };
  }

  const maxFov = params.lowStimulus
    ? VR_DIVE_TRANSITION_CONSTANTS.FOV_LOW_STIM_MAX_DEG
    : VR_DIVE_TRANSITION_CONSTANTS.FOV_MAX_DEG;
  const progress01 = Math.max(0, Math.min(1, rawElapsed / durationSec));

  if (rawElapsed < flashStartSec) {
    const tunnelT = Math.max(0, Math.min(1, rawElapsed / flashStartSec));
    const smoothTunnel = tunnelT * tunnelT * (3 - 2 * tunnelT);
    return {
      active: true,
      isShortRematch,
      phase: 'tunnel',
      elapsedSec: rawElapsed,
      durationSec,
      progress01,
      syncPercent: Math.min(99, Math.floor(tunnelT * 100)),
      flashAlpha01: 0,
      fovOffsetDeg: maxFov * smoothTunnel,
      sectorCode,
    };
  }

  const flashDur = Math.max(0.05, durationSec - flashStartSec);
  const u = Math.max(0, Math.min(1, (rawElapsed - flashStartSec) / flashDur));
  const inv = 1 - u;
  return {
    active: true,
    isShortRematch,
    phase: 'flash',
    elapsedSec: rawElapsed,
    durationSec,
    progress01,
    syncPercent: 100,
    flashAlpha01: inv * inv,
    fovOffsetDeg: maxFov * inv * inv * inv,
    sectorCode,
  };
}

/**
 * 開幕作戦コール（ダイブ展開から 1.5 秒後確定発火）のミッション別短文を返す。
 */
export function buildKacchoOpeningCallText(stageId: VrStageId | null): string {
  switch (stageId) {
    case 'chapter1_lab':
      return 'ドローンは連射で落とせ！';
    case 'chapter1_boss_atlas':
      return 'ATLAS-01 の装甲を砕くぞ！';
    case 'sector02_cyber_takeshiba':
      return '柱を使って狙撃を切れ！';
    case 'practice_abstract':
    default:
      return '赤い波に合わせて反転だ！';
  }
}

/**
 * PR #7: 相棒カッチョ 実戦重要 6 シーン専用の優先度＆クールダウン（最低 8.0 秒）コントローラ。
 * - 高優先度（P1: `shield_pinch`, `big_chance`）のみクールダウン中／P2表示中でも割り込み表示を許可する。
 * - 通常優先度（P2: `opening_call`, `reversal_chance`, `energy_full`, `pace_climax`）は 8.0 秒間隔を厳守する。
 */
export class VrKacchoAdviceController {
  private seq = 0;
  private active: VrKacchoActiveAdviceState | null = null;
  private lastEmittedAtSec = -Infinity;
  private openingCallFired = false;
  private energyFullNotified = false;
  private shieldPinchNotified = false;
  private paceClimaxFired = false;
  private lastReversalChanceAtSec = -Infinity;
  private lastBigChanceAtSec = -Infinity;

  reset(): void {
    this.active = null;
    this.lastEmittedAtSec = -Infinity;
    this.openingCallFired = false;
    this.energyFullNotified = false;
    this.shieldPinchNotified = false;
    this.paceClimaxFired = false;
    this.lastReversalChanceAtSec = -Infinity;
    this.lastBigChanceAtSec = -Infinity;
  }

  getActive(): VrKacchoActiveAdviceState | null {
    return this.active;
  }

  hasOpeningCallFired(): boolean {
    return this.openingCallFired;
  }

  step(
    nowSec: number,
    stageId: VrStageId | null,
    allowOpeningCall = true,
  ): {
    readonly emitted: boolean;
    readonly active: VrKacchoActiveAdviceState | null;
  } {
    const safeNow = sanitizeNonNegativeNumber(nowSec, 0);
    if (
      this.active !== null &&
      safeNow >= this.active.expiresAtSec - FLOAT_EPS
    ) {
      this.active = null;
    }

    if (
      allowOpeningCall &&
      !this.openingCallFired &&
      safeNow >= VR_KACCHO_ADVICE_CONSTANTS.OPENING_CALL_DELAY_SEC - FLOAT_EPS
    ) {
      const entry: VrKacchoAdviceEntry = {
        sceneId: 'opening_call',
        priority: 2,
        textJa: buildKacchoOpeningCallText(stageId),
        emotion: 'happy',
        tone: 'cyan',
        durationSec: VR_KACCHO_ADVICE_CONSTANTS.DISPLAY_DURATION_SEC,
        bounce: true,
        glow: true,
      };
      if (this.tryActivate(entry, safeNow)) {
        this.openingCallFired = true;
        return { emitted: true, active: this.active };
      }
    }

    return { emitted: false, active: this.active };
  }

  syncVitals(
    nowSec: number,
    shield: number,
    maxShield: number,
    energy: number,
    maxEnergy: number,
  ): {
    readonly emitted: boolean;
    readonly active: VrKacchoActiveAdviceState | null;
  } {
    const safeNow = sanitizeNonNegativeNumber(nowSec, 0);
    if (
      this.active !== null &&
      safeNow >= this.active.expiresAtSec - FLOAT_EPS
    ) {
      this.active = null;
    }

    // Scene 4: シールド 40% 以下のピンチ警告（P1 高優先度割り込み、>40% で再アーム）
    const shieldRatio = maxShield > 0 ? shield / maxShield : 1;
    if (shieldRatio > VR_KACCHO_ADVICE_CONSTANTS.SHIELD_PINCH_RATIO + FLOAT_EPS) {
      this.shieldPinchNotified = false;
    } else if (!this.shieldPinchNotified && shield > 0) {
      const entry: VrKacchoAdviceEntry = {
        sceneId: 'shield_pinch',
        priority: 1,
        textJa: 'シールド危ない！回避優先だ！',
        emotion: 'alert',
        tone: 'orange',
        durationSec: VR_KACCHO_ADVICE_CONSTANTS.DISPLAY_DURATION_SEC,
        bounce: true,
        glow: false,
      };
      if (this.tryActivate(entry, safeNow)) {
        this.shieldPinchNotified = true;
        return { emitted: true, active: this.active };
      }
    }

    // Scene 3: 必殺技エネルギー 100% 満タン（満タン中 1 回のみ、消費後に再アーム）
    if (energy < maxEnergy - FLOAT_EPS) {
      this.energyFullNotified = false;
    } else if (!this.energyFullNotified && maxEnergy > 0) {
      const entry: VrKacchoAdviceEntry = {
        sceneId: 'energy_full',
        priority: 2,
        textJa: 'エネルギー満タン！必殺技いけ！',
        emotion: 'excited',
        tone: 'gold',
        durationSec: VR_KACCHO_ADVICE_CONSTANTS.DISPLAY_DURATION_SEC,
        bounce: true,
        glow: true,
      };
      if (this.tryActivate(entry, safeNow)) {
        this.energyFullNotified = true;
        return { emitted: true, active: this.active };
      }
    }

    return { emitted: false, active: this.active };
  }

  tryEmitReversalChance(
    nowSec: number,
    variant: 'heavy' | 'sniper',
  ): {
    readonly emitted: boolean;
    readonly active: VrKacchoActiveAdviceState | null;
  } {
    const safeNow = sanitizeNonNegativeNumber(nowSec, 0);
    if (
      !this.openingCallFired &&
      safeNow < VR_KACCHO_ADVICE_CONSTANTS.OPENING_CALL_DELAY_SEC
    ) {
      return { emitted: false, active: this.active };
    }
    if (
      safeNow - this.lastReversalChanceAtSec <
      VR_KACCHO_ADVICE_CONSTANTS.REVERSAL_CHANCE_SCENE_COOLDOWN_SEC - FLOAT_EPS
    ) {
      return { emitted: false, active: this.active };
    }
    const entry: VrKacchoAdviceEntry = {
      sceneId: 'reversal_chance',
      priority: 2,
      textJa:
        variant === 'sniper'
          ? '狙撃だ！柱に隠れるか反転！'
          : '赤から金に光ったら反転だ！',
      emotion: 'alert',
      tone: 'orange',
      durationSec: VR_KACCHO_ADVICE_CONSTANTS.DISPLAY_DURATION_SEC,
      bounce: true,
      glow: true,
    };
    if (this.tryActivate(entry, safeNow)) {
      this.lastReversalChanceAtSec = safeNow;
      return { emitted: true, active: this.active };
    }
    return { emitted: false, active: this.active };
  }

  tryEmitBigChance(
    nowSec: number,
    variant: 'atlas_break' | 'relay_break',
  ): {
    readonly emitted: boolean;
    readonly active: VrKacchoActiveAdviceState | null;
  } {
    const safeNow = sanitizeNonNegativeNumber(nowSec, 0);
    if (
      safeNow - this.lastBigChanceAtSec <
      VR_KACCHO_ADVICE_CONSTANTS.BIG_CHANCE_SCENE_COOLDOWN_SEC - FLOAT_EPS
    ) {
      return { emitted: false, active: this.active };
    }
    const entry: VrKacchoAdviceEntry = {
      sceneId: 'big_chance',
      priority: 1,
      textJa:
        variant === 'atlas_break'
          ? '装甲破壊！5秒間フル火力だ！'
          : 'バリア崩壊！今だ畳みかけろ！',
      emotion: 'excited',
      tone: 'gold',
      durationSec: VR_KACCHO_ADVICE_CONSTANTS.DISPLAY_DURATION_SEC,
      bounce: true,
      glow: true,
    };
    if (this.tryActivate(entry, safeNow)) {
      this.lastBigChanceAtSec = safeNow;
      return { emitted: true, active: this.active };
    }
    return { emitted: false, active: this.active };
  }

  tryEmitPaceClimax(nowSec: number): {
    readonly emitted: boolean;
    readonly active: VrKacchoActiveAdviceState | null;
  } {
    const safeNow = sanitizeNonNegativeNumber(nowSec, 0);
    if (this.paceClimaxFired) {
      return { emitted: false, active: this.active };
    }
    const entry: VrKacchoAdviceEntry = {
      sceneId: 'pace_climax',
      priority: 2,
      textJa: 'あと少し！ペース最高だぜ！',
      emotion: 'proud',
      tone: 'gold',
      durationSec: VR_KACCHO_ADVICE_CONSTANTS.DISPLAY_DURATION_SEC,
      bounce: true,
      glow: true,
    };
    if (this.tryActivate(entry, safeNow)) {
      this.paceClimaxFired = true;
      return { emitted: true, active: this.active };
    }
    return { emitted: false, active: this.active };
  }

  private canEmit(priority: VrKacchoAdvicePriority, nowSec: number): boolean {
    if (
      this.active !== null &&
      nowSec >= this.active.expiresAtSec - FLOAT_EPS
    ) {
      this.active = null;
    }
    if (priority === 1) {
      return this.active === null || this.active.entry.priority > priority;
    }
    if (this.active !== null) {
      return false;
    }
    return (
      nowSec - this.lastEmittedAtSec >=
      VR_KACCHO_ADVICE_CONSTANTS.MIN_COOLDOWN_SEC - FLOAT_EPS
    );
  }

  private tryActivate(entry: VrKacchoAdviceEntry, nowSec: number): boolean {
    if (!this.canEmit(entry.priority, nowSec)) {
      return false;
    }
    this.seq += 1;
    this.lastEmittedAtSec = nowSec;
    this.active = {
      seq: this.seq,
      entry,
      startedAtSec: nowSec,
      expiresAtSec: nowSec + entry.durationSec,
    };
    return true;
  }
}

// =============================================================================
// PR #8 (UPGRADE-ZF6-HUD-IMPACT-AND-RANKING): 被弾/危機警告・VSカード・必殺技シーケンス純粋ロジック
// =============================================================================

/**
 * 被弾瞬間の赤ビネット（0.34s）・自機スーツ赤発光（0.24s）・残シールド35%以下危機警告状態を算出する純粋関数。
 */
export function evaluatePlayerDamageFeedbackState(params: {
  readonly hitVignetteElapsedSec: number;
  readonly suitHitElapsedSec: number;
  readonly shield: number;
  readonly maxShield: number;
  readonly isCombatPlaying: boolean;
  readonly lowStimulus?: boolean;
}): VrPlayerDamageFeedbackState {
  const vigDur = VR_DAMAGE_FEEDBACK_CONSTANTS.VIGNETTE_DURATION_SEC;
  const suitDur = VR_DAMAGE_FEEDBACK_CONSTANTS.SUIT_FLASH_DURATION_SEC;
  const lowStim = Boolean(params.lowStimulus);

  let hitVignetteAlpha01 = 0;
  if (
    Number.isFinite(params.hitVignetteElapsedSec) &&
    params.hitVignetteElapsedSec >= 0 &&
    params.hitVignetteElapsedSec < vigDur - FLOAT_EPS
  ) {
    const u = params.hitVignetteElapsedSec / vigDur;
    const inv = Math.max(0, 1 - u);
    hitVignetteAlpha01 = inv * inv * (lowStim ? 0.45 : 1.0);
  }

  let suitHitFlash01 = 0;
  if (
    Number.isFinite(params.suitHitElapsedSec) &&
    params.suitHitElapsedSec >= 0 &&
    params.suitHitElapsedSec < suitDur - FLOAT_EPS
  ) {
    const u = params.suitHitElapsedSec / suitDur;
    suitHitFlash01 = Math.max(0, 1 - u * u);
  }

  const safeMax = params.maxShield > 0 && Number.isFinite(params.maxShield)
    ? params.maxShield
    : VR_COMBAT_CONSTANTS.PLAYER_MAX_SHIELD;
  const safeShield = Number.isFinite(params.shield)
    ? Math.max(0, Math.min(safeMax, params.shield))
    : 0;
  const ratio = safeShield / safeMax;
  const dangerRatio = VR_DAMAGE_FEEDBACK_CONSTANTS.LOW_SHIELD_DANGER_RATIO;
  const isLowShieldDanger =
    params.isCombatPlaying &&
    safeShield > 0 &&
    ratio <= dangerRatio + FLOAT_EPS;

  const lowShieldSeverity01 = isLowShieldDanger
    ? Math.max(0, Math.min(1, 1 - ratio / dangerRatio))
    : 0;

  return {
    hitVignetteAlpha01,
    suitHitFlash01,
    isLowShieldDanger,
    lowShieldSeverity01,
  };
}

/**
 * 攻撃元と反対方向への安全なプレイヤー被弾ノックバック座標を算出する純粋関数。
 * ステージ境界およびモノリス外へ押し出しクランプする。
 */
export function computePlayerHitKnockback(params: {
  readonly playerX: number;
  readonly playerZ: number;
  readonly sourceX: number;
  readonly sourceZ: number;
  readonly damage: number;
  readonly playerRadiusM?: number;
  readonly arenaDef?: VrStageArenaDefinition;
}): {
  readonly targetX: number;
  readonly targetZ: number;
  readonly pushDistM: number;
} {
  const isHeavy =
    params.damage >= VR_DAMAGE_FEEDBACK_CONSTANTS.HEAVY_DAMAGE_THRESHOLD;
  const pushDistM = isHeavy
    ? VR_DAMAGE_FEEDBACK_CONSTANTS.PLAYER_KNOCKBACK_HEAVY_M
    : VR_DAMAGE_FEEDBACK_CONSTANTS.PLAYER_KNOCKBACK_LIGHT_M;

  const dx = params.playerX - params.sourceX;
  const dz = params.playerZ - params.sourceZ;
  const len = Math.hypot(dx, dz);
  const nx = len > 1e-4 ? dx / len : 0;
  const nz = len > 1e-4 ? dz / len : 1;

  const rawX = params.playerX + nx * pushDistM;
  const rawZ = params.playerZ + nz * pushDistM;
  const radiusM = params.playerRadiusM ?? VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M;
  const arena = params.arenaDef ?? getStageArenaDefinition(null);
  const clamped = clampPositionToStageArena(rawX, rawZ, radiusM, arena);

  return {
    targetX: clamped.x,
    targetZ: clamped.z,
    pushDistM,
  };
}

/**
 * 残シールド 35% 以下の危機警告パルス SE を鳴らすべきか判定する純粋関数（2.6秒間隔）。
 */
export function shouldEmitLowShieldPulse(params: {
  readonly isLowShieldDanger: boolean;
  readonly isPaused: boolean;
  readonly isCombatPlaying: boolean;
  readonly timerSec: number;
  readonly dtSec: number;
  readonly intervalSec?: number;
}): { readonly emit: boolean; readonly nextTimerSec: number } {
  const interval =
    params.intervalSec !== undefined && params.intervalSec > 0
      ? params.intervalSec
      : VR_DAMAGE_FEEDBACK_CONSTANTS.LOW_SHIELD_WARN_INTERVAL_SEC;

  if (!params.isLowShieldDanger || params.isPaused || !params.isCombatPlaying) {
    return { emit: false, nextTimerSec: 0 };
  }

  const safeDt =
    Number.isFinite(params.dtSec) && params.dtSec > 0 ? params.dtSec : 0;
  const next = (Number.isFinite(params.timerSec) ? params.timerSec : 0) + safeDt;
  if (next >= interval - FLOAT_EPS) {
    return { emit: true, nextTimerSec: next - interval };
  }
  return { emit: false, nextTimerSec: next };
}

const VR_VS_CARD_CATALOG: Readonly<
  Record<Exclude<VrStageId, 'practice_abstract'>, VrVsCardSpec>
> = {
  sector02_cyber_takeshiba: {
    stageId: 'sector02_cyber_takeshiba',
    headerTag: 'VS // #2 BLAZE',
    titleJa: 'ミナト・アカリ',
    subtitleJa: '世界 2 位・獲得賞金 265 億円',
    quoteJa: '「私の竹芝記録 03:00、抜けるもんなら抜いてみな！」',
    accentColor: '#fb923c',
    secondaryColor: '#ec4899',
    icon: '🔥',
  },
  chapter1_boss_atlas: {
    stageId: 'chapter1_boss_atlas',
    headerTag: 'VS // ATLAS-01',
    titleJa: '重装甲ガーディアン',
    subtitleJa: '旧エネルギー研究所・最深部守護機',
    quoteJa: '「装甲ゲージを砕き、BREAK の 5 秒間を狙え！」',
    accentColor: '#f87171',
    secondaryColor: '#fbbf24',
    icon: '🛡️',
  },
  chapter1_lab: {
    stageId: 'chapter1_lab',
    headerTag: 'CERTIFICATION // SECTOR-01',
    titleJa: '公式ダイバー認定試験',
    subtitleJa: '旧エネルギー研究所・警備機械迎撃',
    quoteJa: '「全 3 Wave を突破して公式ランクを掴み取れ！」',
    accentColor: '#38f6ff',
    secondaryColor: '#fde047',
    icon: '⚡',
  },
};

export function getVrVsCardSpec(stageId: VrStageId | null): VrVsCardSpec | null {
  if (stageId === null || stageId === 'practice_abstract') {
    return null;
  }
  return VR_VS_CARD_CATALOG[stageId] ?? null;
}

/**
 * 戦闘開始前に 1.6 秒の安全な VS カード顔見世を表示するか判定する純粋関数。
 * - 即再戦（REMATCH）時およびチュートリアル時はテンポ優先で自動スキップ。
 */
export function shouldShowVrVsCard(params: {
  readonly stageId: VrStageId | null;
  readonly isRematch: boolean;
  readonly runTutorial: boolean;
}): boolean {
  if (params.isRematch || params.runTutorial) {
    return false;
  }
  return getVrVsCardSpec(params.stageId) !== null;
}

/**
 * VS カード演出の進行状態を算出する純粋関数（完了時は null）。
 */
export function evaluateVrVsCardState(params: {
  readonly stageId: VrStageId | null;
  readonly elapsedSec: number;
  readonly durationSec?: number;
}): VrVsCardHudSnapshot | null {
  const spec = getVrVsCardSpec(params.stageId);
  if (!spec) return null;
  const durationSec =
    params.durationSec !== undefined && params.durationSec > 0
      ? params.durationSec
      : VR_VS_CARD_CONSTANTS.DURATION_SEC;
  if (
    !Number.isFinite(params.elapsedSec) ||
    params.elapsedSec < 0 ||
    params.elapsedSec >= durationSec - FLOAT_EPS
  ) {
    return null;
  }
  const progress01 = Math.max(0, Math.min(1, params.elapsedSec / durationSec));
  return {
    active: true,
    stageId: spec.stageId,
    headerTag: spec.headerTag,
    titleJa: spec.titleJa,
    subtitleJa: spec.subtitleJa,
    quoteJa: spec.quoteJa,
    accentColor: spec.accentColor,
    secondaryColor: spec.secondaryColor,
    icon: spec.icon,
    elapsedSec: params.elapsedSec,
    durationSec,
    progress01,
  };
}

/**
 * 『プラズマ・ブレード改』4段階カタルシス演出タイミング（突進0.16s → 巨大X斬撃＋0.08sヒットストップ → +0.12s時間差爆散）の純粋評価関数。
 */
export function evaluatePlasmaBladeSequence(
  elapsedSec: number,
  prevElapsedSec = -1,
): VrPlasmaBladeSequenceEval {
  const dashDur = VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_DASH_DURATION_SEC;
  const detonateAt =
    dashDur + VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_DETONATE_DELAY_SEC;
  const totalDur = detonateAt + 0.14;
  const count = VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_AFTERIMAGE_COUNT;

  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return {
      phase: 'idle',
      dashProgress01: 0,
      afterimageIndex: -1,
      shouldTriggerSlash: false,
      shouldTriggerDetonate: false,
      isFinished: false,
    };
  }

  const safePrev = Number.isFinite(prevElapsedSec) ? prevElapsedSec : -1;
  const shouldTriggerSlash = safePrev < dashDur && elapsedSec >= dashDur - FLOAT_EPS;
  const shouldTriggerDetonate =
    safePrev < detonateAt && elapsedSec >= detonateAt - FLOAT_EPS;

  if (elapsedSec < dashDur - FLOAT_EPS) {
    const dashProgress01 = Math.max(0, Math.min(1, elapsedSec / dashDur));
    const afterimageIndex = Math.min(
      count - 1,
      Math.floor(dashProgress01 * count),
    );
    return {
      phase: 'dash',
      dashProgress01,
      afterimageIndex,
      shouldTriggerSlash,
      shouldTriggerDetonate: false,
      isFinished: false,
    };
  }

  if (elapsedSec < detonateAt - FLOAT_EPS) {
    return {
      phase: 'slash_hitstop',
      dashProgress01: 1,
      afterimageIndex: count - 1,
      shouldTriggerSlash,
      shouldTriggerDetonate,
      isFinished: false,
    };
  }

  if (elapsedSec < totalDur - FLOAT_EPS) {
    return {
      phase: 'delayed_detonate',
      dashProgress01: 1,
      afterimageIndex: count - 1,
      shouldTriggerSlash,
      shouldTriggerDetonate,
      isFinished: false,
    };
  }

  return {
    phase: 'done',
    dashProgress01: 1,
    afterimageIndex: count - 1,
    shouldTriggerSlash,
    shouldTriggerDetonate,
    isFinished: true,
  };
}

/**
 * 『アトラス・バスター』収束チャージ（0.14s）→ 極太3重貫通レーザー継続照射（0.65s・4多段ヒット）の純粋評価関数。
 */
export function evaluateAtlasBusterSequence(
  elapsedSec: number,
  prevElapsedSec = -1,
): VrAtlasBusterSequenceEval {
  const chargeDur = VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_CHARGE_DURATION_SEC;
  const beamDur = VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_BEAM_DURATION_SEC;
  const totalDur = chargeDur + beamDur;
  const tickCount = VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_TICK_COUNT;

  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return {
      phase: 'idle',
      chargeProgress01: 0,
      beamProgress01: 0,
      shouldFireBeam: false,
      activeTickIndex: -1,
      isFinished: false,
    };
  }

  const safePrev = Number.isFinite(prevElapsedSec) ? prevElapsedSec : -1;
  const shouldFireBeam = safePrev < chargeDur && elapsedSec >= chargeDur - FLOAT_EPS;

  if (elapsedSec < chargeDur - FLOAT_EPS) {
    return {
      phase: 'charge',
      chargeProgress01: Math.max(0, Math.min(1, elapsedSec / chargeDur)),
      beamProgress01: 0,
      shouldFireBeam: false,
      activeTickIndex: -1,
      isFinished: false,
    };
  }

  if (elapsedSec < totalDur - FLOAT_EPS) {
    const beamProgress01 = Math.max(
      0,
      Math.min(1, (elapsedSec - chargeDur) / beamDur),
    );
    const activeTickIndex = Math.min(
      tickCount - 1,
      Math.floor(beamProgress01 * tickCount),
    );
    return {
      phase: 'beam',
      chargeProgress01: 1,
      beamProgress01,
      shouldFireBeam,
      activeTickIndex,
      isFinished: false,
    };
  }

  return {
    phase: 'done',
    chargeProgress01: 1,
    beamProgress01: 1,
    shouldFireBeam,
    activeTickIndex: tickCount - 1,
    isFinished: true,
  };
}

export function formatSpecialCutinHeadline(specialMoveId: VrSpecialMoveId): string {
  switch (specialMoveId) {
    case 'plasma_blade':
      return '⚡ PLASMA BLADE // FLASH SLASH';
    case 'tri_missile':
      return '🚀 TRI MISSILE // BARRAGE DIVE';
    case 'atlas_buster':
      return '☄️ ATLAS BUSTER // HYPER BEAM';
    case 'zero_nova':
      return '💥 ZERO NOVA // FULL RELEASE';
  }
}

export function formatSpecialHitPopupLabel(
  specialMoveId: VrSpecialMoveId,
  hitCount: number,
): string {
  const safeCount = Math.max(1, Math.floor(hitCount));
  switch (specialMoveId) {
    case 'plasma_blade':
      return `⚡ FLASH SLASH ×${safeCount} HIT!!`;
    case 'tri_missile':
      return `🚀 TRI MISSILE ×${safeCount} HIT!!`;
    case 'atlas_buster':
      return `☄️ ATLAS BUSTER ×${safeCount} HIT!!`;
    case 'zero_nova':
      return `⚡ ZERO NOVA ×${safeCount} HIT!!`;
  }
}

// =============================================================================
// PR #9 (UPGRADE-ZF7-DESTRUCTIBLE-CYBER-CITY):
// 破壊可能建造物 8 基・主ビル外壁ネオンパネル 6 枚・ダメージ＆二重破壊防止・
// 破壊ポップ表記・カメラ壁めり込み自動回避（純粋計算）
// =============================================================================

/**
 * 第2章 電脳竹芝ベイサイド 破壊可能プロップ 8 基。
 * 主ビル 6 棟・ブーストパッド 4 基・Phase 2 データリレー 2 基・初期スポーン (0, 22) と完全非重複。
 */
export const SECTOR02_DESTRUCTIBLE_PROPS: readonly VrDestructibleSpec[] = [
  // 電脳キオスク端末 4 基（中央交差点の四隅脇）
  {
    id: 's02_dest_kiosk_sw',
    kind: 'cyber_kiosk',
    labelJa: '電脳キオスク SW',
    x: -6.8,
    y: 0,
    z: 14.5,
    aimHeightM: 1.45,
    collisionRadiusM: 1.45,
    hitRadiusM: 1.65,
    maxHp: 50,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'small_structure',
    rotY: 0,
    accentHex: 0x38f6ff,
  },
  {
    id: 's02_dest_kiosk_se',
    kind: 'cyber_kiosk',
    labelJa: '電脳キオスク SE',
    x: 6.8,
    y: 0,
    z: 14.5,
    aimHeightM: 1.45,
    collisionRadiusM: 1.45,
    hitRadiusM: 1.65,
    maxHp: 50,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'small_structure',
    rotY: 0,
    accentHex: 0x38f6ff,
  },
  {
    id: 's02_dest_kiosk_nw',
    kind: 'cyber_kiosk',
    labelJa: '電脳キオスク NW',
    x: -6.8,
    y: 0,
    z: -7.5,
    aimHeightM: 1.45,
    collisionRadiusM: 1.45,
    hitRadiusM: 1.65,
    maxHp: 50,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'small_structure',
    rotY: Math.PI,
    accentHex: 0x38f6ff,
  },
  {
    id: 's02_dest_kiosk_ne',
    kind: 'cyber_kiosk',
    labelJa: '電脳キオスク NE',
    x: 6.8,
    y: 0,
    z: -7.5,
    aimHeightM: 1.45,
    collisionRadiusM: 1.45,
    hitRadiusM: 1.65,
    maxHp: 50,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'small_structure',
    rotY: Math.PI,
    accentHex: 0x38f6ff,
  },
  // 大型ガラスホロ広告塔 2 基（東西大通り脇）
  {
    id: 's02_dest_holo_w',
    kind: 'holo_ad_tower',
    labelJa: 'ガラスホロ広告塔 W',
    x: -17.0,
    y: 0,
    z: 3.5,
    aimHeightM: 2.3,
    collisionRadiusM: 1.65,
    hitRadiusM: 1.85,
    maxHp: 65,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'glass_tower',
    rotY: Math.PI * 0.25,
    accentHex: 0xe879f9,
  },
  {
    id: 's02_dest_holo_e',
    kind: 'holo_ad_tower',
    labelJa: 'ガラスホロ広告塔 E',
    x: 17.0,
    y: 0,
    z: -8.0,
    aimHeightM: 2.3,
    collisionRadiusM: 1.65,
    hitRadiusM: 1.85,
    maxHp: 65,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'glass_tower',
    rotY: -Math.PI * 0.25,
    accentHex: 0xe879f9,
  },
  // ネオンセキュリティバリケード 2 基（外周裏路地脇）
  {
    id: 's02_dest_barr_w',
    kind: 'neon_barricade',
    labelJa: 'ネオンバリケード W',
    x: -29.5,
    y: 0,
    z: 4.5,
    aimHeightM: 1.15,
    collisionRadiusM: 1.7,
    hitRadiusM: 1.85,
    maxHp: 80,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'heavy_structure',
    rotY: Math.PI * 0.5,
    accentHex: 0xf59e0b,
  },
  {
    id: 's02_dest_barr_e',
    kind: 'neon_barricade',
    labelJa: 'ネオンバリケード E',
    x: 29.5,
    y: 0,
    z: -10.5,
    aimHeightM: 1.15,
    collisionRadiusM: 1.7,
    hitRadiusM: 1.85,
    maxHp: 80,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.PROP_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'heavy_structure',
    rotY: -Math.PI * 0.5,
    accentHex: 0xf59e0b,
  },
] as const;

/**
 * 主ビル棟 6 棟の南側面 (+Z) 低層部に装着される破壊可能な外壁ネオン看板／ガラスパネル（計 6 枚）。
 * 主ビル本体は遮蔽物として残るが、パネルはダメージで砕け散る部位破壊ギミック。
 */
export const SECTOR02_FACADE_PANELS: readonly VrDestructibleSpec[] =
  SECTOR02_COVER_MONOLITHS.map((m, idx) => ({
    id: `s02_facade_panel_${idx}`,
    kind: 'facade_neon_panel' as const,
    labelJa: `外壁ネオンパネル ${idx + 1}`,
    x: m.x,
    y: 3.4,
    z: m.z + m.depthZ * 0.5 + 0.08,
    aimHeightM: 3.4,
    collisionRadiusM: 0,
    hitRadiusM: 1.65,
    maxHp: 45,
    scoreReward: VR_DESTRUCTIBLE_CONSTANTS.FACADE_PANEL_SCORE_REWARD,
    energyReward: VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN,
    sfxStyle: 'glass_panel' as const,
    hostMonolithId: m.id,
    rotY: 0,
    accentHex: idx % 2 === 0 ? 0x38f6ff : 0xe879f9,
  }));

export const SECTOR02_ALL_DESTRUCTIBLES: readonly VrDestructibleSpec[] = [
  ...SECTOR02_DESTRUCTIBLE_PROPS,
  ...SECTOR02_FACADE_PANELS,
];

export function createInitialSector02DestructibleStates(
  specs: readonly VrDestructibleSpec[] = SECTOR02_ALL_DESTRUCTIBLES,
): VrDestructibleRuntimeState[] {
  return specs.map((spec) => ({
    ...spec,
    hp: spec.maxHp,
    destroyed: false,
    hitFlashTimerSec: 0,
  }));
}

export interface VrDestructibleDamageResult {
  readonly nextStates: readonly VrDestructibleRuntimeState[];
  readonly hit: boolean;
  readonly destroyedNow: boolean;
  readonly target: VrDestructibleRuntimeState | null;
  readonly scoreReward: number;
  readonly energyReward: number;
}

export function applyDamageToDestructible(
  states: readonly VrDestructibleRuntimeState[],
  targetId: string,
  rawDamage: number,
): VrDestructibleDamageResult {
  const dmg = Math.max(0, Math.round(sanitizeNonNegativeNumber(rawDamage, 0)));
  if (dmg <= 0 || states.length === 0) {
    return {
      nextStates: states,
      hit: false,
      destroyedNow: false,
      target: null,
      scoreReward: 0,
      energyReward: 0,
    };
  }

  let foundIdx = -1;
  for (let i = 0; i < states.length; i += 1) {
    if (states[i].id === targetId) {
      foundIdx = i;
      break;
    }
  }
  if (foundIdx < 0 || states[foundIdx].destroyed) {
    return {
      nextStates: states,
      hit: false,
      destroyedNow: false,
      target: null,
      scoreReward: 0,
      energyReward: 0,
    };
  }

  const prev = states[foundIdx];
  const nextHp = Math.max(0, prev.hp - dmg);
  const destroyedNow = nextHp <= 0;
  const updated: VrDestructibleRuntimeState = {
    ...prev,
    hp: nextHp,
    destroyed: destroyedNow,
    hitFlashTimerSec: destroyedNow
      ? 0
      : VR_DESTRUCTIBLE_CONSTANTS.HIT_FLASH_DURATION_SEC,
  };
  const nextStates = states.slice();
  nextStates[foundIdx] = updated;

  return {
    nextStates,
    hit: true,
    destroyedNow,
    target: updated,
    scoreReward: destroyedNow ? updated.scoreReward : 0,
    energyReward: destroyedNow ? updated.energyReward : 0,
  };
}

export interface VrDestructibleMultiDamageResult {
  readonly nextStates: readonly VrDestructibleRuntimeState[];
  readonly hitIds: readonly string[];
  readonly destroyedTargets: readonly VrDestructibleRuntimeState[];
  readonly totalScoreReward: number;
  readonly totalEnergyReward: number;
}

export function applyAreaDamageToDestructibles(
  states: readonly VrDestructibleRuntimeState[],
  centerX: number,
  centerZ: number,
  radiusM: number,
  rawDamage: number,
): VrDestructibleMultiDamageResult {
  const safeR = Math.max(0, sanitizeNonNegativeNumber(radiusM, 0));
  const dmg = Math.max(0, Math.round(sanitizeNonNegativeNumber(rawDamage, 0)));
  if (dmg <= 0 || safeR <= 0 || states.length === 0) {
    return {
      nextStates: states,
      hitIds: [],
      destroyedTargets: [],
      totalScoreReward: 0,
      totalEnergyReward: 0,
    };
  }

  let cur = states;
  const hitIds: string[] = [];
  const destroyedTargets: VrDestructibleRuntimeState[] = [];
  let totalScoreReward = 0;
  let totalEnergyReward = 0;

  for (let i = 0; i < states.length; i += 1) {
    const d = states[i];
    if (d.destroyed) continue;
    const dist = Math.hypot(d.x - centerX, d.z - centerZ);
    if (dist <= safeR + d.hitRadiusM) {
      const res = applyDamageToDestructible(cur, d.id, dmg);
      if (res.hit) {
        cur = res.nextStates;
        hitIds.push(d.id);
        if (res.destroyedNow && res.target !== null) {
          destroyedTargets.push(res.target);
          totalScoreReward += res.scoreReward;
          totalEnergyReward += res.energyReward;
        }
      }
    }
  }

  return {
    nextStates: cur,
    hitIds,
    destroyedTargets,
    totalScoreReward,
    totalEnergyReward,
  };
}

export function applyLineDamageToDestructibles(
  states: readonly VrDestructibleRuntimeState[],
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  lengthM: number,
  halfWidthM: number,
  rawDamage: number,
): VrDestructibleMultiDamageResult {
  const safeLen = Math.max(0, sanitizeNonNegativeNumber(lengthM, 0));
  const safeHalfW = Math.max(0, sanitizeNonNegativeNumber(halfWidthM, 0));
  const dmg = Math.max(0, Math.round(sanitizeNonNegativeNumber(rawDamage, 0)));
  const dirLen = Math.hypot(dirX, dirZ);
  if (dmg <= 0 || safeLen <= 0 || dirLen <= 1e-6 || states.length === 0) {
    return {
      nextStates: states,
      hitIds: [],
      destroyedTargets: [],
      totalScoreReward: 0,
      totalEnergyReward: 0,
    };
  }

  const nx = dirX / dirLen;
  const nz = dirZ / dirLen;
  let cur = states;
  const hitIds: string[] = [];
  const destroyedTargets: VrDestructibleRuntimeState[] = [];
  let totalScoreReward = 0;
  let totalEnergyReward = 0;

  for (let i = 0; i < states.length; i += 1) {
    const d = states[i];
    if (d.destroyed) continue;
    const vx = d.x - originX;
    const vz = d.z - originZ;
    const along = vx * nx + vz * nz;
    if (along < -d.hitRadiusM || along > safeLen + d.hitRadiusM) continue;
    const clampedT = Math.max(0, Math.min(safeLen, along));
    const cx = originX + nx * clampedT;
    const cz = originZ + nz * clampedT;
    const perpDist = Math.hypot(d.x - cx, d.z - cz);
    if (perpDist <= safeHalfW + d.hitRadiusM) {
      const res = applyDamageToDestructible(cur, d.id, dmg);
      if (res.hit) {
        cur = res.nextStates;
        hitIds.push(d.id);
        if (res.destroyedNow && res.target !== null) {
          destroyedTargets.push(res.target);
          totalScoreReward += res.scoreReward;
          totalEnergyReward += res.energyReward;
        }
      }
    }
  }

  return {
    nextStates: cur,
    hitIds,
    destroyedTargets,
    totalScoreReward,
    totalEnergyReward,
  };
}

export function tickDestructibleHitFlashes(
  states: readonly VrDestructibleRuntimeState[],
  dtSec: number,
): readonly VrDestructibleRuntimeState[] {
  const safeDt = sanitizeNonNegativeNumber(dtSec, 0);
  if (safeDt <= 0 || states.length === 0) return states;

  let changed = false;
  let next: VrDestructibleRuntimeState[] | null = null;
  for (let i = 0; i < states.length; i += 1) {
    const d = states[i];
    if (d.hitFlashTimerSec > 0) {
      if (!changed) {
        next = states.slice();
        changed = true;
      }
      if (next !== null) {
        next[i] = {
          ...d,
          hitFlashTimerSec: Math.max(0, d.hitFlashTimerSec - safeDt),
        };
      }
    }
  }
  return changed && next !== null ? next : states;
}

export function formatDestructionPopupLabel(
  scoreGain: number,
  energyGain: number,
  isFacadePanel: boolean,
): string {
  const safeScore = Math.max(0, Math.floor(sanitizeNonNegativeNumber(scoreGain, 0)));
  const safeEn = Math.max(0, Math.floor(sanitizeNonNegativeNumber(energyGain, 0)));
  const headline = isFacadePanel ? 'PANEL BREAK!' : 'OBJECT BREAK!';
  return `💥 ${headline} +${safeScore} (+${safeEn} EN)`;
}

/**
 * 高い電脳ビル街でのカメラ壁めり込みを防止する 2D 安全距離算出純粋関数。
 * プレイヤー `(playerX, playerZ)` から理想カメラ `(idealCamX, idealCamZ)` への線分を
 * 既存 `intersectSegmentWithMonoliths2D` で検査し、遮蔽がある場合は手前マージンまで短縮した距離を返す。
 */
export function computeSafeVrCameraDistance2D(params: {
  readonly playerX: number;
  readonly playerZ: number;
  readonly idealCamX: number;
  readonly idealCamZ: number;
  readonly monoliths: readonly VrCoverMonolithSpec[];
  readonly wallMarginM?: number;
  readonly minSafeDistM?: number;
  readonly paddingM?: number;
}): VrCameraWallAvoidanceResult {
  const px = Number.isFinite(params.playerX) ? params.playerX : 0;
  const pz = Number.isFinite(params.playerZ) ? params.playerZ : 0;
  const cx = Number.isFinite(params.idealCamX) ? params.idealCamX : px;
  const cz = Number.isFinite(params.idealCamZ) ? params.idealCamZ : pz;
  const idealDist = Math.hypot(cx - px, cz - pz);

  if (idealDist <= 1e-4 || params.monoliths.length === 0) {
    return {
      obstructed: false,
      safeDistanceM: idealDist,
      hitMonolithId: null,
    };
  }

  const wallMarginM = Math.max(
    0,
    sanitizeNonNegativeNumber(
      params.wallMarginM ?? VR_DESTRUCTIBLE_CONSTANTS.CAMERA_WALL_MARGIN_M,
      VR_DESTRUCTIBLE_CONSTANTS.CAMERA_WALL_MARGIN_M,
    ),
  );
  const minSafeDistM = Math.max(
    0.5,
    sanitizeNonNegativeNumber(
      params.minSafeDistM ?? VR_DESTRUCTIBLE_CONSTANTS.CAMERA_MIN_SAFE_DIST_M,
      VR_DESTRUCTIBLE_CONSTANTS.CAMERA_MIN_SAFE_DIST_M,
    ),
  );
  const paddingM = Math.max(
    0,
    sanitizeNonNegativeNumber(
      params.paddingM ?? VR_DESTRUCTIBLE_CONSTANTS.CAMERA_COLLISION_PADDING_M,
      VR_DESTRUCTIBLE_CONSTANTS.CAMERA_COLLISION_PADDING_M,
    ),
  );

  const hit = intersectSegmentWithMonoliths2D(
    px,
    pz,
    cx,
    cz,
    params.monoliths,
    paddingM,
  );
  if (!hit.hit) {
    return {
      obstructed: false,
      safeDistanceM: idealDist,
      hitMonolithId: null,
    };
  }

  const effectiveMin = Math.min(minSafeDistM, idealDist);
  const safeDistanceM = Math.max(
    effectiveMin,
    Math.min(idealDist, hit.distanceM - wallMarginM),
  );
  return {
    obstructed: true,
    safeDistanceM,
    hitMonolithId: hit.monolithId,
  };
}

// =============================================================================
// PR #10A (UPGRADE-ZF8A-VR-SUIT-CUSTOMIZE): スーツカスタム純粋ロジック（ステータス補正なし）
// =============================================================================

const SUIT_COLOR_MAP: ReadonlyMap<string, VrSuitColorDef> = new Map(
  VR_SUIT_COLOR_CATALOG.map((c) => [c.id, c]),
);

const SUIT_PART_MAP: ReadonlyMap<string, VrSuitPartDef> = new Map(
  VR_SUIT_PART_CATALOG.map((p) => [p.id, p]),
);

function getDiverRankOrder(rank: VrDiverRank): number {
  switch (rank) {
    case 'UNRANKED':
      return 0;
    case 'RANK_E':
      return 1;
    case 'RANK_D':
      return 2;
    case 'RANK_C':
      return 3;
    case 'RANK_B':
      return 4;
    case 'RANK_A':
      return 5;
    case 'RANK_S':
      return 6;
  }
}

export function getVrSuitTierOrder(tier: VrSuitTier): number {
  return VR_SUIT_TIER_META[tier].order;
}

export function getVrSuitColorDef(colorId: VrSuitColorId): VrSuitColorDef {
  return SUIT_COLOR_MAP.get(colorId) ?? VR_SUIT_COLOR_CATALOG[0];
}

export function getVrSuitPartDef(partId: VrSuitPartId): VrSuitPartDef {
  return SUIT_PART_MAP.get(partId) ?? VR_SUIT_PART_CATALOG[0];
}

export function getVrSuitItemDef(
  itemId: VrSuitItemId,
): VrSuitColorDef | VrSuitPartDef | null {
  return SUIT_COLOR_MAP.get(itemId) ?? SUIT_PART_MAP.get(itemId) ?? null;
}

export function getVrSuitPartsBySlot(
  slot: VrSuitPartSlot,
): readonly VrSuitPartDef[] {
  return VR_SUIT_PART_CATALOG.filter((p) => p.category === slot);
}

/**
 * 装備中（または試着中）の 4 部位の最高階級から総合階級バッジ（STANDARD/PRO/ELITE/ICON）を算出する。
 */
export function computeOverallVrSuitTier(
  selection: VrSuitCustomSelection,
): VrSuitTier {
  const tiers: VrSuitTier[] = [
    getVrSuitColorDef(selection.colorId).tier,
    getVrSuitPartDef(selection.headId).tier,
    getVrSuitPartDef(selection.shoulderId).tier,
    getVrSuitPartDef(selection.backId).tier,
  ];
  let bestTier: VrSuitTier = 'standard';
  let bestOrder = getVrSuitTierOrder('standard');
  for (let i = 0; i < tiers.length; i += 1) {
    const ord = getVrSuitTierOrder(tiers[i]);
    if (ord > bestOrder) {
      bestOrder = ord;
      bestTier = tiers[i];
    }
  }
  return bestTier;
}

export function evaluateVrSuitItemUnlock(params: {
  readonly itemId: VrSuitItemId;
  readonly profile: ZeroFrontierDiverProfile;
  readonly economy: ZeroFrontierEconomyState;
  readonly suitCustom: VrSuitCustomSaveData;
}): VrSuitItemUnlockStatus {
  const def = getVrSuitItemDef(params.itemId);
  if (!def) {
    return {
      itemId: params.itemId,
      unlocked: false,
      unlockSource: 'locked',
      canPurchase: false,
      purchaseBlockReason: 'unknown_item',
      costZc: 0,
      missingZc: 0,
      requiredRank: null,
    };
  }

  const unlock = def.unlock;
  const costZc = Math.max(0, Math.floor(unlock.costZc));
  const currentZc = Math.max(0, Math.floor(params.economy.zc));
  const playerRankOrder = getDiverRankOrder(params.profile.diverRank);

  const requiredRank: VrDiverRank | null =
    unlock.purchaseMinRank ?? unlock.autoUnlockRank ?? null;

  let unlockSource: VrSuitUnlockSource = 'locked';
  if (unlock.initialOwned) {
    unlockSource = 'initial';
  } else if (params.suitCustom.purchasedIds.includes(params.itemId)) {
    unlockSource = 'purchased';
  } else if (params.suitCustom.worldUnlockedIds.includes(params.itemId)) {
    unlockSource = 'world';
  } else if (unlock.autoUnlockBeatBlaze && params.profile.beatBlazeRecord) {
    unlockSource = 'blaze';
  } else if (
    unlock.autoUnlockRank !== undefined &&
    playerRankOrder >= getDiverRankOrder(unlock.autoUnlockRank)
  ) {
    unlockSource = 'rank';
  }

  if (unlockSource !== 'locked') {
    return {
      itemId: params.itemId,
      unlocked: true,
      unlockSource,
      canPurchase: false,
      purchaseBlockReason: 'already_unlocked',
      costZc,
      missingZc: 0,
      requiredRank,
    };
  }

  if (costZc <= 0) {
    return {
      itemId: params.itemId,
      unlocked: false,
      unlockSource: 'locked',
      canPurchase: false,
      purchaseBlockReason: 'rank_auto_only',
      costZc: 0,
      missingZc: 0,
      requiredRank,
    };
  }

  if (
    unlock.purchaseMinRank !== undefined &&
    playerRankOrder < getDiverRankOrder(unlock.purchaseMinRank)
  ) {
    return {
      itemId: params.itemId,
      unlocked: false,
      unlockSource: 'locked',
      canPurchase: false,
      purchaseBlockReason: 'rank_required',
      costZc,
      missingZc: Math.max(0, costZc - currentZc),
      requiredRank: unlock.purchaseMinRank,
    };
  }

  if (currentZc < costZc) {
    return {
      itemId: params.itemId,
      unlocked: false,
      unlockSource: 'locked',
      canPurchase: false,
      purchaseBlockReason: 'insufficient_zc',
      costZc,
      missingZc: costZc - currentZc,
      requiredRank,
    };
  }

  return {
    itemId: params.itemId,
    unlocked: false,
    unlockSource: 'locked',
    canPurchase: true,
    purchaseBlockReason: 'ok',
    costZc,
    missingZc: 0,
    requiredRank,
  };
}

function applyItemToSuitSelection(
  base: VrSuitCustomSaveData,
  def: VrSuitColorDef | VrSuitPartDef,
): VrSuitCustomSaveData {
  const next: VrSuitCustomSaveData = {
    colorId: base.colorId,
    headId: base.headId,
    shoulderId: base.shoulderId,
    backId: base.backId,
    purchasedIds: [...base.purchasedIds],
    worldUnlockedIds: [...base.worldUnlockedIds],
  };
  if (def.category === 'color') {
    next.colorId = def.id as VrSuitColorId;
  } else if (def.category === 'head') {
    next.headId = def.id as VrSuitHeadPartId;
  } else if (def.category === 'shoulder') {
    next.shoulderId = def.id as VrSuitShoulderPartId;
  } else {
    next.backId = def.id as VrSuitBackPartId;
  }
  return next;
}

/**
 * 装備中スロットに未解放アイテムが混入している場合（破損セーブ等）のみ初期標準へ安全に戻す。
 */
export function resolveSafeEquippedSuitCustom(
  suitCustom: VrSuitCustomSaveData,
  profile: ZeroFrontierDiverProfile,
  economy: ZeroFrontierEconomyState,
): VrSuitCustomSaveData {
  const check = (itemId: VrSuitItemId): boolean =>
    evaluateVrSuitItemUnlock({ itemId, profile, economy, suitCustom }).unlocked;
  return {
    colorId: check(suitCustom.colorId) ? suitCustom.colorId : 'unit_white',
    headId: check(suitCustom.headId) ? suitCustom.headId : 'head_standard',
    shoulderId: check(suitCustom.shoulderId)
      ? suitCustom.shoulderId
      : 'shoulder_standard',
    backId: check(suitCustom.backId) ? suitCustom.backId : 'back_standard',
    purchasedIds: [...suitCustom.purchasedIds],
    worldUnlockedIds: [...suitCustom.worldUnlockedIds],
  };
}

export function equipVrSuitItem(params: {
  readonly itemId: VrSuitItemId;
  readonly profile: ZeroFrontierDiverProfile;
  readonly economy: ZeroFrontierEconomyState;
  readonly suitCustom: VrSuitCustomSaveData;
}): VrSuitEquipResult {
  const def = getVrSuitItemDef(params.itemId);
  if (!def) {
    return {
      ok: false,
      reason: 'unknown_item',
      itemId: params.itemId,
      nextSuitCustom: {
        ...params.suitCustom,
        purchasedIds: [...params.suitCustom.purchasedIds],
        worldUnlockedIds: [...params.suitCustom.worldUnlockedIds],
      },
    };
  }
  const status = evaluateVrSuitItemUnlock(params);
  if (!status.unlocked) {
    return {
      ok: false,
      reason: 'locked',
      itemId: params.itemId,
      nextSuitCustom: {
        ...params.suitCustom,
        purchasedIds: [...params.suitCustom.purchasedIds],
        worldUnlockedIds: [...params.suitCustom.worldUnlockedIds],
      },
    };
  }
  return {
    ok: true,
    reason: 'ok',
    itemId: params.itemId,
    nextSuitCustom: applyItemToSuitSelection(params.suitCustom, def),
  };
}

/**
 * ZC のみを消費してスーツカラー／パーツを購入し、即座に装備する（現実の円には一切触れない）。
 */
export function purchaseVrSuitItem(params: {
  readonly itemId: VrSuitItemId;
  readonly profile: ZeroFrontierDiverProfile;
  readonly economy: ZeroFrontierEconomyState;
  readonly suitCustom: VrSuitCustomSaveData;
}): VrSuitPurchaseResult {
  const def = getVrSuitItemDef(params.itemId);
  const currentZc = Math.max(0, Math.floor(params.economy.zc));
  if (!def) {
    const reason: VrSuitPurchaseBlockReason = 'unknown_item';
    return {
      ok: false,
      reason,
      itemId: params.itemId,
      zcSpent: 0,
      nextZc: currentZc,
      nextSuitCustom: {
        ...params.suitCustom,
        purchasedIds: [...params.suitCustom.purchasedIds],
        worldUnlockedIds: [...params.suitCustom.worldUnlockedIds],
      },
    };
  }

  const status = evaluateVrSuitItemUnlock(params);
  if (!status.canPurchase) {
    return {
      ok: false,
      reason: status.purchaseBlockReason,
      itemId: params.itemId,
      zcSpent: 0,
      nextZc: currentZc,
      nextSuitCustom: {
        ...params.suitCustom,
        purchasedIds: [...params.suitCustom.purchasedIds],
        worldUnlockedIds: [...params.suitCustom.worldUnlockedIds],
      },
    };
  }

  const purchasedIds = params.suitCustom.purchasedIds.includes(params.itemId)
    ? [...params.suitCustom.purchasedIds]
    : [...params.suitCustom.purchasedIds, params.itemId];
  const withPurchase: VrSuitCustomSaveData = {
    ...params.suitCustom,
    purchasedIds,
    worldUnlockedIds: [...params.suitCustom.worldUnlockedIds],
  };
  return {
    ok: true,
    reason: 'ok',
    itemId: params.itemId,
    zcSpent: status.costZc,
    nextZc: Math.max(0, currentZc - status.costZc),
    nextSuitCustom: applyItemToSuitSelection(withPurchase, def),
  };
}

/**
 * PR #10B（現実の竹芝・街連動）用のクリーンな解放受け口。
 */
export function grantWorldUnlockedSuitItem(
  suitCustom: VrSuitCustomSaveData,
  itemId: VrSuitItemId,
): { readonly granted: boolean; readonly nextSuitCustom: VrSuitCustomSaveData } {
  const cloned: VrSuitCustomSaveData = {
    colorId: suitCustom.colorId,
    headId: suitCustom.headId,
    shoulderId: suitCustom.shoulderId,
    backId: suitCustom.backId,
    purchasedIds: [...suitCustom.purchasedIds],
    worldUnlockedIds: [...suitCustom.worldUnlockedIds],
  };
  if (!getVrSuitItemDef(itemId) || cloned.worldUnlockedIds.includes(itemId)) {
    return { granted: false, nextSuitCustom: cloned };
  }
  cloned.worldUnlockedIds.push(itemId);
  return { granted: true, nextSuitCustom: cloned };
}

