/**
 * HOME-05 / HOME-07B / HOME-12:
 * 自宅内の残り生活アクション（ソファ・椅子着座、シャワー入浴演出、2Fクローゼット着替え）の
 * 純粋設定・状態遷移・座標単一ソースモジュール。
 *
 * - Three.js / DOM 依存を持たず Node 22 `--experimental-strip-types` から直接検証可能。
 * - すべての座標は自宅 v3 GLB ローカル基準（1F床 Y=0.32m / 2F床 Y=3.42m / 2F浴室床 Y=3.432m）。
 */

export type HomeSeatId = 'home_1f_sofa' | 'home_2f_study_chair';

export interface HomeLocalVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface HomeSeatSpec {
  readonly id: HomeSeatId;
  readonly label: string;
  readonly actionLabel: string;
  readonly floor: '1F' | '2F';
  /** 着座時のプレイヤー向き（rad） */
  readonly facingYaw: number;
  /** Mixamo Sitting (-0.34m 後退) を相殺して座面中央へ腰を下ろすルート座標 */
  readonly seatRootLocal: HomeLocalVec3;
  /** 起立時の家具 OBB 外安全復帰座標 */
  readonly standLocal: HomeLocalVec3;
  /** 徒歩インタラクト判定中心 */
  readonly interactLocal: HomeLocalVec3;
  readonly interactRadius: number;
  /** 着座直後の見やすい3/4カメラアングル */
  readonly cameraPreferredYaw: number;
}

/**
 * HOME-05: player_home_luxury_v3.glb 実頂点プロファイル同期済みのソファ・椅子着座定義。
 * - `Sofa_01`: X[-2.348,-0.652] Z[-0.706,0.006]（背もたれ南 Z=-0.04・前面北 -Z 向き -> yaw = Math.PI）
 * - `GreenChair_01`: X[1.374,1.926] Z[-4.870,-4.330]（背もたれ北 Z=-4.84・前面南 +Z 向き -> yaw = 0）
 */
export const HOME_SEAT_SPECS: readonly HomeSeatSpec[] = [
  {
    id: 'home_1f_sofa',
    label: '1F リビングソファ',
    actionLabel: '🛋️ ソファに座る',
    floor: '1F',
    facingYaw: Math.PI,
    seatRootLocal: { x: -1.5, y: 0.32, z: -0.8 },
    standLocal: { x: -1.5, y: 0.32, z: -1.28 },
    interactLocal: { x: -1.5, y: 0.32, z: -0.58 },
    interactRadius: 2.15,
    cameraPreferredYaw: 0.42,
  },
  {
    id: 'home_2f_study_chair',
    label: '2F 書斎チェア',
    actionLabel: '🪑 椅子に座る',
    floor: '2F',
    facingYaw: 0,
    seatRootLocal: { x: 1.65, y: 3.42, z: -4.21 },
    standLocal: { x: 1.65, y: 3.42, z: -3.72 },
    interactLocal: { x: 1.65, y: 3.42, z: -4.35 },
    interactRadius: 1.65,
    cameraPreferredYaw: Math.PI - 0.38,
  },
];

export function getHomeSeatSpec(id: HomeSeatId): HomeSeatSpec {
  for (let i = 0; i < HOME_SEAT_SPECS.length; i += 1) {
    if (HOME_SEAT_SPECS[i].id === id) {
      return HOME_SEAT_SPECS[i];
    }
  }
  return HOME_SEAT_SPECS[0];
}

// ============================================================================
// FIX-BENCH-HEAD 共有 首・頭ボーン安全角クランプ（公園ベンチ／自宅ソファ・椅子共通）
// ============================================================================
export const SIT_HEAD_MAX_YAW_RAD = (45 * Math.PI) / 180;
export const SIT_HEAD_MAX_PITCH_RAD = (20 * Math.PI) / 180;
export const SIT_HEAD_MAX_ROLL_RAD = (10 * Math.PI) / 180;
export const SIT_HEAD_LOOK_YAW_AMP = (14 * Math.PI) / 180;
export const SIT_HEAD_LOOK_PITCH_AMP = (3.5 * Math.PI) / 180;
export const SIT_HEAD_RAMP_SEC = 0.35;

export interface SitHeadAngles {
  yaw: number;
  pitch: number;
  roll: number;
}

function clampRad(val: number, minVal: number, maxVal: number): number {
  if (!Number.isFinite(val)) return 0;
  return val < minVal ? minVal : val > maxVal ? maxVal : val;
}

/**
 * FIX-BENCH-HEAD: 着座中の首・頭ボーン回転を正面レスト基準からの絶対角で算出し、
 * 左右 ±45°・上下 ±20°・傾き ±10° 以内に厳格クランプする（ゼロアロケーション）。
 */
export function computeClampedSitHeadAngles(
  elapsedSec: number,
  out: SitHeadAngles,
): SitHeadAngles {
  const safeT = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
  const rampT = Math.min(1, Math.max(0, safeT / SIT_HEAD_RAMP_SEC));
  const smoothRamp = rampT * rampT * (3 - 2 * rampT);

  out.yaw = clampRad(
    Math.sin(safeT * 0.42) * SIT_HEAD_LOOK_YAW_AMP * smoothRamp,
    -SIT_HEAD_MAX_YAW_RAD,
    SIT_HEAD_MAX_YAW_RAD,
  );
  out.pitch = clampRad(
    Math.sin(safeT * 0.28 + 0.8) * SIT_HEAD_LOOK_PITCH_AMP * smoothRamp,
    -SIT_HEAD_MAX_PITCH_RAD,
    SIT_HEAD_MAX_PITCH_RAD,
  );
  out.roll = clampRad(0, -SIT_HEAD_MAX_ROLL_RAD, SIT_HEAD_MAX_ROLL_RAD);
  return out;
}

// ============================================================================
// HOME-07B: 2F 浴室シャワー入浴演出＆リフレッシュ状態
// ============================================================================
export const HOME_SHOWER_DURATION_SEC = 4.2;
export const HOME_REFRESH_BUFF_DURATION_SEC = 60.0;
export const HOME_REFRESH_SPEED_MULTIPLIER = 1.12;

export const HOME_SHOWER_SPEC = {
  /** シャワー入浴インタラクト基準（Bath_Stool・シャワー混合栓付近） */
  interactLocal: { x: 6.84, y: 3.432, z: -4.25 },
  interactRadius: 1.45,
  /** 洗面脱衣所側からガラス越しに反応しない X 下限 */
  minLocalX: 5.35,
  /** 既存バスタブお湯はりトグル判定中心（浴槽手前寄り） */
  bathTubInteractLocal: { x: 6.1, y: 3.432, z: -5.45 },
  bathTubInteractRadius: 1.35,
  bathTubMinLocalX: 5.35,
  /** 洗面台水道が浴室内から反応しない X 上限 */
  vanityMaxLocalX: 5.55,
  /** 入浴中のプレイヤー立ち位置（Bath_Stool X[6.65,7.03]・ガラス扉 X=5.45・浴槽 Z[-6.05,-5.11] と非干渉） */
  standPoseLocal: { x: 6.32, y: 3.432, z: -4.18, yaw: Math.PI * 0.48 },
  /** レインシャワーヘッド先端（水滴発生点） */
  rainHeadLocal: { x: 6.84, y: 5.55, z: -4.13 },
  floorYLocal: 3.446,
  cameraPreferredYaw: -Math.PI * 0.38,
} as const;

export type HomeShowerPhase = 'idle' | 'warmup' | 'bathing' | 'finish';

export interface HomeShowerPhaseEvaluation {
  readonly phase: HomeShowerPhase;
  readonly progress01: number;
  readonly intensity01: number;
  readonly completed: boolean;
}

/**
 * HOME-07B: シャワー入浴演出（4.2秒）のフェーズ・進行率・水流強度を算出する純粋関数。
 */
export function evaluateHomeShowerPhase(
  elapsedSec: number,
): HomeShowerPhaseEvaluation {
  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return { phase: 'warmup', progress01: 0, intensity01: 0, completed: false };
  }
  if (elapsedSec >= HOME_SHOWER_DURATION_SEC) {
    return { phase: 'finish', progress01: 1, intensity01: 0, completed: true };
  }
  const progress01 = Math.min(1, Math.max(0, elapsedSec / HOME_SHOWER_DURATION_SEC));
  if (elapsedSec < 0.55) {
    const t = elapsedSec / 0.55;
    const smooth = t * t * (3 - 2 * t);
    return {
      phase: 'warmup',
      progress01,
      intensity01: smooth,
      completed: false,
    };
  }
  if (elapsedSec < 3.45) {
    return {
      phase: 'bathing',
      progress01,
      intensity01: 1,
      completed: false,
    };
  }
  const rem = (HOME_SHOWER_DURATION_SEC - elapsedSec) / (HOME_SHOWER_DURATION_SEC - 3.45);
  const clampedRem = Math.min(1, Math.max(0, rem));
  const smoothOut = clampedRem * clampedRem * (3 - 2 * clampedRem);
  return {
    phase: 'finish',
    progress01,
    intensity01: smoothOut,
    completed: false,
  };
}

// ============================================================================
// HOME-12: 2F クローゼット着替え設置座標・OBB・インタラクト定義
// ============================================================================
export const HOME_CLOSET_SPEC = {
  /** 2F 主寝室南側ベタ壁（Wall2F_S_Int_6..9: X[-0.40, 4.55], 窓なし）沿いに 0mm 接地配置 */
  obbLocal: {
    minX: 0.85,
    maxX: 3.15,
    minY: 3.42,
    maxY: 5.76,
    minZ: 3.38,
    maxZ: 4.04,
  },
  interactLocal: { x: 2.0, y: 3.42, z: 2.75 },
  interactRadius: 2.05,
  rightDoorSlideX: -0.92,
} as const;
