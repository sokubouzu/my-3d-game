import * as THREE from 'three';
import {
  HERO_VEHICLE_CONFIG,
  type HeroVehicleConfig,
  type WheelSlot,
} from './vehicleConfig';
import {
  cloneSharedVehicleScene,
  computeAccurateModelBox,
  createVehicleGroundAoDecal,
  loadSharedVehicleTemplate,
  sanitizeVehicleMaterials,
} from './vehicleAssetCache';
import { createVehicleLightRig } from './vehicleLights';
import { VehicleDamageVisualController } from './vehicleDamageVisuals';

export interface WheelRig {
  slot: WheelSlot;
  steerable: boolean;
  /** Y 軸周りでステアリング回転するピボット（車両ローカル空間） */
  steerPivot: THREE.Group;
  /** X 軸周りで前後回転するピボット（steerPivot の子、前進時 +X 回転） */
  spinPivot: THREE.Group;
  /** 実測タイヤ半径 (m) */
  radiusMeters: number;
  /** 実際にアタッチできたノード名一覧 */
  attachedNodes: string[];
}

export interface SteeringWheelRig {
  node: THREE.Object3D;
  baseQuaternion: THREE.Quaternion;
  ratio: number;
}

export interface BicycleCrankRig {
  /** ボトムブラケット中心で X 軸回転するクランク＋チェーンリングピボット（bodyGroup の子） */
  crankPivot: THREE.Group;
  /** 左ペダル軸ピボット（crankPivot の子、逆回転で地面と水平維持） */
  leftPedalPivot: THREE.Group;
  /** 右ペダル軸ピボット（crankPivot の子、逆回転で地面と水平維持） */
  rightPedalPivot: THREE.Group;
  /** ボトムブラケット中心（bodyGroup ローカル m） */
  bottomBracket: THREE.Vector3;
  /** クランク角 0 時の左ペダル軸オフセット（BB 基準 m） */
  initialLeftOffset: THREE.Vector3;
  /** クランク角 0 時の右ペダル軸オフセット（BB 基準 m） */
  initialRightOffset: THREE.Vector3;
  /** 元 GLB ペダルの水平補正角 (rad) */
  pedalLevelOffsetX: number;
  /** 直進時の左ハンドルグリップ中心（bodyGroup ローカル m） */
  leftGrip: THREE.Vector3;
  /** 直進時の右ハンドルグリップ中心（bodyGroup ローカル m） */
  rightGrip: THREE.Vector3;
  /** フロントフォーク旋回ピボット（bodyGroup ローカル m） */
  forkPivot: THREE.Vector3;
}

export interface VehicleRig {
  wheels: Record<WheelSlot, WheelRig | null>;
  steeringWheel: SteeringWheelRig | null;
  forkSteerPivot: THREE.Group | null;
  bicycleCrank: BicycleCrankRig | null;
  boundWheelCount: number;
}

export interface VehicleDimensions {
  width: number;
  height: number;
  length: number;
}

export interface LoadedHeroVehicle {
  config: HeroVehicleConfig;
  /** ワールド配置用ルート（position.y = 0 固定、+Z 正面） */
  root: THREE.Group;
  /** 車体バンク（ロール角）回転用グループ（root の子） */
  bodyGroup: THREE.Group;
  /** バイク乗車時のプレイヤー搭乗アンカー（bodyGroup の子としてバンクに追従） */
  riderAnchor: THREE.Group;
  /** 2-B の車輪回転・ステアリング制御用リグ */
  rig: VehicleRig;
  /** 5-B: 車体デフォーム（凹み）・擦り傷/煤・ライト破損の段階的損傷ビジュアル制御 */
  damageVisuals: VehicleDamageVisualController;
  /** スケール正規化後の実測寸法 (m) */
  dimensions: VehicleDimensions;
  /** 前輪ステアリング角（rad, 左=+ / 右=-）とハンドル回転を更新（2-B用フック） */
  setSteerAngle: (radians: number) => void;
  /** 全4輪の回転角を加算更新（rad, 前進=+）（2-B用フック） */
  addWheelSpin: (deltaRadians: number) => void;
  /** PHASE 5-F3b: 自転車クランクの回転角（rad, 前進=+）と左右ペダルの水平逆回転を更新 */
  setCrankAngle: (radians: number) => void;
  /** 車体のロール角（バンク演出、rad: 負=左傾き / 正=右傾き）を更新 */
  setLeanRoll: (radians: number) => void;
  /** ヘッドライト・テールランプの発光強度を更新（0=消灯, 0.8=夕方, 1.0=夜） */
  setLightsIntensity: (factor: number) => void;
  /** PHASE 5-VEH1: ブレーキ灯の点灯・消灯を更新 */
  setBrakeLight: (braking: boolean) => void;
  /** リソース破棄 */
  dispose: () => void;
}

const WHEEL_SLOTS: readonly WheelSlot[] = [
  'frontLeft',
  'frontRight',
  'rearLeft',
  'rearRight',
];
const LOCAL_Z_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * 作業ID 2-A: 主役車両 GLB を読み込み、現実的スケール・正面向き(+Z)・厳密接地(Y=0)へ正規化し、
 * 作業ID 2-B で即座に車輪回転・ステアリング制御できるピボットリグを構築する。
 */
export async function loadHeroVehicle(
  maxAnisotropy: number,
  config: HeroVehicleConfig = HERO_VEHICLE_CONFIG,
): Promise<LoadedHeroVehicle> {
  const templateEntry = await loadSharedVehicleTemplate(config.url);
  // ジオメトリ・テクスチャは共有しつつマテリアル本体のみ複製（損傷・煤が他個体へ波及するのを防止）
  const model = cloneSharedVehicleScene(templateEntry, true);
  const instanceOwnedGeometries = new Set<THREE.BufferGeometry>();

  // 5-B2 / 5-VEH1: 正規化・BBox 計測前に GLB 内の不要ノード（平面ベイク影プレーン等）を除去
  if (config.excludeNodeNames && config.excludeNodeNames.length > 0) {
    const excludeSet = new Set(config.excludeNodeNames);
    const toRemove: THREE.Object3D[] = [];
    model.traverse((obj) => {
      if (excludeSet.has(obj.name)) {
        toRemove.push(obj);
      }
    });
    for (const target of toRemove) {
      target.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material)
          ? child.material
          : [child.material];
        for (const mat of mats) {
          mat?.dispose();
        }
      });
      target.parent?.remove(target);
    }
  }

  // M1 iPad Air 向けテクスチャ異方性・シャドウ・PBR/transmission 正規化
  sanitizeVehicleMaterials(
    model,
    maxAnisotropy,
    config.castShadow,
    config.materialSanitizeProfile,
  );

  // 1. 元モデルのバウンディングボックス計測と全長スケーリング（SkinnedMesh のバインドポーズも正確計測）
  model.position.set(0, 0, 0);
  model.rotation.set(0, config.modelForwardCorrectionY, 0);
  model.scale.set(1, 1, 1);
  model.updateMatrixWorld(true);

  const rawBox = computeAccurateModelBox(model, new THREE.Box3());
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawLength = Math.max(rawSize.x, rawSize.z);
  const baseScale =
    rawLength > 0.0001 ? config.targetLengthMeters / rawLength : 1.0;

  const mulX = config.scaleMultiplier?.x ?? 1.0;
  const mulY = config.scaleMultiplier?.y ?? 1.0;
  const mulZ = config.scaleMultiplier?.z ?? 1.0;
  model.scale.set(baseScale * mulX, baseScale * mulY, baseScale * mulZ);
  model.updateMatrixWorld(true);

  const scaledBox = computeAccurateModelBox(model, new THREE.Box3());
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  const scaledSize = scaledBox.getSize(new THREE.Vector3());

  // 2. 水平中心を原点に揃え、底面を Y = 0 へ厳密接地
  model.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
  model.updateMatrixWorld(true);

  // 3. 空の親 Group（root: position.y = 0 固定、+Z 正面）配下にバンク用 bodyGroup と搭乗アンカーを構築
  const root = new THREE.Group();
  root.name = config.id;

  const bodyGroup = new THREE.Group();
  bodyGroup.name = `${config.id}_body_lean`;
  bodyGroup.add(model);

  const riderAnchor = new THREE.Group();
  riderAnchor.name = `${config.id}_rider_anchor`;
  bodyGroup.add(riderAnchor);

  root.add(bodyGroup);
  root.updateMatrixWorld(true);

  const rig = buildVehicleRig(
    bodyGroup,
    model,
    config,
    instanceOwnedGeometries,
  );

  const dimensions: VehicleDimensions = {
    width: config.colliderWidthOverride ?? scaledSize.x,
    height: config.bodyHeightOverrideMeters ?? scaledSize.y,
    length: scaledSize.z,
  };

  // PHASE 5-VEH1: 全車両の車体下に共有ベイク接地影（AOデカール）を適用し、castShadow 追加 0 で浮きを防止
  const groundAo = createVehicleGroundAoDecal(
    dimensions.width,
    dimensions.length,
  );
  root.add(groundAo.mesh);

  // 4. 初期ワールド座標・向きを設定（Y = 0 厳守）
  root.position.set(config.initialPosition.x, 0, config.initialPosition.z);
  root.rotation.set(0, config.initialRotationY, 0);
  root.updateMatrixWorld(true);

  // 3-G / 5-B2 / 5-Fix2 / 5-F1 / 5-VEH1: ヘッドライト・テールランプ発光リグ
  const lightRig = createVehicleLightRig(
    config.type,
    dimensions,
    config.lightLayout,
    bodyGroup,
  );
  bodyGroup.add(lightRig.group);

  // 5-B / 5-F1: 車体局所デフォーム（凹み）・擦り傷/煤・ライト破損の段階的損傷ビジュアル制御
  const damageVisuals = new VehicleDamageVisualController(
    bodyGroup,
    model,
    rig,
    lightRig,
    config.type,
    dimensions,
    Boolean(config.damageImmune),
  );

  const tempSteerQuat = new THREE.Quaternion();

  const setSteerAngle = (radians: number): void => {
    if (rig.forkSteerPivot) {
      // PHASE 5-F1: 自転車はヘッドチューブ軸ピボットでフォーク・ハンドル・カゴ・前輪を一体旋回
      rig.forkSteerPivot.rotation.y = radians;
    } else {
      for (const slot of WHEEL_SLOTS) {
        const wheel = rig.wheels[slot];
        if (wheel && wheel.steerable) {
          wheel.steerPivot.rotation.y = radians;
        }
      }
    }
    if (rig.steeringWheel) {
      tempSteerQuat.setFromAxisAngle(
        LOCAL_Z_AXIS,
        radians * rig.steeringWheel.ratio,
      );
      rig.steeringWheel.node.quaternion
        .copy(rig.steeringWheel.baseQuaternion)
        .multiply(tempSteerQuat);
    }
  };

  const addWheelSpin = (deltaRadians: number): void => {
    for (const slot of WHEEL_SLOTS) {
      const wheel = rig.wheels[slot];
      if (wheel) {
        wheel.spinPivot.rotation.x += deltaRadians;
      }
    }
  };

  const setCrankAngle = (radians: number): void => {
    const crank = rig.bicycleCrank;
    if (!crank) return;
    crank.crankPivot.rotation.x = radians;
    const pedalCounterRot = crank.pedalLevelOffsetX - radians;
    crank.leftPedalPivot.rotation.x = pedalCounterRot;
    crank.rightPedalPivot.rotation.x = pedalCounterRot;
  };
  // 初期駐輪状態でもペダル面を地面と水平に揃える
  setCrankAngle(0);

  const setLeanRoll = (radians: number): void => {
    bodyGroup.rotation.z = radians;
  };

  const setLightsIntensity = (factor: number): void => {
    lightRig.setIntensity(factor);
  };

  const setBrakeLight = (braking: boolean): void => {
    lightRig.setBraking(braking);
  };

  const dispose = (): void => {
    damageVisuals.dispose();
    bodyGroup.remove(lightRig.group);
    lightRig.dispose();
    root.remove(groundAo.mesh);
    groundAo.dispose();

    // 共有テンプレートのジオメトリ・テクスチャは維持し、インスタンス固有のサブジオメトリと複製マテリアルのみ破棄
    for (const g of instanceOwnedGeometries) {
      g.dispose();
    }
    instanceOwnedGeometries.clear();

    const disposedMaterials = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || disposedMaterials.has(mat)) continue;
        disposedMaterials.add(mat);
        mat.dispose();
      }
    });
  };

  return {
    config,
    root,
    bodyGroup,
    riderAnchor,
    rig,
    damageVisuals,
    dimensions,
    setSteerAngle,
    addWheelSpin,
    setCrankAngle,
    setLeanRoll,
    setLightsIntensity,
    setBrakeLight,
    dispose,
  };
}

type WheelNodeBucket = Record<WheelSlot, THREE.Object3D[]>;

function createEmptyWheelBuckets(): WheelNodeBucket {
  return {
    frontLeft: [],
    frontRight: [],
    rearLeft: [],
    rearRight: [],
  };
}

function buildCompactedSubGeometry(
  source: THREE.BufferGeometry,
  triIndices: number[],
): THREE.BufferGeometry {
  const posAttr = source.getAttribute('position');
  const vertCount = posAttr.count;
  const remap = new Int32Array(vertCount);
  remap.fill(-1);
  const oldIndices: number[] = [];
  const newIndices = new Array<number>(triIndices.length);

  for (let i = 0; i < triIndices.length; i += 1) {
    const oldIdx = triIndices[i];
    let mapped = remap[oldIdx];
    if (mapped === -1) {
      mapped = oldIndices.length;
      remap[oldIdx] = mapped;
      oldIndices.push(oldIdx);
    }
    newIndices[i] = mapped;
  }

  const newVertCount = oldIndices.length;
  const out = new THREE.BufferGeometry();

  for (const attrName of Object.keys(source.attributes)) {
    const attr = source.attributes[attrName];
    const itemSize = attr.itemSize;
    const dst = new Float32Array(newVertCount * itemSize);

    if (
      !(attr instanceof THREE.InterleavedBufferAttribute) &&
      attr.array instanceof Float32Array
    ) {
      const srcArr = attr.array;
      for (let i = 0; i < newVertCount; i += 1) {
        const srcBase = oldIndices[i] * itemSize;
        const dstBase = i * itemSize;
        for (let k = 0; k < itemSize; k += 1) {
          dst[dstBase + k] = srcArr[srcBase + k];
        }
      }
      out.setAttribute(
        attrName,
        new THREE.BufferAttribute(dst, itemSize, attr.normalized),
      );
    } else {
      for (let i = 0; i < newVertCount; i += 1) {
        const srcIdx = oldIndices[i];
        const base = i * itemSize;
        if (itemSize >= 1) dst[base] = attr.getX(srcIdx);
        if (itemSize >= 2) dst[base + 1] = attr.getY(srcIdx);
        if (itemSize >= 3) dst[base + 2] = attr.getZ(srcIdx);
        if (itemSize >= 4) dst[base + 3] = attr.getW(srcIdx);
      }
      out.setAttribute(attrName, new THREE.BufferAttribute(dst, itemSize, false));
    }
  }

  const indexArr =
    newVertCount > 65535
      ? new Uint32Array(newIndices)
      : new Uint16Array(newIndices);
  out.setIndex(new THREE.BufferAttribute(indexArr, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * 5-Fix2: マテリアル単位で4輪（または片側2輪）が1メッシュへ結合された車両 GLB から、
 * 車両ローカル空間（+Z 前方 / +X 左）の象限ごとに頂点コンパクト分割した独立車輪メッシュを生成する。
 * 元の共有マテリアルはそのまま再利用し、元ジオメトリのみ破棄するため VRAM 増分はほぼゼロ。
 */
function splitMergedWheelMeshesIntoSlots(
  model: THREE.Object3D,
  config: HeroVehicleConfig,
  instanceOwnedGeometries: Set<THREE.BufferGeometry>,
): { spin: WheelNodeBucket; steerOnly: WheelNodeBucket } {
  const spin = createEmptyWheelBuckets();
  const steerOnly = createEmptyWheelBuckets();
  const splitCfg = config.splitMergedWheelMeshes;
  if (!splitCfg) {
    return { spin, steerOnly };
  }

  model.updateMatrixWorld(true);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  const processMeshList = (
    meshNames: readonly string[] | undefined,
    targetBucket: WheelNodeBucket,
  ): void => {
    if (!meshNames || meshNames.length === 0) return;

    for (const meshName of meshNames) {
      const obj = model.getObjectByName(meshName);
      if (!(obj instanceof THREE.Mesh) || !obj.parent) continue;
      const geo = obj.geometry;
      if (!(geo instanceof THREE.BufferGeometry)) continue;
      const posAttr = geo.getAttribute('position');
      if (!posAttr || posAttr.count === 0) continue;

      const worldMat = obj.matrixWorld;
      const indexAttr = geo.getIndex();
      const triCount = indexAttr
        ? Math.floor(indexAttr.count / 3)
        : Math.floor(posAttr.count / 3);

      const slotTris: Record<WheelSlot, number[]> = {
        frontLeft: [],
        frontRight: [],
        rearLeft: [],
        rearRight: [],
      };

      for (let t = 0; t < triCount; t += 1) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

        v0.fromBufferAttribute(posAttr, i0).applyMatrix4(worldMat);
        v1.fromBufferAttribute(posAttr, i1).applyMatrix4(worldMat);
        v2.fromBufferAttribute(posAttr, i2).applyMatrix4(worldMat);

        const cx = (v0.x + v1.x + v2.x) / 3;
        const cz = (v0.z + v1.z + v2.z) / 3;
        const slot: WheelSlot =
          cz >= 0
            ? cx >= 0
              ? 'frontLeft'
              : 'frontRight'
            : cx >= 0
              ? 'rearLeft'
              : 'rearRight';
        slotTris[slot].push(i0, i1, i2);
      }

      const parent = obj.parent;
      let createdAny = false;
      for (const slot of WHEEL_SLOTS) {
        const tris = slotTris[slot];
        if (tris.length === 0) continue;
        const subGeo = buildCompactedSubGeometry(geo, tris);
        instanceOwnedGeometries.add(subGeo);
        const subMesh = new THREE.Mesh(subGeo, obj.material);
        subMesh.name = `${obj.name}__${slot}`;
        subMesh.position.copy(obj.position);
        subMesh.quaternion.copy(obj.quaternion);
        subMesh.scale.copy(obj.scale);
        subMesh.castShadow = obj.castShadow;
        subMesh.receiveShadow = obj.receiveShadow;
        parent.add(subMesh);
        targetBucket[slot].push(subMesh);
        createdAny = true;
      }

      if (createdAny) {
        parent.remove(obj);
      }
    }
  };

  processMeshList(splitCfg.spinMeshNames, spin);
  processMeshList(splitCfg.steerOnlyMeshNames, steerOnly);
  model.updateMatrixWorld(true);
  return { spin, steerOnly };
}

/**
 * 車両 GLB 内の独立ノード（4輪・ブレーキ・ステアリング）を検索し、
 * 車両ローカル空間（+Z 前方 / +X 左 / +Y 上）で素直に回転できるピボット階層へ組み替える。
 */
function buildVehicleRig(
  root: THREE.Group,
  model: THREE.Object3D,
  config: HeroVehicleConfig,
  instanceOwnedGeometries: Set<THREE.BufferGeometry>,
): VehicleRig {
  const splitBuckets = splitMergedWheelMeshesIntoSlots(
    model,
    config,
    instanceOwnedGeometries,
  );

  const mulY = config.scaleMultiplier?.y ?? 1.0;
  const mulZ = config.scaleMultiplier?.z ?? 1.0;
  const needsWheelCircularize = Math.abs(mulY - mulZ) > 0.005;

  const wheels: Record<WheelSlot, WheelRig | null> = {
    frontLeft: null,
    frontRight: null,
    rearLeft: null,
    rearRight: null,
  };
  let boundWheelCount = 0;

  for (const slot of WHEEL_SLOTS) {
    const binding = config.wheels[slot];
    const spinNodes: THREE.Object3D[] = [...splitBuckets.spin[slot]];
    const steerOnlyNodes: THREE.Object3D[] = [...splitBuckets.steerOnly[slot]];

    for (const name of binding.spinNodeNames) {
      const found = model.getObjectByName(name);
      if (found) spinNodes.push(found);
    }
    for (const name of binding.steerOnlyNodeNames) {
      const found = model.getObjectByName(name);
      if (found) steerOnlyNodes.push(found);
    }

    if (spinNodes.length === 0) {
      continue;
    }

    // タイヤ・リム群のワールド空間バウンディングボックスから車輪中心と半径を計測
    const wheelBox = new THREE.Box3();
    for (const node of spinNodes) {
      wheelBox.expandByObject(node);
    }
    if (wheelBox.isEmpty()) {
      continue;
    }

    const wheelCenter = wheelBox.getCenter(new THREE.Vector3());
    const wheelSize = wheelBox.getSize(new THREE.Vector3());
    let radiusMeters = Math.max(0.15, wheelSize.y * 0.5);

    const steerPivot = new THREE.Group();
    steerPivot.name = `wheel_${slot}_steerPivot`;
    steerPivot.position.copy(wheelCenter);

    const spinPivot = new THREE.Group();
    spinPivot.name = `wheel_${slot}_spinPivot`;
    steerPivot.add(spinPivot);

    root.add(steerPivot);
    root.updateMatrixWorld(true);

    let attachTarget: THREE.Group = spinPivot;
    if (needsWheelCircularize) {
      // PHASE 5-VEH1: Y/Z スケール比が異なる車種でもタイヤを spinPivot 内で厳密な真円へ補正し Y=0 接地を維持
      const circGroup = new THREE.Group();
      circGroup.name = `wheel_${slot}_circularize`;
      spinPivot.add(circGroup);
      circGroup.updateMatrixWorld(true);
      attachTarget = circGroup;
    }

    const attachedNodes: string[] = [];
    if (binding.initialYawCorrection && binding.initialYawCorrection !== 0) {
      // 元モデルでステアリングを切った状態の車輪を、直進姿勢へ補正する
      const alignGroup = new THREE.Group();
      alignGroup.name = `wheel_${slot}_align`;
      attachTarget.add(alignGroup);
      alignGroup.updateMatrixWorld(true);
      for (const node of spinNodes) {
        alignGroup.attach(node);
        attachedNodes.push(node.name);
      }
      alignGroup.rotation.y = binding.initialYawCorrection;
      alignGroup.updateMatrixWorld(true);
    } else {
      for (const node of spinNodes) {
        attachTarget.attach(node);
        attachedNodes.push(node.name);
      }
    }

    if (needsWheelCircularize && attachTarget !== spinPivot) {
      if (mulY < mulZ) {
        // Z を Y に合わせて真円化（底面 Y=0 は不変）
        attachTarget.scale.set(1, 1, mulY / mulZ);
      } else {
        // Y を Z に合わせて真円化し、縮んだ半径分だけ下へ下げて底面 Y=0 接地を厳密維持
        const yRatio = mulZ / mulY;
        attachTarget.scale.set(1, yRatio, 1);
        const dropY = radiusMeters * (1 - yRatio);
        steerPivot.position.y = Math.max(radiusMeters * yRatio, steerPivot.position.y - dropY);
        radiusMeters = Math.max(0.15, radiusMeters * yRatio);
      }
      steerPivot.updateMatrixWorld(true);
    }

    for (const node of steerOnlyNodes) {
      steerPivot.attach(node);
      attachedNodes.push(node.name);
    }

    wheels[slot] = {
      slot,
      steerable: binding.steerable,
      steerPivot,
      spinPivot,
      radiusMeters,
      attachedNodes,
    };
    boundWheelCount += 1;
  }

  let steeringWheel: SteeringWheelRig | null = null;
  if (config.steeringWheelNodeName) {
    const steerNode = model.getObjectByName(config.steeringWheelNodeName);
    if (steerNode) {
      steeringWheel = {
        node: steerNode,
        baseQuaternion: steerNode.quaternion.clone(),
        ratio: config.steeringWheelRatio,
      };
    }
  }

  let forkSteerPivot: THREE.Group | null = null;
  if (config.bicycleForkSteer) {
    const { pivot, steerNodeNames } = config.bicycleForkSteer;
    forkSteerPivot = new THREE.Group();
    forkSteerPivot.name = 'bicycle_fork_steerPivot';
    forkSteerPivot.position.set(pivot.x, pivot.y, pivot.z);
    root.add(forkSteerPivot);
    root.updateMatrixWorld(true);

    for (const nodeName of steerNodeNames) {
      const found = model.getObjectByName(nodeName);
      if (found) {
        forkSteerPivot.attach(found);
      }
    }
    for (const slot of WHEEL_SLOTS) {
      const wheel = wheels[slot];
      if (wheel && wheel.steerable) {
        forkSteerPivot.attach(wheel.steerPivot);
      }
    }
    root.updateMatrixWorld(true);
  }

  const bicycleCrank = buildBicycleCrankRig(
    root,
    model,
    config,
    instanceOwnedGeometries,
  );

  return {
    wheels,
    steeringWheel,
    forkSteerPivot,
    bicycleCrank,
    boundWheelCount,
  };
}

/**
 * PHASE 5-F3b: 自転車フレームメッシュ内の独立した連結メッシュ島（左右クランクアーム・チェーンリング＆歯・
 * 左右ペダル本体＆スピンドル）をロード時に自動分離し、ボトムブラケット軸回転＆ペダル水平逆回転ピボットを構築する。
 * 元の共有マテリアルをそのまま再利用するため追加テクスチャ・追加 VRAM はゼロ（castShadow は config 準拠で false）。
 */
function buildBicycleCrankRig(
  bodyGroup: THREE.Group,
  model: THREE.Object3D,
  config: HeroVehicleConfig,
  instanceOwnedGeometries: Set<THREE.BufferGeometry>,
): BicycleCrankRig | null {
  const crankCfg = config.bicycleCrank;
  if (!crankCfg) return null;

  const bb = new THREE.Vector3(
    crankCfg.bottomBracket.x,
    crankCfg.bottomBracket.y,
    crankCfg.bottomBracket.z,
  );
  const initL = new THREE.Vector3(
    crankCfg.initialLeftPedal.x,
    crankCfg.initialLeftPedal.y,
    crankCfg.initialLeftPedal.z,
  );
  const initR = new THREE.Vector3(
    crankCfg.initialRightPedal.x,
    crankCfg.initialRightPedal.y,
    crankCfg.initialRightPedal.z,
  );
  const leftGrip = new THREE.Vector3(
    crankCfg.leftGrip.x,
    crankCfg.leftGrip.y,
    crankCfg.leftGrip.z,
  );
  const rightGrip = new THREE.Vector3(
    crankCfg.rightGrip.x,
    crankCfg.rightGrip.y,
    crankCfg.rightGrip.z,
  );
  const forkPivot = config.bicycleForkSteer
    ? new THREE.Vector3(
        config.bicycleForkSteer.pivot.x,
        config.bicycleForkSteer.pivot.y,
        config.bicycleForkSteer.pivot.z,
      )
    : new THREE.Vector3(0, 0.77, 0.39);

  const crankPivot = new THREE.Group();
  crankPivot.name = 'bicycle_crank_pivot';
  crankPivot.position.copy(bb);
  bodyGroup.add(crankPivot);

  const leftPedalPivot = new THREE.Group();
  leftPedalPivot.name = 'bicycle_left_pedal_pivot';
  leftPedalPivot.position.subVectors(initL, bb);
  crankPivot.add(leftPedalPivot);

  const rightPedalPivot = new THREE.Group();
  rightPedalPivot.name = 'bicycle_right_pedal_pivot';
  rightPedalPivot.position.subVectors(initR, bb);
  crankPivot.add(rightPedalPivot);

  bodyGroup.updateMatrixWorld(true);

  const sourceObj = model.getObjectByName(crankCfg.sourceMeshName);
  if (
    sourceObj instanceof THREE.Mesh &&
    sourceObj.parent &&
    sourceObj.geometry instanceof THREE.BufferGeometry
  ) {
    const geo = sourceObj.geometry;
    const posAttr = geo.getAttribute('position');
    if (posAttr && posAttr.count > 0) {
      const nVerts = posAttr.count;
      const indexAttr = geo.getIndex();
      const triCount = indexAttr
        ? Math.floor(indexAttr.count / 3)
        : Math.floor(nVerts / 3);

      // Union-Find で連結コンポーネント（メッシュ島）を抽出
      const ufParent = new Int32Array(nVerts);
      for (let i = 0; i < nVerts; i += 1) ufParent[i] = i;
      const ufFind = (a: number): number => {
        let cur = a;
        while (ufParent[cur] !== cur) {
          ufParent[cur] = ufParent[ufParent[cur]];
          cur = ufParent[cur];
        }
        return cur;
      };
      const ufUnite = (a: number, b: number): void => {
        const ra = ufFind(a);
        const rb = ufFind(b);
        if (ra !== rb) ufParent[ra] = rb;
      };

      for (let t = 0; t < triCount; t += 1) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        ufUnite(i0, i1);
        ufUnite(i1, i2);
      }

      // 各島の bodyGroup ローカル空間バウンディングボックスを計測
      const worldMat = sourceObj.matrixWorld;
      const vTmp = new THREE.Vector3();
      interface IslandBounds {
        minX: number;
        minY: number;
        minZ: number;
        maxX: number;
        maxY: number;
        maxZ: number;
      }
      const islands = new Map<number, IslandBounds>();
      for (let i = 0; i < nVerts; i += 1) {
        const rootIdx = ufFind(i);
        vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
        let b = islands.get(rootIdx);
        if (!b) {
          b = {
            minX: vTmp.x,
            minY: vTmp.y,
            minZ: vTmp.z,
            maxX: vTmp.x,
            maxY: vTmp.y,
            maxZ: vTmp.z,
          };
          islands.set(rootIdx, b);
        } else {
          if (vTmp.x < b.minX) b.minX = vTmp.x;
          if (vTmp.y < b.minY) b.minY = vTmp.y;
          if (vTmp.z < b.minZ) b.minZ = vTmp.z;
          if (vTmp.x > b.maxX) b.maxX = vTmp.x;
          if (vTmp.y > b.maxY) b.maxY = vTmp.y;
          if (vTmp.z > b.maxZ) b.maxZ = vTmp.z;
        }
      }

      // 各島を frame(0) / crank(1) / leftPedal(2) / rightPedal(3) へ分類
      const islandRole = new Map<number, number>();
      for (const [rootIdx, b] of islands) {
        const cx = (b.minX + b.maxX) * 0.5;
        const cy = (b.minY + b.maxY) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;
        const sx = b.maxX - b.minX;
        const sy = b.maxY - b.minY;
        const sz = b.maxZ - b.minZ;
        const distBB = Math.hypot(cy - bb.y, cz - bb.z);

        let role = 0;
        if (
          b.minX > 0.05 &&
          b.maxX > 0.14 &&
          Math.hypot(cy - initL.y, cz - initL.z) < 0.045
        ) {
          role = 2; // leftPedal (本体＋スピンドル)
        } else if (
          b.maxX < -0.05 &&
          b.minX < -0.14 &&
          Math.hypot(cy - initR.y, cz - initR.z) < 0.045
        ) {
          role = 3; // rightPedal (本体＋スピンドル)
        } else if (
          b.minX > 0.05 &&
          b.maxX < 0.08 &&
          sy > 0.08 &&
          sz > 0.06 &&
          cy > 0.22 &&
          cy < 0.38
        ) {
          role = 1; // left crank arm
        } else if (
          b.minX > -0.08 &&
          b.maxX < -0.05 &&
          sy > 0.08 &&
          sz > 0.06 &&
          cy > 0.12 &&
          cy < 0.28
        ) {
          role = 1; // right crank arm
        } else if (
          cx > -0.0465 &&
          cx < -0.0425 &&
          sx <= 0.0052 &&
          distBB < 0.088 &&
          sy < 0.16 &&
          sz < 0.16
        ) {
          role = 1; // chainring + 5 spider arms + hub + teeth
        }
        islandRole.set(rootIdx, role);
      }

      const frameTris: number[] = [];
      const crankTris: number[] = [];
      const leftPedalTris: number[] = [];
      const rightPedalTris: number[] = [];

      for (let t = 0; t < triCount; t += 1) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        const role = islandRole.get(ufFind(i0)) ?? 0;
        if (role === 1) {
          crankTris.push(i0, i1, i2);
        } else if (role === 2) {
          leftPedalTris.push(i0, i1, i2);
        } else if (role === 3) {
          rightPedalTris.push(i0, i1, i2);
        } else {
          frameTris.push(i0, i1, i2);
        }
      }

      if (crankTris.length > 0 && leftPedalTris.length > 0 && rightPedalTris.length > 0) {
        const parent = sourceObj.parent;
        const makeSubMesh = (tris: number[], name: string): THREE.Mesh => {
          const subGeo = buildCompactedSubGeometry(geo, tris);
          instanceOwnedGeometries.add(subGeo);
          const mesh = new THREE.Mesh(subGeo, sourceObj.material);
          mesh.name = name;
          mesh.position.copy(sourceObj.position);
          mesh.quaternion.copy(sourceObj.quaternion);
          mesh.scale.copy(sourceObj.scale);
          mesh.castShadow = sourceObj.castShadow;
          mesh.receiveShadow = sourceObj.receiveShadow;
          parent.add(mesh);
          return mesh;
        };

        const frameMesh = makeSubMesh(frameTris, sourceObj.name);
        const crankMesh = makeSubMesh(crankTris, `${sourceObj.name}__crank`);
        const leftPedalMesh = makeSubMesh(
          leftPedalTris,
          `${sourceObj.name}__leftPedal`,
        );
        const rightPedalMesh = makeSubMesh(
          rightPedalTris,
          `${sourceObj.name}__rightPedal`,
        );
        void frameMesh;

        bodyGroup.updateMatrixWorld(true);
        crankPivot.attach(crankMesh);
        leftPedalPivot.attach(leftPedalMesh);
        rightPedalPivot.attach(rightPedalMesh);

        parent.remove(sourceObj);
        bodyGroup.updateMatrixWorld(true);
      }
    }
  }

  return {
    crankPivot,
    leftPedalPivot,
    rightPedalPivot,
    bottomBracket: bb,
    initialLeftOffset: new THREE.Vector3().subVectors(initL, bb),
    initialRightOffset: new THREE.Vector3().subVectors(initR, bb),
    pedalLevelOffsetX: crankCfg.pedalLevelOffsetX,
    leftGrip,
    rightGrip,
    forkPivot,
  };
}
