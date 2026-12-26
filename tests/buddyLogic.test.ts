import assert from 'node:assert/strict';
import {
  BUDDY_BOND_LEVEL_THRESHOLDS,
  BUDDY_BOND_TITLES,
  BUDDY_DISPLAY_NAME,
  BUDDY_EMOTIONS,
  BUDDY_GLOBAL_CHATTER_COOLDOWN_SEC,
  BUDDY_ID,
  BUDDY_MIN_GROUND_CLEARANCE_M,
  BUDDY_WARP_DISTANCE_M,
  applyBuddyBondGain,
  computeBuddyBondLevel,
  computeBuddyTargetPosition,
  countTotalBuddyDialogueLines,
  createBuddyChatterState,
  createDefaultBuddySave,
  getBuddyBondTitle,
  getNextBondLevelThreshold,
  resolveEffectiveBuddyEmotion,
  sanitizeBuddySave,
  shouldBuddyWarp,
  trySelectBuddyChatter,
  type BuddyContextSnapshot,
  type BuddyExternalDirective,
} from '../src/engine/buddyLogic.ts';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

function makeBaseContext(
  patch?: Partial<BuddyContextSnapshot>,
): BuddyContextSnapshot {
  return {
    area: 'city',
    timeOfDay: 'day',
    weather: 'sunny',
    mode: 'foot',
    isInsideHome: false,
    sharkWarningLevel: 0,
    treasureSensorBand: 'idle',
    kuroshioStage: 'not_started',
    bondLevel: 1,
    idleDurationSec: 0,
    ...patch,
  };
}

// 1. 基本識別子・9種感情・40種以上セリフカタログ検証
test('Identity, 9 emotions, and 40+ dialogue lines catalog', () => {
  assert.equal(BUDDY_ID, 'kaccho');
  assert.equal(BUDDY_DISPLAY_NAME, 'カッチョ');
  assert.equal(BUDDY_EMOTIONS.length, 9);
  const totalLines = countTotalBuddyDialogueLines();
  assert.ok(
    totalLines >= 40,
    `Expected >= 40 dialogue lines, got ${totalLines}`,
  );
});

// 2. 徒歩・運転・水上バイク・うみづり・カメラ専有モードの目標座標＆地面クリアランス(>= groundY + 1.05m)検証
test('Target position across foot, vehicle, watercraft, fishing, and camera_exclusive modes', () => {
  // 徒歩（yaw=0 → 前進+Z, 右肩-X）: local right +0.68, fwd -0.78, height +1.55
  const foot = computeBuddyTargetPosition({
    mode: 'foot',
    playerX: 10,
    playerY: 0,
    playerZ: 20,
    playerYaw: 0,
    groundY: 0,
    idleDurationSec: 0,
    elapsedSec: 0,
  });
  assert.equal(foot.shouldHide, false);
  assert.ok(Math.abs(foot.x - (10 - 0.68)) < 1e-4);
  assert.ok(Math.abs(foot.z - (20 - 0.78)) < 1e-4);
  assert.ok(Math.abs(foot.y - 1.55) < 1e-4);
  assert.ok(foot.y >= 0 + BUDDY_MIN_GROUND_CLEARANCE_M);

  // 徒歩アイドル回り込み（idleDurationSec > 3.5s で斜め前へ）
  const footIdleCharm = computeBuddyTargetPosition({
    mode: 'foot',
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerYaw: 0,
    groundY: 0,
    idleDurationSec: 5.5,
    elapsedSec: 5.5,
  });
  assert.equal(footIdleCharm.isFrontCharming, true);
  assert.ok(footIdleCharm.z > 0.5, 'Idle charm should move in front of player');

  // 運転モード（右斜め上高速並走: right +1.70, fwd -0.80, y +1.90）
  const vehicle = computeBuddyTargetPosition({
    mode: 'vehicle',
    playerX: 5,
    playerY: 0.4,
    playerZ: -10,
    playerYaw: 0,
    groundY: 0,
    idleDurationSec: 0,
    elapsedSec: 1,
  });
  assert.equal(vehicle.shouldHide, false);
  assert.ok(Math.abs(vehicle.x - (5 - 1.7)) < 1e-4);
  assert.ok(Math.abs(vehicle.z - (-10 - 0.8)) < 1e-4);
  assert.ok(Math.abs(vehicle.y - 2.3) < 1e-4);
  assert.ok(vehicle.stiffnessScale > 2.0);

  // 水上バイクモード（水面+2.05m、波飛沫の上空並走）
  const watercraft = computeBuddyTargetPosition({
    mode: 'watercraft',
    playerX: 30,
    playerY: 0.1,
    playerZ: -40,
    playerYaw: 0,
    groundY: -2.0,
    waterY: 0.0,
    idleDurationSec: 0,
    elapsedSec: 2,
  });
  assert.equal(watercraft.shouldHide, false);
  assert.ok(watercraft.y >= 0.0 + BUDDY_MIN_GROUND_CLEARANCE_M);
  assert.ok(Math.abs(watercraft.y - 2.15) < 1e-4);

  // うみづりモード（カメラ〜ウキ視界を塞がない横待機）
  const fishing = computeBuddyTargetPosition({
    mode: 'fishing',
    playerX: -20,
    playerY: 1.0,
    playerZ: 15,
    playerYaw: 0,
    fishingAimYaw: 0,
    fishingSide: 1,
    groundY: 1.0,
    waterY: 0.0,
    idleDurationSec: 0,
    elapsedSec: 3,
  });
  assert.equal(fishing.shouldHide, false);
  assert.ok(Math.abs(fishing.x - (-20 - 1.42)) < 1e-4);
  assert.ok(fishing.y >= 1.0 + BUDDY_MIN_GROUND_CLEARANCE_M);

  // 急勾配・地面隆起時の groundY + 1.05m クランプ検証
  const steepClamp = computeBuddyTargetPosition({
    mode: 'foot',
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerYaw: 0,
    groundY: 3.4,
    idleDurationSec: 0,
    elapsedSec: 0,
  });
  assert.ok(
    steepClamp.y >= 3.4 + BUDDY_MIN_GROUND_CLEARANCE_M - 1e-6,
    `Expected y >= 4.45, got ${steepClamp.y}`,
  );

  // カメラ専有演出（双眼鏡・TV特番・開錠シネマティック）時は非表示退避
  const hidden = computeBuddyTargetPosition({
    mode: 'camera_exclusive',
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerYaw: 0,
    groundY: 0,
    idleDurationSec: 0,
    elapsedSec: 0,
  });
  assert.equal(hidden.shouldHide, true);
});

// 3. 18m超離脱時のワープ復帰判定
test('Warp recovery threshold at 18m', () => {
  assert.equal(BUDDY_WARP_DISTANCE_M, 18.0);
  assert.equal(shouldBuddyWarp(0, 1.5, 0, 17.99, 1.5, 0), false);
  assert.equal(shouldBuddyWarp(0, 1.5, 0, 18.0, 1.5, 0), false);
  assert.equal(shouldBuddyWarp(0, 1.5, 0, 18.01, 1.5, 0), true);
  assert.equal(shouldBuddyWarp(0, 1.5, 0, 13.0, 1.5, 13.0), true); // ~18.38m
});

// 4. なかよし度（bondPoints → bondLevel 1〜5）境界値＆レベルアップ＆称号判定
test('Bond level thresholds, level-up transitions, and titles', () => {
  assert.deepEqual([...BUDDY_BOND_LEVEL_THRESHOLDS], [0, 25, 70, 140, 240]);
  assert.equal(computeBuddyBondLevel(0), 1);
  assert.equal(computeBuddyBondLevel(24), 1);
  assert.equal(computeBuddyBondLevel(25), 2);
  assert.equal(computeBuddyBondLevel(69), 2);
  assert.equal(computeBuddyBondLevel(70), 3);
  assert.equal(computeBuddyBondLevel(139), 3);
  assert.equal(computeBuddyBondLevel(140), 4);
  assert.equal(computeBuddyBondLevel(239), 4);
  assert.equal(computeBuddyBondLevel(240), 5);
  assert.equal(computeBuddyBondLevel(9999), 5);

  assert.equal(getBuddyBondTitle(1), BUDDY_BOND_TITLES[0]);
  assert.equal(getBuddyBondTitle(5), BUDDY_BOND_TITLES[4]);
  assert.equal(getNextBondLevelThreshold(1), 25);
  assert.equal(getNextBondLevelThreshold(4), 240);
  assert.equal(getNextBondLevelThreshold(5), null);

  let save = createDefaultBuddySave();
  const gain1 = applyBuddyBondGain(save, 20, true);
  assert.equal(gain1.leveledUp, false);
  assert.equal(gain1.newLevel, 1);
  assert.equal(gain1.nextSave.petCount, 1);
  assert.equal(gain1.nextSave.bondPoints, 20);

  save = gain1.nextSave;
  const gain2 = applyBuddyBondGain(save, 6, true);
  assert.equal(gain2.leveledUp, true);
  assert.equal(gain2.newLevel, 2);
  assert.equal(gain2.newTitle, BUDDY_BOND_TITLES[1]);
  assert.equal(gain2.nextSave.petCount, 2);
  assert.equal(gain2.nextSave.bondPoints, 26);
});

// 5. 状況別トーク選択（エリア・時間・サメ警告・釣果・黒潮号クリア後・自宅）＆クールダウン／優先割り込み制御
test('Situation chatter selection, global 7s cooldown, and priority interrupts', () => {
  const state = createBuddyChatterState();

  // エリア到着（非優先イベント）
  const areaCity = trySelectBuddyChatter(
    state,
    'area_city',
    makeBaseContext({ area: 'city' }),
    10.0,
  );
  assert.ok(areaCity !== null);

  // 3秒後の別非優先イベント（時間帯）は 7秒全体クールダウンでブロックされる
  const blockedTime = trySelectBuddyChatter(
    state,
    'time_sunset',
    makeBaseContext({ timeOfDay: 'sunset' }),
    13.0,
  );
  assert.equal(blockedTime, null);

  // しかし優先イベント（サメ警告）は即時割り込み可能で alert 表情になる
  const sharkAlert = trySelectBuddyChatter(
    state,
    'shark_alert',
    makeBaseContext({ area: 'island', mode: 'watercraft', sharkWarningLevel: 0.8 }),
    13.5,
  );
  assert.ok(sharkAlert !== null);
  assert.equal(sharkAlert.emotion, 'alert');
  assert.equal(sharkAlert.voice, 'alert');
  assert.equal(sharkAlert.priority, true);

  // 大物釣果も優先イベントとして即時割り込み可能
  const bigCatch = trySelectBuddyChatter(
    state,
    'fishing_catch_big',
    makeBaseContext({ area: 'island', mode: 'fishing' }),
    14.5,
  );
  assert.ok(bigCatch !== null);
  assert.equal(bigCatch.priority, true);

  // 7秒以上経過後（14.5 + 7.5 = 22.0）なら非優先イベント（自宅帰宅）が発火可能
  const homeReturn = trySelectBuddyChatter(
    state,
    'home_return',
    makeBaseContext({ area: 'city', isInsideHome: true }),
    22.0,
  );
  assert.ok(homeReturn !== null);

  // 黒潮号クリア後の「はなす」トーク選択（しおかぜじま＋completed）
  const talkState = createBuddyChatterState();
  const kuroshioTalk = trySelectBuddyChatter(
    talkState,
    'talk',
    makeBaseContext({ area: 'island', kuroshioStage: 'completed' }),
    30.0,
  );
  assert.ok(kuroshioTalk !== null);
  assert.equal(kuroshioTalk.category, 'kuroshio_completed');

  // 自宅での「はなす」トーク選択
  const homeTalk = trySelectBuddyChatter(
    createBuddyChatterState(),
    'talk',
    makeBaseContext({ isInsideHome: true }),
    40.0,
  );
  assert.ok(homeTalk !== null);
  assert.equal(homeTalk.category, 'home_return');

  // 7秒定数確認
  assert.ok(BUDDY_GLOBAL_CHATTER_COOLDOWN_SEC >= 7.0);
});

// 6. セーブ後方互換（buddyKaccho 未定義の旧セーブJSONからの安全なデフォルト復元）
test('Backward-compatible save restoration when buddyKaccho is missing or malformed', () => {
  const legacySaveJson = JSON.stringify({
    version: 1,
    updatedAtIso: '2026-01-01T00:00:00.000Z',
    timeOfDay: 'day',
    weather: 'sunny',
    spawnAtHome: 'home_front',
    garage: { slots: [null, null, null, null], activeSlotIndex: null },
    // buddyKaccho フィールドが存在しない旧セーブ
  });
  const parsed = JSON.parse(legacySaveJson) as Record<string, unknown>;
  assert.equal(parsed.buddyKaccho, undefined);

  const restored = sanitizeBuddySave(parsed.buddyKaccho);
  assert.deepEqual(restored, {
    enabled: true,
    bondPoints: 0,
    bondLevel: 1,
    petCount: 0,
  });

  // 不正値・負数・範囲外レベルも安全正規化される
  const sanitizedMalformed = sanitizeBuddySave({
    enabled: 'yes',
    bondPoints: -50,
    bondLevel: 99,
    petCount: Number.NaN,
  });
  assert.equal(sanitizedMalformed.enabled, true);
  assert.equal(sanitizedMalformed.bondPoints, 0);
  assert.equal(sanitizedMalformed.bondLevel, 5);
  assert.equal(sanitizedMalformed.petCount, 0);

  // 正常値の復元（bondPoints から自動的に整合する bondLevel を算出）
  const restoredValid = sanitizeBuddySave({
    enabled: false,
    bondPoints: 145,
    bondLevel: 1,
    petCount: 12,
  });
  assert.deepEqual(restoredValid, {
    enabled: false,
    bondPoints: 145,
    bondLevel: 4,
    petCount: 12,
  });
});

// 7. 外部ディレクティブ（将来 ZERO FRONTIER 支援ドローン連携フック）の適用と復帰
test('External directive overrides emotion, target position, and chatter suppression cleanly', () => {
  const directive: BuddyExternalDirective = {
    overrideEmotion: 'alert',
    lookAtTarget: { x: 100, y: 2, z: -50 },
    overrideTargetPos: { x: 4, y: 0.2, z: -6 },
    suppressChatter: true,
  };

  // 表情上書き＆解除後の復帰
  assert.equal(resolveEffectiveBuddyEmotion('happy', directive), 'alert');
  assert.equal(resolveEffectiveBuddyEmotion('happy', null), 'happy');
  assert.equal(
    resolveEffectiveBuddyEmotion('curious', { overrideEmotion: null }),
    'curious',
  );

  // 目標座標上書き時も地面クリアランス（groundY + 1.05m）クランプを厳守
  const overriddenPos = computeBuddyTargetPosition({
    mode: 'foot',
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerYaw: 0,
    groundY: 1.0,
    idleDurationSec: 0,
    elapsedSec: 0,
    externalDirective: directive,
  });
  assert.equal(overriddenPos.x, 4);
  assert.equal(overriddenPos.z, -6);
  assert.ok(
    overriddenPos.y >= 1.0 + BUDDY_MIN_GROUND_CLEARANCE_M - 1e-6,
    'Overridden target Y must still clamp above ground clearance',
  );

  // suppressChatter=true では環境雑談を抑止し、優先イベントは通過させる
  const chatterState = createBuddyChatterState();
  const suppressedAmbient = trySelectBuddyChatter(
    chatterState,
    'idle_chatter',
    makeBaseContext({ idleDurationSec: 20 }),
    100.0,
    directive,
  );
  assert.equal(suppressedAmbient, null);

  const allowedPriority = trySelectBuddyChatter(
    chatterState,
    'shark_alert',
    makeBaseContext({ sharkWarningLevel: 0.9 }),
    100.0,
    directive,
  );
  assert.ok(allowedPriority !== null);
  assert.equal(allowedPriority.emotion, 'alert');
});

console.log(`\nALL ${passed} BUDDY LOGIC TESTS PASSED!`);
