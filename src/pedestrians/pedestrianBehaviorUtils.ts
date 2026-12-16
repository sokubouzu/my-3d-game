/**
 * PHASE 3-B1: 歩行者 NPC 行動・アニメーション同期の純粋ロジック群（Three.js / DOM 非依存）。
 *
 * 1. 赤信号横断歩道待機位置の 4列×3段（12スロット）決定論的分散
 * 2. 実移動距離（変位ベクトル）ベース速度トラッカー＆ヒステリシス（足踏み根絶）
 * 3. 1.5s 横回避ステア → 3.0s 以降 2.0s 一時 NPC 衝突緩和安全弁（団子スタック解消）
 * 4. 決定論的 5スロット クリップウェイトブレンダー（ベンチ座り姿勢残留根絶）
 */

// ---------------------------------------------------------------------------
// 1. 横断歩道待機スロット分散（歩道幅 4列 × 後方 3段 = 12スロット）
// ---------------------------------------------------------------------------

/** 歩道幅方向（横断方向に直交）の待機列オフセット (m) */
export const CROSSWALK_LAT_SLOTS = [-0.78, -0.26, 0.26, 0.78] as const;

/** 車道縁石（±6.0m）から歩道奥側へ後退する待機段オフセット (m) */
export const CROSSWALK_BACK_SLOTS = [0.0, 0.52, 1.04] as const;

/** 渡り先の歩道目標点へも平行レーン感を保つ穏やかな横オフセット係数 */
export const CROSSWALK_EXIT_LAT_SCALE = 0.72;

export interface CrosswalkSlotOffsetOut {
  latOffset: number;
  backOffset: number;
  slotIndex: number;
  col: number;
  row: number;
}

/**
 * 市民 ID を djb2 + avalanche ミックスで決定論的ハッシュ化する。
 */
export function hashCitizenId(id: string): number {
  let h = 5381;
  for (let i = 0; i < id.length; i += 1) {
    h = (Math.imul(h, 33) ^ id.charCodeAt(i)) >>> 0;
  }
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

/**
 * NPC ごとに赤信号時の待機スロット（歩道の左右・前後オフセット）をゼロアロケーションで決定する。
 */
export function computeCrosswalkWaitSlotOffset(
  citizenId: string,
  out: CrosswalkSlotOffsetOut,
): void {
  const slotIndex = hashCitizenId(citizenId) % 12;
  const col = slotIndex % 4;
  const row = Math.floor(slotIndex / 4) % 3;
  out.slotIndex = slotIndex;
  out.col = col;
  out.row = row;
  out.latOffset = CROSSWALK_LAT_SLOTS[col];
  out.backOffset = CROSSWALK_BACK_SLOTS[row];
}

// ---------------------------------------------------------------------------
// 2. 実移動距離ベース速度トラッカー & Idle/Walk ヒステリシス
// ---------------------------------------------------------------------------

/** 待機 -> 歩行 遷移しきい値 (m/s) */
export const WALK_ENTER_SPEED_MS = 0.22;
/** 歩行 -> 待機 遷移しきい値 (m/s) */
export const WALK_EXIT_SPEED_MS = 0.14;
/** 実質停止とみなす瞬間速度しきい値 (m/s) */
export const STOP_SNAP_SPEED_MS = 0.06;

export interface RealSpeedTracker {
  smoothVelX: number;
  smoothVelZ: number;
  actualSpeed: number;
  isWalking: boolean;
}

export function createRealSpeedTracker(): RealSpeedTracker {
  return {
    smoothVelX: 0,
    smoothVelZ: 0,
    actualSpeed: 0,
    isWalking: false,
  };
}

export function resetRealSpeedTracker(tracker: RealSpeedTracker): void {
  tracker.smoothVelX = 0;
  tracker.smoothVelZ = 0;
  tracker.actualSpeed = 0;
  tracker.isWalking = false;
}

export function seedRealSpeedTracker(
  tracker: RealSpeedTracker,
  speedMs: number,
  yaw: number,
): void {
  const safeSpeed = speedMs > 0 ? speedMs : 0;
  tracker.smoothVelX = Math.sin(yaw) * safeSpeed;
  tracker.smoothVelZ = Math.cos(yaw) * safeSpeed;
  tracker.actualSpeed = safeSpeed;
  tracker.isWalking = safeSpeed >= WALK_ENTER_SPEED_MS;
}

/**
 * 前フレームからの実変位 `(dx, dz)` に基づき、押し戻し振動を除去した実測速度を更新し、
 * シュミットトリガ・ヒステリシス（`0.14 <-> 0.22 m/s`）で `isWalking` を判定する。
 */
export function updateRealSpeedTracker(
  tracker: RealSpeedTracker,
  dt: number,
  dx: number,
  dz: number,
  suppressPassivePush: boolean,
): number {
  if (dt <= 1e-4) {
    return tracker.actualSpeed;
  }

  if (suppressPassivePush) {
    const velDecay = Math.exp(-dt * 22.0);
    tracker.smoothVelX *= velDecay;
    tracker.smoothVelZ *= velDecay;
    tracker.actualSpeed *= Math.exp(-dt * 26.0);
    if (tracker.actualSpeed < WALK_EXIT_SPEED_MS) {
      tracker.actualSpeed = 0;
      tracker.isWalking = false;
    }
    return tracker.actualSpeed;
  }

  const vx = dx / dt;
  const vz = dz / dt;
  const instSpeed = Math.min(6.0, Math.hypot(vx, vz));

  const velAlpha = 1 - Math.exp(-dt * 12.0);
  tracker.smoothVelX += (vx - tracker.smoothVelX) * velAlpha;
  tracker.smoothVelZ += (vz - tracker.smoothVelZ) * velAlpha;
  const vectorSpeed = Math.min(
    6.0,
    Math.hypot(tracker.smoothVelX, tracker.smoothVelZ),
  );

  const measured =
    instSpeed < STOP_SNAP_SPEED_MS ? 0 : Math.min(instSpeed, vectorSpeed);

  const rate = measured < tracker.actualSpeed ? 24.0 : 14.0;
  const speedAlpha = 1 - Math.exp(-dt * rate);
  tracker.actualSpeed += (measured - tracker.actualSpeed) * speedAlpha;

  if (tracker.actualSpeed < 0.015 && measured < 0.015) {
    tracker.actualSpeed = 0;
  }

  if (tracker.isWalking) {
    if (tracker.actualSpeed < WALK_EXIT_SPEED_MS) {
      tracker.isWalking = false;
    }
  } else if (tracker.actualSpeed >= WALK_ENTER_SPEED_MS) {
    tracker.isWalking = true;
  }

  return tracker.actualSpeed;
}

// ---------------------------------------------------------------------------
// 3. 詰まり検知（1.5s 横回避ステア -> 3.0s 以降 2.0s NPC 衝突緩和安全弁）
// ---------------------------------------------------------------------------

export const STUCK_LATERAL_STEER_SEC = 1.5;
export const STUCK_RELAX_TRIGGER_SEC = 3.0;
export const STUCK_NPC_RELAX_DURATION_SEC = 2.0;
export const STUCK_PROGRESS_RESET_DIST_M = 0.22;

export interface StuckSafetyState {
  anchorX: number;
  anchorZ: number;
  stuckTimer: number;
  lateralSteerActive: boolean;
  lateralSteerSign: number;
  npcCollisionRelaxTimer: number;
}

export interface StuckStepOut {
  lateralSteerActive: boolean;
  lateralSteerSign: number;
  relaxJustTriggered: boolean;
  staticHardStuck: boolean;
}

export function createStuckSafetyState(x: number, z: number): StuckSafetyState {
  return {
    anchorX: x,
    anchorZ: z,
    stuckTimer: 0,
    lateralSteerActive: false,
    lateralSteerSign: 1,
    npcCollisionRelaxTimer: 0,
  };
}

export function resetStuckAnchor(
  state: StuckSafetyState,
  x: number,
  z: number,
): void {
  state.anchorX = x;
  state.anchorZ = z;
  state.stuckTimer = 0;
  state.lateralSteerActive = false;
}

/**
 * 移動意欲があるのに進めない状態を計測し、段階的に詰まりを解消する（ゼロアロケーション）。
 * - 赤信号待ち・車両停止・POI滞留中（`wantsToAdvance === false`）は計測せずアンカーをリセット。
 * - `1.5s` 停滞で横回避ステアを起動し、`3.0s` 停滞で 2.0 秒間 NPC 同士衝突のみ緩和する安全弁を発動。
 */
export function stepStuckSafetyValve(
  state: StuckSafetyState,
  dt: number,
  x: number,
  z: number,
  wantsToAdvance: boolean,
  blockedByHuman: boolean,
  preferredOpenSide: number,
  out: StuckStepOut,
): void {
  state.npcCollisionRelaxTimer = Math.max(
    0,
    state.npcCollisionRelaxTimer - dt,
  );

  out.lateralSteerActive = false;
  out.lateralSteerSign = state.lateralSteerSign;
  out.relaxJustTriggered = false;
  out.staticHardStuck = false;

  if (!wantsToAdvance) {
    resetStuckAnchor(state, x, z);
    return;
  }

  const progressed = Math.hypot(x - state.anchorX, z - state.anchorZ);
  if (progressed >= STUCK_PROGRESS_RESET_DIST_M) {
    resetStuckAnchor(state, x, z);
    return;
  }

  state.stuckTimer += dt;
  if (preferredOpenSide !== 0) {
    state.lateralSteerSign = preferredOpenSide > 0 ? 1 : -1;
  }

  if (state.stuckTimer >= STUCK_RELAX_TRIGGER_SEC) {
    state.npcCollisionRelaxTimer = STUCK_NPC_RELAX_DURATION_SEC;
    out.relaxJustTriggered = true;
    if (!blockedByHuman) {
      out.staticHardStuck = true;
    }
    resetStuckAnchor(state, x, z);
    return;
  }

  if (state.stuckTimer >= STUCK_LATERAL_STEER_SEC) {
    state.lateralSteerActive = true;
    out.lateralSteerActive = true;
    out.lateralSteerSign = state.lateralSteerSign;
  }
}

// ---------------------------------------------------------------------------
// 4. 決定論的 5スロット クリップウェイトブレンダー
// ---------------------------------------------------------------------------

export const CLIP_SLOT_IDLE = 0;
export const CLIP_SLOT_WALK = 1;
export const CLIP_SLOT_RUN = 2;
export const CLIP_SLOT_PHONE = 3;
export const CLIP_SLOT_BENCH = 4;
export const CLIP_SLOT_COUNT = 5;

/**
 * `AnimationMixer.crossFadeTo` の weight 取りこぼしを排除するため、5スロットの全ウェイトを毎フレーム決定論的に正規化管理する。
 * @returns ベンチ着座スロットのウェイトが強制ゼロクリアされた場合 `true`（呼び出し側で骨格レスト復元を発火）
 */
export function stepDeterministicClipWeights(
  weights: Float32Array,
  availableMask: number,
  targetSlot: number,
  dt: number,
  fadeSec: number,
  snapImmediate: boolean,
  forceClearBench: boolean,
): boolean {
  let safeTarget = targetSlot;
  if (
    safeTarget < 0 ||
    safeTarget >= CLIP_SLOT_COUNT ||
    ((availableMask >> safeTarget) & 1) === 0
  ) {
    if ((availableMask & (1 << CLIP_SLOT_IDLE)) !== 0) {
      safeTarget = CLIP_SLOT_IDLE;
    } else {
      safeTarget = 0;
      for (let i = 0; i < CLIP_SLOT_COUNT; i += 1) {
        if (((availableMask >> i) & 1) !== 0) {
          safeTarget = i;
          break;
        }
      }
    }
  }

  let benchWasForceCleared = false;
  if (snapImmediate) {
    if (safeTarget !== CLIP_SLOT_BENCH && weights[CLIP_SLOT_BENCH] > 0) {
      benchWasForceCleared = true;
    }
    for (let i = 0; i < CLIP_SLOT_COUNT; i += 1) {
      weights[i] = i === safeTarget ? 1.0 : 0.0;
    }
    return benchWasForceCleared;
  }

  const step = dt > 0 ? dt / Math.max(0.016, fadeSec) : 1.0;
  if (
    forceClearBench &&
    safeTarget !== CLIP_SLOT_BENCH &&
    weights[CLIP_SLOT_BENCH] > 0
  ) {
    weights[CLIP_SLOT_BENCH] = 0;
    benchWasForceCleared = true;
  }

  let sum = 0;
  for (let i = 0; i < CLIP_SLOT_COUNT; i += 1) {
    if (((availableMask >> i) & 1) === 0) {
      weights[i] = 0;
      continue;
    }
    if (i === safeTarget) {
      weights[i] = Math.min(1.0, weights[i] + step);
    } else if (forceClearBench && i === CLIP_SLOT_BENCH) {
      weights[i] = 0;
    } else {
      weights[i] = Math.max(0.0, weights[i] - step);
    }
    if (weights[i] <= 0.001 && i !== safeTarget) {
      weights[i] = 0;
    }
    sum += weights[i];
  }

  if (sum <= 1e-4) {
    for (let i = 0; i < CLIP_SLOT_COUNT; i += 1) {
      weights[i] = 0;
    }
    weights[safeTarget] = 1.0;
  } else {
    const inv = 1.0 / sum;
    for (let i = 0; i < CLIP_SLOT_COUNT; i += 1) {
      weights[i] *= inv;
    }
  }

  return benchWasForceCleared;
}
