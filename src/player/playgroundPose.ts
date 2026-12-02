import * as THREE from 'three';

interface BoneRestState {
  bone: THREE.Object3D;
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
}

const BIND_FOOT_PITCH_RAD = Math.atan2(0.74, 0.67); // ~0.835 rad (足裏水平時の Mixamo Foot +Y 傾き)

/**
 * PHASE 5-F3c-2: さくら中央公園の遊具プレイ時におけるプレイヤー（player.glb）専用姿勢制御モジュール。
 * - AnimationMixer.update() 直後に適用し、ブランコこぎ・すべり台登り＆滑走・スプリング木馬乗りの
 *   全身ポーズをゼロアロケーション（毎フレーム GC 確保 0）の 2関節解析 IK で精密制御する。
 * - 終了時は reset() により全制御ボーンをバインド状態へ 100% 復元し、徒歩状態へ一切の副作用を残さない。
 */
export class PlaygroundPoseController {
  private readonly hips: THREE.Object3D | null;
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
  private readonly leftUpLeg: THREE.Object3D | null;
  private readonly leftLeg: THREE.Object3D | null;
  private readonly leftFoot: THREE.Object3D | null;
  private readonly rightUpLeg: THREE.Object3D | null;
  private readonly rightLeg: THREE.Object3D | null;
  private readonly rightFoot: THREE.Object3D | null;

  private readonly restStates: BoneRestState[] = [];
  private readonly restQuatMap = new Map<THREE.Object3D, THREE.Quaternion>();

  private readonly leftThighLen: number;
  private readonly leftShinLen: number;
  private readonly rightThighLen: number;
  private readonly rightShinLen: number;
  private readonly leftUpperArmLen: number;
  private readonly leftForeArmLen: number;
  private readonly rightUpperArmLen: number;
  private readonly rightForeArmLen: number;

  // ゼロアロケーション用スクラッチ群
  private readonly vHipsPos = new THREE.Vector3();
  private readonly vSpinePos = new THREE.Vector3();
  private readonly vSpine1Pos = new THREE.Vector3();
  private readonly vSpine2Pos = new THREE.Vector3();
  private readonly vLeftShoulderPos = new THREE.Vector3();
  private readonly vRightShoulderPos = new THREE.Vector3();
  private readonly vLeftArmPos = new THREE.Vector3();
  private readonly vRightArmPos = new THREE.Vector3();
  private readonly vLeftHipPos = new THREE.Vector3();
  private readonly vRightHipPos = new THREE.Vector3();
  private readonly vLeftTarget = new THREE.Vector3();
  private readonly vRightTarget = new THREE.Vector3();
  private readonly vLeftHandTarget = new THREE.Vector3();
  private readonly vRightHandTarget = new THREE.Vector3();

  private readonly qHips = new THREE.Quaternion();
  private readonly qSpine = new THREE.Quaternion();
  private readonly qSpine1 = new THREE.Quaternion();
  private readonly qSpine2 = new THREE.Quaternion();
  private readonly qNeck = new THREE.Quaternion();
  private readonly qHead = new THREE.Quaternion();
  private readonly qLeftShoulder = new THREE.Quaternion();
  private readonly qRightShoulder = new THREE.Quaternion();
  private readonly qParentInv = new THREE.Quaternion();
  private readonly qTargetWorld = new THREE.Quaternion();
  private readonly qDelta = new THREE.Quaternion();
  private readonly eScratch = new THREE.Euler(0, 0, 0, 'YXZ');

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
  private readonly vTmp = new THREE.Vector3();
  private readonly mBasis = new THREE.Matrix4();

  constructor(model: THREE.Object3D) {
    this.hips = model.getObjectByName('mixamorig:Hips') ?? null;
    this.spine = model.getObjectByName('mixamorig:Spine') ?? null;
    this.spine1 = model.getObjectByName('mixamorig:Spine1') ?? null;
    this.spine2 = model.getObjectByName('mixamorig:Spine2') ?? null;
    this.neck = model.getObjectByName('mixamorig:Neck') ?? null;
    this.head = model.getObjectByName('mixamorig:Head') ?? null;
    this.leftShoulder = model.getObjectByName('mixamorig:LeftShoulder') ?? null;
    this.leftArm = model.getObjectByName('mixamorig:LeftArm') ?? null;
    this.leftForeArm = model.getObjectByName('mixamorig:LeftForeArm') ?? null;
    this.leftHand = model.getObjectByName('mixamorig:LeftHand') ?? null;
    this.rightShoulder = model.getObjectByName('mixamorig:RightShoulder') ?? null;
    this.rightArm = model.getObjectByName('mixamorig:RightArm') ?? null;
    this.rightForeArm = model.getObjectByName('mixamorig:RightForeArm') ?? null;
    this.rightHand = model.getObjectByName('mixamorig:RightHand') ?? null;
    this.leftUpLeg = model.getObjectByName('mixamorig:LeftUpLeg') ?? null;
    this.leftLeg = model.getObjectByName('mixamorig:LeftLeg') ?? null;
    this.leftFoot = model.getObjectByName('mixamorig:LeftFoot') ?? null;
    this.rightUpLeg = model.getObjectByName('mixamorig:RightUpLeg') ?? null;
    this.rightLeg = model.getObjectByName('mixamorig:RightLeg') ?? null;
    this.rightFoot = model.getObjectByName('mixamorig:RightFoot') ?? null;

    const allBones: Array<THREE.Object3D | null> = [
      this.hips,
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
      this.leftUpLeg,
      this.leftLeg,
      this.leftFoot,
      this.rightUpLeg,
      this.rightLeg,
      this.rightFoot,
    ];
    for (const bone of allBones) {
      if (!bone) continue;
      const restQuat = bone.quaternion.clone();
      this.restStates.push({
        bone,
        restPos: bone.position.clone(),
        restQuat,
      });
      this.restQuatMap.set(bone, restQuat);
    }

    this.leftThighLen = this.leftLeg ? Math.max(0.18, this.leftLeg.position.length()) : 0.2974;
    this.leftShinLen = this.leftFoot ? Math.max(0.18, this.leftFoot.position.length()) : 0.2994;
    this.rightThighLen = this.rightLeg ? Math.max(0.18, this.rightLeg.position.length()) : 0.2974;
    this.rightShinLen = this.rightFoot ? Math.max(0.18, this.rightFoot.position.length()) : 0.2994;
    this.leftUpperArmLen = this.leftForeArm ? Math.max(0.14, this.leftForeArm.position.length()) : 0.2014;
    this.leftForeArmLen = this.leftHand ? Math.max(0.14, this.leftHand.position.length()) : 0.2102;
    this.rightUpperArmLen = this.rightForeArm ? Math.max(0.14, this.rightForeArm.position.length()) : 0.2014;
    this.rightForeArmLen = this.rightHand ? Math.max(0.14, this.rightHand.position.length()) : 0.2102;
  }

  /** 遊具プレイ終了時・強制解除時に全制御ボーンをバインド状態へ 100% 復元する */
  public reset(): void {
    for (let i = 0; i < this.restStates.length; i += 1) {
      const entry = this.restStates[i];
      entry.bone.position.copy(entry.restPos);
      entry.bone.quaternion.copy(entry.restQuat);
    }
  }

  /**
   * バスケットブランコ乗車＆こぎ姿勢（座面中央に着座・左右ロープ握り・前後に合わせた脚伸ばし＆上体傾け）。
   * @param swingAngleRad 振り子角 (+前方スイング / -後方スイング)
   * @param swingVelRadSec 振り子角速度 (rad/s)
   * @param pumpSignal プレイヤーのこぎ入力 (-1..+1)
   */
  public applySwingPose(
    swingAngleRad: number,
    swingVelRadSec: number,
    pumpSignal: number,
  ): void {
    if (!this.hips) return;

    // 前方スイング・前方こぎ時に脚を前へ伸ばし上体をやや後傾、後方スイング時に脚を畳み上体を前傾
    const forwardPhase = clamp(
      swingAngleRad * 0.85 + swingVelRadSec * 0.22 + pumpSignal * 0.45,
      -1,
      1,
    );

    const hipsY = 0.235;
    const hipsZ = -0.055 - forwardPhase * 0.025;
    const hipsPitch = -0.08 - forwardPhase * 0.14;
    this.vHipsPos.set(0, hipsY, hipsZ);
    this.eScratch.set(hipsPitch, 0, 0, 'YXZ');
    this.qHips.setFromEuler(this.eScratch);
    this.hips.position.copy(this.vHipsPos);
    this.hips.quaternion.copy(this.qHips);

    const torsoLean = -0.1 - forwardPhase * 0.22;
    this.applyTorsoChain(torsoLean, 0, 0, -torsoLean * 0.55 - hipsPitch * 0.5, 0, 0);

    // 両脚：前方スイング時は膝を伸ばして前上方へ、後方スイング時は軽く畳む
    const legExt = (forwardPhase + 1) * 0.5; // 0 (tuck) .. 1 (extend)
    const ankleY = 0.02 + legExt * 0.2;
    const ankleZ = 0.18 + legExt * 0.34;
    const solePitch = -0.22 + legExt * 0.48;

    this.computeHipPositions();
    this.vLeftTarget.set(0.115, ankleY, ankleZ);
    this.vRightTarget.set(-0.115, ankleY, ankleZ);
    this.vPole.set(0.16, 0.35, 0.92).normalize();
    this.solveLegIK(
      this.leftUpLeg,
      this.leftLeg,
      this.leftFoot,
      this.vLeftHipPos,
      this.vLeftTarget,
      this.leftThighLen,
      this.leftShinLen,
      this.qHips,
      this.vPole,
      solePitch,
      0.06,
    );
    this.vPole.set(-0.16, 0.35, 0.92).normalize();
    this.solveLegIK(
      this.rightUpLeg,
      this.rightLeg,
      this.rightFoot,
      this.vRightHipPos,
      this.vRightTarget,
      this.rightThighLen,
      this.rightShinLen,
      this.qHips,
      this.vPole,
      solePitch,
      -0.06,
    );

    // 両腕：バスケット左右の吊りロープをしっかり握る
    this.vLeftHandTarget.set(0.32, 0.62, 0.14);
    this.vRightHandTarget.set(-0.32, 0.62, 0.14);
    this.solveArmWithShoulder(
      this.leftShoulder,
      this.leftArm,
      this.leftForeArm,
      this.leftHand,
      this.leftUpperArmLen,
      this.leftForeArmLen,
      this.vLeftHandTarget,
      false,
      this.vLeftShoulderPos,
      this.qLeftShoulder,
      this.vLeftArmPos,
    );
    this.solveArmWithShoulder(
      this.rightShoulder,
      this.rightArm,
      this.rightForeArm,
      this.rightHand,
      this.rightUpperArmLen,
      this.rightForeArmLen,
      this.vRightHandTarget,
      true,
      this.vRightShoulderPos,
      this.qRightShoulder,
      this.vRightArmPos,
    );
  }

  /**
   * すべり台階段登り中の Hips ルート高さ安定化（RunningUpStairs クリップの +0.34m 周期ジャンプを打ち消す）。
   */
  public applySlideClimbPose(): void {
    if (!this.hips) return;
    // RunningUpStairs は 0.6s で Hips.y が 0.71 -> 1.05 へ上昇するルートモーションを含むため一定高さへ安定化
    this.hips.position.y = 0.72;
    this.hips.position.z = 0.0;
    if (this.spine1) {
      this.eScratch.set(0.14, 0, 0, 'YXZ');
      this.qDelta.setFromEuler(this.eScratch);
      this.spine1.quaternion.multiply(this.qDelta);
    }
  }

  /**
   * すべり台滑走中の座りポーズ（両脚を前方へ伸ばし、両腕でバランスを取りながら楽しく滑走）。
   * @param boost01 加速入力 (0..1)
   * @param speedNorm 滑走速度正規化 (0..1)
   */
  public applySlideDownPose(boost01: number, speedNorm: number): void {
    if (!this.hips) return;

    const b = clamp(boost01, 0, 1);
    const spd = clamp(speedNorm, 0, 1);

    const hipsY = 0.19;
    const hipsZ = -0.04;
    const hipsPitch = -0.14 + b * 0.12;
    this.vHipsPos.set(0, hipsY, hipsZ);
    this.eScratch.set(hipsPitch, 0, 0, 'YXZ');
    this.qHips.setFromEuler(this.eScratch);
    this.hips.position.copy(this.vHipsPos);
    this.hips.quaternion.copy(this.qHips);

    // 通常はやや後傾でリラックス、加速時はわずかに前傾エアロ姿勢
    const torsoLean = -0.16 + b * 0.24 - spd * 0.06;
    this.applyTorsoChain(
      torsoLean,
      0,
      0,
      -torsoLean * 0.5 + 0.14,
      0,
      0,
    );

    // 両脚を滑走面へ沿わせて前方へまっすぐ伸ばす
    this.computeHipPositions();
    this.vLeftTarget.set(0.105, 0.12, 0.54);
    this.vRightTarget.set(-0.105, 0.12, 0.54);
    this.vPole.set(0.12, 0.55, 0.82).normalize();
    this.solveLegIK(
      this.leftUpLeg,
      this.leftLeg,
      this.leftFoot,
      this.vLeftHipPos,
      this.vLeftTarget,
      this.leftThighLen,
      this.leftShinLen,
      this.qHips,
      this.vPole,
      0.24,
      0.05,
    );
    this.vPole.set(-0.12, 0.55, 0.82).normalize();
    this.solveLegIK(
      this.rightUpLeg,
      this.rightLeg,
      this.rightFoot,
      this.vRightHipPos,
      this.vRightTarget,
      this.rightThighLen,
      this.rightShinLen,
      this.qHips,
      this.vPole,
      0.24,
      -0.05,
    );

    // 両腕：滑走スピードに合わせて少し広げてバランス（加速時はコンパクトに抱える）
    const armSpread = 0.34 + spd * 0.1 - b * 0.14;
    const armLiftY = 0.44 + spd * 0.1 - b * 0.06;
    const armFwdZ = 0.16 + b * 0.14;
    this.vLeftHandTarget.set(armSpread, armLiftY, armFwdZ);
    this.vRightHandTarget.set(-armSpread, armLiftY, armFwdZ);
    this.solveArmWithShoulder(
      this.leftShoulder,
      this.leftArm,
      this.leftForeArm,
      this.leftHand,
      this.leftUpperArmLen,
      this.leftForeArmLen,
      this.vLeftHandTarget,
      false,
      this.vLeftShoulderPos,
      this.qLeftShoulder,
      this.vLeftArmPos,
    );
    this.solveArmWithShoulder(
      this.rightShoulder,
      this.rightArm,
      this.rightForeArm,
      this.rightHand,
      this.rightUpperArmLen,
      this.rightForeArmLen,
      this.vRightHandTarget,
      true,
      this.vRightShoulderPos,
      this.qRightShoulder,
      this.vRightArmPos,
    );
  }

  /**
   * スプリング木馬の跨がり乗車＆ゆらし姿勢（左右脚で木馬を跨ぎ、両手で前ハンドルを把持）。
   * @param rockAngleRad 木馬の前後ピッチ角 (+前傾 / -後傾)
   * @param rockVelRadSec ピッチ角速度
   * @param sideSwayRad 左右ロール角
   * @param pumpSignal こぎ・ゆらし入力 (-1..+1)
   */
  public applySpringRiderPose(
    rockAngleRad: number,
    rockVelRadSec: number,
    sideSwayRad: number,
    pumpSignal: number,
  ): void {
    if (!this.hips) return;

    const bounce = clamp(rockAngleRad * 1.4 + rockVelRadSec * 0.12 + pumpSignal * 0.35, -1, 1);
    const hipsY = 0.175;
    const hipsZ = -0.02;
    const hipsPitch = 0.08 + bounce * 0.08;
    const hipsRoll = sideSwayRad * 0.35;

    this.vHipsPos.set(0, hipsY, hipsZ);
    this.eScratch.set(hipsPitch, 0, hipsRoll, 'YXZ');
    this.qHips.setFromEuler(this.eScratch);
    this.hips.position.copy(this.vHipsPos);
    this.hips.quaternion.copy(this.qHips);

    const torsoLean = 0.16 + bounce * 0.2;
    const torsoRoll = sideSwayRad * 0.45;
    this.applyTorsoChain(
      torsoLean,
      0,
      torsoRoll,
      -(hipsPitch + torsoLean) * 0.65,
      -sideSwayRad * 0.3,
      -torsoRoll * 0.5,
    );

    // 両脚：木馬の左右を自然に跨いで足置き位置へ
    this.computeHipPositions();
    const footLift = Math.max(0, -rockAngleRad) * 0.08;
    this.vLeftTarget.set(0.225, -0.26 + footLift, 0.06);
    this.vRightTarget.set(-0.225, -0.26 + footLift, 0.06);
    this.vPole.set(0.42, 0.12, 0.9).normalize();
    this.solveLegIK(
      this.leftUpLeg,
      this.leftLeg,
      this.leftFoot,
      this.vLeftHipPos,
      this.vLeftTarget,
      this.leftThighLen,
      this.leftShinLen,
      this.qHips,
      this.vPole,
      0.12,
      0.14,
    );
    this.vPole.set(-0.42, 0.12, 0.9).normalize();
    this.solveLegIK(
      this.rightUpLeg,
      this.rightLeg,
      this.rightFoot,
      this.vRightHipPos,
      this.vRightTarget,
      this.rightThighLen,
      this.rightShinLen,
      this.qHips,
      this.vPole,
      0.12,
      -0.14,
    );

    // 両腕：木馬前方のハンドルを両手で把持
    this.vLeftHandTarget.set(0.165, 0.43, 0.31);
    this.vRightHandTarget.set(-0.165, 0.43, 0.31);
    this.solveArmWithShoulder(
      this.leftShoulder,
      this.leftArm,
      this.leftForeArm,
      this.leftHand,
      this.leftUpperArmLen,
      this.leftForeArmLen,
      this.vLeftHandTarget,
      false,
      this.vLeftShoulderPos,
      this.qLeftShoulder,
      this.vLeftArmPos,
    );
    this.solveArmWithShoulder(
      this.rightShoulder,
      this.rightArm,
      this.rightForeArm,
      this.rightHand,
      this.rightUpperArmLen,
      this.rightForeArmLen,
      this.vRightHandTarget,
      true,
      this.vRightShoulderPos,
      this.qRightShoulder,
      this.vRightArmPos,
    );
  }

  private applyTorsoChain(
    torsoPitch: number,
    torsoYaw: number,
    torsoRoll: number,
    headPitch: number,
    headYaw: number,
    headRoll: number,
  ): void {
    this.applySpineBone(
      this.spine,
      this.vHipsPos,
      this.qHips,
      torsoPitch * 0.34,
      torsoYaw * 0.3,
      torsoRoll * 0.34,
      this.vSpinePos,
      this.qSpine,
    );
    this.applySpineBone(
      this.spine1,
      this.vSpinePos,
      this.qSpine,
      torsoPitch * 0.34,
      torsoYaw * 0.35,
      torsoRoll * 0.34,
      this.vSpine1Pos,
      this.qSpine1,
    );
    this.applySpineBone(
      this.spine2,
      this.vSpine1Pos,
      this.qSpine1,
      torsoPitch * 0.32,
      torsoYaw * 0.35,
      torsoRoll * 0.32,
      this.vSpine2Pos,
      this.qSpine2,
    );
    this.applyRelativeAdditiveBone(
      this.neck,
      this.qSpine2,
      headPitch * 0.45,
      headYaw * 0.45,
      headRoll * 0.45,
      this.qNeck,
    );
    this.applyRelativeAdditiveBone(
      this.head,
      this.qNeck,
      headPitch * 0.55,
      headYaw * 0.55,
      headRoll * 0.55,
      this.qHead,
    );
  }

  private computeHipPositions(): void {
    if (this.leftUpLeg) {
      this.vLeftHipPos
        .copy(this.leftUpLeg.position)
        .applyQuaternion(this.qHips)
        .add(this.vHipsPos);
    }
    if (this.rightUpLeg) {
      this.vRightHipPos
        .copy(this.rightUpLeg.position)
        .applyQuaternion(this.qHips)
        .add(this.vHipsPos);
    }
  }

  private applySpineBone(
    bone: THREE.Object3D | null,
    parentPos: THREE.Vector3,
    parentQuat: THREE.Quaternion,
    pitch: number,
    yaw: number,
    roll: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion,
  ): void {
    if (!bone) {
      outPos.copy(parentPos);
      outQuat.copy(parentQuat);
      return;
    }
    const restQ = this.restQuatMap.get(bone);
    this.eScratch.set(pitch, yaw, roll, 'YXZ');
    this.qDelta.setFromEuler(this.eScratch);
    if (restQ) {
      bone.quaternion.copy(restQ).multiply(this.qDelta);
    } else {
      bone.quaternion.copy(this.qDelta);
    }
    outPos.copy(bone.position).applyQuaternion(parentQuat).add(parentPos);
    outQuat.copy(parentQuat).multiply(bone.quaternion);
  }

  private applyRelativeAdditiveBone(
    bone: THREE.Object3D | null,
    parentQuat: THREE.Quaternion,
    pitch: number,
    yaw: number,
    roll: number,
    outQuat: THREE.Quaternion,
  ): void {
    if (!bone) {
      outQuat.copy(parentQuat);
      return;
    }
    const restQ = this.restQuatMap.get(bone);
    this.eScratch.set(pitch, yaw, roll, 'YXZ');
    this.qDelta.setFromEuler(this.eScratch);
    if (restQ) {
      bone.quaternion.copy(restQ).multiply(this.qDelta);
    } else {
      bone.quaternion.copy(this.qDelta);
    }
    outQuat.copy(parentQuat).multiply(bone.quaternion);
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
    if (rawDist < 1e-5) {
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

  private solveLegIK(
    upLeg: THREE.Object3D | null,
    leg: THREE.Object3D | null,
    foot: THREE.Object3D | null,
    hipPos: THREE.Vector3,
    ankleTarget: THREE.Vector3,
    thighLen: number,
    shinLen: number,
    hipsWorldQuat: THREE.Quaternion,
    poleDir: THREE.Vector3,
    solePitchRad: number,
    footYawRad: number,
  ): void {
    if (!upLeg || !leg) return;
    if (!this.solveTwoBoneGeometry(hipPos, ankleTarget, thighLen, shinLen, poleDir)) {
      return;
    }

    this.vYAxis.subVectors(this.vMidPos, hipPos).normalize();
    this.vXAxis.copy(this.vHingeAxis);
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(hipsWorldQuat).invert();
    upLeg.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);

    const thighWorldQuat = this.qDelta.copy(this.qTargetWorld);
    this.vYAxis.subVectors(this.vEndPos, this.vMidPos).normalize();
    this.vXAxis.copy(this.vHingeAxis);
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(thighWorldQuat).invert();
    leg.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);

    if (foot) {
      const shinWorldQuat = this.qDelta.copy(this.qTargetWorld);
      const sinY = Math.sin(footYawRad);
      const cosY = Math.cos(footYawRad);
      const alpha = BIND_FOOT_PITCH_RAD + solePitchRad;
      const cosA = Math.cos(alpha);
      const sinA = Math.sin(alpha);

      this.vXAxis.set(-cosY, 0, sinY);
      this.vYAxis.set(sinY * cosA, -sinA, cosY * cosA).normalize();
      this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
      this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
      this.qTargetWorld.setFromRotationMatrix(this.mBasis);

      this.qParentInv.copy(shinWorldQuat).invert();
      foot.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);
    }
  }

  private solveArmWithShoulder(
    shoulder: THREE.Object3D | null,
    arm: THREE.Object3D | null,
    foreArm: THREE.Object3D | null,
    hand: THREE.Object3D | null,
    upperLen: number,
    foreLen: number,
    gripPos: THREE.Vector3,
    isRight: boolean,
    outShoulderPos: THREE.Vector3,
    outShoulderQuat: THREE.Quaternion,
    outArmPos: THREE.Vector3,
  ): void {
    if (!shoulder || !arm || !foreArm) return;

    const restQ = this.restQuatMap.get(shoulder);
    const sideSign = isRight ? -1 : 1;
    this.eScratch.set(0, 0, sideSign * 0.08, 'XYZ');
    this.qDelta.setFromEuler(this.eScratch);
    if (restQ) {
      shoulder.quaternion.copy(restQ).multiply(this.qDelta);
    }

    outShoulderPos
      .copy(shoulder.position)
      .applyQuaternion(this.qSpine2)
      .add(this.vSpine2Pos);
    outShoulderQuat.copy(this.qSpine2).multiply(shoulder.quaternion);

    outArmPos
      .copy(arm.position)
      .applyQuaternion(outShoulderQuat)
      .add(outShoulderPos);

    this.vPole.set(sideSign * 0.58, -0.76, -0.26).normalize();
    if (!this.solveTwoBoneGeometry(outArmPos, gripPos, upperLen, foreLen, this.vPole)) {
      return;
    }

    const hingeSign = isRight ? 1 : -1;

    this.vYAxis.subVectors(this.vMidPos, outArmPos).normalize();
    this.vZAxis.copy(this.vHingeAxis).multiplyScalar(hingeSign);
    this.vXAxis.crossVectors(this.vYAxis, this.vZAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(outShoulderQuat).invert();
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
      this.vYAxis.subVectors(gripPos, this.vMidPos);
      if (this.vYAxis.lengthSq() < 1e-6) {
        this.vYAxis.set(0, 0, 1);
      } else {
        this.vYAxis.normalize();
      }
      this.vTmp.set(0, -1, 0.2).normalize();
      this.vXAxis.crossVectors(this.vYAxis, this.vTmp);
      if (this.vXAxis.lengthSq() < 1e-6) {
        this.vXAxis.set(sideSign, 0, 0);
      } else {
        this.vXAxis.normalize();
      }
      this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
      this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
      this.qTargetWorld.setFromRotationMatrix(this.mBasis);

      this.qParentInv.copy(foreArmWorldQuat).invert();
      hand.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);
    }
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
