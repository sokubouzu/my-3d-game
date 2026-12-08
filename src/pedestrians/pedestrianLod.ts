/**
 * PHASE 5-NPC4: 60FPS 死守のための NPC 距離別アニメーション更新間引き（4段階 LOD）＆カリング純粋ロジック。
 *
 * - Three.js / DOM 非依存の純粋 TypeScript モジュール（Node 22 で直接ユニットテスト可能）。
 * - すべての判定・累積 dt 計算を呼び出し側の再利用オブジェクトへ書き戻し、毎フレーム GC 確保ゼロを厳守する。
 *
 * 距離しきい値:
 * - 近距離 (<= 28m) または会話中: 毎フレーム通常更新 (interval = 1)
 * - 中距離 (28m 〜 55m): 2フレームに1回 AnimationMixer.update(accumulatedDt)
 * - 遠距離 (55m 〜 85m): 4フレームに1回 AnimationMixer.update(accumulatedDt)
 * - 超遠距離 (> 85m): visible = false で描画・アニメ更新を完全スキップ
 */

export const NPC_LOD_NEAR_DIST_M = 28.0;
export const NPC_LOD_MID_DIST_M = 55.0;
export const NPC_LOD_FAR_DIST_M = 85.0;

export const NPC_LOD_NEAR_DIST_SQ = NPC_LOD_NEAR_DIST_M * NPC_LOD_NEAR_DIST_M;
export const NPC_LOD_MID_DIST_SQ = NPC_LOD_MID_DIST_M * NPC_LOD_MID_DIST_M;
export const NPC_LOD_FAR_DIST_SQ = NPC_LOD_FAR_DIST_M * NPC_LOD_FAR_DIST_M;

export const NPC_LOD_NEAR_INTERVAL = 1;
export const NPC_LOD_MID_INTERVAL = 2;
export const NPC_LOD_FAR_INTERVAL = 4;

export type NpcLodTier = 'near' | 'mid' | 'far' | 'culled';

export interface NpcLodTracker {
  pendingAnimDt: number;
  lastTier: NpcLodTier;
}

export interface NpcLodStepOut {
  tier: NpcLodTier;
  visible: boolean;
  shouldUpdateAnim: boolean;
  stepDt: number;
}

export function createNpcLodTracker(): NpcLodTracker {
  return {
    pendingAnimDt: 0,
    lastTier: 'near',
  };
}

export function createNpcLodStepOut(): NpcLodStepOut {
  return {
    tier: 'near',
    visible: true,
    shouldUpdateAnim: true,
    stepDt: 0,
  };
}

/**
 * 距離二乗と会話状態から 4 段階 LOD ティアを判定する。
 * 会話中の NPC は距離に関わらず必ず `'near'`（フルレート・可視）を強制維持する。
 */
export function classifyNpcLodTier(
  distSq: number,
  isTalking: boolean,
): NpcLodTier {
  if (isTalking) return 'near';
  if (distSq > NPC_LOD_FAR_DIST_SQ) return 'culled';
  if (distSq > NPC_LOD_MID_DIST_SQ) return 'far';
  if (distSq > NPC_LOD_NEAR_DIST_SQ) return 'mid';
  return 'near';
}

/**
 * 1 フレーム分の NPC アニメーション更新可否・可視状態・累積 stepDt をゼロアロケーションで算出する。
 * - `slotIndex` による位相ずらし（`frameIndex + slotIndex`）で中・遠距離 NPC の更新フレームを均等分散し、
 *   フレームスパイクを防止する。
 */
export function stepNpcLodAnimation(
  tracker: NpcLodTracker,
  distSq: number,
  frameIndex: number,
  slotIndex: number,
  dt: number,
  inFrustum: boolean,
  isTalking: boolean,
  out: NpcLodStepOut,
): void {
  const safeDt = dt > 0 ? dt : 0;
  const tier = classifyNpcLodTier(distSq, isTalking);
  tracker.lastTier = tier;
  out.tier = tier;

  // 超遠距離（85m 以遠）かつ非会話時: 描画＆アニメ更新を完全スキップ
  if (tier === 'culled') {
    tracker.pendingAnimDt = 0;
    out.visible = false;
    out.shouldUpdateAnim = false;
    out.stepDt = 0;
    return;
  }

  out.visible = true;

  // カメラフラスタム外（非会話時）: スキニング・ミキサー更新のみスキップ
  if (!inFrustum && !isTalking) {
    tracker.pendingAnimDt = Math.min(0.12, tracker.pendingAnimDt + safeDt);
    out.shouldUpdateAnim = false;
    out.stepDt = 0;
    return;
  }

  // 近距離（28m 以内）または会話中: 毎フレーム通常更新
  if (tier === 'near') {
    const stepDt = Math.min(0.08, safeDt + tracker.pendingAnimDt);
    tracker.pendingAnimDt = 0;
    out.shouldUpdateAnim = true;
    out.stepDt = stepDt;
    return;
  }

  // 中距離（28m 〜 55m）: 2フレームに1回 accumulatedDt で更新
  if (tier === 'mid') {
    tracker.pendingAnimDt += safeDt;
    if (((frameIndex + slotIndex) & 1) !== 0) {
      out.shouldUpdateAnim = false;
      out.stepDt = 0;
      return;
    }
    const stepDt = Math.min(0.12, tracker.pendingAnimDt);
    tracker.pendingAnimDt = 0;
    out.shouldUpdateAnim = true;
    out.stepDt = stepDt;
    return;
  }

  // 遠距離（55m 〜 85m）: 4フレームに1回 accumulatedDt で更新
  tracker.pendingAnimDt += safeDt;
  if (((frameIndex + slotIndex) & 3) !== 0) {
    out.shouldUpdateAnim = false;
    out.stepDt = 0;
    return;
  }
  const stepDt = Math.min(0.2, tracker.pendingAnimDt);
  tracker.pendingAnimDt = 0;
  out.shouldUpdateAnim = true;
  out.stepDt = stepDt;
}
