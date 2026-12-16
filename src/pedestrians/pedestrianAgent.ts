import * as THREE from 'three';
import type { TrafficLightController } from '../traffic/trafficLights';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { CollisionWorld } from '../world/collisionWorld';
import { isPositionUnderRoof } from '../world/rainShelter';
import type { TimeOfDayMode } from '../world/timeOfDay';
import { PedestrianAccessoryRig } from './pedestrianAccessories';
import {
  applyPostMixerHumanoidOverlay,
  applyProceduralHumanoidLocomotion,
  captureHumanoidRig,
  resetHumanoidRigToRest,
  type HumanoidBoneRig,
  type HumanoidProceduralMode,
  type PostMixerOverlayParams,
} from './pedestrianAnimation';
import {
  CLIP_SLOT_BENCH,
  CLIP_SLOT_COUNT,
  CLIP_SLOT_IDLE,
  CLIP_SLOT_PHONE,
  CLIP_SLOT_RUN,
  CLIP_SLOT_WALK,
  CROSSWALK_EXIT_LAT_SCALE,
  computeCrosswalkWaitSlotOffset,
  createRealSpeedTracker,
  createStuckSafetyState,
  resetRealSpeedTracker,
  resetStuckAnchor,
  seedRealSpeedTracker,
  stepDeterministicClipWeights,
  stepStuckSafetyValve,
  updateRealSpeedTracker,
  type CrosswalkSlotOffsetOut,
  type RealSpeedTracker,
  type StuckSafetyState,
  type StuckStepOut,
} from './pedestrianBehaviorUtils';
import type {
  PedestrianModelSpec,
  PedestrianVariation,
} from './pedestrianCatalog';
import {
  createNpcLodStepOut,
  createNpcLodTracker,
  stepNpcLodAnimation,
} from './pedestrianLod';
import {
  assignPedestrianRainBehavior,
  type PedestrianRainBehavior,
  type PedestrianRainGearRenderer,
  type RaincoatPoseInput,
  type UmbrellaPoseInput,
} from './pedestrianRainGear';
import type { PedestrianConfig } from './pedestrianRoutes';
import type {
  BenchOccupancyManager,
  BenchSeatReservation,
  ForwardAvoidanceResult,
  PedestrianSpatialGrid,
  SafePointResult,
} from './pedestrianSpatialGrid';

const BASE_PED_RADIUS = 0.34;
const WALK_ANIM_REF_SPEED = 1.28;
const JOG_ANIM_REF_SPEED = 2.65;
const WAYPOINT_REACH_DIST = 0.56;
const DETOUR_REACH_DIST = 0.52;
const VEHICLE_STOP_DIST = 2.85;
const HUMAN_AVOID_DIST = 1.95;
const HUMAN_STOP_DIST = 0.78;
const CROSSFADE_SEC = 0.18;
const MAX_TURN_RATE_RAD_S = 4.6;

/** PHASE 5-NPC4: 距離別 LOD 判定用ゼロアロケーション再利用バッファ */
const _lodStepOut = createNpcLodStepOut();

const ATLAS_WARDROBE_SHADER_KEY = 'pedestrian-real-atlas-v3';
const CLOTH_TINT_SHADER_KEY = 'pedestrian-real-cloth-tint-v1';

export type CitizenActivityState =
  | 'walk'
  | 'jog'
  | 'crosswalk_wait'
  | 'window_shop'
  | 'vending_buy'
  | 'bench_sit'
  | 'chat_pair'
  | 'phone_check'
  | 'phone_walk_check'
  | 'phone_call_stand'
  | 'phone_call_walk'
  | 'park_rest'
  | 'jog_cooldown'
  | 'startle'
  | 'dodge'
  | 'tumble'
  | 'player_talk';

export type BenchSitSubPhase =
  | 'none'
  | 'approach'
  | 'turn'
  | 'sit_down'
  | 'seated'
  | 'stand_up';

export type ChatPairSubPhase =
  | 'none'
  | 'approach'
  | 'wait_partner'
  | 'chatting'
  | 'farewell';

export interface RetargetedNpcClipSet {
  idle: THREE.AnimationClip | null;
  walk: THREE.AnimationClip | null;
  run: THREE.AnimationClip | null;
  phoneCall: THREE.AnimationClip | null;
  benchSit: THREE.AnimationClip | null;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function moveAngleToward(current: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(diff) * maxStep);
}

// ---------------------------------------------------------------------------
// ゼロアロケーション用スクラッチ
// ---------------------------------------------------------------------------
const _worldPosScratch = new THREE.Vector3();
const _worldHeadPosScratch = new THREE.Vector3();
const _worldHeadQuatScratch = new THREE.Quaternion();
const _tempEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const _avoidScratch: ForwardAvoidanceResult = {
  steerX: 0,
  steerZ: 0,
  speedFactor: 1.0,
  blockedAhead: false,
  openSide: 0,
};

const _safePtScratch: SafePointResult = {
  x: 0,
  z: 0,
  adjusted: false,
};

const _cwSlotScratch: CrosswalkSlotOffsetOut = {
  latOffset: 0,
  backOffset: 0,
  slotIndex: 0,
  col: 0,
  row: 0,
};

const _stuckOutScratch: StuckStepOut = {
  lateralSteerActive: false,
  lateralSteerSign: 1,
  relaxJustTriggered: false,
  staticHardStuck: false,
};

const _overlayScratch: PostMixerOverlayParams = {
  headYaw: 0,
  headPitch: 0,
  torsoPitch: 0,
  torsoYaw: 0,
  phoneCallBlend: 0,
  phoneCheckBlend: 0,
  umbrellaBlend: 0,
  rainShieldBlend: 0,
  vendingPressBlend: 0,
  chatGestureBlend: 0,
  coffeeHoldBlend: 0,
  leftCarryBlend: 0,
  timeSec: 0,
  phaseOffset: 0,
};

const _umbrellaPoseScratch: UmbrellaPoseInput = {
  visible: false,
  handX: 0,
  handY: 0,
  handZ: 0,
  yaw: 0,
  pitchTilt: 0,
  rollTilt: 0,
  scale: 1,
  colorHex: 0xffffff,
  isTranslucent: false,
};

const _raincoatPoseScratch: RaincoatPoseInput = {
  visible: false,
  torsoX: 0,
  torsoY: 0,
  torsoZ: 0,
  torsoYaw: 0,
  torsoScaleX: 1,
  torsoScaleY: 1,
  torsoScaleZ: 1,
  headX: 0,
  headY: 0,
  headZ: 0,
  headQuat: new THREE.Quaternion(),
  headScale: 1,
  colorHex: 0xffffff,
  isTranslucent: false,
};

/**
 * PHASE 5-NPC1 / 5-NPC2: 軽量シミュレーション層の単体住民エージェント（3Dメッシュ非保持）。
 * - 衝突解決後の実測移動速度（`actualSpeed`）を毎フレーム算出し、`actualSpeed < 0.15 m/s` で確実に `Idle` 遷移。
 * - `PedestrianSpatialGrid` による前方 1.4〜2.2m 静的障害物回避＋`0.8s` スタック検知＆迂回脱出。
 * - 自販機4段階購入（`vending_buy`）・空きベンチ占有着座（`bench_sit`）・2人組立ち話（`chat_pair`）・
 *   信号待ち・ウィンドウ鑑賞・歩きスマホ／立ち通話・自然な接近反応をすべてゼロアロケーションで駆動。
 */
export class CitizenSimAgent {
  public readonly config: PedestrianConfig;
  public readonly variation: PedestrianVariation;
  public readonly rainBehavior: PedestrianRainBehavior;
  public readonly heightMeters: number;
  public readonly pedRadius: number;
  public readonly pacePhaseOffset: number;

  private readonly collisionWorld: CollisionWorld;
  private readonly cruiseWalkSpeedMs: number;
  private readonly cruiseJogSpeedMs: number;

  // 安全スナップ済みウェイポイント座標キャッシュ（ゼロアロケーション）
  private readonly safeWpX: Float32Array;
  private readonly safeWpZ: Float32Array;
  private readonly safeWpLookYaw: Float32Array;
  private safeChatStandX = 0;
  private safeChatStandZ = 0;
  private safeChatPartnerX = 0;
  private safeChatPartnerZ = 0;

  public x: number;
  public y: number;
  public z: number;
  public yaw: number;
  /** 意図移動速度 (m/s) */
  public currentSpeed = 0;
  /** 衝突解決後の実測移動速度（平滑化済み m/s）— アニメーション同期の唯一の基準 */
  public actualSpeed = 0;

  public activity: CitizenActivityState = 'walk';
  public benchSubPhase: BenchSitSubPhase = 'none';
  public chatSubPhase: ChatPairSubPhase = 'none';
  public lifeTimeSec = 0;

  // ポーズオーバーレイ用平滑化ブレンド値
  public headYawCur = 0;
  public headPitchCur = 0;
  public torsoPitchCur = 0;
  public torsoYawCur = 0;
  public phoneCallBlend = 0;
  public phoneCheckBlend = 0;
  public vendingPressBlend = 0;
  public chatGestureBlend = 0;
  public coffeeHoldBlend = 0;
  public rainGearBlend = 0;
  public rainWetness = 0;
  public rainForwardLean = 0;
  public reactionHopY = 0;
  public reactionTiltX = 0;
  public startleHopY = 0;
  public isNightDormant = false;
  public assignedPoolSlot = -1;

  private currentWpIdx: number;
  private nextWpIdx: number;
  private inCrosswalk = false;

  // 滑らかステアリング＆スタック脱出用状態
  private smoothSteerX = 0;
  private smoothSteerZ = 0;
  private readonly speedTracker: RealSpeedTracker = createRealSpeedTracker();
  private readonly stuckState: StuckSafetyState;
  private stuckCount = 0;
  private stuckCooldownTimer = 0;
  private stuckPauseTimer = 0;
  private detourActive = false;
  private detourX = 0;
  private detourZ = 0;
  private detourTimer = 0;

  // 目的駆動ステートタイマー
  private dwellTimer = 0;
  private dwellDuration = 0;
  private dwellCooldown = 2.5 + Math.random() * 4.0;
  private dwellLookYaw = 0;
  private crosswalkCheckTimer = 0;
  private crosswalkGreenDelay = 0;
  private walkingCallTimer = 0;
  private phoneWalkTimer = 0;
  private boughtDrinkTimer = 0;
  private vendingBoughtThisVisit = false;

  // Idle 中の自然なチラ見・スマホ確認タイマー
  private idleGlanceTimer = 2.0 + Math.random() * 3.0;
  private idleGlanceTargetYaw = 0;
  private idleGlanceTargetPitch = 0;
  private idlePhonePeekTimer = 0;

  // 実ベンチ着座ステート
  private reservedBench: BenchSeatReservation | null = null;
  private benchPhaseTimer = 0;
  private benchSitTargetSec = 14.0;
  private benchFromX = 0;
  private benchFromZ = 0;
  private benchPhonePeekPhase = 0;

  // 2人組立ち話ペアステート
  private chatPartner: CitizenSimAgent | null = null;
  private chatTimer = 0;
  private chatDuration = 22.0;
  private chatTurnTimer = 0;
  private chatIsSpeaker = false;
  private chatCooldown = 0;

  // 驚き・衝突リアクション状態
  private reactionKind: 'none' | 'dodge' | 'tumble' = 'none';
  private reactionTimer = 0;
  private reactionDuration = 0;
  private reactionCooldown = 0;
  private knockVelX = 0;
  private knockVelZ = 0;
  private startleTimer = 0;
  private startleCooldown = 0;
  private startleDirX = 0;
  private startleDirZ = 0;
  private startleLookYaw = 0;

  // PHASE 5-NPC3a: プレイヤーとの近接会話ステート（歩行一時停止・プレイヤー方向へ滑らか旋回・終了時完全復帰）
  private playerTalkActive = false;
  private playerTalkTargetYaw = 0;
  private activityBeforeTalk: CitizenActivityState = 'walk';

  // PHASE 5-NPC3b: 常駐重要NPC（田中・佐藤）用アンカー座標＆基準向き
  public readonly isImportantNpc: boolean;
  private readonly isStationaryImportant: boolean;
  private safeAnchorX = 0;
  private safeAnchorZ = 0;
  private readonly homeYaw: number;

  private readonly obstacleSnapshot: TrafficObstacle;

  constructor(
    config: PedestrianConfig,
    variation: PedestrianVariation,
    collisionWorld: CollisionWorld,
  ) {
    this.config = config;
    this.variation = variation;
    this.collisionWorld = collisionWorld;
    this.isImportantNpc = config.isImportant === true;
    this.isStationaryImportant = config.stationaryAnchor !== undefined;
    this.homeYaw = config.stationaryAnchor?.homeYaw ?? 0;
    this.heightMeters = variation.heightMeters;
    this.cruiseWalkSpeedMs = config.walkSpeedMs * variation.speedFactor;
    this.cruiseJogSpeedMs =
      (config.jogSpeedMs ?? config.walkSpeedMs * 2.05) * variation.speedFactor;
    this.pacePhaseOffset = config.animPhaseOffsetSec * 3.1 + Math.random() * Math.PI;
    this.rainBehavior = assignPedestrianRainBehavior(config.id);
    this.pedRadius = BASE_PED_RADIUS * Math.max(0.9, variation.widthScale);

    const wps = config.waypoints;
    this.safeWpX = new Float32Array(wps.length);
    this.safeWpZ = new Float32Array(wps.length);
    this.safeWpLookYaw = new Float32Array(wps.length);
    for (let i = 0; i < wps.length; i += 1) {
      this.safeWpX[i] = wps[i].x;
      this.safeWpZ[i] = wps[i].z;
      this.safeWpLookYaw[i] = wps[i].poiLookYaw ?? 0;
    }

    if (config.chatPair) {
      this.safeChatStandX = config.chatPair.standX;
      this.safeChatStandZ = config.chatPair.standZ;
      this.safeChatPartnerX = config.chatPair.partnerX;
      this.safeChatPartnerZ = config.chatPair.partnerZ;
      this.chatIsSpeaker = config.chatPair.initialSpeaker;
    }

    this.currentWpIdx = wps.length > 0 ? config.startWaypointIndex % wps.length : 0;
    this.nextWpIdx = wps.length > 0 ? (this.currentWpIdx + 1) % wps.length : 0;

    if (config.stationaryAnchor) {
      this.safeAnchorX = config.stationaryAnchor.x;
      this.safeAnchorZ = config.stationaryAnchor.z;
      this.x = this.safeAnchorX;
      this.z = this.safeAnchorZ;
      this.y = collisionWorld.getGroundHeight(this.x, this.z);
      this.yaw = this.homeYaw;
      this.stuckState = createStuckSafetyState(this.x, this.z);
      resetRealSpeedTracker(this.speedTracker);
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      this.activity = 'park_rest';
      this.dwellLookYaw = this.homeYaw;
    } else {
      const startWp = wps[this.currentWpIdx];
      const nextWp = wps[this.nextWpIdx];
      this.x = startWp.x;
      this.z = startWp.z;
      this.y = collisionWorld.getGroundHeight(this.x, this.z);
      this.yaw = Math.atan2(nextWp.x - startWp.x, nextWp.z - startWp.z);
      this.stuckState = createStuckSafetyState(this.x, this.z);

      if (config.chatPair) {
        // ペア個体は起動直後から自然な立ち話状態（または合流直前）として街に生活感を出す
        this.x = this.safeChatStandX;
        this.z = this.safeChatStandZ;
        this.y = collisionWorld.getGroundHeight(this.x, this.z);
        this.yaw = Math.atan2(
          this.safeChatPartnerX - this.x,
          this.safeChatPartnerZ - this.z,
        );
        resetRealSpeedTracker(this.speedTracker);
        this.currentSpeed = 0;
        this.actualSpeed = 0;
        this.activity = 'chat_pair';
        this.chatSubPhase = 'chatting';
        this.chatTimer = 0;
        this.chatDuration = 18.0 + Math.random() * 10.0;
        this.chatTurnTimer = 3.2 + Math.random() * 2.2;
        this.dwellLookYaw = this.yaw;
      } else {
        this.currentSpeed =
          config.role === 'jogger' ? this.cruiseJogSpeedMs : this.cruiseWalkSpeedMs;
        this.actualSpeed = this.currentSpeed;
        seedRealSpeedTracker(this.speedTracker, this.currentSpeed, this.yaw);
      }
    }

    if (!this.isStationaryImportant && config.role === 'caller') {
      this.walkingCallTimer = 5.0 + Math.random() * 7.0;
    }
    if (
      !this.isStationaryImportant &&
      (config.role === 'commuter' ||
        config.role === 'shopper' ||
        config.role === 'caller')
    ) {
      this.phoneWalkTimer = 6.0 + Math.random() * 10.0;
    }

    this.obstacleSnapshot = {
      id: config.id,
      kind: 'pedestrian',
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      halfW: this.pedRadius,
      halfD: this.pedRadius,
    };
  }

  public isNpcCollisionRelaxed(): boolean {
    return this.stuckState.npcCollisionRelaxTimer > 0;
  }

  public isActivelyWalking(): boolean {
    return this.speedTracker.isWalking;
  }

  public bindChatPartner(partner: CitizenSimAgent): void {
    this.chatPartner = partner;
    if (this.chatSubPhase === 'chatting' && this.config.chatPair) {
      // 両パートナーの会話時間・初期話し手を厳密同期
      if (this.config.chatPair.initialSpeaker) {
        this.chatIsSpeaker = true;
        partner.chatIsSpeaker = false;
        partner.chatDuration = this.chatDuration;
        partner.chatTurnTimer = this.chatTurnTimer;
      }
    }
  }

  /**
   * PHASE 5-NPC2 / PHASE 3-B1: 全ウェイポイント＆POI座標（自販機・店舗・ベンチ・立ち話）を
   * 空間グリッドの実コライダー外側へ自動安全スナップし、横断歩道待機位置は ID 別 12 スロットへ分散する。
   */
  public snapWaypointsToSafeGrid(spatialGrid: PedestrianSpatialGrid): void {
    if (this.isStationaryImportant && this.config.stationaryAnchor) {
      const anchor = this.config.stationaryAnchor;
      if (
        !spatialGrid.isPointClearFast(anchor.x, anchor.z, this.pedRadius + 0.06)
      ) {
        spatialGrid.snapPoiToSafeStandPoint(
          anchor.x,
          anchor.z,
          anchor.homeYaw,
          this.pedRadius,
          _safePtScratch,
        );
        this.safeAnchorX = _safePtScratch.x;
        this.safeAnchorZ = _safePtScratch.z;
      } else {
        this.safeAnchorX = anchor.x;
        this.safeAnchorZ = anchor.z;
      }
      this.x = this.safeAnchorX;
      this.z = this.safeAnchorZ;
      this.y = this.collisionWorld.getGroundHeight(this.x, this.z);
      resetStuckAnchor(this.stuckState, this.x, this.z);
      return;
    }

    computeCrosswalkWaitSlotOffset(this.config.id, _cwSlotScratch);
    const wps = this.config.waypoints;
    for (let i = 0; i < wps.length; i += 1) {
      const wp = wps[i];
      const baseLookYaw = wp.poiLookYaw ?? 0;

      if (wp.poiKind === 'vending') {
        const vmHit = spatialGrid.findNearestVendingStand(
          wp.x,
          wp.z,
          5.5,
          this.pedRadius,
          _safePtScratch,
        );
        if (vmHit) {
          this.safeWpX[i] = _safePtScratch.x;
          this.safeWpZ[i] = _safePtScratch.z;
          this.safeWpLookYaw[i] = vmHit.lookYaw;
          continue;
        }
      }

      if (wp.nextCrosswalkAxis !== undefined && wps.length > 1) {
        const nextWp = wps[(i + 1) % wps.length];
        const cdx = nextWp.x - wp.x;
        const cdz = nextWp.z - wp.z;
        const clen = Math.hypot(cdx, cdz);
        if (clen > 1e-4) {
          const crossX = cdx / clen;
          const crossZ = cdz / clen;
          const latX = crossZ;
          const latZ = -crossX;
          const candX =
            wp.x +
            latX * _cwSlotScratch.latOffset -
            crossX * _cwSlotScratch.backOffset;
          const candZ =
            wp.z +
            latZ * _cwSlotScratch.latOffset -
            crossZ * _cwSlotScratch.backOffset;
          if (spatialGrid.isPointClearFast(candX, candZ, this.pedRadius + 0.22)) {
            this.safeWpX[i] = candX;
            this.safeWpZ[i] = candZ;
            this.safeWpLookYaw[i] = baseLookYaw;
            continue;
          }
          spatialGrid.snapPoiToSafeStandPoint(
            wp.x,
            wp.z,
            baseLookYaw,
            this.pedRadius,
            _safePtScratch,
          );
          const fwdShift =
            (_safePtScratch.x - wp.x) * crossX +
            (_safePtScratch.z - wp.z) * crossZ;
          if (fwdShift <= 0.35) {
            this.safeWpX[i] = _safePtScratch.x;
            this.safeWpZ[i] = _safePtScratch.z;
          } else {
            this.safeWpX[i] = wp.x;
            this.safeWpZ[i] = wp.z;
          }
          this.safeWpLookYaw[i] = baseLookYaw;
          continue;
        }
      }

      if (!wp.poiKind && !wp.nextCrosswalkAxis && wps.length > 1) {
        const prevWp = wps[(i - 1 + wps.length) % wps.length];
        if (prevWp.nextCrosswalkAxis !== undefined) {
          const cdx = wp.x - prevWp.x;
          const cdz = wp.z - prevWp.z;
          const clen = Math.hypot(cdx, cdz);
          if (clen > 1e-4) {
            const crossX = cdx / clen;
            const crossZ = cdz / clen;
            const latX = crossZ;
            const latZ = -crossX;
            const candX =
              wp.x + latX * (_cwSlotScratch.latOffset * CROSSWALK_EXIT_LAT_SCALE);
            const candZ =
              wp.z + latZ * (_cwSlotScratch.latOffset * CROSSWALK_EXIT_LAT_SCALE);
            if (spatialGrid.isPointClearFast(candX, candZ, this.pedRadius + 0.22)) {
              this.safeWpX[i] = candX;
              this.safeWpZ[i] = candZ;
              this.safeWpLookYaw[i] = baseLookYaw;
              continue;
            }
          }
        }
      }

      spatialGrid.snapPoiToSafeStandPoint(
        wp.x,
        wp.z,
        baseLookYaw,
        this.pedRadius,
        _safePtScratch,
      );
      this.safeWpX[i] = _safePtScratch.x;
      this.safeWpZ[i] = _safePtScratch.z;
      this.safeWpLookYaw[i] = baseLookYaw;
    }

    if (this.config.chatPair) {
      const cp = this.config.chatPair;
      const toPartnerYaw = Math.atan2(cp.partnerX - cp.standX, cp.partnerZ - cp.standZ);
      spatialGrid.snapPoiToSafeStandPoint(
        cp.standX,
        cp.standZ,
        toPartnerYaw,
        this.pedRadius,
        _safePtScratch,
      );
      this.safeChatStandX = _safePtScratch.x;
      this.safeChatStandZ = _safePtScratch.z;

      spatialGrid.snapPoiToSafeStandPoint(
        cp.partnerX,
        cp.partnerZ,
        normalizeAngle(toPartnerYaw + Math.PI),
        this.pedRadius,
        _safePtScratch,
      );
      this.safeChatPartnerX = _safePtScratch.x;
      this.safeChatPartnerZ = _safePtScratch.z;

      if (this.chatSubPhase === 'chatting' || this.chatSubPhase === 'wait_partner') {
        this.x = this.safeChatStandX;
        this.z = this.safeChatStandZ;
        this.y = this.collisionWorld.getGroundHeight(this.x, this.z);
        this.yaw = Math.atan2(
          this.safeChatPartnerX - this.x,
          this.safeChatPartnerZ - this.z,
        );
        this.dwellLookYaw = this.yaw;
      }
    }

    // 歩行中で現在座標が新規ロードされたコライダー内部に重なった場合も即座に外側へ安全押し出し
    if (this.benchSubPhase !== 'seated' && this.benchSubPhase !== 'sit_down') {
      if (!spatialGrid.isPointClearFast(this.x, this.z, this.pedRadius + 0.04)) {
        spatialGrid.snapPoiToSafeStandPoint(
          this.x,
          this.z,
          this.yaw,
          this.pedRadius,
          _safePtScratch,
        );
        this.x = _safePtScratch.x;
        this.z = _safePtScratch.z;
        this.y = this.collisionWorld.getGroundHeight(this.x, this.z);
        resetStuckAnchor(this.stuckState, this.x, this.z);
      }
    }
  }

  public getObstacleSnapshot(): TrafficObstacle {
    this.obstacleSnapshot.x = this.x;
    this.obstacleSnapshot.z = this.z;
    this.obstacleSnapshot.yaw = this.yaw;
    return this.obstacleSnapshot;
  }

  public getX(): number {
    return this.x;
  }

  public getZ(): number {
    return this.z;
  }

  public getRadius(): number {
    return this.pedRadius;
  }

  public isHitOnCooldown(): boolean {
    return this.reactionCooldown > 0;
  }

  public isReacting(): boolean {
    return this.reactionKind !== 'none';
  }

  public isSeatedOnBench(): boolean {
    return this.benchSubPhase === 'seated' || this.benchSubPhase === 'sit_down';
  }

  /** PHASE 5-NPC3a: プレイヤーと近接会話中か */
  public isTalkingToPlayer(): boolean {
    return this.playerTalkActive;
  }

  /** PHASE 5-NPC3a: プレイヤーが話しかけられる状態か（可視3Dプール割当中・非転倒・非夜間休止） */
  public canTalkToPlayer(): boolean {
    if (
      this.isNightDormant ||
      this.reactionKind !== 'none' ||
      this.startleTimer > 0 ||
      this.assignedPoolSlot < 0
    ) {
      return false;
    }
    if (
      this.benchSubPhase === 'sit_down' ||
      this.benchSubPhase === 'stand_up'
    ) {
      return false;
    }
    return true;
  }

  /**
   * PHASE 5-NPC3a: プレイヤーとの会話を開始する。
   * 歩行を一時停止し、actualSpeed を即時 0 にして足踏み残りを防止する。
   */
  public beginPlayerTalk(playerX: number, playerZ: number): boolean {
    if (!this.canTalkToPlayer()) return false;
    if (this.chatSubPhase !== 'none') {
      this.chatSubPhase = 'none';
      this.chatTimer = 0;
      this.chatCooldown = 8.0;
      if (this.chatPartner && this.chatPartner.chatSubPhase !== 'none') {
        this.chatPartner.chatSubPhase = 'none';
        this.chatPartner.chatTimer = 0;
        this.chatPartner.chatCooldown = 8.0;
      }
    }
    this.activityBeforeTalk =
      this.activity === 'player_talk' ? 'walk' : this.activity;
    this.playerTalkActive = true;
    this.currentSpeed = 0;
    this.actualSpeed = 0;
    resetRealSpeedTracker(this.speedTracker);
    this.detourActive = false;
    resetStuckAnchor(this.stuckState, this.x, this.z);
    this.playerTalkTargetYaw = Math.atan2(playerX - this.x, playerZ - this.z);
    if (!this.isSeatedOnBench()) {
      this.activity = 'player_talk';
    }
    return true;
  }

  /** PHASE 5-NPC3a / 5-NPC3b: 会話終了時に歩行AI・常駐待機ステートを100%正常復帰させる */
  public endPlayerTalk(): void {
    if (!this.playerTalkActive) return;
    this.playerTalkActive = false;
    if (this.isStationaryImportant) {
      this.activity = 'park_rest';
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      return;
    }
    if (this.activity === 'player_talk') {
      this.activity =
        this.activityBeforeTalk === 'jog' ? 'jog' : 'walk';
    }
    resetStuckAnchor(this.stuckState, this.x, this.z);
    this.dwellCooldown = Math.max(this.dwellCooldown, 2.5);
  }

  private cancelBenchAndChat(benchManager?: BenchOccupancyManager): void {
    if (this.reservedBench) {
      if (this.benchSubPhase === 'seated' || this.benchSubPhase === 'sit_down') {
        this.x = this.reservedBench.approachX;
        this.z = this.reservedBench.approachZ;
        this.y = this.collisionWorld.getGroundHeight(this.x, this.z);
      }
      benchManager?.release(this.config.id);
      this.reservedBench = null;
      this.benchSubPhase = 'none';
      this.benchPhaseTimer = 0;
      this.torsoPitchCur = 0;
      this.torsoYawCur = 0;
      if (this.activity === 'bench_sit') {
        this.activity = 'walk';
      }
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      resetStuckAnchor(this.stuckState, this.x, this.z);
    }
    if (this.chatSubPhase !== 'none') {
      this.chatSubPhase = 'none';
      this.chatTimer = 0;
      this.chatCooldown = 16.0;
      if (this.chatPartner && this.chatPartner.chatSubPhase !== 'none') {
        this.chatPartner.chatSubPhase = 'none';
        this.chatPartner.chatTimer = 0;
        this.chatPartner.chatCooldown = 16.0;
      }
    }
  }

  public triggerImpactReaction(
    pushDirX: number,
    pushDirZ: number,
    severe: boolean,
    benchManager?: BenchOccupancyManager,
  ): boolean {
    if (
      this.isStationaryImportant ||
      this.reactionCooldown > 0 ||
      this.isNightDormant
    ) {
      return false;
    }
    this.playerTalkActive = false;
    this.cancelBenchAndChat(benchManager);

    const len = Math.hypot(pushDirX, pushDirZ);
    const nx = len > 1e-4 ? pushDirX / len : Math.sin(this.yaw);
    const nz = len > 1e-4 ? pushDirZ / len : Math.cos(this.yaw);

    this.reactionCooldown = 2.6;
    this.reactionKind = severe ? 'tumble' : 'dodge';
    this.activity = this.reactionKind;
    this.reactionTimer = 0;
    this.reactionDuration = severe ? 2.35 : 0.95;
    this.knockVelX = nx * (severe ? 5.5 : 2.8);
    this.knockVelZ = nz * (severe ? 5.5 : 2.8);
    this.currentSpeed = 0;
    this.actualSpeed = 0;
    resetRealSpeedTracker(this.speedTracker);
    this.detourActive = false;
    resetStuckAnchor(this.stuckState, this.x, this.z);

    const immediateStep = severe ? 0.5 : 0.24;
    const resolved = this.collisionWorld.resolveHorizontalCollision(
      this.x + nx * immediateStep,
      this.y,
      this.z + nz * immediateStep,
      this.pedRadius,
      this.heightMeters,
    );
    this.x = resolved.x;
    this.z = resolved.z;

    this.yaw = Math.atan2(-nx, -nz);
    this.dwellTimer = 0;
    this.dwellDuration = 0;
    this.startleTimer = 0;
    return true;
  }

  public triggerStartle(
    sourceX: number,
    sourceZ: number,
    benchManager?: BenchOccupancyManager,
  ): boolean {
    if (
      this.isStationaryImportant ||
      this.playerTalkActive ||
      this.reactionKind !== 'none' ||
      this.startleCooldown > 0 ||
      this.isNightDormant ||
      this.isSeatedOnBench()
    ) {
      return false;
    }

    if (this.chatSubPhase === 'chatting' || this.chatSubPhase === 'wait_partner') {
      // 会話中にクラクションが鳴ったら驚いて音源方向へ振り返る（解散まではしないか軽く身を引く）
      this.chatSubPhase = 'none';
      this.chatCooldown = 12.0;
    }
    if (this.reservedBench && this.benchSubPhase === 'approach') {
      benchManager?.release(this.config.id);
      this.reservedBench = null;
      this.benchSubPhase = 'none';
    }

    const dx = this.x - sourceX;
    const dz = this.z - sourceZ;
    const len = Math.hypot(dx, dz);
    this.startleDirX = len > 1e-4 ? dx / len : Math.cos(this.yaw);
    this.startleDirZ = len > 1e-4 ? dz / len : -Math.sin(this.yaw);
    this.startleLookYaw = Math.atan2(-this.startleDirX, -this.startleDirZ);
    this.startleTimer = 1.05;
    this.startleCooldown = 2.8;
    this.dwellDuration = 0;
    this.dwellTimer = 0;
    this.crosswalkCheckTimer = 0;
    this.detourActive = false;
    this.activity = 'startle';
    return true;
  }

  /**
   * 毎フレームの軽量ライフAIシミュレーション更新（ゼロアロケーション）。
   */
  public update(
    dt: number,
    playerPos: THREE.Vector3 | null,
    vehicleObstacles: readonly TrafficObstacle[],
    allCitizens: readonly CitizenSimAgent[],
    trafficLights: TrafficLightController | undefined,
    spatialGrid: PedestrianSpatialGrid,
    benchManager: BenchOccupancyManager,
    playerSpeedMs: number,
    rainAmount: number,
    timeOfDay: TimeOfDayMode,
    isNearPlayer: boolean,
  ): void {
    if (dt <= 0) return;
    this.lifeTimeSec += dt;

    // 時間帯連動: 夜間は暗い公園奥・静かな住宅奥の住民を落ち着かせる（プレイヤー会話中・常駐重要NPCは維持）
    const nextNightDormant =
      !this.isStationaryImportant &&
      !this.playerTalkActive &&
      timeOfDay === 'night' &&
      !this.config.nightActive;
    if (nextNightDormant && !this.isNightDormant) {
      this.cancelBenchAndChat(benchManager);
    }
    this.isNightDormant = nextNightDormant;
    if (this.isNightDormant) {
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      return;
    }

    if (this.reactionCooldown > 0) this.reactionCooldown = Math.max(0, this.reactionCooldown - dt);
    if (this.startleCooldown > 0) this.startleCooldown = Math.max(0, this.startleCooldown - dt);
    if (this.dwellCooldown > 0) this.dwellCooldown = Math.max(0, this.dwellCooldown - dt);
    if (this.chatCooldown > 0) this.chatCooldown = Math.max(0, this.chatCooldown - dt);
    if (this.stuckCooldownTimer > 0) {
      this.stuckCooldownTimer = Math.max(0, this.stuckCooldownTimer - dt);
      if (this.stuckCooldownTimer <= 0) this.stuckCount = 0;
    }
    if (this.boughtDrinkTimer > 0) {
      this.boughtDrinkTimer = Math.max(0, this.boughtDrinkTimer - dt);
    }

    const prevX = this.x;
    const prevZ = this.z;

    if (this.reactionKind !== 'none') {
      this.updateRainState(dt, 0, false);
      this.updateImpactReaction(dt);
      this.updateActualSpeed(dt, prevX, prevZ, false);
      return;
    }

    const underRoofNow = rainAmount > 0.02 && isPositionUnderRoof(this.x, this.z);
    const exposedRain = underRoofNow ? 0 : clamp(rainAmount, 0, 1);

    // PHASE 5-NPC3a: プレイヤーとの近接会話中は歩行を完全停止（actualSpeed=0 → Idle）し、プレイヤーへ滑らかに旋回
    if (this.playerTalkActive) {
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      if (playerPos) {
        const tdx = playerPos.x - this.x;
        const tdz = playerPos.z - this.z;
        if (tdx * tdx + tdz * tdz > 1e-4) {
          this.playerTalkTargetYaw = Math.atan2(tdx, tdz);
        }
      }
      if (!this.isSeatedOnBench()) {
        this.yaw = moveAngleToward(
          this.yaw,
          this.playerTalkTargetYaw,
          MAX_TURN_RATE_RAD_S * 1.45 * dt,
        );
      }
      this.updateRainState(dt, rainAmount, !underRoofNow);
      this.updateExpressionBlends(dt, playerPos, true);
      return;
    }

    // PHASE 5-NPC3b: 常駐重要NPC（田中・佐藤）は安全歩道位置で自然待機し、会話終了後は元の向きへ滑らか復帰
    if (this.isStationaryImportant) {
      this.x = this.safeAnchorX;
      this.z = this.safeAnchorZ;
      this.y = this.collisionWorld.getGroundHeight(this.x, this.z);
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      this.activity = 'park_rest';
      this.yaw = moveAngleToward(
        this.yaw,
        this.homeYaw,
        MAX_TURN_RATE_RAD_S * 0.95 * dt,
      );
      this.updateRainState(dt, rainAmount, !underRoofNow);
      this.updateExpressionBlends(dt, playerPos, isNearPlayer);
      return;
    }

    // 急接近するダッシュプレイヤーへの自然な驚き回避
    if (
      isNearPlayer &&
      playerPos &&
      playerSpeedMs > 3.6 &&
      this.startleCooldown <= 0 &&
      this.startleTimer <= 0 &&
      !this.isSeatedOnBench()
    ) {
      const pdx = playerPos.x - this.x;
      const pdz = playerPos.z - this.z;
      if (pdx * pdx + pdz * pdz < 2.55 * 2.55) {
        this.triggerStartle(playerPos.x, playerPos.z, benchManager);
      }
    }

    // -----------------------------------------------------------------------
    // A. 実ベンチ着座ライフサイクル（approach -> turn -> sit_down -> seated -> stand_up）
    // -----------------------------------------------------------------------
    if (this.benchSubPhase !== 'none' && this.reservedBench) {
      const prevBenchPhase = this.benchSubPhase;
      const stillInBench = this.updateBenchLifecycle(
        dt,
        benchManager,
        spatialGrid,
        vehicleObstacles,
        allCitizens,
        playerPos,
        rainAmount,
        underRoofNow,
        isNearPlayer,
      );
      if (prevBenchPhase !== 'approach') {
        resetRealSpeedTracker(this.speedTracker);
        this.actualSpeed = 0;
      } else {
        this.updateActualSpeed(dt, prevX, prevZ, this.currentSpeed <= 0.02);
      }
      if (stillInBench) {
        this.updateRainState(dt, rainAmount, !underRoofNow);
        this.updateExpressionBlends(dt, playerPos, isNearPlayer);
        return;
      }
    }

    // -----------------------------------------------------------------------
    // B. 2人組立ち話ライフサイクル（wait_partner -> chatting -> farewell）
    // -----------------------------------------------------------------------
    if (
      this.chatSubPhase === 'wait_partner' ||
      this.chatSubPhase === 'chatting' ||
      this.chatSubPhase === 'farewell'
    ) {
      const stillChatting = this.updateChatLifecycle(dt, rainAmount);
      this.updateActualSpeed(dt, prevX, prevZ, true);
      if (stillChatting) {
        this.updateRainState(dt, rainAmount, !underRoofNow);
        this.updateExpressionBlends(dt, playerPos, isNearPlayer);
        return;
      }
    }

    // -----------------------------------------------------------------------
    // C. 通常巡回・ウェイポイント到達＆POIアクション開始
    // -----------------------------------------------------------------------
    const wps = this.config.waypoints;
    const wpTargetX = this.safeWpX[this.nextWpIdx];
    const wpTargetZ = this.safeWpZ[this.nextWpIdx];

    if (this.detourActive) {
      this.detourTimer -= dt;
      const dDetour = Math.hypot(this.detourX - this.x, this.detourZ - this.z);
      if (dDetour <= DETOUR_REACH_DIST || this.detourTimer <= 0) {
        this.detourActive = false;
      }
    }

    const distToWp = Math.hypot(wpTargetX - this.x, wpTargetZ - this.z);
    if (!this.detourActive && distToWp <= WAYPOINT_REACH_DIST) {
      this.inCrosswalk = false;
      this.currentWpIdx = this.nextWpIdx;
      this.nextWpIdx = (this.currentWpIdx + 1) % wps.length;
      const arrivedWp = wps[this.currentWpIdx];
      const arrivedLookYaw = this.safeWpLookYaw[this.currentWpIdx];

      if (
        arrivedWp.poiKind === 'chat' &&
        this.config.chatPair &&
        this.chatPartner &&
        !this.chatPartner.isNightDormant &&
        this.chatCooldown <= 0 &&
        this.startleTimer <= 0 &&
        rainAmount < 0.55
      ) {
        this.enterChatSpot();
      } else if (
        arrivedWp.poiKind === 'bench' &&
        this.dwellCooldown <= 0 &&
        this.startleTimer <= 0 &&
        rainAmount < 0.45 &&
        Math.random() < this.computeRolePoiChance('bench', timeOfDay)
      ) {
        const seat = benchManager.tryReserveNearest(
          this.config.id,
          this.x,
          this.z,
          11.0,
        );
        if (seat) {
          this.reservedBench = seat;
          this.benchSubPhase = 'approach';
          this.benchPhaseTimer = 0;
          this.benchSitTargetSec = 11.0 + Math.random() * 9.0;
          this.benchPhonePeekPhase = Math.random() * Math.PI * 2;
          this.activity = 'walk';
        } else {
          this.beginRoleDwell('scenic', arrivedLookYaw);
        }
      } else if (
        arrivedWp.poiKind &&
        arrivedWp.poiKind !== 'chat' &&
        this.dwellCooldown <= 0 &&
        this.startleTimer <= 0 &&
        rainAmount < 0.65
      ) {
        const triggerChance = this.computeRolePoiChance(arrivedWp.poiKind, timeOfDay);
        if (Math.random() < triggerChance) {
          this.beginRoleDwell(arrivedWp.poiKind, arrivedLookYaw);
        }
      } else if (arrivedWp.nextCrosswalkAxis && this.startleTimer <= 0) {
        this.crosswalkCheckTimer = 0.55 + Math.random() * 0.35;
        this.crosswalkGreenDelay = 0.25 + Math.random() * 0.32;
      }
    }

    const activeFrom = wps[this.currentWpIdx];
    const goalX = this.detourActive ? this.detourX : this.safeWpX[this.nextWpIdx];
    const goalZ = this.detourActive ? this.detourZ : this.safeWpZ[this.nextWpIdx];
    const dxGoal = goalX - this.x;
    const dzGoal = goalZ - this.z;
    const goalDist = Math.hypot(dxGoal, dzGoal);
    const dirX = goalDist > 1e-4 ? dxGoal / goalDist : Math.sin(this.yaw);
    const dirZ = goalDist > 1e-4 ? dzGoal / goalDist : Math.cos(this.yaw);

    // 2. 信号機・横断歩道ルール（赤信号で即座に Idle 待機・青信号で一拍おいてスムーズ横断）
    let waitingForSignal = false;
    const crosswalkAxis = this.detourActive ? undefined : activeFrom.nextCrosswalkAxis;
    if (crosswalkAxis && trafficLights) {
      if (!this.inCrosswalk) {
        const distFromStart = Math.hypot(
          this.x - this.safeWpX[this.currentWpIdx],
          this.z - this.safeWpZ[this.currentWpIdx],
        );
        if (distFromStart < 1.35) {
          if (this.crosswalkCheckTimer > 0) {
            this.crosswalkCheckTimer = Math.max(0, this.crosswalkCheckTimer - dt);
            waitingForSignal = true;
          } else if (trafficLights.canPedestrianStartCrossing(crosswalkAxis)) {
            if (this.crosswalkGreenDelay > 0) {
              this.crosswalkGreenDelay = Math.max(0, this.crosswalkGreenDelay - dt);
              waitingForSignal = true;
            } else {
              this.inCrosswalk = true;
            }
          } else {
            this.crosswalkGreenDelay = 0.22 + Math.random() * 0.28;
            waitingForSignal = true;
          }
        } else {
          this.inCrosswalk = true;
        }
      }
    } else {
      this.inCrosswalk = false;
      this.crosswalkCheckTimer = 0;
    }

    // 3. 目的滞留ステート進行（自販機4段階購入・ウィンドウ鑑賞・スマホ確認・通話・公園休憩）
    let isDwelling = false;
    if (this.dwellDuration > 0) {
      this.dwellTimer += dt;
      if (
        this.activity === 'vending_buy' &&
        !this.vendingBoughtThisVisit &&
        this.dwellTimer >= 4.4
      ) {
        // 取り出し完了後にテイクアウトドリンクを持って歩き出す演出（任意55%確率）
        this.vendingBoughtThisVisit = true;
        if (Math.random() < 0.62) {
          this.boughtDrinkTimer = 28.0 + Math.random() * 14.0;
        }
      }

      if (this.dwellTimer >= this.dwellDuration || rainAmount > 0.72) {
        this.dwellDuration = 0;
        this.dwellTimer = 0;
        this.vendingBoughtThisVisit = false;
      } else {
        isDwelling = true;
      }
    }

    // スタック後の自然な小休止（方向転換して別ウェイポイントへ向かう）
    if (this.stuckPauseTimer > 0) {
      this.stuckPauseTimer = Math.max(0, this.stuckPauseTimer - dt);
    }

    // 通話・歩きスマホの自然な混在タイマー
    if (this.config.role === 'caller' && !isDwelling && rainAmount < 0.35) {
      this.walkingCallTimer -= dt;
      if (this.walkingCallTimer <= -6.5) {
        this.walkingCallTimer = 6.5 + Math.random() * 7.5;
      }
    } else if (rainAmount >= 0.35) {
      this.walkingCallTimer = -1;
    }

    if (
      (this.config.role === 'commuter' ||
        this.config.role === 'shopper' ||
        this.config.role === 'caller') &&
      !isDwelling &&
      !this.inCrosswalk &&
      rainAmount < 0.30
    ) {
      this.phoneWalkTimer -= dt;
      if (this.phoneWalkTimer <= -5.2) {
        this.phoneWalkTimer = 10.0 + Math.random() * 12.0;
      }
    } else if (rainAmount >= 0.30) {
      this.phoneWalkTimer = 4.0;
    }

    // 4. ロール・時間帯・雨天に応じた巡航速度
    const naturalPaceWave =
      1.0 + Math.sin(this.lifeTimeSec * 0.42 + this.pacePhaseOffset) * 0.055;
    // PHASE 5-WTH1: 小雨(0.34)では急ぎ足になりすぎず落ち着いた歩調を維持、本降り(>=0.58)で従来の急ぎ足へ
    const heavyRainPaceFactor =
      this.rainBehavior.kind === 'hurrying_wet'
        ? clamp((exposedRain - 0.42) / 0.42, 0, 1)
        : exposedRain;
    const rainBrisk =
      1.0 + (this.rainBehavior.rainSpeedMultiplier - 1.0) * heavyRainPaceFactor;
    const sunsetPace =
      timeOfDay === 'sunset' && this.config.role === 'commuter' ? 1.05 : 1.0;

    const wantsJog =
      this.config.role === 'jogger' &&
      !isDwelling &&
      !waitingForSignal &&
      !this.detourActive &&
      exposedRain < 0.45 &&
      this.startleTimer <= 0;

    const isWalkingPhoneCheck =
      !wantsJog &&
      !isDwelling &&
      !waitingForSignal &&
      !this.inCrosswalk &&
      this.walkingCallTimer <= 0 &&
      this.phoneWalkTimer < 0 &&
      rainAmount < 0.30 &&
      this.startleTimer <= 0;

    const baseCruise = wantsJog
      ? this.cruiseJogSpeedMs
      : isWalkingPhoneCheck
        ? this.cruiseWalkSpeedMs * 0.78
        : this.cruiseWalkSpeedMs;
    const effectiveCruise = baseCruise * naturalPaceWave * rainBrisk * sunsetPace;

    let desiredSpeed =
      waitingForSignal || isDwelling || this.stuckPauseTimer > 0
        ? 0
        : this.inCrosswalk
          ? Math.max(effectiveCruise * 1.14, 1.44)
          : effectiveCruise;

    let rawAvoidX = 0;
    let rawAvoidZ = 0;
    let blockedByVehicle = false;
    let blockedByHuman = false;

    // 驚き回避（歩道側へ軽く身を引いて振り返る）
    if (this.startleTimer > 0) {
      this.startleTimer = Math.max(0, this.startleTimer - dt);
      if (this.startleTimer > 0.48) {
        desiredSpeed = this.cruiseWalkSpeedMs * 1.32;
        rawAvoidX += this.startleDirX * 1.9;
        rawAvoidZ += this.startleDirZ * 1.9;
      } else {
        desiredSpeed = 0;
      }
    }

    // 5. PHASE 5-NPC2: 軽量 2D 空間ハッシュグリッドによる前方静的障害物回避（1.4〜2.2m）
    let preferredOpenSide = 0;
    if (desiredSpeed > 0.05 && this.startleTimer <= 0) {
      const lookAhead = wantsJog ? 2.2 : 1.75;
      spatialGrid.evaluateForwardAvoidance(
        this.x,
        this.z,
        dirX,
        dirZ,
        this.pedRadius,
        lookAhead,
        _avoidScratch,
      );
      if (
        Math.abs(_avoidScratch.steerX) > 1e-4 ||
        Math.abs(_avoidScratch.steerZ) > 1e-4
      ) {
        rawAvoidX += _avoidScratch.steerX;
        rawAvoidZ += _avoidScratch.steerZ;
        preferredOpenSide = _avoidScratch.openSide;
        desiredSpeed *= _avoidScratch.speedFactor;
      }
    }

    // 6. 車両・プレイヤー・他住民回避（近傍または横断中は精密チェック）
    if (isNearPlayer || this.inCrosswalk) {
      for (let i = 0; i < vehicleObstacles.length; i += 1) {
        const veh = vehicleObstacles[i];
        const rx = veh.x - this.x;
        const rz = veh.z - this.z;
        const maxR = Math.hypot(veh.halfW, veh.halfD) + VEHICLE_STOP_DIST + 1.0;
        if (rx * rx + rz * rz > maxR * maxR) continue;

        const vCos = Math.cos(veh.yaw);
        const vSin = Math.sin(veh.yaw);
        const localX = -rx * vCos + rz * vSin;
        const localZ = -rx * vSin - rz * vCos;
        const outX = Math.max(0, Math.abs(localX) - (veh.halfW + this.pedRadius));
        const outZ = Math.max(0, Math.abs(localZ) - (veh.halfD + this.pedRadius));
        const surfaceDist = Math.hypot(outX, outZ);

        const fwdDot = rx * dirX + rz * dirZ;
        if (surfaceDist < 1.35 && fwdDot > -0.35) {
          desiredSpeed = 0;
          blockedByVehicle = true;
          break;
        }
        if (surfaceDist < VEHICLE_STOP_DIST && fwdDot > 0.15) {
          // 駐車車両や停車車両の横を滑らかにかわすステアも加算
          const leftX = dirZ;
          const leftZ = -dirX;
          const sideSign = rx * leftX + rz * leftZ >= 0 ? -1 : 1;
          const weight = (VEHICLE_STOP_DIST - surfaceDist) / VEHICLE_STOP_DIST;
          rawAvoidX += leftX * sideSign * weight * 1.15;
          rawAvoidZ += leftZ * sideSign * weight * 1.15;
          const ratio = Math.max(
            0.2,
            (surfaceDist - 1.1) / (VEHICLE_STOP_DIST - 1.1),
          );
          desiredSpeed = Math.min(desiredSpeed, effectiveCruise * ratio);
        }
      }

      // 徒歩プレイヤーへの自然な譲り回避（過剰に暴れず歩道側へすっと避ける）
      if (playerPos && desiredSpeed > 0 && this.startleTimer <= 0) {
        const rx = playerPos.x - this.x;
        const rz = playerPos.z - this.z;
        const dist = Math.hypot(rx, rz);
        if (dist < HUMAN_AVOID_DIST + 0.35 && dist > 1e-4) {
          const fwdDot = (rx * dirX + rz * dirZ) / dist;
          if (fwdDot > 0.12) {
            if (dist < HUMAN_STOP_DIST) {
              desiredSpeed = 0;
              blockedByHuman = true;
            } else {
              const weight = (HUMAN_AVOID_DIST + 0.35 - dist) / (HUMAN_AVOID_DIST + 0.35);
              const leftX = dirZ;
              const leftZ = -dirX;
              const sideSign = rx * leftX + rz * leftZ >= 0 ? -1 : 1;
              rawAvoidX += leftX * sideSign * weight * 1.15;
              rawAvoidZ += leftZ * sideSign * weight * 1.15;
              desiredSpeed = Math.min(desiredSpeed, effectiveCruise * 0.74);
            }
          }
        }
      }

      if (desiredSpeed > 0 && this.startleTimer <= 0) {
        const leftX = dirZ;
        const leftZ = -dirX;
        const stopDist = this.stuckState.lateralSteerActive ? 0.56 : HUMAN_STOP_DIST;
        const canHardStopForNpc = this.stuckState.npcCollisionRelaxTimer <= 0;
        for (let i = 0; i < allCitizens.length; i += 1) {
          const other = allCitizens[i];
          if (
            other === this ||
            other.isNightDormant ||
            other.isNpcCollisionRelaxed()
          ) {
            continue;
          }
          const rx = other.x - this.x;
          const rz = other.z - this.z;
          const distSq = rx * rx + rz * rz;
          if (distSq >= HUMAN_AVOID_DIST * HUMAN_AVOID_DIST || distSq < 1e-6) {
            continue;
          }
          const dist = Math.sqrt(distSq);
          const fwdDot = (rx * dirX + rz * dirZ) / dist;
          if (fwdDot > 0.18) {
            const latDist = Math.abs(rx * leftX + rz * leftZ);
            if (
              canHardStopForNpc &&
              fwdDot > 0.45 &&
              latDist < 0.60 &&
              dist < stopDist
            ) {
              desiredSpeed = 0;
              blockedByHuman = true;
              break;
            }
            const weight = (HUMAN_AVOID_DIST - dist) / HUMAN_AVOID_DIST;
            const sideSign = rx * leftX + rz * leftZ >= 0 ? -1 : 1;
            rawAvoidX += leftX * sideSign * weight * 0.85;
            rawAvoidZ += leftZ * sideSign * weight * 0.85;
            desiredSpeed = Math.min(desiredSpeed, effectiveCruise * 0.84);
          }
        }
      }
    }

    // PHASE 3-B1: 赤信号の横断歩道手前で前方に他のNPCが待機している後続NPCは静かに赤信号待機へ
    if (
      !waitingForSignal &&
      !this.inCrosswalk &&
      !this.detourActive &&
      trafficLights &&
      wps.length > 0
    ) {
      const upcomingWp = wps[this.nextWpIdx];
      if (
        upcomingWp.nextCrosswalkAxis &&
        !trafficLights.canPedestrianStartCrossing(upcomingWp.nextCrosswalkAxis) &&
        distToWp <= 2.35 &&
        blockedByHuman
      ) {
        waitingForSignal = true;
        desiredSpeed = 0;
      }
    }

    // PHASE 3-B1: 1.5s 以上の停滞時は横方向へ軽く回避ステアを掛けてすれ違いを促す
    if (
      this.stuckState.lateralSteerActive &&
      !waitingForSignal &&
      !isDwelling &&
      !blockedByVehicle &&
      this.startleTimer <= 0 &&
      this.stuckPauseTimer <= 0
    ) {
      const leftX = dirZ;
      const leftZ = -dirX;
      let steerSide = this.stuckState.lateralSteerSign;
      if (blockedByHuman && desiredSpeed < effectiveCruise * 0.55) {
        const sideProbeX = this.x + leftX * steerSide * 0.65;
        const sideProbeZ = this.z + leftZ * steerSide * 0.65;
        if (
          spatialGrid.isPointClearFast(
            sideProbeX,
            sideProbeZ,
            this.pedRadius + 0.06,
          )
        ) {
          desiredSpeed = Math.max(desiredSpeed, effectiveCruise * 0.58);
        } else {
          steerSide = -steerSide;
          this.stuckState.lateralSteerSign = steerSide;
        }
      }
      rawAvoidX += leftX * steerSide * 1.15;
      rawAvoidZ += leftZ * steerSide * 1.15;
    }

    // 7. ステアリング平滑化＆旋回角速度制限付き移動（ガクガク首振りゼロ）
    const steerLerp = 1 - Math.exp(-dt * 7.5);
    this.smoothSteerX += (rawAvoidX - this.smoothSteerX) * steerLerp;
    this.smoothSteerZ += (rawAvoidZ - this.smoothSteerZ) * steerLerp;

    const decel =
      blockedByVehicle || blockedByHuman || waitingForSignal ? 18.0 : 7.5;
    const accel = desiredSpeed > this.currentSpeed ? 3.6 : decel;
    if (this.currentSpeed < desiredSpeed) {
      this.currentSpeed = Math.min(desiredSpeed, this.currentSpeed + accel * dt);
    } else {
      this.currentSpeed = Math.max(desiredSpeed, this.currentSpeed - accel * dt);
    }

    let moveX = this.startleTimer > 0.48 ? rawAvoidX : dirX + this.smoothSteerX;
    let moveZ = this.startleTimer > 0.48 ? rawAvoidZ : dirZ + this.smoothSteerZ;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 1e-4) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    if (this.currentSpeed > 0.02) {
      const nextX = this.x + moveX * this.currentSpeed * dt;
      const nextZ = this.z + moveZ * this.currentSpeed * dt;
      const resolved = this.collisionWorld.resolveHorizontalCollision(
        nextX,
        this.y,
        nextZ,
        this.pedRadius,
        this.heightMeters,
      );
      this.x = resolved.x;
      this.z = resolved.z;

      const targetYaw = Math.atan2(moveX, moveZ);
      this.yaw = moveAngleToward(this.yaw, targetYaw, MAX_TURN_RATE_RAD_S * dt);
    } else if (this.startleTimer > 0) {
      this.yaw = moveAngleToward(this.yaw, this.startleLookYaw, 6.0 * dt);
    } else if (isDwelling) {
      this.yaw = moveAngleToward(this.yaw, this.dwellLookYaw, 3.8 * dt);
    } else if (waitingForSignal) {
      const targetYaw = Math.atan2(dirX, dirZ);
      this.yaw = moveAngleToward(this.yaw, targetYaw, 4.2 * dt);
    } else if (this.stuckPauseTimer > 0) {
      const targetYaw = Math.atan2(dirX, dirZ);
      this.yaw = moveAngleToward(this.yaw, targetYaw, 3.4 * dt);
    }

    // 8. 近傍のめり込み防止分離（ベンチ着座中・一時衝突緩和中の個体は押さない）
    if (isNearPlayer) {
      const minHumanSep = this.pedRadius * 2.08;
      if (playerPos) {
        const dx = this.x - playerPos.x;
        const dz = this.z - playerPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minHumanSep * minHumanSep && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = minHumanSep - d;
          const sepRes = this.collisionWorld.resolveHorizontalCollision(
            this.x + (dx / d) * push,
            this.y,
            this.z + (dz / d) * push,
            this.pedRadius,
            this.heightMeters,
          );
          this.x = sepRes.x;
          this.z = sepRes.z;
        }
      }
      if (this.stuckState.npcCollisionRelaxTimer <= 0) {
        for (let i = 0; i < allCitizens.length; i += 1) {
          const other = allCitizens[i];
          if (
            other === this ||
            other.isNightDormant ||
            other.isSeatedOnBench() ||
            other.isNpcCollisionRelaxed()
          ) {
            continue;
          }
          const dx = this.x - other.x;
          const dz = this.z - other.z;
          const dSq = dx * dx + dz * dz;
          const sep = (this.pedRadius + other.pedRadius) * 1.04;
          if (dSq < sep * sep && dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const push = (sep - d) * 0.5;
            this.x += (dx / d) * push;
            this.z += (dz / d) * push;
          }
        }
      }
    }

    // 9. 衝突解決・押し出し後の実変位から実測速度を厳密計測（押し戻しによる足踏みを遮断）
    const suppressPassivePush =
      waitingForSignal ||
      isDwelling ||
      (blockedByVehicle && desiredSpeed < 0.05) ||
      (blockedByHuman && desiredSpeed < 0.05) ||
      this.stuckPauseTimer > 0;
    this.updateActualSpeed(dt, prevX, prevZ, suppressPassivePush);

    // 10. PHASE 3-B1: 1.5s 横回避ステア → 3.0s 以降 2.0s 一時 NPC 衝突緩和安全弁
    const wantsToAdvance =
      !waitingForSignal &&
      !isDwelling &&
      !blockedByVehicle &&
      this.startleTimer <= 0 &&
      this.stuckPauseTimer <= 0;
    stepStuckSafetyValve(
      this.stuckState,
      dt,
      this.x,
      this.z,
      wantsToAdvance,
      blockedByHuman,
      preferredOpenSide,
      _stuckOutScratch,
    );
    if (_stuckOutScratch.staticHardStuck) {
      this.handleStuckRecovery(spatialGrid, dirX, dirZ, preferredOpenSide);
    }

    // 11. 地面高さ追従（歩道 0.12 <-> 車道/公園 0.0）
    const groundY = this.collisionWorld.getGroundHeight(this.x, this.z);
    this.y += (groundY - this.y) * Math.min(1, dt * 14.0);
    if (Math.abs(this.y - groundY) < 0.002) {
      this.y = groundY;
    }

    // 12. 現在アクティビティ確定＆雨天/視線/持ち物ブレンド更新
    if (this.startleTimer > 0) {
      this.activity = 'startle';
    } else if (waitingForSignal) {
      this.activity = 'crosswalk_wait';
    } else if (!isDwelling) {
      if (wantsJog && this.actualSpeed > 1.75) {
        this.activity = 'jog';
      } else if (
        this.config.role === 'caller' &&
        this.walkingCallTimer > 0 &&
        this.rainGearBlend < 0.1
      ) {
        this.activity = 'phone_call_walk';
      } else if (isWalkingPhoneCheck && this.rainGearBlend < 0.1) {
        this.activity = 'phone_walk_check';
      } else {
        this.activity = 'walk';
      }
    }

    this.startleHopY =
      this.startleTimer > 0.78
        ? Math.sin(((1.05 - this.startleTimer) / 0.27) * Math.PI) * 0.06
        : 0;

    this.updateRainState(dt, rainAmount, !underRoofNow);
    this.updateExpressionBlends(dt, playerPos, isNearPlayer);
  }

  private updateActualSpeed(
    dt: number,
    prevX: number,
    prevZ: number,
    suppressPassivePush: boolean,
  ): void {
    this.actualSpeed = updateRealSpeedTracker(
      this.speedTracker,
      dt,
      this.x - prevX,
      this.z - prevZ,
      suppressPassivePush,
    );
  }

  private handleStuckRecovery(
    spatialGrid: PedestrianSpatialGrid,
    dirX: number,
    dirZ: number,
    preferredOpenSide: number,
  ): void {
    resetStuckAnchor(this.stuckState, this.x, this.z);
    this.stuckCount += 1;
    this.stuckCooldownTimer = 4.5;
    this.currentSpeed = 0;

    if (this.stuckCount === 1 && !this.detourActive) {
      // 1回目：空間グリッド上の開けた横方向へ迂回ウェイポイントを生成して自然に回避
      const found = spatialGrid.findDetourPoint(
        this.x,
        this.z,
        dirX,
        dirZ,
        this.pedRadius,
        preferredOpenSide,
        _safePtScratch,
      );
      if (found) {
        this.detourActive = true;
        this.detourX = _safePtScratch.x;
        this.detourZ = _safePtScratch.z;
        this.detourTimer = 3.2;
        return;
      }
    }

    // 2回目または迂回不可：自然に立ち止まって方向転換→次の開けたウェイポイントへ再ルーティング
    this.detourActive = false;
    this.stuckPauseTimer = 0.55;
    this.stuckCount = 0;
    const len = this.config.waypoints.length;
    if (len > 1) {
      this.currentWpIdx = this.nextWpIdx;
      this.nextWpIdx = (this.nextWpIdx + 1) % len;
    }
  }

  private enterChatSpot(): void {
    this.chatSubPhase = 'wait_partner';
    this.chatTimer = 0;
    this.chatDuration = 17.0 + Math.random() * 11.0;
    this.chatTurnTimer = 3.4 + Math.random() * 2.0;
    this.currentSpeed = 0;
    this.activity = 'chat_pair';
    this.dwellLookYaw = Math.atan2(
      this.safeChatPartnerX - this.x,
      this.safeChatPartnerZ - this.z,
    );

    if (this.chatPartner && this.chatPartner.chatSubPhase === 'wait_partner') {
      // 2人揃ったら立ち話スタート！
      const sharedDur = 17.0 + Math.random() * 10.0;
      const sharedTurn = 3.5 + Math.random() * 1.8;
      this.chatSubPhase = 'chatting';
      this.chatPartner.chatSubPhase = 'chatting';
      this.chatTimer = 0;
      this.chatPartner.chatTimer = 0;
      this.chatDuration = sharedDur;
      this.chatPartner.chatDuration = sharedDur;
      this.chatTurnTimer = sharedTurn;
      this.chatPartner.chatTurnTimer = sharedTurn;
      const amFirst = this.config.chatPair?.initialSpeaker ?? true;
      this.chatIsSpeaker = amFirst;
      this.chatPartner.chatIsSpeaker = !amFirst;
    }
  }

  private updateChatLifecycle(dt: number, rainAmount: number): boolean {
    const partner = this.chatPartner;
    if (!partner || partner.isNightDormant || rainAmount > 0.62) {
      this.chatSubPhase = 'none';
      this.chatCooldown = 14.0;
      return false;
    }

    this.currentSpeed = 0;
    this.activity = 'chat_pair';
    const lookToPartner = Math.atan2(partner.x - this.x, partner.z - this.z);
    this.dwellLookYaw = lookToPartner;
    this.yaw = moveAngleToward(this.yaw, lookToPartner, 3.8 * dt);

    const groundY = this.collisionWorld.getGroundHeight(this.x, this.z);
    this.y += (groundY - this.y) * Math.min(1, dt * 12.0);

    if (this.chatSubPhase === 'wait_partner') {
      this.chatTimer += dt;
      // パートナーがすぐ近くに来て会話待ちになったかチェック
      const dPartner = Math.hypot(partner.x - this.x, partner.z - this.z);
      if (dPartner < 2.2 && (partner.chatSubPhase === 'wait_partner' || partner.chatSubPhase === 'chatting')) {
        this.chatSubPhase = 'chatting';
        partner.chatSubPhase = 'chatting';
        this.chatTimer = 0;
        partner.chatTimer = 0;
        const amFirst = this.config.chatPair?.initialSpeaker ?? true;
        this.chatIsSpeaker = amFirst;
        partner.chatIsSpeaker = !amFirst;
      } else if (this.chatTimer > 12.0) {
        // パートナーが遠い場合は待ち合わせ小休止を切り上げて散歩へ
        this.chatSubPhase = 'none';
        this.chatCooldown = 16.0;
        return false;
      }
      return true;
    }

    if (this.chatSubPhase === 'chatting') {
      this.chatTimer += dt;
      // 初期話し手側がターン切替マスターとなり、3.5〜5.2秒ごとに話し手・聞き手を交代
      if (this.config.chatPair?.initialSpeaker) {
        this.chatTurnTimer -= dt;
        if (this.chatTurnTimer <= 0) {
          this.chatIsSpeaker = !this.chatIsSpeaker;
          partner.chatIsSpeaker = !this.chatIsSpeaker;
          this.chatTurnTimer = 3.5 + Math.random() * 1.9;
        }
      }

      if (this.chatTimer >= this.chatDuration) {
        this.chatSubPhase = 'farewell';
        this.chatTimer = 0;
        if (partner.chatSubPhase === 'chatting') {
          partner.chatSubPhase = 'farewell';
          partner.chatTimer = 0;
        }
      }
      return true;
    }

    // farewell: 0.90秒軽く会釈して解散・散策へ出発
    this.chatTimer += dt;
    if (this.chatTimer >= 0.90) {
      this.chatSubPhase = 'none';
      this.chatTimer = 0;
      this.chatCooldown = 22.0 + Math.random() * 14.0;
      this.dwellCooldown = 6.0;
      return false;
    }
    return true;
  }

  private updateBenchLifecycle(
    dt: number,
    benchManager: BenchOccupancyManager,
    spatialGrid: PedestrianSpatialGrid,
    vehicleObstacles: readonly TrafficObstacle[],
    allCitizens: readonly CitizenSimAgent[],
    playerPos: THREE.Vector3 | null,
    rainAmount: number,
    underRoofNow: boolean,
    isNearPlayer: boolean,
  ): boolean {
    const seat = this.reservedBench;
    if (!seat) {
      this.benchSubPhase = 'none';
      return false;
    }

    const abortBench = (): boolean => {
      benchManager.release(this.config.id);
      this.reservedBench = null;
      this.benchSubPhase = 'none';
      this.benchPhaseTimer = 0;
      this.dwellCooldown = 12.0;
      this.torsoPitchCur = 0;
      this.torsoYawCur = 0;
      if (this.activity === 'bench_sit') {
        this.activity = 'walk';
      }
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      resetStuckAnchor(this.stuckState, this.x, this.z);
      return false;
    };

    const heavyRain = !underRoofNow && rainAmount > 0.55;
    if (benchManager.isOccupiedByPlayer(seat.bench.id)) {
      if (this.benchSubPhase === 'seated' || this.benchSubPhase === 'sit_down') {
        this.benchSubPhase = 'stand_up';
        this.benchPhaseTimer = 0;
        this.benchFromX = this.x;
        this.benchFromZ = this.z;
      } else if (this.benchSubPhase !== 'stand_up') {
        return abortBench();
      }
    }

    if (this.benchSubPhase === 'approach') {
      this.benchPhaseTimer += dt;
      if (heavyRain || this.benchPhaseTimer > 12.0) {
        return abortBench();
      }
      const dx = seat.approachX - this.x;
      const dz = seat.approachZ - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.42) {
        this.benchSubPhase = 'turn';
        this.benchPhaseTimer = 0;
        this.currentSpeed = 0;
        this.activity = 'bench_sit';
        return true;
      }

      const dirX = dx / Math.max(1e-4, dist);
      const dirZ = dz / Math.max(1e-4, dist);
      spatialGrid.evaluateForwardAvoidance(
        this.x,
        this.z,
        dirX,
        dirZ,
        this.pedRadius,
        1.5,
        _avoidScratch,
        seat.bench.id,
      );

      let moveX = dirX + _avoidScratch.steerX * 0.7;
      let moveZ = dirZ + _avoidScratch.steerZ * 0.7;
      const mLen = Math.hypot(moveX, moveZ);
      if (mLen > 1e-4) {
        moveX /= mLen;
        moveZ /= mLen;
      }

      let spd = this.cruiseWalkSpeedMs * Math.min(1, Math.max(0.45, dist / 1.1));
      if (isNearPlayer && playerPos) {
        const pd = Math.hypot(playerPos.x - this.x, playerPos.z - this.z);
        if (pd < HUMAN_STOP_DIST) spd = 0;
      }
      // 未使用引数警告回避用の近傍車両配慮
      for (let i = 0; i < vehicleObstacles.length && spd > 0; i += 1) {
        const v = vehicleObstacles[i];
        const vdSq = (v.x - this.x) * (v.x - this.x) + (v.z - this.z) * (v.z - this.z);
        if (vdSq < 2.2 * 2.2) spd = 0;
      }
      for (let i = 0; i < allCitizens.length && spd > 0; i += 1) {
        const o = allCitizens[i];
        if (o === this || o.isNightDormant || o.isSeatedOnBench()) continue;
        const odSq = (o.x - this.x) * (o.x - this.x) + (o.z - this.z) * (o.z - this.z);
        if (odSq < HUMAN_STOP_DIST * HUMAN_STOP_DIST) spd *= 0.4;
      }

      this.currentSpeed = spd;
      if (spd > 0.02) {
        const res = this.collisionWorld.resolveHorizontalCollision(
          this.x + moveX * spd * dt,
          this.y,
          this.z + moveZ * spd * dt,
          this.pedRadius,
          this.heightMeters,
        );
        this.x = res.x;
        this.z = res.z;
        this.yaw = moveAngleToward(this.yaw, Math.atan2(moveX, moveZ), MAX_TURN_RATE_RAD_S * dt);
      }
      const gy = this.collisionWorld.getGroundHeight(this.x, this.z);
      this.y += (gy - this.y) * Math.min(1, dt * 14.0);
      this.activity = 'walk';
      return true;
    }

    if (this.benchSubPhase === 'turn') {
      this.benchPhaseTimer += dt;
      this.currentSpeed = 0;
      this.activity = 'bench_sit';
      this.yaw = moveAngleToward(this.yaw, seat.facingYaw, 4.4 * dt);
      const yawErr = Math.abs(normalizeAngle(seat.facingYaw - this.yaw));
      if (yawErr < 0.08 || this.benchPhaseTimer > 0.95) {
        this.yaw = seat.facingYaw;
        this.benchSubPhase = 'sit_down';
        this.benchPhaseTimer = 0;
        this.benchFromX = this.x;
        this.benchFromZ = this.z;
      }
      return true;
    }

    if (this.benchSubPhase === 'sit_down') {
      this.benchPhaseTimer += dt;
      this.currentSpeed = 0;
      this.activity = 'bench_sit';
      const t = clamp(this.benchPhaseTimer / 0.55, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      this.x = this.benchFromX + (seat.seatX - this.benchFromX) * smooth;
      this.z = this.benchFromZ + (seat.seatZ - this.benchFromZ) * smooth;
      this.y = this.collisionWorld.getGroundHeight(seat.bench.x, seat.bench.z);
      this.yaw = seat.facingYaw;
      if (t >= 1) {
        this.benchSubPhase = 'seated';
        this.benchPhaseTimer = 0;
      }
      return true;
    }

    if (this.benchSubPhase === 'seated') {
      this.benchPhaseTimer += dt;
      this.currentSpeed = 0;
      this.activity = 'bench_sit';
      this.x = seat.seatX;
      this.z = seat.seatZ;
      this.y = this.collisionWorld.getGroundHeight(seat.bench.x, seat.bench.z);
      this.yaw = seat.facingYaw;
      if (this.benchPhaseTimer >= this.benchSitTargetSec || heavyRain) {
        this.benchSubPhase = 'stand_up';
        this.benchPhaseTimer = 0;
        this.benchFromX = this.x;
        this.benchFromZ = this.z;
      }
      return true;
    }

    // stand_up: ベンチから自然に立ち上がって前方歩道へ一歩出る
    this.benchPhaseTimer += dt;
    this.currentSpeed = 0;
    this.activity = 'bench_sit';
    const t = clamp(this.benchPhaseTimer / 0.50, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    this.x = this.benchFromX + (seat.approachX - this.benchFromX) * smooth;
    this.z = this.benchFromZ + (seat.approachZ - this.benchFromZ) * smooth;
    this.y = this.collisionWorld.getGroundHeight(this.x, this.z);
    this.yaw = seat.facingYaw;
    if (t >= 1) {
      benchManager.release(this.config.id);
      this.reservedBench = null;
      this.benchSubPhase = 'none';
      this.benchPhaseTimer = 0;
      this.dwellCooldown = 16.0 + Math.random() * 10.0;
      this.torsoPitchCur = 0;
      this.torsoYawCur = 0;
      this.activity = 'walk';
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      resetStuckAnchor(this.stuckState, this.x, this.z);
      return true;
    }
    return true;
  }

  private computeRolePoiChance(
    poiKind: NonNullable<PedestrianConfig['waypoints'][number]['poiKind']>,
    timeOfDay: TimeOfDayMode,
  ): number {
    switch (this.config.role) {
      case 'commuter':
        if (poiKind === 'vending') return 0.62;
        if (poiKind === 'bench') return 0.48;
        if (poiKind === 'meeting') return 0.55;
        return 0.28;
      case 'shopper':
        if (poiKind === 'shop') return 0.78;
        if (poiKind === 'vending') return 0.58;
        return 0.42;
      case 'park_visitor':
        if (poiKind === 'bench') return timeOfDay === 'sunset' ? 0.86 : 0.78;
        if (poiKind === 'scenic') return 0.68;
        if (poiKind === 'vending') return 0.60;
        return 0.45;
      case 'caller':
        if (poiKind === 'meeting' || poiKind === 'plaza') return 0.80;
        if (poiKind === 'bench') return 0.65;
        return 0.45;
      case 'jogger':
        if (poiKind === 'cooldown') return 0.62;
        return 0.15;
      case 'resident':
        if (poiKind === 'vending' || poiKind === 'shop' || poiKind === 'scenic') {
          return 0.60;
        }
        return 0.35;
    }
  }

  private beginRoleDwell(
    poiKind: NonNullable<PedestrianConfig['waypoints'][number]['poiKind']>,
    lookYaw: number,
  ): void {
    this.dwellTimer = 0;
    this.dwellLookYaw = lookYaw;
    this.vendingBoughtThisVisit = false;

    if (poiKind === 'vending') {
      // 自販機購入4段階（選ぶ 2.6s -> ボタン押し 1.1s -> 取り出し確認 1.1s -> 完了 0.6s）
      this.activity = 'vending_buy';
      this.dwellDuration = 5.4;
      this.dwellCooldown = 14.0 + Math.random() * 10.0;
      return;
    }

    switch (this.config.role) {
      case 'commuter':
        this.activity = 'phone_check';
        this.dwellDuration = 3.6 + Math.random() * 2.8;
        this.dwellCooldown = 14.0 + Math.random() * 10.0;
        break;
      case 'shopper':
        this.activity = poiKind === 'shop' ? 'window_shop' : 'phone_check';
        this.dwellDuration = 4.6 + Math.random() * 3.4;
        this.dwellCooldown = 11.0 + Math.random() * 8.0;
        break;
      case 'park_visitor':
        this.activity = 'park_rest';
        this.dwellDuration = 5.5 + Math.random() * 4.5;
        this.dwellCooldown = 10.0 + Math.random() * 8.0;
        break;
      case 'caller':
        this.activity = 'phone_call_stand';
        this.dwellDuration = 6.8 + Math.random() * 5.8;
        this.dwellCooldown = 9.0 + Math.random() * 7.0;
        break;
      case 'jogger':
        this.activity = 'jog_cooldown';
        this.dwellDuration = 4.2 + Math.random() * 3.0;
        this.dwellCooldown = 16.0 + Math.random() * 12.0;
        break;
      case 'resident':
        this.activity = poiKind === 'shop' ? 'window_shop' : 'phone_check';
        this.dwellDuration = 4.0 + Math.random() * 3.2;
        this.dwellCooldown = 13.0 + Math.random() * 9.0;
        break;
    }
  }

  private updateRainState(
    dt: number,
    rainAmount: number,
    isExposedToRain: boolean,
  ): void {
    const activeRain = isExposedToRain ? clamp(rainAmount, 0, 1) : 0;
    // PHASE 5-WTH1:
    // - 小雨(0.34): 傘担当(50%)は通常サイズで傘を差し、残り50%はカッパや過度な急ぎ足にせず落ち着いて歩く
    // - 本降り(1.0): 従来の傘50%・カッパ20〜25%・急ぎ足25〜30%を完全維持
    let targetGear = 0;
    if (this.rainBehavior.kind === 'umbrella') {
      targetGear = activeRain > 0.12 ? 1.0 : 0;
    } else if (this.rainBehavior.kind === 'raincoat') {
      targetGear = activeRain >= 0.58 ? 1.0 : 0;
    } else {
      targetGear = clamp((activeRain - 0.45) / 0.40, 0, 1);
    }

    const gearAlpha =
      1 - Math.exp(-dt * (targetGear > this.rainGearBlend ? 4.8 : 5.5));
    this.rainGearBlend += (targetGear - this.rainGearBlend) * gearAlpha;
    if (this.rainGearBlend < 0.002 && targetGear === 0) {
      this.rainGearBlend = 0;
    }

    const wetnessCap =
      this.rainBehavior.kind === 'hurrying_wet'
        ? 1.0
        : this.rainBehavior.kind === 'raincoat'
          ? 0.35
          : 0.28;
    const targetWet = activeRain * wetnessCap;
    const wetRate = targetWet > this.rainWetness ? 0.16 : 0.24;
    if (this.rainWetness < targetWet) {
      this.rainWetness = Math.min(targetWet, this.rainWetness + dt * wetRate);
    } else if (this.rainWetness > targetWet) {
      this.rainWetness = Math.max(targetWet, this.rainWetness - dt * wetRate);
    }
    if (this.rainWetness < 0.002 && targetWet === 0) {
      this.rainWetness = 0;
    }

    const heavyRainFactor = clamp((activeRain - 0.45) / 0.40, 0, 1);
    const targetLean =
      this.rainBehavior.kind === 'hurrying_wet' &&
      this.reactionKind === 'none' &&
      this.startleTimer <= 0 &&
      this.actualSpeed > 0.25
        ? heavyRainFactor * 0.085
        : 0;
    this.rainForwardLean +=
      (targetLean - this.rainForwardLean) * Math.min(1, dt * 6.0);
  }

  private updateExpressionBlends(
    dt: number,
    playerPos: THREE.Vector3 | null,
    isNearPlayer: boolean,
  ): void {
    const holdingUmbrella =
      this.rainBehavior.kind === 'umbrella' && this.rainGearBlend > 0.04;
    const hurryingInRain =
      this.rainBehavior.kind === 'hurrying_wet' && this.rainGearBlend > 0.04;

    let targetHeadYaw = 0;
    let targetHeadPitch = 0;
    let targetTorsoPitch = 0;
    let targetTorsoYaw = 0;
    let targetPhoneCall = 0;
    let targetPhoneCheck = 0;
    let targetVendingPress = 0;
    let targetChatGesture = 0;
    let targetCoffee = 0;

    // 待機中の自然なチラ見サイクル更新
    if (!this.speedTracker.isWalking) {
      this.idleGlanceTimer -= dt;
      if (this.idleGlanceTimer <= 0) {
        this.idleGlanceTimer = 2.4 + Math.random() * 3.2;
        const r = Math.random();
        if (r < 0.35) {
          this.idleGlanceTargetYaw = (Math.random() - 0.5) * 0.55;
          this.idleGlanceTargetPitch = (Math.random() - 0.5) * 0.12;
        } else if (r < 0.55 && !holdingUmbrella && !hurryingInRain) {
          this.idlePhonePeekTimer = 2.6 + Math.random() * 1.8;
          this.idleGlanceTargetYaw = 0;
          this.idleGlanceTargetPitch = 0.28;
        } else {
          this.idleGlanceTargetYaw = 0;
          this.idleGlanceTargetPitch = 0;
        }
      }
      if (this.idlePhonePeekTimer > 0) {
        this.idlePhonePeekTimer = Math.max(0, this.idlePhonePeekTimer - dt);
      }
    } else {
      this.idlePhonePeekTimer = 0;
    }

    if (this.playerTalkActive) {
      targetHeadYaw = clamp(
        normalizeAngle(this.playerTalkTargetYaw - this.yaw) * 0.85,
        -0.72,
        0.72,
      );
      targetHeadPitch = -0.02 + Math.sin(this.lifeTimeSec * 1.9 + this.pacePhaseOffset) * 0.035;
      targetTorsoYaw = Math.sin(this.lifeTimeSec * 0.9 + this.pacePhaseOffset) * 0.04;
      targetChatGesture = holdingUmbrella || hurryingInRain || this.isSeatedOnBench() ? 0 : 0.24;
    } else if (this.startleTimer > 0) {
      targetHeadYaw = clamp(
        normalizeAngle(this.startleLookYaw - this.yaw) * 0.72,
        -0.68,
        0.68,
      );
      targetHeadPitch = -0.10;
    } else if (this.activity === 'vending_buy') {
      // 自販機購入4段階のリアル所作
      const t = this.dwellTimer;
      if (t < 2.6) {
        // 商品を選ぶ：上下＆わずかに左右へ視線移動
        targetHeadYaw = Math.sin(t * 1.55) * 0.24;
        targetHeadPitch = -0.06 + Math.sin(t * 2.2) * 0.14;
      } else if (t < 3.7) {
        // ボタンを押す：右手前伸ばし＋ボタンへ視線
        targetHeadYaw = -0.06;
        targetHeadPitch = 0.06;
        targetVendingPress = 1.0;
      } else if (t < 4.8) {
        // 取り出し口を覗き込む軽い前傾
        targetTorsoPitch = 0.24;
        targetHeadPitch = 0.34;
        targetVendingPress = 0.15;
      } else {
        // まっすぐ戻って次へ
        targetHeadYaw = 0;
        targetHeadPitch = 0;
      }
    } else if (this.activity === 'bench_sit') {
      if (this.benchSubPhase === 'seated') {
        // ベンチ着座休憩：周囲をゆったり眺める／たまにスマホを確認
        const peekWave = Math.sin(this.benchPhaseTimer * 0.48 + this.benchPhonePeekPhase);
        if (peekWave > 0.58 && !holdingUmbrella && !hurryingInRain) {
          targetPhoneCheck = 0.92;
          targetHeadPitch = 0.30;
          targetHeadYaw = Math.sin(this.benchPhaseTimer * 0.9) * 0.08;
        } else {
          targetHeadYaw = Math.sin(this.benchPhaseTimer * 0.45 + this.pacePhaseOffset) * 0.36;
          targetHeadPitch = -0.04 + Math.cos(this.benchPhaseTimer * 0.32) * 0.06;
        }
        targetTorsoPitch = -0.05; // 背もたれへ軽く預けるリラックス姿勢
      }
    } else if (this.activity === 'chat_pair') {
      if (this.chatSubPhase === 'farewell') {
        // 解散前の自然な会釈・お辞儀
        const bowArc = Math.sin(clamp(this.chatTimer / 0.90, 0, 1) * Math.PI);
        targetTorsoPitch = 0.22 * bowArc;
        targetHeadPitch = 0.20 * bowArc;
      } else if (this.chatSubPhase === 'chatting') {
        if (this.chatIsSpeaker) {
          // 話し手：自然な軽い手振り＋わずかな体の向き調整
          targetChatGesture = holdingUmbrella || hurryingInRain ? 0 : 1.0;
          targetTorsoYaw = Math.sin(this.lifeTimeSec * 1.15 + this.pacePhaseOffset) * 0.09;
          targetHeadYaw = Math.sin(this.lifeTimeSec * 1.6 + this.pacePhaseOffset) * 0.10;
          targetHeadPitch = Math.sin(this.lifeTimeSec * 2.1) * 0.06;
        } else {
          // 聞き手：ゆったりとした頷き・相槌
          const nodCycle = Math.sin(this.lifeTimeSec * 2.4 + this.pacePhaseOffset);
          const nodPulse = nodCycle > 0.55 ? (nodCycle - 0.55) / 0.45 : 0;
          targetHeadPitch = nodPulse * 0.17;
          targetHeadYaw = Math.sin(this.lifeTimeSec * 0.75 + this.pacePhaseOffset) * 0.08;
        }
      } else {
        targetHeadYaw = this.idleGlanceTargetYaw;
        targetHeadPitch = this.idleGlanceTargetPitch;
      }
    } else if (this.activity === 'crosswalk_wait' || this.crosswalkCheckTimer > 0) {
      if (this.idlePhonePeekTimer > 0 && !holdingUmbrella && !hurryingInRain) {
        targetPhoneCheck = 0.9;
        targetHeadPitch = 0.32;
        targetHeadYaw = 0;
      } else {
        targetHeadYaw =
          Math.sin(this.lifeTimeSec * 1.85 + this.pacePhaseOffset) * 0.48;
        targetHeadPitch = 0.03;
      }
    } else if (
      (this.activity === 'phone_call_stand' || this.activity === 'phone_call_walk') &&
      !holdingUmbrella &&
      !hurryingInRain
    ) {
      targetHeadYaw = Math.sin(this.lifeTimeSec * 0.9 + this.pacePhaseOffset) * 0.14;
      targetHeadPitch = Math.sin(this.lifeTimeSec * 2.1 + this.pacePhaseOffset) * 0.06;
      targetPhoneCall = 1.0;
    } else if (
      (this.activity === 'phone_check' || this.activity === 'phone_walk_check') &&
      !holdingUmbrella &&
      !hurryingInRain
    ) {
      targetHeadYaw = Math.sin(this.lifeTimeSec * 0.8 + this.pacePhaseOffset) * 0.07;
      targetHeadPitch = this.activity === 'phone_walk_check' ? 0.28 : 0.34;
      targetPhoneCheck = 1.0;
    } else if (this.activity === 'window_shop') {
      targetHeadYaw = Math.sin(this.dwellTimer * 0.95) * 0.42;
      targetHeadPitch = -0.04 + Math.cos(this.dwellTimer * 0.72) * 0.07;
    } else if (this.activity === 'park_rest') {
      targetHeadYaw = Math.sin(this.dwellTimer * 0.75) * 0.36;
      targetHeadPitch = -0.05 + Math.cos(this.dwellTimer * 0.55) * 0.05;
    } else if (this.activity === 'jog_cooldown') {
      targetHeadYaw = Math.sin(this.dwellTimer * 0.9) * 0.22;
      targetHeadPitch = 0.12 + Math.sin(this.dwellTimer * 2.6) * 0.04;
      targetTorsoPitch = 0.08 + Math.sin(this.dwellTimer * 2.6) * 0.02;
    } else if (hurryingInRain) {
      targetHeadYaw = Math.sin(this.lifeTimeSec * 0.9 + this.pacePhaseOffset) * 0.08;
      targetHeadPitch = 0.15 * this.rainGearBlend;
    } else {
      if (!this.speedTracker.isWalking) {
        targetHeadYaw = this.idleGlanceTargetYaw;
        targetHeadPitch = this.idleGlanceTargetPitch;
        if (this.idlePhonePeekTimer > 0 && !holdingUmbrella && !hurryingInRain) {
          targetPhoneCheck = 0.88;
        }
      } else {
        targetHeadYaw = Math.sin(this.lifeTimeSec * 0.62 + this.pacePhaseOffset) * 0.12;
        targetHeadPitch = 0;
      }

      // 近くを通るプレイヤーへ軽く自然な視線を向ける
      if (isNearPlayer && playerPos) {
        const pdx = playerPos.x - this.x;
        const pdz = playerPos.z - this.z;
        const dSq = pdx * pdx + pdz * pdz;
        if (dSq > 0.55 && dSq < 4.5 * 4.5) {
          const toPlayerYaw = Math.atan2(pdx, pdz);
          const relYaw = normalizeAngle(toPlayerYaw - this.yaw);
          if (Math.abs(relYaw) < 1.15) {
            targetHeadYaw = clamp(relYaw * 0.55, -0.48, 0.48);
          }
        }
      }
    }

    // 公園散歩・休憩・自販機購入後のテイクアウトコーヒー保持
    if (
      (this.variation.accessories.defaultHandProp === 'coffee_cup' ||
        this.boughtDrinkTimer > 0) &&
      this.activity !== 'jog' &&
      this.activity !== 'startle' &&
      this.activity !== 'vending_buy' &&
      !this.isSeatedOnBench() &&
      !hurryingInRain
    ) {
      targetCoffee = 1.0;
    }

    const alpha = Math.min(1, dt * 6.0);
    this.headYawCur += (targetHeadYaw - this.headYawCur) * alpha;
    this.headPitchCur += (targetHeadPitch - this.headPitchCur) * alpha;
    this.torsoPitchCur += (targetTorsoPitch - this.torsoPitchCur) * alpha;
    this.torsoYawCur += (targetTorsoYaw - this.torsoYawCur) * alpha;
    this.phoneCallBlend += (targetPhoneCall - this.phoneCallBlend) * alpha;
    this.phoneCheckBlend += (targetPhoneCheck - this.phoneCheckBlend) * alpha;
    this.vendingPressBlend += (targetVendingPress - this.vendingPressBlend) * alpha;
    this.chatGestureBlend += (targetChatGesture - this.chatGestureBlend) * alpha;
    this.coffeeHoldBlend += (targetCoffee - this.coffeeHoldBlend) * alpha;
  }

  private updateImpactReaction(dt: number): void {
    this.reactionTimer += dt;
    const t = this.reactionTimer;
    const dur = Math.max(0.1, this.reactionDuration);

    const drag = Math.exp(-(this.reactionKind === 'tumble' ? 4.4 : 6.2) * dt);
    this.knockVelX *= drag;
    this.knockVelZ *= drag;

    if (Math.hypot(this.knockVelX, this.knockVelZ) > 0.03) {
      const resolved = this.collisionWorld.resolveHorizontalCollision(
        this.x + this.knockVelX * dt,
        this.y,
        this.z + this.knockVelZ * dt,
        this.pedRadius,
        this.heightMeters,
      );
      this.x = resolved.x;
      this.z = resolved.z;
    }

    const groundY = this.collisionWorld.getGroundHeight(this.x, this.z);
    this.y += (groundY - this.y) * Math.min(1, dt * 14.0);

    if (this.reactionKind === 'dodge') {
      const hopP = Math.min(1, t / 0.34);
      this.reactionHopY = Math.sin(hopP * Math.PI) * 0.24;
      const leanP = Math.min(1, t / dur);
      this.reactionTiltX = -Math.sin(leanP * Math.PI) * 0.28;
    } else {
      if (t < 0.38) {
        const p = t / 0.38;
        const easeOut = 1 - (1 - p) * (1 - p);
        this.reactionHopY = Math.sin(p * Math.PI) * 0.28 + easeOut * 0.16;
        this.reactionTiltX = -1.16 * easeOut;
      } else if (t < dur - 0.72) {
        this.reactionHopY = 0.16;
        this.reactionTiltX = -1.16;
      } else {
        const standP = Math.min(1, (t - (dur - 0.72)) / 0.72);
        const smooth = standP * standP * (3 - 2 * standP);
        this.reactionHopY = 0.16 * (1 - smooth);
        this.reactionTiltX = -1.16 * (1 - smooth);
      }
    }

    if (t >= dur) {
      this.reactionKind = 'none';
      this.activity = 'walk';
      this.reactionTimer = 0;
      this.reactionHopY = 0;
      this.reactionTiltX = 0;
      this.knockVelX = 0;
      this.knockVelZ = 0;
      this.currentSpeed = 0;
      this.actualSpeed = 0;
      resetRealSpeedTracker(this.speedTracker);
      resetStuckAnchor(this.stuckState, this.x, this.z);
    }
  }
}

// ===========================================================================
// 3D SkinnedMesh プール個体（最大 12 体共有・ゼロアロケーション再バインド対応）
// ===========================================================================

interface AtlasWardrobeUniformRefs {
  uPedMinY: { value: number };
  uPedHeight: { value: number };
  uPedTopColor: { value: THREE.Color };
  uPedBottomColor: { value: THREE.Color };
  uPedShoesColor: { value: THREE.Color };
  uPedHairColor: { value: THREE.Color };
  uPedStrengths: { value: THREE.Vector3 };
  uPedSkinLuma: { value: number };
  uPedRainWet: { value: number };
  uPedRaincoatBlend: { value: number };
  uPedRaincoatColor: { value: THREE.Color };
}

interface ClothTintUniformRefs {
  uClothTint: { value: THREE.Color };
  uClothStrength: { value: number };
  uClothRainWet: { value: number };
  uClothRaincoatBlend: { value: number };
  uClothRaincoatColor: { value: THREE.Color };
  uClothIsTop: { value: number };
}

type MaterialSlotRole =
  | 'hair'
  | 'top'
  | 'bottom'
  | 'shoes'
  | 'skin'
  | 'face_fixed'
  | 'atlas_body';

interface TrackedActorMaterial {
  mat: THREE.MeshStandardMaterial;
  slotRole: MaterialSlotRole;
  baseRoughness: number;
  baseEnvMapIntensity: number;
  clothUniforms?: ClothTintUniformRefs;
}

/**
 * メッシュノード名およびマテリアル名から安全に色替え対象（髪・上着・ズボン・靴）と
 * 保護対象（肌・目・口・まつ毛）を判別する。
 */
export function classifyNpcMeshMaterialRole(
  nodeName: string,
  matName: string,
  recolorMode: PedestrianModelSpec['recolorMode'],
): MaterialSlotRole {
  const n = nodeName.toLowerCase();
  const m = matName.toLowerCase();

  if (
    n.includes('eye') ||
    n.includes('lash') ||
    n.includes('brow') ||
    n.includes('mouth') ||
    m.includes('eye') ||
    m.includes('brow') ||
    m.includes('mouth')
  ) {
    return 'face_fixed';
  }

  if (recolorMode === 'none') {
    return 'face_fixed';
  }

  if (recolorMode === 'separated_meshes') {
    if (n.includes('hair') || m.includes('hair')) return 'hair';
    if (
      n.includes('shirt') ||
      n.includes('top') ||
      n.includes('jacket') ||
      n.includes('coat')
    ) {
      return 'top';
    }
    if (
      n.includes('pant') ||
      n.includes('short') ||
      n.includes('skirt') ||
      n.includes('bottom')
    ) {
      return 'bottom';
    }
    if (n.includes('sneaker') || n.includes('shoe') || n.includes('boot')) {
      return 'shoes';
    }
    return 'skin';
  }

  return 'atlas_body';
}

type ActiveClipKind = 'none' | 'idle' | 'walk' | 'run' | 'phone_call' | 'bench_sit';

/**
 * PHASE 5-NPC1 / 5-NPC2: プール管理されるリアル 3D Mixamo 人物アクター。
 * - `actualSpeed < 0.15 m/s` で強制的に `Idle` へクロスフェードし、歩行速度を `actualSpeed` に厳密同期。
 * - ジオメトリ・テクスチャはテンプレートと完全共有、`castShadow = false` 厳守。
 */
export class RealPedestrianActor {
  public readonly poolSlotIndex: number;
  public readonly spec: PedestrianModelSpec;
  public readonly root: THREE.Group;

  private readonly model: THREE.Object3D;
  private readonly rig: HumanoidBoneRig;
  private readonly accessories: PedestrianAccessoryRig;
  private readonly mixer: THREE.AnimationMixer;
  private readonly baseScaleFactor: number;
  private readonly baseMinYOffset: number;

  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly trackedMaterials: TrackedActorMaterial[] = [];
  private atlasUniforms: AtlasWardrobeUniformRefs | null = null;

  private idleAction: THREE.AnimationAction | null = null;
  private walkAction: THREE.AnimationAction | null = null;
  private runAction: THREE.AnimationAction | null = null;
  private phoneCallAction: THREE.AnimationAction | null = null;
  private benchSitAction: THREE.AnimationAction | null = null;
  private activeClipKind: ActiveClipKind = 'none';
  private readonly clipWeights = new Float32Array(CLIP_SLOT_COUNT);
  private lastProcMode: HumanoidProceduralMode | 'none' = 'none';
  private hasRetargetedClips = false;

  private boundCitizen: CitizenSimAgent | null = null;
  private procCyclePhase = 0;
  private readonly lodTracker = createNpcLodTracker();
  private lastRainSig = -1;

  constructor(
    poolSlotIndex: number,
    spec: PedestrianModelSpec,
    clonedModel: THREE.Object3D,
    baseScaleFactor: number,
    baseMinYOffset: number,
    rawMinY: number,
    rawHeight: number,
  ) {
    this.poolSlotIndex = poolSlotIndex;
    this.spec = spec;
    this.model = clonedModel;
    this.baseScaleFactor = baseScaleFactor;
    this.baseMinYOffset = baseMinYOffset;

    this.root = new THREE.Group();
    this.root.name = `NpcPool_${poolSlotIndex}_${spec.id}`;
    this.root.rotation.order = 'YXZ';
    this.root.visible = false;

    clonedModel.scale.setScalar(baseScaleFactor);
    clonedModel.position.set(0, baseMinYOffset, 0);
    this.root.add(clonedModel);

    this.prepareMaterials(clonedModel, rawMinY, rawHeight);

    this.rig = captureHumanoidRig(clonedModel);
    this.accessories = new PedestrianAccessoryRig(clonedModel);
    this.mixer = new THREE.AnimationMixer(clonedModel);
  }

  private prepareMaterials(
    clonedModel: THREE.Object3D,
    rawMinY: number,
    rawHeight: number,
  ): void {
    const safeHeight = Math.max(0.8, rawHeight);

    clonedModel.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.frustumCulled = false;
      }
      if (!(node instanceof THREE.Mesh)) return;
      node.castShadow = false;
      node.receiveShadow = true;

      const processMat = (origMat: THREE.Material): THREE.Material => {
        // PHASE 5-NPC4: 顔・目・まつ毛など色替え不要マテリアルは複製せず共有テンプレートをそのまま再利用
        if (origMat instanceof THREE.MeshStandardMaterial) {
          const preRole = classifyNpcMeshMaterialRole(
            node.name,
            origMat.name,
            this.spec.recolorMode,
          );
          if (preRole === 'face_fixed') {
            origMat.metalness = Math.min(origMat.metalness, 0.05);
            origMat.roughness = clamp(origMat.roughness, 0.62, 0.86);
            origMat.envMapIntensity = 0.80;
            const lower = (node.name + origMat.name).toLowerCase();
            if (lower.includes('lash')) {
              origMat.transparent = false;
              origMat.alphaTest = 0.35;
              origMat.depthWrite = true;
            }
            return origMat;
          }
        }

        const cloned = origMat.clone();
        this.ownedMaterials.push(cloned);
        if (!(cloned instanceof THREE.MeshStandardMaterial)) {
          return cloned;
        }

        const slotRole = classifyNpcMeshMaterialRole(
          node.name,
          cloned.name,
          this.spec.recolorMode,
        );

        cloned.metalness = Math.min(cloned.metalness, 0.05);
        cloned.roughness = clamp(cloned.roughness, 0.62, 0.86);
        cloned.envMapIntensity = 0.80;

        if (this.spec.id === 'ch29') {
          cloned.transparent = false;
          cloned.alphaTest = 0.42;
          cloned.depthWrite = true;
        } else if (this.spec.id === 'ch01') {
          cloned.transparent = false;
          cloned.alphaTest = 0;
          cloned.depthWrite = true;
        } else if (this.spec.id === 'ch42' && slotRole === 'hair') {
          cloned.transparent = false;
          cloned.alphaTest = 0.32;
          cloned.depthWrite = true;
          cloned.roughness = 0.72;
        }

        const baseRoughness = cloned.roughness;
        const baseEnvMapIntensity = cloned.envMapIntensity;

        if (slotRole === 'atlas_body') {
          const uniforms: AtlasWardrobeUniformRefs = {
            uPedMinY: { value: rawMinY },
            uPedHeight: { value: safeHeight },
            uPedTopColor: { value: new THREE.Color(0x3a404a) },
            uPedBottomColor: { value: new THREE.Color(0x262b33) },
            uPedShoesColor: { value: new THREE.Color(0x22201e) },
            uPedHairColor: { value: new THREE.Color(0x251d18) },
            uPedStrengths: { value: new THREE.Vector3(0.66, 0.70, 0.72) },
            uPedSkinLuma: { value: 1.0 },
            uPedRainWet: { value: 0.0 },
            uPedRaincoatBlend: { value: 0.0 },
            uPedRaincoatColor: { value: new THREE.Color(0xe8b824) },
          };
          this.atlasUniforms = uniforms;

          cloned.customProgramCacheKey = () => ATLAS_WARDROBE_SHADER_KEY;
          cloned.onBeforeCompile = (shader) => {
            shader.uniforms.uPedMinY = uniforms.uPedMinY;
            shader.uniforms.uPedHeight = uniforms.uPedHeight;
            shader.uniforms.uPedTopColor = uniforms.uPedTopColor;
            shader.uniforms.uPedBottomColor = uniforms.uPedBottomColor;
            shader.uniforms.uPedShoesColor = uniforms.uPedShoesColor;
            shader.uniforms.uPedHairColor = uniforms.uPedHairColor;
            shader.uniforms.uPedStrengths = uniforms.uPedStrengths;
            shader.uniforms.uPedSkinLuma = uniforms.uPedSkinLuma;
            shader.uniforms.uPedRainWet = uniforms.uPedRainWet;
            shader.uniforms.uPedRaincoatBlend = uniforms.uPedRaincoatBlend;
            shader.uniforms.uPedRaincoatColor = uniforms.uPedRaincoatColor;

            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>
uniform float uPedMinY;
uniform float uPedHeight;
varying float vPedNormY;
varying float vPedLocalZ;`,
              )
              .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
vPedNormY = clamp((position.y - uPedMinY) / max(0.5, uPedHeight), 0.0, 1.0);
vPedLocalZ = position.z;`,
              );

            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
varying float vPedNormY;
varying float vPedLocalZ;
uniform vec3 uPedTopColor;
uniform vec3 uPedBottomColor;
uniform vec3 uPedShoesColor;
uniform vec3 uPedHairColor;
uniform vec3 uPedStrengths;
uniform float uPedSkinLuma;
uniform float uPedRainWet;
uniform float uPedRaincoatBlend;
uniform vec3 uPedRaincoatColor;`,
              )
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
{
  float rgDiff = smoothstep(0.015, 0.065, diffuseColor.r - diffuseColor.g);
  float gbDiff = smoothstep(0.008, 0.052, diffuseColor.g - diffuseColor.b);
  float skinBright = smoothstep(0.11, 0.23, diffuseColor.r);
  float faceZone = smoothstep(0.79, 0.84, vPedNormY) * smoothstep(0.005, 0.045, vPedLocalZ);
  float skinMask = clamp(rgDiff * gbDiff * skinBright + faceZone * 0.85, 0.0, 1.0);
  float nonSkin = 1.0 - skinMask;

  float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float clothShade = 0.28 + luma * 1.42;
  float hairShade = 0.22 + luma * 1.52;

  float shoesMask = 1.0 - smoothstep(0.06, 0.095, vPedNormY);
  float bottomMask = smoothstep(0.065, 0.10, vPedNormY) * (1.0 - smoothstep(0.45, 0.49, vPedNormY));
  float topMask = smoothstep(0.45, 0.49, vPedNormY) * (1.0 - smoothstep(0.77, 0.81, vPedNormY));
  float hairMask = smoothstep(0.79, 0.84, vPedNormY) * (1.0 - faceZone);

  vec3 col = diffuseColor.rgb;
  col = mix(col, col * uPedSkinLuma, skinMask);
  col = mix(col, uPedShoesColor * clothShade, shoesMask * nonSkin * 0.65);
  col = mix(col, uPedBottomColor * clothShade, bottomMask * nonSkin * uPedStrengths.y);
  col = mix(col, uPedTopColor * clothShade, topMask * nonSkin * uPedStrengths.x);
  col = mix(col, uPedHairColor * hairShade, hairMask * nonSkin * uPedStrengths.z);

  col = mix(col, uPedRaincoatColor * (0.45 + luma * 0.9), topMask * nonSkin * uPedRaincoatBlend * 0.86);
  float wetDarken = 1.0 - uPedRainWet * mix(0.20, 0.05, skinMask);
  diffuseColor.rgb = col * wetDarken;
}`,
              );
          };
          cloned.needsUpdate = true;
          this.trackedMaterials.push({
            mat: cloned,
            slotRole,
            baseRoughness,
            baseEnvMapIntensity,
          });
          return cloned;
        }

        if (
          slotRole === 'hair' ||
          slotRole === 'top' ||
          slotRole === 'bottom' ||
          slotRole === 'shoes'
        ) {
          const clothUniforms: ClothTintUniformRefs = {
            uClothTint: { value: new THREE.Color(0xffffff) },
            uClothStrength: { value: 0.72 },
            uClothRainWet: { value: 0.0 },
            uClothRaincoatBlend: { value: 0.0 },
            uClothRaincoatColor: { value: new THREE.Color(0xe8b824) },
            uClothIsTop: { value: slotRole === 'top' ? 1.0 : 0.0 },
          };
          cloned.customProgramCacheKey = () => CLOTH_TINT_SHADER_KEY;
          cloned.onBeforeCompile = (shader) => {
            shader.uniforms.uClothTint = clothUniforms.uClothTint;
            shader.uniforms.uClothStrength = clothUniforms.uClothStrength;
            shader.uniforms.uClothRainWet = clothUniforms.uClothRainWet;
            shader.uniforms.uClothRaincoatBlend = clothUniforms.uClothRaincoatBlend;
            shader.uniforms.uClothRaincoatColor = clothUniforms.uClothRaincoatColor;
            shader.uniforms.uClothIsTop = clothUniforms.uClothIsTop;

            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
uniform vec3 uClothTint;
uniform float uClothStrength;
uniform float uClothRainWet;
uniform float uClothRaincoatBlend;
uniform vec3 uClothRaincoatColor;
uniform float uClothIsTop;`,
              )
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
{
  float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float shade = 0.28 + luma * 1.44;
  vec3 col = mix(diffuseColor.rgb, uClothTint * shade, uClothStrength);
  col = mix(col, uClothRaincoatColor * (0.45 + luma * 0.9), uClothIsTop * uClothRaincoatBlend * 0.86);
  diffuseColor.rgb = col * (1.0 - uClothRainWet * 0.20);
}`,
              );
          };
          cloned.needsUpdate = true;
          this.trackedMaterials.push({
            mat: cloned,
            slotRole,
            baseRoughness,
            baseEnvMapIntensity,
            clothUniforms,
          });
          return cloned;
        }

        this.trackedMaterials.push({
          mat: cloned,
          slotRole: 'skin',
          baseRoughness,
          baseEnvMapIntensity,
        });
        return cloned;
      };

      if (Array.isArray(node.material)) {
        node.material = node.material.map(processMat);
      } else if (node.material) {
        node.material = processMat(node.material);
      }
    });
  }

  /**
   * PHASE 3-B1: クリップ変更・プール解放・市民再割当時にミキサーの全ウェイトと骨格レスト姿勢を完全初期化する。
   */
  private hardResetPoseAndMixer(): void {
    this.mixer.stopAllAction();
    const clearAction = (act: THREE.AnimationAction | null): void => {
      if (!act) return;
      act.stopFading();
      act.stopWarping();
      act.stop();
      act.enabled = false;
      act.setEffectiveWeight(0);
    };
    clearAction(this.idleAction);
    clearAction(this.walkAction);
    clearAction(this.runAction);
    clearAction(this.phoneCallAction);
    clearAction(this.benchSitAction);
    this.clipWeights.fill(0);
    resetHumanoidRigToRest(this.rig);
    this.activeClipKind = 'none';
    this.lastProcMode = 'none';
  }

  /**
   * リターゲット済み Mixamo クリップ（Idle / Walking / Running / PhoneCall / BenchSit）を登録する。
   */
  public setRetargetedClips(clips: RetargetedNpcClipSet): void {
    this.hardResetPoseAndMixer();
    const prep = (
      clip: THREE.AnimationClip | null,
    ): THREE.AnimationAction | null => {
      if (!clip) return null;
      const act = this.mixer.clipAction(clip);
      act.stopFading();
      act.stopWarping();
      act.stop();
      act.enabled = false;
      act.setEffectiveWeight(0);
      return act;
    };
    this.idleAction = prep(clips.idle);
    this.walkAction = prep(clips.walk);
    this.runAction = prep(clips.run);
    this.phoneCallAction = prep(clips.phoneCall);
    this.benchSitAction = prep(clips.benchSit);
    this.hasRetargetedClips = Boolean(this.idleAction || this.walkAction);
  }

  public getBoundCitizen(): CitizenSimAgent | null {
    return this.boundCitizen;
  }

  public bindCitizen(citizen: CitizenSimAgent): void {
    if (this.boundCitizen === citizen) {
      this.root.visible = true;
      return;
    }

    if (this.boundCitizen) {
      this.boundCitizen.assignedPoolSlot = -1;
    }
    this.hardResetPoseAndMixer();
    this.boundCitizen = citizen;
    citizen.assignedPoolSlot = this.poolSlotIndex;
    this.root.visible = true;
    this.lodTracker.pendingAnimDt = 0;
    this.lodTracker.lastTier = 'near';
    this.lastRainSig = -1;
    this.procCyclePhase = citizen.pacePhaseOffset;

    const v = citizen.variation;
    const heightRatio = v.heightMeters / this.spec.targetBaseHeightMeters;
    const finalScaleY = this.baseScaleFactor * heightRatio;
    this.model.scale.set(
      finalScaleY * v.widthScale,
      finalScaleY,
      finalScaleY * v.depthScale,
    );
    this.model.position.set(0, this.baseMinYOffset * heightRatio, 0);

    if (this.atlasUniforms) {
      this.atlasUniforms.uPedTopColor.value.setHex(v.wardrobe.topHex);
      this.atlasUniforms.uPedBottomColor.value.setHex(v.wardrobe.bottomHex);
      this.atlasUniforms.uPedShoesColor.value.setHex(v.wardrobe.shoesHex);
      this.atlasUniforms.uPedHairColor.value.setHex(v.hairHex);
      this.atlasUniforms.uPedStrengths.value.set(
        v.wardrobe.topStrength,
        v.wardrobe.bottomStrength,
        v.wardrobe.hairStrength,
      );
      this.atlasUniforms.uPedSkinLuma.value = v.skinLumaFactor;
      this.atlasUniforms.uPedRaincoatColor.value.setHex(
        citizen.rainBehavior.gearColorHex,
      );
    }

    for (let i = 0; i < this.trackedMaterials.length; i += 1) {
      const tm = this.trackedMaterials[i];
      if (!tm.clothUniforms) continue;
      if (tm.slotRole === 'top') {
        tm.clothUniforms.uClothTint.value.setHex(v.wardrobe.topHex);
        tm.clothUniforms.uClothStrength.value = v.wardrobe.topStrength;
      } else if (tm.slotRole === 'bottom') {
        tm.clothUniforms.uClothTint.value.setHex(v.wardrobe.bottomHex);
        tm.clothUniforms.uClothStrength.value = v.wardrobe.bottomStrength;
      } else if (tm.slotRole === 'shoes') {
        tm.clothUniforms.uClothTint.value.setHex(v.wardrobe.shoesHex);
        tm.clothUniforms.uClothStrength.value = 0.68;
      } else if (tm.slotRole === 'hair') {
        tm.clothUniforms.uClothTint.value.setHex(v.hairHex);
        tm.clothUniforms.uClothStrength.value = v.wardrobe.hairStrength;
      }
      tm.clothUniforms.uClothRaincoatColor.value.setHex(
        citizen.rainBehavior.gearColorHex,
      );
    }

    this.accessories.applyLoadout(v.accessories, v.hairHex);
    this.accessories.setHeadwearSuppressedForRaincoat(false);

    this.syncRootTransform(citizen);
    this.updateAnimationAndBones(citizen, 0.016);
  }

  public unbind(): void {
    if (this.boundCitizen) {
      this.boundCitizen.assignedPoolSlot = -1;
      this.boundCitizen = null;
    }
    this.hardResetPoseAndMixer();
    this.root.visible = false;
    this.lodTracker.pendingAnimDt = 0;
    this.lodTracker.lastTier = 'culled';
  }

  public updateFromCitizen(
    dt: number,
    inFrustum: boolean,
    distSq: number,
    frameIndex: number,
  ): void {
    const citizen = this.boundCitizen;
    if (!citizen || citizen.isNightDormant) {
      this.root.visible = false;
      this.lodTracker.pendingAnimDt = 0;
      return;
    }

    // PHASE 5-NPC4: 4段階距離LOD（<=28m 毎F / 28-55m 2F / 55-85m 4F / >85m 非表示、会話中は常に毎F）
    stepNpcLodAnimation(
      this.lodTracker,
      distSq,
      frameIndex,
      this.poolSlotIndex,
      dt,
      inFrustum,
      citizen.isTalkingToPlayer(),
      _lodStepOut,
    );

    if (!_lodStepOut.visible) {
      this.root.visible = false;
      return;
    }

    this.root.visible = true;
    this.syncRootTransform(citizen);
    this.syncRainMaterials(citizen);

    if (!_lodStepOut.shouldUpdateAnim) {
      return;
    }

    this.updateAnimationAndBones(citizen, _lodStepOut.stepDt);
  }

  private syncRootTransform(citizen: CitizenSimAgent): void {
    const pitchX = citizen.isReacting()
      ? citizen.reactionTiltX
      : citizen.rainForwardLean;
    this.root.position.set(
      citizen.x,
      citizen.y + citizen.reactionHopY + citizen.startleHopY,
      citizen.z,
    );
    this.root.rotation.set(pitchX, citizen.yaw, 0);
  }

  private syncRainMaterials(citizen: CitizenSimAgent): void {
    const coatBlend =
      citizen.rainBehavior.kind === 'raincoat' ? citizen.rainGearBlend : 0;
    this.accessories.setHeadwearSuppressedForRaincoat(coatBlend >= 0.28);

    const sig = citizen.rainWetness + coatBlend * 2.0;
    if (Math.abs(sig - this.lastRainSig) < 0.004) return;
    this.lastRainSig = sig;

    const wet = citizen.rainWetness;
    if (this.atlasUniforms) {
      this.atlasUniforms.uPedRainWet.value = wet;
      this.atlasUniforms.uPedRaincoatBlend.value = coatBlend;
    }

    for (let i = 0; i < this.trackedMaterials.length; i += 1) {
      const tm = this.trackedMaterials[i];
      if (tm.clothUniforms) {
        tm.clothUniforms.uClothRainWet.value = wet;
        tm.clothUniforms.uClothRaincoatBlend.value = coatBlend;
      }
      if (wet <= 0.001 && coatBlend <= 0.001) {
        tm.mat.roughness = tm.baseRoughness;
        tm.mat.envMapIntensity = tm.baseEnvMapIntensity;
        continue;
      }
      const targetRough =
        coatBlend > 0.02 && (tm.slotRole === 'top' || tm.slotRole === 'atlas_body')
          ? 0.26
          : tm.slotRole === 'hair'
            ? 0.28
            : 0.40;
      const w = Math.max(wet, coatBlend);
      tm.mat.roughness = tm.baseRoughness + (targetRough - tm.baseRoughness) * w;
      tm.mat.envMapIntensity =
        tm.baseEnvMapIntensity + (1.28 - tm.baseEnvMapIntensity) * w;
    }
  }

  private getActionBySlot(slot: number): THREE.AnimationAction | null {
    switch (slot) {
      case CLIP_SLOT_IDLE:
        return this.idleAction;
      case CLIP_SLOT_WALK:
        return this.walkAction;
      case CLIP_SLOT_RUN:
        return this.runAction;
      case CLIP_SLOT_PHONE:
        return this.phoneCallAction;
      case CLIP_SLOT_BENCH:
        return this.benchSitAction;
      default:
        return null;
    }
  }

  private updateAnimationAndBones(citizen: CitizenSimAgent, dt: number): void {
    const holdingUmbrella =
      citizen.rainBehavior.kind === 'umbrella' && citizen.rainGearBlend > 0.04;
    const hurryingInRain =
      citizen.rainBehavior.kind === 'hurrying_wet' && citizen.rainGearBlend > 0.04;

    const isSeatedBench = citizen.isSeatedOnBench() && !citizen.isReacting();
    // PHASE 3-B1: 実移動距離トラッカーのヒステリシス判定に基づき歩行/待機を厳密決定（押し戻し足踏み完全禁止）
    const isActuallyMoving =
      !isSeatedBench &&
      !citizen.isReacting() &&
      citizen.isActivelyWalking();
    const isJogging =
      isActuallyMoving &&
      citizen.activity === 'jog' &&
      citizen.actualSpeed > 1.72;
    const isStandPhoneCall =
      !isActuallyMoving &&
      !isSeatedBench &&
      citizen.activity === 'phone_call_stand' &&
      !holdingUmbrella &&
      !hurryingInRain;

    if (this.hasRetargetedClips) {
      const desiredKind: ActiveClipKind = isSeatedBench
        ? this.benchSitAction
          ? 'bench_sit'
          : 'idle'
        : isJogging
          ? this.runAction
            ? 'run'
            : 'walk'
          : isActuallyMoving
            ? 'walk'
            : isStandPhoneCall && this.phoneCallAction
              ? 'phone_call'
              : 'idle';

      const targetSlot =
        desiredKind === 'bench_sit'
          ? CLIP_SLOT_BENCH
          : desiredKind === 'run'
            ? CLIP_SLOT_RUN
            : desiredKind === 'walk'
              ? CLIP_SLOT_WALK
              : desiredKind === 'phone_call'
                ? CLIP_SLOT_PHONE
                : CLIP_SLOT_IDLE;

      let availableMask = 0;
      if (this.idleAction) availableMask |= 1 << CLIP_SLOT_IDLE;
      if (this.walkAction) availableMask |= 1 << CLIP_SLOT_WALK;
      if (this.runAction) availableMask |= 1 << CLIP_SLOT_RUN;
      if (this.phoneCallAction) availableMask |= 1 << CLIP_SLOT_PHONE;
      if (this.benchSitAction) availableMask |= 1 << CLIP_SLOT_BENCH;

      const snapImmediate = this.activeClipKind === 'none';
      const forceClearBench = !isSeatedBench && citizen.benchSubPhase === 'none';
      const fadeSec =
        desiredKind === 'bench_sit' || this.activeClipKind === 'bench_sit'
          ? 0.28
          : CROSSFADE_SEC;

      const benchCleared = stepDeterministicClipWeights(
        this.clipWeights,
        availableMask,
        targetSlot,
        dt,
        fadeSec,
        snapImmediate,
        forceClearBench,
      );

      if (snapImmediate || benchCleared) {
        resetHumanoidRigToRest(this.rig);
      }

      for (let slot = 0; slot < CLIP_SLOT_COUNT; slot += 1) {
        const action = this.getActionBySlot(slot);
        if (!action) continue;
        const w = this.clipWeights[slot];
        if (w <= 0.001) {
          if (action.enabled || action.isRunning()) {
            action.stopFading();
            action.stop();
            action.enabled = false;
          }
          action.setEffectiveWeight(0);
        } else {
          if (!action.isRunning()) {
            action.reset();
            const dur = Math.max(0.1, action.getClip().duration);
            if (snapImmediate) {
              action.time = (citizen.pacePhaseOffset * 0.37) % dur;
            }
            action.play();
          }
          action.enabled = true;
          action.setEffectiveWeight(w);
        }
      }

      this.activeClipKind = desiredKind;

      // 歩行・ジョギングの再生速度を実測移動速度 actualSpeed に厳密比例させて足滑りを完全防止
      if (this.walkAction && this.clipWeights[CLIP_SLOT_WALK] > 0.001) {
        const rate =
          (citizen.actualSpeed / WALK_ANIM_REF_SPEED) *
          citizen.variation.cadenceFactor;
        this.walkAction.timeScale = clamp(rate, 0.28, 1.65);
      }
      if (this.runAction && this.clipWeights[CLIP_SLOT_RUN] > 0.001) {
        const rate =
          (citizen.actualSpeed / JOG_ANIM_REF_SPEED) *
          citizen.variation.cadenceFactor;
        this.runAction.timeScale = clamp(rate, 0.55, 1.38);
      }
      if (this.idleAction && this.clipWeights[CLIP_SLOT_IDLE] > 0.001) {
        this.idleAction.timeScale = 0.90 + (this.poolSlotIndex % 3) * 0.07;
      }
      if (this.phoneCallAction && this.clipWeights[CLIP_SLOT_PHONE] > 0.001) {
        this.phoneCallAction.timeScale = 1.0;
      }
      if (this.benchSitAction && this.clipWeights[CLIP_SLOT_BENCH] > 0.001) {
        this.benchSitAction.timeScale = 0.85;
      }

      this.mixer.update(dt);
    } else {
      const procMode: HumanoidProceduralMode = isSeatedBench
        ? 'bench_sit'
        : isJogging
          ? 'jog'
          : isActuallyMoving
            ? 'walk'
            : isStandPhoneCall
              ? 'phone_call'
              : 'idle';
      if (this.lastProcMode === 'bench_sit' && procMode !== 'bench_sit') {
        resetHumanoidRigToRest(this.rig);
      }
      this.lastProcMode = procMode;

      const freq = isJogging ? 9.4 : isActuallyMoving ? 6.1 : 1.0;
      const speedRatio = isJogging
        ? citizen.actualSpeed / JOG_ANIM_REF_SPEED
        : citizen.actualSpeed / WALK_ANIM_REF_SPEED;
      this.procCyclePhase += dt * freq * Math.max(0.25, speedRatio);
      applyProceduralHumanoidLocomotion(
        this.rig,
        procMode,
        this.procCyclePhase,
        speedRatio,
        citizen.lifeTimeSec + citizen.pacePhaseOffset,
      );
    }

    // 動的持ち物表示更新
    const showPhone =
      (citizen.phoneCallBlend > 0.25 || citizen.phoneCheckBlend > 0.25) &&
      !holdingUmbrella &&
      !hurryingInRain;
    const showCoffee = citizen.coffeeHoldBlend > 0.25;
    const bagKind = citizen.variation.accessories.bag;
    const leftCarryingBag =
      !showCoffee &&
      !isSeatedBench &&
      (bagKind === 'briefcase' || bagKind === 'tote_bag');

    this.accessories.setDynamicHandProps(showPhone, showCoffee, bagKind);

    const usingClipPhoneCall =
      this.hasRetargetedClips && this.activeClipKind === 'phone_call';

    _overlayScratch.headYaw = citizen.headYawCur;
    _overlayScratch.headPitch = citizen.headPitchCur;
    _overlayScratch.torsoPitch = citizen.torsoPitchCur;
    _overlayScratch.torsoYaw = citizen.torsoYawCur;
    _overlayScratch.phoneCallBlend =
      usingClipPhoneCall || holdingUmbrella || hurryingInRain
        ? 0
        : citizen.phoneCallBlend;
    _overlayScratch.phoneCheckBlend =
      holdingUmbrella || hurryingInRain ? 0 : citizen.phoneCheckBlend;
    _overlayScratch.umbrellaBlend = holdingUmbrella ? citizen.rainGearBlend : 0;
    _overlayScratch.rainShieldBlend =
      hurryingInRain && !citizen.isReacting() && citizen.activity !== 'startle' && !isSeatedBench
        ? citizen.rainGearBlend
        : 0;
    _overlayScratch.vendingPressBlend =
      holdingUmbrella || hurryingInRain ? 0 : citizen.vendingPressBlend;
    _overlayScratch.chatGestureBlend =
      holdingUmbrella || hurryingInRain ? 0 : citizen.chatGestureBlend;
    _overlayScratch.coffeeHoldBlend = citizen.coffeeHoldBlend;
    _overlayScratch.leftCarryBlend = leftCarryingBag ? 1.0 : 0;
    _overlayScratch.timeSec = citizen.lifeTimeSec;
    _overlayScratch.phaseOffset = citizen.pacePhaseOffset;

    // 必ず AnimationMixer.update() 直後に相対回転＋2関節解析 IK を適用
    applyPostMixerHumanoidOverlay(this.rig, _overlayScratch);
  }

  public emitRainGearPose(renderer: PedestrianRainGearRenderer): void {
    const citizen = this.boundCitizen;
    if (
      !citizen ||
      !this.root.visible ||
      citizen.isReacting() ||
      citizen.rainGearBlend <= 0.02
    ) {
      return;
    }

    const kind = citizen.rainBehavior.kind;
    if (kind === 'hurrying_wet') return;

    const hRatio = citizen.heightMeters / 1.7;
    const smooth =
      citizen.rainGearBlend * citizen.rainGearBlend * (3 - 2 * citizen.rainGearBlend);
    const cosY = Math.cos(citizen.yaw);
    const sinY = Math.sin(citizen.yaw);

    this.root.updateMatrixWorld(true);

    if (kind === 'umbrella') {
      const anchorX =
        citizen.x - cosY * (0.21 * citizen.variation.widthScale * hRatio) + sinY * (0.26 * hRatio);
      const anchorY = citizen.y + citizen.heightMeters * 0.72;
      const anchorZ =
        citizen.z + sinY * (0.21 * citizen.variation.widthScale * hRatio) + cosY * (0.26 * hRatio);

      let hx = anchorX;
      let hy = anchorY;
      let hz = anchorZ;
      if (this.rig.rightHand) {
        this.rig.rightHand.bone.getWorldPosition(_worldPosScratch);
        hx = anchorX * 0.28 + _worldPosScratch.x * 0.72;
        hy = Math.max(
          citizen.y + citizen.heightMeters * 0.64,
          anchorY * 0.25 + _worldPosScratch.y * 0.75,
        );
        hz = anchorZ * 0.28 + _worldPosScratch.z * 0.72;
      }

      const walkBob =
        citizen.isActivelyWalking()
          ? Math.sin(citizen.lifeTimeSec * 7.2 + citizen.rainBehavior.swayPhase) * 0.014
          : 0;
      const sway = Math.sin(citizen.lifeTimeSec * 1.9 + citizen.rainBehavior.swayPhase);

      _umbrellaPoseScratch.visible = true;
      _umbrellaPoseScratch.handX = hx;
      _umbrellaPoseScratch.handY = hy + walkBob;
      _umbrellaPoseScratch.handZ = hz;
      _umbrellaPoseScratch.yaw = citizen.yaw;
      _umbrellaPoseScratch.pitchTilt = 0.07 + sway * 0.024;
      _umbrellaPoseScratch.rollTilt =
        -0.045 + Math.cos(citizen.lifeTimeSec * 1.5 + citizen.rainBehavior.swayPhase) * 0.02;
      _umbrellaPoseScratch.scale = clamp(hRatio, 0.86, 1.06) * smooth;
      _umbrellaPoseScratch.colorHex = citizen.rainBehavior.gearColorHex;
      _umbrellaPoseScratch.isTranslucent = citizen.rainBehavior.isTranslucent;
      renderer.pushUmbrella(_umbrellaPoseScratch);
      return;
    }

    if (kind === 'raincoat') {
      let torsoX = citizen.x;
      let torsoY = citizen.y + citizen.heightMeters * 0.60;
      let torsoZ = citizen.z;
      const torsoCap = this.rig.spine2 ?? this.rig.spine1 ?? this.rig.spine;
      if (torsoCap) {
        torsoCap.bone.getWorldPosition(_worldPosScratch);
        torsoX = citizen.x * 0.4 + _worldPosScratch.x * 0.6;
        torsoY = _worldPosScratch.y - 0.05 * hRatio;
        torsoZ = citizen.z * 0.4 + _worldPosScratch.z * 0.6;
      }

      let headX = citizen.x;
      let headY = citizen.y + citizen.heightMeters * 0.90;
      let headZ = citizen.z;
      if (this.rig.head) {
        this.rig.head.bone.getWorldPosition(_worldHeadPosScratch);
        this.rig.head.bone.getWorldQuaternion(_worldHeadQuatScratch);
        headX = _worldHeadPosScratch.x;
        headY = _worldHeadPosScratch.y + 0.105 * hRatio;
        headZ = _worldHeadPosScratch.z;
      } else {
        _tempEuler.set(0, citizen.yaw, 0, 'YXZ');
        _worldHeadQuatScratch.setFromEuler(_tempEuler);
      }

      _raincoatPoseScratch.visible = true;
      _raincoatPoseScratch.torsoX = torsoX;
      _raincoatPoseScratch.torsoY = torsoY;
      _raincoatPoseScratch.torsoZ = torsoZ;
      _raincoatPoseScratch.torsoYaw = citizen.yaw;
      _raincoatPoseScratch.torsoScaleX = hRatio * citizen.variation.widthScale * smooth;
      _raincoatPoseScratch.torsoScaleY = hRatio * smooth;
      _raincoatPoseScratch.torsoScaleZ = hRatio * citizen.variation.depthScale * smooth;
      _raincoatPoseScratch.headX = headX;
      _raincoatPoseScratch.headY = headY;
      _raincoatPoseScratch.headZ = headZ;
      _raincoatPoseScratch.headQuat.copy(_worldHeadQuatScratch);
      _raincoatPoseScratch.headScale = hRatio * smooth;
      _raincoatPoseScratch.colorHex = citizen.rainBehavior.gearColorHex;
      _raincoatPoseScratch.isTranslucent = citizen.rainBehavior.isTranslucent;
      renderer.pushRaincoat(_raincoatPoseScratch);
    }
  }

  public dispose(): void {
    this.unbind();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.accessories.dispose();
    this.trackedMaterials.length = 0;
    for (let i = 0; i < this.ownedMaterials.length; i += 1) {
      this.ownedMaterials[i].dispose();
    }
    this.ownedMaterials.length = 0;
  }
}

/** 後方互換エイリアス */
export type PedestrianAgent = CitizenSimAgent;
