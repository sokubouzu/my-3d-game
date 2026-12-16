import * as THREE from 'three';
import {
  createNormalizedBoneLookup,
  normalizeBoneName,
  type NormalizedBoneLookup,
  type SourceRigRestSnapshot,
} from '../player/playerModel';

export type HumanoidProceduralMode =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'phone_call'
  | 'bench_sit';

export interface PostMixerOverlayParams {
  headYaw: number;
  headPitch: number;
  /** 上体の前傾／お辞儀／自販機取り出し口確認用ピッチ (+前傾 / -後傾, rad) */
  torsoPitch: number;
  /** 上体のひねり (rad) */
  torsoYaw: number;
  /** 0..1: スマホを右耳に当てて通話 */
  phoneCallBlend: number;
  /** 0..1: スマホを胸の前で眺める */
  phoneCheckBlend: number;
  /** 0..1: 雨天で右手に傘を持つ */
  umbrellaBlend: number;
  /** 0..1: 雨天傘なしで額をかばう急ぎ足 */
  rainShieldBlend: number;
  /** 0..1: 自販機ボタンを押す右手動作 */
  vendingPressBlend: number;
  /** 0..1: 2人組立ち話の話し手ジェスチャー */
  chatGestureBlend: number;
  /** 0..1: 左手でテイクアウトコーヒーカップを持つ */
  coffeeHoldBlend: number;
  /** 0..1: 左手でブリーフケース／トートバッグを持つ（腕は自然スイング維持・指のみ握り込み） */
  leftCarryBlend: number;
  /** 呼吸・通話・会話身振り用の連続時刻 (sec) */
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
  /** モデル基準身長 (m) */
  readonly refHeightMeters: number;
  /** キャラクター空間での左腕・右腕実測ボーン長 (m) */
  readonly leftUpperLen: number;
  readonly leftLowerLen: number;
  readonly rightUpperLen: number;
  readonly rightLowerLen: number;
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
  /** Hips 上下変位の最小クランプ (m) */
  minHipsDy?: number;
  /** Hips 上下変位の最大クランプ (m) */
  maxHipsDy?: number;
}

// ---------------------------------------------------------------------------
// ゼロアロケーション用モジュールスコープスクラッチ
// ---------------------------------------------------------------------------
const _rootInvQ = new THREE.Quaternion();
const _rootWorldQ = new THREE.Quaternion();
const _rootInvMat = new THREE.Matrix4();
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
const _tmpQA = new THREE.Quaternion();
const _tmpQC = new THREE.Quaternion();

// 2関節解析アーム IK スクラッチ（ゼロアロケーション）
const _ikShoulderPos = new THREE.Vector3();
const _ikElbowPos = new THREE.Vector3();
const _ikHandPos = new THREE.Vector3();
const _ikTargetPos = new THREE.Vector3();
const _ikPoleDir = new THREE.Vector3();
const _ikToTarget = new THREE.Vector3();
const _ikDirU = new THREE.Vector3();
const _ikBendDir = new THREE.Vector3();
const _ikDesiredElbow = new THREE.Vector3();
const _ikCurDir = new THREE.Vector3();
const _ikWantDir = new THREE.Vector3();
const _ikSavedArmQ = new THREE.Quaternion();
const _ikSavedForeQ = new THREE.Quaternion();
const _ikCurWorldQ = new THREE.Quaternion();
const _ikCurCharQ = new THREE.Quaternion();
const _ikSwingCharQ = new THREE.Quaternion();
const _ikLocalSwingQ = new THREE.Quaternion();
const _ikTargetArmQ = new THREE.Quaternion();
const _ikTargetForeQ = new THREE.Quaternion();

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
 * PHASE 5-NPC1 / 5-NPC2: モデル配下の Mixamo 正規化骨格を1回だけキャプチャする。
 * - `player.glb` の `createNormalizedBoneLookup` を共有し、`mixamorig:` / `mixamorig1:` / `mixamorig6:` / `mixamorig12:`
 *   および GLTFLoader サニタイズ後ノード名をすべて自動吸収する。
 * - 左右腕の実測ボーン長（メートル空間）もキャッシュし、全7素体共通の 2関節解析アーム IK オーバーレイへ供給する。
 */
export function captureHumanoidRig(modelRoot: THREE.Object3D): HumanoidBoneRig {
  modelRoot.updateMatrixWorld(true);
  modelRoot.getWorldQuaternion(_rootInvQ);
  _rootInvQ.invert();
  _rootInvMat.copy(modelRoot.matrixWorld).invert();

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
    _tmpMatA.copy(modelRoot.matrixWorld).invert();
    _tmpMatB.copy(_tmpMatA).multiply(hips.bone.parent.matrixWorld);
    _tmpMatB.invert();
    _tmpPosA.set(0, 0, 0).applyMatrix4(_tmpMatB);
    _tmpPosB.set(0, 1, 0).applyMatrix4(_tmpMatB);
    hipsParentUpPerMeter.subVectors(_tmpPosB, _tmpPosA);
  }

  const leftArm = captureOne('LeftArm');
  const leftForeArm = captureOne('LeftForeArm');
  const leftHand = captureOne('LeftHand');
  const rightArm = captureOne('RightArm');
  const rightForeArm = captureOne('RightForeArm');
  const rightHand = captureOne('RightHand');
  const head = captureOne('Head');
  const headTopEnd = lookup.find('HeadTop_End');

  const measureCharDist = (
    a: THREE.Object3D | null,
    b: THREE.Object3D | null,
    fallback: number,
  ): number => {
    if (!a || !b) return fallback;
    a.getWorldPosition(_tmpPosA).applyMatrix4(_rootInvMat);
    b.getWorldPosition(_tmpPosB).applyMatrix4(_rootInvMat);
    const d = _tmpPosA.distanceTo(_tmpPosB);
    return Number.isFinite(d) && d > 0.08 && d < 0.7 ? d : fallback;
  };

  const leftUpperLen = measureCharDist(leftArm?.bone ?? null, leftForeArm?.bone ?? null, 0.27);
  const leftLowerLen = measureCharDist(leftForeArm?.bone ?? null, leftHand?.bone ?? null, 0.25);
  const rightUpperLen = measureCharDist(rightArm?.bone ?? null, rightForeArm?.bone ?? null, 0.27);
  const rightLowerLen = measureCharDist(rightForeArm?.bone ?? null, rightHand?.bone ?? null, 0.25);

  let refHeightMeters = 1.68;
  if (headTopEnd) {
    headTopEnd.getWorldPosition(_tmpPosA).applyMatrix4(_rootInvMat);
    if (Number.isFinite(_tmpPosA.y) && _tmpPosA.y > 1.0 && _tmpPosA.y < 2.2) {
      refHeightMeters = _tmpPosA.y;
    }
  } else if (head) {
    head.bone.getWorldPosition(_tmpPosA).applyMatrix4(_rootInvMat);
    if (Number.isFinite(_tmpPosA.y) && _tmpPosA.y > 0.9 && _tmpPosA.y < 2.0) {
      refHeightMeters = _tmpPosA.y + 0.21;
    }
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
    refHeightMeters,
    leftUpperLen,
    leftLowerLen,
    rightUpperLen,
    rightLowerLen,
    spine: captureOne('Spine'),
    spine1: captureOne('Spine1'),
    spine2: captureOne('Spine2'),
    neck: captureOne('Neck'),
    head,
    headTopEnd,
    leftUpLeg: captureOne('LeftUpLeg'),
    leftLeg: captureOne('LeftLeg'),
    leftFoot: captureOne('LeftFoot'),
    rightUpLeg: captureOne('RightUpLeg'),
    rightLeg: captureOne('RightLeg'),
    rightFoot: captureOne('RightFoot'),
    leftShoulder: captureOne('LeftShoulder'),
    leftArm,
    leftForeArm,
    leftHand,
    rightShoulder: captureOne('RightShoulder'),
    rightArm,
    rightForeArm,
    rightHand,
    rightFingers,
    leftFingers,
    hadActiveOverlay: false,
  };
}

/**
 * PHASE 5-NPC2: 不変バインドポーズスナップショット（`SourceRigRestSnapshot`）を用いて
 * ソース Mixamo リグの AnimationClip をターゲット人物テンプレートへ安全にリターゲットする。
 *
 * - 旧 5-NPC1 バグ根治：ライブ稼働中の `playerModel.model` を参照せず、ロード直後の不変 Tポーズスナップショットを
 *   常に使用するため、NPC 非同期ロード完了タイミングに依存した Tポーズ化／変な構え化が 100% 発生しない。
 * - `Armature` の `scale=0.01 / rotX=+90°` や `mixamorig6:`/`mixamorig12:` 接頭辞差異を完全吸収。
 */
export function retargetMixamoClip(
  sourceClip: THREE.AnimationClip,
  sourceRest: SourceRigRestSnapshot,
  targetModel: THREE.Object3D,
  outputClipName: string,
  options: RetargetClipOptions = {},
): THREE.AnimationClip | null {
  targetModel.updateMatrixWorld(true);

  const dstLookup = createNormalizedBoneLookup(targetModel);
  const lockHorizontalHips = options.lockHorizontalHips !== false;
  const hipsVerticalScale = options.hipsVerticalScale ?? 1.0;
  const minHipsDy = options.minHipsDy ?? -0.22;
  const maxHipsDy = options.maxHipsDy ?? 0.14;

  const dstRootInvMat = new THREE.Matrix4().copy(targetModel.matrixWorld).invert();
  const dstRootInvQ = new THREE.Quaternion();
  targetModel.getWorldQuaternion(dstRootInvQ);
  dstRootInvQ.invert();

  const dstHips = dstLookup.find('Hips');
  let dstRestHipsY = 0.85;
  const dstRootToHipsParent = new THREE.Matrix4();
  const dstRestHipsRootPos = new THREE.Vector3();

  if (dstHips) {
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

    if (prop === 'scale') continue;

    const dstBone = dstLookup.find(bareName);
    if (!dstBone || !dstBone.name) continue;
    const srcEntry = sourceRest.bones.get(bareName);
    if (!srcEntry) continue;

    if (prop === 'quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
      const pDst = new THREE.Quaternion();
      if (dstBone.parent) {
        dstBone.parent.getWorldQuaternion(pDst);
        pDst.premultiply(dstRootInvQ).normalize();
      }
      const wDst = new THREE.Quaternion();
      dstBone.getWorldQuaternion(wDst);
      wDst.premultiply(dstRootInvQ).normalize();

      // q_dst(k) = (P_dst^-1 * P_src) * q_src(k) * (W_src^-1 * W_dst)
      _tmpQA.copy(pDst).invert().multiply(srcEntry.parentCharQ).normalize();
      _tmpQC.copy(srcEntry.worldCharQ).invert().multiply(wDst).normalize();

      const srcVals = track.values;
      const dstVals = new Float32Array(srcVals.length);
      let prevX = 0;
      let prevY = 0;
      let prevZ = 0;
      let prevW = 1;

      for (let k = 0; k < srcVals.length; k += 4) {
        _tmpQ1.set(srcVals[k], srcVals[k + 1], srcVals[k + 2], srcVals[k + 3]).normalize();
        _tmpQ2.copy(_tmpQA).multiply(_tmpQ1).multiply(_tmpQC).normalize();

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
      dstHips
    ) {
      const heightRatio = (dstRestHipsY / sourceRest.restHipsY) * hipsVerticalScale;
      const srcVals = track.values;
      const dstVals = new Float32Array(srcVals.length);

      for (let k = 0; k < srcVals.length; k += 3) {
        _tmpPosA.set(srcVals[k], srcVals[k + 1], srcVals[k + 2]);
        _tmpPosA.applyMatrix4(sourceRest.hipsParentToRoot);

        const dy = Math.max(
          minHipsDy,
          Math.min(maxHipsDy, (_tmpPosA.y - sourceRest.restHipsY) * heightRatio),
        );
        const dx = lockHorizontalHips
          ? 0
          : Math.max(-0.08, Math.min(0.08, (_tmpPosA.x - sourceRest.restHipsRootPos.x) * heightRatio));
        const dz = lockHorizontalHips
          ? 0
          : Math.max(-0.08, Math.min(0.08, (_tmpPosA.z - sourceRest.restHipsRootPos.z) * heightRatio));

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
 * ソースクリップから指定時間区間 `[startSec, endSec]` を切り出してループ用クリップを構築する。
 * `pingPong = true` の場合は往復サンプリングしてシームレスループを保証する。
 */
function sliceClipTimeWindow(
  clip: THREE.AnimationClip,
  startSec: number,
  endSec: number,
  pingPong: boolean,
  outputName: string,
): THREE.AnimationClip | null {
  const safeStart = Math.max(0, Math.min(clip.duration - 0.05, startSec));
  const safeEnd = Math.max(safeStart + 0.1, Math.min(clip.duration, endSec));
  const span = safeEnd - safeStart;
  const outTracks: THREE.KeyframeTrack[] = [];

  for (let i = 0; i < clip.tracks.length; i += 1) {
    const track = clip.tracks[i];
    const times = track.times;
    const values = track.values;
    const stride = track.getValueSize();
    if (times.length === 0) continue;

    const indices: number[] = [];
    for (let k = 0; k < times.length; k += 1) {
      if (times[k] >= safeStart - 1e-4 && times[k] <= safeEnd + 1e-4) {
        indices.push(k);
      }
    }
    if (indices.length < 2) {
      // 最寄りフレーム1点を保持
      let nearest = 0;
      let bestDiff = Infinity;
      for (let k = 0; k < times.length; k += 1) {
        const d = Math.abs(times[k] - safeStart);
        if (d < bestDiff) {
          bestDiff = d;
          nearest = k;
        }
      }
      indices.length = 0;
      indices.push(nearest, nearest);
    }

    if (pingPong) {
      const fwdCount = indices.length;
      const totalCount = fwdCount * 2 - 1;
      const outTimes = new Float32Array(totalCount);
      const outValues = new Float32Array(totalCount * stride);
      const t0 = times[indices[0]];
      const halfDur = Math.max(0.1, times[indices[fwdCount - 1]] - t0);

      for (let j = 0; j < fwdCount; j += 1) {
        const srcK = indices[j];
        outTimes[j] = times[srcK] - t0;
        for (let s = 0; s < stride; s += 1) {
          outValues[j * stride + s] = values[srcK * stride + s];
        }
      }
      for (let j = 1; j < fwdCount; j += 1) {
        const dstJ = fwdCount - 1 + j;
        const srcK = indices[fwdCount - 1 - j];
        outTimes[dstJ] = halfDur + (times[indices[fwdCount - 1]] - times[srcK]);
        for (let s = 0; s < stride; s += 1) {
          outValues[dstJ * stride + s] = values[srcK * stride + s];
        }
      }
      if (track instanceof THREE.QuaternionKeyframeTrack) {
        outTracks.push(new THREE.QuaternionKeyframeTrack(track.name, outTimes, outValues));
      } else if (track instanceof THREE.VectorKeyframeTrack) {
        outTracks.push(new THREE.VectorKeyframeTrack(track.name, outTimes, outValues));
      }
    } else {
      const count = indices.length;
      const outTimes = new Float32Array(count);
      const outValues = new Float32Array(count * stride);
      const t0 = times[indices[0]];
      for (let j = 0; j < count; j += 1) {
        const srcK = indices[j];
        outTimes[j] = Math.max(0, times[srcK] - t0);
        for (let s = 0; s < stride; s += 1) {
          outValues[j * stride + s] = values[srcK * stride + s];
        }
      }
      if (track instanceof THREE.QuaternionKeyframeTrack) {
        outTracks.push(new THREE.QuaternionKeyframeTrack(track.name, outTimes, outValues));
      } else if (track instanceof THREE.VectorKeyframeTrack) {
        outTracks.push(new THREE.VectorKeyframeTrack(track.name, outTimes, outValues));
      }
    }
  }

  if (outTracks.length === 0) return null;
  return new THREE.AnimationClip(outputName, pingPong ? span * 2 : span, outTracks);
}

/**
 * PHASE 5-NPC2: `player.glb` の `StartWalking` 第0フレーム（自然な脱力直立姿勢：腕が体側へ降り、
 * 膝・背筋が自然な日常の立ち姿）を基準に、滑らかな呼吸・わずかな体重移動を含む
 * **4.0秒ループの自然な日常立ち Idle クリップ**を全 NPC 素体へリターゲット生成する。
 *
 * （`player.glb` の `Idle` クリップは腰を落としたアクション／戦闘構え姿勢のため日常市民には不適）
 */
export function buildRelaxedIdleClipFromSource(
  startWalkingOrStandingClip: THREE.AnimationClip,
  sourceRest: SourceRigRestSnapshot,
  targetModel: THREE.Object3D,
  outputClipName: string,
): THREE.AnimationClip | null {
  // まず frame 0 を含む極短クリップをリターゲットして、ターゲット空間の正確な脱力直立クォータニオンを取得
  const singleFrame = sliceClipTimeWindow(
    startWalkingOrStandingClip,
    0,
    0.04,
    false,
    `${outputClipName}_base`,
  );
  if (!singleFrame) return null;

  const baseRetargeted = retargetMixamoClip(
    singleFrame,
    sourceRest,
    targetModel,
    `${outputClipName}_retargeted_base`,
    { lockHorizontalHips: true },
  );
  if (!baseRetargeted) return null;

  targetModel.updateMatrixWorld(true);
  const dstLookup = createNormalizedBoneLookup(targetModel);
  const dstRootInvQ = new THREE.Quaternion();
  targetModel.getWorldQuaternion(dstRootInvQ);
  dstRootInvQ.invert();

  // 4.0秒 9キーフレームの滑らかな呼吸＆微体重移動カーブを生成
  const DURATION = 4.0;
  const STEPS = 8; // 0, 0.5, 1.0, ..., 4.0 (9 keys)
  const times = new Float32Array(STEPS + 1);
  for (let s = 0; s <= STEPS; s += 1) {
    times[s] = (s / STEPS) * DURATION;
  }

  const outTracks: THREE.KeyframeTrack[] = [];

  for (let i = 0; i < baseRetargeted.tracks.length; i += 1) {
    const track = baseRetargeted.tracks[i];
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const rawNodeName = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    const bare = stripMixamoPrefix(rawNodeName);

    if (prop === 'quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
      const baseQ = new THREE.Quaternion(
        track.values[0],
        track.values[1],
        track.values[2],
        track.values[3],
      ).normalize();

      const dstBone = dstLookup.find(bare);
      // ターゲットボーンのレストキャラクター軸からローカル微小揺らぎ軸を算出
      const boneRestCharQ = new THREE.Quaternion();
      if (dstBone) {
        dstBone.getWorldQuaternion(boneRestCharQ);
        boneRestCharQ.premultiply(dstRootInvQ).normalize();
      }
      const boneRestCharQInv = boneRestCharQ.clone().invert();

      const vals = new Float32Array((STEPS + 1) * 4);
      let prevX = 0;
      let prevY = 0;
      let prevZ = 0;
      let prevW = 1;

      for (let s = 0; s <= STEPS; s += 1) {
        const phase = (s / STEPS) * Math.PI * 2;
        const breath = Math.sin(phase); // 1サイクル/4秒（自然な呼吸リズム）
        const sway = Math.sin(phase * 0.5); // ゆるやかな体重移動

        let pitchX = 0;
        let yawY = 0;
        let rollZ = 0;

        if (bare === 'hips') {
          yawY = sway * 0.022;
          rollZ = sway * 0.012;
        } else if (bare === 'spine') {
          pitchX = breath * 0.016;
          yawY = -sway * 0.012;
        } else if (bare === 'spine1') {
          pitchX = breath * 0.018;
        } else if (bare === 'spine2') {
          pitchX = breath * 0.020;
        } else if (bare === 'leftshoulder') {
          rollZ = breath * 0.014;
        } else if (bare === 'rightshoulder') {
          rollZ = -breath * 0.014;
        } else if (bare === 'leftarm') {
          rollZ = -breath * 0.016;
          pitchX = sway * 0.012;
        } else if (bare === 'rightarm') {
          rollZ = breath * 0.016;
          pitchX = -sway * 0.012;
        } else if (bare === 'neck' || bare === 'head') {
          pitchX = -breath * 0.012;
        }

        if (
          Math.abs(pitchX) > 1e-5 ||
          Math.abs(yawY) > 1e-5 ||
          Math.abs(rollZ) > 1e-5
        ) {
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
          _tmpLocalQ.copy(boneRestCharQInv).multiply(_tmpCharDeltaQ).multiply(boneRestCharQ);
          _tmpQ2.copy(baseQ).multiply(_tmpLocalQ).normalize();
        } else {
          _tmpQ2.copy(baseQ);
        }

        if (s > 0) {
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

        vals[s * 4] = _tmpQ2.x;
        vals[s * 4 + 1] = _tmpQ2.y;
        vals[s * 4 + 2] = _tmpQ2.z;
        vals[s * 4 + 3] = _tmpQ2.w;
      }

      outTracks.push(new THREE.QuaternionKeyframeTrack(track.name, times, vals));
    } else if (prop === 'position' && track instanceof THREE.VectorKeyframeTrack) {
      const bx = track.values[0];
      const by = track.values[1];
      const bz = track.values[2];
      const vals = new Float32Array((STEPS + 1) * 3);
      for (let s = 0; s <= STEPS; s += 1) {
        vals[s * 3] = bx;
        vals[s * 3 + 1] = by;
        vals[s * 3 + 2] = bz;
      }
      outTracks.push(new THREE.VectorKeyframeTrack(track.name, times, vals));
    }
  }

  return new THREE.AnimationClip(outputClipName, DURATION, outTracks);
}

/**
 * PHASE 5-NPC2: `player.glb` の `Sitting` クリップから完全着座区間（3.35s..4.38s）を切り出し、
 * シームレス往復ループとして各 NPC 素体へリターゲット生成する（ベンチ休憩用）。
 */
export function buildBenchSitClipFromSource(
  sittingClip: THREE.AnimationClip,
  sourceRest: SourceRigRestSnapshot,
  targetModel: THREE.Object3D,
  outputClipName: string,
): THREE.AnimationClip | null {
  const seatedLoop = sliceClipTimeWindow(
    sittingClip,
    3.35,
    4.38,
    true,
    `${outputClipName}_window`,
  );
  if (!seatedLoop) return null;

  return retargetMixamoClip(seatedLoop, sourceRest, targetModel, outputClipName, {
    lockHorizontalHips: true,
    hipsVerticalScale: 1.0,
    minHipsDy: -0.45,
    maxHipsDy: 0.08,
  });
}

/**
 * PHASE 5-NPC2: `Talking_On_Phone.glb` の通話本編区間（10.5s..34.0s：右手を耳に当てて自然に話す区間）を切り出して
 * 各市民素体へ安全にリターゲット共有する。
 */
export function buildPhoneCallClipFromSource(
  phoneClip: THREE.AnimationClip,
  sourceRest: SourceRigRestSnapshot,
  targetModel: THREE.Object3D,
  outputClipName: string,
): THREE.AnimationClip | null {
  const activeCall = sliceClipTimeWindow(
    phoneClip,
    10.5,
    Math.min(34.0, phoneClip.duration - 0.5),
    false,
    `${outputClipName}_active`,
  );
  if (!activeCall) return null;

  return retargetMixamoClip(activeCall, sourceRest, targetModel, outputClipName, {
    lockHorizontalHips: true,
    hipsVerticalScale: 0.72,
    minHipsDy: -0.14,
    maxHipsDy: 0.10,
  });
}

// ---------------------------------------------------------------------------
// ゼロアロケーション ボーン姿勢制御ヘルパー
// ---------------------------------------------------------------------------

/**
 * キャラクター空間の軸（+X=左, +Y=上, +Z=前）周りの回転をボーンのレスト姿勢へ適用する（フォールバック専用）。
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

  _tmpLocalQ.copy(cap.restCharQInv).multiply(_tmpCharDeltaQ).multiply(cap.restCharQ);
  cap.bone.quaternion.copy(cap.restLocalQ).multiply(_tmpLocalQ).normalize();
}

/**
 * PHASE 5-NPC2: **現在のボーン実姿勢（AnimationMixer.update() 後）** に対し、
 * 真のキャラクター空間軸（+X=左, +Y=上, +Z=前）周りの相対回転を安全に重畳する（ゼロアロケーション）。
 *
 * - 親の傾きやレスト軸差異に関わらず常に正確な方向へ首振り・頷き・お辞儀・体幹前傾を適用。
 */
function addCharDeltaToCurrentBone(
  rootWorldInvQ: THREE.Quaternion,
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

  cap.bone.getWorldQuaternion(_ikCurWorldQ);
  _ikCurCharQ.copy(rootWorldInvQ).multiply(_ikCurWorldQ).normalize();
  // localDelta = curCharQ^-1 * charDelta * curCharQ
  _tmpLocalQ.copy(_ikCurCharQ).invert().multiply(_tmpCharDeltaQ).multiply(_ikCurCharQ);
  cap.bone.quaternion.multiply(_tmpLocalQ).normalize();
}

/**
 * PHASE 5-NPC2: キャラクター空間ターゲット座標 `(targetX, targetY, targetZ)` へ片腕を自然に伸ばす
 * ゼロアロケーション 2関節解析アーム IK オーバーレイ。
 *
 * - 全7素体の実測ボーン長と現在の AnimationMixer 姿勢から直接スイング回転を解くため、
 *   前腕の軸ねじれ・不自然な構えが構造的に発生しない。
 * - `blend`（0..1）で AnimationMixer 姿勢から滑らかに補間適用し、`blend=0` で100%元のアニメへ戻る。
 */
function solveNpcArmToCharTarget(
  rig: HumanoidBoneRig,
  rootInvMat: THREE.Matrix4,
  rootInvQ: THREE.Quaternion,
  isRight: boolean,
  targetX: number,
  targetY: number,
  targetZ: number,
  poleX: number,
  poleY: number,
  poleZ: number,
  blend: number,
): void {
  const clampedBlend = Math.max(0, Math.min(1, blend));
  if (clampedBlend <= 0.005) return;

  const armCap = isRight ? rig.rightArm : rig.leftArm;
  const foreCap = isRight ? rig.rightForeArm : rig.leftForeArm;
  const handCap = isRight ? rig.rightHand : rig.leftHand;
  if (!armCap || !foreCap || !handCap) return;

  const arm = armCap.bone;
  const fore = foreCap.bone;
  const hand = handCap.bone;

  _ikSavedArmQ.copy(arm.quaternion);
  _ikSavedForeQ.copy(fore.quaternion);

  // 現在のキャラクター空間における肩・肘・手首座標を取得
  arm.getWorldPosition(_ikShoulderPos).applyMatrix4(rootInvMat);
  fore.getWorldPosition(_ikElbowPos).applyMatrix4(rootInvMat);
  hand.getWorldPosition(_ikHandPos).applyMatrix4(rootInvMat);

  const l1 = isRight ? rig.rightUpperLen : rig.leftUpperLen;
  const l2 = isRight ? rig.rightLowerLen : rig.leftLowerLen;
  if (l1 < 0.05 || l2 < 0.05) return;

  // 身長比率でターゲット座標を自動スケーリング（1.68m 基準）
  const hScale = rig.refHeightMeters / 1.68;
  _ikTargetPos.set(targetX * hScale, targetY * hScale, targetZ * hScale);

  _ikToTarget.subVectors(_ikTargetPos, _ikShoulderPos);
  let dist = _ikToTarget.length();
  const minDist = Math.max(0.06, Math.abs(l1 - l2) + 0.03);
  const maxDist = (l1 + l2) * 0.985;
  if (dist < 1e-4) {
    _ikToTarget.set(0, -1, 0.2).normalize();
    dist = minDist;
  } else {
    _ikDirU.copy(_ikToTarget).multiplyScalar(1 / dist);
    if (dist > maxDist) dist = maxDist;
    if (dist < minDist) dist = minDist;
    _ikTargetPos.copy(_ikShoulderPos).addScaledVector(_ikDirU, dist);
  }
  _ikDirU.subVectors(_ikTargetPos, _ikShoulderPos).normalize();

  // ポールベクトルを shoulder->target 軸へ直交射影して解剖学的な肘方向を確定
  _ikPoleDir.set(poleX, poleY, poleZ);
  const poleProj = _ikPoleDir.dot(_ikDirU);
  _ikBendDir.copy(_ikPoleDir).addScaledVector(_ikDirU, -poleProj);
  if (_ikBendDir.lengthSq() < 1e-5) {
    _ikBendDir.set(isRight ? -0.6 : 0.6, -0.7, -0.4);
    const p2 = _ikBendDir.dot(_ikDirU);
    _ikBendDir.addScaledVector(_ikDirU, -p2);
  }
  _ikBendDir.normalize();

  // 余弦定理で肩からの射影距離 x と肘の張り出し高さ h を算出
  const xAlong = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const hSq = Math.max(0, l1 * l1 - xAlong * xAlong);
  const hPerp = Math.sqrt(hSq);

  _ikDesiredElbow
    .copy(_ikShoulderPos)
    .addScaledVector(_ikDirU, xAlong)
    .addScaledVector(_ikBendDir, hPerp);

  // 1. 上腕（Arm）: 現在の上腕方向ベクトル -> 目標上腕方向ベクトルへの最小スイング回転
  _ikCurDir.subVectors(_ikElbowPos, _ikShoulderPos);
  _ikWantDir.subVectors(_ikDesiredElbow, _ikShoulderPos);
  if (_ikCurDir.lengthSq() > 1e-6 && _ikWantDir.lengthSq() > 1e-6) {
    _ikCurDir.normalize();
    _ikWantDir.normalize();
    _ikSwingCharQ.setFromUnitVectors(_ikCurDir, _ikWantDir);

    arm.getWorldQuaternion(_ikCurWorldQ);
    _ikCurCharQ.copy(rootInvQ).multiply(_ikCurWorldQ).normalize();
    _ikLocalSwingQ
      .copy(_ikCurCharQ)
      .invert()
      .multiply(_ikSwingCharQ)
      .multiply(_ikCurCharQ);
    _ikTargetArmQ.copy(_ikSavedArmQ).multiply(_ikLocalSwingQ).normalize();

    if (clampedBlend >= 0.999) {
      arm.quaternion.copy(_ikTargetArmQ);
    } else {
      arm.quaternion.copy(_ikSavedArmQ).slerp(_ikTargetArmQ, clampedBlend).normalize();
    }
    arm.updateMatrixWorld(true);
  }

  // 2. 前腕（ForeArm）: 上腕更新後の実肘・実手首位置から目標手首方向へ最小スイング回転
  fore.getWorldPosition(_ikElbowPos).applyMatrix4(rootInvMat);
  hand.getWorldPosition(_ikHandPos).applyMatrix4(rootInvMat);

  _ikCurDir.subVectors(_ikHandPos, _ikElbowPos);
  _ikWantDir.subVectors(_ikTargetPos, _ikElbowPos);
  if (_ikCurDir.lengthSq() > 1e-6 && _ikWantDir.lengthSq() > 1e-6) {
    _ikCurDir.normalize();
    _ikWantDir.normalize();
    _ikSwingCharQ.setFromUnitVectors(_ikCurDir, _ikWantDir);

    fore.getWorldQuaternion(_ikCurWorldQ);
    _ikCurCharQ.copy(rootInvQ).multiply(_ikCurWorldQ).normalize();
    _ikLocalSwingQ
      .copy(_ikCurCharQ)
      .invert()
      .multiply(_ikSwingCharQ)
      .multiply(_ikCurCharQ);
    _ikTargetForeQ.copy(_ikSavedForeQ).multiply(_ikLocalSwingQ).normalize();

    if (clampedBlend >= 0.999) {
      fore.quaternion.copy(_ikTargetForeQ);
    } else {
      fore.quaternion.copy(_ikSavedForeQ).slerp(_ikTargetForeQ, clampedBlend).normalize();
    }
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
  const rollSign = isRight ? 1 : -1;

  for (let i = 0; i < fingers.length; i += 1) {
    const f = fingers[i];
    if (clamped <= 1e-3) {
      f.bone.quaternion.copy(f.restLocalQ);
      continue;
    }
    const isThumb = i < 3;
    const curlAngle = (isThumb ? 0.42 : 0.68) * clamped;
    _tmpCharDeltaQ.identity();
    if (isThumb) {
      _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Y, rollSign * -0.42 * clamped);
      _tmpCharDeltaQ.multiply(_tmpDeltaQ);
      _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_X, 0.22 * clamped);
      _tmpCharDeltaQ.multiply(_tmpDeltaQ);
      _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Z, rollSign * curlAngle);
      _tmpCharDeltaQ.multiply(_tmpDeltaQ);
    } else {
      _tmpDeltaQ.setFromAxisAngle(AXIS_CHAR_Z, rollSign * curlAngle);
      _tmpCharDeltaQ.multiply(_tmpDeltaQ);
    }
    _tmpLocalQ.copy(f.restCharQInv).multiply(_tmpCharDeltaQ).multiply(f.restCharQ);
    f.bone.quaternion.copy(f.restLocalQ).multiply(_tmpLocalQ).normalize();
  }
}

/**
 * PHASE 5-NPC2: リターゲットクリップ待機中またはフォールバック時に Tポーズ滑走を 100% 防止する
 * 手続き型ヒューマノイド全身アニメーション（ゼロアロケーション）。
 *
 * - 旧 5-NPC1 の前腕軸バグを修正：Tポーズでは腕長軸は ±X のため、肘の自然な前方曲げは ±Y 軸回転（左=-Y, 右=+Y）で適用。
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
  const breath = Math.sin(timeSec * 1.65);

  if (mode === 'bench_sit') {
    const sway = Math.sin(timeSec * 0.7) * 0.015;
    if (rig.hips) {
      rig.hips.bone.position
        .copy(rig.hipsRestLocalPos)
        .addScaledVector(rig.hipsParentUpPerMeter, -0.34 + breath * 0.004);
      setBoneFromRestWithCharEuler(rig.hips, -0.06, sway, 0);
    }
    setBoneFromRestWithCharEuler(rig.spine, -0.04 + breath * 0.012, 0, 0);
    setBoneFromRestWithCharEuler(rig.spine1, -0.02 + breath * 0.012, 0, 0);
    setBoneFromRestWithCharEuler(rig.spine2, 0.02 + breath * 0.01, 0, 0);
    setBoneFromRestWithCharEuler(rig.neck, 0.04, 0, 0);
    setBoneFromRestWithCharEuler(rig.head, 0.02, 0, 0);

    // 座り姿勢：太もも水平前方(-1.48 rad around +X)、膝90°曲げ(+1.48 rad)、足首フラット
    setBoneFromRestWithCharEuler(rig.leftUpLeg, -1.48, 0.04, 0.05);
    setBoneFromRestWithCharEuler(rig.leftLeg, 1.48, 0, 0);
    setBoneFromRestWithCharEuler(rig.leftFoot, 0.02, 0, 0);
    setBoneFromRestWithCharEuler(rig.rightUpLeg, -1.48, -0.04, -0.05);
    setBoneFromRestWithCharEuler(rig.rightLeg, 1.48, 0, 0);
    setBoneFromRestWithCharEuler(rig.rightFoot, 0.02, 0, 0);

    // 腕を太もも横へ自然に下ろす（肘曲げは左 -Y / 右 +Y）
    setBoneFromRestWithCharEuler(rig.leftShoulder, 0, 0, -0.06);
    setBoneFromRestWithCharEuler(rig.leftArm, -0.18, 0.05, -1.28);
    setBoneFromRestWithCharEuler(rig.leftForeArm, 0, -0.62, 0);
    setBoneFromRestWithCharEuler(rig.leftHand, 0, 0, 0);

    setBoneFromRestWithCharEuler(rig.rightShoulder, 0, 0, 0.06);
    setBoneFromRestWithCharEuler(rig.rightArm, -0.18, -0.05, 1.28);
    setBoneFromRestWithCharEuler(rig.rightForeArm, 0, 0.62, 0);
    setBoneFromRestWithCharEuler(rig.rightHand, 0, 0, 0);
    return;
  }

  if (mode === 'idle' || mode === 'phone_call') {
    const sway = Math.sin(timeSec * 0.75) * 0.018;
    if (rig.hips) {
      rig.hips.bone.position
        .copy(rig.hipsRestLocalPos)
        .addScaledVector(rig.hipsParentUpPerMeter, breath * 0.004 - 0.008);
      setBoneFromRestWithCharEuler(rig.hips, 0.0, sway, sway * 0.4);
    }
    setBoneFromRestWithCharEuler(rig.spine, 0.01 + breath * 0.012, -sway * 0.4, 0);
    setBoneFromRestWithCharEuler(rig.spine1, 0.01 + breath * 0.01, 0, 0);
    setBoneFromRestWithCharEuler(rig.spine2, 0.01 + breath * 0.012, 0, 0);
    setBoneFromRestWithCharEuler(rig.neck, -0.01, 0, 0);
    setBoneFromRestWithCharEuler(rig.head, -0.01, 0, 0);

    // 自然な脱力直立の脚スタンス
    setBoneFromRestWithCharEuler(rig.leftUpLeg, -0.02, 0.03, 0.025);
    setBoneFromRestWithCharEuler(rig.leftLeg, 0.05, 0, 0);
    setBoneFromRestWithCharEuler(rig.leftFoot, -0.03, 0, 0);
    setBoneFromRestWithCharEuler(rig.rightUpLeg, -0.02, -0.03, -0.025);
    setBoneFromRestWithCharEuler(rig.rightLeg, 0.05, 0, 0);
    setBoneFromRestWithCharEuler(rig.rightFoot, -0.03, 0, 0);

    // 腕を体側へ自然に下ろし、肘を軽く前へ緩める（左肘=-Y, 右肘=+Y）
    setBoneFromRestWithCharEuler(rig.leftShoulder, 0, 0, -0.08);
    setBoneFromRestWithCharEuler(rig.leftArm, 0.04, 0.02, -1.32 - breath * 0.014);
    setBoneFromRestWithCharEuler(rig.leftForeArm, 0, -0.22, 0);
    setBoneFromRestWithCharEuler(rig.leftHand, 0, 0, 0);

    setBoneFromRestWithCharEuler(rig.rightShoulder, 0, 0, 0.08);
    setBoneFromRestWithCharEuler(rig.rightArm, 0.04, -0.02, 1.32 + breath * 0.014);
    setBoneFromRestWithCharEuler(rig.rightForeArm, 0, 0.22, 0);
    setBoneFromRestWithCharEuler(rig.rightHand, 0, 0, 0);
    return;
  }

  // walk / jog サイクル
  const isJog = mode === 'jog';
  const amp = Math.max(0.25, Math.min(1.2, speedRatio));
  const hipStride = (isJog ? 0.62 : 0.42) * amp;
  const kneeLift = (isJog ? 1.05 : 0.58) * amp;
  const armSwing = (isJog ? 0.68 : 0.38) * amp;
  const bobAmp = (isJog ? 0.044 : 0.022) * amp;
  const leanFwd = isJog ? 0.12 : 0.035;

  const hipBob = Math.abs(c) * bobAmp - bobAmp * 0.52;
  if (rig.hips) {
    rig.hips.bone.position
      .copy(rig.hipsRestLocalPos)
      .addScaledVector(rig.hipsParentUpPerMeter, hipBob);
    setBoneFromRestWithCharEuler(
      rig.hips,
      leanFwd * 0.4,
      s * (isJog ? 0.10 : 0.065) * amp,
      c * (isJog ? 0.035 : 0.024) * amp,
    );
  }

  setBoneFromRestWithCharEuler(rig.spine, leanFwd * 0.35, -s * 0.045 * amp, 0);
  setBoneFromRestWithCharEuler(rig.spine1, leanFwd * 0.25, -s * 0.04 * amp, 0);
  setBoneFromRestWithCharEuler(rig.spine2, leanFwd * 0.2, -s * 0.05 * amp, 0);
  setBoneFromRestWithCharEuler(rig.neck, -leanFwd * 0.4, 0, 0);
  setBoneFromRestWithCharEuler(rig.head, -leanFwd * 0.4, s * 0.025, 0);

  const lHipFwd = s * hipStride;
  const rHipFwd = -s * hipStride;
  const lKneeBend = Math.max(0.05, -c * kneeLift + (isJog ? 0.26 : 0.10));
  const rKneeBend = Math.max(0.05, c * kneeLift + (isJog ? 0.26 : 0.10));

  setBoneFromRestWithCharEuler(rig.leftUpLeg, -lHipFwd, 0, 0.02);
  setBoneFromRestWithCharEuler(rig.leftLeg, lKneeBend, 0, 0);
  setBoneFromRestWithCharEuler(rig.leftFoot, -lKneeBend * 0.32 + lHipFwd * 0.22, 0, 0);

  setBoneFromRestWithCharEuler(rig.rightUpLeg, -rHipFwd, 0, -0.02);
  setBoneFromRestWithCharEuler(rig.rightLeg, rKneeBend, 0, 0);
  setBoneFromRestWithCharEuler(rig.rightFoot, -rKneeBend * 0.32 + rHipFwd * 0.22, 0, 0);

  // 左右腕（自然な体側スイング＋正しい肘曲げ軸: 左=-Y, 右=+Y）
  const lArmFwd = -s * armSwing;
  const rArmFwd = s * armSwing;
  const elbowBase = isJog ? 1.25 : 0.26;
  const lElbow = elbowBase + Math.max(0, lArmFwd) * 0.32;
  const rElbow = elbowBase + Math.max(0, rArmFwd) * 0.32;

  setBoneFromRestWithCharEuler(rig.leftShoulder, 0, 0, -0.08);
  setBoneFromRestWithCharEuler(rig.leftArm, -lArmFwd, 0.04, isJog ? -1.24 : -1.32);
  setBoneFromRestWithCharEuler(rig.leftForeArm, 0, -lElbow, 0);
  setBoneFromRestWithCharEuler(rig.leftHand, 0, 0, 0);

  setBoneFromRestWithCharEuler(rig.rightShoulder, 0, 0, 0.08);
  setBoneFromRestWithCharEuler(rig.rightArm, -rArmFwd, -0.04, isJog ? 1.24 : 1.32);
  setBoneFromRestWithCharEuler(rig.rightForeArm, 0, rElbow, 0);
  setBoneFromRestWithCharEuler(rig.rightHand, 0, 0, 0);
}

/**
 * PHASE 5-NPC2: AnimationMixer.update()（または手続き型歩行）の **必ず直後** に呼ぶ
 * ゼロアロケーション姿勢オーバーレイ。
 *
 * - 強引な絶対オイラー上書きを完全廃止し、頭部・体幹は現在姿勢からの相対回転、
 *   腕ジェスチャー（傘・スマホ・自販機ボタン・会話身振り・コーヒー）は 2関節解析 IK による滑らかブレンドを適用。
 * - 状態終了時は指ボーン含む全制御ボーンを 100% クリーン復帰させ、直後に `rig.root.updateMatrixWorld(true)` を実行。
 */
export function applyPostMixerHumanoidOverlay(
  rig: HumanoidBoneRig,
  params: PostMixerOverlayParams,
): void {
  const {
    headYaw,
    headPitch,
    torsoPitch,
    torsoYaw,
    phoneCallBlend,
    phoneCheckBlend,
    umbrellaBlend,
    rainShieldBlend,
    vendingPressBlend,
    chatGestureBlend,
    coffeeHoldBlend,
    leftCarryBlend,
    timeSec,
    phaseOffset,
  } = params;

  const hasHeadOrTorso =
    Math.abs(headYaw) > 0.004 ||
    Math.abs(headPitch) > 0.004 ||
    Math.abs(torsoPitch) > 0.004 ||
    Math.abs(torsoYaw) > 0.004;

  const hasRightArmIk =
    umbrellaBlend > 0.01 ||
    rainShieldBlend > 0.01 ||
    phoneCallBlend > 0.01 ||
    phoneCheckBlend > 0.01 ||
    vendingPressBlend > 0.01 ||
    chatGestureBlend > 0.01;

  const hasLeftArmIk = coffeeHoldBlend > 0.01 || chatGestureBlend > 0.25;
  const hasAnyOverlay =
    hasHeadOrTorso || hasRightArmIk || hasLeftArmIk || leftCarryBlend > 0.01;

  if (!hasAnyOverlay) {
    if (rig.hadActiveOverlay) {
      applyFingerGripCurl(rig.rightFingers, 0, true);
      applyFingerGripCurl(rig.leftFingers, 0, false);
      rig.hadActiveOverlay = false;
    }
    rig.root.updateMatrixWorld(true);
    return;
  }

  rig.hadActiveOverlay = true;

  // ミキサー更新後の最新ワールド行列を確定してから相対回転・2関節 IK を計算
  rig.root.updateMatrixWorld(true);
  rig.root.getWorldQuaternion(_rootWorldQ);
  _rootInvQ.copy(_rootWorldQ).invert();

  // 1. 体幹の自然な前傾（自販機取り出し口確認・お辞儀・ベンチ背もたれ）＆ひねり
  if (Math.abs(torsoPitch) > 0.004 || Math.abs(torsoYaw) > 0.004) {
    addCharDeltaToCurrentBone(_rootInvQ, rig.spine, torsoPitch * 0.42, torsoYaw * 0.35, 0);
    addCharDeltaToCurrentBone(_rootInvQ, rig.spine1, torsoPitch * 0.33, torsoYaw * 0.35, 0);
    addCharDeltaToCurrentBone(_rootInvQ, rig.spine2, torsoPitch * 0.25, torsoYaw * 0.30, 0);
    rig.root.updateMatrixWorld(true);
  }

  // 2. 頭部・首の自然な視線（首35%＋頭65%で機械的な首折れを防止）
  if (Math.abs(headYaw) > 0.004 || Math.abs(headPitch) > 0.004) {
    addCharDeltaToCurrentBone(_rootInvQ, rig.neck, headPitch * 0.35, headYaw * 0.35, 0);
    addCharDeltaToCurrentBone(_rootInvQ, rig.head, headPitch * 0.65, headYaw * 0.65, 0);
  }

  // 3. 2関節解析アーム IK オーバーレイ（必要な場合のみ rootInvMat を算出）
  let rightGripCurl = 0;
  let leftGripCurl = 0;

  if (hasRightArmIk || hasLeftArmIk) {
    rig.root.updateMatrixWorld(true);
    _rootInvMat.copy(rig.root.matrixWorld).invert();
  }

  // 3a. 右腕（優先順位: 傘 > 雨天頭かばい > 自販機ボタン > 通話 > スマホ確認 > 会話ジェスチャー）
  if (umbrellaBlend > 0.01) {
    const b = Math.min(1, umbrellaBlend);
    const sway = Math.sin(timeSec * 1.7 + phaseOffset) * 0.018 * b;
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      true,
      -0.21 + sway,
      1.20,
      0.26,
      -0.65,
      -0.75,
      -0.35,
      b,
    );
    rightGripCurl = b;
  } else if (rainShieldBlend > 0.01) {
    const b = Math.min(1, rainShieldBlend);
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      true,
      -0.12,
      1.52,
      0.16,
      -0.75,
      -0.25,
      0.45,
      b,
    );
    rightGripCurl = 0.22 * b;
  } else if (vendingPressBlend > 0.01) {
    // 自販機のボタン位置（肩やや下・前方）へ右手を伸ばす自然な動作
    const b = Math.min(1, vendingPressBlend);
    const pressJitter = Math.sin(timeSec * 3.8 + phaseOffset) * 0.025 * b;
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      true,
      -0.11,
      1.24 + pressJitter * 0.5,
      0.44 + pressJitter,
      -0.62,
      -0.72,
      -0.25,
      b,
    );
    rightGripCurl = 0.25 * b;
  } else if (phoneCallBlend > 0.01) {
    // 右耳付近へスマホを自然に構える
    const b = Math.min(1, phoneCallBlend);
    const micro = Math.sin(timeSec * 2.1 + phaseOffset) * 0.012 * b;
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      true,
      -0.145,
      1.49 + micro,
      0.065,
      -0.82,
      -0.48,
      0.18,
      b,
    );
    rightGripCurl = 0.85 * b;
  } else if (phoneCheckBlend > 0.01) {
    // 胸の前でスマートフォン画面を自然に眺める
    const b = Math.min(1, phoneCheckBlend);
    const bob = Math.sin(timeSec * 1.4 + phaseOffset) * 0.01 * b;
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      true,
      -0.10,
      1.15 + bob,
      0.30,
      -0.68,
      -0.68,
      -0.28,
      b,
    );
    rightGripCurl = 0.78 * b;
  } else if (chatGestureBlend > 0.01) {
    // 2人組立ち話：話し手の自然な軽い手振り
    const b = Math.min(1, chatGestureBlend);
    const g1 = Math.sin(timeSec * 2.3 + phaseOffset);
    const g2 = Math.cos(timeSec * 1.4 + phaseOffset * 1.3);
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      true,
      -0.19 + g2 * 0.055,
      1.06 + g1 * 0.065,
      0.28 + Math.abs(g1) * 0.05,
      -0.75,
      -0.65,
      -0.35,
      b * 0.82,
    );
    rightGripCurl = 0.12 * b;
  }

  // 3b. 左腕（コーヒー保持 or 会話の控えめな相槌手振り。バッグ手持ち時は腕をねじらず自然スイング維持）
  if (coffeeHoldBlend > 0.01) {
    const b = Math.min(1, coffeeHoldBlend);
    const bob = Math.sin(timeSec * 1.8 + phaseOffset) * 0.01 * b;
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      false,
      0.16,
      1.09 + bob,
      0.26,
      0.70,
      -0.65,
      -0.35,
      b,
    );
    leftGripCurl = 0.85 * b;
  } else if (chatGestureBlend > 0.25 && leftCarryBlend < 0.5) {
    const b = Math.min(1, (chatGestureBlend - 0.25) / 0.75) * 0.55;
    const g = Math.sin(timeSec * 1.9 + phaseOffset + 1.4);
    solveNpcArmToCharTarget(
      rig,
      _rootInvMat,
      _rootInvQ,
      false,
      0.20 + g * 0.04,
      1.02 + Math.abs(g) * 0.05,
      0.24,
      0.75,
      -0.65,
      -0.35,
      b,
    );
  } else if (leftCarryBlend > 0.01) {
    // バッグ持ち時は自然な歩行・待機腕ポーズをそのまま活かし、指の握り込みのみ適用
    leftGripCurl = 0.82 * Math.min(1, leftCarryBlend);
  }

  applyFingerGripCurl(rig.rightFingers, rightGripCurl, true);
  applyFingerGripCurl(rig.leftFingers, leftGripCurl, false);

  // ボーン書込み直後に必ずワールド行列を最新化（傘・スマホ・頭部アタッチメントの同期保証）
  rig.root.updateMatrixWorld(true);
}

/**
 * PHASE 4-C: SWAT 警察隊員用の「停止・警告」片手挙上ジェスチャー（ゼロアロケーション 2関節IK）。
 * - `warningBlend01 <= 0.005` のときはオーバーレイを無効化し、指ボーンをクリーン復元する。
 */
export function applyOfficerWarningGesture(
  rig: HumanoidBoneRig,
  warningBlend01: number,
  timeSec: number,
): void {
  const b = Math.max(0, Math.min(1, warningBlend01));
  if (b <= 0.005) {
    if (rig.hadActiveOverlay) {
      applyFingerGripCurl(rig.rightFingers, 0, true);
      applyFingerGripCurl(rig.leftFingers, 0, false);
      rig.hadActiveOverlay = false;
    }
    return;
  }

  rig.hadActiveOverlay = true;
  rig.root.updateMatrixWorld(true);
  rig.root.getWorldQuaternion(_rootWorldQ);
  _rootInvQ.copy(_rootWorldQ).invert();

  // 凛々しい軽い前傾姿勢
  addCharDeltaToCurrentBone(_rootInvQ, rig.spine1, 0.02 * b, 0, 0);
  addCharDeltaToCurrentBone(_rootInvQ, rig.spine2, 0.025 * b, 0, 0);
  rig.root.updateMatrixWorld(true);
  _rootInvMat.copy(rig.root.matrixWorld).invert();

  // 右手を肩〜胸の高さ前方へ出して制止（STOP / HALT）の警告モーション
  const pulse = Math.sin(timeSec * 3.2) * 0.016 * b;
  solveNpcArmToCharTarget(
    rig,
    _rootInvMat,
    _rootInvQ,
    true,
    -0.16,
    1.32 + pulse,
    0.43 + pulse * 0.6,
    -0.62,
    -0.68,
    -0.24,
    b,
  );
  // 左手は腰脇で自然に構える
  solveNpcArmToCharTarget(
    rig,
    _rootInvMat,
    _rootInvQ,
    false,
    0.24,
    0.95,
    0.16,
    0.72,
    -0.55,
    -0.36,
    b * 0.58,
  );

  applyFingerGripCurl(rig.rightFingers, 0.06 * b, true);
  applyFingerGripCurl(rig.leftFingers, 0.25 * b, false);
  rig.root.updateMatrixWorld(true);
}

/**
 * PHASE 3-B1: プール再割り当て・状態遷移時に、Hips のローカル座標オフセットや
 * 全制御ボーン（体幹・脚・腕・指）の回転を初期レスト姿勢へ即座に復元する（ゼロアロケーション）。
 */
export function resetHumanoidRigToRest(rig: HumanoidBoneRig): void {
  if (rig.hips) {
    rig.hips.bone.position.copy(rig.hipsRestLocalPos);
    rig.hips.bone.quaternion.copy(rig.hips.restLocalQ);
  }
  const resetCap = (cap: CapturedBoneRest | null): void => {
    if (cap) {
      cap.bone.quaternion.copy(cap.restLocalQ);
    }
  };
  resetCap(rig.spine);
  resetCap(rig.spine1);
  resetCap(rig.spine2);
  resetCap(rig.neck);
  resetCap(rig.head);
  resetCap(rig.leftUpLeg);
  resetCap(rig.leftLeg);
  resetCap(rig.leftFoot);
  resetCap(rig.rightUpLeg);
  resetCap(rig.rightLeg);
  resetCap(rig.rightFoot);
  resetCap(rig.leftShoulder);
  resetCap(rig.leftArm);
  resetCap(rig.leftForeArm);
  resetCap(rig.leftHand);
  resetCap(rig.rightShoulder);
  resetCap(rig.rightArm);
  resetCap(rig.rightForeArm);
  resetCap(rig.rightHand);

  for (let i = 0; i < rig.rightFingers.length; i += 1) {
    rig.rightFingers[i].bone.quaternion.copy(rig.rightFingers[i].restLocalQ);
  }
  for (let i = 0; i < rig.leftFingers.length; i += 1) {
    rig.leftFingers[i].bone.quaternion.copy(rig.leftFingers[i].restLocalQ);
  }
  rig.hadActiveOverlay = false;
  rig.root.updateMatrixWorld(true);
}

/**
 * 任意のボーンの平均ワールドスケールを計測して、ローカル空間→メートル空間の補正倍率を返す。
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
