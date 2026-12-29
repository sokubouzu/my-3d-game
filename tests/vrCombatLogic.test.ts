import assert from 'node:assert/strict';
import {
  VR_PRELOAD_SFX_KEYS,
  VR_REAL_SFX_CATALOG,
  VrChapter1TutorialStateMachine,
  VrCombatLogicEngine,
  VrDiveCommsController,
  VrKacchoCombarQueue,
  buildAriaReceptionDialogue,
  buildKacchoCombarEntry,
  buildOfficialRankingBoard,
  buildVrDefeatHint,
  buildVrSfxUrl,
  canExecuteVrCombatAction,
  computeClusterPulseTrigger,
  computeEnemyTimeScale,
  computePlayerAttackEffect,
  computePlayerSpeedMultiplier,
  computeProvisionalOfficialRank,
  computeVrCombatScoreAndRank,
  computeZeroNovaFxState,
  computeZeroNovaKnockbackOffset,
  drawEvolutionChoices,
  evaluateDiverRankProgression,
  evaluateRealSfxPlaybackPlan,
  evaluateReversalTiming,
  isPointInsideTelegraphHazard,
  sanitizeZeroFrontierDiverProfile,
  selectSector01DiveCommsScript,
  shouldRunChapter1Tutorial,
  simulateTimedCombatSequence,
  type VrTimedCombatCommand,
} from '../src/vr/vrCombatLogic.ts';
import {
  VR_COMBAT_CONSTANTS,
  VR_EVOLUTION_CATALOG,
  VR_TUTORIAL_CONSTANTS,
  type VrCombatActionKind,
  type VrCombatResultSummary,
  type VrDefeatReasonKind,
  type VrEvolutionId,
  type VrKacchoCombarTrigger,
  type VrTelegraphWaveSpec,
} from '../src/vr/vrCombatTypes.ts';
import {
  VR_OFFICIAL_TOP_RANKERS,
  createDefaultZeroFrontierDiverProfile,
  type VrAccessMode,
  type VrScenePhase,
  type VrStageId,
  type VrTargetKind,
} from '../src/vr/vrTypes.ts';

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
      firstClear.progression.newProvisionalRank >= 4 &&
      firstClear.progression.newProvisionalRank <= 99,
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

  // 高スコア単調性検証（スコア増加で順位番号が絶対に悪化しない）
  const scores = [500, 1500, 3000, 6000, 12000, 40000, 81400, 89200, 98500];
  let prevRank = 100;
  for (const s of scores) {
    const r = computeProvisionalOfficialRank('RANK_E', s, 1);
    assert.ok(r !== null && r <= prevRank, `Rank regressed at score=${s}: ${r} > ${prevRank}`);
    prevRank = r;
  }
  assert.equal(prevRank, 1);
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

  // 公式トップランカー3名の仕様整合
  assert.equal(VR_OFFICIAL_TOP_RANKERS.length, 3);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[0].nameJa, 'レン・カグラ');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[0].callsign, 'ZERO-ONE');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[0].score, 98500);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[1].nameJa, 'ミナト・アカリ');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[1].callsign, 'BLAZE');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[1].score, 89200);
  assert.equal(VR_OFFICIAL_TOP_RANKERS[2].nameJa, 'ゴウ・タチバナ');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[2].callsign, 'TITAN');
  assert.equal(VR_OFFICIAL_TOP_RANKERS[2].score, 81400);

  // 未クリア時ボード：Top 3 + プレイヤー UNRANKED（圏外）
  const unrankedBoard = buildOfficialRankingBoard(
    createDefaultZeroFrontierDiverProfile(),
  );
  assert.equal(unrankedBoard.length, 4);
  assert.equal(unrankedBoard[0].rankLabelJa, '#1');
  assert.equal(unrankedBoard[3].isPlayer, true);
  assert.equal(unrankedBoard[3].rank, null);
  assert.equal(unrankedBoard[3].rankLabelJa, 'UNRANKED（圏外）');
  assert.equal(unrankedBoard[3].inTop100, false);

  // クリア後ボード：Top 3 + プレイヤー Top 100 仮順位ハイライト
  const rankedBoard = buildOfficialRankingBoard({
    diverRank: 'RANK_E',
    bestScore: 5400,
    clearCount: 1,
    totalReversals: 4,
    hasSeenSector01Intro: true,
  });
  assert.equal(rankedBoard.length, 4);
  const playerRow = rankedBoard.find((r) => r.isPlayer);
  assert.ok(playerRow !== undefined);
  assert.ok(playerRow.rank !== null && playerRow.rank >= 4 && playerRow.rank <= 99);
  assert.equal(playerRow.rankLabelJa, `#${playerRow.rank}`);
  assert.equal(playerRow.score, 5400);
  assert.equal(playerRow.inTop100, true);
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
  assert.equal(allKeys.length, 26);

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

  // プリロード厳選リスト（23件：合計約1.40MB <= 1.5MB 目安）
  assert.equal(VR_PRELOAD_SFX_KEYS.length, 23);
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

console.log(`\nALL ${passed} VR COMBAT LOGIC TESTS PASSED`);
