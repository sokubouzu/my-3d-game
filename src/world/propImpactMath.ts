export type PropImpactTier = 'light' | 'medium' | 'heavy';

export type PropImpactKind = 'pole_fall' | 'rail_fold';

export type PropImpactCategory =
  | 'pole'
  | 'sign'
  | 'guardrail'
  | 'bollard'
  | 'lamp'
  | 'postbox'
  | 'lantern'
  | 'bin'
  | 'traffic_pole';

export type PropImpactState = 'upright' | 'falling' | 'fallen' | 'restoring';

export const PROP_RESTORE_DELAY_SEC = 45.0;
export const PROP_RESTORE_DURATION_SEC = 1.1;

export interface PropTierSpec {
  readonly minSpeedMs: number;
  readonly minNormalSpeedMs: number;
  readonly speedRetention: number;
  readonly damageScale: number;
  readonly allowBicycle: boolean;
  readonly defaultMaxTiltRad: number;
  readonly maxSlideMeters: number;
  readonly baseFallDurationSec: number;
  readonly maxTwistRad: number;
}

export const PROP_TIER_CONFIG: Record<PropImpactTier, PropTierSpec> = {
  light: {
    minSpeedMs: 3.2,
    minNormalSpeedMs: 2.2,
    speedRetention: 0.92,
    damageScale: 0.12,
    allowBicycle: true,
    defaultMaxTiltRad: 1.46,
    maxSlideMeters: 0.55,
    baseFallDurationSec: 0.62,
    maxTwistRad: 0.34,
  },
  medium: {
    minSpeedMs: 5.0,
    minNormalSpeedMs: 3.4,
    speedRetention: 0.80,
    damageScale: 0.35,
    allowBicycle: false,
    defaultMaxTiltRad: 1.42,
    maxSlideMeters: 0.28,
    baseFallDurationSec: 0.76,
    maxTwistRad: 0.16,
  },
  heavy: {
    minSpeedMs: 6.5,
    minNormalSpeedMs: 4.5,
    speedRetention: 0.72,
    damageScale: 0.52,
    allowBicycle: false,
    defaultMaxTiltRad: 1.36,
    maxSlideMeters: 0.12,
    baseFallDurationSec: 0.88,
    maxTwistRad: 0.0,
  },
};

export interface PropImpactThresholdResult {
  triggered: boolean;
  intensity01: number;
  speedRetention: number;
  damageScale: number;
  fallDurationSec: number;
}

/**
 * 車両衝突速度と街具ティアから、倒壊トリガー可否・強度・車両減速維持率・ダメージ係数・倒壊所要時間を算出する（ゼロアロケーション）。
 */
export function evaluatePropImpactThreshold(
  tier: PropImpactTier,
  isBicycle: boolean,
  speedMs: number,
  normalSpeedMs: number,
  out: PropImpactThresholdResult,
): boolean {
  const cfg = PROP_TIER_CONFIG[tier];
  const absSpeed = Math.abs(speedMs);
  const absNormal = Math.abs(normalSpeedMs);

  if (
    (isBicycle && !cfg.allowBicycle) ||
    absSpeed < cfg.minSpeedMs ||
    absNormal < cfg.minNormalSpeedMs
  ) {
    out.triggered = false;
    out.intensity01 = 0;
    out.speedRetention = 1;
    out.damageScale = 1;
    out.fallDurationSec = cfg.baseFallDurationSec;
    return false;
  }

  const speedSpan = Math.max(4.0, 26.0 - cfg.minSpeedMs);
  const intensity01 = Math.max(
    0.15,
    Math.min(1.0, (absSpeed - cfg.minSpeedMs) / speedSpan),
  );

  // 高速衝突ほどやや速く倒れ、速度維持率もわずかに滑らかに振る舞う
  const fallDurationSec = Math.max(
    0.42,
    cfg.baseFallDurationSec * (1.08 - 0.28 * intensity01),
  );

  out.triggered = true;
  out.intensity01 = intensity01;
  out.speedRetention = cfg.speedRetention;
  out.damageScale = cfg.damageScale;
  out.fallDurationSec = fallDurationSec;
  return true;
}

export interface PropFallAxisResult {
  fallDirX: number;
  fallDirZ: number;
  axisX: number;
  axisZ: number;
}

/**
 * 衝突進行方向および街具種別から、倒壊方向ベクトル (fallDirX, fallDirZ) と
 * 右手系で +Y 軸を倒壊方向へ倒す水平回転軸 (axisX, 0, axisZ) を算出する。
 * - pole_fall: 車両速度方向を主成分 (0.82)、衝突点→ピボット方向を副成分 (0.18) として自然な斜め傾倒にも対応。
 * - rail_fold: レール線分の地面接線に沿った蝶番回転（衝突進入側に応じて左右どちらへも正確に倒れる）。
 */
export function computePropFallAxisAndDir(
  kind: PropImpactKind,
  velX: number,
  velZ: number,
  pivotX: number,
  pivotZ: number,
  contactX: number,
  contactZ: number,
  railDirX: number,
  railDirZ: number,
  out: PropFallAxisResult,
): void {
  const velLen = Math.hypot(velX, velZ);
  const vx = velLen > 1e-4 ? velX / velLen : 0;
  const vz = velLen > 1e-4 ? velZ / velLen : 1;

  const pushX = pivotX - contactX;
  const pushZ = pivotZ - contactZ;
  const pushLen = Math.hypot(pushX, pushZ);
  const px = pushLen > 1e-4 ? pushX / pushLen : vx;
  const pz = pushLen > 1e-4 ? pushZ / pushLen : vz;

  let fx: number;
  let fz: number;

  if (kind === 'rail_fold') {
    const rLen = Math.hypot(railDirX, railDirZ);
    const lx = rLen > 1e-4 ? railDirX / rLen : 0;
    const lz = rLen > 1e-4 ? railDirZ / rLen : 1;
    // レール接線 L=(lx, lz) に対する水平法線 N=(-lz, lx)
    const nx = -lz;
    const nz = lx;
    const velDot = velLen > 1e-4 ? vx * nx + vz * nz : 0;
    const pushDot = pushLen > 1e-4 ? px * nx + pz * nz : 0;
    let sign = 1;
    if (Math.abs(velDot) >= 0.08) {
      sign = velDot >= 0 ? 1 : -1;
    } else if (Math.abs(pushDot) >= 1e-4) {
      sign = pushDot >= 0 ? 1 : -1;
    }
    fx = nx * sign;
    fz = nz * sign;
  } else {
    const bx = velLen > 1e-4 ? vx * 0.82 + px * 0.18 : px;
    const bz = velLen > 1e-4 ? vz * 0.82 + pz * 0.18 : pz;
    const bLen = Math.hypot(bx, bz);
    if (bLen > 1e-4) {
      fx = bx / bLen;
      fz = bz / bLen;
    } else {
      fx = vx;
      fz = vz;
    }
  }

  // 右手系: k x (0, 1, 0) = (-axisZ, 0, axisX) = (fx, 0, fz) => axisX = fz, axisZ = -fx
  out.fallDirX = fx;
  out.fallDirZ = fz;
  out.axisX = fz;
  out.axisZ = -fx;
}

/**
 * 倒壊進捗 u∈[0..1] に対する傾斜進行係数（重力加速 → 接地バウンド減衰で 1.0 収束）。
 */
export function evaluateFallProgress(u01: number): number {
  const u = Math.max(0, Math.min(1, u01));
  if (u < 0.78) {
    return Math.pow(u / 0.78, 2.15);
  }
  const b = (u - 0.78) / 0.22;
  return 1.0 - 0.11 * Math.sin(b * Math.PI) * (1.0 - 0.45 * b);
}

/**
 * 復元進捗 u∈[0..1] に対する傾斜進行係数（1.0=倒壊姿勢 → 0.0=直立姿勢 へ滑らかに復帰）。
 */
export function evaluateRestoreProgress(u01: number): number {
  const u = Math.max(0, Math.min(1, u01));
  const ease =
    u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) * 0.5;
  return 1 - ease;
}

/**
 * 2D 点 (px, pz) から線分 (ax, az)-(bx, bz) までの最短距離の二乗を返す（ゼロアロケーション）。
 */
export function distancePointToSegmentSq2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq <= 1e-8) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const apx = px - ax;
  const apz = pz - az;
  const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / abLenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

export interface PropClearanceVehicleLike {
  readonly x: number;
  readonly z: number;
  readonly halfW: number;
  readonly halfD: number;
}

/**
 * 自動復元前にプレイヤーおよび全車両（運転可能車両・AI交通車・パトカー）が
 * 街具の近傍にいないことを安全に判定する（ゼロアロケーション）。
 */
export function isPropAreaClear(
  kind: PropImpactKind,
  pivotX: number,
  pivotZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  safeRadius: number,
  playerX: number,
  playerZ: number,
  vehicles: readonly PropClearanceVehicleLike[],
): boolean {
  const safeSq = safeRadius * safeRadius;
  if (kind === 'rail_fold') {
    if (distancePointToSegmentSq2D(playerX, playerZ, x0, z0, x1, z1) < safeSq) {
      return false;
    }
    for (let i = 0; i < vehicles.length; i += 1) {
      const v = vehicles[i];
      const req = safeRadius + Math.hypot(v.halfW, v.halfD);
      if (distancePointToSegmentSq2D(v.x, v.z, x0, z0, x1, z1) < req * req) {
        return false;
      }
    }
    return true;
  }

  const pdx = playerX - pivotX;
  const pdz = playerZ - pivotZ;
  if (pdx * pdx + pdz * pdz < safeSq) {
    return false;
  }
  for (let i = 0; i < vehicles.length; i += 1) {
    const v = vehicles[i];
    const req = safeRadius + Math.hypot(v.halfW, v.halfD);
    const dx = v.x - pivotX;
    const dz = v.z - pivotZ;
    if (dx * dx + dz * dz < req * req) {
      return false;
    }
  }
  return true;
}
