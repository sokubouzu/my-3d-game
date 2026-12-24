import assert from 'node:assert/strict';
import {
  CROWD_ANIM_NAMES,
  CROWD_LOD_FAR_M,
  CROWD_LOD_MID_M,
  CROWD_LOD_NEAR_M,
  CROWD_MAX_ACCUMULATED_DT_SEC,
  CROWD_MODEL_IDS,
  CROWD_TALKABLE_NPC_CLEARANCE_M,
  MAX_CROWD_POOL_SIZE,
  MAX_CROWD_REALTIME_SHADOWS,
  assignCrowdShadows,
  classifyCrowdLod,
  computeAgeBehaviorParams,
  computeBenchSeatPose,
  computeBenchSeatRootY,
  computeGroundedRootY,
  computeVehicleAvoidance,
  findCrowdBenchById,
  getCrowdGuardZonesForArea,
  getCrowdLodUpdateInterval,
  getCrowdRosterForArea,
  isClearOfGuardZones,
  isHipsPositionTrackName,
  lockHipsHorizontalInPlace,
  normalizeCrowdClipName,
  pushPointOutsideGuardZones,
  resolveNextCrowdState,
  shouldLockHipsHorizontal,
  stepCrowdLodMixer,
  type CrowdAreaId,
  type CrowdShadowCandidate,
} from '../src/engine/crowdNpcLogic.ts';
import {
  ISLAND_DECK_RECT,
  ISLAND_PIER_RECT,
  getIslandShoreSignedDist,
} from '../src/world/islandAreaConfig.ts';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 1. 距離別 LOD 帯域判定・フレーム分散間隔・蓄積 dt 上限クランプ (0.25s)
test('LOD distance bands and update intervals', () => {
  assert.equal(classifyCrowdLod(0), 'near');
  assert.equal(classifyCrowdLod(CROWD_LOD_NEAR_M), 'near');
  assert.equal(classifyCrowdLod(20.01), 'mid');
  assert.equal(classifyCrowdLod(CROWD_LOD_MID_M), 'mid');
  assert.equal(classifyCrowdLod(45.01), 'far');
  assert.equal(classifyCrowdLod(CROWD_LOD_FAR_M), 'far');
  assert.equal(classifyCrowdLod(80.01), 'culled');
  assert.equal(classifyCrowdLod(Number.NaN), 'culled');

  assert.equal(getCrowdLodUpdateInterval('near'), 1);
  assert.equal(getCrowdLodUpdateInterval('mid'), 3);
  assert.equal(getCrowdLodUpdateInterval('far'), 6);
  assert.equal(getCrowdLodUpdateInterval('culled'), 0);
});

test('Frame-staggered mixer step and 0.25s accumulated dt clamp', () => {
  // near (<=20m): 毎フレーム更新
  const nearStep = stepCrowdLodMixer(12, true, 1, 2, 0.016, 0);
  assert.equal(nearStep.lodBand, 'near');
  assert.equal(nearStep.isVisible, true);
  assert.equal(nearStep.shouldUpdateMixer, true);
  assert.ok(Math.abs(nearStep.mixerDt - 0.016) < 1e-6);
  assert.equal(nearStep.nextAccumulatedDt, 0);

  // mid (20..45m): (frameCount + npcIndex) % 3 === 0 で更新、それ以外は蓄積
  let acc = 0;
  const npcIndex = 1;
  // frame 0: (0+1)%3 = 1 -> skip
  const m0 = stepCrowdLodMixer(30, true, 0, npcIndex, 0.016, acc);
  assert.equal(m0.shouldUpdateMixer, false);
  assert.equal(m0.mixerDt, 0);
  acc = m0.nextAccumulatedDt;
  assert.ok(Math.abs(acc - 0.016) < 1e-6);

  // frame 1: (1+1)%3 = 2 -> skip
  const m1 = stepCrowdLodMixer(30, true, 1, npcIndex, 0.016, acc);
  assert.equal(m1.shouldUpdateMixer, false);
  acc = m1.nextAccumulatedDt;
  assert.ok(Math.abs(acc - 0.032) < 1e-6);

  // frame 2: (2+1)%3 = 0 -> update with accumulated 0.048s
  const m2 = stepCrowdLodMixer(30, true, 2, npcIndex, 0.016, acc);
  assert.equal(m2.shouldUpdateMixer, true);
  assert.ok(Math.abs(m2.mixerDt - 0.048) < 1e-6);
  assert.equal(m2.nextAccumulatedDt, 0);

  // far (45..80m): (frameCount + npcIndex) % 6 === 0 で更新 & 0.25s クランプ
  const farSkip = stepCrowdLodMixer(60, true, 1, 0, 0.1, 0.2);
  assert.equal(farSkip.shouldUpdateMixer, false);
  assert.equal(farSkip.nextAccumulatedDt, CROWD_MAX_ACCUMULATED_DT_SEC);

  const farHit = stepCrowdLodMixer(60, true, 6, 0, 0.1, 0.22);
  assert.equal(farHit.shouldUpdateMixer, true);
  assert.equal(farHit.mixerDt, CROWD_MAX_ACCUMULATED_DT_SEC);
  assert.equal(farHit.nextAccumulatedDt, 0);
});

// 2. 視錐台外および 80m 超での mixer 更新スキップ
test('Frustum-culled and >80m NPCs skip mixer updates', () => {
  const outFrustum = stepCrowdLodMixer(10, false, 3, 0, 0.016, 0);
  assert.equal(outFrustum.isVisible, true);
  assert.equal(outFrustum.shouldUpdateMixer, false);
  assert.equal(outFrustum.mixerDt, 0);

  const culled = stepCrowdLodMixer(82, true, 6, 0, 0.016, 0.1);
  assert.equal(culled.lodBand, 'culled');
  assert.equal(culled.isVisible, false);
  assert.equal(culled.shouldUpdateMixer, false);
  assert.equal(culled.mixerDt, 0);
  assert.equal(culled.nextAccumulatedDt, 0);
});

// 3. リアルタイム影 castShadow 上位6体(20m以内可視)＋残り/20〜45m丸影＋45m超OFF
test('Shadow assignment limits castShadow to top 6 visible within 20m and assigns blob/none accurately', () => {
  const candidates: CrowdShadowCandidate[] = [
    // 0..7: 8 visible in-frustum NPCs within 20m (unsorted distances)
    { index: 0, distanceMeters: 18.0, lodBand: 'near', isVisible: true, inFrustum: true },
    { index: 1, distanceMeters: 4.0, lodBand: 'near', isVisible: true, inFrustum: true },
    { index: 2, distanceMeters: 15.0, lodBand: 'near', isVisible: true, inFrustum: true },
    { index: 3, distanceMeters: 2.5, lodBand: 'near', isVisible: true, inFrustum: true },
    { index: 4, distanceMeters: 19.5, lodBand: 'near', isVisible: true, inFrustum: true },
    { index: 5, distanceMeters: 8.0, lodBand: 'near', isVisible: true, inFrustum: true },
    { index: 6, distanceMeters: 11.0, lodBand: 'near', isVisible: true, inFrustum: true },
    { index: 7, distanceMeters: 6.0, lodBand: 'near', isVisible: true, inFrustum: true },
    // 8: near but out of frustum -> must NOT steal realtime shadow slot; gets blob
    { index: 8, distanceMeters: 1.5, lodBand: 'near', isVisible: true, inFrustum: false },
    // 9..10: mid (20..45m) -> blob
    { index: 9, distanceMeters: 25.0, lodBand: 'mid', isVisible: true, inFrustum: true },
    { index: 10, distanceMeters: 44.5, lodBand: 'mid', isVisible: true, inFrustum: true },
    // 11..12: far (45..80m) and culled (>80m) -> none
    { index: 11, distanceMeters: 50.0, lodBand: 'far', isVisible: true, inFrustum: true },
    { index: 12, distanceMeters: 90.0, lodBand: 'culled', isVisible: false, inFrustum: true },
  ];

  const modes = assignCrowdShadows(candidates, MAX_CROWD_REALTIME_SHADOWS);
  const realtimeIndices = modes
    .map((m, idx) => (m === 'realtime' ? idx : -1))
    .filter((idx) => idx >= 0);

  // Closest 6 in-frustum within 20m are indices 3 (2.5m), 1 (4m), 7 (6m), 5 (8m), 6 (11m), 2 (15m)
  assert.equal(realtimeIndices.length, 6);
  assert.deepEqual(realtimeIndices.sort((a, b) => a - b), [1, 2, 3, 5, 6, 7]);

  // 7th and 8th within 20m (indices 0 and 4) get blob shadow
  assert.equal(modes[0], 'blob');
  assert.equal(modes[4], 'blob');
  // Out-of-frustum near NPC gets blob, not realtime
  assert.equal(modes[8], 'blob');
  // 20..45m mid NPCs get blob
  assert.equal(modes[9], 'blob');
  assert.equal(modes[10], 'blob');
  // >45m far and >80m culled get none (both castShadow and blob OFF)
  assert.equal(modes[11], 'none');
  assert.equal(modes[12], 'none');
});

// 4. 年齢別 timeScale と身長スケール (0.96..1.04) 仕様準拠
test('Age-based walkTimeScale and heightScale strictly match specification', () => {
  const seeds = [0, 0.25, 0.5, 0.75, 1];
  for (const modelId of CROWD_MODEL_IDS) {
    for (const s of seeds) {
      const p = computeAgeBehaviorParams(modelId, s);
      assert.ok(
        p.heightScale >= 0.96 - 1e-6 && p.heightScale <= 1.04 + 1e-6,
        `${modelId} heightScale out of range: ${p.heightScale}`,
      );
      if (modelId === 'npc_boy_01' || modelId === 'npc_girl_01') {
        assert.equal(p.category, 'child');
        assert.equal(p.walkTimeScale, 1.15);
        assert.ok(p.runChance >= 0.3);
      } else if (modelId === 'npc_grandpa_01' || modelId === 'npc_grandma_01') {
        assert.equal(p.category, 'elder');
        assert.ok(p.walkTimeScale >= 0.72 - 1e-6 && p.walkTimeScale <= 0.8 + 1e-6);
        assert.ok(p.benchRestPreference >= 0.5);
      } else {
        assert.equal(p.category, 'adult');
        assert.ok(p.walkTimeScale >= 0.95 - 1e-6 && p.walkTimeScale <= 1.05 + 1e-6);
      }
    }
  }
});

// 5. クリップ名正規化 ＆ Hips 水平移動 In-Place 固定（X/Z固定・Y保持）
test('Clip name normalization and Hips horizontal In-Place locking', () => {
  for (const animName of CROWD_ANIM_NAMES) {
    assert.equal(normalizeCrowdClipName(animName, `anim_${animName}.glb`), animName);
    assert.equal(
      normalizeCrowdClipName('mixamo.com', `anim_${animName}.glb`),
      animName,
    );
  }
  assert.equal(isHipsPositionTrackName('mixamorig:Hips.position'), true);
  assert.equal(isHipsPositionTrackName('mixamorigHips.position'), true);
  assert.equal(isHipsPositionTrackName('mixamorig:LeftLeg.position'), false);
  assert.equal(isHipsPositionTrackName('mixamorig:Hips.quaternion'), false);

  assert.equal(shouldLockHipsHorizontal('walking'), true);
  assert.equal(shouldLockHipsHorizontal('running'), true);
  assert.equal(shouldLockHipsHorizontal('start_walking'), true);
  assert.equal(shouldLockHipsHorizontal('stop_walking'), true);
  assert.equal(shouldLockHipsHorizontal('idle'), false);
  assert.equal(shouldLockHipsHorizontal('sitting'), false);

  const rawHips = new Float32Array([
    0.01, 0.895, 0.02, // frame 0
    0.04, 0.84, 0.91, // frame 1 (drifted +Z)
    -0.02, 0.905, 1.78, // frame 2 (drifted +Z)
  ]);
  const locked = lockHipsHorizontalInPlace(rawHips);
  assert.ok(Math.abs(locked[0] - 0.01) < 1e-6);
  assert.ok(Math.abs(locked[1] - 0.895) < 1e-6);
  assert.ok(Math.abs(locked[2] - 0.02) < 1e-6);

  assert.ok(Math.abs(locked[3] - 0.01) < 1e-6);
  assert.ok(Math.abs(locked[4] - 0.84) < 1e-6); // Y preserved!
  assert.ok(Math.abs(locked[5] - 0.02) < 1e-6);

  assert.ok(Math.abs(locked[6] - 0.01) < 1e-6);
  assert.ok(Math.abs(locked[7] - 0.905) < 1e-6); // Y preserved!
  assert.ok(Math.abs(locked[8] - 0.02) < 1e-6);
});

// 6. 歩行面接地・ベンチ座面着席高さ・車両回避・ステート遷移
test('Grounding, bench seating height, vehicle avoidance, and state transitions', () => {
  // Box3.min.y = 0.02, groundY = 1.5, scale = 1.0 -> rootY = 1.48 so sole hits 1.50
  assert.ok(Math.abs(computeGroundedRootY(1.5, 0.02, 1.0) - 1.48) < 1e-6);
  // Child boy standingMinY = 0.20, groundY = 0.55, scale = 1.0 -> rootY = 0.35
  assert.ok(Math.abs(computeGroundedRootY(0.55, 0.2, 1.0) - 0.35) < 1e-6);

  // Bench seat top at groundY(8.20) + deckOffsetY(0.06) + seatH(0.45) = 8.71m
  // With sittingHipsLocalY = 0.473, scale = 1.0, hipCushionOffset = 0.02 -> rootY = 8.73 - 0.473 = 8.257
  const seatRootY = computeBenchSeatRootY(8.2, 0.45, 0.473, 1.0, 0.06, 0.02);
  assert.ok(Math.abs(seatRootY - (8.26 + 0.45 + 0.02 - 0.473)) < 1e-6);

  // Pair seat pose places left & right symmetrically around bench center
  const bench = findCrowdBenchById('city', 'bench_park_c1');
  assert.ok(bench !== null);
  const leftPose = computeBenchSeatPose(bench, 'left');
  const rightPose = computeBenchSeatPose(bench, 'right');
  const pairDist = Math.hypot(leftPose.x - rightPose.x, leftPose.z - rightPose.z);
  assert.ok(Math.abs(pairDist - 0.76) < 1e-4);

  // Vehicle approaching NPC along +Z triggers sidewalk avoidance running
  const avoid = computeVehicleAvoidance(1.2, 10.0, [
    { x: 0.0, z: 5.0, vx: 0, vz: 8.0, speedMs: 8.0, radius: 1.8 },
  ]);
  assert.equal(avoid.active, true);
  assert.equal(avoid.shouldRun, true);
  assert.ok(avoid.escapeX > 0.4, `Expected escape toward +X sidewalk, got ${avoid.escapeX}`);

  // State machine transitions
  assert.equal(
    resolveNextCrowdState('walking', {
      stateElapsedSec: 1,
      targetDurationSec: 5,
      hasThreat: true,
      arrivedAtWaypoint: false,
      blockedByTrafficLight: false,
      wantsPause: false,
      wantsRun: false,
      prefersStandingIdle: false,
      hasSeatedPartner: false,
      shouldStandUpFromBench: false,
    }),
    'running',
  );
  assert.equal(
    resolveNextCrowdState('stop_walking', {
      stateElapsedSec: 1.0,
      targetDurationSec: 0.8,
      hasThreat: false,
      arrivedAtWaypoint: false,
      blockedByTrafficLight: false,
      wantsPause: false,
      wantsRun: false,
      prefersStandingIdle: true,
      hasSeatedPartner: false,
      shouldStandUpFromBench: false,
    }),
    'standing_idle',
  );
});

// 7. 全3エリアの住民数(15〜20体)・既存会話NPC 2.0m 離隔・しおかぜじま乾燥陸地検証
test('All 3 areas respect pool size, 2.0m talkable NPC clearance, and dry island placement', () => {
  const areas: readonly CrowdAreaId[] = ['city', 'takeshiba', 'island'];
  for (const area of areas) {
    const roster = getCrowdRosterForArea(area);
    const guards = getCrowdGuardZonesForArea(area);
    assert.ok(
      roster.length >= 15 && roster.length <= MAX_CROWD_POOL_SIZE,
      `${area} roster size ${roster.length} out of 15..20`,
    );

    for (const npc of roster) {
      if (npc.benchId) {
        const bench = findCrowdBenchById(area, npc.benchId);
        assert.ok(bench !== null, `${area}/${npc.id} missing bench ${npc.benchId}`);
        const pose = computeBenchSeatPose(bench, npc.seatSlot ?? 'single');
        assert.equal(
          isClearOfGuardZones(pose.x, pose.z, guards, CROWD_TALKABLE_NPC_CLEARANCE_M),
          true,
          `${area}/${npc.id} bench seat overlaps talkable NPC guard zone`,
        );
      }

      for (let w = 0; w < npc.waypoints.length; w += 1) {
        const wp = npc.waypoints[w];
        assert.equal(
          isClearOfGuardZones(wp.x, wp.z, guards, CROWD_TALKABLE_NPC_CLEARANCE_M),
          true,
          `${area}/${npc.id} wp[${w}] (${wp.x},${wp.z}) is within 2.0m of a talkable NPC`,
        );

        if (area === 'island') {
          const onPier =
            wp.x >= ISLAND_PIER_RECT.minX + 0.5 &&
            wp.x <= ISLAND_PIER_RECT.maxX - 0.5 &&
            wp.z >= ISLAND_PIER_RECT.minZ &&
            wp.z <= ISLAND_PIER_RECT.maxZ - 0.5;
          const onDeck =
            wp.x >= ISLAND_DECK_RECT.minX &&
            wp.x <= ISLAND_DECK_RECT.maxX &&
            wp.z >= ISLAND_DECK_RECT.minZ &&
            wp.z <= ISLAND_DECK_RECT.maxZ;
          const dryLand = getIslandShoreSignedDist(wp.x, wp.z) < -2.0;
          assert.ok(
            onPier || onDeck || dryLand,
            `Island waypoint ${npc.id}[${w}] (${wp.x},${wp.z}) is too close to ocean (shoreSigned=${getIslandShoreSignedDist(wp.x, wp.z).toFixed(2)})`,
          );
        }
      }
    }
  }

  // pushPointOutsideGuardZones pushes an overlapping point outside >= 2.0m clearance
  const islandGuards = getCrowdGuardZonesForArea('island');
  const pushed = pushPointOutsideGuardZones(
    -18.5,
    30.15,
    islandGuards,
    CROWD_TALKABLE_NPC_CLEARANCE_M,
  );
  assert.equal(pushed.adjusted, true);
  assert.equal(
    isClearOfGuardZones(
      pushed.x,
      pushed.z,
      islandGuards,
      CROWD_TALKABLE_NPC_CLEARANCE_M,
    ),
    true,
  );
});

console.log(`\nALL ${passed} TESTS PASSED!`);
