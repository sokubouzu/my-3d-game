import * as THREE from 'three';
import { createNormalizedBoneLookup } from './playerModel';

interface BoneRestEntry {
  readonly bone: THREE.Object3D;
  readonly restQuat: THREE.Quaternion;
}

interface FingerChainBones {
  readonly thumb1: THREE.Object3D | null;
  readonly thumb2: THREE.Object3D | null;
  readonly thumb3: THREE.Object3D | null;
  readonly index1: THREE.Object3D | null;
  readonly index2: THREE.Object3D | null;
  readonly index3: THREE.Object3D | null;
  readonly middle1: THREE.Object3D | null;
  readonly middle2: THREE.Object3D | null;
  readonly middle3: THREE.Object3D | null;
  readonly ring1: THREE.Object3D | null;
  readonly ring2: THREE.Object3D | null;
  readonly ring3: THREE.Object3D | null;
  readonly pinky1: THREE.Object3D | null;
  readonly pinky2: THREE.Object3D | null;
  readonly pinky3: THREE.Object3D | null;
}

export interface VrCombatPoseInput {
  readonly dt: number;
  /** ワールド空間での照準標的座標（ロックオン対象の中心またはカメラ前方照準点） */
  readonly aimTargetX: number;
  readonly aimTargetY: number;
  readonly aimTargetZ: number;
  /** ロックオン捕捉中・射撃ホールド中・特殊攻撃中など本格構え中か */
  readonly isAiming: boolean;
  /** パルス射撃ホールド中か */
  readonly isFiring: boolean;
  /** 射撃ごとの腕リコイル強度 (0..1) */
  readonly recoil01: number;
  /** 回避ステップブースト中か */
  readonly isDodging: boolean;
  /** 回避ステップのワールド水平方向 */
  readonly dodgeDirX: number;
  readonly dodgeDirZ: number;
  /** 特殊攻撃 ZERO NOVA 発動演出ウェイト (0..1) */
  readonly novaCast01: number;
}

const PALM_CENTER_LOCAL_Y = 0.068;
const PALM_CENTER_LOCAL_Z = 0.022;

function clamp(v: number, min: number, max: number): number {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

/**
 * FIX-ZF2-COMBAT-AND-AVATAR:
 * VR戦闘中のプレイヤー（player.glb）専用 タクティカル射撃エイム構え・リコイル・回避ブースト IK ポーズ制御。
 * - `AnimationMixer.update(dt)` 直後に呼び出し、下半身歩行/疾走アニメを維持しつつ
 *   背骨・首・頭・両腕・指のみを上書きする（街復帰時は `reset()` で 100% 復元）。
 * - `createNormalizedBoneLookup`（PHASE 5-FIX5a）準拠、毎フレーム GC 確保完全ゼロ。
 */
export class VrCombatPoseController {
  private readonly spine: THREE.Object3D | null;
  private readonly spine1: THREE.Object3D | null;
  private readonly spine2: THREE.Object3D | null;
  private readonly neck: THREE.Object3D | null;
  private readonly head: THREE.Object3D | null;
  private readonly leftShoulder: THREE.Object3D | null;
  private readonly leftArm: THREE.Object3D | null;
  private readonly leftForeArm: THREE.Object3D | null;
  private readonly leftHand: THREE.Object3D | null;
  private readonly rightShoulder: THREE.Object3D | null;
  private readonly rightArm: THREE.Object3D | null;
  private readonly rightForeArm: THREE.Object3D | null;
  private readonly rightHand: THREE.Object3D | null;
  private readonly leftFingers: FingerChainBones;
  private readonly rightFingers: FingerChainBones;

  private readonly restEntries: BoneRestEntry[] = [];
  private readonly restQuatMap = new Map<THREE.Object3D, THREE.Quaternion>();

  private readonly leftUpperArmLen: number;
  private readonly leftForeArmLen: number;
  private readonly rightUpperArmLen: number;
  private readonly rightForeArmLen: number;

  // スムーズ補間用内部ステート（毎フレーム GC ゼロ）
  private smoothedAimBlend = 0.65;
  private smoothedRelYaw = 0;
  private smoothedAimPitch = 0;
  private smoothedDodge01 = 0;
  private smoothedDodgeLocalX = 0;
  private smoothedDodgeLocalZ = 1;

  // ゼロアロケーション用スクラッチ群
  private readonly mRootInv = new THREE.Matrix4();
  private readonly qRootInv = new THREE.Quaternion();
  private readonly qParentWorld = new THREE.Quaternion();
  private readonly qParentLocal = new THREE.Quaternion();
  private readonly qShoulderLocal = new THREE.Quaternion();
  private readonly vParentPosLocal = new THREE.Vector3();
  private readonly vShoulderPosLocal = new THREE.Vector3();
  private readonly vArmPosLocal = new THREE.Vector3();
  private readonly vAimLocal = new THREE.Vector3();
  private readonly vAimDirLocal = new THREE.Vector3();
  private readonly vDodgeLocal = new THREE.Vector3();
  private readonly vHandTarget = new THREE.Vector3();
  private readonly vWristTarget = new THREE.Vector3();
  private readonly vPalmOffset = new THREE.Vector3();
  private readonly qHandTarget = new THREE.Quaternion();

  private readonly vToTarget = new THREE.Vector3();
  private readonly vDir = new THREE.Vector3();
  private readonly vBendAxis = new THREE.Vector3();
  private readonly vHingeAxis = new THREE.Vector3();
  private readonly vMidPos = new THREE.Vector3();
  private readonly vEndPos = new THREE.Vector3();
  private readonly vXAxis = new THREE.Vector3();
  private readonly vYAxis = new THREE.Vector3();
  private readonly vZAxis = new THREE.Vector3();
  private readonly vPole = new THREE.Vector3();
  private readonly vScale = new THREE.Vector3();
  private readonly mBasis = new THREE.Matrix4();

  private readonly qParentInv = new THREE.Quaternion();
  private readonly qTargetWorld = new THREE.Quaternion();
  private readonly qDelta = new THREE.Quaternion();
  private readonly qAnimArm = new THREE.Quaternion();
  private readonly qAnimFore = new THREE.Quaternion();
  private readonly qAnimHand = new THREE.Quaternion();
  private readonly eScratch = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(model: THREE.Object3D) {
    const bones = createNormalizedBoneLookup(model);

    this.leftArm = bones.find('LeftArm');
    this.leftForeArm = bones.find('LeftForeArm');
    this.rightArm = bones.find('RightArm');
    this.rightForeArm = bones.find('RightForeArm');

    this.spine = bones.find('Spine');
    this.spine1 = bones.find('Spine1');
    this.spine2 = bones.find('Spine2');
    this.neck = bones.find('Neck');
    this.head = bones.find('Head');
    this.leftShoulder = bones.find('LeftShoulder');
    this.leftHand = bones.find('LeftHand');
    this.rightShoulder = bones.find('RightShoulder');
    this.rightHand = bones.find('RightHand');

    const getFingers = (side: 'Left' | 'Right'): FingerChainBones => ({
      thumb1: bones.find(`${side}HandThumb1`),
      thumb2: bones.find(`${side}HandThumb2`),
      thumb3: bones.find(`${side}HandThumb3`),
      index1: bones.find(`${side}HandIndex1`),
      index2: bones.find(`${side}HandIndex2`),
      index3: bones.find(`${side}HandIndex3`),
      middle1: bones.find(`${side}HandMiddle1`),
      middle2: bones.find(`${side}HandMiddle2`),
      middle3: bones.find(`${side}HandMiddle3`),
      ring1: bones.find(`${side}HandRing1`),
      ring2: bones.find(`${side}HandRing2`),
      ring3: bones.find(`${side}HandRing3`),
      pinky1: bones.find(`${side}HandPinky1`),
      pinky2: bones.find(`${side}HandPinky2`),
      pinky3: bones.find(`${side}HandPinky3`),
    });
    this.leftFingers = getFingers('Left');
    this.rightFingers = getFingers('Right');

    const collectFingers = (f: FingerChainBones): Array<THREE.Object3D | null> => [
      f.thumb1, f.thumb2, f.thumb3,
      f.index1, f.index2, f.index3,
      f.middle1, f.middle2, f.middle3,
      f.ring1, f.ring2, f.ring3,
      f.pinky1, f.pinky2, f.pinky3,
    ];

    const controlled: Array<THREE.Object3D | null> = [
      this.spine,
      this.spine1,
      this.spine2,
      this.neck,
      this.head,
      this.leftShoulder,
      this.leftArm,
      this.leftForeArm,
      this.leftHand,
      this.rightShoulder,
      this.rightArm,
      this.rightForeArm,
      this.rightHand,
      ...collectFingers(this.leftFingers),
      ...collectFingers(this.rightFingers),
    ];
    for (let i = 0; i < controlled.length; i += 1) {
      const bone = controlled[i];
      if (!bone) continue;
      const restQuat = bone.quaternion.clone();
      this.restEntries.push({ bone, restQuat });
      this.restQuatMap.set(bone, restQuat);
    }

    this.leftUpperArmLen = this.leftForeArm
      ? Math.max(0.14, this.leftForeArm.position.length())
      : 0.2014;
    this.leftForeArmLen = this.leftHand
      ? Math.max(0.14, this.leftHand.position.length())
      : 0.2102;
    this.rightUpperArmLen = this.rightForeArm
      ? Math.max(0.14, this.rightForeArm.position.length())
      : 0.2014;
    this.rightForeArmLen = this.rightHand
      ? Math.max(0.14, this.rightHand.position.length())
      : 0.2102;
  }

  public hasCoreArms(): boolean {
    return Boolean(
      this.leftArm && this.leftForeArm && this.rightArm && this.rightForeArm,
    );
  }

  /** VR 退室・街復帰時に全制御対象ボーンを完全復元する */
  public reset(): void {
    this.smoothedAimBlend = 0.65;
    this.smoothedRelYaw = 0;
    this.smoothedAimPitch = 0;
    this.smoothedDodge01 = 0;
    this.smoothedDodgeLocalX = 0;
    this.smoothedDodgeLocalZ = 1;
    for (let i = 0; i < this.restEntries.length; i += 1) {
      const entry = this.restEntries[i];
      entry.bone.quaternion.copy(entry.restQuat);
    }
  }

  /**
   * `AnimationMixer.update(dt)` 直後に呼び出し、VR戦闘構えポーズ・腕リコイル・回避前傾ブーストを適用する。
   */
  public apply(playerRoot: THREE.Object3D, input: VrCombatPoseInput): void {
    if (!this.hasCoreArms()) return;

    const safeDt = clamp(Number.isFinite(input.dt) ? input.dt : 0.016, 0, 0.05);
    const blendRate = 1 - Math.exp(-14.0 * safeDt);
    const yawRate = 1 - Math.exp(-16.0 * safeDt);

    // VR 戦闘中は待機時でも軽いレディ構え (0.68) を維持し、射撃・ロックオン・特殊攻撃時は 1.0 へ即時補間
    const targetAimBlend =
      input.isFiring || input.isAiming || input.novaCast01 > 0.02 ? 1.0 : 0.68;
    this.smoothedAimBlend += (targetAimBlend - this.smoothedAimBlend) * blendRate;

    const targetDodge01 = input.isDodging ? 1.0 : 0.0;
    this.smoothedDodge01 += (targetDodge01 - this.smoothedDodge01) * blendRate;

    // 1. プレイヤーローカル空間での照準標的座標・相対ヨー・仰角ピッチを算出
    playerRoot.updateMatrixWorld(true);
    this.mRootInv.copy(playerRoot.matrixWorld).invert();
    playerRoot.getWorldQuaternion(this.qRootInv).invert();

    this.vAimLocal
      .set(input.aimTargetX, input.aimTargetY, input.aimTargetZ)
      .applyMatrix4(this.mRootInv);

    // 肩高さ (~1.26m) 基準の照準方向ベクトル
    this.vAimDirLocal.set(
      this.vAimLocal.x,
      this.vAimLocal.y - 1.26,
      this.vAimLocal.z,
    );
    if (this.vAimDirLocal.lengthSq() < 1e-4) {
      this.vAimDirLocal.set(0, 0, 1);
    } else {
      this.vAimDirLocal.normalize();
    }

    const horizDist = Math.max(
      0.08,
      Math.hypot(this.vAimDirLocal.x, this.vAimDirLocal.z),
    );
    const rawRelYaw = Math.atan2(this.vAimDirLocal.x, this.vAimDirLocal.z);
    const rawAimPitch = Math.atan2(this.vAimDirLocal.y, horizDist);

    const clampedRelYaw = clamp(rawRelYaw, -0.82, 0.82);
    const clampedAimPitch = clamp(rawAimPitch, -0.48, 0.56);
    this.smoothedRelYaw += (clampedRelYaw - this.smoothedRelYaw) * yawRate;
    this.smoothedAimPitch += (clampedAimPitch - this.smoothedAimPitch) * yawRate;

    // 回避方向をプレイヤーローカルへ変換
    if (input.isDodging) {
      this.vDodgeLocal
        .set(input.dodgeDirX, 0, input.dodgeDirZ)
        .applyQuaternion(this.qRootInv);
      const dLen = Math.hypot(this.vDodgeLocal.x, this.vDodgeLocal.z);
      if (dLen > 1e-4) {
        this.smoothedDodgeLocalX +=
          (this.vDodgeLocal.x / dLen - this.smoothedDodgeLocalX) * blendRate;
        this.smoothedDodgeLocalZ +=
          (this.vDodgeLocal.z / dLen - this.smoothedDodgeLocalZ) * blendRate;
      }
    }

    const recoil = clamp(input.recoil01, 0, 1);
    const nova = clamp(input.novaCast01, 0, 1);
    const dodge = this.smoothedDodge01;
    const aim = this.smoothedAimBlend;

    // 2. 背骨・首・頭へタクティカル構え回旋＋射撃反動＋回避ブースト前傾を適用
    //    射撃構え時はわずかに右肩を引く半身スタンス (+0.12 rad) でプロっぽく構える
    const torsoYaw =
      (this.smoothedRelYaw * 0.72 + (input.isFiring ? 0.14 : 0.08)) *
      aim *
      (1 - dodge * 0.65);
    const torsoPitch =
      (0.07 - this.smoothedAimPitch * 0.25 - recoil * 0.045 - nova * 0.18) *
        aim +
      dodge * (0.28 + Math.max(0, this.smoothedDodgeLocalZ) * 0.14);
    const torsoRoll = -dodge * this.smoothedDodgeLocalX * 0.28;

    this.applyAdditiveEuler(
      this.spine,
      torsoPitch * 0.34,
      torsoYaw * 0.32,
      torsoRoll * 0.36,
    );
    this.applyAdditiveEuler(
      this.spine1,
      torsoPitch * 0.34,
      torsoYaw * 0.34,
      torsoRoll * 0.34,
    );
    this.applyAdditiveEuler(
      this.spine2,
      torsoPitch * 0.32,
      torsoYaw * 0.34,
      torsoRoll * 0.30,
    );

    const headYaw = this.smoothedRelYaw * 0.32 * aim;
    const headPitch = (-this.smoothedAimPitch * 0.65 - dodge * 0.14) * aim;
    this.applyAdditiveEuler(this.neck, headPitch * 0.45, headYaw * 0.45, 0);
    this.applyAdditiveEuler(this.head, headPitch * 0.55, headYaw * 0.55, 0);

    // 3. 背骨更新後のワールド変換を再取得して両腕 2関節解析 IK を解く
    playerRoot.updateMatrixWorld(true);
    this.mRootInv.copy(playerRoot.matrixWorld).invert();
    playerRoot.getWorldQuaternion(this.qRootInv).invert();

    let rigScale = 1.0;
    const armParent = this.rightArm?.parent;
    if (armParent) {
      armParent.getWorldScale(this.vScale);
      const avg =
        (Math.abs(this.vScale.x) +
          Math.abs(this.vScale.y) +
          Math.abs(this.vScale.z)) /
        3;
      if (Number.isFinite(avg) && avg > 0.2 && avg < 4.0) {
        rigScale = avg;
      }
    }

    const yawSin = Math.sin(this.smoothedRelYaw * 0.78);
    const yawCos = Math.cos(this.smoothedRelYaw * 0.78);
    const pitchLift = Math.sin(this.smoothedAimPitch) * 0.22;

    // 4. 右腕（ブラスター構え：しっかり前方水平〜標的仰角へ掲げ、射撃ごとに軽く後方へリコイル）
    const rightForwardDist =
      (0.39 + (input.isFiring ? 0.045 : 0.0)) * (1 - dodge * 0.12) -
      recoil * 0.072;
    const rightSideOffset = -0.175 + (input.isFiring ? 0.025 : 0.0);
    const rightX = rightSideOffset * yawCos + rightForwardDist * yawSin;
    const rightZ = -rightSideOffset * yawSin + rightForwardDist * yawCos;
    const rightY =
      1.215 +
      pitchLift +
      recoil * 0.035 +
      nova * 0.22 -
      dodge * 0.06;

    this.vHandTarget.set(rightX, rightY, rightZ);
    this.solveArmToLocalPalmTarget(
      this.rightShoulder,
      this.rightArm,
      this.rightForeArm,
      this.rightHand,
      this.rightUpperArmLen * rigScale,
      this.rightForeArmLen * rigScale,
      rigScale,
      this.vHandTarget,
      true,
      this.smoothedAimPitch + recoil * 0.16,
      this.smoothedRelYaw,
      aim,
    );
    this.applyGripFingers(this.rightFingers, -1);

    // 5. 左腕（射撃／ロックオン時は銃身前下へ添えるサポート構え、回避時はバランス腕引き）
    if (nova > 0.15) {
      // ZERO NOVA 発動時：両腕を少し開いてエネルギー解放スタンス
      this.vHandTarget.set(0.32, 1.32 + nova * 0.15, 0.26);
    } else if (dodge > 0.45) {
      // 回避ブースト時：左腕をやや外側後方へ引いて高速ステップの躍動感を出す
      this.vHandTarget.set(0.28, 1.05, 0.08);
    } else {
      // タクティカル射撃サポートハンド（銃身下部〜前方へ自然に添える）
      const leftForwardDist = 0.42 - recoil * 0.048;
      const leftSideOffset = 0.015;
      const lx = leftSideOffset * yawCos + leftForwardDist * yawSin;
      const lz = -leftSideOffset * yawSin + leftForwardDist * yawCos;
      const ly = 1.18 + pitchLift * 0.85 + recoil * 0.02;
      this.vHandTarget.set(lx, ly, lz);
    }

    const leftIkBlend = clamp(aim * (input.isAiming || input.isFiring || dodge > 0.3 || nova > 0.1 ? 1.0 : 0.72), 0, 1);
    this.solveArmToLocalPalmTarget(
      this.leftShoulder,
      this.leftArm,
      this.leftForeArm,
      this.leftHand,
      this.leftUpperArmLen * rigScale,
      this.leftForeArmLen * rigScale,
      rigScale,
      this.vHandTarget,
      false,
      this.smoothedAimPitch * 0.7,
      this.smoothedRelYaw,
      leftIkBlend,
    );
    this.applyGripFingers(this.leftFingers, 1);

    // ボーン書き込み直後に必ずワールド行列を確定（ブラスター照準追従＆銃口ワールド取得の前提）
    playerRoot.updateMatrixWorld(true);
  }

  private applyAdditiveEuler(
    bone: THREE.Object3D | null,
    pitch: number,
    yaw: number,
    roll: number,
  ): void {
    if (!bone) return;
    if (Math.abs(pitch) < 1e-5 && Math.abs(yaw) < 1e-5 && Math.abs(roll) < 1e-5) {
      return;
    }
    this.eScratch.set(pitch, yaw, roll, 'YXZ');
    this.qDelta.setFromEuler(this.eScratch);
    bone.quaternion.multiply(this.qDelta);
  }

  private solveArmToLocalPalmTarget(
    shoulder: THREE.Object3D | null,
    arm: THREE.Object3D | null,
    foreArm: THREE.Object3D | null,
    hand: THREE.Object3D | null,
    upperLen: number,
    foreLen: number,
    rigScale: number,
    palmTargetLocal: THREE.Vector3,
    isRight: boolean,
    aimPitchRad: number,
    aimYawRad: number,
    ikBlend: number,
  ): void {
    if (!arm || !foreArm || ikBlend <= 0.001) return;

    const sideSign = isRight ? -1 : 1;
    const parentNode = shoulder?.parent ?? arm.parent;
    if (!parentNode) return;

    // 既存アニメーションのボーン回転を退避（スムーズ slerp 用）
    this.qAnimArm.copy(arm.quaternion);
    this.qAnimFore.copy(foreArm.quaternion);
    if (hand) {
      this.qAnimHand.copy(hand.quaternion);
    }

    parentNode.getWorldPosition(this.vParentPosLocal).applyMatrix4(this.mRootInv);
    parentNode.getWorldQuaternion(this.qParentWorld);
    this.qParentLocal.copy(this.qRootInv).multiply(this.qParentWorld).normalize();

    if (shoulder) {
      const restQ = this.restQuatMap.get(shoulder);
      if (restQ) {
        this.eScratch.set(0.06, sideSign * 0.12, sideSign * 0.06, 'XYZ');
        this.qDelta.setFromEuler(this.eScratch);
        this.qTargetWorld.copy(restQ).multiply(this.qDelta);
        shoulder.quaternion.slerp(this.qTargetWorld, ikBlend);
      }
      this.vShoulderPosLocal
        .copy(shoulder.position)
        .multiplyScalar(rigScale)
        .applyQuaternion(this.qParentLocal)
        .add(this.vParentPosLocal);
      this.qShoulderLocal.copy(this.qParentLocal).multiply(shoulder.quaternion);
    } else {
      this.vShoulderPosLocal.copy(this.vParentPosLocal);
      this.qShoulderLocal.copy(this.qParentLocal);
    }

    this.vArmPosLocal
      .copy(arm.position)
      .multiplyScalar(rigScale)
      .applyQuaternion(this.qShoulderLocal)
      .add(this.vShoulderPosLocal);

    // 標的方向へ向く手首基底（親指上・銃身前向き）
    const cosP = Math.cos(aimPitchRad);
    const sinP = Math.sin(aimPitchRad);
    const sinY = Math.sin(aimYawRad * 0.85);
    const cosY = Math.cos(aimYawRad * 0.85);
    this.vYAxis.set(sinY * cosP, sinP, cosY * cosP).normalize();
    this.vXAxis.set(sideSign * 0.15, 0.96, -0.22).normalize();
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    if (this.vZAxis.lengthSq() < 1e-5) {
      this.vZAxis.set(1, 0, 0);
    }
    this.vXAxis.crossVectors(this.vYAxis, this.vZAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qHandTarget.setFromRotationMatrix(this.mBasis);

    this.vPalmOffset
      .set(0, PALM_CENTER_LOCAL_Y, PALM_CENTER_LOCAL_Z)
      .applyQuaternion(this.qHandTarget);
    this.vWristTarget.subVectors(palmTargetLocal, this.vPalmOffset);

    // 肘が下外側へ自然に出るタクティカル射撃ポール
    this.vPole.set(sideSign * 0.64, -0.72, -0.28).normalize();
    if (
      !this.solveTwoBoneGeometry(
        this.vArmPosLocal,
        this.vWristTarget,
        upperLen,
        foreLen,
        this.vPole,
      )
    ) {
      return;
    }

    const hingeSign = isRight ? 1 : -1;

    this.vYAxis.subVectors(this.vMidPos, this.vArmPosLocal).normalize();
    this.vZAxis.copy(this.vHingeAxis).multiplyScalar(hingeSign);
    this.vXAxis.crossVectors(this.vYAxis, this.vZAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(this.qShoulderLocal).invert();
    arm.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);
    if (ikBlend < 0.999) {
      arm.quaternion.copy(this.qAnimArm).slerp(arm.quaternion, ikBlend);
    }

    const upperArmWorldQuat = this.qDelta.copy(this.qTargetWorld);
    this.vYAxis.subVectors(this.vEndPos, this.vMidPos).normalize();
    this.vZAxis.copy(this.vHingeAxis).multiplyScalar(hingeSign);
    this.vXAxis.crossVectors(this.vYAxis, this.vZAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(upperArmWorldQuat).invert();
    foreArm.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);
    if (ikBlend < 0.999) {
      foreArm.quaternion.copy(this.qAnimFore).slerp(foreArm.quaternion, ikBlend);
    }

    if (hand) {
      const foreArmWorldQuat = this.qDelta.copy(this.qTargetWorld);
      this.qParentInv.copy(foreArmWorldQuat).invert();
      hand.quaternion.copy(this.qParentInv).multiply(this.qHandTarget);
      if (ikBlend < 0.999) {
        hand.quaternion.copy(this.qAnimHand).slerp(hand.quaternion, ikBlend);
      }
    }
  }

  private solveTwoBoneGeometry(
    rootPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    len1: number,
    len2: number,
    poleDir: THREE.Vector3,
  ): boolean {
    this.vToTarget.subVectors(targetPos, rootPos);
    const rawDist = this.vToTarget.length();
    if (!Number.isFinite(rawDist) || rawDist < 1e-5) {
      return false;
    }
    const minDist = Math.abs(len1 - len2) + 0.015;
    const maxDist = (len1 + len2) * 0.992;
    const d = clamp(rawDist, minDist, maxDist);

    this.vDir.copy(this.vToTarget).divideScalar(rawDist);

    const dotPole = poleDir.dot(this.vDir);
    this.vBendAxis.copy(poleDir).addScaledVector(this.vDir, -dotPole);
    if (this.vBendAxis.lengthSq() < 1e-6) {
      this.vBendAxis.set(0, 0, 1);
      const fallbackDot = this.vBendAxis.dot(this.vDir);
      this.vBendAxis.addScaledVector(this.vDir, -fallbackDot);
    }
    this.vBendAxis.normalize();

    const a = (len1 * len1 + d * d - len2 * len2) / (2 * d);
    const h = Math.sqrt(Math.max(0, len1 * len1 - a * a));

    this.vMidPos
      .copy(rootPos)
      .addScaledVector(this.vDir, a)
      .addScaledVector(this.vBendAxis, h);
    this.vEndPos.copy(rootPos).addScaledVector(this.vDir, d);
    this.vHingeAxis.crossVectors(this.vDir, this.vBendAxis).normalize();
    return true;
  }

  private applyGripFingers(fingers: FingerChainBones, sideSign: 1 | -1): void {
    const applyCurl = (
      bone: THREE.Object3D | null,
      rx: number,
      ry: number,
      rz: number,
    ): void => {
      if (!bone) return;
      const restQ = this.restQuatMap.get(bone);
      this.eScratch.set(rx, ry, rz, 'XYZ');
      this.qDelta.setFromEuler(this.eScratch);
      if (restQ) {
        bone.quaternion.copy(restQ).multiply(this.qDelta);
      } else {
        bone.quaternion.copy(this.qDelta);
      }
    };

    applyCurl(fingers.thumb1, 0.36, sideSign * 0.24, sideSign * 0.22);
    applyCurl(fingers.thumb2, 0.26, -sideSign * 0.14, -sideSign * 0.78);
    applyCurl(fingers.thumb3, 0.16, -sideSign * 0.08, -sideSign * 0.46);

    const curl4 = (
      b1: THREE.Object3D | null,
      b2: THREE.Object3D | null,
      b3: THREE.Object3D | null,
      splayZ: number,
    ): void => {
      applyCurl(b1, 1.14, 0, splayZ);
      applyCurl(b2, 1.22, 0, splayZ * 0.5);
      applyCurl(b3, 0.76, 0, 0);
    };
    curl4(fingers.index1, fingers.index2, fingers.index3, -sideSign * 0.06);
    curl4(fingers.middle1, fingers.middle2, fingers.middle3, -sideSign * 0.04);
    curl4(fingers.ring1, fingers.ring2, fingers.ring3, -sideSign * 0.02);
    curl4(fingers.pinky1, fingers.pinky2, fingers.pinky3, -sideSign * 0.05);
  }
}
