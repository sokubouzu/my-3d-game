import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { SoundManager } from '../audio/soundManager';
import {
  applyOfficerWarningGesture,
  applyProceduralHumanoidLocomotion,
  captureHumanoidRig,
  resetHumanoidRigToRest,
  type HumanoidBoneRig,
} from '../pedestrians/pedestrianAnimation';
import {
  createNpcFootAoTexture,
  type LoadedPedestrianTemplate,
} from '../pedestrians/pedestrianManager';
import type { PlayerController } from '../player/playerController';
import type { CollisionWorld } from '../world/collisionWorld';
import type { PoliceCruiser } from './policeCruiser';
import type { PoliceSystem } from './policeSystem';
import type {
  ArrestCinematicStage,
  ArrestCinematicStatusSnapshot,
  PoliceArrestContext,
} from './policeTypes';

const PHASE_APPROACH_END = 1.45;
const PHASE_WARNING_END = 3.30;
const FADE_OUT_START = 2.65;
const RESULT_MIN_SKIP_SEC = 0.45;
const RESULT_AUTO_CONTINUE_SEC = 4.2;
const RECOVER_FADE_IN_SEC = 0.45;

/** 復帰先の安全な歩道候補（初期スポーン付近の中央交差点4隅歩道・駅前広場歩道） */
const SAFE_RELEASE_SIDEWALK_CANDIDATES: ReadonlyArray<{
  x: number;
  z: number;
  yaw: number;
}> = [
  // 南西歩道（初期スポーン付近・中央交差点を望む安全な歩道）
  { x: -8.2, z: 8.2, yaw: Math.PI * 0.25 },
  // 南東歩道
  { x: 8.2, z: 8.2, yaw: -Math.PI * 0.25 },
  // 北西歩道
  { x: -8.2, z: -8.2, yaw: Math.PI * 0.75 },
  // 北東歩道
  { x: 8.2, z: -8.2, yaw: -Math.PI * 0.75 },
  // 南幹線西側歩道
  { x: -8.2, z: 16.0, yaw: Math.PI * 0.5 },
  // 南幹線東側歩道
  { x: 8.2, z: 16.0, yaw: -Math.PI * 0.5 },
  // 西幹線南側歩道
  { x: -16.0, z: 8.2, yaw: 0 },
  // 東幹線南側歩道
  { x: 16.0, z: 8.2, yaw: 0 },
];

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + normalizeAngle(b - a) * t);
}

/**
 * PHASE 5-NPC1: Mixamo リアル 3D 警察隊員（`Swat.glb`）アクター。
 * - ジオメトリ・テクスチャは `PedestrianManager` が保持する `Swat.glb` テンプレートと完全共有（VRAM増分 0）。
 * - `castShadow = false` 厳守＋足元ベイク接地影 AO デカール付き。
 * - `player.glb` からリターゲット済みの Idle / Walking / Running クリップを使用し、
 *   ロード待機中でも正規化ボーン手続き型アニメーションへ自動フォールバックして Tポーズ滑走を 0% に防止する。
 */
export class PoliceOfficerActor {
  public readonly root: THREE.Group;
  private readonly model: THREE.Object3D;
  private readonly rig: HumanoidBoneRig;
  private readonly mixer: THREE.AnimationMixer;
  private idleAction: THREE.AnimationAction | null = null;
  private walkAction: THREE.AnimationAction | null = null;
  private runAction: THREE.AnimationAction | null = null;
  private hasRetargetedClips = false;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private animMode: 'idle' | 'walk' | 'run' = 'idle';
  private procPhase = 0;
  private lifeTimeSec = 0;

  constructor(template: LoadedPedestrianTemplate, actorName = 'SwatPoliceOfficer') {
    const cloned = SkeletonUtils.clone(template.scene);
    this.model = cloned;
    const isSwat = template.spec.id === 'swat_officer';

    // 身長 1.80m の凛々しい SWAT 隊員プロポーション（足裏 Y=0 厳密接地）
    const targetHeight = 1.80;
    const heightRatio = targetHeight / Math.max(0.5, template.spec.targetBaseHeightMeters);
    const scale = template.baseScaleFactor * heightRatio;
    cloned.scale.set(scale * 1.02, scale, scale * 1.02);
    cloned.position.set(0, template.baseMinYOffset * heightRatio, 0);

    cloned.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.frustumCulled = false;
      }
      if (!(node instanceof THREE.Mesh)) return;
      // 厳守: M1 iPad Air 60FPS 維持のため castShadow は絶対に追加しない
      node.castShadow = false;
      node.receiveShadow = true;

      const normalizeMat = (mat: THREE.Material): THREE.Material => {
        const c = mat.clone();
        this.ownedMaterials.push(c);
        if (!(c instanceof THREE.MeshStandardMaterial)) return c;
        c.envMapIntensity = 0.80;
        if (isSwat) {
          // Swat.glb 本来のリアルなタクティカル装備・ヘルメット質感を維持しつつ non-PBR の過大な metalness を適正化
          c.metalness = Math.min(c.metalness, 0.14);
          c.roughness = Math.max(0.60, Math.min(0.84, c.roughness));
          c.transparent = false;
          c.depthWrite = true;
        } else {
          // Swat.glb ロード失敗時のフォールバック素体用（濃紺制服トーン）
          c.metalness = Math.min(c.metalness, 0.06);
          c.roughness = Math.max(0.68, Math.min(0.86, c.roughness));
        }
        return c;
      };

      if (Array.isArray(node.material)) {
        node.material = node.material.map(normalizeMat);
      } else if (node.material) {
        node.material = normalizeMat(node.material);
      }
    });

    this.root = new THREE.Group();
    this.root.name = actorName;
    this.root.rotation.order = 'YXZ';
    this.root.visible = false;
    this.root.add(cloned);

    // 足元ベイク接地影 AO デカール（castShadow 0 / 浮き防止）
    const aoTex = createNpcFootAoTexture();
    const aoGeo = new THREE.PlaneGeometry(0.96, 0.96);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.ownedTextures.push(aoTex);
    this.ownedGeometries.push(aoGeo);
    this.ownedMaterials.push(aoMat);
    const aoMesh = new THREE.Mesh(aoGeo, aoMat);
    aoMesh.position.y = 0.012;
    aoMesh.castShadow = false;
    aoMesh.receiveShadow = false;
    this.root.add(aoMesh);

    this.rig = captureHumanoidRig(cloned);
    this.mixer = new THREE.AnimationMixer(cloned);
    this.syncClipsFromTemplate(template);

    // 初期ポーズ即反映（Tポーズ防止）
    applyProceduralHumanoidLocomotion(this.rig, 'idle', 0, 0, 0);
    this.root.updateMatrixWorld(true);
  }

  public syncClipsFromTemplate(template: LoadedPedestrianTemplate): void {
    const rc = template.retargetedClips;
    const hasClips = Boolean(rc.idle || rc.walk);
    if (!hasClips || this.hasRetargetedClips) return;

    this.mixer.stopAllAction();
    this.idleAction = rc.idle ? this.mixer.clipAction(rc.idle) : null;
    this.walkAction = rc.walk ? this.mixer.clipAction(rc.walk) : null;
    this.runAction = rc.run ? this.mixer.clipAction(rc.run) : null;
    this.hasRetargetedClips = true;
    this.animMode = 'idle';
    if (this.idleAction) {
      this.idleAction.reset().play();
    }
  }

  public setVisible(visible: boolean): void {
    if (!visible && this.root.visible) {
      resetHumanoidRigToRest(this.rig);
      this.animMode = 'idle';
      if (this.hasRetargetedClips) {
        this.mixer.stopAllAction();
        if (this.idleAction) {
          this.idleAction.reset();
          this.idleAction.enabled = true;
          this.idleAction.setEffectiveWeight(1);
          this.idleAction.play();
        }
      }
    }
    this.root.visible = visible;
  }

  public updatePose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    walking: boolean,
    timeScale: number,
    dt: number,
    running = false,
    warningBlend01 = 0,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.lifeTimeSec += safeDt;
    this.root.visible = true;
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, normalizeAngle(yaw), 0);

    const desiredMode: 'idle' | 'walk' | 'run' = running
      ? 'run'
      : walking
        ? 'walk'
        : 'idle';

    if (this.hasRetargetedClips) {
      if (desiredMode !== this.animMode) {
        const next =
          desiredMode === 'run'
            ? (this.runAction ?? this.walkAction ?? this.idleAction)
            : desiredMode === 'walk'
              ? (this.walkAction ?? this.idleAction)
              : this.idleAction;
        const prev =
          this.animMode === 'run'
            ? (this.runAction ?? this.walkAction ?? this.idleAction)
            : this.animMode === 'walk'
              ? (this.walkAction ?? this.idleAction)
              : this.idleAction;

        if (next) {
          next.reset();
          next.enabled = true;
          next.setEffectiveWeight(1);
          next.play();
          if (prev && prev !== next) {
            prev.crossFadeTo(next, 0.18, false);
          }
        }
        this.animMode = desiredMode;
      }

      const active =
        this.animMode === 'run'
          ? (this.runAction ?? this.walkAction)
          : this.animMode === 'walk'
            ? this.walkAction
            : this.idleAction;
      if (active) {
        active.timeScale = timeScale;
      }
      this.mixer.update(safeDt);
    } else {
      const freq = desiredMode === 'run' ? 9.4 : desiredMode === 'walk' ? 6.2 : 1.0;
      this.procPhase += safeDt * freq * Math.max(0.6, timeScale);
      applyProceduralHumanoidLocomotion(
        this.rig,
        desiredMode === 'run' ? 'jog' : desiredMode,
        this.procPhase,
        Math.max(0.6, timeScale),
        this.lifeTimeSec,
      );
    }
    applyOfficerWarningGesture(this.rig, warningBlend01, this.lifeTimeSec);
    this.root.updateMatrixWorld(true);
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.root.removeFromParent();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.ownedTextures.length = 0;
  }
}

export interface ArrestCinematicStartCallbacks {
  /** 乗車中だった場合に自動強制降車を実行するコールバック */
  forceDismountPlayer: (standX: number, standY: number, standZ: number, standYaw: number) => void;
  /** 暗転中に安全歩道へプレイヤーを復帰させ、手配解除＆カメラ復元を行うコールバック */
  executeSafeRelease: (x: number, y: number, z: number, yaw: number) => void;
  /** 全演出（フェードイン含む）完全終了時のコールバック */
  onSequenceFullyFinished: () => void;
}

export interface ArrestCinematicUpdateDeps {
  dt: number;
  camera: THREE.PerspectiveCamera;
  nightFactor: number;
  playerController: PlayerController | null;
  soundManager: SoundManager;
  focusPosOut: THREE.Vector3;
}

/**
 * PHASE 5-C2 / PHASE 4-C: 確保時の自然な逮捕演出コントローラー。
 *
 * 自然な3ステップ構成（約3.3秒＋罰金リザルト画面）：
 * 1. pullover (0.0〜1.45s): パトカー停止＆乗車中なら降車・警官がプレイヤーの近くへ駆け寄る（背面拘束なし）
 * 2. escort (1.45〜3.30s): 警官がプレイヤー正面手前で停止して「停止・警告」モーション＋短い確保演出後に暗転
 * 3. result -> recovering (3.30s〜): 罰金リザルト表示（タップ/キーで続行可）→ 安全歩道へ徒歩復帰＆操作再開
 */
export class ArrestCinematicController {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly policeSystem: PoliceSystem;
  private readonly getOfficerTemplate: () => LoadedPedestrianTemplate | null;

  private officer: PoliceOfficerActor | null = null;
  private stage: ArrestCinematicStage = 'inactive';
  private elapsedSec = 0;
  private resultElapsedSec = 0;
  private recoverElapsedSec = 0;
  private letterbox01 = 0;
  private fadeBlack01 = 0;

  private context: PoliceArrestContext | null = null;
  private callbacks: ArrestCinematicStartCallbacks | null = null;
  private arrestingCruiser: PoliceCruiser | null = null;
  private sideSign = 1; // +1 = パトカー左側面, -1 = パトカー右側面

  // パトカー停車ポーズ
  private cruiserStartX = 0;
  private cruiserStartZ = 0;
  private cruiserStartYaw = 0;
  private cruiserParkedX = 0;
  private cruiserParkedZ = 0;
  private cruiserParkedYaw = 0;
  private cruiserCurX = 0;
  private cruiserCurY = 0;
  private cruiserCurZ = 0;
  private cruiserCurYaw = 0;

  // プレイヤー・警官の基準座標
  private playerStandX = 0;
  private playerStandZ = 0;
  private officerStartX = 0;
  private officerStartZ = 0;
  private officerHaltX = 0;
  private officerHaltZ = 0;
  private officerAlreadyDeployed = false;

  // ワンショット演出トリガー済みフラグ
  private forcedDismountDone = false;
  private releaseExecuted = false;
  private officerStepAccum = 0;

  // カメラ制御スクラッチ（ゼロアロケーション）
  private readonly camPosCur = new THREE.Vector3();
  private readonly camLookCur = new THREE.Vector3();
  private readonly camPosDesired = new THREE.Vector3();
  private readonly camLookDesired = new THREE.Vector3();
  private readonly camRayDir = new THREE.Vector3();
  private isDisposed = false;

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    policeSystem: PoliceSystem,
    getOfficerTemplate: () => LoadedPedestrianTemplate | null,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.policeSystem = policeSystem;
    this.getOfficerTemplate = getOfficerTemplate;
  }

  public isActive(): boolean {
    return this.stage !== 'inactive';
  }

  public getStage(): ArrestCinematicStage {
    return this.stage;
  }

  public getStatus(): ArrestCinematicStatusSnapshot {
    const showResult = this.stage === 'result';
    const remainingAuto = showResult
      ? Math.max(0, RESULT_AUTO_CONTINUE_SEC - this.resultElapsedSec)
      : 0;
    return {
      active: this.stage !== 'inactive',
      stage: this.stage,
      elapsedSec: this.elapsedSec,
      letterbox01: this.letterbox01,
      fadeBlack01: this.fadeBlack01,
      showResult,
      canSkipResult: showResult && this.resultElapsedSec >= RESULT_MIN_SKIP_SEC,
      resultAutoContinueSec: remainingAuto,
      context: this.context,
    };
  }

  /**
   * 確保成立時に呼び出し、自然な確保・警告演出シーケンスを開始する。
   */
  public start(
    context: PoliceArrestContext,
    camera: THREE.PerspectiveCamera,
    callbacks: ArrestCinematicStartCallbacks,
  ): boolean {
    if (this.isDisposed || this.stage !== 'inactive') {
      return false;
    }

    this.context = context;
    this.callbacks = callbacks;
    this.stage = 'pullover';
    this.elapsedSec = 0;
    this.resultElapsedSec = 0;
    this.recoverElapsedSec = 0;
    this.letterbox01 = 0;
    this.fadeBlack01 = 0;

    this.forcedDismountDone = !context.wasDriving;
    this.releaseExecuted = false;
    this.officerStepAccum = 0;

    const deployedPose = this.policeSystem.consumeArrestOfficerPose(
      context.arrestingCruiserId,
    );

    // 確保パトカーを取得（見つからない場合は最初のプール車両を安全に利用）
    const cruisers = this.policeSystem.getAllCruisers();
    this.arrestingCruiser =
      this.policeSystem.getCruiserById(context.arrestingCruiserId) ??
      cruisers.find((c) => c.isActive()) ??
      cruisers[0] ??
      null;

    this.cruiserStartX = this.arrestingCruiser
      ? this.arrestingCruiser.getX()
      : context.cruiserPosition.x;
    this.cruiserStartZ = this.arrestingCruiser
      ? this.arrestingCruiser.getZ()
      : context.cruiserPosition.z;
    this.cruiserStartYaw = this.arrestingCruiser
      ? this.arrestingCruiser.getYaw()
      : context.cruiserYaw;

    // 既に停車・警官降車済みならそのまま静止、走行直後のみ前方が空いていれば軽く寄せて完全停止
    const fwdX0 = Math.sin(this.cruiserStartYaw);
    const fwdZ0 = Math.cos(this.cruiserStartYaw);
    const cruiserWasStopped =
      !this.arrestingCruiser ||
      Math.abs(this.arrestingCruiser.getSpeed()) <= 0.35;
    const pullForwardDist = this.computeClearForwardDistance(
      this.cruiserStartX,
      this.cruiserStartZ,
      this.cruiserStartYaw,
      4.5,
      this.arrestingCruiser?.id,
    );
    const glideDist =
      !deployedPose && !cruiserWasStopped && pullForwardDist > 2.8 ? 0.95 : 0.0;
    this.cruiserParkedX = this.cruiserStartX + fwdX0 * glideDist;
    this.cruiserParkedZ = this.cruiserStartZ + fwdZ0 * glideDist;
    this.cruiserParkedYaw = this.cruiserStartYaw;

    this.sideSign = deployedPose
      ? deployedPose.exitSide
      : this.chooseBestEscortSide(
          this.cruiserParkedX,
          this.cruiserParkedZ,
          this.cruiserParkedYaw,
          context.playerPosition.x,
          context.playerPosition.z,
          this.arrestingCruiser?.id,
        );

    const fwdX = Math.sin(this.cruiserParkedYaw);
    const fwdZ = Math.cos(this.cruiserParkedYaw);
    const sideX = Math.cos(this.cruiserParkedYaw) * this.sideSign;
    const sideZ = -Math.sin(this.cruiserParkedYaw) * this.sideSign;

    // 徒歩時はプレイヤーをその場に立たせ、乗車時のみパトカー横の安全地面へ降車させる
    if (!context.wasDriving) {
      const playerRes = this.collisionWorld.resolveHorizontalCollision(
        context.playerPosition.x,
        context.playerPosition.y,
        context.playerPosition.z,
        0.38,
        1.8,
      );
      this.playerStandX = playerRes.x;
      this.playerStandZ = playerRes.z;
    } else {
      const candX = this.cruiserParkedX + sideX * 2.75 + fwdX * 0.15;
      const candZ = this.cruiserParkedZ + sideZ * 2.75 + fwdZ * 0.15;
      const playerRes = this.collisionWorld.resolveHorizontalCollision(
        candX,
        Math.max(0, context.playerPosition.y),
        candZ,
        0.38,
        1.8,
      );
      this.playerStandX = playerRes.x;
      this.playerStandZ = playerRes.z;
    }

    // 警官の駆け寄り開始地点（既に追跡中だった場合はその位置をシームレス継承）と停止警告地点 (1.75m 手前)
    if (deployedPose) {
      this.officerStartX = deployedPose.x;
      this.officerStartZ = deployedPose.z;
      this.officerAlreadyDeployed = true;
    } else {
      const rawDoorX = this.cruiserParkedX + sideX * 1.48 + fwdX * 0.45;
      const rawDoorZ = this.cruiserParkedZ + sideZ * 1.48 + fwdZ * 0.45;
      const doorRes = this.collisionWorld.resolveHorizontalCollision(
        rawDoorX,
        Math.max(0, this.collisionWorld.getGroundHeight(rawDoorX, rawDoorZ)),
        rawDoorZ,
        0.36,
        1.8,
      );
      this.officerStartX = doorRes.x;
      this.officerStartZ = doorRes.z;
      this.officerAlreadyDeployed = false;
    }

    let dirToOfficerX = this.officerStartX - this.playerStandX;
    let dirToOfficerZ = this.officerStartZ - this.playerStandZ;
    let dirLen = Math.hypot(dirToOfficerX, dirToOfficerZ);
    if (dirLen < 0.25) {
      dirToOfficerX = this.cruiserParkedX - this.playerStandX;
      dirToOfficerZ = this.cruiserParkedZ - this.playerStandZ;
      dirLen = Math.hypot(dirToOfficerX, dirToOfficerZ);
    }
    if (dirLen < 0.25) {
      dirToOfficerX = sideX;
      dirToOfficerZ = sideZ;
      dirLen = 1;
    }
    const ux = dirToOfficerX / dirLen;
    const uz = dirToOfficerZ / dirLen;
    const haltRawX = this.playerStandX + ux * 1.75;
    const haltRawZ = this.playerStandZ + uz * 1.75;
    const haltRes = this.collisionWorld.resolveHorizontalCollision(
      haltRawX,
      Math.max(0, this.collisionWorld.getGroundHeight(haltRawX, haltRawZ)),
      haltRawZ,
      0.36,
      1.8,
    );
    this.officerHaltX = haltRes.x;
    this.officerHaltZ = haltRes.z;

    // 確保パトカー以外の僚機（★3 の2台目）が至近にいる場合は干渉防止で一時非表示
    for (let i = 0; i < cruisers.length; i += 1) {
      const c = cruisers[i];
      if (c === this.arrestingCruiser || !c.isActive()) continue;
      const dist = Math.hypot(
        c.getX() - this.cruiserParkedX,
        c.getZ() - this.cruiserParkedZ,
      );
      if (dist < 15.0) {
        c.setCinematicVisible(false);
      }
    }

    this.ensureOfficerActor();
    if (this.officer && this.officerAlreadyDeployed) {
      const offY = Math.max(
        0,
        this.collisionWorld.getGroundHeight(
          this.officerStartX,
          this.officerStartZ,
        ),
      );
      const lookPlayerYaw = Math.atan2(
        this.playerStandX - this.officerStartX,
        this.playerStandZ - this.officerStartZ,
      );
      this.officer.updatePose(
        this.officerStartX,
        offY,
        this.officerStartZ,
        lookPlayerYaw,
        false,
        1.0,
        0,
        false,
        0.2,
      );
    } else {
      this.officer?.setVisible(false);
    }

    this.camPosCur.copy(camera.position);
    this.camLookCur.set(
      this.playerStandX,
      Math.max(
        0,
        this.collisionWorld.getGroundHeight(
          this.playerStandX,
          this.playerStandZ,
        ),
      ) + 1.15,
      this.playerStandZ,
    );

    this.cruiserCurX = this.cruiserStartX;
    this.cruiserCurZ = this.cruiserStartZ;
    this.cruiserCurY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.cruiserStartX, this.cruiserStartZ),
    );
    this.cruiserCurYaw = this.cruiserStartYaw;

    return true;
  }

  /**
   * リザルト画面表示中にタップ／クリック／Space・Enter で街復帰へ進む。
   */
  public continueFromResult(): boolean {
    if (this.stage !== 'result' || this.resultElapsedSec < RESULT_MIN_SKIP_SEC) {
      return false;
    }
    this.beginRecoveryPhase();
    return true;
  }

  /**
   * 毎フレーム更新：タイムライン・パトカー・警官・プレイヤー立ち姿・カメラ・サイレンを統合制御。
   */
  public update(deps: ArrestCinematicUpdateDeps): void {
    if (this.isDisposed || this.stage === 'inactive') return;

    const dt = Math.min(Math.max(deps.dt, 0.001), 0.05);
    this.elapsedSec += dt;

    if (this.stage === 'pullover') {
      this.updatePulloverStage(dt, deps);
      if (this.elapsedSec >= PHASE_APPROACH_END) {
        this.stage = 'escort';
      }
    } else if (this.stage === 'escort') {
      this.updateWarningStage(dt, deps);
      if (this.elapsedSec >= PHASE_WARNING_END) {
        this.stage = 'result';
        this.resultElapsedSec = 0;
        this.fadeBlack01 = 1;
        this.letterbox01 = 1;
        this.officer?.setVisible(false);
        this.policeSystem.updateSharedSirenLightForCinematic(null, false);
        deps.soundManager.updatePoliceSiren(dt, false, 999, 0, 0, 0);
      }
    } else if (this.stage === 'result') {
      this.resultElapsedSec += dt;
      this.fadeBlack01 = 1;
      this.letterbox01 = 1;
      deps.soundManager.updatePoliceSiren(dt, false, 999, 0, 0, 0);
      if (this.resultElapsedSec >= RESULT_AUTO_CONTINUE_SEC) {
        this.beginRecoveryPhase();
      }
    } else if (this.stage === 'recovering') {
      this.recoverElapsedSec += dt;
      const t = clamp01(this.recoverElapsedSec / RECOVER_FADE_IN_SEC);
      this.fadeBlack01 = 1 - smoothstep(0, 1, t);
      this.letterbox01 = 1 - smoothstep(0, 0.85, t);
      deps.soundManager.updatePoliceSiren(dt, false, 999, 0, 0, 0);
      if (this.recoverElapsedSec >= RECOVER_FADE_IN_SEC) {
        this.finishSequence();
        return;
      }
    }

    deps.focusPosOut.set(
      this.cruiserCurX,
      this.cruiserCurY,
      this.cruiserCurZ,
    );
  }

  /** ① パトカー停車・強制降車＆警官駆け寄り（0.0〜1.45秒） */
  private updatePulloverStage(dt: number, deps: ArrestCinematicUpdateDeps): void {
    const t = clamp01(this.elapsedSec / PHASE_APPROACH_END);
    this.letterbox01 = smoothstep(0, 0.40, this.elapsedSec);
    this.fadeBlack01 = 0;

    // 1. パトカーが即座かつ滑らかに完全停車
    const parkT = smoothstep(0, 0.45, this.elapsedSec);
    const prevX = this.cruiserCurX;
    const prevZ = this.cruiserCurZ;
    this.cruiserCurX = lerp(this.cruiserStartX, this.cruiserParkedX, parkT);
    this.cruiserCurZ = lerp(this.cruiserStartZ, this.cruiserParkedZ, parkT);
    this.cruiserCurYaw = lerpAngle(this.cruiserStartYaw, this.cruiserParkedYaw, parkT);
    this.cruiserCurY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.cruiserCurX, this.cruiserCurZ),
    );
    const glideSpeed = Math.hypot(
      this.cruiserCurX - prevX,
      this.cruiserCurZ - prevZ,
    ) / dt;

    this.arrestingCruiser?.setCinematicPose(
      this.cruiserCurX,
      this.cruiserCurY,
      this.cruiserCurZ,
      this.cruiserCurYaw,
      glideSpeed,
      0,
      dt,
      'normal',
      deps.nightFactor,
      false,
    );
    this.policeSystem.updateSharedSirenLightForCinematic(
      this.arrestingCruiser,
      false,
    );

    // 2. 乗車中だった場合は 0.22s で降車（背面拘束ポーズは使わず自然な直立 Idle 姿勢）
    const standGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.playerStandX, this.playerStandZ),
    );
    const faceOfficerYaw = Math.atan2(
      this.officerHaltX - this.playerStandX,
      this.officerHaltZ - this.playerStandZ,
    );

    if (!this.forcedDismountDone && this.elapsedSec >= 0.22) {
      this.forcedDismountDone = true;
      this.callbacks?.forceDismountPlayer(
        this.playerStandX,
        standGroundY,
        this.playerStandZ,
        faceOfficerYaw,
      );
      deps.soundManager.playCarDoorClose();
    }

    if (this.forcedDismountDone && deps.playerController) {
      deps.playerController.setCinematicEscortPose(
        this.scene,
        this.playerStandX,
        standGroundY,
        this.playerStandZ,
        faceOfficerYaw,
        'Idle',
        1.0,
        dt,
        0,
        0,
      );
    }

    // 3. 警官がプレイヤーの近く（1.75m 手前）まで駆け寄り、到着時に停止警告へ移行
    const startDelay = this.officerAlreadyDeployed ? 0.0 : 0.18;
    const arriveEnd = 1.32;
    if (this.elapsedSec >= startDelay && this.officer) {
      const distToHalt = Math.hypot(
        this.officerHaltX - this.officerStartX,
        this.officerHaltZ - this.officerStartZ,
      );
      const moveT = smoothstep(startDelay, arriveEnd, this.elapsedSec);
      const ox = lerp(this.officerStartX, this.officerHaltX, moveT);
      const oz = lerp(this.officerStartZ, this.officerHaltZ, moveT);
      const oy = Math.max(0, this.collisionWorld.getGroundHeight(ox, oz));
      const arrived = moveT >= 0.96 || distToHalt < 0.28;
      const isRunning = !arrived && distToHalt > 3.2;
      const isWalking = !arrived && !isRunning;
      const lookPlayerYaw = Math.atan2(
        this.playerStandX - ox,
        this.playerStandZ - oz,
      );
      const warnIntro = arrived ? smoothstep(0.92, 1.0, moveT) * 0.45 : 0;

      this.officer.updatePose(
        ox,
        oy,
        oz,
        lookPlayerYaw,
        isWalking,
        isRunning ? 1.02 : 0.95,
        dt,
        isRunning,
        warnIntro,
      );

      if (!arrived) {
        this.officerStepAccum += dt;
        const stepInterval = isRunning ? 0.34 : 0.48;
        if (this.officerStepAccum >= stepInterval) {
          this.officerStepAccum -= stepInterval;
          deps.soundManager.playFootstep(isRunning);
        }
      }
    }

    // 4. 低い現場サイレン
    deps.soundManager.updatePoliceSiren(dt, true, 9.0, 0.22, 0, 1);

    // 5. プレイヤー・警官・パトカーを自然に収めるシネマティックカメラ
    const fwdX = Math.sin(this.cruiserParkedYaw);
    const fwdZ = Math.cos(this.cruiserParkedYaw);
    const sideX = Math.cos(this.cruiserParkedYaw) * this.sideSign;
    const sideZ = -Math.sin(this.cruiserParkedYaw) * this.sideSign;

    const anchorX = lerp(this.playerStandX, this.cruiserParkedX, 0.38);
    const anchorZ = lerp(this.playerStandZ, this.cruiserParkedZ, 0.38);
    const camSideDist = lerp(5.4, 4.7, t);
    const camFwdDist = lerp(3.2, 2.35, t);
    const desiredX = anchorX + sideX * camSideDist + fwdX * camFwdDist;
    const desiredZ = anchorZ + sideZ * camSideDist + fwdZ * camFwdDist;
    const desiredGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(desiredX, desiredZ),
    );
    this.camPosDesired.set(desiredX, desiredGroundY + 1.32, desiredZ);

    const lookX = lerp(this.playerStandX, this.officerHaltX, 0.38);
    const lookZ = lerp(this.playerStandZ, this.officerHaltZ, 0.38);
    this.camLookDesired.set(lookX, standGroundY + 1.15, lookZ);

    this.applyCinematicCamera(dt, deps.camera, 5.0);
  }

  /** ② 警官の停止・警告モーション＆短い確保演出（1.45〜3.30秒） */
  private updateWarningStage(dt: number, deps: ArrestCinematicUpdateDeps): void {
    const stageTime = this.elapsedSec - PHASE_APPROACH_END; // 0.0 .. 1.85s
    const totalStageDur = Math.max(0.1, PHASE_WARNING_END - PHASE_APPROACH_END);
    const stageT = clamp01(stageTime / totalStageDur);

    this.letterbox01 = 1;
    this.fadeBlack01 = smoothstep(
      FADE_OUT_START,
      PHASE_WARNING_END,
      this.elapsedSec,
    );

    const intenseLights = stageTime >= 0.45;
    this.arrestingCruiser?.setCinematicPose(
      this.cruiserParkedX,
      this.cruiserCurY,
      this.cruiserParkedZ,
      this.cruiserParkedYaw,
      0,
      0,
      dt,
      intenseLights ? 'intense' : 'normal',
      deps.nightFactor,
      false,
    );
    this.policeSystem.updateSharedSirenLightForCinematic(
      this.arrestingCruiser,
      intenseLights,
    );

    const fadeAudioMul = 1 - this.fadeBlack01 * 0.78;
    deps.soundManager.updatePoliceSiren(
      dt,
      fadeAudioMul > 0.05,
      8.5 + (1 - fadeAudioMul) * 35,
      intenseLights ? 0.55 : 0.25,
      0,
      1,
    );

    // プレイヤーは不自然な後ろ手拘束をせず、警官を向いて自然に直立待機
    const standGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.playerStandX, this.playerStandZ),
    );
    const faceOfficerYaw = Math.atan2(
      this.officerHaltX - this.playerStandX,
      this.officerHaltZ - this.playerStandZ,
    );
    deps.playerController?.setCinematicEscortPose(
      this.scene,
      this.playerStandX,
      standGroundY,
      this.playerStandZ,
      faceOfficerYaw,
      'Idle',
      1.0,
      dt,
      0,
      0,
    );

    // 警官がプレイヤー正面手前で停止し、制止・警告モーション（片手挙上）を取る
    if (this.officer) {
      const oy = Math.max(
        0,
        this.collisionWorld.getGroundHeight(
          this.officerHaltX,
          this.officerHaltZ,
        ),
      );
      const lookPlayerYaw = Math.atan2(
        this.playerStandX - this.officerHaltX,
        this.playerStandZ - this.officerHaltZ,
      );
      const warningBlend = 0.45 + 0.55 * smoothstep(0, 0.28, stageTime);
      this.officer.updatePose(
        this.officerHaltX,
        oy,
        this.officerHaltZ,
        lookPlayerYaw,
        false,
        1.0,
        dt,
        false,
        warningBlend,
      );
    }

    // 警告シーンをゆるやかに回り込みながら収めるカメラ
    const fwdX = Math.sin(this.cruiserParkedYaw);
    const fwdZ = Math.cos(this.cruiserParkedYaw);
    const sideX = Math.cos(this.cruiserParkedYaw) * this.sideSign;
    const sideZ = -Math.sin(this.cruiserParkedYaw) * this.sideSign;

    const anchorX = lerp(this.playerStandX, this.cruiserParkedX, 0.34);
    const anchorZ = lerp(this.playerStandZ, this.cruiserParkedZ, 0.34);
    const camSideDist = lerp(4.7, 4.2, stageT);
    const camFwdDist = lerp(2.35, 1.05, smoothstep(0, 1, stageT));
    const desiredX = anchorX + sideX * camSideDist + fwdX * camFwdDist;
    const desiredZ = anchorZ + sideZ * camSideDist + fwdZ * camFwdDist;
    const desiredGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(desiredX, desiredZ),
    );
    this.camPosDesired.set(desiredX, desiredGroundY + 1.36, desiredZ);

    const lookX = lerp(this.playerStandX, this.officerHaltX, 0.42);
    const lookZ = lerp(this.playerStandZ, this.officerHaltZ, 0.42);
    this.camLookDesired.set(lookX, standGroundY + 1.18, lookZ);

    this.applyCinematicCamera(dt, deps.camera, 4.2);
  }

  /** ④ リザルト終了 → 暗転中に安全歩道へ復帰＆フェードイン開始 */
  private beginRecoveryPhase(): void {
    if (this.stage === 'recovering') return;
    this.stage = 'recovering';
    this.recoverElapsedSec = 0;

    if (!this.releaseExecuted) {
      this.releaseExecuted = true;
      this.officer?.setVisible(false);
      // 僚機パトカー含む全パトカーは completeArrestResolution() で撤収される
      const safePose = this.findSafeReleaseSidewalkPose();
      this.callbacks?.executeSafeRelease(
        safePose.x,
        safePose.y,
        safePose.z,
        safePose.yaw,
      );
    }
  }

  private finishSequence(): void {
    this.stage = 'inactive';
    this.letterbox01 = 0;
    this.fadeBlack01 = 0;
    this.elapsedSec = 0;
    this.resultElapsedSec = 0;
    this.recoverElapsedSec = 0;
    this.arrestingCruiser = null;
    this.officer?.setVisible(false);
    const cb = this.callbacks;
    this.callbacks = null;
    cb?.onSequenceFullyFinished();
  }

  /**
   * 初期スポーン付近の安全な歩道（車道外・障害物なし）を検証して返却する。
   */
  private findSafeReleaseSidewalkPose(): {
    x: number;
    y: number;
    z: number;
    yaw: number;
  } {
    for (let i = 0; i < SAFE_RELEASE_SIDEWALK_CANDIDATES.length; i += 1) {
      const cand = SAFE_RELEASE_SIDEWALK_CANDIDATES[i];
      if (this.collisionWorld.isPointClear(cand.x, cand.z, 0.72)) {
        return {
          x: cand.x,
          y: Math.max(0, this.collisionWorld.getGroundHeight(cand.x, cand.z)),
          z: cand.z,
          yaw: cand.yaw,
        };
      }
    }
    // 全候補が万一塞がれていた場合のフォールバック（初期スポーン南西歩道＋衝突押し出し）
    const fb = SAFE_RELEASE_SIDEWALK_CANDIDATES[0];
    const resolved = this.collisionWorld.resolveHorizontalCollision(
      fb.x,
      0.12,
      fb.z,
      0.55,
      1.7,
    );
    return {
      x: resolved.x,
      y: Math.max(
        0,
        this.collisionWorld.getGroundHeight(resolved.x, resolved.z),
      ),
      z: resolved.z,
      yaw: fb.yaw,
    };
  }

  /**
   * 建物遮蔽レイキャスト付きシネマティックカメラ適用（壁裏めり込み完全防止）。
   */
  private applyCinematicCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    smoothRate: number,
  ): void {
    const alpha = 1 - Math.exp(-smoothRate * dt);
    this.camLookCur.lerp(this.camLookDesired, alpha);

    // 注視点 -> 理想カメラ位置の間に建物等がある場合は手前へ引き寄せる
    this.camRayDir.subVectors(this.camPosDesired, this.camLookCur);
    const idealDist = this.camRayDir.length();
    if (idealDist > 0.1) {
      this.camRayDir.divideScalar(idealDist);
      const hitDist = this.collisionWorld.raycastCameraOcclusion(
        this.camLookCur.x,
        this.camLookCur.y,
        this.camLookCur.z,
        this.camRayDir.x,
        this.camRayDir.y,
        this.camRayDir.z,
        idealDist,
        this.arrestingCruiser?.id,
        0.55,
      );
      if (hitDist !== null) {
        const safeDist = Math.max(1.8, hitDist - 0.45);
        this.camPosDesired
          .copy(this.camLookCur)
          .addScaledVector(this.camRayDir, safeDist);
      }
    }

    const groundAtCam = Math.max(
      0,
      this.collisionWorld.getGroundHeight(
        this.camPosDesired.x,
        this.camPosDesired.z,
      ),
    );
    if (this.camPosDesired.y < groundAtCam + 0.55) {
      this.camPosDesired.y = groundAtCam + 0.55;
    }

    this.camPosCur.lerp(this.camPosDesired, alpha);
    camera.position.copy(this.camPosCur);
    camera.lookAt(this.camLookCur);
  }

  private chooseBestEscortSide(
    cx: number,
    cz: number,
    yaw: number,
    playerX: number,
    playerZ: number,
    ignoreId?: string,
  ): number {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const leftX = Math.cos(yaw);
    const leftZ = -Math.sin(yaw);

    // プレイヤーが元々いる側をわずかに優先しつつ、建物・障害物とのクリアランスを最優先
    const playerLat = (playerX - cx) * leftX + (playerZ - cz) * leftZ;

    const scoreSide = (sign: number): number => {
      let score = sign * playerLat >= 0 ? 1.2 : 0;
      const sx = leftX * sign;
      const sz = leftZ * sign;
      // 後部ドア脇・プレイヤー立ち位置・カメラ位置の3点をチェック
      if (
        this.collisionWorld.isPointClear(
          cx + sx * 1.4 + fwdX * -0.5,
          cz + sz * 1.4 + fwdZ * -0.5,
          0.55,
          ignoreId,
        )
      ) {
        score += 4.0;
      }
      if (
        this.collisionWorld.isPointClear(
          cx + sx * 2.85 + fwdX * 0.15,
          cz + sz * 2.85 + fwdZ * 0.15,
          0.65,
          ignoreId,
        )
      ) {
        score += 4.0;
      }
      if (
        this.collisionWorld.isPointClear(
          cx + sx * 4.5 + fwdX * 1.2,
          cz + sz * 4.5 + fwdZ * 1.2,
          0.6,
          ignoreId,
        )
      ) {
        score += 2.0;
      }
      return score;
    };

    return scoreSide(1) >= scoreSide(-1) ? 1 : -1;
  }

  private computeClearForwardDistance(
    cx: number,
    cz: number,
    yaw: number,
    maxDist: number,
    ignoreId?: string,
  ): number {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const y = Math.max(0, this.collisionWorld.getGroundHeight(cx, cz)) + 0.9;
    const hit = this.collisionWorld.raycastCameraOcclusion(
      cx + dx * 2.4,
      y,
      cz + dz * 2.4,
      dx,
      0,
      dz,
      maxDist,
      ignoreId,
      0.7,
    );
    return hit === null ? maxDist : hit;
  }

  private ensureOfficerActor(): void {
    const template = this.getOfficerTemplate();
    if (!template) return;
    if (this.officer) {
      this.officer.syncClipsFromTemplate(template);
      return;
    }
    this.officer = new PoliceOfficerActor(template, 'CinematicSwatOfficer');
    this.scene.add(this.officer.root);
  }

  public dispose(): void {
    this.isDisposed = true;
    this.stage = 'inactive';
    this.callbacks = null;
    this.arrestingCruiser = null;
    if (this.officer) {
      this.officer.dispose();
      this.officer = null;
    }
  }
}
