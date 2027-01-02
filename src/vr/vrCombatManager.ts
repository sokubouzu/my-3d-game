import * as THREE from 'three';
import type { CollisionWorld } from '../world/collisionWorld';
import {
  createNormalizedBoneLookup,
  type LoadedPlayerModel,
} from '../player/playerModel';
import { VrCombatPoseController } from '../player/vrCombatPose';
import {
  VR_STAGE_CATALOG,
  VR_STAGE_CONFIG,
  createDefaultVrSuitCustomSave,
  type VrAccessMode,
  type VrScenePhase,
  type VrStageId,
  type VrSuitCustomSaveData,
  type VrTargetKind,
  type VrZCardId,
} from './vrTypes';
import {
  VR_BOOST_PAD_CONSTANTS,
  VR_BOSS_ATLAS_CONSTANTS,
  VR_COMBAT_CONSTANTS,
  VR_DAMAGE_FEEDBACK_CONSTANTS,
  VR_DESTRUCTIBLE_CONSTANTS,
  VR_SECTOR02_BLAZE_CONSTANTS,
  VR_SNIPER_DRONE_CONSTANTS,
  VR_SPECIAL_MOVE_CONSTANTS,
  VR_TUTORIAL_CONSTANTS,
  createInitialVrCombatHudSnapshot,
  type IVrCombatAudioEngine,
  type VrActiveTelegraphState,
  type VrBoostBuffState,
  type VrBoostPadRuntimeState,
  type VrBossHudSnapshot,
  type VrBuddyCalloutEmotion,
  type VrBuddyCalloutKind,
  type VrCombatBgmTrackId,
  type VrCombatHudSnapshot,
  type VrCombatLogicEvent,
  type VrCombatLogicState,
  type VrCombatResultSummary,
  type VrCombatSePayload,
  type VrDamagePopupSnapshot,
  type VrDataRelayRenderItem,
  type VrDataRelayState,
  type VrDestructibleRuntimeState,
  type VrDestructionPopupSnapshot,
  type VrDiveTransitionHudSnapshot,
  type VrEnemyKind,
  type VrEnemySnapshot,
  type VrEvolutionDef,
  type VrEvolutionId,
  type VrKacchoAdviceSceneId,
  type VrKacchoCombarTrigger,
  type VrKacchoHudCallout,
  type VrLockOnHudTarget,
  type VrPulseProjectileRenderItem,
  type VrRelayLinkRenderItem,
  type VrReversalGrade,
  type VrReversalPopupSnapshot,
  type VrSpecialHitPopupSnapshot,
  type VrStageArenaDefinition,
  type VrTelegraphRenderItem,
  type VrTelegraphShape,
  type VrVsCardHudSnapshot,
  type VrZCardCombatModifiers,
} from './vrCombatTypes';
import {
  SECTOR02_BLAZE_INTERRUPT_LINES,
  VR_BOSS_ATLAS_ONDEMAND_SFX_KEYS,
  VR_LOBBY_ONDEMAND_SFX_KEYS,
  VR_SECTOR02_ONDEMAND_SFX_KEYS,
  VrChapter1TutorialStateMachine,
  VrCombatLogicEngine,
  VrDiveCommsController,
  VrKacchoAdviceController,
  VrKacchoCombarQueue,
  applyAreaDamageToDestructibles,
  applyDamageToDataRelay,
  applyDamageToDestructible,
  applyLineDamageToDestructibles,
  buildDataRelayHudSnapshot,
  canExecuteVrCombatAction,
  canTriggerAudienceCheer,
  clampPositionToStageArena,
  combineVrCombatFovOffsetDeg,
  computeBoostPadFovOffsetDeg,
  computeClusterPulseTrigger,
  computeDodgeCooldownScale,
  computeEnemyTimeScale,
  computePlayerAttackEffect,
  computePlayerHitKnockback,
  computePlayerSpeedMultiplier,
  computeVrDiveTransitionState,
  computeZCardCombatModifiers,
  computeZeroNovaFxState,
  createInitialBoostBuffState,
  createInitialBoostPadRuntimeStates,
  createInitialDataRelayStates,
  createInitialSector02DestructibleStates,
  drawEvolutionChoices,
  evaluateAtlasBusterSequence,
  evaluateBlazePace,
  evaluatePlasmaBladeSequence,
  evaluatePlayerDamageFeedbackState,
  evaluateReversalTiming,
  evaluateVrVsCardState,
  formatDestructionPopupLabel,
  formatSpecialHitPopupLabel,
  getDataRelayBarrierDamageMult,
  getEvolutionDefById,
  getRequiredSfxKeysForEquippedCards,
  getStageArenaDefinition,
  intersectSegmentWithMonoliths2D,
  shouldEmitLowShieldPulse,
  shouldShowVrVsCard,
  stepBoostPadsAndBuff,
  tickDestructibleHitFlashes,
} from './vrCombatLogic';
import {
  createVrCombatVfx,
  type VrBossMissileRenderItem,
  type VrCombatVfxHandle,
  type VrHomingMissileRenderItem,
} from './vrCombatVfx';
import {
  createVrEnemySystem,
  type VrBossMissileLaunchSpec,
  type VrEnemyDamageResult,
  type VrEnemyNovaResult,
  type VrEnemyProjectileSpawnSpec,
  type VrEnemySystemHandle,
} from './vrEnemySystem';
import {
  createVrCombatAudioEngine,
  type VrCombatAudioHost,
} from './vrCombatAudio';
import { VrTacticalSuitController } from './vrTacticalSuit';
import type { VrStageTutorialVisualState } from './vrStageEnvironment';

/**
 * PHASE 7-ZF2: ZERO FRONTIER VR 戦闘統合マネージャ。
 * - Logic (Agent A) / VFX (Agent B) / Enemies (Agent C) / Audio (Agent E) を単一の実行ライフサイクルへ統合する。
 * - 街フェーズ・無効モード・退場時にはブラスター・敵・弾・予告波・BGM/SE・入力状態を 100% パージし残存物ゼロを保証する。
 * - 毎フレームの GC アロケーション（Vector3・配列・レンダリング項目）を抑えたゼロアロケーション固定プール設計。
 */

export interface VrKacchoDirective {
  readonly textJa?: string;
  readonly emotion: VrBuddyCalloutEmotion;
  readonly spin?: boolean;
  readonly adviceBounce?: boolean;
  readonly reversalGlow?: boolean;
  readonly pinchBlink?: boolean;
  readonly targetPos: { x: number; y: number; z: number };
  readonly lookAt: { x: number; y: number; z: number } | null;
}

export interface VrCombatManagerHost {
  readonly stageRoot: THREE.Group;
  readonly getCollisionWorld: () => CollisionWorld;
  readonly getCamera: () => THREE.PerspectiveCamera;
  readonly getPlayerModel: () => LoadedPlayerModel | null;
  readonly getPlayerPose: () => { x: number; y: number; z: number; yaw: number };
  readonly setPlayerPositionAndYaw: (
    x: number,
    y: number,
    z: number,
    yaw?: number,
  ) => void;
  readonly isNearStageTerminal: (
    px: number,
    pz: number,
  ) => { near: boolean; distM: number };
  readonly triggerStageTerminalVisual: () => void;
  readonly syncTutorialVisual?: (state: VrStageTutorialVisualState | null) => void;
  readonly syncBoostPadStates?: (states: readonly VrBoostPadRuntimeState[]) => void;
  readonly syncDestructibleStates?: (
    states: readonly VrDestructibleRuntimeState[],
  ) => void;
  readonly spawnDestructionDebris?: (
    x: number,
    y: number,
    z: number,
    count: number,
    accentHex: number,
  ) => void;
  readonly onTutorialCompleted?: () => void;
  readonly onSector01IntroSeen?: () => void;
  readonly onBossAtlasIntroSeen?: () => void;
  readonly onSector02IntroSeen?: () => void;
  readonly addCameraShake?: (intensity: number, decayRate?: number) => void;
  readonly setCameraFovOffsetDeg?: (offsetDeg: number) => void;
  readonly getAudioContext: () => AudioContext | null;
  readonly isAudioMuted: () => boolean;
  readonly getMasterVolume01: () => number;
  readonly onKacchoDirective?: (directive: VrKacchoDirective | null) => void;
  readonly onCombatFinished?: (summary: VrCombatResultSummary) => void;
  readonly onHudDirty?: () => void;
  readonly maxAnisotropy?: number;
}

export interface StartVrStageCombatParams {
  readonly runId: number;
  readonly stageId: VrStageId;
  readonly accessMode: VrAccessMode;
  readonly bestScoreSoFar: number;
  readonly runTutorial?: boolean;
  readonly isRematch?: boolean;
  readonly hasSeenSector01Intro?: boolean;
  readonly hasSeenBossAtlasIntro?: boolean;
  readonly hasSeenSector02Intro?: boolean;
  readonly equippedCardIds?: readonly VrZCardId[];
  readonly suitCustom?: VrSuitCustomSaveData;
}

interface ProjectileSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  traveledM: number;
  ageSec: number;
  empowered: boolean;
  isCluster: boolean;
  piercingCrit: boolean;
  hitEnemyIds: string[];
}

interface HomingMissileSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  speedMps: number;
  ageSec: number;
  maxAgeSec: number;
  targetEnemyId: string | null;
  damage: number;
  splashRadiusM: number;
  splashDamage: number;
  stunSec: number;
  isInfinityBolt: boolean;
  launchDelaySec: number;
  trailTimerSec: number;
  isTriMissileBurst: boolean;
}

interface MutableHomingMissileRenderItem {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  scale: number;
  isInfinityBolt: boolean;
}

interface EnemyProjectileSlot {
  active: boolean;
  attackId: string;
  sourceEnemyId: string;
  sourceKind: VrEnemyKind;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  speedMps: number;
  damage: number;
  hitRadiusM: number;
  scale: number;
  heavy: boolean;
  traveledM: number;
  ageSec: number;
}

interface MutableProjectileRenderItem {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  scale: number;
  empowered: boolean;
}

interface MutableTelegraphRenderItem {
  attackId: string;
  shape: VrTelegraphShape;
  strength: 'normal' | 'heavy';
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  radiusM: number;
  lengthM: number;
  progress01: number;
  isInReversalWindow: boolean;
  isInPerfectWindow: boolean;
  enemyX: number | undefined;
  enemyY: number | undefined;
  enemyZ: number | undefined;
  enemyRingRadiusM: number | undefined;
}

interface BossMissileVisualSlot {
  active: boolean;
  attackId: string;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  elapsedSec: number;
  durationSec: number;
  prevX: number;
  prevY: number;
  prevZ: number;
}

interface MutableBossMissileRenderItem {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  scale: number;
}

interface BoltStepSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  remainingSec: number;
  totalDurationSec: number;
  radiusM: number;
  tickDamage: number;
  slowsEnemies: boolean;
  tickAccSec: number;
}

interface MutableBoltStepRenderItem {
  x: number;
  y: number;
  z: number;
  radiusM: number;
  life01: number;
}

const MAX_PROJECTILES = 48;
const MAX_HOMING_MISSILES = 12;
const MAX_ENEMY_PROJECTILES = 32;
const MAX_BOSS_MISSILES = 8;
const MAX_TELEGRAPH_RENDER_ITEMS = 24;
const MAX_BOLT_STEP_RINGS = 6;
const ENEMY_PROJECTILE_MAX_RANGE_M = 34.0;
const PLAYER_HEIGHT_M = 1.7;
const DODGE_MAX_SUBSTEP_M = 0.35;
const REVERSAL_POPUP_DURATION_SEC = 1.35;
const HUD_SYNC_INTERVAL_SEC = 0.045;
const HUD_LOCKON_SYNC_INTERVAL_SEC = 0.032;
const ENERGY_FULL_IDLE_HINT_SEC = 10.0;
const CONSECUTIVE_HIT_WINDOW_SEC = 6.0;

const KACCHO_CALLOUT_TEXT: Readonly<
  Record<
    VrBuddyCalloutKind,
    {
      readonly textJa: string;
      readonly emotion: VrBuddyCalloutEmotion;
      readonly durationSec: number;
      readonly cooldownSec: number;
      readonly spin: boolean;
    }
  >
> = {
  battle_start: {
    textJa: 'リンク かんりょう！いっしょに がんばろう！',
    emotion: 'happy',
    durationSec: 3.2,
    cooldownSec: 0,
    spin: false,
  },
  telegraph_warn: {
    textJa: 'よこく は だ！タイミングを みて かいひ！',
    emotion: 'alert',
    durationSec: 2.8,
    cooldownSec: 11.0,
    spin: false,
  },
  reversal_success: {
    textJa: 'ナイス はんてん！！エネルギー チャージ！',
    emotion: 'excited',
    durationSec: 2.5,
    cooldownSec: 2.2,
    spin: true,
  },
  nova_ready: {
    textJa: 'エネルギー まんたん！とくしゅ わざ が つかえるよ！',
    emotion: 'excited',
    durationSec: 3.2,
    cooldownSec: 8.5,
    spin: true,
  },
  shield_low: {
    textJa: 'シールド ちゅうい！たんまつ でも かいふく できるよ！',
    emotion: 'alert',
    durationSec: 3.4,
    cooldownSec: 9.5,
    spin: false,
  },
  wave_clear: {
    textJa: 'いい ちょうし！つぎの ウェーブ に そなえよう！',
    emotion: 'happy',
    durationSec: 2.6,
    cooldownSec: 4.0,
    spin: false,
  },
  victory: {
    textJa: 'やったね！！にんむ クリア だー！！',
    emotion: 'proud',
    durationSec: 4.0,
    cooldownSec: 0,
    spin: true,
  },
  tutorial_step: {
    textJa: 'きほんそうさ を かくにん しよう！',
    emotion: 'happy',
    durationSec: 3.4,
    cooldownSec: 0,
    spin: false,
  },
  enemy_defeat: {
    textJa: 'いいぞ！その調子！',
    emotion: 'happy',
    durationSec: 2.2,
    cooldownSec: 10.0,
    spin: false,
  },
  rescue_hint: {
    textJa: '赤い輪の外へステップ！',
    emotion: 'alert',
    durationSec: 2.6,
    cooldownSec: 12.0,
    spin: false,
  },
  walker_spawn: {
    textJa: 'デカいぞ！衝撃波に注意！',
    emotion: 'alert',
    durationSec: 3.0,
    cooldownSec: 12.0,
    spin: false,
  },
};

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function resolveStageTitleJa(stageId: VrStageId | null): string {
  if (stageId === null) return '';
  for (let i = 0; i < VR_STAGE_CATALOG.length; i += 1) {
    if (VR_STAGE_CATALOG[i].id === stageId) {
      return VR_STAGE_CATALOG[i].titleJa;
    }
  }
  return '';
}

function blendShortestAngle(currentYaw: number, targetYaw: number, alpha: number): number {
  let diff = targetYaw - currentYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) < 0.03) return targetYaw;
  return currentYaw + diff * alpha;
}

/**
 * 線分 (ax, ay, az) -> (bx, by, bz) と点 (cx, cy, cz) の最短距離の二乗を返す（ゼロアロケーション）。
 */
function segmentPointDistSq3D(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-8) {
    t = ((cx - ax) * abx + (cy - ay) * aby + (cz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const px = ax + abx * t;
  const py = ay + aby * t;
  const pz = az + abz * t;
  const dx = cx - px;
  const dy = cy - py;
  const dz = cz - pz;
  return dx * dx + dy * dy + dz * dz;
}

export class VrCombatManager {
  private readonly host: VrCombatManagerHost;
  private readonly logic: VrCombatLogicEngine;
  private readonly tutorial = new VrChapter1TutorialStateMachine();
  private readonly vfx: VrCombatVfxHandle;
  private readonly enemies: VrEnemySystemHandle;
  private readonly audio: IVrCombatAudioEngine;

  // 固定長プール（毎フレーム GC 確保ゼロ）
  private readonly projectilePool: ProjectileSlot[] = [];
  private readonly projectileRenderPool: MutableProjectileRenderItem[] = [];
  private readonly projectileRenderBuffer: MutableProjectileRenderItem[] = [];
  private readonly homingMissilePool: HomingMissileSlot[] = [];
  private readonly homingMissileRenderPool: MutableHomingMissileRenderItem[] = [];
  private readonly homingMissileRenderBuffer: VrHomingMissileRenderItem[] = [];
  private readonly enemyProjectilePool: EnemyProjectileSlot[] = [];
  private readonly enemyProjectileRenderPool: MutableProjectileRenderItem[] = [];
  private readonly enemyProjectileRenderBuffer: MutableProjectileRenderItem[] = [];
  private readonly bossMissilePool: BossMissileVisualSlot[] = [];
  private readonly bossMissileRenderPool: MutableBossMissileRenderItem[] = [];
  private readonly bossMissileRenderBuffer: VrBossMissileRenderItem[] = [];
  private readonly telegraphRenderPool: MutableTelegraphRenderItem[] = [];
  private readonly telegraphRenderBuffer: MutableTelegraphRenderItem[] = [];
  private readonly boltStepPool: BoltStepSlot[] = [];
  private readonly boltStepRenderPool: MutableBoltStepRenderItem[] = [];
  private readonly boltStepRenderBuffer: MutableBoltStepRenderItem[] = [];

  // 事前確保スクラッチ（毎フレーム GC 確保ゼロ）
  private readonly scratchCamPos = new THREE.Vector3();
  private readonly scratchCamForward = new THREE.Vector3();
  private readonly scratchNdc = new THREE.Vector3();
  private readonly scratchMuzzleWorld = new THREE.Vector3();
  private readonly scratchPlayerPos = { x: 0, y: 0, z: 0 };
  private readonly scratchKacchoTarget = { x: 0, y: 0, z: 0 };
  private readonly scratchKacchoLookAt = { x: 0, y: 0, z: 0 };
  private readonly scratchTutorialVisual: {
    mode: VrStageTutorialVisualState['mode'];
    moveTargetX: number;
    moveTargetZ: number;
    moveTargetRadiusM: number;
    terminalX: number;
    terminalZ: number;
    terminalProgress01: number;
    terminalRestored: boolean;
    droneX: number;
    droneY: number;
    droneZ: number;
    droneYaw: number;
    droneCharging01: number;
    droneInReversalWindow: boolean;
  } = {
    mode: 'hidden',
    moveTargetX: VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X,
    moveTargetZ: VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z,
    moveTargetRadiusM: VR_TUTORIAL_CONSTANTS.MOVE_TARGET_RADIUS_M,
    terminalX: VR_TUTORIAL_CONSTANTS.TERMINAL_X,
    terminalZ: VR_TUTORIAL_CONSTANTS.TERMINAL_Z,
    terminalProgress01: 0,
    terminalRestored: false,
    droneX: VR_TUTORIAL_CONSTANTS.DRONE_X,
    droneY: VR_TUTORIAL_CONSTANTS.DRONE_Y,
    droneZ: VR_TUTORIAL_CONSTANTS.DRONE_Z,
    droneYaw: 0,
    droneCharging01: 0,
    droneInReversalWindow: false,
  };
  private readonly scratchTutorialTerminalSnapshot: {
    id: string;
    kind: VrEnemyKind;
    x: number;
    y: number;
    z: number;
    yaw: number;
    aimHeightOffsetM: number;
    hitRadiusM: number;
    hp: number;
    maxHp: number;
    state: 'hover';
    stunRemainingSec: number;
    flinchRemainingSec: number;
    isArmored: boolean;
    alive: boolean;
  } = {
    id: 'tutorial_offline_terminal',
    kind: 'hologram_target',
    x: VR_TUTORIAL_CONSTANTS.TERMINAL_X,
    y: VR_STAGE_CONFIG.floorY,
    z: VR_TUTORIAL_CONSTANTS.TERMINAL_Z,
    yaw: 0,
    aimHeightOffsetM: VR_TUTORIAL_CONSTANTS.TERMINAL_AIM_HEIGHT_M,
    hitRadiusM: VR_TUTORIAL_CONSTANTS.TERMINAL_HIT_RADIUS_M,
    hp: VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS,
    maxHp: VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS,
    state: 'hover',
    stunRemainingSec: 0,
    flinchRemainingSec: 0,
    isArmored: false,
    alive: true,
  };

  // 0〜1分実践チュートリアル＆自由練習モード実行状態
  private tutorialMainWavesStarted = true;
  private tutorialActiveWaveAttackId: string | null = null;
  private tutorialNextWaveCooldownSec = 0;
  private tutorialWaveSeq = 0;
  private tutorialDroneX: number = VR_TUTORIAL_CONSTANTS.DRONE_X;
  private tutorialDroneZ: number = VR_TUTORIAL_CONSTANTS.DRONE_Z;
  private tutorialNovaHintTimerSec = 0;

  // セクター01模擬戦・ボス戦開始時の非拘束ダイブ通信
  private readonly diveComms = new VrDiveCommsController();
  private dataRelays: readonly VrDataRelayState[] = [];
  private dataRelaysActive = false;
  private consecutiveReversalStreak = 0;
  private lastAudienceCheerSec = -999;
  private readonly relayRenderBuffer: VrDataRelayRenderItem[] = [];
  private readonly relayLinkRenderBuffer: VrRelayLinkRenderItem[] = [];
  private readonly scratchRelaySnapshot: {
    id: string;
    kind: VrEnemyKind;
    x: number;
    y: number;
    z: number;
    yaw: number;
    aimHeightOffsetM: number;
    hitRadiusM: number;
    hp: number;
    maxHp: number;
    state: 'hover';
    stunRemainingSec: number;
    flinchRemainingSec: number;
    isArmored: boolean;
    alive: boolean;
  } = {
    id: 's02_relay_nw',
    kind: 'hologram_target',
    x: 0,
    y: VR_STAGE_CONFIG.floorY,
    z: 0,
    yaw: 0,
    aimHeightOffsetM: 1.65,
    hitRadiusM: 1.35,
    hp: 140,
    maxHp: 140,
    state: 'hover',
    stunRemainingSec: 0,
    flinchRemainingSec: 0,
    isArmored: false,
    alive: true,
  };
  private bossIntroBannerRemainingSec = 0;
  private bossDefeatExplosionsRemaining = 0;
  private bossDefeatExplosionTimerSec = 0;
  private readonly bossDefeatPos = { x: 0, y: 0, z: 0 };

  // 実行中ラン状態
  private disposed = false;
  private combatSessionActive = false;
  private lowStimulus = false;
  private moveInputX = 0;
  private moveInputY = 0;
  private pulseFireHeld = false;
  private hitstopRemainingSec = 0;
  private novaFlash01 = 0;
  private novaFxElapsedSec = -1;
  private novaCutinRemainingSec = 0;
  private novaCutinSeq = 0;
  private lastAppliedFovOffsetDeg = 0;
  private reversalFlash01 = 0;
  private armRecoil01 = 0;
  private recentFireTimerSec = 0;
  private novaPose01 = 0;
  private prevPlayerX = 0;
  private prevPlayerZ = 0;
  private hasPrevPlayerPos = false;
  private playerVelX = 0;
  private playerVelZ = 0;
  private lastHandledReversalCount = 0;
  private finishedRunId = -1;
  private lastWaveIndex = 1;
  private readonly defeatedEnemyIds = new Set<string>();

  // Wave 間 3 択能力進化（1プレイ限定ビルド・退室/再挑戦で完全リセット）
  private readonly ownedEvolutions: VrEvolutionId[] = [];
  private pendingEvolutionChoices: readonly VrEvolutionDef[] | null = null;
  private pendingEvolutionAfterWave = 0;
  private pulseShotCounter = 0;
  private chronoSlowRemainingSec = 0;
  private chronoCardSlowRemainingSec = 0;
  private chronoPiercingReady = false;
  private coreSiphonSpeedRemainingSec = 0;
  private currentSuitCustom: VrSuitCustomSaveData =
    createDefaultVrSuitCustomSave();
  private zCardMods: VrZCardCombatModifiers = computeZCardCombatModifiers([]);

  // PR #5: マルチステージ境界定義 ＆ 戦術ブーストパッド 4基ランタイム状態
  private activeArenaDef: VrStageArenaDefinition = getStageArenaDefinition(null);
  private boostPadStates: readonly VrBoostPadRuntimeState[] = [];
  private boostBuffState: VrBoostBuffState = createInitialBoostBuffState();

  // プレイヤー右手ブラスター・タクティカルVRスーツ・エイム構えIK制御
  private attachedPlayerModel: LoadedPlayerModel | null = null;
  private blasterAttachPending = false;
  private tacticalSuit: VrTacticalSuitController | null = null;
  private combatPose: VrCombatPoseController | null = null;

  // 照準ロックオン・端末近接・演出ポップアップ
  private lockedEnemySnapshot: VrEnemySnapshot | null = null;
  private lockOnHudTarget: VrLockOnHudTarget | null = null;
  private nearbyTerminal = false;
  private nearbyTerminalDistM = Infinity;

  private reversalPopupSeq = 0;
  private reversalPopup: VrReversalPopupSnapshot | null = null;
  private reversalPopupRemainingSec = 0;

  // カッチョ戦術コムバー（優先度キュー＆クールダウン＋3D軽量リアクション）
  private readonly kacchoCombar = new VrKacchoCombarQueue();
  private readonly kacchoAdvice = new VrKacchoAdviceController();
  private postDiveElapsedSec = 0;
  private lastAdviceSeq = -1;
  private kacchoAdviceBounceRemainingSec = 0;
  private combarElapsedSec = 0;
  private energyFullIdleSec = 0;
  private lastPlayerHitSec = -999;
  private lastCombarSeq = -1;
  private kacchoCalloutSeq = 0;
  private kacchoCallout: VrKacchoHudCallout | null = null;
  private kacchoCalloutRemainingSec = 0;
  private kacchoSpinRemainingSec = 0;
  private kacchoReversalGlowRemainingSec = 0;
  private readonly kacchoCooldowns = new Map<VrBuddyCalloutKind, number>();

  // PR #7: フルダイブ演出（通常 2.0s / 即再戦 0.6s）ランタイム状態
  private diveTransitionActive = false;
  private diveTransitionElapsedSec = -1;
  private diveTransitionIsShort = false;
  private diveBgmStarted = false;
  private pendingBgmTrackId: VrCombatBgmTrackId | null = null;
  private pendingBgmInitialWave = 1;
  private pendingBossIntroOnDiveOpen = false;

  // PR #8: 被弾 4 層フィードバック・低シールド35%危機警告・1.6s VSカード・必殺技シーケンス状態
  private hitVignetteElapsedSec = -1;
  private suitHitElapsedSec = -1;
  private lowShieldPulseTimerSec = 0;
  private damagePopupSeq = 0;
  private damagePopup: VrDamagePopupSnapshot | null = null;
  private damagePopupRemainingSec = 0;
  private vsCardActive = false;
  private vsCardElapsedSec = 0;
  private pendingVsCardOnDiveOpen = false;
  private specialHitPopupSeq = 0;
  private specialHitPopup: VrSpecialHitPopupSnapshot | null = null;
  private specialHitPopupRemainingSec = 0;
  // PR #9: 電脳竹芝 破壊可能建造物 8 基＋主ビル外壁ネオンパネル 6 枚
  private destructibles: readonly VrDestructibleRuntimeState[] = [];
  private destructiblesActive = false;
  private destructionPopupSeq = 0;
  private destructionPopup: VrDestructionPopupSnapshot | null = null;
  private destructionPopupRemainingSec = 0;
  private bossLaserDestructibleTickAccSec = 0;
  private triMissileBurstHits = 0;
  private readonly plasmaBladeSeq = {
    active: false,
    elapsedSec: 0,
    prevElapsedSec: -1,
    startX: 0,
    startY: 0,
    startZ: 0,
    targetX: 0,
    targetY: 0,
    targetZ: 0,
    slashYaw: 0,
    lastAfterimageIdx: -1,
    slashedEnemyIds: [] as string[],
    slashedRelayIds: [] as string[],
    hasArcImpact: false,
  };
  private readonly atlasBusterSeq = {
    active: false,
    elapsedSec: 0,
    prevElapsedSec: -1,
    originX: 0,
    originY: 0,
    originZ: 0,
    dirX: 0,
    dirZ: 1,
    lastTickIdx: -1,
    hitUniqueIds: new Set<string>(),
  };

  private lastResultSummary: VrCombatResultSummary | null = null;
  private hudSnapshot: VrCombatHudSnapshot = createInitialVrCombatHudSnapshot();
  private hudDirtyFlag = true;
  private hudSyncAccumulatorSec = 0;

  constructor(host: VrCombatManagerHost) {
    this.host = host;

    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      this.projectilePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 0,
        dirZ: 1,
        traveledM: 0,
        ageSec: 0,
        empowered: false,
        isCluster: false,
        piercingCrit: false,
        hitEnemyIds: [],
      });
      this.projectileRenderPool.push({
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 0,
        dirZ: 1,
        scale: 1,
        empowered: false,
      });
    }

    for (let i = 0; i < MAX_HOMING_MISSILES; i += 1) {
      this.homingMissilePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 0,
        dirZ: 1,
        speedMps: 26,
        ageSec: 0,
        maxAgeSec: 3.2,
        targetEnemyId: null,
        damage: 85,
        splashRadiusM: 3.2,
        splashDamage: 45,
        stunSec: 2.2,
        isInfinityBolt: false,
        launchDelaySec: 0,
        trailTimerSec: 0,
        isTriMissileBurst: false,
      });
      this.homingMissileRenderPool.push({
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 0,
        dirZ: 1,
        scale: 1,
        isInfinityBolt: false,
      });
    }

    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      this.enemyProjectilePool.push({
        active: false,
        attackId: '',
        sourceEnemyId: '',
        sourceKind: 'sentinel_02',
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 0,
        dirZ: 1,
        speedMps: 22,
        damage: 16,
        hitRadiusM: 0.5,
        scale: 1,
        heavy: true,
        traveledM: 0,
        ageSec: 0,
      });
      this.enemyProjectileRenderPool.push({
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 0,
        dirZ: 1,
        scale: 1,
        empowered: false,
      });
    }

    for (let i = 0; i < MAX_TELEGRAPH_RENDER_ITEMS; i += 1) {
      this.telegraphRenderPool.push({
        attackId: '',
        shape: 'ring',
        strength: 'normal',
        originX: 0,
        originY: 0,
        originZ: 0,
        dirX: 0,
        dirZ: 1,
        radiusM: 1,
        lengthM: 0,
        progress01: 0,
        isInReversalWindow: false,
        isInPerfectWindow: false,
        enemyX: undefined,
        enemyY: undefined,
        enemyZ: undefined,
        enemyRingRadiusM: undefined,
      });
    }

    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      this.boltStepPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        remainingSec: 0,
        totalDurationSec: VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_DURATION_SEC,
        radiusM: VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_RADIUS_M,
        tickDamage: VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_TICK_DAMAGE,
        slowsEnemies: false,
        tickAccSec: 0,
      });
      this.boltStepRenderPool.push({
        x: 0,
        y: 0,
        z: 0,
        radiusM: VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_RADIUS_M,
        life01: 1,
      });
    }

    for (let i = 0; i < MAX_BOSS_MISSILES; i += 1) {
      this.bossMissilePool.push({
        active: false,
        attackId: '',
        startX: 0,
        startY: 3.2,
        startZ: 0,
        targetX: 0,
        targetZ: 0,
        elapsedSec: 0,
        durationSec: VR_BOSS_ATLAS_CONSTANTS.MISSILE_IMPACT_DELAY_SEC,
        prevX: 0,
        prevY: 3.2,
        prevZ: 0,
      });
      this.bossMissileRenderPool.push({
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirY: 1,
        dirZ: 0,
        scale: 1,
      });
    }

    this.logic = new VrCombatLogicEngine();
    this.vfx = createVrCombatVfx(host.stageRoot, host.maxAnisotropy);
    this.enemies = createVrEnemySystem(
      host.stageRoot,
      {
        onEmitTelegraph: (wave) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          const registered = this.logic.registerTelegraphWave(wave, state.runId);
          if (registered && this.tutorialMainWavesStarted) {
            if (
              wave.strength === 'heavy' ||
              wave.sourceKind === 'sentinel_02' ||
              wave.sourceKind === 'boss_atlas_01'
            ) {
              this.kacchoAdvice.tryEmitReversalChance(
                this.postDiveElapsedSec,
                'heavy',
              );
              this.syncKacchoAdviceFromController();
            }
          }
        },
        onUpdateTelegraphLine: (attackId, originX, originZ, dirX, dirZ, lengthM) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.logic.updateActiveTelegraphLine(
            attackId,
            originX,
            originZ,
            dirX,
            dirZ,
            lengthM,
          );
        },
        onSniperAimStart: () => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({ kind: 'sniper_lock_cue' });
          this.kacchoAdvice.tryEmitReversalChance(
            this.postDiveElapsedSec,
            'sniper',
          );
          this.syncKacchoAdviceFromController();
        },
        onSniperFire: (_enemy, endX, endY, endZ, blockedByMonolith) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({ kind: 'sniper_fire' });
          if (blockedByMonolith) {
            this.vfx.spawnHitSparks(
              endX,
              endY,
              endZ,
              'orange',
              this.lowStimulus ? 5 : 10,
            );
          }
        },
        onBossSpawned: (_enemy, profile) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          if (profile.variantId === 'atlas_01_overclock') {
            this.bossIntroBannerRemainingSec = 3.0;
            this.audio.playSe({ kind: 'boss_phase2_alarm' });
            this.audio.playSe({ kind: 'boss_intro_warning' });
            this.diveComms.triggerInterruptLine(
              SECTOR02_BLAZE_INTERRUPT_LINES.phase3Overclock,
            );
            this.kacchoAdvice.tryEmitPaceClimax(this.postDiveElapsedSec);
            this.syncKacchoAdviceFromController();
            this.hudDirtyFlag = true;
          }
        },
        onEmitEnemyProjectile: (spec) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.spawnEnemyProjectile(spec);
        },
        onEnemyChargeStart: (_enemy, heavy) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({ kind: 'telegraph_charge', heavy });
        },
        onSentinelFootstep: (enemy, distToPlayerM, footX, footZ) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({
            kind: 'sentinel_footstep',
            distanceM: distToPlayerM,
          });
          this.vfx.spawnFootstepDust(
            footX ?? enemy.x,
            VR_STAGE_CONFIG.floorY,
            footZ ?? enemy.z,
          );
          // 近距離（約10m以内）での重装ウォーカーの微細なカメラ揺れ（低刺激モード時は無効）
          if (!this.lowStimulus && distToPlayerM <= 10.5) {
            const proximity = clamp01(1 - distToPlayerM / 10.5);
            const shakeIntensity = 0.022 + proximity * 0.048;
            this.host.addCameraShake?.(shakeIntensity, 10.5);
          }
        },
        onEnemyDefeated: (enemy) => {
          this.handleEnemyDefeated(enemy);
        },
        onWaveCleared: (clearedWave, _nextWave) => {
          this.handleWaveClearedForEvolution(clearedWave);
        },
        onWalkerSpawned: () => {
          if (this.tutorialMainWavesStarted) {
            this.enqueueKacchoCombar('walker_spawn');
          }
        },
        onBossLaserSweepStart: () => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({ kind: 'boss_laser_sweep' });
          this.kacchoAdvice.tryEmitReversalChance(
            this.postDiveElapsedSec,
            'heavy',
          );
          this.syncKacchoAdviceFromController();
          if (!this.lowStimulus) {
            this.host.addCameraShake?.(0.24, 5.5);
          }
        },
        onBossSlamImpact: (enemy, radiusM, distToPlayerM) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({
            kind: 'boss_slam_impact',
            distanceM: distToPlayerM,
          });
          this.vfx.spawnBossSlamShockwave(
            enemy.x,
            VR_STAGE_CONFIG.floorY,
            enemy.z,
            radiusM,
          );
          if (this.destructiblesActive) {
            this.damageDestructiblesInRadius(enemy.x, enemy.z, radiusM, 90);
          }
          if (!this.lowStimulus) {
            this.host.addCameraShake?.(0.52, 4.8);
          }
        },
        onBossMissileLaunch: (spec) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({ kind: 'boss_missile_launch' });
          this.spawnBossMissileVisual(spec);
        },
        onBossArmorBreak: (enemy) => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          if (VR_BOSS_ATLAS_CONSTANTS.HITSTOP_BREAK_SEC > this.hitstopRemainingSec) {
            this.hitstopRemainingSec = VR_BOSS_ATLAS_CONSTANTS.HITSTOP_BREAK_SEC;
          }
          this.logic.removeWavesByEnemy(enemy.id);
          this.audio.playSe({ kind: 'boss_armor_break' });
          this.tryPlayAudienceCheer(state.missionTimeSec, true);
          this.vfx.spawnBossArmorBreakEffect(
            enemy.x,
            enemy.y + 2.3,
            enemy.z,
          );
          if (!this.lowStimulus) {
            this.host.addCameraShake?.(0.56, 4.5);
          }
          this.kacchoAdvice.tryEmitBigChance(
            this.postDiveElapsedSec,
            'atlas_break',
          );
          this.syncKacchoAdviceFromController();
          this.hudDirtyFlag = true;
        },
        onBossPhase2: () => {
          const state = this.logic.getState();
          if (state.phase !== 'stage' || state.outcome !== 'playing') return;
          this.audio.playSe({ kind: 'boss_phase2_alarm' });
          if (!this.lowStimulus) {
            this.host.addCameraShake?.(0.38, 5.2);
          }
          this.kacchoAdvice.tryEmitPaceClimax(this.postDiveElapsedSec);
          this.syncKacchoAdviceFromController();
          this.hudDirtyFlag = true;
        },
        onBossDefeatStart: (enemy) => {
          if (VR_BOSS_ATLAS_CONSTANTS.HITSTOP_DEFEAT_SEC > this.hitstopRemainingSec) {
            this.hitstopRemainingSec = VR_BOSS_ATLAS_CONSTANTS.HITSTOP_DEFEAT_SEC;
          }
          this.bossDefeatPos.x = enemy.x;
          this.bossDefeatPos.y = enemy.y;
          this.bossDefeatPos.z = enemy.z;
          this.bossDefeatExplosionsRemaining = 5;
          this.bossDefeatExplosionTimerSec = 0.05;
          this.vfx.spawnBossArmorBreakEffect(enemy.x, enemy.y + 2.4, enemy.z);
          this.audio.playSe({ kind: 'boss_defeat_climax' });
          if (!this.lowStimulus) {
            this.host.addCameraShake?.(0.58, 4.2);
          }
          this.triggerCustomKacchoCallout(
            'やった！！ATLAS-01 鎮圧完了だー！！',
            'proud',
            4.2,
            true,
            'gold',
          );
          this.hudDirtyFlag = true;
        },
      },
      host.maxAnisotropy,
    );

    const audioHost: VrCombatAudioHost = {
      getAudioContext: host.getAudioContext,
      isAudioMuted: host.isAudioMuted,
      getMasterVolume01: host.getMasterVolume01,
    };
    this.audio = createVrCombatAudioEngine(audioHost);
    this.vfx.setActive(false);
    this.vfx.setBlasterVisible(false);
  }

  public startStageCombat(params: StartVrStageCombatParams): boolean {
    if (this.disposed) return false;

    // 前ランの敵・弾・予告波・VFX・音・ヒットストップ・入力フラグ・進化・チュートリアル表示・ダイブ通信を 100% 破棄
    this.purgeTransientCombatObjects();
    this.resetEvolutionAndCombarState();
    this.diveComms.reset();
    this.audio.stopAllImmediate();
    this.enemies.stopAndClearAll();
    this.vfx.resetRun();
    this.tutorial.reset();
    this.tutorialMainWavesStarted = true;
    this.tutorialActiveWaveAttackId = null;
    this.tutorialNextWaveCooldownSec = 0;
    this.tutorialWaveSeq = 0;
    this.tutorialNovaHintTimerSec = 0;
    this.dataRelays = [];
    this.dataRelaysActive = false;
    this.consecutiveReversalStreak = 0;
    this.lastAudienceCheerSec = -999;
    this.relayRenderBuffer.length = 0;
    this.relayLinkRenderBuffer.length = 0;
    this.bossIntroBannerRemainingSec = 0;
    this.bossDefeatExplosionsRemaining = 0;
    this.bossDefeatExplosionTimerSec = 0;
    this.host.syncTutorialVisual?.(null);
    this.lastResultSummary = null;
    this.finishedRunId = -1;
    this.lastHandledReversalCount = 0;
    this.lastWaveIndex = 1;
    this.defeatedEnemyIds.clear();
    this.kacchoCooldowns.clear();

    this.zCardMods = computeZCardCombatModifiers(params.equippedCardIds ?? []);
    this.chronoCardSlowRemainingSec = 0;
    this.chronoPiercingReady = false;
    this.currentSuitCustom = params.suitCustom
      ? {
          colorId: params.suitCustom.colorId,
          headId: params.suitCustom.headId,
          shoulderId: params.suitCustom.shoulderId,
          backId: params.suitCustom.backId,
          purchasedIds: [...params.suitCustom.purchasedIds],
          worldUnlockedIds: [...params.suitCustom.worldUnlockedIds],
        }
      : createDefaultVrSuitCustomSave();
    this.activeArenaDef = getStageArenaDefinition(params.stageId);
    this.boostPadStates = createInitialBoostPadRuntimeStates(
      this.activeArenaDef.boostPads,
    );
    this.boostBuffState = createInitialBoostBuffState();
    this.host.syncBoostPadStates?.(this.boostPadStates);
    this.destructionPopup = null;
    this.destructionPopupRemainingSec = 0;
    this.bossLaserDestructibleTickAccSec = 0;
    if (params.stageId === 'sector02_cyber_takeshiba') {
      this.destructibles = createInitialSector02DestructibleStates();
      this.destructiblesActive = true;
      this.host.syncDestructibleStates?.(this.destructibles);
    } else {
      this.destructibles = [];
      this.destructiblesActive = false;
    }

    const logicStarted = this.logic.startRun({
      runId: params.runId,
      stageId: params.stageId,
      accessMode: params.accessMode,
      bestScoreSoFar: params.bestScoreSoFar,
    });
    if (!logicStarted) {
      this.combatSessionActive = false;
      this.vfx.setActive(false);
      this.vfx.setBlasterVisible(false);
      this.rebuildHudSnapshot('city', params.accessMode);
      this.notifyHudDirty();
      return false;
    }

    this.logic.setZCardModifiers(this.zCardMods);
    this.logic.setDodgeCooldownScale(1.0);
    const cardSfxKeys = getRequiredSfxKeysForEquippedCards(
      this.zCardMods.equippedCardIds,
    );
    for (let i = 0; i < cardSfxKeys.length; i += 1) {
      this.audio.preloadSfxKey?.(cardSfxKeys[i]);
    }
    // ボス戦・第2章開始時のみ、専用実録 .mp3 をオンデマンドでプリロード（第1章模擬戦の初期容量を増やさない）
    if (params.stageId === 'chapter1_boss_atlas') {
      for (let i = 0; i < VR_BOSS_ATLAS_ONDEMAND_SFX_KEYS.length; i += 1) {
        this.audio.preloadSfxKey?.(VR_BOSS_ATLAS_ONDEMAND_SFX_KEYS[i]);
      }
    } else if (params.stageId === 'sector02_cyber_takeshiba') {
      this.audio.preloadSfxKey?.('vr_warp');
      for (let i = 0; i < VR_SECTOR02_ONDEMAND_SFX_KEYS.length; i += 1) {
        this.audio.preloadSfxKey?.(VR_SECTOR02_ONDEMAND_SFX_KEYS[i]);
      }
    }

    const runTutorial =
      Boolean(params.runTutorial) && params.stageId === 'chapter1_lab';

    if (runTutorial) {
      this.tutorial.start(true);
      this.tutorialMainWavesStarted = false;
      this.tutorialActiveWaveAttackId = null;
      this.tutorialNextWaveCooldownSec = 0.75;
      this.tutorialWaveSeq = 0;
      this.tutorialDroneX = VR_TUTORIAL_CONSTANTS.DRONE_X;
      this.tutorialDroneZ = VR_TUTORIAL_CONSTANTS.DRONE_Z;
      this.logic.setTutorialPracticeWindowActive(false);
    } else {
      this.tutorial.start(false);
      this.tutorialMainWavesStarted = true;
      const enemiesStarted = this.enemies.startStageRun({
        runId: params.runId,
        stageId: params.stageId,
        accessMode: params.accessMode,
        missionTimeSec: 0,
        holdWaveAdvance:
          params.stageId === 'chapter1_lab' ||
          params.stageId === 'sector02_cyber_takeshiba',
      });
      if (!enemiesStarted) {
        this.logic.resetToCity();
        this.combatSessionActive = false;
        this.vfx.setActive(false);
        this.vfx.setBlasterVisible(false);
        this.rebuildHudSnapshot('city', params.accessMode);
        this.notifyHudDirty();
        return false;
      }
    }

    this.combatSessionActive = true;
    this.vfx.setActive(true);
    this.vfx.setLowStimulus(this.lowStimulus);
    this.ensureBlasterAttached(true);
    this.tacticalSuit?.applyCustomization(this.currentSuitCustom);
    this.tacticalSuit?.setSkinVariant(
      this.zCardMods.hasZeroInfinity ? 'zero_infinity' : 'standard',
    );
    this.tacticalSuit?.setActive(true);
    this.tacticalSuit?.setBoostIntensity(0);
    this.hasPrevPlayerPos = false;
    this.playerVelX = 0;
    this.playerVelZ = 0;

    // オーディオ準備（戦闘 BGM はフルダイブ閃光展開タイミングで開始し、先にワープ音を鳴らす）
    this.audio.unlockAndResume();
    this.audio.syncMasterAudio(
      this.host.isAudioMuted(),
      this.host.getMasterVolume01(),
    );
    this.audio.setPaused(false);
    const trackId: VrCombatBgmTrackId =
      params.stageId === 'practice_abstract'
        ? 'clean_lab_pulse'
        : 'zero_frontier_engage';
    this.diveTransitionActive = true;
    this.diveTransitionElapsedSec = 0;
    this.diveTransitionIsShort = Boolean(params.isRematch);
    this.diveBgmStarted = false;
    this.pendingBgmTrackId = trackId;
    this.pendingBgmInitialWave = params.stageId === 'chapter1_boss_atlas' ? 3 : 1;
    this.pendingBossIntroOnDiveOpen = params.stageId === 'chapter1_boss_atlas';
    this.pendingVsCardOnDiveOpen = shouldShowVrVsCard({
      stageId: params.stageId,
      isRematch: Boolean(params.isRematch),
      runTutorial,
    });
    this.vsCardActive = false;
    this.vsCardElapsedSec = 0;
    this.audio.playSe({
      kind: 'vr_dive_warp',
      heavy: !this.diveTransitionIsShort,
    });

    // PR #8: 戦闘開始0秒目の長文割り込み通信を廃止し、安全な1.6秒 VSカード顔見世へ移行（導入既読フラグは維持）
    if (runTutorial) {
      this.triggerCustomKacchoCallout(
        'まえの ひかる ゆか へ すすもう！',
        'happy',
        3.6,
        false,
      );
      this.syncTutorialVisualNow(0, 0, 0);
    } else if (params.stageId === 'chapter1_boss_atlas') {
      this.bossIntroBannerRemainingSec = 0;
      this.host.onBossAtlasIntroSeen?.();
    } else if (params.stageId === 'sector02_cyber_takeshiba') {
      this.host.onSector02IntroSeen?.();
    } else if (params.stageId === 'chapter1_lab') {
      this.host.onSector01IntroSeen?.();
    }
    this.emitKacchoDirectiveFrame(0);

    // 端末近接状態初期化
    const pose = this.host.getPlayerPose();
    this.prevPlayerX = pose.x;
    this.prevPlayerZ = pose.z;
    this.hasPrevPlayerPos = true;
    const nearInfo = this.host.isNearStageTerminal(pose.x, pose.z);
    this.nearbyTerminal = nearInfo.near;
    this.nearbyTerminalDistM = nearInfo.distM;

    this.rebuildHudSnapshot('stage', params.accessMode);
    this.notifyHudDirty();
    return true;
  }

  public skipTutorial(): boolean {
    if (this.disposed || !this.combatSessionActive || this.tutorialMainWavesStarted) {
      return false;
    }
    const res = this.tutorial.skip();
    if (!res.skipped) {
      return false;
    }
    this.audio.unlockAndResume();
    this.audio.playSe({ kind: 'vr_ui_click' });
    this.host.onTutorialCompleted?.();
    this.startMainWavesFromTutorial();
    return true;
  }

  /**
   * チュートリアル／自由練習モードから「模擬戦へ進む（START）」で本番 Wave 1 へ移行する。
   */
  public proceedToMainBattleFromTutorial(): boolean {
    if (this.disposed || !this.combatSessionActive || this.tutorialMainWavesStarted) {
      return false;
    }
    const res = this.tutorial.startMainBattle();
    if (!res.started) {
      return false;
    }
    this.audio.unlockAndResume();
    this.audio.playSe({ kind: 'terminal_activate' });
    this.host.onTutorialCompleted?.();
    this.startMainWavesFromTutorial();
    return true;
  }

  /**
   * ダイブ直後のオペレーター＆カッチョ通信をワンタップで即座にスキップする。
   */
  public skipDiveComms(): boolean {
    if (this.disposed || !this.combatSessionActive) {
      return false;
    }
    if (!this.diveComms.skip()) {
      return false;
    }
    this.audio.unlockAndResume();
    this.audio.playSe({ kind: 'vr_ui_click' });
    const st = this.logic.getState();
    this.hudDirtyFlag = true;
    this.rebuildHudSnapshot('stage', st.accessMode);
    this.notifyHudDirty();
    return true;
  }

  public selectEvolution(id: VrEvolutionId): boolean {
    if (
      this.disposed ||
      !this.combatSessionActive ||
      this.pendingEvolutionChoices === null
    ) {
      return false;
    }
    let validChoice = false;
    for (let i = 0; i < this.pendingEvolutionChoices.length; i += 1) {
      if (this.pendingEvolutionChoices[i].id === id) {
        validChoice = true;
        break;
      }
    }
    if (!validChoice) return false;
    if (!this.ownedEvolutions.includes(id)) {
      this.ownedEvolutions.push(id);
    }
    this.pendingEvolutionChoices = null;
    this.pendingEvolutionAfterWave = 0;

    this.audio.unlockAndResume();
    this.audio.playSe({ kind: 'evo_pick' });
    if (id === 'chrono_reverse') {
      this.audio.preloadSfxKey?.('vr_evo_chrono');
    } else if (id === 'bolt_step') {
      this.audio.preloadSfxKey?.('vr_evo_bolt');
    } else if (id === 'arc_impact') {
      this.audio.preloadSfxKey?.('vr_evo_heal');
    }

    const st = this.logic.getState();
    this.enemies.advanceToNextWave();
    const wave = this.enemies.getWaveProgress();
    this.lastWaveIndex = wave.waveIndex;

    const chosenDef = getEvolutionDefById(id);
    if (chosenDef) {
      this.triggerCustomKacchoCallout(
        `${chosenDef.shortNameJa} 装備！次いこう！`,
        'excited',
        2.5,
        true,
        'gold',
      );
    }
    this.hudDirtyFlag = true;
    this.rebuildHudSnapshot('stage', st.accessMode);
    this.notifyHudDirty();
    return true;
  }

  public isEvolutionSelectionOpen(): boolean {
    return this.combatSessionActive && this.pendingEvolutionChoices !== null;
  }

  public isDiveTransitionActive(): boolean {
    return this.combatSessionActive && this.diveTransitionActive;
  }

  public isVsCardActive(): boolean {
    return this.combatSessionActive && this.vsCardActive;
  }

  public skipVsCard(): boolean {
    if (this.disposed || !this.combatSessionActive || !this.vsCardActive) {
      return false;
    }
    this.vsCardActive = false;
    this.vsCardElapsedSec = 0;
    this.audio.unlockAndResume();
    this.audio.playSe({ kind: 'vr_ui_click' });
    const st = this.logic.getState();
    this.hudDirtyFlag = true;
    this.rebuildHudSnapshot('stage', st.accessMode);
    this.notifyHudDirty();
    return true;
  }

  public startStoryTheaterBgm(): void {
    if (this.disposed) return;
    this.audio.unlockAndResume();
    this.audio.syncMasterAudio(
      this.host.isAudioMuted(),
      this.host.getMasterVolume01(),
    );
    this.audio.setPaused(false);
    this.audio.startStoryBgm?.();
  }

  public stopStoryTheaterBgm(immediate = false): void {
    if (this.disposed) return;
    this.audio.stopStoryBgm?.(immediate ? 0.05 : 0.35);
  }

  public getPlayerSpeedMultiplier(): number {
    if (!this.combatSessionActive || this.pendingEvolutionChoices !== null) {
      return 1.0;
    }
    return computePlayerSpeedMultiplier(
      this.coreSiphonSpeedRemainingSec,
      this.boostBuffState.speedRemainingSec,
    );
  }

  public stopAndPurgeAll(phase: VrScenePhase, accessMode: VrAccessMode): void {
    this.releaseAllCombatInputs();
    this.purgeTransientCombatObjects();
    this.resetEvolutionAndCombarState();
    this.diveComms.reset();

    // チュートリアル 3D ガイドと状態を完全クリーンアップ（本番 Wave や街へ一切残さない）
    this.tutorial.reset();
    this.tutorialMainWavesStarted = true;
    this.tutorialActiveWaveAttackId = null;
    this.tutorialNextWaveCooldownSec = 0;
    this.tutorialNovaHintTimerSec = 0;
    this.dataRelays = [];
    this.dataRelaysActive = false;
    if (this.destructiblesActive) {
      const restored = createInitialSector02DestructibleStates();
      this.host.syncDestructibleStates?.(restored);
    }
    this.destructibles = [];
    this.destructiblesActive = false;
    this.destructionPopup = null;
    this.destructionPopupRemainingSec = 0;
    this.bossLaserDestructibleTickAccSec = 0;
    this.consecutiveReversalStreak = 0;
    this.lastAudienceCheerSec = -999;
    this.relayRenderBuffer.length = 0;
    this.relayLinkRenderBuffer.length = 0;
    this.vfx.syncSniperLasers([]);
    this.vfx.syncDataRelays([], []);
    this.host.syncTutorialVisual?.(null);

    // ブラスター・タクティカルVRスーツ・戦闘構えIKを確実に解除（街での残存 0 件・普段着100%復元）
    this.vfx.setBlasterVisible(false);
    this.vfx.attachPlayerBlaster(null);
    this.tacticalSuit?.setActive(false);
    this.combatPose?.reset();
    const playerModel = this.host.getPlayerModel();
    if (playerModel) {
      playerModel.mixer.update(0);
      playerModel.root.updateMatrixWorld(true);
    }
    this.attachedPlayerModel = null;
    this.blasterAttachPending = false;

    this.enemies.enforceSafetyMode(phase, accessMode);
    this.enemies.stopAndClearAll();
    this.vfx.resetRun();
    this.vfx.setActive(false);
    this.audio.stopAllImmediate();

    if (phase === 'city' || phase === 'returning' || accessMode === 'disabled') {
      this.logic.resetToCity();
    } else {
      this.logic.setPhaseAndMode(phase, accessMode);
    }

    if (phase !== 'result') {
      this.lastResultSummary = null;
    }

    this.combatSessionActive = false;
    this.defeatedEnemyIds.clear();
    this.host.onKacchoDirective?.(null);

    this.rebuildHudSnapshot(phase, accessMode);
    this.notifyHudDirty();
  }

  public setPaused(paused: boolean): void {
    if (paused) {
      this.releaseAllCombatInputs();
      this.hitstopRemainingSec = 0;
      this.lowShieldPulseTimerSec = 0;
      this.resetCameraFovOffset();
    }
    this.logic.setPaused(paused);
    this.audio.setPaused(paused);
    const st = this.logic.getState();
    this.rebuildHudSnapshot(st.phase, st.accessMode);
    this.notifyHudDirty();
  }

  public setLowStimulus(lowStimulus: boolean): void {
    if (this.lowStimulus === lowStimulus) return;
    this.lowStimulus = lowStimulus;
    this.vfx.setLowStimulus(lowStimulus);
    const st = this.logic.getState();
    this.rebuildHudSnapshot(st.phase, st.accessMode);
    this.notifyHudDirty();
  }

  public isLowStimulus(): boolean {
    return this.lowStimulus;
  }

  public setMoveInput(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      this.moveInputX = 0;
      this.moveInputY = 0;
      return;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      this.moveInputX = x / len;
      this.moveInputY = y / len;
    } else {
      this.moveInputX = x;
      this.moveInputY = y;
    }
  }

  public getMoveInput(): { x: number; y: number } {
    return { x: this.moveInputX, y: this.moveInputY };
  }

  public setPulseFireHeld(held: boolean, eventRunId?: number): void {
    if (!held) {
      if (this.pulseFireHeld) {
        this.pulseFireHeld = false;
        this.hudDirtyFlag = true;
      }
      return;
    }

    const st = this.logic.getState();
    const effectiveRunId = eventRunId ?? st.runId;
    if (
      st.phase !== 'stage' ||
      st.outcome !== 'playing' ||
      st.isPaused ||
      this.diveTransitionActive ||
      this.vsCardActive ||
      this.pendingEvolutionChoices !== null ||
      effectiveRunId !== st.runId ||
      st.runId <= 0
    ) {
      this.pulseFireHeld = false;
      return;
    }

    this.audio.unlockAndResume();
    if (!this.pulseFireHeld) {
      this.pulseFireHeld = true;
      this.hudDirtyFlag = true;
      // 押下直後に即座に初弾を試行し、iPad 単タップ連射でも高い応答性を確保（回避動作中はキャンセル保護）
      if (st.dodgeActiveRemainingSec <= 0) {
        const pose = this.host.getPlayerPose();
        this.tryFirePulseShot(
          st,
          pose.x,
          pose.y,
          pose.z,
          pose.yaw,
          effectiveRunId,
        );
      }
    }
  }

  public triggerDodge(eventRunId?: number): boolean {
    const st = this.logic.getState();
    if (
      st.phase !== 'stage' ||
      st.outcome !== 'playing' ||
      st.isPaused ||
      this.diveTransitionActive ||
      this.vsCardActive ||
      this.pendingEvolutionChoices !== null
    ) {
      return false;
    }

    this.audio.unlockAndResume();
    const effectiveRunId = eventRunId ?? st.runId;
    const pose = this.host.getPlayerPose();

    // カメラ基準の仮想スティック移動ベクトルをワールド XZ へ投影
    let worldMoveX = 0;
    let worldMoveZ = 0;
    const stickMag = Math.hypot(this.moveInputX, this.moveInputY);
    if (stickMag > 0.05) {
      const cam = this.host.getCamera();
      cam.getWorldDirection(this.scratchCamForward);
      let fx = this.scratchCamForward.x;
      let fz = this.scratchCamForward.z;
      const fLen = Math.hypot(fx, fz);
      if (fLen > 1e-5) {
        fx /= fLen;
        fz /= fLen;
      } else {
        fx = Math.sin(pose.yaw);
        fz = Math.cos(pose.yaw);
      }
      // 右手系 Y-up: right = forward × up = (-fz, 0, fx)
      const rx = -fz;
      const rz = fx;
      worldMoveX = rx * this.moveInputX + fx * this.moveInputY;
      worldMoveZ = rz * this.moveInputX + fz * this.moveInputY;
    }

    // 反転成立時に吸収元座標を取得できるよう、tryStartDodge 実行前にアクティブ波座標を控える
    const preWaves = st.activeWaves;

    const result = this.logic.tryStartDodge({
      eventRunId: effectiveRunId,
      moveInputX: worldMoveX,
      moveInputZ: worldMoveZ,
      playerYaw: pose.yaw,
      playerX: pose.x,
      playerZ: pose.z,
      playerRadiusM: VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
    });

    if (!result.started) {
      return false;
    }

    // 射撃中の即時回避キャンセル（マルチタッチ長押し pulseFireHeld は維持したまま射撃硬直のみ即解除）
    this.armRecoil01 = 0;
    this.recentFireTimerSec = 0;

    // 進化「ボルト・ステップ」＆ Z-カード「サンダー・ファントム」: 回避地点に電撃／感電スロー残像リングを残す
    if (this.zCardMods.hasThunderPhantom) {
      this.spawnBoltStepRing(pose.x, pose.y, pose.z, {
        durationSec: 2.8,
        radiusM: 3.4,
        tickDamage: 12,
        slowsEnemies: true,
      });
    } else if (this.ownedEvolutions.includes('bolt_step')) {
      this.spawnBoltStepRing(pose.x, pose.y, pose.z);
    }

    this.audio.playSe({ kind: 'dodge_step' });

    if (result.reversalTriggered) {
      const sourcePos = this.findWaveSourcePosition(
        preWaves,
        result.reversedAttackIds,
        pose.x,
        pose.y,
        pose.z,
      );
      this.handleReversalSuccess({
        playerX: pose.x,
        playerY: pose.y,
        playerZ: pose.z,
        sourceX: sourcePos.x,
        sourceY: sourcePos.y,
        sourceZ: sourcePos.z,
        energyGain: result.totalEnergyGained,
        comboMultiplier: result.comboMultiplierAfter,
        heavy: result.heaviestStrength === 'heavy',
        novaBecameReady: result.novaBecameReady,
        grade: result.reversalGrade === 'perfect' ? 'perfect' : 'good',
        sourceEnemyIds: result.reversedSourceEnemyIds,
      });
    } else {
      // 飛来中の敵プラズマ弾が着弾直前ウィンドウ（PERFECT 0.22s / GOOD 0.36s + カード拡張）内なら反転を成立させる
      this.tryTriggerEnemyProjectileReversal(
        effectiveRunId,
        pose.x,
        pose.y,
        pose.z,
      );
    }

    this.hudDirtyFlag = true;
    return true;
  }

  public triggerZeroNova(eventRunId?: number): boolean {
    const st = this.logic.getState();
    if (
      st.phase !== 'stage' ||
      st.outcome !== 'playing' ||
      st.isPaused ||
      this.diveTransitionActive ||
      this.vsCardActive ||
      this.pendingEvolutionChoices !== null
    ) {
      return false;
    }

    this.audio.unlockAndResume();
    const effectiveRunId = eventRunId ?? st.runId;
    const result = this.logic.tryCastZeroNova({ eventRunId: effectiveRunId });
    if (!result.activated) {
      return false;
    }

    this.energyFullIdleSec = 0;
    const pose = this.host.getPlayerPose();
    this.novaPose01 = 1.0;
    // 必殺技発動時は飛来中の敵プラズマ弾も一掃する
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      this.enemyProjectilePool[i].active = false;
    }
    this.enemyProjectileRenderBuffer.length = 0;
    this.vfx.syncEnemyProjectiles(this.enemyProjectileRenderBuffer);

    this.novaFlash01 = this.lowStimulus ? 0.38 : 0.9;
    this.novaFxElapsedSec = 0;
    this.novaCutinSeq += 1;
    this.novaCutinRemainingSec = VR_COMBAT_CONSTANTS.ZERO_NOVA_CUTIN_DURATION_SEC;

    const specialId = this.zCardMods.specialMoveId;
    if (specialId === 'tri_missile') {
      this.executeTriMissileSpecial(pose.x, pose.y, pose.z, pose.yaw);
    } else if (specialId === 'plasma_blade') {
      this.executePlasmaBladeSpecial(pose.x, pose.y, pose.z, pose.yaw);
    } else if (specialId === 'atlas_buster') {
      this.executeAtlasBusterSpecial(pose.x, pose.y, pose.z, pose.yaw);
    } else {
      // 標準必殺技『ZERO NOVA』
      this.audio.playSe({ kind: 'zero_nova_cast' });
      this.vfx.spawnZeroNovaDome(
        pose.x,
        pose.y,
        pose.z,
        VR_COMBAT_CONSTANTS.ZERO_NOVA_RADIUS_M,
      );

      const novaRes: VrEnemyNovaResult = this.enemies.applyAreaNova(
        pose.x,
        pose.z,
        VR_COMBAT_CONSTANTS.ZERO_NOVA_RADIUS_M,
        VR_COMBAT_CONSTANTS.ZERO_NOVA_DAMAGE,
        VR_COMBAT_CONSTANTS.ZERO_NOVA_STUN_SEC,
      );
      this.damageDataRelaysInRadius(
        pose.x,
        pose.z,
        VR_COMBAT_CONSTANTS.ZERO_NOVA_RADIUS_M,
        VR_COMBAT_CONSTANTS.ZERO_NOVA_DAMAGE,
        this.logic.getMissionTimeSec(),
      );
      if (this.destructiblesActive) {
        this.damageDestructiblesInRadius(
          pose.x,
          pose.z,
          VR_COMBAT_CONSTANTS.ZERO_NOVA_RADIUS_M,
          VR_COMBAT_CONSTANTS.ZERO_NOVA_DAMAGE,
        );
      }

      const hasArcImpact = this.ownedEvolutions.includes('arc_impact');
      let arcHealed = false;
      const sparkCount = this.lowStimulus ? 6 : 14;
      for (let i = 0; i < novaRes.hitEnemies.length; i += 1) {
        const hitEnemy = novaRes.hitEnemies[i];
        if (hasArcImpact) {
          const distM = Math.hypot(hitEnemy.x - pose.x, hitEnemy.z - pose.z);
          if (distM <= VR_COMBAT_CONSTANTS.EVO_ARC_IMPACT_MAX_DIST_M) {
            if (hitEnemy.alive) {
              const extraDmg = Math.round(
                VR_COMBAT_CONSTANTS.ZERO_NOVA_DAMAGE *
                  (VR_COMBAT_CONSTANTS.EVO_ARC_IMPACT_DAMAGE_MULT - 1),
              );
              if (extraDmg > 0) {
                this.enemies.applyDamageToEnemy(hitEnemy.id, extraDmg);
              }
            }
            if (!arcHealed) {
              arcHealed = true;
              this.logic.healShield(VR_COMBAT_CONSTANTS.EVO_ARC_IMPACT_HEAL_HP);
              this.audio.playSe({ kind: 'evo_heal' });
            }
          }
        }
        this.vfx.spawnHitSparks(
          hitEnemy.x,
          hitEnemy.y + hitEnemy.aimHeightOffsetM,
          hitEnemy.z,
          'electric',
          sparkCount,
        );
      }

      if (novaRes.hitCount > 0) {
        this.audio.playSe({ kind: 'nova_hit' });
        this.triggerSpecialHitPopup('zero_nova', novaRes.hitCount);
        if (VR_COMBAT_CONSTANTS.ZERO_NOVA_HITSTOP_SEC > this.hitstopRemainingSec) {
          this.hitstopRemainingSec = VR_COMBAT_CONSTANTS.ZERO_NOVA_HITSTOP_SEC;
        }
      }

      // カメラ衝撃演出：約 0.26 秒の強めパンチシェイク＋FOV +7.5° パルス開始
      if (!this.lowStimulus) {
        this.host.addCameraShake?.(0.46, 5.2);
      }
    }

    // チュートリアル Step 4（ゼロ・ノヴァ試射）＆自由練習モード中の処理
    if (!this.tutorialMainWavesStarted) {
      this.tutorialActiveWaveAttackId = null;
      this.tutorialNextWaveCooldownSec = 1.1;
      this.audio.playSe({ kind: 'nova_hit' });
      if (VR_COMBAT_CONSTANTS.ZERO_NOVA_HITSTOP_SEC > this.hitstopRemainingSec) {
        this.hitstopRemainingSec = VR_COMBAT_CONSTANTS.ZERO_NOVA_HITSTOP_SEC;
      }
      this.vfx.spawnHitSparks(
        this.tutorialDroneX,
        VR_TUTORIAL_CONSTANTS.DRONE_Y,
        this.tutorialDroneZ,
        'electric',
        this.lowStimulus ? 6 : 16,
      );
      const novaTutRes = this.tutorial.recordZeroNovaPracticeCast();
      if (novaTutRes.enteredFreePractice) {
        this.host.onTutorialCompleted?.();
        this.triggerCustomKacchoCallout(
          'ゼロ・ノヴァ炸裂！自由練習モードだ！好きなだけ試して「模擬戦へ進む」へ！',
          'proud',
          4.2,
          true,
          'gold',
        );
      } else if (this.tutorial.isInFreePractice()) {
        this.triggerCustomKacchoCallout(
          'ナイス『ゼロ・ノヴァ』！準備OKなら右上の「模擬戦へ進む」を押そう！',
          'excited',
          3.4,
          true,
          'gold',
        );
      }
      this.hudDirtyFlag = true;
      this.rebuildHudSnapshot('stage', st.accessMode);
      this.notifyHudDirty();
      return true;
    }

    this.checkVictoryCompletion();
    this.hudDirtyFlag = true;
    this.rebuildHudSnapshot('stage', st.accessMode);
    this.notifyHudDirty();
    return true;
  }

  public triggerTerminalActivate(eventRunId?: number): boolean {
    const st = this.logic.getState();
    if (
      st.phase !== 'stage' ||
      st.outcome !== 'playing' ||
      st.isPaused ||
      this.diveTransitionActive ||
      this.vsCardActive ||
      this.pendingEvolutionChoices !== null
    ) {
      return false;
    }

    const pose = this.host.getPlayerPose();
    const nearInfo = this.host.isNearStageTerminal(pose.x, pose.z);
    this.nearbyTerminal = nearInfo.near;
    this.nearbyTerminalDistM = nearInfo.distM;
    if (!nearInfo.near) {
      return false;
    }

    this.audio.unlockAndResume();
    const effectiveRunId = eventRunId ?? st.runId;
    const result = this.logic.tryActivateTerminal({ eventRunId: effectiveRunId });
    if (!result.activated) {
      return false;
    }

    this.host.triggerStageTerminalVisual();
    this.enemies.notifyTerminalActivated(this.logic.getMissionTimeSec());
    this.audio.playSe({ kind: 'terminal_activate' });
    this.vfx.spawnHitSparks(
      pose.x,
      pose.y + 1.15,
      pose.z,
      'cyan',
      this.lowStimulus ? 6 : 12,
    );

    if (result.novaBecameReady) {
      this.audio.playSe({ kind: 'nova_ready' });
      this.enqueueKacchoCombar('energy_full');
    }

    this.checkVictoryCompletion();
    this.hudDirtyFlag = true;
    this.rebuildHudSnapshot(this.logic.getState().phase, st.accessMode);
    this.notifyHudDirty();
    return true;
  }

  public releaseAllCombatInputs(): void {
    const hadAny =
      this.moveInputX !== 0 || this.moveInputY !== 0 || this.pulseFireHeld;
    this.moveInputX = 0;
    this.moveInputY = 0;
    this.pulseFireHeld = false;
    if (hadAny) {
      this.hudDirtyFlag = true;
    }
  }

  public playUiClickSe(): void {
    if (this.disposed) return;
    this.audio.unlockAndResume();
    this.audio.syncMasterAudio(
      this.host.isAudioMuted(),
      this.host.getMasterVolume01(),
    );
    this.audio.playSe({ kind: 'ui_confirm', heavy: false });
  }

  public preloadLobbySfx(): void {
    if (this.disposed) return;
    this.audio.syncMasterAudio(
      this.host.isAudioMuted(),
      this.host.getMasterVolume01(),
    );
    for (let i = 0; i < VR_LOBBY_ONDEMAND_SFX_KEYS.length; i += 1) {
      this.audio.preloadSfxKey?.(VR_LOBBY_ONDEMAND_SFX_KEYS[i]);
    }
  }

  public playLobbySe(event: VrCombatSePayload): void {
    if (this.disposed) return;
    this.audio.syncMasterAudio(
      this.host.isAudioMuted(),
      this.host.getMasterVolume01(),
    );
    this.audio.playSe(event);
  }

  public abortRun(): VrCombatResultSummary | null {
    const st = this.logic.getState();
    const summary = this.logic.abortRun(st.runId);
    if (!summary) {
      return null;
    }
    this.handleCombatFinished(summary);
    return summary;
  }

  public getHudSnapshot(): VrCombatHudSnapshot {
    return this.hudSnapshot;
  }

  public update(
    dt: number,
    phase: VrScenePhase,
    accessMode: VrAccessMode,
  ): boolean {
    if (this.disposed) return false;

    this.audio.syncMasterAudio(
      this.host.isAudioMuted(),
      this.host.getMasterVolume01(),
    );

    // 街・ロビー・退場中・VR無効時は 100% パージ維持
    if (
      phase === 'city' ||
      phase === 'returning' ||
      phase === 'lobby' ||
      phase === 'briefing' ||
      accessMode === 'disabled'
    ) {
      const needsPurge =
        this.combatSessionActive ||
        this.attachedPlayerModel !== null ||
        this.pulseFireHeld ||
        this.lastResultSummary !== null;
      if (needsPurge) {
        this.stopAndPurgeAll(phase, accessMode);
        return true;
      }
      if (
        this.hudSnapshot.phase !== phase ||
        this.hudSnapshot.accessMode !== accessMode ||
        this.hudSnapshot.active
      ) {
        this.rebuildHudSnapshot(phase, accessMode);
        return true;
      }
      return false;
    }

    // リザルト表示中: 結果データのみ維持し戦闘アクションは完全停止
    if (phase === 'result') {
      if (this.pulseFireHeld || this.moveInputX !== 0 || this.moveInputY !== 0) {
        this.releaseAllCombatInputs();
      }
      if (this.combatSessionActive) {
        this.combatSessionActive = false;
        this.vfx.setBlasterVisible(false);
        this.vfx.syncProjectiles([]);
        this.vfx.syncEnemyProjectiles([]);
        this.vfx.syncTelegraphs([]);
        this.vfx.syncBossLaserBeam(null);
        this.vfx.syncBossMissiles([]);
        this.tacticalSuit?.setBoostIntensity(0);
        this.audio.stopBgm(false);
      }
      const changed =
        this.hudDirtyFlag ||
        this.hudSnapshot.phase !== 'result' ||
        this.hudSnapshot.accessMode !== accessMode;
      if (changed) {
        this.hudDirtyFlag = false;
        this.rebuildHudSnapshot('result', accessMode);
        return true;
      }
      return false;
    }

    // phase === 'stage'
    const stateBefore = this.logic.getState();

    // 途中モード制限チェック（family で模擬戦・ボス戦が残るのを防ぐ）
    if (
      accessMode === 'family' &&
      stateBefore.stageId !== null &&
      stateBefore.stageId !== 'practice_abstract'
    ) {
      this.stopAndPurgeAll('lobby', accessMode);
      return true;
    }

    // プレイヤーモデル遅延ロード完了後の自動ブラスター＆VRスーツアタッチ
    if (
      this.blasterAttachPending ||
      this.attachedPlayerModel !== this.host.getPlayerModel()
    ) {
      this.ensureBlasterAttached(true);
      this.tacticalSuit?.applyCustomization(this.currentSuitCustom);
      this.tacticalSuit?.setSkinVariant(
        this.zCardMods.hasZeroInfinity ? 'zero_infinity' : 'standard',
      );
      this.tacticalSuit?.setActive(true);
    }

    // ポーズ中 or Wave間能力進化選択中: 戦闘シミュレーションを一切進めない
    if (stateBefore.isPaused || this.pendingEvolutionChoices !== null) {
      if (this.pulseFireHeld || this.moveInputX !== 0 || this.moveInputY !== 0) {
        this.releaseAllCombatInputs();
      }
      this.hitstopRemainingSec = 0;
      if (
        this.hudDirtyFlag ||
        (stateBefore.isPaused && !this.hudSnapshot.isPaused) ||
        (this.pendingEvolutionChoices !== null &&
          this.hudSnapshot.pendingEvolutionChoices === null)
      ) {
        this.hudDirtyFlag = false;
        this.rebuildHudSnapshot('stage', accessMode);
        return true;
      }
      return false;
    }

    if (stateBefore.outcome !== 'playing') {
      if (this.hudDirtyFlag) {
        this.hudDirtyFlag = false;
        this.rebuildHudSnapshot('stage', accessMode);
        return true;
      }
      return false;
    }

    const rawDt = Math.min(
      Math.max(Number.isFinite(dt) ? dt : 0, 0),
      VR_COMBAT_CONSTANTS.MAX_DT_SEC,
    );

    // PR #7: フルダイブ演出（通常 2.0s / 即再戦 0.6s）中はタイマー・敵攻撃・入力を保護し FOV と同期演出のみ駆動
    if (this.diveTransitionActive) {
      if (this.pulseFireHeld || this.moveInputX !== 0 || this.moveInputY !== 0) {
        this.releaseAllCombatInputs();
      }
      this.diveTransitionElapsedSec += rawDt;
      const diveEval = computeVrDiveTransitionState({
        elapsedSec: this.diveTransitionElapsedSec,
        isShortRematch: this.diveTransitionIsShort,
        lowStimulus: this.lowStimulus,
        stageId: stateBefore.stageId,
      });

      if (diveEval.phase === 'flash' && !this.diveBgmStarted && this.pendingBgmTrackId) {
        this.diveBgmStarted = true;
        this.audio.startBgm(this.pendingBgmTrackId, this.pendingBgmInitialWave);
      }

      if (Math.abs(diveEval.fovOffsetDeg - this.lastAppliedFovOffsetDeg) > 1e-3) {
        this.lastAppliedFovOffsetDeg = diveEval.fovOffsetDeg;
        this.host.setCameraFovOffsetDeg?.(diveEval.fovOffsetDeg);
      }

      if (!diveEval.active) {
        this.diveTransitionActive = false;
        this.diveTransitionElapsedSec = -1;
        if (!this.diveBgmStarted && this.pendingBgmTrackId) {
          this.diveBgmStarted = true;
          this.audio.startBgm(this.pendingBgmTrackId, this.pendingBgmInitialWave);
        }
        this.pendingBgmTrackId = null;
        if (Math.abs(this.lastAppliedFovOffsetDeg) > 1e-4) {
          this.lastAppliedFovOffsetDeg = 0;
          this.host.setCameraFovOffsetDeg?.(0);
        }
        if (this.pendingVsCardOnDiveOpen) {
          this.pendingVsCardOnDiveOpen = false;
          this.pendingBossIntroOnDiveOpen = false;
          this.vsCardActive = true;
          this.vsCardElapsedSec = 0;
          if (stateBefore.stageId === 'chapter1_boss_atlas') {
            this.audio.playSe({ kind: 'boss_intro_warning' });
          } else {
            this.audio.playSe({ kind: 'ui_confirm', heavy: true });
          }
        } else if (this.pendingBossIntroOnDiveOpen) {
          this.pendingBossIntroOnDiveOpen = false;
          this.bossIntroBannerRemainingSec =
            VR_BOSS_ATLAS_CONSTANTS.INTRO_BANNER_DURATION_SEC;
          this.audio.playSe({ kind: 'boss_intro_warning' });
        }
      }

      this.emitKacchoDirectiveFrame(0);
      this.hudDirtyFlag = false;
      this.rebuildHudSnapshot('stage', accessMode);
      return true;
    }

    // PR #8: 戦闘開始直前の安全な 1.6 秒 VS カード顔見世中は敵攻撃・ミッションタイマーを完全待機
    if (this.vsCardActive) {
      if (this.pulseFireHeld || this.moveInputX !== 0 || this.moveInputY !== 0) {
        this.releaseAllCombatInputs();
      }
      this.vsCardElapsedSec += rawDt;
      const vsEval = evaluateVrVsCardState({
        stageId: stateBefore.stageId,
        elapsedSec: this.vsCardElapsedSec,
      });
      if (!vsEval) {
        this.vsCardActive = false;
        this.vsCardElapsedSec = 0;
      }
      this.emitKacchoDirectiveFrame(0);
      this.hudDirtyFlag = false;
      this.rebuildHudSnapshot('stage', accessMode);
      return true;
    }

    // 反転成功時の極短スローモーション（約0.10s間、戦闘シミュレーション側の combatDt のみ 0.15x。カメラ・入力・HUDは rawDt で独立動作）
    let combatDt = rawDt;
    if (this.hitstopRemainingSec > 0) {
      this.hitstopRemainingSec = Math.max(0, this.hitstopRemainingSec - rawDt);
      combatDt = rawDt * VR_COMBAT_CONSTANTS.REVERSAL_TIME_SCALE;
    }

    // UI演出・リコイル・カッチョコムバー更新（実時間 rawDt 独立動作）
    this.stepUiTimers(rawDt);

    // PR #8: プラズマブレード改＆アトラスバスターの多段階シーケンス更新（実時間 rawDt でキレのあるテンポ）
    this.updatePlasmaBladeSequence(rawDt);
    this.updateAtlasBusterSequence(rawDt);

    // 1. 回避ステップ移動 ＆ CollisionWorld 壁/柱/端末衝突解決（実時間 rawDt で引っかかりゼロ）
    const pose = this.host.getPlayerPose();
    let playerX = pose.x;
    let playerY = pose.y;
    let playerZ = pose.z;
    let playerYaw = pose.yaw;

    if (stateBefore.dodgeActiveRemainingSec > 0 && rawDt > 0) {
      const colWorld = this.host.getCollisionWorld();
      const totalStepM =
        VR_COMBAT_CONSTANTS.DODGE_SPEED_MPS *
        this.zCardMods.dodgeDistanceScale *
        rawDt;
      const substeps =
        totalStepM > DODGE_MAX_SUBSTEP_M
          ? Math.min(4, Math.ceil(totalStepM / DODGE_MAX_SUBSTEP_M))
          : 1;
      const stepPerSub = totalStepM / substeps;

      for (let s = 0; s < substeps; s += 1) {
        const nextX = playerX + stateBefore.dashDirX * stepPerSub;
        const nextZ = playerZ + stateBefore.dashDirZ * stepPerSub;
        const resolved = colWorld.resolveHorizontalCollision(
          nextX,
          playerY,
          nextZ,
          VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
          PLAYER_HEIGHT_M,
        );
        if (this.activeArenaDef.shape === 'rect') {
          const clamped = clampPositionToStageArena(
            resolved.x,
            resolved.z,
            VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
            this.activeArenaDef,
          );
          playerX = clamped.x;
          playerZ = clamped.z;
        } else {
          playerX = resolved.x;
          playerZ = resolved.z;
        }
      }
      playerY = colWorld.getGroundHeightAtY(playerX, playerZ, playerY);
      this.host.setPlayerPositionAndYaw(playerX, playerY, playerZ);
    }

    // 1b. PR #5: 戦術ブーストパッド 4基 踏破判定＆バフタイマー更新（速度1.55x・EN+20・回避CD0.65x・FOV・vr_warp.mp3）
    if (
      this.activeArenaDef.boostPads.length > 0 ||
      this.boostBuffState.speedRemainingSec > 0 ||
      this.boostBuffState.dodgeCooldownRemainingSec > 0
    ) {
      const prevSpeedActive = this.boostBuffState.speedRemainingSec > 0;
      const boostRes = stepBoostPadsAndBuff({
        dtSec: rawDt,
        playerX,
        playerZ,
        pads: this.activeArenaDef.boostPads,
        padStates: this.boostPadStates,
        buffState: this.boostBuffState,
        currentEnergy: stateBefore.energy,
        maxEnergy: stateBefore.maxEnergy,
      });
      this.boostPadStates = boostRes.nextPadStates;
      this.boostBuffState = boostRes.nextBuffState;
      this.logic.setDodgeCooldownScale(
        computeDodgeCooldownScale(this.boostBuffState.dodgeCooldownRemainingSec),
      );
      this.host.syncBoostPadStates?.(this.boostPadStates);

      if (boostRes.triggered) {
        const energyGrant = this.logic.grantBonusEnergy(
          VR_BOOST_PAD_CONSTANTS.ENERGY_GAIN,
        );
        this.audio.playSe({ kind: 'boost_pad_trigger' });
        this.vfx.spawnHitSparks(
          playerX,
          playerY + 0.35,
          playerZ,
          'cyan',
          this.lowStimulus ? 6 : 12,
        );
        if (boostRes.isFirstActivation) {
          this.triggerCustomKacchoCallout(
            'ブースト加速！一気に駆け抜けろ！',
            'excited',
            2.8,
            true,
            'cyan',
          );
        }
        if (energyGrant.novaBecameReady) {
          this.audio.playSe({ kind: 'nova_ready' });
          this.enqueueKacchoCombar('energy_full');
        }
        this.hudDirtyFlag = true;
      } else if (
        prevSpeedActive &&
        this.boostBuffState.speedRemainingSec <= 0
      ) {
        this.hudDirtyFlag = true;
      }
    }

    // PR #10A: タクティカルVRスーツのオーラ光輪・ホロウィング脈動・プリズム発光更新（毎フレーム GC ゼロ）
    this.tacticalSuit?.update(rawDt);

    // プレイヤー水平移動ベクトルを平滑推定（ウォーカー偏差3連プラズマ砲撃の先読みに使用）
    if (this.hasPrevPlayerPos && rawDt > 1e-4) {
      const instVx = (playerX - this.prevPlayerX) / rawDt;
      const instVz = (playerZ - this.prevPlayerZ) / rawDt;
      const clampedVx = Math.max(-16, Math.min(16, instVx));
      const clampedVz = Math.max(-16, Math.min(16, instVz));
      const velBlend = Math.min(1, rawDt * 10.0);
      this.playerVelX += (clampedVx - this.playerVelX) * velBlend;
      this.playerVelZ += (clampedVz - this.playerVelZ) * velBlend;
    }
    this.prevPlayerX = playerX;
    this.prevPlayerZ = playerZ;
    this.hasPrevPlayerPos = true;

    // 2. 戦闘ロジック更新（スローモーション中は combatDt で戦闘シミュレーションのみ減速）
    const logicEvents = this.logic.step(
      combatDt,
      playerX,
      playerZ,
      VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
    );
    this.processLogicEvents(
      logicEvents,
      playerX,
      playerY,
      playerZ,
      stateBefore.activeWaves,
    );

    const stateAfter = this.logic.getState();
    if (stateAfter.outcome !== 'playing') {
      this.hudDirtyFlag = false;
      this.rebuildHudSnapshot(stateAfter.phase, accessMode);
      return true;
    }

    // 進化「クロノ・リバース」＆ Z-カード「クロノ・ディストーション」＆「サンダー・ファントム」敵スロー計算
    if (this.chronoSlowRemainingSec > 0) {
      this.chronoSlowRemainingSec = Math.max(
        0,
        this.chronoSlowRemainingSec - combatDt,
      );
    }
    if (this.chronoCardSlowRemainingSec > 0) {
      this.chronoCardSlowRemainingSec = Math.max(
        0,
        this.chronoCardSlowRemainingSec - combatDt,
      );
    }
    let enemyTimeScale = computeEnemyTimeScale(this.chronoSlowRemainingSec);
    if (this.chronoCardSlowRemainingSec > 0) {
      enemyTimeScale = Math.min(enemyTimeScale, 0.4);
    }
    if (this.isAnyEnemyInsideThunderSlowRing()) {
      enemyTimeScale = Math.min(enemyTimeScale, 0.65);
    }

    // 3. チュートリアル進行 OR 本番敵AI＆アニメーション更新（combatDt × クロノスロー）
    if (!this.tutorialMainWavesStarted) {
      this.updateTutorialFlow(combatDt, stateAfter, playerX, playerY, playerZ);
    } else {
      this.enemies.update(
        combatDt,
        stateAfter.missionTimeSec,
        playerX,
        playerY,
        playerZ,
        this.playerVelX,
        this.playerVelZ,
        enemyTimeScale,
      );
    }

    // Wave間3択進化オーバーレイが今フレームで開いた場合は即座に一時停止して HUD 反映
    if (this.pendingEvolutionChoices !== null) {
      this.hudDirtyFlag = false;
      this.rebuildHudSnapshot('stage', accessMode);
      return true;
    }

    // 4. 照準補助（Aim Assist）＆ 壁・柱遮蔽チェック
    this.updateLockOnTarget(playerX, playerY, playerZ);

    // 4b. VR戦闘エイム構えポーズ・腕リコイル・回避ブースト・ブラスター銃口追従を確定（実時間 rawDt）
    playerYaw = this.applyCombatPoseAndBlasterAim(
      rawDt,
      stateAfter,
      playerX,
      playerY,
      playerZ,
      playerYaw,
    );

    // 5. パルス連射（ホールド中自動発射：回避ステップ中は射撃キャンセルを維持し、終了後自動再開）
    if (this.pulseFireHeld && stateAfter.dodgeActiveRemainingSec <= 0) {
      const updatedYaw = this.tryFirePulseShot(
        stateAfter,
        playerX,
        playerY,
        playerZ,
        playerYaw,
        stateAfter.runId,
      );
      if (updatedYaw !== null) {
        playerYaw = updatedYaw;
      }
    }

    // 6. 飛翔中パルス弾・追尾ミサイル/追撃弾・敵プラズマ弾・ボルトステップ電撃リングの更新
    this.updateProjectiles(combatDt, playerX, playerZ);
    this.updateHomingMissiles(combatDt, playerX, playerZ);
    this.updateEnemyProjectiles(
      combatDt,
      stateAfter.runId,
      playerX,
      playerY,
      playerZ,
    );
    this.updateBossMissiles(combatDt, playerX, playerZ);
    this.updateBoltStepRings(combatDt);

    const statePostProj = this.logic.getState();
    if (statePostProj.outcome !== 'playing') {
      this.hudDirtyFlag = false;
      this.rebuildHudSnapshot(statePostProj.phase, accessMode);
      return true;
    }

    // 7. 予告波ビジュアル同期 & ボス熱線ビーム同期 & 狙撃レーザー/リレー同期 & VFX 更新
    this.syncTelegraphVisuals(statePostProj);
    const bossLaserState = this.enemies.getBossLaserRenderState();
    this.vfx.syncBossLaserBeam(bossLaserState);
    if (this.destructiblesActive) {
      if (bossLaserState && bossLaserState.active) {
        this.bossLaserDestructibleTickAccSec += combatDt;
        if (this.bossLaserDestructibleTickAccSec >= 0.15) {
          this.bossLaserDestructibleTickAccSec = 0;
          const bdx = bossLaserState.endX - bossLaserState.startX;
          const bdz = bossLaserState.endZ - bossLaserState.startZ;
          const blen = Math.hypot(bdx, bdz);
          if (blen > 0.2) {
            this.damageDestructiblesAlongLine(
              bossLaserState.startX,
              bossLaserState.startZ,
              bdx / blen,
              bdz / blen,
              blen,
              1.4,
              45,
            );
          }
        }
      } else {
        this.bossLaserDestructibleTickAccSec = 0;
      }
      const nextFlashed = tickDestructibleHitFlashes(this.destructibles, combatDt);
      if (nextFlashed !== this.destructibles) {
        this.destructibles = nextFlashed;
        this.host.syncDestructibleStates?.(this.destructibles);
      }
    }
    this.vfx.syncSniperLasers(this.enemies.getSniperLaserRenderItems());
    this.tickDataRelayHitFlash(combatDt);
    this.syncRelayVisuals();
    this.scratchPlayerPos.x = playerX;
    this.scratchPlayerPos.y = playerY;
    this.scratchPlayerPos.z = playerZ;
    this.vfx.update(combatDt, this.scratchPlayerPos);

    // 8. 端末近接状態更新
    const nearInfo = this.host.isNearStageTerminal(playerX, playerZ);
    if (
      nearInfo.near !== this.nearbyTerminal ||
      Math.abs(nearInfo.distM - this.nearbyTerminalDistM) > 0.15
    ) {
      this.nearbyTerminal = nearInfo.near;
      this.nearbyTerminalDistM = nearInfo.distM;
      this.hudDirtyFlag = true;
    }

    // 9. ウェーブ進捗・BGM 動的強度・勝利判定（本番ウェーブ開始後のみ）
    if (this.tutorialMainWavesStarted) {
      const waveProgress = this.enemies.getWaveProgress();
      if (waveProgress.waveIndex > this.lastWaveIndex) {
        this.lastWaveIndex = waveProgress.waveIndex;
        if (statePostProj.stageId === 'sector02_cyber_takeshiba') {
          if (waveProgress.waveIndex === 2) {
            this.activateSector02DataRelays();
          } else {
            this.deactivateSector02DataRelays();
          }
        }
        if (
          waveProgress.totalWaves > 1 &&
          waveProgress.waveIndex === waveProgress.totalWaves
        ) {
          this.kacchoAdvice.tryEmitPaceClimax(this.postDiveElapsedSec);
          this.syncKacchoAdviceFromController();
        }
        this.hudDirtyFlag = true;
      }

      this.audio.setBgmIntensity({
        waveIndex: waveProgress.waveIndex,
        totalWaves: waveProgress.totalWaves,
        comboMultiplier: statePostProj.comboMultiplier,
        lowShield:
          statePostProj.shield <= VR_COMBAT_CONSTANTS.PLAYER_LOW_SHIELD_THRESHOLD,
      });

      if (waveProgress.allWavesEnemiesCleared) {
        this.checkVictoryCompletion();
        const postWin = this.logic.getState();
        this.hudDirtyFlag = false;
        this.rebuildHudSnapshot(postWin.phase, accessMode);
        return true;
      }
    }

    // 10. カッチョ VRバトル支援位置＆視線指示
    this.emitKacchoDirectiveFrame(statePostProj.missionTimeSec);

    // 11. HUD スナップショット更新スロットリング（滑らかさと 60FPS 維持を両立）
    this.hudSyncAccumulatorSec += rawDt;
    const syncInterval =
      this.lockOnHudTarget !== null
        ? HUD_LOCKON_SYNC_INTERVAL_SEC
        : HUD_SYNC_INTERVAL_SEC;
    if (this.hudDirtyFlag || this.hudSyncAccumulatorSec >= syncInterval) {
      this.hudDirtyFlag = false;
      this.hudSyncAccumulatorSec = 0;
      this.rebuildHudSnapshot('stage', accessMode);
      return true;
    }

    return false;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseAllCombatInputs();
    this.purgeTransientCombatObjects();
    this.resetEvolutionAndCombarState();
    this.diveComms.reset();
    this.dataRelays = [];
    this.dataRelaysActive = false;
    this.relayRenderBuffer.length = 0;
    this.relayLinkRenderBuffer.length = 0;
    this.vfx.syncSniperLasers([]);
    this.vfx.syncDataRelays([], []);
    this.tutorial.reset();
    this.tutorialMainWavesStarted = true;
    this.tutorialActiveWaveAttackId = null;
    this.host.syncTutorialVisual?.(null);
    this.vfx.setBlasterVisible(false);
    this.vfx.attachPlayerBlaster(null);
    this.tacticalSuit?.dispose();
    this.tacticalSuit = null;
    this.combatPose?.reset();
    this.combatPose = null;
    this.attachedPlayerModel = null;
    this.blasterAttachPending = false;
    this.host.onKacchoDirective?.(null);
    this.enemies.dispose();
    this.vfx.dispose();
    this.audio.dispose();
    this.defeatedEnemyIds.clear();
    this.kacchoCooldowns.clear();
  }

  // =========================================================================
  // 内部ヘルパー
  // =========================================================================

  private tryPlayAudienceCheer(missionTimeSec: number, big: boolean): void {
    const st = this.logic.getState();
    if (st.stageId !== 'sector02_cyber_takeshiba') return;
    if (
      !canTriggerAudienceCheer(
        missionTimeSec,
        this.lastAudienceCheerSec,
        VR_SECTOR02_BLAZE_CONSTANTS.AUDIENCE_CHEER_COOLDOWN_SEC,
      )
    ) {
      return;
    }
    this.lastAudienceCheerSec = missionTimeSec;
    this.audio.playSe({
      kind: 'audience_cheer',
      heavy: big,
    });
  }

  private activateSector02DataRelays(): void {
    this.dataRelays = createInitialDataRelayStates();
    this.dataRelaysActive = true;
    this.enemies.setExternalDamageMultiplier(
      getDataRelayBarrierDamageMult(this.dataRelays),
    );
    this.triggerCustomKacchoCallout(
      '暴走データリレー2基が展開！先に破壊してバリアを解除しろ！',
      'alert',
      3.8,
      false,
      'orange',
    );
    this.syncRelayVisuals();
    this.hudDirtyFlag = true;
  }

  private deactivateSector02DataRelays(): void {
    this.dataRelays = [];
    this.dataRelaysActive = false;
    this.relayRenderBuffer.length = 0;
    this.relayLinkRenderBuffer.length = 0;
    this.enemies.setExternalDamageMultiplier(1.0);
    this.vfx.syncDataRelays(this.relayRenderBuffer, this.relayLinkRenderBuffer);
  }

  private handleDestructibleBroken(target: VrDestructibleRuntimeState): void {
    const reward = this.logic.grantDestructionReward(
      target.scoreReward,
      target.energyReward,
    );
    if (reward.novaBecameReady) {
      this.audio.playSe({ kind: 'nova_ready' });
      this.enqueueKacchoCombar('energy_full');
    }
    const isFacadePanel = target.kind === 'facade_neon_panel';
    this.host.spawnDestructionDebris?.(
      target.x,
      Math.max(0.8, target.aimHeightM),
      target.z,
      isFacadePanel ? 8 : 11,
      target.accentHex,
    );
    this.vfx.spawnHitSparks(
      target.x,
      Math.max(0.6, target.aimHeightM),
      target.z,
      isFacadePanel ? 'electric' : 'orange',
      this.lowStimulus ? 6 : 16,
    );
    this.vfx.spawnClusterExplosion(
      target.x,
      Math.max(0.5, target.aimHeightM * 0.7),
      target.z,
      isFacadePanel ? 2.1 : 2.9,
    );
    const seKind =
      target.sfxStyle === 'heavy_structure'
        ? 'destructible_break_large'
        : target.sfxStyle === 'small_structure'
          ? 'destructible_break_small'
          : 'destructible_break_glass';
    this.audio.playSe({ kind: seKind });
    if (!this.lowStimulus) {
      this.host.addCameraShake?.(isFacadePanel ? 0.14 : 0.22, 8.5);
    }
    this.destructionPopupSeq += 1;
    this.destructionPopup = {
      seq: this.destructionPopupSeq,
      labelJa: formatDestructionPopupLabel(
        target.scoreReward,
        target.energyReward,
        isFacadePanel,
      ),
      scoreGain: target.scoreReward,
      energyGain: target.energyReward,
      isFacadePanel,
    };
    this.destructionPopupRemainingSec =
      VR_DESTRUCTIBLE_CONSTANTS.POPUP_DURATION_SEC;
    this.hudDirtyFlag = true;
  }

  private damageDestructibleById(
    targetId: string,
    damage: number,
    hitX: number,
    hitY: number,
    hitZ: number,
  ): boolean {
    if (!this.destructiblesActive || this.destructibles.length === 0) {
      return false;
    }
    const res = applyDamageToDestructible(this.destructibles, targetId, damage);
    if (!res.hit) {
      return false;
    }
    this.destructibles = res.nextStates;
    this.host.syncDestructibleStates?.(this.destructibles);
    if (res.destroyedNow && res.target !== null) {
      this.handleDestructibleBroken(res.target);
    } else {
      this.vfx.spawnHitSparks(
        hitX,
        hitY,
        hitZ,
        'orange',
        this.lowStimulus ? 3 : 6,
      );
      this.audio.playSe({ kind: 'destructible_hit' });
    }
    return true;
  }

  private damageDestructiblesInRadius(
    centerX: number,
    centerZ: number,
    radiusM: number,
    damage: number,
  ): void {
    if (!this.destructiblesActive || this.destructibles.length === 0) {
      return;
    }
    const res = applyAreaDamageToDestructibles(
      this.destructibles,
      centerX,
      centerZ,
      radiusM,
      damage,
    );
    if (res.hitIds.length === 0) {
      return;
    }
    this.destructibles = res.nextStates;
    this.host.syncDestructibleStates?.(this.destructibles);
    for (let i = 0; i < res.destroyedTargets.length; i += 1) {
      this.handleDestructibleBroken(res.destroyedTargets[i]);
    }
  }

  private damageDestructiblesAlongLine(
    originX: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    lengthM: number,
    halfWidthM: number,
    damage: number,
  ): void {
    if (!this.destructiblesActive || this.destructibles.length === 0) {
      return;
    }
    const res = applyLineDamageToDestructibles(
      this.destructibles,
      originX,
      originZ,
      dirX,
      dirZ,
      lengthM,
      halfWidthM,
      damage,
    );
    if (res.hitIds.length === 0) {
      return;
    }
    this.destructibles = res.nextStates;
    this.host.syncDestructibleStates?.(this.destructibles);
    for (let i = 0; i < res.destroyedTargets.length; i += 1) {
      this.handleDestructibleBroken(res.destroyedTargets[i]);
    }
  }

  private tickDataRelayHitFlash(dt: number): void {
    if (!this.dataRelaysActive || this.dataRelays.length === 0 || dt <= 0) {
      return;
    }
    let anyDirty = false;
    for (let i = 0; i < this.dataRelays.length; i += 1) {
      if (this.dataRelays[i].hitFlashTimerSec > 0) {
        anyDirty = true;
        break;
      }
    }
    if (!anyDirty) return;
    const next: VrDataRelayState[] = [];
    for (let i = 0; i < this.dataRelays.length; i += 1) {
      const r = this.dataRelays[i];
      next.push(
        r.hitFlashTimerSec > 0
          ? { ...r, hitFlashTimerSec: Math.max(0, r.hitFlashTimerSec - dt) }
          : r,
      );
    }
    this.dataRelays = next;
  }

  private damageDataRelay(
    relayId: string,
    rawDamage: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    missionTimeSec: number,
  ): boolean {
    if (!this.dataRelaysActive || rawDamage <= 0) return false;
    const res = applyDamageToDataRelay(this.dataRelays, relayId, rawDamage);
    if (!res.hit) return false;

    this.dataRelays = res.nextRelays;
    this.vfx.spawnHitSparks(
      hitX,
      hitY,
      hitZ,
      res.destroyedNow ? 'orange' : 'cyan',
      this.lowStimulus ? 6 : res.destroyedNow ? 16 : 8,
    );
    this.audio.playSe({ kind: 'pulse_hit', armored: false });
    this.enemies.setExternalDamageMultiplier(res.barrierDamageMult);

    if (res.destroyedNow) {
      this.vfx.spawnClusterExplosion(hitX, hitY, hitZ, 3.2);
      if (res.energyReward > 0) {
        const energyRes = this.logic.grantBonusEnergy(res.energyReward);
        if (energyRes.novaBecameReady) {
          this.audio.playSe({ kind: 'nova_ready' });
          this.enqueueKacchoCombar('energy_full');
        }
      }
      if (res.allDestroyedNow) {
        this.enemies.setExternalDamageMultiplier(1.0);
        this.enemies.applyGlobalFlinch(res.flinchAllEnemiesSec);
        this.audio.playSe({ kind: 'relay_all_break' });
        this.tryPlayAudienceCheer(missionTimeSec, true);
        if (!this.lowStimulus) {
          this.host.addCameraShake?.(0.45, 5.2);
        }
        this.diveComms.triggerInterruptLine(
          SECTOR02_BLAZE_INTERRUPT_LINES.relayAllDestroyed,
        );
        this.kacchoAdvice.tryEmitBigChance(
          this.postDiveElapsedSec,
          'relay_break',
        );
        this.syncKacchoAdviceFromController();
      } else {
        this.audio.playSe({ kind: 'relay_destroy' });
        this.tryPlayAudienceCheer(missionTimeSec, false);
        if (!this.lowStimulus) {
          this.host.addCameraShake?.(0.28, 6.2);
        }
      }
    }

    this.syncRelayVisuals();
    this.hudDirtyFlag = true;
    return true;
  }

  private damageDataRelaysInRadius(
    centerX: number,
    centerZ: number,
    radiusM: number,
    rawDamage: number,
    missionTimeSec: number,
  ): void {
    if (!this.dataRelaysActive || rawDamage <= 0) return;
    for (let i = 0; i < this.dataRelays.length; i += 1) {
      const r = this.dataRelays[i];
      if (!r.alive) continue;
      const dist = Math.hypot(r.x - centerX, r.z - centerZ);
      if (dist <= radiusM + r.hitRadiusM) {
        this.damageDataRelay(
          r.id,
          rawDamage,
          r.x,
          VR_STAGE_CONFIG.floorY + r.aimHeightM,
          r.z,
          missionTimeSec,
        );
      }
    }
  }

  private syncRelayVisuals(): void {
    this.relayRenderBuffer.length = 0;
    this.relayLinkRenderBuffer.length = 0;
    if (!this.dataRelaysActive || this.dataRelays.length === 0) {
      this.vfx.syncDataRelays(this.relayRenderBuffer, this.relayLinkRenderBuffer);
      return;
    }

    const activeEnemies = this.enemies.getActiveEnemies();
    for (let i = 0; i < this.dataRelays.length; i += 1) {
      const r = this.dataRelays[i];
      this.relayRenderBuffer.push({
        x: r.x,
        y: VR_STAGE_CONFIG.floorY,
        z: r.z,
        hp01: r.maxHp > 0 ? clamp01(r.hp / r.maxHp) : 0,
        alive: r.alive,
        hitFlash01: clamp01(r.hitFlashTimerSec / 0.16),
      });
      if (!r.alive) continue;
      for (let eIdx = 0; eIdx < activeEnemies.length; eIdx += 1) {
        const e = activeEnemies[eIdx];
        if (!e.alive || e.state === 'defeated' || e.kind === 'boss_atlas_01') {
          continue;
        }
        if (this.relayLinkRenderBuffer.length >= 12) break;
        this.relayLinkRenderBuffer.push({
          startX: r.x,
          startY: VR_STAGE_CONFIG.floorY + 2.35,
          startZ: r.z,
          endX: e.x,
          endY: e.y + e.aimHeightOffsetM,
          endZ: e.z,
        });
      }
    }
    this.vfx.syncDataRelays(this.relayRenderBuffer, this.relayLinkRenderBuffer);
  }

  private ensureBlasterAttached(visible: boolean): void {
    const playerModel = this.host.getPlayerModel();
    if (!playerModel) {
      this.blasterAttachPending = true;
      return;
    }

    if (this.attachedPlayerModel !== playerModel) {
      if (this.tacticalSuit) {
        this.tacticalSuit.dispose();
        this.tacticalSuit = null;
      }
      this.combatPose?.reset();
      this.combatPose = null;

      const boneLookup = createNormalizedBoneLookup(playerModel.model);
      const handNode = boneLookup.find('RightHand') ?? playerModel.root;
      this.vfx.attachPlayerBlaster(handNode);
      this.tacticalSuit = new VrTacticalSuitController(
        playerModel,
        this.host.maxAnisotropy ?? 4,
      );
      this.combatPose = new VrCombatPoseController(playerModel.model);
      this.attachedPlayerModel = playerModel;
    }
    this.blasterAttachPending = false;
    this.vfx.setBlasterVisible(visible);
  }

  private resetEvolutionAndCombarState(): void {
    this.ownedEvolutions.length = 0;
    this.pendingEvolutionChoices = null;
    this.pendingEvolutionAfterWave = 0;
    this.pulseShotCounter = 0;
    this.chronoSlowRemainingSec = 0;
    this.coreSiphonSpeedRemainingSec = 0;
    this.kacchoCombar.reset();
    this.kacchoAdvice.reset();
    this.postDiveElapsedSec = 0;
    this.lastAdviceSeq = -1;
    this.kacchoAdviceBounceRemainingSec = 0;
    this.combarElapsedSec = 0;
    this.energyFullIdleSec = 0;
    this.lastPlayerHitSec = -999;
    this.lastCombarSeq = -1;
    this.kacchoReversalGlowRemainingSec = 0;
    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      this.boltStepPool[i].active = false;
      this.boltStepPool[i].remainingSec = 0;
      this.boltStepPool[i].tickAccSec = 0;
    }
    this.boltStepRenderBuffer.length = 0;
    this.vfx.syncBoltStepRings(this.boltStepRenderBuffer);
  }

  private handleWaveClearedForEvolution(clearedWave: number): void {
    const st = this.logic.getState();
    if (st.phase !== 'stage' || st.outcome !== 'playing') return;

    if (st.stageId === 'sector02_cyber_takeshiba') {
      if (clearedWave === 1 || clearedWave === 2) {
        this.tryPlayAudienceCheer(st.missionTimeSec, clearedWave === 2);
      }
      if (clearedWave === 2) {
        this.deactivateSector02DataRelays();
        const choices = drawEvolutionChoices(this.ownedEvolutions, 3);
        if (choices.length > 0) {
          this.pendingEvolutionChoices = choices;
          this.pendingEvolutionAfterWave = clearedWave;
          this.releaseAllCombatInputs();
          this.hitstopRemainingSec = 0;
          this.audio.playSe({ kind: 'nova_ready' });
          this.hudDirtyFlag = true;
          this.rebuildHudSnapshot('stage', st.accessMode);
          this.notifyHudDirty();
          return;
        }
        this.enemies.advanceToNextWave();
        return;
      }
      return;
    }

    // 模擬戦（chapter1_lab）の Wave 1 / Wave 2 クリア後のみ 3 択能力進化を表示（チュートリアル中は出さない）
    if (
      st.stageId === 'chapter1_lab' &&
      this.tutorialMainWavesStarted &&
      (clearedWave === 1 || clearedWave === 2)
    ) {
      const choices = drawEvolutionChoices(this.ownedEvolutions, 3);
      if (choices.length > 0) {
        this.pendingEvolutionChoices = choices;
        this.pendingEvolutionAfterWave = clearedWave;
        this.releaseAllCombatInputs();
        this.hitstopRemainingSec = 0;
        this.audio.playSe({ kind: 'nova_ready' });
        this.hudDirtyFlag = true;
        this.rebuildHudSnapshot('stage', st.accessMode);
        this.notifyHudDirty();
        return;
      }
    }

    // それ以外（練習ステージ等）は即座に次ウェーブへ進行
    this.enemies.advanceToNextWave();
  }

  private spawnBoltStepRing(
    x: number,
    y: number,
    z: number,
    options?: {
      readonly durationSec?: number;
      readonly radiusM?: number;
      readonly tickDamage?: number;
      readonly slowsEnemies?: boolean;
    },
  ): void {
    let targetIdx = 0;
    let lowestRem = Infinity;
    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      const s = this.boltStepPool[i];
      if (!s.active) {
        targetIdx = i;
        break;
      }
      if (s.remainingSec < lowestRem) {
        lowestRem = s.remainingSec;
        targetIdx = i;
      }
    }
    const dur = options?.durationSec ?? VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_DURATION_SEC;
    const rad = options?.radiusM ?? VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_RADIUS_M;
    const dmg = options?.tickDamage ?? VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_TICK_DAMAGE;
    const slot = this.boltStepPool[targetIdx];
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.remainingSec = dur;
    slot.totalDurationSec = dur;
    slot.radiusM = rad;
    slot.tickDamage = dmg;
    slot.slowsEnemies = Boolean(options?.slowsEnemies);
    slot.tickAccSec = VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_TICK_SEC * 0.85;
    this.audio.playSe({ kind: 'evo_bolt' });
  }

  private isAnyEnemyInsideThunderSlowRing(): boolean {
    let hasSlowRing = false;
    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      if (this.boltStepPool[i].active && this.boltStepPool[i].slowsEnemies) {
        hasSlowRing = true;
        break;
      }
    }
    if (!hasSlowRing) return false;
    const activeEnemies = this.enemies.getActiveEnemies();
    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      const s = this.boltStepPool[i];
      if (!s.active || !s.slowsEnemies) continue;
      const rSq = (s.radiusM + 0.6) * (s.radiusM + 0.6);
      for (let e = 0; e < activeEnemies.length; e += 1) {
        const enemy = activeEnemies[e];
        if (!enemy.alive || enemy.state === 'defeated') continue;
        const dx = enemy.x - s.x;
        const dz = enemy.z - s.z;
        if (dx * dx + dz * dz <= rSq) {
          return true;
        }
      }
    }
    return false;
  }

  private updateBoltStepRings(dt: number): void {
    this.boltStepRenderBuffer.length = 0;
    let anyActive = false;

    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      const s = this.boltStepPool[i];
      if (!s.active) continue;
      s.remainingSec -= dt;
      if (s.remainingSec <= 0) {
        s.active = false;
        continue;
      }
      anyActive = true;
      s.tickAccSec += dt;
      if (s.tickAccSec >= VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_TICK_SEC) {
        s.tickAccSec -= VR_COMBAT_CONSTANTS.EVO_BOLT_STEP_TICK_SEC;
        const hitRes = this.enemies.applyAreaDamageAndFlinch(
          s.x,
          s.z,
          s.radiusM,
          s.tickDamage,
          0,
        );
        if (hitRes.hitCount > 0) {
          this.hudDirtyFlag = true;
        }
        for (let h = 0; h < hitRes.hitEnemies.length; h += 1) {
          const e = hitRes.hitEnemies[h];
          this.vfx.spawnHitSparks(
            e.x,
            e.y + e.aimHeightOffsetM * 0.6,
            e.z,
            'electric',
            this.lowStimulus ? 3 : 6,
          );
        }
      }
      const rItem = this.boltStepRenderPool[i];
      rItem.x = s.x;
      rItem.y = s.y;
      rItem.z = s.z;
      rItem.radiusM = s.radiusM;
      rItem.life01 = clamp01(s.remainingSec / Math.max(0.1, s.totalDurationSec));
      this.boltStepRenderBuffer.push(rItem);
    }

    if (anyActive || this.boltStepRenderBuffer.length === 0) {
      this.vfx.syncBoltStepRings(this.boltStepRenderBuffer);
    }
  }

  private findNearestOrLockedEnemy(
    px: number,
    pz: number,
  ): VrEnemySnapshot | null {
    if (
      this.lockedEnemySnapshot !== null &&
      this.lockedEnemySnapshot.alive &&
      this.lockedEnemySnapshot.state !== 'defeated'
    ) {
      return this.lockedEnemySnapshot;
    }
    const activeEnemies = this.enemies.getActiveEnemies();
    let best: VrEnemySnapshot | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < activeEnemies.length; i += 1) {
      const e = activeEnemies[i];
      if (!e.alive || e.state === 'defeated') continue;
      const dx = e.x - px;
      const dz = e.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    return best;
  }

  private triggerSpecialHitPopup(
    specialMoveId: 'zero_nova' | 'tri_missile' | 'plasma_blade' | 'atlas_buster',
    hitCount: number,
  ): void {
    if (hitCount <= 0) return;
    this.specialHitPopupSeq += 1;
    this.specialHitPopup = {
      seq: this.specialHitPopupSeq,
      specialMoveId,
      hitCount,
      labelJa: formatSpecialHitPopupLabel(specialMoveId, hitCount),
    };
    this.specialHitPopupRemainingSec =
      VR_SPECIAL_MOVE_CONSTANTS.SPECIAL_HIT_POPUP_DURATION_SEC;
    this.hudDirtyFlag = true;
  }

  private spawnHomingMissile(params: {
    x: number;
    y: number;
    z: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    targetEnemyId: string | null;
    damage: number;
    splashRadiusM: number;
    splashDamage: number;
    stunSec: number;
    speedMps: number;
    isInfinityBolt: boolean;
    launchDelaySec?: number;
    isTriMissileBurst?: boolean;
  }): void {
    let targetIdx = 0;
    let oldestAge = -1;
    for (let i = 0; i < MAX_HOMING_MISSILES; i += 1) {
      const s = this.homingMissilePool[i];
      if (!s.active) {
        targetIdx = i;
        break;
      }
      if (s.ageSec > oldestAge) {
        oldestAge = s.ageSec;
        targetIdx = i;
      }
    }
    const len = Math.hypot(params.dirX, params.dirY, params.dirZ);
    const slot = this.homingMissilePool[targetIdx];
    slot.active = true;
    slot.x = params.x;
    slot.y = params.y;
    slot.z = params.z;
    slot.dirX = len > 1e-4 ? params.dirX / len : 0;
    slot.dirY = len > 1e-4 ? params.dirY / len : 0.25;
    slot.dirZ = len > 1e-4 ? params.dirZ / len : 1;
    slot.speedMps = params.speedMps;
    slot.ageSec = 0;
    slot.maxAgeSec = 3.4;
    slot.targetEnemyId = params.targetEnemyId;
    slot.damage = params.damage;
    slot.splashRadiusM = params.splashRadiusM;
    slot.splashDamage = params.splashDamage;
    slot.stunSec = params.stunSec;
    slot.isInfinityBolt = params.isInfinityBolt;
    slot.launchDelaySec = params.launchDelaySec ?? 0;
    slot.trailTimerSec = 0;
    slot.isTriMissileBurst = Boolean(params.isTriMissileBurst);
  }

  private executeTriMissileSpecial(
    px: number,
    py: number,
    pz: number,
    playerYaw: number,
  ): void {
    this.audio.playSe({ kind: 'card_tri_missile' });
    this.triMissileBurstHits = 0;
    const activeEnemies = this.enemies.getActiveEnemies();
    const living: VrEnemySnapshot[] = [];
    for (let i = 0; i < activeEnemies.length; i += 1) {
      const e = activeEnemies[i];
      if (e.alive && e.state !== 'defeated') {
        living.push(e);
      }
    }
    const primary = this.findNearestOrLockedEnemy(px, pz);
    const fwdX = Math.sin(playerYaw);
    const fwdZ = Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);

    const offsets = [-0.95, 0, 0.95];
    const upDirs = [0.84, 0.94, 0.80];
    const staggerSec = VR_SPECIAL_MOVE_CONSTANTS.TRI_MISSILE_STAGGER_SEC;
    for (let k = 0; k < 3; k += 1) {
      const target =
        k === 0 && primary !== null
          ? primary
          : living.length > 0
            ? living[k % living.length]
            : null;
      const lat = offsets[k];
      this.spawnHomingMissile({
        x: px + rightX * lat * 0.5 + fwdX * 0.35,
        y: py + 1.55 + (k === 1 ? 0.28 : 0),
        z: pz + rightZ * lat * 0.5 + fwdZ * 0.35,
        dirX: fwdX * 0.35 + rightX * lat * 0.72,
        dirY: upDirs[k],
        dirZ: fwdZ * 0.35 + rightZ * lat * 0.72,
        targetEnemyId: target ? target.id : null,
        damage: 95,
        splashRadiusM: 3.8,
        splashDamage: 50,
        stunSec: 2.4,
        speedMps: 30.0,
        isInfinityBolt: false,
        launchDelaySec: k * staggerSec,
        isTriMissileBurst: true,
      });
    }
    if (!this.lowStimulus) {
      this.host.addCameraShake?.(0.32, 6.5);
    }
  }

  private executePlasmaBladeSpecial(
    px: number,
    py: number,
    pz: number,
    playerYaw: number,
  ): void {
    const target = this.findNearestOrLockedEnemy(px, pz);
    let targetX = px;
    let targetY = py;
    let targetZ = pz;
    let slashYaw = playerYaw;

    // 突進目標地点を事前に壁・境界クランプで安全確定
    if (target !== null) {
      const dx = target.x - px;
      const dz = target.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.2) {
        slashYaw = Math.atan2(dx, dz);
        const lungeDist = Math.min(12.0, Math.max(0, dist - 2.1));
        if (lungeDist > 0.2) {
          const colWorld = this.host.getCollisionWorld();
          const steps = Math.min(6, Math.max(2, Math.ceil(lungeDist / 2.0)));
          const stepX = (dx / dist) * (lungeDist / steps);
          const stepZ = (dz / dist) * (lungeDist / steps);
          for (let s = 0; s < steps; s += 1) {
            const res = colWorld.resolveHorizontalCollision(
              targetX + stepX,
              targetY,
              targetZ + stepZ,
              VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
              PLAYER_HEIGHT_M,
            );
            if (this.activeArenaDef.shape === 'rect') {
              const clamped = clampPositionToStageArena(
                res.x,
                res.z,
                VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
                this.activeArenaDef,
              );
              targetX = clamped.x;
              targetZ = clamped.z;
            } else {
              targetX = res.x;
              targetZ = res.z;
            }
          }
          targetY = colWorld.getGroundHeightAtY(targetX, targetZ, targetY);
        }
      }
    }

    // 1. 発動＆超高速残像突進シーケンス開始（0.16s → 巨大X斬撃＆0.08sヒットストップ → +0.12s時間差爆散）
    this.audio.playSe({ kind: 'dodge_step' });
    this.plasmaBladeSeq.active = true;
    this.plasmaBladeSeq.elapsedSec = 0;
    this.plasmaBladeSeq.prevElapsedSec = -1;
    this.plasmaBladeSeq.startX = px;
    this.plasmaBladeSeq.startY = py;
    this.plasmaBladeSeq.startZ = pz;
    this.plasmaBladeSeq.targetX = targetX;
    this.plasmaBladeSeq.targetY = targetY;
    this.plasmaBladeSeq.targetZ = targetZ;
    this.plasmaBladeSeq.slashYaw = slashYaw;
    this.plasmaBladeSeq.lastAfterimageIdx = -1;
    this.plasmaBladeSeq.slashedEnemyIds.length = 0;
    this.plasmaBladeSeq.slashedRelayIds.length = 0;
    this.plasmaBladeSeq.hasArcImpact = this.ownedEvolutions.includes('arc_impact');
  }

  private updatePlasmaBladeSequence(dt: number): void {
    const seq = this.plasmaBladeSeq;
    if (!seq.active) return;

    seq.prevElapsedSec = seq.elapsedSec;
    seq.elapsedSec += dt;
    const ev = evaluatePlasmaBladeSequence(seq.elapsedSec, seq.prevElapsedSec);

    // Stage 1: 超高速残像突進（約 0.16 秒・残像リング 4 枚）
    if (ev.phase === 'dash') {
      const u = ev.dashProgress01;
      const easeOut = 1 - (1 - u) * (1 - u);
      const curX = seq.startX + (seq.targetX - seq.startX) * easeOut;
      const curY = seq.startY + (seq.targetY - seq.startY) * easeOut;
      const curZ = seq.startZ + (seq.targetZ - seq.startZ) * easeOut;
      this.host.setPlayerPositionAndYaw(curX, curY, curZ, seq.slashYaw);
      if (ev.afterimageIndex > seq.lastAfterimageIdx) {
        seq.lastAfterimageIdx = ev.afterimageIndex;
        this.vfx.spawnDashAfterimageRing(
          curX,
          curY + 1.05,
          curZ,
          seq.slashYaw,
          0.95 + ev.afterimageIndex * 0.14,
          ev.afterimageIndex % 2 === 0 ? 'cyan' : 'white',
        );
      }
      return;
    }

    // Stage 2: 巨大 X 字クロス光斬撃（半径 8.2m）＋ 0.08s ヒットストップ ＋ 3 層斬撃音
    if (ev.shouldTriggerSlash) {
      this.host.setPlayerPositionAndYaw(
        seq.targetX,
        seq.targetY,
        seq.targetZ,
        seq.slashYaw,
      );
      const slashRadiusM = VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_SLASH_RADIUS_M;
      this.vfx.spawnPlasmaBladeSlash(
        seq.targetX,
        seq.targetY,
        seq.targetZ,
        seq.slashYaw,
        slashRadiusM,
      );
      this.audio.playSe({ kind: 'card_plasma_blade' });
      // 一瞬の FOV パンチ（退室時リセット保証）
      this.novaFxElapsedSec = 0;

      const fwdX = Math.sin(seq.slashYaw);
      const fwdZ = Math.cos(seq.slashYaw);
      const activeEnemies = this.enemies.getActiveEnemies();
      const sparkCount = this.lowStimulus ? 8 : 16;

      seq.slashedEnemyIds.length = 0;
      for (let i = 0; i < activeEnemies.length; i += 1) {
        const e = activeEnemies[i];
        if (!e.alive || e.state === 'defeated') continue;
        const ex = e.x - seq.targetX;
        const ez = e.z - seq.targetZ;
        const dist = Math.hypot(ex, ez);
        if (dist > slashRadiusM + e.hitRadiusM) continue;
        const dot = dist > 1e-4 ? (ex * fwdX + ez * fwdZ) / dist : 1;
        if (dist <= 3.8 || dot >= -0.05) {
          seq.slashedEnemyIds.push(e.id);
          this.enemies.applyFlinchToEnemy(e.id, 3.5);
          this.vfx.spawnHitSparks(
            e.x,
            e.y + e.aimHeightOffsetM,
            e.z,
            'electric',
            sparkCount,
          );
        }
      }

      seq.slashedRelayIds.length = 0;
      if (this.dataRelaysActive) {
        for (let i = 0; i < this.dataRelays.length; i += 1) {
          const r = this.dataRelays[i];
          if (!r.alive) continue;
          const rx = r.x - seq.targetX;
          const rz = r.z - seq.targetZ;
          const dist = Math.hypot(rx, rz);
          if (dist > slashRadiusM + r.hitRadiusM) continue;
          const dot = dist > 1e-4 ? (rx * fwdX + rz * fwdZ) / dist : 1;
          if (dist <= 3.8 || dot >= -0.05) {
            seq.slashedRelayIds.push(r.id);
          }
        }
      }

      if (seq.slashedEnemyIds.length > 0 || seq.slashedRelayIds.length > 0) {
        if (VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_HITSTOP_SEC > this.hitstopRemainingSec) {
          this.hitstopRemainingSec = VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_HITSTOP_SEC;
        }
      }
      if (!this.lowStimulus) {
        this.host.addCameraShake?.(0.52, 6.2);
      }
    }

    // Stage 3: 時間差一斉爆散（+0.12 秒後）＋ 大ノックバック ＋ ヒット数ポップアップ
    if (ev.shouldTriggerDetonate) {
      const baseDmg = seq.hasArcImpact ? 245 : 185;
      const activeEnemies = this.enemies.getActiveEnemies();
      let arcHealed = false;
      let hitCount = 0;

      for (let k = 0; k < seq.slashedEnemyIds.length; k += 1) {
        const targetId = seq.slashedEnemyIds[k];
        let snap: VrEnemySnapshot | null = null;
        for (let i = 0; i < activeEnemies.length; i += 1) {
          if (activeEnemies[i].id === targetId) {
            snap = activeEnemies[i];
            break;
          }
        }
        if (!snap || !snap.alive) continue;
        this.enemies.applyDamageToEnemy(
          targetId,
          baseDmg,
          3.5,
          VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_PLASMA_BLADE,
        );
        this.enemies.applyEnemyKnockbackAndFlash(
          targetId,
          seq.targetX,
          seq.targetZ,
          1.25,
        );
        this.vfx.spawnDelayedSlashBurst(
          snap.x,
          snap.y + 0.35,
          snap.z,
          3.2,
        );
        hitCount += 1;
        if (seq.hasArcImpact && !arcHealed) {
          arcHealed = true;
          this.logic.healShield(VR_COMBAT_CONSTANTS.EVO_ARC_IMPACT_HEAL_HP);
          this.audio.playSe({ kind: 'evo_heal' });
        }
      }

      if (this.dataRelaysActive && seq.slashedRelayIds.length > 0) {
        const mTime = this.logic.getMissionTimeSec();
        for (let k = 0; k < seq.slashedRelayIds.length; k += 1) {
          const rid = seq.slashedRelayIds[k];
          for (let i = 0; i < this.dataRelays.length; i += 1) {
            const r = this.dataRelays[i];
            if (r.id === rid && r.alive) {
              if (
                this.damageDataRelay(
                  r.id,
                  baseDmg,
                  r.x,
                  VR_STAGE_CONFIG.floorY + r.aimHeightM,
                  r.z,
                  mTime,
                )
              ) {
                this.vfx.spawnDelayedSlashBurst(
                  r.x,
                  VR_STAGE_CONFIG.floorY + 0.35,
                  r.z,
                  2.8,
                );
                hitCount += 1;
              }
              break;
            }
          }
        }
      }

      if (this.destructiblesActive) {
        this.damageDestructiblesInRadius(
          seq.targetX,
          seq.targetZ,
          VR_SPECIAL_MOVE_CONSTANTS.PLASMA_BLADE_SLASH_RADIUS_M + 1.0,
          baseDmg,
        );
      }

      if (hitCount > 0) {
        this.audio.playSe({ kind: 'nova_hit' });
        this.triggerSpecialHitPopup('plasma_blade', hitCount);
        if (!this.lowStimulus) {
          this.host.addCameraShake?.(0.38, 7.2);
        }
      }
      this.checkVictoryCompletion();
      this.hudDirtyFlag = true;
    }

    if (ev.isFinished) {
      seq.active = false;
      seq.slashedEnemyIds.length = 0;
      seq.slashedRelayIds.length = 0;
    }
  }

  private executeAtlasBusterSpecial(
    px: number,
    py: number,
    pz: number,
    playerYaw: number,
  ): void {
    const target = this.findNearestOrLockedEnemy(px, pz);
    let dirX = Math.sin(playerYaw);
    let dirZ = Math.cos(playerYaw);
    let beamYaw = playerYaw;
    if (target !== null) {
      const dx = target.x - px;
      const dz = target.z - pz;
      const len = Math.hypot(dx, dz);
      if (len > 1e-4) {
        dirX = dx / len;
        dirZ = dz / len;
        beamYaw = Math.atan2(dirX, dirZ);
        this.host.setPlayerPositionAndYaw(px, py, pz, beamYaw);
      }
    }

    const originX = px + dirX * 0.65;
    const originZ = pz + dirZ * 0.65;
    this.audio.playSe({ kind: 'telegraph_charge', heavy: true });
    this.vfx.spawnAtlasChargeOrb(
      originX,
      py,
      originZ,
      VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_CHARGE_DURATION_SEC,
    );

    this.atlasBusterSeq.active = true;
    this.atlasBusterSeq.elapsedSec = 0;
    this.atlasBusterSeq.prevElapsedSec = -1;
    this.atlasBusterSeq.originX = originX;
    this.atlasBusterSeq.originY = py;
    this.atlasBusterSeq.originZ = originZ;
    this.atlasBusterSeq.dirX = dirX;
    this.atlasBusterSeq.dirZ = dirZ;
    this.atlasBusterSeq.lastTickIdx = -1;
    this.atlasBusterSeq.hitUniqueIds.clear();
  }

  private updateAtlasBusterSequence(dt: number): void {
    const seq = this.atlasBusterSeq;
    if (!seq.active) return;

    seq.prevElapsedSec = seq.elapsedSec;
    seq.elapsedSec += dt;
    const ev = evaluateAtlasBusterSequence(seq.elapsedSec, seq.prevElapsedSec);
    const beamLengthM = 28.0;
    const beamHalfWidthM =
      VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_BEAM_DIAMETER_M * 0.85;

    if (ev.shouldFireBeam) {
      this.audio.playSe({ kind: 'card_atlas_buster' });
      this.vfx.spawnAtlasBusterBeam(
        seq.originX,
        seq.originY,
        seq.originZ,
        seq.dirX,
        seq.dirZ,
        beamLengthM,
      );
      this.novaFxElapsedSec = 0;
      if (!this.lowStimulus) {
        this.host.addCameraShake?.(0.58, 4.4);
      }
    }

    if (ev.phase === 'beam' && ev.activeTickIndex > seq.lastTickIdx) {
      seq.lastTickIdx = ev.activeTickIndex;
      const tickDmg = 60;
      const tickArmorDmg = Math.round(
        VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_ATLAS_BUSTER /
          VR_SPECIAL_MOVE_CONSTANTS.ATLAS_BUSTER_TICK_COUNT,
      );
      const activeEnemies = this.enemies.getActiveEnemies();
      const sparkCount = this.lowStimulus ? 5 : 12;
      let hitThisTick = false;

      for (let i = 0; i < activeEnemies.length; i += 1) {
        const e = activeEnemies[i];
        if (!e.alive || e.state === 'defeated') continue;
        const vx = e.x - seq.originX;
        const vz = e.z - seq.originZ;
        const along = vx * seq.dirX + vz * seq.dirZ;
        if (along < -1.0 || along > beamLengthM + e.hitRadiusM) continue;
        const clampedT = Math.max(0, Math.min(beamLengthM, along));
        const cx = seq.originX + seq.dirX * clampedT;
        const cz = seq.originZ + seq.dirZ * clampedT;
        const perpDist = Math.hypot(e.x - cx, e.z - cz);
        if (perpDist <= beamHalfWidthM + e.hitRadiusM) {
          this.enemies.applyDamageToEnemy(e.id, tickDmg, 3.6, tickArmorDmg);
          this.enemies.applyEnemyKnockbackAndFlash(
            e.id,
            seq.originX,
            seq.originZ,
            0.55,
          );
          this.vfx.spawnHitSparks(
            e.x,
            e.y + e.aimHeightOffsetM,
            e.z,
            'orange',
            sparkCount,
          );
          if (ev.activeTickIndex === 0 || ev.activeTickIndex === 3) {
            this.vfx.spawnClusterExplosion(e.x, e.y + 0.8, e.z, 2.8);
          }
          seq.hitUniqueIds.add(e.id);
          hitThisTick = true;
        }
      }

      if (this.dataRelaysActive) {
        const mTime = this.logic.getMissionTimeSec();
        for (let i = 0; i < this.dataRelays.length; i += 1) {
          const r = this.dataRelays[i];
          if (!r.alive) continue;
          const vx = r.x - seq.originX;
          const vz = r.z - seq.originZ;
          const along = vx * seq.dirX + vz * seq.dirZ;
          if (along < -1.0 || along > beamLengthM + r.hitRadiusM) continue;
          const clampedT = Math.max(0, Math.min(beamLengthM, along));
          const cx = seq.originX + seq.dirX * clampedT;
          const cz = seq.originZ + seq.dirZ * clampedT;
          const perpDist = Math.hypot(r.x - cx, r.z - cz);
          if (perpDist <= beamHalfWidthM + r.hitRadiusM) {
            if (
              this.damageDataRelay(
                r.id,
                tickDmg,
                r.x,
                VR_STAGE_CONFIG.floorY + r.aimHeightM,
                r.z,
                mTime,
              )
            ) {
              seq.hitUniqueIds.add(r.id);
              hitThisTick = true;
            }
          }
        }
      }

      if (this.destructiblesActive) {
        this.damageDestructiblesAlongLine(
          seq.originX,
          seq.originZ,
          seq.dirX,
          seq.dirZ,
          beamLengthM,
          beamHalfWidthM,
          tickDmg,
        );
      }

      if (hitThisTick) {
        if (!this.lowStimulus) {
          this.host.addCameraShake?.(0.26, 6.2);
        }
        this.triggerSpecialHitPopup('atlas_buster', seq.hitUniqueIds.size);
        if (ev.activeTickIndex === 0) {
          this.audio.playSe({ kind: 'nova_hit' });
          if (0.07 > this.hitstopRemainingSec) {
            this.hitstopRemainingSec = 0.07;
          }
        }
      }
      this.checkVictoryCompletion();
    }

    if (ev.isFinished) {
      seq.active = false;
      seq.hitUniqueIds.clear();
    }
  }

  private updateHomingMissiles(
    dt: number,
    playerX: number,
    playerZ: number,
  ): void {
    const activeEnemies = this.enemies.getActiveEnemies();
    this.homingMissileRenderBuffer.length = 0;
    let anyActive = false;

    for (let i = 0; i < MAX_HOMING_MISSILES; i += 1) {
      const m = this.homingMissilePool[i];
      if (!m.active) continue;
      if (m.launchDelaySec > 0) {
        m.launchDelaySec = Math.max(0, m.launchDelaySec - dt);
        anyActive = true;
        continue;
      }
      m.ageSec += dt;
      if (m.ageSec >= m.maxAgeSec) {
        m.active = false;
        continue;
      }

      // 飛翔中の軽量発光トレイルリング（プール再利用）
      m.trailTimerSec -= dt;
      if (m.trailTimerSec <= 0) {
        m.trailTimerSec = 0.055;
        this.vfx.spawnDashAfterimageRing(
          m.x,
          m.y,
          m.z,
          Math.atan2(m.dirX, m.dirZ),
          m.isInfinityBolt ? 0.32 : 0.42,
          m.isInfinityBolt ? 'cyan' : 'orange',
        );
      }

      // ロック先が撃破済みなら最寄り敵へ自動再ロック
      let target: VrEnemySnapshot | null = null;
      if (m.targetEnemyId !== null) {
        for (let eIdx = 0; eIdx < activeEnemies.length; eIdx += 1) {
          const cand = activeEnemies[eIdx];
          if (cand.id === m.targetEnemyId && cand.alive && cand.state !== 'defeated') {
            target = cand;
            break;
          }
        }
      }
      if (target === null) {
        let bestDistSq = Infinity;
        for (let eIdx = 0; eIdx < activeEnemies.length; eIdx += 1) {
          const cand = activeEnemies[eIdx];
          if (!cand.alive || cand.state === 'defeated') continue;
          const dx = cand.x - m.x;
          const dz = cand.z - m.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            target = cand;
          }
        }
        m.targetEnemyId = target ? target.id : null;
      }

      if (target !== null) {
        const tx = target.x;
        const ty = target.y + target.aimHeightOffsetM;
        const tz = target.z;
        const toX = tx - m.x;
        const toY = ty - m.y;
        const toZ = tz - m.z;
        const toLen = Math.hypot(toX, toY, toZ);
        if (toLen > 1e-4) {
          // 打ち上げ直後 0.16s は上空へ大きく弧を描き、その後ロック敵へ急降下！
          const turnRate = m.ageSec < 0.16 && m.isTriMissileBurst ? 2.6 : m.isInfinityBolt ? 10.5 : 9.4;
          const turnAlpha = Math.min(1, dt * turnRate);
          const nx = m.dirX + (toX / toLen - m.dirX) * turnAlpha;
          const ny = m.dirY + (toY / toLen - m.dirY) * turnAlpha;
          const nz = m.dirZ + (toZ / toLen - m.dirZ) * turnAlpha;
          const nLen = Math.hypot(nx, ny, nz);
          if (nLen > 1e-4) {
            m.dirX = nx / nLen;
            m.dirY = ny / nLen;
            m.dirZ = nz / nLen;
          }
        }
      } else if (!this.tutorialMainWavesStarted) {
        // チュートリアル／自由練習中は練習ドローンへ誘導
        const toX = this.tutorialDroneX - m.x;
        const toY = VR_TUTORIAL_CONSTANTS.DRONE_Y - m.y;
        const toZ = this.tutorialDroneZ - m.z;
        const toLen = Math.hypot(toX, toY, toZ);
        if (toLen > 1e-4) {
          const turnAlpha = Math.min(1, dt * 8.5);
          const nx = m.dirX + (toX / toLen - m.dirX) * turnAlpha;
          const ny = m.dirY + (toY / toLen - m.dirY) * turnAlpha;
          const nz = m.dirZ + (toZ / toLen - m.dirZ) * turnAlpha;
          const nLen = Math.hypot(nx, ny, nz);
          if (nLen > 1e-4) {
            m.dirX = nx / nLen;
            m.dirY = ny / nLen;
            m.dirZ = nz / nLen;
          }
        }
      }

      const prevX = m.x;
      const prevY = m.y;
      const prevZ = m.z;
      const step = m.speedMps * dt;
      const nextX = prevX + m.dirX * step;
      const nextY = Math.max(0.25, prevY + m.dirY * step);
      const nextZ = prevZ + m.dirZ * step;

      // 敵命中判定
      let hitEnemy: VrEnemySnapshot | null = null;
      for (let eIdx = 0; eIdx < activeEnemies.length; eIdx += 1) {
        const cand = activeEnemies[eIdx];
        if (!cand.alive || cand.state === 'defeated') continue;
        const hitR = cand.hitRadiusM + 0.65;
        const dSq = segmentPointDistSq3D(
          prevX,
          prevY,
          prevZ,
          nextX,
          nextY,
          nextZ,
          cand.x,
          cand.y + cand.aimHeightOffsetM,
          cand.z,
        );
        if (dSq <= hitR * hitR) {
          hitEnemy = cand;
          break;
        }
      }

      if (hitEnemy === null && this.dataRelaysActive) {
        const mTime = this.logic.getMissionTimeSec();
        for (let rIdx = 0; rIdx < this.dataRelays.length; rIdx += 1) {
          const r = this.dataRelays[rIdx];
          if (!r.alive) continue;
          const hitR = r.hitRadiusM + 0.65;
          const dSq = segmentPointDistSq3D(
            prevX,
            prevY,
            prevZ,
            nextX,
            nextY,
            nextZ,
            r.x,
            VR_STAGE_CONFIG.floorY + r.aimHeightM,
            r.z,
          );
          if (dSq <= hitR * hitR) {
            this.damageDataRelay(
              r.id,
              m.damage,
              r.x,
              VR_STAGE_CONFIG.floorY + r.aimHeightM,
              r.z,
              mTime,
            );
            if (m.splashRadiusM > 0 && m.splashDamage > 0) {
              this.damageDataRelaysInRadius(
                r.x,
                r.z,
                m.splashRadiusM,
                m.splashDamage,
                mTime,
              );
              this.vfx.spawnClusterExplosion(
                r.x,
                VR_STAGE_CONFIG.floorY + r.aimHeightM * 0.7,
                r.z,
                m.splashRadiusM,
              );
            }
            if (m.isTriMissileBurst) {
              this.triMissileBurstHits += 1;
              this.triggerSpecialHitPopup('tri_missile', this.triMissileBurstHits);
              this.audio.playSe({ kind: 'enemy_projectile_impact', heavy: true, distanceM: 6 });
              if (!this.lowStimulus) {
                this.host.addCameraShake?.(0.24, 7.2);
              }
            }
            m.active = false;
            break;
          }
        }
        if (!m.active) continue;
      }

      if (hitEnemy === null && this.destructiblesActive) {
        for (let dIdx = 0; dIdx < this.destructibles.length; dIdx += 1) {
          const d = this.destructibles[dIdx];
          if (d.destroyed) continue;
          const hitR = d.hitRadiusM + 0.65;
          const dSq = segmentPointDistSq3D(
            prevX,
            prevY,
            prevZ,
            nextX,
            nextY,
            nextZ,
            d.x,
            d.aimHeightM,
            d.z,
          );
          if (dSq <= hitR * hitR) {
            this.damageDestructibleById(d.id, m.damage, d.x, d.aimHeightM, d.z);
            if (m.splashRadiusM > 0 && m.splashDamage > 0) {
              this.damageDestructiblesInRadius(
                d.x,
                d.z,
                m.splashRadiusM,
                m.splashDamage,
              );
              this.vfx.spawnClusterExplosion(
                d.x,
                Math.max(0.5, d.aimHeightM * 0.7),
                d.z,
                m.splashRadiusM,
              );
            }
            m.active = false;
            break;
          }
        }
        if (!m.active) continue;
      }

      if (hitEnemy !== null) {
        const missileArmorDmg = m.isInfinityBolt
          ? VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_INFINITY_BOLT
          : VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_TRI_MISSILE_EACH;
        this.enemies.applyDamageToEnemy(
          hitEnemy.id,
          m.damage,
          m.stunSec,
          missileArmorDmg,
        );
        if (m.splashRadiusM > 0 && m.splashDamage > 0) {
          this.enemies.applyAreaDamageAndFlinch(
            hitEnemy.x,
            hitEnemy.z,
            m.splashRadiusM,
            m.splashDamage,
            1.4,
          );
          this.damageDataRelaysInRadius(
            hitEnemy.x,
            hitEnemy.z,
            m.splashRadiusM,
            m.splashDamage,
            this.logic.getMissionTimeSec(),
          );
          if (this.destructiblesActive) {
            this.damageDestructiblesInRadius(
              hitEnemy.x,
              hitEnemy.z,
              m.splashRadiusM,
              m.splashDamage,
            );
          }
          this.vfx.spawnClusterExplosion(
            hitEnemy.x,
            hitEnemy.y + hitEnemy.aimHeightOffsetM * 0.7,
            hitEnemy.z,
            m.splashRadiusM,
          );
        }
        this.vfx.spawnHitSparks(
          hitEnemy.x,
          hitEnemy.y + hitEnemy.aimHeightOffsetM,
          hitEnemy.z,
          m.isInfinityBolt ? 'electric' : 'orange',
          this.lowStimulus ? 6 : 14,
        );
        const distM = Math.hypot(hitEnemy.x - playerX, hitEnemy.z - playerZ);
        if (m.isTriMissileBurst) {
          this.triMissileBurstHits += 1;
          this.triggerSpecialHitPopup('tri_missile', this.triMissileBurstHits);
          this.audio.playSe({
            kind: 'enemy_projectile_impact',
            heavy: true,
            distanceM: distM,
          });
          if (!this.lowStimulus) {
            this.host.addCameraShake?.(0.28, 7.0);
          }
        } else {
          this.audio.playSe({
            kind: m.isInfinityBolt ? 'pulse_hit' : 'cluster_boom',
            distanceM: distM,
          });
        }
        m.active = false;
        this.hudDirtyFlag = true;
        continue;
      }

      // チュートリアルドローンへの着弾爆発演出
      if (!this.tutorialMainWavesStarted) {
        const dSq = segmentPointDistSq3D(
          prevX,
          prevY,
          prevZ,
          nextX,
          nextY,
          nextZ,
          this.tutorialDroneX,
          VR_TUTORIAL_CONSTANTS.DRONE_Y,
          this.tutorialDroneZ,
        );
        if (dSq <= 1.3 * 1.3) {
          this.vfx.spawnClusterExplosion(
            this.tutorialDroneX,
            VR_TUTORIAL_CONSTANTS.DRONE_Y,
            this.tutorialDroneZ,
            2.6,
          );
          this.audio.playSe({ kind: 'cluster_boom', distanceM: 6 });
          m.active = false;
          continue;
        }
      }

      // 遮蔽モノリス衝突判定（2D射線遮断ヘルパー共用）
      if (this.activeArenaDef.monoliths.length > 0 && Math.min(prevY, nextY) <= 2.85) {
        const monoHit = intersectSegmentWithMonoliths2D(
          prevX,
          prevZ,
          nextX,
          nextZ,
          this.activeArenaDef.monoliths,
          0.25,
        );
        if (monoHit.hit) {
          const hitY = prevY + (nextY - prevY) * monoHit.t;
          this.vfx.spawnHitSparks(
            monoHit.hitX,
            Math.max(0.25, hitY),
            monoHit.hitZ,
            'cyan',
            this.lowStimulus ? 4 : 8,
          );
          m.active = false;
          continue;
        }
      }

      // アリーナ境界外なら消滅（現在ステージ定義へ動的連動）
      if (
        nextX < this.activeArenaDef.minX ||
        nextX > this.activeArenaDef.maxX ||
        nextZ < this.activeArenaDef.minZ ||
        nextZ > this.activeArenaDef.maxZ
      ) {
        m.active = false;
        continue;
      }

      m.x = nextX;
      m.y = nextY;
      m.z = nextZ;
      anyActive = true;
      const rItem = this.homingMissileRenderPool[i];
      rItem.x = m.x;
      rItem.y = m.y;
      rItem.z = m.z;
      rItem.dirX = m.dirX;
      rItem.dirY = m.dirY;
      rItem.dirZ = m.dirZ;
      rItem.scale = m.isInfinityBolt ? 0.92 : 1.25;
      rItem.isInfinityBolt = m.isInfinityBolt;
      this.homingMissileRenderBuffer.push(rItem);
    }

    if (anyActive || this.homingMissileRenderBuffer.length === 0) {
      this.vfx.syncHomingMissiles(this.homingMissileRenderBuffer);
    }
  }

  private enqueueKacchoCombar(trigger: VrKacchoCombarTrigger): void {
    if (!this.tutorialMainWavesStarted) return;
    const res = this.kacchoCombar.enqueue(trigger, this.combarElapsedSec);
    if (res.accepted) {
      this.syncKacchoCalloutFromQueue();
    }
  }

  private syncKacchoCalloutFromQueue(): void {
    // PR #7: 実戦6シーン助言バブル表示中は旧コムバーによる上書きを防止
    if (this.kacchoAdvice.getActive() !== null) {
      return;
    }
    const active = this.kacchoCombar.getActive();
    if (!active) {
      if (this.lastCombarSeq !== -1) {
        this.lastCombarSeq = -1;
        if (this.kacchoCalloutRemainingSec <= 0) {
          this.kacchoCallout = null;
          this.hudDirtyFlag = true;
        }
      }
      return;
    }

    if (active.seq !== this.lastCombarSeq || this.kacchoCallout === null) {
      const entry = active.entry;
      this.lastCombarSeq = active.seq;
      this.kacchoCalloutSeq += 1;
      const mappedKind: VrBuddyCalloutKind =
        entry.trigger === 'telegraph_warn'
          ? 'telegraph_warn'
          : entry.trigger === 'energy_full'
            ? 'nova_ready'
            : entry.trigger === 'energy_full_idle' ||
                entry.trigger === 'consecutive_hits'
              ? 'rescue_hint'
              : entry.trigger === 'hp_low'
                ? 'shield_low'
                : entry.trigger === 'reversal_perfect' ||
                    entry.trigger === 'reversal_good'
                  ? 'reversal_success'
                  : entry.trigger === 'enemy_defeat'
                    ? 'enemy_defeat'
                    : 'walker_spawn';
      this.kacchoCallout = {
        seq: this.kacchoCalloutSeq,
        kind: mappedKind,
        textJa: entry.textJa,
        emotion: entry.emotion,
        tone: entry.tone,
        priority: entry.priority,
      };
      this.kacchoCalloutRemainingSec = entry.durationSec;
      if (entry.spin) {
        this.kacchoSpinRemainingSec = 0.85;
      }
      this.hudDirtyFlag = true;
    }
  }

  private syncKacchoAdviceFromController(): void {
    const active = this.kacchoAdvice.getActive();
    if (!active) {
      if (this.lastAdviceSeq !== -1) {
        this.lastAdviceSeq = -1;
        if (this.kacchoCallout?.isAdviceBubble && this.kacchoCalloutRemainingSec <= 0) {
          this.kacchoCallout = null;
          this.hudDirtyFlag = true;
        }
      }
      return;
    }

    if (active.seq !== this.lastAdviceSeq) {
      const entry = active.entry;
      this.lastAdviceSeq = active.seq;
      this.kacchoCalloutSeq += 1;
      const mappedKind: VrBuddyCalloutKind =
        entry.sceneId === 'opening_call'
          ? 'battle_start'
          : entry.sceneId === 'reversal_chance'
            ? 'telegraph_warn'
            : entry.sceneId === 'energy_full'
              ? 'nova_ready'
              : entry.sceneId === 'shield_pinch'
                ? 'shield_low'
                : entry.sceneId === 'big_chance'
                  ? 'reversal_success'
                  : 'wave_clear';
      this.kacchoCallout = {
        seq: this.kacchoCalloutSeq,
        kind: mappedKind,
        textJa: entry.textJa,
        emotion: entry.emotion,
        tone: entry.tone,
        priority: entry.priority,
        sceneId: entry.sceneId as VrKacchoAdviceSceneId,
        isAdviceBubble: true,
      };
      this.kacchoCalloutRemainingSec = entry.durationSec;
      if (entry.bounce) {
        this.kacchoAdviceBounceRemainingSec = 0.55;
      }
      if (entry.glow) {
        this.kacchoReversalGlowRemainingSec = Math.max(
          this.kacchoReversalGlowRemainingSec,
          1.15,
        );
      }
      this.audio.playSe({ kind: 'kaccho_chime' });
      this.hudDirtyFlag = true;
    }
  }

  private resetCameraFovOffset(): void {
    this.novaFxElapsedSec = -1;
    this.novaCutinRemainingSec = 0;
    if (Math.abs(this.lastAppliedFovOffsetDeg) > 1e-4) {
      this.lastAppliedFovOffsetDeg = 0;
      this.host.setCameraFovOffsetDeg?.(0);
    }
  }

  private purgeTransientCombatObjects(): void {
    this.diveTransitionActive = false;
    this.diveTransitionElapsedSec = -1;
    this.diveTransitionIsShort = false;
    this.diveBgmStarted = false;
    this.pendingBgmTrackId = null;
    this.pendingBossIntroOnDiveOpen = false;
    this.pendingVsCardOnDiveOpen = false;
    this.vsCardActive = false;
    this.vsCardElapsedSec = 0;
    this.hitstopRemainingSec = 0;
    this.hitVignetteElapsedSec = -1;
    this.suitHitElapsedSec = -1;
    this.lowShieldPulseTimerSec = 0;
    this.damagePopup = null;
    this.damagePopupRemainingSec = 0;
    this.specialHitPopup = null;
    this.specialHitPopupRemainingSec = 0;
    this.destructionPopup = null;
    this.destructionPopupRemainingSec = 0;
    this.bossLaserDestructibleTickAccSec = 0;
    this.triMissileBurstHits = 0;
    this.plasmaBladeSeq.active = false;
    this.plasmaBladeSeq.elapsedSec = 0;
    this.plasmaBladeSeq.prevElapsedSec = -1;
    this.plasmaBladeSeq.lastAfterimageIdx = -1;
    this.plasmaBladeSeq.slashedEnemyIds.length = 0;
    this.plasmaBladeSeq.slashedRelayIds.length = 0;
    this.atlasBusterSeq.active = false;
    this.atlasBusterSeq.elapsedSec = 0;
    this.atlasBusterSeq.prevElapsedSec = -1;
    this.atlasBusterSeq.lastTickIdx = -1;
    this.atlasBusterSeq.hitUniqueIds.clear();
    this.tacticalSuit?.setHitFlashIntensity(0);
    this.novaFlash01 = 0;
    this.boostBuffState = createInitialBoostBuffState();
    this.boostPadStates = createInitialBoostPadRuntimeStates(
      this.activeArenaDef.boostPads,
    );
    this.logic.setDodgeCooldownScale(1.0);
    this.host.syncBoostPadStates?.(this.boostPadStates);
    this.resetCameraFovOffset();
    this.reversalFlash01 = 0;
    this.armRecoil01 = 0;
    this.recentFireTimerSec = 0;
    this.novaPose01 = 0;
    this.chronoCardSlowRemainingSec = 0;
    this.chronoPiercingReady = false;
    this.hasPrevPlayerPos = false;
    this.playerVelX = 0;
    this.playerVelZ = 0;
    this.lockedEnemySnapshot = null;
    this.lockOnHudTarget = null;
    this.nearbyTerminal = false;
    this.nearbyTerminalDistM = Infinity;
    this.reversalPopup = null;
    this.reversalPopupRemainingSec = 0;
    this.kacchoCallout = null;
    this.kacchoCalloutRemainingSec = 0;
    this.kacchoSpinRemainingSec = 0;
    this.kacchoReversalGlowRemainingSec = 0;
    this.lastCombarSeq = -1;

    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      this.projectilePool[i].active = false;
      this.projectilePool[i].piercingCrit = false;
      this.projectilePool[i].hitEnemyIds.length = 0;
    }
    for (let i = 0; i < MAX_HOMING_MISSILES; i += 1) {
      this.homingMissilePool[i].active = false;
    }
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      this.enemyProjectilePool[i].active = false;
    }
    for (let i = 0; i < MAX_BOSS_MISSILES; i += 1) {
      this.bossMissilePool[i].active = false;
    }
    for (let i = 0; i < MAX_BOLT_STEP_RINGS; i += 1) {
      this.boltStepPool[i].active = false;
    }
    this.bossIntroBannerRemainingSec = 0;
    this.bossDefeatExplosionsRemaining = 0;
    this.bossDefeatExplosionTimerSec = 0;
    this.projectileRenderBuffer.length = 0;
    this.homingMissileRenderBuffer.length = 0;
    this.enemyProjectileRenderBuffer.length = 0;
    this.bossMissileRenderBuffer.length = 0;
    this.telegraphRenderBuffer.length = 0;
    this.boltStepRenderBuffer.length = 0;
    this.vfx.syncProjectiles(this.projectileRenderBuffer);
    this.vfx.syncHomingMissiles(this.homingMissileRenderBuffer);
    this.vfx.syncEnemyProjectiles(this.enemyProjectileRenderBuffer);
    this.vfx.syncBossMissiles(this.bossMissileRenderBuffer);
    this.vfx.syncBossLaserBeam(null);
    this.vfx.syncTelegraphs(this.telegraphRenderBuffer);
    this.vfx.syncBoltStepRings(this.boltStepRenderBuffer);
  }

  private stepUiTimers(dt: number): void {
    this.combarElapsedSec += dt;

    if (this.bossIntroBannerRemainingSec > 0) {
      const prevBanner = this.bossIntroBannerRemainingSec;
      this.bossIntroBannerRemainingSec = Math.max(
        0,
        this.bossIntroBannerRemainingSec - dt,
      );
      if (prevBanner > 0 && this.bossIntroBannerRemainingSec <= 0) {
        this.hudDirtyFlag = true;
      }
    }

    if (this.bossDefeatExplosionsRemaining > 0) {
      this.bossDefeatExplosionTimerSec -= dt;
      if (this.bossDefeatExplosionTimerSec <= 0) {
        const idx = this.bossDefeatExplosionsRemaining;
        this.bossDefeatExplosionsRemaining -= 1;
        this.bossDefeatExplosionTimerSec = 0.28;
        const ang = idx * 1.45;
        const rad = 1.2 + (idx % 3) * 0.65;
        const ex = this.bossDefeatPos.x + Math.cos(ang) * rad;
        const ey = this.bossDefeatPos.y + 1.0 + (idx % 3) * 0.9;
        const ez = this.bossDefeatPos.z + Math.sin(ang) * rad;
        this.vfx.spawnClusterExplosion(ex, ey, ez, 3.2);
        this.vfx.spawnHitSparks(ex, ey, ez, 'orange', this.lowStimulus ? 6 : 16);
        this.audio.playSe({
          kind: 'enemy_projectile_impact',
          distanceM: 4.5,
          heavy: true,
        });
        if (!this.lowStimulus) {
          this.host.addCameraShake?.(0.32, 6.2);
        }
      }
    }

    if (this.hitVignetteElapsedSec >= 0) {
      this.hitVignetteElapsedSec += dt;
      if (
        this.hitVignetteElapsedSec >=
        VR_DAMAGE_FEEDBACK_CONSTANTS.VIGNETTE_DURATION_SEC
      ) {
        this.hitVignetteElapsedSec = -1;
      }
    }
    if (this.suitHitElapsedSec >= 0) {
      this.suitHitElapsedSec += dt;
      if (
        this.suitHitElapsedSec >=
        VR_DAMAGE_FEEDBACK_CONSTANTS.SUIT_FLASH_DURATION_SEC
      ) {
        this.suitHitElapsedSec = -1;
      }
    }
    const stForFeedback = this.logic.getState();
    const isCombatPlayingNow =
      this.combatSessionActive &&
      stForFeedback.phase === 'stage' &&
      stForFeedback.outcome === 'playing';
    const dmgFeedback = evaluatePlayerDamageFeedbackState({
      hitVignetteElapsedSec: this.hitVignetteElapsedSec,
      suitHitElapsedSec: this.suitHitElapsedSec,
      shield: stForFeedback.shield,
      maxShield: stForFeedback.maxShield,
      isCombatPlaying: isCombatPlayingNow,
      lowStimulus: this.lowStimulus,
    });
    this.tacticalSuit?.setHitFlashIntensity(dmgFeedback.suitHitFlash01);
    const lowShieldPulse = shouldEmitLowShieldPulse({
      isLowShieldDanger: dmgFeedback.isLowShieldDanger,
      isPaused: stForFeedback.isPaused,
      isCombatPlaying: isCombatPlayingNow,
      timerSec: this.lowShieldPulseTimerSec,
      dtSec: dt,
    });
    this.lowShieldPulseTimerSec = lowShieldPulse.nextTimerSec;
    if (lowShieldPulse.emit) {
      this.audio.playSe({ kind: 'shield_low_warn' });
    }
    if (this.novaFlash01 > 0) {
      this.novaFlash01 = Math.max(0, this.novaFlash01 - dt * 2.1);
    }
    let novaFovDeg = 0;
    if (this.novaFxElapsedSec >= 0) {
      this.novaFxElapsedSec += dt;
      const fx = computeZeroNovaFxState(this.novaFxElapsedSec, this.lowStimulus);
      const prevCutinActive = this.novaCutinRemainingSec > 0;
      this.novaCutinRemainingSec = fx.cutinRemainingSec;
      novaFovDeg = fx.fovOffsetDeg;
      if (prevCutinActive && !fx.cutinActive) {
        this.hudDirtyFlag = true;
      }
      if (!fx.cutinActive && fx.fovOffsetDeg <= 1e-4) {
        this.novaFxElapsedSec = -1;
        this.novaCutinRemainingSec = 0;
        novaFovDeg = 0;
        this.hudDirtyFlag = true;
      }
    }
    const boostFovDeg = computeBoostPadFovOffsetDeg(
      this.boostBuffState.speedRemainingSec,
      this.boostBuffState.activeElapsedSec,
      this.lowStimulus,
    );
    const targetFovDeg = combineVrCombatFovOffsetDeg(novaFovDeg, boostFovDeg);
    if (Math.abs(targetFovDeg - this.lastAppliedFovOffsetDeg) > 1e-3) {
      this.lastAppliedFovOffsetDeg = targetFovDeg;
      this.host.setCameraFovOffsetDeg?.(targetFovDeg);
    } else if (
      targetFovDeg <= 1e-4 &&
      Math.abs(this.lastAppliedFovOffsetDeg) > 1e-4
    ) {
      this.lastAppliedFovOffsetDeg = 0;
      this.host.setCameraFovOffsetDeg?.(0);
    }
    if (this.reversalFlash01 > 0) {
      this.reversalFlash01 = Math.max(0, this.reversalFlash01 - dt * 4.5);
    }
    if (this.armRecoil01 > 0) {
      this.armRecoil01 = Math.max(0, this.armRecoil01 - dt * 7.2);
    }
    if (this.recentFireTimerSec > 0) {
      this.recentFireTimerSec = Math.max(0, this.recentFireTimerSec - dt);
    }
    if (this.novaPose01 > 0) {
      this.novaPose01 = Math.max(0, this.novaPose01 - dt * 2.4);
    }
    if (this.coreSiphonSpeedRemainingSec > 0) {
      this.coreSiphonSpeedRemainingSec = Math.max(
        0,
        this.coreSiphonSpeedRemainingSec - dt,
      );
    }
    if (this.reversalPopupRemainingSec > 0) {
      this.reversalPopupRemainingSec = Math.max(
        0,
        this.reversalPopupRemainingSec - dt,
      );
      if (this.reversalPopupRemainingSec <= 0) {
        this.reversalPopup = null;
        this.hudDirtyFlag = true;
      }
    }
    if (this.damagePopupRemainingSec > 0) {
      this.damagePopupRemainingSec = Math.max(
        0,
        this.damagePopupRemainingSec - dt,
      );
      if (this.damagePopupRemainingSec <= 0) {
        this.damagePopup = null;
        this.hudDirtyFlag = true;
      }
    }
    if (this.specialHitPopupRemainingSec > 0) {
      this.specialHitPopupRemainingSec = Math.max(
        0,
        this.specialHitPopupRemainingSec - dt,
      );
      if (this.specialHitPopupRemainingSec <= 0) {
        this.specialHitPopup = null;
        this.hudDirtyFlag = true;
      }
    }
    if (this.destructionPopupRemainingSec > 0) {
      this.destructionPopupRemainingSec = Math.max(
        0,
        this.destructionPopupRemainingSec - dt,
      );
      if (this.destructionPopupRemainingSec <= 0) {
        this.destructionPopup = null;
        this.hudDirtyFlag = true;
      }
    }
    if (this.kacchoCalloutRemainingSec > 0) {
      this.kacchoCalloutRemainingSec = Math.max(
        0,
        this.kacchoCalloutRemainingSec - dt,
      );
      if (this.kacchoCalloutRemainingSec <= 0) {
        this.kacchoCallout = null;
        this.hudDirtyFlag = true;
      }
    }
    if (this.kacchoSpinRemainingSec > 0) {
      this.kacchoSpinRemainingSec = Math.max(
        0,
        this.kacchoSpinRemainingSec - dt,
      );
    }
    if (this.kacchoReversalGlowRemainingSec > 0) {
      this.kacchoReversalGlowRemainingSec = Math.max(
        0,
        this.kacchoReversalGlowRemainingSec - dt,
      );
    }
    if (this.kacchoAdviceBounceRemainingSec > 0) {
      this.kacchoAdviceBounceRemainingSec = Math.max(
        0,
        this.kacchoAdviceBounceRemainingSec - dt,
      );
    }

    // 本番ウェーブ中はダイブ直後通信・優先度キュー＆カッチョ実戦6シーン＆エネルギー満タン10秒未使用チェックを実行
    if (this.tutorialMainWavesStarted && this.pendingEvolutionChoices === null) {
      this.postDiveElapsedSec += dt;
      if (this.diveComms.isActive()) {
        if (this.diveComms.step(dt)) {
          this.hudDirtyFlag = true;
        }
      }
      const st = this.logic.getState();
      this.kacchoAdvice.step(this.postDiveElapsedSec, st.stageId, true);
      this.kacchoAdvice.syncVitals(
        this.postDiveElapsedSec,
        st.shield,
        st.maxShield,
        st.energy,
        st.maxEnergy,
      );
      this.syncKacchoAdviceFromController();
      this.kacchoCombar.step(this.combarElapsedSec);
      this.syncKacchoCalloutFromQueue();

      if (st.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST) {
        this.energyFullIdleSec += dt;
        if (this.energyFullIdleSec >= ENERGY_FULL_IDLE_HINT_SEC) {
          this.energyFullIdleSec = 0;
          this.enqueueKacchoCombar('energy_full_idle');
        }
      } else {
        this.energyFullIdleSec = 0;
      }
    }

    if (this.kacchoCooldowns.size > 0) {
      for (const [kind, rem] of this.kacchoCooldowns) {
        const next = rem - dt;
        if (next <= 0) {
          this.kacchoCooldowns.delete(kind);
        } else {
          this.kacchoCooldowns.set(kind, next);
        }
      }
    }
  }

  private spawnBossMissileVisual(spec: VrBossMissileLaunchSpec): void {
    let targetIdx = 0;
    let oldestElapsed = -1;
    for (let i = 0; i < MAX_BOSS_MISSILES; i += 1) {
      const s = this.bossMissilePool[i];
      if (!s.active) {
        targetIdx = i;
        break;
      }
      if (s.elapsedSec > oldestElapsed) {
        oldestElapsed = s.elapsedSec;
        targetIdx = i;
      }
    }
    const slot = this.bossMissilePool[targetIdx];
    slot.active = true;
    slot.attackId = spec.attackId;
    slot.startX = spec.startX;
    slot.startY = spec.startY;
    slot.startZ = spec.startZ;
    slot.targetX = spec.targetX;
    slot.targetZ = spec.targetZ;
    slot.elapsedSec = 0;
    slot.durationSec = Math.max(0.25, spec.impactDelaySec);
    slot.prevX = spec.startX;
    slot.prevY = spec.startY;
    slot.prevZ = spec.startZ;
  }

  private updateBossMissiles(
    dt: number,
    playerX: number,
    playerZ: number,
  ): void {
    const floorY = VR_STAGE_CONFIG.floorY;
    this.bossMissileRenderBuffer.length = 0;
    let anyActive = false;

    for (let i = 0; i < MAX_BOSS_MISSILES; i += 1) {
      const m = this.bossMissilePool[i];
      if (!m.active) continue;

      m.elapsedSec += dt;
      const t = clamp01(m.elapsedSec / m.durationSec);
      const nextX = m.startX + (m.targetX - m.startX) * t;
      const nextZ = m.startZ + (m.targetZ - m.startZ) * t;
      const linearY = m.startY + (floorY + 0.08 - m.startY) * t;
      const arcY = Math.sin(t * Math.PI) * 4.2;
      const nextY = linearY + arcY;

      if (m.elapsedSec >= m.durationSec) {
        m.active = false;
        this.vfx.spawnProjectileImpactExplosion({
          x: m.targetX,
          y: floorY,
          z: m.targetZ,
          heavy: true,
          isFloor: true,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
        });
        if (this.destructiblesActive) {
          this.damageDestructiblesInRadius(m.targetX, m.targetZ, 4.0, 75);
        }
        const distToPlayer = Math.hypot(m.targetX - playerX, m.targetZ - playerZ);
        this.audio.playSe({
          kind: 'enemy_projectile_impact',
          distanceM: distToPlayer,
          heavy: true,
        });
        if (!this.lowStimulus && distToPlayer <= 10.0) {
          const prox = clamp01(1 - distToPlayer / 10.0);
          this.host.addCameraShake?.(0.10 + prox * 0.18, 8.2);
        }
        continue;
      }

      let dx = nextX - m.prevX;
      let dy = nextY - m.prevY;
      let dz = nextZ - m.prevZ;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-4) {
        dx /= len;
        dy /= len;
        dz /= len;
      } else {
        dx = 0;
        dy = -1;
        dz = 0;
      }
      m.prevX = nextX;
      m.prevY = nextY;
      m.prevZ = nextZ;

      anyActive = true;
      const rItem = this.bossMissileRenderPool[i];
      rItem.x = nextX;
      rItem.y = nextY;
      rItem.z = nextZ;
      rItem.dirX = dx;
      rItem.dirY = dy;
      rItem.dirZ = dz;
      rItem.scale = 1.0;
      this.bossMissileRenderBuffer.push(rItem);
    }

    if (anyActive || this.bossMissileRenderBuffer.length === 0) {
      this.vfx.syncBossMissiles(this.bossMissileRenderBuffer);
    }
  }

  private triggerKacchoCallout(
    kind: VrBuddyCalloutKind,
    force = false,
  ): void {
    const spec = KACCHO_CALLOUT_TEXT[kind];
    if (!force && (this.kacchoCooldowns.get(kind) ?? 0) > 0) {
      return;
    }
    if (spec.cooldownSec > 0) {
      this.kacchoCooldowns.set(kind, spec.cooldownSec);
    }
    this.kacchoCalloutSeq += 1;
    const tone =
      spec.emotion === 'alert'
        ? 'orange'
        : spec.emotion === 'excited' || spec.emotion === 'proud'
          ? 'gold'
          : 'cyan';
    this.kacchoCallout = {
      seq: this.kacchoCalloutSeq,
      kind,
      textJa: spec.textJa,
      emotion: spec.emotion,
      tone,
    };
    this.kacchoCalloutRemainingSec = spec.durationSec;
    if (spec.spin) {
      this.kacchoSpinRemainingSec = 0.85;
    }
    this.hudDirtyFlag = true;
  }

  private triggerCustomKacchoCallout(
    textJa: string,
    emotion: VrBuddyCalloutEmotion,
    durationSec = 3.2,
    spin = false,
    tone?: 'cyan' | 'orange' | 'gold',
  ): void {
    this.kacchoCalloutSeq += 1;
    const resolvedTone =
      tone ??
      (emotion === 'alert'
        ? 'orange'
        : emotion === 'excited' || emotion === 'proud'
          ? 'gold'
          : 'cyan');
    this.kacchoCallout = {
      seq: this.kacchoCalloutSeq,
      kind: 'tutorial_step',
      textJa,
      emotion,
      tone: resolvedTone,
    };
    this.kacchoCalloutRemainingSec = durationSec;
    if (spin) {
      this.kacchoSpinRemainingSec = 0.85;
    }
    this.hudDirtyFlag = true;
  }

  private syncTutorialVisualNow(
    playerX: number,
    playerZ: number,
    missionTimeSec: number,
  ): void {
    const step = this.tutorial.getStep();
    if (this.tutorialMainWavesStarted || step === 'INACTIVE' || step === 'COMPLETE') {
      this.scratchTutorialVisual.mode = 'hidden';
      this.host.syncTutorialVisual?.(null);
      return;
    }

    if (step === 'STEP_1_MOVE') {
      this.scratchTutorialVisual.mode = 'move_target';
      this.scratchTutorialVisual.moveTargetX = VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X;
      this.scratchTutorialVisual.moveTargetZ = VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z;
      this.scratchTutorialVisual.moveTargetRadiusM =
        VR_TUTORIAL_CONSTANTS.MOVE_TARGET_RADIUS_M;
    } else if (step === 'STEP_2_TERMINAL') {
      this.scratchTutorialVisual.mode = 'terminal_target';
      this.scratchTutorialVisual.terminalX = VR_TUTORIAL_CONSTANTS.TERMINAL_X;
      this.scratchTutorialVisual.terminalZ = VR_TUTORIAL_CONSTANTS.TERMINAL_Z;
      this.scratchTutorialVisual.terminalProgress01 =
        this.tutorial.getTerminalProgress01();
      this.scratchTutorialVisual.terminalRestored = false;
    } else if (
      step === 'STEP_3_INVERSION' ||
      step === 'STEP_4_ZERO_NOVA' ||
      step === 'FREE_PRACTICE'
    ) {
      const dx = playerX - this.tutorialDroneX;
      const dz = playerZ - this.tutorialDroneZ;
      const droneYaw = dx * dx + dz * dz > 1e-4 ? Math.atan2(dx, dz) : 0;

      let charging01 = 0;
      let inWindow = false;
      const st = this.logic.getState();
      const windowSec = this.logic.getReversalWindowSec();
      for (let i = 0; i < st.activeWaves.length; i += 1) {
        const w = st.activeWaves[i];
        if (w.attackId === this.tutorialActiveWaveAttackId && !w.resolved && !w.absorbed) {
          const dur = Math.max(0.05, w.impactMissionTimeSec - w.spawnMissionTimeSec);
          charging01 = clamp01((missionTimeSec - w.spawnMissionTimeSec) / dur);
          const rem = w.impactMissionTimeSec - missionTimeSec;
          inWindow =
            rem >= -VR_COMBAT_CONSTANTS.FLOAT_EPS &&
            rem <= windowSec + VR_COMBAT_CONSTANTS.FLOAT_EPS;
          break;
        }
      }

      this.scratchTutorialVisual.mode = 'inversion_drone';
      this.scratchTutorialVisual.droneX = this.tutorialDroneX;
      this.scratchTutorialVisual.droneY = VR_TUTORIAL_CONSTANTS.DRONE_Y;
      this.scratchTutorialVisual.droneZ = this.tutorialDroneZ;
      this.scratchTutorialVisual.droneYaw = droneYaw;
      this.scratchTutorialVisual.droneCharging01 = charging01;
      this.scratchTutorialVisual.droneInReversalWindow = inWindow;
    }

    this.host.syncTutorialVisual?.(this.scratchTutorialVisual);
  }

  private startMainWavesFromTutorial(): void {
    const st = this.logic.getState();
    if (st.phase !== 'stage' || st.outcome !== 'playing' || st.stageId === null) {
      return;
    }

    this.tutorialMainWavesStarted = true;
    this.tutorialActiveWaveAttackId = null;
    this.tutorialNextWaveCooldownSec = 0;
    this.tutorialNovaHintTimerSec = 0;
    this.lockedEnemySnapshot = null;
    this.lockOnHudTarget = null;
    this.host.syncTutorialVisual?.(null);

    // タイマーを 0 リセット・シールド全回復・標準 0.22/0.36秒反転窓へ復帰（獲得エネルギーは引き継ぎ）
    this.logic.beginMainWavesAfterTutorial();
    this.resetEvolutionAndCombarState();
    this.lastHandledReversalCount = this.logic.getState().reversalCount;
    this.lastWaveIndex = 1;

    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      this.projectilePool[i].active = false;
    }
    this.projectileRenderBuffer.length = 0;
    this.telegraphRenderBuffer.length = 0;
    this.vfx.syncProjectiles(this.projectileRenderBuffer);
    this.vfx.syncTelegraphs(this.telegraphRenderBuffer);

    this.enemies.startStageRun({
      runId: st.runId,
      stageId: st.stageId,
      accessMode: st.accessMode,
      missionTimeSec: 0,
      holdWaveAdvance: st.stageId === 'chapter1_lab',
    });

    // PR #8: 長文開幕通信は廃止し、初回フラグ更新＋短い準備コールに整理
    if (st.stageId === 'chapter1_lab') {
      this.host.onSector01IntroSeen?.();
    }
    this.triggerCustomKacchoCallout(
      '全回復！本番ウェーブ1開始！',
      'excited',
      2.4,
      true,
      'gold',
    );
    this.rebuildHudSnapshot('stage', st.accessMode);
    this.notifyHudDirty();
  }

  private updateTutorialFlow(
    dt: number,
    state: VrCombatLogicState,
    playerX: number,
    _playerY: number,
    playerZ: number,
  ): void {
    const step = this.tutorial.getStep();

    if (step === 'STEP_1_MOVE') {
      const moveRes = this.tutorial.evaluatePlayerMove(playerX, playerZ);
      if (moveRes.advanced) {
        this.audio.playSe({ kind: 'terminal_activate' });
        this.vfx.spawnHitSparks(
          VR_TUTORIAL_CONSTANTS.MOVE_TARGET_X,
          0.6,
          VR_TUTORIAL_CONSTANTS.MOVE_TARGET_Z,
          'cyan',
          this.lowStimulus ? 6 : 12,
        );
        this.triggerCustomKacchoCallout(
          'ナイス移動！端末を撃って起動！',
          'happy',
          3.4,
          true,
          'cyan',
        );
        this.hudDirtyFlag = true;
      }
      this.syncTutorialVisualNow(playerX, playerZ, state.missionTimeSec);
      return;
    }

    if (step === 'STEP_2_TERMINAL') {
      this.syncTutorialVisualNow(playerX, playerZ, state.missionTimeSec);
      return;
    }

    if (
      step === 'STEP_3_INVERSION' ||
      step === 'STEP_4_ZERO_NOVA' ||
      step === 'FREE_PRACTICE'
    ) {
      this.logic.setTutorialPracticeWindowActive(true);
      this.logic.clampTutorialShieldFloor(50);

      // エネルギー100%待機時のカッチョ練習アドバイス（Step 4 / 自由練習）
      if (
        (step === 'STEP_4_ZERO_NOVA' || step === 'FREE_PRACTICE') &&
        state.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST
      ) {
        this.tutorialNovaHintTimerSec += dt;
        if (this.tutorialNovaHintTimerSec >= 7.5 && this.kacchoCallout === null) {
          this.tutorialNovaHintTimerSec = 0;
          this.triggerCustomKacchoCallout(
            'エネルギー100%で『とくしゅ』を試してみよう！',
            'excited',
            3.2,
            false,
            'gold',
          );
        }
      } else {
        this.tutorialNovaHintTimerSec = 0;
      }

      // 予告波が出ていない間は短いインターバル後に練習ドローンが広域赤予告波を放出（何度でも練習可能）
      if (this.tutorialActiveWaveAttackId === null) {
        this.tutorialNextWaveCooldownSec = Math.max(
          0,
          this.tutorialNextWaveCooldownSec - dt,
        );
        if (this.tutorialNextWaveCooldownSec <= 0) {
          this.tutorialWaveSeq += 1;
          const attackId = `tut_inv_wave_${state.runId}_${this.tutorialWaveSeq}`;
          const spawnTime = state.missionTimeSec;
          const impactTime =
            spawnTime + VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_CHARGE_SEC;

          // プレイヤー位置から見やすい距離に練習ドローンを配置（中央端末は回避）
          const distToDrone = Math.hypot(
            playerX - this.tutorialDroneX,
            playerZ - this.tutorialDroneZ,
          );
          if (distToDrone > VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_RADIUS_M - 2.2) {
            const ang = Math.atan2(-playerX, -playerZ);
            this.tutorialDroneX = Math.max(
              -14,
              Math.min(14, playerX + Math.sin(ang) * 6.0),
            );
            this.tutorialDroneZ = Math.max(
              -14,
              Math.min(14, playerZ + Math.cos(ang) * 6.0),
            );
            if (Math.hypot(this.tutorialDroneX, this.tutorialDroneZ) < 2.2) {
              this.tutorialDroneZ = -3.4;
            }
          }

          const registered = this.logic.registerTelegraphWave(
            {
              attackId,
              sourceEnemyId: 'tutorial_practice_drone',
              sourceKind: 'sec_drone_01',
              shape: 'ring',
              strength: 'normal',
              originX: this.tutorialDroneX,
              originY: 0,
              originZ: this.tutorialDroneZ,
              dirX: 0,
              dirZ: 1,
              radiusM: VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_RADIUS_M,
              lengthM: 0,
              spawnMissionTimeSec: spawnTime,
              impactMissionTimeSec: impactTime,
              damage: 12,
            },
            state.runId,
          );
          if (registered) {
            this.tutorialActiveWaveAttackId = attackId;
            this.audio.playSe({ kind: 'telegraph_charge', heavy: false });
            if (
              step === 'FREE_PRACTICE' &&
              this.kacchoCallout === null &&
              state.energy < VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST
            ) {
              this.triggerCustomKacchoCallout(
                '光ったら『かいひ』で反転！',
                'alert',
                2.2,
                false,
                'orange',
              );
            }
          }
        }
      }

      this.syncTutorialVisualNow(playerX, playerZ, state.missionTimeSec);
      return;
    }

    if (step === 'COMPLETE') {
      this.host.syncTutorialVisual?.(null);
      const tick = this.tutorial.tickReadyBanner(dt);
      if (tick.bannerJustFinished || !this.tutorial.isShowingReadyBanner()) {
        this.startMainWavesFromTutorial();
      }
    }
  }

  private handleTutorialWaveResolvedWithoutReversal(): void {
    this.tutorialActiveWaveAttackId = null;
    this.logic.clampTutorialShieldFloor(50);

    const step = this.tutorial.getStep();
    if (step === 'STEP_4_ZERO_NOVA' || step === 'FREE_PRACTICE') {
      this.tutorialNextWaveCooldownSec =
        VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_INTERVAL_SEC + 0.55;
      this.hudDirtyFlag = true;
      return;
    }

    const miss = this.tutorial.recordInversionWaveResolvedWithoutReversal();
    if (miss.enteredFreePractice) {
      // 強制終了せず、エネルギーを 100% 補給して自由練習モードへ安全移行
      this.logic.grantTutorialEnergy(VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST);
      this.tutorialNextWaveCooldownSec =
        VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_INTERVAL_SEC + 0.55;
      this.host.onTutorialCompleted?.();
      this.audio.playSe({ kind: 'nova_ready' });
      this.triggerCustomKacchoCallout(
        '自由練習モード！反転や『とくしゅ』を試したら右上の「模擬戦へ進む」へ！',
        'excited',
        3.8,
        true,
        'gold',
      );
      this.hudDirtyFlag = true;
      return;
    }

    this.tutorialNextWaveCooldownSec =
      VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_INTERVAL_SEC;
    if (miss.showAssistOffer) {
      this.triggerCustomKacchoCallout(
        '光ったら『かいひ』で反転！右上の「模擬戦へ進む」もいつでもOK！',
        'happy',
        3.4,
        false,
        'cyan',
      );
    } else {
      this.triggerCustomKacchoCallout(
        '光ったら『かいひ』で反転！',
        'alert',
        3.0,
        false,
        'orange',
      );
    }
    this.hudDirtyFlag = true;
  }

  private findWaveSourcePosition(
    waves: readonly VrActiveTelegraphState[],
    attackIds: readonly string[],
    fallbackX: number,
    fallbackY: number,
    fallbackZ: number,
  ): { x: number; y: number; z: number } {
    if (attackIds.length > 0) {
      const targetId = attackIds[0];
      for (let i = 0; i < waves.length; i += 1) {
        const w = waves[i];
        if (w.attackId === targetId) {
          return { x: w.originX, y: w.originY + 0.9, z: w.originZ };
        }
      }
    }
    return { x: fallbackX, y: fallbackY + 0.9, z: fallbackZ };
  }

  private handleReversalSuccess(params: {
    playerX: number;
    playerY: number;
    playerZ: number;
    sourceX: number;
    sourceY: number;
    sourceZ: number;
    energyGain: number;
    comboMultiplier: number;
    heavy: boolean;
    novaBecameReady: boolean;
    grade: Exclude<VrReversalGrade, 'miss'>;
    sourceEnemyIds: readonly string[];
  }): void {
    const currentCount = this.logic.getState().reversalCount;
    if (currentCount > 0 && currentCount === this.lastHandledReversalCount) {
      return;
    }
    this.lastHandledReversalCount = currentCount;

    const isPerfect = params.grade === 'perfect';
    this.hitstopRemainingSec = VR_COMBAT_CONSTANTS.REVERSAL_HITSTOP_SEC;
    this.reversalFlash01 = this.lowStimulus ? 0.35 : isPerfect ? 0.92 : 0.72;
    this.kacchoReversalGlowRemainingSec = 1.45;
    this.kacchoSpinRemainingSec = 0.95;

    this.audio.triggerReversalDucking();
    this.audio.playSe({
      kind: 'reversal_success',
      comboMultiplier: params.comboMultiplier,
      energyGain: params.energyGain,
      heavy: params.heavy || isPerfect,
    });
    this.vfx.spawnReversalBurst({
      playerX: params.playerX,
      playerY: params.playerY,
      playerZ: params.playerZ,
      sourceX: params.sourceX,
      sourceY: params.sourceY,
      sourceZ: params.sourceZ,
      heavy: params.heavy || isPerfect,
    });
    this.enemies.notifyReversalSucceeded(this.logic.getMissionTimeSec());

    // 戦術ボーナス: 攻撃元の敵を 2.5 秒間ひるみ状態（被ダメージ 1.35 倍・ドローン体勢崩れ）
    // ボス ATLAS-01 に対しては反転成功で装甲ゲージ（ARMOR）へ特大ダメージ！
    const reversalArmorDmg =
      (isPerfect
        ? VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_REVERSAL_PERFECT
        : VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_REVERSAL_GOOD) +
      (params.heavy ? 8 : 0);
    let appliedBossArmor = false;
    const activeSnapshot = this.enemies.getActiveEnemies();
    for (let i = 0; i < params.sourceEnemyIds.length; i += 1) {
      const enemyId = params.sourceEnemyIds[i];
      if (enemyId) {
        let isSniper = false;
        for (let k = 0; k < activeSnapshot.length; k += 1) {
          if (
            activeSnapshot[k].id === enemyId &&
            activeSnapshot[k].kind === 'sniper_drone_02'
          ) {
            isSniper = true;
            break;
          }
        }
        if (isSniper) {
          this.enemies.applyDamageToEnemy(
            enemyId,
            0,
            VR_SNIPER_DRONE_CONSTANTS.REVERSAL_STUN_SEC,
          );
          this.enemies.applyFlinchToEnemy(
            enemyId,
            VR_SNIPER_DRONE_CONSTANTS.REVERSAL_STUN_SEC,
          );
        } else {
          this.enemies.applyFlinchToEnemy(
            enemyId,
            VR_COMBAT_CONSTANTS.REVERSAL_ENEMY_FLINCH_SEC,
          );
        }
        const bossRes = this.enemies.applyBossArmorDamage(enemyId, reversalArmorDmg);
        if (bossRes.hit) {
          appliedBossArmor = true;
        }
      }
    }
    const curStageId = this.logic.getState().stageId;
    if (
      !appliedBossArmor &&
      (curStageId === 'chapter1_boss_atlas' ||
        curStageId === 'sector02_cyber_takeshiba')
    ) {
      this.enemies.applyBossArmorDamage('', reversalArmorDmg);
    }
    this.consecutiveReversalStreak += 1;
    if (this.consecutiveReversalStreak >= 2) {
      this.tryPlayAudienceCheer(this.logic.getMissionTimeSec(), false);
    }

    // 進化「クロノ・リバース」: 反転成功後 1.5 秒間、敵全体の移動・攻撃速度 0.45 倍
    if (this.ownedEvolutions.includes('chrono_reverse')) {
      this.chronoSlowRemainingSec =
        VR_COMBAT_CONSTANTS.EVO_CHRONO_REVERSE_DURATION_SEC;
      this.audio.playSe({ kind: 'evo_chrono' });
    }

    // Z-カード「クロノ・ディストーション」: 反転成功で敵全体 2.5秒スロー(0.40倍) ＋ 次弾 貫通クリティカル(2.0倍)
    if (this.zCardMods.hasChronoDistortion) {
      this.chronoCardSlowRemainingSec = 2.5;
      this.chronoPiercingReady = true;
      this.audio.playSe({ kind: 'evo_chrono' });
    }

    // Z-カード「ゼロ・インフィニティ」: 反転成功でエネルギー即 100% ＆ 自動追撃エネルギー弾 2発発射
    if (this.zCardMods.hasZeroInfinity) {
      const fullRes = this.logic.grantBonusEnergy(
        VR_COMBAT_CONSTANTS.PLAYER_MAX_ENERGY,
      );
      if (fullRes.novaBecameReady) {
        this.audio.playSe({ kind: 'nova_ready' });
        this.enqueueKacchoCombar('energy_full');
      }
      this.audio.playSe({ kind: 'card_zero_infinity' });
      const activeEnemies = this.enemies.getActiveEnemies();
      const living: VrEnemySnapshot[] = [];
      for (let i = 0; i < activeEnemies.length; i += 1) {
        const e = activeEnemies[i];
        if (e.alive && e.state !== 'defeated') {
          living.push(e);
        }
      }
      const primaryId =
        params.sourceEnemyIds.length > 0 ? params.sourceEnemyIds[0] : null;
      for (let b = 0; b < 2; b += 1) {
        const side = b === 0 ? -1 : 1;
        const targetId =
          b === 0 && primaryId !== null
            ? primaryId
            : living.length > 0
              ? living[b % living.length].id
              : null;
        this.spawnHomingMissile({
          x: params.playerX + side * 0.55,
          y: params.playerY + 1.55,
          z: params.playerZ,
          dirX: side * 0.5,
          dirY: 0.45,
          dirZ: 0.65,
          targetEnemyId: targetId,
          damage: 55,
          splashRadiusM: 0,
          splashDamage: 0,
          stunSec: 1.2,
          speedMps: 31.0,
          isInfinityBolt: true,
        });
      }
    }

    // 進化「カウンター・ショック」: 反転成功時にプレイヤー周囲 6m へ衝撃波＆ダメージ＆ひるみ
    if (this.ownedEvolutions.includes('counter_shock')) {
      const shockRes = this.enemies.applyAreaDamageAndFlinch(
        params.playerX,
        params.playerZ,
        VR_COMBAT_CONSTANTS.EVO_COUNTER_SHOCK_RADIUS_M,
        VR_COMBAT_CONSTANTS.EVO_COUNTER_SHOCK_DAMAGE,
        VR_COMBAT_CONSTANTS.REVERSAL_ENEMY_FLINCH_SEC,
      );
      this.vfx.spawnCounterShockWave(
        params.playerX,
        params.playerY,
        params.playerZ,
        VR_COMBAT_CONSTANTS.EVO_COUNTER_SHOCK_RADIUS_M,
      );
      for (let i = 0; i < shockRes.hitEnemies.length; i += 1) {
        const e = shockRes.hitEnemies[i];
        this.vfx.spawnHitSparks(
          e.x,
          e.y + e.aimHeightOffsetM,
          e.z,
          'electric',
          this.lowStimulus ? 4 : 8,
        );
      }
    }

    this.reversalPopupSeq += 1;
    this.reversalPopup = {
      seq: this.reversalPopupSeq,
      grade: params.grade,
      energyGain: params.energyGain,
      comboMultiplier: params.comboMultiplier,
      labelJa: isPerfect
        ? `PERFECT 反転!! ENERGY +${params.energyGain}`
        : `GOOD 反転! ENERGY +${params.energyGain}`,
    };
    this.reversalPopupRemainingSec = REVERSAL_POPUP_DURATION_SEC;

    if (!this.lowStimulus) {
      this.host.addCameraShake?.(isPerfect ? 0.18 : 0.12, 9.0);
    }

    // チュートリアル Step 3（反転初体験 → Step 4 ゼロ・ノヴァ試射）／ Step 4 ／ 自由練習モード
    if (!this.tutorialMainWavesStarted) {
      const tutStep = this.tutorial.getStep();
      if (
        tutStep === 'STEP_3_INVERSION' ||
        tutStep === 'STEP_4_ZERO_NOVA' ||
        tutStep === 'FREE_PRACTICE'
      ) {
        const tutRes = this.tutorial.recordInversionReversalSuccess();
        this.tutorialActiveWaveAttackId = null;
        this.tutorialNextWaveCooldownSec =
          VR_TUTORIAL_CONSTANTS.INVERSION_WAVE_INTERVAL_SEC + 0.35;
        if (tutRes.enteredStep4Nova) {
          // すぐ『ゼロ・ノヴァ』を試せるようエネルギーを 100% まで満タン補給
          this.logic.grantTutorialEnergy(VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST);
          this.audio.playSe({ kind: 'nova_ready' });
          this.triggerCustomKacchoCallout(
            '反転大成功！エネルギー100%で『とくしゅ（ゼロ・ノヴァ）』を試してみよう！',
            'proud',
            4.0,
            true,
            'gold',
          );
        } else if (
          this.logic.getState().energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST
        ) {
          if (params.novaBecameReady) {
            this.audio.playSe({ kind: 'nova_ready' });
          }
          this.triggerCustomKacchoCallout(
            'エネルギー100%で『とくしゅ』を試してみよう！',
            'excited',
            3.2,
            true,
            'gold',
          );
        } else {
          this.triggerCustomKacchoCallout(
            isPerfect
              ? 'PERFECT反転！満足したら右上の「模擬戦へ進む」へ！'
              : 'ナイス反転！満足したら右上の「模擬戦へ進む」へ！',
            'excited',
            3.0,
            true,
            'gold',
          );
        }
        this.hudDirtyFlag = true;
        return;
      }
    }

    if (params.novaBecameReady) {
      this.audio.playSe({ kind: 'nova_ready' });
      this.enqueueKacchoCombar('energy_full');
    } else {
      this.enqueueKacchoCombar(isPerfect ? 'reversal_perfect' : 'reversal_good');
    }

    this.checkVictoryCompletion();
    this.hudDirtyFlag = true;
  }

  private handleEnemyDefeated(enemy: VrEnemySnapshot): void {
    if (this.defeatedEnemyIds.has(enemy.id)) {
      return;
    }
    this.defeatedEnemyIds.add(enemy.id);

    const st = this.logic.getState();
    this.logic.removeWavesByEnemy(enemy.id);
    this.logic.recordTargetDefeated({
      eventRunId: st.runId,
      enemyKind: enemy.kind,
    });

    // 進化「コア・サイフォン」: 敵撃破ごとにエネルギー +25 ＆ 3 秒間移動速度 1.25 倍
    let siphonNovaReady = false;
    if (this.ownedEvolutions.includes('core_siphon')) {
      const bonus = this.logic.grantBonusEnergy(
        VR_COMBAT_CONSTANTS.EVO_CORE_SIPHON_ENERGY_GAIN,
      );
      this.coreSiphonSpeedRemainingSec =
        VR_COMBAT_CONSTANTS.EVO_CORE_SIPHON_SPEED_DURATION_SEC;
      if (bonus.novaBecameReady) {
        siphonNovaReady = true;
        this.audio.playSe({ kind: 'nova_ready' });
        this.enqueueKacchoCombar('energy_full');
      }
    }
    if (!siphonNovaReady && this.tutorialMainWavesStarted) {
      this.enqueueKacchoCombar('enemy_defeat');
    }

    // 撃破瞬間の 0.055秒ヒットストップ（タイマー整合・入力応答は壊さず視覚演出のみ瞬間停止）
    const killHitstopSec = enemy.kind === 'hologram_target' ? 0.032 : 0.055;
    if (killHitstopSec > this.hitstopRemainingSec) {
      this.hitstopRemainingSec = killHitstopSec;
    }

    // 爽快な撃破カメラ揺れ（低刺激モード時は無効）
    if (!this.lowStimulus) {
      if (enemy.kind === 'sentinel_02') {
        this.host.addCameraShake?.(0.36, 5.8);
      } else if (enemy.kind === 'sec_drone_01') {
        this.host.addCameraShake?.(0.20, 7.8);
      } else {
        this.host.addCameraShake?.(0.08, 10.0);
      }
    }

    this.vfx.spawnEnemyDefeatEffect(enemy.x, enemy.y, enemy.z, enemy.kind);
    if (this.destructiblesActive) {
      this.damageDestructiblesInRadius(
        enemy.x,
        enemy.z,
        enemy.kind === 'sentinel_02' ? 5.2 : 3.4,
        enemy.kind === 'sentinel_02' ? 55 : 30,
      );
    }
    if (enemy.kind !== 'boss_atlas_01') {
      this.audio.playSe({
        kind: 'enemy_defeat',
        enemyKind: enemy.kind,
      });
    }

    if (this.lockedEnemySnapshot?.id === enemy.id) {
      this.lockedEnemySnapshot = null;
      this.lockOnHudTarget = null;
    }
    this.hudDirtyFlag = true;
  }

  private handlePlayerHitReaction(params: {
    damage: number;
    sourceX: number;
    sourceZ: number;
    playerX: number;
    playerY: number;
    playerZ: number;
    defeatedPlayer: boolean;
    lowShieldNow: boolean;
    isConsecutive: boolean;
  }): void {
    const heavy =
      params.damage >= VR_DAMAGE_FEEDBACK_CONSTANTS.HEAVY_DAMAGE_THRESHOLD;
    this.consecutiveReversalStreak = 0;
    this.hitVignetteElapsedSec = 0;
    this.suitHitElapsedSec = 0;
    this.tacticalSuit?.setHitFlashIntensity(1.0);

    const roundedDamage = Math.max(1, Math.round(params.damage));
    this.damagePopupSeq += 1;
    this.damagePopup = {
      seq: this.damagePopupSeq,
      damage: roundedDamage,
      heavy,
    };
    this.damagePopupRemainingSec =
      VR_DAMAGE_FEEDBACK_CONSTANTS.DAMAGE_POPUP_DURATION_SEC;

    this.audio.playSe({ kind: 'player_hit', heavy });
    this.vfx.spawnHitSparks(
      params.playerX,
      params.playerY + 1.05,
      params.playerZ,
      'orange',
      this.lowStimulus ? 5 : heavy ? 14 : 10,
    );
    if (!this.lowStimulus) {
      if (heavy) {
        this.host.addCameraShake?.(0.36, 8.8);
      } else {
        this.host.addCameraShake?.(0.26, 7.8);
      }
    }

    // 攻撃元と反対方向への安全なノックバック押し出し（生存時のみ・ステージ境界＆モノリス安全クランプ）
    if (!params.defeatedPlayer) {
      const kb = computePlayerHitKnockback({
        playerX: params.playerX,
        playerZ: params.playerZ,
        sourceX: params.sourceX,
        sourceZ: params.sourceZ,
        damage: params.damage,
        playerRadiusM: VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
        arenaDef: this.activeArenaDef,
      });
      const colWorld = this.host.getCollisionWorld();
      const resolved = colWorld.resolveHorizontalCollision(
        kb.targetX,
        params.playerY,
        kb.targetZ,
        VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
        PLAYER_HEIGHT_M,
      );
      const clamped = clampPositionToStageArena(
        resolved.x,
        resolved.z,
        VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
        this.activeArenaDef,
      );
      const nextY = colWorld.getGroundHeightAtY(
        clamped.x,
        clamped.z,
        params.playerY,
      );
      this.host.setPlayerPositionAndYaw(clamped.x, nextY, clamped.z);

      if (params.lowShieldNow) {
        this.audio.playSe({ kind: 'shield_low_warn' });
        this.lowShieldPulseTimerSec = 0;
        this.enqueueKacchoCombar('hp_low');
      } else if (params.isConsecutive) {
        this.enqueueKacchoCombar('consecutive_hits');
      }
    }
    this.hudDirtyFlag = true;
  }

  private processLogicEvents(
    events: readonly VrCombatLogicEvent[],
    playerX: number,
    playerY: number,
    playerZ: number,
    preWaves: readonly VrActiveTelegraphState[] = [],
  ): void {
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      switch (ev.type) {
        case 'reversal_window_entered':
          this.audio.playSe({
            kind: 'reversal_window_cue',
            heavy: ev.strength === 'heavy',
          });
          this.hudDirtyFlag = true;
          break;
        case 'reversal_succeeded':
          this.handleReversalSuccess({
            playerX,
            playerY,
            playerZ,
            sourceX: playerX,
            sourceY: playerY + 0.9,
            sourceZ: playerZ,
            energyGain: ev.energyGain,
            comboMultiplier: ev.comboMultiplier,
            heavy: ev.heavy,
            novaBecameReady: ev.novaBecameReady,
            grade: ev.grade,
            sourceEnemyIds: ev.sourceEnemyIds,
          });
          break;
        case 'combo_expired':
          this.hudDirtyFlag = true;
          break;
        case 'player_hit': {
          const isConsecutive =
            this.combarElapsedSec - this.lastPlayerHitSec <=
            CONSECUTIVE_HIT_WINDOW_SEC;
          this.lastPlayerHitSec = this.combarElapsedSec;
          const srcPos = this.findWaveSourcePosition(
            preWaves,
            [ev.attackId],
            playerX,
            playerY,
            playerZ - 1,
          );
          if (
            !this.tutorialMainWavesStarted &&
            this.tutorialActiveWaveAttackId !== null &&
            ev.attackId === this.tutorialActiveWaveAttackId
          ) {
            this.handlePlayerHitReaction({
              damage: ev.damage,
              sourceX: srcPos.x,
              sourceZ: srcPos.z,
              playerX,
              playerY,
              playerZ,
              defeatedPlayer: ev.defeatedPlayer,
              lowShieldNow: false,
              isConsecutive: false,
            });
            this.handleTutorialWaveResolvedWithoutReversal();
          } else {
            this.handlePlayerHitReaction({
              damage: ev.damage,
              sourceX: srcPos.x,
              sourceZ: srcPos.z,
              playerX,
              playerY,
              playerZ,
              defeatedPlayer: ev.defeatedPlayer,
              lowShieldNow: ev.lowShieldNow,
              isConsecutive,
            });
          }
          break;
        }
        case 'wave_expired_harmless':
          if (
            !this.tutorialMainWavesStarted &&
            this.tutorialActiveWaveAttackId !== null &&
            ev.attackId === this.tutorialActiveWaveAttackId
          ) {
            this.handleTutorialWaveResolvedWithoutReversal();
          }
          break;
        case 'zero_nova_cast':
          break;
        case 'terminal_activated':
          break;
        case 'run_finished':
          this.handleCombatFinished(ev.summary);
          break;
      }
    }
  }

  private checkVictoryCompletion(): void {
    const st = this.logic.getState();
    if (st.phase !== 'stage' || st.outcome !== 'playing') return;
    const waveProgress = this.enemies.getWaveProgress();
    if (!waveProgress.allWavesEnemiesCleared) return;
    const summary = this.logic.completeVictory(st.runId);
    if (summary) {
      this.handleCombatFinished(summary);
    }
  }

  private handleCombatFinished(summary: VrCombatResultSummary): void {
    if (this.finishedRunId === summary.runId) {
      return;
    }
    this.finishedRunId = summary.runId;
    this.diveComms.reset();
    this.diveTransitionActive = false;
    this.diveTransitionElapsedSec = -1;
    this.diveTransitionIsShort = false;
    this.diveBgmStarted = false;
    this.pendingBgmTrackId = null;
    this.pendingBossIntroOnDiveOpen = false;
    this.pendingVsCardOnDiveOpen = false;
    this.vsCardActive = false;
    this.vsCardElapsedSec = 0;
    this.hitVignetteElapsedSec = -1;
    this.suitHitElapsedSec = -1;
    this.lowShieldPulseTimerSec = 0;
    this.damagePopup = null;
    this.damagePopupRemainingSec = 0;
    this.specialHitPopup = null;
    this.specialHitPopupRemainingSec = 0;
    this.triMissileBurstHits = 0;
    this.plasmaBladeSeq.active = false;
    this.plasmaBladeSeq.slashedEnemyIds.length = 0;
    this.plasmaBladeSeq.slashedRelayIds.length = 0;
    this.atlasBusterSeq.active = false;
    this.atlasBusterSeq.hitUniqueIds.clear();
    this.tacticalSuit?.setHitFlashIntensity(0);
    this.kacchoAdviceBounceRemainingSec = 0;
    this.bossIntroBannerRemainingSec = 0;
    this.bossDefeatExplosionsRemaining = 0;

    const acquiredEvolutions: VrEvolutionDef[] = [];
    for (let i = 0; i < this.ownedEvolutions.length; i += 1) {
      const def = getEvolutionDefById(this.ownedEvolutions[i]);
      if (def) acquiredEvolutions.push(def);
    }
    const enrichedSummary: VrCombatResultSummary = {
      ...summary,
      acquiredEvolutions,
    };

    this.lastResultSummary = enrichedSummary;
    this.combatSessionActive = false;

    this.releaseAllCombatInputs();
    this.hitstopRemainingSec = 0;
    this.resetCameraFovOffset();

    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      this.projectilePool[i].active = false;
    }
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      this.enemyProjectilePool[i].active = false;
    }
    for (let i = 0; i < MAX_BOSS_MISSILES; i += 1) {
      this.bossMissilePool[i].active = false;
    }
    this.projectileRenderBuffer.length = 0;
    this.enemyProjectileRenderBuffer.length = 0;
    this.bossMissileRenderBuffer.length = 0;
    this.telegraphRenderBuffer.length = 0;
    this.vfx.syncProjectiles(this.projectileRenderBuffer);
    this.vfx.syncEnemyProjectiles(this.enemyProjectileRenderBuffer);
    this.vfx.syncBossMissiles(this.bossMissileRenderBuffer);
    this.vfx.syncBossLaserBeam(null);
    this.vfx.syncSniperLasers([]);
    this.deactivateSector02DataRelays();
    this.vfx.syncTelegraphs(this.telegraphRenderBuffer);
    this.vfx.setBlasterVisible(false);
    this.tacticalSuit?.setBoostIntensity(0);

    this.audio.stopBgm(false);
    this.audio.playSe({
      kind: 'result_fanfare',
      outcome: enrichedSummary.outcome,
      rank: enrichedSummary.rank,
    });

    const st = this.logic.getState();
    if (enrichedSummary.outcome === 'victory') {
      if (st.stageId === 'sector02_cyber_takeshiba') {
        this.audio.playSe({
          kind: 'audience_cheer',
          heavy: true,
          rank: enrichedSummary.rank,
        });
      }
      this.triggerKacchoCallout('victory', true);
    }

    this.rebuildHudSnapshot('result', st.accessMode);
    this.host.onCombatFinished?.(enrichedSummary);
    this.notifyHudDirty();
  }

  private updateLockOnTarget(
    playerX: number,
    playerY: number,
    playerZ: number,
  ): void {
    const camera = this.host.getCamera();
    const colWorld = this.host.getCollisionWorld();
    const activeEnemies = this.enemies.getActiveEnemies();

    camera.getWorldPosition(this.scratchCamPos);
    camera.getWorldDirection(this.scratchCamForward);

    const camX = this.scratchCamPos.x;
    const camY = this.scratchCamPos.y;
    const camZ = this.scratchCamPos.z;
    const fwdX = this.scratchCamForward.x;
    const fwdY = this.scratchCamForward.y;
    const fwdZ = this.scratchCamForward.z;

    let bestEnemy: VrEnemySnapshot | null = null;
    let bestScore = -Infinity;
    let bestDistPlayer = Infinity;
    let bestScreenX01 = 0.5;
    let bestScreenY01 = 0.5;

    // チュートリアル STEP 2（停止端末のパルス起動）中は停止端末をロックオン対象にする
    if (
      !this.tutorialMainWavesStarted &&
      this.tutorial.getStep() === 'STEP_2_TERMINAL'
    ) {
      const tx = VR_TUTORIAL_CONSTANTS.TERMINAL_X;
      const ty =
        VR_STAGE_CONFIG.floorY + VR_TUTORIAL_CONSTANTS.TERMINAL_AIM_HEIGHT_M;
      const tz = VR_TUTORIAL_CONSTANTS.TERMINAL_Z;
      const distPlayer = Math.hypot(tx - playerX, tz - playerZ);
      if (distPlayer <= VR_COMBAT_CONSTANTS.AIM_ASSIST_MAX_DIST_M) {
        const cdx = tx - camX;
        const cdy = ty - camY;
        const cdz = tz - camZ;
        const camDist = Math.hypot(cdx, cdy, cdz);
        if (camDist >= 0.08) {
          const invCamDist = 1 / camDist;
          const dot =
            (cdx * fwdX + cdy * fwdY + cdz * fwdZ) * invCamDist;
          if (dot >= 0.72) {
            this.scratchNdc.set(tx, ty, tz).project(camera);
            if (this.scratchNdc.z >= -1 && this.scratchNdc.z <= 1) {
              const sx01 = (this.scratchNdc.x + 1) * 0.5;
              const sy01 = (1 - this.scratchNdc.y) * 0.5;
              if (sx01 >= 0.02 && sx01 <= 0.98 && sy01 >= 0.02 && sy01 <= 0.98) {
                this.scratchTutorialTerminalSnapshot.hp = Math.max(
                  0,
                  VR_TUTORIAL_CONSTANTS.TERMINAL_REQUIRED_HITS *
                    (1 - this.tutorial.getTerminalProgress01()),
                );
                bestEnemy = this.scratchTutorialTerminalSnapshot;
                bestScore = dot;
                bestDistPlayer = distPlayer;
                bestScreenX01 = sx01;
                bestScreenY01 = sy01;
              }
            }
          }
        }
      }
    }

    for (let i = 0; i < activeEnemies.length; i += 1) {
      const enemy = activeEnemies[i];
      if (!enemy.alive || enemy.state === 'defeated') continue;

      const tx = enemy.x;
      const ty = enemy.y + enemy.aimHeightOffsetM;
      const tz = enemy.z;

      const distPlayer = Math.hypot(tx - playerX, tz - playerZ);
      if (distPlayer > VR_COMBAT_CONSTANTS.AIM_ASSIST_MAX_DIST_M) continue;

      const cdx = tx - camX;
      const cdy = ty - camY;
      const cdz = tz - camZ;
      const camDist = Math.hypot(cdx, cdy, cdz);
      if (camDist < 0.08) continue;

      const invCamDist = 1 / camDist;
      const ndx = cdx * invCamDist;
      const ndy = cdy * invCamDist;
      const ndz = cdz * invCamDist;
      const dot = ndx * fwdX + ndy * fwdY + ndz * fwdZ;
      if (dot < VR_COMBAT_CONSTANTS.AIM_ASSIST_MIN_DOT) continue;

      // 壁・柱・中央端末の遮蔽判定（カメラ視線 ＆ プレイヤー射線）
      const camOccluded = colWorld.raycastCameraOcclusion(
        camX,
        camY,
        camZ,
        ndx,
        ndy,
        ndz,
        Math.max(0.1, camDist - 0.35),
        undefined,
        0.8,
      );
      if (camOccluded !== null) continue;

      const pOriginY = playerY + 1.25;
      const pdx = tx - playerX;
      const pdy = ty - pOriginY;
      const pdz = tz - playerZ;
      const pDist = Math.hypot(pdx, pdy, pdz);
      if (pDist > 0.5) {
        const invPDist = 1 / pDist;
        const playerOccluded = colWorld.raycastCameraOcclusion(
          playerX,
          pOriginY,
          playerZ,
          pdx * invPDist,
          pdy * invPDist,
          pdz * invPDist,
          Math.max(0.1, pDist - 0.35),
          undefined,
          0.8,
        );
        if (playerOccluded !== null) continue;
      }

      // NDC スクリーン投影（事前確保 Vector3 使用）
      this.scratchNdc.set(tx, ty, tz).project(camera);
      if (this.scratchNdc.z < -1 || this.scratchNdc.z > 1) continue;
      const sx01 = (this.scratchNdc.x + 1) * 0.5;
      const sy01 = (1 - this.scratchNdc.y) * 0.5;
      if (sx01 < 0.02 || sx01 > 0.98 || sy01 < 0.02 || sy01 > 0.98) continue;

      const score = dot - distPlayer * 0.004;
      if (score > bestScore) {
        bestScore = score;
        bestEnemy = enemy;
        bestDistPlayer = distPlayer;
        bestScreenX01 = sx01;
        bestScreenY01 = sy01;
      }
    }

    // 第2章 Phase 2 暴走データリレーもロックオン対象として評価
    if (this.dataRelaysActive) {
      for (let rIdx = 0; rIdx < this.dataRelays.length; rIdx += 1) {
        const relay = this.dataRelays[rIdx];
        if (!relay.alive) continue;
        const tx = relay.x;
        const ty = VR_STAGE_CONFIG.floorY + relay.aimHeightM;
        const tz = relay.z;
        const distPlayer = Math.hypot(tx - playerX, tz - playerZ);
        if (distPlayer > VR_COMBAT_CONSTANTS.AIM_ASSIST_MAX_DIST_M) continue;
        const cdx = tx - camX;
        const cdy = ty - camY;
        const cdz = tz - camZ;
        const camDist = Math.hypot(cdx, cdy, cdz);
        if (camDist < 0.08) continue;
        const invCamDist = 1 / camDist;
        const ndx = cdx * invCamDist;
        const ndy = cdy * invCamDist;
        const ndz = cdz * invCamDist;
        const dot = ndx * fwdX + ndy * fwdY + ndz * fwdZ;
        if (dot < VR_COMBAT_CONSTANTS.AIM_ASSIST_MIN_DOT) continue;
        this.scratchNdc.set(tx, ty, tz).project(camera);
        if (this.scratchNdc.z < -1 || this.scratchNdc.z > 1) continue;
        const sx01 = (this.scratchNdc.x + 1) * 0.5;
        const sy01 = (1 - this.scratchNdc.y) * 0.5;
        if (sx01 < 0.02 || sx01 > 0.98 || sy01 < 0.02 || sy01 > 0.98) continue;
        const score = dot - distPlayer * 0.004 + 0.02;
        if (score > bestScore) {
          this.scratchRelaySnapshot.id = relay.id;
          this.scratchRelaySnapshot.x = relay.x;
          this.scratchRelaySnapshot.y = VR_STAGE_CONFIG.floorY;
          this.scratchRelaySnapshot.z = relay.z;
          this.scratchRelaySnapshot.aimHeightOffsetM = relay.aimHeightM;
          this.scratchRelaySnapshot.hitRadiusM = relay.hitRadiusM;
          this.scratchRelaySnapshot.hp = relay.hp;
          this.scratchRelaySnapshot.maxHp = relay.maxHp;
          this.scratchRelaySnapshot.alive = true;
          bestScore = score;
          bestEnemy = this.scratchRelaySnapshot;
          bestDistPlayer = distPlayer;
          bestScreenX01 = sx01;
          bestScreenY01 = sy01;
        }
      }
    }

    const prevId = this.lockedEnemySnapshot?.id ?? null;
    this.lockedEnemySnapshot = bestEnemy;
    if (bestEnemy !== null) {
      this.lockOnHudTarget = {
        enemyId: bestEnemy.id,
        kind: bestEnemy.kind,
        screenX01: bestScreenX01,
        screenY01: bestScreenY01,
        hp01: bestEnemy.maxHp > 0 ? clamp01(bestEnemy.hp / bestEnemy.maxHp) : 0,
        distanceM: bestDistPlayer,
        isStunned: bestEnemy.state === 'stunned' || bestEnemy.stunRemainingSec > 0,
      };
    } else {
      this.lockOnHudTarget = null;
    }

    if ((bestEnemy?.id ?? null) !== prevId) {
      this.hudDirtyFlag = true;
    }
  }

  private tryFirePulseShot(
    state: VrCombatLogicState,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerYaw: number,
    eventRunId: number,
  ): number | null {
    const locked = this.lockedEnemySnapshot;
    const targetKind: VrTargetKind =
      locked === null
        ? 'none'
        : locked.kind === 'hologram_target'
          ? 'vr_dummy'
          : 'vr_drone';

    const safety = canExecuteVrCombatAction({
      phase: state.phase,
      activeRunId: state.runId,
      eventRunId,
      accessMode: state.accessMode,
      stageId: state.stageId,
      action: 'pulse_fire',
      targetKind,
    });
    if (!safety.allowed) {
      return null;
    }

    const attempt = this.logic.tryFirePulse({ eventRunId });
    if (!attempt.fired) {
      return null;
    }

    // 標的ワールド座標を算出（ロックオン対象があれば aimHeightOffsetM 込みの敵中心、無ければカメラ前方照準点）
    let aimX: number;
    let aimY: number;
    let aimZ: number;
    if (locked !== null && locked.alive && locked.state !== 'defeated') {
      aimX = locked.x;
      aimY = locked.y + locked.aimHeightOffsetM;
      aimZ = locked.z;
    } else {
      const camera = this.host.getCamera();
      camera.getWorldPosition(this.scratchCamPos);
      camera.getWorldDirection(this.scratchCamForward);
      const dist = VR_COMBAT_CONSTANTS.PULSE_MAX_RANGE_M;
      aimX = this.scratchCamPos.x + this.scratchCamForward.x * dist;
      aimY = Math.max(
        0.55,
        this.scratchCamPos.y + this.scratchCamForward.y * dist,
      );
      aimZ = this.scratchCamPos.z + this.scratchCamForward.z * dist;
    }

    // 射線方向へプレイヤー向きを自然に回頭
    const horizDx = aimX - playerX;
    const horizDz = aimZ - playerZ;
    const fireYaw =
      horizDx * horizDx + horizDz * horizDz > 1e-4
        ? Math.atan2(horizDx, horizDz)
        : playerYaw;
    const blendedYaw = blendShortestAngle(playerYaw, fireYaw, 0.72);
    this.host.setPlayerPositionAndYaw(playerX, playerY, playerZ, blendedYaw);

    // 射撃直前に構えポーズ＆ブラスター銃口向きを最新標的へ確定させ、必ず実銃口ワールド座標から射出する
    const playerModel = this.host.getPlayerModel();
    if (playerModel && this.combatPose) {
      this.combatPose.apply(playerModel.root, {
        dt: 0.016,
        aimTargetX: aimX,
        aimTargetY: aimY,
        aimTargetZ: aimZ,
        isAiming: true,
        isFiring: true,
        recoil01: this.armRecoil01,
        isDodging: state.dodgeActiveRemainingSec > 0,
        dodgeDirX: state.dashDirX,
        dodgeDirZ: state.dashDirZ,
        novaCast01: this.novaPose01,
      });
    }
    this.vfx.aimBlasterAtWorldTarget(aimX, aimY, aimZ);

    let muzzleX: number;
    let muzzleY: number;
    let muzzleZ: number;
    if (this.vfx.getMuzzleWorldPosition(this.scratchMuzzleWorld)) {
      muzzleX = this.scratchMuzzleWorld.x;
      muzzleY = this.scratchMuzzleWorld.y;
      muzzleZ = this.scratchMuzzleWorld.z;
    } else {
      const sinY = Math.sin(blendedYaw);
      const cosY = Math.cos(blendedYaw);
      const rightX = -cosY;
      const rightZ = sinY;
      muzzleX = playerX + sinY * 0.56 + rightX * 0.22;
      muzzleY = playerY + 1.26;
      muzzleZ = playerZ + cosY * 0.56 + rightZ * 0.22;
    }

    let dx = aimX - muzzleX;
    let dy = aimY - muzzleY;
    let dz = aimZ - muzzleZ;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) {
      dx = Math.sin(blendedYaw);
      dy = 0;
      dz = Math.cos(blendedYaw);
    } else {
      dx /= len;
      dy /= len;
      dz /= len;
    }

    // 固定長48発プールから空きスロットを取得（満杯時は最古スロットを再利用）
    let slotIndex = -1;
    let oldestAge = -1;
    let oldestIndex = 0;
    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      const slot = this.projectilePool[i];
      if (!slot.active) {
        slotIndex = i;
        break;
      }
      if (slot.ageSec > oldestAge) {
        oldestAge = slot.ageSec;
        oldestIndex = i;
      }
    }
    this.pulseShotCounter += 1;
    const isPiercingCrit = this.chronoPiercingReady;
    if (isPiercingCrit) {
      this.chronoPiercingReady = false;
      this.hudDirtyFlag = true;
    }
    const isEmpowered = state.counterBoostRemainingSec > 0 || isPiercingCrit;
    const isCluster = computeClusterPulseTrigger(
      this.pulseShotCounter,
      this.ownedEvolutions,
    );

    const targetSlot =
      this.projectilePool[slotIndex >= 0 ? slotIndex : oldestIndex];
    targetSlot.active = true;
    targetSlot.x = muzzleX;
    targetSlot.y = muzzleY;
    targetSlot.z = muzzleZ;
    targetSlot.dirX = dx;
    targetSlot.dirY = dy;
    targetSlot.dirZ = dz;
    targetSlot.traveledM = 0;
    targetSlot.ageSec = 0;
    targetSlot.empowered = isEmpowered;
    targetSlot.isCluster = isCluster;
    targetSlot.piercingCrit = isPiercingCrit;
    targetSlot.hitEnemyIds.length = 0;

    this.armRecoil01 = 1.0;
    this.recentFireTimerSec = 0.85;
    this.vfx.triggerBlasterRecoil();
    this.audio.playSe({ kind: 'pulse_fire', empowered: isEmpowered });

    return blendedYaw;
  }

  private applyCombatPoseAndBlasterAim(
    dt: number,
    state: VrCombatLogicState,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerYaw: number,
  ): number {
    const locked = this.lockedEnemySnapshot;
    const hasLockedEnemy =
      locked !== null && locked.alive && locked.state !== 'defeated';

    let aimX: number;
    let aimY: number;
    let aimZ: number;
    if (hasLockedEnemy && locked !== null) {
      aimX = locked.x;
      aimY = locked.y + locked.aimHeightOffsetM;
      aimZ = locked.z;
    } else {
      const camera = this.host.getCamera();
      camera.getWorldPosition(this.scratchCamPos);
      camera.getWorldDirection(this.scratchCamForward);
      const dist = 22.0;
      aimX = this.scratchCamPos.x + this.scratchCamForward.x * dist;
      aimY = Math.max(
        0.85,
        this.scratchCamPos.y + this.scratchCamForward.y * dist,
      );
      aimZ = this.scratchCamPos.z + this.scratchCamForward.z * dist;
    }

    const isDodging = state.dodgeActiveRemainingSec > 0;
    const isAimingNow =
      hasLockedEnemy ||
      this.pulseFireHeld ||
      this.recentFireTimerSec > 0 ||
      this.novaPose01 > 0.05;

    // 射撃中・ロックオン直後はプレイヤー向きも標的方向へ滑らかに追従
    let effectiveYaw = playerYaw;
    if (
      !isDodging &&
      (this.pulseFireHeld || this.recentFireTimerSec > 0 || hasLockedEnemy)
    ) {
      const dx = aimX - playerX;
      const dz = aimZ - playerZ;
      if (dx * dx + dz * dz > 0.04) {
        const targetYaw = Math.atan2(dx, dz);
        const turnAlpha = Math.min(
          1,
          dt * (this.pulseFireHeld ? 16.0 : hasLockedEnemy ? 7.5 : 10.0),
        );
        effectiveYaw = blendShortestAngle(playerYaw, targetYaw, turnAlpha);
        this.host.setPlayerPositionAndYaw(playerX, playerY, playerZ, effectiveYaw);
      }
    }

    const playerModel = this.host.getPlayerModel();
    if (playerModel && this.combatPose) {
      this.combatPose.apply(playerModel.root, {
        dt,
        aimTargetX: aimX,
        aimTargetY: aimY,
        aimTargetZ: aimZ,
        isAiming: isAimingNow,
        isFiring: this.pulseFireHeld || this.recentFireTimerSec > 0.15,
        recoil01: this.armRecoil01,
        isDodging,
        dodgeDirX: state.dashDirX,
        dodgeDirZ: state.dashDirZ,
        novaCast01: this.novaPose01,
      });
    }

    // ブラスター銃身を標的ワールド座標へ 100% 正確に整列
    this.vfx.aimBlasterAtWorldTarget(aimX, aimY, aimZ);

    // 回避ステップ・ZERO NOVA 発動時の背面スラスター発光強化
    const boost01 = isDodging
      ? 1.0
      : Math.max(this.novaPose01 * 0.9, this.pulseFireHeld ? 0.18 : 0.0);
    this.tacticalSuit?.setBoostIntensity(boost01);

    return effectiveYaw;
  }

  private spawnEnemyProjectile(spec: VrEnemyProjectileSpawnSpec): void {
    let slotIndex = -1;
    let oldestAge = -1;
    let oldestIndex = 0;
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      const slot = this.enemyProjectilePool[i];
      if (!slot.active) {
        slotIndex = i;
        break;
      }
      if (slot.ageSec > oldestAge) {
        oldestAge = slot.ageSec;
        oldestIndex = i;
      }
    }
    const target =
      this.enemyProjectilePool[slotIndex >= 0 ? slotIndex : oldestIndex];
    target.active = true;
    target.attackId = spec.attackId;
    target.sourceEnemyId = spec.sourceEnemyId;
    target.sourceKind = spec.sourceKind;
    target.x = spec.x;
    target.y = spec.y;
    target.z = spec.z;
    target.dirX = spec.dirX;
    target.dirY = spec.dirY;
    target.dirZ = spec.dirZ;
    target.speedMps = spec.speedMps;
    target.damage = spec.damage;
    target.hitRadiusM = spec.hitRadiusM;
    target.scale = spec.scale;
    target.heavy = spec.heavy;
    target.traveledM = 0;
    target.ageSec = 0;

    this.vfx.spawnEnemyMuzzleFlash(spec.x, spec.y, spec.z, spec.heavy);
    this.audio.playSe({
      kind: 'enemy_plasma_fire',
      heavy: spec.heavy,
    });
  }

  private triggerEnemyProjectileImpact(
    ix: number,
    iy: number,
    iz: number,
    heavy: boolean,
    isFloor: boolean,
    normalX: number,
    normalY: number,
    normalZ: number,
    playerX: number,
    playerZ: number,
  ): void {
    this.vfx.spawnProjectileImpactExplosion({
      x: ix,
      y: iy,
      z: iz,
      heavy,
      isFloor,
      normalX,
      normalY,
      normalZ,
    });
    if (this.destructiblesActive && heavy) {
      this.damageDestructiblesInRadius(ix, iz, 2.2, 25);
    }
    const distToPlayer = Math.hypot(ix - playerX, iz - playerZ);
    this.audio.playSe({
      kind: 'enemy_projectile_impact',
      distanceM: distToPlayer,
      heavy,
    });
    // 紙一重で避けたすぐ横で大爆発した際の臨場感カメラ揺れ（低刺激モード時は無効）
    if (!this.lowStimulus && heavy && distToPlayer <= 9.0) {
      const prox = clamp01(1 - distToPlayer / 9.0);
      this.host.addCameraShake?.(0.065 + prox * 0.145, 8.5);
    }
  }

  private hasIncomingReversalProjectile(
    playerX: number,
    playerY: number,
    playerZ: number,
  ): boolean {
    const windowSec = this.logic.getReversalWindowSec();
    const pCenterY = playerY + 1.02;
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      const p = this.enemyProjectilePool[i];
      if (!p.active || p.damage <= 0) continue;
      const toPx = playerX - p.x;
      const toPy = pCenterY - p.y;
      const toPz = playerZ - p.z;
      const dist = Math.hypot(toPx, toPy, toPz);
      const maxWindowDist =
        p.speedMps * windowSec + p.hitRadiusM + VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M + 0.65;
      if (dist > maxWindowDist) continue;
      const approachDot =
        dist > 1e-4 ? (toPx * p.dirX + toPy * p.dirY + toPz * p.dirZ) / dist : 1;
      if (approachDot < 0.35 && dist > 1.45) continue;
      return true;
    }
    return false;
  }

  private tryTriggerEnemyProjectileReversal(
    eventRunId: number,
    playerX: number,
    playerY: number,
    playerZ: number,
  ): void {
    const perfectSec = this.logic.getReversalPerfectWindowSec();
    const windowSec = this.logic.getReversalWindowSec();
    const pCenterY = playerY + 1.02;

    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      const p = this.enemyProjectilePool[i];
      if (!p.active || p.damage <= 0) continue;

      const toPx = playerX - p.x;
      const toPy = pCenterY - p.y;
      const toPz = playerZ - p.z;
      const dist = Math.hypot(toPx, toPy, toPz);
      const maxWindowDist =
        p.speedMps * windowSec + p.hitRadiusM + VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M + 0.65;
      if (dist > maxWindowDist) continue;

      // プレイヤーへ向かって接近中の弾のみ反転対象
      const approachDot =
        dist > 1e-4 ? (toPx * p.dirX + toPy * p.dirY + toPz * p.dirZ) / dist : 1;
      if (approachDot < 0.35 && dist > 1.45) continue;

      const remainDist = Math.max(
        0,
        dist - (p.hitRadiusM + VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M),
      );
      const estTimeToImpact = remainDist / Math.max(1, p.speedMps);
      const evalRes = evaluateReversalTiming(
        estTimeToImpact,
        false,
        perfectSec,
        windowSec,
      );
      const grade: Exclude<VrReversalGrade, 'miss'> =
        evalRes.grade === 'perfect' ? 'perfect' : 'good';

      const rev = this.logic.triggerProjectileReversal({
        eventRunId,
        attackId: p.attackId,
        heavy: false,
        grade,
      });
      if (!rev.triggered) continue;

      p.active = false;
      this.handleReversalSuccess({
        playerX,
        playerY,
        playerZ,
        sourceX: p.x,
        sourceY: p.y,
        sourceZ: p.z,
        energyGain: rev.energyGain,
        comboMultiplier: rev.comboMultiplierAfter,
        heavy: false,
        novaBecameReady: rev.novaBecameReady,
        grade: rev.grade === 'perfect' ? 'perfect' : 'good',
        sourceEnemyIds: p.sourceEnemyId ? [p.sourceEnemyId] : [],
      });
      return;
    }
  }

  private updateEnemyProjectiles(
    dt: number,
    runId: number,
    playerX: number,
    playerY: number,
    playerZ: number,
  ): void {
    const colWorld = this.host.getCollisionWorld();
    const pCenterY = playerY + 1.02;
    const floorY = VR_STAGE_CONFIG.floorY;
    const arenaWallRadius = VR_STAGE_CONFIG.innerWalkableRadiusM + 0.55;

    this.enemyProjectileRenderBuffer.length = 0;

    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i += 1) {
      const p = this.enemyProjectilePool[i];
      if (!p.active) continue;

      const stepDist = p.speedMps * dt;
      const prevX = p.x;
      const prevY = p.y;
      const prevZ = p.z;
      const nextX = prevX + p.dirX * stepDist;
      const nextY = prevY + p.dirY * stepDist;
      const nextZ = prevZ + p.dirZ * stepDist;

      // 1. プレイヤー直撃判定（ダメージあり弾のみ）
      if (p.damage > 0) {
        const hitR = p.hitRadiusM + VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M;
        const dSq = segmentPointDistSq3D(
          prevX,
          prevY,
          prevZ,
          nextX,
          nextY,
          nextZ,
          playerX,
          pCenterY,
          playerZ,
        );
        if (dSq <= hitR * hitR) {
          const hitRes = this.logic.applyProjectileHit({
            eventRunId: runId,
            attackId: p.attackId,
            sourceEnemyId: p.sourceEnemyId,
            sourceKind: p.sourceKind,
            damage: p.damage,
          });
          if (hitRes.hit) {
            p.active = false;
            const isConsecutive =
              this.combarElapsedSec - this.lastPlayerHitSec <=
              CONSECUTIVE_HIT_WINDOW_SEC;
            this.lastPlayerHitSec = this.combarElapsedSec;
            this.handlePlayerHitReaction({
              damage: p.damage,
              sourceX: prevX - p.dirX,
              sourceZ: prevZ - p.dirZ,
              playerX,
              playerY,
              playerZ,
              defeatedPlayer: hitRes.defeatedPlayer,
              lowShieldNow: hitRes.lowShieldNow,
              isConsecutive,
            });
            if (hitRes.defeatedPlayer && hitRes.summary !== null) {
              this.handleCombatFinished(hitRes.summary);
              return;
            }
            continue;
          }
        }
      }

      // 2a-0. 破壊可能建造物・外壁ネオンパネルへの直撃判定（主ビル遮蔽より手前で判定）
      if (this.destructiblesActive) {
        let hitDestructible = false;
        for (let dIdx = 0; dIdx < this.destructibles.length; dIdx += 1) {
          const d = this.destructibles[dIdx];
          if (d.destroyed) continue;
          const hitR = d.hitRadiusM + p.hitRadiusM;
          const dSq = segmentPointDistSq3D(
            prevX,
            prevY,
            prevZ,
            nextX,
            nextY,
            nextZ,
            d.x,
            d.aimHeightM,
            d.z,
          );
          if (dSq <= hitR * hitR) {
            this.damageDestructibleById(d.id, p.damage, nextX, nextY, nextZ);
            this.triggerEnemyProjectileImpact(
              nextX,
              Math.max(floorY + 0.15, nextY),
              nextZ,
              p.heavy,
              false,
              -p.dirX,
              0,
              -p.dirZ,
              playerX,
              playerZ,
            );
            p.active = false;
            hitDestructible = true;
            break;
          }
        }
        if (hitDestructible) continue;
      }

      // 2a. 遮蔽モノリス／主ビル棟への 2D 線分遮断着弾判定（PR #6 狙撃レーザーと同一純粋ヘルパー共用）
      if (
        this.activeArenaDef.monoliths.length > 0 &&
        Math.min(prevY, nextY) <= 16.0
      ) {
        const monoHit = intersectSegmentWithMonoliths2D(
          prevX,
          prevZ,
          nextX,
          nextZ,
          this.activeArenaDef.monoliths,
          p.hitRadiusM * 0.35,
        );
        if (monoHit.hit) {
          const hitY = prevY + (nextY - prevY) * monoHit.t;
          this.triggerEnemyProjectileImpact(
            monoHit.hitX,
            Math.max(floorY + 0.15, hitY),
            monoHit.hitZ,
            p.heavy,
            false,
            monoHit.normalX,
            0,
            monoHit.normalZ,
            playerX,
            playerZ,
          );
          p.active = false;
          continue;
        }
      }

      // 2. 壁・柱・中央端末への着弾「ドカン！」爆発判定
      const wallHitDist = colWorld.raycastCameraOcclusion(
        prevX,
        prevY,
        prevZ,
        p.dirX,
        p.dirY,
        p.dirZ,
        stepDist + 0.14,
        undefined,
        0.35,
      );
      if (wallHitDist !== null) {
        const ix = prevX + p.dirX * wallHitDist;
        const iy = prevY + p.dirY * wallHitDist;
        const iz = prevZ + p.dirZ * wallHitDist;
        const horizLen = Math.hypot(p.dirX, p.dirZ);
        const nx = horizLen > 1e-4 ? -p.dirX / horizLen : 0;
        const nz = horizLen > 1e-4 ? -p.dirZ / horizLen : 1;
        this.triggerEnemyProjectileImpact(
          ix,
          iy,
          iz,
          p.heavy,
          false,
          nx,
          0,
          nz,
          playerX,
          playerZ,
        );
        p.active = false;
        continue;
      }

      // 3. 床への着弾「ドカン！」爆発判定（正確な交点補間）
      if (nextY <= floorY + 0.09) {
        const denom = prevY - nextY;
        const frac = denom > 1e-4 ? clamp01((prevY - floorY) / denom) : 1.0;
        const ix = prevX + (nextX - prevX) * frac;
        const iz = prevZ + (nextZ - prevZ) * frac;
        this.triggerEnemyProjectileImpact(
          ix,
          floorY,
          iz,
          p.heavy,
          true,
          0,
          1,
          0,
          playerX,
          playerZ,
        );
        p.active = false;
        continue;
      }

      // 4. アリーナ外周壁境界への着弾「ドカン！」爆発判定（矩形／円形ステージ動的切替）
      if (this.activeArenaDef.shape === 'rect') {
        const hitLeft = nextX <= this.activeArenaDef.minX;
        const hitRight = nextX >= this.activeArenaDef.maxX;
        const hitNorth = nextZ <= this.activeArenaDef.minZ;
        const hitSouth = nextZ >= this.activeArenaDef.maxZ;
        if (hitLeft || hitRight || hitNorth || hitSouth) {
          const ix = Math.max(
            this.activeArenaDef.minX,
            Math.min(this.activeArenaDef.maxX, nextX),
          );
          const iz = Math.max(
            this.activeArenaDef.minZ,
            Math.min(this.activeArenaDef.maxZ, nextZ),
          );
          const nx = hitLeft ? 1 : hitRight ? -1 : 0;
          const nz = hitNorth ? 1 : hitSouth ? -1 : 0;
          this.triggerEnemyProjectileImpact(
            ix,
            Math.max(floorY + 0.25, nextY),
            iz,
            p.heavy,
            false,
            nx,
            0,
            nz,
            playerX,
            playerZ,
          );
          p.active = false;
          continue;
        }
      } else {
        const nextRadial = Math.hypot(nextX, nextZ);
        if (nextRadial >= arenaWallRadius) {
          const invR = nextRadial > 1e-4 ? 1 / nextRadial : 1;
          const ix = nextX * invR * arenaWallRadius;
          const iz = nextZ * invR * arenaWallRadius;
          const nx = -nextX * invR;
          const nz = -nextZ * invR;
          this.triggerEnemyProjectileImpact(
            ix,
            Math.max(floorY + 0.25, nextY),
            iz,
            p.heavy,
            false,
            nx,
            0,
            nz,
            playerX,
            playerZ,
          );
          p.active = false;
          continue;
        }
      }

      p.x = nextX;
      p.y = nextY;
      p.z = nextZ;
      p.traveledM += stepDist;
      p.ageSec += dt;

      const maxEnemyProjRange =
        this.activeArenaDef.shape === 'rect'
          ? 48.0
          : ENEMY_PROJECTILE_MAX_RANGE_M;
      if (p.traveledM >= maxEnemyProjRange) {
        p.active = false;
        continue;
      }

      const renderItem = this.enemyProjectileRenderPool[i];
      renderItem.x = p.x;
      renderItem.y = p.y;
      renderItem.z = p.z;
      renderItem.dirX = p.dirX;
      renderItem.dirY = p.dirY;
      renderItem.dirZ = p.dirZ;
      renderItem.scale = p.scale;
      renderItem.empowered = false;
      this.enemyProjectileRenderBuffer.push(renderItem);
    }

    this.vfx.syncEnemyProjectiles(
      this.enemyProjectileRenderBuffer as readonly VrPulseProjectileRenderItem[],
    );
  }

  private triggerClusterPulseImpact(
    x: number,
    y: number,
    z: number,
    playerX?: number,
    playerZ?: number,
  ): void {
    this.enemies.applyAreaDamageAndFlinch(
      x,
      z,
      VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_RADIUS_M,
      VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_DAMAGE,
      0,
      VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_CLUSTER,
    );
    this.damageDataRelaysInRadius(
      x,
      z,
      VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_RADIUS_M,
      VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_DAMAGE,
      this.logic.getMissionTimeSec(),
    );
    if (this.destructiblesActive) {
      this.damageDestructiblesInRadius(
        x,
        z,
        VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_RADIUS_M,
        VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_DAMAGE,
      );
    }
    this.vfx.spawnClusterExplosion(
      x,
      y,
      z,
      VR_COMBAT_CONSTANTS.EVO_CLUSTER_PULSE_RADIUS_M,
    );
    const distM =
      playerX !== undefined && playerZ !== undefined
        ? Math.hypot(x - playerX, z - playerZ)
        : 8;
    this.audio.playSe({
      kind: 'cluster_boom',
      distanceM: distM,
    });
  }

  private updateProjectiles(
    dt: number,
    playerX: number,
    playerZ: number,
  ): void {
    const colWorld = this.host.getCollisionWorld();
    const activeEnemies = this.enemies.getActiveEnemies();
    const stepDist =
      VR_COMBAT_CONSTANTS.PULSE_SPEED_MPS *
      this.zCardMods.pulseSpeedScale *
      dt;
    const hitSparkCount = this.lowStimulus ? 4 : 8;
    const wallSparkCount = this.lowStimulus ? 3 : 5;

    this.projectileRenderBuffer.length = 0;

    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      const p = this.projectilePool[i];
      if (!p.active) continue;

      const prevX = p.x;
      const prevY = p.y;
      const prevZ = p.z;
      const nextX = prevX + p.dirX * stepDist;
      const nextY = prevY + p.dirY * stepDist;
      const nextZ = prevZ + p.dirZ * stepDist;

      // 0. チュートリアル停止端末へのパルスヒット判定（STEP_2_TERMINAL）
      if (
        !this.tutorialMainWavesStarted &&
        this.tutorial.getStep() === 'STEP_2_TERMINAL'
      ) {
        const tx = VR_TUTORIAL_CONSTANTS.TERMINAL_X;
        const ty =
          VR_STAGE_CONFIG.floorY + VR_TUTORIAL_CONSTANTS.TERMINAL_AIM_HEIGHT_M;
        const tz = VR_TUTORIAL_CONSTANTS.TERMINAL_Z;
        const termHitR =
          VR_TUTORIAL_CONSTANTS.TERMINAL_HIT_RADIUS_M +
          VR_COMBAT_CONSTANTS.PULSE_HIT_RADIUS_M;
        const termDistSq = segmentPointDistSq3D(
          prevX,
          prevY,
          prevZ,
          nextX,
          nextY,
          nextZ,
          tx,
          ty,
          tz,
        );
        if (termDistSq <= termHitR * termHitR) {
          const hitRes = this.tutorial.recordTerminalPulseHit();
          this.vfx.spawnHitSparks(nextX, nextY, nextZ, 'cyan', hitSparkCount);
          this.audio.playSe({
            kind: 'pulse_hit',
            armored: false,
          });
          if (hitRes.completedStep) {
            this.logic.grantTutorialEnergy(hitRes.energyReward);
            this.audio.playSe({ kind: 'terminal_activate' });
            this.vfx.spawnHitSparks(
              tx,
              ty,
              tz,
              'cyan',
              this.lowStimulus ? 8 : 16,
            );
            this.logic.setTutorialPracticeWindowActive(true);
            this.tutorialDroneX = VR_TUTORIAL_CONSTANTS.DRONE_X;
            this.tutorialDroneZ = VR_TUTORIAL_CONSTANTS.DRONE_Z;
            this.tutorialNextWaveCooldownSec = 0.75;
            this.lockedEnemySnapshot = null;
            this.lockOnHudTarget = null;
            this.triggerCustomKacchoCallout(
              '電力復旧！金シアンに光ったら回避っ！',
              'excited',
              4.0,
              true,
              'gold',
            );
          }
          p.active = false;
          this.hudDirtyFlag = true;
          continue;
        }
      }

      // 0b. 練習ドローンへのパルス命中フィードバック（STEP_3 / STEP_4 / FREE_PRACTICE・撃破せず何度でも練習可能）
      if (
        !this.tutorialMainWavesStarted &&
        (this.tutorial.getStep() === 'STEP_3_INVERSION' ||
          this.tutorial.getStep() === 'STEP_4_ZERO_NOVA' ||
          this.tutorial.getStep() === 'FREE_PRACTICE')
      ) {
        const dx = this.tutorialDroneX;
        const dy = VR_TUTORIAL_CONSTANTS.DRONE_Y;
        const dz = this.tutorialDroneZ;
        const droneHitR = 0.95 + VR_COMBAT_CONSTANTS.PULSE_HIT_RADIUS_M;
        const droneDistSq = segmentPointDistSq3D(
          prevX,
          prevY,
          prevZ,
          nextX,
          nextY,
          nextZ,
          dx,
          dy,
          dz,
        );
        if (droneDistSq <= droneHitR * droneHitR) {
          this.vfx.spawnHitSparks(
            nextX,
            nextY,
            nextZ,
            p.empowered ? 'electric' : 'cyan',
            p.empowered ? hitSparkCount + 4 : hitSparkCount,
          );
          this.audio.playSe({
            kind: 'pulse_hit',
            armored: false,
          });
          // 自由練習中は射撃でも少量エネルギー補給（ゼロ・ノヴァ練習をしやすくする）
          if (this.tutorial.isInFreePractice()) {
            const bonus = this.logic.grantTutorialEnergy(8);
            if (bonus.novaBecameReady) {
              this.audio.playSe({ kind: 'nova_ready' });
              this.triggerCustomKacchoCallout(
                'エネルギー100%で『とくしゅ』を試してみよう！',
                'excited',
                3.2,
                true,
                'gold',
              );
            }
          }
          p.active = false;
          this.hudDirtyFlag = true;
          continue;
        }
      }

      // 0c. 第2章 Phase 2 暴走データリレーへの直接パルス命中判定
      if (this.dataRelaysActive) {
        let hitRelay: VrDataRelayState | null = null;
        let closestRelayDistSq = Infinity;
        for (let rIdx = 0; rIdx < this.dataRelays.length; rIdx += 1) {
          const relay = this.dataRelays[rIdx];
          if (!relay.alive) continue;
          if (p.piercingCrit && p.hitEnemyIds.includes(relay.id)) continue;
          const hitR = relay.hitRadiusM + VR_COMBAT_CONSTANTS.PULSE_HIT_RADIUS_M;
          const dSq = segmentPointDistSq3D(
            prevX,
            prevY,
            prevZ,
            nextX,
            nextY,
            nextZ,
            relay.x,
            VR_STAGE_CONFIG.floorY + relay.aimHeightM,
            relay.z,
          );
          if (dSq <= hitR * hitR && dSq < closestRelayDistSq) {
            closestRelayDistSq = dSq;
            hitRelay = relay;
          }
        }
        if (hitRelay !== null) {
          const distToRelayM = Math.hypot(
            hitRelay.x - playerX,
            hitRelay.z - playerZ,
          );
          const attackFx = computePlayerAttackEffect({
            baseDamage: p.piercingCrit
              ? VR_COMBAT_CONSTANTS.PULSE_DAMAGE * 2
              : VR_COMBAT_CONSTANTS.PULSE_DAMAGE,
            isZeroNova: false,
            isCounterBoosted: p.empowered,
            distanceToTargetM: distToRelayM,
            ownedEvolutions: this.ownedEvolutions,
          });
          this.damageDataRelay(
            hitRelay.id,
            attackFx.damage,
            nextX,
            nextY,
            nextZ,
            this.logic.getMissionTimeSec(),
          );
          if (p.isCluster) {
            this.triggerClusterPulseImpact(nextX, nextY, nextZ, playerX, playerZ);
          }
          if (p.piercingCrit) {
            p.hitEnemyIds.push(hitRelay.id);
          } else {
            p.active = false;
            continue;
          }
        }
      }

      // 1. 敵ヒット判定（線分 vs 球）
      let hitEnemy: VrEnemySnapshot | null = null;
      let closestEnemyDistSq = Infinity;
      for (let eIdx = 0; eIdx < activeEnemies.length; eIdx += 1) {
        const enemy = activeEnemies[eIdx];
        if (!enemy.alive || enemy.state === 'defeated') continue;
        if (p.piercingCrit && p.hitEnemyIds.includes(enemy.id)) continue;
        const ex = enemy.x;
        const ey = enemy.y + enemy.aimHeightOffsetM;
        const ez = enemy.z;
        const hitR = enemy.hitRadiusM + VR_COMBAT_CONSTANTS.PULSE_HIT_RADIUS_M;
        const dSq = segmentPointDistSq3D(
          prevX,
          prevY,
          prevZ,
          nextX,
          nextY,
          nextZ,
          ex,
          ey,
          ez,
        );
        if (dSq <= hitR * hitR && dSq < closestEnemyDistSq) {
          closestEnemyDistSq = dSq;
          hitEnemy = enemy;
        }
      }

      if (hitEnemy !== null) {
        const distToEnemyM = Math.hypot(
          hitEnemy.x - playerX,
          hitEnemy.z - playerZ,
        );
        const attackFx = computePlayerAttackEffect({
          baseDamage: p.piercingCrit
            ? VR_COMBAT_CONSTANTS.PULSE_DAMAGE * 2
            : VR_COMBAT_CONSTANTS.PULSE_DAMAGE,
          isZeroNova: false,
          isCounterBoosted: p.empowered,
          distanceToTargetM: distToEnemyM,
          ownedEvolutions: this.ownedEvolutions,
        });
        const pulseArmorDmg = Math.round(
          (p.empowered
            ? VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_PULSE_EMPOWERED
            : VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_PULSE_NORMAL) *
            (p.piercingCrit ? 1.5 : 1.0),
        );
        const dmgRes: VrEnemyDamageResult = this.enemies.applyDamageToEnemy(
          hitEnemy.id,
          attackFx.damage,
          0,
          pulseArmorDmg,
        );
        if (attackFx.healHp > 0) {
          this.logic.healShield(attackFx.healHp);
          this.audio.playSe({ kind: 'evo_heal' });
        }
        this.vfx.spawnHitSparks(
          nextX,
          nextY,
          nextZ,
          p.empowered ? 'electric' : dmgRes.armored ? 'orange' : 'cyan',
          p.piercingCrit
            ? hitSparkCount + 6
            : p.empowered
              ? hitSparkCount + 4
              : hitSparkCount,
        );
        if (p.isCluster) {
          this.triggerClusterPulseImpact(nextX, nextY, nextZ, playerX, playerZ);
        }
        this.audio.playSe({
          kind: 'pulse_hit',
          armored: dmgRes.armored,
        });
        this.hudDirtyFlag = true;
        if (p.piercingCrit) {
          p.hitEnemyIds.push(hitEnemy.id);
        } else {
          p.active = false;
          continue;
        }
      }

      // 2a-0. 破壊可能建造物・主ビル外壁ネオンパネルへの直接パルス命中判定（主ビル壁より手前判定）
      if (this.destructiblesActive) {
        let hitDestructible = false;
        for (let dIdx = 0; dIdx < this.destructibles.length; dIdx += 1) {
          const d = this.destructibles[dIdx];
          if (d.destroyed) continue;
          if (p.piercingCrit && p.hitEnemyIds.includes(d.id)) continue;
          const hitR = d.hitRadiusM + VR_COMBAT_CONSTANTS.PULSE_HIT_RADIUS_M;
          const dSq = segmentPointDistSq3D(
            prevX,
            prevY,
            prevZ,
            nextX,
            nextY,
            nextZ,
            d.x,
            d.aimHeightM,
            d.z,
          );
          if (dSq <= hitR * hitR) {
            const distToDestM = Math.hypot(d.x - playerX, d.z - playerZ);
            const attackFx = computePlayerAttackEffect({
              baseDamage: p.piercingCrit
                ? VR_COMBAT_CONSTANTS.PULSE_DAMAGE * 2
                : VR_COMBAT_CONSTANTS.PULSE_DAMAGE,
              isZeroNova: false,
              isCounterBoosted: p.empowered,
              distanceToTargetM: distToDestM,
              ownedEvolutions: this.ownedEvolutions,
            });
            this.damageDestructibleById(
              d.id,
              attackFx.damage,
              nextX,
              nextY,
              nextZ,
            );
            if (p.isCluster) {
              this.triggerClusterPulseImpact(nextX, nextY, nextZ, playerX, playerZ);
            }
            if (p.piercingCrit) {
              p.hitEnemyIds.push(d.id);
            } else {
              p.active = false;
              hitDestructible = true;
            }
            break;
          }
        }
        if (hitDestructible) continue;
      }

      // 2a. 遮蔽モノリス／主ビル棟への 2D 線分遮断着弾判定（PR #6 狙撃レーザーと同一純粋ヘルパー共用）
      if (
        this.activeArenaDef.monoliths.length > 0 &&
        Math.min(prevY, nextY) <= 16.0
      ) {
        const monoHit = intersectSegmentWithMonoliths2D(
          prevX,
          prevZ,
          nextX,
          nextZ,
          this.activeArenaDef.monoliths,
          VR_COMBAT_CONSTANTS.PULSE_HIT_RADIUS_M * 0.4,
        );
        if (monoHit.hit) {
          const hy = Math.max(0.15, prevY + (nextY - prevY) * monoHit.t);
          this.vfx.spawnHitSparks(
            monoHit.hitX,
            hy,
            monoHit.hitZ,
            p.empowered ? 'electric' : 'cyan',
            wallSparkCount,
          );
          if (p.isCluster) {
            this.triggerClusterPulseImpact(
              monoHit.hitX,
              hy,
              monoHit.hitZ,
              playerX,
              playerZ,
            );
          }
          p.active = false;
          continue;
        }
      }

      // 2. 壁・柱・端末への遮蔽ヒット判定
      const wallHitDist = colWorld.raycastCameraOcclusion(
        prevX,
        prevY,
        prevZ,
        p.dirX,
        p.dirY,
        p.dirZ,
        stepDist + 0.12,
        undefined,
        0.35,
      );
      if (wallHitDist !== null) {
        const hx = prevX + p.dirX * wallHitDist;
        const hy = prevY + p.dirY * wallHitDist;
        const hz = prevZ + p.dirZ * wallHitDist;
        this.vfx.spawnHitSparks(
          hx,
          hy,
          hz,
          p.empowered ? 'electric' : 'cyan',
          wallSparkCount,
        );
        if (p.isCluster) {
          this.triggerClusterPulseImpact(hx, hy, hz, playerX, playerZ);
        }
        p.active = false;
        continue;
      }

      // 3. 床接触または最大射程到達
      p.x = nextX;
      p.y = nextY;
      p.z = nextZ;
      p.traveledM += stepDist;
      p.ageSec += dt;

      const maxPulseRangeM =
        this.activeArenaDef.shape === 'rect'
          ? 40.0
          : VR_COMBAT_CONSTANTS.PULSE_MAX_RANGE_M;
      if (p.y <= 0.06 || p.traveledM >= maxPulseRangeM) {
        if (p.y <= 0.06) {
          this.vfx.spawnHitSparks(
            p.x,
            0.08,
            p.z,
            p.empowered ? 'electric' : 'cyan',
            wallSparkCount,
          );
          if (p.isCluster) {
            this.triggerClusterPulseImpact(p.x, 0.12, p.z, playerX, playerZ);
          }
        }
        p.active = false;
        continue;
      }

      const renderItem = this.projectileRenderPool[i];
      renderItem.x = p.x;
      renderItem.y = p.y;
      renderItem.z = p.z;
      renderItem.dirX = p.dirX;
      renderItem.dirY = p.dirY;
      renderItem.dirZ = p.dirZ;
      renderItem.scale = 1.0;
      renderItem.empowered = p.empowered;
      this.projectileRenderBuffer.push(renderItem);
    }

    this.vfx.syncProjectiles(
      this.projectileRenderBuffer as readonly VrPulseProjectileRenderItem[],
    );
  }

  private syncTelegraphVisuals(state: VrCombatLogicState): void {
    const waves = state.activeWaves;
    const nowSec = state.missionTimeSec;
    const perfectSec = this.logic.getReversalPerfectWindowSec();
    const windowSec = this.logic.getReversalWindowSec();
    const eps = VR_COMBAT_CONSTANTS.FLOAT_EPS;
    const activeEnemies = this.enemies.getActiveEnemies();

    this.telegraphRenderBuffer.length = 0;
    let outIdx = 0;

    for (let i = 0; i < waves.length; i += 1) {
      if (outIdx >= MAX_TELEGRAPH_RENDER_ITEMS) break;
      const w = waves[i];
      if (w.resolved || w.absorbed) continue;

      const duration = Math.max(
        0.05,
        w.impactMissionTimeSec - w.spawnMissionTimeSec,
      );
      const progress01 = clamp01((nowSec - w.spawnMissionTimeSec) / duration);
      const timeToImpact = w.impactMissionTimeSec - nowSec;
      const isInReversalWindow =
        timeToImpact >= -eps && timeToImpact <= windowSec + eps;
      const isInPerfectWindow =
        timeToImpact >= -eps && timeToImpact <= perfectSec + eps;

      // 攻撃元の敵の最新ワールド座標を検索（敵周囲収束リング同期用・GC ゼロ）
      let enemyX: number | undefined;
      let enemyY: number | undefined;
      let enemyZ: number | undefined;
      let enemyRingRadiusM: number | undefined;

      if (w.sourceEnemyId === 'tutorial_practice_drone') {
        enemyX = this.tutorialDroneX;
        enemyY = VR_TUTORIAL_CONSTANTS.DRONE_Y;
        enemyZ = this.tutorialDroneZ;
        enemyRingRadiusM = 1.15;
      } else {
        for (let eIdx = 0; eIdx < activeEnemies.length; eIdx += 1) {
          const e = activeEnemies[eIdx];
          if (e.id === w.sourceEnemyId && e.alive) {
            enemyX = e.x;
            enemyY = e.y + e.aimHeightOffsetM;
            enemyZ = e.z;
            enemyRingRadiusM =
              e.kind === 'boss_atlas_01'
                ? 3.2
                : e.kind === 'sentinel_02'
                  ? 1.85
                  : 1.08;
            break;
          }
        }
      }

      const item = this.telegraphRenderPool[outIdx];
      item.attackId = w.attackId;
      item.shape = w.shape;
      item.strength = w.strength;
      item.originX = w.originX;
      item.originY = w.originY;
      item.originZ = w.originZ;
      item.dirX = w.dirX;
      item.dirZ = w.dirZ;
      item.radiusM = w.radiusM;
      item.lengthM = w.lengthM;
      item.progress01 = progress01;
      item.isInReversalWindow = isInReversalWindow;
      item.isInPerfectWindow = isInPerfectWindow;
      item.enemyX = enemyX;
      item.enemyY = enemyY;
      item.enemyZ = enemyZ;
      item.enemyRingRadiusM = enemyRingRadiusM;
      this.telegraphRenderBuffer.push(item);
      outIdx += 1;
    }

    this.vfx.syncTelegraphs(
      this.telegraphRenderBuffer as readonly VrTelegraphRenderItem[],
    );
  }

  private emitKacchoDirectiveFrame(missionTimeSec: number): void {
    const cb = this.host.onKacchoDirective;
    if (!cb) return;

    const pose = this.host.getPlayerPose();
    const camera = this.host.getCamera();
    camera.getWorldDirection(this.scratchCamForward);
    let fx = this.scratchCamForward.x;
    let fz = this.scratchCamForward.z;
    const fLen = Math.hypot(fx, fz);
    if (fLen > 1e-5) {
      fx /= fLen;
      fz /= fLen;
    } else {
      fx = Math.sin(pose.yaw);
      fz = Math.cos(pose.yaw);
    }
    const rx = -fz;
    const rz = fx;

    // プレイヤー右斜め後ろ上（照準・敵弾を邪魔しない定位置）
    this.scratchKacchoTarget.x = pose.x + rx * 0.95 - fx * 0.85;
    this.scratchKacchoTarget.y =
      pose.y + 1.85 + Math.sin(missionTimeSec * 2.6) * 0.08;
    this.scratchKacchoTarget.z = pose.z + rz * 0.95 - fz * 0.85;

    if (this.lockedEnemySnapshot !== null && this.lockedEnemySnapshot.alive) {
      this.scratchKacchoLookAt.x = this.lockedEnemySnapshot.x;
      this.scratchKacchoLookAt.y =
        this.lockedEnemySnapshot.y + this.lockedEnemySnapshot.aimHeightOffsetM;
      this.scratchKacchoLookAt.z = this.lockedEnemySnapshot.z;
    } else {
      this.scratchKacchoLookAt.x = pose.x + fx * 10.0;
      this.scratchKacchoLookAt.y = pose.y + 1.4;
      this.scratchKacchoLookAt.z = pose.z + fz * 10.0;
    }

    const st = this.logic.getState();
    const isLowShield =
      st.shield <= VR_COMBAT_CONSTANTS.PLAYER_LOW_SHIELD_THRESHOLD;
    const emotion: VrBuddyCalloutEmotion =
      this.kacchoCallout !== null
        ? this.kacchoCallout.emotion
        : isLowShield
          ? 'alert'
          : 'normal';

    cb({
      textJa: this.kacchoCallout?.textJa,
      emotion,
      spin: this.kacchoSpinRemainingSec > 0,
      reversalGlow: this.kacchoReversalGlowRemainingSec > 0,
      adviceBounce: this.kacchoAdviceBounceRemainingSec > 0,
      pinchBlink: isLowShield,
      targetPos: this.scratchKacchoTarget,
      lookAt: this.scratchKacchoLookAt,
    });
  }

  private rebuildHudSnapshot(
    phase: VrScenePhase,
    accessMode: VrAccessMode,
  ): void {
    const st = this.logic.getState();
    const wave = this.enemies.getWaveProgress();
    const pose = this.host.getPlayerPose();

    const isStageActive = phase === 'stage' && this.combatSessionActive;
    const isInReversalFlashWindow = isStageActive
      ? this.logic.isAnyWaveInReversalWindow(
          pose.x,
          pose.z,
          VR_COMBAT_CONSTANTS.PLAYER_RADIUS_M,
        ) || this.hasIncomingReversalProjectile(pose.x, pose.y, pose.z)
      : false;

    const tutorialSnap = this.tutorial.getSnapshot();
    const isTutorialRunning =
      isStageActive &&
      !this.tutorialMainWavesStarted &&
      (tutorialSnap.active || tutorialSnap.showReadyBanner);

    const activeEvolutions: VrEvolutionDef[] = [];
    for (let i = 0; i < this.ownedEvolutions.length; i += 1) {
      const def = getEvolutionDefById(this.ownedEvolutions[i]);
      if (def) activeEvolutions.push(def);
    }

    const diveTransitionSnap: VrDiveTransitionHudSnapshot | null =
      isStageActive && this.diveTransitionActive
        ? (() => {
            const evalRes = computeVrDiveTransitionState({
              elapsedSec: Math.max(0, this.diveTransitionElapsedSec),
              isShortRematch: this.diveTransitionIsShort,
              lowStimulus: this.lowStimulus,
              stageId: st.stageId,
            });
            return {
              active: evalRes.active,
              isShortRematch: evalRes.isShortRematch,
              phase: evalRes.phase,
              elapsedSec: evalRes.elapsedSec,
              durationSec: evalRes.durationSec,
              progress01: evalRes.progress01,
              syncPercent: evalRes.syncPercent,
              flashAlpha01: evalRes.flashAlpha01,
              sectorCode: evalRes.sectorCode,
              stageTitleJa: resolveStageTitleJa(st.stageId),
            };
          })()
        : null;

    const diveCommsSnap =
      isStageActive && !this.diveTransitionActive && this.tutorialMainWavesStarted
        ? this.diveComms.getSnapshot()
        : null;

    const rawBossState = isStageActive ? this.enemies.getBossHudState() : null;
    const introDurSec = VR_BOSS_ATLAS_CONSTANTS.INTRO_BANNER_DURATION_SEC;
    const bossHudSnap: VrBossHudSnapshot | null =
      rawBossState !== null
        ? {
            ...rawBossState,
            introBannerRemainingSec: this.bossIntroBannerRemainingSec,
            introBannerProgress01:
              introDurSec > 0
                ? Math.max(
                    0,
                    Math.min(1, 1 - this.bossIntroBannerRemainingSec / introDurSec),
                  )
                : 1,
          }
        : null;

    const fb = evaluatePlayerDamageFeedbackState({
      hitVignetteElapsedSec: this.hitVignetteElapsedSec,
      suitHitElapsedSec: this.suitHitElapsedSec,
      shield: st.shield,
      maxShield: st.maxShield,
      isCombatPlaying: isStageActive && st.outcome === 'playing',
      lowStimulus: this.lowStimulus,
    });
    const vsCardSnap: VrVsCardHudSnapshot | null =
      isStageActive && this.vsCardActive
        ? evaluateVrVsCardState({
            stageId: st.stageId,
            elapsedSec: this.vsCardElapsedSec,
          })
        : null;

    this.hudSnapshot = {
      active: isStageActive || (phase === 'result' && this.lastResultSummary !== null),
      runId: st.runId,
      phase,
      accessMode,
      stageId: st.stageId ?? this.lastResultSummary?.stageId ?? null,
      stageTitleJa:
        resolveStageTitleJa(st.stageId) ||
        this.lastResultSummary?.stageTitleJa ||
        '',
      isPaused: st.isPaused,
      lowStimulus: this.lowStimulus,
      missionTimeMs: this.tutorialMainWavesStarted
        ? Math.round(st.missionTimeSec * 1000)
        : 0,
      shield: Math.max(0, Math.round(st.shield)),
      maxShield: st.maxShield,
      energy: Math.max(0, Math.min(st.maxEnergy, Math.round(st.energy))),
      maxEnergy: st.maxEnergy,
      isNovaReady: st.energy >= VR_COMBAT_CONSTANTS.ZERO_NOVA_ENERGY_COST,
      comboMultiplier: st.comboMultiplier,
      comboRemainingSec: st.comboRemainingSec,
      counterBoostRemainingSec: isStageActive ? st.counterBoostRemainingSec : 0,
      reversalCount: st.reversalCount,
      defeatedCount: st.defeatedCount,
      dodgeCooldownRemainingSec: st.dodgeCooldownRemainingSec,
      dodgeCooldownTotalSec:
        VR_COMBAT_CONSTANTS.DODGE_COOLDOWN_SEC *
        this.logic.getDodgeCooldownScale(),
      isFiringPulse: this.pulseFireHeld && isStageActive && !st.isPaused,
      isDodging: st.dodgeActiveRemainingSec > 0,
      isInReversalFlashWindow,
      waveIndex: wave.waveIndex,
      totalWaves: wave.totalWaves,
      waveObjectiveJa: isTutorialRunning
        ? tutorialSnap.showReadyBanner
          ? 'SIMULATION READY // WAVE 1 START'
          : tutorialSnap.titleJa
        : wave.waveObjectiveJa,
      remainingTargetsInWave: wave.remainingTargetsInWave,
      terminalAvailable:
        isStageActive &&
        !st.isPaused &&
        st.terminalCooldownRemainingSec <= VR_COMBAT_CONSTANTS.FLOAT_EPS,
      terminalCooldownRemainingSec: st.terminalCooldownRemainingSec,
      nearbyTerminal: isStageActive && this.nearbyTerminal,
      nearbyTerminalDistM: this.nearbyTerminalDistM,
      lockOnTarget: isStageActive ? this.lockOnHudTarget : null,
      reversalPopup: isStageActive ? this.reversalPopup : null,
      // PR #7: 専用右上「カッチョ相棒バブル」として常時視認可能にし、ダイブ通信による排他握り潰しを解消
      kacchoCallout:
        (isStageActive && !this.diveTransitionActive) || phase === 'result'
          ? this.kacchoCallout
          : null,
      diveComms: diveCommsSnap,
      diveTransition: diveTransitionSnap,
      boss: bossHudSnap,
      dataRelay: isStageActive
        ? buildDataRelayHudSnapshot(this.dataRelays, this.dataRelaysActive)
        : null,
      blazePace:
        isStageActive && st.stageId === 'sector02_cyber_takeshiba'
          ? evaluateBlazePace(st.missionTimeSec)
          : null,
      boostRemainingSec: isStageActive
        ? this.boostBuffState.speedRemainingSec
        : 0,
      boostEnergyBonus:
        isStageActive && this.boostBuffState.speedRemainingSec > 0
          ? this.boostBuffState.lastEnergyGained
          : 0,
      boostDodgeCdRemainingSec: isStageActive
        ? this.boostBuffState.dodgeCooldownRemainingSec
        : 0,
      hitFlash01: isStageActive ? fb.hitVignetteAlpha01 : 0,
      isLowShieldDanger: fb.isLowShieldDanger,
      lowShieldSeverity01: fb.lowShieldSeverity01,
      damagePopup: isStageActive ? this.damagePopup : null,
      vsCard: vsCardSnap,
      specialHitPopup: isStageActive ? this.specialHitPopup : null,
      destructionPopup: isStageActive ? this.destructionPopup : null,
      novaFlash01: isStageActive ? this.novaFlash01 : 0,
      novaCutinRemainingSec: isStageActive ? this.novaCutinRemainingSec : 0,
      novaCutinSeq: this.novaCutinSeq,
      activeSpecialMoveId: this.zCardMods.specialMoveId,
      activeSpecialMoveLabelEn: this.zCardMods.specialMoveLabelEn,
      activeSpecialMoveLabelJa: this.zCardMods.specialMoveLabelJa,
      activeSpecialMoveIcon: this.zCardMods.specialMoveIcon,
      equippedCardIds: isStageActive ? this.zCardMods.equippedCardIds : [],
      chronoPiercingReady: isStageActive && this.chronoPiercingReady,
      reversalFlash01: isStageActive ? this.reversalFlash01 : 0,
      pendingEvolutionChoices: isStageActive ? this.pendingEvolutionChoices : null,
      pendingEvolutionAfterWave: isStageActive ? this.pendingEvolutionAfterWave : 0,
      activeEvolutions: isStageActive ? activeEvolutions : [],
      combatResult: phase === 'result' ? this.lastResultSummary : null,
      tutorial: tutorialSnap,
    };
  }

  private notifyHudDirty(): void {
    this.host.onHudDirty?.();
  }
}
