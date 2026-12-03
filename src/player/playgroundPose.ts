import * as THREE from 'three';
import { createNormalizedBoneLookup } from './playerModel';

interface BoneRestState {
  bone: THREE.Object3D;
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
}

const BIND_FOOT_PITCH_RAD = Math.atan2(0.74, 0.67); // ~0.835 rad (足裏水平時の Mixamo Foot +Y 傾き)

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
 * PHASE 5-F3c-2 / 5-F3c-FIX1: さくら中央公園の遊具プレイ時におけるプレイヤー（player.glb）専用姿勢制御モジュール。
 * - AnimationMixer.update() 直後に適用し、ブランコ実ロープ両手握り（掌中心オフセット逆算＋指ボーン握り込み）・
 *   すべり台階段実踏面接地＆立位→座位全身ボーン補間＆実シュート密着滑走・スプリング木馬乗りの
 *   全身ポーズをゼロアロケーション（毎フレーム GC 確保 0）の 2関節解析 IK で精密制御する。
 * - 終了時は reset() により指ボーン含む全制御ボーンをバインド状態へ 100% 復元し、徒歩状態へ一切の副作用を残さない。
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
  private readonly leftToeBase: THREE.Object3D | null;
  private readonly rightUpLeg: THREE.Object3D | null;
  private readonly rightLeg: THREE.Object3D | null;
  private readonly rightFoot: THREE.Object3D | null;
  private readonly rightToeBase: THREE.Object3D | null;
  private readonly leftFingers: FingerChainBones;
  private readonly rightFingers: FingerChainBones;

  private readonly restStates: BoneRestState[] = [];
  private readonly restQuatMap = new Map<THREE.Object3D, THREE.Quaternion>();
  // 立位⇔座位の全身ボーン補間用スナップショット（起動時1回確保・毎フレーム GC 0）
  private readonly blendSrcHipsPos = new THREE.Vector3();
  private readonly blendSrcQuats: THREE.Quaternion[] = [];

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
  private readonly vLeftRopeAxis = new THREE.Vector3(0, 1, 0);
  private readonly vRightRopeAxis = new THREE.Vector3(0, 1, 0);
  private readonly vPalmOffset = new THREE.Vector3();
  private readonly vWristTarget = new THREE.Vector3();
  private readonly vChainPos = new THREE.Vector3();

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
  private readonly qHandTarget = new THREE.Quaternion();
  private readonly qDelta = new THREE.Quaternion();
  private readonly qChain = new THREE.Quaternion();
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
    // PHASE 5-FIX5a: GLTFLoader のコロン除去（mixamorig:Hips -> mixamorigHips 等）を吸収する正規化検索
    const bones = createNormalizedBoneLookup(model);

    // 必須コアボーン（腰・両脚・両腕）
    this.hips = bones.find('Hips');
    this.leftUpLeg = bones.find('LeftUpLeg');
    this.leftLeg = bones.find('LeftLeg');
    this.rightUpLeg = bones.find('RightUpLeg');
    this.rightLeg = bones.find('RightLeg');
    this.leftArm = bones.find('LeftArm');
    this.leftForeArm = bones.find('LeftForeArm');
    this.rightArm = bones.find('RightArm');
    this.rightForeArm = bones.find('RightForeArm');

    // 任意ボーン（背骨・首・頭・鎖骨・手首・足首・つま先・指30本：一部欠損しても全身IKはスキップしない）
    this.spine = bones.find('Spine');
    this.spine1 = bones.find('Spine1');
    this.spine2 = bones.find('Spine2');
    this.neck = bones.find('Neck');
    this.head = bones.find('Head');
    this.leftShoulder = bones.find('LeftShoulder');
    this.leftHand = bones.find('LeftHand');
    this.rightShoulder = bones.find('RightShoulder');
    this.rightHand = bones.find('RightHand');
    this.leftFoot = bones.find('LeftFoot');
    this.leftToeBase = bones.find('LeftToeBase');
    this.rightFoot = bones.find('RightFoot');
    this.rightToeBase = bones.find('RightToeBase');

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
      ...collectFingers(this.leftFingers),
      ...collectFingers(this.rightFingers),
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
      this.blendSrcQuats.push(new THREE.Quaternion());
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

  /** 必須コアボーン（Hips・両脚・両腕）が正しくバインドされているか */
  public isReady(): boolean {
    return Boolean(
      this.hips &&
        this.leftUpLeg &&
        this.leftLeg &&
        this.rightUpLeg &&
        this.rightLeg &&
        this.leftArm &&
        this.leftForeArm &&
        this.rightArm &&
        this.rightForeArm,
    );
  }

  /** 遊具プレイ終了時・強制解除時に指ボーン含む全制御ボーンをバインド状態へ 100% 復元する */
  public reset(): void {
    for (let i = 0; i < this.restStates.length; i += 1) {
      const entry = this.restStates[i];
      entry.bone.position.copy(entry.restPos);
      entry.bone.quaternion.copy(entry.restQuat);
    }
  }

  /**
   * PHASE 5-FIX5c: バスケットブランコ「青いリング縁」両手握り＆前縁着座こぎ姿勢
   * - 毎フレーム swingPivot.matrixWorld から player.root ローカル空間へ変換された
   *   青いリング左右把持点（太もも／腰横 ±0.26〜0.34m）・リング接線方向を受け取り、
   *   掌中心オフセット (0, +0.068, +0.022) 逆算＋肘外側〜やや後方ポールベクトルによる2関節解析IK＋
   *   左右30指ボーンのリング縁握り込みで、大きく揺れても両手の掌が青いリング上面から離れない姿勢を維持する。
   */
  public applySwingPose(
    swingAngleRad: number,
    swingVelRadSec: number,
    pumpSignal: number,
    leftGripLocal?: THREE.Vector3,
    rightGripLocal?: THREE.Vector3,
    leftRingTangentLocal?: THREE.Vector3,
    rightRingTangentLocal?: THREE.Vector3,
  ): void {
    if (!this.hips) return;

    const safeAngle = Number.isFinite(swingAngleRad) ? swingAngleRad : 0;
    const safeVel = Number.isFinite(swingVelRadSec) ? swingVelRadSec : 0;
    const safePump = Number.isFinite(pumpSignal) ? pumpSignal : 0;

    // 左・右 青いリング縁把持点の妥当性検証（太もも／腰横の実リング上面座標）
    const isLeftValid =
      leftGripLocal !== undefined &&
      Number.isFinite(leftGripLocal.x) &&
      Number.isFinite(leftGripLocal.y) &&
      Number.isFinite(leftGripLocal.z) &&
      leftGripLocal.x > 0.14 &&
      leftGripLocal.x < 0.52 &&
      leftGripLocal.y > -0.22 &&
      leftGripLocal.y < 0.45 &&
      Math.abs(leftGripLocal.z) < 0.48;
    if (isLeftValid && leftGripLocal) {
      this.vLeftHandTarget.copy(leftGripLocal);
    } else {
      this.vLeftHandTarget.set(0.29, 0.035, -0.01);
    }

    const isRightValid =
      rightGripLocal !== undefined &&
      Number.isFinite(rightGripLocal.x) &&
      Number.isFinite(rightGripLocal.y) &&
      Number.isFinite(rightGripLocal.z) &&
      rightGripLocal.x < -0.14 &&
      rightGripLocal.x > -0.52 &&
      rightGripLocal.y > -0.22 &&
      rightGripLocal.y < 0.45 &&
      Math.abs(rightGripLocal.z) < 0.48;
    if (isRightValid && rightGripLocal) {
      this.vRightHandTarget.copy(rightGripLocal);
    } else {
      this.vRightHandTarget.set(-0.29, 0.035, -0.01);
    }

    if (
      isLeftValid &&
      leftRingTangentLocal &&
      Number.isFinite(leftRingTangentLocal.x) &&
      Number.isFinite(leftRingTangentLocal.y) &&
      Number.isFinite(leftRingTangentLocal.z) &&
      leftRingTangentLocal.lengthSq() > 1e-6
    ) {
      this.vLeftRopeAxis.copy(leftRingTangentLocal).normalize();
      if (this.vLeftRopeAxis.x < 0) this.vLeftRopeAxis.negate();
    } else {
      this.vLeftRopeAxis.set(0.94, 0, -0.34).normalize();
    }

    if (
      isRightValid &&
      rightRingTangentLocal &&
      Number.isFinite(rightRingTangentLocal.x) &&
      Number.isFinite(rightRingTangentLocal.y) &&
      Number.isFinite(rightRingTangentLocal.z) &&
      rightRingTangentLocal.lengthSq() > 1e-6
    ) {
      this.vRightRopeAxis.copy(rightRingTangentLocal).normalize();
      if (this.vRightRopeAxis.x > 0) this.vRightRopeAxis.negate();
    } else {
      this.vRightRopeAxis.set(-0.94, 0, -0.34).normalize();
    }

    // 前方スイング・前方こぎ時に脚を前外方へ伸ばし、後方スイング時に脚を引いて自然なリズムを作る
    const forwardPhase = clamp(
      safeAngle * 0.85 + safeVel * 0.22 + safePump * 0.45,
      -1,
      1,
    );

    // player.glb 実測: Hips底面は Hips 関節から -0.1182m。hipsY=0.106 で青いリング前縁へ浮き・沈みなく密着着座
    const hipsY = 0.106;
    const ringMidZ = (this.vLeftHandTarget.z + this.vRightHandTarget.z) * 0.5;
    let hipsZ = clamp(ringMidZ - 0.055 - forwardPhase * 0.012, -0.095, 0.02);
    let hipsPitch = 0.08 - forwardPhase * 0.05;
    let torsoLean = 0.26 - forwardPhase * 0.10;

    const maxArmReach =
      Math.min(
        this.leftUpperArmLen + this.leftForeArmLen,
        this.rightUpperArmLen + this.rightForeArmLen,
      ) * 0.982;

    // 大きく揺れても両手の掌が青いリング上面から一切離れないよう、上体前傾＆腰Z位置を軽量自動調整（ゼロアロケーション）
    for (let iter = 0; iter < 8; iter += 1) {
      this.vHipsPos.set(0, hipsY, hipsZ);
      this.eScratch.set(hipsPitch, 0, 0, 'YXZ');
      this.qHips.setFromEuler(this.eScratch);
      this.hips.position.copy(this.vHipsPos);
      this.hips.quaternion.copy(this.qHips);

      this.applyTorsoChain(
        torsoLean,
        0,
        0,
        -(hipsPitch + torsoLean) * 0.68,
        0,
        0,
      );

      const leftDist = this.estimateShoulderToRingWristDist(
        this.leftShoulder,
        this.leftArm,
        this.vLeftHandTarget,
        this.vLeftRopeAxis,
        false,
        this.vLeftShoulderPos,
        this.qLeftShoulder,
        this.vLeftArmPos,
      );
      const rightDist = this.estimateShoulderToRingWristDist(
        this.rightShoulder,
        this.rightArm,
        this.vRightHandTarget,
        this.vRightRopeAxis,
        true,
        this.vRightShoulderPos,
        this.qRightShoulder,
        this.vRightArmPos,
      );
      const worstDist = Math.max(leftDist, rightDist);
      if (worstDist <= maxArmReach) {
        break;
      }

      const excess = worstDist - maxArmReach;
      // 肩の前後位置と把持点Zのズレを解消しながら軽く前傾して確実にリーチ内へ収める
      const avgArmZ = (this.vLeftArmPos.z + this.vRightArmPos.z) * 0.5;
      const zErr = avgArmZ - ringMidZ;
      hipsZ = clamp(hipsZ - zErr * 0.45, -0.14, 0.06);
      torsoLean = clamp(torsoLean + excess * 1.45 + 0.025, 0.14, 0.52);
      hipsPitch = clamp(hipsPitch + excess * 0.65 + 0.012, 0.0, 0.22);
    }

    // 両脚：青いリング前縁から前外方へ自然に出し、こぎ動作に合わせて前後に振る
    const legExt = (forwardPhase + 1) * 0.5; // 0 (tuck) .. 1 (extend)
    const ankleY = -0.15 + legExt * 0.24;
    const ankleZ = 0.26 + legExt * 0.26;
    const solePitch = -0.28 + legExt * 0.52;

    this.computeHipPositions();
    this.vLeftTarget.set(0.125, ankleY, ankleZ);
    this.vRightTarget.set(-0.125, ankleY, ankleZ);
    this.vPole.set(0.20, 0.42, 0.88).normalize();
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
      0.08,
    );
    this.vPole.set(-0.20, 0.42, 0.88).normalize();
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
      -0.08,
    );

    // 両腕：青いリング縁の上面を掌で上からしっかり握る 2関節解析 IK（肘は外側〜やや後方）
    this.solveArmForRingGrip(
      this.leftShoulder,
      this.leftArm,
      this.leftForeArm,
      this.leftHand,
      this.leftUpperArmLen,
      this.leftForeArmLen,
      this.vLeftHandTarget,
      this.vLeftRopeAxis,
      false,
      this.vLeftShoulderPos,
      this.qLeftShoulder,
      this.vLeftArmPos,
    );
    this.solveArmForRingGrip(
      this.rightShoulder,
      this.rightArm,
      this.rightForeArm,
      this.rightHand,
      this.rightUpperArmLen,
      this.rightForeArmLen,
      this.vRightHandTarget,
      this.vRightRopeAxis,
      true,
      this.vRightShoulderPos,
      this.qRightShoulder,
      this.vRightArmPos,
    );

    // 左右30指ボーンを青いリングチューブのフチへ上から包み込むように握り込む
    this.applyRingGripFingers(this.leftFingers, 1);
    this.applyRingGripFingers(this.rightFingers, -1);
  }

  /**
   * PHASE 5-F3c-FIX1: すべり台階段登り中の Hips ルート高さ＆足裏接地補正。
   * RunningUpStairs クリップの +0.34m 周期上昇を打ち消しつつ、実骨格の最低足裏位置を計測して
   * つま先・踵の踏面めり込み（旧 hipsY=0.72 での -7.4cm 沈み込み）をゼロ化する。
   */
  public applySlideClimbPose(): void {
    if (!this.hips) return;
    this.hips.position.z = 0.0;
    const lowestFootY = this.computeCurrentLowestSoleY();
    if (Number.isFinite(lowestFootY)) {
      const adjustedY = this.hips.position.y - lowestFootY;
      this.hips.position.y = clamp(adjustedY, 0.69, 0.86);
    } else {
      this.hips.position.y = 0.78;
    }
    if (this.spine1) {
      this.eScratch.set(0.12, 0, 0, 'YXZ');
      this.qDelta.setFromEuler(this.eScratch);
      this.spine1.quaternion.multiply(this.qDelta);
    }
  }

  /**
   * PHASE 5-F3c-FIX1: すべり台滑走・着座・立ち上がり共通ポーズ（実シュート表面密着＆全身ボーン補間対応）。
   * - `sitBlend < 1` のときは AnimationMixer 直後の立位ボーン姿勢をスナップショットし、
   *   滑らかな全身ボーン補間（slide_sit_down: 0->1 / slide_land: 1->0）でワープ・瞬間切替を根絶する。
   * - `hipsY=0.105, hipsZ=-0.04, ankleY=0.098, ankleZ=0.515, solePitch=-1.25` により
   *   お尻とかかとが実シュート表面へ浮かず貫通せず密着する。
   */
  public applySlideDownPose(
    boost01: number,
    speedNorm: number,
    slopeRad = 0,
    sitBlend = 1,
  ): void {
    if (!this.hips) return;

    const blend = clamp(Number.isFinite(sitBlend) ? sitBlend : 1, 0, 1);
    if (blend <= 0.001) return;

    // 補間中は現在のミキサー立位姿勢（Hips位置＋全制御ボーン回転）を事前確保バッファへ退避
    const useBlend = blend < 0.999;
    if (useBlend) {
      this.blendSrcHipsPos.copy(this.hips.position);
      for (let i = 0; i < this.restStates.length; i += 1) {
        this.blendSrcQuats[i].copy(this.restStates[i].bone.quaternion);
      }
    }

    const b = clamp(Number.isFinite(boost01) ? boost01 : 0, 0, 1);
    const spd = clamp(Number.isFinite(speedNorm) ? speedNorm : 0, 0, 1);
    const slope = clamp(Number.isFinite(slopeRad) ? slopeRad : 0, 0, 0.75);

    const hipsY = 0.105;
    const hipsZ = -0.04;
    const hipsPitch = -0.10 - slope * 0.14 + b * 0.10;
    this.vHipsPos.set(0, hipsY, hipsZ);
    this.eScratch.set(hipsPitch, 0, 0, 'YXZ');
    this.qHips.setFromEuler(this.eScratch);
    this.hips.position.copy(this.vHipsPos);
    this.hips.quaternion.copy(this.qHips);

    // ルートが実斜面の slopeRad 分だけ前傾するのに合わせ、上体を自然に起こしてリラックスバランス
    const torsoLean = -0.14 - slope * 0.44 + b * 0.22 - spd * 0.05;
    this.applyTorsoChain(
      torsoLean,
      0,
      0,
      -(hipsPitch + torsoLean) * 0.45 + 0.08,
      0,
      0,
    );

    // 両脚を実シュート表面へ密着（かかと接地・つま先上向き solePitch = -1.25）
    this.computeHipPositions();
    this.vLeftTarget.set(0.105, 0.098, 0.515);
    this.vRightTarget.set(-0.105, 0.098, 0.515);
    this.vPole.set(0.10, 0.65, 0.75).normalize();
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
      -1.25,
      0.04,
    );
    this.vPole.set(-0.10, 0.65, 0.75).normalize();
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
      -1.25,
      -0.04,
    );

    // 両腕：滑走スピードに合わせて自然にバランス（加速時はコンパクトに抱える）
    const armSpread = 0.30 + spd * 0.11 - b * 0.12;
    const armLiftY = 0.36 + spd * 0.09 - b * 0.05;
    const armFwdZ = 0.15 + b * 0.14;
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

    // 指ボーンはリラックス状態へ戻す（ブランコ握り込みの残留防止）
    this.restoreRelaxedFingers(this.leftFingers);
    this.restoreRelaxedFingers(this.rightFingers);

    // 立位⇔座位の滑らかな全身ボーン補間
    if (useBlend) {
      this.hips.position.lerpVectors(this.blendSrcHipsPos, this.vHipsPos, blend);
      for (let i = 0; i < this.restStates.length; i += 1) {
        const bone = this.restStates[i].bone;
        this.qDelta.copy(bone.quaternion);
        bone.quaternion.copy(this.blendSrcQuats[i]).slerp(this.qDelta, blend);
      }
    }
  }

  /**
   * PHASE 5-FIX5c: スプリング木馬の中央サドル跨がり騎乗＆ゆらし姿勢
   * - 頭の上ではなく中央サドル上面（前向き）へしっかりまたがり、両脚は実測胴体半幅の外側を通って足置き付近へ収める。
   * - 両手は riderPivot.matrixWorld から変換された首元／持ち手ハンドル実座標へ
   *   2関節解析 IK（掌中心オフセット逆算＋リーチ自動調整）＋全30指ボーン握り込みで密着把持する。
   */
  public applySpringRiderPose(
    rockAngleRad: number,
    rockVelRadSec: number,
    sideSwayRad: number,
    pumpSignal: number,
    leftHandleLocal?: THREE.Vector3,
    rightHandleLocal?: THREE.Vector3,
    leftFootLocal?: THREE.Vector3,
    rightFootLocal?: THREE.Vector3,
    saddleHalfWidth = 0.14,
  ): void {
    if (!this.hips) return;

    const safeRock = Number.isFinite(rockAngleRad) ? rockAngleRad : 0;
    const safeVel = Number.isFinite(rockVelRadSec) ? rockVelRadSec : 0;
    const safeSway = Number.isFinite(sideSwayRad) ? sideSwayRad : 0;
    const safePump = Number.isFinite(pumpSignal) ? pumpSignal : 0;
    const bodyHalfW = clamp(Number.isFinite(saddleHalfWidth) ? saddleHalfWidth : 0.14, 0.08, 0.25);

    const isLeftHandleValid =
      leftHandleLocal !== undefined &&
      Number.isFinite(leftHandleLocal.x) &&
      Number.isFinite(leftHandleLocal.y) &&
      Number.isFinite(leftHandleLocal.z) &&
      leftHandleLocal.x > 0.06 &&
      leftHandleLocal.x < 0.48 &&
      leftHandleLocal.y > 0.10 &&
      leftHandleLocal.y < 0.72 &&
      leftHandleLocal.z > 0.08 &&
      leftHandleLocal.z < 0.62;
    if (isLeftHandleValid && leftHandleLocal) {
      this.vLeftHandTarget.copy(leftHandleLocal);
    } else {
      this.vLeftHandTarget.set(0.175, 0.34, 0.30);
    }

    const isRightHandleValid =
      rightHandleLocal !== undefined &&
      Number.isFinite(rightHandleLocal.x) &&
      Number.isFinite(rightHandleLocal.y) &&
      Number.isFinite(rightHandleLocal.z) &&
      rightHandleLocal.x < -0.06 &&
      rightHandleLocal.x > -0.48 &&
      rightHandleLocal.y > 0.10 &&
      rightHandleLocal.y < 0.72 &&
      rightHandleLocal.z > 0.08 &&
      rightHandleLocal.z < 0.62;
    if (isRightHandleValid && rightHandleLocal) {
      this.vRightHandTarget.copy(rightHandleLocal);
    } else {
      this.vRightHandTarget.set(-0.175, 0.34, 0.30);
    }

    const bounce = clamp(safeRock * 1.4 + safeVel * 0.12 + safePump * 0.35, -1, 1);
    const hipsY = 0.122;
    let hipsZ = -0.015;
    let hipsPitch = 0.08 + bounce * 0.07;
    const hipsRoll = safeSway * 0.28;
    let torsoLean = 0.18 + bounce * 0.14;
    const torsoRoll = safeSway * 0.35;

    const maxArmReach =
      Math.min(
        this.leftUpperArmLen + this.leftForeArmLen,
        this.rightUpperArmLen + this.rightForeArmLen,
      ) * 0.975;

    // 大きく揺れても両手が木馬ハンドルから離れないよう上体前傾を軽量自動調整（ゼロアロケーション）
    for (let iter = 0; iter < 6; iter += 1) {
      this.vHipsPos.set(0, hipsY, hipsZ);
      this.eScratch.set(hipsPitch, 0, hipsRoll, 'YXZ');
      this.qHips.setFromEuler(this.eScratch);
      this.hips.position.copy(this.vHipsPos);
      this.hips.quaternion.copy(this.qHips);

      this.applyTorsoChain(
        torsoLean,
        0,
        torsoRoll,
        -(hipsPitch + torsoLean) * 0.65,
        -safeSway * 0.22,
        -torsoRoll * 0.45,
      );

      const leftDist = this.estimateShoulderToHandleWristDist(
        this.leftShoulder,
        this.leftArm,
        this.vLeftHandTarget,
        false,
        this.vLeftShoulderPos,
        this.qLeftShoulder,
        this.vLeftArmPos,
      );
      const rightDist = this.estimateShoulderToHandleWristDist(
        this.rightShoulder,
        this.rightArm,
        this.vRightHandTarget,
        true,
        this.vRightShoulderPos,
        this.qRightShoulder,
        this.vRightArmPos,
      );
      const worstDist = Math.max(leftDist, rightDist);
      if (worstDist <= maxArmReach) {
        break;
      }

      const excess = worstDist - maxArmReach;
      torsoLean = clamp(torsoLean + excess * 2.0 + 0.035, 0.06, 0.56);
      hipsPitch = clamp(hipsPitch + excess * 0.7 + 0.015, 0.0, 0.26);
      hipsZ = clamp(hipsZ + excess * 0.22, -0.04, 0.05);
    }

    // 両脚：木馬の胴体（実測半幅）を左右から自然にまたぎ、足元を足置き付近へ収める
    this.computeHipPositions();
    const minFootLat = Math.max(0.185, bodyHalfW + 0.065);
    const footLift = Math.max(0, -safeRock) * 0.045;
    if (
      leftFootLocal &&
      Number.isFinite(leftFootLocal.x) &&
      Number.isFinite(leftFootLocal.y) &&
      Number.isFinite(leftFootLocal.z)
    ) {
      this.vLeftTarget.set(
        clamp(leftFootLocal.x, minFootLat, 0.30),
        clamp(leftFootLocal.y + footLift, -0.34, -0.10),
        clamp(leftFootLocal.z, -0.06, 0.24),
      );
    } else {
      this.vLeftTarget.set(clamp(minFootLat + 0.015, 0.20, 0.28), -0.24 + footLift, 0.08);
    }
    if (
      rightFootLocal &&
      Number.isFinite(rightFootLocal.x) &&
      Number.isFinite(rightFootLocal.y) &&
      Number.isFinite(rightFootLocal.z)
    ) {
      this.vRightTarget.set(
        clamp(rightFootLocal.x, -0.30, -minFootLat),
        clamp(rightFootLocal.y + footLift, -0.34, -0.10),
        clamp(rightFootLocal.z, -0.06, 0.24),
      );
    } else {
      this.vRightTarget.set(-clamp(minFootLat + 0.015, 0.20, 0.28), -0.24 + footLift, 0.08);
    }

    // 膝を外側前向きへ張り出し、太もも・すねの木馬胴体めり込みを防止
    this.vPole.set(0.54, 0.22, 0.81).normalize();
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
      0.08,
      0.14,
    );
    this.vPole.set(-0.54, 0.22, 0.81).normalize();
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
      0.08,
      -0.14,
    );

    // 両腕：木馬前方の持ち手ハンドル／首元を 2関節解析 IK（掌中心逆算）＋30指ボーン握り込みでしっかり把持
    this.solveArmForHandleGrip(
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
    this.solveArmForHandleGrip(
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

    this.applyRopeGripFingers(this.leftFingers, 1);
    this.applyRopeGripFingers(this.rightFingers, -1);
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
    if (!arm || !foreArm) return;

    const sideSign = isRight ? -1 : 1;
    if (shoulder) {
      const restQ = this.restQuatMap.get(shoulder);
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
    } else {
      outShoulderPos.copy(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2);
    }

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

  /**
   * PHASE 5-FIX5c: 青いリング縁のチューブ上面を掌で上から握る手首回転と、
   * 掌中心オフセット (0, +0.068, +0.022) 逆算による手首IK目標位置を算出する。
   * - player.glb の Hand 座標系: +Y=手首→指先、+Z=掌法線、左手 -X=親指側 / 右手 +X=親指側
   * - ringTangent はリング中心から外側向き接線（左手 +X 側、右手 -X 側）
   */
  private computeHandTargetForRingRim(
    gripPos: THREE.Vector3,
    ringTangent: THREE.Vector3,
    isRight: boolean,
    outHandQuat: THREE.Quaternion,
    outWristTarget: THREE.Vector3,
  ): void {
    // 親指が内側（太もも側）、小指が外側（リング外縁側）になるよう X 軸をリング接線へ整列
    this.vXAxis.copy(ringTangent).multiplyScalar(isRight ? -1 : 1);
    if (this.vXAxis.lengthSq() < 1e-6) {
      this.vXAxis.set(1, 0, 0);
    } else {
      this.vXAxis.normalize();
    }

    // 掌法線 (+Z) は青いリング上面〜内側縁を押さえる自然な斜め下向き（手首が不自然に90°折れず前腕から滑らかに繋がる）
    this.vZAxis.set(0, -0.68, -0.73);
    const dotZX = this.vZAxis.dot(this.vXAxis);
    this.vZAxis.addScaledVector(this.vXAxis, -dotZX);
    if (this.vZAxis.lengthSq() < 1e-5) {
      this.vZAxis.set(0, -1, 0);
    } else {
      this.vZAxis.normalize();
    }

    // 手首→指先 (+Y) = Z × X（下前外方へ伸び、青いリングチューブのフチを上から包み込む）
    this.vYAxis.crossVectors(this.vZAxis, this.vXAxis).normalize();
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    outHandQuat.setFromRotationMatrix(this.mBasis);

    // 掌中心 (0, +0.068, +0.022) が青いリング上面 gripPos と厳密一致するよう手首目標位置を逆算
    this.vPalmOffset
      .set(0, PALM_CENTER_LOCAL_Y, PALM_CENTER_LOCAL_Z)
      .applyQuaternion(outHandQuat);
    outWristTarget.subVectors(gripPos, this.vPalmOffset);
  }

  private estimateShoulderToRingWristDist(
    shoulder: THREE.Object3D | null,
    arm: THREE.Object3D | null,
    gripPos: THREE.Vector3,
    ringTangent: THREE.Vector3,
    isRight: boolean,
    outShoulderPos: THREE.Vector3,
    outShoulderQuat: THREE.Quaternion,
    outArmPos: THREE.Vector3,
  ): number {
    if (!arm) return 0;
    if (shoulder) {
      const restQ = this.restQuatMap.get(shoulder);
      // 青いリング縁へ自然に手を下ろすため鎖骨をリラックスして下げる (+X 回転が左右とも肩下げ方向)
      this.eScratch.set(0.32, 0, 0, 'XYZ');
      this.qDelta.setFromEuler(this.eScratch);
      if (restQ) {
        shoulder.quaternion.copy(restQ).multiply(this.qDelta);
      }
      outShoulderPos
        .copy(shoulder.position)
        .applyQuaternion(this.qSpine2)
        .add(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2).multiply(shoulder.quaternion);
    } else {
      outShoulderPos.copy(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2);
    }
    outArmPos
      .copy(arm.position)
      .applyQuaternion(outShoulderQuat)
      .add(outShoulderPos);

    this.computeHandTargetForRingRim(
      gripPos,
      ringTangent,
      isRight,
      this.qHandTarget,
      this.vWristTarget,
    );
    return outArmPos.distanceTo(this.vWristTarget);
  }

  /**
   * PHASE 5-FIX5c: バスケットブランコ青いリング縁把持専用 2関節解析 IK。
   * - 掌中心オフセット (0, +0.068, +0.022) 逆算＋肘外側〜やや後方ポールベクトル (±0.72, -0.25, -0.65)
   */
  private solveArmForRingGrip(
    shoulder: THREE.Object3D | null,
    arm: THREE.Object3D | null,
    foreArm: THREE.Object3D | null,
    hand: THREE.Object3D | null,
    upperLen: number,
    foreLen: number,
    gripPos: THREE.Vector3,
    ringTangent: THREE.Vector3,
    isRight: boolean,
    outShoulderPos: THREE.Vector3,
    outShoulderQuat: THREE.Quaternion,
    outArmPos: THREE.Vector3,
  ): void {
    if (!arm || !foreArm) return;

    const sideSign = isRight ? -1 : 1;
    if (shoulder) {
      const restQ = this.restQuatMap.get(shoulder);
      this.eScratch.set(0.32, 0, 0, 'XYZ');
      this.qDelta.setFromEuler(this.eScratch);
      if (restQ) {
        shoulder.quaternion.copy(restQ).multiply(this.qDelta);
      }
      outShoulderPos
        .copy(shoulder.position)
        .applyQuaternion(this.qSpine2)
        .add(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2).multiply(shoulder.quaternion);
    } else {
      outShoulderPos.copy(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2);
    }
    outArmPos
      .copy(arm.position)
      .applyQuaternion(outShoulderQuat)
      .add(outShoulderPos);

    this.computeHandTargetForRingRim(
      gripPos,
      ringTangent,
      isRight,
      this.qHandTarget,
      this.vWristTarget,
    );

    // 肘が外側〜やや後方へ自然に曲がるポールベクトル
    this.vPole.set(sideSign * 0.72, -0.25, -0.65).normalize();
    if (
      !this.solveTwoBoneGeometry(
        outArmPos,
        this.vWristTarget,
        upperLen,
        foreLen,
        this.vPole,
      )
    ) {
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
      this.qParentInv.copy(foreArmWorldQuat).invert();
      hand.quaternion.copy(this.qParentInv).multiply(this.qHandTarget);
    }
  }

  /** PHASE 5-FIX5c: 左右30指ボーンを青いリングチューブのフチへ上からしっかり握り込ませる */
  private applyRingGripFingers(fingers: FingerChainBones, sideSign: 1 | -1): void {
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

    // 親指：リング内側縁へ対向させてしっかりホールド
    applyCurl(fingers.thumb1, 0.30, sideSign * 0.22, sideSign * 0.18);
    applyCurl(fingers.thumb2, 0.22, -sideSign * 0.14, -sideSign * 0.68);
    applyCurl(fingers.thumb3, 0.12, -sideSign * 0.08, -sideSign * 0.44);

    // 人差し指〜小指：太めのクッション付き青いリングチューブを上から包み込む握り
    const curl4 = (
      b1: THREE.Object3D | null,
      b2: THREE.Object3D | null,
      b3: THREE.Object3D | null,
      splayZ: number,
    ): void => {
      applyCurl(b1, 0.94, 0, splayZ);
      applyCurl(b2, 1.06, 0, splayZ * 0.5);
      applyCurl(b3, 0.72, 0, 0);
    };
    curl4(fingers.index1, fingers.index2, fingers.index3, -sideSign * 0.06);
    curl4(fingers.middle1, fingers.middle2, fingers.middle3, -sideSign * 0.04);
    curl4(fingers.ring1, fingers.ring2, fingers.ring3, -sideSign * 0.02);
    curl4(fingers.pinky1, fingers.pinky2, fingers.pinky3, -sideSign * 0.05);
  }

  /**
   * PHASE 5-FIX5c: スプリング木馬の持ち手ハンドル（水平バー）把持用の手首回転＆手首目標位置算出。
   */
  private computeHandTargetForHandlebar(
    gripPos: THREE.Vector3,
    isRight: boolean,
    outHandQuat: THREE.Quaternion,
    outWristTarget: THREE.Vector3,
  ): void {
    const sideSign = isRight ? -1 : 1;
    // 左右とも親指が内側、小指が外側（左手 -X=親指→内側(-X)、右手 +X=親指→内側(+X) => 両手とも +X=(+1,0,0)）
    this.vXAxis.set(1, 0, -sideSign * 0.14).normalize();
    this.vYAxis.set(-sideSign * 0.08, 0.22, 0.97).normalize();
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    this.vYAxis.crossVectors(this.vZAxis, this.vXAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    outHandQuat.setFromRotationMatrix(this.mBasis);

    this.vPalmOffset
      .set(0, PALM_CENTER_LOCAL_Y, PALM_CENTER_LOCAL_Z)
      .applyQuaternion(outHandQuat);
    outWristTarget.subVectors(gripPos, this.vPalmOffset);
  }

  private estimateShoulderToHandleWristDist(
    shoulder: THREE.Object3D | null,
    arm: THREE.Object3D | null,
    gripPos: THREE.Vector3,
    isRight: boolean,
    outShoulderPos: THREE.Vector3,
    outShoulderQuat: THREE.Quaternion,
    outArmPos: THREE.Vector3,
  ): number {
    if (!arm) return 0;
    const sideSign = isRight ? -1 : 1;
    if (shoulder) {
      const restQ = this.restQuatMap.get(shoulder);
      this.eScratch.set(0.06, sideSign * 0.08, sideSign * 0.06, 'XYZ');
      this.qDelta.setFromEuler(this.eScratch);
      if (restQ) {
        shoulder.quaternion.copy(restQ).multiply(this.qDelta);
      }
      outShoulderPos
        .copy(shoulder.position)
        .applyQuaternion(this.qSpine2)
        .add(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2).multiply(shoulder.quaternion);
    } else {
      outShoulderPos.copy(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2);
    }
    outArmPos
      .copy(arm.position)
      .applyQuaternion(outShoulderQuat)
      .add(outShoulderPos);

    this.computeHandTargetForHandlebar(
      gripPos,
      isRight,
      this.qHandTarget,
      this.vWristTarget,
    );
    return outArmPos.distanceTo(this.vWristTarget);
  }

  /** PHASE 5-FIX5c: スプリング木馬の持ち手ハンドル把持専用 2関節解析 IK */
  private solveArmForHandleGrip(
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
    if (!arm || !foreArm) return;

    const sideSign = isRight ? -1 : 1;
    if (shoulder) {
      const restQ = this.restQuatMap.get(shoulder);
      this.eScratch.set(0.06, sideSign * 0.08, sideSign * 0.06, 'XYZ');
      this.qDelta.setFromEuler(this.eScratch);
      if (restQ) {
        shoulder.quaternion.copy(restQ).multiply(this.qDelta);
      }
      outShoulderPos
        .copy(shoulder.position)
        .applyQuaternion(this.qSpine2)
        .add(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2).multiply(shoulder.quaternion);
    } else {
      outShoulderPos.copy(this.vSpine2Pos);
      outShoulderQuat.copy(this.qSpine2);
    }
    outArmPos
      .copy(arm.position)
      .applyQuaternion(outShoulderQuat)
      .add(outShoulderPos);

    this.computeHandTargetForHandlebar(
      gripPos,
      isRight,
      this.qHandTarget,
      this.vWristTarget,
    );

    this.vPole.set(sideSign * 0.62, -0.68, -0.32).normalize();
    if (
      !this.solveTwoBoneGeometry(
        outArmPos,
        this.vWristTarget,
        upperLen,
        foreLen,
        this.vPole,
      )
    ) {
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
      this.qParentInv.copy(foreArmWorldQuat).invert();
      hand.quaternion.copy(this.qParentInv).multiply(this.qHandTarget);
    }
  }

  /** PHASE 5-F3c-FIX1: 左右指ボーン（Thumb〜Pinky）をロープへしっかり握り込ませる */
  private applyRopeGripFingers(fingers: FingerChainBones, sideSign: 1 | -1): void {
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

    // 親指：反対側からロープを抱え込む対向握り（Driving クリップ実測符号準拠）
    applyCurl(fingers.thumb1, 0.36, sideSign * 0.24, sideSign * 0.22);
    applyCurl(fingers.thumb2, 0.26, -sideSign * 0.16, -sideSign * 0.88);
    applyCurl(fingers.thumb3, 0.14, -sideSign * 0.1, -sideSign * 0.56);

    // 人差し指〜小指：+X 回転で掌側 (+Z) へしっかり巻き付ける
    const curl4 = (
      b1: THREE.Object3D | null,
      b2: THREE.Object3D | null,
      b3: THREE.Object3D | null,
      splayZ: number,
    ): void => {
      applyCurl(b1, 1.24, 0, splayZ);
      applyCurl(b2, 1.32, 0, splayZ * 0.5);
      applyCurl(b3, 0.86, 0, 0);
    };
    curl4(fingers.index1, fingers.index2, fingers.index3, -sideSign * 0.08);
    curl4(fingers.middle1, fingers.middle2, fingers.middle3, -sideSign * 0.05);
    curl4(fingers.ring1, fingers.ring2, fingers.ring3, -sideSign * 0.03);
    curl4(fingers.pinky1, fingers.pinky2, fingers.pinky3, -sideSign * 0.06);
  }

  private restoreRelaxedFingers(fingers: FingerChainBones): void {
    const restoreOne = (bone: THREE.Object3D | null): void => {
      if (!bone) return;
      const restQ = this.restQuatMap.get(bone);
      if (restQ) bone.quaternion.copy(restQ);
    };
    restoreOne(fingers.thumb1);
    restoreOne(fingers.thumb2);
    restoreOne(fingers.thumb3);
    restoreOne(fingers.index1);
    restoreOne(fingers.index2);
    restoreOne(fingers.index3);
    restoreOne(fingers.middle1);
    restoreOne(fingers.middle2);
    restoreOne(fingers.middle3);
    restoreOne(fingers.ring1);
    restoreOne(fingers.ring2);
    restoreOne(fingers.ring3);
    restoreOne(fingers.pinky1);
    restoreOne(fingers.pinky2);
    restoreOne(fingers.pinky3);
  }

  /**
   * 階段登り時の現在アニメフレームにおける左右足裏の最低 Y（player.root ローカル）を
   * ゼロアロケーション FK で算出する。
   */
  private computeCurrentLowestSoleY(): number {
    if (!this.hips) return NaN;
    let lowestY = Infinity;

    const evalLeg = (
      upLeg: THREE.Object3D | null,
      leg: THREE.Object3D | null,
      foot: THREE.Object3D | null,
      toe: THREE.Object3D | null,
    ): void => {
      if (!upLeg || !leg || !foot || !this.hips) return;
      this.vChainPos.copy(this.hips.position);
      this.qChain.copy(this.hips.quaternion);

      this.vTmp.copy(upLeg.position).applyQuaternion(this.qChain);
      this.vChainPos.add(this.vTmp);
      this.qChain.multiply(upLeg.quaternion);

      this.vTmp.copy(leg.position).applyQuaternion(this.qChain);
      this.vChainPos.add(this.vTmp);
      this.qChain.multiply(leg.quaternion);

      this.vTmp.copy(foot.position).applyQuaternion(this.qChain);
      this.vChainPos.add(this.vTmp);
      this.qChain.multiply(foot.quaternion);

      // 踵底面目安（足首より約 0.118m 下）
      const heelBottomY = this.vChainPos.y - 0.118;
      if (heelBottomY < lowestY) lowestY = heelBottomY;

      if (toe) {
        this.vTmp.copy(toe.position).applyQuaternion(this.qChain);
        this.vChainPos.add(this.vTmp);
        // つま先底面目安
        const toeBottomY = this.vChainPos.y - 0.008;
        if (toeBottomY < lowestY) lowestY = toeBottomY;
      }
    };

    evalLeg(this.leftUpLeg, this.leftLeg, this.leftFoot, this.leftToeBase);
    evalLeg(this.rightUpLeg, this.rightLeg, this.rightFoot, this.rightToeBase);
    return lowestY;
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
