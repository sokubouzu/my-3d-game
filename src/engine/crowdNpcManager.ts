import * as THREE from 'three';
import type { TrafficLightController } from '../traffic/trafficLights';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import {
  cloneCrowdCharacter,
  disposeCrowdNpcAssetCache,
  loadCrowdNpcAssets,
  resolveCrowdCharacterTemplate,
  resolveSharedCrowdClip,
  type ClonedCrowdCharacter,
  type CrowdNpcAssetBundle,
} from './crowdNpcAssets';
import {
  CROWD_BLOB_SHADOW_POOL_SIZE,
  CROWD_BLOB_SHADOW_Y_OFFSET_M,
  CROWD_FOOT_GROUNDING_MARGIN_M,
  CROWD_SITTING_HIPS_ABOVE_SEAT_LOCAL_M,
  CROWD_TALKABLE_NPC_CLEARANCE_M,
  MAX_CROWD_POOL_SIZE,
  MAX_CROWD_REALTIME_SHADOWS,
  assignCrowdShadows,
  computeAgeBehaviorParams,
  computeBenchSeatPose,
  computeBenchSeatRootY,
  computeCrowdBlobShadowScale,
  computeGroundedRootY,
  computeMirroredYawRollQuat,
  computePlayerSoftAvoidance,
  computeVehicleAvoidance,
  findCrowdBenchById,
  getCrowdGuardZonesForArea,
  getCrowdRosterForArea,
  normalizeAngleRad,
  pushPointOutsideGuardZones,
  resolveNextCrowdState,
  resolvePlayerCrowdNpcCollision,
  shouldMirrorSittingTalkingHead,
  stepCrowdLodMixer,
  type CrowdAgeBehaviorParams,
  type CrowdAnimName,
  type CrowdAreaId,
  type CrowdBehaviorState,
  type CrowdBenchSpec,
  type CrowdGuardZone,
  type CrowdLodBand,
  type CrowdModelId,
  type CrowdNpcColliderSnapshot,
  type CrowdNpcCollisionResult,
  type CrowdNpcSpawnSpec,
  type CrowdPlayerSoftAvoidanceResult,
  type CrowdShadowMode,
  type CrowdVehicleThreat,
} from './crowdNpcLogic';

export type { CrowdNpcColliderSnapshot, CrowdNpcCollisionResult };

interface MutableCrowdShadowCandidate {
  index: number;
  distanceMeters: number;
  lodBand: CrowdLodBand;
  isVisible: boolean;
  inFrustum: boolean;
}

export const CROWD_NPC_ROOT_NAME = 'CrowdNpcSystemRoot';

export type CrowdGroundHeightSampler = (x: number, z: number) => number;

export interface CrowdNpcUpdateContext {
  readonly dt: number;
  readonly camera: THREE.Camera;
  readonly playerX: number;
  readonly playerZ: number;
  readonly getGroundY: CrowdGroundHeightSampler;
  readonly vehicleThreats?: readonly CrowdVehicleThreat[];
  readonly trafficLights?: TrafficLightController | null;
  readonly playerActiveBenchId?: string | null;
  readonly nightFactor?: number;
}

export interface CrowdNpcStatusSnapshot {
  readonly ready: boolean;
  readonly area: CrowdAreaId;
  readonly activeCount: number;
  readonly visibleCount: number;
  readonly realtimeShadowCount: number;
  readonly blobShadowCount: number;
}

interface PooledCrowdActor {
  readonly modelId: CrowdModelId;
  readonly root: THREE.Group;
  readonly model: THREE.Object3D;
  readonly meshes: readonly THREE.Mesh[];
  readonly bindHeight: number;
  readonly standingMinY: number;
  readonly clipMinY: Readonly<Partial<Record<CrowdAnimName, number>>>;
  readonly sittingHipsLocalY: number;
  readonly sittingTalkingHipsLocalY: number;
  readonly sittingSoleMinY: number;
  readonly sittingTalkingSoleMinY: number;
  readonly mixer: THREE.AnimationMixer;
  readonly actions: Partial<Record<CrowdAnimName, THREE.AnimationAction>>;
  readonly headBone: THREE.Object3D | null;
  readonly neckBone: THREE.Object3D | null;
  currentAction: THREE.AnimationAction | null;
  currentAnimName: CrowdAnimName | null;
  castShadowEnabled: boolean;
  inUse: boolean;
}

interface ActiveCrowdNpc {
  readonly npcIndex: number;
  readonly spec: CrowdNpcSpawnSpec;
  readonly actor: PooledCrowdActor;
  readonly params: CrowdAgeBehaviorParams;
  state: CrowdBehaviorState;
  stateElapsedSec: number;
  targetDurationSec: number;
  waypointIndex: number;
  x: number;
  y: number;
  z: number;
  groundY: number;
  activeMinY: number;
  yaw: number;
  accumulatedDt: number;
  seatedBench: CrowdBenchSpec | null;
  isSeated: boolean;
  evadeTimerSec: number;
  evadeDirX: number;
  evadeDirZ: number;
  prngState: number;
  readonly obstacle: TrafficObstacle;
  readonly collider: CrowdNpcColliderSnapshot;
}

const CROSSFADE_DURATION_SEC = 0.28;
const WAYPOINT_REACH_DIST_M = 0.65;
const TURN_RATE_RAD_S = 5.4;
const CULL_SPHERE_RADIUS_M = 1.55;

// ゼロアロケーション再利用スクラッチ
const _projScreenMat = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _cullSphere = new THREE.Sphere();
const _blobDummy = new THREE.Object3D();
const _playerAvoidScratch: CrowdPlayerSoftAvoidanceResult = {
  speedScale: 1,
  steerX: 0,
  steerZ: 1,
  shouldPause: false,
};

function createBlobShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 2, half, half, half - 1);
    grad.addColorStop(0.0, 'rgba(8, 10, 14, 0.72)');
    grad.addColorStop(0.45, 'rgba(8, 10, 14, 0.42)');
    grad.addColorStop(0.78, 'rgba(8, 10, 14, 0.14)');
    grad.addColorStop(1.0, 'rgba(8, 10, 14, 0.0)');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function nextDeterministicRand01(npc: ActiveCrowdNpc): number {
  npc.prngState = (npc.prngState * 1664525 + 1013904223) >>> 0;
  return (npc.prngState & 0x00ffffff) / 0x01000000;
}

function moveAngleToward(
  current: number,
  target: number,
  maxStep: number,
): number {
  const diff = normalizeAngleRad(target - current);
  if (Math.abs(diff) <= maxStep) return normalizeAngleRad(target);
  return normalizeAngleRad(current + Math.sign(diff) * maxStep);
}

/**
 * PHASE 6-NPC1: リアル頭身NPC 9体＋共通モーション 8本による 60FPS 群衆マネージャー。
 * - 3エリア（元の街 20体 / 竹芝 18体 / しおかぜじま 15体）を最大 20 体プール再利用で切替配置。
 * - 距離別 LOD（0〜20m 毎フレーム / 20〜45m 3F分散 / 45〜80m 6F分散 / >80m 非表示）＋視錐台スキップ。
 * - 至近 6 体（20m以内可視）のみリアルタイム castShadow、残り 0〜45m 可視は 1 DC 丸影 InstancedMesh。
 * - ShaderMaterial / THREE.Points 一切不使用。
 */
export class CrowdNpcManager {
  public readonly root: THREE.Group;

  private readonly scene: THREE.Scene;
  private bundle: CrowdNpcAssetBundle | null = null;
  private readonly actorPool: PooledCrowdActor[] = [];
  private readonly activeNpcs: ActiveCrowdNpc[] = [];

  private currentArea: CrowdAreaId = 'city';
  private pendingGroundSampler: CrowdGroundHeightSampler = () => 0;
  private currentGuardZones: readonly CrowdGuardZone[] =
    getCrowdGuardZonesForArea('city');

  // 単一 InstancedMesh 丸影（固定長プール 24、1 DrawCall）
  private readonly blobShadowTex: THREE.CanvasTexture;
  private readonly blobShadowGeo: THREE.PlaneGeometry;
  private readonly blobShadowMat: THREE.MeshBasicMaterial;
  private readonly blobShadowInst: THREE.InstancedMesh;

  // ゼロアロケーション作業バッファ
  private readonly shadowCandidates: MutableCrowdShadowCandidate[] = [];
  private readonly shadowModes: CrowdShadowMode[] = [];
  private readonly visibleCollidersScratch: CrowdNpcColliderSnapshot[] = [];

  private frameCount = 0;
  private visibleCount = 0;
  private realtimeShadowCount = 0;
  private blobShadowCount = 0;
  private isDisposed = false;

  constructor(scene: THREE.Scene, maxAnisotropy: number) {
    this.scene = scene;

    this.root = new THREE.Group();
    this.root.name = CROWD_NPC_ROOT_NAME;
    this.scene.add(this.root);

    this.blobShadowTex = createBlobShadowTexture();
    this.blobShadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
    this.blobShadowGeo.rotateX(-Math.PI / 2);
    this.blobShadowMat = new THREE.MeshBasicMaterial({
      map: this.blobShadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.blobShadowInst = new THREE.InstancedMesh(
      this.blobShadowGeo,
      this.blobShadowMat,
      CROWD_BLOB_SHADOW_POOL_SIZE,
    );
    this.blobShadowInst.name = 'CrowdNpcBlobShadowInstanced';
    this.blobShadowInst.castShadow = false;
    this.blobShadowInst.receiveShadow = false;
    this.blobShadowInst.frustumCulled = false;
    this.blobShadowInst.renderOrder = 2;
    this.blobShadowInst.count = CROWD_BLOB_SHADOW_POOL_SIZE;
    this.hideAllBlobShadows();
    this.root.add(this.blobShadowInst);

    void this.initAssets(maxAnisotropy);
  }

  private async initAssets(maxAnisotropy: number): Promise<void> {
    try {
      const bundle = await loadCrowdNpcAssets(maxAnisotropy);
      if (this.isDisposed) return;
      this.bundle = bundle;
      if (bundle.loadedCharacterCount === 0) {
        console.warn('[CrowdNpcManager] No crowd NPC character GLBs loaded.');
        return;
      }
      this.rebuildActiveAreaRoster();
    } catch (err) {
      console.warn('[CrowdNpcManager] Unexpected error loading crowd NPCs:', err);
    }
  }

  public getStatus(): CrowdNpcStatusSnapshot {
    return {
      ready: this.bundle !== null && this.bundle.loadedCharacterCount > 0,
      area: this.currentArea,
      activeCount: this.activeNpcs.length,
      visibleCount: this.visibleCount,
      realtimeShadowCount: this.realtimeShadowCount,
      blobShadowCount: this.blobShadowCount,
    };
  }

  /**
   * エリア切替時に住民を再配置する（既存クローンをプールから再利用）。
   */
  public setArea(
    area: CrowdAreaId,
    getGroundY: CrowdGroundHeightSampler,
  ): void {
    this.currentArea = area;
    this.pendingGroundSampler = getGroundY;
    this.currentGuardZones = getCrowdGuardZonesForArea(area);
    if (!this.isDisposed && this.bundle && this.bundle.loadedCharacterCount > 0) {
      this.rebuildActiveAreaRoster();
    }
  }

  /**
   * 元の街の AI 交通車両が歩行中の群衆 NPC へ減速・配慮できるよう障害物スナップショットを追記する。
   */
  public appendTrafficObstacles(out: TrafficObstacle[]): void {
    if (this.isDisposed || this.currentArea !== 'city') return;
    for (let i = 0; i < this.activeNpcs.length; i += 1) {
      const npc = this.activeNpcs[i];
      if (!npc.actor.root.visible || npc.isSeated) continue;
      npc.obstacle.x = npc.x;
      npc.obstacle.z = npc.z;
      npc.obstacle.yaw = npc.yaw;
      out.push(npc.obstacle);
    }
  }

  /**
   * FIX-NPC1-POLISH: 現在可視状態の全群衆NPC（歩行・待機・着席）の現在位置と当たり判定半径を
   * ゼロアロケーションで返す軽量API。80m超で非表示のNPCは含まれない。
   */
  public getVisibleColliders(
    out?: CrowdNpcColliderSnapshot[],
  ): readonly CrowdNpcColliderSnapshot[] {
    const target = out ?? this.visibleCollidersScratch;
    target.length = 0;
    if (this.isDisposed || !this.root.visible) {
      return target;
    }
    for (let i = 0; i < this.activeNpcs.length; i += 1) {
      const npc = this.activeNpcs[i];
      if (!npc.actor.root.visible) continue;
      npc.collider.x = npc.x;
      npc.collider.y = npc.groundY;
      npc.collider.z = npc.z;
      npc.collider.radius = npc.params.collisionRadius;
      npc.collider.visible = true;
      target.push(npc.collider);
    }
    return target;
  }

  /**
   * FIX-NPC1-POLISH: プレイヤーと可視状態の群衆NPC間の水平円柱衝突解決（ゼロアロケーション・二乗距離）。
   */
  public resolvePlayerCollision(
    px: number,
    py: number,
    pz: number,
    playerRadius: number,
    out: CrowdNpcCollisionResult,
  ): boolean {
    if (this.isDisposed || !this.root.visible || this.activeNpcs.length === 0) {
      out.x = px;
      out.z = pz;
      out.collided = false;
      return false;
    }
    const visibleColliders = this.getVisibleColliders(this.visibleCollidersScratch);
    if (visibleColliders.length === 0) {
      out.x = px;
      out.z = pz;
      out.collided = false;
      return false;
    }
    return resolvePlayerCrowdNpcCollision(
      px,
      py,
      pz,
      playerRadius,
      visibleColliders,
      out,
    );
  }

  private hideAllBlobShadows(): void {
    _blobDummy.position.set(0, -1000, 0);
    _blobDummy.rotation.set(0, 0, 0);
    _blobDummy.scale.set(0, 0, 0);
    _blobDummy.updateMatrix();
    for (let i = 0; i < CROWD_BLOB_SHADOW_POOL_SIZE; i += 1) {
      this.blobShadowInst.setMatrixAt(i, _blobDummy.matrix);
    }
    this.blobShadowInst.instanceMatrix.needsUpdate = true;
    this.blobShadowInst.visible = false;
  }

  private releaseAllActiveActors(): void {
    for (let i = 0; i < this.activeNpcs.length; i += 1) {
      const actor = this.activeNpcs[i].actor;
      actor.inUse = false;
      actor.root.visible = false;
      this.setActorCastShadow(actor, false);
    }
    this.activeNpcs.length = 0;
    this.visibleCollidersScratch.length = 0;
    this.visibleCount = 0;
    this.realtimeShadowCount = 0;
    this.blobShadowCount = 0;
    this.hideAllBlobShadows();
  }

  private acquireActor(preferredModelId: CrowdModelId): PooledCrowdActor | null {
    if (!this.bundle) return null;
    const template = resolveCrowdCharacterTemplate(this.bundle, preferredModelId);
    if (!template) return null;

    // 1. 同一モデル ID の未使用プールスロットを最優先で再利用
    for (let i = 0; i < this.actorPool.length; i += 1) {
      const slot = this.actorPool[i];
      if (!slot.inUse && slot.modelId === template.modelId) {
        slot.inUse = true;
        return slot;
      }
    }

    // 2. 未生成なら新規クローン（全エリア通して必要最小限のみ生成）
    const cloned: ClonedCrowdCharacter = cloneCrowdCharacter(template);
    const root = new THREE.Group();
    root.name = `CrowdNpc_${template.modelId}_${this.actorPool.length}`;
    root.visible = false;
    root.add(cloned.model);
    this.root.add(root);

    const mixer = new THREE.AnimationMixer(cloned.model);
    const actions: Partial<Record<CrowdAnimName, THREE.AnimationAction>> = {};
    const animList: readonly CrowdAnimName[] = [
      'idle',
      'standing_idle',
      'walking',
      'running',
      'start_walking',
      'stop_walking',
      'sitting',
      'sitting_talking',
    ];
    for (let i = 0; i < animList.length; i += 1) {
      const name = animList[i];
      const clip = resolveSharedCrowdClip(this.bundle, name);
      if (clip) {
        // 共有 AnimationClip 参照をそのまま使用（複製しない）
        const action = mixer.clipAction(clip);
        if (name === 'start_walking' || name === 'stop_walking') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
        }
        actions[name] = action;
      }
    }

    let headBone: THREE.Object3D | null = null;
    let neckBone: THREE.Object3D | null = null;
    cloned.model.traverse((node) => {
      if (headBone && neckBone) return;
      const compact = node.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!headBone && (compact === 'mixamorighead' || compact.endsWith('head'))) {
        if (!compact.includes('topend') && !compact.includes('headtop')) {
          headBone = node;
        }
      } else if (
        !neckBone &&
        (compact === 'mixamorigneck' || compact.endsWith('neck'))
      ) {
        neckBone = node;
      }
    });

    const slot: PooledCrowdActor = {
      modelId: template.modelId,
      root,
      model: cloned.model,
      meshes: cloned.meshes,
      bindHeight: cloned.bindHeight,
      standingMinY: cloned.standingMinY,
      clipMinY: cloned.clipMinY,
      sittingHipsLocalY: cloned.sittingHipsLocalY,
      sittingTalkingHipsLocalY: cloned.sittingTalkingHipsLocalY,
      sittingSoleMinY: cloned.sittingSoleMinY,
      sittingTalkingSoleMinY: cloned.sittingTalkingSoleMinY,
      mixer,
      actions,
      headBone,
      neckBone,
      currentAction: null,
      currentAnimName: null,
      castShadowEnabled: false,
      inUse: true,
    };

    this.actorPool.push(slot);
    return slot;
  }

  private setActorCastShadow(actor: PooledCrowdActor, enabled: boolean): void {
    if (actor.castShadowEnabled === enabled) return;
    actor.castShadowEnabled = enabled;
    for (let i = 0; i < actor.meshes.length; i += 1) {
      actor.meshes[i].castShadow = enabled;
    }
  }

  private getTimeScaleForState(
    state: CrowdBehaviorState,
    params: CrowdAgeBehaviorParams,
  ): number {
    if (state === 'walking' || state === 'start_walking' || state === 'stop_walking') {
      return params.walkTimeScale;
    }
    if (state === 'running') {
      return params.runTimeScale;
    }
    return 1.0;
  }

  private getStateTargetDuration(
    state: CrowdBehaviorState,
    npc: ActiveCrowdNpc,
  ): number {
    const r = nextDeterministicRand01(npc);
    switch (state) {
      case 'start_walking': {
        const clipDur = npc.actor.actions.start_walking?.getClip().duration ?? 1.1;
        return Math.min(0.85, Math.max(0.35, clipDur * 0.35));
      }
      case 'stop_walking': {
        const clipDur = npc.actor.actions.stop_walking?.getClip().duration ?? 1.1;
        return Math.min(0.85, Math.max(0.35, clipDur * 0.35));
      }
      case 'idle':
      case 'standing_idle':
        return 2.6 + r * 4.2;
      case 'running':
        return 3.5 + r * 4.0;
      case 'sitting':
      case 'sitting_talking':
        return 24.0 + r * 28.0;
      case 'walking':
        return 12.0 + r * 10.0;
    }
  }

  private applyActionStateImmediate(
    actor: PooledCrowdActor,
    state: CrowdBehaviorState,
    params: CrowdAgeBehaviorParams,
    randomPhase01: number,
  ): void {
    const nextAction =
      actor.actions[state] ??
      actor.actions.idle ??
      actor.actions.walking ??
      null;
    actor.mixer.stopAllAction();
    if (!nextAction) {
      actor.currentAction = null;
      actor.currentAnimName = state;
      return;
    }

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1.0);
    nextAction.setEffectiveTimeScale(this.getTimeScaleForState(state, params));
    const dur = nextAction.getClip().duration;
    if (dur > 0.05 && state !== 'start_walking' && state !== 'stop_walking') {
      nextAction.time = (randomPhase01 * dur) % dur;
    }
    nextAction.play();

    // Aポーズ棒立ちを完全防止するため、初期アクション＋ランダム位相設定直後に 1 フレーム分即時適用
    actor.mixer.update(0.016);
    actor.root.updateMatrixWorld(true);
    actor.currentAction = nextAction;
    actor.currentAnimName = state;
  }

  private transitionActorState(
    npc: ActiveCrowdNpc,
    nextState: CrowdBehaviorState,
  ): void {
    if (npc.state === nextState) return;
    const prevAction = npc.actor.currentAction;
    const nextAction =
      npc.actor.actions[nextState] ??
      npc.actor.actions.idle ??
      npc.actor.actions.walking ??
      null;

    npc.state = nextState;
    npc.stateElapsedSec = 0;
    npc.targetDurationSec = this.getStateTargetDuration(nextState, npc);

    if (!nextAction || nextAction === prevAction) {
      if (nextAction) {
        nextAction.setEffectiveTimeScale(
          this.getTimeScaleForState(nextState, npc.params),
        );
      }
      return;
    }

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1.0);
    nextAction.setEffectiveTimeScale(
      this.getTimeScaleForState(nextState, npc.params),
    );
    nextAction.play();

    if (prevAction) {
      prevAction.crossFadeTo(nextAction, CROSSFADE_DURATION_SEC, false);
    } else {
      nextAction.fadeIn(CROSSFADE_DURATION_SEC);
    }

    npc.actor.currentAction = nextAction;
    npc.actor.currentAnimName = nextState;
  }

  private resolveClipMinY(actor: PooledCrowdActor, state: CrowdBehaviorState): number {
    const exact = actor.clipMinY[state];
    if (exact !== undefined && Number.isFinite(exact)) return exact;
    return actor.standingMinY;
  }

  private applyGroundingTransform(
    npc: ActiveCrowdNpc,
    getGroundY: CrowdGroundHeightSampler,
    dt = 0,
  ): void {
    const gy = getGroundY(npc.x, npc.z);
    npc.groundY = Number.isFinite(gy) ? gy : 0;

    if (npc.isSeated && npc.seatedBench) {
      const isTalking = npc.state === 'sitting_talking';
      const hipsY = isTalking
        ? npc.actor.sittingTalkingHipsLocalY
        : npc.actor.sittingHipsLocalY;
      const soleMinY = isTalking
        ? npc.actor.sittingTalkingSoleMinY
        : npc.actor.sittingSoleMinY;
      npc.y = computeBenchSeatRootY(
        npc.groundY,
        npc.seatedBench.seatHeightAboveGround,
        hipsY,
        npc.params.heightScale,
        npc.seatedBench.deckOffsetY,
        CROWD_SITTING_HIPS_ABOVE_SEAT_LOCAL_M,
        soleMinY,
      );
    } else {
      const targetMinY = this.resolveClipMinY(npc.actor, npc.state);
      if (dt <= 0 || targetMinY < npc.activeMinY) {
        // より低く沈むクリップへ遷移する瞬間は即時持ち上げて1フレームのめり込みも防ぐ
        npc.activeMinY = targetMinY;
      } else {
        const settle = Math.min(1, dt * 10);
        npc.activeMinY += (targetMinY - npc.activeMinY) * settle;
      }
      npc.y = computeGroundedRootY(
        npc.groundY,
        npc.activeMinY,
        npc.params.heightScale,
        CROWD_FOOT_GROUNDING_MARGIN_M,
      );
    }

    npc.actor.root.position.set(npc.x, npc.y, npc.z);
    npc.actor.root.rotation.set(0, npc.yaw, 0);
    npc.collider.x = npc.x;
    npc.collider.y = npc.groundY;
    npc.collider.z = npc.z;
    npc.collider.radius = npc.params.collisionRadius;
    npc.collider.visible = npc.actor.root.visible;
  }

  private rebuildActiveAreaRoster(): void {
    this.releaseAllActiveActors();
    if (!this.bundle) return;

    const roster = getCrowdRosterForArea(this.currentArea);
    const limit = Math.min(MAX_CROWD_POOL_SIZE, roster.length);

    for (let i = 0; i < limit; i += 1) {
      const spec = roster[i];
      const actor = this.acquireActor(spec.modelId);
      if (!actor) continue;

      const params = computeAgeBehaviorParams(
        spec.modelId,
        spec.seed01,
        actor.bindHeight,
      );
      actor.model.scale.setScalar(params.heightScale);
      actor.model.position.set(0, 0, 0);
      actor.model.rotation.set(0, 0, 0);

      let spawnX = spec.waypoints[0]?.x ?? 0;
      let spawnZ = spec.waypoints[0]?.z ?? 0;
      let spawnYaw = 0;
      let seatedBench: CrowdBenchSpec | null = null;
      let isSeated = false;
      let initialState: CrowdBehaviorState = spec.initialState;
      const wpIdx =
        spec.waypoints.length > 0
          ? spec.startWaypointIndex % spec.waypoints.length
          : 0;

      if (spec.benchId) {
        const bench = findCrowdBenchById(this.currentArea, spec.benchId);
        if (bench) {
          const seatPose = computeBenchSeatPose(
            bench,
            spec.seatSlot ?? 'single',
            0.14,
            0.38,
            params.heightScale,
          );
          spawnX = seatPose.x;
          spawnZ = seatPose.z;
          spawnYaw = seatPose.yaw;
          seatedBench = bench;
          isSeated = true;
          if (initialState !== 'sitting' && initialState !== 'sitting_talking') {
            initialState = spec.partnerId ? 'sitting_talking' : 'sitting';
          }
        }
      }

      if (!isSeated && spec.waypoints.length > 0) {
        const wp = spec.waypoints[wpIdx];
        const nextWp = spec.waypoints[(wpIdx + 1) % spec.waypoints.length];
        const safe = pushPointOutsideGuardZones(
          wp.x,
          wp.z,
          this.currentGuardZones,
          CROWD_TALKABLE_NPC_CLEARANCE_M,
        );
        spawnX = safe.x;
        spawnZ = safe.z;
        if (wp.lookYaw !== undefined) {
          spawnYaw = wp.lookYaw;
        } else if (nextWp) {
          spawnYaw = Math.atan2(nextWp.x - spawnX, nextWp.z - spawnZ);
        }
      }

      const initialClipMinY = this.resolveClipMinY(actor, initialState);

      const npc: ActiveCrowdNpc = {
        npcIndex: i,
        spec,
        actor,
        params,
        state: initialState,
        stateElapsedSec: 0,
        targetDurationSec: 4.0,
        waypointIndex: (wpIdx + 1) % Math.max(1, spec.waypoints.length),
        x: spawnX,
        y: 0,
        z: spawnZ,
        groundY: 0,
        activeMinY: initialClipMinY,
        yaw: spawnYaw,
        accumulatedDt: 0,
        seatedBench,
        isSeated,
        evadeTimerSec: 0,
        evadeDirX: 0,
        evadeDirZ: 0,
        prngState: ((i + 1) * 2654435761 + Math.floor(spec.seed01 * 9973)) >>> 0,
        obstacle: {
          id: spec.id,
          kind: 'pedestrian',
          x: spawnX,
          z: spawnZ,
          yaw: spawnYaw,
          halfW: params.collisionRadius,
          halfD: params.collisionRadius,
        },
        collider: {
          x: spawnX,
          y: 0,
          z: spawnZ,
          radius: params.collisionRadius,
          visible: true,
        },
      };

      npc.targetDurationSec = this.getStateTargetDuration(initialState, npc);
      const randomPhase01 = (spec.seed01 * 0.73 + i * 0.19) % 1.0;

      // 初期アクション再生＋ランダム位相設定直後に mixer.update(0.016) を実行してから表示
      this.applyActionStateImmediate(actor, initialState, params, randomPhase01);
      this.applySeatedGazeCorrection(npc);
      actor.root.visible = true;
      this.applyGroundingTransform(npc, this.pendingGroundSampler, 0);

      this.activeNpcs.push(npc);
    }
  }

  /**
   * PR #10B (保留不具合2「白服NPCの視線ズレ」修正):
   * AnimationMixer.update() の直後にのみ 1 回適用（LOD スキップフレームでは呼ばないため二重反転ゼロ）。
   */
  private applySeatedGazeCorrection(npc: ActiveCrowdNpc): void {
    if (!shouldMirrorSittingTalkingHead(npc.isSeated, npc.state, npc.spec.seatSlot)) {
      return;
    }
    const { headBone, neckBone } = npc.actor;
    let touched = false;
    if (neckBone) {
      const [x, y, z, w] = computeMirroredYawRollQuat(
        neckBone.quaternion.x,
        neckBone.quaternion.y,
        neckBone.quaternion.z,
        neckBone.quaternion.w,
      );
      neckBone.quaternion.set(x, y, z, w);
      touched = true;
    }
    if (headBone) {
      const [x, y, z, w] = computeMirroredYawRollQuat(
        headBone.quaternion.x,
        headBone.quaternion.y,
        headBone.quaternion.z,
        headBone.quaternion.w,
      );
      headBone.quaternion.set(x, y, z, w);
      touched = true;
    }
    if (touched) {
      npc.actor.model.updateMatrixWorld(true);
    }
  }

  private hasActiveSeatedPartner(npc: ActiveCrowdNpc): boolean {
    if (!npc.spec.partnerId || !npc.isSeated) return false;
    for (let i = 0; i < this.activeNpcs.length; i += 1) {
      const other = this.activeNpcs[i];
      if (other.spec.id === npc.spec.partnerId) {
        return other.isSeated;
      }
    }
    return false;
  }

  private stepNpcBehavior(
    npc: ActiveCrowdNpc,
    dt: number,
    ctx: CrowdNpcUpdateContext,
  ): void {
    npc.stateElapsedSec += dt;

    // 1. 着席中の処理（プレイヤーが同じベンチに座った場合は礼儀正しく起立）
    if (npc.isSeated && npc.seatedBench) {
      const playerTookBench =
        ctx.playerActiveBenchId !== null &&
        ctx.playerActiveBenchId !== undefined &&
        ctx.playerActiveBenchId === npc.seatedBench.id;

      const hasPartner = this.hasActiveSeatedPartner(npc);
      const next = resolveNextCrowdState(npc.state, {
        stateElapsedSec: npc.stateElapsedSec,
        targetDurationSec: npc.targetDurationSec,
        hasThreat: false,
        arrivedAtWaypoint: false,
        blockedByTrafficLight: false,
        wantsPause: false,
        wantsRun: false,
        prefersStandingIdle: true,
        hasSeatedPartner: hasPartner,
        shouldStandUpFromBench: playerTookBench,
      });

      if (playerTookBench) {
        const fwdX = Math.sin(npc.seatedBench.yaw);
        const fwdZ = Math.cos(npc.seatedBench.yaw);
        const safeStand = pushPointOutsideGuardZones(
          npc.seatedBench.x + fwdX * 1.15,
          npc.seatedBench.z + fwdZ * 1.15,
          this.currentGuardZones,
          CROWD_TALKABLE_NPC_CLEARANCE_M,
        );
        npc.x = safeStand.x;
        npc.z = safeStand.z;
        npc.isSeated = false;
        npc.seatedBench = null;
        this.transitionActorState(npc, next);
        this.applyGroundingTransform(npc, ctx.getGroundY);
        return;
      }

      if (next !== npc.state) {
        this.transitionActorState(npc, next);
      }
      this.applyGroundingTransform(npc, ctx.getGroundY);
      return;
    }

    // 2. 接近車両への緊急回避判定（元の街等）
    const threats = ctx.vehicleThreats;
    let hasThreat = false;
    if (threats && threats.length > 0) {
      const avoid = computeVehicleAvoidance(npc.x, npc.z, threats, 7.5);
      if (avoid.active) {
        hasThreat = true;
        npc.evadeTimerSec = 1.4;
        npc.evadeDirX = avoid.escapeX;
        npc.evadeDirZ = avoid.escapeZ;
      }
    }
    if (!hasThreat && npc.evadeTimerSec > 0) {
      npc.evadeTimerSec = Math.max(0, npc.evadeTimerSec - dt);
      if (npc.evadeTimerSec > 0) {
        hasThreat = true;
      }
    }

    // 3. ウェイポイント目標と信号待ち判定
    const waypoints = npc.spec.waypoints;
    const wpCount = waypoints.length;
    const targetWp = wpCount > 0 ? waypoints[npc.waypointIndex % wpCount] : null;
    const prevWp =
      wpCount > 0
        ? waypoints[(npc.waypointIndex - 1 + wpCount) % wpCount]
        : null;

    let arrivedAtWaypoint = false;
    let blockedByTrafficLight = false;

    if (
      !hasThreat &&
      this.currentArea === 'city' &&
      ctx.trafficLights &&
      prevWp?.nextCrosswalkAxis &&
      targetWp
    ) {
      const distFromCurb = Math.hypot(npc.x - prevWp.x, npc.z - prevWp.z);
      if (
        distFromCurb < 1.3 &&
        !ctx.trafficLights.canPedestrianStartCrossing(prevWp.nextCrosswalkAxis)
      ) {
        blockedByTrafficLight = true;
      }
    }

    if (hasThreat) {
      if (npc.state !== 'running') {
        this.transitionActorState(npc, 'running');
      }
      const speed = npc.params.runSpeedMs;
      const candX = npc.x + npc.evadeDirX * speed * dt;
      const candZ = npc.z + npc.evadeDirZ * speed * dt;
      const safe = pushPointOutsideGuardZones(
        candX,
        candZ,
        this.currentGuardZones,
        CROWD_TALKABLE_NPC_CLEARANCE_M,
      );
      npc.x = safe.x;
      npc.z = safe.z;
      const targetYaw = Math.atan2(npc.evadeDirX, npc.evadeDirZ);
      npc.yaw = moveAngleToward(npc.yaw, targetYaw, TURN_RATE_RAD_S * 1.4 * dt);
      this.applyGroundingTransform(npc, ctx.getGroundY, dt);
      return;
    }

    let pausedForPlayer = false;

    if (
      targetWp &&
      !blockedByTrafficLight &&
      (npc.state === 'walking' ||
        npc.state === 'running' ||
        npc.state === 'start_walking')
    ) {
      const dx = targetWp.x - npc.x;
      const dz = targetWp.z - npc.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= WAYPOINT_REACH_DIST_M) {
        arrivedAtWaypoint = true;
        npc.waypointIndex = (npc.waypointIndex + 1) % wpCount;
      } else {
        const dirX = dx / dist;
        const dirZ = dz / dist;

        // FIX-NPC1-POLISH: プレイヤーへのソフト回避（正面至近時は一時停止・近接時は減速して横避け）
        const avoidPlayer = computePlayerSoftAvoidance(
          npc.x,
          npc.z,
          dirX,
          dirZ,
          ctx.playerX,
          ctx.playerZ,
          _playerAvoidScratch,
        );

        if (avoidPlayer.shouldPause) {
          pausedForPlayer = true;
          const lookPlayerYaw = Math.atan2(
            ctx.playerX - npc.x,
            ctx.playerZ - npc.z,
          );
          npc.yaw = moveAngleToward(
            npc.yaw,
            lookPlayerYaw,
            TURN_RATE_RAD_S * 0.55 * dt,
          );
        } else {
          const speedMul =
            (npc.state === 'running'
              ? npc.params.runSpeedMs
              : npc.state === 'start_walking'
                ? npc.params.walkSpeedMs * 0.55
                : npc.params.walkSpeedMs) * avoidPlayer.speedScale;
          const step = Math.min(dist, speedMul * dt);
          const moveX = avoidPlayer.steerX;
          const moveZ = avoidPlayer.steerZ;
          const candX = npc.x + moveX * step;
          const candZ = npc.z + moveZ * step;
          const safe = pushPointOutsideGuardZones(
            candX,
            candZ,
            this.currentGuardZones,
            CROWD_TALKABLE_NPC_CLEARANCE_M,
          );
          npc.x = safe.x;
          npc.z = safe.z;
          const targetYaw = Math.atan2(moveX, moveZ);
          npc.yaw = moveAngleToward(npc.yaw, targetYaw, TURN_RATE_RAD_S * dt);
        }
      }
    } else if (npc.state === 'stop_walking' && targetWp) {
      const dx = targetWp.x - npc.x;
      const dz = targetWp.z - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.25) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const avoidPlayer = computePlayerSoftAvoidance(
          npc.x,
          npc.z,
          dirX,
          dirZ,
          ctx.playerX,
          ctx.playerZ,
          _playerAvoidScratch,
        );
        if (!avoidPlayer.shouldPause) {
          const creep = Math.min(
            dist,
            npc.params.walkSpeedMs * 0.22 * avoidPlayer.speedScale * dt,
          );
          const safe = pushPointOutsideGuardZones(
            npc.x + avoidPlayer.steerX * creep,
            npc.z + avoidPlayer.steerZ * creep,
            this.currentGuardZones,
            CROWD_TALKABLE_NPC_CLEARANCE_M,
          );
          npc.x = safe.x;
          npc.z = safe.z;
        }
      }
    } else if (
      (npc.state === 'idle' || npc.state === 'standing_idle') &&
      prevWp?.lookYaw !== undefined
    ) {
      npc.yaw = moveAngleToward(npc.yaw, prevWp.lookYaw, TURN_RATE_RAD_S * 0.5 * dt);
    }

    // 4. 次ステート遷移
    const pauseChance = targetWp?.pauseChance ?? 0.25;
    const wantsPause =
      arrivedAtWaypoint && nextDeterministicRand01(npc) < pauseChance;
    const wantsRun = nextDeterministicRand01(npc) < npc.params.runChance;
    const prefersStandingIdle = (npc.npcIndex & 1) === 1;

    const nextState = resolveNextCrowdState(npc.state, {
      stateElapsedSec: npc.stateElapsedSec,
      targetDurationSec: npc.targetDurationSec,
      hasThreat: false,
      arrivedAtWaypoint,
      blockedByTrafficLight: blockedByTrafficLight || pausedForPlayer,
      wantsPause,
      wantsRun,
      prefersStandingIdle,
      hasSeatedPartner: false,
      shouldStandUpFromBench: false,
    });

    if (nextState !== npc.state) {
      this.transitionActorState(npc, nextState);
    }

    this.applyGroundingTransform(npc, ctx.getGroundY, dt);
  }

  /**
   * 毎フレーム更新：
   * - カメラ Frustum と距離 80m 判定
   * - 距離別 LOD（0〜20m 毎F / 20〜45m 3F分散 / 45〜80m 6F分散）＋視錐台外 mixer スキップ
   * - プレイヤー至近 6 体のみ castShadow = true、20〜45m 可視＆20m内7体目以降は 1 DC 丸影へ追従
   */
  public update(ctx: CrowdNpcUpdateContext): void {
    if (this.isDisposed || this.activeNpcs.length === 0) return;

    this.frameCount += 1;
    const dt = Math.min(Math.max(ctx.dt, 0), 0.1);

    // 1. カメラ視錐台を1フレーム1回だけ構築（ゼロアロケーション）
    ctx.camera.updateMatrixWorld();
    _projScreenMat.multiplyMatrices(
      ctx.camera.projectionMatrix,
      ctx.camera.matrixWorldInverse,
    );
    _frustum.setFromProjectionMatrix(_projScreenMat);

    const npcCount = this.activeNpcs.length;
    this.shadowCandidates.length = npcCount;
    let visCount = 0;

    // 2. 各 NPC の LOD 判定・軽量移動更新・フレーム分散 AnimationMixer 更新
    for (let i = 0; i < npcCount; i += 1) {
      const npc = this.activeNpcs[i];
      const dx = npc.x - ctx.playerX;
      const dz = npc.z - ctx.playerZ;
      const distM = Math.hypot(dx, dz);

      _cullSphere.center.set(npc.x, npc.groundY + 1.05, npc.z);
      _cullSphere.radius = CULL_SPHERE_RADIUS_M;
      const inFrustum = _frustum.intersectsSphere(_cullSphere);

      const lodStep = stepCrowdLodMixer(
        distM,
        inFrustum,
        this.frameCount,
        npc.npcIndex,
        dt,
        npc.accumulatedDt,
      );

      npc.accumulatedDt = lodStep.nextAccumulatedDt;
      npc.actor.root.visible = lodStep.isVisible;
      npc.collider.visible = lodStep.isVisible;

      if (lodStep.isVisible) {
        visCount += 1;
        // 座標移動・接地はカクつき防止のため可視帯域で軽量更新
        this.stepNpcBehavior(npc, dt, ctx);

        if (lodStep.shouldUpdateMixer && lodStep.mixerDt > 0) {
          npc.actor.mixer.update(lodStep.mixerDt);
          this.applySeatedGazeCorrection(npc);
        }
      }

      let candidate = this.shadowCandidates[i];
      if (!candidate) {
        candidate = {
          index: i,
          distanceMeters: distM,
          lodBand: lodStep.lodBand,
          isVisible: lodStep.isVisible,
          inFrustum,
        };
        this.shadowCandidates[i] = candidate;
      } else {
        candidate.index = i;
        candidate.distanceMeters = distM;
        candidate.lodBand = lodStep.lodBand;
        candidate.isVisible = lodStep.isVisible;
        candidate.inFrustum = inFrustum;
      }
    }

    // 3. リアルタイム影（上位6体・20m以内可視）と丸影（20〜45m可視＋20m内7体目以降）を割り当て
    assignCrowdShadows(
      this.shadowCandidates,
      MAX_CROWD_REALTIME_SHADOWS,
      this.shadowModes,
    );

    let rtShadows = 0;
    let blobCount = 0;

    for (let i = 0; i < npcCount; i += 1) {
      const npc = this.activeNpcs[i];
      const mode = this.shadowModes[i];
      const useRealtime = mode === 'realtime';
      this.setActorCastShadow(npc.actor, useRealtime);
      if (useRealtime) {
        rtShadows += 1;
      } else if (
        mode === 'blob' &&
        blobCount < CROWD_BLOB_SHADOW_POOL_SIZE
      ) {
        const s = computeCrowdBlobShadowScale(
          npc.params.heightScale,
          npc.actor.modelId,
        );
        _blobDummy.position.set(
          npc.x,
          npc.groundY + CROWD_BLOB_SHADOW_Y_OFFSET_M,
          npc.z,
        );
        _blobDummy.rotation.set(0, npc.yaw, 0);
        _blobDummy.scale.set(s, 1, s);
        _blobDummy.updateMatrix();
        this.blobShadowInst.setMatrixAt(blobCount, _blobDummy.matrix);
        blobCount += 1;
      }
    }

    // 不要スロットはスケール 0 で隠す
    if (blobCount < CROWD_BLOB_SHADOW_POOL_SIZE) {
      _blobDummy.position.set(0, -1000, 0);
      _blobDummy.rotation.set(0, 0, 0);
      _blobDummy.scale.set(0, 0, 0);
      _blobDummy.updateMatrix();
      for (let slot = blobCount; slot < CROWD_BLOB_SHADOW_POOL_SIZE; slot += 1) {
        this.blobShadowInst.setMatrixAt(slot, _blobDummy.matrix);
      }
    }

    const nightFactor = ctx.nightFactor ?? 0;
    this.blobShadowMat.opacity = Math.max(0.16, 0.42 * (1.0 - nightFactor * 0.48));
    this.blobShadowInst.visible = blobCount > 0;
    this.blobShadowInst.instanceMatrix.needsUpdate = true;

    this.visibleCount = visCount;
    this.realtimeShadowCount = rtShadows;
    this.blobShadowCount = blobCount;
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    this.releaseAllActiveActors();

    for (let i = 0; i < this.actorPool.length; i += 1) {
      const slot = this.actorPool[i];
      slot.mixer.stopAllAction();
      slot.mixer.uncacheRoot(slot.model);
      this.root.remove(slot.root);
    }
    this.actorPool.length = 0;

    this.root.remove(this.blobShadowInst);
    this.blobShadowGeo.dispose();
    this.blobShadowMat.dispose();
    this.blobShadowTex.dispose();

    this.scene.remove(this.root);
    disposeCrowdNpcAssetCache();
    this.bundle = null;
  }
}
