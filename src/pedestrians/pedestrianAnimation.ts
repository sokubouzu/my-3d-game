import * as THREE from 'three';
import {
  createNormalizedBoneLookup,
  normalizeBoneName,
  type NormalizedBoneLookup,
} from '../player/playerModel';

export type HumanoidProceduralMode =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'phone_call';

export interface PostMixerOverlayParams {
  headYaw: number;
  headPitch: number;
  /** 0..1: スマホを右耳に当てて通話 */
  phoneCallBlend: number;
  /** 0..1: スマホを胸の前で眺める */
  phoneCheckBlend: number;
  /** 0..1: 雨天で右手に傘を持つ */
  umbrellaBlend: number;
  /** 0..1: 雨天傘なしで額をかばう急ぎ足 */
  rainShieldBlend: number;
  /** 0..1: 左手でテイクアウトコーヒーカップを持つ */
  coffeeHoldBlend: number;
  /** 0..1: 左手でブリーフケース／トートバッグを持つ */
  leftCarryBlend: number;
  /** 呼吸・通話身振り用の連続時刻 (sec) */
  timeSec: number;
  /** 個体位相オフセット */
  phaseOffset: number;
}

export interface CapturedBoneRest {
  bone: THREE.Object3D;
  restLocalQ: THREE.Quaternion;
  /** キャラクタールート空間におけるレスト時のワールド回転（+X=左, +Y=上, +Z=前） */
  restCharQ: THREE.Quaternion;
  /** キャラクタールート空間におけるレスト時の逆回転（軸変換キャッシュ） */
  restCharQInv: THREE.Quaternion;
  /** 親ボーンのキャラクタールート空間レスト逆回転 */
  parentRestCharQInv: THREE.Quaternion;
}

export interface HumanoidBoneRig {
  readonly root: THREE.Object3D;
  readonly lookup: NormalizedBoneLookup;
  readonly hips: CapturedBoneRest | null;
  readonly hipsRestLocalPos: THREE.Vector3;
  /** キャラクター空間の +Y 方向（1m分）を hips.parent ローカル座標で表したベクトル */
  readonly hipsParentUpPerMeter: THREE.Vector3;
  readonly spine: CapturedBoneRest | null;
  readonly spine1: CapturedBoneRest | null;
  readonly spine2: CapturedBoneRest | null;
  readonly neck: CapturedBoneRest | null;
  readonly head: CapturedBoneRest | null;
  readonly headTopEnd: THREE.Object3D | null;
  readonly leftUpLeg: CapturedBoneRest | null;
  readonly leftLeg: CapturedBoneRest | null;
  readonly leftFoot: CapturedBoneRest | null;
  readonly rightUpLeg: CapturedBoneRest | null;
  readonly rightLeg: CapturedBoneRest | null;
  readonly rightFoot: CapturedBoneRest | null;
  readonly leftShoulder: CapturedBoneRest | null;
  readonly leftArm: CapturedBoneRest | null;
  readonly leftForeArm: CapturedBoneRest | null;
  readonly leftHand: CapturedBoneRest | null;
  readonly rightShoulder: CapturedBoneRest | null;
  readonly rightArm: CapturedBoneRest | null;
  readonly rightForeArm: CapturedBoneRest | null;
  readonly rightHand: CapturedBoneRest | null;
  /** 任意ボーン：右手指（傘・スマホ把持用、欠損でもコア制御を止めない） */
  readonly rightFingers: readonly CapturedBoneRest[];
  /** 任意ボーン：左手指（コーヒーカップ・バッグ把持用） */
  readonly leftFingers: readonly CapturedBoneRest[];
  /** オーバーレイ状態遷移時のクリーン復帰管理用 */
  hadActiveOverlay: boolean;
}

export interface RetargetClipOptions {
  /** 水平方向の Hips 移動（ルートモーション）を除去して In-Place 化するか */
  lockHorizontalHips?: boolean;
  /** Hips 垂直上下動のスケール補正倍率 */
  hipsVerticalScale?: number;
}

// ---------------------------------------------------------------------------
// ゼロアロケーション用モジュールスコープスクラッチ
// ---------------------------------------------------------------------------
const _rootInvQ = new THREE.Quaternion();
const _tmpWorldQ = new THREE.Quaternion();
const _tmpParentWorldQ = new THREE.Quaternion();
const _tmpParentWorldInvQ = new THREE.Quaternion();
const _tmpWorldScale = new THREE.Vector3();
const _tmpPosA = new THREE.Vector3();
const _tmpPosB = new THREE.Vector3();
const _tmpAxis = new THREE.Vector3();
const _tmpDeltaQ = new THREE.Quaternion();
const _tmpCharDeltaQ = new THREE.Quaternion();
const _tmpLocalQ = new THREE.Quaternion();
const _tmpMatA = new THREE.Matrix4();
const _tmpMatB = new THREE.Matrix4();
const _tmpVec3 = new THREE.Vector3();
const _tmpQ1 = new THREE.Quaternion();
const _tmpQ2 = new THREE.Quaternion();
const _tmpQ3 = new THREE.Quaternion();
const _tmpQA = new THREE.Quaternion();
const _tmpQC = new THREE.Quaternion();

const AXIS_CHAR_X = new THREE.Vector3(1, 0, 0);
const AXIS_CHAR_Y = new THREE.Vector3(0, 1, 0);
const AXIS_CHAR_Z = new THREE.Vector3(0, 0, 1);

const RIGHT_FINGER_NAMES: readonly string[] = [
  'RightHandThumb1',
  'RightHandThumb2',
  'RightHandThumb3',
  'RightHandIndex1',
  'RightHandIndex2',
  'RightHandIndex3',
  'RightHandMiddle1',
  'RightHandMiddle2',
  'RightHandMiddle3',
  'RightHandRing1',
  'RightHandRing2',
  'RightHandRing3',
  'RightHandPinky1',
  'RightHandPinky2',
  'RightHandPinky3',
];

const LEFT_FINGER_NAMES: readonly string[] = [
  'LeftHandThumb1',
  'LeftHandThumb2',
  'LeftHandThumb3',
  'LeftHandIndex1',
  'LeftHandIndex2',
  'LeftHandIndex3',
  'LeftHandMiddle1',
  'LeftHandMiddle2',
  'LeftHandMiddle3',
  'LeftHandRing1',
  'LeftHandRing2',
  'LeftHandRing3',
  'LeftHandPinky1',
  'LeftHandPinky2',
  'LeftHandPinky3',
];

function stripMixamoPrefix(name: string): string {
  return normalizeBoneName(name).replace(/^mixamorig\d*/, '');
}

/**
 * PHASE 5-NPC1: モデル配下の Mixamo 正規化骨格を1回だけキャプチャする。
 * - `player.glb` の `createNormalizedBoneLookup` を共有し、`mixamorig:` / `mixamorig1:` / `mixamorig6:` / `mixamorig12:`
 *   および GLTFLoader サニタイズ後ノード名をすべて自動吸収する。
 * - 必須コアボーンと任意ボーン（首・鎖骨・指30本）を分離し、任意ボーン欠損で全身アニメが止まらない構造とする。
 */
export function captureHumanoidRig(modelRoot: THREE.Object3D): HumanoidBoneRig {
  modelRoot.updateMatrixWorld(true);
  modelRoot.getWorldQuaternion(_rootInvQ);
  _rootInvQ.invert();

  const lookup = createNormalizedBoneLookup(modelRoot);

  const captureOne = (canonical: string): CapturedBoneRest | null => {
    const bone = lookup.find(canonical);
    if (!bone) return null;
    bone.getWorldQuaternion(_tmpWorldQ);
    const restCharQ = _rootInvQ.clone().multiply(_tmpWorldQ).normalize();
    const restCharQInv = restCharQ.clone().invert();

    const parentRestCharQInv = new THREE.Quaternion();
    if (bone.parent) {
      bone.parent.getWorldQuaternion(_tmpParentWorldQ);
      parentRestCharQInv
        .copy(_rootInvQ)
        .multiply(_tmpParentWorldQ)
        .normalize()
        .invert();
    }

    return {
      bone,
      restLocalQ: bone.quaternion.clone(),
      restCharQ,
      restCharQInv,
      parentRestCharQInv,
    };
  };

  const hips = captureOne('Hips');
  const hipsRestLocalPos = hips ? hips.bone.position.clone() : new THREE.Vector3();
  const hipsParentUpPerMeter = new THREE.Vector3(0, 1, 0);

  if (hips && hips.bone.parent) {
    // キャラクター空間の +Y 1m が hips.parent ローカル空間でどのベクトルになるかを厳密計算
    // （Armature scale=0.01 & rotX=+90° の場合、(0, 0, -100) になる）
    _tmpMatA.copy(modelRoot.matrixWorld).invert();
    _tmpMatB.copy(_tmpMatA).multiply(hips.bone.parent.matrixWorld); // parent in modelRoot space
    _tmpMatB.invert(); // modelRoot -> parent local
    _tmpPosA.set(0, 0, 0).applyMatrix4(_tmpMatB);
    _tmpPosB.set(0, 1, 0).applyMatrix4(_tmpMatB);
    hipsParentUpPerMeter.subVectors(_tmpPosB, _tmpPosA);
  }

  const rightFingers: CapturedBoneRest[] = [];
  for (let i = 0; i < RIGHT_FINGER_NAMES.length; i += 1) {
    const c = captureOne(RIGHT_FINGER_NAMES[i]);
    if (c) rightFingers.push(c);
  }
  const leftFingers: CapturedBoneRest[] = [];
  for (let i = 0; i < LEFT_FINGER_NAMES.length; i += 1) {
    const c = captureOne(LEFT_FINGER_NAMES[i]);
    if (c) leftFingers.push(c);
  }

  return {
    root: modelRoot,
    lookup,
    hips,
    hipsRestLocalPos,
    hipsParentUpPerMeter,
    spine: captureOne('Spine'),
    spine1: captureOne('Spine1'),
    spine2: captureOne('Spine2'),
    neck: captureOne('Neck'),
    head: captureOne('Head'),
    headTopEnd: lookup.find('HeadTop_End'),
    leftUpLeg: captureOne('LeftUpLeg'),
    leftLeg: captureOne('LeftLeg'),
    leftFoot: captureOne('LeftFoot'),
    rightUpLeg: captureOne('RightUpLeg'),
    rightLeg: captureOne('RightLeg'),
    rightFoot: captureOne('RightFoot'),
    leftShoulder: captureOne('LeftShoulder'),
    leftArm: captureOne('LeftArm'),
    leftForeArm: captureOne('LeftForeArm'),
    leftHand: captureOne('LeftHand'),
    rightShoulder: captureOne('RightShoulder'),
    rightArm: captureOne('RightArm'),
    rightForeArm: captureOne('RightForeArm'),
    rightHand: captureOne('RightHand'),
    rightFingers,
    leftFingers,
    hadActiveOverlay: false,
  };
}

/**
 * ソース Mixamo リグ（`player.glb` や `Talking_On_Phone.glb`）の AnimationClip を
 * ターゲット Mixamo 人物テンプレートへ **ワールド空間デルタ回転＋Hips高さ正規化** で安全にリターゲットする。
 *
 * - `Armature` の `scale=0.01 / rotX=+90°` や `mixamorig6:`/`mixamorig12:` 接頭辞差異を完全吸収。
 * - ターゲット側の全キーフレームをロード時1回だけ事前変換するため、再生時の追加CPU負荷は 0。
 */
export function retargetMixamoClip(
  sourceClip: THREE.AnimationClip,
  sourceModel: THREE.Object3D,
  targetModel: THREE.Object3D,
  outputClipName: string,
  options: RetargetClipOptions = {},
): THREE.AnimationClip | null {
  sourceModel.updateMatrixWorld(true);
  targetModel.updateMatrixWorld(true);

  const srcLookup = createNormalizedBoneLookup(sourceModel);
  const dstLookup = createNormalizedBoneLookup(targetModel);

  const lockHorizontalHips = options.lockHorizontalHips !== false;
  const hipsVerticalScale = options.hipsVerticalScale ?? 1.0;

  // ソース・ターゲット双方のモデルルート基準ワールド行列を基準化
  const srcRootInvMat = new THREE.Matrix4().copy(sourceModel.matrixWorld).invert();
  const dstRootInvMat = new THREE.Matrix4().copy(targetModel.matrixWorld).invert();

  const srcRootInvQ = new THREE.Quaternion();
  sourceModel.getWorldQuaternion(srcRootInvQ);
  srcRootInvQ.invert();

  const dstRootInvQ = new THREE.Quaternion();
  targetModel.getWorldQuaternion(dstRootInvQ);
  dstRootInvQ.invert();

  const srcHips = srcLookup.find('Hips');
  const dstHips = dstLookup.find('Hips');
  let srcRestHipsY = 0.85;
  let dstRestHipsY = 0.85;
  const srcHipsParentToRoot = new THREE.Matrix4();
  const dstRootToHipsParent = new THREE.Matrix4();
  const dstRestHipsRootPos = new THREE.Vector3();

  if (srcHips && dstHips) {
    srcHips.getWorldPosition(_tmpPosA).applyMatrix4(srcRootInvMat);
    srcRestHipsY = Math.max(0.25, _tmpPosA.y);
    if (srcHips.parent) {
      srcHipsParentToRoot.copy(srcRootInvMat).multiply(srcHips.parent.matrixWorld);
    }

    dstHips.getWorldPosition(dstRestHipsRootPos).applyMatrix4(dstRootInvMat);
    dstRestHipsY = Math.max(0.25, dstRestHipsRootPos.y);
    if (dstHips.parent) {
      dstRootToHipsParent
        .copy(dstRootInvMat)
        .multiply(dstHips.parent.matrixWorld)
        .invert();
    }
  }

  const outTracks: THREE.KeyframeTrack[] = [];
  let matchedQuatTracks = 0;

  for (let i = 0; i < sourceClip.tracks.length; i += 1) {
    const track = sourceClip.tracks[i];
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;

    const rawNodeName = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    const bareName = stripMixamoPrefix(rawNodeName);
    if (!bareName) continue;

    // スケールトラックは Mixamo エクスポートの余剰ノイズなので破棄
    if (prop === 'scale') continue;

    const dstBone = dstLookup.find(bareName);
    if (!dstBone || !dstBone.name) continue;
    const srcBone = srcLookup.find(bareName);
    if (!srcBone) continue;

    if (prop === 'quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
      // 正確なワールド空間デルタリターゲット:
      //   q_dst(k) = (P_dst^-1 * P_src) * q_src(k) * (W_src^-1 * W_dst)
      const pSrc = new THREE.Quaternion();
      if (srcBone.parent) {
        srcBone.parent.getWorldQuaternion(pSrc);
        pSrc.premultiply(srcRootInvQ).normalize();
      }
      const wSrc = new THREE.Quaternion();
      srcBone.getWorldQuaternion(wSrc);
      wSrc.premultiply(srcRootInvQ).normalize();

      const pDst = new THREE.Quaternion();
      if (dstBone.parent) {
        dstBone.parent.getWorldQuaternion(pDst);
        pDst.premultiply(dstRootInvQ).normalize();
      }
      const wDst = new THREE.Quaternion();
      dstBone.getWorldQuaternion(wDst);
      wDst.premultiply(dstRootInvQ).normalize();

      _tmpQA.copy(pDst).invert().multiply(pSrc).normalize();
      _tmpQC.copy(wSrc).invert().multiply(wDst).normalize();

      const srcVals = track.values;
      const dstVals = new Float32Array(srcVals.length);
      let prevX = 0;
      let prevY = 0;
      let prevZ = 0;
      let prevW = 1;

      for (let k = 0; k < srcVals.length; k += 4) {
        _tmpQ1.set(srcVals[k], srcVals[k + 1], srcVals[k + 2], srcVals[k + 3]).normalize();
        _tmpQ2.copy(_tmpQA).multiply(_tmpQ1).multiply(_tmpQC).normalize();

        // 隣接キーフレーム間の符号反転を防いで滑らかな SLERP を保証
        if (k > 0) {
          const dot =
            _tmpQ2.x * prevX +
            _tmpQ2.y * prevY +
            _tmpQ2.z * prevZ +
            _tmpQ2.w * prevW;
          if (dot < 0) {
            _tmpQ2.x = -_tmpQ2.x;
            _tmpQ2.y = -_tmpQ2.y;
            _tmpQ2.z = -_tmpQ2.z;
            _tmpQ2.w = -_tmpQ2.w;
          }
        }
        prevX = _tmpQ2.x;
        prevY = _tmpQ2.y;
        prevZ = _tmpQ2.z;
        prevW = _tmpQ2.w;

        dstVals[k] = _tmpQ2.x;
        dstVals[k + 1] = _tmpQ2.y;
        dstVals[k + 2] = _tmpQ2.z;
        dstVals[k + 3] = _tmpQ2.w;
      }

      outTracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${dstBone.name}.quaternion`,
          new Float32Array(track.times),
          dstVals,
        ),
      );
      matchedQuatTracks += 1;
    } else if (
      prop === 'position' &&
      bareName === 'hips' &&
      track instanceof THREE.VectorKeyframeTrack &&
      srcHips &&
      dstHips
    ) {
      const heightRatio = (dstRestHipsY / srcRestHipsY) * hipsVerticalScale;
      const srcVals = track.values;
      const dstVals = new Float32Array(srcVals.length);

      // 最初のフレームまたは中央値ではなく、ソース Hips のレストYとの差分を安全スケール
      for (let k = 0; k < srcVals.length; k += 3) {
        _tmpPosA.set(srcVals[k], srcVals[k + 1], srcVals[k + 2]);
        _tmpPosA.applyMatrix4(srcHipsParentToRoot);

        const dy = Math.max(-0.22, Math.min(0.14, (_tmpPosA.y - srcRestHipsY) * heightRatio));
        const dx = lockHorizontalHips ? 0 : Math.max(-0.08, Math.min(0.08, _tmpPosA.x * heightRatio));
        const dz = lockHorizontalHips ? 0 : Math.max(-0.08, Math.min(0.08, _tmpPosA.z * heightRatio));

        _tmpPosB.set(
          dstRestHipsRootPos.x + dx,
          dstRestHipsRootPos.y + dy,
          dstRestHipsRootPos.z + dz,
        );
        _tmpPosB.applyMatrix4(dstRootToHipsParent);

        dstVals[k] = _tmpPosB.x;
        dstVals[k + 1] = _tmpPosB.y;
        dstVals[k + 2] = _tmpPosB.z;
      }

      outTracks.push(
        new THREE.VectorKeyframeTrack(
          `${dstBone.name}.position`,
          new Float32Array(track.times),
          dstVals,
        ),
      );
    }
  }

  if (matchedQuatTracks < 12) {
    return null;
  }

  return new THREE.AnimationClip(outputClipName, sourceClip.duration, outTracks);
}

/**
 * キャラクター空間の軸（+X=左, +Y=上, +Z=前）周りの回転をボーンのレスト姿勢へ適用するヘルパー（ゼロアロケーション）。
 * `bone.quaternion = restLocalQ * (restCharQInv * rot(charAxis, angle) * restCharQ)`
 */
function setBoneFromRestWithCharEuler(
  cap: CapturedBoneRest | null,
  pitchX: number,
  yawY: number,
  rollZ: number,
): void {
  if (!cap) return;
  _tmpCharDeltaQ.identity();
  if (Math.abs(yawY) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Y, yawY);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }
  if (Math.abs(pitchX) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_X, pitchX);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }
  if (Math.abs(rollZ) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Z, rollZ);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }

  // localDelta = restCharQInv * charDelta * restCharQ
  _tmpLocalQ.copy(cap.restCharQInv).multiply(_tmpCharDeltaQ).multiply(cap.restCharQ);
  cap.bone.quaternion.copy(cap.restLocalQ).multiply(_tmpLocalQ).normalize();
}

/**
 * 現在のボーン回転（AnimationMixer 更新後）に対してキャラクター空間の軸回転を安全に重畳する（ゼロアロケーション）。
 */
function addCharRotationToBone(
  cap: CapturedBoneRest | null,
  pitchX: number,
  yawY: number,
  rollZ: number,
): void {
  if (!cap) return;
  if (Math.abs(pitchX) < 1e-5 && Math.abs(yawY) < 1e-5 && Math.abs(rollZ) < 1e-5) {
    return;
  }
  _tmpCharDeltaQ.identity();
  if (Math.abs(yawY) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Y, yawY);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }
  if (Math.abs(pitchX) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_X, pitchX);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }
  if (Math.abs(rollZ) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Z, rollZ);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }

  // レスト基準のローカル軸へ写像して乗算（安定・ゼロドリフト）
  _tmpLocalQ.copy(cap.restCharQInv).multiply(_tmpCharDeltaQ).multiply(cap.restCharQ);
  cap.bone.quaternion.multiply(_tmpLocalQ).normalize();
}

/**
 * 腕ボーン等を現在のミキサー姿勢から目標ポーズ（レスト基準のキャラクター空間回転）へ滑らかに補間する。
 */
function slerpBoneTowardRestCharPose(
  cap: CapturedBoneRest | null,
  pitchX: number,
  yawY: number,
  rollZ: number,
  blend: number,
): void {
  if (!cap || blend <= 1e-4) return;
  _tmpCharDeltaQ.identity();
  if (Math.abs(yawY) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Y, yawY);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }
  if (Math.abs(pitchX) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_X, pitchX);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }
  if (Math.abs(rollZ) > 1e-5) {
    _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Z, rollZ);
    _tmpCharDeltaQ.multiply(_tmpDeltaQ);
  }

  _tmpLocalQ.copy(cap.restCharQInv).multiply(_tmpCharDeltaQ).multiply(cap.restCharQ);
  _tmpQ3.copy(cap.restLocalQ).multiply(_tmpLocalQ).normalize();
  if (blend >= 0.999) {
    cap.bone.quaternion.copy(_tmpQ3);
  } else {
    cap.bone.quaternion.slerp(_tmpQ3, blend);
  }
}

/**
 * 指ボーン群へ自然な握り込みカールを適用（blend=0 時はレスト姿勢へ完全復帰）。
 */
function applyFingerGripCurl(
  fingers: readonly CapturedBoneRest[],
  curlBlend: number,
  isRight: boolean,
): void {
  if (fingers.length === 0) return;
  const clamped = Math.max(0, Math.min(1, curlBlend));
  for (let i = 0; i < fingers.length; i += 1) {
    const f = fingers[i];
    if (clamped <= 1e-3) {
      f.bone.quaternion.copy(f.restLocalQ);
      continue;
    }
    // 親指は内側対向、その他4指は掌方向（-Y/-Z）へ自然に曲げる
    const isThumb = i < 3;
    const curlAngle = (isThumb ? 0.42 : 0.72) * clamped;
    // Mixamo T-pose 時は指の曲がり方向がキャラクター空間の -Y（下方）かつ掌側
    const rollSign = isRight ? 1 : -1;
    if (isThumb) {
      slerpBoneTowardRestCharPose(f, 0.25 * clamped, rollSign * -0.45 * clamped, rollSign * curlAngle, 1.0);
    } else {
      slerpBoneTowardRestCharPose(f, 0, 0, rollSign * curlAngle, 1.0);
    }
  }
}

/**
 * PHASE 5-NPC1: リターゲットクリップ待機中またはフォールバック時に Tポーズ滑走を 100% 防止する
 * 手続き型ヒューマノイド全身アニメーション（ゼロアロケーション）。
 */
export function applyProceduralHumanoidLocomotion(
  rig: HumanoidBoneRig,
  mode: HumanoidProceduralMode,
  cyclePhase: number,
  speedRatio: number,
  timeSec: number,
): void {
  const s = Math.sin(cyclePhase);
  const c = Math.cos(cyclePhase);
  const breath = Math.sin(timeSec * 1.9);

  if (mode === 'idle' || mode === 'phone_call') {
    const sway = Math.sin(timeSec * 0.85) * 0.025;
    if (rig.hips) {
      rig.hips.bone.position
        .copy(rig.hipsRestLocalPos)
        .addScaledVector(rig.hipsParentUpPerMeter, breath * 0.006 - 0.012);
      setBoneFromRestWithCharEuler(rig.hips, 0.01, sway, sway * 0.5);
    }
    setBoneFromRestWithCharEuler(rig.spine, 0.02 + breath * 0.012, -sway * 0.5, 0);
    setBoneFromRestWithCharEuler(rig.spine1, 0.015 + breath * 0.01, 0, 0);
    setBoneFromRestWithCharEuler(rig.spine2, 0.015 + breath * 0.012, 0, 0);
    setBoneFromRestWithCharEuler(rig.neck, -0.02, 0, 0);
    setBoneFromRestWithCharEuler(rig.head, -0.02, Math.sin(timeSec * 0.55) * 0.06, 0);

    // 立位の自然な脚スタンス（Tポーズ直立ではなくわずかに緩めた膝・足首）
    setBoneFromRestWithCharEuler(rig.leftUpLeg, -0.03, 0.04, 0.03);
    setBoneFromRestWithCharEuler(rig.leftLeg, 0.06, 0, 0);
    setBoneFromRestWithCharEuler(rig.leftFoot, -0.03, 0, 0);
    setBoneFromRestWithCharEuler(rig.rightUpLeg, -0.02, -0.04, -0.03);
    setBoneFromRestWithCharEuler(rig.rightLeg, 0.05, 0, 0);
    setBoneFromRestWithCharEuler(rig.rightFoot, -0.02, 0, 0);

    // Tポーズ（腕水平）を自然に体側へ下ろす（左腕 -1.24 rad, 右腕 +1.24 rad around +Z）
    setBoneFromRestWithCharEuler(rig.leftShoulder, 0, 0, -0.08);
    setBoneFromRestWithCharEuler(rig.leftArm, 0.06, 0.05, -1.26 - breath * 0.018);
    setBoneFromRestWithCharEuler(rig.leftForeArm, -0.18, 0.08, -0.06);
    setBoneFromRestWithCharEuler(rig.leftHand, 0, 0, 0);

    setBoneFromRestWithCharEuler(rig.rightShoulder, 0, 0, 0.08);
    setBoneFromRestWithCharEuler(rig.rightArm, 0.06, -0.05, 1.26 + breath * 0.018);
    setBoneFromRestWithCharEuler(rig.rightForeArm, -0.18, -0.08, 0.06);
    setBoneFromRestWithCharEuler(rig.rightHand, 0, 0, 0);
    return;
  }

  // walk / jog サイクル
  const isJog = mode === 'jog';
  const amp = Math.max(0.35, Math.min(1.25, speedRatio));
  const hipStride = (isJog ? 0.64 : 0.44) * amp;
  const kneeLift = (isJog ? 1.08 : 0.62) * amp;
  const armSwing = (isJog ? 0.72 : 0.42) * amp;
  const bobAmp = (isJog ? 0.048 : 0.026) * amp;
  const leanFwd = isJog ? 0.14 : 0.045;

  const hipBob = Math.abs(c) * bobAmp - bobAmp * 0.55;
  if (rig.hips) {
    rig.hips.bone.position
      .copy(rig.hipsRestLocalPos)
      .addScaledVector(rig.hipsParentUpPerMeter, hipBob);
    setBoneFromRestWithCharEuler(
      rig.hips,
      leanFwd * 0.45,
      s * (isJog ? 0.11 : 0.075) * amp,
      c * (isJog ? 0.04 : 0.028) * amp,
    );
  }

  setBoneFromRestWithCharEuler(rig.spine, leanFwd * 0.4, -s * 0.05 * amp, 0);
  setBoneFromRestWithCharEuler(rig.spine1, leanFwd * 0.25, -s * 0.045 * amp, 0);
  setBoneFromRestWithCharEuler(rig.spine2, leanFwd * 0.2, -s * 0.06 * amp, 0);
  setBoneFromRestWithCharEuler(rig.neck, -leanFwd * 0.45, 0, 0);
  setBoneFromRestWithCharEuler(rig.head, -leanFwd * 0.45, s * 0.03, 0);

  // 左右脚（+X軸回転 = 左から見て前方へスイング、膝は+Xで後方曲げ）
  // キャラクター空間 +X=(左) 周りの回転:
  //   脚下向き(0,-1,0) を +X 軸周りに -θ 回転すると (0, -cosθ, +sinθ) = 前方振り出し！
  const lHipFwd = s * hipStride;
  const rHipFwd = -s * hipStride;
  const lKneeBend = Math.max(0.06, -c * kneeLift + (isJog ? 0.28 : 0.12));
  const rKneeBend = Math.max(0.06, c * kneeLift + (isJog ? 0.28 : 0.12));

  setBoneFromRestWithCharEuler(rig.leftUpLeg, -lHipFwd, 0, 0.025);
  setBoneFromRestWithCharEuler(rig.leftLeg, lKneeBend, 0, 0);
  setBoneFromRestWithCharEuler(rig.leftFoot, -lKneeBend * 0.35 + lHipFwd * 0.25, 0, 0);

  setBoneFromRestWithCharEuler(rig.rightUpLeg, -rHipFwd, 0, -0.025);
  setBoneFromRestWithCharEuler(rig.rightLeg, rKneeBend, 0, 0);
  setBoneFromRestWithCharEuler(rig.rightFoot, -rKneeBend * 0.35 + rHipFwd * 0.25, 0, 0);

  // 左右腕（脚と逆位相で自然な腕振り、ジョギング時は肘を90度曲げ）
  const lArmFwd = -s * armSwing;
  const rArmFwd = s * armSwing;
  const elbowBase = isJog ? 1.25 : 0.26;
  const lElbow = elbowBase + Math.max(0, lArmFwd) * 0.35;
  const rElbow = elbowBase + Math.max(0, rArmFwd) * 0.35;

  setBoneFromRestWithCharEuler(rig.leftShoulder, 0, 0, -0.08);
  setBoneFromRestWithCharEuler(rig.leftArm, -lArmFwd, 0.06, isJog ? -1.16 : -1.24);
  setBoneFromRestWithCharEuler(rig.leftForeArm, -lElbow, 0.12, -0.05);
  setBoneFromRestWithCharEuler(rig.leftHand, 0, 0, 0);

  setBoneFromRestWithCharEuler(rig.rightShoulder, 0, 0, 0.08);
  setBoneFromRestWithCharEuler(rig.rightArm, -rArmFwd, -0.06, isJog ? 1.16 : 1.24);
  setBoneFromRestWithCharEuler(rig.rightForeArm, -rElbow, -0.12, 0.05);
  setBoneFromRestWithCharEuler(rig.rightHand, 0, 0, 0);
}

/**
 * PHASE 5-NPC1: AnimationMixer.update()（または手続き型歩行）の **必ず直後** に呼ぶ
 * 上書きボーン表情・持ち物・雨具保持オーバーレイ。
 * - 状態遷移時は指ボーン含む全オーバーレイ制御ボーンをクリーンに復帰させる。
 * - 書き込み直後に `rig.root.updateMatrixWorld(true)` を実行し、アタッチメント／傘座標のズレを 0 にする。
 */
export function applyPostMixerHumanoidOverlay(
  rig: HumanoidBoneRig,
  params: PostMixerOverlayParams,
): void {
  const {
    headYaw,
    headPitch,
    phoneCallBlend,
    phoneCheckBlend,
    umbrellaBlend,
    rainShieldBlend,
    coffeeHoldBlend,
    leftCarryBlend,
    timeSec,
    phaseOffset,
  } = params;

  const hasAnyOverlay =
    Math.abs(headYaw) > 0.004 ||
    Math.abs(headPitch) > 0.004 ||
    phoneCallBlend > 0.01 ||
    phoneCheckBlend > 0.01 ||
    umbrellaBlend > 0.01 ||
    rainShieldBlend > 0.01 ||
    coffeeHoldBlend > 0.01 ||
    leftCarryBlend > 0.01;

  if (!hasAnyOverlay) {
    if (rig.hadActiveOverlay) {
      // 指ボーンを確実にレスト姿勢へクリーン復元
      applyFingerGripCurl(rig.rightFingers, 0, true);
      applyFingerGripCurl(rig.leftFingers, 0, false);
      rig.hadActiveOverlay = false;
      rig.root.updateMatrixWorld(true);
    }
    return;
  }

  rig.hadActiveOverlay = true;

  // 1. 頭部・首の自然な視線（首35%＋頭65%で機械的な首折れを防止）
  if (Math.abs(headYaw) > 0.004 || Math.abs(headPitch) > 0.004) {
    addCharRotationToBone(rig.neck, headPitch * 0.35, headYaw * 0.35, 0);
    addCharRotationToBone(rig.head, headPitch * 0.65, headYaw * 0.65, 0);
  }

  // 2. 右腕オーバーレイ（優先順位: 傘保持 > 雨天頭かばい > スマホ耳当て通話 > スマホ画面確認）
  let rightGripCurl = 0;

  if (umbrellaBlend > 0.01) {
    // 右腕を前方やや上へ構え、肘を曲げて傘の柄を自然に握る
    const b = Math.min(1, umbrellaBlend);
    const sway = Math.sin(timeSec * 1.8 + phaseOffset) * 0.04 * b;
    slerpBoneTowardRestCharPose(rig.rightShoulder, -0.05, 0, 0.05, b * 0.6);
    slerpBoneTowardRestCharPose(rig.rightArm, -0.82 + sway, -0.18, 1.06, b);
    slerpBoneTowardRestCharPose(rig.rightForeArm, -1.08, -0.18, 0.08, b);
    slerpBoneTowardRestCharPose(rig.rightHand, 0.14, 0.0, -0.1, b);
    rightGripCurl = b;
  } else if (rainShieldBlend > 0.01) {
    // 傘なし急ぎ足：右手を額・こめかみ近くへ上げて雨をしのぐ仕草
    const b = Math.min(1, rainShieldBlend);
    slerpBoneTowardRestCharPose(rig.rightShoulder, -0.1, 0, -0.08, b * 0.7);
    slerpBoneTowardRestCharPose(rig.rightArm, -1.45, -0.35, 0.75, b);
    slerpBoneTowardRestCharPose(rig.rightForeArm, -1.42, 0.32, 0.18, b);
    slerpBoneTowardRestCharPose(rig.rightHand, -0.15, 0.12, 0.1, b);
    rightGripCurl = 0.25 * b;
  } else if (phoneCallBlend > 0.01) {
    // 右手でスマートフォンを右耳へ当てて通話（自然な頷き＋わずかな腕の動き）
    const b = Math.min(1, phoneCallBlend);
    const talkMotion = Math.sin(timeSec * 2.4 + phaseOffset) * 0.035 * b;
    slerpBoneTowardRestCharPose(rig.rightShoulder, -0.06, 0, -0.04, b * 0.7);
    slerpBoneTowardRestCharPose(rig.rightArm, -1.18 + talkMotion, -0.38, 0.78, b);
    slerpBoneTowardRestCharPose(rig.rightForeArm, -1.62, 0.42, 0.22, b);
    slerpBoneTowardRestCharPose(rig.rightHand, -0.18, 0.28, 0.15, b);
    rightGripCurl = 0.85 * b;
  } else if (phoneCheckBlend > 0.01) {
    // 胸の前でスマートフォンを持ち画面を見る仕草
    const b = Math.min(1, phoneCheckBlend);
    slerpBoneTowardRestCharPose(rig.rightArm, -0.68, -0.34, 1.05, b);
    slerpBoneTowardRestCharPose(rig.rightForeArm, -1.18, 0.36, 0.14, b);
    slerpBoneTowardRestCharPose(rig.rightHand, -0.22, 0.22, 0.12, b);
    rightGripCurl = 0.78 * b;
  }

  // 3. 左腕オーバーレイ（テイクアウトコーヒーカップ保持 or バッグ手持ち）
  let leftGripCurl = 0;
  if (coffeeHoldBlend > 0.01) {
    const b = Math.min(1, coffeeHoldBlend);
    slerpBoneTowardRestCharPose(rig.leftArm, -0.42, 0.22, -1.14, b);
    slerpBoneTowardRestCharPose(rig.leftForeArm, -1.16, -0.22, -0.08, b);
    slerpBoneTowardRestCharPose(rig.leftHand, 0.12, -0.1, 0.08, b);
    leftGripCurl = 0.85 * b;
  } else if (leftCarryBlend > 0.01) {
    // ブリーフケース／トートバッグを下げ持つ左腕は振り幅をやや抑えて自然に下垂
    const b = Math.min(1, leftCarryBlend);
    slerpBoneTowardRestCharPose(rig.leftArm, 0.04, 0.04, -1.24, b * 0.52);
    slerpBoneTowardRestCharPose(rig.leftForeArm, -0.14, 0.05, -0.04, b * 0.52);
    leftGripCurl = 0.88 * b;
  }

  applyFingerGripCurl(rig.rightFingers, rightGripCurl, true);
  applyFingerGripCurl(rig.leftFingers, leftGripCurl, false);

  // ボーン書込み直後に必ずワールド行列を最新化（傘・スマホ・頭部アタッチメントの同期保証）
  rig.root.updateMatrixWorld(true);
}

/**
 * 任意のボーンの平均ワールドスケールを計測して、ローカル空間→メートル空間の補正倍率を返す。
 * （`Armature scale=0.01` の cm 空間リグでも、`player.glb` の m 空間リグでも統一的にメートル配置可能）
 */
export function computeBoneMeterScaleFactor(
  modelRoot: THREE.Object3D,
  bone: THREE.Object3D,
): number {
  modelRoot.updateMatrixWorld(true);
  bone.getWorldScale(_tmpWorldScale);
  const avg =
    (Math.abs(_tmpWorldScale.x) +
      Math.abs(_tmpWorldScale.y) +
      Math.abs(_tmpWorldScale.z)) /
    3;
  if (!Number.isFinite(avg) || avg < 1e-5) {
    return 1.0;
  }
  return 1.0 / avg;
}

/** 未使用警告回避用の軸定数エクスポート（テスト・検証スクリプトでも利用可） */
export const HUMANOID_CHAR_AXES = {
  x: AXIS_CHAR_X,
  y: AXIS_CHAR_Y,
  z: AXIS_CHAR_Z,
  scratchAxis: _tmpAxis,
  scratchVec: _tmpVec3,
  scratchParentInvQ: _tmpParentWorldInvQ,
} as const;
