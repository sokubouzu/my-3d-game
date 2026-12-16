import * as THREE from 'three';
import type { WalletSystem } from '../gameplay/wallet';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { MinimapVehiclePoint } from '../ui/Minimap';
import {
  computeObbObbSeparation,
  type CollisionWorld,
  type ObbBox2D,
  type ObbSeparationResult,
} from '../world/collisionWorld';
import { PoliceOfficerActor } from './arrestCinematic';
import { PoliceCruiser } from './policeCruiser';
import { PoliceRoadGraph } from './policeRoadGraph';
import {
  POLICE_ARREST_DURATION_SEC,
  POLICE_SEARCH_DURATION_SEC,
  WANTED_FINE_BY_LEVEL,
  WANTED_LEVEL_LABELS,
  type PoliceArrestContext,
  type PoliceArrestSequenceHandler,
  type PoliceAudioSnapshot,
  type PoliceLifecycleEvent,
  type PoliceOffenseKind,
  type PolicePursuitPhase,
  type PolicePursuitUpdateInput,
  type PoliceStatusSnapshot,
  type WantedLevel,
} from './policeTypes';

const MAX_POLICE_CRUISERS = 2;
const ESCALATION_COOLDOWN_FIRST_SEC = 4.5;
const ESCALATION_COOLDOWN_NEXT_SEC = 5.5;
const LOS_LOST_GRACE_SEC = 1.6;
const POST_ARREST_GRACE_SEC = 3.2;

const FOOT_ARREST_RADIUS = 6.2;
const VEHICLE_ARREST_RADIUS = 8.4;
const FOOT_ARREST_MAX_SPEED = 2.4;
const VEHICLE_ARREST_MAX_SPEED = 3.6;
const CRUISER_ARREST_MAX_SPEED = 9.8;

// PHASE 4-C: SWAT 警察隊員スポーン厳格化＆ヒステリシス状態遷移定数
const OFFICER_STOPPED_SPEED_MAX = 0.25;
const OFFICER_STOP_CONFIRM_SEC = 0.5;
const OFFICER_ENGAGE_DIST_FOOT = 9.0;
const OFFICER_ENGAGE_DIST_VEHICLE = 10.5;
const OFFICER_RETURN_DIST_CRUISER = 19.0;
const OFFICER_RETURN_DIST_OFFICER = 16.0;
const OFFICER_REENGAGE_DIST = 11.5;
const OFFICER_HARD_DESPAWN_DIST = 30.0;
const OFFICER_REDEPLOY_COOLDOWN_SEC = 1.2;
const OFFICER_RETURN_TIMEOUT_SEC = 5.0;
const OFFICER_STANDOFF_FOOT = 1.75;
const OFFICER_STANDOFF_VEHICLE = 2.6;
const OFFICER_FOOT_ARREST_RADIUS = 3.2;
const OFFICER_VEHICLE_ARREST_RADIUS = 4.6;

export interface DeployedOfficerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  exitSide: 1 | -1;
}

type PursuitOfficerState = 'in_car' | 'chasing_foot' | 'returning';

interface PursuitOfficerSlot {
  actor: PoliceOfficerActor | null;
  state: PursuitOfficerState;
  stoppedEngageTimer: number;
  redeployCooldown: number;
  returningElapsed: number;
  exitSide: 1 | -1;
  x: number;
  y: number;
  z: number;
  yaw: number;
  warningBlend: number;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const RED_SIREN_COLOR = new THREE.Color(0xff2038);
const BLUE_SIREN_COLOR = new THREE.Color(0x287cff);

/**
 * PHASE 5-C1: 警察手配レベル（★0〜★3）・既存 GLB パトカー追跡AI・逃走捜索タイマー・
 * 確保判定＆罰金精算・PHASE 5-C2 連行シネマティック演出フックを統括するシステム。
 * - cityBuilder がロード済みの thunderbolt_96_interceptor_-_low_poly_model.glb テンプレートを
 *   clone(true) で共有し、VRAM 増分を最小化（最大 2 台プール、castShadow = false）。
 * - 回転灯の路面照り返しはシーン常設の軽量 PointLight 1 灯のみを最寄りパトカーへ再利用。
 */
export class PoliceSystem {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly wallet: WalletSystem;
  private readonly roadGraph = new PoliceRoadGraph();
  private readonly cruisers: PoliceCruiser[] = [];

  // シーン常設の再利用 PointLight（castShadow = false、未使用時は intensity = 0 でシェーダ再コンパイル回避）
  private readonly sharedSirenLight: THREE.PointLight;

  private wantedLevel: WantedLevel = 0;
  private phase: PolicePursuitPhase = 'clear';
  private searchRemainingSec = 0;
  private arrestProgressSec = 0;
  private losLostGraceTimer = 0;
  private escalationCooldown = 0;
  private postArrestGraceTimer = 0;

  private lastKnownX = 0;
  private lastKnownZ = 0;
  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private lastPlayerYaw = 0;
  private currentNightFactor = 0;
  private currentHeadlightFactor = 0;

  private nearestCruiserDist = Infinity;
  private prevNearestCruiserDist = Infinity;
  private closingSpeedMs = 0;

  private templateReady = false;
  private isDisposed = false;
  private lastArrestContext: PoliceArrestContext | null = null;
  private arrestSequenceHandler: PoliceArrestSequenceHandler | null = null;
  private officerTemplateProvider: (() => LoadedPedestrianTemplate | null) | null =
    null;
  private readonly pursuitOfficerSlots: PursuitOfficerSlot[] = [];
  private pendingArrestOfficerPose: (DeployedOfficerPose & {
    cruiserId: string;
  }) | null = null;
  private readonly lifecycleListeners: Array<(ev: PoliceLifecycleEvent) => void> =
    [];

  // ゼロアロケーション用スクラッチ
  private readonly scratchObbA: ObbBox2D = {
    cx: 0,
    cz: 0,
    halfW: 1.0,
    halfD: 2.35,
    cos: 1,
    sin: 0,
  };
  private readonly scratchObbB: ObbBox2D = {
    cx: 0,
    cz: 0,
    halfW: 1.0,
    halfD: 2.35,
    cos: 1,
    sin: 0,
  };
  private readonly scratchSep: ObbSeparationResult = {
    overlapped: false,
    pushX: 0,
    pushZ: 0,
    penetration: 0,
  };
  private readonly cruiserAvoidScratch: Array<{ x: number; z: number }> = [];

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    wallet: WalletSystem,
    sharedCruiserTemplatePromise: Promise<THREE.Group>,
    onReady?: () => void,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.wallet = wallet;

    for (let i = 0; i < MAX_POLICE_CRUISERS; i += 1) {
      this.pursuitOfficerSlots.push({
        actor: null,
        state: 'in_car',
        stoppedEngageTimer: 0,
        redeployCooldown: 0,
        returningElapsed: 0,
        exitSide: 1,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        warningBlend: 0,
      });
    }

    this.sharedSirenLight = new THREE.PointLight(0xff2038, 0, 18, 1.8);
    this.sharedSirenLight.castShadow = false;
    this.sharedSirenLight.position.set(0, -20, 0);
    this.scene.add(this.sharedSirenLight);

    sharedCruiserTemplatePromise
      .then((template) => {
        if (this.isDisposed) return;
        for (let i = 0; i < MAX_POLICE_CRUISERS; i += 1) {
          const cloned = template.clone(true);
          const cruiser = new PoliceCruiser(
            `police_patrol_${i}`,
            cloned,
            this.collisionWorld,
            i * Math.PI * 0.5,
          );
          cruiser.setHeadlightIntensity(this.currentHeadlightFactor);
          this.cruisers.push(cruiser);
          this.scene.add(cruiser.root);
        }
        this.templateReady = true;
        // ロード完了前に既に手配が発生していた場合は即座に必要台数を出動
        if (this.wantedLevel > 0 && this.phase !== 'arrested') {
          this.ensureRequiredCruisers(
            this.lastPlayerX,
            this.lastPlayerZ,
            this.lastPlayerYaw,
          );
        }
        onReady?.();
      })
      .catch((err: unknown) => {
        if (this.isDisposed) return;
        console.warn('[PoliceSystem] Failed to share patrol car GLB:', err);
      });
  }

  /**
   * PHASE 5-NPC1: 共有 `Swat.glb` テンプレート供給元を接続し、追跡停止・確保接近時の
   * リアル 3D SWAT 警察隊員（最大2名プール / castShadow = false）を有効化する。
   */
  public setOfficerTemplateProvider(
    provider: (() => LoadedPedestrianTemplate | null) | null,
  ): void {
    this.officerTemplateProvider = provider;
  }

  /**
   * PHASE 5-C2 接続口: 確保成立時の連行シネマティック演出ハンドラを登録する。
   */
  public setArrestSequenceHandler(
    handler: PoliceArrestSequenceHandler | null,
  ): void {
    this.arrestSequenceHandler = handler;
  }

  /**
   * 状態遷移・手配上昇・逃走成功・確保成立イベントを購読する（アンサブスクライブ関数を返す）。
   */
  public onLifecycleEvent(
    listener: (ev: PoliceLifecycleEvent) => void,
  ): () => void {
    this.lifecycleListeners.push(listener);
    return () => {
      const idx = this.lifecycleListeners.indexOf(listener);
      if (idx >= 0) this.lifecycleListeners.splice(idx, 1);
    };
  }

  /**
   * PHASE 5-C2 接続口: 連行シネマティック演出完了後に呼び出し、
   * 手配レベルを ★0 へリセットしてパトカーを撤収する。
   */
  public completeArrestResolution(): void {
    const prevPhase = this.phase;
    this.pendingArrestOfficerPose = null;
    this.withdrawAllCruisers();
    this.wantedLevel = 0;
    this.phase = 'clear';
    this.searchRemainingSec = 0;
    this.arrestProgressSec = 0;
    this.losLostGraceTimer = 0;
    this.escalationCooldown = 0;
    this.postArrestGraceTimer = POST_ARREST_GRACE_SEC;
    if (prevPhase !== 'clear') {
      this.emitEvent({
        type: 'phase_changed',
        from: prevPhase,
        to: 'clear',
        wantedLevel: 0,
      });
    }
  }

  /**
   * PHASE 4-C: 追跡停止中に展開していた SWAT 隊員の座標を引き継ぎ、確保演出開始時のワープを防止する。
   */
  public consumeArrestOfficerPose(
    cruiserId: string,
  ): DeployedOfficerPose | null {
    const pose = this.pendingArrestOfficerPose;
    this.pendingArrestOfficerPose = null;
    if (!pose || pose.cruiserId !== cruiserId) {
      return null;
    }
    return {
      x: pose.x,
      y: pose.y,
      z: pose.z,
      yaw: pose.yaw,
      exitSide: pose.exitSide,
    };
  }

  public getWantedLevel(): WantedLevel {
    return this.wantedLevel;
  }

  public getPhase(): PolicePursuitPhase {
    return this.phase;
  }

  public getActiveCruiserCount(): number {
    let n = 0;
    for (let i = 0; i < this.cruisers.length; i += 1) {
      if (this.cruisers[i].isActive()) n += 1;
    }
    return n;
  }

  /** PHASE 5-C2: 確保パトカーを ID 指定で取得する */
  public getCruiserById(id: string): PoliceCruiser | null {
    for (let i = 0; i < this.cruisers.length; i += 1) {
      if (this.cruisers[i].id === id) return this.cruisers[i];
    }
    return null;
  }

  /** PHASE 5-C2: 全プール済みパトカー配列を参照する */
  public getAllCruisers(): readonly PoliceCruiser[] {
    return this.cruisers;
  }

  /**
   * PHASE 5-C2: シネマティック演出中にシーン常設の軽量 PointLight 1灯（castShadow=false）を
   * 確保パトカーへ再利用し、路面と周囲を赤青に照らし続ける。
   */
  public updateSharedSirenLightForCinematic(
    cruiser: PoliceCruiser | null,
    intenseBoost = false,
  ): void {
    this.updateSharedSirenLight(cruiser);
    if (intenseBoost && cruiser && cruiser.isActive()) {
      this.sharedSirenLight.intensity *= 1.38;
    }
  }

  public setLightingFactors(nightFactor: number, headlightFactor: number): void {
    this.currentNightFactor = Math.max(0, Math.min(1, nightFactor));
    const clampedHead = Math.max(0, Math.min(1, headlightFactor));
    if (Math.abs(clampedHead - this.currentHeadlightFactor) >= 0.005) {
      this.currentHeadlightFactor = clampedHead;
      for (let i = 0; i < this.cruisers.length; i += 1) {
        this.cruisers[i].setHeadlightIntensity(clampedHead);
      }
    }
  }

  /**
   * 違反・事故（歩行者接触・一般車両への激しい衝突・パトカー衝突）を報告する。
   * 短時間の連続ヒットで一気に ★3 へ上がらないようクールダウンを適用する。
   */
  public reportOffense(
    offense: PoliceOffenseKind,
    playerX: number,
    playerZ: number,
    playerYaw: number,
  ): boolean {
    if (this.isDisposed) return false;
    if (this.phase === 'arrested' || this.postArrestGraceTimer > 0) {
      return false;
    }

    this.lastPlayerX = playerX;
    this.lastPlayerZ = playerZ;
    this.lastPlayerYaw = playerYaw;
    this.lastKnownX = playerX;
    this.lastKnownZ = playerZ;

    // 捜索中に新たな違反を起こした場合は即座に追跡状態へ復帰
    if (this.wantedLevel > 0 && this.phase === 'searching') {
      this.searchRemainingSec = POLICE_SEARCH_DURATION_SEC;
      this.losLostGraceTimer = 0;
      this.transitionPhase('chasing');
    }

    if (this.wantedLevel === 0) {
      this.wantedLevel = 1;
      this.escalationCooldown = ESCALATION_COOLDOWN_FIRST_SEC;
      this.searchRemainingSec = POLICE_SEARCH_DURATION_SEC;
      this.arrestProgressSec = 0;
      this.losLostGraceTimer = 0;
      this.transitionPhase('chasing');
      const spawned = this.ensureRequiredCruisers(playerX, playerZ, playerYaw);
      this.emitEvent({
        type: 'wanted_up',
        level: this.wantedLevel,
        offense,
        reinforcementsSpawned: spawned > 0,
      });
      return true;
    }

    if (
      (offense !== 'konbini_shoplifting' && this.escalationCooldown > 0) ||
      this.wantedLevel >= 3
    ) {
      return false;
    }

    this.wantedLevel = (this.wantedLevel + 1) as WantedLevel;
    this.escalationCooldown = ESCALATION_COOLDOWN_NEXT_SEC;
    this.searchRemainingSec = POLICE_SEARCH_DURATION_SEC;
    const spawned = this.ensureRequiredCruisers(playerX, playerZ, playerYaw);
    this.emitEvent({
      type: 'wanted_up',
      level: this.wantedLevel,
      offense,
      reinforcementsSpawned: spawned > 0,
    });
    return true;
  }

  /**
   * 毎フレーム更新: パトカー追跡AI・視線/逃走カウント・確保判定・共有サイレンライト更新。
   */
  public update(input: PolicePursuitUpdateInput): void {
    if (this.isDisposed || input.dt <= 0) return;

    const dt = Math.min(input.dt, 0.05);
    this.lastPlayerX = input.playerX;
    this.lastPlayerZ = input.playerZ;
    this.lastPlayerYaw = input.playerYaw;

    if (this.escalationCooldown > 0) {
      this.escalationCooldown = Math.max(0, this.escalationCooldown - dt);
    }
    if (this.postArrestGraceTimer > 0) {
      this.postArrestGraceTimer = Math.max(0, this.postArrestGraceTimer - dt);
    }

    if (this.wantedLevel === 0 && this.phase === 'clear') {
      this.sharedSirenLight.intensity = 0;
      this.nearestCruiserDist = Infinity;
      this.prevNearestCruiserDist = Infinity;
      this.closingSpeedMs = 0;
      return;
    }

    // PHASE 5-C2 シネマティック待機中: パトカーは停止のまま回転灯＆共有ライトのみ継続
    if (this.phase === 'arrested') {
      let nearest: PoliceCruiser | null = null;
      let minDist = Infinity;
      for (let i = 0; i < this.cruisers.length; i += 1) {
        const c = this.cruisers[i];
        if (!c.isActive()) continue;
        c.update({
          dt,
          targetX: input.playerX,
          targetZ: input.playerZ,
          targetYaw: input.playerYaw,
          targetSpeedMs: 0,
          targetIsDriving: input.isDriving,
          targetVehicleId: input.activeVehicleId,
          wantedLevel: this.wantedLevel,
          mode: 'hold',
          flankSide: 0,
          hasLineOfSight: true,
          nightFactor: this.currentNightFactor,
          roadGraph: this.roadGraph,
          otherObstacles: input.otherObstacles,
        });
        const d = Math.hypot(c.getX() - input.playerX, c.getZ() - input.playerZ);
        if (d < minDist) {
          minDist = d;
          nearest = c;
        }
      }
      this.nearestCruiserDist = minDist;
      this.closingSpeedMs = 0;
      this.updateSharedSirenLight(nearest);
      return;
    }

    // 必要台数（★1〜2 は 1 台、★3 は 2 台）を確実にアクティブ化
    if (this.templateReady) {
      this.ensureRequiredCruisers(
        input.playerX,
        input.playerZ,
        input.playerYaw,
      );
    }

    // 共有 GLB ロード完了直前でまだ出動車両が 0 台の間は捜索遷移を進めず待機
    if (this.getActiveCruiserCount() === 0) {
      this.sharedSirenLight.intensity = 0;
      this.nearestCruiserDist = Infinity;
      this.closingSpeedMs = 0;
      return;
    }

    // 1. 全アクティブパトカーの視線（LOS）および距離を評価
    let anySeesPlayer = false;
    let nearestCruiser: PoliceCruiser | null = null;
    let nearestDist = Infinity;
    let arrestingCruiser: PoliceCruiser | null = null;

    const arrestRadius = input.isDriving
      ? VEHICLE_ARREST_RADIUS
      : FOOT_ARREST_RADIUS;
    const officerArrestRadius = input.isDriving
      ? OFFICER_VEHICLE_ARREST_RADIUS
      : OFFICER_FOOT_ARREST_RADIUS;
    const playerMaxSlowSpeed = input.isDriving
      ? VEHICLE_ARREST_MAX_SPEED
      : FOOT_ARREST_MAX_SPEED;
    const playerIsSlow = Math.abs(input.playerSpeedMs) <= playerMaxSlowSpeed;

    for (let i = 0; i < this.cruisers.length; i += 1) {
      const c = this.cruisers[i];
      if (!c.isActive()) continue;

      const dx = input.playerX - c.getX();
      const dz = input.playerZ - c.getZ();
      const dist = Math.hypot(dx, dz);

      if (dist < nearestDist) {
        nearestDist = dist;
        nearestCruiser = c;
      }

      const sightRange = this.phase === 'searching' ? 58.0 : 68.0;
      const closeSightRange = this.phase === 'searching' ? 18.0 : 22.0;
      let sees = false;
      if (dist <= closeSightRange) {
        sees = true;
      } else if (dist <= sightRange) {
        sees = this.hasClearLineOfSight(
          c.getX(),
          c.getY() + 1.45,
          c.getZ(),
          input.playerX,
          input.playerZ,
          dist,
          c.id,
          input.isDriving,
        );
      }

      const slot = this.pursuitOfficerSlots[i];
      let officerNearPlayer = false;
      let officerCanArrest = false;
      if (slot && slot.state === 'chasing_foot') {
        const officerDist = Math.hypot(
          input.playerX - slot.x,
          input.playerZ - slot.z,
        );
        if (officerDist <= 16.0) {
          officerNearPlayer = true;
        }
        if (officerDist <= officerArrestRadius) {
          officerCanArrest = true;
        }
      }

      if (sees || officerNearPlayer) {
        anySeesPlayer = true;
      }

      const cruiserCanArrest =
        dist <= arrestRadius &&
        Math.abs(c.getSpeed()) <= CRUISER_ARREST_MAX_SPEED &&
        (sees || dist <= arrestRadius);
      if (playerIsSlow && (cruiserCanArrest || officerCanArrest)) {
        if (!arrestingCruiser) {
          arrestingCruiser = c;
        }
      }
    }

    // ドップラー用接近速度算出
    if (
      Number.isFinite(this.prevNearestCruiserDist) &&
      Number.isFinite(nearestDist)
    ) {
      const rawClosing = (this.prevNearestCruiserDist - nearestDist) / dt;
      this.closingSpeedMs += (rawClosing - this.closingSpeedMs) * Math.min(1, dt * 6);
    } else {
      this.closingSpeedMs = 0;
    }
    this.prevNearestCruiserDist = nearestDist;
    this.nearestCruiserDist = nearestDist;

    // 2. 追跡 / 捜索 / 確保 状態遷移評価
    if (anySeesPlayer) {
      this.lastKnownX = input.playerX;
      this.lastKnownZ = input.playerZ;
      this.losLostGraceTimer = 0;
      this.searchRemainingSec = POLICE_SEARCH_DURATION_SEC;

      if (this.phase === 'searching') {
        this.transitionPhase('chasing');
      }
    }

    if (arrestingCruiser) {
      if (this.phase !== 'arresting') {
        this.transitionPhase('arresting');
      }
      this.arrestProgressSec += dt;
      if (this.arrestProgressSec >= POLICE_ARREST_DURATION_SEC) {
        this.handleArrestTriggered(arrestingCruiser, input);
        return;
      }
    } else {
      if (this.arrestProgressSec > 0) {
        this.arrestProgressSec = Math.max(0, this.arrestProgressSec - dt * 1.8);
      }
      if (this.phase === 'arresting' && this.arrestProgressSec <= 0.01) {
        this.transitionPhase(anySeesPlayer ? 'chasing' : 'searching');
      }
    }

    // 視線切れによる「追跡中 -> 捜索中」および「18秒逃げ切り -> 手配解除」
    if (!anySeesPlayer && this.phase !== 'arresting') {
      if (this.phase === 'chasing') {
        if (nearestDist >= 24.0) {
          this.losLostGraceTimer += dt;
          if (this.losLostGraceTimer >= LOS_LOST_GRACE_SEC) {
            this.searchRemainingSec = POLICE_SEARCH_DURATION_SEC;
            this.transitionPhase('searching');
          }
        }
      } else if (this.phase === 'searching') {
        this.searchRemainingSec = Math.max(0, this.searchRemainingSec - dt);
        if (this.searchRemainingSec <= 0) {
          this.handleEscapeSucceeded();
          return;
        }
      }
    }

    // 3. ★3 追跡中に2台目だけ極端に引き離された場合のみ遠方道路から自然に合流再配置（警官降車中・捜索中はワープしない）
    if (this.phase === 'chasing' && anySeesPlayer && this.wantedLevel >= 3) {
      for (let i = 0; i < this.cruisers.length; i += 1) {
        const c = this.cruisers[i];
        const slot = this.pursuitOfficerSlots[i];
        if (!c.isActive() || (slot && slot.state !== 'in_car')) continue;
        const dist = Math.hypot(
          c.getX() - input.playerX,
          c.getZ() - input.playerZ,
        );
        if (dist > 155.0) {
          this.redeployCruiserOnRoad(
            c,
            input.playerX,
            input.playerZ,
            input.playerYaw,
            68,
          );
        }
      }
    }

    // 4. 各パトカーの追跡 / 捜索 AI 更新（警官が降車中はそのパトカーを停車維持）
    const cruiserMode = this.phase === 'searching' ? 'search' : 'chase';
    const goalX = cruiserMode === 'search' ? this.lastKnownX : input.playerX;
    const goalZ = cruiserMode === 'search' ? this.lastKnownZ : input.playerZ;

    for (let i = 0; i < this.cruisers.length; i += 1) {
      const c = this.cruisers[i];
      if (!c.isActive()) continue;
      const slot = this.pursuitOfficerSlots[i];
      const holdForOfficer = Boolean(slot && slot.state !== 'in_car');
      const dist = Math.hypot(goalX - c.getX(), goalZ - c.getZ());
      const cLos =
        cruiserMode === 'chase' &&
        (dist <= 5.0 ||
          (dist <= 68.0 &&
            this.hasClearLineOfSight(
              c.getX(),
              c.getY() + 1.45,
              c.getZ(),
              goalX,
              goalZ,
              dist,
              c.id,
              input.isDriving,
            )));

      c.update({
        dt,
        targetX: goalX,
        targetZ: goalZ,
        targetYaw: input.playerYaw,
        targetSpeedMs: input.playerSpeedMs,
        targetIsDriving: input.isDriving,
        targetVehicleId: input.activeVehicleId,
        wantedLevel: this.wantedLevel,
        mode: holdForOfficer ? 'hold' : cruiserMode,
        flankSide: i === 0 ? 0 : i % 2 === 1 ? 1 : -1,
        hasLineOfSight: cLos,
        nightFactor: this.currentNightFactor,
        roadGraph: this.roadGraph,
        otherObstacles: input.otherObstacles,
      });
    }

    // 5. パトカー同士の OBB 重なり防止（★3 の2台が重ならないよう分離）
    if (
      this.cruisers.length >= 2 &&
      this.cruisers[0].isActive() &&
      this.cruisers[1].isActive()
    ) {
      this.cruisers[0].fillObb(this.scratchObbA);
      this.cruisers[1].fillObb(this.scratchObbB);
      if (
        computeObbObbSeparation(
          this.scratchObbA,
          this.scratchObbB,
          this.scratchSep,
          0.12,
        )
      ) {
        this.cruisers[0].applySeparationPush(
          this.scratchSep.pushX * 0.52,
          this.scratchSep.pushZ * 0.52,
        );
        this.cruisers[1].applySeparationPush(
          -this.scratchSep.pushX * 0.52,
          -this.scratchSep.pushZ * 0.52,
        );
      }
    }

    // 6. シーン常設の軽量サイレン照り返し PointLight（1灯のみ）を最寄りパトカーへ配置
    this.updateSharedSirenLight(nearestCruiser);

    // 7. PHASE 4-C: パトカー完全停止 0.5 秒継続 + ヒステリシスによる SWAT 警察隊員状態遷移
    this.updatePursuitSwatOfficers(dt, input);
  }

  private resetOfficerSlot(slot: PursuitOfficerSlot): void {
    slot.state = 'in_car';
    slot.stoppedEngageTimer = 0;
    slot.redeployCooldown = 0;
    slot.returningElapsed = 0;
    slot.warningBlend = 0;
    slot.actor?.setVisible(false);
  }

  private updatePursuitSwatOfficers(
    dt: number,
    input: PolicePursuitUpdateInput,
  ): void {
    const template = this.officerTemplateProvider?.() ?? null;

    for (let i = 0; i < this.pursuitOfficerSlots.length; i += 1) {
      const slot = this.pursuitOfficerSlots[i];
      const cruiser = this.cruisers[i];
      if (!cruiser || !cruiser.isActive() || this.wantedLevel === 0) {
        this.resetOfficerSlot(slot);
        continue;
      }

      if (template && slot.actor) {
        slot.actor.syncClipsFromTemplate(template);
      }

      const cx = cruiser.getX();
      const cz = cruiser.getZ();
      const cYaw = cruiser.getYaw();
      const fwdX = Math.sin(cYaw);
      const fwdZ = Math.cos(cYaw);
      const leftX = Math.cos(cYaw);
      const leftZ = -Math.sin(cYaw);
      const distCruiserToPlayer = Math.hypot(input.playerX - cx, input.playerZ - cz);
      const cruiserSpeed = Math.abs(cruiser.getSpeed());

      if (slot.state === 'in_car') {
        if (slot.redeployCooldown > 0) {
          slot.redeployCooldown = Math.max(0, slot.redeployCooldown - dt);
        }

        const engageDist = input.isDriving
          ? OFFICER_ENGAGE_DIST_VEHICLE
          : OFFICER_ENGAGE_DIST_FOOT;
        const canEngagePhase =
          this.phase === 'chasing' || this.phase === 'arresting';

        if (
          canEngagePhase &&
          !cruiser.isReversing() &&
          slot.redeployCooldown <= 0 &&
          distCruiserToPlayer <= engageDist &&
          cruiserSpeed <= OFFICER_STOPPED_SPEED_MAX
        ) {
          slot.stoppedEngageTimer += dt;
        } else {
          slot.stoppedEngageTimer = 0;
        }

        if (slot.stoppedEngageTimer >= OFFICER_STOP_CONFIRM_SEC) {
          if (!slot.actor) {
            if (!template) continue;
            const actor = new PoliceOfficerActor(
              template,
              `PursuitSwatOfficer_${i}`,
            );
            this.scene.add(actor.root);
            slot.actor = actor;
          }

          const playerLat =
            (input.playerX - cx) * leftX + (input.playerZ - cz) * leftZ;
          const preferredSide: 1 | -1 = playerLat >= 0 ? 1 : -1;
          const otherSide: 1 | -1 = preferredSide === 1 ? -1 : 1;
          const prefDoorX = cx + leftX * preferredSide * 1.48 + fwdX * 0.45;
          const prefDoorZ = cz + leftZ * preferredSide * 1.48 + fwdZ * 0.45;
          const altDoorX = cx + leftX * otherSide * 1.48 + fwdX * 0.45;
          const altDoorZ = cz + leftZ * otherSide * 1.48 + fwdZ * 0.45;

          if (
            this.collisionWorld.isPointClear(
              prefDoorX,
              prefDoorZ,
              0.45,
              cruiser.id,
            )
          ) {
            slot.exitSide = preferredSide;
          } else if (
            this.collisionWorld.isPointClear(
              altDoorX,
              altDoorZ,
              0.45,
              cruiser.id,
            )
          ) {
            slot.exitSide = otherSide;
          } else {
            slot.exitSide = preferredSide;
          }

          const rawDoorX = cx + leftX * slot.exitSide * 1.48 + fwdX * 0.45;
          const rawDoorZ = cz + leftZ * slot.exitSide * 1.48 + fwdZ * 0.45;
          const doorRes = this.collisionWorld.resolveHorizontalCollision(
            rawDoorX,
            cruiser.getY(),
            rawDoorZ,
            0.36,
            1.8,
          );
          slot.x = doorRes.x;
          slot.z = doorRes.z;
          slot.y = Math.max(
            0,
            this.collisionWorld.getGroundHeight(slot.x, slot.z),
          );
          slot.yaw = Math.atan2(input.playerX - slot.x, input.playerZ - slot.z);
          slot.state = 'chasing_foot';
          slot.stoppedEngageTimer = 0;
          slot.returningElapsed = 0;
          slot.warningBlend = 0;
          slot.actor.updatePose(
            slot.x,
            slot.y,
            slot.z,
            slot.yaw,
            false,
            1.0,
            dt,
            false,
            0,
          );
        }
        continue;
      }

      if (slot.state === 'chasing_foot') {
        if (!slot.actor) {
          this.resetOfficerSlot(slot);
          continue;
        }
        const dxToPlayer = input.playerX - slot.x;
        const dzToPlayer = input.playerZ - slot.z;
        const distOfficerToPlayer = Math.hypot(dxToPlayer, dzToPlayer);

        const shouldReturn =
          this.phase === 'searching' ||
          distCruiserToPlayer > OFFICER_RETURN_DIST_CRUISER ||
          distOfficerToPlayer > OFFICER_RETURN_DIST_OFFICER ||
          (input.isDriving &&
            Math.abs(input.playerSpeedMs) > 7.5 &&
            distCruiserToPlayer > 13.5);

        if (shouldReturn) {
          slot.state = 'returning';
          slot.returningElapsed = 0;
          slot.warningBlend = 0;
        } else {
          const standoff = input.isDriving
            ? OFFICER_STANDOFF_VEHICLE
            : OFFICER_STANDOFF_FOOT;
          const prevX = slot.x;
          const prevZ = slot.z;
          let desiredFaceYaw = slot.yaw;
          if (distOfficerToPlayer > 1e-4) {
            desiredFaceYaw = Math.atan2(dxToPlayer, dzToPlayer);
          }

          if (distOfficerToPlayer > standoff + 0.15) {
            const moveSpeed = distOfficerToPlayer > 4.2 ? 4.1 : 2.5;
            const step = Math.min(moveSpeed * dt, distOfficerToPlayer - standoff);
            const inv = 1 / Math.max(1e-4, distOfficerToPlayer);
            const candX = slot.x + dxToPlayer * inv * step;
            const candZ = slot.z + dzToPlayer * inv * step;
            const resolved = this.collisionWorld.resolveHorizontalCollision(
              candX,
              slot.y,
              candZ,
              0.36,
              1.8,
            );
            slot.x = resolved.x;
            slot.z = resolved.z;
            slot.y = Math.max(
              0,
              this.collisionWorld.getGroundHeight(slot.x, slot.z),
            );
            slot.warningBlend = Math.max(0, slot.warningBlend - dt * 5.0);
          } else {
            slot.warningBlend = Math.min(1, slot.warningBlend + dt * 3.5);
          }

          const yawDiff = normalizeAngle(desiredFaceYaw - slot.yaw);
          slot.yaw = normalizeAngle(slot.yaw + yawDiff * Math.min(1, dt * 10.0));

          const realSpeed = Math.hypot(slot.x - prevX, slot.z - prevZ) / dt;
          const isRunning = realSpeed > 2.8;
          const isWalking = !isRunning && realSpeed > 0.25;
          const timeScale = isRunning ? 1.05 : isWalking ? 0.95 : 1.0;

          slot.actor.updatePose(
            slot.x,
            slot.y,
            slot.z,
            slot.yaw,
            isWalking,
            timeScale,
            dt,
            isRunning,
            slot.warningBlend,
          );
          continue;
        }
      }

      if (slot.state === 'returning') {
        if (!slot.actor) {
          this.resetOfficerSlot(slot);
          continue;
        }

        if (
          this.phase !== 'searching' &&
          distCruiserToPlayer <= OFFICER_REENGAGE_DIST &&
          (!input.isDriving || Math.abs(input.playerSpeedMs) < 4.5)
        ) {
          slot.state = 'chasing_foot';
          slot.returningElapsed = 0;
          const dxToPlayer = input.playerX - slot.x;
          const dzToPlayer = input.playerZ - slot.z;
          if (Math.hypot(dxToPlayer, dzToPlayer) > 1e-4) {
            slot.yaw = Math.atan2(dxToPlayer, dzToPlayer);
          }
          slot.actor.updatePose(
            slot.x,
            slot.y,
            slot.z,
            slot.yaw,
            false,
            1.0,
            dt,
            false,
            slot.warningBlend,
          );
          continue;
        }

        const doorX = cx + leftX * slot.exitSide * 1.48 + fwdX * 0.45;
        const doorZ = cz + leftZ * slot.exitSide * 1.48 + fwdZ * 0.45;
        const toDoorX = doorX - slot.x;
        const toDoorZ = doorZ - slot.z;
        const distToDoor = Math.hypot(toDoorX, toDoorZ);
        slot.returningElapsed += dt;

        if (
          distToDoor <= 1.25 ||
          distCruiserToPlayer >= OFFICER_HARD_DESPAWN_DIST ||
          slot.returningElapsed >= OFFICER_RETURN_TIMEOUT_SEC
        ) {
          slot.state = 'in_car';
          slot.stoppedEngageTimer = 0;
          slot.redeployCooldown = OFFICER_REDEPLOY_COOLDOWN_SEC;
          slot.returningElapsed = 0;
          slot.warningBlend = 0;
          slot.actor.setVisible(false);
          continue;
        }

        const prevX = slot.x;
        const prevZ = slot.z;
        const moveSpeed = 3.6;
        const step = Math.min(moveSpeed * dt, distToDoor);
        const inv = 1 / Math.max(1e-4, distToDoor);
        const resolved = this.collisionWorld.resolveHorizontalCollision(
          slot.x + toDoorX * inv * step,
          slot.y,
          slot.z + toDoorZ * inv * step,
          0.36,
          1.8,
        );
        slot.x = resolved.x;
        slot.z = resolved.z;
        slot.y = Math.max(
          0,
          this.collisionWorld.getGroundHeight(slot.x, slot.z),
        );
        const doorYaw = Math.atan2(toDoorX, toDoorZ);
        const yawDiff = normalizeAngle(doorYaw - slot.yaw);
        slot.yaw = normalizeAngle(slot.yaw + yawDiff * Math.min(1, dt * 10.0));

        const realSpeed = Math.hypot(slot.x - prevX, slot.z - prevZ) / dt;
        const isRunning = realSpeed > 2.8;
        const isWalking = !isRunning && realSpeed > 0.25;
        slot.actor.updatePose(
          slot.x,
          slot.y,
          slot.z,
          slot.yaw,
          isWalking,
          isRunning ? 1.0 : 0.95,
          dt,
          isRunning,
          0,
        );
      }
    }
  }

  /** AI 交通車両・AI 歩行者がパトカーを検知できるよう障害物配列へ追記（ゼロアロケーション） */
  public appendVehicleObstacles(out: TrafficObstacle[]): void {
    for (let i = 0; i < this.cruisers.length; i += 1) {
      const c = this.cruisers[i];
      if (!c.isActive()) continue;
      out.push(c.getObstacleSnapshot());
    }
  }

  /** ミニマップ用に現在出動中のパトカー座標・向きを書き込む（ゼロアロケーション） */
  public fillMinimapVehicles(
    out: MinimapVehiclePoint[],
    maxCount: number,
  ): number {
    let count = 0;
    const limit = Math.min(maxCount, out.length);
    for (let i = 0; i < this.cruisers.length && count < limit; i += 1) {
      const c = this.cruisers[i];
      if (!c.isActive()) continue;
      const slot = out[count];
      slot.id = c.id;
      slot.x = c.getX();
      slot.z = c.getZ();
      slot.yaw = c.getYaw();
      slot.isActive = true;
      count += 1;
    }
    return count;
  }

  /** SoundManager の手続き型サイレン音更新用スナップショットを書き込む（ゼロアロケーション） */
  public fillAudioSnapshot(out: PoliceAudioSnapshot): void {
    const activeCount = this.getActiveCruiserCount();
    const isActive =
      activeCount > 0 && (this.wantedLevel > 0 || this.phase === 'arrested');
    out.sirenActive = isActive;
    out.nearestDistanceMeters = Number.isFinite(this.nearestCruiserDist)
      ? this.nearestCruiserDist
      : 999;
    out.closingSpeedMs = this.closingSpeedMs;
    out.activeCruiserCount = activeCount;
    if (!isActive) {
      out.urgency01 = 0;
    } else if (this.phase === 'searching') {
      out.urgency01 = 0.25;
    } else if (this.phase === 'arresting') {
      out.urgency01 = 1.0;
    } else {
      out.urgency01 = this.wantedLevel === 3 ? 0.92 : this.wantedLevel === 2 ? 0.65 : 0.4;
    }
  }

  public getStatus(): PoliceStatusSnapshot {
    const arrestProgress01 = Math.max(
      0,
      Math.min(1, this.arrestProgressSec / POLICE_ARREST_DURATION_SEC),
    );
    return {
      wantedLevel: this.wantedLevel,
      wantedLabel: WANTED_LEVEL_LABELS[this.wantedLevel],
      phase: this.phase,
      searchRemainingSec: this.searchRemainingSec,
      searchDurationSec: POLICE_SEARCH_DURATION_SEC,
      arrestProgress01,
      arrestRemainingSec: Math.max(
        0,
        POLICE_ARREST_DURATION_SEC - this.arrestProgressSec,
      ),
      activeCruiserCount: this.getActiveCruiserCount(),
      templateReady: this.templateReady,
      lastArrestContext: this.lastArrestContext,
    };
  }

  public dispose(): void {
    this.isDisposed = true;
    this.pendingArrestOfficerPose = null;
    this.withdrawAllCruisers();
    for (let i = 0; i < this.pursuitOfficerSlots.length; i += 1) {
      this.pursuitOfficerSlots[i].actor?.dispose();
      this.pursuitOfficerSlots[i].actor = null;
    }
    this.pursuitOfficerSlots.length = 0;
    for (let i = 0; i < this.cruisers.length; i += 1) {
      const c = this.cruisers[i];
      this.scene.remove(c.root);
      c.dispose();
    }
    this.cruisers.length = 0;
    this.scene.remove(this.sharedSirenLight);
    this.lifecycleListeners.length = 0;
    this.arrestSequenceHandler = null;
    this.officerTemplateProvider = null;
  }

  private ensureRequiredCruisers(
    playerX: number,
    playerZ: number,
    playerYaw: number,
  ): number {
    if (!this.templateReady || this.wantedLevel === 0) return 0;
    const requiredCount = this.wantedLevel >= 3 ? 2 : 1;
    let newlySpawned = 0;

    for (let i = 0; i < requiredCount && i < this.cruisers.length; i += 1) {
      const c = this.cruisers[i];
      if (c.isActive()) continue;
      this.redeployCruiserOnRoad(
        c,
        playerX,
        playerZ,
        playerYaw,
        i === 0 ? 52 : 64,
      );
      newlySpawned += 1;
    }
    return newlySpawned;
  }

  private redeployCruiserOnRoad(
    cruiser: PoliceCruiser,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    preferredDist: number,
  ): void {
    this.cruiserAvoidScratch.length = 0;
    for (let i = 0; i < this.cruisers.length; i += 1) {
      const other = this.cruisers[i];
      if (other !== cruiser && other.isActive()) {
        this.cruiserAvoidScratch.push({ x: other.getX(), z: other.getZ() });
      }
    }

    const pose = this.roadGraph.findSpawnPose(
      playerX,
      playerZ,
      playerYaw,
      this.collisionWorld,
      this.cruiserAvoidScratch,
      preferredDist,
      38,
      92,
    );
    cruiser.activate(pose.x, pose.y, pose.z, pose.yaw);
  }

  private withdrawAllCruisers(): void {
    for (let i = 0; i < this.cruisers.length; i += 1) {
      this.cruisers[i].deactivate();
    }
    for (let i = 0; i < this.pursuitOfficerSlots.length; i += 1) {
      this.resetOfficerSlot(this.pursuitOfficerSlots[i]);
    }
    this.sharedSirenLight.intensity = 0;
    this.sharedSirenLight.position.set(0, -20, 0);
    this.nearestCruiserDist = Infinity;
    this.prevNearestCruiserDist = Infinity;
    this.closingSpeedMs = 0;
  }

  private hasClearLineOfSight(
    ox: number,
    oy: number,
    oz: number,
    tx: number,
    tz: number,
    dist: number,
    ignoreCruiserId: string,
    targetIsDriving: boolean,
  ): boolean {
    if (dist <= 3.5) return true;
    const inv = 1 / dist;
    const dx = (tx - ox) * inv;
    const dz = (tz - oz) * inv;
    // プレイヤー自車の OBB 手前でレイを止めることで自車による誤遮蔽を回避
    const stopShort = targetIsDriving ? 3.2 : 1.0;
    const checkDist = Math.max(0.5, dist - stopShort);
    const hit = this.collisionWorld.raycastCameraOcclusion(
      ox + dx * 2.5,
      oy,
      oz + dz * 2.5,
      dx,
      0,
      dz,
      Math.max(0.2, checkDist - 2.5),
      ignoreCruiserId,
      1.35,
    );
    return hit === null;
  }

  private handleEscapeSucceeded(): void {
    const previousLevel = this.wantedLevel;
    this.withdrawAllCruisers();
    this.wantedLevel = 0;
    this.searchRemainingSec = 0;
    this.arrestProgressSec = 0;
    this.losLostGraceTimer = 0;
    this.transitionPhase('clear');
    this.emitEvent({
      type: 'escaped',
      previousLevel,
    });
  }

  private handleArrestTriggered(
    cruiser: PoliceCruiser,
    input: PolicePursuitUpdateInput,
  ): void {
    const levelAtArrest = this.wantedLevel;
    const fineAmount = WANTED_FINE_BY_LEVEL[levelAtArrest];
    const settlement = this.wallet.deductFine(fineAmount);

    const context: PoliceArrestContext = {
      wantedLevel: levelAtArrest,
      arrestingCruiserId: cruiser.id,
      cruiserPosition: {
        x: cruiser.getX(),
        y: cruiser.getY(),
        z: cruiser.getZ(),
      },
      cruiserYaw: cruiser.getYaw(),
      playerPosition: {
        x: input.playerX,
        y: input.playerY,
        z: input.playerZ,
      },
      wasDriving: input.isDriving,
      vehicleId: input.activeVehicleId,
      fineAmount: settlement.requestedFine,
      paidAmount: settlement.paidAmount,
      remainingBalance: settlement.remainingBalance,
      wasShortfall: settlement.wasShortfall,
      timestampMs: performance.now(),
    };
    this.lastArrestContext = context;
    this.pendingArrestOfficerPose = null;
    for (let i = 0; i < this.cruisers.length; i += 1) {
      const slot = this.pursuitOfficerSlots[i];
      if (
        this.cruisers[i] === cruiser &&
        slot &&
        (slot.state === 'chasing_foot' || slot.state === 'returning')
      ) {
        this.pendingArrestOfficerPose = {
          cruiserId: cruiser.id,
          x: slot.x,
          y: slot.y,
          z: slot.z,
          yaw: slot.yaw,
          exitSide: slot.exitSide,
        };
      }
      if (slot) {
        this.resetOfficerSlot(slot);
      }
    }
    this.transitionPhase('arrested');

    const hookResult = this.arrestSequenceHandler
      ? this.arrestSequenceHandler(context)
      : 'default';
    const handledBySequence = hookResult === 'handled';

    this.emitEvent({
      type: 'arrested',
      context,
      handledBySequence,
    });

    // PHASE 5-C1 既定動作: シネマティック未接続時は罰金精算後に即座に手配解除＆パトカー撤収
    if (!handledBySequence) {
      this.completeArrestResolution();
    }
  }

  private updateSharedSirenLight(nearestCruiser: PoliceCruiser | null): void {
    if (!nearestCruiser || !nearestCruiser.isActive()) {
      this.sharedSirenLight.intensity = 0;
      return;
    }
    const cycle = (nearestCruiser.getFlashPhase() * 0.28) % 1;
    const isRed = cycle < 0.5;
    const pulse =
      cycle < 0.14 ||
      (cycle >= 0.22 && cycle < 0.38) ||
      (cycle >= 0.5 && cycle < 0.64) ||
      (cycle >= 0.72 && cycle < 0.88)
        ? 1.0
        : 0.2;

    this.sharedSirenLight.color.copy(isRed ? RED_SIREN_COLOR : BLUE_SIREN_COLOR);
    this.sharedSirenLight.position.set(
      nearestCruiser.getX(),
      nearestCruiser.getY() + 2.2,
      nearestCruiser.getZ(),
    );
    this.sharedSirenLight.intensity =
      (2.8 + this.currentNightFactor * 6.2) * pulse;
  }

  private transitionPhase(next: PolicePursuitPhase): void {
    if (this.phase === next) return;
    const from = this.phase;
    this.phase = next;
    this.emitEvent({
      type: 'phase_changed',
      from,
      to: next,
      wantedLevel: this.wantedLevel,
    });
  }

  private emitEvent(ev: PoliceLifecycleEvent): void {
    for (let i = 0; i < this.lifecycleListeners.length; i += 1) {
      this.lifecycleListeners[i](ev);
    }
  }
}
