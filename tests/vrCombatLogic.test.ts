import assert from 'node:assert/strict';
import {
  VR_HIDDEN_BROKER_FREE_TIPS,
  VR_HIDDEN_BROKER_OFFERS,
  buildTakeshibaVrRankDialogueEntries,
  buildZeroFrontierTvBroadcast,
  evaluateHiddenBrokerOffer,
  evaluateOffBlazeEncounter,
  pickTakeshibaNpcVrLine,
} from '../src/vr/vrWorldLinkLogic.ts';
import {
  createDefaultVrWorldLinkSave,
  createDefaultZeroFrontierSave,
} from '../src/vr/vrTypes.ts';
import {
  SECTOR02_BLAZE_INTERRUPT_LINES,
  SECTOR02_BOOST_PADS,
  SECTOR02_COVER_MONOLITHS,
  SECTOR02_DATA_RELAYS,
  SECTOR02_DESTRUCTIBLE_PROPS,
  SECTOR02_FACADE_PANELS,
  SECTOR02_ALL_DESTRUCTIBLES,
  VR_BOSS_ATLAS_ONDEMAND_SFX_KEYS,
  VR_BOSS_PROFILES,
  VR_LOBBY_ONDEMAND_SFX_KEYS,
  VR_PRELOAD_SFX_KEYS,
  VR_REAL_SFX_CATALOG,
  VR_SECTOR02_ONDEMAND_SFX_KEYS,
  VR_STAGE_ARENA_DEFINITIONS,
  VR_STORY_THEATER_CATALOG,
  VrChapter1TutorialStateMachine,
  VrCombatLogicEngine,
  VrDiveCommsController,
  VrKacchoAdviceController,
  VrKacchoCombarQueue,
  applyAreaDamageToDestructibles,
  applyBossAtlasDamage,
  applyCombatRewardsToEconomy,
  applyDamageToDataRelay,
  applyDamageToDestructible,
  applyLineDamageToDestructibles,
  buildAriaReceptionDialogue,
  buildDataRelayHudSnapshot,
  buildKacchoCombarEntry,
  buildKacchoOpeningCallText,
  buildOfficialRankingBoard,
  buildVrDefeatHint,
  buildVrSfxUrl,
  buildVrStoryImageUrl,
  buyZCardWithYen,
  canExecuteVrCombatAction,
  canTriggerAudienceCheer,
  clampPositionToStageArena,
  combineVrCombatFovOffsetDeg,
  computeBoostPadFovOffsetDeg,
  computeBossAtlasLaserSweepState,
  computeClusterPulseTrigger,
  computeDodgeCooldownScale,
  computeEnemyTimeScale,
  computeGlobalDiverPopulation,
  computePlayerAttackEffect,
  computePlayerHitKnockback,
  computePlayerSpeedMultiplier,
  computeProvisionalOfficialRank,
  computeOverallVrSuitTier,
  computeSafeVrCameraDistance2D,
  computeVrCombatClearRewards,
  computeVrCombatScoreAndRank,
  computeVrDiveTransitionState,
  computeWorldRankStats,
  computeZCardCombatModifiers,
  computeZeroNovaFxState,
  computeZeroNovaKnockbackOffset,
  createInitialBoostBuffState,
  createInitialBoostPadRuntimeStates,
  createInitialBossAtlasState,
  createInitialDataRelayStates,
  createInitialSector02DestructibleStates,
  didBeatBlazeRecord,
  drawEvolutionChoices,
  equipVrSuitItem,
  evaluateAtlasBusterSequence,
  evaluateBlazePace,
  evaluateDiverRankProgression,
  evaluatePlasmaBladeSequence,
  evaluatePlayerDamageFeedbackState,
  evaluateRealSfxPlaybackPlan,
  evaluateReversalTiming,
  evaluateSniperLaserLine,
  evaluateVrSuitItemUnlock,
  evaluateVrVsCardState,
  formatDestructionPopupLabel,
  formatSpecialCutinHeadline,
  formatSpecialHitPopupLabel,
  getDataRelayBarrierDamageMult,
  getRequiredSfxKeysForEquippedCards,
  getShopCardAvailability,
  getStageArenaDefinition,
  getVrDiveSectorCode,
  getVrStoryMissionDef,
  getVrSuitPartsBySlot,
  getVrVsCardSpec,
  getZCardDefById,
  getZCardEquipSlotLimit,
  grantWorldUnlockedSuitItem,
  intersectSegmentWithMonoliths2D,
  isBossAtlasUnlocked,
  isPointInsideTelegraphHazard,
  isSector02CyberTakeshibaUnlocked,
  issueBulkNrPendingCards,
  issueSinglePendingCard,
  normalizeStoryMissionId,
  purchaseVrSuitItem,
  recordSeenStoryMissionId,
  resolveCircleMonoliths2D,
  resolveSafeEquippedSuitCustom,
  sanitizeZeroFrontierDiverProfile,
  sanitizeZeroFrontierEconomy,
  selectBossAtlasDiveCommsScript,
  selectNextBossAtlasAttack,
  selectSector01DiveCommsScript,
  selectSector02DiveCommsScript,
  sellZCardForYen,
  shouldAutoPlayStoryTheater,
  shouldEmitLowShieldPulse,
  shouldRunChapter1Tutorial,
  shouldShowVrVsCard,
  simulateTimedCombatSequence,
  stepBoostPadsAndBuff,
  stepBossAtlasState,
  toggleEquipZCard,
  type VrTimedCombatCommand,
} from '../src/vr/vrCombatLogic.ts';
import {
  VR_BOOST_PAD_CONSTANTS,
  VR_BOSS_ATLAS_CONSTANTS,
  VR_COMBAT_CONSTANTS,
  VR_DAMAGE_FEEDBACK_CONSTANTS,
  VR_DATA_RELAY_CONSTANTS,
  VR_DIVE_TRANSITION_CONSTANTS,
  VR_EVOLUTION_CATALOG,
  VR_KACCHO_ADVICE_CONSTANTS,
  VR_DESTRUCTIBLE_CONSTANTS,
  VR_SECTOR02_BLAZE_CONSTANTS,
  VR_SPECIAL_MOVE_CONSTANTS,
  VR_SUIT_COLOR_CATALOG,
  VR_SUIT_PART_CATALOG,
  VR_SUIT_TIER_META,
  VR_TUTORIAL_CONSTANTS,
  VR_VS_CARD_CONSTANTS,
  type VrCombatActionKind,
  type VrCombatResultSummary,
  type VrDefeatReasonKind,
  type VrEvolutionId,
  type VrKacchoCombarTrigger,
  type VrTelegraphWaveSpec,
} from '../src/vr/vrCombatTypes.ts';
import {
  VR_LEGENDARY_RANKERS,
  VR_OFFICIAL_TOP_RANKERS,
  VR_ZCARD_CATALOG,
  VR_ZCARD_MAX_PENDING_DROPS,
  createDefaultVrSuitCustomSave,
  createDefaultZeroFrontierDiverProfile,
  createDefaultZeroFrontierEconomy,
  type VrAccessMode,
  type VrDiverRank,
  type VrScenePhase,
  type VrStageId,
  type VrTargetKind,
  type VrZCardId,
} from '../src/vr/vrTypes.ts';
import { sanitizeZeroFrontierSave } from '../src/vr/vrSafetyGuard.ts';

let passed = 0;

function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

function makeWave(
  patch: Partial<VrTelegraphWaveSpec> & {
    attackId: string;
    impactMissionTimeSec: number;
  },
): VrTelegraphWaveSpec {
  return {
    sourceEnemyId: 'enemy_1',
    sourceKind: 'sentinel_02',
    shape: 'ring',
    strength: 'normal',
    originX: 0,
    originY: 0,
    originZ: 0,
    dirX: 0,
    dirZ: 1,
    radiusM: 4.0,
    lengthM: 0,
    spawnMissionTimeSec: Math.max(0, patch.impactMissionTimeSec - 1.0),
    damage: 25,
    ...patch,
  };
}

function advanceExact(
  engine: VrCombatLogicEngine,
  targetSec: number,
  playerX = 0,
  playerZ = 0,
): void {
  while (engine.getMissionTimeSec() + VR_COMBAT_CONSTANTS.FLOAT_EPS < targetSec) {
    const remaining = targetSec - engine.getMissionTimeSec();
    const dt = Math.min(VR_COMBAT_CONSTANTS.MAX_DT_SEC, remaining);
    engine.step(dt, playerX, playerZ);
  }
}

// =============================================================================
// 1. 回避クールダウン 0.8s、クールダウン中の連打で無敵時間が延長されないこと
// =============================================================================
test('1. Dodge cooldown 0.8s & mashing during cooldown never extends invulnerability', () => {
  const engine = new VrCombatLogicEngine();
  assert.equal(
    engine.startRun({
      runId: 1,
      stageId: 'chapter1_lab',
      accessMode: 'action',
    }),
    true,
  );

  // 移動入力ありの回避（正規化方向確認）
  const first = engine.tryStartDodge({
    eventRunId: 1,
    moveInputX: 3,
    moveInputZ: 4,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(first.started, true);
  assert.equal(first.reason, 'ok');
  assert.ok(Math.abs(first.dashDirX - 0.6) < 1e-9);
  assert.ok(Math.abs(first.dashDirZ - 0.8) < 1e-9);

  const state0 = engine.getState();
  assert.ok(
    Math.abs(state0.dodgeCooldownRemainingSec - 0.8) < 1e-6,
    `Expected 0.8s cooldown, got ${state0.dodgeCooldownRemainingSec}`,
  );
  assert.ok(
    Math.abs(state0.invulnRemainingSec - VR_COMBAT_CONSTANTS.DODGE_INVULN_SEC) <
      1e-6,
  );

  // 0.15s 経過後（無敵残り 0.09s、クールダウン残り 0.65s）に連打しても無敵が一切延長されない
  advanceExact(engine, 0.15);
  const invulnBeforeMash = engine.getState().invulnRemainingSec;
  assert.ok(Math.abs(invulnBeforeMash - 0.09) < 1e-6);

  for (let i = 0; i < 10; i += 1) {
    const mash = engine.tryStartDodge({
      eventRunId: 1,
      moveInputX: 1,
      moveInputZ: 0,
      playerYaw: 0,
      playerX: 0,
      playerZ: 0,
    });
    assert.equal(mash.started, false);
    assert.equal(mash.reason, 'cooldown');
  }
  const invulnAfterMash = engine.getState().invulnRemainingSec;
  assert.equal(invulnAfterMash, invulnBeforeMash);

  // 0.25s 経過（無敵終了済み・クールダウン残り 0.55s）での連打でも無敵が復活しない
  advanceExact(engine, 0.25);
  assert.equal(engine.getState().invulnRemainingSec, 0);
  const mashAfterInvuln = engine.tryStartDodge({
    eventRunId: 1,
    moveInputX: 0,
    moveInputZ: 0,
    playerYaw: Math.PI / 2,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(mashAfterInvuln.started, false);
  assert.equal(mashAfterInvuln.reason, 'cooldown');
  assert.equal(engine.getState().invulnRemainingSec, 0);

  // 0.79s ではまだクールダウン中
  advanceExact(engine, 0.79);
  const at079 = engine.tryStartDodge({
    eventRunId: 1,
    moveInputX: 0,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(at079.started, false);
  assert.equal(at079.reason, 'cooldown');

  // 0.80s 到達で再度回避可能＆無入力時はプレイヤー後方 (-sin(yaw), -cos(yaw))
  advanceExact(engine, 0.8);
  const second = engine.tryStartDodge({
    eventRunId: 1,
    moveInputX: 0.01,
    moveInputZ: 0.01,
    playerYaw: Math.PI / 2,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(second.started, true);
  assert.equal(second.reason, 'ok');
  assert.ok(Math.abs(second.dashDirX - -1) < 1e-9);
  assert.ok(Math.abs(second.dashDirZ - 0) < 1e-9);
});

// =============================================================================
// 2. 反転境界テスト（標準: PERFECT 0.22s / GOOD 0.36s, 練習: 0.40s）
// =============================================================================
test('2. Reversal window boundary precision (standard 0.22s/0.36s & practice 0.40s including IEEE-754 edge)', () => {
  const runBoundaryCase = (
    stageId: VrStageId,
    accessMode: VrAccessMode,
    dodgeAtSec: number,
    impactAtSec: number,
    expectedReversal: boolean,
    label: string,
  ): void => {
    const engine = new VrCombatLogicEngine();
    assert.equal(engine.startRun({ runId: 10, stageId, accessMode }), true);
    const registered = engine.registerTelegraphWave(
      makeWave({
        attackId: `atk_${label}`,
        sourceKind:
          stageId === 'practice_abstract' ? 'hologram_target' : 'sentinel_02',
        impactMissionTimeSec: impactAtSec,
      }),
      10,
    );
    assert.equal(registered, true);

    advanceExact(engine, dodgeAtSec, 0, 0);
    const res = engine.tryStartDodge({
      eventRunId: 10,
      moveInputX: 1,
      moveInputZ: 0,
      playerYaw: 0,
      playerX: 0,
      playerZ: 0,
    });
    assert.equal(res.started, true, `${label}: dodge should start`);
    assert.equal(
      res.reversalTriggered,
      expectedReversal,
      `${label}: expected reversal=${String(expectedReversal)}, got ${String(res.reversalTriggered)} (t=${engine.getMissionTimeSec()}, impact=${impactAtSec})`,
    );
  };

  // 標準 (chapter1_lab): GOOD window = 0.36s
  runBoundaryCase('chapter1_lab', 'action', 0.639, 1.0, false, 'std_0361');
  runBoundaryCase('chapter1_lab', 'action', 0.64, 1.0, true, 'std_0360');
  runBoundaryCase('chapter1_lab', 'action', 0.78, 1.0, true, 'std_0220_perfect');

  // 標準 0.000s 境界（timeToImpact === 0.000）
  {
    const engine = new VrCombatLogicEngine();
    assert.equal(
      engine.startRun({
        runId: 11,
        stageId: 'chapter1_lab',
        accessMode: 'action',
      }),
      true,
    );
    advanceExact(engine, 1.0, 0, 0);
    const now = engine.getMissionTimeSec();
    assert.equal(
      engine.registerTelegraphWave(
        makeWave({
          attackId: 'atk_std_0000',
          impactMissionTimeSec: now,
        }),
        11,
      ),
      true,
    );
    assert.equal(engine.isAnyWaveInReversalWindow(0, 0), true);
    const res = engine.tryStartDodge({
      eventRunId: 11,
      moveInputX: 0,
      moveInputZ: 1,
      playerYaw: 0,
      playerX: 0,
      playerZ: 0,
    });
    assert.equal(res.reversalTriggered, true);
    assert.equal(res.reversalGrade, 'perfect');
    assert.deepEqual(res.reversedAttackIds, ['atk_std_0000']);
  }

  // 練習 (practice_abstract): window = 0.40s（1.0 - 0.6 = 0.4 の IEEE-754 誤差含む）
  runBoundaryCase(
    'practice_abstract',
    'family',
    0.599,
    1.0,
    false,
    'prac_0401',
  );
  runBoundaryCase(
    'practice_abstract',
    'family',
    0.6,
    1.0,
    true,
    'prac_0400_ieee754',
  );
  runBoundaryCase(
    'practice_abstract',
    'family',
    0.601,
    1.0,
    true,
    'prac_0399',
  );

  // 範囲外では反転ウィンドウ内であっても反転不成立
  {
    const engine = new VrCombatLogicEngine();
    engine.startRun({
      runId: 12,
      stageId: 'chapter1_lab',
      accessMode: 'action',
    });
    engine.registerTelegraphWave(
      makeWave({
        attackId: 'atk_outside',
        originX: 0,
        originZ: 0,
        radiusM: 3.0,
        impactMissionTimeSec: 1.0,
      }),
      12,
    );
    advanceExact(engine, 0.9, 10, 10);
    assert.equal(engine.isAnyWaveInReversalWindow(10, 10), false);
    const res = engine.tryStartDodge({
      eventRunId: 12,
      moveInputX: 1,
      moveInputZ: 0,
      playerYaw: 0,
      playerX: 10,
      playerZ: 10,
    });
    assert.equal(res.started, true);
    assert.equal(res.reversalTriggered, false);
    assert.equal(res.totalEnergyGained, 0);
  }
});

// =============================================================================
// 3. 同一 attackId への重複接触・重複試行でエネルギーが二重加算されないこと（GOOD +35 / PERFECT +50 / 上限 100）
// =============================================================================
test('3. Same attackId never double-absorbs; GOOD +35, PERFECT +50, energy capped at 100', () => {
  // クールダウン 0 設定でも同一 attackId で重複吸収されないことを検証
  const engine = new VrCombatLogicEngine({ dodgeCooldownSec: 0 });
  assert.equal(
    engine.startRun({
      runId: 20,
      stageId: 'chapter1_lab',
      accessMode: 'action',
    }),
    true,
  );

  // 同一 attackId を共有する2つの重複セグメント波（timeToImpact = 0.30s -> GOOD +35）
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'dup_normal_1',
      strength: 'normal',
      impactMissionTimeSec: 1.0,
    }),
    20,
  );
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'dup_normal_1',
      strength: 'normal',
      impactMissionTimeSec: 1.0,
    }),
    20,
  );

  advanceExact(engine, 0.7);
  const firstRev = engine.tryStartDodge({
    eventRunId: 20,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(firstRev.reversalTriggered, true);
  assert.equal(firstRev.reversalGrade, 'good');
  assert.deepEqual(firstRev.reversedAttackIds, ['dup_normal_1']);
  assert.equal(firstRev.totalEnergyGained, 35);
  assert.equal(firstRev.energyAfter, 35);

  // 同一 attackId を再登録して再回避しても二重加算されない
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'dup_normal_1',
      strength: 'normal',
      impactMissionTimeSec: 0.85,
    }),
    20,
  );
  const dupAttempt = engine.tryStartDodge({
    eventRunId: 20,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(dupAttempt.started, true);
  assert.equal(dupAttempt.reversalTriggered, false);
  assert.equal(dupAttempt.totalEnergyGained, 0);
  assert.equal(dupAttempt.energyAfter, 35);

  // PERFECT (timeToImpact = 0.15s <= 0.22s) で +50 → 85
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'heavy_1',
      strength: 'heavy',
      impactMissionTimeSec: 0.85,
    }),
    20,
  );
  const heavyRev = engine.tryStartDodge({
    eventRunId: 20,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(heavyRev.reversalTriggered, true);
  assert.equal(heavyRev.reversalGrade, 'perfect');
  assert.equal(heavyRev.totalEnergyGained, 50);
  assert.equal(heavyRev.energyAfter, 85);
  assert.equal(heavyRev.heaviestStrength, 'heavy');
  assert.equal(heavyRev.novaBecameReady, false);

  // もう一度 PERFECT で 85 + 50 → 上限 100 クランプ（獲得 15、novaBecameReady = true）
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'heavy_2',
      strength: 'heavy',
      impactMissionTimeSec: 0.86,
    }),
    20,
  );
  const capRev = engine.tryStartDodge({
    eventRunId: 20,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(capRev.reversalTriggered, true);
  assert.equal(capRev.totalEnergyGained, 15);
  assert.equal(capRev.energyAfter, 100);
  assert.equal(capRev.novaBecameReady, true);
});

// =============================================================================
// 4. 3.0s 以内の連続反転でコンボ倍率が 1.0 → 1.1 → 1.2 → 1.3 → 1.4 → 1.5 で頭打ち、3.0s 超で 1.0 リセット
// =============================================================================
test('4. Reversal combo scales 1.0 -> 1.5 within 3.0s, caps at 1.5, and resets to 1.0 after > 3.0s', () => {
  const engine = new VrCombatLogicEngine();
  engine.startRun({
    runId: 30,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });

  const expectedMultipliers = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.5];
  let nextTime = 1.0;

  for (let i = 0; i < expectedMultipliers.length; i += 1) {
    const impactTime = nextTime + 0.1;
    engine.registerTelegraphWave(
      makeWave({
        attackId: `combo_atk_${i}`,
        impactMissionTimeSec: impactTime,
      }),
      30,
    );
    advanceExact(engine, nextTime);
    const res = engine.tryStartDodge({
      eventRunId: 30,
      moveInputX: 1,
      moveInputZ: 0,
      playerYaw: 0,
      playerX: 0,
      playerZ: 0,
    });
    assert.equal(res.reversalTriggered, true, `step ${i} should reverse`);
    assert.equal(
      res.comboMultiplierAfter,
      expectedMultipliers[i],
      `step ${i} combo expected ${expectedMultipliers[i]}, got ${res.comboMultiplierAfter}`,
    );
    // 1.0s 間隔（>= 0.8s 回避クールダウン、<= 3.0s コンボ維持）
    nextTime += 1.0;
  }

  assert.equal(engine.getState().maxComboMultiplier, 1.5);

  // 最後の反転（t = 7.0）からちょうど 3.0s 後（t = 10.0）ではまだ期限切れではない
  advanceExact(engine, 10.0);
  assert.equal(engine.getState().comboMultiplier, 1.5);

  // 3.0s を超えた瞬間（t = 10.02）に combo_expired が発火して 1.0 へリセットされる
  const expireEvents = engine.step(0.02, 0, 0);
  assert.ok(
    expireEvents.some((ev) => ev.type === 'combo_expired'),
    'Expected combo_expired event after > 3.0s',
  );
  assert.equal(engine.getState().comboMultiplier, 1.0);
  assert.equal(engine.getState().comboRemainingSec, 0);

  // リセット後の反転は 1.0× から再スタート
  const tAfterReset = engine.getMissionTimeSec() + 0.1;
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'combo_after_reset',
      impactMissionTimeSec: tAfterReset,
    }),
    30,
  );
  const afterReset = engine.tryStartDodge({
    eventRunId: 30,
    moveInputX: 0,
    moveInputZ: 1,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(afterReset.reversalTriggered, true);
  assert.equal(afterReset.comboMultiplierAfter, 1.0);
});

// =============================================================================
// 5. ZERO NOVA 発動時のエネルギー 100 消費＋周囲予告波一掃と、発動失敗時の未消費
// =============================================================================
test('5. ZERO NOVA consumes 100 energy and clears waves on success; consumes 0 on any failure', () => {
  const engine = new VrCombatLogicEngine({ dodgeCooldownSec: 0 });
  engine.startRun({
    runId: 40,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });

  // エネルギー 85（PERFECT +50 + GOOD +35、不足）での発動失敗 → 未消費
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'charge_1',
      strength: 'heavy',
      impactMissionTimeSec: 0.1, // PERFECT +50
    }),
    40,
  );
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'charge_2',
      strength: 'normal',
      impactMissionTimeSec: 0.3, // GOOD +35
    }),
    40,
  );
  const chargeRes = engine.tryStartDodge({
    eventRunId: 40,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(chargeRes.energyAfter, 85);

  const failLow = engine.tryCastZeroNova({ eventRunId: 40 });
  assert.equal(failLow.activated, false);
  assert.equal(failLow.reason, 'insufficient_energy');
  assert.equal(failLow.energyAfter, 85);
  assert.equal(engine.getState().energy, 85);

  // さらに反転で 100 到達
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'charge_3',
      strength: 'normal',
      impactMissionTimeSec: 0.1,
    }),
    40,
  );
  engine.tryStartDodge({
    eventRunId: 40,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(engine.getState().energy, 100);

  // 周囲にアクティブ予告波を3本登録
  engine.registerTelegraphWave(
    makeWave({ attackId: 'active_w1', impactMissionTimeSec: 1.5 }),
    40,
  );
  engine.registerTelegraphWave(
    makeWave({ attackId: 'active_w2', impactMissionTimeSec: 1.8 }),
    40,
  );
  engine.registerTelegraphWave(
    makeWave({ attackId: 'active_w3', impactMissionTimeSec: 2.0 }),
    40,
  );
  assert.equal(engine.getState().activeWaves.length, 3);

  // ポーズ中は失敗＆エネルギー未消費・波も維持
  engine.setPaused(true);
  const failPaused = engine.tryCastZeroNova({ eventRunId: 40 });
  assert.equal(failPaused.activated, false);
  assert.equal(failPaused.reason, 'paused');
  assert.equal(failPaused.energyAfter, 100);
  assert.equal(engine.getState().activeWaves.length, 3);
  engine.setPaused(false);

  // 古い runId は失敗＆エネルギー未消費
  const failStale = engine.tryCastZeroNova({ eventRunId: 39 });
  assert.equal(failStale.activated, false);
  assert.equal(failStale.reason, 'stale_run_id');
  assert.equal(failStale.energyAfter, 100);
  assert.equal(engine.getState().activeWaves.length, 3);

  // 正常発動 → エネルギー 100 消費＋予告波 3 本一掃
  const castOk = engine.tryCastZeroNova({ eventRunId: 40 });
  assert.equal(castOk.activated, true);
  assert.equal(castOk.reason, 'ok');
  assert.equal(castOk.energyAfter, 0);
  assert.equal(castOk.clearedWaveCount, 3);
  assert.equal(engine.getState().energy, 0);
  assert.equal(engine.getState().activeWaves.length, 0);
  assert.equal(engine.getState().zeroNovaUsedCount, 1);

  // 直後の2回目連打は残量不足で拒否
  const secondCast = engine.tryCastZeroNova({ eventRunId: 40 });
  assert.equal(secondCast.activated, false);
  assert.equal(secondCast.reason, 'insufficient_energy');

  // 非 stage（city）での発動も拒否＆未消費
  engine.resetToCity();
  const failCity = engine.tryCastZeroNova({ eventRunId: 40 });
  assert.equal(failCity.activated, false);
  assert.equal(failCity.reason, 'inactive_phase');
});

// =============================================================================
// 6. 制御端末起動によるエネルギー +35 補給＆シールド回復（反転なし初心者別解）
// =============================================================================
test('6. Control terminal grants +35 energy & +40 shield, enabling 0-reversal ZERO NOVA route', () => {
  const engine = new VrCombatLogicEngine();
  engine.startRun({
    runId: 50,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });

  // わざと被弾してシールド 100 -> 45 にする
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'dmg_wave',
      damage: 55,
      impactMissionTimeSec: 0.5,
    }),
    50,
  );
  advanceExact(engine, 0.55);
  assert.equal(engine.getState().shield, 45);
  assert.equal(engine.getState().reversalCount, 0);

  // 1回目端末起動: エネルギー 0 -> 35、シールド 45 -> 85
  const t1 = engine.tryActivateTerminal({ eventRunId: 50 });
  assert.equal(t1.activated, true);
  assert.equal(t1.energyGained, 35);
  assert.equal(t1.shieldHealed, 40);
  assert.equal(t1.energyAfter, 35);
  assert.equal(t1.shieldAfter, 85);
  assert.equal(t1.novaBecameReady, false);

  // クールダウン中は拒否
  const tCooldown = engine.tryActivateTerminal({ eventRunId: 50 });
  assert.equal(tCooldown.activated, false);
  assert.equal(tCooldown.reason, 'terminal_cooldown');

  // 12.0s 経過後に2回目起動: エネルギー 35 -> 70、シールド 85 -> 100（回復 15）
  advanceExact(
    engine,
    engine.getMissionTimeSec() +
      VR_COMBAT_CONSTANTS.TERMINAL_RECHARGE_COOLDOWN_SEC,
  );
  const t2 = engine.tryActivateTerminal({ eventRunId: 50 });
  assert.equal(t2.activated, true);
  assert.equal(t2.energyGained, 35);
  assert.equal(t2.shieldHealed, 15);
  assert.equal(t2.energyAfter, 70);
  assert.equal(t2.shieldAfter, 100);
  assert.equal(t2.novaBecameReady, false);

  // さらに 12.0s 経過後に3回目起動: エネルギー 70 -> 100（novaBecameReady = true）
  advanceExact(
    engine,
    engine.getMissionTimeSec() +
      VR_COMBAT_CONSTANTS.TERMINAL_RECHARGE_COOLDOWN_SEC,
  );
  const t3 = engine.tryActivateTerminal({ eventRunId: 50 });
  assert.equal(t3.activated, true);
  assert.equal(t3.energyGained, 30);
  assert.equal(t3.shieldHealed, 0);
  assert.equal(t3.energyAfter, 100);
  assert.equal(t3.novaBecameReady, true);

  // 反転 0 回のまま ZERO NOVA 発動可能！
  assert.equal(engine.getState().reversalCount, 0);
  const nova = engine.tryCastZeroNova({ eventRunId: 50 });
  assert.equal(nova.activated, true);
  assert.equal(nova.energyAfter, 0);
});

// =============================================================================
// 7. 30FPS (dt=1/30) と 60FPS (dt=1/60) で同一入力シーケンスが完全一致すること
// =============================================================================
test('7. 30FPS and 60FPS deterministic replay produce identical reversals, energy, combo, shield, and score', () => {
  const commands: VrTimedCombatCommand[] = [
    // Wave 1 (normal ring): PERFECT 反転 (+50, combo 1.0)
    {
      atSec: 0.4,
      type: 'register_wave',
      wave: makeWave({
        attackId: 'det_w1',
        shape: 'ring',
        strength: 'normal',
        impactMissionTimeSec: 1.5,
      }),
    },
    { atSec: 1.4, type: 'dodge', moveInputX: 1, moveInputZ: 0 },
    // Wave 2 (heavy line): GOOD 反転 (+35 -> 85, combo 1.1)
    {
      atSec: 1.8,
      type: 'register_wave',
      wave: makeWave({
        attackId: 'det_w2',
        sourceKind: 'sec_drone_01',
        shape: 'line',
        strength: 'heavy',
        originX: 0,
        originZ: -6,
        dirX: 0,
        dirZ: 1,
        radiusM: 1.2,
        lengthM: 14,
        impactMissionTimeSec: 3.0,
      }),
    },
    { atSec: 2.7, type: 'dodge', moveInputX: 1, moveInputZ: 0 },
    // Wave 3 (normal ring): PERFECT 反転 (+15 -> 100, combo 1.2)
    {
      atSec: 3.2,
      type: 'register_wave',
      wave: makeWave({
        attackId: 'det_w3',
        shape: 'ring',
        strength: 'normal',
        impactMissionTimeSec: 4.3,
      }),
    },
    { atSec: 4.2, type: 'dodge', moveInputX: -1, moveInputZ: 0 },
    // Wave 4 を出して ZERO NOVA で一掃
    {
      atSec: 4.5,
      type: 'register_wave',
      wave: makeWave({
        attackId: 'det_w4_nova_clear',
        impactMissionTimeSec: 5.5,
      }),
    },
    { atSec: 4.6, type: 'zero_nova' },
    // Wave 5: 範囲外への通常回避ステップ（反転対象外でも正常に回避ステップ成立）
    {
      atSec: 5.0,
      type: 'register_wave',
      wave: makeWave({
        attackId: 'det_w5_outside',
        originX: 12,
        originZ: 12,
        radiusM: 2.0,
        impactMissionTimeSec: 6.0,
        damage: 30,
      }),
    },
    { atSec: 5.8, type: 'dodge', moveInputX: 0, moveInputZ: 1 },
    // 敵撃破＆勝利
    { atSec: 6.2, type: 'defeat_target', enemyKind: 'sec_drone_01' },
    { atSec: 6.3, type: 'defeat_target', enemyKind: 'sec_drone_01' },
    { atSec: 6.4, type: 'defeat_target', enemyKind: 'sentinel_02' },
    { atSec: 6.5, type: 'victory' },
  ];

  const sim30 = simulateTimedCombatSequence({
    runId: 77,
    stageId: 'chapter1_lab',
    accessMode: 'action',
    fps: 30,
    durationSec: 6.5,
    playerX: 0,
    playerZ: 0,
    commands,
  });

  const sim60 = simulateTimedCombatSequence({
    runId: 77,
    stageId: 'chapter1_lab',
    accessMode: 'action',
    fps: 60,
    durationSec: 6.5,
    playerX: 0,
    playerZ: 0,
    commands,
  });

  assert.ok(sim30.summary !== null, '30FPS summary must exist');
  assert.ok(sim60.summary !== null, '60FPS summary must exist');

  // 各回避の反転成否が完全一致
  assert.deepEqual(
    sim30.dodgeResults.map((d) => ({
      started: d.started,
      reversalTriggered: d.reversalTriggered,
      reversalGrade: d.reversalGrade,
      reversedAttackIds: d.reversedAttackIds,
      energyAfter: d.energyAfter,
      comboMultiplierAfter: d.comboMultiplierAfter,
    })),
    sim60.dodgeResults.map((d) => ({
      started: d.started,
      reversalTriggered: d.reversalTriggered,
      reversalGrade: d.reversalGrade,
      reversedAttackIds: d.reversedAttackIds,
      energyAfter: d.energyAfter,
      comboMultiplierAfter: d.comboMultiplierAfter,
    })),
  );

  // 最終状態・スコア・ランクが完全一致
  assert.equal(sim30.state.shield, 100);
  assert.equal(sim60.state.shield, 100);
  assert.equal(sim30.state.energy, sim60.state.energy);
  assert.equal(sim30.state.comboMultiplier, sim60.state.comboMultiplier);
  assert.equal(sim30.state.maxComboMultiplier, 1.2);
  assert.equal(sim60.state.maxComboMultiplier, 1.2);
  assert.equal(sim30.state.reversalCount, 3);
  assert.equal(sim60.state.reversalCount, 3);
  assert.equal(sim30.summary.missionTimeMs, sim60.summary.missionTimeMs);
  assert.equal(sim30.summary.totalScore, sim60.summary.totalScore);
  assert.equal(sim30.summary.rank, sim60.summary.rank);
});

// =============================================================================
// 8. ポーズ中および巨大 dt（バックグラウンド復帰 5.0s 等）に対する任務時刻停止＆クランプ保護
// =============================================================================
test('8. Pause halts mission clock/actions & huge dt spike (5.0s) is clamped to MAX_DT_SEC (0.1s)', () => {
  const engine = new VrCombatLogicEngine();
  engine.startRun({
    runId: 80,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });

  engine.registerTelegraphWave(
    makeWave({
      attackId: 'pause_wave',
      impactMissionTimeSec: 0.5,
      damage: 40,
    }),
    80,
  );

  advanceExact(engine, 0.2);
  assert.ok(Math.abs(engine.getMissionTimeSec() - 0.2) < 1e-9);

  // ポーズ中は何度 step しても時刻・被弾・アクションが一切進まない
  engine.setPaused(true);
  assert.equal(engine.isPaused(), true);
  const pauseEvents = engine.step(2.0, 0, 0);
  assert.equal(pauseEvents.length, 0);
  assert.ok(Math.abs(engine.getMissionTimeSec() - 0.2) < 1e-9);
  assert.equal(engine.getState().shield, 100);
  assert.equal(engine.tryFirePulse({ eventRunId: 80 }).reason, 'paused');
  assert.equal(
    engine.tryStartDodge({
      eventRunId: 80,
      moveInputX: 1,
      moveInputZ: 0,
      playerYaw: 0,
      playerX: 0,
      playerZ: 0,
    }).reason,
    'paused',
  );
  assert.equal(engine.tryActivateTerminal({ eventRunId: 80 }).reason, 'paused');

  // ポーズ解除後、バックグラウンド復帰相当の巨大 dt = 5.0s は MAX_DT_SEC (0.1s) にクランプされる
  engine.setPaused(false);
  assert.equal(engine.isPaused(), false);
  engine.step(5.0, 0, 0);
  assert.ok(
    Math.abs(engine.getMissionTimeSec() - 0.3) < 1e-9,
    `Expected clamped missionTimeSec=0.3, got ${engine.getMissionTimeSec()}`,
  );
  // まだ 0.5s に達していないため被弾しない
  assert.equal(engine.getState().shield, 100);

  // 0 または負の dt・NaN は無視
  engine.step(0, 0, 0);
  engine.step(-1.0, 0, 0);
  engine.step(Number.NaN, 0, 0);
  assert.ok(Math.abs(engine.getMissionTimeSec() - 0.3) < 1e-9);
});

// =============================================================================
// 9. 街（city/lobby/result/returning）、disabled、family 機械戦、古い runId が 100% 拒否
// =============================================================================
test('9. Safety gate strictly blocks city/non-stage phases, city targets, disabled, family lab/drone, and stale runId', () => {
  const nonStagePhases: readonly VrScenePhase[] = [
    'city',
    'lobby',
    'briefing',
    'result',
    'returning',
  ];
  const allModes: readonly VrAccessMode[] = ['disabled', 'family', 'action'];
  const allStages: readonly (VrStageId | null)[] = [
    'practice_abstract',
    'chapter1_lab',
    null,
  ];
  const allActions: readonly VrCombatActionKind[] = [
    'move',
    'pulse_fire',
    'dodge_step',
    'zero_nova',
    'activate_terminal',
    'pause',
  ];
  const allTargets: readonly VrTargetKind[] = [
    'none',
    'vr_terminal',
    'vr_dummy',
    'vr_drone',
    'city_npc',
    'city_vehicle',
    'city_building',
  ];

  // 非 stage フェーズは 100% 拒否
  for (const phase of nonStagePhases) {
    for (const accessMode of allModes) {
      for (const stageId of allStages) {
        for (const action of allActions) {
          for (const targetKind of allTargets) {
            const res = canExecuteVrCombatAction({
              phase,
              activeRunId: 5,
              eventRunId: 5,
              accessMode,
              stageId,
              action,
              targetKind,
            });
            assert.equal(res.allowed, false);
            assert.equal(res.reason, 'inactive_phase');
          }
        }
      }
    }
  }

  // 古い runId・0・負数・小数は 100% 拒否
  for (const [activeRunId, eventRunId] of [
    [5, 4],
    [5, 0],
    [0, 0],
    [-1, -1],
    [1.5, 1.5],
  ] as const) {
    const res = canExecuteVrCombatAction({
      phase: 'stage',
      activeRunId,
      eventRunId,
      accessMode: 'action',
      stageId: 'chapter1_lab',
      action: 'pulse_fire',
      targetKind: 'vr_drone',
    });
    assert.equal(res.allowed, false);
    assert.equal(res.reason, 'stale_run_id');
  }

  // 街ターゲットおよび未知ターゲットは 100% 拒否
  for (const targetKind of [
    'city_npc',
    'city_vehicle',
    'city_building',
    'unknown_entity' as VrTargetKind,
  ]) {
    const res = canExecuteVrCombatAction({
      phase: 'stage',
      activeRunId: 5,
      eventRunId: 5,
      accessMode: 'action',
      stageId: 'chapter1_lab',
      action: 'pulse_fire',
      targetKind,
    });
    assert.equal(res.allowed, false);
    assert.equal(res.reason, 'forbidden_city_target');
  }

  // disabled モードは全拒否
  for (const stageId of ['practice_abstract', 'chapter1_lab'] as const) {
    for (const action of allActions) {
      const res = canExecuteVrCombatAction({
        phase: 'stage',
        activeRunId: 5,
        eventRunId: 5,
        accessMode: 'disabled',
        stageId,
        action,
        targetKind: 'none',
      });
      assert.equal(res.allowed, false);
      assert.equal(res.reason, 'mode_disabled');
    }
  }

  // stageId null は invalid_stage
  assert.deepEqual(
    canExecuteVrCombatAction({
      phase: 'stage',
      activeRunId: 5,
      eventRunId: 5,
      accessMode: 'action',
      stageId: null,
      action: 'move',
      targetKind: 'none',
    }),
    { allowed: false, reason: 'invalid_stage' },
  );

  // family モード: chapter1_lab と vr_drone は拒否、practice_abstract の非機械ターゲットは全6アクション許可
  for (const action of allActions) {
    assert.deepEqual(
      canExecuteVrCombatAction({
        phase: 'stage',
        activeRunId: 5,
        eventRunId: 5,
        accessMode: 'family',
        stageId: 'chapter1_lab',
        action,
        targetKind: 'none',
      }),
      { allowed: false, reason: 'mode_restricted' },
    );
    assert.deepEqual(
      canExecuteVrCombatAction({
        phase: 'stage',
        activeRunId: 5,
        eventRunId: 5,
        accessMode: 'family',
        stageId: 'practice_abstract',
        action,
        targetKind: 'vr_drone',
      }),
      { allowed: false, reason: 'mode_restricted' },
    );
    for (const safeTarget of ['none', 'vr_terminal', 'vr_dummy'] as const) {
      assert.deepEqual(
        canExecuteVrCombatAction({
          phase: 'stage',
          activeRunId: 5,
          eventRunId: 5,
          accessMode: 'family',
          stageId: 'practice_abstract',
          action,
          targetKind: safeTarget,
        }),
        { allowed: true, reason: 'ok' },
      );
    }
  }

  // action モード: 両ステージの全有効VRターゲット許可
  for (const stageId of ['practice_abstract', 'chapter1_lab'] as const) {
    for (const targetKind of [
      'none',
      'vr_terminal',
      'vr_dummy',
      'vr_drone',
    ] as const) {
      for (const action of allActions) {
        assert.deepEqual(
          canExecuteVrCombatAction({
            phase: 'stage',
            activeRunId: 5,
            eventRunId: 5,
            accessMode: 'action',
            stageId,
            action,
            targetKind,
          }),
          { allowed: true, reason: 'ok' },
        );
      }
    }
  }

  // Engine レベルでも startRun / setPhaseAndMode / stale eventRunId を完全防御
  const engine = new VrCombatLogicEngine();
  assert.equal(
    engine.startRun({
      runId: 0,
      stageId: 'practice_abstract',
      accessMode: 'family',
    }),
    false,
  );
  assert.equal(
    engine.startRun({
      runId: 1,
      stageId: 'practice_abstract',
      accessMode: 'disabled',
    }),
    false,
  );
  assert.equal(
    engine.startRun({
      runId: 1,
      stageId: 'chapter1_lab',
      accessMode: 'family',
    }),
    false,
  );

  // action で chapter1_lab 開始 → 途中で family へ切替 → 即座に安全停止
  assert.equal(
    engine.startRun({
      runId: 2,
      stageId: 'chapter1_lab',
      accessMode: 'action',
    }),
    true,
  );
  engine.registerTelegraphWave(
    makeWave({ attackId: 'mid_run_wave', impactMissionTimeSec: 1.0 }),
    2,
  );
  engine.setPhaseAndMode('stage', 'family');
  assert.equal(engine.getState().activeWaves.length, 0);
  assert.equal(engine.getState().outcome, 'aborted');
  assert.equal(engine.tryFirePulse({ eventRunId: 2 }).reason, 'mode_restricted');
  assert.equal(engine.step(0.05, 0, 0).length, 0);
});

// =============================================================================
// 10. 勝利・敗北（シールド0＋具体ヒント）・手動中断・即再戦（新 runId ＆ 一時状態全リセット）
// =============================================================================
test('10. Victory, defeat with concrete hint, manual abort, and instant rematch full state reset', () => {
  const engine = new VrCombatLogicEngine();

  // (a) 敗北遷移（ドローン直線パルスでシールド 0 → defeat + 具体ヒント）
  assert.equal(
    engine.startRun({
      runId: 100,
      stageId: 'chapter1_lab',
      accessMode: 'action',
      bestScoreSoFar: 500,
    }),
    true,
  );
  engine.recordTargetDefeated({ eventRunId: 100, enemyKind: 'sec_drone_01' });
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'lethal_line',
      sourceKind: 'sec_drone_01',
      shape: 'line',
      originX: 0,
      originZ: -5,
      dirX: 0,
      dirZ: 1,
      radiusM: 1.0,
      lengthM: 10,
      damage: 100,
      impactMissionTimeSec: 0.4,
    }),
    100,
  );

  let defeatSummary: VrCombatResultSummary | null = null;
  for (let i = 0; i < 6; i += 1) {
    const evs = engine.step(0.1, 0, 0);
    for (const ev of evs) {
      if (ev.type === 'run_finished') {
        defeatSummary = ev.summary;
      }
    }
  }
  assert.equal(engine.getState().outcome, 'defeat');
  assert.equal(engine.getState().shield, 0);
  assert.ok(defeatSummary !== null);
  assert.equal(defeatSummary.outcome, 'defeat');
  assert.equal(defeatSummary.rank, 'D');
  assert.ok(defeatSummary.totalScore > 0);
  assert.equal(defeatSummary.isNewBest, false);
  assert.equal(
    defeatSummary.defeatHintTitleJa,
    buildVrDefeatHint('drone_line_pulse').titleJa,
  );
  assert.ok(
    defeatSummary.defeatHintBodyJa !== null &&
      defeatSummary.defeatHintBodyJa.length > 10,
  );

  // 敗北後のアクションは拒否
  assert.equal(engine.tryFirePulse({ eventRunId: 100 }).reason, 'not_playing');

  // (b) 即再戦（新 runId = 101）で全一時状態・absorbedAttackIds が完全リセット
  assert.equal(
    engine.startRun({
      runId: 101,
      stageId: 'chapter1_lab',
      accessMode: 'action',
      bestScoreSoFar: 1000,
    }),
    true,
  );
  const fresh = engine.getState();
  assert.equal(fresh.runId, 101);
  assert.equal(fresh.outcome, 'playing');
  assert.equal(fresh.shield, 100);
  assert.equal(fresh.energy, 0);
  assert.equal(fresh.comboMultiplier, 1.0);
  assert.equal(fresh.missionTimeSec, 0);
  assert.equal(fresh.defeatedCount, 0);
  assert.equal(fresh.reversalCount, 0);
  assert.equal(fresh.damageTaken, 0);
  assert.equal(fresh.activeWaves.length, 0);

  // 旧 runId (100) からの遅延イベントは完全拒否
  assert.equal(engine.tryFirePulse({ eventRunId: 100 }).reason, 'stale_run_id');
  assert.equal(engine.completeVictory(100), null);

  // 勝利遷移（新ベスト更新確認）
  engine.recordTargetDefeated({ eventRunId: 101, enemyKind: 'sec_drone_01' });
  engine.recordTargetDefeated({ eventRunId: 101, enemyKind: 'sentinel_02' });
  advanceExact(engine, 5.0);
  const victorySummary = engine.completeVictory(101);
  assert.ok(victorySummary !== null);
  assert.equal(victorySummary.outcome, 'victory');
  assert.equal(victorySummary.runId, 101);
  assert.equal(victorySummary.defeatedCount, 2);
  assert.equal(victorySummary.isNewBest, true);
  assert.equal(victorySummary.defeatHintTitleJa, null);
  assert.equal(victorySummary.defeatHintBodyJa, null);
  assert.equal(engine.getState().outcome, 'victory');

  // (c) 手動中断（runId = 102）
  assert.equal(
    engine.startRun({
      runId: 102,
      stageId: 'practice_abstract',
      accessMode: 'family',
    }),
    true,
  );
  advanceExact(engine, 2.0);
  const abortSummary = engine.abortRun(102);
  assert.ok(abortSummary !== null);
  assert.equal(abortSummary.outcome, 'aborted');
  assert.equal(abortSummary.rank, 'D');
  assert.equal(engine.getState().outcome, 'aborted');
  // 二重中断は null
  assert.equal(engine.abortRun(102), null);
});

// =============================================================================
// 11. 追加検証: 幾何判定 (ring/line カプセル)・全4種ヒント・スコア算出・パルス連射間隔・敵別波削除
// =============================================================================
test('11. Hazard geometry (ring & line capsule), pulse fire interval, enemy wave removal, and all defeat hints', () => {
  // ring 幾何
  const ring = makeWave({
    attackId: 'geo_ring',
    shape: 'ring',
    originX: 2,
    originZ: -3,
    radiusM: 3.0,
    impactMissionTimeSec: 1.0,
  });
  assert.equal(isPointInsideTelegraphHazard(5.42, -3, 0.42, ring), true);
  assert.equal(isPointInsideTelegraphHazard(5.43, -3, 0.42, ring), false);

  // line カプセル幾何（非正規化方向ベクトル (3, 4) でも正しく正規化）
  const line = makeWave({
    attackId: 'geo_line',
    shape: 'line',
    originX: 0,
    originZ: 0,
    dirX: 3,
    dirZ: 4,
    radiusM: 0.8,
    lengthM: 10.0,
    impactMissionTimeSec: 1.0,
  });
  // 線分終点 (6, 8) 上は命中
  assert.equal(isPointInsideTelegraphHazard(6, 8, 0.42, line), true);
  // 終点のさらに前方 1.22m 以内 (6 + 0.6*1.2, 8 + 0.8*1.2) = (6.72, 8.96) は命中
  assert.equal(isPointInsideTelegraphHazard(6.72, 8.96, 0.42, line), true);
  // 終点の前方 1.5m は外れ
  assert.equal(isPointInsideTelegraphHazard(6.9, 9.2, 0.42, line), false);
  // 始点の後方 1.5m は外れ
  assert.equal(isPointInsideTelegraphHazard(-0.9, -1.2, 0.42, line), false);
  // 中間点 (3, 4) の法線方向 (-0.8, 0.6) へ 1.20m は命中、1.30m は外れ
  assert.equal(
    isPointInsideTelegraphHazard(3 - 0.8 * 1.2, 4 + 0.6 * 1.2, 0.42, line),
    true,
  );
  assert.equal(
    isPointInsideTelegraphHazard(3 - 0.8 * 1.3, 4 + 0.6 * 1.3, 0.42, line),
    false,
  );

  // 全4種 defeat hint 非空検証
  const reasons: readonly VrDefeatReasonKind[] = [
    'drone_line_pulse',
    'sentinel_shockwave',
    'practice_wave',
    'unknown',
  ];
  for (const reason of reasons) {
    const hint = buildVrDefeatHint(reason);
    assert.ok(hint.titleJa.length > 0);
    assert.ok(hint.bodyJa.length > 0);
  }

  // スコア＆ランク S / D 決定論検証
  const sRank = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    missionTimeMs: 30_000,
    defeatedCount: 6,
    reversalCount: 4,
    maxComboMultiplier: 1.3,
    zeroNovaUsedCount: 1,
    damageTaken: 0,
  });
  assert.equal(sRank.rank, 'S');
  assert.ok(sRank.totalScore >= 4800);

  // パルス連射間隔＆敵別波削除
  const engine = new VrCombatLogicEngine();
  engine.startRun({
    runId: 200,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });
  assert.equal(engine.tryFirePulse({ eventRunId: 200 }).fired, true);
  assert.equal(
    engine.tryFirePulse({ eventRunId: 200 }).reason,
    'fire_interval',
  );
  advanceExact(engine, VR_COMBAT_CONSTANTS.PULSE_FIRE_INTERVAL_SEC);
  assert.equal(engine.tryFirePulse({ eventRunId: 200 }).fired, true);

  engine.registerTelegraphWave(
    makeWave({
      attackId: 'e1_w',
      sourceEnemyId: 'drone_a',
      impactMissionTimeSec: 2.0,
    }),
    200,
  );
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'e2_w',
      sourceEnemyId: 'drone_b',
      impactMissionTimeSec: 2.0,
    }),
    200,
  );
  engine.removeWavesByEnemy('drone_a');
  assert.equal(engine.getState().activeWaves.length, 1);
  assert.equal(engine.getState().activeWaves[0].sourceEnemyId, 'drone_b');
});

// =============================================================================
// 12. 0〜1分実践チュートリアル完全フロー（MOVE -> TERMINAL(+30E) -> INVERSION(0.30秒窓) -> READY -> Wave 1移行）
// =============================================================================
test('12. Chapter 1 practical tutorial flow: MOVE -> TERMINAL (+30E) -> INVERSION (0.30s window) -> COMPLETE -> Main Wave 1 reset', () => {
  const tut = new VrChapter1TutorialStateMachine();
  const engine = new VrCombatLogicEngine();

  assert.equal(
    engine.startRun({
      runId: 300,
      stageId: 'chapter1_lab',
      accessMode: 'action',
    }),
    true,
  );
  tut.start(true);

  assert.equal(tut.getStep(), 'STEP_1_MOVE');
  assert.equal(tut.isActive(), true);
  assert.equal(tut.isBlockingMainWaves(), true);
  assert.equal(tut.getSnapshot().stepNumber, 1);

  // ターゲット床から遠い位置では進行しない
  const farRes = tut.evaluatePlayerMove(
    VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X,
    VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z + VR_TUTORIAL_CONSTANTS.MOVE_TARGET_RADIUS_M + 1.0,
  );
  assert.equal(farRes.advanced, false);
  assert.equal(farRes.step, 'STEP_1_MOVE');

  // ターゲット床へ到達 → STEP_2_TERMINAL へ即移行
  const arriveRes = tut.evaluatePlayerMove(
    VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X,
    VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z + VR_TUTORIAL_CONSTANTS.MOVE_TARGET_RADIUS_M - 0.1,
  );
  assert.equal(arriveRes.advanced, true);
  assert.equal(arriveRes.step, 'STEP_2_TERMINAL');
  assert.equal(tut.getSnapshot().stepNumber, 2);

  // 停止端末へパルス命中 → 規定回数で 100% 復旧＆エネルギー +30 補給 → STEP_3_INVERSION
  for (let h = 1; h < VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS; h += 1) {
    const mid = tut.recordTerminalPulseHit();
    assert.equal(mid.hit, true);
    assert.equal(mid.completedStep, false);
    assert.equal(mid.energyReward, 0);
    assert.equal(mid.step, 'STEP_2_TERMINAL');
  }
  const finalHit = tut.recordTerminalPulseHit();
  assert.equal(finalHit.hit, true);
  assert.equal(finalHit.completedStep, true);
  assert.equal(finalHit.progress01, 1);
  assert.equal(finalHit.energyReward, VR_TUTORIAL_CONSTANTS.TERMINAL_ENERGY_REWARD);
  assert.equal(finalHit.step, 'STEP_3_INVERSION');

  const energyGrant = engine.grantTutorialEnergy(finalHit.energyReward);
  assert.equal(energyGrant.energyGained, 30);
  assert.equal(energyGrant.energyAfter, 30);

  // STEP_3_INVERSION 中のみ 0.40秒の親切反転窓を有効化
  assert.equal(tut.isPracticeReversalWindowActive(), true);
  engine.setTutorialPracticeWindowActive(true);
  assert.equal(
    engine.getReversalWindowSec(),
    VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PRACTICE_SEC,
  );

  // 0.401秒前では反転不成立
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'tut_miss_0401',
      originX: 0,
      originZ: 0,
      radiusM: VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_RADIUS_M,
      impactMissionTimeSec: 1.0,
    }),
    300,
  );
  advanceExact(engine, 0.599, 0, 0);
  const earlyDodge = engine.tryStartDodge({
    eventRunId: 300,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(earlyDodge.started, true);
  assert.equal(earlyDodge.reversalTriggered, false);

  // 0.400秒ちょうど（IEEE-754 境界含む）で GOOD 反転成功！
  advanceExact(engine, 2.0, 0, 0);
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'tut_hit_0400',
      originX: 0,
      originZ: 0,
      radiusM: VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_RADIUS_M,
      impactMissionTimeSec: 3.0,
    }),
    300,
  );
  advanceExact(engine, 2.6, 0, 0);
  const revDodge = engine.tryStartDodge({
    eventRunId: 300,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(revDodge.started, true);
  assert.equal(revDodge.reversalTriggered, true);
  assert.equal(revDodge.reversalGrade, 'good');
  assert.equal(revDodge.energyAfter, 65); // 端末 +30 + GOOD反転 +35

  const invRes = tut.recordInversionReversalSuccess();
  assert.equal(invRes.completed, true);
  assert.equal(invRes.enteredStep4Nova, true);
  assert.equal(invRes.inFreePractice, false);
  assert.equal(invRes.practiceReversalCount, 1);
  assert.equal(invRes.step, 'STEP_4_ZERO_NOVA');
  assert.equal(tut.isActive(), true);
  assert.equal(tut.isBlockingMainWaves(), true);
  assert.equal(tut.isBasicTasksCompleted(), false);
  assert.equal(tut.getSnapshot().stepNumber, 4);
  assert.equal(tut.getSnapshot().totalSteps, 4);

  // STEP_4_ZERO_NOVA: エネルギー100%でゼロ・ノヴァ発動 → 強制終了せず FREE_PRACTICE（自由練習モード）へ移行
  engine.grantTutorialEnergy(100);
  const novaCast = engine.tryCastZeroNova({ eventRunId: 300 });
  assert.equal(novaCast.activated, true);
  const novaRes = tut.recordZeroNovaPracticeCast();
  assert.equal(novaRes.recorded, true);
  assert.equal(novaRes.enteredFreePractice, true);
  assert.equal(novaRes.practiceNovaCount, 1);
  assert.equal(novaRes.step, 'FREE_PRACTICE');
  assert.equal(tut.isInFreePractice(), true);
  assert.equal(tut.isBasicTasksCompleted(), true);
  assert.equal(tut.isActive(), true);
  // 強制終了しないため Wave 1 へは勝手に移行せずブロック継続
  assert.equal(tut.isBlockingMainWaves(), true);
  assert.equal(tut.isShowingReadyBanner(), false);
  assert.equal(tut.getCompletionReason(), 'completed');

  // 自由練習モード中は何度でも反転＆ゼロ・ノヴァを繰り返し練習できる
  const extraRev = tut.recordInversionReversalSuccess();
  assert.equal(extraRev.inFreePractice, true);
  assert.equal(extraRev.practiceReversalCount, 2);
  assert.equal(extraRev.step, 'FREE_PRACTICE');
  const extraNova = tut.recordZeroNovaPracticeCast();
  assert.equal(extraNova.recorded, true);
  assert.equal(extraNova.enteredFreePractice, false);
  assert.equal(extraNova.practiceNovaCount, 2);
  assert.equal(extraNova.step, 'FREE_PRACTICE');
  assert.equal(tut.isBlockingMainWaves(), true);

  // プレイヤーが「模擬戦へ進む（START）」を押したときのみ本番 Wave 1 へ移行
  const mainStart = tut.startMainBattle();
  assert.equal(mainStart.started, true);
  assert.equal(mainStart.step, 'COMPLETE');
  assert.equal(tut.getCompletionReason(), 'completed');
  assert.equal(tut.isActive(), false);
  assert.equal(tut.isBlockingMainWaves(), false);

  // 本番 Wave 1 開始遷移: タイマー 0 リセット・シールド全回復・標準 0.36秒窓へ復帰・エネルギー引き継ぎ
  engine.grantTutorialEnergy(65);
  engine.beginMainWavesAfterTutorial();
  const postState = engine.getState();
  assert.equal(postState.missionTimeSec, 0);
  assert.equal(postState.shield, postState.maxShield);
  assert.equal(postState.damageTaken, 0);
  assert.equal(postState.energy, 65);
  assert.equal(postState.perfectReversalCount, 0);
  assert.equal(
    engine.getReversalWindowSec(),
    VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_STANDARD_SEC,
  );
});

// =============================================================================
// 13. ワンタップスキップ＆「模擬戦へ進む」でどのステップからでも即 COMPLETE（本番直行）
// =============================================================================
test('13. One-tap skip and explicit startMainBattle transition cleanly to COMPLETE from any tutorial step', () => {
  const stepsToTest: readonly (
    | 'STEP_1_MOVE'
    | 'STEP_2_TERMINAL'
    | 'STEP_3_INVERSION'
    | 'STEP_4_ZERO_NOVA'
    | 'FREE_PRACTICE'
  )[] = [
    'STEP_1_MOVE',
    'STEP_2_TERMINAL',
    'STEP_3_INVERSION',
    'STEP_4_ZERO_NOVA',
    'FREE_PRACTICE',
  ];

  const advanceToStep = (
    tut: VrChapter1TutorialStateMachine,
    targetStep: (typeof stepsToTest)[number],
  ): void => {
    tut.start(true);
    if (targetStep === 'STEP_1_MOVE') return;
    tut.evaluatePlayerMove(
      VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X,
      VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z,
    );
    if (targetStep === 'STEP_2_TERMINAL') return;
    for (let i = 0; i < VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS; i += 1) {
      tut.recordTerminalPulseHit();
    }
    if (targetStep === 'STEP_3_INVERSION') return;
    tut.recordInversionReversalSuccess();
    if (targetStep === 'STEP_4_ZERO_NOVA') return;
    tut.recordZeroNovaPracticeCast();
  };

  for (const targetStep of stepsToTest) {
    const tutSkip = new VrChapter1TutorialStateMachine();
    advanceToStep(tutSkip, targetStep);
    assert.equal(tutSkip.getStep(), targetStep);

    const skipped = tutSkip.skip();
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.step, 'COMPLETE');
    assert.equal(tutSkip.getCompletionReason(), 'skipped');
    assert.equal(tutSkip.isActive(), false);
    assert.equal(tutSkip.isShowingReadyBanner(), false);
    assert.equal(tutSkip.isBlockingMainWaves(), false);
    // すでに完了済みの再スキップは安全に no-op
    assert.equal(tutSkip.skip().skipped, false);

    // startMainBattle() による明示的移行（FREE_PRACTICE からは completed 維持、途中からは skipped）
    const tutStart = new VrChapter1TutorialStateMachine();
    advanceToStep(tutStart, targetStep);
    const started = tutStart.startMainBattle();
    assert.equal(started.started, true);
    assert.equal(started.step, 'COMPLETE');
    assert.equal(
      tutStart.getCompletionReason(),
      targetStep === 'FREE_PRACTICE' ? 'completed' : 'skipped',
    );
    assert.equal(tutStart.isBlockingMainWaves(), false);
    assert.equal(tutStart.startMainBattle().started, false);
  }

  // 非アクティブ時のスキップ＆開始も安全に no-op
  const inactiveTut = new VrChapter1TutorialStateMachine();
  assert.equal(inactiveTut.skip().skipped, false);
  assert.equal(inactiveTut.startMainBattle().started, false);
});

// =============================================================================
// 14. STEP_3_INVERSION 詰み防止フォールバック（2回失敗で親切補助・3回目で自由練習へ安全解放＋シールド下限保護）
// =============================================================================
test('14. Tutorial Step 3 anti-stuck safety fallback transitions to FREE_PRACTICE without forcing Wave 1, plus shield floor protection', () => {
  const tut = new VrChapter1TutorialStateMachine();
  tut.start(true);
  tut.evaluatePlayerMove(
    VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X,
    VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z,
  );
  for (let i = 0; i < VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS; i += 1) {
    tut.recordTerminalPulseHit();
  }
  assert.equal(tut.getStep(), 'STEP_3_INVERSION');

  // 1回目の失敗: まだ補助オファーなし
  const miss1 = tut.recordInversionWaveResolvedWithoutReversal();
  assert.equal(miss1.attemptCount, 1);
  assert.equal(miss1.showAssistOffer, false);
  assert.equal(miss1.autoCompleted, false);
  assert.equal(miss1.enteredFreePractice, false);
  assert.equal(tut.getSnapshot().showAssistOffer, false);

  // 2回目の失敗: 親切補助オファー表示（「模擬戦へ進む」選択可能）
  const miss2 = tut.recordInversionWaveResolvedWithoutReversal();
  assert.equal(miss2.attemptCount, 2);
  assert.equal(miss2.showAssistOffer, true);
  assert.equal(miss2.autoCompleted, false);
  assert.equal(miss2.enteredFreePractice, false);
  assert.equal(tut.getSnapshot().showAssistOffer, true);

  // 3回目の失敗: 強制終了せず、自由練習モード（FREE_PRACTICE）へ安全解放（assist_fallback）
  const miss3 = tut.recordInversionWaveResolvedWithoutReversal();
  assert.equal(miss3.attemptCount, 3);
  assert.equal(miss3.autoCompleted, true);
  assert.equal(miss3.enteredFreePractice, true);
  assert.equal(miss3.step, 'FREE_PRACTICE');
  assert.equal(tut.getCompletionReason(), 'assist_fallback');
  assert.equal(tut.isInFreePractice(), true);
  assert.equal(tut.isBlockingMainWaves(), true);

  // 自由練習モードから「模擬戦へ進む」で明示的に本番へ移行可能
  const goMain = tut.startMainBattle();
  assert.equal(goMain.started, true);
  assert.equal(goMain.step, 'COMPLETE');
  assert.equal(tut.getCompletionReason(), 'assist_fallback');
  assert.equal(tut.isBlockingMainWaves(), false);

  // チュートリアル中シールド下限保護（被弾で敗北しないこと）
  const engine = new VrCombatLogicEngine();
  engine.startRun({
    runId: 305,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'tut_heavy_hit',
      damage: 80,
      impactMissionTimeSec: 0.5,
    }),
    305,
  );
  advanceExact(engine, 0.55, 0, 0);
  assert.equal(engine.getState().shield, 20);
  engine.clampTutorialShieldFloor(50);
  assert.equal(engine.getState().shield, 50);
});

// =============================================================================
// 15. チュートリアル自動省略＆ロビー再選択ロジック（shouldRunChapter1Tutorial）
// =============================================================================
test('15. Tutorial auto-omit after completion on rematch/re-entry and explicit lobby re-enable', () => {
  // 初回の第1章出撃: 自動ON
  assert.equal(
    shouldRunChapter1Tutorial({
      stageId: 'chapter1_lab',
      tutorialCompletedPreviously: false,
    }),
    true,
  );

  // 完了後の次回出撃: デフォルト自動省略
  assert.equal(
    shouldRunChapter1Tutorial({
      stageId: 'chapter1_lab',
      tutorialCompletedPreviously: true,
    }),
    false,
  );

  // 完了後の即再戦（リトライ）: 自動省略（ロビーフラグがONでも再戦では省略）
  assert.equal(
    shouldRunChapter1Tutorial({
      stageId: 'chapter1_lab',
      tutorialCompletedPreviously: true,
      forceTutorialFromLobby: true,
      isRematch: true,
    }),
    false,
  );

  // 完了後にロビーで「チュートリアルから始める」を選び直した場合: 実行ON
  assert.equal(
    shouldRunChapter1Tutorial({
      stageId: 'chapter1_lab',
      tutorialCompletedPreviously: true,
      forceTutorialFromLobby: true,
      isRematch: false,
    }),
    true,
  );

  // 初回でもロビーで明示的にOFFにした場合: 省略
  assert.equal(
    shouldRunChapter1Tutorial({
      stageId: 'chapter1_lab',
      tutorialCompletedPreviously: false,
      forceTutorialFromLobby: false,
    }),
    false,
  );

  // 抽象練習室では常にOFF
  assert.equal(
    shouldRunChapter1Tutorial({
      stageId: 'practice_abstract',
      tutorialCompletedPreviously: false,
      forceTutorialFromLobby: true,
    }),
    false,
  );
});

// =============================================================================
// 16. 2段階反転判定（PERFECT 0.22s / GOOD 0.36s / MISS）＆ カウンターブースト 3.0s ＆ 攻撃元ID取得
// =============================================================================
test('16. Two-tier reversal judgment (PERFECT / GOOD / MISS), counter boost 3.0s, and source enemy tracking', () => {
  // 純粋タイミング評価関数: PERFECT <= 0.22s (+50), GOOD <= 0.36s (+35), MISS > 0.36s or < 0 (0)
  assert.deepEqual(evaluateReversalTiming(0.0, false, 0.22, 0.36), {
    grade: 'perfect',
    energyGain: 50,
  });
  assert.deepEqual(evaluateReversalTiming(0.22, false, 0.22, 0.36), {
    grade: 'perfect',
    energyGain: 50,
  });
  assert.deepEqual(evaluateReversalTiming(0.221, false, 0.22, 0.36), {
    grade: 'good',
    energyGain: 35,
  });
  assert.deepEqual(evaluateReversalTiming(0.36, false, 0.22, 0.36), {
    grade: 'good',
    energyGain: 35,
  });
  assert.deepEqual(evaluateReversalTiming(0.361, false, 0.22, 0.36), {
    grade: 'miss',
    energyGain: 0,
  });
  assert.deepEqual(evaluateReversalTiming(-0.01, false, 0.22, 0.36), {
    grade: 'miss',
    energyGain: 0,
  });

  // チュートリアル／練習用 0.40s 枠
  assert.deepEqual(evaluateReversalTiming(0.4, true, 0.22), {
    grade: 'good',
    energyGain: 35,
  });
  assert.deepEqual(evaluateReversalTiming(0.401, true, 0.22), {
    grade: 'miss',
    energyGain: 0,
  });

  // エンジン統合: MISS → 通常無敵回避のみ成立、GOOD → +35 & Counter Boost 3.0s、PERFECT → +50 & sourceEnemyIds
  const engine = new VrCombatLogicEngine({ dodgeCooldownSec: 0 });
  engine.startRun({
    runId: 400,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });

  // (a) 受付外 (0.50s前) -> MISS だが回避ステップ自体は無敵付きで成立
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'tier_miss',
      sourceEnemyId: 'drone_alpha',
      impactMissionTimeSec: 1.0,
    }),
    400,
  );
  advanceExact(engine, 0.5);
  const missRes = engine.tryStartDodge({
    eventRunId: 400,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(missRes.started, true);
  assert.equal(missRes.reversalTriggered, false);
  assert.equal(missRes.reversalGrade, 'miss');
  assert.equal(missRes.totalEnergyGained, 0);
  assert.equal(engine.isCounterBoostActive(), false);

  // (b) GOOD 枠 (0.30s前) -> +35 & Counter Boost 3.0s & sourceEnemyIds=['drone_alpha']
  advanceExact(engine, 0.7);
  const goodRes = engine.tryStartDodge({
    eventRunId: 400,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(goodRes.reversalTriggered, true);
  assert.equal(goodRes.reversalGrade, 'good');
  assert.equal(goodRes.totalEnergyGained, 35);
  assert.deepEqual(goodRes.reversedSourceEnemyIds, ['drone_alpha']);
  assert.equal(engine.isCounterBoostActive(), true);
  assert.ok(
    Math.abs(
      engine.getState().counterBoostRemainingSec -
        VR_COMBAT_CONSTANTS.COUNTER_BOOST_DURATION_SEC,
    ) < 1e-6,
  );

  // (c) 3.05s 経過で Counter Boost 終了
  advanceExact(engine, 3.75);
  assert.equal(engine.isCounterBoostActive(), false);
  assert.equal(engine.getState().counterBoostRemainingSec, 0);

  // (d) PERFECT 枠 (0.12s前) -> +50 & Counter Boost 再起動 & sourceEnemyIds=['sentinel_boss']
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'tier_perfect',
      sourceEnemyId: 'sentinel_boss',
      strength: 'heavy',
      impactMissionTimeSec: 4.0,
    }),
    400,
  );
  advanceExact(engine, 3.88);
  const perfRes = engine.tryStartDodge({
    eventRunId: 400,
    moveInputX: 0,
    moveInputZ: 1,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(perfRes.reversalTriggered, true);
  assert.equal(perfRes.reversalGrade, 'perfect');
  assert.equal(perfRes.totalEnergyGained, 50);
  assert.equal(perfRes.energyAfter, 85);
  assert.deepEqual(perfRes.reversedSourceEnemyIds, ['sentinel_boss']);
  assert.equal(engine.isCounterBoostActive(), true);
});

// =============================================================================
// 17. カッチョ リアルタイム戦術コムバー 優先度キュー（P1〜P4）＆系統別クールダウン（8〜14秒）
// =============================================================================
test('17. Kaccho combar priority queue (P1-P4 preemption), cooldowns (8-14s), and telegraph warn phrasing', () => {
  // 全 9 トリガーが 20 文字以内かつ想定どおりのトーン・優先度を持つこと
  const allTriggers: readonly VrKacchoCombarTrigger[] = [
    'telegraph_warn',
    'energy_full',
    'hp_low',
    'reversal_perfect',
    'reversal_good',
    'enemy_defeat',
    'energy_full_idle',
    'consecutive_hits',
    'walker_spawn',
  ];
  for (const trig of allTriggers) {
    const entry = buildKacchoCombarEntry(trig, 1);
    assert.ok(
      entry.textJa.length > 0 && entry.textJa.length <= 20,
      `${trig} text "${entry.textJa}" exceeded 20 chars (${entry.textJa.length})`,
    );
    assert.ok(
      entry.cooldownSec >= 8 && entry.cooldownSec <= 14,
      `${trig} cooldown ${entry.cooldownSec} out of 8..14s range`,
    );
  }

  // 初回〜2回目の予兆は「光ったら回避っ！」、3回目以降は短く「いまっ！」
  assert.equal(
    buildKacchoCombarEntry('telegraph_warn', 1).textJa,
    '光ったら回避っ！',
  );
  assert.equal(
    buildKacchoCombarEntry('telegraph_warn', 2).textJa,
    '光ったら回避っ！',
  );
  assert.equal(buildKacchoCombarEntry('telegraph_warn', 3).textJa, 'いまっ！');

  const q = new VrKacchoCombarQueue();
  let t = 0;

  // P4（ウォーカー出現）を表示中に P1（HP低）が入ると即座に割り込み優先表示
  const r1 = q.enqueue('walker_spawn', t);
  assert.equal(r1.accepted, true);
  assert.equal(r1.displayedImmediately, true);
  assert.equal(q.getActive()?.entry.trigger, 'walker_spawn');
  assert.equal(q.getActive()?.entry.priority, 4);

  t += 0.3;
  const r2 = q.enqueue('hp_low', t);
  assert.equal(r2.accepted, true);
  assert.equal(r2.displayedImmediately, true);
  assert.equal(q.getActive()?.entry.trigger, 'hp_low');
  assert.equal(q.getActive()?.entry.priority, 1);
  assert.equal(q.getActive()?.entry.tone, 'orange');

  // P1 表示中に P2（PERFECT 反転）が入ると割り込まず待機キュー(1枠)へ入り、P1終了後に自動昇格
  t += 0.2;
  const r3 = q.enqueue('reversal_perfect', t);
  assert.equal(r3.accepted, true);
  assert.equal(r3.displayedImmediately, false);
  assert.equal(r3.queuedForNext, true);
  assert.equal(q.getActive()?.entry.trigger, 'hp_low');

  // P1 の表示時間経過でキューの P2 が昇格
  t += 3.0;
  q.step(t);
  assert.equal(q.getActive()?.entry.trigger, 'reversal_perfect');
  assert.equal(q.getActive()?.entry.tone, 'gold');

  // 系統別クールダウン検証: reversal_perfect (praise_reversal 8s) 直後の reversal_good は拒否される
  t += 1.0;
  assert.equal(q.enqueue('reversal_good', t).accepted, false);

  // 8s クールダウン経過後は再び発火可能
  t += 8.5;
  q.step(t);
  const r4 = q.enqueue('reversal_good', t);
  assert.equal(r4.accepted, true);
  assert.equal(q.getActive()?.entry.trigger, 'reversal_good');

  // telegraph_warn の回数カウント検証（クールダウン明けごとに 1回目→2回目→3回目）
  q.reset();
  assert.equal(q.enqueue('telegraph_warn', 0).accepted, true);
  assert.equal(q.getActive()?.entry.textJa, '光ったら回避っ！');
  q.step(10);
  assert.equal(q.enqueue('telegraph_warn', 10).accepted, true);
  assert.equal(q.getActive()?.entry.textJa, '光ったら回避っ！');
  q.step(20);
  assert.equal(q.enqueue('telegraph_warn', 20).accepted, true);
  assert.equal(q.getActive()?.entry.textJa, 'いまっ！');
});

// =============================================================================
// 18. Wave 間 3 択能力進化 6 種（重複なし抽選＆所持除外＆効果計算）
// =============================================================================
test('18. Six-ability evolution catalog, duplicate-free 3-choice draw, and all effect calculations', () => {
  assert.equal(VR_EVOLUTION_CATALOG.length, 6);

  // 決定論 RNG で 30 回抽選しても重複 0 件・常に 3 枚・未所持のみ
  let seed = 1234567;
  const detRng = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let trial = 0; trial < 30; trial += 1) {
    const picked = drawEvolutionChoices([], 3, detRng);
    assert.equal(picked.length, 3);
    const ids = new Set(picked.map((p) => p.id));
    assert.equal(ids.size, 3);
  }

  // 既に 2 種所持（Wave 1 & Wave 2 選択後相当）を除外して残り 4 種から重複なし 3 枚抽選
  const owned: readonly VrEvolutionId[] = ['chrono_reverse', 'bolt_step'];
  const wave2Choices = drawEvolutionChoices(owned, 3, detRng);
  assert.equal(wave2Choices.length, 3);
  for (const c of wave2Choices) {
    assert.equal(owned.includes(c.id), false);
  }

  // 全 6 種所持時は 0 枚を安全に返す
  const allIds = VR_EVOLUTION_CATALOG.map((e) => e.id);
  assert.equal(drawEvolutionChoices(allIds, 3, detRng).length, 0);

  // 効果計算 1: カウンターブースト 1.5 倍 & アーク・インパクト 7m以内 1.6 倍 & HP +5 回復
  const basePulse = computePlayerAttackEffect({
    baseDamage: 12,
    isZeroNova: false,
    isCounterBoosted: false,
    distanceToTargetM: 5.0,
    ownedEvolutions: ['arc_impact'],
  });
  // 通常パルス（カウンター強化なし）にはアーク・インパクトは乗らない
  assert.equal(basePulse.damage, 12);
  assert.equal(basePulse.healHp, 0);

  // カウンター強化弾 × 遠距離 (10m > 7m): 12 * 1.5 = 18、回復なし
  const boostedFar = computePlayerAttackEffect({
    baseDamage: 12,
    isZeroNova: false,
    isCounterBoosted: true,
    distanceToTargetM: 10.0,
    ownedEvolutions: ['arc_impact'],
  });
  assert.equal(boostedFar.damage, 18);
  assert.equal(boostedFar.healHp, 0);

  // カウンター強化弾 × 近距離 (6.5m <= 7m) + アーク・インパクト: 12 * 1.5 * 1.6 = 28.8 & HP +5
  const boostedCloseArc = computePlayerAttackEffect({
    baseDamage: 12,
    isZeroNova: false,
    isCounterBoosted: true,
    distanceToTargetM: 6.5,
    ownedEvolutions: ['arc_impact'],
  });
  assert.equal(boostedCloseArc.damage, 28.8);
  assert.equal(boostedCloseArc.healHp, 5);
  assert.equal(boostedCloseArc.arcImpactTriggered, true);

  // ZERO NOVA × 近距離 (7.0m <= 7m) + アーク・インパクト: 60 * 1.6 = 96 & HP +5
  const novaCloseArc = computePlayerAttackEffect({
    baseDamage: 60,
    isZeroNova: true,
    isCounterBoosted: false,
    distanceToTargetM: 7.0,
    ownedEvolutions: ['arc_impact'],
  });
  assert.equal(novaCloseArc.damage, 96);
  assert.equal(novaCloseArc.healHp, 5);

  // ひるみ状態 (1.35 倍) 合算
  const flinchedHit = computePlayerAttackEffect({
    baseDamage: 20,
    isZeroNova: false,
    isCounterBoosted: false,
    distanceToTargetM: 12.0,
    ownedEvolutions: [],
    targetFlinched: true,
  });
  assert.equal(flinchedHit.damage, 27);
  assert.equal(flinchedHit.flinchBonusApplied, true);

  // 効果計算 2: クラスター・パルス（通常パルス 4 発ごとに発動）
  assert.equal(computeClusterPulseTrigger(4, []), false);
  assert.equal(computeClusterPulseTrigger(1, ['cluster_pulse']), false);
  assert.equal(computeClusterPulseTrigger(3, ['cluster_pulse']), false);
  assert.equal(computeClusterPulseTrigger(4, ['cluster_pulse']), true);
  assert.equal(computeClusterPulseTrigger(8, ['cluster_pulse']), true);

  // 効果計算 3: クロノ・リバース（敵速度 0.45 倍）
  assert.equal(computeEnemyTimeScale(0), 1.0);
  assert.equal(computeEnemyTimeScale(1.5), 0.45);

  // 効果計算 4: コア・サイフォン（撃破後 3 秒間プレイヤー速度 1.25 倍）
  assert.equal(computePlayerSpeedMultiplier(0), 1.0);
  assert.equal(computePlayerSpeedMultiplier(3.0), 1.25);
});

// =============================================================================
// 19. UPGRADE-ZF1: リザルトスコア＆ S / A / B / C 総合評価算出（PERFECT加点・残シールド・敗北D）
// =============================================================================
test('19. Result score and S/A/B/C rank calculation with PERFECT reversal bonus and remaining shield', () => {
  // S ランク（高速クリア・ノーダメージ・PERFECT 反転あり）
  const sRes = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    missionTimeMs: 42_000,
    defeatedCount: 9,
    reversalCount: 4,
    perfectReversalCount: 3,
    maxComboMultiplier: 1.4,
    zeroNovaUsedCount: 2,
    damageTaken: 0,
    remainingShield: 100,
    maxShield: 100,
  });
  assert.equal(sRes.rank, 'S');
  assert.ok(sRes.totalScore >= 4600);

  // PERFECT 反転が多いほど同一反転回数でも明確にスコアが上乗せされる
  const goodOnly = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    missionTimeMs: 70_000,
    defeatedCount: 7,
    reversalCount: 3,
    perfectReversalCount: 0,
    maxComboMultiplier: 1.2,
    zeroNovaUsedCount: 1,
    damageTaken: 20,
    remainingShield: 80,
    maxShield: 100,
  });
  const withPerfect = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    missionTimeMs: 70_000,
    defeatedCount: 7,
    reversalCount: 3,
    perfectReversalCount: 3,
    maxComboMultiplier: 1.2,
    zeroNovaUsedCount: 1,
    damageTaken: 20,
    remainingShield: 80,
    maxShield: 100,
  });
  assert.ok(
    withPerfect.totalScore > goodOnly.totalScore,
    `Expected PERFECT bonus (${withPerfect.totalScore} > ${goodOnly.totalScore})`,
  );

  // A ランク
  const aRes = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    missionTimeMs: 85_000,
    defeatedCount: 6,
    reversalCount: 2,
    perfectReversalCount: 1,
    maxComboMultiplier: 1.1,
    zeroNovaUsedCount: 1,
    damageTaken: 35,
    remainingShield: 65,
    maxShield: 100,
  });
  assert.equal(aRes.rank, 'A');

  // B ランク（2800 <= score < 3800）
  const bRes = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    missionTimeMs: 110_000,
    defeatedCount: 5,
    reversalCount: 1,
    perfectReversalCount: 0,
    maxComboMultiplier: 1.0,
    zeroNovaUsedCount: 0,
    damageTaken: 55,
    remainingShield: 45,
    maxShield: 100,
  });
  assert.equal(bRes.rank, 'B');

  // C ランク（どれだけ低スコア・長時間でも勝利時は必ず C 以上、D にならない）
  const cRes = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    missionTimeMs: 600_000,
    defeatedCount: 1,
    reversalCount: 0,
    perfectReversalCount: 0,
    maxComboMultiplier: 1.0,
    zeroNovaUsedCount: 0,
    damageTaken: 95,
    remainingShield: 5,
    maxShield: 100,
  });
  assert.equal(cRes.rank, 'C');

  // 敗北・中断は必ず D ランク
  const defeatRes = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'defeat',
    missionTimeMs: 45_000,
    defeatedCount: 5,
    reversalCount: 3,
    perfectReversalCount: 2,
    maxComboMultiplier: 1.3,
    zeroNovaUsedCount: 1,
    damageTaken: 100,
    remainingShield: 0,
    maxShield: 100,
  });
  assert.equal(defeatRes.rank, 'D');

  const abortRes = computeVrCombatScoreAndRank({
    stageId: 'chapter1_lab',
    outcome: 'aborted',
    missionTimeMs: 20_000,
    defeatedCount: 2,
    reversalCount: 1,
    perfectReversalCount: 1,
    maxComboMultiplier: 1.0,
    zeroNovaUsedCount: 0,
    damageTaken: 0,
    remainingShield: 100,
    maxShield: 100,
  });
  assert.equal(abortRes.rank, 'D');
});

// =============================================================================
// 20. UPGRADE-ZF1: UNRANKED → RANK E 昇格・仮順位算出・旧セーブ後方互換復元
// =============================================================================
test('20. Diver rank promotion UNRANKED -> RANK E, provisional ranking progression, and legacy save fallback', () => {
  // 旧セーブ / undefined / 破損オブジェクトからの安全フォールバック
  const fromUndefined = sanitizeZeroFrontierDiverProfile(undefined);
  assert.deepEqual(fromUndefined, createDefaultZeroFrontierDiverProfile());
  assert.equal(fromUndefined.diverRank, 'UNRANKED');
  assert.equal(fromUndefined.bestScore, 0);
  assert.equal(fromUndefined.clearCount, 0);
  assert.equal(fromUndefined.totalReversals, 0);
  assert.equal(fromUndefined.hasSeenSector01Intro, false);

  const fromLegacy = sanitizeZeroFrontierDiverProfile({
    accessMode: 'action',
    chapter1Cleared: false,
    diverRank: 'INVALID_RANK',
    bestScore: -50,
    clearCount: Number.NaN,
    totalReversals: 'bad',
    hasSeenSector01Intro: 'yes',
  });
  assert.equal(fromLegacy.diverRank, 'UNRANKED');
  assert.equal(fromLegacy.bestScore, 0);
  assert.equal(fromLegacy.clearCount, 0);
  assert.equal(fromLegacy.totalReversals, 0);
  assert.equal(fromLegacy.hasSeenSector01Intro, false);

  // 未クリア時は仮順位 null（圏外）
  assert.equal(computeProvisionalOfficialRank('UNRANKED', 5000, 1), null);
  assert.equal(computeProvisionalOfficialRank('RANK_E', 0, 1), null);
  assert.equal(computeProvisionalOfficialRank('RANK_E', 5000, 0), null);

  // 練習室クリアやセクター01敗北では昇格しない（累計反転のみ安全加算）
  const practiceClear = evaluateDiverRankProgression(fromUndefined, {
    stageId: 'practice_abstract',
    outcome: 'victory',
    totalScore: 4200,
    reversalCount: 2,
  });
  assert.equal(practiceClear.nextProfile.diverRank, 'UNRANKED');
  assert.equal(practiceClear.progression.promotedToRankE, false);
  assert.equal(practiceClear.nextProfile.totalReversals, 2);

  const sector01Defeat = evaluateDiverRankProgression(practiceClear.nextProfile, {
    stageId: 'chapter1_lab',
    outcome: 'defeat',
    totalScore: 1200,
    reversalCount: 1,
  });
  assert.equal(sector01Defeat.nextProfile.diverRank, 'UNRANKED');
  assert.equal(sector01Defeat.progression.promotedToRankE, false);
  assert.equal(sector01Defeat.nextProfile.totalReversals, 3);

  // セクター01初回クリア → UNRANKED → RANK_E 昇格＆Top 100仮順位登録！
  const firstClear = evaluateDiverRankProgression(sector01Defeat.nextProfile, {
    stageId: 'chapter1_lab',
    outcome: 'victory',
    totalScore: 2800,
    reversalCount: 3,
  });
  assert.equal(firstClear.progression.previousRank, 'UNRANKED');
  assert.equal(firstClear.progression.newRank, 'RANK_E');
  assert.equal(firstClear.progression.promotedToRankE, true);
  assert.equal(firstClear.progression.isNewBestScore, true);
  assert.equal(firstClear.progression.previousProvisionalRank, null);
  assert.ok(
    firstClear.progression.newProvisionalRank !== null &&
      firstClear.progression.newProvisionalRank >= 2_500_000 &&
      firstClear.progression.newProvisionalRank <= 9_800_000,
  );
  assert.equal(firstClear.nextProfile.diverRank, 'RANK_E');
  assert.equal(firstClear.nextProfile.bestScore, 2800);
  assert.equal(firstClear.nextProfile.clearCount, 1);
  assert.equal(firstClear.nextProfile.totalReversals, 6);

  // 2回目クリアでハイスコア更新 → 昇格フラグは false・仮順位は単調上昇
  const secondClear = evaluateDiverRankProgression(firstClear.nextProfile, {
    stageId: 'chapter1_lab',
    outcome: 'victory',
    totalScore: 6200,
    reversalCount: 5,
  });
  assert.equal(secondClear.progression.promotedToRankE, false);
  assert.equal(secondClear.progression.isNewBestScore, true);
  assert.ok(
    secondClear.progression.newProvisionalRank !== null &&
      firstClear.progression.newProvisionalRank !== null &&
      secondClear.progression.newProvisionalRank <
        firstClear.progression.newProvisionalRank,
  );
  assert.ok(secondClear.progression.rankImprovedBy > 0);
  assert.equal(secondClear.nextProfile.bestScore, 6200);
  assert.equal(secondClear.nextProfile.clearCount, 2);
  assert.equal(secondClear.nextProfile.totalReversals, 11);

  // 高スコア単調性検証（スコア増加で世界順位番号が絶対に悪化しない）
  const scores = [500, 1500, 3000, 6000, 12000, 40000, 81400, 89200, 98500];
  let prevRank = 10_000_000;
  for (const s of scores) {
    const r = computeProvisionalOfficialRank('RANK_E', s, 1);
    assert.ok(r !== null && r <= prevRank, `Rank regressed at score=${s}: ${r} > ${prevRank}`);
    prevRank = r;
  }
  assert.ok(prevRank >= 2_500_000 && prevRank <= 9_800_000);
});

// =============================================================================
// 21. UPGRADE-ZF1: 受付アンドロイド『アリア』ランク別セリフ ＆ 公式ランキングボード統合
// =============================================================================
test('21. Reception android Aria rank-based dialogue and Official Ranking Board rows', () => {
  const unrankedDlg = buildAriaReceptionDialogue('UNRANKED');
  assert.equal(unrankedDlg.diverRank, 'UNRANKED');
  assert.ok(unrankedDlg.ariaLineJa.includes('ZERO FRONTIER 竹芝アリーナ'));
  assert.ok(unrankedDlg.ariaLineJa.includes('セクター01認定試験'));
  assert.ok(unrankedDlg.kacchoLineJa.includes('公式アリーナ'));

  const rankEDlg = buildAriaReceptionDialogue('RANK_E');
  assert.equal(rankEDlg.diverRank, 'RANK_E');
  assert.ok(rankEDlg.ariaLineJa.includes('おかえりなさい、公式ダイバー'));
  assert.ok(rankEDlg.kacchoLineJa.includes('S ランク'));

  // PR #8 伝説ランカー4名の仕様整合（#1 ZERO / #2 BLAZE / #3 AEGIS / #100 GATEKEEPER）
  assert.equal(VR_OFFICIAL_TOP_RANKERS.length, 4);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[0].nameJa, 'カミシロ・レン');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[0].callsign, 'ZERO');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[0].score, 98500);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[1].nameJa, 'ミナト・アカリ');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[1].callsign, 'BLAZE');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[1].score, 89200);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[2].nameJa, 'クロガネ・テツ');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[2].callsign, 'AEGIS');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[2].score, 81400);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[3].rank, 100);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[3].callsign, 'GATEKEEPER');

  // 未クリア時ボード：伝説ランカー4名 + プレイヤー UNRANKED（圏外）
  const unrankedBoard = buildOfficialRankingBoard(
    createDefaultZeroFrontierDiverProfile(),
  );
  assert.equal(unrankedBoard.length, 5);
  assert.equal(unrankedBoard[0].rankLabelJa, '#1');
  assert.equal(unrankedBoard[4].isPlayer, true);
  assert.equal(unrankedBoard[4].rank, null);
  assert.equal(unrankedBoard[4].rankLabelJa, 'UNRANKED（圏外）');
  assert.equal(unrankedBoard[4].inTop100, false);

  // クリア後ボード：伝説ランカー4名 + プレイヤー世界順位（RANK E: 250万〜980万位）
  const rankedBoard = buildOfficialRankingBoard({
    diverRank: 'RANK_E',
    bestScore: 5400,
    clearCount: 1,
    totalReversals: 4,
    hasSeenSector01Intro: true,
  });
  assert.equal(rankedBoard.length, 5);
  const playerRow = rankedBoard.find((r) => r.isPlayer);
  assert.ok(playerRow !== undefined);
  assert.ok(
    playerRow.rank !== null &&
      playerRow.rank >= 2_500_000 &&
      playerRow.rank <= 9_800_000,
  );
  assert.ok(playerRow.rankLabelJa.includes(playerRow.rank.toLocaleString('en-US')));
  assert.equal(playerRow.score, 5400);
  assert.equal(playerRow.inTop100, false);
});

// =============================================================================
// 22. UPGRADE-ZF1: ダイブ直後通信（初回8秒3ステップ / 2回目以降2.5秒ショート / 自動送り＆スキップ）
// =============================================================================
test('22. Post-dive operator Aria & Kaccho comms script selection (first 8.0s vs repeat 2.5s), auto-advance, and instant skip', () => {
  // 初回ダイブスクリプト（8.0秒・3ライン：アリア→アリア→カッチョ）
  const firstScript = selectSector01DiveCommsScript(false);
  assert.equal(firstScript.isFirstDiveScript, true);
  assert.equal(firstScript.lines.length, 3);
  assert.equal(firstScript.totalDurationSec, 8.0);
  assert.equal(firstScript.lines[0].speaker, 'aria');
  assert.equal(firstScript.lines[1].speaker, 'aria');
  assert.equal(firstScript.lines[2].speaker, 'kaccho');
  assert.ok(firstScript.lines[0].textJa.includes('フロンティア'));
  assert.ok(firstScript.lines[2].textJa.includes('ゼロ・ノヴァ'));

  // 2回目以降スクリプト（2.5秒ショート・2ライン：アリア→カッチョ）
  const repeatScript = selectSector01DiveCommsScript(true);
  assert.equal(repeatScript.isFirstDiveScript, false);
  assert.equal(repeatScript.lines.length, 2);
  assert.equal(repeatScript.totalDurationSec, 2.5);
  assert.equal(repeatScript.lines[0].speaker, 'aria');
  assert.equal(repeatScript.lines[1].speaker, 'kaccho');

  // コントローラ自動送り検証（初回8.0秒）
  const ctrl = new VrDiveCommsController();
  assert.equal(ctrl.isActive(), false);
  const s0 = ctrl.start(false);
  assert.ok(s0 !== null);
  assert.equal(s0.lineIndex, 0);
  assert.equal(s0.totalLines, 3);
  assert.equal(s0.speaker, 'aria');

  // 3.05秒進めて 2ライン目（アリア）へ遷移
  for (let i = 0; i < 61; i += 1) {
    ctrl.step(0.05);
  }
  assert.equal(ctrl.isActive(), true);
  assert.equal(ctrl.getSnapshot()?.lineIndex, 1);
  assert.equal(ctrl.getSnapshot()?.speaker, 'aria');

  // さらに 2.55秒進めて 3ライン目（カッチョ）へ遷移
  for (let i = 0; i < 51; i += 1) {
    ctrl.step(0.05);
  }
  assert.equal(ctrl.isActive(), true);
  assert.equal(ctrl.getSnapshot()?.lineIndex, 2);
  assert.equal(ctrl.getSnapshot()?.speaker, 'kaccho');

  // さらに 2.55秒進めて自動終了
  for (let i = 0; i < 51; i += 1) {
    ctrl.step(0.05);
  }
  assert.equal(ctrl.isActive(), false);
  assert.equal(ctrl.getSnapshot(), null);

  // 2回目ショート版＋即スキップ検証
  const r0 = ctrl.start(true);
  assert.ok(r0 !== null);
  assert.equal(r0.isFirstDiveScript, false);
  assert.equal(r0.totalLines, 2);
  assert.equal(ctrl.skip(), true);
  assert.equal(ctrl.isActive(), false);
  assert.equal(ctrl.getSnapshot(), null);
  assert.equal(ctrl.skip(), false);
});

// =============================================================================
// PR #2.5: 実録 MP3 効果音カタログ・URL規約・デバウンス/フォールバック判定
// =============================================================================
test('PR2.5-1. Real SFX catalog uses strict ASCII filenames, BASE_URL builder, balanced gains, and curated preload list', () => {
  const allKeys = Object.keys(VR_REAL_SFX_CATALOG) as Array<
    keyof typeof VR_REAL_SFX_CATALOG
  >;
  assert.equal(allKeys.length, 52);

  for (const key of allKeys) {
    const spec = VR_REAL_SFX_CATALOG[key];
    assert.equal(spec.key, key);
    assert.match(spec.filename, /^vr_[a-z0-9_]+\.mp3$/);
    assert.ok(spec.gain > 0 && spec.gain <= 1.0, `gain out of range for ${key}`);
    assert.ok(spec.minIntervalSec >= 0.045, `debounce too short for ${key}`);
    assert.ok(
      spec.pitchMin >= 0.9 && spec.pitchMax <= 1.1 && spec.pitchMin <= spec.pitchMax,
      `pitch bounds invalid for ${key}`,
    );
    assert.ok(spec.maxConcurrent >= 1 && spec.maxConcurrent <= 6);
  }

  // プリロード厳選リスト（23件：合計約1.40MB <= 1.8MB 目安・ロビー/カード/第2章音はオンデマンド専用）
  assert.equal(VR_PRELOAD_SFX_KEYS.length, 23);
  for (const lobbyKey of VR_LOBBY_ONDEMAND_SFX_KEYS) {
    assert.equal(VR_PRELOAD_SFX_KEYS.includes(lobbyKey), false);
  }
  for (const s02Key of VR_SECTOR02_ONDEMAND_SFX_KEYS) {
    assert.equal(VR_REAL_SFX_CATALOG[s02Key].preload, false);
  }
  assert.ok(VR_PRELOAD_SFX_KEYS.includes('vr_pulse_shot'));
  assert.ok(VR_PRELOAD_SFX_KEYS.includes('vr_reversal_slash'));
  assert.ok(VR_PRELOAD_SFX_KEYS.includes('vr_nova_release'));
  assert.ok(VR_PRELOAD_SFX_KEYS.includes('vr_nova_blast'));
  assert.ok(VR_PRELOAD_SFX_KEYS.includes('vr_nova_hit'));
  assert.ok(VR_PRELOAD_SFX_KEYS.includes('vr_evo_pick'));
  assert.equal(VR_PRELOAD_SFX_KEYS.includes('vr_evo_bolt'), false);

  // 連射音は控えめ (0.35〜0.45)、大技・反転は迫力重視 (0.75〜0.95)
  assert.ok(VR_REAL_SFX_CATALOG.vr_pulse_shot.gain >= 0.35 && VR_REAL_SFX_CATALOG.vr_pulse_shot.gain <= 0.45);
  assert.ok(VR_REAL_SFX_CATALOG.vr_hit_confirm.gain >= 0.35 && VR_REAL_SFX_CATALOG.vr_hit_confirm.gain <= 0.45);
  assert.ok(VR_REAL_SFX_CATALOG.vr_nova_release.gain >= 0.75 && VR_REAL_SFX_CATALOG.vr_nova_release.gain <= 0.95);
  assert.ok(VR_REAL_SFX_CATALOG.vr_nova_blast.gain >= 0.75 && VR_REAL_SFX_CATALOG.vr_nova_blast.gain <= 0.95);
  assert.ok(VR_REAL_SFX_CATALOG.vr_reversal_slash.gain >= 0.75 && VR_REAL_SFX_CATALOG.vr_reversal_slash.gain <= 0.95);

  // BASE_URL 経由のパス構築検証（GitHub Pages サブパス対応）
  assert.equal(
    buildVrSfxUrl('/my-3d-game/', 'vr_pulse_shot'),
    '/my-3d-game/assets/audio/vr/vr_pulse_shot.mp3',
  );
  assert.equal(
    buildVrSfxUrl('/my-3d-game', 'vr_nova_blast'),
    '/my-3d-game/assets/audio/vr/vr_nova_blast.mp3',
  );
  assert.equal(
    buildVrSfxUrl('', 'vr_reversal_slash'),
    './assets/audio/vr/vr_reversal_slash.mp3',
  );
});

test('PR2.5-2. Real SFX playback planner enforces debounce, concurrent voice cap, and synth fallback', () => {
  // 1. バッファ未ロード時は既存シンセへシームレスフォールバック
  const fallbackPlan = evaluateRealSfxPlaybackPlan({
    key: 'vr_pulse_shot',
    nowSec: 10.0,
    lastPlayedAtSec: -Infinity,
    activeCountForKey: 0,
    hasDecodedBuffer: false,
  });
  assert.equal(fallbackPlan.mode, 'fallback_synth');
  assert.equal(fallbackPlan.reason, 'buffer_not_ready');

  // 2. バッファ準備完了＆初回再生は real 採用
  const realPlan = evaluateRealSfxPlaybackPlan({
    key: 'vr_pulse_shot',
    nowSec: 10.0,
    lastPlayedAtSec: 9.9,
    activeCountForKey: 1,
    hasDecodedBuffer: true,
  });
  assert.equal(realPlan.mode, 'real');
  assert.equal(realPlan.reason, 'ok');

  // 3. デバウンス窓（0.048s 未満）内は抑制
  const debouncedPlan = evaluateRealSfxPlaybackPlan({
    key: 'vr_pulse_shot',
    nowSec: 10.02,
    lastPlayedAtSec: 10.0,
    activeCountForKey: 1,
    hasDecodedBuffer: true,
  });
  assert.equal(debouncedPlan.mode, 'debounced');
  assert.equal(debouncedPlan.reason, 'min_interval');

  // 4. 同時発音上限到達時は抑制
  const cappedPlan = evaluateRealSfxPlaybackPlan({
    key: 'vr_pulse_shot',
    nowSec: 10.2,
    lastPlayedAtSec: 10.0,
    activeCountForKey: VR_REAL_SFX_CATALOG.vr_pulse_shot.maxConcurrent,
    hasDecodedBuffer: true,
  });
  assert.equal(cappedPlan.mode, 'debounced');
  assert.equal(cappedPlan.reason, 'max_concurrent');
});

// =============================================================================
// PR #2.5: ゼロ・ノヴァ 4層演出タイマー・FOV パルス・ノックバックベクトル検証
// =============================================================================
test('PR2.5-3. Zero Nova FX timer computes 0.75s cut-in, +7.5deg FOV pulse smooth return, and low-stimulus scaling', () => {
  // 未発動・異常値は完全ゼロ
  const idle = computeZeroNovaFxState(-0.1, false);
  assert.equal(idle.cutinActive, false);
  assert.equal(idle.cutinRemainingSec, 0);
  assert.equal(idle.fovOffsetDeg, 0);
  assert.equal(idle.shakeActive, false);

  const nanState = computeZeroNovaFxState(Number.NaN, false);
  assert.equal(nanState.cutinActive, false);
  assert.equal(nanState.fovOffsetDeg, 0);

  // ピーク (0.055s): FOV +7.5°、カットイン活性、シェイク活性
  const peak = computeZeroNovaFxState(0.055, false);
  assert.equal(peak.cutinActive, true);
  assert.ok(Math.abs(peak.fovOffsetDeg - 7.5) < 1e-6);
  assert.equal(peak.shakeActive, true);
  assert.ok(peak.cutinRemainingSec > 0.68 && peak.cutinRemainingSec < 0.71);

  // 低刺激モード: FOV 控えめ (+3.0°)、シェイク無効
  const peakLow = computeZeroNovaFxState(0.055, true);
  assert.equal(peakLow.cutinActive, true);
  assert.ok(Math.abs(peakLow.fovOffsetDeg - 3.0) < 1e-6);
  assert.equal(peakLow.shakeActive, false);

  // 中間減衰 (0.20s): FOV がスムーズに戻り途中
  const mid = computeZeroNovaFxState(0.2, false);
  assert.equal(mid.cutinActive, true);
  assert.ok(mid.fovOffsetDeg > 0.2 && mid.fovOffsetDeg < 4.5);
  assert.equal(mid.shakeActive, true);

  // 0.34s 経過: FOV は完全に 0 復帰、シェイク終了、カットインは継続中
  const postFov = computeZeroNovaFxState(0.34, false);
  assert.equal(postFov.fovOffsetDeg, 0);
  assert.equal(postFov.shakeActive, false);
  assert.equal(postFov.cutinActive, true);
  assert.ok(Math.abs(postFov.cutinRemainingSec - 0.41) < 1e-6);

  // 0.75s 経過: カットインも完全終了
  const done = computeZeroNovaFxState(0.75, false);
  assert.equal(done.cutinActive, false);
  assert.equal(done.cutinRemainingSec, 0);
  assert.equal(done.fovOffsetDeg, 0);
  assert.equal(done.shakeActive, false);
});

test('PR2.5-4. Zero Nova knockback pushes enemies directly away from player with safe zero-distance fallback', () => {
  // 3-4-5 方向へ 2.5m 押し出し
  const kb = computeZeroNovaKnockbackOffset(0, 0, 3, 4, 2.5);
  assert.ok(Math.abs(kb.dx - 1.5) < 1e-6);
  assert.ok(Math.abs(kb.dz - 2.0) < 1e-6);

  // プレイヤーと同座標の敵でも NaN を出さず +Z へ安全押し出し
  const zeroDist = computeZeroNovaKnockbackOffset(5, -3, 5, -3, 1.8);
  assert.equal(zeroDist.dx, 0);
  assert.ok(Math.abs(zeroDist.dz - 1.8) < 1e-6);

  // 押し出し距離 0 以下は移動ゼロ
  const zeroPush = computeZeroNovaKnockbackOffset(0, 0, 4, 4, -2);
  assert.equal(zeroPush.dx, 0);
  assert.equal(zeroPush.dz, 0);
});

// =============================================================================
// PR #3: Z-カード 8 種カタログ・二層経済・発行機・ショップ・装備枠・実戦補正
// =============================================================================
test('PR3-1. Z-Card catalog defines exact 8 cards with prices/costs and on-demand SFX requirements', () => {
  assert.equal(VR_ZCARD_CATALOG.length, 8);
  const expected: Array<{
    id: VrZCardId;
    rarity: string;
    issueCostZc: number;
    sellPriceYen: number;
    buyPriceYen: number | null;
  }> = [
    { id: 'pulse_accelerator', rarity: 'N', issueCostZc: 100, sellPriceYen: 500, buyPriceYen: 1500 },
    { id: 'aegis_reflect', rarity: 'R', issueCostZc: 250, sellPriceYen: 2000, buyPriceYen: 5000 },
    { id: 'tri_missile_pod', rarity: 'R', issueCostZc: 250, sellPriceYen: 2000, buyPriceYen: 5000 },
    { id: 'thunder_phantom', rarity: 'SR', issueCostZc: 600, sellPriceYen: 8000, buyPriceYen: 20000 },
    { id: 'plasma_blade_kai', rarity: 'SR', issueCostZc: 600, sellPriceYen: 8000, buyPriceYen: 20000 },
    { id: 'chrono_distortion', rarity: 'SSR', issueCostZc: 1500, sellPriceYen: 45000, buyPriceYen: 98000 },
    { id: 'atlas_buster', rarity: 'SSR', issueCostZc: 1500, sellPriceYen: 45000, buyPriceYen: 98000 },
    { id: 'zero_infinity', rarity: 'LEGEND', issueCostZc: 3000, sellPriceYen: 120000, buyPriceYen: null },
  ];

  for (const exp of expected) {
    const def = getZCardDefById(exp.id);
    assert.ok(def !== null, `Missing card ${exp.id}`);
    assert.equal(def.rarity, exp.rarity);
    assert.equal(def.issueCostZc, exp.issueCostZc);
    assert.equal(def.sellPriceYen, exp.sellPriceYen);
    assert.equal(def.buyPriceYen, exp.buyPriceYen);
    assert.ok(def.nameJa.length > 0 && def.effectSummaryJa.length > 0 && def.detailJa.length > 0);
  }
  assert.equal(getZCardDefById('nonexistent_card'), null);

  // 装備カード連動オンデマンド効果音キー抽出（重複なし）
  const sfxKeys = getRequiredSfxKeysForEquippedCards([
    'tri_missile_pod',
    'plasma_blade_kai',
    'atlas_buster',
    'thunder_phantom',
    'chrono_distortion',
    'zero_infinity',
  ]);
  assert.ok(sfxKeys.includes('vr_missile'));
  assert.ok(sfxKeys.includes('vr_card_gleam_1'));
  assert.ok(sfxKeys.includes('vr_melee_hit_4'));
  assert.ok(sfxKeys.includes('vr_cannon_fire_2'));
  assert.ok(sfxKeys.includes('vr_evo_bolt'));
  assert.ok(sfxKeys.includes('vr_evo_chrono'));
  assert.ok(sfxKeys.includes('vr_warp'));
  assert.equal(new Set(sfxKeys).size, sfxKeys.length);
});

test('PR3-2. Rank-based equip slot limits, duplicate/unowned rejection, and 1-tap toggle', () => {
  const rankExpectedSlots: Array<[VrDiverRank, number]> = [
    ['UNRANKED', 1],
    ['RANK_E', 2],
    ['RANK_D', 2],
    ['RANK_C', 3],
    ['RANK_B', 3],
    ['RANK_A', 3],
    ['RANK_S', 4],
  ];
  for (const [rank, limit] of rankExpectedSlots) {
    assert.equal(getZCardEquipSlotLimit(rank), limit, `slot limit mismatch for ${rank}`);
  }

  let econ = {
    ...createDefaultZeroFrontierEconomy(),
    ownedCards: {
      pulse_accelerator: 2,
      aegis_reflect: 1,
      tri_missile_pod: 1,
    },
  };

  // 未所持カードは装備不可
  const unowned = toggleEquipZCard(econ, 'atlas_buster', 'RANK_E');
  assert.equal(unowned.ok, false);
  assert.equal(unowned.reason, 'not_owned');

  // UNRANKED は 1 枠まで
  const eq1 = toggleEquipZCard(econ, 'pulse_accelerator', 'UNRANKED');
  assert.equal(eq1.ok, true);
  assert.equal(eq1.equipped, true);
  assert.deepEqual(eq1.nextEconomy.equippedCardIds, ['pulse_accelerator']);
  econ = eq1.nextEconomy;

  const eq2Blocked = toggleEquipZCard(econ, 'aegis_reflect', 'UNRANKED');
  assert.equal(eq2Blocked.ok, false);
  assert.equal(eq2Blocked.reason, 'slot_limit_reached');
  assert.equal(eq2Blocked.slotLimit, 1);

  // RANK_E なら 2 枠目も装備可能、3 枠目はブロック
  const eq2 = toggleEquipZCard(econ, 'aegis_reflect', 'RANK_E');
  assert.equal(eq2.ok, true);
  assert.deepEqual(eq2.nextEconomy.equippedCardIds, ['pulse_accelerator', 'aegis_reflect']);
  econ = eq2.nextEconomy;

  const eq3Blocked = toggleEquipZCard(econ, 'tri_missile_pod', 'RANK_E');
  assert.equal(eq3Blocked.ok, false);
  assert.equal(eq3Blocked.reason, 'slot_limit_reached');

  // 同じカードを再度トグルすると重複装備にならず解除される
  const uneq = toggleEquipZCard(econ, 'pulse_accelerator', 'RANK_E');
  assert.equal(uneq.ok, true);
  assert.equal(uneq.equipped, false);
  assert.equal(uneq.reason, 'unequipped');
  assert.deepEqual(uneq.nextEconomy.equippedCardIds, ['aegis_reflect']);

  // sanitizeZeroFrontierEconomy でも重複・未所持・枠超過が厳格に排除される
  const dirty = sanitizeZeroFrontierEconomy(
    {
      zc: 500,
      ownedCards: { pulse_accelerator: 1, aegis_reflect: 1, fake_id: 99 },
      pendingDrops: [],
      equippedCardIds: [
        'pulse_accelerator',
        'pulse_accelerator',
        'atlas_buster',
        'aegis_reflect',
      ],
    },
    'UNRANKED',
  );
  assert.equal(dirty.ownedCards.fake_id, undefined);
  assert.deepEqual(dirty.equippedCardIds, ['pulse_accelerator']);
});

test('PR3-3. Card issuer handles single issuance, insufficient ZC rejection, and N/R bulk issuance preserving SR+', () => {
  const baseEcon = {
    zc: 400,
    ownedCards: {},
    pendingDrops: [
      { dropId: 'd_n1', cardId: 'pulse_accelerator' as const, rarity: 'N' as const },
      { dropId: 'd_r1', cardId: 'aegis_reflect' as const, rarity: 'R' as const },
      { dropId: 'd_sr1', cardId: 'plasma_blade_kai' as const, rarity: 'SR' as const },
      { dropId: 'd_r2', cardId: 'tri_missile_pod' as const, rarity: 'R' as const },
    ],
    equippedCardIds: [],
  };

  // ZC 不足 (400 < 600) の SR は拒否され経済状態不変
  const srFail = issueSinglePendingCard(baseEcon, 'd_sr1');
  assert.equal(srFail.ok, false);
  assert.equal(srFail.reason, 'insufficient_zc');
  assert.equal(srFail.requiredZc, 600);
  assert.equal(srFail.nextEconomy.zc, 400);
  assert.equal(srFail.nextEconomy.pendingDrops.length, 4);

  // 存在しない dropId は拒否
  const missing = issueSinglePendingCard(baseEcon, 'no_such_drop');
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'drop_not_found');

  // 1 枚発行成功 (N: 100 ZC)
  const singleOk = issueSinglePendingCard(baseEcon, 'd_n1');
  assert.equal(singleOk.ok, true);
  assert.equal(singleOk.zcSpent, 100);
  assert.equal(singleOk.nextEconomy.zc, 300);
  assert.equal(singleOk.nextEconomy.ownedCards.pulse_accelerator, 1);
  assert.equal(singleOk.nextEconomy.pendingDrops.length, 3);

  // N / R 一括発行（所持 ZC 400 -> N(100) + R(250) = 350 消費、残り 50 で 2 枚目 R はスキップ、SR はそのまま保持）
  const bulk = issueBulkNrPendingCards(baseEcon);
  assert.equal(bulk.ok, true);
  assert.equal(bulk.issuedCards.length, 2);
  assert.equal(bulk.totalZcSpent, 350);
  assert.equal(bulk.skippedForZcCount, 1);
  assert.equal(bulk.nextEconomy.zc, 50);
  assert.equal(bulk.nextEconomy.ownedCards.pulse_accelerator, 1);
  assert.equal(bulk.nextEconomy.ownedCards.aegis_reflect, 1);
  assert.equal(bulk.nextEconomy.pendingDrops.length, 2);
  assert.deepEqual(
    bulk.nextEconomy.pendingDrops.map((d) => d.dropId),
    ['d_sr1', 'd_r2'],
  );
});

test('PR3-4. Card shop enforces rank/score unlock tiers, yen buy/sell, and auto-unequip when selling last equipped copy', () => {
  const nCard = getZCardDefById('pulse_accelerator')!;
  const rCard = getZCardDefById('tri_missile_pod')!;
  const srCard = getZCardDefById('thunder_phantom')!;
  const ssrCard = getZCardDefById('atlas_buster')!;
  const legendCard = getZCardDefById('zero_infinity')!;

  // UNRANKED: N のみ購入可
  assert.equal(getShopCardAvailability(nCard, { diverRank: 'UNRANKED', bestScore: 0 }).purchasable, true);
  assert.equal(getShopCardAvailability(rCard, { diverRank: 'UNRANKED', bestScore: 0 }).purchasable, false);
  assert.equal(getShopCardAvailability(srCard, { diverRank: 'UNRANKED', bestScore: 0 }).purchasable, false);
  assert.equal(getShopCardAvailability(ssrCard, { diverRank: 'UNRANKED', bestScore: 50_000 }).purchasable, false);
  assert.equal(getShopCardAvailability(legendCard, { diverRank: 'RANK_S', bestScore: 999_999 }).reason, 'not_for_sale');

  // RANK E (score < 45,000): N / R / SR 入荷、SSR 未入荷
  assert.equal(getShopCardAvailability(rCard, { diverRank: 'RANK_E', bestScore: 12_000 }).purchasable, true);
  assert.equal(getShopCardAvailability(srCard, { diverRank: 'RANK_E', bestScore: 12_000 }).purchasable, true);
  assert.equal(getShopCardAvailability(ssrCard, { diverRank: 'RANK_E', bestScore: 44_999 }).purchasable, false);

  // RANK E ＆ score >= 45,000 または RANK D 以上: SSR 入荷
  assert.equal(getShopCardAvailability(ssrCard, { diverRank: 'RANK_E', bestScore: 45_000 }).purchasable, true);
  assert.equal(getShopCardAvailability(ssrCard, { diverRank: 'RANK_D', bestScore: 0 }).purchasable, true);

  // 円購入：残高不足拒否 & 成功時減算
  const econ0 = createDefaultZeroFrontierEconomy();
  const buyShort = buyZCardWithYen(econ0, 'pulse_accelerator', 1499, {
    diverRank: 'UNRANKED',
    bestScore: 0,
  });
  assert.equal(buyShort.ok, false);
  assert.equal(buyShort.reason, 'insufficient_yen');
  assert.equal(buyShort.nextWalletBalanceYen, 1499);

  const buyOk = buyZCardWithYen(econ0, 'pulse_accelerator', 3000, {
    diverRank: 'UNRANKED',
    bestScore: 0,
  });
  assert.equal(buyOk.ok, true);
  assert.equal(buyOk.yenSpent, 1500);
  assert.equal(buyOk.nextWalletBalanceYen, 1500);
  assert.equal(buyOk.nextEconomy.ownedCards.pulse_accelerator, 1);

  // 非売品 LEGEND 購入拒否
  const buyLegend = buyZCardWithYen(econ0, 'zero_infinity', 999_999, {
    diverRank: 'RANK_S',
    bestScore: 999_999,
  });
  assert.equal(buyLegend.ok, false);
  assert.equal(buyLegend.reason, 'not_for_sale');

  // 売却：2 枚所持中の 1 枚売却は装備維持、残り 1 枚売却で自動装備解除
  let econEquipped = {
    zc: 200,
    ownedCards: { aegis_reflect: 2, zero_infinity: 1 },
    pendingDrops: [],
    equippedCardIds: ['aegis_reflect' as const, 'zero_infinity' as const],
  };
  const sell1 = sellZCardForYen(econEquipped, 'aegis_reflect');
  assert.equal(sell1.ok, true);
  assert.equal(sell1.yenEarned, 2000);
  assert.equal(sell1.autoUnequipped, false);
  assert.equal(sell1.nextEconomy.ownedCards.aegis_reflect, 1);
  assert.deepEqual(sell1.nextEconomy.equippedCardIds, ['aegis_reflect', 'zero_infinity']);
  econEquipped = sell1.nextEconomy;

  const sell2 = sellZCardForYen(econEquipped, 'aegis_reflect');
  assert.equal(sell2.ok, true);
  assert.equal(sell2.yenEarned, 2000);
  assert.equal(sell2.autoUnequipped, true);
  assert.equal(sell2.nextEconomy.ownedCards.aegis_reflect, undefined);
  assert.deepEqual(sell2.nextEconomy.equippedCardIds, ['zero_infinity']);

  // LEGEND は売却可能（120,000円）＋最後1枚売却で自動装備解除
  const sellLegend = sellZCardForYen(sell2.nextEconomy, 'zero_infinity');
  assert.equal(sellLegend.ok, true);
  assert.equal(sellLegend.yenEarned, 120_000);
  assert.equal(sellLegend.autoUnequipped, true);
  assert.deepEqual(sellLegend.nextEconomy.equippedCardIds, []);
});

test('PR3-5. Combat clear rewards compute ZC + first-clear bonus + 1-2 encrypted drops with 40-item cap and S-rank LEGEND chance', () => {
  // 練習室・敗北・中断は 0 ZC / 0 ドロップ
  const practice = computeVrCombatClearRewards({
    stageId: 'practice_abstract',
    outcome: 'victory',
    rank: 'S',
    isFirstChapter1Clear: true,
    seed: 42,
    runId: 1,
  });
  assert.equal(practice.totalZcEarned, 0);
  assert.equal(practice.droppedCards.length, 0);

  const defeat = computeVrCombatClearRewards({
    stageId: 'chapter1_lab',
    outcome: 'defeat',
    rank: 'D',
    isFirstChapter1Clear: true,
    seed: 42,
    runId: 2,
  });
  assert.equal(defeat.totalZcEarned, 0);
  assert.equal(defeat.droppedCards.length, 0);

  // ランク別 ZC と初回ボーナス (+120 ZC)
  const rC = computeVrCombatClearRewards({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    rank: 'C',
    isFirstChapter1Clear: true,
    seed: 101,
    runId: 3,
  });
  assert.equal(rC.zcEarned, 150);
  assert.equal(rC.firstClearBonusZc, 120);
  assert.equal(rC.totalZcEarned, 270);
  assert.equal(rC.droppedCards.length, 1);

  const rB = computeVrCombatClearRewards({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    rank: 'B',
    isFirstChapter1Clear: false,
    seed: 102,
    runId: 4,
  });
  assert.equal(rB.zcEarned, 200);
  assert.equal(rB.firstClearBonusZc, 0);
  assert.ok(rB.droppedCards.length >= 1 && rB.droppedCards.length <= 2);

  const rA = computeVrCombatClearRewards({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    rank: 'A',
    isFirstChapter1Clear: false,
    seed: 103,
    runId: 5,
  });
  assert.equal(rA.zcEarned, 260);
  assert.equal(rA.droppedCards.length, 2);

  const rS = computeVrCombatClearRewards({
    stageId: 'chapter1_lab',
    outcome: 'victory',
    rank: 'S',
    isFirstChapter1Clear: false,
    seed: 104,
    runId: 6,
  });
  assert.equal(rS.zcEarned, 340);
  assert.equal(rS.droppedCards.length, 2);

  // S ランク複数シード試行で LEGEND ロマン枠が排出され得ることを確認（C ランクでは非排出）
  let sLegendHits = 0;
  let cLegendHits = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    const sRoll = computeVrCombatClearRewards({
      stageId: 'chapter1_lab',
      outcome: 'victory',
      rank: 'S',
      isFirstChapter1Clear: false,
      seed,
      runId: seed,
    });
    for (const d of sRoll.droppedCards) {
      if (d.rarity === 'LEGEND') sLegendHits += 1;
    }
    const cRoll = computeVrCombatClearRewards({
      stageId: 'chapter1_lab',
      outcome: 'victory',
      rank: 'C',
      isFirstChapter1Clear: false,
      seed,
      runId: seed,
    });
    for (const d of cRoll.droppedCards) {
      if (d.rarity === 'LEGEND') cLegendHits += 1;
    }
  }
  assert.ok(sLegendHits > 0, 'S rank should be able to drop LEGEND');
  assert.equal(cLegendHits, 0, 'C rank must never drop LEGEND');

  // pendingDrops 上限 40 件保護
  let econ = createDefaultZeroFrontierEconomy();
  for (let i = 0; i < 30; i += 1) {
    const rew = computeVrCombatClearRewards({
      stageId: 'chapter1_lab',
      outcome: 'victory',
      rank: 'S',
      isFirstChapter1Clear: false,
      seed: 500 + i,
      runId: 500 + i,
    });
    econ = applyCombatRewardsToEconomy(econ, rew);
  }
  assert.equal(econ.pendingDrops.length, VR_ZCARD_MAX_PENDING_DROPS);
  assert.equal(econ.zc, 30 * 340);
});

test('PR3-6. Z-Card combat modifiers, special move priority, VrCombatLogicEngine integration, and legacy save compatibility', () => {
  // 装備なし -> ZERO NOVA & 標準倍率
  const base = computeZCardCombatModifiers([]);
  assert.equal(base.specialMoveId, 'zero_nova');
  assert.equal(base.specialMoveLabelEn, 'ZERO NOVA');
  assert.equal(base.pulseIntervalScale, 1.0);
  assert.equal(base.pulseSpeedScale, 1.0);
  assert.equal(base.reversalWindowBonusSec, 0);
  assert.equal(base.damageTakenScale, 1.0);
  assert.equal(base.dodgeDistanceScale, 1.0);
  assert.equal(base.hasThunderPhantom, false);
  assert.equal(base.hasChronoDistortion, false);
  assert.equal(base.hasZeroInfinity, false);

  // 必殺技優先順位: atlas_buster > plasma_blade_kai > tri_missile_pod > zero_nova
  assert.equal(
    computeZCardCombatModifiers(['tri_missile_pod']).specialMoveId,
    'tri_missile',
  );
  assert.equal(
    computeZCardCombatModifiers(['tri_missile_pod', 'plasma_blade_kai']).specialMoveId,
    'plasma_blade',
  );
  assert.equal(
    computeZCardCombatModifiers(['tri_missile_pod', 'plasma_blade_kai', 'atlas_buster']).specialMoveId,
    'atlas_buster',
  );

  // 全 8 種カードの効果フラグ＆数値検証
  const allMods = computeZCardCombatModifiers([
    'pulse_accelerator',
    'aegis_reflect',
    'tri_missile_pod',
    'thunder_phantom',
    'plasma_blade_kai',
    'chrono_distortion',
    'atlas_buster',
    'zero_infinity',
  ]);
  assert.equal(allMods.pulseIntervalScale, 0.8);
  assert.equal(allMods.pulseSpeedScale, 1.2);
  assert.equal(allMods.reversalWindowBonusSec, 0.06);
  assert.equal(allMods.damageTakenScale, 0.75);
  assert.equal(allMods.dodgeDistanceScale, 1.4);
  assert.equal(allMods.hasThunderPhantom, true);
  assert.equal(allMods.hasChronoDistortion, true);
  assert.equal(allMods.hasZeroInfinity, true);
  assert.equal(allMods.specialMoveId, 'atlas_buster');
  assert.equal(allMods.specialMoveLabelEn, 'ATLAS BUSTER');

  // VrCombatLogicEngine への反映（パルス間隔 0.8x / 反転窓 +0.06s / 被ダメ 0.75x）
  const engine = new VrCombatLogicEngine();
  engine.startRun({
    runId: 300,
    stageId: 'chapter1_lab',
    accessMode: 'action',
  });
  engine.setZCardModifiers({
    pulseIntervalScale: 0.8,
    reversalWindowBonusSec: 0.06,
    damageTakenScale: 0.75,
  });

  // パルス間隔が 0.8 倍に短縮されていること
  assert.equal(engine.tryFirePulse({ eventRunId: 300 }).fired, true);
  advanceExact(engine, VR_COMBAT_CONSTANTS.PULSE_FIRE_INTERVAL_SEC * 0.81);
  assert.equal(engine.tryFirePulse({ eventRunId: 300 }).fired, true);

  // 反転窓 +0.06s 拡張（通常 GOOD=0.36s 外側の 0.40s 手前でも 0.42s 以内となり good 反転成立）
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'aegis_rev_wave',
      impactMissionTimeSec: engine.getMissionTimeSec() + 0.4,
      damage: 20,
    }),
    300,
  );
  const dodgeRes = engine.tryStartDodge({
    eventRunId: 300,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(dodgeRes.started, true);
  assert.equal(dodgeRes.reversalTriggered, true);
  assert.equal(dodgeRes.reversalGrade, 'good');

  // 被ダメ 25% 軽減（20 * 0.75 = 15）
  advanceExact(engine, engine.getMissionTimeSec() + 1.0);
  const shieldBefore = engine.getState().shield;
  engine.registerTelegraphWave(
    makeWave({
      attackId: 'aegis_dmg_wave',
      impactMissionTimeSec: engine.getMissionTimeSec() + 0.25,
      damage: 20,
    }),
    300,
  );
  advanceExact(engine, engine.getMissionTimeSec() + 0.35);
  assert.equal(shieldBefore - engine.getState().shield, 15);

  // 旧セーブ後方互換（zc / ownedCards / pendingDrops / equippedCardIds 欠損データから安全に復元）
  const legacySave = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    bestPracticeScore: 1200,
    chapter1Cleared: true,
    diverRank: 'RANK_E',
    bestScore: 4800,
    clearCount: 1,
    totalReversals: 5,
  });
  assert.equal(legacySave.diverRank, 'RANK_E');
  const legacyEcon = sanitizeZeroFrontierEconomy(
    legacySave,
    legacySave.diverRank ?? 'UNRANKED',
  );
  assert.equal(legacyEcon.zc, 0);
  assert.deepEqual(legacyEcon.ownedCards, {});
  assert.deepEqual(legacyEcon.pendingDrops, []);
  assert.deepEqual(legacyEcon.equippedCardIds, []);

  // 破損した PR #3 セーブデータも安全にサニタイズされること
  const sanitizedDirtySave = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    diverRank: 'UNRANKED',
    zc: -500,
    ownedCards: { pulse_accelerator: 2, fake_card: 99, aegis_reflect: -3 },
    pendingDrops: [
      { dropId: 'ok1', cardId: 'atlas_buster', rarity: 'N' },
      { dropId: 'ok1', cardId: 'atlas_buster', rarity: 'SSR' },
      { dropId: 'bad1', cardId: 'no_such_card', rarity: 'N' },
    ],
    equippedCardIds: ['pulse_accelerator', 'pulse_accelerator', 'atlas_buster'],
  });
  assert.equal(sanitizedDirtySave.zc, 0);
  assert.deepEqual(sanitizedDirtySave.ownedCards, { pulse_accelerator: 2 });
  assert.equal(sanitizedDirtySave.pendingDrops?.length, 1);
  assert.equal(sanitizedDirtySave.pendingDrops?.[0].rarity, 'SSR');
  assert.deepEqual(sanitizedDirtySave.equippedCardIds, ['pulse_accelerator']);
});

// =============================================================================
// PR #4 (PHASE-7-ZF3-BOSS-ATLAS01): ATLAS-01 ボス純粋ロジック単体テスト
// =============================================================================

test('PR4-1. ATLAS-01 armor gauge reduction, 0.70x normal vs 2.0x BREAK for 5.0s, and full armor recovery', () => {
  let boss = createInitialBossAtlasState(2400, 400);
  assert.equal(boss.hp, 2400);
  assert.equal(boss.armor, 400);
  assert.equal(boss.isBroken, false);
  assert.equal(boss.phase, 1);

  // 通常時は被ダメージ 0.70 倍、装甲ゲージが減る
  const hit1 = applyBossAtlasDamage(boss, { rawHpDamage: 100, armorDamage: 180 });
  assert.equal(hit1.damageMultiplier, VR_BOSS_ATLAS_CONSTANTS.NORMAL_DAMAGE_MULT);
  assert.equal(hit1.appliedHpDamage, 70);
  assert.equal(hit1.nextState.hp, 2330);
  assert.equal(hit1.nextState.armor, 220);
  assert.equal(hit1.breakTriggered, false);
  boss = hit1.nextState;

  // 装甲ゲージが 0 になると BREAK!（5.0秒間）発動
  const hitBreak = applyBossAtlasDamage(boss, { rawHpDamage: 100, armorDamage: 250 });
  assert.equal(hitBreak.breakTriggered, true);
  assert.equal(hitBreak.nextState.isBroken, true);
  assert.equal(hitBreak.nextState.armor, 0);
  assert.equal(
    hitBreak.nextState.breakRemainingSec,
    VR_BOSS_ATLAS_CONSTANTS.BREAK_DURATION_SEC,
  );
  boss = hitBreak.nextState;

  // BREAK! 中は全ダメージ 2.0 倍
  const hitDuringBreak = applyBossAtlasDamage(boss, {
    rawHpDamage: 150,
    armorDamage: 100,
  });
  assert.equal(
    hitDuringBreak.damageMultiplier,
    VR_BOSS_ATLAS_CONSTANTS.BREAK_DAMAGE_MULT,
  );
  assert.equal(hitDuringBreak.appliedHpDamage, 300);
  assert.equal(hitDuringBreak.appliedArmorDamage, 0);
  boss = hitDuringBreak.nextState;

  // 4.9 秒経過ではまだ BREAK! 継続、5.0 秒到達で装甲全回復復帰
  for (let i = 0; i < 49; i += 1) {
    const step = stepBossAtlasState(boss, 0.1);
    boss = step.nextState;
    assert.equal(step.recoveredFromBreak, false);
    assert.equal(boss.isBroken, true);
  }
  const recoverStep = stepBossAtlasState(boss, 0.1);
  assert.equal(recoverStep.recoveredFromBreak, true);
  assert.equal(recoverStep.nextState.isBroken, false);
  assert.equal(recoverStep.nextState.armor, 400);
  assert.equal(recoverStep.nextState.breakRemainingSec, 0);
});

test('PR4-2. ATLAS-01 HP<=50% Phase 2 transition, 3-attack selector, laser sweep phase, and cone hazard', () => {
  let boss = createInitialBossAtlasState(2400, 400);
  // HP 50% 超では Phase 1 のまま
  const r1 = applyBossAtlasDamage(boss, { rawHpDamage: 1000, armorDamage: 0 });
  assert.equal(r1.nextState.hp, 1700);
  assert.equal(r1.phase2JustEntered, false);
  assert.equal(r1.nextState.phase, 1);
  boss = r1.nextState;

  // HP 50%（1200）以下到達で Phase 2 移行（1回だけ発火）
  const r2 = applyBossAtlasDamage(boss, { rawHpDamage: 800, armorDamage: 0 });
  assert.equal(r2.nextState.hp, 1140);
  assert.equal(r2.phase2JustEntered, true);
  assert.equal(r2.nextState.phase, 2);
  boss = r2.nextState;

  const r3 = applyBossAtlasDamage(boss, { rawHpDamage: 100, armorDamage: 0 });
  assert.equal(r3.phase2JustEntered, false);
  assert.equal(r3.nextState.phase, 2);

  // 3大攻撃選択：連続重複なし、近距離は四脚プレス優先、Phase 2 はテンポ短縮＆ミサイル 4発
  const a1 = selectNextBossAtlasAttack({
    phase: 1,
    distanceToPlayerM: 11.0,
    lastAttack: null,
    attackIndex: 0,
  });
  assert.equal(a1.attack, 'laser_sweep');
  assert.equal(a1.missileCount, 3);

  const aClose = selectNextBossAtlasAttack({
    phase: 1,
    distanceToPlayerM: 6.0,
    lastAttack: 'laser_sweep',
    attackIndex: 1,
  });
  assert.equal(aClose.attack, 'quad_slam');

  const aP2 = selectNextBossAtlasAttack({
    phase: 2,
    distanceToPlayerM: 16.0,
    lastAttack: 'quad_slam',
    attackIndex: 2,
  });
  assert.equal(aP2.attack, 'missile_barrage');
  assert.equal(aP2.missileCount, 4);
  assert.ok(aP2.cooldownAfterSec < a1.cooldownAfterSec);

  // 連続同一攻撃禁止
  let prev = a1.attack;
  for (let i = 1; i <= 9; i += 1) {
    const next = selectNextBossAtlasAttack({
      phase: i >= 5 ? 2 : 1,
      distanceToPlayerM: 11.0,
      lastAttack: prev,
      attackIndex: i,
    });
    assert.notEqual(next.attack, prev);
    prev = next.attack;
  }

  // 熱線スイープ正規化位相 [0.30, 0.78] と扇状 cone ハザード判定
  assert.equal(computeBossAtlasLaserSweepState(0.25, 0).beamActive, false);
  const sweepStart = computeBossAtlasLaserSweepState(0.3, 0);
  const sweepMid = computeBossAtlasLaserSweepState(0.54, 0);
  const sweepEnd = computeBossAtlasLaserSweepState(0.78, 0);
  assert.equal(sweepStart.beamActive, true);
  assert.equal(sweepMid.beamActive, true);
  assert.equal(sweepEnd.beamActive, true);
  assert.ok(sweepStart.beamYawRad > sweepMid.beamYawRad);
  assert.ok(sweepMid.beamYawRad > sweepEnd.beamYawRad);
  assert.equal(computeBossAtlasLaserSweepState(0.82, 0).beamActive, false);

  const coneWave = makeWave({
    attackId: 'boss_cone_1',
    sourceEnemyId: 'boss_1',
    sourceKind: 'boss_atlas_01',
    shape: 'cone',
    strength: 'heavy',
    originX: 0,
    originZ: 0,
    dirX: 0,
    dirZ: 1,
    radiusM: 0.62,
    lengthM: 20,
    impactMissionTimeSec: 1.0,
  });
  assert.equal(isPointInsideTelegraphHazard(0, 10, 0.42, coneWave), true);
  assert.equal(isPointInsideTelegraphHazard(0, -10, 0.42, coneWave), false);
  assert.equal(isPointInsideTelegraphHazard(15, 0, 0.42, coneWave), false);
});

test('PR4-3. ATLAS-01 rewards (500-900 ZC + 300 first bonus + 2 guaranteed high-rare drops, atlas_buster & LEGEND)', () => {
  const firstS = computeVrCombatClearRewards({
    stageId: 'chapter1_boss_atlas',
    outcome: 'victory',
    rank: 'S',
    isFirstChapter1Clear: false,
    isFirstBossAtlasClear: true,
    seed: 20260401,
    runId: 10,
  });
  assert.equal(firstS.zcEarned, 900);
  assert.equal(firstS.firstClearBonusZc, 300);
  assert.equal(firstS.totalZcEarned, 1200);
  assert.equal(firstS.droppedCards.length, 2);
  assert.notEqual(firstS.droppedCards[0].rarity, 'N');

  const repeatC = computeVrCombatClearRewards({
    stageId: 'chapter1_boss_atlas',
    outcome: 'victory',
    rank: 'C',
    isFirstChapter1Clear: false,
    isFirstBossAtlasClear: false,
    seed: 20260402,
    runId: 11,
  });
  assert.equal(repeatC.zcEarned, 500);
  assert.equal(repeatC.firstClearBonusZc, 0);
  assert.equal(repeatC.droppedCards.length, 2);
  assert.notEqual(repeatC.droppedCards[0].rarity, 'N');

  // 敗北時は 0 ZC / 0 ドロップ
  const bossDefeat = computeVrCombatClearRewards({
    stageId: 'chapter1_boss_atlas',
    outcome: 'defeat',
    rank: 'D',
    isFirstChapter1Clear: false,
    isFirstBossAtlasClear: true,
    seed: 99,
    runId: 12,
  });
  assert.equal(bossDefeat.totalZcEarned, 0);
  assert.equal(bossDefeat.droppedCards.length, 0);

  // Sランク 200 回試行で LEGEND 排出と SSR での atlas_buster 優遇を確認
  let legendCount = 0;
  let atlasBusterCount = 0;
  let chronoCount = 0;
  for (let s = 1; s <= 200; s += 1) {
    const r = computeVrCombatClearRewards({
      stageId: 'chapter1_boss_atlas',
      outcome: 'victory',
      rank: 'S',
      isFirstChapter1Clear: false,
      isFirstBossAtlasClear: false,
      seed: s * 48271,
      runId: s,
    });
    assert.equal(r.droppedCards.length, 2);
    assert.notEqual(r.droppedCards[0].rarity, 'N');
    for (const d of r.droppedCards) {
      if (d.rarity === 'LEGEND') legendCount += 1;
      if (d.cardId === 'atlas_buster') atlasBusterCount += 1;
      if (d.cardId === 'chrono_distortion') chronoCount += 1;
    }
  }
  assert.ok(legendCount >= 20, `Expected high S-rank LEGEND drops, got ${legendCount}`);
  assert.ok(
    atlasBusterCount > chronoCount,
    `Expected atlas_buster (${atlasBusterCount}) > chrono_distortion (${chronoCount})`,
  );
});

test('PR4-4. RANK D promotion, fastestAtlasSec update, ranking jump, unlock gate, comms, on-demand SFX, and save compat', () => {
  // 未クリア UNRANKED はボス未解放、RANK E で解放
  const unranked = createDefaultZeroFrontierDiverProfile();
  assert.equal(isBossAtlasUnlocked(unranked, false), false);

  const rankEProfile = {
    ...unranked,
    diverRank: 'RANK_E' as VrDiverRank,
    bestScore: 4900,
    clearCount: 1,
    totalReversals: 6,
  };
  assert.equal(isBossAtlasUnlocked(rankEProfile, true), true);

  const rankEProvisional = computeProvisionalOfficialRank(
    rankEProfile.diverRank,
    rankEProfile.bestScore,
    rankEProfile.clearCount,
  );
  assert.ok(rankEProvisional !== null && rankEProvisional > 2_500_000);

  // 初回ボス撃破（78.4秒）：RANK E -> RANK D（アデプト）昇格・世界順位大幅ジャンプアップ・fastestAtlasSec 保存
  const firstBossWin = evaluateDiverRankProgression(rankEProfile, {
    stageId: 'chapter1_boss_atlas',
    outcome: 'victory',
    totalScore: 6800,
    reversalCount: 8,
    missionTimeMs: 78_400,
  });
  assert.equal(firstBossWin.progression.promotedToRankD, true);
  assert.equal(firstBossWin.progression.newRank, 'RANK_D');
  assert.equal(firstBossWin.progression.isNewFastestAtlas, true);
  assert.equal(firstBossWin.nextProfile.fastestAtlasSec, 78.4);
  assert.equal(firstBossWin.nextProfile.atlasClearCount, 1);
  assert.ok(
    firstBossWin.progression.newProvisionalRank !== null &&
      rankEProvisional !== null &&
      firstBossWin.progression.newProvisionalRank < rankEProvisional - 500_000,
  );

  // 2回目撃破（遅いタイム 85.0秒）は fastestAtlasSec 上書きしない、速いタイム 62.5秒のみ更新
  const slowerWin = evaluateDiverRankProgression(firstBossWin.nextProfile, {
    stageId: 'chapter1_boss_atlas',
    outcome: 'victory',
    totalScore: 6500,
    reversalCount: 6,
    missionTimeMs: 85_000,
  });
  assert.equal(slowerWin.progression.promotedToRankD, false);
  assert.equal(slowerWin.progression.isNewFastestAtlas, false);
  assert.equal(slowerWin.nextProfile.fastestAtlasSec, 78.4);

  const fasterWin = evaluateDiverRankProgression(slowerWin.nextProfile, {
    stageId: 'chapter1_boss_atlas',
    outcome: 'victory',
    totalScore: 7200,
    reversalCount: 10,
    missionTimeMs: 62_500,
  });
  assert.equal(fasterWin.progression.isNewFastestAtlas, true);
  assert.equal(fasterWin.nextProfile.fastestAtlasSec, 62.5);
  assert.equal(fasterWin.nextProfile.atlasClearCount, 3);

  // RANK D アリア会話・ショップ SSR 解放・ランキング表記
  const ariaD = buildAriaReceptionDialogue('RANK_D');
  assert.equal(ariaD.rankBadgeJa, 'RANK D（アデプト）');
  assert.ok(ariaD.ariaLineJa.includes('ATLAS-01'));
  const board = buildOfficialRankingBoard(fasterWin.nextProfile);
  const playerRow = board.find((r) => r.isPlayer);
  assert.ok(playerRow !== undefined);
  assert.equal(playerRow.diverRankLabel, 'RANK D');
  assert.ok(playerRow.styleJa.includes('62.5s'));

  // ボス開始通信（初回 5.0秒 / 2回目以降 2.0秒）
  const bossCommsFirst = selectBossAtlasDiveCommsScript(false);
  const bossCommsRepeat = selectBossAtlasDiveCommsScript(true);
  assert.equal(bossCommsFirst.totalDurationSec, 5.0);
  assert.equal(bossCommsRepeat.totalDurationSec, 2.0);
  assert.ok(bossCommsFirst.lines[0].textJa.includes('ATLAS-01'));
  assert.ok(bossCommsFirst.lines[1].textJa.includes('装甲ゲージ'));

  // ボス専用効果音はすべてオンデマンド（通常プリロード 23 件を 1 件も増やさない）
  assert.equal(VR_PRELOAD_SFX_KEYS.length, 23);
  for (const key of VR_BOSS_ATLAS_ONDEMAND_SFX_KEYS) {
    assert.equal(VR_PRELOAD_SFX_KEYS.includes(key), false);
    assert.ok(VR_REAL_SFX_CATALOG[key].filename.endsWith('.mp3'));
  }

  // セーブ後方互換：fastestAtlasSec 正常復元・不正値サニタイズ
  const savedBoss = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    diverRank: 'RANK_D',
    fastestAtlasSec: 62.534,
    atlasClearCount: 3,
    hasSeenBossAtlasIntro: true,
  });
  assert.equal(savedBoss.fastestAtlasSec, 62.53);
  assert.equal(savedBoss.atlasClearCount, 3);
  assert.equal(savedBoss.hasSeenBossAtlasIntro, true);

  const sanitizedBadBoss = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    fastestAtlasSec: -10,
    atlasClearCount: -5,
  });
  assert.equal(sanitizedBadBoss.fastestAtlasSec, null);
  assert.equal(sanitizedBadBoss.atlasClearCount, 0);

  // family モードでは chapter1_boss_atlas でのアクションを 100% 拒否
  const familyBossCheck = canExecuteVrCombatAction({
    phase: 'stage',
    activeRunId: 5,
    eventRunId: 5,
    accessMode: 'family',
    stageId: 'chapter1_boss_atlas',
    action: 'pulse_fire',
    targetKind: 'vr_drone',
  });
  assert.equal(familyBossCheck.allowed, false);
});

// =============================================================================
// PR #5 (PHASE-8-ZF4A-CYBER-TAKESHIBA-STAGE):
// 第2章ステージ定義＆矩形境界クランプ・モノリス押し出し・2D線分遮断・ブーストパッド・RANK D解放
// =============================================================================
test('PR5-1. Sector-02 76m x 56m arena definition, rectangular boundary clamping, and monolith push-out collision', () => {
  const labDef = getStageArenaDefinition('chapter1_lab');
  assert.equal(labDef.id, 'sector01_lab');
  assert.equal(labDef.shape, 'circle');
  assert.equal(labDef.monoliths.length, 0);
  assert.equal(labDef.boostPads.length, 0);
  assert.equal(labDef.hasCentralTerminal, true);

  const s02Def = getStageArenaDefinition('sector02_cyber_takeshiba');
  assert.equal(s02Def.id, 'sector02_cyber_takeshiba');
  assert.equal(s02Def.shape, 'rect');
  assert.equal(s02Def.minX, -38.0);
  assert.equal(s02Def.maxX, 38.0);
  assert.equal(s02Def.minZ, -28.0);
  assert.equal(s02Def.maxZ, 28.0);
  assert.equal(s02Def.maxX - s02Def.minX, 76.0);
  assert.equal(s02Def.maxZ - s02Def.minZ, 56.0);
  assert.equal(s02Def.monoliths.length, 6);
  assert.equal(s02Def.boostPads.length, 4);
  assert.equal(s02Def.hasCentralTerminal, false);
  assert.equal(
    VR_STAGE_ARENA_DEFINITIONS.sector02_cyber_takeshiba.monoliths,
    SECTOR02_COVER_MONOLITHS,
  );
  assert.equal(
    VR_STAGE_ARENA_DEFINITIONS.sector02_cyber_takeshiba.boostPads,
    SECTOR02_BOOST_PADS,
  );

  // 矩形外周境界クランプ（X ∈ [-38+r, 38-r], Z ∈ [-28+r, 28-r]）
  const playerR = 0.42;
  const clampedCorner = clampPositionToStageArena(45.0, -35.0, playerR, s02Def);
  assert.equal(clampedCorner.clamped, true);
  assert.ok(Math.abs(clampedCorner.x - (38.0 - playerR)) < 1e-6);
  assert.ok(Math.abs(clampedCorner.z - (-28.0 + playerR)) < 1e-6);

  const clampedNegCorner = clampPositionToStageArena(-42.0, 31.0, playerR, s02Def);
  assert.equal(clampedNegCorner.clamped, true);
  assert.ok(Math.abs(clampedNegCorner.x - (-38.0 + playerR)) < 1e-6);
  assert.ok(Math.abs(clampedNegCorner.z - (28.0 - playerR)) < 1e-6);

  // モノリスから離れた中央座標はクランプされない
  const openCenter = clampPositionToStageArena(0, 0, playerR, s02Def);
  assert.equal(openCenter.clamped, false);
  assert.equal(openCenter.x, 0);
  assert.equal(openCenter.z, 0);

  // 遮蔽モノリス 1 基目 (s02_monolith_fl: x=-11.5, z=8.5, w=3.2, d=1.4 -> X∈[-13.1,-9.9], Z∈[7.8,9.2]) との押し出し衝突
  const mono0 = SECTOR02_COVER_MONOLITHS[0];
  const edgeOverlap = resolveCircleMonoliths2D(
    mono0.x,
    mono0.z + mono0.depthZ * 0.5 + 0.15,
    playerR,
    SECTOR02_COVER_MONOLITHS,
  );
  assert.equal(edgeOverlap.collided, true);
  assert.ok(
    edgeOverlap.z >= mono0.z + mono0.depthZ * 0.5 + playerR - 1e-5,
    'expected push-out outside monolith +Z face',
  );

  // モノリス中心内部へ入り込んだ場合も最短面（Z方向 halfD=0.7 < halfW=1.6）へ安全に押し出される
  const insidePush = resolveCircleMonoliths2D(
    mono0.x,
    mono0.z + 0.1,
    playerR,
    SECTOR02_COVER_MONOLITHS,
  );
  assert.equal(insidePush.collided, true);
  assert.ok(insidePush.z >= mono0.z + mono0.depthZ * 0.5 + playerR - 1e-5);
});

test('PR5-2. intersectSegmentWithMonoliths2D accurately reports blocked vs clear lines and exact first hit coordinates', () => {
  const monoFL = SECTOR02_COVER_MONOLITHS[0]; // x=-11.5, z=8.5, w=3.2 (X∈[-13.1,-9.9]), d=1.4 (Z∈[7.8,9.2])
  const monoNL = SECTOR02_COVER_MONOLITHS[4]; // x=-11.5, z=-13.5, w=3.2, d=1.4 (Z∈[-14.2,-12.8])

  // 1. 中央開放レーン（x=0, z=20 -> z=-20）は遮断なし
  const clearShot = intersectSegmentWithMonoliths2D(
    0,
    20,
    0,
    -20,
    SECTOR02_COVER_MONOLITHS,
  );
  assert.equal(clearShot.hit, false);
  assert.equal(clearShot.monolithId, null);
  assert.equal(clearShot.t, 1);
  assert.equal(clearShot.hitX, 0);
  assert.equal(clearShot.hitZ, -20);

  // 2. 南側から monoFL (+Z面 z=9.2) を撃ち抜く線分 -> 正確に z=9.2 で遮断＆法線 (0, +1)
  const hitFront = intersectSegmentWithMonoliths2D(
    monoFL.x,
    15.0,
    monoFL.x,
    0.0,
    SECTOR02_COVER_MONOLITHS,
  );
  assert.equal(hitFront.hit, true);
  assert.equal(hitFront.monolithId, monoFL.id);
  assert.ok(Math.abs(hitFront.hitX - monoFL.x) < 1e-6);
  assert.ok(Math.abs(hitFront.hitZ - (monoFL.z + monoFL.depthZ * 0.5)) < 1e-6);
  assert.equal(hitFront.normalX, 0);
  assert.equal(hitFront.normalZ, 1);
  assert.ok(Math.abs(hitFront.distanceM - (15.0 - 9.2)) < 1e-5);

  // 3. 2基のモノリス（monoNL -> monoFL）を貫通する長距離狙撃線分（PR #6 共用検証）-> 手前の monoNL が最初の交点として返る
  const longSniperShot = intersectSegmentWithMonoliths2D(
    monoNL.x,
    -24.0,
    monoNL.x,
    20.0,
    SECTOR02_COVER_MONOLITHS,
  );
  assert.equal(longSniperShot.hit, true);
  assert.equal(longSniperShot.monolithId, monoNL.id);
  assert.ok(
    Math.abs(longSniperShot.hitZ - (monoNL.z - monoNL.depthZ * 0.5)) < 1e-6,
  );
  assert.equal(longSniperShot.normalZ, -1);

  // 4. モノリス側面 (-X面 x=-13.1) への横方向射撃 -> x=-13.1 で遮断＆法線 (-1, 0)
  const sideShot = intersectSegmentWithMonoliths2D(
    -20.0,
    monoFL.z,
    0.0,
    monoFL.z,
    SECTOR02_COVER_MONOLITHS,
  );
  assert.equal(sideShot.hit, true);
  assert.equal(sideShot.monolithId, monoFL.id);
  assert.ok(Math.abs(sideShot.hitX - (monoFL.x - monoFL.widthX * 0.5)) < 1e-6);
  assert.equal(sideShot.normalX, -1);
  assert.equal(sideShot.normalZ, 0);
});

test('PR5-3. Tactical boost pad activation (1.55x speed, +20 EN, 0.65x dodge CD, 7.0s per-pad cooldown, FOV composition)', () => {
  const pads = SECTOR02_BOOST_PADS;
  let padStates = createInitialBoostPadRuntimeStates(pads);
  let buffState = createInitialBoostBuffState();

  assert.equal(padStates.length, 4);
  assert.ok(padStates.every((s) => s.ready && s.cooldownRemainingSec === 0));

  // パッド範囲外では発動しない
  const outside = stepBoostPadsAndBuff({
    dtSec: 0.05,
    playerX: 0,
    playerZ: 0,
    pads,
    padStates,
    buffState,
    currentEnergy: 40,
  });
  assert.equal(outside.triggered, false);
  assert.equal(outside.energyGained, 0);
  assert.equal(computePlayerSpeedMultiplier(0, outside.nextBuffState.speedRemainingSec), 1.0);
  assert.equal(computeDodgeCooldownScale(outside.nextBuffState.dodgeCooldownRemainingSec), 1.0);

  // 1基目のブーストパッド（s02_boost_sw: -20, 14）を踏破 -> 発動！
  const pad0 = pads[0];
  const trig1 = stepBoostPadsAndBuff({
    dtSec: 0.05,
    playerX: pad0.x + 1.0,
    playerZ: pad0.z,
    pads,
    padStates: outside.nextPadStates,
    buffState: outside.nextBuffState,
    currentEnergy: 85,
    maxEnergy: 100,
  });
  assert.equal(trig1.triggered, true);
  assert.equal(trig1.triggeredPadId, pad0.id);
  assert.equal(trig1.isFirstActivation, true);
  // エネルギー 85 + 20 -> 上限 100 クランプで実獲得 +15
  assert.equal(trig1.energyGained, 15);
  assert.equal(trig1.nextBuffState.speedRemainingSec, VR_BOOST_PAD_CONSTANTS.SPEED_DURATION_SEC);
  assert.equal(
    trig1.nextBuffState.dodgeCooldownRemainingSec,
    VR_BOOST_PAD_CONSTANTS.DODGE_COOLDOWN_DURATION_SEC,
  );
  assert.equal(trig1.nextPadStates[0].ready, false);
  assert.equal(trig1.nextPadStates[0].cooldownRemainingSec, 7.0);
  // 他 3 基は個別クールダウンのため待機完了のまま
  assert.equal(trig1.nextPadStates[1].ready, true);

  // 速度 1.55x ＆ コアサイフォン合成上限クランプ（1.75x）＆ 回避CD 0.65x
  assert.equal(
    computePlayerSpeedMultiplier(0, trig1.nextBuffState.speedRemainingSec),
    1.55,
  );
  assert.equal(
    computePlayerSpeedMultiplier(2.0, trig1.nextBuffState.speedRemainingSec),
    VR_BOOST_PAD_CONSTANTS.MAX_COMBINED_SPEED_MULT,
  );
  assert.equal(
    computeDodgeCooldownScale(trig1.nextBuffState.dodgeCooldownRemainingSec),
    0.65,
  );

  // LogicEngine の回避クールダウン短縮（0.8s * 0.65 = 0.52s）実測確認
  const engine = new VrCombatLogicEngine();
  assert.equal(
    engine.startRun({
      runId: 901,
      stageId: 'sector02_cyber_takeshiba',
      accessMode: 'action',
    }),
    true,
  );
  engine.setDodgeCooldownScale(
    computeDodgeCooldownScale(trig1.nextBuffState.dodgeCooldownRemainingSec),
  );
  const dodgeRes = engine.tryStartDodge({
    eventRunId: 901,
    moveInputX: 1,
    moveInputZ: 0,
    playerYaw: 0,
    playerX: 0,
    playerZ: 0,
  });
  assert.equal(dodgeRes.started, true);
  assert.ok(Math.abs(engine.getState().dodgeCooldownRemainingSec - 0.52) < 1e-6);

  // FOV パルス（発動中 +4.5°・ノヴァと安全合成・終了時 0° 厳密復元）
  const peakBoostFov = computeBoostPadFovOffsetDeg(2.5, 0.5, false);
  assert.ok(Math.abs(peakBoostFov - 4.5) < 1e-6);
  const combinedFov = combineVrCombatFovOffsetDeg(7.5, peakBoostFov);
  assert.ok(combinedFov >= 7.5 && combinedFov <= 9.5);
  assert.equal(combineVrCombatFovOffsetDeg(0, computeBoostPadFovOffsetDeg(0, 0, false)), 0);

  // クールダウン 7.0s 未満（6.9s 経過）では同パッド再発動しない
  padStates = trig1.nextPadStates;
  buffState = trig1.nextBuffState;
  for (let stepIdx = 0; stepIdx < 69; stepIdx += 1) {
    const stepRes = stepBoostPadsAndBuff({
      dtSec: 0.1,
      playerX: pad0.x,
      playerZ: pad0.z,
      pads,
      padStates,
      buffState,
      currentEnergy: 20,
    });
    assert.equal(stepRes.triggered, false);
    padStates = stepRes.nextPadStates;
    buffState = stepRes.nextBuffState;
  }
  assert.equal(padStates[0].ready, false);

  // 7.0s 経過後に同パッドが再使用可能になり、エネルギー +20 が満額加算（初回フラグは false）
  const reTrig = stepBoostPadsAndBuff({
    dtSec: 0.1,
    playerX: pad0.x,
    playerZ: pad0.z,
    pads,
    padStates,
    buffState,
    currentEnergy: 20,
  });
  assert.equal(reTrig.triggered, true);
  assert.equal(reTrig.triggeredPadId, pad0.id);
  assert.equal(reTrig.isFirstActivation, false);
  assert.equal(reTrig.energyGained, 20);
});

test('PR5-4. Sector-02 RANK D unlock gate, official clear progression to RANK C, and safety/audio invariants', () => {
  const baseProfile = createDefaultZeroFrontierDiverProfile();
  assert.equal(isSector02CyberTakeshibaUnlocked(baseProfile), false);
  assert.equal(
    isSector02CyberTakeshibaUnlocked({ diverRank: 'RANK_E', atlasClearCount: 0 }),
    false,
  );
  assert.equal(
    isSector02CyberTakeshibaUnlocked({ diverRank: 'RANK_D', atlasClearCount: 1 }),
    true,
  );
  assert.equal(
    isSector02CyberTakeshibaUnlocked({ diverRank: 'RANK_C', atlasClearCount: 1 }),
    true,
  );
  assert.equal(
    isSector02CyberTakeshibaUnlocked({ diverRank: 'RANK_E', atlasClearCount: 1 }),
    true,
  );

  // PR #6: 本戦初回クリアで RANK D → RANK C 昇格＆装備枠 3 枠解放＆スコア/クリア回数更新
  const rankDProfile = {
    ...baseProfile,
    diverRank: 'RANK_D' as VrDiverRank,
    bestScore: 5000,
    clearCount: 3,
    atlasClearCount: 1,
    fastestAtlasSec: 72.0,
  };
  const prog = evaluateDiverRankProgression(rankDProfile, {
    stageId: 'sector02_cyber_takeshiba',
    outcome: 'victory',
    totalScore: 5800,
    reversalCount: 5,
    missionTimeMs: 112_000,
  });
  assert.equal(prog.nextProfile.diverRank, 'RANK_C');
  assert.equal(prog.progression.promotedToRankC, true);
  assert.equal(prog.progression.unlockedEquipSlotCount, 3);
  assert.equal(prog.nextProfile.bestScore, 5800);
  assert.equal(prog.nextProfile.clearCount, 4);
  assert.equal(prog.progression.isNewBestScore, true);
  assert.equal(prog.progression.beatBlazeRecordThisRun, true);

  const rewardS = computeVrCombatClearRewards({
    stageId: 'sector02_cyber_takeshiba',
    outcome: 'victory',
    rank: 'S',
    isFirstChapter1Clear: false,
    isFirstSector02Clear: false,
    beatBlazeRecord: false,
    seed: 20260505,
    runId: 12,
  });
  assert.equal(rewardS.totalZcEarned, 1200);
  assert.ok(rewardS.droppedCards.length >= 2 && rewardS.droppedCards.length <= 3);

  // family モードでは sector02_cyber_takeshiba でのアクションを 100% 拒否
  const familyS02Check = canExecuteVrCombatAction({
    phase: 'stage',
    activeRunId: 7,
    eventRunId: 7,
    accessMode: 'family',
    stageId: 'sector02_cyber_takeshiba',
    action: 'pulse_fire',
    targetKind: 'vr_drone',
  });
  assert.equal(familyS02Check.allowed, false);

  // vr_warp.mp3 および第2章追加音はオンデマンドのまま、通常プリロード 23 件を維持
  assert.equal(VR_PRELOAD_SFX_KEYS.length, 23);
  assert.equal(VR_REAL_SFX_CATALOG.vr_warp.filename, 'vr_warp.mp3');
  assert.equal(VR_REAL_SFX_CATALOG.vr_warp.preload, false);
});

// =============================================================================
// PR #6 (PHASE-8-ZF4B-SECTOR02-BATTLE-AND-RANKC):
// 狙撃レーザー遮蔽・データリレー2基・BLAZE比較・観客歓声CD・RANK C昇格・高報酬・通信＆OVERCLOCK
// =============================================================================

test('PR6-1. Sniper laser line occlusion by monoliths stops at surface intersection and blocks hit', () => {
  const mono = SECTOR02_COVER_MONOLITHS[0];
  // モノリスの手前から奥を貫く狙撃レーザー → 遮蔽成功
  const blocked = evaluateSniperLaserLine({
    originX: mono.x,
    originY: 3.15,
    originZ: mono.z - 10,
    targetX: mono.x,
    targetY: 1.05,
    targetZ: mono.z + 10,
    monoliths: SECTOR02_COVER_MONOLITHS,
    paddingM: 0.08,
  });
  assert.equal(blocked.blockedByMonolith, true);
  assert.equal(blocked.monolithId, mono.id);
  assert.equal(blocked.canHitPlayer, false);
  assert.ok(blocked.endZ < mono.z, 'laser must stop before monolith center');
  assert.ok(blocked.distanceM > 0 && blocked.distanceM < 10);
  assert.ok(Math.abs(blocked.normalZ) > 0.5 || Math.abs(blocked.normalX) > 0.5);

  // 遮蔽物のないオープンレーン → プレイヤーまで到達
  const clear = evaluateSniperLaserLine({
    originX: 0,
    originY: 3.15,
    originZ: -20,
    targetX: 0,
    targetY: 1.05,
    targetZ: 10,
    monoliths: SECTOR02_COVER_MONOLITHS,
    paddingM: 0.08,
  });
  assert.equal(clear.blockedByMonolith, false);
  assert.equal(clear.monolithId, null);
  assert.equal(clear.canHitPlayer, true);
  assert.equal(clear.endX, 0);
  assert.equal(clear.endZ, 10);
});

test('PR6-2. Phase 2 data relays enforce 0.55x -> 1.0x barrier, +25 EN per destroy, and 3.0s global flinch on all clear', () => {
  assert.equal(SECTOR02_DATA_RELAYS.length, 2);
  let relays = createInitialDataRelayStates();
  assert.equal(relays.length, 2);
  assert.equal(getDataRelayBarrierDamageMult(relays), VR_DATA_RELAY_CONSTANTS.BARRIER_DAMAGE_MULT);

  const hud2 = buildDataRelayHudSnapshot(relays, true);
  assert.equal(hud2.active, true);
  assert.equal(hud2.aliveCount, 2);
  assert.equal(hud2.totalCount, 2);
  assert.equal(hud2.barrierActive, true);
  assert.equal(hud2.barrierDamageMult, 0.55);

  // 1基目を破壊 → 残り1基のためバリア継続・EN+25
  const hit1 = applyDamageToDataRelay(relays, SECTOR02_DATA_RELAYS[0].id, 999);
  assert.equal(hit1.hit, true);
  assert.equal(hit1.destroyedNow, true);
  assert.equal(hit1.allDestroyedNow, false);
  assert.equal(hit1.aliveCount, 1);
  assert.equal(hit1.barrierDamageMult, 0.55);
  assert.equal(hit1.energyReward, 25);
  assert.equal(hit1.flinchAllEnemiesSec, 0);
  relays = hit1.nextRelays;

  // 既に破壊済みの1基目への追撃は無効
  const hitDead = applyDamageToDataRelay(relays, SECTOR02_DATA_RELAYS[0].id, 50);
  assert.equal(hitDead.hit, false);
  assert.equal(hitDead.destroyedNow, false);

  // 2基目を破壊 → バリア完全解除 (1.0x)・EN+25・全敵3.0秒ひるみ
  const hit2 = applyDamageToDataRelay(relays, SECTOR02_DATA_RELAYS[1].id, 999);
  assert.equal(hit2.hit, true);
  assert.equal(hit2.destroyedNow, true);
  assert.equal(hit2.allDestroyedNow, true);
  assert.equal(hit2.aliveCount, 0);
  assert.equal(hit2.barrierDamageMult, 1.0);
  assert.equal(hit2.energyReward, 25);
  assert.equal(hit2.flinchAllEnemiesSec, 3.0);

  const hud0 = buildDataRelayHudSnapshot(hit2.nextRelays, true);
  assert.equal(hud0.aliveCount, 0);
  assert.equal(hud0.barrierActive, false);
  assert.equal(hud0.barrierDamageMult, 1.0);
});

test('PR6-3. #2 BLAZE live pace thresholds, record beat check, and 6.0s audience cheer cooldown', () => {
  const paceOk = evaluateBlazePace(100);
  assert.equal(paceOk.status, 'pace_ok');
  assert.equal(paceOk.targetSec, VR_SECTOR02_BLAZE_CONSTANTS.TARGET_TIME_SEC);
  assert.equal(paceOk.remainingSec, 80);

  const paceWarn = evaluateBlazePace(155);
  assert.equal(paceWarn.status, 'warning');
  assert.equal(paceWarn.remainingSec, 25);

  const paceOver = evaluateBlazePace(195);
  assert.equal(paceOver.status, 'target_over');
  assert.equal(paceOver.remainingSec, -15);

  assert.equal(didBeatBlazeRecord(179_900, 'victory'), true);
  assert.equal(didBeatBlazeRecord(180_000, 'victory'), true);
  assert.equal(didBeatBlazeRecord(180_100, 'victory'), false);
  assert.equal(didBeatBlazeRecord(120_000, 'defeat'), false);

  assert.equal(canTriggerAudienceCheer(10.0, -999), true);
  assert.equal(canTriggerAudienceCheer(10.0, 4.1), false);
  assert.equal(canTriggerAudienceCheer(10.0, 4.0), true);
  assert.equal(canTriggerAudienceCheer(15.0, 8.0, 6.0), true);
});

test('PR6-4. RANK D -> RANK C promotion unlocks Z-card slot 3, boosts official rank, updates Aria, and keeps legacy save compat', () => {
  const legacySave = sanitizeZeroFrontierSave({
    diverRank: 'RANK_D',
    bestScore: 4200,
    clearCount: 2,
    atlasClearCount: 1,
    fastestAtlasSec: 88.5,
  });
  assert.equal(legacySave.fastestSector02Sec, undefined);
  assert.equal(legacySave.hasSeenSector02Intro, undefined);
  assert.equal(legacySave.beatBlazeRecord, undefined);

  const legacyProfile = sanitizeZeroFrontierDiverProfile({
    diverRank: 'RANK_D',
    bestScore: 4200,
    clearCount: 2,
    atlasClearCount: 1,
    fastestAtlasSec: 88.5,
  });
  assert.equal(legacyProfile.fastestSector02Sec, null);
  assert.equal(legacyProfile.sector02ClearCount, 0);
  assert.equal(legacyProfile.hasSeenSector02Intro, false);
  assert.equal(legacyProfile.beatBlazeRecord, false);

  const rankD = computeProvisionalOfficialRank('RANK_D', 5000, 3);
  const rankC = computeProvisionalOfficialRank('RANK_C', 6000, 4);
  assert.ok(rankD !== null && rankC !== null && rankC <= rankD);
  assert.equal(getZCardEquipSlotLimit('RANK_D'), 2);
  assert.equal(getZCardEquipSlotLimit('RANK_C'), 3);

  const prog = evaluateDiverRankProgression(legacyProfile, {
    stageId: 'sector02_cyber_takeshiba',
    outcome: 'victory',
    totalScore: 6000,
    reversalCount: 6,
    missionTimeMs: 145_000,
  });
  assert.equal(prog.nextProfile.diverRank, 'RANK_C');
  assert.equal(prog.nextProfile.sector02ClearCount, 1);
  assert.equal(prog.nextProfile.fastestSector02Sec, 145);
  assert.equal(prog.nextProfile.beatBlazeRecord, true);
  assert.equal(prog.progression.promotedToRankC, true);
  assert.equal(prog.progression.unlockedEquipSlotCount, 3);

  const ariaC = buildAriaReceptionDialogue('RANK_C');
  assert.match(ariaC.rankBadgeJa, /RANK C/);
  const board = buildOfficialRankingBoard(prog.nextProfile);
  assert.ok(board.some((row) => row.isPlayer && row.callsign.includes('VETERAN')));
});

test('PR6-5. Chapter 2 rewards grant 700-1200 ZC, +350 first clear, +250 BLAZE bonus, 2-3 drops with slot 0 SR+', () => {
  const rankRanges: Array<[ 'S' | 'A' | 'B' | 'C', number ]> = [
    ['C', 700],
    ['B', 860],
    ['A', 1020],
    ['S', 1200],
  ];
  for (const [rank, expectedBase] of rankRanges) {
    const r = computeVrCombatClearRewards({
      stageId: 'sector02_cyber_takeshiba',
      outcome: 'victory',
      rank,
      isFirstChapter1Clear: false,
      isFirstSector02Clear: false,
      beatBlazeRecord: false,
      seed: 1000 + expectedBase,
      runId: 31,
    });
    assert.equal(r.zcEarned, expectedBase);
    assert.equal(r.totalZcEarned, expectedBase);
    assert.ok(r.droppedCards.length >= 2 && r.droppedCards.length <= 3);
    assert.ok(
      r.droppedCards[0].rarity === 'SR' ||
        r.droppedCards[0].rarity === 'SSR' ||
        r.droppedCards[0].rarity === 'LEGEND',
      `slot 0 must be SR+ for rank ${rank}, got ${r.droppedCards[0].rarity}`,
    );
  }

  const firstAndBlaze = computeVrCombatClearRewards({
    stageId: 'sector02_cyber_takeshiba',
    outcome: 'victory',
    rank: 'S',
    isFirstChapter1Clear: false,
    isFirstSector02Clear: true,
    beatBlazeRecord: true,
    seed: 99991,
    runId: 44,
  });
  assert.equal(firstAndBlaze.firstClearBonusZc, 350);
  assert.equal(firstAndBlaze.blazeBonusZc, 250);
  assert.equal(firstAndBlaze.totalZcEarned, 1800);
});

test('PR6-6. Sector-02 comms first vs repeat + interrupts and OVERCLOCK boss profile tempoScale', () => {
  const firstScript = selectSector02DiveCommsScript(false);
  const repeatScript = selectSector02DiveCommsScript(true);
  assert.ok(firstScript.totalDurationSec >= 5.5 && firstScript.totalDurationSec <= 7.5);
  assert.ok(repeatScript.totalDurationSec >= 2.0 && repeatScript.totalDurationSec <= 3.2);
  assert.ok(firstScript.lines.some((l) => l.speaker === 'blaze'));
  assert.ok(repeatScript.lines.some((l) => l.speaker === 'blaze'));

  const comms = new VrDiveCommsController();
  const snapStart = comms.startSector02(false);
  assert.ok(snapStart !== null);
  comms.skip();
  const snapInt = comms.triggerInterruptLine(
    SECTOR02_BLAZE_INTERRUPT_LINES.relayAllDestroyed,
  );
  assert.ok(snapInt !== null && snapInt.speaker === 'blaze');
  const snapP3 = comms.triggerInterruptLine(
    SECTOR02_BLAZE_INTERRUPT_LINES.phase3Overclock,
  );
  assert.ok(snapP3 !== null && snapP3.speaker === 'blaze');

  assert.equal(VR_BOSS_PROFILES.atlas_01_standard.tempoScale, 1.0);
  assert.equal(VR_BOSS_PROFILES.atlas_01_standard.hasOverclockRing, false);
  assert.equal(VR_BOSS_PROFILES.atlas_01_overclock.tempoScale, 1.15);
  assert.equal(VR_BOSS_PROFILES.atlas_01_overclock.hasOverclockRing, true);

  const stdSel = selectNextBossAtlasAttack({
    phase: 1,
    distanceToPlayerM: 10,
    lastAttack: null,
    attackIndex: 0,
    tempoScale: 1.0,
  });
  const ocSel = selectNextBossAtlasAttack({
    phase: 1,
    distanceToPlayerM: 10,
    lastAttack: null,
    attackIndex: 0,
    tempoScale: 1.15,
  });
  assert.ok(ocSel.telegraphChargeSec < stdSel.telegraphChargeSec);
  assert.ok(ocSel.cooldownAfterSec < stdSel.cooldownAfterSec);
});

// =============================================================================
// PR #7 (UPGRADE-ZF5-STORY-THEATER-AND-DIVE):
// ストーリーシアター定義 / 初回視聴・再視聴判定 / フルダイブ(2.0s)・再戦(0.6s) /
// カッチョ実戦6シーン優先度＆8.0秒クールダウン＆開幕1.5秒確定発火
// =============================================================================

test('PR7-1. Story theater catalog defines 3 missions x 3 panels + 3 objectives + alias & BASE_URL image builder', () => {
  assert.equal(Object.keys(VR_STORY_THEATER_CATALOG).length, 3);
  assert.equal(normalizeStoryMissionId('chapter1_sim'), 'chapter1_lab');
  assert.equal(normalizeStoryMissionId('chapter1_lab'), 'chapter1_lab');
  assert.equal(normalizeStoryMissionId('chapter1_boss_atlas'), 'chapter1_boss_atlas');
  assert.equal(normalizeStoryMissionId('sector02_cyber_takeshiba'), 'sector02_cyber_takeshiba');
  assert.equal(normalizeStoryMissionId('practice_abstract'), null);
  assert.equal(normalizeStoryMissionId('unknown'), null);

  const m1 = getVrStoryMissionDef('chapter1_sim');
  const m2 = getVrStoryMissionDef('chapter1_boss_atlas');
  const m3 = getVrStoryMissionDef('sector02_cyber_takeshiba');
  assert.ok(m1 !== null && m2 !== null && m3 !== null);
  assert.equal(m1.stageId, 'chapter1_lab');
  assert.equal(m1.panels.length, 3);
  assert.equal(m2.panels.length, 3);
  assert.equal(m3.panels.length, 3);
  assert.equal(m1.briefObjectivesJa.length, 3);
  assert.equal(m2.briefObjectivesJa.length, 3);
  assert.equal(m3.briefObjectivesJa.length, 3);
  assert.equal(m1.panels[0].imageBasename, 'story_s1_01');
  assert.equal(m1.panels[2].speaker, 'kaccho');
  assert.equal(m2.panels[0].imageBasename, 'story_s2_01');
  assert.equal(m3.panels[1].speaker, 'blaze');
  assert.equal(m3.panels[2].imageBasename, 'story_s3_03');

  assert.equal(
    buildVrStoryImageUrl('/my-3d-game/', 'story_s1_01', 'jpg'),
    '/my-3d-game/assets/vr/story/story_s1_01.jpg',
  );
  assert.equal(
    buildVrStoryImageUrl('/my-3d-game', 'story_s2_03', 'png'),
    '/my-3d-game/assets/vr/story/story_s2_03.png',
  );
  assert.equal(
    buildVrStoryImageUrl('', 'story_s3_02.jpg', 'png'),
    './assets/vr/story/story_s3_02.png',
  );
});

test('PR7-2. Story theater auto-play on first launch, auto-skip on repeat/rematch, force replay, and dedup recording', () => {
  assert.equal(
    shouldAutoPlayStoryTheater({
      stageId: 'chapter1_lab',
      seenStoryMissionIds: [],
      isRematch: false,
    }),
    true,
  );
  assert.equal(
    shouldAutoPlayStoryTheater({
      stageId: 'chapter1_lab',
      seenStoryMissionIds: ['chapter1_sim'],
      isRematch: false,
    }),
    false,
  );
  assert.equal(
    shouldAutoPlayStoryTheater({
      stageId: 'chapter1_lab',
      seenStoryMissionIds: [],
      isRematch: true,
    }),
    false,
  );
  assert.equal(
    shouldAutoPlayStoryTheater({
      stageId: 'chapter1_boss_atlas',
      seenStoryMissionIds: ['chapter1_boss_atlas'],
      isRematch: false,
      forceReplay: true,
    }),
    true,
  );
  assert.equal(
    shouldAutoPlayStoryTheater({
      stageId: 'practice_abstract',
      seenStoryMissionIds: [],
      isRematch: false,
    }),
    false,
  );

  const recorded = recordSeenStoryMissionId(
    ['chapter1_sim', 'invalid_id'],
    'chapter1_lab',
  );
  assert.deepEqual(recorded, ['chapter1_lab']);
  const recorded2 = recordSeenStoryMissionId(recorded, 'chapter1_boss_atlas');
  assert.deepEqual(recorded2, ['chapter1_lab', 'chapter1_boss_atlas']);
});

test('PR7-3. Dive transition full (2.0s) and rematch short (0.6s) phase, SYNC, flash, low-stimulus, and FOV composition', () => {
  assert.equal(VR_DIVE_TRANSITION_CONSTANTS.FULL_DURATION_SEC, 2.0);
  assert.equal(VR_DIVE_TRANSITION_CONSTANTS.REMATCH_DURATION_SEC, 0.6);
  assert.equal(getVrDiveSectorCode('chapter1_lab'), 'SECTOR-01');
  assert.equal(getVrDiveSectorCode('chapter1_boss_atlas'), 'SECTOR-01 DEEP');
  assert.equal(getVrDiveSectorCode('sector02_cyber_takeshiba'), 'SECTOR-02');

  const start = computeVrDiveTransitionState({
    elapsedSec: 0,
    isShortRematch: false,
    stageId: 'chapter1_lab',
  });
  assert.equal(start.active, true);
  assert.equal(start.phase, 'tunnel');
  assert.equal(start.syncPercent, 0);
  assert.equal(start.flashAlpha01, 0);
  assert.equal(start.fovOffsetDeg, 0);

  const midTunnel = computeVrDiveTransitionState({
    elapsedSec: 1.0,
    isShortRematch: false,
    stageId: 'chapter1_lab',
  });
  assert.equal(midTunnel.phase, 'tunnel');
  assert.ok(midTunnel.syncPercent >= 60 && midTunnel.syncPercent <= 75);
  assert.ok(midTunnel.fovOffsetDeg > 5.0 && midTunnel.fovOffsetDeg < 12.0);

  const flashStart = computeVrDiveTransitionState({
    elapsedSec: 1.45,
    isShortRematch: false,
    stageId: 'chapter1_lab',
  });
  assert.equal(flashStart.phase, 'flash');
  assert.equal(flashStart.syncPercent, 100);
  assert.ok(Math.abs(flashStart.flashAlpha01 - 1.0) < 1e-6);
  assert.ok(Math.abs(flashStart.fovOffsetDeg - 12.0) < 1e-6);

  const flashLow = computeVrDiveTransitionState({
    elapsedSec: 1.45,
    isShortRematch: false,
    lowStimulus: true,
    stageId: 'chapter1_lab',
  });
  assert.ok(Math.abs(flashLow.fovOffsetDeg - 5.0) < 1e-6);

  const fullDone = computeVrDiveTransitionState({
    elapsedSec: 2.0,
    isShortRematch: false,
    stageId: 'chapter1_lab',
  });
  assert.equal(fullDone.active, false);
  assert.equal(fullDone.phase, 'inactive');
  assert.equal(fullDone.fovOffsetDeg, 0);

  const rematchTunnel = computeVrDiveTransitionState({
    elapsedSec: 0.1,
    isShortRematch: true,
    stageId: 'sector02_cyber_takeshiba',
  });
  assert.equal(rematchTunnel.active, true);
  assert.equal(rematchTunnel.phase, 'tunnel');
  const rematchFlash = computeVrDiveTransitionState({
    elapsedSec: 0.25,
    isShortRematch: true,
    stageId: 'sector02_cyber_takeshiba',
  });
  assert.equal(rematchFlash.phase, 'flash');
  assert.equal(rematchFlash.syncPercent, 100);
  const rematchDone = computeVrDiveTransitionState({
    elapsedSec: 0.6,
    isShortRematch: true,
    stageId: 'sector02_cyber_takeshiba',
  });
  assert.equal(rematchDone.active, false);

  // FOV 合成: 2引数時は従来 9.5° 上限維持、3引数時はダイブ +12° を安全合成
  assert.equal(combineVrCombatFovOffsetDeg(7.5, 4.5), 8.625);
  assert.equal(combineVrCombatFovOffsetDeg(0, 0, 12.0), 12.0);
  assert.equal(combineVrCombatFovOffsetDeg(7.5, 4.5, 15.0), 12.0);
});

test('PR7-4. Kaccho 6-scene advice controller enforces 1.5s opening call, 8.0s cooldown, P1 preemption, and vitals hysteresis', () => {
  assert.equal(VR_KACCHO_ADVICE_CONSTANTS.MIN_COOLDOWN_SEC, 8.0);
  assert.equal(VR_KACCHO_ADVICE_CONSTANTS.OPENING_CALL_DELAY_SEC, 1.5);
  assert.equal(VR_KACCHO_ADVICE_CONSTANTS.SHIELD_PINCH_RATIO, 0.4);
  assert.equal(buildKacchoOpeningCallText('chapter1_lab'), 'ドローンは連射で落とせ！');
  assert.equal(buildKacchoOpeningCallText('chapter1_boss_atlas'), 'ATLAS-01 の装甲を砕くぞ！');
  assert.equal(buildKacchoOpeningCallText('sector02_cyber_takeshiba'), '柱を使って狙撃を切れ！');

  const ctrl = new VrKacchoAdviceController();

  // 開幕 1.5s 前は reversal_chance で開幕コールを潰さない
  assert.equal(ctrl.tryEmitReversalChance(0.8, 'heavy').emitted, false);
  assert.equal(ctrl.step(1.4, 'chapter1_lab', true).emitted, false);

  // Scene 1: 開幕 1.5s で確定発火
  const openRes = ctrl.step(1.5, 'chapter1_lab', true);
  assert.equal(openRes.emitted, true);
  assert.equal(openRes.active?.entry.sceneId, 'opening_call');
  assert.equal(openRes.active?.entry.textJa, 'ドローンは連射で落とせ！');

  // 8.0s クールダウン中は通常 P2（reversal_chance / energy_full / pace_climax）を抑止
  assert.equal(ctrl.tryEmitReversalChance(3.0, 'heavy').emitted, false);
  assert.equal(ctrl.syncVitals(5.0, 100, 100, 100, 100).emitted, false);
  assert.equal(ctrl.tryEmitPaceClimax(6.0).emitted, false);

  // Scene 5 (P1 高優先度): クールダウン中でも割り込み可能
  const bigRes = ctrl.tryEmitBigChance(6.0, 'atlas_break');
  assert.equal(bigRes.emitted, true);
  assert.equal(bigRes.active?.entry.sceneId, 'big_chance');
  assert.equal(bigRes.active?.entry.textJa, '装甲破壊！5秒間フル火力だ！');

  // 8.0s 経過後 (6.0 + 8.0 = 14.0s): Scene 3 (エネルギー満タン) が1回のみ発火
  assert.equal(ctrl.syncVitals(13.9, 100, 100, 100, 100).emitted, false);
  const fullRes = ctrl.syncVitals(14.0, 100, 100, 100, 100);
  assert.equal(fullRes.emitted, true);
  assert.equal(fullRes.active?.entry.sceneId, 'energy_full');
  // 満タン中は再発火しない
  assert.equal(ctrl.syncVitals(25.0, 100, 100, 100, 100).emitted, false);

  // Scene 4: シールド 40% 以下で P1 ピンチ警告割り込み、回復 >40% まで再発火なし
  const pinchRes = ctrl.syncVitals(26.0, 40, 100, 50, 100);
  assert.equal(pinchRes.emitted, true);
  assert.equal(pinchRes.active?.entry.sceneId, 'shield_pinch');
  assert.equal(ctrl.syncVitals(40.0, 35, 100, 50, 100).emitted, false);
  // 回復して >40% に戻れば再アーム
  assert.equal(ctrl.syncVitals(41.0, 60, 100, 50, 100).emitted, false);
  assert.equal(ctrl.syncVitals(42.0, 30, 100, 50, 100).emitted, true);

  // Scene 2: 狙撃反転好機 & Scene 6: 終盤激励
  ctrl.reset();
  assert.equal(ctrl.step(1.5, 'sector02_cyber_takeshiba', true).emitted, true);
  const sniperRes = ctrl.tryEmitReversalChance(10.0, 'sniper');
  assert.equal(sniperRes.emitted, true);
  assert.equal(sniperRes.active?.entry.textJa, '狙撃だ！柱に隠れるか反転！');
  const paceRes = ctrl.tryEmitPaceClimax(19.0);
  assert.equal(paceRes.emitted, true);
  assert.equal(paceRes.active?.entry.sceneId, 'pace_climax');
  // pace_climax は 1ラン1回のみ
  assert.equal(ctrl.tryEmitPaceClimax(30.0).emitted, false);
});

// =============================================================================
// PR #8 (UPGRADE-ZF6-HUD-IMPACT-AND-RANKING)
// =============================================================================

test('PR8-1. Global diver population exceeds 10M and grows monotonically with rank, clears, dives, and score', () => {
  const baseProfile = createDefaultZeroFrontierDiverProfile();
  const popUnranked = computeGlobalDiverPopulation(baseProfile, 0);
  assert.ok(popUnranked.totalDivers >= 12_400_000);
  assert.ok(popUnranked.dailyNewDivers > 0);
  assert.ok(popUnranked.formattedHeaderJa.includes('WORLD DIVERS:'));
  assert.ok(popUnranked.formattedHeaderJa.includes('TODAY'));

  const rankEProfile = {
    ...baseProfile,
    diverRank: 'RANK_E' as VrDiverRank,
    clearCount: 1,
    bestScore: 5000,
  };
  const popE = computeGlobalDiverPopulation(rankEProfile, 3);
  assert.ok(popE.totalDivers > popUnranked.totalDivers);
  assert.ok(popE.totalDivers >= 14_850_000);

  const rankDProfile = {
    ...rankEProfile,
    diverRank: 'RANK_D' as VrDiverRank,
    clearCount: 3,
    bestScore: 10000,
    atlasClearCount: 1,
  };
  const popD = computeGlobalDiverPopulation(rankDProfile, 8);
  assert.ok(popD.totalDivers > popE.totalDivers);
  assert.ok(popD.totalDivers >= 18_640_000);

  const rankCProfile = {
    ...rankDProfile,
    diverRank: 'RANK_C' as VrDiverRank,
    clearCount: 6,
    bestScore: 22000,
    sector02ClearCount: 2,
  };
  const popC = computeGlobalDiverPopulation(rankCProfile, 15);
  assert.ok(popC.totalDivers > popD.totalDivers);
  assert.ok(popC.totalDivers >= 23_480_000);
});

test('PR8-2. Realistic world rank bands, top%, next milestone, and legacy save compatibility', () => {
  const unrankedStats = computeWorldRankStats(
    createDefaultZeroFrontierDiverProfile(),
    0,
  );
  assert.equal(unrankedStats.worldRank, null);
  assert.equal(unrankedStats.topPercentLabelJa, '圏外');
  assert.equal(unrankedStats.inTop100, false);

  const rE = computeProvisionalOfficialRank('RANK_E', 4500, 1);
  assert.ok(rE !== null && rE >= 2_500_000 && rE <= 9_800_000);

  const rD = computeProvisionalOfficialRank('RANK_D', 7500, 2);
  assert.ok(rD !== null && rD >= 250_000 && rD <= 1_800_000);

  const rC = computeProvisionalOfficialRank('RANK_C', 14000, 4);
  assert.ok(rC !== null && rC >= 12_000 && rC <= 180_000);

  const statsC = computeWorldRankStats(
    {
      ...createDefaultZeroFrontierDiverProfile(),
      diverRank: 'RANK_C',
      bestScore: 14000,
      clearCount: 4,
      sector02ClearCount: 1,
    },
    10,
  );
  assert.ok(statsC.worldRank !== null && statsC.worldRank >= 12_000 && statsC.worldRank <= 180_000);
  assert.ok(statsC.topPercentLabelJa.includes('上位'));
  assert.ok(statsC.nextMilestoneLabelJa.length > 0);
  assert.equal(statsC.inTop100, false);

  // 旧セーブ（lastWorldRank 未保持）互換サニタイズ
  const legacySanitized = sanitizeZeroFrontierDiverProfile({
    diverRank: 'RANK_E',
    bestScore: 5200,
    clearCount: 1,
    totalReversals: 5,
    hasSeenSector01Intro: true,
  });
  assert.equal(legacySanitized.lastWorldRank, null);
});

test('PR8-3. Rank progression overtake count and 4 legendary rankers dossier catalog', () => {
  const rankE = {
    ...createDefaultZeroFrontierDiverProfile(),
    diverRank: 'RANK_E' as VrDiverRank,
    bestScore: 4200,
    clearCount: 1,
    totalReversals: 4,
    lastWorldRank: null,
  };
  const jumpRes = evaluateDiverRankProgression(
    rankE,
    {
      stageId: 'chapter1_boss_atlas',
      outcome: 'victory',
      totalScore: 8400,
      reversalCount: 9,
      missionTimeMs: 72_000,
    },
    5,
  );
  assert.ok(jumpRes.progression.overtakenDiversCount !== undefined);
  assert.ok(jumpRes.progression.overtakenDiversCount > 500_000);
  assert.equal(
    jumpRes.nextProfile.lastWorldRank,
    jumpRes.progression.newProvisionalRank,
  );
  assert.ok(jumpRes.progression.totalGlobalDivers !== undefined && jumpRes.progression.totalGlobalDivers > 10_000_000);

  // 伝説ランカー図鑑 4 名検証（賞金・スポンサー・エピソード完備）
  assert.equal(VR_LEGENDARY_RANKERS.length, 4);
  const zero = VR_LEGENDARY_RANKERS[0];
  const blaze = VR_LEGENDARY_RANKERS[1];
  const aegis = VR_LEGENDARY_RANKERS[2];
  const gatekeeper = VR_LEGENDARY_RANKERS[3];
  assert.equal(zero.callsign, 'ZERO');
  assert.equal(zero.prizeYenBillions, 420);
  assert.ok(zero.sponsors.includes('HYPERION DYNAMICS'));
  assert.ok(zero.legendEpisodeJa.length > 20);
  assert.equal(blaze.callsign, 'BLAZE');
  assert.equal(blaze.prizeYenBillions, 265);
  assert.ok(blaze.sponsors.includes('AERO-FLUX'));
  assert.equal(aegis.callsign, 'AEGIS');
  assert.equal(aegis.prizeYenBillions, 188);
  assert.ok(aegis.sponsors.includes('KUROGANE HEAVY IND.'));
  assert.equal(gatekeeper.rank, 100);
  assert.equal(gatekeeper.callsign, 'GATEKEEPER');
  assert.equal(gatekeeper.isGatekeeper, true);
  assert.ok(gatekeeper.prizeLabelJa.includes('12'));
});

test('PR8-4. Damage vignette (0.34s), suit hit flash (0.24s), 35% low-shield danger, 2.6s SE pulse, and safe knockback clamp', () => {
  const fresh = evaluatePlayerDamageFeedbackState({
    hitVignetteElapsedSec: 0,
    suitHitElapsedSec: 0,
    shield: 35,
    maxShield: 100,
    isCombatPlaying: true,
    lowStimulus: false,
  });
  assert.equal(fresh.hitVignetteAlpha01, 1);
  assert.equal(fresh.suitHitFlash01, 1);
  assert.equal(fresh.isLowShieldDanger, true);

  const lowStim = evaluatePlayerDamageFeedbackState({
    hitVignetteElapsedSec: 0,
    suitHitElapsedSec: 0,
    shield: 36,
    maxShield: 100,
    isCombatPlaying: true,
    lowStimulus: true,
  });
  assert.equal(lowStim.hitVignetteAlpha01, 0.45);
  assert.equal(lowStim.isLowShieldDanger, false);

  const expired = evaluatePlayerDamageFeedbackState({
    hitVignetteElapsedSec: VR_DAMAGE_FEEDBACK_CONSTANTS.VIGNETTE_DURATION_SEC,
    suitHitElapsedSec: VR_DAMAGE_FEEDBACK_CONSTANTS.SUIT_FLASH_DURATION_SEC,
    shield: 20,
    maxShield: 100,
    isCombatPlaying: false,
  });
  assert.equal(expired.hitVignetteAlpha01, 0);
  assert.equal(expired.suitHitFlash01, 0);
  assert.equal(expired.isLowShieldDanger, false);

  // 2.6s 危機パルス判定
  const p1 = shouldEmitLowShieldPulse({
    isLowShieldDanger: true,
    isPaused: false,
    isCombatPlaying: true,
    timerSec: 1.5,
    dtSec: 0.8,
  });
  assert.equal(p1.emit, false);
  const p2 = shouldEmitLowShieldPulse({
    isLowShieldDanger: true,
    isPaused: false,
    isCombatPlaying: true,
    timerSec: p1.nextTimerSec,
    dtSec: 0.35,
  });
  assert.equal(p2.emit, true);
  const paused = shouldEmitLowShieldPulse({
    isLowShieldDanger: true,
    isPaused: true,
    isCombatPlaying: true,
    timerSec: 2.5,
    dtSec: 0.5,
  });
  assert.equal(paused.emit, false);
  assert.equal(paused.nextTimerSec, 0);

  // ノックバック：攻撃元反対方向へ押し出し＋アリーナ外クランプ
  const sector02Arena = getStageArenaDefinition('sector02_cyber_takeshiba');
  const kb = computePlayerHitKnockback({
    playerX: 0,
    playerZ: 0,
    sourceX: 0,
    sourceZ: -5,
    damage: 18,
    arenaDef: sector02Arena,
  });
  assert.ok(kb.targetZ > 0);
  assert.equal(kb.pushDistM, VR_DAMAGE_FEEDBACK_CONSTANTS.PLAYER_KNOCKBACK_HEAVY_M);
  const kbEdge = computePlayerHitKnockback({
    playerX: 37.8,
    playerZ: 0,
    sourceX: 30,
    sourceZ: 0,
    damage: 20,
    arenaDef: sector02Arena,
  });
  assert.ok(kbEdge.targetX <= sector02Arena.maxX - VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M + 1e-4);
});

test('PR8-5. VS Card 1.6s catalog, skip/rematch/tutorial rules, and concise BLAZE reaction lines', () => {
  const s2 = getVrVsCardSpec('sector02_cyber_takeshiba');
  const boss = getVrVsCardSpec('chapter1_boss_atlas');
  const s1 = getVrVsCardSpec('chapter1_lab');
  assert.ok(s2 !== null && s2.headerTag.includes('#2 BLAZE') && s2.subtitleJa.includes('265'));
  assert.ok(boss !== null && boss.headerTag.includes('ATLAS-01'));
  assert.ok(s1 !== null && s1.headerTag.includes('SECTOR-01'));

  assert.equal(shouldShowVrVsCard({ stageId: 'sector02_cyber_takeshiba', isRematch: false, runTutorial: false }), true);
  assert.equal(shouldShowVrVsCard({ stageId: 'sector02_cyber_takeshiba', isRematch: true, runTutorial: false }), false);
  assert.equal(shouldShowVrVsCard({ stageId: 'chapter1_lab', isRematch: false, runTutorial: true }), false);

  const mid = evaluateVrVsCardState({ stageId: 'sector02_cyber_takeshiba', elapsedSec: 0.8 });
  assert.ok(mid !== null && mid.active === true);
  assert.ok(Math.abs(mid.progress01 - 0.5) < 1e-6);
  const done = evaluateVrVsCardState({
    stageId: 'sector02_cyber_takeshiba',
    elapsedSec: VR_VS_CARD_CONSTANTS.DURATION_SEC,
  });
  assert.equal(done, null);

  // 戦闘中ライバル割り込みは短文（14文字以内）
  assert.ok(SECTOR02_BLAZE_INTERRUPT_LINES.relayAllDestroyed.textJa.length <= 14);
  assert.ok(SECTOR02_BLAZE_INTERRUPT_LINES.phase3Overclock.textJa.length <= 14);
});

test('PR8-6. Plasma Blade 4-stage sequence, Atlas Buster charge/beam, headlines, hit popups, and gleam SE preload', () => {
  const dash = evaluatePlasmaBladeSequence(0.08, 0.04);
  assert.equal(dash.phase, 'dash');
  assert.ok(dash.afterimageIndex >= 0 && dash.afterimageIndex < VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_AFTERIMAGE_COUNT);
  assert.equal(dash.shouldTriggerSlash, false);

  const slash = evaluatePlasmaBladeSequence(
    VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_DASH_DURATION_SEC,
    0.14,
  );
  assert.equal(slash.phase, 'slash_hitstop');
  assert.equal(slash.shouldTriggerSlash, true);
  assert.equal(slash.shouldTriggerDetonate, false);

  const detonateAt =
    VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_DASH_DURATION_SEC +
    VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_DETONATE_DELAY_SEC;
  const detonate = evaluatePlasmaBladeSequence(detonateAt, detonateAt - 0.02);
  assert.equal(detonate.phase, 'delayed_detonate');
  assert.equal(detonate.shouldTriggerDetonate, true);

  const finished = evaluatePlasmaBladeSequence(detonateAt + 0.2, detonateAt + 0.1);
  assert.equal(finished.phase, 'done');
  assert.equal(finished.isFinished, true);

  // Atlas Buster: 0.14s チャージ -> 0.65s ビーム (4 ticks)
  const charge = evaluateAtlasBusterSequence(0.07, 0.03);
  assert.equal(charge.phase, 'charge');
  assert.equal(charge.shouldFireBeam, false);
  const fire = evaluateAtlasBusterSequence(
    VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_CHARGE_DURATION_SEC,
    0.12,
  );
  assert.equal(fire.phase, 'beam');
  assert.equal(fire.shouldFireBeam, true);
  assert.equal(fire.activeTickIndex, 0);
  const beamEnd = evaluateAtlasBusterSequence(
    VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_CHARGE_DURATION_SEC +
      VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_BEAM_DURATION_SEC,
    0.75,
  );
  assert.equal(beamEnd.isFinished, true);

  assert.equal(formatSpecialCutinHeadline('plasma_blade'), '⚡ PLASMA BLADE // FLASH SLASH');
  assert.equal(formatSpecialHitPopupLabel('plasma_blade', 5), '⚡ FLASH SLASH ×5 HIT!!');
  assert.equal(formatSpecialHitPopupLabel('zero_nova', 7), '⚡ ZERO NOVA ×7 HIT!!');

  const bladeSfx = getRequiredSfxKeysForEquippedCards(['plasma_blade_kai']);
  assert.ok(bladeSfx.includes('vr_card_gleam_3'));
});

// =============================================================================
// PR #9 (UPGRADE-ZF7-DESTRUCTIBLE-CYBER-CITY):
// 破壊可能建造物8基・外壁パネル6枚・ダメージ＆報酬・カメラ壁めり込み回避
// =============================================================================

test('PR9-1. Sector-02 8 destructible props + 6 facade panels layout is non-overlapping and building heights vary in [8.5, 15.5]', () => {
  assert.equal(SECTOR02_DESTRUCTIBLE_PROPS.length, 8);
  assert.equal(SECTOR02_FACADE_PANELS.length, 6);
  assert.equal(SECTOR02_ALL_DESTRUCTIBLES.length, 14);

  // 主ビル 6 棟の高さは 8.5m〜15.5m かつ複数バリエーションあり
  const heightSet = new Set<number>();
  for (const m of SECTOR02_COVER_MONOLITHS) {
    assert.ok(
      m.heightY >= 8.5 && m.heightY <= 15.5,
      `building ${m.id} height ${m.heightY} out of [8.5, 15.5]`,
    );
    heightSet.add(m.heightY);
  }
  assert.ok(heightSet.size >= 4, 'expected varied building heights');

  // 破壊物 8 基はアリーナ内側・主ビル 6 棟・ブーストパッド 4 基・データリレー 2 基・スポーン (0, 22)・互いと非重複
  const s02Def = getStageArenaDefinition('sector02_cyber_takeshiba');
  const spawnX = s02Def.spawnPose.x;
  const spawnZ = s02Def.spawnPose.z;

  for (let i = 0; i < SECTOR02_DESTRUCTIBLE_PROPS.length; i += 1) {
    const p = SECTOR02_DESTRUCTIBLE_PROPS[i];
    assert.ok(
      p.x - p.collisionRadiusM >= s02Def.minX + 1.0 &&
        p.x + p.collisionRadiusM <= s02Def.maxX - 1.0,
      `prop ${p.id} X out of arena`,
    );
    assert.ok(
      p.z - p.collisionRadiusM >= s02Def.minZ + 1.0 &&
        p.z + p.collisionRadiusM <= s02Def.maxZ - 1.0,
      `prop ${p.id} Z out of arena`,
    );
    assert.ok(
      Math.hypot(p.x - spawnX, p.z - spawnZ) >= p.collisionRadiusM + 4.0,
      `prop ${p.id} too close to spawn`,
    );
    for (const m of SECTOR02_COVER_MONOLITHS) {
      const dx = Math.max(0, Math.abs(p.x - m.x) - m.widthX * 0.5);
      const dz = Math.max(0, Math.abs(p.z - m.z) - m.depthZ * 0.5);
      assert.ok(
        Math.hypot(dx, dz) >= p.collisionRadiusM + 1.2,
        `prop ${p.id} overlaps building ${m.id}`,
      );
    }
    for (const pad of SECTOR02_BOOST_PADS) {
      assert.ok(
        Math.hypot(p.x - pad.x, p.z - pad.z) >=
          p.collisionRadiusM + pad.triggerRadiusM + 1.0,
        `prop ${p.id} overlaps boost pad ${pad.id}`,
      );
    }
    for (const relay of SECTOR02_DATA_RELAYS) {
      assert.ok(
        Math.hypot(p.x - relay.x, p.z - relay.z) >=
          p.collisionRadiusM + relay.hitRadiusM + 1.0,
        `prop ${p.id} overlaps data relay ${relay.id}`,
      );
    }
    for (let j = i + 1; j < SECTOR02_DESTRUCTIBLE_PROPS.length; j += 1) {
      const q = SECTOR02_DESTRUCTIBLE_PROPS[j];
      assert.ok(
        Math.hypot(p.x - q.x, p.z - q.z) >=
          p.collisionRadiusM + q.collisionRadiusM + 1.5,
        `prop ${p.id} overlaps prop ${q.id}`,
      );
    }
  }

  // 外壁パネル 6 枚は各主ビルの南側 (+Z) に 1 枚ずつ装着
  const hostIds = new Set(SECTOR02_FACADE_PANELS.map((p) => p.hostMonolithId));
  assert.equal(hostIds.size, 6);
  for (const panel of SECTOR02_FACADE_PANELS) {
    assert.equal(panel.scoreReward, VR_DESTRUCTIBLE_CONSTANTS.FACADE_PANEL_SCORE_REWARD);
    assert.equal(panel.energyReward, VR_DESTRUCTIBLE_CONSTANTS.DESTROY_ENERGY_GAIN);
    assert.equal(panel.collisionRadiusM, 0);
  }

  // 新規崩落効果音 4 種はすべて preload: false オンデマンド（通常プリロード 23 件不変）
  assert.equal(VR_PRELOAD_SFX_KEYS.length, 23);
  const collapseKeys = [
    'vr_structure_collapse_lg_1',
    'vr_structure_collapse_lg_2',
    'vr_structure_collapse_sm_1',
    'vr_structure_collapse_sm_2',
  ] as const;
  for (const k of collapseKeys) {
    assert.equal(VR_PRELOAD_SFX_KEYS.includes(k), false);
    assert.ok(VR_SECTOR02_ONDEMAND_SFX_KEYS.includes(k));
    assert.ok(VR_REAL_SFX_CATALOG[k].filename.endsWith('.mp3'));
  }
});

test('PR9-2. Destructible damage, double-break guard, score/energy(+6) rewards, facade panel break, and full reset restore', () => {
  let states = createInitialSector02DestructibleStates();
  assert.equal(states.length, 14);
  assert.ok(states.every((s) => !s.destroyed && s.hp === s.maxHp));

  const kioskId = SECTOR02_DESTRUCTIBLE_PROPS[0].id; // maxHp 50
  // 1発目（非致死）：ヒットフラッシュ点灯・報酬 0
  const hit1 = applyDamageToDestructible(states, kioskId, 20);
  assert.equal(hit1.hit, true);
  assert.equal(hit1.destroyedNow, false);
  assert.equal(hit1.scoreReward, 0);
  assert.equal(hit1.energyReward, 0);
  assert.equal(hit1.target?.hp, 30);
  assert.ok((hit1.target?.hitFlashTimerSec ?? 0) > 0);
  states = hit1.nextStates;

  // 2発目（致死）：破壊・スコア +250・エネルギー +6
  const hit2 = applyDamageToDestructible(states, kioskId, 40);
  assert.equal(hit2.hit, true);
  assert.equal(hit2.destroyedNow, true);
  assert.equal(hit2.target?.hp, 0);
  assert.equal(hit2.target?.destroyed, true);
  assert.equal(hit2.scoreReward, 250);
  assert.equal(hit2.energyReward, 6);
  states = hit2.nextStates;

  // 二重破壊防止：破壊済み ID への再ダメージは無視
  const hitAgain = applyDamageToDestructible(states, kioskId, 999);
  assert.equal(hitAgain.hit, false);
  assert.equal(hitAgain.destroyedNow, false);
  assert.equal(hitAgain.scoreReward, 0);
  assert.equal(hitAgain.energyReward, 0);

  // 範囲ダメージ（ZERO NOVA 想定）で外壁パネル破壊（+150 / +6 EN）
  const panel0 = SECTOR02_FACADE_PANELS[0];
  const areaRes = applyAreaDamageToDestructibles(states, panel0.x, panel0.z, 2.0, 100);
  assert.ok(areaRes.destroyedTargets.some((t) => t.id === panel0.id));
  assert.ok(areaRes.totalScoreReward >= 150);
  assert.ok(areaRes.totalEnergyReward >= 6);
  states = areaRes.nextStates;

  // 直線ビームダメージ（Atlas Buster 想定）
  const kioskSE = SECTOR02_DESTRUCTIBLE_PROPS[1];
  const lineRes = applyLineDamageToDestructibles(
    states,
    kioskSE.x,
    kioskSE.z + 10,
    0,
    -1,
    20,
    1.5,
    120,
  );
  assert.ok(lineRes.destroyedTargets.some((t) => t.id === kioskSE.id));

  // VrCombatLogicEngine へのスコア＆エネルギー報酬統合 & リセット検証
  const engine = new VrCombatLogicEngine();
  assert.equal(
    engine.startRun({ runId: 901, stageId: 'sector02_cyber_takeshiba', accessMode: 'action' }),
    true,
  );
  const reward1 = engine.grantDestructionReward(250, 6);
  assert.equal(reward1.scoreAdded, 250);
  assert.equal(reward1.energyGained, 6);
  assert.equal(engine.getState().energy, 6);
  const reward2 = engine.grantDestructionReward(150, 6);
  assert.equal(reward2.totalDestructionBonusScore, 400);
  assert.equal(engine.getState().energy, 12);

  const scoreBase = computeVrCombatScoreAndRank({
    stageId: 'sector02_cyber_takeshiba',
    outcome: 'victory',
    missionTimeMs: 60_000,
    defeatedCount: 5,
    reversalCount: 2,
    maxComboMultiplier: 1.2,
    zeroNovaUsedCount: 1,
    damageTaken: 0,
  });
  const scoreWithDest = computeVrCombatScoreAndRank({
    stageId: 'sector02_cyber_takeshiba',
    outcome: 'victory',
    missionTimeMs: 60_000,
    defeatedCount: 5,
    reversalCount: 2,
    maxComboMultiplier: 1.2,
    zeroNovaUsedCount: 1,
    damageTaken: 0,
    destructionBonusScore: 400,
  });
  assert.equal(scoreWithDest.totalScore - scoreBase.totalScore, 400);

  // ポップ表記
  assert.equal(
    formatDestructionPopupLabel(250, 6, false),
    '💥 OBJECT BREAK! +250 (+6 EN)',
  );
  assert.equal(
    formatDestructionPopupLabel(150, 6, true),
    '💥 PANEL BREAK! +150 (+6 EN)',
  );

  // 即再戦リセットで全 14 対象が 100% 復元
  const restored = createInitialSector02DestructibleStates();
  assert.equal(restored.length, 14);
  assert.ok(restored.every((s) => !s.destroyed && s.hp === s.maxHp && s.hitFlashTimerSec === 0));
});

test('PR9-3. computeSafeVrCameraDistance2D pulls camera forward on building occlusion and clamps min safe distance', () => {
  const m = SECTOR02_COVER_MONOLITHS[0]; // x=-11.5, z=8.5, w=3.2, d=1.4 -> Z ∈ [7.8, 9.2]

  // 1. 遮蔽なしの中央大通りでは理想距離そのまま
  const clear = computeSafeVrCameraDistance2D({
    playerX: 0,
    playerZ: 10,
    idealCamX: 0,
    idealCamZ: 14.5,
    monoliths: SECTOR02_COVER_MONOLITHS,
  });
  assert.equal(clear.obstructed, false);
  assert.equal(clear.hitMonolithId, null);
  assert.ok(Math.abs(clear.safeDistanceM - 4.5) < 1e-6);

  // 2. ビルがプレイヤーとカメラの間に挟まると手前マージン (0.85m) まで短縮
  const blocked = computeSafeVrCameraDistance2D({
    playerX: m.x,
    playerZ: 4.0,
    idealCamX: m.x,
    idealCamZ: 11.0,
    monoliths: SECTOR02_COVER_MONOLITHS,
    wallMarginM: 0.85,
    minSafeDistM: 2.4,
    paddingM: 0.25,
  });
  assert.equal(blocked.obstructed, true);
  assert.equal(blocked.hitMonolithId, m.id);
  // ビル北面 7.8 - padding 0.25 = 7.55 -> hitDist = 3.55 -> safeDist = 2.70
  assert.ok(Math.abs(blocked.safeDistanceM - 2.7) < 1e-5, `got ${blocked.safeDistanceM}`);

  // 3. ビル壁至近距離では minSafeDistM (2.4m) で下限クランプ
  const closeClamp = computeSafeVrCameraDistance2D({
    playerX: m.x,
    playerZ: 6.8,
    idealCamX: m.x,
    idealCamZ: 12.0,
    monoliths: SECTOR02_COVER_MONOLITHS,
    wallMarginM: 0.85,
    minSafeDistM: 2.4,
    paddingM: 0.25,
  });
  assert.equal(closeClamp.obstructed, true);
  assert.equal(closeClamp.safeDistanceM, 2.4);

  // 4. モノリス空配列（第1章ラボ等）は常に非遮蔽
  const noMonoliths = computeSafeVrCameraDistance2D({
    playerX: 0,
    playerZ: 0,
    idealCamX: 0,
    idealCamZ: 5.0,
    monoliths: [],
  });
  assert.equal(noMonoliths.obstructed, false);
  assert.ok(Math.abs(noMonoliths.safeDistanceM - 5.0) < 1e-6);
});

// =============================================================================
// PR #10A (UPGRADE-ZF8A-VR-SUIT-CUSTOMIZE): 4階級・8カラー・3部位12パーツ・解放/購入/街連動
// =============================================================================

test('PR10A-1. Suit catalogs completeness (8 colors, 3 slots x 4 parts) and overall tier calculation', () => {
  assert.equal(VR_SUIT_COLOR_CATALOG.length, 8);
  assert.equal(VR_SUIT_PART_CATALOG.length, 12);
  assert.equal(getVrSuitPartsBySlot('head').length, 4);
  assert.equal(getVrSuitPartsBySlot('shoulder').length, 4);
  assert.equal(getVrSuitPartsBySlot('back').length, 4);
  assert.deepEqual(
    Object.keys(VR_SUIT_TIER_META).sort(),
    ['elite', 'icon', 'pro', 'standard'],
  );

  const def = createDefaultVrSuitCustomSave();
  assert.equal(computeOverallVrSuitTier(def), 'standard');
  assert.equal(
    computeOverallVrSuitTier({ ...def, colorId: 'azure_pulse' }),
    'pro',
  );
  assert.equal(
    computeOverallVrSuitTier({ ...def, backId: 'back_holo_wings' }),
    'elite',
  );
  assert.equal(
    computeOverallVrSuitTier({
      ...def,
      colorId: 'phantom_zero',
      backId: 'back_twin_thruster',
    }),
    'icon',
  );
});

test('PR10A-2. Rank auto-unlocks (E/D/C) and #2 BLAZE record unlock behave deterministically', () => {
  const suit = createDefaultVrSuitCustomSave();
  const eco = createDefaultZeroFrontierEconomy();
  const unranked = createDefaultZeroFrontierDiverProfile();

  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'unit_white', profile: unranked, economy: eco, suitCustom: suit }).unlockSource,
    'initial',
  );
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'azure_pulse', profile: unranked, economy: eco, suitCustom: suit }).unlocked,
    false,
  );

  const rankE = { ...unranked, diverRank: 'RANK_E' as const };
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'azure_pulse', profile: rankE, economy: eco, suitCustom: suit }).unlockSource,
    'rank',
  );
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'head_tactical_visor', profile: rankE, economy: eco, suitCustom: suit }).unlockSource,
    'rank',
  );
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'cyber_violet', profile: rankE, economy: eco, suitCustom: suit }).unlocked,
    false,
  );

  const rankD = { ...rankE, diverRank: 'RANK_D' as const };
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'cyber_violet', profile: rankD, economy: eco, suitCustom: suit }).unlockSource,
    'rank',
  );
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'back_twin_thruster', profile: rankD, economy: eco, suitCustom: suit }).unlockSource,
    'rank',
  );
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'blaze_crimson', profile: rankD, economy: eco, suitCustom: suit }).unlocked,
    false,
  );
  const rankDBlaze = { ...rankD, beatBlazeRecord: true };
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'blaze_crimson', profile: rankDBlaze, economy: eco, suitCustom: suit }).unlockSource,
    'blaze',
  );

  const rankC = { ...rankD, diverRank: 'RANK_C' as const };
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'aegis_titanium', profile: rankC, economy: eco, suitCustom: suit }).unlockSource,
    'rank',
  );
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'back_holo_wings', profile: rankC, economy: eco, suitCustom: suit }).unlockSource,
    'rank',
  );
  assert.equal(
    evaluateVrSuitItemUnlock({ itemId: 'phantom_zero', profile: rankC, economy: eco, suitCustom: suit }).unlocked,
    false,
  );
});

test('PR10A-3. ZC purchase deducts ZC only, auto-equips, guards insufficient ZC/rank/double-buy, and supports world unlock', () => {
  const suit = createDefaultVrSuitCustomSave();
  const rankD = {
    ...createDefaultZeroFrontierDiverProfile(),
    diverRank: 'RANK_D' as const,
  };
  const lowEco = { ...createDefaultZeroFrontierEconomy(), zc: 500 };

  // 残高不足ガード
  const failZc = purchaseVrSuitItem({
    itemId: 'stealth_obsidian',
    profile: rankD,
    economy: lowEco,
    suitCustom: suit,
  });
  assert.equal(failZc.ok, false);
  assert.equal(failZc.reason, 'insufficient_zc');
  assert.equal(failZc.nextZc, 500);

  // ランク不足ガード（phantom_zero は RANK C 必須）
  const richEco = { ...createDefaultZeroFrontierEconomy(), zc: 6000 };
  const failRank = purchaseVrSuitItem({
    itemId: 'phantom_zero',
    profile: rankD,
    economy: richEco,
    suitCustom: suit,
  });
  assert.equal(failRank.ok, false);
  assert.equal(failRank.reason, 'rank_required');
  assert.equal(failRank.nextZc, 6000);

  // ランク自動解放専用は購入不可
  const failAutoOnly = purchaseVrSuitItem({
    itemId: 'azure_pulse',
    profile: createDefaultZeroFrontierDiverProfile(),
    economy: richEco,
    suitCustom: suit,
  });
  assert.equal(failAutoOnly.ok, false);
  assert.equal(failAutoOnly.reason, 'rank_auto_only');

  // 正常購入＋即装備
  const bought = purchaseVrSuitItem({
    itemId: 'stealth_obsidian',
    profile: rankD,
    economy: richEco,
    suitCustom: suit,
  });
  assert.equal(bought.ok, true);
  assert.equal(bought.zcSpent, 600);
  assert.equal(bought.nextZc, 5400);
  assert.equal(bought.nextSuitCustom.colorId, 'stealth_obsidian');
  assert.deepEqual(bought.nextSuitCustom.purchasedIds, ['stealth_obsidian']);

  // 二重購入防止
  const doubleBuy = purchaseVrSuitItem({
    itemId: 'stealth_obsidian',
    profile: rankD,
    economy: { ...richEco, zc: bought.nextZc },
    suitCustom: bought.nextSuitCustom,
  });
  assert.equal(doubleBuy.ok, false);
  assert.equal(doubleBuy.reason, 'already_unlocked');
  assert.equal(doubleBuy.zcSpent, 0);

  // 未解放装備の拒否＆安全フォールバック
  const lockEquip = equipVrSuitItem({
    itemId: 'back_zero_halo',
    profile: rankD,
    economy: { ...richEco, zc: bought.nextZc },
    suitCustom: bought.nextSuitCustom,
  });
  assert.equal(lockEquip.ok, false);
  assert.equal(lockEquip.reason, 'locked');

  const safeResolved = resolveSafeEquippedSuitCustom(
    { ...bought.nextSuitCustom, backId: 'back_zero_halo' },
    rankD,
    { ...richEco, zc: bought.nextZc },
  );
  assert.equal(safeResolved.colorId, 'stealth_obsidian');
  assert.equal(safeResolved.backId, 'back_standard');

  // PR #10B 現実街連動の解放受け口
  const worldGrant1 = grantWorldUnlockedSuitItem(
    bought.nextSuitCustom,
    'back_zero_halo',
  );
  assert.equal(worldGrant1.granted, true);
  assert.deepEqual(worldGrant1.nextSuitCustom.worldUnlockedIds, ['back_zero_halo']);
  const worldGrantDup = grantWorldUnlockedSuitItem(
    worldGrant1.nextSuitCustom,
    'back_zero_halo',
  );
  assert.equal(worldGrantDup.granted, false);
  const worldEquip = equipVrSuitItem({
    itemId: 'back_zero_halo',
    profile: rankD,
    economy: { ...richEco, zc: bought.nextZc },
    suitCustom: worldGrant1.nextSuitCustom,
  });
  assert.equal(worldEquip.ok, true);
  assert.equal(worldEquip.nextSuitCustom.backId, 'back_zero_halo');
  const worldRebuy = purchaseVrSuitItem({
    itemId: 'back_zero_halo',
    profile: rankD,
    economy: { ...richEco, zc: bought.nextZc },
    suitCustom: worldEquip.nextSuitCustom,
  });
  assert.equal(worldRebuy.ok, false);
  assert.equal(worldRebuy.reason, 'already_unlocked');
});

test('PR #10B: 自宅TVニュース速報のランク/人口/実績/ICON連動＆街の目撃ヒント', () => {
  const baseSnap = {
    diverProfile: createDefaultZeroFrontierDiverProfile(),
    save: createDefaultZeroFrontierSave(),
    suitCustom: createDefaultVrSuitCustomSave(),
    worldLink: createDefaultVrWorldLinkSave(),
  };

  const tvUnranked = buildZeroFrontierTvBroadcast(baseSnap);
  assert.equal(tvUnranked.channelLabel, 'ZF-CH');
  assert.ok(tvUnranked.populationHighlightJa.includes('万人突破'));
  assert.equal(tvUnranked.rankLabelJa, 'UNRANKED');
  assert.equal(tvUnranked.suitTierLabelJa, 'STANDARD');
  assert.ok(tvUnranked.telop.includes('BLAZE'));
  assert.ok(tvUnranked.telop.includes('クロウ'));
  assert.equal(tvUnranked.scenes.length, 2);
  assert.equal(tvUnranked.sightingHints.length, 2);

  const tvRankE = buildZeroFrontierTvBroadcast({
    ...baseSnap,
    diverProfile: { ...baseSnap.diverProfile, diverRank: 'RANK_E' },
  });
  assert.ok(tvRankE.headline.includes('新人ダイバー'));

  const tvRankD = buildZeroFrontierTvBroadcast({
    ...baseSnap,
    diverProfile: {
      ...baseSnap.diverProfile,
      diverRank: 'RANK_D',
      atlasClearCount: 1,
    },
  });
  assert.ok(tvRankD.headline.includes('ATLAS-01'));

  const tvBlaze = buildZeroFrontierTvBroadcast({
    ...baseSnap,
    diverProfile: {
      ...baseSnap.diverProfile,
      diverRank: 'RANK_C',
      sector02ClearCount: 1,
      beatBlazeRecord: true,
    },
    save: { ...baseSnap.save, totalDives: 12 },
  });
  assert.ok(tvBlaze.headline.includes('BLAZE'));
  assert.ok(tvBlaze.headline.includes('03:00'));

  const tvIcon = buildZeroFrontierTvBroadcast({
    ...baseSnap,
    suitCustom: {
      ...baseSnap.suitCustom,
      colorId: 'phantom_zero',
      purchasedIds: ['phantom_zero'],
    },
  });
  assert.equal(tvIcon.suitTierLabelJa, 'ICON');
  assert.ok(tvIcon.headline.includes('ICON'));
});

test('PR #10B: 竹芝NPC ランク別噂・歓声セリフ分岐＆決定論的選択', () => {
  const baseProfile = createDefaultZeroFrontierDiverProfile();
  const baseSuit = createDefaultVrSuitCustomSave();

  const u0 = pickTakeshibaNpcVrLine(
    { diverProfile: baseProfile, suitCustom: baseSuit },
    0,
  );
  const u0Repeat = pickTakeshibaNpcVrLine(
    { diverProfile: baseProfile, suitCustom: baseSuit },
    0,
  );
  assert.equal(u0.tierKey, 'UNRANKED');
  assert.deepEqual(u0, u0Repeat);

  const rE = pickTakeshibaNpcVrLine(
    { diverProfile: { ...baseProfile, diverRank: 'RANK_E' }, suitCustom: baseSuit },
    0,
  );
  assert.equal(rE.tierKey, 'RANK_E');
  assert.ok(rE.text.includes('しんじん'));
  const rE2 = pickTakeshibaNpcVrLine(
    { diverProfile: { ...baseProfile, diverRank: 'RANK_E' }, suitCustom: baseSuit },
    1,
  );
  assert.ok(rE2.text.includes('RANK E'));

  const rD = pickTakeshibaNpcVrLine(
    {
      diverProfile: { ...baseProfile, diverRank: 'RANK_D', atlasClearCount: 1 },
      suitCustom: baseSuit,
    },
    0,
  );
  assert.equal(rD.tierKey, 'RANK_D');
  assert.ok(rD.text.includes('ATLAS-01'));

  const rC = pickTakeshibaNpcVrLine(
    { diverProfile: { ...baseProfile, diverRank: 'RANK_C' }, suitCustom: baseSuit },
    0,
  );
  assert.equal(rC.tierKey, 'RANK_C');
  assert.ok(rC.text.includes('ヒーロー'));

  const rBlaze = pickTakeshibaNpcVrLine(
    {
      diverProfile: {
        ...baseProfile,
        diverRank: 'RANK_C',
        beatBlazeRecord: true,
      },
      suitCustom: baseSuit,
    },
    0,
  );
  assert.equal(rBlaze.tierKey, 'BLAZE_BEATEN');
  assert.ok(rBlaze.text.includes('BLAZE'));

  const entriesUnranked = buildTakeshibaVrRankDialogueEntries(
    { diverProfile: baseProfile, suitCustom: baseSuit },
    2,
  );
  assert.equal(entriesUnranked.length, 1);
  const entriesRankD = buildTakeshibaVrRankDialogueEntries(
    { diverProfile: { ...baseProfile, diverRank: 'RANK_D' }, suitCustom: baseSuit },
    2,
  );
  assert.equal(entriesRankD.length, 2);
});

test('PR #10B: オフ #2 BLAZE 段階遭遇＆worldUnlockedIds 解放', () => {
  const base = {
    diverProfile: createDefaultZeroFrontierDiverProfile(),
    economy: createDefaultZeroFrontierEconomy(),
    suitCustom: createDefaultVrSuitCustomSave(),
    worldLink: createDefaultVrWorldLinkSave(),
  };

  // 初回遭遇 -> blaze_crimson 無料解放
  const s1 = evaluateOffBlazeEncounter(base);
  assert.equal(s1.stage, 'first_gift');
  assert.equal(s1.grantItemId, 'blaze_crimson');
  assert.ok(s1.dialogueLines.some((l) => l.includes('予備カラー')));

  // 受取後・RANK E のまま -> 次目標ヒント
  const afterColor = grantWorldUnlockedSuitItem(base.suitCustom, 'blaze_crimson');
  assert.equal(afterColor.granted, true);
  const s2Hint = evaluateOffBlazeEncounter({
    ...base,
    diverProfile: { ...base.diverProfile, diverRank: 'RANK_E' },
    suitCustom: afterColor.nextSuitCustom,
    worldLink: { ...base.worldLink, metOffBlaze: true, claimedBlazeColor: true },
  });
  assert.equal(s2Hint.stage, 'hint_next_rank');
  assert.equal(s2Hint.grantItemId, null);

  // RANK D 到達後 -> shoulder_blade_fins 追加解放
  const s3RankD = evaluateOffBlazeEncounter({
    ...base,
    diverProfile: { ...base.diverProfile, diverRank: 'RANK_D' },
    suitCustom: afterColor.nextSuitCustom,
    worldLink: { ...base.worldLink, metOffBlaze: true, claimedBlazeColor: true },
  });
  assert.equal(s3RankD.stage, 'second_gift');
  assert.equal(s3RankD.grantItemId, 'shoulder_blade_fins');

  // BLAZE 記録撃破でも肩装甲条件を満たす
  const s3Blaze = evaluateOffBlazeEncounter({
    ...base,
    diverProfile: { ...base.diverProfile, beatBlazeRecord: true },
    suitCustom: afterColor.nextSuitCustom,
    worldLink: { ...base.worldLink, metOffBlaze: true, claimedBlazeColor: true },
  });
  assert.equal(s3Blaze.stage, 'second_gift');
  assert.equal(s3Blaze.grantItemId, 'shoulder_blade_fins');

  // 両方受取後 -> #1 ZERO 応援セリフ
  const afterBoth = grantWorldUnlockedSuitItem(
    afterColor.nextSuitCustom,
    'shoulder_blade_fins',
  );
  assert.equal(afterBoth.granted, true);
  const s4 = evaluateOffBlazeEncounter({
    ...base,
    diverProfile: { ...base.diverProfile, diverRank: 'RANK_D' },
    suitCustom: afterBoth.nextSuitCustom,
    worldLink: {
      ...base.worldLink,
      metOffBlaze: true,
      claimedBlazeColor: true,
      claimedBlazeShoulder: true,
    },
  });
  assert.equal(s4.stage, 'all_claimed');
  assert.equal(s4.grantItemId, null);
  assert.ok(s4.dialogueLines.some((l) => l.includes('ZERO')));
});

test('PR #10B: 隠れブローカー『クロウ』円取引・残高不足ガード・二重購入防止・無料ヒント', () => {
  const base = {
    diverProfile: createDefaultZeroFrontierDiverProfile(),
    economy: createDefaultZeroFrontierEconomy(),
    suitCustom: createDefaultVrSuitCustomSave(),
    worldLink: createDefaultVrWorldLinkSave(),
  };

  assert.equal(VR_HIDDEN_BROKER_OFFERS.length, 2);
  assert.ok(VR_HIDDEN_BROKER_FREE_TIPS.length >= 3);

  // 所持金不足（10,000円）
  const lowYen = evaluateHiddenBrokerOffer(base, 10_000);
  assert.equal(lowYen.offers[0].itemId, 'head_dual_blade');
  assert.equal(lowYen.offers[0].priceYen, 18_000);
  assert.equal(lowYen.offers[0].canPurchase, false);
  assert.equal(lowYen.offers[0].blockReason, 'insufficient_yen');
  assert.equal(lowYen.offers[0].missingYen, 8_000);
  assert.equal(lowYen.offers[1].itemId, 'back_holo_wings');
  assert.equal(lowYen.offers[1].priceYen, 48_000);
  assert.equal(lowYen.offers[1].missingYen, 38_000);
  assert.equal(lowYen.freeTips.length, VR_HIDDEN_BROKER_FREE_TIPS.length);

  // 20,000円なら head_dual_blade のみ購入可能
  const midYen = evaluateHiddenBrokerOffer(base, 20_000);
  assert.equal(midYen.offers[0].canPurchase, true);
  assert.equal(midYen.offers[0].blockReason, 'ok');
  assert.equal(midYen.offers[1].canPurchase, false);
  assert.equal(midYen.offers[1].blockReason, 'insufficient_yen');

  // 購入済・worldUnlockedIds 登録済みの二重購入防止
  const afterBuy = grantWorldUnlockedSuitItem(base.suitCustom, 'head_dual_blade');
  const dupEval = evaluateHiddenBrokerOffer(
    {
      ...base,
      suitCustom: afterBuy.nextSuitCustom,
      worldLink: {
        ...base.worldLink,
        metHiddenBroker: true,
        brokerPurchasedIds: ['head_dual_blade'],
      },
    },
    100_000,
  );
  assert.equal(dupEval.offers[0].alreadyUnlocked, true);
  assert.equal(dupEval.offers[0].canPurchase, false);
  assert.equal(dupEval.offers[0].blockReason, 'already_unlocked');
  assert.equal(dupEval.offers[1].canPurchase, true);

  // RANK C 自動解放済みの back_holo_wings も二重購入防止
  const rankCEval = evaluateHiddenBrokerOffer(
    {
      ...base,
      diverProfile: { ...base.diverProfile, diverRank: 'RANK_C' },
    },
    100_000,
  );
  assert.equal(rankCEval.offers[1].alreadyUnlocked, true);
  assert.equal(rankCEval.offers[1].blockReason, 'already_unlocked');
});

console.log(`\nALL ${passed} VR COMBAT LOGIC TESTS PASSED`);
