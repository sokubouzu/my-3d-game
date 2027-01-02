/**
 * PHASE 6-NPC1: リアル頭身NPC9体＋共通モーション8本・60FPS群衆LODシステムの純粋ロジックモジュール。
 *
 * - Three.js に一切依存しない純粋 TypeScript（Node 単体テスト対象・循環参照ゼロ）。
 * - 距離別 LOD 帯域判定、フレーム分散 mixer 更新＆dt 蓄積クランプ、
 *   至近6体 castShadow＋丸影割り当て、年齢別行動パラメータ、
 *   Hips 水平移動 In-Place 固定、接地・ベンチ着席高さ計算、
 *   接近車両回避ベクトル、エリア別住民テンプレート＆既存会話NPC離隔ガードを提供する。
 */

export type CrowdAreaId = 'city' | 'takeshiba' | 'island';

export type CrowdModelId =
  | 'npc_man_01'
  | 'npc_salaryman_01'
  | 'npc_woman_01'
  | 'npc_woman_02'
  | 'npc_boy_01'
  | 'npc_girl_01'
  | 'npc_grandpa_01'
  | 'npc_grandma_01'
  | 'npc_worker_01';

export type CrowdAgeCategory = 'child' | 'adult' | 'elder';

export type CrowdAnimName =
  | 'idle'
  | 'standing_idle'
  | 'walking'
  | 'running'
  | 'start_walking'
  | 'stop_walking'
  | 'sitting'
  | 'sitting_talking';

export type CrowdLodBand = 'near' | 'mid' | 'far' | 'culled';

export type CrowdShadowMode = 'realtime' | 'blob' | 'none';

export type CrowdBehaviorState = CrowdAnimName;

export type CrowdSeatSlot = 'single' | 'left' | 'right';

export interface CrowdPoint2D {
  readonly x: number;
  readonly z: number;
}

export interface CrowdWaypoint extends CrowdPoint2D {
  /** ウェイポイント到達時に立ち止まる確率 (0..1) */
  readonly pauseChance?: number;
  /** 横断歩道信号連動軸（元の街のみ使用） */
  readonly nextCrosswalkAxis?: 'NS' | 'EW';
  /** 立ち止まり時の視線ヨー角 (rad) */
  readonly lookYaw?: number;
}

export interface CrowdBenchSpec {
  readonly id: string;
  readonly area: CrowdAreaId;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** 地面からベンチ座面上端までの標準高さ (m) */
  readonly seatHeightAboveGround: number;
  /** 展望デッキ等の追加高さオフセット (m) */
  readonly deckOffsetY: number;
  /** 2人並び座り会話ペアに対応するか */
  readonly supportsPair: boolean;
}

export interface CrowdGuardZone {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface CrowdAgeBehaviorParams {
  readonly category: CrowdAgeCategory;
  /** プレイヤー身長比ターゲットに基づくベーススケール（元GLB実測身長比） */
  readonly baseHeightScale: number;
  /** 個体差スケール（全カテゴリ ±4%: 0.96〜1.04 倍） */
  readonly heightVariationScale: number;
  /** 最終適用スケール（baseHeightScale × heightVariationScale） */
  readonly heightScale: number;
  /** 最終ワールド身長目安 (m) */
  readonly targetHeightMeters: number;
  /** プレイヤーとの水平円柱当たり判定半径 (m) */
  readonly collisionRadius: number;
  /** 歩行モーション timeScale（子供 1.15 / 大人 0.95〜1.05 / 高齢者 0.72〜0.80） */
  readonly walkTimeScale: number;
  /** 走行モーション timeScale */
  readonly runTimeScale: number;
  /** 通常歩行移動速度 (m/s) */
  readonly walkSpeedMs: number;
  /** 小走り・回避走行速度 (m/s) */
  readonly runSpeedMs: number;
  /** 移動区間で小走りを選ぶ確率 (0..1) */
  readonly runChance: number;
  /** ベンチ休憩を好む度合い (0..1) */
  readonly benchRestPreference: number;
}

export interface CrowdNpcColliderSnapshot {
  x: number;
  y: number;
  z: number;
  radius: number;
  visible: boolean;
}

export interface CrowdNpcCollisionResult {
  x: number;
  z: number;
  collided: boolean;
}

export interface CrowdPlayerSoftAvoidanceResult {
  speedScale: number;
  steerX: number;
  steerZ: number;
  shouldPause: boolean;
}

export interface CrowdLodStepResult {
  readonly lodBand: CrowdLodBand;
  readonly isVisible: boolean;
  readonly shouldUpdateMixer: boolean;
  readonly mixerDt: number;
  readonly nextAccumulatedDt: number;
}

export interface CrowdShadowCandidate {
  readonly index: number;
  readonly distanceMeters: number;
  readonly lodBand: CrowdLodBand;
  readonly isVisible: boolean;
  readonly inFrustum: boolean;
}

export interface CrowdVehicleThreat {
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly speedMs: number;
  readonly radius: number;
}

export interface CrowdAvoidanceVector {
  readonly active: boolean;
  readonly escapeX: number;
  readonly escapeZ: number;
  readonly urgency01: number;
  readonly shouldRun: boolean;
}

export interface CrowdBenchSeatPose {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface CrowdNpcSpawnSpec {
  readonly id: string;
  readonly modelId: CrowdModelId;
  readonly area: CrowdAreaId;
  readonly seed01: number;
  readonly initialState: CrowdBehaviorState;
  /** 初期着席対象ベンチ ID（指定時は着席スタート） */
  readonly benchId?: string;
  /** ベンチ座面スロット（single / left / right） */
  readonly seatSlot?: CrowdSeatSlot;
  /** ペア会話時の相手 NPC ID */
  readonly partnerId?: string;
  /** 巡回ウェイポイント列（歩行・待機 NPC 用） */
  readonly waypoints: readonly CrowdWaypoint[];
  /** 初期ウェイポイントインデックス */
  readonly startWaypointIndex: number;
}

export interface CrowdStateTransitionContext {
  readonly stateElapsedSec: number;
  readonly targetDurationSec: number;
  readonly hasThreat: boolean;
  readonly arrivedAtWaypoint: boolean;
  readonly blockedByTrafficLight: boolean;
  readonly wantsPause: boolean;
  readonly wantsRun: boolean;
  readonly prefersStandingIdle: boolean;
  readonly hasSeatedPartner: boolean;
  readonly shouldStandUpFromBench: boolean;
}

// ============================================================================
// 定数定義
// ============================================================================

export const CROWD_MODEL_IDS: readonly CrowdModelId[] = [
  'npc_man_01',
  'npc_salaryman_01',
  'npc_woman_01',
  'npc_woman_02',
  'npc_boy_01',
  'npc_girl_01',
  'npc_grandpa_01',
  'npc_grandma_01',
  'npc_worker_01',
];

export const CROWD_ANIM_NAMES: readonly CrowdAnimName[] = [
  'idle',
  'standing_idle',
  'walking',
  'running',
  'start_walking',
  'stop_walking',
  'sitting',
  'sitting_talking',
];

export const CROWD_MODEL_FILES: Readonly<Record<CrowdModelId, string>> = {
  npc_man_01: 'npc_man_01.glb',
  npc_salaryman_01: 'npc_salaryman_01.glb',
  npc_woman_01: 'npc_woman_01.glb',
  npc_woman_02: 'npc_woman_02.glb',
  npc_boy_01: 'npc_boy_01.glb',
  npc_girl_01: 'npc_girl_01.glb',
  npc_grandpa_01: 'npc_grandpa_01.glb',
  npc_grandma_01: 'npc_grandma_01.glb',
  npc_worker_01: 'npc_worker_01.glb',
};

export const CROWD_ANIM_FILES: Readonly<Record<CrowdAnimName, string>> = {
  idle: 'anim_idle.glb',
  standing_idle: 'anim_standing_idle.glb',
  walking: 'anim_walking.glb',
  running: 'anim_running.glb',
  start_walking: 'anim_start_walking.glb',
  stop_walking: 'anim_stop_walking.glb',
  sitting: 'anim_sitting.glb',
  sitting_talking: 'anim_sitting_talking.glb',
};

/** プール再利用の同時最大群衆NPC数 */
export const MAX_CROWD_POOL_SIZE = 20;
/** 丸影 InstancedMesh の固定長プール数 */
export const CROWD_BLOB_SHADOW_POOL_SIZE = 24;
/** リアルタイム castShadow の最大割り当て数（20m以内・可視の上位6体） */
export const MAX_CROWD_REALTIME_SHADOWS = 6;

/** 距離別 LOD 閾値 (m) */
export const CROWD_LOD_NEAR_M = 20.0;
export const CROWD_LOD_MID_M = 45.0;
export const CROWD_LOD_FAR_M = 80.0;

/** スキップ間蓄積 dt の上限クランプ (秒) */
export const CROWD_MAX_ACCUMULATED_DT_SEC = 0.25;

/** 既存会話NPCとの最小安全離隔距離 (m) */
export const CROWD_TALKABLE_NPC_CLEARANCE_M = 2.0;

/** 丸影の路面オフセット (m) */
export const CROWD_BLOB_SHADOW_Y_OFFSET_M = 0.03;

/** ベンチ標準座面高 (m) */
export const CROWD_DEFAULT_BENCH_SEAT_HEIGHT_M = 0.45;

/** anim_sitting / anim_sitting_talking の基準 Hips ローカル高さ (m) */
export const CROWD_SITTING_HIPS_REF_Y = 0.473;
export const CROWD_SITTING_TALKING_HIPS_REF_Y = 0.524;

/** FIX-NPC1-POLISH: プレイヤー基準身長（playerModel.ts TARGET_PLAYER_HEIGHT_METERS = 1.70m と一致） */
export const CROWD_PLAYER_REF_HEIGHT_M = 1.7;

/** FIX-NPC1-POLISH: public/assets/npc/npc_*.glb の事前実測バインドポーズ全高 (m) */
export const CROWD_MODEL_RAW_HEIGHTS_M: Readonly<Record<CrowdModelId, number>> = {
  npc_man_01: 1.6783,
  npc_salaryman_01: 1.7042,
  npc_worker_01: 1.6469,
  npc_woman_01: 1.48,
  npc_woman_02: 1.5264,
  npc_grandpa_01: 1.6224,
  npc_grandma_01: 1.4709,
  npc_boy_01: 1.3281,
  npc_girl_01: 1.2602,
};

/**
 * FIX-NPC1-POLISH: デフォルメ少年プレイヤー (H_player=1.70m) に対するリアル7頭身NPCの年代別ターゲット身長比率。
 * - 成人男性: 1.25〜1.27倍 (2.125〜2.159m、個体差-4%下限でも >= 1.20倍)
 * - 成人女性: 1.17〜1.18倍 (1.989〜2.006m)
 * - 高齢者:   1.10〜1.13倍 (1.870〜1.921m)
 * - 小学生:   0.97〜1.00倍 (1.649〜1.700m)
 */
export const CROWD_TARGET_HEIGHT_RATIO_BY_MODEL: Readonly<
  Record<CrowdModelId, number>
> = {
  npc_salaryman_01: 1.27,
  npc_man_01: 1.26,
  npc_worker_01: 1.25,
  npc_woman_02: 1.18,
  npc_woman_01: 1.17,
  npc_grandpa_01: 1.13,
  npc_grandma_01: 1.1,
  npc_boy_01: 1.0,
  npc_girl_01: 0.97,
};

/** FIX-NPC1-POLISH: プレイヤーとの水平円柱当たり判定半径 (m) */
export const CROWD_NPC_RADIUS_ADULT_M = 0.38;
export const CROWD_NPC_RADIUS_CHILD_M = 0.32;
/** プレイヤーとの高さ差許容 (m) */
export const CROWD_NPC_COLLIDER_HEIGHT_M = 2.2;
/** 歩行中NPCがプレイヤーへソフト回避を開始する距離 (m) */
export const CROWD_PLAYER_AVOID_DETECT_DIST_M = 1.2;
/** 正面近接時に一時減速・停止する距離 (m) */
export const CROWD_PLAYER_AVOID_STOP_DIST_M = 0.9;

/** FIX-NPC1-POLISH: 歩行・待機時の靴底安全接地マージン (m) */
export const CROWD_FOOT_GROUNDING_MARGIN_M = 0.008;
/** ベンチ着席時の座面上面〜Hips中心のローカルオフセット (m、臀部・大腿厚み分) */
export const CROWD_SITTING_HIPS_ABOVE_SEAT_LOCAL_M = 0.12;
/** ベンチ着席時の靴底床めり込み許容上限 (m) */
export const CROWD_SITTING_MAX_FOOT_SINK_M = 0.015;

// ============================================================================
// 1. 距離別 LOD 帯域判定・フレーム分散更新・dt 蓄積クランプ
// ============================================================================

export function classifyCrowdLod(distanceMeters: number): CrowdLodBand {
  if (!Number.isFinite(distanceMeters) || distanceMeters > CROWD_LOD_FAR_M) {
    return 'culled';
  }
  if (distanceMeters <= CROWD_LOD_NEAR_M) {
    return 'near';
  }
  if (distanceMeters <= CROWD_LOD_MID_M) {
    return 'mid';
  }
  return 'far';
}

export function getCrowdLodUpdateInterval(lodBand: CrowdLodBand): number {
  switch (lodBand) {
    case 'near':
      return 1;
    case 'mid':
      return 3;
    case 'far':
      return 6;
    case 'culled':
      return 0;
  }
}

/**
 * 距離・視錐台・フレーム番号から AnimationMixer の更新可否と蓄積 dt を算出する。
 * - 80m 超 (`culled`): `isVisible = false`, 更新停止。
 * - 視錐台外 (`!inFrustum`): `mixer.update()` を完全スキップ。
 * - 0〜20m (`near`): 毎フレーム更新 (`interval = 1`)。
 * - 20〜45m (`mid`): `(frameCount + npcIndex) % 3 === 0` で蓄積 dt（上限 0.25s）を適用。
 * - 45〜80m (`far`): `(frameCount + npcIndex) % 6 === 0` で蓄積 dt（上限 0.25s）を適用。
 */
export function stepCrowdLodMixer(
  distanceMeters: number,
  inFrustum: boolean,
  frameCount: number,
  npcIndex: number,
  dt: number,
  prevAccumulatedDt: number,
  maxAccumulatedDt: number = CROWD_MAX_ACCUMULATED_DT_SEC,
): CrowdLodStepResult {
  const lodBand = classifyCrowdLod(distanceMeters);
  if (lodBand === 'culled') {
    return {
      lodBand,
      isVisible: false,
      shouldUpdateMixer: false,
      mixerDt: 0,
      nextAccumulatedDt: 0,
    };
  }

  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const safePrev =
    Number.isFinite(prevAccumulatedDt) && prevAccumulatedDt > 0
      ? prevAccumulatedDt
      : 0;

  if (!inFrustum) {
    return {
      lodBand,
      isVisible: true,
      shouldUpdateMixer: false,
      mixerDt: 0,
      nextAccumulatedDt: Math.min(safePrev + safeDt, maxAccumulatedDt),
    };
  }

  const interval = getCrowdLodUpdateInterval(lodBand);
  const accumulated = Math.min(safePrev + safeDt, maxAccumulatedDt);
  const slot = Math.abs(Math.trunc(frameCount) + Math.trunc(npcIndex));

  if (interval <= 1 || slot % interval === 0) {
    return {
      lodBand,
      isVisible: true,
      shouldUpdateMixer: true,
      mixerDt: accumulated,
      nextAccumulatedDt: 0,
    };
  }

  return {
    lodBand,
    isVisible: true,
    shouldUpdateMixer: false,
    mixerDt: 0,
    nextAccumulatedDt: accumulated,
  };
}

// ============================================================================
// 2. リアルタイム影（上位6体・20m以内可視）＋丸影（20〜45m＆20m内7体目以降）割り当て
// ============================================================================

/**
 * 各群衆NPCの影モードを決定する。
 * - `realtime` (`castShadow = true`): `isVisible && inFrustum && lodBand === 'near'` の中で
 *   プレイヤー至近の上位 `maxRealtimeShadows`（既定 6）体のみ。
 * - `blob` (丸影): 可視かつ `lodBand === 'mid'`（20〜45m）、または
 *   `lodBand === 'near'`（0〜20m）で上位 6 体から漏れた可視個体。
 * - `none`: `lodBand === 'far'`（45〜80m）・`'culled'`（80m超）・非表示個体。
 */
export function assignCrowdShadows(
  candidates: readonly CrowdShadowCandidate[],
  maxRealtimeShadows: number = MAX_CROWD_REALTIME_SHADOWS,
  out?: CrowdShadowMode[],
): CrowdShadowMode[] {
  const count = candidates.length;
  const result: CrowdShadowMode[] = out ?? new Array<CrowdShadowMode>(count);
  result.length = count;

  // 1. 既定値を設定し、リアルタイム影候補を収集
  const nearEligibleIndices: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const c = candidates[i];
    if (!c.isVisible || c.lodBand === 'culled' || c.lodBand === 'far') {
      result[i] = 'none';
      continue;
    }
    if (c.lodBand === 'near' && c.inFrustum) {
      nearEligibleIndices.push(i);
      result[i] = 'blob';
    } else {
      // near で視錐台外、または mid（20〜45m）の可視個体 → 丸影
      result[i] = 'blob';
    }
  }

  // 2. 距離昇順にインプレース挿入ソート（要素数 <= 20 のため高速）
  for (let i = 1; i < nearEligibleIndices.length; i += 1) {
    const key = nearEligibleIndices[i];
    const keyDist = candidates[key].distanceMeters;
    let j = i - 1;
    while (
      j >= 0 &&
      candidates[nearEligibleIndices[j]].distanceMeters > keyDist
    ) {
      nearEligibleIndices[j + 1] = nearEligibleIndices[j];
      j -= 1;
    }
    nearEligibleIndices[j + 1] = key;
  }

  // 3. 上位 maxRealtimeShadows 体のみリアルタイム影に昇格
  const limit = Math.min(Math.max(0, maxRealtimeShadows), nearEligibleIndices.length);
  for (let k = 0; k < limit; k += 1) {
    result[nearEligibleIndices[k]] = 'realtime';
  }

  return result;
}

// ============================================================================
// 3. 年齢カテゴリ別行動パラメータ
// ============================================================================

export function getAgeCategoryForModel(modelId: CrowdModelId): CrowdAgeCategory {
  if (modelId === 'npc_boy_01' || modelId === 'npc_girl_01') {
    return 'child';
  }
  if (modelId === 'npc_grandpa_01' || modelId === 'npc_grandma_01') {
    return 'elder';
  }
  return 'adult';
}

export function getCrowdNpcCollisionRadius(modelId: CrowdModelId): number {
  return getAgeCategoryForModel(modelId) === 'child'
    ? CROWD_NPC_RADIUS_CHILD_M
    : CROWD_NPC_RADIUS_ADULT_M;
}

/**
 * プレイヤー基準身長に対する年代・モデル別ターゲット身長 (m) を返す。
 */
export function computeCrowdTargetHeightMeters(
  modelId: CrowdModelId,
  playerHeightMeters: number = CROWD_PLAYER_REF_HEIGHT_M,
): number {
  const safePlayerH =
    Number.isFinite(playerHeightMeters) && playerHeightMeters > 0.5
      ? playerHeightMeters
      : CROWD_PLAYER_REF_HEIGHT_M;
  return safePlayerH * CROWD_TARGET_HEIGHT_RATIO_BY_MODEL[modelId];
}

/**
 * 元 GLB のバインドポーズ実測身長（未指定時は事前実測テーブル）とターゲット身長から
 * ベーススケール倍率を自動算出する。
 */
export function computeCrowdModelBaseScale(
  modelId: CrowdModelId,
  measuredBindHeightMeters?: number,
  playerHeightMeters: number = CROWD_PLAYER_REF_HEIGHT_M,
): number {
  const targetH = computeCrowdTargetHeightMeters(modelId, playerHeightMeters);
  const rawH =
    measuredBindHeightMeters !== undefined &&
    Number.isFinite(measuredBindHeightMeters) &&
    measuredBindHeightMeters >= 0.7 &&
    measuredBindHeightMeters <= 2.6
      ? measuredBindHeightMeters
      : CROWD_MODEL_RAW_HEIGHTS_M[modelId];
  return targetH / rawH;
}

/**
 * 最終スケールに応じた丸影（Blob Shadow）半径倍率を算出する。
 */
export function computeCrowdBlobShadowScale(
  heightScale: number,
  modelId: CrowdModelId,
): number {
  const base = getAgeCategoryForModel(modelId) === 'child' ? 0.72 : 0.8;
  const safeScale =
    Number.isFinite(heightScale) && heightScale > 0.3 ? heightScale : 1.0;
  return base * safeScale;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.5;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * モデル ID・決定論シード（0..1）・任意の実測バインド全高から年齢別行動パラメータを算出する。
 * - 全カテゴリとも「年代別ターゲット身長ベーススケール × 個体差 ±4% (0.96〜1.04倍)」で最終スケールを算出。
 * - 子供: 歩行 timeScale 1.15、小走り確率高め、当たり判定半径 0.32m
 * - 大人: 歩行 timeScale 0.95〜1.05、当たり判定半径 0.38m
 * - 高齢者: 歩行 timeScale 0.72〜0.80、ベンチ休憩・ゆっくり歩行中心、当たり判定半径 0.38m
 */
export function computeAgeBehaviorParams(
  modelId: CrowdModelId,
  seed01: number,
  measuredBindHeightMeters?: number,
): CrowdAgeBehaviorParams {
  const s = clamp01(seed01);
  const category = getAgeCategoryForModel(modelId);
  const baseHeightScale = computeCrowdModelBaseScale(
    modelId,
    measuredBindHeightMeters,
  );
  const heightVariationScale = 0.96 + s * 0.08;
  const heightScale = baseHeightScale * heightVariationScale;
  const targetHeightMeters =
    computeCrowdTargetHeightMeters(modelId) * heightVariationScale;
  const collisionRadius = getCrowdNpcCollisionRadius(modelId);

  if (category === 'child') {
    return {
      category,
      baseHeightScale,
      heightVariationScale,
      heightScale,
      targetHeightMeters,
      collisionRadius,
      walkTimeScale: 1.15,
      runTimeScale: 1.12,
      walkSpeedMs: 1.32 + s * 0.12,
      runSpeedMs: 2.65 + s * 0.25,
      runChance: 0.38,
      benchRestPreference: 0.14,
    };
  }

  if (category === 'elder') {
    const walkTimeScale = 0.72 + s * 0.08;
    return {
      category,
      baseHeightScale,
      heightVariationScale,
      heightScale,
      targetHeightMeters,
      collisionRadius,
      walkTimeScale,
      runTimeScale: 0.85,
      walkSpeedMs: 0.84 + s * 0.12,
      runSpeedMs: 1.75 + s * 0.15,
      runChance: 0.02,
      benchRestPreference: 0.58,
    };
  }

  const walkTimeScale = 0.95 + s * 0.1;
  return {
    category,
    baseHeightScale,
    heightVariationScale,
    heightScale,
    targetHeightMeters,
    collisionRadius,
    walkTimeScale,
    runTimeScale: 1.0 + (s - 0.5) * 0.08,
    walkSpeedMs: 1.2 + s * 0.18,
    runSpeedMs: 2.75 + s * 0.3,
    runChance: modelId === 'npc_man_01' || modelId === 'npc_woman_02' ? 0.14 : 0.07,
    benchRestPreference: 0.22,
  };
}

// ============================================================================
// 4. クリップ名正規化 ＆ Hips 水平移動 In-Place 固定
// ============================================================================

const VALID_ANIM_SET: ReadonlySet<string> = new Set<string>(CROWD_ANIM_NAMES);

/**
 * GLB 内クリップ名またはファイル名から正規化クリップ名（anim_ 除去の小文字スネークケース）を解決する。
 */
export function normalizeCrowdClipName(
  rawClipName: string,
  fallbackFileName: string,
): CrowdAnimName | null {
  const normalize = (src: string): string =>
    src
      .trim()
      .toLowerCase()
      .replace(/\.glb$/i, '')
      .replace(/^anim_/, '')
      .replace(/[\s-]+/g, '_');

  const fromClip = normalize(rawClipName);
  if (VALID_ANIM_SET.has(fromClip)) {
    return fromClip as CrowdAnimName;
  }

  const fromFile = normalize(fallbackFileName.split('/').pop() ?? fallbackFileName);
  if (VALID_ANIM_SET.has(fromFile)) {
    return fromFile as CrowdAnimName;
  }

  return null;
}

/**
 * トラック名が Hips ボーン（mixamorig:Hips / mixamorigHips / Hips 等）の .position か判定する。
 */
export function isHipsPositionTrackName(trackName: string): boolean {
  const lower = trackName.toLowerCase();
  if (!lower.endsWith('.position')) return false;
  const bonePart = lower.slice(0, -'.position'.length);
  const compact = bonePart.replace(/[^a-z0-9]/g, '');
  return compact === 'hips' || compact.endsWith('hips');
}

/**
 * 水平ルートモーション固定対象クリップか判定する。
 */
export function shouldLockHipsHorizontal(clipName: CrowdAnimName): boolean {
  return (
    clipName === 'walking' ||
    clipName === 'running' ||
    clipName === 'start_walking' ||
    clipName === 'stop_walking'
  );
}

/**
 * Hips `.position` キーフレーム配列（[x0, y0, z0, x1, y1, z1, ...]）の
 * 水平成分（X / Z）を 0 フレーム目値へ固定して In-Place 化し、上下動（Y）のみ保持する。
 */
export function lockHipsHorizontalInPlace(
  values: ArrayLike<number>,
): Float32Array {
  const out = new Float32Array(values.length);
  if (values.length < 3) {
    for (let i = 0; i < values.length; i += 1) {
      out[i] = values[i];
    }
    return out;
  }
  const baseX = values[0];
  const baseZ = values[2];
  for (let i = 0; i + 2 < values.length; i += 3) {
    out[i] = baseX;
    out[i + 1] = values[i + 1];
    out[i + 2] = baseZ;
  }
  return out;
}

// ============================================================================
// 5. 歩行面接地・ベンチ座面着席高さ計算・既存会話NPC重複回避
// ============================================================================

/**
 * 実歩行面高さへモデルのアニメーション評価済み足裏 minY 基準で正確に接地するルート Y 座標を算出する。
 * - `footMarginM` に正の微小安全マージン（例: CROWD_FOOT_GROUNDING_MARGIN_M = 0.008m）を与えると
 *   靴底の床板めり込みを確実に防止できる。
 */
export function computeGroundedRootY(
  groundSurfaceY: number,
  modelMinY: number,
  scaleY = 1.0,
  footMarginM = 0.0,
): number {
  return groundSurfaceY - modelMinY * scaleY + footMarginM;
}

/**
 * ベンチ座面高さへ着席モーションの Hips 高さを自然に一致させ、かつ両足靴底が床へ深くめり込まない
 * ルート Y 座標を算出する。
 * - `groundSurfaceY + deckOffsetY + seatHeightAboveGround` が座面天端のワールド Y。
 * - `hipCushionOffset * scaleY` が座面天端から骨盤中心（Hips ボーン）までの臀部・大腿厚みオフセット。
 * - `sittingSoleMinY` 指定時は靴底が床板より `CROWD_SITTING_MAX_FOOT_SINK_M` (1.5cm) 以上沈まないよう下限クランプする。
 */
export function computeBenchSeatRootY(
  groundSurfaceY: number,
  seatHeightAboveGround: number,
  sittingHipsLocalY: number,
  scaleY = 1.0,
  deckOffsetY = 0.0,
  hipCushionOffset: number = CROWD_SITTING_HIPS_ABOVE_SEAT_LOCAL_M,
  sittingSoleMinY?: number,
): number {
  const floorWorldY = groundSurfaceY + deckOffsetY;
  const seatTopWorldY = floorWorldY + seatHeightAboveGround;
  let rootY =
    seatTopWorldY + hipCushionOffset * scaleY - sittingHipsLocalY * scaleY;
  if (sittingSoleMinY !== undefined && Number.isFinite(sittingSoleMinY)) {
    const floorGuardMinRootY =
      floorWorldY - sittingSoleMinY * scaleY - CROWD_SITTING_MAX_FOOT_SINK_M;
    if (rootY < floorGuardMinRootY) {
      rootY = floorGuardMinRootY;
    }
  }
  return rootY;
}

/**
 * ベンチ中心座標・向き・スロット（単独 / 左席 / 右席）および体格スケールから
 * 着席ワールド X/Z と向きを算出する。
 * - スケールが大きい大人ほど前後オフセット・ペア間隔を緩やかに広げて背もたれ食い込みや肩衝突を防止する。
 */
export function computeBenchSeatPose(
  bench: CrowdBenchSpec,
  slot: CrowdSeatSlot,
  forwardOffset = 0.14,
  pairLateralOffset = 0.38,
  heightScale = 1.0,
): CrowdBenchSeatPose {
  const safeScale =
    Number.isFinite(heightScale) && heightScale > 0.3 ? heightScale : 1.0;
  const scaledForward = forwardOffset * (0.72 + 0.28 * safeScale);
  const scaledLateral = pairLateralOffset * (0.78 + 0.22 * safeScale);

  const fwdX = Math.sin(bench.yaw);
  const fwdZ = Math.cos(bench.yaw);
  // ローカル右方向（yaw 基準）
  const rightX = Math.cos(bench.yaw);
  const rightZ = -Math.sin(bench.yaw);

  let lateral = 0;
  let yawDelta = 0;
  if (slot === 'left') {
    lateral = -scaledLateral;
    yawDelta = 0.2;
  } else if (slot === 'right') {
    lateral = scaledLateral;
    yawDelta = -0.2;
  }

  return {
    x: bench.x + fwdX * scaledForward + rightX * lateral,
    z: bench.z + fwdZ * scaledForward + rightZ * lateral,
    yaw: normalizeAngleRad(bench.yaw + yawDelta),
  };
}

/**
 * FIX-NPC1-POLISH: プレイヤーと可視状態の群衆NPC（歩行・待機・着席）間の水平円柱押し戻し解決。
 * - 二乗距離判定・毎フレーム GC 確保ゼロ（`out` へインプレース書き込み）。
 * - 水平 (XZ) のみ押し出すため、NPC 頭上引っかかりや垂直スタックが起きない。
 * - 非可視（80m 超 culled 含む）または高さ差 > 2.2m の NPC とは衝突しない。
 */
export function resolvePlayerCrowdNpcCollision(
  playerX: number,
  playerY: number,
  playerZ: number,
  playerRadius: number,
  colliders: readonly CrowdNpcColliderSnapshot[],
  out: CrowdNpcCollisionResult,
): boolean {
  let curX = playerX;
  let curZ = playerZ;
  let collided = false;
  const count = colliders.length;

  for (let pass = 0; pass < 2; pass += 1) {
    let moved = false;
    for (let i = 0; i < count; i += 1) {
      const c = colliders[i];
      if (!c.visible) continue;
      if (Math.abs(playerY - c.y) > CROWD_NPC_COLLIDER_HEIGHT_M) continue;

      const minSep = playerRadius + c.radius;
      const dx = curX - c.x;
      const dz = curZ - c.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minSep * minSep) continue;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = minSep - dist;
        curX += (dx / dist) * push;
        curZ += (dz / dist) * push;
      } else {
        curX += minSep;
      }
      collided = true;
      moved = true;
    }
    if (!moved) break;
  }

  out.x = curX;
  out.z = curZ;
  out.collided = collided;
  return collided;
}

/**
 * FIX-NPC1-POLISH: 歩行中NPCが進行方向前方のプレイヤーを検知した際のソフト回避（減速・一時停止・横避け）。
 * - 二乗距離チェック・ゼロアロケーション（`out` へ書き込み）。
 * - 真正面で至近距離（<= 0.90m）にいる場合は一時停止して押し合い引っかかりを防止し、
 *   1.20m 以内で進路上にいる場合は減速しつつ横方向へ緩やかに避ける。
 */
export function computePlayerSoftAvoidance(
  npcX: number,
  npcZ: number,
  moveDirX: number,
  moveDirZ: number,
  playerX: number,
  playerZ: number,
  out: CrowdPlayerSoftAvoidanceResult,
  detectRadius: number = CROWD_PLAYER_AVOID_DETECT_DIST_M,
  stopRadius: number = CROWD_PLAYER_AVOID_STOP_DIST_M,
): CrowdPlayerSoftAvoidanceResult {
  const toPlayerX = playerX - npcX;
  const toPlayerZ = playerZ - npcZ;
  const distSq = toPlayerX * toPlayerX + toPlayerZ * toPlayerZ;

  if (distSq >= detectRadius * detectRadius) {
    out.speedScale = 1.0;
    out.steerX = moveDirX;
    out.steerZ = moveDirZ;
    out.shouldPause = false;
    return out;
  }

  const dist = Math.sqrt(Math.max(1e-8, distSq));
  // プレイヤーが NPC の進行方向に対してどの程度前方にいるか（cos）
  const forwardDot = (toPlayerX * moveDirX + toPlayerZ * moveDirZ) / dist;
  if (forwardDot <= 0.15) {
    // 背後・真横以降にいるプレイヤーには反応不要
    out.speedScale = 1.0;
    out.steerX = moveDirX;
    out.steerZ = moveDirZ;
    out.shouldPause = false;
    return out;
  }

  // 進行方向に対する右ベクトル (rightX, rightZ)
  const rightX = moveDirZ;
  const rightZ = -moveDirX;
  const lateralOffset = toPlayerX * rightX + toPlayerZ * rightZ;

  // 真正面かつ至近距離なら一時停止して押し合いを防止
  if (dist <= stopRadius && forwardDot >= 0.72 && Math.abs(lateralOffset) < 0.48) {
    out.speedScale = 0.0;
    out.steerX = moveDirX;
    out.steerZ = moveDirZ;
    out.shouldPause = true;
    return out;
  }

  // プレイヤーと逆側の横方向へ緩やかに避ける（ど真ん中なら右へ避ける）
  const evadeSideSign = lateralOffset >= 0 ? -1 : 1;
  const proximity = clamp01(
    (detectRadius - dist) / Math.max(0.1, detectRadius - stopRadius * 0.5),
  );
  const lateralWeight = 0.45 + proximity * 0.55;
  const fwdWeight = Math.max(0.2, 1.0 - proximity * 0.55);

  const rawX = moveDirX * fwdWeight + rightX * evadeSideSign * lateralWeight;
  const rawZ = moveDirZ * fwdWeight + rightZ * evadeSideSign * lateralWeight;
  const rawLen = Math.hypot(rawX, rawZ);

  out.steerX = rawLen > 1e-5 ? rawX / rawLen : moveDirX;
  out.steerZ = rawLen > 1e-5 ? rawZ / rawLen : moveDirZ;
  out.speedScale = Math.max(0.28, 1.0 - proximity * 0.65);
  out.shouldPause = false;
  return out;
}

export function normalizeAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * 指定座標 (x, z) が全ての既存会話NPCガード領域から `minClearanceMeters` 以上離れているか判定する。
 */
export function isClearOfGuardZones(
  x: number,
  z: number,
  guardZones: readonly CrowdGuardZone[],
  minClearanceMeters: number = CROWD_TALKABLE_NPC_CLEARANCE_M,
): boolean {
  for (let i = 0; i < guardZones.length; i += 1) {
    const g = guardZones[i];
    const req = Math.max(minClearanceMeters, g.radius);
    const dx = x - g.x;
    const dz = z - g.z;
    if (dx * dx + dz * dz < req * req) {
      return false;
    }
  }
  return true;
}

/**
 * 座標が既存会話NPCの保護半径内に入ってしまった場合、外側へ安全に押し出す。
 */
export function pushPointOutsideGuardZones(
  x: number,
  z: number,
  guardZones: readonly CrowdGuardZone[],
  minClearanceMeters: number = CROWD_TALKABLE_NPC_CLEARANCE_M,
): { readonly x: number; readonly z: number; readonly adjusted: boolean } {
  let outX = x;
  let outZ = z;
  let adjusted = false;

  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < guardZones.length; i += 1) {
      const g = guardZones[i];
      const req = Math.max(minClearanceMeters, g.radius) + 0.15;
      const dx = outX - g.x;
      const dz = outZ - g.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < req * req) {
        const dist = Math.sqrt(distSq);
        if (dist > 1e-4) {
          outX = g.x + (dx / dist) * req;
          outZ = g.z + (dz / dist) * req;
        } else {
          outX = g.x + req;
          outZ = g.z;
        }
        adjusted = true;
      }
    }
  }

  return { x: outX, z: outZ, adjusted };
}

// ============================================================================
// 6. 接近車両への回避ベクトル計算 ＆ 行動ステート遷移
// ============================================================================

/**
 * プレイヤー運転車両や走行中車両が接近した際、歩道側（進行方向と直交する安全側）へ
 * 緊急回避（running）するための回避単位ベクトルを算出する。
 */
export function computeVehicleAvoidance(
  npcX: number,
  npcZ: number,
  threats: readonly CrowdVehicleThreat[],
  triggerRadius = 7.5,
): CrowdAvoidanceVector {
  let sumX = 0;
  let sumZ = 0;
  let maxUrgency = 0;

  for (let i = 0; i < threats.length; i += 1) {
    const t = threats[i];
    if (t.speedMs < 0.8) continue;

    const toNpcX = npcX - t.x;
    const toNpcZ = npcZ - t.z;
    const dist = Math.hypot(toNpcX, toNpcZ);
    const effectiveRadius = triggerRadius + t.radius;
    if (dist > effectiveRadius || dist < 1e-4) continue;

    const vLen = Math.hypot(t.vx, t.vz);
    const fwdX = vLen > 1e-4 ? t.vx / vLen : 0;
    const fwdZ = vLen > 1e-4 ? t.vz / vLen : 1;

    // 車両の前方〜真横方向にある場合のみ強く反応
    const along = toNpcX * fwdX + toNpcZ * fwdZ;
    if (along < -1.5) continue;

    // 車両進行方向に対して左右どちら側にいるかで横方向回避ベクトルを決定
    const rightX = fwdZ;
    const rightZ = -fwdX;
    const lateral = toNpcX * rightX + toNpcZ * rightZ;
    const sideSign = lateral >= 0 ? 1 : -1;

    const urgency = clamp01(1.0 - dist / effectiveRadius);
    const awayX = toNpcX / dist;
    const awayZ = toNpcZ / dist;

    // 横方向 75% ＋ 離隔方向 25% で車道から素早く退避
    sumX += (rightX * sideSign * 0.75 + awayX * 0.25) * (0.4 + urgency);
    sumZ += (rightZ * sideSign * 0.75 + awayZ * 0.25) * (0.4 + urgency);
    if (urgency > maxUrgency) {
      maxUrgency = urgency;
    }
  }

  const len = Math.hypot(sumX, sumZ);
  if (len < 1e-4 || maxUrgency <= 0.05) {
    return {
      active: false,
      escapeX: 0,
      escapeZ: 0,
      urgency01: 0,
      shouldRun: false,
    };
  }

  return {
    active: true,
    escapeX: sumX / len,
    escapeZ: sumZ / len,
    urgency01: maxUrgency,
    shouldRun: true,
  };
}

/**
 * PR #10B (保留不具合2「白服NPCの視線ズレ」修正):
 * `anim_sitting_talking.glb` は頭部（mixamorig:Head）が平均 +39.6°（+X = キャラ左）へ回転する片側向きクリップのため、
 * パートナーが右側（-X）に座る `seatSlot === 'right'` の NPC は外側の虚空を向いてしまう。
 * 該当スロット再生時のみ首・頭のヨー＆ロール符号を反転して隣席パートナー方向へ視線を合わせる。
 */
export function shouldMirrorSittingTalkingHead(
  isSeated: boolean,
  state: CrowdBehaviorState,
  seatSlot?: CrowdSeatSlot,
): boolean {
  return isSeated && state === 'sitting_talking' && seatSlot === 'right';
}

/**
 * クォータニオン (qx, qy, qz, qw) のヨー＆ロール軸成分を反転し、ピッチ (qx) と単位ノルムを厳密保持する。
 */
export function computeMirroredYawRollQuat(
  qx: number,
  qy: number,
  qz: number,
  qw: number,
): readonly [number, number, number, number] {
  return [qx, -qy, -qz, qw];
}

/**
 * 行動ステートの次遷移を決定する純粋状態遷移関数。
 * - `stop_walking` → `idle` / `standing_idle` → `start_walking` → `walking` / `running`
 * - `sitting` ↔ `sitting_talking`（隣席パートナー有無連動）
 * - 接近車両脅威検知時は即座に `running` へ遷移（着席中除く）
 */
export function resolveNextCrowdState(
  current: CrowdBehaviorState,
  ctx: CrowdStateTransitionContext,
): CrowdBehaviorState {
  if (current === 'sitting' || current === 'sitting_talking') {
    if (ctx.shouldStandUpFromBench) {
      return 'standing_idle';
    }
    return ctx.hasSeatedPartner ? 'sitting_talking' : 'sitting';
  }

  if (ctx.hasThreat) {
    return 'running';
  }

  if (ctx.blockedByTrafficLight) {
    if (current === 'walking' || current === 'running' || current === 'start_walking') {
      return 'stop_walking';
    }
    if (current === 'stop_walking' && ctx.stateElapsedSec >= ctx.targetDurationSec) {
      return ctx.prefersStandingIdle ? 'standing_idle' : 'idle';
    }
    return current;
  }

  switch (current) {
    case 'idle':
    case 'standing_idle': {
      if (ctx.stateElapsedSec >= ctx.targetDurationSec) {
        return 'start_walking';
      }
      return current;
    }
    case 'start_walking': {
      if (ctx.stateElapsedSec >= ctx.targetDurationSec) {
        return ctx.wantsRun ? 'running' : 'walking';
      }
      return current;
    }
    case 'walking': {
      if (ctx.arrivedAtWaypoint && ctx.wantsPause) {
        return 'stop_walking';
      }
      return 'walking';
    }
    case 'running': {
      if (ctx.arrivedAtWaypoint) {
        return ctx.wantsPause ? 'stop_walking' : 'walking';
      }
      if (ctx.stateElapsedSec >= ctx.targetDurationSec) {
        return 'walking';
      }
      return 'running';
    }
    case 'stop_walking': {
      if (ctx.stateElapsedSec >= ctx.targetDurationSec) {
        return ctx.prefersStandingIdle ? 'standing_idle' : 'idle';
      }
      return current;
    }
  }
}

// ============================================================================
// 7. 既存ベンチ座標＆既存会話NPC保護ガード（3エリア単一ソース）
// ============================================================================

/** 既存会話NPC・スタッフ・主要インタラクト地点の保護リスト（半径 >= 2.0m 離隔保証） */
export const CROWD_GUARD_ZONES_BY_AREA: Readonly<
  Record<CrowdAreaId, readonly CrowdGuardZone[]>
> = {
  city: [
    // 重要会話NPC（田中・佐藤）＋北通りコンビニ店員
    { id: 'npc_tanaka', x: -33.2, z: -9.4, radius: 2.3 },
    { id: 'npc_sato', x: -9.2, z: -56.5, radius: 2.3 },
    { id: 'konbini_north_clerk', x: -21.82, z: -61.3, radius: 2.3 },
  ],
  takeshiba: [
    // 店舗・券売所スタッフ 5名
    { id: 'takeshiba_staff_ticket_booth', x: -14.2, z: -45.14, radius: 2.5 },
    { id: 'takeshiba_staff_souvenir_market', x: -32.02, z: 39.05, radius: 2.4 },
    { id: 'takeshiba_staff_softcream_stall', x: 13.25, z: 40.02, radius: 2.4 },
    { id: 'takeshiba_staff_takoyaki_stall', x: 22.75, z: 40.02, radius: 2.4 },
    { id: 'takeshiba_staff_crepe_stall', x: 32.25, z: 40.02, radius: 2.4 },
    // 固定着席・眺め会話観光客 5名
    { id: 'takeshiba_npc_sit_cafe', x: 10.48, z: -3.0, radius: 2.2 },
    { id: 'takeshiba_npc_sit_foodcourt', x: 14.22, z: 32.5, radius: 2.2 },
    { id: 'takeshiba_npc_sit_deck_bench', x: -42.0, z: -38.5, radius: 2.4 },
    { id: 'takeshiba_npc_gaze_pier', x: -22.5, z: -42.2, radius: 2.2 },
    { id: 'takeshiba_npc_gaze_stalls', x: 22.6, z: 36.8, radius: 2.2 },
    // PR #10B: オフ #2 BLAZE ＆ 隠れブローカー『クロウ』離隔ガード
    { id: 'takeshiba_npc_off_blaze', x: 37.5, z: -40.8, radius: 2.2 },
    { id: 'takeshiba_npc_hidden_broker', x: 116.8, z: 42.0, radius: 2.2 },
    // 乗船口
    { id: 'takeshiba_cruise_boarding', x: -7.0, z: -61.8, radius: 2.6 },
  ],
  island: [
    // しおかぜじま会話NPC 7名（案内係員・つりぐや店長・観光客5名）
    { id: 'island_guide_staff', x: -18.5, z: 30.15, radius: 2.5 },
    { id: 'island_tourist_beach_a', x: -3.8, z: 34.5, radius: 2.3 },
    { id: 'island_tourist_beach_b', x: 18.2, z: 36.2, radius: 2.3 },
    { id: 'island_tourist_lighthouse', x: -2.8, z: -31.0, radius: 2.4 },
    { id: 'island_tourist_trail', x: 12.0, z: 3.0, radius: 2.3 },
    { id: 'island_tourist_pier', x: -30.5, z: 42.5, radius: 2.3 },
    { id: 'island_fishing_master', x: -28.35, z: 25.45, radius: 2.5 },
    // 案内所カウンター・乗船口・展望双眼鏡
    { id: 'island_ticket_desk', x: -18.5, z: 32.0, radius: 2.4 },
    { id: 'island_boarding', x: -34.0, z: 53.0, radius: 2.6 },
    { id: 'island_disembark', x: -34.0, z: 47.0, radius: 2.3 },
    { id: 'island_binoculars', x: -5.6, z: -29.2, radius: 2.2 },
  ],
};

/**
 * 既存ベンチ定義（EXPANDED_BENCH_PLACEMENTS / TAKESHIBA_BENCHES / ISLAND_BENCH_PLACEMENTS と完全一致）。
 * - 竹芝の `takeshiba_bench_1` は既存会話観光客が専有しているため除外。
 */
export const CROWD_BENCHES_BY_AREA: Readonly<
  Record<CrowdAreaId, readonly CrowdBenchSpec[]>
> = {
  city: [
    // さくら中央公園（PARK_CX = 55, PARK_CZ = -102）
    { id: 'bench_park_c1', area: 'city', x: 48.2, z: -105.6, yaw: Math.PI * 0.35, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_park_c2', area: 'city', x: 61.8, z: -105.6, yaw: -Math.PI * 0.35, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_park_c3', area: 'city', x: 48.2, z: -98.4, yaw: Math.PI * 0.65, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_park_c4', area: 'city', x: 61.8, z: -98.4, yaw: -Math.PI * 0.65, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_park_w1', area: 'city', x: 43.2, z: -105.2, yaw: 0, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_park_e1', area: 'city', x: 66.8, z: -105.2, yaw: 0, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    // 中央駅前ロータリー広場
    { id: 'bench_plaza_w1', area: 'city', x: -27.2, z: 97.5, yaw: Math.PI / 2, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_plaza_w2', area: 'city', x: -27.2, z: 110.5, yaw: Math.PI / 2, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_plaza_e1', area: 'city', x: 26.2, z: 95.5, yaw: -Math.PI / 2, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'bench_plaza_e2', area: 'city', x: 26.2, z: 112.5, yaw: -Math.PI / 2, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
  ],
  takeshiba: [
    // 北岸ウッドデッキ（takeshiba_bench_1 は既存NPC専有のため除外）
    { id: 'takeshiba_bench_0', area: 'takeshiba', x: -56.0, z: -38.5, yaw: Math.PI, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'takeshiba_bench_3', area: 'takeshiba', x: 14.0, z: -38.5, yaw: Math.PI, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'takeshiba_bench_4', area: 'takeshiba', x: 28.0, z: -38.5, yaw: Math.PI, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'takeshiba_bench_5', area: 'takeshiba', x: 46.0, z: -38.5, yaw: Math.PI, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    // 東岸・中央プロムナード・駅前広場
    { id: 'takeshiba_bench_8', area: 'takeshiba', x: 68.5, z: 8.0, yaw: Math.PI * 0.5, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'takeshiba_bench_10', area: 'takeshiba', x: -18.2, z: 18.0, yaw: Math.PI * 0.5, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'takeshiba_bench_12', area: 'takeshiba', x: 4.2, z: 22.0, yaw: -Math.PI * 0.5, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'takeshiba_bench_13', area: 'takeshiba', x: -24.0, z: 50.5, yaw: 0, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'takeshiba_bench_14', area: 'takeshiba', x: 14.0, z: 50.5, yaw: 0, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
  ],
  island: [
    { id: 'island_bench_pier_plaza', area: 'island', x: -11.6, z: 29.6, yaw: 0.15, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    // FIX-NPC1-POLISH: 展望デッキ歩行面コライダー (ISLAND_DECK_TOP_Y = 8.26m) が getGroundHeight から直接返るため deckOffsetY = 0
    { id: 'island_bench_lighthouse_deck', area: 'island', x: 4.4, z: -31.8, yaw: 0.0, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
    { id: 'island_bench_forest_trail', area: 'island', x: -8.0, z: 15.2, yaw: 0.45, seatHeightAboveGround: 0.45, deckOffsetY: 0, supportsPair: true },
  ],
};

// ============================================================================
// 8. エリア別住民テンプレート配分（各エリア 15〜20 体・最大 20 体プール再利用）
// ============================================================================

/**
 * 元の街（20体）：住宅・商店街・公園・駅に合わせて全9種をバランス配置。
 * - ベンチ着席 6体（公園ペア会話2組4名 + 駅前ソロ休憩2名）
 * - 歩行・小走り・立ち止まり 14体（大通り・駅前・公園・住宅街・東側商店街・西新都心）
 */
const CITY_CROWD_ROSTER: readonly CrowdNpcSpawnSpec[] = [
  // 1-2. さくら公園ベンチ 座り会話ペア（高齢者ご夫婦）
  {
    id: 'city_crowd_01',
    modelId: 'npc_grandpa_01',
    area: 'city',
    seed01: 0.22,
    initialState: 'sitting_talking',
    benchId: 'bench_park_c1',
    seatSlot: 'left',
    partnerId: 'city_crowd_02',
    waypoints: [
      { x: 46.5, z: -102.0, pauseChance: 0.45 },
      { x: 55.0, z: -92.0, pauseChance: 0.4 },
      { x: 63.5, z: -102.0, pauseChance: 0.45 },
      { x: 55.0, z: -112.0, pauseChance: 0.4 },
    ],
    startWaypointIndex: 0,
  },
  {
    id: 'city_crowd_02',
    modelId: 'npc_grandma_01',
    area: 'city',
    seed01: 0.64,
    initialState: 'sitting_talking',
    benchId: 'bench_park_c1',
    seatSlot: 'right',
    partnerId: 'city_crowd_01',
    waypoints: [
      { x: 46.5, z: -101.0, pauseChance: 0.45 },
      { x: 55.0, z: -91.0, pauseChance: 0.4 },
      { x: 63.5, z: -101.0, pauseChance: 0.45 },
    ],
    startWaypointIndex: 0,
  },
  // 3-4. 駅前ロータリーベンチ 座り会話ペア（会社員＆女性）
  {
    id: 'city_crowd_03',
    modelId: 'npc_salaryman_01',
    area: 'city',
    seed01: 0.35,
    initialState: 'sitting_talking',
    benchId: 'bench_plaza_w1',
    seatSlot: 'left',
    partnerId: 'city_crowd_04',
    waypoints: [
      { x: -23.5, z: 97.5, pauseChance: 0.35 },
      { x: -23.5, z: 110.5, pauseChance: 0.35 },
      { x: -8.4, z: 86.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  {
    id: 'city_crowd_04',
    modelId: 'npc_woman_01',
    area: 'city',
    seed01: 0.71,
    initialState: 'sitting_talking',
    benchId: 'bench_plaza_w1',
    seatSlot: 'right',
    partnerId: 'city_crowd_03',
    waypoints: [
      { x: -22.5, z: 98.5, pauseChance: 0.35 },
      { x: -22.5, z: 111.5, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 5. さくら公園ベンチ 単独休憩（高齢者）
  {
    id: 'city_crowd_05',
    modelId: 'npc_grandma_01',
    area: 'city',
    seed01: 0.48,
    initialState: 'sitting',
    benchId: 'bench_park_c4',
    seatSlot: 'single',
    waypoints: [
      { x: 64.0, z: -98.0, pauseChance: 0.5 },
      { x: 64.0, z: -108.0, pauseChance: 0.5 },
    ],
    startWaypointIndex: 0,
  },
  // 6. 駅前東ベンチ 単独休憩（カジュアル男性）
  {
    id: 'city_crowd_06',
    modelId: 'npc_man_01',
    area: 'city',
    seed01: 0.52,
    initialState: 'sitting',
    benchId: 'bench_plaza_e1',
    seatSlot: 'single',
    waypoints: [
      { x: 23.0, z: 95.5, pauseChance: 0.35 },
      { x: 23.0, z: 112.5, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 7. 会社員（中央大通り西歩道・信号横断含む）
  {
    id: 'city_crowd_07',
    modelId: 'npc_salaryman_01',
    area: 'city',
    seed01: 0.18,
    initialState: 'walking',
    waypoints: [
      { x: -8.6, z: 68.0, pauseChance: 0.2 },
      { x: -8.6, z: 24.0, pauseChance: 0.25 },
      { x: -8.4, z: 7.4, nextCrosswalkAxis: 'NS', pauseChance: 0.15 },
      { x: -8.4, z: -7.4 },
      { x: -8.6, z: -38.0, pauseChance: 0.25 },
      { x: -7.4, z: -38.0 },
      { x: -7.4, z: -7.4, nextCrosswalkAxis: 'NS' },
      { x: -7.4, z: 7.4 },
      { x: -7.4, z: 68.0 },
    ],
    startWaypointIndex: 1,
  },
  // 8. 会社員（中央大通り東歩道）
  {
    id: 'city_crowd_08',
    modelId: 'npc_salaryman_01',
    area: 'city',
    seed01: 0.83,
    initialState: 'walking',
    waypoints: [
      { x: 8.6, z: 70.0, pauseChance: 0.25 },
      { x: 8.6, z: 12.0, pauseChance: 0.2 },
      { x: 8.4, z: 7.4, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: -7.4 },
      { x: 8.6, z: -48.0, pauseChance: 0.25 },
      { x: 7.4, z: -48.0 },
      { x: 7.4, z: -7.4, nextCrosswalkAxis: 'NS' },
      { x: 7.4, z: 7.4 },
      { x: 7.4, z: 70.0 },
    ],
    startWaypointIndex: 2,
  },
  // 9. きれいめ女性（東西大通り〜店舗前）
  {
    id: 'city_crowd_09',
    modelId: 'npc_woman_01',
    area: 'city',
    seed01: 0.29,
    initialState: 'walking',
    waypoints: [
      { x: -54.0, z: -8.8, pauseChance: 0.25 },
      { x: -12.0, z: -8.8, pauseChance: 0.2 },
      { x: -7.4, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.4, z: -8.4 },
      { x: 52.0, z: -8.8, pauseChance: 0.3 },
      { x: 52.0, z: -7.4 },
      { x: 7.4, z: -7.4, nextCrosswalkAxis: 'EW' },
      { x: -7.4, z: -7.4 },
      { x: -54.0, z: -7.4 },
    ],
    startWaypointIndex: 0,
  },
  // 10. カジュアル女性（中央南歩道〜商業エリア）
  {
    id: 'city_crowd_10',
    modelId: 'npc_woman_02',
    area: 'city',
    seed01: 0.61,
    initialState: 'walking',
    waypoints: [
      { x: -48.0, z: 8.8, pauseChance: 0.25 },
      { x: -11.0, z: 8.8, pauseChance: 0.2 },
      { x: -7.4, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.4, z: 8.4 },
      { x: 46.0, z: 8.8, pauseChance: 0.3 },
      { x: 46.0, z: 7.4 },
      { x: -48.0, z: 7.4 },
    ],
    startWaypointIndex: 1,
  },
  // 11. 男の子（さくら公園遊歩道を元気に小走り＆散歩）
  {
    id: 'city_crowd_11',
    modelId: 'npc_boy_01',
    area: 'city',
    seed01: 0.44,
    initialState: 'running',
    waypoints: [
      { x: 34.0, z: -96.0, pauseChance: 0.2 },
      { x: 46.0, z: -92.0, pauseChance: 0.2 },
      { x: 64.0, z: -92.0, pauseChance: 0.25 },
      { x: 74.0, z: -104.0, pauseChance: 0.2 },
      { x: 64.0, z: -114.0, pauseChance: 0.2 },
      { x: 42.0, z: -114.0, pauseChance: 0.2 },
    ],
    startWaypointIndex: 0,
  },
  // 12. 女の子（さくら公園〜北通り歩道）
  {
    id: 'city_crowd_12',
    modelId: 'npc_girl_01',
    area: 'city',
    seed01: 0.77,
    initialState: 'walking',
    waypoints: [
      { x: 36.0, z: -102.0, pauseChance: 0.25 },
      { x: 46.0, z: -112.0, pauseChance: 0.25 },
      { x: 58.0, z: -116.0, pauseChance: 0.3 },
      { x: 72.0, z: -102.0, pauseChance: 0.25 },
      { x: 54.0, z: -90.0, pauseChance: 0.25 },
    ],
    startWaypointIndex: 2,
  },
  // 13. 男の子（住宅街歩道）
  {
    id: 'city_crowd_13',
    modelId: 'npc_boy_01',
    area: 'city',
    seed01: 0.15,
    initialState: 'walking',
    waypoints: [
      { x: -16.0, z: 22.0, pauseChance: 0.25 },
      { x: -34.0, z: 22.0, pauseChance: 0.25 },
      { x: -34.0, z: 46.0, pauseChance: 0.2 },
      { x: -14.0, z: 46.0, pauseChance: 0.2 },
    ],
    startWaypointIndex: 0,
  },
  // 14. 高齢男性（公園ゆっくり散歩）
  {
    id: 'city_crowd_14',
    modelId: 'npc_grandpa_01',
    area: 'city',
    seed01: 0.56,
    initialState: 'walking',
    waypoints: [
      { x: 30.0, z: -90.0, pauseChance: 0.45 },
      { x: 30.0, z: -114.0, pauseChance: 0.45 },
      { x: 52.0, z: -118.0, pauseChance: 0.45 },
      { x: 52.0, z: -88.0, pauseChance: 0.45 },
    ],
    startWaypointIndex: 0,
  },
  // 15. 作業員（北商業・施設周辺巡回）
  {
    id: 'city_crowd_15',
    modelId: 'npc_worker_01',
    area: 'city',
    seed01: 0.38,
    initialState: 'walking',
    waypoints: [
      { x: 14.0, z: -26.0, pauseChance: 0.35 },
      { x: 14.0, z: -56.0, pauseChance: 0.35 },
      { x: 32.0, z: -56.0, pauseChance: 0.4 },
      { x: 32.0, z: -26.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 16. 作業員（駅前施設・東広場付近）
  {
    id: 'city_crowd_16',
    modelId: 'npc_worker_01',
    area: 'city',
    seed01: 0.89,
    initialState: 'standing_idle',
    waypoints: [
      { x: 20.0, z: 86.0, pauseChance: 0.4, lookYaw: -Math.PI * 0.3 },
      { x: 20.0, z: 114.0, pauseChance: 0.4 },
      { x: 11.0, z: 114.0, pauseChance: 0.35 },
      { x: 11.0, z: 86.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 17. カジュアル男性（東側日本商店街）
  {
    id: 'city_crowd_17',
    modelId: 'npc_man_01',
    area: 'city',
    seed01: 0.67,
    initialState: 'walking',
    waypoints: [
      { x: 162.0, z: -7.5, pauseChance: 0.3 },
      { x: 204.0, z: -7.5, pauseChance: 0.35 },
      { x: 204.0, z: 7.5, pauseChance: 0.3 },
      { x: 162.0, z: 7.5, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 18. カジュアル女性（東側日本商店街）
  {
    id: 'city_crowd_18',
    modelId: 'npc_woman_02',
    area: 'city',
    seed01: 0.31,
    initialState: 'walking',
    waypoints: [
      { x: 210.0, z: 7.2, pauseChance: 0.35 },
      { x: 170.0, z: 7.2, pauseChance: 0.3 },
      { x: 170.0, z: -7.2, pauseChance: 0.35 },
      { x: 210.0, z: -7.2, pauseChance: 0.3 },
    ],
    startWaypointIndex: 1,
  },
  // 19. 会社員（西側新都心オフィス大通り）
  {
    id: 'city_crowd_19',
    modelId: 'npc_salaryman_01',
    area: 'city',
    seed01: 0.51,
    initialState: 'walking',
    waypoints: [
      { x: -172.0, z: -8.6, pauseChance: 0.25 },
      { x: -236.0, z: -8.6, pauseChance: 0.25 },
      { x: -236.0, z: 8.6, pauseChance: 0.25 },
      { x: -172.0, z: 8.6, pauseChance: 0.25 },
    ],
    startWaypointIndex: 0,
  },
  // 20. カジュアル男性（駅前〜中央広場ジョギング／散策）
  {
    id: 'city_crowd_20',
    modelId: 'npc_man_01',
    area: 'city',
    seed01: 0.92,
    initialState: 'walking',
    waypoints: [
      { x: -22.0, z: 86.0, pauseChance: 0.25 },
      { x: 22.0, z: 86.0, pauseChance: 0.25 },
      { x: 22.0, z: 118.0, pauseChance: 0.25 },
      { x: -22.0, z: 118.0, pauseChance: 0.25 },
    ],
    startWaypointIndex: 1,
  },
];

/**
 * 竹芝エリア（18体）：会社員・きれいめ女性・カジュアル男女・港作業員を厚めに配置。
 * - ベンチ着席 6体（海辺デッキペア2名 + 駅前広場ペア2名 + プロムナード単独2名）
 * - 既存NPC専有ベンチ（takeshiba_bench_1）および全スタッフ/固定観光客から >= 2.0m 離隔
 */
const TAKESHIBA_CROWD_ROSTER: readonly CrowdNpcSpawnSpec[] = [
  // 1-2. 北岸ウッドデッキベンチ 座り会話ペア（会社員＆きれいめ女性）
  {
    id: 'tk_crowd_01',
    modelId: 'npc_salaryman_01',
    area: 'takeshiba',
    seed01: 0.25,
    initialState: 'sitting_talking',
    benchId: 'takeshiba_bench_3',
    seatSlot: 'left',
    partnerId: 'tk_crowd_02',
    waypoints: [
      { x: 14.0, z: -34.0, pauseChance: 0.35 },
      { x: 32.0, z: -34.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  {
    id: 'tk_crowd_02',
    modelId: 'npc_woman_01',
    area: 'takeshiba',
    seed01: 0.62,
    initialState: 'sitting_talking',
    benchId: 'takeshiba_bench_3',
    seatSlot: 'right',
    partnerId: 'tk_crowd_01',
    waypoints: [
      { x: 15.5, z: -34.0, pauseChance: 0.35 },
      { x: 33.5, z: -34.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 3-4. 駅前広場ベンチ 座り会話ペア（カジュアル男女）
  {
    id: 'tk_crowd_03',
    modelId: 'npc_man_01',
    area: 'takeshiba',
    seed01: 0.41,
    initialState: 'sitting_talking',
    benchId: 'takeshiba_bench_13',
    seatSlot: 'left',
    partnerId: 'tk_crowd_04',
    waypoints: [
      { x: -24.0, z: 46.5, pauseChance: 0.35 },
      { x: -12.0, z: 46.5, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  {
    id: 'tk_crowd_04',
    modelId: 'npc_woman_02',
    area: 'takeshiba',
    seed01: 0.78,
    initialState: 'sitting_talking',
    benchId: 'takeshiba_bench_13',
    seatSlot: 'right',
    partnerId: 'tk_crowd_03',
    waypoints: [
      { x: -22.5, z: 46.5, pauseChance: 0.35 },
      { x: -10.5, z: 46.5, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 5. 北西ウッドデッキベンチ 単独休憩（高齢者）
  {
    id: 'tk_crowd_05',
    modelId: 'npc_grandpa_01',
    area: 'takeshiba',
    seed01: 0.33,
    initialState: 'sitting',
    benchId: 'takeshiba_bench_0',
    seatSlot: 'single',
    waypoints: [
      { x: -56.0, z: -33.5, pauseChance: 0.5 },
      { x: -34.0, z: -33.5, pauseChance: 0.5 },
    ],
    startWaypointIndex: 0,
  },
  // 6. 中央プロムナードベンチ 単独休憩（きれいめ女性）
  {
    id: 'tk_crowd_06',
    modelId: 'npc_woman_01',
    area: 'takeshiba',
    seed01: 0.54,
    initialState: 'sitting',
    benchId: 'takeshiba_bench_10',
    seatSlot: 'single',
    waypoints: [
      { x: -14.5, z: 18.0, pauseChance: 0.35 },
      { x: -14.5, z: 36.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 7. 会社員（駅前〜中央プロムナード通勤風）
  {
    id: 'tk_crowd_07',
    modelId: 'npc_salaryman_01',
    area: 'takeshiba',
    seed01: 0.19,
    initialState: 'walking',
    waypoints: [
      { x: -14.0, z: 49.0, pauseChance: 0.2 },
      { x: -14.0, z: 10.0, pauseChance: 0.25 },
      { x: -14.0, z: -22.0, pauseChance: 0.25 },
      { x: -5.5, z: -22.0, pauseChance: 0.2 },
      { x: -5.5, z: 49.0, pauseChance: 0.25 },
    ],
    startWaypointIndex: 0,
  },
  // 8. 会社員（駅前広場〜東プロムナード）
  {
    id: 'tk_crowd_08',
    modelId: 'npc_salaryman_01',
    area: 'takeshiba',
    seed01: 0.86,
    initialState: 'walking',
    waypoints: [
      { x: 2.0, z: 48.0, pauseChance: 0.25 },
      { x: 2.0, z: 16.0, pauseChance: 0.2 },
      { x: 2.0, z: -20.0, pauseChance: 0.25 },
      { x: -8.0, z: -20.0 },
      { x: -8.0, z: 48.0 },
    ],
    startWaypointIndex: 1,
  },
  // 9. きれいめ女性（北岸海沿いウッドデッキ）
  {
    id: 'tk_crowd_09',
    modelId: 'npc_woman_01',
    area: 'takeshiba',
    seed01: 0.45,
    initialState: 'walking',
    waypoints: [
      { x: 10.0, z: -33.0, pauseChance: 0.3 },
      { x: 52.0, z: -33.0, pauseChance: 0.35 },
      { x: 52.0, z: -28.0, pauseChance: 0.25 },
      { x: 10.0, z: -28.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 10. カジュアル女性（北西デッキ散策）
  {
    id: 'tk_crowd_10',
    modelId: 'npc_woman_02',
    area: 'takeshiba',
    seed01: 0.72,
    initialState: 'walking',
    waypoints: [
      { x: -56.0, z: -30.0, pauseChance: 0.3 },
      { x: -26.0, z: -30.0, pauseChance: 0.3 },
      { x: -26.0, z: -22.0, pauseChance: 0.25 },
      { x: -56.0, z: -22.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 1,
  },
  // 11. 港湾作業員（桟橋入口西〜北西岸壁点検）
  {
    id: 'tk_crowd_11',
    modelId: 'npc_worker_01',
    area: 'takeshiba',
    seed01: 0.28,
    initialState: 'walking',
    waypoints: [
      { x: -18.0, z: -36.0, pauseChance: 0.4 },
      { x: -36.0, z: -36.0, pauseChance: 0.35 },
      { x: -52.0, z: -36.0, pauseChance: 0.4 },
      { x: -36.0, z: -32.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 12. 港湾作業員（桟橋・東岸デッキ巡回）
  {
    id: 'tk_crowd_12',
    modelId: 'npc_worker_01',
    area: 'takeshiba',
    seed01: 0.69,
    initialState: 'walking',
    waypoints: [
      { x: -4.0, z: -48.0, pauseChance: 0.35 },
      { x: -4.0, z: -36.0, pauseChance: 0.3 },
      { x: 18.0, z: -36.0, pauseChance: 0.4 },
      { x: 18.0, z: -32.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 1,
  },
  // 13. 港湾作業員（東岸プロムナード点検）
  {
    id: 'tk_crowd_13',
    modelId: 'npc_worker_01',
    area: 'takeshiba',
    seed01: 0.91,
    initialState: 'standing_idle',
    waypoints: [
      { x: 64.0, z: -18.0, pauseChance: 0.45, lookYaw: Math.PI * 0.5 },
      { x: 64.0, z: 16.0, pauseChance: 0.4 },
      { x: 64.0, z: 42.0, pauseChance: 0.4 },
      { x: 60.0, z: 16.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 14. カジュアル男性（観覧車〜東岸デッキジョギング/散歩）
  {
    id: 'tk_crowd_14',
    modelId: 'npc_man_01',
    area: 'takeshiba',
    seed01: 0.58,
    initialState: 'walking',
    waypoints: [
      { x: 26.0, z: -24.0, pauseChance: 0.25 },
      { x: 58.0, z: -24.0, pauseChance: 0.25 },
      { x: 58.0, z: 12.0, pauseChance: 0.25 },
      { x: 26.0, z: 12.0, pauseChance: 0.25 },
    ],
    startWaypointIndex: 0,
  },
  // 15. カジュアル男性（駅前広場待機・散策）
  {
    id: 'tk_crowd_15',
    modelId: 'npc_man_01',
    area: 'takeshiba',
    seed01: 0.14,
    initialState: 'idle',
    waypoints: [
      { x: -18.0, z: 52.0, pauseChance: 0.4 },
      { x: 6.0, z: 52.0, pauseChance: 0.35 },
      { x: 6.0, z: 44.0, pauseChance: 0.3 },
      { x: -18.0, z: 44.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 16. カジュアル女性（屋台エリア北〜カフェ前通り）
  {
    id: 'tk_crowd_16',
    modelId: 'npc_woman_02',
    area: 'takeshiba',
    seed01: 0.37,
    initialState: 'walking',
    waypoints: [
      { x: 10.0, z: 24.0, pauseChance: 0.3 },
      { x: 38.0, z: 24.0, pauseChance: 0.3 },
      { x: 38.0, z: 32.0, pauseChance: 0.3 },
      { x: 10.0, z: 32.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 17. 男の子（プロムナード広場を小走り）
  {
    id: 'tk_crowd_17',
    modelId: 'npc_boy_01',
    area: 'takeshiba',
    seed01: 0.49,
    initialState: 'running',
    waypoints: [
      { x: -12.0, z: 8.0, pauseChance: 0.2 },
      { x: -12.0, z: -12.0, pauseChance: 0.2 },
      { x: -2.0, z: -12.0, pauseChance: 0.2 },
      { x: -2.0, z: 8.0, pauseChance: 0.2 },
    ],
    startWaypointIndex: 0,
  },
  // 18. 女の子（水族館前〜西プロムナード散歩）
  {
    id: 'tk_crowd_18',
    modelId: 'npc_girl_01',
    area: 'takeshiba',
    seed01: 0.81,
    initialState: 'walking',
    waypoints: [
      { x: -38.0, z: 20.0, pauseChance: 0.25 },
      { x: -28.0, z: 20.0, pauseChance: 0.25 },
      { x: -28.0, z: 32.0, pauseChance: 0.25 },
      { x: -38.0, z: 32.0, pauseChance: 0.25 },
    ],
    startWaypointIndex: 0,
  },
];

/**
 * しおかぜじま（15体）：観光客風カジュアル男女・子供・地元高齢者・港湾作業員を
 * 桟橋・広場・白砂ビーチ・ヤシの小道・灯台展望ベンチ付近へ配置。
 * - ベンチ着席 4体（案内所前ベンチペア2名 + 灯台展望ベンチ1名 + ヤシの小道ベンチ1名）
 * - 既存島会話NPC 7名＋案内所・乗船口・双眼鏡からすべて >= 2.0m 離隔＆乾燥陸地/桟橋のみ使用
 */
const ISLAND_CROWD_ROSTER: readonly CrowdNpcSpawnSpec[] = [
  // 1-2. 案内所前ベンチ 座り会話ペア（地元高齢者ご夫婦）
  {
    id: 'isl_crowd_01',
    modelId: 'npc_grandpa_01',
    area: 'island',
    seed01: 0.27,
    initialState: 'sitting_talking',
    benchId: 'island_bench_pier_plaza',
    seatSlot: 'left',
    partnerId: 'isl_crowd_02',
    waypoints: [
      { x: -11.6, z: 26.0, pauseChance: 0.45 },
      { x: -8.0, z: 22.0, pauseChance: 0.45 },
    ],
    startWaypointIndex: 0,
  },
  {
    id: 'isl_crowd_02',
    modelId: 'npc_grandma_01',
    area: 'island',
    seed01: 0.68,
    initialState: 'sitting_talking',
    benchId: 'island_bench_pier_plaza',
    seatSlot: 'right',
    partnerId: 'isl_crowd_01',
    waypoints: [
      { x: -10.5, z: 26.0, pauseChance: 0.45 },
      { x: -7.0, z: 22.0, pauseChance: 0.45 },
    ],
    startWaypointIndex: 0,
  },
  // 3. 灯台展望ベンチ 単独休憩（地元おばあさん）
  {
    id: 'isl_crowd_03',
    modelId: 'npc_grandma_01',
    area: 'island',
    seed01: 0.42,
    initialState: 'sitting',
    benchId: 'island_bench_lighthouse_deck',
    seatSlot: 'single',
    waypoints: [
      { x: 4.4, z: -29.5, pauseChance: 0.5 },
      { x: 2.0, z: -29.5, pauseChance: 0.5 },
    ],
    startWaypointIndex: 0,
  },
  // 4. ヤシの小道ベンチ 単独休憩（観光客女性）
  {
    id: 'isl_crowd_04',
    modelId: 'npc_woman_02',
    area: 'island',
    seed01: 0.55,
    initialState: 'sitting',
    benchId: 'island_bench_forest_trail',
    seatSlot: 'single',
    waypoints: [
      { x: -6.0, z: 14.0, pauseChance: 0.4 },
      { x: -4.0, z: 8.0, pauseChance: 0.4 },
    ],
    startWaypointIndex: 0,
  },
  // 5. 港湾作業員（木造桟橋北側〜入口付近点検、既存桟橋NPC (-30.5,42.5) と離隔）
  {
    id: 'isl_crowd_05',
    modelId: 'npc_worker_01',
    area: 'island',
    seed01: 0.21,
    initialState: 'walking',
    waypoints: [
      { x: -37.2, z: 36.5, pauseChance: 0.4 },
      { x: -37.2, z: 44.0, pauseChance: 0.4 },
      { x: -34.5, z: 38.0, pauseChance: 0.35 },
      { x: -34.5, z: 35.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 6. 港湾作業員（桟橋陸側広場〜案内所北西の乾いた広場）
  {
    id: 'isl_crowd_06',
    modelId: 'npc_worker_01',
    area: 'island',
    seed01: 0.74,
    initialState: 'standing_idle',
    waypoints: [
      { x: -24.5, z: 21.0, pauseChance: 0.4, lookYaw: 0.4 },
      { x: -24.0, z: 29.0, pauseChance: 0.4 },
      { x: -20.5, z: 21.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
  // 7. 観光客カジュアル男性（白砂ビーチ西〜中央）
  {
    id: 'isl_crowd_07',
    modelId: 'npc_man_01',
    area: 'island',
    seed01: 0.36,
    initialState: 'walking',
    waypoints: [
      { x: -9.5, z: 34.0, pauseChance: 0.3 },
      { x: 1.5, z: 30.0, pauseChance: 0.3 },
      { x: 11.0, z: 27.5, pauseChance: 0.3 },
      { x: 2.0, z: 25.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 8. 観光客カジュアル女性（白砂ビーチ〜中央広場）
  {
    id: 'isl_crowd_08',
    modelId: 'npc_woman_02',
    area: 'island',
    seed01: 0.83,
    initialState: 'walking',
    waypoints: [
      { x: 8.5, z: 31.0, pauseChance: 0.3 },
      { x: 16.0, z: 28.0, pauseChance: 0.35 },
      { x: 12.0, z: 21.0, pauseChance: 0.3 },
      { x: 3.5, z: 23.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 1,
  },
  // 9. 観光客きれいめ女性（中央小道〜灯台アプローチ下）
  {
    id: 'isl_crowd_09',
    modelId: 'npc_woman_01',
    area: 'island',
    seed01: 0.47,
    initialState: 'walking',
    waypoints: [
      { x: -2.0, z: 18.0, pauseChance: 0.3 },
      { x: -2.0, z: 4.0, pauseChance: 0.3 },
      { x: 2.0, z: -6.0, pauseChance: 0.35 },
      { x: 4.0, z: 8.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 10. 男の子（ビーチ広場を元気に小走り）
  {
    id: 'isl_crowd_10',
    modelId: 'npc_boy_01',
    area: 'island',
    seed01: 0.19,
    initialState: 'running',
    waypoints: [
      { x: -8.0, z: 24.0, pauseChance: 0.2 },
      { x: 1.0, z: 22.0, pauseChance: 0.2 },
      { x: 7.0, z: 26.0, pauseChance: 0.2 },
      { x: -1.5, z: 29.0, pauseChance: 0.2 },
    ],
    startWaypointIndex: 0,
  },
  // 11. 女の子（ヤシの小道〜中央広場）
  {
    id: 'isl_crowd_11',
    modelId: 'npc_girl_01',
    area: 'island',
    seed01: 0.79,
    initialState: 'walking',
    waypoints: [
      { x: -12.0, z: 18.0, pauseChance: 0.25 },
      { x: -4.0, z: 12.0, pauseChance: 0.25 },
      { x: 4.0, z: 15.0, pauseChance: 0.25 },
      { x: -5.0, z: 21.0, pauseChance: 0.25 },
    ],
    startWaypointIndex: 1,
  },
  // 12. 地元おじいさん（西側小道ゆっくり散歩）
  {
    id: 'isl_crowd_12',
    modelId: 'npc_grandpa_01',
    area: 'island',
    seed01: 0.63,
    initialState: 'walking',
    waypoints: [
      { x: -18.0, z: 18.0, pauseChance: 0.45 },
      { x: -22.0, z: 8.0, pauseChance: 0.45 },
      { x: -14.0, z: 2.0, pauseChance: 0.45 },
      { x: -12.0, z: 12.0, pauseChance: 0.45 },
    ],
    startWaypointIndex: 0,
  },
  // 13. 観光客カジュアル男性（灯台アプローチスロープ〜展望デッキ東側）
  {
    id: 'isl_crowd_13',
    modelId: 'npc_man_01',
    area: 'island',
    seed01: 0.88,
    initialState: 'walking',
    waypoints: [
      { x: 1.5, z: -8.0, pauseChance: 0.3 },
      { x: 2.2, z: -22.0, pauseChance: 0.3 },
      { x: 3.5, z: -28.0, pauseChance: 0.4 },
      { x: -1.0, z: -20.0, pauseChance: 0.25 },
    ],
    startWaypointIndex: 0,
  },
  // 14. 観光客女性（東側入江手前トレイル散策）
  {
    id: 'isl_crowd_14',
    modelId: 'npc_woman_01',
    area: 'island',
    seed01: 0.31,
    initialState: 'walking',
    waypoints: [
      { x: 16.0, z: 14.0, pauseChance: 0.3 },
      { x: 24.0, z: 10.0, pauseChance: 0.35 },
      { x: 22.0, z: -4.0, pauseChance: 0.35 },
      { x: 14.0, z: -4.0, pauseChance: 0.3 },
    ],
    startWaypointIndex: 0,
  },
  // 15. 観光客カジュアル男性（西側桟橋付け根・海眺め待機＆散歩）
  {
    id: 'isl_crowd_15',
    modelId: 'npc_man_01',
    area: 'island',
    seed01: 0.52,
    initialState: 'idle',
    waypoints: [
      { x: -24.0, z: 18.0, pauseChance: 0.4, lookYaw: -Math.PI * 0.4 },
      { x: -16.0, z: 10.0, pauseChance: 0.35 },
      { x: -24.0, z: 6.0, pauseChance: 0.35 },
    ],
    startWaypointIndex: 0,
  },
];

export const CROWD_ROSTER_BY_AREA: Readonly<
  Record<CrowdAreaId, readonly CrowdNpcSpawnSpec[]>
> = {
  city: CITY_CROWD_ROSTER,
  takeshiba: TAKESHIBA_CROWD_ROSTER,
  island: ISLAND_CROWD_ROSTER,
};

export function getCrowdRosterForArea(
  area: CrowdAreaId,
): readonly CrowdNpcSpawnSpec[] {
  return CROWD_ROSTER_BY_AREA[area];
}

export function getCrowdBenchesForArea(
  area: CrowdAreaId,
): readonly CrowdBenchSpec[] {
  return CROWD_BENCHES_BY_AREA[area];
}

export function findCrowdBenchById(
  area: CrowdAreaId,
  benchId: string,
): CrowdBenchSpec | null {
  const list = CROWD_BENCHES_BY_AREA[area];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === benchId) return list[i];
  }
  return null;
}

export function getCrowdGuardZonesForArea(
  area: CrowdAreaId,
): readonly CrowdGuardZone[] {
  return CROWD_GUARD_ZONES_BY_AREA[area];
}
