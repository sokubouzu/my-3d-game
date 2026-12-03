import * as THREE from 'three';
import type { BicycleRideState } from '../vehicle/vehicleController';
import { createNormalizedBoneLookup } from './playerModel';

interface BoneRestState {
  bone: THREE.Object3D;
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
}

// 実測 player.glb (Boy01, 身長 1.70m) および retro__bike_opt.glb (サドル天端 Y=0.953, Z=-0.245) 基準定数
// PHASE 5-FIX5a: 下死点(BDC)でも脚長(0.597m)内で足裏がペダル上面へ厳密追従するよう座面着座高を微調整
const SEAT_HIPS_Y = 0.908;
const SEAT_HIPS_Z = -0.205;
const STOP_HIPS_X = 0.055;
const STOP_HIPS_Y = 0.745;
const STOP_HIPS_Z = -0.115;
const REV_HIPS_Y = 0.735;
const REV_HIPS_Z = -0.12;

const PEDAL_SURFACE_OFFSET_Y = 0.018;
const ANKLE_TO_SOLE_Y = 0.124;
const ANKLE_TO_BALL_Z = 0.082;
const BIND_FOOT_PITCH_RAD = Math.atan2(0.74, 0.67); // ~0.835 rad (足裏水平時の Mixamo Foot +Y 傾き)
const WRIST_TO_GRIP_OFFSET_Z = 0.068; // 手首ボーン中心からグリップを握る掌中心までの距離 (m)
const WRIST_TO_GRIP_OFFSET_X = 0.014;
const WRIST_TO_GRIP_OFFSET_Y = 0.012;

const DEFAULT_BB_Y = 0.254;
const DEFAULT_BB_Z = -0.0785;
const DEFAULT_CRANK_RADIUS = 0.137;

/**
 * PHASE 5-F3b: 自転車乗車中のライダー（player.glb）のリアルな姿勢＆ペダリング制御モジュール。
 * - AnimationMixer.update() 直後に適用し、既存クリップに上書きされない確実な2関節解析IK制御を行う。
 * - 前進ペダリング（左右交互のクランク追従＋微細な腰・上体揺れ）、惰性走行（ペダル静止）、
 *   停止・極低速時の片足地面つき（左足接地＋右足ペダル待機）、足蹴り後退、ハンドル切れ角への両腕＆視線追従に対応。
 * - 毎フレームのヒープ確保ゼロ（全スクラッチを事前確保）、降車時 reset() で全ボーンを完全復元。
 */
export class BicycleRiderPoseController {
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

  // player.glb 実測セグメント長（コンストラクタでボーン位置から自動取得）
  private readonly leftThighLen: number;
  private readonly leftShinLen: number;
  private readonly rightThighLen: number;
  private readonly rightShinLen: number;
  private readonly leftUpperArmLen: number;
  private readonly leftForeArmLen: number;
  private readonly rightUpperArmLen: number;
  private readonly rightForeArmLen: number;

  private pedalMotionAmp = 0;

  // ゼロアロケーション用スクラッチ群
  private readonly vLeftPedal = new THREE.Vector3();
  private readonly vRightPedal = new THREE.Vector3();
  private readonly vLeftGrip = new THREE.Vector3();
  private readonly vRightGrip = new THREE.Vector3();
  private readonly vLeftAnkleTarget = new THREE.Vector3();
  private readonly vRightAnkleTarget = new THREE.Vector3();
  private readonly vGroundAnkle = new THREE.Vector3();
  private readonly vLeftWristTarget = new THREE.Vector3();
  private readonly vRightWristTarget = new THREE.Vector3();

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

    // 任意ボーン（背骨・首・頭・鎖骨・手首・足首：一部欠損しても全身IKはスキップしない）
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
    this.rightFoot = bones.find('RightFoot');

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

  /** 降車時・リセット時に全制御ボーンの姿勢・Hips 位置をバインド状態へ安全復元する */
  public reset(): void {
    this.pedalMotionAmp = 0;
    for (let i = 0; i < this.restStates.length; i += 1) {
      const entry = this.restStates[i];
      entry.bone.position.copy(entry.restPos);
      entry.bone.quaternion.copy(entry.restQuat);
    }
  }

  /**
   * AnimationMixer.update() 直後に呼び出し、自転車の現在状態（クランク角・舵角・速度・停止片足・後退）へ
   * ライダー全身の姿勢を滑らかに同期させる（ゼロアロケーション）。
   */
  public apply(state: BicycleRideState, dt: number): void {
    if (!this.hips) return;

    const clampedDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.05) : 0;
    const stopBlend = clamp01(Number.isFinite(state.stopFootBlend) ? state.stopFootBlend : 0);
    const revBlend = clamp01(Number.isFinite(state.reverseBlend) ? state.reverseBlend : 0);
    const stopOnly = stopBlend * (1 - revBlend);
    const crankAngleRad = Number.isFinite(state.crankAngleRad) ? state.crankAngleRad : 0;
    const steerAngleRad = Number.isFinite(state.steerAngleRad) ? state.steerAngleRad : 0;

    // 1. ペダル・ハンドルグリップの最新 3D 座標（bodyGroup = player.root ローカル空間）を算出
    const rig = state.crankRig;
    const bbY = rig ? rig.bottomBracket.y : DEFAULT_BB_Y;
    const bbZ = rig ? rig.bottomBracket.z : DEFAULT_BB_Z;
    const cosC = Math.cos(crankAngleRad);
    const sinC = Math.sin(crankAngleRad);

    if (rig) {
      const il = rig.initialLeftOffset;
      this.vLeftPedal.set(
        rig.bottomBracket.x + il.x,
        bbY + il.y * cosC - il.z * sinC,
        bbZ + il.y * sinC + il.z * cosC,
      );
      const ir = rig.initialRightOffset;
      this.vRightPedal.set(
        rig.bottomBracket.x + ir.x,
        bbY + ir.y * cosC - ir.z * sinC,
        bbZ + ir.y * sinC + ir.z * cosC,
      );

      // ハンドルグリップをヘッドチューブ軸（forkPivot）周りに steerAngleRad 回転
      const cosS = Math.cos(steerAngleRad);
      const sinS = Math.sin(steerAngleRad);
      const fp = rig.forkPivot;
      const dxL = rig.leftGrip.x - fp.x;
      const dzL = rig.leftGrip.z - fp.z;
      this.vLeftGrip.set(
        fp.x + dxL * cosS + dzL * sinS,
        rig.leftGrip.y,
        fp.z - dxL * sinS + dzL * cosS,
      );
      const dxR = rig.rightGrip.x - fp.x;
      const dzR = rig.rightGrip.z - fp.z;
      this.vRightGrip.set(
        fp.x + dxR * cosS + dzR * sinS,
        rig.rightGrip.y,
        fp.z - dxR * sinS + dzR * cosS,
      );
    } else {
      this.vLeftPedal.set(
        0.122,
        bbY + 0.11 * cosC + 0.0815 * sinC,
        bbZ + 0.11 * sinC - 0.0815 * cosC,
      );
      this.vRightPedal.set(
        -0.122,
        bbY - 0.11 * cosC - 0.0815 * sinC,
        bbZ - 0.11 * sinC + 0.0815 * cosC,
      );
      this.vLeftGrip.set(0.248, 1.098, 0.223);
      this.vRightGrip.set(-0.248, 1.095, 0.22);
    }

    // 2. ペダリングリズム強度（加速踏み込み中は活発、惰性走行・停止時は滑らかに 0 へ減衰）
    const targetPedalAmp =
      state.isPedaling && stopBlend < 0.5
        ? Math.min(1, 0.45 + (Math.max(0, state.speedMs) / 6.5) * 0.55)
        : 0;
    const ampRate = targetPedalAmp > this.pedalMotionAmp ? 7.5 : 5.2;
    this.pedalMotionAmp +=
      (targetPedalAmp - this.pedalMotionAmp) * Math.min(1, ampRate * clampedDt);
    if (this.pedalMotionAmp < 0.002 && targetPedalAmp === 0) {
      this.pedalMotionAmp = 0;
    }

    // 左ペダルが下死点側にあるほど +1、右ペダルが下死点側にあるほど -1
    const leftDownSignal = Math.max(
      -1,
      Math.min(1, (bbY - this.vLeftPedal.y) / DEFAULT_CRANK_RADIUS),
    );
    const pedalRock = leftDownSignal * this.pedalMotionAmp;

    // 3. 腰（Hips）の位置・傾き：着座ペダリング <-> 停止片足つき腰下げ <-> 足蹴り後退を滑らかに補間
    const stopTargetX = STOP_HIPS_X * (1 - revBlend);
    const stopTargetY = STOP_HIPS_Y * (1 - revBlend) + REV_HIPS_Y * revBlend;
    const stopTargetZ = STOP_HIPS_Z * (1 - revBlend) + REV_HIPS_Z * revBlend;

    const hipsX =
      stopTargetX * stopBlend +
      pedalRock * 0.011 * (1 - stopBlend) +
      Math.sin(state.reverseCycleRad) * 0.012 * revBlend;
    const hipsY =
      SEAT_HIPS_Y * (1 - stopBlend) +
      stopTargetY * stopBlend +
      Math.abs(pedalRock) * 0.006 * (1 - stopBlend);
    const hipsZ = SEAT_HIPS_Z * (1 - stopBlend) + stopTargetZ * stopBlend;

    const hipsPitch = 0.14 * (1 - stopBlend) + 0.05 * stopBlend;
    const hipsYaw = 0.05 * stopOnly + state.steerAngleRad * 0.05;
    const hipsRoll = -pedalRock * 0.055 * (1 - stopBlend) - 0.04 * stopOnly;

    this.vHipsPos.set(hipsX, hipsY, hipsZ);
    this.eScratch.set(hipsPitch, hipsYaw, hipsRoll, 'YXZ');
    this.qHips.setFromEuler(this.eScratch);
    this.hips.position.copy(this.vHipsPos);
    this.hips.quaternion.copy(this.qHips);

    // 4. 上体（Spine / Spine1 / Spine2）・首・頭の前傾・ペダル揺れ・ステアリング視線追従
    // 大きくハンドルを切った際は外側のグリップが前方へ伸びるため、実車同様に上体をわずかに前傾＆旋回側へひねって両手接地を維持
    const absSteer = Math.abs(state.steerAngleRad);
    const torsoLean = 0.22 * (1 - stopBlend) + 0.14 * stopBlend + absSteer * 0.18;
    const torsoRoll = pedalRock * 0.032 * (1 - stopBlend) + 0.04 * stopOnly;
    const torsoYaw =
      -pedalRock * 0.045 * (1 - stopBlend) + state.steerAngleRad * 0.48;

    this.applySpineBone(
      this.spine,
      this.vHipsPos,
      this.qHips,
      torsoLean * 0.34,
      torsoYaw * 0.25,
      torsoRoll * 0.35,
      this.vSpinePos,
      this.qSpine,
    );
    this.applySpineBone(
      this.spine1,
      this.vSpinePos,
      this.qSpine,
      torsoLean * 0.34,
      torsoYaw * 0.35,
      torsoRoll * 0.35,
      this.vSpine1Pos,
      this.qSpine1,
    );
    this.applySpineBone(
      this.spine2,
      this.vSpine1Pos,
      this.qSpine1,
      torsoLean * 0.32,
      torsoYaw * 0.4,
      torsoRoll * 0.3,
      this.vSpine2Pos,
      this.qSpine2,
    );

    // 首・頭は前傾分を打ち消して前方の道路を水平に注視し、ステアリング方向へ自然に視線を向ける
    const totalLeanPitch = hipsPitch + torsoLean;
    const lookYaw = state.steerAngleRad * 0.28;
    const horizonRoll = -state.leanRollRad * 0.35;
    this.applyRelativeAdditiveBone(
      this.neck,
      this.qSpine2,
      -totalLeanPitch * 0.44,
      lookYaw * 0.45,
      horizonRoll * 0.45,
      this.qNeck,
    );
    this.applyRelativeAdditiveBone(
      this.head,
      this.qNeck,
      -totalLeanPitch * 0.46,
      lookYaw * 0.55,
      horizonRoll * 0.55,
      this.qHead,
    );

    // 5. 左右股関節（UpLeg）の現在ルート座標を算出し、両脚の2関節解析IKを適用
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

    // ペダル上の足首ターゲットを計算（上下死点に応じた自然な足首角：下死点でつま先やや下げ）
    const leftPedalPitch = this.computePedalAnkleTarget(
      this.vLeftPedal,
      bbY,
      this.pedalMotionAmp,
      this.vLeftAnkleTarget,
    );
    const rightPedalPitch = this.computePedalAnkleTarget(
      this.vRightPedal,
      bbY,
      this.pedalMotionAmp,
      this.vRightAnkleTarget,
    );

    let leftSolePitch = leftPedalPitch;
    let rightSolePitch = rightPedalPitch;
    let leftFootYaw = 0.03;
    let rightFootYaw = -0.03;

    // 停止片足つき（左足を Y_world=0 の地面へ降ろし、右足は右ペダルに載せたまま待機）＆後退足蹴り
    if (stopBlend > 0.001) {
      const gndXLeft = 0.245;
      const gndSoleYLeft = -gndXLeft * Math.tan(state.leanRollRad);
      const revPhaseL = state.reverseCycleRad;
      const revSinL = Math.sin(revPhaseL);
      const revCosL = Math.cos(revPhaseL);
      const revPushZLeft = -0.10 - revCosL * 0.105;
      const revLiftLeft = revSinL < 0 ? -revSinL * 0.055 : 0;

      const targetGroundZLeft = -0.095 * (1 - revBlend) + revPushZLeft * revBlend;
      const targetGroundYLeft =
        gndSoleYLeft + ANKLE_TO_SOLE_Y + revLiftLeft * revBlend;
      this.vGroundAnkle.set(gndXLeft, targetGroundYLeft, targetGroundZLeft);

      // ペダル <-> 地面の遷移中はペダルを跨ぐ微小な放物線リフトを加えて貫通を防止
      const arcLift = 4 * stopBlend * (1 - stopBlend) * 0.055;
      this.vLeftAnkleTarget.lerp(this.vGroundAnkle, stopBlend);
      this.vLeftAnkleTarget.y += arcLift;
      leftSolePitch =
        leftPedalPitch * (1 - stopBlend) +
        (revSinL < 0 ? 0.14 * revBlend : 0) * stopBlend;
      leftFootYaw = 0.03 * (1 - stopBlend) + 0.15 * stopBlend;

      // 後退時は右足も地面へ降ろし、左足と逆位相で交互に地面を蹴って下がる
      if (revBlend > 0.001) {
        const gndXRight = -0.24;
        const gndSoleYRight = -gndXRight * Math.tan(state.leanRollRad);
        const revPhaseR = state.reverseCycleRad + Math.PI;
        const revSinR = Math.sin(revPhaseR);
        const revCosR = Math.cos(revPhaseR);
        const revPushZRight = -0.10 - revCosR * 0.105;
        const revLiftRight = revSinR < 0 ? -revSinR * 0.055 : 0;

        this.vGroundAnkle.set(
          gndXRight,
          gndSoleYRight + ANKLE_TO_SOLE_Y + revLiftRight,
          revPushZRight,
        );
        const arcLiftR = 4 * revBlend * (1 - revBlend) * 0.05;
        this.vRightAnkleTarget.lerp(this.vGroundAnkle, revBlend);
        this.vRightAnkleTarget.y += arcLiftR;
        rightSolePitch =
          rightPedalPitch * (1 - revBlend) +
          (revSinR < 0 ? 0.14 : 0) * revBlend;
        rightFootYaw = -0.03 * (1 - revBlend) - 0.14 * revBlend;
      }
    }

    // 膝の向き（前方＋わずかに外開き：停止片足時は左膝を外側へ逃がしてフレーム干渉を回避）
    this.vPole.set(0.14 + 0.24 * stopBlend, 0.12, 1.0).normalize();
    this.solveLegIK(
      this.leftUpLeg,
      this.leftLeg,
      this.leftFoot,
      this.vLeftHipPos,
      this.vLeftAnkleTarget,
      this.leftThighLen,
      this.leftShinLen,
      this.qHips,
      this.vPole,
      leftSolePitch,
      leftFootYaw,
    );

    this.vPole.set(-0.14 - 0.22 * revBlend, 0.12, 1.0).normalize();
    this.solveLegIK(
      this.rightUpLeg,
      this.rightLeg,
      this.rightFoot,
      this.vRightHipPos,
      this.vRightAnkleTarget,
      this.rightThighLen,
      this.rightShinLen,
      this.qHips,
      this.vPole,
      rightSolePitch,
      rightFootYaw,
    );

    // 6. 肩（Shoulder）の自然な前方送り＋左右両腕の2関節解析IKでハンドルグリップへ精密追従
    this.updateShoulderAndArm(
      this.leftShoulder,
      this.leftArm,
      this.leftForeArm,
      this.leftHand,
      this.leftUpperArmLen,
      this.leftForeArmLen,
      this.vLeftGrip,
      false,
      state.steerAngleRad,
      this.vLeftShoulderPos,
      this.qLeftShoulder,
      this.vLeftArmPos,
      this.vLeftWristTarget,
    );
    this.updateShoulderAndArm(
      this.rightShoulder,
      this.rightArm,
      this.rightForeArm,
      this.rightHand,
      this.rightUpperArmLen,
      this.rightForeArmLen,
      this.vRightGrip,
      true,
      state.steerAngleRad,
      this.vRightShoulderPos,
      this.qRightShoulder,
      this.vRightArmPos,
      this.vRightWristTarget,
    );
  }

  private computePedalAnkleTarget(
    pedalPos: THREE.Vector3,
    bbY: number,
    pedalAmp: number,
    outAnkle: THREE.Vector3,
  ): number {
    const down01 = Math.max(
      -1,
      Math.min(1, (bbY - pedalPos.y) / DEFAULT_CRANK_RADIUS),
    );
    const activePitch = 0.08 + down01 * 0.17; // TDC: -0.09 rad, BDC: +0.25 rad
    const solePitch = 0.05 * (1 - pedalAmp) + activePitch * pedalAmp;
    const cosP = Math.cos(solePitch);
    const sinP = Math.sin(solePitch);
    const ankleOffsetY = ANKLE_TO_SOLE_Y * cosP + ANKLE_TO_BALL_Z * sinP;
    const ankleOffsetZ = ANKLE_TO_BALL_Z * cosP - ANKLE_TO_SOLE_Y * sinP;
    outAnkle.set(
      pedalPos.x,
      pedalPos.y + PEDAL_SURFACE_OFFSET_Y + ankleOffsetY,
      pedalPos.z - ankleOffsetZ,
    );
    return solePitch;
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

    // ポール方向からボーン軸成分を射影除去して曲げ平面内の直交軸を算出
    const dotPole = poleDir.dot(this.vDir);
    this.vBendAxis.copy(poleDir).addScaledVector(this.vDir, -dotPole);
    if (this.vBendAxis.lengthSq() < 1e-6) {
      this.vBendAxis.set(0, 0, 1);
      const fallbackDot = this.vBendAxis.dot(this.vDir);
      this.vBendAxis.addScaledVector(this.vDir, -fallbackDot);
    }
    this.vBendAxis.normalize();

    // 余弦定理で中間関節（膝／肘）の厳密 3D 位置を算出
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

    // Mixamo 脚ボーン基準: +Y = ボーン進行方向, +X = 右側 (hingeAxis), +Z = 膝前方 (X × Y)
    this.vYAxis.subVectors(this.vMidPos, hipPos).normalize();
    this.vXAxis.copy(this.vHingeAxis);
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(hipsWorldQuat).invert();
    upLeg.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);

    // 膝（Leg）: 大腿と同じ hingeAxis を共有してねじれゼロの曲げを実現
    const thighWorldQuat = this.qDelta.copy(this.qTargetWorld);
    this.vYAxis.subVectors(this.vEndPos, this.vMidPos).normalize();
    this.vXAxis.copy(this.vHingeAxis);
    this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(thighWorldQuat).invert();
    leg.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);

    // 足首（Foot）: ペダルまたは地面に対して靴底角度を精密制御
    if (foot) {
      const shinWorldQuat = this.qDelta.copy(this.qTargetWorld);
      const sinY = Math.sin(footYawRad);
      const cosY = Math.cos(footYawRad);
      const alpha = BIND_FOOT_PITCH_RAD + solePitchRad;
      const cosA = Math.cos(alpha);
      const sinA = Math.sin(alpha);

      // foot +X = (-cosYaw, 0, sinYaw), foot +Y = fwd*cos(alpha) - up*sin(alpha)
      this.vXAxis.set(-cosY, 0, sinY);
      this.vYAxis.set(sinY * cosA, -sinA, cosY * cosA).normalize();
      this.vZAxis.crossVectors(this.vXAxis, this.vYAxis).normalize();
      this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
      this.qTargetWorld.setFromRotationMatrix(this.mBasis);

      this.qParentInv.copy(shinWorldQuat).invert();
      foot.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);
    }
  }

  private updateShoulderAndArm(
    shoulder: THREE.Object3D | null,
    arm: THREE.Object3D | null,
    foreArm: THREE.Object3D | null,
    hand: THREE.Object3D | null,
    upperLen: number,
    foreLen: number,
    gripPos: THREE.Vector3,
    isRight: boolean,
    steerAngleRad: number,
    outShoulderPos: THREE.Vector3,
    outShoulderQuat: THREE.Quaternion,
    outArmPos: THREE.Vector3,
    outWristTarget: THREE.Vector3,
  ): void {
    if (!arm || !foreArm) return;

    const sideSign = isRight ? -1 : 1;
    if (shoulder) {
      // 肩ボーンをバインド基準＋わずかな前方送り（ハンドル方向への自然なリーチ補助）に設定
      const restQ = this.restQuatMap.get(shoulder);
      // 左旋回 (+steer) 時は右グリップが前方へ伸びるため右肩をわずかに前へ送る
      const steerReachBias = sideSign * -steerAngleRad * 0.24;
      this.eScratch.set(0, 0, sideSign * (0.08 + steerReachBias), 'XYZ');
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

    // 手首ボーン中心をグリップ中心のやや後方・内側へオフセットし、掌＆曲がった指がグリップを包む位置へ合わせる
    const cosS = Math.cos(steerAngleRad);
    const sinS = Math.sin(steerAngleRad);
    const offX = -sideSign * WRIST_TO_GRIP_OFFSET_X;
    const offZ = -WRIST_TO_GRIP_OFFSET_Z;
    outWristTarget.set(
      gripPos.x + offX * cosS + offZ * sinS,
      gripPos.y + WRIST_TO_GRIP_OFFSET_Y,
      gripPos.z - offX * sinS + offZ * cosS,
    );

    // 肘ポール方向：自然なたわみ（やや下向き＋外側＋後方）
    this.vPole.set(sideSign * 0.56, -0.78, -0.28).normalize();
    if (
      !this.solveTwoBoneGeometry(
        outArmPos,
        outWristTarget,
        upperLen,
        foreLen,
        this.vPole,
      )
    ) {
      return;
    }

    // Mixamo 腕ボーン基準:
    // LeftArm/LeftForeArm: +Y = ボーン方向, +Z = -hingeAxis, +X = Y × Z（肘先方向）
    // RightArm/RightForeArm: +Y = ボーン方向, +Z = +hingeAxis, +X = Y × Z
    const hingeSign = isRight ? 1 : -1;

    // 上腕（Arm）
    this.vYAxis.subVectors(this.vMidPos, outArmPos).normalize();
    this.vZAxis.copy(this.vHingeAxis).multiplyScalar(hingeSign);
    this.vXAxis.crossVectors(this.vYAxis, this.vZAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(outShoulderQuat).invert();
    arm.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);

    // 前腕（ForeArm）
    const upperArmWorldQuat = this.qDelta.copy(this.qTargetWorld);
    this.vYAxis.subVectors(this.vEndPos, this.vMidPos).normalize();
    this.vZAxis.copy(this.vHingeAxis).multiplyScalar(hingeSign);
    this.vXAxis.crossVectors(this.vYAxis, this.vZAxis).normalize();
    this.mBasis.makeBasis(this.vXAxis, this.vYAxis, this.vZAxis);
    this.qTargetWorld.setFromRotationMatrix(this.mBasis);

    this.qParentInv.copy(upperArmWorldQuat).invert();
    foreArm.quaternion.copy(this.qParentInv).multiply(this.qTargetWorld);

    // 手首（Hand）: 掌 (+Z) が下前方へ向き、ハンドルグリップへ自然に被さる角度へ整列
    // （指ボーンは Driving クリップの握り込み姿勢がそのまま保持される）
    if (hand) {
      const foreArmWorldQuat = this.qDelta.copy(this.qTargetWorld);
      // 指先 (+Y) を手首からグリップ中心方向へ向け、掌 (+Z) を下前方へ向ける
      this.vYAxis.subVectors(gripPos, this.vEndPos);
      if (this.vYAxis.lengthSq() < 1e-6) {
        this.vYAxis.set(0, -0.25, 1).normalize();
      } else {
        this.vYAxis.normalize();
      }
      // 掌の下向きヒント (-Y) から直交基底を構築
      this.vTmp.set(0, -1, 0.25).normalize();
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

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
