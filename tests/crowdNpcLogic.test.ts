import assert from 'node:assert/strict';
import {
  CROWD_ANIM_NAMES,
  CROWD_FOOT_GROUNDING_MARGIN_M,
  CROWD_LOD_FAR_M,
  CROWD_LOD_MID_M,
  CROWD_LOD_NEAR_M,
  CROWD_MAX_ACCUMULATED_DT_SEC,
  CROWD_MODEL_IDS,
  CROWD_MODEL_RAW_HEIGHTS_M,
  CROWD_NPC_RADIUS_ADULT_M,
  CROWD_NPC_RADIUS_CHILD_M,
  CROWD_PLAYER_REF_HEIGHT_M,
  CROWD_SITTING_HIPS_ABOVE_SEAT_LOCAL_M,
  CROWD_SITTING_MAX_FOOT_SINK_M,
  CROWD_TALKABLE_NPC_CLEARANCE_M,
  MAX_CROWD_POOL_SIZE,
  MAX_CROWD_REALTIME_SHADOWS,
  assignCrowdShadows,
  classifyCrowdLod,
  computeAgeBehaviorParams,
  computeBenchSeatPose,
  computeBenchSeatRootY,
  computeCrowdBlobShadowScale,
  computeCrowdModelBaseScale,
  computeCrowdTargetHeightMeters,
  computeGroundedRootY,
  computeMirroredYawRollQuat,
  computePlayerSoftAvoidance,
  computeVehicleAvoidance,
  findCrowdBenchById,
  getCrowdGuardZonesForArea,
  getCrowdLodUpdateInterval,
  getCrowdNpcCollisionRadius,
  getCrowdRosterForArea,
  isClearOfGuardZones,
  isHipsPositionTrackName,
  lockHipsHorizontalInPlace,
  normalizeCrowdClipName,
  pushPointOutsideGuardZones,
  resolveNextCrowdState,
  resolvePlayerCrowdNpcCollision,
  shouldLockHipsHorizontal,
  shouldMirrorSittingTalkingHead,
  stepCrowdLodMixer,
  type CrowdAreaId,
  type CrowdNpcColliderSnapshot,
  type CrowdShadowCandidate,
} from '../src/engine/crowdNpcLogic.ts';
import {
  ISLAND_DECK_RECT,
  ISLAND_DECK_TOP_Y,
  ISLAND_LIGHTHOUSE_LAYOUT,
  ISLAND_PIER_RECT,
  ISLAND_PIER_SLOPE_SPEC,
  ISLAND_PIER_Y,
  getIslandPierSlopeStartY,
  getIslandSeats,
  getIslandShoreSignedDist,
  sampleIslandPierSlopeTopY,
  sampleIslandWalkableY,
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

// 4. 年代別ターゲット身長比率・ベーススケール×個体差(±4%)・timeScale・当たり判定半径仕様準拠
test('Age-based target height hierarchy, ±4% variation, walkTimeScale, and collision radii match specification', () => {
  const seeds = [0, 0.25, 0.5, 0.75, 1];
  for (const modelId of CROWD_MODEL_IDS) {
    const baseScale = computeCrowdModelBaseScale(modelId);
    assert.ok(baseScale > 1.1 && baseScale < 1.5, `${modelId} baseScale unexpected: ${baseScale}`);
    for (const s of seeds) {
      const p = computeAgeBehaviorParams(modelId, s);
      assert.ok(
        p.heightVariationScale >= 0.96 - 1e-6 && p.heightVariationScale <= 1.04 + 1e-6,
        `${modelId} heightVariationScale out of range: ${p.heightVariationScale}`,
      );
      assert.ok(
        Math.abs(p.heightScale - p.baseHeightScale * p.heightVariationScale) < 1e-6,
        `${modelId} heightScale mismatch`,
      );
      const blobScale = computeCrowdBlobShadowScale(p.heightScale, modelId);
      assert.ok(blobScale > 0.8 && blobScale < 1.3, `${modelId} blobScale out of range: ${blobScale}`);

      if (modelId === 'npc_boy_01' || modelId === 'npc_girl_01') {
        assert.equal(p.category, 'child');
        assert.equal(p.collisionRadius, CROWD_NPC_RADIUS_CHILD_M);
        assert.equal(p.walkTimeScale, 1.15);
        assert.ok(p.runChance >= 0.3);
      } else if (modelId === 'npc_grandpa_01' || modelId === 'npc_grandma_01') {
        assert.equal(p.category, 'elder');
        assert.equal(p.collisionRadius, CROWD_NPC_RADIUS_ADULT_M);
        assert.ok(p.walkTimeScale >= 0.72 - 1e-6 && p.walkTimeScale <= 0.8 + 1e-6);
        assert.ok(p.benchRestPreference >= 0.5);
      } else {
        assert.equal(p.category, 'adult');
        assert.equal(p.collisionRadius, CROWD_NPC_RADIUS_ADULT_M);
        assert.ok(p.walkTimeScale >= 0.95 - 1e-6 && p.walkTimeScale <= 1.05 + 1e-6);
      }
    }
  }

  // 年代別ターゲット身長の厳密順序: 成人男性 > 成人女性 > 高齢者 > 小学生
  const maleMin = Math.min(
    computeCrowdTargetHeightMeters('npc_man_01'),
    computeCrowdTargetHeightMeters('npc_salaryman_01'),
    computeCrowdTargetHeightMeters('npc_worker_01'),
  );
  const femaleMax = Math.max(
    computeCrowdTargetHeightMeters('npc_woman_01'),
    computeCrowdTargetHeightMeters('npc_woman_02'),
  );
  const femaleMin = Math.min(
    computeCrowdTargetHeightMeters('npc_woman_01'),
    computeCrowdTargetHeightMeters('npc_woman_02'),
  );
  const elderMax = Math.max(
    computeCrowdTargetHeightMeters('npc_grandpa_01'),
    computeCrowdTargetHeightMeters('npc_grandma_01'),
  );
  const elderMin = Math.min(
    computeCrowdTargetHeightMeters('npc_grandpa_01'),
    computeCrowdTargetHeightMeters('npc_grandma_01'),
  );
  const childMax = Math.max(
    computeCrowdTargetHeightMeters('npc_boy_01'),
    computeCrowdTargetHeightMeters('npc_girl_01'),
  );

  assert.ok(maleMin > femaleMax, `Expected male (${maleMin}) > female (${femaleMax})`);
  assert.ok(femaleMin > elderMax, `Expected female (${femaleMin}) > elder (${elderMax})`);
  assert.ok(elderMin > childMax, `Expected elder (${elderMin}) > child (${childMax})`);

  // 成人男性はプレイヤー基準身長 (1.70m) に対して明確に 1.2 倍以上（-4% 下限シードでも >= 1.20倍）
  for (const maleId of ['npc_man_01', 'npc_salaryman_01', 'npc_worker_01'] as const) {
    const minVarParams = computeAgeBehaviorParams(maleId, 0);
    const ratioMin = minVarParams.targetHeightMeters / CROWD_PLAYER_REF_HEIGHT_M;
    assert.ok(
      ratioMin >= 1.2 - 1e-6,
      `${maleId} ratio at min variation (${ratioMin.toFixed(3)}) must be >= 1.20x`,
    );
    const midParams = computeAgeBehaviorParams(maleId, 0.5);
    const ratioMid = midParams.targetHeightMeters / CROWD_PLAYER_REF_HEIGHT_M;
    assert.ok(
      ratioMid >= 1.22 && ratioMid <= 1.28,
      `${maleId} target ratio (${ratioMid.toFixed(3)}) should be within 1.22..1.28`,
    );
    // 最終実身長 = 元モデル身長 × heightScale がターゲットと一致
    const worldH = CROWD_MODEL_RAW_HEIGHTS_M[maleId] * midParams.heightScale;
    assert.ok(Math.abs(worldH - midParams.targetHeightMeters) < 1e-4);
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
  // Walking dip: npc_salaryman_01 walking minY = -0.0436 at scale 1.267 with safety margin +0.008m
  const salParams = computeAgeBehaviorParams('npc_salaryman_01', 0.5);
  const walkMinY = -0.0436;
  const walkRootY = computeGroundedRootY(
    ISLAND_PIER_Y,
    walkMinY,
    salParams.heightScale,
    CROWD_FOOT_GROUNDING_MARGIN_M,
  );
  const soleWorldY = walkRootY + walkMinY * salParams.heightScale;
  assert.ok(
    soleWorldY >= ISLAND_PIER_Y && soleWorldY <= ISLAND_PIER_Y + 0.015,
    `Walking sole world Y (${soleWorldY.toFixed(4)}) must rest cleanly on pier (${ISLAND_PIER_Y}) without sinking or floating`,
  );

  // Scaled bench seating on lighthouse deck (groundY=8.26m, deckOffsetY=0):
  // Hips rest naturally on bench seat top AND shoes do not sink > 1.5cm into floor
  const seatedModels: ReadonlyArray<{
    id: (typeof CROWD_MODEL_IDS)[number];
    hipsY: number;
    soleMinY: number;
  }> = [
    { id: 'npc_grandpa_01', hipsY: 0.543, soleMinY: -0.006 },
    { id: 'npc_grandma_01', hipsY: 0.533, soleMinY: 0.057 },
    { id: 'npc_man_01', hipsY: 0.49, soleMinY: 0.007 },
    { id: 'npc_salaryman_01', hipsY: 0.549, soleMinY: 0.005 },
    { id: 'npc_woman_01', hipsY: 0.53, soleMinY: 0.072 },
    { id: 'npc_woman_02', hipsY: 0.534, soleMinY: 0.057 },
  ];
  for (const sm of seatedModels) {
    const p = computeAgeBehaviorParams(sm.id, 0.5);
    const seatRootY = computeBenchSeatRootY(
      ISLAND_DECK_TOP_Y,
      0.45,
      sm.hipsY,
      p.heightScale,
      0,
      CROWD_SITTING_HIPS_ABOVE_SEAT_LOCAL_M,
      sm.soleMinY,
    );
    const seatedSoleY = seatRootY + sm.soleMinY * p.heightScale;
    const buttockApproxY = seatRootY + (sm.hipsY - 0.13) * p.heightScale;
    const seatTopY = ISLAND_DECK_TOP_Y + 0.45;
    assert.ok(
      seatedSoleY >= ISLAND_DECK_TOP_Y - CROWD_SITTING_MAX_FOOT_SINK_M - 1e-6,
      `${sm.id} seated sole sank below floor: ${(seatedSoleY - ISLAND_DECK_TOP_Y).toFixed(4)}m`,
    );
    assert.ok(
      seatedSoleY <= ISLAND_DECK_TOP_Y + 0.08,
      `${sm.id} seated sole floated too high: ${(seatedSoleY - ISLAND_DECK_TOP_Y).toFixed(4)}m`,
    );
    assert.ok(
      Math.abs(buttockApproxY - seatTopY) <= 0.06,
      `${sm.id} seated buttock (${buttockApproxY.toFixed(3)}) too far from seatTop (${seatTopY.toFixed(3)})`,
    );
  }

  // Pair seat pose places left & right symmetrically around bench center
  const bench = findCrowdBenchById('city', 'bench_park_c1');
  assert.ok(bench !== null);
  const leftPose = computeBenchSeatPose(bench, 'left');
  const rightPose = computeBenchSeatPose(bench, 'right');
  const pairDist = Math.hypot(leftPose.x - rightPose.x, leftPose.z - rightPose.z);
  assert.ok(Math.abs(pairDist - 0.76) < 1e-4);

  // Scaled pair seat pose widens gently for taller adults
  const adultScale = computeAgeBehaviorParams('npc_salaryman_01', 0.5).heightScale;
  const scaledLeft = computeBenchSeatPose(bench, 'left', 0.14, 0.38, adultScale);
  const scaledRight = computeBenchSeatPose(bench, 'right', 0.14, 0.38, adultScale);
  const scaledPairDist = Math.hypot(
    scaledLeft.x - scaledRight.x,
    scaledLeft.z - scaledRight.z,
  );
  assert.ok(scaledPairDist > pairDist && scaledPairDist < 0.92);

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

// 8. プレイヤー vs 群衆NPC 円柱押し戻しコリジョン＆歩行NPCソフト回避
test('Player vs crowd NPC horizontal cylinder collision pushback and soft avoidance', () => {
  const playerRadius = 0.38;
  const adultRadius = getCrowdNpcCollisionRadius('npc_man_01');
  const childRadius = getCrowdNpcCollisionRadius('npc_boy_01');
  assert.equal(adultRadius, CROWD_NPC_RADIUS_ADULT_M);
  assert.equal(childRadius, CROWD_NPC_RADIUS_CHILD_M);

  const colliders: CrowdNpcColliderSnapshot[] = [
    // 可視・歩行中の大人 NPC
    { x: 10.0, y: 0.55, z: 20.0, radius: adultRadius, visible: true },
    // 可視・着席中の子供 NPC
    { x: 14.0, y: 0.55, z: 20.0, radius: childRadius, visible: true },
    // 非可視（80m超 culled 相当）の NPC -> 衝突しないこと
    { x: 10.0, y: 0.55, z: 25.0, radius: adultRadius, visible: false },
    // 高低差 > 2.2m の別フロア NPC -> 衝突しないこと
    { x: 10.0, y: 8.26, z: 30.0, radius: adultRadius, visible: true },
  ];
  const out = { x: 0, z: 0, collided: false };

  // 大人NPCと重なった場合: 水平押し出しされて中心距離 >= playerRadius + adultRadius
  const hitAdult = resolvePlayerCrowdNpcCollision(
    10.25,
    0.55,
    20.1,
    playerRadius,
    colliders,
    out,
  );
  assert.equal(hitAdult, true);
  assert.equal(out.collided, true);
  const sepAdult = Math.hypot(out.x - 10.0, out.z - 20.0);
  assert.ok(
    sepAdult >= playerRadius + adultRadius - 1e-6,
    `Expected adult sep >= ${playerRadius + adultRadius}, got ${sepAdult}`,
  );

  // 子供NPCと完全一致座標で重なった場合も安全に押し出される
  const hitChild = resolvePlayerCrowdNpcCollision(
    14.0,
    0.55,
    20.0,
    playerRadius,
    colliders,
    out,
  );
  assert.equal(hitChild, true);
  const sepChild = Math.hypot(out.x - 14.0, out.z - 20.0);
  assert.ok(sepChild >= playerRadius + childRadius - 1e-6);

  // 非可視（80m超 culled）の NPC とは衝突しない
  const hitCulled = resolvePlayerCrowdNpcCollision(
    10.0,
    0.55,
    25.0,
    playerRadius,
    colliders,
    out,
  );
  assert.equal(hitCulled, false);
  assert.equal(out.collided, false);
  assert.equal(out.x, 10.0);
  assert.equal(out.z, 25.0);

  // 高低差 > 2.2m の NPC とは衝突しない
  const hitUpper = resolvePlayerCrowdNpcCollision(
    10.0,
    0.55,
    30.0,
    playerRadius,
    colliders,
    out,
  );
  assert.equal(hitUpper, false);

  // 歩行中NPCのプレイヤーへのソフト回避
  const avoidOut = { speedScale: 1, steerX: 0, steerZ: 1, shouldPause: false };
  // 1.2m 超では減速せず直進
  computePlayerSoftAvoidance(0, 0, 0, 1, 0, 2.0, avoidOut);
  assert.equal(avoidOut.shouldPause, false);
  assert.equal(avoidOut.speedScale, 1.0);
  assert.ok(Math.abs(avoidOut.steerZ - 1.0) < 1e-6);

  // 1.05m 斜め前方では減速しつつ横方向へ避ける
  computePlayerSoftAvoidance(0, 0, 0, 1, 0.25, 1.02, avoidOut);
  assert.equal(avoidOut.shouldPause, false);
  assert.ok(avoidOut.speedScale < 0.9 && avoidOut.speedScale >= 0.28);
  assert.ok(Math.abs(avoidOut.steerX) > 0.35, `Expected lateral sidestep, got steerX=${avoidOut.steerX}`);

  // 真正面 0.75m 以内では一時停止して押し合いを防止
  computePlayerSoftAvoidance(0, 0, 0, 1, 0.05, 0.75, avoidOut);
  assert.equal(avoidOut.shouldPause, true);
  assert.equal(avoidOut.speedScale, 0);
});

// 9. しおかぜじま桟橋・陸上接続スロープ・灯台展望デッキの歩行面高さ＝板メッシュ上面Y（負のめり込み誤差 0）
test('Shiokaze Island pier, pier slope, and lighthouse deck walkable Y exactly match visual plank top Y', () => {
  const pCx = (ISLAND_PIER_RECT.minX + ISLAND_PIER_RECT.maxX) * 0.5;

  // 1) 木造桟橋本体 (Y = 0.55m, visual top = (ISLAND_PIER_Y - 0.125) + 0.25/2 = 0.55m)
  const pierVisualTopY = ISLAND_PIER_Y - 0.125 + 0.25 * 0.5;
  for (const z of [34.0, 38.0, 45.0, 52.0, 55.5]) {
    const walkY = sampleIslandWalkableY(pCx, z);
    assert.ok(
      walkY >= pierVisualTopY - 1e-6 && Math.abs(walkY - pierVisualTopY) < 1e-6,
      `Pier walkable Y (${walkY}) != visual top (${pierVisualTopY}) at z=${z}`,
    );
  }

  // 2) 木造桟橋 陸上接続スロープ (Z ∈ [27.5, 33.82]): 回転板メッシュの上面 Y と完全一致（めり込み誤差 0）
  const slopeMinZ = ISLAND_PIER_SLOPE_SPEC.minZ;
  const slopeMaxZ = ISLAND_PIER_SLOPE_SPEC.maxZ;
  const slopeLen = slopeMaxZ - slopeMinZ;
  const slopeStartY = getIslandPierSlopeStartY();
  const slopeEndY = ISLAND_PIER_SLOPE_SPEC.endY;
  const slopeHalfH = ISLAND_PIER_SLOPE_SPEC.thickness * 0.5;
  const slopePitch = Math.atan2(slopeStartY - slopeEndY, slopeLen);
  const centerY = (slopeStartY + slopeEndY) * 0.5 - slopeHalfH * Math.cos(slopePitch);
  const centerZ = (slopeMinZ + slopeMaxZ) * 0.5 - slopeHalfH * Math.sin(slopePitch);
  const sinP = Math.sin(slopePitch);
  const cosP = Math.cos(slopePitch);

  for (let z = slopeMinZ; z <= slopeMaxZ + 1e-6; z += 0.5) {
    const clampedZ = Math.min(z, slopeMaxZ);
    const zl = (clampedZ - centerZ - slopeHalfH * sinP) / cosP;
    const visualTopY = centerY + slopeHalfH * cosP - zl * sinP;
    const slopeTopY = sampleIslandPierSlopeTopY(clampedZ);
    const walkY = sampleIslandWalkableY(pCx, clampedZ);
    assert.ok(
      Math.abs(slopeTopY - visualTopY) < 1e-5,
      `Pier slope analytic (${slopeTopY}) != visual plank top (${visualTopY}) at z=${clampedZ}`,
    );
    assert.ok(
      walkY >= visualTopY - 1e-5,
      `Negative sinking error (${(walkY - visualTopY).toFixed(5)}m) on pier slope at z=${clampedZ}`,
    );
  }

  // 3) 北側高台・しおかぜ灯台 展望デッキ (visual top = (8.20 - 0.08) + 0.28/2 = 8.26m = ISLAND_DECK_TOP_Y)
  const deckVisualTopY = ISLAND_LIGHTHOUSE_LAYOUT.baseY - 0.08 + 0.28 * 0.5;
  assert.ok(Math.abs(deckVisualTopY - ISLAND_DECK_TOP_Y) < 1e-6);
  for (const [dx, dz] of [
    [0, -31.5],
    [-5.6, -29.2],
    [4.4, -31.8],
    [-7.0, -35.0],
    [7.0, -28.0],
  ] as const) {
    const walkY = sampleIslandWalkableY(dx, dz);
    assert.ok(
      walkY >= deckVisualTopY - 1e-6 && Math.abs(walkY - deckVisualTopY) < 1e-6,
      `Observation deck walkable Y (${walkY}) != visual top (${deckVisualTopY}) at (${dx},${dz})`,
    );
  }

  // 4) 灯台展望ベンチは歩行面コライダー 8.26m 導入に伴い二重加算 (deckOffsetY) が 0 であること
  const lhCrowdBench = findCrowdBenchById('island', 'island_bench_lighthouse_deck');
  assert.ok(lhCrowdBench !== null);
  assert.equal(lhCrowdBench.deckOffsetY, 0);
  const lhPlayerSeat = getIslandSeats().find(
    (s) => s.id === 'island_bench_lighthouse_deck',
  );
  assert.ok(lhPlayerSeat !== undefined);
  assert.equal(lhPlayerSeat.seatOffsetY, 0);
});

test('PR #10B: right-seat sitting_talking gaze mirror and special NPC guard zones', () => {
  assert.equal(shouldMirrorSittingTalkingHead(true, 'sitting_talking', 'right'), true);
  assert.equal(shouldMirrorSittingTalkingHead(true, 'sitting_talking', 'left'), false);
  assert.equal(shouldMirrorSittingTalkingHead(true, 'sitting_talking', 'single'), false);
  assert.equal(shouldMirrorSittingTalkingHead(true, 'sitting', 'right'), false);
  assert.equal(shouldMirrorSittingTalkingHead(false, 'sitting_talking', 'right'), false);

  const q = computeMirroredYawRollQuat(0.1, 0.34, -0.05, 0.93);
  assert.deepEqual(q, [0.1, -0.34, 0.05, 0.93]);
  const origNorm = Math.hypot(0.1, 0.34, -0.05, 0.93);
  const mirrorNorm = Math.hypot(q[0], q[1], q[2], q[3]);
  assert.ok(Math.abs(origNorm - mirrorNorm) < 1e-12);

  const tkZones = getCrowdGuardZonesForArea('takeshiba');
  assert.ok(tkZones.some((z) => z.id === 'takeshiba_npc_off_blaze'));
  assert.ok(tkZones.some((z) => z.id === 'takeshiba_npc_hidden_broker'));
});

console.log(`\nALL ${passed} TESTS PASSED!`);
