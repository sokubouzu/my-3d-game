/**
 * FIX-ISLAND2b-POLISH (PHASE 6-ISLAND2b-2):
 * 釣り中のプレイヤー手元ポーズ＆3D釣り竿の単一ソース運動学モジュール（純粋TS・依存0）。
 * - Three.js / DOM 非依存のため Node --experimental-strip-types 単体テストで直接検証可能。
 * - `src/player/fishingPose.ts` と `src/world/islandFishingVisuals.ts` が同じ出力値を共有し、
 *   手首位置・リール位置・釣り竿グリップ位置のズレを構造的にゼロにする。
 *
 * 座標系（player.root ローカル空間, Y-up, 正面 +Z, 左 +X, 右 -X）:
 *   player.glb 実測: 左肩 (+0.128, 1.173, -0.053), 右肩 (-0.128, 1.173, -0.053)
 *   上腕 0.2014m + 前腕 0.2102m = 0.4116m（掌中心オフセット ~0.068m）
 */

export type FishingPosePhase =
  | 'aim'
  | 'casting'
  | 'waiting'
  | 'nibble'
  | 'bite'
  | 'fighting'
  | 'caught_reveal'
  | 'escaped'
  | 'line_snapped';

export interface FishingPoseMathInput {
  readonly phase: FishingPosePhase;
  readonly phaseTimerSec: number;
  readonly elapsedSec: number;
  readonly isChargingCast: boolean;
  readonly castPower01: number;
  readonly lineTension01: number;
  readonly isThrashing: boolean;
  readonly reelSpinAngle: number;
  readonly aimYawOffset: number;
}

export interface FishingPoseKinematics {
  /** 3D釣り竿グリップ根元（player.root ローカル m） */
  rodGripX: number;
  rodGripY: number;
  rodGripZ: number;
  /** 釣り竿 Euler (YXZ): pitch X（負=前上へ持ち上げ）, yaw offset Y, roll Z */
  rodPitchRad: number;
  rodYawOffsetRad: number;
  rodRollRad: number;
  /** 竿6セグメントのベースしなり量（rad / seg 相当） */
  rodBendFactor: number;

  /** 右手掌ターゲット（player.root ローカル m） */
  rightHandX: number;
  rightHandY: number;
  rightHandZ: number;

  /** 左手掌ターゲット（player.root ローカル m） */
  leftHandX: number;
  leftHandY: number;
  leftHandZ: number;
  /** 左手 IK を有効にするか（false の場合は Idle の自然な左腕をそのまま維持） */
  useLeftHandIk: boolean;

  /** 上体・頭部の軽微な連動回転（rad） */
  torsoPitchRad: number;
  torsoYawRad: number;
  torsoRollRad: number;
  headPitchRad: number;
  headYawRad: number;
}

/** ゼロアロケーション生成ヘルパー */
export function createFishingPoseKinematics(): FishingPoseKinematics {
  return {
    rodGripX: -0.14,
    rodGripY: 1.03,
    rodGripZ: 0.28,
    rodPitchRad: -0.44,
    rodYawOffsetRad: 0,
    rodRollRad: 0,
    rodBendFactor: 0.015,
    rightHandX: -0.14,
    rightHandY: 1.03,
    rightHandZ: 0.28,
    leftHandX: -0.02,
    leftHandY: 1.01,
    leftHandZ: 0.26,
    useLeftHandIk: true,
    torsoPitchRad: 0.03,
    torsoYawRad: 0,
    torsoRollRad: 0,
    headPitchRad: 0,
    headYawRad: 0,
  };
}

const RIGHT_SHOULDER_APPROX = { x: -0.128, y: 1.173, z: -0.053 };
const LEFT_SHOULDER_APPROX = { x: 0.128, y: 1.173, z: -0.053 };
const SAFE_MAX_PALM_REACH_M = 0.44;
const SAFE_MIN_PALM_REACH_M = 0.14;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampFinite(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * 肩ソケット（概算基準）からの距離を安全リーチ内へクランプし、
 * NaN や無理な肘伸び切りを防ぐ。
 */
function clampHandReach(
  sx: number,
  sy: number,
  sz: number,
  hx: number,
  hy: number,
  hz: number,
): [number, number, number] {
  const dx = hx - sx;
  const dy = hy - sy;
  const dz = hz - sz;
  const dist = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(dist) || dist < 1e-5) {
    return [sx, sy - 0.18, sz + 0.22];
  }
  if (dist > SAFE_MAX_PALM_REACH_M) {
    const s = SAFE_MAX_PALM_REACH_M / dist;
    return [sx + dx * s, sy + dy * s, sz + dz * s];
  }
  if (dist < SAFE_MIN_PALM_REACH_M) {
    const s = SAFE_MIN_PALM_REACH_M / dist;
    return [sx + dx * s, sy + dy * s, sz + dz * s];
  }
  return [hx, hy, hz];
}

/**
 * 釣りフェーズ・入力状態から、竿グリップ位置・竿姿勢・左右手ターゲット・上体回転を算出する。
 */
export function computeFishingPoseKinematics(
  input: FishingPoseMathInput,
  out: FishingPoseKinematics,
): FishingPoseKinematics {
  const phase = input.phase;
  const phaseT = Math.max(0, clampFinite(input.phaseTimerSec, 0));
  const elapsed = clampFinite(input.elapsedSec, 0);
  const power = clamp(clampFinite(input.castPower01, 0), 0, 1);
  const tension = clamp(clampFinite(input.lineTension01, 0), 0, 1);
  const reelAngle = clampFinite(input.reelSpinAngle, 0);
  const aimYaw = clamp(clampFinite(input.aimYawOffset, 0), -1.0, 1.0);

  // 基準の立ち構え姿勢（右手=リールシート付近, 左手=フォアグリップ/リールハンドル付近）
  let gripX = -0.14;
  let gripY = 1.03;
  let gripZ = 0.27;
  let rodPitch = -0.44;
  let rodYaw = aimYaw * 0.28;
  let rodRoll = 0;
  let bend = 0.018;

  let rightX = gripX;
  let rightY = gripY;
  let rightZ = gripZ;

  let leftX = -0.02;
  let leftY = 1.01;
  let leftZ = 0.25;
  let useLeftIk = true;

  let torsoPitch = 0.03;
  let torsoYaw = aimYaw * 0.2;
  let torsoRoll = 0;
  let headPitch = 0.04;
  let headYaw = aimYaw * 0.28;

  const breathe = Math.sin(elapsed * 1.9);

  if (phase === 'aim') {
    if (input.isChargingCast && power > 0.001) {
      // パワーチャージ：竿を右肩上・後方へグッと振りかぶる
      const p = smoothstep01(power);
      gripX = lerp(-0.14, -0.20, p);
      gripY = lerp(1.03, 1.15, p);
      gripZ = lerp(0.27, 0.16, p);
      rodPitch = lerp(-0.44, -1.16, p);
      rodYaw = aimYaw * 0.25 - 0.14 * p;
      rodRoll = -0.06 * p;
      bend = 0.025 + 0.03 * p;

      rightX = gripX;
      rightY = gripY;
      rightZ = gripZ;
      leftX = lerp(-0.02, -0.04, p);
      leftY = lerp(1.01, 1.04, p);
      leftZ = lerp(0.25, 0.20, p);

      torsoPitch = lerp(0.03, -0.10, p);
      torsoYaw = aimYaw * 0.18 - 0.18 * p;
      headPitch = -0.04 * p;
      headYaw = aimYaw * 0.25 + 0.10 * p;
    } else {
      gripY += breathe * 0.012;
      rodPitch += breathe * 0.022;
      rightY = gripY;
      leftY += breathe * 0.01;
      bend = 0.018 + Math.max(0, breathe) * 0.006;
    }
  } else if (phase === 'casting') {
    // キャスト：後方振りかぶり → 素早く前へ振り抜く → 構えへ戻す
    if (phaseT < 0.22) {
      const w = smoothstep01(phaseT / 0.22);
      gripX = lerp(-0.19, -0.11, w);
      gripY = lerp(1.14, 1.07, w);
      gripZ = lerp(0.17, 0.31, w);
      rodPitch = lerp(-1.12, -0.18, w);
      rodYaw = aimYaw * 0.25;
      bend = 0.04 + Math.sin(w * Math.PI) * 0.08;
      torsoPitch = lerp(-0.08, 0.11, w);
      torsoYaw = lerp(-0.14, 0.06, w);
      headPitch = 0.02;
    } else {
      const s = smoothstep01((phaseT - 0.22) / 0.33);
      gripX = lerp(-0.11, -0.14, s);
      gripY = lerp(1.07, 1.03, s);
      gripZ = lerp(0.31, 0.27, s);
      rodPitch = lerp(-0.18, -0.44, s);
      rodYaw = aimYaw * 0.25;
      bend = lerp(0.06, 0.02, s);
      torsoPitch = lerp(0.11, 0.03, s);
      torsoYaw = lerp(0.06, aimYaw * 0.18, s);
    }
    rightX = gripX;
    rightY = gripY;
    rightZ = gripZ;
    leftX = gripX + 0.10;
    leftY = gripY - 0.04;
    leftZ = gripZ - 0.03;
  } else if (phase === 'waiting') {
    gripY += breathe * 0.014;
    rodPitch += breathe * 0.026;
    rightY = gripY;
    leftY += breathe * 0.012;
    bend = 0.02 + Math.abs(Math.sin(elapsed * 2.1)) * 0.009;
    headPitch = 0.06 + breathe * 0.01;
  } else if (phase === 'nibble') {
    const twitch = Math.max(0, Math.sin(elapsed * 14.0));
    gripY += breathe * 0.01 - twitch * 0.015;
    rodPitch += twitch * 0.065;
    rightY = gripY;
    leftY = gripY - 0.02;
    bend = 0.045 + twitch * 0.045;
    torsoPitch = 0.06;
    headPitch = 0.08;
  } else if (phase === 'bite') {
    // 本アタリ：グッと海側へ引き込まれる強いショック
    const tug = Math.sin(elapsed * 24.0);
    gripX = -0.13;
    gripY = 1.01 - Math.abs(tug) * 0.02;
    gripZ = 0.30;
    rodPitch = -0.24 + tug * 0.06;
    bend = 0.155 + Math.abs(tug) * 0.04;
    rightX = gripX;
    rightY = gripY;
    rightZ = gripZ;
    leftX = -0.02;
    leftY = 0.99;
    leftZ = 0.27;
    torsoPitch = 0.08;
    headPitch = 0.09;
  } else if (phase === 'fighting') {
    // ファイト：テンションに応じて腰を引き、竿を立てて大きくしならせ、左手でリールを回す
    const thrashJolt = input.isThrashing ? Math.sin(elapsed * 34.0) : 0;
    gripX = -0.12 + thrashJolt * 0.01;
    gripY = 1.06 + tension * 0.06 + thrashJolt * 0.015;
    gripZ = 0.26 - tension * 0.02;
    rodPitch = -0.64 - tension * 0.30 + thrashJolt * 0.055;
    rodYaw = aimYaw * 0.18 + Math.sin(elapsed * 3.1) * 0.07;
    rodRoll = -0.04;
    bend = 0.12 + tension * 0.28 + thrashJolt * 0.05;

    rightX = gripX;
    rightY = gripY;
    rightZ = gripZ;

    // 左手はスピニングリールのクランク位置を周回（暴れ中はハンドルに添えて耐える）
    const orbitR = input.isThrashing ? 0.012 : 0.04;
    leftX = -0.03 + Math.cos(reelAngle) * 0.014;
    leftY = gripY - 0.04 + Math.sin(reelAngle) * orbitR;
    leftZ = gripZ + 0.01 + Math.cos(reelAngle) * orbitR;

    torsoPitch = -0.09 - tension * 0.12;
    torsoYaw = Math.sin(elapsed * 2.6) * 0.06;
    torsoRoll = 0.04;
    headPitch = 0.04 + tension * 0.05;
  } else if (phase === 'caught_reveal') {
    // 釣果お披露目：竿を右脇へ立てて誇らしく構え、左手は自然な Idle 立ち姿勢
    gripX = -0.22;
    gripY = 0.99 + breathe * 0.01;
    gripZ = 0.18;
    rodPitch = -1.12;
    rodYaw = -0.34;
    rodRoll = -0.16;
    bend = 0.018;

    rightX = gripX;
    rightY = gripY;
    rightZ = gripZ;

    leftX = 0.16;
    leftY = 0.92;
    leftZ = 0.18;
    useLeftIk = false;

    torsoPitch = -0.02;
    torsoYaw = -0.12;
    headPitch = -0.04;
    headYaw = 0.14;
  } else {
    // escaped / line_snapped：肩を落とした残念ポーズ
    gripX = -0.15;
    gripY = 0.98;
    gripZ = 0.25;
    rodPitch = -0.22;
    bend = 0.012;
    rightX = gripX;
    rightY = gripY;
    rightZ = gripZ;
    leftX = -0.03;
    leftY = 0.96;
    leftZ = 0.22;
    torsoPitch = 0.08;
    headPitch = 0.14;
  }

  // 右手・左手とも肩からの安全リーチ内へクランプし、竿グリップも右手へ完全追従させる
  const clampedRight = clampHandReach(
    RIGHT_SHOULDER_APPROX.x,
    RIGHT_SHOULDER_APPROX.y,
    RIGHT_SHOULDER_APPROX.z,
    rightX,
    rightY,
    rightZ,
  );
  rightX = clampedRight[0];
  rightY = clampedRight[1];
  rightZ = clampedRight[2];

  // 竿グリップを常に右手掌へ厳密一致
  gripX = rightX;
  gripY = rightY;
  gripZ = rightZ;

  const clampedLeft = clampHandReach(
    LEFT_SHOULDER_APPROX.x,
    LEFT_SHOULDER_APPROX.y,
    LEFT_SHOULDER_APPROX.z,
    leftX,
    leftY,
    leftZ,
  );
  leftX = clampedLeft[0];
  leftY = clampedLeft[1];
  leftZ = clampedLeft[2];

  out.rodGripX = gripX;
  out.rodGripY = gripY;
  out.rodGripZ = gripZ;
  out.rodPitchRad = rodPitch;
  out.rodYawOffsetRad = rodYaw;
  out.rodRollRad = rodRoll;
  out.rodBendFactor = Math.max(0.005, bend);
  out.rightHandX = rightX;
  out.rightHandY = rightY;
  out.rightHandZ = rightZ;
  out.leftHandX = leftX;
  out.leftHandY = leftY;
  out.leftHandZ = leftZ;
  out.useLeftHandIk = useLeftIk;
  out.torsoPitchRad = torsoPitch;
  out.torsoYawRad = torsoYaw;
  out.torsoRollRad = torsoRoll;
  out.headPitchRad = headPitch;
  out.headYawRad = headYaw;
  return out;
}
