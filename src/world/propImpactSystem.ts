import * as THREE from 'three';
import type { CollisionWorld } from './collisionWorld';
import type { GuardrailBuildResult } from './infraGeometry';
import {
  PROP_RESTORE_DELAY_SEC,
  PROP_RESTORE_DURATION_SEC,
  PROP_TIER_CONFIG,
  computePropFallAxisAndDir,
  evaluateFallProgress,
  evaluatePropImpactThreshold,
  evaluateRestoreProgress,
  isPropAreaClear,
  type PropClearanceVehicleLike,
  type PropFallAxisResult,
  type PropImpactCategory,
  type PropImpactKind,
  type PropImpactState,
  type PropImpactThresholdResult,
  type PropImpactTier,
} from './propImpactMath';

export interface PropImpactCheckInput {
  colliderId: string;
  isPlayerVehicle: boolean;
  isBicycle: boolean;
  speedMs: number;
  normalSpeedMs: number;
  velX: number;
  velZ: number;
  contactX: number;
  contactZ: number;
}

export interface PropImpactCheckResult {
  knockedDown: boolean;
  speedRetention: number;
  damageScale: number;
  intensity01: number;
}

export type PropImpactHandler = (
  input: PropImpactCheckInput,
  out: PropImpactCheckResult,
) => boolean;

export interface PropKnockdownEvent {
  colliderId: string;
  category: PropImpactCategory;
  tier: PropImpactTier;
  intensity01: number;
  normalSpeedMs: number;
  incidence: number;
  contactX: number;
  contactY: number;
  contactZ: number;
  fallDirX: number;
  fallDirZ: number;
}

export interface InstancedPropPartSpec {
  readonly mesh: THREE.InstancedMesh;
  readonly index: number;
  /** true の場合（路面ライトプール等）、倒壊時に傾けず縮小・非表示化する */
  readonly hideWhenFallen?: boolean;
}

export interface ObjectPropPartSpec {
  readonly object: THREE.Object3D;
}

export interface SpritePropPartSpec {
  readonly sprite: THREE.Sprite;
  /** true の場合、倒壊とともにスケールを極小化して消灯（Sprite.visible は夜間制御と競合しないよう変更しない） */
  readonly fadeWhenFallen?: boolean;
}

export interface RegisterImpactPropSpec {
  readonly colliderId: string;
  readonly category: PropImpactCategory;
  readonly tier: PropImpactTier;
  readonly kind: PropImpactKind;
  readonly pivotX: number;
  readonly pivotY: number;
  readonly pivotZ: number;
  readonly heightMeters: number;
  readonly maxTiltRad?: number;
  readonly clearanceRadius?: number;
  readonly railStart?: { readonly x: number; readonly z: number };
  readonly railEnd?: { readonly x: number; readonly z: number };
  readonly instancedParts?: readonly InstancedPropPartSpec[];
  readonly objectParts?: readonly ObjectPropPartSpec[];
  readonly spriteParts?: readonly SpritePropPartSpec[];
  readonly onStateChange?: (state: PropImpactState) => void;
}

interface InternalInstancedPart {
  readonly mesh: THREE.InstancedMesh;
  readonly index: number;
  readonly hideWhenFallen: boolean;
  readonly baseMatrix: THREE.Matrix4;
  readonly basePos: THREE.Vector3;
  readonly baseQuat: THREE.Quaternion;
  readonly baseScale: THREE.Vector3;
  readonly hasMeshTransform: boolean;
  readonly meshWorld: THREE.Matrix4 | null;
  readonly meshInvWorld: THREE.Matrix4 | null;
}

interface InternalObjectPart {
  readonly object: THREE.Object3D;
  readonly basePos: THREE.Vector3;
  readonly baseQuat: THREE.Quaternion;
  readonly baseScale: THREE.Vector3;
  readonly baseWorldMatrix: THREE.Matrix4;
  readonly hasNonIdentityParent: boolean;
  readonly parentInvWorld: THREE.Matrix4 | null;
}

interface InternalSpritePart {
  readonly sprite: THREE.Sprite;
  readonly fadeWhenFallen: boolean;
  readonly basePos: THREE.Vector3;
  readonly baseScale: THREE.Vector3;
}

interface InternalImpactProp {
  readonly colliderId: string;
  readonly category: PropImpactCategory;
  readonly tier: PropImpactTier;
  readonly kind: PropImpactKind;
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  readonly heightMeters: number;
  readonly maxTiltRad: number;
  readonly maxSlide: number;
  readonly liftHeight: number;
  readonly maxTwistSign: number;
  readonly safeRadius: number;
  readonly tightRadius: number;
  railX0: number;
  railZ0: number;
  railX1: number;
  railZ1: number;
  railDirX: number;
  railDirZ: number;
  readonly instancedParts: InternalInstancedPart[];
  readonly objectParts: InternalObjectPart[];
  readonly spriteParts: InternalSpritePart[];
  readonly onStateChange?: (state: PropImpactState) => void;

  state: PropImpactState;
  activeIndex: number;
  animElapsed: number;
  fallDurationSec: number;
  fallenElapsed: number;
  proximityCheckTimer: number;
  intensity01: number;
  axisX: number;
  axisZ: number;
  fallDirX: number;
  fallDirZ: number;
  twistRad: number;
}

export interface PropImpactSystemCallbacks {
  readonly onPropKnockedDown?: (ev: PropKnockdownEvent) => void;
  readonly restoreDelaySec?: number;
}

function isNearIdentityMatrix(m: THREE.Matrix4): boolean {
  const e = m.elements;
  return (
    Math.abs(e[0] - 1) < 1e-5 &&
    Math.abs(e[5] - 1) < 1e-5 &&
    Math.abs(e[10] - 1) < 1e-5 &&
    Math.abs(e[15] - 1) < 1e-5 &&
    Math.abs(e[1]) < 1e-5 &&
    Math.abs(e[2]) < 1e-5 &&
    Math.abs(e[4]) < 1e-5 &&
    Math.abs(e[6]) < 1e-5 &&
    Math.abs(e[8]) < 1e-5 &&
    Math.abs(e[9]) < 1e-5 &&
    Math.abs(e[12]) < 1e-5 &&
    Math.abs(e[13]) < 1e-5 &&
    Math.abs(e[14]) < 1e-5
  );
}

/**
 * PHASE 6-IMPACT1: 車両衝突による街具の傾き・倒壊および時間経過による自動復元を管理する軽量キネマティックシステム。
 *
 * M1 iPad Air (60FPS) 最適化:
 * - 毎フレーム全街具を走査せず、倒壊・復元中の `activeProps` のみ更新（待機中は即リターン）。
 * - 倒壊完了後の `fallen` 待機中は行列計算・GPU 転送を一切行わない。
 * - 追加ドローコール 0、追加テクスチャ・VRAM 0 MB、`castShadow` 追加 0、毎フレーム GC 確保 0。
 */
export class PropImpactSystem {
  private readonly collisionWorld: CollisionWorld;
  private readonly callbacks: PropImpactSystemCallbacks;
  private readonly restoreDelaySec: number;
  private readonly propsById = new Map<string, InternalImpactProp>();
  private readonly activeProps: InternalImpactProp[] = [];
  private readonly expandedBoundsMeshes = new WeakSet<THREE.InstancedMesh>();
  private readonly dirtyInstancedMeshes = new Set<THREE.InstancedMesh>();
  private disposed = false;

  // ゼロアロケーション用スクラッチオブジェクト群
  private readonly thresholdScratch: PropImpactThresholdResult = {
    triggered: false,
    intensity01: 0,
    speedRetention: 1,
    damageScale: 1,
    fallDurationSec: 0.7,
  };
  private readonly axisScratch: PropFallAxisResult = {
    fallDirX: 0,
    fallDirZ: 1,
    axisX: 1,
    axisZ: 0,
  };
  private readonly knockdownScratch: PropKnockdownEvent = {
    colliderId: '',
    category: 'pole',
    tier: 'medium',
    intensity01: 0,
    normalSpeedMs: 0,
    incidence: 1,
    contactX: 0,
    contactY: 0,
    contactZ: 0,
    fallDirX: 0,
    fallDirZ: 1,
  };

  private readonly rotAxisScratch = new THREE.Vector3();
  private readonly yAxisScratch = new THREE.Vector3(0, 1, 0);
  private readonly fallQuatScratch = new THREE.Quaternion();
  private readonly twistQuatScratch = new THREE.Quaternion();
  private readonly deltaQuatScratch = new THREE.Quaternion();
  private readonly unitScaleScratch = new THREE.Vector3(1, 1, 1);
  private readonly zeroVecScratch = new THREE.Vector3(0, 0, 0);
  private readonly scaledFadeVecScratch = new THREE.Vector3(1, 1, 1);
  private readonly negPivotMatScratch = new THREE.Matrix4();
  private readonly posPivotMatScratch = new THREE.Matrix4();
  private readonly rotMatScratch = new THREE.Matrix4();
  private readonly deltaWorldMatScratch = new THREE.Matrix4();
  private readonly outMatScratch = new THREE.Matrix4();
  private readonly tmpMatScratch = new THREE.Matrix4();
  private readonly tmpVecScratch = new THREE.Vector3();

  constructor(
    collisionWorld: CollisionWorld,
    callbacks: PropImpactSystemCallbacks = {},
  ) {
    this.collisionWorld = collisionWorld;
    this.callbacks = callbacks;
    this.restoreDelaySec = callbacks.restoreDelaySec ?? PROP_RESTORE_DELAY_SEC;
  }

  public registerProp(spec: RegisterImpactPropSpec): void {
    if (this.disposed) return;
    if (this.propsById.has(spec.colliderId)) {
      this.unregisterProp(spec.colliderId);
    }

    const tierCfg = PROP_TIER_CONFIG[spec.tier];
    const instancedParts: InternalInstancedPart[] = [];
    if (spec.instancedParts) {
      for (let i = 0; i < spec.instancedParts.length; i += 1) {
        const src = spec.instancedParts[i];
        const mesh = src.mesh;
        mesh.updateWorldMatrix(true, false);

        if (mesh.frustumCulled && !this.expandedBoundsMeshes.has(mesh)) {
          this.expandedBoundsMeshes.add(mesh);
          if (mesh.boundingSphere) {
            mesh.boundingSphere.radius += 4.0;
          }
          if (mesh.boundingBox) {
            mesh.boundingBox.expandByScalar(4.0);
          }
        }

        const baseMatrix = new THREE.Matrix4();
        mesh.getMatrixAt(src.index, baseMatrix);
        const basePos = new THREE.Vector3();
        const baseQuat = new THREE.Quaternion();
        const baseScale = new THREE.Vector3();
        baseMatrix.decompose(basePos, baseQuat, baseScale);

        const hasMeshTransform = !isNearIdentityMatrix(mesh.matrixWorld);
        let meshWorld: THREE.Matrix4 | null = null;
        let meshInvWorld: THREE.Matrix4 | null = null;
        if (hasMeshTransform) {
          meshWorld = mesh.matrixWorld.clone();
          meshInvWorld = mesh.matrixWorld.clone().invert();
        }

        instancedParts.push({
          mesh,
          index: src.index,
          hideWhenFallen: Boolean(src.hideWhenFallen),
          baseMatrix,
          basePos,
          baseQuat,
          baseScale,
          hasMeshTransform,
          meshWorld,
          meshInvWorld,
        });
      }
    }

    const objectParts: InternalObjectPart[] = [];
    if (spec.objectParts) {
      for (let i = 0; i < spec.objectParts.length; i += 1) {
        const obj = spec.objectParts[i].object;
        obj.updateMatrixWorld(true);
        const basePos = obj.position.clone();
        const baseQuat = obj.quaternion.clone();
        const baseScale = obj.scale.clone();
        const baseWorldMatrix = obj.matrixWorld.clone();

        let hasNonIdentityParent = false;
        let parentInvWorld: THREE.Matrix4 | null = null;
        if (obj.parent) {
          obj.parent.updateWorldMatrix(true, false);
          if (!isNearIdentityMatrix(obj.parent.matrixWorld)) {
            hasNonIdentityParent = true;
            parentInvWorld = obj.parent.matrixWorld.clone().invert();
          }
        }

        objectParts.push({
          object: obj,
          basePos,
          baseQuat,
          baseScale,
          baseWorldMatrix,
          hasNonIdentityParent,
          parentInvWorld,
        });
      }
    }

    const spriteParts: InternalSpritePart[] = [];
    if (spec.spriteParts) {
      for (let i = 0; i < spec.spriteParts.length; i += 1) {
        const src = spec.spriteParts[i];
        spriteParts.push({
          sprite: src.sprite,
          fadeWhenFallen: src.fadeWhenFallen !== false,
          basePos: src.sprite.position.clone(),
          baseScale: src.sprite.scale.clone(),
        });
      }
    }

    let railX0 = spec.pivotX;
    let railZ0 = spec.pivotZ;
    let railX1 = spec.pivotX;
    let railZ1 = spec.pivotZ;
    let railDirX = 0;
    let railDirZ = 1;
    if (spec.railStart && spec.railEnd) {
      railX0 = spec.railStart.x;
      railZ0 = spec.railStart.z;
      railX1 = spec.railEnd.x;
      railZ1 = spec.railEnd.z;
      const dx = railX1 - railX0;
      const dz = railZ1 - railZ0;
      const rLen = Math.hypot(dx, dz);
      if (rLen > 1e-4) {
        railDirX = dx / rLen;
        railDirZ = dz / rLen;
      }
    }

    const baseClearance =
      spec.clearanceRadius ??
      (spec.kind === 'rail_fold'
        ? 2.2
        : Math.max(1.6, Math.min(3.4, spec.heightMeters * 0.55)));
    const safeRadius = Math.max(6.5, baseClearance + 4.5);
    const tightRadius = Math.max(2.4, baseClearance + 1.0);
    const twistSign =
      (this.propsById.size & 1) === 0 ? 1 : -1;

    this.propsById.set(spec.colliderId, {
      colliderId: spec.colliderId,
      category: spec.category,
      tier: spec.tier,
      kind: spec.kind,
      pivotX: spec.pivotX,
      pivotY: spec.pivotY,
      pivotZ: spec.pivotZ,
      heightMeters: Math.max(0.3, spec.heightMeters),
      maxTiltRad: spec.maxTiltRad ?? tierCfg.defaultMaxTiltRad,
      maxSlide: tierCfg.maxSlideMeters,
      liftHeight: spec.kind === 'rail_fold' ? 0.04 : 0.07,
      maxTwistSign: twistSign,
      safeRadius,
      tightRadius,
      railX0,
      railZ0,
      railX1,
      railZ1,
      railDirX,
      railDirZ,
      instancedParts,
      objectParts,
      spriteParts,
      onStateChange: spec.onStateChange,
      state: 'upright',
      activeIndex: -1,
      animElapsed: 0,
      fallDurationSec: tierCfg.baseFallDurationSec,
      fallenElapsed: 0,
      proximityCheckTimer: 0,
      intensity01: 0,
      axisX: 1,
      axisZ: 0,
      fallDirX: 0,
      fallDirZ: 1,
      twistRad: 0,
    });
  }

  /**
   * ロード完了後の実測位置同期（自販機横リサイクルボックス等）に追従して基準行列を更新する。
   */
  public updateInstancedPropBase(
    colliderId: string,
    pivotX: number,
    pivotY: number,
    pivotZ: number,
  ): void {
    const prop = this.propsById.get(colliderId);
    if (!prop) return;
    prop.pivotX = pivotX;
    prop.pivotY = pivotY;
    prop.pivotZ = pivotZ;
    prop.railX0 = pivotX;
    prop.railZ0 = pivotZ;
    prop.railX1 = pivotX;
    prop.railZ1 = pivotZ;

    for (let i = 0; i < prop.instancedParts.length; i += 1) {
      const part = prop.instancedParts[i];
      part.mesh.getMatrixAt(part.index, part.baseMatrix);
      part.baseMatrix.decompose(part.basePos, part.baseQuat, part.baseScale);
    }

    if (prop.state !== 'upright') {
      this.applyPropCurrentPhase(prop);
      for (const mesh of this.dirtyInstancedMeshes) {
        mesh.instanceMatrix.needsUpdate = true;
      }
      this.dirtyInstancedMeshes.clear();
    }
  }

  public unregisterProp(colliderId: string): void {
    const prop = this.propsById.get(colliderId);
    if (!prop) return;
    if (prop.activeIndex >= 0) {
      this.removeActiveAt(prop.activeIndex);
    }
    this.propsById.delete(colliderId);
  }

  public tryTriggerVehicleImpact(
    input: PropImpactCheckInput,
    out: PropImpactCheckResult,
  ): boolean {
    out.knockedDown = false;
    out.speedRetention = 1;
    out.damageScale = 1;
    out.intensity01 = 0;

    if (this.disposed || !input.isPlayerVehicle) {
      return false;
    }

    const prop = this.propsById.get(input.colliderId);
    if (!prop || prop.state !== 'upright') {
      return false;
    }

    if (
      !evaluatePropImpactThreshold(
        prop.tier,
        input.isBicycle,
        input.speedMs,
        input.normalSpeedMs,
        this.thresholdScratch,
      )
    ) {
      return false;
    }

    this.collisionWorld.setColliderEnabled(prop.colliderId, false);

    computePropFallAxisAndDir(
      prop.kind,
      input.velX,
      input.velZ,
      prop.pivotX,
      prop.pivotZ,
      input.contactX,
      input.contactZ,
      prop.railDirX,
      prop.railDirZ,
      this.axisScratch,
    );

    const cfg = PROP_TIER_CONFIG[prop.tier];
    prop.state = 'falling';
    prop.animElapsed = 0;
    prop.fallenElapsed = 0;
    prop.proximityCheckTimer = 0;
    prop.intensity01 = this.thresholdScratch.intensity01;
    prop.fallDurationSec = this.thresholdScratch.fallDurationSec;
    prop.axisX = this.axisScratch.axisX;
    prop.axisZ = this.axisScratch.axisZ;
    prop.fallDirX = this.axisScratch.fallDirX;
    prop.fallDirZ = this.axisScratch.fallDirZ;
    prop.twistRad =
      cfg.maxTwistRad * (0.4 + 0.6 * prop.intensity01) * prop.maxTwistSign;

    if (prop.activeIndex < 0) {
      prop.activeIndex = this.activeProps.length;
      this.activeProps.push(prop);
    }

    prop.onStateChange?.('falling');

    if (this.callbacks.onPropKnockedDown) {
      const ev = this.knockdownScratch;
      ev.colliderId = prop.colliderId;
      ev.category = prop.category;
      ev.tier = prop.tier;
      ev.intensity01 = prop.intensity01;
      ev.normalSpeedMs = input.normalSpeedMs;
      ev.incidence = Math.max(
        0.2,
        Math.min(1, input.normalSpeedMs / Math.max(0.1, Math.abs(input.speedMs))),
      );
      ev.contactX = input.contactX;
      ev.contactY = prop.pivotY + Math.min(1.1, prop.heightMeters * 0.42);
      ev.contactZ = input.contactZ;
      ev.fallDirX = prop.fallDirX;
      ev.fallDirZ = prop.fallDirZ;
      this.callbacks.onPropKnockedDown(ev);
    }

    out.knockedDown = true;
    out.speedRetention = this.thresholdScratch.speedRetention;
    out.damageScale = this.thresholdScratch.damageScale;
    out.intensity01 = prop.intensity01;
    return true;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    vehicles: readonly PropClearanceVehicleLike[],
  ): void {
    if (this.disposed || this.activeProps.length === 0) return;

    const clampedDt = Math.min(dt, 0.05);

    for (let i = this.activeProps.length - 1; i >= 0; i -= 1) {
      const prop = this.activeProps[i];

      if (prop.state === 'falling') {
        prop.animElapsed += clampedDt;
        const u = Math.min(1, prop.animElapsed / prop.fallDurationSec);
        const progress = evaluateFallProgress(u);
        const slideFactor = 1 - Math.pow(1 - u, 3);
        const theta = prop.maxTiltRad * progress;
        const slide = prop.maxSlide * (0.45 + 0.55 * prop.intensity01) * slideFactor;
        const lift = prop.liftHeight * Math.sin(Math.min(Math.PI, theta));
        const twist = prop.twistRad * Math.min(1, progress);
        const fadeFactor = Math.max(0, 1 - u * 1.35);

        this.applyPropTransform(prop, theta, slide, lift, twist, fadeFactor);

        if (u >= 1) {
          prop.state = 'fallen';
          prop.fallenElapsed = 0;
          prop.proximityCheckTimer = 0.4; // 復元判定時間到達時に初回すぐ判定可能
          prop.onStateChange?.('fallen');
        }
      } else if (prop.state === 'fallen') {
        // 待機中は行列計算・GPU 転送を一切行わない
        prop.fallenElapsed += clampedDt;
        if (prop.fallenElapsed >= this.restoreDelaySec) {
          prop.proximityCheckTimer += clampedDt;
          if (prop.proximityCheckTimer >= 0.4) {
            prop.proximityCheckTimer = 0;
            if (
              isPropAreaClear(
                prop.kind,
                prop.pivotX,
                prop.pivotZ,
                prop.railX0,
                prop.railZ0,
                prop.railX1,
                prop.railZ1,
                prop.safeRadius,
                playerX,
                playerZ,
                vehicles,
              )
            ) {
              prop.state = 'restoring';
              prop.animElapsed = 0;
              prop.proximityCheckTimer = 0;
              prop.onStateChange?.('restoring');
            }
          }
        }
      } else if (prop.state === 'restoring') {
        prop.animElapsed += clampedDt;
        prop.proximityCheckTimer += clampedDt;
        const u = Math.min(1, prop.animElapsed / PROP_RESTORE_DURATION_SEC);

        if (u < 1) {
          // 復元途中に車両／プレイヤーが再接近した場合はコライダー未復帰のまま安全待機へ退避
          if (prop.proximityCheckTimer >= 0.25) {
            prop.proximityCheckTimer = 0;
            if (
              !isPropAreaClear(
                prop.kind,
                prop.pivotX,
                prop.pivotZ,
                prop.railX0,
                prop.railZ0,
                prop.railX1,
                prop.railZ1,
                prop.tightRadius,
                playerX,
                playerZ,
                vehicles,
              )
            ) {
              prop.state = 'fallen';
              prop.fallenElapsed = Math.max(0, this.restoreDelaySec - 3.0);
              prop.proximityCheckTimer = 0;
              this.applyPropTransform(
                prop,
                prop.maxTiltRad,
                prop.maxSlide * (0.45 + 0.55 * prop.intensity01),
                prop.liftHeight * Math.sin(prop.maxTiltRad),
                prop.twistRad,
                0,
              );
              prop.onStateChange?.('fallen');
              continue;
            }
          }

          const factor = evaluateRestoreProgress(u);
          const theta = prop.maxTiltRad * factor;
          const slide =
            prop.maxSlide * (0.45 + 0.55 * prop.intensity01) * factor;
          const lift = prop.liftHeight * Math.sin(Math.min(Math.PI, theta));
          const twist = prop.twistRad * factor;
          const fadeFactor = Math.max(0, Math.min(1, (u - 0.15) / 0.85));
          this.applyPropTransform(prop, theta, slide, lift, twist, fadeFactor);
        } else {
          if (
            !isPropAreaClear(
              prop.kind,
              prop.pivotX,
              prop.pivotZ,
              prop.railX0,
              prop.railZ0,
              prop.railX1,
              prop.railZ1,
              prop.tightRadius,
              playerX,
              playerZ,
              vehicles,
            )
          ) {
            prop.state = 'fallen';
            prop.fallenElapsed = Math.max(0, this.restoreDelaySec - 3.0);
            prop.proximityCheckTimer = 0;
            this.applyPropTransform(
              prop,
              prop.maxTiltRad,
              prop.maxSlide * (0.45 + 0.55 * prop.intensity01),
              prop.liftHeight * Math.sin(prop.maxTiltRad),
              prop.twistRad,
              0,
            );
            prop.onStateChange?.('fallen');
            continue;
          }

          this.restorePropExactBase(prop);
          this.collisionWorld.setColliderEnabled(prop.colliderId, true);
          prop.state = 'upright';
          prop.animElapsed = 0;
          prop.fallenElapsed = 0;
          prop.proximityCheckTimer = 0;
          prop.onStateChange?.('upright');
          this.removeActiveAt(i);
        }
      }
    }

    if (this.dirtyInstancedMeshes.size > 0) {
      for (const mesh of this.dirtyInstancedMeshes) {
        mesh.instanceMatrix.needsUpdate = true;
      }
      this.dirtyInstancedMeshes.clear();
    }
  }

  public getRegisteredCount(): number {
    return this.propsById.size;
  }

  public getActiveCount(): number {
    return this.activeProps.length;
  }

  public dispose(): void {
    this.disposed = true;
    this.propsById.clear();
    this.activeProps.length = 0;
    this.dirtyInstancedMeshes.clear();
  }

  private removeActiveAt(index: number): void {
    const lastIdx = this.activeProps.length - 1;
    const removed = this.activeProps[index];
    if (index !== lastIdx) {
      const moved = this.activeProps[lastIdx];
      this.activeProps[index] = moved;
      moved.activeIndex = index;
    }
    this.activeProps.pop();
    removed.activeIndex = -1;
  }

  private applyPropCurrentPhase(prop: InternalImpactProp): void {
    if (prop.state === 'fallen') {
      this.applyPropTransform(
        prop,
        prop.maxTiltRad,
        prop.maxSlide * (0.45 + 0.55 * prop.intensity01),
        prop.liftHeight * Math.sin(prop.maxTiltRad),
        prop.twistRad,
        0,
      );
    } else if (prop.state === 'falling') {
      const u = Math.min(1, prop.animElapsed / prop.fallDurationSec);
      const progress = evaluateFallProgress(u);
      const slideFactor = 1 - Math.pow(1 - u, 3);
      const theta = prop.maxTiltRad * progress;
      const slide = prop.maxSlide * (0.45 + 0.55 * prop.intensity01) * slideFactor;
      const lift = prop.liftHeight * Math.sin(Math.min(Math.PI, theta));
      const twist = prop.twistRad * Math.min(1, progress);
      this.applyPropTransform(
        prop,
        theta,
        slide,
        lift,
        twist,
        Math.max(0, 1 - u * 1.35),
      );
    } else if (prop.state === 'restoring') {
      const u = Math.min(1, prop.animElapsed / PROP_RESTORE_DURATION_SEC);
      const factor = evaluateRestoreProgress(u);
      const theta = prop.maxTiltRad * factor;
      const slide = prop.maxSlide * (0.45 + 0.55 * prop.intensity01) * factor;
      const lift = prop.liftHeight * Math.sin(Math.min(Math.PI, theta));
      const twist = prop.twistRad * factor;
      this.applyPropTransform(
        prop,
        theta,
        slide,
        lift,
        twist,
        Math.max(0, Math.min(1, (u - 0.15) / 0.85)),
      );
    }
  }

  private buildDeltaWorldMatrix(
    prop: InternalImpactProp,
    theta: number,
    slide: number,
    lift: number,
    twist: number,
  ): THREE.Matrix4 {
    this.rotAxisScratch.set(prop.axisX, 0, prop.axisZ);
    this.fallQuatScratch.setFromAxisAngle(this.rotAxisScratch, theta);
    if (Math.abs(twist) > 1e-5) {
      this.twistQuatScratch.setFromAxisAngle(this.yAxisScratch, twist);
      this.deltaQuatScratch.multiplyQuaternions(
        this.fallQuatScratch,
        this.twistQuatScratch,
      );
    } else {
      this.deltaQuatScratch.copy(this.fallQuatScratch);
    }

    this.negPivotMatScratch.makeTranslation(
      -prop.pivotX,
      -prop.pivotY,
      -prop.pivotZ,
    );
    this.rotMatScratch.compose(
      this.zeroVecScratch,
      this.deltaQuatScratch,
      this.unitScaleScratch,
    );
    this.posPivotMatScratch.makeTranslation(
      prop.pivotX + prop.fallDirX * slide,
      prop.pivotY + lift,
      prop.pivotZ + prop.fallDirZ * slide,
    );

    this.deltaWorldMatScratch
      .multiplyMatrices(this.posPivotMatScratch, this.rotMatScratch)
      .multiply(this.negPivotMatScratch);
    return this.deltaWorldMatScratch;
  }

  private applyPropTransform(
    prop: InternalImpactProp,
    theta: number,
    slide: number,
    lift: number,
    twist: number,
    fadeFactor: number,
  ): void {
    const deltaWorld = this.buildDeltaWorldMatrix(prop, theta, slide, lift, twist);

    for (let i = 0; i < prop.instancedParts.length; i += 1) {
      const part = prop.instancedParts[i];
      if (part.hideWhenFallen) {
        if (fadeFactor <= 0.02) {
          this.tmpVecScratch.set(part.basePos.x, -100, part.basePos.z);
          this.scaledFadeVecScratch.set(0, 0, 0);
          this.outMatScratch.compose(
            this.tmpVecScratch,
            part.baseQuat,
            this.scaledFadeVecScratch,
          );
        } else {
          this.scaledFadeVecScratch
            .copy(part.baseScale)
            .multiplyScalar(fadeFactor);
          this.outMatScratch.compose(
            part.basePos,
            part.baseQuat,
            this.scaledFadeVecScratch,
          );
        }
      } else if (part.hasMeshTransform && part.meshWorld && part.meshInvWorld) {
        this.tmpMatScratch
          .multiplyMatrices(deltaWorld, part.meshWorld)
          .multiply(part.baseMatrix);
        this.outMatScratch.multiplyMatrices(part.meshInvWorld, this.tmpMatScratch);
      } else {
        this.outMatScratch.multiplyMatrices(deltaWorld, part.baseMatrix);
      }

      part.mesh.setMatrixAt(part.index, this.outMatScratch);
      this.dirtyInstancedMeshes.add(part.mesh);
    }

    for (let i = 0; i < prop.objectParts.length; i += 1) {
      const part = prop.objectParts[i];
      this.tmpMatScratch.multiplyMatrices(deltaWorld, part.baseWorldMatrix);
      if (part.hasNonIdentityParent && part.parentInvWorld) {
        this.outMatScratch.multiplyMatrices(
          part.parentInvWorld,
          this.tmpMatScratch,
        );
        this.outMatScratch.decompose(
          part.object.position,
          part.object.quaternion,
          part.object.scale,
        );
      } else {
        this.tmpMatScratch.decompose(
          part.object.position,
          part.object.quaternion,
          part.object.scale,
        );
      }
    }

    for (let i = 0; i < prop.spriteParts.length; i += 1) {
      const sp = prop.spriteParts[i];
      sp.sprite.position.copy(sp.basePos).applyMatrix4(deltaWorld);
      if (sp.fadeWhenFallen) {
        const s = Math.max(0.0001, fadeFactor);
        sp.sprite.scale.set(
          sp.baseScale.x * s,
          sp.baseScale.y * s,
          sp.baseScale.z,
        );
      }
    }
  }

  private restorePropExactBase(prop: InternalImpactProp): void {
    for (let i = 0; i < prop.instancedParts.length; i += 1) {
      const part = prop.instancedParts[i];
      part.mesh.setMatrixAt(part.index, part.baseMatrix);
      this.dirtyInstancedMeshes.add(part.mesh);
    }

    for (let i = 0; i < prop.objectParts.length; i += 1) {
      const part = prop.objectParts[i];
      part.object.position.copy(part.basePos);
      part.object.quaternion.copy(part.baseQuat);
      part.object.scale.copy(part.baseScale);
    }

    for (let i = 0; i < prop.spriteParts.length; i += 1) {
      const sp = prop.spriteParts[i];
      sp.sprite.position.copy(sp.basePos);
      sp.sprite.scale.copy(sp.baseScale);
    }
  }
}

/**
 * `buildGuardrailInstancedMeshes` が返したセグメント紐付け情報をもとに、
 * 各ガードレール区間を `PropImpactSystem` へ一括登録する共有ヘルパー。
 */
export function registerGuardrailImpactProps(
  propImpactSystem: PropImpactSystem | undefined,
  built: GuardrailBuildResult,
  tier: PropImpactTier = 'heavy',
): void {
  if (!propImpactSystem) return;

  for (let i = 0; i < built.segmentBindings.length; i += 1) {
    const b = built.segmentBindings[i];
    if (!b.id) continue;

    const parts: InstancedPropPartSpec[] = [
      { mesh: built.beamInst, index: b.beamIndex },
    ];
    if (built.endSleeveInst) {
      for (let k = 0; k < b.endSleeveIndices.length; k += 1) {
        parts.push({ mesh: built.endSleeveInst, index: b.endSleeveIndices[k] });
      }
    }
    for (let k = 0; k < b.postIndices.length; k += 1) {
      parts.push({ mesh: built.postInst, index: b.postIndices[k] });
    }
    if (built.reflInst) {
      for (let k = 0; k < b.reflectorIndices.length; k += 1) {
        parts.push({ mesh: built.reflInst, index: b.reflectorIndices[k] });
      }
    }

    propImpactSystem.registerProp({
      colliderId: b.id,
      category: 'guardrail',
      tier,
      kind: 'rail_fold',
      pivotX: (b.x0 + b.x1) * 0.5,
      pivotY: (b.y0 + b.y1) * 0.5,
      pivotZ: (b.z0 + b.z1) * 0.5,
      heightMeters: 0.82,
      maxTiltRad: 1.38,
      clearanceRadius: 2.3,
      railStart: { x: b.x0, z: b.z0 },
      railEnd: { x: b.x1, z: b.z1 },
      instancedParts: parts,
    });
  }
}
