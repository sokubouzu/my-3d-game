import * as THREE from 'three';
import {
  computeFishingPoseKinematics,
  createFishingPoseKinematics,
  type FishingPoseMathInput,
} from './fishingPoseMath';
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

const PALM_CENTER_LOCAL_Y = 0.068;
const PALM_CENTER_LOCAL_Z = 0.022;

/**
 * FIX-ISLAND2b-POLISH (PHASE 6-ISLAND2b-2):
 * 釣り中のプレイヤー（player.glb）専用 上半身＆両腕 IK ポーズ制御モジュール。
 * - 必ず `AnimationMixer.update(dt)`（Idle 再生）直後に呼び出すこと。
 * - Hips・両脚・呼吸は Idle アニメにそのまま委ね、背骨・頭・両腕・指のみを上書きする（Tポーズ完全根治）。
 * - 位置・角度は `src/player/fishingPoseMath.ts` の単一ソースから取得し、3D釣り竿グリップと完全同期する。
 * - 毎フレーム GC 確保ゼロ。
 */
export class FishingPoseController {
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

  // ゼロアロケーション用スクラッチ群
  private readonly kinematics = createFishingPoseKinematics();
  private readonly mRootInv = new THREE.Matrix4();
  private readonly qRootInv = new THREE.Quaternion();
  private readonly qParentWorld = new THREE.Quaternion();
  private readonly qParentLocal = new THREE.Quaternion();
  private readonly qShoulderLocal = new THREE.Quaternion();
  private readonly vParentPosLocal = new THREE.Vector3();
  private readonly vShoulderPosLocal = new THREE.Vector3();
  private readonly vArmPosLocal = new THREE.Vector3();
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
    for (const bone of controlled) {
      if (!bone) continue;
      const restQuat = bone.quaternion.clone();
      this.restEntries.push({ bone, restQuat });
      this.restQuatMap.set(bone, restQuat);
    }

    // player.glb 実測セグメント長（モデルスケールは apply 時に乗算）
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

  /** 釣り終了時・強制切替時に制御対象ボーンをバインド回転へ戻す */
  public reset(): void {
    for (let i = 0; i < this.restEntries.length; i += 1) {
      const entry = this.restEntries[i];
      entry.bone.quaternion.copy(entry.restQuat);
    }
  }

  /**
   * AnimationMixer.update(dt)（Idle クリップ）直後に呼び出す。
   * 腕ボーンが欠損している場合でも自然な Idle 立ち姿勢を維持し、絶対に T ポーズにしない。
   */
  public apply(playerRoot: THREE.Object3D, input: FishingPoseMathInput): void {
    if (!this.hasCoreArms()) return;

    const kin = computeFishingPoseKinematics(input, this.kinematics);

    // 1. 背骨・首・頭へ軽微な重心移動（毎フレーム Idle が上書きした値への乗算なので累積しない）
    this.applyAdditiveEuler(
      this.spine,
      kin.torsoPitchRad * 0.35,
      kin.torsoYawRad * 0.35,
      kin.torsoRollRad * 0.35,
    );
    this.applyAdditiveEuler(
      this.spine1,
      kin.torsoPitchRad * 0.35,
      kin.torsoYawRad * 0.35,
      kin.torsoRollRad * 0.35,
    );
    this.applyAdditiveEuler(
      this.spine2,
      kin.torsoPitchRad * 0.3,
      kin.torsoYawRad * 0.3,
      kin.torsoRollRad * 0.3,
    );
    this.applyAdditiveEuler(
      this.neck,
      kin.headPitchRad * 0.45,
      kin.headYawRad * 0.45,
      0,
    );
    this.applyAdditiveEuler(
      this.head,
      kin.headPitchRad * 0.55,
      kin.headYawRad * 0.55,
      0,
    );

    // 2. 更新済み背骨から肩ソケットの player.root ローカル位置・向きを取得
    playerRoot.updateMatrixWorld(true);
    this.mRootInv.copy(playerRoot.matrixWorld).invert();
    playerRoot.getWorldQuaternion(this.qRootInv).invert();

    // player.model の等方スケールを反映
    let rigScale = 1.0;
    const armParent = this.rightArm?.parent;
    if (armParent) {
      armParent.getWorldScale(this.vScale);
      const avg = (Math.abs(this.vScale.x) + Math.abs(this.vScale.y) + Math.abs(this.vScale.z)) / 3;
      if (Number.isFinite(avg) && avg > 0.2 && avg < 4.0) {
        rigScale = avg;
      }
    }

    // 3. 右腕（竿グリップ保持・全フェーズ必須）
    this.vHandTarget.set(kin.rightHandX, kin.rightHandY, kin.rightHandZ);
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
      kin.rodPitchRad,
    );
    this.applyGripFingers(this.rightFingers, -1);

    // 4. 左腕（フォアグリップ／スピニングリール操作。caught_reveal 時は Idle 自然姿勢のまま）
    if (kin.useLeftHandIk) {
      this.vHandTarget.set(kin.leftHandX, kin.leftHandY, kin.leftHandZ);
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
        kin.rodPitchRad * 0.4,
      );
      this.applyGripFingers(this.leftFingers, 1);
    }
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
    pitchHintRad: number,
  ): void {
    if (!arm || !foreArm) return;

    const sideSign = isRight ? -1 : 1;
    const parentNode = shoulder?.parent ?? arm.parent;
    if (!parentNode) return;

    // 親ノード（通常 Spine2）の現在ワールド姿勢を player.root ローカル空間へ変換
    parentNode.getWorldPosition(this.vParentPosLocal).applyMatrix4(this.mRootInv);
    parentNode.getWorldQuaternion(this.qParentWorld);
    this.qParentLocal.copy(this.qRootInv).multiply(this.qParentWorld).normalize();

    if (shoulder) {
      // 肩を軽くリラックスさせて釣り竿を前方に構えやすくする
      const restQ = this.restQuatMap.get(shoulder);
      if (restQ) {
        this.eScratch.set(0.10, sideSign * 0.14, sideSign * 0.08, 'XYZ');
        this.qDelta.setFromEuler(this.eScratch);
        shoulder.quaternion.copy(restQ).multiply(this.qDelta);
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

    // 肩→上腕ソケット位置
    this.vArmPosLocal
      .copy(arm.position)
      .multiplyScalar(rigScale)
      .applyQuaternion(this.qShoulderLocal)
      .add(this.vShoulderPosLocal);

    // 握り掌ターゲット（竿を握る親指側を上に向け、手首が前向きになる基底）
    const pitchLift = Math.max(-0.65, Math.min(0.45, -pitchHintRad * 0.45));
    this.vXAxis.set(sideSign * 0.18, 0.92, -0.34).normalize();
    this.vYAxis.set(-sideSign * 0.12, 0.34 + pitchLift * 0.35, 0.93).normalize();
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    this.vYAxis.crossVectors(this.vZAxis, this.vXAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qHandTarget.setFromRotationMatrix(this.mBasis);

    this.vPalmOffset
      .set(0, PALM_CENTER_LOCAL_Y, PALM_CENTER_LOCAL_Z)
      .applyQuaternion(this.qHandTarget);
    this.vWristTarget.subVectors(palmTargetLocal, this.vPalmOffset);

    // 肘が自然に下外側・やや後ろへ落ちるポールベクトル
    this.vPole.set(sideSign * 0.58, -0.78, -0.28).normalize();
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

    const upperArmWorldQuat = this.qDelta.copy(this.qTargetWorld);
    this.vYAxis.subVectors(this.vEndPos, this.vMidPos).normalize();
    this.vZAxis.copy(this.vHingeAxis).multiplyScalar(hingeSign);
    this.vXAxis.crossVectors(this.vYAxis, this.vZAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(upperArmWorldQuat).invert();
    foreArm.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);

    if (hand) {
      const foreArmWorldQuat = this.qDelta.copy(this.qTargetWorld);
      this.qParentInv.copy(foreArmWorldQuat).invert();
      hand.quaternion.copy(this.qParentInv).multiply(this.qHandTarget);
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
    const d = Math.max(minDist, Math.min(maxDist, rawDist));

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

    applyCurl(fingers.thumb1, 0.34, sideSign * 0.22, sideSign * 0.20);
    applyCurl(fingers.thumb2, 0.24, -sideSign * 0.14, -sideSign * 0.80);
    applyCurl(fingers.thumb3, 0.14, -sideSign * 0.08, -sideSign * 0.50);

    const curl4 = (
      b1: THREE.Object3D | null,
      b2: THREE.Object3D | null,
      b3: THREE.Object3D | null,
      splayZ: number,
    ): void => {
      applyCurl(b1, 1.18, 0, splayZ);
      applyCurl(b2, 1.26, 0, splayZ * 0.5);
      applyCurl(b3, 0.80, 0, 0);
    };
    curl4(fingers.index1, fingers.index2, fingers.index3, -sideSign * 0.07);
    curl4(fingers.middle1, fingers.middle2, fingers.middle3, -sideSign * 0.04);
    curl4(fingers.ring1, fingers.ring2, fingers.ring3, -sideSign * 0.02);
    curl4(fingers.pinky1, fingers.pinky2, fingers.pinky3, -sideSign * 0.05);
  }
}
