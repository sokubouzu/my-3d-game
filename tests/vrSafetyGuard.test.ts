import assert from 'node:assert/strict';
import {
  VrSafetyStateMachine,
  canEnterVrStage,
  canExecuteVrAction,
  computePracticeScore,
  createGuardianMathChallenge,
  evaluateDirectVrUrlEntry,
  getVrStageTitleJa,
  sanitizeVrAccessMode,
  sanitizeVrSuitCustomSave,
  sanitizeVrWorldLinkSave,
  sanitizeZeroFrontierSave,
  verifyGuardianMathAnswer,
} from '../src/vr/vrSafetyGuard.ts';
import {
  createDefaultVrWorldLinkSave,
  createDefaultZeroFrontierSave,
  type VrAccessMode,
  type VrActionKind,
  type VrCityReturnSnapshot,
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

function makeSnapshot(
  patch?: Partial<VrCityReturnSnapshot>,
): VrCityReturnSnapshot {
  return {
    area: 'takeshiba',
    playerX: 89.0,
    playerY: 0.076,
    playerZ: 42.0,
    playerYaw: -Math.PI * 0.5,
    controlMode: 'foot',
    vehicleId: null,
    timeOfDay: 'day',
    weather: 'sunny',
    walletBalanceAtEntryRef: 1500,
    ...patch,
  };
}

const ALL_MODES: readonly VrAccessMode[] = ['disabled', 'family', 'action'];
const ALL_STAGES: readonly VrStageId[] = ['practice_abstract', 'chapter1_lab'];
const ALL_ACTIONS: readonly VrActionKind[] = [
  'move',
  'interact_terminal',
  'basic_attack',
  'dodge_counter',
  'skill',
  'equip_item',
  'pause',
];
const ALL_TARGETS: readonly VrTargetKind[] = [
  'none',
  'vr_terminal',
  'vr_dummy',
  'vr_drone',
  'city_npc',
  'city_vehicle',
  'city_building',
];
const NON_STAGE_PHASES: readonly VrScenePhase[] = [
  'city',
  'lobby',
  'briefing',
  'result',
  'returning',
];

// 1. 通常街区（city）および lobby / briefing / result / returning では、どの VrAccessMode でも必ず false（作用0件）
test('1. Non-stage phases deny 100% of VR actions across all modes/stages/targets', () => {
  let checkedCount = 0;
  for (const phase of NON_STAGE_PHASES) {
    for (const accessMode of ALL_MODES) {
      for (const stageId of [...ALL_STAGES, null] as Array<VrStageId | null>) {
        for (const action of ALL_ACTIONS) {
          for (const targetKind of ALL_TARGETS) {
            const res = canExecuteVrAction({
              phase,
              activeRunId: 5,
              eventRunId: 5,
              accessMode,
              stageId,
              action,
              targetKind,
            });
            assert.equal(
              res.allowed,
              false,
              `Expected deny for phase=${phase}, mode=${accessMode}, stage=${String(stageId)}, action=${action}, target=${targetKind}`,
            );
            assert.equal(res.reason, 'inactive_phase');
            checkedCount += 1;
          }
        }
      }
    }
  }
  assert.ok(checkedCount > 2000, `Expected exhaustive matrix, got ${checkedCount}`);
});

// 2. stage 中でも city_npc / city_vehicle / city_building 対象は 100% 拒否されること
test('2. Active stage strictly rejects all city targets (city_npc, city_vehicle, city_building)', () => {
  const forbiddenTargets: readonly VrTargetKind[] = [
    'city_npc',
    'city_vehicle',
    'city_building',
  ];

  for (const accessMode of ALL_MODES) {
    for (const stageId of ALL_STAGES) {
      for (const action of ALL_ACTIONS) {
        for (const targetKind of forbiddenTargets) {
          const res = canExecuteVrAction({
            phase: 'stage',
            activeRunId: 1,
            eventRunId: 1,
            accessMode,
            stageId,
            action,
            targetKind,
          });
          assert.equal(res.allowed, false);
          assert.equal(res.reason, 'forbidden_city_target');
        }
      }
    }
  }

  // VrSafetyStateMachine 経由でも action モードで街対象は 100% 拒否
  const sm = new VrSafetyStateMachine({
    accessMode: 'action',
    guardianUnlocked: true,
  });
  sm.openLobby();
  const entered = sm.enterStage('chapter1_lab', makeSnapshot());
  assert.equal(entered.ok, true);
  for (const targetKind of forbiddenTargets) {
    const check = sm.checkAction('basic_attack', targetKind, entered.runId);
    assert.equal(check.allowed, false);
    assert.equal(check.reason, 'forbidden_city_target');
  }
});

// 3. 古い runId からの遅延アクション・イベントが拒否されること
test('3. Stale or invalid runId delayed actions are strictly rejected', () => {
  const invalidRunPairs: ReadonlyArray<[number, number]> = [
    [0, 0],
    [-1, -1],
    [2, 1],
    [2, 0],
    [2, 3],
    [Number.NaN, 1],
    [1, Number.NaN],
    [1.5, 1.5],
  ];

  for (const [activeRunId, eventRunId] of invalidRunPairs) {
    const res = canExecuteVrAction({
      phase: 'stage',
      activeRunId,
      eventRunId,
      accessMode: 'action',
      stageId: 'chapter1_lab',
      action: 'basic_attack',
      targetKind: 'vr_drone',
    });
    assert.equal(res.allowed, false);
    assert.equal(res.reason, 'stale_run_id');
  }

  // ステートマシンでの再戦後、旧 runId からの遅延攻撃イベントが拒否され新 runId のみ通過
  const sm = new VrSafetyStateMachine({
    accessMode: 'action',
    guardianUnlocked: true,
  });
  sm.openLobby();
  const firstRun = sm.enterStage('chapter1_lab', makeSnapshot());
  assert.equal(firstRun.ok, true);
  const secondRun = sm.restartStage();
  assert.equal(secondRun.ok, true);
  assert.ok(secondRun.runId > firstRun.runId);

  const staleCheck = sm.checkAction('skill', 'vr_drone', firstRun.runId);
  assert.equal(staleCheck.allowed, false);
  assert.equal(staleCheck.reason, 'stale_run_id');

  const freshCheck = sm.checkAction('skill', 'vr_drone', secondRun.runId);
  assert.equal(freshCheck.allowed, true);
  assert.equal(freshCheck.reason, 'ok');
});

// 4. 設定欠落・不正値時に安全な制限側（family）へフォールバックすること
test('4. Missing or invalid accessMode values always fallback safely to family', () => {
  const malformedValues: readonly unknown[] = [
    undefined,
    null,
    '',
    ' ',
    'admin',
    'ACTION',
    'DISABLED',
    'unlimited',
    0,
    1,
    true,
    false,
    {},
    ['action'],
  ];

  for (const raw of malformedValues) {
    assert.equal(
      sanitizeVrAccessMode(raw),
      'family',
      `Expected fallback to 'family' for value ${JSON.stringify(raw)}`,
    );
  }
  assert.equal(sanitizeVrAccessMode('disabled'), 'disabled');
  assert.equal(sanitizeVrAccessMode('family'), 'family');
  assert.equal(sanitizeVrAccessMode('action'), 'action');
});

// 5. disabled は練習も任務も拒否、family は練習のみ許可・機械戦拒否、保護者確認後の action のみ機械戦許可（取消時は一切変更なし）
test('5. Access mode permissions and guardian math gate (cancel preserves prior state)', () => {
  // disabled: 練習も第1章も拒否
  assert.deepEqual(canEnterVrStage('disabled', 'practice_abstract'), {
    allowed: false,
    reason: 'mode_disabled',
  });
  assert.deepEqual(canEnterVrStage('disabled', 'chapter1_lab'), {
    allowed: false,
    reason: 'mode_disabled',
  });

  // family: 練習のみ許可・第1章拒否
  assert.deepEqual(canEnterVrStage('family', 'practice_abstract'), {
    allowed: true,
    reason: 'ok',
  });
  assert.deepEqual(canEnterVrStage('family', 'chapter1_lab'), {
    allowed: false,
    reason: 'requires_action_mode',
  });

  // action: 両ステージ許可
  assert.deepEqual(canEnterVrStage('action', 'practice_abstract'), {
    allowed: true,
    reason: 'ok',
  });
  assert.deepEqual(canEnterVrStage('action', 'chapter1_lab'), {
    allowed: true,
    reason: 'ok',
  });

  // family モード内のアクション許可マトリクス（move / interact_terminal / pause のみ許可、戦闘・ドローン・第1章は拒否）
  for (const action of ['move', 'interact_terminal', 'pause'] as const) {
    const okRes = canExecuteVrAction({
      phase: 'stage',
      activeRunId: 1,
      eventRunId: 1,
      accessMode: 'family',
      stageId: 'practice_abstract',
      action,
      targetKind: 'vr_terminal',
    });
    assert.equal(okRes.allowed, true);
    assert.equal(okRes.reason, 'ok');
  }
  for (const combatAction of [
    'basic_attack',
    'dodge_counter',
    'skill',
    'equip_item',
  ] as const) {
    const blocked = canExecuteVrAction({
      phase: 'stage',
      activeRunId: 1,
      eventRunId: 1,
      accessMode: 'family',
      stageId: 'practice_abstract',
      action: combatAction,
      targetKind: 'vr_dummy',
    });
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.reason, 'mode_restricted');
  }
  // family で vr_drone 対象は移動でも拒否
  const droneBlocked = canExecuteVrAction({
    phase: 'stage',
    activeRunId: 1,
    eventRunId: 1,
    accessMode: 'family',
    stageId: 'practice_abstract',
    action: 'move',
    targetKind: 'vr_drone',
  });
  assert.equal(droneBlocked.allowed, false);
  assert.equal(droneBlocked.reason, 'mode_restricted');

  // family で chapter1_lab は全拒否
  const chapterBlocked = canExecuteVrAction({
    phase: 'stage',
    activeRunId: 1,
    eventRunId: 1,
    accessMode: 'family',
    stageId: 'chapter1_lab',
    action: 'move',
    targetKind: 'none',
  });
  assert.equal(chapterBlocked.allowed, false);
  assert.equal(chapterBlocked.reason, 'mode_restricted');

  // 保護者確認ゲート：取消（guardianPassed=false）時は一切変更なし
  const sm = new VrSafetyStateMachine();
  assert.equal(sm.getAccessMode(), 'family');
  assert.equal(sm.isGuardianUnlocked(), false);

  const deniedUpgrade = sm.requestModeChange('action', false);
  assert.deepEqual(deniedUpgrade, {
    changed: false,
    requiresGuardian: true,
    accessMode: 'family',
  });
  assert.equal(sm.getAccessMode(), 'family');
  assert.equal(sm.isGuardianUnlocked(), false);

  // 計算問題生成・検証テスト（複数シード・重複なし4択）
  const seenQuestions = new Set<string>();
  for (let seed = 0; seed < 20; seed += 1) {
    const challenge = createGuardianMathChallenge(seed);
    assert.equal(challenge.choices.length, 4);
    assert.equal(new Set(challenge.choices).size, 4);
    assert.ok(challenge.choices.includes(challenge.expectedAnswer));
    assert.equal(
      verifyGuardianMathAnswer(challenge, challenge.expectedAnswer),
      true,
    );
    const wrongChoice = challenge.choices.find(
      (c) => c !== challenge.expectedAnswer,
    );
    assert.ok(wrongChoice !== undefined);
    assert.equal(verifyGuardianMathAnswer(challenge, wrongChoice), false);
    assert.equal(verifyGuardianMathAnswer(challenge, Number.NaN), false);
    seenQuestions.add(challenge.questionText);
  }
  assert.ok(seenQuestions.size >= 10, 'Expected multiple math challenge patterns');

  // 保護者確認通過後のみ action へ移行し、第1章・機械戦が許可される
  const challenge = createGuardianMathChallenge(42);
  const passedGuardian = verifyGuardianMathAnswer(
    challenge,
    challenge.expectedAnswer,
  );
  const approvedUpgrade = sm.requestModeChange('action', passedGuardian);
  assert.deepEqual(approvedUpgrade, {
    changed: true,
    requiresGuardian: false,
    accessMode: 'action',
  });
  assert.equal(sm.getAccessMode(), 'action');
  assert.equal(sm.isGuardianUnlocked(), true);

  sm.openLobby();
  const enterLab = sm.enterStage('chapter1_lab', makeSnapshot());
  assert.equal(enterLab.ok, true);
  const droneAttack = sm.checkAction('basic_attack', 'vr_drone', enterLab.runId);
  assert.deepEqual(droneAttack, { allowed: true, reason: 'ok' });

  // 制限側（disabled / family）への切替は保護者確認不要で即変更可能
  sm.beginReturnToCity();
  sm.completeReturnToCity();
  const toDisabled = sm.requestModeChange('disabled', false);
  assert.deepEqual(toDisabled, {
    changed: true,
    requiresGuardian: false,
    accessMode: 'disabled',
  });
  const enterPracticeWhileDisabled = sm.enterStage(
    'practice_abstract',
    makeSnapshot(),
  );
  assert.equal(enterPracticeWhileDisabled.ok, false);
  assert.equal(enterPracticeWhileDisabled.reason, 'mode_disabled');

  const toFamily = sm.requestModeChange('family', false);
  assert.deepEqual(toFamily, {
    changed: true,
    requiresGuardian: false,
    accessMode: 'family',
  });
});

// 6. 直接 URL 侵入試行が制限モード含め確実にブロックされ、?area=takeshiba&spot=vr_arena は通過すること
test('6. Direct VR URL bypass attempts are unconditionally blocked while takeshiba vr_arena warp passes', () => {
  const bypassUrls: readonly string[] = [
    '?area=vr',
    '?area=VR',
    '?area=zero_frontier',
    '?area=vr_stage',
    '?vrStage=chapter1_lab',
    '?vrStage=practice_abstract',
    '?vr_stage=chapter1_lab',
    '?vr=1',
    '?vr=true',
    '?vr=practice_abstract',
    '?stage=chapter1_lab',
    '?stage=practice_abstract',
    '?area=takeshiba&vrStage=practice_abstract',
    '?area=takeshiba&spot=vr_arena&vrStage=chapter1_lab',
    '?area=takeshiba&spot=chapter1_lab',
    '?phase=stage',
  ];

  for (const mode of ALL_MODES) {
    for (const url of bypassUrls) {
      const res = evaluateDirectVrUrlEntry(url, mode);
      assert.equal(
        res.attemptedVrBypass,
        true,
        `Expected bypass detection for "${url}" in mode=${mode}`,
      );
      assert.equal(
        res.allowed,
        false,
        `Expected block for "${url}" in mode=${mode}`,
      );
      assert.equal(res.fallbackArea, 'city');
      assert.equal(res.fallbackSpot, null);
      assert.ok(
        typeof res.blockedReason === 'string' && res.blockedReason.length > 0,
      );
    }
  }

  // 通常ワープ・通常URLは通過すること
  const allowedUrls: readonly string[] = [
    '',
    '?area=city',
    '?area=island',
    '?area=takeshiba',
    '?area=takeshiba&spot=vr_arena',
    '?area=takeshiba&spot=vr_arena&time=night',
  ];

  for (const mode of ALL_MODES) {
    for (const url of allowedUrls) {
      const res = evaluateDirectVrUrlEntry(url, mode);
      assert.equal(
        res.attemptedVrBypass,
        false,
        `Expected no bypass for "${url}" in mode=${mode}`,
      );
      assert.equal(
        res.allowed,
        true,
        `Expected allowed for "${url}" in mode=${mode}`,
      );
      assert.equal(res.blockedReason, null);
      assert.equal(res.fallbackArea, null);
      assert.equal(res.fallbackSpot, null);
    }
  }
});

// 7. 入場→再戦（新 runId 発行・一時状態リセット）→退出の遷移と、復帰時に新しい財布残高が旧スナップショットで上書きされないこと
test('7. Enter -> Restart (new runId) -> Complete -> Return preserves external wallet balance without overwrite', () => {
  const sm = new VrSafetyStateMachine();
  const phaseLog: Array<{ phase: VrScenePhase; runId: number }> = [];
  const unsubscribe = sm.subscribe((phase, runId) => {
    phaseLog.push({ phase, runId });
  });

  // 街のライブ財布（VR 外で 1500 -> 2300 円に変化したケースをシミュレート）
  const liveCityWallet = { balance: 1500 };

  assert.equal(sm.openLobby(), true);
  assert.equal(sm.getPhase(), 'lobby');

  const entrySnapshot = makeSnapshot({
    walletBalanceAtEntryRef: liveCityWallet.balance,
  });
  const enterRes = sm.enterStage('practice_abstract', entrySnapshot);
  assert.equal(enterRes.ok, true);
  assert.equal(enterRes.runId, 1);
  assert.equal(sm.getPhase(), 'stage');
  assert.equal(sm.getActiveStageId(), 'practice_abstract');
  assert.equal(sm.getSaveRecord().totalDives, 1);

  // 仮に外部財布が別経路（銀行利息や既存台帳など）で更新されたとする
  liveCityWallet.balance = 2300;

  // ステージ中から即再戦（街に戻らず新 runId 発行）
  const restartRes = sm.restartStage();
  assert.equal(restartRes.ok, true);
  assert.equal(restartRes.runId, 2);
  assert.equal(sm.getPhase(), 'stage');
  assert.equal(sm.getActiveRunId(), 2);
  assert.equal(sm.getSaveRecord().totalDives, 2);

  // 旧 runId (1) は完全拒否、新 runId (2) は許可
  assert.equal(sm.checkAction('move', 'none', 1).reason, 'stale_run_id');
  assert.equal(sm.checkAction('move', 'none', 2).allowed, true);

  // クリアしてリザルトへ
  const result = sm.completeStage('clear', 18_500);
  assert.ok(result !== null);
  assert.equal(result.runId, 2);
  assert.equal(result.stageId, 'practice_abstract');
  assert.equal(result.stageTitleJa, getVrStageTitleJa('practice_abstract'));
  assert.equal(result.outcome, 'clear');
  assert.equal(result.practiceScore, computePracticeScore(18_500));
  assert.equal(result.isNewBestScore, true);
  assert.equal(sm.getPhase(), 'result');

  // リザルト中は VR アクション拒否
  assert.equal(sm.checkAction('move', 'none', 2).reason, 'inactive_phase');

  // 街へ退出開始→完了
  const returnedSnap = sm.beginReturnToCity();
  assert.ok(returnedSnap !== null);
  assert.equal(sm.getPhase(), 'returning');
  assert.equal(sm.getActiveRunId(), 0);
  assert.equal(returnedSnap.area, 'takeshiba');
  assert.equal(returnedSnap.playerX, 89.0);
  // walletBalanceAtEntryRef は入場時の参照ログのみ（1500）であり、ライブ財布（2300）を上書きしない
  assert.equal(returnedSnap.walletBalanceAtEntryRef, 1500);

  // 街側復帰ハンドラの正しい契約：位置・姿勢のみ復元し、財布残高は絶対に上書きしない
  const restoredCityState = {
    area: returnedSnap.area,
    x: returnedSnap.playerX,
    y: returnedSnap.playerY,
    z: returnedSnap.playerZ,
    yaw: returnedSnap.playerYaw,
    walletBalance: liveCityWallet.balance, // 2300 のまま維持
  };
  sm.completeReturnToCity();

  assert.equal(sm.getPhase(), 'city');
  assert.equal(sm.getActiveRunId(), 0);
  assert.equal(sm.getActiveStageId(), null);
  assert.equal(sm.getReturnSnapshot(), null);
  assert.equal(restoredCityState.walletBalance, 2300);

  // セーブ進捗が反映されていること
  const saveAfter = sm.getSaveRecord();
  assert.equal(saveAfter.unlockedPracticeClear, true);
  assert.equal(saveAfter.bestPracticeScore, computePracticeScore(18_500));
  assert.equal(saveAfter.bestPracticeTimeMs, 18_500);

  assert.ok(phaseLog.length >= 6);
  unsubscribe();
  assert.equal(sm.getListenerCount(), 0);
});

// 8. 10往復シミュレーションでリスナー残存 0・状態リーク 0・runId 重複 0（厳密単調増加）であること
test('8. 10 round-trips simulation has 0 leaked listeners, 0 state leaks, and strictly monotonic runIds', () => {
  const sm = new VrSafetyStateMachine({
    accessMode: 'action',
    guardianUnlocked: true,
  });

  const seenRunIds = new Set<number>();
  let previousRunId = 0;

  for (let round = 1; round <= 10; round += 1) {
    let localEvents = 0;
    const unsub = sm.subscribe(() => {
      localEvents += 1;
    });
    assert.equal(sm.getListenerCount(), 1);

    assert.equal(sm.getPhase(), 'city');
    assert.equal(sm.getActiveRunId(), 0);
    assert.equal(sm.getActiveStageId(), null);
    assert.equal(sm.getReturnSnapshot(), null);

    assert.equal(sm.openLobby(), true);

    const stageId: VrStageId =
      round % 2 === 1 ? 'practice_abstract' : 'chapter1_lab';
    const enterRes = sm.enterStage(
      stageId,
      makeSnapshot({ playerX: 80 + round, walletBalanceAtEntryRef: 1000 + round * 100 }),
    );
    assert.equal(enterRes.ok, true);
    assert.ok(enterRes.runId > previousRunId, 'enterStage runId must strictly increase');
    assert.equal(seenRunIds.has(enterRes.runId), false, 'runId must never repeat');
    seenRunIds.add(enterRes.runId);
    previousRunId = enterRes.runId;

    // 偶数ラウンドは再戦を挟む
    let activeRunId = enterRes.runId;
    if (round % 2 === 0) {
      const retry = sm.restartStage();
      assert.equal(retry.ok, true);
      assert.ok(retry.runId > previousRunId, 'restartStage runId must strictly increase');
      assert.equal(seenRunIds.has(retry.runId), false, 'restart runId must never repeat');
      seenRunIds.add(retry.runId);
      previousRunId = retry.runId;
      // 旧 runId は即座に失効
      assert.equal(
        sm.checkAction('move', 'none', enterRes.runId).reason,
        'stale_run_id',
      );
      activeRunId = retry.runId;
    }

    // アクティブ runId のみ有効
    assert.equal(sm.checkAction('move', 'none', activeRunId).allowed, true);

    // 3ラウンドに1回は result -> lobby -> closeLobby 経路、それ以外は result -> beginReturnToCity -> completeReturnToCity
    const resSnap = sm.completeStage(
      round % 3 === 0 ? 'aborted' : 'clear',
      12_000 + round * 500,
    );
    assert.ok(resSnap !== null);
    assert.equal(resSnap.runId, activeRunId);

    if (round % 3 === 0) {
      assert.equal(sm.returnToLobbyFromResult(), true);
      assert.equal(sm.getPhase(), 'lobby');
      assert.equal(sm.closeLobby(), true);
    } else {
      const ret = sm.beginReturnToCity();
      assert.ok(ret !== null);
      assert.equal(ret.playerX, 80 + round);
      sm.completeReturnToCity();
    }

    assert.equal(sm.getPhase(), 'city');
    assert.equal(sm.getActiveRunId(), 0);
    assert.equal(sm.getActiveStageId(), null);
    assert.equal(sm.getReturnSnapshot(), null);
    assert.ok(localEvents >= 4);

    // ラウンド終了時に購読解除
    unsub();
    assert.equal(sm.getListenerCount(), 0);
  }

  // 10往復（5回再戦含む）で合計 15 個のユニーク単調増加 runId
  assert.equal(seenRunIds.size, 15);
  assert.equal(previousRunId, 15);

  // dispose() でもリスナー 0 とクリーン状態が保証される
  sm.subscribe(() => {});
  sm.subscribe(() => {});
  assert.equal(sm.getListenerCount(), 2);
  sm.dispose();
  assert.equal(sm.getListenerCount(), 0);
  assert.equal(sm.getPhase(), 'city');
  assert.equal(sm.getActiveRunId(), 0);
});

// 9. 旧セーブデータ（zeroFrontier 未定義 / null / 破損オブジェクト）からの安全なデフォルト復元
test('9. Legacy save backward compatibility (undefined / null / corrupted / inconsistent saves)', () => {
  const expectedDefault = {
    accessMode: 'family',
    guardianUnlocked: false,
    totalDives: 0,
    unlockedPracticeClear: false,
    bestPracticeScore: 0,
    bestPracticeTimeMs: null,
    chapter1Cleared: false,
  };

  assert.deepEqual(sanitizeZeroFrontierSave(undefined), expectedDefault);
  assert.deepEqual(sanitizeZeroFrontierSave(null), expectedDefault);
  assert.deepEqual(sanitizeZeroFrontierSave('corrupted'), expectedDefault);
  assert.deepEqual(sanitizeZeroFrontierSave(12345), expectedDefault);
  assert.deepEqual(sanitizeZeroFrontierSave([]), expectedDefault);
  assert.deepEqual(sanitizeZeroFrontierSave({}), expectedDefault);

  // 破損フィールド混在オブジェクトの正規化
  const corrupted = sanitizeZeroFrontierSave({
    accessMode: 'god_mode',
    guardianUnlocked: 'yes',
    totalDives: -50,
    unlockedPracticeClear: 1,
    bestPracticeScore: Number.NaN,
    bestPracticeTimeMs: -100,
    chapter1Cleared: 'true',
  });
  assert.deepEqual(corrupted, expectedDefault);

  // 不整合データ（action だが guardianUnlocked=false）は安全側 family へ降格
  const inconsistent = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: false,
    totalDives: 3.9,
    unlockedPracticeClear: true,
    bestPracticeScore: 875.4,
    bestPracticeTimeMs: 22450.6,
    chapter1Cleared: false,
  });
  assert.deepEqual(inconsistent, {
    accessMode: 'family',
    guardianUnlocked: false,
    totalDives: 3,
    unlockedPracticeClear: true,
    bestPracticeScore: 875,
    bestPracticeTimeMs: 22451,
    chapter1Cleared: false,
  });

  // 正当な action セーブ（guardianUnlocked=true）はそのまま維持
  const legitimate = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    totalDives: 12,
    unlockedPracticeClear: true,
    bestPracticeScore: 950,
    bestPracticeTimeMs: 14800,
    chapter1Cleared: true,
  });
  assert.deepEqual(legitimate, {
    accessMode: 'action',
    guardianUnlocked: true,
    totalDives: 12,
    unlockedPracticeClear: true,
    bestPracticeScore: 950,
    bestPracticeTimeMs: 14800,
    chapter1Cleared: true,
  });

  // VrSafetyStateMachine.restoreFromSave でも安全復元
  const sm = new VrSafetyStateMachine();
  const restored = sm.restoreFromSave(undefined);
  assert.deepEqual(restored, expectedDefault);
  assert.equal(sm.getAccessMode(), 'family');

  const restoredLegit = sm.restoreFromSave(legitimate);
  assert.deepEqual(restoredLegit, legitimate);
  assert.equal(sm.getAccessMode(), 'action');
  assert.equal(sm.isGuardianUnlocked(), true);
});

// 10. ユーティリティ関数（getVrStageTitleJa / computePracticeScore）の境界値検証
test('10. Stage title lookup and practice score boundary checks', () => {
  assert.equal(getVrStageTitleJa('practice_abstract'), 'ちゅうしょう れんしゅうしつ');
  assert.equal(getVrStageTitleJa('chapter1_lab'), '第1章：ぼうそう けんきゅうじょ');
  assert.equal(getVrStageTitleJa(null), '');

  assert.equal(computePracticeScore(0), 1000);
  assert.equal(computePracticeScore(10_000), 1000);
  assert.equal(computePracticeScore(20_000), 900);
  assert.equal(computePracticeScore(60_000), 500);
  assert.equal(computePracticeScore(200_000), 100);
  assert.equal(computePracticeScore(-500), 1000);
  assert.equal(computePracticeScore(Number.NaN), 500);
});

// 11. PR #7: seenStoryMissionIds サニタイズ＆旧セーブ後方互換テスト
test('11. seenStoryMissionIds sanitizes aliases, deduplicates, drops invalid entries, and preserves legacy saves', () => {
  const legacy = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    totalDives: 3,
    unlockedPracticeClear: false,
    bestPracticeScore: 0,
    bestPracticeTimeMs: null,
    chapter1Cleared: false,
  });
  assert.equal(legacy.seenStoryMissionIds, undefined);

  const sanitized = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    totalDives: 5,
    unlockedPracticeClear: true,
    bestPracticeScore: 900,
    bestPracticeTimeMs: 15000,
    chapter1Cleared: true,
    seenStoryMissionIds: [
      'chapter1_sim',
      'chapter1_lab',
      'unknown_stage',
      123,
      null,
      'chapter1_boss_atlas',
      'sector02_cyber_takeshiba',
      'sector02_cyber_takeshiba',
    ],
  });
  assert.deepEqual(sanitized.seenStoryMissionIds, [
    'chapter1_lab',
    'chapter1_boss_atlas',
    'sector02_cyber_takeshiba',
  ]);

  const sm = new VrSafetyStateMachine(sanitized);
  assert.deepEqual(sm.getSaveRecord().seenStoryMissionIds, [
    'chapter1_lab',
    'chapter1_boss_atlas',
    'sector02_cyber_takeshiba',
  ]);

  const malformed = sanitizeZeroFrontierSave({
    accessMode: 'family',
    guardianUnlocked: false,
    seenStoryMissionIds: 'invalid',
  });
  assert.deepEqual(malformed.seenStoryMissionIds, []);
});

// 12. PR #10A: suitCustom サニタイズ＆旧セーブ後方互換テスト
test('12. suitCustom preserves legacy saves, falls back invalid IDs, and deduplicates unlocked lists', () => {
  const legacy = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    totalDives: 2,
    unlockedPracticeClear: false,
    bestPracticeScore: 0,
    bestPracticeTimeMs: null,
    chapter1Cleared: false,
  });
  assert.equal(legacy.suitCustom, undefined);

  const sanitized = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    totalDives: 4,
    unlockedPracticeClear: true,
    bestPracticeScore: 800,
    bestPracticeTimeMs: 12000,
    chapter1Cleared: true,
    suitCustom: {
      colorId: 'phantom_zero',
      headId: 'head_sovereign_crown',
      shoulderId: 'shoulder_blade_fins',
      backId: 'back_zero_halo',
      purchasedIds: [
        'phantom_zero',
        'phantom_zero',
        'bad_item_id',
        123,
        null,
        'back_zero_halo',
      ],
      worldUnlockedIds: [
        'stealth_obsidian',
        'stealth_obsidian',
        'unknown_world_part',
      ],
    },
  });
  assert.deepEqual(sanitized.suitCustom, {
    colorId: 'phantom_zero',
    headId: 'head_sovereign_crown',
    shoulderId: 'shoulder_blade_fins',
    backId: 'back_zero_halo',
    purchasedIds: ['phantom_zero', 'back_zero_halo'],
    worldUnlockedIds: ['stealth_obsidian'],
  });

  const sm = new VrSafetyStateMachine(sanitized);
  const fromSm = sm.getSaveRecord();
  assert.deepEqual(fromSm.suitCustom, sanitized.suitCustom);
  // 返却配列の破壊が内部状態へ漏れないことも確認
  fromSm.suitCustom?.purchasedIds.push('unit_white');
  assert.deepEqual(sm.getSaveRecord().suitCustom?.purchasedIds, [
    'phantom_zero',
    'back_zero_halo',
  ]);

  const invalid = sanitizeVrSuitCustomSave({
    colorId: 'not_a_color',
    headId: 'back_zero_halo', // 別スロットIDは初期値へフォールバック
    shoulderId: 999,
    backId: null,
    purchasedIds: 'corrupted',
    worldUnlockedIds: { bad: true },
  });
  assert.deepEqual(invalid, {
    colorId: 'unit_white',
    headId: 'head_standard',
    shoulderId: 'shoulder_standard',
    backId: 'back_standard',
    purchasedIds: [],
    worldUnlockedIds: [],
  });

  assert.deepEqual(sanitizeVrSuitCustomSave(null), {
    colorId: 'unit_white',
    headId: 'head_standard',
    shoulderId: 'shoulder_standard',
    backId: 'back_standard',
    purchasedIds: [],
    worldUnlockedIds: [],
  });
});

test('PR #10B: worldLink セーブ後方互換サニタイズ＆防御的クローン', () => {
  // 1. 旧セーブ（worldLink 欠落）は undefined のまま保持され defaultSave も破壊されない
  const defSave = createDefaultZeroFrontierSave();
  assert.equal(defSave.worldLink, undefined);
  const oldSave = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    totalDives: 3,
    unlockedPracticeClear: true,
    bestPracticeScore: 500,
    bestPracticeTimeMs: 12000,
    chapter1Cleared: true,
  });
  assert.equal(oldSave.worldLink, undefined);

  // 2. 正常値・重複・不正 ID 混在データ
  const sanitized = sanitizeZeroFrontierSave({
    accessMode: 'action',
    guardianUnlocked: true,
    worldLink: {
      metOffBlaze: true,
      claimedBlazeColor: true,
      claimedBlazeShoulder: 'yes', // boolean 以外は false
      metHiddenBroker: 1, // boolean 以外は false
      brokerPurchasedIds: [
        'head_dual_blade',
        'head_dual_blade',
        'invalid_part_id',
        null,
        42,
        'back_holo_wings',
      ],
    },
  });
  assert.deepEqual(sanitized.worldLink, {
    metOffBlaze: true,
    claimedBlazeColor: true,
    claimedBlazeShoulder: false,
    metHiddenBroker: false,
    brokerPurchasedIds: ['head_dual_blade', 'back_holo_wings'],
  });

  // 3. VrSafetyStateMachine からの返却配列を破壊しても内部状態へ漏れない
  const sm = new VrSafetyStateMachine(sanitized);
  const fromSm = sm.getSaveRecord();
  assert.deepEqual(fromSm.worldLink, sanitized.worldLink);
  fromSm.worldLink?.brokerPurchasedIds.push('unit_white');
  assert.deepEqual(sm.getSaveRecord().worldLink?.brokerPurchasedIds, [
    'head_dual_blade',
    'back_holo_wings',
  ]);

  // 4. 破損／null 入力はデフォルト値へ安全フォールバック
  assert.deepEqual(sanitizeVrWorldLinkSave(null), createDefaultVrWorldLinkSave());
  assert.deepEqual(sanitizeVrWorldLinkSave([]), createDefaultVrWorldLinkSave());
  assert.deepEqual(
    sanitizeVrWorldLinkSave({
      metOffBlaze: 'true',
      brokerPurchasedIds: 'corrupted',
    }),
    createDefaultVrWorldLinkSave(),
  );
});

console.log(`\nALL ${passed} VR SAFETY GUARD TESTS PASSED.`);
